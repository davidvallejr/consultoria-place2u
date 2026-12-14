/**
 * A entrada do cliente: em que etapa ele está, o passo da vez e o que já pode abrir. As regras e os textos padrão estão em
 * domain/onboarding.ts; o que a equipe editou fica em config.onboarding. Aqui também nasce o cadastro quando a venda é ganha.
 */
import { fechamento as F, normalizarNicho, onboarding as O, type jogo as J } from "@place2u/domain";
import { sql } from "../db.ts";
import { AppError } from "../lib/http.ts";
import { avisar as avisarCanais } from "./avisos.service.ts";
import { conferirLimite } from "../plataforma/consultorias.service.ts";
import { acertarUsuario } from "./acesso-cliente.service.ts";
import { salvarPersonagem } from "./jogo.service.ts";

type Row = Record<string, any>;
export interface Alvo { cliente: Row; contrato: Row | null; ativos: Row[]; historico: Row | null }
const ENCONTROS = sql`('reuniao_cliente','encontro_consultoria','assessoria')`;

export async function lerConfig(): Promise<{ passos: O.Passo[]; versao: number }> {
  const [r] = await sql<Row[]>`SELECT valor FROM config WHERE chave = 'onboarding'`;
  return { passos: O.lerPassos(r?.valor?.passos), versao: Number(r?.valor?.versao ?? 0) };
}
/** grava a lista inteira; se outra pessoa salvou no meio, avisa em vez de apagar o trabalho dela */
export async function salvarConfig(passos: unknown, versao: number) {
  const valor = sql.json({ passos: O.lerPassos(passos), versao: versao + 1 } as never);
  const [r] = versao === 0 ? await sql`INSERT INTO config (chave, valor) VALUES ('onboarding', ${valor}) ON CONFLICT DO NOTHING RETURNING chave`
    : await sql`UPDATE config SET valor = ${valor}, atualizado_em = now() WHERE chave = 'onboarding' AND (valor->>'versao')::int = ${versao} RETURNING chave`;
  if (!r) throw new AppError(409, "Outra pessoa salvou o onboarding agora há pouco. Atualize a página para ver a versão dela antes de mudar.");
  return lerConfig();
}
export const equipeParaApresentar = () => sql<O.PessoaBase[]>`SELECT id, nome, cargo, foto_url, apresentacao FROM especialistas WHERE ativo ORDER BY nome`;

/** o estado da entrada deste cliente. Barato de propósito: todo pedido do painel passa por aqui. */
export async function situacao(a: Alvo, config?: Awaited<ReturnType<typeof lerConfig>>) {
  const id = a.cliente.id as string;
  const [[r], [m], cfg] = await Promise.all([
    sql<Row[]>`SELECT * FROM onboarding_clientes WHERE cliente_id = ${id}`,
    sql<Row[]>`SELECT (SELECT count(*)::int FROM eventos ev LEFT JOIN contratos k ON k.id = ev.contrato_id WHERE ${id} IN (ev.cliente_id, k.cliente_id) AND ev.tipo IN ${ENCONTROS} AND ev.status = 'realizado') AS encontros,
      (SELECT row_to_json(j) FROM (SELECT j.personagem, j.avatar FROM jogos j JOIN contratos k ON k.id = j.contrato_id WHERE k.cliente_id = ${id} ORDER BY k.status = 'ativo' DESC, j.atualizado_em DESC LIMIT 1) j) AS jogo,
      (EXISTS (SELECT 1 FROM contratos WHERE cliente_id = ${id} AND status = 'pendente') OR EXISTS (SELECT 1 FROM pp_pedidos WHERE cliente_id = ${id} AND origem IS DISTINCT FROM 'portal' AND status IN ('parcial','pago'))) AS comprou,
      (SELECT produto FROM pp_pedidos WHERE cliente_id = ${id} AND origem IS DISTINCT FROM 'portal' AND status <> 'cancelado' ORDER BY criado_em DESC LIMIT 1) AS produto`,
    config ?? lerConfig(),
  ]);
  // reunião que veio do Google tem cliente, mas não contrato; cliente de antes do onboarding conta como já atendido
  const encontros = Math.max(m!.encontros as number, r?.veterano ? 1 : 0), refazer = !!r?.refazer, jogo = m!.jogo as Row | null;
  // pausado e encerrado só consultam a própria história: nada trava
  const aplica = !!a.contrato || (!a.historico && !!m!.comprou);
  const daTrilha = (jogo ? { ...jogo.personagem, avatar: jogo.avatar } : {}) as O.Respostas;
  const respostas = { ...(refazer ? {} : daTrilha), ...(r?.respostas ?? {}) } as O.Respostas, feitos = (r?.feitos ?? []) as string[];
  const tipo = (a.contrato?.tipo ?? (/assessoria/i.test(m!.produto ?? "") ? "assessoria" : "consultoria")) as "consultoria" | "assessoria";
  const entrada = O.passosDaEntrada(cfg.passos, encontros > 0 && !refazer, tipo), faltam = entrada.filter((p) => !O.cumprido(p, respostas, feitos));
  const concluida = !!r?.concluido_em || (!refazer && !faltam.length);
  const etapa = O.etapaDe({ aplica, concluida, encontros, liberado: !!r?.liberado_em });
  return { etapa, aplica, concluida, encontros, refazer, respostas, feitos, entrada, faltam, passos: cfg.passos, sugestao: daTrilha, concluido_em: (r?.concluido_em ?? null) as string | null, liberado_em: (r?.liberado_em ?? null) as string | null, mexeu_em: (r?.atualizado_em ?? null) as string | null };
}
export type Situacao = Awaited<ReturnType<typeof situacao>>;

/** trava do servidor: a tela esconde, aqui ninguém passa por fora */
export async function exigirEtapa(a: Alvo, minimo: "encontro" | "livre") {
  const { etapa } = await situacao(a);
  if (etapa === "perfil") throw new AppError(403, "Termine a sua entrada no painel: é dela que sai a sua trilha.", "onboarding");
  if (minimo === "livre" && etapa === "encontro") throw new AppError(403, "Isto abre depois do seu primeiro encontro.", "primeiro_encontro");
}

/** só o que monta a trilha: o objetivo fica no onboarding */
const paraTrilha = ({ objetivo: _, ...r }: O.Respostas) => r as J.Personagem & { avatar: J.AvatarId };
/** contrato novo de quem já respondeu: a trilha nasce das mesmas respostas */
async function montarTrilhas(a: Alvo, r: O.Respostas) {
  if (!a.ativos.length) return;
  const tem = (await sql<{ contrato_id: string }[]>`SELECT contrato_id FROM jogos WHERE contrato_id = ANY(${a.ativos.map((k) => k.id)})`).map((x) => x.contrato_id);
  for (const k of a.ativos) if (!tem.includes(k.id)) await salvarPersonagem(k.id, paraTrilha(r));
}

/** o que a tela do cliente recebe */
export async function painelDeEntrada(a: Alvo) {
  const s = await situacao(a);
  if (s.etapa !== "perfil" && s.aplica && O.PERFIL.every((p) => O.respondida(p, s.respostas))) await montarTrilhas(a, s.respostas);
  const noPainel = s.aplica && s.etapa !== "perfil" ? s.passos.filter((p) => p.ativo && p.onde === (s.etapa === "encontro" ? "preparo" : "depois") && !s.feitos.includes(p.id)) : [];
  const mostrar = s.etapa === "perfil" ? s.entrada : noPainel;
  const equipe = mostrar.some((p) => p.tipo === "consultor" || p.tipo === "equipe") ? await equipeParaApresentar() : [], consultor = equipe.find((e) => e.id === a.contrato?.especialista_id) ?? null;
  return {
    etapa: s.etapa, nome: String(a.cliente.nome).split(" ")[0]!, contrato_id: (a.contrato?.id ?? null) as string | null,
    passos: s.etapa === "perfil" ? s.entrada.map((p) => ({ ...p, feito: O.cumprido(p, s.respostas, s.feitos), apresentados: O.resolverPessoas(p.pessoas, equipe, consultor) })) : [],
    respostas: s.respostas, sugestao: { uf: a.cliente.uf ?? null, nicho: a.cliente.nicho ?? null, canais: a.contrato?.canais ?? [], ...s.sugestao },
    consultor: consultor ? { ...O.apresentar(consultor), canais: (a.contrato?.canais ?? []) as string[] } : null, dicas: noPainel,
  };
}
export type PainelDeEntrada = Awaited<ReturnType<typeof painelDeEntrada>>;

/** salva um passo. Fora de ordem não passa: cada resposta abre a próxima pergunta. */
export async function cumprirPasso(a: Alvo, id: string, valor: unknown) {
  const s = await situacao(a), cid = a.cliente.id as string;
  if (!s.aplica) throw new AppError(409, "Nenhum contrato ativo.");
  if (s.etapa !== "perfil") { // cartão do painel: "entendi"
    if (!s.passos.some((p) => p.id === id && p.onde !== "entrada")) return; // a entrada já terminou em outra aba
    await sql`INSERT INTO onboarding_clientes (cliente_id, feitos, concluido_em) VALUES (${cid}, ${[id]}, now())
      ON CONFLICT (cliente_id) DO UPDATE SET feitos = array_append(array_remove(onboarding_clientes.feitos, ${id}), ${id}), atualizado_em = now()`;
    return;
  }
  const i = s.entrada.findIndex((p) => p.id === id), p = s.entrada[i];
  if (!p) throw new AppError(409, "Este passo mudou. Atualize a página.");
  if (s.entrada.slice(0, i).some((x) => !O.cumprido(x, s.respostas, s.feitos))) throw new AppError(409, "Termine o passo anterior primeiro.");
  const objetivo = p.tipo === "objetivo" ? O.lerObjetivo(valor) : null;
  const nova: O.Respostas | null = O.ehPergunta(p.tipo) ? O.lerResposta(p.tipo, valor) : p.tipo === "objetivo" ? (objetivo ? { objetivo } : null) : {};
  if (!nova) throw new AppError(422, p.tipo === "avatar" ? "Escolha um avatar para continuar." : p.tipo === "objetivo" ? "Conte em uma frase o que você espera alcançar." : "Escolha uma resposta para continuar.");
  if (p.conferir && Number((valor as Row | null)?.resposta) !== p.conferir.certa) throw new AppError(422, "Responda a pergunta deste passo para continuar.");
  if (nova.nicho) nova.nicho = normalizarNicho(nova.nicho) ?? nova.nicho;
  const respostas = { ...s.respostas, ...nova }, feitos = O.ehPergunta(p.tipo) || p.tipo === "objetivo" ? s.feitos : [...new Set([...s.feitos, id])];
  const acabou = s.entrada.every((x) => O.cumprido(x, respostas, feitos));
  // primeiro a trilha, depois a conclusão: se a trilha falhar, o painel não abre pela metade
  if (acabou) {
    for (const k of a.ativos) await salvarPersonagem(k.id, paraTrilha(respostas));
    await sql`UPDATE clientes SET uf = coalesce(uf, ${respostas.uf ?? null}), nicho = coalesce(nullif(nicho, ''), ${respostas.nicho ?? null}) WHERE id = ${cid}`;
  }
  await sql`INSERT INTO onboarding_clientes (cliente_id, respostas, feitos, concluido_em) VALUES (${cid}, ${sql.json(nova as never)}, ${feitos}, ${acabou ? sql`now()` : null})
    ON CONFLICT (cliente_id) DO UPDATE SET respostas = onboarding_clientes.respostas || EXCLUDED.respostas, feitos = (SELECT coalesce(array_agg(DISTINCT x), '{}') FROM unnest(onboarding_clientes.feitos || EXCLUDED.feitos) x),
      concluido_em = coalesce(onboarding_clientes.concluido_em, EXCLUDED.concluido_em), refazer = onboarding_clientes.refazer AND EXCLUDED.concluido_em IS NULL, cs_avisado_em = NULL, atualizado_em = now()`;
  if (!acabou) return;
  const quem = a.cliente.empresa || a.cliente.nome;
  if (a.contrato) await avisar([a.contrato.especialista_id], `${quem} terminou o onboarding`, "A trilha já está montada. Veja as respostas antes do encontro.", `/clientes/${cid}?aba=jornada`);
  if (!s.encontros) {
    await avisar(await doCS(), `${quem} terminou o onboarding`, a.contrato ? "A agenda do consultor já abriu para ele. Se ele não marcar, marque você." : "Falta criar o contrato e escolher o consultor.", "/onboarding");
    void avisarCanais(`onboarding:concluiu:${cid}:${Date.now()}`, `✅ ${quem} terminou o onboarding. ${a.contrato ? "Agenda liberada para marcar." : "Falta criar o contrato."}`, { discord: "cs" });
  }
}
/** "travei aqui": o cliente não fica preso. O CS recebe o passo e a dúvida e chama. */
export async function pedirAjuda(a: Alvo, texto: string) {
  const s = await situacao(a), passo = s.faltam[0]?.titulo;
  if (s.etapa !== "perfil" || !passo) throw new AppError(409, "A sua entrada já terminou. Fale com o seu consultor.");
  const nota = texto ? `${passo}: ${texto}` : passo;
  await sql`INSERT INTO onboarding_contatos (cliente_id, motivo, nota, por_nome) VALUES (${a.cliente.id}, 'pediu_ajuda', ${nota}, ${a.cliente.nome})`;
  await avisar(await doCS(), `${a.cliente.empresa || a.cliente.nome} pediu ajuda no onboarding`, nota, "/onboarding");
  void avisarCanais(`onboarding:ajuda:${a.cliente.id}:${Date.now()}`, `🆘 ${a.cliente.empresa || a.cliente.nome} pediu ajuda no onboarding: ${nota}`, { discord: "cs" });
}
/** o Sucesso do cliente; se ninguém tem esse cargo, os heads e a diretoria */
async function doCS() {
  const r = await sql<{ id: string; cs: boolean }[]>`SELECT e.id, e.cargo = 'Sucesso do cliente' AS cs FROM especialistas e LEFT JOIN usuarios u ON u.id = e.usuario_id WHERE e.ativo AND (e.cargo = 'Sucesso do cliente' OR u.papel IN ('head', 'admin'))`;
  return (r.some((x) => x.cs) ? r.filter((x) => x.cs) : r).map((x) => x.id);
}

const avisar = (ids: string[], titulo: string, texto: string, link: string) =>
  sql`INSERT INTO notificacoes (especialista_id, tipo, titulo, texto, link) SELECT id, 'onboarding', ${titulo.slice(0, 200)}, ${texto}, ${link} FROM especialistas WHERE id = ANY(${ids}) AND ativo`.catch((e) => console.error("[onboarding] aviso:", (e as Error).message));

// ── a equipe acompanha e ajusta
export async function alvoDoCliente(clienteId: string): Promise<Alvo | null> {
  const [cliente] = await sql<Row[]>`SELECT * FROM clientes WHERE id = ${clienteId}`;
  if (!cliente) return null;
  const ks = await sql<Row[]>`SELECT * FROM contratos WHERE cliente_id = ${clienteId} AND status IN ('ativo','pausado','encerrado') ORDER BY status = 'ativo' DESC, criado_em DESC`, ativos = ks.filter((k) => k.status === "ativo");
  return { cliente, contrato: ativos[0] ?? null, ativos, historico: ks[0] ?? null };
}
export async function resumoParaEquipe(a: Alvo) {
  const s = await situacao(a);
  return { etapa: s.etapa, aplica: s.aplica, feitos: s.entrada.length - s.faltam.length, total: s.entrada.length, passo: s.etapa === "perfil" ? s.faltam[0]?.titulo ?? null : null, encontros: s.encontros, concluido_em: s.concluido_em, liberado_em: s.liberado_em };
}
export async function liberar(a: Alvo, por: string) {
  const s = await situacao(a);
  if (s.etapa !== "encontro") throw new AppError(409, s.etapa === "perfil" ? "Primeiro o cliente termina a entrada. Se preferir, respondam juntos no painel dele." : "Já está tudo aberto para este cliente.");
  await sql`INSERT INTO onboarding_clientes (cliente_id, concluido_em, liberado_em, liberado_por) VALUES (${a.cliente.id}, now(), now(), ${por})
    ON CONFLICT (cliente_id) DO UPDATE SET liberado_em = now(), liberado_por = EXCLUDED.liberado_por, atualizado_em = now()`;
}
/** passa por tudo de novo, do avatar ao fim. A trilha e o que ele já fez continuam guardados. */
export async function recomecar(a: Alvo) {
  if (!a.contrato && a.historico) throw new AppError(409, "Este cliente não tem contrato ativo.");
  await sql`INSERT INTO onboarding_clientes (cliente_id, refazer) VALUES (${a.cliente.id}, true)
    ON CONFLICT (cliente_id) DO UPDATE SET respostas = '{}', feitos = '{}', refazer = true, concluido_em = NULL, liberado_em = NULL, liberado_por = NULL, atualizado_em = now()`;
}

// ── o painel do CS: quem está entrando, quem parou e o que falta fazer por dentro
const HORA = 3_600_000;
async function linhaDoCS(a: Alvo, cfg: Awaited<ReturnType<typeof lerConfig>>) {
  const s = await situacao(a, cfg);
  if (!s.aplica) return null;
  const id = a.cliente.id as string, [x] = await sql<Row[]>`SELECT
      (SELECT min(inicio) FROM eventos WHERE (contrato_id = ${a.contrato?.id ?? null} OR cliente_id = ${id}) AND tipo IN ${ENCONTROS} AND status = 'marcado' AND fim > now()) AS proximo,
      (SELECT nome FROM especialistas WHERE id = ${a.contrato?.especialista_id ?? null}) AS consultor,
      (SELECT min(pago_em) FROM pp_cobrancas c JOIN pp_pedidos p ON p.id = c.pedido_id WHERE p.cliente_id = ${id} AND c.status = 'pago') AS pagou_em,
      (SELECT coalesce(json_agg(json_build_object('motivo', o.motivo, 'nota', o.nota, 'por', o.por_nome, 'em', o.criado_em) ORDER BY o.criado_em DESC), '[]') FROM onboarding_contatos o WHERE o.cliente_id = ${id}) AS contatos`;
  const desde = a.contrato?.criado_em ?? x!.pagou_em ?? a.cliente.criado_em, feitos = s.entrada.length - s.faltam.length, ultimo = s.mexeu_em ?? desde;
  const st = O.situacaoCS({ etapa: s.etapa, feitos, horas_parado: (Date.now() - Date.parse(ultimo)) / HORA, tem_contrato: !!a.contrato, proximo: x!.proximo, encontros: s.encontros });
  return { cliente_id: id, nome: (a.cliente.empresa || a.cliente.nome) as string, contato: a.cliente.nome as string, telefone: (a.cliente.telefone ?? null) as string | null, token: a.cliente.token_publico as string,
    contrato_id: (a.contrato?.id ?? null) as string | null, tipo: (a.contrato?.tipo ?? null) as string | null, consultor: (x!.consultor ?? null) as string | null, situacao: st, refazendo: s.refazer, feitos, total: s.entrada.length, passo: s.faltam[0]?.titulo ?? null,
    desde, mexeu_em: s.mexeu_em, concluido_em: s.concluido_em, proximo: (x!.proximo ?? null) as string | null, novo: s.encontros === 0 || s.refazer, objetivo: s.respostas.objetivo ?? null, cenario: O.cenario(s.respostas.momento),
    contatos: x!.contatos as { motivo: O.Dificuldade; nota: string | null; por: string; em: string }[] };
}
export type LinhaCS = NonNullable<Awaited<ReturnType<typeof linhaDoCS>>>;
/** quem passa pela entrada: contrato ativo ou pendente, ou venda paga ainda sem contrato. `so` = carteira de um consultor. */
export async function painelDoCS(so: string | null): Promise<LinhaCS[]> {
  const ids = await sql<{ id: string }[]>`SELECT cl.id FROM clientes cl WHERE ${so ? sql`EXISTS (SELECT 1 FROM contratos k WHERE k.cliente_id = cl.id AND k.status = 'ativo' AND k.especialista_id = ${so})` : sql`
    EXISTS (SELECT 1 FROM contratos k WHERE k.cliente_id = cl.id AND k.status IN ('ativo','pendente')) OR EXISTS (SELECT 1 FROM pp_pedidos p WHERE p.cliente_id = cl.id AND p.origem IS DISTINCT FROM 'portal' AND p.status IN ('parcial','pago'))`}`;
  const cfg = await lerConfig(), out: LinhaCS[] = [];
  for (let i = 0; i < ids.length; i += 8) for (const l of await Promise.all(ids.slice(i, i + 8).map(async ({ id }) => linhaDoCS((await alvoDoCliente(id))!, cfg)))) if (l) out.push(l);
  return out.sort((a, b) => Date.parse(b.desde) - Date.parse(a.desde));
}
export async function registrarContato(clienteId: string, b: { motivo: O.Dificuldade; nota: string | null }, por: { id: string; nome: string }) {
  await sql`INSERT INTO onboarding_contatos (cliente_id, motivo, nota, por, por_nome) VALUES (${clienteId}, ${b.motivo}, ${b.nota}, ${por.id}, ${por.nome})`;
}
/** de hora em hora, em horário de trabalho: cliente novo que parou há mais de 24 horas vira um aviso para o CS, uma vez por parada */
export async function rodadaOnboarding() {
  const agora = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  if (agora.getHours() < 9 || agora.getHours() >= 18 || [0, 6].includes(agora.getDay())) return 0;
  const cfg = await lerConfig(), ids = await sql<{ id: string }[]>`SELECT cl.id FROM clientes cl LEFT JOIN onboarding_clientes o ON o.cliente_id = cl.id WHERE o.cs_avisado_em IS NULL AND o.concluido_em IS NULL AND o.veterano IS NOT TRUE
    AND (EXISTS (SELECT 1 FROM contratos k WHERE k.cliente_id = cl.id AND k.status IN ('ativo','pendente')) OR EXISTS (SELECT 1 FROM pp_pedidos p WHERE p.cliente_id = cl.id AND p.origem IS DISTINCT FROM 'portal' AND p.status IN ('parcial','pago')))
    AND NOT EXISTS (SELECT 1 FROM eventos ev LEFT JOIN contratos k ON k.id = ev.contrato_id WHERE cl.id IN (ev.cliente_id, k.cliente_id) AND ev.tipo IN ${ENCONTROS} AND ev.status = 'realizado')`;
  let n = 0;
  for (const { id } of ids) {
    const l = await linhaDoCS((await alvoDoCliente(id))!, cfg);
    if (!l || !["nao_comecou", "parado"].includes(l.situacao) || Date.now() - Date.parse(l.mexeu_em ?? l.desde) < O.HORAS_PARA_CHAMAR * HORA) continue;
    await sql`INSERT INTO onboarding_clientes (cliente_id, cs_avisado_em, atualizado_em) VALUES (${id}, now(), ${l.mexeu_em ?? l.desde}) ON CONFLICT (cliente_id) DO UPDATE SET cs_avisado_em = now()`;
    await avisar(await doCS(), `${l.nome} ainda não terminou o onboarding`, l.situacao === "parado" ? `Parou em "${l.passo}". Chame e pergunte se teve dificuldade.` : "Ainda não começou. Chame e confira se o link chegou.", "/onboarding"); n++;
  }
  return n;
}

// ── venda ganha: o painel nasce sozinho
export interface Venda { nome: string; empresa?: string | null; email?: string | null; telefone?: string | null; documento?: string | null }
const so = (v: unknown) => String(v ?? "").replace(/\D/g, "");
/** acha o cadastro pelo CNPJ, e-mail ou telefone; só cria quando não há nenhum. Dois cadastros com o mesmo dado: não adivinha. */
async function acharOuCriar(v: Venda): Promise<{ id: string; novo: boolean } | null> {
  const doc = so(v.documento), email = (v.email ?? "").trim().toLowerCase(), fone = so(v.telefone).slice(-11);
  for (const onde of [doc.length === 14 ? sql`regexp_replace(coalesce(cnpj, ''), '[^0-9]', '', 'g') = ${doc}` : null, email ? sql`lower(email) = ${email}` : null, fone.length >= 10 ? sql`right(regexp_replace(coalesce(telefone, ''), '[^0-9]', '', 'g'), 11) = ${fone}` : null]) {
    if (!onde) continue;
    const r = await sql<{ id: string }[]>`SELECT id FROM clientes WHERE ${onde} LIMIT 2`;
    if (r.length === 1) return { id: r[0]!.id, novo: false };
    if (r.length > 1) return null;
  }
  await conferirLimite("clientes");
  const [n] = await sql<{ id: string }[]>`INSERT INTO clientes (nome, empresa, email, telefone, cnpj) VALUES (${v.nome.trim().slice(0, 120)}, ${v.empresa?.trim().slice(0, 120) || null}, ${email || null}, ${v.telefone?.trim().slice(0, 30) || null}, ${doc.length === 14 ? doc : null}) RETURNING id`;
  await acertarUsuario(n!.id);
  return { id: n!.id, novo: true };
}
async function avisarVenda(cliente: { id: string } | null, nome: string) {
  if (cliente && (await sql`SELECT 1 FROM contratos WHERE cliente_id = ${cliente.id} AND status = 'ativo' LIMIT 1`).length) return; // renovação: já tem consultor
  await avisar(await doCS(), `Venda ganha: ${nome}`, cliente ? "O onboarding já está aberto para o cliente. Falta criar o contrato e escolher o consultor." : "Há mais de um cadastro com os mesmos dados. Confira qual é o certo e crie o contrato.", cliente ? "/onboarding" : "/clientes");
}
/** primeira parcela paga: liga o pedido ao cadastro (ou cria) e o painel do cliente já abre no onboarding */
export async function aoGanhar(pedidoId: string) {
  const [ped] = await sql<Row[]>`SELECT * FROM pp_pedidos WHERE id = ${pedidoId}`;
  if (!ped || ped.origem === "portal") return;
  const d = ped.contrato_dados as F.DadosContrato | null, nome = (d?.nome || ped.nome) as string, empresa = (d?.tem_cnpj ? d.razao_social : null) ?? null;
  const cl = ped.cliente_id ? { id: ped.cliente_id as string } : await acharOuCriar({ nome, empresa, email: d?.email || ped.email, telefone: ped.telefone, documento: d?.tem_cnpj ? d.cnpj : ped.documento });
  if (cl && !ped.cliente_id) await sql`UPDATE pp_pedidos SET cliente_id = ${cl.id} WHERE id = ${pedidoId} AND cliente_id IS NULL`;
  await avisarVenda(cl, empresa || nome);
}
/** venda marcada como ganha fora do PlacePay (CRM): mesma porta de entrada. Repetir o mesmo negócio devolve o mesmo cliente. */
export async function vendaDoCRM(v: Venda) {
  const cl = await acharOuCriar(v);
  if (cl?.novo !== false) await avisarVenda(cl, v.empresa || v.nome);
  if (!cl) throw new AppError(409, "Há mais de um cadastro com os mesmos dados. Confira em Clientes.");
  const [r] = await sql<{ token_publico: string }[]>`SELECT token_publico FROM clientes WHERE id = ${cl.id}`;
  return { cliente_id: cl.id, novo: cl.novo, token: r!.token_publico };
}
