-- RH: o fechamento mensal da folha vira um processo com lista (ponto, pacote para a contabilidade, conferência, pagamento, holerites).
ALTER TABLE rh_processos DROP CONSTRAINT rh_processos_tipo_check;
ALTER TABLE rh_processos ADD CONSTRAINT rh_processos_tipo_check CHECK (tipo IN ('admissao_clt','admissao_estagio','desligamento_clt','desligamento_estagio','vaga','folha'));
