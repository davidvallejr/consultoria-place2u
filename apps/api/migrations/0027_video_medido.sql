-- Vídeo medido: quem do cliente (dono ou funcionário) abriu, quando, quanto assistiu de verdade e onde parou.
-- 1) mais de um login por cliente: o dono e os funcionários
ALTER TABLE usuarios DROP CONSTRAINT usuarios_cliente_id_key;
ALTER TABLE usuarios ADD COLUMN vinculo text CHECK (vinculo IN ('dono','funcionario'));
UPDATE usuarios SET vinculo = 'dono' WHERE cliente_id IS NOT NULL;
CREATE UNIQUE INDEX usuarios_dono_do_cliente ON usuarios (cliente_id) WHERE vinculo = 'dono';
CREATE INDEX usuarios_cliente_idx ON usuarios (cliente_id) WHERE cliente_id IS NOT NULL;

-- 2) uma linha por pessoa × vídeo (fonte tarefa|aula, a página, o bloco). quem = usuario_id ou 'link' (link público sem login)
CREATE TABLE video_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fonte text NOT NULL CHECK (fonte IN ('tarefa','aula')),
  ref_id uuid NOT NULL,
  bloco_id text NOT NULL,
  quem text NOT NULL,
  usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  cliente_id uuid REFERENCES clientes(id) ON DELETE CASCADE,
  titulo text,
  url text,
  duracao_s numeric NOT NULL DEFAULT 0,
  trechos jsonb NOT NULL DEFAULT '[]', -- [[ini,fim],...] em segundos, já juntados
  assistido_s numeric NOT NULL DEFAULT 0, -- segundos únicos assistidos
  posicao_s numeric NOT NULL DEFAULT 0, -- onde parou
  velocidade_max numeric NOT NULL DEFAULT 1,
  sessoes int NOT NULL DEFAULT 1,
  batimentos_recusados int NOT NULL DEFAULT 0, -- tentativa de pular/forjar
  tentativas_sem_ver int NOT NULL DEFAULT 0, -- clicou "concluí" sem ter assistido 85%
  primeiro_em timestamptz NOT NULL DEFAULT now(),
  ultimo_em timestamptz NOT NULL DEFAULT now(),
  concluido_em timestamptz, -- passou de 85%
  avisado_em timestamptz, -- aviso de "não assistiu até o fim" já saiu
  UNIQUE (fonte, ref_id, bloco_id, quem)
);
CREATE INDEX video_views_cliente_idx ON video_views (cliente_id, ultimo_em DESC);

-- 3) avisos também por e-mail
ALTER TABLE fila DROP CONSTRAINT fila_canal_check;
ALTER TABLE fila ADD CONSTRAINT fila_canal_check CHECK (canal IN ('whatsapp','discord','email'));
ALTER TABLE automacoes DROP CONSTRAINT automacoes_para_check;
ALTER TABLE automacoes ADD CONSTRAINT automacoes_para_check CHECK (para IN ('cliente','cliente_email','consultor','participantes','gestor','discord'));
