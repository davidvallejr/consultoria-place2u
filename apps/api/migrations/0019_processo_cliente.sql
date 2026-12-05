-- Perfil do cliente como no Notion "Clientes - Ativos" e no CRM (app.place2u.com.br): CNPJ, nicho, UF, faturamento médio
-- e produtos contratados. É o que segmenta os treinos (perfil · geolocalização · nicho · faixa de faturamento).
ALTER TABLE clientes ADD COLUMN cnpj text, ADD COLUMN nicho text, ADD COLUMN uf text, ADD COLUMN faturamento_medio numeric(14,2),
  ADD COLUMN produtos text[] NOT NULL DEFAULT '{}';
CREATE INDEX clientes_cnpj_idx ON clientes (cnpj) WHERE cnpj IS NOT NULL;

-- Equipe (prestadores): cargo (perfis do CRM: Administrador, Supervisor, Atendimento, Consultor Especialista, Consultor,
-- Analista, Closer), a área que cuida, a capacidade de carteira e a quem o analista responde (Equipes do CRM).
ALTER TABLE especialistas ADD COLUMN cargo text, ADD COLUMN area text, ADD COLUMN capacidade integer,
  ADD COLUMN responde_a uuid REFERENCES especialistas(id) ON DELETE SET NULL;

-- Treinos: fase do processo de treinamento + segmentação (nichos, UFs/regiões, faixas de faturamento) + fonte (playbook/vitória).
ALTER TABLE treinos ADD COLUMN fase text, ADD COLUMN semana integer, ADD COLUMN nichos text[], ADD COLUMN ufs text[],
  ADD COLUMN faixas text[], ADD COLUMN fonte text;

-- Login do cliente: papel 'cliente' preso a um cliente — só enxerga o próprio contrato (/api/cliente/*).
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_papel_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_papel_check CHECK (papel IN ('admin','especialista','marketing','cliente'));
ALTER TABLE usuarios ADD COLUMN cliente_id uuid UNIQUE REFERENCES clientes(id) ON DELETE CASCADE;
