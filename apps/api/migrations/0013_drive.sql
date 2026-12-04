-- Gravações na pasta do cliente no Google Drive (Drive compartilhado "Clientes" em GOOGLE_DRIVE_RAIZ).
ALTER TABLE clientes ADD COLUMN drive_folder_id text;
ALTER TABLE gravacoes ADD COLUMN drive_link text; -- webViewLink; drive_file_id já existia (gravação do Meet)
