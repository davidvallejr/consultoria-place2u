-- Equipe de cada cliente (a carteira não é só do consultor): Sucesso do cliente, atendimento, suporte e analista vinculados.
-- O consultor continua vindo do contrato; aqui ficam os outros papéis (e consultor extra, se houver).
CREATE TABLE cliente_equipe (
  cliente_id uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  especialista_id uuid NOT NULL REFERENCES especialistas(id) ON DELETE CASCADE,
  funcao text NOT NULL CHECK (funcao IN ('consultor','cs','atendimento','suporte','analista')),
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cliente_id, especialista_id, funcao)
);
CREATE INDEX cliente_equipe_pessoa ON cliente_equipe (especialista_id);

-- Casos do método S.E.L.O. (Segurar → Encontrar a causa → Lacrar → Observar). A etapa sai da ficha; não é gravada.
CREATE TABLE selo_casos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid REFERENCES clientes(id) ON DELETE SET NULL,
  conta text NOT NULL,
  tipo integer NOT NULL DEFAULT 0,
  ficha jsonb NOT NULL DEFAULT '{}'::jsonb,
  ocorrencias jsonb NOT NULL DEFAULT '[]'::jsonb,
  historico jsonb NOT NULL DEFAULT '[]'::jsonb,
  quebras integer NOT NULL DEFAULT 0,
  inicio date NOT NULL DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date,
  nivel smallint NOT NULL DEFAULT 1 CHECK (nivel BETWEEN 1 AND 3),
  consultor_id uuid REFERENCES especialistas(id) ON DELETE SET NULL,
  analista_id uuid REFERENCES especialistas(id) ON DELETE SET NULL,
  atendimento_id uuid REFERENCES atendimentos(id) ON DELETE SET NULL,
  revisado_em date,
  revisado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  arquivado boolean NOT NULL DEFAULT false,
  aberto_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX selo_casos_cliente ON selo_casos (cliente_id) WHERE NOT arquivado;
CREATE INDEX selo_casos_consultor ON selo_casos (consultor_id) WHERE NOT arquivado;
