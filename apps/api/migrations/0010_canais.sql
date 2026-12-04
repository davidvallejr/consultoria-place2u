-- Squads por canal: cada pessoa atende canais (ML, SHO, AMZ, TTK, Legacy). Filtro "squad" na agenda.
ALTER TABLE especialistas ADD COLUMN canais text[] NOT NULL DEFAULT '{}';
