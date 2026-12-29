-- RH: a refeição é um valor fixo por mês escolhido pela pessoa (o resto do vale vai para alimentação), não um percentual.
-- O crédito de dias do transporte (dias pagos e não usados) fica no próprio lote, por pessoa.
ALTER TABLE rh_pessoas ADD COLUMN vr_centavos int CHECK (vr_centavos IS NULL OR vr_centavos >= 0);
ALTER TABLE rh_pessoas DROP COLUMN vr_pct;
