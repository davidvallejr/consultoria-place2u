/** O que segura a agenda do cliente. Na consultoria o cliente declara e o sistema confere; aqui a equipe só corrige, devolve ou abre por exceção. Regras em domain/liberacao.ts. */
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { liberacao as L } from "@place2u/domain";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { Button, Dialog, Field, Switch, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";

type Pedido = { titulo: string; rotulo: string; botao: string; enviar: (nota: string) => void };
export function LiberacaoContrato<T>({ contratoId, l, onMudou }: { contratoId: string; l: L.Liberacao; onMudou: (estado: T) => void }) {
  const url = `/api/contratos/${contratoId}/implantacao`, [pede, setPede] = useState<Pedido | null>(null), [nota, setNota] = useState("");
  const mudar = useMutation({ mutationFn: (f: () => Promise<T>) => f(), onSuccess: (s) => { onMudou(s); setPede(null); }, onError: (e) => toast.error((e as Error).message) });
  const item = (i: L.ItemLiberacao, estado: L.Estado, n?: string) => mudar.mutate(() => api.patch<T>(`${url}/liberacao/${i.chave}`, { estado, nota: n }));
  const abrir = (p: Pedido) => { setNota(""); setPede(p); };
  const aprovar = (i: L.ItemLiberacao) => i.chave === "prazo" ? abrir({ titulo: i.titulo, rotulo: "Qual é o prazo?", botao: "Confirmar", enviar: (n) => item(i, "aprovado", n) })
    : i.chave === "contrato" ? abrir({ titulo: "Contrato assinado fora do sistema", rotulo: "Onde ele está?", botao: "Confirmar", enviar: (n) => item(i, "aprovado", n) }) : item(i, "aprovado");
  return (
    <section data-liberacao>
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h4 className="font-semibold">Agenda {l.aberta ? "liberada" : "fechada"}</h4>
        {!l.aberta && <button type="button" className="min-h-10 text-sm underline underline-offset-4" onClick={() => abrir({ titulo: "Liberar por exceção", rotulo: "Por que liberar antes?", botao: "Liberar a agenda", enviar: (motivo) => mudar.mutate(() => api.post<T>(`${url}/excecao`, { motivo })) })}>Liberar por exceção</button>}</div>
      <p className="text-sm text-ink-muted">{l.excecao ? `Por exceção, ${l.excecao.por} em ${dateTime(l.excecao.em)}: ${l.excecao.motivo}` : l.aberta ? "O cliente já pode marcar os encontros." : `Falta: ${l.faltam.join(", ")}.`}</p>
      <ul className="mt-2 divide-y divide-line">{l.itens.map((i) => (
        <li key={i.chave} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5" data-item={i.chave}>
          <span className="min-w-0 flex-1 basis-52 text-sm"><span className="font-medium">{i.titulo}</span>{!i.bloqueia && <span className="text-ink-muted"> (não trava)</span>}
            <span className={cn("block text-xs", i.estado === "enviado" ? "font-semibold" : "text-ink-muted")}>{L.ESTADOS[i.estado]}{i.por && i.estado !== "pendente" ? `, ${i.por}` : ""}{i.nota ? `: ${i.nota}` : ""}{i.link && <> <a href={i.link} target="_blank" rel="noreferrer" className="underline underline-offset-2">abrir</a></>}{i.arquivos.map((a, n) => <span key={a}> <a href={a} target="_blank" rel="noreferrer" className="underline underline-offset-2">foto {n + 1}</a></span>)}</span></span>
          {i.estado === "aprovado" ? (i.em && <Button size="sm" variant="ghost" disabled={mudar.isPending} onClick={() => item(i, "pendente")}>Desfazer</Button>) : <span className="flex gap-1.5">
            {i.estado === "enviado" && <Button size="sm" variant="ghost" disabled={mudar.isPending} onClick={() => abrir({ titulo: `Devolver: ${i.titulo}`, rotulo: "O que o cliente precisa ajustar?", botao: "Devolver", enviar: (n) => item(i, "devolvido", n) })}>Devolver</Button>}
            <Button size="sm" variant={i.estado === "enviado" ? "primary" : "secondary"} disabled={mudar.isPending} onClick={() => aprovar(i)}>Está pronto</Button></span>}
        </li>))}</ul>
      {l.itens.some((i) => i.chave === "grant") && <div className="mt-2"><Switch checked={l.bonus} disabled={mudar.isPending} onChange={(bonus) => mudar.mutate(() => api.put<T>(`${url}/bonus`, { bonus }))} label="Tem cadastro de produtos no primeiro mês" description="Ligado, pede fotos e planilha antes de abrir a agenda." /></div>}
      {pede && <Dialog open onOpenChange={(v) => !v && setPede(null)} title={pede.titulo} footer={<><Button variant="ghost" onClick={() => setPede(null)}>Cancelar</Button><Button loading={mudar.isPending} disabled={nota.trim().length < 5} onClick={() => pede.enviar(nota.trim())}>{pede.botao}</Button></>}>
        <Field label={pede.rotulo}><Textarea rows={3} maxLength={500} autoFocus value={nota} onChange={(e) => setNota(e.target.value)} /></Field></Dialog>}
    </section>
  );
}
