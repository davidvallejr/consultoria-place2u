-- PlacePay: pedidos de pagamento (feitos na reunião de venda ou no painel), as cobranças de cada pedido,
-- a régua de cobrança (estilo Asaas) e o banco de imagens de produtos por categoria (os losangos do checkout).
-- Configuração (chave Pix CNPJ, Mercado Pago, cartão, produtos) fica em config, chave 'placepay'.

CREATE TABLE pp_pedidos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE,
  token text NOT NULL UNIQUE,
  cliente_id uuid REFERENCES clientes(id) ON DELETE SET NULL,
  evento_id uuid REFERENCES eventos(id) ON DELETE SET NULL,
  vendedor_id uuid REFERENCES especialistas(id) ON DELETE SET NULL,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  produto text NOT NULL,
  descricao text,
  total_centavos int NOT NULL CHECK (total_centavos > 0),
  forma text NOT NULL CHECK (forma IN ('avista','hibrido','playparcela','recorrente')),
  confirmacao text NOT NULL DEFAULT 'manual' CHECK (confirmacao IN ('manual','mercadopago')),
  aceita_cartao boolean NOT NULL DEFAULT true,
  cartao_sem_juros_ate int NOT NULL DEFAULT 1 CHECK (cartao_sem_juros_ate BETWEEN 1 AND 12),
  data_limite date,
  nome text NOT NULL,
  telefone text,
  email text,
  documento text,
  canais text[] NOT NULL DEFAULT '{}',
  categoria text NOT NULL DEFAULT 'geral',
  status text NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto','parcial','pago','cancelado')),
  whatsapp_em timestamptz,
  whatsapp_erro text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pp_pedidos_evento ON pp_pedidos (evento_id);
CREATE INDEX pp_pedidos_status ON pp_pedidos (status, criado_em DESC);

CREATE TABLE pp_cobrancas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id uuid NOT NULL REFERENCES pp_pedidos(id) ON DELETE CASCADE,
  n int NOT NULL,
  codigo text NOT NULL UNIQUE,                 -- também é o txid do Pix (concilia com o extrato)
  tipo text NOT NULL CHECK (tipo IN ('entrada','parcela','unica')),
  meio_fixo text CHECK (meio_fixo IN ('pix','cartao')), -- híbrido: o vendedor fixou o meio desta parte
  centavos int NOT NULL CHECK (centavos > 0),
  vencimento date NOT NULL,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','em_analise','pago','cancelado')),
  pago_em timestamptz,
  pago_centavos int,
  meio text CHECK (meio IN ('pix_chave','pix_mp','cartao_mp')),
  parcelas_cartao int,
  baixa_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  mp_id text,                                  -- pagamento no Mercado Pago (Pix dinâmico ou cartão)
  mp jsonb NOT NULL DEFAULT '{}',              -- qr, expira_em, status, tentativas
  informado_em timestamptz,                    -- o cliente clicou "já paguei"
  UNIQUE (pedido_id, n)
);
CREATE INDEX pp_cobrancas_mp ON pp_cobrancas (mp_id) WHERE mp_id IS NOT NULL;
CREATE INDEX pp_cobrancas_abertas ON pp_cobrancas (vencimento) WHERE status IN ('pendente','em_analise');

CREATE TABLE pp_regua (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cobranca_id uuid NOT NULL REFERENCES pp_cobrancas(id) ON DELETE CASCADE,
  chave text NOT NULL,
  toque text NOT NULL,
  dia date NOT NULL,
  status text NOT NULL DEFAULT 'agendado' CHECK (status IN ('agendado','enviado','cancelado','erro')),
  enviado_em timestamptz,
  erro text,
  UNIQUE (cobranca_id, chave)
);
CREATE INDEX pp_regua_fila ON pp_regua (dia) WHERE status = 'agendado';

CREATE TABLE pp_imagens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  categoria text NOT NULL,
  arquivo text NOT NULL,
  titulo text,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pp_imagens_cat ON pp_imagens (categoria);
