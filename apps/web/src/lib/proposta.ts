/**
 * Proposta comercial no navegador: o rascunho (história + valores) e os produtos configurados que o closer reaproveita
 * na tela da reunião. Fica no localStorage (por pessoa/navegador); as regras moram em packages/domain/src/proposta.ts.
 */
import { proposta as P } from "@place2u/domain";

const RASCUNHO = "p2u_proposta_rascunho_v1";
const PRODUTOS = "p2u_proposta_produtos_v1";

export const hojeISO = () => new Date().toLocaleDateString("sv-SE");
export const emDias = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("sv-SE"); };

export function lerRascunho(): P.DadosProposta {
  try { const s = localStorage.getItem(RASCUNHO); if (s) return JSON.parse(s) as P.DadosProposta; } catch { /* sem storage */ }
  return { ...P.exemploCarla(), data: hojeISO(), validade: emDias(3) };
}
export function salvarRascunho(d: P.DadosProposta) { try { localStorage.setItem(RASCUNHO, JSON.stringify(d)); } catch { /* sem storage */ } }

/** os salvos pela pessoa primeiro; depois os iniciais que ela ainda não sobrescreveu */
export function lerProdutos(): P.ProdutoConfig[] {
  let meus: P.ProdutoConfig[] = [];
  try { meus = JSON.parse(localStorage.getItem(PRODUTOS) || "[]"); } catch { /* sem storage */ }
  return [...meus, ...P.PRODUTOS_INICIAIS.filter((p) => !meus.some((m) => m.id === p.id))];
}
export function salvarProduto(p: P.ProdutoConfig) {
  try {
    const meus: P.ProdutoConfig[] = JSON.parse(localStorage.getItem(PRODUTOS) || "[]");
    localStorage.setItem(PRODUTOS, JSON.stringify([p, ...meus.filter((m) => m.id !== p.id)]));
  } catch { /* sem storage */ }
}
export function apagarProduto(id: string) {
  try { const meus: P.ProdutoConfig[] = JSON.parse(localStorage.getItem(PRODUTOS) || "[]"); localStorage.setItem(PRODUTOS, JSON.stringify(meus.filter((m) => m.id !== id))); } catch { /* sem storage */ }
}

/** abre o HTML numa aba nova (para compartilhar a tela quando a sala não é a nativa) */
export function abrirHTML(html: string) { window.open(URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" })), "_blank", "noopener"); }
