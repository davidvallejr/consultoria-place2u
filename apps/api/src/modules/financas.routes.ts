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
 * - Só na Place2u (as consultorias white label não usam o Financeiro da casa) e nunca para login de cliente.
 */
import http from "node:http";
import { Readable } from "node:stream";
import { Hono, type Context } from "hono";
import { env } from "../env.ts";
import { ehCasa } from "../db.ts";
import { AppError } from "../lib/http.ts";
import { clientIp } from "../lib/auth.ts";

export const financasLigado = () => !!env.FINANCEIRO_URL && (env.FINANCEIRO_SSO_SEGREDO ?? "").length >= 32;

export const financasRoutes = new Hono();

financasRoutes.get("/status", (c) => {
  const v = c.get("viewer");
  return c.json({ ligado: financasLigado() && ehCasa(), pode: v.papel !== "cliente" && !v.verComo });
});

financasRoutes.post("/entrar", async (c) => {
  const v = c.get("viewer");
  if (!ehCasa()) throw new AppError(404, "Minhas finanças não está disponível nesta consultoria.");
  if (v.papel === "cliente") throw new AppError(403, "Minhas finanças é para a equipe.");
  if (v.verComo) throw new AppError(403, "As finanças são pessoais: não abrem no modo \"ver como\".");
  if (!financasLigado()) throw new AppError(503, "Minhas finanças ainda não foi ligado no servidor.");
  let r: Response;
  try {
    r = await fetch(new URL("/api/v1/sso/place-prime/emitir", env.FINANCEIRO_URL), {
      method: "POST",
      headers: { "content-type": "application/json", "x-sso-segredo": env.FINANCEIRO_SSO_SEGREDO! },
      body: JSON.stringify({ id: v.userId, nome: v.nome, email: v.email, papel: v.papel }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new AppError(503, "O Financeiro não respondeu. Tente de novo em instantes.");
  }
  const j = (await r.json().catch(() => null)) as { entrar?: string; codigo?: string; error?: string } | null;
  if (r.status === 409) return c.json({ conta_existente: true, login: "/financas/login" });
  if (!r.ok || !j?.entrar) throw new AppError(503, j?.error ?? "O Financeiro não liberou a entrada agora.");
  return c.json({ url: j.entrar });
});

/** cabeçalhos que não atravessam o proxy */
const SALTO = new Set(["connection", "keep-alive", "proxy-connection", "transfer-encoding", "upgrade", "te", "trailer", "host", "x-forwarded-host", "x-forwarded-for", "x-forwarded-proto", "x-real-ip", "x-sso-segredo"]);
const MAX_CORPO = 12 * 1024 * 1024; // NF em PDF/XML até 5 MB + folga

/** /financas/* → Financeiro (mesmo caminho; ele tira o prefixo). Passa o corpo e a resposta como vieram (gzip incluso). */
export async function proxyFinanceiro(c: Context): Promise<Response> {
  if (!ehCasa() || !env.FINANCEIRO_URL) return c.text("Não encontrado.", 404);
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
