/** Marketing (/gravar): escolhe a data e vê quem está livre para gravar nela; toca na pessoa, no horário, dá o título e marca. */
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { api } from "@/lib/api";
import { diaDe, hora } from "@/lib/agenda";
import { cap, fullDate } from "@/lib/format";
import { Avatar, Button, Field, Input, LoadError, PageHeader, Select, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";

interface Horario { inicio: string; fim: string }
interface Pessoa { id: string; nome: string; cargo: string | null; foto_url: string | null; livres: Horario[]; motivo: null | "ocupado" | "sem_horarios" | "nao_grava" | "feriado" }
const DURACOES = [30, 60, 90, 120, 180, 240, 300, 360, 480];
const duracaoTxt = (d: number) => (d < 60 ? `${d} min` : d % 60 ? `${Math.floor(d / 60)}h${d % 60}` : d === 480 ? "8 h (dia todo)" : `${d / 60} h`);
const somar = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** junta os horários de 30 em 30 min em faixas: "08:00 às 12:00, 14:00 às 21:00" */
function faixas(l: Horario[]) {
  const out: { ini: string; ult: string; fim: string }[] = [];
  for (const h of l) { const u = out.at(-1); if (u && Date.parse(h.inicio) - Date.parse(u.ult) <= 30 * 60_000) { u.ult = h.inicio; u.fim = h.fim; } else out.push({ ini: h.inicio, ult: h.inicio, fim: h.fim }); }
  return out.map((f) => `${hora(f.ini)} às ${hora(f.fim)}`).join(", ");
}

export default function GravarPage() {
  const qc = useQueryClient();
  const hoje = hojeSP();
  const [dia, setDia] = useState(hoje);
  const [duracao, setDuracao] = useState(60);
  const [busca, setBusca] = useState("");
  const [aberta, setAberta] = useState<string | null>(null);
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [titulo, setTitulo] = useState("");
  const q = useQuery({ queryKey: ["gravar", dia, duracao], enabled: !!dia, queryFn: () => api.get<{ pessoas: Pessoa[] }>(`/api/slots/gravacao?dia=${dia}&duracao=${duracao}`) });
  const limpar = () => { setAberta(null); setEscolhido(null); };
  const mudarDia = (d: string) => { if (d && d >= hoje) { setDia(d); limpar(); } };
  const marcar = useMutation({
    mutationFn: () => api.post<{ aviso: string | null }>("/api/eventos", { especialista_id: aberta, tipo: "gravacao", inicio: escolhido, duracao_min: duracao, titulo: `Gravação · ${titulo.trim()}` }),
    onSuccess: (r) => { toast.success(r.aviso ?? "Gravação marcada. Já está na agenda da pessoa."); limpar(); setTitulo(""); for (const k of ["agenda", "gravar", "escolher-horario"]) void qc.invalidateQueries({ queryKey: [k] }); },
    onError: (e) => { toast.error((e as Error).message); void qc.invalidateQueries({ queryKey: ["gravar"] }); },
  });
  const pessoas = useMemo(() => (q.data?.pessoas ?? []).filter((p) => semAcento(`${p.nome} ${p.cargo ?? ""}`).includes(semAcento(busca.trim()))), [q.data, busca]);
  const livres = pessoas.filter((p) => p.livres.length);
  const grupos = [
    { k: "ocupado", t: "Ocupados o dia todo", l: pessoas.filter((p) => p.motivo === "ocupado") },
    { k: "feriado", t: "Feriado: ninguém grava neste dia", l: pessoas.filter((p) => p.motivo === "feriado") },
    { k: "nao", t: "Não atendem gravação neste dia", l: pessoas.filter((p) => p.motivo === "nao_grava") },
    { k: "sem", t: "Ainda não definiram horários", l: pessoas.filter((p) => p.motivo === "sem_horarios"), nota: "Não dá para saber se estão livres. Peça para definirem em Primeiros passos › Diga em que horários você atende." },
  ].filter((g) => g.l.length);
  return (
    <div className="page py-6">
      <PageHeader title="Gravar conteúdo" subtitle="Escolha a data e veja quem está livre para gravar." />
      <div className="card mb-5 grid gap-3 p-5 sm:grid-cols-[auto_11rem_1fr]">
        <Field label="Data"><div className="flex items-center gap-1.5">
          <Button size="icon" variant="outline" aria-label="Dia anterior" disabled={dia <= hoje} onClick={() => mudarDia(somar(dia, -1))}><ChevronLeft className="h-4 w-4" /></Button>
          <Input type="date" min={hoje} value={dia} onChange={(e) => mudarDia(e.target.value)} className="w-44" aria-label="Data da gravação" />
          <Button size="icon" variant="outline" aria-label="Próximo dia" onClick={() => mudarDia(somar(dia, 1))}><ChevronRight className="h-4 w-4" /></Button>
        </div></Field>
        <Field label="Duração"><Select value={duracao} onChange={(e) => { setDuracao(Number(e.target.value)); limpar(); }}>{DURACOES.map((d) => <option key={d} value={d}>{duracaoTxt(d)}</option>)}</Select></Field>
        <Field label="Buscar pessoa"><Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou cargo" /></Field>
      </div>
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <div className="flex h-40 items-center justify-center"><Spinner className="h-7 w-7" /></div> : (
        <>
          <h2 className="mb-2 text-lg font-semibold">{livres.length ? `Livres neste dia: ${livres.length}` : "Ninguém livre neste dia"}<span className="ml-2 text-sm font-normal text-ink-muted">{cap(fullDate(dia))}</span></h2>
          {!livres.length && <p className="text-sm text-ink-muted">{busca ? "Nenhuma pessoa livre com esse nome." : "Tente outra data ou uma duração menor."}</p>}
          <ul className="space-y-2">
            {livres.map((p) => { const esta = aberta === p.id; return (
              <li key={p.id} className="rounded-2xl border border-line bg-surface shadow-card">
                <button type="button" aria-expanded={esta} onClick={() => { setEscolhido(null); setAberta(esta ? null : p.id); }} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                  <Avatar name={p.nome} className="h-9 w-9 text-xs" />
                  <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{p.nome}{p.cargo && <span className="font-normal text-ink-muted"> · {p.cargo}</span>}</span><span className="block text-sm text-ink-muted">Livre das {faixas(p.livres)}</span></span>
                  <ChevronDown className={cn("h-4 w-4 shrink-0 text-ink-muted transition", esta && "rotate-180")} />
                </button>
                {esta && (
                  <div className="border-t border-line px-4 py-4">
                    <p className="mb-2 text-sm font-semibold">Começar às</p>
                    <div className="flex flex-wrap gap-1.5">{p.livres.map((h) => <button key={h.inicio} type="button" aria-pressed={escolhido === h.inicio} onClick={() => setEscolhido(h.inicio)} className={cn("chip h-9 px-3 text-sm", escolhido === h.inicio && "chip-on")}>{hora(h.inicio)}</button>)}</div>
                    {escolhido && (
                      <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (titulo.trim()) marcar.mutate(); }}>
                        <div className="min-w-0 flex-1 basis-72"><Field label="Título do conteúdo" hint={`${cap(fullDate(diaDe(escolhido)))}, às ${hora(escolhido)}, ${duracaoTxt(duracao)}`}><Input autoFocus value={titulo} maxLength={180} onChange={(e) => setTitulo(e.target.value)} placeholder='Reels "3 erros no Mercado Livre"' /></Field></div>
                        <Button type="submit" className="mb-6" loading={marcar.isPending} disabled={!titulo.trim()}>Marcar gravação</Button>
                      </form>
                    )}
                  </div>
                )}
              </li>
            ); })}
          </ul>
          {grupos.map((g) => (
            <details key={g.k} className="mt-4 rounded-2xl border border-line px-4 py-3">
              <summary className="cursor-pointer text-sm font-semibold">{g.t}: {g.l.length}</summary>
              {g.nota && <p className="mt-2 text-sm text-ink-muted">{g.nota}</p>}
              <p className="mt-2 text-sm text-ink-muted">{g.l.map((p) => p.nome).join(", ")}</p>
            </details>
          ))}
        </>
      )}
    </div>
  );
}
