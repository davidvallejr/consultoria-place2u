-- Confirmação do cliente (como no Google Agenda: sem resposta = chip vazado/opaco). Vem do link do cliente ou do responseStatus do convidado no Google.
ALTER TABLE eventos ADD COLUMN confirmacao text NOT NULL DEFAULT 'pendente' CHECK (confirmacao IN ('pendente','confirmado','recusado'));
UPDATE eventos SET confirmacao = 'confirmado' WHERE origem = 'cliente' OR status = 'realizado';
