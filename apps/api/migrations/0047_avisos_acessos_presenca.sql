-- Avisos internos (ex.: cliente marcou sozinho → o Sucesso do Cliente fica sabendo), acessos com região (IP → país/estado/cidade
-- pelos cabeçalhos da Cloudflare) e o tempo somado por página por dia (presença ao vivo fica em memória).
CREATE TABLE IF NOT EXISTS notificacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  especialista_id uuid NOT NULL REFERENCES especialistas(id) ON DELETE CASCADE,
  tipo text NOT NULL,
  titulo text NOT NULL,
  texto text NOT NULL DEFAULT '',
  link text,
  lida_em timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notificacoes_pessoa ON notificacoes (especialista_id, criado_em DESC);

CREATE TABLE IF NOT EXISTS acessos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  cliente_id uuid REFERENCES clientes(id) ON DELETE SET NULL,
  nome text NOT NULL,
  origem text NOT NULL,              -- login | codigo | google | link_cliente
  ip text, pais text, regiao text, cidade text, lat double precision, lon double precision,
  user_agent text,
  em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS acessos_em ON acessos (em DESC);

CREATE TABLE IF NOT EXISTS paginas_tempo (
  dia date NOT NULL,
  rota text NOT NULL,
  publico text NOT NULL,             -- equipe | cliente | visitante
  segundos bigint NOT NULL DEFAULT 0,
  visitas int NOT NULL DEFAULT 0,
  PRIMARY KEY (dia, rota, publico)
);
