-- Termômetro da call: leitura da IA sobre a transcrição (vendendo / neutro / perdendo), sinais e riscos.
ALTER TABLE planos ADD COLUMN termometro jsonb;
