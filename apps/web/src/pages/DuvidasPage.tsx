/**
 * Dúvidas frequentes dos clientes: o que mais se pergunta nos grupos de atendimento do WhatsApp, por tema e canal,
 * e se já existe treino/aula que resolve. "Criar treino/aula" abre a biblioteca com tipo "Dúvida frequente" e o erro preenchidos.
 */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MessageCircleQuestion, Plus, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { CANAIS } from "@/lib/agenda";
import { Badge, Button, Empty, LoadError, PageHeader, Select, Spinner, Switch } from "@/components/ui";

interface Grupo { jid: string; nome: string; capturar: boolean; mensagens: number; ultima: string | null }
interface Duvida { tema: string; canal: string | null; vezes: number; grupos: number; exemplos: string[]; ultima: string; treinos: { id: string; titulo: string }[] }
interface Dados { retencao_dias: number; ia: boolean; grupos: Grupo[]; ranking: { gerado_em: string; dias: number; origem: "ia" | "palavras-chave"; mensagens: number; itens: Duvida[] } | null }
const canalTxt = (c: string | null) => (c ? CANAIS.find((x) => x.value === c)?.label ?? c : "Todos os canais");
const dataTxt = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

export default function DuvidasPage() {
  const me = useMe();
  const admin = !!me.data?.isAdmin;
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["duvidas"], queryFn: () => api.get<Dados>("/api/duvidas") });
  const inval = () => qc.invalidateQueries({ queryKey: ["duvidas"] });
  const erro = (e: unknown) => toast.error((e as Error).message);
  const [dias, setDias] = useState(30);
  const atualizarGrupos = useMutation({ mutationFn: () => api.post("/api/duvidas/grupos/atualizar", {}), onSuccess: inval, onError: erro });
  const marcar = useMutation({ mutationFn: (g: { jid: string; capturar: boolean }) => api.patch(`/api/duvidas/grupos/${encodeURIComponent(g.jid)}`, { capturar: g.capturar }), onSuccess: inval, onError: erro });
  const apagar = useMutation({ mutationFn: (jid: string) => api.del(`/api/duvidas/grupos/${encodeURIComponent(jid)}/mensagens`), onSuccess: () => { toast.success("Mensagens do grupo apagadas."); inval(); }, onError: erro });
  const retencao = useMutation({ mutationFn: (n: number) => api.put("/api/duvidas/retencao", { retencao_dias: n }), onSuccess: () => { toast.success("Retenção salva."); inval(); }, onError: erro });
  const analisar = useMutation({ mutationFn: () => api.post("/api/duvidas/analisar", { dias }), onSuccess: inval, onError: erro });

  const criar = (d: Duvida) => nav("/treinos", { state: { novo: {
    titulo: d.tema, tipo: "duvida", erros: [d.tema], canais: d.canal ? [d.canal] : [], publicos: ["cliente", "atendimento"],
    descricao: `Dúvida frequente nos grupos de atendimento (${d.vezes}× em ${d.grupos} grupo(s)). Exemplos:\n${d.exemplos.map((x) => `• “${x}”`).join("\n")}`,
  } } });

  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data) return <div className="page py-6"><Spinner /></div>;
  const { grupos, ranking } = q.data;
  const marcados = grupos.filter((g) => g.capturar).length;
  return (
    <div className="page space-y-5 py-6">
      <PageHeader title="Dúvidas frequentes" subtitle="O que os clientes mais perguntam nos grupos de atendimento do WhatsApp, por tema e canal. Mostra quais processos e aulas precisam existir — e se já existe treino que resolve."
        actions={<div className="flex items-center gap-2"><Select value={dias} onChange={(e) => setDias(Number(e.target.value))} className="h-10 w-auto text-sm">{[7, 30, 60, 90].map((n) => <option key={n} value={n}>Últimos {n} dias</option>)}</Select><Button loading={analisar.isPending} onClick={() => analisar.mutate()}><Sparkles className="h-4 w-4" />Analisar dúvidas</Button></div>} />

      <section className="card p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">Grupos que entram</h2>
          <span className="text-xs text-ink-muted">{marcados ? `${marcados} de ${grupos.length} marcados` : "nenhum marcado: nada é guardado"}</span>
          {admin && <div className="ml-auto flex items-center gap-2">
            <span className="text-xs text-ink-muted">Guardar por</span>
            <Select value={q.data.retencao_dias} onChange={(e) => retencao.mutate(Number(e.target.value))} className="h-8 w-auto text-xs">{[30, 60, 90, 180, 365].map((n) => <option key={n} value={n}>{n} dias</option>)}</Select>
            <Button size="sm" variant="outline" loading={atualizarGrupos.isPending} onClick={() => atualizarGrupos.mutate()}><RefreshCw className="h-3.5 w-3.5" />Buscar grupos</Button>
          </div>}
        </div>
        <p className="mb-3 text-xs text-ink-muted">LGPD: só mensagens de texto dos grupos marcados (sem fotos, áudios ou arquivos), sem telefone do autor, com telefones, e-mails e documentos mascarados. Apagadas depois de {q.data.retencao_dias} dias. Respostas da equipe ficam fora do ranking.</p>
        {!grupos.length ? <p className="text-sm text-ink-muted">{admin ? "Nenhum grupo ainda. Com o WhatsApp da Place2u conectado, clique em “Buscar grupos”." : "Nenhum grupo configurado ainda (um diretor escolhe em Dúvidas frequentes)."}</p> : (
          <ul className="divide-y divide-line">{grupos.map((g) => (
            <li key={g.jid} className="flex flex-wrap items-center gap-3 py-2">
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{g.nome}</p><p className="text-xs text-ink-soft">{g.mensagens} mensagem(ns) guardada(s){g.ultima ? ` · última ${dataTxt(g.ultima)}` : ""}</p></div>
              {admin && g.mensagens > 0 && <button type="button" className="text-xs text-ink-muted hover:text-coral-600" onClick={() => { if (confirm(`Apagar as ${g.mensagens} mensagens guardadas de “${g.nome}”?`)) apagar.mutate(g.jid); }}><Trash2 className="inline h-3.5 w-3.5" /> apagar</button>}
              <Switch checked={g.capturar} disabled={!admin} onChange={(v) => marcar.mutate({ jid: g.jid, capturar: v })} label={g.capturar ? "Entra" : "Fora"} />
            </li>
          ))}</ul>
        )}
      </section>

      <section>
        <div className="mb-2 flex flex-wrap items-baseline gap-2">
          <h2 className="font-semibold">Ranking de dúvidas</h2>
          {ranking && <span className="text-xs text-ink-muted">{ranking.mensagens} dúvida(s) nos últimos {ranking.dias} dias · agrupadas por {ranking.origem === "ia" ? "IA" : "palavras-chave"} · {new Date(ranking.gerado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>}
          {!q.data.ia && <span className="text-xs text-ink-soft">(sem chave de IA: agrupa por palavras-chave)</span>}
        </div>
        {!ranking?.itens.length ? <Empty icon={MessageCircleQuestion} title={ranking ? "Nenhuma dúvida no período" : "Ainda não analisado"}>{marcados ? "Clique em “Analisar dúvidas” para montar o ranking." : "Marque os grupos de atendimento que entram e, depois que chegarem mensagens, analise."}</Empty> : (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-line text-left text-xs uppercase text-ink-soft"><th className="p-3">#</th><th className="p-3">Dúvida</th><th className="p-3 text-right">Vezes</th><th className="p-3">Exemplos</th><th className="p-3">Treino</th></tr></thead>
              <tbody>{ranking.itens.map((d, i) => (
                <tr key={`${d.tema}|${d.canal}`} className="border-b border-line/60 align-top last:border-0">
                  <td className="p-3 text-ink-soft">{i + 1}</td>
                  <td className="p-3"><p className="font-semibold">{d.tema}</p><div className="mt-1 flex flex-wrap gap-1 text-[11px]"><Badge>{canalTxt(d.canal)}</Badge><Badge>{d.grupos} grupo(s)</Badge><span className="text-ink-soft">última {dataTxt(d.ultima)}</span></div></td>
                  <td className="p-3 text-right text-lg font-semibold tabular-nums">{d.vezes}</td>
                  <td className="max-w-md p-3"><ul className="space-y-1 text-xs text-ink-muted">{d.exemplos.map((x, j) => <li key={j}>“{x}”</li>)}</ul></td>
                  <td className="p-3">{d.treinos.length
                    ? <div className="space-y-1"><Badge tone="bg-emerald-950/50 text-emerald-300 ring-emerald-900">Já existe</Badge>{d.treinos.map((t) => <p key={t.id} className="text-xs text-ink-muted">{t.titulo}</p>)}</div>
                    : <Button size="sm" className="h-8 whitespace-nowrap" onClick={() => criar(d)}><Plus className="h-3.5 w-3.5" />Criar treino/aula</Button>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
