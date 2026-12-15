-- Central de atendimento: o grupo tem tipo (cliente, comunidade, interno, teste). Comunidade e interno não se ligam a um cliente só.
ALTER TABLE whatsapp_grupos ADD COLUMN tipo text NOT NULL DEFAULT 'cliente' CHECK (tipo IN ('cliente', 'comunidade', 'interno', 'teste'));
UPDATE whatsapp_grupos SET tipo = 'comunidade' WHERE nome ILIKE 'comunidade%' AND cliente_id IS NULL;
UPDATE whatsapp_grupos SET tipo = 'teste' WHERE nome ILIKE 'teste' AND cliente_id IS NULL;
-- mensagens enviadas pela central: quem da equipe escreveu
ALTER TABLE mensagens_grupo ADD COLUMN autor_usuario uuid REFERENCES usuarios(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS mensagens_grupo_grupo_em ON mensagens_grupo (grupo_jid, recebida_em DESC);
