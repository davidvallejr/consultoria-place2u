/**
 * /prestadores — Prestadores PJ (gestão).
 *  Estrutura de rotina (consultores, analistas, comercial, marketing, financeiro…) × banco de avulsos (projeto, suporte, criativo…),
 *  pendências do cadastro, certificado (emissão automática), link do portal e ficha completa com a linha do tempo.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, FileUp, Link2, Plus, UserCheck } from "lucide-react";
import { api } from "@/lib/api";
import { Tabela } from "@/components/Tabela";
import { Badge, Button, Dialog, Empty, Field, Input, LoadError, PageHeader, Select, Spinner, Tabs, Textarea } from "@/components/ui";
import { CERTIFICADO, FISCAL, APROVACAO, PIX_TIPOS, PJ, REGIMES, TOM, centavosDe, reais, type ClienteCarteira, type Evento, type Nota, type Pessoa, type Prestador, type Sugestao, STATUS_DOC, STATUS_ENTREGA, type DocumentoPJ, type EntregaPJ, type EtapaIntegracao, type SinalPJ } from "@/lib/prestadores";

type Aba = "rotina" | "avulso" | "pendente" | "inativo";
const copiar = (t: string, msg = "Link copiado.") => navigator.clipboard.writeText(t).then(() => toast.success(msg), () => toast.error("Não deu para copiar."));

export default function PrestadoresPage() {
  const q = useQuery({ queryKey: ["pj"], queryFn: () => api.get<{ items: Prestador[]; autocadastro: string | null }>("/api/prestadores-pj") });
  const [aba, setAba] = useState<Aba>("rotina");
  const [aberto, setAberto] = useState<string | null>(null);
  const [novo, setNovo] = useState(false);
  const [importar, setImportar] = useState(false);
  const qc = useQueryClient();
  const vincular = useMutation({
    mutationFn: () => api.post<{ ligados: { prestador: string; pessoa: string }[]; sem_par: number }>("/api/prestadores-pj/vincular"),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ["pj"] }); toast.success(r.ligados.length ? `${r.ligados.length} ligados às pessoas do painel. ${r.sem_par} sem par claro: escolha na ficha.` : `Nenhum par novo. ${r.sem_par} sem par claro: escolha na ficha.`); },
    onError: (e) => toast.error((e as Error).message),
  });

  const itens = q.data?.items ?? [];
  const daAba = (a: Aba) => itens.filter((p) => (a === "pendente" ? p.status === "pendente" : a === "inativo" ? p.status === "inativo" : p.status === "ativo" && p.vinculo === a));
  const grupo = (k: string) => PJ.GRUPOS.find((g) => g.k === k)?.rotulo ?? "—";
  const prontos = itens.filter((p) => p.status === "ativo" && !p.pendencias.length).length;

  return (
    <div className="page py-6">
      <PageHeader title="Prestadores PJ" subtitle="Quem presta serviço para a empresa: a estrutura de rotina e o banco de avulsos. Cadastro completo, nota fiscal e pagamento no mesmo lugar."
        actions={<>
          {q.data?.autocadastro && <Button variant="ghost" onClick={() => copiar(q.data!.autocadastro!, "Link de autocadastro copiado.")}><Link2 className="h-4 w-4" />Link de autocadastro</Button>}
          <Button variant="ghost" loading={vincular.isPending} onClick={() => vincular.mutate()}><UserCheck className="h-4 w-4" />Ligar às pessoas do painel</Button>
          <Button variant="ghost" onClick={() => setImportar(true)}><FileUp className="h-4 w-4" />Importar</Button>
          <Button onClick={() => setNovo(true)}><Plus className="h-4 w-4" />Novo prestador</Button>
        </>} />
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner /> : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Tabs value={aba} onChange={setAba} items={[
              { value: "rotina", label: "Estrutura", count: daAba("rotina").length },
              { value: "avulso", label: "Banco de avulsos", count: daAba("avulso").length },
              { value: "pendente", label: "Aguardando aprovação", count: daAba("pendente").length },
              { value: "inativo", label: "Desligados", count: daAba("inativo").length },
            ]} />
          </div>
          <p className="mb-4 text-sm text-ink-muted">{prontos} de {itens.filter((p) => p.status === "ativo").length} ativos com cadastro completo para nota fiscal.</p>
          <Tabela key={aba} nome="Prestadores" itens={daAba(aba)} chave={(p) => p.id} texto={(p) => `${p.nome} ${p.cargo ?? ""} ${p.cnpj ?? ""} ${p.email ?? ""} ${grupo(p.grupo)}`} placeholder="Buscar por nome, função, CNPJ ou e-mail" aoAbrir={(p) => setAberto(p.id)} vazio="Ninguém aqui ainda."
            colunas={[
              { t: "Nome", v: (p) => p.nome, ord: (p) => p.nome },
              { t: "Função", v: (p) => p.cargo ?? "—", ord: (p) => p.cargo, a: "sm" },
              { t: "Grupo", v: (p) => grupo(p.grupo), ord: (p) => grupo(p.grupo), a: "lg" },
              { t: "Última nota", v: (p) => (p.ultima_nota ? PJ.rotuloCompetencia(p.ultima_nota) : "—"), ord: (p) => p.ultima_nota, a: "md" },
              { t: "Certificado", v: (p) => CERTIFICADO[p.certificado_status][0], ord: (p) => p.certificado_status, a: "lg" },
              { t: "Cadastro", v: (p) => p.pendencias.length ? <span className="font-semibold text-coral-700">falta {p.pendencias.length === 1 ? p.pendencias[0] : `${p.pendencias.length} campos`}</span> : "completo", ord: (p) => p.pendencias.length },
            ]}
            acoes={(p) => <Button size="sm" variant="ghost" className="hidden sm:inline-flex" onClick={() => copiar(p.link_portal)}>Copiar link</Button>} />
        </>
      )}
      {aberto && <FichaPrestador id={aberto} onClose={() => setAberto(null)} />}
      <NovoPrestador open={novo} onOpenChange={setNovo} onCriado={(id) => { setNovo(false); setAberto(id); }} />
      <Importar open={importar} onOpenChange={setImportar} />
    </div>
  );
}

/* ───────── ficha ───────── */

const CAMPOS: { k: keyof Prestador; rotulo: string; tipo?: "data" | "uf" | "regime" | "pix" | "grupo" | "vinculo" | "status" | "dinheiro" | "texto"; dica?: string }[][] = [
  [{ k: "nome", rotulo: "Nome completo" }, { k: "data_nascimento", rotulo: "Nascimento", tipo: "data" }, { k: "cpf", rotulo: "CPF", dica: "Fica mascarado para quem não é diretor." }],
  [{ k: "email", rotulo: "E-mail" }, { k: "telefone", rotulo: "Telefone com DDD" }],
  [{ k: "cargo", rotulo: "Função contratada" }, { k: "atividade", rotulo: "Atividade (vai na nota)" }, { k: "area", rotulo: "Área" }],
  [{ k: "vinculo", rotulo: "Vínculo", tipo: "vinculo" }, { k: "grupo", rotulo: "Grupo", tipo: "grupo" }, { k: "status", rotulo: "Situação", tipo: "status" }],
  [{ k: "cnpj", rotulo: "CNPJ" }, { k: "razao_social", rotulo: "Razão social" }, { k: "regime", rotulo: "Regime", tipo: "regime" }],
  [{ k: "cep", rotulo: "CEP" }, { k: "logradouro", rotulo: "Logradouro" }, { k: "numero", rotulo: "Número" }],
  [{ k: "complemento", rotulo: "Complemento" }, { k: "bairro", rotulo: "Bairro" }, { k: "cidade", rotulo: "Cidade" }, { k: "uf", rotulo: "UF", tipo: "uf" }, { k: "codigo_municipio", rotulo: "Cód. IBGE", dica: "7 dígitos; obrigatório para emitir pelo sistema." }],
  [{ k: "pix_tipo", rotulo: "Tipo de chave Pix", tipo: "pix" }, { k: "pix_chave", rotulo: "Chave Pix" }],
  [{ k: "inicio_em", rotulo: "Início", tipo: "data" }, { k: "valor_mensal_centavos", rotulo: "Valor fixo mensal", tipo: "dinheiro", dica: "Parte fixa da sugestão do mês." }, { k: "valor_por_cliente_centavos", rotulo: "Valor por cliente ativo", tipo: "dinheiro", dica: "× clientes ativos da carteira no painel." }],
  [{ k: "codigo_tributacao", rotulo: "cTribNac", dica: "Código de tributação nacional (6 dígitos); vazio = o padrão da empresa." }],
  [{ k: "descricao_servico", rotulo: "Descrição padrão da nota", tipo: "texto" }],
  [{ k: "observacoes", rotulo: "Observações internas", tipo: "texto" }],
];

function FichaPrestador({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["pj", id], queryFn: () => api.get<{ prestador: Prestador; pessoa: { id: string; nome: string; cargo: string | null; email: string | null } | null; carteira: ClienteCarteira[]; valor_mes: { valor: number; clientes: number }; notas: Nota[]; sugestoes: Sugestao[]; eventos: Evento[]; documentos: DocumentoPJ[]; integracao: { etapas: EtapaIntegracao[]; proxima: EtapaIntegracao | null }; lista_encerramento: string[]; entregas: EntregaPJ[]; sinais: SinalPJ[]; grau: "alto" | "medio" | "ok"; exige_entrega: boolean }>(`/api/prestadores-pj/${id}`) });
  const pessoas = useQuery({ queryKey: ["pj-pessoas"], queryFn: () => api.get<Pessoa[]>("/api/prestadores-pj/pessoas") });
  const [ed, setEd] = useState<Record<string, unknown>>({});
  const [aba, setAba] = useState<"dados" | "contrato" | "provas" | "notas" | "historico">("dados");
  const p = q.data?.prestador;
  const valor = (k: keyof Prestador) => (k in ed ? ed[k] : p?.[k]) as string | number | null | undefined;
  const salvar = useMutation({
    mutationFn: () => api.patch<Prestador>(`/api/prestadores-pj/${id}`, Object.fromEntries(Object.entries(ed).map(([k, v]) => [k, v === "" ? null : v]))),
    onSuccess: () => { toast.success("Cadastro salvo."); setEd({}); qc.invalidateQueries({ queryKey: ["pj"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  const novoLink = useMutation({ mutationFn: () => api.post<{ link_portal: string }>(`/api/prestadores-pj/${id}/novo-link`), onSuccess: (r) => { copiar(r.link_portal, "Link novo copiado. O anterior parou de funcionar."); qc.invalidateQueries({ queryKey: ["pj"] }); } });

  const campo = (c: (typeof CAMPOS)[number][number]) => {
    const v = valor(c.k);
    const set = (x: unknown) => setEd({ ...ed, [c.k]: x });
    const comum = { value: (v ?? "") as string };
    let el: React.ReactNode;
    if (c.tipo === "regime") el = <Select {...comum} onChange={(e) => set(e.target.value)}><option value="">—</option>{REGIMES.map((r) => <option key={r.k} value={r.k}>{r.rotulo}</option>)}</Select>;
    else if (c.tipo === "pix") el = <Select {...comum} onChange={(e) => set(e.target.value)}><option value="">—</option>{PIX_TIPOS.map((r) => <option key={r.k} value={r.k}>{r.rotulo}</option>)}</Select>;
    else if (c.tipo === "vinculo") el = <Select {...comum} onChange={(e) => set(e.target.value)}><option value="rotina">Estrutura (rotina)</option><option value="avulso">Avulso</option></Select>;
    else if (c.tipo === "status") el = <Select {...comum} onChange={(e) => set(e.target.value)}><option value="ativo">Ativo</option><option value="pendente">Aguardando aprovação</option><option value="inativo">Desligado</option></Select>;
    else if (c.tipo === "grupo") el = <Select {...comum} onChange={(e) => set(e.target.value)}>{(valor("vinculo") === "avulso" ? PJ.GRUPOS_AVULSO : PJ.GRUPOS_ROTINA).map((g) => <option key={g.k} value={g.k}>{g.rotulo}</option>)}</Select>;
    else if (c.tipo === "dinheiro") el = <Input inputMode="decimal" defaultValue={v != null ? (Number(v) / 100).toFixed(2).replace(".", ",") : ""} onChange={(e) => set(e.target.value ? centavosDe(e.target.value) : null)} />;
    else if (c.tipo === "texto") el = <Textarea rows={2} {...comum} onChange={(e) => set(e.target.value)} />;
    else el = <Input type={c.tipo === "data" ? "date" : "text"} maxLength={c.tipo === "uf" ? 2 : undefined} {...comum} onChange={(e) => set(e.target.value)} />;
    return <Field key={c.k} label={c.rotulo} hint={c.dica}>{el}</Field>;
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} side size="xl" title={p?.nome ?? "Prestador"} description={p ? `${p.grupo_rotulo} · ${p.vinculo === "rotina" ? "estrutura" : "avulso"}${p.cnpj ? ` · ${PJ.formatarCNPJ(p.cnpj)}` : ""}` : undefined}
      footer={aba === "dados" && p ? <>
        <Button variant="ghost" onClick={() => copiar(p.link_portal)}><Copy className="h-4 w-4" />Link do portal</Button>
        <Button variant="ghost" loading={novoLink.isPending} onClick={() => novoLink.mutate()}>Gerar link novo</Button>
        <Button loading={salvar.isPending} disabled={!Object.keys(ed).length} onClick={() => salvar.mutate()}>Salvar</Button>
      </> : undefined}>
      {q.error ? <LoadError error={q.error} /> : !p ? <Spinner /> : (
        <>
          {p.pendencias.length > 0 && <div className="mb-4 rounded-2xl bg-amber-950/40 px-4 py-3 text-sm text-amber-300">Falta para a nota fiscal: {p.pendencias.join(", ")}. O prestador pode completar pelo link do portal.</div>}
          {p.certificado_erro && <div className="mb-4 rounded-2xl bg-coral-950 px-4 py-3 text-sm text-coral-700">Certificado: {p.certificado_erro}</div>}
          <Tabs className="mb-4" value={aba} onChange={setAba} items={[{ value: "dados", label: "Cadastro" }, { value: "contrato", label: "Contrato", count: q.data!.documentos.filter((x) => x.status === "pendente").length || undefined }, { value: "provas", label: "Provas", count: q.data!.sinais.length + q.data!.entregas.filter((x) => x.status === "enviada").length || undefined }, { value: "notas", label: "Notas", count: q.data!.notas.length }, { value: "historico", label: "Linha do tempo" }]} />
          {aba === "dados" && <div className="space-y-3">
            <div className="rounded-2xl bg-canvas p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Pessoa no painel" hint="Liga a agenda, a carteira de clientes e o login dela a este cadastro.">
                  <Select value={(valor("especialista_id") as string) ?? ""} onChange={(e) => setEd({ ...ed, especialista_id: e.target.value || null })}>
                    <option value="">— fora do painel —</option>
                    {(pessoas.data ?? []).filter((x) => !x.prestador_id || x.prestador_id === id).map((x) => <option key={x.id} value={x.id}>{x.nome}{x.cargo ? ` · ${x.cargo}` : ""}{x.ativo ? "" : " (inativo)"}</option>)}
                  </Select>
                </Field>
                <div className="text-sm"><span className="text-ink-muted">Sugestão do mês pelo cadastro</span><br /><b className="text-lg">{reais(q.data!.valor_mes.valor)}</b>{p.valor_por_cliente_centavos ? <span className="text-ink-muted"> · {q.data!.valor_mes.clientes} cliente(s) × {reais(p.valor_por_cliente_centavos)}</span> : null}</div>
              </div>
              {q.data!.carteira.length > 0 && <div className="mt-3"><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-soft">Carteira ativa · {q.data!.carteira.length}</p>
                <div className="flex flex-wrap gap-1.5">{q.data!.carteira.map((c) => <span key={c.contrato_id} title={`${c.tipo} até ${c.fim.split("-").reverse().join("/")}`}><Badge tone={TOM.neutro}>{c.empresa || c.nome}</Badge></span>)}</div></div>}
            </div>
            {CAMPOS.map((linha, i) => <div key={i} className="grid gap-3" style={{ gridTemplateColumns: `repeat(${Math.min(linha.length, 3)}, minmax(0, 1fr))` }}>{linha.map(campo)}</div>)}
          </div>}
          {aba === "contrato" && <Contrato id={id} p={p} documentos={q.data!.documentos} integracao={q.data!.integracao} lista={q.data!.lista_encerramento} />}
          {aba === "provas" && <Provas id={id} entregas={q.data!.entregas} sinais={q.data!.sinais} grau={q.data!.grau} exige={q.data!.exige_entrega} />}
          {aba === "notas" && (q.data!.notas.length ? (
            <ul className="divide-y divide-line">
              {q.data!.notas.map((n) => (
                <li key={n.id} className="flex flex-wrap items-center gap-2 py-3 text-sm">
                  <span className="min-w-0 flex-1"><b>{PJ.rotuloCompetencia(n.competencia)}</b> · nota {n.numero ?? "—"} · {reais(n.valor_bruto_centavos)}{n.valor_liquido_centavos !== n.valor_bruto_centavos ? ` (líquido ${reais(n.valor_liquido_centavos)})` : ""}</span>
                  <Badge tone={FISCAL[n.status_fiscal][1]}>{FISCAL[n.status_fiscal][0]}</Badge>
                  <Badge tone={APROVACAO[n.aprovacao][1]}>{APROVACAO[n.aprovacao][0]}</Badge>
                  <Badge tone={n.pagamento === "pago" ? TOM.ok : TOM.neutro}>{n.pagamento === "pago" ? `paga ${n.pago_em?.split("-").reverse().join("/")}` : "a pagar"}</Badge>
                  {n.xml_url && <a className="text-brand-700 underline" href={n.xml_url} target="_blank" rel="noreferrer">XML</a>}
                  {n.pdf_url && <a className="text-brand-700 underline" href={n.pdf_url} target="_blank" rel="noreferrer">PDF</a>}
                </li>
              ))}
            </ul>
          ) : <Empty title="Nenhuma nota ainda." />)}
          {aba === "historico" && (
            <ol className="space-y-3 border-l border-line pl-4">
              {q.data!.eventos.map((e) => <li key={e.id} className="text-sm"><span className="text-ink-soft">{new Date(e.em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · {e.por}</span><br />{e.detalhe ?? e.tipo}</li>)}
            </ol>
          )}
        </>
      )}
    </Dialog>
  );
}

/* ───────── provas: pontos de atenção, entregas do mês e dossiê ───────── */

function Provas({ id, entregas, sinais, grau, exige }: { id: string; entregas: EntregaPJ[]; sinais: SinalPJ[]; grau: "alto" | "medio" | "ok"; exige: boolean }) {
  const qc = useQueryClient();
  const [ajuste, setAjuste] = useState<Record<string, string>>({});
  const conferir = useMutation({
    mutationFn: (b: { ent: string; aceitar: boolean }) => api.post(`/api/prestadores-pj/entregas/${b.ent}/conferir`, { aceitar: b.aceitar, observacao: b.aceitar ? null : ajuste[b.ent] }),
    onSuccess: () => { toast.success("Entrega conferida."); qc.invalidateQueries({ queryKey: ["pj"] }); }, onError: (e) => toast.error((e as Error).message),
  });
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-canvas p-4">
        <div className="mb-2 flex items-center gap-2"><p className="flex-1 text-xs font-semibold uppercase tracking-wide text-ink-soft">Pontos de atenção do contrato</p>
          <Badge tone={grau === "alto" ? TOM.erro : grau === "medio" ? TOM.alerta : TOM.ok}>{grau === "alto" ? "risco alto" : grau === "medio" ? "atenção" : "sem sinais"}</Badge>
          <a className="text-sm font-semibold text-brand-700 underline" href={`/api/prestadores-pj/${id}/dossie`} target="_blank" rel="noreferrer">Abrir o dossiê</a></div>
        {sinais.length ? <ul className="space-y-2">{sinais.map((s) => <li key={s.k} className="text-sm"><b className={s.grau === "alto" ? "text-coral-700" : "text-amber-300"}>{s.texto}</b><br /><span className="text-ink-muted">{s.corrigir}</span></li>)}</ul>
          : <p className="text-sm text-ink-muted">Os registros do sistema batem com um contrato entre empresas: contrato aceito, nota do CNPJ, pagamento na conta da empresa e declaração do prestador.</p>}
        <p className="mt-3 text-xs text-ink-soft">O sistema mostra fatos e onde a prática foge do contrato. Não é parecer jurídico: leve o dossiê ao advogado.</p>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-soft">Entregas do mês{exige ? " · a nota só segue com a entrega conferida" : ""}</p>
        {entregas.length ? <ul className="divide-y divide-line">{entregas.map((e) => (
          <li key={e.id} className="py-3 text-sm">
            <div className="flex flex-wrap items-center gap-2"><b className="flex-1">{PJ.rotuloCompetencia(e.competencia)}</b><Badge tone={TOM[STATUS_ENTREGA[e.status][1] as keyof typeof TOM]}>{STATUS_ENTREGA[e.status][0]}</Badge></div>
            <p className="mt-1">{e.descricao}</p>
            <ul className="mt-1 space-y-0.5">{e.evidencias.map((x, i) => <li key={i} className="text-ink-muted">{x.tipo === "link" ? <a className="text-brand-700 underline" href={x.valor} target="_blank" rel="noreferrer noopener">{x.valor}</a> : x.valor}</li>)}</ul>
            {e.conferida_por && <p className="mt-1 text-xs text-ink-soft">{e.status === "conferida" ? "Conferida" : "Ajuste pedido"} por {e.conferida_por}{e.observacao ? `: ${e.observacao}` : ""} · código {e.hash.slice(0, 12)}</p>}
            {e.status === "enviada" && <div className="mt-2 flex flex-wrap items-center gap-2"><Input className="min-w-48 flex-1" placeholder="O que ajustar (só se for devolver)" value={ajuste[e.id] ?? ""} onChange={(ev) => setAjuste({ ...ajuste, [e.id]: ev.target.value })} />
              <Button size="sm" variant="ghost" disabled={!(ajuste[e.id] ?? "").trim()} onClick={() => conferir.mutate({ ent: e.id, aceitar: false })}>Pedir ajuste</Button><Button size="sm" loading={conferir.isPending} onClick={() => conferir.mutate({ ent: e.id, aceitar: true })}>Conferir</Button></div>}
          </li>))}</ul> : <Empty title="Nenhuma entrega registrada." />}
      </div>
    </div>
  );
}

/* ───────── contrato: integração, documentos e encerramento ───────── */

function Contrato({ id, p, documentos, integracao, lista }: { id: string; p: Prestador; documentos: DocumentoPJ[]; integracao: { etapas: EtapaIntegracao[]; proxima: EtapaIntegracao | null }; lista: string[] }) {
  const qc = useQueryClient();
  const base = `/api/prestadores-pj/${id}`;
  const [enc, setEnc] = useState({ fim_em: "", motivo_saida: "" });
  const feito = (msg: string) => () => { toast.success(msg); qc.invalidateQueries({ queryKey: ["pj"] }); };
  const erro = (e: unknown) => toast.error((e as Error).message);
  const gerar = useMutation({ mutationFn: (tipo: DocumentoPJ["tipo"]) => api.post(`${base}/documentos`, { tipo }), onSuccess: feito("Documento gerado e enviado ao prestador (pela Autentique, se estiver ligada; senão, pelo portal)."), onError: erro });
  const cancelar = useMutation({ mutationFn: (doc: string) => api.post(`/api/prestadores-pj/documentos/${doc}/cancelar`, {}), onSuccess: feito("Documento cancelado."), onError: erro });
  const atualizar = useMutation({ mutationFn: (ass: string) => api.post<{ situacao: string | null }>(`/api/prestadores-pj/assinaturas/${ass}/atualizar`, {}), onSuccess: (r) => { toast.success(r.situacao === "assinado" ? "Todos assinaram." : r.situacao === "recusado" ? "O documento foi recusado." : "Ainda falta assinatura."); qc.invalidateQueries({ queryKey: ["pj"] }); }, onError: erro });
  const encerrar = useMutation({ mutationFn: () => api.post(`${base}/encerramento`, { fim_em: enc.fim_em, motivo_saida: enc.motivo_saida || null }), onSuccess: feito("Encerramento iniciado. O distrato foi para o prestador aceitar."), onError: erro });
  const desistir = useMutation({ mutationFn: () => api.del(`${base}/encerramento`), onSuccess: feito("Encerramento cancelado."), onError: erro });
  const marcar = useMutation({ mutationFn: (b: { item: string; feito: boolean }) => api.put(`${base}/encerramento/item`, b), onSuccess: () => qc.invalidateQueries({ queryKey: ["pj"] }), onError: erro });
  const temContrato = documentos.some((x) => x.tipo === "contrato" && x.status !== "cancelado");
  const feitos = p.encerramento?.feitos ?? [];
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-canvas p-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-soft">Integração{integracao.proxima ? ` · falta: ${integracao.proxima.rotulo.toLowerCase()}` : " · concluída"}</p>
        <ol className="grid gap-1.5 text-sm sm:grid-cols-2">{integracao.etapas.map((e) => (
          <li key={e.k} className="flex items-center gap-2"><span aria-hidden className={e.feito ? "text-emerald-400" : "text-ink-soft"}>{e.feito ? "●" : "○"}</span><span className={e.feito ? "" : "text-ink-muted"}>{e.rotulo}</span>{!e.feito && <span className="text-xs text-ink-soft">({e.de === "gestao" ? "gestão" : e.de})</span>}</li>))}</ol>
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <p className="flex-1 text-xs font-semibold uppercase tracking-wide text-ink-soft">Documentos{p.inicio_em ? ` · contrato de ${p.inicio_em.split("-").reverse().join("/")}${p.fim_em ? ` a ${p.fim_em.split("-").reverse().join("/")}` : ""}` : ""}</p>
          <Button size="sm" variant="ghost" loading={gerar.isPending} onClick={() => gerar.mutate(temContrato ? "aditivo" : "contrato")}>{temContrato ? "Gerar aditivo" : "Gerar contrato"}</Button>
        </div>
        {documentos.length ? <ul className="divide-y divide-line">{documentos.map((x) => (
          <li key={x.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
            <span className="min-w-0 flex-1"><b>{x.titulo}</b><br /><span className="text-ink-muted">{new Date(x.criado_em).toLocaleDateString("pt-BR")} · por {x.criado_por}{x.aceito_em ? ` · aceito por ${x.aceito_por} em ${new Date(x.aceito_em).toLocaleDateString("pt-BR")} · código ${x.hash.slice(0, 12)}` : ""}</span></span>
            {x.assinatura && x.assinatura !== "cancelado" && <span className="w-full text-xs text-ink-muted">Autentique{x.sandbox ? " (teste, sem valor jurídico)" : ""}: {(x.signatarios ?? []).map((s) => `${s.nome ?? s.email} ${s.assinou_em ? "assinou" : s.recusou_em ? `recusou${s.motivo ? ` (${s.motivo})` : ""}` : "ainda não assinou"}`).join(" · ")}
              {x.pdf_assinado && <> · <a className="text-brand-700 underline" href={x.pdf_assinado} target="_blank" rel="noreferrer noopener">PDF assinado</a></>}</span>}
            <Badge tone={TOM[STATUS_DOC[x.status][1] as keyof typeof TOM]}>{x.status === "pendente" && x.assinatura === "enviado" ? "na Autentique" : x.status === "pendente" && x.assinatura === "recusado" ? "recusado na Autentique" : STATUS_DOC[x.status][0]}</Badge>
            {x.status === "pendente" && x.assinatura === "enviado" && x.assinatura_id && <Button size="sm" variant="ghost" loading={atualizar.isPending} onClick={() => atualizar.mutate(x.assinatura_id!)}>Atualizar</Button>}
            {x.status === "pendente" && <Button size="sm" variant="ghost" loading={cancelar.isPending} onClick={() => cancelar.mutate(x.id)}>Cancelar</Button>}
          </li>))}</ul> : <Empty title="Nenhum documento ainda." />}
        <p className="mt-2 text-xs text-ink-soft">O texto sai do modelo em Configurações. Mudou valor, função ou datas no cadastro? Salve e gere um aditivo.</p>
      </div>

      {p.status === "ativo" && (p.encerramento ? (
        <div className="rounded-2xl bg-canvas p-4">
          <div className="mb-2 flex items-center gap-2"><p className="flex-1 text-sm"><b>Encerramento em andamento</b>{p.fim_em ? ` · fim em ${p.fim_em.split("-").reverse().join("/")}` : ""}{p.motivo_saida ? ` · ${p.motivo_saida}` : ""}</p>
            <Button size="sm" variant="ghost" loading={desistir.isPending} onClick={() => desistir.mutate()}>Cancelar encerramento</Button></div>
          <ul className="space-y-1.5">{lista.map((item) => (
            <li key={item}><label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={feitos.includes(item)} onChange={(e) => marcar.mutate({ item, feito: e.target.checked })} /><span>{item}</span></label></li>))}</ul>
          <p className="mt-3 text-xs text-ink-soft">Com o distrato aceito, a lista conferida e a data alcançada, o prestador é desligado sozinho.</p>
        </div>
      ) : (
        <div className="rounded-2xl bg-canvas p-4">
          <p className="mb-2 text-sm font-semibold">Encerrar o contrato</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Último dia"><Input type="date" value={enc.fim_em} onChange={(e) => setEnc({ ...enc, fim_em: e.target.value })} /></Field>
            <Field label="Motivo (interno)"><Input value={enc.motivo_saida} maxLength={200} onChange={(e) => setEnc({ ...enc, motivo_saida: e.target.value })} /></Field>
          </div>
          <div className="mt-3 flex justify-end"><Button variant="ghost" loading={encerrar.isPending} disabled={!enc.fim_em} onClick={() => encerrar.mutate()}>Gerar distrato e iniciar</Button></div>
        </div>
      ))}
    </div>
  );
}

/* ───────── novo ───────── */

function NovoPrestador({ open, onOpenChange, onCriado }: { open: boolean; onOpenChange: (v: boolean) => void; onCriado: (id: string) => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ nome: "", email: "", cnpj: "", cargo: "", vinculo: "rotina", grupo: "" });
  const criar = useMutation({
    mutationFn: () => api.post<Prestador>("/api/prestadores-pj", { nome: f.nome, email: f.email || null, cnpj: f.cnpj || null, cargo: f.cargo || null, vinculo: f.vinculo, ...(f.grupo ? { grupo: f.grupo } : {}) }),
    onSuccess: (p) => { qc.invalidateQueries({ queryKey: ["pj"] }); copiar(p.link_portal, "Criado. Link do portal copiado: mande ao prestador para ele completar o cadastro."); onCriado(p.id); },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="sm" title="Novo prestador" description="O resto do cadastro o próprio prestador completa pelo link."
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button><Button loading={criar.isPending} disabled={f.nome.trim().length < 2} onClick={() => criar.mutate()}>Criar</Button></>}>
      <div className="space-y-3">
        <Field label="Nome completo"><Input autoFocus value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Field>
        <Field label="E-mail"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="CNPJ"><Input value={f.cnpj} onChange={(e) => setF({ ...f, cnpj: e.target.value })} /></Field>
        <Field label="Função contratada / atividade"><Input value={f.cargo} onChange={(e) => setF({ ...f, cargo: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Vínculo"><Select value={f.vinculo} onChange={(e) => setF({ ...f, vinculo: e.target.value, grupo: "" })}><option value="rotina">Estrutura (rotina)</option><option value="avulso">Avulso</option></Select></Field>
          <Field label="Grupo" hint={f.vinculo === "rotina" ? "Vazio = pela função contratada." : undefined}><Select value={f.grupo} onChange={(e) => setF({ ...f, grupo: e.target.value })}><option value="">{f.vinculo === "rotina" ? "Pelo cargo" : "Escolha"}</option>{(f.vinculo === "avulso" ? PJ.GRUPOS_AVULSO : PJ.GRUPOS_ROTINA).map((g) => <option key={g.k} value={g.k}>{g.rotulo}</option>)}</Select></Field>
        </div>
      </div>
    </Dialog>
  );
}

/* ───────── importar (JSON do Notion / planilha convertida) ───────── */

function Importar({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const [texto, setTexto] = useState("");
  const imp = useMutation({
    mutationFn: () => { let linhas: unknown; try { linhas = JSON.parse(texto); } catch { throw new Error("O conteúdo não é um JSON válido."); } return api.post<{ criados: number; atualizados: number; erros: { nome: string; erro: string }[] }>("/api/prestadores-pj/importar", { linhas: Array.isArray(linhas) ? linhas : (linhas as { linhas: unknown }).linhas }); },
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ["pj"] }); toast.success(`${r.criados} criados, ${r.atualizados} completados${r.erros.length ? `, ${r.erros.length} com erro` : ""}.`); if (r.erros.length) console.table(r.erros); else { setTexto(""); onOpenChange(false); } },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="lg" title="Importar prestadores" description="Cole o JSON exportado do Notion (lista de prestadores). Casa por página do Notion, CNPJ ou e-mail e só preenche o que está vazio aqui."
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button><Button loading={imp.isPending} disabled={!texto.trim()} onClick={() => imp.mutate()}>Importar</Button></>}>
      <Field label="Arquivo .json"><Input type="file" accept=".json,application/json" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setTexto(await f.text()); }} /></Field>
      <Textarea className="mt-3 font-mono text-xs" rows={12} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder='[{"nome":"…","cargo":"Consultor de E-commerce","area":"Operação","email":"…","cnpj":"…","telefone":"…","cep":"…","logradouro":"…","numero":"…","bairro":"…","cidade":"…","uf":"SP"}]' />
    </Dialog>
  );
}
