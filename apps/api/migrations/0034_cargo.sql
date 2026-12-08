-- Cargo é o único campo da equipe no painel (todos são prestadores de serviço); a função (consultor atende cliente) sai do cargo.
-- Quem ainda não tem cargo ganha o da função atual, para ninguém ficar em branco.
UPDATE especialistas SET cargo = CASE funcao WHEN 'consultor' THEN 'Consultor' ELSE 'Especialista' END WHERE cargo IS NULL OR cargo = '';
