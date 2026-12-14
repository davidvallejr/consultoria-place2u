/**
 * O checkout do PlacePay (o que o cliente vê): no link /pp/:token e por cima do vídeo na reunião.
 * Nas cores do canal do cliente (Mercado Livre, Amazon, Shopee; dois canais = mesclado), com os losangos da categoria dele.
 * Pix (QR na tela, copia-e-cola, "já paguei") ou cartão (Mercado Pago, parcelas com/sem juros que o SERVIDOR calculou).
 * Atualiza sozinho a cada 4 s até aprovar.
 */
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Barcode, Check, ChevronDown, Copy, CreditCard, Lock, QrCode, X } from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { Losangos } from "./Losangos";
import { FormBoleto } from "./Boleto";
import { BlocoContrato, FormDadosContrato, type VisaoFechamento } from "./DadosContrato";

export interface VisaoPP {
  codigo: string; produto: string; descricao: string | null; nome: string; total_centavos: number; forma: string; forma_rotulo: string; status: string;
  tema: { primaria: string; tinta: string; secundaria: string; fundo: string; gradiente: string; canais: string[]; nome: string };
  categoria: string; imagens: { url: string; titulo: string | null }[]; confirmacao: "manual" | "mercadopago";
  cs: { link: string | null; nome: string | null } | null;
  fechamento: VisaoFechamento;
  /** primeira parcela paga e cliente novo: o endereço do painel dele */ painel?: string | null;
  aguardando_gestor?: boolean;
  escolher?: { id: string; rotulo: string; recomendada: boolean; entrada_centavos: number; parcelas: { vencimento: string; centavos: number; tipo: string; meio_fixo: string | null; descricao: string | null }[] }[] | null;
  cobrancas: { codigo: string; n: number; tipo: string; centavos: number; vencimento: string; status: string; vencida: boolean; meio: string | null; meio_fixo: string | null }[];
  atual: null | {
    codigo: string; n: number; de: number; centavos: number; vencimento: string; status: string; meio_fixo: "pix" | "cartao" | null;
    original_centavos?: number; encargos?: { dias: number; multa: number; juros: number } | null; descricao?: string | null;
    pix: null | { automatico: boolean; copia_e_cola: string; qr_svg: string; expira_em?: string | null } | { erro: string };
    boleto?: null | { precisa_dados: boolean; gerado: { link: string; linha: string | null; vence: string } | null };
    cartao: null | { public_key: string; sem_juros_ate: number; opcoes: { n: number; parcelaCent: number; totalCent: number; jurosCent: number; semJuros: boolean }[] };
  };
}

type Meio = "pix" | "boleto" | "cartao";
export const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export function CheckoutPlacePay({ token, naCall = false, onFechar }: { token: string; naCall?: boolean; onFechar?: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["pp", token], queryFn: () => api.get<VisaoPP>(`/api/public/placepay/p/${token}`), refetchInterval: (x) => (x.state.data?.status === "pago" && !["preparando", "aguardando_assinatura"].includes(x.state.data?.fechamento?.etapa ?? "") ? false : 4000) });
  const d = q.data;
  const [meio, setMeio] = useState<Meio>("pix");
  useEffect(() => { if (d?.atual?.meio_fixo === "cartao" || (d?.atual && !d.atual.pix && d.atual.cartao)) setMeio("cartao"); else if (d?.atual?.meio_fixo === "pix") setMeio("pix"); }, [d?.atual?.codigo]); // eslint-disable-line react-hooks/exhaustive-deps

  if (q.error) return <Moldura naCall={naCall} onFechar={onFechar}><p className="p-8 text-center text-sm text-white/80">{(q.error as Error).message}</p></Moldura>;
  if (!d) return <Moldura naCall={naCall} onFechar={onFechar}><div className="flex h-64 items-center justify-center"><span className="h-8 w-8 animate-spin rounded-full border-2 border-white/30 border-t-white" /></div></Moldura>;

  const t = d.tema;
  const pago = d.status === "pago";
  const a = d.atual;
  const meios: Meio[] = a ? [...(a.pix ? ["pix" as const] : []), ...(a.boleto ? ["boleto" as const] : []), ...(a.cartao ? ["cartao" as const] : [])] : [];
  return (
    <Moldura naCall={naCall} onFechar={onFechar} tema={t} imagens={d.imagens} categoria={d.categoria}>
      {/* cabeçalho */}
      <div className="relative overflow-hidden px-6 pb-5 pt-6" style={{ color: t.tinta }}>
        <div aria-hidden className="absolute inset-0" style={{ background: t.gradiente, opacity: naCall ? 0.82 : 1 }} />
        <div className="relative">
        <div className={cn("flex items-center justify-between text-[11px] font-semibold uppercase tracking-[.18em] opacity-80", (naCall || onFechar) && "pr-9")}>
          <span>Place2u{t.canais.length ? ` · ${t.nome}` : ""}</span>
          <span className="flex items-center gap-1"><Lock className="h-3 w-3" />Place<b>Pay</b></span>
        </div>
        <p className="mt-4 text-sm opacity-80">{d.nome}</p>
        <h2 className="text-2xl font-bold leading-tight tracking-tight">{d.produto}</h2>
        {d.descricao && <p className="mt-1 text-sm opacity-80">{d.descricao}</p>}
        <p className="mt-3 text-4xl font-black tracking-tight">{brl(d.total_centavos)}</p>
        <p className="text-xs opacity-75">{d.forma_rotulo}</p>
        </div>
      </div>

      <div className={cn("space-y-5 px-6 py-6 text-white", naCall ? "bg-[#0E0E16]/65" : "bg-[#0E0E16]")}>
        {d.aguardando_gestor ? <div className="space-y-2 py-6 text-center"><span className="mx-auto block h-8 w-8 animate-spin rounded-full border-2 border-white/25" style={{ borderTopColor: t.primaria }} /><p className="font-semibold">Seu consultor está finalizando a proposta</p><p className="text-sm text-white/60">Em instantes o pagamento libera aqui mesmo.</p></div>
          : d.escolher ? <EscolherModalidade token={token} opcoes={d.escolher} cor={t.primaria} onEscolheu={() => qc.invalidateQueries({ queryKey: ["pp", token] })} />
          : d.fechamento?.etapa === "aguardando_dados" ? <FormDadosContrato token={token} cor={t.primaria} onSalvo={() => qc.invalidateQueries({ queryKey: ["pp", token] })} />
          : pago ? <><Aprovado nome={d.nome} produto={d.produto} codigo={d.codigo} cs={d.cs} cor={t.primaria} painel={d.painel} />{d.fechamento && <BlocoContrato f={d.fechamento} cor={t.primaria} />}</> : !a ? <p className="text-center text-sm text-white/70">Nenhuma cobrança em aberto.</p> : (
          <>
            {d.fechamento && <BlocoContrato f={d.fechamento} cor={t.primaria} />}
            {d.painel && <ComecarOnboarding link={d.painel} cor={t.primaria} />}
            {d.cobrancas.some((c) => c.status === "pago") && <p className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-400/15 py-2.5 text-sm font-semibold text-emerald-200"><Check className="h-4 w-4" />{d.cobrancas.filter((c) => c.status === "pago").length === 1 ? "Primeiro pagamento aprovado" : `${d.cobrancas.filter((c) => c.status === "pago").length} pagamentos aprovados`}</p>}
            {d.cs?.link && <BotaoCS link={d.cs.link} nome={d.cs.nome} cor={t.primaria} compacto />}
            {a.de > 1 && <p className="text-center text-xs uppercase tracking-[.16em] text-white/50">Pagamento {a.n} de {a.de} · {a.encargos || d.cobrancas.find((c) => c.codigo === a.codigo)?.vencida ? `venceu ${dataBR(a.vencimento)}` : a.n === 1 ? "hoje" : `vence ${dataBR(a.vencimento)}`}</p>}
            <p className="-mt-2 text-center text-3xl font-bold">{brl(a.centavos)}</p>
            {a.descricao && <p className="-mt-3 text-center text-xs text-white/55">{a.descricao}</p>}
            {a.encargos && a.original_centavos != null && <p className="-mt-3 text-center text-xs text-white/75">{brl(a.original_centavos)} + multa {brl(a.encargos.multa)} + juros {brl(a.encargos.juros)} ({a.encargos.dias} dias de atraso)</p>}

            {meios.length > 1 && (
              <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-2xl bg-white/5 p-1 ring-1 ring-white/10">
                {meios.map((m) => (
                  <button key={m} type="button" aria-pressed={meio === m} onClick={() => setMeio(m)} className={cn("flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold transition", meio === m ? "text-[#0E0E16] shadow" : "text-white/70 hover:text-white")}
                    style={meio === m ? { background: t.primaria, color: t.primaria === "#FFE600" || t.primaria === "#25F4EE" ? "#111" : "#fff" } : undefined}>
                    {m === "pix" ? <><QrCode className="h-4 w-4" />Pix</> : m === "boleto" ? <><Barcode className="h-4 w-4" />Boleto</> : <><CreditCard className="h-4 w-4" />Cartão</>}
                  </button>
                ))}
              </div>
            )}

            {meio === "pix" && a.pix && ("erro" in a.pix ? <p className="rounded-xl bg-red-500/15 p-3 text-sm text-red-200">{a.pix.erro}</p>
              : <BlocoPix token={token} codigo={a.codigo} pix={a.pix} emAnalise={a.status === "em_analise"} cor={t.primaria} onAtualiza={() => qc.invalidateQueries({ queryKey: ["pp", token] })} />)}
            {meio === "boleto" && a.boleto && <FormBoleto key={a.codigo} token={token} codigo={a.codigo} nome={d.nome} boleto={a.boleto} cor={t.primaria} onAtualiza={() => qc.invalidateQueries({ queryKey: ["pp", token] })} />}
            {meio === "cartao" && a.cartao && <BlocoCartao token={token} codigo={a.codigo} cartao={a.cartao} cor={t.primaria} onAtualiza={() => qc.invalidateQueries({ queryKey: ["pp", token] })} />}
          </>
        )}

        {d.cobrancas.length > 1 && <Cronograma cobrancas={d.cobrancas} cor={t.primaria} />}
        <p className="flex items-center justify-center gap-1.5 text-[11px] text-white/40"><Lock className="h-3 w-3" />Pagamento seguro · Place2u · pedido {d.codigo}</p>
      </div>
    </Moldura>
  );
}

/** As condições que o consultor montou na call: o cliente escolhe uma e as cobranças nascem dela. */
function EscolherModalidade({ token, opcoes, cor, onEscolheu }: { token: string; opcoes: NonNullable<VisaoPP["escolher"]>; cor: string; onEscolheu: () => void }) {
  const [sel, setSel] = useState((opcoes.find((o) => o.recomendada) ?? opcoes[0]).id);
  const [aberta, setAberta] = useState<string | null>(null);
  const m = useMutation({ mutationFn: () => api.post(`/api/public/placepay/p/${token}/escolher`, { opcao: sel }), onSuccess: onEscolheu });
  const curto = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  return (
    <div className="space-y-3">
      <p className="text-center text-xs uppercase tracking-[.16em] text-white/50">Escolha a condição</p>
      {opcoes.map((o) => {
        const resto = o.parcelas.filter((p) => p.tipo !== "entrada");
        const iguais = new Set(resto.map((p) => p.centavos));
        return (
          <button key={o.id} type="button" onClick={() => setSel(o.id)} className={cn("block w-full rounded-2xl p-4 text-left ring-1 transition", sel === o.id ? "bg-white/10 ring-2" : "bg-white/[.04] ring-white/10 hover:bg-white/[.07]")} style={sel === o.id ? { boxShadow: `0 0 0 2px ${cor}` } : undefined}>
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold">{o.rotulo}</p>
              {o.recomendada && <span className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#111]" style={{ background: cor }}>Recomendada</span>}
            </div>
            <p className="mt-1 text-2xl font-black">{brl(o.entrada_centavos)} <span className="text-sm font-normal text-white/60">de entrada</span></p>
            <ul className="mt-1 space-y-0.5 text-sm text-white/75">
              {o.parcelas.filter((p) => p.tipo === "entrada").map((p, i) => <li key={i}>• {brl(p.centavos)} {p.meio_fixo === "cartao" ? "no cartão (pode parcelar)" : p.meio_fixo === "pix" ? "via Pix" : "no Pix ou cartão"}</li>)}
              {resto.length > 0 && <li>• depois {iguais.size <= 2 ? `${resto.length}× de ${brl(Math.min(...resto.map((p) => p.centavos)))}` : `${resto.length} pagamentos`} até {curto(resto[resto.length - 1].vencimento)}</li>}
            </ul>
            <span role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); setAberta(aberta === o.id ? null : o.id); }} className="mt-2 inline-block text-xs underline text-white/55">{aberta === o.id ? "esconder datas" : "ver todas as datas"}</span>
            {aberta === o.id && <ul className="mt-2 grid grid-cols-2 gap-x-4 text-xs text-white/70">{o.parcelas.map((p, i) => <li key={i} className="flex justify-between"><span>{curto(p.vencimento)}</span><b>{brl(p.centavos)}</b></li>)}</ul>}
          </button>
        );
      })}
      {m.error && <p className="rounded-xl bg-red-500/15 p-3 text-sm text-red-200">{(m.error as Error).message}</p>}
      <button type="button" disabled={m.isPending} onClick={() => m.mutate()} className="w-full rounded-2xl py-3.5 text-sm font-bold text-[#111] transition hover:brightness-105 disabled:opacity-60" style={{ background: cor }}>{m.isPending ? "Confirmando…" : "Quero esta condição"}</button>
    </div>
  );
}

/** Fora da chamada: página cheia. Na chamada: vidro translúcido sem cobrir a pessoa — gaveta na metade de baixo no celular
 *  (arrastar para baixo minimiza), cartão no canto direito no computador. O resto da tela deixa clicar na chamada. */
function Moldura({ children, naCall, onFechar, tema, imagens = [], categoria = "geral" }: { children: React.ReactNode; naCall: boolean; onFechar?: () => void; tema?: VisaoPP["tema"]; imagens?: VisaoPP["imagens"]; categoria?: string }) {
  const inicioY = useRef<number | null>(null);
  const [arrasto, setArrasto] = useState(0);
  const estilo = <style>{`@keyframes pp-entra{from{opacity:0;transform:translateY(24px) scale(.98)}to{opacity:1;transform:none}}@keyframes pp-sobe{from{transform:translateY(100%)}to{transform:none}}`}</style>;
  const fechar = onFechar && <button type="button" onClick={onFechar} aria-label="Voltar à chamada" className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/25 text-white backdrop-blur hover:bg-black/40"><X className="h-4 w-4" /></button>;
  if (naCall) return (
    <div className="pointer-events-none flex h-full w-full items-end justify-center pb-[72px] md:items-center md:justify-end md:px-6 md:pb-6">
      {tema && <Losangos imagens={imagens} categoria={categoria} tema={tema} className="hidden opacity-50 md:block" />}
      {estilo}
      <div className="pointer-events-auto relative z-10 flex max-h-[58dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[28px] shadow-[0_-20px_60px_-20px_rgba(0,0,0,.6)] ring-1 ring-white/15 backdrop-blur-[6px] md:max-h-[calc(100%-1rem)] md:w-[380px] md:rounded-[28px] md:shadow-[0_30px_80px_-20px_rgba(0,0,0,.7)]"
        style={{ animation: "pp-sobe .45s cubic-bezier(.2,.8,.2,1)", transform: arrasto ? `translateY(${arrasto}px)` : undefined, transition: arrasto ? "none" : "transform .25s" }}>
        {/* alça: arrastar para baixo minimiza (celular) */}
        <div className="absolute inset-x-0 top-0 z-20 flex h-6 touch-none justify-center pt-2 md:hidden"
          onTouchStart={(e) => { inicioY.current = e.touches[0].clientY; }}
          onTouchMove={(e) => { if (inicioY.current != null) setArrasto(Math.max(0, e.touches[0].clientY - inicioY.current)); }}
          onTouchEnd={() => { if (arrasto > 80) onFechar?.(); setArrasto(0); inicioY.current = null; }}>
          <span className="h-1.5 w-12 rounded-full bg-white/50" />
        </div>
        {fechar}
        <div className="overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </div>
  );
  return (
    <div className="relative flex min-h-dvh w-full items-center justify-center overflow-y-auto px-4 py-10"
      style={{ background: tema ? `radial-gradient(1200px 600px at 20% 0%, ${tema.primaria}33, transparent), radial-gradient(900px 500px at 100% 100%, ${tema.secundaria}33, transparent), #08080D` : "#08080D" }}>
      {tema && <Losangos imagens={imagens} categoria={categoria} tema={tema} className="hidden md:block" />}
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-[28px] shadow-[0_40px_120px_-20px_rgba(0,0,0,.8)] ring-1 ring-white/10"
        style={{ animation: "pp-entra .6s cubic-bezier(.2,.8,.2,1)" }}>
        {estilo}
        {fechar}
        {children}
      </div>
      {tema && <Losangos imagens={imagens} categoria={categoria} tema={tema} className="md:hidden opacity-40" />}
    </div>
  );
}

function BlocoPix({ token, codigo, pix, emAnalise, cor, onAtualiza }: { token: string; codigo: string; pix: { automatico: boolean; copia_e_cola: string; qr_svg: string }; emAnalise: boolean; cor: string; onAtualiza: () => void }) {
  const [copiado, setCopiado] = useState(false);
  const ja = useMutation({ mutationFn: () => api.post(`/api/public/placepay/p/${token}/ja-paguei`, { codigo }), onSuccess: onAtualiza });
  return (
    <div className="space-y-4">
      <div className="mx-auto w-56 rounded-3xl bg-white p-3 shadow-[0_0_0_6px_rgba(255,255,255,.06)]" dangerouslySetInnerHTML={{ __html: pix.qr_svg }} />
      <p className="text-center text-sm text-white/70">Abra o app do seu banco, escolha <b className="text-white">Pix › Ler QR Code</b> e aponte para a tela.</p>
      <button type="button" onClick={async () => { await navigator.clipboard.writeText(pix.copia_e_cola); setCopiado(true); setTimeout(() => setCopiado(false), 2500); }}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-white/10 py-3 text-sm font-semibold ring-1 ring-white/15 transition hover:bg-white/15">
        {copiado ? <><Check className="h-4 w-4" />Copiado!</> : <><Copy className="h-4 w-4" />Copiar Pix copia-e-cola</>}
      </button>
      {pix.automatico ? <p className="flex items-center justify-center gap-2 text-xs text-white/60"><span className="h-2 w-2 animate-pulse rounded-full" style={{ background: cor }} />Confirmação automática em segundos</p>
        : emAnalise ? <p className="flex items-center justify-center gap-2 rounded-2xl bg-white/5 py-3 text-sm text-white/80"><span className="h-2 w-2 animate-pulse rounded-full" style={{ background: cor }} />Recebemos seu aviso. Confirmando o Pix…</p>
        : <button type="button" disabled={ja.isPending} onClick={() => ja.mutate()} className="w-full rounded-2xl py-3.5 text-sm font-bold text-[#111] transition hover:brightness-105 disabled:opacity-60" style={{ background: cor }}>Já paguei</button>}
    </div>
  );
}

declare global { interface Window { MercadoPago?: any } }
function carregarSdkMP(): Promise<void> {
  if (window.MercadoPago) return Promise.resolve();
  return new Promise((ok, erro) => { const s = document.createElement("script"); s.src = "https://sdk.mercadopago.com/js/v2"; s.onload = () => ok(); s.onerror = () => erro(new Error("Não consegui carregar o Mercado Pago.")); document.head.appendChild(s); });
}

function BlocoCartao({ token, codigo, cartao, cor, onAtualiza }: { token: string; codigo: string; cartao: NonNullable<NonNullable<VisaoPP["atual"]>["cartao"]>; cor: string; onAtualiza: () => void }) {
  const [n, setN] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ tom: "erro" | "info"; texto: string } | null>(null);
  const [aberto, setAberto] = useState(true);
  const caixa = useRef<HTMLDivElement>(null);
  const brick = useRef<any>(null);
  const opcao = cartao.opcoes.find((o) => o.n === n) ?? null;

  useEffect(() => {
    if (!opcao || !caixa.current) return;
    let vivo = true;
    const id = `pp-cartao-${codigo}`;
    caixa.current.id = id;
    (async () => {
      try {
        await carregarSdkMP();
        if (!vivo) return;
        const mp = new window.MercadoPago(cartao.public_key, { locale: "pt-BR" });
        brick.current = await mp.bricks().create("cardPayment", id, {
          initialization: { amount: opcao.totalCent / 100 },
          customization: { paymentMethods: { minInstallments: opcao.n, maxInstallments: opcao.n }, visual: { style: { theme: "dark", customVariables: { baseColor: cor } } } },
          callbacks: {
            onReady: () => {},
            onError: () => setMsg({ tom: "erro", texto: "Não consegui abrir o formulário do cartão. Tente o Pix ou recarregue." }),
            onSubmit: async (f: any) => {
              setMsg(null);
              try {
                const r = await api.post<{ status: string; msg?: string }>(`/api/public/placepay/p/${token}/cartao`, {
                  codigo, n: opcao.n, card_token: f.token, payment_method_id: f.payment_method_id, issuer_id: f.issuer_id ?? null, email: f.payer?.email, doc_tipo: f.payer?.identification?.type ?? null, doc_numero: f.payer?.identification?.number ?? null,
                });
                if (r.status === "aprovado") onAtualiza(); else setMsg({ tom: r.status === "em_analise" ? "info" : "erro", texto: r.msg ?? "Não aprovado." });
              } catch (e) { setMsg({ tom: "erro", texto: (e as Error).message }); }
            },
          },
        });
      } catch (e) { setMsg({ tom: "erro", texto: (e as Error).message }); }
    })();
    return () => { vivo = false; try { brick.current?.unmount?.(); } catch { /* */ } brick.current = null; };
  }, [opcao?.n, codigo]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-3">
      <button type="button" onClick={() => setAberto(!aberto)} className="flex w-full items-center justify-between text-left text-sm text-white/70">
        <span>{opcao ? <>Em <b className="text-white">{opcao.n}× de {brl(opcao.parcelaCent)}</b>{opcao.semJuros ? " sem juros" : <>, total {brl(opcao.totalCent)}<span className="block text-xs text-white/55">{brl(opcao.jurosCent)} de {opcao.n > 1 ? "juros e tarifa" : "tarifa"} do cartão</span></>}</> : "Em quantas vezes?"}</span>
        <ChevronDown className={cn("h-4 w-4 transition", aberto && "rotate-180")} />
      </button>
      {aberto && (
        <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
          {cartao.opcoes.map((o) => (
            <button key={o.n} type="button" onClick={() => { setN(o.n); setAberto(false); }}
              className={cn("flex w-full items-center justify-between rounded-2xl px-4 py-3 text-sm ring-1 transition", n === o.n ? "bg-white/10 ring-white/40" : "bg-white/[.03] ring-white/10 hover:bg-white/[.07]")}>
              <span><b>{o.n}×</b> {brl(o.parcelaCent)}</span>
              {o.semJuros ? <span className="rounded-full px-2 py-0.5 text-[11px] font-bold text-[#111]" style={{ background: cor }}>sem juros</span> : <span className="text-right text-xs text-white/60">total {brl(o.totalCent)}<span className="block text-white/45">+ {brl(o.jurosCent)} de {o.n > 1 ? "juros" : "tarifa"}</span></span>}
            </button>
          ))}
        </div>
      )}
      {opcao && <div ref={caixa} className="rounded-2xl bg-white/[.03] p-1" />}
      {msg && <p className={cn("rounded-xl p-3 text-sm", msg.tom === "erro" ? "bg-red-500/15 text-red-200" : "bg-white/5 text-white/80")}>{msg.texto}</p>}
    </div>
  );
}

function Cronograma({ cobrancas, cor }: { cobrancas: VisaoPP["cobrancas"]; cor: string }) {
  return (
    <ol className="space-y-1.5 border-t border-white/10 pt-4 text-sm">
      {cobrancas.map((c) => (
        <li key={c.codigo} className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-white/70">
            <span className={cn("flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold", c.status === "pago" ? "text-[#111]" : "ring-1 ring-white/25")} style={c.status === "pago" ? { background: cor } : undefined}>{c.status === "pago" ? <Check className="h-3 w-3" /> : c.n}</span>
            {c.meio_fixo === "cartao" ? "Cartão" : c.tipo === "entrada" ? "Entrada" : c.tipo === "unica" ? "Pagamento" : `Parcela ${c.n}`} · {dataBR(c.vencimento).slice(0, 5)}
            {c.vencida && <span className="text-[11px] text-red-300">em atraso</span>}
          </span>
          <span className={cn(c.status === "pago" ? "text-white/50 line-through" : "text-white")}>{brl(c.centavos)}</span>
        </li>
      ))}
    </ol>
  );
}

/** Botão do CS: abre o WhatsApp do time de Sucesso do Cliente com a mensagem pronta. */
function BotaoCS({ link, nome, cor, compacto = false }: { link: string; nome: string | null; cor: string; compacto?: boolean }) {
  return (
    <a href={link} target="_blank" rel="noopener noreferrer"
      className={cn("group flex w-full items-center justify-center gap-2.5 rounded-2xl font-bold text-white transition hover:brightness-110", compacto ? "bg-[#25D366]/15 py-2.5 text-sm text-emerald-200 ring-1 ring-[#25D366]/40" : "bg-[#25D366] py-4 text-base shadow-[0_12px_40px_-10px_rgba(37,211,102,.7)]")}>
      <svg viewBox="0 0 24 24" className={compacto ? "h-4 w-4" : "h-5 w-5"} fill="currentColor" aria-hidden><path d="M17.5 14.4c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.1-.7.1-.2.3-.8.9-.9 1.1-.2.2-.3.2-.6.1-.3-.1-1.2-.5-2.4-1.5-.9-.8-1.5-1.8-1.6-2.1-.2-.3 0-.5.1-.6l.4-.5c.2-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.1c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.2 3c.1.2 2 3.1 4.9 4.3.7.3 1.2.5 1.6.6.7.2 1.3.2 1.8.1.6-.1 1.7-.7 1.9-1.4.2-.7.2-1.2.2-1.4-.1-.1-.3-.2-.6-.3zM12 21.8c-1.8 0-3.5-.5-5-1.4l-.4-.2-3.7 1 1-3.6-.2-.4A9.8 9.8 0 1 1 12 21.8zm0-21.6A11.8 11.8 0 0 0 1.9 17.9L.2 24l6.3-1.7A11.8 11.8 0 1 0 12 .2z"/></svg>
      {compacto ? "Falar com o CS no WhatsApp" : <>Falar com o {nome || "time de Sucesso do Cliente"}</>}
    </a>
  );
}

const ComecarOnboarding = ({ link, cor }: { link: string; cor: string }) => <a href={link} data-comecar-onboarding className="flex min-h-14 items-center justify-center rounded-2xl px-6 text-base font-bold text-[#111]" style={{ background: cor }}>Começar meu onboarding</a>;
function Aprovado({ nome, produto, codigo, cs, cor, painel }: { painel?: string | null; nome: string; produto: string; codigo: string; cs: VisaoPP["cs"]; cor: string }) {
  return (
    <div className="py-4 text-center">
      <style>{`@keyframes pp-ok{0%{transform:scale(.4);opacity:0}60%{transform:scale(1.12);opacity:1}100%{transform:scale(1)}}
        @keyframes pp-onda{0%{transform:scale(1);opacity:.5}100%{transform:scale(2.2);opacity:0}}`}</style>
      <div className="relative mx-auto h-20 w-20">
        <span className="absolute inset-0 rounded-full bg-emerald-400" style={{ animation: "pp-onda 1.8s ease-out infinite" }} />
        <div className="relative flex h-20 w-20 items-center justify-center rounded-full bg-emerald-400 text-[#0E0E16]" style={{ animation: "pp-ok .7s cubic-bezier(.2,.8,.2,1)" }}><Check className="h-10 w-10" strokeWidth={3} /></div>
      </div>
      <p className="mt-6 text-2xl font-bold">Obrigado, {nome.split(" ")[0]}!</p>
      <p className="mt-1 text-sm text-white/70">Pagamento aprovado. Bem-vindo(a) à Place2u. 🚀</p>
      <ol className="mx-auto mt-6 max-w-xs space-y-2.5 text-left text-sm text-white/80">
        {["Você recebe a confirmação no WhatsApp.", painel ? "Você faz o onboarding no seu painel. São poucos minutos." : "Nosso time de Sucesso do Cliente te chama para o onboarding.", `Começamos o ${produto} com você.`].map((x, i) => (
          <li key={i} className="flex gap-3"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-[#111]" style={{ background: cor }}>{i + 1}</span>{x}</li>
        ))}
      </ol>
      {painel && <div className="mt-6"><ComecarOnboarding link={painel} cor={cor} /></div>}
      {cs?.link && <div className="mt-6"><BotaoCS link={cs.link} nome={cs.nome} cor={cor} /><p className="mt-2 text-[11px] text-white/45">Quer adiantar? Chame agora — a mensagem já vai pronta.</p></div>}
      <p className="mt-5 text-[11px] text-white/35">Pedido {codigo}</p>
    </div>
  );
}
