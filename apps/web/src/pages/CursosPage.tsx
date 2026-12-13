/** Aulas e cursos (equipe): lista de cursos com capa, quantas aulas e se está publicado. */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { plataformaDoCurso, porPlataforma } from "@place2u/domain";
import { api } from "@/lib/api";
import { podeTela, useMe } from "@/lib/session";
import { Link } from "react-router-dom";
import { Tabela } from "@/components/Tabela";
import { Button, Input, PageHeader } from "@/components/ui";
import { EscolaEditor } from "@/components/EscolaEditor";

export interface CursoResumo { id: string; titulo: string; descricao: string | null; capa_url: string | null; publicado: boolean; incluso_no_contrato: boolean; secao?: string | null; modulos: number; aulas: number; avulsos: number }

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
        actions={podeCriar && <div className="flex flex-wrap gap-2">{gestao && podeTela(me.data, "/portal-cursos") && <Link to="/portal-cursos?aba=cursos"><Button variant="outline">Divulgar e vender</Button></Link>}<Input value={titulo} onChange={(e) => setTitulo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && titulo.trim().length > 1 && criar.mutate()} placeholder="Nome do novo curso" className="h-10 w-56" /><Button loading={criar.isPending} disabled={titulo.trim().length < 2} onClick={() => criar.mutate()}><Plus className="h-4 w-4" />Criar curso</Button></div>} />
      <Tabela nome="Aulas e cursos" itens={q.data && porPlataforma(q.data.items).flatMap((g) => g.cursos)} chave={(k) => k.id} texto={(k) => `${k.titulo} ${k.descricao ?? ""} ${plataformaDoCurso(k)}`} placeholder="Buscar curso" link={(k) => `/cursos/${k.id}`} erro={q.error} tentar={() => q.refetch()} vazio="Nenhum curso ainda."
        colunas={[
          { t: "Curso", v: (k) => k.titulo, ord: (k) => k.titulo },
          { t: "Plataforma", v: plataformaDoCurso, ord: plataformaDoCurso, a: "sm", className: "text-ink-muted" },
          { t: "Aulas", v: (k) => k.aulas, ord: (k) => k.aulas, direita: true },
          { t: "Módulos", v: (k) => k.modulos, ord: (k) => k.modulos, a: "md", direita: true },
          { t: "Quem vê", v: (k) => (k.incluso_no_contrato ? "todo contrato ativo" : `${k.avulsos} avulso(s)`), ord: (k) => Number(k.incluso_no_contrato), a: "md" },
          { t: "Situação", v: (k) => (k.publicado ? "publicado" : "rascunho"), ord: (k) => Number(k.publicado), className: "text-ink-muted" },
        ]} />
      {gestao && <details className="mt-8"><summary className="cursor-pointer text-sm font-semibold text-ink-muted hover:text-ink">Configurar escola e certificado</summary><div className="mt-4"><EscolaEditor /></div></details>}
    </div>
  );
}
