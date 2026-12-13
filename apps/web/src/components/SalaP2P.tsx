/**
 * PlaceMeet nativo: videochamada WebRTC ponto a ponto (sem servidor de mídia). Sinalização pelo WebSocket da API.
 * Câmera, microfone, compartilhar tela, sair; para a equipe, gravar o áudio de todos → gravação do evento.
 *  ponytail: malha P2P — ótima até ~4 pessoas; sem TURN configurado, redes corporativas muito fechadas podem não conectar.
 */
import { useEffect, useRef, useState, useCallback } from "react";
import { toast } from "sonner";
import { Circle, ClipboardList, MessageCircle, Mic, MicOff, Monitor, MonitorOff, PhoneOff, Square, Video, VideoOff, ListChecks } from "lucide-react";
import { chave, enviarPendentes, finalizar, guardarParte, novaSessao, partesDoEvento, type Parte } from "@/components/sala/gravacao-segura";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import { LeituraExpressao } from "@/components/LeituraExpressao";
import { medirVoz, salaAoVivo } from "@/lib/sala-ao-vivo";
import { CheckoutPlacePay } from "@/components/placepay/Checkout";
import { proposta as P } from "@place2u/domain";
import { CameraMelhorada } from "@/components/sala/CameraMelhorada";
import { ChatSala, type Mensagem } from "@/components/sala/ChatSala";
import { ChecklistEntregaveis, type ItemChecklist } from "@/components/sala/ChecklistEntregaveis";
import { PlanoLateral } from "@/components/sala/PlanoLateral";
import { AntiCaptura } from "@/components/sala/AntiCaptura";
import { planoVivo as PV } from "@place2u/domain";

interface Par { id: string; nome: string; equipe: boolean; consente: boolean; pc: RTCPeerConnection; stream: MediaStream; instavel?: boolean; /** candidatos ICE que chegaram antes da oferta/resposta */ pendentes?: RTCIceCandidateInit[] }
/** id fixo desta aba nesta sala: ao recarregar ou reconectar, o servidor devolve o mesmo lugar (ninguém vê "saiu/entrou") */
function meuPid(codigo: string) {
  const k = `placemeet-pid-${codigo}`;
  let p = sessionStorage.getItem(k);
  if (!p || !/^[a-z0-9]{6,24}$/.test(p)) { p = (Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 8)).slice(0, 14); sessionStorage.setItem(k, p); }
  return p;
}
const quebrado = (pc: RTCPeerConnection) => ["failed", "disconnected"].includes(pc.connectionState) || ["failed", "disconnected"].includes(pc.iceConnectionState);
/** consente: o convidado autorizou a leitura automática (fala, voz e expressão) — sem isso, nada dele é analisado */
interface Props { codigo: string; nome: string | null; ice: RTCIceServer[]; eventoId: string; equipe: boolean; consente?: boolean; onSair: () => void }

export function SalaP2P({ codigo, nome, ice, eventoId, equipe, consente = false, onSair }: Props) {
  const [leituraLigada, setLeituraLigada] = useState(consente);
  const [conectado, setConectado] = useState(false);
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [pares, setPares] = useState<Record<string, Par>>({});
  const [mic, setMic] = useState(true); const [cam, setCam] = useState(true); const [tela, setTela] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // rede: "ok" | "caiu" (reconectando sozinho — a mídia P2P e a gravação seguem)
  const [rede, setRede] = useState<"ok" | "caiu">("ok");
  const saindo = useRef(false);
  const ws = useRef<WebSocket | null>(null);
  const paresRef = useRef<Record<string, Par>>({});
  const localRef = useRef<MediaStream | null>(null);
  const telaRef = useRef<MediaStream | null>(null);
  const meuId = useRef<string>("");
  const limpar = useRef<(() => void) | null>(null);
  // PlacePay: o vendedor abre o checkout na tela do cliente (por cima do vídeo); o cliente pode minimizar e voltar
  const [checkout, setCheckout] = useState<string | null>(null);
  const [minimizado, setMinimizado] = useState(false);
  // Proposta (reunião comercial): o closer monta produto + condição e ela aparece aqui, atualizando a cada ajuste
  const [proposta, setProposta] = useState<P.DadosProposta | null>(null);
  const [propMin, setPropMin] = useState(false);
  // chat e entregáveis (sincronizados pela sala); painel aberto por cima do vídeo
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [itens, setItens] = useState<ItemChecklist[]>([]);
  const [painel, setPainel] = useState<"chat" | "check" | null>(null);
  const [naoLidas, setNaoLidas] = useState(0);
  // plano ao vivo (lateral): montado durante a conversa, visível dos dois lados
  const [plano, setPlano] = useState<PV.PlanoVivo>(PV.planoVazio());
  const [lado, setLado] = useState<PV.Lado>(equipe ? "equipe" : "convidado");
  const [planoErro, setPlanoErro] = useState<{ erro: string; perguntas: { id: string; texto: string }[] } | null>(null);
  const [planoAberto, setPlanoAberto] = useState(() => typeof window !== "undefined" && window.innerWidth >= 1024);
  const painelRef = useRef(painel); painelRef.current = painel;
  // alguém está gravando: a sala inteira vê (euGravo = sou eu; reenviado ao reconectar)
  const [gravando, setGravando] = useState(false);
  const euGravo = useRef(false);
  const avisarGravacao = useCallback((g: boolean) => { euGravo.current = g; const w = ws.current; if (w?.readyState === WebSocket.OPEN) w.send(JSON.stringify({ t: "gravando", valor: g })); }, []);

  useEffect(() => {
    let vivo = true;
    (async () => {
      let stream: MediaStream;
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: { echoCancellation: true, noiseSuppression: true } }); }
      catch { try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); setCam(false); } catch { setErro("Sem acesso à câmera/microfone. Libere no navegador e recarregue."); return; } }
      if (!vivo) { stream.getTracks().forEach((t) => t.stop()); return; }
      localRef.current = stream; setLocal(stream);
      const proto = location.protocol === "https:" ? "wss" : "ws";
      const pid = meuPid(codigo);
      let tentativas = 0, ultimaMsg = Date.now(), substituido = false;
      const conectar = (retomada: boolean) => {
        if (!vivo || saindo.current || substituido) return;
        const qs = new URLSearchParams(); if (nome) qs.set("nome", nome); if (consente) qs.set("consente", "1"); qs.set("pid", pid); if (retomada) qs.set("retomada", "1");
        const sock = new WebSocket(`${proto}://${location.host}/api/public/sala/${codigo}/sinal?${qs}`);
        ws.current = sock; ultimaMsg = Date.now();
        sock.onopen = () => { if (sock !== ws.current) return; setConectado(true); setRede("ok"); tentativas = 0; };
        // uma mensagem por vez: oferta, resposta e candidatos ICE precisam ser aplicados na ordem em que chegaram
        // (em paralelo, o candidato chegava antes da oferta terminar de ser aplicada e era descartado → vídeo não conectava)
        let fila: Promise<void> = Promise.resolve();
        sock.onmessage = (ev) => { fila = fila.then(() => tratar(ev)).catch((e) => console.warn("[sala] mensagem:", (e as Error).message)); };
        const tratar = async (ev: MessageEvent) => {
          if (sock !== ws.current) return; // mensagem atrasada da conexão velha
          ultimaMsg = Date.now();
          const m = JSON.parse(ev.data);
          if (m.t === "hb") return;
          if (m.t === "substituido") { substituido = true; setErro("Esta sala foi aberta em outra aba ou janela. Continue por lá."); return; }
          if (m.t === "bem-vindo") {
            meuId.current = m.eu.id;
            if (!m.retomada) for (const id of Object.keys(paresRef.current)) fecharPar(id); // o servidor não segurou o lugar: começa do zero
            const ids = new Set<string>(m.pares.map((p: { id: string }) => p.id));
            for (const id of Object.keys(paresRef.current)) if (!ids.has(id)) fecharPar(id);
            for (const p of m.pares) {
              const atual = paresRef.current[p.id];
              if (!atual) await criarPar(p, true);
              else { atual.instavel = false; if (quebrado(atual.pc)) await reiniciarIce(p.id); }
            }
            atualizar();
            if (equipe) sock.send(JSON.stringify({ t: "gravando", valor: euGravo.current }));
          }
          else if (m.t === "gravando") setGravando(!!m.valor);
          else if (m.t === "entrou") { if (paresRef.current[m.par.id]) fecharPar(m.par.id); await criarPar(m.par, false); }
          else if (m.t === "voltou") {
            const atual = paresRef.current[m.par.id];
            if (m.recarregou || !atual) { if (atual) fecharPar(m.par.id); await criarPar(m.par, false); } // recarregou a página: vem oferta nova
            else { atual.instavel = false; atualizar(); if (quebrado(atual.pc)) await reiniciarIce(m.par.id); }
          }
          else if (m.t === "instavel") { const p = paresRef.current[m.id]; if (p) { p.instavel = true; atualizar(); } }
          else if (m.t === "saiu") fecharPar(m.id);
          else if (m.t === "sinal") await aoSinal(m.de, m.dados);
          else if (m.t === "fala") salaAoVivo.falaCliente(m.nome, m.texto);
          else if (m.t === "proposta") { if (!equipe) { setProposta(m.dados ?? null); if (m.dados) setPropMin(false); } }
          else if (m.t === "placepay") { if (!equipe) { setCheckout(m.token ?? null); setMinimizado(false); } }
          else if (m.t === "placepay-status") { if (equipe) toast[m.status === "em_analise" ? "message" : "success"](m.msg, { duration: 10_000 }); else if (m.status === "pago" || m.status === "parcial") setMinimizado(false); }
          else if (m.t === "sala-estado") { setMensagens(m.chat ?? []); setItens(m.checklist ?? []); if (m.plano) setPlano(PV.planoDe(m.plano)); if (m.lado) setLado(m.lado); }
          else if (m.t === "plano") { const novo = PV.planoDe(m.plano); setPlano((x) => (novo.versao >= x.versao ? novo : x)); setPlanoErro(null); if (novo.itens.length || novo.fase !== "construindo") setPlanoAberto(true); }
          else if (m.t === "plano-erro") { setPlanoErro({ erro: m.erro, perguntas: m.perguntas ?? [] }); setPlanoAberto(true); }
          else if (m.t === "chat") { setMensagens((xs) => (xs.some((x) => x.id === m.msg.id) ? xs : [...xs, m.msg].slice(-200))); if (m.msg.de !== meuId.current && painelRef.current !== "chat") setNaoLidas((n) => n + 1); }
          else if (m.t === "checklist") setItens(m.itens ?? []);
          else if (m.t === "consente") { const p = paresRef.current[m.id]; if (p) { p.consente = !!m.valor; atualizar(); } }
        };
        sock.onclose = () => { if (sock !== ws.current) return; reconectar(); };
      };
      // reconecta com espera crescente (1 s, 2 s, 4 s… até 5 s), para sempre — a sala segura o lugar por 60 s no servidor
      const reconectar = () => {
        if (!vivo || saindo.current || substituido) return;
        const velho = ws.current; ws.current = null; try { velho?.close(); } catch { /* fechado */ }
        setRede("caiu");
        const espera = Math.min(5000, 1000 * 2 ** tentativas++);
        setTimeout(() => { if (!ws.current) conectar(true); }, espera);
      };
      conectar(false);
      // sinal de vida a cada 15 s; 45 s sem nada do servidor = conexão morta (wifi trocou, 4G caiu) → reconecta já
      const vigia = setInterval(() => {
        const sock = ws.current;
        if (sock?.readyState === WebSocket.OPEN) { sock.send(JSON.stringify({ t: "hb" })); if (Date.now() - ultimaMsg > 45_000) reconectar(); }
        // vídeo travado há tempo: tenta de novo o caminho de rede (ICE restart)
        for (const p of Object.values(paresRef.current)) if (quebrado(p.pc)) void reiniciarIce(p.id);
      }, 15_000);
      const voltouRede = () => { if (ws.current?.readyState !== WebSocket.OPEN) { tentativas = 0; reconectar(); } for (const p of Object.values(paresRef.current)) if (quebrado(p.pc)) void reiniciarIce(p.id); };
      window.addEventListener("online", voltouRede);
      limpar.current = () => { clearInterval(vigia); window.removeEventListener("online", voltouRede); };
    })();
    return () => { vivo = false; limpar.current?.(); const w = ws.current; ws.current = null; w?.close(); for (const p of Object.values(paresRef.current)) p.pc.close(); localRef.current?.getTracks().forEach((t) => t.stop()); telaRef.current?.getTracks().forEach((t) => t.stop()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codigo]);

  const enviar = (para: string, dados: unknown) => { const w = ws.current; if (w?.readyState === WebSocket.OPEN) w.send(JSON.stringify({ t: "sinal", para, dados })); };
  /** Refaz o caminho de rede do vídeo sem derrubar a chamada. Só um lado oferece (o de id menor); o outro pede. */
  async function reiniciarIce(id: string, forcar = false) {
    const par = paresRef.current[id]; if (!par || ws.current?.readyState !== WebSocket.OPEN) return; // sem sinalização: tenta quando reconectar
    if (meuId.current > id && !forcar) { enviar(id, { reiniciar: true }); return; }
    if (par.pc.signalingState !== "stable") return;
    try { const o = await par.pc.createOffer({ iceRestart: true }); await par.pc.setLocalDescription(o); enviar(id, { sdp: par.pc.localDescription }); } catch { /* tenta na próxima volta */ }
  }
  function atualizar() { setPares({ ...paresRef.current }); }
  async function criarPar(info: { id: string; nome: string; equipe: boolean; consente?: boolean }, iniciar: boolean) {
    const pc = new RTCPeerConnection({ iceServers: ice });
    const stream = new MediaStream();
    const par: Par = { ...info, consente: !!info.consente, pc, stream };
    paresRef.current[info.id] = par; atualizar();
    for (const t of localRef.current?.getTracks() ?? []) pc.addTrack(t, localRef.current!);
    pc.ontrack = (e) => { stream.addTrack(e.track); atualizar(); };
    pc.onicecandidate = (e) => { if (e.candidate) enviar(info.id, { candidate: e.candidate }); };
    // caiu o caminho de rede: NÃO fecha a chamada — refaz (ICE restart). "disconnected" costuma voltar sozinho: espera 3 s.
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === "failed") void reiniciarIce(info.id);
      else if (st === "disconnected") setTimeout(() => { if (paresRef.current[info.id]?.pc === pc && quebrado(pc)) void reiniciarIce(info.id); }, 3000);
      atualizar();
    };
    if (iniciar) { const oferta = await pc.createOffer(); await pc.setLocalDescription(oferta); enviar(info.id, { sdp: pc.localDescription }); }
  }
  async function aoSinal(de: string, dados: any) {
    const par = paresRef.current[de]; if (!par) return;
    if (dados.reiniciar) { await reiniciarIce(de, true); return; }
    if (dados.sdp) {
      try {
        // duas ofertas ao mesmo tempo: o lado de id menor mantém a dele; o outro desfaz a sua e responde
        const colisao = dados.sdp.type === "offer" && par.pc.signalingState !== "stable";
        if (colisao && meuId.current < de) return;
        if (colisao) await par.pc.setLocalDescription({ type: "rollback" });
        if (dados.sdp.type === "answer" && par.pc.signalingState !== "have-local-offer") return; // resposta atrasada
        await par.pc.setRemoteDescription(dados.sdp);
        for (const c of par.pendentes?.splice(0) ?? []) { try { await par.pc.addIceCandidate(c); } catch { /* antigo */ } }
        if (dados.sdp.type === "offer") { const resp = await par.pc.createAnswer(); await par.pc.setLocalDescription(resp); enviar(de, { sdp: par.pc.localDescription }); }
      } catch (e) { console.warn("[sala] sinal:", (e as Error).message); }
    } else if (dados.candidate) {
      // ainda sem a oferta/resposta do outro lado: guarda e aplica logo depois (antes eram descartados)
      if (!par.pc.remoteDescription) { (par.pendentes ??= []).push(dados.candidate); return; }
      try { await par.pc.addIceCandidate(dados.candidate); } catch { /* candidato de uma negociação antiga */ }
    }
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
  const mandar = (m: unknown) => { const w = ws.current; if (w?.readyState === WebSocket.OPEN) w.send(JSON.stringify(m)); else toast.message("Reconectando… tente de novo em alguns segundos."); };
  function abrirPainel(p: "chat" | "check") { setPainel((x) => (x === p ? null : p)); if (p === "chat") setNaoLidas(0); }
  function sair() { saindo.current = true; const w = ws.current; try { w?.send(JSON.stringify({ t: "tchau" })); } catch { /* já caiu */ } setTimeout(() => w?.close(), 200); onSair(); }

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
    r.onresult = (e: any) => { let t = ""; for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) t += e.results[i][0].transcript + " "; if (t.trim() && ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify({ t: "fala", texto: t.trim() })); };
    r.onend = () => { if (ativo) try { r.start(); } catch { /* já rodando */ } };
    try { r.start(); } catch { /* sem permissão */ }
    return () => { ativo = false; try { r.stop(); } catch { /* parado */ } };
  }, [equipe, leituraLigada, conectado]);
  const avisarCaptura = useCallback(() => { const w = ws.current; if (w?.readyState === WebSocket.OPEN) w.send(JSON.stringify({ t: "chat", texto: "⚠️ Tentativa de captura de tela detectada." })); }, []);
  function desligarLeitura() { setLeituraLigada(false); mandar({ t: "consente", valor: false }); }
  const n = lista.length + 1;
  const cols = n <= 1 ? "grid-cols-1" : n <= 4 ? "grid-cols-2" : "grid-cols-3";
  const faixasAudio = [...(localRef.current?.getAudioTracks() ?? []), ...lista.flatMap((p) => p.stream.getAudioTracks())];
  return (
    <div className="flex h-full flex-col">
    {gravando && <AvisoGravando />}
    <div className="relative flex min-h-0 flex-1 flex-col">
      {proposta && !equipe && !propMin && (
        <div className="absolute inset-0 z-30 flex flex-col bg-[#0B1020]">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3 py-2 text-sm text-white">
            <span className="font-semibold">📄 Sua proposta</span>
            <button type="button" onClick={() => setPropMin(true)} className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold hover:bg-white/20">Ver o vídeo</button>
          </div>
          <iframe title="Proposta" srcDoc={P.renderPropostaHTML(proposta, { pagamentoPrimeiro: true })} className="w-full flex-1" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" />
        </div>
      )}
      {proposta && !equipe && propMin && <button type="button" onClick={() => setPropMin(false)} className={cn("absolute left-1/2 z-30 -translate-x-1/2 rounded-full bg-[#FF6A00] px-5 py-2 text-sm font-bold text-white shadow-xl", checkout && minimizado ? "top-14" : "top-3")}>📄 Sua proposta · tocar para ver</button>}
      {checkout && !equipe && !minimizado && <div className="pointer-events-none absolute inset-0 z-40"><CheckoutPlacePay token={checkout} naCall onFechar={() => setMinimizado(true)} /></div>}
      {checkout && !equipe && minimizado && <button type="button" onClick={() => setMinimizado(false)} className="absolute left-1/2 top-3 z-40 -translate-x-1/2 animate-pulse rounded-full bg-white px-5 py-2 text-sm font-bold text-ink shadow-xl">💳 Seu pagamento está aberto · tocar para ver</button>}
      {!equipe && <AntiCaptura nome={nome ?? "Convidado"} onCaptura={avisarCaptura} />}
      {erro && <p className="m-3 rounded-2xl bg-coral-950 px-4 py-3 text-sm text-coral-700">{erro}</p>}
      {!erro && rede === "caiu" && <p className="absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-full bg-amber-500 px-4 py-1.5 text-xs font-semibold text-ink shadow-lg">Internet oscilou · reconectando sozinho… a gravação continua</p>}
      <div className="flex min-h-0 flex-1">
      <div className={cn("grid flex-1 gap-2 p-2", cols)}>
        <CameraMelhorada stream={tela ? telaRef.current : local} nome={`Você${tela ? " (tela)" : ""}`} mudo espelho={!tela} semCam={!cam && !tela} />
        {lista.map((p) => <CameraMelhorada key={p.id} stream={p.stream} nome={p.nome + (p.equipe ? " · Place2u" : "") + (p.instavel || quebrado(p.pc) ? " · reconectando…" : "")} />)}
        {!lista.length && <div className="flex items-center justify-center rounded-2xl border border-dashed border-surface/20 text-sm text-white/60">Aguardando os outros participantes… Mande o link da sala.</div>}
      </div>
      {planoAberto && (
        <div className="absolute inset-y-2 right-2 z-30 w-[min(380px,calc(100%-1rem))] lg:static lg:z-auto lg:w-[360px] lg:shrink-0 lg:py-2 lg:pr-2">
          <PlanoLateral plano={plano} lado={lado} eventoId={eventoId} enviar={(acao) => mandar({ t: "plano", acao })} erro={planoErro} limparErro={() => setPlanoErro(null)} onFechar={() => setPlanoAberto(false)} />
        </div>
      )}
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
        <BotaoPainel ativo={planoAberto} onClick={() => setPlanoAberto((x) => !x)} Icon={ListChecks} label="Plano ao vivo" badge={plano.itens.length} discreto />
        <BotaoPainel ativo={painel === "chat"} onClick={() => abrirPainel("chat")} Icon={MessageCircle} label="Mensagens" badge={naoLidas} />
        <BotaoPainel ativo={painel === "check"} onClick={() => abrirPainel("check")} Icon={ClipboardList} label="Entregáveis" badge={itens.filter((i) => !i.feito).length} discreto />
        {equipe && <GravadorAudio eventoId={eventoId} faixas={faixasAudio} onGravando={avisarGravacao} />}
        <Button variant="danger" size="sm" className="h-10" onClick={sair}><PhoneOff className="h-4 w-4" />Sair</Button>
      </div>
    </div>
    </div>
  );
}

/** faixa fixa no topo, fora do vídeo: proposta e checkout abertos não cobrem */
export function AvisoGravando() {
  return <p role="status" data-gravando className="flex shrink-0 items-center justify-center gap-2 bg-[#b91c1c] px-3 py-1.5 text-center text-sm font-semibold text-white"><Circle className="h-3 w-3 shrink-0 animate-pulse fill-current" />Esta reunião está sendo gravada (áudio) para a transcrição e o plano de ação.</p>;
}

function Botao({ on, onClick, Icon, IconOff, label }: { on: boolean; onClick: () => void; Icon: typeof Mic; IconOff: typeof Mic; label: string }) {
  return <button type="button" onClick={onClick} title={label} aria-label={label} className={cn("flex h-10 w-10 items-center justify-center rounded-full", on ? "bg-white/15 hover:bg-surface/25" : "bg-coral-600 hover:bg-coral-700")}>{on ? <Icon className="h-4 w-4" /> : <IconOff className="h-4 w-4" />}</button>;
}

function BotaoPainel({ ativo, onClick, Icon, label, badge = 0, discreto }: { ativo: boolean; onClick: () => void; Icon: typeof Mic; label: string; badge?: number; discreto?: boolean }) {
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label} className={cn("relative flex h-10 w-10 items-center justify-center rounded-full transition", ativo ? "bg-white text-black" : "bg-white/15 hover:bg-surface/25")}>
      <Icon className="h-4 w-4" />
      {badge > 0 && <span className={cn("absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white", discreto ? "bg-emerald-600" : "bg-coral-600")}>{badge > 9 ? "9+" : badge}</span>}
    </button>
  );
}

/**
 * Grava o áudio de todos (local + remotos) à prova de queda: trecho de 5 s → IndexedDB → sobe na hora (gravacao-segura.ts).
 * Internet caiu: os trechos esperam no navegador e sobem quando voltar. "Parar e salvar" (ou sair da sala) espera tudo
 * subir e o servidor monta o arquivo → transcrição → plano. Fechou o navegador: o que ficou sobe na próxima abertura e o
 * servidor finaliza sozinho depois de 15 min.
 */
interface Gravacao { mr: MediaRecorder; ctx: AudioContext; dest: MediaStreamAudioDestinationNode; ligados: Set<string>; sessao: string; n: number; memoria: Parte[]; salvando: Promise<unknown>[]; enviando: Promise<number> | null; inicio: number }
async function subirTrechos(evento: string, r: Pick<Gravacao, "memoria" | "enviando">) {
  while (r.enviando) await r.enviando;
  r.enviando = enviarPendentes(evento, r.memoria).finally(() => { r.enviando = null; });
  return r.enviando;
}
const esperar = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** Para o gravador, espera todos os trechos subirem (tenta por ~5 min) e pede ao servidor para montar o arquivo. */
async function encerrarGravacao(evento: string, r: Gravacao, aoMudar?: (faltam: number) => void) {
  await new Promise<void>((ok) => { if (r.mr.state === "inactive") return ok(); r.mr.addEventListener("stop", () => ok(), { once: true }); r.mr.stop(); });
  await esperar(200); await Promise.all(r.salvando);
  void r.ctx.close();
  let faltam = 1;
  for (let i = 0; i < 20 && faltam > 0; i++) { faltam = await subirTrechos(evento, r); aoMudar?.(faltam); if (faltam) await esperar(Math.min(20_000, 3000 * (i + 1))); }
  if (faltam) { toast.warning(`Gravação guardada neste navegador (${faltam} trechos esperando a internet). Não limpe o navegador: ela sobe sozinha ao reabrir a sala.`, { duration: 20_000 }); return; }
  try { const f = await finalizar(evento); toast[f.erro ? "warning" : "success"](f.erro ?? `Gravação salva (${f.minutos} min). Transcrevendo…`, { duration: 10_000 }); }
  catch (e) { toast.error(`A gravação subiu, mas não montou agora (${(e as Error).message}). O servidor monta sozinho em até 20 min.`, { duration: 20_000 }); }
}

export function GravadorAudio({ eventoId, faixas, onGravando }: { eventoId: string; faixas: MediaStreamTrack[]; /** avisa a sala inteira (função estável) */ onGravando: (g: boolean) => void }) {
  const [gravando, setGravando] = useState(false);
  useEffect(() => onGravando(gravando), [gravando, onGravando]);
  const [salvando, setSalvando] = useState(false);
  const [faltam, setFaltam] = useState(0);
  const [, setTique] = useState(0);
  const rec = useRef<Gravacao | null>(null);
  // sobra de uma gravação anterior (página recarregou/fechou no meio): sobe agora
  useEffect(() => {
    void partesDoEvento(eventoId).then((ps) => { if (!ps.length) return; toast.message(`Recuperando ${ps.length} trechos de gravação guardados neste navegador…`); void enviarPendentes(eventoId).then((f) => { if (!f) toast.success("Trechos recuperados. Ao parar a gravação (ou em até 20 min) entram no arquivo da reunião."); }); });
  }, [eventoId]);
  useEffect(() => {
    const r = rec.current; if (!r) return;
    for (const t of faixas) { if (r.ligados.has(t.id)) continue; r.ligados.add(t.id); r.ctx.createMediaStreamSource(new MediaStream([t])).connect(r.dest); }
  }, [faixas, gravando]);
  // relógio + nova tentativa de subir a cada 10 s; aviso ao fechar a aba gravando; sair da sala = parar e salvar
  useEffect(() => {
    if (!gravando) return;
    const t = setInterval(() => { setTique((x) => x + 1); const r = rec.current; if (r) void subirTrechos(eventoId, r).then(setFaltam); }, 10_000);
    const aviso = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", aviso);
    return () => { clearInterval(t); window.removeEventListener("beforeunload", aviso); };
  }, [gravando, eventoId]);
  useEffect(() => () => { const r = rec.current; if (r) { rec.current = null; void encerrarGravacao(eventoId, r); } }, [eventoId]);

  function iniciar() {
    const ctx = new AudioContext(), dest = ctx.createMediaStreamDestination();
    const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "audio/webm";
    const mr = new MediaRecorder(dest.stream, { mimeType: mime, audioBitsPerSecond: 64_000 }); // 64 kbps: ~45 MB em 90 min, ótimo para transcrever
    const r: Gravacao = { mr, ctx, dest, ligados: new Set(), sessao: novaSessao(), n: 0, memoria: [], salvando: [], enviando: null, inicio: Date.now() };
    mr.ondataavailable = (e) => {
      if (!e.data.size) return;
      const parte = { evento: eventoId, sessao: r.sessao, n: r.n++, blob: e.data };
      const p = guardarParte(parte).then((ok) => { if (!ok) r.memoria.push({ ...parte, k: chave(parte.evento, parte.sessao, parte.n) }); return subirTrechos(eventoId, r).then(setFaltam); });
      r.salvando.push(p);
    };
    mr.onerror = () => toast.error("O gravador do navegador parou. Clique em Gravar de novo: o que já foi gravado está salvo.");
    rec.current = r;
    mr.start(5_000); setGravando(true);
    toast.message("Gravando o áudio da reunião (salvo a cada 5 s). Todos na sala estão vendo o aviso.");
  }
  async function parar() {
    const r = rec.current; if (!r) return;
    rec.current = null; setGravando(false); setSalvando(true);
    try { await encerrarGravacao(eventoId, r, setFaltam); } finally { setSalvando(false); }
  }
  const r = rec.current, seg = r ? Math.floor((Date.now() - r.inicio) / 1000) : 0;
  const tempo = `${Math.floor(seg / 3600) ? `${Math.floor(seg / 3600)}:` : ""}${String(Math.floor(seg / 60) % 60).padStart(2, "0")}:${String(seg % 60).padStart(2, "0")}`;
  if (salvando) return <Button size="sm" variant="dark" className="h-10" loading>Salvando{faltam ? ` (${faltam})` : ""}…</Button>;
  return !gravando
    ? <Button size="sm" variant="danger" className="h-10" onClick={iniciar}><Circle className="h-3 w-3 fill-current" />Gravar</Button>
    : <Button size="sm" variant="dark" className="h-10" onClick={() => void parar()} title={faltam ? `${faltam} trechos esperando a internet (guardados no navegador)` : "Tudo salvo no servidor"}>
        <Square className="h-3 w-3 fill-current text-coral-500" />{tempo}{faltam > 1 ? ` · ⏳${faltam}` : " · ✓"} · Parar e salvar
      </Button>;
}
