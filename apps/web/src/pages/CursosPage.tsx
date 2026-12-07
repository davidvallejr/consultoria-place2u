/** Aulas e cursos (equipe): lista de cursos com capa, quantas aulas e se está publicado. */
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { GraduationCap, Plus } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { Badge, Button, Empty, Input, LoadError, PageHeader, Spinner } from "@/components/ui";
import { EscolaEditor } from "@/components/EscolaEditor";

export interface CursoResumo { id: string; titulo: string; descricao: string | null; capa_url: string | null; publicado: boolean; incluso_no_contrato: boolean; modulos: number; aulas: number; avulsos: number }

export default function CursosPage() {
  const me = useMe();
  const nav = useNavigate();
  const q = useQuery({ queryKey: ["cursos"], queryFn: () => api.get<{ items: CursoResumo[] }>("/api/cursos") });
  const [titulo, setTitulo] = useState("");
  const gestao = !!me.data && (me.data.isAdmin || me.data.papel === "head");
  const podeCriar = gestao || (me.data?.coordena?.length ?? 0) > 0;
  const criar = useMutation({ mutationFn: () => api.post<{ id: string }>("/api/cursos", { titulo: titulo.trim() }), onSuccess: (r) => nav(`/cursos/${r.id}`), onError: (e) => toast.error((e as Error).message) });
  return (
    <div className="page py-6">
      <PageHeader title="Aulas e cursos" subtitle="Cursos montados com os treinos da biblioteca: vídeo com capa, passo a passo e checklist. Publicado e incluso, todo cliente com contrato ativo vê; ou libere avulso (a venda)."
        actions={podeCriar && <div className="flex gap-2"><Input value={titulo} onChange={(e) => setTitulo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && titulo.trim().length > 1 && criar.mutate()} placeholder="Nome do novo curso" className="h-10 w-56" /><Button loading={criar.isPending} disabled={titulo.trim().length < 2} onClick={() => criar.mutate()}><Plus className="h-4 w-4" />Criar curso</Button></div>} />
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner /> : !q.data.items.length ? <Empty icon={GraduationCap} title="Nenhum curso ainda">Crie o primeiro curso e monte os módulos com os treinos da biblioteca.</Empty> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {q.data.items.map((k) => (
            <Link key={k.id} to={`/cursos/${k.id}`} className="card flex flex-col overflow-hidden transition hover:shadow-soft">
              {k.capa_url ? <img src={k.capa_url} alt="" className="aspect-video w-full object-cover" /> : <div className="flex aspect-video w-full items-center justify-center bg-canvas"><GraduationCap className="h-10 w-10 text-ink-soft" /></div>}
              <div className="space-y-1.5 p-4">
                <p className="font-semibold">{k.titulo}</p>
                {k.descricao && <p className="line-clamp-2 text-sm text-ink-muted">{k.descricao}</p>}
                <div className="flex flex-wrap gap-1 text-[11px]"><Badge tone={k.publicado ? "bg-emerald-950/50 text-emerald-300 ring-emerald-900" : undefined}>{k.publicado ? "publicado" : "rascunho"}</Badge>{k.incluso_no_contrato && <Badge>incluso no contrato</Badge>}<span className="ml-auto text-ink-soft">{k.modulos} módulos · {k.aulas} aulas{k.avulsos ? ` · ${k.avulsos} avulsos` : ""}</span></div>
              </div>
            </Link>
          ))}
        </div>
      )}
      {gestao && <div className="mt-8"><EscolaEditor /></div>}
    </div>
  );
}
