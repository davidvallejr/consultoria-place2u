/** Minhas aulas (/aprender): a equipe assiste as aulas com o vídeo medido; a gestão vê o andamento de cada pessoa (novatos). */
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { GraduationCap } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { Card, LoadError, PageHeader, Spinner } from "@/components/ui";
import { TabelaVideos, type Visto } from "@/components/VideosCliente";

interface Curso { id: string; titulo: string; descricao: string | null; capa_url: string | null; publicado: boolean; progresso: { feitas: number; total: number; pct: number } }
interface Pessoa { id: string; nome: string; papel: string; cargo: string | null; aulas_feitas: number; ultimo_acesso: string | null }

export default function AprenderPage() {
  const me = useMe();
  const gestao = !!(me.data?.isAdmin || me.data?.papel === "head");
  const q = useQuery({ queryKey: ["aprender"], queryFn: () => api.get<{ items: Curso[] }>("/api/aprender/cursos") });
  const eq = useQuery({ queryKey: ["aprender-equipe"], enabled: gestao, queryFn: () => api.get<{ pessoas: Pessoa[]; videos: Visto[] }>("/api/aprender/equipe") });
  return (
    <div className="page py-6">
      <PageHeader title="Minhas aulas" subtitle="As mesmas aulas dos clientes. O vídeo conta só o que for assistido: sem pular, até 1,5x, e a aula só conclui com 85% visto." />
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner /> : !q.data.items.length ? <p className="text-sm text-ink-muted">Nenhum curso publicado ainda.</p> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{q.data.items.map((k) => (
          <Link key={k.id} to={`/aprender/curso/${k.id}`} className="card overflow-hidden transition hover:shadow-pop">
            {k.capa_url ? <img src={k.capa_url} alt="" className="aspect-video w-full object-cover" /> : <div className="flex aspect-video items-center justify-center bg-canvas"><GraduationCap className="h-10 w-10 text-ink-soft" /></div>}
            <div className="p-4"><p className="font-semibold">{k.titulo}{!k.publicado && <span className="ml-2 text-xs font-normal text-amber-300">rascunho</span>}</p>
              <div className="mt-2 flex items-center gap-2 text-xs text-ink-muted"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${k.progresso.pct}%` }} /></div>{k.progresso.feitas}/{k.progresso.total}</div></div>
          </Link>))}
        </div>
      )}
      {gestao && eq.data && (
        <div className="mt-8 space-y-4">
          <Card className="p-5">
            <h2 className="mb-1 font-semibold">Andamento da equipe</h2>
            <p className="mb-3 text-xs text-ink-muted">Para treinar novatos: quem está assistindo e quantas aulas concluiu de verdade.</p>
            <div className="overflow-x-auto"><table className="w-full min-w-[480px] text-sm">
              <thead><tr className="text-left text-xs text-ink-muted"><th className="py-1 font-medium">Pessoa</th><th className="font-medium">Aulas concluídas</th><th className="font-medium">Último vídeo</th></tr></thead>
              <tbody>{eq.data.pessoas.map((p) => <tr key={p.id} className="border-t border-line"><td className="py-2"><b>{p.nome}</b><span className="block text-[11px] text-ink-muted">{p.cargo ?? p.papel}</span></td><td className="tabular-nums">{p.aulas_feitas}</td><td className="text-xs text-ink-muted">{p.ultimo_acesso ? new Date(p.ultimo_acesso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "nunca"}</td></tr>)}</tbody>
            </table></div>
          </Card>
          <TabelaVideos items={eq.data.videos} titulo="Vídeos da equipe: quem assistiu" />
        </div>
      )}
    </div>
  );
}
