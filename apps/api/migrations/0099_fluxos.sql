-- Fluxos visuais: página animada pronta (HTML sem script), guardada no banco para o conteúdo do cliente nunca ir para o repositório.
CREATE TABLE fluxos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo text NOT NULL,
  html text NOT NULL,
  por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  por_nome text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
