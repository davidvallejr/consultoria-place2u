-- Permissões por perfil: financeiro, administrativo e prestador PJ avulso (login só para as próprias notas).
-- A tabela perfil × área fica em packages/domain/src/permissoes.ts.
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_papel_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_papel_check CHECK (papel IN ('admin','head','especialista','marketing','cliente','closer','financeiro','administrativo','prestador'));
