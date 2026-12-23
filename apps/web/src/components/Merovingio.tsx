/**
 * Merovíngio, o assistente do painel (no lugar do Chico): "Causalidade. Não há como escapar dela."
 * Botão flutuante com balão de abertura e um painel em três abas:
 *   Agora     — o que o Chico fazia: reunião de hoje → guia, termômetro esfriando, falta transcrição, lição atrasada, cliente sem
 *               contato, diagnóstico velho, dica por tela; lembrete 5 min antes de cada reunião (cartão + notificação do navegador).
 *   Carteira  — a leitura de cada contrato pelo motor @place2u/domain › merovingio: arquétipo, tese com os números, até 3 jogadas
 *               pela escada, o Oráculo (uso da cota em faixa e o próximo horário livre do consultor) e, aberto, a cadeia causal
 *               (fato · hipótese · projeção), a crítica e o que derrubaria a leitura.
 *   Padrões   — diretor/head: o mesmo sinal em ≥ 35 % da carteira = problema de processo, não de cliente.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { merovingio, saude } from "@place2u/domain";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { diaDe, hora, type Agenda, type Evento } from "@/lib/agenda";
import { todayISO } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useNomeAssistente } from "@/lib/consultoria";

/** O Merovíngio: monograma "M" em serifa dourada sobre veludo vinho, com a taça (o gosto pela causa e efeito). */
export function MerovingioSVG({ size = 64, className }: { size?: number; className?: string }) {
  return (
    <svg className={cn("merovingio", className)} width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
      <defs>
        <radialGradient id="mv-veludo" cx="38%" cy="30%" r="80%"><stop offset="0" stopColor="#5b1426" /><stop offset=".65" stopColor="#2a0a14" /><stop offset="1" stopColor="#12060b" /></radialGradient>
        <linearGradient id="mv-ouro" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fbe7a8" /><stop offset=".5" stopColor="#d9a441" /><stop offset="1" stopColor="#9c6a1c" /></linearGradient>
      </defs>
      <circle cx="60" cy="60" r="56" fill="url(#mv-veludo)" stroke="url(#mv-ouro)" strokeWidth="3" />
      <circle cx="60" cy="60" r="47" fill="none" stroke="#d9a441" strokeOpacity=".35" strokeWidth="1" strokeDasharray="2 4" className="merovingio-orbita" />
      <path d="M33 82 V40 h7 l20 27 l20 -27 h7 v42 h-8 V54 l-19 25 l-19 -25 v28 z" fill="url(#mv-ouro)" />
      <g className="merovingio-taca">
        <path d="M84 70 h12 l-1.5 7 a4.5 4.5 0 0 1 -9 0 z" fill="#7a0f24" stroke="url(#mv-ouro)" strokeWidth="1.2" />
        <path d="M90 81.5 v6 M86 88 h8" stroke="url(#mv-ouro)" strokeWidth="1.6" strokeLinecap="round" />
      </g>
    </svg>
  );
}
export const saudacao = () => { const h = new Date().getHours(); return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite"; };

const DICAS: Record<string, string> = {
  "/hoje": "Clique numa reunião para abrir o guia: o que ficou da última e o que cobrar.",
  "/agenda": "Exibir → Mês mostra os contratos como barras; o dia mostra quem está livre em cada hora.",
  "/clientes": "O “Onde paramos” é o fio da meada: eu leio ele junto com as lições e os diagnósticos.",
  "/contratos": "Contrato com assinatura: peça pelo WhatsApp e o cliente assina pelo link.",
  "/treinos": "Monte o treino uma vez, com fotos e vídeo, e aplique a quantos clientes quiser.",
  "/mensagens": "SIM confirma a reunião, REMARCAR manda o link, ACEITO assina o contrato.",
  "/copiloto": "Fale o que o cliente responde; eu marco os temas e digo o que falar agora.",
  "/dinamica": "Escalação leva o problema do cliente ao especialista; treinamento é do especialista para os consultores.",
};
interface Pend { reuniao_perdendo?: { id: string; sala: string | null; titulo: string; empresa: string | null; cliente_nome: string; consultor: string; leitura_ao_vivo: { nota: number; riscos?: string[]; sugestao?: string } | null }[]; sem_transcricao: { id: string; cliente_id: string; inicio: string; empresa: string | null; cliente_nome: string }[]; sem_contato: { contrato_id: string; cliente_id: string; empresa: string | null; cliente_nome: string; ultima: string | null }[]; licao_atrasada: { id: string; titulo: string; cliente_id: string; empresa: string | null; cliente_nome: string }[]; diagnostico_velho: { cliente_id: string; empresa: string | null; cliente_nome: string }[] }
interface Tarefa { ico: string; txt: string; cta: string; go: string }
export type LeituraContrato = merovingio.Leitura & { saude: saude.Saude; contrato_id: string; cliente_id: string; especialista_id: string; duracao_min: number; cliente: string; consultor: string; tipo: string; fim: string };
export interface RespostaMerovingio { hoje: string; leituras: LeituraContrato[]; padroes: merovingio.Padroes }
const LEMBRADOS = "merovingio-lembrados";
/** ordem de atenção na carteira: o arquétipo mais urgente primeiro; renovação no relógio sobe */
const URGENCIA: Record<merovingio.ArquetipoK, number> = { reconectar: 0, cobrar_cliente: 1, destravar: 2, recuperar: 3, estruturar: 4, acelerar: 5, consolidar: 6 };
const ordenar = (ls: LeituraContrato[]) => [...ls].sort((a, b) => (a.renovacao_no_relogio ? -1 : 0) - (b.renovacao_no_relogio ? -1 : 0) || URGENCIA[a.arquetipo.k] - URGENCIA[b.arquetipo.k] || a.cliente.localeCompare(b.cliente));
const pedeJogada = (l: LeituraContrato) => l.caminho.jogadas.length > 0 && l.arquetipo.k !== "consolidar";

export function useMerovingio(enabled = true) {
  return useQuery({ queryKey: ["merovingio"], enabled, staleTime: 60_000, refetchInterval: 5 * 60_000, queryFn: () => api.get<RespostaMerovingio>("/api/merovingio") });
}

export function Merovingio() {
  const nomeAssistente = useNomeAssistente();
  const me = useMe();
  const nav = useNavigate();
  const loc = useLocation();
  const today = todayISO();
  const podeVer = !!me.data && me.data.papel !== "marketing" && me.data.papel !== "cliente";
  const lideranca = !!me.data && (me.data.isAdmin || me.data.papel === "head");
  const agenda = useQuery({ queryKey: ["hoje", today], enabled: podeVer, refetchInterval: 60_000, queryFn: () => api.get<Agenda>(`/api/agenda?de=${today}&dias=2`) });
  const pend = useQuery({ queryKey: ["hoje", "pendencias"], enabled: podeVer, refetchInterval: 60_000, queryFn: () => api.get<Pend>("/api/hoje/pendencias") });
  const mv = useMerovingio(podeVer);
  const [aberto, setAberto] = useState(false);
  const [aba, setAba] = useState<"agora" | "carteira" | "padroes">("agora");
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
    for (const x of p?.sem_transcricao ?? []) t.push({ ico: "📝", txt: `Falta o plano da reunião com ${nome(x)} (${new Date(x.inicio).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}).`, cta: "Montar plano", go: `/clientes/${x.cliente_id}?aba=plano` });
    for (const x of (p?.licao_atrasada ?? []).slice(0, 5)) t.push({ ico: "⚠️", txt: `${nome(x)} não entregou: ${x.titulo}.`, cta: "Ver", go: `/clientes/${x.cliente_id}` });
    for (const x of (p?.sem_contato ?? []).slice(0, 5)) t.push({ ico: "🗓️", txt: x.ultima ? `Faz ${Math.floor((agora - new Date(x.ultima).getTime()) / 864e5)} dias que você não fala com ${nome(x)}.` : `${nome(x)} ainda não tem nenhuma reunião marcada.`, cta: "Agendar", go: `/clientes/${x.cliente_id}` });
    for (const x of (p?.diagnostico_velho ?? []).slice(0, 3)) t.push({ ico: "📈", txt: `${nome(x)} está há mais de 30 dias sem diagnóstico da conta.`, cta: "Ver", go: `/clientes/${x.cliente_id}` });
    if (perm === "default") t.push({ ico: "🔔", txt: "Ative os lembretes para eu te avisar 5 minutos antes das reuniões.", cta: "Ativar", go: "#notificar" });
    return t;
  }, [minhas, pend.data, perm, today]);
  const carteira = useMemo(() => ordenar(mv.data?.leituras ?? []), [mv.data]);
  const comJogada = carteira.filter(pedeJogada);
  const contador = tarefas.length + comJogada.length;

  // o balão sai sozinho
  useEffect(() => { if (!balao) return; const id = setTimeout(() => setBalao(null), 8_000); return () => clearTimeout(id); }, [balao]);
  // balão de abertura (uma vez por sessão do navegador): a pendência do dia; senão a jogada nº 1 da carteira
  useEffect(() => {
    if (!podeVer || falouRef.current || (!agenda.data && !pend.data && !mv.data)) return;
    falouRef.current = true;
    try { if (sessionStorage.getItem("p2u-balao")) return; sessionStorage.setItem("p2u-balao", "1"); } catch { /* sem storage: fala a cada abertura */ }
    const f = tarefas[0], j = comJogada[0];
    setBalao(f ? `${saudacao()}! ${f.txt} Clique em mim para ver tudo.`
      : j ? `${saudacao()}! ${comJogada.length} cliente(s) pedem jogada. Primeiro: ${j.cliente} — ${j.caminho.jogadas[0].titulo.toLowerCase()}.`
        : `${saudacao()}! A carteira está em dia. Causalidade: mantenha o ritual e o resultado segue.`);
  }, [podeVer, agenda.data, pend.data, mv.data, tarefas, comJogada]);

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
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        try { const n = new Notification(`Reunião com ${e.cliente_empresa || e.cliente_nome}`, { body: `Começa às ${hora(e.inicio)}. Abra o guia para lembrar o que cobrar.`, tag: e.id }); n.onclick = () => { window.focus(); nav(`/copiloto/${e.id}`); }; } catch { /* navegador sem suporte */ }
      }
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
  const abas = [["agora", `Agora${tarefas.length ? ` · ${tarefas.length}` : ""}`], ["carteira", `Carteira${comJogada.length ? ` · ${comJogada.length}` : ""}`], ...(lideranca ? [["padroes", "Padrões"]] : [])] as [typeof aba, string][];
  return (
    <div className={cn("pointer-events-none fixed right-4 z-40 flex flex-col items-end gap-2 md:right-6", loc.pathname === "/mensagens" ? "bottom-40 md:bottom-20" : "bottom-20 md:bottom-5")}>
      {lembrete && (
        <div className="pointer-events-auto w-[340px] max-w-[calc(100vw-32px)] rounded-2xl border-l-4 border-[#d9a441] bg-[#1a0d13] p-4 text-white shadow-2xl">
          <p className="text-xs text-[#d8c39a]">🔔 Lembrete de reunião</p>
          <p className="mt-0.5 text-base font-bold">{lembrete.cliente_empresa || lembrete.cliente_nome}</p>
          <p className="text-sm">Sua reunião começa às {hora(lembrete.inicio)}.</p>
          <div className="mt-3 flex gap-2"><button type="button" className="rounded-lg bg-[#d9a441] px-3 py-1.5 text-sm font-bold text-[#1a0d13]" onClick={() => { setLembrete(null); nav(`/copiloto/${lembrete.id}`); }}>Ver guia</button><button type="button" className="rounded-lg bg-[#3a1a26] px-3 py-1.5 text-sm text-[#eadfcb]" onClick={() => setLembrete(null)}>Fechar</button></div>
        </div>
      )}
      {aberto && (
        <div className="pointer-events-auto flex max-h-[min(640px,calc(100vh-140px))] w-[420px] max-w-[calc(100vw-32px)] flex-col overflow-hidden rounded-[20px] bg-surface shadow-2xl">
          <div className="flex items-center gap-3 bg-gradient-to-br from-[#2a0a14] via-[#3d0f1d] to-[#12060b] px-4 py-4 text-[#f6ead2]">
            <MerovingioSVG size={52} />
            <div className="min-w-0">
              <h3 className="text-lg font-bold leading-tight">{saudacao()}! {nomeAssistente} por aqui.</h3>
              <p className="text-[12.5px] italic text-[#d9b97a]">Causalidade. Não há como escapar dela.</p>
            </div>
          </div>
          <div className="flex gap-1 border-b border-line bg-canvas px-2 pt-2 text-[13px] font-semibold" role="tablist">
            {abas.map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={aba === k} onClick={() => setAba(k)} className={cn("rounded-t-lg px-3 py-2", aba === k ? "bg-surface text-ink" : "text-ink-muted hover:text-ink")}>{t}</button>)}
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            {aba === "agora" && <>
              {me.data?.isAdmin && <RenomearAssistente nome={nomeAssistente} />}
              {tarefas.length ? <ul className="p-2">{tarefas.map((x, i) => <li key={i}><button type="button" onClick={() => ir(x.go)} className="flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2.5 text-left text-sm font-semibold hover:bg-canvas"><span className="text-lg leading-tight">{x.ico}</span><span className="flex-1">{x.txt}</span><span className="shrink-0 rounded-lg bg-[#3d0f1d] px-2 py-1 text-xs font-bold text-[#f6ead2]">{x.cta}</span></button></li>)}</ul>
                : <p className="p-5 text-sm text-ink-muted">Nada urgente agora. {comJogada.length ? <button type="button" className="font-semibold underline" onClick={() => setAba("carteira")}>{comJogada.length} cliente(s) pedem jogada na carteira.</button> : "A carteira também está em dia."}</p>}
              {dica && <p className="mx-4 mb-4 mt-2 rounded-xl bg-canvas px-3 py-2.5 text-[13px] font-semibold text-ink-muted">💡 {dica}</p>}
            </>}
            {aba === "carteira" && (mv.isLoading ? <p className="p-5 text-sm text-ink-muted">Lendo a carteira…</p>
              : mv.error ? <p className="p-5 text-sm text-coral-700">{(mv.error as Error).message}</p>
                : !carteira.length ? <p className="p-5 text-sm text-ink-muted">Nenhum contrato ativo{me.data?.papel === "especialista" ? " na sua carteira" : ""} ainda. Quando houver, eu leio cada um: perfil, o que derrubaria a leitura e as 3 jogadas que mais movem o ponteiro.</p>
                  : <ul className="space-y-2 p-2">{carteira.map((l) => <li key={l.contrato_id}><CartaoLeitura l={l} compacto onIr={ir} /></li>)}</ul>)}
            {aba === "padroes" && lideranca && <PainelPadroes p={mv.data?.padroes} />}
          </div>
        </div>
      )}
      {balao && !aberto && <button type="button" onClick={() => { setBalao(null); setAberto(true); }} className="pointer-events-auto max-w-[310px] rounded-[18px_18px_4px_18px] bg-surface px-4 py-3 text-left text-[14.5px] font-semibold leading-snug shadow-xl"><b className="block text-[15px] text-[#8a1c33]">{nomeAssistente}</b>{balao}</button>}
      <button type="button" onClick={() => { setBalao(null); setAberto(!aberto); }} aria-label={`${nomeAssistente}, seu assistente`} className="merovingio-btn pointer-events-auto relative grid h-14 w-14 place-items-center md:h-[60px] md:w-[60px] rounded-full shadow-[0_8px_26px_rgba(90,20,38,.45)] hover:scale-105">
        <MerovingioSVG size={56} />
        {contador > 0 && <span className="absolute -right-0.5 top-0 min-w-6 rounded-full bg-[#d9a441] px-1.5 text-center text-[13px] font-extrabold leading-6 text-[#1a0d13] ring-[3px] ring-canvas">{contador}</span>}
      </button>
    </div>
  );
}

const TIPO_ELO: Record<merovingio.TipoElo, { t: string; c: string }> = { fato: { t: "fato", c: "bg-emerald-950/40 text-emerald-300" }, hipotese: { t: "hipótese", c: "bg-amber-950/40 text-amber-300" }, projecao: { t: "projeção", c: "bg-sky-950/40 text-sky-300" } };

/** A leitura de um contrato: usada no painel do Merovíngio (compacta, abre ao clicar) e na ficha do cliente (aberta). */
export function CartaoLeitura({ l, compacto = false, onIr }: { l: LeituraContrato; compacto?: boolean; onIr?: (go: string) => void }) {
  const [aberto, setAberto] = useState(!compacto);
  const nav = useNavigate();
  const ir = onIr ?? nav;
  const precisaHorario = aberto && l.caminho.jogadas.some((j) => j.acao === "marcar_reuniao");
  const slots = useQuery({ queryKey: ["merovingio-slot", l.especialista_id, l.duracao_min], enabled: precisaHorario, staleTime: 120_000,
    queryFn: () => api.get<{ slots: { inicio: string; fim: string }[] }>(`/api/slots?especialista=${l.especialista_id}&tipo=reuniao_cliente&duracao=${l.duracao_min}&de=${todayISO()}`) });
  const proximo = slots.data?.slots[0];
  const o = l.oraculo;
  return (
    <div className="rounded-2xl border border-line bg-surface p-3">
      <button type="button" onClick={() => compacto && setAberto(!aberto)} className={cn("flex w-full items-start gap-2 text-left", !compacto && "cursor-default")}>
        <span className="text-xl leading-tight">{l.arquetipo.emoji}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold text-ink-muted">{l.arquetipo.rotulo}{compacto ? ` · ${l.consultor.split(" ")[0]}` : ""}</span>
          {compacto && <span className="block truncate font-bold">{l.cliente}</span>}
          <span className={cn("mt-0.5 block text-[13.5px] leading-snug", compacto && !aberto && "line-clamp-2")}>{l.arquetipo.tese}</span>
        </span>
      </button>
      {l.renovacao_no_relogio && <p className="mt-2 rounded-lg bg-coral-950 px-2.5 py-1.5 text-[12.5px] font-semibold text-coral-700">⏳ {l.renovacao_no_relogio}</p>}
      {aberto && <>
        {l.caminho.jogadas.length > 0 && <ol className="mt-3 space-y-1.5">
          {l.caminho.jogadas.map((j, i) => (
            <li key={j.estagio} className="flex items-start gap-2 rounded-xl bg-canvas px-2.5 py-2">
              <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#3d0f1d] text-[11px] font-bold text-[#f6ead2]">{i + 1}</span>
              <span className="min-w-0 flex-1 text-[13px]">
                <b className="block">{j.titulo}</b>
                <span className="text-ink-muted">{j.detalhe}</span>
                {j.acao === "marcar_reuniao" && (slots.isLoading ? <span className="block text-ink-muted">Oráculo procurando horário…</span>
                  : proximo ? <span className="block font-semibold text-[#b07a1f]">Oráculo: o próximo livre de {l.consultor.split(" ")[0]} é {new Date(proximo.inicio).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}.</span>
                    : slots.data ? <span className="block text-ink-muted">Oráculo: sem horário livre nas janelas dos próximos 14 dias — ajuste as janelas de {l.consultor.split(" ")[0]}.</span> : null)}
              </span>
              {compacto && <button type="button" onClick={() => ir(`/clientes/${l.cliente_id}`)} className="shrink-0 rounded-lg bg-[#3d0f1d] px-2 py-1 text-xs font-bold text-[#f6ead2]">Abrir</button>}
            </li>))}
        </ol>}
        {l.caminho.jogadas.length > 0 && <p className="mt-1.5 text-[12px] text-ink-muted">{l.caminho.regra_de_ouro}{l.caminho.depois.length ? ` Depois: ${l.caminho.depois.map((d) => d.rotulo.toLowerCase()).join("; ")}.` : ""}</p>}
        <div className="mt-3 rounded-xl border border-[#d9a441]/40 px-2.5 py-2 text-[13px]">
          <b className="text-[#b07a1f]">Oráculo</b>{o.previsao ? <span className="text-ink-muted"> · {o.feitas} de {o.direito} encontros usados · faixa até o fim {o.previsao.min}–{o.previsao.max}</span> : null}
          <p className="mt-0.5">{o.leitura}</p>
          <p className="mt-0.5 text-[11.5px] text-ink-muted">{o.premissa} Chance: {o.chance_motivo.charAt(0).toLowerCase() + o.chance_motivo.slice(1)}</p>
        </div>
        <details className="mt-2 text-[13px]">
          <summary className="cursor-pointer font-semibold text-ink-muted">Por que esta leitura ({l.critica.pct_fato}% em fatos)</summary>
          <ul className="mt-2 space-y-1">{l.cadeia_causal.map((x, i) => <li key={i} className="flex gap-2"><span className={cn("h-fit shrink-0 rounded px-1.5 text-[10.5px] font-bold uppercase", TIPO_ELO[x.tipo].c)}>{TIPO_ELO[x.tipo].t}</span><span>{x.elo}</span></li>)}</ul>
          {l.critica.sinais_mistos.length > 0 && <div className="mt-2"><b className="text-[12px] uppercase text-ink-muted">Pensamento crítico</b><ul className="mt-1 list-disc space-y-1 pl-4">{l.critica.sinais_mistos.map((s, i) => <li key={i}>{s}</li>)}</ul></div>}
          <p className="mt-2"><b>O que derrubaria esta leitura:</b> {l.falsificador}</p>
          <p className="mt-1 text-[12px] text-ink-muted">{l.critica.limite}</p>
        </details>
      </>}
    </div>
  );
}

function PainelPadroes({ p }: { p?: merovingio.Padroes }) {
  if (!p) return <p className="p-5 text-sm text-ink-muted">Lendo a carteira…</p>;
  return (
    <div className="space-y-3 p-4 text-[13.5px]">
      <p className="font-semibold">{p.leitura}</p>
      {p.sistemicos.map((s) => (
        <div key={s.sinal} className="rounded-xl border border-line p-3">
          <p className="font-bold">{s.rotulo} <span className="font-semibold text-ink-muted">· {s.n} de {p.contratos} ({s.pct}%)</span></p>
          <p className="mt-1">{s.leitura}</p>
        </div>))}
      {p.por_arquetipo.length > 0 && <div><b className="text-[12px] uppercase text-ink-muted">A carteira por perfil</b>
        <ul className="mt-1.5 flex flex-wrap gap-1.5">{p.por_arquetipo.map((a) => <li key={a.k} className="rounded-full border border-line px-2.5 py-1 text-[12.5px] font-semibold">{a.emoji} {a.rotulo} · {a.n}</li>)}</ul></div>}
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
  if (!editando) return <button type="button" onClick={() => { setNovo(nome); setEditando(true); }} className="w-full border-b border-line px-4 py-2 text-left text-xs font-semibold text-[#8a1c33] hover:underline">Mudar o nome do assistente</button>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (novo.trim().length >= 2) salvar.mutate(); }} className="flex items-center gap-2 border-b border-line px-4 py-2">
      <input autoFocus onFocus={(e) => e.currentTarget.select()} value={novo} maxLength={24} onChange={(e) => setNovo(e.target.value)} aria-label="Nome do assistente" className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-sm" />
      <button type="submit" disabled={novo.trim().length < 2 || salvar.isPending} className="h-8 rounded-lg bg-[#d9a441] px-3 text-xs font-bold text-[#1a0d13] disabled:opacity-50">Salvar</button>
      <button type="button" onClick={() => setEditando(false)} className="text-xs text-ink-muted">cancelar</button>
    </form>
  );
}
