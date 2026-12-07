-- Modo aluno da equipe (novatos da Place2u): progresso por pessoa da equipe nas aulas, com o mesmo vídeo medido dos clientes.
CREATE TABLE curso_progresso_equipe (
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  aula_id uuid NOT NULL REFERENCES curso_aulas(id) ON DELETE CASCADE,
  concluida_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, aula_id)
);
