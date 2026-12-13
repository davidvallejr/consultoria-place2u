/** Dados de demonstração (só desenvolvimento): 3 especialistas, 4 clientes, 5 contratos, 30 eventos em 2 meses, 2 gravações e 1 plano aprovado. */
import { addDaysIso, horaSP, todaySP, type Janelas } from "@place2u/domain";
import { sql } from "./db.ts";
import { migrate } from "./migrate.ts";
import { hashPassword } from "./lib/auth.ts";

await migrate(() => {});
const [existe] = await sql`SELECT 1 FROM especialistas LIMIT 1`;
if (existe) { console.log("demo já existe"); await sql.end(); process.exit(0); }

const SENHA = "place2u2026"; // ponytail: senha única de demonstração, impressa no final
const senha_hash = await hashPassword(SENHA);
const usuario = async (email: string, nome: string, papel: string) =>
  // gestor/marketing que também é linha da agenda: mantém o papel de login, só liga a linha
  (await sql`INSERT INTO usuarios (email, nome, senha_hash, papel) VALUES (${email}, ${nome}, ${senha_hash}, ${papel}) ON CONFLICT (email) DO UPDATE SET nome = EXCLUDED.nome RETURNING id`)[0].id as string;
// Equipe real em data/equipe.json (fora do git: dados pessoais). Sem o arquivo, nomes fictícios.
// { "usuarios": [{ "nome", "email", "papel": "admin"|"marketing" }], "especialistas": [{ "nome", "email", "cor"? }] }
import { existsSync, readFileSync } from "node:fs";
interface Equipe { usuarios: { nome: string; email: string; papel: string }[]; especialistas: { nome: string; email: string; cor?: string; funcao?: "consultor" | "especialista" }[] }
const equipe: Equipe | null = existsSync("../../data/equipe.json") ? JSON.parse(readFileSync("../../data/equipe.json", "utf8")) : null;
for (const u of equipe?.usuarios ?? [{ nome: "David Valle", email: "david@place2u.com.br", papel: "admin" }, { nome: "Marketing", email: "marketing@place2u.com.br", papel: "marketing" }]) await usuario(u.email, u.nome, u.papel);

const manha = (tipos: string[]) => ({ ini: "09:00", fim: "12:00", tipos });
const tarde = (tipos: string[]) => ({ ini: "14:00", fim: "18:00", tipos });
const R = ["reuniao_cliente"], RG = ["reuniao_cliente", "gravacao"], RA = ["reuniao_cliente", "assessoria", "encontro_consultoria"];
const semana = (m: unknown, t: unknown): Janelas => ({ seg: [m, t], ter: [m, t], qua: [m, t], qui: [m, t], sex: [m] } as Janelas);
const JANELAS = [semana(manha(R), tarde(RG)), semana(manha(RA), tarde(R)), semana(manha(RG), tarde(RA))];
const JANELA_ESP = semana(manha(["escalacao"]), tarde(["escalacao", "treinamento", "gravacao"])); // especialista: manhã para escalação, tarde escalação/treinamento/gravação
const CORES = ["#0d607d", "#6d28d9", "#047857", "#b45309", "#be185d"];
const especialistas = (equipe?.especialistas ?? [
  { nome: "Marcos Oliveira", email: "marcos.oliveira@place2u.com.br" }, { nome: "Ricardo", email: "ricardo@place2u.com.br" }, { nome: "Luis Fernando", email: "luis.fernando@place2u.com.br" },
]).map((e, i) => ({ nome: e.nome, email: e.email, cor: e.cor ?? CORES[i % CORES.length], funcao: e.funcao ?? "consultor", janelas: e.funcao === "especialista" ? JANELA_ESP : JANELAS[i % JANELAS.length] }));
const E: string[] = [];
for (const [i, e] of especialistas.entries()) {
  const uid = await usuario(e.email, e.nome, "especialista");
  const [r] = await sql`INSERT INTO especialistas (usuario_id, nome, email_google, cor, ordem, funcao, janelas) VALUES (${uid}, ${e.nome}, ${e.email}, ${e.cor}, ${i}, ${e.funcao}, ${sql.json(e.janelas as never)}) RETURNING id`;
  E.push(r.id);
}

const clientes = [["Acme Importados", "Ana Souza"], ["Bella Casa Decor", "Bruno Lima"], ["TechShop BR", "Carla Mendes"], ["Vida Pet", "Diego Ramos"]];
const C: string[] = [];
for (const [empresa, nome] of clientes) {
  const [r] = await sql`INSERT INTO clientes (nome, empresa, email, telefone) VALUES (${nome}, ${empresa}, ${`${nome.split(" ")[0].toLowerCase()}@${empresa.split(" ")[0].toLowerCase()}.com.br`}, '11999990000') RETURNING id`;
  C.push(r.id);
}

const hoje = todaySP();
const entregaveis = ["Diagnóstico da conta", "Plano de 90 dias", "Otimização de 10 anúncios", "Relatório mensal"];
const CONS = especialistas.map((e, i) => (e.funcao === "consultor" ? i : -1)).filter((i) => i >= 0); // índices dos consultores
const ESP = especialistas.map((e, i) => (e.funcao === "especialista" ? i : -1)).filter((i) => i >= 0);
const pos = (n: number) => (CONS.length ? CONS[n % CONS.length] : n % E.length);
const contratos = ([[0, 0, "consultoria", 2], [1, 0, "assessoria", 4], [2, 1, "assessoria", 4], [3, 1, "consultoria", 2], [0, 2, "assessoria", 4]] as const).map(([c, e, t, r]) => [c, pos(e), t, r] as const);
const K: string[] = [];
for (const [ci, ei, tipo, rpm] of contratos) {
  const [r] = await sql`INSERT INTO contratos (cliente_id, especialista_id, tipo, inicio, fim, reunioes_por_mes, entregaveis_padrao)
    VALUES (${C[ci]}, ${E[ei]}, ${tipo}, ${addDaysIso(hoje, -40)}, ${addDaysIso(hoje, 140)}, ${rpm}, ${sql.json(entregaveis)}) RETURNING id`;
  K.push(r.id);
  for (const t of entregaveis) await sql`INSERT INTO tarefas (contrato_id, titulo, responsavel, prazo) VALUES (${r.id}, ${t}, 'especialista', ${addDaysIso(hoje, 30)})`;
}

// 30 eventos espalhados de -30 a +30 dias, só em dia útil e dentro das janelas (manhã 09/10/11, tarde 14/15/16)
const ehUtil = (d: string) => { const w = new Date(`${d}T12:00:00Z`).getUTCDay(); return w >= 1 && w <= 5; };
const HORAS = ["09:00", "10:00", "11:00", "14:00", "15:00", "16:00"];
let n = 0, idx = 0;
const EV: string[] = [];
for (let dia = addDaysIso(hoje, -30); n < 30 && dia <= addDaysIso(hoje, 40); dia = addDaysIso(dia, 1)) {
  if (!ehUtil(dia)) continue;
  idx++;
  if (idx % 3 === 2) continue; // alguns dias úteis ficam sem nada
  const ei = pos(n), ci = n % 4, hora = HORAS[(n * 2) % HORAS.length];
  const tipo = n % 5 === 4 ? "gravacao" : n % 7 === 6 ? "encontro_consultoria" : n % 11 === 10 ? "interno" : "reuniao_cliente";
  const contrato = tipo === "reuniao_cliente" ? contratos.findIndex(([c, e]) => c === ci && e === ei) : -1;
  const titulo = tipo === "gravacao" ? `Gravação · Reels "3 erros no Mercado Livre"` : tipo === "encontro_consultoria" ? "Encontro da consultoria" : tipo === "interno" ? "Alinhamento interno" : `Reunião · ${clientes[ci][0]}`;
  const inicio = horaSP(dia, hora), fim = new Date(new Date(inicio).getTime() + 60 * 60_000).toISOString();
  const [r] = await sql`INSERT INTO eventos ${sql({ especialista_id: E[ei], tipo, titulo, inicio, fim, contrato_id: contrato >= 0 ? K[contrato] : null, cliente_id: tipo === "reuniao_cliente" ? C[ci] : null,
    origem: tipo === "gravacao" ? "marketing" : "painel", status: dia < hoje ? "realizado" : "marcado" })} RETURNING id`;
  EV.push(r.id);
  n++;
  // dois no mesmo dia de vez em quando (especialistas diferentes)
  if (idx % 6 === 0 && n < 30) {
    const ej = pos(n + 1), hj = HORAS[(n * 2 + 3) % HORAS.length];
    const [r2] = await sql`INSERT INTO eventos ${sql({ especialista_id: E[ej], tipo: "reuniao_cliente", titulo: `Reunião · ${clientes[(ci + 1) % 4][0]}`, inicio: horaSP(dia, hj), fim: new Date(new Date(horaSP(dia, hj)).getTime() + 3600_000).toISOString(),
      cliente_id: C[(ci + 1) % 4], contrato_id: K[contratos.findIndex(([c, e]) => c === (ci + 1) % 4 && e === ej)] ?? null, origem: "painel", status: dia < hoje ? "realizado" : "marcado" })} RETURNING id`;
    EV.push(r2.id); n++;
  }
}

// hoje sempre tem movimento (a tela Hoje precisa de exemplo), inclusive um compromisso "agora"
if (ehUtil(hoje) && CONS.length) {
  const agoraH = Number(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }));
  const hs = [...new Set([String(Math.min(Math.max(agoraH, 7), 20)).padStart(2, "0") + ":00", "09:00", "11:00", "15:00"])].slice(0, 4);
  for (const [i, h] of hs.entries()) {
    const ci = i % 4, ei = pos(i + 7);
    await sql`INSERT INTO eventos ${sql({ especialista_id: E[ei], tipo: "reuniao_cliente", titulo: `Reunião · ${clientes[ci][0]}`, inicio: horaSP(hoje, h), fim: new Date(new Date(horaSP(hoje, h)).getTime() + 3600_000).toISOString(),
      cliente_id: C[ci], contrato_id: K[contratos.findIndex(([c, e]) => c === ci && e === ei)] ?? null, origem: "painel", status: "marcado", confirmacao: i % 2 ? "pendente" : "confirmado" })}`.catch(() => undefined);
  }
}

// escalações e treinamentos de demonstração na agenda dos especialistas (próximas 2 semanas)
if (ESP.length && CONS.length) {
  let k = 0;
  for (let dia = addDaysIso(hoje, 1); k < 6 && dia <= addDaysIso(hoje, 14); dia = addDaysIso(dia, 1)) {
    if (!ehUtil(dia)) continue;
    const esp = E[ESP[k % ESP.length]], cons = E[CONS[k % CONS.length]], contrato = K[k % K.length];
    const [ini, fim] = k % 2 ? ["10:00", "10:30"] : ["15:00", "16:00"];
    await sql`INSERT INTO eventos ${sql({ especialista_id: esp, tipo: k % 2 ? "escalacao" : "treinamento", titulo: k % 2 ? `[Place2u] Escalação — ${clientes[k % 4][0]} · ${especialistas[CONS[k % CONS.length]].nome.split(" ")[0]} com ${especialistas[ESP[k % ESP.length]].nome}` : `[Place2u] Treinamento — ${especialistas[ESP[k % ESP.length]].nome} para ${especialistas[CONS[k % CONS.length]].nome.split(" ")[0]}`,
      inicio: horaSP(dia, ini), fim: horaSP(dia, fim), contrato_id: k % 2 ? contrato : null, participantes: [cons], origem: "painel", confirmacao: "confirmado" })}`;
    k++;
  }
}

// rituais recorrentes (gerados pelo job/na hora)
if (ESP.length && CONS.length) {
  const { gerarRituais } = await import("./modules/rituais.service.ts");
  await sql`INSERT INTO rituais (nome, tipo, dono_id, participantes, dia_semana, hora, duracao_min, periodicidade) VALUES
    ('Formação de consultores', 'treinamento', ${E[ESP[0]]}, ${CONS.map((i) => E[i])}, 2, '09:00', 90, 'semanal'),
    ('Reunião entre times', 'interno', ${E[ESP[0]]}, ${E.filter((_, i) => i !== ESP[0])}, 1, '08:30', 30, 'semanal')`;
  await gerarRituais();
}

// 2 gravações com transcrição fake e 1 plano aprovado (reuniões passadas com contrato)
const passadas = await sql<{ id: string; contrato_id: string }[]>`SELECT id, contrato_id FROM eventos WHERE status = 'realizado' AND contrato_id IS NOT NULL ORDER BY inicio DESC LIMIT 2`;
for (const ev of passadas) {
  await sql`INSERT INTO gravacoes (evento_id, fonte, arquivo_url, transcricao, transcricao_em, status) VALUES (${ev.id}, 'upload', '/files/gravacoes/demo.mp4',
    'Transcrição de demonstração: revisamos os anúncios com pior conversão, decidimos trocar as fotos principais e ativar o Mercado Ads com orçamento de teste. Próximo passo: cliente envia o catálogo atualizado até sexta.', now(), 'pronta')`;
}
if (passadas[0]) {
  const [p] = await sql`INSERT INTO planos (evento_id, contrato_id, resumo, decisoes, proximos_passos, aprovado_em, aprovado_por)
    VALUES (${passadas[0].id}, ${passadas[0].contrato_id}, 'Foco em conversão: fotos novas e teste de Ads.', ${sql.json(["Trocar fotos principais dos 10 anúncios top", "Ativar Mercado Ads com R$ 300 de teste"])},
      ${sql.json([{ titulo: "Enviar catálogo atualizado", responsavel: "cliente", prazo_dias: 3 }, { titulo: "Subir fotos novas", responsavel: "especialista", prazo_dias: 7 }])}, now(), (SELECT id FROM usuarios WHERE papel = 'admin' LIMIT 1)) RETURNING id`;
  await sql`INSERT INTO tarefas (contrato_id, plano_id, titulo, responsavel, prazo) VALUES (${passadas[0].contrato_id}, ${p.id}, 'Enviar catálogo atualizado', 'cliente', ${addDaysIso(hoje, 3)}), (${passadas[0].contrato_id}, ${p.id}, 'Subir fotos novas', 'especialista', ${addDaysIso(hoje, 7)})`;
}

await import("./seed-mfit.ts"); // nível, onde paramos, diagnósticos, planos completos e lição de casa
console.log(`demo criada: ${E.length} especialistas, ${C.length} clientes, ${K.length} contratos, ${EV.length} eventos.`);
console.log(`logins (todos com senha ${SENHA}): ${[...(equipe?.usuarios ?? []).map((u) => u.email), ...especialistas.map((e) => e.email)].join(" · ") || "david@place2u.com.br · marketing@place2u.com.br + especialistas"}`);
await (await import("./modules/acesso-cliente.service.ts")).garantirUsuarios(); // todo cliente com e-mail tem o usuário dele
await sql.end();
