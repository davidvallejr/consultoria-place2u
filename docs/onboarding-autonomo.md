# Onboarding conduzido pelo sistema

Proposta de 13/12/2026, atualizada em 14/12/2026.

**Construído**
- As telas da apresentação do Canva na entrada da consultoria: boas-vindas, conhecer a operação, o que é sucesso, o que você recebe, jornada em 6 etapas, responsabilidade 40/60 e "sua operação começa agora". A escada de valor aparece no painel depois do encontro.
- Trava da agenda (seção 4): consultoria abre com contrato assinado e acesso conferido; o resto é alerta. Assessoria exige a lista inteira. A gestão pode liberar por exceção, com motivo.
- Venda paga e assinada cria sozinha o contrato de consultoria, com consultor da fila e 2 encontros de 1 hora por mês. Sem número de encontros na venda, com pendência ou sem vaga, o Sucesso do cliente é avisado.
- O cliente avisa o que fez, a equipe confere ou devolve, a agenda abre e ele marca o primeiro e o segundo encontro.

**Diferença do Canva:** onde a apresentação cita o Notion, o sistema mostra o próprio painel de tarefas.

**Sem pessoas no caminho (consultoria), construído em 14/12/2026**

| O que o CS fazia | Como o sistema faz |
|---|---|
| Enviar o link de boas-vindas | Venda ganha dispara a mensagem com o link do painel (automação `onboarding_boas_vindas_cliente`) |
| Perguntar margem, preço, estoque, Ads, ERP e meta | Passo "Os números do seu negócio" na entrada |
| Pegar CNPJ, IE, certificado A1, regime, quem decide e quem paga | Passo "A sua empresa" na entrada. O mesmo dado preenche os pré-requisitos da implantação |
| Conferir CNPJ e fiscal | CNPJ válido e certificado declarado ficam prontos sozinhos |
| Conferir o acesso | Na consultoria vale a declaração do cliente ("Já fiz"), com o passo a passo por canal. A agenda abre na hora |
| Conferir a planilha de cadastro | O cliente cola as linhas; o sistema confere colunas e cada linha e devolve o que falta |
| Receber fotos | Envio de 3 a 30 imagens, guardadas só para a equipe |
| Cobrar pendência | Lembrete do que falta em 1, 2 e 4 dias (entrada, conta pronta ou escolher o horário). Reunião do mês sem marcar também cobra o cliente |
| Responder dúvida do cliente no WhatsApp | O cobrador (IA) responde só com o que falta e como fazer; fora disso, chama uma pessoa |
| Passar o contexto ao consultor | Resumo pronto (objetivo, negócio, números, empresa, pontos de atenção, como conduzir) na ficha, no sino e no WhatsApp do consultor |

**Quando uma pessoa entra (último caso):** cliente parado 6 dias mesmo com os lembretes; pedido de ajuda; o cobrador não soube responder ou o assunto não é do onboarding; venda sem número de encontros, sem vaga na fila ou com pendência do contrato anterior; assessoria (a equipe opera a conta, então confere acesso, fiscal e fotos).

**Guardas do cobrador:** só cliente sem primeiro encontro e com pendência; só com as automações em envio real, com o lembrete do onboarding ligado (desligar o lembrete desliga o cobrador) e com chave de IA; no máximo 6 respostas por conversa por dia; nunca pede senha; não fala de preço, prazo ou resultado.

**Falta:** animações; criação automática do grupo de WhatsApp; conferir o acesso por conexão oficial com o marketplace (hoje é declaração). A agenda geral da equipe ainda marca por fora da trava.
Fontes: Manual do CSM v2.0, Playbook de Onboarding e Kickoff, Protocolo de Entrada & Onboarding (Google Docs), apresentação "Novo Onboarding Consultoria" (Canva), fluxograma de liberação, tela Onboarding do cliente em produção e código de `origin/main` (8dfcb77).

**Jogo do negócio real**

- O cliente escolhe entre 12 perfis (várias etnias, idades e cabelos). O nome que aparece é sempre o dele.
- Ele diz onde o negócio funciona hoje: casa, loja física, distribuidora ou fábrica. Esse é o cenário, e ele se organiza nas 5 fases: vendedor, analista, consultor do próprio negócio, gestor e empresário.
- Cada um dos 6 pilares põe um equipamento no cenário, em 3 níveis (por exemplo: calculadora de preço, tabela de margem, painel de lucro).
- Cada etapa tem um problema de dono para resolver. A barra dele diminui a cada tarefa concluída.
- Quem entrou antes da pergunta recebe o cenário pelo que já respondeu e não volta para a entrada.
- David do Valle é o guia do cliente: o fundador desenhado no traço dos outros personagens, com nove reações (confiante, pensando, explicando, aprovou, aprovou muito, reprovou, vitória, desespero e cabisbaixo). Ele fala o texto de cada passo da entrada, aprova ou reprova a resposta das perguntas de conferência e reage ao problema da fase no painel. Só aparece na Place2u: nas outras consultorias (white label) o texto sai sem ele.
- No primeiro acesso, antes da primeira pergunta da entrada, o cliente vê só o vídeo em que David do Valle explica o painel. O vídeo tenta começar sozinho (sem um toque antes, o navegador pede o Tocar), dá para pular e, quando termina, o painel abre. Aparece uma vez por aparelho, só na Place2u, e depois fica no "Como usar".

## 1. A mudança

**Hoje:** o sistema pergunta e explica. O CS ainda coleta, confere, cobra e libera.
**Alvo:** o sistema explica, coleta, confere, cobra e libera. O CS entra só nas exceções.

**A falha central:** ao terminar a entrada, a agenda do consultor abre, mesmo sem acesso, fiscal ou produtos prontos. O passo "Sua conta pronta para vender" é só leitura com uma pergunta. Isso contraria a regra do manual: ninguém vai ao consultor sem a conta 100% apta.

## 2. O que já existe e o que falta

| Tarefa do CS nos manuais | No sistema hoje | Falta |
|---|---|---|
| Boas-vindas e apresentação do time | Pronto (passos Equipe e Consultor) | Vídeo e envio automático do link |
| Conhecer a operação e o objetivo | Pronto (8 perguntas, objetivo, números e empresa) | Margem, estoque, preço, Ads, ERP e meta com indicador |
| Explicar método e responsabilidades | Pronto (Consultoria/Assessoria, O que faz dar certo) | Regra 40/60, curva 30/60/90 e aceite |
| CNPJ, IE, certificado A1, regime, subconta | Formulário da implantação, separado da entrada | Trazer para a entrada, por cenário |
| Acessos | Cofre cifrado com registro de quem viu | Cliente marca o convite; equipe valida na prática |
| Fotos e planilha de cadastro | Não localizado na entrada | Envio e conferência de campos |
| Bônus de cadastro | Cenário sugerido pede conferência manual | Campo no contrato |
| Classificar cenário e liberar | Cenário é só texto sugerido ao CS | Regra que abre ou segura a agenda |
| Cobrar pendência | D2 e D4 existem, mas a mensagem ao cliente nasce desligada | Cobrança por item e régua do cadastro |
| Marcar o primeiro encontro | Pronto | Abrir só com a conta liberada |
| Passar contexto ao consultor | Respostas visíveis na ficha | Resumo único antes do encontro |
| Avisar a equipe | Pronto (painel e Discord) | Aviso de "liberado" e de "travado" |

## 3. A jornada do cliente

| Fase | O cliente faz | O sistema faz | Pessoa só se |
|---|---|---|---|
| 0. Chegada | Abre o link | Confere contrato assinado e venda; envia boas-vindas | Contrato sem assinatura: Comercial |
| 1. Conhecer | Avatar, momento, canais, negócio, equipe, ritmo, estado, objetivo | Monta a trilha e define o cenário | Pedir ajuda |
| 2. Diagnóstico | Margem, estoque, preço, Ads, ERP, meta em número | Marca riscos para o consultor | Meta incompatível com o contrato |
| 3. Combinado | Vê o método, os 40/60 e a curva 30/60/90; aceita | Guarda data e versão do aceite | Não concorda |
| 4. Conta pronta | Só os itens do cenário dele | Confere, cobra e mostra o que falta | Validar acesso; item reprovado ou vencido |
| 5. Liberação | Escolhe o horário | Abre a agenda, avisa Discord, entrega o resumo | Liberação por exceção, com motivo |
| 6. Primeiro encontro | Participa | Registra próximos passos: ação, responsável, prazo | Consultor conduz |

## 4. Regra de liberação

Contrato assinado é obrigatório em todos. Depois:

| Item | Já vende, sem cadastro agora | Já vende, bônus no 1º mês | Não vende, sem bônus | Não vende, com bônus |
|---|:-:|:-:|:-:|:-:|
| Acessos recebidos e testados | sim | sim | sim | sim |
| Conta granteada | sim | sim | sim | sim |
| Conta ativa em CNPJ | confirmar | confirmar | sim | sim |
| Fiscal concluído | confirmar | confirmar | sim | sim |
| Fotos dos produtos | não | sim | não | sim |
| Planilha de cadastro completa | não | sim | não | sim |
| Prazo do cadastro combinado | não | não | sim | não |

- "Confirmar" = o cliente declara; não bloqueia, mas vira alerta se a resposta for "não" ou "não sei".
- Sem conta criada: entra antes a criação da conta, com apoio do CS.
- CPF: só com liberação manual e motivo.
- Planilha completa: NCM, nome, descrição, preço, dimensões e peso embalado, link de referência. SKU se houver.
- Estados de cada item: `pendente → enviado → aprovado` ou `devolvido` com motivo.
- O sistema confere formato e preenchimento. Acesso funcionando, fiscal correto e qualidade de foto precisam de validação humana.

## 5. Régua de cobrança

| Quando | Ação |
|---|---|
| D0 | Boas-vindas com o link |
| 24 h sem avançar | Lembrete ao cliente e aviso ao CS (o aviso ao CS já existe) |
| D+2 | Lembrete só dos itens que faltam |
| D+4 | Segundo lembrete, com a data final |
| D+5 | Prazo da planilha e das fotos |
| D+6 | Validação da equipe |
| Vencido | CS combina nova data; dias parados pelo cliente ficam registrados |

O manual conta dias úteis; a implantação atual conta dias corridos. A régua do cadastro deve usar dias úteis.

## 6. Animações

Uma por conceito, de 20 a 40 s, 16:9, com legenda. Perguntas simples ficam sem vídeo, para não atrasar o cliente.
O passo já aceita YouTube, Vimeo, Loom, Drive, Panda e Bunny. Hoje nenhum dos passos conferidos tem vídeo.

| # | Passo | Mensagem | Cena |
|---|---|---|---|
| 1 | Sua evolução começa aqui | O sistema guia, um passo por vez | Vendedor acende os lampiões do caminho |
| 2 | Como funciona a consultoria | A direção é nossa, a execução é sua | Consultor aponta a rota, vendedor dirige |
| 3 | Como funciona a assessoria | A gente executa o contratado; estoque e envio são seus | Duas equipes na mesma esteira |
| 4 | O que faz dar certo | 40% nós, 60% você; estrutura, validação, performance | Motor que só gira com as duas peças |
| 5 | Sua conta pronta para vender | CNPJ, fiscal, produtos, acesso | Quatro travas abrem o portão |
| 6 | Como dar acesso | Convite de colaborador, nunca senha | Crachá entregue, chave guardada |
| 7 | Planilha e fotos | O que preencher e como fotografar | Produto vira ficha e depois anúncio |
| 8 | Primeiro encontro | Chegue com produtos, custos e uma meta | Mesa pronta, agenda confirmada |

**Estilo:** fundo azul-escuro, laranja Place2u e linhas de luz, como no Canva, com o mesmo personagem em todas.
**Produção:** Higgsfield gera as cenas sem texto. Título, logo, legenda e narração entram na montagem, para não saírem com erro.
**Telas reais** (convite no Mercado Livre, Shopee): gravação de tela, não IA.
**Ordem:** piloto com o vídeo 5; aprovar estilo e custo; depois os demais. Cotar antes de gerar: a conta tinha 50 créditos em 13/12.

### Roteiro do piloto (vídeo 5, cerca de 30 s)

1. **0–5 s.** Personagem diante de um portão com quatro travas. "Antes de vender, a sua conta precisa estar pronta."
2. **5–10 s.** Primeira trava acende: documento. "Conta no CNPJ e parte fiscal em dia, para a nota sair e o envio não atrasar."
3. **10–16 s.** Segunda: caixas e câmera. "Produtos ativos, ou a lista do que vamos cadastrar, com fotos."
4. **16–22 s.** Terceira: crachá. "Acesso da nossa equipe por convite. Nunca mande senha por mensagem."
5. **22–30 s.** Quarta: calendário; o portão abre. "Tudo certo? A agenda do seu consultor abre para você."

## 7. Onde as fontes se contradizem

| Tema | Divergência | Recomendação |
|---|---|---|
| Kickoff | Manual: CS em até 24 h. Sistema: primeiro encontro com o consultor após a entrada | Trocar o kickoff do CS pela entrada guiada; 24 h vira prazo para começar |
| Senha | Playbook pede login e senha ADM no LastPass. Sistema diz que senha nunca é pedida por mensagem | Convite sempre que houver; exceção só no cofre |
| Onde registrar | Notion, HAD, LastPass, Discord, CRM | Painel como fonte do onboarding; Discord só recebe aviso |
| Pendência | 48 h no playbook, 5 dias úteis no manual | 48 h para informação simples; 5 dias úteis para planilha e fotos |
| Fluxograma na consultoria | Foi escrito para liberar à operação, mas na consultoria quem executa é o cliente | Na consultoria, adaptar os itens (decisão abaixo) |
| Etapas | O playbook pula da 5 para a 9 | Confirmar se falta conteúdo |
| Canva, página 8 | Traz instrução interna ("vou mostrar as ferramentas que o cliente vai usar") | Remover antes de mostrar ao cliente |

## 8. Decisões do David

1. **Consultoria também trava a agenda?** Recomendo travar só por contrato e acesso; fiscal e produtos viram alerta. Na assessoria, vale a tabela inteira.
2. **O contrato conta desde quando?** O Protocolo recomenda D0 (pagamento) e deixa a decisão em aberto. Alinhar com o texto do contrato.
3. **O CS ainda faz uma ligação curta?** Recomendo só para quem pede ajuda, para por 24 h ou começa do zero.

## 9. Ordem de construção

1. **Trava:** itens por cenário, estados, bônus no contrato e regra de liberação, reaproveitando `implantacoes`. Clientes já atendidos não são afetados.
2. **Coleta:** pré-requisitos, diagnóstico, fotos e planilha dentro da entrada.
3. **Cobrança e resumo:** régua por item e resumo para o consultor.
4. **Animações:** piloto, aprovação, demais vídeos. Pode andar em paralelo.

**Pronto quando:** um cliente de teste de cada cenário chega ao agendamento sem o CS coletar ou cobrar nada, e nenhum passa com item obrigatório pendente.
**Medir:** tempo até começar, tempo até liberar, passo onde mais param, % que precisou do CS, dias parados por pendência.
