-- Biblioteca para trabalhar o conteúdo certo: para quem é (público), canais, tipo de conteúdo e erros/dúvidas que resolve.
ALTER TABLE treinos ADD COLUMN publicos text[] NOT NULL DEFAULT '{}',  -- atendimento, sucesso, consultor, consultor_consultoria, especialista, cliente
  ADD COLUMN canais text[] NOT NULL DEFAULT '{}',                       -- ML, SHO, AMZ, TTK… (vazio = todos)
  ADD COLUMN tipo text,                                                 -- aula, processo, duvida, erro, ferramenta, script
  ADD COLUMN erros text[] NOT NULL DEFAULT '{}';                        -- etiquetas livres: "anúncio pausado", "ACOS alto"…
UPDATE treinos SET canais = ARRAY[canal] WHERE canal IS NOT NULL AND canais = '{}';
