/**
 * Importa os clientes ativos do Notion ("Clientes - Ativos", exportado para data/notion-clientes-ativos.json) para clientes + contratos.
 *  - 1 cliente por página do Notion (chave notion_url: rodar de novo atualiza, não duplica);
 *  - 1 contrato de ASSESSORIA por consultor distinto do cliente (canais ML/SHO/AMZ/TTK/Legacy agrupados), fim = maior vencimento
 *    (vencido ou vazio → hoje + 6 meses), reunioes_por_mes = 1 (ponytail: ajuste no painel), sem entregáveis padrão;
 *  - consultor que não existe na equipe vira uma linha nova sem e-mail do Google (preencher em /especialistas);
 *  - cliente sem consultor fica sem contrato (listado no final).
 * Nunca pré-agenda encontros nem manda aviso.
 */
import { readFileSync } from "node:fs";
import { addDaysIso, todaySP } from "@place2u/domain";
import { sql } from "./db.ts";
import { migrate } from "./migrate.ts";

type Row = Record<string, any>;
const CANAIS: [string, string, string, string][] = [["ML", "Consultor ML", "Status Contrato ML", "venc_ml"], ["SHO", "Consultor SHO", "Status Contrato SHO", "venc_sho"], ["AMZ", "Consultor AMZ", "Status Contrato AMZ", "venc_amz"], ["TTK", "Consultor TikTok", "Status Contrato TTK", "venc_ttk"], ["Legacy", "Consultor Legacy", "Status Contrato Legacy", "venc_legacy"]];
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

await migrate(() => {});
const arquivo = process.argv[2] ?? "../../data/notion-clientes-ativos.json";
const linhas: Row[] = JSON.parse(readFileSync(arquivo, "utf8")).results;
const hoje = todaySP();

// equipe: casa pelo nome (primeiro + último, ou só primeiro quando único)
const equipe = await sql<{ id: string; nome: string }[]>`SELECT id, nome FROM especialistas`;
const porNome = new Map<string, string>();
const chaves = (nome: string) => { const p = norm(nome).split(" "); return [...new Set([p.join(" "), p.slice(0, 2).join(" "), `${p[0]} ${p[p.length - 1]}`])]; };
const primeiros = new Map<string, string[]>(); // primeiro nome → ids (só casa por primeiro nome quando é único na equipe)
for (const e of equipe) { for (const k of chaves(e.nome)) porNome.set(k, e.id); const p0 = norm(e.nome).split(" ")[0]; primeiros.set(p0, [...(primeiros.get(p0) ?? []), e.id]); }
const criados: string[] = [];
async function especialistaPorNome(nome: string): Promise<string> {
  const ks = chaves(nome), p0 = ks[0].split(" ")[0];
  // só primeiro nome ("David", "Matheus"): casa quando há uma única pessoa com esse nome; nome composto precisa bater primeiro+segundo ou primeiro+último
  const id = ks.map((k) => porNome.get(k)).find(Boolean) ?? (ks[0].split(" ").length === 1 && primeiros.get(p0)?.length === 1 ? primeiros.get(p0)![0] : undefined);
  if (id) return id;
  const [e] = await sql`INSERT INTO especialistas (nome, ordem, janelas) VALUES (${nome.replace(/\s+/g, " ").trim()}, 99, '{}') RETURNING id`;
  for (const k of ks) porNome.set(k, e.id); primeiros.set(p0, [...(primeiros.get(p0) ?? []), e.id]);
  criados.push(nome); return e.id;
}

let clientes = 0, contratos = 0; const semConsultor: string[] = [], vencidos: string[] = [];
for (const r of linhas) {
  const empresa = (r["Cliente"] || r["Nome da Empresa"] || "").trim();
  const nome = (r["Nome do Responsável"] || empresa || "Cliente").trim();
  if (!empresa && !r["Nome do Responsável"]) continue;
  const email = (r["Email"] || "").trim().toLowerCase() || null;
  const telefone = (r["Telefone do responsável"] || "").trim() || null;
  const [cl] = await sql<Row[]>`INSERT INTO clientes (nome, empresa, email, telefone, notion_url) VALUES (${nome}, ${empresa || null}, ${email}, ${telefone}, ${r.url})
    ON CONFLICT (notion_url) DO UPDATE SET nome = EXCLUDED.nome, empresa = EXCLUDED.empresa, email = coalesce(EXCLUDED.email, clientes.email), telefone = coalesce(EXCLUDED.telefone, clientes.telefone) RETURNING id`;
  clientes++;
  // agrupa canais por consultor
  const porConsultor = new Map<string, { canais: string[]; venc: string[] }>();
  for (const [canal, kCons, kStatus, kVenc] of CANAIS) {
    const cons = (r[kCons] || "").trim();
    if (!cons || ["Encerrado", "Inativo"].includes(r[kStatus] ?? "")) continue;
    const g = porConsultor.get(cons) ?? { canais: [], venc: [] };
    g.canais.push(canal); if (r[kVenc]) g.venc.push(r[kVenc]);
    porConsultor.set(cons, g);
  }
  if (!porConsultor.size) { semConsultor.push(empresa || nome); continue; }
  const tipo = /consultoria/i.test(empresa) ? "consultoria" : "assessoria"; // "(Consultoria)" no nome do cliente; o resto desta base é assessoria
  for (const [cons, g] of porConsultor) {
    const espId = await especialistaPorNome(cons);
    const maior = g.venc.sort().at(-1);
    const fim = maior && maior >= hoje ? maior : addDaysIso(hoje, 180);
    if (!maior || maior < hoje) vencidos.push(`${empresa || nome} (${cons}${maior ? `, venceu ${maior}` : ", sem data"})`);
    const inicio = r.entrada && r.entrada <= hoje ? r.entrada : hoje;
    await sql`INSERT INTO contratos (cliente_id, especialista_id, tipo, inicio, fim, reunioes_por_mes, duracao_min, entregaveis_padrao, status, notion_url, canais)
      VALUES (${cl.id}, ${espId}, ${tipo}, ${inicio}, ${fim}, ${tipo === "consultoria" ? 2 : 1}, 60, '[]', 'ativo', ${r.url}, ${g.canais})
      ON CONFLICT (notion_url, especialista_id) WHERE notion_url IS NOT NULL DO UPDATE SET fim = EXCLUDED.fim, canais = EXCLUDED.canais, status = 'ativo'`;
    contratos++;
  }
}
// squads: quem ainda não tem canais recebe os canais dos próprios contratos
await sql`UPDATE especialistas e SET canais = sub.c FROM (SELECT k.especialista_id, array_agg(DISTINCT x ORDER BY x) AS c FROM contratos k, unnest(k.canais) x GROUP BY 1) sub WHERE sub.especialista_id = e.id AND e.canais = '{}'`;
console.log(`importados: ${clientes} clientes, ${contratos} contratos.`);

// ── Consultoria: páginas "Consultoria - Clientes / Ativos" (data/notion-consultoria-ativos.json, extraído página a página).
// Sem consultor na página → cliente entra sem contrato (o gestor liga ao especialista em /contratos). Com consultor → contrato de consultoria, 2 reuniões/mês.
import { existsSync } from "node:fs";
const arqCons = "../../data/notion-consultoria-ativos.json";
if (existsSync(arqCons)) {
  const paginas: Row[] = JSON.parse(readFileSync(arqCons, "utf8")).results;
  let nCli = 0, nK = 0, repetidos = 0; const semCons: string[] = [];
  for (const pg of paginas) {
    const empresa = (pg.titulo || pg.razao_social || "").replace(/^🔵\s*/, "").trim();
    if (!empresa || /^modelo/i.test(empresa)) continue;
    const nome = (pg.responsavel || empresa).trim();
    const email = (pg.email || "").trim().toLowerCase() || null, telefone = (pg.telefone || "").trim() || null;
    // mesmo cliente já veio da base de assessoria (mesmo e-mail)? não duplica
    const [jaExiste] = email ? await sql<Row[]>`SELECT id FROM clientes WHERE email = ${email} AND notion_url IS DISTINCT FROM ${pg.url} LIMIT 1` : [];
    if (jaExiste) { repetidos++; continue; }
    const [cl] = await sql<Row[]>`INSERT INTO clientes (nome, empresa, email, telefone, notion_url) VALUES (${nome}, ${empresa}, ${email}, ${telefone}, ${pg.url})
      ON CONFLICT (notion_url) DO UPDATE SET nome = EXCLUDED.nome, empresa = EXCLUDED.empresa, email = coalesce(EXCLUDED.email, clientes.email), telefone = coalesce(EXCLUDED.telefone, clientes.telefone) RETURNING id`;
    nCli++;
    if (!pg.consultor) { semCons.push(empresa); continue; }
    const espId = await especialistaPorNome(pg.consultor);
    await sql`INSERT INTO contratos (cliente_id, especialista_id, tipo, inicio, fim, reunioes_por_mes, duracao_min, entregaveis_padrao, status, notion_url, canais)
      VALUES (${cl.id}, ${espId}, 'consultoria', ${hoje}, ${addDaysIso(hoje, 180)}, 2, 60, '[]', 'ativo', ${pg.url}, '{}')
      ON CONFLICT (notion_url, especialista_id) WHERE notion_url IS NOT NULL DO NOTHING`;
    nK++;
  }
  console.log(`consultoria: ${nCli} clientes novos (${repetidos} já existiam pela base de assessoria), ${nK} contratos; sem consultor na página (sem contrato): ${semCons.length}`);
}
if (criados.length) console.log(`pessoas novas na equipe (sem e-mail do Google — preencher em /especialistas): ${[...new Set(criados)].join(", ")}`);
if (vencidos.length) console.log(`contratos sem vencimento ou vencidos no Notion (fim = hoje + 6 meses): ${vencidos.length}\n  ${vencidos.join("\n  ")}`);
if (semConsultor.length) console.log(`clientes sem consultor (ficaram sem contrato): ${semConsultor.length}\n  ${semConsultor.join(", ")}`);
await (await import("./modules/acesso-cliente.service.ts")).garantirUsuarios(); // todo cliente com e-mail tem o usuário dele
await sql.end();
