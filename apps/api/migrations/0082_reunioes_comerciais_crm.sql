-- Reuniões comerciais com o CRM (grupo 12 da API do CRM): entrada pelo webhook do CRM e saída pela fila de integrações.
ALTER TABLE eventos DROP CONSTRAINT eventos_origem_check;
ALTER TABLE eventos ADD CONSTRAINT eventos_origem_check CHECK (origem IN ('painel', 'cliente', 'marketing', 'google_sync', 'crm'));
CREATE INDEX eventos_crm_reuniao ON eventos ((crm->>'reuniao_id')) WHERE crm ? 'reuniao_id';
-- a fila de integrações passa a carregar também reuniões (gravação, copiloto e proposta para o CRM)
ALTER TABLE integracoes_fila ADD COLUMN evento_id uuid REFERENCES eventos(id) ON DELETE CASCADE;
CREATE INDEX integracoes_fila_evento ON integracoes_fila (evento_id) WHERE evento_id IS NOT NULL;
-- tudo o que o CRM mandou: assinatura, o que foi feito e o corpo (rastreio e reprocesso)
CREATE TABLE crm_webhooks (
  id bigserial PRIMARY KEY,
  recebido_em timestamptz NOT NULL DEFAULT now(),
  hash text NOT NULL UNIQUE,                  -- sha256 do corpo: o mesmo aviso repetido não roda duas vezes
  evento text, deal_id text, reuniao_id text,
  status text NOT NULL CHECK (status IN ('ok', 'ignorado', 'erro', 'recusado')),
  detalhe text,
  evento_id uuid REFERENCES eventos(id) ON DELETE SET NULL,
  corpo jsonb
);
CREATE INDEX crm_webhooks_quando ON crm_webhooks (recebido_em DESC);
