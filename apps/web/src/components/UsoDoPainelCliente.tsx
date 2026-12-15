/** Ficha do cliente: como ele usa o painel, os sinais de dificuldade e o que a equipe fez com cada aviso. Só a equipe vê. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { experiencia as X } from "@place2u/domain";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { Badge, Button, Card, Dialog, Field, LoadError, Spinner, Textarea } from "@/components/ui";

interface Ficha {
  ativo: boolean; nivel: X.Nivel; ultimo_acesso: string | null; sinais: { k: X.Sinal; texto: string }[];
  notas: { momento_nome: string; nota: number; texto: string | null; em: string }[];
  ultimos: { tipo: string; nome_area: string; alvo: string | null; em: string }[];
  alertas: { sinal: X.Sinal; texto: string; avisado_em: string; tratado_em: string | null; tratado_nome: string | null; tratado_texto: string | null }[];
  cliques: { nome_area: string; n: number }[];
}
const TOM: Record<X.Nivel, string> = { dificuldade: "bg-coral-500/15 text-coral-700 ring-coral-500/30", atencao: "bg-amber-500/15 text-amber-800 ring-amber-500/30", bem: "bg-surface text-ink-muted ring-line" };
const TIPO: Record<string, string> = { raiva: "Clicou várias vezes em", morto: "Clicou sem resposta em", erro: "Viu o erro", passo: "Abriu o passo" };

export function UsoDoPainelCliente({ id }: { id: string }) {
  const qc = useQueryClient(), k = ["experiencia-cliente", id], q = useQuery({ queryKey: k, queryFn: () => api.get<Ficha>(`/api/experiencia/cliente/${id}`) });
  const [tratar, setTratar] = useState<X.Sinal | null>(null), [texto, setTexto] = useState("");
  const salvar = useMutation({ mutationFn: () => api.post<Ficha>(`/api/experiencia/cliente/${id}/tratar`, { sinal: tratar, texto }), onSuccess: (r) => { qc.setQueryData(k, r); setTratar(null); setTexto(""); toast.success("Registrado."); }, onError: (e) => toast.error((e as Error).message) });
  if (q.error) return <LoadError error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <Card className="flex h-24 items-center justify-center"><Spinner /></Card>;
  const f = q.data;
  if (!f.ativo) return null;
  return (
    <Card className="p-5" data-uso-painel>
      <div className="flex flex-wrap items-center gap-3"><h2 className="mr-auto font-semibold">Uso do painel</h2><Badge tone={TOM[f.nivel]}>{X.NIVEIS[f.nivel]}</Badge></div>
      <p className="mt-1 text-sm text-ink-muted">{f.ultimo_acesso ? `Último acesso: ${dateTime(f.ultimo_acesso)}.` : "Nunca abriu o painel."}{f.cliques.length ? ` Mais usa: ${f.cliques.slice(0, 3).map((c) => c.nome_area.toLowerCase()).join(", ")}.` : ""}</p>
      <div className="mt-3 grid gap-x-10 gap-y-5 text-sm leading-relaxed lg:grid-cols-2">
        <div>
          {f.sinais.length ? <ul className="space-y-3">{f.sinais.map((s) => { const a = f.alertas.find((x) => x.sinal === s.k); return (
            <li key={s.k}><p><b>{X.SINAIS[s.k].nome}.</b> {s.texto}</p><p className="text-ink-muted">{X.SINAIS[s.k].acao}</p>
              {a?.tratado_em ? <p className="text-xs text-ink-muted">Tratado por {a.tratado_nome}, {dateTime(a.tratado_em)}: {a.tratado_texto}</p>
                : <Button size="sm" variant="ghost" className="mt-1" onClick={() => setTratar(s.k)}>Registrar o que foi feito</Button>}</li>); })}</ul>
            : <p>Sem sinal de dificuldade no painel.</p>}
        </div>
        <div className="space-y-4">
          {f.notas.length > 0 && <div><h3 className="font-semibold">Foi fácil?</h3><ul className="mt-1 space-y-1">{f.notas.slice(0, 4).map((n, i) => <li key={i}><b className="tabular-nums">{n.nota}/5</b> {n.momento_nome.toLowerCase()}{n.texto ? `: “${n.texto}”` : ""} <span className="text-xs text-ink-muted">{dateTime(n.em)}</span></li>)}</ul></div>}
          {f.ultimos.length > 0 && <div><h3 className="font-semibold">Últimos tropeços e passos</h3><ul className="mt-1 space-y-1">{f.ultimos.slice(0, 6).map((u, i) => <li key={i}>{TIPO[u.tipo] ?? u.tipo} {u.alvo ? `“${u.alvo}”` : ""} <span className="text-ink-muted">({u.nome_area.toLowerCase()}, {dateTime(u.em)})</span></li>)}</ul></div>}
        </div>
      </div>
      <Dialog open={!!tratar} onOpenChange={(v) => !v && setTratar(null)} size="sm" title="O que foi feito" footer={<Button loading={salvar.isPending} onClick={() => salvar.mutate()}>Registrar</Button>}>
        <Field label={tratar ? X.SINAIS[tratar].nome : ""}><Textarea rows={4} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: liguei, ele não achava o botão de marcar. Mostrei pela tela e ele marcou." /></Field>
      </Dialog>
    </Card>
  );
}
