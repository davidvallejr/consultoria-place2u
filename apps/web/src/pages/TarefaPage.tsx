/** Tarefa do plano aberta como página (tela cheia, estilo Notion). */
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useMe } from "@/lib/session";
import { TarefaEditor } from "@/components/TarefaPagina";

export default function TarefaPage() {
  const { id = "" } = useParams();
  const me = useMe();
  const nav = useNavigate();
  return (
    <div className="page py-6">
      <button type="button" onClick={() => nav(-1)} className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink"><ArrowLeft className="h-4 w-4" />Voltar</button>
      <TarefaEditor tarefaId={id} podeEditar={!!me.data && me.data.papel !== "marketing"} telaCheia />
    </div>
  );
}
