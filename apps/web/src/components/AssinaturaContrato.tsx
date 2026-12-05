/**
 * Assinatura do contrato pelo cliente (do fork, enxuto): lê as cláusulas, marca "Li e concordo", confirma a identidade pelo
 * código no WhatsApp cadastrado (ou respondendo ACEITO na conversa), assina digitando ou desenhando. Sem PDF: a prova é
 * o HTML + hash + evidências + código de verificação.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, ChevronDown, Eraser, FileSignature, FileText, MapPin, MessageCircle, PenLine, ShieldCheck, Type, Undo2 } from "lucide-react";
import { api } from "@/lib/api";
import { Button, Input, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";
import { dateRange } from "@/lib/format";

interface Secao { id: string; titulo: string; texto: string }
export interface SessaoContrato {
  status: "aguardando_assinatura" | "assinado" | "desatualizado" | "revogado" | "rascunho";
  codigo: string; versao: number; titulo: string; empresa: string; consultor: string; periodo: { inicio: string; fim: string };
  contrato: { titulo: string; versao_modelo: string; secoes: Secao[]; anexos: Secao[] } | null; resumo: string[]; hash_documento: string;
  signatario: { nome: string; whatsapp: string; tem_whatsapp: boolean }; fontes: { id: string; familia: string; rotulo: string }[]; link_cliente: string | null;
  assinado: { em: string; nome: string; metodo: string; verificacao: string; link_verificacao: string } | null;
  versao_atual: { token: string; codigo: string; status: string } | null;
}
export interface ResultadoAssinatura { verificacao: string; link_verificacao: string }

/** texto das seções: **negrito**, listas e tabelas (o mesmo formato do servidor) */
export function Texto({ texto }: { texto: string }) {
  const blocos: React.ReactNode[] = [];
  const linhas = texto.split("\n");
  const negrito = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : <span key={i}>{p}</span>));
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i].trim();
    if (l.startsWith("|")) {
      const tab: string[][] = [];
      while (i < linhas.length && linhas[i].trim().startsWith("|")) { const c = linhas[i].trim().replace(/^\||\|$/g, "").split("|").map((x) => x.trim()); if (!c.every((x) => /^-+$/.test(x))) tab.push(c); i++; }
      i--;
      blocos.push(<div key={i} className="my-2 overflow-x-auto"><table className="w-full border-collapse text-xs"><thead><tr>{tab[0].map((c, k) => <th key={k} className="border border-line bg-canvas px-2 py-1 text-left">{negrito(c)}</th>)}</tr></thead><tbody>{tab.slice(1).map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j} className="border border-line px-2 py-1">{negrito(c)}</td>)}</tr>)}</tbody></table></div>);
    } else if (l.startsWith("- ")) blocos.push(<li key={i} className="ml-5 list-disc">{negrito(l.slice(2))}</li>);
    else if (l) blocos.push(<p key={i} className="mb-2">{negrito(l)}</p>);
  }
  return <>{blocos}</>;
}

type Ponto = { x: number; y: number };
function QuadroDesenho({ onChange }: { onChange: (dataUrl: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [tracos, setTracos] = useState<Ponto[][]>([]);
  const atual = useRef<Ponto[] | null>(null);
  const desenhar = (lista: Ponto[][]) => {
    const c = ref.current; if (!c) return;
    const ctx = c.getContext("2d")!; const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, c.width, c.height);
    ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#0d607d"; ctx.lineWidth = 2.6;
    for (const t of lista) {
      if (!t.length) continue;
      ctx.beginPath(); ctx.moveTo(t[0].x, t[0].y);
      if (t.length === 1) ctx.lineTo(t[0].x + 0.1, t[0].y + 0.1);
      for (let i = 1; i < t.length - 1; i++) { const m = { x: (t[i].x + t[i + 1].x) / 2, y: (t[i].y + t[i + 1].y) / 2 }; ctx.quadraticCurveTo(t[i].x, t[i].y, m.x, m.y); }
      if (t.length > 1) ctx.lineTo(t[t.length - 1].x, t[t.length - 1].y);
      ctx.stroke();
    }
  };
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const ajustar = () => { const r = c.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1; c.width = r.width * dpr; c.height = r.height * dpr; desenhar(tracos); };
    ajustar(); window.addEventListener("resize", ajustar); return () => window.removeEventListener("resize", ajustar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { desenhar(tracos); onChange(tracos.length ? ref.current!.toDataURL("image/png") : null); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [tracos]);
  const pos = (e: React.PointerEvent): Ponto => { const r = ref.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  return (
    <div>
      <div className="relative rounded-2xl border-2 border-dashed border-brand-200 bg-surface">
        <canvas ref={ref} className="h-44 w-full touch-none rounded-2xl" aria-label="Quadro para desenhar a assinatura"
          onPointerDown={(e) => { (e.target as Element).setPointerCapture(e.pointerId); atual.current = [pos(e)]; }}
          onPointerMove={(e) => { if (!atual.current) return; atual.current.push(pos(e)); desenhar([...tracos, atual.current]); }}
          onPointerUp={() => { if (atual.current) setTracos((t) => [...t, atual.current!]); atual.current = null; }}
          onPointerCancel={() => { atual.current = null; desenhar(tracos); }} />
        <div className="pointer-events-none absolute inset-x-6 bottom-9 border-b border-ink-soft/40" />
        {!tracos.length && <p className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-ink-soft">Desenhe sua assinatura aqui com o dedo ou o mouse</p>}
      </div>
      <div className="mt-2 flex gap-2">
        <Button variant="ghost" size="sm" disabled={!tracos.length} onClick={() => setTracos((t) => t.slice(0, -1))}><Undo2 className="h-4 w-4" />Desfazer</Button>
        <Button variant="ghost" size="sm" disabled={!tracos.length} onClick={() => setTracos([])}><Eraser className="h-4 w-4" />Limpar</Button>
      </div>
    </div>
  );
}
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function AssinaturaContrato({ token, onAssinado }: { token: string; onAssinado?: (r: ResultadoAssinatura) => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["assinar", token], queryFn: () => api.get<SessaoContrato>(`/api/public/assinar/${token}`), retry: false });
  const [abertas, setAbertas] = useState<Record<string, boolean>>({});
  const [lido, setLido] = useState(false);
  const [codigo, setCodigo] = useState("");
  const [sessao, setSessao] = useState<string | null>(null);
  const [metodo, setMetodo] = useState<"digitada" | "desenho">("digitada");
  const [nome, setNome] = useState("");
  const [fonte, setFonte] = useState("dancing");
  const [desenho, setDesenho] = useState<string | null>(null);
  const [geo, setGeo] = useState<{ lat: number; lng: number; precisao: number } | null>(null);
  const [usarGeo, setUsarGeo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [codigoPedido, setCodigoPedido] = useState<string | null>(null);
  const d = q.data;
  useEffect(() => { if (d?.signatario.nome && !nome) setNome(d.signatario.nome); }, [d, nome]);
  const todas = useMemo(() => (d?.contrato ? [...d.contrato.secoes, ...d.contrato.anexos] : []), [d]);
  const pedirGeo = () => { navigator.geolocation?.getCurrentPosition((p) => setGeo({ lat: p.coords.latitude, lng: p.coords.longitude, precisao: p.coords.accuracy }), () => { setUsarGeo(false); toast.message("Localização não autorizada — tudo bem, é opcional."); }, { timeout: 10000 }); };
  const pedirCodigo = useMutation({ mutationFn: () => api.post<{ destino: string }>(`/api/public/assinar/${token}/codigo`), onSuccess: (r) => { setCodigoPedido(r.destino); setErro(null); toast.success(`Código enviado para ${r.destino}.`); }, onError: (e) => setErro((e as Error).message) });
  const verificar = useMutation({ mutationFn: () => api.post<{ sessao: string }>(`/api/public/assinar/${token}/verificar`, { codigo }), onSuccess: (r) => { setSessao(r.sessao); setErro(null); }, onError: (e) => setErro((e as Error).message) });
  const assinar = useMutation({
    mutationFn: () => api.post<ResultadoAssinatura>(`/api/public/assinar/${token}/assinar`, { sessao, metodo, nome, fonte: metodo === "digitada" ? fonte : null, imagem: metodo === "desenho" ? desenho : null, aceite: true, geo: usarGeo ? geo : null, fuso: Intl.DateTimeFormat().resolvedOptions().timeZone, tela: `${window.screen.width}x${window.screen.height}` }),
    onSuccess: (r) => { toast.success("Contrato assinado!"); qc.invalidateQueries({ queryKey: ["assinar", token] }); onAssinado?.(r); },
    onError: (e) => setErro((e as Error).message),
  });

  if (q.isLoading) return <div className="flex h-48 items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  if (q.error || !d) return <div className="rounded-3xl border border-coral-900 bg-coral-950 p-6 text-center text-coral-700"><AlertTriangle className="mx-auto mb-2 h-8 w-8" /><p className="font-bold">{(q.error as Error)?.message ?? "Link inválido."}</p></div>;
  if (d.status === "assinado" && d.assinado) return (
    <section className="rounded-3xl border-2 border-emerald-900 bg-emerald-950/50 p-6 text-center text-emerald-300">
      <CheckCircle2 className="mx-auto mb-2 h-12 w-12" />
      <p className="text-lg font-bold">Contrato assinado</p>
      <p className="mt-1 text-sm">Assinado por <b>{d.assinado.nome}</b> em {quando(d.assinado.em)}.</p>
      <p className="mt-3 text-xs uppercase tracking-wide">Código de verificação</p>
      <p className="font-mono text-lg font-bold">{d.assinado.verificacao}</p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
        <a href={d.assinado.link_verificacao} target="_blank" rel="noreferrer" className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl border border-emerald-900 bg-surface px-5 font-semibold text-emerald-300"><ShieldCheck className="h-5 w-5" />Verificar autenticidade</a>
        {d.link_cliente && <a href={d.link_cliente} className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-emerald-700 px-5 font-bold text-white">Marcar minhas reuniões</a>}
      </div>
    </section>
  );
  if (d.status !== "aguardando_assinatura") return (
    <section className="rounded-3xl border-2 border-amber-900 bg-amber-950/50 p-6 text-center text-amber-300">
      <AlertTriangle className="mx-auto mb-2 h-10 w-10" />
      <p className="text-lg font-bold">{d.status === "desatualizado" ? "Este contrato foi atualizado" : "Este contrato não está mais disponível"}</p>
      <p className="mt-1 text-sm">Uma versão mais nova substituiu esta.</p>
      {d.versao_atual?.status === "aguardando_assinatura" && <a href={`/assinar/${d.versao_atual.token}`} className="mt-4 inline-flex h-12 items-center gap-2 rounded-2xl bg-brand-700 px-5 font-bold text-white"><FileSignature className="h-5 w-5" />Assinar a versão atual ({d.versao_atual.codigo})</a>}
    </section>
  );

  const podeAssinar = lido && !!sessao && nome.trim().split(/\s+/).length >= 2 && (metodo === "digitada" || !!desenho);
  return (
    <div className="space-y-4">
      <section className="rounded-3xl border-2 border-brand-200 bg-brand-50 p-5 text-brand-950">
        <h2 className="flex items-center gap-2 text-base font-bold"><FileText className="h-5 w-5" />Resumo do contrato</h2>
        <ul className="mt-2 space-y-1.5 text-sm">{d.resumo.map((l, i) => <li key={i} className="flex gap-2"><span aria-hidden>•</span><span><Texto texto={l} /></span></li>)}</ul>
      </section>
      <section className="card p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold"><FileText className="h-5 w-5 text-brand-700" />{d.contrato?.titulo ?? "Contrato"}</h2>
        <p className="text-sm text-ink-muted">{d.codigo} · {d.consultor} · {dateRange(d.periodo.inicio, d.periodo.fim)}</p>
        <div className="mt-3 flex gap-3 text-xs font-semibold text-brand-700"><button type="button" onClick={() => setAbertas(Object.fromEntries(todas.map((s) => [s.id, true])))}>Abrir todas</button><button type="button" onClick={() => setAbertas({})}>Fechar todas</button></div>
        <div className="mt-2 divide-y divide-line rounded-2xl border border-line">
          {todas.map((s) => (
            <div key={s.id}>
              <button type="button" className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-sm font-semibold" onClick={() => setAbertas((a) => ({ ...a, [s.id]: !a[s.id] }))} aria-expanded={!!abertas[s.id]}><span>{s.titulo}</span><ChevronDown className={cn("h-4 w-4 shrink-0 transition", abertas[s.id] && "rotate-180")} /></button>
              {abertas[s.id] && <div className="px-4 pb-4 text-sm leading-relaxed text-ink"><Texto texto={s.texto} /></div>}
            </div>
          ))}
        </div>
        <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-3">
          <input type="checkbox" className="mt-1 h-5 w-5 accent-brand-700" checked={lido} onChange={(e) => setLido(e.target.checked)} />
          <span className="text-sm">Li e concordo com todas as cláusulas do contrato e declaro que as informações do cadastro são verdadeiras.</span>
        </label>
      </section>

      <section className="card p-5">
        <h2 className="flex items-center gap-2 text-base font-bold"><MessageCircle className="h-5 w-5 text-[#25D366]" />Confirme que é você</h2>
        {sessao ? <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-emerald-400"><CheckCircle2 className="h-4 w-4" />Confirmado. Agora é só assinar abaixo.</p> : (
          <>
            {!codigoPedido ? <>
              <p className="mt-1 text-sm text-ink-muted">Vamos mandar um código de 6 dígitos para o seu WhatsApp{d.signatario.tem_whatsapp ? <> <b>{d.signatario.whatsapp}</b></> : ""}.</p>
              <Button className="mt-3 h-12 w-full" loading={pedirCodigo.isPending} onClick={() => pedirCodigo.mutate()}><MessageCircle className="h-5 w-5" />Receber código no meu WhatsApp</Button>
            </> : (
              <div className="mt-2">
                <p className="mb-2 text-sm">Digite o código que enviamos para <b>{codigoPedido}</b>:</p>
                <div className="flex gap-2">
                  <Input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))} className="h-12 flex-1 text-center font-mono text-xl tracking-[0.4em]" />
                  <Button className="h-12" disabled={codigo.length !== 6} loading={verificar.isPending} onClick={() => verificar.mutate()}>Confirmar</Button>
                </div>
                <p className="mt-1 text-xs text-ink-soft">O código vale por 10 minutos. Não chegou? <button type="button" className="font-semibold text-brand-700 underline" disabled={pedirCodigo.isPending} onClick={() => pedirCodigo.mutate()}>Mandar outro</button></p>
              </div>
            )}
            {erro && <p className="mt-3 rounded-2xl bg-coral-950 p-3 text-sm font-medium text-coral-700" role="alert">{erro}</p>}
            <p className="mt-3 text-xs text-ink-muted">Prefere pelo WhatsApp? Responda <b>ACEITO</b> na conversa com a Place2u, do número cadastrado: o contrato é assinado com o seu nome do cadastro.</p>
          </>
        )}
      </section>

      <section className={cn("card p-5", !sessao && "pointer-events-none opacity-50")} aria-disabled={!sessao}>
        <h2 className="flex items-center gap-2 text-base font-bold"><FileSignature className="h-5 w-5 text-brand-700" />Sua assinatura</h2>
        <div className="mt-3 grid grid-cols-2 gap-2 rounded-2xl bg-canvas p-1">
          {([["digitada", "Digitar", Type], ["desenho", "Desenhar", PenLine]] as const).map(([v, l, I]) => <button key={v} type="button" onClick={() => setMetodo(v)} className={cn("flex h-10 items-center justify-center gap-2 rounded-xl text-sm font-semibold", metodo === v ? "bg-surface shadow-card" : "text-ink-muted")}><I className="h-4 w-4" />{l}</button>)}
        </div>
        <label className="mt-3 block text-sm font-medium">Nome completo<Input className="mt-1" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} /></label>
        {metodo === "digitada" ? (
          <div className="mt-3 grid gap-2" role="radiogroup" aria-label="Estilo da assinatura">
            {d.fontes.map((f) => (
              <button key={f.id} type="button" role="radio" aria-checked={fonte === f.id} onClick={() => setFonte(f.id)} className={cn("flex w-full min-w-0 items-center justify-between overflow-hidden rounded-2xl border px-4 py-2 text-left", fonte === f.id ? "border-brand-600 bg-brand-50 ring-2 ring-brand-200" : "border-line bg-surface")}>
                <span className="min-w-0 flex-1 truncate text-2xl text-[#0d607d] sm:text-3xl" style={{ fontFamily: `"${f.familia}", cursive` }}>{nome || "Seu nome"}</span><span className="ml-2 shrink-0 text-xs text-ink-soft">{f.rotulo}</span>
              </button>
            ))}
          </div>
        ) : <div className="mt-3"><QuadroDesenho onChange={setDesenho} /></div>}
        <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm text-ink-muted">
          <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={usarGeo} onChange={(e) => { setUsarGeo(e.target.checked); if (e.target.checked && !geo) pedirGeo(); }} /><MapPin className="h-4 w-4" />Incluir minha localização no registro (opcional){usarGeo && geo && <span className="text-xs font-semibold text-emerald-400">· registrada ✓</span>}
        </label>
      </section>

      {erro && sessao && <p className="rounded-2xl bg-coral-950 p-3 text-sm font-medium text-coral-700" role="alert">{erro}</p>}
      {!podeAssinar && <p className="rounded-2xl bg-amber-950/50 p-3 text-sm text-amber-300">Para assinar, falta: {[!lido && "marcar “Li e concordo”", !sessao && "confirmar o código do WhatsApp", nome.trim().split(/\s+/).length < 2 && "seu nome completo", metodo === "desenho" && !desenho && "desenhar a assinatura"].filter(Boolean).join(", ")}.</p>}
      <Button className="h-14 w-full text-base" disabled={!podeAssinar} loading={assinar.isPending} onClick={() => assinar.mutate()}><FileSignature className="h-5 w-5" />Assinar contrato</Button>
      <p className="flex items-start gap-1.5 text-xs text-ink-muted"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />Assinatura eletrônica (Lei 14.063/2020 e MP 2.200-2/2001): registramos a confirmação pelo WhatsApp, IP, navegador e o código de integridade SHA-256 do documento. Você recebe um código para conferir a autenticidade.</p>
    </div>
  );
}
