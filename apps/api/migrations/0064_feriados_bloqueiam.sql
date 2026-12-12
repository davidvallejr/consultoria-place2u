-- Feriado da empresa fecha a agenda: estas três datas nasceram como "evento", mas são feriado nacional.
UPDATE datas_importantes SET tipo = 'feriado', atualizado_em = now()
 WHERE alcance = 'empresa' AND recorrente = 'anual' AND tipo = 'evento' AND lower(titulo) IN ('ano novo', 'natal', 'dia das crianças');
