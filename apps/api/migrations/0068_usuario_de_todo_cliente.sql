-- Todo cliente tem os dois acessos: o link sem senha (clientes.token_publico) e o usuário dele.
-- Sem senha de propósito: entra pelo código no WhatsApp e cria a senha lá dentro. Quem já tem usuário (mesmo desligado) não muda.
-- E-mail repetido em dois clientes: fica com quem tem contrato ativo; o outro precisa de um e-mail próprio.
INSERT INTO usuarios (email, nome, papel, cliente_id, vinculo)
SELECT DISTINCT ON (c.email) c.email, c.nome, 'cliente', c.id, 'dono' FROM clientes c
WHERE c.email ~ '^[^@[:space:],;]+@[^@[:space:],;]+[.][^@[:space:],;]+$'
  AND NOT EXISTS (SELECT 1 FROM usuarios u WHERE u.cliente_id = c.id AND u.vinculo = 'dono')
ORDER BY c.email, EXISTS (SELECT 1 FROM contratos k WHERE k.cliente_id = c.id AND k.status = 'ativo') DESC, c.criado_em
ON CONFLICT DO NOTHING;
