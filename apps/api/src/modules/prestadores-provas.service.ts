/**
 * Prestadores PJ — provas: entrega do mês com evidência (trava da nota), declaração de autonomia, sinais de risco e dossiê.
 * O dossiê junta o que de fato aconteceu (contrato aceito, notas, pagamentos contra nota, entregas conferidas, recessos combinados,
 * declaração do prestador) e mostra também os sinais de risco: serve para o advogado, não para esconder problema.
 * Regras puras em packages/domain/src/prestadores-provas.ts.
 */
import { createHash } from "node:crypto";
import { prestadores as PJ, provasPJ as PV, todaySP } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { AppError, notFound } from "../lib/http.ts";
import { avisar, telefoneWhats } from "./avisos.service.ts";
import { enviarEmail } from "./email.service.ts";
import { mensagensLigadas } from "../lib/mensagens.ts";
import { enviarWhatsApp, whatsappConectado } from "./whatsapp.service.ts";
import { configPJ, evento } from "./prestadores-pj.service.ts";

type Row = Record<string, any>;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const comp = (c: unknown) => (c instanceof Date ? c.toISOString().slice(0, 10) : String(c).slice(0, 10));

/* ───────── entregas ───────── */

export const entregasDe = async (prestadorId: string) =>
  (await sql<Row[]>`SELECT id, prestador_id, competencia::text, descricao, evidencias, hash, status, enviada_em, conferida_por, conferida_em, observacao FROM pj_entregas WHERE prestador_id = ${prestadorId} ORDER BY competencia DESC, enviada_em DESC LIMIT 36`) as unknown as (PV.Entrega & Row)[];

/** o prestador registra o que entregou no mês (ou reenvia depois de um pedido de ajuste) */
export async function enviarEntrega(p: Row, b: { competencia: string; descricao: string; evidencias: PV.Evidencia[] }, meta: { ip: string | null }) {
  const cfg = await configPJ();
  const falta = PV.faltaNaEntrega(b, cfg.provas);
  if (falta.length) throw new AppError(422, `Para enviar: ${falta.join("; ")}.`);
  const [conferida] = await sql`SELECT 1 FROM pj_entregas WHERE prestador_id = ${p.id} AND competencia = ${b.competencia} AND status = 'conferida'`;
  if (conferida) throw new AppError(409, "A entrega deste mês já foi conferida.");
  const hash = sha256(JSON.stringify([b.descricao, b.evidencias]));
  const e = await sql.begin(async (tx) => {
    // uma em aberto por mês: reenviar substitui a que estava aguardando ou em ajuste
    await tx`DELETE FROM pj_entregas WHERE prestador_id = ${p.id} AND competencia = ${b.competencia} AND status <> 'conferida'`;
    const [r] = await tx<Row[]>`INSERT INTO pj_entregas (prestador_id, competencia, descricao, evidencias, hash, enviada_ip) VALUES (${p.id}, ${b.competencia}, ${b.descricao}, ${tx.json(b.evidencias as never)}, ${hash}, ${meta.ip}) RETURNING id, status, hash`;
    return r!;
  });
  await evento(p.id, "entrega_enviada", `Entrega de ${PJ.rotuloCompetencia(b.competencia)} enviada com ${b.evidencias.length} evidência(s)`, "prestador");
  return e;
}

export async function conferirEntrega(id: string, b: { aceitar: boolean; observacao?: string | null }, por: string) {
  if (!b.aceitar && !b.observacao?.trim()) throw new AppError(422, "Diga o que precisa ser ajustado.");
  const [e] = await sql<Row[]>`UPDATE pj_entregas SET status = ${b.aceitar ? "conferida" : "ajuste"}, conferida_por = ${por}, conferida_em = now(), observacao = ${b.observacao ?? null} WHERE id = ${id} AND status = 'enviada' RETURNING id, prestador_id, competencia::text, status`;
  if (!e) throw new AppError(409, "Esta entrega não está aguardando conferência.");
  await evento(e.prestador_id, b.aceitar ? "entrega_conferida" : "entrega_ajuste", b.aceitar ? `Entrega de ${PJ.rotuloCompetencia(e.competencia)} conferida` : `Ajuste pedido na entrega de ${PJ.rotuloCompetencia(e.competencia)}: ${b.observacao}`, por);
  if (!b.aceitar) {
    const [p] = await sql<Row[]>`SELECT nome, telefone, email, token FROM pj_prestadores WHERE id = ${e.prestador_id}`;
    await falar(p!, "Ajuste na entrega", `${String(p!.nome).split(" ")[0]}, a entrega de ${PJ.rotuloCompetencia(e.competencia)} precisa de um ajuste: ${b.observacao}. Reenvie pelo portal: ${env.PUBLIC_URL}/pj/${p!.token}`);
  }
  return e;
}

/** a trava da nota (aprovar, aprovar sozinho e pagar passam por aqui): null = pode */
export async function travaDaNota(prestadorId: string, competencia: unknown): Promise<string | null> {
  const cfg = await configPJ();
  if (!cfg.provas.exige_entrega) return null;
  const es = await sql<Row[]>`SELECT competencia::text, status FROM pj_entregas WHERE prestador_id = ${prestadorId} AND competencia = ${comp(competencia).slice(0, 7) + "-01"}`;
  return PV.travaDoPagamento(cfg.provas, comp(competencia), es as never);
}

/* ───────── declaração de autonomia ───────── */

export async function declararAutonomia(p: Row, b: Record<PV.ChaveAutonomia, boolean> & { nome: string }, meta: { ip: string | null }) {
  const a = { ...b, em: new Date().toISOString(), ip: meta.ip };
  await sql`UPDATE pj_prestadores SET autonomia = ${sql.json(a as never)}, atualizado_em = now() WHERE id = ${p.id}`;
  const nao = PV.PERGUNTAS_AUTONOMIA.filter((q) => !b[q.k]).length;
  await evento(p.id, "declaracao_autonomia", `Declaração de autonomia respondida por ${b.nome}${nao ? ` (${nao} resposta(s) "não")` : ""}`, "prestador");
  if (nao) await avisar(`pj-autonomia:${p.id}:${a.em.slice(0, 10)}`, `⚠️ ${p.nome} respondeu "não" a ${nao} pergunta(s) da declaração de autonomia. Veja os sinais na ficha.`, { discord: true });
  return { ok: true };
}

/* ───────── sinais e dossiê ───────── */

async function fatos(p: Row): Promise<PV.FatosPrestador> {
  const hoje = todaySP();
  const [n] = await sql<Row[]>`SELECT count(*) FILTER (WHERE status_fiscal = 'autorizada')::int AS notas FROM pj_notas WHERE prestador_id = ${p.id} AND criado_em > now() - interval '12 months'`;
  const [e] = await sql<Row[]>`SELECT count(*)::int AS n FROM pj_entregas WHERE prestador_id = ${p.id} AND status = 'conferida' AND conferida_em > now() - interval '12 months'`;
  const [c] = await sql`SELECT 1 FROM pj_documentos WHERE prestador_id = ${p.id} AND tipo = 'contrato' AND status = 'aceito' LIMIT 1`;
  const [a] = await sql<Row[]>`SELECT count(*)::int AS n FROM rh_ausencias WHERE prestador_id = ${p.id} AND tipo <> 'recesso'`;
  const inicio = p.inicio_em ? comp(p.inicio_em) : null;
  return {
    status: p.status, cnpj: p.cnpj, regime: p.regime, pix_tipo: p.pix_tipo, valor_mensal_centavos: p.valor_mensal_centavos, vt_diaria_centavos: p.vt_diaria_centavos, dias_presenciais_semana: p.dias_presenciais_semana,
    meses_de_contrato: inicio ? Math.max(0, Math.floor((Date.parse(hoje) - Date.parse(inicio)) / (30.44 * 86_400_000))) : 0,
    contrato_aceito: !!c, notas_12m: n!.notas,
    // toda nota paga aqui tem nota por trás (o pagamento é registrado sobre a nota); o campo fica para importações futuras
    pagamentos_sem_nota_12m: 0, entregas_conferidas_12m: e!.n, autonomia: p.autonomia ?? null, ferias_ou_falta_lancadas: a!.n,
  };
}
export async function sinaisDe(p: Row) { const s = PV.sinaisDeRisco(await fatos(p)); return { sinais: s, grau: PV.grauGeral(s) }; }

/** os sinais de todos os ativos, para a lista (quem precisa de atenção primeiro) */
export async function sinaisDaBase() {
  const ps = await sql<Row[]>`SELECT * FROM pj_prestadores WHERE status = 'ativo'`;
  const out: { id: string; nome: string; grau: string; sinais: PV.Sinal[] }[] = [];
  // ponytail: quatro consultas por prestador; com algumas dezenas de ativos é instantâneo. Agregar em uma consulta só se a base crescer muito.
  for (const p of ps) { const r = await sinaisDe(p); if (r.sinais.length) out.push({ id: p.id, nome: p.nome, ...r }); }
  return out.sort((a, b) => (a.grau === b.grau ? b.sinais.length - a.sinais.length : a.grau === "alto" ? -1 : 1));
}

export async function dossie(prestadorId: string, por: string) {
  const [p] = await sql<Row[]>`SELECT * FROM pj_prestadores WHERE id = ${prestadorId}`;
  if (!p) throw notFound("Prestador não encontrado.");
  const cfg = await configPJ();
  const [docs, notas, entregas, recessos, { sinais, grau }] = await Promise.all([
    sql<Row[]>`SELECT tipo, titulo, status, hash, criado_em, aceito_em, aceite->>'nome' AS aceito_por, aceite->>'ip' AS ip FROM pj_documentos WHERE prestador_id = ${p.id} AND status = 'aceito' ORDER BY aceito_em`,
    sql<Row[]>`SELECT competencia::text, numero, chave, valor_bruto_centavos, valor_liquido_centavos, aprovacao, pagamento, pago_em::text, pagamento_ref FROM pj_notas WHERE prestador_id = ${p.id} AND status_fiscal = 'autorizada' ORDER BY competencia`,
    sql<Row[]>`SELECT competencia::text, descricao, evidencias, hash, enviada_em, conferida_por, conferida_em FROM pj_entregas WHERE prestador_id = ${p.id} AND status = 'conferida' ORDER BY competencia`,
    sql<Row[]>`SELECT inicio::text, fim::text, status, observacao FROM rh_ausencias WHERE prestador_id = ${p.id} AND tipo = 'recesso' AND status = 'aprovado' ORDER BY inicio`,
    sinaisDe(p),
  ]);
  const dados = {
    gerado_em: new Date().toISOString(), gerado_por: por,
    contratante: { razao_social: cfg.tomador.razao_social, cnpj: PJ.formatarCNPJ(cfg.tomador.cnpj) },
    prestador: { nome: p.nome, razao_social: p.razao_social, cnpj: p.cnpj ? PJ.formatarCNPJ(p.cnpj) : null, regime: p.regime, funcao: p.cargo ?? p.atividade, inicio_em: p.inicio_em ? comp(p.inicio_em) : null, fim_em: p.fim_em ? comp(p.fim_em) : null, status: p.status, pagamento: p.pix_tipo ? `Pix (chave ${p.pix_tipo})` : null },
    documentos: docs, autonomia: p.autonomia ?? null, perguntas: PV.PERGUNTAS_AUTONOMIA, notas, entregas, recessos, sinais, grau,
  };
  const hash = sha256(JSON.stringify(dados));
  await evento(p.id, "dossie", `Dossiê gerado (código ${hash.slice(0, 12)})`, por);
  return { ...dados, hash };
}

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const br = (d: unknown) => (d ? comp(d).split("-").reverse().join("/") : "—");
const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
/** o dossiê em uma página para imprimir ou salvar em PDF pelo navegador */
export function dossieHtml(d: Awaited<ReturnType<typeof dossie>>): string {
  const linha = (cols: unknown[]) => `<tr>${cols.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`;
  const tabela = (cab: string[], linhas: unknown[][], vazio: string) => (linhas.length ? `<table><thead><tr>${cab.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${linhas.map(linha).join("")}</tbody></table>` : `<p class="vazio">${esc(vazio)}</p>`);
  const a = d.autonomia as Row | null;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Dossiê do contrato — ${esc(d.prestador.nome)}</title><style>
body{font:14px/1.5 system-ui,sans-serif;color:#111;max-width:820px;margin:32px auto;padding:0 24px}h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;margin:28px 0 8px;border-bottom:1px solid #ccc;padding-bottom:4px}
table{width:100%;border-collapse:collapse;font-size:13px}th,td{text-align:left;padding:5px 8px;border-bottom:1px solid #e5e5e5;vertical-align:top}th{font-size:11px;text-transform:uppercase;color:#555}
.vazio,.nota{color:#666}.alto{color:#b91c1c}.medio{color:#92400e}.cod{font-family:ui-monospace,monospace;font-size:12px;word-break:break-all}@media print{body{margin:0}}</style></head><body>
<h1>Dossiê do contrato de prestação de serviços</h1>
<p class="nota">${esc(d.contratante.razao_social)} (${esc(d.contratante.cnpj)}) × ${esc(d.prestador.razao_social ?? d.prestador.nome)}${d.prestador.cnpj ? ` (${esc(d.prestador.cnpj)})` : ""}<br>Gerado em ${esc(new Date(d.gerado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }))} por ${esc(d.gerado_por)}. Reúne registros do sistema; não é parecer jurídico.</p>
<h2>Partes e contrato</h2>
${tabela(["Representante", "Função contratada", "Regime", "Início", "Fim", "Situação", "Pagamento"], [[d.prestador.nome, d.prestador.funcao ?? "—", d.prestador.regime ?? "—", br(d.prestador.inicio_em), br(d.prestador.fim_em), d.prestador.status, d.prestador.pagamento ?? "—"]], "")}
<h2>Documentos aceitos</h2>
${tabela(["Documento", "Aceito em", "Por", "IP", "Código (SHA-256)"], d.documentos.map((x) => [x.titulo, new Date(x.aceito_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }), x.aceito_por, x.ip ?? "—", x.hash]), "Nenhum documento aceito no sistema.")}
<h2>Declaração de autonomia do prestador</h2>
${a ? `${tabela(["Pergunta", "Resposta"], d.perguntas.map((q) => [q.pergunta, a[q.k] ? "Sim" : "Não"]), "")}<p class="nota">Respondida por ${esc(a.nome)} em ${esc(new Date(a.em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }))}${a.ip ? `, IP ${esc(a.ip)}` : ""}.</p>` : `<p class="vazio">O prestador ainda não respondeu.</p>`}
<h2>Notas fiscais emitidas pela empresa do prestador e pagamentos</h2>
${tabela(["Mês", "Nota", "Valor", "Líquido", "Aprovação", "Pago em", "Referência"], d.notas.map((n) => [PJ.rotuloCompetencia(n.competencia), n.numero ?? "—", reais(n.valor_bruto_centavos), reais(n.valor_liquido_centavos), n.aprovacao, br(n.pago_em), n.pagamento_ref ?? "—"]), "Nenhuma nota registrada.")}
<h2>Entregas conferidas (o pagamento segue o que foi entregue)</h2>
${tabela(["Mês", "O que foi entregue", "Evidências", "Conferida por", "Código"], d.entregas.map((e) => [PJ.rotuloCompetencia(e.competencia), e.descricao, (e.evidencias as PV.Evidencia[]).map((x) => x.valor).join(" · "), `${e.conferida_por} em ${br(e.conferida_em)}`, String(e.hash).slice(0, 16)]), "Nenhuma entrega conferida.")}
<h2>Recessos combinados entre as empresas</h2>
${tabela(["De", "Até", "Observação"], d.recessos.map((r) => [br(r.inicio), br(r.fim), r.observacao ?? "—"]), "Nenhum recesso registrado.")}
<h2>Pontos de atenção</h2>
${d.sinais.length ? `<ul>${d.sinais.map((s) => `<li class="${s.grau}"><b>${esc(s.texto)}</b><br><span class="nota">${esc(s.corrigir)}</span></li>`).join("")}</ul>` : `<p class="vazio">Nenhum sinal nos registros do sistema.</p>`}
<h2>Integridade</h2><p class="cod">SHA-256 deste dossiê: ${esc(d.hash)}</p>
</body></html>`;
}

/* ───────── lembretes (rodam com a esteira) ───────── */

async function falar(p: Row, assunto: string, texto: string) {
  try {
    if (whatsappConectado() && (await mensagensLigadas()) && telefoneWhats(p.telefone)) return void (await enviarWhatsApp(telefoneWhats(p.telefone)!, texto));
    if (p.email) await enviarEmail(p.email, assunto, texto);
  } catch (e) { console.error("[pj] aviso de entrega", (e as Error).message); }
}
export async function rodadaProvas(hoje = todaySP()) {
  const cfg = await configPJ();
  const ps = await sql<Row[]>`SELECT id, nome, telefone, email, token FROM pj_prestadores WHERE status = 'ativo'`;
  const sugestoes = await sql<Row[]>`SELECT id, prestador_id, competencia::text, prazo::text FROM pj_sugestoes WHERE status = 'enviada' AND prazo >= ${hoje}`;
  const entregas = await sql<Row[]>`SELECT id, prestador_id, competencia::text, status, enviada_em FROM pj_entregas WHERE enviada_em > now() - interval '90 days'`;
  const porId = new Map(ps.map((p) => [p.id, p]));
  const plano = PV.planejarProvas(hoje, cfg.provas, { sugestoes: sugestoes as never, entregas: entregas.map((e) => ({ ...e, enviada_em: new Date(e.enviada_em).toISOString() })) as never, nomes: Object.fromEntries(ps.map((p) => [p.id, p.nome])) });
  for (const l of plano) {
    const p = porId.get(l.prestadorId); if (!p) continue;
    if (l.para === "gestao") { await avisar(`pj:${l.chave}`, l.texto, { discord: true }); continue; }
    const [nova] = await sql`INSERT INTO pj_eventos (prestador_id, tipo, chave, detalhe) VALUES (${p.id}, 'lembrete', ${l.chave}, ${l.texto}) ON CONFLICT (prestador_id, chave) WHERE chave IS NOT NULL DO NOTHING RETURNING id`;
    if (nova) await falar(p, "Entrega do mês", `${l.texto} ${env.PUBLIC_URL}/pj/${p.token}`);
  }
  return { lembretes: plano.length };
}
