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

## Para ligar (nesta ordem)

1. Rodar a migração `0092_pj_esteira.sql` (o deploy roda).
2. Em Configurações › Prestadores PJ, **colar o texto do jurídico** nos três modelos. Os que vêm no sistema são curtos e servem só de ponto de partida.
   Campos disponíveis: os de `CAMPOS_MODELO` (`packages/domain/src/prestadores-esteira.ts`); campo errado não deixa salvar.
3. Preencher o link de cadastro no painel (Configurações › Permissões) e conferir a lista de encerramento.
4. Ligar a **Régua de lembretes** e a **Esteira**. Quem já estava na base antes de ligar não recebe contrato sozinho: para esses, "Gerar contrato" na ficha, um a um.

Desligada, nada sai sozinho; gerar documento à mão funciona sempre.

## O que cada rotina virou

| Rotina | Situação |
|---|---|
| Contratação de parceiro PJ | Automática com um clique de aprovação |
| Gestão dos contratos PJ (vigência, aditivo, nota mensal, pagamento) | Automática; pagamento e aditivo pedem um clique |
| Distrato de parceiro PJ | Automático depois de iniciar; a lista de encerramento é conferida à mão |
| Integração do parceiro novo | Automática: boas-vindas, acesso e trilha; etapas calculadas na ficha |
| Arquivo de documentos | Contrato, aditivo e distrato ficam no sistema, com hash. Documentos pessoais continuam fora |
| Folha, ponto, vale-transporte, vale-alimentação, seguro de vida | Calendário avisa no dia; a execução segue manual (poucas pessoas em regime CLT e estágio) |
| Férias e recessos | Avisos de vigência cobrem o estágio pelo contrato; férias CLT seguem manuais |
| Admissão e desligamento CLT e de estagiário | Manuais (contabilidade e agente de integração fazem a parte legal) |
| Recrutamento e seleção | Fora do sistema. A trilha de integração substitui o envio manual do curso |

## Decisões e limites

- **Aceite, não assinatura qualificada.** A prova é link pessoal + CPF conferido + IP, navegador, data e o hash do texto aceito.
  Se o jurídico pedir mais, o caminho é o código por WhatsApp que o contrato do cliente já usa (`contrato.service.ts`).
- **Valor por extenso e RG** não são campos: o modelo deve usar valor em algarismos e CPF.
- **Dia fixo no calendário.** Dia que não existe no mês cai no último dia; 5º dia útil e feriados não são calculados.
- **Trilha na ficha.** A etapa fecha com o acesso liberado; o andamento real das aulas está em Capacitação › Equipe.
- **Uma lista de encerramento para todos.** Por função, quando alguém pedir.

## Próximos módulos (ainda sem código)

- **Contas a pagar com aprovação em lote**: o financeiro já trabalha assim em planilha (lote datado, favorecido, valor, ok). Base pronta para virar tela: cronograma mensal + lote + aprovação da diretoria.
- **Eventos**: orçamento por categoria, cotações, pagamentos parciais, lista de materiais e comunicação antes, durante e depois. Existem três planilhas de eventos passados que servem de modelo.
- **Contratos de fornecedor e do escritório** com vencimento (locação, seguro, laudo): o mesmo aviso de vigência dos prestadores resolve.
- **Patrimônio** (notebooks: com quem está) ligado ao encerramento do parceiro.
- **Benefícios CLT e estágio** com cálculo por dias úteis, se o número de pessoas crescer.
