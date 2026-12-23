-- Status do parceiro com cinco níveis (as três chaves antigas ficam; entram "completa" e "operacional"), para que dá para contar
-- com cada um, e o início do contrato que o próprio parceiro informa e a liderança confirma.
ALTER TABLE especialistas DROP CONSTRAINT IF EXISTS especialistas_status_dev_check;
ALTER TABLE especialistas
  ADD CONSTRAINT especialistas_status_dev_check CHECK (status_dev IN ('potencia','completa','operacional','desenvolvimento','atencao')),
  ADD COLUMN pode_contar text[] NOT NULL DEFAULT '{}',
  ADD COLUMN inicio_informado date; -- esperando a liderança confirmar; confirmado, vira data_entrada
