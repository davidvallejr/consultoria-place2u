/**
 * Configurações › Permissões e usuários (diretoria): a tabela perfil × área (packages/domain/src/permissoes.ts),
 * as pessoas de cada perfil (trocar perfil, desativar, "ver como") e os logins que faltam para equipe e prestadores.
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Eye, KeyRound } from "lucide-react";
import { permissoes as PM } from "@place2u/domain";
import { api } from "@/lib/api";
import { useMe, type Papel } from "@/lib/session";
import { fullDate } from "@/lib/format";
import { Avatar, Badge, Button, Card, LoadError, PageHeader, SectionTitle, Select, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";

interface Usuario { id: string; nome: string; email: string; papel: Papel; ativo: boolean; ultimo_login: string | null; cargo: string | null }
interface SemLogin { origem: "equipe" | "pj"; id: string; nome: string; email: string | null; detalhe: string | null }
const COR: Record<PM.Nivel, string> = {
  gerir: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300",
  ver: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  carteira: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  proprio: "bg-surface text-ink-muted",
};

export default function PermissoesPage() {
  const me = useMe();
  const qc = useQueryClient();
  const nav = useNavigate();
  const q = useQuery({ queryKey: ["permissoes"], queryFn: () => api.get<{ usuarios: Usuario[]; sem_login: SemLogin[] }>("/api/permissoes") });
  const ok = () => qc.invalidateQueries({ queryKey: ["permissoes"] });
  const mudar = useMutation({ mutationFn: (b: { id: string; papel?: Papel; ativo?: boolean }) => api.patch(`/api/permissoes/usuarios/${b.id}`, { papel: b.papel, ativo: b.ativo }), onSuccess: () => { toast.success("Permissão salva."); ok(); }, onError: (e) => toast.error((e as Error).message) });
  const criar = useMutation({ mutationFn: () => api.post<{ criados: number; sem_email: number }>("/api/permissoes/criar-logins", {}), onSuccess: (r) => { toast.success(`${r.criados} login(s) criado(s).${r.sem_email ? ` ${r.sem_email} sem e-mail no cadastro.` : ""}`); ok(); }, onError: (e) => toast.error((e as Error).message) });
  const verComo = useMutation({ mutationFn: (id: string) => api.post("/api/ver-como", { usuarioId: id }), onSuccess: () => { qc.clear(); nav("/hoje"); }, onError: (e) => toast.error((e as Error).message) });

  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data) return <div className="flex h-[40vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  const { usuarios, sem_login } = q.data;
  const doPerfil = (p: Papel) => usuarios.filter((u) => u.papel === p);

  return (
    <div className="page py-6">
      <PageHeader title="Permissões e usuários" subtitle="O que cada perfil vê e altera, quem está em cada perfil e quem ainda não tem login." />

      <Card className="mb-6 overflow-x-auto p-5">
        <SectionTitle title="Tabela de permissões" subtitle="Cada linha é uma área do painel. A trava vale no menu e na API: quem não tem a área não vê a tela e não consegue o dado." />
        <table className="w-full min-w-[900px] text-sm">
          <thead><tr className="text-left text-ink-muted">
            <th className="py-2 pr-3 font-medium">Área</th>
            {PM.PERFIS.map((p) => <th key={p.value} className="px-2 py-2 font-medium">{p.label}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-line">
            {PM.AREAS.map((a) => (
              <tr key={a.id}>
                <td className="py-2 pr-3 font-medium">{a.label}</td>
                {PM.PERFIS.map((p) => { const n = PM.nivel(p.value, a.id); return (
                  <td key={p.value} className="px-2 py-2">{n ? <span className={cn("inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold", COR[n])}>{PM.NIVEL_TXT[n]}</span> : <span className="text-ink-soft">—</span>}</td>
                ); })}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {sem_login.length > 0 && (
        <Card className="mb-6 p-5">
          <SectionTitle title={`${sem_login.length} pessoa(s) sem login`} subtitle="Todo prestador precisa do próprio usuário. O login sai sem senha: a pessoa entra com o Google ou com o código no WhatsApp do cadastro. Equipe entra como consultor/analista; PJ avulso só vê as próprias notas."
            action={<Button onClick={() => criar.mutate()} loading={criar.isPending}><KeyRound className="h-4 w-4" />Criar os logins</Button>} />
          <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {sem_login.map((p) => <li key={p.origem + p.id} className="flex items-center gap-2 py-1"><Badge tone={p.origem === "pj" ? "bg-amber-500/15 text-amber-700 ring-amber-500/30" : "bg-surface text-ink-muted ring-line"}>{p.origem === "pj" ? "PJ avulso" : "Equipe"}</Badge><span className="truncate font-medium">{p.nome}</span><span className="truncate text-ink-muted">{p.email ?? "sem e-mail: complete o cadastro"}</span></li>)}
          </ul>
        </Card>
      )}

      <div className="space-y-4">
        {PM.PERFIS.map((p) => { const lista = doPerfil(p.value); return (
          <Card key={p.value} className="p-5">
            <SectionTitle title={`${p.label} · ${lista.length}`} subtitle={p.foco} />
            {lista.length === 0 ? <p className="text-sm text-ink-muted">Ninguém neste perfil.</p> : (
              <ul className="divide-y divide-line">
                {lista.map((u) => { const eu = u.id === me.data?.id; return (
                  <li key={u.id} className={cn("flex flex-wrap items-center gap-3 py-2.5", !u.ativo && "opacity-50")}>
                    <Avatar name={u.nome} className="h-8 w-8 text-xs" />
                    <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{u.nome}{!u.ativo && " · desativado"}</div><div className="truncate text-xs text-ink-muted">{u.email}{u.cargo ? ` · ${u.cargo}` : ""} · {u.ultimo_login ? `último acesso ${fullDate(u.ultimo_login)}` : "nunca entrou"}</div></div>
                    <Select value={u.papel} disabled={eu} onChange={(e) => mudar.mutate({ id: u.id, papel: e.target.value as Papel })} className="h-9 w-52 text-sm" aria-label={`Perfil de ${u.nome}`}>
                      {PM.PERFIS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
                    </Select>
                    {!eu && <Button size="sm" variant="ghost" onClick={() => mudar.mutate({ id: u.id, ativo: !u.ativo })}>{u.ativo ? "Desativar" : "Reativar"}</Button>}
                    {!eu && u.ativo && <Button size="sm" variant="outline" onClick={() => verComo.mutate(u.id)} title="Abre o painel como esta pessoa vê, só leitura"><Eye className="h-4 w-4" />Ver como</Button>}
                  </li>
                ); })}
              </ul>
            )}
          </Card>
        ); })}
      </div>
    </div>
  );
}
