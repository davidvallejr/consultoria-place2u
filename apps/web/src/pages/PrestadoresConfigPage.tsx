/** /prestadores/config — tomador das notas, prazo, código de tributação, autocadastro e gateway de NFS-e (emissão automática). */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button, Card, Field, Input, LoadError, PageHeader, SectionTitle, Spinner, Switch, Textarea } from "@/components/ui";
import { CAMPOS_MODELO, PJ } from "@/lib/prestadores";

interface Config {
  tomador: { cnpj: string; razao_social: string; email: string | null; codigo_municipio: string; cep: string; logradouro: string; numero: string; complemento: string | null; bairro: string; cidade: string; uf: string };
  dia_limite: number; codigo_tributacao_padrao: string;
  autocadastro: { codigo: string | null; exige_aprovacao: boolean };
  gateway: { provedor: "focus"; ambiente: "homologacao" | "producao"; final: string } | null;
  aprovacao_automatica: boolean; exige_sugestao: boolean;
  dia_pagamento: number;
  provas: { exige_entrega: boolean; minimo_evidencias: number; lembrar_antes: number; conferir_em: number };
  esteira: { ligada: boolean; desde: string | null; vigencia_meses: number; link_cadastro_equipe: string | null; modelos: Record<"contrato" | "aditivo" | "distrato", string>; encerramento: string[]; cobrar_aceite: number[]; renovacao_automatica: boolean };
  rotinas: { k: string; dia: number; titulo: string; antecedencia: number }[];
  lembretes: { ligado: boolean; antes_do_prazo: number | null; atraso: number[]; sem_nota: number[]; das_mei: boolean; vigencia: number[] };
  acesso: string[];
  usuarios: { id: string; nome: string; email: string; papel: string }[];
}
const lista = (s: string) => [...new Set(s.split(/[^\d]+/).filter(Boolean).map(Number))];

export default function PrestadoresConfigPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["pj-config"], queryFn: () => api.get<Config>("/api/prestadores-pj/config") });
  const [t, setT] = useState<Config["tomador"] | null>(null);
  const [geral, setGeral] = useState({ dia_limite: 5, codigo_tributacao_padrao: "170101" });
  const [lem, setLem] = useState({ antes: "2", atraso: "1, 3, 5", sem_nota: "30, 45, 60", vigencia: "30, 7" });
  useEffect(() => { if (q.data) { setT(q.data.tomador); setGeral({ dia_limite: q.data.dia_limite, codigo_tributacao_padrao: q.data.codigo_tributacao_padrao }); const l = q.data.lembretes; setLem({ antes: l.antes_do_prazo ? String(l.antes_do_prazo) : "", atraso: l.atraso.join(", "), sem_nota: l.sem_nota.join(", "), vigencia: (l.vigencia ?? []).join(", ") }); } }, [q.data]);
  const [est, setEst] = useState<(Config["esteira"] & { lista: string; dia_pagamento: number }) | null>(null);
  useEffect(() => { if (q.data) setEst({ ...q.data.esteira, lista: q.data.esteira.encerramento.join("\n"), dia_pagamento: q.data.dia_pagamento }); }, [q.data]);
  const salvarEsteira = (parcial: Partial<Config["esteira"]> = {}) => { if (!est) return; const { lista: l, dia_pagamento, desde: _d, ...e } = est;
    salvar.mutate({ dia_pagamento, esteira: { ...e, link_cadastro_equipe: e.link_cadastro_equipe?.trim() || null, encerramento: l.split("\n").map((x) => x.trim()).filter(Boolean), ...parcial } }); };
  const salvarLembretes = (parcial: Partial<Config["lembretes"]> = {}) => salvar.mutate({ lembretes: { ...q.data!.lembretes, antes_do_prazo: lem.antes ? Number(lem.antes) : null, atraso: lista(lem.atraso), sem_nota: lista(lem.sem_nota), vigencia: lista(lem.vigencia), ...parcial } });
  const salvar = useMutation({
    mutationFn: (b: Record<string, unknown>) => api.put<Config>("/api/prestadores-pj/config", b),
    onSuccess: () => { toast.success("Configuração salva."); qc.invalidateQueries({ queryKey: ["pj-config"] }); qc.invalidateQueries({ queryKey: ["pj"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  if (q.error) return <div className="page py-6"><LoadError error={q.error} /></div>;
  if (!q.data || !t) return <div className="page py-6"><Spinner /></div>;
  const tf = (k: keyof Config["tomador"], rot: string, dica?: string) => <Field label={rot} hint={dica}><Input value={(t[k] ?? "") as string} onChange={(e) => setT({ ...t, [k]: e.target.value })} /></Field>;

  return (
    <div className="page max-w-3xl py-6">
      <PageHeader title="Configurações de Prestadores PJ" subtitle="Quem recebe as notas, até quando, e como a emissão automática funciona." />
      <Card className="mb-5 p-5">
        <SectionTitle title="Tomador (a empresa que contrata)" subtitle="Vai em toda nota. A conferência recusa nota emitida para outro CNPJ." />
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {tf("razao_social", "Razão social")}{tf("cnpj", "CNPJ")}{tf("email", "E-mail para as notas")}{tf("cep", "CEP")}
          {tf("logradouro", "Logradouro")}{tf("numero", "Número")}{tf("complemento", "Complemento")}{tf("bairro", "Bairro")}
          {tf("cidade", "Cidade")}{tf("uf", "UF")}{tf("codigo_municipio", "Código IBGE do município", "Praia Grande = 3541000")}
        </div>
        <div className="mt-4 flex justify-end"><Button loading={salvar.isPending} onClick={() => salvar.mutate({ tomador: { ...t, complemento: t.complemento || null, email: t.email || null } })}>Salvar tomador</Button></div>
      </Card>
      <Card className="mb-5 p-5">
        <SectionTitle title="Prazo e nota padrão" />
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Dia limite para a nota chegar" hint="Vale para as sugestões geradas do mês."><Input type="number" min={1} max={28} value={geral.dia_limite} onChange={(e) => setGeral({ ...geral, dia_limite: Number(e.target.value) })} /></Field>
          <Field label="Código de tributação nacional (cTribNac)" hint="6 dígitos. Cada prestador pode ter o seu na ficha."><Input value={geral.codigo_tributacao_padrao} onChange={(e) => setGeral({ ...geral, codigo_tributacao_padrao: e.target.value })} /></Field>
        </div>
        <div className="mt-4 flex justify-end"><Button loading={salvar.isPending} onClick={() => salvar.mutate(geral)}>Salvar</Button></div>
      </Card>
      <Card className="mb-5 p-5">
        <SectionTitle title="Regras da nota" />
        <div className="mt-3 space-y-3">
          <Switch checked={q.data.aprovacao_automatica} onChange={(v) => salvar.mutate({ aprovacao_automatica: v })} label="Aprovar sozinho quando a nota bate" description="CNPJ, tomador, valor e mês iguais à sugestão: entra aprovada e vai direto para pagamento." />
          <Switch checked={q.data.exige_sugestao} onChange={(v) => salvar.mutate({ exige_sugestao: v })} label="Aceitar nota só de uma sugestão em aberto" description="Desligado: a nota sem pedido entra, mas marcada como divergente." />
        </div>
      </Card>
      <Card className="mb-5 p-5">
        <SectionTitle title="Régua de lembretes" subtitle="Prestador pelo WhatsApp da empresa (ou e-mail); a gestão pelo Discord. Roda das 9h às 20h e cada lembrete sai uma vez só." />
        <div className="mt-3 space-y-3">
          <Switch checked={q.data.lembretes.ligado} onChange={(v) => salvarLembretes({ ligado: v })} label="Régua ligada" />
          <Switch checked={q.data.lembretes.das_mei} onChange={(v) => salvarLembretes({ das_mei: v })} label="Lembrar a DAS no dia 1 (só MEI)" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Dias antes do prazo" hint="Vazio = não lembra antes."><Input inputMode="numeric" value={lem.antes} onChange={(e) => setLem({ ...lem, antes: e.target.value })} /></Field>
            <Field label="Dias de atraso" hint="Lembra o prestador e avisa a gestão."><Input value={lem.atraso} onChange={(e) => setLem({ ...lem, atraso: e.target.value })} /></Field>
            <Field label="Dias sem nota" hint="Avisa a gestão."><Input value={lem.sem_nota} onChange={(e) => setLem({ ...lem, sem_nota: e.target.value })} /></Field>
            <Field label="Dias antes do fim do contrato" hint="Avisa a gestão. Vazio = não avisa."><Input value={lem.vigencia} onChange={(e) => setLem({ ...lem, vigencia: e.target.value })} /></Field>
          </div>
          <div className="flex justify-end"><Button loading={salvar.isPending} onClick={() => salvarLembretes()}>Salvar régua</Button></div>
        </div>
      </Card>
      <Card className="mb-5 p-5">
        <SectionTitle title="Entrega do mês" subtitle="O prestador registra no portal o que entregou, com os links. É a prova do serviço prestado e o que justifica o pagamento." />
        <div className="mt-3"><Switch checked={q.data.provas.exige_entrega} onChange={(v) => salvar.mutate({ provas: { ...q.data!.provas, exige_entrega: v } })} label="Nota só é aprovada e paga com a entrega conferida" description="Ligado: sem entrega conferida no mês, ninguém aprova nem paga a nota, nem a aprovação automática. O prestador é lembrado 3 dias antes do prazo." /></div>
      </Card>
      {est && <Card className="mb-5 p-5">
        <SectionTitle title="Esteira do contrato" subtitle="Aprovou o prestador, o contrato sai do modelo e vai para ele aceitar no portal; aceitou, recebe as boas-vindas; encerrou, sai o distrato e a lista de encerramento. Quem já estava na base antes de ligar não recebe nada sozinho." />
        <div className="mt-3 space-y-3">
          <Switch checked={q.data.esteira.ligada} onChange={(v) => salvarEsteira({ ligada: v })} label="Esteira ligada" description={q.data.esteira.ligada && q.data.esteira.desde ? `Ligada desde ${q.data.esteira.desde.split("-").reverse().join("/")}. Inclui os avisos do calendário (folha, ponto, vales) para a gestão.` : "Desligada: nada sai sozinho. Dá para gerar documento à mão na ficha. Cole o texto do jurídico nos modelos antes de ligar."} />
          <Switch checked={q.data.esteira.renovacao_automatica} onChange={(v) => salvarEsteira({ renovacao_automatica: v })} label="Renovar o contrato sozinho" description="Passada a data de fim sem pedido de encerramento, a vigência é estendida por mais um período, como diz a cláusula de renovação automática. Só com a esteira ligada." />
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Vigência do contrato (meses)"><Input type="number" min={1} max={60} value={est.vigencia_meses} onChange={(e) => setEst({ ...est, vigencia_meses: Number(e.target.value) })} /></Field>
            <Field label="Dia do pagamento das notas"><Input type="number" min={1} max={28} value={est.dia_pagamento} onChange={(e) => setEst({ ...est, dia_pagamento: Number(e.target.value) })} /></Field>
            <Field label="Link de cadastro no painel" hint="Vai nas boas-vindas. Vazio = não manda."><Input value={est.link_cadastro_equipe ?? ""} onChange={(e) => setEst({ ...est, link_cadastro_equipe: e.target.value })} /></Field>
          </div>
          {(["contrato", "aditivo", "distrato"] as const).map((k) => (
            <Field key={k} label={`Modelo de ${k}`}><Textarea rows={k === "contrato" ? 14 : 7} value={est.modelos[k]} onChange={(e) => setEst({ ...est, modelos: { ...est.modelos, [k]: e.target.value } })} /></Field>))}
          <p className="text-xs text-ink-soft">Campos que o modelo pode usar: {CAMPOS_MODELO.map((k) => `{{${k}}}`).join(" ")}</p>
          <Field label="Lista de encerramento" hint="Um item por linha. O prestador só é desligado com todos conferidos."><Textarea rows={5} value={est.lista} onChange={(e) => setEst({ ...est, lista: e.target.value })} /></Field>
          <div className="flex justify-end"><Button loading={salvar.isPending} onClick={() => salvarEsteira()}>Salvar esteira</Button></div>
        </div>
      </Card>}
      <Card className="mb-5 p-5">
        <SectionTitle title="Quem opera o módulo" subtitle="Diretor e heads sempre. Libere aqui quem mais cuida das notas e pagamentos (o financeiro). Só o diretor muda as configurações." />
        <div className="mt-3 space-y-2">
          {q.data.usuarios.length ? q.data.usuarios.map((u) => (
            <Switch key={u.id} checked={q.data!.acesso.includes(u.id)} onChange={(v) => salvar.mutate({ acesso: v ? [...q.data!.acesso, u.id] : q.data!.acesso.filter((x) => x !== u.id) })} label={u.nome} description={u.email} />
          )) : <p className="text-sm text-ink-muted">Nenhum outro usuário ativo.</p>}
        </div>
      </Card>
      <Card className="mb-5 p-5">
        <SectionTitle title="Autocadastro por link" subtitle="Um link único da empresa: quem entra por ele preenche o próprio cadastro." />
        <div className="mt-3 space-y-3">
          <Switch checked={!!q.data.autocadastro.codigo} onChange={(v) => salvar.mutate({ autocadastro: { ligado: v, exige_aprovacao: q.data!.autocadastro.exige_aprovacao } })} label="Link de autocadastro ligado" description={q.data.autocadastro.codigo ? `${location.origin}/pj/cadastro/${q.data.autocadastro.codigo}` : "Desligado."} />
          <Switch checked={q.data.autocadastro.exige_aprovacao} onChange={(v) => salvar.mutate({ autocadastro: { ligado: !!q.data!.autocadastro.codigo, exige_aprovacao: v } })} label="Cadastro pelo link precisa de aprovação" description="Ligado: entra em “Aguardando aprovação” até a gestão ativar." />
        </div>
      </Card>
      <Card className="p-5">
        <SectionTitle title="Emissão automática (gateway NFS-e Nacional)" subtitle="Com o gateway ligado, o prestador envia o certificado A1 dele uma vez no portal e o sistema emite a nota do mês em nome dele. Sem gateway, o prestador emite no Emissor Nacional e anexa o XML." />
        <p className="mt-3 text-sm text-ink-muted">{q.data.gateway ? `Ligado: Focus NFe · ${q.data.gateway.ambiente === "producao" ? "produção" : "homologação"} · token ••••${q.data.gateway.final}` : "Desligado."}</p>
        <p className="mt-2 text-sm">O token da Focus NFe fica num lugar só: <a href="/integracoes" className="font-semibold text-brand-700 underline">Configurações › Integrações › Nota fiscal (Focus NFe)</a>. Vale para os prestadores e para as notas das empresas no Financeiro.</p>
        <p className="mt-3 text-xs text-ink-soft">CNPJ do tomador: {PJ.formatarCNPJ(q.data.tomador.cnpj)}. O certificado do prestador vai direto para o gateway; o sistema guarda só a validade e o token próprio da empresa dele (cifrado).</p>
      </Card>
    </div>
  );
}
