# Agendador Place2u — documento único (o melhor de todos os chats)

> Consolidado em 04/12/2026 e atualizado em 09/12/2026 (até o commit `7f149ed`). Fontes: git log, código e as notas das sessões. Repositório do produto: `~/place2u-agenda` (GitHub `davidvallejr/consultoria-place2u`). Produção: `consultoria.playtodigital.com.br`.

---

## 1. O que é, em uma frase

O **"MFIT da consultoria"**: um painel só para acompanhar consultor, cliente e tudo em volta — multicalendário infinito da equipe, horários livres gerados sozinhos, sala de vídeo própria que grava, transcreve e vira plano de ação, e um link para o cliente acompanhar tudo. **Não é CRM** (a Place2u já tem um).

| MFIT (personal) | Place2u |
|---|---|
| Personal | **Consultor** (de performance) |
| Aluno | **Cliente** |
| Academia / gestor | **Dinâmica e Desenvolvimento do time** (`/dinamica`, `/desenvolvimento`) |
| Treino | **Plano de ação** (tarefas com prazo, responsável, check) |
| Avaliação física | **Diagnóstico da conta por canal** (vendas, reputação, anúncios, ACOS) a cada reunião → evolução |
| Sessão | **Reunião na sala própria (PlaceMeet)** → gravação → pasta do cliente no Drive → transcrição → plano |
| App do aluno | **`/c/<token>`** (plano, próximas reuniões, evolução, gravações) |
| Chat | **WhatsApp + automações** |
| Painel do personal | **Carteira do consultor** |
| Preparador que treina os personais | **Especialista / Supervisor técnico** (escalação, treinamento, desenvolvimento) |

## 2. Decisões fechadas (não reabrir)

1. **O MVP (`~/place2u-agenda`) é o produto.** O fork (`~/place2u-consultoria`) foi só fonte de layout e lógica; o que valia já foi portado (§4). *(04/12)*
2. **Cargo no lugar de função; todos são prestadores de serviço.** Cargos: Diretor, Head, Supervisor técnico, Consultor, Especialista, Marketing, Financeiro, Administrativo e RH (os do CRM seguem aceitos). **Só o cargo Consultor atende cliente**; os demais recebem escalação, treinam e cuidam da própria área. *(08/12, `bd73dfe`)*
3. **Papéis no painel único:** diretor (admin), head, consultor, marketing e cliente. Diretor e head veem e editam a agenda de todos; o consultor vê os outros como "Ocupado" e edita só a própria; o marketing marca gravações e internas. *(06/12, `52552f2`)*
4. **Agenda pessoal fica no Google da pessoa**, só como free/busy. Quem está fora do Workspace conecta a própria agenda por **OAuth por pessoa** ("Minha agenda e Google"). *(06/12)*
5. **Entrar com Google** pelo mesmo app OAuth: só entra usuário ativo cujo e-mail verificado é o login ou o e-mail Google da ficha; ninguém se cadastra sozinho. *(08/12, `6374d2f`)*
6. **A sala própria (PlaceMeet) é o padrão da reunião.** Toda gravação vai para a pasta do cliente no Google Drive.
7. **Plano de ação por IA só vira tarefa depois que o consultor aprova.**
8. **Automações nascem em simulação**; o envio real exige o WhatsApp pareado. Mensagens reais a clientes nunca saem em teste.
9. **White label multi-consultoria por schema:** cada consultoria tem o próprio schema (`t_<slug>`) e subdomínio `<nome>.consultoria.platedigital.com.br`; a Place2u segue em `public`. Os planos liberam módulos (o que não está no plano responde 403). Pode ter domínio próprio por CNAME. *(07/12)*
10. **Modo de uso por consultoria:** clientes, equipe ou os dois. "Só equipe" vira plataforma de treinamento e integração. *(07/12)*
11. **Merovíngio no lugar do Chico:** o assistente é um motor puro e determinístico que lê cada contrato em 7 arquétipos e sugere até 3 jogadas. O nome do assistente pode ser trocado por consultoria. *(08/12, `79f403c`)*
12. **PlacePay é o checkout próprio, aberto na tela do cliente durante a reunião.** Pix na chave CNPJ (baixa manual "Recebi") ou Mercado Pago (automático), cartão com juros configuráveis, PlayParcela e mensal, régua pelo WhatsApp. *(08/12)*
13. **Não é CRM.** A reunião de fechamento só **envia** ao CRM Place2u (anotação → retorno → etapa) pela API, e só com `CRM_API_KEY`. *(07/12)*
14. **Desenvolvimento das pessoas é por prestador; canal e cargo são só filtro.** O painel do Squad ML vira Gestão › Desenvolvimento. *(09/12, `7f149ed`)*
15. Contrato = barra no período, com produtos e direito de reuniões (vazio = cota por mês × meses).

## 3. O que já existe no `main` (86 commits)

- **Agenda** (`/agenda`, `/agenda/mes`, `/escalar`, `/gravar`, `/rituais`): multicalendário infinito da equipe, grade mensal, Marcar com horários livres (motor `packages/domain/src/slots.ts`) ou manual com objetivo, pedir ajuda ao especialista, gravação de conteúdo, rituais recorrentes. Importador das agendas reais (`npm run importar:agendas`).
- **Hoje** (`/hoje`): resumo do dia no estilo Airbnb (agora, próximas, sem confirmação, amanhã), com o termômetro ao vivo das reuniões em andamento.
- **Equipe/Gestão** (`/dinamica`, `/especialistas`, `/desenvolvimento`):
  - Dinâmica: horas por tipo e por pessoa.
  - Pessoas: cargo, área, capacidade, canais, janelas, papel e agenda Google.
  - Desenvolvimento: carteira com a cor de cada contrato, competências com histórico, DISC, 1:1 e feedback com reavaliação, insights do supervisor.
- **Clientes e contratos** (`/clientes`, `/clientes/:id`, `/contratos`, `/contratos/:id/dossie`): ficha MFIT (diagnóstico por canal a cada reunião, evolução, plano com %), carteira do consultor, contrato com produtos e direito de reuniões, assinatura eletrônica (`/assinar/:token`) e verificação pública (`/verificar/:codigo`), dossiê do contrato.
- **Sala PlaceMeet** (`/sala/:codigo`): WebRTC próprio (LiveKit opcional), gravação, chat, checklist de entregáveis ao vivo e câmera com tratamento de luz e cor. Inclui:
  - **Copiloto** (`/copiloto/:id`): leitura ao vivo pelo objetivo da reunião, termômetro e Jarvis.
  - **Checkout na tela do cliente** (PlacePay): gaveta no celular, cartão no canto no computador.
- **Pós-reunião:** transcrição (Meet API, upload com Whisper ou colar) → plano por IA → aprovação → tarefas. A gravação sobe para a pasta do cliente no Drive (branch do Drive mesclada em `c9fb816`).
- **Plano, Jornada, Biblioteca, Aulas, Trilhas e Certificado** (`/treinos`, `/cursos`, `/aprender`, `/tarefas/:id`, `/certificado/:codigo`):
  - plano estilo Notion com provas;
  - jornada do cliente estilo área de membros;
  - biblioteca de treinos com 20 modelos;
  - aulas com vídeo medido (sem pular, até 1,5x, 85% para concluir) e blocos de áudio e arquivo;
  - conteúdo por setor;
  - "Minhas aulas" da equipe com trilhas obrigatórias e prazo;
  - certificado por curso.
- **Área do cliente** (`/c/:token`, `/meu`): reuniões e cota, confirmar e remarcar, plano, jornada, evolução e gravações. "Seus pagamentos" está só na branch `fase1-fechamento-checkout`.
- **Dúvidas dos grupos** (`/duvidas`): captura só dos grupos de WhatsApp marcados, mascarada, com ranking por tema e canal, e "Criar treino/aula".
- **Fechamento → CRM:** reunião closer × lead na sala com coach de venda (roteiro, objeções, termômetro) e fila de envio ao CRM (`docs/integracao-crm.md`).
- **PlacePay** (`/placepay`, `/pp/:token`): regras em `packages/domain/src/placepay.ts`, pedidos, régua, Pix CNPJ ou Mercado Pago, tela de obrigado com o CS no WhatsApp.
- **White label** (`/plataforma`, `/plano`, `/planos`, `/assinatura`):
  - multi-consultoria por schema com marca própria, planos e módulos;
  - vitrine com duas portas (clientes ou equipe) e venda pela VallePay;
  - domínio próprio por CNAME e Caddy `on_demand_tls` (`docs/white-label.md`);
  - CLI `npm run consultoria:criar`.
- **Automações e WhatsApp** (`/automacoes`, `/mensagens`, `/whatsapp`): 22 fluxos editáveis, fila com janela 08–20 h, caixa de entrada com respostas SIM / REMARCAR / CANCELAR, número pareado por QR (Baileys), Discord por webhook.
- **Merovíngio:** assistente flutuante em todas as telas (`/api/merovingio`) com a leitura de cada contrato e os padrões da carteira (≥ 35% com o mesmo sinal = processo).
- **IA** (`/ia`): chave da Anthropic e da OpenAI salvas no painel e testadas antes de salvar.

## 4. O que veio do fork

Tudo o que valia já foi portado e não falta nada:
- **Layout:** topo com grupos em pílula e abas, menu lateral com busca, entrada por senha ou código no WhatsApp (`7017b74`).
- **Ficha do cliente MFIT e carteira do consultor** (`8124169`).
- **Contrato com assinatura eletrônica e documento verificável** (`6df8d14`).

Ficaram no fork, de propósito: o CRM e o parser de leads (a Place2u já tem CRM), as campanhas e o inbox pesado.

## 5. Estado dos repositórios

| Onde | Branch / commit | Estado |
|---|---|---|
| `~/place2u-agenda` → `davidvallejr/consultoria-place2u` | `main` = `origin/main` = `7f149ed` | Produto. Último: Gestão › Desenvolvimento |
| idem | `origin/fase1-fechamento-checkout` (`6b4f95b`) | 6 commits **fora do `main`**: fechamento na call com entrada e parcelas, gerenciador de cobranças, link do closer `/cobrar` e API do CRM com `x-api-key`, PlaceMeet com reconexão automática, painel do cliente sem tela branca e "Seus pagamentos", deploy (Dockerfile, `deploy-stack.yml` do Portainer, imagem `place-prime-sistema`). Não tem o `7f149ed` |
| idem | `claude/cranky-hopper-51cba6` (`bd8b9a3`) | Gravações → Drive, já mesclada no `main` (`c9fb816`); a worktree local pode ser apagada |
| `davidvallejr/Prestadores` (público) | `main` = `e61bfba` | Módulos para instalar no painel: Prestadores PJ (migração `0039`) e Desenvolvimento das pessoas, com patches sobre `7f149ed` |
| `davidvallejr/litoral-reservas` | PR #46 `feat/vallepay-place2u` (aberto) | Ponte de venda dos planos Place2u Consultoria pela VallePay |
| `~/place2u-consultoria` | `main` (`ed16e9e`, sem remoto) | Fork congelado como referência |

**Produção × GitHub (09/12):** produção roda a branch `fase1-fechamento-checkout`. O `/api/health` responde `salas_ao_vivo`, campo que só existe nessa branch, e `/api/desenvolvimento` dá 404. Gestão › Desenvolvimento (`7f149ed`) está só no GitHub. Em produção há 87 clientes e 78 contratos de consultoria ativos (cadastrados em 08/12).

## 6. Próximos passos (ordem recomendada)

1. **Juntar `fase1-fechamento-checkout` e `main`** (só o `7f149ed` diverge) e publicar desse ponto. Antes de publicar, confira `salas_ao_vivo` = 0 no `/api/health`.
2. **Importar a planilha do Squad ML** em produção depois do deploy. O script está nas notas da sessão, fora do git; pula o Matheus (são dois) e quem não está cadastrado (Alexandre, Michele e Isabelle). Depois, tirar a publicação pública da planilha.
3. **PlacePay real:** ativar as credenciais de produção do Mercado Pago, configurar o webhook com a assinatura e pagar R$ 5 de teste (pedido `PPUT3YZG05`).
4. **Ligar o mundo real:** Google (OAuth, Service Account e Drive), WhatsApp pareado e chave de IA.
5. **White label:** DNS e Caddy de `consultoria.platedigital.com.br`, `PLATAFORMA_DOMINIO` e o merge do PR #46 da VallePay.
6. **Prestadores PJ:** instalar no painel a partir do repositório `Prestadores`, que já vem com o patch sobre `7f149ed`.
7. **Ciclo do cliente:** saúde com histórico, ocorrências com causa raiz, motivo obrigatório ao encerrar contrato, perfil de cliente, ronda diária e QA das tarefas dos analistas.

## 7. Pré-requisitos que só o David resolve (checklist única)

- [ ] **Deploy no servidor** (Portainer) a partir de um commit que contenha o `7f149ed`, com `npm run migrate`.
- [ ] **Mercado Pago:** em Developers, ativar as credenciais de produção da integração do token final 2377, conferir a chave Pix da conta e criar o webhook do evento "Pagamentos" para `https://consultoria.playtodigital.com.br/api/public/placepay/webhook/mercadopago`. A assinatura secreta é colada por você em PlacePay › Configurações. Hoje o Mercado Pago recusa com "Unauthorized use of live credentials".
- [ ] **App OAuth do Google** (`GOOGLE_OAUTH_CLIENT_ID/SECRET`, redirect `PUBLIC_URL/api/public/google/callback`), para a agenda por pessoa e o Entrar com Google (passo a passo no README).
- [ ] **Service Account** com delegação no domínio (calendar, calendar.events, meetings.space.readonly, drive) → `GOOGLE_SA_JSON`, mais `GOOGLE_AGENDA_HUB`.
- [ ] **Drive compartilhado** "Clientes" → `GOOGLE_DRIVE_RAIZ`.
- [ ] **IA:** chave da Anthropic (plano de ação) e da OpenAI (termômetro ao vivo), colada em Configurações › Inteligência artificial.
- [ ] **WhatsApp:** parear o número da Place2u por QR em `/whatsapp` e marcar os grupos de atendimento em Dúvidas.
- [ ] **CRM:** `CRM_API_KEY` para a fila do fechamento.
- [ ] **White label:** DNS `*.consultoria.platedigital.com.br` e `entrada.consultoria.platedigital.com.br`, Caddy com `on_demand_tls` e `PLATAFORMA_DOMINIO`.
- [ ] **VallePay:** revisar e mesclar o PR #46 (`litoral-reservas`).
- [ ] **Planilha do Squad ML:** tirar a publicação pública depois da importação (ela expõe o DISC e os aniversários do time).
- [ ] `DISCORD_WEBHOOK_URL` (opcional); TURN e LiveKit só se precisar.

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

- Fuso fixo America/Sao_Paulo (UTC-3); buffer de 15 min só depois do ocupado.
- A Meet API, o Drive real e o Mercado Pago em produção nunca foram exercitados de ponta a ponta.
- Link do Drive no painel do cliente abre só para membros do Drive compartilhado. **Decidir** se o cliente recebe permissão de leitura no arquivo.
- Gravações antigas em `UPLOAD_DIR` não migram para o Drive.
- Desenvolvimento:
  - a cor da carteira vem do arquétipo do Merovíngio, não de uma saúde marcada à mão;
  - a matriz padrão sai do cargo; quem é analista com cargo "Especialista" usa a matriz Analista.
  - O ciclo do cliente (ocorrências, causa raiz, motivo de saída) ainda não existe.
- Webhook do PlacePay sem assinatura secreta. Funciona conferindo o pagamento na API, mas falta configurar.
- O deploy saiu de uma branch (`fase1-fechamento-checkout`), não do `main`. **Decidir** de qual branch a produção sai daqui em diante.
- 12 clientes de produção estão sem consultor definido (nota de 08/12).
