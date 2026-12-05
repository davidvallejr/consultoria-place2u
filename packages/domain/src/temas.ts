/**
 * Biblioteca de temas da consultoria (vinda da agenda do Matheus — PLACEAGENDA): 83 temas por nível do seller
 * (iniciante / intermediário / avançado), canal (ML, Shopee ou ambos) e categoria. Daqui saem: temas sugeridos para a
 * reunião pelo nível do cliente, detecção do que foi falado na transcrição (palavras-chave → tema) e a sugestão
 * para a próxima (combinado > ponto de atenção > evolução do que foi visto > próximo do nível). Regras puras.
 */
export type Nivel = "iniciante" | "intermediario" | "avancado";
export const NIVEIS: Nivel[] = ["iniciante", "intermediario", "avancado"];
export const NIVEL_TXT: Record<Nivel, string> = { iniciante: "Iniciante · conta do zero", intermediario: "Intermediário · conta rodando", avancado: "Avançado · estruturada, quer escalar" };
export interface Tema { id: string; nivel: Nivel; canal: "ML" | "SHO" | null; categoria: string; titulo: string; resumo: string }
export interface SugestaoTema { id: string; motivo: string }

export const TEMAS: Tema[] = [
  { id: "i01", nivel: "iniciante", canal: null, categoria: "Estratégia", titulo: "Escolha de produtos e nicho", resumo: "Como escolher o que vender: demanda, concorrência, ticket médio, margem, tamanho/peso (impacta frete) e sazonalidade. Evitar produtos com restrição ou que exijam certificação sem tê-la." },
  { id: "i02", nivel: "iniciante", canal: null, categoria: "Estratégia", titulo: "Fornecedores e compra inicial", resumo: "Onde comprar (fábrica, distribuidor, importação, atacado), como negociar, pedido mínimo, prazo de pagamento e a importância de ter nota fiscal de entrada." },
  { id: "i03", nivel: "iniciante", canal: null, categoria: "Gestão", titulo: "Formalização e regime tributário", resumo: "Diferenças entre vender como CPF, MEI e empresa (Simples Nacional), limites de faturamento e por que a emissão de nota fiscal passa a ser exigida conforme o volume." },
  { id: "i04", nivel: "iniciante", canal: null, categoria: "Gestão", titulo: "Emissão de nota fiscal", resumo: "O básico de NF-e para marketplace: dados fiscais do produto (NCM, CFOP), emissor gratuito x ERP, e como vincular a nota ao pedido para liberar o envio." },
  { id: "i05", nivel: "iniciante", canal: "ML", categoria: "Conta", titulo: "Criação e configuração da conta no Mercado Livre", resumo: "Cadastro (PF ou PJ), dados fiscais, conta Mercado Pago vinculada, endereço de envio, verificação de identidade e configurações iniciais de vendedor." },
  { id: "i06", nivel: "iniciante", canal: "SHO", categoria: "Conta", titulo: "Criação da conta e Central do Vendedor Shopee", resumo: "Cadastro da loja, dados bancários para repasse, endereço de coleta, nome e perfil da loja e um tour pelos menus da Central do Vendedor." },
  { id: "i07", nivel: "iniciante", canal: "ML", categoria: "Preço & Margem", titulo: "Tarifas e tipos de anúncio (Clássico x Premium)", resumo: "Como funciona a tarifa de venda por categoria, a tarifa fixa em produtos de menor valor, e a diferença entre Clássico e Premium (exposição e parcelamento sem juros)." },
  { id: "i08", nivel: "iniciante", canal: "SHO", categoria: "Preço & Margem", titulo: "Comissões e taxas da Shopee", resumo: "Comissão sobre a venda, taxa por item, adesão a programas como frete grátis e como esses custos aparecem no extrato de repasse." },
  { id: "i09", nivel: "iniciante", canal: null, categoria: "Preço & Margem", titulo: "Precificação básica", resumo: "Montar o preço somando custo do produto, tarifas do marketplace, frete, imposto, embalagem e margem desejada. Uso de planilha simples de formação de preço." },
  { id: "i10", nivel: "iniciante", canal: "ML", categoria: "Anúncios", titulo: "Primeiro anúncio: categoria e ficha técnica", resumo: "Escolher a categoria correta (impacta tarifa e busca), preencher a ficha técnica e os atributos obrigatórios, condição do produto, garantia e estoque." },
  { id: "i11", nivel: "iniciante", canal: "SHO", categoria: "Anúncios", titulo: "Cadastro de produto na Shopee", resumo: "Categoria, atributos, peso e dimensões corretos (impactam frete), variações, estoque por variação e dias de preparo do pedido." },
  { id: "i12", nivel: "iniciante", canal: "ML", categoria: "Anúncios", titulo: "Títulos que vendem no Mercado Livre", resumo: "Estrutura produto + marca + modelo + atributos principais, usando as palavras que o comprador pesquisa e evitando termos proibidos, promocionais ou repetidos." },
  { id: "i13", nivel: "iniciante", canal: "SHO", categoria: "Anúncios", titulo: "Títulos para a busca da Shopee", resumo: "Palavras-chave no início do título, atributos relevantes (tamanho, cor, material) e como pesquisar termos sugeridos na barra de busca do app." },
  { id: "i14", nivel: "iniciante", canal: "ML", categoria: "Anúncios", titulo: "Fotos no padrão do Mercado Livre", resumo: "Foto principal com fundo branco, produto ocupando a maior parte da imagem, sem textos, logos ou bordas; boa resolução e várias fotos mostrando ângulos e detalhes." },
  { id: "i15", nivel: "iniciante", canal: "SHO", categoria: "Anúncios", titulo: "Fotos e vídeo na Shopee", resumo: "Capa chamativa no formato quadrado, sequência de fotos que responde dúvidas (medidas, uso, detalhes) e vídeo curto do produto para aumentar conversão." },
  { id: "i16", nivel: "iniciante", canal: null, categoria: "Anúncios", titulo: "Descrição do produto", resumo: "Descrição clara e escaneável: benefícios, especificações, medidas, o que vem na caixa, cuidados e garantia. Sem contatos externos ou links." },
  { id: "i17", nivel: "iniciante", canal: null, categoria: "Anúncios", titulo: "Variações (cor, tamanho, voltagem)", resumo: "Quando agrupar variações num único anúncio, como isso soma vendas e avaliações, e cuidados com estoque e fotos por variação." },
  { id: "i18", nivel: "iniciante", canal: "ML", categoria: "Logística", titulo: "Mercado Envios: modalidades de envio", resumo: "Diferenças entre envio por agência/coleta, Flex e Full; como imprimir etiquetas e o prazo de despacho que impacta a reputação." },
  { id: "i19", nivel: "iniciante", canal: "SHO", categoria: "Logística", titulo: "Envios na Shopee e prazo de postagem", resumo: "Como funciona a postagem (ponto de coleta, agência ou retirada), prazo de envio, etiquetas e por que atrasos geram penalidades." },
  { id: "i20", nivel: "iniciante", canal: null, categoria: "Logística", titulo: "Embalagem e experiência de entrega", resumo: "Embalagem segura e adequada ao tamanho (evita avaria e custo de frete), identificação do pedido, brinde/cartão de agradecimento para incentivar avaliação." },
  { id: "i21", nivel: "iniciante", canal: "ML", categoria: "Reputação & Atendimento", titulo: "Reputação e termômetro do Mercado Livre", resumo: "O que pesa na cor da reputação: reclamações, mediações, cancelamentos e atrasos no despacho. Por que proteger a reputação desde a primeira venda." },
  { id: "i22", nivel: "iniciante", canal: "SHO", categoria: "Reputação & Atendimento", titulo: "Desempenho da loja e penalidades na Shopee", resumo: "Métricas da loja (taxa de não cumprimento, atraso no envio, resposta do chat) e o sistema de pontos de penalidade que pode limitar a conta." },
  { id: "i23", nivel: "iniciante", canal: "ML", categoria: "Reputação & Atendimento", titulo: "Perguntas pré-venda", resumo: "Responder rápido e de forma completa aumenta a conversão. Modelos de resposta, horários de pico e o que não pode ser dito (contatos, links externos)." },
  { id: "i24", nivel: "iniciante", canal: "SHO", categoria: "Reputação & Atendimento", titulo: "Chat da Shopee e tempo de resposta", resumo: "O chat conta como métrica da loja: taxa e tempo de resposta, respostas automáticas e mensagens rápidas." },
  { id: "i25", nivel: "iniciante", canal: null, categoria: "Reputação & Atendimento", titulo: "Pós-venda, devoluções e cancelamentos", resumo: "Como tratar pedidos com problema, regras de devolução e arrependimento, e como evitar cancelamentos por falta de estoque." },
  { id: "i26", nivel: "iniciante", canal: null, categoria: "Gestão", titulo: "Controle de estoque e SKU", resumo: "Padronizar SKUs, manter estoque atualizado nos anúncios para não vender sem ter, e controle simples de entradas e saídas." },
  { id: "i27", nivel: "iniciante", canal: null, categoria: "Gestão", titulo: "Rotina diária do vendedor", resumo: "Checklist do dia: responder perguntas/chat, separar e despachar pedidos, emitir notas, olhar reclamações e métricas." },
  { id: "i28", nivel: "iniciante", canal: "ML", categoria: "Anúncios", titulo: "O que é o Catálogo do Mercado Livre", resumo: "Como funcionam os anúncios de catálogo (vários vendedores disputando a mesma página de produto) e quando faz sentido participar." },
  { id: "i29", nivel: "iniciante", canal: "SHO", categoria: "Reputação & Atendimento", titulo: "Avaliações na Shopee", resumo: "Importância das avaliações com foto/vídeo, como incentivar o comprador a avaliar e como responder avaliações negativas." },
  { id: "m01", nivel: "intermediario", canal: "ML", categoria: "Anúncios", titulo: "Qualidade e otimização de anúncios existentes", resumo: "Revisar anúncios com baixa conversão: título, fotos, ficha técnica completa, preço, frete e perguntas recorrentes. Usar os indicadores de qualidade que o ML mostra." },
  { id: "m02", nivel: "intermediario", canal: "ML", categoria: "Anúncios", titulo: "Ficha técnica completa e filtros", resumo: "Atributos preenchidos fazem o produto aparecer nos filtros da busca (marca, tamanho, voltagem etc.). Anúncio incompleto perde visibilidade." },
  { id: "m03", nivel: "intermediario", canal: null, categoria: "Anúncios", titulo: "Otimização de imagens para conversão", resumo: "Fotos de uso/ambientação, infográficos nas imagens secundárias (onde permitido), comparação de tamanhos, prova de qualidade e consistência visual da loja." },
  { id: "m04", nivel: "intermediario", canal: "ML", categoria: "Promoções", titulo: "Central de Promoções do Mercado Livre", resumo: "Tipos de promoção: desconto próprio, campanhas do ML com co-participação, ofertas do dia/relâmpago e cupons. Como calcular a margem antes de aderir." },
  { id: "m05", nivel: "intermediario", canal: "SHO", categoria: "Promoções", titulo: "Ferramentas de promoção da Shopee", resumo: "Descontos de produto, combos, \"leve mais pague menos\", cupons da loja, ofertas relâmpago da loja e brindes. Quando usar cada uma." },
  { id: "m06", nivel: "intermediario", canal: "SHO", categoria: "Promoções", titulo: "Campanhas e datas duplas da Shopee", resumo: "Como participar das campanhas de datas como 9.9, 10.10, 11.11 e 12.12: inscrição de produtos, preço da campanha e preparação de estoque." },
  { id: "m07", nivel: "intermediario", canal: "ML", categoria: "Marketing & Ads", titulo: "Mercado Ads (Product Ads) – fundamentos", resumo: "Como criar campanhas de produtos patrocinados, orçamento diário, ACOS (custo do anúncio sobre a venda) e quais anúncios vale a pena patrocinar." },
  { id: "m08", nivel: "intermediario", canal: "SHO", categoria: "Marketing & Ads", titulo: "Shopee Ads – fundamentos", resumo: "Anúncios de busca e de descoberta, anúncios automáticos x manuais, orçamento e leitura do ROAS (retorno sobre o investimento em anúncio)." },
  { id: "m09", nivel: "intermediario", canal: "ML", categoria: "Logística", titulo: "Planejamento de entrada no Full", resumo: "Quando o Full compensa (giro, curva A, região), custos de armazenagem e envio ao centro de distribuição, e como escolher os primeiros produtos." },
  { id: "m10", nivel: "intermediario", canal: "ML", categoria: "Logística", titulo: "Mercado Envios Flex", resumo: "Entregas no mesmo dia na sua região usando logística própria ou parceira: requisitos, ganho de visibilidade e operação diária." },
  { id: "m11", nivel: "intermediario", canal: "ML", categoria: "Reputação & Atendimento", titulo: "Mercado Líder e medalhas", resumo: "Requisitos de faturamento, vendas e reputação para ser Mercado Líder e os benefícios de cada nível." },
  { id: "m12", nivel: "intermediario", canal: "SHO", categoria: "Reputação & Atendimento", titulo: "Programa Vendedor Indicado", resumo: "Requisitos de desempenho para receber o selo de Vendedor Indicado na Shopee e o impacto na confiança do comprador." },
  { id: "m13", nivel: "intermediario", canal: "ML", categoria: "Reputação & Atendimento", titulo: "Recuperação de reputação", resumo: "Plano para sair do laranja/vermelho: identificar a causa (atrasos, reclamações, cancelamentos), corrigir a operação e tratar mediações." },
  { id: "m14", nivel: "intermediario", canal: null, categoria: "Reputação & Atendimento", titulo: "Reclamações e mediações", resumo: "Como responder e resolver antes de virar mediação, prazos, provas (fotos, rastreio) e quando oferecer devolução ou reembolso." },
  { id: "m15", nivel: "intermediario", canal: null, categoria: "Preço & Margem", titulo: "Frete grátis e impacto no preço", resumo: "Quando o frete passa a ser por conta do vendedor, como embutir no preço, e o efeito do peso/dimensões cadastrados no custo do frete." },
  { id: "m16", nivel: "intermediario", canal: null, categoria: "Preço & Margem", titulo: "Precificação competitiva", resumo: "Monitorar concorrentes, posicionar preço (líder, intermediário, premium) e usar preço psicológico sem destruir margem." },
  { id: "m17", nivel: "intermediario", canal: null, categoria: "Preço & Margem", titulo: "Margem de contribuição por produto", resumo: "Calcular quanto realmente sobra por venda depois de tarifas, frete, imposto, ads e devoluções, e identificar produtos que vendem mas dão prejuízo." },
  { id: "m18", nivel: "intermediario", canal: null, categoria: "Anúncios", titulo: "Kits e combos", resumo: "Criar kits (ex.: 2 ou 3 unidades, produto + acessório) para aumentar o ticket médio, diluir o frete e fugir da comparação direta de preço." },
  { id: "m19", nivel: "intermediario", canal: null, categoria: "Estratégia", titulo: "Curva ABC de produtos", resumo: "Classificar produtos por faturamento para focar esforço (ads, estoque, Full) nos que mais vendem e decidir o que fazer com a cauda." },
  { id: "m20", nivel: "intermediario", canal: null, categoria: "Gestão", titulo: "Gestão de estoque e ruptura", resumo: "Evitar ficar sem estoque nos campeões de venda (perde posição na busca), calcular ponto de reposição e cobertura em dias." },
  { id: "m21", nivel: "intermediario", canal: null, categoria: "Estratégia", titulo: "Calendário comercial", resumo: "Planejar as datas fortes do varejo (Dia das Mães, Dia dos Namorados, Dia dos Pais, Dia das Crianças, Black Friday, Natal) com antecedência de estoque e promoções." },
  { id: "m22", nivel: "intermediario", canal: null, categoria: "Gestão", titulo: "Métricas da conta: visitas e conversão", resumo: "Ler os relatórios das centrais (visitas, vendas, conversão, ticket médio) e transformar em ações. Quais anúncios têm muita visita e pouca venda." },
  { id: "m23", nivel: "intermediario", canal: null, categoria: "Gestão", titulo: "Integrador / ERP", resumo: "Quando vale usar um ERP ou integrador para centralizar anúncios, estoque, pedidos e notas de vários marketplaces." },
  { id: "m24", nivel: "intermediario", canal: "SHO", categoria: "Marketing & Ads", titulo: "Programa de afiliados da Shopee", resumo: "Como afiliados divulgam seus produtos em troca de comissão, definir a comissão e escolher produtos para o programa." },
  { id: "m25", nivel: "intermediario", canal: "SHO", categoria: "Marketing & Ads", titulo: "Shopee Vídeo e Shopee Live", resumo: "Usar vídeos curtos e lives dentro do app para gerar tráfego e vendas, com cupons exclusivos durante a transmissão." },
  { id: "m26", nivel: "intermediario", canal: "SHO", categoria: "Anúncios", titulo: "Decoração e vitrine da loja Shopee", resumo: "Banners, categorias da loja, produtos em destaque e identidade visual para aumentar o tempo na loja e a compra de mais itens." },
  { id: "m27", nivel: "intermediario", canal: "ML", categoria: "Marketing & Ads", titulo: "Vídeos e clips no Mercado Livre", resumo: "Usar vídeos curtos dos produtos para ganhar exposição e mostrar o produto em uso." },
  { id: "m28", nivel: "intermediario", canal: "ML", categoria: "Anúncios", titulo: "Estratégia de Catálogo", resumo: "Como ganhar a disputa no catálogo (preço, frete, reputação, Full) e quando manter também um anúncio próprio." },
  { id: "m29", nivel: "intermediario", canal: null, categoria: "Reputação & Atendimento", titulo: "Respostas rápidas e padronização do atendimento", resumo: "Banco de respostas prontas, tom de voz da marca e divisão de responsabilidades no atendimento." },
  { id: "m30", nivel: "intermediario", canal: null, categoria: "Gestão", titulo: "Fluxo de caixa no marketplace", resumo: "Entender prazos de liberação do dinheiro, capital de giro para estoque e não confundir faturamento com lucro." },
  { id: "a01", nivel: "avancado", canal: "ML", categoria: "Marketing & Ads", titulo: "Mercado Ads avançado", resumo: "Campanhas segmentadas por curva/margem, ACOS alvo por produto, TACOS (ads sobre faturamento total), ajustes semanais e corte de desperdício." },
  { id: "a02", nivel: "avancado", canal: "SHO", categoria: "Marketing & Ads", titulo: "Shopee Ads avançado", resumo: "Campanhas manuais por palavra-chave, lances, ROAS alvo por produto, palavras negativas e escala nas campanhas de datas duplas." },
  { id: "a03", nivel: "avancado", canal: "ML", categoria: "Marketing & Ads", titulo: "Anúncios de marca e display", resumo: "Campanhas de marca (Brand Ads/Display) para fortalecer a marca dentro do Mercado Livre e atingir compradores fora da busca direta." },
  { id: "a04", nivel: "avancado", canal: "ML", categoria: "Logística", titulo: "Full em escala e previsão de demanda", resumo: "Planejar envios ao Full com base no giro e na sazonalidade, evitar ruptura e excesso (custo de armazenagem), e acompanhar a cobertura por SKU." },
  { id: "a05", nivel: "avancado", canal: null, categoria: "Preço & Margem", titulo: "Unit economics por SKU", resumo: "Painel de lucratividade por produto incluindo ads, devoluções, armazenagem e custo financeiro. Decidir o que escalar, ajustar ou descontinuar." },
  { id: "a06", nivel: "avancado", canal: null, categoria: "Preço & Margem", titulo: "Precificação dinâmica e automação", resumo: "Regras de preço por concorrência, estoque e margem mínima, usando ferramentas de repricing com travas de segurança." },
  { id: "a07", nivel: "avancado", canal: null, categoria: "Estratégia", titulo: "Análise de mercado e concorrência com dados", resumo: "Usar ferramentas de inteligência de mercado para ver vendas estimadas, preço e tendências de categorias e concorrentes." },
  { id: "a08", nivel: "avancado", canal: null, categoria: "Estratégia", titulo: "Lançamento de novos produtos", resumo: "Validar demanda antes de comprar, plano de lançamento (preço de entrada, ads, primeiras avaliações) e metas para os primeiros 30 dias." },
  { id: "a09", nivel: "avancado", canal: null, categoria: "Estratégia", titulo: "Gestão de mix e portfólio", resumo: "Equilibrar produtos de giro, de margem e de atração; aumentar ticket com complementares e retirar itens parados." },
  { id: "a10", nivel: "avancado", canal: null, categoria: "Estratégia", titulo: "Marca própria e proteção de marca", resumo: "Registro de marca, embalagem própria e uso dos programas de proteção de marca dos marketplaces contra cópias e revendedores irregulares." },
  { id: "a11", nivel: "avancado", canal: "ML", categoria: "Conta", titulo: "Loja Oficial no Mercado Livre", resumo: "Requisitos e vantagens de ter uma Loja Oficial (marca ou distribuidor autorizado) e como ela fortalece a confiança." },
  { id: "a12", nivel: "avancado", canal: "SHO", categoria: "Conta", titulo: "Shopee Mall", resumo: "Requisitos para entrar no Shopee Mall (marcas e distribuidores oficiais) e os benefícios de visibilidade e confiança." },
  { id: "a13", nivel: "avancado", canal: null, categoria: "Estratégia", titulo: "Multicanal: crescer em mais marketplaces", resumo: "Expandir para outros canais sem perder controle: estoque centralizado, preços por canal e prioridades de operação." },
  { id: "a14", nivel: "avancado", canal: "SHO", categoria: "Promoções", titulo: "Preparação para mega campanhas", resumo: "Plano completo para 11.11 e 12.12: estoque, cupons, preço de campanha, ads com orçamento extra, lives e reforço na operação de envio." },
  { id: "a15", nivel: "avancado", canal: "ML", categoria: "Promoções", titulo: "Black Friday e grandes eventos no ML", resumo: "Planejamento de estoque (inclusive no Full), adesão a campanhas, ofertas relâmpago e reforço de ads com metas de margem." },
  { id: "a16", nivel: "avancado", canal: null, categoria: "Gestão", titulo: "Painel de KPIs e metas", resumo: "Definir metas mensais e acompanhar faturamento, margem, TACOS, conversão, ticket médio e reputação em um painel semanal." },
  { id: "a17", nivel: "avancado", canal: null, categoria: "Gestão", titulo: "Planejamento tributário", resumo: "Revisar regime (Simples, Lucro Presumido), substituição tributária e DIFAL com o contador para não perder margem conforme a operação cresce." },
  { id: "a18", nivel: "avancado", canal: null, categoria: "Gestão", titulo: "Equipe e processos (SOP)", resumo: "Documentar processos (anúncio, expedição, atendimento), dividir funções, treinar equipe e medir produtividade." },
  { id: "a19", nivel: "avancado", canal: null, categoria: "Logística", titulo: "Logística reversa e custo de devoluções", resumo: "Medir taxa e motivos de devolução por SKU, reduzir causas (descrição, embalagem, qualidade) e reaproveitar itens devolvidos." },
  { id: "a20", nivel: "avancado", canal: null, categoria: "Estratégia", titulo: "Diagnóstico de queda de vendas", resumo: "Roteiro para investigar quedas: visitas x conversão, preço/concorrência, ruptura, reputação, mudanças de algoritmo ou de categoria." },
  { id: "a21", nivel: "avancado", canal: null, categoria: "Estratégia", titulo: "Importação e negociação com fornecedores", resumo: "Custos de importação, prazos, compra em escala, negociação de preço e prazo para melhorar margem e capital de giro." },
  { id: "a22", nivel: "avancado", canal: "SHO", categoria: "Marketing & Ads", titulo: "Afiliados e influenciadores em escala", resumo: "Parcerias com criadores de conteúdo, comissões diferenciadas por produto e campanhas com afiliados nas datas fortes." },
  { id: "a23", nivel: "avancado", canal: null, categoria: "Reputação & Atendimento", titulo: "Automação do atendimento", resumo: "Ferramentas e integrações para responder perguntas e mensagens em escala sem perder qualidade e tempo de resposta." },
  { id: "a24", nivel: "avancado", canal: null, categoria: "Gestão", titulo: "Planejamento anual de crescimento", resumo: "Metas por trimestre, orçamento de ads e estoque, calendário de lançamentos e campanhas, revisado a cada mês com o seller." },
];
export const temaPorId = (id: string) => TEMAS.find((t) => t.id === id);
/** frentes de trabalho do plano de ação = categorias do catálogo */
export const FRENTES: string[] = [...new Set(TEMAS.map((t) => t.categoria))];
/** frente de um texto (tarefa): categoria do primeiro tema detectado */
export const frenteDe = (texto: string, nivel?: Nivel | null, canais: string[] = []) => detectarTemas(texto, nivel, canais)[0]?.categoria ?? null;

/** palavras-chave na fala → temas candidatos (do básico ao avançado); o melhor é o mais perto do nível do cliente */
const CHAVES: [RegExp, string[]][] = [
  [/(\bads\b|patrocinad|product ads|mercado ads|shopee ads|\bacos\b|\btacos\b|\broas\b|an[uú]ncios? pagos?)/i, ['m07','m08','a01','a02']],
  [/(\bfull\b|fulfillment|centro de distribui)/i, ['m09','a04']],
  [/\bflex\b/i, ['m10']],
  [/(fotos?\b|imagens?\b|\bcapa\b)/i, ['i14','i15','m03']],
  [/(t[ií]tulos?\b|palavras?[- ]chave)/i, ['i12','i13']],
  [/descri[cç][aã]o/i, ['i16']],
  [/(ficha t[eé]cnica|atributos)/i, ['m02','i10']],
  [/(promo[cç]|desconto|cupo[mn]|oferta rel[aâ]mpago|oferta do dia)/i, ['m04','m05']],
  [/(9\.9|10\.10|11\.11|12\.12|datas? duplas?|mega campanha)/i, ['m06','a14']],
  [/black friday/i, ['a15','m21']],
  [/(calend[aá]rio|dia das m[aã]es|dia dos pais|dia dos namorados|natal|sazonal)/i, ['m21']],
  [/(reputa[cç]|term[oô]metro)/i, ['i21','m13']],
  [/(penalidade|desempenho da loja)/i, ['i22']],
  [/(reclama[cç]|media[cç])/i, ['m14']],
  [/(devolu[cç]|cancelament|p[oó]s-venda)/i, ['i25','a19']],
  [/(mercado l[ií]der|medalha)/i, ['m11']],
  [/vendedor indicado/i, ['m12']],
  [/(perguntas d[oe]s? (comprador|cliente)|responder (as )?perguntas|pr[eé]-venda)/i, ['i23']],
  [/(\bchat\b|tempo de resposta|respostas? r[aá]pidas?)/i, ['i24','m29']],
  [/avalia[cç][oõ]es/i, ['i29']],
  [/frete/i, ['m15']],
  [/(precifica|pre[cç]o de venda|forma[cç][aã]o de pre[cç]o|reprecifica)/i, ['i09','m16','a06']],
  [/(margem|lucratividade|preju[ií]zo|custo por venda)/i, ['m17','a05']],
  [/(tarifas?|comiss[aã]o|cl[aá]ssico|premium)/i, ['i07','i08']],
  [/(\bkits?\b|\bcombos?\b)/i, ['m18']],
  [/curva (abc|a\b)/i, ['m19']],
  [/(estoque|ruptura|reposi[cç])/i, ['i26','m20','a04']],
  [/(m[eé]tricas|taxa de convers|convers[aã]o|visitas)/i, ['m22','a16']],
  [/(\berp\b|integrador|\bbling\b|\btiny\b|\bolist\b)/i, ['m23']],
  [/(afiliad|influenciad)/i, ['m24','a22']],
  [/(\blives?\b|v[ií]deos?\b|clips?\b)/i, ['m25','m27','i15']],
  [/(vitrine|decora[cç][aã]o da loja|banners?\b)/i, ['m26']],
  [/cat[aá]logo/i, ['i28','m28']],
  [/(fluxo de caixa|capital de giro)/i, ['m30']],
  [/(nota fiscal|nf-?e\b|\bncm\b)/i, ['i04']],
  [/(\bmei\b|simples nacional|regime tribut|contador|impostos?\b)/i, ['i03','a17']],
  [/(fornecedor|importa[cç])/i, ['i02','a21']],
  [/(nicho|escolha de produto|novos produtos|lan[cç]amento)/i, ['i01','a08']],
  [/concorr[eê]n|concorrentes?/i, ['a07','m16']],
  [/(queda|caiu|ca[ií]ram|diminui)/i, ['a20']],
  [/(marca pr[oó]pria|registro de marca)/i, ['a10']],
  [/loja oficial/i, ['a11']],
  [/shopee mall/i, ['a12']],
  [/(equipe|funcion[aá]rios?|processos)/i, ['a18']],
  [/(\bmetas?\b|\bkpis?\b)/i, ['a16','a24']],
  [/embalage/i, ['i20']],
  [/(etiquetas?|postagem|prazo de (envio|despacho|postagem)|\bcoleta\b|mercado envios)/i, ['i18','i19']],
  [/varia[cç][oõ]es/i, ['i17']],
  [/rotina/i, ['i27']],
  [/(\bmix\b|portf[oó]lio)/i, ['a09']],
  [/(multicanal|outros marketplaces|amazon|magalu)/i, ['a13']],
  [/(atendimento autom|chatbot)/i, ['a23']],
];

/** o tema serve para os canais do cliente? (sem canal informado = serve tudo) */
export const temaCabe = (t: Tema, canais: string[]) => !t.canal || !canais.length || canais.includes(t.canal);

/** próximos temas: primeiro o nível do cliente, depois os anteriores (lacunas), depois os seguintes */
export function sugerirTemas(nivel: Nivel | null | undefined, canais: string[], feitos: Record<string, unknown> = {}, n = 4): Tema[] {
  const lv = NIVEIS.indexOf(nivel ?? "iniciante");
  const pri = (l: Nivel) => { const i = NIVEIS.indexOf(l); return i === lv ? 0 : i < lv ? 1 + (lv - i) : 10 + i; };
  return TEMAS.filter((t) => temaCabe(t, canais) && !feitos[t.id]).sort((a, b) => pri(a.nivel) - pri(b.nivel)).slice(0, n);
}
function melhorTema(ids: string[], nivel: Nivel | null | undefined, canais: string[]): Tema | undefined {
  const lv = NIVEIS.indexOf(nivel ?? "iniciante");
  return TEMAS.filter((t) => ids.includes(t.id) && temaCabe(t, canais)).sort((a, b) => Math.abs(NIVEIS.indexOf(a.nivel) - lv) - Math.abs(NIVEIS.indexOf(b.nivel) - lv))[0];
}
/** temas que apareceram num texto (transcrição, resumo, fala ao vivo) */
export function detectarTemas(texto: string, nivel: Nivel | null | undefined, canais: string[]): Tema[] {
  const out: Tema[] = [];
  for (const [re, ids] of CHAVES) if (re.test(texto)) { const t = melhorTema(ids, nivel, canais); if (t && !out.includes(t)) out.push(t); }
  return out;
}
const corta = (s: string, n: number) => { s = String(s).trim(); return s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, "") + "…"; };
/** temas para a próxima reunião: combinado > ponto de atenção > evolução do que foi visto > próximo do nível */
export function sugerirProximos(nivel: Nivel | null | undefined, canais: string[], feitos: Record<string, unknown>, combinado: string[], atencao: string[], abordados: Tema[], n = 4): SugestaoTema[] {
  const done = new Set([...Object.keys(feitos ?? {}), ...abordados.map((t) => t.id)]);
  const seen = new Set<string>(), grupos: SugestaoTema[][] = [[], [], [], []];
  const add = (g: number, t: Tema | undefined, motivo: string) => { if (t && !seen.has(t.id)) { seen.add(t.id); grupos[g].push({ id: t.id, motivo }); } };
  for (const linha of combinado) for (const [re, ids] of CHAVES) if (re.test(linha)) { const t = melhorTema(ids, nivel, canais); if (t) add(0, t, (done.has(t.id) ? "Continuar — " : "Combinado — ") + corta(linha, 90)); }
  for (const linha of atencao) for (const [re, ids] of CHAVES) if (re.test(linha)) add(1, melhorTema(ids, nivel, canais), "Ponto de atenção — " + corta(linha, 90));
  for (const t of abordados) {
    const regra = CHAVES.find(([, ids]) => ids.includes(t.id));
    const up = regra && TEMAS.find((x) => regra[1].includes(x.id) && temaCabe(x, canais) && !done.has(x.id) && NIVEIS.indexOf(x.nivel) > NIVEIS.indexOf(t.nivel));
    add(2, up, `Evolução de “${t.titulo}”`);
  }
  for (const t of sugerirTemas(nivel, canais, feitos, 12)) if (!done.has(t.id)) add(3, t, "Próximo tema do nível do cliente");
  const out = [...grupos[0].slice(0, 2), ...grupos[1].slice(0, 1), ...grupos[2].slice(0, 1)];
  for (const x of grupos.flat()) if (!out.includes(x)) out.push(x);
  return out.slice(0, n);
}

// ── síntese sem IA (quando não há ANTHROPIC_API_KEY): lê os títulos de um resumo estruturado ou procura frases com cara de tarefa
export interface Sintese { resumo: string; licao_de_casa: string[]; proximos_passos: string[]; onde_paramos: string; pontos_positivos: string[]; pontos_atencao: string[]; temas_abordados: string[]; temas_proxima: SugestaoTema[]; achou: boolean }
const REGRAS: [string, RegExp][] = [
  ["proximos", /(pr[oó]xim[oa]s?\s+(passos|etapas|a[cç][oõ]es|reuni[aã]o|encontro)|next\s+steps|encaminhamentos|plano\s+de\s+a[cç][aã]o)/i],
  ["licao", /(li[cç][aã]o\s+de\s+casa|tarefas?|action\s+items?|itens\s+de\s+a[cç][aã]o|pend[eê]ncias|to-?dos?|responsabilidades|a[cç][oõ]es\s+(acordadas|definidas|combinadas)|combinados|compromissos)/i],
  ["onde", /(onde\s+paramos|status\s+(atual|da\s+consultoria)|situa[cç][aã]o\s+atual)/i],
  ["atencao", /(desafios?|dificuldades?|\bdores\b|problemas?|preocupa[cç][oõ]es|riscos?|pontos?\s+de\s+aten[cç][aã]o|pontos?\s+negativos?|obje[cç][oõ]es|bloqueios?|gargalos?)/i],
  ["positivos", /(pontos?\s+positivos?|conquistas?|destaques?|resultados?\s+positivos?|avan[cç]os?|vit[oó]rias?)/i],
  ["resumo", /(resumo|summary|vis[aã]o\s+geral|contexto|introdu[cç][aã]o|t[oó]picos|pontos\s+(discutidos|principais)|principais\s+pontos|discuss[aã]o|notas|anota[cç][oõ]es|decis[oõ]es|overview)/i],
];
const BULLET = /^([-*•–▪●◦]|\d+[.)]|\[\s?[xX ]?\s?\])\s+/;
const tipoSecao = (t: string) => (REGRAS.find((r) => r[1].test(t)) ?? ["resumo"])[0];
/** divide um resumo (Taqtic, Meet, colado) em seções pelos títulos, sem descartar linha */
export function extrairSecoes(bruto: string) {
  const secs: { titulo: string; tipo: string; itens: string[] }[] = [{ titulo: "", tipo: "resumo", itens: [] }];
  let cur = secs[0];
  const abrir = (titulo: string) => { cur = { titulo, tipo: tipoSecao(titulo), itens: [] }; secs.push(cur); };
  for (const linha of bruto.replace(/\r/g, "").split("\n")) {
    const t = linha.trim(); if (!t) continue;
    const bullet = BULLET.test(t);
    const limpo = t.replace(/^#+\s*/, "").replace(BULLET, "").replace(/\*\*|__/g, "").trim();
    const nu = limpo.replace(/[\s:：]+$/, "").trim(); if (!nu) continue;
    const palavras = nu.split(/\s+/).length, conhecido = REGRAS.some((r) => r[1].test(nu));
    const titulo = nu.length <= 70 && (/^#{1,6}\s/.test(t) || /^(\*\*|__)[^*_]+(\*\*|__):?$/.test(t) || (!bullet && /:$/.test(limpo) && palavras <= 8) || (!bullet && conhecido && palavras <= 6 && !/[.!?;,]$/.test(nu)));
    if (titulo) { abrir(nu); continue; }
    const inl = !bullet && limpo.match(/^([^:]{3,40}):\s+(.+)$/);
    if (inl && REGRAS.slice(0, 5).some((r) => r[1].test(inl[1]))) { abrir(inl[1].trim()); cur.itens.push(inl[2].trim()); continue; }
    cur.itens.push(limpo);
  }
  const de = (k: string) => secs.filter((s) => s.tipo === k && s.itens.length);
  const itens = (k: string) => de(k).flatMap((s) => s.itens);
  return { secs, licao: itens("licao"), proximos: itens("proximos"), positivos: itens("positivos"), atencao: itens("atencao"), onde: itens("onde").join(" "), resumo: de("resumo"), estruturado: secs.length > 1 };
}
const frases = (s: string) => s.replace(/\s+/g, " ").split(/(?<=[.!?])\s+(?=[A-ZÀ-Ú0-9"“])/).map((x) => x.trim()).filter(Boolean);
const unicos = (a: string[]) => [...new Set(a.map((s) => s.trim()).filter(Boolean))];
const semFalante = (s: string) => s.replace(/^\s*(\[?\d{1,2}:\d{2}(:\d{2})?\]?\s*)?([A-ZÀ-Úa-zà-ú][\wÀ-ú ]{0,24}:\s+)?/, "").replace(BULLET, "").replace(/\*\*/g, "").trim();
const GENERICO = /^(resumo|summary|vis[aã]o geral|overview|introdu[cç][aã]o|contexto|t[oó]picos( discutidos| abordados)?|pontos (discutidos|principais)|principais pontos|notas|anota[cç][oõ]es|discuss[aã]o|decis[oõ]es)( da reuni[aã]o| geral)?$/i;
export function sintetizarHeuristico(texto: string, nivel: Nivel | null | undefined, canais: string[], feitos: Record<string, unknown> = {}): Sintese {
  const p = extrairSecoes(texto);
  const sents = texto.replace(/\r/g, "").split(/(?<=[.!?])\s+|\n+/).map(semFalante).filter((s) => s.length > 12);
  let licao = p.licao, prox = p.proximos;
  if (!licao.length && !prox.length) {
    const hwRe = /(li[cç][aã]o de casa|tarefa|voc[eê] (vai|precisa|deve|fica|consegue)|fica (de|com|para)|ficou de|vai (fazer|subir|enviar|mandar|ajustar|criar|revisar|cadastrar|trocar|atualizar)|at[eé] a pr[oó]xima|para a pr[oó]xima|combinado)/i;
    const nsRe = /(pr[oó]xim[oa]s? (passo|reuni[aã]o|semana|etapa|encontro)|na pr[oó]xima|vamos (fazer|ver|analisar|trabalhar|montar|criar|revisar)|em seguida|depois disso|a seguir)/i;
    licao = unicos(sents.filter((s) => hwRe.test(s))).slice(0, 8);
    prox = unicos(sents.filter((s) => nsRe.test(s) && !licao.includes(s))).slice(0, 8);
  }
  const posRe = /(aument|cresc|melhor|subiu|recorde|vendeu bem|vendendo bem|consegui|conclu|j[aá] fiz|j[aá] (subi|atualizei|ajustei|mandei|enviei|configurei)|deu certo|funcionou|bateu a meta|organizad|empolgad|engajad)/i;
  const negRe = /(caiu|ca[ií]ram|queda|diminu|problema|reclama|atras|n[aã]o (fiz|fez|consegui|conseguiu|tive tempo|teve tempo|sei|sabe)|dificuldade|sem estoque|ruptura|cancel|preju[ií]zo|reputa[cç][aã]o (caiu|amarela|laranja|vermelha)|penalidade|travad|esqueci|esqueceu|parad[oa])/i;
  const positivos = unicos([...p.positivos, ...sents.filter((s) => posRe.test(s) && !negRe.test(s))]).slice(0, 6);
  const atencao = unicos([...p.atencao, ...sents.filter((s) => negRe.test(s))]).slice(0, 6);
  const falado = p.estruturado ? p.resumo.map((s) => s.titulo + "\n" + s.itens.join("\n")).join("\n") + "\n" + atencao.join("\n") : texto;
  const abordados = detectarTemas(falado, nivel, canais);
  // resumo breve: uma linha por assunto
  let linhas: string[] = [];
  if (p.estruturado || p.resumo.reduce((n, s) => n + s.itens.length, 0) <= 8) {
    for (const s of p.resumo) {
      if (!s.titulo || GENERICO.test(s.titulo)) s.itens.forEach((it, i) => { const f = frases(it).slice(0, s === p.resumo[0] && i === 0 ? 2 : 1).join(" "); if (f) linhas.push(f); });
      else { const f = frases(s.itens.join(" "))[0]; if (f) linhas.push(`${s.titulo}: ${f}`); }
    }
  } else {
    const ss = sents.filter((s) => s.length > 25);
    const nota = (s: string) => CHAVES.filter(([re]) => re.test(s)).length + (/\d/.test(s) ? 0.5 : 0);
    const top = new Set(ss.map((s, i) => [nota(s), i] as const).filter((x) => x[0] >= 1).sort((a, b) => b[0] - a[0]).slice(0, 5).map((x) => x[1]));
    linhas = ss.filter((_, i) => top.has(i));
    if (!linhas.length) linhas = ss.slice(0, 3);
  }
  linhas = unicos(linhas).map((l) => corta(l, 200));
  const extra = linhas.length - 6;
  const resumo = linhas.slice(0, extra > 0 ? 5 : 6).map((l) => "• " + l).join("\n") + (extra > 0 ? `\n• + ${extra + 1} outros pontos` : "");
  let onde = p.onde ? corta(p.onde, 300) : "";
  if (!onde) {
    const titulos = abordados.length ? abordados.slice(0, 3).map((t) => t.titulo) : p.resumo.filter((s) => s.titulo && !GENERICO.test(s.titulo)).slice(-3).map((s) => s.titulo);
    const partes: string[] = [];
    if (titulos.length) partes.push("Conversamos sobre " + (titulos.length < 2 ? titulos.join("") : titulos.slice(0, -1).join(", ") + " e " + titulos[titulos.length - 1]) + ".");
    if (licao.length) partes.push(`O cliente ficou com ${licao.length} tarefa${licao.length > 1 ? "s" : ""} (ex.: ${corta(licao[0], 80).replace(/[.]$/, "")}).`);
    if (prox.length) partes.push("Próximo passo: " + corta(prox[0], 120).replace(/[.]$/, "") + ".");
    onde = partes.join(" ");
  }
  return { resumo, licao_de_casa: licao, proximos_passos: prox, onde_paramos: onde, pontos_positivos: positivos, pontos_atencao: atencao, temas_abordados: abordados.map((t) => t.id), temas_proxima: sugerirProximos(nivel, canais, feitos, [...prox, ...licao], atencao, abordados), achou: !!(licao.length || prox.length) };
}

// ── termômetro ao vivo sem IA: lê a transcrição parcial com as mesmas pistas da síntese heurística
export interface LeituraHeuristica { nota: number; leitura: "vendendo" | "neutro" | "perdendo"; sinais: string[]; riscos: string[]; objecoes: string[]; sugestao: string; proximo_passo: string; cumprindo_objetivo: boolean; falta: string[] }
const POS_VIVO = /(aument|cresc|melhor|subiu|recorde|vendeu bem|vendendo bem|consegui|conclu|j[aá] fiz|j[aá] (subi|atualizei|ajustei|mandei|enviei|configurei)|deu certo|funcionou|bateu a meta|organizad|empolgad|engajad|gostei|perfeito|boa ideia|vamos fazer|fechado|combinado)/i;
const NEG_VIVO = /(caiu|ca[ií]ram|queda|diminu|problema|reclama|atras|n[aã]o (fiz|fez|consegui|conseguiu|tive tempo|teve tempo|sei|sabe|vejo|t[oô] vendo|est[aá] funcionando)|dificuldade|sem estoque|ruptura|cancel|preju[ií]zo|reputa[cç][aã]o (caiu|amarela|laranja|vermelha)|frustra|desanim|decepcion|desist|parar|encerrar o contrato)/i;
const OBJ_VIVO = /(caro|muito alto|n[aã]o tenho (tempo|dinheiro|equipe)|n[aã]o vale|vou pensar|n[aã]o compensa|n[aã]o vi resultado|n[aã]o est[aá] dando|outra empresa|concorrente faz|sozinho eu fa[cç]o)/i;
/**
 * Leitura ao vivo heurística: nota 50 ± pistas positivas/negativas na fala, objeções literais, o que do guia ainda não apareceu
 * e uma sugestão de próxima fala. Serve de fallback quando não há chave de IA — e de piso mesmo quando há.
 */
export function lerAoVivoHeuristico(texto: string, guia: { temas?: { id: string; titulo: string }[]; licoes?: string[]; nivel?: Nivel | null; canais?: string[] } = {}): LeituraHeuristica {
  const sents = texto.replace(/\r/g, "").split(/(?<=[.!?])\s+|\n+/).map(semFalante).filter((s) => s.length > 12);
  const ult = sents.slice(-60); // a reunião muda: pesa o que foi dito por último
  const sinais = unicos(ult.filter((s) => POS_VIVO.test(s) && !NEG_VIVO.test(s))).slice(-4);
  const riscos = unicos(ult.filter((s) => NEG_VIVO.test(s))).slice(-4);
  const objecoes = unicos(ult.filter((s) => OBJ_VIVO.test(s))).slice(-4);
  const pos = ult.filter((s) => POS_VIVO.test(s) && !NEG_VIVO.test(s)).length, neg = ult.filter((s) => NEG_VIVO.test(s)).length + 2 * ult.filter((s) => OBJ_VIVO.test(s)).length;
  const nota = Math.max(5, Math.min(95, Math.round(50 + 8 * pos - 10 * neg)));
  const abordados = new Set(detectarTemas(texto, guia.nivel, guia.canais ?? []).map((t) => t.id));
  const falta = (guia.temas ?? []).filter((t) => !abordados.has(t.id)).map((t) => t.titulo).slice(0, 4);
  const licaoCobrada = /(li[cç][aã]o de casa|tarefa|voc[eê] (fez|conseguiu|subiu|enviou|mandou|ajustou)|ficou de)/i.test(texto);
  const sugestao = objecoes.length ? `Trate a objeção antes de seguir: "${corta(objecoes[objecoes.length - 1]!, 90)}".`
    : guia.licoes?.length && !licaoCobrada ? `Cobre a lição de casa pendente: ${corta(guia.licoes[0]!, 90)}.`
    : riscos.length ? `Pergunte o que está travando: "${corta(riscos[riscos.length - 1]!, 90)}".`
    : falta.length ? `Puxe o próximo tema do guia: ${falta[0]}.` : "Feche com um compromisso: o que o cliente faz até a próxima reunião.";
  return { nota, leitura: nota >= 62 ? "vendendo" : nota <= 38 ? "perdendo" : "neutro", sinais, riscos, objecoes, sugestao,
    proximo_passo: "Repita os combinados, dê prazo a cada um e marque a próxima reunião antes de sair.", cumprindo_objetivo: licaoCobrada || abordados.size > 0, falta };
}
