/** Abre o guia da tela atual: sozinho conforme o acesso (domain/guia.ts) ou pelo botão "?". Equipe guarda no login; cliente, no aparelho. */
import { useEffect, useMemo, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleHelp } from "lucide-react";
import { guia as G } from "@place2u/domain";
import { api } from "@/lib/api";
import { visaoEquipe, type Me } from "@/lib/session";
import { GUIA_MENU, guiaDa, type Guia } from "@/lib/guia-telas";
import { Passeio, useAbrirQuandoLivre, type ModoPasseio } from "@/components/Passeio";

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
/** `automatico`: só quando o painel está todo aberto; antes disso, quem explica é o onboarding */
export function GuiaCliente({ automatico = true }: { automatico?: boolean }) {
  const rota = useLocation().pathname, guia = guiaDa(rota);
  const [estado] = useState(ler);
  if (!guia) return null;
  return <Controle key={rota} guia={guia} estado={estado} automatico={automatico} marcar={(parar) => { memoria = G.marcarGuia(ler(), guia.id, parar); try { localStorage.setItem(CHAVE, JSON.stringify(memoria)); } catch { /* fica na memória */ } }} />;
}

export const temGuia = (rota: string) => !!guiaDa(rota);
export function BotaoGuiaCliente() {
  return temGuia(useLocation().pathname) ? <button type="button" aria-label="Como usar" onClick={abrirGuia} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-ink-muted hover:text-ink"><CircleHelp className="h-[18px] w-[18px]" /><span className="hidden sm:inline">Como usar</span></button> : null;
}
