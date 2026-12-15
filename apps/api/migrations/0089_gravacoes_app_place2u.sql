-- Gravações arquivadas pelo APP Place2u no Drive: o sistema avisa, o APP baixa o áudio por um link assinado,
-- sobe na pasta certa e devolve o id do arquivo. drive_status acompanha o caminho; local_apagado_em = cópia do servidor removida.
ALTER TABLE gravacoes
  ADD COLUMN drive_status text CHECK (drive_status IN ('pendente', 'enviado', 'confirmado', 'falhou')),
  ADD COLUMN drive_tentativas int NOT NULL DEFAULT 0,
  ADD COLUMN drive_erro text,
  ADD COLUMN drive_pedido_em timestamptz,
  ADD COLUMN drive_confirmado_em timestamptz,
  ADD COLUMN local_apagado_em timestamptz;
CREATE INDEX IF NOT EXISTS gravacoes_drive_status ON gravacoes (drive_status) WHERE drive_status IN ('pendente', 'enviado', 'falhou');
