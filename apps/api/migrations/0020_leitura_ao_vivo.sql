-- Copiloto ao vivo: a última leitura do termômetro da reunião em andamento fica no evento, para o gestor ver no Início
-- e o Chico avisar quando a reunião está esfriando — sem esperar o "Encerrar".
ALTER TABLE eventos ADD COLUMN leitura_ao_vivo jsonb, ADD COLUMN leitura_em timestamptz;
