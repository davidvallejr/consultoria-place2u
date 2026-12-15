-- Central de Decisões: o pedido, a análise como estava na hora e o que uma pessoa decidiu (regras em domain/decisoes.ts).
-- Esta tabela só registra. Nada aqui altera contrato, cobrança ou agenda.
CREATE TABLE decisoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('cancelamento','renegociacao','suspensao','escopo','responsavel','outro')),
  titulo text NOT NULL,
  cliente_id uuid REFERENCES clientes(id) ON DELETE CASCADE,
  contrato_id uuid REFERENCES contratos(id) ON DELETE SET NULL,
  motivo text CHECK (motivo IN ('resultados','financeira','falha_nossa','baixa_execucao','expectativa','relacionamento','definitiva')),
  relato text NOT NULL,
  analise jsonb NOT NULL,
  leitura_ia jsonb,
  prazo date NOT NULL,
  status text NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','revisao','aprovada','modificada','rejeitada')),
  escolhida text,                              -- a alternativa que valeu (a chave) ou a ação escrita por quem decidiu
  historico jsonb NOT NULL DEFAULT '[]',       -- [{acao, texto, por, em}]: decisão e justificativa, complemento, resultado
  resultado text,
  funcionou boolean,
  por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  por_nome text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  decidido_nome text,
  decidido_em timestamptz,
  CHECK (tipo <> 'cancelamento' OR (cliente_id IS NOT NULL AND motivo IS NOT NULL))
);
CREATE INDEX decisoes_status ON decisoes (status, prazo);
CREATE INDEX decisoes_precedentes ON decisoes (tipo, motivo, decidido_em DESC) WHERE decidido_em IS NOT NULL;
-- um pedido de cancelamento em aberto por cliente
CREATE UNIQUE INDEX decisoes_cancelamento_aberto ON decisoes (cliente_id) WHERE tipo = 'cancelamento' AND status IN ('aberta','revisao');
