-- Quem o cliente escolheu ser no jogo (id em AVATARES, packages/domain/src/jogo.ts). Vazio: ainda não escolheu.
ALTER TABLE jogos ADD COLUMN avatar text;
