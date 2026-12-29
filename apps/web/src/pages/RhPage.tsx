/**
 * /prestadores/rh — RH e rotinas: quem é CLT ou estagiário, ausências de todos, lotes de transporte e alimentação
 * e processos com lista (admissão, desligamento, vaga com candidatos). A rodada diária gera os lotes e avisa a gestão.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { rh as RH } from "@place2u/domain";
import { api } from "@/lib/api";
import { Badge, Button, Dialog, Empty, Field, Input, LoadError, PageHeader, Select, Spinner, Tabs, Textarea } from "@/components/ui";
import { TOM, centavosDe, reais } from "@/lib/prestadores";

interface Pessoa { id: string; nome: string; vinculo: "clt" | "estagio"; cargo: string | null; cpf: string | null; email: string | null; telefone: string | null; pix_chave: string | null; inicio_em: string | null; fim_em: string | null; instituicao: string | null;
  salario_centavos: number | null; vt_diaria_centavos: number | null; dias_presenciais_semana: number | null; va_diaria_centavos: number | null; vr_centavos: number | null; seguro: boolean; pasta_url: string | null; observacoes: string | null; ativo: boolean;
  ferias: { saldo: number; periodos: RH.PeriodoFerias[] } | null; recesso: { direito: number; saldo: number } | null }
interface Ausencia { id: string; pessoa: string; nome: string; vinculo: RH.Vinculo; tipo: RH.TipoAusencia; inicio: string; fim: string; dias: number; status: "pedido" | "aprovado" | "recusado"; observacao: string | null }
interface LoteResumo { id: string; tipo: "vt" | "va"; competencia: string; total_centavos: number; status: "rascunho" | "aprovado" | "pago"; pessoas: number; aprovado_por: string | null; pago_em: string | null }
interface Lote extends LoteResumo { itens: RH.ItemLote[] }
interface Candidato { id: string; nome: string; email: string | null; telefone: string | null; etapa: RH.EtapaCandidato; observacao: string | null }
interface Processo { id: string; tipo: RH.TipoProcesso; titulo: string; rh_pessoa_id: string | null; base: string; itens: RH.ItemProcesso[]; dados: { cargo?: string; requisitos?: string | null; mes_trabalhado?: string }; status: "aberto" | "concluido" | "cancelado"; atrasados: number; proximo: RH.ItemProcesso | null; candidatos: Candidato[] }
interface Envio { id: string; rh_pessoa_id: string; titulo: string; status: "enviado" | "assinado" | "recusado" | "cancelado"; sandbox: boolean; signatarios: { nome: string | null; email: string | null; assinou_em: string | null; recusou_em: string | null }[]; pdf_assinado: string | null; criado_em: string }
interface Painel { hoje: string; esteira_ligada: boolean; autentique: boolean; assinaturas: Envio[]; pessoas: Pessoa[]; prestadores: { id: string; nome: string; cargo: string | null }[]; ausencias: Ausencia[]; lotes: LoteResumo[]; processos: Processo[] }

const B = "/api/prestadores-pj/rh";
const br = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const mes = (comp: string) => `${comp.slice(5, 7)}/${comp.slice(0, 4)}`;
const LOTE = { vt: "Auxílio-transporte", va: "Vale-alimentação e refeição" };
const ST_LOTE = { rascunho: ["para conferir", TOM.alerta], aprovado: ["aprovado, a pagar", TOM.neutro], pago: ["pago", TOM.ok] } as const;
const ST_AUS = { pedido: ["aguardando", TOM.alerta], aprovado: ["aprovado", TOM.ok], recusado: ["recusado", TOM.neutro] } as const;
type Aba = "processos" | "lotes" | "ausencias" | "pessoas";

export default function RhPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["rh"], queryFn: () => api.get<Painel>(B) });
  const [aba, setAba] = useState<Aba>("processos");
  const [dlg, setDlg] = useState<{ pessoa?: Pessoa | "nova"; ausencia?: boolean; vaga?: boolean; lote?: string } >({});
  const ok = (msg: string) => () => { toast.success(msg); qc.invalidateQueries({ queryKey: ["rh"] }); };
  const erro = (e: unknown) => toast.error((e as Error).message);
  const rodar = useMutation({ mutationFn: () => api.post<{ lotes: number; avisos: number }>(`${B}/rodar`), onSuccess: (r) => { toast.success(`Rodada feita: ${r.lotes} lote(s) gerado(s), ${r.avisos} aviso(s) do dia.`); qc.invalidateQueries({ queryKey: ["rh"] }); }, onError: erro });
  const item = useMutation({ mutationFn: (b: { id: string; k: string; feito: boolean }) => api.put(`${B}/processos/${b.id}/item`, { k: b.k, feito: b.feito }), onSuccess: () => qc.invalidateQueries({ queryKey: ["rh"] }), onError: erro });
  const decidir = useMutation({ mutationFn: (b: { id: string; aprovar: boolean }) => api.post(`${B}/ausencias/${b.id}/decidir`, { aprovar: b.aprovar }), onSuccess: ok("Ausência decidida."), onError: erro });
  const gerar = useMutation({ mutationFn: (b: { tipo: "vt" | "va"; competencia: string }) => api.post<Lote>(`${B}/lotes`, b), onSuccess: (l) => { qc.invalidateQueries({ queryKey: ["rh"] }); setDlg({ lote: l.id }); }, onError: erro });
  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data) return <div className="page py-6"><Spinner /></div>;
  const d = q.data, abertos = d.processos.filter((p) => p.status === "aberto"), prox = RH.proximaCompetencia(d.hoje);

  return (
    <div className="page py-6">
      <PageHeader title="RH e rotinas" subtitle="Admissão, desligamento, vagas, férias, recessos e os vales do mês. O sistema abre as listas, calcula os lotes e avisa dos prazos."
        actions={<>
          <Button variant="ghost" loading={rodar.isPending} onClick={() => rodar.mutate()}>Rodar agora</Button>
          <Button variant="ghost" onClick={() => setDlg({ vaga: true })}><Plus className="h-4 w-4" />Vaga</Button>
          <Button variant="ghost" onClick={() => setDlg({ ausencia: true })}><Plus className="h-4 w-4" />Ausência</Button>
          <Button onClick={() => setDlg({ pessoa: "nova" })}><Plus className="h-4 w-4" />Pessoa</Button>
        </>} />
      {!d.esteira_ligada && <div className="mb-4 rounded-2xl bg-amber-950/40 px-4 py-3 text-sm text-amber-300">A esteira está desligada: os lotes e os avisos não saem sozinhos. Ligue em Configurações › Prestadores PJ, ou use "Rodar agora".</div>}
      <Tabs className="mb-4" value={aba} onChange={setAba} items={[
        { value: "processos", label: "Processos", count: abertos.length || undefined },
        { value: "lotes", label: "Vales do mês", count: d.lotes.filter((l) => l.status !== "pago").length || undefined },
        { value: "ausencias", label: "Férias e ausências", count: d.ausencias.filter((a) => a.status === "pedido").length || undefined },
        { value: "pessoas", label: "CLT e estágio", count: d.pessoas.filter((p) => p.ativo).length },
      ]} />

      {aba === "processos" && (d.processos.length ? <div className="space-y-3">{d.processos.map((p) => (
        <details key={p.id} className="rounded-2xl bg-surface p-4" open={p.status === "aberto" && p.atrasados > 0}>
          <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm">
            <b className="flex-1">{p.titulo}</b>
            <span className="text-ink-muted">{p.itens.filter((i) => i.feito_em).length}/{p.itens.length}</span>
            {p.status === "concluido" ? <Badge tone={TOM.ok}>concluído</Badge> : p.atrasados ? <Badge tone={TOM.erro}>{p.atrasados} atrasado(s)</Badge> : <Badge tone={TOM.neutro}>em dia</Badge>}
          </summary>
          {p.dados.requisitos && <p className="mt-2 text-sm text-ink-muted">Requisitos: {p.dados.requisitos}</p>}
          <ul className="mt-3 space-y-1.5">{p.itens.map((i) => (
            <li key={i.k}><label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={!!i.feito_em} disabled={p.status === "cancelado"} onChange={(e) => item.mutate({ id: p.id, k: i.k, feito: e.target.checked })} />
              <span className={i.feito_em ? "text-ink-muted line-through" : ""}>{i.rotulo}</span>
              <span className={`ml-auto shrink-0 text-xs ${!i.feito_em && i.prazo < d.hoje ? "text-coral-700" : "text-ink-soft"}`}>{i.feito_em ? `feito por ${i.por}` : `até ${br(i.prazo)}`}</span></label></li>))}</ul>
          {p.tipo === "vaga" && <Candidatos vaga={p} />}
          {p.tipo === "folha" && p.dados.mes_trabalhado && <div className="mt-3 border-t border-line pt-3"><Button size="sm" variant="ghost" onClick={() => api.get<{ texto: string }>(`${B}/folha/pacote?competencia=${p.dados.mes_trabalhado!.slice(0, 7)}`).then((r) => navigator.clipboard.writeText(r.texto)).then(() => toast.success("Pacote do mês copiado: cole no e-mail para a contabilidade e anexe o espelho de ponto."), (e) => toast.error((e as Error).message))}>Copiar o pacote para a contabilidade</Button></div>}
        </details>))}</div> : <Empty title="Nenhum processo aberto.">Cadastrar uma pessoa abre a admissão; desligar abre a lista de saída; a vaga você abre no botão acima.</Empty>)}

      {aba === "lotes" && <>
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="flex-1 text-ink-muted">O lote do mês seguinte sai sozinho 5 dias antes do vencimento. Confira os dias, lance o crédito de quem não foi ao escritório no mês anterior, aprove e baixe a planilha.</span>
          {(["vt", "va"] as const).map((t) => <Button key={t} size="sm" variant="ghost" loading={gerar.isPending} onClick={() => gerar.mutate({ tipo: t, competencia: prox })}>Calcular {LOTE[t].toLowerCase()} de {mes(prox)}</Button>)}
        </div>
        {d.lotes.length ? <ul className="divide-y divide-line rounded-2xl bg-surface px-4">{d.lotes.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-2 py-3 text-sm">
            <button className="min-w-0 flex-1 text-left" onClick={() => setDlg({ lote: l.id })}><b>{LOTE[l.tipo]} · {mes(l.competencia)}</b><br /><span className="text-ink-muted">{l.pessoas} pessoa(s) · {reais(l.total_centavos)}{l.aprovado_por ? ` · aprovado por ${l.aprovado_por}` : ""}{l.pago_em ? ` · pago em ${br(l.pago_em)}` : ""}</span></button>
            <Badge tone={ST_LOTE[l.status][1]}>{ST_LOTE[l.status][0]}</Badge>
          </li>))}</ul> : <Empty title="Nenhum lote ainda.">Preencha o valor diário de cada pessoa e calcule o primeiro.</Empty>}
      </>}

      {aba === "ausencias" && (d.ausencias.length ? <ul className="divide-y divide-line rounded-2xl bg-surface px-4">{d.ausencias.map((a) => (
        <li key={a.id} className="flex flex-wrap items-center gap-2 py-3 text-sm">
          <span className="min-w-0 flex-1"><b>{a.nome}</b> · {RH.TIPOS_AUSENCIA[a.tipo]} · {br(a.inicio)} a {br(a.fim)} ({a.dias} dia{a.dias > 1 ? "s" : ""}){a.observacao ? <><br /><span className="text-ink-muted">{a.observacao}</span></> : null}</span>
          <Badge tone={TOM.neutro}>{RH.VINCULOS[a.vinculo]}</Badge><Badge tone={ST_AUS[a.status][1]}>{ST_AUS[a.status][0]}</Badge>
          {a.status === "pedido" && <><Button size="sm" variant="ghost" onClick={() => decidir.mutate({ id: a.id, aprovar: false })}>Recusar</Button><Button size="sm" onClick={() => decidir.mutate({ id: a.id, aprovar: true })}>Aprovar</Button></>}
        </li>))}</ul> : <Empty title="Nenhuma ausência lançada." />)}

      {aba === "pessoas" && (d.pessoas.length ? <ul className="divide-y divide-line rounded-2xl bg-surface px-4">{d.pessoas.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-2 py-3 text-sm">
          <button className="min-w-0 flex-1 text-left" onClick={() => setDlg({ pessoa: p })}><b>{p.nome}</b>{p.cargo ? ` · ${p.cargo}` : ""}<br />
            <span className="text-ink-muted">desde {br(p.inicio_em)}{p.vinculo === "estagio" ? ` · termo até ${br(p.fim_em)}` : ""}{p.ferias ? ` · férias a conceder: ${p.ferias.saldo} dia(s)${p.ferias.periodos.find((x) => x.saldo > 0) ? ` até ${br(p.ferias.periodos.find((x) => x.saldo > 0)!.concessivo_fim)}` : ""}` : ""}{p.recesso ? ` · recesso a conceder: ${p.recesso.saldo} dia(s)` : ""}</span></button>
          <Badge tone={TOM.neutro}>{RH.VINCULOS[p.vinculo]}</Badge>{!p.ativo && <Badge tone={TOM.neutro}>inativo</Badge>}
        </li>))}</ul> : <Empty title="Ninguém cadastrado.">Cadastre aqui quem é CLT ou estagiário. Os prestadores PJ ficam em Prestadores PJ.</Empty>)}

      {dlg.pessoa && <PessoaDialog p={dlg.pessoa === "nova" ? null : dlg.pessoa} autentique={d.autentique} envios={dlg.pessoa === "nova" ? [] : d.assinaturas.filter((a) => a.rh_pessoa_id === (dlg.pessoa as Pessoa).id)} onClose={() => setDlg({})} />}
      {dlg.ausencia && <AusenciaDialog d={d} onClose={() => setDlg({})} />}
      {dlg.vaga && <VagaDialog onClose={() => setDlg({})} />}
      {dlg.lote && <LoteDialog id={dlg.lote} onClose={() => setDlg({})} />}
    </div>
  );
}

/* ───────── candidatos da vaga ───────── */

function Candidatos({ vaga }: { vaga: Processo }) {
  const qc = useQueryClient();
  const [novo, setNovo] = useState({ nome: "", telefone: "" });
  const erro = (e: unknown) => toast.error((e as Error).message);
  const criar = useMutation({ mutationFn: () => api.post(`${B}/processos/${vaga.id}/candidatos`, { nome: novo.nome, telefone: novo.telefone || null }), onSuccess: () => { setNovo({ nome: "", telefone: "" }); qc.invalidateQueries({ queryKey: ["rh"] }); }, onError: erro });
  const mover = useMutation({
    mutationFn: (b: { id: string; etapa: string }) => api.patch<{ mensagem: string }>(`${B}/candidatos/${b.id}`, { etapa: b.etapa }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ["rh"] }); if (r.mensagem) navigator.clipboard.writeText(r.mensagem).then(() => toast.success("Etapa mudada. A mensagem para o candidato foi copiada: é só colar."), () => toast.success("Etapa mudada.")); },
    onError: erro,
  });
  return (
    <div className="mt-4 border-t border-line pt-3">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-soft">Candidatos · {vaga.candidatos.length}</p>
      <ul className="space-y-1.5">{vaga.candidatos.map((c) => (
        <li key={c.id} className="flex flex-wrap items-center gap-2 text-sm"><span className="min-w-0 flex-1">{c.nome}{c.telefone ? <span className="text-ink-muted"> · {c.telefone}</span> : null}</span>
          <Select className="w-44" value={c.etapa} onChange={(e) => mover.mutate({ id: c.id, etapa: e.target.value })}>{Object.entries(RH.ETAPAS_CANDIDATO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></li>))}</ul>
      <div className="mt-2 flex flex-wrap gap-2"><Input className="min-w-40 flex-1" placeholder="Nome do candidato" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} /><Input className="w-40" placeholder="WhatsApp" value={novo.telefone} onChange={(e) => setNovo({ ...novo, telefone: e.target.value })} />
        <Button size="sm" variant="ghost" loading={criar.isPending} disabled={novo.nome.trim().length < 2} onClick={() => criar.mutate()}>Incluir</Button></div>
    </div>
  );
}

/* ───────── diálogos ───────── */

/** manda para a Autentique o PDF que veio pronto (contrato de trabalho, termo de estágio, aviso de férias) e mostra quem já assinou */
function Assinaturas({ p, ligada, envios }: { p: Pessoa; ligada: boolean; envios: Envio[] }) {
  const qc = useQueryClient();
  const [f, setF] = useState<{ titulo: string; outros: string; arquivo: File | null }>({ titulo: p.vinculo === "estagio" ? "Termo de estágio" : "Contrato de trabalho", outros: "", arquivo: null });
  const m = useMutation({
    mutationFn: () => { const fd = new FormData(); fd.set("titulo", f.titulo); fd.set("outros", f.outros); fd.set("arquivo", f.arquivo!); return api.post(`${B}/pessoas/${p.id}/assinaturas`, fd); },
    onSuccess: () => { toast.success("Documento enviado para assinatura na Autentique."); setF({ ...f, arquivo: null }); qc.invalidateQueries({ queryKey: ["rh"] }); }, onError: (e) => toast.error((e as Error).message),
  });
  const atualizar = useMutation({ mutationFn: (id: string) => api.post(`/api/prestadores-pj/assinaturas/${id}/atualizar`, {}), onSuccess: () => qc.invalidateQueries({ queryKey: ["rh"] }), onError: (e) => toast.error((e as Error).message) });
  return (
    <div className="mt-5 rounded-2xl bg-canvas p-4">
      <p className="mb-2 text-sm font-semibold">Assinatura pela Autentique</p>
      {envios.length > 0 && <ul className="mb-3 divide-y divide-line">{envios.map((e) => (
        <li key={e.id} className="py-2 text-sm"><div className="flex flex-wrap items-center gap-2"><b className="flex-1">{e.titulo}</b>
          <Badge tone={e.status === "assinado" ? TOM.ok : e.status === "recusado" ? TOM.erro : TOM.alerta}>{e.status === "enviado" ? "aguardando assinatura" : e.status}{e.sandbox ? " (teste)" : ""}</Badge>
          {e.status === "enviado" && <Button size="sm" variant="ghost" loading={atualizar.isPending} onClick={() => atualizar.mutate(e.id)}>Atualizar</Button>}</div>
          <p className="text-xs text-ink-muted">{e.signatarios.map((s) => `${s.nome ?? s.email} ${s.assinou_em ? "assinou" : s.recusou_em ? "recusou" : "ainda não assinou"}`).join(" · ")}{e.pdf_assinado ? <> · <a className="text-brand-700 underline" href={e.pdf_assinado} target="_blank" rel="noreferrer noopener">PDF assinado</a></> : null}</p></li>))}</ul>}
      {!ligada ? <p className="text-sm text-ink-muted">A Autentique não está ligada. Preencha a chave e quem assina pela empresa em Configurações › Integrações.</p>
        : !p.email ? <p className="text-sm text-ink-muted">Preencha e salve o e-mail da pessoa para enviar um documento: é por ele que ela assina.</p> : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Documento"><Input value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></Field>
          <Field label="PDF"><Input type="file" accept="application/pdf" onChange={(e) => setF({ ...f, arquivo: e.target.files?.[0] ?? null })} /></Field>
          <Field className="sm:col-span-2" label="Outros signatários (e-mails)" hint="Além da pessoa e de quem assina pela empresa. Ex.: o coordenador do curso, no termo de estágio. Separe por vírgula."><Input value={f.outros} onChange={(e) => setF({ ...f, outros: e.target.value })} /></Field>
          <div className="flex justify-end sm:col-span-2"><Button variant="ghost" loading={m.isPending} disabled={!f.arquivo || f.titulo.trim().length < 3} onClick={() => m.mutate()}>Enviar para assinatura</Button></div>
        </div>)}
    </div>
  );
}

function PessoaDialog({ p, autentique, envios, onClose }: { p: Pessoa | null; autentique: boolean; envios: Envio[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<Record<string, unknown>>(p ? {} : { vinculo: "clt", dias_presenciais_semana: 5, ja_admitido: false });
  const [saida, setSaida] = useState("");
  const v = (k: string) => (k in f ? f[k] : (p as unknown as Record<string, unknown> | null)?.[k]) as string | number | boolean | null | undefined;
  const feito = (msg: string) => () => { toast.success(msg); qc.invalidateQueries({ queryKey: ["rh"] }); onClose(); };
  const erro = (e: unknown) => toast.error((e as Error).message);
  const corpo = () => Object.fromEntries(Object.entries(f).map(([k, x]) => [k, x === "" ? null : x]));
  const salvar = useMutation({ mutationFn: () => (p ? api.patch(`${B}/pessoas/${p.id}`, corpo()) : api.post(`${B}/pessoas`, corpo())), onSuccess: feito(p ? "Cadastro salvo." : "Pessoa cadastrada."), onError: erro });
  const desligar = useMutation({ mutationFn: () => api.post(`${B}/pessoas/${p!.id}/desligar`, { ultimo_dia: saida }), onSuccess: feito("Lista de desligamento aberta em Processos."), onError: erro });
  const txt = (k: string, rot: string, tipo = "text", dica?: string) => <Field label={rot} hint={dica}><Input type={tipo} value={(v(k) ?? "") as string} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>;
  const din = (k: string, rot: string, dica?: string) => <Field label={rot} hint={dica}><Input inputMode="decimal" defaultValue={v(k) != null ? (Number(v(k)) / 100).toFixed(2).replace(".", ",") : ""} onChange={(e) => setF({ ...f, [k]: e.target.value ? centavosDe(e.target.value) : null })} /></Field>;
  const num = (k: string, rot: string, max: number, dica?: string) => <Field label={rot} hint={dica}><Input type="number" min={0} max={max} value={(v(k) ?? "") as number} onChange={(e) => setF({ ...f, [k]: e.target.value === "" ? null : Number(e.target.value) })} /></Field>;
  const estagio = v("vinculo") === "estagio";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} side size="lg" title={p?.nome ?? "Nova pessoa"} description="CLT ou estagiário. Prestador PJ fica em Prestadores PJ."
      footer={<Button loading={salvar.isPending} disabled={!Object.keys(f).length || String(v("nome") ?? "").trim().length < 2} onClick={() => salvar.mutate()}>Salvar</Button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        {txt("nome", "Nome completo")}
        <Field label="Vínculo"><Select value={v("vinculo") as string} disabled={!!p} onChange={(e) => setF({ ...f, vinculo: e.target.value })}><option value="clt">CLT</option><option value="estagio">Estágio</option></Select></Field>
        {txt("cargo", "Função")}{txt("cpf", "CPF")}{txt("email", "E-mail")}{txt("telefone", "Telefone")}
        {txt("inicio_em", "Início", "date")}{txt("fim_em", estagio ? "Fim do termo de estágio" : "Último dia (se saiu)", "date")}
        {estagio && txt("instituicao", "Instituição e curso")}
        {din("salario_centavos", estagio ? "Bolsa" : "Salário", estagio ? undefined : "Base do desconto do transporte.")}
        {din("vt_diaria_centavos", "Transporte por dia", "Ida e volta. Vazio = não recebe.")}{num("dias_presenciais_semana", "Dias no escritório por semana", 5)}
        {!estagio && din("va_diaria_centavos", "Vale-alimentação por dia")}{!estagio && din("vr_centavos", "Refeição por mês", "Valor fixo que a pessoa escolheu. O resto do vale vai para alimentação.")}
        {txt("pix_chave", "Chave Pix")}{txt("pasta_url", "Pasta de documentos (link)", "url", "Os documentos pessoais não sobem para o sistema.")}
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={(v("seguro") ?? true) as boolean} onChange={(e) => setF({ ...f, seguro: e.target.checked })} />Está no seguro de vida</label>
      {!p && <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={!!v("ja_admitido")} onChange={(e) => setF({ ...f, ja_admitido: e.target.checked })} />Já trabalha na empresa (não abrir a lista de admissão)</label>}
      {p && <Assinaturas p={p} ligada={autentique} envios={envios} />}
      {p?.ativo && <div className="mt-5 rounded-2xl bg-canvas p-4"><p className="mb-2 text-sm font-semibold">{estagio ? "Encerrar o estágio" : "Desligar"}</p>
        <div className="flex flex-wrap items-end gap-2"><Field label="Último dia"><Input type="date" value={saida} onChange={(e) => setSaida(e.target.value)} /></Field>
          <Button variant="ghost" loading={desligar.isPending} disabled={!saida} onClick={() => desligar.mutate()}>Abrir a lista de saída</Button></div></div>}
    </Dialog>
  );
}

function AusenciaDialog({ d, onClose }: { d: Painel; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ pessoa: "", tipo: "" as RH.TipoAusencia | "", inicio: "", fim: "", observacao: "", aprovar: true });
  const vinculo: RH.Vinculo | null = f.pessoa.startsWith("pj:") ? "pj" : d.pessoas.find((p) => `rh:${p.id}` === f.pessoa)?.vinculo ?? null;
  const tipos = vinculo ? RH.tiposDoVinculo(vinculo) : [];
  const m = useMutation({
    mutationFn: () => api.post<{ avisos: string[] }>(`${B}/ausencias`, { ...f, observacao: f.observacao || null }),
    onSuccess: (r) => { r.avisos.length ? toast.warning(`Lançado, com atenção: ${r.avisos.join(" ")}`) : toast.success("Ausência lançada."); qc.invalidateQueries({ queryKey: ["rh"] }); onClose(); },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Lançar ausência" description="Férias e atestado para CLT e estágio; para o prestador PJ, o recesso combinado."
      footer={<Button loading={m.isPending} disabled={!f.pessoa || !f.tipo || !f.inicio || !f.fim} onClick={() => m.mutate()}>Lançar</Button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Pessoa"><Select value={f.pessoa} onChange={(e) => setF({ ...f, pessoa: e.target.value, tipo: "" })}><option value="">—</option>
          <optgroup label="CLT e estágio">{d.pessoas.filter((p) => p.ativo).map((p) => <option key={p.id} value={`rh:${p.id}`}>{p.nome}</option>)}</optgroup>
          <optgroup label="Prestadores PJ">{d.prestadores.map((p) => <option key={p.id} value={`pj:${p.id}`}>{p.nome}</option>)}</optgroup></Select></Field>
        <Field label="Tipo"><Select value={f.tipo} disabled={!vinculo} onChange={(e) => setF({ ...f, tipo: e.target.value as RH.TipoAusencia })}><option value="">—</option>{tipos.map((t) => <option key={t} value={t}>{RH.TIPOS_AUSENCIA[t]}</option>)}</Select></Field>
        <Field label="De"><Input type="date" value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} /></Field>
        <Field label="Até"><Input type="date" value={f.fim} onChange={(e) => setF({ ...f, fim: e.target.value })} /></Field>
      </div>
      <Field className="mt-3" label="Observação"><Textarea rows={2} value={f.observacao} onChange={(e) => setF({ ...f, observacao: e.target.value })} /></Field>
      <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={f.aprovar} onChange={(e) => setF({ ...f, aprovar: e.target.checked })} />Já aprovado pela liderança (desmarcado, fica aguardando)</label>
    </Dialog>
  );
}

function VagaDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ cargo: "", requisitos: "" });
  const m = useMutation({ mutationFn: () => api.post(`${B}/processos`, { cargo: f.cargo, requisitos: f.requisitos || null }), onSuccess: () => { toast.success("Vaga aberta com a lista e os prazos."); qc.invalidateQueries({ queryKey: ["rh"] }); onClose(); }, onError: (e) => toast.error((e as Error).message) });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Abrir vaga" footer={<Button loading={m.isPending} disabled={f.cargo.trim().length < 2} onClick={() => m.mutate()}>Abrir</Button>}>
      <Field label="Função"><Input value={f.cargo} onChange={(e) => setF({ ...f, cargo: e.target.value })} /></Field>
      <Field className="mt-3" label="Requisitos" hint="O que elimina e o que aprova. Fica à vista durante a triagem."><Textarea rows={4} value={f.requisitos} onChange={(e) => setF({ ...f, requisitos: e.target.value })} /></Field>
    </Dialog>
  );
}

function LoteDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["rh-lote", id], queryFn: () => api.get<Lote>(`${B}/lotes/${id}`) });
  const refaz = () => { qc.invalidateQueries({ queryKey: ["rh-lote", id] }); qc.invalidateQueries({ queryKey: ["rh"] }); };
  const erro = (e: unknown) => toast.error((e as Error).message);
  const ajustar = useMutation({ mutationFn: (b: { pessoa: string; dias?: number; credito_dias?: number }) => api.put(`${B}/lotes/${id}/item`, b), onSuccess: refaz, onError: erro });
  const mudar = useMutation({ mutationFn: (acao: "aprovar" | "reabrir" | "pagar") => api.post(`${B}/lotes/${id}/${acao}`), onSuccess: refaz, onError: erro });
  const l = q.data, vt = l?.tipo === "vt";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} side size="xl" title={l ? `${LOTE[l.tipo]} · ${mes(l.competencia)}` : "Lote"} description={l ? `${l.itens.length} pessoa(s) · ${reais(l.total_centavos)}` : undefined}
      footer={l ? <>
        <a className="text-sm font-semibold text-brand-700 underline" href={`${B}/lotes/${id}/planilha.csv`}>Baixar planilha</a>
        {l.status === "rascunho" && <Button loading={mudar.isPending} onClick={() => mudar.mutate("aprovar")}>Aprovar</Button>}
        {l.status === "aprovado" && <><Button variant="ghost" loading={mudar.isPending} onClick={() => mudar.mutate("reabrir")}>Reabrir</Button><Button loading={mudar.isPending} onClick={() => mudar.mutate("pagar")}>Marcar como pago</Button></>}
      </> : undefined}>
      {q.error ? <LoadError error={q.error} /> : !l ? <Spinner /> : l.itens.length ? (
        <table className="w-full text-sm"><thead><tr className="text-left text-xs uppercase tracking-wide text-ink-soft"><th className="py-2">Pessoa</th><th>Dias</th>{vt && <th title="Dias pagos no mês anterior em que a pessoa não foi ao escritório">Crédito</th>}<th>Por dia</th><th>Valor</th><th>{vt ? "Desconto em folha" : "Alimentação / refeição"}</th></tr></thead>
          <tbody className="divide-y divide-line">{l.itens.map((i) => (
            <tr key={i.pessoa}><td className="py-2"><b>{i.nome}</b> <span className="text-ink-muted">{RH.VINCULOS[i.vinculo]}</span>{i.obs ? <><br /><span className="text-xs text-amber-300">{i.obs}</span></> : null}</td>
              <td>{l.status === "rascunho" ? <Input className="w-20" type="number" min={0} max={31} defaultValue={i.dias} onBlur={(e) => { const n = Number(e.target.value); if (n !== i.dias) ajustar.mutate({ pessoa: i.pessoa, dias: n }); }} /> : i.dias}</td>
              {vt && <td>{l.status === "rascunho" ? <Input className="w-20" type="number" min={0} max={31} defaultValue={i.credito_dias ?? 0} onBlur={(e) => { const n = Number(e.target.value); if (n !== (i.credito_dias ?? 0)) ajustar.mutate({ pessoa: i.pessoa, credito_dias: n }); }} /> : i.credito_dias ?? 0}</td>}
              <td>{reais(i.diaria_centavos)}</td><td><b>{reais(i.valor_centavos)}</b></td>
              <td>{vt ? (i.desconto_centavos ? reais(i.desconto_centavos) : "—") : `${reais(i.va_centavos ?? 0)} / ${reais(i.vr_centavos ?? 0)}`}</td></tr>))}</tbody></table>
      ) : <Empty title="Ninguém entra neste lote.">Preencha o valor diário no cadastro de cada pessoa.</Empty>}
    </Dialog>
  );
}
