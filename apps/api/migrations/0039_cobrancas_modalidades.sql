-- Gerenciador de cobranças: plano personalizado (blocos), modalidades que o cliente escolhe no checkout,
-- aprovação da entrada pelo gestor, descrição da cobrança, encontros do contrato (liberação progressiva) e % do consultor.

ALTER TABLE pp_pedidos DROP CONSTRAINT IF EXISTS pp_pedidos_forma_check;
ALTER TABLE pp_pedidos ADD CONSTRAINT pp_pedidos_forma_check CHECK (forma IN ('avista','hibrido','playparcela','recorrente','semanal','personalizado'));

ALTER TABLE pp_pedidos
  ADD COLUMN opcoes jsonb,                                  -- [{id, rotulo, recomendada, blocos, parcelas}] — o cliente escolhe uma
  ADD COLUMN opcao_escolhida text,
  ADD COLUMN aprovacao jsonb NOT NULL DEFAULT '{}',         -- {status, motivos, codigo, enviados[], decidido_por, decidido_em, depois{mostrar,whatsapp}}
  ADD COLUMN encontros int CHECK (encontros BETWEEN 1 AND 60), -- encontros do contrato: liberação progressiva pelo valor pago
  ADD COLUMN consultor_pct numeric(5,2) CHECK (consultor_pct BETWEEN 0 AND 100);

ALTER TABLE pp_cobrancas ADD COLUMN descricao text;
CREATE INDEX pp_cobrancas_pago_em ON pp_cobrancas (pago_em DESC) WHERE status = 'pago';
CREATE INDEX pp_cobrancas_venc ON pp_cobrancas (vencimento);
CREATE INDEX pp_pedidos_aprovacao ON pp_pedidos ((aprovacao->>'status')) WHERE aprovacao->>'status' = 'aguardando';
