# Conversa da equipe dentro do sistema

Hoje a comunicação interna da consultoria acontece no Discord. Este documento diz o que foi medido lá, o que isso exige do
sistema, como a primeira versão funciona e o que vem depois.

Fonte: leitura do Discord em 12/12/2026, somente leitura. Foram 107 canais de consultoria (9.293 mensagens; nos canais longos,
só as ~130 mais recentes) e 173 solicitações. Nenhum nome, telefone, documento ou acesso foi copiado para cá.

## 1. O que foi medido

| Sinal | Hoje | O que o sistema faz |
|---|---|---|
| Mensagens escritas por robô nos canais | 50% | Robô avisa a pessoa no sininho. Nunca escreve na conversa |
| Avisos de inatividade | 2.020, 22% de tudo | Já existe a fila de atendimento com dono e prazo. Não se repete aqui |
| Pedido interno com menção: 1ª resposta | 8 min na mediana, mas 17% passam de 24 h e 4% ficam sem resposta | Pedido só existe com dono e prazo. Venceu, o sistema cobra |
| Solicitações de análise ou caso (fórum) | 12% sem resposta de outra pessoa | Assunto "Análises para venda", com dono e prazo |
| Da venda até o consultor definido | 5,6 dias na mediana | Cada passagem vira pedido; o checklist D0–D7 já existe no contrato |
| Da venda até a 1ª reunião | 8 dias na mediana, até 22 | Idem |
| Um canal por cliente **e por marketplace** | O histórico do mesmo cliente fica partido | Uma conversa por cliente |
| Combinados | Somem no rolo da conversa | Tipo "Decisão", fixado na conversa |
| Senha escrita na conversa | 14 canais | O sistema recusa e aponta para o cofre de acessos |

## 2. Regras

1. **A conversa mora no cliente.** Nada de criar, nomear, mover ou arquivar canal: a conversa nasce com o cliente e fica na ficha dele.
2. **Poucos assuntos fixos** para o que não é de um cliente: Geral, Análises para venda, Dúvidas técnicas, Contratos e financeiro.
3. **Pedido tem uma pessoa e um prazo.** Não existe "pedir para todos".
4. **Robô não fala na conversa.** Avisa quem precisa agir.
5. **Senha não entra.** Vai para o cofre (ficha do cliente, aba Acesso).
6. **O cliente nunca vê.** Conversa com o cliente continua no WhatsApp e na fila de atendimento.

## 3. Como funciona

**Onde:** menu **Equipe** (`/canais`) e aba **Equipe** na ficha do cliente. É a mesma conversa nos dois lugares.

| Tipo | Para quê | O que acontece |
|---|---|---|
| Mensagem | Conversar | Conta como não lida para quem abre a lista |
| Pedido | Alguém precisa fazer algo | Escolhe quem faz e o prazo (2 h, 1, 3 ou 5 dias úteis). A pessoa recebe no sininho |
| Decisão | O que ficou combinado | Fica em "Em aberto e combinados", no topo |

**Vida de um pedido**

```
pedido feito ──► sininho do dono ──► resolvido (com a resposta) ──► sininho de quem pediu
      │                │
      │                └─ passar para outra pessoa: prazo novo, sininho do novo dono
      └─ venceu: sininho do dono e de quem pediu
              └─ mais de 1 dia útil vencido: sininho da gestão (admin e head)
```

**Quem vê**

| Perfil | Clientes | Assuntos |
|---|---|---|
| Diretoria, head, financeiro, administrativo, sucesso do cliente | Todos | Todos |
| Consultor, analista, vendas | A própria carteira, e onde recebeu ou fez um pedido | Todos |
| Marketing | Só onde recebeu ou fez um pedido | Todos |
| Cliente, prestador, closer avulso | Nenhum | Nenhum |

Quem recebe um pedido enxerga a conversa inteira daquele cliente. É de propósito: sem o contexto a pessoa teria que perguntar de novo.

A diretoria liga, desliga ou deixa só leitura por tipo de usuário em **Configurações › Permissões** ("Conversa da equipe").

## 4. Peças

| Peça | Arquivo |
|---|---|
| Regras sem banco (assuntos, prazos, cobrança, senha) | `packages/domain/src/canais.ts` |
| Tabelas `canal_mensagens` e `canal_leituras` | `apps/api/migrations/0065_conversa_da_equipe.sql` |
| API `/api/canais` | `apps/api/src/modules/canais.routes.ts` |
| Cobrança dos vencidos (tarefa `pedidos-equipe`, a cada 15 min) | `apps/api/src/modules/canais.service.ts` |
| Tela e conversa | `apps/web/src/pages/CanaisPage.tsx`, `apps/web/src/components/ConversaEquipe.tsx` |

Reaproveitado: sininho (`notificacoes`), horário útil (`atendimento.ts`), permissões por tela (`tipos-usuario.ts`), cofre de acessos,
histórico e o isolamento por consultoria do white label.

| Rota | Faz |
|---|---|
| `GET /api/canais` | Assuntos e clientes com não lidas e pedidos em aberto, mais os meus pedidos |
| `GET /api/canais/pessoas` | Quem pode receber pedido |
| `GET /api/canais/:canal/mensagens?antes=` | 100 mensagens por vez, mais o que está em aberto e combinado |
| `POST /api/canais/:canal/mensagens` | Mensagem, pedido ou decisão |
| `POST /api/canais/:canal/lido` | Marca como lida |
| `PATCH /api/canais/mensagens/:id` | Resolver com resposta, reabrir, passar para outra pessoa |
| `DELETE /api/canais/mensagens/:id` | Quem escreveu ou a diretoria. O histórico guarda quem apagou, sem o texto |

`:canal` é o id do cliente ou o assunto (`geral`, `vendas`, `tecnico`, `administrativo`).

## 5. Limites desta versão

- Atualiza a cada 15 segundos com a conversa aberta, não na hora.
- Sem arquivo, áudio ou imagem: cole o link do Drive.
- Aviso só pelo sininho do painel. Não há aviso no celular com o painel fechado.
- O feriado conta como dia útil no prazo (igual à fila de atendimento).
- Quem não tem ficha de parceiro não tem sininho: vê os pedidos na própria tela.
- O histórico do Discord não é importado.

## 6. Passagem do Discord

1. **Piloto:** uma carteira de consultoria, 2 semanas. Os pedidos passam a ser feitos só no sistema; o Discord continua aberto.
2. **Medir:** pedidos resolvidos no prazo, pedidos vencidos e dias da venda até a 1ª reunião, contra os números da seção 1.
3. **Todas as consultorias**, se o piloto melhorar esses números. Os robôs que escrevem nos canais são desligados um a um.
4. **Só depois:** assessoria, arquivos na conversa, aviso no celular e mensagem ao vivo, se a equipe sentir falta.
