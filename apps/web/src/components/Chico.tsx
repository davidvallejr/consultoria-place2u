/**
 * Chico, o assistente (comunicação e mascote da agenda do Matheus): botão flutuante com o macaco-prego, balão com a
 * saudação e a primeira pendência, painel com tudo que pede atenção (reunião hoje → guia, falta transcrição, cliente sem
 * contato, lição de casa atrasada, diagnóstico velho) e uma dica por tela. Lembrete 5 min antes de cada reunião
 * (cartão na tela + notificação do navegador, se liberada).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { diaDe, hora, type Agenda, type Evento } from "@/lib/agenda";
import { todayISO } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useNomeAssistente } from "@/lib/consultoria";

export function ChicoSVG({ size = 64, className }: { size?: number; className?: string }) {
  return (
    <svg className={cn("chico", className)} width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
      <rect x="4" y="4" width="112" height="112" rx="34" fill="#162131" stroke="rgba(255,255,255,.16)" strokeWidth="2" />
      <circle cx="27" cy="62" r="13" fill="#e44919" /><circle cx="93" cy="62" r="13" fill="#e44919" />
      <circle cx="27" cy="62" r="6" fill="#ffd9c9" /><circle cx="93" cy="62" r="6" fill="#ffd9c9" />
      <circle cx="60" cy="60" r="34" fill="#e44919" />
      <path d="M60 30 l7 -9 l3 11 z" fill="#c63b10" />
      <path d="M60 45 C52 37 36 40 36 55 C36 62 39 66 42 69 C38 76 44 88 60 88 C76 88 82 76 78 69 C81 66 84 62 84 55 C84 40 68 37 60 45 Z" fill="#fff4ee" />
      <g className="chico-eyes"><rect x="45" y="52" width="7" height="10" rx="3.5" fill="#162131" /><rect x="68" y="52" width="7" height="10" rx="3.5" fill="#162131" /></g>
      <circle cx="56.5" cy="70" r="1.8" fill="#162131" /><circle cx="63.5" cy="70" r="1.8" fill="#162131" />
      <path d="M52 76 Q60 82 68 76" fill="none" stroke="#162131" strokeWidth="3" strokeLinecap="round" />
      <circle cx="96" cy="96" r="13" fill="#fff" />
      <path d="M90 96.5 l4 4 l8 -9" fill="none" stroke="#e44919" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
export const saudacao = () => { const h = new Date().getHours(); return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite"; };
const DICAS: Record<string, string> = {
  "/hoje": "Clique numa reunião para abrir o guia: o que ficou da última e o que cobrar.",
  "/agenda": "Camadas → Mês mostra os contratos como barras; o dia mostra quem está livre em cada hora.",
  "/clientes": "O “Onde paramos” é o seu fio da meada: mantenha ele atualizado.",
  "/contratos": "Contrato com assinatura: peça pelo WhatsApp e o cliente assina pelo link.",
  "/treinos": "Monte o treino uma vez, com fotos e vídeo, e aplique a quantos clientes quiser.",
  "/mensagens": "SIM confirma a reunião, REMARCAR manda o link, ACEITO assina o contrato.",
  "/copiloto": "Fale o que o cliente responde; eu marco os temas e digo o que falar agora.",
  "/dinamica": "Escalação leva o problema do cliente ao especialista; treinamento é do especialista para os consultores.",
};
interface Pend { reuniao_perdendo?: { id: string; sala: string | null; titulo: string; empresa: string | null; cliente_nome: string; consultor: string; leitura_ao_vivo: { nota: number; riscos?: string[]; sugestao?: string } | null }[]; sem_transcricao: { id: string; inicio: string; empresa: string | null; cliente_nome: string }[]; sem_contato: { cliente_id: string; empresa: string | null; cliente_nome: string; ultima: string | null }[]; licao_atrasada: { id: string; titulo: string; cliente_id: string; empresa: string | null; cliente_nome: string }[]; diagnostico_velho: { cliente_id: string; empresa: string | null; cliente_nome: string }[] }
interface Tarefa { ico: string; txt: string; cta: string; go: string }
const LEMBRADOS = "chico-lembrados";

export function Chico() {
  const nomeAssistente = useNomeAssistente();
  const me = useMe();
  const nav = useNavigate();
  const loc = useLocation();
  const today = todayISO();
  const podeVer = !!me.data && me.data.papel !== "marketing";
  const agenda = useQuery({ queryKey: ["hoje", today], enabled: podeVer, refetchInterval: 60_000, queryFn: () => api.get<Agenda>(`/api/agenda?de=${today}&dias=2`) });
  const pend = useQuery({ queryKey: ["hoje", "pendencias"], enabled: podeVer, refetchInterval: 60_000, queryFn: () => api.get<Pend>("/api/hoje/pendencias") });
  const [aberto, setAberto] = useState(false);
  const [balao, setBalao] = useState<string | null>(null);
  const [lembrete, setLembrete] = useState<Evento | null>(null);
  const [perm, setPerm] = useState<NotificationPermission | "none">(typeof Notification === "undefined" ? "none" : Notification.permission);
  const falouRef = useRef(false);
  const minhas = useMemo(() => (agenda.data?.eventos ?? []).filter((e) => e.status === "marcado" && e.cliente_id && (!me.data?.especialistaId || e.especialista_id === me.data.especialistaId || (e.participantes ?? []).includes(me.data.especialistaId))), [agenda.data, me.data]);
  const tarefas = useMemo<Tarefa[]>(() => {
    const t: Tarefa[] = [], agora = Date.now(), nome = (x: { empresa: string | null; cliente_nome: string }) => x.empresa || x.cliente_nome;
    for (const e of minhas.filter((e) => diaDe(e.inicio) === today && new Date(e.fim).getTime() > agora - 10 * 60_000).sort((a, b) => a.inicio.localeCompare(b.inicio))) t.push({ ico: "📅", txt: `Hoje às ${hora(e.inicio)} tem reunião com ${e.cliente_empresa || e.cliente_nome}.`, cta: "Ver guia", go: `/copiloto/${e.id}` });
    const p = pend.data;
    for (const x of p?.reuniao_perdendo ?? []) t.push({ ico: "🚨", txt: `A reunião com ${nome(x)} está esfriando (termômetro ${x.leitura_ao_vivo?.nota ?? "?"}/100)${x.leitura_ao_vivo?.sugestao ? `: ${x.leitura_ao_vivo.sugestao}` : "."}`, cta: "Entrar na sala", go: x.sala ? `/sala/${x.sala}` : "/hoje" });
    for (const x of p?.sem_transcricao ?? []) t.push({ ico: "📝", txt: `Falta a transcrição da reunião com ${nome(x)} (${new Date(x.inicio).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}).`, cta: "Registrar", go: `/copiloto/${x.id}` });
    for (const x of (p?.licao_atrasada ?? []).slice(0, 5)) t.push({ ico: "⚠️", txt: `${nome(x)} não entregou: ${x.titulo}.`, cta: "Ver", go: `/clientes/${x.cliente_id}` });
    for (const x of (p?.sem_contato ?? []).slice(0, 5)) t.push({ ico: "🗓️", txt: x.ultima ? `Faz ${Math.floor((agora - new Date(x.ultima).getTime()) / 864e5)} dias que você não fala com ${nome(x)}.` : `${nome(x)} ainda não tem nenhuma reunião marcada.`, cta: "Agendar", go: `/clientes/${x.cliente_id}` });
    for (const x of (p?.diagnostico_velho ?? []).slice(0, 3)) t.push({ ico: "📈", txt: `${nome(x)} está há mais de 30 dias sem diagnóstico da conta.`, cta: "Ver", go: `/clientes/${x.cliente_id}` });
    if (perm === "default") t.push({ ico: "🔔", txt: "Ative os lembretes para eu te avisar 5 minutos antes das reuniões.", cta: "Ativar", go: "#notificar" });
    return t;
  }, [minhas, pend.data, perm, today]);
  // balão de abertura (uma vez por sessão)
  useEffect(() => { if (!podeVer || falouRef.current || (!agenda.data && !pend.data)) return; falouRef.current = true; const f = tarefas[0]; setBalao(f ? `${saudacao()}! ${f.txt} Clique em mim para ver tudo.` : `${saudacao()}! Tudo em dia por aqui. 🍌`); const id = setTimeout(() => setBalao(null), 9000); return () => clearTimeout(id); }, [podeVer, agenda.data, pend.data, tarefas]);
  // lembrete 5 min antes
  useEffect(() => {
    if (!podeVer) return;
    const check = () => {
      let vistos: string[] = []; try { vistos = JSON.parse(localStorage.getItem(LEMBRADOS) ?? "[]"); } catch { /* vazio */ }
      const agora = Date.now();
      const e = minhas.find((x) => { const t = new Date(x.inicio).getTime() - agora; return t > 0 && t <= 5 * 60_000 && !vistos.includes(`${x.id}@${x.inicio}`); });
      if (!e) return;
      localStorage.setItem(LEMBRADOS, JSON.stringify([...vistos.slice(-50), `${e.id}@${e.inicio}`]));
      setLembrete(e);
      if (typeof Notification !== "undefined" && Notification.permission === "granted") { try { const n = new Notification(`Reunião com ${e.cliente_empresa || e.cliente_nome}`, { body: `Começa às ${hora(e.inicio)}. Abra o guia para lembrar o que cobrar.`, tag: e.id }); n.onclick = () => { window.focus(); nav(`/copiloto/${e.id}`); n.close(); }; } catch { /* sem notificação */ } }
    };
    check(); const id = setInterval(check, 30_000); return () => clearInterval(id);
  }, [minhas, podeVer, nav]);
  if (!podeVer) return null;
  const ir = (go: string) => {
    setAberto(false);
    if (go === "#notificar") { if (typeof Notification === "undefined") return; Notification.requestPermission().then((p) => { setPerm(p); if (p === "granted") new Notification("Lembretes ativados ✓", { body: "Aviso 5 minutos antes de cada reunião." }); }); return; }
    nav(go);
  };
  const dica = Object.entries(DICAS).find(([k]) => loc.pathname.startsWith(k))?.[1];
  return (
    <div className="pointer-events-none fixed bottom-20 right-4 z-40 flex flex-col items-end gap-2 md:bottom-5 md:right-6">
      {lembrete && (
        <div className="pointer-events-auto w-[340px] max-w-[calc(100vw-32px)] rounded-2xl border-l-4 border-amber-900 bg-[#151b2b] p-4 text-white shadow-2xl">
          <p className="text-xs text-[#aab3cc]">🔔 Lembrete de reunião</p>
          <p className="mt-0.5 text-base font-bold">{lembrete.cliente_empresa || lembrete.cliente_nome}</p>
          <p className="text-sm">Sua reunião começa às {hora(lembrete.inicio)}.</p>
          <div className="mt-3 flex gap-2"><button type="button" className="rounded-lg bg-amber-400 px-3 py-1.5 text-sm font-bold text-[#151b2b]" onClick={() => { setLembrete(null); nav(`/copiloto/${lembrete.id}`); }}>Ver guia</button><button type="button" className="rounded-lg bg-[#2a3550] px-3 py-1.5 text-sm text-[#d8dcea]" onClick={() => setLembrete(null)}>Dispensar</button></div>
        </div>
      )}
      {aberto && (
        <div className="pointer-events-auto max-h-[min(560px,calc(100vh-140px))] w-[360px] max-w-[calc(100vw-32px)] overflow-auto rounded-[20px] bg-surface shadow-2xl">
          <div className="flex items-center gap-3 rounded-t-[20px] bg-gradient-to-br from-[#fff3dc] to-[#ffe2b0] px-4 py-4 text-[#151b2b]"><ChicoSVG size={52} /><div><h3 className="text-lg font-bold leading-tight">{saudacao()}! {nomeAssistente} por aqui.</h3><p className="text-[13px] font-semibold text-[#7a5a32]">{tarefas.length ? `Separei ${tarefas.length} coisa(s) pra você:` : "Tudo em dia por aqui!"}</p></div></div>
          {me.data?.isAdmin && <RenomearAssistente nome={nomeAssistente} />}
          {tarefas.length ? <ul className="p-2">{tarefas.map((x, i) => <li key={i}><button type="button" onClick={() => ir(x.go)} className="flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2.5 text-left text-sm font-semibold hover:bg-[#f7f4ec]"><span className="text-lg leading-tight">{x.ico}</span><span className="flex-1">{x.txt}</span><span className="whitespace-nowrap pt-0.5 text-xs font-extrabold text-brand-700">{x.cta} →</span></button></li>)}</ul> : <p className="px-4 pt-3 font-semibold text-ink-muted">Nenhuma pendência. Bora vender mais! 🍌</p>}
          {dica && <p className="mx-4 mb-4 mt-2 rounded-xl bg-[#f2f6ff] px-3 py-2.5 text-[13px] font-semibold text-[#34406a]">💡 {dica}</p>}
        </div>
      )}
      {balao && !aberto && <button type="button" onClick={() => { setBalao(null); setAberto(true); }} className="pointer-events-auto max-w-[300px] rounded-[18px_18px_4px_18px] bg-surface px-4 py-3 text-left text-[14.5px] font-semibold leading-snug shadow-xl"><b className="block text-[15px] text-[#9a5a22]">{nomeAssistente}</b>{balao}</button>}
      <button type="button" onClick={() => { setBalao(null); setAberto(!aberto); }} aria-label={`${nomeAssistente}, seu assistente`} className="chico-btn pointer-events-auto relative grid h-[72px] w-[72px] place-items-center rounded-full shadow-[0_8px_24px_rgba(120,70,20,.28)] hover:scale-105" style={{ background: "radial-gradient(circle at 50% 40%,#fff7e6,#ffe2b0)" }}>
        <ChicoSVG size={58} />
        {tarefas.length > 0 && <span className="absolute -right-0.5 top-0 min-w-6 rounded-full bg-[#e0412f] px-1.5 text-center text-[13px] font-extrabold leading-6 text-white ring-[3px] ring-canvas">{tarefas.length}</span>}
      </button>
    </div>
  );
}

/** o admin dá o nome que quiser ao assistente (vale para toda a consultoria) */
function RenomearAssistente({ nome }: { nome: string }) {
  const qc = useQueryClient();
  const [editando, setEditando] = useState(false);
  const [novo, setNovo] = useState(nome);
  const salvar = useMutation({ mutationFn: () => api.put<{ nome: string }>("/api/consultoria/assistente", { nome: novo.trim() }),
    onSuccess: (r) => { void qc.invalidateQueries({ queryKey: ["consultoria"] }); setEditando(false); toast.success(`Agora eu me chamo ${r.nome}.`); },
    onError: (e) => toast.error((e as Error).message) });
  if (!editando) return <button type="button" onClick={() => { setNovo(nome); setEditando(true); }} className="w-full border-b border-line px-4 py-2 text-left text-xs font-semibold text-[#9a5a22] hover:underline">Mudar o nome do assistente</button>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (novo.trim().length >= 2) salvar.mutate(); }} className="flex items-center gap-2 border-b border-line px-4 py-2">
      <input autoFocus onFocus={(e) => e.currentTarget.select()} value={novo} maxLength={24} onChange={(e) => setNovo(e.target.value)} aria-label="Nome do assistente" className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-sm" />
      <button type="submit" disabled={novo.trim().length < 2 || salvar.isPending} className="h-8 rounded-lg bg-amber-400 px-3 text-xs font-bold text-[#151b2b] disabled:opacity-50">Salvar</button>
      <button type="button" onClick={() => setEditando(false)} className="text-xs text-ink-muted">cancelar</button>
    </form>
  );
}
