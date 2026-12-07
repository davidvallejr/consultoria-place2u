/** Ficha do cliente (equipe): logins dos funcionários e quem assistiu cada vídeo — quando, quanto de verdade e onde parou. */
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Film, Users } from "lucide-react";
import { video as V } from "@place2u/domain";
import { api } from "@/lib/api";
import { Button, Card, Dialog, Input, Select } from "@/components/ui";
import { cn } from "@/lib/cn";

export interface Funcionario { id: string; nome: string; email: string; ativo: boolean; ultimo_login: string | null }
const quando = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "nunca");

export function FuncionariosCard({ clienteId, funcionarios, onMudou }: { clienteId: string; funcionarios: Funcionario[]; onMudou: () => void }) {
  const [f, setF] = useState({ nome: "", email: "" });
  const [criado, setCriado] = useState<{ email: string; senha: string; link: string } | null>(null);
  const criar = useMutation({ mutationFn: () => api.post<{ email: string; senha: string; link: string }>(`/api/clientes/${clienteId}/funcionarios`, f), onSuccess: (r) => { setCriado(r); setF({ nome: "", email: "" }); onMudou(); }, onError: (e) => toast.error((e as Error).message) });
  const desligar = useMutation({ mutationFn: (uid: string) => api.del(`/api/clientes/${clienteId}/funcionarios/${uid}`), onSuccess: () => { toast.success("Acesso desligado."); onMudou(); }, onError: (e) => toast.error((e as Error).message) });
  const msg = criado ? `Olá! Seu acesso às aulas e ao plano da Place2u está pronto.\nEntre em ${criado.link}\nE-mail: ${criado.email}\nSenha temporária: ${criado.senha}\nOs vídeos contam só o que for assistido: assista até o fim.` : "";
  return (
    <Card className="p-5">
      <h2 className="mb-1 flex items-center gap-2 font-semibold"><Users className="h-[18px] w-[18px] text-ink-muted" />Funcionários do cliente</h2>
      <p className="mb-2 text-xs text-ink-muted">Cada um com o próprio login: assim dá para ver quem assistiu cada vídeo e até onde.</p>
      <ul className="mb-2 space-y-1 text-sm">{funcionarios.map((x) => (
        <li key={x.id} className="flex items-center gap-2"><span className={cn("min-w-0 flex-1 truncate", !x.ativo && "text-ink-soft line-through")}><b>{x.nome}</b> · {x.email}<span className="text-xs text-ink-muted"> · {x.ultimo_login ? `entrou ${quando(x.ultimo_login)}` : "nunca entrou"}</span></span>
          {x.ativo && <button type="button" className="text-xs text-coral-600 hover:underline" onClick={() => { if (confirm(`Desligar o acesso de ${x.nome}?`)) desligar.mutate(x.id); }}>desligar</button>}</li>))}
        {!funcionarios.length && <li className="text-ink-muted">Nenhum funcionário ainda.</li>}
      </ul>
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="Nome" className="h-9 text-sm" />
        <Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="E-mail" className="h-9 text-sm" />
        <Button size="sm" loading={criar.isPending} disabled={f.nome.trim().length < 2 || !f.email.includes("@")} onClick={() => criar.mutate()}>Criar login</Button>
      </div>
      <Dialog open={!!criado} onOpenChange={(v) => !v && setCriado(null)} size="sm" title="Login criado" description="A senha aparece só agora. Copie e mande para a pessoa." footer={<><Button variant="outline" onClick={() => navigator.clipboard.writeText(msg).then(() => toast.success("Mensagem copiada."))}>Copiar mensagem</Button><Button onClick={() => setCriado(null)}>Fechar</Button></>}>
        {criado && <dl className="space-y-1 text-sm"><div><dt className="text-xs text-ink-muted">Entrar em</dt><dd className="font-mono">{criado.link}</dd></div><div><dt className="text-xs text-ink-muted">E-mail</dt><dd className="font-mono">{criado.email}</dd></div><div><dt className="text-xs text-ink-muted">Senha temporária</dt><dd className="font-mono text-lg font-bold tracking-wider">{criado.senha}</dd></div></dl>}
      </Dialog>
    </Card>
  );
}

export interface Visto { id: string; fonte: "tarefa" | "aula"; titulo: string; pagina: string | null; pessoa: string | null; vinculo: "dono" | "funcionario" | null; duracao_s: string; assistido_s: string; posicao_s: string; velocidade_max: string; sessoes: number; batimentos_recusados: number; tentativas_sem_ver: number; primeiro_em: string; ultimo_em: string; concluido_em: string | null; avisado_em: string | null }
export function VideosAssistidos({ clienteId }: { clienteId: string }) {
  const q = useQuery({ queryKey: ["videos-cliente", clienteId], queryFn: () => api.get<{ items: Visto[] }>(`/api/clientes/${clienteId}/videos`) });
  return <TabelaVideos items={q.data?.items} carregando={q.isLoading} />;
}
/** a mesma tabela serve para o cliente (dono e funcionários) e para a equipe (novatos) */
export function TabelaVideos({ items, carregando, titulo = "Vídeos: quem assistiu" }: { items?: Visto[]; carregando?: boolean; titulo?: string }) {
  const [pessoa, setPessoa] = useState("");
  const itens = (items ?? []).filter((x) => !pessoa || x.pessoa === pessoa);
  const pessoas = [...new Set((items ?? []).map((x) => x.pessoa ?? "?"))];
  return (
    <Card className="p-5">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 font-semibold"><Film className="h-[18px] w-[18px] text-ink-muted" />{titulo}</h2>
        {pessoas.length > 1 && <Select value={pessoa} onChange={(e) => setPessoa(e.target.value)} className="ml-auto h-8 w-auto text-xs"><option value="">Todas as pessoas</option>{pessoas.map((p) => <option key={p} value={p}>{p}</option>)}</Select>}
      </div>
      <p className="mb-3 text-xs text-ink-muted">Conta só o que foi assistido de verdade (sem pular, no máximo 1,5x). Concluído = pelo menos 85%.</p>
      {!itens.length ? <p className="text-sm text-ink-muted">{carregando ? "…" : "Ninguém abriu um vídeo ainda."}</p> : (
        <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
          <thead><tr className="text-left text-xs text-ink-muted"><th className="py-1 pr-2 font-medium">Pessoa</th><th className="pr-2 font-medium">Vídeo</th><th className="pr-2 font-medium">Assistido</th><th className="pr-2 font-medium">Parou em</th><th className="pr-2 font-medium">Acessos</th><th className="font-medium">Alertas</th></tr></thead>
          <tbody>{itens.map((x) => { const d = Number(x.duracao_s), a = Number(x.assistido_s), pct = V.percentual(a, d); return (
            <tr key={x.id} className="border-t border-line align-top">
              <td className="py-2 pr-2"><b>{x.pessoa ?? "—"}</b>{x.vinculo && <span className="block text-[11px] text-ink-muted">{x.vinculo === "dono" ? "dono" : "funcionário"}</span>}</td>
              <td className="pr-2">{x.titulo}<span className="block text-[11px] text-ink-muted">{x.fonte === "aula" ? "Aula" : "Tarefa"}: {x.pagina ?? "—"}</span></td>
              <td className="pr-2"><span className={cn("font-semibold tabular-nums", x.concluido_em ? "text-emerald-400" : pct < 50 ? "text-coral-700" : "text-amber-300")}>{pct}%</span><span className="block text-[11px] text-ink-muted">{V.mmss(a)} de {d ? V.mmss(d) : "?"}{Number(x.velocidade_max) > 1 ? ` · até ${Number(x.velocidade_max)}x` : ""}</span></td>
              <td className="pr-2 tabular-nums">{V.mmss(Number(x.posicao_s))}</td>
              <td className="pr-2 text-xs">1º {quando(x.primeiro_em)}<span className="block">último {quando(x.ultimo_em)} · {x.sessoes} vez(es)</span></td>
              <td className="text-xs">{x.concluido_em ? <span className="text-emerald-400">✓ concluiu {quando(x.concluido_em)}</span> : null}
                {x.tentativas_sem_ver > 0 && <span className="block text-coral-700">clicou “concluí” sem ver ({x.tentativas_sem_ver}x)</span>}
                {x.batimentos_recusados > 0 && <span className="block text-amber-300">tentou pular ({x.batimentos_recusados}x)</span>}
                {x.avisado_em && <span className="block text-ink-muted">avisado {quando(x.avisado_em)}</span>}</td>
            </tr>); })}</tbody>
        </table></div>
      )}
    </Card>
  );
}
