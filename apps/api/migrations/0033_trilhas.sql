-- Trilhas de integração: a gestão atribui um curso a uma pessoa, a um setor ou a "todo novato", com prazo.
-- A quem vale é calculado (packages/domain/src/trilhas.ts): quem chega depois ou entra no setor já recebe.
CREATE TABLE curso_atribuicoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  curso_id uuid NOT NULL REFERENCES cursos(id) ON DELETE CASCADE,
  usuario_id uuid REFERENCES usuarios(id) ON DELETE CASCADE,
  setor text,
  todo_novato boolean NOT NULL DEFAULT false,
  obrigatorio boolean NOT NULL DEFAULT true,
  prazo_dias int CHECK (prazo_dias BETWEEN 1 AND 365),
  atribuido_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  em timestamptz NOT NULL DEFAULT now(),
  -- exatamente um destino: a pessoa, o setor ou todo novato
  CHECK ((usuario_id IS NOT NULL)::int + (setor IS NOT NULL)::int + todo_novato::int = 1)
);
CREATE INDEX ON curso_atribuicoes (curso_id);

-- Certificado por curso (equipe e cliente), na mesma tabela, página e hash do certificado da consultoria.
ALTER TABLE certificados
  ADD COLUMN tipo text NOT NULL DEFAULT 'consultoria' CHECK (tipo IN ('consultoria','curso')),
  ADD COLUMN curso_id uuid REFERENCES cursos(id) ON DELETE CASCADE,
  ADD COLUMN usuario_id uuid REFERENCES usuarios(id) ON DELETE CASCADE,
  ADD COLUMN cliente_id uuid REFERENCES clientes(id) ON DELETE CASCADE,
  ALTER COLUMN contrato_id DROP NOT NULL,
  DROP CONSTRAINT certificados_contrato_id_key,
  ADD CHECK (CASE tipo WHEN 'consultoria' THEN contrato_id IS NOT NULL ELSE curso_id IS NOT NULL AND (usuario_id IS NOT NULL) <> (cliente_id IS NOT NULL) END);
CREATE UNIQUE INDEX certificados_consultoria_uq ON certificados (contrato_id) WHERE tipo = 'consultoria';
CREATE UNIQUE INDEX certificados_curso_usuario_uq ON certificados (curso_id, usuario_id) WHERE tipo = 'curso' AND usuario_id IS NOT NULL;
CREATE UNIQUE INDEX certificados_curso_cliente_uq ON certificados (curso_id, cliente_id) WHERE tipo = 'curso' AND cliente_id IS NOT NULL;
