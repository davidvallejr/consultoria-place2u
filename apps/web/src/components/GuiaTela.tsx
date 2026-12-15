/** Abre o guia da tela atual: sozinho conforme o acesso (domain/guia.ts) ou pelo botão "?". Equipe guarda no login; cliente, no aparelho. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleHelp, MousePointerClick, PlayCircle } from "lucide-react";
import { guia as G } from "@place2u/domain";
import { api } from "@/lib/api";
import { useConsultoria } from "@/lib/consultoria";
import { visaoEquipe, type Me } from "@/lib/session";
import { GUIA_MENU, guiaDa, type Guia } from "@/lib/guia-telas";
import { Passeio, useAbrirQuandoLivre, type ModoPasseio } from "@/components/Passeio";
import { Apresentacao, DURACAO_TEXTO } from "@/components/guia/Apresentacao";

const ABRIR = "guia:abrir";
export const abrirGuia = () => dispatchEvent(new Event(ABRIR));

function Controle({ guia, estado, marcar, automatico }: { guia: Guia; estado: G.EstadoGuias | undefined; marcar: (parar: boolean) => void; automatico: boolean }) {
  const [sp, setSp] = useSearchParams(), pedido = sp.get("passeio") === "1";
  const [modo, setModo] = useState<ModoPasseio | null>(null), [feito, setFeito] = useState(false);
  const sozinho = automatico && !feito && estado ? G.modoDoGuia(estado, guia.id) : null;
  useAbrirQuandoLivre(!modo && (!!sozinho || pedido), () => setModo(pedido ? "livre" : sozinho));
  useEffect(() => { const f = () => setModo((m) => m ?? "livre"); addEventListener(ABRIR, f); return () => removeEventListener(ABRIR, f); }, []);
  if (!modo) return null;
  return <Passeio guia={guia} modo={modo} onFim={(viu, parar) => {
    setModo(null); setFeito(true);
    if (viu && automatico) marcar(!!parar);
    if (pedido) setSp((s) => { s.delete("passeio"); return s; }, { replace: true });
  }} />;
}

export function GuiaEquipe({ me }: { me: Me }) {
  const rota = useLocation().pathname, qc = useQueryClient(), ligado = !me.verComo; // vendo como outra pessoa: só pelo botão
  const q = useQuery({ queryKey: ["guias"], enabled: ligado, staleTime: Infinity, queryFn: () => api.get<G.EstadoGuias>("/api/guias") });
  const guia = useMemo(() => { const g = guiaDa(rota, !visaoEquipe(me)); return g?.id === "hoje" ? { ...g, paradas: [...GUIA_MENU, ...g.paradas] } : g; }, [rota, me]);
  if (!guia) return null;
  return <Controle key={rota} guia={guia} estado={q.data} automatico={ligado} marcar={(parar) => {
    qc.setQueryData<G.EstadoGuias>(["guias"], (e) => G.marcarGuia(e ?? G.GUIA_VAZIO, guia.id, parar));
    api.put("/api/guias", { tela: guia.id, parar }).catch(() => undefined); // sem rede: o guia volta no próximo acesso
  }} />;
}

const CHAVE = "p2u-guias-cliente";
let memoria: G.EstadoGuias = G.GUIA_VAZIO; // navegador sem armazenamento: vale até fechar a página
const ler = () => { try { return G.lerGuias(JSON.parse(localStorage.getItem(CHAVE) ?? "null") ?? memoria); } catch { return memoria; } };
const guardar = (e: G.EstadoGuias) => { memoria = e; try { localStorage.setItem(CHAVE, JSON.stringify(e)); } catch { /* fica na memória */ } };
/** `automatico`: só quando o painel está todo aberto; antes disso, quem explica é o onboarding */
export function GuiaCliente({ automatico = true }: { automatico?: boolean }) {
  const rota = useLocation().pathname, guia = guiaDa(rota);
  const [estado] = useState(ler);
  if (!guia) return null;
  return <Controle key={rota} guia={guia} estado={estado} automatico={automatico} marcar={(parar) => guardar(G.marcarGuia(ler(), guia.id, parar))} />;
}

const ABERTURA = "video-abertura";
/**
 * O vídeo como primeira tela do cliente: abre sozinho antes de ele responder qualquer coisa da entrada e, quando termina (ou ele
 * toca em Pular), dá lugar ao painel. Só na casa, como o vídeo do "Como usar".
 */
export function VideoDeAbertura() {
  const casa = useConsultoria().data?.casa;
  // decide depois de montar: a janela do vídeo se pendura na área do cliente, que precisa já estar na página
  const [aberto, setAberto] = useState(false);
  // ponytail: visto por aparelho, junto dos outros guias do cliente; vira coluna no cadastro se precisar valer entre aparelhos
  useLayoutEffect(() => setAberto(!ler().telas[ABERTURA]), []);
  if (!casa || !aberto) return null;
  return <Apresentacao abertura onFechar={() => {
    guardar(G.marcarGuia(ler(), ABERTURA)); setAberto(false);
    // o foco vai para o título da entrada, que é o que passa a estar na tela
    requestAnimationFrame(() => document.querySelector<HTMLElement>("main h1[tabindex='-1']")?.focus({ preventScroll: true }));
  }} />;
}

export const temGuia = (rota: string) => !!guiaDa(rota);

/** as duas formas de ver o guia do painel: o vídeo do David do Valle ou o passo a passo na própria tela */
function EscolhaGuia({ onVideo, onPassos, onFechar }: { onVideo: () => void; onPassos: () => void; onFechar: () => void }) {
  useEffect(() => { const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); }; addEventListener("keydown", tecla); return () => removeEventListener("keydown", tecla); }, [onFechar]);
  const opcao = "flex min-h-11 w-full items-start gap-3 rounded-2xl border border-line p-4 text-left transition hover:border-ink-soft hover:shadow-card";
  return createPortal(
    <div className="fixed inset-0 z-[95] grid place-items-center bg-black/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="escolha-guia" onClick={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <div className="w-full max-w-md rounded-3xl bg-surface p-5 text-ink shadow-2xl">
        <h2 id="escolha-guia" className="text-lg font-semibold leading-snug">Como você quer ver?</h2>
        <p className="mt-1 text-[15px] text-ink-muted">As duas formas explicam o mesmo painel.</p>
        <div className="mt-4 grid gap-2">
          <button type="button" autoFocus onClick={onVideo} className={opcao}><PlayCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--escola,#ff6f21)]" /><span><b className="block font-semibold">Assistir ao vídeo</b><span className="text-[15px] text-ink-muted">David do Valle explica cada parte, em {DURACAO_TEXTO}.</span></span></button>
          <button type="button" onClick={onPassos} className={opcao}><MousePointerClick className="mt-0.5 h-5 w-5 shrink-0 text-[var(--escola,#ff6f21)]" /><span><b className="block font-semibold">Passo a passo na tela</b><span className="text-[15px] text-ink-muted">O painel destaca uma parte por vez e você avança no seu ritmo.</span></span></button>
        </div>
        <button type="button" onClick={onFechar} className="mt-2 min-h-11 px-1 text-sm text-ink-muted hover:text-ink">Agora não</button>
      </div>
    </div>, document.querySelector(".area-cliente") ?? document.body); // fora do cabeçalho: o desfoque dele prenderia a janela ali dentro
}

/** "Como usar": na casa, o painel do cliente oferece o vídeo ou o passo a passo; nas outras telas e consultorias, só o passo a passo */
export function BotaoGuiaCliente() {
  const guia = guiaDa(useLocation().pathname), casa = useConsultoria().data?.casa;
  const [aberto, setAberto] = useState<"escolha" | "video" | null>(null), botao = useRef<HTMLButtonElement>(null);
  if (!guia) return null;
  const comVideo = !!casa && guia.id === "cliente-painel", passos = () => { setAberto(null); abrirGuia(); };
  const fechar = () => { setAberto(null); botao.current?.focus({ preventScroll: true }); }; // o foco volta para onde a pessoa estava
  return (
    <>
      <button ref={botao} type="button" aria-label="Como usar" onClick={() => (comVideo ? setAberto("escolha") : abrirGuia())} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-ink-muted hover:text-ink"><CircleHelp className="h-[18px] w-[18px]" /><span className="hidden sm:inline">Como usar</span></button>
      {aberto === "escolha" && <EscolhaGuia onVideo={() => setAberto("video")} onPassos={passos} onFechar={fechar} />}
      {aberto === "video" && <Apresentacao onFechar={fechar} onPassos={passos} />}
    </>
  );
}
