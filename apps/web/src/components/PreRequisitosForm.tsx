/** Formulário de pré-requisitos da implantação (PR-01): o mesmo no portal do cliente e na ficha. Nunca pede senha. */
import { useState } from "react";
import { Button, Input, Select } from "@/components/ui";

export interface Pre { cnpj?: string; inscricao_estadual?: string; certificado_a1?: "tem" | "nao_tem" | "vencido"; regime?: "mei" | "simples" | "presumido" | "real"; subconta?: boolean; decisor?: string; quem_paga?: string }

export function PreRequisitosForm({ inicial, onSalvar, salvando }: { inicial: Pre; onSalvar: (p: Pre) => void; salvando?: boolean }) {
  const [p, setP] = useState<Pre>(inicial);
  const campo = (k: keyof Pre) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setP({ ...p, [k]: e.target.value || undefined });
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); onSalvar(p); }}>
      <label className="text-sm">CNPJ<Input className="mt-1" inputMode="numeric" value={p.cnpj ?? ""} onChange={campo("cnpj")} placeholder="00.000.000/0000-00" /></label>
      <label className="text-sm">Inscrição estadual<Input className="mt-1" value={p.inscricao_estadual ?? ""} onChange={campo("inscricao_estadual")} placeholder='Número ou "isento"' /></label>
      <label className="text-sm">Certificado digital A1
        <Select className="mt-1" value={p.certificado_a1 ?? ""} onChange={campo("certificado_a1")}><option value="">Escolha</option><option value="tem">Tenho, válido</option><option value="vencido">Tenho, mas venceu</option><option value="nao_tem">Não tenho</option></Select>
      </label>
      <label className="text-sm">Regime tributário
        <Select className="mt-1" value={p.regime ?? ""} onChange={campo("regime")}><option value="">Escolha</option><option value="mei">MEI</option><option value="simples">Simples Nacional</option><option value="presumido">Lucro presumido</option><option value="real">Lucro real</option></Select>
      </label>
      <label className="text-sm">Quem decide na empresa<Input className="mt-1" value={p.decisor ?? ""} onChange={campo("decisor")} placeholder="Nome" /></label>
      <label className="text-sm">Quem paga<Input className="mt-1" value={p.quem_paga ?? ""} onChange={campo("quem_paga")} placeholder="Nome ou setor" /></label>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={!!p.subconta} onChange={(e) => setP({ ...p, subconta: e.target.checked })} />Já criei a subconta (ou o acesso de colaborador) para a equipe nos marketplaces</label>
      <p className="text-xs text-ink-muted sm:col-span-2">Não escreva senhas aqui. O acesso é pela subconta ou pelo convite de colaborador.</p>
      <div className="sm:col-span-2"><Button type="submit" size="sm" loading={salvando}>Salvar</Button></div>
    </form>
  );
}
