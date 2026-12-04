-- Automações (mesmo desenho do Litoral): fluxos editáveis, fila de envios com tentativas, e conversas/mensagens do WhatsApp.
CREATE TABLE automacoes (
  id text PRIMARY KEY,                 -- id do fluxo padrão (ou um novo)
  nome text NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  evento text NOT NULL,
  deslocamento_horas numeric,
  para text NOT NULL CHECK (para IN ('cliente','consultor','participantes','gestor','discord')),
  mensagem text NOT NULL,
  respeita_janela boolean NOT NULL DEFAULT false,
  editado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE fila (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  automacao_id text NOT NULL REFERENCES automacoes(id) ON DELETE CASCADE,
  evento_id uuid REFERENCES eventos(id) ON DELETE CASCADE,
  chave text NOT NULL,                 -- automacao:evento(:destino) — nunca manda duas vezes
  canal text NOT NULL CHECK (canal IN ('whatsapp','discord')),
  destino text NOT NULL,               -- telefone E.164 sem +, ou 'discord'
  destino_nome text,
  agendado_para timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'agendado' CHECK (status IN ('agendado','enviado','erro','cancelado')),
  tentativas integer NOT NULL DEFAULT 0,
  texto text,
  erro text,
  enviado_em timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (chave)
);
CREATE INDEX fila_devidos_idx ON fila (status, agendado_para);
CREATE TABLE conversas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  telefone text NOT NULL UNIQUE,       -- E.164 sem +
  nome text NOT NULL,
  cliente_id uuid REFERENCES clientes(id) ON DELETE SET NULL,
  especialista_id uuid REFERENCES especialistas(id) ON DELETE SET NULL,
  ultima_mensagem text,
  ultima_em timestamptz,
  nao_lidas integer NOT NULL DEFAULT 0,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE mensagens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversa_id uuid NOT NULL REFERENCES conversas(id) ON DELETE CASCADE,
  direcao text NOT NULL CHECK (direcao IN ('entrada','saida','nota')),
  conteudo text NOT NULL,
  status text NOT NULL DEFAULT 'registrada',
  autor_nome text,
  wa_id text,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX mensagens_conversa_idx ON mensagens (conversa_id, criado_em);
CREATE UNIQUE INDEX mensagens_wa_idx ON mensagens (wa_id) WHERE wa_id IS NOT NULL;
