-- Conversa interna da equipe (docs/comunicacao-interna.md): uma conversa por cliente (não por marketplace) e alguns
-- assuntos fixos. Pedido = mensagem com dono e prazo. O cliente nunca lê esta tabela.
CREATE TABLE canal_mensagens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid REFERENCES clientes(id) ON DELETE CASCADE,
  assunto text,                                   -- geral | vendas | tecnico | administrativo (packages/domain/src/canais.ts)
  autor_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  autor_nome text NOT NULL,                       -- o nome fica mesmo se o login for apagado
  tipo text NOT NULL DEFAULT 'mensagem' CHECK (tipo IN ('mensagem','pedido','decisao')),
  texto text NOT NULL CHECK (length(texto) BETWEEN 1 AND 4000),
  dono_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  prazo timestamptz,
  resposta text,
  resolvido_em timestamptz,
  resolvido_por text,
  cobrado smallint NOT NULL DEFAULT 0,            -- 1 = venceu, dono e autor avisados · 2 = gestão avisada
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(cliente_id, assunto) = 1),
  CHECK ((tipo = 'pedido') = (prazo IS NOT NULL))
);
CREATE INDEX canal_mensagens_cliente ON canal_mensagens (cliente_id, criado_em DESC) WHERE cliente_id IS NOT NULL;
CREATE INDEX canal_mensagens_assunto ON canal_mensagens (assunto, criado_em DESC) WHERE assunto IS NOT NULL;
CREATE INDEX canal_pedidos_abertos ON canal_mensagens (prazo) WHERE tipo = 'pedido' AND resolvido_em IS NULL;

CREATE TABLE canal_leituras (
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  canal text NOT NULL,                            -- id do cliente ou o assunto
  lido_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, canal)
);
