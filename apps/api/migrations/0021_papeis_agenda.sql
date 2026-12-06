-- Papéis do painel como a Place2u trabalha:
--   admin = diretor executivo (vê e edita tudo, configura) · head = head operacional (vê e edita a agenda de todos)
--   especialista = consultor/analista (edita só a própria agenda; vê as outras como ocupado) · marketing = analista de marketing
--   (marca gravações e reuniões internas na agenda de qualquer um) · cliente = só o próprio contrato
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_papel_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_papel_check CHECK (papel IN ('admin','head','especialista','marketing','cliente'));
-- Cada pessoa pluga a própria agenda Google (OAuth): refresh token por pessoa, para contas fora do Workspace (gmail.com)
ALTER TABLE especialistas ADD COLUMN google_oauth jsonb, ADD COLUMN google_oauth_em timestamptz;
