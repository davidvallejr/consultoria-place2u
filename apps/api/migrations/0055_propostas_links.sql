-- Link público da proposta (/proposta/<token>): um por reunião (mostra sempre a versão atual da proposta da reunião)
-- ou avulso, gerado no Gerador de proposta (guarda os dados no próprio link). Conta as aberturas.
CREATE TABLE IF NOT EXISTS propostas_links (
  token text PRIMARY KEY,
  evento_id uuid UNIQUE REFERENCES eventos(id) ON DELETE CASCADE,
  dados jsonb,
  cliente text NOT NULL DEFAULT '',
  criado_por uuid,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  vistas int NOT NULL DEFAULT 0,
  visto_em timestamptz,
  desativado boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS propostas_links_recentes ON propostas_links (atualizado_em DESC);
