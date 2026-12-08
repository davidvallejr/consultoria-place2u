/**
 * PlaceMeet nativo: videochamada WebRTC ponto a ponto (sem servidor de mídia). Sinalização pelo WebSocket da API.
 * Câmera, microfone, compartilhar tela, sair; para a equipe, gravar o áudio de todos → gravação do evento.
 *  ponytail: malha P2P — ótima até ~4 pessoas; sem TURN configurado, redes corporativas muito fechadas podem não conectar.
 */
import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Circle, ClipboardList, MessageCircle, Mic, MicOff, Monitor, MonitorOff, PhoneOff, Square, Video, VideoOff } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import { LeituraExpressao } from "@/components/LeituraExpressao";
import { medirVoz, salaAoVivo } from "@/lib/sala-ao-vivo";
import { CheckoutPlacePay } from "@/components/placepay/Checkout";
import { CameraMelhorada } from "@/components/sala/CameraMelhorada";
import { ChatSala, type Mensagem } from "@/components/sala/ChatSala";
import { ChecklistEntregaveis, type ItemChecklist } from "@/components/sala/ChecklistEntregaveis";

interface Par { id: string; nome: string; equipe: boolean; consente: boolean; pc: RTCPeerConnection; stream: MediaStream }
/** consente: o convidado autorizou a leitura automática (fala, voz e expressão) — sem isso, nada dele é analisado */
interface Props { codigo: string; nome: string | null; ice: RTCIceServer[]; eventoId: string; equipe: boolean; consente?: boolean; onSair: () => void }

export function SalaP2P({ codigo, nome, ice, eventoId, equipe, consente = false, onSair }: Props) {
  const [leituraLigada, setLeituraLigada] = useState(consente);
  const [conectado, setConectado] = useState(false);
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [pares, setPares] = useState<Record<string, Par>>({});
  const [mic, setMic] = useState(true); const [cam, setCam] = useState(true); const [tela, setTela] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const ws = useRef<WebSocket | null>(null);
  const paresRef = useRef<Record<string, Par>>({});
  const localRef = useRef<MediaStream | null>(null);
  const telaRef = useRef<MediaStream | null>(null);
  const meuId = useRef<string>("");
  // PlacePay: o vendedor abre o checkout na tela do cliente (por cima do vídeo); o cliente pode minimizar e voltar
  const [checkout, setCheckout] = useState<string | null>(null);
  const [minimizado, setMinimizado] = useState(false);
  // chat e entregáveis (sincronizados pela sala); painel aberto por cima do vídeo
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [itens, setItens] = useState<ItemChecklist[]>([]);
  const [painel, setPainel] = useState<"chat" | "check" | null>(null);
  const [naoLidas, setNaoLidas] = useState(0);
  const painelRef = useRef(painel); painelRef.current = painel;

  useEffect(() => {
    let vivo = true;
    (async () => {
      let stream: MediaStream;
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: { echoCancellation: true, noiseSuppression: true } }); }
      catch { try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); setCam(false); } catch { setErro("Sem acesso à câmera/microfone. Libere no navegador e recarregue."); return; } }
      if (!vivo) { stream.getTracks().forEach((t) => t.stop()); return; }
      localRef.current = stream; setLocal(stream);
      const proto = location.protocol === "https:" ? "wss" : "ws";
      const qs = new URLSearchParams(); if (nome) qs.set("nome", nome); if (consente) qs.set("consente", "1");
      const sock = new WebSocket(`${proto}://${location.host}/api/public/sala/${codigo}/sinal${qs.size ? `?${qs}` : ""}`);
      sock.onopen = () => setConectado(true);
      ws.current = sock;
      sock.onmessage = async (ev) => {
        const m = JSON.parse(ev.data);
        if (m.t === "bem-vindo") { meuId.current = m.eu.id; for (const p of m.pares) await criarPar(p, true); }
        else if (m.t === "entrou") await criarPar(m.par, false);
        else if (m.t === "saiu") fecharPar(m.id);
        else if (m.t === "sinal") await aoSinal(m.de, m.dados);
        else if (m.t === "fala") salaAoVivo.falaCliente(m.nome, m.texto);
        else if (m.t === "placepay") { if (!equipe) { setCheckout(m.token ?? null); setMinimizado(false); } }
        else if (m.t === "placepay-status") { if (equipe) toast[m.status === "em_analise" ? "message" : "success"](m.msg, { duration: 10_000 }); else if (m.status === "pago" || m.status === "parcial") setMinimizado(false); }
        else if (m.t === "sala-estado") { setMensagens(m.chat ?? []); setItens(m.checklist ?? []); }
        else if (m.t === "chat") { setMensagens((xs) => [...xs, m.msg].slice(-200)); if (m.msg.de !== meuId.current && painelRef.current !== "chat") setNaoLidas((n) => n + 1); }
        else if (m.t === "checklist") setItens(m.itens ?? []);
        else if (m.t === "consente") { const p = paresRef.current[m.id]; if (p) { p.consente = !!m.valor; atualizar(); } }
      };
      sock.onclose = () => { if (vivo) setErro("Conexão com a sala caiu. Recarregue a página."); };
    })();
    return () => { vivo = false; ws.current?.close(); for (const p of Object.values(paresRef.current)) p.pc.close(); localRef.current?.getTracks().forEach((t) => t.stop()); telaRef.current?.getTracks().forEach((t) => t.stop()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codigo]);

  const enviar = (para: string, dados: unknown) => ws.current?.send(JSON.stringify({ t: "sinal", para, dados }));
  function atualizar() { setPares({ ...paresRef.current }); }
  async function criarPar(info: { id: string; nome: string; equipe: boolean; consente?: boolean }, iniciar: boolean) {
    const pc = new RTCPeerConnection({ iceServers: ice });
    const stream = new MediaStream();
    const par: Par = { ...info, consente: !!info.consente, pc, stream };
    paresRef.current[info.id] = par; atualizar();
    for (const t of localRef.current?.getTracks() ?? []) pc.addTrack(t, localRef.current!);
    pc.ontrack = (e) => { stream.addTrack(e.track); atualizar(); };
    pc.onicecandidate = (e) => { if (e.candidate) enviar(info.id, { candidate: e.candidate }); };
    pc.onconnectionstatechange = () => { if (["failed", "closed"].includes(pc.connectionState)) fecharPar(info.id); else atualizar(); };
    if (iniciar) { const oferta = await pc.createOffer(); await pc.setLocalDescription(oferta); enviar(info.id, { sdp: pc.localDescription }); }
  }
  async function aoSinal(de: string, dados: any) {
    const par = paresRef.current[de]; if (!par) return;
    if (dados.sdp) {
      await par.pc.setRemoteDescription(dados.sdp);
      if (dados.sdp.type === "offer") { const resp = await par.pc.createAnswer(); await par.pc.setLocalDescription(resp); enviar(de, { sdp: par.pc.localDescription }); }
    } else if (dados.candidate) { try { await par.pc.addIceCandidate(dados.candidate); } catch { /* candidato atrasado */ } }
  }
  function fecharPar(id: string) { const p = paresRef.current[id]; if (!p) return; p.pc.close(); delete paresRef.current[id]; atualizar(); }

  function alternarMic() { const t = localRef.current?.getAudioTracks()[0]; if (!t) return; t.enabled = !t.enabled; setMic(t.enabled); }
  function alternarCam() { const t = localRef.current?.getVideoTracks()[0]; if (!t) return; t.enabled = !t.enabled; setCam(t.enabled); }
  async function trocarVideo(track: MediaStreamTrack | null) {
    for (const p of Object.values(paresRef.current)) { const s = p.pc.getSenders().find((x) => x.track?.kind === "video"); if (s) await s.replaceTrack(track); }
  }
  async function alternarTela() {
    if (tela) { telaRef.current?.getTracks().forEach((t) => t.stop()); telaRef.current = null; await trocarVideo(localRef.current?.getVideoTracks()[0] ?? null); setTela(false); return; }
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      telaRef.current = s; await trocarVideo(s.getVideoTracks()[0]); setTela(true);
      s.getVideoTracks()[0].onended = () => { void alternarTela(); };
    } catch { /* cancelou */ }
  }
  const mandar = (m: unknown) => ws.current?.send(JSON.stringify(m));
  function abrirPainel(p: "chat" | "check") { setPainel((x) => (x === p ? null : p)); if (p === "chat") setNaoLidas(0); }
  function sair() { ws.current?.close(); onSair(); }

  const lista = Object.values(pares);
  // leitura ao vivo (equipe): voz dos dois lados e rosto do cliente — só de quem consentiu
  const cliente = lista.find((p) => !p.equipe && p.consente);
  const audioCliente = cliente?.stream.getAudioTracks().length ?? 0;
  useEffect(() => (equipe && local ? medirVoz(local, "consultor") : undefined), [equipe, local]);
  useEffect(() => (equipe && cliente && audioCliente ? medirVoz(cliente.stream, "cliente") : undefined), [equipe, cliente?.id, audioCliente]); // eslint-disable-line react-hooks/exhaustive-deps
  // convidado que consentiu: transcreve a própria fala no navegador e manda o texto à equipe (grátis; sai rotulado "Cliente")
  useEffect(() => {
    if (equipe || !leituraLigada || !conectado) return;
    const SR = (window as any).webkitSpeechRecognition ?? (window as any).SpeechRecognition; if (!SR) return;
    const r = new SR(); let ativo = true;
    r.lang = "pt-BR"; r.continuous = true; r.interimResults = false;
    r.onresult = (e: any) => { let t = ""; for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) t += e.results[i][0].transcript + " "; if (t.trim()) ws.current?.send(JSON.stringify({ t: "fala", texto: t.trim() })); };
    r.onend = () => { if (ativo) try { r.start(); } catch { /* já rodando */ } };
    try { r.start(); } catch { /* sem permissão */ }
    return () => { ativo = false; try { r.stop(); } catch { /* parado */ } };
  }, [equipe, leituraLigada, conectado]);
  function desligarLeitura() { setLeituraLigada(false); ws.current?.send(JSON.stringify({ t: "consente", valor: false })); }
  const n = lista.length + 1;
  const cols = n <= 1 ? "grid-cols-1" : n <= 4 ? "grid-cols-2" : "grid-cols-3";
  const faixasAudio = [...(localRef.current?.getAudioTracks() ?? []), ...lista.flatMap((p) => p.stream.getAudioTracks())];
  return (
    <div className="relative flex h-full flex-col">
      {checkout && !equipe && !minimizado && <div className="pointer-events-none absolute inset-0 z-40"><CheckoutPlacePay token={checkout} naCall onFechar={() => setMinimizado(true)} /></div>}
      {checkout && !equipe && minimizado && <button type="button" onClick={() => setMinimizado(false)} className="absolute left-1/2 top-3 z-40 -translate-x-1/2 animate-pulse rounded-full bg-white px-5 py-2 text-sm font-bold text-ink shadow-xl">💳 Seu pagamento está aberto · tocar para ver</button>}
      {erro && <p className="m-3 rounded-2xl bg-coral-950 px-4 py-3 text-sm text-coral-700">{erro}</p>}
      <div className={cn("grid flex-1 gap-2 p-2", cols)}>
        <CameraMelhorada stream={tela ? telaRef.current : local} nome={`Você${tela ? " (tela)" : ""}`} mudo espelho={!tela} semCam={!cam && !tela} />
        {lista.map((p) => <CameraMelhorada key={p.id} stream={p.stream} nome={p.nome + (p.equipe ? " · Place2u" : "")} />)}
        {!lista.length && <div className="flex items-center justify-center rounded-2xl border border-dashed border-surface/20 text-sm text-white/60">Aguardando os outros participantes… Mande o link da sala.</div>}
      </div>
      {painel && (
        <div className="absolute bottom-20 right-3 z-30 w-[min(360px,calc(100%-1.5rem))]">
          {painel === "chat"
            ? <ChatSala mensagens={mensagens} meuId={meuId.current} onEnviar={(texto) => mandar({ t: "chat", texto })} onFechar={() => setPainel(null)} className="h-[420px] shadow-2xl ring-1 ring-white/10" />
            : <ChecklistEntregaveis itens={itens} meuId={meuId.current} equipe={equipe} onAdicionar={(texto) => mandar({ t: "check-add", texto })} onToggle={(id) => mandar({ t: "check-feito", id })} onRemover={(id) => mandar({ t: "check-del", id })} onFechar={() => setPainel(null)} className="shadow-2xl ring-1 ring-white/10" />}
        </div>
      )}
      {equipe && cliente && <div key={cliente.id} className="px-2 pb-1"><LeituraExpressao stream={cliente.stream} nome={cliente.nome} /></div>}
      {equipe && lista.some((p) => !p.equipe && !p.consente) && <p className="px-3 pb-1 text-[11px] text-white/60">O convidado não autorizou a leitura automática: o termômetro usa só a sua fala.</p>}
      {!equipe && leituraLigada && <p className="px-3 pb-1 text-[11px] text-white/70">🔎 Leitura automática ligada (você autorizou) — fala, voz e expressão, para melhorar o atendimento. <button type="button" className="underline" onClick={desligarLeitura}>Desligar</button></p>}
      <div className="flex items-center justify-center gap-2 border-t border-surface/10 p-3">
        <Botao on={mic} onClick={alternarMic} Icon={Mic} IconOff={MicOff} label="Microfone" />
        <Botao on={cam} onClick={alternarCam} Icon={Video} IconOff={VideoOff} label="Câmera" />
        <Botao on={!tela} onClick={alternarTela} Icon={Monitor} IconOff={MonitorOff} label={tela ? "Parar tela" : "Compartilhar tela"} />
        <BotaoPainel ativo={painel === "chat"} onClick={() => abrirPainel("chat")} Icon={MessageCircle} label="Mensagens" badge={naoLidas} />
        <BotaoPainel ativo={painel === "check"} onClick={() => abrirPainel("check")} Icon={ClipboardList} label="Entregáveis" badge={itens.filter((i) => !i.feito).length} discreto />
        {equipe && <GravadorAudio eventoId={eventoId} faixas={faixasAudio} />}
        <Button variant="danger" size="sm" className="h-10" onClick={sair}><PhoneOff className="h-4 w-4" />Sair</Button>
      </div>
    </div>
  );
}

function Botao({ on, onClick, Icon, IconOff, label }: { on: boolean; onClick: () => void; Icon: typeof Mic; IconOff: typeof Mic; label: string }) {
  return <button type="button" onClick={onClick} title={label} aria-label={label} className={cn("flex h-10 w-10 items-center justify-center rounded-full", on ? "bg-white/15 hover:bg-surface/25" : "bg-coral-600 hover:bg-coral-700")}>{on ? <Icon className="h-4 w-4" /> : <IconOff className="h-4 w-4" />}</button>;
}

function BotaoPainel({ ativo, onClick, Icon, label, badge = 0, discreto }: { ativo: boolean; onClick: () => void; Icon: typeof Mic; label: string; badge?: number; discreto?: boolean }) {
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label} className={cn("relative flex h-10 w-10 items-center justify-center rounded-full transition", ativo ? "bg-white text-ink" : "bg-white/15 hover:bg-surface/25")}>
      <Icon className="h-4 w-4" />
      {badge > 0 && <span className={cn("absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white", discreto ? "bg-emerald-600" : "bg-coral-600")}>{badge > 9 ? "9+" : badge}</span>}
    </button>
  );
}

/** Grava o áudio de todos (local + remotos) num arquivo e, ao parar, sobe como gravação do evento → transcrição → plano. */
export function GravadorAudio({ eventoId, faixas }: { eventoId: string; faixas: MediaStreamTrack[] }) {
  const [gravando, setGravando] = useState(false);
  const rec = useRef<{ mr: MediaRecorder; ctx: AudioContext; dest: MediaStreamAudioDestinationNode; ligados: Set<string> } | null>(null);
  const subir = useMutation({
    mutationFn: (blob: Blob) => { const fd = new FormData(); fd.append("arquivo", new File([blob], `reuniao-${eventoId}.webm`, { type: "audio/webm" })); return api.post<{ status: string; erro?: string | null }>(`/api/eventos/${eventoId}/gravacao`, fd); },
    onSuccess: (r) => toast[r.erro ? "warning" : "success"](r.erro ?? "Gravação salva. Transcrevendo…"), onError: (e) => toast.error((e as Error).message),
  });
  useEffect(() => {
    const r = rec.current; if (!r) return;
    for (const t of faixas) { if (r.ligados.has(t.id)) continue; r.ligados.add(t.id); r.ctx.createMediaStreamSource(new MediaStream([t])).connect(r.dest); }
  }, [faixas, gravando]);
  function iniciar() {
    const ctx = new AudioContext(), dest = ctx.createMediaStreamDestination();
    const mr = new MediaRecorder(dest.stream, { mimeType: MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "audio/webm" });
    const partes: Blob[] = [];
    mr.ondataavailable = (e) => { if (e.data.size) partes.push(e.data); };
    mr.onstop = () => { const blob = new Blob(partes, { type: "audio/webm" }); if (blob.size > 10_000) subir.mutate(blob); else toast.error("Gravação vazia."); void ctx.close(); };
    rec.current = { mr, ctx, dest, ligados: new Set() };
    mr.start(5_000); setGravando(true);
    toast.message("Gravando o áudio da reunião. Avise os participantes.");
  }
  function parar() { rec.current?.mr.stop(); rec.current = null; setGravando(false); }
  return !gravando
    ? <Button size="sm" variant="danger" className="h-10" onClick={iniciar}><Circle className="h-3 w-3 fill-current" />Gravar</Button>
    : <Button size="sm" variant="dark" className="h-10 animate-pulse" loading={subir.isPending} onClick={parar}><Square className="h-3 w-3 fill-current" />Parar e salvar</Button>;
}
