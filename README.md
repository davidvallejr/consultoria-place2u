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
`DISCORD_WEBHOOK_URL` do canal; WhatsApp = número da Place2u pareado por QR em `/whatsapp` (Baileys, como no Litoral; credenciais em
`data/whatsapp`, religa sozinho no boot). Telefone do especialista fica na ficha dele; do cliente, no cadastro.

## PlaceMeet (sala de vídeo própria)

Toda reunião nasce com `/sala/<codigo>` (vai no convite do Google, nos lembretes e no link do cliente). Na sala, a equipe tem o copiloto
ao vivo e o botão Gravar (áudio de todos → gravação do evento → transcrição → plano).
- **Padrão (já funciona, zero infra):** WebRTC ponto a ponto, sinalização pelo WebSocket da própria API. Bom até ~4 pessoas. Para redes
  corporativas fechadas, ligue um TURN (coturn no VPS) em `TURN_URL`, `TURN_USER`, `TURN_PASS`.
- **Escala / gravação de vídeo composto:** LiveKit (cloud.livekit.io ou no VPS): preencha `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`
  e a sala passa a usar o servidor de mídia (Egress + S3 para gravar vídeo).
