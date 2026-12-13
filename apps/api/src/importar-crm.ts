/**
 * Importa o CRM da Place2u (app.place2u.com.br) e o perfil do Notion para vincular cada cliente ao consultor certo.
 *   data/crm-clientes.json       233 clientes do CRM: empresa, CNPJ, produtos, canais, consultor responsável
 *   data/crm-usuarios.json       45 usuários do CRM: nome, e-mail, perfil (cargo), capacidade de carteira
 *   data/notion-perfil-clientes.json  Notion "Clientes - Ativos": nicho, UF, faturamento médio, consultor por canal
 * O que faz (idempotente — rodar de novo só atualiza):
 *   1. equipe: cada usuário do CRM vira/atualiza uma pessoa em especialistas (casa por e-mail, depois por nome):
 *      cargo = perfil do CRM, capacidade = "N clientes", funcao = consultor quando o cargo é Consultor/Consultor Especialista;
 *   2. clientes: casa pelo CNPJ (do Notion ou já gravado), depois pelo nome da empresa; grava cnpj, produtos, nicho, UF, faturamento;
 *   3. contratos: o consultor do CRM vira o contrato ativo principal (tipo pelo produto: "Consultoria …" = consultoria; o resto
 *      assessoria; canais do CRM); contrato ativo do mesmo cliente com outro consultor e sem respaldo no Notion é encerrado;
 *      consultor por canal do Notion diferente do principal ganha contrato próprio desse canal;
 *   4. área: consultores recebem area = "Assessoria · ML, SHO" (pelos contratos) quando ainda não têm.
 * Nunca cria reunião nem manda aviso. Imprime o que mudou.
 */
import { readFileSync, existsSync } from "node:fs";
import { addDaysIso, normalizarNicho, todaySP } from "@place2u/domain";
import { sql } from "./db.ts";
import { migrate } from "./migrate.ts";

type Row = Record<string, any>;
const norm = (s: string) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const digitos = (s?: string | null) => (s ?? "").replace(/\D/g, "") || null;
const CANAL: Record<string, string> = { SH: "SHO", ML: "ML", AMZ: "AMZ", TT: "TTK", MAG: "Legacy" };
const CONSULTOR = new Set(["Consultor", "Consultor Especialista"]);

await migrate(() => {});
const ler = (f: string) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null);
const crmClientes: Row[] = ler("../../data/crm-clientes.json")?.clientes ?? [];
const crmUsuarios: Row[] = ler("../../data/crm-usuarios.json")?.usuarios ?? [];
const perfis: Row[] = ler("../../data/notion-perfil-clientes.json")?.results ?? [];
if (!crmClientes.length) { console.error("data/crm-clientes.json não encontrado."); process.exit(1); }
const hoje = todaySP();

// ── 1. equipe
const equipe = await sql<Row[]>`SELECT e.id, e.nome, e.email_google, e.cargo, e.capacidade, u.email AS login FROM especialistas e LEFT JOIN usuarios u ON u.id = e.usuario_id`;
const porEmail = new Map<string, Row>(); const porNome = new Map<string, Row>(); const porPrimeiro = new Map<string, Row[]>();
const indexar = (e: Row) => {
  for (const em of [e.email_google, e.login]) if (em) porEmail.set(String(em).toLowerCase(), e);
  const p = norm(e.nome).split(" "); for (const k of new Set([p.join(" "), p.slice(0, 2).join(" "), `${p[0]} ${p.at(-1)}`])) porNome.set(k, e);
  porPrimeiro.set(p[0]!, [...(porPrimeiro.get(p[0]!) ?? []), e]);
};
equipe.forEach(indexar);
function acharPessoa(nome: string, email?: string | null): Row | undefined {
  if (email && porEmail.get(email.toLowerCase())) return porEmail.get(email.toLowerCase());
  const p = norm(nome).split(" ");
  for (const k of [p.join(" "), p.slice(0, 2).join(" "), `${p[0]} ${p.at(-1)}`]) if (porNome.get(k)) return porNome.get(k);
  const mesmos = porPrimeiro.get(p[0]!) ?? [];
  if (mesmos.length === 1) return mesmos[0]; // "Sophia" → única Sophia da equipe
  if (mesmos.length > 1 && p[1]) return mesmos.find((e) => norm(e.nome).includes(p[1]!)); // "Matheus Santana" × "Matheus Gobo Gomes"
  return undefined;
}
let equipeNova = 0, equipeAtualizada = 0;
for (const u of crmUsuarios) {
  if (/teste/i.test(u.nome)) continue;
  const cargoBase = String(u.perfil).split(" · ")[0]!.trim(); // "Analista · flexível" → Analista
  const cargo = ["Administrador", "Supervisor", "Atendimento", "Consultor Especialista", "Consultor", "Analista", "Closer"].includes(cargoBase) ? cargoBase : null;
  const capacidade = u.capacidade ? Number(String(u.capacidade).replace(/\D/g, "")) || null : null;
  const funcao = cargo && CONSULTOR.has(cargo) ? "consultor" : "especialista";
  const e = acharPessoa(u.nome, u.email);
  if (e) {
    await sql`UPDATE especialistas SET cargo = ${cargo}, capacidade = coalesce(${capacidade}, capacidade), email_google = coalesce(email_google, ${u.email}), funcao = ${funcao}, ativo = ${u.status === "Ativo"} WHERE id = ${e.id}`;
    equipeAtualizada++;
  } else {
    const [n] = await sql<Row[]>`INSERT INTO especialistas (nome, email_google, funcao, cargo, capacidade, ordem, janelas, ativo) VALUES (${u.nome}, ${u.email}, ${funcao}, ${cargo}, ${capacidade}, 99, '{}', ${u.status === "Ativo"}) ON CONFLICT (email_google) DO UPDATE SET cargo = EXCLUDED.cargo, capacidade = EXCLUDED.capacidade RETURNING id, nome, email_google`;
    indexar({ ...n, login: null }); equipeNova++;
  }
}

// ── 2 + 3. clientes e contratos
const perfilPorCnpj = new Map(perfis.filter((p) => p.cnpj).map((p) => [p.cnpj, p]));
const perfilPorNome = new Map(perfis.map((p) => [norm(p.cliente), p]));
// Notion url → cnpj: preenche cnpj dos clientes importados do Notion (assessoria e consultoria) antes de casar
for (const p of perfis) if (p.cnpj && p.url) await sql`UPDATE clientes SET cnpj = ${p.cnpj} WHERE notion_url = ${p.url} AND cnpj IS NULL`;
for (const pg of (ler("../../data/notion-consultoria-ativos.json")?.results ?? []) as Row[]) if (digitos(pg.cnpj) && pg.url) await sql`UPDATE clientes SET cnpj = ${digitos(pg.cnpj)} WHERE notion_url = ${pg.url} AND cnpj IS NULL`;
// mesmo CNPJ em duas fichas (uma veio do CRM, outra do Notion): junta na mais antiga, levando contratos e usuário
for (const d of await sql<Row[]>`SELECT cnpj, array_agg(id ORDER BY criado_em) AS ids FROM clientes WHERE cnpj IS NOT NULL GROUP BY cnpj HAVING count(*) > 1`) {
  const [fica, ...somem] = d.ids as string[];
  for (const id of somem) {
    await sql`UPDATE contratos SET cliente_id = ${fica} WHERE cliente_id = ${id}`;
    await sql`UPDATE eventos SET cliente_id = ${fica} WHERE cliente_id = ${id}`;
    await sql`UPDATE usuarios SET cliente_id = ${fica} WHERE cliente_id = ${id} AND NOT EXISTS (SELECT 1 FROM usuarios WHERE cliente_id = ${fica})`;
    await sql`UPDATE clientes f SET nicho = coalesce(f.nicho, s.nicho), uf = coalesce(f.uf, s.uf), faturamento_medio = coalesce(f.faturamento_medio, s.faturamento_medio), email = coalesce(f.email, s.email), telefone = coalesce(f.telefone, s.telefone), notion_url = coalesce(f.notion_url, s.notion_url) FROM clientes s WHERE f.id = ${fica} AND s.id = ${id}`;
    await sql`DELETE FROM clientes WHERE id = ${id}`;
  }
}
const todos = await sql<Row[]>`SELECT id, nome, empresa, cnpj FROM clientes`;
const cliPorCnpj = new Map(todos.filter((c) => c.cnpj).map((c) => [c.cnpj, c]));
const cliPorNome = new Map<string, Row>(); for (const c of todos) { if (c.empresa) cliPorNome.set(norm(c.empresa), c); cliPorNome.set(norm(c.nome), c); }
const chaveEmpresa = (s: string) => norm(s).replace(/\b(ltda|me|epp|eireli|s\/?a|-|·)\b/g, "").replace(/[^a-z0-9 ]/g, "").trim();
const cliPorChave = new Map<string, Row>(); for (const c of todos) { if (c.empresa) cliPorChave.set(chaveEmpresa(c.empresa), c); cliPorChave.set(chaveEmpresa(c.nome), c); }

let novos = 0, perfilAtualizado = 0, contratosNovos = 0, trocados = 0, encerrados = 0; const semConsultor: string[] = [], naoAchei: string[] = [];
for (const r of crmClientes) {
  if (/^test user$/i.test(r.empresa) || r.cnpj === "00000000000000") continue;
  const perfil = perfilPorCnpj.get(r.cnpj) ?? perfilPorNome.get(norm(r.empresa));
  let cl = cliPorCnpj.get(r.cnpj) ?? cliPorNome.get(norm(r.empresa)) ?? cliPorChave.get(chaveEmpresa(r.empresa)) ?? (perfil?.cliente ? cliPorNome.get(norm(perfil.cliente)) : undefined);
  if (!cl) {
    [cl] = await sql<Row[]>`INSERT INTO clientes (nome, empresa, cnpj) VALUES (${perfil?.cliente ?? r.empresa}, ${r.empresa}, ${r.cnpj}) RETURNING id, nome, empresa, cnpj`;
    novos++; cliPorCnpj.set(r.cnpj, cl);
  }
  await sql`UPDATE clientes SET cnpj = coalesce(cnpj, ${r.cnpj}), produtos = ${r.produtos}, empresa = coalesce(empresa, ${r.empresa}),
      nicho = coalesce(${perfil?.nicho ?? null}, nicho), uf = coalesce(${perfil?.uf ?? null}, uf), faturamento_medio = coalesce(${perfil?.faturamento_medio ?? null}, faturamento_medio) WHERE id = ${cl.id}`;
  perfilAtualizado++;
  const canais = (r.canais as string[]).map((c) => CANAL[c] ?? c).filter((c) => c !== "Sem canal");
  const tipo = r.produtos.length && (r.produtos as string[]).every((p) => /^consultoria/i.test(p)) ? "consultoria" : "assessoria";
  const ativos = await sql<Row[]>`SELECT k.id, k.especialista_id, k.canais, k.tipo FROM contratos k WHERE k.cliente_id = ${cl.id} AND k.status = 'ativo' ORDER BY k.criado_em`;
  const principal = r.consultor ? acharPessoa(r.consultor) : undefined;
  if (r.consultor && !principal) naoAchei.push(`${r.empresa} → ${r.consultor}`);
  // consultores por canal no Notion (secundários)
  const porCanal = new Map<string, Row>();
  for (const [canal, nome] of Object.entries((perfil?.consultores ?? {}) as Record<string, string | null>)) {
    if (!nome || !canais.includes(canal) || ["Encerrado", "Inativo"].includes(perfil?.status_contrato?.[canal] ?? "")) continue;
    const e = acharPessoa(nome); if (e && e.id !== principal?.id) porCanal.set(canal, e);
  }
  const desejados: { esp: Row; canais: string[] }[] = [];
  if (principal) desejados.push({ esp: principal, canais: canais.filter((c) => !porCanal.has(c)) });
  for (const [canal, e] of porCanal) { const d = desejados.find((x) => x.esp.id === e.id); if (d) d.canais.push(canal); else desejados.push({ esp: e, canais: [canal] }); }
  if (!desejados.length) { semConsultor.push(r.empresa); continue; }
  for (const d of desejados) {
    const existente = ativos.find((k) => k.especialista_id === d.esp.id);
    if (existente) { await sql`UPDATE contratos SET canais = ${d.canais.length ? d.canais : existente.canais}, tipo = ${tipo} WHERE id = ${existente.id}`; continue; }
    // havia contrato ativo com outro consultor? passa para o certo (mantém reuniões/plano) em vez de duplicar
    const trocar = ativos.find((k) => !desejados.some((x) => x.esp.id === k.especialista_id) && !k._usado);
    if (trocar) { trocar._usado = true; await sql`UPDATE contratos SET especialista_id = ${d.esp.id}, canais = ${d.canais}, tipo = ${tipo} WHERE id = ${trocar.id}`; trocados++; continue; }
    await sql`INSERT INTO contratos (cliente_id, especialista_id, tipo, inicio, fim, reunioes_por_mes, duracao_min, entregaveis_padrao, status, canais)
      VALUES (${cl.id}, ${d.esp.id}, ${tipo}, ${hoje}, ${addDaysIso(hoje, 180)}, ${tipo === "consultoria" ? 2 : 1}, 60, '[]', 'ativo', ${d.canais})`;
    contratosNovos++;
  }
  for (const k of ativos) if (!k._usado && !desejados.some((x) => x.esp.id === k.especialista_id)) { await sql`UPDATE contratos SET status = 'encerrado', fim = least(fim, ${hoje}::date) WHERE id = ${k.id}`; encerrados++; }
}

// ── 4. área dos consultores pelos contratos; squads vazios ganham os canais
await sql`UPDATE especialistas e SET canais = sub.c FROM (SELECT k.especialista_id, array_agg(DISTINCT x ORDER BY x) AS c FROM contratos k, unnest(k.canais) x WHERE k.status = 'ativo' GROUP BY 1) sub WHERE sub.especialista_id = e.id`;
await sql`UPDATE especialistas e SET area = sub.a FROM (SELECT k.especialista_id, string_agg(DISTINCT initcap(k.tipo), ' e ') || ' · ' || string_agg(DISTINCT x, ', ') AS a FROM contratos k, unnest(k.canais) x WHERE k.status = 'ativo' GROUP BY 1) sub WHERE sub.especialista_id = e.id AND e.area IS NULL`;
await sql`UPDATE especialistas SET area = cargo WHERE area IS NULL AND cargo IN ('Atendimento','Closer','Supervisor','Administrador')`;

const [tot] = await sql<Row[]>`SELECT (SELECT count(*) FROM clientes) c, (SELECT count(*) FROM contratos WHERE status='ativo') k, (SELECT count(*) FROM especialistas WHERE ativo) e, (SELECT count(*) FROM clientes WHERE nicho IS NOT NULL) n, (SELECT count(*) FROM clientes WHERE uf IS NOT NULL) u`;
console.log(`equipe: ${equipeNova} novas, ${equipeAtualizada} atualizadas · clientes: ${novos} novos, ${perfilAtualizado} com perfil/CNPJ · contratos: ${contratosNovos} novos, ${trocados} trocados de consultor, ${encerrados} encerrados`);
console.log(`totais: ${tot.c} clientes (${tot.n} com nicho, ${tot.u} com UF), ${tot.k} contratos ativos, ${tot.e} pessoas ativas`);
if (naoAchei.length) console.log(`consultor do CRM não encontrado na equipe (${naoAchei.length}):\n  ${naoAchei.join("\n  ")}`);
if (semConsultor.length) console.log(`clientes sem consultor no CRM (ficam sem contrato ativo novo): ${semConsultor.length}`);
await (await import("./modules/acesso-cliente.service.ts")).garantirUsuarios(); // todo cliente com e-mail tem o usuário dele
await sql.end();
