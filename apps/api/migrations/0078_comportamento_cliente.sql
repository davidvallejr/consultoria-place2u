-- Leitura de comportamento do cliente (domain/comportamento.ts). A leitura é calculada na hora; aqui fica só o que uma pessoa registra.
-- Jeitos de conduzir: cada um com a evidência, quem anotou e quando. Sai quando deixa de valer.
CREATE TABLE cliente_tendencias (
  cliente_id uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  tendencia text NOT NULL,
  evidencia text NOT NULL,
  por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  por_nome text NOT NULL,
  em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cliente_id, tendencia)
);
-- O que foi feito com a leitura e se ajudou, com a leitura como estava na hora.
CREATE TABLE cliente_intervencoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  hipotese text NOT NULL,
  acertou boolean NOT NULL,
  feito text NOT NULL,
  resposta text,
  ajudou boolean,
  leitura jsonb NOT NULL,
  por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  por_nome text NOT NULL,
  em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cliente_intervencoes_cliente ON cliente_intervencoes (cliente_id, em DESC);
