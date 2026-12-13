-- Site ou compra de ingresso de uma data (feiras e eventos).
ALTER TABLE datas_importantes ADD COLUMN IF NOT EXISTS link text;

-- Nota de 1 a 5 que o cliente dá para uma reunião ou aula (e a equipe, para as aulas). Uma por pessoa e item; dá para mudar.
CREATE TABLE IF NOT EXISTS avaliacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fonte text NOT NULL CHECK (fonte IN ('reuniao', 'aula')),
  ref_id uuid NOT NULL,
  quem text NOT NULL,
  usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  cliente_id uuid REFERENCES clientes(id) ON DELETE CASCADE,
  nome text,
  nota smallint NOT NULL CHECK (nota BETWEEN 1 AND 5),
  comentario text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (nota = 5 OR length(btrim(coalesce(comentario, ''))) >= 5)
);
CREATE UNIQUE INDEX IF NOT EXISTS avaliacoes_uma_por_pessoa ON avaliacoes (fonte, ref_id, quem, coalesce(cliente_id, '00000000-0000-0000-0000-000000000000'::uuid));
CREATE INDEX IF NOT EXISTS avaliacoes_recentes ON avaliacoes (atualizado_em DESC);

-- Finanças pessoais: desligada para todos, ligada pessoa por pessoa. Começa só com quem é diretoria hoje; quem entrar depois nasce sem.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS financas boolean NOT NULL DEFAULT false;
UPDATE usuarios SET financas = true WHERE papel = 'admin' AND ativo;

-- Ver os valores pagos pelos clientes: permissão da pessoa. NULL = padrão do tipo (quem tem a tela Cobranças vê; consultor, analista e CS só a situação).
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS ve_pagamentos boolean;

-- Boleto do Mercado Pago como meio de pagamento.
ALTER TABLE pp_cobrancas DROP CONSTRAINT IF EXISTS pp_cobrancas_meio_check;
ALTER TABLE pp_cobrancas ADD CONSTRAINT pp_cobrancas_meio_check CHECK (meio IN ('pix_chave','pix_mp','cartao_mp','boleto_mp'));
