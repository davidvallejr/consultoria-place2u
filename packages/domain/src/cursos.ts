/** Aulas e cursos: quem vê o curso e o progresso do aluno (cliente). */
export interface CursoRegra { publicado: boolean; incluso_no_contrato: boolean }
/** Publicado e (liberado avulso para o cliente, ou incluso e o cliente tem contrato ativo). */
export const podeVerCurso = (c: CursoRegra, cl: { contrato_ativo: boolean; avulso: boolean }) => c.publicado && (cl.avulso || (c.incluso_no_contrato && cl.contrato_ativo));

/** Progresso na ordem das aulas: feitas, total, % e a próxima aula ainda não concluída. */
export function progressoCurso(aulas: string[], concluidas: Iterable<string>) {
  const ok = new Set(concluidas);
  const feitas = aulas.filter((a) => ok.has(a)).length;
  return { feitas, total: aulas.length, pct: aulas.length ? Math.round((100 * feitas) / aulas.length) : 0, proxima: aulas.find((a) => !ok.has(a)) ?? null };
}

/** Para quem é o conteúdo (grupos de seleção da biblioteca). */
export const PUBLICOS = [
  { id: "atendimento", label: "Atendimento" }, { id: "sucesso", label: "Sucesso do cliente" }, { id: "consultor", label: "Consultor" },
  { id: "consultor_consultoria", label: "Consultor de consultoria" }, { id: "especialista", label: "Especialista" },
  { id: "financeiro", label: "Financeiro" }, { id: "comercial", label: "Comercial" }, { id: "marketing", label: "Marketing" }, { id: "cliente", label: "Cliente" },
] as const;
/** setores da equipe (os públicos menos "cliente"): cada pessoa vê o conteúdo dos setores dela e constrói o dos setores que coordena */
export const SETORES = PUBLICOS.filter((p) => p.id !== "cliente");

/**
 * Acesso ao conteúdo pela lista "para quem" (publicos). Vazio = todo o time. O admin (e a gestão) vê tudo.
 * Ex.: conteúdo financeiro = ["financeiro"] → só o setor financeiro; ["financeiro","cliente"] + produto → também o cliente daquele produto.
 */
export interface Pessoa { gestao: boolean; setores: string[]; coordena: string[] }
const daEquipe = (publicos: string[] | null | undefined) => (publicos ?? []).filter((x) => x !== "cliente");
/** só os setores da equipe restringem ("cliente" sozinho = conteúdo de cliente, que todo o time vê para poder entregar) */
export const equipeVe = (publicos: string[] | null | undefined, p: Pessoa) => {
  const eq = daEquipe(publicos);
  return p.gestao || !eq.length || eq.some((x) => p.setores.includes(x) || p.coordena.includes(x));
};
/** edita o texto, o vídeo e a ordem: toda a operação que vê o conteúdo. Cada mudança fica no histórico e dá para voltar atrás */
export const equipeEditaTexto = equipeVe;
/** cuida do conteúdo (apagar, publicar, quem vê, aula-chave): gestão; ou quem coordena um dos setores do conteúdo; conteúdo de todo o time, só a gestão (ou quem criou) */
export const equipeEdita = (publicos: string[] | null | undefined, p: Pessoa, criouEu = false) =>
  p.gestao || criouEu || daEquipe(publicos).some((x) => p.coordena.includes(x));
/** o cliente só recebe curso que é para cliente (vazio ou com "cliente") e, se o curso pede produto, só quem tem o produto */
export const clienteVeConteudo = (c: { publicos?: string[] | null; produtos?: string[] | null }, produtosDoCliente: string[] | null | undefined) =>
  (!c.publicos?.length || c.publicos.includes("cliente")) && (!c.produtos?.length || c.produtos.some((x) => (produtosDoCliente ?? []).includes(x)));
export type Publico = (typeof PUBLICOS)[number]["id"];
export const TIPOS_CONTEUDO = [
  { id: "aula", label: "Aula" }, { id: "processo", label: "Processo (passo a passo)" }, { id: "duvida", label: "Dúvida frequente" },
  { id: "erro", label: "Erro comum" }, { id: "ferramenta", label: "Ferramenta" }, { id: "script", label: "Script de atendimento" },
] as const;
export type TipoConteudo = (typeof TIPOS_CONTEUDO)[number]["id"];

/** Filtro da biblioteca: cada grupo vazio = não filtra; canais do conteúdo vazios = serve a todos os canais. */
export interface FiltroConteudo { publicos?: string[]; canais?: string[]; tipo?: string | null; erro?: string | null; busca?: string }
export function conteudoServe(t: { titulo: string; descricao?: string | null; publicos?: string[] | null; canais?: string[] | null; tipo?: string | null; erros?: string[] | null; frente?: string | null }, f: FiltroConteudo) {
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (f.publicos?.length && !f.publicos.some((p) => (t.publicos ?? []).includes(p))) return false;
  if (f.canais?.length && (t.canais ?? []).length && !f.canais.some((c) => (t.canais ?? []).includes(c))) return false;
  if (f.tipo && t.tipo !== f.tipo) return false;
  if (f.erro && !(t.erros ?? []).includes(f.erro)) return false;
  if (f.busca?.trim() && !norm(`${t.titulo} ${t.descricao ?? ""} ${t.frente ?? ""} ${(t.erros ?? []).join(" ")}`).includes(norm(f.busca.trim()))) return false;
  return true;
}

/** Sem IA: transcrição → passos (uma frase de ação por passo, até 12) e checklist curto. */
export function passosDaTranscricao(texto: string): { passos: string[]; checklist: string[] } {
  const frases = texto.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 25);
  const acao = /\b(clique|clica|acesse|acessa|abra|abre|v[áa]|entre|selecione|escolha|preencha|digite|coloque|marque|configure|ative|desative|crie|cadastre|envie|confira|verifique|ajuste|salve|publique|responda|copie|cole)\b/i;
  const escolhidas = (frases.filter((f) => acao.test(f)).length >= 3 ? frases.filter((f) => acao.test(f)) : frases).slice(0, 12);
  return { passos: escolhidas, checklist: escolhidas.slice(0, 8).map((f) => (f.length > 120 ? `${f.slice(0, 117)}…` : f)) };
}

/** quanto do contrato já passou e quantos dias faltam (negativo = venceu) */
export function prazoContrato(inicio: string, fim: string, hoje: string): { faltam: number; pct: number } {
  const n = (a: string, b: string) => Math.round((Date.parse(`${b.slice(0, 10)}T12:00:00Z`) - Date.parse(`${a.slice(0, 10)}T12:00:00Z`)) / 86_400_000);
  const total = Math.max(1, n(inicio, fim));
  return { faltam: n(hoje, fim), pct: Math.max(0, Math.min(100, Math.round((100 * n(inicio, hoje)) / total))) };
}
