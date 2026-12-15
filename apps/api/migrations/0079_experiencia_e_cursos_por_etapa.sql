-- Experiência do cliente (regras em domain/experiencia.ts): o que o painel do cliente registra, a nota "Foi fácil?",
-- os avisos ao CS e o plano de melhorias com o antes e depois. Nada do que o cliente digita é guardado.
CREATE TABLE uso_eventos (
  id bigserial PRIMARY KEY,
  cliente_id uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('tela','clique','raiva','morto','erro','passo')),
  tela text NOT NULL,
  area text,
  alvo text,
  em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX uso_eventos_cliente ON uso_eventos (cliente_id, em DESC);
CREATE INDEX uso_eventos_em ON uso_eventos (em, tipo);

CREATE TABLE uso_esforco (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  momento text NOT NULL CHECK (momento IN ('onboarding','marcar','tarefa')),
  nota int NOT NULL CHECK (nota BETWEEN 1 AND 5),
  texto text,
  em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX uso_esforco_cliente ON uso_esforco (cliente_id, momento, em DESC);
CREATE INDEX uso_esforco_em ON uso_esforco (em DESC);

-- um aviso por cliente e sinal (de novo só depois de 14 dias); quem tratou e o que fez
CREATE TABLE uso_alertas (
  cliente_id uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  sinal text NOT NULL,
  texto text NOT NULL,
  avisado_em timestamptz NOT NULL DEFAULT now(),
  tratado_em timestamptz,
  tratado_nome text,
  tratado_texto text,
  PRIMARY KEY (cliente_id, sinal)
);

CREATE TABLE uso_melhorias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  area text,
  problema text NOT NULL,
  mudanca text NOT NULL,
  status text NOT NULL DEFAULT 'ideia' CHECK (status IN ('ideia','fazendo','no_ar','feita','descartada')),
  antes jsonb,
  no_ar_em timestamptz,
  resultado text,
  por_nome text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- Cursos por etapa da jornada: o cliente vê o curso quando a etapa abre (regra em domain/jornada.ts, etapasLiberadas).
-- Sem etapa = abre com o painel.
ALTER TABLE cursos ADD COLUMN etapa text CHECK (etapa IN ('kickoff','implantacao','mes1','mes2','continuo'));
UPDATE cursos SET etapa = x.etapa FROM (VALUES
  ('Gestão e Estratégia do Negócio de Marketplace', 'kickoff'),
  ('Precificação, Lucro e Finanças para Marketplace', 'kickoff'),
  ('ERP Bling', 'implantacao'),
  ('ERP Olist (Tiny): Configuração Completa', 'implantacao'),
  ('Mercado Livre: do zero às medalhas e à escala', 'implantacao'),
  ('Shopee: do zero à escala', 'implantacao'),
  ('Amazon: do zero à operação profissional', 'implantacao'),
  ('Anúncio Campeão: do produto ao anúncio que vende', 'mes1'),
  ('Inteligência Competitiva: das reclamações do concorrente às imagens que vendem (AIDA)', 'mes1'),
  ('Ads Mercadolivre', 'mes1'),
  ('Método Place: Operação Avançada da Conta', 'mes1'),
  ('Marketing para Sellers: do público à venda (passo a passo)', 'mes2'),
  ('Datas Comerciais e Sazonalidade', 'mes2'),
  ('IA aplicada ao Marketplace', 'mes2'),
  ('Estratégia e Inteligência Financeira: recuperar mercado e crescer com lucro', 'continuo')
) x(titulo, etapa) WHERE cursos.titulo = x.titulo AND current_schema() = 'public';
