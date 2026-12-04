# Agenda Place2u

Multicalendário dos especialistas (reuniões de cliente, gravações, encontros, assessoria, agenda pessoal do Google como "Ocupado"),
link público para o cliente marcar reuniões, gravação → transcrição → plano de ação por IA → tarefas. Especificação: `PROMPT-UNICO.md`.

## Rodar local

```bash
cp .env.example .env        # já aponta para o Postgres embutido
npm install
npm run db:local            # Postgres embutido em ./data/pg (deixe rodando; na VPS use um Postgres real)
npm run seed:demo           # 3 especialistas, 4 clientes, 5 contratos, 30 eventos — imprime os logins
npm run dev:api             # http://127.0.0.1:3110 (migrations rodam sozinhas)
npm run dev:web             # http://localhost:5183
```

`npm test` · `npm run typecheck` · `npm run build` (API em `apps/api/dist`, site em `apps/web/dist`, sirva com `WEB_DIST`).

## Google

Sem `GOOGLE_SA_JSON` o sistema roda em modo local (free/busy vazio, evento só no banco, sem Meet). Para ligar: Service Account com
delegação em todo o domínio (escopos calendar, calendar.events, meetings.space.readonly, drive.readonly), `GOOGLE_AGENDA_HUB` = agenda
onde as reuniões nascem (precisa existir e aceitar a conta impersonada). Plano por IA: `ANTHROPIC_API_KEY` (modelo em `ANTHROPIC_MODEL`).

## Avisos (WhatsApp + Discord)

Job `avisos` (5 min): lembrete 24 h e 1 h antes de cada compromisso, gravação pendente há 24 h, tarefas atrasadas (9h), contrato sem
reunião no mês (dia 20+), job com erro. Na hora: reunião marcada/remarcada/cancelada (cliente, painel ou Marketing). Discord =
`DISCORD_WEBHOOK_URL` do canal; WhatsApp = API oficial da Meta (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`; `WHATSAPP_MODELO` = modelo
aprovado para mensagens fora da janela de 24 h). Telefone do especialista fica na ficha dele; do cliente, no cadastro.
