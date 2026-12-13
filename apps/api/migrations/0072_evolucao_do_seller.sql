-- A evolução do seller: o que a equipe viu e confirmou, o que ele quer desenvolver e o maior estágio a que chegou.
CREATE TABLE jogo_reconhecimentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contrato_id uuid NOT NULL REFERENCES contratos(id) ON DELETE CASCADE,
  habilidade text NOT NULL,                          -- id em packages/domain/src/evolucao.ts
  motivo text NOT NULL CHECK (length(btrim(motivo)) >= 10),
  por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  por_nome text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
-- dois toques (ou duas pessoas) no mesmo dia contam uma vez
CREATE UNIQUE INDEX jogo_reconhecimentos_dia ON jogo_reconhecimentos (contrato_id, habilidade, ((criado_em AT TIME ZONE 'America/Sao_Paulo')::date));
ALTER TABLE jogos ADD COLUMN treinando text, ADD COLUMN estagio smallint NOT NULL DEFAULT 1;

-- As mensagens do plano falam de missão e evolução. Só muda o texto que ninguém editou.
UPDATE automacoes SET mensagem = '{{cliente}}, aqui estão as suas missões depois da reunião com {{consultor}} 📋

São {{quantidade}}:
{{lista}}

Cada uma desenvolve uma competência de quem comanda o próprio e-commerce e tem o passo a passo no painel. Marque o que for concluindo. Na próxima reunião vemos juntos o que você já faz sem ajuda.
Sua evolução: {{link_cliente}}', nome = 'Missões do plano (cliente)' WHERE id = 'licao_enviada_cliente' AND mensagem = '{{cliente}}, aqui está o seu plano depois da reunião com {{consultor}} 📋

Seus deveres de casa ({{quantidade}}):
{{lista}}

Cada um tem o passo a passo e o checklist. Marque o que for concluindo — na próxima reunião revisamos juntos.
Painel completo: {{link_cliente}}';
UPDATE automacoes SET mensagem = 'Bom dia, {{cliente}}! ⏳ Missões vencendo ou atrasadas ({{quantidade}}):
{{lista}}

Concluir estas abre as próximas da sua trilha. Se algo travou, fale com {{consultor}}: a gente resolve junto.', nome = 'Missão vencendo ou atrasada (cliente)' WHERE id = 'licao_lembrete_cliente' AND mensagem = 'Bom dia, {{cliente}}! ⏳ {{quantidade}} dever(es) de casa vencendo ou atrasado(s):
{{lista}}

Concluir antes de avançar para o próximo passo faz toda a diferença no resultado. Qualquer dúvida, fale com {{consultor}}.';
UPDATE automacoes SET mensagem = '{{cliente}}, nossa reunião é {{data}} às {{hora}}. Antes dela, conclua as missões combinadas ({{quantidade}}):
{{lista}}

Assim usamos o encontro para o próximo passo do seu negócio. Sua evolução: {{link_cliente}}', nome = 'Antes da reunião: concluir as missões (cliente, 24 h antes)' WHERE id = 'licao_antes_reuniao_cliente' AND mensagem = '{{cliente}}, nossa reunião é {{data}} às {{hora}}. Antes dela, conclua o que ficou combinado ({{quantidade}}):
{{lista}}

Assim usamos o encontro para avançar, e não para repetir. Painel: {{link_cliente}}';
