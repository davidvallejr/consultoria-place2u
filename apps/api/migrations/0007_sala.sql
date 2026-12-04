-- PlaceMeet: toda reunião nasce com uma sala própria (link PUBLIC_URL/sala/<codigo>), independente do Google Meet.
ALTER TABLE eventos ADD COLUMN sala text UNIQUE;
UPDATE eventos SET sala = novo_token(5) WHERE sala IS NULL AND tipo IN ('reuniao_cliente','encontro_consultoria','assessoria','gravacao','interno');
ALTER TABLE eventos ALTER COLUMN sala SET DEFAULT novo_token(5);
