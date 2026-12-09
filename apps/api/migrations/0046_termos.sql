-- Termos de uso versionados com aceite obrigatório (cliente ou equipe/prestador PJ), no estilo "Nossos Termos foram atualizados".
CREATE TABLE IF NOT EXISTS termos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  publico text NOT NULL CHECK (publico IN ('clientes','equipe')),
  versao int NOT NULL,
  titulo text NOT NULL,
  resumo text NOT NULL DEFAULT '',          -- "resumo das alterações" (uma linha por item)
  texto text NOT NULL,                      -- termo completo (markdown simples)
  hash text NOT NULL,                       -- SHA-256 do texto: o aceite prova QUAL texto foi aceito
  obrigatorio_desde date NOT NULL,          -- antes: aviso que dá para adiar; a partir daqui: bloqueia até aceitar
  publicado_em timestamptz,                 -- null = rascunho
  criado_por uuid,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (publico, versao)
);
CREATE TABLE IF NOT EXISTS termos_aceites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  termo_id uuid NOT NULL REFERENCES termos(id),
  cliente_id uuid REFERENCES clientes(id),
  usuario_id uuid REFERENCES usuarios(id),
  nome text NOT NULL,
  ip text, user_agent text,
  hash text NOT NULL,
  aceito_em timestamptz NOT NULL DEFAULT now(),
  CHECK (cliente_id IS NOT NULL OR usuario_id IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS termos_aceites_cliente ON termos_aceites (termo_id, cliente_id) WHERE cliente_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS termos_aceites_usuario ON termos_aceites (termo_id, usuario_id) WHERE usuario_id IS NOT NULL AND cliente_id IS NULL;
