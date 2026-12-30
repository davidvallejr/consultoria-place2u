/**
 * O menu do painel numa estrutura só, no padrão do sistema Place2u: entradas diretas no topo, com submenu quando
 * a entrada tem mais de uma tela.
 *   Início · Agenda ▾ · Mensagens ▾ · Gestão ▾ (pastas: Clientes, Carteira, Parceiros, Capacitação) · Finanças ▾
 * Daqui saem o topo, a barra do celular e o menu lateral (busca). "Configurações" mora no menu da conta.
 * Cada tela respeita o papel (`ve`) e o plano da consultoria (`modulo`).
 */
import { PiggyBank, ClipboardCheck, Gauge, ShieldCheck, Briefcase, FileText, Plug, Receipt, Store, Bot, Wallet, BrainCircuit, CalendarDays, Clapperboard, Dumbbell, FileSignature, GraduationCap, Home, Inbox, LayoutGrid, LifeBuoy, MessageCircle, MessageCircleQuestion, MessagesSquare, Repeat, Settings2, TrendingUp, UserRound, Users, Workflow, type LucideIcon, ListChecks, Megaphone, Star, Target, Send } from "lucide-react";
import { plataforma as P, permissoes as PM, tiposUsuario as TU } from "@place2u/domain";
import { podeTela, visaoEquipe, type Me } from "@/lib/session";

export interface Aba { to: string; label: string; icon: LucideIcon; ve: (me: Me) => boolean; end?: boolean; /** uma linha: o que se resolve nesta tela (aparece no submenu) */ dica?: string; /** palavras extras para a busca do menu */ busca?: string; /** white label: só aparece se o plano libera o módulo */ modulo?: string; /** título da seção dentro do submenu (aparece quando muda) */ secao?: string; /** Finanças: só aparece quando a jornada da pessoa libera (ex.: "orcamento") */ trava?: string }
export interface Grupo { id: string; label: string; icon: LucideIcon; abas: Aba[]; /** some da barra do celular (fica no menu lateral) */ soDesktop?: boolean; /** as seções viram pastas que abrem e fecham: seção → ícone */ pastas?: Record<string, LucideIcon> }

/** o painel da equipe (o prestador avulso e o closer têm área própria) */
const todos = (me: Me) => me.papel !== "prestador" && me.papel !== "closer";
const admin = (me: Me) => me.isAdmin;
/** quem opera a carteira de clientes no dia a dia */
const operacao = (me: Me) => ["admin", "head", "especialista"].includes(me.papel);
const naoMkt = (me: Me) => ["admin", "head", "especialista", "financeiro", "administrativo"].includes(me.papel);
/** a tabela de permissões decide (packages/domain/src/permissoes.ts) */
const area = (a: PM.Area) => (me: Me) => PM.ve(me.papel, a);
const areaToda = (a: PM.Area) => (me: Me) => PM.veTudo(me.papel, a);
/** o menu Marketing é só da equipe de Marketing e da diretoria (a trava da tela /marketing confirma na API) */
const mkt = (me: Me) => me.isAdmin || me.tipo === "marketing" || me.tipo === "head_marketing";
/** diretor e head: gestão da operação */
const gestao = (me: Me) => me.isAdmin || me.papel === "head";

/** Finanças (Financeiro dentro do painel): o dia a dia, os resultados e os módulos que o plano liberar */
const fin = (me: Me) => me.papel !== "cliente";
const FIN = "financas";
export const FINANCAS: Grupo = { id: "financas", label: "Finanças", icon: Wallet, soDesktop: true, pastas: { "Dia a dia": LayoutGrid, "Analisar e planejar": Gauge, "Patrimônio e fiscal": ShieldCheck, Ajustes: Settings2 }, abas: [
  // Dia a dia
  { secao: "Dia a dia", to: "/financeiro", label: "Painel", icon: LayoutGrid, ve: fin, modulo: FIN, end: true, dica: "O que fazer agora, saldo, vencimentos e próximos passos", busca: "painel visão geral saldo resultado destinação reserva próximos passos" },
  { secao: "Dia a dia", to: "/financeiro/pagar", label: "Contas a pagar", icon: Receipt, ve: fin, modulo: FIN, dica: "Boletos por código, PDF ou foto", busca: "pagar boleto despesa vencimento foto pdf" },
  { secao: "Dia a dia", to: "/financeiro/receber", label: "Contas a receber", icon: TrendingUp, ve: fin, modulo: FIN, dica: "O que entra e quem está devendo", busca: "receber receita cliente inadimplência" },
  { secao: "Dia a dia", to: "/financeiro/calendario", label: "Calendário", icon: CalendarDays, ve: fin, modulo: FIN, dica: "Próximos pagamentos dia a dia e os custos extras dos meses", busca: "calendário multicalendário vencimentos próximos pagamentos custos extras previsão" },
  { secao: "Dia a dia", to: "/financeiro/cofrinhos", label: "Cofrinhos", icon: PiggyBank, ve: fin, modulo: FIN, dica: "Guardar para viagem, IPVA, escola e reserva", busca: "cofrinho caixinha sonho objetivo meta guardar reserva viagem ipva escola fundo" },
  { secao: "Dia a dia", to: "/financeiro/contas-email", label: "Contas do e-mail", icon: Inbox, ve: fin, modulo: FIN, trava: "contas-email", dica: "Boletos do seu e-mail esperando aprovação", busca: "email e-mail caixa boleto aprovar imap" },
  { secao: "Dia a dia", to: "/financeiro/extrato", label: "Movimentações", icon: Repeat, ve: fin, modulo: FIN, trava: "extrato", dica: "Extrato importado e conciliação", busca: "extrato ofx conciliação movimentações banco" },
  // Analisar e planejar
  { secao: "Analisar e planejar", to: "/financeiro/dashboard", label: "Dashboard", icon: Gauge, ve: fin, modulo: FIN, trava: "dashboard", dica: "12 meses, caixa das próximas semanas e para onde vai o dinheiro", busca: "dashboard gráfico entradas saídas fluxo de caixa projeção" },
  { secao: "Analisar e planejar", to: "/financeiro/relatorios", label: "Resultados", icon: Gauge, ve: fin, modulo: FIN, trava: "relatorios", dica: "DRE, categorias, lucro e fluxo de caixa", busca: "dre resultado lucro fluxo de caixa relatório categoria" },
  { secao: "Analisar e planejar", to: "/financeiro/orcamento", label: "Orçamento", icon: Target, ve: fin, modulo: FIN, trava: "orcamento", dica: "Limite de gasto por categoria", busca: "orçamento limite gasto categoria" },
  { secao: "Analisar e planejar", to: "/financeiro/indicadores", label: "Indicadores", icon: Gauge, ve: fin, modulo: FIN, trava: "indicadores", dica: "Custo de vida, reserva, margem, ponto de equilíbrio", busca: "indicadores custo de vida poupança reserva emergência renda passiva carga tributária ponto de equilíbrio patrimônio independência a receber repasse" },
  { secao: "Analisar e planejar", to: "/financeiro/clt-pj", label: "CLT × PJ", icon: Gauge, ve: fin, modulo: FIN, dica: "Quanto o PJ precisa faturar para valer a pena", busca: "clt pj comparar salário 13º férias fgts pró-labore fator r" },
  // Patrimônio e fiscal (módulos do plano)
  { secao: "Patrimônio e fiscal", to: "/financeiro/patrimonio", label: "Patrimônio", icon: ShieldCheck, ve: fin, modulo: "financas_patrimonio", dica: "Bens, dívidas, reservas e investimentos", busca: "patrimônio investimentos reserva dívida ativos passivos" },
  { secao: "Patrimônio e fiscal", to: "/financeiro/imoveis", label: "Meus imóveis", icon: Home, ve: fin, modulo: "financas_imoveis", dica: "Resultado por imóvel, financiamento", busca: "imóvel aluguel iptu condomínio financiamento rentabilidade" },
  { secao: "Patrimônio e fiscal", to: "/financeiro/impostos", label: "Fiscal e tributos", icon: ClipboardCheck, ve: fin, modulo: "financas_tributos", dica: "Vencimentos, carnê-leão e provisões", busca: "imposto tributo das iptu carnê-leão darf irpf vencimento" },
  { secao: "Patrimônio e fiscal", to: "/financeiro/nota-fiscal", label: "Notas fiscais", icon: FileText, ve: fin, modulo: "financas_nfse", dica: "Emitir NFS-e pelo seu CNPJ", busca: "nota fiscal nfs-e emitir" },
  { secao: "Patrimônio e fiscal", to: "/financeiro/documentos", label: "Documentos", icon: Briefcase, ve: fin, modulo: "financas_documentos", dica: "Guias, comprovantes, escrituras", busca: "documento comprovante guia escritura contador" },
  // Ajustes
  { secao: "Ajustes", to: "/financeiro/bancos", label: "Contas e cartões", icon: Store, ve: fin, modulo: FIN, dica: "Bancos, cartões e saldos", busca: "banco conta cartão saldo" },
  { secao: "Ajustes", to: "/financeiro/whatsapp", label: "WhatsApp de contas", icon: MessageCircle, ve: fin, modulo: FIN, dica: "Mande boleto, comprovante ou \"paguei X\" num grupo e vira lançamento", busca: "whatsapp grupo contas boleto comprovante lançamento automático" },
  { secao: "Ajustes", to: "/financeiro/cadastros", label: "Configurações", icon: Settings2, ve: fin, modulo: FIN, dica: "CPF e CNPJ, categorias e centros", busca: "categorias centros de custo cnpj cpf cadastro" },
  { secao: "Ajustes", to: "/minhas-financas", label: "Login e senha", icon: PiggyBank, ve: fin, modulo: FIN, dica: "Entrar direto em /financas e no celular", busca: "senha login acesso finanças" },
] };

export const GRUPOS: Grupo[] = [
  { id: "hoje", label: "Início", icon: Home, abas: [
    { to: "/hoje", label: "Início", icon: Home, ve: todos, end: true, busca: "início resumo do dia reuniões de hoje" },
  ] },
  { id: "agenda", label: "Agenda", icon: CalendarDays, abas: [
    { to: "/agenda", label: "Multicalendário", icon: CalendarDays, ve: (me) => todos(me) && visaoEquipe(me), end: true, dica: "A equipe toda, dia a dia", busca: "equipe horas livre ocupado squad canal" },
    { to: "/agenda", label: "Sua agenda", icon: CalendarDays, ve: (me) => todos(me) && !visaoEquipe(me), end: true, dica: "Suas reuniões: próximas, hoje, 7 dias e anteriores", busca: "minha agenda reuniões hoje próximas atrasadas realizadas" },
    { to: "/agenda/minha", label: "Sua agenda", icon: ListChecks, ve: (me) => todos(me) && visaoEquipe(me), dica: "A sua lista: próximas, hoje, atrasadas", busca: "minha agenda reuniões hoje próximas atrasadas realizadas" },
    { to: "/datas-importantes", label: "Datas importantes", icon: Star, ve: todos, dica: "Black Friday, Dia das Mães, SPN, Shopee Trends", busca: "datas importantes black friday dia das mães natal ano novo amazon spn shopee trends campanha calendário varejo ical discord aviso" },
    { to: "/agenda/mes", label: "Grade mensal", icon: LayoutGrid, ve: todos, dica: "O mês de uma pessoa", busca: "mês de uma pessoa" },
    { to: "/reunioes-realizadas", label: "Reuniões realizadas", icon: ClipboardCheck, ve: todos, dica: "Calls de venda: ficha do CRM, resultado e plano", busca: "reuniões realizadas closer fechamento comercial growth ficha crm resultado anotações dor objetivos" },
    { to: "/escalar", label: "Pedir ajuda", icon: LifeBuoy, ve: operacao, dica: "Horário com um especialista para um cliente", busca: "escalação especialista problema do cliente" },
  ] },
  { id: "whatsapp", label: "Mensagens", icon: MessagesSquare, abas: [
    { to: "/atendimento", label: "Central de atendimento", icon: ListChecks, ve: area("whatsapp"), dica: "Grupos e conversas dos clientes, com responsável, prazo e agenda", busca: "sla prazo atrasado sem resposta urgente pedido escalonamento triagem grupos clientes", modulo: "whatsapp" },
    { to: "/comunicar", label: "Falta comunicar", icon: Send, ve: (me) => ["admin", "head", "especialista"].includes(me.papel), dica: "O que foi feito e o cliente ainda não sabe", busca: "comunicar enviar cliente relatório plano entrega grupo whatsapp pendente prevenção sem reunião vencendo renovação" },
    { to: "/selo", label: "Casos S.E.L.O.", icon: ShieldCheck, ve: (me) => ["admin", "head", "especialista"].includes(me.papel), dica: "Problema só fecha com causa, trava e 30 dias de prova", busca: "selo segurar causa lacrar observar problema reclamação recorrente trava head liderança radar" },
    { to: "/mensagens", label: "Conversas", icon: Inbox, ve: area("whatsapp"), end: true, dica: "Mensagens dos clientes no número da Place2u", busca: "whatsapp caixa de entrada conversas respostas", modulo: "whatsapp" },
    { to: "/canais", label: "Conversa da equipe", icon: MessagesSquare, ve: todos, dica: "Só a equipe lê: por cliente, com dono e prazo", busca: "chat interno discord canal mensagem equipe pedido solicitação dono prazo decisão falar com a equipe" },
    { to: "/automacoes", label: "Automações", icon: Bot, ve: admin, dica: "Lembretes e avisos que saem sozinhos", busca: "lembretes fila fluxos simulação envio real", modulo: "whatsapp" },
  ] },
  // quatro pastas: quem compra, o que foi vendido, quem entrega e o que se ensina
  { id: "gestao", label: "Gestão", icon: UserRound, pastas: { Clientes: Users, Carteira: FileSignature, Parceiros: UserRound, "Capacitação": GraduationCap }, abas: [
    { secao: "Clientes", to: "/clientes", label: "Clientes", icon: Users, ve: areaToda("clientes"), busca: "cadastro empresa telefone notion ficha" },
    { secao: "Clientes", to: "/onboarding", label: "Onboarding do cliente", icon: ClipboardCheck, ve: (me) => operacao(me) || me.papel === "marketing", dica: "Quem está entrando, quem parou e o que o sistema ensina", busca: "onboarding entrada cliente novo sucesso do cliente cs avatar boas-vindas primeiro encontro kickoff apresentação equipe parou" },
    { secao: "Clientes", to: "/experiencia", label: "Experiência do cliente", icon: Gauge, ve: (me) => me.isAdmin || me.papel === "head" || me.tipo === "cs" || me.tipo === "head_cs", dica: "Quem tem dificuldade no painel, onde travam e o plano de melhorias", busca: "experiência usabilidade mapa de calor cliques clarity dificuldade esforço foi fácil jornada melhoria atrito sumiu" },
    { secao: "Carteira", to: "/carteira", label: "Minha carteira", icon: Briefcase, ve: (me) => operacao(me) && !!me.especialistaId, dica: "Seus sellers e as lições de casa", busca: "sellers clientes lições de casa tarefas próxima última reunião" },
    { secao: "Carteira", to: "/acompanhamento", label: "Saúde dos clientes", icon: TrendingUp, ve: operacao, dica: "Críticos, acompanhar e em dia, com motivo e próxima ação", busca: "saúde clientes críticos risco mapa de calor quadro situação satisfação acompanhamento cancelar" },
    { secao: "Carteira", to: "/contratos", label: "Contratos", icon: FileSignature, ve: area("contratos"), dica: "Cota do mês, vencimento e consultor", busca: "cota do mês link do cliente consultoria assessoria carteira" },
    { secao: "Carteira", to: "/decisoes", label: "Central de Decisões", icon: ShieldCheck, ve: operacao, dica: "Cancelamento, renegociação e o que espera aprovação", busca: "decisão aprovar aprovação cancelamento cancelar renegociação suspensão escopo simular precedente" },
    { secao: "Carteira", to: "/fluxos", label: "Fluxos visuais", icon: Workflow, ve: (me) => me.isAdmin || me.papel === "head", dica: "Páginas animadas para apresentar", busca: "fluxo visual linha do tempo jornada apresentação animação" },
    { secao: "Carteira", to: "/placepay", label: "Cobranças", icon: Wallet, ve: area("cobrancas"), dica: "PlacePay: Pix, cartão e parcelas", busca: "placepay pagamento pix cartão mercado pago cobrança parcelas playparcela checkout vender fechamento" },
    { secao: "Carteira", to: "/propostas", label: "Gerador de proposta", icon: FileText, ve: todos, dica: "História + valores → página com aceite", busca: "proposta comercial orçamento closer fechamento natal condição especial parcelas aceite método place ccr html" },
    { secao: "Parceiros", to: "/especialistas", label: "Todos os parceiros", icon: UserRound, ve: areaToda("equipe"), dica: "Função contratada, janelas de atendimento e capacidade", busca: "parceiros pessoas equipe janelas horários função cargo canais telefone" },
    { secao: "Parceiros", to: "/gestao", label: "Central de entrega", icon: Gauge, ve: (me) => gestao(me) || me.papel === "especialista", dica: "Entrega × cota, buracos na agenda, quem estimular", busca: "retorno prestador entrega cota buracos agenda ociosa horas livres clientes consomem reuniões estimular parados faltas" },
    { secao: "Parceiros", to: "/dinamica", label: "Dinâmica", icon: Workflow, ve: operacao, dica: "Horas por pessoa e por tipo", busca: "consultor especialista escalação treinamento carteira" },
    { secao: "Parceiros", to: "/desenvolvimento", label: "Acompanhamento", icon: TrendingUp, ve: areaToda("desenvolvimento"), dica: "Ocorrências, alinhamentos e requisitos de cada contrato", busca: "desenvolvimento ocorrência alinhamento escopo requisitos técnicos ajuste acordado qualidade da entrega carteira capacidade 1:1 feedback disc" },
    { secao: "Parceiros", to: "/rituais", label: "Rituais", icon: Repeat, ve: (me) => gestao(me) || !!me.lider, dica: "Alinhamentos e capacitações recorrentes", busca: "recorrentes alinhamento reunião de liderança capacitação treinamento 1:1" },
    { secao: "Parceiros", to: "/prestadores", label: "Prestadores PJ", icon: Briefcase, ve: (me) => !!(me.pj?.ver || me.pj?.gerir), end: true, dica: "Cadastro, valor e portal de cada PJ", busca: "pj cnpj mei contrata pj cadastro avulsos freelancer consultor analista" },
    { secao: "Parceiros", to: "/prestadores/notas", label: "Notas PJ", icon: Receipt, ve: (me) => !!(me.pj?.ver || me.pj?.gerir), dica: "Nota do mês: pedir, conferir, aprovar, pagar", busca: "nota fiscal nfs-e xml sugestão faturar aprovar pagar pix conciliação contador" },
    { secao: "Parceiros", to: "/prestadores/rh", label: "RH e rotinas", icon: ClipboardCheck, ve: (me) => !!(me.pj?.ver || me.pj?.gerir), dica: "Admissão, desligamento, vagas, férias e os vales do mês", busca: "rh clt estagiário estágio férias recesso atestado vale transporte alimentação refeição admissão desligamento vaga candidato folha ponto" },
    { secao: "Capacitação", to: "/treinos", label: "Montar plano", icon: Dumbbell, ve: naoMkt, dica: "Buscar aulas e vídeos e montar o plano do cliente", busca: "biblioteca de treinos montar plano buscar aula conteúdo modelos de tarefa passo a passo checklist vídeos mfit" },
    { secao: "Capacitação", to: "/cursos", label: "Aulas e cursos", icon: GraduationCap, ve: naoMkt, dica: "Conteúdo gravado para clientes e parceiros", busca: "curso aula vídeo módulo plataforma vender conteúdo gravado" },
    { secao: "Capacitação", to: "/trilha-aulas", label: "Trilha por perfil", icon: GraduationCap, ve: (me) => me.isAdmin || me.papel === "head", dica: "Para quem cada aula serve: a trilha de cada cliente sai daí", busca: "trilha perfil aula marca ia canal casa loja distribuidora fábrica" },
    { secao: "Capacitação", to: "/portal-cursos", label: "Portal de cursos", icon: Store, ve: (me) => gestao(me) || !!me.lider, dica: "Página pública, cadastros e vendas de aulas", busca: "portal cursos lead cadastro landing page venda aula aluno hora consultoria divulgação" },
    { secao: "Capacitação", to: "/aprender", label: "Minhas aulas", icon: GraduationCap, ve: todos, dica: "O que você tem para assistir", busca: "novos parceiros integração capacitação treinamento assistir aula onboarding aprender trilhas" },
    { secao: "Capacitação", to: "/duvidas", label: "Dúvidas dos clientes", icon: MessageCircleQuestion, ve: naoMkt, dica: "O que mais perguntam nos grupos", busca: "grupos whatsapp atendimento perguntas frequentes ranking o que criar de aula", modulo: "duvidas" },
  ] },
  { id: "marketing", label: "Marketing", icon: Megaphone, abas: [
    { to: "/marketing", label: "Painel", icon: LayoutGrid, ve: mkt, end: true, dica: "O que é seu agora, projetos, eventos e gravações", busca: "marketing painel resumo semana" },
    { to: "/marketing/tarefas", label: "Tarefas", icon: ListChecks, ve: mkt, dica: "As suas, as do time e a rotina do cargo", busca: "tarefas atividades rotina cargo semanal diária checklist" },
    { to: "/marketing/projetos", label: "Projetos", icon: Workflow, ve: mkt, dica: "Tarefas que dependem de outras pessoas, até 100%", busca: "projeto campanha dependência etapas lançamento" },
    { to: "/gravar", label: "Gravações", icon: Clapperboard, ve: mkt, dica: "Pedir gravação pelo canal e pelo ritmo de cada pessoa", busca: "gravação gravar instagram tiktok shorts youtube reels pauta ritmo consultor" },
    { to: "/marketing/eventos", label: "Eventos", icon: CalendarDays, ve: mkt, dica: "Feiras, lives, visitas e eventos da casa", busca: "eventos calendário feira live webinar confra visita" },
    { to: "/marketing/plano", label: "Plano", icon: Target, ve: mkt, dica: "Objetivos do mês e do trimestre", busca: "plano objetivo meta indicador trimestre okr" },
    { to: "/marketing/processos", label: "Processos", icon: Repeat, ve: mkt, dica: "O passo a passo do que se repete", busca: "processo passo a passo modelo template playbook" },
    { to: "/marketing/produtividade", label: "Produtividade", icon: Gauge, ve: mkt, dica: "Entregas, prazos e quem está segurando o time", busca: "produtividade desempenho entregas prazo atraso gargalo" },
  ] },
  FINANCAS,
];

/** Menu da conta → Configurações: o que se ajusta uma vez e não é tarefa do dia. */
export const CONFIGURACOES: Grupo = { id: "configuracoes", label: "Configurações", icon: Settings2, abas: [
  { to: "/configuracoes", label: "Visão geral", icon: Settings2, ve: admin, end: true, busca: "configurações ajustes central" },
  { to: "/permissoes", label: "Permissões e usuários", icon: ShieldCheck, ve: admin, dica: "Quem entra e o que cada um vê", busca: "perfil acesso usuários login financeiro administrativo head consultor ver como prestador" },
  { to: "/whatsapp", label: "WhatsApp e mensagens", icon: MessageCircle, ve: admin, dica: "Conectar o número e ligar o módulo Mensagens", busca: "whatsapp qr code parear conexão número ligar desligar ativar módulo mensagens", modulo: "whatsapp" },
  { to: "/integracoes", label: "Integrações", icon: Plug, ve: admin, dica: "WhatsApp, Google, CRM, e-mail, Discord e outras", busca: "api crm whatsapp google agenda calendar meet drive meta facebook instagram calendly smtp email webhook chaves conectar" },
  { to: "/plano", label: "Seu plano", icon: Store, ve: (me) => me.isAdmin && !!me.modulos && !me.modulos.includes("*"), dica: "Módulos e limites", busca: "plano assinatura upgrade módulos limites mudar de plano" },
  { to: "/plataforma", label: "Plataforma (white label)", icon: Store, ve: (me) => me.isAdmin && !!me.modulos?.includes("*"), dica: "Consultorias que usam o sistema", busca: "vender consultorias planos white label vallepay assinaturas" },
  { to: "/prestadores/config", label: "Prestadores PJ", icon: Receipt, ve: admin, dica: "Notas, prazos e autocadastro", busca: "tomador nfs-e gateway focus certificado a1 autocadastro prazo nota" },
  { to: "/termos-de-uso", label: "Termos de uso", icon: ShieldCheck, ve: admin, dica: "Texto e quem já aceitou", busca: "termos de uso aceite contrato atualização obrigatório lgpd" },
  { to: "/ao-vivo", label: "Ao vivo e acessos", icon: Gauge, ve: admin, dica: "Quem está usando agora e de onde", busca: "online ao vivo usuários páginas tempo acessos login região cidade ip mapa" },
  { to: "/dna", label: "DNA Estratégico", icon: BrainCircuit, ve: admin, dica: "Os critérios que as IAs consultam", busca: "dna david os critério princípio regra ensinar ia aprovar conhecimento", modulo: "ia" },
  { to: "/ia", label: "Inteligência artificial", icon: BrainCircuit, ve: admin, dica: "Chaves e uso", busca: "chave anthropic copiloto termômetro plano por ia", modulo: "ia" },
] };

/** Menu da conta → o que é da própria pessoa (não é tela do time). */
export const CONTA: Grupo = { id: "conta", label: "Minha conta", icon: UserRound, abas: [
  { to: "/primeiros-passos", label: "Primeiros passos", icon: ListChecks, ve: todos, busca: "ajuda como usar tutorial passo a passo checklist ical google agenda começar" },
  { to: "/minhas-notas-pj", label: "Minhas notas PJ", icon: Receipt, ve: (me) => !!me.pj?.prestador && !me.pj?.gerir, busca: "nota fiscal nfs-e xml enviar nota pix portal prestador" },
] };

/**
 * O que o PERFIL de acesso usual de um tipo alcança: a tela de Permissões mostra como travado o que nem o perfil
 * enxerga (ligar ali não adiantaria; é preciso trocar o perfil da pessoa).
 */
export function telaNoAlcance(tipo: (typeof TU.TIPOS_USUARIO)[number], tela: string): boolean {
  if (tipo.id === "diretoria") return true;
  const me: Me = { id: "", email: "", nome: "", papel: tipo.papel, especialistaId: "x", clienteId: null, isAdmin: false, tipo: tipo.id, agendaDeTodos: tipo.papel === "head" || tipo.id === "cs", lider: tipo.papel === "head", pj: { gerir: PM.gere(tipo.papel, "prestadores"), ver: PM.veTudo(tipo.papel, "prestadores"), prestador: false } };
  if (tela === "/agenda") return visaoEquipe(me);
  return GRUPOS.some((g) => g.abas.some((a) => a.to === tela && a.ve(me)));
}

const TODOS = [...GRUPOS, CONFIGURACOES, CONTA];

/** Abas que este usuário vê no grupo. */
/** o plano da consultoria libera o módulo? (sem `modulos` no /api/me = Place2u, tudo liberado) */
export const liberado = (me: Me, modulo?: string) => !modulo || !me.modulos || me.modulos.includes("*") || me.modulos.includes(modulo);
const telaLiberada = (me: Me, to: string) => { const t = TU.telaDaRota(to); return !t || podeTela(me, t); };
export const abasDo = (g: Grupo, me: Me) => g.abas.filter((a) => a.ve(me) && telaLiberada(me, a.to) && (g.id !== "whatsapp" || me.mensagens !== false) && liberado(me, a.modulo) && P.menuDoUso(me.usos, a.to));
/** Grupos com pelo menos uma aba visível; `to` = primeira aba visível. */
export function gruposDo(me: Me, travas?: Record<string, boolean> | null): (Grupo & { to: string; end?: boolean })[] {
  return GRUPOS.flatMap((g) => { const abas = abasDo(g, me).filter((a) => !a.trava || !travas || travas[a.trava] !== false); return abas.length ? [{ ...g, label: abas.length === 1 && abas[0]!.to !== "/carteira" && g.id !== "hoje" ? abas[0]!.label : g.label, abas, to: abas[0]!.to, end: abas[0]!.end }] : []; });
}
/** A aba e o grupo da página atual (prefixo mais longo que casa, p/ /especialistas/<id>). */
export function ondeEstou(caminho: string): { grupo: Grupo; aba: Aba } | null {
  let melhor: { grupo: Grupo; aba: Aba } | null = null;
  for (const g of TODOS) for (const a of g.abas) {
    const casa = a.end ? caminho === a.to : caminho === a.to || caminho.startsWith(a.to + "/");
    if (casa && (!melhor || a.to.length > melhor.aba.to.length)) melhor = { grupo: g, aba: a };
  }
  return melhor;
}
/** Busca do menu lateral: grupos e abas que casam com o texto (sem acento), já filtrados pelo papel. */
export function buscarNoMenu(me: Me, busca: string): { grupo: Grupo; abas: Aba[] }[] {
  const q = semAcento(busca.trim());
  return TODOS.map((g) => ({ grupo: g, abas: abasDo(g, me).filter((a) => !q || semAcento(`${a.label} ${a.busca ?? ""} ${a.secao ?? ""} ${g.label}`).includes(q)) })).filter((x) => x.abas.length);
}
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
