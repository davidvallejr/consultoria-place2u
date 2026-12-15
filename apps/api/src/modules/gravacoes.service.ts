/**
 * Depois da reunião: gravação (Meet API → fallback upload + Whisper) → transcrição → plano por IA.
 *  - buscarGravacoes (job 15 min): reuniões de cliente já passadas sem gravação → tenta a Meet API; sem Google ou negado →
 *    linha 'aguardando' (o painel mostra "Subir gravação").
 *  - subirGravacao: arquivo de áudio/vídeo (ou transcrição colada) → fila Whisper (lib/transcricao.ts) → 'pronta' → gera o plano.
 *  - enviarParaDrive: toda gravação (arquivo da sala/upload ou a do Meet) vai para a pasta do cliente no Google Drive, em segundo plano.
 */
import { SEM_HISTORICO } from "./historico.service.ts";
import { createReadStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { drivePastas as DP } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { AppError } from "../lib/http.ts";
import { transcrever, transcricaoDisponivel } from "../lib/transcricao.ts";
import { copiarParaDrive, criarAtalho, driveAtivo, googleAtivo, gravacaoDoMeet, pastaPorCaminho, subirParaDrive } from "./google.service.ts";
import { pastaUploads } from "../plataforma/consultorias.service.ts";
import { gerarPlano } from "./plano.service.ts";

type Row = Record<string, any>;

/** Leva a gravação para o Drive da empresa, organizada por tipo / ano / mês / empresa (drivePastas.caminhosDrive), e cria atalhos
 *  na pasta de cada prestador (Prestadores/<Nome>/<ano>/<mês>) e na do cliente (Clientes/<Empresa>/Reuniões). Um arquivo, vários caminhos.
 *  Guarda drive_file_id + drive_link (o painel do cliente embute por aqui). Reunião sem cliente (interna, capacitação) vai para "Equipe".
 *  Falha no Drive = log + segue: nunca derruba transcrição nem plano. Sem GOOGLE_SA_JSON/GOOGLE_DRIVE_RAIZ não faz nada. */
export async function enviarParaDrive(eventoId: string, origem: { caminho: string; mime: string } | { copiarDe: string }) {
  if (!driveAtivo()) return;
  try {
    const [ev] = await sql<Row[]>`SELECT ev.id, ev.tipo, ev.inicio, ev.titulo, ev.participantes, e.nome AS pessoa, cl.id AS cliente_id, cl.nome AS cliente_nome, cl.empresa
      FROM eventos ev JOIN especialistas e ON e.id = ev.especialista_id
      LEFT JOIN clientes cl ON cl.id = coalesce(ev.cliente_id, (SELECT cliente_id FROM contratos WHERE id = ev.contrato_id)) WHERE ev.id = ${eventoId}`;
    if (!ev) return;
    const parts = (ev.participantes ?? []).length ? await sql<{ nome: string }[]>`SELECT nome FROM especialistas WHERE id = ANY(${ev.participantes})` : [];
    const plano = DP.caminhosDrive({ id: ev.id, tipo: ev.tipo, inicio: new Date(ev.inicio).toISOString(), titulo: ev.titulo ?? "Reunião", pessoa: ev.pessoa,
      participantes: parts.map((p) => p.nome), cliente: ev.cliente_id ? { id: ev.cliente_id, nome: ev.cliente_nome, empresa: ev.empresa } : null });
    const pasta = await pastaPorCaminho(plano.principal); if (!pasta) return;
    const r = "copiarDe" in origem ? await copiarParaDrive(origem.copiarDe, pasta, plano.arquivo) : await subirParaDrive(pasta, plano.arquivo + extname(origem.caminho), origem.mime, createReadStream(origem.caminho));
    if (!r) return;
    const atalhos: string[] = [];
    for (const caminho of plano.atalhos) {
      try { const p = await pastaPorCaminho(caminho); const a = p && await criarAtalho(r.drive_file_id, p, plano.arquivo); if (a) atalhos.push(a); }
      catch (e) { console.error("[drive] atalho", caminho.join("/"), (e as Error).message); }
    }
    await sql`UPDATE gravacoes SET drive_file_id = ${r.drive_file_id}, drive_link = ${r.drive_link}, drive_atalhos = ${sql.json(atalhos)} WHERE evento_id = ${eventoId}`;
  } catch (e) { console.error("[drive]", eventoId, (e as Error).message); }
}

export async function buscarGravacoes() {
  const pend = await sql<Row[]>`SELECT ev.id, ev.meet_link, e.email_google FROM eventos ev JOIN especialistas e ON e.id = ev.especialista_id
    LEFT JOIN gravacoes g ON g.evento_id = ev.id
    WHERE ev.tipo IN ('reuniao_cliente','encontro_consultoria','assessoria') AND ev.status IN ('marcado','realizado') AND ev.fim < now() AND ev.fim > now() - interval '30 days' AND g.id IS NULL AND ${SEM_HISTORICO} LIMIT 20`;
  for (const ev of pend) {
    // reunião passada sem status: vira realizada (o especialista marca "faltou" se for o caso)
    await sql`UPDATE eventos SET status = 'realizado', atualizado_em = now() WHERE id = ${ev.id} AND status = 'marcado'`;
    if (googleAtivo() && ev.meet_link) {
      try {
        const r = await gravacaoDoMeet(ev.meet_link, env.GOOGLE_AGENDA_HUB);
        if (r.encontrou) {
          await sql`INSERT INTO gravacoes (evento_id, fonte, drive_file_id, transcricao, transcricao_em, status) VALUES (${ev.id}, 'meet', ${r.drive_file_id}, ${r.transcricao}, ${r.transcricao ? sql`now()` : null}, ${r.transcricao ? "pronta" : "aguardando"})`;
          if (r.drive_file_id) await enviarParaDrive(ev.id, { copiarDe: r.drive_file_id }); // a gravação do Meet fica no Drive do hub: copia para a pasta do cliente
          if (r.transcricao) await gerarPlano(ev.id).catch((e) => console.error("[plano]", ev.id, (e as Error).message));
          continue;
        }
        // ponytail: a gravação pode demorar para ficar pronta; só depois de 2 h da reunião desistimos e abrimos o upload manual
        const [tarde] = await sql`SELECT 1 FROM eventos WHERE id = ${ev.id} AND fim < now() - interval '2 hours'`;
        if (!tarde) continue;
      } catch (e) { console.error("[gravacoes] meet api:", (e as Error).message); }
    }
    await sql`INSERT INTO gravacoes (evento_id, fonte, status) VALUES (${ev.id}, 'upload', 'aguardando') ON CONFLICT (evento_id) DO NOTHING`;
  }
}

/** Upload manual: salva o arquivo e transcreve com Whisper em segundo plano; transcrição colada pula o Whisper. */
export async function subirGravacao(eventoId: string, arquivo: File | null, transcricaoColada: string | null) {
  const [ev] = await sql<Row[]>`SELECT id, tipo FROM eventos WHERE id = ${eventoId}`;
  if (!ev) throw new AppError(404, "Evento não encontrado.");
  if (!arquivo && !transcricaoColada) throw new AppError(422, "Envie o arquivo da gravação ou cole a transcrição.");
  let arquivo_url: string | null = null, caminho: string | null = null;
  if (arquivo) {
    const ext = (extname(arquivo.name) || ".mp4").toLowerCase().slice(0, 8);
    const dir = join(pastaUploads(), "gravacoes");
    await mkdir(dir, { recursive: true });
    caminho = join(dir, `${eventoId}${ext}`);
    await writeFile(caminho, Buffer.from(await arquivo.arrayBuffer()));
    arquivo_url = `/files/gravacoes/${eventoId}${ext}`;
  }
  return registrarGravacao(ev, caminho, arquivo_url, arquivo?.type || "application/octet-stream", transcricaoColada);
}

/** Arquivo já salvo em uploads/gravacoes (upload inteiro ou montado das partes da sala) → linha, Drive, transcrição e plano. */
export async function registrarGravacao(ev: Row, caminho: string | null, arquivo_url: string | null, mime: string, transcricaoNova: string | null) {
  const eventoId = ev.id as string;
  // a sala já pode ter guardado a transcrição ao vivo: o arquivo que chega depois não a apaga nem marca "falhou"
  const [jaTem] = transcricaoNova ? [] : await sql<Row[]>`SELECT transcricao FROM gravacoes WHERE evento_id = ${eventoId} AND length(coalesce(transcricao, '')) > 40`;
  const transcricaoColada = transcricaoNova ?? (jaTem?.transcricao as string | undefined) ?? null;
  const pronta = !!transcricaoColada;
  const whisper = !pronta && (await transcricaoDisponivel());
  const status = pronta ? "pronta" : whisper ? "transcrevendo" : "falhou";
  const erro = !pronta && !whisper ? "Whisper não instalado neste servidor: cole a transcrição manualmente." : null;
  await sql`INSERT INTO gravacoes (evento_id, fonte, arquivo_url, transcricao, transcricao_em, status, erro)
    VALUES (${eventoId}, 'upload', ${arquivo_url}, ${transcricaoColada}, ${pronta ? sql`now()` : null}, ${status}, ${erro})
    ON CONFLICT (evento_id) DO UPDATE SET fonte = 'upload', arquivo_url = coalesce(EXCLUDED.arquivo_url, gravacoes.arquivo_url), transcricao = coalesce(EXCLUDED.transcricao, gravacoes.transcricao),
      transcricao_em = coalesce(EXCLUDED.transcricao_em, gravacoes.transcricao_em), status = EXCLUDED.status, erro = EXCLUDED.erro`;
  if (caminho) void enviarParaDrive(eventoId, { caminho, mime }); // em segundo plano; a linha já existe
  // reunião de venda de vendedor: a gravação e o copiloto vão ao negócio no CRM (fila; só sai com a chave configurada)
  if (arquivo_url) void import("./crm-reunioes.service.ts").then(async (m) => { await m.mandarAoCRM(eventoId, "gravacao", arquivo_url); await m.mandarAoCRM(eventoId, "copiloto", `gravacao-${arquivo_url}`); }).catch((e) => console.error("[crm-reunioes]", (e as Error).message));
  if (pronta && ev.tipo === "fechamento") return { status }; // venda: sem plano de ação; a transcrição fica como prova
  if (pronta) { void gerarPlano(eventoId).catch((e) => console.error("[plano]", eventoId, (e as Error).message)); return { status }; }
  if (whisper && caminho) {
    void transcrever(caminho).then(async (texto) => {
      if (!texto) { await sql`UPDATE gravacoes SET status = 'falhou', erro = 'Whisper não devolveu texto. Cole a transcrição manualmente.' WHERE evento_id = ${eventoId}`; return; }
      await sql`UPDATE gravacoes SET transcricao = ${texto}, transcricao_em = now(), status = 'pronta', erro = NULL WHERE evento_id = ${eventoId}`;
      await gerarPlano(eventoId).catch((e) => console.error("[plano]", eventoId, (e as Error).message));
    });
  }
  return { status, erro };
}
