-- Nível na fila das consultorias (consultoria → especialista → assessoria → head → analista → externo) e as pastas do Drive.
ALTER TABLE especialistas ADD COLUMN IF NOT EXISTS nivel_fila text CHECK (nivel_fila IN ('consultoria','especialista','assessoria','head','analista','externo'));
-- pasta pessoal do prestador no Drive da empresa (Prestadores/<Nome>) — preenchida na primeira gravação
ALTER TABLE especialistas ADD COLUMN IF NOT EXISTS drive_folder_id text;
-- arquivos do Drive de cada gravação além do principal (atalhos nas pastas do prestador e do cliente)
ALTER TABLE gravacoes ADD COLUMN IF NOT EXISTS drive_atalhos jsonb NOT NULL DEFAULT '[]';
