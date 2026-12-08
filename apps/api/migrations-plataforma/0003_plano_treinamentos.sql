-- plano para quem só quer treinar e integrar a equipe (a porta "Treinar e integrar a sua equipe" da vitrine).
-- ponytail: preço e limites são ponto de partida; o painel da plataforma edita
INSERT INTO plataforma.planos (id, nome, preco_centavos, modulos, limite_equipe, limite_clientes, ordem) VALUES
  ('treinamentos', 'Treinamentos', 29700, ARRAY['base','setores','trilhas'], 50, 5, 4)
ON CONFLICT (id) DO NOTHING;
