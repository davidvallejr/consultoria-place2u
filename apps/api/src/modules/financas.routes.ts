/**
 * Minhas finanças: o Financeiro (stack "financeiro") dentro do Place Prime, para cada pessoa da equipe
 * (consultor, especialista, prestador, closer…) ter as contas pessoais e as do próprio CNPJ.
 *
 * - O site do Financeiro é publicado aqui mesmo em /financas/* (proxy para FINANCEIRO_URL na rede do docker), então
 *   abre em consultoria.playtodigital.com.br/financas com HTTPS e sem outro domínio.
 * - POST /api/financas/entrar: pede ao Financeiro (servidor → servidor, segredo FINANCEIRO_SSO_SEGREDO) um código de
 *   uso único para quem está logado; o navegador abre /financas/api/v1/sso/entrar?c=… e já cai no financeiro dele.
 * - Privacidade: o espaço pessoal e o do CNPJ são só da pessoa. A Place2u (nem a diretoria) não vê pelo sistema.
 *   "Ver como" (diretoria olhando o painel de outra pessoa) NUNCA abre as finanças dela.
 * - Vendido à parte: a Place2u tem tudo; numa consultoria white label só abre se o plano libera "financas", e os extras
 *   (imóveis, impostos, documentos, patrimônio, nota fiscal) vão no SSO conforme o plano. Nunca para login de cliente.
 */
import http from "node:http";
import { Readable } from "node:stream";
import { Hono, type Context } from "hono";
import { env } from "../env.ts";
import { pedirOpenAI } from "../lib/openai.ts";
import { plataforma as P } from "@place2u/domain";
import { ehCasa, tenantAtual } from "../db.ts";
import { AppError } from "../lib/http.ts";
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { getCookie } from "hono/cookie";
import { clientIp, checkPassword, COOKIE, loadViewer } from "../lib/auth.ts";
import { body } from "../lib/http.ts";
import { sql } from "../db.ts";

export const financasLigado = () => !!env.FINANCEIRO_URL && (env.FINANCEIRO_SSO_SEGREDO ?? "").length >= 32;

/** a consultoria comprou Minhas finanças? (a Place2u tem tudo) */
const liberado = () => P.temModulo(tenantAtual().modulos, "financas");

export const financasRoutes = new Hono();

financasRoutes.get("/status", (c) => {
  const v = c.get("viewer");
  return c.json({ ligado: financasLigado() && liberado(), pode: v.papel !== "cliente" && !v.verComo && v.financas, modulos: P.modulosFinanceiro(tenantAtual().modulos) });
});

/** id da pessoa no Financeiro: na Place2u o próprio id; nas consultorias, com o slug na frente */
const idFin = (userId: string) => (ehCasa() ? userId : `${tenantAtual().slug}:${userId}`);
/** chamada servidor → servidor ao Financeiro (segredo compartilhado) */
async function financeiro(caminho: string, corpo: unknown): Promise<{ status: number; j: Record<string, any> | null }> {
  if (!financasLigado()) throw new AppError(503, "Minhas finanças ainda não foi ligado no servidor.");
  try {
    const r = await fetch(new URL(caminho, env.FINANCEIRO_URL), { method: "POST", headers: { "content-type": "application/json", "x-sso-segredo": env.FINANCEIRO_SSO_SEGREDO! }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(10_000) });
    return { status: r.status, j: (await r.json().catch(() => null)) as Record<string, any> | null };
  } catch {
    throw new AppError(503, "O Financeiro não respondeu. Tente de novo em instantes.");
  }
}
/** o closer, o prestador e a diretoria não passam pela trava de telas, então confere aqui */
function podeAbrir(v: { papel: string; financas: boolean; verComo?: unknown }) {
  if (!v.financas) throw new AppError(403, "Minhas finanças está desligada por enquanto.");
  if (!liberado()) throw new AppError(403, "Minhas finanças não faz parte do plano desta consultoria.", "modulo_bloqueado");
  if (v.papel === "cliente") throw new AppError(403, "Minhas finanças é para a equipe.");
  if (v.verComo) throw new AppError(403, "As finanças são pessoais: não abrem no modo \"ver como\".");
}
/** cria (1ª vez) ou atualiza a conta no Financeiro e devolve o código de entrada */
const emitir = (v: { userId: string; nome: string; email: string; papel: string }) =>
  financeiro("/api/v1/sso/place-prime/emitir", { id: idFin(v.userId), nome: v.nome, email: v.email, papel: v.papel, modulos: P.modulosFinanceiro(tenantAtual().modulos) });

financasRoutes.post("/entrar", async (c) => {
  const v = c.get("viewer");
  podeAbrir(v);
  const r = await emitir(v);
  if (r.status === 409) return c.json({ conta_existente: true, login: "/financas/login" });
  if (r.status >= 300 || !r.j?.entrar) throw new AppError(503, r.j?.error ?? "O Financeiro não liberou a entrada agora.");
  return c.json({ url: r.j.entrar });
});

/**
 * Acesso direto (tela de login /financas/login, celular): a pessoa escolhe aqui no painel
 *  - "mesma": entra lá com o e-mail e a senha daqui (o Financeiro confere aqui a cada login)
 *  - "propria": uma senha só das finanças
 *  - "nenhum": só pelo botão Minhas finanças
 */
financasRoutes.get("/acesso", async (c) => {
  const v = c.get("viewer");
  podeAbrir(v);
  const r = await financeiro("/api/v1/sso/place-prime/acesso", { id: idFin(v.userId), modo: "consultar" });
  const [u] = await sql<{ tem: boolean }[]>`SELECT senha_hash IS NOT NULL AS tem FROM usuarios WHERE id = ${v.userId}`;
  return c.json({ modo: r.j?.modo ?? "sem_conta", email: r.j?.email ?? v.email, tem_senha_aqui: !!u?.tem, mesma_disponivel: ehCasa() });
});
financasRoutes.post("/acesso", async (c) => {
  const v = c.get("viewer");
  podeAbrir(v);
  const b = await body(c, z.object({ modo: z.enum(["mesma", "propria", "nenhum"]), senha: z.string().max(200).nullish() }));
  if (b.modo === "mesma") {
    if (!ehCasa()) throw new AppError(400, "Nesta consultoria, crie uma senha só para as finanças.");
    const [u] = await sql<{ tem: boolean }[]>`SELECT senha_hash IS NOT NULL AS tem FROM usuarios WHERE id = ${v.userId}`;
    if (!u?.tem) throw new AppError(400, "Você entra aqui sem senha (Google ou código). Crie uma senha em Trocar senha, ou uma senha só para as finanças.");
  }
  let r = await financeiro("/api/v1/sso/place-prime/acesso", { id: idFin(v.userId), modo: b.modo, senha: b.senha ?? null });
  if (r.j?.modo === "sem_conta") {
    // nunca abriu as finanças: cria a conta agora e aplica a escolha
    const e = await emitir(v);
    if (e.status === 409) throw new AppError(409, "Já existe um login do Financeiro com o seu e-mail. Entre por /financas/login com a senha de lá.");
    if (e.status >= 300) throw new AppError(503, e.j?.error ?? "O Financeiro não respondeu.");
    r = await financeiro("/api/v1/sso/place-prime/acesso", { id: idFin(v.userId), modo: b.modo, senha: b.senha ?? null });
  }
  if (r.status >= 300) throw new AppError(r.status === 400 ? 400 : 503, r.j?.error ?? "Não foi possível salvar o acesso.");
  return c.json({ modo: r.j?.modo, email: r.j?.email });
});

/**
 * Servidor → servidor: o Financeiro pergunta se a senha confere ("mesma senha do Place Prime").
 * Fora do login do painel; protegido pelo segredo e pelo mesmo bloqueio de tentativas erradas do login daqui.
 */
/** Financeiro → aqui: o token da Focus NFe salvo em Integrações (rede interna, segredo compartilhado). */
export async function focusInterno(c: Context) {
  const seg = env.FINANCEIRO_SSO_SEGREDO ?? "";
  const enviado = c.req.header("x-sso-segredo") ?? "";
  const h = (x: string) => createHash("sha256").update(x).digest();
  if (seg.length < 32 || !ehCasa() || !timingSafeEqual(h(enviado), h(seg))) return c.json({ error: "Não autorizado." }, 401);
  const { gatewayDaIntegracao } = await import("./prestadores-pj.service.ts");
  const g = await gatewayDaIntegracao();
  return c.json(g ? { token: g.token, ambiente: g.ambiente } : { token: null });
}
/**
 * Financeiro → aqui: o que a empresa deve a este prestador (para virar "a receber" nas finanças DELE).
 * Só leitura, só os dados do próprio prestador ligado ao usuário. Uma linha por sugestão do mês (ou nota avulsa).
 */
export async function recebiveisInterno(c: Context) {
  const seg = env.FINANCEIRO_SSO_SEGREDO ?? "";
  const enviado = c.req.header("x-sso-segredo") ?? "";
  const h = (x: string) => createHash("sha256").update(x).digest();
  if (seg.length < 32 || !ehCasa() || !timingSafeEqual(h(enviado), h(seg))) return c.json({ error: "Não autorizado." }, 401);
  const b = await body(c, z.object({ id: z.string().uuid() }));
  const [p] = await sql<{ id: string }[]>`SELECT p.id FROM pj_prestadores p JOIN usuarios u ON u.id = ${b.id} AND u.ativo
    LEFT JOIN especialistas e ON e.id = p.especialista_id
    WHERE p.status <> 'inativo' AND (e.usuario_id = u.id OR lower(p.email) = lower(u.email)) ORDER BY (e.usuario_id = u.id) DESC NULLS LAST LIMIT 1`;
  if (!p) return c.json({ prestador: false, itens: [] });
  const { configPJ } = await import("./prestadores-pj.service.ts");
  const pagador = (await configPJ()).tomador.razao_social || "Place2u";
  const desde = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);
  const itens = await sql<Record<string, unknown>[]>`
    SELECT coalesce(s.id, n.id)::text AS id, coalesce(s.competencia, n.competencia)::text AS competencia, coalesce(s.descricao, n.descricao, 'Serviços') AS descricao,
      coalesce(n.valor_liquido_centavos, s.valor_centavos) AS valor, coalesce(n.valor_bruto_centavos, s.valor_centavos) AS bruto, s.prazo::text AS prazo, s.tipo,
      CASE WHEN s.status = 'cancelada' OR n.status_fiscal = 'cancelada' OR n.aprovacao = 'reprovada' THEN 'cancelado'
           WHEN n.pagamento = 'pago' THEN 'pago' WHEN n.aprovacao = 'aprovada' THEN 'aprovado' WHEN n.id IS NOT NULL THEN 'nota_enviada' ELSE 'a_faturar' END AS status,
      n.pago_em::text AS pago_em, n.numero AS nota
    FROM pj_sugestoes s FULL JOIN pj_notas n ON n.sugestao_id = s.id
    WHERE coalesce(s.prestador_id, n.prestador_id) = ${p.id} AND coalesce(s.status, 'enviada') <> 'rascunho' AND coalesce(s.competencia, n.competencia) >= ${desde}
    ORDER BY 2 DESC LIMIT 60`;
  return c.json({ prestador: true, pagador, itens });
}
/** segredo compartilhado Financeiro ↔ Place Prime (rede interna) */
function segredoOk(c: Context) {
  const seg = env.FINANCEIRO_SSO_SEGREDO ?? "";
  const enviado = c.req.header("x-sso-segredo") ?? "";
  const h = (x: string) => createHash("sha256").update(x).digest();
  return seg.length >= 32 && ehCasa() && timingSafeEqual(h(enviado), h(seg));
}
/**
 * Financeiro → aqui: foto de um boleto → linha digitável, valor, vencimento e beneficiário lidos pela IA barata (a barata, lib/openai.ts).
 * A chave da OpenAI fica só aqui (Integrações/config); respeita o teto diário de gasto com IA. O Financeiro CONFERE
 * os dígitos verificadores da linha devolvida — se a IA errar um número, o boleto é recusado (nunca lança valor inventado).
 */
export async function lerBoletoImagemInterno(c: Context) {
  if (!segredoOk(c)) return c.json({ error: "Não autorizado." }, 401);
  const b = await body(c, z.object({ imagem: z.string().max(4_000_000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/) }));
  const { chaveOpenAI, gastoIAHoje, somarGasto } = await import("./ao-vivo.service.ts");
  const chave = await chaveOpenAI();
  if (!chave) return c.json({ error: "A leitura por foto precisa da chave da OpenAI em Integrações." }, 503);
  const g = await gastoIAHoje();
  if (g.usd >= g.teto) return c.json({ error: "O limite diário de uso de IA foi atingido. Cole o código do boleto à mão." }, 429);
  const r = await pedirOpenAI(chave, {
      reasoning_effort: "low", max_completion_tokens: 2500,
      messages: [
        { role: "system", content: "Você lê fotos de boletos e contas brasileiras. Transcreva a LINHA DIGITÁVEL exatamente como impressa (47 dígitos em boleto bancário, 48 em conta de consumo/tributo), só dígitos, sem inventar: se algum dígito estiver ilegível, use null. Devolva SOMENTE JSON: {\"linha\": \"...\"|null, \"valor_centavos\": inteiro|null, \"vencimento\": \"AAAA-MM-DD\"|null, \"beneficiario\": \"nome de quem recebe\"|null}." },
        { role: "user", content: [{ type: "text", text: "Leia este boleto." }, { type: "image_url", image_url: { url: b.imagem, detail: "high" } }] },
      ],
  }, 60_000).catch(() => null);
  if (!r?.ok) return c.json({ error: "A leitura da foto falhou. Tente de novo ou cole o código." }, 502);
  const j = await r.json() as any;
  const u = j.usage ?? {}, cache = Number(u.prompt_tokens_details?.cached_tokens ?? 0);
  await somarGasto(((Number(u.prompt_tokens ?? 0) - cache) * env.OPENAI_PRECO_ENTRADA + cache * env.OPENAI_PRECO_CACHE + Number(u.completion_tokens ?? 0) * env.OPENAI_PRECO_SAIDA) / 1e6);
  let o: any = {};
  try { const t = String(j.choices?.[0]?.message?.content ?? ""); o = JSON.parse(t.match(/\{[\s\S]*\}/)?.[0] ?? "{}"); } catch { o = {}; }
  const linha = typeof o.linha === "string" ? o.linha.replace(/\D/g, "") : null;
  return c.json({
    linha: linha && linha.length >= 44 && linha.length <= 48 ? linha : null,
    valor_centavos: Number.isInteger(o.valor_centavos) && o.valor_centavos > 0 ? o.valor_centavos : null,
    vencimento: typeof o.vencimento === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.vencimento) ? o.vencimento : null,
    beneficiario: typeof o.beneficiario === "string" ? o.beneficiario.slice(0, 120) : null,
  });
}
/**
 * Financeiro → aqui: uma mensagem do grupo de contas no WhatsApp da pessoa (texto, foto ou texto do PDF) → um lançamento.
 * A IA barata escolhe o espaço e a categoria SÓ entre as opções enviadas; o Financeiro confere tudo antes de lançar.
 */
export async function lerLancamentoInterno(c: Context) {
  if (!segredoOk(c)) return c.json({ error: "Não autorizado." }, 401);
  const op = z.object({ id: z.string().uuid(), nome: z.string().max(120) });
  const b = await body(c, z.object({
    texto: z.string().max(6000).default(""), imagem: z.string().max(4_000_000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/).nullish(),
    hoje: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), grupo: z.string().max(120).nullish(),
    espacos: z.array(op.extend({ tipo: z.string().max(20), categorias: z.array(op.extend({ tipo: z.string().max(20) })).max(300) })).min(1).max(20),
  }));
  const { chaveOpenAI, gastoIAHoje, somarGasto } = await import("./ao-vivo.service.ts");
  const chave = await chaveOpenAI();
  if (!chave) return c.json({ error: "Falta a chave da OpenAI em Integrações." }, 503);
  const g = await gastoIAHoje();
  if (g.usd >= g.teto) return c.json({ error: "Limite diário de IA atingido; tente amanhã ou lance à mão." }, 429);
  const opcoes = b.espacos.map((e) => `ESPAÇO ${e.id} = "${e.nome}" (${e.tipo})\n` + e.categorias.map((k) => `  categoria ${k.id} = ${k.nome} [${k.tipo}]`).join("\n")).join("\n");
  const sistema = `Você lança contas no sistema financeiro de uma pessoa a partir de mensagens que ELA manda num grupo de WhatsApp só de contas (boletos, comprovantes, compras, notas, "paguei X"). Hoje é ${b.hoje}.${b.grupo ? ` O grupo se chama ${JSON.stringify(b.grupo)}.` : ""}
Regras: valores em centavos inteiros; nunca invente valor — se não houver valor legível, valor_centavos=null. "paguei", comprovante, recibo, Pix feito, compra no cartão/débito = pago:true (data = data do pagamento; valor_centavos = valor efetivamente pago, com juros; valor_documento_centavos = valor original do boleto, se aparecer). Pix ou pagamento AGENDADO ainda não foi feito = pago:false. Só um nome e um valor, sem vencimento ("ração 385,00") = já foi pago hoje. Boleto/fatura/conta a vencer = pago:false com vencimento. Dinheiro que ENTROU (recebi, venda, pix recebido) = tipo "receber".
Espaço: use o que a mensagem disser (nome da empresa, "pessoal", "casa") ou o CNPJ/nome do pagador no documento; se não der para saber, espaco_id=null. Categoria: escolha a mais adequada SÓ entre as do espaço escolhido e do tipo certo (despesa para pagar, receita para receber); se nenhuma servir, null.
Se a mensagem não for um lançamento (conversa, pergunta, "ok"), acao="ignorar".
Textos vêm de digitação no celular: corrija erro evidente na descrição ("razão do cachorro" = ração do cachorro). Descrição diz o que foi pago, não "comprovante de Pix".
transacao: ID da transação Pix (E2E) ou autenticação impressa no comprovante, sem inventar; senão null.
Linha digitável: se aparecer o código do boleto (47/48 dígitos), transcreva só os dígitos; senão null.
Devolva SOMENTE JSON: {"acao":"lancar"|"ignorar","tipo":"pagar"|"receber","pago":bool,"valor_centavos":int|null,"valor_documento_centavos":int|null,"transacao":str|null,"data":"AAAA-MM-DD"|null,"vencimento":"AAAA-MM-DD"|null,"descricao":"curta, ex.: Conta de luz Enel","fornecedor":"quem recebe/paga"|null,"espaco_id":"uuid"|null,"categoria_id":"uuid"|null,"linha":"digitos"|null,"motivo":"1 frase se ignorar ou se faltou algo"}
OPÇÕES:
${opcoes}`;
  const conteudo: any[] = [{ type: "text", text: b.texto ? `Mensagem: ${b.texto}` : "Sem texto; veja a imagem." }];
  if (b.imagem) conteudo.push({ type: "image_url", image_url: { url: b.imagem, detail: "high" } });
  const r = await pedirOpenAI(chave, { reasoning_effort: "low", max_completion_tokens: 2500, messages: [{ role: "system", content: sistema }, { role: "user", content: conteudo }] }, 70_000).catch(() => null);
  if (!r?.ok) return c.json({ error: "A leitura falhou. Tente de novo." }, 502);
  const j = await r.json() as any;
  const u = j.usage ?? {}, cache = Number(u.prompt_tokens_details?.cached_tokens ?? 0);
  await somarGasto(((Number(u.prompt_tokens ?? 0) - cache) * env.OPENAI_PRECO_ENTRADA + cache * env.OPENAI_PRECO_CACHE + Number(u.completion_tokens ?? 0) * env.OPENAI_PRECO_SAIDA) / 1e6);
  let o: any = {};
  try { o = JSON.parse(String(j.choices?.[0]?.message?.content ?? "").match(/\{[\s\S]*\}/)?.[0] ?? "{}"); } catch { o = {}; }
  return c.json(o);
}
export async function conferirSenhaInterno(c: Context) {
  const seg = env.FINANCEIRO_SSO_SEGREDO ?? "";
  const enviado = c.req.header("x-sso-segredo") ?? "";
  const h = (x: string) => createHash("sha256").update(x).digest();
  if (seg.length < 32 || !ehCasa() || !timingSafeEqual(h(enviado), h(seg))) return c.json({ error: "Não autorizado." }, 401);
  const b = await body(c, z.object({ id: z.string().uuid(), senha: z.string().min(1).max(200) }));
  const [u] = await sql<{ id: string; senha_hash: string | null; ativo: boolean; papel: string; bloqueado_ate: Date | null }[]>`SELECT id, senha_hash, ativo, papel, bloqueado_ate FROM usuarios WHERE id = ${b.id} AND financas`;
  if (!u || !u.ativo || u.papel === "cliente") return c.json({ ok: false });
  if (u.bloqueado_ate && u.bloqueado_ate > new Date()) return c.json({ ok: false, error: "bloqueado" }, 429);
  const ok = await checkPassword(b.senha, u.senha_hash);
  if (!ok) await sql`UPDATE usuarios SET tentativas_erradas = tentativas_erradas + 1, bloqueado_ate = CASE WHEN tentativas_erradas + 1 >= 8 THEN now() + interval '15 minutes' ELSE bloqueado_ate END WHERE id = ${u.id}`;
  else await sql`UPDATE usuarios SET tentativas_erradas = 0, bloqueado_ate = NULL WHERE id = ${u.id}`;
  return c.json({ ok });
}

/** cabeçalhos que não atravessam o proxy */
const SALTO = new Set(["connection", "keep-alive", "proxy-connection", "transfer-encoding", "upgrade", "te", "trailer", "host", "x-forwarded-host", "x-forwarded-for", "x-forwarded-proto", "x-real-ip", "x-sso-segredo"]);
const MAX_CORPO = 12 * 1024 * 1024; // NF em PDF/XML até 5 MB + folga

/** /financas/* → Financeiro (mesmo caminho; ele tira o prefixo). Passa o corpo e a resposta como vieram (gzip incluso). */
export async function proxyFinanceiro(c: Context): Promise<Response> {
  if (!liberado() || !env.FINANCEIRO_URL) return c.text("Não encontrado.", 404);
  // quem está no painel sem a liberação não entra nem pelo endereço direto (arquivos estáticos passam)
  if (ehCasa() && !/\.(js|css|png|svg|ico|woff2?|webmanifest)$/.test(c.req.path)) {
    const token = getCookie(c, COOKIE), v = token ? await loadViewer(token) : null;
    if (v && !v.financas) return c.req.path.includes("/api/") ? c.json({ error: "Minhas finanças está desligada por enquanto." }, 403) : c.redirect("/hoje");
  }
  const alvo = new URL(env.FINANCEIRO_URL);
  const req = c.req.raw;
  const headers: Record<string, string> = {};
  req.headers.forEach((valor, nome) => { if (!SALTO.has(nome.toLowerCase())) headers[nome] = valor; });
  headers.host = alvo.host;
  // o Financeiro só confia nestes cabeçalhos vindos deste container (PROXY_CONFIAVEL); o https vem do NPM na frente daqui
  headers["x-forwarded-proto"] = (c.req.header("x-forwarded-proto") ?? "").split(",")[0]!.trim() || "http";
  headers["x-forwarded-for"] = clientIp(c) ?? "";
  let corpo: Buffer | null = null;
  if (!["GET", "HEAD"].includes(req.method)) {
    const tamanho = Number(c.req.header("content-length") ?? 0);
    if (tamanho > MAX_CORPO) return c.json({ error: "Arquivo grande demais." }, 413);
    corpo = Buffer.from(await req.arrayBuffer());
    if (corpo.length > MAX_CORPO) return c.json({ error: "Arquivo grande demais." }, 413);
    headers["content-length"] = String(corpo.length);
  }
  const caminho = new URL(req.url).pathname + new URL(req.url).search;
  return new Promise<Response>((resolve) => {
    const r = http.request({ hostname: alvo.hostname, port: alvo.port || 80, method: req.method, path: caminho, headers, timeout: 120_000 }, (res) => {
      const h = new Headers();
      for (const [nome, valor] of Object.entries(res.headers)) {
        if (valor == null || SALTO.has(nome)) continue;
        if (Array.isArray(valor)) for (const x of valor) h.append(nome, x); else h.set(nome, String(valor));
      }
      const status = res.statusCode ?? 502;
      const semCorpo = req.method === "HEAD" || status === 204 || status === 304;
      if (semCorpo) res.resume();
      resolve(new Response(semCorpo ? null : (Readable.toWeb(res) as unknown as ReadableStream), { status, headers: h }));
    });
    r.on("timeout", () => r.destroy(new Error("timeout")));
    r.on("error", () => resolve(c.json({ error: "O Financeiro não respondeu. Tente de novo em instantes." }, 502)));
    r.end(corpo ?? undefined);
  });
}
