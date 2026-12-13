-- Aula-chave: destaque para todo mundo que pode ver o conteúdo (gestão e quem coordena o setor marcam).
-- Favorito: a estrela de cada pessoa. O resto fica na biblioteca.
ALTER TABLE treinos ADD COLUMN chave boolean NOT NULL DEFAULT false;
CREATE TABLE treino_favoritos (
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  treino_id text NOT NULL REFERENCES treinos(id) ON DELETE CASCADE,
  em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, treino_id)
);
