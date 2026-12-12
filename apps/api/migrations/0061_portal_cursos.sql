-- Portal de cursos: o seller se cadastra sozinho (vira lead), assiste às aulas abertas por alguns dias e paga por aula.
-- O aluno tem login próprio (tabela e cookie separados): nunca entra no painel da equipe nem vira "cliente" sem querer.
ALTER TABLE cursos
  ADD COLUMN portal boolean NOT NULL DEFAULT false,              -- aparece no portal e tem página de divulgação
  ADD COLUMN slug text UNIQUE,
  ADD COLUMN preco_aula_centavos int CHECK (preco_aula_centavos BETWEEN 100 AND 10000000),   -- vazio = preço padrão do portal
  ADD COLUMN preco_curso_centavos int CHECK (preco_curso_centavos BETWEEN 100 AND 10000000), -- vazio = não vende o curso inteiro
  ADD COLUMN pagina jsonb NOT NULL DEFAULT '{}';                 -- textos da página de divulgação
ALTER TABLE curso_aulas
  ADD COLUMN liberacao text CHECK (liberacao IN ('livre','paga')), -- vazio = padrão: 1º módulo livre, o resto pago
  ADD COLUMN preco_centavos int CHECK (preco_centavos BETWEEN 100 AND 10000000);

CREATE TABLE alunos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  telefone text NOT NULL,
  empresa text NOT NULL,
  nicho text NOT NULL,
  canais text[] NOT NULL DEFAULT '{}',
  funcionarios text NOT NULL,
  faturamento text NOT NULL,
  senha_hash text NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  curso_origem uuid REFERENCES cursos(id) ON DELETE SET NULL,    -- a página em que se cadastrou
  origem jsonb NOT NULL DEFAULT '{}',                            -- utm_* e de onde veio
  gratis_ate timestamptz NOT NULL,                               -- até quando as aulas abertas ficam liberadas
  tudo_ate timestamptz,                                          -- a liderança liberou todas as aulas até aqui
  consentiu_em timestamptz NOT NULL DEFAULT now(),
  crm_status text NOT NULL DEFAULT 'pendente' CHECK (crm_status IN ('pendente','enviado','erro')),
  crm_em timestamptz,
  crm_erro text,
  ultimo_acesso timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX alunos_criado_idx ON alunos (criado_em DESC);
CREATE TABLE alunos_sessoes (
  id text PRIMARY KEY,                                           -- sha256 do cookie
  aluno_id uuid NOT NULL REFERENCES alunos(id) ON DELETE CASCADE,
  expira_em timestamptz NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX alunos_sessoes_aluno_idx ON alunos_sessoes (aluno_id);
CREATE TABLE aluno_cursos (
  aluno_id uuid NOT NULL REFERENCES alunos(id) ON DELETE CASCADE,
  curso_id uuid NOT NULL REFERENCES cursos(id) ON DELETE CASCADE,
  criado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (aluno_id, curso_id)
);
CREATE TABLE aluno_progresso (
  aluno_id uuid NOT NULL REFERENCES alunos(id) ON DELETE CASCADE,
  aula_id uuid NOT NULL REFERENCES curso_aulas(id) ON DELETE CASCADE,
  concluida_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (aluno_id, aula_id)
);
CREATE TABLE aluno_tarefas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aluno_id uuid NOT NULL REFERENCES alunos(id) ON DELETE CASCADE,
  titulo text NOT NULL,
  prazo date,
  feita_em timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX aluno_tarefas_aluno_idx ON aluno_tarefas (aluno_id);

-- pedidos que nasceram no portal: sem régua de cobrança, sem contrato e fora da lista de quem não é da liderança
ALTER TABLE pp_pedidos ADD COLUMN origem text CHECK (origem IN ('portal'));
-- a compra está liberada quando o pedido dela está pago (não há segunda cópia desse estado)
CREATE TABLE aluno_compras (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aluno_id uuid NOT NULL REFERENCES alunos(id) ON DELETE CASCADE,
  pedido_id uuid NOT NULL UNIQUE REFERENCES pp_pedidos(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('aula','curso','hora')),
  aula_id uuid REFERENCES curso_aulas(id) ON DELETE SET NULL,
  curso_id uuid REFERENCES cursos(id) ON DELETE SET NULL,
  horas int CHECK (horas BETWEEN 1 AND 20),
  recado text,
  atendida_em timestamptz,                                       -- hora de consultoria já combinada com o aluno
  atendida_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (tipo <> 'hora' OR horas IS NOT NULL)
);
CREATE INDEX aluno_compras_aluno_idx ON aluno_compras (aluno_id);

-- na Place2u, os cursos que já são de cliente entram no portal; os internos (comercial, consultor) ficam fora
UPDATE cursos SET portal = true WHERE current_schema() = 'public' AND publicado AND incluso_no_contrato AND (publicos = '{}' OR 'cliente' = ANY(publicos)) AND produtos = '{}';
INSERT INTO config (chave, valor) SELECT 'portal_cursos', '{"ativo": true, "dias": 7, "preco_aula_centavos": 500, "hora_centavos": 120000}' WHERE current_schema() = 'public' ON CONFLICT (chave) DO NOTHING;
