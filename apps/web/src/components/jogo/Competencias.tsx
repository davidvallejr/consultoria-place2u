/** As competências do seller: o cinto (técnicas, cada uma com a sua ferramenta) e os amuletos (comportamentos de empresário). */
import { useState, type ReactNode } from "react";
import { Anchor, BadgePercent, BellRing, Calculator, CalendarCheck, Camera, Crown, Flame, Gauge, Hourglass, KeyRound, ListChecks, Lock, Megaphone, MessageCircle, PackageCheck, ShieldCheck, Sprout, Star, Target, Telescope, Truck, Zap, type LucideIcon } from "lucide-react";
import { evolucao as Ev, ferramentas as F, jogo as J } from "@place2u/domain";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import { Ferramenta } from "./Ferramenta";
import { semanaTxt } from "./tipos";

const ICONE: Record<string, LucideIcon> = { conta: KeyRound, rotina: CalendarCheck, fotos: Camera, cadastro: ListChecks, margem: Calculator, promocao: BadgePercent, estoque: PackageCheck, envio: Truck, atendimento: MessageCircle, reputacao: ShieldCheck, ads: Megaphone, estrategia: Gauge,
  constancia: Flame, compromisso: Hourglass, presenca: Anchor, franqueza: BellRing, aprendizado: Telescope, iniciativa: Zap, decisao: KeyRound, foco: Target, resiliencia: Sprout, delegacao: Crown };
const COR = ["bg-white/[.07] text-white/45", "bg-[#a9b8c7] text-[#141d29]", "bg-[var(--escola,#ff6f21)] text-white", "bg-[#ffc857] text-[#3c2a05]"];
const FUNDO = ["rgb(var(--c-canvas))", "#a9b8c7", "var(--escola,#ff6f21)", "#ffc857"], TRACO = ["rgb(var(--c-ink-soft))", "#141d29", "#fff", "#3c2a05"];

/** `equipe`: quem vê é da Place2u, e a ação é reconhecer em vez de escolher o que desenvolver */
interface Props { habilidades: Ev.Habilidade[]; treinando: string | null; caixa: string; onTreinar?: (id: string | null) => void; treinandoAgora?: boolean; acao?: (h: Ev.Habilidade) => ReactNode; tirar?: (r: Ev.Reconhecimento) => ReactNode; equipe?: boolean }

export function Cinto(p: Props) {
  const hs = p.habilidades.filter((h) => h.tipo === "tecnica"), [id, setId] = useState(() => (hs.find((h) => h.id === p.treinando) ?? hs.find((h) => h.nivel > 0 && h.nivel < 3) ?? hs[0]!).id), h = hs.find((x) => x.id === id)!;
  return (
    <div data-cinto>
      <div className="relative rounded-2xl bg-[#141d29] p-2 sm:p-3" role="group" aria-label="Cinto de ferramentas">
        <div className="grid grid-cols-6 gap-1.5 sm:gap-2 lg:grid-cols-12">
          {hs.map((x) => { const I = ICONE[x.id] ?? Star; return (
            <button key={x.id} type="button" aria-pressed={id === x.id} onClick={() => setId(x.id)} aria-label={`${x.nome}: ${x.nivel_nome}`} title={x.nome}
              className={cn("relative grid h-14 place-items-center rounded-xl rounded-t-md transition hover:brightness-110 sm:h-16", COR[x.nivel], id === x.id && "ring-2 ring-white ring-offset-2 ring-offset-[#141d29]")}>
              <span aria-hidden className="absolute inset-x-0 top-0 h-3 rounded-t-md border-b border-black/25 bg-black/10" /><I className="mt-2 h-5 w-5 sm:h-6 sm:w-6" aria-hidden />
              {x.nivel === 0 && <Lock className="absolute bottom-1 right-1 h-3 w-3" aria-hidden />}{x.id === p.treinando && <span aria-hidden className="absolute -top-1 right-1 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#141d29]" />}
            </button>); })}
        </div>
      </div>
      <Detalhe h={h} {...p} />
    </div>
  );
}

export function Amuletos(p: Props) {
  const hs = p.habilidades.filter((h) => h.tipo === "comportamento"), [id, setId] = useState(() => (hs.find((h) => h.id === p.treinando) ?? [...hs].sort((a, b) => b.nivel - a.nivel)[0]!).id), h = hs.find((x) => x.id === id)!;
  return (
    <div data-amuletos>
      <div className="grid grid-cols-5 gap-y-2" role="group" aria-label="Amuletos">
        {hs.map((x) => { const I = ICONE[x.id] ?? Star; return (
          <button key={x.id} type="button" aria-pressed={id === x.id} onClick={() => setId(x.id)} aria-label={`${x.nome}: ${x.nivel_nome}`} className={cn("flex min-w-0 flex-col items-center rounded-2xl px-0.5 pb-2 transition", id === x.id ? "bg-ink/[.07]" : "hover:bg-ink/[.04]")}>
            <svg viewBox="0 0 64 84" className="h-[78px] w-[60px]" aria-hidden>
              <path d="M16 0Q22 18 32 22 42 18 48 0" fill="none" stroke="rgb(var(--c-ink-soft))" strokeWidth="2" /><circle cx="32" cy="23" r="4" fill="none" stroke="rgb(var(--c-ink-soft))" strokeWidth="2" />
              <path d="M32 28 54 40V62L32 82 10 62V40Z" fill={FUNDO[x.nivel]} stroke={x.nivel ? "#141d29" : "rgb(var(--c-ink-soft))"} strokeWidth="2" strokeLinejoin="round" strokeDasharray={x.nivel ? undefined : "4 4"} />{x.nivel === 3 && <path d="M32 33 49 42.500V60L32 75.500 15 60V42.500Z" fill="none" stroke="#c98a1c" strokeWidth="1.500" />}
              <foreignObject x="21" y="43" width="22" height="22"><I style={{ width: 22, height: 22 }} color={TRACO[x.nivel]} strokeWidth={2} /></foreignObject>{x.id === p.treinando && <circle cx="54" cy="36" r="5" fill="#34d399" stroke="rgb(var(--c-surface))" strokeWidth="2" />}
            </svg>
            <span className={cn("mt-1 w-full truncate text-center text-[11px] font-medium sm:text-sm", !x.nivel && "text-ink-muted")}>{x.nome}</span>
          </button>); })}
      </div>
      <Detalhe h={h} {...p} />
    </div>
  );
}

function Detalhe({ h, treinando, onTreinar, treinandoAgora, acao, tirar, caixa, equipe }: Props & { h: Ev.Habilidade }) {
  const f = h.tipo === "tecnica" ? F.ferramentaDe(h.id) : null, [aberta, setAberta] = useState<string | null>(null), eh = treinando === h.id;
  return (
    <div className="mt-4 rounded-2xl bg-surface p-5 ring-1 ring-line" aria-live="polite" data-habilidade={h.id}>
      <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-72">
          <h4 className="text-lg font-semibold leading-snug">{h.nome}</h4>
          <p className="mt-0.5 flex items-center gap-2 text-sm"><span className="flex gap-1" aria-hidden>{[1, 2, 3].map((n) => <span key={n} className={cn("h-1.5 w-6 rounded-full", h.nivel >= n ? "bg-[var(--escola,#ff6f21)]" : "bg-ink/15")} />)}</span>{h.nivel_nome}{h.amuleto && <span className="text-ink-muted">Amuleto: {h.amuleto.toLowerCase()}</span>}</p>
          <p className="mt-3 text-ink-muted">{h.porque}</p>
          {h.proximo && <p className="mt-2 text-sm font-medium">{h.proximo}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {f && (h.nivel > 0 || equipe) && <Button variant={equipe ? "secondary" : "primary"} onClick={() => setAberta(h.id)}>{f.nome}</Button>}
          {onTreinar && (eh || h.nivel < 3) && <Button variant="secondary" loading={treinandoAgora} onClick={() => onTreinar(eh ? null : h.id)}>{eh ? "Parar de priorizar" : "Quero desenvolver"}</Button>}{acao?.(h)}
        </div>
      </div>
      {f && h.nivel === 0 && !equipe && <p className="mt-3 flex items-center gap-2 text-sm text-ink-muted"><Lock className="h-4 w-4 shrink-0" aria-hidden />{f.nome} abre quando você começar esta competência. {f.para}</p>}
      {eh && <p className="mt-3 text-sm text-ink-muted">{equipe ? "É o que o cliente escolheu desenvolver agora." : "É a sua prioridade. O seu consultor já sabe."}</p>}
      {h.reconhecimentos.length > 0 && <ul className="mt-4 space-y-2 border-t border-line pt-3 text-sm">{h.reconhecimentos.slice(0, 4).map((r) => <li key={r.id} className="flex items-start gap-2"><Star className="mt-0.5 h-4 w-4 shrink-0 fill-[#ffc857] text-[#d99a1e]" aria-hidden /><span className="min-w-0 flex-1 break-words">{r.motivo}<span className="block text-ink-muted">{r.por}, {semanaTxt(r.em)}</span></span>{tirar?.(r)}</li>)}</ul>}
      {f && aberta === h.id && <Ferramenta f={f} caixa={caixa} onClose={() => setAberta(null)} />}
    </div>
  );
}

/** os cinco estágios e o que falta para o próximo */
export function Estagio({ jogo, quem }: { jogo: Pick<J.Jogo, "estagio" | "titulo" | "falta_estagio"> & { avatar?: string | null }; quem: "cliente" | "equipe" }) {
  const proximo = jogo.estagio < Ev.ESTAGIOS.length ? J.tituloDe(jogo.estagio + 1, jogo.avatar) : null;
  return (
    <div data-estagio={jogo.estagio}>
      <p className="text-sm text-ink-muted">{quem === "cliente" ? "Você é" : "Estágio"}</p><h3 className="text-2xl font-semibold leading-tight">{jogo.titulo}</h3><p className="mt-1 text-ink-muted">{Ev.ESTAGIOS[jogo.estagio - 1]!.texto}</p>
      <ol className="mt-4 flex gap-1.5">{Ev.ESTAGIOS.map((e, i) => <li key={e.nome} title={J.tituloDe(i + 1, jogo.avatar)} className={cn("h-2 flex-1 rounded-full", i < jogo.estagio ? "bg-[var(--escola,#ff6f21)]" : "bg-ink/15")}><span className="sr-only">{J.tituloDe(i + 1, jogo.avatar)}{i < jogo.estagio ? ", alcançado" : ""}</span></li>)}</ol>
      {proximo && jogo.falta_estagio.length > 0 ? <><p className="mt-5 font-semibold">Para chegar a {proximo.toLowerCase()}</p>
        <ul className="mt-2 space-y-2.5">{jogo.falta_estagio.map((r) => <li key={r.texto} className="text-sm"><span className="flex justify-between gap-3"><span className={cn(r.ok && "text-ink-muted")}>{r.total} {r.texto}</span><span className="shrink-0 tabular-nums text-ink-muted">{r.ok ? "feito" : `${r.feito} de ${r.total}`}</span></span><span aria-hidden className="mt-1 block h-1.5 overflow-hidden rounded-full bg-ink/10"><span className={cn("block h-full rounded-full", r.ok ? "bg-emerald-500" : "bg-[var(--escola,#ff6f21)]")} style={{ width: `${(100 * r.feito) / r.total}%` }} /></span></li>)}</ul></>
        : !proximo && <p className="mt-4 text-sm">{quem === "cliente" ? "Você chegou ao último estágio. Daqui em diante, é manter a empresa andando e crescer." : "Chegou ao último estágio."}</p>}
    </div>
  );
}
