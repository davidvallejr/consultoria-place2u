/** Configurações › Inteligência artificial (gestor): a chave da Anthropic que liga o copiloto ao vivo e o plano por IA. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Badge, Button, Field, Input, PageHeader, Spinner } from "@/components/ui";

interface Status { configurada: boolean; origem: "banco" | "env" | null; final: string | null; modelo: string }

export default function IaPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["ia"], queryFn: () => api.get<Status>("/api/ia") });
  const inval = () => qc.invalidateQueries({ queryKey: ["ia"] });
  const [chave, setChave] = useState("");
  const salvar = useMutation({ mutationFn: () => api.put("/api/ia", { chave: chave.trim() }), onSuccess: () => { toast.success("Chave testada e salva. O copiloto e o plano já usam a IA."); setChave(""); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const testar = useMutation({ mutationFn: () => api.post<{ origem: string }>("/api/ia/testar"), onSuccess: () => toast.success("A chave em uso respondeu. Tudo certo."), onError: (e) => toast.error((e as Error).message) });
  const remover = useMutation({ mutationFn: () => api.del("/api/ia"), onSuccess: () => { toast.success("Chave removida; o sistema volta à leitura heurística."); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const s = q.data;
  return (
    <div className="page py-6">
      <PageHeader title="Inteligência artificial" subtitle="A chave da Anthropic liga o copiloto ao vivo (termômetro, objeções e o que falar agora) e o plano de ação gerado da transcrição. Sem chave, tudo continua funcionando com a leitura por palavras-chave." />
      {!s ? <Spinner /> : (
        <div className="card space-y-5 p-6">
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone={s.configurada ? "bg-emerald-950/50 text-emerald-300 ring-emerald-900" : "bg-amber-950/50 text-amber-300 ring-amber-900"}>{s.configurada ? "IA ligada" : "Sem chave · leitura heurística"}</Badge>
            {s.configurada && <span className="text-sm text-ink-muted">chave …{s.final} · {s.origem === "banco" ? "salva aqui" : "do .env do servidor"} · modelo {s.modelo}</span>}
            {s.configurada && <div className="ml-auto flex gap-2"><Button size="sm" variant="outline" loading={testar.isPending} onClick={() => testar.mutate()}>Testar agora</Button>{s.origem === "banco" && <Button size="sm" variant="ghost" className="text-coral-600" onClick={() => { if (confirm("Remover a chave? O sistema volta à leitura heurística.")) remover.mutate(); }}>Remover</Button>}</div>}
          </div>
          <Field label={s.configurada ? "Trocar a chave" : "Chave da API (sk-ant-…)"} hint="Crie em console.anthropic.com → API Keys. A chave é testada antes de salvar e fica só no banco da Place2u.">
            <div className="flex flex-wrap gap-2"><Input type="password" autoComplete="off" value={chave} onChange={(e) => setChave(e.target.value)} placeholder="sk-ant-api03-…" className="max-w-md flex-1" /><Button loading={salvar.isPending} disabled={chave.trim().length < 20} onClick={() => salvar.mutate()}>Testar e salvar</Button></div>
          </Field>
          <ul className="list-disc space-y-1 pl-5 text-sm text-ink-muted">
            <li><b className="text-ink">Com IA:</b> leitura do termômetro com o guia da reunião inteiro, objeções, o que falta cobrir e a frase certa para o consultor; plano de ação com decisões, lição de casa e próximos temas.</li>
            <li><b className="text-ink">Sem IA:</b> termômetro por pistas de fala (quedas, reclamações, objeções literais), temas do guia ainda não falados e síntese por palavras-chave. Funciona, só é menos fino.</li>
          </ul>
        </div>
      )}
    </div>
  );
}
