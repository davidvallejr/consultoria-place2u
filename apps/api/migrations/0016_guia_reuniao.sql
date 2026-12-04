-- Guia da reunião (absorvido da agenda do Matheus): nível e "onde paramos" do cliente, temas já abordados,
-- anotações do consultor para a reunião, plano com lição de casa / onde paramos / pontos / temas, tarefas para equipe e sistema.
ALTER TABLE clientes ADD COLUMN nivel text CHECK (nivel IN ('iniciante','intermediario','avancado')),
  ADD COLUMN onde_paramos text,
  ADD COLUMN temas_feitos jsonb NOT NULL DEFAULT '{}';   -- {"m07": "2026-12-04"}
ALTER TABLE eventos ADD COLUMN anotacoes text;             -- "lembrar de ensinar a Central de Transmissão"
ALTER TABLE planos ADD COLUMN licao_de_casa jsonb NOT NULL DEFAULT '[]',   -- tarefas do cliente até a próxima reunião
  ADD COLUMN onde_paramos text, ADD COLUMN pontos_positivos jsonb NOT NULL DEFAULT '[]', ADD COLUMN pontos_atencao jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN temas_abordados text[] NOT NULL DEFAULT '{}', ADD COLUMN temas_proxima jsonb NOT NULL DEFAULT '[]';
-- na assessoria parte das tarefas é do nosso time (equipe) ou da automação (sistema)
ALTER TABLE tarefas DROP CONSTRAINT tarefas_responsavel_check;
ALTER TABLE tarefas ADD CONSTRAINT tarefas_responsavel_check CHECK (responsavel IN ('especialista','cliente','equipe','sistema'));
