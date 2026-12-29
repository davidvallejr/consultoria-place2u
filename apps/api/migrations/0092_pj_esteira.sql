-- Prestadores PJ — esteira do contrato: documentos gerados pelo modelo (contrato, aditivo, distrato) e aceitos pelo prestador no portal,
-- e a lista de encerramento de quem sai. As regras estão em packages/domain/src/prestadores-esteira.ts; os modelos e o liga/desliga, em config 'prestadores_pj'.
CREATE TABLE pj_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prestador_id uuid NOT NULL REFERENCES pj_prestadores(id) ON DELETE RESTRICT,
  tipo text NOT NULL CHECK (tipo IN ('contrato','aditivo','distrato')),
  titulo text NOT NULL,
  conteudo text NOT NULL,                 -- HTML que o prestador leu
  hash text NOT NULL,                     -- SHA-256 do HTML
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aceito','cancelado')),
  aceito_em timestamptz,
  aceite jsonb,                           -- evidências: nome digitado, CPF conferido, IP, navegador, hash aceito
  criado_por text NOT NULL DEFAULT 'sistema',
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pj_documentos_prestador ON pj_documentos (prestador_id, criado_em DESC);
-- um documento em aberto por tipo: gerar de novo cancela o anterior
CREATE UNIQUE INDEX pj_documentos_pendente ON pj_documentos (prestador_id, tipo) WHERE status = 'pendente';

-- documento aceito não muda (o que foi aceito é a prova)
CREATE OR REPLACE FUNCTION pj_documento_aceito_imutavel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'aceito' AND (NEW.conteudo IS DISTINCT FROM OLD.conteudo OR NEW.hash IS DISTINCT FROM OLD.hash OR NEW.aceite IS DISTINCT FROM OLD.aceite OR NEW.aceito_em IS DISTINCT FROM OLD.aceito_em OR NEW.status IS DISTINCT FROM OLD.status) THEN
    RAISE EXCEPTION 'documento aceito não pode ser alterado; gere outro';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER pj_documento_aceito_imutavel BEFORE UPDATE ON pj_documentos FOR EACH ROW EXECUTE FUNCTION pj_documento_aceito_imutavel();

-- encerramento em andamento: {"iniciado_em": "...", "por": "...", "feitos": ["item da lista", ...]}; NULL = contrato seguindo
ALTER TABLE pj_prestadores ADD COLUMN encerramento jsonb;
