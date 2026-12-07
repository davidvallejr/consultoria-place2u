-- Dúvidas frequentes: mensagens de texto dos grupos de atendimento do WhatsApp (só os grupos marcados; nada de mídia).
-- LGPD: guarda o nome exibido do autor (não o telefone), texto com telefone/e-mail/documento mascarados, e apaga após a retenção (config 'duvidas').
CREATE TABLE whatsapp_grupos (
  jid text PRIMARY KEY,
  nome text NOT NULL,
  capturar boolean NOT NULL DEFAULT false,   -- só entra o que o gestor marcar
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE mensagens_grupo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grupo_jid text NOT NULL REFERENCES whatsapp_grupos(jid) ON DELETE CASCADE,
  wa_id text UNIQUE,
  autor_nome text,
  da_equipe boolean NOT NULL DEFAULT false,  -- resposta de alguém da Place2u: fica fora do ranking
  texto text NOT NULL,
  recebida_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX mensagens_grupo_recebida ON mensagens_grupo (recebida_em);
