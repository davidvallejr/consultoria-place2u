/**
 * Gerenciador de cobranças (estilo Asaas): o extrato de todas as cobranças (filtros, totais, régua, líquido e
 * recebível do consultor), os clientes com saldo e liberação dos encontros, e a configuração de tarifas, régua e aprovação.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bell, CalendarClock, Check, Copy, FileText, Lock, Plus, Search, Trash2, Unlock, X } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { cn } from "@/lib/cn";
import { Badge, Button, Field, Input, Select, Spinner, Switch } from "@/components/ui";
import { brl } from "./Checkout";

type Situacao = "paga" | "em_analise" | "vence_hoje" | "a_vencer" | "vencida" | "cancelada";
/** PR-08: a cobrança sai com 10 dias de antecedência; sem NF até lá fica em destaque */
const addDias = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);

interface Linha {
  id: string; pedido_id: string; n: number; de: number; codigo: string; tipo: string; meio_fixo: string | null; centavos: number; vencimento: string; status: string; pago_em: string | null; pago_centavos: number | null;
  meio: string | null; parcelas_cartao: number | null; descricao: string | null; pedido_codigo: string; nome: string; produto: string; link: string; situacao: Situacao; cliente_chave: string;
  encargos: { dias: number; multa: number; juros: number; total: number } | null; taxa_centavos: number; liquido_centavos: number | null; consultor_centavos: number | null;
  ultimo_toque: { toque: string; em: string } | null; proximo_toque: { toque: string; dia: string } | null;
  nf_url?: string | null;
}
interface Resumo { recebido: number; taxas: number; liquido: number; consultor: number; a_receber: number; vencido: number; vence_hoje: number; em_analise: number; qtd: Record<Situacao, number> }

const SIT: Record<Situacao, [string, string]> = {
  paga: ["Paga", "bg-emerald-950/50 text-emerald-300 ring-emerald-900"], em_analise: ["Em análise", "bg-sky-950/50 text-sky-300 ring-sky-900"],
  vence_hoje: ["Vence hoje", "bg-amber-950/50 text-amber-300 ring-amber-900"], a_vencer: ["A vencer", "bg-canvas text-ink ring-line"],
  vencida: ["Vencida", "bg-coral-50 text-coral-700 ring-coral-200"], cancelada: ["Cancelada", "bg-canvas text-ink-muted ring-line"],
};
const MEIO: Record<string, string> = { pix_chave: "Pix (chave)", pix_mp: "Pix automático", cartao_mp: "Cartão", boleto_mp: "Boleto" };
const TOQUE: Record<string, string> = { lembrete: "lembrete", vence_hoje: "vence hoje", vencida: "atraso", criada: "link" };
const dBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`;
const mes = (iso: string) => new Date(`${iso.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

export function ExtratoCobrancas({ onNovaCobranca }: { onNovaCobranca: (pedidoId: string) => void }) {
  const qc = useQueryClient();
  const [sit, setSit] = useState<string>("");
  const [q, setQ] = useState(""); const [busca, setBusca] = useState("");
  const [campo, setCampo] = useState<"vencimento" | "pago_em">("vencimento");
  const [de, setDe] = useState(""); const [ate, setAte] = useState("");
  const [cliente, setCliente] = useState<{ chave: string; nome: string } | null>(null);
  useEffect(() => { const t = setTimeout(() => setBusca(q), 350); return () => clearTimeout(t); }, [q]);
  const params = new URLSearchParams(Object.entries({ situacao: sit, q: busca, campo, de, ate, cliente: cliente?.chave ?? "" }).filter(([, v]) => v) as [string, string][]);
  const ext = useQuery({ queryKey: ["pp-extrato", params.toString()], queryFn: () => api.get<{ itens: Linha[]; resumo: Resumo }>(`/api/placepay/cobrancas?${params}`), refetchInterval: 20_000 });
  const inval = () => { qc.invalidateQueries({ queryKey: ["pp-extrato"] }); qc.invalidateQueries({ queryKey: ["pp-pedidos"] }); qc.invalidateQueries({ queryKey: ["pp-clientes"] }); };
  const acao = useMutation({
    mutationFn: ({ url, metodo = "post", corpo }: { url: string; metodo?: "post" | "patch"; corpo?: unknown }) => api[metodo](url, corpo ?? {}),
    onSuccess: (_r, v) => { inval(); toast.success(v.url.endsWith("/lembrar") ? "Lembrete enviado no WhatsApp." : v.url.endsWith("/recebi") ? "Baixa feita." : v.url.endsWith("/cancelar") ? "Cobrança cancelada." : "Cobrança atualizada."); },
    onError: (e) => toast.error((e as Error).message),
  });
  const [editando, setEditando] = useState<{ id: string; venc: string; valor: string } | null>(null);

  const r = ext.data?.resumo;
  const grupos = new Map<string, Linha[]>();
  for (const l of ext.data?.itens ?? []) { const k = (campo === "pago_em" && l.pago_em ? l.pago_em : l.vencimento).slice(0, 7); grupos.set(k, [...(grupos.get(k) ?? []), l]); }

  return (
    <div className="space-y-4">
      {r && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Tile rotulo="Recebido" valor={r.recebido} sub={`líquido ${brl(r.liquido)} · taxas ${brl(r.taxas)}`} tom="text-emerald-300" onClick={() => setSit("paga")} />
          <Tile rotulo="A receber" valor={r.a_receber} sub={`${r.qtd.a_vencer + r.qtd.vence_hoje} cobranças`} onClick={() => setSit("a_vencer,vence_hoje,em_analise")} />
          <Tile rotulo="Vence hoje" valor={r.vence_hoje} sub={`${r.qtd.vence_hoje} cobranças`} tom="text-amber-300" onClick={() => setSit("vence_hoje")} />
          <Tile rotulo="Vencido" valor={r.vencido} sub={`${r.qtd.vencida} em atraso`} tom="text-coral-600" onClick={() => setSit("vencida")} />
          <Tile rotulo="Recebível consultores" valor={r.consultor} sub="sobre o que já foi pago" />
        </div>
      )}
      <div className="card flex flex-wrap items-end gap-2 p-3">
        <div className="relative min-w-[200px] flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" /><Input className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cliente, CPF/CNPJ, WhatsApp, código…" /></div>
        <Select value={sit} onChange={(e) => setSit(e.target.value)} className="w-40"><option value="">Todas</option>{(Object.keys(SIT) as Situacao[]).map((s) => <option key={s} value={s}>{SIT[s][0]}</option>)}<option value="a_vencer,vence_hoje,em_analise">Em aberto</option></Select>
        <Select value={campo} onChange={(e) => setCampo(e.target.value as "vencimento")} className="w-40"><option value="vencimento">por vencimento</option><option value="pago_em">por data de pagamento</option></Select>
        <Input type="date" value={de} onChange={(e) => setDe(e.target.value)} className="w-40" title="de" />
        <Input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className="w-40" title="até" />
        {(sit || q || de || ate || cliente) && <Button variant="ghost" onClick={() => { setSit(""); setQ(""); setDe(""); setAte(""); setCliente(null); }}><X className="h-4 w-4" />Limpar</Button>}
      </div>
      {cliente && <div className="flex items-center justify-between rounded-2xl bg-brand-50 px-4 py-2 text-sm ring-1 ring-brand-200"><span>Extrato de <b>{cliente.nome}</b></span><Button size="sm" variant="ghost" onClick={() => setCliente(null)}>Ver todos</Button></div>}

      {!ext.data ? <Spinner /> : !ext.data.itens.length ? <p className="text-sm text-ink-muted">Nenhuma cobrança com esses filtros.</p> : [...grupos.entries()].map(([k, ls]) => (
        <section key={k} className="card overflow-hidden">
          <header className="flex items-center justify-between border-b border-line bg-canvas px-4 py-2 text-sm"><b className="capitalize">{mes(k)}</b><span className="text-ink-muted">{ls.length} · {brl(ls.reduce((t, l) => t + (l.status === "pago" ? l.pago_centavos ?? l.centavos : l.status === "cancelado" ? 0 : l.centavos), 0))}</span></header>
          <ul className="divide-y divide-line">{ls.map((l) => {
            const aberta = ["a_vencer", "vence_hoje", "vencida", "em_analise"].includes(l.situacao);
            return (
              <li key={l.id} className="grid gap-2 px-4 py-3 text-sm md:grid-cols-[88px_1fr_auto_auto] md:items-center">
                <div className="text-xs text-ink-muted">{l.status === "pago" && l.pago_em ? <><b className="text-ink">{dBR(l.pago_em.slice(0, 10))}</b><br />venc. {dBR(l.vencimento)}</> : <b className="text-ink">{dBR(l.vencimento)}</b>}</div>
                <div className="min-w-0">
                  <button type="button" className="truncate text-left font-semibold hover:underline" onClick={() => setCliente({ chave: l.cliente_chave, nome: l.nome })}>{l.nome}</button>
                  <p className="truncate text-xs text-ink-muted">{l.produto} · {l.de > 1 ? `${l.n}/${l.de}` : "única"}{l.descricao ? ` · ${l.descricao}` : ""} · {l.codigo}{l.meio_fixo ? ` · só ${l.meio_fixo === "cartao" ? "cartão" : "Pix"}` : ""}</p>
                  <p className="text-[11px] text-ink-muted">
                    {l.status === "pago" ? <>{MEIO[l.meio ?? ""] ?? l.meio}{l.parcelas_cartao && l.parcelas_cartao > 1 ? ` ${l.parcelas_cartao}×` : ""} · taxa {brl(l.taxa_centavos)} · líquido <b>{brl(l.liquido_centavos ?? 0)}</b>{l.consultor_centavos ? ` · consultor ${brl(l.consultor_centavos)}` : ""}</>
                      : <>{l.ultimo_toque ? `último aviso: ${TOQUE[l.ultimo_toque.toque] ?? l.ultimo_toque.toque} ${dBR(l.ultimo_toque.em.slice(0, 10))}` : "sem aviso ainda"}{l.proximo_toque ? ` · próximo: ${TOQUE[l.proximo_toque.toque] ?? l.proximo_toque.toque} ${dBR(l.proximo_toque.dia)}` : ""}{l.encargos && l.encargos.total > l.centavos ? ` · com encargos ${brl(l.encargos.total)}` : ""}</>}
                  </p>
                </div>
                <div className="text-right"><p className="font-bold">{brl(l.status === "pago" ? l.pago_centavos ?? l.centavos : l.centavos)}</p><Badge tone={SIT[l.situacao][1]}>{SIT[l.situacao][0]}{l.situacao === "vencida" && l.encargos ? ` · ${l.encargos.dias}d` : ""}</Badge></div>
                <div className="flex flex-wrap justify-end gap-1">
                  {aberta && l.meio_fixo !== "cartao" && <Button size="sm" variant={l.situacao === "em_analise" ? "primary" : "outline"} className="h-7" onClick={() => { if (confirm(`Confirmar que ${brl(l.centavos)} de ${l.nome} caiu na conta?`)) acao.mutate({ url: `/api/placepay/cobrancas/${l.id}/recebi` }); }}><Check className="h-3.5 w-3.5" />Recebi</Button>}
                  {aberta && <Button size="sm" variant="ghost" className={cn("h-7", !l.nf_url && l.vencimento <= addDias(hoje(), 10) && "text-amber-300")} title={l.nf_url ? "Nota fiscal anexada (trocar)" : "Anexar o link da nota fiscal (vai junto no lembrete)"}
                    onClick={() => { const u = prompt("Link da nota fiscal desta cobrança (vazio para tirar):", l.nf_url ?? ""); if (u !== null) acao.mutate({ url: `/api/placepay/cobrancas/${l.id}/nf`, corpo: { nf_url: u.trim() || null } }); }}><FileText className="h-3.5 w-3.5" />{l.nf_url ? "NF" : !l.nf_url && l.vencimento <= addDias(hoje(), 10) ? "sem NF" : ""}</Button>}
                  {aberta && <Button size="sm" variant="ghost" className="h-7" title="Mandar lembrete agora" onClick={() => acao.mutate({ url: `/api/placepay/cobrancas/${l.id}/lembrar` })}><Bell className="h-3.5 w-3.5" /></Button>}
                  {l.status === "pendente" && <Button size="sm" variant="ghost" className="h-7" title="Mudar vencimento/valor" onClick={() => setEditando({ id: l.id, venc: l.vencimento, valor: (l.centavos / 100).toFixed(2).replace(".", ",") })}><CalendarClock className="h-3.5 w-3.5" /></Button>}
                  <Button size="sm" variant="ghost" className="h-7" title="Copiar link" onClick={() => { void navigator.clipboard.writeText(l.link); toast.success("Link copiado."); }}><Copy className="h-3.5 w-3.5" /></Button>
                  <Button size="sm" variant="ghost" className="h-7" title="Nova cobrança para este cliente" onClick={() => onNovaCobranca(l.pedido_id)}><Plus className="h-3.5 w-3.5" /></Button>
                  {aberta && <Button size="sm" variant="ghost" className="h-7 text-coral-600" title="Cancelar esta cobrança" onClick={() => { if (confirm("Cancelar só esta cobrança? As outras do pedido continuam.")) acao.mutate({ url: `/api/placepay/cobrancas/${l.id}/cancelar` }); }}><Trash2 className="h-3.5 w-3.5" /></Button>}
                </div>
                {editando?.id === l.id && (
                  <div className="flex flex-wrap items-end gap-2 rounded-xl bg-canvas p-2 md:col-span-4">
                    <Field label="Novo vencimento"><Input type="date" min={hoje()} value={editando.venc} onChange={(e) => setEditando({ ...editando, venc: e.target.value })} /></Field>
                    <Field label="Valor (R$)"><Input inputMode="decimal" value={editando.valor} onChange={(e) => setEditando({ ...editando, valor: e.target.value })} className="w-32" /></Field>
                    <Button size="sm" onClick={() => { acao.mutate({ url: `/api/placepay/cobrancas/${l.id}`, metodo: "patch", corpo: { vencimento: editando.venc, centavos: Math.round(Number(editando.valor.replace(/\./g, "").replace(",", ".")) * 100) } }); setEditando(null); }}>Salvar</Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditando(null)}>Cancelar</Button>
                    <p className="w-full text-[11px] text-ink-muted">A régua de avisos é refeita para a nova data e o total do pedido acompanha o novo valor.</p>
                  </div>
                )}
              </li>
            );
          })}</ul>
        </section>
      ))}
    </div>
  );
}

function Tile({ rotulo, valor, sub, tom, onClick }: { rotulo: string; valor: number; sub?: string; tom?: string; onClick?: () => void }) {
  return <button type="button" onClick={onClick} disabled={!onClick} className="card p-4 text-left transition enabled:hover:ring-brand-200"><p className="text-xs text-ink-muted">{rotulo}</p><p className={cn("text-2xl font-bold", tom)}>{brl(valor)}</p>{sub && <p className="text-[11px] text-ink-muted">{sub}</p>}</button>;
}

/* ═══════════════ Clientes: saldo e liberação dos encontros ═══════════════ */

type Liberacao = { liberados: number; marcos: { encontro: number; necessario: number; pct: number; liberado: boolean; falta: number }[]; proximo: { encontro: number; falta: number } | null };
interface PedidoCarteira { id: string; codigo: string; token: string; produto: string; total_centavos: number; status: string; criado_em: string; pago: number; aberto: number; vencido: number; proximo: string | null; conta: boolean; encontros: number | null;
  situacao: "aguardando_gestor" | "escolhendo_modalidade" | "sem_cobranca" | "quitado" | "em_atraso" | "em_dia" | "sem_pagamento"; liberacao: Liberacao | null; recebivel: { consultor: number; place2u: number } }
interface ClienteCarteira { chave: string; cliente_id: string | null; link_painel: string | null; nome: string; contato: string; telefone: string | null; total_centavos: number; pago: number; aberto: number; vencido: number; proximo: string | null;
  inadimplente: boolean; quitado: boolean; parados: number; recebivel: { consultor: number; place2u: number }; pedidos: PedidoCarteira[] }
const SIT_PED: Record<PedidoCarteira["situacao"], [string, string]> = {
  aguardando_gestor: ["esperando aprovação do gestor", "bg-amber-950/50 text-amber-300 ring-amber-900"], escolhendo_modalidade: ["cliente escolhendo a modalidade", "bg-amber-950/50 text-amber-300 ring-amber-900"],
  sem_cobranca: ["sem cobrança gerada", "bg-canvas text-ink-muted ring-line"], quitado: ["quitado", "bg-emerald-950/50 text-emerald-300 ring-emerald-900"], em_atraso: ["em atraso", "bg-coral-50 text-coral-700 ring-coral-200"],
  em_dia: ["em dia", "bg-emerald-950/50 text-emerald-300 ring-emerald-900"], sem_pagamento: ["nenhum pagamento ainda", "bg-canvas text-ink-muted ring-line"],
};

/** Carteira por cliente: um cartão por cliente com todos os pedidos dele, totais, encontros liberados e atalho para o painel. */
export function ClientesCobranca() {
  const me = useMe().data;
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["pp-clientes"], queryFn: () => api.get<{ itens: ClienteCarteira[] }>("/api/placepay/clientes"), refetchInterval: 30_000 });
  const [so, setSo] = useState<"todos" | "atraso" | "parados">("todos");
  const [busca, setBusca] = useState("");
  const cancelar = useMutation({ mutationFn: (id: string) => api.post(`/api/placepay/pedidos/${id}/cancelar`, {}), onSuccess: () => { toast.success("Pedido cancelado: as cobranças e a régua dele pararam."); qc.invalidateQueries({ queryKey: ["pp-clientes"] }); qc.invalidateQueries({ queryKey: ["pp-extrato"] }); }, onError: (e) => toast.error((e as Error).message) });
  if (!q.data) return <Spinner />;
  const todos = q.data.itens, t = busca.trim().toLowerCase();
  const it = todos.filter((c) => (so === "todos" || (so === "atraso" ? c.inadimplente : c.parados > 0 && c.pedidos.length > 1)) && (!t || `${c.nome} ${c.contato} ${c.telefone ?? ""}`.toLowerCase().includes(t)));
  const podeCancelar = !!me && me.papel !== "closer";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={so === "todos" ? "primary" : "outline"} onClick={() => setSo("todos")}>Todos ({todos.length})</Button>
        <Button size="sm" variant={so === "atraso" ? "primary" : "outline"} onClick={() => setSo("atraso")}>Em atraso ({todos.filter((c) => c.inadimplente).length})</Button>
        <Button size="sm" variant={so === "parados" ? "primary" : "outline"} onClick={() => setSo("parados")} title="Clientes com mais de um pedido e algum sem nenhum pagamento: provável duplicado ou teste">Pedidos parados ({todos.filter((c) => c.parados > 0 && c.pedidos.length > 1).length})</Button>
        <div className="relative ml-auto w-full sm:w-64"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" /><Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente" className="pl-9" /></div>
      </div>
      <p className="text-xs text-ink-muted">Um cartão por cliente, com todos os pedidos dele. Cada encontro libera quando o valor pago chega à fração dele no contrato; em atraso, os próximos ficam suspensos até regularizar.</p>
      {!it.length && <p className="card p-6 text-sm text-ink-muted">Nenhum cliente neste filtro.</p>}
      <div className="grid gap-3 lg:grid-cols-2">{it.map((c) => {
        const pct = c.total_centavos ? Math.min(100, Math.round((c.pago * 100) / c.total_centavos)) : 0;
        return (
          <div key={c.chave} className={cn("card space-y-3 p-4", c.inadimplente && "ring-1 ring-coral-200")}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0"><p className="truncate font-semibold">{c.nome}</p><p className="text-xs text-ink-muted">{c.contato !== c.nome ? `${c.contato} · ` : ""}{c.pedidos.length} pedido{c.pedidos.length > 1 ? "s" : ""}</p></div>
              {c.inadimplente ? <Badge tone="bg-coral-50 text-coral-700 ring-coral-200">em atraso {brl(c.vencido)}</Badge> : c.quitado ? <Badge tone="bg-emerald-950/50 text-emerald-300 ring-emerald-900">quitado</Badge> : null}
            </div>
            <div><div className="h-2 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
              <p className="mt-1 text-xs text-ink-muted"><b className="text-ink">{brl(c.pago)}</b> de {brl(c.total_centavos)} ({pct}%) · em aberto {brl(c.aberto)}{c.proximo ? ` · próximo ${dBR(c.proximo)}` : ""}</p></div>
            <div className="flex flex-wrap gap-2">
              {c.cliente_id && <a href={`/clientes/${c.cliente_id}`} className="inline-flex h-8 items-center rounded-full border border-line px-3 text-xs font-semibold hover:bg-canvas">Ficha do cliente</a>}
              {c.link_painel && <><a href={c.link_painel} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center rounded-full border border-line px-3 text-xs font-semibold hover:bg-canvas">Painel do cliente</a>
                <button type="button" onClick={() => void navigator.clipboard.writeText(c.link_painel!).then(() => toast.success("Link do painel copiado."))} className="inline-flex h-8 items-center gap-1 rounded-full border border-line px-3 text-xs font-semibold hover:bg-canvas"><Copy className="h-3 w-3" />Link</button></>}
              {!c.cliente_id && <span className="text-[11px] text-ink-muted">Sem cadastro em Clientes: o pagamento não aparece num painel de cliente.</span>}
            </div>
            <ul className="divide-y divide-line rounded-2xl border border-line">{c.pedidos.map((p) => {
              const [rot, tom] = SIT_PED[p.situacao];
              const parado = (p.situacao === "sem_pagamento" || p.situacao === "sem_cobranca") && c.pedidos.length > 1;
              return (
                <li key={p.id} className="space-y-1.5 px-3 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium">{p.produto} <span className="text-xs font-normal text-ink-muted">· {p.codigo} · {dBR(p.criado_em.slice(0, 10))}</span></p>
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1", tom)}>{rot}</span>
                  </div>
                  <p className="text-xs text-ink-muted">{brl(p.pago)} de {brl(p.total_centavos)}{p.conta ? ` · em aberto ${brl(p.aberto)}` : ""}{p.proximo ? ` · próximo ${dBR(p.proximo)}` : ""}</p>
                  {p.liberacao && <div className="flex flex-wrap gap-1">{p.liberacao.marcos.map((m) => (
                    <span key={m.encontro} title={m.liberado ? "liberado" : `faltam ${brl(m.falta)}`} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1", m.liberado ? (p.situacao === "em_atraso" ? "bg-amber-950/50 text-amber-300 ring-amber-900" : "bg-emerald-950/50 text-emerald-300 ring-emerald-900") : "bg-canvas text-ink-muted ring-line")}>
                      {m.liberado ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}{m.encontro}º · {brl(m.necessario)}
                    </span>))}</div>}
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <button type="button" className="font-semibold text-brand-700 hover:underline" onClick={() => void navigator.clipboard.writeText(`${location.origin}/pp/${p.token}`).then(() => toast.success("Link de pagamento copiado."))}>Copiar link de pagamento</button>
                    {parado && podeCancelar && <button type="button" className="font-semibold text-coral-700 hover:underline" disabled={cancelar.isPending} onClick={() => { if (confirm(`Cancelar o pedido ${p.codigo} (${brl(p.total_centavos)})? As cobranças em aberto e os lembretes dele param.`)) cancelar.mutate(p.id); }}>Cancelar (parado/duplicado)</button>}
                  </div>
                </li>
              );
            })}</ul>
            <p className="text-[11px] text-ink-muted">Recebível do consultor até agora: {brl(c.recebivel.consultor)} · Place2u {brl(c.recebivel.place2u)} (bruto, antes de taxas e impostos)</p>
          </div>
        );
      })}</div>
    </div>
  );
}

/* ═══════════════ Configuração: tarifas, régua e aprovação ═══════════════ */

export interface CfgCobranca {
  tarifas: { repassar_cartao: boolean; taxa_boleto_centavos: number; cobrar_atraso: boolean; multa_pct: number; juros_mes_pct: number; taxa_pix_chave_pct: number; taxa_pix_mp_pct: number; taxa_cartao_pct: number; taxa_cartao_parcelado_pct: number; consultor_pct: number };
  regua: { antes: number[]; depois: number[] };
  aprovacao: { ativa: boolean; sem_minimo_pede: boolean; espera_min: number; aprovadores: { nome: string; whatsapp: string }[] };
}
const n = (s: string) => Number(s.replace(",", ".")) || 0;
const lista = (s: string) => s.split(/[^\d]+/).map(Number).filter((x) => x >= 1 && x <= 60);

export function ConfigCobranca({ c, onSalvo }: { c: CfgCobranca; onSalvo: () => void }) {
  const [t, setT] = useState(() => Object.fromEntries(Object.entries(c.tarifas).map(([k, v]) => [k, typeof v === "number" ? String(v).replace(".", ",") : v])) as Record<string, string | boolean>);
  const [antes, setAntes] = useState(c.regua.antes.join(", ")); const [depois, setDepois] = useState(c.regua.depois.join(", "));
  const [ap, setAp] = useState(c.aprovacao);
  const salvarT = useMutation({ mutationFn: () => api.put("/api/placepay/config/tarifas", { tarifas: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, typeof v === "boolean" ? v : n(v)])), regua: { antes: lista(antes), depois: lista(depois) } }), onSuccess: () => { toast.success("Tarifas e régua salvas."); onSalvo(); }, onError: (e) => toast.error((e as Error).message) });
  const salvarA = useMutation({ mutationFn: () => api.put("/api/placepay/config/aprovacao", ap), onSuccess: () => { toast.success("Aprovação salva."); onSalvo(); }, onError: (e) => toast.error((e as Error).message) });
  const num = (k: string, rotulo: string, dica?: string) => <Field label={rotulo} hint={dica}><Input inputMode="decimal" value={String(t[k])} onChange={(e) => setT({ ...t, [k]: e.target.value })} /></Field>;
  return (
    <>
      <section className="card space-y-4 p-5">
        <h2 className="text-lg font-semibold">6 · Aprovação da entrada</h2>
        <p className="text-sm text-ink-muted">Quem manda no preço de entrada é o gestor. Entrada abaixo da <b>mínima do produto</b> (item 5) → o 1º aprovador recebe no WhatsApp e responde <b>SIM 1234</b> ou <b>NÃO 1234</b>. Sem resposta em {ap.espera_min} min, vai para o próximo. O link só chega ao cliente depois do SIM. Um gestor também aprova pelo painel.</p>
        <Switch checked={ap.ativa} onChange={(v) => setAp({ ...ap, ativa: v })} label="Pedir aprovação abaixo do mínimo" />
        <Switch checked={ap.sem_minimo_pede} onChange={(v) => setAp({ ...ap, sem_minimo_pede: v })} label="Produto sem entrada mínima cadastrada também pede aprovação" description="À vista nunca pede." />
        <Field label="Espera antes de passar ao próximo (min)"><Input type="number" min={1} max={30} value={ap.espera_min} onChange={(e) => setAp({ ...ap, espera_min: Number(e.target.value) || 2 })} className="w-24" /></Field>
        {ap.aprovadores.map((a, i) => (
          <div key={i} className="flex gap-2"><span className="mt-2.5 w-5 text-sm font-semibold text-ink-muted">{i + 1}º</span>
            <Input value={a.nome} onChange={(e) => setAp({ ...ap, aprovadores: ap.aprovadores.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)) })} placeholder="Nome" />
            <Input inputMode="tel" value={a.whatsapp} onChange={(e) => setAp({ ...ap, aprovadores: ap.aprovadores.map((x, j) => (j === i ? { ...x, whatsapp: e.target.value } : x)) })} placeholder="(11) 98888-7777" />
            <Button variant="ghost" onClick={() => setAp({ ...ap, aprovadores: ap.aprovadores.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button></div>
        ))}
        <div className="flex gap-2"><Button variant="outline" disabled={ap.aprovadores.length >= 5} onClick={() => setAp({ ...ap, aprovadores: [...ap.aprovadores, { nome: "", whatsapp: "" }] })}>+ Aprovador</Button><Button loading={salvarA.isPending} onClick={() => salvarA.mutate()}>Salvar aprovação</Button></div>
      </section>

      <section className="card space-y-4 p-5">
        <h2 className="text-lg font-semibold">7 · Tarifas e régua de cobrança</h2>
        <Switch checked={!!t.cobrar_atraso} onChange={(v) => setT({ ...t, cobrar_atraso: v })} label="Cobrar multa e juros de atraso" description="O checkout já mostra e cobra o valor atualizado (limites do CDC: multa até 2%, juros até 1% a.m.)." />
        <Switch checked={!!t.repassar_cartao} onChange={(v) => setT({ ...t, repassar_cartao: v })} label="Cliente paga a tarifa e os juros do cartão" description="O valor da parcela entra cheio para a Place2u. Só não vale para as parcelas que o vendedor combinou sem juros na venda." />
        <div className="grid grid-cols-2 gap-3">{num("multa_pct", "Multa (%)")}{num("juros_mes_pct", "Juros (% ao mês, pro rata)")}</div>
        <p className="text-xs font-semibold text-ink-muted">Taxa de cada meio (para o valor líquido do extrato)</p>
        <div className="grid grid-cols-2 gap-3">{num("taxa_pix_chave_pct", "Pix na chave (%)")}{num("taxa_pix_mp_pct", "Pix Mercado Pago (%)")}{num("taxa_cartao_pct", "Cartão à vista (%)")}{num("taxa_cartao_parcelado_pct", "Cartão parcelado (%)")}{num("taxa_boleto_centavos", "Boleto (em centavos)", "349 = R$ 3,49 por boleto pago.")}</div>
        {num("consultor_pct", "Recebível do consultor (% do recebido, padrão)", "O produto pode ter o seu % (item 5). Sobre o bruto efetivamente pago.")}
        <p className="text-xs font-semibold text-ink-muted">Régua no WhatsApp (dias em relação ao vencimento; no dia sempre avisa)</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Lembrete antes (dias)"><Input value={antes} onChange={(e) => setAntes(e.target.value)} placeholder="3" /></Field>
          <Field label="Depois do vencimento (dias)"><Input value={depois} onChange={(e) => setDepois(e.target.value)} placeholder="1, 3, 7, 15, 30" /></Field>
        </div>
        <Button loading={salvarT.isPending} onClick={() => salvarT.mutate()}>Salvar tarifas e régua</Button>
      </section>
    </>
  );
}

/* ═══════════════ Configuração: jurídico e API do CRM ═══════════════ */

export interface CfgContrato { juridico: { ativo: boolean; nome: string; whatsapp: string | null }; integracao: { ativa: boolean; final: string | null; criada_em: string | null; base: string } }

export function ConfigContrato({ c, onSalvo }: { c: CfgContrato; onSalvo: () => void }) {
  const [j, setJ] = useState({ ativo: c.juridico.ativo, nome: c.juridico.nome, whatsapp: c.juridico.whatsapp ?? "" });
  const [chave, setChave] = useState<string | null>(null);
  const salvarJ = useMutation({ mutationFn: () => api.put("/api/placepay/config/juridico", { ...j, whatsapp: j.whatsapp || null }), onSuccess: () => { toast.success("Jurídico salvo."); onSalvo(); }, onError: (e) => toast.error((e as Error).message) });
  const gerar = useMutation({ mutationFn: () => api.post<{ chave: string }>("/api/placepay/config/integracao", {}), onSuccess: (r) => { setChave(r.chave); onSalvo(); }, onError: (e) => toast.error((e as Error).message) });
  return (
    <>
      <section className="card space-y-4 p-5">
        <h2 className="text-lg font-semibold">8 · Jurídico: validar antes da assinatura</h2>
        <p className="text-sm text-ink-muted">Quando o contrato sai (CRM → Autentique), o jurídico recebe no WhatsApp o titular, a condição de pagamento, os pontos de atenção (condição excepcional, semanais, liberação progressiva, cartão) e o PDF. Responde <b>OK 1234</b> e o cliente recebe o link para assinar; ou <b>AJUSTE 1234</b> + o que mudar, e o contrato volta para o time. Desligado: o link vai direto ao cliente.</p>
        <Switch checked={j.ativo} onChange={(v) => setJ({ ...j, ativo: v })} label="Passar pelo jurídico antes de liberar a assinatura" />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Nome"><Input value={j.nome} onChange={(e) => setJ({ ...j, nome: e.target.value })} placeholder="Jurídico" /></Field>
          <Field label="WhatsApp"><Input inputMode="tel" value={j.whatsapp} onChange={(e) => setJ({ ...j, whatsapp: e.target.value })} placeholder="(11) 98888-7777" /></Field>
        </div>
        <Button loading={salvarJ.isPending} onClick={() => salvarJ.mutate()}>Salvar jurídico</Button>
      </section>
      <section className="card space-y-4 p-5">
        <h2 className="text-lg font-semibold">9 · API para o CRM</h2>
        <p className="text-sm text-ink-muted">O CRM (ou o n8n) gera o link de cobrança direto do negócio e devolve o contrato gerado/assinado. Header <code>x-api-key</code>. {c.integracao.ativa ? <>Chave ativa …{c.integracao.final}.</> : "Nenhuma chave ainda."}</p>
        <ul className="space-y-1 rounded-xl bg-canvas p-3 font-mono text-[11px]">
          <li>POST {c.integracao.base}/placepay/pedidos <span className="text-ink-muted">— cria e devolve o link (aceita crm_deal_id, vendedor_email, opcoes…)</span></li>
          <li>GET {c.integracao.base}/placepay/pedidos?crm_deal_id=… <span className="text-ink-muted">— status, cobranças, dados do contrato</span></li>
          <li>POST {c.integracao.base}/placepay/contrato <span className="text-ink-muted">— {"{codigo, evento: gerado|assinado|erro, link_assinatura, pdf_url}"}</span></li>
        </ul>
        {chave && <div className="rounded-xl bg-amber-950/50 p-3 text-sm ring-1 ring-amber-900"><p className="font-semibold">Copie agora — ela não aparece de novo:</p><div className="mt-1 flex gap-2"><Input readOnly value={chave} onFocus={(e) => e.currentTarget.select()} /><Button variant="outline" onClick={() => { void navigator.clipboard.writeText(chave); toast.success("Chave copiada."); }}><Copy className="h-4 w-4" /></Button></div></div>}
        <Button variant={c.integracao.ativa ? "outline" : "primary"} loading={gerar.isPending} onClick={() => { if (!c.integracao.ativa || confirm("Gerar uma chave nova? A antiga para de funcionar.")) gerar.mutate(); }}>{c.integracao.ativa ? "Trocar a chave" : "Gerar chave da API"}</Button>
      </section>
    </>
  );
}

/* ═══════════════ Closers: acesso ao link /cobrar ═══════════════ */

export function ConfigClosers() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["pp-closers"], queryFn: () => api.get<{ itens: { id: string; nome: string; email: string; ativo: boolean; pedidos: number }[] }>("/api/placepay/closers") });
  const [f, setF] = useState({ nome: "", email: "", senha: "" });
  const criar = useMutation({ mutationFn: () => api.post("/api/placepay/closers", f), onSuccess: () => { toast.success("Acesso criado. Mande o link e a senha para o closer."); setF({ nome: "", email: "", senha: "" }); qc.invalidateQueries({ queryKey: ["pp-closers"] }); }, onError: (e) => toast.error((e as Error).message) });
  const ativo = useMutation({ mutationFn: ({ id, v }: { id: string; v: boolean }) => api.patch(`/api/placepay/closers/${id}`, { ativo: v }), onSuccess: () => qc.invalidateQueries({ queryKey: ["pp-closers"] }) });
  const link = `${window.location.origin}/cobrar`;
  return (
    <section className="card space-y-4 p-5">
      <h2 className="text-lg font-semibold">10 · Closers (link de cobrança)</h2>
      <p className="text-sm text-ink-muted">O closer entra em <button type="button" className="font-semibold text-brand-700 underline" onClick={() => { void navigator.clipboard.writeText(link); toast.success("Link copiado."); }}>{link}</button> com e-mail e senha e só vê o gerador de cobranças e os links que ele criou. Não dá baixa nem altera cobranças. Mesmo e-mail de novo = troca a senha.</p>
      <div className="grid gap-2 sm:grid-cols-3">
        <Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="Nome" />
        <Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="E-mail" />
        <Input type="text" autoComplete="new-password" value={f.senha} onChange={(e) => setF({ ...f, senha: e.target.value })} placeholder="Senha (mín. 8)" />
      </div>
      <Button loading={criar.isPending} disabled={!f.nome || !f.email || f.senha.length < 8} onClick={() => criar.mutate()}>Criar acesso</Button>
      <ul className="divide-y divide-line">{(q.data?.itens ?? []).map((x) => (
        <li key={x.id} className="flex items-center justify-between gap-2 py-2 text-sm"><span><b>{x.nome}</b> <span className="text-ink-muted">· {x.email} · {x.pedidos} cobranças</span></span><Switch checked={x.ativo} onChange={(v) => ativo.mutate({ id: x.id, v })} label={x.ativo ? "ativo" : "bloqueado"} /></li>
      ))}</ul>
    </section>
  );
}
