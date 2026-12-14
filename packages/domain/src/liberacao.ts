/**
 * Liberação da agenda: o que precisa estar pronto antes do primeiro encontro (fluxograma do Sucesso do cliente).
 * Consultoria trava só por contrato e acesso; o resto é alerta. Assessoria segue a tabela inteira, por momento e bônus de cadastro.
 * Ninguém da equipe fica no caminho da consultoria: o cliente declara, o sistema confere o que dá para conferir (CNPJ, planilha) e a
 * agenda abre. Na assessoria a equipe opera a conta, então ainda confere acesso, fiscal e fotos.
 */
import { cnpjValido } from "./fechamento.ts";
export const ITENS = {
  contrato: { titulo: "Contrato assinado", ajuda: "Leva 1 minuto e é feito pelo celular.", quem: "cliente" },
  acesso: { titulo: "Acesso da equipe à conta", ajuda: "Convide a nossa equipe como colaboradora da conta. Nunca mande a senha por mensagem.", quem: "cliente" },
  grant: { titulo: "Conta granteada", ajuda: "Esta parte é com a nossa equipe.", quem: "equipe" },
  cnpj: { titulo: "Conta ativa no CNPJ", ajuda: "A conta do marketplace precisa estar no CNPJ da empresa.", quem: "cliente" },
  fiscal: { titulo: "Parte fiscal configurada", ajuda: "Certificado A1, inscrição estadual e regras fiscais em dia, para a nota sair.", quem: "cliente" },
  produtos: { titulo: "Produtos ativos ou lista do que vai cadastrar", ajuda: "De 3 a 5 produtos já bastam para começar.", quem: "cliente" },
  fotos: { titulo: "Fotos dos produtos", ajuda: "Envie pelo menos 3 fotos, ou cole o link da pasta.", quem: "cliente" },
  planilha: { titulo: "Planilha de cadastro completa", ajuda: "Copie as linhas da sua planilha, com o cabeçalho, e cole aqui: NCM, nome, descrição, preço, medidas, peso embalado e link de referência. O sistema confere na hora.", quem: "cliente" },
  prazo: { titulo: "Prazo do cadastro combinado", ajuda: "A nossa equipe combina a data com você.", quem: "equipe" },
} as const satisfies Record<string, { titulo: string; ajuda: string; quem: "cliente" | "equipe" }>;
export type Chave = keyof typeof ITENS;
export const CHAVES = Object.keys(ITENS) as [Chave, ...Chave[]];
/** itens que chegam por link */
export const COM_LINK: readonly Chave[] = ["fotos", "planilha"];

export const ESTADOS = { pendente: "Falta fazer", enviado: "Em conferência", aprovado: "Pronto", devolvido: "Precisa de ajuste" } as const;
export type Estado = keyof typeof ESTADOS;
export interface Marca { estado: Estado; em: string; por: string; nota?: string | null; link?: string | null; arquivos?: string[] }
/** consultoria: quem executa é o cliente, então a palavra dele vale. Assessoria: a equipe opera a conta e confere. */
export const declara = (tipo: string) => tipo !== "assessoria";
/** como dar acesso em cada canal, sem senha */
export const COMO_ACESSO: Record<string, string> = {
  ML: "Mercado Livre: Minha conta, Colaboradores, Convidar colaborador.", SHO: "Shopee: Central do Vendedor, Configurações, Subcontas.",
  AMZ: "Amazon: Configurações, Permissões de usuário, Adicionar usuário.", TTK: "TikTok Shop: Minha conta, Gerenciamento de usuários, Adicionar.",
};

const COLUNAS = { NCM: /ncm/, "nome do produto": /nome|titulo/, "descrição": /descri/, "preço": /preco/, medidas: /dimens|medida|altura|largura|compr/, peso: /peso/, "link de referência": /link|refer/ } as const;
const plano = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** confere a planilha de cadastro colada pelo cliente: colunas obrigatórias e cada linha preenchida */
export function conferirPlanilha(texto: string): { ok: boolean; produtos: number; erros: string[] } {
  const linhas = texto.split(/\r?\n/).filter((l) => l.trim()), sep = linhas[0]?.includes("\t") ? "\t" : linhas[0]?.includes(";") ? ";" : ",";
  // ponytail: separa no caractere. Quem copia da planilha vem com tabulação; CSV com vírgula dentro de aspas pede um leitor de verdade.
  const celulas = (l: string) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, "")), cab = celulas(linhas[0] ?? "").map(plano);
  const col = Object.entries(COLUNAS).map(([nome, re]) => ({ nome, i: cab.findIndex((c) => re.test(c)) })), sem = col.filter((c) => c.i < 0);
  if (sem.length) return { ok: false, produtos: 0, erros: [`Falta a coluna: ${sem.map((c) => c.nome).join(", ")}. Cole também a linha do cabeçalho.`] };
  const erros: string[] = [], dados = linhas.slice(1);
  if (!dados.length) erros.push("Nenhum produto na planilha.");
  dados.forEach((l, n) => {
    const c = celulas(l), v = (nome: keyof typeof COLUNAS) => c[col.find((x) => x.nome === nome)!.i] ?? "", ruins: string[] = [];
    if (v("NCM").replace(/\D/g, "").length !== 8) ruins.push("NCM com 8 números");
    if (v("nome do produto").length < 3) ruins.push("nome");
    if (!(Number(v("preço").replace(/[^\d,.]/g, "").replace(/\.(?=\d{3})/g, "").replace(",", ".")) > 0)) ruins.push("preço");
    for (const k of ["descrição", "medidas", "peso"] as const) if (!v(k)) ruins.push(k);
    if (!/^https?:\/\//i.test(v("link de referência"))) ruins.push("link de referência");
    if (ruins.length) erros.push(`Linha ${n + 2}: falta ${ruins.join(", ")}.`);
  });
  return { ok: !erros.length, produtos: dados.length, erros };
}
export type Marcas = Partial<Record<Chave, Marca>> & { bonus?: boolean; excecao?: { em: string; por: string; motivo: string } };
export interface ItemLiberacao { chave: Chave; titulo: string; ajuda: string; quem: "cliente" | "equipe"; bloqueia: boolean; estado: Estado; nota: string | null; link: string | null; arquivos: string[]; por: string | null; em: string | null }

/** quais itens valem para este cliente e quais seguram a agenda (true) ou só alertam (false) */
export function regra(o: { tipo: string; vende: boolean; bonus: boolean }): Partial<Record<Chave, boolean>> {
  if (o.tipo !== "assessoria") return { contrato: true, acesso: true, cnpj: false, fiscal: false, produtos: false };
  return { contrato: true, acesso: true, grant: true, cnpj: !o.vende, fiscal: !o.vende, ...(o.bonus ? { fotos: true, planilha: true } : o.vende ? {} : { prazo: true }) };
}

/** `momento` vem das respostas da entrada. Quem vende pouco, ou não respondeu, segue a regra mais cuidadosa. */
export function situacao(o: { tipo: string; momento?: string | null; bonus: boolean; assinado: boolean; marcas: Marcas; /** o que ele declarou na entrada */ fiscal?: { cnpj?: string; certificado_a1?: string } | null }) {
  const sistema = (nota: string): Marca => ({ estado: "aprovado", em: "", por: "Sistema", nota }), f = o.fiscal;
  o = { ...o, marcas: { ...(f && cnpjValido(f.cnpj) ? { cnpj: sistema("CNPJ conferido") } : {}), ...(f?.certificado_a1 === "tem" && declara(o.tipo) ? { fiscal: sistema("Declarado na entrada") } : {}), ...o.marcas } };
  const r = regra({ tipo: o.tipo, vende: o.momento === "vende", bonus: o.marcas.bonus ?? o.bonus });
  const itens: ItemLiberacao[] = CHAVES.filter((c) => c in r).map((chave) => {
    const m = o.marcas[chave], d = ITENS[chave];
    return { chave, ...d, bloqueia: r[chave]!, estado: chave === "contrato" && o.assinado ? "aprovado" : m?.estado ?? "pendente", nota: m?.nota ?? null, link: m?.link ?? null, arquivos: m?.arquivos ?? [], por: m?.por ?? null, em: m?.em ?? null };
  });
  const pronto = (i: ItemLiberacao) => i.estado === "aprovado", faltam = itens.filter((i) => i.bloqueia && !pronto(i)), excecao = o.marcas.excecao ?? null;
  return { itens, faltam: faltam.map((i) => i.titulo), alertas: itens.filter((i) => !i.bloqueia && !pronto(i)).map((i) => i.titulo), conferir: itens.filter((i) => i.estado === "enviado").length,
    bonus: o.marcas.bonus ?? o.bonus, excecao, aberta: !faltam.length || !!excecao, completa: itens.every(pronto) };
}
export type Liberacao = ReturnType<typeof situacao>;
