/** Uma ferramenta do cinto: conta, lista de conferência ou textos prontos. O que ele preenche fica só neste aparelho. */
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import type { ferramentas as F } from "@place2u/domain";
import { Button, Dialog, Field, Input } from "@/components/ui";
import { cn } from "@/lib/cn";

function useGuardado<T>(chave: string, inicial: T) {
  const [v, setV] = useState<T>(() => { try { return (JSON.parse(localStorage.getItem(chave) ?? "null") as T) ?? inicial; } catch { return inicial; } });
  return [v, (n: T) => { setV(n); try { localStorage.setItem(chave, JSON.stringify(n)); } catch { /* sem storage: vale só agora */ } }] as const;
}
/** "1.234,50", "1234,5" e "12.5" */
export const lerNumero = (t: string) => { const s = t.replace(/[^\d,.]/g, ""); return Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, "") : s) || 0; };

export function Ferramenta({ f, caixa, onClose }: { f: F.Ferramenta; caixa: string; onClose: () => void }) {
  const chave = `p2u-cinto:${caixa}:${f.tecnica}`;
  return <Dialog open onOpenChange={(x) => !x && onClose()} title={f.nome} description={f.para}>{f.tipo === "conta" ? <Conta f={f} chave={chave} /> : f.tipo === "lista" ? <Lista itens={f.itens} chave={chave} /> : <Textos textos={f.textos} />}</Dialog>;
}
function Conta({ f, chave }: { f: Extract<F.Ferramenta, { tipo: "conta" }>; chave: string }) {
  const [v, setV] = useGuardado<Record<string, string>>(chave, {});
  const txt = (c: F.Campo) => v[c.id] ?? (c.padrao != null ? String(c.padrao) : ""), falta = f.campos.filter((c) => c.padrao == null && txt(c).trim() === "");
  const r = falta.length ? null : f.calcular(Object.fromEntries(f.campos.map((c) => [c.id, lerNumero(txt(c))])));
  return (
    <div className="space-y-5" data-ferramenta="conta">
      <div className="grid gap-4 sm:grid-cols-2">{f.campos.map((c) => <Field key={c.id} label={`${c.rotulo} (${c.unidade === "un" ? "unidades" : c.unidade})`} hint={c.dica}><Input inputMode="decimal" value={txt(c)} onChange={(e) => setV({ ...v, [c.id]: e.target.value })} /></Field>)}</div>
      <div className="rounded-2xl bg-[#141d29] p-5 text-white" role="status">
        {r ? <><p className="text-sm text-white/70">{r.principal[0]}</p><p className="text-3xl font-semibold tabular-nums">{r.principal[1]}</p>
          {r.linhas.length > 0 && <dl className="mt-4 space-y-1.5 border-t border-white/15 pt-3 text-sm">{r.linhas.map(([k, x]) => <div key={k} className="flex justify-between gap-4"><dt className="text-white/70">{k}</dt><dd className="text-right font-medium tabular-nums">{x}</dd></div>)}</dl>}
          {r.aviso && <p className="mt-4 rounded-xl bg-[#ffc857] px-3 py-2 text-sm font-medium text-[#3c2a05]">{r.aviso}</p>}</>
          : <p className="text-sm text-white/70">{falta.length ? `Preencha ${falta.map((c) => c.rotulo.toLowerCase()).join(", ")} para ver o resultado.` : "Confira os valores: os principais precisam ser maiores que zero."}</p>}
      </div>
      <p className="text-xs text-ink-muted">Os valores ficam guardados só neste aparelho.</p>
    </div>
  );
}
function Lista({ itens, chave }: { itens: string[]; chave: string }) {
  const [feitos, setFeitos] = useGuardado<number[]>(chave, []);
  return (
    <div data-ferramenta="lista"><ul className="divide-y divide-line">{itens.map((t, i) => { const ok = feitos.includes(i); return <li key={t}><button type="button" role="checkbox" aria-checked={ok} onClick={() => setFeitos(ok ? feitos.filter((x) => x !== i) : [...feitos, i])} className="flex min-h-12 w-full items-center gap-3 py-2 text-left"><span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-lg border-2", ok ? "border-emerald-500 bg-emerald-500 text-white" : "border-ink-soft")}>{ok && <Check className="h-4 w-4" strokeWidth={3} aria-hidden />}</span><span className={cn(ok && "text-ink-muted")}>{t}</span></button></li>; })}</ul>
      <div className="mt-4 flex items-center justify-between gap-3"><p className="text-sm text-ink-muted" role="status">{feitos.length === itens.length ? "Tudo conferido." : `${feitos.length} de ${itens.length} conferidos.`}</p>{feitos.length > 0 && <Button variant="secondary" size="sm" onClick={() => setFeitos([])}>Começar de novo</Button>}</div></div>
  );
}
function Textos({ textos }: { textos: [string, string][] }) {
  const copiar = (t: string) => navigator.clipboard.writeText(t).then(() => toast.success("Texto copiado."), () => toast.error("Não consegui copiar. Selecione o texto e copie."));
  return <ul className="divide-y divide-line" data-ferramenta="textos">{textos.map(([t, x]) => <li key={t} className="py-4 first:pt-0"><div className="flex items-center justify-between gap-3"><h4 className="font-semibold">{t}</h4><Button variant="secondary" size="sm" onClick={() => copiar(x)}><Copy className="h-4 w-4" aria-hidden />Copiar</Button></div><p className="mt-1.5 text-sm text-ink-muted">{x}</p></li>)}</ul>;
}
