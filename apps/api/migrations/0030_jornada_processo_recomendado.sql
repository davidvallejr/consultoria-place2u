-- Tarefas que vieram da biblioteca sem reunião (aplicadas em lote pelo "Processo de treinamento") passam a recomendadas
-- na jornada; o mínimo necessário fica com o que nasceu numa reunião (pauta, plano aprovado) ou foi criado à mão.
-- ponytail: o lote não deixava marca própria — "treino sem reunião" também pega um treino aplicado avulso na ficha; o consultor ajusta no editor.
INSERT INTO jornada_itens (contrato_id, tipo, tarefa_id, obrigatorio)
SELECT t.contrato_id, 'tarefa', t.id, false FROM tarefas t
WHERE t.responsavel = 'cliente' AND t.treino_id IS NOT NULL AND t.evento_id IS NULL AND t.status <> 'cancelada'
ON CONFLICT (contrato_id, tarefa_id) DO NOTHING;
