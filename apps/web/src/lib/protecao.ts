/**
 * Proteção contra tela branca.
 * 1) Quando o sistema é atualizado, quem estava com a aba aberta ainda pede os pedaços antigos do site.
 *    Se um pedaço não carrega, recarregamos a página UMA vez (a página nova aponta para os pedaços novos).
 * 2) Todo erro de tela é avisado ao servidor (tabela erros_front) para o raio-x.
 */
import { lazy, type ComponentType } from "react";

const CHAVE = "p2u-recarregou-em";
const VERSAO = (document.querySelector('script[type="module"][src*="/assets/index-"]') as HTMLScriptElement | null)?.src.split("/").pop() ?? "dev";

/** Erro de "não consegui baixar um pedaço do site" (cada navegador escreve de um jeito). */
export function ehFalhaDeCarga(e: unknown): boolean {
  const m = String((e as Error)?.message ?? e);
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported|ChunkLoadError|Loading chunk|Unable to preload CSS|is not a valid JavaScript MIME type|Unexpected token '<'/i.test(m);
}

/** Recarrega a página no máximo 1 vez a cada 30 s (evita laço infinito se o servidor estiver fora). */
export function recarregarUmaVez(): boolean {
  try {
    const ultima = Number(sessionStorage.getItem(CHAVE) || 0);
    if (Date.now() - ultima < 30_000) return false;
    sessionStorage.setItem(CHAVE, String(Date.now()));
  } catch { /* modo privado: recarrega mesmo assim */ }
  window.location.reload();
  return true;
}

export function avisarErro(tipo: "render" | "chunk" | "js" | "promessa", e: unknown, detalhe?: string) {
  try {
    const err = e as Error;
    const corpo = JSON.stringify({ tipo, rota: location.pathname, mensagem: String(err?.message ?? e).slice(0, 500), detalhe: (detalhe ?? err?.stack ?? "").slice(0, 2000), versao: VERSAO });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/public/erro-front", new Blob([corpo], { type: "application/json" }));
    else void fetch("/api/public/erro-front", { method: "POST", headers: { "Content-Type": "application/json" }, body: corpo, keepalive: true });
  } catch { /* nunca quebrar por causa do aviso */ }
}

/** Igual ao React.lazy, mas tenta de novo e, se o pedaço sumiu (versão nova no ar), recarrega a página. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazySeguro<T extends ComponentType<any>>(carregar: () => Promise<{ default: T }>) {
  return lazy(async () => {
    const tentar = async () => {
      const m = await carregar();
      if (!m || !m.default) throw new Error("Failed to fetch dynamically imported module (pedaço vazio)");
      return m;
    };
    try { return await tentar(); } catch {
      await new Promise((r) => setTimeout(r, 800));
      try { return await tentar(); } catch (e2) {
        avisarErro("chunk", e2);
        if (ehFalhaDeCarga(e2) && recarregarUmaVez()) return new Promise<{ default: T }>(() => {}); // segura o spinner até recarregar
        throw e2;
      }
    }
  });
}

/** Liga os avisos globais (uma vez, no main). */
export function ligarProtecao() {
  // (o "vite:preloadError" não é interceptado de propósito: o erro segue para o lazySeguro, que tenta de novo e recarrega)
  window.addEventListener("error", (ev) => { if (ev.error || ev.message) avisarErro("js", ev.error ?? ev.message); });
  window.addEventListener("unhandledrejection", (ev) => { const r = ev.reason; if (r?.name === "ApiError" || r?.status) return; avisarErro("promessa", r); });
}
