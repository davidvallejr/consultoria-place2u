-- Tipo de usuário (consultor, CS, growth, SDR…): decide quais telas a pessoa vê. NULL = automático pelo perfil e cargo.
-- O alcance dos dados continua em usuarios.papel. O que cada tipo vê fica em config 'telas_por_tipo'.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS tipo_uso text;
