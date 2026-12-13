/**
 * Central de entrega (/gestao): numa tela só, o retorno de cada prestador (cota × encontros realizados, registro,
 * clientes parados), os buracos na agenda dos próximos 14 dias e os clientes que consomem demais ou precisam de estímulo.
 * Os números vêm de /api/entrega; as regras estão em packages/domain/src/entrega.ts.
 */
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CalendarClock, Copy, MessageCircle, TrendingDown, TrendingUp, Users } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useMe } from "@/lib/session";
import { Avaliacoes } from "@/components/Avaliacoes";
import { ProgressoDoTime } from "@/components/jogo/Progresso";
import { Badge, Empty, LoadError, PageHeader, Spinner, Stat, Tabs } from "@/components/ui";

type Sinal = "verde" | "amarelo" | "vermelho" | "cinza";
type Situacao = "consome_demais" | "estimular" | "em_dia" | "novo";
interface Intervalo { inicio: string; fim: string }
interface Prestador {
  id: string; nome: string; cor: string | null; cargo: string | null;
  carteira: number; cota: number; realizadas: number; faltas: number; canceladas: number; horas_encontros: number; horas_total: number;
  registradas: number; parados: number; consome_demais: number; tem_janela: boolean;
  agenda: { horas_janela: number; horas_ocupadas: number; horas_livres: number; buracos: Intervalo[]; ocupacao: number | null };
  sinal: Sinal; motivos: string[]; entrega: number | null; registro: number | null;
}
interface Cliente {
  contrato_id: string; cliente_id: string; nome: string; contato: string; telefone: string | null; especialista_id: string | null; consultor: string | null;
  cota: number; realizadas: number; marcadas: number; faltas: number; ultimo: string | null; proximo: string | null; link: string | null; convite: string | null;
  situacao: Situacao; motivo: string; uso: number | null; dias_sem_encontro: number | null;
}
interface Entrega {
  de: string; ate: string; dias: number; hoje: string; agenda_ate: string; google: boolean; ultimo_sync: string | null; gestao: boolean;
  resumo: { contratos: number; cota: number; realizadas: number; faltas: number; estimular: number; consome_demais: number; horas_livres: number; buracos: number };
  alertas: { nivel: "erro" | "aviso"; texto: string; onde?: string }[];
  prestadores: Prestador[]; clientes: Cliente[];
}

const SINAL: Record<Sinal, { txt: string; tone: string; ordem: number }> = {
  vermelho: { txt: "Atenção", tone: "bg-coral-950 text-coral-700 ring-coral-900", ordem: 0 },
  amarelo: { txt: "Ajustar", tone: "bg-amber-950/50 text-amber-300 ring-amber-900", ordem: 1 },
  verde: { txt: "Em dia", tone: "bg-emerald-950/50 text-emerald-300 ring-emerald-900", ordem: 2 },
  cinza: { txt: "Sem carteira", tone: "bg-surface text-ink-muted ring-line", ordem: 3 },
};
const pct = (n: number | null) => (n === null ? "—" : `${Math.round(n * 100)}%`);
const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ","));
const dataCurta = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }) : "—");
const horaBuraco = (b: Intervalo) => {
  const f = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", ...o });
  return `${f(b.inicio, { weekday: "short", day: "2-digit" })} ${f(b.inicio, { hour: "2-digit", minute: "2-digit" })}–${f(b.fim, { hour: "2-digit", minute: "2-digit" })}`;
};
const wa = (tel: string | null, texto: string) => {
  const d = (tel ?? "").replace(/\D/g, "");
  if (d.length < 10) return null;
  return `https://wa.me/${d.length <= 11 ? "55" + d : d}?text=${encodeURIComponent(texto)}`;
};

export default function EntregaPage() {
  const [sp, setSp] = useSearchParams();
  const dias = ([30, 60, 90] as const).find((d) => String(d) === sp.get("dias")) ?? 30;
  const [aba, setAba] = useState<"prestadores" | "progresso" | "estimular" | "consumo" | "todos" | "avaliacoes">((["avaliacoes", "progresso"] as const).find((a) => a === sp.get("aba")) ?? "prestadores");
  const [aberto, setAberto] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["entrega", dias], queryFn: () => api.get<Entrega>(`/api/entrega?dias=${dias}`) });
  const d = q.data;
  const me = useMe().data, veNotas = !!me && (me.isAdmin || me.papel === "head");

  const prestadores = useMemo(() => [...(d?.prestadores ?? [])].sort((a, b) => SINAL[a.sinal].ordem - SINAL[b.sinal].ordem || b.carteira - a.carteira || a.nome.localeCompare(b.nome)), [d]);
  const estimular = useMemo(() => (d?.clientes ?? []).filter((c) => c.situacao === "estimular").sort((a, b) => (b.dias_sem_encontro ?? 999) - (a.dias_sem_encontro ?? 999)), [d]);
  const consumo = useMemo(() => (d?.clientes ?? []).filter((c) => c.situacao === "consome_demais").sort((a, b) => (b.uso ?? 0) - (a.uso ?? 0)), [d]);
  const todos = useMemo(() => [...(d?.clientes ?? [])].sort((a, b) => a.nome.localeCompare(b.nome)), [d]);

  return (
    <div className="page py-6">
      <PageHeader title="Central de entrega"
        subtitle="O que cada prestador entrega de fato, onde sobra agenda, quem consome demais e quem precisa ser chamado — tudo num lugar só."
        actions={<div className="flex rounded-full bg-canvas p-1 text-xs font-semibold">
          {([30, 60, 90] as const).map((n) => <button key={n} type="button" onClick={() => setSp({ dias: String(n) }, { replace: true })} className={cn("rounded-full px-3 py-1.5", dias === n ? "bg-surface shadow-card" : "text-ink-muted")}>{n} dias</button>)}
        </div>} />

      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !d ? <div className="flex h-[40vh] items-center justify-center"><Spinner className="h-7 w-7" /></div> : (
        <div className="space-y-5">
          {d.alertas.length > 0 && (
            <div className="space-y-2">
              {d.alertas.map((a, i) => (
                <div key={i} className={cn("flex items-start gap-3 rounded-2xl border p-4 text-sm", a.nivel === "erro" ? "border-coral-900 bg-coral-950 text-coral-700" : "border-amber-900 bg-amber-950/40 text-amber-300")}>
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <p className="flex-1">{a.texto}</p>
                  {a.onde && <Link to={a.onde} className="shrink-0 font-semibold underline">Resolver</Link>}
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label={`Encontros × cota (${d.dias} dias)`} icon={TrendingUp} value={<span className="tabular-nums">{num(d.resumo.realizadas)} / {num(d.resumo.cota)}</span>}
              sub={d.resumo.cota ? `${Math.round((d.resumo.realizadas / d.resumo.cota) * 100)}% da cota entregue · ${d.resumo.faltas} falta(s)` : `${d.resumo.contratos} contratos ativos`} />
            <Stat label="Buracos na agenda" icon={CalendarClock} value={<span className="tabular-nums">{d.resumo.buracos}</span>} sub={`${num(d.resumo.horas_livres)} h livres até ${dataCurta(d.agenda_ate + "T12:00:00-03:00")}`} />
            <Stat label="Precisam de estímulo" icon={TrendingDown} value={<span className="tabular-nums">{d.resumo.estimular}</span>} sub="sem encontro marcado" />
            <Stat label="Consomem além da cota" icon={Users} value={<span className="tabular-nums">{d.resumo.consome_demais}</span>} sub="25% ou mais acima" />
          </div>

          <Tabs value={aba} onChange={setAba} items={[
            { value: "prestadores", label: "Prestadores", count: prestadores.length },
            ...(veNotas ? [{ value: "progresso" as const, label: "Progresso" }] : []),
            { value: "estimular", label: "Estimular", count: estimular.length },
            { value: "consumo", label: "Consumo alto", count: consumo.length },
            { value: "todos", label: "Todos os clientes", count: todos.length },
            ...(veNotas ? [{ value: "avaliacoes" as const, label: "Avaliações" }] : []),
          ]} />

          {aba === "progresso" && veNotas && <ProgressoDoTime />}
          {aba === "prestadores" && (
            !prestadores.length ? <Empty title="Nenhum prestador ativo" /> : (
              <div className="card overflow-hidden">
                <div className="scroll-x">
                  <table className="w-full min-w-[920px] text-sm">
                    <thead className="bg-canvas/60 text-left text-xs uppercase text-ink-soft">
                      <tr>
                        <th className="px-4 py-3">Prestador</th><th className="px-3 py-3">Sinal</th>
                        <th className="px-3 py-3 text-right" title="contratos ativos">Carteira</th>
                        <th className="px-3 py-3 text-right" title="encontros realizados ÷ cota da carteira no período">Entrega</th>
                        <th className="px-3 py-3 text-right" title="encontros com ata, gravação ou entregáveis">Registro</th>
                        <th className="px-3 py-3 text-right">Faltas</th>
                        <th className="px-3 py-3 text-right" title="clientes sem encontro marcado e parados">Parados</th>
                        <th className="px-3 py-3 text-right" title="ocupação da janela de atendimento nos próximos 14 dias">Ocupação</th>
                        <th className="px-3 py-3 text-right" title="trechos livres de 1 h ou mais nos próximos 14 dias">Buracos</th>
                      </tr>
                    </thead>
                    <tbody>
                      {prestadores.map((p) => (
                        <FragmentoPrestador key={p.id} p={p} aberto={aberto === p.id} onToggle={() => setAberto(aberto === p.id ? null : p.id)} clientes={d.clientes.filter((c) => c.especialista_id === p.id)} />
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          )}
          {aba === "estimular" && <ListaClientes lista={estimular} vazio="Ninguém parado: todo cliente ativo tem encontro marcado ou está dentro da cota." acao />}
          {aba === "consumo" && <ListaClientes lista={consumo} vazio="Nenhum cliente acima da cota no período." />}
          {aba === "avaliacoes" && veNotas && <Avaliacoes dias={dias} />}
          {aba === "todos" && <ListaClientes lista={todos} vazio="Nenhum contrato ativo." acao />}

          <p className="text-xs text-ink-soft">
            Período: {dataCurta(d.de + "T12:00:00-03:00")} a {dataCurta(d.ate + "T12:00:00-03:00")}. Encontro realizado = marcado como realizado ou marcado que já passou (sem falta/cancelamento).
            Cota = reuniões por mês do contrato proporcional aos dias. Buracos = janela de atendimento sem compromisso{d.google ? " (inclui o Google Agenda)" : ""}.
            {d.ultimo_sync && ` Última sincronização com o Google: ${new Date(d.ultimo_sync).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}.`}
          </p>
        </div>
      )}
    </div>
  );
}

function FragmentoPrestador({ p, aberto, onToggle, clientes }: { p: Prestador; aberto: boolean; onToggle: () => void; clientes: Cliente[] }) {
  const s = SINAL[p.sinal];
  return (
    <>
      <tr className={cn("cursor-pointer border-t border-line hover:bg-canvas/40", aberto && "bg-canvas/40")} onClick={onToggle}>
        <td className="px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: p.cor ?? "#888" }} />
            <div className="min-w-0"><p className="truncate font-semibold">{p.nome}</p><p className="text-xs text-ink-soft">{p.cargo ?? ""}</p></div>
          </div>
        </td>
        <td className="px-3 py-3"><Badge tone={s.tone}>{s.txt}</Badge></td>
        <td className="px-3 py-3 text-right tabular-nums">{p.carteira}</td>
        <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{num(p.realizadas)} / {num(p.cota)} <span className="text-ink-soft">· {pct(p.entrega)}</span></td>
        <td className="px-3 py-3 text-right tabular-nums">{pct(p.registro)}</td>
        <td className="px-3 py-3 text-right tabular-nums">{p.faltas}</td>
        <td className={cn("px-3 py-3 text-right tabular-nums", p.parados > 0 && "font-semibold text-coral-700")}>{p.parados}</td>
        <td className="px-3 py-3 text-right tabular-nums">{p.tem_janela ? pct(p.agenda.ocupacao) : <span className="text-ink-soft">sem janela</span>}</td>
        <td className="px-3 py-3 text-right tabular-nums">{p.tem_janela ? `${p.agenda.buracos.length} · ${num(p.agenda.horas_livres)} h` : "—"}</td>
      </tr>
      {aberto && (
        <tr className="border-t border-line bg-canvas/30">
          <td colSpan={9} className="px-4 py-4">
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-ink-soft">Leitura</p>
                <ul className="list-disc space-y-0.5 pl-4 text-sm">{p.motivos.map((m) => <li key={m}>{m}</li>)}</ul>
                <p className="mt-2 text-xs text-ink-muted">{num(p.horas_encontros)} h em encontros com clientes · {num(p.horas_total)} h no total · {p.canceladas} cancelado(s)</p>
                <Link to={`/especialistas/${p.id}`} className="mt-2 inline-block text-sm font-semibold text-brand-700 underline" onClick={(e) => e.stopPropagation()}>Abrir ficha e janelas</Link>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-ink-soft">Buracos nos próximos 14 dias</p>
                {!p.tem_janela ? <p className="text-sm text-ink-muted">Sem janela de atendimento cadastrada.</p>
                  : !p.agenda.buracos.length ? <p className="text-sm text-ink-muted">Agenda cheia dentro da janela.</p>
                  : <ul className="space-y-0.5 text-sm tabular-nums">{p.agenda.buracos.slice(0, 10).map((b) => <li key={b.inicio}>{horaBuraco(b)}</li>)}{p.agenda.buracos.length > 10 && <li className="text-ink-soft">+ {p.agenda.buracos.length - 10}</li>}</ul>}
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-ink-soft">Carteira ({clientes.length})</p>
                {!clientes.length ? <p className="text-sm text-ink-muted">Nenhum contrato ativo.</p> : (
                  <ul className="space-y-1 text-sm">{clientes.slice(0, 12).map((c) => (
                    <li key={c.contrato_id} className="flex items-center justify-between gap-2">
                      <Link to={`/clientes/${c.cliente_id}`} className="truncate hover:underline" onClick={(e) => e.stopPropagation()}>{c.nome}</Link>
                      <BadgeSituacao s={c.situacao} />
                    </li>))}
                    {clientes.length > 12 && <li className="text-ink-soft">+ {clientes.length - 12}</li>}
                  </ul>
                )}
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function BadgeSituacao({ s }: { s: Situacao }) {
  const m: Record<Situacao, [string, string]> = {
    estimular: ["Estimular", "bg-coral-950 text-coral-700 ring-coral-900"],
    consome_demais: ["Acima da cota", "bg-amber-950/50 text-amber-300 ring-amber-900"],
    em_dia: ["Em dia", "bg-emerald-950/50 text-emerald-300 ring-emerald-900"],
    novo: ["Novo", "bg-surface text-ink-muted ring-line"],
  };
  return <Badge tone={m[s][1]}>{m[s][0]}</Badge>;
}

function ListaClientes({ lista, vazio, acao }: { lista: Cliente[]; vazio: string; acao?: boolean }) {
  if (!lista.length) return <Empty title={vazio} />;
  const copiar = async (t: string) => { try { await navigator.clipboard.writeText(t); toast.success("Convite copiado"); } catch { toast.error("Não consegui copiar"); } };
  return (
    <div className="card overflow-hidden">
      <div className="scroll-x">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-canvas/60 text-left text-xs uppercase text-ink-soft">
            <tr><th className="px-4 py-3">Cliente</th><th className="px-3 py-3">Consultor</th><th className="px-3 py-3 text-right">Uso da cota</th><th className="px-3 py-3 text-right">Último</th><th className="px-3 py-3 text-right">Próximo</th><th className="px-3 py-3">Por quê</th>{acao && <th className="px-3 py-3 text-right">Chamar</th>}</tr>
          </thead>
          <tbody>
            {lista.map((c) => {
              const zap = c.convite && c.situacao === "estimular" ? wa(c.telefone, c.convite) : null;
              return (
                <tr key={c.contrato_id} className="border-t border-line">
                  <td className="px-4 py-3"><Link to={`/clientes/${c.cliente_id}`} className="font-semibold hover:underline">{c.nome}</Link>{c.contato && c.contato !== c.nome && <p className="text-xs text-ink-soft">{c.contato}</p>}</td>
                  <td className="px-3 py-3">{c.consultor ?? <span className="text-ink-soft">sem consultor</span>}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{num(c.realizadas + c.marcadas)} / {num(c.cota)} <span className="text-ink-soft">· {pct(c.uso)}</span>{c.faltas > 0 && <p className="text-xs text-coral-700">{c.faltas} falta(s)</p>}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{dataCurta(c.ultimo)}{c.dias_sem_encontro !== null && <p className="text-xs text-ink-soft">há {c.dias_sem_encontro} dias</p>}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{dataCurta(c.proximo)}</td>
                  <td className="px-3 py-3"><div className="flex flex-col items-start gap-1"><BadgeSituacao s={c.situacao} /><span className="text-xs text-ink-muted">{c.motivo}</span></div></td>
                  {acao && (
                    <td className="px-3 py-3 text-right">
                      {c.situacao === "estimular" && c.convite ? (
                        <div className="flex justify-end gap-1">
                          <button type="button" title="Copiar convite com o link para marcar" onClick={() => copiar(c.convite!)} className="rounded-lg border border-line p-2 hover:bg-canvas"><Copy className="h-4 w-4" /></button>
                          {zap && <a href={zap} target="_blank" rel="noreferrer" title="Abrir o WhatsApp com o convite (você revisa e envia)" className="rounded-lg border border-line p-2 hover:bg-canvas"><MessageCircle className="h-4 w-4" /></a>}
                        </div>
                      ) : <span className="text-ink-soft">—</span>}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
