/** As peças visuais das datas importantes: ícone por situação, etiqueta e o cartão de detalhes que abre ao clicar. */
import { useState } from "react";
import { AlarmClock, ArrowUpRight, Baby, Backpack, BadgePercent, Bell, BookOpen, Briefcase, Building2, Cake, CalendarDays, CalendarHeart, Church, Clock, Drama, Egg, Flag, Flame, Flower, Flower2, Gift, Globe, GraduationCap, HandFist, Handshake, Heart, HeartHandshake, Landmark, Laptop, Lock, MapPin, Martini, Megaphone, Mic, Network, Package, PackageCheck, Palmtree, PartyPopper, Pencil, Plane, Presentation, Rocket, ScrollText, Send, Shield, ShoppingBag, ShoppingCart, SquarePlay, Stethoscope, Store, Sun, Sunrise, Tag, Target, ToyBrick, TreePine, TrendingUp, Truck, Users, Video, Watch, Zap, type LucideIcon } from "lucide-react";
import { iconeDaData } from "@place2u/domain";
import { deQuem, horaTxt, naturezaDe, periodoCurto, rotuloFalta, tipoDe, tipoTxt, type DataImportante, type Natureza } from "@/lib/datas";
import { todayISO } from "@/lib/format";
import { Avatar, Button, Dialog, Popover, PopoverContent, PopoverTrigger } from "@/components/ui";
import { DataDialog, EnviarDialog } from "@/components/datas/DatasDialogs";
import { cn } from "@/lib/cn";

const ICONES: Record<string, LucideIcon> = { AlarmClock, Baby, Backpack, BadgePercent, BookOpen, Briefcase, Building2, Cake, CalendarDays, CalendarHeart, Church, Drama, Egg, Flag, Flame, Flower, Flower2, Gift, Globe, GraduationCap, HandFist, Handshake, Heart, HeartHandshake, Landmark, Laptop, MapPin, Martini, Megaphone, Mic, Network, Package, PackageCheck, Palmtree, PartyPopper, Plane, Presentation, Rocket, ScrollText, Shield, ShoppingBag, ShoppingCart, SquarePlay, Stethoscope, Store, Sun, Sunrise, Tag, Target, ToyBrick, TreePine, TrendingUp, Truck, Video, Watch, Zap };
const COR_TRACO: Record<Natureza, string> = { presencial: "", feriado: "text-ink-muted", campanha: "text-brand-700", comemorativa: "text-ink-muted", propria: "" };
/** o traço da data: nas da empresa, pelo nome (Meli XP, Black Friday, Natal…); nas pessoais, pelo tipo */
export function IconeGrande({ d, tamanho, className }: { d: DataImportante; tamanho: number; className?: string }) {
  const n = naturezaDe(d);
  const I = d.oculta ? Lock : ICONES[d.alcance === "pessoal" ? tipoDe(d.tipo).icone : iconeDaData(d.titulo, d.tipo)] ?? CalendarDays;
  return <I aria-hidden strokeWidth={tamanho < 16 ? 2 : 1.6} className={cn("shrink-0", COR_TRACO[n], className)} style={{ width: tamanho, height: tamanho, ...(n === "propria" ? { color: d.cor } : {}) }} />;
}
/** a superfície de cada natureza: vale na faixa, nos calendários e nos selos */
export const SUPERFICIE: Record<Natureza, string> = { presencial: "placa border-transparent", feriado: "fechado border-line text-ink", campanha: "border-line bg-surface text-ink", comemorativa: "border-line bg-surface text-ink", propria: "border-line bg-surface text-ink" };
/** o ícone num quadrado com a superfície da data */
export function SeloData({ d, className, tamanho = 18 }: { d: DataImportante; className?: string; tamanho?: number }) {
  return <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg border", SUPERFICIE[naturezaDe(d)], className)}><IconeGrande d={d} tamanho={tamanho} /></span>;
}

const parar = (e: React.SyntheticEvent) => e.stopPropagation();
/** popover e janela saem da célula no DOM, mas os eventos do React sobem até a agenda: sem isto, um clique aqui abriria o "Marcar" ou arrastaria a grade */
const isolar = { onClick: parar, onPointerDown: parar, onKeyDown: parar };

/** o que é, quando, de quem, quem está ligado, editar e avisar */
function Conteudo({ d, onEditar, onEnviar }: { d: DataImportante; onEditar: () => void; onEnviar: () => void }) {
  const hoje = todayISO();
  return (
    <div className="space-y-3 text-sm">
      <div className="flex gap-3">
        <SeloData d={d} className="h-11 w-11" tamanho={22} />
        <div className="min-w-0">
          <h4 className="text-base font-semibold leading-tight">{d.titulo}</h4>
          <p className="mt-0.5 text-xs text-ink-muted">{d.oculta ? "O motivo é reservado" : tipoTxt(d.tipo)}{d.recorrente && ` · repete todo ${d.recorrente === "anual" ? "ano" : "mês"}`}</p>
        </div>
      </div>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><Clock className="h-4 w-4 text-ink-soft" /><b>{periodoCurto(d)}</b>{horaTxt(d) && <span>{horaTxt(d)}</span>}<span className="text-ink-muted">{rotuloFalta(d, hoje)}</span></p>
      {d.alcance === "pessoal" ? (
        <p className="flex items-center gap-2 text-ink-muted">{d.relacao === "eu" ? <><Lock className="h-4 w-4" />Só você e a sua liderança{d.reservada ? " (sem o motivo)" : ""}</> : <><Avatar name={d.dono!.nome} src={d.dono!.foto_url} className="h-6 w-6 text-[9px]" /><span className="text-ink">{d.dono!.nome}</span></>}</p>
      ) : <p className="flex items-center gap-2 text-ink-muted">{d.alcance === "equipe" ? <><Users className="h-4 w-4" />Da equipe: só quem está ligado e a liderança</> : <><Building2 className="h-4 w-4" />Da empresa: todos veem</>}</p>}
      {d.ocupa && <p className="text-xs text-ink-muted">Agenda fechada nesse período: ninguém marca reunião.</p>}
      {d.relacao === "eu" && d.lembretes.length > 0 && <p className="flex items-center gap-2 text-xs text-ink-muted"><Bell className="h-3.5 w-3.5" />Lembrete no sininho</p>}
      {d.descricao && <p className="max-h-40 overflow-y-auto whitespace-pre-line text-ink-muted">{d.descricao}</p>}
      {d.link && <a href={d.link} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-semibold text-canvas" data-link-evento>{naturezaDe(d) === "presencial" ? "Site e ingressos" : "Abrir o site"}<ArrowUpRight className="h-4 w-4" /></a>}
      {d.alcance !== "pessoal" && d.pessoas.length > 0 && (
        <div className="flex flex-wrap gap-1">{d.pessoas.slice(0, 12).map((p) => <span key={p.id} title={p.nome + (p.papel === "responsavel" ? " · responsável" : "")} className={cn("flex items-center gap-1 rounded-full bg-canvas py-0.5 pl-0.5 pr-2 text-[11px]", p.papel === "responsavel" && "ring-1 ring-amber-400")}><Avatar name={p.nome} src={p.foto_url} className="h-5 w-5 text-[8px]" />{p.nome.split(" ")[0]}</span>)}{d.pessoas.length > 12 && <span className="self-center text-[11px] text-ink-soft">+{d.pessoas.length - 12}</span>}</div>
      )}
      {d.pode_editar && (
        <div className="flex flex-wrap gap-2 border-t border-line pt-3">
          <Button size="sm" variant="outline" onClick={onEditar}><Pencil className="h-4 w-4" />{d.origem === "ical" ? "Pessoas" : "Editar"}</Button>
          {d.alcance === "empresa" && <Button size="sm" onClick={onEnviar}><Send className="h-4 w-4" />Enviar para todos</Button>}
        </div>
      )}
      {d.avisado_em && <p className="text-[11px] text-ink-soft">Avisado em {new Date(d.avisado_em).toLocaleDateString("pt-BR")}</p>}
    </div>
  );
}

/** nos calendários: clique na etiqueta abre o cartão ao lado */
export function DataPopover({ d, children, align = "start" }: { d: DataImportante; children: React.ReactNode; align?: "start" | "end" | "center" }) {
  const [tela, setTela] = useState<"" | "ver" | "editar" | "enviar">("");
  return (
    <>
      <Popover open={tela === "ver"} onOpenChange={(v) => setTela(v ? "ver" : "")}>
        <PopoverTrigger asChild onClick={parar}>{children}</PopoverTrigger>
        <PopoverContent className="w-80" align={align}><div {...isolar}><Conteudo d={d} onEditar={() => setTela("editar")} onEnviar={() => setTela("enviar")} /></div></PopoverContent>
      </Popover>
      {tela === "editar" && <span {...isolar}><DataDialog aberto data={d} onClose={() => setTela("")} /></span>}
      {tela === "enviar" && <span {...isolar}><EnviarDialog data={d} onClose={() => setTela("")} /></span>}
    </>
  );
}

/** nas tabelas: a linha abre a janela. null = fechada */
export function DataDetalhe({ d, onClose }: { d: DataImportante | null; onClose: () => void }) {
  const [tela, setTela] = useState<"ver" | "editar" | "enviar">("ver");
  const fechar = () => { setTela("ver"); onClose(); };
  if (!d) return null;
  if (tela === "editar") return <DataDialog aberto data={d} onClose={fechar} />;
  if (tela === "enviar") return <EnviarDialog data={d} onClose={fechar} />;
  return <Dialog open onOpenChange={(v) => !v && fechar()} size="sm" title="Data importante"><Conteudo d={d} onEditar={() => setTela("editar")} onEnviar={() => setTela("enviar")} /></Dialog>;
}

/** ícone da situação + nome, para a primeira coluna das tabelas */
export function NomeData({ d }: { d: DataImportante }) {
  return <span className="inline-flex items-center gap-3 align-middle"><SeloData d={d} className="h-8 w-8" tamanho={16} /><span>{d.titulo}</span></span>;
}

/** etiqueta pequena (células de calendário). `quem` mostra de quem é, quando não dá para saber pelo lugar */
export function ChipData({ d, quem, compacto, className, style }: { d: DataImportante; quem?: boolean; compacto?: boolean; className?: string; style?: React.CSSProperties }) {
  const nome = quem && d.alcance === "pessoal" && d.relacao !== "eu" ? `${deQuem(d)}: ` : "";
  const texto = `${nome}${d.titulo}`, n = naturezaDe(d);
  return (
    <DataPopover d={d}>
      <button type="button" title={`${texto} · ${periodoCurto(d)}${d.hora ? ` ${horaTxt(d)}` : ""}`} aria-label={texto} className={cn("flex h-[18px] w-full min-w-0 items-center gap-1.5 overflow-hidden rounded-md border px-1.5 text-left text-[10px] font-semibold leading-none hover:border-ink-soft", SUPERFICIE[n], className)}
        style={{ ...(n === "propria" ? { background: `color-mix(in srgb, ${d.cor} 9%, rgb(var(--c-surface)))`, borderColor: `color-mix(in srgb, ${d.cor} 30%, rgb(var(--c-line)))` } : {}), ...style }}>
        <IconeGrande d={d} tamanho={12} />
        {!compacto && <span className="truncate">{d.hora && <span className="mr-1 tabular-nums">{d.hora}</span>}{texto}</span>}
      </button>
    </DataPopover>
  );
}
