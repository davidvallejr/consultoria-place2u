/** Em que etapa o cliente está (entrada, antes ou depois do primeiro encontro). O servidor decide; as telas só leem. */
import { api } from "@/lib/api";
import type { DadosEntrada } from "@/components/onboarding/Entrada";

/** qual dos contratos está na tela: o painel lembra nesta aba */
export const contratoDaAba = () => { try { return sessionStorage.getItem("p2u-contrato") ?? ""; } catch { return ""; } };
export const entradaQuery = (base: string, contratoId = contratoDaAba()) => ({ queryKey: ["cliente-entrada", base, contratoId], queryFn: () => api.get<DadosEntrada>(`${base}/onboarding${contratoId ? `?contrato=${contratoId}` : ""}`), staleTime: 30_000 });
/** /c/<token> ou /meu, conforme a porta por onde ele entrou */
export const raizDoCliente = (base: string) => (base.startsWith("/api/public/c/") ? base.replace("/api/public", "") : "/meu");
