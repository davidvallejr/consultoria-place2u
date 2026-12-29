-- RH e departamento pessoal: quem é CLT ou estagiário, ausências de todos (inclusive o recesso combinado com PJ),
-- lotes mensais de transporte e alimentação, e processos com lista e prazo (admissão, desligamento, vaga com candidatos).
-- Regras em packages/domain/src/rh.ts. Tudo que sai sozinho depende de esteira.ligada (config 'prestadores_pj').
CREATE TABLE rh_pessoas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  vinculo text NOT NULL CHECK (vinculo IN ('clt','estagio')),
  cargo text,
  cpf text,
  email citext,
  telefone text,
  pix_chave text,
  inicio_em date,
  fim_em date,                           -- estágio: fim do termo; CLT: último dia, quando sai
  instituicao text,                      -- estágio: instituição de ensino e curso
  salario_centavos int CHECK (salario_centavos IS NULL OR salario_centavos >= 0),  -- salário ou bolsa; só a gestão vê
  vt_diaria_centavos int CHECK (vt_diaria_centavos IS NULL OR vt_diaria_centavos >= 0),
  dias_presenciais_semana smallint CHECK (dias_presenciais_semana BETWEEN 0 AND 5),
  va_diaria_centavos int CHECK (va_diaria_centavos IS NULL OR va_diaria_centavos >= 0),
  vr_pct smallint NOT NULL DEFAULT 0 CHECK (vr_pct BETWEEN 0 AND 100), -- quanto do vale vai para refeição
  seguro boolean NOT NULL DEFAULT true,  -- está na apólice do seguro de vida
  pasta_url text,                        -- onde ficam os documentos pessoais (não sobem para cá)
  observacoes text,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- auxílio-transporte também vale para prestador PJ (sem desconto)
ALTER TABLE pj_prestadores
  ADD COLUMN vt_diaria_centavos int CHECK (vt_diaria_centavos IS NULL OR vt_diaria_centavos >= 0),
  ADD COLUMN dias_presenciais_semana smallint CHECK (dias_presenciais_semana BETWEEN 0 AND 5);

CREATE TABLE rh_ausencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rh_pessoa_id uuid REFERENCES rh_pessoas(id) ON DELETE CASCADE,
  prestador_id uuid REFERENCES pj_prestadores(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('ferias','recesso','atestado','afastamento','falta')),
  inicio date NOT NULL,
  fim date NOT NULL,
  status text NOT NULL DEFAULT 'pedido' CHECK (status IN ('pedido','aprovado','recusado')),
  observacao text,
  criado_por text NOT NULL,
  decidido_por text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (fim >= inicio),
  CHECK ((rh_pessoa_id IS NOT NULL) <> (prestador_id IS NOT NULL))
);
CREATE INDEX rh_ausencias_periodo ON rh_ausencias (inicio, fim);

CREATE TABLE rh_lotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('vt','va')),
  competencia date NOT NULL CHECK (extract(day FROM competencia) = 1),
  itens jsonb NOT NULL DEFAULT '[]',     -- [{pessoa, nome, vinculo, dias, diaria_centavos, valor_centavos, desconto_centavos, va_centavos, vr_centavos, obs}]
  total_centavos int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho','aprovado','pago')),
  aprovado_por text,
  pago_em date,
  criado_por text NOT NULL DEFAULT 'sistema',
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tipo, competencia)
);

CREATE TABLE rh_processos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('admissao_clt','admissao_estagio','desligamento_clt','desligamento_estagio','vaga')),
  titulo text NOT NULL,
  rh_pessoa_id uuid REFERENCES rh_pessoas(id) ON DELETE CASCADE,
  base date NOT NULL,                    -- início do trabalho, último dia ou abertura da vaga
  itens jsonb NOT NULL DEFAULT '[]',     -- [{k, rotulo, prazo, feito_em, por}]
  dados jsonb NOT NULL DEFAULT '{}',     -- vaga: {requisitos, modalidade}
  status text NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto','concluido','cancelado')),
  criado_por text NOT NULL DEFAULT 'sistema',
  criado_em timestamptz NOT NULL DEFAULT now(),
  concluido_em timestamptz
);
CREATE INDEX rh_processos_abertos ON rh_processos (status, base);

CREATE TABLE rh_candidatos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  processo_id uuid NOT NULL REFERENCES rh_processos(id) ON DELETE CASCADE,
  nome text NOT NULL,
  email citext,
  telefone text,
  etapa text NOT NULL DEFAULT 'triagem' CHECK (etapa IN ('triagem','video','entrevista','teste','aprovado','reprovado','desistiu')),
  observacao text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rh_candidatos_processo ON rh_candidatos (processo_id, etapa);
