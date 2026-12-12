-- Link único de cadastro da equipe (/cadastro/<código>): a pessoa escolhe o nome e cria a senha; vale depois da
-- aprovação da diretoria. O código do link fica em config 'cadastro_equipe'.
CREATE TABLE IF NOT EXISTS pedidos_acesso (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid REFERENCES usuarios(id) ON DELETE CASCADE,          -- NULL = o nome não estava na lista (pessoa nova)
  nome text NOT NULL,
  email text NOT NULL,
  telefone text NOT NULL,
  senha_hash text,                                                     -- apagada quando o pedido é decidido
  acompanhar_hash text NOT NULL UNIQUE,                                -- quem pediu acompanha o próprio pedido
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aprovado','recusado')),
  ip text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  decidido_em timestamptz,
  decidido_por uuid REFERENCES usuarios(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS pedidos_acesso_pendentes ON pedidos_acesso (criado_em) WHERE status = 'pendente';

-- Primeiros passos (/primeiros-passos): o que a pessoa já marcou como feito; 'dispensado' tira o lembrete do Início
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS primeiros_passos text[] NOT NULL DEFAULT '{}';
