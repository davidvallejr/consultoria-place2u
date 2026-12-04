-- "Avaliação física" da conta (MFIT da consultoria): a cada reunião o consultor registra os números do cliente por canal.
-- A série por contrato+canal vira a evolução na ficha do cliente e no link /c/:token.
CREATE TABLE diagnosticos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contrato_id uuid NOT NULL REFERENCES contratos(id) ON DELETE CASCADE,
  evento_id uuid REFERENCES eventos(id) ON DELETE SET NULL,
  canal text NOT NULL,                 -- ML, SHO, AMZ, TTK, Legacy
  vendas numeric(14,2),                -- faturamento do período (R$)
  reputacao integer CHECK (reputacao BETWEEN 0 AND 100),  -- termômetro do canal (0–100)
  anuncios integer,                    -- anúncios ativos
  acos numeric(6,2),                   -- % (ads / vendas)
  nota integer CHECK (nota BETWEEN 0 AND 10),  -- nota geral do consultor
  observacao text,
  registrado_em date NOT NULL DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (evento_id, canal)
);
CREATE INDEX diagnosticos_contrato_idx ON diagnosticos (contrato_id, canal, registrado_em);
