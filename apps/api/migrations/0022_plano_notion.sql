-- Plano estilo Notion: cada tarefa é uma página (blocos de texto, título, passo, imagem, vídeo, link, aviso) + checklist (passos),
-- coluna de Kanban (andamento), reunião onde nasceu e a trilha de provas (append-only, encadeada por hash, por contrato).
ALTER TABLE tarefas ADD COLUMN blocos jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN andamento text NOT NULL DEFAULT 'a_fazer' CHECK (andamento IN ('a_fazer','fazendo','revisar')),
  ADD COLUMN evento_id uuid REFERENCES eventos(id) ON DELETE SET NULL;
CREATE INDEX tarefas_evento_idx ON tarefas (evento_id) WHERE evento_id IS NOT NULL;
ALTER TABLE treinos ADD COLUMN blocos jsonb NOT NULL DEFAULT '[]';

-- Prova: quem orientou, o que foi enviado, quando o cliente viu, o que marcou e como o consultor revisou no encontro.
CREATE TABLE tarefa_registros (
  id bigserial PRIMARY KEY,
  contrato_id uuid NOT NULL REFERENCES contratos(id) ON DELETE CASCADE,
  tarefa_id uuid REFERENCES tarefas(id) ON DELETE SET NULL,  -- tarefa apagada não apaga a prova
  seq integer NOT NULL,
  tipo text NOT NULL,                  -- criada, conteudo, orientacao_enviada, vista, passo, concluida, reaberta, revisada
  por_tipo text NOT NULL CHECK (por_tipo IN ('consultor','cliente','sistema')),
  por_nome text,
  evento_id uuid,
  em text NOT NULL,                    -- ISO exato usado no hash
  dados jsonb NOT NULL DEFAULT '{}',   -- inclui tarefa_id e título no momento (entram no hash)
  hash_anterior text NOT NULL,
  hash text NOT NULL,
  UNIQUE (contrato_id, seq)
);
CREATE INDEX tarefa_registros_tarefa_idx ON tarefa_registros (tarefa_id, seq);
CREATE OR REPLACE FUNCTION tarefa_registros_imutavel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- só o ON DELETE SET NULL da tarefa pode mexer (zera tarefa_id; o hash não usa a coluna)
  IF TG_OP = 'UPDATE' AND NEW.tarefa_id IS NULL AND OLD.tarefa_id IS NOT NULL
     AND NEW.hash = OLD.hash AND NEW.dados = OLD.dados AND NEW.seq = OLD.seq AND NEW.em = OLD.em AND NEW.tipo = OLD.tipo THEN RETURN NEW; END IF;
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM contratos WHERE id = OLD.contrato_id) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'trilha de provas é somente inclusão';
END $$;
CREATE TRIGGER tarefa_registros_imutavel BEFORE UPDATE OR DELETE ON tarefa_registros FOR EACH ROW EXECUTE FUNCTION tarefa_registros_imutavel();

-- envio da fila sabe a que contrato/tarefas se refere (vira registro "orientacao_enviada" quando sai)
ALTER TABLE fila ADD COLUMN ref jsonb;
