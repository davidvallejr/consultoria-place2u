-- Plataforma (white label): extensões num schema próprio, visível a todas as consultorias, e as tabelas da plataforma.
CREATE SCHEMA IF NOT EXISTS extensoes;
DO $$ DECLARE e text; BEGIN
  FOREACH e IN ARRAY ARRAY['pgcrypto','citext','btree_gist'] LOOP
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = e) THEN
      IF (SELECT n.nspname FROM pg_extension x JOIN pg_namespace n ON n.oid = x.extnamespace WHERE x.extname = e) <> 'extensoes' THEN
        EXECUTE format('ALTER EXTENSION %I SET SCHEMA extensoes', e);
      END IF;
    ELSE
      EXECUTE format('CREATE EXTENSION %I WITH SCHEMA extensoes', e);
    END IF;
  END LOOP;
END $$;

CREATE SCHEMA IF NOT EXISTS plataforma;
-- planos que a plataforma vende: módulos liberados e limites; oferta = id da oferta na VallePay
CREATE TABLE IF NOT EXISTS plataforma.planos (
  id text PRIMARY KEY,
  nome text NOT NULL,
  preco_centavos integer NOT NULL DEFAULT 0,
  modulos text[] NOT NULL DEFAULT '{}',
  limite_equipe integer,
  limite_clientes integer,
  oferta_vallepay text,
  link_checkout text,
  ordem integer NOT NULL DEFAULT 0,
  ativo boolean NOT NULL DEFAULT true
);
-- cada consultoria compradora: o schema dela é t_<slug>
CREATE TABLE IF NOT EXISTS plataforma.consultorias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  nome text NOT NULL,
  status text NOT NULL DEFAULT 'aguardando' CHECK (status IN ('aguardando','ativa','suspensa','cancelada')),
  plano text REFERENCES plataforma.planos(id),
  segmento text,
  dono_nome text, dono_email text, dono_telefone text,
  trial_ate date,
  criado_em timestamptz NOT NULL DEFAULT now(),
  ativada_em timestamptz, suspensa_em timestamptz,
  ultimo_acesso timestamptz
);
-- webhooks recebidos (idempotência pelo id da entrega)
CREATE TABLE IF NOT EXISTS plataforma.eventos_pagamento (
  entrega text PRIMARY KEY,
  evento text NOT NULL,
  consultoria_id uuid,
  payload jsonb NOT NULL,
  recebido_em timestamptz NOT NULL DEFAULT now(),
  processado_em timestamptz, erro text
);
CREATE TABLE IF NOT EXISTS plataforma.config (chave text PRIMARY KEY, valor jsonb NOT NULL, atualizado_em timestamptz NOT NULL DEFAULT now());

INSERT INTO plataforma.planos (id, nome, preco_centavos, modulos, limite_equipe, limite_clientes, ordem) VALUES
  ('essencial', 'Essencial', 19700, ARRAY['base'], 3, 30, 1),
  ('profissional', 'Profissional', 49700, ARRAY['base','funcionarios','whatsapp','ia','assinatura'], 10, 150, 2),
  ('escala', 'Escala', 99700, ARRAY['base','funcionarios','whatsapp','ia','assinatura','setores','fechamento','duvidas','integracoes'], NULL, NULL, 3)
ON CONFLICT (id) DO NOTHING;
INSERT INTO plataforma.config (chave, valor) VALUES ('vendas_abertas', 'false') ON CONFLICT (chave) DO NOTHING;
