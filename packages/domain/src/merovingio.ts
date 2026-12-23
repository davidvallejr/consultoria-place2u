/**
 * O Merovíngio da consultoria — "Causalidade. Não há como escapar dela."
 * Evolução do Merovíngio do Place Sprints (src/lib/merovingio.js) para a vida de um contrato de consultoria/assessoria:
 * olha o estado observado de cada cliente (reuniões, faltas, cota, lição de casa, tarefas da equipe, diagnósticos por canal,
 * plano aprovado, vencimento), classifica num ARQUÉTIPO (primeiro que casa vence), monta a CADEIA causal rotulando cada elo
 * (fato · hipótese · projeção), CRITICA a própria leitura (evidência, sinais mistos, vieses de medição, falsificador) e aponta
 * no máximo 3 JOGADAS pela escada (encontro → renovação → cliente → equipe → medição → plano → aceleração).
 * O ORÁCULO (previsão) fica junto: uso da cota até o fim do contrato em faixa, com premissa declarada; chance só com calibração.
 * Na carteira inteira: PADRÕES — o mesmo sinal em ≥ 35 % dos contratos é problema de PROCESSO, não de cliente.
 * 100 % determinístico, zero IA, função pura (a API só monta o estado). Hipótese é hipótese; nada de promessa de venda.
 */
import { addDaysIso } from "./dates.ts";

// ── entrada: o estado de UM contrato ativo, já lido do banco ────────────────
export interface EstadoContrato {
  hoje: string; // YYYY-MM-DD (America/Sao_Paulo)
  contrato: { tipo: "consultoria" | "assessoria"; inicio: string; fim: string; reunioes_por_mes: number; reunioes_total: number | null };
  reunioes: {
    /** datas (YYYY-MM-DD) dos encontros que já aconteceram dentro do contrato */
    realizadas: string[];
    /** datas dos encontros em que o cliente faltou */
    faltas: string[];
    /** encontros marcados daqui para a frente */
    marcadas: number;
    proxima: string | null;
    /** encontros realizados sem plano aprovado */
    sem_plano: number;
  };
  /** lição de casa (responsável = cliente) */
  licoes: { abertas: number; atrasadas: number; sem_prazo: number; feitas_28: number; feitas_p28: number };
  /** tarefas da equipe (especialista/equipe/sistema) */
  equipe: { abertas: number; atrasadas: number; sem_prazo: number };
  diagnosticos: { canal: string; registrado_em: string; vendas: number | null; nota: number | null }[];
  plano_aprovado_em: string | null;
}

export type TipoElo = "fato" | "hipotese" | "projecao";
export interface Elo { elo: string; tipo: TipoElo }
export type EstagioK = "encontro" | "renovacao" | "cliente" | "equipe" | "medicao" | "plano" | "aceleracao";
export type AcaoJogada = "marcar_reuniao" | "cobrar_licoes" | "destravar_equipe" | "registrar_diagnostico" | "aprovar_plano" | "renovar" | "escalar";
export interface Jogada { estagio: EstagioK; rotulo: string; porque_antes: string; titulo: string; detalhe: string; acao: AcaoJogada }
export type ArquetipoK = "reconectar" | "cobrar_cliente" | "destravar" | "recuperar" | "estruturar" | "acelerar" | "consolidar";

export interface Leitura {
  arquetipo: { k: ArquetipoK; rotulo: string; emoji: string; tese: string };
  cadeia_causal: Elo[];
  falsificador: string;
  renovacao_no_relogio: string | null;
  critica: { pct_fato: number; sinais_mistos: string[]; limite: string };
  caminho: { jogadas: Jogada[]; depois: { estagio: EstagioK; rotulo: string }[]; regra_de_ouro: string };
  oraculo: Oraculo;
  /** sinais binários que alimentam os padrões da carteira */
  sinais: Record<SinalK, boolean>;
}

const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);
const dias = (de: string, ate: string) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000);
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

// ── limiares (um lugar só; mudar aqui muda a leitura e os testes dizem o que mudou) ──
export const LIMIARES = {
  dias_sem_encontro: 21, // um ciclo quinzenal e meio sem falar com o cliente
  renovacao_dias: 30,
  diagnostico_dias: 30,
  queda_vendas_pct: 15,
  queda_nota_pts: 2, // nota do diagnóstico vai de 0 a 10
  alta_vendas_pct: 10,
  padrao_sistemico_pct: 35,
  padrao_minimo_contratos: 3,
} as const;

// ── a escada: o que vem antes de quê, e por quê ─────────────────────────────
export const ESTAGIOS: { k: EstagioK; rotulo: string; porque: string }[] = [
  { k: "encontro", rotulo: "Garantir o próximo encontro", porque: "O plano vive do encontro: sem reunião marcada, lição de casa, diagnóstico e plano param de andar juntos." },
  { k: "renovacao", rotulo: "Garantir a renovação", porque: "Contrato vencendo é o relógio que manda — sem renovação não existe o próximo ciclo." },
  { k: "cliente", rotulo: "Destravar o cliente", porque: "Lição de casa atrasada trava o plano do lado de lá; a equipe não compensa o que só o cliente faz." },
  { k: "equipe", rotulo: "Destravar a equipe", porque: "Entrega atrasada da nossa parte tira a autoridade de cobrar o cliente." },
  { k: "medicao", rotulo: "Medir a conta", porque: "Sem diagnóstico recente, qualquer jogada comercial é achismo — medir vem antes de acelerar." },
  { k: "plano", rotulo: "Fechar o plano", porque: "Reunião sem plano aprovado não vira execução: o que não foi registrado não é cobrado." },
  { k: "aceleracao", rotulo: "Acelerar o que funciona", porque: "Com base em dia e conta subindo, a jogada é escalar o canal que respondeu." },
];

// ── estado derivado ─────────────────────────────────────────────────────────
interface Derivado {
  e: EstadoContrato;
  ultima: string | null; diasSemEncontro: number | null; diasParaFim: number; diasDeContrato: number;
  faltasRecentes: number; direito: number; feitas: number;
  diagRecente: boolean; semDiagnostico: boolean;
  canais: { canal: string; vendasVar: number | null; notaVar: number | null; registros: number }[];
  quedas: string[]; altas: string[];
}

export function derivar(e: EstadoContrato): Derivado {
  const realizadas = [...e.reunioes.realizadas].sort();
  const ultima = realizadas.at(-1) ?? null;
  const meses = Math.max(1, Math.round(dias(e.contrato.inicio, e.contrato.fim) / 30));
  const porCanal = new Map<string, EstadoContrato["diagnosticos"]>();
  for (const d of [...e.diagnosticos].sort((a, b) => a.registrado_em.localeCompare(b.registrado_em))) porCanal.set(d.canal, [...(porCanal.get(d.canal) ?? []), d]);
  const canais = [...porCanal.entries()].map(([canal, ds]) => {
    const [a, b] = ds.slice(-2);
    const vendasVar = ds.length >= 2 && a.vendas != null && b.vendas != null && a.vendas > 0 ? Math.round((100 * (b.vendas - a.vendas)) / a.vendas) : null;
    const notaVar = ds.length >= 2 && a.nota != null && b.nota != null ? b.nota - a.nota : null;
    return { canal, vendasVar, notaVar, registros: ds.length };
  });
  const ultimoDiag = e.diagnosticos.map((d) => d.registrado_em).sort().at(-1) ?? null;
  return {
    e, ultima,
    diasSemEncontro: ultima ? dias(ultima, e.hoje) : null,
    diasParaFim: dias(e.hoje, e.contrato.fim),
    diasDeContrato: dias(e.contrato.inicio, e.hoje),
    faltasRecentes: e.reunioes.faltas.filter((f) => f >= addDaysIso(e.hoje, -60)).length,
    direito: e.contrato.reunioes_total ?? e.contrato.reunioes_por_mes * meses,
    feitas: realizadas.length,
    diagRecente: !!ultimoDiag && dias(ultimoDiag, e.hoje) <= LIMIARES.diagnostico_dias,
    semDiagnostico: !ultimoDiag,
    canais,
    quedas: canais.filter((c) => (c.vendasVar != null && c.vendasVar <= -LIMIARES.queda_vendas_pct) || (c.notaVar != null && c.notaVar <= -LIMIARES.queda_nota_pts)).map((c) => c.canal),
    altas: canais.filter((c) => c.vendasVar != null && c.vendasVar >= LIMIARES.alta_vendas_pct).map((c) => c.canal),
  };
}

const descCanal = (d: Derivado, canal: string) => {
  const c = d.canais.find((x) => x.canal === canal)!;
  return [c.vendasVar != null ? `vendas ${c.vendasVar > 0 ? "+" : ""}${c.vendasVar}%` : "", c.notaVar != null && c.notaVar !== 0 ? `nota ${c.notaVar > 0 ? "+" : ""}${c.notaVar}` : ""].filter(Boolean).join(", ");
};

// ── arquétipos: primeiro que casa vence (determinístico e explicável) ───────
interface Arquetipo { k: ArquetipoK; rotulo: string; emoji: string; quando: (d: Derivado) => boolean; tese: (d: Derivado) => string; cadeia: (d: Derivado) => Elo[]; falsificador: (d: Derivado) => string }

const ARQUETIPOS: Arquetipo[] = [
  {
    k: "reconectar", rotulo: "Reconectar", emoji: "🛰️",
    quando: (d) => d.e.reunioes.marcadas === 0 && (d.diasSemEncontro == null ? d.diasDeContrato >= 7 : d.diasSemEncontro >= LIMIARES.dias_sem_encontro),
    tese: (d) => d.diasSemEncontro == null
      ? `Contrato com ${d.diasDeContrato} dias e nenhum encontro registrado nem marcado — antes de qualquer estratégia, é colocar o cliente na agenda.`
      : `${d.diasSemEncontro} dias sem encontro e nada marcado${d.faltasRecentes ? ` (e ${plural(d.faltasRecentes, "falta", "faltas")} em 60 dias)` : ""} — o fio da meada está se perdendo; a jogada é marcar a próxima conversa hoje.`,
    cadeia: (d) => [
      { elo: d.diasSemEncontro == null ? "nenhum encontro registrado no contrato" : `último encontro em ${dm(d.ultima!)} (${d.diasSemEncontro} dias)`, tipo: "fato" },
      { elo: "nenhuma reunião marcada daqui para a frente", tipo: "fato" },
      ...(d.faltasRecentes ? [{ elo: `${plural(d.faltasRecentes, "falta", "faltas")} do cliente nos últimos 60 dias`, tipo: "fato" as const }] : []),
      { elo: "sem encontro, a lição de casa deixa de ser cobrada e o plano esfria", tipo: "hipotese" },
      { elo: "cliente que some do ritual raramente renova", tipo: "hipotese" },
    ],
    falsificador: () => "Se a conversa está acontecendo fora da agenda (WhatsApp, ligação), a leitura é de REGISTRO — marque o encontro no painel para o plano voltar a ser medido.",
  },
  {
    k: "cobrar_cliente", rotulo: "Cobrar o cliente", emoji: "📨",
    quando: (d) => d.e.licoes.atrasadas >= 2 || (d.e.licoes.abertas >= 3 && pct(d.e.licoes.atrasadas, d.e.licoes.abertas) >= 40),
    tese: (d) => `${d.e.licoes.atrasadas} de ${d.e.licoes.abertas} lição(ões) de casa atrasada(s) — a equipe não está travada; falta o cliente fazer a parte dele. A jogada é cobrar com data no próximo encontro.`,
    cadeia: (d) => [
      { elo: `${d.e.licoes.atrasadas} lição(ões) de casa vencida(s)`, tipo: "fato" },
      d.e.licoes.feitas_28 < d.e.licoes.feitas_p28
        ? { elo: `o cliente entrega menos (${d.e.licoes.feitas_28} lições feitas em 28 dias vs ${d.e.licoes.feitas_p28} antes)`, tipo: "fato" }
        : { elo: `se a cobrança não vier, as entregas tendem a cair (hoje ${d.e.licoes.feitas_28} em 28 dias vs ${d.e.licoes.feitas_p28} antes)`, tipo: "projecao" },
      { elo: "sem a parte do cliente o plano não fecha e o resultado não aparece", tipo: "hipotese" },
    ],
    falsificador: () => "Se o cliente fez e não marcou no link dele, a leitura é de registro — confirme no encontro e marque como feita.",
  },
  {
    k: "destravar", rotulo: "Destravar a equipe", emoji: "🔓",
    quando: (d) => d.e.equipe.atrasadas >= 3 || (d.e.equipe.abertas >= 5 && pct(d.e.equipe.atrasadas, d.e.equipe.abertas) >= 30),
    tese: (d) => `${d.e.equipe.atrasadas} de ${d.e.equipe.abertas} tarefa(s) da equipe atrasada(s) — o gargalo está do nosso lado; destravar antes de cobrar o cliente.`,
    cadeia: (d) => [
      { elo: `${d.e.equipe.atrasadas} tarefa(s) da equipe vencida(s)`, tipo: "fato" },
      { elo: "entrega atrasada nossa tira a autoridade de cobrar a lição de casa", tipo: "hipotese" },
      { elo: "o cliente percebe o atraso antes do resultado", tipo: "hipotese" },
    ],
    falsificador: () => "Se as tarefas foram feitas e ficaram sem marcar, é higiene de quadro — feche-as e a leitura muda sozinha.",
  },
  {
    k: "recuperar", rotulo: "Recuperar a conta", emoji: "🩹",
    quando: (d) => d.quedas.length > 0,
    tese: (d) => `${d.quedas.map((c) => `${c} (${descCanal(d, c)})`).join(", ")} entre os dois últimos diagnósticos — a conta está pedindo socorro; o próximo encontro é de causa, não de pauta.`,
    cadeia: (d) => [
      ...d.quedas.map((c) => ({ elo: `${c}: ${descCanal(d, c)} entre os dois últimos registros`, tipo: "fato" as const })),
      { elo: "causa provável a investigar no encontro: preço, estoque, reputação ou anúncio — nunca comprovada só pelo número", tipo: "hipotese" },
      { elo: "queda sem explicação no encontro vira insatisfação no fim do contrato", tipo: "hipotese" },
    ],
    falsificador: () => "Dois registros não fazem tendência: se a queda é sazonal (o mesmo mês do ano passado também caiu) ou de ruptura pontual, a leitura cai — compare com o histórico antes de mudar a estratégia.",
  },
  {
    k: "estruturar", rotulo: "Estruturar a base", emoji: "🧱",
    quando: (d) => !d.diagRecente || (d.feitas > 0 && !d.e.plano_aprovado_em) || d.e.reunioes.sem_plano >= 2,
    tese: (d) => [
      !d.diagRecente ? (d.semDiagnostico ? "nenhum diagnóstico da conta" : `diagnóstico com mais de ${LIMIARES.diagnostico_dias} dias`) : "",
      d.feitas > 0 && !d.e.plano_aprovado_em ? "nenhum plano aprovado" : "",
      d.e.reunioes.sem_plano >= 2 ? `${d.e.reunioes.sem_plano} encontros sem plano` : "",
    ].filter(Boolean).join(" + ") + " — falta fundação: medir a conta e registrar o plano antes de acelerar.",
    cadeia: (d) => [
      { elo: [!d.diagRecente ? (d.semDiagnostico ? "sem diagnóstico registrado" : "diagnóstico velho") : "", d.e.reunioes.sem_plano ? `${d.e.reunioes.sem_plano} encontro(s) sem plano aprovado` : ""].filter(Boolean).join("; ") || "base incompleta", tipo: "fato" },
      { elo: "sem medida e sem plano, cada encontro recomeça do zero", tipo: "hipotese" },
    ],
    falsificador: () => "Se o diagnóstico e o plano existem fora do painel (planilha, Notion), o problema é de registro — a jogada é registrar, não refazer.",
  },
  {
    k: "acelerar", rotulo: "Acelerar", emoji: "🚀",
    quando: (d) => d.altas.length > 0 && d.e.licoes.atrasadas === 0 && d.e.equipe.atrasadas === 0,
    tese: (d) => `${d.altas.map((c) => `${c} (${descCanal(d, c)})`).join(", ")} com a base em dia — o canal respondeu; a jogada é escalar o que funcionou antes de abrir frente nova.`,
    cadeia: (d) => [
      ...d.altas.map((c) => ({ elo: `${c}: ${descCanal(d, c)} entre os dois últimos registros`, tipo: "fato" as const })),
      { elo: "lição de casa e tarefas da equipe em dia", tipo: "fato" },
      { elo: "replicar o que funcionou no mesmo canal costuma render mais que abrir canal novo", tipo: "hipotese" },
    ],
    falsificador: () => "Se a alta veio de promoção, sazonalidade ou de um único anúncio, ela não se repete sozinha — confirme a causa no encontro antes de escalar.",
  },
  {
    k: "consolidar", rotulo: "Consolidar", emoji: "📈",
    quando: () => true, // nenhum padrão crítico casou — o que NÃO é atestado de saúde
    tese: (d) => `Nenhum padrão crítico casou: ${plural(d.feitas, "encontro feito", "encontros feitos")}, ${d.e.reunioes.marcadas} marcado(s), lição de casa e equipe sem atraso relevante. A jogada é proteger o ritmo e preparar o próximo ciclo.`,
    cadeia: (d) => [
      { elo: `${d.feitas} de ${d.direito} encontros usados; próximo ${d.e.reunioes.proxima ? `em ${dm(d.e.reunioes.proxima)}` : "a marcar"}`, tipo: "fato" },
      { elo: "com o ritual em dia, o diferencial passa a ser ler os números e escalar o que funciona", tipo: "hipotese" },
    ],
    falsificador: (d) => d.canais.length
      ? "A leitura da operação está sã; quem valida a parte comercial são os diagnósticos — se as vendas caírem com tudo em dia, o problema está na oferta, não no ritual."
      : "Sem diagnóstico da conta, \"nenhum padrão crítico\" descreve só o ritual (encontros e tarefas), não as vendas.",
  },
];

// ── candidatos a jogada, já no estágio certo da escada ──────────────────────
function candidatas(d: Derivado, arq: ArquetipoK): Jogada[] {
  const e = d.e, out: Omit<Jogada, "rotulo" | "porque_antes">[] = [];
  if (e.reunioes.marcadas === 0) out.push({ estagio: "encontro", acao: "marcar_reuniao", titulo: "Marcar o próximo encontro", detalhe: d.diasSemEncontro == null ? "Nenhum encontro registrado neste contrato." : `Último encontro há ${d.diasSemEncontro} dias.` });
  if (d.diasParaFim <= LIMIARES.renovacao_dias) out.push({ estagio: "renovacao", acao: "renovar", titulo: d.diasParaFim < 0 ? "Regularizar o contrato vencido" : "Abrir a conversa de renovação", detalhe: d.diasParaFim < 0 ? `Venceu há ${-d.diasParaFim} dias.` : `Vence em ${d.diasParaFim} dias (${dm(e.contrato.fim)}): leve a evolução do cliente.` });
  if (e.licoes.atrasadas > 0) out.push({ estagio: "cliente", acao: "cobrar_licoes", titulo: `Cobrar ${plural(e.licoes.atrasadas, "lição atrasada", "lições atrasadas")}`, detalhe: "Com data combinada no próximo encontro." });
  if (e.equipe.atrasadas > 0) out.push({ estagio: "equipe", acao: "destravar_equipe", titulo: `Destravar ${plural(e.equipe.atrasadas, "tarefa atrasada", "tarefas atrasadas")} da equipe`, detalhe: "Entregar ou reprogramar com o cliente avisado." });
  if (!d.diagRecente) out.push({ estagio: "medicao", acao: "registrar_diagnostico", titulo: "Registrar o diagnóstico da conta", detalhe: d.semDiagnostico ? "Nenhum registro ainda: vendas, reputação e nota por canal." : `O último tem mais de ${LIMIARES.diagnostico_dias} dias.` });
  else if (d.quedas.length) out.push({ estagio: "medicao", acao: "registrar_diagnostico", titulo: `Investigar a queda em ${d.quedas.join(", ")}`, detalhe: "Preço, estoque, reputação ou anúncio: levar a causa para o encontro." });
  if (e.reunioes.sem_plano > 0) out.push({ estagio: "plano", acao: "aprovar_plano", titulo: `Aprovar o plano de ${plural(e.reunioes.sem_plano, "encontro", "encontros")}`, detalhe: "O que não foi registrado não é cobrado." });
  if (arq === "acelerar" || (d.altas.length && !out.length)) out.push({ estagio: "aceleracao", acao: "escalar", titulo: `Escalar ${d.altas.join(", ") || "o canal que respondeu"}`, detalhe: "Replicar o que funcionou antes de abrir frente nova." });
  const ordem = ESTAGIOS.map((s) => s.k);
  return out.sort((a, b) => ordem.indexOf(a.estagio) - ordem.indexOf(b.estagio)).map((j) => { const s = ESTAGIOS.find((x) => x.k === j.estagio)!; return { ...j, rotulo: s.rotulo, porque_antes: s.porque }; });
}

// ── crítica: o Merovíngio questiona a própria leitura ───────────────────────
function criticar(d: Derivado, cadeia: Elo[]): Leitura["critica"] {
  const e = d.e, alertas: string[] = [];
  const sobe = d.canais.filter((c) => (c.vendasVar ?? 0) >= LIMIARES.alta_vendas_pct).map((c) => c.canal);
  if (sobe.length && d.quedas.length) alertas.push(`Sinal misto: ${sobe.join(", ")} sobe enquanto ${d.quedas.join(", ")} cai — a conta não vai "bem" nem "mal"; leia canal a canal.`);
  for (const c of d.canais) if (c.vendasVar != null && c.notaVar != null && Math.sign(c.vendasVar) !== Math.sign(c.notaVar) && Math.abs(c.vendasVar) >= 10 && Math.abs(c.notaVar) >= LIMIARES.queda_nota_pts)
    alertas.push(`Sinal misto em ${c.canal}: vendas ${c.vendasVar > 0 ? "sobem" : "caem"} e a nota ${c.notaVar > 0 ? "sobe" : "cai"} — pode ser preço comprando volume (ou o contrário); confirme a margem.`);
  if (e.licoes.feitas_28 > e.licoes.feitas_p28 && e.licoes.atrasadas >= 2) alertas.push(`Sinal misto: o cliente entregou mais nas últimas 4 semanas (${e.licoes.feitas_28} vs ${e.licoes.feitas_p28}) mas ainda tem ${e.licoes.atrasadas} lições vencidas — pode ser recuperação recente; reavalie no próximo encontro antes de concluir.`);
  if (e.licoes.abertas >= 3 && pct(e.licoes.sem_prazo, e.licoes.abertas) >= 80) alertas.push(`${pct(e.licoes.sem_prazo, e.licoes.abertas)}% das lições de casa sem prazo — "atraso" é invisível aqui; a leitura de cobrança é cega até combinarem datas.`);
  if (e.equipe.abertas >= 3 && pct(e.equipe.sem_prazo, e.equipe.abertas) >= 80) alertas.push(`${pct(e.equipe.sem_prazo, e.equipe.abertas)}% das tarefas da equipe sem prazo — o atraso da equipe não aparece.`);
  const soUm = d.canais.filter((c) => c.registros === 1).map((c) => c.canal);
  if (soUm.length) alertas.push(`${soUm.join(", ")} com um único diagnóstico — tendência indisponível até o segundo registro.`);
  if (d.faltasRecentes >= 2) alertas.push(`${d.faltasRecentes} faltas em 60 dias — encontros "realizados" podem estar sobrestimando o engajamento.`);
  return {
    pct_fato: pct(cadeia.filter((x) => x.tipo === "fato").length, cadeia.length),
    sinais_mistos: alertas,
    limite: "Leitura do ritual da consultoria (encontros, faltas, lições, tarefas, planos)" + (d.canais.length ? " e dos diagnósticos registrados no painel — não das vendas ao vivo do canal." : "; sem diagnóstico registrado, a leitura comercial é cega."),
  };
}

// ── o Oráculo: previsão do uso da cota, em faixa, com premissa ──────────────
export interface Oraculo {
  direito: number; feitas: number; marcadas: number;
  ritmo_mes: number; // encontros realizados por mês nos últimos 60 dias
  previsao: { min: number; central: number; max: number } | null;
  leitura: string;
  premissa: string;
  /** chance só com calibração medida — até lá, null e o motivo */
  chance: null;
  chance_motivo: string;
}

function oraculo(d: Derivado): Oraculo {
  const e = d.e;
  const recentes = e.reunioes.realizadas.filter((r) => r >= addDaysIso(e.hoje, -60)).length;
  const ritmo = Math.round((recentes / 2) * 10) / 10;
  const mesesRestantes = Math.max(0, d.diasParaFim) / 30;
  const base = { direito: d.direito, feitas: d.feitas, marcadas: e.reunioes.marcadas, ritmo_mes: ritmo, chance: null, chance_motivo: "Sem calibração ainda: o Oráculo só dá chance depois de medir o que previu contra o que aconteceu em contratos encerrados." } as const;
  if (d.diasParaFim < 0) return { ...base, previsao: null, leitura: `Contrato vencido: ${d.feitas} de ${d.direito} encontros usados.`, premissa: "Sem previsão para contrato vencido." };
  const min = Math.min(d.direito, d.feitas + e.reunioes.marcadas);
  const central = Math.min(d.direito, Math.max(min, Math.round(d.feitas + ritmo * mesesRestantes)));
  const max = Math.min(d.direito, Math.max(central, d.feitas + Math.ceil(e.contrato.reunioes_por_mes * mesesRestantes)));
  const sobra = d.direito - central;
  const leitura = sobra >= Math.max(2, Math.round(d.direito * 0.25))
    ? `No ritmo atual (${String(ritmo).replace(".", ",")}/mês) o cliente usa ~${central} de ${d.direito} encontros até ${dm(e.contrato.fim)} — sobram ${sobra}. Cliente que não usa o que comprou costuma não renovar (hipótese).`
    : central >= d.direito
      ? `No ritmo atual (${String(ritmo).replace(".", ",")}/mês) o cliente esgota os ${d.direito} encontros até ${dm(e.contrato.fim)} — bom sinal para a renovação; planeje o próximo ciclo.`
      : `No ritmo atual (${String(ritmo).replace(".", ",")}/mês) o cliente usa ~${central} de ${d.direito} encontros até ${dm(e.contrato.fim)}.`;
  return { ...base, previsao: { min, central, max }, leitura, premissa: `Faixa: mínimo = feitos + já marcados; central = ritmo dos últimos 60 dias até o fim; máximo = ${e.contrato.reunioes_por_mes}/mês do contrato até o fim.` };
}

// ── sinais binários (para os padrões da carteira) ───────────────────────────
export type SinalK = "sem_proximo_encontro" | "licao_atrasada" | "equipe_atrasada" | "sem_diagnostico_recente" | "encontro_sem_plano" | "renovacao_no_relogio" | "faltas" | "conta_em_queda";
export const SINAIS: Record<SinalK, { rotulo: string; processo: string }> = {
  sem_proximo_encontro: { rotulo: "sem próximo encontro marcado", processo: "Encontro não está saindo marcado do encontro anterior — instituir: ninguém encerra a reunião sem a próxima data na agenda." },
  licao_atrasada: { rotulo: "lição de casa atrasada", processo: "Lição de casa atrasada em escala — padronizar a cobrança no início de todo encontro e o lembrete no WhatsApp 2 dias antes do prazo." },
  equipe_atrasada: { rotulo: "tarefa da equipe atrasada", processo: "Atraso da equipe generalizado — a causa é de capacidade ou de processo (carteira, briefing, acesso): olhar a carga por consultor, não cliente a cliente." },
  sem_diagnostico_recente: { rotulo: "sem diagnóstico nos últimos 30 dias", processo: "Diagnóstico não virou ritual — tornar o registro da conta parte fixa do primeiro encontro do mês." },
  encontro_sem_plano: { rotulo: "encontro sem plano aprovado", processo: "Encontros terminando sem plano registrado — o fechamento do encontro (transcrição → plano → aprovar) precisa de dono e prazo de 24 h." },
  renovacao_no_relogio: { rotulo: `renovação nos próximos ${LIMIARES.renovacao_dias} dias`, processo: "Onda de renovações — preparar as revisões de evolução em lote e alinhar a fila com o comercial." },
  faltas: { rotulo: "faltas do cliente em 60 dias", processo: "Falta virando padrão — confirmar o encontro na véspera (SIM/REMARCAR) e rever o horário oferecido." },
  conta_em_queda: { rotulo: "conta em queda no último diagnóstico", processo: "Queda em vários clientes ao mesmo tempo costuma ser de mercado (sazonalidade, mudança do marketplace), não de consultor — ler junto antes de mudar estratégia cliente a cliente." },
};

// ── leitura de UM contrato ──────────────────────────────────────────────────
export function lerContrato(e: EstadoContrato): Leitura {
  const d = derivar(e);
  const arq = ARQUETIPOS.find((a) => a.quando(d))!;
  const cadeia = arq.cadeia(d).filter((x) => x.elo);
  const todas = candidatas(d, arq.k);
  return {
    arquetipo: { k: arq.k, rotulo: arq.rotulo, emoji: arq.emoji, tese: arq.tese(d) },
    cadeia_causal: cadeia,
    falsificador: arq.falsificador(d),
    renovacao_no_relogio: d.diasParaFim <= LIMIARES.renovacao_dias
      ? `Contrato ${d.diasParaFim < 0 ? `vencido há ${-d.diasParaFim} dia(s)` : `vence em ${d.diasParaFim} dia(s)`} — a renovação entra na frente de qualquer jogada de médio prazo.`
      : null,
    critica: criticar(d, cadeia),
    caminho: {
      jogadas: todas.slice(0, 3), // o Merovíngio aponta 3 jogadas, não 10
      depois: todas.slice(3).map((j) => ({ estagio: j.estagio, rotulo: j.titulo })),
      regra_de_ouro: arq.k === "reconectar" || arq.k === "cobrar_cliente" || arq.k === "destravar"
        ? "Enquanto a jogada 1 não andar, as seguintes não compram resultado — executar em ordem."
        : "As jogadas podem andar em paralelo, mas a 1 é a que mais move o ponteiro agora.",
    },
    oraculo: oraculo(d),
    sinais: {
      sem_proximo_encontro: e.reunioes.marcadas === 0,
      licao_atrasada: e.licoes.atrasadas > 0,
      equipe_atrasada: e.equipe.atrasadas > 0,
      sem_diagnostico_recente: !d.diagRecente,
      encontro_sem_plano: e.reunioes.sem_plano > 0,
      renovacao_no_relogio: d.diasParaFim <= LIMIARES.renovacao_dias,
      faltas: d.faltasRecentes > 0,
      conta_em_queda: d.quedas.length > 0,
    },
  };
}

// ── padrões da CARTEIRA: onde o processo inteiro trava ──────────────────────
export interface Padroes {
  contratos: number;
  por_arquetipo: { k: ArquetipoK; rotulo: string; emoji: string; n: number }[];
  sistemicos: { sinal: SinalK; rotulo: string; n: number; pct: number; leitura: string }[];
  leitura: string;
}
export function padroesDaCarteira(leituras: Leitura[]): Padroes {
  const n = leituras.length;
  const por_arquetipo = ARQUETIPOS.map((a) => ({ k: a.k, rotulo: a.rotulo, emoji: a.emoji, n: leituras.filter((l) => l.arquetipo.k === a.k).length })).filter((x) => x.n);
  const sistemicos = n < LIMIARES.padrao_minimo_contratos ? [] : (Object.keys(SINAIS) as SinalK[])
    .map((s) => { const k = leituras.filter((l) => l.sinais[s]).length; return { sinal: s, rotulo: SINAIS[s].rotulo, n: k, pct: pct(k, n), leitura: SINAIS[s].processo }; })
    .filter((x) => x.pct >= LIMIARES.padrao_sistemico_pct).sort((a, b) => b.pct - a.pct);
  return {
    contratos: n, por_arquetipo, sistemicos,
    leitura: n < LIMIARES.padrao_minimo_contratos
      ? `Com ${n} contrato(s) ativo(s) ainda não dá para falar de padrão — padrão começa em ${LIMIARES.padrao_minimo_contratos}.`
      : sistemicos.length
        ? `A carteira repete o mesmo sinal em escala: ${sistemicos.map((s) => `${s.rotulo} (${s.n} de ${n})`).join(", ")} — causa de processo, não ${n} causas individuais. Consertar o processo resolve vários de uma vez.`
        : `Nenhum sinal acima de ${LIMIARES.padrao_sistemico_pct}% da carteira — os problemas são locais, cliente a cliente.`,
  };
}
