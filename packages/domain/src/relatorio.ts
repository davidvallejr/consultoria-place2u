/**
 * Relatório semanal de prova de trabalho (processo PR-05 de docs/processos-had.md): toda sexta, um rascunho por contrato
 * com 4 partes fixas, montado só com o que está registrado no sistema (nada inventado). O consultor revisa e envia.
 *   1. O que fizemos  2. O que mudou nos números  3. O que vem na próxima semana  4. O que precisamos de você
 */
export interface DadosSemana {
  cliente: string;
  consultor: string;
  de: string; // AAAA-MM-DD (segunda)
  ate: string; // AAAA-MM-DD (dia do relatório)
  entregas: { titulo: string; quantidade: number; nota: string | null; link: string | null }[];
  tarefasFeitas: string[];
  reunioes: { titulo: string; inicio: string }[];
  numeros: { canal: string; vendas: [number | null, number | null]; reputacao: [number | null, number | null]; acos: [number | null, number | null] }[];
  progresso: { titulo: string; feito: number; alvo: number; periodo: "mes" | "contrato" }[];
  proximas: string[];
  /** PR-09: "desde" = quando a pendência nasceu; aparece como "aguardando você desde…" (protege a equipe quando o atraso é do cliente) */
  doCliente: { titulo: string; prazo: string | null; desde?: string | null }[];
}

const CANAL: Record<string, string> = { ML: "Mercado Livre", SHO: "Shopee", AMZ: "Amazon", TTK: "TikTok Shop" };
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const reais = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).replace(/\s/g, " ");

/** "R$ 10.000 → R$ 12.500 (+25%)"; sem os dois valores, só o atual (ou nada). */
function variacao(par: [number | null, number | null], fmt: (n: number) => string, sufixoPct = true): string | null {
  const [a, b] = par;
  if (b === null) return null;
  if (a === null || a === b) return fmt(b);
  const pct = a ? Math.round(((b - a) / Math.abs(a)) * 100) : null;
  return `${fmt(a)} → ${fmt(b)}${sufixoPct && pct !== null ? ` (${pct > 0 ? "+" : ""}${pct}%)` : ""}`;
}

export function montarRelatorio(d: DadosSemana): string {
  const primeiro = d.cliente.split(" ")[0];
  const l: string[] = [`Olá, ${primeiro}! Resumo da semana (${dm(d.de)} a ${dm(d.ate)}):`, ""];

  l.push("*1. O que fizemos*");
  const feitos = [
    ...d.reunioes.map((r) => `• Reunião em ${dm(r.inicio)}${r.titulo ? `: ${r.titulo.replace(/^\[[^\]]+\]\s*/, "")}` : ""}`),
    ...d.entregas.map((e) => `• ${e.quantidade > 1 ? `${e.quantidade} × ` : ""}${e.titulo}${e.nota ? ` (${e.nota})` : ""}${e.link ? `\n  ${e.link}` : ""}`),
    ...d.tarefasFeitas.filter((t) => !d.entregas.some((e) => e.titulo.toLowerCase() === t.toLowerCase())).map((t) => `• ${t}`),
  ];
  l.push(...(feitos.length ? feitos : ["• (nenhuma entrega registrada nesta semana: complete antes de enviar)"]));
  const andamento = d.progresso.filter((p) => p.alvo > 0).map((p) => `${p.titulo} ${p.feito} de ${p.alvo}${p.periodo === "mes" ? " no mês" : " no contrato"}`);
  if (andamento.length) l.push(`Andamento do contrato: ${andamento.join(" · ")}`);
  l.push("");

  const nums = d.numeros.map((n) => {
    const partes = [variacao(n.vendas, reais) && `vendas ${variacao(n.vendas, reais)}`, variacao(n.reputacao, (x) => `${x}`, false) && `reputação ${variacao(n.reputacao, (x) => `${x}`, false)}`, variacao(n.acos, (x) => `${x}%`, false) && `ACOS ${variacao(n.acos, (x) => `${x}%`, false)}`].filter(Boolean);
    return partes.length ? `• ${CANAL[n.canal] ?? n.canal}: ${partes.join(", ")}` : null;
  }).filter(Boolean) as string[];
  if (nums.length) l.push("*2. O que mudou nos números*", ...nums, "");
  else l.push("*2. O que mudou nos números*", "• (sem diagnóstico novo: atualize os números da conta antes de enviar)", "");

  l.push("*3. O que vem na próxima semana*", ...(d.proximas.length ? d.proximas.slice(0, 6).map((t) => `• ${t}`) : ["• (defina os próximos passos antes de enviar)"]), "");

  l.push("*4. O que precisamos de você*");
  l.push(...(d.doCliente.length ? d.doCliente.slice(0, 6).map((t) => `• ${t.titulo}${t.desde ? ` (aguardando você desde ${dm(t.desde)})` : t.prazo ? ` (até ${dm(t.prazo)})` : ""}`) : ["• Nada pendente do seu lado. 👍"]));
  l.push("", `Qualquer dúvida, é só chamar. ${d.consultor.split(" ")[0]}`);
  return l.join("\n");
}

/** Marcas "(… antes de enviar)" que o consultor precisa resolver. */
export const pendenteDeRevisao = (texto: string) => /antes de enviar\)/.test(texto);

/** Segunda-feira da semana de uma data AAAA-MM-DD. */
export function segundaDaSemana(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`), dow = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - ((dow + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** PR-11: relatório do ciclo para a renovação (D-30): o acumulado do contrato, só com o que está registrado. */
export interface DadosCiclo {
  cliente: string; consultor: string; inicio: string; fim: string;
  meta: { texto: string | null; valor: number | null } | null;
  itens: { titulo: string; feito: number; alvo: number }[];
  reunioes: number; /** a agenda só enxerga a partir deste dia, depois do início do contrato */ reunioes_desde?: string | null; relatorios: number;
  numeros: DadosSemana["numeros"]; // primeiro registro do ciclo → último
  aguardando: { titulo: string; desde: string }[];
}
export function montarCiclo(d: DadosCiclo): string {
  const l = [`*Relatório do ciclo · ${d.cliente}*`, `${dm(d.inicio)}/${d.inicio.slice(0, 4)} a ${dm(d.fim)}/${d.fim.slice(0, 4)} · ${d.consultor}`, ""];
  if (d.meta?.texto || d.meta?.valor) l.push("*Meta combinada*", `• ${[d.meta.texto, d.meta.valor ? `${reais(d.meta.valor)} por mês` : null].filter(Boolean).join(" · ")}`, "");
  l.push("*O que foi entregue*", `• ${d.reunioes} ${d.reunioes === 1 ? "reunião realizada" : "reuniões realizadas"}${d.reunioes_desde ? ` desde ${dm(d.reunioes_desde)}` : ""} · ${d.relatorios} ${d.relatorios === 1 ? "relatório semanal enviado" : "relatórios semanais enviados"}`);
  l.push(...d.itens.filter((i) => i.alvo > 0).map((i) => `• ${i.titulo}: ${i.feito} de ${i.alvo}${i.feito >= i.alvo ? " ✓" : ""}`), "");
  const nums = d.numeros.map((n) => {
    const v = variacao(n.vendas, reais), r = variacao(n.reputacao, (x) => `${x}`, false);
    const partes = [v && `vendas ${v}`, r && `reputação ${r}`].filter(Boolean);
    return partes.length ? `• ${CANAL[n.canal] ?? n.canal}: ${partes.join(", ")}` : null;
  }).filter(Boolean) as string[];
  l.push("*O que mudou nos números (início → agora)*", ...(nums.length ? nums : ["• (sem diagnóstico registrado no ciclo: atualize antes da reunião)"]), "");
  if (d.aguardando.length) l.push("*Pendências do cliente*", ...d.aguardando.slice(0, 8).map((a) => `• ${a.titulo} (aguardando desde ${dm(a.desde)})`), "");
  l.push("*Próximo ciclo*", "• (proposta: o que vamos fazer, a meta e o investimento)");
  return l.join("\n");
}

/** PR-09: dias úteis (seg a sex) depois de `de` até `ate`. Feriado não entra. ponytail: sem calendário de feriados. */
export function diasUteis(de: string, ate: string): number {
  let n = 0;
  for (let t = Date.parse(`${de}T12:00:00Z`) + 86400_000, fim = Date.parse(`${ate}T12:00:00Z`); t <= fim; t += 86400_000) { const d = new Date(t).getUTCDay(); if (d && d < 6) n++; }
  return n;
}
