/**
 * O guia de cada tela: o que é cada bloco, botão, campo e coluna, em uma linha. Os nomes são os que a pessoa lê na
 * tela: mudou o rótulo, mude aqui (o teste guia-telas.test.ts acusa nome que não existe mais).
 *
 * Item: [nome na tela, o que faz]. Só aparece se a pessoa tem aquele item na tela. O terceiro valor `S` mostra sempre:
 * é para o que fica dentro de um menu, de uma janela ou só aparece em certa situação.
 */
export const S = "sempre" as const;
export type Item = [nome: string, oque: string, sempre?: typeof S];
export interface Parada { /** ver acharAlvo em guia-alvo.ts; sem alvo, a caixa fica no meio */ alvo?: string | string[]; titulo: string; texto?: string; itens?: Item[]; /** clica nesta aba antes de explicar */ abrir?: string; /** procura na página toda, não só no miolo (menu, topo) */ fora?: boolean }
export interface Guia { id: string; rota: RegExp; paradas: Parada[]; /** aba que volta a ficar aberta no fim */ volta?: string }

const ID = "[0-9a-f-]{36}";
const r = (s: string) => new RegExp(`^${s.replace(":id", ID)}/?$`);
const TABELA = "Clique no título de uma coluna para ordenar por ela.";
/** janela "Marcar compromisso", igual em várias telas */
const MARCAR: Item[] = [
  ["Tipo", "Reunião com cliente, encontro de consultoria, assessoria, gravação e outros.", S],
  ["Cliente (contrato)", "Liga a reunião ao contrato e mostra quantas já usou no mês.", S],
  ["Horários livres", "Só mostra horas em que a pessoa está disponível.", S],
  ["Digitar a hora", "Para marcar em uma hora específica.", S],
];
const COMPROMISSO: Item[] = [
  ["Realizado", "A reunião aconteceu. Ela vai para Anteriores.", S],
  ["Faltou", "O cliente não veio.", S],
  ["Remarcar (mudar dia/hora)", "Troca a data sem criar outra reunião.", S],
  ["copiar link", "Link da sala de vídeo para mandar a alguém.", S],
  ["Marcar como confirmada pelo cliente", "Use quando ele confirmar por fora do sistema.", S],
];

/** o menu, a busca, os avisos e o perfil: vale para todas as telas e abre junto com o Início */
export const GUIA_MENU: Parada[] = [
  { titulo: "Bem-vindo ao painel", texto: "Em poucos minutos você vai saber para que serve cada parte. Cada tela tem o seu próprio guia, que aparece quando você entra nela pela primeira vez." },
  { alvo: ["aside nav", "aside", "header nav[aria-label='Módulos']", "nav.md\\:hidden"], fora: true, titulo: "O menu", texto: "Só aparece o que é do seu trabalho.", itens: [
    ["Início", "O resumo do seu dia."], ["Agenda", "Reuniões, datas e pedidos de ajuda."], ["Sua agenda", "Suas reuniões: próximas, hoje e anteriores."], ["Minha carteira", "Seus clientes e as tarefas deles."], ["Datas importantes", "Feriados, varejo, eventos e datas suas."], ["Pedir ajuda", "Horário com um especialista."],
    ["Conversa da equipe", "Conversa interna, com dono e prazo. O cliente não vê."], ["Mensagens", "Atendimento dos clientes no WhatsApp e a conversa interna da equipe."], ["Fila de atendimento", "Mensagens de clientes esperando resposta."], ["Conversas", "Todas as conversas com clientes no WhatsApp."],
    ["Gestão", "Tudo em pastas: Clientes, Carteira, Parceiros e Capacitação. Clique na pasta para abrir."], ["Montar plano", "Buscar aulas e criar o plano do cliente."], ["Minhas aulas", "O que você tem para assistir."],
    ["Finanças", "Suas contas. Só você vê."], ["Primeiros passos", "Passo a passo para configurar a sua conta."], ["Menu", "No celular, abre todas as telas."],
  ] },
  { alvo: "=Buscar", fora: true, titulo: "Busca", texto: "Digite 3 letras de um nome, empresa, CNPJ ou tela e vá direto, sem procurar no menu." },
  { alvo: ["[data-avisos]", "header"], fora: true, titulo: "Avisos", texto: "Quando há algo novo, aparece um sino aqui no topo: reunião marcada, data chegando ou pedido para você. O número é o que ainda não foi lido." },
  { alvo: "=Explicar esta tela", fora: true, titulo: "Ajuda em qualquer tela", texto: "Ficou em dúvida? Clique aqui e o guia da tela em que você está abre de novo." },
  { alvo: "=Configurações", fora: true, titulo: "Configurações", texto: "Usuários e permissões, integrações, termos e inteligência artificial. Só a diretoria vê." },
  { alvo: "=Abrir o menu do perfil", fora: true, titulo: "Seu perfil", itens: [
    ["Minha agenda, Google e iCal", "Traga sua agenda de fora e defina em que horários você atende.", S], ["Primeiros passos", "Checklist para começar.", S], ["Trocar senha", "Muda a sua senha de entrada.", S], ["Sair", "Encerra o acesso neste aparelho.", S],
  ] },
  { alvo: "button:has(.merovingio)", fora: true, titulo: "Seu assistente", texto: "Avisa o que pede atenção agora, como reunião sem registro e lição atrasada. Clique para ver a leitura de cada cliente da sua carteira." },
];

export const GUIAS: Guia[] = [
  // ───────── Início e agenda
  { id: "hoje", rota: r("/hoje"), paradas: [
    { titulo: "O dia lá fora", texto: "O fundo do topo acompanha o horário e o tempo na cidade da equipe. Dá para esconder em Personalizar.", itens: [["Mostrar o tempo da sua cidade", "Escolhe a cidade para todos. Só a gestão vê."]] },
    { alvo: "#Eventos e datas", titulo: "Eventos e datas", texto: "O que está chegando: feriado, varejo, eventos e datas suas. Clique em uma data para ver os detalhes.", itens: [["Ver todas", "Abre a lista completa."], ["Nova", "Cria uma data com aviso."]] },
    { alvo: "#Seus compromissos", titulo: "Seus compromissos", texto: "Clique em um compromisso para entrar na sala, registrar ou remarcar.", itens: [
      ["Agora", "O que está acontecendo neste momento."], ["Próximas", "O que ainda vem hoje."], ["Já aconteceram", "Terminaram hoje. Confira se foram registradas."], ["Sem confirmação", "O cliente ainda não confirmou presença."], ["Amanhã", "O que vem no próximo dia."],
      ["Equipe inteira", "Escolha de quem são os compromissos da lista."], ["Buscar cliente ou pessoa da equipe", "Filtra a lista enquanto você digita."],
      ["Com quem", "Quem participa."], ["Tipo", "Consultoria, assessoria, venda, interno e outros."], ["Situação", "Confirmada, aguardando, realizada ou faltou."],
    ] },
    { alvo: "=Personalizar tela", titulo: "Pendências e ajustes", itens: [
      ["pendências", "Reunião sem registro, cliente sem contato, lição atrasada e diagnóstico antigo.", S], ["Nova reunião", "Reunião interna, com participantes e convidado de fora.", S], ["Personalizar tela", "Esconda os blocos que você não usa. Vale neste navegador."],
    ] },
    { alvo: "#Canais", titulo: "Canais", texto: "Quantos clientes, consultores e vagas cada marketplace tem. Clique no canal para abrir.", itens: [["Assessoria", "Contratos de assessoria no canal."], ["Consultoria", "Contratos de consultoria no canal."], ["Vagas", "Quantos clientes a equipe ainda consegue atender."]] },
  ] },
  { id: "minha-agenda", rota: r("/agenda/minha"), paradas: [
    { alvo: "=Nova reunião", titulo: "Marcar uma reunião", texto: "Abre a janela para escolher tipo, cliente, dia e hora.", itens: MARCAR },
    { alvo: "=Bloquear horário", titulo: "Bloquear um horário", texto: "Para médico, aula ou viagem. Escreva o motivo, o dia e o intervalo. Ninguém marca em cima." },
    { alvo: ["table", "main ul"], titulo: "Suas reuniões", texto: "Clique em uma reunião para abrir os detalhes.", itens: [
      ["Próximas", "Tudo o que vem pela frente. Passou sem registro, fica como Atrasada."], ["Hoje", "Só o dia de hoje."], ["7 dias", "A semana que vem pela frente."], ["Anteriores", "As que já foram registradas."], ["Última reunião", "Há quanto tempo falou com este cliente."], ["Canal", "O marketplace do cliente."], ["Buscar cliente ou compromisso", "Filtra a lista."], ...COMPROMISSO,
      ["Situação", "Se está confirmada, atrasada ou já registrada."],
    ] },
  ] },
  { id: "agenda", rota: r("/agenda"), paradas: [
    { alvo: ["=Hoje", "main"], titulo: "Multicalendário", texto: "Cada linha é uma pessoa e cada bloco é um compromisso. Clique no nome para abrir a semana dela e no bloco para ver os detalhes.", itens: [["Anterior", "Volta um período."], ["Hoje", "Volta para o dia atual."], ["Próximo", "Avança um período."], ["Sua agenda", "Só os seus compromissos, em lista."], ["Buscar pessoas…", "Mostra só quem você procura."]] },
    { alvo: "=Marcar", titulo: "Marcar", itens: [["Compromisso", "Reunião na agenda de qualquer pessoa.", S], ["Nova reunião", "Reunião interna com participantes.", S], ["Consultoria", "Encontro de um contrato de consultoria.", S], ["Data importante", "Feriado, campanha ou evento com aviso.", S], ["Bloquear horário", "Deixa a pessoa ocupada, com motivo.", S]] },
    { alvo: "=Exibir", titulo: "Exibir", texto: "Muda como o calendário aparece: dia por horas, semana ou mês.", itens: [["só livres", "Mostra só quem tem horário livre.", S], ["Contratos como barras", "Desenha o período de cada contrato.", S], ["Datas importantes", "Liga ou desliga as datas no calendário.", S], ["Grade mensal de uma pessoa", "O mês inteiro de uma pessoa só.", S]] },
    { alvo: "=Filtros", titulo: "Filtros", texto: "Escolha canal, função, pessoas, turno e dias da semana. Para voltar ao normal, use Limpar filtros." },
  ] },
  { id: "agenda-mes", rota: r("/agenda/mes"), paradas: [
    { alvo: "main h1", titulo: "Grade mensal", texto: "O mês de uma pessoa. Clique em um compromisso para abrir.", itens: [["Mês anterior", "Volta um mês."], ["Hoje", "Volta para o mês atual."], ["Próximo mês", "Avança um mês."], ["Multi", "Volta para o calendário da equipe toda."]] },
    { alvo: "=Marcar", titulo: "Marcar", texto: "Cria um compromisso na agenda da pessoa escolhida.", itens: MARCAR },
  ] },
  { id: "agenda-pessoa", rota: r("/agenda/pessoa/:id"), paradas: [
    { alvo: "main h1", titulo: "A semana de uma pessoa", texto: "Compromissos e horários ocupados, dia a dia. Clique em um bloco para ver os detalhes.", itens: [["Semana anterior", "Volta uma semana."], ["Hoje", "Volta para a semana atual."], ["Próxima semana", "Avança uma semana."], ["Bloquear horário", "Marca um período como ocupado, com motivo."], ["Agenda", "Volta para a agenda."], ["Marcar consultoria", "Cria um encontro na agenda desta pessoa."]] },
  ] },
  { id: "datas", rota: r("/datas-importantes"), paradas: [
    { alvo: "=Nova data", titulo: "Criar uma data", texto: "Escolha a situação, o dia e quando avisar. O aviso chega no sino.", itens: [["Só minha", "Só você e quem está acima de você veem.", S], ["Da equipe", "Aparece no calendário de todos.", S], ["Mais opções", "Último dia, endereço, link e cor.", S]] },
    { alvo: "=Mais", titulo: "Mais", itens: [["Pôr na agenda do celular", "Link para ver estas datas no Google, iPhone ou Outlook.", S], ["Adicionar feriados, varejo e eventos", "Cria de uma vez as datas do ano, sem repetir. Só para quem gerencia.", S], ["Importar calendário (iCal)", "Traz um calendário de fora. Só para quem gerencia.", S], ["Canal do Discord", "Onde os avisos são publicados. Só a diretoria.", S]] },
    { alvo: ["table", "main ul"], titulo: "A lista", texto: `Clique em uma data para ver detalhes e o site do evento. ${TABELA}`, itens: [["Todas", "Tudo o que você pode ver."], ["Minhas", "Só as que você criou."], ["Das pessoas", "As datas de quem está na sua equipe."], ["Da empresa", "Feriados, varejo e eventos."], ["Período", "Escolha o intervalo de tempo."], ["Falta", "Quantos dias faltam."], ["De quem", "A pessoa ou a empresa."], ["Buscar data", "Filtra a lista enquanto você digita."], ["Situação", "O tipo: feriado, feira, médico, entrega e outros."]] },
  ] },
  { id: "realizadas", rota: r("/reunioes-realizadas"), paradas: [
    { alvo: "=Reuniões", titulo: "Os números", itens: [["Reuniões", "Quantas calls de venda aconteceram no período."], ["Fecharam", "Quantas viraram venda."], ["Vendido no PlacePay", "Soma do que foi vendido."], ["Sem resultado marcado", "Faltam registrar o que deu. Comece por aqui."]] },
    { alvo: "=Cliente, lead, empresa ou closer", titulo: "Encontrar uma reunião", texto: "Busque pelo nome ou filtre por resultado e período. Abra uma reunião para ver as perguntas do CRM, as anotações, o plano e o que foi vendido." },
  ] },
  { id: "escalar", rota: r("/escalar"), paradas: [
    { alvo: "main h1", titulo: "Pedir ajuda", texto: "Quando o problema de um cliente trava, reserve um horário com quem resolve. A reunião entra nas duas agendas.", itens: [["Especialista", "Quem vai ajudar.", S], ["Contrato", "O cliente com o problema.", S], ["Marcar escalação", "Confirma o horário escolhido.", S]] },
  ] },
  { id: "gravar", rota: r("/gravar"), paradas: [
    { alvo: "=Para onde é o conteúdo", titulo: "Comece pelo canal", texto: "O canal decide o formato: Instagram, TikTok e Shorts contam em minutos por vídeo; YouTube leva mais tempo. Depois diga quantos conteúdos e o dia.", itens: [["Quantos conteúdos", "Com o ritmo de cada pessoa, vira o tempo que ela precisa."], ["Dia anterior", "Volta um dia."], ["Próximo dia", "Avança um dia."], ["Buscar pessoa", "Procura alguém da equipe."]] },
    { alvo: "main h1", titulo: "Pedido, não ordem", texto: "A gravação fica reservada e só entra na agenda da pessoa quando ela aceitar. O aceite fica registrado.", itens: [["Pedidos", "Quem aceitou, quem recusou e por quê. Desmarque por aqui."], ["Ritmo de cada pessoa", "Quantos minutos cada um leva por vídeo curto e longo."]] },
  ] },
  { id: "mkt-painel", rota: r("/marketing"), paradas: [
    { alvo: "main h1", titulo: "O Marketing num lugar só", texto: "O que é seu agora, o que acabou de ser liberado para você, a rotina do cargo, os projetos, as gravações e os próximos eventos.", itens: [["É com você", "Tarefas que já podem andar. Toque na bolinha para avançar."], ["Esperando outras pessoas", "Tarefas que dependem de outra terminar."], ["Liberou para você", "Alguém terminou a parte dele: a sua pode começar."]] },
  ] },
  { id: "mkt-tarefas", rota: r("/marketing/tarefas"), paradas: [
    { alvo: "main h1", titulo: "Tarefas", texto: "As suas, as do time por pessoa e a rotina de cada cargo.", itens: [["Minhas", "Atrasadas, andando, as que podem começar e as que esperam."], ["Do time", "Escolha a pessoa para ver as dela."], ["Rotinas do cargo", "O que se faz todo dia, toda semana ou todo mês."], ["Nova tarefa", "Tarefa solta, fora de projeto."]] },
  ] },
  { id: "mkt-projetos", rota: r("/marketing/projetos"), paradas: [
    { alvo: "main h1", titulo: "Projetos", texto: "Trabalho que passa por várias pessoas. Cada uma faz a sua parte e o projeto só fecha em 100% com todas as tarefas feitas.", itens: [["Novo projeto", "Nome, dono, entrega e o evento ou objetivo ligado."], ["Rodar um processo", "Cria o projeto pronto a partir de um passo a passo."]] },
  ] },
  { id: "mkt-projeto", rota: r("/marketing/projetos/:id"), paradas: [
    { alvo: "=Etapas", titulo: "As etapas", texto: "Cada coluna só anda quando a anterior está feita. O cadeado mostra quem a tarefa está esperando.", itens: [["Tarefa", "Crie e diga de quais tarefas ela depende."], ["Pausar", "Segura o projeto sem perder nada."]] },
  ] },
  { id: "mkt-eventos", rota: r("/marketing/eventos"), paradas: [
    { alvo: "main h1", titulo: "Eventos", texto: "Feiras, lives, visitas e eventos da casa, por mês.", itens: [["Cadastrar evento", "Dia, local, link e quem cuida."], ["Montar o projeto do evento", "Abre um projeto ligado ao evento para dividir o preparo."]] },
  ] },
  { id: "mkt-plano", rota: r("/marketing/plano"), paradas: [
    { alvo: "main h1", titulo: "Plano", texto: "Objetivos do mês ou do trimestre, com meta e onde está agora. Os projetos ligados aparecem embaixo de cada um.", itens: [["Onde está agora", "O dono do objetivo atualiza o número."], ["Situação", "No rumo, atenção ou fora do rumo."]] },
  ] },
  { id: "mkt-processos", rota: r("/marketing/processos"), paradas: [
    { alvo: "main h1", titulo: "Processos", texto: "O passo a passo do que se repete, com quem faz, em quantos dias e de quais passos depende.", itens: [["Rodar", "Vira um projeto com tarefas, prazos e a ordem certa."], ["Novo processo", "Só o head de Marketing e a diretoria escrevem."]] },
  ] },
  { id: "mkt-produtividade", rota: r("/marketing/produtividade"), paradas: [
    { alvo: "main h1", titulo: "Produtividade", texto: "Entregas de cada pessoa no período.", itens: [["No prazo", "Das feitas, quantas saíram até o prazo."], ["Segurando", "Tarefas abertas que outra pessoa está esperando."], ["Rotina", "Quanto da rotina do cargo foi cumprido."]] },
  ] },

  // ───────── Carteira
  { id: "carteira", rota: r("/carteira"), volta: "Sellers", paradas: [
    { alvo: ["table", "main ul"], abrir: "Sellers", titulo: "Seus clientes", texto: `Clique em um nome para abrir a ficha. ${TABELA}`, itens: [["Última reunião", "Quando vocês se falaram."], ["Próxima", "A próxima marcada. Vazio: marque uma."], ["Tarefas", "Quantas estão abertas."], ["Feitas", "Quantas já foram concluídas, do total."], ["Aulas vistas", "Quantas aulas o cliente assistiu."], ["Contrato", "Quanto falta para terminar."], ["Situação", "Ativo, pagamento pendente ou suspenso (5 dias ou mais de atraso)."], ["Buscar seller", "Filtra a lista enquanto você digita."], ["Canal", "O marketplace do cliente."]] },
    { abrir: "Progresso", titulo: "Progresso", texto: "A evolução de cada cliente, de vendedor a empresário do e-commerce. Você cresce junto com eles.", itens: [["Cliente", "Clique para abrir a trilha dele."], ["Etapa", "Onde ele está e quantas tarefas já fez nela."], ["Competências", "Quantas ele já pratica e quantas domina."], ["Semana", "A nota que ele deu para a última semana."], ["Estratégia", "Se um especialista já conferiu a trilha."], ["Parado", "Há 14 dias sem concluir uma tarefa."]] },
    { abrir: "Lições e tarefas", titulo: "Lições e tarefas", texto: "As tarefas abertas de todos os seus clientes em uma lista só.", itens: [["Com quem", "Quem precisa fazer."], ["Prazo", "Até quando. Atrasada aparece primeiro."], ["Concluir", "Marca como feita."], ["Buscar tarefa ou seller", "Filtra a lista enquanto você digita."]] },
  ] },
  { id: "contratos", rota: r("/contratos"), paradas: [
    { alvo: "=Novo contrato", titulo: "Novo contrato", texto: "Escolha cliente, consultor, tipo, duração e quantas reuniões por mês.", itens: [["Produtos contratados", "O que o cliente comprou. Aparece no contrato.", S], ["Entregáveis", "O que será entregue, um por linha.", S], ["Já marcar os encontros do período", "Distribui as reuniões na agenda.", S]] },
    { alvo: "=Modelo do contrato", titulo: "Modelo do contrato", texto: "Os dados da empresa e as cláusulas que entram em todo contrato novo.", itens: [["Exigir assinatura", "O contrato novo fica aguardando a assinatura.", S]] },
    { alvo: ["table", "main ul"], titulo: "Todos os contratos", texto: TABELA, itens: [["Consultor", "Quem atende."], ["Até", "Quando o contrato termina."], ["Reuniões no mês", "Feitas e o total a que o cliente tem direito."], ["Tarefas", "Quantas estão abertas."], ["Situação", "Pendente, ativo, pausado ou encerrado."], ["Copiar link", "O link do painel do cliente."], ["Buscar cliente, consultor ou produto", "Filtra a lista enquanto você digita."], ["Tipo", "Consultoria ou assessoria."]] },
  ] },
  { id: "placepay", rota: r("/placepay"), volta: "Visão geral", paradas: [
    { alvo: "=Novo link de pagamento", titulo: "Cobrar alguém", itens: [["Novo link de pagamento", "Uma cobrança única: cliente, valor e vencimento."], ["Venda parcelada", "Monta a condição completa, com entrada e parcelas."]] },
    { abrir: "Visão geral", titulo: "Visão geral", itens: [["Recebido no mês", "O que já entrou."], ["A receber em 30 dias", "O que ainda vai vencer."], ["Vencido", "O que está atrasado."], ["Para conferir", "O cliente disse que pagou pela chave Pix. Confira no banco e confirme."], ["Para fazer agora", "O que precisa de você hoje."]] },
    { abrir: "Cobranças", titulo: "Cobranças", texto: "Cada parcela em uma linha. Clique para ver, dar baixa ou mandar o link.", itens: [["Em aberto", "Ainda não pagas."], ["Vencidas", "Passaram do prazo."], ["Vence hoje", "Vencem no dia."], ["Pagas", "Já recebidas."], ["Canceladas", "Não serão cobradas."], ["Planilha", "Baixa a lista para abrir no Excel."], ["A vencer", "Ainda dentro do prazo."], ["Cliente, CPF/CNPJ ou código", "Procura também por produto e WhatsApp."]] },
    { abrir: "Vendas", titulo: "Vendas", texto: "Cada venda com as parcelas e os dados que o cliente preencheu no link. Clique para abrir.", itens: [["Ativas", "Ainda têm parcela a pagar."], ["Dados preenchidos", "O cliente já mandou os dados do contrato."], ["Em atraso", "Têm parcela vencida."], ["Quitadas", "Pagas até o fim."]] },
    { abrir: "Clientes", titulo: "Clientes", texto: "Quanto cada cliente já pagou e o que falta.", itens: [["Pedidos parados", "Receberam o link e não pagaram nada."], ["Todos", "A lista completa."], ["Em atraso", "Quem tem parcela vencida."]] },
    { abrir: "Configurações", titulo: "Configurações", itens: [["Recebimento", "Chave Pix, Mercado Pago e regras do cartão."], ["Cobrança e régua", "Tarifas, multa, juros e lembretes automáticos."], ["Produtos", "O que é vendido."], ["Contrato", "O contrato enviado junto com a venda."], ["Pós-pagamento", "O que acontece depois que o cliente paga."], ["Closers", "Quem vende."], ["Banco de imagens", "Imagens da página de pagamento."], ["Pix na chave da Place2u", "Para onde vai o Pix sem Mercado Pago. Essa baixa é confirmada à mão."], ["Nome do recebedor (como no banco)", "Precisa ser igual ao do banco, senão o Pix falha."], ["Salvar chave Pix", "Só vale depois de salvar."], ["Mercado Pago", "As chaves da conta que recebe Pix automático, boleto e cartão."], ["Testar e salvar", "Confere as chaves antes de guardar."], ["Cartão: juros que a Place2u assume", "Em quantas vezes o cliente parcela sem juros."], ["Parcelas no máximo", "O maior número de vezes no cartão."], ["Juros do cliente (% ao mês)", "O que ele paga a mais quando parcela com juros."], ["Já vem marcada na oferta", "A opção que aparece escolhida."], ["Salvar regras do cartão", "Só vale depois de salvar."]] },
  ] },
  { id: "propostas", rota: r("/propostas"), paradas: [
    { alvo: "#Produto", titulo: "Produto", texto: "Comece por aqui. Clique no produto e o preço, a duração e o que inclui são preenchidos sozinhos.", itens: [["Mentoria", "Um dos quatro produtos da casa."], ["Consultoria Place Start", "Um dos quatro produtos da casa."], ["Consultoria Place Prime", "Um dos quatro produtos da casa."], ["Assessoria", "Um dos quatro produtos da casa."], ["Editar produto", "O lápis muda preço, duração e entregáveis para todo o time. Só a gestão vê.", S], ["Condições prontas", "Ofertas já montadas, como a de Natal."], ["Salvar atual", "Guarda os valores de agora como uma condição sua."]] },
    { alvo: "#Cliente", titulo: "Cliente", texto: "Para quem é a proposta.", itens: [["Nome do cliente", "Aparece na capa."], ["Closer", "Quem assina a proposta."], ["WhatsApp do closer", "Para onde vai o aceite. Vazio, o cliente escolhe o contato."], ["Canal", "O marketplace da proposta."], ["Meses de contrato", "Define a jornada mostrada."], ["Data da proposta", "Dá o nome dos meses da jornada."]] },
    { alvo: "#Valores", titulo: "Valores", itens: [["Valor de tabela (R$)", "O preço cheio."], ["Condição especial (R$)", "O preço com desconto."], ["Entrada (R$)", "Deixe 0 se não houver entrada."], ["Parcelas do restante", "Em quantas vezes fica o que sobrou."], ["Condição vale até", "O dia em que a oferta termina."], ["Entrada via", "Como a entrada é paga."], ["1ª parcela em", "A data do primeiro vencimento."], ["Parcelas no", "Cartão, boleto ou outro. Pode ficar vazio."]] },
    { alvo: "#História inicial", titulo: "A história do cliente", texto: "Escreva só o que ele contou. É o que abre a proposta e mostra como está hoje e como fica.", itens: [["Título da capa", "A frase grande do começo."], ["Abertura", "O texto logo abaixo da capa."], ["O que o cliente contou", "Com as palavras dele."], ["Diagnóstico · título", "O problema em uma frase."], ["Diagnóstico · texto", "A explicação do problema."], ["Como está hoje", "Um item por linha."], ["Como fica com o Método", "Um item por linha."]] },
    { alvo: "#Blocos da página", titulo: "Blocos da página", texto: "Ligue ou desligue as partes: métodos, entregáveis e cases." },
    { alvo: "=Gerar link", titulo: "Enviar", itens: [["Gerar link", "Publica a proposta e cria o link. Mesmo cliente, mesmo link."], ["Atualizar link", "Publica as mudanças no link que já existe."], ["Abrir", "Vê como o cliente vai ver."], ["Resumo WhatsApp", "Copia um texto curto para mandar."], ["Baixar HTML", "Salva a página no computador."], ["Modelo", "Recomeça do modelo padrão."]] },
  ] },

  // ───────── Clientes
  { id: "onboarding", rota: r("/onboarding"), paradas: [
    { alvo: "main h1", titulo: "Onboarding do cliente", texto: "O cliente aprende sozinho no painel dele, um passo por vez. Só depois de concluir ele marca o primeiro encontro. Aqui você vê quem terminou e quem precisa de uma mão.", itens: [["Clientes", "Quem está entrando e em que passo."], ["Passos", "Os textos, ícones e perguntas que o cliente vê."], ["Apresentação da equipe", "Foto e texto de cada pessoa."]] },
    { alvo: "=Entrando agora", titulo: "Filtros", itens: [["Entrando agora", "Clientes que ainda não tiveram o primeiro encontro."], ["Para chamar", "Não começou, parou há mais de um dia ou pediu ajuda."], ["Para liberar", "Concluiu: falta a conta pronta, ou há item para conferir."], ["Para agendar", "Agenda liberada: falta marcar com o consultor ou criar o contrato."], ["Todos", "Inclui quem já passou do primeiro encontro."]] },
    { alvo: "table", titulo: "A lista", texto: `Clique em um cliente para ver as respostas, os procedimentos internos e os contatos. ${TABELA}`, itens: [["Chamar", "Mensagem pronta perguntando se ele teve dificuldade. Quem envia é você."], ["Conferir", "O que o cliente enviou. Aprove, devolva com o motivo ou libere por exceção."], ["Agendar", "Aparece quando a agenda está liberada. Mostra os horários livres do consultor."]] },
  ] },
  { id: "trilha-aulas", rota: r("/trilha-aulas"), paradas: [
    { alvo: "main h1", titulo: "Trilha por perfil", texto: "Cada aula diz para quem serve: canal, onde o negócio funciona (casa, loja, distribuidora ou fábrica), momento de vendas e nível. A IA marca, a equipe confere. Cada cliente recebe, por etapa, as aulas que mais combinam com ele; o consultor ajusta na ficha do cliente." },
    { alvo: "=Conferir", titulo: "Conferir", texto: "Abra, ajuste as marcas e salve. A marca conferida nunca é trocada pela IA." },
  ] },
  { id: "experiencia", rota: r("/experiencia"), paradas: [
    { alvo: "main h1", titulo: "Experiência do cliente", texto: "Como os clientes usam o painel deles: quem está com dificuldade, onde travam e o que disseram. Nada do que o cliente digita é guardado, e a equipe abrindo o painel de um cliente não conta." },
    { titulo: "As abas", itens: [["Análise", "Os números do período e o que fazer primeiro."], ["Clientes", "Quem está com dificuldade e o que aconteceu. O CS e o consultor recebem aviso no sino."], ["Telas e cliques", "Onde os clientes mais clicam, onde clicam várias vezes seguidas ou sem resposta, e os erros que viram."], ["O que disseram", "As respostas de \"Foi fácil?\" ao terminar o onboarding, marcar reunião e concluir tarefa."], ["Plano de melhorias", "Cada mudança com o antes e, depois de 14 dias no ar, o resultado."]] },
    { alvo: "=Nova melhoria", titulo: "Nova melhoria", texto: "Uma mudança por vez, para dar para medir. Pôr no plano, nos achados, já traz o problema escrito." },
  ] },
  { id: "fluxos", rota: r("/fluxos"), paradas: [
    { titulo: "Fluxos visuais", texto: "Páginas animadas para apresentar, como a linha do tempo de um cliente. Só a diretoria e os heads veem.", itens: [["Adicionar fluxo", "escolha o arquivo HTML; ele fica guardado aqui, dentro do login"], ["Tela cheia", "abra o fluxo e use na hora de apresentar"], ["Apagar", "tira o fluxo do sistema"]] },
  ] },
  { id: "decisoes", rota: r("/decisoes"), paradas: [
    { alvo: "main h1", titulo: "Central de Decisões", texto: "Tudo que precisa de uma pessoa para ser decidido. O sistema junta os fatos e recomenda. Aprovar aqui não muda contrato nem cobrança: alguém faz a mudança depois." },
    { alvo: "=Novo pedido", titulo: "Novo pedido", itens: [["Simular", "Mostra a análise sem gravar nem avisar ninguém.", S], ["Enviar para decisão", "Avisa a diretoria e o head.", S]] },
    { alvo: "table", titulo: "A lista", texto: `Clique em um pedido para ver os fatos e a recomendação. ${TABELA}`, itens: [["Para decidir", "O que ainda espera resposta."], ["Falta o resultado", "Já decidido. Conte o que aconteceu, para ajudar no próximo caso parecido."], ["Pedir informação", "Devolve a quem pediu, com a sua pergunta.", S], ["Mudar", "Aprova outro caminho.", S]] },
    { titulo: "Mesa", texto: "Só para quem decide: quem parou no onboarding, a carteira pelo Merovíngio e os clientes que mudaram o jeito de usar o serviço. Levar para decisão abre o pedido já escrito, para você conferir." },
  ] },
  { id: "dna", rota: r("/dna"), paradas: [
    { alvo: "main h1", titulo: "DNA Estratégico", texto: "Os critérios da empresa que as IAs consultam antes de responder. Só a diretoria faz um critério valer." },
    { alvo: "=Novo critério", titulo: "Novo critério", texto: "Escreva, escolha quais IAs consultam e salve. Vale na hora." },
    { titulo: "As abas", itens: [["Para aprovar", "O que a equipe corrigiu ou o sistema sugeriu. Nada vale antes da sua aprovação."], ["Valendo", "O que as IAs usam agora."], ["Versões anteriores", "O que já valeu ou foi recusado."], ["Tirar de uso", "As IAs param de consultar na hora.", S]] },
  ] },
  { id: "clientes", rota: r("/clientes"), paradas: [
    { alvo: "=Novo cliente", titulo: "Novo cliente", texto: "Nome, empresa, e-mail e telefone. O e-mail recebe os convites das reuniões." },
    { alvo: ["table", "main ul"], titulo: "Todos os clientes", texto: `Clique no nome para abrir a ficha. ${TABELA}`, itens: [["Buscar cliente", "Procura por nome ou empresa."], ["Usuário", "Se o cliente já entrou com o login dele."], ["Contratos", "Quantos contratos ele tem."], ["Editar", "Muda nome, e-mail e telefone."], ["Copiar link", "O painel do cliente, que abre sem senha."], ["Trocar link", "Cria um link novo. O antigo para de abrir na hora: mande o novo ao cliente."], ["Contato", "A pessoa responsável."]] },
  ] },
  { id: "cliente", rota: r("/clientes/:id"), volta: "Visão geral", paradas: [
    { alvo: "main h1", titulo: "A ficha do cliente", itens: [["Copiar link do cliente", "O painel dele, que abre sem senha."], ["Editar", "Muda os dados de contato."], ["Mais ações", "Abrir o painel como o cliente vê e o dossiê do contrato."], ["Personalizar tela", "Esconda os blocos que você não usa."]] },
    { abrir: "Visão geral", titulo: "Visão geral", itens: [["Leitura do Merovíngio", "Uma análise da conta, com o que fazer agora."], ["Por que esta leitura", "Os fatos usados na análise."], ["Como conduzir este cliente", "O que mudou em relação ao costume dele e o que investigar. O cliente não vê."], ["Registrar o que fiz", "O que era, o que você fez e se ajudou."], ["📍 Onde paramos", "Em que ponto da consultoria ele está. Você pode mudar."], ["Próximas reuniões", "As que já estão marcadas."], ["Ver o plano de ação", "Vai para a aba do plano."], ["Ver todas", "Vai para a aba de reuniões."]] },
    { abrir: "Reuniões", titulo: "Reuniões", texto: "Todas as reuniões. Clique em uma para conferir o plano que saiu dela e pôr no plano do cliente.", itens: [["Gravação", "Abre o vídeo da reunião."]] },
    { abrir: "Plano de ação", titulo: "Plano de ação", texto: "Escreva uma tarefa por linha ou cole a transcrição, confira e ponha no plano. Na lista, clique no texto, em quem faz ou na data para mudar na hora.", itens: [["Montar o plano", "Separa o texto em tarefas para você conferir. Nada é gravado antes."], ["Usar a reunião de", "Monta o plano com a transcrição daquela reunião."], ["Nova tarefa", "Escreva e aperte Enter."], ["Excluir", "Tira do plano. Dá para desfazer."], ["Histórico", "Quem mudou, quando e o quê. Também traz de volta o que foi excluído."], ["Mais ações do plano", "Pôr aulas, enviar ao WhatsApp do cliente e abrir o dossiê.", S], ["Lista", "A lista que se edita no lugar."], ["Quadro", "Tarefas em colunas, por situação."], ["Tabela", "Tarefas em linhas."]] },
    { abrir: "Jornada", titulo: "Jornada", texto: "O caminho que o cliente segue, fase por fase.", itens: [["Montar a trilha dele", "Responda as perguntas junto com o cliente. A trilha sai das respostas."], ["Reconhecer competência", "Confirme o que você viu ele fazer sem ajuda. É assim que ele domina."], ["Pôr tarefa", "Acrescenta uma tarefa da biblioteca em uma etapa."], ["Abrir etapa", "Destranca antes da hora, se ele já resolveu aquilo."], ["Pedir conferência", "Um especialista revisa a estratégia antes de seguir."], ["Ver como o cliente", "Abre o painel dele."], ["Aula da biblioteca", "Põe uma aula na jornada."], ["obrigatório", "Clique para trocar entre obrigatório e recomendado."], ["Emitir certificado", "Libera o certificado quando o necessário foi feito."], ["Emitir com exceção", "Libera antes da hora. O motivo fica registrado."], ["Relatório do cliente: o que foi visto", "O que ele abriu, assistiu ou ignorou."], ["Não abriu", "Clique em um número para ver só esses conteúdos."]] },
    { abrir: "Canais", titulo: "Canais", itens: [["Evolução da conta", "Vendas, reputação, anúncios e ACOS de cada marketplace ao longo do tempo."], ["Perfil do cliente", "Nicho, estado, faturamento e CNPJ. Ajuda a sugerir as aulas certas."], ["Último diagnóstico", "A avaliação mais recente da conta."], ["Vendas (R$)", "Escolha o número que o gráfico mostra."]] },
    { abrir: "Contratos", titulo: "Contratos", itens: [["Editar produtos e reuniões", "Muda o que foi contratado."], ["Pedir assinatura", "Manda o contrato para o cliente assinar."], ["Entreguei", "Registra uma entrega combinada, com link ou observação."], ["Adicionar entregável", "Inclui mais uma entrega no contrato."], ["Abrir implantação (D0 hoje)", "Começa a contar os 7 primeiros dias."], ["Salvar meta", "Guarda a meta de faturamento do ciclo."], ["Relatório do ciclo (renovação)", "Prepara o resumo para renovar."], ["Processo de treinamento", "As tarefas prontas de cada fase. Abra a fase e aplique no plano."]] },
    { abrir: "Equipe", titulo: "Equipe", texto: "A conversa interna sobre este cliente. Ele não vê.", itens: [["Mensagem", "Só um recado."], ["Pedido", "Tem uma pessoa responsável e um prazo."], ["Decisão", "Fica fixa no topo da conversa."]] },
    { abrir: "Pagamentos", titulo: "Pagamentos", texto: "A situação dos pagamentos. Valores só aparecem para quem tem essa permissão.", itens: [["Nova cobrança", "Abre a venda no PlacePay."]] },
    { abrir: "Acesso", titulo: "Acesso", itens: [["Link sem senha", "O painel dele, que abre direto. Mande só para o cliente."], ["Usuário dele", "O e-mail com que ele entra. O código chega no WhatsApp."], ["Gerar senha", "Cria uma senha provisória, para quem não usa o código."], ["Criar usuário", "Só aparece quando falta e-mail no cadastro."], ["Desligar", "Bloqueia o usuário. O link sem senha continua abrindo."], ["Religar", "Libera o usuário de novo."], ["Copiar mensagem com os acessos", "Texto pronto com o link e o usuário, para colar na conversa."], ["Cofre de acessos", "Guarde aqui as senhas dos canais, nunca na conversa."], ["Funcionários do cliente", "Cria um login para cada pessoa da empresa dele."]] },
  ] },
  { id: "dossie", rota: r("/contratos/:id/dossie"), paradas: [
    { alvo: "main h1, main h2", titulo: "Dossiê do contrato", texto: "A linha do tempo com provas: o que foi orientado, enviado, visto, feito e revisado em cada tarefa.", itens: [["Voltar", "Volta para a ficha."], ["Imprimir / PDF", "Salva ou imprime o documento."]] },
  ] },

  // ───────── Equipe e WhatsApp
  { id: "canais", rota: r("/canais"), volta: "Pedidos", paradas: [
    { alvo: "main nav", titulo: "As conversas", texto: "Só a equipe lê. Cada cliente tem a sua conversa.", itens: [["Pedidos", "O que alguém espera de você e o que você pediu."], ["Geral", "Assuntos de toda a equipe."], ["Análises para venda", "Pedidos do comercial antes de fechar."], ["Dúvidas técnicas", "Perguntas sobre marketplace."], ["Contratos e financeiro", "Assuntos administrativos."], ["Buscar cliente", "Abre a conversa de um cliente."]] },
    { abrir: "Pedidos", titulo: "Pedidos", itens: [["Com você", "Esperam por você."], ["Você pediu", "Esperam por outra pessoa."], ["Vencidos", "Passaram do prazo."], ["Onde falar o quê", "Qual canal usar em cada situação."], ["Resolver", "Fecha o pedido com a resposta.", S], ["Reabrir", "Se ainda não foi resolvido.", S], ["Vencidos da equipe", "Todos os atrasados. Só a gestão vê."]] },
    { abrir: "Geral", alvo: ["=Escreva para a equipe", "main"], titulo: "Escrever", itens: [["Mensagem", "Só um recado."], ["Pedido", "Escolha a pessoa e o prazo. Ela é avisada no sino."], ["Decisão", "O que ficou combinado. Fica no topo."], ["Enviar", "Publica na conversa."]] },
  ] },
  { id: "atendimento", rota: r("/atendimento"), paradas: [
    { alvo: "main h1", titulo: "Central de atendimento", texto: "Grupos de clientes e conversas diretas numa lista só. Cada mensagem de cliente vira pedido com responsável e prazo, em horário útil.", itens: [["Buscar grupo, cliente ou contato", "Acha a conversa."], ["Situação", "Aguardando atendimento, falta resolver, grupos de clientes, conversas diretas e grupos sem cliente."], ["Responsável", "Mostra só os de uma pessoa."]] },
    { alvo: ["[aria-label='Módulos do atendimento']", "main"], titulo: "Os módulos", itens: [["Conversas", "A lista e a conversa aberta."], ["Prazos, implantações e relatórios", "A fila em tabela, as implantações e os relatórios da semana."], ["Agenda", "Abre a agenda."], ["Casos S.E.L.O.", "Problemas que só fecham com prova."]] },
    { alvo: ["form", "main"], titulo: "Responder", texto: "Escreva e envie pelo número da Place2u. Os pedidos abertos aparecem como cartão na conversa.", itens: [["Agendar reunião com o consultor ou o CS do cliente", "Escolha o dia: aparecem só o consultor e o CS do cliente. Toque no horário e marque.", S], ["Usar modelo de mensagem", "Textos prontos com o nome do cliente e o link do painel."], ["Sugerir resposta com IA", "Escreve um rascunho; você confere antes de enviar."], ["Dados do cliente", "Contrato, quem cuida, próxima reunião, plano e casos abertos."], ["Não precisa", "Tira da fila o que não pede resposta.", S], ["Resolvido", "Fecha o pedido que precisava de solução.", S]] },
  ] },
  { id: "comunicar", rota: r("/comunicar"), paradas: [
    { alvo: "main h1", titulo: "Falta comunicar", texto: "Trabalho feito que o cliente ainda não sabe. Entregar e comunicar são coisas diferentes.", itens: [["O que mostrar", "Feito e não comunicado, envio que falhou, reunião sem plano, cliente sem próxima reunião, contrato terminando e cliente sem grupo."], ["Responsável", "Mostra só os de uma pessoa."], ["Buscar cliente", "Filtra a lista enquanto você digita."]] },
    { alvo: ["table", "main"], titulo: "Enviar", itens: [["Enviar para o cliente", "Abre a mensagem pronta. Você confere, ajusta e escolhe o grupo ou a conversa.", S], ["Agendar", "Escolhe o dia e a hora."], ["Não precisa enviar", "Tira da lista o que não interessa ao cliente.", S]] },
  ] },
  { id: "selo", rota: r("/selo"), volta: "Abertos", paradas: [
    { alvo: "main h1", titulo: "Casos S.E.L.O.", texto: "Segurar, encontrar a causa, lacrar e observar. O problema só fecha com prova de que não voltou em 30 dias.", itens: [["Abrir caso", "O mesmo problema no mesmo cliente soma no caso que já existe.", S], ["Abertos", "Casos que ainda não chegaram ao selo."], ["Atrasados", "Passaram do prazo da etapa."], ["Já voltaram", "Voltaram uma vez ou mais."], ["Selados", "Causa, trava e 30 dias comprovados."], ["O método", "Quem faz o quê, as linhas de proteção, quem decide e o guia de causas."]] },
    { alvo: ["[data-head]", "main ul"], titulo: "Para a liderança", texto: "A gestão vê todos os casos por consultor e confere cinco selos por consultor no mês. A liderança não preenche a ficha: orienta quem conduz.", itens: [["A conferir", "Selados que ainda não tiveram a prova conferida."]] },
  ] },
  { id: "mensagens", rota: r("/mensagens"), paradas: [
    { alvo: "=Nova conversa", titulo: "Nova conversa", texto: "Digite o WhatsApp com DDD para falar com um número que ainda não está na lista." },
    { alvo: "=Todas", titulo: "A lista", texto: "Clique em uma conversa para abrir. As respostas saem pelo número da empresa.", itens: [["Não lidas", "O que ninguém abriu."], ["Clientes", "Números ligados a um cliente."], ["Equipe", "Pessoas do time."], ["Outros", "Números sem cadastro."], ["Buscar nome ou número", "Filtra a lista."], ["Dados do contato", "Na conversa aberta, mostra quem é e abre a ficha.", S]] },
  ] },
  { id: "automacoes", rota: r("/automacoes"), volta: "Fluxos", paradas: [
    { alvo: ["main [role=switch]", "main h1"], titulo: "Envio real", texto: "Desligado, tudo é simulado e ninguém recebe nada. Ligado, clientes e equipe recebem as mensagens de verdade." },
    { abrir: "Fluxos", titulo: "Fluxos", texto: "Cada linha é uma mensagem automática. A chave ao lado liga ou desliga só aquela. Clique no nome para editar.", itens: [["Ver prévia com um compromisso real", "Mostra o texto pronto, sem enviar.", S], ["Enviar teste", "Manda só para o número que você digitar.", S], ["Só entre 08h e 20h", "Segura o envio fora desse horário.", S]] },
    { abrir: "Fila de envios", titulo: "Fila de envios", texto: "O que vai sair, o que saiu e o que deu erro.", itens: [["Processar agora", "Envia o que já está na hora, sem esperar a próxima rodada."]] },
  ] },
  { id: "whatsapp", rota: r("/whatsapp"), paradas: [
    { alvo: "#Número da empresa", titulo: "Número da empresa", texto: "No celular da empresa, abra Aparelhos conectados, toque em Conectar aparelho e leia o código.", itens: [["Conectar número", "Mostra o código para ler.", S], ["Enviar teste", "Manda uma mensagem para o número que você digitar.", S]] },
    { alvo: "main [role=switch]", titulo: "Módulo Mensagens", texto: "Liga ou desliga para todos a fila de atendimento, as conversas, a conversa da equipe e as automações. Desligado, nada sai sozinho." },
  ] },

  // ───────── Gestão
  { id: "entrega", rota: r("/gestao"), volta: "Prestadores", paradas: [
    { alvo: "main h1", titulo: "Central de entrega", texto: "O que foi entregue, onde sobra agenda e quem precisa ser chamado.", itens: [["30 dias", "Troque o período da conta: 30, 60 ou 90 dias."], ["Resolver", "Leva direto ao que causou o alerta."]] },
    { abrir: "Prestadores", titulo: "Prestadores", texto: "Uma linha por pessoa. Clique para abrir os detalhes.", itens: [["Sinal", "Atenção, ajustar ou em dia."], ["Carteira", "Quantos clientes atende."], ["Entrega", "Encontros feitos e o total previsto."], ["Registro", "Quantos foram registrados."], ["Faltas", "Encontros em que o cliente não veio."], ["Parados", "Clientes sem contato."], ["Ocupação", "Quanto da agenda está em uso."], ["Buracos", "Horários livres sem nada marcado."]] },
    { abrir: "Progresso", titulo: "Progresso", texto: "Como cada consultor está levando os clientes pela trilha. Só diretoria e heads veem.", itens: [["Consultor", "Clique para ver os clientes dele."], ["Tarefas em 30 dias", "Quantas os clientes dele concluíram no último mês."], ["Parados", "Clientes há 14 dias sem concluir uma tarefa."], ["Estratégia conferida", "Trilhas já validadas por um especialista."]] },
    { abrir: "Estimular", titulo: "Estimular", texto: "Clientes há 30 dias sem encontro, que nunca tiveram um ou que faltaram duas vezes, e sem nada marcado. Copie o convite e chame." },
    { abrir: "Consumo alto", titulo: "Consumo alto", texto: "Clientes que usam mais encontros do que contrataram." },
    { abrir: "Todos os clientes", titulo: "Todos os clientes", itens: [["Uso da cota", "Encontros feitos e contratados."], ["Último", "O encontro mais recente."], ["Próximo", "O próximo marcado."], ["Por quê", "O motivo da situação."], ["Chamar", "Copia o convite ou abre o WhatsApp."], ["Consultor", "Quem atende."]] },
    { abrir: "Avaliações", titulo: "Avaliações", texto: "As notas de 1 a 5 que os clientes deram. Só diretoria e heads leem.", itens: [["Reuniões", "Notas das reuniões."], ["Aulas", "Notas das aulas."], ["Até 3 estrelas", "As que pedem atenção primeiro."], ["Buscar cliente, consultor ou comentário", "Filtra a lista."], ["Quem avaliou", "O cliente."], ["Sobre", "A reunião ou a aula avaliada."], ["Comentário", "O que ele escreveu."]] },
  ] },
  { id: "dinamica", rota: r("/dinamica"), paradas: [
    { alvo: "main h1", titulo: "Dinâmica do time", texto: "Um bloco por pessoa: horas por tipo de compromisso, cota dos contratos e o que está atrasado.", itens: [["Semana", "Mostra uma semana."], ["Mês", "Mostra o mês inteiro."], ["Anterior", "Volta um período."], ["Próximo", "Avança um período."]] },
  ] },
  { id: "parceiros", rota: r("/especialistas"), paradas: [
    { alvo: "=Novo parceiro", titulo: "Novo parceiro", texto: "Nome, função e e-mail do Google. Com uma senha, a pessoa já entra no painel." },
    { alvo: ["table", "main ul"], titulo: "A equipe", texto: `Clique no nome para abrir agenda, horários e dados. ${TABELA}`, itens: [["Função", "O que a pessoa faz."], ["Área", "O setor dela."], ["Clientes", "Quantos atende."], ["Falta", "O que ainda não foi preenchido no cadastro."], ["Buscar por nome, função ou área", "Filtra a lista enquanto você digita."]] },
  ] },
  { id: "parceiro", rota: r("/especialistas/:id"), paradas: [
    { alvo: "#Janelas de disponibilidade", titulo: "Horários de atendimento", texto: "Só dá para marcar dentro destas faixas.", itens: [["faixa", "Acrescenta um horário no dia."], ["Remover faixa", "Tira o horário."], ["Reunião com cliente", "Clique nos tipos que você aceita em cada faixa."]] },
    { alvo: "#Agenda iCal", titulo: "Agenda iCal", texto: "Liga o painel ao calendário que você já usa.", itens: [["Copiar", "Link para ver suas reuniões no celular."], ["Mostrar", "Mostra o link inteiro."], ["Gerar link novo", "O link antigo para de funcionar. Use se ele vazou."], ["Onde acho o link?", "Como pegar o endereço no Google."], ["Tipo da agenda", "Trabalho mostra o nome das reuniões. Pessoal mostra só Ocupado."], ["Conectar", "Traz a agenda de fora. Ninguém marca em cima."]] },
    { alvo: "#Agenda Google", titulo: "Agenda Google", itens: [["Conectar minha agenda Google", "Entra com a sua conta do Google."]] },
    { alvo: "#Clientes", titulo: "Clientes e sessões", texto: "Quem a pessoa atende, as próximas sessões e o que ficou sem registro." },
    { alvo: "=Salvar", titulo: "Salvar", texto: "Mudou um horário ou um dado? Só vale depois de clicar aqui." },
    { alvo: "=Função contratada", titulo: "Dados e capacidade", itens: [["Função contratada", "O que a pessoa faz. Define as telas que ela vê."], ["Área que cuida", "O assunto ou marketplace dela."], ["Mercado Livre", "Clique nos canais em que ela atende."], ["Nível na fila das consultorias", "A ordem em que recebe novas consultorias."], ["Consultorias por mês (teto)", "O máximo no mês. Vazio é sem limite."], ["Capacidade de carteira", "Quantos clientes consegue atender."], ["Consultor de referência da carteira", "Quem é o contato técnico do analista."], ["E-mail do Google", "Para cruzar com a agenda."], ["WhatsApp", "Recebe lembretes de reunião."], ["Cor", "A cor da pessoa no calendário."], ["Ordem no multicalendário", "A posição na lista da equipe."], ["Papel no painel", "Até onde vão os dados que ela alcança."], ["Nova senha do painel", "Troca a senha de entrada da pessoa."], ["Setores (o conteúdo que vê)", "Quais aulas e materiais aparecem para ela."]] },
  ] },
  { id: "saude-clientes", rota: r("/acompanhamento"), paradas: [
    { alvo: "=Mapa de calor", titulo: "Mapa de calor", texto: "Um bloco por cliente, os mais graves primeiro. Clique para abrir a ficha. A bandeirinha mostra quem está com resultado, mas não muda a cor." },
    { alvo: "=O que precisa de decisão hoje", titulo: "O que precisa de decisão hoje", texto: "O que resolver primeiro. Muda sozinho conforme a equipe age." },
    { alvo: "#Contratos perto do fim", titulo: "Contratos perto do fim", texto: "Com 60 dias, preparar. Com 30, conversar. Com 15, decidir. Clique no cliente para registrar os problemas da operação, os benefícios e abrir o kit." },
    { alvo: ["=Críticos", "=Acompanhar"], titulo: "O quadro", texto: "Cada cliente com o motivo, quem atende e o próximo passo.", itens: [["Críticos", "Pedem ação hoje."], ["Acompanhar", "Podem virar críticos."], ["Em dia", "Sem sinal de alerta."], ["Mudar situação", "Você muda a cor com um motivo. Vale 14 dias e fica no histórico.", S], ["Tipo de problema", "Crítico abre um caso S.E.L.O. e avisa o head.", S], ["Salvar situação", "Grava a mudança.", S], ["Usar a leitura do sistema", "Na ficha do cliente, desfaz a marcação da equipe.", S]] },
  ] },
  { id: "acompanhamento", rota: r("/desenvolvimento"), paradas: [
    { alvo: ["table", "main ul"], titulo: "Acompanhamento de contratos", texto: `Cada parceiro, a carteira que atende e como está a entrega. Clique no nome para abrir. ${TABELA}`, itens: [["Filtrar", "Mostra só uma parte da equipe."], ["Pedem atenção", "Clientes críticos ou para acompanhar."], ["Capacidade", "Quanto ainda consegue atender."], ["Último alinhamento", "Quando foi a última conversa registrada."], ["Buscar parceiro, função ou canal", "Filtra a lista enquanto você digita."], ["Início", "Quando o contrato começou."], ["Status", "Como a liderança classifica a entrega. A explicação de cada um está abaixo da tabela."]] },
    { alvo: "=Requisitos técnicos", titulo: "Requisitos técnicos", texto: "A lista do que é conferido em cada função. Aqui você inclui ou retira um requisito." },
    { alvo: "=Estilo de comunicação", titulo: "Estilo de comunicação", texto: "Como cada pessoa prefere conversar e receber um pedido." },
  ] },
  { id: "acompanhamento-pessoa", rota: r("/desenvolvimento/:id"), paradas: [
    { alvo: ["#Seu perfil", "#Perfil", "main h2"], titulo: "Perfil", texto: "Função, escopo e preferências da pessoa.", itens: [["Status", "Como está a entrega desta pessoa. A explicação aparece ao escolher."], ["Posso contar para", "No que ela ajuda além do contrato. Só a liderança vê."], ["Capacidade · consultoria", "Quantos clientes de consultoria consegue atender."], ["Capacidade · assessoria", "Quantos de assessoria."], ["Ponto focal técnico", "A quem ela recorre nas dúvidas."], ["Início do contrato", "Desde quando presta serviço."], ["Aniversário", "Opcional."], ["Estilo de comunicação · DISC (%)", "Informado pela própria pessoa. Só ajuda a combinar com o cliente."], ["Salvar", "Só vale depois de salvar."]] },
    { alvo: "#Carteira", titulo: "Carteira", texto: "Os clientes atendidos, a cor de cada um e o motivo. Clique para abrir a ficha." },
    { alvo: "#Requisitos técnicos", titulo: "Requisitos técnicos", texto: "A nota de cada requisito e como mudou com o tempo.", itens: [["Registrar conferência", "Guarda as notas de hoje."]] },
    { alvo: "#Ocorrências e alinhamentos", titulo: "Ocorrências e alinhamentos", texto: "O que aconteceu e o que foi combinado.", itens: [["Registrar", "Inclui uma ocorrência ou um combinado."], ["Conferido", "O combinado foi cumprido."], ["Retorno enviado ao parceiro", "O que foi dito à pessoa."], ["Ajuste acordado", "O que vai mudar."], ["Conferir em", "O dia de verificar se mudou."]] },
  ] },
  { id: "rituais", rota: r("/rituais"), paradas: [
    { alvo: "=Novo ritual", titulo: "Novo ritual", texto: "Defina uma vez e as próximas semanas entram na agenda de todos os participantes.", itens: [["Quem conduz", "A pessoa responsável.", S], ["Periodicidade", "Toda semana, a cada 15 dias ou mensal.", S], ["Salvar e gerar", "Cria os encontros na agenda.", S]] },
    { alvo: "=Formação de consultores", titulo: "Modelos prontos", texto: "Clique em um deles para começar já preenchido." },
    { alvo: ["table", "main ul"], titulo: "Rituais ativos", texto: TABELA, itens: [["Quando", "O dia e a hora."], ["Repete", "De quanto em quanto tempo."], ["Conduz", "Quem conduz."], ["Pessoas", "Quantas participam."], ["Buscar ritual ou quem conduz", "Filtra a lista enquanto você digita."]] },
  ] },
  { id: "prestadores", rota: r("/prestadores"), volta: "Estrutura", paradas: [
    { alvo: "=Novo prestador", titulo: "Cadastrar", itens: [["Novo prestador", "Cadastra uma pessoa: CNPJ, função e vínculo."], ["Importar", "Traz vários de uma vez, de uma lista."], ["Ligar às pessoas do painel", "Junta o cadastro PJ ao login de quem já está no sistema."], ["Link de autocadastro", "A própria pessoa preenche os dados."]] },
    { alvo: "=Estrutura", titulo: "As listas", itens: [["Estrutura", "Quem presta serviço todo mês."], ["Banco de avulsos", "Quem é chamado de vez em quando."], ["Aguardando aprovação", "Enviaram o cadastro e esperam você."], ["Desligados", "Não prestam mais serviço."]] },
    { alvo: ["table", "main ul"], titulo: "A tabela", texto: `Clique no nome para abrir o cadastro. ${TABELA}`, itens: [["Última nota", "A nota fiscal mais recente."], ["Certificado", "O certificado digital usado para emitir nota."], ["Cadastro", "O que falta preencher."], ["Copiar link", "O portal da pessoa."], ["Buscar por nome, função, CNPJ ou e-mail", "Filtra a lista enquanto você digita."], ["Grupo", "Liderança, consultores, analistas e outros."]] },
  ] },
  { id: "notas-pj", rota: r("/prestadores/notas"), paradas: [
    { alvo: "=Gerar sugestões", titulo: "O passo a passo do mês", itens: [["Gerar sugestões", "1. Calcula quanto cada um deve faturar."], ["Liberar no portal", "2. A pessoa passa a ver o valor no portal dela."], ["Conciliação", "Baixa a planilha para o contador."], ["Mês anterior", "Vê o mês passado."], ["Próximo mês", "Avança um mês."]] },
    { alvo: ["table", "main ul"], titulo: "As notas", texto: "Abra a pessoa para conferir a nota que chegou.", itens: [["Aprovar", "A nota está certa.", S], ["Reprovar", "Devolve com o motivo.", S], ["Marcar paga", "Depois de fazer o pagamento.", S], ["Emitir pelo sistema", "Emite a nota para quem tem a emissão automática.", S], ["Buscar prestador ou situação", "Filtra a lista enquanto você digita."], ["Valor", "Quanto a pessoa fatura no mês."], ["Situação", "Em que passo está a nota."]] },
  ] },
  { id: "rh-rotinas", rota: r("/prestadores/rh"), paradas: [
    { alvo: "=Pessoa", titulo: "Lançar", itens: [["Pessoa", "Cadastra quem é CLT ou estagiário. Abre a lista de admissão."], ["Ausência", "Férias, atestado ou o recesso combinado com um prestador."], ["Vaga", "Abre a lista da seleção e a relação de candidatos."], ["Rodar agora", "Gera os lotes do mês e os avisos do dia."]] },
    { alvo: "=Processos", titulo: "As abas", itens: [["Processos", "Admissão, saída e vagas, cada uma com os passos e os prazos."], ["Vales do mês", "Transporte e alimentação: confira os dias, aprove e baixe a planilha."], ["Férias e ausências", "O que foi lançado e o que espera aprovação."], ["CLT e estágio", "O cadastro, com o saldo de férias e de recesso."]] },
  ] },
  { id: "minhas-notas", rota: r("/minhas-notas-pj"), paradas: [{ alvo: ["main h1", "main"], titulo: "Minhas notas PJ", texto: "O valor do mês para faturar, o envio da sua nota e a situação do pagamento." }] },

  // ───────── Capacitação
  { id: "montar-plano", rota: r("/treinos"), paradas: [
    { alvo: "=Buscar conteúdo", titulo: "1. Busque", texto: "Escreva o problema do cliente, como “vendas caíram”, ou clique em um dos assuntos.", itens: [["Toda a biblioteca", "Troque para ver só as aulas-chave ou as suas favoritas."], ["Para o cliente", "Tarefas e aulas que ele faz."], ["Para a equipe", "Tarefas que são do time."], ["Canal", "Filtra por marketplace."], ["Formato", "Filtra por tipo de conteúdo."]] },
    { alvo: "main [aria-label^='Pôr no plano']", titulo: "2. Escolha", texto: "Este botão põe o conteúdo no plano. Clique no título para ver o passo a passo antes." },
    { alvo: ["#Plano do cliente", "=Ver o plano"], titulo: "3. Crie o plano", texto: "Escolha o cliente, mude a ordem e o que é obrigatório e confirme. Aparece no painel dele.", itens: [["Cliente", "De quem é o plano."]] },
    { alvo: "=Gerenciar a biblioteca", titulo: "A biblioteca", texto: "Todos os conteúdos em uma tabela. Clique em um para editar. Cada mudança fica no Histórico e dá para voltar ao que era antes." },
  ] },
  { id: "cursos", rota: r("/cursos"), paradas: [
    { alvo: "=Nome do novo curso", titulo: "Criar um curso", texto: "Escreva o nome e clique em Criar curso. Ele nasce como rascunho e nenhum cliente vê." },
    { alvo: ["table", "main ul"], titulo: "Os cursos", texto: `Clique no nome para montar as aulas. ${TABELA}`, itens: [["Plataforma", "O marketplace do curso."], ["Módulos", "Quantas partes ele tem."], ["Quem vê", "Cliente, equipe ou um setor."], ["Situação", "Rascunho ou publicado."], ["Buscar curso", "Filtra a lista enquanto você digita."]] },
    { alvo: "=Divulgar e vender", titulo: "Divulgar e vender", texto: "Abre o portal, onde você define preço e página de cada curso." },
    { alvo: "=Configurar escola e certificado", titulo: "Escola e certificado", texto: "Nome, capa, cor e o texto do certificado." },
  ] },
  { id: "curso", rota: r("/cursos/:id"), paradas: [
    { alvo: ["=Novo módulo", "main"], titulo: "Montar o curso", itens: [["Novo módulo", "Cria uma parte do curso."], ["Adicionar aula", "Cria uma aula ou usa uma da biblioteca."], ["Subir módulo", "Muda a ordem."], ["Descer módulo", "Muda a ordem."], ["Apagar módulo", "As aulas continuam na biblioteca."], ["Tirar do curso", "A aula continua na biblioteca."], ["Aula-chave", "Dentro da aula. Marque as mais importantes: elas aparecem primeiro para quem assiste."], ["Para quem é o curso", "A descrição que aparece para quem assiste.", S], ["Cliente", "Clique em quem pode ver: setores da equipe ou clientes."], ["Seção na escola", "Em que grupo o curso aparece."]] },
    { alvo: "#Publicação", titulo: "Publicação", itens: [["Publicado", "Desligado, nenhum cliente vê.", S], ["Incluso no contrato", "Todo cliente com contrato ativo vê.", S], ["apagar curso", "Apaga o curso. As aulas ficam na biblioteca."], ["Histórico", "Quem mudou o curso, quando e o quê."]] },
    { alvo: "#Portal de cursos", titulo: "Portal de cursos", texto: "Coloque o curso na página pública, com preço." },
    { alvo: "#Atribuir à equipe", titulo: "Atribuir à equipe", texto: "Escolha quem precisa assistir e em quantos dias.", itens: [["Todo novato", "Quem entrar recebe sozinho."], ["Setor", "Uma área inteira."], ["Pessoa", "Uma pessoa só."], ["Prazo em dias", "Vazio é sem prazo."]] },
    { alvo: "#Acesso avulso", titulo: "Acesso avulso", texto: "Libera o curso para um cliente que não tem direito pelo contrato.", itens: [["Buscar cliente para liberar", "Escolha o cliente e ele ganha acesso."]] },
  ] },
  { id: "portal", rota: r("/portal-cursos"), volta: "Leads", paradas: [
    { alvo: "=Copiar link de cadastro", titulo: "Divulgar", itens: [["Copiar link de cadastro", "A página em que a pessoa se cadastra sozinha."], ["Configurar", "Dias de aulas abertas, preços e o envio para o CRM."]] },
    { abrir: "Leads", titulo: "Leads", texto: "Quem se cadastrou. Clique no nome para ver o que respondeu e mudar a etapa.", itens: [["Chamar primeiro", "Os mais interessados."], ["Novo", "Ninguém falou com eles ainda."], ["Em contato", "A conversa começou."], ["Negociando", "Perto de fechar."], ["Virou cliente", "Fecharam."], ["Sem interesse", "Não querem agora."], ["Buscar por nome, empresa, nicho", "Filtra a lista enquanto você digita."], ["Interesse", "O que a pessoa quer resolver."], ["Faturamento", "Quanto vende por mês."], ["Comprou", "Quanto já gastou em aulas."], ["Chegou", "O dia do cadastro."]] },
    { abrir: "Vendas", titulo: "Vendas", texto: "As aulas e cursos comprados.", itens: [["Buscar por pessoa ou item", "Filtra a lista."], ["Item", "O que foi comprado."], ["Quem", "Quem comprou."], ["Situação", "Se já foi pago."]] },
    { abrir: "Cursos e páginas", titulo: "Cursos e páginas", texto: "Clique em um curso para mudar o preço e o texto da página.", itens: [["Preço por aula", "Quanto custa cada aula."], ["Cadastros", "Quantas pessoas vieram por ele."], ["Portal", "Se está na página pública."]] },
  ] },
  { id: "portal-curso", rota: r("/portal-cursos/:id"), paradas: [
    { alvo: "main h1", titulo: "Página do curso", itens: [["Preço por aula (R$)", "Vazio usa o preço padrão."], ["Curso inteiro (R$)", "Vazio vende só aula por aula."], ["Escolher quais aulas são abertas ou pagas", "Abre a montagem do curso."], ["Chamada", "O título da página. Entre asteriscos fica laranja."], ["O que aprende", "Um item por linha."], ["Para quem é", "Um item por linha."], ["Salvar", "Só vale depois de salvar."], ["Abertura", "O texto abaixo do título."], ["Texto do botão", "O que está escrito no botão de cadastro."]] },
  ] },
  { id: "aprender", rota: r("/aprender"), paradas: [
    { alvo: "#Para você fazer", titulo: "Para você fazer", texto: "Os cursos que pediram para você assistir, com prazo." },
    { alvo: ["[data-aulas-fixas]", "main h1"], titulo: "Comece por aqui", itens: [["Aulas-chave", "As mais importantes, escolhidas pela gestão."], ["Suas favoritas", "As que você marcou com a estrela, dentro da aula."]] },
    { alvo: "=Buscar curso", titulo: "Biblioteca", texto: "Todos os cursos, separados por plataforma. Clique em uma capa para assistir. A aula conclui com 85% do vídeo visto.", itens: [["Em andamento", "Começou e não terminou."], ["Não começou", "Ainda não abriu."], ["Assistido", "Concluídos."]] },
    { alvo: "main table:has(th:nth-child(4):last-child)", titulo: "A equipe assistindo", texto: "Só a liderança vê.", itens: [["Trilhas do escopo", "Se a pessoa está em dia com o que foi pedido."], ["Aulas concluídas", "Quantas terminou de verdade."], ["Último vídeo", "Quando assistiu pela última vez."]] },
  ] },
  { id: "aprender-curso", rota: r("/aprender/curso/:id"), paradas: [
    { alvo: ["video", "iframe", "main h1", "main"], titulo: "Assistir", texto: "Clique na barra do vídeo para voltar a qualquer parte já vista. A aula conclui com 85% assistido. No fim, dê uma nota de 1 a 5." },
  ] },
  { id: "duvidas", rota: r("/duvidas"), paradas: [
    { alvo: "#Grupos que entram", titulo: "Grupos que entram", texto: "Escolha quais grupos do WhatsApp são lidos.", itens: [["Buscar grupos", "Atualiza a lista de grupos."]] },
    { alvo: "#Ranking de dúvidas", titulo: "Ranking", texto: "O que os clientes mais perguntam, e se já existe uma aula que resolve.", itens: [["Analisar dúvidas", "Lê as mensagens novas e refaz a lista."]] },
  ] },

  // ───────── Configurações
  { id: "configuracoes", rota: r("/configuracoes"), paradas: [
    { alvo: "main ul", titulo: "Configurações", texto: "O que se ajusta uma vez. Clique para abrir.", itens: [["Permissões e usuários", "Quem entra e o que cada um vê."], ["Integrações", "WhatsApp, Google, CRM, pagamentos e Discord."], ["Plataforma (white label)", "Outras consultorias que usam o sistema."], ["Prestadores PJ", "Prazos e regras das notas."], ["Termos de uso", "O texto e quem já aceitou."], ["Ao vivo e acessos", "Quem está usando agora."], ["Inteligência artificial", "As chaves e o uso."]] },
  ] },
  { id: "permissoes", rota: r("/permissoes"), paradas: [
    { alvo: "#Link de cadastro da equipe", titulo: "Link de cadastro", texto: "Mande para quem vai entrar. A pessoa preenche e só acessa depois que você permitir.", itens: [["Criar o link", "Gera o endereço."]] },
    { alvo: ["=Copiar mensagem para o grupo", "=Ver quem falta"], titulo: "Quem já entrou", itens: [["Copiar mensagem para o grupo", "Um texto pronto para chamar quem falta."], ["Ver quem falta", "A lista de quem nunca entrou."]] },
    { alvo: "#O que cada tipo de usuário vê", titulo: "O que cada tipo vê", texto: "Escolha um tipo e marque cada tela. Clique em Salvar no fim.", itens: [["Não vê", "A tela some do menu."], ["Só vê", "Consulta, sem mudar nada."], ["Altera", "Vê e muda."], ["Consultor", "Escolha aqui o tipo que vai editar."], ["Alcance de cada perfil de acesso", "Até onde vão os dados de cada perfil."]] },
    { alvo: "#Diretoria", titulo: "Cada pessoa", itens: [["Perfil de", "Até onde vão os dados que ela alcança."], ["Vê valores pagos pelos clientes", "Desmarcado, ela vê só ativo, pendente ou suspenso."], ["Usa Minhas finanças", "Libera as finanças pessoais."], ["Ver como", "Abre o painel como a pessoa vê, sem mudar nada."], ["Desativar", "Tira o acesso. Dá para reativar."]] },
  ] },
  { id: "integracoes", rota: r("/integracoes"), paradas: [
    { alvo: "main h1", titulo: "Integrações", texto: "Cada cartão é uma ligação com outro sistema.", itens: [["Todas", "Mostra todas."], ["Pendentes", "Só o que falta ligar."], ["Atualizar", "Confere a situação de novo."]] },
    { alvo: "#Agenda e reuniões", titulo: "Em cada cartão", itens: [["Configurar", "Onde você cola a chave ou o endereço."], ["Testar", "Confere se está funcionando."], ["Copiar", "O endereço que o outro sistema usa."], ["O que chegou", "As últimas mensagens recebidas."]] },
  ] },
  { id: "plataforma", rota: r("/plataforma"), paradas: [
    { alvo: "=Criar consultoria", titulo: "Nova consultoria", texto: "Cria um sistema separado para outra empresa, com plano e login do dono.", itens: [["Teste grátis (dias)", "Quantos dias pode usar antes de pagar."], ["Ver a vitrine", "A página em que se compra um plano."]] },
    { alvo: "#Planos", titulo: "Planos", texto: "Preço, limites e o que cada plano libera. Clique para editar.", itens: [["Novo plano", "Cria mais um."], ["Essencial", "Clique em um plano para mudar preço, limites e módulos."]] },
    { alvo: "#Consultorias", titulo: "Consultorias", texto: "Quem usa, em que plano e desde quando." },
    { alvo: "#Eventos de pagamento", titulo: "Eventos de pagamento", texto: "Os avisos de compra recebidos." },
  ] },
  { id: "pj-config", rota: r("/prestadores/config"), paradas: [
    { alvo: "#Tomador", titulo: "Tomador", texto: "Os dados da empresa que contrata. Nota emitida para outro CNPJ é recusada.", itens: [["Salvar tomador", "Guarda os dados."], ["Razão social", "O nome da empresa no CNPJ."], ["E-mail para as notas", "Para onde as notas são enviadas."], ["CEP", "O endereço que sai na nota."], ["Código IBGE do município", "O número da cidade, pedido na nota."]] },
    { alvo: "#Prazo e nota padrão", titulo: "Prazo e nota", texto: "Até que dia a nota precisa chegar e o código do serviço.", itens: [["Dia limite para a nota chegar", "Vale para o mês todo."], ["Código de tributação nacional (cTribNac)", "6 números. Cada prestador pode ter o seu."]] },
    { alvo: "#Régua de lembretes", titulo: "Lembretes", texto: "Quantos dias antes e depois do prazo avisar.", itens: [["Dias antes do prazo", "Vazio não lembra antes."], ["Dias de atraso", "Lembra a pessoa e avisa a gestão."], ["Dias sem nota", "Avisa a gestão."], ["Salvar régua", "Só vale depois de salvar."]] },
    { alvo: "#Autocadastro por link", titulo: "Autocadastro", texto: "O link em que o próprio prestador preenche os dados." },
    { alvo: "#Emissão automática", titulo: "Emissão automática", texto: "Para o sistema emitir a nota pelo prestador." },
  ] },
  { id: "termos", rota: r("/termos-de-uso"), paradas: [
    { alvo: "=Nova versão", titulo: "Nova versão", texto: "Escreva o texto e a data em que passa a ser obrigatório. Depois dela, só entra quem aceitar." },
    { alvo: ["table", "main ul"], titulo: "As versões", texto: "Clique em um termo para ler e ver quem aceitou.", itens: [["Para quem", "Clientes ou equipe."], ["Obrigatório desde", "A data limite."], ["Aceites", "Quantas pessoas aceitaram."], ["Buscar termo", "Filtra a lista enquanto você digita."]] },
  ] },
  { id: "ao-vivo", rota: r("/ao-vivo"), paradas: [
    { alvo: "#Quem está online", titulo: "Quem está online", texto: "As pessoas com o sistema aberto agora e em que tela." },
    { alvo: "#Telas com mais tempo", titulo: "Telas com mais tempo", texto: "Onde a equipe e os clientes passam mais tempo." },
    { alvo: "#De onde entram", titulo: "De onde entram", texto: "País e região dos acessos." },
    { alvo: "#Últimos acessos", titulo: "Últimos acessos", texto: "Quem entrou, quando e de onde." },
  ] },
  { id: "ia", rota: r("/ia"), paradas: [
    { alvo: "#OpenAI", titulo: "OpenAI", texto: "A chave usada no dia a dia, como a leitura da reunião ao vivo.", itens: [["Testar e salvar", "Confere a chave antes de guardar."]] },
    { alvo: "#Anthropic", titulo: "Anthropic", texto: "A chave que cria o plano de ação depois da reunião. Sem chave, o sistema usa regras prontas." },
  ] },
  { id: "primeiros-passos", rota: r("/primeiros-passos"), paradas: [
    { alvo: "main ul", titulo: "Primeiros passos", texto: "Abra um passo para ver como fazer. Clique na bolinha quando terminar." },
  ] },
  { id: "cobrar", rota: r("/cobrar"), paradas: [
    { alvo: "=Nova cobrança", titulo: "Cobrar um cliente", itens: [["Nova cobrança", "Monte a condição e gere o link."], ["Meus links", "Os que você já criou, com a situação."], ["Extrato", "O que foi pago."]] },
    { alvo: "=Valor total (R$)", titulo: "A condição", itens: [["Produto", "O que está vendendo."], ["À vista", "Um pagamento só."], ["Pix + cartão", "Uma parte em cada."], ["PlayParcela", "Parcelas combinadas com o cliente."], ["Personalizado", "Você define cada parcela."]] },
    { alvo: "=Só gerar o link", titulo: "Enviar", texto: "Preencha os dados do cliente e gere o link. Marque a opção do WhatsApp para mandar na hora." },
  ] },
];

/** o painel do cliente */
export const GUIA_CLIENTE: Guia[] = [
  { id: "cliente-painel", rota: /^\/(c\/[^/]+|meu)\/?$/, paradas: [
    { titulo: "Este é o seu painel", texto: "Aqui ficam suas reuniões, tarefas, aulas e pagamentos. Veja em um minuto onde está cada coisa." },
    { alvo: "#inicio", titulo: "Comece sempre por aqui", texto: "O seu próximo passo, o que você contratou e quantas reuniões ainda tem. Se você tem mais de um contrato, troque pelos botões com o nome do consultor." },
    { alvo: "#trilha", titulo: "Sua trilha", texto: "De vendedor a empresário do e-commerce. Cada caixa é uma tarefa: conclua todas para resolver o problema da etapa e abrir a próxima.", itens: [["Trocar imagem", "Muda só a sua imagem. A evolução continua igual."], ["Começar tarefa", "Abre o passo a passo e define o prazo."], ["Competências técnicas", "A sua caixa de ferramentas: cada uma abre uma ferramenta de trabalho."], ["Comportamento", "Como um empresário age no dia a dia."], ["Quero desenvolver", "Escolhe a sua prioridade e avisa o consultor."], ["Conquistas", "O que você já conquistou e o que falta."], ["Enviar resposta", "Conte como foi a semana. Também conta na sua evolução."]] },
    { alvo: "#reunioes", titulo: "Suas reuniões", itens: [["Entrar", "Abre a sala de vídeo no navegador. Não precisa instalar nada.", S], ["Confirmar presença", "Avisa o consultor que você vem.", S], ["Remarcar", "Escolha outro horário, até 24 horas antes.", S], ["Cancelar", "Desmarca a reunião.", S], ["Reuniões anteriores", "O resumo, o que ficou combinado e a gravação."]] },
    { alvo: "#marcar", titulo: "Marcar reunião", texto: "Escolha o dia e clique em um horário. Só aparecem os que o consultor tem livres.", itens: [["Anteriores", "Volta para datas mais próximas."], ["Hoje", "Volta para hoje."], ["Próximos", "Mostra mais dias."]] },
    { alvo: "#tarefas", titulo: "Seu plano de ação", texto: "Clique em uma tarefa para ver o passo a passo e marcar como feita.", itens: [["Para você fazer", "Depende de você. Comece pela data mais próxima."], ["Com", "O que o consultor e a equipe estão fazendo."], ["Já feito", "O que foi concluído."], ["Lista", "Uma embaixo da outra."], ["Quadro", "Em colunas, por situação."], ["Relatório", "O resumo do andamento."]] },
    { alvo: "#aulas", titulo: "Suas aulas", texto: "Aqui você continua de onde parou e abre as aulas que o seu consultor separou. Em “Ver todas as aulas” ficam os cursos, separados por plataforma. A aula conclui com 85% do vídeo." },
    { alvo: "#pagamentos", titulo: "Seus pagamentos", texto: "Quanto já pagou, o que falta e quando vence.", itens: [["Pagar agora", "Pix, boleto ou cartão. Os juros do cartão aparecem antes de você confirmar."], ["Todas as parcelas", "Valor e data de cada uma."]] },
    { alvo: "#Sua jornada", titulo: "Sua jornada", texto: "O caminho do seu contrato, mês a mês. O que está como Essencial é o mínimo para ter resultado." },
    { alvo: "#Evolução da sua conta", titulo: "Evolução da sua conta", texto: "Escolha o marketplace e o número: vendas, reputação, anúncios, ACOS (quanto do que vendeu foi para anúncio) ou nota." },
    { alvo: "#Resumo das reuniões", titulo: "Resumo das reuniões", texto: "O que foi decidido em cada conversa, para você não precisar lembrar." },
    { alvo: "=Como usar", fora: true, titulo: "Ajuda e ajustes", itens: [["Como usar", "Abre este guia de novo."], ["Personalizar tela", "Esconda as partes que você não usa."], ["Tema Claro", "Troca entre claro e escuro."], ["Senha", "Crie ou troque a senha do seu usuário."], ["Sair", "Encerra o acesso."]] },
    { alvo: "nav[aria-label='Partes do painel']", fora: true, titulo: "Atalhos", texto: "No celular, esta barra leva direto a cada parte." },
  ] },
  { id: "cliente-tarefa", rota: /^\/(c\/[^/]+|meu)\/t\/[^/]+$/, paradas: [
    { alvo: "main h1", titulo: "Uma tarefa", texto: "Leia, assista ao vídeo se houver e marque cada passo conforme fizer. O consultor acompanha por aqui.", itens: [["Concluir", "Avisa que você terminou."], ["Reabrir", "Se ainda falta algo."], ["Meu plano", "Volta para o painel."]] },
  ] },
  { id: "cliente-reuniao", rota: /^\/(c\/[^/]+|meu)\/r\/[^/]+$/, paradas: [
    { alvo: "main h1", titulo: "Uma reunião", itens: [["Assistir", "O vídeo da reunião."], ["Plano", "As tarefas que saíram dela."], ["Resumo", "O que foi conversado e decidido."], ["5", "Dê uma nota de 1 a 5. Ajuda a melhorar a próxima."]] },
  ] },
  { id: "cliente-aulas", rota: /^\/(c\/[^/]+|meu)\/aulas\/?$/, paradas: [
    { alvo: ["#continuar", "main h1"], titulo: "Suas aulas", texto: "No topo está a aula em que você parou. Um clique e você continua." },
    { alvo: ["[data-aulas-fixas]"], titulo: "Por onde começar", texto: "As aulas que o seu consultor separou para você e as mais importantes." },
    { alvo: "#cursos", titulo: "Cursos", texto: "Separados por plataforma. Use a busca ou o filtro para ver só os que estão em andamento." },
  ] },
  { id: "cliente-curso", rota: /^\/(c\/[^/]+|meu)\/curso\/[^/]+$/, paradas: [
    { alvo: ["video", "iframe", "main h1", "main"], titulo: "Assistir às aulas", texto: "Clique na barra do vídeo para voltar a qualquer parte já vista. O restante libera conforme você assiste. A aula conclui com 85% e, no fim, você dá uma nota." },
  ] },
];

/** o guia desta rota; quem só vê a própria agenda recebe o guia da lista em /agenda */
export function guiaDa(rota: string, soPropria = false): Guia | null {
  if (soPropria && /^\/agenda\/?$/.test(rota)) return GUIAS.find((g) => g.id === "minha-agenda")!;
  return [...GUIAS, ...GUIA_CLIENTE].find((g) => g.rota.test(rota) && g.paradas.length) ?? null;
}
