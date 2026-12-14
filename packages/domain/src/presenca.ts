/** Presença e tempo por página: normaliza a rota (tira ids e tokens) para somar a mesma tela. */
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
export function rotaNormal(caminho: string): string {
  const p = (caminho.split(/[?#]/)[0] || "/").slice(0, 200).replace(UUID, ":id");
  return p
    .replace(/^\/c\/[^/]+/, "/c/:token")
    .replace(/^\/(sala|assinar|verificar|pagar|p|checkout)\/[^/]+/, "/$1/:codigo")
    .replace(/\/\d{3,}(?=\/|$)/g, "/:n")
    .replace(/\/+$/, "") || "/";
}
/** nome legível da tela (para o painel ao vivo) */
export const ROTULO_ROTA: Record<string, string> = {
  "/hoje": "Início", "/agenda": "Agenda", "/agenda/pessoa/:id": "Agenda individual", "/gestao": "Central de entrega", "/c/:token": "Painel do cliente",
  "/meu": "Painel do cliente (logado)", "/sala/:codigo": "Sala de reunião", "/entrar": "Entrar", "/planos": "Planos", "/atendimento": "Atendimento",
  "/especialistas": "Parceiros", "/clientes": "Clientes", "/onboarding": "Onboarding do cliente", "/termos-de-uso": "Termos de uso", "/ao-vivo": "Ao vivo e acessos",
};
export const rotuloRota = (r: string) => ROTULO_ROTA[r] ?? r;
