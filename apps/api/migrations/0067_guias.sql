-- Guia de cada tela: quantos acessos a pessoa já teve com ele e se pediu para parar (regra em packages/domain/src/guia.ts).
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS guias jsonb NOT NULL DEFAULT '{}'::jsonb;
