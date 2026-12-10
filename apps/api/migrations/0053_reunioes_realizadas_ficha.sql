-- Reuniões realizadas: ficha do negócio (perguntas do CRM respondidas na call pelo copiloto e por quem conduz) e resultado.
ALTER TABLE eventos ADD COLUMN IF NOT EXISTS ficha jsonb NOT NULL DEFAULT '{}';
ALTER TABLE eventos ADD COLUMN IF NOT EXISTS resultado text CHECK (resultado IN ('fechou','proposta','follow_up','remarcar','nao_fechou','no_show'));
ALTER TABLE eventos ADD COLUMN IF NOT EXISTS resultado_obs text;
ALTER TABLE eventos ADD COLUMN IF NOT EXISTS resultado_em timestamptz;
-- ida ao CRM (quando houver usuário do CRM configurado): o que já foi enviado, para não repetir
ALTER TABLE eventos ADD COLUMN IF NOT EXISTS ficha_crm jsonb NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS eventos_realizadas ON eventos (inicio DESC) WHERE tipo IN ('fechamento','comercial','growth') AND status <> 'cancelado';
