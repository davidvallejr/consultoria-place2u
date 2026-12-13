/**
 * Configurações › Permissões e usuários (diretoria): a tabela perfil × área (packages/domain/src/permissoes.ts),
 * as pessoas de cada perfil (trocar perfil, desativar, "ver como") e os logins que faltam para equipe e prestadores.
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Eye, KeyRound } from "lucide-react";
import { permissoes as PM, tiposUsuario as TU } from "@place2u/domain";
import { usePedidosAcesso } from "@/lib/pedidos-acesso";
import { PedidoAcesso } from "@/components/PedidoAcesso";
import { CadastroEquipe } from "@/components/CadastroEquipe";
import { QuemFalta } from "@/components/QuemFalta";
import { TelasPorTipo, type TelasDosTipos } from "@/components/TelasPorTipo";
import { api } from "@/lib/api";
import { useMe, type Papel } from "@/lib/session";
import { Avatar, Badge, Button, Card, LoadError, PageHeader, SectionTitle, Select, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";

interface Usuario { id: string; nome: string; email: string; papel: Papel; ativo: boolean; ultimo_login: string | null; cargo: string | null; tipo: TU.TipoUsuario; tipo_uso: TU.TipoUsuario | null; contratos: number; agenda: boolean; financas: boolean; ve_pagamentos: boolean | null }
interface SemLogin { origem: "equipe" | "pj"; id: string; nome: string; email: string | null; detalhe: string | null }
const COR: Record<PM.Nivel, string> = {
  gerir: "bg-emerald-500/15 text-emerald-400 dark:text-emerald-300",
  ver: "bg-sky-500/15 text-sky-300 dark:text-sky-300",
  carteira: "bg-amber-500/15 text-amber-300 dark:text-amber-300",
  proprio: "bg-surface text-ink-muted",
};

export default function PermissoesPage() {
  const me = useMe();
  const qc = useQueryClient();
  const nav = useNavigate();
  const q = useQuery({ queryKey: ["permissoes"], queryFn: () => api.get<{ usuarios: Usuario[]; sem_login: SemLogin[]; telas: TelasDosTipos }>("/api/permissoes") });
  const { pedidos } = usePedidosAcesso();
  const ok = () => qc.invalidateQueries({ queryKey: ["permissoes"] });
  const mudar = useMutation({ mutationFn: ({ id, ...b }: { id: string; papel?: Papel; ativo?: boolean; tipo_uso?: TU.TipoUsuario | null; financas?: boolean; ve_pagamentos?: boolean | null }) => api.patch(`/api/permissoes/usuarios/${id}`, b), onSuccess: () => { toast.success("Permissão salva."); ok(); }, onError: (e) => toast.error((e as Error).message) });
  const criar = useMutation({ mutationFn: () => api.post<{ criados: number; sem_email: number }>("/api/permissoes/criar-logins", {}), onSuccess: (r) => { toast.success(`${r.criados} login(s) criado(s).${r.sem_email ? ` ${r.sem_email} sem e-mail no cadastro.` : ""}`); ok(); }, onError: (e) => toast.error((e as Error).message) });
  const verComo = useMutation({ mutationFn: (id: string) => api.post("/api/ver-como", { usuarioId: id }), onSuccess: () => { qc.clear(); nav("/hoje"); }, onError: (e) => toast.error((e as Error).message) });

  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data) return <div className="flex h-[40vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  const { usuarios, sem_login, telas } = q.data;
  const pessoas: Partial<Record<TU.TipoUsuario, number>> = {};
  for (const u of usuarios) if (u.ativo && u.papel !== "prestador" && u.papel !== "closer") pessoas[u.tipo] = (pessoas[u.tipo] ?? 0) + 1;
  // um tipo de head só funciona com o perfil de acesso Head (é ele que abre os dados além da carteira): troca os dois juntos, avisando
  const trocarTipo = (u: Usuario, tipo: TU.TipoUsuario | null) => {
    const t = TU.TIPOS_USUARIO.find((x) => x.id === tipo);
    if (t?.papel === "head" && u.papel !== "head") { if (confirm(`${u.nome} passa a ser ${t.label}, com o perfil de acesso Head: deixa de ver só a própria carteira e alcança os dados da área. Confirmar?`)) mudar.mutate({ id: u.id, papel: "head", tipo_uso: t.id }); }
    else if (t && t.papel !== "head" && u.papel === "head") { if (confirm(`${u.nome} deixa de ser Head e passa a ${t.label}, com o alcance de dados desse perfil. Confirmar?`)) mudar.mutate({ id: u.id, papel: t.papel, tipo_uso: t.id }); }
    else mudar.mutate({ id: u.id, tipo_uso: tipo });
  };
  const doPerfil = (p: Papel) => usuarios.filter((u) => u.papel === p);

  return (
    <div className="page py-6">
      <PageHeader title="Permissões e usuários" subtitle="O que cada tipo de usuário vê, quem é de cada tipo e quem ainda não tem login." />

      <CadastroEquipe />
      <QuemFalta usuarios={usuarios} />

      <TelasPorTipo telas={telas} pessoas={pessoas} />

      <details className="card mb-6 p-5">
        <summary className="cursor-pointer font-semibold">Alcance de cada perfil de acesso</summary>
        <p className="mb-3 mt-1 text-sm text-ink-muted">O perfil de acesso define até onde vão os dados (só a carteira, tudo, só o próprio). Ele é fixo; o tipo de usuário, acima, restringe as telas dentro dele.</p>
        <div className="overflow-x-auto">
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
        </div>
      </details>

      {sem_login.length > 0 && (
        <Card className="mb-6 p-5">
          <SectionTitle title={`${sem_login.length} pessoa(s) sem login`} subtitle="Todo prestador precisa do próprio usuário. O login sai sem senha: a pessoa entra com o Google ou com o código no WhatsApp do cadastro. Equipe entra como consultor/analista; PJ avulso só vê as próprias notas."
            action={<Button onClick={() => criar.mutate()} loading={criar.isPending}><KeyRound className="h-4 w-4" />Criar os logins</Button>} />
          <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {sem_login.map((p) => <li key={p.origem + p.id} className="flex items-center gap-2 py-1"><Badge tone={p.origem === "pj" ? "bg-amber-500/15 text-amber-300 ring-amber-500/30" : "bg-surface text-ink-muted ring-line"}>{p.origem === "pj" ? "PJ avulso" : "Equipe"}</Badge><span className="truncate font-medium">{p.nome}</span><span className="truncate text-ink-muted">{p.email ?? "sem e-mail: complete o cadastro"}</span></li>)}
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
                    <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{u.nome}{!u.ativo && " · desativado"}</div><div className="truncate text-xs text-ink-muted">{u.email}{u.cargo ? ` · ${u.cargo}` : ""} · {u.ultimo_login ? `último acesso ${new Date(u.ultimo_login).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}` : "nunca entrou"}</div></div>
                    <Select value={u.papel} disabled={eu} onChange={(e) => mudar.mutate({ id: u.id, papel: e.target.value as Papel })} className="h-9 w-52 text-sm" title="Perfil de acesso" aria-label={`Perfil de ${u.nome}`}>
                      {PM.PERFIS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
                    </Select>
                    {u.papel !== "admin" && u.papel !== "prestador" && u.papel !== "closer" && (
                      <Select value={u.tipo_uso ?? ""} onChange={(e) => trocarTipo(u, (e.target.value || null) as TU.TipoUsuario | null)} className="h-9 w-56 text-sm" aria-label={`Tipo de usuário de ${u.nome}`}>
                        <option value="">{u.tipo_uso ? "Automático, pelo cargo" : `Pelo cargo: ${TU.tipoTxt(u.tipo)}`}</option>
                        {TU.TIPOS_USUARIO.filter((t) => t.id !== "diretoria").map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                      </Select>
                    )}
                    {!eu && <Button size="sm" variant="ghost" onClick={() => mudar.mutate({ id: u.id, ativo: !u.ativo })}>{u.ativo ? "Desativar" : "Reativar"}</Button>}
                    {!eu && u.ativo && <Button size="sm" variant="outline" onClick={() => verComo.mutate(u.id)} title="Abre o painel como esta pessoa vê, só leitura"><Eye className="h-4 w-4" />Ver como</Button>}
                    {u.ativo && (
                      <div className="flex w-full flex-wrap gap-x-5 gap-y-1 text-sm sm:ml-11">
                        <label className="inline-flex min-h-9 items-center gap-2" title="Desmarcado: vê só se o cliente está ativo, com pagamento pendente ou suspenso">
                          <input type="checkbox" className="h-4 w-4 accent-current" disabled={u.papel === "admin"} checked={u.papel === "admin" || (u.ve_pagamentos ?? telas[u.tipo]?.atual["/placepay"] !== "nao")} onChange={(e) => mudar.mutate({ id: u.id, ve_pagamentos: e.target.checked })} />Vê valores pagos pelos clientes</label>
                        <label className="inline-flex min-h-9 items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-current" disabled={eu} checked={u.financas} onChange={(e) => mudar.mutate({ id: u.id, financas: e.target.checked })} />Usa Minhas finanças</label>
                      </div>
                    )}
                    {pedidos.filter((x) => x.usuario_id === u.id).map((x) => <div key={x.id} className="w-full rounded-2xl bg-canvas p-3 sm:ml-11"><PedidoAcesso p={x} semNome /></div>)}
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
