# Place2u Consultoria: white label

A mesma base do painel da Place2u, vendida para outras consultorias, assessorias e mentorias. Cada compradora recebe um espaço próprio, que nasce vazio, num subdomínio dela, com a marca dela e as funções liberadas pelo plano que assinou.

## Como funciona

**Isolamento**
- Cada consultoria tem um schema próprio no Postgres (`t_<slug>`).
- A Place2u continua no schema `public`, no endereço de hoje.
- O host da requisição escolhe a consultoria: `<slug>.PLATAFORMA_DOMINIO` é aquela consultoria; qualquer outro host é a Place2u.

**Dados da plataforma** (schema `plataforma`):
- `consultorias`
- `planos` (módulos e limites)
- `eventos_pagamento` (webhooks recebidos)
- `config` (`vendas_abertas`, `trial_dias`)

**Estados de uma consultoria:** `aguardando` → `ativa` → `suspensa` / `cancelada`. Fora de `ativa`, a API responde 402 e o painel mostra "Assinatura pendente" com o link para pagar. A exceção é `aguardando` com teste grátis ainda válido.

**Planos:**
- Padrão: Essencial, Profissional e Escala.
- Cada plano define módulos (`base`, `funcionarios`, `whatsapp`, `ia`, `assinatura`, `setores`, `fechamento`, `duvidas`, `integracoes`) e limites de equipe e clientes.
- Tudo é editável em **Configurações › Plataforma (white label)**, visível só para os admins da Place2u.
- O que o plano não libera some do menu, e a API responde "disponível no plano X".

## Venda (VallePay)

1. A pessoa abre `/planos`, que só aparece com as vendas abertas no painel. Ela escolhe o plano e cria a conta: nome, consultoria, e-mail, a própria senha e o endereço.
2. A consultoria nasce como `aguardando`, já com o espaço criado e o login da dona ou do dono. A pessoa é levada ao **link do checkout** do plano com `?ref=<id da consultoria>`.
3. A VallePay confirma o pagamento e chama o webhook. A consultoria vira `ativa` e quem comprou recebe por e-mail "seu espaço está pronto: https://slug.dominio".
4. Cancelamento, reembolso ou estorno deixam a consultoria `suspensa`. Os dados ficam guardados, e um novo pagamento reativa tudo como estava.

### Webhook

`POST https://<domínio da Place2u>/api/plataforma/vallepay`

- **Corpo:** `{ "id": "<entrega>", "evento": "pedido.pago", "payload": { ... }, "criado_em": "..." }`. É o formato do `webhook-dispatch` do Litoral.
- **Assinatura:** cabeçalho `X-Litoral-Signature: sha256=<HMAC-SHA256 do corpo cru com VALLEPAY_WEBHOOK_SECRET>`.
- **Idempotência:** pelo `id` da entrega. Se a mesma entrega chegar de novo, a resposta é `{ok:true, repetido:true}`.
- **Eventos aceitos:** `pedido|assinatura|cobranca` + `.pago/.paga/.aprovado/.confirmado/.renovado` ativam. `.atrasado/.vencido` só ficam registrados. `.cancelado/.reembolsado/.estornado/.chargeback` suspendem.
- **Consultoria do pedido:** vem de `payload.origem_id`, ou de `payload.pedido.origem_id` / `payload.ref` / `payload.referencia`.
- **Troca de plano:** `payload.oferta_id` igual ao campo "Oferta na VallePay" do plano faz o upgrade ou downgrade.

### O que falta do lado da VallePay (repositório litoral-reservas)

1. **Pedido com referência:** ao criar o pedido a partir do link de oferta, gravar `vp_pedidos.origem = 'place2u-consultoria'` e `vp_pedidos.origem_id = <ref da URL>`. O `ref` é o id da consultoria.
2. **Eventos:** emitir `pedido.pago`, e na recorrência `assinatura.renovada` ou o equivalente, com `payload.origem_id` e `payload.oferta_id`.
3. **Cancelamento e reembolso:** emitir `pedido.cancelado` / `pedido.reembolsado` com o mesmo `origem_id`.
4. **Endpoint:** cadastrar em `webhook_endpoints` a URL acima, com o mesmo segredo de `VALLEPAY_WEBHOOK_SECRET`, ativo para esses eventos.

## Infra (produção)

- **Endereço das consultorias:** `PLATAFORMA_DOMINIO=consultoria.platedigital.com.br`. Cada consultoria fica em `<nome>.consultoria.platedigital.com.br` (o resolvedor aceita domínio de vários níveis).
- **DNS:** `*.consultoria.platedigital.com.br` e `entrada.consultoria.platedigital.com.br` apontando para o servidor.
- **TLS:** curinga com desafio DNS para `*.consultoria.platedigital.com.br`, ou certificado sob demanda (abaixo), que também serve os domínios próprios.
- **Proxy:** precisa repassar o `Host` original (ou `X-Forwarded-Host`).
- **Variáveis:**
  - `PLATAFORMA_DOMINIO=<domínio>`
  - `VALLEPAY_WEBHOOK_SECRET=<segredo>`
  - `SMTP_URL` / `SMTP_FROM` para o e-mail de "espaço pronto"
- **Migrations:** `npm run migrate` aplica a plataforma, a Place2u e todas as consultorias em uso. O boot da API faz o mesmo.
- **Arquivos:** os uploads de cada consultoria ficam em `UPLOAD_DIR/t/<slug>`. O WhatsApp de cada uma fica em `data/whatsapp-t/<slug>`.
- **Google:** o OAuth por pessoa usa um callback global (o `state` leva o slug). Não é preciso registrar um redirect por consultoria.
- **Desenvolvimento:** `http://<slug>.localhost:5183` já funciona sem configurar nada.

## Domínio próprio do cliente

1. **Configurar o domínio (módulo `dominio`, plano Escala):**
   - Em **Seu plano › Seu domínio**, o admin informa, por exemplo, `treinamentos.empresa.com.br`.
   - Ele cria um CNAME desse nome para `entrada.consultoria.platedigital.com.br` e clica em **Verificar**. A API confere o CNAME pelo DNS.
2. **Depois de verificado:**
   - A consultoria responde também nesse host.
   - Os links enviados (WhatsApp, e-mail, convites) passam a sair com o domínio dele.
3. **Certificado:**
   - O Caddy emite o certificado na primeira visita, sob demanda.
   - Antes de emitir, ele pergunta à API, e a API só libera domínio próprio verificado ou subdomínio de uma consultoria que existe.

```caddy
{
  on_demand_tls {
    ask http://127.0.0.1:3110/api/plataforma/tls-permitido
  }
}
https:// {
  tls { on_demand }
  reverse_proxy 127.0.0.1:3110
}
```

## Criar uma consultoria à mão

- **Pelo painel:** Configurações › Plataforma › **Criar consultoria**. Ela já nasce ativa, e a senha temporária aparece uma vez.
- **Pelo terminal:** `npm run consultoria:criar -- <slug> "<Nome>" <plano> <email do dono>`. Com `SENHA=...` define a senha; sem isso, gera uma e mostra.

## Remover uma consultoria (definitivo)

```sql
DROP SCHEMA t_<slug_com_underscore> CASCADE;
DELETE FROM plataforma.consultorias WHERE slug = '<slug>';
```

Depois, apagar `UPLOAD_DIR/t/<slug>` e `data/whatsapp-t/<slug>`.

## Limites conhecidos (ponytail)

- **Conexões:** um pool pequeno por schema (máx. 2, fecha ocioso em 20 s). Com centenas de consultorias ativas ao mesmo tempo, usar pgbouncer ou `SET LOCAL search_path` por transação (`apps/api/src/db.ts`).
- **Sala de vídeo:** a sinalização do PlaceMeet sem LiveKit não separa as salas por consultoria. Os códigos são aleatórios, então colisão é improvável.
- **Fora desta versão:** domínio próprio (CNAME), cobrança de excedente, exportar dados ao cancelar e métricas de MRR/churn.
