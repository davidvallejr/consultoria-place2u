/**
 * Acompanhamento de contratos PJ (evolução do "Painel Squad ML" para dentro do sistema).
 * Linguagem de contrato entre empresas, nunca de emprego: ocorrência (não feedback), alinhamento de escopo (não 1:1),
 * requisitos técnicos do escopo (não competências do cargo), início do contrato (não "entrada no time"). Ver docs/NOMENCLATURA.md.
 * O foco é a ENTREGA do parceiro: carteira atendida, ocupação, requisitos técnicos, ocorrências e ajustes acordados. Canal é só filtro.
 * Funções puras: a API monta as pessoas, aqui saem os sinais e os insights ("o que precisa de decisão hoje").
 */

/** cinco níveis, do que mais contribui ao que pede ação; as chaves antigas estão no banco, não renomear */
export const STATUS_DEV = {
  potencia: { rotulo: "Referência", tom: "verde", explica: "Entrega acima do acordado e ajuda nas diretrizes e nas melhorias.", exemplo: "Propõe um padrão novo de entrega e outros parceiros passam a usar." },
  completa: { rotulo: "Entrega completa", tom: "verde", explica: "Faz bem tudo o que está no contrato e tem abertura para assumir mais.", exemplo: "Carteira em dia e aceita apoiar um projeto quando convidado." },
  operacional: { rotulo: "Operacional", tom: "verde", explica: "Entrega o combinado e só. O escopo é de execução: é peça firme do time, sem contar com ele para diretrizes e melhorias.", exemplo: "Faz o básico bem feito, no prazo, e não busca nada além do contrato." },
  desenvolvimento: { rotulo: "Entrega com ajustes", tom: "amarelo", explica: "Algo do contrato está fora do acordado, com ajuste combinado e data para conferir.", exemplo: "Atrasou relatórios em duas semanas; novo prazo acordado e conferência marcada." },
  atencao: { rotulo: "Entrega abaixo do acordado", tom: "vermelho", explica: "O contrato não está sendo cumprido e pede ação da liderança agora.", exemplo: "Clientes sem retorno e ajuste anterior vencido sem resultado." },
} as const;
export type StatusDev = keyof typeof STATUS_DEV;

/** para que dá para contar com o parceiro, além da execução do contrato */
export const POSSO_CONTAR = { melhorias: "Diretrizes e melhorias", capacitar: "Capacitar parceiros", cliente_dificil: "Cliente difícil", novos_projetos: "Novos projetos" } as const;
export type PossoContar = keyof typeof POSSO_CONTAR;
/** o Operacional é só execução: nada além do contrato fica marcado */
export const contarCom = (status: StatusDev | null | undefined, marcados: PossoContar[]): PossoContar[] => (status === "operacional" ? [] : [...new Set(marcados)]);

export const TIPOS_REGISTRO = { um_a_um: "Alinhamento de escopo", feedback: "Ocorrência", reconhecimento: "Entrega destacada" } as const;
export type TipoRegistro = keyof typeof TIPOS_REGISTRO;

/** aptidão técnica para ampliar o escopo do contrato (atender consultoria) — chaves guardadas no banco, não renomear */
export const PRONTIDAO = ["Conhecimento técnico", "Comunicação", "Proatividade", "Posicionamento"] as const;
export const NIVEIS_PRONTIDAO = { domina: "Atende", desenvolvimento: "Atende em parte", precisa: "Ainda não atende" } as const;

export type Disc = { D: number; I: number; S: number; C: number };
export type Traco = keyof Disc;
export const DISC: Record<Traco, { nome: string; traco: string }> = {
  D: { nome: "Dominância", traco: "decisão e foco em resultado" },
  I: { nome: "Influência", traco: "pessoas e comunicação" },
  S: { nome: "Estabilidade", traco: "paciência e continuidade" },
  C: { nome: "Conformidade", traco: "análise e precisão" },
};
export function discDominante(d: Disc | null | undefined): { primario: Traco; secundario: Traco; valor: number; forte: boolean } | null {
  if (!d) return null;
  const o = (Object.entries(d) as [Traco, number][]).sort((a, b) => b[1] - a[1]);
  if (!o[0]![1]) return null;
  return { primario: o[0]![0], secundario: o[1]![0], valor: o[0]![1], forte: o[0]![1] >= 40 };
}

/** perfil de cliente × estilo de comunicação (DISC autodeclarado, opcional): para escolher o melhor parceiro para cada cliente */
export const PERFIS_CLIENTE = ["Exigente", "Pouco responsivo", "Ansioso", "Orientado a dados", "Tranquilo"] as const;
export const GUIA_DISC_CLIENTE: Record<Traco, { facil: string[]; atencao: Record<string, string> }> = {
  D: { facil: ["Exigente", "Pouco responsivo"], atencao: { Ansioso: "desacelere e ouça antes de ir direto à solução.", "Orientado a dados": "leve números prontos, não só direção.", Tranquilo: "respeite o ritmo dele, sem atropelar." } },
  I: { facil: ["Tranquilo", "Ansioso"], atencao: { "Orientado a dados": "traga dados concretos, não só relacionamento.", Exigente: "seja direto e objetivo: cobrança pede resposta clara.", "Pouco responsivo": "dê espaço sem sumir; pressão afasta." } },
  S: { facil: ["Ansioso", "Tranquilo"], atencao: { Exigente: "seja mais assertivo; evitar o confronto passa insegurança.", "Pouco responsivo": "crie uma leve urgência para a conversa andar.", "Orientado a dados": "estruture a análise antes da conversa." } },
  C: { facil: ["Orientado a dados", "Exigente"], atencao: { Ansioso: "acrescente acolhimento; só dado soa frio.", "Pouco responsivo": "simplifique a mensagem.", Tranquilo: "não trave em detalhe; mantenha o ritmo." } },
};

/**
 * O estilo pelos dois traços mais fortes (o segundo só entra a partir de 40). Nunca escrever "S dominante": quem lê entende
 * Dominância, que é o D. O segundo traço amplia com quem flui e tira esses perfis da lista de cuidados.
 */
export function lerDisc(d: Disc | null | undefined): { nome: string; tracos: Traco[]; flui: string[]; cuidados: [string, string][] } | null {
  const x = discDominante(d);
  if (!d || !x) return null;
  const segundo = d[x.secundario] >= 40 ? x.secundario : null;
  const flui = [...new Set([...GUIA_DISC_CLIENTE[x.primario].facil, ...(segundo ? GUIA_DISC_CLIENTE[segundo].facil : [])])];
  return {
    nome: segundo ? `${DISC[x.primario].nome}, com ${DISC[segundo].nome}` : DISC[x.primario].nome,
    tracos: segundo ? [x.primario, segundo] : [x.primario], flui,
    cuidados: Object.entries(GUIA_DISC_CLIENTE[x.primario].atencao).filter(([perfil]) => !flui.includes(perfil)),
  };
}

/** requisitos técnicos do escopo contratado, quando o contrato não tem uma matriz escolhida */
export function matrizPadrao(cargo: string | null | undefined): string | null {
  if (!cargo) return null;
  if (["Consultor", "Consultor Especialista", "Supervisor técnico", "Supervisor", "Head"].includes(cargo)) return "Consultor";
  if (["Especialista", "Analista", "Atendimento"].includes(cargo)) return "Analista";
  return null;
}

/** cor da saúde do contrato a partir do arquétipo do Merovíngio */
export type Cor = "verde" | "amarelo" | "vermelho";
export function corDoArquetipo(k: string): Cor {
  if (k === "recuperar" || k === "reconectar") return "vermelho";
  if (k === "cobrar_cliente" || k === "destravar" || k === "estruturar") return "amarelo";
  return "verde";
}

export const LIMIARES_DEV = {
  risco_acima_da_media: 1.3,   // % da carteira em risco acima de 1,3 × a média do grupo
  carteira_minima: 3,          // proporção só conta com 3+ clientes
  ocupacao_cheia: 0.95,
  ocupacao_alta: 0.9,
  ocupacao_folga: 0.7,
  meses_maturidade: 6,         // remanejar para quem tem 6+ meses de casa
  nota_baixa: 2,
  calibracao_pessoas: 3,       // mesma competência baixa em 3+ pessoas = padrão, a supervisão desce
  media_fraca: 3,
  dias_um_a_um: 30,
  dias_avaliacao: 90,
};

export interface PessoaDev {
  id: string; nome: string; cargo: string | null; matriz: string | null; status_dev: StatusDev | null;
  data_entrada: string | null; disc: Disc | null;
  /** atende cliente (consultor): entra nas contas de carteira e 1:1 */
  atende: boolean;
  capacidade: { consultoria: number | null; assessoria: number | null; total: number | null };
  carteira: { consultoria: number; assessoria: number; verde: number; amarelo: number; vermelho: number };
  /** competência → nota atual (última avaliação) */
  notas: Record<string, number>;
  ultima_avaliacao: string | null;
  ultimo_um_a_um: string | null;
  reavaliacoes_vencidas: number;
}
export interface Insight { prioridade: boolean; tipo: string; texto: string; pessoas: string[] }

export const mesesDesde = (de: string | null, hoje: string) =>
  de ? Math.max(0, Math.floor((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / (86_400_000 * 30.44))) : null;
export const diasDesde = (de: string | null, hoje: string) =>
  de ? Math.round((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000) : null;

const total = (p: PessoaDev) => p.carteira.consultoria + p.carteira.assessoria;
/** ocupação: soma das capacidades por tipo; sem elas, a capacidade única; sem nada, null */
export function ocupacao(p: PessoaDev): number | null {
  const porTipo = (p.capacidade.consultoria ?? 0) + (p.capacidade.assessoria ?? 0);
  const cap = porTipo || p.capacidade.total || 0;
  return cap ? total(p) / cap : null;
}
const pct = (x: number) => `${Math.round(x * 100)}%`;
/** até 6 nomes; o resto vira "e mais N" (a lista completa está nos cartões) */
const nomes = (ps: PessoaDev[]) => ps.length <= 6 ? ps.map((p) => p.nome).join(", ") : `${ps.slice(0, 5).map((p) => p.nome).join(", ")} e mais ${ps.length - 5}`;

export function insights(pessoas: PessoaDev[], hoje: string): Insight[] {
  const L = LIMIARES_DEV, out: Insight[] = [];
  const atendem = pessoas.filter((p) => p.atende);

  // 1. risco proporcional da carteira (concentração, não volume)
  const carteiraTotal = atendem.reduce((s, p) => s + total(p), 0);
  const riscoTotal = atendem.reduce((s, p) => s + p.carteira.amarelo + p.carteira.vermelho, 0);
  const media = carteiraTotal ? riscoTotal / carteiraTotal : 0;
  const acima = atendem
    .filter((p) => total(p) >= L.carteira_minima)
    .map((p) => ({ p, r: (p.carteira.amarelo + p.carteira.vermelho) / total(p) }))
    .filter((x) => media > 0 && x.r > media * L.risco_acima_da_media)
    .sort((a, b) => b.r - a.r);
  for (const { p, r } of acima) out.push({ prioridade: true, tipo: "risco", pessoas: [p.id],
    texto: `${p.nome} tem ${pct(r)} da carteira em risco (o time: ${pct(media)}). É concentração, não volume: alinhar o escopo com a empresa parceira e acionar um especialista de apoio.` });

  // 2. ocupação e remanejamento (folga + maturidade)
  const comOcup = atendem.map((p) => ({ p, o: ocupacao(p), m: mesesDesde(p.data_entrada, hoje) })).filter((x) => x.o != null) as { p: PessoaDev; o: number; m: number | null }[];
  for (const x of comOcup.filter((x) => x.o >= L.ocupacao_cheia)) out.push({ prioridade: false, tipo: "capacidade", pessoas: [x.p.id],
    texto: `${x.p.nome} está com ${pct(x.o)} da capacidade. Não direcionar clientes novos para este contrato.` });
  const cheios = comOcup.filter((x) => x.o >= L.ocupacao_alta).sort((a, b) => b.o - a.o);
  if (cheios.length) {
    const s = cheios[0]!;
    const maduro = comOcup.filter((x) => x.o < L.ocupacao_folga && x.m != null && x.m >= L.meses_maturidade).sort((a, b) => a.o - b.o)[0];
    const novo = comOcup.filter((x) => x.o < L.ocupacao_folga && x.m != null && x.m < L.meses_maturidade)[0];
    if (maduro) out.push({ prioridade: true, tipo: "remanejamento", pessoas: [s.p.id, maduro.p.id],
      texto: `Remanejamento possível: ${s.p.nome} está em ${pct(s.o)}; ${maduro.p.nome} tem ${pct(1 - maduro.o)} de folga e ${maduro.m} meses de contrato. Pode absorver 1 ou 2 clientes.` });
    else if (novo) out.push({ prioridade: true, tipo: "remanejamento", pessoas: [s.p.id, novo.p.id],
      texto: `Cuidado ao remanejar: ${s.p.nome} está em ${pct(s.o)}, mas ${novo.p.nome} tem só ${novo.m} ${novo.m === 1 ? "mês" : "meses"} de contrato. Antes de redistribuir carteira, alinhe o escopo com ${s.p.nome}.` });
    else out.push({ prioridade: true, tipo: "remanejamento", pessoas: [s.p.id],
      texto: `${s.p.nome} está em ${pct(s.o)} e ninguém tem folga para absorver. Sinal para ampliar a rede de parceiros ou rever o tipo de cliente da carteira.` });
  }

  // 3. competências: calibração (mesmo gap em várias pessoas) e a mais fraca de cada matriz
  const porMatriz = new Map<string, PessoaDev[]>();
  for (const p of pessoas) if (p.matriz && Object.keys(p.notas).length) porMatriz.set(p.matriz, [...(porMatriz.get(p.matriz) ?? []), p]);
  for (const [matriz, ps] of porMatriz) {
    const comps = [...new Set(ps.flatMap((p) => Object.keys(p.notas)))];
    for (const c of comps) {
      const baixos = ps.filter((p) => p.notas[c] != null && p.notas[c]! <= L.nota_baixa);
      if (baixos.length >= L.calibracao_pessoas) out.push({ prioridade: true, tipo: "calibracao", pessoas: baixos.map((p) => p.id),
        texto: `Sinal de calibração em ${c} (${matriz}): ${baixos.length} pessoas com nota baixa (${nomes(baixos)}). O mesmo gap em vários parceiros é de processo: a coordenação técnica define o padrão de entrega e disponibiliza uma trilha coletiva.` });
    }
    const medias = comps.map((c) => { const ns = ps.map((p) => p.notas[c]).filter((n): n is number => n != null); return { c, m: ns.reduce((a, b) => a + b, 0) / ns.length }; }).sort((a, b) => a.m - b.m);
    const fraca = medias[0];
    if (fraca && fraca.m < L.media_fraca) out.push({ prioridade: false, tipo: "gap", pessoas: ps.map((p) => p.id),
      texto: `Gap da matriz ${matriz}: ${fraca.c} é o requisito mais fraco (média ${fraca.m.toFixed(1)}). Candidato a capacitação aberta aos parceiros.` });
  }

  // 4. cadência: 1:1 atrasado, combinados sem conferir, avaliação velha, DISC pendente
  const semUm = pessoas.filter((p) => p.matriz && (p.ultimo_um_a_um == null || diasDesde(p.ultimo_um_a_um, hoje)! > L.dias_um_a_um));
  if (semUm.length) out.push({ prioridade: semUm.length >= 3, tipo: "um_a_um", pessoas: semUm.map((p) => p.id),
    texto: `${semUm.length} ${semUm.length === 1 ? "parceiro está" : "parceiros estão"} sem alinhamento de escopo há mais de ${L.dias_um_a_um} dias: ${nomes(semUm)}.` });
  const vencidas = pessoas.filter((p) => p.reavaliacoes_vencidas > 0);
  if (vencidas.length) out.push({ prioridade: true, tipo: "reavaliar", pessoas: vencidas.map((p) => p.id),
    texto: `Ajustes acordados com prazo vencido e sem conferir: ${vencidas.map((p) => `${p.nome} (${p.reavaliacoes_vencidas})`).join(", ")}. Sem conferir, a ocorrência não fecha.` });
  const semAval = pessoas.filter((p) => p.matriz && (p.ultima_avaliacao == null || diasDesde(p.ultima_avaliacao, hoje)! > L.dias_avaliacao));
  if (semAval.length) out.push({ prioridade: false, tipo: "avaliacao", pessoas: semAval.map((p) => p.id),
    texto: `${semAval.length} ${semAval.length === 1 ? "parceiro" : "parceiros"} sem conferência dos requisitos técnicos nos últimos ${L.dias_avaliacao} dias: ${nomes(semAval)}.` });
  const semDisc = pessoas.filter((p) => p.matriz && !p.disc);
  if (semDisc.length) out.push({ prioridade: false, tipo: "disc", pessoas: semDisc.map((p) => p.id),
    texto: `Estilo de comunicação (DISC, opcional) não informado por ${nomes(semDisc)}.` });
  const emAtencao = pessoas.filter((p) => p.status_dev === "atencao");
  if (emAtencao.length) out.push({ prioridade: true, tipo: "atencao", pessoas: emAtencao.map((p) => p.id),
    texto: `Entrega abaixo do acordado: ${nomes(emAtencao)}. Registrar a ocorrência, marcar um alinhamento de escopo com a empresa parceira e um ajuste com data para conferir.` });

  return out.sort((a, b) => Number(b.prioridade) - Number(a.prioridade));
}
