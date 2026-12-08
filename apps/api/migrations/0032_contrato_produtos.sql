-- Produtos contratados ficam no contrato (o cadastro do cliente reúne os produtos dos contratos dele) e o total de
-- reuniões do contrato pode ser fixado (vazio = reuniões por mês × meses do contrato).
ALTER TABLE contratos ADD COLUMN produtos text[] NOT NULL DEFAULT '{}', ADD COLUMN reunioes_total integer CHECK (reunioes_total >= 0);
-- ponto de partida: os produtos do cliente (vindos do CRM) que batem com o tipo do contrato; se nenhum bater, todos
UPDATE contratos k SET produtos = coalesce(
  NULLIF((SELECT array_agg(p) FROM unnest(cl.produtos) p WHERE p ILIKE k.tipo || '%'), '{}'),
  cl.produtos, '{}')
FROM clientes cl WHERE cl.id = k.cliente_id AND cl.produtos IS NOT NULL;
