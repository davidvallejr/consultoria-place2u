-- A entrada do cliente, um passo por vez. É do cliente (não do contrato): começa na venda, antes de existir consultor.
CREATE TABLE onboarding_clientes (
  cliente_id uuid PRIMARY KEY REFERENCES clientes(id) ON DELETE CASCADE,
  respostas jsonb NOT NULL DEFAULT '{}'::jsonb,   -- avatar e perguntas, conforme salva
  feitos text[] NOT NULL DEFAULT '{}',            -- passos de leitura e cartões do painel já vistos
  refazer boolean NOT NULL DEFAULT false,         -- a equipe mandou passar por tudo de novo
  concluido_em timestamptz,
  liberado_em timestamptz,                        -- a equipe abriu plano e aulas sem esperar o primeiro encontro
  liberado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  cs_avisado_em timestamptz,                      -- o CS já soube que ele parou
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
-- como a pessoa se apresenta ao cliente
ALTER TABLE especialistas ADD COLUMN apresentacao text;

-- quando o cliente não termina, o CS chama e registra o que travou
CREATE TABLE onboarding_contatos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  motivo text NOT NULL,
  nota text,
  por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  por_nome text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX onboarding_contatos_cliente ON onboarding_contatos (cliente_id, criado_em DESC);
