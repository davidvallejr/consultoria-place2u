-- O que precisa estar pronto antes do primeiro encontro (regras em domain/liberacao.ts).
-- {item: {estado, em, por, nota, link}, bonus: true|false, excecao: {em, por, motivo}}. Nunca senha.
ALTER TABLE implantacoes ADD COLUMN liberacao jsonb NOT NULL DEFAULT '{}';
-- Quem já tinha terminado a entrada, ou já tem encontro marcado, continua com a agenda aberta.
UPDATE implantacoes i SET liberacao = jsonb_build_object('excecao', jsonb_build_object('em', now(), 'por', 'Sistema', 'motivo', 'A agenda já estava aberta quando a conferência começou.'))
  FROM contratos k WHERE k.id = i.contrato_id AND (EXISTS (SELECT 1 FROM onboarding_clientes o WHERE o.cliente_id = k.cliente_id AND (o.concluido_em IS NOT NULL OR o.veterano))
    OR EXISTS (SELECT 1 FROM eventos ev WHERE ev.contrato_id = k.id AND ev.status IN ('marcado','realizado')));
