/**
 * /prestadores — Prestadores PJ (gestão).
 *  Estrutura de rotina (consultores, analistas, comercial, marketing, financeiro…) × banco de avulsos (projeto, suporte, criativo…),
 *  pendências do cadastro, certificado (emissão automática), link do portal e ficha completa com a linha do tempo.
 */
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, FileUp, Link2, Plus, Search, UserCheck, UserPlus, Users } from "lucide-react";
import { api } from "@/lib/api";
import { Badge, Button, Dialog, Empty, Field, Input, LoadError, PageHeader, Select, Spinner, Tabs, Textarea } from "@/components/ui";
import { CERTIFICADO, FISCAL, APROVACAO, PIX_TIPOS, PJ, REGIMES, TOM, centavosDe, reais, type ClienteCarteira, type Evento, type Nota, type Pessoa, type Prestador, type Sugestao } from "@/lib/prestadores";

type Aba = "rotina" | "avulso" | "pendente" | "inativo";
const copiar = (t: string, msg = "Link copiado.") => navigator.clipboard.writeText(t).then(() => toast.success(msg), () => toast.error("Não deu para copiar."));

export default function PrestadoresPage() {
  const q = useQuery({ queryKey: ["pj"], queryFn: () => api.get<{ items: Prestador[]; autocadastro: string | null }>("/api/prestadores-pj") });
  const [aba, setAba] = useState<Aba>("rotina");
  const [busca, setBusca] = useState("");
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
  const filtrados = useMemo(() => { const t = busca.trim().toLowerCase(); return daAba(aba).filter((p) => !t || `${p.nome} ${p.cargo ?? ""} ${p.cnpj ?? ""} ${p.email ?? ""}`.toLowerCase().includes(t)); }, [itens, aba, busca]); // eslint-disable-line react-hooks/exhaustive-deps
  const grupos = (aba === "avulso" ? PJ.GRUPOS_AVULSO : aba === "rotina" ? PJ.GRUPOS_ROTINA : PJ.GRUPOS).map((g) => ({ ...g, itens: filtrados.filter((p) => p.grupo === g.k) })).filter((g) => g.itens.length);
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
            <div className="relative ml-auto w-full sm:w-72"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" /><Input className="pl-9" placeholder="Nome, cargo, CNPJ ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
          </div>
          <p className="mb-4 text-sm text-ink-muted">{prontos} de {itens.filter((p) => p.status === "ativo").length} ativos com cadastro completo para nota fiscal.</p>
          {!grupos.length ? <Empty icon={UserPlus} title={busca ? "Ninguém com esse filtro." : "Ninguém aqui ainda."}>{!busca && aba === "rotina" ? "Importe do Notion ou cadastre o primeiro prestador." : null}</Empty> : grupos.map((g) => (
            <section key={g.k} className="mb-6">
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-soft">{g.rotulo} · {g.itens.length}</h2>
              <ul className="card divide-y divide-line">
                {g.itens.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 px-5 py-3">
                    <button className="min-w-0 flex-1 text-left" onClick={() => setAberto(p.id)}>
                      <span className="block truncate font-semibold">{p.nome}</span>
                      <span className="block truncate text-xs text-ink-muted">{p.cargo ?? "sem função"}{p.cnpj ? ` · ${PJ.formatarCNPJ(p.cnpj)}` : " · sem CNPJ"}{p.ultima_nota ? ` · última nota ${PJ.rotuloCompetencia(p.ultima_nota)}` : ""}</span>
                    </button>
                    {p.especialista_id ? <span title={`No painel: ${p.pessoa_nome ?? ""}`}><Badge tone={TOM.neutro}><Users className="mr-1 inline h-3 w-3" />{p.clientes_ativos ?? 0} cliente{p.clientes_ativos === 1 ? "" : "s"}</Badge></span> : <Badge tone={TOM.neutro}>fora do painel</Badge>}
                    {p.pendencias.length ? <Badge tone={TOM.alerta}>falta {p.pendencias.length === 1 ? p.pendencias[0] : `${p.pendencias.length} campos`}</Badge> : <Badge tone={TOM.ok}>cadastro ok</Badge>}
                    <Badge tone={CERTIFICADO[p.certificado_status][1]}>{CERTIFICADO[p.certificado_status][0]}</Badge>
                    <Button size="sm" variant="ghost" title="Copiar link do portal do prestador" onClick={() => copiar(p.link_portal)}><Copy className="h-4 w-4" /></Button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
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
  const q = useQuery({ queryKey: ["pj", id], queryFn: () => api.get<{ prestador: Prestador; pessoa: { id: string; nome: string; cargo: string | null; email: string | null } | null; carteira: ClienteCarteira[]; valor_mes: { valor: number; clientes: number }; notas: Nota[]; sugestoes: Sugestao[]; eventos: Evento[] }>(`/api/prestadores-pj/${id}`) });
  const pessoas = useQuery({ queryKey: ["pj-pessoas"], queryFn: () => api.get<Pessoa[]>("/api/prestadores-pj/pessoas") });
  const [ed, setEd] = useState<Record<string, unknown>>({});
  const [aba, setAba] = useState<"dados" | "notas" | "historico">("dados");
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
          <Tabs className="mb-4" value={aba} onChange={setAba} items={[{ value: "dados", label: "Cadastro" }, { value: "notas", label: "Notas", count: q.data!.notas.length }, { value: "historico", label: "Linha do tempo" }]} />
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
