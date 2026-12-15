-- Calculadora de preços do painel do cliente: cada produto precificado (só as entradas; a conta é refeita pelo motor).
CREATE TABLE precificacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  canal text NOT NULL CHECK (canal IN ('SHO', 'ML', 'AMZ')),
  nome text NOT NULL,
  entrada jsonb NOT NULL,
  criado_por text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_por text,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX precificacoes_cliente ON precificacoes (cliente_id, atualizado_em DESC);
