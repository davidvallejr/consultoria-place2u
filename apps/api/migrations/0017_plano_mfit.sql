-- Plano de ação estilo MFIT: cada tarefa é um "treino" com frente de trabalho, prioridade, checklist de passos e
-- passo a passo em imagens/vídeos (subidos pelo consultor ou links). O cliente marca os passos pelo link dele.
ALTER TABLE tarefas ADD COLUMN passos jsonb NOT NULL DEFAULT '[]',   -- [{"texto": "...", "feito": false}]
  ADD COLUMN frente text,                                            -- Anúncios, Preço & Margem, Logística, Reputação & Atendimento, Marketing & Ads, Promoções, Gestão, Estratégia, Conta
  ADD COLUMN prioridade integer NOT NULL DEFAULT 2 CHECK (prioridade BETWEEN 1 AND 3),  -- 1 alta · 2 normal · 3 baixa
  ADD COLUMN tema_id text;
CREATE TABLE tarefa_midias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tarefa_id uuid NOT NULL REFERENCES tarefas(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('imagem','video','link')),
  url text NOT NULL,
  legenda text,
  ordem integer NOT NULL DEFAULT 0,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tarefa_midias_tarefa_idx ON tarefa_midias (tarefa_id, ordem);
