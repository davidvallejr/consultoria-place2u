-- Agenda individual por iCal:
--  1) cada profissional tem um link secreto (.ics) da PRÓPRIA agenda para assinar no Google/Apple/Outlook;
--  2) cada profissional cola links iCal de OUTRAS agendas dele: o que estiver ocupado lá bloqueia o agendador aqui.
ALTER TABLE especialistas ADD COLUMN IF NOT EXISTS ical_token text UNIQUE DEFAULT novo_token(32);
UPDATE especialistas SET ical_token = novo_token(32) WHERE ical_token IS NULL;
ALTER TABLE especialistas ALTER COLUMN ical_token SET NOT NULL;

CREATE TABLE IF NOT EXISTS agendas_externas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  especialista_id uuid NOT NULL REFERENCES especialistas(id) ON DELETE CASCADE,
  nome text NOT NULL,
  url_cifrada text NOT NULL,          -- a URL do iCal é segredo (tem a chave da agenda): AES-GCM com data/segredo.key
  url_mascara text NOT NULL,          -- o que a tela mostra
  ativo boolean NOT NULL DEFAULT true,
  lida_em timestamptz,
  erro text,
  erros_seguidos int NOT NULL DEFAULT 0,
  ocupados int NOT NULL DEFAULT 0,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS agendas_externas_pessoa ON agendas_externas (especialista_id);

-- só os intervalos (sem título nem participantes): é o que o motor de horários precisa
CREATE TABLE IF NOT EXISTS agendas_externas_ocupados (
  agenda_id uuid NOT NULL REFERENCES agendas_externas(id) ON DELETE CASCADE,
  especialista_id uuid NOT NULL REFERENCES especialistas(id) ON DELETE CASCADE,
  uid text NOT NULL,
  inicio timestamptz NOT NULL,
  fim timestamptz NOT NULL,
  PRIMARY KEY (agenda_id, uid)
);
CREATE INDEX IF NOT EXISTS agendas_externas_ocupados_pessoa ON agendas_externas_ocupados (especialista_id, inicio);
