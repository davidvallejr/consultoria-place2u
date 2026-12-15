-- Marketing (menu próprio, só Marketing e diretoria): projetos com tarefas que dependem umas das outras, tarefas e rotinas do
-- cargo, eventos, plano, processos e o pedido de gravação que o consultor aceita (ou recusa) antes de entrar na agenda dele.

-- ritmo de gravação de cada pessoa: quanto tempo leva cada conteúdo curto (Instagram, TikTok, Shorts) e cada vídeo longo (YouTube)
CREATE TABLE mkt_ritmo (
  especialista_id uuid PRIMARY KEY REFERENCES especialistas(id) ON DELETE CASCADE,
  grava_curto boolean NOT NULL DEFAULT true,
  curto_min integer NOT NULL DEFAULT 10 CHECK (curto_min BETWEEN 1 AND 240),
  grava_longo boolean NOT NULL DEFAULT true,
  longo_min integer NOT NULL DEFAULT 45 CHECK (longo_min BETWEEN 5 AND 480),
  preparo_min integer NOT NULL DEFAULT 10 CHECK (preparo_min BETWEEN 0 AND 120),
  obs text,
  atualizado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- o pedido de gravação: o evento nasce "pendente" e só vai para o Google quando o consultor aceita (registro do aceite para o jurídico)
CREATE TABLE gravacao_pedidos (
  evento_id uuid PRIMARY KEY REFERENCES eventos(id) ON DELETE CASCADE,
  canal text CHECK (canal IN ('instagram','tiktok','shorts','youtube')),
  quantidade integer CHECK (quantidade BETWEEN 1 AND 60),
  ritmo_min integer,
  preparo_min integer NOT NULL DEFAULT 0,
  pauta text,
  decisao text NOT NULL DEFAULT 'pendente' CHECK (decisao IN ('pendente','aceito','recusado','cancelado')),
  motivo text,
  termo text,
  decidido_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  decidido_em timestamptz,
  ip text,
  user_agent text,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX gravacao_pedidos_pendentes ON gravacao_pedidos (decisao) WHERE decisao = 'pendente';

CREATE TABLE mkt_eventos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  tipo text NOT NULL DEFAULT 'evento' CHECK (tipo IN ('evento','feira','live','webinar','visita','interno','lancamento','data_comercial','outro')),
  inicio date NOT NULL,
  fim date,
  hora text,
  local text,
  link text,
  descricao text,
  responsavel_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'previsto' CHECK (status IN ('previsto','confirmado','realizado','cancelado')),
  origem text,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (fim IS NULL OR fim >= inicio)
);
CREATE INDEX mkt_eventos_inicio ON mkt_eventos (inicio);

CREATE TABLE mkt_plano (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  periodo text NOT NULL CHECK (periodo ~ '^\d{4}-(0[1-9]|1[0-2]|T[1-4])$'),
  titulo text NOT NULL,
  objetivo text,
  indicador text,
  meta numeric,
  atual numeric,
  canal text,
  dono_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  situacao text NOT NULL DEFAULT 'no_rumo' CHECK (situacao IN ('no_rumo','atencao','fora','concluido')),
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- processo = receita de um projeto: os passos, quem faz (cargo ou pessoa) e de quais passos cada um depende
CREATE TABLE mkt_processos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo text NOT NULL,
  objetivo text,
  passos jsonb NOT NULL DEFAULT '[]'::jsonb,
  ativo boolean NOT NULL DEFAULT true,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE mkt_projetos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo text NOT NULL,
  descricao text,
  tipo text NOT NULL DEFAULT 'campanha' CHECK (tipo IN ('campanha','conteudo','evento','lancamento','melhoria','outro')),
  dono_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  inicio date,
  prazo date,
  status text NOT NULL DEFAULT 'andamento' CHECK (status IN ('planejado','andamento','pausado','concluido','cancelado')),
  evento_id uuid REFERENCES mkt_eventos(id) ON DELETE SET NULL,
  plano_id uuid REFERENCES mkt_plano(id) ON DELETE SET NULL,
  processo_id uuid REFERENCES mkt_processos(id) ON DELETE SET NULL,
  concluido_em timestamptz,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE mkt_tarefas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  projeto_id uuid REFERENCES mkt_projetos(id) ON DELETE CASCADE,
  titulo text NOT NULL,
  descricao text,
  responsavel_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  prazo date,
  status text NOT NULL DEFAULT 'a_fazer' CHECK (status IN ('a_fazer','fazendo','revisao','feita')),
  prioridade smallint NOT NULL DEFAULT 2 CHECK (prioridade BETWEEN 1 AND 3),
  ordem integer NOT NULL DEFAULT 0,
  entrega text,
  iniciada_em timestamptz,
  concluida_em timestamptz,
  concluida_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX mkt_tarefas_projeto ON mkt_tarefas (projeto_id, ordem);
CREATE INDEX mkt_tarefas_resp ON mkt_tarefas (responsavel_id, status);

CREATE TABLE mkt_tarefa_deps (
  tarefa_id uuid NOT NULL REFERENCES mkt_tarefas(id) ON DELETE CASCADE,
  depende_de uuid NOT NULL REFERENCES mkt_tarefas(id) ON DELETE CASCADE,
  PRIMARY KEY (tarefa_id, depende_de),
  CHECK (tarefa_id <> depende_de)
);
CREATE INDEX mkt_tarefa_deps_de ON mkt_tarefa_deps (depende_de);

-- rotinas do cargo: o que a pessoa faz todo dia, toda semana ou todo mês (cada período marcado uma vez)
CREATE TABLE mkt_rotinas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  titulo text NOT NULL,
  descricao text,
  frequencia text NOT NULL CHECK (frequencia IN ('diaria','semanal','mensal')),
  ativo boolean NOT NULL DEFAULT true,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE mkt_rotina_feitos (
  rotina_id uuid NOT NULL REFERENCES mkt_rotinas(id) ON DELETE CASCADE,
  periodo text NOT NULL,
  feito_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  feito_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (rotina_id, periodo)
);

-- eventos que estavam no Calendário de Eventos do Notion (dez/2026)
INSERT INTO mkt_eventos (nome, tipo, inicio, status, origem) VALUES
  ('Visita ao CD Amazon', 'visita', '2026-12-10', 'realizado', 'notion'),
  ('Confra da Place', 'interno', '2026-12-18', 'confirmado', 'notion');

-- o aviso de gravação no WhatsApp de quem grava passa a pedir o aceite (só troca se o texto ainda é o padrão antigo)
UPDATE automacoes SET mensagem = '🎬 O Marketing pediu uma gravação com você: {{titulo}} — {{data}} às {{hora}}. Ela só entra na sua agenda quando você aceitar no painel (Início › Pedidos de gravação).', nome = 'Gravação pedida (quem grava)'
  WHERE id = 'gravacao_consultor' AND mensagem = '🎬 Gravação marcada pelo Marketing: {{titulo}} — {{data}} às {{hora}}.';
