/**
 * /cobrar — o link do closer: entra com e-mail e senha e só vê o gerador de cobranças do PlacePay
 * (monta a condição, gera o link, copia e manda ao cliente) e as cobranças que ele mesmo criou.
 * Gestor e equipe também podem usar (atalho sem o resto do painel).
 */
import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { api } from "@/lib/api";
import { podeTela, useMe } from "@/lib/session";
import { Button, Spinner, Tabs } from "@/components/ui";
import { CartaoPedido, VenderPlacePay, type PedidoPP } from "@/components/placepay/VenderPlacePay";
import { GuiaEquipe } from "@/components/GuiaTela";
import { ExtratoCobrancas } from "@/components/placepay/Extrato";

export default function CobrarPage() {
  const me = useMe();
  const loc = useLocation();
  const qc = useQueryClient();
  const [aba, setAba] = useState<"nova" | "links" | "extrato">("nova");
  const [base, setBase] = useState<string | null>(null);
  const meus = useQuery({ queryKey: ["pp-pedidos"], queryFn: () => api.get<{ itens: PedidoPP[] }>("/api/placepay/pedidos"), enabled: !!me.data && aba === "links", refetchInterval: 10_000 });
  const sair = useMutation({ mutationFn: () => api.post("/api/auth/logout", {}), onSettled: () => { qc.clear(); window.location.href = "/entrar?volta=/cobrar"; } });
  if (me.isLoading) return <div className="flex h-[60vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  if (!me.data) return <Navigate to={`/entrar?volta=${encodeURIComponent(loc.pathname)}`} replace />;
  if (me.data.papel === "cliente") return <Navigate to="/meu" replace />;
  return (
    <div className="mx-auto min-h-dvh max-w-2xl px-4 py-6">
      <GuiaEquipe me={me.data} />
      <header className="mb-4 flex items-center justify-between">
        <div><h1 className="text-xl font-bold">Place<span className="text-brand-600">Pay</span> <span className="text-base font-normal text-ink-muted">· cobranças</span></h1><p className="text-xs text-ink-muted">{me.data.nome}</p></div>
        <div className="flex items-center gap-1">{podeTela(me.data, "/financeiro") && <Link to="/minhas-financas" className="rounded-full px-3 py-1.5 text-sm text-ink-muted hover:text-ink">Minhas finanças</Link>}<Button variant="ghost" size="sm" onClick={() => sair.mutate()}><LogOut className="h-4 w-4" />Sair</Button></div>
      </header>
      <Tabs value={aba} onChange={(v) => { setAba(v as "nova"); if (v === "nova") setBase(null); }} items={[{ value: "nova", label: "Nova cobrança" }, { value: "links", label: "Meus links" }, { value: "extrato", label: "Extrato" }]} className="mb-4" />
      {aba === "nova" && <div className="card p-4 sm:p-5"><VenderPlacePay key={base ?? "nova"} basePedidoId={base} /></div>}
      {aba === "links" && (!meus.data ? <Spinner /> : !meus.data.itens.length ? <p className="text-sm text-ink-muted">Você ainda não gerou cobranças.</p>
        : <div className="space-y-3">{meus.data.itens.map((p) => <CartaoPedido key={p.id} p={p} onMudou={() => qc.invalidateQueries({ queryKey: ["pp-pedidos"] })} />)}</div>)}
      {aba === "extrato" && <ExtratoCobrancas onNovaCobranca={(id) => { setBase(id); setAba("nova"); }} />}
    </div>
  );
}
