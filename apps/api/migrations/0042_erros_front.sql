-- Erros de tela (tela branca, falha ao carregar parte do site): o navegador avisa o servidor
CREATE TABLE IF NOT EXISTS erros_front (
  id bigserial PRIMARY KEY,
  tipo text NOT NULL,          -- render | chunk | js | promessa
  rota text,
  mensagem text NOT NULL,
  detalhe text,
  versao text,                 -- qual index-*.js estava rodando
  navegador text,
  ocorrido_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS erros_front_quando ON erros_front (ocorrido_em DESC);
