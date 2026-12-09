-- Fila de atendimento (PR-04 de docs/processos-had.md): toda mensagem de cliente tem tipo, dono e prazo.
-- Um item por bloco de mensagens seguidas do cliente numa conversa/grupo; fecha quando a equipe responde.
ALTER TABLE whatsapp_grupos ADD COLUMN IF NOT EXISTS cliente_id uuid REFERENCES clientes(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS atendimentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chat text NOT NULL,                        -- jid do grupo ou id da conversa direta
  origem text NOT NULL CHECK (origem IN ('grupo','conversa')),
  cliente_id uuid REFERENCES clientes(id) ON DELETE CASCADE,
  dono_id uuid REFERENCES especialistas(id) ON DELETE SET NULL,
  tipo text NOT NULL,
  tema text NOT NULL DEFAULT 'Outros',
  sentimento text NOT NULL DEFAULT 'neutro',
  sinais text[] NOT NULL DEFAULT '{}',
  resumo text NOT NULL DEFAULT '',
  texto text NOT NULL DEFAULT '',            -- já mascarado (telefone, e-mail, documento, senha)
  classificado_por text NOT NULL DEFAULT 'palavras-chave',
  status text NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto','respondido','resolvido','ignorado')),
  recebida_em timestamptz NOT NULL DEFAULT now(),
  prazo_em timestamptz,
  respondida_em timestamptz,
  respondido_por text,
  resolvida_em timestamptz
);
CREATE INDEX IF NOT EXISTS atendimentos_abertos ON atendimentos (chat) WHERE status = 'aberto';
CREATE INDEX IF NOT EXISTS atendimentos_recebida ON atendimentos (recebida_em);
