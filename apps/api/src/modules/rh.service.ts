/**
 * RH e departamento pessoal — serviço. Gatilhos:
 *   pessoa cadastrada (CLT ou estágio) → abre o processo de admissão com a lista e os prazos
 *   desligamento marcado               → abre o processo de desligamento; concluído e na data, a pessoa fica inativa
 *   5 dias antes do vencimento         → gera o lote do mês seguinte (transporte e alimentação) como rascunho para conferir
 *   todo dia                           → avisa a gestão: férias a vencer, aviso e pagamento de férias, termo de estágio, item de processo atrasado
 * O que sai sozinho depende de esteira.ligada. As regras são puras: packages/domain/src/rh.ts.
 */
import { rh as RH, todaySP } from "@place2u/domain";
import { sql } from "../db.ts";
import { AppError, notFound } from "../lib/http.ts";
import { avisar } from "./avisos.service.ts";
import { configPJ } from "./prestadores-pj.service.ts";

type Row = Record<string, any>;
const iso = (d: unknown) => (d == null ? null : d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));
const avisarGestao = (chave: string, texto: string) => avisar(chave, texto, { discord: true });

/* ───────── leitura comum ───────── */

const pessoasRH = () => sql<Row[]>`SELECT * FROM rh_pessoas ORDER BY ativo DESC, nome`;
const pessoaRH = async (id: string) => { const [p] = await sql<Row[]>`SELECT * FROM rh_pessoas WHERE id = ${id}`; if (!p) throw notFound("Pessoa não encontrada."); return p; };

/** todas as ausências, com a chave da pessoa nas duas origens ("rh:<id>" ou "pj:<id>") */
async function ausencias(desde?: string) {
  const rows = await sql<Row[]>`SELECT a.*, coalesce(r.nome, p.nome) AS nome, CASE WHEN a.rh_pessoa_id IS NOT NULL THEN r.vinculo ELSE 'pj' END AS vinculo
    FROM rh_ausencias a LEFT JOIN rh_pessoas r ON r.id = a.rh_pessoa_id LEFT JOIN pj_prestadores p ON p.id = a.prestador_id
    WHERE ${desde ? sql`a.fim >= ${desde}` : sql`true`} ORDER BY a.inicio DESC LIMIT 500`;
  return rows.map((a): Row & { inicio: string; fim: string; pessoa: string } => ({ ...a, inicio: iso(a.inicio)!, fim: iso(a.fim)!, pessoa: a.rh_pessoa_id ? `rh:${a.rh_pessoa_id}` : `pj:${a.prestador_id}` }));
}

/** feriados da empresa (Datas importantes, tipo feriado); os anuais valem no ano pedido */
async function feriados(ano: string): Promise<string[]> {
  const rows = await sql<Row[]>`SELECT data::text, recorrente FROM datas_importantes WHERE tipo = 'feriado' AND alcance = 'empresa'`;
  return rows.map((r) => (r.recorrente === "anual" ? `${ano}${String(r.data).slice(4, 10)}` : String(r.data).slice(0, 10)));
}

/** quem pode entrar num lote: CLT e estagiários, mais os prestadores PJ com auxílio-transporte */
async function pessoasBeneficio(): Promise<(RH.PessoaBeneficio & { pix: string | null; cpf: string | null })[]> {
  const rh = await sql<Row[]>`SELECT * FROM rh_pessoas`;
  const pj = await sql<Row[]>`SELECT id, nome, status, inicio_em, fim_em, vt_diaria_centavos, dias_presenciais_semana, pix_chave, cpf FROM pj_prestadores WHERE vt_diaria_centavos > 0`;
  return [
    ...rh.map((p) => ({ pessoa: `rh:${p.id}`, nome: p.nome, vinculo: p.vinculo, ativo: p.ativo, inicio_em: iso(p.inicio_em), fim_em: iso(p.fim_em), vt_diaria_centavos: p.vt_diaria_centavos, dias_presenciais_semana: p.dias_presenciais_semana,
      va_diaria_centavos: p.va_diaria_centavos, vr_centavos: p.vr_centavos, salario_centavos: p.salario_centavos, pix: p.pix_chave, cpf: p.cpf })),
    // ponytail: para o PJ a vigência do contrato não corta os dias do lote (renova sozinho); quem sai fica inativo
    ...pj.map((p) => ({ pessoa: `pj:${p.id}`, nome: p.nome, vinculo: "pj" as const, ativo: p.status === "ativo", inicio_em: iso(p.inicio_em), fim_em: null, vt_diaria_centavos: p.vt_diaria_centavos, dias_presenciais_semana: p.dias_presenciais_semana,
      va_diaria_centavos: null, vr_centavos: null, salario_centavos: null, pix: p.pix_chave, cpf: p.cpf })),
  ];
}

/* ───────── pessoas ───────── */

const saldosDe = (p: Row, minhas: Row[], hoje: string) => {
  if (!p.inicio_em) return { ferias: null, recesso: null };
  const dias = (tipo: string) => minhas.filter((a) => a.tipo === tipo && a.status === "aprovado").reduce((s, a) => s + RH.diasDaAusencia(a as never), 0);
  if (p.vinculo === "clt") { const ps = RH.periodosFerias(iso(p.inicio_em)!, hoje, dias("ferias")); return { ferias: { saldo: RH.saldoFerias(ps), periodos: ps }, recesso: null }; }
  return { ferias: null, recesso: RH.recessoEstagio(iso(p.inicio_em)!, [hoje, iso(p.fim_em) ?? hoje].sort()[0]!, dias("recesso")) };
};

/** tudo que a tela mostra, de uma vez */
export async function painelRH() {
  const hoje = todaySP(), cfg = await configPJ();
  const [pessoas, aus, lotes, processos, candidatos, pj] = await Promise.all([
    pessoasRH(), ausencias(RH.somarDias(hoje, -400)),
    sql<Row[]>`SELECT id, tipo, competencia::text, total_centavos, status, jsonb_array_length(itens) AS pessoas, aprovado_por, pago_em::text, criado_em FROM rh_lotes ORDER BY competencia DESC, tipo LIMIT 24`,
    sql<Row[]>`SELECT id, tipo, titulo, rh_pessoa_id, base::text, itens, dados, status, criado_em, concluido_em FROM rh_processos WHERE status = 'aberto' OR concluido_em > now() - interval '30 days' ORDER BY (status = 'aberto') DESC, base`,
    sql<Row[]>`SELECT id, processo_id, nome, email, telefone, etapa, observacao, atualizado_em FROM rh_candidatos ORDER BY criado_em`,
    sql<Row[]>`SELECT id, nome, cargo, vt_diaria_centavos, dias_presenciais_semana FROM pj_prestadores WHERE status = 'ativo' ORDER BY nome`,
  ]);
  return {
    hoje, esteira_ligada: cfg.esteira.ligada, rh: cfg.rh,
    pessoas: pessoas.map((p) => ({ ...p, inicio_em: iso(p.inicio_em), fim_em: iso(p.fim_em), ...saldosDe(p, aus.filter((a) => a.pessoa === `rh:${p.id}`), hoje) })),
    prestadores: pj,
    ausencias: aus.map(({ rh_pessoa_id: _r, prestador_id: _p, ...a }) => ({ ...a, dias: RH.diasDaAusencia(a) })),
    lotes,
    processos: processos.map((p) => ({ ...p, atrasados: RH.itensAtrasados(p.itens, hoje).length, proximo: RH.proximoItem(p.itens), candidatos: candidatos.filter((c) => c.processo_id === p.id) })),
  };
}

export interface DadosPessoa { nome: string; vinculo: "clt" | "estagio"; cargo?: string | null; cpf?: string | null; email?: string | null; telefone?: string | null; pix_chave?: string | null; inicio_em?: string | null; fim_em?: string | null;
  instituicao?: string | null; salario_centavos?: number | null; vt_diaria_centavos?: number | null; dias_presenciais_semana?: number | null; va_diaria_centavos?: number | null; vr_centavos?: number | null; seguro?: boolean; pasta_url?: string | null; observacoes?: string | null }
const limpo = (o: Row) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

/** cadastrar abre a admissão sozinho (com `ja_admitido`, não: é quem já estava na empresa) */
export async function criarPessoa(b: DadosPessoa & { ja_admitido?: boolean }, por: string) {
  const { ja_admitido, ...dados } = b;
  const [p] = await sql<Row[]>`INSERT INTO rh_pessoas ${sql(limpo(dados) as never)} RETURNING *`;
  if (!ja_admitido) await abrirProcesso({ tipo: p!.vinculo === "clt" ? "admissao_clt" : "admissao_estagio", titulo: `${RH.TIPOS_PROCESSO[p!.vinculo === "clt" ? "admissao_clt" : "admissao_estagio"]} — ${p!.nome}`, base: iso(p!.inicio_em) ?? todaySP(), rh_pessoa_id: p!.id }, por);
  return p!;
}
export async function editarPessoa(id: string, b: Partial<DadosPessoa> & { ativo?: boolean }) {
  const campos = limpo(b);
  if (!Object.keys(campos).length) throw new AppError(422, "Nada para alterar.");
  const [p] = await sql<Row[]>`UPDATE rh_pessoas SET ${sql(campos as never)}, atualizado_em = now() WHERE id = ${id} RETURNING *`;
  if (!p) throw notFound("Pessoa não encontrada.");
  return p;
}
/** marca o último dia e abre a lista de desligamento; a pessoa fica inativa quando a lista fecha e a data chega */
export async function desligarPessoa(id: string, ultimoDia: string, por: string) {
  const p = await pessoaRH(id);
  if (!p.ativo) throw new AppError(409, "Esta pessoa já está inativa.");
  const tipo = p.vinculo === "clt" ? "desligamento_clt" : "desligamento_estagio";
  const [aberto] = await sql`SELECT 1 FROM rh_processos WHERE rh_pessoa_id = ${id} AND tipo = ${tipo} AND status = 'aberto'`;
  if (aberto) throw new AppError(409, "O desligamento desta pessoa já está em andamento.");
  await sql`UPDATE rh_pessoas SET fim_em = ${ultimoDia}, atualizado_em = now() WHERE id = ${id}`;
  return abrirProcesso({ tipo, titulo: `${RH.TIPOS_PROCESSO[tipo]} — ${p.nome}`, base: ultimoDia, rh_pessoa_id: id }, por);
}

/* ───────── ausências ───────── */

export async function criarAusencia(b: { pessoa: string; tipo: RH.TipoAusencia; inicio: string; fim: string; observacao?: string | null; aprovar?: boolean }, por: string) {
  const [origem, id] = b.pessoa.split(":") as ["rh" | "pj", string];
  const hoje = todaySP();
  let vinculo: RH.Vinculo = "pj", avisos: string[] = [];
  if (origem === "rh") {
    const p = await pessoaRH(id); vinculo = p.vinculo;
    if (b.tipo === "ferias") {
      if (!p.inicio_em) throw new AppError(422, "Preencha a data de início da pessoa antes de lançar férias.");
      const minhas = (await ausencias()).filter((a) => a.pessoa === b.pessoa && a.tipo === "ferias" && a.status === "aprovado");
      const ps = RH.periodosFerias(iso(p.inicio_em)!, hoje, minhas.reduce((s, a) => s + RH.diasDaAusencia(a), 0));
      const aberto = ps.find((x) => x.saldo > 0);
      if (!aberto) throw new AppError(422, "Não há saldo de férias: nenhum período aquisitivo completo com dias a conceder.");
      // as já aprovadas que saíram deste mesmo período = as que começaram depois de ele ser adquirido
      const v = RH.validarFerias(b, minhas.filter((a) => a.inicio > aberto.aquisitivo_fim), aberto.saldo, hoje);
      if (v.erros.length) throw new AppError(422, v.erros.join(" "));
      avisos = v.avisos;
    }
  } else { const [p] = await sql`SELECT 1 FROM pj_prestadores WHERE id = ${id}`; if (!p) throw notFound("Prestador não encontrado."); }
  if (!RH.tiposDoVinculo(vinculo).includes(b.tipo)) throw new AppError(422, `${RH.TIPOS_AUSENCIA[b.tipo]} não se aplica a ${RH.VINCULOS[vinculo]}.`);
  if (b.fim < b.inicio) throw new AppError(422, "A data final é anterior à inicial.");
  const [sobrepoe] = await sql`SELECT 1 FROM rh_ausencias WHERE ${origem === "rh" ? sql`rh_pessoa_id = ${id}` : sql`prestador_id = ${id}`} AND status <> 'recusado' AND inicio <= ${b.fim} AND fim >= ${b.inicio}`;
  if (sobrepoe) throw new AppError(409, "Já existe uma ausência lançada nesse período.");
  const [a] = await sql<Row[]>`INSERT INTO rh_ausencias ${sql({ [origem === "rh" ? "rh_pessoa_id" : "prestador_id"]: id, tipo: b.tipo, inicio: b.inicio, fim: b.fim, observacao: b.observacao ?? null, criado_por: por,
    status: b.aprovar ? "aprovado" : "pedido", decidido_por: b.aprovar ? por : null } as never)} RETURNING id, status`;
  return { ...a!, avisos };
}
export async function decidirAusencia(id: string, aprovar: boolean, por: string) {
  const [a] = await sql<Row[]>`UPDATE rh_ausencias SET status = ${aprovar ? "aprovado" : "recusado"}, decidido_por = ${por} WHERE id = ${id} AND status = 'pedido' RETURNING id, status`;
  if (!a) throw new AppError(409, "Esta ausência já foi decidida.");
  return a;
}
export async function apagarAusencia(id: string) {
  const [a] = await sql`DELETE FROM rh_ausencias WHERE id = ${id} RETURNING id`;
  if (!a) throw notFound("Ausência não encontrada.");
  return { ok: true };
}

/* ───────── lotes do mês ───────── */

async function calcular(tipo: "vt" | "va", competencia: string, creditos: Record<string, number> = {}) {
  const cfg = await configPJ();
  const [pessoas, aus, fer] = await Promise.all([pessoasBeneficio(), ausencias(competencia), feriados(competencia.slice(0, 4))]);
  const itens = tipo === "vt" ? RH.calcularVT(competencia, pessoas, aus as never, fer, cfg.rh.regras, creditos) : RH.calcularVA(competencia, pessoas, aus as never, fer, cfg.rh.regras);
  return { itens, pessoas, regras: cfg.rh.regras };
}
/** gera o rascunho do lote (ou refaz, enquanto for rascunho, mantendo os créditos de dias já lançados). Lote aprovado não é refeito. */
export async function gerarLote(tipo: "vt" | "va", competencia: string, por: string) {
  const comp = RH.primeiroDia(competencia);
  const [atual] = await sql<Row[]>`SELECT id, status, itens FROM rh_lotes WHERE tipo = ${tipo} AND competencia = ${comp}`;
  if (atual && atual.status !== "rascunho") throw new AppError(409, "Este lote já foi aprovado. Para refazer, reabra o lote.");
  const creditos = Object.fromEntries(((atual?.itens ?? []) as RH.ItemLote[]).filter((i) => i.credito_dias).map((i) => [i.pessoa, i.credito_dias!]));
  const { itens } = await calcular(tipo, comp, creditos);
  const [l] = await sql<Row[]>`INSERT INTO rh_lotes (tipo, competencia, itens, total_centavos, criado_por) VALUES (${tipo}, ${comp}, ${sql.json(itens as never)}, ${RH.totalDoLote(itens)}, ${por})
    ON CONFLICT (tipo, competencia) DO UPDATE SET itens = EXCLUDED.itens, total_centavos = EXCLUDED.total_centavos RETURNING *`;
  return l!;
}
export const lote = async (id: string) => { const [l] = await sql<Row[]>`SELECT *, competencia::text FROM rh_lotes WHERE id = ${id}`; if (!l) throw notFound("Lote não encontrado."); return l; };
/** corrige os dias de uma pessoa (escala diferente, feriado local) ou lança o crédito de dias do transporte, e recalcula o item */
export async function ajustarItem(loteId: string, pessoa: string, a: { dias?: number; credito_dias?: number }) {
  const l = await lote(loteId);
  if (l.status !== "rascunho") throw new AppError(409, "Só dá para ajustar lote em rascunho.");
  const cfg = await configPJ(), p = (await pessoasBeneficio()).find((x) => x.pessoa === pessoa);
  const itens = l.itens as RH.ItemLote[], i = itens.findIndex((x) => x.pessoa === pessoa);
  if (i < 0 || !p) throw notFound("Pessoa fora deste lote.");
  const dias = a.dias ?? itens[i]!.dias;
  const novo = l.tipo === "vt" ? RH.itemVT(p, dias, cfg.rh.regras, a.credito_dias ?? itens[i]!.credito_dias ?? 0) : RH.itemVA(p, dias, cfg.rh.regras);
  itens[i] = { ...novo, obs: novo.obs ?? (a.dias != null && a.dias !== itens[i]!.dias ? "dias ajustados à mão" : itens[i]!.obs) };
  const [r] = await sql<Row[]>`UPDATE rh_lotes SET itens = ${sql.json(itens as never)}, total_centavos = ${RH.totalDoLote(itens)} WHERE id = ${loteId} RETURNING *`;
  return r!;
}
export async function mudarLote(loteId: string, acao: "aprovar" | "reabrir" | "pagar", por: string) {
  const de = { aprovar: "rascunho", reabrir: "aprovado", pagar: "aprovado" }[acao], para = { aprovar: "aprovado", reabrir: "rascunho", pagar: "pago" }[acao];
  const [l] = await sql<Row[]>`UPDATE rh_lotes SET status = ${para}, aprovado_por = ${acao === "aprovar" ? por : acao === "reabrir" ? null : sql`aprovado_por`}, pago_em = ${acao === "pagar" ? todaySP() : null}
    WHERE id = ${loteId} AND status = ${de} RETURNING *`;
  if (!l) throw new AppError(409, acao === "aprovar" ? "Este lote não está em rascunho." : "Este lote não está aprovado.");
  return l;
}
export async function csvLote(loteId: string) {
  const l = await lote(loteId), pessoas = await pessoasBeneficio();
  const por = new Map(pessoas.map((p) => [p.pessoa, p]));
  return { nome: `${l.tipo === "vt" ? "transporte" : "alimentacao"}-${String(l.competencia).slice(0, 7)}.csv`, csv: RH.csvDoLote(l.tipo, (l.itens as RH.ItemLote[]).map((i) => ({ ...i, pix: por.get(i.pessoa)?.pix, cpf: por.get(i.pessoa)?.cpf }))) };
}

/* ───────── processos e candidatos ───────── */

export async function abrirProcesso(b: { tipo: RH.TipoProcesso; titulo: string; base: string; rh_pessoa_id?: string | null; dados?: Row }, por: string) {
  const [p] = await sql<Row[]>`INSERT INTO rh_processos (tipo, titulo, rh_pessoa_id, base, itens, dados, criado_por) VALUES (${b.tipo}, ${b.titulo}, ${b.rh_pessoa_id ?? null}, ${b.base}, ${sql.json(RH.itensDoProcesso(b.tipo, b.base) as never)}, ${sql.json((b.dados ?? {}) as never)}, ${por}) RETURNING *`;
  return p!;
}
export async function marcarItem(processoId: string, k: string, feito: boolean, por: string, evidencia?: string | null) {
  const [p] = await sql<Row[]>`SELECT * FROM rh_processos WHERE id = ${processoId}`;
  if (!p) throw notFound("Processo não encontrado.");
  if (p.status === "cancelado") throw new AppError(409, "Este processo foi cancelado.");
  const itens = p.itens as RH.ItemProcesso[], i = itens.find((x) => x.k === k);
  if (!i) throw notFound("Item fora deste processo.");
  i.feito_em = feito ? new Date().toISOString() : null; i.por = feito ? por : null;
  // onde está a prova do item (link do documento assinado, do e-mail enviado, do comprovante)
  if (feito && evidencia) i.evidencia = evidencia; else if (!feito) delete i.evidencia;
  const ok = RH.processoConcluido(itens);
  const [r] = await sql<Row[]>`UPDATE rh_processos SET itens = ${sql.json(itens as never)}, status = ${ok ? "concluido" : "aberto"}, concluido_em = ${ok ? sql`now()` : null} WHERE id = ${processoId} RETURNING id, status, itens`;
  if (ok) await avisarGestao(`rh-processo-ok:${processoId}`, `✅ ${p.titulo}: lista concluída.`);
  return r!;
}
export async function cancelarProcesso(processoId: string) {
  const [p] = await sql<Row[]>`UPDATE rh_processos SET status = 'cancelado' WHERE id = ${processoId} AND status = 'aberto' RETURNING id`;
  if (!p) throw new AppError(409, "Só dá para cancelar processo em aberto.");
  return { ok: true };
}
const vaga = async (id: string) => { const [p] = await sql<Row[]>`SELECT id, titulo, dados FROM rh_processos WHERE id = ${id} AND tipo = 'vaga'`; if (!p) throw notFound("Vaga não encontrada."); return p; };
export async function novoCandidato(processoId: string, b: { nome: string; email?: string | null; telefone?: string | null; observacao?: string | null }) {
  await vaga(processoId);
  const [c] = await sql<Row[]>`INSERT INTO rh_candidatos ${sql({ processo_id: processoId, nome: b.nome, email: b.email ?? null, telefone: b.telefone ?? null, observacao: b.observacao ?? null } as never)} RETURNING *`;
  return c!;
}
/** muda a etapa e devolve o texto pronto para mandar ao candidato */
export async function moverCandidato(id: string, etapa: RH.EtapaCandidato, observacao?: string | null) {
  const [c] = await sql<Row[]>`UPDATE rh_candidatos SET etapa = ${etapa}, observacao = coalesce(${observacao ?? null}, observacao), atualizado_em = now() WHERE id = ${id} RETURNING *`;
  if (!c) throw notFound("Candidato não encontrado.");
  const v = await vaga(c.processo_id);
  return { ...c, mensagem: RH.mensagemCandidato(etapa, c.nome, v.dados?.cargo ?? String(v.titulo).replace(/^Vaga — /, "")) };
}

/** o pacote do mês para a contabilidade: movimentações tiradas do próprio sistema (texto para colar no e-mail) */
export async function pacoteFolha(competencia: string) {
  const comp = RH.primeiroDia(competencia);
  const [pessoas, aus, lotes] = await Promise.all([pessoasRH(), ausencias(comp), sql<Row[]>`SELECT itens FROM rh_lotes WHERE tipo = 'vt' AND competencia = ${comp}`]);
  return { competencia: comp, texto: RH.pacoteDaFolha({
    competencia: comp,
    pessoas: pessoas.map((p) => ({ id: `rh:${p.id}`, nome: p.nome, vinculo: p.vinculo, cargo: p.cargo, inicio_em: iso(p.inicio_em), fim_em: iso(p.fim_em), ativo: p.ativo })),
    ausencias: aus as never,
    descontos_vt: ((lotes[0]?.itens ?? []) as RH.ItemLote[]).map((i) => ({ pessoa: i.pessoa, desconto_centavos: i.desconto_centavos })),
  }) };
}

/* ───────── rodada (junto com a esteira) ───────── */

export async function rodadaRH(agora = new Date(), { forcar = false } = {}) {
  const cfg = await configPJ();
  if (!cfg.esteira.ligada) return { lotes: 0, avisos: 0 };
  const hora = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }).format(agora));
  if (!forcar && (hora < 9 || hora >= 20)) return { lotes: 0, avisos: 0 };
  const hoje = todaySP(agora);
  const [pessoas, aus, lotes, processos] = await Promise.all([
    pessoasRH(), ausencias(RH.somarDias(hoje, -3700)),
    sql<Row[]>`SELECT tipo, competencia::text FROM rh_lotes WHERE competencia >= ${RH.primeiroDia(hoje)}`,
    sql<Row[]>`SELECT id, titulo, itens, rh_pessoa_id, tipo, status, base::text FROM rh_processos WHERE status = 'aberto' OR (tipo LIKE 'desligamento%' AND status = 'concluido' AND concluido_em > now() - interval '90 days')`,
  ]);
  const plano = RH.planejarRH(hoje, cfg.rh, {
    pessoas: pessoas.map((p) => ({ id: p.id, nome: p.nome, vinculo: p.vinculo, ativo: p.ativo, inicio_em: iso(p.inicio_em), fim_em: iso(p.fim_em) })),
    ausencias: aus.filter((a) => a.rh_pessoa_id).map((a) => ({ id: a.id, pessoa: a.rh_pessoa_id, tipo: a.tipo, inicio: a.inicio, fim: a.fim, status: a.status })),
    lotes: lotes as never, processos: processos.filter((p) => p.status === "aberto") as never,
    folhas: (await sql<Row[]>`SELECT base::text FROM rh_processos WHERE tipo = 'folha' AND status <> 'cancelado' AND base >= ${RH.primeiroDia(hoje)}`).map((f) => f.base),
  });
  let n = 0;
  for (const a of plano.acoes) {
    if (a.tipo === "abrir_folha") {
      // base = dia 1º do mês do pagamento; o pacote é do mês que está fechando
      await abrirProcesso({ tipo: "folha", titulo: `Fechamento da folha — ${hoje.slice(5, 7)}/${hoje.slice(0, 4)}`, base: a.competencia, dados: { mes_trabalhado: RH.primeiroDia(hoje) } }, "sistema");
      await avisarGestao(`rh-folha:${a.competencia}`, `🗂️ Fechamento da folha de ${hoje.slice(5, 7)}/${hoje.slice(0, 4)} aberto em Gestão › RH: o pacote para a contabilidade já está montado, falta conferir o ponto.`);
      n++; continue;
    }
    const l = await gerarLote(a.lote, a.competencia, "sistema").catch((e) => { console.error("[rh] lote", a.lote, (e as Error).message); return null; });
    if (!l) continue;
    n++;
    await avisarGestao(`rh-lote:${a.lote}:${a.competencia}`, `🧮 Lote de ${a.lote === "vt" ? "auxílio-transporte" : "vale-alimentação e refeição"} de ${a.competencia.slice(5, 7)}/${a.competencia.slice(0, 4)} pronto para conferir: ${(l.itens as unknown[]).length} pessoa(s), ${(l.total_centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}. Confira os dias e aprove em Gestão › RH.`);
  }
  for (const a of plano.avisos) await avisarGestao(`rh:${a.chave}`, a.texto);
  // desligamento com a lista fechada e a data alcançada: a pessoa sai dos lotes e dos avisos
  for (const p of processos.filter((x) => x.status === "concluido" && x.rh_pessoa_id && x.base <= hoje)) {
    const [ok] = await sql<Row[]>`UPDATE rh_pessoas SET ativo = false, atualizado_em = now() WHERE id = ${p.rh_pessoa_id} AND ativo RETURNING nome`;
    if (ok) await avisarGestao(`rh-inativo:${p.rh_pessoa_id}`, `✅ ${ok.nome}: desligamento concluído, cadastro inativado.`);
  }
  return { lotes: n, avisos: plano.avisos.length };
}
