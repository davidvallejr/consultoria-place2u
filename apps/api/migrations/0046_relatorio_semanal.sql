-- Relatório semanal de prova de trabalho (PR-05 de docs/processos-had.md): rascunho toda sexta por contrato ativo,
-- o consultor revisa e envia (grupo do cliente no WhatsApp ou só no portal). Enviado/publicado aparece no portal do cliente.
CREATE TABLE IF NOT EXISTS relatorios_semanais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contrato_id uuid NOT NULL REFERENCES contratos(id) ON DELETE CASCADE,
  semana date NOT NULL,                       -- segunda-feira da semana
  texto text NOT NULL,
  status text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho','publicado','enviado')),
  gerado_em timestamptz NOT NULL DEFAULT now(),
  editado_em timestamptz,
  enviado_em timestamptz,
  enviado_por text,
  canal text,                                 -- grupo | conversa | portal
  UNIQUE (contrato_id, semana)
);
