/** /assinar/:token — o cliente lê e assina o contrato (link mandado pelo WhatsApp). */
import { useParams } from "react-router-dom";
import { AssinaturaContrato } from "@/components/AssinaturaContrato";
import { ClienteShell } from "@/components/ClienteShell";

export default function AssinarContratoPage() {
  const { token = "" } = useParams();
  return (
    <ClienteShell estreito>
      <h1 className="mb-6 text-[34px] font-semibold leading-tight">Assinatura do contrato</h1>
      <AssinaturaContrato token={token} />
    </ClienteShell>
  );
}
