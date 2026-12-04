-- Avisos por WhatsApp/Discord: telefone do especialista e registro do que já foi enviado (a chave única evita repetir).
ALTER TABLE especialistas ADD COLUMN telefone text;
CREATE TABLE avisos (
  id bigserial PRIMARY KEY,
  chave text NOT NULL,            -- ex.: l24:<evento>, grav:<evento>, atraso:<especialista>:<dia>
  canal text NOT NULL CHECK (canal IN ('whatsapp','discord')),
  destino text NOT NULL,          -- telefone ou 'discord'
  texto text NOT NULL,
  enviado_em timestamptz,
  erro text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (chave, canal, destino)
);
