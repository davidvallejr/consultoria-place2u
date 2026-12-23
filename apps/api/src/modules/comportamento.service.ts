/** Junta as medidas do cliente (8 semanas contra as 8 anteriores) e guarda o que a equipe registra. Regras em domain/comportamento.ts. */
import { comportamento as B, todaySP } from "@place2u/domain";
import { sql } from "../db.ts";
import { audit } from "../lib/audit.ts";
import { propor, type Pessoa } from "./dna.service.ts";

type Row = Record<string, any>;
export async function medidas(clienteId: string): Promise<B.Medidas> {
  const hoje = todaySP(), J = B.JANELA;
  // uma linha por fonte e janela (0 = agora, 1 = antes): quantos de quantos
  const rs = await sql<{ fonte: string; janela: number; de: number; total: number }[]>`
    WITH ks AS (SELECT id FROM contratos WHERE cliente_id = ${clienteId}), x AS (
      SELECT 'encontros' AS fonte, (inicio AT TIME ZONE 'America/Sao_Paulo')::date AS dia, (status <> 'faltou')::int AS de, 1 AS total FROM eventos
        WHERE (contrato_id IN (SELECT id FROM ks) OR (contrato_id IS NULL AND cliente_id = ${clienteId})) AND tipo IN ('reuniao_cliente','encontro_consultoria','assessoria') AND fim <= now() AND status IN ('realizado','marcado','faltou')
      UNION ALL SELECT CASE WHEN treino_id IS NULL THEN 'tarefas' ELSE 'aulas' END, prazo, (status = 'feita')::int, 1 FROM tarefas WHERE contrato_id IN (SELECT id FROM ks) AND responsavel = 'cliente' AND status IN ('aberta','feita') AND prazo < ${hoje}::date
      UNION ALL SELECT 'mensagens', (recebida_em AT TIME ZONE 'America/Sao_Paulo')::date, (sentimento NOT IN ('irritado','frustrado'))::int, 1 FROM atendimentos WHERE cliente_id = ${clienteId} AND tipo <> 'automatica'
      UNION ALL SELECT 'notas', (atualizado_em AT TIME ZONE 'America/Sao_Paulo')::date, nota, 1 FROM avaliacoes WHERE cliente_id = ${clienteId} AND fonte = 'reuniao')
    SELECT fonte, (${hoje}::date - dia) / ${J}::int AS janela, sum(de)::int AS de, sum(total)::int AS total FROM x WHERE dia > ${hoje}::date - 2 * ${J}::int AND dia <= ${hoje}::date GROUP BY 1, 2`;
  const par = (f: string): [B.Conta, B.Conta] => [0, 1].map((j) => { const r = rs.find((x) => x.fonte === f && x.janela === j); return { de: r?.de ?? 0, total: r?.total ?? 0 }; }) as [B.Conta, B.Conta];
  const [o] = await sql<Row[]>`SELECT (SELECT count(*)::int FROM tarefas t JOIN contratos k ON k.id = t.contrato_id WHERE k.cliente_id = ${clienteId} AND k.status = 'ativo' AND t.responsavel <> 'cliente' AND t.status = 'aberta' AND t.prazo < ${hoje}::date) AS nossas,
      (SELECT count(*)::int FROM atendimentos WHERE cliente_id = ${clienteId} AND status = 'aberto' AND prazo_em < now()) AS sem_resposta,
      EXISTS (SELECT 1 FROM contratos WHERE cliente_id = ${clienteId} AND status = 'ativo' AND (meta_vendas IS NOT NULL OR meta_texto <> '')) AS tem_meta,
      (SELECT coalesce(json_agg(json_build_object('motivo', motivo, 'nota', nota, 'em', criado_em) ORDER BY criado_em DESC), '[]') FROM onboarding_contatos WHERE cliente_id = ${clienteId} AND criado_em > now() - make_interval(days => ${J}::int)) AS declarado`;
  return { encontros: par("encontros"), tarefas: par("tarefas"), aulas: par("aulas"), mensagens: par("mensagens"), notas: par("notas"), nossas_atrasadas: o!.nossas, sem_resposta: o!.sem_resposta, tem_meta: o!.tem_meta, declarado: o!.declarado };
}
export const lerCliente = async (clienteId: string) => B.ler(await medidas(clienteId));

export async function ficha(clienteId: string) {
  const tendencias = await sql<Row[]>`SELECT tendencia, evidencia, por_nome, em FROM cliente_tendencias WHERE cliente_id = ${clienteId} ORDER BY em DESC`;
  const registros = await sql<Row[]>`SELECT id, hipotese, acertou, feito, resposta, ajudou, por_nome, em FROM cliente_intervencoes WHERE cliente_id = ${clienteId} ORDER BY em DESC LIMIT 20`;
  return { leitura: await lerCliente(clienteId), tendencias, registros };
}
export async function marcar(clienteId: string, t: B.Tendencia, evidencia: string | null, por: Pessoa) {
  if (evidencia) await sql`INSERT INTO cliente_tendencias (cliente_id, tendencia, evidencia, por, por_nome) VALUES (${clienteId}, ${t}, ${evidencia}, ${por.id}, ${por.nome})
    ON CONFLICT (cliente_id, tendencia) DO UPDATE SET evidencia = EXCLUDED.evidencia, por = EXCLUDED.por, por_nome = EXCLUDED.por_nome, em = now()`;
  else await sql`DELETE FROM cliente_tendencias WHERE cliente_id = ${clienteId} AND tendencia = ${t}`;
  await audit(sql, { userId: por.id, entidade: "cliente", entidadeId: clienteId, acao: evidencia ? "tendencia" : "tendencia_tirar", depois: { tendencia: t, evidencia } });
}
/** o que foi feito e se ajudou. `licao` é o aprendizado geral: vira proposta no DNA e só vale depois da aprovação da diretoria. */
export async function registrar(clienteId: string, b: { hipotese: B.HipoteseK; acertou: boolean; feito: string; resposta?: string | null; ajudou?: boolean | null; licao?: string | null }, por: Pessoa) {
  await sql`INSERT INTO cliente_intervencoes (cliente_id, hipotese, acertou, feito, resposta, ajudou, leitura, por, por_nome)
    VALUES (${clienteId}, ${b.hipotese}, ${b.acertou}, ${b.feito}, ${b.resposta || null}, ${b.ajudou ?? null}, ${sql.json((await lerCliente(clienteId)) as never)}, ${por.id}, ${por.nome})`;
  if (b.licao) await propor({ secao: "experiencia", titulo: `Comportamento: ${B.HIPOTESES[b.hipotese].nome.toLowerCase()}`, texto: b.licao, motivo: `Veio de um atendimento. ${b.acertou ? "A leitura do sistema estava certa." : "A leitura do sistema estava errada."}`, onde: ["plano", "ao_vivo", "decisoes"] }, por);
}
