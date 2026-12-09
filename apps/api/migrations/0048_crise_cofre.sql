-- PR-06: roteiro de crise escolhido para o item da fila. PR-10: cofre de acessos do cliente (segredo cifrado, nunca no grupo).
ALTER TABLE atendimentos ADD COLUMN IF NOT EXISTS roteiro text;
CREATE TABLE IF NOT EXISTS cliente_acessos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  canal text NOT NULL,                 -- Mercado Livre, Shopee, Bling…
  usuario text,
  segredo text,                        -- AES-256-GCM (mesma chave do cofre das integrações); nunca sai na listagem
  obs text,
  criado_por text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cliente_acessos_cliente ON cliente_acessos (cliente_id);
