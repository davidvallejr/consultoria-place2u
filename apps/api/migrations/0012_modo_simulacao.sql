-- Como no Litoral: as automações nascem em MODO SIMULAÇÃO (tudo vai para a fila e fica registrado, nada sai) até o gestor ligar o envio real.
ALTER TABLE fila DROP CONSTRAINT fila_status_check;
ALTER TABLE fila ADD CONSTRAINT fila_status_check CHECK (status IN ('agendado','enviado','simulado','erro','cancelado'));
INSERT INTO config (chave, valor) VALUES ('automacoes_modo', '"simulacao"') ON CONFLICT (chave) DO NOTHING;
