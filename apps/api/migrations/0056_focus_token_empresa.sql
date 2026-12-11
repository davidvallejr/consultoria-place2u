-- Focus NFe: cada empresa cadastrada no gateway ganha um token próprio para emitir (cifrado com a chave do cofre)
ALTER TABLE pj_prestadores ADD COLUMN IF NOT EXISTS gateway_token text;
