/**
 * Copiloto ao vivo (/copiloto/:eventoId): abre ao lado do Meet. O navegador transcreve o áudio (Web Speech API, pt-BR, só no
 * Chrome/Edge) e a cada ~2 min a IA devolve o termômetro (vendendo/neutro/perdendo), objeções e o que falar agora.
 * "Encerrar" salva a transcrição como gravação da reunião → plano de ação é gerado.
 * Na tela não aparece a transcrição: o termômetro vem primeiro e o "Jarvis" (rede neural viva) mostra a IA absorvendo a fala e
 * conectando os pontos; o texto continua sendo captado e alimenta termômetro, pilares, IA e o plano/CRM ao encerrar.
 * Dentro da sala PlaceMeet: já sabe o OBJETIVO da reunião antes de começar (assessoria · consultoria · venda · sucesso do cliente),
 * começa a ouvir sozinho, rotula "Consultor:"/"Cliente:" (o cliente que autorizou transcreve a própria fala no navegador dele) e
 * manda junto os sinais não verbais medidos (voz dos dois lados, rosto do cliente) — só números. A IA entra poucas vezes por
 * reunião (modo econômico, decidido no servidor); entre uma e outra a leitura é por regras, de graça.
 *  ponytail: fora da sala, pega só o microfone (o cliente entra pelo alto-falante, sem rótulo).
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
import { salaAoVivo } from "@/lib/sala-ao-vivo";
import { Jarvis, type Conceito } from "@/components/Jarvis";

interface Pilar { k: string; rotulo: string; nota: number; evidencia: string | null; dica: string; garantir: string }
interface Leitura { nota: number; leitura: "vendendo" | "neutro" | "perdendo"; sinais: string[]; riscos: string[]; objecoes: string[]; sugestao: string; proximo_passo: string; cumprindo_objetivo?: boolean; falta?: string[]; origem?: "ia" | "heuristica";
  objetivo?: string; rotulo_objetivo?: string; formula?: string; pilares?: Pilar[]; gatilhos?: { usados: string[]; faltando: { rotulo: string; exemplo: string }[] }; percepcao?: string[]; ia_em?: string | null; ia_chamadas?: number }
interface Objetivo { objetivo: string; escolhido: boolean; rotulo: string; formula: string; nota: string; pilares: { k: string; rotulo: string; garantir: string }[]; opcoes: { k: string; rotulo: string; formula: string }[]; ia: { provedor: string | null; max_por_reuniao: number; gasto_hoje_usd: number; teto_usd: number } }
const COR = { vendendo: "#047857", neutro: "#b45309", perdendo: "#dd3c20" };
const INTERVALO_MS = 90_000, MIN_NOVOS = 200;
const corNota = (n: number) => (n >= 60 ? COR.vendendo : n >= 40 ? COR.neutro : COR.perdendo);

/** O copiloto em si (transcrição + termômetro). `compacto` = dentro da sala PlaceMeet (sem cabeçalho e sem link do Meet). */
export function Copiloto({ id, compacto }: { id: string; compacto?: boolean }) {
  const ev = useQuery({ queryKey: ["evento", id], queryFn: () => api.get<Evento>(`/api/eventos/${id}`) });
  const obj = useQuery({ queryKey: ["objetivo-reuniao", id], queryFn: () => api.get<Objetivo>(`/api/eventos/${id}/objetivo`) });
  const trocarObjetivo = useMutation({ mutationFn: (o: string | null) => api.put(`/api/eventos/${id}/objetivo`, { objetivo: o }), onSuccess: () => { void obj.refetch(); toast.success("Objetivo da reunião atualizado."); } });
  const suportado = typeof window !== "undefined" && ("webkitSpeechRecognition" in window || "SpeechRecognition" in window);
  const rec = useRef<any>(null);
  const [gravando, setGravando] = useState(false);
  const [texto, setTexto] = useState("");
  const [, setParcial] = useState("");
  const [pulso, setPulso] = useState(0); // frases absorvidas (anima o Jarvis)
  const [leitura, setLeitura] = useState<Leitura | null>(null);
  const [fechar, setFechar] = useState(false);
  const [historico, setHistorico] = useState<{ em: string; nota: number }[]>([]);
  const ultimoLido = useRef(0);
  const ler = useMutation({
    mutationFn: (t: string) => api.post<Leitura>(`/api/eventos/${id}/copiloto`, { texto: t, nao_verbal: compacto ? salaAoVivo.agregar() : null }),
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
      if (fim) { setTexto((x) => x + (compacto ? `Consultor: ${fim.trim()}\n` : fim)); setPulso((n) => n + 1); }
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
  // na sala: a fala do cliente (transcrita no navegador dele) entra rotulada
  useEffect(() => (compacto ? salaAoVivo.ouvirFalaCliente((nome, t) => { setTexto((x) => `${x}Cliente (${nome.split(" ")[0]}): ${t}\n`); setPulso((n) => n + 1); }) : undefined), [compacto]);
  const textoRef = useRef(""), lendo = useRef(false);
  useEffect(() => { textoRef.current = texto; salaAoVivo.trecho(texto); }, [texto]);
  useEffect(() => { lendo.current = ler.isPending; }, [ler.isPending]);
  // leitura periódica a cada 90 s com fala nova (ou, na sala, com sinais de rosto/voz). Refs: o relógio não reinicia a cada frase.
  useEffect(() => {
    if (!gravando && !compacto) return;
    const t = setInterval(() => {
      const tx = textoRef.current, novo = tx.length - ultimoLido.current >= MIN_NOVOS;
      if (lendo.current || !(novo || (compacto && salaAoVivo.temSinais() && (tx.length >= 40 || salaAoVivo.agregar())))) return;
      ultimoLido.current = tx.length; ler.mutate(tx);
    }, INTERVALO_MS);
    return () => clearInterval(t);
  }, [gravando, compacto]); // eslint-disable-line react-hooks/exhaustive-deps

  const e = ev.data;
  const venda = e?.tipo === "fechamento";
  const conceitos: Conceito[] = leitura ? [
    ...(leitura.pilares ?? []).map((p): Conceito => ({ t: `${p.rotulo} ${p.nota}`, tom: p.nota >= 60 ? "bom" : p.nota < 45 ? "ruim" : "neutro" })),
    ...(leitura.gatilhos?.usados ?? []).slice(0, 2).map((g): Conceito => ({ t: g, tom: "bom" })),
    ...leitura.objecoes.slice(0, 2).map((o): Conceito => ({ t: o, tom: "ruim" })),
    ...leitura.sinais.slice(0, 1).map((o): Conceito => ({ t: o, tom: "bom" })),
  ].slice(0, 9) : (obj.data?.pilares ?? []).map((p) => ({ t: p.rotulo, tom: "neutro" as const }));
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
        <div className="space-y-3">
            <section className="card p-5">
            <p className="text-xs font-semibold uppercase text-ink-soft">Termômetro</p>
            {!leitura ? <p className="mt-2 text-sm text-ink-muted">{ler.isPending ? <Spinner /> : "Sem leitura ainda."}</p> : (
              <>
                <div className="mt-1 flex items-center gap-2"><span className="text-3xl font-bold tabular-nums" style={{ color: COR[leitura.leitura] }}>{leitura.nota}</span><span className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white" style={{ background: COR[leitura.leitura] }}>{leitura.leitura}</span></div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full transition-all" style={{ width: `${leitura.nota}%`, background: COR[leitura.leitura] }} /></div>
                <p className="mt-1 text-[11px] text-ink-soft">{leitura.origem === "ia" ? "regras + leitura recente da IA" : "leitura por regras (fala + sinais)"}</p>
                {historico.length > 1 && <div className="mt-2 flex h-8 items-end gap-0.5">{historico.slice(-20).map((h, i) => <div key={i} className="flex-1 rounded-sm" title={`${hora(h.em)} · ${h.nota}`} style={{ height: `${Math.max(8, h.nota)}%`, background: h.nota >= 60 ? COR.vendendo : h.nota >= 40 ? COR.neutro : COR.perdendo }} />)}</div>}
              </>
            )}
          </section>
          <section className="overflow-hidden rounded-3xl bg-[#03050c] p-2 ring-1 ring-cyan-400/20">
            <Jarvis pulso={pulso} conceitos={conceitos} nota={leitura?.nota ?? null} ouvindo={gravando} pensando={ler.isPending} altura={compacto ? 230 : 380} />
            <div className="flex items-center gap-2 px-2 pb-1 pt-2 text-[11px] text-cyan-200/70">
              {gravando && <span className="h-2 w-2 animate-pulse rounded-full bg-cyan-400" />}
              <span>{gravando ? "Absorvendo a conversa — a transcrição fica guardada para o plano e o CRM." : "Clique em “Começar a ouvir”. A primeira leitura vem em ~2 min."}</span>
              <Button size="sm" variant="ghost" className="ml-auto h-7 text-cyan-200 hover:bg-cyan-400/10" loading={ler.isPending} disabled={texto.length < 40} onClick={() => { ultimoLido.current = texto.length; ler.mutate(texto); }}><Sparkles className="h-3.5 w-3.5" />Ler agora</Button>
            </div>
          </section>
        </div>
        <aside className="space-y-3">
          {obj.data && (
            <section className="card p-4">
              <div className="flex items-center gap-2">
                <p className="text-xs font-semibold uppercase text-ink-soft">Objetivo da reunião</p>
                <select aria-label="Objetivo da reunião" value={obj.data.escolhido ? obj.data.objetivo : ""} onChange={(x) => trocarObjetivo.mutate(x.target.value || null)} className="ml-auto h-7 rounded-lg border border-line bg-surface px-1.5 text-xs">
                  <option value="">Automático ({obj.data.rotulo})</option>
                  {obj.data.opcoes.map((o) => <option key={o.k} value={o.k}>{o.rotulo}</option>)}
                </select>
              </div>
              <p className="mt-1 text-sm font-bold">{leitura?.rotulo_objetivo ?? obj.data.rotulo} = {leitura?.formula ?? obj.data.formula}</p>
              <ul className="mt-2 space-y-1.5">
                {(leitura?.pilares ?? obj.data.pilares.map((p) => ({ ...p, nota: -1, evidencia: null, dica: "" }))).map((p) => (
                  <li key={p.k} className="text-xs">
                    <div className="flex items-center gap-2"><span className="w-36 shrink-0 font-semibold">{p.rotulo}</span>
                      {p.nota >= 0 ? <><div className="h-2 flex-1 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full" style={{ width: `${p.nota}%`, background: corNota(p.nota) }} /></div><span className="w-7 text-right tabular-nums">{p.nota}</span></> : <span className="text-ink-soft">{p.garantir}</span>}</div>
                    {p.nota >= 0 && p.nota < 45 && p.dica && <p className="ml-36 mt-0.5 pl-2 text-ink-muted">→ {p.dica}</p>}
                  </li>))}
              </ul>
              {leitura?.gatilhos && <p className="mt-2 text-xs"><b className="text-emerald-400">Gatilhos usados:</b> {leitura.gatilhos.usados.join(", ") || "nenhum ainda"}{leitura.gatilhos.faltando[0] && <> · <b>tente:</b> {leitura.gatilhos.faltando[0].rotulo} — {leitura.gatilhos.faltando[0].exemplo}</>}</p>}
              <p className="mt-2 text-[11px] text-ink-soft">{obj.data.ia.provedor ? `IA econômica: no máximo ${obj.data.ia.max_por_reuniao} leituras por reunião${leitura?.ia_em ? ` · última às ${hora(leitura.ia_em)} (${leitura.ia_chamadas ?? 0}/${obj.data.ia.max_por_reuniao})` : " · a 1ª vem por volta dos 7 min"}; no intervalo, leitura por regras (grátis).` : "Leitura por regras (grátis). Com a chave da IA, ela entra algumas vezes por reunião."}</p>
            </section>
          )}
          {!!leitura?.percepcao?.length && (
            <section className="card p-4"><p className="text-xs font-semibold uppercase text-sky-300">Percepção (rosto, voz e ritmo — pistas, não certezas)</p><ul className="mt-1 list-disc space-y-1 pl-4 text-sm">{leitura.percepcao.map((x, i) => <li key={i}>{x}</li>)}</ul></section>
          )}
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
