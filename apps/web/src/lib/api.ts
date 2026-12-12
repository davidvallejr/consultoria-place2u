/** Cliente HTTP único. Erros chegam sempre como ApiError com a mensagem em português vinda do servidor. */
export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  const res = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: { "x-requested-with": "place2u", ...(body && !isForm ? { "content-type": "application/json" } : {}) },
    body: body == null ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
  });
  const text = await res.text();
  const data = text ? (() => { try { return JSON.parse(text); } catch { return { error: text }; } })() : {};
  if (!res.ok) {
    // 401 do painel → login da equipe. Rotas públicas (área do hóspede/cliente, cardápio, links) tratam o 401 na própria tela.
    if (res.status === 401 && !url.startsWith("/api/auth/login") && !url.startsWith("/api/public/") && !url.startsWith("/api/aluno") && !location.pathname.startsWith("/entrar")) {
      location.href = `/entrar?volta=${encodeURIComponent(location.pathname + location.search)}`;
    }
    if (res.status === 402 && data?.code === "assinatura_pendente" && !location.pathname.startsWith("/assinatura")) location.href = "/assinatura";
    throw new ApiError(res.status, data?.error || "Não foi possível concluir. Tente novamente.");
  }
  return data as T;
}

export const api = {
  get: <T>(url: string) => request<T>("GET", url),
  post: <T>(url: string, body?: unknown) => request<T>("POST", url, body ?? {}),
  patch: <T>(url: string, body: unknown) => request<T>("PATCH", url, body),
  put: <T>(url: string, body: unknown) => request<T>("PUT", url, body),
  del: <T>(url: string) => request<T>("DELETE", url, {}),
};

export function qs(params: Record<string, string | number | boolean | null | undefined>) {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") s.set(k, String(v));
  const out = s.toString();
  return out ? `?${out}` : "";
}
