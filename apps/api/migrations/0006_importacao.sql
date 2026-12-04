-- Importação do Notion: pessoa da equipe pode entrar sem e-mail do Google (preenche depois); cliente/contrato guardam a origem para reimportar sem duplicar.
ALTER TABLE especialistas ALTER COLUMN email_google DROP NOT NULL;
ALTER TABLE clientes ADD COLUMN notion_url text UNIQUE;
ALTER TABLE contratos ADD COLUMN notion_url text;           -- página do cliente no Notion (um cliente pode virar mais de um contrato: um por consultor)
ALTER TABLE contratos ADD COLUMN canais text[] NOT NULL DEFAULT '{}'; -- ML, SHO, AMZ, TTK, Legacy
CREATE UNIQUE INDEX contratos_notion_idx ON contratos (notion_url, especialista_id) WHERE notion_url IS NOT NULL;
