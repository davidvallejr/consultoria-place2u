/**
 * Jornada do cliente (área de membros personalizada): o consultor monta o caminho de cada cliente por etapa (fase do
 * contrato) com as tarefas do plano e as aulas que fixa da biblioteca. O "mínimo necessário" são os itens obrigatórios;
 * cumpri-los (tarefa concluída / aula concluída — ambas exigem 85% do vídeo) + o fim do contrato liberam o certificado.
 */
import { FASES, type Fase } from "./treinos.ts";

/** etapas da jornada, na ordem (renovação e reativação ficam fora: não são etapas de entrega) */
export const ETAPAS = FASES.filter((f) => ["kickoff", "implantacao", "mes1", "mes2", "continuo"].includes(f.id));
export const ordemEtapa = (f: string) => { const i = ETAPAS.findIndex((e) => e.id === f); return i < 0 ? ETAPAS.length : i; };
export type EstadoEtapa = "passada" | "atual" | "futura";
export const estadoEtapa = (etapa: string, atual: string): EstadoEtapa => (ordemEtapa(etapa) < ordemEtapa(atual) ? "passada" : ordemEtapa(etapa) === ordemEtapa(atual) ? "atual" : "futura");
/** etapa de um item: a fase do treino de origem; sem fase (ou fase fora da jornada), a fase em que entrou */
export const etapaDoItem = (faseTreino: string | null | undefined, faseQuandoEntrou: Fase): Fase => (faseTreino && ordemEtapa(faseTreino) < ETAPAS.length ? (faseTreino as Fase) : ordemEtapa(faseQuandoEntrou) < ETAPAS.length ? faseQuandoEntrou : "continuo");

export interface ItemResumo { obrigatorio: boolean; cumprido: boolean; fase: string; titulo?: string }
export function resumoJornada(itens: ItemResumo[]) {
  const obr = itens.filter((i) => i.obrigatorio), ok = obr.filter((i) => i.cumprido);
  const proximo = [...obr].filter((i) => !i.cumprido).sort((a, b) => ordemEtapa(a.fase) - ordemEtapa(b.fase))[0] ?? null;
  return { obrigatorios: obr.length, cumpridos: ok.length, faltam: obr.length - ok.length, pct: obr.length ? Math.round((100 * ok.length) / obr.length) : 0, proximo: proximo?.titulo ?? null };
}

/** Certificado: mínimo necessário 100% (e pelo menos um item) e a consultoria no fim (encerrada ou data final alcançada). */
export function aptoCertificado(o: { resumo: { obrigatorios: number; faltam: number }; fim: string; status: string; hoje: string }): { apto: boolean; motivo: string | null } {
  if (!o.resumo.obrigatorios) return { apto: false, motivo: "A jornada ainda não tem itens obrigatórios." };
  if (o.resumo.faltam) return { apto: false, motivo: `Faltam ${o.resumo.faltam} item(ns) do mínimo necessário.` };
  if (o.status !== "encerrado" && String(o.fim).slice(0, 10) > o.hoje) return { apto: false, motivo: `A consultoria vai até ${String(o.fim).slice(8, 10)}/${String(o.fim).slice(5, 7)}/${String(o.fim).slice(0, 4)}.` };
  return { apto: true, motivo: null };
}

export interface ModeloCertificado { titulo: string; texto: string; assinante: string; cargo: string; fundo_url: string | null; assinatura_url: string | null; cor: string }
export const MODELO_CERTIFICADO: ModeloCertificado = {
  titulo: "Certificado de Conclusão",
  texto: "Certificamos que {CLIENTE}, da empresa {EMPRESA}, concluiu a {CONSULTORIA} da Place2u de {INICIO} a {FIM}, acompanhada por {CONSULTOR}, cumprindo {ITENS} etapas do plano de entrega e {HORAS} de conteúdo assistido.",
  assinante: "David do Valle", cargo: "Place2u", fundo_url: null, assinatura_url: null, cor: "#ff6f21",
};
export const VARIAVEIS_CERTIFICADO = ["CLIENTE", "EMPRESA", "CONSULTORIA", "INICIO", "FIM", "CONSULTOR", "ITENS", "HORAS", "CODIGO", "CURSO", "AULAS"] as const;
/** troca {VARIAVEL} pelo valor (as que não existem ficam como estão, para o editor perceber o erro) */
export const textoCertificado = (modelo: string, vars: Partial<Record<(typeof VARIAVEIS_CERTIFICADO)[number], string | number>>) =>
  modelo.replace(/\{([A-Z_]+)\}/g, (m, k: string) => (vars[k as keyof typeof vars] != null ? String(vars[k as keyof typeof vars]) : m));
export const horasTxt = (segundos: number) => { const h = Math.floor(segundos / 3600), m = Math.round((segundos % 3600) / 60); return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`; };

/** Relatório do que o cliente consumiu: cada item da jornada num de quatro estados (para o consultor cobrar com dado, não com impressão). */
export const STATUS_CONSUMO = { nao_abriu: "Não abriu", abriu: "Abriu, não assistiu", assistindo: "Começou e parou", concluido: "Concluído" } as const;
export type StatusConsumo = keyof typeof STATUS_CONSUMO;
export function statusConsumo(o: { aberto: boolean; pct: number | null; n_videos: number; concluido: boolean }): StatusConsumo {
  if (o.concluido) return "concluido";
  if (o.pct && o.pct > 0) return "assistindo";
  return o.aberto ? "abriu" : "nao_abriu";
}

/**
 * Cursos por etapa: a primeira etapa abre com o painel. As seguintes abrem quando o cliente entrega as tarefas e aulas
 * obrigatórias das etapas anteriores (entregou tudo da etapa anterior: abre antes da data). Etapa anterior sem nada obrigatório
 * não segura nem adianta: a etapa abre pela data do contrato.
 */
export interface EtapaParaLiberar { id: string; itens: { obrigatorio: boolean; cumprido: boolean }[] }
export function etapasLiberadas(etapas: EtapaParaLiberar[], faseAtual: string): { liberadas: string[]; proxima: { id: string; label: string; faltam: number } | null } {
  const ordem = ETAPAS.map((e) => e.id as string), de = new Map(etapas.map((e) => [e.id, e.itens]));
  const liberadas: string[] = [ordem[0]!];
  let pendentes = 0;
  for (let i = 1; i < ordem.length; i++) {
    let obrigatorios = 0;
    for (const it of de.get(ordem[i - 1]!) ?? []) if (it.obrigatorio) { obrigatorios++; if (!it.cumprido) pendentes++; }
    const label = ETAPAS[i]!.curto;
    if (pendentes) return { liberadas, proxima: { id: ordem[i]!, label, faltam: pendentes } };
    if (!obrigatorios && ordemEtapa(ordem[i]!) > ordemEtapa(faseAtual)) return { liberadas, proxima: { id: ordem[i]!, label, faltam: 0 } };
    liberadas.push(ordem[i]!);
  }
  return { liberadas, proxima: null };
}
