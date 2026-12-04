-- Contrato com assinatura eletrônica e documento verificável (portado do fork place2u-consultoria):
-- uma linha em `documentos` por versão do contrato + trilha de auditoria append-only encadeada por hash.
-- Status do contrato ganha pendente (aguardando assinatura) e cancelado.
ALTER TABLE contratos DROP CONSTRAINT contratos_status_check;
ALTER TABLE contratos ADD CONSTRAINT contratos_status_check CHECK (status IN ('pendente','ativo','pausado','encerrado','cancelado'));

CREATE TABLE documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contrato_id uuid NOT NULL REFERENCES contratos(id) ON DELETE CASCADE,
  titulo text,
  conteudo text NOT NULL,              -- HTML do contrato (o que o cliente leu)
  hash text NOT NULL,                  -- SHA-256 do HTML
  assinado_em timestamptz,
  assinatura jsonb,                    -- evidências (nome, método, imagem, IP, WhatsApp verificado, hash)
  dados jsonb NOT NULL DEFAULT '{}',   -- versao, codigo, status, chave, signatario, otp, sessao, verificacao
  token text NOT NULL UNIQUE DEFAULT novo_token(16),
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX documentos_contrato_idx ON documentos (contrato_id);
CREATE UNIQUE INDEX documentos_verificacao_uq ON documentos ((dados->>'verificacao')) WHERE dados ? 'verificacao';

CREATE TABLE documento_eventos (
  id bigserial PRIMARY KEY,
  documento_id uuid NOT NULL REFERENCES documentos(id) ON DELETE CASCADE,
  seq integer NOT NULL,
  tipo text NOT NULL,
  em text NOT NULL,                    -- ISO exato usado no hash
  dados jsonb NOT NULL DEFAULT '{}',
  hash_anterior text NOT NULL,
  hash text NOT NULL,
  UNIQUE (documento_id, seq)
);
-- Append-only: evento não se altera; só sai junto com o documento.
CREATE OR REPLACE FUNCTION documento_eventos_imutavel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION 'trilha de auditoria é somente inclusão'; END IF;
  IF EXISTS (SELECT 1 FROM documentos WHERE id = OLD.documento_id) THEN RAISE EXCEPTION 'trilha de auditoria é somente inclusão'; END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER documento_eventos_imutavel BEFORE UPDATE OR DELETE ON documento_eventos FOR EACH ROW EXECUTE FUNCTION documento_eventos_imutavel();
-- Contrato assinado não muda: conteúdo, hash, assinatura e data ficam fechados (status em `dados` pode evoluir).
CREATE OR REPLACE FUNCTION contrato_assinado_imutavel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.assinado_em IS NOT NULL AND (NEW.conteudo IS DISTINCT FROM OLD.conteudo OR NEW.hash IS DISTINCT FROM OLD.hash OR NEW.assinatura IS DISTINCT FROM OLD.assinatura OR NEW.assinado_em IS DISTINCT FROM OLD.assinado_em) THEN
    RAISE EXCEPTION 'contrato assinado não pode ser alterado; gere uma nova versão';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER contrato_assinado_imutavel BEFORE UPDATE ON documentos FOR EACH ROW EXECUTE FUNCTION contrato_assinado_imutavel();
