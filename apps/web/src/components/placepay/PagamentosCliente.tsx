/**
 * Pagamentos de um cliente (PlacePay) — o mesmo bloco no painel do cliente (/c/:token e /meu) e na ficha do cliente da equipe.
 * Por pedido: quanto já pagou, a próxima parcela com o botão de pagar, contrato para assinar e os encontros liberados.
 */
import { CheckCircle2, FileSignature, Lock, Unlock } from "lucide-react";
import { cn } from "@/lib/cn";
import { brl } from "./Checkout";

export interface PagamentoCliente {
  id: string; codigo: string; produto: string; total_centavos: number; status: string; link: string;
  situacao: "preparando" | "escolher" | "quitado" | "em_atraso" | "em_dia"; pago: number; aberto: number;
  proxima: { vencimento: string; centavos: number; descricao: string | null } | null;
  contrato: { status: "assinar" | "assinado"; link: string | null } | null;
  liberacao: { liberados: number; marcos: { encontro: number; necessario: number; liberado: boolean; falta: number }[]; proximo: { encontro: number; falta: number } | null } | null;
  cobrancas: { n: number; vencimento: string; centavos: number; status: string; descricao: string | null }[];
}
const dBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const ROTULO: Record<PagamentoCliente["situacao"], [string, string]> = {
  preparando: ["Proposta sendo finalizada", "bg-amber-950/50 text-amber-300 ring-amber-900"],
  escolher: ["Escolha a forma de pagamento", "bg-amber-950/50 text-amber-300 ring-amber-900"],
  quitado: ["Quitado", "bg-emerald-950/50 text-emerald-300 ring-emerald-900"],
  em_atraso: ["Pagamento em atraso", "bg-coral-50 text-coral-700 ring-coral-200"],
  em_dia: ["Em dia", "bg-emerald-950/50 text-emerald-300 ring-emerald-900"],
};

/** `equipe`: mostra as parcelas todas e o código do pedido; o cliente vê o essencial e o botão de pagar. */
export function PagamentosCliente({ itens, equipe = false }: { itens: PagamentoCliente[]; equipe?: boolean }) {
  if (!itens.length) return equipe ? <p className="text-sm text-ink-muted">Nenhuma cobrança do PlacePay para este cliente.</p> : null;
  return (
    <div className="space-y-3">
      {itens.map((p) => {
        const pct = Math.min(100, Math.round((p.pago * 100) / Math.max(1, p.total_centavos)));
        const [rot, tom] = ROTULO[p.situacao];
        return (
          <div key={p.id} className="card space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><p className="font-semibold">{p.produto}</p>{equipe && <p className="text-xs text-ink-muted">{p.codigo}</p>}</div>
              <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1", tom)}>{rot}</span>
            </div>
            <div>
              <div className="h-2 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
              <p className="mt-1 text-sm text-ink-muted"><b className="text-ink">{brl(p.pago)}</b> pagos de {brl(p.total_centavos)}{p.aberto ? ` · falta ${brl(p.aberto)}` : ""}</p>
            </div>
            {p.proxima && (
              <div className={cn("flex flex-col gap-3 rounded-2xl px-4 py-3 sm:flex-row sm:items-center sm:justify-between", p.situacao === "em_atraso" ? "bg-coral-50" : "bg-canvas")}>
                <div className="text-sm"><p className="font-semibold text-ink">{p.situacao === "em_atraso" ? "Vencida" : "Próxima"}: {brl(p.proxima.centavos)} · {dBR(p.proxima.vencimento)}</p>{p.proxima.descricao && <p className="text-xs text-ink-muted">{p.proxima.descricao}</p>}</div>
                <a href={p.link} target="_blank" rel="noreferrer" className="inline-flex h-12 items-center justify-center rounded-full bg-brand-600 px-5 text-[15px] font-bold text-white hover:bg-brand-700 sm:h-10 sm:text-sm">{equipe ? "Abrir checkout" : "Pagar agora"}</a>
              </div>
            )}
            {(p.situacao === "escolher" || p.situacao === "preparando") && !p.proxima && <a href={p.link} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center rounded-full bg-brand-600 px-5 text-sm font-bold text-white">Ver proposta</a>}
            {p.contrato?.status === "assinar" && p.contrato.link && <a href={p.contrato.link} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-2xl bg-amber-950/50 px-4 py-3 text-sm font-semibold text-amber-300"><FileSignature className="h-4 w-4" />Seu contrato está pronto: assinar (1 minuto)</a>}
            {p.contrato?.status === "assinado" && <p className="flex items-center gap-1.5 text-xs text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5" />Contrato assinado</p>}
            {p.liberacao && (
              <div>
                <p className="mb-1 text-xs text-ink-muted">Encontros liberados: {p.liberacao.liberados} de {p.liberacao.marcos.length}{p.liberacao.proximo ? ` · o ${p.liberacao.proximo.encontro}º libera com mais ${brl(p.liberacao.proximo.falta)}` : ""}</p>
                <div className="flex flex-wrap gap-1">{p.liberacao.marcos.map((m) => (
                  <span key={m.encontro} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1", m.liberado ? "bg-emerald-950/50 text-emerald-300 ring-emerald-900" : "bg-canvas text-ink-muted ring-line")}>{m.liberado ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}{m.encontro}º</span>
                ))}</div>
              </div>
            )}
            {(equipe || p.cobrancas.length > 1) && p.cobrancas.length > 0 && (
              <details className="text-sm"><summary className="cursor-pointer text-xs font-semibold text-ink-muted">Todas as parcelas ({p.cobrancas.length})</summary>
                <ul className="mt-2 divide-y divide-line">{p.cobrancas.map((c) => (
                  <li key={c.n} className="flex items-center justify-between py-1.5 text-xs"><span>{dBR(c.vencimento)}{c.descricao ? ` · ${c.descricao}` : ""}</span><span className={cn("font-semibold", c.status === "pago" ? "text-emerald-300" : c.status === "vencida" ? "text-coral-700" : "text-ink")}>{brl(c.centavos)} · {c.status === "pago" ? "pago" : c.status === "vencida" ? "vencida" : c.status === "em_analise" ? "em análise" : "a vencer"}</span></li>
                ))}</ul>
              </details>
            )}
          </div>
        );
      })}
    </div>
  );
}
