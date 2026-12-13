/** O progresso visto de cima: o consultor vê os clientes dele; a gestão vê cada consultor e os clientes de cada um. */
import "./jogo.css";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { api } from "@/lib/api";
import { dayMonth } from "@/lib/format";
import { LoadError, Spinner } from "@/components/ui";
import { Estrelas } from "@/components/Avaliar";
import { Tabela } from "@/components/Tabela";
import { Heroi } from "./Heroi";
import { BarraForca, Medalhas } from "./Pecas";
import type { ClienteP, ConsultorP } from "./tipos";

const ESTRATEGIA: Record<string, string> = { montando: "não conferida", pedida: "aguardando", validada: "conferida" };
const Barra = ({ feitas, total }: { feitas: number; total: number }) => <span aria-hidden className="mt-1 block h-1 w-24 overflow-hidden rounded-full bg-ink/10"><span className="block h-full rounded-full bg-brand-600" style={{ width: `${total ? (100 * feitas) / total : 0}%` }} /></span>;
const peso = (c: ClienteP) => (c.parado ? 0 : c.semana && c.semana.nota <= 3 ? 1 : c.atrasadas ? 2 : !c.tem_personagem ? 3 : 4);

export function ClientesEmJogo({ itens, erro, tentar, comConsultor }: { itens: ClienteP[] | undefined; erro?: unknown; tentar?: () => void; comConsultor?: boolean }) {
  return (
    <Tabela nome="Progresso dos clientes" itens={itens && [...itens].sort((a, b) => peso(a) - peso(b) || a.nome.localeCompare(b.nome))} chave={(c) => c.contrato_id} texto={(c) => `${c.nome} ${c.consultor} ${c.etapa}`} placeholder="Buscar cliente" link={(c) => `/trilhas/${c.contrato_id}`} erro={erro} tentar={tentar} vazio="Nenhum cliente ativo por aqui."
      colunas={[
        { t: "Cliente", v: (c) => <span className="flex items-center gap-2.5"><Heroi avatar={c.avatar} forma={c.forma} pecas={c.pecas} className="h-11 w-9 shrink-0" /><span className="min-w-0"><span className="block">{c.nome}</span><span className="block text-xs font-normal text-ink-muted">{c.tem_personagem ? c.titulo : "trilha por montar"}</span></span></span>, ord: (c) => c.nome },
        ...(comConsultor ? [{ t: "Consultor", v: (c: ClienteP) => c.consultor, ord: (c: ClienteP) => c.consultor, a: "lg" as const }] : []),
        { t: "Etapa", v: (c) => <>{c.etapa}<span className="block text-xs text-ink-muted">{c.etapa_total ? `${c.etapa_feitas} de ${c.etapa_total}` : "sem missões"}</span><Barra feitas={c.etapa_feitas} total={c.etapa_total} /></>, ord: (c) => c.pct },
        { t: "Trilha", v: (c) => (c.total ? `${c.pct}%` : "—"), ord: (c) => c.pct, a: "md", direita: true },
        { t: "Competências", v: (c) => <>{c.praticando} de 12 em prática<span className="block text-xs text-ink-muted">{c.dominadas} {c.dominadas === 1 ? "dominada" : "dominadas"}{c.treinando ? `, quer ${c.treinando.toLowerCase()}` : ""}</span></>, ord: (c) => c.praticando + c.dominadas, a: "md" },
        { t: "Última missão", v: (c) => <>{c.ultima_missao ? dayMonth(c.ultima_missao) : "nenhuma"}{c.parado && <span className="ml-1.5 font-semibold text-coral-700">parado</span>}</>, ord: (c) => c.ultima_missao, a: "sm" },
        { t: "Atrasadas", v: (c) => (c.atrasadas ? <span className="font-semibold text-coral-700">{c.atrasadas}</span> : "—"), ord: (c) => c.atrasadas, a: "md", direita: true },
        { t: "Semana", v: (c) => (c.semana ? <span title={c.semana.comentario ?? undefined}><Estrelas nota={c.semana.nota} /></span> : "—"), ord: (c) => c.semana?.nota, a: "md" },
        { t: "Estratégia", v: (c) => (c.validacao ? <>{ESTRATEGIA[c.validacao]}{c.apoio && <span className="block text-xs text-ink-muted">{c.apoio.split(" ")[0]}</span>}</> : "—"), ord: (c) => c.validacao, a: "lg" },
      ]} />
  );
}
function Placar({ p, meu }: { p: ConsultorP; meu?: boolean }) {
  return (
    <section className="card mb-4 grid gap-6 p-5 lg:grid-cols-[auto_minmax(0,1fr)]">
      <div className="flex min-w-0 items-center gap-4"><Heroi forma={p.forma} pecas={[{ id: "armadura", nivel: 1 }, { id: "lanterna", nivel: Math.min(3, p.forma) }, { id: "bussola", nivel: 1 }]} className="h-28 w-[88px] shrink-0 sm:h-32 sm:w-28" />
        <div className="min-w-0 flex-1 lg:w-60"><p className="text-lg font-semibold">{meu ? p.titulo : p.nome}, nível {p.nivel}</p><p className="mb-3 text-sm text-ink-muted">{meu ? "Você cresce quando os seus clientes evoluem como empresários." : p.titulo}</p><BarraForca jogo={p} />
          <p className="mt-3 text-sm text-ink-muted">{p.missoes_30} {p.missoes_30 === 1 ? "missão concluída" : "missões concluídas"} em 30 dias, {p.parados} {p.parados === 1 ? "cliente parado" : "clientes parados"}.</p></div></div>
      <Medalhas medalhas={p.medalhas} className="!grid-cols-2 sm:!grid-cols-3 xl:!grid-cols-6" />
    </section>
  );
}
export function MeuProgresso() {
  const q = useQuery({ queryKey: ["progresso", "meu"], queryFn: () => api.get<{ clientes: ClienteP[]; eu: ConsultorP | null }>("/api/jogo/meus") });
  return <>{q.data?.eu && <Placar p={q.data.eu} meu />}<ClientesEmJogo itens={q.data?.clientes} erro={q.error} tentar={() => q.refetch()} /></>;
}
export function ProgressoDoTime() {
  const q = useQuery({ queryKey: ["progresso", "time"], queryFn: () => api.get<{ clientes: ClienteP[]; consultores: ConsultorP[] }>("/api/jogo/time") }), [aberto, setAberto] = useState<string | null>(null);
  if (q.error) return <LoadError error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <div className="flex h-40 items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  const p = q.data.consultores.find((x) => x.id === aberto);
  if (p) return <div><button type="button" className="mb-3 inline-flex min-h-11 items-center gap-1 text-[15px] font-medium text-brand-600 hover:underline" onClick={() => setAberto(null)}><ChevronLeft className="h-4 w-4" />Todos os consultores</button><Placar p={p} /><ClientesEmJogo itens={q.data.clientes.filter((c) => c.consultor_id === p.id)} /></div>;
  return (
    <Tabela nome="Progresso dos consultores" itens={[...q.data.consultores].sort((a, b) => b.parados - a.parados || a.nome.localeCompare(b.nome))} chave={(x) => x.id} texto={(x) => x.nome} placeholder="Buscar consultor" aoAbrir={(x) => setAberto(x.id)} vazio="Nenhum consultor com cliente ativo."
      colunas={[
        { t: "Consultor", v: (x) => <span className="flex items-center gap-2.5"><Heroi forma={x.forma} pecas={[{ id: "lanterna", nivel: Math.min(3, x.forma) }]} className="h-11 w-9 shrink-0" /><span><span className="block">{x.nome}</span><span className="block text-xs font-normal text-ink-muted">nível {x.nivel}, {x.titulo}</span></span></span>, ord: (x) => x.nome },
        { t: "Clientes", v: (x) => x.clientes, ord: (x) => x.clientes, direita: true },
        { t: "Com personagem", v: (x) => `${x.com_personagem} de ${x.clientes}`, ord: (x) => x.com_personagem / x.clientes, a: "lg", direita: true },
        { t: "Missões em 30 dias", v: (x) => x.missoes_30, ord: (x) => x.missoes_30, a: "sm", direita: true },
        { t: "Etapas vencidas", v: (x) => x.etapas, ord: (x) => x.etapas, a: "md", direita: true },
        { t: "Parados", v: (x) => (x.parados ? <span className="font-semibold text-coral-700">{x.parados}</span> : "—"), ord: (x) => x.parados, direita: true },
        { t: "Semana dos clientes", v: (x) => (x.nota_semana == null ? "—" : x.nota_semana.toLocaleString("pt-BR")), ord: (x) => x.nota_semana, a: "md", direita: true },
        { t: "Estratégia conferida", v: (x) => `${x.validadas} de ${x.clientes}`, ord: (x) => x.validadas / x.clientes, a: "lg", direita: true },
      ]} />
  );
}
