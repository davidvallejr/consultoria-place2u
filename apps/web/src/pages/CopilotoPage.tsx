/**
 * Copiloto ao vivo (/copiloto/:eventoId): abre ao lado do Meet. O navegador transcreve o áudio (Web Speech API, pt-BR, só no
 * Chrome/Edge) e a cada ~2 min a IA devolve o termômetro (vendendo/neutro/perdendo), objeções e o que falar agora.
 * "Encerrar" salva a transcrição como gravação da reunião → plano de ação é gerado.
 *  ponytail: pega o microfone, então capta o cliente pelo alto-falante (sem fone de ouvido). Captura do áudio da aba fica para depois.
 */
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Mic, MicOff, Sparkles, Square } from "lucide-react";
import { api } from "@/lib/api";
import { hora, type Evento } from "@/lib/agenda";
import { Button, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";
import { GuiaReuniao } from "@/components/GuiaReuniao";
import { EncerrarFechamento, EnviosCRM, RoteiroFechamento } from "@/components/FechamentoCRM";

interface Leitura { nota: number; leitura: "vendendo" | "neutro" | "perdendo"; sinais: string[]; riscos: string[]; objecoes: string[]; sugestao: string; proximo_passo: string; cumprindo_objetivo?: boolean; falta?: string[]; origem?: "ia" | "heuristica" }
const COR = { vendendo: "#047857", neutro: "#b45309", perdendo: "#dd3c20" };
const INTERVALO_MS = 90_000, MIN_NOVOS = 200;

/** O copiloto em si (transcrição + termômetro). `compacto` = dentro da sala PlaceMeet (sem cabeçalho e sem link do Meet). */
export function Copiloto({ id, compacto }: { id: string; compacto?: boolean }) {
  const ev = useQuery({ queryKey: ["evento", id], queryFn: () => api.get<Evento>(`/api/eventos/${id}`) });
  const suportado = typeof window !== "undefined" && ("webkitSpeechRecognition" in window || "SpeechRecognition" in window);
  const rec = useRef<any>(null);
  const [gravando, setGravando] = useState(false);
  const [texto, setTexto] = useState("");
  const [parcial, setParcial] = useState("");
  const [leitura, setLeitura] = useState<Leitura | null>(null);
  const [fechar, setFechar] = useState(false);
  const [historico, setHistorico] = useState<{ em: string; nota: number }[]>([]);
  const ultimoLido = useRef(0);
  const ler = useMutation({
    mutationFn: (t: string) => api.post<Leitura>(`/api/eventos/${id}/copiloto`, { texto: t }),
    onSuccess: (r) => { setLeitura(r); setHistorico((h) => [...h, { em: new Date().toISOString(), nota: r.nota }]); },
    onError: (e) => toast.error((e as Error).message),
  });
  const encerrar = useMutation({
    mutationFn: () => { const fd = new FormData(); fd.append("transcricao", texto.trim()); return api.post(`/api/eventos/${id}/gravacao`, fd); },
    onSuccess: () => toast.success(ev.data?.tipo === "fechamento" ? "Transcrição salva na reunião." : "Transcrição salva. O plano de ação está sendo gerado — veja no painel da reunião."),
    onError: (e) => toast.error((e as Error).message),
  });

  function iniciar() {
    const SR = (window as any).webkitSpeechRecognition ?? (window as any).SpeechRecognition;
    const r = new SR();
    r.lang = "pt-BR"; r.continuous = true; r.interimResults = true;
    r.onresult = (e: any) => {
      let fim = "", meio = "";
      for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript; if (e.results[i].isFinal) fim += t + " "; else meio += t; }
      if (fim) setTexto((x) => x + fim);
      setParcial(meio);
    };
    r.onerror = (e: any) => { if (e.error !== "no-speech") toast.error(`Microfone: ${e.error}`); };
    r.onend = () => { if (rec.current === r) r.start(); }; // o Chrome para sozinho de tempos em tempos; religa
    rec.current = r; r.start(); setGravando(true);
  }
  function parar() { const r = rec.current; rec.current = null; r?.stop(); setGravando(false); setParcial(""); }
  useEffect(() => () => { rec.current?.stop(); rec.current = null; }, []);
  // dentro da sala PlaceMeet começa a ouvir sozinho: a leitura em tempo real não pode depender de alguém lembrar de clicar
  useEffect(() => { if (compacto && suportado && !rec.current) { try { iniciar(); } catch { /* sem microfone: o botão continua lá */ } } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // leitura periódica: a cada 2 min se houver fala nova suficiente
  useEffect(() => {
    if (!gravando) return;
    const t = setInterval(() => { if (texto.length - ultimoLido.current >= MIN_NOVOS && !ler.isPending) { ultimoLido.current = texto.length; ler.mutate(texto); } }, INTERVALO_MS);
    return () => clearInterval(t);
  }, [gravando, texto, ler]);

  const e = ev.data;
  const venda = e?.tipo === "fechamento";
  return (
    <div className={compacto ? "space-y-3" : "page py-5"}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {!compacto && <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold tracking-tight">{venda ? "Coach de fechamento" : "Copiloto ao vivo"}</h1>
          <p className="truncate text-sm text-ink-muted">{e ? `${e.titulo.replace(/^\[Place2u\]\s*/, "")} · ${hora(e.inicio)}–${hora(e.fim)}` : ev.isLoading ? "…" : "Reunião não encontrada."}</p>
        </div>}
        {!compacto && e?.meet_link && <a href={e.meet_link} target="_blank" rel="noreferrer" className="chip h-9">Abrir Meet</a>}
        {!gravando ? <Button onClick={iniciar} disabled={!suportado}><Mic className="h-4 w-4" />Começar a ouvir</Button> : <Button variant="outline" onClick={parar}><MicOff className="h-4 w-4" />Pausar</Button>}
        <Button variant="dark" disabled={texto.trim().length < 40} loading={encerrar.isPending} onClick={() => { parar(); if (venda) { if (texto.trim().length >= 40) encerrar.mutate(); setFechar(true); } else if (confirm("Encerrar e salvar a transcrição como gravação desta reunião?")) encerrar.mutate(); }}><Square className="h-4 w-4" />{venda ? "Encerrar e registrar no CRM" : "Encerrar e gerar plano"}</Button>
      </div>
      {!suportado && <p className="mb-4 rounded-2xl bg-coral-950 px-4 py-3 text-sm text-coral-700">Este navegador não transcreve áudio. Use o Chrome ou o Edge.</p>}
      {!compacto && <p className="mb-4 text-xs text-ink-muted">Capta pelo microfone: sem fone de ouvido, o som do cliente sai no alto-falante e entra também. Avise o cliente que a reunião está sendo transcrita.</p>}
      <div className={compacto ? "space-y-3" : "grid gap-4 lg:grid-cols-[1fr_380px]"}>
        <section className="card p-5">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold">{gravando && <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-coral-500" />}Transcrição {gravando ? "(ouvindo…)" : ""}<span className="ml-auto text-xs font-normal text-ink-soft">{texto.length} caracteres</span></div>
          <div className={cn("overflow-y-auto whitespace-pre-wrap rounded-2xl bg-canvas p-3 text-sm leading-relaxed", compacto ? "max-h-[28vh] min-h-[120px]" : "max-h-[60vh] min-h-[240px]")}>{texto}<span className="text-ink-soft">{parcial}</span>{!texto && !parcial && <span className="text-ink-soft">Clique em “Começar a ouvir”. A primeira leitura da IA vem depois de ~2 minutos de conversa.</span>}</div>
          <div className="mt-2"><Button size="sm" variant="outline" loading={ler.isPending} disabled={texto.length < 40} onClick={() => { ultimoLido.current = texto.length; ler.mutate(texto); }}><Sparkles className="h-3.5 w-3.5 text-brand-600" />Ler agora</Button></div>
        </section>
        <aside className="space-y-3">
          <section className="card p-5">
            <p className="text-xs font-semibold uppercase text-ink-soft">Termômetro</p>
            {!leitura ? <p className="mt-2 text-sm text-ink-muted">{ler.isPending ? <Spinner /> : "Sem leitura ainda."}</p> : (
              <>
                <div className="mt-1 flex items-center gap-2"><span className="text-3xl font-bold tabular-nums" style={{ color: COR[leitura.leitura] }}>{leitura.nota}</span><span className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white" style={{ background: COR[leitura.leitura] }}>{leitura.leitura}</span></div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full transition-all" style={{ width: `${leitura.nota}%`, background: COR[leitura.leitura] }} /></div>
                {leitura.origem === "heuristica" && <p className="mt-1 text-[11px] text-ink-soft">leitura por palavras-chave — o gestor liga a IA em Configurações › Inteligência artificial</p>}
                {historico.length > 1 && <div className="mt-2 flex h-8 items-end gap-0.5">{historico.slice(-20).map((h, i) => <div key={i} className="flex-1 rounded-sm" title={`${hora(h.em)} · ${h.nota}`} style={{ height: `${Math.max(8, h.nota)}%`, background: h.nota >= 60 ? COR.vendendo : h.nota >= 40 ? COR.neutro : COR.perdendo }} />)}</div>}
              </>
            )}
          </section>
          {leitura && (
            <>
              <section className="card border-brand-200 bg-brand-50 p-5">
                <p className="text-xs font-semibold uppercase text-brand-800">Fale agora</p>
                <p className="mt-1 text-sm font-medium">{leitura.sugestao || "—"}</p>
                <p className="mt-2 text-xs text-ink-muted"><b>Para fechar:</b> {leitura.proximo_passo || "—"}</p>
                {leitura.cumprindo_objetivo != null && <p className={cn("mt-2 text-xs font-semibold", leitura.cumprindo_objetivo ? "text-emerald-400" : "text-coral-700")}>{leitura.cumprindo_objetivo ? "✓ No caminho do objetivo da reunião" : "✗ Saindo do objetivo"}{leitura.falta?.length ? ` · falta: ${leitura.falta.join("; ")}` : ""}</p>}
              </section>
              {([["Objeções", leitura.objecoes, "text-amber-300"], ["Riscos", leitura.riscos, "text-coral-700"], ["Sinais positivos", leitura.sinais, "text-emerald-400"]] as const).map(([t, l, c]) => l.length > 0 && (
                <section key={t} className="card p-4"><p className={cn("text-xs font-semibold uppercase", c)}>{t}</p><ul className="mt-1 list-disc pl-4 text-sm">{l.map((x, i) => <li key={i}>{x}</li>)}</ul></section>
              ))}
            </>
          )}
          {venda ? <section className="card p-4"><p className="mb-2 text-xs font-semibold uppercase text-ink-soft">Roteiro do fechamento</p><RoteiroFechamento texto={texto} /></section>
            : <section className="card p-4"><p className="mb-2 text-xs font-semibold uppercase text-ink-soft">Guia da reunião</p><GuiaReuniao eventoId={id} texto={texto} compacto /></section>}
          {venda && <EnviosCRM eventoId={id} />}
          <p className="text-xs text-ink-soft">Nada fica salvo até você clicar em “Encerrar”.{!compacto && <> <Link to="/agenda" className="underline">Voltar à agenda</Link></>}</p>
        </aside>
      </div>
      {venda && fechar && <EncerrarFechamento eventoId={id} aberto={fechar} onClose={() => setFechar(false)} sugestaoProximo={leitura?.proximo_passo} temLink={!!(e?.crm?.deal_id || e?.crm?.lead_id)} />}
    </div>
  );
}

export default function CopilotoPage() {
  const { id = "" } = useParams();
  return <Copiloto id={id} />;
}
