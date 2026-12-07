-- Aulas e cursos: um curso tem módulos; cada aula é um treino da biblioteca (o conteúdo em blocos mora em treinos.blocos).
-- Acesso: curso publicado + (incluso em todo contrato ativo  OU  liberado avulso para o cliente — a "venda", sem gateway por enquanto).
CREATE TABLE cursos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo text NOT NULL,
  descricao text,
  capa_url text,
  publicado boolean NOT NULL DEFAULT false,
  incluso_no_contrato boolean NOT NULL DEFAULT true,
  ordem integer NOT NULL DEFAULT 0,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE curso_modulos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  curso_id uuid NOT NULL REFERENCES cursos(id) ON DELETE CASCADE,
  titulo text NOT NULL,
  ordem integer NOT NULL DEFAULT 0
);
CREATE INDEX curso_modulos_curso_idx ON curso_modulos (curso_id, ordem);
CREATE TABLE curso_aulas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  modulo_id uuid NOT NULL REFERENCES curso_modulos(id) ON DELETE CASCADE,
  treino_id text NOT NULL REFERENCES treinos(id) ON DELETE CASCADE,
  ordem integer NOT NULL DEFAULT 0,
  UNIQUE (modulo_id, treino_id)
);
CREATE TABLE curso_acessos (
  curso_id uuid NOT NULL REFERENCES cursos(id) ON DELETE CASCADE,
  cliente_id uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  liberado_em timestamptz NOT NULL DEFAULT now(),
  liberado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  PRIMARY KEY (curso_id, cliente_id)
);
CREATE TABLE curso_progresso (
  cliente_id uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  aula_id uuid NOT NULL REFERENCES curso_aulas(id) ON DELETE CASCADE,
  concluida_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cliente_id, aula_id)
);

