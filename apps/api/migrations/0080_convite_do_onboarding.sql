-- Venda ganha: primeiro a apresentação da Place2u pedindo para mandar o link; o link só sai quando o cliente responde.
ALTER TABLE onboarding_clientes ADD COLUMN convite_em timestamptz;      -- apresentação enviada
ALTER TABLE onboarding_clientes ADD COLUMN link_em timestamptz;         -- cliente respondeu e o link saiu
ALTER TABLE onboarding_clientes ADD COLUMN convite_cs_em timestamptz;   -- não respondeu (ou disse não): o CS já soube
-- o link vai na hora em que ele responde (mesmo à noite); o texto padrão antigo vira o de "respondeu"
UPDATE automacoes SET respeita_janela = false, nome = 'O link do onboarding, depois que o cliente respondeu (cliente)',
  mensagem = E'Combinado, {{cliente}}! 🎉 Aqui está o seu onboarding: {{link_cliente}}\n\nComece pelo vídeo de 2 minutos que explica como a consultoria funciona. Depois são poucos passos, e cada um fica salvo.'
  WHERE id = 'onboarding_boas_vindas_cliente' AND mensagem LIKE '{{cliente}}, seja bem-vindo(a) à Place2u!%';
