/**
 * Porta única para a OpenAI. Em 11/12/2026 ela desligou o gpt-5-mini e toda leitura do sistema parou calada: por isso aqui a
 * recusa sempre vai para o log, e um modelo aposentado passa sozinho para o reserva.
 */
import { env } from "../env.ts";

export async function pedirOpenAI(chave: string, corpo: { reasoning_effort: "none" | "low"; max_completion_tokens: number; messages: unknown[] }, limiteMs: number): Promise<Response> {
  const chamar = (model: string) => fetch(`${env.OPENAI_BASE_URL}/chat/completions`, {
    method: "POST", headers: { authorization: `Bearer ${chave}`, "content-type": "application/json" }, signal: AbortSignal.timeout(limiteMs),
    body: JSON.stringify({ model, response_format: { type: "json_object" }, ...corpo }),
  });
  let r = await chamar(env.OPENAI_MODEL);
  if (r.status === 404 && env.OPENAI_MODEL_RESERVA) {
    console.error(`[openai] modelo ${env.OPENAI_MODEL} indisponível: ${await motivo(r)}. Usando ${env.OPENAI_MODEL_RESERVA}; troque OPENAI_MODEL.`);
    r = await chamar(env.OPENAI_MODEL_RESERVA);
  }
  if (!r.ok) console.error(`[openai] recusou (${r.status}): ${await motivo(r)}`);
  return r;
}
/** só a mensagem de erro da OpenAI: nunca a chave nem o que foi enviado */
const motivo = async (r: Response) => String(((await r.clone().json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message ?? "sem detalhe").replace(/sk-\S+/g, "[chave]").slice(0, 200);
