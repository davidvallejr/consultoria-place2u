-- Datas importantes em três alcances: da empresa (todos veem), da equipe (quem está ligado) e pessoal (a pessoa e a liderança).
-- As que já existem continuam da empresa.
ALTER TABLE datas_importantes
  ADD COLUMN alcance text NOT NULL DEFAULT 'empresa' CHECK (alcance IN ('empresa','equipe','pessoal')),
  ADD COLUMN dono_id uuid REFERENCES especialistas(id) ON DELETE CASCADE,  -- de quem é (só pessoal)
  ADD COLUMN reservada boolean NOT NULL DEFAULT false,                     -- a liderança vê o dia, não o motivo
  ADD COLUMN hora time,
  ADD COLUMN hora_fim time,
  ADD COLUMN ocupa boolean NOT NULL DEFAULT false,                         -- fecha a agenda: ninguém marca em cima
  ADD COLUMN lembretes smallint[] NOT NULL DEFAULT '{}',                   -- dias antes que tocam o sininho (0 = no dia)
  ADD CONSTRAINT datas_importantes_dono CHECK ((alcance = 'pessoal') = (dono_id IS NOT NULL)),
  ADD CONSTRAINT datas_importantes_horas CHECK (hora_fim IS NULL OR (hora IS NOT NULL AND hora_fim > hora));
-- os tipos passam a viver no código (packages/domain/src/datas.ts)
ALTER TABLE datas_importantes DROP CONSTRAINT IF EXISTS datas_importantes_tipo_check;
ALTER TABLE datas_importantes ADD CONSTRAINT datas_importantes_tipo_check CHECK (tipo ~ '^[a-z_]{2,30}$');
CREATE INDEX datas_importantes_dono_idx ON datas_importantes (dono_id) WHERE dono_id IS NOT NULL;
UPDATE datas_importantes SET tipo = 'festa', cor = '#db2777' WHERE titulo ILIKE 'confraterniza%' AND tipo = 'evento';

-- lembrete já tocado: um por pessoa, ocorrência e antecedência
CREATE TABLE datas_lembretes (
  data_id uuid NOT NULL REFERENCES datas_importantes(id) ON DELETE CASCADE,
  especialista_id uuid NOT NULL REFERENCES especialistas(id) ON DELETE CASCADE,
  ocorrencia date NOT NULL,
  dias_antes smallint NOT NULL,
  enviado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (data_id, especialista_id, ocorrencia, dias_antes)
);
