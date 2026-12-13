/** O cinto do seller: uma ferramenta de trabalho por competência técnica. Contas puras, listas de conferência e textos prontos. As tarifas são sempre as que ele informa. */
export interface Campo { id: string; rotulo: string; unidade: "R$" | "%" | "un" | "dias"; dica?: string; padrao?: number }
export interface Resposta { principal: [string, string]; linhas: [string, string][]; aviso?: string }
interface Base { tecnica: string; nome: string; para: string }
export type Ferramenta = Base & ({ tipo: "conta"; campos: Campo[]; calcular: (v: Record<string, number>) => Resposta | null } | { tipo: "lista"; itens: string[] } | { tipo: "textos"; textos: [string, string][] });

export const reais = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/ /g, " ");
const num = (n: number, casas = 0) => n.toLocaleString("pt-BR", { maximumFractionDigits: casas }), pct = (n: number) => `${num(n, 1)}%`;
/** para cima, sem o erro de ponto flutuante virar uma unidade a mais */
const cima = (n: number) => Math.ceil(n - 1e-9);

export const FERRAMENTAS: readonly Ferramenta[] = [
  { tecnica: "margem", nome: "Calculadora de preço", para: "Por quanto vender para sobrar a margem que você quer.", tipo: "conta",
    campos: [{ id: "custo", rotulo: "Custo do produto", unidade: "R$" }, { id: "frete", rotulo: "Frete que você paga", unidade: "R$", padrao: 0 }, { id: "outros", rotulo: "Embalagem e tarifa fixa", unidade: "R$", padrao: 0 }, { id: "tarifa", rotulo: "Tarifa do canal", unidade: "%", dica: "Veja no seu anúncio: muda por canal e categoria." }, { id: "imposto", rotulo: "Imposto sobre a venda", unidade: "%", dica: "Confirme com o seu contador." }, { id: "margem", rotulo: "Margem que você quer", unidade: "%" }],
    calcular: (v) => {
      const gasto = v.custo! + v.frete! + v.outros!, sobra = 100 - v.tarifa! - v.imposto! - v.margem!;
      if (gasto <= 0) return null;
      if (sobra <= 0) return { principal: ["Preço de venda", "Não fecha"], linhas: [], aviso: "Tarifa, imposto e margem somam 100% ou mais do preço. Diminua a margem ou negocie o custo." };
      const p = Math.ceil((gasto / sobra) * 10000 - 1e-6) / 100;
      return { principal: ["Preço de venda", reais(p)], linhas: [["Lucro por venda", reais((p * v.margem!) / 100)], ["Tarifa do canal", reais((p * v.tarifa!) / 100)], ["Imposto", reais((p * v.imposto!) / 100)], ["Preço mínimo, sem lucro", v.tarifa! + v.imposto! < 100 ? reais((gasto / (100 - v.tarifa! - v.imposto!)) * 100) : "—"]] };
    } },
  { tecnica: "promocao", nome: "Teste de desconto", para: "Quanto sobra na promoção e quanto a mais precisa vender.", tipo: "conta",
    campos: [{ id: "preco", rotulo: "Preço de hoje", unidade: "R$" }, { id: "desconto", rotulo: "Desconto", unidade: "%" }, { id: "gasto", rotulo: "Custo, frete e embalagem", unidade: "R$" }, { id: "taxas", rotulo: "Tarifa do canal mais imposto", unidade: "%" }],
    calcular: (v) => {
      if (v.preco! <= 0 || v.gasto! <= 0) return null;
      const novo = v.preco! * (1 - v.desconto! / 100), lucro = (p: number) => p * (1 - v.taxas! / 100) - v.gasto!, antes = lucro(v.preco!), depois = lucro(novo);
      return { principal: ["Lucro por venda na promoção", reais(depois)], linhas: [["Preço com desconto", reais(novo)], ["Lucro por venda hoje", reais(antes)], ...(depois > 0 && antes > 0 ? [["Para ganhar o mesmo", `${num(antes / depois, 1)} vezes as vendas de hoje`] as [string, string]] : [])],
        aviso: depois <= 0 ? "Nesse desconto você paga para vender." : undefined };
    } },
  { tecnica: "estoque", nome: "Hora de repor", para: "O dia de pedir e quanto pedir.", tipo: "conta",
    campos: [{ id: "estoque", rotulo: "Estoque de hoje", unidade: "un" }, { id: "vendas", rotulo: "Vendas por dia", unidade: "un" }, { id: "prazo", rotulo: "Prazo do fornecedor", unidade: "dias" }, { id: "folga", rotulo: "Dias de folga", unidade: "dias", padrao: 7, dica: "Para atraso ou pico de venda." }, { id: "cobrir", rotulo: "Quantos dias a compra deve durar", unidade: "dias", padrao: 30 }],
    calcular: (v) => {
      if (v.vendas! <= 0) return null;
      const ponto = cima(v.vendas! * (v.prazo! + v.folga!)), dura = v.estoque! / v.vendas!, dias = Math.floor((v.estoque! - ponto) / v.vendas! + 1e-9), atrasou = v.estoque! <= ponto;
      return { principal: ["Quando pedir", atrasou ? "Hoje" : dias < 1 ? "Amanhã" : `Em ${dias} ${dias === 1 ? "dia" : "dias"}`], linhas: [["O estoque dura", `${num(Math.floor(dura + 1e-9))} dias`], ["Peça quando chegar a", `${num(ponto)} unidades`], ["Quanto pedir", `${num(cima(v.vendas! * v.cobrir!) + (atrasou ? Math.max(0, ponto - v.estoque!) : 0))} unidades`]],
        aviso: dura < v.prazo! ? `O estoque acaba ${num(cima(v.prazo! - dura))} dias antes de o pedido chegar. Segure anúncio pago e promoção deste produto.` : undefined };
    } },
  { tecnica: "ads", nome: "Limite do anúncio pago", para: "Até quanto pagar em anúncio sem perder dinheiro.", tipo: "conta",
    campos: [{ id: "preco", rotulo: "Preço de venda", unidade: "R$" }, { id: "lucro", rotulo: "Lucro por venda sem anúncio", unidade: "R$", dica: "Use a calculadora de preço." }, { id: "conversao", rotulo: "De cada 100 visitas, quantas compram", unidade: "%" }],
    calcular: (v) => {
      if (v.preco! <= 0) return null;
      if (v.lucro! <= 0) return { principal: ["Limite por venda", reais(0)], linhas: [], aviso: "Sem lucro por venda, o anúncio pago só aumenta o prejuízo. Acerte o preço antes." };
      return { principal: ["Gaste no máximo por venda", reais(v.lucro!)], linhas: [["ACOS máximo", pct((v.lucro! / v.preco!) * 100)], ["ROAS mínimo", num(v.preco! / v.lucro!, 1)], ...(v.conversao! > 0 ? [["Valor máximo por clique", reais((v.lucro! * v.conversao!) / 100)] as [string, string]] : [])], aviso: "Neste limite o lucro é zero. Para sobrar, trabalhe abaixo dele." };
    } },
  { tecnica: "estrategia", nome: "Meta em pedidos", para: "A meta do mês traduzida em pedidos e visitas por dia.", tipo: "conta",
    campos: [{ id: "meta", rotulo: "Quanto quer vender no mês", unidade: "R$" }, { id: "ticket", rotulo: "Valor médio do pedido", unidade: "R$" }, { id: "conversao", rotulo: "De cada 100 visitas, quantas compram", unidade: "%" }, { id: "dias", rotulo: "Dias até o fim do prazo", unidade: "dias", padrao: 30 }],
    calcular: (v) => {
      if (v.meta! <= 0 || v.ticket! <= 0 || v.dias! <= 0) return null;
      const pedidos = cima(v.meta! / v.ticket!), dia = cima(pedidos / v.dias!);
      return { principal: ["Pedidos por dia", num(dia)], linhas: [["Pedidos no período", num(pedidos)], ...(v.conversao! > 0 ? [["Visitas por dia", num(cima((pedidos / v.dias!) / (v.conversao! / 100)))] as [string, string]] : [])] };
    } },
  { tecnica: "atendimento", nome: "Respostas prontas", para: "Textos para copiar e ajustar ao seu produto.", tipo: "textos", textos: [
    ["Pergunta antes da compra", "Olá! Obrigado pela pergunta. [Responda aqui em uma frase.] Temos o produto em estoque e enviamos dentro do prazo mostrado no anúncio. Se precisar de mais alguma informação, é só perguntar."],
    ["Pedido atrasado", "Olá! Vi que o seu pedido ainda não chegou e já estou acompanhando a entrega. A última atualização é: [status]. Volto a falar com você até [dia] com uma posição. Obrigado pela paciência."],
    ["Produto com defeito", "Olá! Sinto muito pelo problema. Vamos resolver. Pode me enviar uma foto mostrando o que aconteceu? Com ela eu já sigo com a troca ou a devolução pelo próprio canal, sem custo para você."],
    ["Comprou errado", "Olá! Sem problema. Você pode pedir a troca ou a devolução pelo próprio canal, dentro do prazo. Se me disser a medida ou o modelo que precisa, eu confirmo qual é o certo antes do novo pedido."],
    ["Depois da entrega", "Olá! Vi que o seu pedido chegou. Deu tudo certo? Se algo não estiver como você esperava, me avise por aqui que eu resolvo."]] },
  { tecnica: "fotos", nome: "Conferência da foto", para: "Antes de publicar, confira cada item.", tipo: "lista", itens: ["O produto ocupa a maior parte da imagem", "A capa está nítida quando vista pequena, na busca do celular", "O fundo segue a regra do canal", "Não há texto, selo ou logotipo onde o canal não permite", "Existe foto com medida ou comparação de tamanho", "Existe foto do produto em uso", "Existe foto do detalhe que o comprador mais pergunta", "A foto mostra exatamente o que vai na caixa"] },
  { tecnica: "cadastro", nome: "Conferência do anúncio", para: "Título, ficha e descrição sem furo.", tipo: "lista", itens: ["O título começa pelo nome que o comprador digita", "Marca, modelo e medida estão no título ou na ficha", "A categoria é a mesma dos concorrentes que mais vendem", "Todos os campos da ficha técnica estão preenchidos", "As variações têm foto própria", "A descrição responde às três dúvidas mais comuns", "Garantia e prazo de envio estão corretos", "O preço passou pela calculadora"] },
  { tecnica: "envio", nome: "Fechamento do dia", para: "Nenhum pedido fica para trás.", tipo: "lista", itens: ["Todos os pedidos com envio para hoje foram separados", "Cada pacote foi conferido com a etiqueta", "As notas fiscais foram emitidas", "Os pacotes saíram antes do horário de corte", "Os pedidos de amanhã já estão na lista", "O que faltou no estoque foi pausado no anúncio"] },
  { tecnica: "reputacao", nome: "Revisão da semana", para: "Cinco minutos para proteger a reputação.", tipo: "lista", itens: ["Vi o nível da reputação em cada canal", "Nenhuma reclamação está sem resposta", "Sei o motivo de cada cancelamento da semana", "Os atrasos têm causa e solução anotadas", "Os produtos com mais reclamação foram revistos ou pausados", "Respondi às avaliações negativas"] },
  { tecnica: "conta", nome: "Conta protegida", para: "Para não perder a conta por descuido.", tipo: "lista", itens: ["A verificação em duas etapas está ligada", "Cada pessoa da equipe tem o próprio acesso", "Quem saiu da empresa não tem mais acesso", "O e-mail e o telefone da conta são da empresa", "Os dados fiscais estão iguais aos do CNPJ", "Não há aviso do canal sem resposta"] },
  { tecnica: "rotina", nome: "Semana do empresário", para: "O mínimo que o dono olha toda semana.", tipo: "lista", itens: ["Segunda: li o plano e escolhi a prioridade da semana", "Conferi os produtos que estão para faltar", "Vi a margem dos cinco mais vendidos", "Revisei o que gastei em anúncio pago", "Passei uma tarefa adiante para alguém da equipe", "Sexta: anotei o que funcionou e o que vou mudar"] },
];
export const ferramentaDe = (tecnica: string) => FERRAMENTAS.find((f) => f.tecnica === tecnica) ?? null;
