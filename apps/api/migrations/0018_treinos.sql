-- Biblioteca de treinos (MFIT): modelos reaproveitáveis de tarefa — frente, passos, mídias — aplicados a qualquer contrato.
CREATE TABLE treinos (
  id text PRIMARY KEY,                           -- slug (padrão) ou uuid (criado pela equipe)
  titulo text NOT NULL,
  frente text,
  descricao text,
  passos jsonb NOT NULL DEFAULT '[]',            -- ["texto", ...]
  responsavel text NOT NULL DEFAULT 'cliente' CHECK (responsavel IN ('especialista','cliente','equipe','sistema')),
  prazo_dias integer NOT NULL DEFAULT 7,
  tema_id text,
  canal text,                                    -- ML, SHO, AMZ, TTK ou NULL (todos)
  nivel text CHECK (nivel IN ('iniciante','intermediario','avancado')),
  midias jsonb NOT NULL DEFAULT '[]',            -- [{tipo, url, legenda}]
  padrao boolean NOT NULL DEFAULT false,         -- veio com o sistema (atualizado no boot)
  ativo boolean NOT NULL DEFAULT true,
  usos integer NOT NULL DEFAULT 0,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE tarefas ADD COLUMN treino_id text REFERENCES treinos(id) ON DELETE SET NULL;
