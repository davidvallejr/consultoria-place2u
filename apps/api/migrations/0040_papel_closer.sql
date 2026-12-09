-- Closer: entra por login e senha num link próprio (/cobrar) e só gera e acompanha as próprias cobranças do PlacePay.
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_papel_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_papel_check CHECK (papel IN ('admin','head','especialista','marketing','cliente','closer'));
