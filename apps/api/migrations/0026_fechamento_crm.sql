-- Reunião de fechamento (closer × lead) na sala PlaceMeet com o coach ao vivo, ligada a um negócio/lead do CRM Place2u.
ALTER TABLE eventos DROP CONSTRAINT eventos_tipo_check;
ALTER TABLE eventos ADD CONSTRAINT eventos_tipo_check CHECK (tipo IN ('reuniao_cliente','gravacao','encontro_consultoria','assessoria','interno','pessoal','escalacao','treinamento','fechamento'));
-- { deal_id | lead_id, link, email?, fechamento: { resultado, motivo, proximo_passo, retorno_em, stage_id, valor, versao, em, por } }
ALTER TABLE eventos ADD COLUMN crm jsonb;

-- fila de saída para o CRM: cada chamada da API "SDR IA" montada ao encerrar; só sai com CRM_API_KEY configurada
CREATE TABLE crm_envios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  evento_id uuid NOT NULL REFERENCES eventos(id) ON DELETE CASCADE,
  acao text NOT NULL CHECK (acao IN ('nota','atividade','etapa')),
  endpoint text NOT NULL,
  corpo jsonb NOT NULL,
  chave text NOT NULL UNIQUE, -- x-idempotency-key
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','enviado','erro','substituido')),
  resposta jsonb,
  tentativas int NOT NULL DEFAULT 0,
  criado_em timestamptz NOT NULL DEFAULT now(),
  enviado_em timestamptz
);
CREATE INDEX crm_envios_evento_idx ON crm_envios (evento_id, criado_em);
CREATE INDEX crm_envios_pendentes_idx ON crm_envios (status) WHERE status IN ('pendente','erro');
