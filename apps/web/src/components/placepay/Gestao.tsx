/**
 * PlacePay — gestão em listas (reestruturação 10/12):
 *  - Visão geral: números do mês e a lista "Para fazer agora" (conferir Pix, cobrar vencidas, vence hoje, próximos 7 dias, vendas paradas).
 *  - Cobranças: tabela única com filtros por situação (com contagem), busca e período; clique na linha = painel lateral para editar tudo.
 *  - Vendas: uma linha por venda (pedido), com pago/em aberto; clique = editar cliente, produto, descrição e as parcelas.
 *  - Link de pagamento rápido: cliente + valor + vencimento → link pronto para copiar ou mandar no WhatsApp.
 * Valores sempre vêm do servidor (centavos); aqui só se mostra e edita.
 */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bell, CalendarClock, Check, ChevronRight, Copy, Download, ExternalLink, FileText, Link2, MessageCircle, Plus, Search, Trash2, X } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { cn } from "@/lib/cn";
import { Button, Dialog, Field, Input, Select, Spinner, Switch, Textarea } from "@/components/ui";
import { brl } from "./Checkout";
import { CartaoPedido, type PedidoPP } from "./VenderPlacePay";
import { DadosDoCliente, StatusDados, type PedidoDados } from "./DadosDoCliente";
import { Busca, Filtros, Moldura, Status, TD, TH, TR, TituloSecao, dia, type Tom } from "./Lista";

/* ───────── tipos e utilidades ───────── */

export type Situacao = "paga" | "em_analise" | "vence_hoje" | "a_vencer" | "vencida" | "cancelada";
export interface Cobranca {
  id: string; pedido_id: string; n: number; de: number; codigo: string; tipo: string; meio_fixo: string | null; centavos: number; vencimento: string; status: string; pago_em: string | null; pago_centavos: number | null;
  meio: string | null; parcelas_cartao: number | null; descricao: string | null; pedido_codigo: string; nome: string; produto: string; telefone: string | null; link: string; situacao: Situacao; cliente_chave: string;
  encargos: { dias: number; multa: number; juros: number; total: number } | null; taxa_centavos: number; liquido_centavos: number | null; consultor_centavos: number | null;
  ultimo_toque: { toque: string; em: string } | null; proximo_toque: { toque: string; dia: string } | null; informado_em: string | null; nf_url?: string | null;
}
interface Extrato { itens: Cobranca[]; resumo: { recebido: number; liquido: number; taxas: number; a_receber: number; vencido: number; vence_hoje: number; em_analise: number; qtd: Record<Situacao, number> } }

const SIT: Record<Situacao, [string, Tom]> = {
  paga: ["Paga", "ok"], em_analise: ["Conferir", "info"], vence_hoje: ["Vence hoje", "alerta"], a_vencer: ["A vencer", "neutro"], vencida: ["Vencida", "atraso"], cancelada: ["Cancelada", "neutro"],
};
const MEIO: Record<string, string> = { pix_chave: "Pix (chave)", pix_mp: "Pix automático", cartao_mp: "Cartão", boleto_mp: "Boleto" };
const TOQUE: Record<string, string> = { lembrete: "lembrete", vence_hoje: "vence hoje", vencida: "atraso", criada: "link enviado" };
const FORMA: Record<string, string> = { avista: "À vista", hibrido: "Pix + cartão", playparcela: "PlayParcela", semanal: "Semanal", recorrente: "Mensal", personalizado: "Personalizado" };
export const dBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`;
export const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const maisDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
const paraCent = (s: string) => { const t = s.replace(/[^\d,.]/g, ""); const v = t.includes(",") ? Number(t.replace(/\./g, "").replace(",", ".")) : Number(t); return Number.isFinite(v) ? Math.round(v * 100) : 0; };
const reaisTxt = (c: number) => (c / 100).toFixed(2).replace(".", ",");
const ABERTA: Situacao[] = ["vencida", "em_analise", "vence_hoje", "a_vencer"];
const valorDe = (l: Cobranca) => (l.status === "pago" ? l.pago_centavos ?? l.centavos : l.centavos);

/** Link do WhatsApp (abre a conversa com a mensagem pronta, pelo WhatsApp de quem clicou). */
export function linkWhats(telefone: string | null | undefined, texto: string) {
  const d = (telefone ?? "").replace(/\D/g, "");
  const num = d.length === 10 || d.length === 11 ? `55${d}` : d;
  return num ? `https://wa.me/${num}?text=${encodeURIComponent(texto)}` : `https://wa.me/?text=${encodeURIComponent(texto)}`;
}
function textoCobranca(l: { nome: string; produto: string; centavos: number; vencimento: string; link: string }, atrasada: boolean) {
  const primeiro = l.nome.trim().split(/\s+/)[0];
  return atrasada
    ? `Oi, ${primeiro}! Tudo bem? A parcela de ${brl(l.centavos)} de ${l.produto} venceu em ${dBR(l.vencimento)}. Para regularizar é só pagar por este link (Pix ou cartão): ${l.link}`
    : `Oi, ${primeiro}! Segue o link para pagamento de ${l.produto}: ${brl(l.centavos)}, vencimento ${dBR(l.vencimento)}. Pix ou cartão, direto pelo link: ${l.link}`;
}
const copiar = (t: string, msg = "Link copiado.") => void navigator.clipboard.writeText(t).then(() => toast.success(msg));

function useExtrato(params = "") {
  return useQuery({ queryKey: ["pp-extrato", params], queryFn: () => api.get<Extrato>(`/api/placepay/cobrancas${params ? `?${params}` : ""}`), refetchInterval: 20_000 });
}
function useAcoesCobranca() {
  const qc = useQueryClient();
  const inval = () => { for (const k of ["pp-extrato", "pp-pedidos", "pp-clientes", "pp-pedido"]) qc.invalidateQueries({ queryKey: [k] }); };
  return useMutation({
    mutationFn: ({ url, metodo = "post", corpo }: { url: string; metodo?: "post" | "patch"; corpo?: unknown; ok?: string }) => api[metodo](url, corpo ?? {}),
    onSuccess: (_r, v) => { inval(); toast.success(v.ok ?? "Feito."); },
    onError: (e) => toast.error((e as Error).message),
  });
}

/* ───────── ações rápidas de uma cobrança: só as duas que se usa na lista (o resto fica no painel) ───────── */

function AcoesRapidas({ l, podeBaixar }: { l: Cobranca; podeBaixar: boolean }) {
  const acao = useAcoesCobranca();
  if (!ABERTA.includes(l.situacao)) return null;
  const icone = "inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-canvas hover:text-ink";
  return (
    <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
      {podeBaixar && l.meio_fixo !== "cartao" && (
        <Button size="sm" variant={l.situacao === "em_analise" ? "primary" : "outline"} className="h-8" title="Confirmar que o Pix caiu na conta" disabled={acao.isPending}
          onClick={() => { if (confirm(`Confirmar que ${brl(l.centavos)} de ${l.nome} caiu na conta?`)) acao.mutate({ url: `/api/placepay/cobrancas/${l.id}/recebi`, ok: "Baixa feita: cobrança paga." }); }}>Recebi</Button>
      )}
      <a className={icone} title="Cobrar pelo WhatsApp, com a mensagem pronta" aria-label={`Cobrar ${l.nome} pelo WhatsApp`} href={linkWhats(l.telefone, textoCobranca(l, l.situacao === "vencida"))} target="_blank" rel="noreferrer"><MessageCircle className="h-[18px] w-[18px]" /></a>
      <button type="button" className={icone} title="Copiar o link de pagamento" aria-label={`Copiar o link de ${l.nome}`} onClick={() => copiar(l.link)}><Copy className="h-4 w-4" /></button>
    </div>
  );
}

/* ═══════════════ Visão geral ═══════════════ */

export function VisaoGeral({ onAbrir, onVenda, onIr }: { onAbrir: (id: string) => void; onVenda: (id: string) => void; onIr: (aba: string, filtro?: string) => void }) {
  const me = useMe().data;
  const podeBaixar = !!me && me.papel !== "closer";
  const ext = useExtrato();
  const ped = useQuery({ queryKey: ["pp-pedidos"], queryFn: () => api.get<{ itens: PedidoPP[] }>("/api/placepay/pedidos"), refetchInterval: 30_000 });
  if (!ext.data) return <Spinner />;
  const it = ext.data.itens, hoje = hojeSP(), mes = hoje.slice(0, 7), em7 = maisDias(hoje, 7), em30 = maisDias(hoje, 30);
  const soma = (xs: Cobranca[]) => xs.reduce((t, x) => t + valorDe(x), 0);
  const pagasMes = it.filter((x) => x.situacao === "paga" && x.pago_em && x.pago_em.slice(0, 7) === mes);
  const conferir = it.filter((x) => x.situacao === "em_analise");
  const vencidas = it.filter((x) => x.situacao === "vencida").sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const hojeL = it.filter((x) => x.situacao === "vence_hoje");
  const semana = it.filter((x) => x.situacao === "a_vencer" && x.vencimento <= em7).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const prox30 = it.filter((x) => (x.situacao === "a_vencer" || x.situacao === "vence_hoje") && x.vencimento <= em30);
  const paradas = (ped.data?.itens ?? []).filter((p) => p.status !== "cancelado" && (p.aprovacao?.status === "aguardando" || (p.opcoes?.length && !p.opcao_escolhida)));
  const recentes = it.filter((x) => x.situacao === "paga" && x.pago_em).sort((a, b) => (b.pago_em ?? "").localeCompare(a.pago_em ?? "")).slice(0, 5);
  const grupos: { titulo: string; dica: string; itens: Cobranca[] }[] = [
    { titulo: "Conferir o Pix", dica: "O cliente avisou que pagou. Veja no extrato do banco e confirme.", itens: conferir },
    { titulo: "Vencidas", dica: "Cobre pelo WhatsApp: a mensagem já vai com o link.", itens: vencidas },
    { titulo: "Vencem hoje", dica: "O lembrete do dia sai sozinho quando as mensagens estão ligadas.", itens: hojeL },
  ].filter((g) => g.itens.length);
  const tarefas = conferir.length + vencidas.length + hojeL.length + paradas.length;

  return (
    <div className="space-y-6">
      <div className="card grid grid-cols-2 divide-line max-lg:[&>*:nth-child(n+3)]:border-t max-lg:[&>*:nth-child(even)]:border-l lg:grid-cols-4 lg:divide-x [&>*]:border-line">
        <Numero rotulo="Recebido no mês" valor={soma(pagasMes)} sub={plural(pagasMes.length, "pagamento", "pagamentos")} onClick={() => onIr("cobrancas", "paga")} />
        <Numero rotulo="A receber em 30 dias" valor={soma(prox30)} sub={plural(prox30.length, "cobrança", "cobranças")} onClick={() => onIr("cobrancas", "aberto")} />
        <Numero rotulo="Vencido" valor={soma(vencidas)} sub={plural(vencidas.length, "cobrança em atraso", "cobranças em atraso")} atraso={vencidas.length > 0} onClick={() => onIr("cobrancas", "vencida")} />
        <Numero rotulo="Para conferir" valor={soma(conferir)} sub={plural(conferir.length, "pagamento avisado", "pagamentos avisados")} onClick={() => onIr("cobrancas", "em_analise")} />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="space-y-3">
          <TituloSecao lado={tarefas > 0 && <span className="text-sm text-ink-muted">{plural(tarefas, "pendência", "pendências")}</span>}>Para fazer agora</TituloSecao>
          <Moldura vazio={!tarefas && "Tudo em dia. Quando algo vencer ou um cliente avisar que pagou, aparece aqui."}>
            {grupos.map((g) => <Grupo key={g.titulo} {...g} onAbrir={onAbrir} podeBaixar={podeBaixar} />)}
            {!!paradas.length && <div className="border-t border-line first:border-t-0">
              <CabecaGrupo titulo="Vendas paradas" dica="Sem a aprovação do gestor ou a escolha do cliente, nenhuma cobrança nasce." total={paradas.reduce((t, x) => t + x.total_centavos, 0)} />
              <ul>{paradas.map((p) => (
                <li key={p.id} className="border-t border-line/70"><button type="button" onClick={() => onVenda(p.id)} className="flex w-full items-center gap-4 px-5 py-3 text-left hover:bg-canvas/70">
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.nome}</span><span className="block truncate text-[13px] text-ink-muted">{p.produto}, {p.aprovacao?.status === "aguardando" ? "esperando o gestor" : "cliente escolhendo a condição"}</span></span>
                  <span className="font-semibold tabular-nums">{brl(p.total_centavos)}</span><ChevronRight className="h-4 w-4 text-ink-soft" />
                </button></li>
              ))}</ul>
            </div>}
          </Moldura>
        </section>

        <div className="space-y-6">
          <Resumo titulo="Próximos 7 dias" itens={semana.map((l) => ({ id: l.id, nome: l.nome, quando: l.vencimento, valor: l.centavos }))} vazio="Nada vence nos próximos 7 dias." onAbrir={onAbrir} />
          <Resumo titulo="Últimos recebimentos" itens={recentes.map((l) => ({ id: l.id, nome: l.nome, quando: l.pago_em!, valor: valorDe(l) }))} vazio="Nenhum pagamento recebido ainda." onAbrir={onAbrir} />
        </div>
      </div>
    </div>
  );
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
function Numero({ rotulo, valor, sub, atraso, onClick }: { rotulo: string; valor: number; sub: string; atraso?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="min-w-0 px-5 py-4 text-left transition-colors hover:bg-canvas/70">
      <span className="block text-sm text-ink-muted">{rotulo}</span>
      <span className={cn("mt-1 block truncate text-xl font-semibold tabular-nums tracking-tight sm:text-2xl", atraso && "text-coral-700")}>{brl(valor)}</span>
      <span className="mt-0.5 block text-[13px] text-ink-muted">{sub}</span>
    </button>
  );
}
function CabecaGrupo({ titulo, dica, total }: { titulo: string; dica: string; total: number }) {
  return <div className="flex items-start justify-between gap-4 px-5 pb-3 pt-4"><div><p className="font-semibold">{titulo}</p><p className="text-[13px] text-ink-muted">{dica}</p></div><span className="whitespace-nowrap text-sm tabular-nums text-ink-muted">{brl(total)}</span></div>;
}
function Grupo({ titulo, dica, itens, onAbrir, podeBaixar }: { titulo: string; dica: string; itens: Cobranca[]; onAbrir: (id: string) => void; podeBaixar: boolean }) {
  const [todos, setTodos] = useState(false);
  return (
    <div className="border-t border-line first:border-t-0">
      <CabecaGrupo titulo={titulo} dica={dica} total={itens.reduce((t, x) => t + x.centavos, 0)} />
      <ul>{(todos ? itens : itens.slice(0, 5)).map((l) => (
        <li key={l.id} onClick={() => onAbrir(l.id)} className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-2 border-t border-line/70 px-5 py-3 hover:bg-canvas/70">
          <span className="min-w-[45%] flex-1"><button type="button" className="block max-w-full truncate text-left font-medium">{l.nome}</button>
            <span className="block truncate text-[13px] text-ink-muted">{l.produto}{l.de > 1 ? `, ${l.n}ª de ${l.de}` : ""}, {l.situacao === "vencida" ? <span className="text-coral-700">venceu {dia(l.vencimento)}</span> : `vence ${dia(l.vencimento)}`}</span></span>
          <span className="text-right font-semibold tabular-nums">{brl(l.centavos)}</span>
          <AcoesRapidas l={l} podeBaixar={podeBaixar} />
        </li>
      ))}</ul>
      {itens.length > 5 && <button type="button" onClick={() => setTodos(!todos)} className="w-full border-t border-line/70 py-2.5 text-sm font-medium text-ink-muted hover:text-ink">{todos ? "Mostrar menos" : `Ver as ${itens.length}`}</button>}
    </div>
  );
}
function Resumo({ titulo, itens, vazio, onAbrir }: { titulo: string; itens: { id: string; nome: string; quando: string; valor: number }[]; vazio: string; onAbrir: (id: string) => void }) {
  return (
    <section className="space-y-3"><TituloSecao>{titulo}</TituloSecao>
      <div className="card overflow-hidden">{!itens.length ? <p className="px-5 py-6 text-sm text-ink-muted">{vazio}</p> : (
        <ul className="divide-y divide-line/70">{itens.map((l) => (
          <li key={l.id}><button type="button" onClick={() => onAbrir(l.id)} className="flex w-full items-center gap-3 px-5 py-3 text-left text-sm hover:bg-canvas/70">
            <span className="min-w-0 flex-1"><span className="block truncate font-medium">{l.nome}</span><span className="block text-[13px] text-ink-muted">{dia(l.quando)}</span></span><span className="font-semibold tabular-nums">{brl(l.valor)}</span>
          </button></li>
        ))}</ul>)}</div>
    </section>
  );
}

/* ═══════════════ Cobranças (tabela) ═══════════════ */

const FILTROS: { k: string; rotulo: string; sits: Situacao[] | null }[] = [
  { k: "aberto", rotulo: "Em aberto", sits: ["vencida", "em_analise", "vence_hoje", "a_vencer"] }, { k: "vencida", rotulo: "Vencidas", sits: ["vencida"] },
  { k: "em_analise", rotulo: "Para conferir", sits: ["em_analise"] }, { k: "vence_hoje", rotulo: "Vence hoje", sits: ["vence_hoje"] },
  { k: "a_vencer", rotulo: "A vencer", sits: ["a_vencer"] }, { k: "paga", rotulo: "Pagas", sits: ["paga"] }, { k: "cancelada", rotulo: "Canceladas", sits: ["cancelada"] }, { k: "todas", rotulo: "Todas", sits: null },
];

export function TabelaCobrancas({ filtroInicial, onAbrir }: { filtroInicial?: string; onAbrir: (id: string) => void }) {
  const me = useMe().data;
  const podeBaixar = !!me && me.papel !== "closer";
  const [filtro, setFiltro] = useState(filtroInicial || "aberto");
  useEffect(() => { if (filtroInicial) setFiltro(filtroInicial); }, [filtroInicial]);
  const [q, setQ] = useState(""); const [busca, setBusca] = useState("");
  const [campo, setCampo] = useState<"vencimento" | "pago_em">("vencimento");
  const [de, setDe] = useState(""); const [ate, setAte] = useState(""); const [verPeriodo, setVerPeriodo] = useState(false);
  useEffect(() => { const t = setTimeout(() => setBusca(q), 300); return () => clearTimeout(t); }, [q]);
  const params = new URLSearchParams(Object.entries({ q: busca, campo, de, ate }).filter(([, v]) => v) as [string, string][]).toString();
  const ext = useExtrato(params);
  const todas = ext.data?.itens ?? [];
  const f = FILTROS.find((x) => x.k === filtro) ?? FILTROS[0];
  const linhas = useMemo(() => {
    const ls = f.sits ? todas.filter((x) => f.sits!.includes(x.situacao)) : todas;
    // aberto: o mais urgente primeiro (vencidas mais antigas no topo); pagas: o pagamento mais recente primeiro
    return [...ls].sort((a, b) => (filtro === "paga" ? (b.pago_em ?? "").localeCompare(a.pago_em ?? "") : f.sits && f.sits.every((s) => ABERTA.includes(s)) ? a.vencimento.localeCompare(b.vencimento) : b.vencimento.localeCompare(a.vencimento)));
  }, [todas, filtro, f]);
  const conta = (sits: Situacao[] | null) => (sits ? todas.filter((x) => sits.includes(x.situacao)).length : todas.length);
  const total = linhas.reduce((t, x) => t + (x.status === "cancelado" ? 0 : valorDe(x)), 0);

  function exportar() {
    const cab = ["Vencimento", "Pago em", "Cliente", "WhatsApp", "Produto", "Parcela", "Valor", "Situação", "Meio", "Taxa", "Líquido", "Código", "Link"];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = linhas.map((l) => [dBR(l.vencimento), l.pago_em ? dBR(l.pago_em.slice(0, 10)) : "", l.nome, l.telefone ?? "", l.produto, l.de > 1 ? `${l.n}/${l.de}` : "única", reaisTxt(valorDe(l)), SIT[l.situacao][0], MEIO[l.meio ?? ""] ?? "", reaisTxt(l.taxa_centavos), l.liquido_centavos != null ? reaisTxt(l.liquido_centavos) : "", l.codigo, l.link]);
    const csv = "﻿" + [cab, ...rows].map((r) => r.map(esc).join(";")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = `cobrancas-${filtro}-${hojeSP()}.csv`; a.click();
  }

  const periodo = !!(de || ate);
  return (
    <Moldura
      ferramentas={<>
        <Filtros value={filtro} onChange={setFiltro} items={FILTROS.map((x) => ({ value: x.k, label: x.rotulo, n: conta(x.sits), fixo: x.k === "aberto" || x.k === "todas" }))} />
        <div className="flex w-full flex-wrap items-center gap-2 xl:w-auto">
          <Busca value={q} onChange={setQ} placeholder="Cliente, CPF/CNPJ ou código" className="flex-1" />
          <Button size="sm" variant="outline" className="h-9" aria-expanded={verPeriodo || periodo} onClick={() => setVerPeriodo(!verPeriodo)}><CalendarClock className="h-4 w-4" />Período</Button>
          <Button size="sm" variant="outline" className="h-9" onClick={exportar} disabled={!linhas.length} title="Baixar esta lista em planilha (CSV)"><Download className="h-4 w-4" />Planilha</Button>
        </div>
        {(verPeriodo || periodo) && <div className="flex w-full flex-wrap items-center gap-2 border-t border-line pt-2.5 text-sm">
          <Select aria-label="Data usada no período" value={campo} onChange={(e) => setCampo(e.target.value as "vencimento")} className="h-9 w-40 py-0 text-sm"><option value="vencimento">Vencimento</option><option value="pago_em">Pagamento</option></Select>
          <span className="text-ink-muted">de</span><Input type="date" aria-label="De" value={de} onChange={(e) => setDe(e.target.value)} className="h-9 w-40 text-sm" /><span className="text-ink-muted">até</span><Input type="date" aria-label="Até" value={ate} onChange={(e) => setAte(e.target.value)} className="h-9 w-40 text-sm" />
          {periodo && <Button size="sm" variant="ghost" onClick={() => { setDe(""); setAte(""); }}><X className="h-4 w-4" />Limpar período</Button>}
        </div>}
      </>}
      vazio={!ext.data ? <Spinner /> : !linhas.length ? (q || periodo ? "Nenhuma cobrança com essa busca. Mude o filtro ou o período." : "Nenhuma cobrança aqui.") : undefined}
      rodape={<><span>{plural(linhas.length, "cobrança", "cobranças")}</span><b className="tabular-nums text-ink">{brl(total)}</b></>}>
      <table className="w-full text-sm">
        <thead><tr className="border-b border-line">
          <th className={TH}>Cliente</th><th className={cn(TH, "hidden md:table-cell")}>Produto</th><th className={TH}>{filtro === "paga" ? "Pago em" : "Vencimento"}</th>
          <th className={cn(TH, "hidden sm:table-cell")}>Situação</th><th className={cn(TH, "text-right")}>Valor</th><th className={cn(TH, "hidden sm:table-cell")}><span className="sr-only">Ações</span></th>
        </tr></thead>
        <tbody className="divide-y divide-line/70">{linhas.map((l) => (
          <tr key={l.id} onClick={() => onAbrir(l.id)} className={TR}>
            <td className={cn(TD, "max-w-[230px]")}><button type="button" className="block max-w-full truncate text-left font-medium">{l.nome}</button><span className="block truncate text-[13px] text-ink-muted md:hidden">{l.produto}</span></td>
            <td className={cn(TD, "hidden max-w-[240px] md:table-cell")}><span className="block truncate">{l.produto}</span><span className="block truncate text-[13px] text-ink-muted">{l.de > 1 ? `Parcela ${l.n} de ${l.de}` : "Parcela única"}</span></td>
            <td className={cn(TD, "whitespace-nowrap tabular-nums")}>{dia(filtro === "paga" && l.pago_em ? l.pago_em : l.vencimento)}<span className="sm:hidden"><br /><Status tom={SIT[l.situacao][1]}>{SIT[l.situacao][0]}</Status></span></td>
            <td className={cn(TD, "hidden sm:table-cell")}><Status tom={SIT[l.situacao][1]}>{SIT[l.situacao][0]}{l.situacao === "vencida" && l.encargos ? ` há ${plural(l.encargos.dias, "dia", "dias")}` : ""}</Status></td>
            <td className={cn(TD, "whitespace-nowrap text-right font-semibold tabular-nums")}>{brl(valorDe(l))}{l.encargos && l.encargos.total > l.centavos && <span className="block text-[13px] font-normal text-ink-muted">com atraso {brl(l.encargos.total)}</span>}</td>
            <td className={cn(TD, "hidden sm:table-cell")}><AcoesRapidas l={l} podeBaixar={podeBaixar} /></td>
          </tr>
        ))}</tbody>
      </table>
    </Moldura>
  );
}

/* ═══════════════ Painel lateral: uma cobrança ═══════════════ */

export function PainelCobranca({ id, onFechar, onVenda }: { id: string | null; onFechar: () => void; onVenda: (pedidoId: string) => void }) {
  const me = useMe().data;
  const podeEditar = !!me && me.papel !== "closer";
  const ext = useExtrato();
  const l = ext.data?.itens.find((x) => x.id === id) ?? null;
  const acao = useAcoesCobranca();
  const [f, setF] = useState({ valor: "", venc: "", descricao: "", nf: "" });
  useEffect(() => { if (l) setF({ valor: reaisTxt(l.centavos), venc: l.vencimento, descricao: l.descricao ?? "", nf: l.nf_url ?? "" }); }, [l?.id, l?.centavos, l?.vencimento, l?.descricao, l?.nf_url]); // eslint-disable-line react-hooks/exhaustive-deps
  const pendente = l?.status === "pendente";
  const aberta = !!l && ABERTA.includes(l.situacao);

  async function salvar() {
    if (!l) return;
    const corpo: Record<string, unknown> = {};
    if (pendente && paraCent(f.valor) !== l.centavos) corpo.centavos = paraCent(f.valor);
    if (pendente && f.venc !== l.vencimento) corpo.vencimento = f.venc;
    if ((f.descricao.trim() || null) !== (l.descricao ?? null)) corpo.descricao = f.descricao.trim() || null;
    const nfMudou = (f.nf.trim() || null) !== (l.nf_url ?? null);
    if (!Object.keys(corpo).length && !nfMudou) { toast.message("Nada mudou."); return; }
    if (Object.keys(corpo).length) await acao.mutateAsync({ url: `/api/placepay/cobrancas/${l.id}`, metodo: "patch", corpo, ok: "Cobrança atualizada. A régua de avisos acompanha." });
    if (nfMudou) await acao.mutateAsync({ url: `/api/placepay/cobrancas/${l.id}/nf`, corpo: { nf_url: f.nf.trim() || null }, ok: "Nota fiscal salva." });
  }

  return (
    <Dialog open={!!id} onOpenChange={(v) => !v && onFechar()} side size="md" title={l ? l.nome : "Cobrança"} description={l ? `${l.produto} · ${l.de > 1 ? `parcela ${l.n} de ${l.de}` : "parcela única"} · ${l.codigo}` : undefined}>
      {!l ? <Spinner /> : (
        <div className="space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div><p className="text-3xl font-semibold tabular-nums tracking-tight">{brl(valorDe(l))}</p><p className="mt-1 text-sm text-ink-muted">{l.status === "pago" && l.pago_em ? `pago em ${dBR(l.pago_em.slice(0, 10))} · ${MEIO[l.meio ?? ""] ?? ""}${l.parcelas_cartao && l.parcelas_cartao > 1 ? ` ${l.parcelas_cartao}×` : ""}` : `vence ${dBR(l.vencimento)}`}</p></div>
            <Status tom={SIT[l.situacao][1]}>{SIT[l.situacao][0]}</Status>
          </div>
          {l.status === "pago" && <p className="text-sm text-ink-muted">Taxa {brl(l.taxa_centavos)} · líquido <b className="text-ink">{brl(l.liquido_centavos ?? 0)}</b>{l.consultor_centavos ? ` · consultor ${brl(l.consultor_centavos)}` : ""}</p>}
          {l.encargos && l.encargos.total > l.centavos && <p className="rounded-xl bg-coral-50 px-3 py-2 text-sm text-coral-700 ring-1 ring-coral-200">{l.encargos.dias} dia{l.encargos.dias === 1 ? "" : "s"} de atraso: o link já cobra {brl(l.encargos.total)} (multa {brl(l.encargos.multa)} + juros {brl(l.encargos.juros)}).</p>}

          <section className="space-y-2">
            <TituloSecao>Link de pagamento</TituloSecao>
            <div className="flex gap-2"><Input readOnly value={l.link} onFocus={(e) => e.currentTarget.select()} /><Button variant="outline" onClick={() => copiar(l.link)}><Copy className="h-4 w-4" /></Button><a href={l.link} target="_blank" rel="noreferrer" className="inline-flex items-center rounded-xl px-3 ring-1 ring-line hover:bg-canvas" title="Abrir como o cliente vê"><ExternalLink className="h-4 w-4" /></a></div>
            {aberta && <div className="flex flex-wrap gap-2">
              <a href={linkWhats(l.telefone, textoCobranca(l, l.situacao === "vencida"))} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-sm font-semibold text-white hover:bg-emerald-700"><MessageCircle className="h-4 w-4" />Abrir no meu WhatsApp</a>
              <Button variant="outline" disabled={acao.isPending} onClick={() => acao.mutate({ url: `/api/placepay/cobrancas/${l.id}/lembrar`, ok: "Lembrete enviado pelo WhatsApp do sistema." })}><Bell className="h-4 w-4" />Enviar pelo sistema</Button>
              {podeEditar && l.meio_fixo !== "cartao" && <Button variant={l.situacao === "em_analise" ? "primary" : "outline"} onClick={() => { if (confirm(`Confirmar que ${brl(l.centavos)} de ${l.nome} caiu na conta?`)) acao.mutate({ url: `/api/placepay/cobrancas/${l.id}/recebi`, ok: "Baixa feita: cobrança paga." }); }}><Check className="h-4 w-4" />Recebi</Button>}
            </div>}
            <p className="text-xs text-ink-muted">{l.ultimo_toque ? `Último aviso: ${TOQUE[l.ultimo_toque.toque] ?? l.ultimo_toque.toque} em ${dBR(l.ultimo_toque.em.slice(0, 10))}` : "Nenhum aviso enviado ainda"}{l.proximo_toque ? ` · próximo: ${TOQUE[l.proximo_toque.toque] ?? l.proximo_toque.toque} em ${dBR(l.proximo_toque.dia)}` : ""}{!l.telefone ? " · sem WhatsApp do cliente (edite na venda)" : ""}</p>
          </section>

          {podeEditar && l.status !== "cancelado" && (
            <section className="space-y-3 border-t border-line pt-4">
              <TituloSecao>Editar</TituloSecao>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Valor (R$)" hint={!pendente ? "só em cobrança pendente" : undefined}><Input inputMode="decimal" disabled={!pendente} value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} /></Field>
                <Field label="Vencimento" hint={!pendente ? "só em cobrança pendente" : undefined}><Input type="date" min={hojeSP()} disabled={!pendente} value={f.venc} onChange={(e) => setF({ ...f, venc: e.target.value })} /></Field>
              </div>
              <Field label="Descrição desta parcela (o cliente vê)"><Input value={f.descricao} maxLength={80} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder="ex.: entrada, 2ª parcela, mensalidade de janeiro" /></Field>
              <Field label="Link da nota fiscal" hint="Vai junto no lembrete e no aviso do dia."><div className="flex gap-2"><FileText className="mt-2.5 h-4 w-4 shrink-0 text-ink-muted" /><Input value={f.nf} onChange={(e) => setF({ ...f, nf: e.target.value })} placeholder="https://…" /></div></Field>
              <Button loading={acao.isPending} onClick={() => void salvar()}><CalendarClock className="h-4 w-4" />Salvar alterações</Button>
            </section>
          )}

          <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-4">
            <Button variant="ghost" onClick={() => { onFechar(); onVenda(l.pedido_id); }}>Ver a venda completa ({l.pedido_codigo})<ChevronRight className="h-4 w-4" /></Button>
            {podeEditar && aberta && <Button variant="ghost" className="text-coral-600" onClick={() => { if (confirm("Cancelar só esta cobrança? As outras da venda continuam.")) acao.mutate({ url: `/api/placepay/cobrancas/${l.id}/cancelar`, ok: "Cobrança cancelada." }, { onSuccess: onFechar }); }}><Trash2 className="h-4 w-4" />Cancelar cobrança</Button>}
          </div>
        </div>
      )}
    </Dialog>
  );
}

/* ═══════════════ Vendas (tabela de pedidos) ═══════════════ */

const ST_PED: Record<string, [string, Tom]> = { aberto: ["Aguardando pagamento", "neutro"], parcial: ["Pagando", "info"], pago: ["Quitada", "ok"], cancelado: ["Cancelada", "neutro"] };
function situacaoVenda(p: PedidoPP): [string, Tom] {
  if (p.status !== "cancelado" && p.aprovacao?.status === "aguardando") return ["Esperando o gestor", "alerta"];
  if (p.status !== "cancelado" && p.opcoes?.length && !p.opcao_escolhida) return ["Cliente escolhendo", "alerta"];
  if (p.status !== "cancelado" && p.status !== "pago" && p.cobrancas.some((c) => c.vencida)) return ["Em atraso", "atraso"];
  return ST_PED[p.status] ?? [p.status, "neutro"];
}

export function TabelaVendas({ onAbrir }: { onAbrir: (id: string) => void }) {
  const q = useQuery({ queryKey: ["pp-pedidos"], queryFn: () => api.get<{ itens: PedidoPP[] }>("/api/placepay/pedidos"), refetchInterval: 30_000 });
  const [busca, setBusca] = useState(""); const [so, setSo] = useState<"ativas" | "dados" | "atraso" | "quitadas" | "canceladas" | "todas">("ativas");
  if (!q.data) return <Spinner />;
  const t = busca.trim().toLowerCase();
  const pago = (p: PedidoPP) => p.cobrancas.filter((c) => c.status === "pago").reduce((s, c) => s + c.centavos, 0);
  const filtros = { ativas: (p: PedidoPP) => p.status === "aberto" || p.status === "parcial", dados: (p: PedidoPP) => p.status !== "cancelado" && !!p.contrato_dados_em, atraso: (p: PedidoPP) => p.status !== "cancelado" && p.cobrancas.some((c) => c.vencida), quitadas: (p: PedidoPP) => p.status === "pago", canceladas: (p: PedidoPP) => p.status === "cancelado", todas: () => true };
  const it = q.data.itens.filter((p) => filtros[so](p) && (!t || `${p.nome} ${p.produto} ${p.codigo}`.toLowerCase().includes(t)));
  const rot = { ativas: "Ativas", dados: "Dados preenchidos", atraso: "Em atraso", quitadas: "Quitadas", canceladas: "Canceladas", todas: "Todas" } as const;
  const total = it.reduce((x, p) => x + (p.status === "cancelado" ? 0 : p.total_centavos), 0);
  return (
    <Moldura
      ferramentas={<>
        <Filtros value={so} onChange={setSo} items={(Object.keys(rot) as (keyof typeof rot)[]).map((k) => ({ value: k, label: rot[k], n: q.data.itens.filter(filtros[k]).length, fixo: k === "ativas" || k === "dados" || k === "todas" }))} />
        <Busca value={busca} onChange={setBusca} placeholder="Cliente, produto ou código" />
      </>}
      vazio={it.length ? undefined : t ? "Nenhuma venda com essa busca." : so === "dados" ? "Nenhum cliente preencheu os dados ainda." : "Nenhuma venda aqui. Crie uma em Novo link de pagamento."}
      rodape={<><span>{plural(it.length, "venda", "vendas")}</span><b className="tabular-nums text-ink">{brl(total)}</b></>}>
      <table className="w-full text-sm">
        <thead><tr className="border-b border-line">
          <th className={TH}>Cliente</th><th className={cn(TH, "hidden md:table-cell")}>Produto</th><th className={cn(TH, "hidden sm:table-cell")}>Dados do cliente</th><th className={cn(TH, "hidden lg:table-cell")}>Situação</th><th className={cn(TH, "text-right")}>Pago de total</th>
        </tr></thead>
        <tbody className="divide-y divide-line/70">{it.map((p) => {
          const pg = pago(p), pct = p.total_centavos ? Math.min(100, Math.round((pg * 100) / p.total_centavos)) : 0; const [r, tom] = situacaoVenda(p), n = p.cobrancas.filter((c) => c.status !== "cancelado").length;
          return (
            <tr key={p.id} onClick={() => onAbrir(p.id)} className={TR}>
              <td className={cn(TD, "max-w-[240px]")}><button type="button" className="block max-w-full truncate text-left font-medium">{p.nome}</button><span className="block truncate text-[13px] text-ink-muted">Criada em {dia(p.criado_em)}</span><span className="mt-1 block lg:hidden"><Status tom={tom}>{r}</Status></span></td>
              <td className={cn(TD, "hidden max-w-[220px] md:table-cell")}><span className="block truncate">{p.produto}</span><span className="block text-[13px] text-ink-muted">{n > 1 ? `${n} parcelas` : FORMA[p.forma] ?? p.forma}</span></td>
              <td className={cn(TD, "hidden sm:table-cell")}><StatusDados p={p} /></td>
              <td className={cn(TD, "hidden lg:table-cell")}><Status tom={tom}>{r}</Status></td>
              <td className={cn(TD, "text-right sm:w-44")}><span className="block whitespace-nowrap font-semibold tabular-nums">{brl(p.total_centavos)}</span>
                <span className="mt-1.5 flex items-center justify-end gap-2 whitespace-nowrap text-[13px] tabular-nums text-ink-muted"><span className="hidden h-1 w-16 sm:block overflow-hidden rounded-full bg-line"><span className="block h-full bg-emerald-500" style={{ width: `${pct}%` }} /></span>{pct}% pago</span></td>
            </tr>
          );
        })}</tbody>
      </table>
    </Moldura>
  );
}

/* ═══════════════ Painel lateral: uma venda ═══════════════ */

interface PedidoCompleto extends PedidoPP, Pick<PedidoDados, "contrato_dados" | "discord"> { telefone: string | null; email: string | null; documento: string | null; descricao: string | null }

export function PainelVenda({ id, onFechar, onCobranca, onNovaCobranca }: { id: string | null; onFechar: () => void; onCobranca: (id: string) => void; onNovaCobranca: (pedidoId: string) => void }) {
  const me = useMe().data;
  const podeEditar = !!me && me.papel !== "closer";
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["pp-pedido", id], enabled: !!id, queryFn: () => api.get<PedidoCompleto>(`/api/placepay/pedidos/${id}`) });
  const p = q.data;
  const [f, setF] = useState({ nome: "", telefone: "", email: "", documento: "", produto: "", descricao: "" });
  useEffect(() => { if (p) setF({ nome: p.nome, telefone: p.telefone ?? "", email: p.email ?? "", documento: p.documento ?? "", produto: p.produto, descricao: p.descricao ?? "" }); }, [p]);
  const inval = () => { for (const k of ["pp-pedido", "pp-pedidos", "pp-extrato", "pp-clientes"]) qc.invalidateQueries({ queryKey: [k] }); };
  const salvar = useMutation({ mutationFn: () => api.patch(`/api/placepay/pedidos/${id}`, { nome: f.nome, telefone: f.telefone || null, email: f.email || null, documento: f.documento || null, produto: f.produto, descricao: f.descricao || null }), onSuccess: () => { toast.success("Venda atualizada."); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const whats = useMutation({ mutationFn: () => api.post<{ ok: boolean; erro: string | null }>(`/api/placepay/pedidos/${id}/whatsapp`, {}), onSuccess: (r) => { if (r.ok) toast.success("Link enviado pelo WhatsApp do sistema."); else toast.error(r.erro ?? "Não enviou."); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const cancelar = useMutation({ mutationFn: () => api.post(`/api/placepay/pedidos/${id}/cancelar`, {}), onSuccess: () => { toast.success("Venda cancelada: as cobranças em aberto e os lembretes pararam."); inval(); onFechar(); }, onError: (e) => toast.error((e as Error).message) });
  const pago = p ? p.cobrancas.filter((c) => c.status === "pago").reduce((s, c) => s + c.centavos, 0) : 0;
  const prox = p?.cobrancas.find((c) => c.status === "pendente" || c.status === "em_analise");
  const msg = p ? `Oi, ${p.nome.trim().split(/\s+/)[0]}! Segue o link para pagamento de ${p.produto}${prox ? ` (próxima parcela ${brl(prox.centavos)}, vence ${dBR(prox.vencimento)})` : ""}. Pix ou cartão, direto pelo link: ${p.link}` : "";

  return (
    <Dialog open={!!id} onOpenChange={(v) => !v && onFechar()} side size="lg" title={p ? p.nome : "Venda"} description={p ? `${p.produto}, criada em ${dia(p.criado_em)}. Código ${p.codigo}` : undefined}>
      {!p ? <Spinner /> : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div><p className="text-3xl font-semibold tabular-nums tracking-tight">{brl(p.total_centavos)}</p>
              <p className="mt-1 text-sm text-ink-muted">{pago ? `${brl(pago)} pago, faltam ${brl(Math.max(0, p.total_centavos - pago))}` : "Nada pago ainda"}</p></div>
            <Status tom={situacaoVenda(p)[1]}>{situacaoVenda(p)[0]}</Status>
          </div>

          <DadosDoCliente id={p.id} p={p} telefone={p.telefone} onMudou={inval} />

          <section className="space-y-2">
            <TituloSecao lado={podeEditar && p.status !== "cancelado" && <Button size="sm" variant="ghost" onClick={() => { onFechar(); onNovaCobranca(p.id); }}><Plus className="h-3.5 w-3.5" />Nova cobrança</Button>}>Parcelas</TituloSecao>
            {!p.cobrancas.length ? <p className="text-sm text-ink-muted">Nenhuma cobrança gerada ainda (aguardando aprovação ou a escolha do cliente).</p> : (
              <ul className="divide-y divide-line rounded-2xl ring-1 ring-line">{p.cobrancas.map((c) => {
                const sit: Situacao = c.status === "pago" ? "paga" : c.status === "cancelado" ? "cancelada" : c.status === "em_analise" ? "em_analise" : c.vencida ? "vencida" : c.vencimento === hojeSP() ? "vence_hoje" : "a_vencer";
                return (
                  <li key={c.id}><button type="button" onClick={() => onCobranca(c.id)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-left text-sm hover:bg-canvas/70">
                    <span className="w-24 whitespace-nowrap tabular-nums">{dia(c.vencimento)}</span>
                    <span className="min-w-0 flex-1 truncate text-ink-muted">{c.tipo === "entrada" ? "Entrada" : c.tipo === "unica" ? "Parcela única" : `${c.n}ª parcela`}{c.meio_fixo ? `, só ${c.meio_fixo === "cartao" ? "cartão" : "Pix"}` : ""}</span>
                    <Status tom={SIT[sit][1]}>{SIT[sit][0]}</Status><span className="w-24 text-right font-semibold tabular-nums">{brl(c.centavos)}</span>
                  </button></li>
                );
              })}</ul>
            )}
          </section>

          <section className="space-y-2">
            <TituloSecao>Link de pagamento</TituloSecao>
            <div className="flex gap-2"><Input readOnly value={p.link} onFocus={(e) => e.currentTarget.select()} /><Button variant="outline" onClick={() => copiar(p.link)}><Copy className="h-4 w-4" /></Button><a href={p.link} target="_blank" rel="noreferrer" className="inline-flex items-center rounded-xl px-3 ring-1 ring-line hover:bg-canvas" title="Abrir como o cliente vê"><ExternalLink className="h-4 w-4" /></a></div>
            {p.status !== "cancelado" && p.status !== "pago" && <div className="flex flex-wrap gap-2">
              <a href={linkWhats(p.telefone, msg)} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-sm font-semibold text-white hover:bg-emerald-700"><MessageCircle className="h-4 w-4" />Abrir no meu WhatsApp</a>
              <Button variant="outline" loading={whats.isPending} onClick={() => whats.mutate()}><Bell className="h-4 w-4" />Enviar pelo sistema</Button>
            </div>}
            {p.whatsapp_em && <p className="text-xs text-ink-muted">Enviado pelo sistema em {dBR(p.whatsapp_em.slice(0, 10))}</p>}
            {p.whatsapp_erro && <p className="text-xs text-coral-600">Último envio falhou: {p.whatsapp_erro}</p>}
          </section>

          <details className="rounded-2xl ring-1 ring-line">
            <summary className="cursor-pointer px-4 py-2.5 text-sm font-semibold">Editar a venda</summary>
            <div className="space-y-3 p-4 pt-1">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Cliente"><Input disabled={!podeEditar} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Field>
              <Field label="WhatsApp"><Input disabled={!podeEditar} inputMode="tel" value={f.telefone} onChange={(e) => setF({ ...f, telefone: e.target.value })} placeholder="(11) 98888-7777" /></Field>
              <Field label="E-mail"><Input disabled={!podeEditar} type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
              <Field label="CPF/CNPJ"><Input disabled={!podeEditar} value={f.documento} onChange={(e) => setF({ ...f, documento: e.target.value })} /></Field>
              <Field label="Produto"><Input disabled={!podeEditar} value={f.produto} onChange={(e) => setF({ ...f, produto: e.target.value })} /></Field>
              <Field label="Forma"><Input disabled value={FORMA[p.forma] ?? p.forma} /></Field>
            </div>
            <Field label="Descrição (o cliente vê no link)"><Textarea disabled={!podeEditar} rows={2} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></Field>
            {podeEditar && <Button loading={salvar.isPending} onClick={() => salvar.mutate()}>Salvar dados da venda</Button>}
            <p className="text-xs text-ink-muted">Valor e vencimento de cada parcela: clique na parcela acima.</p>
            </div>
          </details>

          <details className="rounded-2xl ring-1 ring-line">
            <summary className="cursor-pointer px-4 py-2.5 text-sm font-semibold">Contrato, aprovação e detalhes</summary>
            <div className="p-3"><CartaoPedido p={p} onMudou={inval} /></div>
          </details>

          {podeEditar && p.status !== "cancelado" && p.status !== "pago" && (
            <div className="flex justify-end border-t border-line pt-4"><Button variant="ghost" className="text-coral-600" loading={cancelar.isPending} onClick={() => { if (confirm(`Cancelar a venda ${p.codigo}? As cobranças em aberto e os lembretes param (o que já foi pago fica).`)) cancelar.mutate(); }}><Trash2 className="h-4 w-4" />Cancelar venda</Button></div>
          )}
        </div>
      )}
    </Dialog>
  );
}

/* ═══════════════ Link de pagamento rápido ═══════════════ */

interface CfgVendas { produtos: { id: string; nome: string; preco_centavos: number | null }[]; cartao: { opcoes_sem_juros: number[]; padrao_sem_juros: number }; cartao_disponivel: boolean; pix_chave_ok: boolean; pix_mp_disponivel: boolean }
interface ClienteBase { id: string; nome: string; empresa: string | null; email: string | null; telefone: string | null }

export function LinkRapido({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const qc = useQueryClient();
  const cfg = useQuery({ queryKey: ["pp-config"], enabled: aberto, queryFn: () => api.get<{ vendas: CfgVendas }>("/api/placepay/config") });
  const clientes = useQuery({ queryKey: ["clientes"], enabled: aberto, queryFn: () => api.get<{ items: ClienteBase[] }>("/api/clientes") });
  const vazio = { cliente_id: "", nome: "", telefone: "", email: "", documento: "", produto: "", descricao: "", valor: "", venc: hojeSP(), meio: "livre" as "livre" | "pix" | "cartao", semJuros: 1, enviar: true };
  const [f, setF] = useState(vazio);
  const [busca, setBusca] = useState("");
  const [feito, setFeito] = useState<{ link: string; aguardando: boolean; whats: { ok: boolean; erro: string | null } | null } | null>(null);
  useEffect(() => { if (aberto) { setF(vazio); setFeito(null); setBusca(""); } }, [aberto]); // eslint-disable-line react-hooks/exhaustive-deps
  const v = cfg.data?.vendas;
  useEffect(() => { if (v) setF((x) => ({ ...x, semJuros: v.cartao.padrao_sem_juros || 1 })); }, [v]);
  const achados = busca.trim().length >= 2 ? (clientes.data?.items ?? []).filter((c) => `${c.nome} ${c.empresa ?? ""} ${c.email ?? ""}`.toLowerCase().includes(busca.trim().toLowerCase())).slice(0, 6) : [];
  const cent = paraCent(f.valor);
  const criar = useMutation({
    mutationFn: () => api.post<{ link: string; aprovacao?: { status: string }; whatsapp: { ok: boolean; erro: string | null } | null }>("/api/placepay/pedidos", {
      produto: f.produto.trim(), descricao: f.descricao.trim() || null, total_centavos: cent, forma: "personalizado",
      blocos: [{ tipo: "avulsa", centavos: cent, vencimento: f.venc, meio: f.meio, descricao: null }],
      aceita_cartao: f.meio !== "pix" && !!v?.cartao_disponivel, cartao_sem_juros_ate: f.semJuros,
      nome: f.nome.trim(), telefone: f.telefone || null, email: f.email || null, documento: f.documento || null, cliente_id: f.cliente_id || null,
      whatsapp: f.enviar && !!f.telefone, mostrar: false,
    }),
    onSuccess: (r) => { setFeito({ link: r.link, aguardando: r.aprovacao?.status === "aguardando", whats: r.whatsapp }); for (const k of ["pp-extrato", "pp-pedidos", "pp-clientes"]) qc.invalidateQueries({ queryKey: [k] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  const pronto = f.nome.trim().length >= 2 && f.produto.trim() && cent >= 100 && f.venc >= hojeSP();

  return (
    <Dialog open={aberto} onOpenChange={(x) => !x && onFechar()} size="md" title={feito ? "Link pronto" : "Novo link de pagamento"} description={feito ? undefined : "Uma cobrança única: o cliente abre o link e paga no Pix ou no cartão. Para parcelar em várias datas, use “Venda parcelada”."}
      footer={feito ? <Button onClick={onFechar}>Fechar</Button> : <><Button variant="ghost" onClick={onFechar}>Cancelar</Button><Button disabled={!pronto} loading={criar.isPending} onClick={() => criar.mutate()}><Link2 className="h-4 w-4" />Gerar link</Button></>}>
      {feito ? (
        <div className="space-y-4">
          {feito.aguardando && <p className="rounded-xl bg-amber-950/50 px-3 py-2 text-sm text-amber-300 ring-1 ring-amber-900">O valor ficou abaixo do mínimo do produto: o gestor precisa aprovar. O link vai para o cliente assim que aprovar.</p>}
          <div className="flex gap-2"><Input readOnly value={feito.link} onFocus={(e) => e.currentTarget.select()} /><Button variant="outline" onClick={() => copiar(feito.link)}><Copy className="h-4 w-4" />Copiar</Button></div>
          <div className="flex flex-wrap gap-2">
            <a href={linkWhats(f.telefone, textoCobranca({ nome: f.nome, produto: f.produto, centavos: cent, vencimento: f.venc, link: feito.link }, false))} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-sm font-semibold text-white hover:bg-emerald-700"><MessageCircle className="h-4 w-4" />Abrir no meu WhatsApp</a>
            <a href={feito.link} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold ring-1 ring-line hover:bg-canvas"><ExternalLink className="h-4 w-4" />Ver como o cliente vê</a>
          </div>
          {feito.whats && <p className={cn("text-sm", feito.whats.ok ? "text-emerald-300" : "text-coral-600")}>{feito.whats.ok ? "Também foi enviado pelo WhatsApp do sistema." : `WhatsApp do sistema não enviou: ${feito.whats.erro}`}</p>}
          <p className="text-xs text-ink-muted">A régua de lembretes já está agendada para esta cobrança. Ela aparece em Cobranças.</p>
        </div>
      ) : !v ? <Spinner /> : (
        <div className="space-y-4">
          {!v.pix_chave_ok && !v.pix_mp_disponivel && <p className="rounded-xl bg-coral-50 px-3 py-2 text-sm text-coral-700 ring-1 ring-coral-200">Cadastre a chave Pix em Configurações › Recebimento antes de gerar links.</p>}
          <div className="space-y-2">
            <Field label="Cliente da base (opcional)">
              <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" /><Input className="pl-9" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome, empresa ou e-mail" /></div>
            </Field>
            {!!achados.length && <ul className="divide-y divide-line rounded-xl ring-1 ring-line">{achados.map((c) => (
              <li key={c.id}><button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-canvas" onClick={() => { setF({ ...f, cliente_id: c.id, nome: c.empresa ? `${c.nome}` : c.nome, email: c.email ?? "", telefone: c.telefone ?? "" }); setBusca(""); }}><b>{c.nome}</b>{c.empresa ? <span className="text-ink-muted"> · {c.empresa}</span> : null}</button></li>
            ))}</ul>}
            {f.cliente_id && <p className="text-xs text-emerald-300">Ligado ao cadastro do cliente: o pagamento aparece no painel dele. <button type="button" className="underline" onClick={() => setF({ ...f, cliente_id: "" })}>desligar</button></p>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nome do cliente"><Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Field>
            <Field label="WhatsApp"><Input inputMode="tel" value={f.telefone} onChange={(e) => setF({ ...f, telefone: e.target.value })} placeholder="(11) 98888-7777" /></Field>
            <Field label="E-mail (opcional)"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
            <Field label="CPF/CNPJ (opcional)"><Input value={f.documento} onChange={(e) => setF({ ...f, documento: e.target.value })} /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="O que está cobrando">
              <Input list="pp-produtos" value={f.produto} onChange={(e) => { const pr = v.produtos.find((x) => x.nome === e.target.value); setF({ ...f, produto: e.target.value, valor: pr?.preco_centavos && !f.valor ? reaisTxt(pr.preco_centavos) : f.valor }); }} placeholder="Produto ou serviço" />
              <datalist id="pp-produtos">{v.produtos.map((p) => <option key={p.id} value={p.nome} />)}</datalist>
            </Field>
            <Field label="Valor (R$)"><Input inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} placeholder="0,00" /></Field>
            <Field label="Vencimento"><Input type="date" min={hojeSP()} value={f.venc} onChange={(e) => setF({ ...f, venc: e.target.value })} /></Field>
            <Field label="Como o cliente pode pagar"><Select value={f.meio} onChange={(e) => setF({ ...f, meio: e.target.value as "livre" })}>
              {v.cartao_disponivel && <option value="livre">Pix ou cartão (ele escolhe)</option>}<option value="pix">Só Pix</option>{v.cartao_disponivel && <option value="cartao">Só cartão</option>}
            </Select></Field>
          </div>
          {v.cartao_disponivel && f.meio !== "pix" && (
            <Field label="No cartão, a Place2u assume os juros até"><Select value={f.semJuros} onChange={(e) => setF({ ...f, semJuros: Number(e.target.value) })}>{v.cartao.opcoes_sem_juros.map((n) => <option key={n} value={n}>{n === 1 ? "só à vista sem juros" : `${n}× sem juros`}</option>)}</Select></Field>
          )}
          <Field label="Descrição (opcional, o cliente vê)"><Textarea rows={2} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder="ex.: Consultoria de dezembro" /></Field>
          <Switch checked={f.enviar} onChange={(x) => setF({ ...f, enviar: x })} label="Enviar o link pelo WhatsApp do sistema" description={f.telefone ? "Sai do número conectado ao sistema. Você também pode abrir no seu WhatsApp depois." : "Preencha o WhatsApp do cliente para enviar."} />
        </div>
      )}
    </Dialog>
  );
}
