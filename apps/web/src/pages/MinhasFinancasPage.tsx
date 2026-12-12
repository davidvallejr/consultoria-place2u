/**
 * Minha conta › Minhas finanças: o Financeiro de cada pessoa da equipe (consultor, especialista, prestador, closer…).
 * Contas pessoais + as do próprio CNPJ, privadas: a Place2u não vê. Abre em /financas (mesmo endereço do sistema),
 * com a entrada automática pelo login daqui.
 */
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AcessoFinancas } from "@/components/AcessoFinancas";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowLeft, Building2, Lock, Wallet, LineChart, Landmark } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { Button, Card, LoadError, PageHeader, Spinner } from "@/components/ui";

export default function MinhasFinancasPage() {
  const me = useMe();
  const st = useQuery({ queryKey: ["financas-status"], queryFn: () => api.get<{ ligado: boolean; pode: boolean }>("/api/financas/status") });
  const [jaTem, setJaTem] = useState<string | null>(null);
  const entrar = useMutation({
    mutationFn: () => api.post<{ url?: string; conta_existente?: boolean; login?: string }>("/api/financas/entrar"),
    onSuccess: (r) => {
      if (r.url) { window.location.href = r.url; return; }
      if (r.conta_existente) setJaTem(r.login ?? "/financas/login");
    },
  });
  // vindo do botão "Entrar com minha conta Place Prime" da tela de login das finanças: abre direto
  const [params] = useSearchParams();
  const auto = useRef(false);
  useEffect(() => {
    if (params.get("abrir") === "1" && st.data?.ligado && st.data.pode && !auto.current) { auto.current = true; entrar.mutate(); }
  }, [params, st.data, entrar]);
  const areaPropria = me.data?.papel === "closer" ? "/cobrar" : me.data?.papel === "prestador" ? "/minhas-notas-pj" : null;

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-6">
      {areaPropria && <Link to={areaPropria} className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="h-4 w-4" />Voltar</Link>}
      <PageHeader title="Minhas finanças" subtitle="Suas contas pessoais e as do seu CNPJ num lugar só. Privado: só você vê." />
      {st.isLoading ? <div className="flex justify-center py-10"><Spinner className="h-6 w-6" /></div> : st.error ? <LoadError error={st.error} retry={() => st.refetch()} /> : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Card className="p-4">
              <div className="flex items-center gap-2 font-semibold"><Lock className="h-4 w-4 text-amber-500" />Pessoal</div>
              <p className="mt-1 text-sm text-ink-muted">Casa, família, cartão, investimentos. Lance gastos e entradas, importe o extrato do banco (OFX) e veja para onde vai o dinheiro.</p>
            </Card>
            <Card className="p-4">
              <div className="flex items-center gap-2 font-semibold"><Building2 className="h-4 w-4 text-sky-500" />Meu CNPJ (MEI ou empresa)</div>
              <p className="mt-1 text-sm text-ink-muted">O que você fatura e o que paga como PJ: DAS, ISS, contador, ferramentas e a retirada para o pessoal. Separado do pessoal.</p>
            </Card>
            <Card className="p-4">
              <div className="flex items-center gap-2 font-semibold"><Wallet className="h-4 w-4 text-emerald-500" />A pagar e a receber</div>
              <p className="mt-1 text-sm text-ink-muted">Vencimentos, parcelas e o que já foi pago, com aviso do que está atrasado.</p>
            </Card>
            <Card className="p-4">
              <div className="flex items-center gap-2 font-semibold"><LineChart className="h-4 w-4 text-violet-500" />Resultado e fluxo de caixa</div>
              <p className="mt-1 text-sm text-ink-muted">Quanto sobra no mês e como fica o caixa nas próximas semanas.</p>
            </Card>
          </div>
          <Card className="space-y-3 p-4">
            <div className="flex items-start gap-2 text-sm text-ink-muted"><Lock className="mt-0.5 h-4 w-4 shrink-0" /><span>Nem a diretoria nem a Place2u têm acesso aos seus dados: o espaço pessoal é guardado cifrado e o do CNPJ só abre para você. Você entra com o seu login daqui, sem outra senha.</span></div>
            {!st.data?.ligado ? (
              <p className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-300 dark:text-amber-300">Minhas finanças ainda não foi ligado no servidor.</p>
            ) : !st.data.pode ? (
              <p className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-300 dark:text-amber-300">As finanças são pessoais: não abrem no modo "ver como".</p>
            ) : jaTem ? (
              <div className="space-y-2 rounded-xl bg-sky-500/10 p-3 text-sm">
                <p>Você já tem um login próprio no Financeiro com este e-mail (com senha e verificação em duas etapas). Entre por ele:</p>
                <a className="inline-flex items-center gap-2 font-semibold text-sky-300 underline dark:text-sky-300" href={jaTem}><Landmark className="h-4 w-4" />Abrir o Financeiro</a>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <Button onClick={() => entrar.mutate()} loading={entrar.isPending} data-abrir-financas><Wallet className="h-4 w-4" />Abrir minhas finanças</Button>
                {entrar.error && <span className="text-sm text-rose-600">{(entrar.error as Error).message}</span>}
              </div>
            )}
          </Card>
          {st.data?.ligado && st.data.pode && !jaTem && <Card className="p-4"><AcessoFinancas /></Card>}
          <p className="text-xs text-ink-muted">Lá dentro: o seletor no topo troca entre Pessoal e o seu CNPJ. Para cadastrar o CNPJ, abra o seletor e clique em "Cadastrar meu CNPJ".</p>
        </>
      )}
    </div>
  );
}
