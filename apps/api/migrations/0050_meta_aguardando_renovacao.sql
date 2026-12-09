-- PR-07: meta combinada no kickoff (e a ressalva do mix, por escrito, antes). PR-11: aviso de renovação D-30 uma vez.
ALTER TABLE contratos ADD COLUMN IF NOT EXISTS meta_texto text;
ALTER TABLE contratos ADD COLUMN IF NOT EXISTS meta_vendas numeric(14,2);  -- R$ por mês
ALTER TABLE contratos ADD COLUMN IF NOT EXISTS meta_ressalvas text;
ALTER TABLE contratos ADD COLUMN IF NOT EXISTS renovacao_avisada_em date;
-- PR-03: publicação passa pelo checklist de quem fez e pela validação de outra pessoa
ALTER TABLE entregas ADD COLUMN IF NOT EXISTS por_id uuid;
ALTER TABLE entregas ADD COLUMN IF NOT EXISTS checklist text[];
ALTER TABLE entregas ADD COLUMN IF NOT EXISTS validado_por text;
ALTER TABLE entregas ADD COLUMN IF NOT EXISTS validado_em timestamptz;
