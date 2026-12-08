/** /assinatura — a consultoria deste endereço está com a assinatura pendente (suspensa, cancelada ou aguardando pagamento). */
import { Logo } from "@/components/Logo";
import { useConsultoria } from "@/lib/consultoria";

export default function AssinaturaPendentePage() {
  const c = useConsultoria().data;
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-canvas px-6 text-center">
      <Logo />
      <h1 className="text-2xl font-bold tracking-tight">Assinatura pendente</h1>
      <p className="max-w-md text-ink-muted">{c?.status === "aguardando" ? "O pagamento ainda não foi confirmado. Assim que a confirmação chegar, o acesso é liberado sozinho." : "O acesso desta consultoria está pausado. Os dados continuam guardados: regularize a assinatura e tudo volta como estava."}</p>
      <a href="/planos" className="inline-flex h-11 items-center rounded-full bg-brand-600 px-6 font-semibold text-white">Regularizar a assinatura</a>
      <p className="text-xs text-ink-soft">Dúvidas: fale com o suporte da Place2u Consultoria.</p>
    </div>
  );
}
