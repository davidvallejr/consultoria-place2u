-- Reuniões Comercial e Growth: com cliente da base OU com lead (contato livre: nome, e-mail, telefone, empresa...) e descrição.
ALTER TABLE eventos DROP CONSTRAINT IF EXISTS eventos_tipo_check;
ALTER TABLE eventos ADD CONSTRAINT eventos_tipo_check CHECK (tipo IN ('reuniao_cliente','gravacao','encontro_consultoria','assessoria','interno','pessoal','escalacao','treinamento','fechamento','comercial','growth'));
ALTER TABLE eventos ADD COLUMN IF NOT EXISTS descricao text;
ALTER TABLE eventos ADD COLUMN IF NOT EXISTS contato jsonb;   -- { nome, email, telefone, empresa, site, origem } do lead/cliente

-- iCal de fora: além do horário, o título, a descrição (o que o SDR escreveu) e o local de cada compromisso
ALTER TABLE agendas_externas_ocupados ADD COLUMN IF NOT EXISTS titulo text;
ALTER TABLE agendas_externas_ocupados ADD COLUMN IF NOT EXISTS descricao text;
ALTER TABLE agendas_externas_ocupados ADD COLUMN IF NOT EXISTS local text;

-- compromisso do Google (iCal) vira evento do sistema com sala PlaceMeet própria; a chave é o UID do iCal por pessoa
ALTER TABLE eventos ADD COLUMN IF NOT EXISTS ical_uid text;
CREATE UNIQUE INDEX IF NOT EXISTS eventos_ical_uid ON eventos (especialista_id, ical_uid) WHERE ical_uid IS NOT NULL;
