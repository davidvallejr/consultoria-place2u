-- Quem já era atendido quando o onboarding nasceu não volta para a estaca zero: responde as perguntas e o painel segue aberto.
-- A maior parte das reuniões deles está só no Google, sem ligação com o contrato, então o histórico sozinho não prova isso.
ALTER TABLE onboarding_clientes ADD COLUMN veterano boolean NOT NULL DEFAULT false;
INSERT INTO onboarding_clientes (cliente_id, veterano, atualizado_em)
  SELECT cliente_id, true, min(criado_em) FROM contratos WHERE status IN ('ativo','pausado') AND inicio < '2026-12-01' AND criado_em < '2026-12-14 12:00-03' GROUP BY cliente_id
  ON CONFLICT (cliente_id) DO UPDATE SET veterano = true;
