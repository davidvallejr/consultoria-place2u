-- Agenda Place2u — modelo do MVP (seção 4 do PROMPT-UNICO). Uma tabela por conceito; variações em jsonb validado pela API.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE OR REPLACE FUNCTION novo_token(n int DEFAULT 16) RETURNS text LANGUAGE sql VOLATILE AS
$$ SELECT encode(gen_random_bytes(n), 'hex') $$;

-- quem
CREATE TABLE usuarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext NOT NULL UNIQUE,
  nome text NOT NULL,
  senha_hash text,
  papel text NOT NULL CHECK (papel IN ('admin','especialista','marketing')),
  ativo boolean NOT NULL DEFAULT true,
  tentativas_erradas integer NOT NULL DEFAULT 0,
  bloqueado_ate timestamptz,
  ultimo_login timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessoes (
  id text PRIMARY KEY, -- sha256 do token do cookie
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  criado_em timestamptz NOT NULL DEFAULT now(),
  visto_em timestamptz NOT NULL DEFAULT now(),
  expira_em timestamptz NOT NULL,
  ip text,
  user_agent text
);
CREATE INDEX sessoes_usuario_idx ON sessoes (usuario_id);

CREATE TABLE especialistas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid UNIQUE REFERENCES usuarios(id) ON DELETE SET NULL,
  nome text NOT NULL,
  email_google citext NOT NULL UNIQUE,
  cor text NOT NULL DEFAULT '#0d607d',
  foto_url text,
  ativo boolean NOT NULL DEFAULT true,
  ordem integer NOT NULL DEFAULT 0,
  -- { seg:[{ini:"09:00",fim:"12:00",tipos:["reuniao_cliente"]}], ter:[...], ... }
  janelas jsonb NOT NULL DEFAULT '{}',
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE clientes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  empresa text,
  email citext,
  telefone text,
  token_publico text NOT NULL UNIQUE DEFAULT novo_token(12),
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE contratos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  especialista_id uuid NOT NULL REFERENCES especialistas(id),
  tipo text NOT NULL CHECK (tipo IN ('consultoria','assessoria')),
  inicio date NOT NULL,
  fim date NOT NULL,
  reunioes_por_mes integer NOT NULL DEFAULT 2,
  duracao_min integer NOT NULL DEFAULT 60,
  entregaveis_padrao jsonb NOT NULL DEFAULT '[]', -- ["Diagnóstico","Plano 90 dias",...]
  status text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo','pausado','encerrado')),
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (fim >= inicio)
);
CREATE INDEX contratos_especialista_idx ON contratos (especialista_id, status);

-- o quê: um único tipo de linha para tudo que ocupa tempo no multicalendário
CREATE TABLE eventos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  especialista_id uuid NOT NULL REFERENCES especialistas(id),
  tipo text NOT NULL CHECK (tipo IN ('reuniao_cliente','gravacao','encontro_consultoria','assessoria','interno','pessoal')),
  titulo text NOT NULL,
  inicio timestamptz NOT NULL,
  fim timestamptz NOT NULL,
  contrato_id uuid REFERENCES contratos(id) ON DELETE SET NULL,
  cliente_id uuid REFERENCES clientes(id) ON DELETE SET NULL,
  google_event_id text,
  google_calendar text, -- hub ou agenda pessoal
  meet_link text,
  origem text NOT NULL DEFAULT 'painel' CHECK (origem IN ('painel','cliente','marketing','google_sync')),
  status text NOT NULL DEFAULT 'marcado' CHECK (status IN ('marcado','realizado','cancelado','faltou')),
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (fim > inicio)
);
CREATE INDEX eventos_especialista_inicio_idx ON eventos (especialista_id, inicio);
CREATE UNIQUE INDEX eventos_google_idx ON eventos (google_calendar, google_event_id) WHERE google_event_id IS NOT NULL;
-- dois eventos marcados do mesmo especialista nunca se cruzam (o banco é a última trava; a API confere antes com o motor de slots)
ALTER TABLE eventos ADD CONSTRAINT eventos_sem_cruzar EXCLUDE USING gist (especialista_id WITH =, tstzrange(inicio, fim) WITH &&) WHERE (status = 'marcado');

-- depois da reunião
CREATE TABLE gravacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  evento_id uuid NOT NULL UNIQUE REFERENCES eventos(id) ON DELETE CASCADE,
  fonte text NOT NULL CHECK (fonte IN ('meet','upload')),
  arquivo_url text,
  drive_file_id text,
  transcricao text,
  transcricao_em timestamptz,
  erro text,
  status text NOT NULL DEFAULT 'aguardando' CHECK (status IN ('aguardando','transcrevendo','pronta','falhou')),
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE planos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  evento_id uuid NOT NULL UNIQUE REFERENCES eventos(id) ON DELETE CASCADE,
  contrato_id uuid NOT NULL REFERENCES contratos(id) ON DELETE CASCADE,
  resumo text NOT NULL,
  decisoes jsonb NOT NULL DEFAULT '[]',
  proximos_passos jsonb NOT NULL DEFAULT '[]', -- [{titulo, responsavel, prazo_dias}]
  gerado_em timestamptz NOT NULL DEFAULT now(),
  aprovado_em timestamptz,
  aprovado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  versao integer NOT NULL DEFAULT 1
);

-- entregáveis = tarefas com responsavel='especialista'
CREATE TABLE tarefas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contrato_id uuid NOT NULL REFERENCES contratos(id) ON DELETE CASCADE,
  plano_id uuid REFERENCES planos(id) ON DELETE SET NULL,
  titulo text NOT NULL,
  descricao text,
  responsavel text NOT NULL CHECK (responsavel IN ('especialista','cliente')),
  prazo date,
  status text NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','feita','cancelada')),
  concluida_em timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tarefas_contrato_idx ON tarefas (contrato_id, status);

-- controle
CREATE TABLE historico (
  id bigserial PRIMARY KEY,
  usuario_id uuid,
  origem text NOT NULL DEFAULT 'painel',
  entidade text NOT NULL,
  entidade_id text,
  acao text NOT NULL,
  antes jsonb,
  depois jsonb,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX historico_entidade_idx ON historico (entidade, entidade_id, criado_em DESC);

CREATE TABLE job_runs (
  job text PRIMARY KEY,
  iniciado_em timestamptz,
  terminado_em timestamptz,
  status text,
  erro text
);
