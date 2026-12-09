-- Desenvolvimento das pessoas (painel do supervisor, vindo do "Painel Squad ML"): o foco é o prestador, não o canal.
-- Perfil: DISC, status de desenvolvimento, entrada, aniversário, capacidade por tipo de contrato, mentor e prontidão para consultor.
ALTER TABLE especialistas
  ADD COLUMN disc jsonb,                                   -- {"D":45,"I":20,"S":15,"C":20}
  ADD COLUMN status_dev text CHECK (status_dev IN ('potencia','desenvolvimento','atencao')),
  ADD COLUMN data_entrada date,
  ADD COLUMN aniversario text CHECK (aniversario ~ '^\d{2}/\d{2}$'), -- DD/MM
  ADD COLUMN capacidade_consultoria int CHECK (capacidade_consultoria BETWEEN 0 AND 500),
  ADD COLUMN capacidade_assessoria int CHECK (capacidade_assessoria BETWEEN 0 AND 500),
  ADD COLUMN mentor_id uuid REFERENCES especialistas(id) ON DELETE SET NULL,
  ADD COLUMN interesse_consultor boolean NOT NULL DEFAULT false,
  ADD COLUMN prontidao jsonb NOT NULL DEFAULT '{}',      -- {"Comunicação":"domina"|"desenvolvimento"|"precisa", ...}
  ADD COLUMN matriz text;                                -- qual matriz de competências a avalia (vazio = a do cargo)

-- Matriz de competências configurável: cada competência pertence a uma matriz (Consultor, Analista, ou qualquer outra que o time criar).
CREATE TABLE competencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  matriz text NOT NULL,
  ordem int NOT NULL DEFAULT 0,
  ativa boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);
-- Avaliação 1–5 com histórico: a nota atual é a última; a evolução é a série.
CREATE TABLE avaliacoes_competencia (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  especialista_id uuid NOT NULL REFERENCES especialistas(id) ON DELETE CASCADE,
  competencia_id uuid NOT NULL REFERENCES competencias(id) ON DELETE CASCADE,
  nota int NOT NULL CHECK (nota BETWEEN 1 AND 5),
  em date NOT NULL DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date,
  avaliado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON avaliacoes_competencia (especialista_id, competencia_id, em DESC);

-- 1:1, feedback e reconhecimento: o que aconteceu, o que foi combinado e quando conferir (retroalimentação).
CREATE TABLE registros_dev (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  especialista_id uuid NOT NULL REFERENCES especialistas(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('um_a_um','feedback','reconhecimento')),
  data date NOT NULL DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date,
  situacao text NOT NULL,
  traco_disc text CHECK (traco_disc IN ('D','I','S','C')),
  feedback text,
  combinado text,
  reavaliar_em date,
  evolucao text,
  reavaliado_em date,
  autor_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON registros_dev (especialista_id, data DESC);

-- matrizes iniciais do Painel Squad ML (v3); editáveis em Gestão › Desenvolvimento
INSERT INTO competencias (nome, matriz, ordem) VALUES
  ('Comunicação',            'Consultor', 1),
  ('Organização',            'Consultor', 2),
  ('Direcionamento',         'Consultor', 3),
  ('Análise de contas',      'Consultor', 4),
  ('Análise de dados',       'Consultor', 5),
  ('Resolução de problemas', 'Consultor', 6),
  ('Comprometimento',        'Consultor', 7),
  ('Edição de fotos',        'Analista', 11),
  ('SEO',                    'Analista', 12),
  ('Cumprimento de prazo',   'Analista', 13),
  ('Organização',            'Analista', 14),
  ('Otimização com IA',      'Analista', 15),
  ('Comprometimento',        'Analista', 16);
