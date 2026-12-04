# Agendador Place2u — documento único (o melhor de todos os chats)

> Consolidado em 04/12/2026 a partir de 5 sessões: *Construir MVP Agenda*, *Fork do Litoral para consultoria*, *Gravações → Drive*, *CRM leads de consultoria* e a sessão-mãe. Substitui o `PROMPT-UNICO.md` original como fonte de verdade. Repositório do produto: `~/place2u-agenda`.

---

## 1. O que é, em uma frase

O **"MFIT da consultoria"**: um painel só para acompanhar consultor, cliente e tudo em volta — multicalendário infinito da equipe, horários livres gerados sozinhos, sala de vídeo própria que grava, transcreve e vira plano de ação, e um link para o cliente acompanhar tudo. **Não é CRM** (a Place2u já tem um).

| MFIT (personal) | Place2u |
|---|---|
| Personal | **Consultor** (de performance) |
| Aluno | **Cliente** |
| Academia / gestor | **Dinâmica do time** (`/dinamica`) |
| Treino | **Plano de ação** (tarefas com prazo, responsável, check) |
| Avaliação física | **Diagnóstico da conta por canal** (vendas, reputação, anúncios, ACOS) a cada reunião → evolução |
| Sessão | **Reunião na sala própria (PlaceMeet)** → gravação → pasta do cliente no Drive → transcrição → plano |
| App do aluno | **`/c/<token>`** (plano, próximas reuniões, evolução, gravações) |
| Chat | **WhatsApp + automações** |
| Painel do personal | **Carteira do consultor** |
| Preparador que treina os personais | **Especialista** (escalação e treinamento) |

## 2. Decisões fechadas (não reabrir)

1. **MVP (`~/place2u-agenda`) é a base do produto. O fork (`~/place2u-consultoria`) é design/layout e referência de lógica.** Nada mais se desenvolve no fork salvo pedido. *(04/12)*
2. **Consultor × Especialista são papéis distintos da equipe.** Consultor atende cliente (reuniões do contrato, cota mensal, link público). Especialista resolve problemas e treina: recebe **escalação** (consultor pede horário por um contrato), **treinamento** (um ou mais consultores), gravações e reuniões internas. Quem participa também fica ocupado.
3. **Agenda pessoal fica no Google Calendar da pessoa** e entra só como free/busy ("Ocupado"). Nada é duplicado.
4. **Sala de vídeo própria (PlaceMeet)** é o padrão da reunião; Google Meet continua existindo como link do convite quando a Service Account estiver ligada.
5. **Toda gravação vai para a pasta do cliente no Google Drive** (subpasta por cliente dentro de uma pasta-raiz "Clientes" num Drive compartilhado).
6. **Plano de ação por IA só vira tarefa depois que o consultor aprova.**
7. **Automações nascem em modo simulação**; "Envio real" só com o WhatsApp pareado.
8. Contrato = barra no período (como reserva), com cota mensal negociada (padrão: assessoria 1, consultoria 2 reuniões/mês).

## 3. O que já existe e funciona no MVP (`main`, 30 commits)

### Agenda
- **Multicalendário infinito** (`/agenda`): equipe nas linhas, dias nas colunas, rolagem nos dois sentidos carregando um mês por vez, mês fixo no alto, "Hoje", ir para data, esconder pessoas (lembrado), busca e filtros na coluna das pessoas, **squads por canal**, filtros Semana/Mês, horário, dias da semana, função.
- Contratos como **barras coloridas** (consultoria azul-petróleo, assessoria laranja); reuniões, gravações, escalações, treinamentos e internas como **chips com hora**; chip vazado até o cliente confirmar; cinza "Ocupado" = Google pessoal.
- **Visão Dia** com horas 07–20 ao lado das pessoas (quem está livre/ocupado agora) e **visão Mês** (`/agenda/mes`).
- Barra com 4 botões (período, Hoje, Marcar, Camadas), padrão do multicalendário do Airbnb.
- **Rituais recorrentes** (formação de consultores, reuniões entre times…) gerados sozinhos nas agendas.
- Diálogo **Marcar** com horários livres pelo motor de slots; ao trocar a pessoa, tipo/duração/contrato acompanham a função.

### Hoje (`/`, página inicial)
Como o Hoje do Airbnb: resumo do dia, abas Agora / Próximas / Já aconteceram / Sem confirmação / Amanhã, filtros por equipe, função, gestão, squad e pessoa, cartões por tipo. Menu no padrão Airbnb: Agenda · Clientes · Equipe no topo, abas do assunto na segunda linha, WhatsApp e sair no avatar.

### Motor de horários livres (`packages/domain/src/slots.ts`, testado)
Janelas por dia da semana **por tipo** (consultor abre reunião de cliente; especialista abre escalação e treinamento; ambos gravação) → fatias de 30 min → tira eventos do sistema + free/busy do Google + participantes ocupados + buffer de 15 min → respeita antecedência 24 h, fim do contrato e cota do mês.

### Equipe, clientes, contratos
- Equipe com `funcao` consultor | especialista, cor, foto, e-mail Google, telefone, janelas. Seed lê a equipe real de `data/equipe.json` (fora do git).
- **Importador do Notion** ("Clientes - Ativos" → clientes + contratos por consultor, idempotente por `notion_url`).
- Contratos: cliente × consultor × tipo × período × cota mensal × duração × entregáveis (viram tarefas). Consultoria já marca os encontros do período com o cliente convidado. Busca nas listas.
- Tela **Pedir ajuda ao especialista** (consultor escolhe especialista + contrato + horário livre).

### Cliente (`/c/<token>`, sem senha)
"Você tem X de Y reuniões em dezembro" → marca, remarca (até 24 h antes), cancela, **confirma presença**; vê próximas reuniões, planos aprovados, tarefas e gravações (link do Drive).

### Marketing (`/gravar`)
Marca gravação de conteúdo só em janela de gravação; nunca cai em cima de reunião de cliente.

### PlaceMeet (`/sala/<código>`)
Toda reunião nasce com sala própria (link no convite, nos lembretes e no link do cliente). **WebRTC ponto a ponto** com sinalização pela própria API — zero infra, bom até ~4 pessoas; TURN opcional (`TURN_URL/USER/PASS`); **LiveKit** como modo de escala (3 variáveis e a sala troca de motor). Câmera, microfone, compartilhar tela, **Gravar** (áudio de todos → gravação do evento). Cliente entra digitando o nome; equipe entra logada.

### Copiloto ao vivo (`/copiloto`)
Transcrição pelo navegador durante a call; a cada 2 min **termômetro** (vendendo / neutro / perdendo) e sugestão; "perdendo" alerta no Discord; encerrar → gravação → plano.

### Depois da reunião
Job 15 min: Meet API → transcrição; sem Meet API → "aguardando" com **upload** (Whisper local) ou **colar transcrição**. IA gera **plano** (resumo, decisões, próximos passos com responsável e prazo) → consultor edita/aprova → **tarefas do contrato** → cliente vê. Gravação sobe para a **pasta do cliente no Drive** (branch, ver §5).

### Automações e mensagens (mesma inteligência do Litoral)
22 fluxos padrão editáveis (gatilho → espera → mensagem) em `Mensagens → Automações`: reunião marcada/remarcada/cancelada, lembrete véspera e 1 h, sem confirmação 2 h antes, pós-reunião +1 h, escalação/treinamento marcado, gravação marcada/pendente, tarefa atrasada, cota parada. Variáveis `{{cliente}} {{consultor}} {{data}} {{hora}} {{link_sala}} {{link_cliente}}`. **Fila** a cada 30 s, janela 08–20 h, tentativas 2/10/30 min, chave única. **Caixa de entrada**: WhatsApp recebido casa pelo telefone de cadastro e vira chat no painel; respostas automáticas **SIM / REMARCAR / CANCELAR**. WhatsApp = número da Place2u pareado por QR em `/whatsapp` (Baileys). Discord = webhook. Modo **simulação** por padrão; "Envio real" já foi ligado no ambiente local (fila acumula "canal desligado" até parear).

### Dinâmica (`/dinamica`)
Por especialista: horas em escalação × treinamento × gravação. Por consultor: horas com cliente, reuniões × cota, tarefas atrasadas, próximos 7 dias sem janela.

## 4. O melhor do fork para trazer ao MVP (em ordem)

| # | O quê | De onde no fork | Por quê |
|---|---|---|---|
| 1 | **Layout**: `PanelLayout` (grupos em pílula + abas), `MenuLateral` com busca, `menu.ts`, `Logo` ("Place2u Consultoria"), `LoginPage` (senha / código no WhatsApp) | `apps/web/src/layouts`, `components/panel`, `pages/LoginPage.tsx` | David pediu explicitamente; `tailwind`/`index.css`/`ui` já são idênticos |
| 2 | **Coluna da pessoa e barra de contrato** do multicalendário (foto grande, código/especialidade, badge "Especialista", nome grudado à borda visível) | `pages/panel/CalendarPage.tsx` | Visual mais rico que o chip do MVP |
| 3 | **Ficha do cliente** (histórico, contratos, documentos, LGPD) → base da "ficha do aluno" com **diagnóstico por canal e evolução** + **carteira do consultor** (clientes, aderência %, próximas sessões, atrasados) | `pessoas/FichaPessoa.tsx`, `pessoas.routes.ts`, padrão `PageHeader + Card + Quadro` | É o coração do "MFIT" |
| 4 | **Contrato com assinatura e documento verificável** (código curto, aceite por WhatsApp, selo, verificação pública) | `packages/domain/src/contrato.ts`, `modules/contrato/*`, migration `0010`, `AssinarContratoPage`, `VerificarDocumentoPage`, `ClausulasEditor` | Status `pendente → ativo → encerrado → cancelado` substitui `ativo/pausado/encerrado` do MVP |
| 5 | Teste de escalação/treinamento (`equipe.test.ts`) e seed coerente | `modules/equipe.service.ts`, `seed-demo.ts` | Rede de segurança do modelo consultor × especialista |
| — | Dashboard de receita por competência | `dashboard.service.ts`, `PainelResultado.tsx` | Só se quiser receita no painel do gestor |
| — | CRM com parser de leads de consultoria (canais ML/Shopee/Amazon/Magalu/TikTok, dores, faturamento, interesse) | commit `1208db1` | **Não levar**: David já tem CRM. Fica no fork como referência |

**Não levar**: CRM, campanhas, inbox pesado, pendências/saúde, matriz de permissões (papel simples resolve).

## 5. Estado dos repositórios agora

| Repositório | Branch | Estado |
|---|---|---|
| `~/place2u-agenda` | `main` (30 commits) | Produto. Último: `ec22411` (Marcar acompanha a função) |
| `~/place2u-agenda` | `refs/heads/claude/cranky-hopper-51cba6` (commit `bd8b9a3`) | **Gravações → Drive do cliente** — pronto, testes 14/14, **ainda não mesclado no `main`** |
| `~/place2u-agenda` | (cartão não iniciado) | "Fork → MVP: layout, ficha MFIT e contrato assinado" (itens 1–4 do §4) |
| `~/place2u-consultoria` | `main` (`ed16e9e`) | Fork congelado como referência; `DOMINIO.md` tem o de-para completo e o destino de cada módulo |

## 6. Próximos passos (ordem recomendada)

1. **Mesclar a branch do Drive** no `main` (toca só `google.service.ts`, `gravacoes.service.ts`, env, README e 2 links na web — não colide com o layout).
2. **Layout do fork no MVP** (§4 itens 1–2).
3. **Ficha do cliente MFIT + carteira do consultor** (§4 item 3) — inclui o novo registro de **diagnóstico por canal a cada reunião** (campo do plano/pós-reunião) e o gráfico de evolução no `/c/<token>`.
4. **Contrato com assinatura** (§4 item 4).
5. **Produção na VPS**: Postgres real, `WEB_DIST`, HTTPS no domínio (WebRTC exige), TURN opcional.
6. Ligar o mundo real na ordem: WhatsApp pareado → Service Account/agenda hub → Drive → `ANTHROPIC_API_KEY`.

## 7. Pré-requisitos que só o David resolve (checklist única)

- [ ] **Agenda hub**: criar `especialistas@place2u.com.br` como **usuário real** do Workspace (não agenda de grupo — o Drive precisa de usuário) → `GOOGLE_AGENDA_HUB`.
- [ ] **Service Account** no GCP com **delegação em todo o domínio**; escopos `calendar`, `calendar.events`, `meetings.space.readonly`, `drive.readonly`, **`https://www.googleapis.com/auth/drive`** → `GOOGLE_SA_JSON`. Ativar Calendar API, Google Meet API e Drive API.
- [ ] **Drive compartilhado** com pasta **"Clientes"** → ID em `GOOGLE_DRIVE_RAIZ`; a conta do hub como **Gerente de conteúdo**.
- [ ] **Edição do Workspace** Business Standard+ (transcrição pela Meet API); senão upload + Whisper (`/opt/place2u-whisper/transcrever.sh`).
- [ ] `ANTHROPIC_API_KEY` (modelo em `ANTHROPIC_MODEL`, hoje `claude-sonnet-5-5`).
- [ ] **WhatsApp**: parear o número da Place2u por QR em `/whatsapp`.
- [ ] `DISCORD_WEBHOOK_URL` (opcional).
- [ ] VPS: Postgres `place2u_agenda`, HTTPS, `WEB_DIST`; TURN (coturn) só se cliente em rede fechada não conectar; LiveKit só para salas grandes/gravação de vídeo composto.

## 8. Como rodar local

```bash
cd ~/place2u-agenda
npm install
npm run db:local        # Postgres embutido em ./data/pg (deixe rodando)
npm run seed:demo       # imprime os logins (senha place2u2026)
npm run dev:api         # http://127.0.0.1:3110
npm run dev:web         # http://localhost:5183
```
`npm test` · `npm run typecheck` · `npm run build`. Sem credenciais Google/IA tudo roda em **modo local** (free/busy vazio, sem Meet, plano em branco, gravação só no disco).

## 9. Simplificações conhecidas (`ponytail:` no código) e decisões em aberto

- Buffer de 15 min só depois do ocupado; fuso fixo UTC-3; um contrato ativo por cliente no link público (vários → o mais recente).
- Meet API nunca exercitada contra o Google real; Drive nunca testado contra um Drive real.
- Link do Drive em `/c/<token>` abre só para quem é membro do Drive compartilhado — **decidir** se o cliente recebe permissão de leitura no arquivo (`permissions.create`).
- Gravações antigas em `UPLOAD_DIR` não migram para o Drive (script de uma função, se quiser).
- Copiloto existe só no MVP (certo, já que o MVP é a base).
- Faturamento no parser do CRM do fork é heurístico — irrelevante se o CRM não vier.
