/**
 * Consultoria: ao nascer o contrato, os encontros do período já ficam marcados com o cliente convidado (e-mail dele no evento do
 * Google). Distribui `reunioes_por_mes` por mês, do início ao fim do contrato, no primeiro horário livre do especialista a partir
 * do dia-alvo (espaçamento 30/reunioes_por_mes dias). Cada encontro é um evento reuniao_cliente normal: conta na cota, o cliente
 * pode remarcar pelo link, recebe lembretes.
 */
import { feriados } from "./datas-importantes.service.ts";
import { addDaysIso, slotsLivres, todaySP, type Intervalo, type Janelas } from "@place2u/domain";
import { sql } from "../db.ts";
import { criarEventoHub, freeBusy } from "./google.service.ts";
import { emitir } from "./automacao.service.ts";
import { linkSala } from "./sala.service.ts";
import { adaptar, prefixoTitulo } from "../plataforma/consultorias.service.ts";

type Row = Record<string, any>;
const TETO = 24; // ponytail: no máximo 24 encontros pré-marcados por contrato

export async function preAgendarEncontros(contratoId: string, criadoPor: string | null): Promise<{ marcados: number; sem_horario: string[] }> {
  const [k] = await sql<Row[]>`SELECT k.*, e.nome AS especialista_nome, e.email_google, e.janelas, cl.nome AS cliente_nome, cl.empresa, cl.email AS cliente_email
    FROM contratos k JOIN especialistas e ON e.id = k.especialista_id JOIN clientes cl ON cl.id = k.cliente_id WHERE k.id = ${contratoId}`;
  if (!k || k.reunioes_por_mes <= 0) return { marcados: 0, sem_horario: [] };
  const hoje = todaySP();
  const de = k.inicio > hoje ? k.inicio : hoje;
  const passo = Math.max(1, Math.floor(30 / k.reunioes_por_mes));
  // alvos: dia de início de cada mês + múltiplos do passo, dentro do contrato
  const alvos: string[] = [];
  const proximoMes = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 1)).toISOString().slice(0, 7);
  for (let m = de.slice(0, 7); `${m}-01` <= k.fim && alvos.length < TETO; m = proximoMes(m)) {
    for (let i = 0; i < k.reunioes_por_mes && alvos.length < TETO; i++) {
      const d = `${m}-${String(1 + i * passo).padStart(2, "0")}`;
      if (d >= de && d <= k.fim) alvos.push(d);
    }
  }
  const titulo = `${prefixoTitulo()}Reunião — ${k.empresa || k.cliente_nome} × ${k.especialista_nome}`;
  const ocupadosExtra: Intervalo[] = []; // os que acabamos de marcar, para não colidir entre si
  let marcados = 0; const sem: string[] = [];
  for (const alvo of alvos) {
    const ate = addDaysIso(alvo, 13) <= k.fim ? addDaysIso(alvo, 13) : k.fim;
    const deIso = new Date(`${alvo}T00:00:00-03:00`).toISOString(), ateIso = new Date(`${addDaysIso(ate, 1)}T00:00:00-03:00`).toISOString();
    const rows = await sql<Intervalo[]>`SELECT inicio, fim FROM eventos WHERE especialista_id = ${k.especialista_id} AND status = 'marcado' AND inicio < ${ateIso} AND fim > ${deIso}`;
    const fb = await freeBusy([k.email_google], deIso, ateIso);
    const ocupados = [...rows.map((r) => ({ inicio: new Date(r.inicio).toISOString(), fim: new Date(r.fim).toISOString() })), ...(fb[k.email_google] ?? []), ...ocupadosExtra];
    const slots = slotsLivres({ janelas: (k.janelas ?? {}) as Janelas, tipo: "reuniao_cliente", duracaoMin: k.duracao_min, de: alvo, ate, ocupados, feriados: (await feriados(alvo, ate)).keys(), agora: new Date().toISOString(), antecedenciaMinH: 24 });
    // ponytail: pega o primeiro horário livre da manhã ou da tarde mais próximo das 10h (bom para cliente) — primeiro slot já serve
    const s = slots.find((x) => x.inicio.slice(0, 7) === alvo.slice(0, 7)) ?? slots[0];
    if (!s) { sem.push(alvo); continue; }
    const [ev] = await sql<Row[]>`INSERT INTO eventos ${sql({ especialista_id: k.especialista_id, tipo: "reuniao_cliente", titulo, inicio: s.inicio, fim: s.fim, cliente_id: k.cliente_id, contrato_id: k.id, origem: "painel", criado_por: criadoPor, confirmacao: "pendente" })} RETURNING id, sala`;
    ocupadosExtra.push(s); marcados++;
    try {
      const g = await criarEventoHub({ titulo, descricao: `Sala PlaceMeet: ${linkSala(ev.sala)}`, inicio: s.inicio, fim: s.fim, convidados: [k.email_google, k.cliente_email].filter(Boolean) });
      if (g) await sql`UPDATE eventos SET google_event_id = ${g.google_event_id}, google_calendar = ${process.env.GOOGLE_AGENDA_HUB ?? null}, meet_link = ${g.meet_link} WHERE id = ${ev.id}`;
    } catch (e) { console.error("[google] pré-agenda:", (e as Error).message); }
    void emitir("reuniao.marcada", ev.id);
  }
  return { marcados, sem_horario: sem };
}
