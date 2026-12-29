-- Prestadores PJ — entregas com evidência (o que foi entregue no mês, com links e relato) e a declaração de autonomia do prestador.
-- Com `provas.exige_entrega` ligado, a nota do mês só é aprovada e paga com a entrega conferida. Regras: packages/domain/src/prestadores-provas.ts.
CREATE TABLE pj_entregas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prestador_id uuid NOT NULL REFERENCES pj_prestadores(id) ON DELETE RESTRICT,
  competencia date NOT NULL CHECK (extract(day FROM competencia) = 1),
  descricao text NOT NULL,
  evidencias jsonb NOT NULL DEFAULT '[]',   -- [{tipo: 'link'|'texto', valor, rotulo}]
  hash text NOT NULL,                       -- SHA-256 de descrição + evidências, como foram enviadas
  status text NOT NULL DEFAULT 'enviada' CHECK (status IN ('enviada','conferida','ajuste')),
  enviada_em timestamptz NOT NULL DEFAULT now(),
  enviada_ip text,
  conferida_por text,
  conferida_em timestamptz,
  observacao text                            -- o que ajustar, ou a nota de quem conferiu
);
CREATE INDEX pj_entregas_prestador ON pj_entregas (prestador_id, competencia DESC);
-- entrega conferida é prova: o conteúdo não muda mais
CREATE OR REPLACE FUNCTION pj_entrega_conferida_imutavel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'conferida' AND (NEW.descricao IS DISTINCT FROM OLD.descricao OR NEW.evidencias IS DISTINCT FROM OLD.evidencias OR NEW.hash IS DISTINCT FROM OLD.hash OR NEW.status IS DISTINCT FROM OLD.status OR NEW.competencia IS DISTINCT FROM OLD.competencia) THEN
    RAISE EXCEPTION 'entrega conferida não pode ser alterada';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER pj_entrega_conferida_imutavel BEFORE UPDATE ON pj_entregas FOR EACH ROW EXECUTE FUNCTION pj_entrega_conferida_imutavel();

-- declaração de autonomia, respondida pelo próprio prestador no portal:
-- {"outros_clientes": true, "define_horario": true, "meios_proprios": true, "pode_substituir": true, "nome": "...", "em": "...", "ip": "..."}
ALTER TABLE pj_prestadores ADD COLUMN autonomia jsonb;
