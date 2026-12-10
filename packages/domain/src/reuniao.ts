/**
 * Leitura da reunião pelo OBJETIVO (função pura, sem IA — serve de piso e de fallback; com IA, a IA recebe estas mesmas regras).
 *
 * Toda reunião já nasce sabendo o que tem de entregar:
 *   Assessoria         = Resultado + Execução
 *   Consultoria        = Resultado + Progresso + Aprendizagem
 *   Venda (fechamento) = Fechamento de portas + Persuasão + Gatilhos mentais + Percepção
 *   Sucesso do Cliente = Apoio + Acolhimento + Entendimento + Solução
 *
 * Entradas: a transcrição (linhas "Consultor: …" / "Cliente: …" quando os dois lados transcrevem) e os SINAIS NÃO VERBAIS que o
 * navegador do consultor mede (voz: quem fala quanto, monólogo, interrupções, energia e variação do tom; rosto do cliente: sorriso,
 * testa franzida, olhar fora, acenos, balanços de cabeça, piscadas, lábios pressionados). Só números chegam aqui — nada de imagem.
 *
 * Honestidade: expressão facial e tom são PISTAS, não leitura de mente. Toda percepção sai como hipótese com a pergunta que a
 * confirma ("parece dúvida — pergunte o que ficou menos claro"), nunca como "o cliente está mentindo".
 */

export type Objetivo = "assessoria" | "consultoria" | "venda" | "sucesso";
export const OBJETIVOS_LISTA: Objetivo[] = ["sucesso", "consultoria", "assessoria", "venda"];

interface PilarDef { k: string; rotulo: string; garantir: string; re: RegExp; dica: string; /** de quem é a fala que conta como evidência */ quem?: "consultor" | "cliente" }
interface ObjetivoDef { rotulo: string; formula: string; nota: string; /** % mínimo de fala do cliente para a reunião estar sendo boa */ fala_cliente_min: number; pilares: PilarDef[] }

const NUM = String.raw`(\d+[.,]?\d*\s?(%|por ?cento|mil|k|reais)|r\$\s?\d)`;
export const OBJETIVOS: Record<Objetivo, ObjetivoDef> = {
  assessoria: {
    rotulo: "Assessoria", formula: "Resultado + Execução", nota: "0 = cliente sem resultado e nada andando · 100 = número subindo e entregas no prazo", fala_cliente_min: 30,
    pilares: [
      { k: "resultado", rotulo: "Resultado", garantir: "Mostrar o número da conta (vendas, faturamento, conversão, ACOS) e a comparação com antes.",
        re: new RegExp(String.raw`(vend(a|eu|emos|as)|fatur|pedidos?|convers|roas|acos|margem|ticket|meta|visitas|cliques|posi[cç][aã]o|ranking|${NUM})`, "i"), dica: "Traga o número: “Nas últimas 2 semanas as vendas foram X, contra Y antes.”" },
      { k: "execucao", rotulo: "Execução", garantir: "Fechar o que foi feito, o que falta, quem faz e até quando.",
        re: /(j[aá] (fiz|fizemos|subi|subimos|ajust|configur|public|entreg)|entreg(ue|amos|a at[eé])|prazo|at[eé] (segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado|amanh[aã]|o dia|dia \d)|respons[aá]vel|quem (faz|vai fazer)|vou fazer|vamos fazer|cronograma|feito|pronto)/i, dica: "Feche a execução: “Então fica: eu faço X até quinta, você aprova Y até sexta.”" },
    ],
  },
  consultoria: {
    rotulo: "Consultoria", formula: "Resultado + Progresso + Aprendizagem", nota: "0 = cliente parado e sem aprender · 100 = resultado, evolução visível e autonomia", fala_cliente_min: 35,
    pilares: [
      { k: "resultado", rotulo: "Resultado", garantir: "Olhar o número da conta e o que ele diz.",
        re: new RegExp(String.raw`(vend(a|eu|emos|as)|fatur|pedidos?|convers|roas|acos|margem|ticket|meta|visitas|${NUM})`, "i"), dica: "Abra o número da conta junto com o cliente antes de ensinar algo novo." },
      { k: "progresso", rotulo: "Progresso", garantir: "Comparar com a última reunião e cobrar a lição de casa.",
        re: /(desde a [uú]ltima|da [uú]ltima vez|na [uú]ltima reuni|evolu|avan[cç]|melhor(ou|amos|aram)|li[cç][aã]o de casa|tarefa|voc[eê] (fez|conseguiu|subiu|ajustou)|ficou de|antes .{0,40} agora|compar)/i, dica: "Cobre o progresso: “Da última vez combinamos X — como ficou?”" },
      { k: "aprendizagem", rotulo: "Aprendizagem", garantir: "O cliente entender o porquê e conseguir fazer sozinho.",
        re: /(entend(i|eu|eram)|aprend|ficou claro|faz sentido|por ?que (isso|funciona)|como (faz|funciona)|me explica|deixa eu ver se entendi|agora (sei|eu sei|entendi)|consigo fazer|na pr[aá]tica|vou (tentar|aplicar)|me mostra)/i, dica: "Cheque a aprendizagem: “Me explica com suas palavras como você faria isso amanhã.”" },
    ],
  },
  venda: {
    rotulo: "Venda", formula: "Fechamento de portas + Persuasão + Gatilhos mentais + Percepção", nota: "0 = não fecha · 100 = assina hoje", fala_cliente_min: 45,
    pilares: [
      { k: "portas", rotulo: "Fechamento de portas", garantir: "Tirar cada objeção da mesa e colher “sins” parciais antes do pedido final.",
        re: /(faz sentido\??|voc[eê] concorda|ficou claro|alguma (outra )?d[uú]vida|o que (te )?impede|se (eu|a gente|n[oó]s) resolver|tirando (isso|esse ponto)|al[eé]m disso|tem mais alguma (coisa|d[uú]vida)|isso resolveria|se fizer sentido)/i, dica: "Feche a porta: “Tirando esse ponto, tem mais alguma coisa que te impede de começar?”" },
      { k: "persuasao", rotulo: "Persuasão", garantir: "Ligar a dor do lead ao resultado, com caso real e conta de retorno.",
        re: /(case|cliente nosso|um cliente (do|de)|resultado (de|que)|por exemplo|imagin[ae]|retorno|roi|quanto (voc[eê] )?(perde|deixa de)|custo de n[aã]o|sua dor|o seu problema|na sua (loja|conta))/i, dica: "Persuada com prova: conte um caso do mesmo nicho e faça a conta do que ele deixa de vender por mês." },
      { k: "gatilhos", rotulo: "Gatilhos mentais", garantir: "Usar os gatilhos verdadeiros (prova social, autoridade, compromisso, antecipação…). Escassez e urgência só se forem reais.",
        re: /$^/, dica: "Use um gatilho que falta (ver lista) — nunca invente escassez." },
      { k: "percepcao", rotulo: "Percepção", garantir: "Ler o lead além da fala: rosto, tom, ritmo, silêncio — e perguntar quando o sinal muda.",
        re: /$^/, dica: "Quando o rosto ou o tom mudar, pare e pergunte: “O que passou pela sua cabeça agora?”" },
    ],
  },
  sucesso: {
    rotulo: "Sucesso do Cliente", formula: "Apoio + Acolhimento + Entendimento + Solução", nota: "0 = cliente sai pior do que entrou · 100 = acolhido, entendido e com solução e prazo", fala_cliente_min: 50,
    pilares: [
      { k: "apoio", rotulo: "Apoio", garantir: "Deixar claro que a Place2u está junto e assume a parte dela.", quem: "consultor",
        re: /(estamos juntos|pode contar|conta com|vou te ajudar|vamos te ajudar|deixa comigo|eu (resolvo|cuido)|estou aqui|a gente (cuida|resolve)|n[aã]o (vai|vou) te deixar)/i, dica: "Mostre apoio: “Deixa comigo essa parte — você não está sozinho nisso.”" },
      { k: "acolhimento", rotulo: "Acolhimento", garantir: "Reconhecer o que o cliente sente antes de explicar.", quem: "consultor",
        re: /(entendo|imagino|sinto muito|faz (todo )?sentido voc[eê]|[eé] normal|com raz[aã]o|obrigad|que bom|parab[eé]ns|fica tranquil|calma|compreendo)/i, dica: "Acolha primeiro: “Imagino o quanto isso te preocupa — faz todo sentido.”" },
      { k: "entendimento", rotulo: "Entendimento", garantir: "Perguntar, escutar e repetir o problema com as palavras do cliente.", quem: "consultor",
        re: /(deixa eu ver se entendi|ent[aã]o o que (aconteceu|voc[eê])|ou seja|me conta|como assim|quando come[cç]ou|o que aconteceu|resumindo|se eu entendi|voc[eê] est[aá] dizendo)/i, dica: "Confirme o entendimento: “Deixa eu ver se entendi: o problema é X desde Y, certo?”" },
      { k: "solucao", rotulo: "Solução", garantir: "Sair com a solução, quem faz e o prazo.", quem: "consultor",
        re: /(vamos fazer|a solu[cç][aã]o|resolv|pr[oó]ximo passo|at[eé] (amanh[aã]|hoje|segunda|ter[cç]a|quarta|quinta|sexta|o fim do dia)|prazo|vou te retornar|te dou (um )?retorno|abri (um )?chamado|j[aá] ajustei|j[aá] corrigi)/i, dica: "Feche a solução: “Eu faço X até amanhã às 18h e te aviso por aqui.”" },
    ],
  },
};

/** Gatilhos mentais na venda (detectados na fala do consultor/closer). Escassez e urgência: só se forem verdade. */
export const GATILHOS = [
  { k: "prova_social", rotulo: "Prova social", re: /(clientes? (nosso|que atendemos)|outros sellers|empresas como a sua|case|j[aá] ajudamos|\d+ (clientes|lojas|sellers))/i, exemplo: "“Temos 40 lojas do seu nicho; uma delas saiu de X para Y em 3 meses.”" },
  { k: "autoridade", rotulo: "Autoridade", re: /(\d+ anos|especialista|certificad|parceiro oficial|m[eé]todo|metodologia|place|radar)/i, exemplo: "“Nosso método P.L.A.C.E. foi feito em cima de N contas.”" },
  { k: "dor", rotulo: "Dor / custo de não agir", re: /(perdendo|deixando de (vender|ganhar)|custo de n[aã]o|parad[oa]|cada m[eê]s (sem|que))/i, exemplo: "“Cada mês sem ajustar o anúncio são ~R$ X que ficam com o concorrente.”" },
  { k: "antecipacao", rotulo: "Antecipação", re: /(imagin[ae]|quando voc[eê] (estiver|tiver)|daqui a \d+ (dias|semanas|meses)|no primeiro m[eê]s)/i, exemplo: "“Imagina daqui a 60 dias, com a conta no verde e você fora da operação.”" },
  { k: "compromisso", rotulo: "Compromisso e coerência", re: /(voc[eê] concorda|faz sentido\??|combinado|podemos seguir|voc[eê] (disse|falou) que)/i, exemplo: "“Você disse que o mais importante é margem — faz sentido começar por ela?”" },
  { k: "reciprocidade", rotulo: "Reciprocidade", re: /(b[oô]nus|de presente|sem custo|gratuit|de gra[cç]a|diagn[oó]stico (gratuito|de presente))/i, exemplo: "“O diagnóstico da sua conta fica com você, fechando ou não.”" },
  { k: "escassez", rotulo: "Escassez (se real)", re: /(vagas?|poucas|[uú]ltim[ao]s?|limitad)/i, exemplo: "Só se for verdade: “Abrimos N vagas de setup este mês.”" },
  { k: "urgencia", rotulo: "Urgência (se real)", re: /(at[eé] (sexta|amanh[aã]|hoje|o fim do m[eê]s)|esse m[eê]s|black friday|antes da|prazo)/i, exemplo: "Só se for verdade: “Para estar pronto antes da Black Friday, o setup precisa começar até dia X.”" },
] as const;

export interface FaseVoz { fala_pct: number; maior_monologo_s: number; energia: number; energia_tendencia: number; tom_variacao: number }
/** Sinais não verbais agregados da janela (normalmente os últimos 2 minutos). Tudo opcional: só entra o que foi medido. */
export interface NaoVerbal {
  janela_s: number;
  consultor?: FaseVoz; cliente?: FaseVoz;
  interrupcoes?: number; silencios_longos?: number;
  rosto?: { presente_pct: number; sorriso_pct: number; tensao_pct: number; fora_pct: number; acenos: number; negacoes: number; piscadas_min: number; labios_pct: number };
  /** momentos em que o rosto/tom mudou, com o trecho da fala daquele instante */
  momentos?: { sinal: string; trecho: string }[];
}
export interface PilarLido { k: string; rotulo: string; nota: number; evidencia: string | null; dica: string; garantir: string }
export interface LeituraObjetivo {
  objetivo: Objetivo; rotulo: string; formula: string; pilares: PilarLido[];
  gatilhos?: { usados: string[]; faltando: { rotulo: string; exemplo: string }[] };
  percepcao: string[]; ajuste_nao_verbal: number; nota_objetivo: number; pior: PilarLido | null;
}

/** Qual é o objetivo desta reunião (antes de começar). Ordem: escolhido no evento › fechamento › escalação/título de CS › contrato. */
export function objetivoDaReuniao(p: { objetivo?: string | null; evento_tipo?: string | null; contrato_tipo?: string | null; titulo?: string | null }): Objetivo {
  if (p.objetivo && (OBJETIVOS_LISTA as string[]).includes(p.objetivo)) return p.objetivo as Objetivo;
  if (p.evento_tipo === "fechamento" || p.evento_tipo === "comercial") return "venda";
  if (p.evento_tipo === "escalacao" || /\b(cs|sucesso|suporte|onboarding|boas[- ]vindas|alinhamento|reclama|problema|urgente|crise)\b/i.test(p.titulo ?? "")) return "sucesso";
  if (p.evento_tipo === "assessoria" || p.contrato_tipo === "assessoria") return "assessoria";
  return "consultoria";
}

const corta = (s: string, n = 110) => { s = s.trim(); return s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, "") + "…"; };
const FALANTE = /^\s*(consultor|closer|cliente|lead|voc[eê]|eu|[A-ZÀ-Ú][\wÀ-ú]{1,20})\s*(\([^)]*\))?\s*:\s*/i;
/** frases da transcrição com quem falou (quando a linha vem rotulada) */
export function frases(texto: string): { quem: "consultor" | "cliente" | null; t: string }[] {
  const out: { quem: "consultor" | "cliente" | null; t: string }[] = [];
  for (const linha of texto.replace(/\r/g, "").split(/\n+/)) {
    const m = FALANTE.exec(linha);
    const rot = m?.[1]?.toLowerCase() ?? "";
    const quem = !m ? null : /^(cliente|lead)$/.test(rot) ? "cliente" : /^(consultor|closer|voc[eê]|eu)$/.test(rot) ? "consultor" : null;
    for (const t of linha.slice(m ? m[0].length : 0).split(/(?<=[.!?])\s+/)) if (t.trim().length > 6) out.push({ quem, t: t.trim() });
  }
  return out;
}

/** evidência → nota: nada = 15, 1 = 45, 2 = 62, 3 = 74, 4+ = 85 */
const notaPorEvidencias = (n: number) => [15, 45, 62, 74, 85][Math.min(4, n)];

/** Percepção (não verbal) → frases com a pergunta que confirma, e um ajuste na nota (−20…+10). */
export function lerNaoVerbal(nv: NaoVerbal | null | undefined, objetivo: Objetivo): { percepcao: string[]; ajuste: number; nota: number | null } {
  if (!nv) return { percepcao: [], ajuste: 0, nota: null };
  // o mais útil primeiro: o sinal amarrado ao que se dizia naquele instante
  const p: string[] = (nv.momentos ?? []).slice(-2).map((m) => `${m.sinal} quando se falou: “${corta(m.trecho, 80)}”. Volte a esse ponto com uma pergunta.`); let aj = 0;
  const def = OBJETIVOS[objetivo];
  const c = nv.consultor, k = nv.cliente, r = nv.rosto;
  if (c && k && c.fala_pct + k.fala_pct >= 20) {
    const totalFala = c.fala_pct + k.fala_pct, clientePct = Math.round((100 * k.fala_pct) / totalFala);
    if (clientePct < def.fala_cliente_min) { p.push(`O cliente falou só ${clientePct}% do tempo (o ideal em ${def.rotulo.toLowerCase()} é ${def.fala_cliente_min}%+). Faça uma pergunta aberta e escute.`); aj -= clientePct < def.fala_cliente_min - 15 ? 8 : 4; }
    else if (clientePct >= def.fala_cliente_min + 10) { p.push(`O cliente está falando ${clientePct}% do tempo — bom sinal de envolvimento.`); aj += 3; }
  }
  if (c && c.maior_monologo_s >= 90) { p.push(`Você falou ${Math.round(c.maior_monologo_s)} s seguidos. Pare e devolva com uma pergunta.`); aj -= 4; }
  if ((nv.interrupcoes ?? 0) >= 4) { p.push(`${nv.interrupcoes} interrupções na janela — deixe o cliente terminar a frase.`); aj -= 3; }
  if ((nv.silencios_longos ?? 0) >= 3 && objetivo === "venda") p.push("Silêncios longos depois de falas importantes: pode ser reflexão — espere 3 s e pergunte o que ele está pensando.");
  if (k && k.energia_tendencia <= -0.25) { p.push("A energia da voz do cliente caiu nos últimos minutos (pode ser cansaço ou desinteresse). Mude o ritmo: traga um caso concreto ou uma pergunta sobre ele."); aj -= 5; }
  else if (k && k.energia_tendencia >= 0.25) { p.push("A voz do cliente ganhou energia — o assunto atual engajou. Aprofunde aqui."); aj += 3; }
  if (k && k.tom_variacao < 0.12 && k.fala_pct >= 15) p.push("Tom do cliente bem monótono: pode ser desconfiança ou cansaço. Cheque com “Como você está vendo isso até aqui?”");
  if (r && r.presente_pct >= 40) {
    if (r.tensao_pct >= 30) { p.push(`Testa franzida em ${r.tensao_pct}% do tempo — pode ser dúvida ou discordância. Pergunte: “O que ficou menos claro até aqui?”`); aj -= 5; }
    if (r.fora_pct >= 35) { p.push(`Olhar fora da tela em ${r.fora_pct}% do tempo — atenção dispersa (ou anotando). Chame pelo nome e faça uma pergunta direta.`); aj -= 4; }
    if (r.sorriso_pct >= 25 || r.acenos >= 4) { p.push(`Sinais de concordância (sorriso ${r.sorriso_pct}%, ${r.acenos} aceno(s) de cabeça).${objetivo === "venda" ? " Boa hora para um “faz sentido?” e avançar." : ""}`); aj += 5; }
    if (r.negacoes >= 3) { p.push(`${r.negacoes} balanço(s) de cabeça em “não” — possível discordância não dita. Traga à tona: “Senti que isso não te convenceu, é isso?”`); aj -= 5; }
    if (r.piscadas_min >= 35 || r.labios_pct >= 25) p.push(`Sinais de tensão (${r.piscadas_min >= 35 ? `${Math.round(r.piscadas_min)} piscadas/min` : ""}${r.piscadas_min >= 35 && r.labios_pct >= 25 ? ", " : ""}${r.labios_pct >= 25 ? `lábios pressionados ${r.labios_pct}%` : ""}). Não é prova de nada — reduza a pressão e pergunte como ele está se sentindo com a proposta.`);
  } else if (r && r.presente_pct < 40) p.push("Rosto do cliente pouco visível (câmera desligada ou fora de quadro): a percepção fica só na voz.");

  const ajuste = Math.max(-20, Math.min(10, aj));
  return { percepcao: p.slice(0, 6), ajuste, nota: c || k || r ? Math.max(5, Math.min(95, 55 + ajuste * 2)) : null };
}

/** A leitura pelo objetivo: nota de cada pilar (com a frase que é evidência), gatilhos na venda, percepção não verbal. */
export function lerPeloObjetivo(texto: string, objetivo: Objetivo, nv?: NaoVerbal | null): LeituraObjetivo {
  const def = OBJETIVOS[objetivo];
  const fs = frases(texto);
  const nvl = lerNaoVerbal(nv, objetivo);
  const doConsultor = fs.filter((f) => f.quem !== "cliente");
  let gatilhos: LeituraObjetivo["gatilhos"];
  if (objetivo === "venda") {
    const usados = GATILHOS.filter((g) => doConsultor.some((f) => g.re.test(f.t)));
    gatilhos = { usados: usados.map((g) => g.rotulo), faltando: GATILHOS.filter((g) => !usados.includes(g) && g.k !== "escassez" && g.k !== "urgencia").map((g) => ({ rotulo: g.rotulo, exemplo: g.exemplo })) };
  }
  const pilares: PilarLido[] = def.pilares.map((pd) => {
    if (pd.k === "gatilhos") { const n = gatilhos?.usados.length ?? 0; return { k: pd.k, rotulo: pd.rotulo, nota: notaPorEvidencias(n), evidencia: n ? gatilhos!.usados.join(", ") : null, dica: gatilhos?.faltando[0] ? `Use ${gatilhos.faltando[0].rotulo.toLowerCase()}: ${gatilhos.faltando[0].exemplo}` : pd.dica, garantir: pd.garantir }; }
    if (pd.k === "percepcao") return { k: pd.k, rotulo: pd.rotulo, nota: nvl.nota ?? 50, evidencia: nvl.percepcao[0] ?? (nvl.nota == null ? "sem sinais de vídeo/voz ainda" : null), dica: pd.dica, garantir: pd.garantir };
    const alvo = pd.quem === "consultor" ? doConsultor : fs;
    const ev = alvo.filter((f) => pd.re.test(f.t));
    return { k: pd.k, rotulo: pd.rotulo, nota: notaPorEvidencias(ev.length), evidencia: ev.length ? corta(ev[ev.length - 1].t) : null, dica: pd.dica, garantir: pd.garantir };
  });
  const media = Math.round(pilares.reduce((s, x) => s + x.nota, 0) / pilares.length);
  const pior = [...pilares].sort((a, b) => a.nota - b.nota)[0] ?? null;
  return { objetivo, rotulo: def.rotulo, formula: def.formula, pilares, gatilhos, percepcao: nvl.percepcao, ajuste_nao_verbal: nvl.ajuste, nota_objetivo: media, pior };
}

/** Junta a nota do clima da conversa (heurística ou IA) com a dos pilares e o ajuste não verbal. */
export function notaFinal(notaClima: number, lo: LeituraObjetivo): number {
  return Math.max(0, Math.min(100, Math.round(0.45 * notaClima + 0.55 * lo.nota_objetivo + lo.ajuste_nao_verbal)));
}

/** Bloco de instruções para a IA (mesmas regras da heurística). */
export function instrucoesParaIA(objetivo: Objetivo): string {
  const d = OBJETIVOS[objetivo];
  return [
    `OBJETIVO DESTA REUNIÃO: ${d.rotulo} = ${d.formula}. Escala da nota: ${d.nota}.`,
    "Avalie cada pilar de 0 a 100 com a frase da transcrição que é a evidência (ou null) e a próxima fala que o melhora:",
    ...d.pilares.map((p) => `- ${p.k} (${p.rotulo}): ${p.garantir}`),
    ...(objetivo === "venda" ? [`Gatilhos possíveis: ${GATILHOS.map((g) => g.rotulo).join(", ")}. Nunca sugira escassez ou urgência que não sejam reais.`] : []),
    "SINAIS NÃO VERBAIS (rosto e voz, medidos no navegador) vêm como números: use como pistas, sempre em forma de hipótese com a pergunta que confirma; nunca afirme o que a pessoa sente ou pensa.",
    `Inclua no JSON: "pilares": [{"k": "...", "nota": 0-100, "evidencia": "frase ou null", "dica": "1 frase"}], "percepcao": ["até 4 leituras do não verbal + fala"]${objetivo === "venda" ? `, "gatilhos_usados": ["..."]` : ""}.`,
  ].join("\n");
}
