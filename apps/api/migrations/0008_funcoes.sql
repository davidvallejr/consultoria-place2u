-- Equipe: CONSULTOR (atende o cliente: reuniões, cota, link) × ESPECIALISTA (resolve problemas e treina consultores).
ALTER TABLE especialistas ADD COLUMN funcao text NOT NULL DEFAULT 'consultor' CHECK (funcao IN ('consultor','especialista'));
-- novos tipos: escalação (consultor pede horário do especialista por um contrato) e treinamento (especialista treina consultores)
ALTER TABLE eventos DROP CONSTRAINT eventos_tipo_check;
ALTER TABLE eventos ADD CONSTRAINT eventos_tipo_check CHECK (tipo IN ('reuniao_cliente','gravacao','encontro_consultoria','assessoria','interno','pessoal','escalacao','treinamento'));
-- outros membros da equipe no evento (escalação: o consultor; treinamento: os consultores). O evento aparece na linha de cada um.
ALTER TABLE eventos ADD COLUMN participantes uuid[] NOT NULL DEFAULT '{}';
CREATE INDEX eventos_participantes_idx ON eventos USING gin (participantes);
