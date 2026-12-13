/** Minhas aulas (/aprender): a equipe assiste as aulas com o vídeo medido; a gestão vê o andamento de cada pessoa (novatos). */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { plataformaDoCurso, trilhas as T, type SituacaoCurso } from "@place2u/domain";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { Tabela, achar } from "@/components/Tabela";
import { AulasFixas, Estante, type AulaFixa } from "@/components/Estante";
import { Badge, Card, Input, LoadError, PageHeader, Spinner } from "@/components/ui";
import { ContinuarAula, FiltroCursos, situacaoDe, type Continuar } from "@/components/FiltroCursos";
import { TabelaVideos, type Visto } from "@/components/VideosCliente";

interface Curso { id: string; titulo: string; descricao: string | null; capa_url: string | null; capa_vertical_url: string | null; publicado: boolean; secao: string | null; comecou: boolean; progresso: { feitas: number; total: number; pct: number } }
interface Pessoa { id: string; nome: string; papel: string; cargo: string | null; aulas_feitas: number; ultimo_acesso: string | null; trilhas: { total: number; concluidas: number; atrasadas: number; status: T.StatusTrilha | null } }
interface Trilha { id: string; titulo: string; obrigatorio: boolean; prazo: string | null; progresso: { feitas: number; total: number; pct: number }; status: T.StatusTrilha; certificado: string | null }
const TOM: Record<T.StatusTrilha, string> = { em_dia: "bg-surface text-ink-muted ring-line", atrasado: "bg-coral-950 text-coral-700 ring-coral-900", concluido: "bg-emerald-950/50 text-emerald-300 ring-emerald-900" };
const dm = (d: string) => d.split("-").reverse().join("/");

export default function AprenderPage() {
  const me = useMe();
  const gestao = !!(me.data?.isAdmin || me.data?.papel === "head");
  const q = useQuery({ queryKey: ["aprender"], queryFn: () => api.get<{ items: Curso[]; chaves: AulaFixa[]; favoritas: AulaFixa[]; continuar: Continuar | null }>("/api/aprender/cursos") });
  const minhas = useQuery({ queryKey: ["aprender-minhas"], queryFn: () => api.get<{ items: Trilha[] }>("/api/aprender/minhas") });
  const eq = useQuery({ queryKey: ["aprender-equipe"], enabled: gestao, queryFn: () => api.get<{ pessoas: Pessoa[]; videos: Visto[] }>("/api/aprender/equipe") });
  const [filtro, setFiltro] = useState<SituacaoCurso | null>(null), c = q.data?.continuar;
  const [busca, setBusca] = useState(""), daAula = (a: AulaFixa) => `/aprender/curso/${a.curso_id}?aula=${a.aula_id}`;
  const cursos = (q.data?.items ?? []).filter((k) => (!filtro || situacaoDe(k) === filtro) && (!busca.trim() || achar(`${k.titulo} ${k.descricao ?? ""} ${plataformaDoCurso(k)}`, busca)));
  return (
    <div className="page py-6">
      <PageHeader title="Minhas aulas" subtitle="A aula conclui com 85% do vídeo assistido." />
      {!!minhas.data?.items.length && (
        <section className="mb-8">
          <h2 className="mb-3 font-semibold">Para você fazer</h2>
          <Tabela nome="Para você fazer" itens={minhas.data.items} chave={(t) => t.id} link={(t) => `/aprender/curso/${t.id}`}
            colunas={[
              { t: "Aula", v: (t) => t.titulo, ord: (t) => t.titulo },
              { t: "Prazo", v: (t) => (t.prazo ? dm(t.prazo) : "—"), ord: (t) => t.prazo, a: "sm" },
              { t: "Visto", v: (t) => `${t.progresso.pct}%`, ord: (t) => t.progresso.pct, direita: true },
              { t: "Situação", v: (t) => <span className={t.status === "atrasado" ? "font-semibold text-coral-700" : undefined}>{T.STATUS_TRILHA[t.status]}{!t.obrigatorio && " · opcional"}</span>, ord: (t) => t.status },
            ]}
            acoes={(t) => t.certificado && <Link to={`/certificado/${t.certificado}`} className="text-sm font-semibold underline">Certificado</Link>} />
        </section>
      )}
      {c && <ContinuarAula c={c} para={`/aprender/curso/${c.curso_id}?aula=${c.aula_id}`} />}
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner /> : <>
        <AulasFixas titulo="Aulas-chave" texto="Comece por estas: são as que a gestão escolheu." aulas={q.data.chaves} para={daAula} />
        <AulasFixas titulo="Suas favoritas" aulas={q.data.favoritas} para={daAula} />
        <h2 className="text-xl font-semibold">Biblioteca</h2>
        <p className="mb-3 text-sm text-ink-muted">Todos os cursos, para você se desenvolver no seu ritmo.</p>
        <div className="mb-6 flex flex-wrap items-center gap-3"><Input type="search" aria-label="Buscar curso" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar curso" className="h-11 max-w-sm" /><FiltroCursos cursos={q.data.items} valor={filtro} onChange={setFiltro} /></div>
        {cursos.length ? <Estante cursos={cursos} para={(k) => `/aprender/curso/${k.id}`} /> : <p className="text-sm text-ink-muted">{q.data.items.length ? "Nenhum curso com esse nome ou situação." : "Nenhum curso publicado ainda."}</p>}
      </>}
      {gestao && eq.data && (
        <div className="mt-8 space-y-4">
          <Card className="p-5">
            <h2 className="mb-1 font-semibold">Andamento da equipe</h2>
            <p className="mb-3 text-xs text-ink-muted">Integração de novos parceiros: quem está assistindo e quantas aulas concluiu de verdade.</p>
            <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-sm">
              <thead><tr className="text-left text-xs text-ink-muted"><th className="py-1 font-medium">Pessoa</th><th className="font-medium">Trilhas do escopo</th><th className="font-medium">Aulas concluídas</th><th className="font-medium">Último vídeo</th></tr></thead>
              <tbody>{eq.data.pessoas.map((p) => <tr key={p.id} className="border-t border-line"><td className="py-2"><b>{p.nome}</b><span className="block text-[11px] text-ink-muted">{p.cargo ?? p.papel}</span></td><td>{p.trilhas.status ? <><Badge tone={TOM[p.trilhas.status]}>{T.STATUS_TRILHA[p.trilhas.status]}</Badge><span className="ml-2 text-xs tabular-nums text-ink-muted">{p.trilhas.concluidas}/{p.trilhas.total}{p.trilhas.atrasadas ? ` · ${p.trilhas.atrasadas} atrasada${p.trilhas.atrasadas > 1 ? "s" : ""}` : ""}</span></> : <span className="text-xs text-ink-soft">—</span>}</td><td className="tabular-nums">{p.aulas_feitas}</td><td className="text-xs text-ink-muted">{p.ultimo_acesso ? new Date(p.ultimo_acesso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "nunca"}</td></tr>)}</tbody>
            </table></div>
          </Card>
          <TabelaVideos items={eq.data.videos} titulo="Vídeos da equipe: quem assistiu" />
        </div>
      )}
    </div>
  );
}
