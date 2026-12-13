/**
 * Gerador de proposta comercial (página que o closer manda ao cliente depois da reunião).
 * O closer só mexe na HISTÓRIA (abertura + "o que ouvimos" + diagnóstico) e nos VALORES (tabela, condição, entrada,
 * parcelas). O resto — Método P.L.A.C.E, Método CCR, jornada por mês, entregáveis, cases, aceite pelo WhatsApp — sai daqui.
 * Regras puras: nada de banco nem de DOM. Valores em centavos. Saída: um HTML único, sem dependências, pronto para
 * baixar, hospedar ou mandar. Modelo de origem: proposta da Carla (Consultoria Mercado Livre, 10/12/2026).
 */
export const PROPOSTA_VERSAO = "proposta-2026.12";

export type LinhaProduto = "mentoria" | "place-start" | "place-prime" | "assessoria";
export interface CardTexto { titulo: string; texto: string }
export interface MesJornada { rotulo: string; titulo: string; itens: string[]; entrega: string }

export interface DadosProposta {
  /** data da proposta (ISO aaaa-mm-dd) */
  data: string;
  /** fechamento até esta data (ISO); depois vale o valor de tabela */
  validade: string;
  cliente: { nome: string; empresa?: string | null };
  /** quem recebe o aceite; `whatsapp` só dígitos com DDI (5513999999999). Sem número, o cliente escolhe o contato. */
  closer: { nome: string; whatsapp?: string | null };
  produto: { tipo: "consultoria" | "assessoria"; canal: string; meses: number; nome?: string | null; /** produto do catálogo de onde veio (PRODUTOS_VENDA) */ linha?: LinhaProduto | null };
  /** o que está incluso; sem o campo, vale ENTREGAVEIS (propostas antigas); lista vazia esconde o bloco */
  entregaveis?: CardTexto[] | null;
  historia: {
    /** título da capa; `*palavra*` vira destaque laranja */
    titulo: string;
    abertura: string;
    ouvimos: CardTexto[];
    diagnostico: { titulo: string; texto: string; hoje: string[]; depois: string[] };
  };
  valores: {
    tabela_centavos: number;
    final_centavos: number;
    entrada_centavos: number;
    /** "Pix", "Pix ou cartão"… */
    entrada_meio: string;
    parcelas: number;
    /** vencimento da 1ª parcela (ISO); as demais no mesmo dia dos meses seguintes */
    primeira_parcela: string;
    /** opcional: "no cartão", "no boleto"… (vazio = não diz) */
    parcelas_meio?: string | null;
  };
  /** opcional: jornada própria; sem ela, montamos pelo número de meses */
  jornada?: MesJornada[] | null;
  /** some com blocos que não fazem sentido para o cliente */
  mostrar?: { place?: boolean; ccr?: boolean; entregaveis?: boolean; cases?: boolean };
  /** nome da empresa no rodapé (white label) */
  marca?: { nome: string; destaque?: string; cidade?: string } | null;
}

export interface Parcela { n: number; vencimento: string; centavos: number }
export interface Calculo {
  economia_centavos: number;
  restante_centavos: number;
  /** valor da parcela "cheia" (a 1ª absorve os centavos que sobram) */
  parcela_centavos: number;
  cronograma: Parcela[];
  ultima: string;
}

// ─── Formatação ─────────────────────────────────────────────────────────
export const moeda = (c: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: c % 100 ? 2 : 0 }).format((Number(c) || 0) / 100).replace(/ /g, " ");
export const dataBR = (iso: string) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");
const diaMes = (iso: string) => dataBR(iso).slice(0, 5);
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const mesNome = (iso: string) => MESES[Number(iso.slice(5, 7)) - 1] ?? "";
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const reais = (texto: string) => Math.round(Number(String(texto).replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")) * 100) || 0;

/** soma `n` meses a uma data ISO, segurando o dia no fim do mês (31/01 + 1 = 28/02) */
export function somaMeses(iso: string, n: number): string {
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number);
  const alvo = new Date(Date.UTC(a, m - 1 + n, 1));
  const fim = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, fim));
  return alvo.toISOString().slice(0, 10);
}

// ─── Conta ──────────────────────────────────────────────────────────────
export function calcular(v: DadosProposta["valores"]): Calculo {
  const n = Math.max(1, Math.floor(v.parcelas || 1));
  const restante = Math.max(0, v.final_centavos - v.entrada_centavos);
  const base = Math.floor(restante / n), sobra = restante - base * n;
  const cronograma = Array.from({ length: n }, (_, i) => ({ n: i + 1, vencimento: somaMeses(v.primeira_parcela, i), centavos: base + (i === 0 ? sobra : 0) }));
  return { economia_centavos: Math.max(0, v.tabela_centavos - v.final_centavos), restante_centavos: restante, parcela_centavos: base, cronograma, ultima: cronograma.at(-1)!.vencimento };
}

/** o que impede de mandar a proposta (vazio = ok) */
export function validar(d: DadosProposta): string[] {
  const e: string[] = [], v = d.valores;
  if (!d.cliente.nome.trim()) e.push("Falta o nome do cliente.");
  if (!d.historia.titulo.trim()) e.push("Falta o título da capa.");
  if (!(d.produto.meses >= 1)) e.push("O contrato precisa de pelo menos 1 mês.");
  if (!(v.final_centavos > 0)) e.push("Falta o valor da condição.");
  if (v.entrada_centavos < 0 || v.entrada_centavos > v.final_centavos) e.push("A entrada não pode passar do valor da condição.");
  if (!(v.parcelas >= 1)) e.push("Parcelas: pelo menos 1.");
  if (v.tabela_centavos && v.tabela_centavos < v.final_centavos) e.push("O valor de tabela está menor que a condição.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.primeira_parcela)) e.push("Falta a data da 1ª parcela.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.validade)) e.push("Falta a validade da condição.");
  else if (d.validade < d.data) e.push("A validade é anterior à data da proposta.");
  if (d.closer.whatsapp && !/^\d{12,13}$/.test(d.closer.whatsapp)) e.push("WhatsApp do closer: só números, com 55 e DDD (ex.: 5513999999999).");
  return e;
}

// ─── Conteúdo fixo do Método ────────────────────────────────────────────
export const PLACE = [
  { l: "P", t: "Pesquisa", x: "Validar o terreno antes de investir: demanda real, concorrência, faixa de preço e oportunidades de cada produto.", p: "saber quais produtos merecem estoque e anúncio." },
  { l: "L", t: "Layout", x: "Anúncio otimizado para busca e conversão: título, descrição, fotos, ficha técnica e variações.", p: "o padrão de anúncio que você vai replicar na loja toda." },
  { l: "A", t: "Aceleração", x: "Tráfego estratégico com Ads, ofertas e cupons, com controle de retorno.", p: "visitas qualificadas sem queimar margem." },
  { l: "C", t: "Coleta", x: "Leitura dos dados: visitas, conversão, custo por venda e retorno dos Ads.", p: "separar campeões de perdedores com número, não com feeling." },
  { l: "E", t: "Escala", x: "Mais verba e mais estoque nos vencedores, com a fórmula replicada em variações e kits.", p: "a próxima compra concentrada no que gira." },
];
export const CCR = [
  { t: "Diagnóstico", x: "Entender o problema real da sua operação." },
  { t: "Conflito cognitivo", x: "Questionar o que se faz hoje e abrir espaço para o novo." },
  { t: "Resolução", x: "Estruturar a solução e o plano de ação." },
  { t: "Planejamento", x: "Desenhar a estratégia sob medida para a sua loja." },
  { t: "Iniciativas", x: "Executar na prática, com tarefa e prazo." },
  { t: "Rumo ao sucesso", x: "Medir, ajustar e repetir até virar rotina." },
];
export const ENTREGAVEIS = [
  ["◎ Mentor 1:1", "Consultor dedicado à sua operação, até 6h por mês."],
  ["◉ Mesa Estratégica", "Sessões com diretores e especialistas da Place2u."],
  ["✓ Painel de Tarefas", "Ações priorizadas, com prazo e responsável."],
  ["✆ Grupo de WhatsApp", "Canal direto com CS, consultor e líder do projeto."],
  ["▶ 24h de aulas gravadas", "Anúncio, operação e Ads no seu ritmo."],
  ["⊕ Comunidade", "Networking com donos de operação no mesmo desafio."],
  ["↗ KPIs e metas", "Evolução da conta acompanhada continuamente."],
];
export const INCLUI_PADRAO: CardTexto[] = ENTREGAVEIS.map(([titulo, texto]) => ({ titulo: titulo!, texto: texto! }));
/** só cases já usados em propostas reais da Place2u — não inventar número */
export const CASES = [
  ["< 30 dias", "Karol Criativa teve os primeiros pedidos em menos de 30 dias de consultoria."],
  ["2x", "Rafael Abreu mais que dobrou faturamento e pedidos em cerca de 1 mês de consultoria."],
  ["R$ 65 mil", "Space Print chegou a R$ 65 mil no 3º mês de consultoria, saindo de praticamente zero."],
];

const FASES: MesJornada[] = [
  { rotulo: "", titulo: "🔎 Pesquisa + 🎨 Layout", itens: ["Diagnóstico da conta e dos anúncios atuais", "Pesquisa de demanda e preço dos produtos", "Padrão de anúncio: título, fotos, ficha técnica e variações", "Reestruturação dos anúncios prioritários"], entrega: "loja organizada e padrão de anúncio definido" },
  { rotulo: "", titulo: "🚀 Aceleração + 📊 Coleta", itens: ["Ads nos anúncios prontos para converter", "Ofertas e cupons calculados sem comer a margem", "Leitura semanal de visitas, conversão e retorno", "Ranking dos produtos: campeões, promessas e cortes"], entrega: "campeões definidos com dados" },
  { rotulo: "", titulo: "📈 Escala", itens: ["Plano de recompra concentrado nos campeões", "Variações e kits dos produtos que giram", "Rotina semanal escrita para você tocar sozinho(a)", "Plano dos próximos 90 dias"], entrega: "operação estruturada e plano de crescimento" },
];

/** jornada padrão pelo número de meses, com o nome do mês a partir da data da proposta */
export function jornadaPadrao(meses: number, inicio: string): MesJornada[] {
  const m = Math.max(1, Math.floor(meses));
  const rot = (de: number, ate = de) => {
    const a = cap(mesNome(somaMeses(inicio, de - 1))), b = cap(mesNome(somaMeses(inicio, ate - 1)));
    return de === ate ? `Mês ${de} · ${a}` : `Meses ${de} a ${ate} · ${a} a ${b}`;
  };
  if (m === 1) return [{ rotulo: rot(1), titulo: "🔎 Pesquisa · 🎨 Layout · 🚀 Aceleração", itens: [...FASES[0].itens.slice(0, 3), FASES[1].itens[0]], entrega: "loja organizada, anúncios prioritários prontos e Ads no ar" }];
  if (m === 2) return [{ ...FASES[0], rotulo: rot(1) }, { ...FASES[1], titulo: "🚀 Aceleração · 📊 Coleta · 📈 Escala", itens: [FASES[1].itens[0], FASES[1].itens[3], FASES[2].itens[0], FASES[2].itens[2]], entrega: "campeões definidos e plano de recompra", rotulo: rot(2) }];
  return [{ ...FASES[0], rotulo: rot(1) }, { ...FASES[1], rotulo: rot(2) }, { ...FASES[2], rotulo: rot(3, m) }];
}

// ─── Textos derivados ───────────────────────────────────────────────────
export function nomeProduto(d: DadosProposta) {
  return d.produto.nome?.trim() || `${d.produto.tipo === "assessoria" ? "Assessoria" : "Consultoria"} ${d.produto.canal}`;
}
const primeiroNome = (n: string) => n.trim().split(/\s+/)[0] ?? "";
const linhaCondicao = (d: DadosProposta, c: Calculo) => {
  const v = d.valores;
  const parc = c.cronograma.length === 1 ? moeda(c.cronograma[0].centavos) : `${c.cronograma.length}x de ${moeda(c.parcela_centavos)}`;
  return v.entrada_centavos > 0 ? `${moeda(v.entrada_centavos)} de entrada + ${parc}` : parc;
};

export function mensagemAceite(d: DadosProposta, nome: string, quando: string): string {
  const c = calcular(d.valores), v = d.valores;
  const parc = `${c.cronograma.length}x sem juros de ${moeda(c.parcela_centavos)}${v.parcelas_meio ? ` ${v.parcelas_meio}` : ""} a partir de ${diaMes(v.primeira_parcela)}`;
  return `Olá, ${primeiroNome(d.closer.nome)}! Aqui é ${nome}. Li a proposta e ACEITO a ${nomeProduto(d)} de ${d.produto.meses} ${d.produto.meses === 1 ? "mês" : "meses"} na condição especial: ${moeda(v.final_centavos)}${v.entrada_centavos ? `, com entrada de ${moeda(v.entrada_centavos)} via ${v.entrada_meio}` : ""} e ${parc}. Aceite feito em ${quando}. Pode me mandar os dados para o pagamento?`;
}

/** resumo curto para o closer mandar junto com o link */
export function resumoWhatsApp(d: DadosProposta): string {
  const c = calcular(d.valores);
  return [
    `${primeiroNome(d.cliente.nome)}, segue a sua proposta 🎄`,
    `São ${d.produto.meses} ${d.produto.meses === 1 ? "mês" : "meses"} de ${nomeProduto(d)} com o Método Place.`,
    `Na condição especial fica em *${linhaCondicao(d, c)}*${d.valores.tabela_centavos > d.valores.final_centavos ? ` (de ${moeda(d.valores.tabela_centavos)} por ${moeda(d.valores.final_centavos)})` : ""}.`,
    `Vale até ${dataBR(d.validade)}. O botão de aceite está no fim da página 👇`,
  ].join("\n");
}

// ─── HTML ───────────────────────────────────────────────────────────────
export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
/** `*texto*` vira destaque laranja (o resto é escapado) */
export const destaque = (s: string) => esc(s).replace(/\*([^*]+)\*/g, "<em>$1</em>");

export interface OpcoesRender {
  /** tela da reunião comercial: o investimento sobe para logo depois da capa e a barra fixa some */
  pagamentoPrimeiro?: boolean;
}

export function renderPropostaHTML(d: DadosProposta, opc: OpcoesRender = {}): string {
  const c = calcular(d.valores), v = d.valores, mostrar = { place: true, ccr: true, entregaveis: true, cases: true, ...(d.mostrar ?? {}) };
  const produto = nomeProduto(d), meses = `${d.produto.meses} ${d.produto.meses === 1 ? "mês" : "meses"}`;
  const inclui = (d.entregaveis ?? INCLUI_PADRAO).filter((x) => x.titulo.trim());
  const marca = d.marca ?? { nome: "Place", destaque: "2u", cidade: "Praia Grande, SP" };
  const jornada = d.jornada?.length ? d.jornada : jornadaPadrao(d.produto.meses, d.data);
  const n = c.cronograma.length, prim = c.cronograma[0];
  const condicao = linhaCondicao(d, c);
  const tem = v.tabela_centavos > v.final_centavos;
  const chave = `aceite_${PROPOSTA_VERSAO}_${d.cliente.nome}_${d.data}`.replace(/\W+/g, "_");
  const wa = d.closer.whatsapp ? `https://wa.me/${d.closer.whatsapp}?text=` : "https://wa.me/?text=";
  const ouv = d.historia.ouvimos.filter((o) => o.titulo.trim() || o.texto.trim());
  const sec = (s: string) => `<section>${s}</section>`;
  const linhaParc = n === 1
    ? `<div class="row"><div class="d">${diaMes(prim.vencimento)}</div><div class="t">Parcela única${v.parcelas_meio ? `<small>${esc(v.parcelas_meio)}</small>` : ""}</div><div class="v">${moeda(prim.centavos)}</div></div>`
    : `<div class="row"><div class="d">${diaMes(prim.vencimento)}</div><div class="t">1ª de ${n} parcelas sem juros${v.parcelas_meio ? ` ${esc(v.parcelas_meio)}` : ""}<small>e as demais todo dia ${prim.vencimento.slice(8, 10)}, até ${mesNome(c.ultima)} de ${c.ultima.slice(0, 4)}${prim.centavos !== c.parcela_centavos ? ` · a 1ª sai ${moeda(prim.centavos)} pelos centavos` : ""}</small></div><div class="v">${n}x ${moeda(c.parcela_centavos)}</div></div>`;

  const aceiteTexto = `Li a proposta e aceito a ${esc(produto)} de ${meses} por ${moeda(v.final_centavos)}${v.entrada_centavos ? `: entrada de ${moeda(v.entrada_centavos)} via ${esc(v.entrada_meio)} e` : ","} ${n === 1 ? "parcela única" : `${n}x sem juros de ${moeda(c.parcela_centavos)}`} a partir de ${diaMes(v.primeira_parcela)}.`;
  const cfg = { chave, wa, msg: mensagemAceite(d, "{NOME}", "{QUANDO}"), closer: primeiroNome(d.closer.nome) };

  const investimento = `<section id="investimento">
  <div class="eyebrow">Investimento · condição especial</div>
  <h2>${v.entrada_centavos ? "Uma entrada no aceite. " : ""}<em>${n === 1 ? "Pagamento único." : `Parcelas de ${moeda(c.parcela_centavos)}.`}</em></h2>
  <div class="price" style="margin-top:14px">
    <div class="k">${esc(produto)} · ${meses} · Método Place${mostrar.ccr ? " + CCR" : ""}</div>
    ${tem ? `<div class="was"><span class="strike">De ${moeda(v.tabela_centavos)}</span></div>` : ""}
    <div class="big">${moeda(v.final_centavos)}</div>
    ${tem ? `<div class="save">Economia de ${moeda(c.economia_centavos)} para quem fechar até ${diaMes(d.validade)}</div>` : ""}
    <div class="tl">
      ${v.entrada_centavos ? `<div class="row"><div class="d">No aceite</div><div class="t">Entrada via ${esc(v.entrada_meio)}<small>libera o onboarding</small></div><div class="v">${moeda(v.entrada_centavos)}</div></div>` : ""}
      ${linhaParc}
    </div>
    <div class="sum"><span>Total</span><span>${v.entrada_centavos ? `${moeda(v.entrada_centavos)} + ${moeda(c.restante_centavos)} = ` : ""}${moeda(v.final_centavos)}</span></div>
    <div class="dead">⏳ Condição válida para fechamento até ${dataBR(d.validade)}.${tem ? " Depois disso, vale o valor de tabela." : ""}</div>
  </div>
</section>`;

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="${PROPOSTA_VERSAO}">
<title>Proposta · ${esc(produto)} · ${esc(d.cliente.nome)}</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>${CSS}</style>
</head>
<body>
<div class="wrap">
<div class="top"><div class="logo">${esc(marca.nome)}<b>${esc(marca.destaque ?? "")}</b></div><div class="tag">Proposta · condição especial<br>${esc(produto)}</div></div>
<h1>${destaque(d.historia.titulo)}</h1>
<p class="lead">${esc(d.historia.abertura)}</p>
<div class="card hot">
  <div class="k" style="color:#fff">Condição especial · fechamento até ${diaMes(d.validade)}</div>
  <div class="v">${esc(condicao)}</div>
  <div class="s">${tem ? `<span class="strike">De ${moeda(v.tabela_centavos)}</span> por <b>${moeda(v.final_centavos)}</b> · você economiza ${moeda(c.economia_centavos)}` : `Total de <b>${moeda(v.final_centavos)}</b>`}</div>
</div>
${opc.pagamentoPrimeiro ? investimento : ""}
${ouv.length ? sec(`<div class="eyebrow">O que ouvimos de você</div><h2>Esta proposta parte da sua conversa com ${esc(primeiroNome(d.closer.nome) || "a gente")}.</h2><div class="grid g2" style="margin-top:14px">${ouv.map((o) => `<div class="card"><div class="k">${esc(o.titulo)}</div><p>${esc(o.texto)}</p></div>`).join("")}</div>`) : ""}
${d.historia.diagnostico.titulo.trim() ? sec(`<div class="eyebrow">O diagnóstico</div><h2>${destaque(d.historia.diagnostico.titulo)}</h2><p class="sub">${esc(d.historia.diagnostico.texto)}</p><div class="vs"><div class="card a"><h4>Como está hoje</h4><ul>${d.historia.diagnostico.hoje.filter(Boolean).map((x) => `<li>✕ ${esc(x)}</li>`).join("")}</ul></div><div class="card b"><h4>Como fica com o Método Place</h4><ul>${d.historia.diagnostico.depois.filter(Boolean).map((x) => `<li>✓ ${esc(x)}</li>`).join("")}</ul></div></div>`) : ""}
${mostrar.place ? sec(`<div class="eyebrow">Método P.L.A.C.E</div><h2>O <em>que</em> a gente faz na sua loja.</h2><p class="sub">Cinco etapas em ciclo. Cada uma destrava a próxima, e nenhuma verba de Ads entra antes de o anúncio estar pronto para converter.</p><div class="place">${PLACE.map((p) => `<div class="card step"><div class="L">${p.l}</div><div><h4>${p.t}</h4><p>${p.x}</p><div class="for">Para você: ${p.p}</div></div></div>`).join("")}</div>`) : ""}
${mostrar.ccr ? sec(`<div class="eyebrow">Método CCR</div><h2>O <em>como</em> você aprende.</h2><p class="sub">O CCR é a forma como a Place2u ensina: cada tema passa por estas 6 etapas, até virar rotina sua.</p><div class="ccr">${CCR.map((x, i) => `<div class="card"><div class="n">0${i + 1}</div><h4>${x.t}</h4><p>${x.x}</p></div>`).join("")}</div>`) : ""}
${sec(`<div class="eyebrow">A jornada · ${meses}</div><h2>Do diagnóstico à <em>escala</em>.</h2><div class="grid months" style="margin-top:14px">${jornada.map((m) => `<div class="card"><div class="m">${esc(m.rotulo)}</div><h4>${esc(m.titulo)}</h4><ul>${m.itens.map((i) => `<li>${esc(i)}</li>`).join("")}</ul><div class="out">Entrega: ${esc(m.entrega)}</div></div>`).join("")}</div>`)}
${mostrar.entregaveis && inclui.length ? sec(`<div class="eyebrow">O que está incluso</div><h2>${inclui.length} ${inclui.length === 1 ? "entregável" : "entregáveis"}. 1 ${d.produto.linha === "mentoria" ? "mentoria" : d.produto.tipo === "assessoria" ? "assessoria" : "consultoria"} completa.</h2><div class="grid g3 deliv" style="margin-top:14px">${inclui.map((x) => `<div class="card"><h4>${esc(x.titulo)}</h4><p>${esc(x.texto)}</p></div>`).join("")}</div>`) : ""}
${mostrar.cases ? sec(`<div class="eyebrow">Quem já percorreu esse caminho</div><div class="grid g3 case" style="margin-top:10px">${CASES.map(([b, x]) => `<div class="card"><b>${esc(b)}</b><p>${esc(x)}</p></div>`).join("")}</div>`) : ""}
${opc.pagamentoPrimeiro ? "" : investimento}
<section id="aceite">
  <div class="eyebrow">Aceite da proposta</div>
  <h2>Pronto(a) para começar?</h2>
  <div class="card aceite">
    <p style="color:#C9D1E3;font-size:14px">Ao confirmar, a mensagem de aceite abre no seu WhatsApp. Envie para ${esc(primeiroNome(d.closer.nome) || "a gente")} e você recebe os dados para o pagamento.</p>
    <label for="nome">Nome completo</label>
    <input type="text" id="nome" placeholder="Seu nome completo" value="${esc(d.cliente.nome)}" autocomplete="name">
    <label class="chk"><input type="checkbox" id="ok"> <span>${aceiteTexto}</span></label>
    <button class="btn" id="aceitar" disabled>✓ Aceitar proposta</button>
    <div class="okbox" id="okbox"><h4>Aceite registrado 🎉</h4><p id="oktxt"></p><a class="btn ghost" id="wa2" href="#" target="_blank" rel="noopener">Abrir o WhatsApp de novo</a></div>
  </div>
</section>
<div class="foot">Proposta preparada pela ${esc(marca.nome)}${esc(marca.destaque ?? "")} para ${esc(d.cliente.nome)}${d.cliente.empresa ? ` · ${esc(d.cliente.empresa)}` : ""} · ${dataBR(d.data)}<br>${esc(marca.nome)}${esc(marca.destaque ?? "")}${marca.cidade ? ` · ${esc(marca.cidade)}` : ""}</div>
</div>
${opc.pagamentoPrimeiro ? "" : `<div class="sticky"><div class="in"><div class="p"><b>${esc(condicao)}</b><br>Condição até ${diaMes(d.validade)}</div><a href="#aceite">Aceitar</a></div></div>`}
<script>(function(){var C=${JSON.stringify(cfg).replace(/</g, "\\u003c")};
var nome=document.getElementById('nome'),ok=document.getElementById('ok'),btn=document.getElementById('aceitar'),box=document.getElementById('okbox'),txt=document.getElementById('oktxt'),wa2=document.getElementById('wa2');
function upd(){btn.disabled=!(ok.checked&&nome.value.trim().length>2);}nome.addEventListener('input',upd);ok.addEventListener('change',upd);
function link(n,q){return C.wa+encodeURIComponent(C.msg.replace('{NOME}',n).replace('{QUANDO}',q));}
function show(n,q){txt.textContent=n+', seu aceite foi registrado em '+q+'. Se o WhatsApp não abriu, toque no botão abaixo e envie a mensagem'+(C.closer?' para '+C.closer:'')+'.';wa2.href=link(n,q);box.style.display='block';btn.style.display='none';}
btn.addEventListener('click',function(){var n=nome.value.trim(),d=new Date(),q=d.toLocaleDateString('pt-BR')+' às '+d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});try{localStorage.setItem(C.chave,JSON.stringify({n:n,q:q}));}catch(e){}show(n,q);window.open(link(n,q),'_blank','noopener');});
try{var s=JSON.parse(localStorage.getItem(C.chave)||'null');if(s){ok.checked=true;nome.value=s.n;show(s.n,s.q);}}catch(e){}})();</script>
</body>
</html>`;
}

export const CSS = `*{box-sizing:border-box;margin:0;padding:0}
:root{--bg:#0B1020;--card:#141B2E;--line:#243050;--txt:#E8ECF5;--mut:#9AA6C0;--or:#FF6A00;--or2:#FFB27A;--ok:#2BD38A}
html{scroll-behavior:smooth}body{background:var(--bg);color:var(--txt);font-family:Inter,system-ui,sans-serif;font-size:15px;line-height:1.55}
.wrap{max-width:760px;margin:0 auto;padding:22px 18px 120px}
.top{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:26px}
.logo{font-weight:800;font-size:18px}.logo b{color:var(--or)}
.tag{font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:var(--mut);text-align:right}
h1{font-size:clamp(27px,6.4vw,40px);line-height:1.1;font-weight:800;letter-spacing:-.02em}
h1 em,h2 em{font-style:normal;color:var(--or)}
h2{font-size:clamp(21px,4.8vw,27px);line-height:1.2;font-weight:800;letter-spacing:-.01em;margin-bottom:8px}
.lead{color:var(--mut);margin-top:14px;font-size:16px;white-space:pre-line}
.eyebrow{font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:var(--or);font-weight:700;margin-bottom:8px}
.sub{color:var(--mut);margin-bottom:16px}section{margin-top:44px}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px}
.grid{display:grid;gap:10px}.g2{grid-template-columns:repeat(auto-fit,minmax(200px,1fr))}.g3{grid-template-columns:repeat(auto-fit,minmax(170px,1fr))}
.hot{background:linear-gradient(135deg,#FF6A00,#C9521A);border:none;color:#fff;margin-top:22px}
.hot .k{font-size:11px;letter-spacing:.14em;text-transform:uppercase;opacity:.85;font-weight:700}
.hot .v{font-size:30px;font-weight:800;line-height:1.15;margin-top:6px}.hot .s{margin-top:6px;font-size:14px;opacity:.92}
.strike{text-decoration:line-through;opacity:.75}
.k{font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--or2);font-weight:700;margin-bottom:6px}
.card p{color:#C9D1E3;font-size:14px}
.vs{display:grid;grid-template-columns:1fr 1fr;gap:10px}@media(max-width:560px){.vs{grid-template-columns:1fr}}
.vs ul{list-style:none}.vs li{font-size:14px;padding:7px 0;border-top:1px solid var(--line);color:#C9D1E3}.vs li:first-child{border-top:none}
.vs .b{border-color:var(--or)}.vs h4{font-size:13px;margin-bottom:6px}.vs .a h4{color:var(--mut)}.vs .b h4{color:var(--or)}
.place{display:grid;gap:8px}.step{display:flex;gap:14px;align-items:flex-start}
.L{flex:0 0 48px;height:48px;border-radius:12px;background:var(--or);color:#fff;font-weight:800;font-size:24px;display:flex;align-items:center;justify-content:center}
.step h4{font-size:15px}.step p{font-size:14px;color:#C9D1E3}.step .for{font-size:12px;color:var(--or2);margin-top:4px;font-weight:600}
.ccr{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}.ccr .card{padding:14px}
.ccr .n{font-size:12px;color:var(--or);font-weight:800}.ccr h4{font-size:14px;margin:4px 0}
.months .card{border-left:3px solid var(--or)}.months .m{font-size:12px;color:var(--or);font-weight:800;letter-spacing:.08em;text-transform:uppercase}
.months h4{font-size:16px;margin:4px 0 6px}.months ul{list-style:none}
.months li{font-size:14px;color:#C9D1E3;padding:3px 0 3px 18px;position:relative}.months li:before{content:"→";position:absolute;left:0;color:var(--or)}
.months .out{margin-top:8px;font-size:13px;font-weight:600;color:var(--or2)}
.deliv h4{font-size:14px;margin-bottom:4px}.case b{font-size:24px;color:var(--or);display:block;font-weight:800}
.price{background:var(--card);border:2px solid var(--or);border-radius:20px;padding:20px}
.big{font-size:clamp(30px,8vw,44px);font-weight:800;line-height:1}.was{color:var(--mut);font-size:16px}
.save{display:inline-block;background:rgba(43,211,138,.12);color:var(--ok);font-weight:700;font-size:13px;padding:5px 10px;border-radius:99px;margin-top:10px}
.tl{margin-top:18px;display:grid;gap:8px}
.tl .row{display:flex;gap:12px;align-items:center;background:#0F1528;border:1px solid var(--line);border-radius:12px;padding:12px}
.tl .d{flex:0 0 74px;font-weight:800;color:var(--or);font-size:14px}.tl .t{flex:1;font-size:14px}.tl .t small{display:block;color:var(--mut);font-size:12px}
.tl .v{font-weight:800;font-size:17px;white-space:nowrap}
.sum{display:flex;justify-content:space-between;gap:10px;margin-top:12px;padding-top:12px;border-top:1px dashed var(--line);font-weight:700}
.dead{margin-top:14px;font-size:13px;color:var(--or2);font-weight:600}
.aceite{background:linear-gradient(180deg,#141B2E,#1A1208);border:1px solid var(--or)}
label{display:block;font-size:13px;color:var(--mut);margin:12px 0 6px}
input[type=text]{width:100%;padding:13px 14px;border-radius:12px;border:1px solid var(--line);background:#0B1020;color:var(--txt);font:inherit;font-size:16px}
input[type=text]:focus{outline:2px solid var(--or);border-color:transparent}
.chk{display:flex;gap:10px;align-items:flex-start;margin-top:14px;font-size:14px;color:#C9D1E3;cursor:pointer}
.chk input{margin-top:4px;width:18px;height:18px;accent-color:var(--or);flex:0 0 18px}
.btn{display:block;width:100%;margin-top:16px;padding:16px;border:none;border-radius:14px;background:var(--or);color:#fff;font:inherit;font-weight:800;font-size:17px;cursor:pointer;text-align:center;text-decoration:none}
.btn:disabled{opacity:.4;cursor:not-allowed}.btn.ghost{background:transparent;border:1px solid var(--or);color:var(--or);font-size:15px;padding:13px}
.okbox{display:none;margin-top:16px;padding:16px;border-radius:14px;background:rgba(43,211,138,.1);border:1px solid var(--ok)}
.okbox h4{color:var(--ok);font-size:16px;margin-bottom:6px}.okbox p{font-size:14px;color:#C9D1E3}
.sticky{position:fixed;left:0;right:0;bottom:0;background:rgba(11,16,32,.96);backdrop-filter:blur(8px);border-top:1px solid var(--line);padding:10px 16px;z-index:9}
.sticky .in{max-width:760px;margin:0 auto;display:flex;align-items:center;gap:12px}
.sticky .p{flex:1;font-size:13px;color:var(--mut);line-height:1.3}.sticky .p b{color:var(--txt);font-size:15px}
.sticky a{flex:0 0 auto;background:var(--or);color:#fff;text-decoration:none;font-weight:800;padding:12px 18px;border-radius:12px;font-size:15px}
.foot{margin-top:40px;font-size:12px;color:var(--mut);text-align:center}`;

/** a proposta da Carla (10/12/2026) — ponto de partida do gerador */
export function exemploCarla(): DadosProposta {
  return {
    data: "2026-12-10", validade: "2026-12-13",
    cliente: { nome: "Carla" },
    closer: { nome: "Ricardo", whatsapp: null },
    produto: { tipo: "consultoria", canal: "Mercado Livre", meses: 3 },
    historia: {
      titulo: "Carla, dezembro é o mês de *organizar a casa*. Janeiro é o mês de crescer.",
      abertura: "Você já vende, já passou de 100 vendas e já está testando anúncios. Agora é hora de transformar teste em método: saber quais modelos girar, como montar o anúncio que o Mercado Livre entrega e onde colocar o próximo real de estoque. São 3 meses de consultoria, com você aprendendo e aplicando junto com a gente.",
      ouvimos: [
        { titulo: "Quem é você", texto: "Trabalha com revenda há bastante tempo e entrou nos marketplaces há pouco. Experiência de comércio você já tem." },
        { titulo: "Onde está", texto: "Pouco mais de 100 vendas no Mercado Livre, anúncios em teste e compras de cerca de 10 unidades por modelo." },
        { titulo: "O que quer", texto: "Ampliar a operação e aprender a organizar e estruturar os anúncios para crescer nos canais digitais." },
        { titulo: "Quando", texto: "Agora. Usar dezembro para estruturar o negócio e entrar no próximo ano com a operação pronta." },
      ],
      diagnostico: {
        titulo: "Comprar 10 de cada é um bom começo. *Agora é hora de escolher.*",
        texto: "Testar muitos modelos com pouco estoque é o jeito certo de começar. O próximo passo é ler os dados desse teste e decidir: o que recomprar, o que reposicionar e o que tirar da loja.",
        hoje: ["Estoque espalhado em muitos modelos", "Anúncios ainda em fase de teste", "Decisão de compra pelo feeling", "Aprendendo sozinha, por tentativa"],
        depois: ["Modelos campeões definidos por dados", "Anúncios padronizados para busca e conversão", "Recompra concentrada no que gira", "Você dominando o processo, com mentor ao lado"],
      },
    },
    valores: { tabela_centavos: 760000, final_centavos: 520000, entrada_centavos: 120000, entrada_meio: "Pix", parcelas: 10, primeira_parcela: "2026-12-25", parcelas_meio: null },
  };
}

// ─── Produtos configurados (tela da reunião comercial) ──────────────────
/** produto + condição, sem datas: o closer escolhe na reunião e a proposta se monta na tela */
export interface ProdutoConfig {
  id: string;
  rotulo: string;
  produto: DadosProposta["produto"];
  valores: Omit<DadosProposta["valores"], "primeira_parcela">;
  mostrar?: DadosProposta["mostrar"];
  entregaveis?: DadosProposta["entregaveis"];
}

/**
 * Os quatro produtos da casa. Preço, duração e o que inclui são editados pela gestão na tela (e valem para todos).
 * Aqui fica só o que já estava documentado: o que falta aparece como "falta" e a proposta não sai sem isso.
 */
export interface ProdutoVenda { id: LinhaProduto; nome: string; resumo: string; /** 0 = a definir */ meses: number; tabela_centavos: number; final_centavos: number; entrada_centavos: number; parcelas: number; inclui: CardTexto[] }
export const PRODUTOS_VENDA: ProdutoVenda[] = [
  { id: "mentoria", nome: "Mentoria", resumo: "", meses: 0, tabela_centavos: 0, final_centavos: 0, entrada_centavos: 0, parcelas: 1, inclui: [] },
  { id: "place-start", nome: "Consultoria Place Start", resumo: "", meses: 0, tabela_centavos: 0, final_centavos: 0, entrada_centavos: 0, parcelas: 1, inclui: [] },
  { id: "place-prime", nome: "Consultoria Place Prime", resumo: "Consultoria ao vivo: o cliente executa com a gente e o método vira dele.", meses: 5, tabela_centavos: 999700, final_centavos: 866666, entrada_centavos: 0, parcelas: 10, inclui: INCLUI_PADRAO },
  { id: "assessoria", nome: "Assessoria", resumo: "A gente executa a operação do cliente no marketplace.", meses: 3, tabela_centavos: 0, final_centavos: 0, entrada_centavos: 0, parcelas: 10, inclui: [
    { titulo: "Primeiros cadastros", texto: "De 12 a 20 anúncios feitos pela nossa equipe." }, { titulo: "Ads", texto: "Campanhas criadas e acompanhadas por nós." }, { titulo: "Otimização", texto: "Melhoria contínua dos anúncios." },
    { titulo: "Gestão e reputação", texto: "Cuidado com a saúde da conta." }, { titulo: "Reunião gravada e plano", texto: "Alinhamento com tarefas e prazos." }, { titulo: "Suporte", texto: "Canal direto com a equipe." } ] },
];
/** o que ainda impede de vender este produto */
export const faltaNoProduto = (p: ProdutoVenda) => [...(p.final_centavos > 0 ? [] : ["preço"]), ...(p.meses >= 1 ? [] : ["duração"]), ...(p.inclui.length ? [] : ["o que inclui"])];
/** catálogo da casa = padrão + o que a gestão editou */
export const juntarProdutos = (edicoes: Partial<Record<LinhaProduto, Partial<ProdutoVenda>>> | null | undefined): ProdutoVenda[] => PRODUTOS_VENDA.map((p) => ({ ...p, ...(edicoes?.[p.id] ?? {}), id: p.id }));
/** escolhe um produto do catálogo; mantém a história, o cliente, o canal e as datas */
export function escolherProduto(d: DadosProposta, p: ProdutoVenda): DadosProposta {
  return { ...d, produto: { tipo: p.id === "assessoria" ? "assessoria" : "consultoria", canal: d.produto.canal, meses: p.meses, nome: p.nome, linha: p.id }, entregaveis: p.inclui,
    valores: { ...d.valores, tabela_centavos: p.tabela_centavos, final_centavos: p.final_centavos, entrada_centavos: p.entrada_centavos, parcelas: p.parcelas } };
}

/** condições já usadas em propostas reais (dez/2026) — a equipe salva as suas pela tela */
export const PRODUTOS_INICIAIS: ProdutoConfig[] = [
  { id: "consultoria-ml-3m-natal", rotulo: "Consultoria ML · 3 meses · Natal", produto: { tipo: "consultoria", canal: "Mercado Livre", meses: 3 },
    valores: { tabela_centavos: 760000, final_centavos: 520000, entrada_centavos: 120000, entrada_meio: "Pix", parcelas: 10, parcelas_meio: null } },
  { id: "place-prime-5m-natal", rotulo: "Place Prime · 5 meses · Natal", produto: { tipo: "consultoria", canal: "Mercado Livre", meses: 5, nome: "Consultoria Place Prime" },
    valores: { tabela_centavos: 999700, final_centavos: 866666, entrada_centavos: 0, entrada_meio: "Pix", parcelas: 10, parcelas_meio: null } },
];

/** troca produto e condição; mantém a história, o cliente e as datas */
export function aplicarProduto(d: DadosProposta, p: ProdutoConfig): DadosProposta {
  return { ...d, produto: { ...p.produto }, valores: { ...p.valores, primeira_parcela: d.valores.primeira_parcela }, mostrar: p.mostrar ? { ...p.mostrar } : d.mostrar, entregaveis: p.entregaveis };
}

/** a configuração atual vira um produto reutilizável */
export function comoProduto(d: DadosProposta, rotulo: string): ProdutoConfig {
  const { primeira_parcela: _, ...valores } = d.valores;
  const id = `${rotulo}`.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "produto";
  return { id, rotulo: rotulo.trim() || nomeProduto(d), produto: { ...d.produto }, valores, mostrar: d.mostrar ?? undefined, entregaveis: d.entregaveis ?? undefined };
}

// ─── Proposta da reunião (card da reunião + aba Proposta da sala) ───────
/** o que a reunião sabe do cliente: ficha do CRM (valores já em texto), plano do copiloto e quem conduziu */
export interface InfoReuniao {
  nome: string;
  empresa?: string | null;
  closer: string;
  /** chave da ficha (dor, objetivos, nicho…) → texto */
  ficha: Record<string, string | null | undefined>;
  /** itens do plano montado na reunião (o_que) */
  plano?: string[];
  /** hoje (ISO) */
  hoje: string;
}

const CANAIS: [RegExp, string][] = [[/mercado\s*livre|\bml\b|meli/i, "Mercado Livre"], [/shopee/i, "Shopee"], [/amazon/i, "Amazon"], [/magalu|magazine/i, "Magalu"], [/tiktok/i, "TikTok Shop"]];
const somaDias = (iso: string, n: number) => { const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/** quebra um texto em até `n` frases curtas (para "como está hoje") */
const frases = (s: string, n: number) => s.split(/(?<=[.;!?])\s+|\n+/).map((x) => x.replace(/[.;]+$/, "").trim()).filter((x) => x.length > 2).slice(0, n).map((x) => cap(x));

/**
 * Monta a proposta de UM cliente com o que a reunião levantou: nome, ficha (dor, objetivos, nicho, faturamento, objeção,
 * produto, prazo, valor, forma de pagamento) e o plano do copiloto ("como fica"). Sem dado, o bloco fica vazio (some da página)
 * — nunca reaproveita a história de outro cliente. Valores: os da ficha quando dá para ler; senão, os de `base`.
 */
export function propostaDaReuniao(info: InfoReuniao, base: Pick<DadosProposta, "produto" | "valores"> = exemploCarla()): DadosProposta {
  const f = (k: string) => String(info.ficha[k] ?? "").trim();
  const nome = info.nome.trim() || "Cliente";
  const primeiro = nome.split(/\s+/)[0];
  const produtoTxt = `${f("produto_ideal")} ${f("prazo_contrato")}`;
  const canal = CANAIS.find(([r]) => r.test(`${f("marketplace_escolhido")} ${f("produto_ideal")}`))?.[1] ?? base.produto.canal;
  const meses = Number(f("prazo_contrato").match(/(\d{1,2})\s*(m|$)/i)?.[1]) || base.produto.meses;
  const tipo: DadosProposta["produto"]["tipo"] = /assessoria/i.test(produtoTxt) ? "assessoria" : /consultoria|prime/i.test(produtoTxt) ? "consultoria" : base.produto.tipo;
  const valor = reais(f("valor"));
  const parcelas = Number(f("forma_pagamento").match(/(\d{1,2})\s*x/i)?.[1]) || base.valores.parcelas;
  const final = valor > 0 ? valor : base.valores.final_centavos;
  const valores: DadosProposta["valores"] = {
    ...base.valores,
    final_centavos: final,
    tabela_centavos: Math.max(final, base.valores.tabela_centavos),
    entrada_centavos: Math.min(base.valores.entrada_centavos, final),
    parcelas: Math.min(24, Math.max(1, parcelas)),
    entrada_meio: /cart/i.test(f("forma_pagamento")) && !/pix/i.test(f("forma_pagamento")) ? "cartão" : base.valores.entrada_meio,
    primeira_parcela: somaDias(info.hoje, 15),
  };

  const quem = [f("nicho") && `Atua com ${f("nicho")}`, f("faturamento") && `faturamento de ${f("faturamento")} por mês`, f("funcionarios") && `${f("funcionarios")} na equipe`, f("ja_vende") && `nos marketplaces: ${f("ja_vende")}`].filter(Boolean).join(", ");
  const ouvimos: CardTexto[] = [
    quem && { titulo: "Quem é você", texto: `${cap(quem)}.` },
    f("dor") && { titulo: "Onde está", texto: f("dor") },
    f("objetivos") && { titulo: "O que quer", texto: f("objetivos") },
    (f("data_inicio") || f("proximos_passos")) && { titulo: "Quando", texto: [f("data_inicio") && `Começo: ${f("data_inicio")}.`, f("proximos_passos")].filter(Boolean).join(" ") },
  ].filter(Boolean) as CardTexto[];

  const plano = (info.plano ?? []).map((x) => x.trim()).filter(Boolean).slice(0, 5);
  const hoje = frases(f("dor"), 4);
  const objetivoCurto = f("objetivos").split(/[.;\n]/)[0].trim();
  return {
    data: info.hoje, validade: somaDias(info.hoje, 3),
    cliente: { nome, empresa: info.empresa || null },
    closer: { nome: info.closer, whatsapp: null },
    produto: { ...base.produto, tipo, canal, meses },
    historia: {
      titulo: objetivoCurto && objetivoCurto.length <= 70 ? `${primeiro}, o caminho para *${objetivoCurto.replace(/^./, (c) => c.toLowerCase())}*.` : `${primeiro}, este é o *plano da sua operação* no ${canal}.`,
      abertura: f("justificativa_produto") || [f("dor") && `Você nos contou: ${f("dor").replace(/[.\s]+$/, "")}.`, f("objetivos") && `Onde quer chegar: ${f("objetivos").replace(/[.\s]+$/, "")}.`, `Esta proposta parte da nossa conversa e do plano que montamos juntos para ${meses} ${meses === 1 ? "mês" : "meses"} de ${tipo}.`].filter(Boolean).join(" "),
      ouvimos,
      diagnostico: hoje.length || plano.length
        ? { titulo: "O que trava hoje e *o que muda* com o plano.", texto: f("objecao") ? `O ponto de atenção que você levantou: ${f("objecao").replace(/[.\s]+$/, "")}. O plano abaixo já conta com isso.` : "Combinamos na reunião os primeiros passos. É por eles que a consultoria começa.", hoje, depois: plano.length ? plano : ["Anúncios padronizados para busca e conversão", "Decisão de estoque e preço com dados", "Rotina semanal com mentor ao lado"] }
        : { titulo: "", texto: "", hoje: [], depois: [] },
    },
    valores,
  };
}
