/**
 * Autentique (assinatura eletrônica) — cliente da API GraphQL v2, direto por fetch.
 * Documentação: docs.autentique.com.br/api. O arquivo vai em multipart (graphql-multipart-request-spec: operations, map, file).
 * `sandbox` cria o documento em modo de teste: não cobra e não tem valor jurídico.
 * As funções puras (corpo do pedido, leitura da situação, assinatura do webhook) ficam aqui para serem testadas sem rede.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export interface ConfigAutentique { token: string; sandbox: boolean; url?: string }
export interface Signatario { nome: string; email: string; papel?: "SIGN" | "SIGN_AS_A_WITNESS" | "APPROVE" }
export interface Arquivo { nome: string; tipo: string; conteudo: Buffer | string }
export interface AssinaturaLida { public_id: string; nome: string | null; email: string | null; papel: string | null; link: string | null; assinou_em: string | null; recusou_em: string | null; motivo: string | null }
export interface DocumentoLido { id: string; nome: string; assinaturas: AssinaturaLida[]; pdf_assinado: string | null; pdf_original: string | null }
export type Situacao = "pendente" | "assinado" | "recusado";

export const URL_PADRAO = "https://api.autentique.com.br/v2/graphql";
const CAMPOS = `id name files { original signed } signatures { public_id name email action { name } link { short_link } signed { created_at } rejected { created_at reason } }`;
// Só os tipos que a documentação mostra viram variável ($document, $signers, $file). O modo de teste e o id vão escritos na
// própria consulta, para não depender de adivinhar o nome do tipo no esquema da Autentique.
const criar = (sandbox: boolean) => `mutation CreateDocumentMutation($document: DocumentInput!, $signers: [SignerInput!]!, $file: Upload!) { createDocument(document: $document, signers: $signers, file: $file${sandbox ? ", sandbox: true" : ""}) { ${CAMPOS} } }`;
const consultar = (id: string) => { if (!/^[0-9a-f-]{8,64}$/i.test(id)) throw new Error("Identificador de documento inválido."); return `query { document(id: "${id}") { ${CAMPOS} } }`; };
const TESTAR = `query { documents(limit: 1, page: 1) { total } }`;

/** as duas partes de texto do multipart (a terceira é o arquivo) */
export function corpoCriacao(nome: string, signatarios: Signatario[], opts: { sandbox: boolean; mensagem?: string | null }) {
  if (!signatarios.length) throw new Error("O documento precisa de pelo menos um signatário.");
  const vistos = new Set<string>();
  const signers = signatarios.map((s) => {
    const email = s.email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error(`E-mail inválido para ${s.nome || "signatário"}.`);
    if (vistos.has(email)) throw new Error(`O e-mail ${email} aparece em dois signatários: cada pessoa assina com um e-mail próprio.`);
    vistos.add(email);
    return { email, action: s.papel ?? "SIGN" };
  });
  return {
    operations: JSON.stringify({ query: criar(opts.sandbox), variables: { document: { name: nome.slice(0, 200), ...(opts.mensagem ? { message: opts.mensagem.slice(0, 500) } : {}), refusable: true, sortable: false }, signers, file: null } }),
    map: JSON.stringify({ file: ["variables.file"] }),
  };
}

/** o documento da Autentique no formato que o sistema usa */
export function lerDocumento(d: any): DocumentoLido {
  if (!d?.id) throw new Error("A Autentique não devolveu o documento.");
  return {
    id: String(d.id), nome: String(d.name ?? ""), pdf_assinado: d.files?.signed ?? null, pdf_original: d.files?.original ?? null,
    assinaturas: (d.signatures ?? []).map((s: any) => ({ public_id: String(s.public_id ?? ""), nome: s.name ?? null, email: s.email ?? null, papel: s.action?.name ?? null, link: s.link?.short_link ?? null,
      assinou_em: s.signed?.created_at ?? null, recusou_em: s.rejected?.created_at ?? null, motivo: s.rejected?.reason ?? null })),
  };
}

/**
 * Recusado se alguém recusou; assinado quando todos que têm o que fazer assinaram.
 * A Autentique inclui o dono da conta como uma "assinatura" sem papel (só acompanha): quem não tem papel não conta.
 */
export function situacao(d: DocumentoLido): Situacao {
  const quem = d.assinaturas.filter((s) => s.papel);
  if (quem.some((s) => s.recusou_em)) return "recusado";
  return quem.length > 0 && quem.every((s) => s.assinou_em) ? "assinado" : "pendente";
}

/** confere o cabeçalho X-Autentique-Signature: HMAC-SHA256 do corpo bruto, em hex */
export function webhookValido(corpoBruto: string, cabecalho: string | null | undefined, segredo: string): boolean {
  if (!cabecalho || !segredo) return false;
  const esperado = createHmac("sha256", segredo).update(corpoBruto).digest("hex"), recebido = cabecalho.trim().replace(/^sha256=/i, "");
  return recebido.length === esperado.length && timingSafeEqual(Buffer.from(recebido), Buffer.from(esperado));
}

/** os ids de documento que um aviso pode trazer (a documentação mostra dois formatos); o conteúdo do aviso nunca é usado como verdade */
export function idsDoWebhook(corpo: any): string[] {
  const d = corpo?.event?.data ?? corpo?.data ?? {};
  const candidatos = [d.id, d.object?.id, d.document?.id, d.object?.document?.id, d.document, d.object?.document];
  return [...new Set(candidatos.filter((x): x is string => typeof x === "string" && /^[0-9a-f]{8,64}$/i.test(x.replace(/-/g, ""))))];
}

async function chamar(cfg: ConfigAutentique, corpo: BodyInit, cabecalhos: Record<string, string> = {}) {
  const r = await fetch(cfg.url || URL_PADRAO, { method: "POST", headers: { authorization: `Bearer ${cfg.token}`, ...cabecalhos }, body: corpo, signal: AbortSignal.timeout(30_000) });
  const j: any = await r.json().catch(() => null);
  if (r.status === 401 || r.status === 403) throw new Error("A Autentique recusou a chave da API. Confira em Configurações › Integrações.");
  if (r.status === 429) throw new Error("A Autentique limitou as requisições por minuto. Tente de novo em instantes.");
  if (j?.errors?.length) throw new Error(`Autentique: ${String(j.errors[0]?.message ?? "erro").slice(0, 300)}`);
  if (!r.ok || !j?.data) throw new Error(`Autentique respondeu ${r.status}.`);
  return j.data;
}
const json = (cfg: ConfigAutentique, query: string, variables?: unknown) => chamar(cfg, JSON.stringify({ query, variables }), { "content-type": "application/json" });

export async function criarDocumento(cfg: ConfigAutentique, nome: string, arquivo: Arquivo, signatarios: Signatario[], mensagem?: string | null): Promise<DocumentoLido> {
  const partes = corpoCriacao(nome, signatarios, { sandbox: cfg.sandbox, mensagem });
  const form = new FormData();
  form.set("operations", partes.operations); form.set("map", partes.map);
  form.set("file", new Blob([typeof arquivo.conteudo === "string" ? arquivo.conteudo : new Uint8Array(arquivo.conteudo)], { type: arquivo.tipo }), arquivo.nome);
  return lerDocumento((await chamar(cfg, form)).createDocument);
}
export const consultarDocumento = async (cfg: ConfigAutentique, id: string) => lerDocumento((await json(cfg, consultar(id))).document);
export const testarChave = async (cfg: ConfigAutentique) => Number((await json(cfg, TESTAR)).documents?.total ?? 0);
