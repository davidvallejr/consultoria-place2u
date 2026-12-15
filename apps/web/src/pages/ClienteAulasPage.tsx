/**
 * Aulas do cliente (/c/:token/aulas ou /meu/aulas): a área de estudo, separada do painel.
 *   continuar de onde parou → aulas-chave → cursos por plataforma → o que abre na próxima etapa
 */
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Lock, Play } from "lucide-react";
import { plataformaDoCurso, video as V, type SituacaoCurso } from "@place2u/domain";
import { ClienteShell } from "@/components/ClienteShell";
import { AulasFixas, Estante } from "@/components/Estante";
import { FiltroCursos, situacaoDe } from "@/components/FiltroCursos";
import { achar } from "@/components/Tabela";
import { cursosDoCliente, type CursoDoCliente, type ProximaEtapa } from "@/components/cliente/cursos";
import { Input, LoadError, Spinner } from "@/components/ui";
import { plural } from "@/lib/format";

export default function ClienteAulasPage() {
  const { token = "" } = useParams();
  const base = token ? `/api/public/c/${token}` : "/api/cliente", raiz = token ? `/c/${token}` : "/meu";
  const q = useQuery(cursosDoCliente(base));
  const [busca, setBusca] = useState(""), [filtro, setFiltro] = useState<SituacaoCurso | null>(null);
  const d = q.data, procurando = !!busca.trim() || !!filtro;
  const cursos = (d?.items ?? []).filter((k) => (!filtro || situacaoDe(k) === filtro) && (!busca.trim() || achar(`${k.titulo} ${k.descricao ?? ""} ${plataformaDoCurso(k)}`, busca)));
  return (
    <ClienteShell base={base} acoes={<Link to={raiz} className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink"><ArrowLeft className="h-4 w-4" />Meu painel</Link>}>
      <div className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-3">
        <h1 className="mr-auto text-[30px] font-semibold leading-tight sm:text-[38px]">Suas aulas</h1>
        {!!d?.items.length && <Input type="search" aria-label="Buscar curso" placeholder="Buscar curso" value={busca} onChange={(e) => setBusca(e.target.value)} className="h-11 w-full sm:w-72" />}
      </div>
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !d ? <div className="flex h-60 items-center justify-center"><Spinner className="h-7 w-7" /></div> : (
        <div className="space-y-9">
          {!procurando && <Destaque d={d} raiz={raiz} />}
          {!procurando && !!d.chaves.length && <div className="-mb-8"><AulasFixas titulo="Aulas-chave" texto="Sem tempo? Comece por estas." aulas={d.chaves} para={(a) => `${raiz}/curso/${a.curso_id}?aula=${a.aula_id}`} /></div>}
          {!!d.items.length && (
            <section id="cursos" aria-label="Cursos" className="scroll-mt-24">
              <h2 className="titulo mb-3">Cursos</h2>
              <FiltroCursos cursos={d.items} valor={filtro} onChange={setFiltro} className="mb-6" />
              {cursos.length ? <Estante cursos={cursos} para={(k) => `${raiz}/curso/${k.id}`} /> : <p className="text-ink-muted">Nenhum curso encontrado. Tente outra palavra ou escolha “Todos”.</p>}
            </section>
          )}
          {d.proximos && !procurando && <Proxima p={d.proximos} raiz={raiz} />}
          {!d.items.length && !d.proximos && <p className="text-ink-muted">Ainda não há aulas liberadas para você. Quando o seu consultor liberar, elas aparecem aqui.</p>}
        </div>
      )}
    </ClienteShell>
  );
}

/** uma decisão só no topo: continuar a aula parada ou, para quem ainda não começou, abrir o primeiro curso */
function Destaque({ d, raiz }: { d: { items: CursoDoCliente[]; continuar: { curso_id: string; aula_id: string; titulo: string; posicao_s: number } | null }; raiz: string }) {
  const c = d.continuar, k = c ? d.items.find((x) => x.id === c.curso_id) : d.items.find((x) => situacaoDe(x) === "pendente" && x.progresso.total > 0);
  if (!k) return null;
  return (
    <section className="vitrine abrir grid sm:grid-cols-[1fr_minmax(0,42%)]" id="continuar" {...(c ? { "data-continuar": true } : {})}>
      <div className="flex flex-col items-start justify-center gap-4 p-6 sm:p-9">
        <div><p className="text-sm text-ink-muted">{c ? `Continue de onde parou${c.posicao_s > 5 ? `, em ${V.mmss(c.posicao_s)}` : ""}` : "Comece por aqui"}</p>
          <h2 className="mt-1 text-[26px] font-semibold leading-tight sm:text-[32px]">{c ? c.titulo : k.titulo}</h2>
          {c ? <p className="mt-1 text-ink-muted">{k.titulo}</p> : k.descricao && <p className="mt-2 line-clamp-3 text-ink-muted">{k.descricao}</p>}</div>
        <div className="w-full max-w-sm"><div className="h-1.5 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-[var(--escola)]" style={{ width: `${k.progresso.pct}%` }} /></div><p className="mt-1.5 text-sm tabular-nums text-ink-muted">{k.progresso.feitas} de {plural(k.progresso.total, "aula", "aulas")}</p></div>
        <Link to={`${raiz}/curso/${k.id}${c ? `?aula=${c.aula_id}` : ""}`} className="btn-principal inline-flex min-h-12 items-center gap-2 rounded-full px-6 font-semibold"><Play aria-hidden className="h-4 w-4 fill-current" />{c ? "Continuar aula" : "Começar curso"}</Link>
      </div>
      {k.capa_url && <img src={k.capa_url} alt="" className="order-first aspect-video h-full w-full object-cover sm:order-none sm:aspect-auto sm:min-h-72" />}
    </section>
  );
}

/** o que ainda vai abrir fica à vista, com o que falta para abrir */
function Proxima({ p, raiz }: { p: ProximaEtapa; raiz: string }) {
  return (
    <section className="secao flex flex-wrap items-center gap-4" id="proxima-etapa">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-canvas"><Lock aria-hidden className="h-5 w-5 text-ink-muted" /></span>
      <div className="min-w-0 flex-1 basis-60"><h2 className="text-lg font-semibold">{p.cursos === 1 ? "Mais 1 curso abre" : `Mais ${p.cursos} cursos abrem`} na etapa {p.label}</h2>
        <p className="text-ink-muted">{p.faltam ? `Para abrir, conclua ${p.faltam === 1 ? "a tarefa que falta" : `as ${p.faltam} tarefas que faltam`} na sua jornada.` : "Abre quando o seu contrato chegar nessa etapa."}</p></div>
      {!!p.faltam && <Link to={raiz} className="btn-leve inline-flex min-h-11 items-center rounded-full px-5 font-semibold">Ver minha jornada</Link>}
    </section>
  );
}
