-- Implantação D0–D7 (PR-01 de docs/processos-had.md): um checklist por contrato novo, com prazos a partir do D0
-- e o formulário de pré-requisitos que o cliente preenche no portal.
CREATE TABLE IF NOT EXISTS implantacoes (
  contrato_id uuid PRIMARY KEY REFERENCES contratos(id) ON DELETE CASCADE,
  d0 date NOT NULL,
  passos jsonb NOT NULL DEFAULT '{}',          -- {chave: {em, por, link}} só dos passos marcados à mão
  prerequisitos jsonb NOT NULL DEFAULT '{}',   -- CNPJ, IE, certificado A1, regime, subconta, decisor, quem paga (nunca senha)
  concluida_em timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now()
);
