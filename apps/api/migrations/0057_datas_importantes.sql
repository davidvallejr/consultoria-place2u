-- Calendário de datas importantes (Black Friday, Dia das Mães, Amazon SPN, Shopee Trends…)
-- Acima do multi-calendário; visível para donos de projetos, Heads, especialistas.
-- Cada data pode ser vinculada a pessoas e enviada como comunicado no Discord.

CREATE TABLE datas_importantes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo text NOT NULL,
  descricao text,
  data date NOT NULL,
  data_fim date,                                -- NULL = dia único
  tipo text NOT NULL DEFAULT 'evento' CHECK (tipo IN ('evento','campanha','prazo','lancamento','tendencia')),
  cor text NOT NULL DEFAULT '#6366f1',          -- cor do chip no calendário
  recorrente text CHECK (recorrente IN ('anual','mensal')), -- NULL = único
  origem text CHECK (origem IN ('manual','ical')),
  ical_uid text,                                -- se veio de um iCal
  criado_por uuid REFERENCES usuarios(id),
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX datas_importantes_data_idx ON datas_importantes (data);
CREATE UNIQUE INDEX datas_importantes_ical_idx ON datas_importantes (ical_uid) WHERE ical_uid IS NOT NULL;

-- Pessoas vinculadas a cada data (quem precisa agir, quem é responsável)
CREATE TABLE datas_pessoas (
  data_id uuid NOT NULL REFERENCES datas_importantes(id) ON DELETE CASCADE,
  especialista_id uuid NOT NULL REFERENCES especialistas(id) ON DELETE CASCADE,
  papel text NOT NULL DEFAULT 'envolvido' CHECK (papel IN ('responsavel','envolvido')),
  criado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (data_id, especialista_id)
);

-- Comunicados enviados (histórico de "Enviar para todos")
CREATE TABLE comunicados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  data_id uuid REFERENCES datas_importantes(id) ON DELETE SET NULL,
  titulo text NOT NULL,
  texto text NOT NULL,
  canal text NOT NULL CHECK (canal IN ('discord','notificacao')),
  enviado_por uuid NOT NULL REFERENCES usuarios(id),
  enviado_em timestamptz NOT NULL DEFAULT now(),
  discord_message_id text,
  erro text
);

-- Calendários iCal importados pelo admin (datas do varejo, feriados, eventos do setor)
CREATE TABLE calendarios_importados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  url_cifrada text NOT NULL,
  url_mascara text NOT NULL,
  cor text NOT NULL DEFAULT '#8b5cf6',
  ativo boolean NOT NULL DEFAULT true,
  lida_em timestamptz,
  erro text,
  erros_seguidos integer NOT NULL DEFAULT 0,
  eventos_count integer NOT NULL DEFAULT 0,
  criado_por uuid REFERENCES usuarios(id),
  criado_em timestamptz NOT NULL DEFAULT now()
);

-- Webhook do Discord (canal de avisos) fica em config, chave 'discord_avisos' ({"url_cifrada": ...});
-- o link do feed iCal da empresa em config, chave 'ical_datas_token'.
