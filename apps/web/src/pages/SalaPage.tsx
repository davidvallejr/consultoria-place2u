/**
 * PlaceMeet — a sala de vídeo da Place2u (/sala/:codigo, pelo link que toda reunião ganha ao ser marcada).
 * Vídeo/áudio/tela via LiveKit (WebRTC). Quem está logado entra direto; o cliente informa o nome.
 * Para a equipe, ao lado do vídeo: copiloto ao vivo (termômetro) e gravação do áudio da reunião (todos os participantes,
 * mixado no navegador) que, ao encerrar, vira a gravação do evento → transcrição → plano de ação.
 *  ponytail: gravação de VÍDEO composto fica para o Egress do LiveKit (precisa de armazenamento S3); o áudio já resolve transcrição e análise.
 */
import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { LiveKitRoom, VideoConference, useLocalParticipant, useTracks } from "@livekit/components-react";
import { Track } from "livekit-client";
import "@livekit/components-styles";
import { Circle, Square } from "lucide-react";
import { api } from "@/lib/api";
import { hora } from "@/lib/agenda";
import { fullDate, cap } from "@/lib/format";
import { Button, Field, Input, Spinner } from "@/components/ui";
import { Copiloto } from "@/pages/CopilotoPage";
import { SalaP2P } from "@/components/SalaP2P";
import { VenderPlacePay } from "@/components/placepay/VenderPlacePay";

interface Info { ativa: boolean; modo: "livekit" | "p2p"; ice: RTCIceServer[]; url: string | null; evento: { id: string; titulo: string; tipo: string; inicio: string; fim: string; especialista: string; cliente: string | null }; eu: { nome: string; equipe: boolean; podeCopiloto: boolean } | null }

export default function SalaPage() {
  const { codigo = "" } = useParams();
  const info = useQuery({ queryKey: ["sala", codigo], queryFn: () => api.get<Info>(`/api/public/sala/${codigo}`), retry: false });
  const [nome, setNome] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [saiu, setSaiu] = useState(false);
  const [entrouP2P, setEntrouP2P] = useState(false);
  const [consente, setConsente] = useState(false);
  const entrar = useMutation({ mutationFn: () => api.post<{ token: string; url: string }>(`/api/public/sala/${codigo}/token`, info.data?.eu ? {} : { nome }), onSuccess: (r) => setToken(r.token), onError: (e) => toast.error((e as Error).message) });
  useEffect(() => { if (info.data?.eu && info.data.modo === "livekit" && !token && !entrar.isPending) entrar.mutate(); }, [info.data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (info.error) return <Tela><p className="text-coral-700">{(info.error as Error).message}</p></Tela>;
  if (!info.data) return <Tela><Spinner className="h-7 w-7" /></Tela>;
  const d = info.data, e = d.evento;
  const cabecalho = <><p className="text-sm font-semibold text-brand-700">PlaceMeet</p><h1 className="text-xl font-bold tracking-tight">{e.titulo}</h1><p className="text-sm text-ink-muted">{cap(fullDate(e.inicio.slice(0, 10)))} · {hora(e.inicio)}–{hora(e.fim)} · com {e.especialista}</p></>;
  const p2p = d.modo === "p2p";
  if (saiu) return <Tela>{cabecalho}<p className="mt-4 text-ink-muted">Você saiu da reunião. Obrigado!</p>{d.eu && <a className="mt-3 inline-block underline" href="/agenda">Voltar à agenda</a>}</Tela>;
  const pronto = p2p ? entrouP2P || !!d.eu : !!token;
  if (!pronto) return (
    <Tela>{cabecalho}
      {d.eu && !p2p ? <Spinner className="mt-4" /> : (
        <form className="mt-5 space-y-3" onSubmit={(ev) => { ev.preventDefault(); if (p2p) setEntrouP2P(true); else entrar.mutate(); }}>
          <Field label="Seu nome"><Input value={nome} onChange={(x) => setNome(x.target.value)} autoFocus required minLength={2} /></Field>
          <Button type="submit" size="lg" className="w-full" loading={entrar.isPending}>Entrar na reunião</Button>
          <p className="text-xs text-ink-muted">Ao entrar, o navegador vai pedir câmera e microfone. A reunião pode ser gravada e transcrita para o plano de ação.</p>
          {p2p && <label className="flex items-start gap-2 text-xs text-ink-muted"><input type="checkbox" className="mt-0.5" checked={consente} onChange={(x) => setConsente(x.target.checked)} />
            <span>Autorizo a <b>leitura automática</b> desta reunião (minha fala, tom de voz e expressões), feita durante a chamada para ajudar o atendimento. As imagens não são gravadas nem enviadas; só indicadores. Posso desligar a qualquer momento.</span></label>}
        </form>
      )}
    </Tela>
  );
  const equipe = !!d.eu?.podeCopiloto;
  return (
    <div className="flex h-dvh flex-col bg-[#0a0a0a] text-white lg:flex-row">
      <div className="min-h-0 flex-1">
        {p2p ? <SalaP2P codigo={codigo} nome={d.eu ? null : nome} ice={d.ice} eventoId={e.id} equipe={equipe} consente={!d.eu && consente} onSair={() => setSaiu(true)} /> : (
          <LiveKitRoom serverUrl={d.url!} token={token!} connect video audio onDisconnected={() => setSaiu(true)} data-lk-theme="default" style={{ height: "100%" }}>
            <VideoConference />
            {equipe && <GravadorAudio eventoId={e.id} />}
          </LiveKitRoom>
        )}
      </div>
      {equipe && (
        <aside className="max-h-[45dvh] w-full overflow-y-auto border-t border-surface/10 bg-surface p-4 text-ink lg:max-h-none lg:w-[400px] lg:border-l lg:border-t-0">
          <AbasEquipe eventoId={e.id} p2p={p2p} />
        </aside>
      )}
    </div>
  );
}

/** Lateral da equipe: o copiloto (termômetro) e o PlacePay (fechar e cobrar na hora). As duas ficam montadas. */
function AbasEquipe({ eventoId, p2p }: { eventoId: string; p2p: boolean }) {
  const [aba, setAba] = useState<"copiloto" | "placepay">("copiloto");
  return (
    <>
      <div className="sticky -top-4 z-10 -mx-4 -mt-4 mb-4 grid grid-cols-2 gap-1 border-b border-line bg-surface p-2">
        {(["copiloto", "placepay"] as const).map((a) => (
          <button key={a} type="button" onClick={() => setAba(a)} className={`rounded-lg py-2 text-sm font-semibold transition ${aba === a ? "bg-ink text-canvas" : "text-ink-muted hover:text-ink"}`}>
            {a === "copiloto" ? "Copiloto" : <>Place<b>Pay</b> · fechar</>}
          </button>
        ))}
      </div>
      <div className={aba === "copiloto" ? "" : "hidden"}><Copiloto id={eventoId} compacto /></div>
      <div className={aba === "placepay" ? "" : "hidden"}>{p2p ? <VenderPlacePay eventoId={eventoId} naSala /> : <p className="text-sm text-ink-muted">Mostrar na tela do cliente funciona na sala nativa (P2P). Aqui você pode gerar o link e mandar pelo WhatsApp em PlacePay › Nova venda.</p>}</div>
    </>
  );
}

function Tela({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-dvh items-center justify-center bg-canvas px-6"><div className="card w-full max-w-md p-8">{children}</div></div>;
}

/** Grava o áudio de todos (microfones remotos + o meu) num único arquivo e, ao parar, sobe como gravação do evento. */
function GravadorAudio({ eventoId }: { eventoId: string }) {
  const tracks = useTracks([Track.Source.Microphone], { onlySubscribed: true });
  const { microphoneTrack } = useLocalParticipant();
  const [gravando, setGravando] = useState(false);
  const rec = useRef<{ mr: MediaRecorder; ctx: AudioContext; dest: MediaStreamAudioDestinationNode; ligados: Set<string>; partes: Blob[] } | null>(null);
  const subir = useMutation({
    mutationFn: (blob: Blob) => { const fd = new FormData(); fd.append("arquivo", new File([blob], `reuniao-${eventoId}.webm`, { type: "audio/webm" })); return api.post<{ status: string; erro?: string | null }>(`/api/eventos/${eventoId}/gravacao`, fd); },
    onSuccess: (r) => toast[r.erro ? "warning" : "success"](r.erro ?? "Gravação salva. Transcrevendo…"), onError: (e) => toast.error((e as Error).message),
  });
  // liga cada faixa de microfone (remota ou local) no mixer enquanto grava
  useEffect(() => {
    const r = rec.current; if (!r) return;
    const faixas = [...tracks.map((t) => t.publication?.track?.mediaStreamTrack).filter(Boolean), microphoneTrack?.track?.mediaStreamTrack].filter(Boolean) as MediaStreamTrack[];
    for (const mst of faixas) { if (r.ligados.has(mst.id)) continue; r.ligados.add(mst.id); r.ctx.createMediaStreamSource(new MediaStream([mst])).connect(r.dest); }
  }, [tracks, microphoneTrack, gravando]);
  function iniciar() {
    const ctx = new AudioContext(), dest = ctx.createMediaStreamDestination();
    const mr = new MediaRecorder(dest.stream, { mimeType: MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "audio/webm" });
    const partes: Blob[] = [];
    mr.ondataavailable = (e) => { if (e.data.size) partes.push(e.data); };
    mr.onstop = () => { const blob = new Blob(partes, { type: "audio/webm" }); if (blob.size > 10_000) subir.mutate(blob); else toast.error("Gravação vazia."); ctx.close(); };
    rec.current = { mr, ctx, dest, ligados: new Set(), partes };
    mr.start(5_000); setGravando(true);
    toast.message("Gravando o áudio da reunião. Avise os participantes.");
  }
  function parar() { rec.current?.mr.stop(); rec.current = null; setGravando(false); }
  return (
    <div className="pointer-events-auto absolute left-3 top-3 z-20">
      {!gravando ? <Button size="sm" variant="danger" className="h-8" onClick={iniciar}><Circle className="h-3 w-3 fill-current" />Gravar</Button>
        : <Button size="sm" variant="dark" className="h-8 animate-pulse" loading={subir.isPending} onClick={parar}><Square className="h-3 w-3 fill-current" />Parar e salvar</Button>}
    </div>
  );
}
