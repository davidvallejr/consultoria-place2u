/** Boleto da parcela: usa os dados do contrato; se faltarem, pede só o que o banco exige. Depois mostra a linha digitável e o PDF. */
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Check, Copy, FileText } from "lucide-react";
import { api } from "@/lib/api";
import { Campo } from "./DadosContrato";

interface Gerado { link: string; linha: string | null; vence: string }
const dBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const botao = "flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold text-[#111] transition hover:brightness-105 disabled:opacity-60";

export function FormBoleto({ token, codigo, nome, boleto, cor, onAtualiza }: { token: string; codigo: string; nome: string; boleto: { precisa_dados: boolean; gerado: Gerado | null }; cor: string; onAtualiza: () => void }) {
  const [p, setP] = useState({ nome, documento: "", email: "", endereco: { cep: "", logradouro: "", numero: "", bairro: "", cidade: "", uf: "" } });
  const [copiado, setCopiado] = useState(false);
  const gerar = useMutation({ mutationFn: () => api.post<Gerado>(`/api/public/placepay/p/${token}/boleto`, { codigo, pagador: boleto.precisa_dados ? p : null }), onSuccess: onAtualiza });
  const cep = useMutation({ mutationFn: (c: string) => api.get<{ encontrado: boolean; logradouro?: string; bairro?: string; cidade?: string; uf?: string }>(`/api/public/placepay/cep/${c}`),
    onSuccess: (r) => r.encontrado && setP((x) => ({ ...x, endereco: { ...x.endereco, logradouro: r.logradouro || x.endereco.logradouro, bairro: r.bairro || x.endereco.bairro, cidade: r.cidade || x.endereco.cidade, uf: r.uf || x.endereco.uf } })) });
  const end = (k: string, v: string) => setP((x) => ({ ...x, endereco: { ...x.endereco, [k]: v } }));
  const g = boleto.gerado ?? gerar.data ?? null;
  if (g) return (
    <div className="space-y-3" data-boleto>
      <p className="text-center text-sm text-white/75">Boleto pronto. Pague até <b className="text-white">{dBR(g.vence)}</b>.</p>
      {g.linha && <>
        <p className="break-all rounded-2xl bg-white/5 p-3 text-center text-sm tabular-nums text-white/90 ring-1 ring-white/10">{g.linha}</p>
        <button type="button" onClick={async () => { await navigator.clipboard.writeText(g.linha!); setCopiado(true); setTimeout(() => setCopiado(false), 2500); }} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-white/10 py-3 text-sm font-semibold ring-1 ring-white/15 hover:bg-white/15">{copiado ? <><Check className="h-4 w-4" />Copiado</> : <><Copy className="h-4 w-4" />Copiar código do boleto</>}</button>
      </>}
      <a href={g.link} target="_blank" rel="noopener noreferrer" className={botao} style={{ background: cor }}><FileText className="h-4 w-4" />Abrir o boleto</a>
      <p className="text-center text-xs text-white/55">O banco leva até 2 dias úteis para confirmar. Esta parcela é baixada sozinha.</p>
    </div>
  );
  return (
    <form onSubmit={(e) => { e.preventDefault(); gerar.mutate(); }} className="space-y-3" data-boleto-form>
      {boleto.precisa_dados && <>
        <p className="text-center text-sm text-white/70">O banco pede os dados de quem vai pagar.</p>
        <Campo label="Nome ou razão social"><input required autoComplete="name" value={p.nome} onChange={(e) => setP({ ...p, nome: e.target.value })} /></Campo>
        <Campo label="CPF ou CNPJ"><input required inputMode="numeric" autoComplete="off" value={p.documento} onChange={(e) => setP({ ...p, documento: e.target.value })} /></Campo>
        <Campo label="E-mail"><input required type="email" autoComplete="email" value={p.email} onChange={(e) => setP({ ...p, email: e.target.value })} /></Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo label="CEP"><input required inputMode="numeric" autoComplete="postal-code" value={p.endereco.cep} onChange={(e) => { end("cep", e.target.value); const c = e.target.value.replace(/\D/g, ""); if (c.length === 8) cep.mutate(c); }} /></Campo>
          <Campo label="Número"><input required value={p.endereco.numero} onChange={(e) => end("numero", e.target.value)} /></Campo>
        </div>
        <Campo label="Rua"><input required autoComplete="address-line1" value={p.endereco.logradouro} onChange={(e) => end("logradouro", e.target.value)} /></Campo>
        <Campo label="Bairro"><input required value={p.endereco.bairro} onChange={(e) => end("bairro", e.target.value)} /></Campo>
        <div className="grid grid-cols-[1fr_5rem] gap-3">
          <Campo label="Cidade"><input required autoComplete="address-level2" value={p.endereco.cidade} onChange={(e) => end("cidade", e.target.value)} /></Campo>
          <Campo label="UF"><input required maxLength={2} autoComplete="address-level1" value={p.endereco.uf} onChange={(e) => end("uf", e.target.value.toUpperCase())} /></Campo>
        </div>
      </>}
      {gerar.error && <p className="rounded-xl bg-red-500/15 p-3 text-sm text-red-200">{(gerar.error as Error).message}</p>}
      <button type="submit" disabled={gerar.isPending} className={botao} style={{ background: cor }}>{gerar.isPending ? "Gerando…" : "Gerar boleto"}</button>
    </form>
  );
}
