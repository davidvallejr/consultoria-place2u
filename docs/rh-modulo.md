# RH e administrativo dentro do sistema: o que está pronto e o que falta

Objetivo: tirar do braço as rotinas de RH, departamento pessoal e administrativo. Quase toda a equipe é de parceiros PJ,
então o centro é o módulo **Prestadores PJ**; o que é de CLT e estagiário entra como calendário de obrigações.
Linguagem: contrato entre empresas, nunca de emprego (ver `NOMENCLATURA.md`).

## A esteira (um gatilho puxa o próximo)

| Gatilho | O que o sistema faz sozinho | Quem age |
|---|---|---|
| Parceiro preenche o autocadastro pelo link | Cria o cadastro pendente e valida CPF, CNPJ, CEP e Pix | parceiro |
| Gestão aprova (status ativo) | Gera o contrato pelo modelo, assume início e vigência (12 meses), manda o link do portal | gestão: um clique |
| Contrato sem aceite há 2 e 5 dias | Lembra o parceiro; no 5º dia avisa a gestão | — |
| Parceiro aceita no portal (nome + CPF conferido) | Guarda o texto, o hash, IP e data; avisa a gestão; manda as boas-vindas com o link de cadastro no painel | parceiro |
| Acesso ao painel liberado | A trilha de integração de "todo novo parceiro" já vale para ele (Capacitação) | diretoria aprova o acesso |
| Todo mês | Sugestão de nota, lembretes de prazo e atraso, conferência do XML, aprovação e pagamento (já existia) | financeiro paga |
| 30 e 7 dias antes do fim do contrato | Avisa a gestão: renovar, ajustar ou encerrar | gestão |
| Mudou valor, função ou datas | "Gerar aditivo" na ficha | gestão: um clique |
| Gestão inicia o encerramento | Gera o distrato, pede o aceite, abre a lista de encerramento | gestão confere a lista |
| Distrato aceito + lista completa + data alcançada | Desliga o parceiro e avisa a gestão | — |
| Dias fixos do mês | Avisa a gestão das obrigações: espelho de ponto (3), folha (5), notas PJ (10), pagamento PJ (20), seguro (28), VA/VR (29), VT (30) | administrativo |

Onde fica: ficha do prestador › aba **Contrato** (integração, documentos, encerramento); portal do prestador › **Seus documentos**;
Configurações › Prestadores PJ › **Esteira do contrato** (liga/desliga, modelos, vigência, lista de encerramento) e **Régua de lembretes** (dias antes do fim do contrato).

## Assinatura pela Autentique (prestador, CLT e estágio)

Configurações › Integrações › **Autentique (contratos de prestador, CLT e estágio)**: a chave da API, quem assina pela empresa (nome e e-mail)
e o modo. Nasce em **modo de teste** (a Autentique não cobra e a assinatura não tem valor jurídico); escreva `valendo` no campo Modo para valer.

| Vínculo | O que acontece |
|---|---|
| Prestador PJ | O contrato, o aditivo e o distrato gerados pelo sistema vão sozinhos para a Autentique, com o prestador e a empresa como signatários. Todos assinaram: vale como aceite, o PDF assinado fica ligado ao documento e a esteira segue (boas-vindas, encerramento). |
| CLT e estágio | Em RH e rotinas › pessoa › **Assinatura pela Autentique**: anexa-se o PDF que veio da contabilidade ou do agente de integração, com outros signatários se preciso (o coordenador do curso). A situação de cada um aparece ali. |

- O sistema fica sabendo da assinatura pelo aviso da Autentique (cadastre o endereço que a tela de Integrações mostra) e, de todo modo, consulta cada documento em aberto a cada 30 minutos. O aviso só manda conferir: a situação sempre vem da consulta à API.
- Recusa fica registrada com o motivo e avisa a gestão.
- Se a Autentique estiver desligada ou falhar no envio, o documento do prestador sai do mesmo jeito e é aceito no portal, como antes.
- O arquivo do prestador vai em HTML. Se a Autentique só aceitar PDF na sua conta, o envio falha, fica registrado na linha do tempo e o documento segue pelo portal; aí falta gerar PDF no sistema.
- O PDF de CLT e estágio não é guardado no sistema: fica na Autentique, e aqui ficam a situação e o link do assinado.

## E-mail do sistema

Configurações › Integrações › **E-mail (SMTP)**: servidor de saída, porta, login (o e-mail completo da caixa) e senha, em campos separados.
A senha fica cifrada no banco e não volta para a tela. O botão **Testar** confere o login no servidor. Sem nome de remetente, vale o próprio login
(a maioria dos provedores recusa remetente diferente da caixa que envia). É por aqui que saem os lembretes e avisos por e-mail aos prestadores.

## Para ligar (nesta ordem)

1. Rodar as migrações `0092` a `0094` (o deploy roda).
2. Em Configurações › Prestadores PJ, **colar o texto do jurídico** nos três modelos. Os que vêm no sistema são curtos e servem só de ponto de partida.
   Campos disponíveis: os de `CAMPOS_MODELO` (`packages/domain/src/prestadores-esteira.ts`); campo errado não deixa salvar.
3. Preencher o link de cadastro no painel (Configurações › Permissões) e conferir a lista de encerramento.
4. Ligar a **Régua de lembretes** e a **Esteira**. Quem já estava na base antes de ligar não recebe contrato sozinho: para esses, "Gerar contrato" na ficha, um a um.

Desligada, nada sai sozinho; gerar documento à mão funciona sempre.

## O padrão que veio do Litoral Reservas

A faxina do Litoral só é paga com a prova do serviço. O mesmo desenho, aqui:

| No Litoral | Aqui |
|---|---|
| Reserva muda de estado e dispara tudo numa porta só | Aprovar o prestador, cadastrar a pessoa ou marcar a saída dispara contrato, lista e avisos |
| Ficha do hóspede pelo link, com cobrança de quem não preencheu | Autocadastro e portal do prestador; lembretes em 2 e 5 dias |
| Contrato com hash e trilha | Contrato, aditivo e distrato aceitos no portal, imutáveis depois do aceite |
| Faxina paga só com foto e vídeo | **Nota aprovada e paga só com a entrega do mês conferida** (Configurações › Entrega do mês) |
| Selo verde, amarelo, vermelho da prova | **Pontos de atenção do contrato** na ficha, aba Provas |
| Aviso com chave única, uma vez só | Igual: cada lembrete e cada aviso tem chave e nunca repete |

Duas diferenças de propósito. A prova é do **resultado** (o que foi entregue, com links), nunca de horário, presença ou
localização: controlar jornada de prestador é o que caracteriza subordinação. E o atalho manual foi fechado: com a exigência
ligada, nem a aprovação automática nem o botão de pagar passam sem entrega conferida.

### Provas: o que o sistema registra e o que ele não faz

- **Entrega do mês**: o prestador descreve o que entregou e anexa os links; a gestão confere ou pede ajuste. Conferida, não muda mais.
- **Declaração de autonomia**: quatro perguntas respondidas pelo próprio prestador (outros clientes, horário, meios próprios, substituição).
- **Pontos de atenção**: fatos do cadastro e do histórico que fogem de um contrato entre empresas, cada um com o que fazer
  (sem contrato, Pix em CPF, sem nota, auxílio-transporte com dias fixos, férias ou falta lançadas, resposta "não" na declaração, MEI acima do limite).
- **Dossiê** (ficha › Provas › Abrir o dossiê): contrato aceito, notas do CNPJ, pagamentos, entregas conferidas, recessos combinados,
  declaração e os pontos de atenção, com hash. Imprime ou salva em PDF.

O sistema registra fatos e mostra onde a prática foge do contrato. Não fabrica prova nem garante ausência de vínculo:
se o dia a dia tem ordem direta, horário fixo e exclusividade, o que resolve é mudar a prática. O dossiê é para o advogado.

## RH e rotinas (Gestão › RH e rotinas)

| Gatilho | O que o sistema faz sozinho |
|---|---|
| Cadastrar pessoa CLT ou estagiária | Abre a admissão com 9 (CLT) ou 11 (estágio) passos e o prazo de cada um a partir da data de início |
| Marcar a saída | Abre a lista de desligamento; lista fechada e data alcançada, o cadastro fica inativo |
| 5 dias antes do vencimento | Gera o lote do mês seguinte de transporte (CLT, estágio e PJ) e de alimentação (CLT) como rascunho: dias úteis, feriados da empresa, ausências aprovadas, desconto de até 2,5% para CLT |
| Lote aprovado | Trava os valores; planilha para o banco ou para a operadora do cartão |
| Lançar férias | Valida saldo, mínimo de 5 dias, até 3 períodos, um de 14, início e antecedência |
| Todo dia | Avisa: férias a conceder (90, 60, 30 dias), aviso e pagamento de férias, termo de estágio (45, 30, 7 dias) com saldo de recesso, passo de processo atrasado |
| Toda segunda | Lembra de conferir o ponto da semana |
| 2 dias antes de o mês virar | Abre o fechamento da folha, com o pacote do mês montado para a contabilidade |
| Abrir vaga | Lista de 10 passos, candidatos por etapa e a mensagem pronta de cada etapa |

## O que cada rotina virou

| Rotina | Situação |
|---|---|
| Contratação de parceiro PJ | Automática com um clique de aprovação |
| Gestão dos contratos PJ (vigência, aditivo, nota mensal, pagamento) | Automática; pagamento e aditivo pedem um clique |
| Distrato de parceiro PJ | Automático depois de iniciar; a lista de encerramento é conferida à mão |
| Integração do parceiro novo | Automática: boas-vindas, acesso e trilha; etapas calculadas na ficha |
| Auxílio-transporte e vale-alimentação | Lote calculado sozinho; alguém confere os dias, aprova e faz o pagamento no banco e na operadora |
| Férias, recessos e ausências | Lançamento com validação, saldo e avisos automáticos; a contabilidade processa o pagamento |
| Controle de estagiários | Avisos de termo e saldo de recesso automáticos; a prorrogação é pedida ao agente de integração por fora |
| Admissão e desligamento CLT e de estagiário | Lista com prazos e avisos de atraso; cada passo é feito por alguém e marcado |
| Recrutamento | Vaga com lista, candidatos e mensagens prontas; triagem de currículo e envio das mensagens são manuais |
| Folha e ponto | Avisos nos dias certos; a execução é no sistema de ponto e na contabilidade |
| Seguro de vida | Passo nas listas de admissão e de saída e aviso mensal; a inclusão é no portal da seguradora |
| Arquivo | Contrato, aditivo, distrato e entregas ficam no sistema, com hash. Documentos pessoais ficam fora, com o link da pasta no cadastro |

## Decisões e limites

- **Aceite no portal ou assinatura na Autentique.** Sem a Autentique ligada, a prova é link pessoal + CPF conferido + IP, navegador, data e o hash do texto aceito. Com ela, é a assinatura eletrônica deles, com o PDF assinado.
- **Valor por extenso e RG** não são campos: o modelo deve usar valor em algarismos e CPF.
- **Dia fixo no calendário.** Dia que não existe no mês cai no último dia; 5º dia útil e feriados não são calculados.
- **Trilha na ficha.** A etapa fecha com o acesso liberado; o andamento real das aulas está em Capacitação › Equipe.
- **Uma lista de encerramento para todos.** Por função, quando alguém pedir.
- **Evidência é link ou relato.** Não há envio de arquivo, foto ou vídeo para dentro do sistema; o link aponta para onde o material está.
- **Escala presencial é média semanal.** Os dias de cada pessoa são corrigidos no lote antes de aprovar.
- **Férias: 30 dias por período**, sem redução por faltas nem abono; a contabilidade ajusta esses casos.
- **Sem integração** com o sistema de ponto, a operadora do cartão, a seguradora, o agente de integração e o banco: o sistema entrega a planilha e o aviso.

## Próximos módulos (ainda sem código)

- **Contas a pagar com aprovação em lote**: o financeiro já trabalha assim em planilha (lote datado, favorecido, valor, ok). Base pronta para virar tela: cronograma mensal + lote + aprovação da diretoria.
- **Eventos**: orçamento por categoria, cotações, pagamentos parciais, lista de materiais e comunicação antes, durante e depois. Existem três planilhas de eventos passados que servem de modelo.
- **Contratos de fornecedor e do escritório** com vencimento (locação, seguro, laudo): o mesmo aviso de vigência dos prestadores resolve.
- **Patrimônio** (notebooks: com quem está) ligado ao encerramento do parceiro.
