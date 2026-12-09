/**
 * Gestão › Desenvolvimento: o painel do supervisor (evolução do Painel Squad ML para dentro do sistema).
 * O foco é o prestador: saúde da carteira, ocupação, competências, DISC e a cadência de 1:1 e feedback.
 * Canal, cargo e matriz são só filtros: o mesmo painel serve qualquer time.
 */
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight, Plus, Settings2 } from "lucide-react";
import { desenvolvimento as D } from "@place2u/domain";
import { api } from "@/lib/api";
import { Avatar, Badge, Button, Dialog, Field, Input, LoadError, PageHeader, Spinner, Stat } from "@/components/ui";
import { cn } from "@/lib/cn";

export interface PessoaPainel extends D.PessoaDev { canais: string[]; cor: string; foto_url: string | null; area: string | null; aniversario: string | null; ocupacao: number | null; meses: number | null; ultimo_registro: string | null }
export interface Matriz { matriz: string; competencias: { id: string; nome: string; ordem: number }[] }
interface Painel { hoje: string; pessoas: PessoaPainel[]; insights: D.Insight[]; matrizes: Matriz[] }

export const TOM_STATUS: Record<string, string> = {
  verde: "bg-emerald-950/50 text-emerald-300 ring-emerald-900",
  amarelo: "bg-amber-950/50 text-amber-300 ring-amber-900",
  vermelho: "bg-coral-950 text-coral-700 ring-coral-900",
};
export const COR_SAUDE = { verde: "bg-emerald-500", amarelo: "bg-amber-400", vermelho: "bg-coral-500" } as const;

export default function DesenvolvimentoPage() {
  const q = useQuery({ queryKey: ["desenvolvimento"], queryFn: () => api.get<Painel>("/api/desenvolvimento") });
  const [filtro, setFiltro] = useState<{ tipo: "todos" | "cargo" | "canal" | "matriz"; valor: string }>({ tipo: "todos", valor: "" });
  const [busca, setBusca] = useState("");
  const [config, setConfig] = useState(false);

  const pessoas = useMemo(() => (q.data?.pessoas ?? []).filter((p) => {
    if (busca && !p.nome.toLowerCase().includes(busca.toLowerCase())) return false;
    if (filtro.tipo === "cargo") return p.cargo === filtro.valor;
    if (filtro.tipo === "canal") return p.canais.includes(filtro.valor);
    if (filtro.tipo === "matriz") return p.matriz === filtro.valor;
    return true;
  }), [q.data, filtro, busca]);

  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data) return <div className="flex h-[40vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;

  const ids = new Set(pessoas.map((p) => p.id));
  const insights = q.data.insights.filter((i) => filtro.tipo === "todos" && !busca ? true : i.pessoas.some((id) => ids.has(id)));
  const acompanhadas = pessoas.filter((p) => p.matriz);
  const umEmDia = acompanhadas.filter((p) => p.ultimo_um_a_um && (D.diasDesde(p.ultimo_um_a_um, q.data!.hoje) ?? 99) <= D.LIMIARES_DEV.dias_um_a_um).length;
  const carteira = pessoas.reduce((s, p) => s + p.carteira.consultoria + p.carteira.assessoria, 0);
  const risco = pessoas.reduce((s, p) => s + p.carteira.amarelo + p.carteira.vermelho, 0);
  const opcoes = (xs: (string | null)[]) => [...new Set(xs.filter((x): x is string => !!x))].sort();

  return (
    <div className="page py-6">
      <PageHeader title="Acompanhamento de contratos" subtitle="Cada parceiro PJ: a carteira atendida, a qualidade da entrega, as ocorrências e os ajustes acordados entre as empresas. Os sinais saem da entrega registrada no sistema."
        actions={<Button variant="secondary" onClick={() => setConfig(true)}><Settings2 className="h-4 w-4" />Requisitos técnicos</Button>} />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Contratos acompanhados" value={acompanhadas.length} sub={`${pessoas.length} no filtro`} />
        <Stat label="Alinhamentos em dia" value={acompanhadas.length ? `${Math.round((100 * umEmDia) / acompanhadas.length)}%` : "—"} sub={`nos últimos ${D.LIMIARES_DEV.dias_um_a_um} dias`} />
        <Stat label="Ajustes vencidos" value={pessoas.reduce((s, p) => s + p.reavaliacoes_vencidas, 0)} sub="ocorrências sem conferir" />
        <Stat label="Carteira em risco" value={carteira ? `${Math.round((100 * risco) / carteira)}%` : "—"} sub={`${risco} de ${carteira} contratos`} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        <button className={cn("chip h-8 px-3 text-xs", filtro.tipo === "todos" && "chip-on")} onClick={() => setFiltro({ tipo: "todos", valor: "" })}>Todos</button>
        {opcoes(q.data.pessoas.map((p) => p.cargo)).map((v) => <button key={`c${v}`} className={cn("chip h-8 px-3 text-xs", filtro.tipo === "cargo" && filtro.valor === v && "chip-on")} onClick={() => setFiltro({ tipo: "cargo", valor: v })}>{v}</button>)}
        {opcoes(q.data.pessoas.flatMap((p) => p.canais)).map((v) => <button key={`k${v}`} className={cn("chip h-8 px-3 text-xs", filtro.tipo === "canal" && filtro.valor === v && "chip-on")} onClick={() => setFiltro({ tipo: "canal", valor: v })}>{v}</button>)}
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar parceiro" className="ml-auto h-9 w-48 text-sm" aria-label="Buscar parceiro" />
      </div>

      <section className="card mb-6 p-5">
        <h2 className="text-lg font-semibold tracking-tight">O que precisa de decisão</h2>
        <p className="mt-0.5 text-sm text-ink-muted">Primeiro o que é de processo (o mesmo sinal em vários contratos), depois o caso a caso.</p>
        <ul className="mt-3 space-y-2">
          {insights.map((i, n) => (
            <li key={n} className={cn("flex gap-2 rounded-2xl px-3 py-2 text-sm", i.prioridade ? "bg-amber-950/40 text-ink" : "bg-canvas text-ink-muted")}>
              <ArrowRight className={cn("mt-0.5 h-4 w-4 shrink-0", i.prioridade ? "text-amber-300" : "text-ink-soft")} />
              <span>{i.texto}</span>
            </li>
          ))}
          {!insights.length && <li className="text-sm text-ink-muted">Nada pedindo decisão agora.</li>}
        </ul>
      </section>

      <MapaDisc pessoas={pessoas} />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {pessoas.map((p) => <CartaoPessoa key={p.id} p={p} hoje={q.data!.hoje} />)}
        {!pessoas.length && <p className="text-sm text-ink-muted">Ninguém neste filtro.</p>}
      </div>

      <ConfigMatrizes open={config} onOpenChange={setConfig} matrizes={q.data.matrizes} />
    </div>
  );
}

function MapaDisc({ pessoas }: { pessoas: PessoaPainel[] }) {
  const grupos = { D: [] as string[], I: [] as string[], S: [] as string[], C: [] as string[] };
  const pendentes = pessoas.filter((p) => p.matriz && !p.disc).length;
  for (const p of pessoas) { const d = D.discDominante(p.disc); if (d) grupos[d.primario].push(p.nome.split(" ")[0]!); }
  return (
    <section className="card mb-6 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">Estilo de comunicação (opcional)</h2>
        <span className="text-sm text-ink-muted">{pendentes ? `${pendentes} parceiro(s) sem estilo informado (opcional)` : "Todos informaram"}</span>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {(Object.keys(grupos) as D.Traco[]).map((t) => (
          <div key={t} className="rounded-2xl bg-canvas p-3">
            <div className="text-sm font-semibold"><span className="mr-1.5 text-brand-500">{t}</span>{D.DISC[t].nome}</div>
            <div className="text-xs text-ink-soft">{D.DISC[t].traco}</div>
            <div className="mt-2 text-sm text-ink-muted">{grupos[t].join(", ") || "ninguém dominante"}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

function CartaoPessoa({ p, hoje }: { p: PessoaPainel; hoje: string }) {
  const st = p.status_dev ? D.STATUS_DEV[p.status_dev] : null;
  const total = p.carteira.consultoria + p.carteira.assessoria;
  const dias1a1 = D.diasDesde(p.ultimo_um_a_um, hoje);
  const notas = Object.entries(p.notas);
  const disc = D.discDominante(p.disc);
  return (
    <Link to={`/desenvolvimento/${p.id}`} className="card block p-4 transition hover:shadow-card">
      <div className="flex items-center gap-3">
        <Avatar name={p.nome} src={p.foto_url} className="h-10 w-10 text-xs" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{p.nome}</div>
          <div className="truncate text-xs text-ink-muted">{[p.cargo, p.matriz && `matriz ${p.matriz}`, p.meses != null && `${p.meses} meses de casa`].filter(Boolean).join(" · ")}</div>
        </div>
        {st && <Badge tone={TOM_STATUS[st.tom]}>{st.rotulo}</Badge>}
      </div>

      {p.atende && (
        <div className="mt-3">
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span>Carteira: {total} ({p.carteira.consultoria} consultoria · {p.carteira.assessoria} assessoria)</span>
            {p.ocupacao != null && <span className={cn(p.ocupacao >= D.LIMIARES_DEV.ocupacao_cheia ? "text-coral-600" : p.ocupacao >= 0.8 ? "text-amber-300" : "")}>{Math.round(p.ocupacao * 100)}% da capacidade</span>}
          </div>
          <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-canvas" aria-label={`${p.carteira.verde} verdes, ${p.carteira.amarelo} amarelos, ${p.carteira.vermelho} vermelhos`}>
            {(["vermelho", "amarelo", "verde"] as const).map((k) => p.carteira[k] ? <span key={k} className={COR_SAUDE[k]} style={{ width: `${(100 * p.carteira[k]) / Math.max(1, p.carteira.verde + p.carteira.amarelo + p.carteira.vermelho)}%` }} /> : null)}
          </div>
        </div>
      )}

      {notas.length > 0 && (
        <div className="mt-3 space-y-1">
          {notas.map(([nome, n]) => (
            <div key={nome} className="flex items-center gap-2 text-xs">
              <span className="w-36 truncate text-ink-muted">{nome}</span>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-canvas"><span className={cn("block h-full", n <= 2 ? "bg-coral-500" : n >= 4 ? "bg-emerald-500" : "bg-brand-500")} style={{ width: `${n * 20}%` }} /></span>
              <span className="w-3 text-right tabular-nums">{n}</span>
            </div>
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-muted">
        {disc && <span>estilo {disc.primario}{disc.forte ? "" : `+${disc.secundario}`}</span>}
        <span className={cn(p.matriz && (dias1a1 == null || dias1a1 > D.LIMIARES_DEV.dias_um_a_um) && "text-amber-300")}>{dias1a1 == null ? "sem alinhamento registrado" : `alinhamento há ${dias1a1} dia(s)`}</span>
        {p.reavaliacoes_vencidas > 0 && <span className="text-coral-600">{p.reavaliacoes_vencidas} ajuste(s) vencido(s)</span>}
        {p.aniversario && <span>aniversário {p.aniversario}</span>}
      </div>
    </Link>
  );
}

function ConfigMatrizes({ open, onOpenChange, matrizes }: { open: boolean; onOpenChange: (v: boolean) => void; matrizes: Matriz[] }) {
  const qc = useQueryClient();
  const [nova, setNova] = useState({ nome: "", matriz: matrizes[0]?.matriz ?? "" });
  const ok = () => { qc.invalidateQueries({ queryKey: ["desenvolvimento"] }); qc.invalidateQueries({ queryKey: ["dev-pessoa"] }); };
  const criar = useMutation({ mutationFn: () => api.post("/api/desenvolvimento/competencias", { ...nova, ordem: 100 }), onSuccess: () => { toast.success("Requisito criado."); setNova({ ...nova, nome: "" }); ok(); }, onError: (e) => toast.error((e as Error).message) });
  const tirar = useMutation({ mutationFn: (id: string) => api.patch(`/api/desenvolvimento/competencias/${id}`, { ativa: false }), onSuccess: () => { toast.success("Requisito retirado (o histórico fica)."); ok(); }, onError: (e) => toast.error((e as Error).message) });
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Requisitos técnicos por escopo" description="Cada contrato é conferido pelos requisitos técnicos do escopo contratado (Consultor ou Analista) ou pelos que você escolher na ficha. Crie quantas matrizes o time precisar.">
      <div className="space-y-4">
        {matrizes.map((m) => (
          <div key={m.matriz}>
            <div className="text-sm font-semibold">{m.matriz}</div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {m.competencias.map((k) => <span key={k.id} className="chip h-8 gap-2 px-3 text-xs">{k.nome}<button type="button" className="text-ink-soft hover:text-coral-600" aria-label={`Retirar ${k.nome}`} onClick={() => { if (confirm(`Retirar "${k.nome}" da matriz ${m.matriz}? As notas antigas ficam no histórico.`)) tirar.mutate(k.id); }}>×</button></span>)}
            </div>
          </div>
        ))}
        <div className="grid gap-2 rounded-2xl bg-canvas p-3 sm:grid-cols-[1fr_1fr_auto]">
          <Field label="Requisito técnico"><Input value={nova.nome} onChange={(e) => setNova({ ...nova, nome: e.target.value })} placeholder="Ex.: Negociação" /></Field>
          <Field label="Matriz" hint="Uma nova cria a matriz."><Input value={nova.matriz} onChange={(e) => setNova({ ...nova, matriz: e.target.value })} list="matrizes-dev" placeholder="Consultor" /></Field>
          <datalist id="matrizes-dev">{matrizes.map((m) => <option key={m.matriz} value={m.matriz} />)}</datalist>
          <div className="flex items-end"><Button loading={criar.isPending} disabled={nova.nome.trim().length < 2 || !nova.matriz.trim()} onClick={() => criar.mutate()}><Plus className="h-4 w-4" />Criar</Button></div>
        </div>
      </div>
    </Dialog>
  );
}
