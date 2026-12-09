-- Contrato vira checklist de entregáveis (PR-02 de docs/processos-had.md).
-- Cada linha vendida com quantidade e período; cada entrega registrada (com link, quando tiver) conta no feito/combinado.
-- Reuniões não entram aqui: contam pela agenda (contratos.reunioes_por_mes).
CREATE TABLE IF NOT EXISTS contrato_entregaveis (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contrato_id uuid NOT NULL REFERENCES contratos(id) ON DELETE CASCADE,
  titulo text NOT NULL,
  quantidade integer NOT NULL DEFAULT 1 CHECK (quantidade > 0),
  periodo text NOT NULL DEFAULT 'contrato' CHECK (periodo IN ('mes','contrato')),
  ordem integer NOT NULL DEFAULT 0,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS contrato_entregaveis_contrato ON contrato_entregaveis (contrato_id);

CREATE TABLE IF NOT EXISTS entregas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entregavel_id uuid NOT NULL REFERENCES contrato_entregaveis(id) ON DELETE CASCADE,
  feito_em timestamptz NOT NULL DEFAULT now(),
  quantidade integer NOT NULL DEFAULT 1 CHECK (quantidade > 0), -- "3 cadastros" numa entrega só
  por text,
  nota text,
  link text
);
CREATE INDEX IF NOT EXISTS entregas_entregavel ON entregas (entregavel_id, feito_em);

-- a lista nasce das linhas de entregaveis_padrao uma vez (contratos antigos: na primeira vez que alguém abre)
ALTER TABLE contratos ADD COLUMN IF NOT EXISTS entregaveis_lidos_em timestamptz;
-- renovação com pendência do contrato anterior: o acordo por escrito fica aqui
ALTER TABLE contratos ADD COLUMN IF NOT EXISTS pendencias_acordadas text;
