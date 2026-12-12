/**
 * Montador de condições personalizadas (forma "personalizado"): até 3 modalidades, cada uma em blocos —
 * pagamentos avulsos (data, valor, Pix/cartão/livre) e séries (N× toda semana/quinzena/mês, valor de cada ou total).
 * Os modelos prontos reproduzem as modalidades da call: "Entrada híbrida" (Pix + cartão hoje, depois toda sexta)
 * e "Sem cartão" (entrada + datas fixas + semanais pulando essas datas). O servidor valida e calcula tudo.
 */
import { Plus, Star, Trash2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button, Input, Select } from "@/components/ui";
import { brl } from "./Checkout";

export type MeioB = "pix" | "cartao" | "livre";
export type BlocoUI =
  | { tipo: "avulsa"; valor: string; vencimento: string; meio: MeioB; descricao: string }
  | { tipo: "serie"; n: number; inicio: string; a_cada: "semana" | "quinzena" | "mes"; modo: "cada" | "total"; valor: string; meio: MeioB; descricao: string; pular_ocupadas: boolean };
export interface ModalidadeUI { id: string; rotulo: string; recomendada: boolean; blocos: BlocoUI[] }

export const centavosDe = (s: string) => { const t = s.replace(/[^\d,.]/g, ""); const v = t.includes(",") ? Number(t.replace(/\./g, "").replace(",", ".")) : Number(t.replace(/\.(?=\d{3}(\D|$))/g, "")); return Number.isFinite(v) ? Math.round(v * 100) : 0; };
const fmt = (c: number) => (c / 100).toFixed(2).replace(".", ",");
const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const somaDias = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const proxSexta = (de: string) => { const d = new Date(`${de}T12:00:00Z`).getUTCDay(); return somaDias(de, ((5 - d + 7) % 7) || 7); };
const inicioDoMes = (de: string, k: number) => { const [y, m] = de.split("-").map(Number); const d = new Date(Date.UTC(y, m - 1 + k, 1)); return d.toISOString().slice(0, 10); };

/** Converte para o formato da API. */
export function blocosApi(bs: BlocoUI[]) {
  return bs.map((b) => b.tipo === "avulsa"
    ? { tipo: "avulsa" as const, centavos: centavosDe(b.valor), vencimento: b.vencimento, meio: b.meio, descricao: b.descricao || null }
    : { tipo: "serie" as const, n: b.n, inicio: b.inicio, a_cada: b.a_cada, meio: b.meio, descricao: b.descricao || null, pular_ocupadas: b.pular_ocupadas,
        ...(b.modo === "cada" ? { centavos_cada: centavosDe(b.valor) } : { total_centavos: centavosDe(b.valor) }) });
}
export const modalidadesApi = (ms: ModalidadeUI[]) => ms.map((m) => ({ id: m.id, rotulo: m.rotulo, recomendada: m.recomendada, blocos: blocosApi(m.blocos) }));

/** Modelos prontos a partir do total: as duas condições excepcionais (semanal até 7 dias antes do último encontro). */
export function modelos(totalCent: number, limite: string | null): ModalidadeUI[] {
  const hoje = hojeSP(), sexta1 = somaDias(proxSexta(hoje), 7); // semanais a partir da sexta da semana que vem
  const semanas = (ate: string | null) => { if (!ate) return 11; let n = 0; for (let d = sexta1; d <= ate; d = somaDias(d, 7)) n++; return Math.max(1, Math.min(52, n)); };
  const n1 = semanas(limite);
  const e1 = Math.min(100000, Math.round(totalCent * 0.26));
  const pix1 = Math.round(e1 * 0.4), cart1 = e1 - pix1;
  const cada1 = Math.floor((totalCent - e1) / n1), e1b = totalCent - cada1 * n1; // o arredondamento vai para a entrada no cartão
  const jan = inicioDoMes(hoje, 1), fev = inicioDoMes(hoje, 2);
  const fixa = Math.min(50000, Math.round(totalCent * 0.13));
  const datasFixas = [jan, fev].map((d) => { const dd = new Date(`${d}T12:00:00Z`).getUTCDay(); return somaDias(d, (5 - dd + 7) % 7); }); // a 1ª sexta do mês
  const n2 = Math.max(1, n1 - datasFixas.filter((d) => !limite || d <= limite).length);
  return [
    { id: "m1", rotulo: "Modalidade 1 — Entrada híbrida", recomendada: true, blocos: [
      { tipo: "avulsa", valor: fmt(pix1), vencimento: hoje, meio: "pix", descricao: "Entrada (Pix)" },
      { tipo: "avulsa", valor: fmt(cart1 + (e1b - e1)), vencimento: hoje, meio: "cartao", descricao: "Entrada (cartão)" },
      { tipo: "serie", n: n1, inicio: sexta1, a_cada: "semana", modo: "cada", valor: fmt(cada1), meio: "pix", descricao: "Semanal (sexta)", pular_ocupadas: false },
    ] },
    { id: "m2", rotulo: "Modalidade 2 — Sem cartão", recomendada: false, blocos: [
      { tipo: "avulsa", valor: fmt(fixa), vencimento: hoje, meio: "pix", descricao: "Entrada" },
      ...datasFixas.filter((d) => !limite || d <= limite).map((d): BlocoUI => ({ tipo: "avulsa", valor: fmt(fixa), vencimento: d, meio: "pix", descricao: "Pagamento do início do mês" })),
      { tipo: "serie", n: n2, inicio: sexta1, a_cada: "semana", modo: "total", valor: fmt(totalCent - fixa * (1 + datasFixas.filter((d) => !limite || d <= limite).length)), meio: "pix", descricao: "Semanal (sexta)", pular_ocupadas: true },
    ] },
  ];
}

function somaBloco(b: BlocoUI) { return b.tipo === "avulsa" ? centavosDe(b.valor) : b.modo === "cada" ? centavosDe(b.valor) * b.n : centavosDe(b.valor); }

export function EditorModalidades({ valor, onChange, totalCent, limite }: { valor: ModalidadeUI[]; onChange: (m: ModalidadeUI[]) => void; totalCent: number; limite: string | null }) {
  const set = (i: number, m: ModalidadeUI) => onChange(valor.map((x, j) => (j === i ? m : x)));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" disabled={totalCent < 100} onClick={() => onChange(modelos(totalCent, limite))}>Usar as 2 modalidades padrão</Button>
        {valor.length < 3 && <Button size="sm" variant="ghost" onClick={() => onChange([...valor, { id: `m${Date.now() % 100000}`, rotulo: `Modalidade ${valor.length + 1}`, recomendada: !valor.length, blocos: [{ tipo: "avulsa", valor: "", vencimento: hojeSP(), meio: "pix", descricao: "Entrada" }] }])}><Plus className="h-3.5 w-3.5" />Modalidade</Button>}
        {limite && <span className="text-[11px] text-ink-muted">Quitação até {limite.slice(8, 10)}/{limite.slice(5, 7)} (7 dias antes do último encontro)</span>}
      </div>
      {valor.map((m, i) => {
        const soma = m.blocos.reduce((t, b) => t + somaBloco(b), 0), dif = totalCent - soma;
        return (
          <div key={m.id} className={cn("space-y-2 rounded-2xl p-3 ring-1", m.recomendada ? "ring-brand-300 bg-brand-50/40" : "ring-line")}>
            <div className="flex items-center gap-2">
              <Input value={m.rotulo} onChange={(e) => set(i, { ...m, rotulo: e.target.value })} className="h-8 font-semibold" />
              <button type="button" title="Recomendada" onClick={() => onChange(valor.map((x, j) => ({ ...x, recomendada: j === i })))} className={cn("rounded-lg p-1.5", m.recomendada ? "text-amber-500" : "text-ink-muted")}><Star className="h-4 w-4" fill={m.recomendada ? "currentColor" : "none"} /></button>
              <button type="button" onClick={() => onChange(valor.filter((_, j) => j !== i))} className="rounded-lg p-1.5 text-ink-muted hover:text-coral-600"><Trash2 className="h-4 w-4" /></button>
            </div>
            {m.blocos.map((b, k) => {
              const setB = (nb: BlocoUI) => set(i, { ...m, blocos: m.blocos.map((x, j) => (j === k ? nb : x)) });
              return (
                <div key={k} className="grid grid-cols-12 items-center gap-1.5 text-xs">
                  {b.tipo === "avulsa" ? <>
                    <Input className="col-span-3 h-8" inputMode="decimal" value={b.valor} onChange={(e) => setB({ ...b, valor: e.target.value })} placeholder="R$" />
                    <Input className="col-span-4 h-8" type="date" value={b.vencimento} onChange={(e) => setB({ ...b, vencimento: e.target.value })} />
                  </> : <>
                    <Input className="col-span-2 h-8" type="number" min={1} max={60} value={b.n} onChange={(e) => setB({ ...b, n: Math.max(1, Number(e.target.value) || 1) })} title="Quantos pagamentos" />
                    <Select className="col-span-2 h-8 px-1 text-xs" value={b.modo} onChange={(e) => setB({ ...b, modo: e.target.value as "cada" | "total" })}><option value="cada">× de</option><option value="total">total</option></Select>
                    <Input className="col-span-2 h-8" inputMode="decimal" value={b.valor} onChange={(e) => setB({ ...b, valor: e.target.value })} placeholder="R$" />
                    <Select className="col-span-2 h-8 px-1 text-xs" value={b.a_cada} onChange={(e) => setB({ ...b, a_cada: e.target.value as "semana" })}><option value="semana">semanal</option><option value="quinzena">quinzenal</option><option value="mes">mensal</option></Select>
                    <Input className="col-span-3 h-8" type="date" value={b.inicio} onChange={(e) => setB({ ...b, inicio: e.target.value })} title="1º vencimento" />
                  </>}
                  <Select className={cn("h-8 px-1 text-xs", b.tipo === "avulsa" ? "col-span-4" : "col-span-12 sm:col-span-1")} value={b.meio} onChange={(e) => setB({ ...b, meio: e.target.value as MeioB })}><option value="livre">Pix ou cartão</option><option value="pix">Só Pix</option><option value="cartao">Só cartão</option></Select>
                  <button type="button" className="col-span-1 justify-self-end text-ink-muted hover:text-coral-600" onClick={() => set(i, { ...m, blocos: m.blocos.filter((_, j) => j !== k) })}><Trash2 className="h-3.5 w-3.5" /></button>
                  {b.tipo === "serie" && <label className="col-span-12 flex items-center gap-1.5 text-[11px] text-ink-muted"><input type="checkbox" checked={b.pular_ocupadas} onChange={(e) => setB({ ...b, pular_ocupadas: e.target.checked })} />pular as datas que já têm pagamento avulso</label>}
                </div>
              );
            })}
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="ghost" className="h-7" onClick={() => set(i, { ...m, blocos: [...m.blocos, { tipo: "avulsa", valor: "", vencimento: hojeSP(), meio: "pix", descricao: "" }] })}><Plus className="h-3 w-3" />Pagamento numa data</Button>
              <Button size="sm" variant="ghost" className="h-7" onClick={() => set(i, { ...m, blocos: [...m.blocos, { tipo: "serie", n: 4, inicio: somaDias(proxSexta(hojeSP()), 7), a_cada: "semana", modo: "total", valor: dif > 0 ? fmt(dif) : "", meio: "pix", descricao: "Semanal", pular_ocupadas: true }] })}><Plus className="h-3 w-3" />Série (toda semana…)</Button>
              <span className={cn("ml-auto text-xs font-semibold", dif === 0 ? "text-emerald-300" : "text-coral-600")}>{dif === 0 ? `Fecha ${brl(totalCent)} ✓` : dif > 0 ? `Faltam ${brl(dif)}` : `Sobram ${brl(-dif)}`}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
