-- Checklist de entregáveis criado na sala (cliente e equipe), ao vivo.
ALTER TABLE eventos ADD COLUMN IF NOT EXISTS entregaveis jsonb;
