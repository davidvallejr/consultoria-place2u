-- Plano construído ao vivo na sala (5W2H, próximo passo × próxima etapa, entregas/deveres/aprovado/não aprovado),
-- com a confirmação dos dois lados. Vai para o painel do cliente (por reunião) e para o acompanhamento do contrato.
ALTER TABLE eventos ADD COLUMN IF NOT EXISTS plano_vivo jsonb;
