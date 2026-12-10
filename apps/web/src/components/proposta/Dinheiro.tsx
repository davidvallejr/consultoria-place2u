import { useEffect, useState } from "react";
import { proposta as P } from "@place2u/domain";
import { Input } from "@/components/ui";

const paraTexto = (c: number) => (c ? (c / 100).toLocaleString("pt-BR", { minimumFractionDigits: c % 100 ? 2 : 0 }) : "");

/** campo de dinheiro: digita em reais (7.600 · 866,67), guarda em centavos */
export function Dinheiro({ valor, onChange, className }: { valor: number; onChange: (c: number) => void; className?: string }) {
  const [txt, setTxt] = useState(paraTexto(valor));
  useEffect(() => { if (P.reais(txt) !== valor) setTxt(paraTexto(valor)); }, [valor]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Input className={className} inputMode="decimal" placeholder="0" value={txt} onChange={(e) => { setTxt(e.target.value); onChange(P.reais(e.target.value)); }} />;
}
