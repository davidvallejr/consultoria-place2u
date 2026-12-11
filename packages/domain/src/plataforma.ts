/**
 * Plataforma white label (Place2u Consultoria): regras puras do endereço (slug), dos estados da consultoria e dos módulos
 * liberados por plano. Cada consultoria compradora vive no próprio schema e no próprio subdomínio.
 */
export const RESERVADOS = new Set(["www", "app", "api", "admin", "plataforma", "place2u", "mail", "smtp", "files", "static", "assets", "suporte", "ajuda", "status", "blog", "planos", "entrar", "login", "cadastro"]);
/** "Consultoria Ágil Ltda." → "consultoria-agil" (só a-z, 0-9 e hífen, 3–40) */
export function normalizarSlug(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\b(ltda|me|eireli|s\/?a)\b\.?/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
}
export function problemaNoSlug(slug: string): string | null {
  if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) return "Use de 3 a 40 letras minúsculas, números ou hífen (sem começar ou terminar com hífen).";
  if (slug.includes("--")) return "Não use dois hífens seguidos.";
  if (RESERVADOS.has(slug)) return "Este endereço é reservado. Escolha outro.";
  return null;
}
export const schemaDoSlug = (slug: string) => `t_${slug.replace(/-/g, "_")}`;

/** Módulos que os planos liberam. "base" é o ciclo do MVP (clientes, agenda, sala, plano, painel do cliente, jornada, biblioteca, cursos). */
export const MODULOS = {
  base: "Clientes, agenda, sala de vídeo, plano do cliente, jornada, biblioteca e cursos",
  funcionarios: "Logins dos funcionários do cliente e relatório do que foi visto",
  whatsapp: "WhatsApp próprio, automações e lembretes",
  ia: "IA: copiloto ao vivo, plano gerado da reunião, transcrição",
  assinatura: "Contrato com assinatura eletrônica",
  setores: "Conteúdo por setor e playbooks",
  fechamento: "Coach de fechamento (vendas)",
  duvidas: "Dúvidas dos grupos de WhatsApp",
  integracoes: "Integrações (CRM, webhooks)",
  trilhas: "Trilhas de integração da equipe e certificado por curso",
  dominio: "Domínio próprio (ex.: treinamentos.suaempresa.com.br)",
  // Minhas finanças (Financeiro): a base e cada extra são vendidos à parte
  financas: "Minhas finanças da equipe: contas pessoais e do CNPJ, a pagar/receber, extrato e resultado",
  financas_imoveis: "Minhas finanças › Imóveis: portfólio, resultado por imóvel e financiamentos",
  financas_tributos: "Minhas finanças › Impostos e obrigações: IPTU, DAS, carnê-leão e agenda fiscal",
  financas_documentos: "Minhas finanças › Documentos: guias, comprovantes, escrituras e notas",
  financas_patrimonio: "Minhas finanças › Patrimônio: bens, dívidas e patrimônio líquido",
  financas_nfse: "Minhas finanças › Nota fiscal de serviço (NFS-e) emitida pelo sistema",
} as const;
export type Modulo = keyof typeof MODULOS;
export const temModulo = (liberados: readonly string[], m: Modulo) => liberados.includes("*") || liberados.includes(m);
/** extras do Financeiro que o plano liberou → lista que vai no SSO (null = tudo, como na Place2u) */
export const EXTRAS_FINANCAS = ["imoveis", "tributos", "documentos", "patrimonio", "nfse"] as const;
export function modulosFinanceiro(liberados: readonly string[]): string[] | null {
  if (liberados.includes("*")) return null;
  return EXTRAS_FINANCAS.filter((m) => liberados.includes(`financas_${m}`));
}
/** primeiro plano (pela ordem) que libera o módulo — para o cartão "disponível no plano X" */
export const planoQueLibera = (planos: { id: string; nome: string; modulos: string[]; ordem: number }[], m: Modulo) =>
  [...planos].sort((a, b) => a.ordem - b.ordem).find((p) => temModulo(p.modulos, m)) ?? null;
/** limite (null = ilimitado) */
export const dentroDoLimite = (usados: number, limite: number | null | undefined) => limite == null || usados < limite;

export type StatusConsultoria = "aguardando" | "ativa" | "suspensa" | "cancelada";
export type EventoPagamento = "pago" | "atrasado" | "cancelado";
/** máquina de estados: pago ativa (ou reativa); cancelado/reembolso suspende; atraso só avisa */
export function proximoStatus(atual: StatusConsultoria, ev: EventoPagamento): StatusConsultoria {
  if (ev === "pago") return atual === "cancelada" ? "cancelada" : "ativa";
  if (ev === "cancelado") return atual === "aguardando" ? "cancelada" : "suspensa";
  return atual;
}
/** quem pode entrar: ativa; ou aguardando dentro do teste grátis */
export const podeEntrar = (s: StatusConsultoria, trialAte: string | null, hoje: string) => s === "ativa" || (s === "aguardando" && !!trialAte && trialAte >= hoje);
/** eventos da VallePay → o que muda aqui */
export function eventoDaVallePay(evento: string): EventoPagamento | null {
  if (/^(pedido|assinatura|cobranca)\.(pago|paga|aprovad[oa]|confirmad[oa]|renovad[oa])$/.test(evento)) return "pago";
  if (/^(pedido|assinatura|cobranca)\.(atrasad[oa]|vencid[oa])$/.test(evento)) return "atrasado";
  if (/^(pedido|assinatura|cobranca)\.(cancelad[oa]|reembolsad[oa]|estornad[oa]|chargeback)$/.test(evento)) return "cancelado";
  return null;
}

// ── espaço em branco: a consultoria compradora não vê a marca nem a metodologia da Place2u
export const SEGMENTOS = [
  { id: "marketplace", label: "Marketplace e e-commerce" }, { id: "gestao", label: "Gestão empresarial" }, { id: "financeiro", label: "Financeiro" },
  { id: "mentoria", label: "Mentoria e programa de acompanhamento" }, { id: "treinamento", label: "Treinamento e onboarding de equipe" },
  { id: "outro", label: "Outro tipo de consultoria" },
] as const;
export type Segmento = (typeof SEGMENTOS)[number]["id"];
/**
 * Texto (prompt de IA, mensagem) da Place2u → da consultoria: troca o nome, tira as frases da metodologia proprietária
 * (P.L.A.C.E., R.A.D.A.R., Jornada de Entregáveis) e, fora de marketplace, a menção a marketplaces.
 */
export function adaptarTexto(texto: string, c: { nome: string; segmento: string | null; casa: boolean }): string {
  if (c.casa) return texto;
  let t = texto.split(/(?<=[.!?])\s+/).filter((f) => !/P\.L\.A\.C\.E\.|R\.A\.D\.A\.R\.|Jornada de Entregáveis/.test(f)).join(" ");
  if (c.segmento !== "marketplace") t = t.replace(/\s*\([^)]*marketplace[^)]*\)/gi, "").replace(/(consultoria e assessoria|assessoria e consultoria) de marketplaces?/gi, "consultoria").replace(/ de marketplaces?/gi, "");
  return t.replaceAll("Place2u", c.nome);
}

/** Modelo inicial por segmento: 3 deveres de casa genéricos para a consultoria não começar do zero absoluto (apagáveis). */
export const MODELOS_SEGMENTO: Record<Segmento, { titulo: string; fase: "kickoff" | "implantacao" | "mes1"; descricao: string; passos: string[]; prazo_dias: number }[]> = {
  marketplace: [
    { titulo: "Diagnóstico da conta", fase: "kickoff", descricao: "Ponto de partida: vendas, reputação, anúncios e investimento por canal.", passos: ["Enviar acesso de leitura dos canais", "Informar faturamento médio dos últimos 3 meses", "Listar os 10 produtos que mais vendem"], prazo_dias: 3 },
    { titulo: "Ajustar os 10 principais anúncios", fase: "implantacao", descricao: "Título, fotos e ficha técnica dos produtos que mais vendem.", passos: ["Revisar títulos com as palavras que o comprador busca", "Trocar a foto principal pela mais clara", "Completar a ficha técnica"], prazo_dias: 7 },
    { titulo: "Rotina semanal de números", fase: "mes1", descricao: "Acompanhar toda semana o que mudou nas vendas.", passos: ["Anotar vendas e visitas da semana", "Marcar o que mudou nos anúncios", "Trazer as dúvidas para a reunião"], prazo_dias: 7 },
  ],
  gestao: [
    { titulo: "Diagnóstico da empresa", fase: "kickoff", descricao: "Onde a empresa está hoje: faturamento, margem, equipe e os 3 maiores problemas.", passos: ["Enviar o faturamento dos últimos 6 meses", "Descrever a equipe e quem decide o quê", "Listar os 3 maiores problemas de hoje"], prazo_dias: 3 },
    { titulo: "Metas do trimestre", fase: "implantacao", descricao: "Três metas mensuráveis, com dono e prazo.", passos: ["Escolher 3 metas com número", "Definir quem é dono de cada meta", "Combinar como medir toda semana"], prazo_dias: 7 },
    { titulo: "Reunião semanal de gestão", fase: "mes1", descricao: "Ritual curto para acompanhar as metas com a equipe.", passos: ["Marcar dia e hora fixos", "Usar a pauta: números, bloqueios, próximos passos", "Registrar os combinados"], prazo_dias: 7 },
  ],
  financeiro: [
    { titulo: "Organizar o fluxo de caixa", fase: "kickoff", descricao: "Tudo o que entra e sai, num lugar só.", passos: ["Separar conta da empresa e conta pessoal", "Lançar entradas e saídas dos últimos 30 dias", "Listar contas a pagar e a receber"], prazo_dias: 5 },
    { titulo: "Custos e margem por produto ou serviço", fase: "implantacao", descricao: "Saber quanto sobra de cada venda.", passos: ["Listar os custos fixos do mês", "Calcular o custo de cada produto/serviço", "Ver a margem dos 5 que mais vendem"], prazo_dias: 7 },
    { titulo: "Fechamento mensal", fase: "mes1", descricao: "Todo mês, o resultado da empresa em uma página.", passos: ["Conciliar o extrato com os lançamentos", "Montar o resultado do mês", "Trazer o fechamento para a reunião"], prazo_dias: 10 },
  ],
  mentoria: [
    { titulo: "Onde você está e onde quer chegar", fase: "kickoff", descricao: "O ponto de partida e o objetivo do programa.", passos: ["Descrever a situação de hoje", "Escrever o objetivo para os próximos 90 dias", "Listar o que te impede hoje"], prazo_dias: 3 },
    { titulo: "Plano de ação dos 30 dias", fase: "implantacao", descricao: "As ações da primeira etapa, com prazo.", passos: ["Escolher 3 ações para os próximos 30 dias", "Colocar prazo em cada uma", "Combinar como prestar contas"], prazo_dias: 7 },
    { titulo: "Diário de execução", fase: "mes1", descricao: "Registrar o que foi feito e o que aprendeu.", passos: ["Anotar o que fez a cada dia", "Marcar o que travou", "Levar os aprendizados para o encontro"], prazo_dias: 7 },
  ],
  treinamento: [
    { titulo: "Boas-vindas e história da empresa", fase: "kickoff", descricao: "De onde a empresa veio, o que ela faz e para quem.", passos: ["Assistir ao vídeo de boas-vindas", "Ler a história da empresa", "Anotar uma pergunta para o primeiro encontro"], prazo_dias: 2 },
    { titulo: "Cultura e jeito de trabalhar", fase: "implantacao", descricao: "Valores, combinados e como as decisões são tomadas.", passos: ["Assistir à aula de cultura", "Conhecer os combinados do time", "Saber a quem recorrer em cada assunto"], prazo_dias: 5 },
    { titulo: "Ferramentas, acessos e o processo do seu setor", fase: "mes1", descricao: "Tudo o que você usa no dia a dia e o passo a passo do seu trabalho.", passos: ["Conferir todos os acessos", "Assistir ao processo do seu setor", "Fazer a primeira entrega acompanhado"], prazo_dias: 10 },
  ],
  outro: [
    { titulo: "Diagnóstico inicial", fase: "kickoff", descricao: "Entender o ponto de partida do cliente.", passos: ["Responder o questionário inicial", "Enviar os números principais", "Listar os 3 maiores desafios"], prazo_dias: 3 },
    { titulo: "Plano dos primeiros 30 dias", fase: "implantacao", descricao: "O que será feito no primeiro mês e por quem.", passos: ["Definir 3 prioridades", "Combinar responsáveis e prazos", "Marcar a reunião de revisão"], prazo_dias: 7 },
    { titulo: "Acompanhamento semanal", fase: "mes1", descricao: "Prestar contas toda semana.", passos: ["Atualizar o que foi feito", "Registrar bloqueios", "Trazer dúvidas para a reunião"], prazo_dias: 7 },
  ],
};


// ── modo de uso: entregar para clientes, treinar a própria equipe, ou os dois
export const USOS = [
  { id: "clientes", label: "Entregar consultoria, mentoria ou acompanhamento para clientes" },
  { id: "equipe", label: "Treinar e integrar a própria equipe" },
] as const;
export type Uso = (typeof USOS)[number]["id"];
/** o que é só do uso "clientes" (contratos, clientes, mensagens, dúvidas e a jornada do cliente) */
export const ITENS_DE_CLIENTES = ["/contratos", "/clientes", "/mensagens", "/duvidas", "/automacoes", "/whatsapp"] as const;
/** a rota aparece no menu para esses usos? (sem usos informados = os dois, como a Place2u) */
export const menuDoUso = (usos: readonly string[] | null | undefined, rota: string) =>
  !usos?.length || usos.includes("clientes") || !ITENS_DE_CLIENTES.some((r) => rota === r || rota.startsWith(`${r}/`));

// ── domínio próprio: o cliente aponta um CNAME para entrada.<domínio da plataforma>
/** "https://Treinamentos.Empresa.com.br/" → "treinamentos.empresa.com.br" */
export const normalizarDominio = (texto: string) => texto.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "").replace(/\.$/, "");
export function problemaNoDominio(d: string, dominioPlataforma: string): string | null {
  if (!/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(d)) return "Use um endereço como treinamentos.suaempresa.com.br.";
  if (d === dominioPlataforma || d.endsWith(`.${dominioPlataforma}`)) return "Esse endereço já é da plataforma. Use um domínio da sua empresa.";
  if (d.split(".").length < 3) return "Use um subdomínio (ex.: treinamentos.suaempresa.com.br), não o domínio principal.";
  return null;
}
export const alvoCname = (dominioPlataforma: string) => `entrada.${dominioPlataforma}`;
/** o CNAME do domínio aponta para a entrada da plataforma? (resposta do DNS, com ou sem o ponto final) */
export const cnameConfere = (respostas: readonly string[], dominioPlataforma: string) =>
  respostas.some((r) => r.toLowerCase().replace(/\.$/, "") === alvoCname(dominioPlataforma));
