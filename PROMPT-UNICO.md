# PROMPT ÚNICO — Agenda Place2u (MVP: agenda dos Especialistas)

> Cole este arquivo inteiro como primeira mensagem de uma sessão nova do Claude Code, dentro de uma pasta vazia (`~/place2u-agenda`).
> Referência de arquitetura: `davidvallejr/litoral-reservas`, branch `v2` (monorepo Hono + Postgres + React). Este prompt já traz o que precisa ser copiado de lá; o repositório só precisa ser clonado para copiar os arquivos listados na seção 9.

---

## 0. Em uma frase

Um **multicalendário infinito** (igual ao `CalendarPage.tsx` do Litoral Reservas: imóveis nas linhas → aqui **especialistas nas linhas**, dias nas colunas, rolagem infinita, rótulo do mês sticky) que mostra onde cada especialista está — reunião de cliente, gravação de conteúdo, encontro da consultoria, assessoria, compromisso pessoal (vindo do Google Calendar dele) — e que **gera horários livres automaticamente** para o cliente marcar a reunião, o Marketing marcar a gravação e o gestor enxergar a dinâmica. Cada reunião nasce com link do Google Meet; depois dela o sistema pega a gravação/transcrição e gera um **plano de ação** com entregáveis.

## 1. Quem usa e o que vê

| Papel | Vê | Faz |
|---|---|---|
| **Gestor** (admin) | Multicalendário de todos, visão mensal, painel de dinâmica (horas por tipo, entregáveis atrasados) | Cria especialistas, define janelas de disponibilidade, cria contratos, remarca/cancela qualquer evento |
| **Especialista** (consultor) | Só a sua linha + a visão mensal dela | Edita suas janelas de disponibilidade, abre a reunião, sobe gravação, aprova o plano gerado |
| **Marketing** | Multicalendário em modo "gravação" (só vê livre/ocupado + gravações) | Marca gravações de conteúdo nos horários livres do tipo `gravacao` |
| **Cliente** (link público, sem senha, token na URL) | Página de agendamento do seu contrato: quantas reuniões ainda tem, horários livres do seu especialista | Marca, remarca (até 24 h antes), vê o plano de ação depois da reunião |

## 2. Regra de ouro do MVP (o que NÃO entra)

- **Não** construir calendário próprio de compromissos pessoais: o pessoal do especialista fica no Google Calendar dele e entra no sistema **só como ocupado** (free/busy). Nada de duplicar eventos.
- **Não** fazer Zoom/Jitsi/Whereby: link de reunião = Google Meet criado pelo próprio evento do Google Calendar (`conferenceData.createRequest`).
- **Não** fazer gravador próprio: gravação é a do Google Meet (vai pro Drive) ou upload manual de arquivo de áudio/vídeo. Transcrição via Google Meet API (`conferenceRecords.transcripts`) quando a edição do Workspace permitir; senão Whisper local (mesmo `lib/transcricao.ts` do Litoral).
- **Não** fazer multiempresa, cobrança, CRM, WhatsApp. Uma empresa (Place2u), login simples por e-mail+senha (copiar `lib/auth.ts` do Litoral) e link público por token para o cliente.
- **Não** fazer app mobile: o multicalendário já é responsivo (celular = arrastar com o dedo).

## 3. Stack (igual ao Litoral v2 — copiar, não reinventar)

- **Monorepo npm workspaces**: `apps/api` (Hono 4 + `postgres` 3 + zod, `tsx watch` em dev, esbuild em prod), `apps/web` (React 18 + Vite 5 + Tailwind 3 + TanStack Query 5 + Radix Dialog/Popover/DropdownMenu + lucide-react + sonner + react-router 6), `packages/domain` (regras puras, sem I/O, testadas com vitest).
- **Postgres** com migrations numeradas em `apps/api/migrations/0001_….sql` (runner = `migrate.ts` do Litoral). Datas `date` sempre como string `YYYY-MM-DD`; horários como `timestamptz`. Fuso fixo `America/Sao_Paulo` (`todaySP()` do domínio).
- **Agendador interno** com advisory lock (`jobs/scheduler.ts` do Litoral) — nada de cron externo.
- **IA**: `@anthropic-ai/sdk` (já usado no Litoral em `agentes-ia.service.ts`) para gerar o plano de ação a partir da transcrição.
- **Google**: `googleapis` com **Service Account + delegação em todo o domínio** (Workspace Admin → Segurança → Controles de API → Delegação). Escopos: `calendar`, `calendar.events`, `meetings.space.readonly`, `drive.readonly`. A API impersona `especialistas@place2u.com.br` para escrever e cada `especialista.email` para ler free/busy. Env: `GOOGLE_SA_JSON` (caminho do JSON), `GOOGLE_AGENDA_HUB=especialistas@place2u.com.br`.

## 4. Modelo de dados (migration 0001)

```sql
-- quem
usuarios (id, email unique, nome, senha_hash, papel enum('admin','especialista','marketing'), ativo, criado_em)
especialistas (id, usuario_id fk, nome, email_google, cor hex, foto_url, ativo, ordem int,
               janelas jsonb)   -- { seg:[{ini:"09:00",fim:"12:00",tipos:["reuniao_cliente"]},{ini:"14:00",fim:"18:00",tipos:["reuniao_cliente","gravacao"]}], ter:..., }
clientes (id, nome, empresa, email, telefone, token_publico unique, criado_em)
contratos (id, cliente_id fk, especialista_id fk, tipo enum('consultoria','assessoria'),
           inicio date, fim date, reunioes_por_mes int, duracao_min int default 60,
           entregaveis_padrao jsonb,   -- ["Diagnóstico","Plano 90 dias",...] (vira tarefas quando o contrato nasce)
           status enum('ativo','pausado','encerrado'))

-- o quê (um único tipo de linha para tudo que ocupa tempo no multicalendário)
eventos (id, especialista_id fk, tipo enum('reuniao_cliente','gravacao','encontro_consultoria','assessoria','interno','pessoal'),
         titulo, inicio timestamptz, fim timestamptz,
         contrato_id fk null, cliente_id fk null,
         google_event_id text null, google_calendar text null,   -- onde está no Google (hub ou agenda pessoal)
         meet_link text null,
         origem enum('painel','cliente','marketing','google_sync'),
         status enum('marcado','realizado','cancelado','faltou'),
         criado_por uuid null, criado_em, atualizado_em)
-- 'pessoal' e tudo que veio de google_sync é SÓ LEITURA no painel (mostra como bloco cinza "Ocupado", sem título se for pessoal)
create index on eventos (especialista_id, inicio);
create unique index on eventos (google_calendar, google_event_id) where google_event_id is not null;

-- depois da reunião
gravacoes (id, evento_id fk unique, fonte enum('meet','upload'), arquivo_url, drive_file_id null,
           transcricao text null, transcricao_em timestamptz null, erro text null, status enum('aguardando','transcrevendo','pronta','falhou'))
planos (id, evento_id fk unique, contrato_id fk, resumo text, decisoes jsonb, proximos_passos jsonb,
        gerado_em, aprovado_em null, aprovado_por null, versao int default 1)
tarefas (id, contrato_id fk, plano_id fk null, titulo, descricao, responsavel enum('especialista','cliente'),
         prazo date null, status enum('aberta','feita','cancelada'), concluida_em null, criado_em)
-- entregáveis = tarefas com responsavel='especialista'. Cópia simplificada do plano-acao.routes.ts do Litoral.
```

## 5. Motor de horários livres (`packages/domain/src/slots.ts` — função pura, testada)

```ts
slotsLivres({ janelas, tipo, duracaoMin, de, ate, ocupados: {inicio,fim}[], hoje, antecedenciaMinH = 24, passoMin = 30 }): { inicio: string; fim: string }[]
```
Regras:
1. Começa pelas **janelas** do especialista no dia da semana cujo `tipos` inclui o `tipo` pedido (reunião de cliente só cai em janela de reunião; gravação só em janela de gravação).
2. Fatia em passos de 30 min; só vale slot com `fim ≤ fim da janela`.
3. Remove o que cruza qualquer `ocupado` — e **ocupado = eventos do sistema + free/busy do Google** (agenda pessoal e hub), com **buffer de 15 min** antes e depois de reunião de cliente (`ponytail: buffer fixo; vira campo do especialista se alguém pedir`).
4. Nada antes de `hoje + antecedência` e nada além de `fim do contrato` (cliente) ou 60 dias (marketing).
5. Para o cliente: se já usou `reunioes_por_mes` no mês escolhido → lista vazia e mensagem "cota do mês usada; próximo mês abre dia 01".

Teste mínimo (`slots.test.ts`): janela seg 09–12, um ocupado 10:00–10:30, duração 60 → esperado `[09:00–10:00]` apenas (10:45 não cabe com buffer; 11:00–12:00 cabe → esperado também `[11:00–12:00]`). Escrever o assert com esses dois.

## 6. Integração Google (`apps/api/src/modules/google.service.ts`)

- `freeBusy(emails[], de, ate)` → `calendar.freebusy.query` com os e-mails dos especialistas + o hub. Cache em memória 60 s por (email, dia).
- `criarEventoHub(ev)` → `events.insert` no `GOOGLE_AGENDA_HUB` com `conferenceDataVersion: 1`, `attendees: [especialista.email_google, cliente.email]`, `sendUpdates: 'all'`. Grava `google_event_id` e `meet_link` (`hangoutLink`). Título padrão: `"[Place2u] {tipo} — {cliente.nome} × {especialista.nome}"`.
- `cancelarEventoHub`, `moverEventoHub` (patch de `start/end`).
- **Sync de volta (job a cada 5 min)**: `events.list` do hub com `syncToken` → o que foi criado/movido direto no Google vira `eventos` com `origem='google_sync'` (tipo inferido pelo prefixo do título; sem prefixo = `interno`). Para as agendas pessoais só free/busy — nunca lemos título.
- **Gravação (job a cada 15 min)**: para `eventos` com `status='realizado'` ou `fim < now()` e sem `gravacoes`: `meet.conferenceRecords.list(filter: space.meeting_code=…)` → `recordings` (Drive file id) e `transcripts.entries` → texto. Se a API negar (edição do Workspace sem transcrição) marca `gravacoes.status='aguardando'` e o painel mostra botão **"Subir gravação"** (upload → fila Whisper, copiar `lib/transcricao.ts`).

## 7. Plano de ação por IA (`modules/plano.service.ts`)

Quando `gravacoes.status='pronta'`: chama Claude (`claude-sonnet-4-5`, system prompt curto em PT-BR) com a transcrição + `contratos.entregaveis_padrao` + tarefas abertas do contrato → JSON `{ resumo, decisoes[], proximos_passos:[{titulo, responsavel:'especialista'|'cliente', prazo_dias}] }`. Grava em `planos`; **não cria tarefas até o especialista clicar "Aprovar"** (aí vira `tarefas` e o cliente vê no link dele). Rejeitou → edita no painel e aprova a versão 2.

## 8. Telas (`apps/web/src/pages`)

1. **`/agenda` — Multicalendário** (copiar `CalendarPage.tsx` do Litoral e adaptar):
   - Linhas = especialistas (foto, nome, cor). Caixas para esconder/mostrar, lembradas em `localStorage` (`useOcultos`).
   - Colunas = dias, **rolagem infinita nos dois sentidos** carregando um mês por vez (`mesesEntorno`, `useQueries` por mês, `ajuste.current` para a vista não pular, `irParaData`, botão "Hoje"). Rótulo do mês sticky.
   - Dentro da célula do dia: **chips empilhados** por evento (`09:00 Reunião · Acme` com a cor do tipo), máx. 3 + "+2". Evento `pessoal`/`google_sync` = chip cinza "Ocupado". Clique no chip → painel lateral com detalhes, Meet, gravação, plano. Clique em célula vazia → diálogo "Marcar" (tipo, cliente/contrato, hora, duração) usando o motor de slots.
   - Barra: filtro de tipo (chips coloridos), **"Hoje"**, ir para data, botão "+ Marcar", alternador **Multi / Mês**.
   - Tamanho adaptável por quantidade de linhas (`medidas()` do Litoral, mantida).
2. **`/agenda/mes`** — grade mensal clássica 7×6 de **um** especialista (seletor no topo; especialista logado só vê o próprio), mesmos chips, clique no dia abre a coluna do dia com horas 07–21.
3. **`/dinamica`** — painel do gestor: por especialista, horas na semana/mês por tipo (barra empilhada simples em CSS, sem lib de gráfico), reuniões marcadas × cota dos contratos ativos, tarefas atrasadas, próximos 7 dias sem janela aberta.
4. **`/especialistas/:id`** — cadastro + editor de janelas (tabela seg–dom × faixas, igual ao "melhor horário em cada dia" do portal da faxineira do Litoral).
5. **`/clientes`, `/contratos`** — CRUD simples; criar contrato gera as tarefas de `entregaveis_padrao` e o link público.
6. **`/c/:token`** (público) — "Olá, {cliente}. Você tem {n} de {cota} reuniões em {mês}." → calendário de 14 dias com horários livres (reuso de `AgendaParceiro.tsx` do Litoral: colunas de dia, botões de hora) → confirma → recebe convite do Google com Meet. Abaixo: próximas reuniões, planos aprovados, tarefas suas.
7. **`/gravar`** (Marketing) — mesmo componente do cliente, `tipo='gravacao'`, escolhe o especialista, título do conteúdo, sem cota.

## 9. O que copiar literalmente do Litoral v2 (clonar `-b v2 --depth 1` e `cp`)

| Do Litoral | Para | Ajuste |
|---|---|---|
| `package.json`, `tsconfig.base.json`, `vitest.config.ts` | raiz | renomear `@litoral/*` → `@place2u/*` |
| `apps/api/src/{db.ts,env.ts,migrate.ts,migrate-cli.ts,server.ts}` | idem | `server.ts`: deixar só auth + rotas novas; apagar o resto dos imports |
| `apps/api/src/lib/{http.ts,auth.ts,audit.ts,transcricao.ts}` | idem | `auth.ts`: papéis → `admin/especialista/marketing`, tirar `orgId`/`pessoaIds` |
| `apps/api/src/jobs/scheduler.ts` | idem | só 2 jobs: `syncGoogle` (5 min) e `buscarGravacoes` (15 min) |
| `packages/domain/src/{dates.ts,ical.ts}` | idem | `ical.ts` só pelo `addDaysIso` (ou mover a função para `dates.ts`) |
| `apps/web/src/{lib,components/ui}` inteiros | idem | nada |
| `apps/web/src/pages/panel/CalendarPage.tsx` | `pages/AgendaPage.tsx` | seção 8.1 |
| `apps/web/src/components/marketplace/AgendaParceiro.tsx` | `components/EscolherHorario.tsx` | lê `/api/public/c/:token/slots` |
| `apps/api/src/modules/plano-acao.routes.ts` | `modules/tarefas.routes.ts` | tirar imóvel/pessoa; responsável vira enum |

## 10. Rotas da API

```
POST /api/auth/login · POST /api/auth/logout · GET /api/me
GET  /api/agenda?de=AAAA-MM-01&dias=31          → { especialistas, eventos }  (um mês por chamada, igual /api/calendario)
POST /api/eventos  · PATCH /api/eventos/:id (mover/status) · DELETE /api/eventos/:id   (cria/move/cancela também no Google)
GET  /api/slots?especialista=&tipo=&duracao=&de=&ate=
GET|POST|PATCH /api/especialistas · /api/clientes · /api/contratos · /api/tarefas
POST /api/eventos/:id/gravacao (upload multipart) · POST /api/planos/:id/aprovar · PATCH /api/planos/:id
GET  /api/dinamica?de=&ate=
GET  /api/public/c/:token · GET /api/public/c/:token/slots?mes= · POST /api/public/c/:token/marcar · POST /api/public/c/:token/remarcar/:eventoId
```
Validação com zod em toda borda (`body()`/`query()` do `lib/http.ts`). Erros com `AppError(status, msg em português)`.

## 11. Ordem de construção (cada passo termina com `npm test` + `npm run typecheck` verdes e um commit)

1. Esqueleto copiado, `.env.example`, migration 0001, `npm run dev:api` sobe e `/api/me` responde 401.
2. `slots.ts` + teste. `especialistas` CRUD + editor de janelas.
3. `google.service.ts`: free/busy + criar evento com Meet no hub. Testar à mão criando um evento e vendo-o no Google Calendar.
4. `/api/agenda` + `AgendaPage` (multicalendário) + visão mensal. **Aqui já dá para mostrar para o time.**
5. Clientes, contratos, link público, cota mensal, convite com Meet.
6. Marketing (`/gravar`). Sync de volta do Google (job).
7. Gravações (Meet API → fallback upload+Whisper) → plano por IA → aprovar → tarefas → cliente vê.
8. `/dinamica`.

Seed de demonstração (`seed-demo.ts`): 3 especialistas (Marcos, Ricardo, Luis Fernando — e-mails `@place2u.com.br`), 4 clientes, 5 contratos, 30 eventos espalhados em 2 meses, 2 gravações com transcrição fake e 1 plano aprovado.

## 12. Pré-requisitos que só o David resolve (fazer ANTES de rodar o passo 3)

- [ ] Criar o **Google Group ou conta** `especialistas@place2u.com.br` no Workspace (hoje a agenda não existe: a API respondeu "calendar not found"). Alternativa mais barata: uma **agenda secundária** chamada "Especialistas" dentro de `david@place2u.com.br` e usar o ID dela em `GOOGLE_AGENDA_HUB`.
- [ ] Criar Service Account no Google Cloud, ativar **Calendar API + Google Meet API + Drive API**, habilitar **delegação em todo o domínio** com os escopos da seção 3 e baixar o JSON.
- [ ] Confirmar a **edição do Workspace**: transcrição pela Meet API exige Business Standard ou superior. Se for Starter, o fluxo é upload + Whisper (já previsto).
- [ ] `ANTHROPIC_API_KEY` para o plano de ação.
- [ ] Postgres (VPS do Litoral já tem; criar database `place2u_agenda`).

## 13. Definição de pronto do MVP

O gestor abre `/agenda`, vê os 3 especialistas em linhas com os compromissos da semana (inclusive "Ocupado" vindo do Google pessoal), um cliente abre `/c/:token`, marca uma reunião em horário livre, o convite com Meet chega no e-mail dos dois, a reunião aparece na linha do especialista e no Google, e depois da reunião o especialista aprova um plano gerado e o cliente vê as tarefas no link dele. Marketing marca uma gravação sem conseguir cair em cima de reunião de cliente.
