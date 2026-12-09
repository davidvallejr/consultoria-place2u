-- PR-08: NF junto da cobrança; pausa do contrato com data de retorno (C2: caixa do cliente vira pausa, não churn).
ALTER TABLE pp_cobrancas ADD COLUMN IF NOT EXISTS nf_url text;
ALTER TABLE contratos ADD COLUMN IF NOT EXISTS retorno_em date;
