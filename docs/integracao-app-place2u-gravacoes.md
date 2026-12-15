# Gravações das reuniões → APP Place2u → Google Drive

O sistema da consultoria (Place Prime) grava as reuniões do PlaceMeet. O APP Place2u, que já tem as pastas do Drive,
guarda cada gravação na pasta certa e devolve o arquivo. O Place Prime passa a tocar a gravação pelo Drive
(na reunião, na ficha do cliente e no painel do cliente).

## Ligar

No Place Prime: **Integrações › APP Place2u (gravações no Drive)**.

- **Endereço do APP**: a URL do APP que recebe o aviso (POST).
- **Token compartilhado**: gerado lá; o APP guarda o mesmo valor.
- **Apagar a cópia do servidor** (opcional): N dias depois de confirmada no Drive, o servidor apaga o arquivo local.

Depois de ligado, as gravações antigas que ainda estão no servidor também são enviadas (20 a cada 15 minutos).

## 1. Aviso: Place Prime → APP

`POST <endereço do APP>`

Cabeçalhos:
- `Content-Type: application/json`
- `Authorization: Bearer <token>`
- `X-Place-Evento: gravacao.pronta`
- `X-Place-Assinatura: sha256=<HMAC-SHA256 do corpo cru, chave = token, em hex>` (o APP deve conferir)

Corpo:

```json
{
  "versao": 1,
  "evento": "gravacao.pronta",
  "evento_id": "uuid da reunião",
  "reuniao": { "tipo": "reuniao_cliente", "titulo": "…", "inicio": "2026-12-15T15:00:00.000Z", "fim": "…",
               "conduziu": "Nome do consultor", "conduziu_email": "…", "participantes": ["…"] },
  "cliente": { "id": "uuid", "nome": "…", "empresa": "…", "cnpj": "…" },
  "arquivo": { "nome": "2026-12-15 12h00 · Consultor · Título.webm", "mime": "audio/webm",
               "baixar_url": "https://consultoria.playtodigital.com.br/api/public/gravacoes/<evento_id>/arquivo?exp=…&sig=…",
               "expira_em": "…" },
  "drive_sugerido": {
    "pasta": ["Reuniões", "Consultoria", "2026", "12 - Dezembro", "Empresa · 1a2b3c4d"],
    "atalhos": [["Prestadores", "Consultor", "2026", "12 - Dezembro"], ["Clientes", "Empresa · 1a2b3c4d", "Reuniões"]]
  },
  "confirmar_url": "https://consultoria.playtodigital.com.br/api/public/gravacoes/<evento_id>/drive"
}
```

- `cliente` vem `null` em reunião interna (vai para a pasta "Equipe").
- `drive_sugerido` é só sugestão: o APP pode usar a estrutura de pastas dele.
- O mesmo `evento_id` pode chegar mais de uma vez (reenvio): o APP deve tratar como a mesma gravação (não duplicar no Drive).

Resposta do APP:
- **Já subiu na hora**: `200 { "drive_file_id": "…", "drive_link": "https://drive.google.com/…" }` → fica confirmado.
- **Vai subir depois**: `202` (corpo qualquer) → o APP confirma pela rota do passo 3.
- Erro (4xx/5xx/sem resposta em 30 s) → o Place Prime tenta de novo (até 8 vezes, espaçando 15 min × tentativa).

## 2. Baixar o áudio: APP → Place Prime

`GET arquivo.baixar_url` (sem login; o link é assinado e vale 7 dias). Devolve o arquivo (`audio/webm`, opus, ~30 MB por hora).
Link vencido: peça de novo com um novo aviso (o Place Prime reenvia enquanto não estiver confirmado).

## 3. Confirmar: APP → Place Prime

`POST confirmar_url`

- `Authorization: Bearer <token>`
- Corpo: `{ "drive_file_id": "…", "drive_link": "https://drive.google.com/file/d/…/view" }`

Resposta `200 { "ok": true }`. A partir daí o player usa `https://drive.google.com/file/d/<drive_file_id>/preview`.

**Permissão no Drive**: para tocar dentro do sistema, o arquivo precisa estar acessível a quem vai assistir
(quem tem o link, ou a conta Google da pessoa logada). Sem isso o player mostra "Pedir acesso".

## Estados no Place Prime (tabela `gravacoes`)

`drive_status`: `pendente` → `enviado` (APP aceitou, falta confirmar) → `confirmado`; ou `falhou` (com `drive_erro`).
`local_apagado_em`: quando a cópia do servidor foi apagada.
