/** Cláusulas próprias do contrato (do fork): colar o texto → o sistema separa título e texto; cada uma pode substituir uma cláusula padrão. */
import { useState } from "react";
import { Plus, Trash2, Wand2 } from "lucide-react";
import { contrato as C } from "@place2u/domain";
import { Button, Input, Select, Textarea } from "@/components/ui";

export type Clausula = { titulo: string; texto: string; substitui?: string | null };

export function ClausulasEditor({ value, onChange }: { value: Clausula[]; onChange: (v: Clausula[]) => void }) {
  const [colar, setColar] = useState("");
  const set = (i: number, k: keyof Clausula, v: string | null) => onChange(value.map((c, j) => (j === i ? { ...c, [k]: v } : c)));
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Textarea rows={4} value={colar} onChange={(e) => setColar(e.target.value)} placeholder={"Cole aqui as cláusulas. Ex.:\nCLÁUSULA 7ª – ACESSO ÀS CONTAS\nA CONTRATANTE dará acesso de colaborador..."} />
        <Button size="sm" variant="outline" disabled={!colar.trim()} onClick={() => { onChange([...value, ...C.lerClausulas(colar)]); setColar(""); }}><Wand2 className="h-3.5 w-3.5" />Organizar e adicionar</Button>
      </div>
      {value.map((c, i) => (
        <div key={i} className="space-y-2 rounded-xl border border-line p-3">
          <div className="flex flex-wrap gap-2">
            <Input className="min-w-48 flex-1" value={c.titulo} placeholder="Título (ex.: Do acesso às contas)" onChange={(e) => set(i, "titulo", e.target.value)} />
            <Select className="w-64" value={c.substitui ?? ""} onChange={(e) => set(i, "substitui", e.target.value || null)}>
              <option value="">Cláusula a mais</option>
              {Object.entries(C.SUBSTITUIVEIS).map(([id, t]) => <option key={id} value={id}>Substitui: {t}</option>)}
            </Select>
            <Button variant="ghost" size="icon" onClick={() => onChange(value.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
          </div>
          <Textarea rows={Math.min(8, Math.max(2, Math.ceil(c.texto.length / 110)))} value={c.texto} onChange={(e) => set(i, "texto", e.target.value)} />
        </div>
      ))}
      <Button size="sm" variant="ghost" onClick={() => onChange([...value, { titulo: "", texto: "", substitui: null }])}><Plus className="h-3.5 w-3.5" />Cláusula em branco</Button>
    </div>
  );
}
