-- Comunicação com o cliente separada da entrega: o trabalho feito (relatório, plano, entrega, gravação, reunião) tem o próprio
-- status; aqui fica se o cliente ficou sabendo, por onde, com que texto e o que o WhatsApp confirmou.
CREATE TABLE comunicacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  contrato_id uuid REFERENCES contratos(id) ON DELETE SET NULL,
  tipo text NOT NULL CHECK (tipo IN ('relatorio','plano','entrega','gravacao','reuniao')),
  ref_id uuid NOT NULL,
  -- como o item estava quando a mensagem foi escrita: mudou depois, a tela avisa (e o envio agendado não sai)
  versao text NOT NULL DEFAULT '',
  -- 'grupo:<jid>' ou 'direto' (o número do cadastro, lido na hora de enviar)
  destino text,
  destino_nome text,
  texto text NOT NULL DEFAULT '',
  status text NOT NULL CHECK (status IN ('na_fila','enviando','enviado','falhou','cancelado','dispensado')),
  agendado_para timestamptz NOT NULL DEFAULT now(),
  iniciado_em timestamptz,
  tentativas integer NOT NULL DEFAULT 0,
  erro text,
  wa_id text,
  enviado_em timestamptz,
  entregue_em timestamptz,
  lido_em timestamptz,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_por_nome text,
  criado_em timestamptz NOT NULL DEFAULT now()
);
-- um envio por vez para cada item: dois cliques ou duas pessoas não mandam duas vezes
CREATE UNIQUE INDEX comunicacoes_em_aberto ON comunicacoes (tipo, ref_id) WHERE status IN ('na_fila','enviando');
CREATE INDEX comunicacoes_item ON comunicacoes (tipo, ref_id, criado_em DESC);
CREATE INDEX comunicacoes_cliente ON comunicacoes (cliente_id, criado_em DESC);
CREATE INDEX comunicacoes_fila ON comunicacoes (agendado_para) WHERE status = 'na_fila';
CREATE INDEX comunicacoes_wa ON comunicacoes (wa_id) WHERE wa_id IS NOT NULL;
