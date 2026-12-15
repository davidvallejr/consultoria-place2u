-- Link de uso único para o cliente criar a própria senha (vai pelo WhatsApp). Guarda só o hash do token.
CREATE TABLE convites_senha (
  token_hash text PRIMARY KEY,
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  expira_em timestamptz NOT NULL,
  usado_em timestamptz
);
CREATE INDEX convites_senha_usuario ON convites_senha (usuario_id);
