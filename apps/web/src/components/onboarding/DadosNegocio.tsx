/** Os dados que o CS levantava no kickoff: o cliente informa uma vez, na entrada, e o consultor recebe o resumo pronto. Nunca senha. */
import { fechamento as F, onboarding as O } from "@place2u/domain";
import { Field, Input, Select } from "@/components/ui";

type Por<T> = (x: Partial<T>) => void;
const Reais = ({ label, hint, valor, onChange }: { label: string; hint?: string; valor: number | null | undefined; onChange: (n: number | undefined) => void }) => (
  <Field label={label} hint={hint}><Input className="h-12" inputMode="numeric" placeholder="R$" value={valor == null ? "" : valor.toLocaleString("pt-BR")} onChange={(e) => { const d = e.target.value.replace(/\D/g, "").slice(0, 9); onChange(d ? Number(d) : undefined); }} /></Field>
);
function Escolha<K extends string>({ label, hint, opcoes, valor, onChange, vazio = "Escolher" }: { label: string; hint?: string; opcoes: Record<K, string>; valor: K | "" | undefined; onChange: (k: K | "") => void; vazio?: string }) {
  return <Field label={label} hint={hint}><Select value={valor ?? ""} onChange={(e) => onChange(e.target.value as K | "")}><option value="">{vazio}</option>{(Object.entries(opcoes) as [K, string][]).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></Field>;
}

export function Numeros({ v, por }: { v: Partial<O.Numeros>; por: Por<O.Numeros> }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2" data-dados="numeros">
      <Reais label="Quanto você fatura por mês nos marketplaces?" hint="Se ainda não vende, coloque 0." valor={v.faturamento} onChange={(faturamento) => por({ faturamento })} />
      <Reais label="Aonde você quer chegar por mês?" valor={v.meta} onChange={(meta) => por({ meta })} />
      <Escolha label="Como você vai saber que deu certo?" opcoes={O.INDICADORES} valor={v.indicador} onChange={(k) => por({ indicador: k || undefined })} />
      <Field label="Qual é a sua margem de lucro? (%)" hint="Deixe em branco se não sabe. É comum, e a gente resolve junto."><Input className="h-12" inputMode="numeric" placeholder="%" value={v.margem ?? ""} onChange={(e) => { const d = e.target.value.replace(/\D/g, "").slice(0, 3); por({ margem: d ? Math.min(100, Number(d)) : null }); }} /></Field>
      <Escolha label="Como você define o preço?" opcoes={O.PRECOS} valor={v.preco} onChange={(k) => por({ preco: k || undefined })} />
      <Escolha label="Como é o seu estoque?" opcoes={O.ESTOQUES} valor={v.estoque} onChange={(k) => por({ estoque: k || undefined })} />
      <Reais label="Quanto investe em anúncios pagos por mês?" hint="Se não investe, coloque 0." valor={v.ads} onChange={(ads) => por({ ads })} />
      <Field label="Qual sistema de gestão (ERP) você usa?" hint="Deixe em branco se não usa."><Input className="h-12" maxLength={60} placeholder="Bling, Tiny, Olist..." value={v.erp ?? ""} onChange={(e) => por({ erp: e.target.value })} /></Field>
    </div>
  );
}

export function Fiscal({ v, por }: { v: Partial<O.Fiscal>; por: Por<O.Fiscal> }) {
  const cnpj = v.cnpj ?? "", ruim = cnpj.replace(/\D/g, "").length > 0 && !F.cnpjValido(cnpj);
  return (
    <div className="grid gap-4 sm:grid-cols-2" data-dados="fiscal">
      <Field label="CNPJ da empresa" hint="Deixe em branco se ainda não tem." error={ruim ? "Confira o número: este CNPJ não é válido." : null}><Input className="h-12" inputMode="numeric" maxLength={18} placeholder="00.000.000/0000-00" value={cnpj} onChange={(e) => por({ cnpj: e.target.value })} /></Field>
      <Field label="Inscrição estadual" hint="Deixe em branco se é isento ou não sabe."><Input className="h-12" maxLength={30} value={v.inscricao_estadual ?? ""} onChange={(e) => por({ inscricao_estadual: e.target.value })} /></Field>
      <Escolha label="Certificado digital A1" hint="É o arquivo que permite emitir nota fiscal." opcoes={O.CERTIFICADOS} valor={v.certificado_a1} onChange={(k) => por({ certificado_a1: k || undefined })} />
      <Escolha label="Regime tributário" opcoes={O.REGIMES} valor={v.regime} onChange={(regime) => por({ regime })} vazio="Não sei" />
      <Field label="Quem decide sobre o projeto?"><Input className="h-12" maxLength={120} placeholder="Nome" value={v.decisor ?? ""} onChange={(e) => por({ decisor: e.target.value })} /></Field>
      <Field label="Quem cuida do pagamento?"><Input className="h-12" maxLength={120} placeholder="Nome" value={v.quem_paga ?? ""} onChange={(e) => por({ quem_paga: e.target.value })} /></Field>
    </div>
  );
}
