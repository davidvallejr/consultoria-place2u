-- Objetivo da reunião (o que ela tem de entregar), escolhido ao marcar ou deduzido do tipo/contrato quando vazio:
-- assessoria = resultado + execução · consultoria = resultado + progresso + aprendizagem
-- venda = fechamento de portas + persuasão + gatilhos + percepção · sucesso = apoio + acolhimento + entendimento + solução
ALTER TABLE eventos ADD COLUMN IF NOT EXISTS objetivo text CHECK (objetivo IN ('assessoria','consultoria','venda','sucesso'));
