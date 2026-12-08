-- Fechamento na call: dados do contrato no checkout, forma "semanal" (entrada em reais + parcelas semanais até antes do
-- último encontro), etapa do contrato no pedido e a fila de integrações (CRM/contrato e Conta Azul) que o pagamento da entrada abre.

ALTER TABLE pp_pedidos DROP CONSTRAINT IF EXISTS pp_pedidos_forma_check;
ALTER TABLE pp_pedidos ADD CONSTRAINT pp_pedidos_forma_check CHECK (forma IN ('avista','hibrido','playparcela','recorrente','semanal'));

ALTER TABLE pp_pedidos
  ADD COLUMN entrada_centavos int CHECK (entrada_centavos > 0),          -- semanal: entrada fixa em reais
  ADD COLUMN ultimo_encontro date,                                        -- semanal: de onde saiu a data-limite (último encontro − 7 dias)
  ADD COLUMN exigir_dados boolean NOT NULL DEFAULT false,                 -- o cliente preenche os dados do contrato antes de pagar
  ADD COLUMN contrato_dados jsonb,                                        -- DadosContrato validado (domínio fechamento.ts)
  ADD COLUMN contrato_dados_em timestamptz,
  ADD COLUMN crm_deal_id text,                                            -- negócio do CRM (copiado do evento de fechamento)
  ADD COLUMN contrato jsonb NOT NULL DEFAULT '{}';                        -- { status, link_assinatura, crm_contrato_id, atualizado_em, erro }

-- Fila de saída para sistemas externos: uma linha por ação, chave única (nunca faz a mesma coisa duas vezes),
-- novas tentativas com espera crescente. Sem integração configurada a linha fica "aguardando_config" e sai quando ligarem.
CREATE TABLE integracoes_fila (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id uuid REFERENCES pp_pedidos(id) ON DELETE CASCADE,
  cobranca_id uuid REFERENCES pp_cobrancas(id) ON DELETE CASCADE,
  alvo text NOT NULL CHECK (alvo IN ('crm','contaazul')),
  acao text NOT NULL,
  chave text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','processando','feito','erro','aguardando_config','cancelado')),
  tentativas int NOT NULL DEFAULT 0,
  proxima_em timestamptz NOT NULL DEFAULT now(),
  ultimo_erro text,
  resposta jsonb,
  criado_em timestamptz NOT NULL DEFAULT now(),
  feito_em timestamptz
);
CREATE INDEX integracoes_fila_vez ON integracoes_fila (proxima_em) WHERE status IN ('pendente','erro','aguardando_config');
CREATE INDEX integracoes_fila_pedido ON integracoes_fila (pedido_id);
