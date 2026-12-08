/** Produtos contratados: etiquetas com sugestões (os produtos já usados nos clientes) e texto livre para um novo. */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { api } from "@/lib/api";
import { Input } from "@/components/ui";

export function ProdutosInput({ valor, onChange }: { valor: string[]; onChange: (v: string[]) => void }) {
  const [texto, setTexto] = useState("");
  const sugestoes = useQuery({ queryKey: ["produtos-clientes"], staleTime: 300_000, queryFn: () => api.get<{ items: string[] }>("/api/cursos/produtos") });
  const add = (p: string) => { const t = p.trim(); if (t && !valor.includes(t)) onChange([...valor, t]); setTexto(""); };
  return (
    <div className="space-y-2">
      {valor.length > 0 && <div className="flex flex-wrap gap-1.5">{valor.map((p) => (
        <span key={p} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-900">{p}
          <button type="button" aria-label={`Tirar ${p}`} onClick={() => onChange(valor.filter((x) => x !== p))}><X className="h-3 w-3" /></button></span>))}</div>}
      <Input list="produtos-sugeridos" value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(texto); } }} onBlur={() => texto && add(texto)} placeholder="Digite ou escolha um produto e aperte Enter" className="h-9 text-sm" />
      <datalist id="produtos-sugeridos">{(sugestoes.data?.items ?? []).filter((p) => !valor.includes(p)).map((p) => <option key={p} value={p} />)}</datalist>
    </div>
  );
}
