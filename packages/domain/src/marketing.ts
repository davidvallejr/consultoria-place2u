/**
 * Marketing: as regras que não dependem de banco.
 *  - gravação: o canal escolhe o formato (curto = Instagram/TikTok/Shorts, longo = YouTube) e o ritmo de cada pessoa
 *    decide quanto tempo a gravação ocupa na agenda dela;
 *  - projetos: uma tarefa só começa quando todas as tarefas de que ela depende estão feitas, e o projeto só fecha
 *    em 100% quando todas estão feitas;
 *  - rotinas do cargo: cada período (dia, semana, mês) é marcado uma vez.
 */

export type CanalGravacao = "instagram" | "tiktok" | "shorts" | "youtube";
export const CANAIS_GRAVACAO: { id: CanalGravacao; label: string; formato: "curto" | "longo"; dica: string }[] = [
  { id: "instagram", label: "Instagram", formato: "curto", dica: "Reels e stories: conta em minutos por vídeo" },
  { id: "tiktok", label: "TikTok", formato: "curto", dica: "Vídeo curto: conta em minutos por vídeo" },
  { id: "shorts", label: "YouTube Shorts", formato: "curto", dica: "Vídeo curto: conta em minutos por vídeo" },
  { id: "youtube", label: "YouTube", formato: "longo", dica: "Vídeo longo: leva mais tempo por vídeo" },
];
export const ehCanalGravacao = (c: unknown): c is CanalGravacao => CANAIS_GRAVACAO.some((x) => x.id === c);
export const formatoDo = (c: CanalGravacao) => CANAIS_GRAVACAO.find((x) => x.id === c)!.formato;
export const canalTxt = (c: string) => CANAIS_GRAVACAO.find((x) => x.id === c)?.label ?? c;

export interface Ritmo { grava_curto: boolean; curto_min: number; grava_longo: boolean; longo_min: number; preparo_min: number }
/** quem ainda não teve o ritmo definido pelo Marketing */
export const RITMO_PADRAO: Ritmo = { grava_curto: true, curto_min: 10, grava_longo: true, longo_min: 45, preparo_min: 10 };

/** quanto tempo a gravação ocupa: preparo + quantidade × ritmo, arredondado para cima de 5 em 5 min (mín. 15, máx. 8 h). null = a pessoa não grava esse formato */
export function duracaoGravacao(r: Ritmo, canal: CanalGravacao, quantidade: number): { minutos: number; ritmo: number } | null {
  const longo = formatoDo(canal) === "longo";
  if (longo ? !r.grava_longo : !r.grava_curto) return null;
  const ritmo = longo ? r.longo_min : r.curto_min;
  const bruto = r.preparo_min + Math.max(1, Math.floor(quantidade)) * ritmo;
  return { minutos: Math.min(480, Math.max(15, Math.ceil(bruto / 5) * 5)), ritmo };
}
export const minutosTxt = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}` : `${m / 60} h`);

/** o texto que o consultor aceita: fica gravado com data, hora, IP e aparelho */
export function termoGravacao(p: { nome: string; quando: string; canal: CanalGravacao; quantidade: number; duracao: number }) {
  return `Eu, ${p.nome}, aceito por livre escolha participar da gravação de ${p.quantidade} conteúdo${p.quantidade > 1 ? "s" : ""} para ${canalTxt(p.canal)} da Place2u em ${p.quando} (${minutosTxt(p.duracao)}), e autorizo o uso da minha imagem e da minha voz nesses conteúdos nos canais da Place2u.`;
}

// ── projetos e tarefas

export type StatusTarefa = "a_fazer" | "fazendo" | "revisao" | "feita";
export const STATUS_TAREFA: { id: StatusTarefa; label: string }[] = [
  { id: "a_fazer", label: "A fazer" }, { id: "fazendo", label: "Fazendo" }, { id: "revisao", label: "Em revisão" }, { id: "feita", label: "Feita" },
];
export const statusTxt = (s: string) => STATUS_TAREFA.find((x) => x.id === s)?.label ?? s;

export interface TarefaGrafo { id: string; status: string; depende: string[] }
/** as tarefas ainda não feitas de que esta depende (vazio = pode andar) */
export function esperando(t: TarefaGrafo, todas: Map<string, TarefaGrafo>): string[] {
  return t.depende.filter((d) => todas.get(d)?.status !== "feita");
}
/** ligar `de` → `para` (de depende de para) cria um ciclo? */
export function criaCiclo(arestas: { tarefa_id: string; depende_de: string }[], de: string, para: string): boolean {
  if (de === para) return true;
  const saida = new Map<string, string[]>();
  for (const a of arestas) saida.set(a.tarefa_id, [...(saida.get(a.tarefa_id) ?? []), a.depende_de]);
  // há caminho de `para` até `de`?
  const visto = new Set<string>(), pilha = [para];
  while (pilha.length) { const x = pilha.pop()!; if (x === de) return true; if (visto.has(x)) continue; visto.add(x); pilha.push(...(saida.get(x) ?? [])); }
  return false;
}
/** progresso do projeto: só chega a 100 quando todas as tarefas estão feitas */
export function progresso(tarefas: { status: string }[]): number {
  if (!tarefas.length) return 0;
  const feitas = tarefas.filter((t) => t.status === "feita").length;
  return feitas === tarefas.length ? 100 : Math.min(99, Math.floor((feitas / tarefas.length) * 100));
}
/** a ordem de execução (camadas): tarefas sem pendência primeiro, depois as que dependem delas */
export function camadas(tarefas: TarefaGrafo[]): string[][] {
  const ids = new Set(tarefas.map((t) => t.id)), nivel = new Map<string, number>();
  const de = (id: string, pilha = new Set<string>()): number => {
    if (nivel.has(id)) return nivel.get(id)!;
    if (pilha.has(id)) return 0;
    pilha.add(id);
    const t = tarefas.find((x) => x.id === id)!;
    const n = Math.max(0, ...t.depende.filter((d) => ids.has(d)).map((d) => de(d, pilha) + 1));
    nivel.set(id, n); return n;
  };
  const out: string[][] = [];
  for (const t of tarefas) { const n = de(t.id); (out[n] ??= []).push(t.id); }
  return out.filter(Boolean);
}

// ── rotinas do cargo

export type Frequencia = "diaria" | "semanal" | "mensal";
export const FREQUENCIAS: { id: Frequencia; label: string }[] = [{ id: "diaria", label: "Todo dia" }, { id: "semanal", label: "Toda semana" }, { id: "mensal", label: "Todo mês" }];
/** o período atual da rotina a partir do dia (YYYY-MM-DD): dia, segunda-feira da semana ou mês */
export function periodoDe(f: Frequencia, dia: string): string {
  if (f === "diaria") return dia;
  if (f === "mensal") return dia.slice(0, 7);
  const d = new Date(`${dia}T12:00:00Z`), dow = (d.getUTCDay() + 6) % 7; // segunda = 0
  return new Date(d.getTime() - dow * 86_400_000).toISOString().slice(0, 10);
}

// ── eventos, plano e projetos

export const TIPOS_EVENTO_MKT = [
  { id: "evento", label: "Evento" }, { id: "feira", label: "Feira" }, { id: "live", label: "Live" }, { id: "webinar", label: "Webinar" },
  { id: "visita", label: "Visita" }, { id: "interno", label: "Interno" }, { id: "lancamento", label: "Lançamento" }, { id: "data_comercial", label: "Data comercial" }, { id: "outro", label: "Outro" },
] as const;
export const TIPOS_PROJETO = [
  { id: "campanha", label: "Campanha" }, { id: "conteudo", label: "Conteúdo" }, { id: "evento", label: "Evento" },
  { id: "lancamento", label: "Lançamento" }, { id: "melhoria", label: "Melhoria" }, { id: "outro", label: "Outro" },
] as const;
export const SITUACOES_PLANO = [
  { id: "no_rumo", label: "No rumo" }, { id: "atencao", label: "Atenção" }, { id: "fora", label: "Fora do rumo" }, { id: "concluido", label: "Concluído" },
] as const;
export const periodoTxt = (p: string) => {
  const [a, m] = p.split("-");
  if (m?.startsWith("T")) return `${m.slice(1)}º trimestre de ${a}`;
  const meses = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  return `${meses[Number(m) - 1]} de ${a}`;
};

/** passo de um processo: vira uma tarefa quando o processo vira projeto */
export interface PassoProcesso { titulo: string; descricao?: string; responsavel_id?: string | null; dias?: number; depende?: number[] }
