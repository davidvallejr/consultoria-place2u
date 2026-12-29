# Processos de RH e administrativo: como cada um funciona e onde está no sistema

Fonte: as 15 fichas de processo preenchidas pelo administrativo (dez/2026). Aqui fica o processo; contatos, links e dados
de pessoas ficam fora do repositório. "Manual" = alguém ainda faz por fora do sistema. Visão geral do módulo: `rh-modulo.md`.

Legenda da situação: **automático** (o sistema faz), **um clique** (o sistema prepara, alguém confirma), **guiado** (lista com prazos e avisos; alguém executa), **manual**.

| # | Processo | Situação | Onde |
|---|---|---|---|
| 01 | Recrutamento e seleção | guiado | RH e rotinas › Vaga |
| 02 | Contratação CLT | guiado | RH e rotinas › Pessoa (abre a admissão) |
| 03 | Contratação de prestador PJ | um clique | Prestadores PJ › aprovar |
| 04 | Contratação de estagiário | guiado | RH e rotinas › Pessoa (abre a admissão) |
| 05 | Gestão de prestadores PJ | automático | Prestadores PJ › ficha e esteira |
| 06 | Folha CLT e contabilidade | guiado | RH e rotinas › Fechamento da folha |
| 07 | Controle de estagiários | automático (avisos) | RH e rotinas › CLT e estágio |
| 08 | Vale-transporte | um clique | RH e rotinas › Vales do mês |
| 09 | Vale-alimentação e refeição | um clique | RH e rotinas › Vales do mês |
| 10 | Seguro de vida | guiado | passo das listas de admissão e saída |
| 11 | Férias, recessos e ausências | um clique | RH e rotinas › Férias e ausências |
| 12 | Desligamento CLT e estagiário | guiado | RH e rotinas › Pessoa › desligar |
| 13 | Distrato de prestador PJ | um clique | Prestadores PJ › ficha › Contrato |
| 14 | Ponto eletrônico | manual, com avisos | calendário e fechamento da folha |
| 15 | Arquivo e confidencialidade | parcial | documentos no sistema; pasta por pessoa fora |

---

## 01 Recrutamento e seleção
- **Gatilho:** a liderança pede a abertura de uma vaga.
- **Passos:** alinhar o perfil → anúncio e divulgação → triagem dos currículos (chegam numa caixa de e-mail de vagas) → vídeo de 1 minuto → entrevistas → cobrar os avaliadores → teste prático, quando a vaga pede → retorno a todos → curso de integração ao aprovado → encaminhar para contratação.
- **Regras:** sem vídeo o candidato não segue. A decisão final é da liderança da vaga.
- **Exceções:** avaliador que não responde é cobrado e, persistindo, vai para a liderança; aprovado que desiste devolve a vaga ao próximo aprovado nas etapas.
- **No sistema:** a vaga abre uma lista de 10 passos com prazo, a relação de candidatos por etapa e a mensagem pronta de cada etapa (copiada ao mudar a etapa).
- **Manual:** ler currículos, enviar as mensagens, conduzir entrevista e teste.
- **Em aberto:** critérios objetivos por vaga (o que elimina e o que aprova) e prazo de referência da seleção.

## 02 Contratação CLT
- **Gatilho:** candidato aprovado em regime CLT, com cargo e salário definidos pela liderança.
- **Prazos:** documentos na contabilidade pelo menos 3 dias úteis antes do início; exame admissional antes de começar.
- **Passos:** pedir e conferir documentos → enviar à contabilidade por e-mail → agendar o exame (por mensagem) e mandar a guia → receber e assinar os documentos de contratação → arquivar → criar o perfil no ponto → incluir nos benefícios → confirmar o início com a liderança.
- **Exceções:** documento ilegível volta ao candidato; sem exame ninguém começa; atraso da contabilidade reabre a data de início; desistência é avisada à liderança e à contabilidade.
- **No sistema:** cadastrar a pessoa abre a admissão com 9 passos e o prazo de cada um a partir do início; passo vencido vira aviso.
- **Manual:** cada passo é executado por alguém e marcado (com o link da prova, se houver).

## 03 Contratação de prestador PJ
- **Gatilho:** candidato aprovado como prestador.
- **Regras:** valor e escopo definidos pela liderança; CNPJ ativo antes de começar; contrato aceito antes do início; apuração de dia 10 a dia 10, nota até o dia combinado e pagamento depois dela.
- **Exceções:** sem CNPJ não começa; dado divergente volta para correção; cláusula fora do padrão e pedido de alteração vão ao jurídico.
- **No sistema:** o prestador se cadastra pelo link; aprovar gera o contrato pelo modelo e manda o link do portal; o aceite fica guardado com hash; as boas-vindas explicam nota, prazo e entrega.
- **Em aberto:** os modelos por função (com anexo de escopo) estão com o jurídico; o sistema usa um modelo único com função e descrição do serviço de cada prestador.

## 04 Contratação de estagiário
- **Gatilho:** candidato aprovado para estágio.
- **Prazos:** o agente de integração leva até 2 dias úteis para emitir o termo; pedir com início previsto para uns 20 dias à frente, porque a instituição de ensino pode demorar a assinar.
- **Passos:** identidade e comprovante de matrícula → definir o supervisor (precisa ter cursado o mesmo curso) → e-mail ao agente com texto padrão, dados, documentos e pelo menos 3 atividades da lista, gestores em cópia → conferir o termo → assinaturas (empresa, estudante, coordenador; pela plataforma do agente ou, se a instituição exigir, pela nossa, e o estudante leva à instituição) → exame → demais documentos → contabilidade → arquivo → ponto.
- **Regras:** até 6 horas por dia e 30 por semana, sem hora extra; até 2 anos na mesma empresa.
- **Exceções:** coordenador que demora é cobrado pelo estudante; solicitação devolvida é corrigida e reenviada; matrícula irregular trava o processo.
- **No sistema:** a admissão de estágio abre com 11 passos nessa ordem; o sistema avisa se o número de estagiários passa do limite geral da lei e se o termo passa de 2 anos.

## 05 Gestão de prestadores PJ
- **Rotina:** verificação mensal de contratos, vigências e pendências; formalizar mudanças.
- **Regras:** contrato de 12 meses, com renovação automática por períodos iguais; qualquer parte encerra a qualquer momento, sem multa nem aviso prévio; pedem aditivo: valor, atividades ou escopo, vigência, inclusão ou retirada de serviço, condições comerciais. Dúvida de interpretação vai ao jurídico; nota e pagamento são do financeiro.
- **No sistema:** aviso 30 e 7 dias antes do fim; passado o fim sem pedido de encerramento, **o contrato se renova sozinho** e fica registrado; mudar valor, função ou escopo no cadastro **gera o aditivo sozinho** para o aceite; contrato e aditivo sem aceite são cobrados em 2 e 5 dias.

## 06 Folha CLT e contabilidade
- **Prazos:** informações à contabilidade até o dia 3; folha paga até o 5º dia útil.
- **Passos:** conferir o ponto e resolver pendências → fechar o espelho → reunir as movimentações do mês → enviar à contabilidade → conferir a folha recebida → pedir correções → liberar para pagamento → pagar → enviar os holerites.
- **O que conferir na folha:** pessoas e vínculo, salário-base, dias trabalhados, faltas e atrasos, horas extras, desconto do transporte, encargos, férias e rescisões, líquido de cada um. Qualquer divergência volta à contabilidade antes do pagamento.
- **Exceções:** atraso da contabilidade é cobrado; mudança depois do dia 3 é avisada na hora e, se não couber, entra na folha seguinte.
- **No sistema:** 2 dias antes de o mês virar abre o **Fechamento da folha**, com 9 passos e prazos, e o **pacote do mês já montado** (admissões, saídas, faltas, atestados, afastamentos, férias, recessos e desconto do transporte), pronto para colar no e-mail.
- **Manual:** o espelho sai do sistema de ponto; cálculo, encargos e eSocial são da contabilidade; o pagamento é do financeiro.
- **Em aberto:** formato em que a folha volta (para conferir automaticamente contra o cadastro).

## 07 Controle de estagiários
- **Rotina:** conferir vigências, jornada e recesso; decidir com a liderança prorrogar ou encerrar; pedir a prorrogação ao agente com 30 dias de antecedência.
- **No sistema:** aviso 45, 30 e 7 dias antes do fim do termo, já com o saldo de recesso a conceder (2,5 dias por mês completo); aviso de termo acima de 2 anos; aviso do limite geral de estagiários.
- **Manual:** o pedido de prorrogação e a avaliação de desempenho.

## 08 Vale-transporte
- **Prazo:** pagar até o dia 30 para o mês seguinte.
- **Quem recebe:** CLT, estagiário e os prestadores com direito; quem não pediu não recebe.
- **Dias:** quem vai todo dia recebe os dias úteis do mês (sem feriado); quem vai N vezes por semana recebe N × semanas do mês.
- **Crédito de dias:** dia pago em que a pessoa não foi ao escritório vira crédito e é abatido do mês seguinte.
- **Desconto em folha (só CLT):** o menor entre o que foi pago no mês e 2,5% do salário.
- **No sistema:** o lote sai 5 dias antes como rascunho (dias úteis, feriados da empresa, ausências aprovadas, escala semanal); alguém lança o crédito de dias de cada pessoa, corrige os dias de quem precisa, aprova e baixa a planilha para o pagamento; o desconto entra no pacote da folha.
- **Atenção:** auxílio-transporte com dias fixos para prestador PJ aparece como ponto de atenção alto na ficha dele.

## 09 Vale-alimentação e refeição
- **Prazo:** pedido de crédito até o dia 29; o crédito cai no dia 1º.
- **Regras:** só CLT; valor diário × dias úteis do mês (sem fim de semana nem feriado); cada pessoa escolhe um **valor fixo por mês para refeição** e o resto vai para alimentação; há mínimo por dia definido em convenção; admissão proporcional; férias não contam.
- **No sistema:** lote calculado sozinho, com a divisão entre alimentação e refeição e aviso de quem está abaixo do mínimo; planilha com os dois valores por pessoa.
- **Manual:** dois pedidos na operadora (alimentação e refeição), um boleto de cada, enviados ao financeiro; acompanhar o pagamento e o crédito.

## 10 Seguro de vida
- **Gatilho:** admissão e desligamento.
- **Passos:** incluir ou excluir no portal da seguradora, conferir a confirmação, enviar o certificado individual; conferir todo mês a lista de segurados. A fatura acompanha o número de segurados e vai para o financeiro.
- **No sistema:** passo nas listas de admissão e de saída; aviso mensal de conferência; marcação "está no seguro" no cadastro.
- **Em aberto:** se vale para CLT, estagiário e PJ.

## 11 Férias, recessos e ausências
- **Regras CLT:** 12 meses para adquirir e mais 12 para conceder; até 3 períodos, um com 14 dias ou mais e os outros com 5 ou mais; não começa nos 2 dias antes do descanso semanal; aviso 30 dias antes; pagamento até 2 dias antes.
- **Estágio:** 30 dias de recesso por ano, proporcional, de preferência nas férias escolares.
- **PJ:** não há férias; o recesso é combinado entre as empresas e registrado.
- **No sistema:** o lançamento valida essas regras e recusa o que não cabe; saldo por período; avisos de férias a vencer (90, 60, 30 dias), do aviso de 30 dias e do pagamento; ausências aprovadas saem dos lotes dos vales e entram no pacote da folha.
- **Em aberto:** como a pessoa pede (hoje alguém lança); qual planilha antiga é a oficial para a carga inicial.

## 12 Desligamento CLT e estagiário
- **Ficha ainda não preenchida.** O sistema usa a lista padrão: contabilidade → exame demissional → ponto → benefícios → seguro → acessos → equipamentos → rescisão em até 10 dias → arquivo (estágio: agente de integração, recesso pendente, avaliação, ponto, benefícios, acessos, arquivo).
- **No sistema:** marcar a saída abre a lista; fechada a lista e alcançada a data, o cadastro fica inativo.

## 13 Distrato de prestador PJ
- **Ficha ainda não preenchida.** Regra conhecida: encerra a qualquer momento, sem multa nem aviso prévio; paga-se o proporcional contra nota.
- **No sistema:** iniciar o encerramento gera o distrato, pede o aceite e abre a lista de encerramento (acessos, grupos, carteira, última nota); cumprido tudo, o prestador é desligado.
- **Em aberto:** cálculo do saldo proporcional dentro do documento.

## 14 Ponto eletrônico
- **Regras:** CLT e estagiário registram ponto todo dia; **prestador PJ não registra ponto**; correção só vale com aprovação da liderança; o fechamento só acontece depois de resolvidas as pendências.
- **Rotina:** conferência semanal, fechamento no fim do mês, espelho à contabilidade até o dia 3.
- **No sistema:** aviso toda segunda; o fechamento é passo do Fechamento da folha; o perfil no ponto é passo da admissão.
- **Manual:** tudo dentro do sistema de ponto, que não tem integração.
- **Em aberto:** tolerância de atraso e o que fazer em cada tipo de divergência.

## 15 Arquivo e confidencialidade
- **Regra:** uma pasta por pessoa, acesso restrito à diretoria e ao administrativo.
- **No sistema:** contrato, aditivo, distrato e entregas dos prestadores ficam guardados com hash e não mudam depois do aceite; o cadastro de CLT e estágio guarda o link da pasta; cada passo de processo guarda quem fez, quando e o link da prova.
- **Manual:** documentos pessoais continuam fora do sistema.
- **Em aberto:** padrão de nome de pasta e de arquivo.

---

## O que falta o administrativo responder
1. Tempo gasto por processo (para medir o ganho); o sistema passa a registrar quem fez cada passo e quando.
2. Fichas 12 e 13.
3. Critérios objetivos de seleção por vaga.
4. Seguro de vida: quem entra na apólice.
5. Ponto: tolerância e tratamento de cada divergência.
6. Formato em que a contabilidade devolve a folha.
