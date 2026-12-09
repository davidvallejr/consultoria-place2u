-- Prestadores PJ (tecnologia própria no lugar do Contrata PJ):
--   cadastro completo do prestador (estrutura de rotina × banco de avulsos), autocadastro por link,
--   sugestão de nota do mês, nota recebida (XML) ou emitida pelo sistema (gateway NFS-e Nacional),
--   conferência, aprovação, pagamento e linha do tempo.
-- O certificado e-CNPJ A1 do prestador NUNCA fica neste banco: vai direto para o gateway; aqui só a validade e o status.
-- Config (tomador, gateway, prazos, régua de lembretes, regras de aprovação, acesso do financeiro) fica em config, chave 'prestadores_pj'.
-- Ligação com o painel: especialista_id (a pessoa) → carteira = contratos ativos dela; o prestador logado vê a própria área em /minhas-notas-pj.

CREATE TABLE pj_prestadores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  especialista_id uuid UNIQUE REFERENCES especialistas(id) ON DELETE SET NULL,
  vinculo text NOT NULL DEFAULT 'rotina' CHECK (vinculo IN ('rotina','avulso')),
  grupo text NOT NULL DEFAULT 'analista',
  status text NOT NULL DEFAULT 'ativo' CHECK (status IN ('pendente','ativo','inativo')),
  -- pessoa
  nome text NOT NULL,
  cpf text,
  data_nascimento date,
  email citext,
  telefone text,
  cargo text,
  atividade text,
  area text,
  -- empresa do prestador
  cnpj text,
  razao_social text,
  regime text CHECK (regime IN ('mei','me_epp','nao_optante')),
  inscricao_municipal text,
  -- endereço (o da empresa do prestador; é o que vai na nota)
  cep text, logradouro text, numero text, complemento text, bairro text, cidade text, uf text, codigo_municipio text,
  -- pagamento (só Pix; conta bancária completa não entra)
  pix_tipo text CHECK (pix_tipo IN ('cnpj','cpf','email','telefone','aleatoria')),
  pix_chave text,
  pix_no_cpf_autorizado boolean NOT NULL DEFAULT false,
  -- contrato e nota padrão
  inicio_em date,
  fim_em date,
  motivo_saida text,
  valor_mensal_centavos int CHECK (valor_mensal_centavos IS NULL OR valor_mensal_centavos >= 0),
  -- parte variável: valor por cliente ativo da carteira (contratos ativos da pessoa ligada no painel)
  valor_por_cliente_centavos int CHECK (valor_por_cliente_centavos IS NULL OR valor_por_cliente_centavos >= 0),
  descricao_servico text,
  codigo_tributacao text, -- cTribNac (6 dígitos)
  -- emissão automática (certificado no gateway)
  emissao_automatica boolean NOT NULL DEFAULT false,
  certificado_validade date,
  certificado_status text NOT NULL DEFAULT 'sem' CHECK (certificado_status IN ('sem','enviado','valido','vencido','erro')),
  certificado_erro text,
  -- acesso do prestador (portal por link, sem senha) e origem
  token text NOT NULL UNIQUE DEFAULT novo_token(20),
  origem text NOT NULL DEFAULT 'painel' CHECK (origem IN ('painel','notion','autocadastro','contratapj')),
  notion_page_id text UNIQUE,
  observacoes text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX pj_prestadores_cnpj ON pj_prestadores (regexp_replace(cnpj, '\D', '', 'g')) WHERE cnpj IS NOT NULL AND cnpj <> '';
CREATE INDEX pj_prestadores_grupo ON pj_prestadores (vinculo, grupo, status);

-- o que a empresa espera faturar de cada prestador no mês (o "o que faturar" do Contrata PJ)
CREATE TABLE pj_sugestoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prestador_id uuid NOT NULL REFERENCES pj_prestadores(id) ON DELETE CASCADE,
  competencia date NOT NULL CHECK (extract(day FROM competencia) = 1),
  tipo text NOT NULL DEFAULT 'mensal' CHECK (tipo IN ('mensal','bonificacao','comissao','projeto','reembolso')),
  descricao text NOT NULL,
  valor_centavos int NOT NULL CHECK (valor_centavos > 0),
  prazo date NOT NULL,
  status text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho','enviada','faturada','cancelada')),
  enviada_em timestamptz,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pj_sugestoes_mes ON pj_sugestoes (competencia, status);

CREATE TABLE pj_notas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prestador_id uuid NOT NULL REFERENCES pj_prestadores(id) ON DELETE RESTRICT,
  sugestao_id uuid REFERENCES pj_sugestoes(id) ON DELETE SET NULL,
  origem text NOT NULL CHECK (origem IN ('emitida','xml','manual')),
  competencia date NOT NULL,
  numero text,
  chave text UNIQUE,
  emitida_em timestamptz,
  descricao text,
  valor_bruto_centavos int NOT NULL CHECK (valor_bruto_centavos >= 0),
  retencoes jsonb NOT NULL DEFAULT '{}', -- {issCent, irrfCent, csllCent, pisCent, cofinsCent, inssCent}
  valor_liquido_centavos int NOT NULL CHECK (valor_liquido_centavos >= 0),
  xml_url text,
  pdf_url text,
  -- emissão pelo gateway
  gateway_ref text UNIQUE,
  status_fiscal text NOT NULL DEFAULT 'autorizada' CHECK (status_fiscal IN ('processando','autorizada','rejeitada','cancelada')),
  erro_fiscal text,
  -- conferência e aprovação
  divergencias jsonb NOT NULL DEFAULT '[]',
  aprovacao text NOT NULL DEFAULT 'pendente' CHECK (aprovacao IN ('pendente','aprovada','reprovada')),
  aprovacao_motivo text,
  aprovado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  aprovado_em timestamptz,
  -- pagamento
  pagamento text NOT NULL DEFAULT 'pendente' CHECK (pagamento IN ('pendente','pago')),
  pago_em date,
  pagamento_ref text, -- id do Pix / comprovante
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pj_notas_mes ON pj_notas (competencia, aprovacao, pagamento);
CREATE INDEX pj_notas_prestador ON pj_notas (prestador_id, competencia DESC);

-- linha do tempo do prestador (cadastro, convite, sugestão, nota, aprovação, pagamento, certificado)
CREATE TABLE pj_eventos (
  id bigserial PRIMARY KEY,
  prestador_id uuid NOT NULL REFERENCES pj_prestadores(id) ON DELETE CASCADE,
  nota_id uuid REFERENCES pj_notas(id) ON DELETE SET NULL,
  tipo text NOT NULL,
  -- chave de lembrete (régua): a mesma chave nunca sai duas vezes
  chave text,
  detalhe text,
  por text NOT NULL DEFAULT 'sistema', -- 'sistema' | 'prestador' | nome de quem fez no painel
  em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pj_eventos_prestador ON pj_eventos (prestador_id, em DESC);
CREATE UNIQUE INDEX pj_eventos_chave ON pj_eventos (prestador_id, chave) WHERE chave IS NOT NULL;
