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
  { id: "consultor_consultoria", label: "Consultor de consultoria" }, { id: "especialista", label: "Especialista" }, { id: "cliente", label: "Cliente" },
] as const;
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
