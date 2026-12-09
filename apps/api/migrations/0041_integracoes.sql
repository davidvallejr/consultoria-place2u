-- Painel de integrações: o que chega dos canais externos (Meta, Instagram, Calendly/Cal.com, webhook genérico) fica registrado aqui
CREATE TABLE IF NOT EXISTS integracoes_eventos (
  id bigserial PRIMARY KEY,
  canal text NOT NULL,
  tipo text,
  verificado boolean NOT NULL DEFAULT false,
  payload jsonb NOT NULL DEFAULT '{}',
  recebido_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS integracoes_eventos_canal_idx ON integracoes_eventos (canal, recebido_em DESC);
