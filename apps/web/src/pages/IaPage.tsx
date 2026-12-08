/** Configurações › Inteligência artificial (gestor): a chave da OpenAI (termômetro ao vivo, econômico) e a da Anthropic (plano por IA). */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Badge, Button, Field, Input, PageHeader, Spinner } from "@/components/ui";

interface Status { configurada: boolean; origem: "banco" | "env" | null; final: string | null; modelo: string }
interface StatusOpenAI extends Status { max_por_reuniao: number; gasto_hoje_usd: number; chamadas_hoje: number; teto_usd: number }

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
      <PageHeader title="Inteligência artificial" subtitle="Duas chaves, cada uma num papel. Sem nenhuma, tudo continua funcionando com a leitura por regras (de graça)." />
      <OpenAICard />
      <h2 className="mb-2 mt-8 text-lg font-semibold">Anthropic — plano de ação depois da reunião</h2>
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

/** A chave da OpenAI: liga a IA do termômetro ao vivo no modo econômico (poucas chamadas por reunião, teto por dia). */
function OpenAICard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["ia-openai"], queryFn: () => api.get<StatusOpenAI>("/api/ia/openai") });
  const inval = () => qc.invalidateQueries({ queryKey: ["ia-openai"] });
  const [chave, setChave] = useState("");
  const salvar = useMutation({ mutationFn: () => api.put("/api/ia/openai", { chave: chave.trim() }), onSuccess: () => { toast.success("Chave da OpenAI testada e salva. O termômetro ao vivo já usa a IA."); setChave(""); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const testar = useMutation({ mutationFn: () => api.post("/api/ia/openai/testar"), onSuccess: () => toast.success("A chave da OpenAI respondeu. Tudo certo."), onError: (e) => toast.error((e as Error).message) });
  const remover = useMutation({ mutationFn: () => api.del("/api/ia/openai"), onSuccess: () => { toast.success("Chave removida; o termômetro segue só por regras."); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const s = q.data;
  return (
    <>
      <h2 className="mb-2 text-lg font-semibold">OpenAI — termômetro ao vivo (econômico)</h2>
      {!s ? <Spinner /> : (
        <div className="card space-y-5 p-6">
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone={s.configurada ? "bg-emerald-950/50 text-emerald-300 ring-emerald-900" : "bg-amber-950/50 text-amber-300 ring-amber-900"}>{s.configurada ? "IA do termômetro ligada" : "Sem chave · termômetro por regras"}</Badge>
            {s.configurada && <span className="text-sm text-ink-muted">chave …{s.final} · {s.origem === "banco" ? "salva aqui" : "do servidor"} · modelo {s.modelo}</span>}
            {s.configurada && <div className="ml-auto flex gap-2"><Button size="sm" variant="outline" loading={testar.isPending} onClick={() => testar.mutate()}>Testar agora</Button>{s.origem === "banco" && <Button size="sm" variant="ghost" className="text-coral-600" onClick={() => { if (confirm("Remover a chave da OpenAI? O termômetro segue só por regras.")) remover.mutate(); }}>Remover</Button>}</div>}
          </div>
          <Field label={s.configurada ? "Trocar a chave" : "Cole aqui a chave da OpenAI (sk-…)"} hint="Crie em platform.openai.com → API keys (de preferência um projeto só para a consultoria, com limite mensal). A chave é testada antes de salvar — o teste não gasta nada — e depois só aparecem os 4 últimos caracteres.">
            <div className="flex flex-wrap gap-2"><Input type="password" autoComplete="off" value={chave} onChange={(e) => setChave(e.target.value)} placeholder="sk-proj-…" className="max-w-md flex-1" /><Button loading={salvar.isPending} disabled={chave.trim().length < 20} onClick={() => salvar.mutate()}>Testar e salvar</Button></div>
          </Field>
          <div className="rounded-xl bg-canvas px-4 py-3 text-sm">
            <p><b>Gasto hoje:</b> US$ {s.gasto_hoje_usd.toFixed(3)} de US$ {s.teto_usd.toFixed(2)} ({s.chamadas_hoje} leitura(s) da IA). Ao bater o teto, o termômetro segue por regras até amanhã.</p>
            <p className="mt-1 text-ink-muted">Modo econômico: transcrição, rosto e voz rodam no navegador (grátis); a IA entra no máximo {s.max_por_reuniao}× por reunião (≈ 6 numa reunião de 1 h), só com o trecho recente. Estimativa: ~US$ 0,01 por reunião.</p>
          </div>
        </div>
      )}
    </>
  );
}
