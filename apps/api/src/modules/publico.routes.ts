/**
 * Link público do cliente (/api/public/c/:token, sem senha): quantas reuniões ainda tem no mês, horários livres do seu
 * especialista (14 dias por vez, antecedência de 24 h, cota mensal, até o fim do contrato), marcar, remarcar (até 24 h antes),
 * próximas reuniões, planos aprovados e tarefas dele.
 */
import { Hono, type Context } from "hono";
import { z } from "zod";
import { addDaysIso, jornada as J, precificacao as Pr, diaSP, faseDoContrato, reunioesDoContrato, horaSP, isIsoDate, slotsLivres, todaySP, type Intervalo, type Janelas } from "@place2u/domain";
import { sql } from "../db.ts";
import { cumprirPasso, enviarItem, exigirAgenda, exigirEtapa, painelDeEntrada, pedirAjuda, situacao } from "./onboarding.service.ts";
import { estadoImplantacao, preSchema, salvarPreRequisitos } from "./implantacao.service.ts";
import { checklistDoContrato } from "./entregaveis.service.ts";
import { body, query, notFound, AppError, conflict } from "../lib/http.ts";
import { salvarArquivo } from "./tarefas-mfit.routes.ts";
import { rateLimit } from "../lib/ratelimit.ts";
import { audit } from "../lib/audit.ts";
import { cancelarEventoHub, criarEventoHub, moverEventoHub, semResposta, type Falhas } from "./google.service.ts";
import { ocupadosDe } from "./agenda.routes.ts";
import { emitir } from "./automacao.service.ts";
import { linkSala } from "./sala.service.ts";
import { clientIp } from "../lib/auth.ts";
import { registrarSemFalhar, relatorio, type Autor } from "./evidencias.service.ts";
import { midiasDe } from "./tarefas-mfit.routes.ts";
import { apagar as apagarPreco, canaisDoCliente, listar as listarPrecos, planilhaDoCliente, planilhaResposta, salvar as salvarPreco } from "./precificacao.service.ts";
import { aulaDoCliente, concluirAula, cursoDoCliente, cursosDoCliente, type Etapas } from "./cursos.service.ts";
import { avaliar, minhaAvaliacao, reuniaoParaAvaliar } from "./avaliacao.service.ts";
import { batimento, estadosDe, exigirAssistidos, type Quem } from "./video.service.ts";
import { comecarMissao, jogoDoCliente, responderSemana, salvarPersonagem, treinar, trocarAvatar } from "./jogo.service.ts";
import { avatarSchema, personagemSchema, treinandoSchema } from "./jogo.routes.ts";
import { escola, jornadaDoContrato } from "./jornada.service.ts";
import { feriados } from "./datas-importantes.service.ts";
import { getCookie } from "hono/cookie";
import { COOKIE, COOKIE_VER_COMO, loadViewer } from "../lib/auth.ts";
import { pagamentosDoCliente, situacaoPagamento } from "./cobrancas.service.ts";
import { adaptar, prefixoTitulo } from "../plataforma/consultorias.service.ts";
import { lerPlano } from "./plano-vivo.service.ts";
import { aceitar as aceitarTermo, pendente as pendenteTermo } from "./termos.service.ts";
import { linkAssinatura, versaoAtual } from "./contrato.service.ts";
import { registrarAcesso } from "../lib/geo.ts";
import { avisarCSAgendaCliente } from "./avisos-internos.service.ts";
import { registrarUso } from "./experiencia.routes.ts";

export const publicoRoutes = new Hono();
type Row = Record<string, any>;
const date = z.string().refine(isIsoDate, "data inválida (AAAA-MM-DD)");
const ANTECEDENCIA_H = 24;

/** cliente + contrato pelo token. Vários ativos (assessoria + consultoria): `?contrato=` escolhe, sem ele vale o mais recente. */
async function contratoDoToken(token: string, escolhido?: string) {
  const [cl] = await sql<Row[]>`SELECT id, nome, empresa, email, nicho, uf, nivel FROM clientes WHERE token_publico = ${token}`;
  if (!cl) throw notFound("Link inválido.");
  return comContrato(cl, escolhido);
}
/** o mesmo, pelo cliente do login (papel cliente) */
async function contratoDoCliente(id: string, escolhido?: string) {
  const [cl] = await sql<Row[]>`SELECT id, nome, empresa, email, nicho, uf, nivel FROM clientes WHERE id = ${id}`;
  if (!cl) throw notFound("Cliente não encontrado.");
  return comContrato(cl, escolhido);
}
async function comContrato(cl: Row, escolhido?: string): Promise<Resolvido> {
  const ks = await sql<Row[]>`SELECT k.*, e.nome AS especialista_nome, e.email_google, e.janelas, e.cor FROM contratos k JOIN especialistas e ON e.id = k.especialista_id
    WHERE k.cliente_id = ${cl.id} AND ((k.status = 'ativo' AND e.ativo) OR k.status IN ('pausado','encerrado')) ORDER BY k.status = 'ativo' DESC, k.criado_em DESC`;
  const ativos = ks.filter((k) => k.status === "ativo");
  const contrato = ativos.find((k) => k.id === escolhido) ?? ativos[0] ?? null;
  return { cliente: cl, contrato, ativos, historico: contrato ?? ks[0] ?? null };
}
/** contratos do cliente: todos (ler o que é dele) ou só os ativos (marcar, concluir, remarcar) */
const contratosDe = (cl: Row, soAtivos = false) => sql`(SELECT id FROM contratos WHERE cliente_id = ${cl.id} ${soAtivos ? sql`AND status = 'ativo'` : sql``})`;

/** reuniões já usadas no mês (AAAA-MM) deste contrato */
async function usadasNoMes(contratoId: string, mes: string) {
  const [r] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM eventos WHERE contrato_id = ${contratoId} AND tipo IN ('reuniao_cliente','encontro_consultoria','assessoria') AND status <> 'cancelado'
    AND to_char(inicio AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM') = ${mes}`;
  return r.n;
}

async function slotsDoContrato(k: Row, de: string, ate: string, ignorar?: string): Promise<{ slots: Intervalo[]; meses_esgotados: string[] }> {
  const falhas: Falhas = new Map();
  const ocupados = await ocupadosDe({ id: k.especialista_id, email_google: k.email_google }, horaSP(de, "00:00"), horaSP(addDaysIso(ate, 1), "00:00"), ignorar, falhas);
  // o cliente marca sozinho, sem ninguém conferindo: sem resposta do Google não dá para oferecer horário
  if (semResposta(falhas).length) throw new AppError(503, `Não consegui conferir a agenda de ${String(k.especialista_nome).split(" ")[0]} agora. Tente de novo em alguns minutos ou fale com a gente pelo WhatsApp.`);
  let slots = slotsLivres({ janelas: (k.janelas ?? {}) as Janelas, tipo: "reuniao_cliente", duracaoMin: k.duracao_min, de, ate, ocupados, feriados: (await feriados(de, ate)).keys(), agora: new Date().toISOString(), antecedenciaMinH: ANTECEDENCIA_H });
  // cota mensal: mês com reunioes_por_mes usadas some da lista
  const meses = [...new Set(slots.map((s) => diaSP(s.inicio).slice(0, 7)))];
  const esgotados: string[] = [];
  for (const m of meses) if ((await usadasNoMes(k.id, m)) >= k.reunioes_por_mes) esgotados.push(m);
  if (esgotados.length) slots = slots.filter((s) => !esgotados.includes(diaSP(s.inicio).slice(0, 7)));
  return { slots, meses_esgotados: esgotados };
}

async function confirmarSlot(k: Row, inicio: string, ignorar?: string) {
  const dia = diaSP(inicio);
  if (dia > k.fim) throw new AppError(422, "Esta data está fora do período do contrato.");
  const { slots, meses_esgotados } = await slotsDoContrato(k, dia, dia, ignorar);
  if (meses_esgotados.length) throw conflict(`Cota do mês usada (${k.reunioes_por_mes} reuniões). O próximo mês abre dia 01.`);
  if (!slots.some((s) => s.inicio === inicio)) throw conflict("Este horário não está mais livre. Escolha outro.");
}
/** marca com o consultor do contrato: pelo cliente no painel dele ou pelo CS na tela de onboarding */
export async function marcarEncontro({ cliente, contrato: k }: { cliente: Row; contrato: Row | null }, quando: string, por: { origem: "cliente" | "painel"; userId?: string }) {
  if (!k) throw notFound("Nenhum contrato ativo.");
  const inicio = new Date(quando).toISOString(), fim = new Date(new Date(inicio).getTime() + k.duracao_min * 60_000).toISOString();
  await confirmarSlot(k, inicio);
  const titulo = `${prefixoTitulo()}Reunião — ${cliente.empresa || cliente.nome} × ${k.especialista_nome}`;
  const [ev] = await sql<Row[]>`INSERT INTO eventos ${sql({ especialista_id: k.especialista_id, tipo: "reuniao_cliente", titulo, inicio, fim, cliente_id: cliente.id, contrato_id: k.id, origem: por.origem, confirmacao: por.origem === "cliente" ? "confirmado" : "pendente" })} RETURNING id, sala`;
  await audit(sql, { userId: por.userId, origem: por.origem, entidade: "evento", entidadeId: ev.id, acao: "criar", depois: { inicio, fim, contrato_id: k.id } });
  let meet_link: string | null = null;
  try {
    const g = await criarEventoHub({ titulo, descricao: `Sala PlaceMeet: ${linkSala(ev.sala)}`, inicio, fim, convidados: [k.email_google, cliente.email].filter(Boolean) });
    if (g) { meet_link = g.meet_link; await sql`UPDATE eventos SET google_event_id = ${g.google_event_id}, google_calendar = ${process.env.GOOGLE_AGENDA_HUB ?? null}, meet_link = ${g.meet_link} WHERE id = ${ev.id}`; }
  } catch (e) { console.error("[google] marcar:", (e as Error).message); }
  void emitir("reuniao.marcada", ev.id);
  if (por.origem === "cliente") void avisarCSAgendaCliente(ev.id, "marcou").catch(() => undefined); // o CS acompanha o que o cliente marca sozinho
  return { id: ev.id as string, inicio, fim, meet_link, link_sala: linkSala(ev.sala) };
}
/** os horários livres do consultor deste contrato, duas semanas por vez */
export async function horariosDoContrato(k: Row | null, desde?: string, ignorar?: string) {
  if (!k) throw notFound("Nenhum contrato ativo.");
  const hoje = todaySP(), de = desde && desde > hoje ? desde : hoje, ate = addDaysIso(de, 13) <= k.fim ? addDaysIso(de, 13) : k.fim;
  if (ate < de) return { de, ate: de, slots: [], meses_esgotados: [], encerrado: true };
  return { de, ate, ...(await slotsDoContrato(k, de, ate, ignorar)) };
}
export const contratoParaAgenda = (clienteId: string) => contratoDoCliente(clienteId);

publicoRoutes.use("/c/*", rateLimit("publico-cliente", 120, 60_000));

/** contrato = o ativo em uso (escreve); ativos = todos os ativos; historico = o que se pode ler: o ativo ou, sem nenhum, o último pausado/encerrado */
type Resolvido = { cliente: Row; contrato: Row | null; ativos: Row[]; historico: Row | null };
type Resolver = (c: Context) => Promise<Resolvido>;
const autorCliente = (r: { cliente: Row }): Autor => ({ tipo: "cliente", nome: r.cliente.nome ?? r.cliente.empresa ?? null });
const meta = (c: Context) => ({ ip: clientIp(c), navegador: (c.req.header("user-agent") ?? "").slice(0, 160) || null });
/** quem está do outro lado: o login (dono/funcionário) na área logada; no link público, "link" (sem nome) */
const quemDe = (c: Context, r: { cliente: Row }): Quem => {
  const v = (c.get as (k: string) => { userId: string; nome: string } | undefined)("viewer");
  return v ? { quem: v.userId, usuario_id: v.userId, nome: v.nome } : { quem: "link", usuario_id: null, nome: `${r.cliente.nome ?? r.cliente.empresa ?? "cliente"} (link do painel)` };
};
/** cursos, aulas e biblioteca abrem depois do primeiro encontro; quem só comprou curso, sem contrato, não espera nada */
const aulasAbertas = async (r: Resolvido) => { if (r.contrato) await exigirEtapa(r, "livre"); };
/** cursos por etapa: o que cada contrato ativo já abriu (a próxima etapa é a do contrato na tela) */
async function etapasDe(r: Resolvido): Promise<Etapas> {
  if (!r.ativos.length) return null;
  const ls = await Promise.all(r.ativos.map(async (k) => { const j = await jornadaDoContrato(k.id); return { id: k.id as string, ...J.etapasLiberadas(j.etapas, j.fase_atual) }; }));
  const tela = ls.find((l) => l.id === r.contrato?.id) ?? ls[0]!;
  return { liberadas: [...new Set(ls.flatMap((l) => l.liberadas))], proxima: tela.proxima };
}
const blocosDaTarefa = async (id: string, cliente: Row) => { const [t] = await sql<Row[]>`SELECT blocos FROM tarefas WHERE id = ${id} AND contrato_id IN ${contratosDe(cliente)}`; if (!t) throw notFound("Tarefa não encontrada."); return t.blocos ?? []; };
/** registra as rotas do cliente num app com um prefixo: "/c/:token" (público) ou "" (área logada) */
function registrar(app: Hono, p: string, resolver: Resolver) {
registrarUso(app, p, resolver); // experiência: o que o painel mede

app.get(p || "/", async (c) => {
  const { cliente, contrato, ativos, historico: k } = await resolver(c);
  if (p) void registrarAcesso(c, { cliente_id: cliente.id, nome: cliente.nome }, "link_cliente"); // abriu o painel pelo link
  // pagamentos do PlacePay: aparecem mesmo antes do contrato (quem acabou de comprar já acompanha as parcelas)
  const todos = await pagamentosDoCliente(cliente.id).catch(() => []);
  // alguém da equipe logado abriu o painel do cliente: sem a permissão, vê só a situação
  const cookie = getCookie(c, COOKIE), equipe = cookie ? await loadViewer(cookie, getCookie(c, COOKIE_VER_COMO)) : null;
  const soSituacao = !!equipe && equipe.papel !== "cliente" && !equipe.vePagamentos;
  const pagamentos = soSituacao ? [] : todos, pagamento_situacao = soSituacao ? situacaoPagamento(todos) : undefined;
  // pausado/encerrado: o cliente continua vendo a própria história, só para ler. Sem contrato nenhum (acabou de comprar): mesma forma, listas vazias.
  if (!k) return c.json({ cliente: { nome: cliente.nome, empresa: cliente.empresa, email: cliente.email }, contrato: null, pagamentos, pagamento_situacao, mes: todaySP().slice(0, 7), usadas_no_mes: 0,
    reunioes: [], planos: [], tarefas: [], diagnosticos: [], progresso: null, hoje: todaySP(), processo: null });
  const mes = todaySP().slice(0, 7);
  const [{ feitas }] = await sql<{ feitas: number }[]>`SELECT count(*)::int AS feitas FROM eventos WHERE contrato_id = ${k.id} AND tipo IN ('reuniao_cliente','encontro_consultoria','assessoria') AND status = 'realizado'`;
  const reunioes = await sql<Row[]>`SELECT ev.id, ev.titulo, ev.inicio, ev.fim, ev.meet_link, ev.sala, ev.status, ev.confirmacao, g.drive_link, (ev.plano_vivo IS NOT NULL OR EXISTS (SELECT 1 FROM planos pl WHERE pl.evento_id = ev.id AND pl.aprovado_em IS NOT NULL)) AS tem_plano FROM eventos ev LEFT JOIN gravacoes g ON g.evento_id = ev.id
    WHERE ev.contrato_id = ${k.id} AND ev.tipo IN ('reuniao_cliente','encontro_consultoria','assessoria') AND ev.status <> 'cancelado' ORDER BY ev.inicio DESC LIMIT 20`;
  const planos = await sql<Row[]>`SELECT p.id, p.resumo, p.decisoes, p.proximos_passos, p.aprovado_em, ev.inicio AS reuniao_em FROM planos p JOIN eventos ev ON ev.id = p.evento_id WHERE p.contrato_id = ${k.id} AND p.aprovado_em IS NOT NULL ORDER BY ev.inicio DESC`;
  const { etapa } = await situacao({ cliente, contrato, ativos, historico: k });
  const tarefas = etapa === "perfil" ? [] : await sql<Row[]>`SELECT t.id, t.titulo, t.descricao, t.responsavel, t.prazo, t.status, t.andamento, t.passos, t.frente, t.prioridade, t.concluida_em, jsonb_array_length(t.blocos) AS n_blocos, tr.fase FROM tarefas t LEFT JOIN treinos tr ON tr.id = t.treino_id WHERE t.contrato_id = ${k.id} AND t.status <> 'cancelada' ORDER BY t.status = 'aberta' DESC, t.prioridade, t.prazo NULLS LAST`;
  const midias = tarefas.length ? await sql<Row[]>`SELECT tarefa_id, tipo, url, legenda FROM tarefa_midias WHERE tarefa_id = ANY(${tarefas.map((t) => t.id)}) ORDER BY ordem, criado_em` : [];
  for (const t of tarefas) { t.midias = midias.filter((m) => m.tarefa_id === t.id); if (!contrato && t.status === "aberta") t.prazo = null; } // sem contrato ativo nada está "atrasado"
  // evolução da conta por canal (diagnóstico registrado a cada reunião) — o cliente vê a própria "avaliação física"
  const diagnosticos = await sql<Row[]>`SELECT canal, vendas, reputacao, anuncios, acos, nota, observacao, registrado_em FROM diagnosticos WHERE contrato_id IN (SELECT id FROM contratos WHERE cliente_id = ${cliente.id}) ORDER BY registrado_em, criado_em`; // todos os contratos do cliente (assessoria + consultoria)
  // contrato ainda não assinado (não deu para assinar na call): vira o próximo passo do cliente
  const doc = contrato ? await versaoAtual(k.id).catch(() => null) : null;
  const assinatura = !doc ? null : doc.dados?.status === "assinado" || doc.assinado_em ? { status: "assinado" } : doc.dados?.status === "aguardando_assinatura" && doc.token ? { status: "assinar", link: linkAssinatura(doc.token) } : null;
  return c.json({
    assinatura,
    diagnosticos, progresso: tarefas.length ? Math.round((100 * tarefas.filter((t) => t.status === "feita").length) / tarefas.length) : null,
    cliente: { nome: cliente.nome, empresa: cliente.empresa, email: cliente.email },
    contratos: ativos.map((a) => ({ id: a.id, tipo: a.tipo, especialista: a.especialista_nome })),
    contrato: { id: k.id, situacao: k.status, retorno_em: k.status === "pausado" ? k.retorno_em : null, tipo: k.tipo, inicio: k.inicio, fim: k.fim, reunioes_por_mes: k.reunioes_por_mes, duracao_min: k.duracao_min, especialista: { nome: k.especialista_nome, cor: k.cor },
      // o que o cliente contratou e o direito de reuniões no contrato inteiro
      produtos: k.produtos ?? [], reunioes: { ...reunioesDoContrato(k as never), feitas: feitas } },
    mes, usadas_no_mes: await usadasNoMes(k.id, mes),
    reunioes: reunioes.map((r) => ({ ...r, link_sala: linkSala(r.sala), pode_remarcar: !!contrato && r.status === "marcado" && new Date(r.inicio).getTime() - Date.now() > ANTECEDENCIA_H * 3600_000 })),
    planos, tarefas, hoje: todaySP(), pagamentos, pagamento_situacao,
    // PR-02: o que foi vendido, feito/combinado, com o link de cada entrega (reuniões ficam na coluna de reuniões)
    // PR-01: implantação aberta → o cliente vê o que falta e preenche os pré-requisitos aqui
    implantacao: !contrato ? null : await estadoImplantacao(k.id).then((s) => (s && !s.concluida_em ? { dia: s.dia, faltam: s.faltam, prerequisitos: s.prerequisitos } : null)),
    relatorios: await sql<Row[]>`SELECT semana, texto, enviado_em FROM relatorios_semanais WHERE contrato_id = ${k.id} AND status IN ('publicado','enviado') ORDER BY semana DESC LIMIT 4`,
    entregaveis: ((await checklistDoContrato(k.id))?.itens ?? []).filter((i) => !i.auto).map(({ titulo, quantidade, periodo, feito_mes, feito_total, devido, ultimas }) => ({ titulo, quantidade, periodo, feito_mes, feito_total, devido, ultimas })),
    // onde o cliente está no processo e qual é o próximo dever de casa dele
    processo: !contrato ? null : { fase: faseDoContrato(String(k.inicio).slice(0, 10), todaySP()), dia: Math.max(1, Math.round((Date.parse(todaySP()) - Date.parse(String(k.inicio).slice(0, 10))) / 86400_000) + 1),
      proximo_passo: tarefas.find((t) => t.status === "aberta" && t.responsavel === "cliente") ?? null },
  });
});

/** A entrada do cliente: um passo por vez. A etapa é decidida aqui; a tela só mostra. */
app.get(`${p}/onboarding`, async (c) => c.json(await painelDeEntrada(await resolver(c))));
app.post(`${p}/onboarding/ajuda`, rateLimit("onboarding-ajuda", 5, 10 * 60_000), async (c) => {
  await pedirAjuda(await resolver(c), (await body(c, z.object({ texto: z.string().trim().max(500).default("") }))).texto);
  return c.json({ ok: true }, 201);
});
app.put(`${p}/onboarding/:passo`, async (c) => {
  const r = await resolver(c), b = await body(c, z.object({ valor: z.unknown().optional() }));
  await cumprirPasso(r, c.req.param("passo"), b.valor);
  return c.json(await painelDeEntrada(r));
});

/** "já fiz": o item vai para a equipe conferir */
app.put(`${p}/liberacao/:chave`, rateLimit("liberacao", 20, 10 * 60_000), async (c) => {
  const r = await resolver(c), b = await body(c, z.object({ link: z.string().trim().url("Cole um link completo, começando com https://").max(500).startsWith("https://", "O link precisa começar com https://").nullish(), planilha: z.string().trim().max(400_000).nullish() }));
  // a planilha colada fica guardada como arquivo, só para a equipe
  const link = b.planilha && r.contrato ? (await salvarArquivo(new File([b.planilha], "planilha.csv"), "onboarding", r.contrato.id)).url : b.link ?? null;
  await enviarItem(r, c.req.param("chave"), { link, planilha: b.planilha });
  return c.json(await painelDeEntrada(r));
});
/** fotos dos produtos: de 3 a 30 imagens, guardadas só para a equipe */
app.post(`${p}/liberacao/fotos/arquivos`, rateLimit("liberacao-fotos", 10, 10 * 60_000), async (c) => {
  const r = await resolver(c), fs = (await c.req.formData().catch(() => { throw new AppError(400, "Envie como multipart/form-data."); })).getAll("arquivo");
  if (!r.contrato) throw notFound("Nenhum contrato ativo.");
  if (fs.length < 3 || fs.length > 30 || fs.some((f) => !(f instanceof File) || !f.type.startsWith("image/") || f.size > 15 * 1024 * 1024)) throw new AppError(422, "Envie de 3 a 30 fotos, cada uma com até 15 MB.");
  const arquivos: string[] = []; for (const f of fs) arquivos.push((await salvarArquivo(f, "onboarding", r.contrato.id)).url);
  await enviarItem(r, "fotos", { arquivos });
  return c.json(await painelDeEntrada(r), 201);
});

/** O cliente marca um passo do checklist ou conclui a tarefa dele (só tarefas com responsável cliente). */
/** PR-01: o cliente preenche os pré-requisitos da implantação (nunca senha) */
app.put(`${p}/prerequisitos`, async (c) => {
  const { contrato: k } = await resolver(c);
  if (!k) throw notFound("Nenhum contrato ativo.");
  await salvarPreRequisitos(k.id, await body(c, preSchema));
  const s = await estadoImplantacao(k.id);
  return c.json({ faltam: s?.faltam ?? [] });
});

app.post(`${p}/tarefa/:id/passo`, async (c) => {
  const r = await resolver(c); await exigirEtapa(r, "encontro");
  const b = await body(c, z.object({ i: z.number().int().min(0).max(19), feito: z.boolean() }));
  const [t] = await sql<Row[]>`SELECT id, passos, status FROM tarefas WHERE id = ${c.req.param("id")} AND contrato_id IN ${contratosDe(r.cliente, true)} AND responsavel = 'cliente'`;
  if (!t) throw notFound("Tarefa não encontrada.");
  const passos = (t.passos as { texto: string; feito: boolean }[]).map((p, i) => (i === b.i ? { ...p, feito: b.feito } : p));
  let todos = passos.length > 0 && passos.every((p) => p.feito);
  if (todos && t.status !== "feita") { try { await exigirAssistidos(r.cliente, quemDe(c, r), "tarefa", t.id, await blocosDaTarefa(t.id, r.cliente)); } catch (e) { if (e instanceof AppError && e.status === 422) todos = false; else throw e; } }
  await sql`UPDATE tarefas SET passos = ${sql.json(passos)}, status = CASE WHEN ${todos} THEN 'feita' ELSE 'aberta' END, concluida_em = CASE WHEN ${todos} THEN now() ELSE NULL END WHERE id = ${t.id}`;
  const quem = autorCliente(r);
  await registrarSemFalhar(t.id, "passo", quem, { passo: b.i + 1, texto: passos[b.i]?.texto ?? null, feito: b.feito, ...meta(c) });
  if (todos !== (t.status === "feita")) await registrarSemFalhar(t.id, todos ? "concluida" : "reaberta", quem, { pelo_checklist: true, ...meta(c) });
  return c.json({ ok: true, feita: todos });
});
app.post(`${p}/tarefa/:id/concluir`, async (c) => {
  const r = await resolver(c); await exigirEtapa(r, "encontro");
  const b = await body(c, z.object({ feita: z.boolean() }));
  if (b.feita) await exigirAssistidos(r.cliente, quemDe(c, r), "tarefa", c.req.param("id"), await blocosDaTarefa(c.req.param("id"), r.cliente));
  const [t] = await sql<Row[]>`UPDATE tarefas SET status = ${b.feita ? "feita" : "aberta"}, concluida_em = ${b.feita ? sql`now()` : null} WHERE id = ${c.req.param("id")} AND contrato_id IN ${contratosDe(r.cliente, true)} AND responsavel = 'cliente' RETURNING id`;
  if (!t) throw notFound("Tarefa não encontrada.");
  await registrarSemFalhar(t.id, b.feita ? "concluida" : "reaberta", autorCliente(r), meta(c));
  return c.json({ ok: true });
});
/** Página da tarefa para o cliente (blocos, checklist, mídias) — qualquer responsável, só leitura; marcar só nas dele. */
app.get(`${p}/tarefa/:id`, async (c) => {
  const r = await resolver(c), { cliente } = r; await exigirEtapa(r, "encontro");
  const [t] = await sql<Row[]>`SELECT t.id, t.titulo, t.descricao, t.responsavel, t.prazo, t.status, t.andamento, t.passos, t.blocos, t.frente, t.prioridade, t.concluida_em, k.status <> 'ativo' AS so_leitura
    FROM tarefas t JOIN contratos k ON k.id = t.contrato_id WHERE t.id = ${c.req.param("id")} AND k.cliente_id = ${cliente.id} AND t.status <> 'cancelada'`;
  if (!t) throw notFound("Tarefa não encontrada.");
  return c.json({ ...t, midias: await midiasDe([t.id]) });
});
/** Termos de uso: a versão em vigor que este cliente ainda não aceitou (bloqueia o painel a partir da data obrigatória). */
app.get(`${p}/termo`, async (c) => { const { cliente } = await resolver(c); return c.json({ termo: await pendenteTermo("clientes", { cliente_id: cliente.id }) }); });
app.post(`${p}/termo/:id/aceitar`, async (c) => {
  const { cliente } = await resolver(c);
  const v = (c as any).get?.("viewer");
  return c.json(await aceitarTermo(c.req.param("id"), { cliente_id: cliente.id, usuario_id: v?.userId ?? null, nome: v?.nome ?? cliente.nome, ip: clientIp(c), ua: c.req.header("user-agent") ?? null }));
});
/** Uma reunião por página: assistir (gravação), o plano construído ao vivo (decifrado só aqui), o resumo aprovado e os deveres. */
app.get(`${p}/reuniao/:id`, async (c) => {
  const { cliente } = await resolver(c);
  const [ev] = await sql<Row[]>`SELECT ev.id, ev.titulo, ev.inicio, ev.fim, ev.status, ev.plano_vivo, e.nome AS consultor, g.drive_file_id, g.drive_link, g.status AS gravacao_status
    FROM eventos ev JOIN contratos k ON k.id = ev.contrato_id JOIN especialistas e ON e.id = ev.especialista_id LEFT JOIN gravacoes g ON g.evento_id = ev.id
    WHERE ev.id = ${c.req.param("id")} AND k.cliente_id = ${cliente.id} AND ev.status <> 'cancelado'`;
  if (!ev) throw notFound("Reunião não encontrada.");
  const [plano] = await sql<Row[]>`SELECT resumo, decisoes, proximos_passos, aprovado_em FROM planos WHERE evento_id = ${ev.id} AND aprovado_em IS NOT NULL ORDER BY aprovado_em DESC LIMIT 1`;
  const tarefas = await sql<Row[]>`SELECT id, titulo, responsavel, prazo, status FROM tarefas WHERE evento_id = ${ev.id} AND status <> 'cancelada' ORDER BY prazo NULLS LAST, criado_em`;
  const vivo = await lerPlano(ev.plano_vivo);
  return c.json({
    id: ev.id, titulo: ev.titulo, inicio: ev.inicio, fim: ev.fim, status: ev.status, consultor: ev.consultor,
    // o Drive embute pelo /preview; sem Drive ainda, a página diz que a gravação está sendo preparada
    gravacao: ev.drive_file_id ? { embed: `https://drive.google.com/file/d/${ev.drive_file_id}/preview`, link: ev.drive_link } : ev.drive_link ? { embed: null, link: ev.drive_link } : null,
    gravacao_status: ev.gravacao_status ?? null,
    plano_vivo: vivo.itens.length ? vivo : null, resumo: plano ?? null, tarefas,
  });
});
/** O cliente abriu a página da tarefa (prova de que viu a orientação) — um registro por tarefa por dia. */
app.post(`${p}/tarefa/:id/vista`, async (c) => {
  const r = await resolver(c);
  const [t] = await sql<Row[]>`SELECT t.id FROM tarefas t WHERE t.id = ${c.req.param("id")} AND t.contrato_id IN ${contratosDe(r.cliente, true)}`;
  if (t) await registrarSemFalhar(t.id, "vista", autorCliente(r), meta(c), null, { umPorDia: true });
  return c.json({ ok: true });
});
/** Aulas e cursos liberados para o cliente (incluso no contrato ativo ou liberado avulso). */
// ── calculadora de preços: canais do contrato ativo, produtos salvos e a planilha
app.get(`${p}/precos`, async (c) => {
  const r = await resolver(c), canais = r.contrato ? await canaisDoCliente(r.cliente.id) : [];
  return c.json({ canais, vigencia: Pr.VIGENCIA, itens: canais.length ? await listarPrecos(r.cliente.id) : [] });
});
app.post(`${p}/precos`, async (c) => { const r = await resolver(c); if (!r.contrato) throw new AppError(403, "A calculadora abre com o contrato ativo."); return c.json(await salvarPreco(r.cliente.id, await c.req.json().catch(() => ({})), quemDe(c, r).nome), 201); });
app.put(`${p}/precos/:id`, async (c) => { const r = await resolver(c); if (!r.contrato) throw new AppError(403, "A calculadora abre com o contrato ativo."); return c.json(await salvarPreco(r.cliente.id, await c.req.json().catch(() => ({})), quemDe(c, r).nome, c.req.param("id"))); });
app.delete(`${p}/precos/:id`, async (c) => { const r = await resolver(c); await apagarPreco(r.cliente.id, c.req.param("id")); return c.json({ ok: true }); });
app.get(`${p}/precos/planilha`, async (c) => {
  const r = await resolver(c); if (!r.contrato) throw new AppError(403, "A calculadora abre com o contrato ativo.");
  return planilhaResposta(c, await planilhaDoCliente(r.cliente.id));
});
app.get(`${p}/cursos`, async (c) => { const r = await resolver(c); await aulasAbertas(r); return c.json(await cursosDoCliente(r.cliente.id, !!r.contrato, quemDe(c, r).quem, await etapasDe(r))); });
app.get(`${p}/cursos/:id`, async (c) => { const r = await resolver(c); await aulasAbertas(r); return c.json(await cursoDoCliente(r.cliente.id, !!r.contrato, c.req.param("id"), await etapasDe(r))); });
app.get(`${p}/aulas/:id`, async (c) => { const r = await resolver(c); await aulasAbertas(r); return c.json(await aulaDoCliente(r.cliente.id, !!r.contrato, c.req.param("id"), await etapasDe(r))); });
app.post(`${p}/aulas/:id/concluir`, async (c) => {
  const r = await resolver(c); await aulasAbertas(r);
  const b = await body(c, z.object({ feita: z.boolean() }));
  if (b.feita) await exigirAssistidos(r.cliente, quemDe(c, r), "aula", c.req.param("id"), (await aulaDoCliente(r.cliente.id, !!r.contrato, c.req.param("id"), await etapasDe(r))).blocos as never);
  return c.json({ ok: true, certificado: await concluirAula(r.cliente.id, !!r.contrato, c.req.param("id"), b.feita, await etapasDe(r)) });
});
/** Player medido: estado ao abrir (de onde continuar, até onde pode voltar) e batimentos com os trechos assistidos. */
const blocosDe = async (c: Context, r: Resolvido, fonte: "tarefa" | "aula", id: string) => {
  await (fonte === "aula" ? aulasAbertas(r) : exigirEtapa(r, "encontro"));
  if (fonte === "aula") return (await aulaDoCliente(r.cliente.id, !!r.contrato, id, await etapasDe(r))).blocos as never;
  return blocosDaTarefa(id, r.cliente);
};
const fonteRef = z.object({ fonte: z.enum(["tarefa", "aula"]), ref_id: z.string().uuid() });
app.get(`${p}/video`, async (c) => {
  const r = await resolver(c); const q = await query(c, fonteRef);
  await blocosDe(c, r, q.fonte, q.ref_id); // confere o acesso
  return c.json({ items: await estadosDe(q.fonte, q.ref_id, quemDe(c, r)) });
});
app.post(`${p}/video`, rateLimit("video", 40, 60_000), async (c) => {
  const r = await resolver(c);
  const b = await body(c, fonteRef.extend({ bloco_id: z.string().min(1).max(80), duracao: z.number().min(0).max(86400), posicao: z.number().min(0).max(86400), velocidade: z.number().min(0.25).max(4).default(1),
    trechos: z.array(z.tuple([z.number().min(0).max(86400), z.number().min(0).max(86400)])).max(200).default([]) }));
  return c.json(await batimento(r.cliente.id, quemDe(c, r), b.fonte, b.ref_id, await blocosDe(c, r, b.fonte, b.ref_id), b));
});
/** Nota de 1 a 5 da reunião ou da aula. */
const fonteAvaliacao = z.object({ fonte: z.enum(["reuniao", "aula"]), ref_id: z.string().uuid() });
// ── o jogo: o cliente é o personagem, as tarefas são o plano dele
const ativoDe = async (c: Context) => { const r = await resolver(c); if (!r.contrato) throw notFound("Nenhum contrato ativo."); return { r, id: r.contrato.id as string }; };
app.get(`${p}/jogo`, async (c) => { const r = await resolver(c), k = r.historico; return c.json(k ? await jogoDoCliente(k.id, (await situacao(r)).etapa === "livre") : null); });
app.put(`${p}/jogo/personagem`, async (c) => { const { id } = await ativoDe(c); await salvarPersonagem(id, (await body(c, personagemSchema)) as never); return c.json(await jogoDoCliente(id)); });
app.put(`${p}/jogo/avatar`, async (c) => { const { id } = await ativoDe(c); await trocarAvatar(id, (await body(c, z.object({ avatar: avatarSchema }))).avatar); return c.json(await jogoDoCliente(id)); });
app.put(`${p}/jogo/treinando`, rateLimit("treinando", 30, 10 * 60_000), async (c) => { const { id } = await ativoDe(c); await treinar(id, (await body(c, treinandoSchema)).habilidade, true); return c.json(await jogoDoCliente(id)); });
app.post(`${p}/jogo/missao/:treino`, async (c) => { const { r, id } = await ativoDe(c); await exigirEtapa(r, "encontro"); return c.json({ tarefa_id: await comecarMissao(id, c.req.param("treino"), autorCliente(r)) }, 201); });
app.post(`${p}/jogo/semana`, rateLimit("semana", 20, 10 * 60_000), async (c) => {
  const { r, id } = await ativoDe(c); await exigirEtapa(r, "encontro");
  return c.json(await responderSemana(id, quemDe(c, r), await body(c, z.object({ nota: z.number().int().min(1).max(5), comentario: z.string().trim().max(1000).nullish() }))));
});
app.get(`${p}/avaliacao`, async (c) => { const r = await resolver(c); const q = query(c, fonteAvaliacao); return c.json(await minhaAvaliacao(r.cliente.id, quemDe(c, r), q.fonte, q.ref_id)); });
app.get(`${p}/avaliacao/pendente`, async (c) => { const r = await resolver(c); return c.json(await reuniaoParaAvaliar(r.cliente.id, quemDe(c, r))); });
app.post(`${p}/avaliacao`, rateLimit("avaliacao", 20, 10 * 60_000), async (c) => {
  const r = await resolver(c);
  const b = await body(c, fonteAvaliacao.extend({ nota: z.number().int().min(1).max(5), comentario: z.string().trim().max(1000).nullish() }));
  if (b.fonte === "aula") await aulaDoCliente(r.cliente.id, !!r.contrato, b.ref_id, await etapasDe(r)); // confere o acesso
  return c.json(await avaliar(r.cliente.id, quemDe(c, r), b));
});
/** Jornada do cliente (o caminho que o consultor montou) e a escola (capa, logo, cor) — a área de membros dele. */
app.get(`${p}/jornada`, async (c) => {
  const r = await resolver(c);
  if (!r.historico || (await situacao(r)).etapa !== "livre") return c.json(null);
  const j = await jornadaDoContrato(r.historico.id, quemDe(c, r));
  return c.json({ ...j, apto: { apto: j.apto.apto } }); // o motivo detalhado fica para a equipe
});
app.get(`${p}/escola`, async (c) => { const e = await escola(); return c.json({ nome: e.nome, capa_url: e.capa_url, logo_url: e.logo_url, cor: e.cor }); });
/** Relatório do que foi orientado e entregue (sem os dados de auditoria). */
app.get(`${p}/relatorio`, async (c) => {
  const r = await resolver(c), { historico: k } = r;
  if (!k) throw notFound("Nenhum contrato.");
  await exigirEtapa(r, "livre");
  const q = query(c, z.object({ de: date.optional(), ate: date.optional() }));
  return c.json(await relatorio(k.id, q));
});

app.get(`${p}/slots`, async (c) => {
  const r = await resolver(c), q = query(c, z.object({ de: date.optional(), ignorar: z.string().uuid().optional() }));
  if (!q.ignorar) await exigirAgenda(r); // remarcar o que já está marcado continua livre
  return c.json(await horariosDoContrato(r.contrato, q.de, q.ignorar));
});

app.post(`${p}/marcar`, rateLimit("publico-marcar", 10, 10 * 60_000), async (c) => {
  const r = await resolver(c), b = await body(c, z.object({ inicio: z.string().datetime({ offset: true }) }));
  await exigirAgenda(r); // sem terminar a entrada e deixar a conta pronta, a agenda não abre
  return c.json(await marcarEncontro(r, b.inicio, { origem: "cliente" }), 201);
});

app.post(`${p}/remarcar/:eventoId`, rateLimit("publico-remarcar", 10, 10 * 60_000), async (c) => {
  const { cliente, ativos } = await resolver(c);
  const b = await body(c, z.object({ inicio: z.string().datetime({ offset: true }) }));
  const [ev] = await sql<Row[]>`SELECT * FROM eventos WHERE id = ${c.req.param("eventoId")} AND contrato_id IN ${contratosDe(cliente, true)} AND status = 'marcado'`;
  const k = ev && ativos.find((x) => x.id === ev.contrato_id); // a agenda e a cota são as do contrato desta reunião
  if (!k) throw notFound("Reunião não encontrada.");
  if (new Date(ev.inicio).getTime() - Date.now() < ANTECEDENCIA_H * 3600_000) throw new AppError(422, "Remarcação só até 24 h antes. Fale com o seu especialista.");
  const inicio = new Date(b.inicio).toISOString(), fim = new Date(new Date(inicio).getTime() + k.duracao_min * 60_000).toISOString();
  // a reunião movida continua contando na cota do mês de origem? Não: conta no mês novo (ignorar = ela mesma)
  await confirmarSlot(k, inicio, ev.id);
  await sql`UPDATE eventos SET inicio = ${inicio}, fim = ${fim}, confirmacao = 'confirmado', atualizado_em = now() WHERE id = ${ev.id}`;
  if (ev.google_event_id) { try { await moverEventoHub(ev.google_event_id, inicio, fim); } catch (e) { console.error("[google] remarcar:", (e as Error).message); } }
  await audit(sql, { origem: "cliente", entidade: "evento", entidadeId: ev.id, acao: "remarcar", antes: { inicio: ev.inicio }, depois: { inicio } });
  void emitir("reuniao.remarcada", ev.id);
  void avisarCSAgendaCliente(ev.id, "remarcou").catch(() => undefined);
  return c.json({ ok: true, inicio, fim });
});

/** Cliente confirma presença numa reunião pré-marcada (consultoria) ou marcada pelo painel. */
app.post(`${p}/confirmar/:eventoId`, async (c) => {
  const { cliente } = await resolver(c);
  const [r] = await sql`UPDATE eventos SET confirmacao = 'confirmado', atualizado_em = now() WHERE id = ${c.req.param("eventoId")} AND contrato_id IN ${contratosDe(cliente, true)} AND status = 'marcado' RETURNING id`;
  if (!r) throw notFound("Reunião não encontrada.");
  await audit(sql, { origem: "cliente", entidade: "evento", entidadeId: r.id, acao: "confirmar" });
  return c.json({ ok: true });
});

app.delete(`${p}/reuniao/:eventoId`, async (c) => {
  const { cliente } = await resolver(c);
  const [ev] = await sql<Row[]>`SELECT * FROM eventos WHERE id = ${c.req.param("eventoId")} AND contrato_id IN ${contratosDe(cliente, true)} AND status = 'marcado'`;
  if (!ev) throw notFound("Reunião não encontrada.");
  if (new Date(ev.inicio).getTime() - Date.now() < ANTECEDENCIA_H * 3600_000) throw new AppError(422, "Cancelamento só até 24 h antes. Fale com o seu especialista.");
  if (ev.google_event_id) await cancelarEventoHub(ev.google_event_id).catch((e) => console.error("[google] cancelar:", (e as Error).message));
  await sql`UPDATE eventos SET status = 'cancelado', atualizado_em = now() WHERE id = ${ev.id}`;
  await audit(sql, { origem: "cliente", entidade: "evento", entidadeId: ev.id, acao: "cancelar" });
  void emitir("reuniao.cancelada", ev.id);
  void avisarCSAgendaCliente(ev.id, "cancelou").catch(() => undefined);
  return c.json({ ok: true });
});
}

registrar(publicoRoutes, "/c/:token", (c) => contratoDoToken(c.req.param("token") ?? "", c.req.query("contrato")));

/** Área do cliente logado (/api/cliente/*): tudo igual ao link público, mas preso ao cliente da sessão (papel cliente). */
export const clienteRoutes = new Hono();
registrar(clienteRoutes, "", async (c) => { const v = c.get("viewer"); if (!v.clienteId) throw new AppError(403, "Este login não é de cliente."); return contratoDoCliente(v.clienteId, c.req.query("contrato")); });
