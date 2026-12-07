/**
 * Guia da reunião ("briefing" da agenda do Matheus, acoplado ao MVP): o que o consultor precisa lembrar antes e durante a reunião:
 * onde paramos, anotações, o que ficou da última (resumo, lição de casa a cobrar, próximos passos, pontos de atenção),
 * quanto o cliente entregou, temas sugeridos para hoje pelo nível e último diagnóstico.
 */
import { temas as T } from "@place2u/domain";
import { sql } from "../db.ts";
import { notFound } from "../lib/http.ts";

type Row = Record<string, any>;

export async function guiaDaReuniao(eventoId: string) {
  const [ev] = await sql<Row[]>`SELECT ev.id, ev.titulo, ev.inicio, ev.fim, ev.tipo, ev.status, ev.anotacoes, ev.contrato_id, ev.cliente_id, ev.especialista_id, cl.nome AS cliente_nome, cl.empresa, cl.nivel, cl.onde_paramos, cl.temas_feitos, k.tipo AS contrato_tipo, k.canais
    FROM eventos ev LEFT JOIN clientes cl ON cl.id = ev.cliente_id LEFT JOIN contratos k ON k.id = ev.contrato_id WHERE ev.id = ${eventoId}`;
  if (!ev) throw notFound("Reunião não encontrada.");
  const canais: string[] = ev.canais ?? [];
  const feitos: Record<string, string> = ev.temas_feitos ?? {};
  // última reunião realizada com plano (do mesmo cliente)
  const [ant] = ev.cliente_id ? await sql<Row[]>`SELECT ev.id, ev.inicio, p.resumo, p.termometro, p.licao_de_casa, p.proximos_passos, p.pontos_positivos, p.pontos_atencao, p.temas_abordados, p.temas_proxima, p.onde_paramos, p.aprovado_em
    FROM eventos ev JOIN planos p ON p.evento_id = ev.id WHERE ev.cliente_id = ${ev.cliente_id} AND ev.id <> ${ev.id} AND ev.inicio < ${ev.inicio} ORDER BY ev.inicio DESC LIMIT 1` : [];
  // lição de casa = tarefas do cliente nos contratos dele: abertas + feitas nos últimos 45 dias (para mostrar o que entregou)
  // + a revisão feita NESTA reunião (o consultor bate o checklist: feito · parcial · não fez · revisitar)
  const todas = ev.cliente_id ? await sql<Row[]>`SELECT t.id, t.titulo, t.responsavel, t.prazo, t.status, t.andamento, t.concluida_em, t.evento_id, t.passos,
      (SELECT jsonb_build_object('resultado', g.dados->>'resultado', 'observacao', g.dados->>'observacao', 'em', g.em) FROM tarefa_registros g WHERE g.tarefa_id = t.id AND g.tipo = 'revisada' AND g.evento_id = ${ev.id} ORDER BY g.seq DESC LIMIT 1) AS revisao
    FROM tarefas t JOIN contratos k ON k.id = t.contrato_id
    WHERE k.cliente_id = ${ev.cliente_id} AND t.status <> 'cancelada' AND (t.status = 'aberta' OR t.concluida_em > now() - interval '45 days' OR t.evento_id = ${ev.id}) ORDER BY t.responsavel = 'cliente' DESC, t.status = 'aberta' DESC, t.prazo NULLS LAST` : [];
  const nesta = todas.filter((t) => t.evento_id === ev.id);
  const tarefas = todas.filter((t) => t.evento_id !== ev.id);
  const doCliente = tarefas.filter((t) => t.responsavel === "cliente");
  const entregou = { feitas: doCliente.filter((t) => t.status === "feita").length, total: doCliente.length, atrasadas: doCliente.filter((t) => t.status === "aberta" && t.prazo && String(t.prazo).slice(0, 10) < new Date().toISOString().slice(0, 10)).length };
  const [diag] = ev.contrato_id ? await sql<Row[]>`SELECT canal, vendas, reputacao, anuncios, acos, nota, observacao, registrado_em FROM diagnosticos WHERE contrato_id = ${ev.contrato_id} ORDER BY registrado_em DESC, criado_em DESC LIMIT 1` : [];
  // temas para hoje: o que o plano anterior sugeriu + o próximo do nível
  const sugeridos: { id: string; motivo: string }[] = [...((ant?.temas_proxima ?? []) as { id: string; motivo: string }[])];
  for (const t of T.sugerirTemas(ev.nivel, canais, feitos, 12)) if (sugeridos.length < 5 && !sugeridos.some((s) => s.id === t.id)) sugeridos.push({ id: t.id, motivo: "Próximo tema do nível do cliente" });
  return {
    evento: { id: ev.id, titulo: ev.titulo, inicio: ev.inicio, fim: ev.fim, tipo: ev.tipo, status: ev.status, anotacoes: ev.anotacoes, contrato_id: ev.contrato_id },
    cliente: ev.cliente_id ? { id: ev.cliente_id, nome: ev.cliente_nome, empresa: ev.empresa, nivel: ev.nivel, canais, onde_paramos: ev.onde_paramos, contrato_tipo: ev.contrato_tipo } : null,
    anterior: ant ? { evento_id: ant.id, inicio: ant.inicio, resumo: ant.resumo, termometro: ant.termometro, licao_de_casa: ant.licao_de_casa ?? [], proximos_passos: ant.proximos_passos ?? [], pontos_positivos: ant.pontos_positivos ?? [], pontos_atencao: ant.pontos_atencao ?? [], aprovado: !!ant.aprovado_em } : null,
    tarefas, entregou, nesta_reuniao: nesta,
    temas_sugeridos: sugeridos.slice(0, 5).map((s) => ({ ...s, tema: T.temaPorId(s.id) })).filter((s) => s.tema),
    temas_feitos: feitos, ultimo_diagnostico: diag ?? null,
  };
}

/** Texto curto do guia para o copiloto ao vivo (entra no prompt da IA). */
export function guiaEmTexto(g: Awaited<ReturnType<typeof guiaDaReuniao>>): string {
  const l: string[] = [];
  if (g.cliente) l.push(`Cliente: ${g.cliente.empresa || g.cliente.nome} · nível ${g.cliente.nivel ?? "não informado"} · canais ${g.cliente.canais.join(", ") || "—"}`);
  if (g.cliente?.onde_paramos) l.push(`Onde paramos: ${g.cliente.onde_paramos}`);
  if (g.evento.anotacoes) l.push(`Anotações do consultor para hoje: ${g.evento.anotacoes}`);
  if (g.anterior?.resumo) l.push(`Última reunião: ${String(g.anterior.resumo).slice(0, 600)}`);
  const abertas = g.tarefas.filter((t) => t.responsavel === "cliente" && t.status === "aberta").map((t) => t.titulo);
  if (abertas.length) l.push(`Lição de casa do cliente em aberto (cobrar): ${abertas.join("; ")}`);
  if (g.anterior?.pontos_atencao?.length) l.push(`Pontos de atenção da última: ${(g.anterior.pontos_atencao as string[]).join("; ")}`);
  if (g.temas_sugeridos.length) l.push(`Temas sugeridos para hoje: ${g.temas_sugeridos.map((s) => s.tema!.titulo).join("; ")}`);
  if (g.ultimo_diagnostico) { const d = g.ultimo_diagnostico; l.push(`Último diagnóstico (${d.canal}): vendas ${d.vendas ?? "—"}, reputação ${d.reputacao ?? "—"}, anúncios ${d.anuncios ?? "—"}, ACOS ${d.acos ?? "—"}, nota ${d.nota ?? "—"}`); }
  return l.join("\n");
}
