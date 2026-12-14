/**
 * Implantação D0–D7 (PR-01): estado do checklist de um contrato (marcas à mão + o que o sistema já sabe),
 * abertura junto com o contrato novo e a rodada diária (cobrança do cliente em D2/D4, aviso de D7 vencido).
 */
import { z } from "zod";
import { sql } from "../db.ts";
import { implantacao as I, liberacao as L, todaySP } from "@place2u/domain";
import { emitirRotina } from "./automacao.service.ts";
import { telefoneWhats } from "./avisos.service.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";

type Row = Record<string, any>;
const iso = (d: unknown) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);

/** Abre a implantação do contrato (D0 = hoje, ou o início se for depois). Idempotente. */
export async function abrirImplantacao(contratoId: string, inicio: string, db: any = sql) {
  const hoje = todaySP();
  await db`INSERT INTO implantacoes (contrato_id, d0) VALUES (${contratoId}, ${inicio > hoje ? inicio : hoje}) ON CONFLICT DO NOTHING`;
}

/** O que segura a agenda deste contrato. Null = contrato sem implantação (de antes do processo): nada trava. */
export async function lerLiberacao(contratoId: string): Promise<L.Liberacao | null> {
  const [r] = await sql<Row[]>`SELECT i.liberacao, i.passos, k.tipo, (array_to_string(k.produtos, ' ') || ' ' || k.entregaveis_padrao::text) ~* 'cadastro' AS bonus,
      o.respostas->'fiscal' AS fiscal, coalesce(o.respostas->>'momento', (SELECT j.personagem->>'momento' FROM jogos j WHERE j.contrato_id = k.id)) AS momento,
      (EXISTS (SELECT 1 FROM documentos d WHERE d.contrato_id = k.id AND d.assinado_em IS NOT NULL)
        OR EXISTS (SELECT 1 FROM pp_pedidos p WHERE p.cliente_id = k.cliente_id AND p.origem IS DISTINCT FROM 'portal' AND p.contrato->>'status' = 'assinado')) AS assinado
    FROM implantacoes i JOIN contratos k ON k.id = i.contrato_id LEFT JOIN onboarding_clientes o ON o.cliente_id = k.cliente_id WHERE i.contrato_id = ${contratoId}`;
  if (!r) return null;
  const marcas = r.liberacao as L.Marcas, antigo = r.passos?.acessos; // marcado no checklist antes de existir a liberação
  if (antigo && !marcas.acesso) marcas.acesso = { estado: "aprovado", em: antigo.em, por: antigo.por };
  return L.situacao({ tipo: r.tipo, momento: r.momento, bonus: !!r.bonus, assinado: r.assinado, marcas, fiscal: r.fiscal });
}

export async function estadoImplantacao(contratoId: string, hoje = todaySP()) {
  const [im] = await sql<Row[]>`SELECT i.*, k.cliente_id, o.respostas->'fiscal' AS fiscal, o.concluido_em AS entrada_em FROM implantacoes i JOIN contratos k ON k.id = i.contrato_id LEFT JOIN onboarding_clientes o ON o.cliente_id = k.cliente_id WHERE i.contrato_id = ${contratoId}`;
  if (!im) return null;
  const d0 = iso(im.d0), desde = `${d0}T00:00:00-03:00`;
  const [auto] = await sql<Row[]>`SELECT
      EXISTS (SELECT 1 FROM whatsapp_grupos g WHERE g.cliente_id = ${im.cliente_id}) AS grupo,
      EXISTS (SELECT 1 FROM eventos ev WHERE ev.contrato_id = ${contratoId} AND ev.status = 'realizado' AND ev.inicio >= ${desde}) AS kickoff,
      EXISTS (SELECT 1 FROM planos p WHERE p.contrato_id = ${contratoId} AND p.aprovado_em >= ${desde}) AS plano30`;
  const lib = await lerLiberacao(contratoId), acesso = !!lib?.itens.some((i) => i.chave === "acesso" && i.estado === "aprovado");
  // um formulário só: o que ele informou na entrada vale aqui, e o que a equipe corrigiu na ficha fica por cima
  const pre: I.PreRequisitos = { ...(im.fiscal ? { ...im.fiscal, inscricao_estadual: im.fiscal.inscricao_estadual || "Isento ou não informado" } : {}), ...(acesso ? { subconta: true } : {}), ...(im.prerequisitos ?? {}) }, falta = I.faltam(pre);
  const manuais = im.passos ?? {};
  const feitos: Partial<Record<I.Chave, boolean>> = { ...Object.fromEntries(Object.keys(manuais).map((k) => [k, true])), prerequisitos: !falta.length };
  for (const k of ["grupo", "kickoff", "plano30"] as const) if (auto![k]) feitos[k] = true;
  if (acesso) feitos.acessos = true;
  if (im.entrada_em) feitos.contexto = true; // o resumo do onboarding chega pronto ao consultor
  if (lib?.completa) feitos.apta = true;
  const s = I.situacao(feitos, d0, hoje);
  return { d0, ...s, passos: s.passos.map((p) => ({ ...p, marca: manuais[p.chave] ?? null })), prerequisitos: pre, faltam: falta, concluida_em: im.concluida_em, liberacao: lib };
}

/** Rodada (a cada 30 min, das 9h em diante): fecha as concluídas, cobra o cliente em D2/D4, avisa D7 vencido. */
export async function rodadaImplantacao() {
  const hora = Number(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }));
  const abertas = await sql<Row[]>`SELECT i.contrato_id, cl.nome AS cliente, coalesce(cl.empresa, cl.nome) AS empresa, cl.telefone AS cliente_fone, cl.token_publico, e.nome AS consultor, e.telefone AS consultor_fone
    FROM implantacoes i JOIN contratos k ON k.id = i.contrato_id JOIN clientes cl ON cl.id = k.cliente_id JOIN especialistas e ON e.id = k.especialista_id
    WHERE i.concluida_em IS NULL AND k.status = 'ativo'`;
  if (!abertas.length) return 0;
  const gestores = await sql<Row[]>`SELECT e.nome, e.telefone FROM especialistas e JOIN usuarios u ON u.id = e.usuario_id WHERE u.papel = 'admin' AND e.ativo`;
  for (const a of abertas) {
    const s = await estadoImplantacao(a.contrato_id);
    if (!s) continue;
    if (s.concluida) { await sql`UPDATE implantacoes SET concluida_em = now() WHERE contrato_id = ${a.contrato_id}`; continue; }
    if (hora < 9) continue;
    const cobrar = I.diaDeCobrar(s.dia, s.faltam);
    if (cobrar) await emitirRotina("implantacao.cobrar_cliente", `impl:${a.contrato_id}:${cobrar}`,
      { cliente: a.cliente.split(" ")[0], empresa: a.empresa, consultor: a.consultor.split(" ")[0], dia: cobrar, lista: s.faltam.map((f) => `• ${f}`).join("\n"), link_cliente: `${urlBase()}/c/${a.token_publico}` },
      { cliente: [{ fone: telefoneWhats(a.cliente_fone), nome: a.cliente }] });
    if (I.d7Vencido(s)) await emitirRotina("implantacao.atrasada", `impl:${a.contrato_id}:d7`,
      { consultor: a.consultor.split(" ")[0], empresa: a.empresa, dia: `D${s.dia}`, lista: s.passos.filter((p) => !p.feito).map((p) => p.titulo.split(" (")[0]).join("; ") },
      { consultor: [{ fone: telefoneWhats(a.consultor_fone), nome: a.consultor }], gestor: gestores.map((g) => ({ fone: telefoneWhats(g.telefone), nome: g.nome })) });
  }
  return abertas.length;
}

/** Implantações em andamento (da carteira, ou todas), para a Fila de atendimento. */
export async function implantacoesAbertas(especialistaId: string | null) {
  const ks = await sql<Row[]>`SELECT i.contrato_id, k.cliente_id, coalesce(cl.empresa, cl.nome) AS cliente FROM implantacoes i JOIN contratos k ON k.id = i.contrato_id JOIN clientes cl ON cl.id = k.cliente_id
    WHERE i.concluida_em IS NULL AND k.status = 'ativo' ${especialistaId ? sql`AND k.especialista_id = ${especialistaId}` : sql``} ORDER BY i.d0 LIMIT 100`;
  const out = [];
  for (const k of ks) { const s = await estadoImplantacao(k.contrato_id); if (s && !s.concluida) out.push({ ...k, dia: s.dia, feitos: s.feitos, total: s.passos.length, atrasados: s.atrasados }); }
  return out;
}

/** Validação do formulário de pré-requisitos (portal do cliente e ficha). Nunca aceita senha: só o que identifica. */
export const preSchema = z.object({
  cnpj: z.string().trim().max(20).optional(), inscricao_estadual: z.string().trim().max(30).optional(),
  certificado_a1: z.enum(["tem", "nao_tem", "vencido"]).optional(), regime: z.enum(["mei", "simples", "presumido", "real"]).optional(),
  subconta: z.boolean().optional(), decisor: z.string().trim().max(120).optional(), quem_paga: z.string().trim().max(120).optional(),
});
export async function salvarPreRequisitos(contratoId: string, p: z.infer<typeof preSchema>) {
  await sql`UPDATE implantacoes SET prerequisitos = prerequisitos || ${sql.json(p as never)} WHERE contrato_id = ${contratoId}`;
}
