/** /assinar/:token — o cliente lê e assina o contrato (link mandado pelo WhatsApp). */
import { useParams } from "react-router-dom";
import { Logo } from "@/components/Logo";
import { AssinaturaContrato } from "@/components/AssinaturaContrato";

export default function AssinarContratoPage() {
  const { token = "" } = useParams();
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="border-b border-line bg-surface"><div className="mx-auto flex h-16 max-w-2xl items-center px-4"><Logo /></div></header>
      <main className="mx-auto max-w-2xl px-4 pb-16 pt-5">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-brand-700">Assinatura do contrato</p>
        <AssinaturaContrato token={token} />
      </main>
    </div>
  );
}
