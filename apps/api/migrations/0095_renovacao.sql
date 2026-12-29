-- Renovação: o que a equipe registra na ficha durante todo o contrato (problemas da operação e benefícios que o cliente precisa ou
-- gostaria), os avisos de 60, 30 e 15 dias que já saíram e o fim do WhatsApp automático de renovação. O cliente não vê nada disto.
CREATE TABLE renovacao_registros (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('problema','precisa','gostaria')),
  texto text NOT NULL CHECK (length(btrim(texto)) >= 5),
  tem_custo boolean NOT NULL DEFAULT false,
  decisao_id uuid REFERENCES decisoes(id) ON DELETE SET NULL, -- benefício com custo só é oferecido depois de aprovado aqui
  por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  por_nome text NOT NULL,
  em timestamptz NOT NULL DEFAULT now(),
  encerrado_em timestamptz, -- resolvido, entregue ou não vale mais: sai do kit, fica no histórico
  encerrado_por text,
  CHECK (NOT tem_custo OR tipo <> 'problema')
);
CREATE INDEX renovacao_registros_cliente ON renovacao_registros (cliente_id, em DESC);

-- um aviso por contrato, prazo e data de fim: contrato renovado (fim novo) volta a avisar no próximo ciclo
CREATE TABLE renovacao_avisos (
  contrato_id uuid NOT NULL REFERENCES contratos(id) ON DELETE CASCADE,
  marco text NOT NULL CHECK (marco IN ('preparar','conversar','decidir','vencido')),
  fim date NOT NULL,
  em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (contrato_id, marco, fim)
);

-- decisão da diretoria (23/12/2026): renovação sem WhatsApp automático
UPDATE automacoes SET ativo = false WHERE evento = 'contrato.renovacao';
