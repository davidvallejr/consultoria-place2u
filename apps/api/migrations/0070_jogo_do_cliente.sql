-- O jogo do cliente: o personagem (como é o negócio dele), a trilha que saiu disso e quem conferiu a estratégia.
CREATE TABLE jogos (
  contrato_id uuid PRIMARY KEY REFERENCES contratos(id) ON DELETE CASCADE,
  personagem jsonb NOT NULL,
  inicio text NOT NULL,                             -- etapa em que ele entrou
  aberta_ate text NOT NULL,                         -- última etapa aberta: só avança
  trilha jsonb NOT NULL DEFAULT '[]'::jsonb,        -- [{treino_id, fase, titulo, frente}]
  comecadas text[] NOT NULL DEFAULT '{}',           -- missões da trilha que já viraram tarefa
  fora text[] NOT NULL DEFAULT '{}',                -- missões que o consultor tirou
  validacao text NOT NULL DEFAULT 'montando' CHECK (validacao IN ('montando', 'pedida', 'validada')),
  apoio_id uuid REFERENCES especialistas(id) ON DELETE SET NULL,   -- especialista que ajuda a estruturar e confere
  validada_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  validada_em timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX jogos_apoio ON jogos (apoio_id) WHERE apoio_id IS NOT NULL;

-- Como foi a semana, na palavra do cliente: uma resposta por contrato e semana (a segunda-feira dela).
CREATE TABLE jogo_semanas (
  contrato_id uuid NOT NULL REFERENCES contratos(id) ON DELETE CASCADE,
  semana date NOT NULL,
  nota smallint NOT NULL CHECK (nota BETWEEN 1 AND 5),
  comentario text,
  quem text NOT NULL,
  nome text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (contrato_id, semana),
  CHECK (nota = 5 OR length(btrim(coalesce(comentario, ''))) >= 5)
);
