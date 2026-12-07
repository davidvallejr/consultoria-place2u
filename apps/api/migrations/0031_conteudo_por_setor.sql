-- Conteúdo por setor: cada pessoa da equipe tem setores (o que vê) e setores que coordena (o que constrói). Admin/gestão vê tudo.
-- O "para quem" (treinos.publicos, cursos.publicos) passa a valer como acesso; vazio = todo o time.
ALTER TABLE usuarios ADD COLUMN setores text[] NOT NULL DEFAULT '{}', ADD COLUMN coordena text[] NOT NULL DEFAULT '{}';
-- ponto de partida pelo cargo/área do CRM (o admin ajusta em Pessoas)
UPDATE usuarios u SET setores = x.s FROM (
  SELECT e.usuario_id, array_remove(ARRAY[
    CASE WHEN e.cargo ILIKE 'consultor%' OR e.area ILIKE '%assessoria%' OR e.area ILIKE '%consultoria%' THEN 'consultor' END,
    CASE WHEN e.area ILIKE '%consultoria%' THEN 'consultor_consultoria' END,
    CASE WHEN e.cargo ILIKE '%especialista%' OR e.funcao = 'especialista' THEN 'especialista' END,
    CASE WHEN e.cargo ILIKE 'atendimento%' THEN 'atendimento' END,
    CASE WHEN e.cargo ILIKE 'closer%' THEN 'comercial' END], NULL) AS s
  FROM especialistas e WHERE e.usuario_id IS NOT NULL) x
WHERE u.id = x.usuario_id;
UPDATE usuarios SET setores = array_append(setores, 'marketing') WHERE papel = 'marketing' AND NOT 'marketing' = ANY(setores);
-- cursos: quem da equipe vê (vazio = todos) e, para clientes, só quem tem certos produtos (vazio = todos)
ALTER TABLE cursos ADD COLUMN publicos text[] NOT NULL DEFAULT '{}', ADD COLUMN produtos text[] NOT NULL DEFAULT '{}';
