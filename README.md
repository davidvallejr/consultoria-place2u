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

`npm test` · `npm run test:rotas` (API de verdade com banco descartável: permissão, agenda, Google fora do ar, gravação) · `npm run typecheck` · `npm run build` (API em `apps/api/dist`, site em `apps/web/dist`, sirva com `WEB_DIST`).

## Google

Sem `GOOGLE_SA_JSON` o sistema roda em modo local (free/busy vazio, evento só no banco, sem Meet). Para ligar: Service Account com
delegação em todo o domínio (escopos calendar, calendar.events, meetings.space.readonly, drive.readonly, drive), `GOOGLE_AGENDA_HUB` = agenda
onde as reuniões nascem (precisa existir e aceitar a conta impersonada). Plano por IA: `ANTHROPIC_API_KEY` (modelo em `ANTHROPIC_MODEL`).

**Gravações no Drive do cliente.** Com `GOOGLE_DRIVE_RAIZ` (ID da pasta "Clientes" num Drive compartilhado), toda gravação — áudio da
sala PlaceMeet, upload manual ou a gravação do Meet — vai para a subpasta `"<empresa> · <id curto>"` do cliente (criada na primeira
vez, guardada em `clientes.drive_folder_id`) e o link aparece na ficha e em `/c/:token`. Para ligar: Admin Google → Segurança →
Controles de API → Delegação em todo o domínio → adicionar `https://www.googleapis.com/auth/drive` ao client ID da Service Account;
e a conta `GOOGLE_AGENDA_HUB` precisa ser membro (Gerente de conteúdo) do Drive compartilhado. Sem a variável: só local, como antes.

## Avisos (WhatsApp + Discord)

Job `avisos` (5 min): lembrete 24 h e 1 h antes de cada compromisso, gravação pendente há 24 h, tarefas atrasadas (9h), contrato sem
reunião no mês (dia 20+), job com erro. Na hora: reunião marcada/remarcada/cancelada (cliente, painel ou Marketing). Discord =
`DISCORD_WEBHOOK_URL` do canal; WhatsApp = número da Place2u pareado por QR em `/whatsapp` (Baileys, como no Litoral; credenciais em
`data/whatsapp`, religa sozinho no boot). Telefone do especialista fica na ficha dele; do cliente, no cadastro.

## Conversa da equipe

Menu **Equipe** (`/canais`) e aba Equipe na ficha do cliente: uma conversa interna por cliente, pedidos com dono e prazo, decisões
fixadas. O cliente não vê. Regras, rotas e passagem do Discord: `docs/comunicacao-interna.md`.

## Papéis e permissões (um painel só, cada um edita o que é seu)

| Papel (`usuarios.papel`) | Quem é | Vê | Edita na agenda |
|---|---|---|---|
| `admin` | Diretor executivo | tudo, inclusive configurações | a agenda de todos |
| `head` | Head operacional | tudo (clientes, pessoas, rituais) | a agenda de todos |
| `especialista` | Consultor / analista | a própria linha com detalhes; as outras como "Ocupado" | só a própria (e escalações que pediu) |
| `marketing` | Analista de marketing | livre/ocupado de todos + gravações e reuniões internas | gravações e reuniões internas em qualquer agenda, de 30 min a 8 h |
| `cliente` | Cliente | só o próprio contrato (`/meu`) | marca/remarca as reuniões dele |

O papel é definido em Gestão → Pessoas → ficha → "Papel no painel". `cargo` (Administrador, Supervisor, Consultor…) é o cargo
na empresa, importado do CRM; não muda permissão.

### Todas as agendas no mesmo painel
- Contas do Workspace (`@place2u.com.br`): a Service Account com delegação lê a agenda de cada pessoa (free/busy + sync).
- Contas fora do Workspace (gmail.com): a pessoa abre a própria ficha → **Conectar minha agenda Google** (OAuth, uma vez).
  Precisa de um app OAuth no GCP: `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, redirect `PUBLIC_URL/api/public/google/callback`,
  escopos calendar.readonly + calendar.freebusy + userinfo.email. Os compromissos pessoais viram "Ocupado" na linha dela e o painel
  recusa marcar em cima (conflito), o que vale para gravações de conteúdo, reuniões de cliente, 1:1 e reuniões de direção.

#### Criar o app OAuth no Google Cloud (uma vez, ~10 min)
1. [console.cloud.google.com](https://console.cloud.google.com) → seletor de projeto → **Novo projeto** "Place2u Agenda" (ou use o projeto da Service Account).
2. **APIs e serviços → Biblioteca** → "Google Calendar API" → **Ativar**.
3. **Google Auth Platform → Branding** (tela de consentimento): nome do app "Place2u", e-mail de suporte e e-mail do desenvolvedor.
   Não suba logo agora (logo exige verificação da marca). Domínio autorizado: o da produção quando houver.
4. **Público**: tipo **Externo** (a equipe usa gmail.com). Enquanto testa, adicione os e-mails da equipe em **Usuários de teste**.
5. **Acesso a dados → Adicionar escopos**: `.../auth/calendar.readonly`, `.../auth/calendar.freebusy`, `.../auth/userinfo.email`,
   `openid` e `.../auth/userinfo.profile` (os dois últimos são do **Entrar com Google**).
6. **Clientes → Criar cliente** → tipo **Aplicativo da Web** → nome "Place2u painel" → **URIs de redirecionamento autorizados**:
   `http://localhost:5183/api/public/google/callback` (local) e `https://<domínio da produção>/api/public/google/callback`.
7. Copie o **ID do cliente** e a **Chave secreta** para o `.env` (`GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`) e reinicie a API.
8. Teste: entre com uma pessoa da equipe → menu da conta → **Minha agenda e Google** → **Conectar minha agenda Google** → permitir.
   Como o app não é verificado, o Google mostra "O Google não verificou este app": **Avançado → Acessar Place2u**. Volta com "conectada".
9. Quando todos tiverem testado: **Público → Publicar app** (em produção). Em modo de teste o Google **derruba a conexão a cada 7 dias**;
   publicado e sem verificação, vale para até 100 pessoas com o aviso acima — suficiente para a equipe.

#### Entrar com Google
O mesmo app OAuth liga também o botão **Entrar com Google** na tela de login: sem variável nova e sem outro redirect (usa o mesmo
`PUBLIC_URL/api/public/google/callback`). Só entra quem já tem usuário ativo: o e-mail do Google, verificado pelo Google, precisa ser o
login da pessoa ou o e-mail Google da ficha dela. Ninguém se cadastra pelo Google, e dois usuários com o mesmo e-mail = ninguém entra.
O callback chega no endereço global e deixa um tíquete de 2 minutos que só o navegador que começou o login (cookie `p2u_glogin`) troca
por sessão, já no endereço da consultoria (white label). Sem `GOOGLE_OAUTH_CLIENT_ID/SECRET` o botão não aparece. Fluxo em
`apps/api/src/modules/google-login.service.ts`.

## PlaceMeet (sala de vídeo própria)

Toda reunião nasce com `/sala/<codigo>` (vai no convite do Google, nos lembretes e no link do cliente). Na sala, a equipe tem o copiloto
ao vivo e o botão Gravar (áudio de todos → gravação do evento → transcrição → plano).
- **Padrão (já funciona, zero infra):** WebRTC ponto a ponto, sinalização pelo WebSocket da própria API. Bom até ~4 pessoas. Para redes
  corporativas fechadas, ligue um TURN (coturn no VPS) em `TURN_URL`, `TURN_USER`, `TURN_PASS`.
- **Escala / gravação de vídeo composto:** LiveKit (cloud.livekit.io ou no VPS): preencha `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`
  e a sala passa a usar o servidor de mídia (Egress + S3 para gravar vídeo).


## Guia da reunião, temas e RAD (da agenda do Matheus)
- **Guia** (`/api/eventos/:id/guia`): onde paramos, anotações, o que ficou da última reunião, lição de casa a cobrar, temas sugeridos pelo nível do cliente (catálogo em `packages/domain/src/temas.ts`), último diagnóstico. Aparece no painel do evento e no copiloto ao vivo (marca os temas já falados).
- **Plano** após a transcrição: resumo breve, lição de casa (cliente), próximos passos (consultor / cliente / equipe Place2u / sistema), onde paramos, pontos positivos e de atenção, temas abordados e para a próxima. Sem `ANTHROPIC_API_KEY` a síntese é por palavras-chave.
- **RAD**: ao aprovar um plano, `POST` JSON em `RAD_WEBHOOK_URL` (vazio = desligado) para alimentar o Health Score.
- **Leitura de expressão** na sala PlaceMeet (equipe): MediaPipe no navegador sobre o vídeo do cliente; heurística de rosto, nada é enviado.
