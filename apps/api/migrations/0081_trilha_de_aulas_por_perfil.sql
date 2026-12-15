-- Trilha de aulas pelo perfil: para quem cada aula serve (a IA marca, a equipe corrige) e os ajustes do consultor por cliente.
CREATE TABLE aula_marcas (
  treino_id text PRIMARY KEY REFERENCES treinos(id) ON DELETE CASCADE,
  canais text[] NOT NULL DEFAULT '{}',     -- ML, SHO, AMZ, TTK; vazio = qualquer canal
  bases text[] NOT NULL DEFAULT '{}',      -- casa, loja, distribuidora, fabrica; vazio = todos
  momentos text[] NOT NULL DEFAULT '{}',   -- zero, comecando, vende; vazio = todos
  nivel text CHECK (nivel IN ('basico', 'intermediario', 'avancado')),
  origem text NOT NULL CHECK (origem IN ('ia', 'equipe')),
  marcado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE trilha_aulas_ajustes (
  cliente_id uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  treino_id text NOT NULL REFERENCES treinos(id) ON DELETE CASCADE,
  acao text NOT NULL CHECK (acao IN ('tirar', 'por')),
  por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cliente_id, treino_id)
);
