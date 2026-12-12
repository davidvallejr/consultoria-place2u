/** Portal de cursos (diretoria e heads): quem se cadastrou, o que vendeu, preço e página de cada curso. */
import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Copy, ExternalLink, Settings2 } from "lucide-react";
import { portalCursos as PC } from "@place2u/domain";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { dateTime, dayMonth, money, phoneBR, whatsappLink } from "@/lib/format";
import { Button, Card, Dialog, Field, Input, LoadError, PageHeader, Select, Spinner, Switch, Tabs, Textarea } from "@/components/ui";
import { Dinheiro } from "@/components/proposta/Dinheiro";
import { Tabela } from "@/components/Tabela";

interface CursoP { id: string; titulo: string; slug: string | null; portal: boolean; publicado: boolean; preco_aula_centavos: number | null; preco_curso_centavos: number | null; aulas: number; cadastros: number; link: string | null }
interface Config { ativo: boolean; dias: number; preco_aula_centavos: number; hora_centavos: number; crm_url: string | null; tem_crm_chave: boolean }
interface Geral { config: Config; link: string; pode_config: boolean; cursos: CursoP[] }
interface Aluno { id: string; nome: string; email: string; telefone: string; empresa: string; nicho: string; canais: string[]; funcionarios: string; faturamento: string; origem: Record<string, string>; gratis_ate: string; tudo_ate: string | null; ativo: boolean; crm_status: "pendente" | "enviado" | "erro"; crm_erro: string | null; ultimo_acesso: string | null; criado_em: string; curso: string | null; aulas_vistas: number; comprou: number; em_aberto: number; etapa: PC.EtapaLead; anotacao: string | null; etapa_em: string | null; etapa_por: string | null }
interface Venda { id: string; tipo: string; recado: string | null; atendida_em: string | null; criado_em: string; pago_em: string | null; nome: string; telefone: string; empresa: string; produto: string; total_centavos: number; status: string; link: string; curso: string | null }

const real = (c: number) => money(c / 100, c % 100 !== 0);
const erro = (e: unknown) => { toast.error((e as Error).message); };
const dia = (iso: string) => dayMonth(new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }));
const vale = (iso: string | null) => !!iso && Date.parse(iso) > Date.now();
const etapaTxt = (e: PC.EtapaLead) => PC.ETAPAS_LEAD.find((x) => x.id === e)!.rotulo;
const NIVEL = { quente: 3, morno: 2, frio: 1 }, COR_NIVEL = { quente: "bg-coral-600", morno: "bg-amber-500", frio: "bg-ink-soft/50" }, NIVEL_TXT = { quente: "Quente", morno: "Morno", frio: "Frio" };
const Interesse = ({ a, motivo }: { a: Aluno; motivo?: boolean }) => { const i = PC.interesseDoLead(a); return <span className="inline-flex items-center gap-2" title={i.motivo}><span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", COR_NIVEL[i.nivel])} />{NIVEL_TXT[i.nivel]}{motivo && <span className="text-ink-muted">· {i.motivo}</span>}</span>; };
/** planilha dos leads filtrados; aspas simples na frente de = + - @ para a planilha não executar texto digitado pelo lead */
function baixar(l: Aluno[]) {
  const q = (v: unknown) => { const t = String(v ?? ""); return `"${(/^[=+\-@\t\r]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`; };
  const linhas = [["Nome", "WhatsApp", "E-mail", "Empresa", "Nicho", "Vende em", "Funcionários", "Faturamento", "Curso", "Origem", "Interesse", "Motivo", "Etapa", "Aulas vistas", "Comprou (R$)", "Cadastro", "Anotação"],
    ...l.map((a) => { const i = PC.interesseDoLead(a); return [a.nome, a.telefone, a.email, a.empresa, a.nicho, a.canais.join(", "), a.funcionarios, a.faturamento, a.curso, a.origem.utm_source ?? a.origem.veio_de, NIVEL_TXT[i.nivel], i.motivo, etapaTxt(a.etapa), a.aulas_vistas, (a.comprou / 100).toFixed(2).replace(".", ","), new Date(a.criado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }), a.anotacao]; })];
  const u = URL.createObjectURL(new Blob(["\ufeff" + linhas.map((x) => x.map(q).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" })), k = document.createElement("a");
  k.href = u; k.download = `leads-portal-${new Date().toLocaleDateString("en-CA")}.csv`; k.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
}
const CRM = { pendente: "não enviado", enviado: "enviado", erro: "falhou" };
const copiar = async (t: string) => { try { await navigator.clipboard.writeText(t); toast.success("Link copiado."); } catch { toast.error("Não consegui copiar."); } };
export const portalQuery = { queryKey: ["portal-cursos", "geral"], queryFn: () => api.get<Geral>("/api/portal-cursos") };

type Filtro = "todos" | "quente" | PC.EtapaLead;
type Aba = "cadastros" | "vendas" | "cursos";
export default function PortalCursosPage() {
  const [sp, setSp] = useSearchParams(), aba = (sp.get("aba") ?? "cadastros") as Aba, qc = useQueryClient();
  const g = useQuery(portalQuery), [cfg, setCfg] = useState(false), [aluno, setAluno] = useState<string | null>(null), [filtro, setFiltro] = useState<Filtro>("todos");
  const alunos = useQuery({ queryKey: ["portal-cursos", "alunos"], queryFn: () => api.get<{ itens: Aluno[] }>("/api/portal-cursos/alunos") });
  const passa = (a: Aluno, f: Filtro) => f === "todos" || (f === "quente" ? a.ativo && !["ganho", "perdido"].includes(a.etapa) && PC.interesseDoLead(a).nivel === "quente" : a.etapa === f);
  const leads = alunos.data?.itens.filter((a) => passa(a, filtro));
  const filtros: { id: Filtro; rotulo: string }[] = [{ id: "todos", rotulo: "Todos" }, { id: "quente", rotulo: "Chamar primeiro" }, ...PC.ETAPAS_LEAD];
  const vendas = useQuery({ queryKey: ["portal-cursos", "vendas"], enabled: aba === "vendas", queryFn: () => api.get<{ itens: Venda[] }>("/api/portal-cursos/vendas") });
  const atender = useMutation({ mutationFn: (v: Venda) => api.patch(`/api/portal-cursos/vendas/${v.id}`, { atendida: !v.atendida_em }), onSuccess: () => qc.invalidateQueries({ queryKey: ["portal-cursos", "vendas"] }), onError: erro });
  const sit = (v: Venda) => (v.status !== "pago" ? "esperando pagamento" : v.tipo !== "hora" ? "pago" : v.atendida_em ? "horário combinado" : "combinar horário");
  return (
    <div className="page py-6">
      <PageHeader title="Portal de cursos" subtitle="O seller se cadastra sozinho na página pública, assiste às aulas abertas e paga as outras. Só a diretoria e os heads veem esta tela."
        actions={g.data && <><Button variant="outline" onClick={() => copiar(g.data!.link)}><Copy className="h-4 w-4" />Copiar link de cadastro</Button>{g.data.pode_config && <Button variant="ghost" onClick={() => setCfg(true)}><Settings2 className="h-4 w-4" />Configurar</Button>}</>} />
      {g.data && !g.data.config.ativo && <p className="mb-4 rounded-2xl border border-line bg-surface p-4 text-sm">O portal está desligado: a página pública e o painel do aluno não abrem.</p>}
      <Tabs<Aba> className="mb-4" value={aba} onChange={(v) => setSp({ aba: v }, { replace: true })} items={[{ value: "cadastros", label: "Leads", count: alunos.data?.itens.filter((a) => a.ativo && a.etapa === "novo").length }, { value: "vendas", label: "Vendas" }, { value: "cursos", label: "Cursos e páginas" }]} />
      {aba === "cadastros" ? (
        <>
          <div role="tablist" aria-label="Filtrar leads" className="sem-barra mb-3 flex gap-1.5">
            {filtros.map((f) => { const n = alunos.data?.itens.filter((a) => passa(a, f.id)).length ?? 0; return <button key={f.id} type="button" role="tab" aria-selected={filtro === f.id} onClick={() => setFiltro(f.id)} className={cn("shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium transition", filtro === f.id ? "border-ink bg-ink text-canvas" : "border-line bg-surface text-ink-muted hover:text-ink")}>{f.rotulo} <span className="tabular-nums opacity-70">{n}</span></button>; })}
          </div>
          <Tabela nome="Leads do portal" itens={leads} chave={(a) => a.id} texto={(a) => `${a.nome} ${a.email} ${a.telefone} ${a.empresa} ${a.nicho} ${a.canais.join(" ")} ${a.faturamento} ${a.curso ?? ""} ${a.anotacao ?? ""}`} placeholder="Buscar por nome, empresa, nicho…" aoAbrir={(a) => setAluno(a.id)} erro={alunos.error} tentar={() => alunos.refetch()} apagado={(a) => !a.ativo}
            vazio={filtro === "todos" ? "Nenhum lead ainda. Copie o link de cadastro e divulgue." : "Nenhum lead aqui."}
            filtros={!!leads?.length && <Button variant="outline" className="h-12" onClick={() => baixar(leads)}>Baixar planilha</Button>}
            colunas={[
              { t: "Nome", v: (a) => <>{a.nome}<span className="block text-xs font-normal text-ink-muted">{a.empresa}</span></>, ord: (a) => a.nome },
              { t: "Interesse", v: (a) => <Interesse a={a} />, ord: (a) => NIVEL[PC.interesseDoLead(a).nivel] }, { t: "Etapa", v: (a) => etapaTxt(a.etapa), ord: (a) => PC.ETAPAS_LEAD.findIndex((e) => e.id === a.etapa), a: "sm" },
              { t: "Faturamento", v: (a) => a.faturamento, ord: (a) => PC.FATURAMENTO_LEAD.indexOf(a.faturamento as never), a: "md" }, { t: "Curso", v: (a) => <span className="line-clamp-1">{a.curso ?? "Página geral"}</span>, ord: (a) => a.curso, a: "lg" },
              { t: "Comprou", v: (a) => (a.comprou ? real(a.comprou) : "—"), ord: (a) => a.comprou, a: "md", direita: true }, { t: "Chegou", v: (a) => dia(a.criado_em), ord: (a) => a.criado_em },
            ]}
            acoes={(a) => <a className="px-2 text-sm font-semibold underline" target="_blank" rel="noreferrer" href={whatsappLink(a.telefone, `Olá, ${a.nome.split(" ")[0]}! Aqui é da Place2u. Vi que você começou ${a.curso ? `o curso ${a.curso}` : "os nossos cursos"}.`) ?? undefined}>WhatsApp</a>} />
        </>
      ) : aba === "vendas" ? (
        <Tabela nome="Vendas do portal" itens={vendas.data?.itens} chave={(v) => v.id} texto={(v) => `${v.nome} ${v.empresa} ${v.produto} ${sit(v)}`} placeholder="Buscar por pessoa ou item" erro={vendas.error} tentar={() => vendas.refetch()} vazio="Nenhuma venda ainda."
          colunas={[
            { t: "Item", v: (v) => <>{v.produto}{v.recado && <span className="block max-w-md text-xs font-normal text-ink-muted">{v.recado}</span>}</>, ord: (v) => v.produto }, { t: "Quem", v: (v) => v.nome, ord: (v) => v.nome },
            { t: "Valor", v: (v) => real(v.total_centavos), ord: (v) => v.total_centavos, direita: true }, { t: "Data", v: (v) => dia(v.pago_em ?? v.criado_em), ord: (v) => v.pago_em ?? v.criado_em, a: "sm" }, { t: "Situação", v: sit, ord: sit, a: "sm", className: "text-ink-muted" },
          ]}
          acoes={(v) => (v.tipo === "hora" && v.status === "pago" ? <><a className="px-2 text-sm font-semibold underline" target="_blank" rel="noreferrer" href={whatsappLink(v.telefone, `Olá, ${v.nome.split(" ")[0]}! Aqui é da Place2u. Vamos combinar a sua consultoria?`) ?? undefined}>WhatsApp</a><Button size="sm" variant="outline" onClick={() => atender.mutate(v)}>{v.atendida_em ? "Reabrir" : "Já combinei"}</Button></> : null)} />
      ) : (
        <Tabela nome="Cursos do portal" itens={g.data?.cursos} chave={(k) => k.id} texto={(k) => k.titulo} placeholder="Buscar curso" link={(k) => `/portal-cursos/${k.id}`} erro={g.error} tentar={() => g.refetch()}
          colunas={[
            { t: "Curso", v: (k) => k.titulo, ord: (k) => k.titulo }, { t: "Aulas", v: (k) => k.aulas, ord: (k) => k.aulas, a: "md", direita: true },
            { t: "Preço por aula", v: (k) => real(k.preco_aula_centavos ?? g.data!.config.preco_aula_centavos), ord: (k) => k.preco_aula_centavos ?? g.data!.config.preco_aula_centavos, a: "sm", direita: true },
            { t: "Cadastros", v: (k) => k.cadastros, ord: (k) => k.cadastros, a: "sm", direita: true }, { t: "Portal", v: (k) => (k.link ? "no ar" : k.portal ? "curso em rascunho" : "fora"), ord: (k) => (k.link ? 0 : 1), className: "text-ink-muted" },
          ]}
          acoes={(k) => (k.link ? <Button size="sm" variant="ghost" onClick={() => copiar(k.link!)}>Copiar link</Button> : null)} />
      )}
      {g.data && <ConfigDialog aberto={cfg} c={g.data.config} onClose={() => setCfg(false)} />}
      <AlunoDialog a={alunos.data?.itens.find((x) => x.id === aluno) ?? null} temCrm={!!g.data?.config.crm_url} onClose={() => setAluno(null)} />
    </div>
  );
}

function AlunoDialog({ a, temCrm, onClose }: { a: Aluno | null; temCrm: boolean; onClose: () => void }) {
  const qc = useQueryClient(), inval = () => void qc.invalidateQueries({ queryKey: ["portal-cursos", "alunos"] });
  const liberar = useMutation({ mutationFn: (b: { o_que: "teste" | "tudo"; dias: number }) => api.post(`/api/portal-cursos/alunos/${a!.id}/liberar`, b), onSuccess: () => { toast.success("Acesso atualizado."); inval(); }, onError: erro });
  const salvar = useMutation({ mutationFn: (b: { etapa?: PC.EtapaLead; anotacao?: string | null }) => api.patch(`/api/portal-cursos/alunos/${a!.id}`, b), onSuccess: () => { toast.success("Salvo."); inval(); }, onError: erro });
  const [nota, setNota] = useState("");
  useEffect(() => { setNota(a?.anotacao ?? ""); }, [a?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const crm = useMutation({ mutationFn: () => api.post(`/api/portal-cursos/alunos/${a!.id}/crm`), onSuccess: () => toast.success("Enviado ao CRM."), onError: erro, onSettled: inval });
  const ativo = useMutation({ mutationFn: () => api.patch(`/api/portal-cursos/alunos/${a!.id}`, { ativo: !a!.ativo }), onSuccess: inval, onError: erro });
  const linha = (r: string, v: React.ReactNode) => <div className="flex justify-between gap-4 border-b border-line py-2 last:border-0"><dt className="shrink-0 text-ink-muted">{r}</dt><dd className="min-w-0 break-words text-right font-medium">{v}</dd></div>;
  const utm = a ? Object.entries(a.origem).map(([k, v]) => `${k.replace("utm_", "")}: ${v}`).join(" · ") : "";
  return (
    <Dialog open={!!a} onOpenChange={(o) => !o && onClose()} title={a?.nome ?? ""} description={a ? `${a.empresa} · ${a.nicho}` : undefined}
      footer={a && <><Button variant="ghost" loading={ativo.isPending} onClick={() => ativo.mutate()}>{a.ativo ? "Bloquear acesso" : "Reativar acesso"}</Button><a href={whatsappLink(a.telefone) ?? undefined} target="_blank" rel="noreferrer"><Button>WhatsApp</Button></a></>}>
      {a && <div className="space-y-5">
        <p className="text-sm"><Interesse a={a} motivo /></p>
        <Field label="Etapa" hint={a.etapa_por && a.etapa_em ? `${a.etapa_por}, ${dateTime(a.etapa_em)}` : undefined}><Select value={a.etapa} disabled={salvar.isPending} onChange={(e) => salvar.mutate({ etapa: e.target.value as PC.EtapaLead })}>{PC.ETAPAS_LEAD.map((e) => <option key={e.id} value={e.id}>{e.rotulo}</option>)}</Select></Field>
        <Field label="Anotação"><Textarea value={nota} maxLength={2000} placeholder="O que combinou com a pessoa" onChange={(e) => setNota(e.target.value)} onBlur={() => { if (nota.trim() !== (a.anotacao ?? "")) salvar.mutate({ anotacao: nota.trim() || null }); }} /></Field>
        <dl className="text-sm">
          {linha("WhatsApp", phoneBR(a.telefone))}{linha("E-mail", a.email)}{linha("Vende em", a.canais.join(", "))}{linha("Funcionários", a.funcionarios)}{linha("Faturamento", a.faturamento)}
          {linha("Veio de", [a.curso ?? "página geral", utm].filter(Boolean).join(" · "))}{linha("Último acesso", a.ultimo_acesso ? dateTime(a.ultimo_acesso) : "—")}
          {linha("CRM", <>{CRM[a.crm_status]}{a.crm_erro && ` (${a.crm_erro})`}{temCrm && a.crm_status !== "enviado" && <button type="button" onClick={() => crm.mutate()} disabled={crm.isPending} className="ml-2 underline">enviar agora</button>}</>)}
        </dl>
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm">Aulas abertas: {vale(a.gratis_ate) ? `até ${dia(a.gratis_ate)}` : "terminou"}</span><Button size="sm" variant="outline" disabled={liberar.isPending} onClick={() => liberar.mutate({ o_que: "teste", dias: 7 })}>+ 7 dias</Button></div>
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm">Todas as aulas: {vale(a.tudo_ate) ? `até ${dia(a.tudo_ate!)}` : "não"}</span><span className="flex gap-1.5">{vale(a.tudo_ate) && <Button size="sm" variant="ghost" disabled={liberar.isPending} onClick={() => liberar.mutate({ o_que: "tudo", dias: 0 })}>Encerrar</Button>}<Button size="sm" variant="outline" disabled={liberar.isPending} onClick={() => liberar.mutate({ o_que: "tudo", dias: 7 })}>Liberar 7 dias</Button></span></div>
        </div>
      </div>}
    </Dialog>
  );
}

function ConfigDialog({ aberto, c, onClose }: { aberto: boolean; c: Config; onClose: () => void }) {
  const qc = useQueryClient(), [f, setF] = useState(c), [chave, setChave] = useState("");
  useEffect(() => { if (aberto) { setF(c); setChave(""); } }, [aberto]); // eslint-disable-line react-hooks/exhaustive-deps
  const salvar = useMutation({ mutationFn: () => api.put("/api/portal-cursos/config", { ativo: f.ativo, dias: f.dias, preco_aula_centavos: f.preco_aula_centavos, hora_centavos: f.hora_centavos, crm_url: f.crm_url?.trim() || null, ...(chave.trim() ? { crm_chave: chave.trim() } : {}) }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ["portal-cursos"] }); toast.success("Configuração salva."); onClose(); }, onError: erro });
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onClose()} title="Configurar portal" footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={salvar.isPending} onClick={() => salvar.mutate()}>Salvar</Button></>}>
      <div className="space-y-4">
        <Switch checked={f.ativo} onChange={(v) => setF({ ...f, ativo: v })} label="Portal no ar" />
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Dias de aulas abertas"><Input type="number" min={1} max={90} value={f.dias || ""} onChange={(e) => setF({ ...f, dias: Number(e.target.value) })} /></Field>
          <Field label="Preço por aula (R$)"><Dinheiro valor={f.preco_aula_centavos} onChange={(v) => setF({ ...f, preco_aula_centavos: v })} /></Field>
          <Field label="Hora de consultoria (R$)"><Dinheiro valor={f.hora_centavos} onChange={(v) => setF({ ...f, hora_centavos: v })} /></Field>
        </div>
        <Field label="Endereço do CRM que recebe o cadastro" hint="Cada cadastro novo é enviado na hora. Ao salvar, os que já chegaram vão também (menos os bloqueados)."><Input type="url" placeholder="https://" value={f.crm_url ?? ""} onChange={(e) => setF({ ...f, crm_url: e.target.value })} /></Field>
        <Field label="Chave do CRM" hint={c.tem_crm_chave ? "Já tem uma chave salva. Preencha só para trocar." : undefined}><Input type="password" autoComplete="off" value={chave} onChange={(e) => setChave(e.target.value)} /></Field>
      </div>
    </Dialog>
  );
}

/* ═══════════════ Um curso: preço e página de divulgação (prévia ao lado, como no gerador de proposta) ═══════════════ */
interface CursoUm { id: string; titulo: string; portal: boolean; publicado: boolean; slug: string | null; preco_aula_centavos: number | null; preco_curso_centavos: number | null; preco_padrao_centavos: number; link: string | null; pagina: PC.DadosPagina }
const linhas = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
export function PortalCursoPage() {
  const { id = "" } = useParams(), qc = useQueryClient();
  const q = useQuery({ queryKey: ["portal-cursos", "curso", id], queryFn: () => api.get<CursoUm>(`/api/portal-cursos/cursos/${id}`), refetchOnWindowFocus: false });
  const [t, setT] = useState<PC.TextosPagina>({}), [aprende, setAprende] = useState(""), [para, setPara] = useState(""), [aula, setAula] = useState(0), [inteiro, setInteiro] = useState(0);
  useEffect(() => { const k = q.data; if (!k) return; setT(k.pagina.textos); setAprende((k.pagina.textos.aprende ?? []).join("\n")); setPara((k.pagina.textos.para_quem ?? []).join("\n")); setAula(k.preco_aula_centavos ?? 0); setInteiro(k.preco_curso_centavos ?? 0); }, [q.data?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const textos = { ...t, aprende: linhas(aprende), para_quem: linhas(para) };
  const html = useMemo(() => (q.data ? PC.renderPaginaCurso({ ...q.data.pagina, textos, preco_aula_centavos: aula || q.data.preco_padrao_centavos, curso: { ...q.data.pagina.curso, preco_curso_centavos: inteiro || null } }) : ""), [q.data, t, aprende, para, aula, inteiro]); // eslint-disable-line react-hooks/exhaustive-deps
  const patch = useMutation({ mutationFn: (b: Record<string, unknown>) => api.patch(`/api/portal-cursos/cursos/${id}`, b), onSuccess: () => { toast.success("Salvo."); void qc.invalidateQueries({ queryKey: ["portal-cursos"] }); }, onError: erro });
  const k = q.data;
  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!k) return <div className="flex h-[40vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  return (
    <div className="page py-6">
      <Link to="/portal-cursos?aba=cursos" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink"><ArrowLeft className="h-4 w-4" />Cursos e páginas</Link>
      <PageHeader title={k.titulo} actions={<>{k.link && <><Button variant="outline" onClick={() => copiar(k.link!)}><Copy className="h-4 w-4" />Copiar link</Button><a href={k.link} target="_blank" rel="noreferrer"><Button variant="ghost"><ExternalLink className="h-4 w-4" />Abrir</Button></a></>}<Button loading={patch.isPending} onClick={() => patch.mutate({ preco_aula_centavos: aula || null, preco_curso_centavos: inteiro || null, pagina: textos })}>Salvar</Button></>} />
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-4">
          <Card className="space-y-4 p-5">
            <Switch checked={k.portal} onChange={(v) => patch.mutate({ portal: v })} label="No portal" description={k.publicado ? undefined : "O curso ainda é rascunho. Publique em Aulas e cursos para a página abrir."} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Preço por aula (R$)" hint={`Vazio = ${real(k.preco_padrao_centavos)}, o padrão.`}><Dinheiro valor={aula} onChange={setAula} /></Field>
              <Field label="Curso inteiro (R$)" hint="Vazio = vende só por aula."><Dinheiro valor={inteiro} onChange={setInteiro} /></Field>
            </div>
            <Link to={`/cursos/${k.id}`} className="inline-block text-sm font-semibold underline">Escolher quais aulas são abertas ou pagas</Link>
          </Card>
          <Card className="space-y-3 p-5">
            <Field label="Chamada" hint="Entre *asteriscos* fica laranja."><Input maxLength={160} placeholder={k.titulo} value={t.titulo ?? ""} onChange={(e) => setT({ ...t, titulo: e.target.value })} /></Field>
            <Field label="Abertura"><Textarea maxLength={1200} placeholder={k.pagina.curso.descricao ?? ""} value={t.abertura ?? ""} onChange={(e) => setT({ ...t, abertura: e.target.value })} /></Field>
            <Field label="O que aprende (um por linha)"><Textarea value={aprende} onChange={(e) => setAprende(e.target.value)} /></Field>
            <Field label="Para quem é (um por linha)"><Textarea value={para} onChange={(e) => setPara(e.target.value)} /></Field>
            <Field label="Texto do botão"><Input maxLength={40} placeholder="Começar grátis" value={t.botao ?? ""} onChange={(e) => setT({ ...t, botao: e.target.value })} /></Field>
            <Switch checked={t.cases !== false} onChange={(v) => setT({ ...t, cases: v })} label="Mostrar resultados de clientes" description="Cita clientes pelo nome. Desligue para tirar deste curso." />
          </Card>
        </div>
        <iframe title="Prévia da página" srcDoc={html} sandbox="" className="h-[75vh] w-full rounded-2xl border border-line bg-canvas lg:sticky lg:top-24" />
      </div>
    </div>
  );
}
