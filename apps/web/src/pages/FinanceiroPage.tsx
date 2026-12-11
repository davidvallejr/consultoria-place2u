/**
 * Finanças dentro do Place Prime: o Financeiro abre aqui mesmo, no layout do painel (menu Finanças), sem trocar de sistema.
 * 1ª abertura: entrada automática (código de uso único) já indo para a página pedida; depois só troca a página.
 * Privado: os dados ficam no Financeiro, cifrados no pessoal; a Place2u não vê.
 */
import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { api } from "@/lib/api";
import { Card, Spinner } from "@/components/ui";

export default function FinanceiroPage() {
  const { pagina = "inicio" } = useParams();
  const destino = `/ir/${pagina}`;
  const [src, setSrc] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const entrou = useRef(false);
  const entrar = useMutation({
    mutationFn: () => api.post<{ url?: string; conta_existente?: boolean; login?: string }>("/api/financas/entrar"),
    onSuccess: (r) => {
      if (r.url) { entrou.current = true; setSrc(`${r.url}&volta=${encodeURIComponent(destino)}`); return; }
      if (r.conta_existente) setAviso("Você já tem um login próprio no Financeiro com este e-mail. Entre por ele em /financas/login.");
    },
    onError: (e) => setAviso((e as Error).message),
  });
  useEffect(() => {
    if (!entrou.current) { if (!entrar.isPending && !aviso) entrar.mutate(); return; }
    setSrc(`/financas${destino}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destino]);
  if (aviso) return <div className="mx-auto max-w-xl p-6"><Card className="space-y-2 p-5 text-sm"><p>{aviso}</p><Link className="font-semibold underline" to="/minhas-financas">Ver opções de acesso</Link></Card></div>;
  return (
    <div className="relative -mx-4 -my-6 sm:mx-0 sm:my-0">
      {!src && <div className="flex justify-center py-16"><Spinner className="h-6 w-6" /></div>}
      {src && <iframe key="financeiro" title="Minhas finanças" src={src} className="block h-[calc(100dvh-7.5rem)] w-full rounded-none border-0 bg-white sm:rounded-2xl sm:border sm:border-line" data-financeiro />}
    </div>
  );
}
