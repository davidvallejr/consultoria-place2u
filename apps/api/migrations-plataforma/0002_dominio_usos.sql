-- White label, parte 2: domínio próprio (o cliente aponta um CNAME para entrada.<domínio da plataforma>) e modo de uso
-- (entregar para clientes, treinar a própria equipe, ou os dois).
ALTER TABLE plataforma.consultorias
  ADD COLUMN IF NOT EXISTS dominio_proprio text UNIQUE,
  ADD COLUMN IF NOT EXISTS dominio_verificado_em timestamptz,
  ADD COLUMN IF NOT EXISTS usos text[] NOT NULL DEFAULT '{clientes,equipe}';
-- o plano Escala também libera domínio próprio e trilhas
UPDATE plataforma.planos SET modulos = (SELECT array_agg(DISTINCT m) FROM unnest(modulos || ARRAY['dominio','trilhas']) m) WHERE id = 'escala';
