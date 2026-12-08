/**
 * Chat de mensagens na sala de vídeo — equipe e cliente conversam por texto durante a chamada.
 * As mensagens são voláteis (não salvas); útil para links, anotações e quando o áudio falha.
 */
import { useState, useRef, useEffect } from "react";
import { Send, MessageCircle, X } from "lucide-react";
import { cn } from "@/lib/cn";

export interface Mensagem {
  id: string;
  de: string;
  nome: string;
  texto: string;
  hora: string;
  equipe: boolean;
}

interface Props {
  mensagens: Mensagem[];
  onEnviar: (texto: string) => void;
  meuId: string;
  onFechar?: () => void;
  className?: string;
}

export function ChatSala({ mensagens, onEnviar, meuId, onFechar, className }: Props) {
  const [texto, setTexto] = useState("");
  const fimRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Scroll automático para a última mensagem
  useEffect(() => {
    fimRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [mensagens.length]);

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    const t = texto.trim();
    if (!t) return;
    onEnviar(t);
    setTexto("");
    inputRef.current?.focus();
  }

  return (
    <div className={cn("flex h-full max-h-[420px] flex-col rounded-2xl bg-black/80 backdrop-blur", className)}>
      {/* Cabeçalho */}
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-2">
          <MessageCircle className="h-4 w-4 text-brand-400" />
          <span className="text-sm font-semibold text-white">Mensagens</span>
        </div>
        {onFechar && (
          <button type="button" onClick={onFechar} aria-label="Fechar mensagens" className="rounded-full p-1 hover:bg-white/10">
            <X className="h-4 w-4 text-white/70" />
          </button>
        )}
      </div>

      {/* Lista de mensagens */}
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-2">
        {mensagens.length === 0 && (
          <p className="py-4 text-center text-sm text-white/50">
            Nenhuma mensagem ainda. Diga oi!
          </p>
        )}
        {mensagens.map((m) => (
          <div
            key={m.id}
            className={cn(
              "max-w-[85%] rounded-2xl px-3 py-2",
              m.de === meuId
                ? "ml-auto bg-brand-600 text-white"
                : m.equipe
                  ? "bg-zinc-700 text-white"
                  : "bg-white/10 text-white"
            )}
          >
            {m.de !== meuId && (
              <p className="mb-0.5 text-[10px] font-semibold opacity-70">
                {m.nome} {m.equipe && "· Place2u"}
              </p>
            )}
            <p className="text-sm break-words whitespace-pre-wrap">{m.texto}</p>
            <p className="mt-0.5 text-right text-[10px] opacity-50">{m.hora}</p>
          </div>
        ))}
        <div ref={fimRef} />
      </div>

      {/* Campo de envio */}
      <form onSubmit={enviar} className="flex items-center gap-2 border-t border-white/10 p-3">
        <input
          ref={inputRef}
          type="text"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Digite uma mensagem..."
          className="flex-1 rounded-full bg-white/10 px-4 py-2 text-sm text-white placeholder:text-white/40 focus:bg-white/15 focus:outline-none"
          maxLength={500}
        />
        <button type="submit" aria-label="Enviar" disabled={!texto.trim()} className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-600 text-white transition hover:bg-brand-700 disabled:opacity-40">
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
