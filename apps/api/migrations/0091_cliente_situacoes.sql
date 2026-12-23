-- Situação do cliente marcada pela equipe (consultor, CS, head): vale 14 dias por cima da leitura do sistema, sempre com motivo.
-- Cada mudança é uma linha: o histórico nunca é reescrito. O cliente não vê.
CREATE TABLE cliente_situacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  cor text NOT NULL CHECK (cor IN ('verde','amarelo','vermelho')),
  motivo text NOT NULL CHECK (length(btrim(motivo)) >= 5),
  proxima_acao text,
  leitura text NOT NULL CHECK (leitura IN ('verde','amarelo','vermelho')), -- o que o sistema dizia na hora
  por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  por_nome text NOT NULL,
  em timestamptz NOT NULL DEFAULT now(),
  vale_ate date NOT NULL,
  encerrada_em timestamptz -- alguém voltou para a leitura do sistema antes do prazo
);
CREATE INDEX cliente_situacoes_atual ON cliente_situacoes (cliente_id, em DESC);
