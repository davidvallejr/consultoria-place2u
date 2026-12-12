/**
 * Rituais recorrentes da equipe: a cada hora (e ao salvar um ritual) o sistema materializa as próximas ocorrências como eventos
 * (origem 'painel', confirmados), na agenda do dono e dos participantes. Ocorrência que cruza outro compromisso do dono é
 * pulada e registrada no log (a trava do banco recusa) — o gestor vê o buraco na agenda e decide.
 */
import { addDaysIso, diaSemanaDe, horaSP, todaySP, DIAS_SEMANA } from "@place2u/domain";
import { sql } from "../db.ts";
import { feriados } from "./datas-importantes.service.ts";

type Row = Record<string, any>;

/** datas (YYYY-MM-DD) das próximas ocorrências do ritual a partir de hoje */
export function ocorrencias(r: { dia_semana: number; periodicidade: string; semanas_a_frente: number; criado_em: string | Date }, hoje: string): string[] {
  const alvo = DIAS_SEMANA[r.dia_semana];
  const base = new Date(r.criado_em).toISOString().slice(0, 10);
  const out: string[] = [];
  for (let d = hoje, i = 0; i < r.semanas_a_frente * 7; d = addDaysIso(d, 1), i++) {
    if (diaSemanaDe(d) !== alvo) continue;
    if (r.periodicidade === "quinzenal") { const semanas = Math.floor((Date.parse(d) - Date.parse(base)) / (7 * 86400_000)); if (semanas % 2 !== 0) continue; }
    if (r.periodicidade === "mensal" && Number(d.slice(8, 10)) > 7) continue; // primeira ocorrência do dia da semana no mês
    out.push(d);
  }
  return out;
}

export async function gerarRituais(apenas?: string): Promise<number> {
  const hoje = todaySP();
  const rituais = await sql<Row[]>`SELECT r.*, e.nome AS dono FROM rituais r JOIN especialistas e ON e.id = r.dono_id WHERE r.ativo ${apenas ? sql`AND r.id = ${apenas}` : sql``}`;
  let criados = 0;
  const fechado = await feriados(hoje, addDaysIso(hoje, 400));
  for (const r of rituais) {
    for (const dia of ocorrencias(r as { dia_semana: number; periodicidade: string; semanas_a_frente: number; criado_em: string }, hoje)) {
      if (fechado.has(dia)) continue; // feriado: a reunião da semana não acontece
      const inicio = horaSP(dia, r.hora), fim = new Date(new Date(inicio).getTime() + r.duracao_min * 60_000).toISOString();
      if (inicio < new Date().toISOString()) continue;
      try {
        const [ev] = await sql`INSERT INTO eventos (especialista_id, tipo, titulo, inicio, fim, participantes, origem, confirmacao, ritual_id)
          VALUES (${r.dono_id}, ${r.tipo}, ${`[Place2u] ${r.nome}`}, ${inicio}, ${fim}, ${r.participantes}, 'painel', 'confirmado', ${r.id}) ON CONFLICT DO NOTHING RETURNING id`;
        if (ev) criados++;
      } catch (e) { console.warn(`[rituais] ${r.nome} em ${dia} ${r.hora}: ${(e as Error).message.slice(0, 80)}`); }
    }
  }
  return criados;
}
