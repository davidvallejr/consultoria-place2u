# Integração com o CRM Place2u (crm.place2u.com.br)

Análise da documentação em https://crm.place2u.com.br/api-docs (OpenAPI 3.0.3, "Place2u CRM — API Externa" 1.0.0), lida em 07/12/2026, e de como a **reunião de fechamento** (sala PlaceMeet + coach ao vivo) alimenta o CRM.

## 1. O que a API tem

O CRM é um app Lovable em cima do Supabase. Todas as chamadas vão para `https://crm.place2u.com.br`:
- Edge Functions: `/functions/v1/*`
- REST/PostgREST: `/rest/v1/*`
- Auth: `/auth/v1/*`

| Grupo | O que faz |
|---|---|
| 0. Autenticação | `POST /auth/v1/token?grant_type=password`: e-mail e senha de um usuário do CRM geram o JWT |
| 1. Leads & Integrações | `create-lead-api` (pública, aceita `dryRun` e `dedupe`), `create-lead-internal`, `convert-lead-to-deal`, `POST /rest/v1/lead_inbox` (webhook anônimo), `broadcast-screen` (CRM TV) |
| 2. Contratos | `sign-contract`, `validate-contract`, `generate-contract-v2-pdf`, `send-contract-v2-to-n8n`, `n8n-contract-v2-api` |
| 3. Webhooks & Automações | `test-webhook`, `deal-won-webhook` (só repassa um negócio **já** ganho) |
| 4. E-mails transacionais | `send-transactional-email` |
| 5. Usuários & Permissões | `list-users`, `invite-user` |
| 6. Google Calendar & Drive | `google-calendar-events`, `google-calendar-sync`, `drive-folders` |
| 7. REST — Tabelas | `contacts`, `deals`, `activities` (GET e PATCH), `organizations`, `lead_inbox`, `filter-deals` |
| 8. SDR IA | API máquina→máquina: `sdr-ai-get-lead`, `-update-lead`, `-move-stage`, `-add-note`, `-create-activity`, `-list-stages` |
| 9. Propostas comerciais | `generate-proposal-pdf`, `proposal-n8n-api`, `GET` e `DELETE /rest/v1/proposals` |
| 10. Responsáveis SDR/Closer | `rpc/set_deal_responsible`, `deal_responsibilities`, `rpc/redistribute_leads` |
| 11. Jurídico | `juridico-reunioes`: leitura das reuniões, com negócio, contato, organização e `outcome` |

### Formas de autenticação

| Header | Valor | Para quê |
|---|---|---|
| `x-api-key` | `LEAD_API_KEY` | criar lead a partir de um sistema externo (`create-lead-api`) |
| `x-api-key` | `SDR_AI_API_KEY` | grupo 8 (SDR IA). **É a que usamos.** |
| `x-api-key` | `JURIDICO_API_KEY` | grupo 11, somente leitura, exclusiva do jurídico |
| `Authorization: Bearer <JWT>` + `apikey` | JWT de um usuário logado + chave anon | tudo que é interno: REST, PATCH de atividades, propostas, usuários |
| `x-integration-secret` | `N8N_CONTRACT_V2_SECRET` | n8n ↔ Contratos V2 |
| `apikey` | chave pública (anon) | insert direto em `lead_inbox` |
| — | token público | assinar ou validar contrato |

Regras do grupo SDR IA:
- Escritas só por esses endpoints, nunca por `/rest/v1`.
- Aceitam `x-idempotency-key`.
- Limite de **120 requisições por minuto**.
- Códigos de resposta: 200, 400, 401, 404, 409, 429 e 500.
- O jurídico tem limite de 60 por minuto.

## 2. O que a agenda já envia (implementado)

Fluxo:
1. Na agenda, **Marcar → "Fechamento (closer × lead)"**. Cole o link do negócio (`…/deal/<id>`) ou do lead (`…/lead/<id>`) e, se quiser, o e-mail do lead para o convite.
2. Na sala PlaceMeet ou em `/copiloto/:id`, o **Coach de fechamento** lê a conversa:
   - Marca sozinho o roteiro: faturamento, canais, dor, decisor, investimento, data de início.
   - Sopra a resposta para a objeção que acabou de aparecer: preço, "vou pensar", sócio, já tem agência, sem tempo, desconfiança.
   - A cada ~90 s dá o termômetro, que é a chance de fechar (0–100), e o "fale agora". Usa a IA quando a chave Anthropic está configurada; sem ela, usa a heurística por palavras-chave.
3. Em **"Encerrar e registrar no CRM"**, o closer escolhe o resultado (ganho, proposta, retorno ou perdido, este com motivo obrigatório). Informa também o próximo passo, a data de retorno, o valor e, opcionalmente, a etapa do funil.
4. Isso monta a fila `crm_envios`, que só sai com `CRM_API_KEY` configurada e quando alguém manda enviar ("Enviar ao CRM agora" ou "Encerrar e enviar ao CRM").

### De-para: reunião → CRM

| Na agenda | Chamada | Campo no CRM |
|---|---|---|
| link do negócio ou do lead | todas | `deal_id` (se for negócio) ou `lead_id` (se for lead da Caixa) |
| resultado, valor, motivo, termômetro, objeções, sinais, riscos, o que faltou do roteiro, próximo passo, link da gravação (Drive) | `POST /functions/v1/sdr-ai-add-note` | `content` (texto da anotação, ver exemplo) |
| próximo passo + data de retorno (só para "proposta" e "retorno") | `POST /functions/v1/sdr-ai-create-activity` | `type: "follow_up"`, `title: "Retorno: …"`, `date_time`, `notes`. Sem `responsible`, o CRM usa o Responsável SDR do negócio. |
| etapa escolhida (só para negócio) | `POST /functions/v1/sdr-ai-move-stage` | `stage_id`. O CRM valida os campos obrigatórios da etapa e dispara as automações de mudança de etapa. |
| lista de etapas no diálogo | `POST /functions/v1/sdr-ai-list-stages` | `funnels[].stages[]`, com cache de 5 min |

- Idempotência: cada chamada leva `x-idempotency-key = p2u:<evento>:v<versão>:<nota|atividade|etapa>`. Reenviar nunca duplica.
- Encerrar de novo gera a versão seguinte e marca como `substituido` o que ainda não tinha saído.

Exemplo de anotação gerada:

```
Reunião de fechamento na sala PlaceMeet · 08/12, 17:00–18:00 · closer Thayná Araujo
Resultado: Proposta enviada · R$ 2.497
Termômetro do coach: 28/100 (perdendo)
Objeções: Preço; Vou pensar; Decide com outra pessoa
Ficou sem falar: Investimento apresentado; Data de início combinada
Próximo passo: Mandar a proposta hoje e conversar com o sócio na quarta (09/12, 10:00)
Gravação: https://drive.google.com/…
```

### Código
- Regras puras (link, roteiro, objeções, montagem dos envios): `packages/domain/src/crm.ts`, com testes em `crm.test.ts`.
- Envio, fila e etapas: `apps/api/src/modules/crm.service.ts`.
- Rotas em `apps/api/src/modules/pos-reuniao.routes.ts`:
  - `GET /api/eventos/:id/crm`
  - `GET /api/eventos/:id/crm/etapas`
  - `POST /api/eventos/:id/fechamento`
  - `POST /api/eventos/:id/crm/enviar`
- Tela: `apps/web/src/components/FechamentoCRM.tsx` e `apps/web/src/pages/CopilotoPage.tsx`.
- Banco: `apps/api/migrations/0026_fechamento_crm.sql` (tipo `fechamento`, `eventos.crm`, tabela `crm_envios`).

## 3. Lacunas: o que o CRM precisa ganhar

A API de hoje foi feita para a SDR IA e para formulários. Para o fechamento ficar completo, o time do CRM (Lovable) precisa cobrir:

1. **Marcar o negócio como ganho ou perdido.** Nenhum endpoint com chave de API muda `deals.status` (`open|won|lost`). O `deal-won-webhook` só repassa um negócio que **já** foi ganho. Hoje o closer marca "Ganho" no CRM à mão; a anotação registra o fechamento. Pedido: `sdr-ai-set-deal-status` com `{deal_id, status: won|lost, lost_reason?, value?}`.
2. **Autoria das anotações.** `sdr-ai-add-note` grava a anotação "identificada como SDR IA". Uma anotação da reunião de fechamento ia aparecer como se fosse da SDR IA. Pedido: uma chave própria (`PLACEMEET_API_KEY`) e o autor "PlaceMeet · <closer>", ou um campo `author`/`source` no corpo.
3. **Gravação, transcrição e qualificação da reunião.** Não há campo para o link da gravação ou da transcrição. `meeting_outcome_id` (qualificação) e `status: done` da atividade de reunião só mudam por `PATCH /rest/v1/activities`, que exige o **JWT de um usuário**, sem chave de API. Hoje o link vai dentro do texto da anotação.
4. **Puxar as reuniões dos closers.** A única leitura de reuniões por chave é `juridico-reunioes`, com uma chave exclusiva do jurídico. Por isso o closer ainda cola o link do negócio ao marcar. Pedido: uma leitura equivalente para a PlaceMeet (`placemeet-reunioes`, com os mesmos filtros: `date_from`, `date_to`, `updated_since`, `status`, `deal_id`). Assim a agenda cria a sala sozinha para cada reunião marcada no CRM.
5. **Valor do negócio.** O valor combinado na reunião só aparece no texto da anotação. Não há endpoint por chave para atualizar `deals.value`.

### Proposta: um endpoint só, `meeting-report`

Em vez de três chamadas e quatro lacunas, o CRM recebe o relatório inteiro da reunião, já estruturado, e faz tudo numa transação. Ele cria a anotação com o autor certo, conclui a atividade de reunião com o `outcome`, cria o follow-up, move a etapa e marca ganho ou perdido:

```http
POST /functions/v1/meeting-report
x-api-key: <PLACEMEET_API_KEY>
x-idempotency-key: p2u:<evento_id>:v<versao>
```
```json
{
  "deal_id": "uuid", "lead_id": null, "activity_id": "uuid da reunião no CRM (opcional)",
  "closer_email": "closer@place2u.com.br",
  "inicio": "2026-12-08T20:00:00Z", "fim": "2026-12-08T21:00:00Z",
  "resultado": "ganho | proposta | retorno | perdido", "motivo": null, "valor": 2497,
  "proximo_passo": "Mandar a proposta hoje", "retorno_em": "2026-12-09T13:00:00Z",
  "stage_id": "uuid (opcional)", "outcome_id": "uuid (opcional)",
  "coach": { "nota": 72, "leitura": "vendendo", "objecoes": ["Preço"], "sinais": [], "riscos": [], "faltou": ["Data de início combinada"] },
  "gravacao_url": "https://drive.google.com/…", "transcricao_url": "https://…",
  "origem": "placemeet"
}
```

Do nosso lado, a fila já guarda tudo isso: `eventos.crm.fechamento` mais a última leitura do coach. Quando o endpoint existir, trocar as três chamadas por esta é uma mudança só em `montarEnviosCRM`.

## 4. Configuração no servidor

No `.env`:

```
CRM_URL=https://crm.place2u.com.br
CRM_API_KEY=<o valor do secret SDR_AI_API_KEY do CRM; depois, a PLACEMEET_API_KEY>
```

Reiniciar a API. Sem `CRM_API_KEY`:
- tudo fica "na fila";
- o botão de envio explica o que falta;
- `POST /crm/enviar` devolve 503;
- nada sai.

Cuidados:
- Testar com um negócio de teste no CRM antes de usar em lead real.
- A chave nunca vai para o front nem para log.
