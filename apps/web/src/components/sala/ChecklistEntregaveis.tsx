/**
 * Checklist de entregáveis da reunião — o cliente cria itens durante a chamada; a equipe vê ao vivo.
 * Usado para registrar o que foi acordado (deliverables), visível dos dois lados.
 * Os itens são sincronizados via WebSocket e salvos no evento ao encerrar.
 */
import { useState } from "react";
import { Plus, Check, Trash2, ClipboardList, ChevronDown, ChevronUp, X } from "lucide-react";
import { cn } from "@/lib/cn";

export interface ItemChecklist {
  id: string;
  texto: string;
  feito: boolean;
  criadoPor: string;
  nomeAutor: string;
}

interface Props {
  itens: ItemChecklist[];
  onAdicionar: (texto: string) => void;
  onToggle: (id: string) => void;
  onRemover: (id: string) => void;
  meuId: string;
  equipe: boolean;
  onFechar?: () => void;
  className?: string;
}

export function ChecklistEntregaveis({
  itens,
  onAdicionar,
  onToggle,
  onRemover,
  meuId,
  equipe,
  onFechar,
  className,
}: Props) {
  const [novoItem, setNovoItem] = useState("");
  const [expandido, setExpandido] = useState(true);

  function adicionar(e: React.FormEvent) {
    e.preventDefault();
    const t = novoItem.trim();
    if (!t) return;
    onAdicionar(t);
    setNovoItem("");
  }

  const feitos = itens.filter((i) => i.feito).length;
  const total = itens.length;

  return (
    <div className={cn("flex flex-col rounded-2xl bg-black/80 backdrop-blur", className)}>
      {/* Cabeçalho */}
      <button
        type="button"
        onClick={() => setExpandido(!expandido)}
        className="flex items-center justify-between border-b border-white/10 px-4 py-3"
      >
        <div className="flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-emerald-400" />
          <span className="text-sm font-semibold text-white">Entregáveis</span>
          {total > 0 && (
            <span className="rounded-full bg-emerald-600/30 px-2 py-0.5 text-xs text-emerald-300">
              {feitos}/{total}
            </span>
          )}
        </div>
        <span className="flex items-center gap-1">
          {expandido ? <ChevronUp className="h-4 w-4 text-white/50" /> : <ChevronDown className="h-4 w-4 text-white/50" />}
          {onFechar && <span role="button" tabIndex={0} aria-label="Fechar entregáveis" onClick={(e) => { e.stopPropagation(); onFechar(); }} onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); onFechar(); } }} className="rounded-full p-1 hover:bg-white/10"><X className="h-4 w-4 text-white/70" /></span>}
        </span>
      </button>

      {expandido && (
        <>
          {/* Lista de itens */}
          <div className="max-h-[250px] flex-1 overflow-y-auto p-3 space-y-1.5">
            {itens.length === 0 && (
              <p className="py-4 text-center text-sm text-white/50">
                {equipe
                  ? "O cliente pode adicionar entregáveis aqui."
                  : "Adicione o que ficou combinado na reunião."}
              </p>
            )}
            {itens.map((item) => (
              <div
                key={item.id}
                className={cn(
                  "group flex items-start gap-2 rounded-xl px-3 py-2 transition",
                  item.feito ? "bg-emerald-600/20" : "bg-white/5 hover:bg-white/10"
                )}
              >
                <button
                  type="button"
                  onClick={() => onToggle(item.id)}
                  className={cn(
                    "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition",
                    item.feito
                      ? "border-emerald-500 bg-emerald-500 text-white"
                      : "border-white/30 hover:border-white/50"
                  )}
                >
                  {item.feito && <Check className="h-3 w-3" />}
                </button>
                <div className="flex-1 min-w-0">
                  <p
                    className={cn(
                      "text-sm text-white break-words",
                      item.feito && "line-through opacity-60"
                    )}
                  >
                    {item.texto}
                  </p>
                  <p className="mt-0.5 text-[10px] text-white/40">
                    por {item.criadoPor === meuId ? "você" : item.nomeAutor}
                  </p>
                </div>
                {/* Só quem criou ou equipe pode remover */}
                {(item.criadoPor === meuId || equipe) && (
                  <button
                    type="button"
                    onClick={() => onRemover(item.id)}
                    className="shrink-0 rounded p-1 text-white/30 transition hover:bg-coral-600/30 hover:text-coral-400 md:opacity-0 md:group-hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Adicionar item */}
          <form onSubmit={adicionar} className="flex items-center gap-2 border-t border-white/10 p-3">
            <input
              type="text"
              value={novoItem}
              onChange={(e) => setNovoItem(e.target.value)}
              placeholder="Adicionar entregável..."
              className="flex-1 rounded-xl bg-white/10 px-4 py-2 text-sm text-white placeholder:text-white/40 focus:bg-white/15 focus:outline-none"
              maxLength={200}
            />
            <button type="submit" aria-label="Adicionar" disabled={!novoItem.trim()} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white transition hover:bg-emerald-700 disabled:opacity-40">
              <Plus className="h-4 w-4" />
            </button>
          </form>
        </>
      )}
    </div>
  );
}
