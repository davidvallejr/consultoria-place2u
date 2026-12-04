-- Rituais recorrentes da equipe (treinamento de consultores, formação, reunião entre times, 1:1): o sistema gera os
-- compromissos sozinho para as próximas semanas, na agenda do dono e de cada participante.
CREATE TABLE rituais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('treinamento','interno','encontro_consultoria','gravacao')),
  dono_id uuid NOT NULL REFERENCES especialistas(id),      -- quem conduz (líder/especialista): fica na agenda dele
  participantes uuid[] NOT NULL DEFAULT '{}',              -- quem participa: aparece na agenda de cada um
  dia_semana integer NOT NULL CHECK (dia_semana BETWEEN 0 AND 6), -- 0 = domingo
  hora text NOT NULL,                                       -- "HH:mm" (São Paulo)
  duracao_min integer NOT NULL DEFAULT 60,
  periodicidade text NOT NULL DEFAULT 'semanal' CHECK (periodicidade IN ('semanal','quinzenal','mensal')),
  semanas_a_frente integer NOT NULL DEFAULT 6,
  descricao text,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE eventos ADD COLUMN ritual_id uuid REFERENCES rituais(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX eventos_ritual_idx ON eventos (ritual_id, inicio) WHERE ritual_id IS NOT NULL;
