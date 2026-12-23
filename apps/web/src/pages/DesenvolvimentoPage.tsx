/**
 * Gestão › Desenvolvimento: o painel do supervisor (evolução do Painel Squad ML para dentro do sistema).
 * O foco é o prestador: saúde da carteira, ocupação, competências, DISC e a cadência de 1:1 e feedback.
 * Canal, cargo e matriz são só filtros: o mesmo painel serve qualquer time.
 */
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Plus, Settings2 } from "lucide-react";
import { desenvolvimento as D } from "@place2u/domain";
import { api } from "@/lib/api";
import { AbasAcompanhamento } from "@/components/AbasAcompanhamento";
import { COR_DISC } from "@/components/DiscBarras";
import { Tabela } from "@/components/Tabela";
import { Badge, Button, Dialog, Field, Input, LoadError, PageHeader, Select, Spinner, Stat } from "@/components/ui";
import { cn } from "@/lib/cn";

export interface PessoaPainel extends D.PessoaDev { canais: string[]; cor: string; foto_url: string | null; area: string | null; aniversario: string | null; pode_contar: D.PossoContar[]; inicio_informado: string | null; ocupacao: number | null; meses: number | null; ultimo_registro: string | null }
export interface Matriz { matriz: string; competencias: { id: string; nome: string; ordem: number }[] }
interface Painel { hoje: string; pessoas: PessoaPainel[]; insights: D.Insight[]; matrizes: Matriz[] }

export const TOM_STATUS: Record<string, string> = {
  verde: "bg-emerald-950/50 text-emerald-300 ring-emerald-900",
  amarelo: "bg-amber-950/50 text-amber-300 ring-amber-900",
  vermelho: "bg-coral-950 text-coral-700 ring-coral-900",
};
export const COR_SAUDE = { verde: "bg-[#639922]", amarelo: "bg-[#EF9F27]", vermelho: "bg-[#A32D2D]" } as const;

export default function DesenvolvimentoPage() {
  const q = useQuery({ queryKey: ["desenvolvimento"], queryFn: () => api.get<Painel>("/api/desenvolvimento") });
  const [filtro, setFiltro] = useState<{ tipo: "todos" | "cargo" | "canal" | "matriz" | "status" | "contar"; valor: string }>({ tipo: "todos", valor: "" });
  const [config, setConfig] = useState(false);

  const pessoas = useMemo(() => (q.data?.pessoas ?? []).filter((p) => {
    if (filtro.tipo === "cargo") return p.cargo === filtro.valor;
    if (filtro.tipo === "canal") return p.canais.includes(filtro.valor);
    if (filtro.tipo === "status") return (p.status_dev ?? "") === filtro.valor;
    if (filtro.tipo === "contar") return p.pode_contar.includes(filtro.valor as D.PossoContar);
    if (filtro.tipo === "matriz") return p.matriz === filtro.valor;
    return true;
  }), [q.data, filtro]);

  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data) return <div className="flex h-[40vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;

  const ids = new Set(pessoas.map((p) => p.id));
  const insights = q.data.insights.filter((i) => filtro.tipo === "todos" ? true : i.pessoas.some((id) => ids.has(id)));
  const acompanhadas = pessoas.filter((p) => p.matriz);
  const umEmDia = acompanhadas.filter((p) => p.ultimo_um_a_um && (D.diasDesde(p.ultimo_um_a_um, q.data!.hoje) ?? 99) <= D.LIMIARES_DEV.dias_um_a_um).length;
  const carteira = pessoas.reduce((s, p) => s + p.carteira.consultoria + p.carteira.assessoria, 0);
  const soma = (cor: "verde" | "amarelo" | "vermelho") => pessoas.reduce((s, p) => s + p.carteira[cor], 0);
  const opcoes = (xs: (string | null)[]) => [...new Set(xs.filter((x): x is string => !!x))].sort();

  return (
    <div className="page py-6">
      <PageHeader title="Acompanhamento de contratos" subtitle="Cada parceiro PJ: a carteira atendida, a qualidade da entrega, as ocorrências e os ajustes acordados entre as empresas. Os sinais saem da entrega registrada no sistema."
        actions={<Button variant="secondary" onClick={() => setConfig(true)}><Settings2 className="h-4 w-4" />Requisitos técnicos</Button>} />
      <AbasAcompanhamento atual="/desenvolvimento" />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Contratos acompanhados" value={acompanhadas.length} sub={`${pessoas.length} no filtro`} />
        <Stat label="Alinhamentos em dia" value={acompanhadas.length ? `${Math.round((100 * umEmDia) / acompanhadas.length)}%` : "—"} sub={`nos últimos ${D.LIMIARES_DEV.dias_um_a_um} dias`} />
        <Stat label="Ajustes vencidos" value={pessoas.reduce((s, p) => s + p.reavaliacoes_vencidas, 0)} sub="ocorrências sem conferir" />
        <Stat label="Contratos críticos" value={carteira ? String(soma("vermelho")) : "—"} sub={`${soma("amarelo")} para acompanhar, ${soma("verde")} em dia`} />
      </div>

      <ConfirmarInicio pessoas={q.data.pessoas} />
      <Tabela nome="Parceiros acompanhados" itens={pessoas} chave={(p) => p.id} texto={(p) => `${p.nome} ${p.cargo ?? ""} ${p.canais.join(" ")}`} placeholder="Buscar parceiro, função ou canal" link={(p) => `/desenvolvimento/${p.id}`} vazio="Ninguém neste filtro."
        filtros={<Select aria-label="Filtrar" value={`${filtro.tipo}:${filtro.valor}`} onChange={(e) => { const [tipo, ...v] = e.target.value.split(":"); setFiltro({ tipo: tipo as typeof filtro.tipo, valor: v.join(":") }); }} className="h-11 w-full sm:w-52"><option value="todos:">Todos</option><optgroup label="Status">{Object.entries(D.STATUS_DEV).map(([k, s]) => <option key={k} value={`status:${k}`}>{s.rotulo}</option>)}<option value="status:">Sem status</option></optgroup><optgroup label="Posso contar para">{Object.entries(D.POSSO_CONTAR).map(([k, l]) => <option key={k} value={`contar:${k}`}>{l}</option>)}</optgroup><optgroup label="Função">{opcoes(q.data.pessoas.map((p) => p.cargo)).map((v) => <option key={v} value={`cargo:${v}`}>{v}</option>)}</optgroup><optgroup label="Canal">{opcoes(q.data.pessoas.flatMap((p) => p.canais)).map((v) => <option key={v} value={`canal:${v}`}>{v}</option>)}</optgroup></Select>}
        colunas={[
          { t: "Parceiro", v: (p) => p.nome, ord: (p) => p.nome },
          { t: "Função", v: (p) => p.cargo ?? "—", ord: (p) => p.cargo, a: "lg" },
          { t: "Carteira", v: (p) => (p.atende ? p.carteira.consultoria + p.carteira.assessoria : "—"), ord: (p) => p.carteira.consultoria + p.carteira.assessoria, a: "sm", direita: true },
          { t: "Pedem atenção", v: (p) => { const { vermelho, amarelo } = p.carteira; return vermelho + amarelo ? <span title={`${vermelho} críticos, ${amarelo} para acompanhar`} className={cn("font-semibold", vermelho ? "text-coral-700" : "text-amber-300")}>{vermelho + amarelo}</span> : "—"; }, ord: (p) => p.carteira.vermelho * 1000 + p.carteira.amarelo, direita: true },
          { t: "Capacidade", v: (p) => (p.ocupacao == null ? "—" : `${Math.round(p.ocupacao * 100)}%`), ord: (p) => p.ocupacao, a: "lg", direita: true },
          { t: "Último alinhamento", v: (p) => { const d = D.diasDesde(p.ultimo_um_a_um, q.data!.hoje); return d == null ? "nenhum" : d === 0 ? "hoje" : `há ${d} dia${d > 1 ? "s" : ""}`; }, ord: (p) => p.ultimo_um_a_um, a: "md" },
          { t: "Início", v: (p) => (p.data_entrada ? dataBR(p.data_entrada) : p.inicio_informado ? "a confirmar" : "—"), ord: (p) => p.data_entrada, a: "lg" },
          { t: "Status", v: (p) => (p.status_dev ? <span title={D.STATUS_DEV[p.status_dev].explica}><Badge tone={TOM_STATUS[D.STATUS_DEV[p.status_dev].tom]}>{D.STATUS_DEV[p.status_dev].rotulo}</Badge></span> : "—"), ord: (p) => (p.status_dev ? D.STATUS_DEV[p.status_dev].rotulo : null) },
        ]} />

      {insights.length > 0 && <details className="card mt-6 px-5 py-4">
        <summary className="cursor-pointer font-semibold">O que precisa de decisão ({insights.length})</summary>
        <ul className="mt-3 space-y-2 text-sm">{insights.map((i, n) => <li key={n} className={cn(!i.prioridade && "text-ink-muted")}>{i.texto}</li>)}</ul>
      </details>}
      <details className="card mt-3 px-5 py-4"><summary className="cursor-pointer font-semibold">O que significa cada status</summary>
        <dl className="mt-3 space-y-3 text-sm">{Object.entries(D.STATUS_DEV).map(([k, s]) => <div key={k} className="grid gap-1 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-3"><dt><Badge tone={TOM_STATUS[s.tom]}>{s.rotulo}</Badge></dt><dd>{s.explica} <span className="text-ink-muted">Exemplo: {s.exemplo}</span></dd></div>)}</dl>
      </details>
      <details className="card mt-3 px-5 py-4"><summary className="cursor-pointer font-semibold">Estilo de comunicação</summary><MapaDisc pessoas={pessoas} /></details>

      <ConfigMatrizes open={config} onOpenChange={setConfig} matrizes={q.data.matrizes} />
    </div>
  );
}

const dataBR = (d: string) => d.split("-").reverse().join("/");

/** datas de início que os parceiros informaram: a liderança confirma aqui ou corrige na ficha */
function ConfirmarInicio({ pessoas }: { pessoas: PessoaPainel[] }) {
  const qc = useQueryClient(), lista = pessoas.filter((p) => p.inicio_informado);
  const confirmar = useMutation({ mutationFn: (p: PessoaPainel) => api.patch(`/api/desenvolvimento/pessoas/${p.id}`, { data_entrada: p.inicio_informado }), onSuccess: () => { toast.success("Início confirmado."); void qc.invalidateQueries({ queryKey: ["desenvolvimento"] }); void qc.invalidateQueries({ queryKey: ["dev-pessoa"] }); }, onError: (e) => toast.error((e as Error).message) });
  if (!lista.length) return null;
  return (
    <section className="card mb-5 px-5 py-4">
      <h2 className="font-semibold">Início do contrato para confirmar ({lista.length})</h2>
      <ul className="mt-2 divide-y divide-line text-sm">{lista.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-3 py-2">
          <Link to={`/desenvolvimento/${p.id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">{p.nome}</Link>
          <span className="tabular-nums text-ink-muted">informou {dataBR(p.inicio_informado!)}</span>
          <Button size="sm" variant="secondary" loading={confirmar.isPending && confirmar.variables?.id === p.id} onClick={() => confirmar.mutate(p)}>Confirmar</Button>
        </li>))}
      </ul>
    </section>
  );
}

function MapaDisc({ pessoas }: { pessoas: PessoaPainel[] }) {
  const grupos = { D: [] as string[], I: [] as string[], S: [] as string[], C: [] as string[] };
  const pendentes = pessoas.filter((p) => p.matriz && !p.disc).length;
  for (const p of pessoas) { const d = D.discDominante(p.disc); if (d) grupos[d.primario].push(p.nome.split(" ")[0]!); }
  return (
    <section className="mt-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm text-ink-muted">{pendentes ? `${pendentes} parceiro(s) sem estilo informado (opcional)` : "Todos informaram"}</span>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {(Object.keys(grupos) as D.Traco[]).map((t) => (
          <div key={t} className="rounded-2xl bg-canvas p-3">
            <div className="text-sm font-semibold"><span aria-hidden className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full" style={{ background: COR_DISC[t] }} />{t} · {D.DISC[t].nome}</div>
            <div className="text-xs text-ink-soft">{D.DISC[t].traco}</div>
            <div className="mt-2 text-sm text-ink-muted">{grupos[t].join(", ") || "ninguém com este traço mais forte"}</div>
          </div>
        ))}
      </div>
    </section>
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
