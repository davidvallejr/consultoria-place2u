-- Assinatura pela Autentique: um envelope por documento enviado, para os três vínculos.
--   prestador PJ  → contrato, aditivo e distrato gerados pelo sistema (pj_documento_id): assinado lá, vale como aceite aqui
--   CLT e estágio → o PDF que vem da contabilidade ou do agente de integração (rh_pessoa_id)
-- O arquivo enviado não fica guardado aqui: fica na Autentique; aqui ficam a situação, quem assinou e o link do PDF assinado.
CREATE TABLE assinaturas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  autentique_id text NOT NULL UNIQUE,
  titulo text NOT NULL,
  pj_documento_id uuid REFERENCES pj_documentos(id) ON DELETE SET NULL,
  prestador_id uuid REFERENCES pj_prestadores(id) ON DELETE CASCADE,
  rh_pessoa_id uuid REFERENCES rh_pessoas(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'enviado' CHECK (status IN ('enviado','assinado','recusado','cancelado')),
  sandbox boolean NOT NULL DEFAULT false,   -- modo de teste da Autentique: sem custo e sem valor jurídico
  signatarios jsonb NOT NULL DEFAULT '[]',  -- [{nome, email, papel, link, assinou_em, recusou_em, motivo}]
  pdf_assinado text,
  criado_por text NOT NULL DEFAULT 'sistema',
  criado_em timestamptz NOT NULL DEFAULT now(),
  consultado_em timestamptz,
  concluido_em timestamptz,
  CHECK ((prestador_id IS NOT NULL) <> (rh_pessoa_id IS NOT NULL))
);
CREATE INDEX assinaturas_abertas ON assinaturas (status, consultado_em) WHERE status = 'enviado';
CREATE INDEX assinaturas_pj_documento ON assinaturas (pj_documento_id) WHERE pj_documento_id IS NOT NULL;
