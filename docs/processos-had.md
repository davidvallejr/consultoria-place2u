# Problemas viram processos: leitura do HAD (out–dez/2026)

Fonte: HAD, somente leitura.
- **Tickets:** 259 (248 resolvidos).
- **Risco de churn:** 76 motivos registrados.
- **WhatsApp:** 319 conversas e 10.777 mensagens, das quais 822 são mensagens longas de clientes.

Nenhum nome, telefone ou acesso de cliente foi copiado para este documento.

Regra do documento: cada problema que se repete vira **um processo** com:
- **Gatilho:** o sinal que dispara o processo.
- **Dono:** um perfil, nunca "a equipe".
- **SLA.**
- **Checklist.**
- **O que a IA faz:** classifica, abre, lembra, rascunha, escala.

Ninguém decide de novo o que já tem processo.

---

## 1. O retrato em números

| Sinal | Hoje | O que significa |
|---|---|---|
| 1ª resposta no WhatsApp, mediana | 6 min | A equipe responde rápido quando vê |
| 1ª resposta no WhatsApp, 90% dos casos | 23 h | A cauda é o problema: 216 mensagens esperaram mais de 24 h |
| Mensagens de cliente sem resposta nenhuma | 121 de 2.408 (5%) | Somem no meio dos grupos |
| Conversas aguardando resposta agora | 36 | Nenhuma tem dono com prazo |
| Conversas sem cliente vinculado | 78 de 319 | O HAD não sabe de quem é a conversa, então não mede saúde |
| Áudios enviados pelo cliente | 743 | Ninguém busca, resume ou mede áudio |
| Mensagens fora do horário (antes de 9h ou depois de 18h) | 11% | Precisam de resposta automática de recebimento |
| Ticket resolvido, mediana | 53 h | — |
| Ticket resolvido, 90% dos casos | 13 dias | 63 tickets passaram de 7 dias |
| Ticket **urgente**, mediana | 47 h | Urgente anda no mesmo passo do normal: a prioridade não muda nada |
| Tickets com 1ª resposta registrada | 23 de 248 | Sem esse dado não existe SLA mensurável |
| Clientes com 3 ou mais tickets | 34 de 82 | Problema recorrente por conta, não caso isolado |

**Leitura:** o problema não é falta de gente respondendo. Falta **dono, prazo e registro**. Tudo entra pelo WhatsApp, ninguém classifica, e o que não é respondido em 1 hora pode levar dias.

---

## 2. Catálogo de problemas

### Lado Place2u (o que está na nossa mão)

| # | Padrão | Como aparece nas mensagens e tickets | Peso |
|---|---|---|---|
| P1 | **Implantação lenta** | "Fechei dia 21 e até agora não tive tarefa." "O consultor ainda não tinha o acesso." "Quando vamos começar de verdade?" "Aguardo o convite do grupo." | Muito alto: é onde nasce a desconfiança |
| P2 | **Prometido diferente do entregue** | Reuniões semanais que não aconteceram, aulas faltando, pesquisa ou plano pendente de contrato anterior, "achei que o diagnóstico era um documento" | Muito alto: motivo nº 1 de cancelamento com raiva |
| P3 | **Erro de execução no anúncio** | Cadastro errado com prejuízo, variação errada (30 × 60 cápsulas), foto de IA com erro, imagem perdendo nitidez, preço pedido e não alterado, conta suspensa depois de refazer catálogo | Alto: gera prejuízo e ticket repetido |
| P4 | **Resposta sem prazo e sem escalonamento** | "Não posso esperar 2 dias." "Urgência desde quinta." "Liguei e não atendeu." "Ninguém entrou em contato como você falou." "A supervisora vai se manifestar?" | Alto |
| P5 | **Trabalho invisível** | "Senti falta de ver o que foi feito." "É só ler métricas." "Parece genérico, de YouTube." "Superficial." | Alto: o cliente não vê valor, mesmo quando há entrega |
| P6 | **Cobrança e financeiro Place2u** | Boleto enviado vencendo no mesmo dia, cobrança depois do encerramento, parcelamento com ou sem juros divergente, NF do pagamento não encontrada, link de cartão falhando, canal cancelado ainda cobrado | Médio: irrita quem já está em dúvida |
| P7 | **Venda desalinhada com a entrega** | "Pagou consultoria mais assessoria e falam que é só assessoria." "Garantiram vendas." Prazo de contrato e início da contagem em dúvida. Dados errados no contrato. Pedido para nomear o consultor | Alto: a promessa do comercial vira dívida do CS |
| P8 | **Muitas vozes, nenhum dono** | "Nem sei quem é minha consultora, são tantas que falam comigo." O cliente pede para tratar no privado, não no grupo | Médio |
| P9 | **Senha em texto no grupo** | Clientes mandam login e senha de marketplace e ERP no WhatsApp | Risco de segurança e LGPD |

### Lado cliente e plataforma (fora da nossa mão, mas previsível)

| # | Padrão | Como aparece | Peso |
|---|---|---|---|
| C1 | **Expectativa de resultado e ROI** | "Não vejo resultado no 3º mês." "As vendas caíram depois que entramos." "Gastei 9 mil." "O 11.11 não pagou nem o ADS." | Muito alto: o motivo de churn mais comum |
| C2 | **Caixa e momento do cliente** | Sem caixa, dólar alto, financiamento que não saiu, férias em dezembro, "engolida pelas demandas", "volto em janeiro ou março" | Alto: é sazonal e previsível |
| C3 | **Cliente ausente ou sem decisor** | Viagem, saúde, "não consegui ver", "a chefe nem responde", "meu marido cuida do financeiro" | Médio: trava as entregas e depois vira culpa nossa |
| C4 | **Documentos e pré-requisitos da conta** | CNPJ em análise, certificado A1, inscrição estadual, reconhecimento facial, PDF × JPG, troca de CNPJ, SMS da subconta | Alto: trava a implantação por semanas |
| C5 | **Crise de plataforma** | Suspensão, anúncio bloqueado, Full parado, coleta, NF pelo ML, Bling e ERP, regime tributário | Alto: precisa de roteiro técnico, não de conversa |
| C6 | **Produto e mix fracos** | Pouco estoque, mix que bate de frente com grandes vendedores, ticket baixo, fotos que o cliente ainda vai fazer | Médio: deve aparecer antes da venda |
| C7 | **Internalização e concorrência** | "Minha filha vai continuar." "A equipe do outro CNPJ assume." "Conseguimos assessoria gratuita do ML." | Médio: é sinal de renovação perdida |
| C8 | **Ruído no canal** | Grupo arquivado, mensagens automáticas do cliente, links e spam, áudio longo | Baixo, mas polui a fila |

---

## 3. Os processos

Os perfis usados são os do sistema:
- consultor (especialista)
- analista
- head
- financeiro
- administrativo
- diretoria (admin)

### PR-01 · Implantação D0–D7 (resolve P1, C4, P8)

**Gatilho:** contrato assinado no sistema.

**Dono:** consultor da carteira. O head acompanha.

**SLA:** grupo criado em 24 h; acessos e pré-requisitos conferidos até D3; primeira tarefa entregue até D7.

**Checklist** (vira etapas da jornada do cliente):
1. **D0:**
   - Grupo criado com nome padrão.
   - Mensagem de boas-vindas dizendo quem é o **único dono** da conta e quem é o reserva.
2. **D0:** formulário de pré-requisitos:
   - CNPJ
   - Inscrição estadual
   - Certificado A1
   - Regime tributário
   - Acessos e subconta
   - Decisor e quem paga
3. **D1–D3:**
   - Acessos testados pelo consultor.
   - Pendências do cliente listadas no grupo com prazo.
4. **D3:** reunião de kickoff com meta escrita (ver PR-07).
5. **D7:**
   - Primeira entrega visível (diagnóstico **em documento**).
   - Plano dos próximos 30 dias.

**IA:**
- Lê o formulário e aponta o que falta.
- Cobra o cliente em D2 e D4.
- Avisa o head se o D7 vencer sem entrega.

### PR-02 · Contrato vira checklist de entregáveis (resolve P2, P7)

**Gatilho:** contrato criado.

**Dono:** administrativo cadastra; o consultor executa.

**Regra:** tudo o que foi vendido vira uma linha com quantidade e prazo. Exemplos: "4 reuniões no mês", "1 pesquisa de mercado", "10 cadastros", "plano de ação mensal".
- O cliente vê o contador "feito / combinado" no portal.
- Entregável de contrato anterior não concluído **bloqueia** a renovação até ser entregue ou trocado por escrito.

**Passagem do comercial para o CS:** a ficha de venda tem campos obrigatórios:
- O que foi prometido.
- Prazo.
- Data de início da contagem.
- Forma de pagamento.

Promessa de "garantia de vendas" é proibida e a IA alerta.

**IA:**
- Lê a proposta assinada e cria o checklist.
- Compara com o que foi feito.
- Avisa 7 dias antes do fim do mês se a meta de entregas não fecha.

### PR-03 · Qualidade antes de publicar (resolve P3)

**Gatilho:** qualquer cadastro, alteração de preço ou imagem antes de ir para a conta.

**Dono:** o analista executa e **outra pessoa** valida (dupla checagem).

**Checklist de publicação:**
- SKU e variação iguais à planilha do cliente.
- Dado fiscal.
- Categoria.
- Preço e promoção conferidos com a margem informada pelo cliente.
- Imagem aprovada pelo cliente quando for gerada por IA.
- Teste de nitidez no app.

**SLA de cadastro:**
- Até 10 anúncios: 3 dias úteis.
- Lote grande: prazo combinado e escrito no grupo.

**IA:**
- Compara o anúncio publicado com a planilha (SKU, variação, quantidade).
- Detecta divergência e abre ticket antes de o cliente ver.

### PR-04 · Toda mensagem tem dono e prazo (resolve P4, P8, C8)

**Gatilho:** mensagem do cliente no WhatsApp.

**Dono:** o dono da conta. Se ele estiver fora, o reserva.

**SLA por tipo** (a IA classifica):

| Tipo | 1ª resposta | Solução ou plano |
|---|---|---|
| Urgente (conta suspensa, venda parada, prejuízo) | 30 min úteis | 4 h úteis |
| Pedido de tarefa | 4 h úteis | Prazo dito na resposta |
| Dúvida | 4 h úteis | No mesmo dia |
| Financeiro | Vai para o financeiro em 4 h úteis | 1 dia útil |
| Social / ok / obrigado | Não abre fila | — |

**Escalonamento:**
- Venceu a 1ª resposta: alerta no sino do consultor.
- Venceu 2× o prazo: alerta para o head.
- Urgente sem resposta em 1 h: alerta para a diretoria.

**Fora do horário:** resposta automática de recebimento com o horário de retorno.

**IA:**
- Transcreve áudio e resume.
- Classifica tipo e urgência.
- Ignora mensagem automática e spam.
- Abre o ticket quando é pedido.
- Rascunha a resposta para o consultor aprovar.
- Registra a 1ª resposta. Hoje só 23 de 248 tickets têm esse dado.

### PR-05 · Prova de trabalho semanal (resolve P5, C1)

**Gatilho:** toda sexta-feira.

**Dono:** consultor. A IA monta, o consultor revisa em 5 minutos.

**Formato fixo:**
1. O que fizemos na semana, com link e print de cada entrega.
2. O que mudou nos números.
3. O que vem na próxima semana.
4. O que precisamos de você.

Vai para o grupo e fica salvo no portal do cliente.

**IA:** junta tarefas concluídas, tickets e métricas do período e escreve o rascunho.

### PR-06 · Gestão de crise de plataforma (resolve C5)

**Gatilho:** a IA detecta na mensagem ou no ticket: suspensão, bloqueio, Full, coleta, NF, integração.

**Dono:** consultor com o analista técnico. O método C.A.L.M.A. vale para conta curva A.

**Roteiros prontos (runbooks):**
- Anúncio inativado por marca ou originalidade.
- Suspensão e pontos de penalidade.
- Modo férias.
- Certificado A1 e NF.
- Full parado.
- Troca de CNPJ.
- Acesso de usuário secundário perdido.

Cada roteiro diz o passo, o prazo do marketplace e o texto para o cliente.

**IA:** escolhe o roteiro, manda o primeiro texto ao cliente ("recebemos, o passo agora é…") e abre o ticket com prioridade urgente.

### PR-07 · Meta acordada e alinhamento de expectativa (resolve C1, C6, P7)

**Gatilho:** kickoff (D3) e cada fechamento de mês.

**Dono:** consultor. O head revisa contas em risco.

**Regras:**
- No D3 o cliente assina uma meta realista, com base no mix, no estoque e no caixa de ADS dele.
- Se o mix for fraco (C6), isso é dito **antes**, por escrito.
- No fim de cada mês: comparar a meta com o realizado e decidir o ajuste em conjunto.

**IA:**
- Monitora o sentimento das mensagens: "não vejo resultado", "decepcionada", "gastei", "contato do dono".
- Ao detectar esses sinais, baixa o health score e abre o playbook de risco no mesmo dia, sem esperar a renovação.

### PR-08 · Cobrança e financeiro sem atrito (resolve P6, C2)

**Gatilho:** calendário de cobrança.

**Dono:** financeiro.

**Regras:**
- Boleto enviado com **10 dias** de antecedência.
- NF emitida e enviada junto.
- Encerramento registrado **para a cobrança no mesmo dia**, inclusive de canal cancelado.
- Condição de parcelamento copiada da proposta, nunca digitada à mão.

**C2, caixa do cliente:**
- Antes de cancelar, ofertar **pausa ou downgrade** com data de retorno.
- Dezembro e férias entram como pausa programada, não como churn.

**IA:**
- Responde "quando vence", "manda a NF" e "qual valor" com os dados do sistema.
- Detecta "sem caixa" ou "vou pausar" e abre o playbook de pausa.

### PR-09 · Cliente ausente e decisor (resolve C3)

**Gatilho:** 3 dias úteis sem resposta a uma pendência do cliente.

**Dono:** consultor.

**Regras:**
- O mapa de decisores (quem decide, quem paga, quem executa) é preenchido no D0.
- Pendência do cliente aparece no relatório semanal como "aguardando você desde…". Isso protege a Place2u quando o atraso é do cliente.
- Com 7 dias sem resposta, contato com o decisor.

**IA:** follow-up em D3 e D5 e marcação de "aguardando cliente" no ticket, o que pausa o SLA da Place2u.

### PR-10 · Acessos em cofre, nunca no grupo (resolve P9)

**Gatilho:** a IA detecta login ou senha numa mensagem.

**Dono:** consultor.

**Regras:**
- Responder pedindo para trocar a senha e cadastrar no cofre (aba Acesso do cliente).
- Apagar a mensagem do grupo quando possível.
- Senha nunca vai para ticket, relatório ou print.

**IA:** detecta o padrão e avisa o consultor em privado. Nunca repete a senha.

### PR-11 · Renovação e saída (resolve C7)

**Gatilho:**
- D-30 do fim do contrato.
- Sinal de internalização ou concorrência.

**Dono:** consultor com o head. A diretoria entra em conta grande.

**Regras:**
- Na D-30: relatório de ciclo (PR-05 acumulado) mais proposta.
- Saída com offboarding educado: entregar o que é do cliente e agendar reativação (os playbooks de 35 dias e de e-mail já existem no HAD).

**IA:** sinaliza "vamos internalizar", "não vamos renovar" e "assessoria gratuita do ML" na hora em que a mensagem chega.

---

## 4. A camada de IA (uma só, para todos os processos)

Toda mensagem de entrada (texto ou áudio transcrito) passa por **um classificador** que devolve:

```
tipo:        urgente | pedido | duvida | financeiro | social | automatica
tema:        implantacao | cadastro | preco_promo | imagem | plataforma_crise | nf_fiscal | logistica_full | integracao | resultado_roi | caixa_pausa | contrato | renovacao_saida | acesso
sentimento:  positivo | neutro | frustrado | irritado
sinais:      [risco_churn, pede_dono, contem_senha, internalizar, promessa_feita, aguardando_cliente]
resumo:      1 frase
```

As ações saem desses campos:

| Saída | Ação |
|---|---|
| tipo urgente, pedido ou financeiro | Abre ticket com dono e SLA (PR-04) |
| tema plataforma_crise | Escolhe o roteiro (PR-06) |
| sentimento frustrado ou irritado, ou sinal risco_churn | Baixa o health score e abre o playbook de risco (PR-07) |
| sinal contem_senha | Alerta privado (PR-10) |
| sinal promessa_feita ("amanhã te mando") | Vira tarefa do consultor com prazo |
| tipo social ou automatica | Não entra na fila |

**Regra de segurança:** a IA **rascunha**, o humano envia. Isso vale para todas as respostas a cliente. A única exceção é o recebimento automático fora do horário. Nada é enviado sozinho para cliente sem que o fluxo esteja ligado explicitamente em Automações.

---

## 5. O que vira sistema (ordem sugerida)

| Ordem | Entrega | Onde | Por quê primeiro |
|---|---|---|---|
| 1 | **Classificador e fila com SLA** (PR-04): tipo, dono, prazo, sino e escalonamento; registro da 1ª resposta | Mensagens / WhatsApp do sistema e tickets | Ataca a cauda de 23 h, os 121 sem resposta e o urgente de 47 h. Os outros processos dependem dele |
| 2 | **Checklist de entregáveis do contrato** (PR-02) com contador no portal | Contratos e portal do cliente | Motivo nº 1 de churn com raiva |
| 3 | **Relatório semanal automático** (PR-05) | Plano de ação e portal | Torna o trabalho visível; usa dados que já existem |
| 4 | **Implantação D0–D7** (PR-01) como etapas da jornada, mais o formulário de pré-requisitos | Jornada do cliente | Desconfiança nasce nas duas primeiras semanas |
| 5 | Roteiros de crise (PR-06) e detector de senha (PR-10) | Biblioteca de playbooks e classificador | Conteúdo, quase sem código |
| 6 | Régua financeira (PR-08) e pausa/downgrade | Cobranças | Já existe parcialmente no PlacePay |

**Higiene de dados para fazer já, sem código:**
- Vincular as 78 conversas sem cliente.
- Preencher `first_response_at` nos tickets novos.
- Usar a prioridade "urgente" só para o que é urgente.

Sem isso nenhum SLA pode ser medido.
