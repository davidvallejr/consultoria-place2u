# Estrutura da comunicação interna

Como a equipe se fala para entregar a consultoria: onde cada assunto vai, quem passa para quem, em quanto tempo e em que reunião
se resolve o resto. O funcionamento do sistema está em `docs/comunicacao-interna.md`.

Cinco regras:

1. **Todo assunto tem um lugar só.**
2. **Precisa de ação? É pedido**, com uma pessoa e um prazo.
3. **Ficou combinado? É decisão**, escrita na conversa do cliente.
4. **O cliente é avisado por uma pessoa só:** o consultor da conta. Na ausência dele, o reserva.
5. **Reunião resolve o que o pedido não resolveu.** Não serve para ler status.

## 1. Onde falar o quê

| Quando | Onde | Quem responde | Em quanto tempo |
|---|---|---|---|
| Assunto de um cliente | Conversa do cliente | Quem conduz a conta | Sem prazo. Se precisa de prazo, é pedido |
| Alguém precisa fazer algo | Pedido | A pessoa escolhida | 2 horas úteis, 1 dia, 3 dias ou 1 semana |
| Resposta para o cliente | WhatsApp, pela fila de atendimento | Consultor ou atendimento | Urgente em 30 minutos úteis; o resto em 2 horas úteis |
| Análise ou caso para uma venda | Análises para venda | Consultor do canal | 1 dia útil |
| Regra de marketplace, erro, ferramenta | Dúvidas técnicas | Head do canal | 2 horas úteis |
| Contrato ou cobrança de um cliente | Conversa do cliente | Administrativo ou financeiro | Pelo prazo do pedido |
| Contrato ou financeiro sem cliente | Contratos e financeiro | Administrativo ou financeiro | Pelo prazo do pedido |
| Aviso para todos | Geral | Ninguém precisa responder | |
| Resumo de reunião | Registro do encontro, na ficha | Quem conduziu | No mesmo dia |
| Senha ou acesso | Cofre, na aba Acesso da ficha | | |
| Assunto pessoal ou contrato de um parceiro | Direto com a gestão | Gestão | Nunca nas conversas |

## 2. Quem passa para quem

As passagens estão prontas no botão **Pedido** da conversa do cliente: escolher uma preenche o texto e o prazo.
Quem recebe marca **Resolver** e abre a passagem seguinte.

| Passagem | Quem faz | Prazo | Pronto quando |
|---|---|---|---|
| 1. Conferir o contrato | Administrativo | 2 horas úteis | Assinado, com valor, duração e marketplace iguais ao vendido |
| 2. Definir o consultor | Head | 1 dia útil | Consultor e reserva escritos na conversa |
| 3. Abrir o grupo e dar boas-vindas | CS | 1 dia útil | Grupo ligado ao cliente e consultor apresentado |
| 4. Testar os acessos | Consultor | 1 dia útil | Entrou em cada um; o que falta virou pendência com data |
| 5. Marcar a 1ª reunião | Consultor | 1 dia útil | Data confirmada pelo cliente |

Meta: consultor definido em até 1 dia útil depois do contrato conferido. No Discord, da venda ao consultor, foram 5,6 dias na mediana.
A implantação D0–D7 da ficha continua valendo e mostra o que já foi feito.

| Durante o contrato | Quem faz | Prazo | Pronto quando |
|---|---|---|---|
| Cliente em risco | Head | 2 horas úteis | Alguém falou com o cliente e o próximo passo está escrito |
| Cliente sem responder (7 dias ou mais) | CS | 1 dia útil | Ligação feita e resposta registrada |
| Conferir uma cobrança | Financeiro | 1 dia útil | Resposta escrita antes de falar com o cliente |
| Trocar o consultor | Consultor novo | 1 dia útil | Leu as decisões e falou com o cliente |
| Renovar ou encerrar | CS | 3 dias úteis | Decisão registrada: renova ou encerra |
| Encerrar o contrato | Administrativo | 1 dia útil | Contrato encerrado no sistema e cobranças paradas |

**A 1ª reunião só é marcada com contrato assinado.** Sem assinatura, a passagem 1 não é resolvida e nada começa.

## 3. Quando não anda

| Situação | O que acontece |
|---|---|
| Pedido venceu | O sistema avisa quem faz e quem pediu |
| Mais de 1 dia útil vencido | O sistema avisa a gestão. O head resolve, passa para outra pessoa ou combina novo prazo |
| Quem recebeu não é a pessoa certa | Passa para outra pessoa no próprio pedido, sem abrir outro |
| Conta suspensa, reputação caindo ou cliente querendo sair | Ligação para o head na hora, e pedido de 2 horas para ficar registrado |
| O consultor não pode atender | O reserva assume a conversa do cliente; o head avisa |

## 4. Ritmo

Nenhuma reunião nova. São os encontros que já existem, cada um com uma pergunta e um resultado escrito.

| Encontro | Pergunta | Sai com |
|---|---|---|
| Ronda R.A.D.A.R., todo dia, cada consultor | Minhas contas estão bem hoje? | Pedidos para o que precisa de outra pessoa |
| Pedidos "Com você", todo dia | O que vence hoje? | Resolvido, passado ou novo prazo |
| Consultor e analistas, segunda, 20 a 30 min | O que está travado? | Pedidos com dono |
| Encontro do time, segunda 10h | Quais clientes precisam de atenção esta semana? | Até 5 clientes, cada um com um pedido |
| Mesa Estratégica, quinta 11h | O que muda na estratégia? | Decisões escritas |
| Fechamento da semana, sexta | O que venceu e por quê? | Nenhum pedido vencido sem explicação |
| Dia 5 de cada mês | Todo cliente tem plano e reunião marcada? | Lista do que falta, com dono |

No encontro de segunda a tela aberta é **Vencidos da equipe**. Quem está em dia não precisa falar.

## 5. Como escrever

- **Um assunto por mensagem.** Dois assuntos são duas mensagens.
- **Pedido bom** diz o que fazer, o que já se sabe e quando está pronto. "Consegue ver isso?" não é pedido.
- **Resolver com resposta.** "Feito" não ajuda quem ler daqui a um mês. "Cobrança de novembro cancelada, cliente avisado" ajuda.
- **Correção de trabalho é em particular**, com quem fez. Nunca na conversa do cliente.
- **Fora da janela de atendimento de quem recebe**, o pedido espera: o prazo só conta hora útil.

## 6. Robôs

| Robô avisa | Para quem |
|---|---|
| Prazo do atendimento vencido, implantação atrasada, pedido vencido | A pessoa que faz. Depois, a gestão |
| Contrato a 30 dias do fim | Quem conduz e a gestão, uma vez. Quem conduz abre a passagem "Renovar ou encerrar" |
| Cliente sem responder | Quem conduz. "Ok" e "obrigado" não contam como pendência |

Nenhum robô escreve nas conversas.

## 7. Do Discord para cá

| Hoje no Discord | Vai para |
|---|---|
| Canais de cliente, um por marketplace | Uma conversa por cliente |
| Categorias novos, onboarding, carteira, pausa, finalizados | Situação do contrato e implantação, na ficha |
| Fórum de solicitações | Análises para venda; o administrativo, em Contratos e financeiro |
| Resumo de reunião colado no canal | Registro do encontro |
| Pendência financeira | Pedido "Conferir uma cobrança" |
| Alertas de inatividade e vencimento | Sininho da pessoa |
| Rituais e jornada inicial | Rituais e Minhas aulas |
| Conversa livre, comemorações, marketing | Continuam no Discord |

Assessoria continua no Discord até a consultoria completar o piloto.

## 8. Implantação

A equipe fica reduzida de 21/12 a 04/01. Por isso o piloto começa em janeiro.

| Quando | O quê | Quem |
|---|---|---|
| Até 18/12 | Escolher a carteira do piloto e o reserva de cada conta. Trocar as senhas expostas e guardar no cofre | Head e consultor |
| 05/01 | 30 minutos com a equipe do piloto: as cinco regras e um pedido feito por cada um | Head |
| 05/01 a 18/01 | Pedidos só no sistema. No Discord, quem pedir recebe a resposta "abre na conversa do cliente" | Equipe do piloto |
| 19/01 | Comparar com a tabela abaixo e decidir | Diretoria e head |
| A partir de 20/01 | Uma carteira por semana. O canal do Discord vira só leitura quando a carteira entra | Head |

## 9. Como saber se funcionou

| Medida | No Discord | Meta do piloto |
|---|---|---|
| Da venda ao consultor definido | 5,6 dias (mediana) | 2 dias úteis |
| Da venda à 1ª reunião | 8 dias (mediana) | 5 dias úteis |
| Pedidos sem resposta em 24 horas | 17% | Menos de 5% |
| Pedidos sem nenhuma resposta | 4% | Zero |
| Clientes em silêncio por 7 dias ou mais | 22 episódios em 107 canais | Todos com ligação registrada |

As metas são uma proposta: a diretoria confirma antes de 05/01.
