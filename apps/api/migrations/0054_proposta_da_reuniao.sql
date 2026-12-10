-- Proposta comercial de cada reunião: montada com a ficha do cliente e o plano do copiloto, ajustada pelo closer
-- (na sala ou no card de Reuniões realizadas). Antes ficava só no navegador de quem montou.
ALTER TABLE eventos ADD COLUMN IF NOT EXISTS proposta jsonb;
ALTER TABLE eventos ADD COLUMN IF NOT EXISTS proposta_em timestamptz;
