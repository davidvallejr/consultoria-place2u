-- Dados que o cliente preenche no checkout: aviso no canal Aquisição do Discord pela mesma fila das integrações.
ALTER TABLE integracoes_fila DROP CONSTRAINT IF EXISTS integracoes_fila_alvo_check;
ALTER TABLE integracoes_fila ADD CONSTRAINT integracoes_fila_alvo_check CHECK (alvo IN ('crm','contaazul','discord'));
