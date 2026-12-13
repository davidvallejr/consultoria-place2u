/** A trilha de um cliente, para quem acompanha: o consultor dele, o especialista que confere e a gestão. */
import { useNavigate, useParams } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { JogoEquipe } from "@/components/jogo/JogoEquipe";

export default function TrilhaPage() {
  const { id = "" } = useParams(), nav = useNavigate();
  return <div className="page py-6"><button type="button" onClick={() => (history.length > 1 ? nav(-1) : nav("/hoje"))} className="mb-4 inline-flex min-h-11 items-center gap-1 text-[15px] font-medium text-brand-600 hover:underline"><ChevronLeft className="h-4 w-4" />Voltar</button><JogoEquipe key={id} contratoId={id} /></div>;
}
