/** Escolher pessoas da equipe sem despejar a lista toda: digita 3 letras, a lista suspensa aparece, toca no nome. Escolhidos viram etiquetas. */
import { useId, useState } from "react";
import { X } from "lucide-react";
import { Avatar, Input } from "@/components/ui";
import { cn } from "@/lib/cn";

const MINIMO = 3;
const limpar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export interface PessoaBusca { id: string; nome: string; cargo?: string | null; foto_url?: string | null }

export function BuscarPessoas({ label, pessoas, valor, onChange, umaSo }: { label: string; pessoas: PessoaBusca[]; valor: string[]; onChange: (ids: string[]) => void; umaSo?: boolean }) {
  const id = useId();
  const [texto, setTexto] = useState(""), [foco, setFoco] = useState(0);
  const termos = limpar(texto).split(/\s+/).filter(Boolean), digitou = texto.trim().length;
  const achadas = digitou < MINIMO ? [] : pessoas.filter((p) => !valor.includes(p.id) && termos.every((t) => limpar(p.nome).includes(t))).sort((a, b) => Number(limpar(b.nome).startsWith(termos[0]!)) - Number(limpar(a.nome).startsWith(termos[0]!)) || a.nome.localeCompare(b.nome)).slice(0, 8);
  const escolhidas = valor.map((v) => pessoas.find((p) => p.id === v)).filter(Boolean) as PessoaBusca[];
  const escolher = (p: PessoaBusca) => { onChange(umaSo ? [p.id] : [...valor, p.id]); setTexto(""); setFoco(0); };
  const aberta = digitou >= MINIMO;
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      {escolhidas.length > 0 && <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="Escolhidos">{escolhidas.map((p) => (
        <li key={p.id} className="flex h-9 items-center gap-1.5 rounded-full bg-canvas pl-1 text-sm font-semibold"><Avatar name={p.nome} src={p.foto_url} className="h-7 w-7 text-[10px]" />{p.nome.split(" ").slice(0, 2).join(" ")}
          <button type="button" aria-label={`Tirar ${p.nome}`} onClick={() => onChange(valor.filter((x) => x !== p.id))} className="grid h-9 w-8 place-items-center rounded-full text-ink-muted hover:text-ink"><X className="h-3.5 w-3.5" /></button></li>))}</ul>}
      <Input id={id} role="combobox" aria-expanded={aberta} aria-controls={`${id}-l`} aria-autocomplete="list" aria-activedescendant={achadas[foco] ? `${id}-${foco}` : undefined} autoComplete="off" value={texto} placeholder="Digite 3 letras do nome"
        onChange={(e) => { setTexto(e.target.value); setFoco(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setFoco(Math.min(achadas.length - 1, foco + 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setFoco(Math.max(0, foco - 1)); }
          else if (e.key === "Enter") { e.preventDefault(); if (achadas[foco]) escolher(achadas[foco]!); }
          else if (e.key === "Escape" && texto) { e.preventDefault(); e.stopPropagation(); setTexto(""); }
          else if (e.key === "Backspace" && !texto && valor.length) onChange(valor.slice(0, -1));
        }} />
      {aberta && <ul id={`${id}-l`} role="listbox" aria-label={label} className="mt-1 max-h-56 overflow-y-auto rounded-2xl border border-line bg-surface p-1 shadow-pop">
        {achadas.map((p, i) => (
          <li key={p.id} id={`${id}-${i}`} role="option" aria-selected={i === foco} onMouseDown={(e) => { e.preventDefault(); escolher(p); }} onMouseEnter={() => setFoco(i)} className={cn("flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl px-2.5 text-sm", i === foco && "bg-canvas")}>
            <Avatar name={p.nome} src={p.foto_url} className="h-7 w-7 text-[10px]" /><span className="min-w-0 flex-1 truncate font-semibold">{p.nome}</span>{p.cargo && <span className="shrink-0 text-xs text-ink-muted">{p.cargo}</span>}
          </li>))}
        {!achadas.length && <li className="px-3 py-3 text-sm text-ink-muted">{pessoas.some((p) => valor.includes(p.id) && termos.every((t) => limpar(p.nome).includes(t))) ? "Essa pessoa já está na lista." : `Ninguém com “${texto.trim()}”.`}</li>}
      </ul>}
    </div>
  );
}
