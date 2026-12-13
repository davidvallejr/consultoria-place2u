/** Equipe: a conversa interna dentro do sistema. À esquerda o que espera por você, os assuntos e os clientes; à direita, a conversa. */
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { canais as C } from "@place2u/domain";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useMe } from "@/lib/session";
import { ConversaEquipe, Mensagem, type Msg } from "@/components/ConversaEquipe";
import { Input, LoadError, PageHeader, Spinner, Tabs } from "@/components/ui";

interface Canal { canal: string; nome?: string; label?: string; dica?: string; ultima: string | null; abertos: number; novas: number }
interface Dados { eu: string; assuntos: Canal[]; clientes: Canal[]; pedidos: Msg[] }
const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function CanaisPage() {
  const [params, setParams] = useSearchParams();
  const canal = params.get("c");
  const me = useMe().data;
  const [busca, setBusca] = useState("");
  const [aba, setAba] = useState<"mim" | "pedi" | "venceu">("mim");
  const q = useQuery({ queryKey: ["canais"], queryFn: () => api.get<Dados>("/api/canais"), refetchInterval: 30_000 });
  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data || !me) return <div className="flex h-[40vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  const { eu, assuntos, clientes, pedidos } = q.data, gestao = me.isAdmin || me.papel === "head";
  const mim = pedidos.filter((p) => p.dono_id === eu), pedi = pedidos.filter((p) => p.autor_id === eu && p.dono_id !== eu), vencidos = pedidos.filter((p) => new Date(p.prazo!) < new Date());
  const lista = { mim, pedi, venceu: vencidos }[aba];
  const achados = clientes.filter((c) => sem(c.nome!).includes(sem(busca.trim())));
  const aberto = canal ? [...assuntos, ...clientes].find((c) => c.canal === canal) : undefined;
  const item = (c: Canal) => (
    <li key={c.canal}>
      <button type="button" onClick={() => setParams({ c: c.canal })} aria-current={c.canal === canal ? "true" : undefined} title={c.dica} className={cn("flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-[15px] hover:bg-canvas", c.canal === canal && "bg-canvas font-semibold", c.novas > 0 && "font-semibold")}>
        <span className="min-w-0 flex-1 truncate">{c.label ?? c.nome}</span>
        {c.abertos > 0 && <span className="text-xs font-normal text-ink-muted">{c.abertos} em aberto</span>}
        {c.novas > 0 && <span aria-label={`${c.novas} novas`} className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-coral-600 px-1 text-xs font-semibold text-white">{c.novas > 99 ? "99+" : c.novas}</span>}
      </button>
    </li>);
  return (
    <div className="page py-6">
      <div className={cn(canal && "hidden lg:block")}><PageHeader title="Conversa da equipe" subtitle="Só a equipe lê. Cada cliente tem uma conversa, e todo pedido tem dono e prazo." /></div>
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
        <nav aria-label="Conversas" className={cn("space-y-4 rounded-xl bg-surface p-3 shadow-card lg:max-h-[calc(100dvh-220px)] lg:overflow-y-auto", canal && "hidden lg:block")}>
          <button type="button" onClick={() => setParams({})} aria-current={!canal ? "true" : undefined} className={cn("flex min-h-11 w-full items-center rounded-lg px-3 text-left text-[15px] font-semibold hover:bg-canvas", !canal && "bg-canvas")}><span className="flex-1">Pedidos</span><span className={cn("text-xs", mim.length ? "text-ink" : "text-ink-muted")}>{mim.length} com você</span></button>
          <ul>{assuntos.map(item)}</ul>
          <div>
            <Input aria-label="Buscar cliente" placeholder="Buscar cliente" value={busca} onChange={(e) => setBusca(e.target.value)} className="mb-2" />
            <ul>{achados.map(item)}</ul>
            {!achados.length && <p className="px-3 py-2 text-sm text-ink-muted">{busca ? "Nenhum cliente com esse nome." : "Nenhum cliente na sua carteira."}</p>}
          </div>
        </nav>
        {canal ? (
          <section>
            <div className="mb-2 flex items-center gap-2">
              <button type="button" onClick={() => setParams({})} className="inline-flex h-11 items-center gap-1 text-[15px] font-medium text-brand-600 lg:hidden"><ChevronLeft className="h-4 w-4" />Conversas</button>
              <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">{aberto?.label ?? aberto?.nome}</h2>
              {aberto?.nome && <Link to={`/clientes/${canal}`} className="text-sm font-medium text-brand-600 hover:underline">Ver ficha</Link>}
            </div>
            {aberto?.dica && <p className="mb-2 text-sm text-ink-muted">{aberto.dica}</p>}
            <ConversaEquipe key={canal} canal={canal} className="h-[calc(100dvh-290px)] min-h-[420px]" />
          </section>
        ) : (
          <section className="order-first space-y-3 lg:order-none">
            <Tabs value={aba} onChange={setAba} items={[{ value: "mim", label: "Com você", count: mim.length }, { value: "pedi", label: "Você pediu", count: pedi.length }, { value: "venceu", label: gestao ? "Vencidos da equipe" : "Vencidos", count: vencidos.length }]} />
            {lista.map((m) => <div key={m.id} className="rounded-xl bg-surface shadow-card"><Mensagem m={m} eu={eu} gestao={gestao} admin={me.isAdmin} comCanal /><Link to={`/canais?c=${m.cliente_id ?? m.assunto}`} className="inline-block px-3 py-2 text-sm font-medium text-brand-600 hover:underline">Abrir a conversa</Link></div>)}
            {!lista.length && <p className="rounded-xl bg-surface p-6 text-[15px] text-ink-muted shadow-card">{{ mim: "Nada esperando por você. Para pedir algo a alguém, abra a conversa do cliente e escolha Pedido.", pedi: "Você não tem pedidos em aberto.", venceu: "Nenhum pedido vencido." }[aba]}</p>}
            <details className="rounded-xl bg-surface p-4 shadow-card">
              <summary className="cursor-pointer text-[15px] font-semibold">Onde falar o quê</summary>
              <dl className="mt-3 divide-y divide-line">{C.GUIA.map((g) => <div key={g.quando} className="grid gap-x-4 py-2 text-[15px] sm:grid-cols-2"><dt className="font-medium">{g.quando}</dt><dd className="text-ink-muted">{g.onde}</dd></div>)}</dl>
            </details>
          </section>
        )}
      </div>
    </div>
  );
}
