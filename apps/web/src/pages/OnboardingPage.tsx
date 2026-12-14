/** Onboarding do cliente: quem está entrando (Sucesso do cliente), os passos que o sistema mostra e como a equipe se apresenta. */
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { LoadError, PageHeader, Spinner, Tabs } from "@/components/ui";
import { Apresentacoes } from "@/components/onboarding/Apresentacoes";
import { CONFIG, EditorPassos, type ConfigOnboarding } from "@/components/onboarding/EditorPassos";
import { PainelCS } from "@/components/onboarding/PainelCS";

type Aba = "clientes" | "passos" | "equipe";
export default function OnboardingPage() {
  const [sp, setSp] = useSearchParams(), me = useMe().data, semCarteira = me?.papel === "marketing";
  const aba = (["clientes", "passos", "equipe"].includes(sp.get("aba") ?? "") ? sp.get("aba") : semCarteira ? "passos" : "clientes") as Aba;
  const q = useQuery({ queryKey: CONFIG, enabled: aba !== "clientes", queryFn: () => api.get<ConfigOnboarding>("/api/onboarding") });
  return (
    <div className="page py-6">
      <PageHeader title="Onboarding do cliente" subtitle="O sistema ensina; você acompanha." />
      <Tabs<Aba> className="mb-5" value={aba} onChange={(v) => setSp(v === "clientes" ? {} : { aba: v }, { replace: true })} items={[...(semCarteira ? [] : [{ value: "clientes" as const, label: "Clientes" }]), { value: "passos", label: "Passos" }, { value: "equipe", label: "Apresentação da equipe" }]} />
      {aba === "clientes" ? <PainelCS /> : q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <div className="flex h-40 items-center justify-center"><Spinner className="h-7 w-7" /></div> : aba === "passos" ? <EditorPassos c={q.data} /> : <Apresentacoes c={q.data} />}
    </div>
  );
}
