/**
 * Portal de cursos: cadastro do seller (lead), cursos dele, aulas abertas × pagas, hora de consultoria.
 *  - A compra usa o PlacePay (pp_pedidos com origem = 'portal'); a aula abre quando o pedido está pago, sem cópia do estado.
 *  - O lead fica em `alunos` e vai para o CRM pelo endereço configurado em /portal-cursos (chave cifrada no banco).
 */
import { createHash, randomInt } from "node:crypto";
import { portalCursos as PC, progressoCurso } from "@place2u/domain";
import { ehCasa, sql, tenantAtual } from "../db.ts";
import { AppError, notFound } from "../lib/http.ts";
import { hashPassword } from "../lib/auth.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";
import { cifrar, decifrar } from "./integracoes.service.ts";
import { telefoneWhats } from "./avisos.service.ts";
import { enviarWhatsApp, whatsappConectado } from "./whatsapp.service.ts";
import { enviarEmail } from "./email.service.ts";
import { criarPedido } from "./placepay.service.ts";

type Row = Record<string, any>;

/* ── configuração ── */
export interface ConfigPortal { ativo: boolean; dias: number; preco_aula_centavos: number; hora_centavos: number; crm_url: string | null; crm_chave: string | null }
export async function configPortal(): Promise<ConfigPortal> {
  const [c] = await sql<Row[]>`SELECT valor FROM config WHERE chave = 'portal_cursos'`;
  return { ativo: false, dias: 7, preco_aula_centavos: 500, hora_centavos: 120_000, crm_url: null, crm_chave: null, ...(c?.valor ?? {}) };
}
export async function salvarConfigPortal(b: Partial<ConfigPortal>) {
  const novo: Row = { ...b };
  if (b.crm_chave) novo.crm_chave = await cifrar(b.crm_chave);
  await sql`INSERT INTO config (chave, valor) VALUES ('portal_cursos', ${sql.json({ ...(await configPortal()), ...novo } as never)}) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`;
}
export async function exigirPortal() { const c = await configPortal(); if (!c.ativo) throw notFound("O portal de cursos está desligado."); return c; }
const marca = () => (ehCasa() ? undefined : { nome: tenantAtual().nome });

/* ── cursos do portal ── */
/** todo curso do portal tem endereço próprio: nasce do título na primeira vez e não muda mais (link já divulgado) */
export async function garantirSlugs() {
  for (const k of await sql<Row[]>`SELECT id, titulo FROM cursos WHERE portal AND slug IS NULL`) {
    const base = PC.slugDe(k.titulo) || "curso", [ja] = await sql`SELECT 1 FROM cursos WHERE slug = ${base}`;
    await sql`UPDATE cursos SET slug = ${ja ? `${base}-${(k.id as string).slice(0, 4)}` : base} WHERE id = ${k.id} AND slug IS NULL`;
  }
}
async function estrutura(ids: string[]) {
  if (!ids.length) return { modulos: [] as Row[], aulas: [] as Row[] };
  const modulos = await sql<Row[]>`SELECT id, curso_id, titulo FROM curso_modulos WHERE curso_id = ANY(${ids}) ORDER BY ordem, titulo`;
  const aulas = await sql<Row[]>`SELECT a.id, a.modulo_id, m.curso_id, a.liberacao, a.preco_centavos, t.titulo FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id JOIN treinos t ON t.id = a.treino_id WHERE m.curso_id = ANY(${ids}) ORDER BY m.ordem, m.titulo, a.ordem`;
  return { modulos, aulas };
}
/** o primeiro módulo que tem aula (módulo vazio no começo não tranca o curso inteiro) */
const primeiro = (modulos: Row[], aulas: Row[], cursoId: string) => modulos.find((m) => m.curso_id === cursoId && aulas.some((a) => a.modulo_id === m.id))?.id as string | undefined;

export async function dadosPagina(cursoId: string): Promise<PC.DadosPagina> {
  const cfg = await configPortal();
  const [k] = await sql<Row[]>`SELECT * FROM cursos WHERE id = ${cursoId}`;
  if (!k) throw notFound("Curso não encontrado.");
  const { modulos, aulas } = await estrutura([k.id]), p = primeiro(modulos, aulas, k.id);
  return { curso: { id: k.id, slug: k.slug ?? PC.slugDe(k.titulo), titulo: k.titulo, descricao: k.descricao, capa_url: k.capa_url, preco_curso_centavos: k.preco_curso_centavos,
    modulos: modulos.map((m) => ({ titulo: m.titulo, aulas: aulas.filter((a) => a.modulo_id === m.id).map((a) => ({ titulo: a.titulo, aberta: PC.aulaAberta(a as never, p) })) })).filter((m) => m.aulas.length) },
    textos: k.pagina ?? {}, dias: cfg.dias, preco_aula_centavos: k.preco_aula_centavos ?? cfg.preco_aula_centavos, base: urlBase(), marca: marca() };
}
export async function paginaDoCurso(slug: string): Promise<string | null> {
  if (!(await configPortal()).ativo) return null;
  await garantirSlugs();
  const [k] = await sql<Row[]>`SELECT id FROM cursos WHERE slug = ${slug} AND portal AND publicado`;
  return k ? PC.renderPaginaCurso(await dadosPagina(k.id)) : null;
}
export async function vitrine(): Promise<string | null> {
  const cfg = await configPortal();
  if (!cfg.ativo) return null;
  await garantirSlugs();
  const cursos = await sql<Row[]>`SELECT titulo, descricao, capa_url, slug, (SELECT count(*)::int FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id WHERE m.curso_id = k.id) AS aulas FROM cursos k WHERE portal AND publicado ORDER BY ordem, criado_em`;
  return PC.renderVitrine({ cursos: cursos.filter((k) => k.aulas > 0) as never, dias: cfg.dias, preco_aula_centavos: cfg.preco_aula_centavos, base: urlBase(), marca: marca() });
}

/* ── acesso do aluno ── */
async function acessoDe(aluno: Row): Promise<PC.AcessoAluno> {
  const pagas = await sql<Row[]>`SELECT c.tipo, c.aula_id, c.curso_id FROM aluno_compras c JOIN pp_pedidos p ON p.id = c.pedido_id WHERE c.aluno_id = ${aluno.id} AND p.status = 'pago' AND c.tipo <> 'hora'`;
  return { gratis_ate: aluno.gratis_ate, tudo_ate: aluno.tudo_ate, aulas: new Set(pagas.filter((x) => x.tipo === "aula").map((x) => x.aula_id)), cursos: new Set(pagas.filter((x) => x.tipo === "curso").map((x) => x.curso_id)) };
}
export async function cursosDoPortal(aluno: Row) {
  const cursos = await sql<Row[]>`SELECT k.id, k.titulo, k.descricao, k.capa_url, EXISTS (SELECT 1 FROM aluno_cursos x WHERE x.curso_id = k.id AND x.aluno_id = ${aluno.id}) AS meu FROM cursos k WHERE k.portal AND k.publicado ORDER BY k.ordem, k.criado_em`;
  const { modulos, aulas } = await estrutura(cursos.map((k) => k.id)), ac = await acessoDe(aluno);
  const feitas = (await sql<Row[]>`SELECT aula_id FROM aluno_progresso WHERE aluno_id = ${aluno.id}`).map((r) => r.aula_id as string);
  return cursos.map((k) => { const as = aulas.filter((a) => a.curso_id === k.id), p = primeiro(modulos, aulas, k.id);
    return { ...k, aulas: as.length, liberadas: as.filter((a) => PC.aulaLiberada(a as never, k.id, p, ac)).length, progresso: progressoCurso(as.map((a) => a.id), feitas) }; }).filter((k) => k.aulas > 0);
}
async function cursoAberto(id: string) {
  const [k] = await sql<Row[]>`SELECT * FROM cursos WHERE id = ${id} AND portal AND publicado`;
  if (!k) throw notFound("Curso não disponível.");
  return k;
}
export async function cursoDoPortal(aluno: Row, cursoId: string) {
  const cfg = await configPortal(), k = await cursoAberto(cursoId);
  const { modulos, aulas } = await estrutura([k.id]), ac = await acessoDe(aluno), p = primeiro(modulos, aulas, k.id);
  const feitas = new Set((await sql<Row[]>`SELECT aula_id FROM aluno_progresso WHERE aluno_id = ${aluno.id}`).map((r) => r.aula_id as string));
  const [meu] = await sql`SELECT 1 FROM aluno_cursos WHERE aluno_id = ${aluno.id} AND curso_id = ${k.id}`;
  const todas = aulas.map((a) => ({ id: a.id as string, modulo_id: a.modulo_id, titulo: a.titulo, concluida: feitas.has(a.id), liberada: PC.aulaLiberada(a as never, k.id, p, ac), aberta: PC.aulaAberta(a as never, p), preco_centavos: PC.precoDaAula(a, k, cfg.preco_aula_centavos) }));
  return { id: k.id, titulo: k.titulo, descricao: k.descricao, capa_url: k.capa_url, meu: !!meu, comprado: ac.cursos.has(k.id), preco_curso_centavos: k.preco_curso_centavos, progresso: progressoCurso(todas.map((a) => a.id), feitas),
    modulos: modulos.map((m) => ({ id: m.id, titulo: m.titulo, aulas: todas.filter((a) => a.modulo_id === m.id) })).filter((m) => m.aulas.length) };
}
/** uma aula do portal com preço e se está liberada. O conteúdo só sai em `aulaDoPortal`. */
async function aulaDe(aluno: Row, aulaId: string) {
  const [r] = await sql<Row[]>`SELECT m.curso_id FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id WHERE a.id = ${aulaId}`;
  if (!r) throw notFound("Aula não encontrada.");
  const curso = await cursoDoPortal(aluno, r.curso_id);
  return { curso, aula: curso.modulos.flatMap((m) => m.aulas).find((a) => a.id === aulaId)! };
}
export async function aulaDoPortal(aluno: Row, aulaId: string) {
  const { aula } = await aulaDe(aluno, aulaId);
  if (!aula.liberada) return { ...aula, bloqueada: true as const };
  const [t] = await sql<Row[]>`SELECT t.descricao, t.blocos, t.passos, t.midias FROM curso_aulas a JOIN treinos t ON t.id = a.treino_id WHERE a.id = ${aulaId}`;
  return { ...aula, bloqueada: false as const, ...t, blocos: ((t.blocos ?? []) as Row[]).map(({ transcricao, ...b }) => b) };
}
export async function concluirAulaPortal(aluno: Row, aulaId: string, feita: boolean) {
  const { aula } = await aulaDe(aluno, aulaId);
  if (!aula.liberada) throw new AppError(402, "Esta aula ainda não está liberada.");
  if (feita) await sql`INSERT INTO aluno_progresso (aluno_id, aula_id) VALUES (${aluno.id}, ${aulaId}) ON CONFLICT DO NOTHING`;
  else await sql`DELETE FROM aluno_progresso WHERE aluno_id = ${aluno.id} AND aula_id = ${aulaId}`;
}

/* ── compras ── */
export type Compra = { tipo: "aula"; aula_id: string } | { tipo: "curso"; curso_id: string } | { tipo: "hora"; horas: number; recado?: string | null };
/** abre (ou reaproveita) o pagamento. O preço sai sempre daqui; o navegador só diz o que quer comprar. */
export async function comprar(aluno: Row, b: Compra): Promise<{ token: string }> {
  const cfg = await exigirPortal();
  let centavos: number, produto: string, aula: string | null = null, curso: string | null = null;
  if (b.tipo === "aula") {
    const x = await aulaDe(aluno, b.aula_id);
    if (x.aula.liberada && !x.aula.aberta) throw new AppError(409, "Esta aula já está liberada para você.");
    const ac = await acessoDe(aluno);
    if (ac.aulas.has(b.aula_id) || x.curso.comprado) throw new AppError(409, "Você já tem esta aula.");
    [centavos, produto, aula, curso] = [x.aula.preco_centavos, `Aula: ${x.aula.titulo}`, b.aula_id, x.curso.id];
  } else if (b.tipo === "curso") {
    const k = await cursoDoPortal(aluno, b.curso_id);
    if (!k.preco_curso_centavos) throw new AppError(409, "Este curso é vendido por aula.");
    if (k.comprado) throw new AppError(409, "Você já tem este curso.");
    [centavos, produto, curso] = [k.preco_curso_centavos, `Curso: ${k.titulo}`, k.id];
  } else [centavos, produto] = [cfg.hora_centavos * b.horas, b.horas === 1 ? "1 hora de consultoria" : `${b.horas} horas de consultoria`];
  // o mesmo item, pelo mesmo preço, ainda sem pagar: volta para o mesmo pagamento (o Pix já gerado continua valendo)
  const [ja] = await sql<Row[]>`SELECT p.token, c.id FROM aluno_compras c JOIN pp_pedidos p ON p.id = c.pedido_id WHERE c.aluno_id = ${aluno.id} AND c.tipo = ${b.tipo} AND p.status = 'aberto' AND (c.criado_em AT TIME ZONE 'America/Sao_Paulo')::date = (now() AT TIME ZONE 'America/Sao_Paulo')::date AND p.total_centavos = ${centavos}
    AND p.produto = ${produto.slice(0, 160)} AND c.aula_id IS NOT DISTINCT FROM ${aula} AND c.curso_id IS NOT DISTINCT FROM ${curso} ORDER BY c.criado_em DESC LIMIT 1`;
  if (ja) { if (b.tipo === "hora") await sql`UPDATE aluno_compras SET recado = ${b.recado ?? null} WHERE id = ${ja.id}`; return { token: ja.token }; }
  const ped = await criarPedido({ produto: produto.slice(0, 160), total_centavos: centavos, forma: "avista", confirmacao: "mercadopago", aceita_cartao: true, cartao_sem_juros_ate: 1, nome: aluno.nome, telefone: aluno.telefone, email: aluno.email, consultor_pct: 0, origem: "portal" } as never, { userId: null, especialistaId: null });
  await sql`INSERT INTO aluno_compras (aluno_id, pedido_id, tipo, aula_id, curso_id, horas, recado) VALUES (${aluno.id}, ${ped.id}, ${b.tipo}, ${aula}, ${curso}, ${b.tipo === "hora" ? b.horas : null}, ${b.tipo === "hora" ? b.recado ?? null : null})`;
  return { token: ped.token };
}
export const comprasDe = (alunoId: string) => sql<Row[]>`SELECT c.id, c.tipo, c.curso_id, c.aula_id, c.horas, c.atendida_em, c.criado_em, p.produto, p.total_centavos, p.status, p.token,
    (SELECT max(x.pago_em) FROM pp_cobrancas x WHERE x.pedido_id = p.id) AS pago_em FROM aluno_compras c JOIN pp_pedidos p ON p.id = c.pedido_id WHERE c.aluno_id = ${alunoId} AND p.status <> 'cancelado' ORDER BY c.criado_em DESC`;

/** sininho só da diretoria e dos heads; um aviso por assunto enquanto não for lido */
async function avisarLideranca(tipo: string, titulo: string, texto: string) {
  await sql.begin(async (tx) => {
    if (tipo === "lead_curso") await tx`DELETE FROM notificacoes WHERE tipo = ${tipo} AND lida_em IS NULL`;
    await tx`INSERT INTO notificacoes (especialista_id, tipo, titulo, texto, link) SELECT e.id, ${tipo}, ${titulo.slice(0, 200)}, ${texto.slice(0, 1000)}, ${tipo === "hora_consultoria" ? "/portal-cursos?aba=vendas" : "/portal-cursos"} FROM especialistas e JOIN usuarios u ON u.id = e.usuario_id WHERE u.ativo AND u.papel IN ('admin','head')`;
  });
}
/** chamado pelo PlacePay quando um pedido do portal é pago (a aula já abriu: aqui é só o aviso da hora de consultoria) */
export async function aoPagarPortal(pedidoId: string) {
  const [c] = await sql<Row[]>`SELECT c.tipo, c.horas, c.recado, a.nome, a.telefone FROM aluno_compras c JOIN alunos a ON a.id = c.aluno_id WHERE c.pedido_id = ${pedidoId}`;
  if (c?.tipo === "hora") await avisarLideranca("hora_consultoria", `${c.nome} comprou ${c.horas} h de consultoria`, `Combine o horário: ${c.telefone}.${c.recado ? ` "${c.recado}"` : ""}`);
}

/* ── lead → CRM ── */
export function corpoDoLead(a: Row, curso: string | null) {
  return { id: a.id, nome: a.nome, email: a.email, telefone: a.telefone, empresa: a.empresa, nicho: a.nicho, marketplaces: a.canais, funcionarios: a.funcionarios, faturamento: a.faturamento, origem: "Portal de cursos", curso, utm: a.origem, cadastrado_em: new Date(a.criado_em).toISOString() };
}
export async function enviarLead(id: string): Promise<{ ok: boolean; erro?: string }> {
  const cfg = await configPortal();
  if (!cfg.crm_url) return { ok: false, erro: "O endereço do CRM ainda não foi configurado." };
  const [a] = await sql<Row[]>`SELECT a.*, k.titulo AS curso FROM alunos a LEFT JOIN cursos k ON k.id = a.curso_origem WHERE a.id = ${id}`;
  if (!a) throw notFound("Cadastro não encontrado.");
  let erro: string | null = null;
  try {
    const chave = cfg.crm_chave ? await decifrar(cfg.crm_chave) : null;
    const r = await fetch(cfg.crm_url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(15_000), headers: { "content-type": "application/json", "x-idempotency-key": `p2u-aluno:${a.id}`, ...(chave ? { "x-api-key": chave } : {}) }, body: JSON.stringify(corpoDoLead(a, a.curso)) });
    if (!r.ok) erro = `O CRM respondeu ${r.status}.`;
  } catch (e) { erro = `Sem resposta do CRM: ${(e as Error).message}`.slice(0, 200); }
  await sql`UPDATE alunos SET crm_status = ${erro ? "erro" : "enviado"}, crm_em = now(), crm_erro = ${erro} WHERE id = ${id}`;
  return erro ? { ok: false, erro } : { ok: true };
}

/** CRM configurado depois: manda, um por vez, quem se cadastrou antes ou falhou. Cadastro bloqueado (teste) não vai */
export async function enviarPendentes() {
  if (!(await configPortal()).crm_url) return 0;
  const l = await sql<Row[]>`SELECT id FROM alunos WHERE ativo AND crm_status <> 'enviado' ORDER BY criado_em`;
  for (const a of l) await enviarLead(a.id);
  return l.length;
}

/* ── cadastro e senha ── */
export interface NovoAluno { nome: string; email: string; telefone: string; empresa: string; nicho: string; canais: string[]; funcionarios: string; faturamento: string; senha: string; curso_id: string | null; origem: Record<string, string> }
export async function cadastrar(b: NovoAluno) {
  const cfg = await exigirPortal();
  const fone = telefoneWhats(b.telefone);
  if (!fone) throw new AppError(422, "Informe o WhatsApp com DDD.");
  const [curso] = b.curso_id ? await sql<Row[]>`SELECT id, titulo FROM cursos WHERE id = ${b.curso_id} AND portal AND publicado` : [];
  const [a] = await sql<Row[]>`INSERT INTO alunos (nome, email, telefone, empresa, nicho, canais, funcionarios, faturamento, senha_hash, curso_origem, origem, gratis_ate, ultimo_acesso)
    VALUES (${b.nome}, ${b.email}, ${fone}, ${b.empresa}, ${b.nicho}, ${b.canais}, ${b.funcionarios}, ${b.faturamento}, ${await hashPassword(b.senha)}, ${curso?.id ?? null}, ${sql.json(b.origem)}, now() + ${cfg.dias} * interval '1 day', now())
    ON CONFLICT (email) DO NOTHING RETURNING id, nome`;
  if (!a) throw new AppError(409, "Este e-mail já tem acesso. Toque em “Já tenho acesso” e entre com a sua senha.");
  if (curso) await sql`INSERT INTO aluno_cursos (aluno_id, curso_id) VALUES (${a.id}, ${curso.id}) ON CONFLICT DO NOTHING`;
  const [esperando] = await sql<Row[]>`SELECT count(*)::int AS n FROM alunos WHERE ativo AND etapa = 'novo'`;
  void avisarLideranca("lead_curso", esperando!.n > 1 ? `${esperando!.n} leads do portal esperando contato. Último: ${b.nome}` : `Novo lead no portal: ${b.nome}`, `${b.empresa} · ${b.nicho} · ${b.faturamento}${curso ? ` · ${curso.titulo}` : ""}`).catch((e) => console.error("[portal] aviso:", (e as Error).message));
  if (cfg.crm_url) void enviarLead(a.id).catch((e) => console.error("[portal] crm:", (e as Error).message));
  return a as Row & { id: string };
}

/** esqueci a senha: código no WhatsApp do cadastro (ou e-mail). ponytail: em memória, como o código de login da equipe */
const codigos = new Map<string, { hash: string; expira: number; tentativas: number; enviado: number }>();
const sha = (t: string) => createHash("sha256").update(t).digest("hex");
export async function pedirCodigo(email: string) {
  const [a] = await sql<Row[]>`SELECT id, telefone FROM alunos WHERE email = ${email} AND ativo`;
  if (!a) return; // a resposta é a mesma para quem não tem cadastro
  const chave = `${tenantAtual().slug}:${a.id}`, ja = codigos.get(chave);
  if (ja && Date.now() - ja.enviado < 60_000) return;
  const codigo = String(randomInt(0, 1_000_000)).padStart(6, "0"), texto = `${codigo} é o seu código para criar uma nova senha no portal de cursos. Vale por 10 minutos. Não passe para ninguém.`;
  codigos.set(chave, { hash: sha(`${a.id}:${codigo}`), expira: Date.now() + 10 * 60_000, tentativas: 0, enviado: Date.now() });
  try { if (whatsappConectado()) await enviarWhatsApp(a.telefone, texto); else await enviarEmail(email, "Seu código para a nova senha", texto); }
  catch (e) { codigos.delete(chave); console.error("[portal] código de senha:", (e as Error).message); }
}
export async function novaSenha(email: string, codigo: string, senha: string): Promise<string> {
  const [a] = await sql<Row[]>`SELECT id FROM alunos WHERE email = ${email} AND ativo`;
  const chave = a && `${tenantAtual().slug}:${a.id}`, c = chave ? codigos.get(chave) : undefined;
  if (!a || !c || c.expira < Date.now() || c.tentativas >= 5) throw new AppError(422, "Código expirado ou inválido. Peça um novo.");
  if (c.hash !== sha(`${a.id}:${codigo.replace(/\D/g, "")}`)) { c.tentativas++; throw new AppError(422, "Código incorreto."); }
  codigos.delete(chave!);
  const hash = await hashPassword(senha);
  await sql.begin(async (tx) => { await tx`UPDATE alunos SET senha_hash = ${hash} WHERE id = ${a.id}`; await tx`DELETE FROM alunos_sessoes WHERE aluno_id = ${a.id}`; });
  return a.id;
}
