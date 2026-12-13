/**
 * Fechamento no checkout: os dados mínimos do contrato (antes de pagar) e a etapa "Seu contrato" (depois de pagar).
 * Mesma validação do servidor (domínio fechamento.ts): avisa campo a campo antes de enviar; o servidor confere de novo.
 * O CEP completa o endereço. Nada aqui guarda dados pessoais no navegador.
 */
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Check, FileSignature, Loader2 } from "lucide-react";
import { fechamento as F } from "@place2u/domain";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";

export interface VisaoFechamento {
  etapa: F.EtapaContrato; link_assinatura: string | null; titular: string | null;
  estados_civis?: { id: string; rotulo: string }[];
}
type Erros = Partial<Record<F.CampoDados, string>>;

const VAZIO = { tem_cnpj: true, cnpj: "", razao_social: "", nome: "", cpf: "", nascimento: "", email: "", estado_civil: "", endereco: { cep: "", logradouro: "", numero: "", complemento: "", bairro: "", cidade: "", uf: "" } };

export function FormDadosContrato({ token, cor, email, onSalvo }: { token: string; cor: string; email?: string | null; onSalvo: () => void }) {
  const [d, setD] = useState({ ...VAZIO, email: email ?? "" });
  const [erros, setErros] = useState<Erros>({});
  const [cepMsg, setCepMsg] = useState<string | null>(null);
  const set = (k: string, v: unknown) => { setD((x) => ({ ...x, [k]: v })); setErros((e) => ({ ...e, [k]: undefined })); };
  const setEnd = (k: string, v: string) => { setD((x) => ({ ...x, endereco: { ...x.endereco, [k]: v } })); setErros((e) => ({ ...e, [k]: undefined })); };

  const cep = useMutation({
    mutationFn: (c: string) => api.get<{ encontrado: boolean; logradouro?: string; bairro?: string; cidade?: string; uf?: string }>(`/api/public/placepay/cep/${c}`),
    onSuccess: (r) => {
      if (!r.encontrado) { setCepMsg("CEP não encontrado. Preencha o endereço."); return; }
      setCepMsg(null);
      setD((x) => ({ ...x, endereco: { ...x.endereco, logradouro: r.logradouro || x.endereco.logradouro, bairro: r.bairro || x.endereco.bairro, cidade: r.cidade || x.endereco.cidade, uf: r.uf || x.endereco.uf } }));
    },
    onError: () => setCepMsg("Não consegui buscar o CEP. Preencha o endereço."),
  });
  const salvar = useMutation({
    mutationFn: () => api.post<{ ok: boolean; erros?: Erros }>(`/api/public/placepay/p/${token}/dados`, d),
    onSuccess: (r) => { if (r.ok) onSalvo(); else setErros(r.erros ?? {}); },
  });
  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    const r = F.validarDadosContrato(d, new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()));
    if (!r.ok) { setErros(r.erros); return; }
    salvar.mutate();
  };

  return (
    <form onSubmit={enviar} noValidate className="space-y-4">
      <div>
        <p className="text-center text-xs uppercase tracking-[.16em] text-white/50">Antes de pagar</p>
        <h3 className="mt-1 text-center text-lg font-bold">Dados para o contrato</h3>
        <p className="mt-1 text-center text-sm text-white/60">Seu contrato sai pronto para assinar logo depois do pagamento.</p>
      </div>
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-white/5 p-1 ring-1 ring-white/10">
        {[true, false].map((v) => (
          <button key={String(v)} type="button" onClick={() => set("tem_cnpj", v)} className={cn("rounded-xl py-2 text-sm font-semibold transition", d.tem_cnpj === v ? "text-[#111]" : "text-white/70")} style={d.tem_cnpj === v ? { background: cor } : undefined}>
            {v ? "Empresa (CNPJ)" : "Pessoa física"}
          </button>
        ))}
      </div>
      {d.tem_cnpj && <>
        <Campo label="CNPJ" erro={erros.cnpj}><input inputMode="numeric" autoComplete="off" value={d.cnpj} onChange={(e) => set("cnpj", e.target.value)} placeholder="00.000.000/0000-00" /></Campo>
        <Campo label="Razão social" erro={erros.razao_social}><input autoComplete="organization" value={d.razao_social} onChange={(e) => set("razao_social", e.target.value)} /></Campo>
      </>}
      <Campo label={d.tem_cnpj ? "Nome completo do responsável" : "Nome completo"} erro={erros.nome}><input autoComplete="name" value={d.nome} onChange={(e) => set("nome", e.target.value)} /></Campo>
      <div className="grid grid-cols-2 gap-3">
        <Campo label="CPF" erro={erros.cpf}><input inputMode="numeric" autoComplete="off" value={d.cpf} onChange={(e) => set("cpf", e.target.value)} placeholder="000.000.000-00" /></Campo>
        <Campo label="Nascimento" erro={erros.nascimento}><input type="date" autoComplete="bday" value={d.nascimento} onChange={(e) => set("nascimento", e.target.value)} /></Campo>
      </div>
      <Campo label="E-mail" erro={erros.email}><input type="email" autoComplete="email" value={d.email} onChange={(e) => set("email", e.target.value)} /></Campo>
      <Campo label="Estado civil" erro={erros.estado_civil}>
        <select value={d.estado_civil} onChange={(e) => set("estado_civil", e.target.value)}>
          <option value="">Escolha…</option>{F.ESTADOS_CIVIS.map((x) => <option key={x.id} value={x.id}>{x.rotulo}</option>)}
        </select>
      </Campo>
      <p className="pt-1 text-xs font-semibold uppercase tracking-[.14em] text-white/50">Endereço residencial</p>
      <div className="grid grid-cols-[1fr_auto] items-end gap-2">
        <Campo label="CEP" erro={erros.cep ?? cepMsg ?? undefined}>
          <input inputMode="numeric" autoComplete="postal-code" value={d.endereco.cep} placeholder="00000-000"
            onChange={(e) => { setEnd("cep", e.target.value); const c = e.target.value.replace(/\D/g, ""); if (c.length === 8) cep.mutate(c); }} />
        </Campo>
        {cep.isPending && <Loader2 className="mb-3.5 h-4 w-4 animate-spin text-white/60" />}
      </div>
      <Campo label="Rua" erro={erros.logradouro}><input autoComplete="address-line1" value={d.endereco.logradouro} onChange={(e) => setEnd("logradouro", e.target.value)} /></Campo>
      <div className="grid grid-cols-[1fr_1.4fr] gap-3">
        <Campo label="Número" erro={erros.numero}><input value={d.endereco.numero} onChange={(e) => setEnd("numero", e.target.value)} /></Campo>
        <Campo label="Complemento"><input autoComplete="address-line2" value={d.endereco.complemento} onChange={(e) => setEnd("complemento", e.target.value)} /></Campo>
      </div>
      <Campo label="Bairro" erro={erros.bairro}><input value={d.endereco.bairro} onChange={(e) => setEnd("bairro", e.target.value)} /></Campo>
      <div className="grid grid-cols-[1fr_5rem] gap-3">
        <Campo label="Cidade" erro={erros.cidade}><input autoComplete="address-level2" value={d.endereco.cidade} onChange={(e) => setEnd("cidade", e.target.value)} /></Campo>
        <Campo label="UF" erro={erros.uf}><input maxLength={2} autoComplete="address-level1" value={d.endereco.uf} onChange={(e) => setEnd("uf", e.target.value.toUpperCase())} /></Campo>
      </div>
      {salvar.error && <p className="rounded-xl bg-red-500/15 p-3 text-sm text-red-200">{(salvar.error as Error).message}</p>}
      {Object.values(erros).some(Boolean) && <p className="text-center text-sm text-red-200">Confira os campos marcados.</p>}
      <button type="submit" disabled={salvar.isPending} className="w-full rounded-2xl py-3.5 text-sm font-bold text-[#111] transition hover:brightness-105 disabled:opacity-60" style={{ background: cor }}>
        {salvar.isPending ? "Salvando…" : "Continuar para o pagamento"}
      </button>
      <p className="text-center text-[11px] text-white/40">Usamos estes dados só no seu contrato e no cadastro financeiro.</p>
    </form>
  );
}

export function Campo({ label, erro, children }: { label: string; erro?: string | null; children: React.ReactElement }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-white/70">{label}</span>
      <span className={cn("block rounded-xl bg-white/[.06] ring-1 transition focus-within:ring-white/50 [&>*]:w-full [&>*]:bg-transparent [&>*]:px-3.5 [&>*]:py-3 [&>*]:text-base [&>*]:text-white [&>*]:outline-none [&>select]:appearance-none [&_option]:text-[#111]", erro ? "ring-red-400/70" : "ring-white/15")}>{children}</span>
      {erro && <span className="mt-1 block text-xs text-red-200">{erro}</span>}
    </label>
  );
}

/** Depois do pagamento: o contrato sendo preparado, o botão de assinar (Autentique) e a confirmação. */
export function BlocoContrato({ f, cor }: { f: VisaoFechamento; cor: string }) {
  if (f.etapa === "sem_contrato" || f.etapa === "aguardando_dados" || f.etapa === "aguardando_pagamento") return null;
  return (
    <div className="rounded-2xl bg-white/[.05] p-4 ring-1 ring-white/10">
      <p className="flex items-center gap-2 text-sm font-semibold"><FileSignature className="h-4 w-4" style={{ color: cor }} />Seu contrato{f.titular ? <span className="font-normal text-white/50">· {f.titular}</span> : null}</p>
      {f.etapa === "preparando" && <p className="mt-2 flex items-center gap-2 text-sm text-white/75"><span className="h-2 w-2 animate-pulse rounded-full" style={{ background: cor }} />Preparando seu contrato com a forma de pagamento escolhida. O link para assinar aparece aqui e chega no seu WhatsApp.</p>}
      {f.etapa === "aguardando_assinatura" && f.link_assinatura && <>
        <p className="mt-2 text-sm text-white/75">Pronto! Assine agora — leva menos de 1 minuto.</p>
        <a href={f.link_assinatura} target="_blank" rel="noopener noreferrer" className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold text-[#111] transition hover:brightness-105" style={{ background: cor }}>
          <FileSignature className="h-4 w-4" />Assinar contrato
        </a>
        <p className="mt-2 text-center text-[11px] text-white/45">Abre a página segura da Autentique. Esta tela atualiza sozinha quando você assinar.</p>
      </>}
      {f.etapa === "assinado" && <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-emerald-200"><Check className="h-4 w-4" />Contrato assinado. Você recebe a cópia por e-mail.</p>}
      {f.etapa === "erro" && <p className="mt-2 text-sm text-white/75">Seu pagamento está confirmado. O contrato vai chegar no seu WhatsApp em instantes — nosso time já foi avisado.</p>}
    </div>
  );
}
