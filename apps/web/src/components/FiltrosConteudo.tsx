/**
 * Grupos de seleção da biblioteca (para trabalhar o conteúdo certo): para quem é · canais (1 ou mais) · tipo · erros/dúvidas.
 * Usado na Biblioteca de treinos e na escolha de aulas do curso. `Classificacao` é o mesmo bloco no formulário do treino.
 */
import { PUBLICOS, TIPOS_CONTEUDO, type FiltroConteudo } from "@place2u/domain";
import { CANAIS } from "@/lib/agenda";
import { Field, Input, Select } from "@/components/ui";
import { cn } from "@/lib/cn";

const CANAIS_CONTEUDO = CANAIS.filter((c) => c.value !== "Legacy");
const alterna = (xs: string[] | undefined, x: string) => ((xs ?? []).includes(x) ? (xs ?? []).filter((y) => y !== x) : [...(xs ?? []), x]);
const Chip = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) => <button type="button" onClick={onClick} className={cn("chip h-8 px-3 text-xs", on && "chip-on")}>{children}</button>;

export function FiltrosConteudo({ f, onChange, erros }: { f: FiltroConteudo; onChange: (f: FiltroConteudo) => void; /** etiquetas de erro já usadas na biblioteca */ erros: string[] }) {
  const ativos = (f.publicos?.length ?? 0) + (f.canais?.length ?? 0) + (f.tipo ? 1 : 0) + (f.erro ? 1 : 0);
  return (
    <div className="space-y-2 rounded-2xl bg-canvas p-3">
      <div className="flex flex-wrap items-center gap-1"><span className="mr-1 w-16 text-[11px] font-semibold uppercase text-ink-soft">Para quem</span>{PUBLICOS.map((p) => <Chip key={p.id} on={!!f.publicos?.includes(p.id)} onClick={() => onChange({ ...f, publicos: alterna(f.publicos, p.id) })}>{p.label}</Chip>)}</div>
      <div className="flex flex-wrap items-center gap-1"><span className="mr-1 w-16 text-[11px] font-semibold uppercase text-ink-soft">Canais</span>{CANAIS_CONTEUDO.map((c) => <Chip key={c.value} on={!!f.canais?.includes(c.value)} onClick={() => onChange({ ...f, canais: alterna(f.canais, c.value) })}>{c.label}</Chip>)}</div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 w-16 text-[11px] font-semibold uppercase text-ink-soft">Tipo</span>
        <Select value={f.tipo ?? ""} onChange={(e) => onChange({ ...f, tipo: e.target.value || null })} className="h-8 w-auto text-xs"><option value="">Todos os tipos</option>{TIPOS_CONTEUDO.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</Select>
        <Select value={f.erro ?? ""} onChange={(e) => onChange({ ...f, erro: e.target.value || null })} className="h-8 w-auto text-xs"><option value="">Todos os erros e dúvidas</option>{erros.map((x) => <option key={x} value={x}>{x}</option>)}</Select>
        {ativos > 0 && <button type="button" onClick={() => onChange({ busca: f.busca })} className="text-xs text-ink-muted underline">limpar filtros ({ativos})</button>}
      </div>
    </div>
  );
}

export interface ClassificacaoValor { publicos: string[]; canais: string[]; tipo: string | null; erros: string[] }
/** No formulário do treino/aula: marcar para quem é, canais, tipo e os erros/dúvidas que o conteúdo resolve. */
export function Classificacao({ v, onChange, sugestoes }: { v: ClassificacaoValor; onChange: (v: ClassificacaoValor) => void; sugestoes: string[] }) {
  return (
    <Field label="Classificação (para achar o conteúdo certo)" hint="Para quem é = quem VÊ: só os setores marcados (vazio = todo o time; Cliente = pode ir para o cliente). Canais (vazio = todos), tipo e os erros ou dúvidas que resolve — separe por vírgula.">
      <div className="space-y-2">
        <div className="flex flex-wrap gap-1">{PUBLICOS.map((p) => <Chip key={p.id} on={v.publicos.includes(p.id)} onClick={() => onChange({ ...v, publicos: alterna(v.publicos, p.id) })}>{p.label}</Chip>)}</div>
        <div className="flex flex-wrap gap-1">{CANAIS_CONTEUDO.map((c) => <Chip key={c.value} on={v.canais.includes(c.value)} onClick={() => onChange({ ...v, canais: alterna(v.canais, c.value) })}>{c.label}</Chip>)}</div>
        <div className="flex flex-wrap gap-2">
          <Select value={v.tipo ?? ""} onChange={(e) => onChange({ ...v, tipo: e.target.value || null })} className="h-9 w-auto text-xs"><option value="">Tipo de conteúdo…</option>{TIPOS_CONTEUDO.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</Select>
          <Input list="erros-sugeridos" value={v.erros.join(", ")} onChange={(e) => onChange({ ...v, erros: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} placeholder="Erros/dúvidas: anúncio pausado, ACOS alto…" className="h-9 min-w-[220px] flex-1 text-xs" />
          <datalist id="erros-sugeridos">{sugestoes.map((x) => <option key={x} value={x} />)}</datalist>
        </div>
      </div>
    </Field>
  );
}
