/** Dentro da venda: o que o cliente digitou no link de pagamento (contrato), com copiar e mandar ao canal Aquisição do Discord. */
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Send } from "lucide-react";
import { fechamento as F } from "@place2u/domain";
import { api } from "@/lib/api";
import { Button } from "@/components/ui";
import { Status, TituloSecao, dia } from "./Lista";

export interface PedidoDados { exigir_dados?: boolean; contrato_dados?: F.DadosContrato | null; contrato_dados_em?: string | null; discord?: { status: string; em: string | null; erro: string | null } | null }
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const copiar = (t: string, aviso: string) => navigator.clipboard.writeText(t).then(() => toast.success(aviso), () => toast.error("Não consegui copiar."));

/** Na lista de vendas: preencheu ou falta. Venda que não pede dados mostra um traço. */
export function StatusDados({ p }: { p: PedidoDados }) {
  if (p.contrato_dados_em) return <><Status tom="ok">Preenchidos</Status><span className="block pl-4 text-[13px] text-ink-muted">em {dia(p.contrato_dados_em)}</span></>;
  return p.exigir_dados ? <Status tom="alerta">Falta preencher</Status> : <span className="text-ink-muted">Não pedidos</span>;
}

function textoDiscord(d: PedidoDados["discord"]) {
  if (!d) return "Ainda não enviado ao Discord.";
  if (d.status === "feito") return `Enviado ao canal Aquisição${d.em ? ` em ${quando(d.em)}` : ""}.`;
  if (d.status === "aguardando_config") return "Esperando o canal Aquisição ser ligado em Integrações.";
  return d.status === "erro" ? `O envio ao Discord falhou e vai tentar de novo. ${d.erro ?? ""}` : "Indo para o canal Aquisição.";
}

export function DadosDoCliente({ id, p, telefone, onMudou }: { id: string; p: PedidoDados; telefone: string | null; onMudou: () => void }) {
  const enviar = useMutation({ mutationFn: () => api.post(`/api/placepay/pedidos/${id}/discord`, {}), onSuccess: () => toast.success("Enviado ao canal Aquisição."), onError: (e) => toast.error((e as Error).message), onSettled: onMudou });
  if (!p.exigir_dados && !p.contrato_dados) return null;
  const linhas = p.contrato_dados ? F.linhasDadosContrato(p.contrato_dados).flatMap((l) => (l.rotulo === "Endereço" && telefone ? [{ rotulo: "WhatsApp", valor: telefone }, l] : [l])) : [];
  return (
    <section className="space-y-2">
      <TituloSecao lado={p.contrato_dados && <Button size="sm" variant="ghost" onClick={() => copiar(linhas.map((l) => `${l.rotulo}: ${l.valor}`).join("\n"), "Dados copiados.")}><Copy className="h-3.5 w-3.5" />Copiar tudo</Button>}>Dados preenchidos pelo cliente</TituloSecao>
      {!p.contrato_dados ? <p className="rounded-2xl border border-dashed border-line px-4 py-5 text-sm text-ink-muted">O cliente ainda não preencheu. Assim que ele enviar pelo link, os dados aparecem aqui.</p> : <>
        <dl className="grid gap-x-6 gap-y-4 rounded-2xl border border-line p-4 sm:grid-cols-2">{linhas.map((l) => (
          <div key={l.rotulo} className={l.rotulo === "Endereço" ? "sm:col-span-2" : undefined}>
            <dt className="text-[13px] text-ink-muted">{l.rotulo}</dt>
            <dd><button type="button" title="Copiar" onClick={() => copiar(l.valor, `${l.rotulo}: copiado.`)} className="group flex max-w-full items-start gap-2 break-words text-left text-[15px] font-medium [overflow-wrap:anywhere]">{l.valor}<Copy aria-hidden className="mt-1 h-3.5 w-3.5 shrink-0 text-ink-soft opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" /></button></dd>
          </div>
        ))}</dl>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] text-ink-muted">Preenchidos em {quando(p.contrato_dados_em!)}. {textoDiscord(p.discord)}</p>
          <Button size="sm" variant="outline" loading={enviar.isPending} onClick={() => enviar.mutate()}><Send className="h-3.5 w-3.5" />{p.discord?.status === "feito" ? "Enviar de novo ao Discord" : "Enviar ao Discord"}</Button>
        </div>
      </>}
    </section>
  );
}
