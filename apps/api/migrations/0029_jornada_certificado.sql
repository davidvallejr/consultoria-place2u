-- Jornada do cliente (área de membros personalizada pelo consultor) e certificado da consultoria.
-- A jornada é calculada: as tarefas do cliente entram sempre; esta tabela guarda as aulas fixadas e os ajustes do consultor
-- (etapa, ordem, obrigatório × recomendado, reunião em que foi abordado, motivo).
CREATE TABLE jornada_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contrato_id uuid NOT NULL REFERENCES contratos(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('tarefa','aula')),
  tarefa_id uuid REFERENCES tarefas(id) ON DELETE CASCADE,
  aula_id uuid REFERENCES curso_aulas(id) ON DELETE CASCADE,
  fase text,
  ordem int NOT NULL DEFAULT 0,
  obrigatorio boolean NOT NULL DEFAULT true,
  evento_id uuid REFERENCES eventos(id) ON DELETE SET NULL,
  motivo text,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK ((tipo = 'tarefa') = (tarefa_id IS NOT NULL) AND (tipo = 'aula') = (aula_id IS NOT NULL)),
  UNIQUE (contrato_id, tarefa_id),
  UNIQUE (contrato_id, aula_id)
);

-- escola (como na Kiwify): seção e pôster vertical por curso
ALTER TABLE cursos ADD COLUMN secao text, ADD COLUMN capa_vertical_url text;

-- certificado de conclusão da consultoria: um por contrato (reemitir troca o código); os dados ficam congelados com hash
CREATE TABLE certificados (
  codigo text PRIMARY KEY,
  contrato_id uuid NOT NULL UNIQUE REFERENCES contratos(id) ON DELETE CASCADE,
  dados jsonb NOT NULL,
  hash text NOT NULL,
  emitido_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  emitido_em timestamptz NOT NULL DEFAULT now(),
  motivo_excecao text
);
