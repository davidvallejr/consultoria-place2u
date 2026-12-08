/** Seu plano (admin de uma consultoria do white label): o que o plano libera, o que falta e o botão para mudar de plano. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Lock } from "lucide-react";
import { api } from "@/lib/api";
import { Button, Card, Input, LoadError, PageHeader, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";
import { EscolherUsos } from "@/components/PrimeiroAcesso";

interface Plano { id: string; nome: string; preco_centavos: number; modulos: string[]; limite_equipe: number | null; limite_clientes: number | null; ordem: number; checkout: string | null }
interface Upgrade { casa: boolean; atual: string | null; limites: { equipe?: number | null; clientes?: number | null }; modulos: string[]; planos: Plano[]; nomes: Record<string, string> }
const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function SeuPlanoPage() {
  const q = useQuery({ queryKey: ["upgrade"], queryFn: () => api.get<Upgrade>("/api/plataforma/upgrade") });
  const d = q.data;
  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!d) return <Spinner />;
  if (d.casa) return <div className="page py-6"><PageHeader title="Seu plano" subtitle="A Place2u tem todas as funções." /></div>;
  const atual = d.planos.find((p) => p.id === d.atual);
  const primeiroQueLibera = (m: string) => [...d.planos].sort((a, b) => a.ordem - b.ordem).find((p) => p.modulos.includes(m));
  return (
    <div className="page py-6">
      <PageHeader title="Seu plano" subtitle={atual ? `Plano ${atual.nome}: até ${atual.limite_equipe ?? "∞"} pessoas na equipe e ${atual.limite_clientes ?? "∞"} clientes.` : "Sem plano definido."} />
      <Card className="mb-6 p-5">
        <h2 className="mb-3 font-semibold">O que o seu plano libera</h2>
        <ul className="grid gap-2 sm:grid-cols-2">{Object.entries(d.nomes).map(([m, nome]) => { const tem = d.modulos.includes("*") || d.modulos.includes(m); const p = primeiroQueLibera(m);
          return <li key={m} className={cn("flex items-start gap-2 rounded-xl px-3 py-2 text-sm", tem ? "bg-canvas" : "border border-dashed border-line")}>
            {tem ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" /> : <Lock className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft" />}
            <span className={tem ? "" : "text-ink-muted"}>{nome}{!tem && p && <span className="block text-xs">Disponível no plano {p.nome}</span>}</span></li>; })}
        </ul>
      </Card>
      <SeuUso />
      <SeuDominio liberado={d.modulos.includes("*") || d.modulos.includes("dominio")} plano={primeiroQueLibera("dominio")?.nome ?? null} />
      <div className="grid gap-4 md:grid-cols-3">{d.planos.map((p) => (
        <Card key={p.id} className={cn("flex flex-col p-5", p.id === d.atual && "ring-2 ring-brand-500")}>
          <p className="text-lg font-semibold">{p.nome}</p>
          <p className="mt-1 text-2xl font-bold">{reais(p.preco_centavos)}<span className="text-sm font-normal text-ink-muted">/mês</span></p>
          <p className="mt-1 text-sm text-ink-muted">{p.limite_equipe ?? "Equipe ilimitada"}{p.limite_equipe ? " pessoas" : ""}, {p.limite_clientes ?? "clientes ilimitados"}{p.limite_clientes ? " clientes" : ""}</p>
          <div className="mt-auto pt-4">{p.id === d.atual ? <span className="text-sm font-semibold text-brand-700">Seu plano atual</span>
            : p.checkout ? <a href={p.checkout} className="inline-flex h-10 items-center rounded-full bg-brand-600 px-4 text-sm font-semibold text-white">Mudar para {p.nome}</a>
            : <span className="text-sm text-ink-muted">Fale com o suporte para mudar.</span>}</div>
        </Card>))}
      </div>
    </div>
  );
}

interface Dominio { casa: boolean; dominio: string | null; verificado_em: string | null; cname: string; subdominio: string }
/** Seu domínio: o endereço da plataforma agora e, no plano certo, o domínio da própria empresa (CNAME + verificar). */
function SeuUso() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["consultoria-painel"], queryFn: () => api.get<{ usos: string[] }>("/api/consultoria/painel") });
  const salvar = useMutation({ mutationFn: (usos: string[]) => api.put("/api/consultoria/primeiro-acesso", { usos }),
    onSuccess: () => { toast.success("Pronto: o menu já mostra só o que você usa."); for (const k of ["consultoria-painel", "consultoria", "me"]) void qc.invalidateQueries({ queryKey: [k] }); }, onError: (e) => toast.error((e as Error).message) });
  if (!q.data) return null;
  return (
    <Card className="mb-5 p-5">
      <h2 className="font-semibold">Para que você usa a plataforma</h2>
      <p className="mb-3 text-sm text-ink-muted">Só a equipe: o menu esconde contratos, clientes e mensagens, e o Início mostra os treinamentos da equipe.</p>
      <EscolherUsos key={q.data.usos.join()} usos={q.data.usos} salvando={salvar.isPending} salvar={(u) => salvar.mutate(u)} />
    </Card>
  );
}

function SeuDominio({ liberado, plano }: { liberado: boolean; plano: string | null }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["dominio"], enabled: liberado, queryFn: () => api.get<Dominio>("/api/consultoria/dominio") });
  const [d, setD] = useState<string | null>(null);
  const salvar = useMutation({ mutationFn: () => api.put("/api/consultoria/dominio", { dominio: (d ?? "").trim() || null }), onSuccess: () => { toast.success("Domínio salvo. Agora aponte o CNAME e verifique."); setD(null); void qc.invalidateQueries({ queryKey: ["dominio"] }); }, onError: (e) => toast.error((e as Error).message) });
  const verificar = useMutation({ mutationFn: () => api.post("/api/consultoria/dominio/verificar", {}), onSuccess: () => { toast.success("Domínio verificado: já pode usar."); void qc.invalidateQueries({ queryKey: ["dominio"] }); }, onError: (e) => toast.error((e as Error).message) });
  const x = q.data;
  return (
    <Card className="mb-6 p-5">
      <h2 className="mb-1 font-semibold">Seu domínio</h2>
      {!liberado ? <p className="text-sm text-ink-muted">Hoje você usa o endereço da plataforma. Usar o domínio da sua empresa (ex.: treinamentos.suaempresa.com.br) está disponível {plano ? `no plano ${plano}` : "num plano superior"}.</p>
        : !x ? <Spinner /> : (
        <div className="space-y-3 text-sm">
          <p className="text-ink-muted">Endereço na plataforma: <b className="text-ink">{x.subdominio}</b>{x.dominio && x.verificado_em ? <> e também <b className="text-ink">{x.dominio}</b>.</> : "."}</p>
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-[240px] flex-1"><span className="label">Domínio da sua empresa</span><Input value={d ?? x.dominio ?? ""} onChange={(e) => setD(e.target.value)} placeholder="treinamentos.suaempresa.com.br" /></label>
            <Button loading={salvar.isPending} disabled={d == null} onClick={() => salvar.mutate()}>Salvar</Button>
          </div>
          {x.dominio && !x.verificado_em && (
            <ol className="list-decimal space-y-1 rounded-xl bg-canvas p-4 pl-8">
              <li>No painel de DNS do seu domínio, crie um registro <b>CNAME</b> para <b>{x.dominio.split(".")[0]}</b> apontando para <b className="break-all">{x.cname}</b>.</li>
              <li>Espere a mudança valer (de minutos a algumas horas).</li>
              <li><Button size="sm" variant="outline" loading={verificar.isPending} onClick={() => verificar.mutate()}>Verificar agora</Button></li>
            </ol>)}
          {x.dominio && x.verificado_em && <p className="font-semibold text-emerald-400">Verificado. Os links enviados aos clientes já saem com {x.dominio}.</p>}
        </div>
      )}
    </Card>
  );
}
