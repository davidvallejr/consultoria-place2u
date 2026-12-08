/** /assinatura — a consultoria deste endereço está com a assinatura pendente (suspensa, cancelada ou aguardando pagamento). */
import { Logo } from "@/components/Logo";
import { useConsultoria } from "@/lib/consultoria";

export default function AssinaturaPendentePage() {
  const c = useConsultoria().data;
  return (
    <div className="area-cliente flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
      <Logo />
      <h1 className="text-[40px] font-semibold leading-tight">Assinatura pendente</h1>
      <p className="max-w-md text-lg leading-relaxed text-ink-muted">{c?.status === "aguardando" ? "O pagamento ainda não foi confirmado. Assim que a confirmação chegar, o acesso é liberado sozinho." : "O acesso desta consultoria está pausado. Os dados continuam guardados: regularize a assinatura e tudo volta como estava."}</p>
      <a href="/planos" className="inline-flex h-12 items-center rounded-full bg-ink px-7 font-semibold text-canvas">Regularizar a assinatura</a>
      <p className="text-xs text-ink-soft">Dúvidas: fale com o suporte da Place2u Consultoria.</p>
    </div>
  );
}
