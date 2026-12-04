-- chave/valor para estado interno (ex.: syncToken do Google)
CREATE TABLE config (
  chave text PRIMARY KEY,
  valor jsonb NOT NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
