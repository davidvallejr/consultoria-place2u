-- Agenda de fora pode ser de TRABALHO: os compromissos entram com o título (mesmo sem convidado nem link de vídeo).
-- Desligado = agenda pessoal: só o que é claramente reunião aparece com título; o resto fica "Ocupado".
ALTER TABLE agendas_externas ADD COLUMN IF NOT EXISTS trabalho boolean NOT NULL DEFAULT false;
