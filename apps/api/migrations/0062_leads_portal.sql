-- Leads do portal de cursos: em que pé está a conversa com quem se cadastrou sozinho. Não mexe no CRM.
ALTER TABLE alunos ADD COLUMN etapa text NOT NULL DEFAULT 'novo' CHECK (etapa IN ('novo','contato','negociacao','ganho','perdido'));
ALTER TABLE alunos ADD COLUMN anotacao text;
ALTER TABLE alunos ADD COLUMN etapa_em timestamptz;
ALTER TABLE alunos ADD COLUMN etapa_por uuid REFERENCES usuarios(id) ON DELETE SET NULL;
