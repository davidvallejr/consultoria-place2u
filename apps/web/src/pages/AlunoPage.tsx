/**
 * Portal de cursos, o lado do aluno (seller que se cadastrou sozinho em /aulas). Login próprio, fora do painel da equipe.
 *   /aluno/entrar      entrar e criar nova senha
 *   /aluno             meus cursos, todos os cursos, tarefas, consultoria e compras
 *   /aluno/curso/:id   a aula; a bloqueada abre o pagamento por cima e libera sozinha quando o Pix ou o cartão é aprovado
 */
import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Check, ChevronRight, Circle, Lock, Trash2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { dayMonth, diffDays, money, plural, todayISO } from "@/lib/format";
import { Button, Field, Input, LoadError, Select, Spinner, Tabs, Textarea } from "@/components/ui";
import { ClienteShell } from "@/components/ClienteShell";
import { MidiaView, type Midia } from "@/components/PlanoAcao";
import { BlocosView, type Bloco } from "@/components/TarefaPagina";
import { CheckoutPlacePay, type VisaoPP } from "@/components/placepay/Checkout";
import { Tabela } from "@/components/Tabela";

interface Eu { nome: string; email: string; empresa: string; gratis_ate: string; tudo_ate: string | null; hora_centavos: number }
interface CursoLista { id: string; titulo: string; descricao: string | null; capa_url: string | null; meu: boolean; aulas: number; liberadas: number; progresso: { feitas: number; total: number; pct: number; proxima: string | null } }
interface AulaItem { id: string; titulo: string; concluida: boolean; liberada: boolean; aberta: boolean; preco_centavos: number }
interface Curso { id: string; titulo: string; descricao: string | null; meu: boolean; comprado: boolean; preco_curso_centavos: number | null; progresso: CursoLista["progresso"]; modulos: { id: string; titulo: string; aulas: AulaItem[] }[] }
interface Aula extends AulaItem { bloqueada: boolean; descricao?: string | null; blocos?: Bloco[]; passos?: string[]; midias?: Midia[] }
interface Compra { id: string; tipo: string; curso_id: string | null; aula_id: string | null; produto: string; total_centavos: number; status: string; token: string; criado_em: string; pago_em: string | null; atendida_em: string | null }
interface Tarefa { id: string; titulo: string; prazo: string | null; feita_em: string | null }

const real = (c: number) => money(c / 100, c % 100 !== 0);
const dia = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const erro = (e: unknown) => { toast.error((e as Error).message); };
const useEu = () => useQuery({ queryKey: ["aluno", "eu"], queryFn: () => api.get<Eu>("/api/aluno/eu"), retry: false });

/** até quando as aulas abertas valem, em uma linha */
function prazo(eu: Eu) {
  const ate = (iso: string | null) => (iso && Date.parse(iso) > Date.now() ? diffDays(todayISO(), dia(iso)) : null);
  const tudo = ate(eu.tudo_ate), teste = ate(eu.gratis_ate);
  const dias = (n: number) => (n === 0 ? "só até hoje" : `por mais ${plural(n, "dia", "dias")}`);
  return tudo != null ? `Todas as aulas liberadas ${dias(tudo)}` : teste != null ? `Aulas abertas liberadas ${dias(teste)}` : "O período das aulas abertas terminou";
}

/** exige o login do aluno; sem ele, vai para a entrada e volta para a mesma página */
function Casca({ children, voltar }: { children: (eu: Eu) => React.ReactNode; voltar?: boolean }) {
  const eu = useEu();
  if (eu.error instanceof ApiError && eu.error.status === 401) return <Navigate to={`/aluno/entrar?volta=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  const sair = async () => { await api.post("/api/aluno/sair").catch(() => {}); location.href = "/aluno/entrar"; };
  return (
    <ClienteShell acoes={voltar ? <Link to="/aluno" className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink"><ArrowLeft className="h-4 w-4" />Meus cursos</Link> : <button type="button" onClick={sair} className="text-sm font-medium text-ink-muted hover:text-ink">Sair</button>}>
      {eu.error ? <LoadError error={eu.error} retry={() => eu.refetch()} /> : !eu.data ? <div className="flex h-60 items-center justify-center"><Spinner className="h-7 w-7" /></div> : children(eu.data)}
    </ClienteShell>
  );
}

/** o checkout do PlacePay por cima da tela; aprovou, recarrega tudo do aluno */
function Pagamento({ token, onClose }: { token: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["pp", token], enabled: !!token, queryFn: () => api.get<VisaoPP>(`/api/public/placepay/p/${token}`) });
  const pago = !!token && q.data?.status === "pago";
  useEffect(() => { if (!pago) return; void qc.invalidateQueries({ queryKey: ["aluno"] }); toast.success("Pagamento aprovado. Já está liberado."); const t = setTimeout(onClose, 2500); return () => clearTimeout(t); }, [pago]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!token) return; const f = (e: KeyboardEvent) => e.key === "Escape" && onClose(); addEventListener("keydown", f); return () => removeEventListener("keydown", f); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!token) return null;
  return <div role="dialog" aria-modal="true" aria-label="Pagamento" className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm"><CheckoutPlacePay token={token} naCall onFechar={onClose} /></div>;
}
function useComprar() {
  const [token, setToken] = useState<string | null>(null);
  const m = useMutation({ mutationFn: (b: Record<string, unknown>) => api.post<{ token: string }>("/api/aluno/comprar", b), onSuccess: (r) => setToken(r.token), onError: erro });
  return { comprar: m.mutate, abrindo: m.isPending, abrir: setToken, tela: <Pagamento token={token} onClose={() => setToken(null)} /> };
}

/* ═══════════════ Entrar ═══════════════ */
export function AlunoEntrarPage() {
  const nav = useNavigate(), qc = useQueryClient(), [sp] = useSearchParams();
  const [modo, setModo] = useState<"entrar" | "pedir" | "codigo">("entrar");
  const [f, setF] = useState({ email: "", senha: "", codigo: "" });
  const volta = sp.get("volta") ?? "", destino = /^\/aluno(\/(?!\/)|$)/.test(volta) ? volta : "/aluno";
  const m = useMutation({
    mutationFn: () => modo === "entrar" ? api.post("/api/aluno/entrar", { email: f.email, senha: f.senha }) : modo === "pedir" ? api.post("/api/aluno/recuperar", { email: f.email }) : api.post("/api/aluno/nova-senha", { email: f.email, codigo: f.codigo, senha: f.senha }),
    onSuccess: async () => { if (modo === "pedir") { setModo("codigo"); setF({ ...f, senha: "", codigo: "" }); toast.success("Se este e-mail tem cadastro, o código chega no seu WhatsApp ou e-mail."); return; } qc.removeQueries({ queryKey: ["aluno"] }); nav(destino, { replace: true }); },
    onError: erro,
  });
  const ok = f.email.includes("@") && (modo === "pedir" || f.senha.length >= (modo === "codigo" ? 8 : 1)) && (modo !== "codigo" || f.codigo.length >= 6);
  return (
    <ClienteShell estreito>
      <form className="mx-auto max-w-sm space-y-4" onSubmit={(e) => { e.preventDefault(); if (ok) m.mutate(); }}>
        <h1 className="text-3xl font-semibold">{modo === "entrar" ? "Entrar nos cursos" : "Criar nova senha"}</h1>
        <Field label="E-mail"><Input type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} disabled={modo === "codigo"} autoFocus /></Field>
        {modo === "codigo" && <Field label="Código de 6 números"><Input inputMode="numeric" autoComplete="one-time-code" value={f.codigo} onChange={(e) => setF({ ...f, codigo: e.target.value })} /></Field>}
        {modo !== "pedir" && <Field label={modo === "codigo" ? "Nova senha (8 caracteres ou mais)" : "Senha"}><Input type="password" autoComplete={modo === "codigo" ? "new-password" : "current-password"} value={f.senha} onChange={(e) => setF({ ...f, senha: e.target.value })} /></Field>}
        <Button type="submit" className="w-full" disabled={!ok} loading={m.isPending}>{modo === "entrar" ? "Entrar" : modo === "pedir" ? "Receber código" : "Salvar e entrar"}</Button>
        <div className="flex justify-between text-sm">
          <button type="button" className="font-medium text-ink-muted underline hover:text-ink" onClick={() => setModo(modo === "entrar" ? "pedir" : "entrar")}>{modo === "entrar" ? "Esqueci a senha" : "Voltar"}</button>
          <a href="/aulas#cadastro" className="font-medium underline">Criar acesso</a>
        </div>
      </form>
    </ClienteShell>
  );
}

/* ═══════════════ Painel ═══════════════ */
type Aba = "meus" | "todos" | "tarefas" | "consultoria" | "compras";
export default function AlunoPage() { return <Casca>{(eu) => <Painel eu={eu} />}</Casca>; }
function Painel({ eu }: { eu: Eu }) {
  const [sp, setSp] = useSearchParams(), nav = useNavigate(), qc = useQueryClient();
  const q = useQuery({ queryKey: ["aluno", "cursos"], queryFn: () => api.get<{ itens: CursoLista[] }>("/api/aluno/cursos") });
  const marcar = useMutation({ mutationFn: (k: CursoLista) => api.put(`/api/aluno/cursos/${k.id}`, { meu: !k.meu }), onSuccess: (_r, k) => { void qc.invalidateQueries({ queryKey: ["aluno", "cursos"] }); toast.success(k.meu ? "Curso tirado da sua lista." : "Curso adicionado aos seus."); }, onError: erro });
  const meus = q.data?.itens.filter((k) => k.meu), aba = (sp.get("aba") ?? (meus && !meus.length ? "todos" : "meus")) as Aba;
  const cont = meus?.filter((k) => k.progresso.feitas > 0 && k.progresso.proxima).sort((a, b) => b.progresso.pct - a.progresso.pct)[0];
  const lista = (itens: CursoLista[] | undefined, vazio: string) => (
    <Tabela nome="Cursos" itens={itens} chave={(k) => k.id} texto={(k) => `${k.titulo} ${k.descricao ?? ""}`} placeholder="Buscar curso" link={(k) => `/aluno/curso/${k.id}`} erro={q.error} tentar={() => q.refetch()} vazio={vazio}
      colunas={[
        { t: "Curso", v: (k) => k.titulo, ord: (k) => k.titulo },
        { t: "Aulas liberadas", v: (k) => `${k.liberadas} de ${k.aulas}`, ord: (k) => k.liberadas, a: "sm", direita: true },
        { t: "Progresso", v: (k) => `${k.progresso.pct}%`, ord: (k) => k.progresso.pct, direita: true },
      ]}
      acoes={(k) => <Button size="sm" variant={k.meu ? "ghost" : "outline"} disabled={marcar.isPending} onClick={() => marcar.mutate(k)}>{k.meu ? "Tirar" : "Adicionar"}</Button>} />
  );
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl font-semibold sm:text-4xl">Olá, {eu.nome.split(" ")[0]}.</h1><p className="mt-1 text-ink-muted">{prazo(eu)}.</p></div>
        {cont && <Button onClick={() => nav(`/aluno/curso/${cont.id}`)}>Continuar {cont.titulo.length > 28 ? "o curso" : cont.titulo}<ChevronRight className="h-4 w-4" /></Button>}
      </div>
      <Tabs<Aba> value={aba} onChange={(v) => setSp({ aba: v }, { replace: true })} items={[{ value: "meus", label: "Meus cursos" }, { value: "todos", label: "Todos os cursos" }, { value: "tarefas", label: "Tarefas" }, { value: "consultoria", label: "Consultoria" }, { value: "compras", label: "Compras" }]} />
      {aba === "meus" ? lista(meus, "Sua lista está vazia. Escolha em “Todos os cursos”.") : aba === "todos" ? lista(q.data?.itens, "Nenhum curso no ar ainda.") : aba === "tarefas" ? <Tarefas /> : aba === "consultoria" ? <Consultoria eu={eu} /> : <Compras />}
    </div>
  );
}

function Tarefas() {
  const qc = useQueryClient(), [titulo, setTitulo] = useState(""), [prazo, setPrazo] = useState("");
  const q = useQuery({ queryKey: ["aluno", "tarefas"], queryFn: () => api.get<{ itens: Tarefa[] }>("/api/aluno/tarefas") });
  const inval = () => void qc.invalidateQueries({ queryKey: ["aluno", "tarefas"] });
  const criar = useMutation({ mutationFn: () => api.post("/api/aluno/tarefas", { titulo, prazo: prazo || null }), onSuccess: () => { setTitulo(""); setPrazo(""); inval(); }, onError: erro });
  const feita = useMutation({ mutationFn: (t: Tarefa) => api.patch(`/api/aluno/tarefas/${t.id}`, { feita: !t.feita_em }), onSuccess: inval, onError: erro });
  const apagar = useMutation({ mutationFn: (id: string) => api.del(`/api/aluno/tarefas/${id}`), onSuccess: inval, onError: erro });
  return (
    <div className="space-y-4">
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (titulo.trim()) criar.mutate(); }}>
        <Input aria-label="Nova tarefa" placeholder="O que você precisa fazer?" value={titulo} maxLength={200} onChange={(e) => setTitulo(e.target.value)} className="min-w-0 flex-1 basis-60" />
        <Input aria-label="Prazo" type="date" value={prazo} onChange={(e) => setPrazo(e.target.value)} className="w-44" />
        <Button type="submit" loading={criar.isPending} disabled={!titulo.trim()}>Adicionar</Button>
      </form>
      <Tabela nome="Tarefas" itens={q.data?.itens} chave={(t) => t.id} erro={q.error} tentar={() => q.refetch()} vazio="Nenhuma tarefa ainda." apagado={(t) => !!t.feita_em}
        colunas={[
          { t: "Tarefa", v: (t) => <label className="flex cursor-pointer items-center gap-3"><input type="checkbox" checked={!!t.feita_em} onChange={() => feita.mutate(t)} className="h-5 w-5 shrink-0 accent-[var(--escola)]" /><span className={cn(t.feita_em && "line-through")}>{t.titulo}</span></label>, ord: (t) => t.titulo },
          { t: "Prazo", v: (t) => (t.prazo ? <span className={cn(!t.feita_em && t.prazo < todayISO() && "font-semibold text-coral-600")}>{dayMonth(t.prazo)}</span> : "—"), ord: (t) => t.prazo },
        ]}
        acoes={(t) => <button type="button" aria-label={`Apagar ${t.titulo}`} onClick={() => apagar.mutate(t.id)} className="rounded-full p-2 text-ink-soft hover:bg-canvas hover:text-ink"><Trash2 className="h-4 w-4" /></button>} />
    </div>
  );
}

function Consultoria({ eu }: { eu: Eu }) {
  const [horas, setHoras] = useState(1), [recado, setRecado] = useState("");
  const c = useComprar();
  return (
    <div className="max-w-lg space-y-4">
      <div><h2 className="text-2xl font-semibold">Uma hora com um consultor da Place2u</h2><p className="mt-1 text-ink-muted">{real(eu.hora_centavos)} por hora, por vídeo. Depois do pagamento, a equipe fala com você no WhatsApp para combinar o horário.</p></div>
      <Field label="Horas"><Select value={horas} onChange={(e) => setHoras(Number(e.target.value))}>{[1, 2, 3, 4, 5, 10].map((n) => <option key={n} value={n}>{plural(n, "hora", "horas")} · {real(n * eu.hora_centavos)}</option>)}</Select></Field>
      <Field label="O que você quer resolver?"><Textarea value={recado} maxLength={1000} onChange={(e) => setRecado(e.target.value)} /></Field>
      <Button loading={c.abrindo} onClick={() => c.comprar({ tipo: "hora", horas, recado: recado.trim() || null })}>Pagar {real(horas * eu.hora_centavos)}</Button>
      {c.tela}
    </div>
  );
}

function Compras() {
  const q = useQuery({ queryKey: ["aluno", "compras"], queryFn: () => api.get<{ itens: Compra[] }>("/api/aluno/compras") }), c = useComprar();
  const situacao = (x: Compra) => (x.status !== "pago" ? "esperando pagamento" : x.tipo !== "hora" ? "liberado" : x.atendida_em ? "horário combinado" : "pago, vamos combinar o horário");
  return <>
    <Tabela nome="Compras" itens={q.data?.itens} chave={(x) => x.id} texto={(x) => x.produto} placeholder="Buscar compra" erro={q.error} tentar={() => q.refetch()} vazio="Você ainda não comprou nada."
      colunas={[
        { t: "Item", v: (x) => x.produto, ord: (x) => x.produto }, { t: "Valor", v: (x) => real(x.total_centavos), ord: (x) => x.total_centavos, direita: true },
        { t: "Data", v: (x) => dayMonth(dia(x.pago_em ?? x.criado_em)), ord: (x) => x.pago_em ?? x.criado_em, a: "sm" }, { t: "Situação", v: situacao, ord: situacao, className: "text-ink-muted" },
      ]}
      acoes={(x) => (x.status !== "pago" ? <Button size="sm" onClick={() => c.abrir(x.token)}>Pagar</Button> : null)} />
    {c.tela}
  </>;
}

/* ═══════════════ Curso e aula ═══════════════ */
export function AlunoCursoPage() { return <Casca voltar>{() => <CursoAberto />}</Casca>; }
function CursoAberto() {
  const { id = "" } = useParams(), [sp, setSp] = useSearchParams(), qc = useQueryClient(), c = useComprar();
  const q = useQuery({ queryKey: ["aluno", "curso", id], queryFn: () => api.get<Curso>(`/api/aluno/cursos/${id}`) });
  const k = q.data, ordem = (k?.modulos ?? []).flatMap((m) => m.aulas), aulaId = sp.get("aula") ?? k?.progresso.proxima ?? ordem[0]?.id ?? null;
  const aula = useQuery({ queryKey: ["aluno", "aula", aulaId], enabled: !!aulaId, queryFn: () => api.get<Aula>(`/api/aluno/aulas/${aulaId}`) });
  useEffect(() => { window.scrollTo({ top: 0 }); }, [aulaId]);
  const i = ordem.findIndex((a) => a.id === aulaId), proxima = ordem[i + 1], a = aula.data;
  const inval = () => void qc.invalidateQueries({ queryKey: ["aluno"] });
  const concluir = useMutation({ mutationFn: (feita: boolean) => api.post(`/api/aluno/aulas/${aulaId}/concluir`, { feita }), onSuccess: (_r, feita) => { inval(); if (feita && proxima) setSp({ aula: proxima.id }); else if (feita) toast.success("Curso concluído!"); }, onError: erro });
  const adicionar = useMutation({ mutationFn: () => api.put(`/api/aluno/cursos/${id}`, { meu: true }), onSuccess: inval, onError: erro });
  if (q.error) return <LoadError error={q.error} retry={() => q.refetch()} />;
  if (!k) return <div className="flex h-60 items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  return (
    <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
      <article className="folha abrir min-w-0 space-y-6 p-6 sm:p-9 lg:order-2">
        {aula.error ? <LoadError error={aula.error} retry={() => aula.refetch()} /> : !a ? <Spinner /> : <>
          <div><p className="text-sm text-ink-soft">Aula {i + 1} de {ordem.length}</p><h1 className="text-[28px] font-semibold leading-tight sm:text-[34px]">{a.titulo}</h1></div>
          {a.bloqueada ? (
            <div className="space-y-4 rounded-3xl bg-canvas p-6 text-center sm:p-10">
              <Lock aria-hidden className="mx-auto h-8 w-8 text-ink-soft" />
              <p className="text-lg font-semibold">{a.aberta ? "O período das aulas abertas terminou." : "Esta aula é avulsa."}</p>
              <p className="text-ink-muted">Pague uma vez e ela fica liberada para você assistir quando quiser.</p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button loading={c.abrindo} onClick={() => c.comprar({ tipo: "aula", aula_id: a.id })}>Assistir por {real(a.preco_centavos)}</Button>
                {k.preco_curso_centavos && <Button variant="outline" disabled={c.abrindo} onClick={() => c.comprar({ tipo: "curso", curso_id: k.id })}>Curso inteiro por {real(k.preco_curso_centavos)}</Button>}
              </div>
            </div>
          ) : <>
            {a.descricao && <p className="whitespace-pre-wrap rounded-2xl bg-canvas p-4">{a.descricao}</p>}
            <BlocosView blocos={a.blocos ?? []} />
            {!!a.midias?.length && <div className="grid gap-2 sm:grid-cols-2">{a.midias.map((m, j) => <MidiaView key={j} m={m} />)}</div>}
            {!!a.passos?.length && <section className="rounded-2xl border border-line p-4"><h2 className="mb-2 font-semibold">Ao final, confira</h2><ol className="list-decimal space-y-1 pl-5">{a.passos.map((p, j) => <li key={j}>{p}</li>)}</ol></section>}
          </>}
          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
            {!a.bloqueada && <Button variant={a.concluida ? "outline" : "primary"} loading={concluir.isPending} onClick={() => concluir.mutate(!a.concluida)}>{a.concluida ? "Marcar como não vista" : "Concluí esta aula"}</Button>}
            {proxima && <Button variant="ghost" className="ml-auto max-w-full" onClick={() => setSp({ aula: proxima.id })}><span className="truncate">Próxima aula</span><ChevronRight className="h-4 w-4" /></Button>}
          </div>
        </>}
      </article>
      <aside className="space-y-3 lg:order-1 lg:sticky lg:top-24 lg:self-start">
        <div className="card p-4">
          <p className="font-semibold">{k.titulo}</p>
          <p className="mt-1 text-sm text-ink-muted">{k.progresso.feitas} de {k.progresso.total} aulas vistas</p>
          {!k.meu && <Button size="sm" variant="outline" className="mt-3" loading={adicionar.isPending} onClick={() => adicionar.mutate()}>Adicionar aos meus cursos</Button>}
        </div>
        <nav aria-label="Aulas do curso" className="card max-h-[65vh] space-y-3 overflow-y-auto p-3">
          {k.modulos.map((m) => <div key={m.id}><p className="mb-1 px-2 text-xs font-semibold text-ink-soft">{m.titulo}</p>
            {m.aulas.map((x) => <button key={x.id} type="button" aria-current={x.id === aulaId ? "true" : undefined} onClick={() => setSp({ aula: x.id })} className={cn("flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left text-sm hover:bg-canvas", x.id === aulaId && "bg-canvas font-semibold", !x.liberada && "text-ink-muted")}>
              {x.concluida ? <Check aria-label="vista" className="h-4 w-4 shrink-0 text-emerald-500" /> : x.liberada ? <Circle aria-label="liberada" className="h-4 w-4 shrink-0 text-ink-soft" /> : <Lock aria-label="bloqueada" className="h-4 w-4 shrink-0 text-ink-soft" />}<span className="min-w-0 flex-1">{x.titulo}</span></button>)}</div>)}
        </nav>
      </aside>
      {c.tela}
    </div>
  );
}
