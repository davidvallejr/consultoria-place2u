-- DNA Estratégico: os critérios que todas as IAs do painel consultam (regras em domain/dna.ts).
-- Linha nunca é editada: mudar um critério cria outra, e a anterior vira 'arquivado'. É o histórico de versões.
CREATE TABLE dna_criterios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  secao text NOT NULL CHECK (secao IN ('conhecimento','decisao','estrategia','comunicacao','regra','experiencia')),
  titulo text NOT NULL,
  texto text NOT NULL,
  motivo text,
  onde text[] NOT NULL DEFAULT '{}',
  causa text,
  status text NOT NULL DEFAULT 'proposta' CHECK (status IN ('proposta','aprovado','recusado','arquivado')),
  substitui uuid REFERENCES dna_criterios(id) ON DELETE SET NULL,
  por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  por_nome text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  decidido_nome text,
  decidido_em timestamptz
);
CREATE INDEX dna_criterios_status ON dna_criterios (status, criado_em DESC);
-- uma regra valendo por causa
CREATE UNIQUE INDEX dna_criterios_causa ON dna_criterios (causa) WHERE status = 'aprovado' AND causa IS NOT NULL;

-- O que a equipe achou de cada decisão sugerida, com a decisão como estava na hora.
CREATE TABLE dna_avaliacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  causa text NOT NULL,
  decisao jsonb NOT NULL,
  certa boolean NOT NULL,
  criterio_id uuid REFERENCES dna_criterios(id) ON DELETE SET NULL,
  por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  por_nome text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX dna_avaliacoes_causa ON dna_avaliacoes (causa, criado_em DESC);

-- Os princípios do documento DAVID OS entram como proposta, só na Place2u: nenhuma IA muda antes de a diretoria aprovar.
INSERT INTO dna_criterios (secao, titulo, texto, onde, por_nome)
SELECT s, t, x, o::text[], 'Documento DAVID OS' FROM (VALUES
  ('decisao', 'Compreender antes de recomendar', 'Entenda a situação, o histórico e o objetivo do cliente antes de sugerir qualquer ação. Diga o que ainda falta saber.', '{plano,ao_vivo,decisoes}'),
  ('decisao', 'Tratar a causa, não o sintoma', 'Antes de propor a solução, identifique o que está impedindo o avanço. A mesma parada pode pedir ações diferentes.', '{plano,ao_vivo,decisoes}'),
  ('comunicacao', 'Educar antes de cobrar', 'Se a dificuldade é falta de conhecimento, explique como fazer, com um passo simples, antes de cobrar a entrega.', '{cobrador,plano,ao_vivo}'),
  ('estrategia', 'Organizar antes de escalar', 'Não proponha escala com preço, margem, estoque ou parte fiscal desorganizados. Primeiro a base.', '{plano,ao_vivo}'),
  ('estrategia', 'Validar antes de investir', 'Proponha um teste pequeno, com critério de sucesso, antes de recomendar investimento maior.', '{plano,ao_vivo}'),
  ('estrategia', 'Lucro antes de faturamento', 'Priorize margem e sustentabilidade. Aumento de faturamento sem lucro não é resultado.', '{plano,ao_vivo}'),
  ('regra', 'Atividade não é resultado', 'Toda tarefa precisa de um entregável que comprove a conclusão. Tarefa feita não prova que o indicador melhorou.', '{plano}'),
  ('regra', 'Não inventar', 'Se um dado não apareceu, diga que falta. Não estime números, resultados nem causas sem evidência.', '{cobrador,plano,ao_vivo,atendimento,decisoes}'),
  ('comunicacao', 'Simples e humano', 'Seja didático, direto e respeitoso. Não crie complexidade desnecessária: um próximo passo claro por vez.', '{cobrador,plano,ao_vivo}')
) v(s, t, x, o) WHERE current_schema() = 'public';
