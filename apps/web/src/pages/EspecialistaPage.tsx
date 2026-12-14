/**
 * Ficha do especialista + editor de janelas de disponibilidade (seg–dom × faixas, cada faixa com os tipos que aceita).
 * O gestor edita tudo; o próprio especialista só as janelas.
 */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Plus, RefreshCw, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { PAPEL_TXT, useMe } from "@/lib/session";
import { CANAIS, CARGOS, funcaoDoCargo, DIAS, TIPOS, type Canal, type Especialista, type Faixa, type Funcao, type Janelas, type TipoEvento } from "@/lib/agenda";
import { Badge, Button, Field, Input, LoadError, PageHeader, Select, Spinner, Switch } from "@/components/ui";
import { cn } from "@/lib/cn";
import { SETORES } from "@place2u/domain";
import { Carteira } from "@/components/Carteira";
import { liberado } from "@/components/panel/menu";
import { useMarketplace } from "@/lib/consultoria";
import { distribuicao } from "@place2u/domain";

const NOVA: Faixa = { ini: "09:00", fim: "12:00", tipos: ["reuniao_cliente"] };
const TIPOS_JANELA = (funcao: Funcao) => TIPOS.filter((t) => t.value !== "pessoal" && (funcao === "especialista" ? ["escalacao", "treinamento", "gravacao", "interno"].includes(t.value) : !["escalacao", "treinamento"].includes(t.value)));

export default function EspecialistaPage() {
  const { id = "" } = useParams();
  const me = useMe();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["especialista", id], queryFn: () => api.get<Especialista>(`/api/especialistas/${id}`) });
  const admin = !!me.data?.isAdmin;
  const todos = useQuery({ queryKey: ["especialistas"], queryFn: () => api.get<{ items: Especialista[] }>("/api/especialistas") });
  const mkt = useMarketplace();
  const [f, setF] = useState<{ nome: string; email_google: string; telefone: string; funcao: Funcao; canais: Canal[]; cor: string; ordem: number; ativo: boolean; senha: string; janelas: Janelas; cargo: string; area: string; capacidade: string; responde_a: string; papel: string; setores: string[]; coordena: string[]; nivel_fila: string; capacidade_consultoria: string } | null>(null);
  useEffect(() => { if (q.data && !f) setF({ nome: q.data.nome, email_google: q.data.email_google ?? "", telefone: q.data.telefone ?? "", funcao: q.data.funcao ?? "consultor", canais: q.data.canais ?? [], cor: q.data.cor, ordem: q.data.ordem, ativo: q.data.ativo, senha: "", janelas: q.data.janelas ?? {}, cargo: q.data.cargo || (q.data.funcao === "especialista" ? "Especialista" : "Consultor"), area: q.data.area ?? "", capacidade: q.data.capacidade == null ? "" : String(q.data.capacidade), responde_a: q.data.responde_a ?? "", papel: q.data.papel ?? "especialista", setores: q.data.setores ?? [], coordena: q.data.coordena ?? [], nivel_fila: q.data.nivel_fila ?? "", capacidade_consultoria: q.data.capacidade_consultoria == null ? "" : String(q.data.capacidade_consultoria) }); }, [q.data, f]);
  const salvar = useMutation({
    mutationFn: () => api.patch(`/api/especialistas/${id}`, admin ? { ...f, email_google: f?.email_google || null, telefone: f?.telefone || null, senha: f?.senha || undefined, cargo: f?.cargo || null, area: f?.area || null, capacidade: f?.capacidade === "" ? null : Number(f?.capacidade), responde_a: f?.responde_a || null, papel: f?.papel || undefined, nivel_fila: f?.nivel_fila || null, capacidade_consultoria: f?.capacidade_consultoria === "" ? null : Number(f?.capacidade_consultoria), ...(q.data?.login_email ? { setores: f?.setores, coordena: f?.coordena } : {}) } : { janelas: f?.janelas }),
    onSuccess: () => { toast.success("Salvo."); qc.invalidateQueries({ queryKey: ["especialista", id] }); qc.invalidateQueries({ queryKey: ["especialistas"] }); qc.invalidateQueries({ queryKey: ["agenda"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data || !f) return <div className="flex h-[40vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;

  const setDia = (dia: (typeof DIAS)[number]["key"], faixas: Faixa[]) => setF({ ...f, janelas: { ...f.janelas, [dia]: faixas } });
  return (
    <div className="page py-6">
      <PageHeader title={q.data.nome} subtitle={q.data.email_google} actions={<>{admin && <Link to={`/desenvolvimento/${id}`} className="chip h-10 px-4 text-sm">Acompanhamento</Link>}<Button loading={salvar.isPending} onClick={() => salvar.mutate()}>Salvar</Button></>} />
      {q.data.funcao !== "especialista" && me.data?.papel !== "marketing" && <Carteira especialistaId={id} />}
      {admin && (
        <section className="card mb-6 grid gap-3 p-5 sm:grid-cols-2">
          <Field label="Nome"><Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Field>
          {mkt && <Field label="Squad (canais que atende)"><div className="flex flex-wrap gap-1.5 pt-1">{CANAIS.map((c) => { const on = f.canais.includes(c.value); return <button key={c.value} type="button" onClick={() => setF({ ...f, canais: on ? f.canais.filter((x) => x !== c.value) : [...f.canais, c.value] })} className={cn("chip h-9 px-3 text-sm", on && "chip-on")}>{c.label}</button>; })}</div></Field>}
          <Field label="Função contratada" hint={funcaoDoCargo(f.cargo) === "consultor" ? "Atende os clientes: reuniões, cota do contrato, carteira e link do cliente." : "Não atende cliente direto: recebe escalações, treina e cuida da própria área. Só o cargo Consultor atende clientes."}><Select value={f.cargo} onChange={(e) => setF({ ...f, cargo: e.target.value, funcao: funcaoDoCargo(e.target.value) })}>{f.cargo && !(CARGOS as readonly string[]).includes(f.cargo) && <option value={f.cargo}>{f.cargo} (do CRM)</option>}{CARGOS.map((c) => <option key={c} value={c}>{c}</option>)}</Select></Field>
          <Field label="Área que cuida" hint="Ex.: Assessoria · ML, SHO · Cadastro e anúncios · Atendimento."><Input value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} placeholder="Assessoria · Mercado Livre e Shopee" /></Field>
          <Field label="Nível na fila das consultorias" hint="Ordem: consultor de consultoria → especialista → consultor de assessoria → head → analista → externo. Especialista e assessoria só antes das 09:00 ou a partir das 16:00.">
            <Select value={f.nivel_fila} onChange={(e) => setF({ ...f, nivel_fila: e.target.value })}><option value="">Não recebe consultoria</option>{distribuicao.NIVEIS.map((n, i) => <option key={n} value={n}>{i + 1}. {distribuicao.NIVEL_TXT[n]}</option>)}</Select></Field>
          <Field label="Consultorias por mês (teto)" hint="Vazio = sem teto. Batendo o teto, a fila passa para o próximo."><Input type="number" min={0} value={f.capacidade_consultoria} onChange={(e) => setF({ ...f, capacidade_consultoria: e.target.value })} /></Field>
          <Field label="Capacidade de carteira" hint={q.data.clientes_ativos != null ? `Hoje: ${q.data.clientes_ativos} contrato(s) ativo(s).` : undefined}><Input type="number" min={0} value={f.capacidade} onChange={(e) => setF({ ...f, capacidade: e.target.value })} placeholder="35" /></Field>
          <Field label="Consultor de referência da carteira" hint="Analista que apoia a carteira de um consultor (como em Equipes no CRM). É ponto de contato técnico, não chefia."><Select value={f.responde_a} onChange={(e) => setF({ ...f, responde_a: e.target.value })}><option value="">Ninguém</option>{(todos.data?.items ?? []).filter((e) => e.id !== id && e.funcao === "consultor").map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</Select></Field>
          <Field label="E-mail do Google"><Input type="email" value={f.email_google} onChange={(e) => setF({ ...f, email_google: e.target.value })} /></Field>
          <Field label="WhatsApp" hint="Recebe lembretes de reunião, gravação pendente e tarefas atrasadas."><Input value={f.telefone} onChange={(e) => setF({ ...f, telefone: e.target.value })} placeholder="13 99999-9999" /></Field>
          <Field label="Cor"><Input type="color" value={f.cor} onChange={(e) => setF({ ...f, cor: e.target.value })} className="h-12 p-1" /></Field>
          <Field label="Ordem no multicalendário"><Input type="number" min={0} value={f.ordem} onChange={(e) => setF({ ...f, ordem: Number(e.target.value) })} /></Field>
          {q.data.login_email && (!me.data || liberado(me.data, "setores")) && <Field label="Setores (o conteúdo que vê)" hint="Biblioteca, aulas e playbooks: a pessoa vê o que é do(s) setor(es) dela e o que é de todo o time."><div className="flex flex-wrap gap-1.5 pt-1">{SETORES.map((s) => { const on = f.setores.includes(s.id); return <button key={s.id} type="button" onClick={() => setF({ ...f, setores: on ? f.setores.filter((x) => x !== s.id) : [...f.setores, s.id] })} className={cn("chip h-8 px-3 text-xs", on && "chip-on")}>{s.label}</button>; })}</div></Field>}
          {q.data.login_email && (!me.data || liberado(me.data, "setores")) && <Field label="Coordena (constrói o playbook)" hint="Cria e edita o conteúdo destes setores. Diretor e head constroem tudo."><div className="flex flex-wrap gap-1.5 pt-1">{SETORES.map((s) => { const on = f.coordena.includes(s.id); return <button key={s.id} type="button" onClick={() => setF({ ...f, coordena: on ? f.coordena.filter((x) => x !== s.id) : [...f.coordena, s.id] })} className={cn("chip h-8 px-3 text-xs", on && "chip-on")}>{s.label}</button>; })}</div></Field>}
          <Field label="Papel no painel" hint="O que cada perfil vê está em Configurações › Permissões e usuários."><Select value={f.papel} onChange={(e) => setF({ ...f, papel: e.target.value })}>{(["admin", "head", "especialista", "financeiro", "administrativo", "marketing"] as const).map((p) => <option key={p} value={p}>{PAPEL_TXT[p]}</option>)}</Select></Field>
          <Field label="Nova senha do painel" hint={q.data.login_email ? `Acesso ativo: ${q.data.login_email}` : "Ainda sem acesso ao painel."}><Input type="password" autoComplete="new-password" value={f.senha} onChange={(e) => setF({ ...f, senha: e.target.value })} /></Field>
          <div className="flex items-end pb-2"><Switch checked={f.ativo} onChange={(v) => setF({ ...f, ativo: v })} label="Ativo" description="Inativo sai do multicalendário e não recebe marcações." /></div>
        </section>
      )}
      <AgendaGoogleCard especialistaId={id} souEu={me.data?.especialistaId === id} conectado={!!q.data.google_conectado} email={q.data.email_google} />
      {(me.data?.especialistaId === id || admin) && <AgendaIcalCard especialistaId={id} souEu={me.data?.especialistaId === id} />}
      <section className="card p-5">
        <h2 className="text-lg font-semibold tracking-tight">Janelas de disponibilidade</h2>
        <p className="mt-0.5 text-sm text-ink-muted">Os horários livres são gerados dentro destas faixas. Cada faixa diz que tipo de compromisso aceita (consultor: reunião de cliente; especialista: escalação e treinamento; gravação só em faixa de gravação).</p>
        <div className="mt-4 divide-y divide-line">
          {DIAS.map((d) => {
            const faixas = f.janelas[d.key] ?? [];
            return (
              <div key={d.key} className="grid gap-2 py-3 sm:grid-cols-[120px_1fr]">
                <div className="flex items-center justify-between sm:block">
                  <span className={cn("font-semibold", !faixas.length && "text-ink-soft")}>{d.label}</span>
                  <button type="button" onClick={() => setDia(d.key, [...faixas, { ...NOVA, ini: faixas.length ? "14:00" : "09:00", fim: faixas.length ? "18:00" : "12:00" }])} className="mt-1 flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"><Plus className="h-3 w-3" />faixa</button>
                </div>
                <div className="space-y-2">
                  {!faixas.length && <p className="text-sm text-ink-soft">Sem atendimento.</p>}
                  {faixas.map((fx, i) => (
                    <div key={i} className="flex flex-wrap items-center gap-2 rounded-2xl bg-canvas px-3 py-2">
                      <Input type="time" value={fx.ini} onChange={(e) => setDia(d.key, faixas.map((x, j) => (j === i ? { ...x, ini: e.target.value } : x)))} className="h-9 w-28 px-2 text-sm" aria-label="Início" />
                      <span className="text-ink-muted">–</span>
                      <Input type="time" value={fx.fim} onChange={(e) => setDia(d.key, faixas.map((x, j) => (j === i ? { ...x, fim: e.target.value } : x)))} className="h-9 w-28 px-2 text-sm" aria-label="Fim" />
                      <div className="flex flex-wrap gap-1">
                        {TIPOS_JANELA(f.funcao).map((t) => {
                          const on = fx.tipos.includes(t.value);
                          return (
                            <button key={t.value} type="button" onClick={() => setDia(d.key, faixas.map((x, j) => (j === i ? { ...x, tipos: on ? x.tipos.filter((y) => y !== t.value) : [...x.tipos, t.value as TipoEvento] } : x)))}
                              className={cn("rounded-full border px-2.5 py-1 text-xs font-semibold", on ? "text-white" : "border-line bg-surface text-ink-muted")} style={on ? { background: t.cor, borderColor: t.cor } : undefined}>
                              {t.label}
                            </button>
                          );
                        })}
                      </div>
                      <button type="button" onClick={() => setDia(d.key, faixas.filter((_, j) => j !== i))} className="ml-auto rounded-full p-1.5 text-ink-muted hover:bg-surface hover:text-coral-600" aria-label="Remover faixa"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

/** Cada pessoa pluga a própria agenda Google (OAuth): os compromissos dela entram como ocupado no painel e o sync lê a agenda. */
function AgendaGoogleCard({ especialistaId, souEu, conectado, email }: { especialistaId: string; souEu: boolean; conectado: boolean; email: string | null }) {
  const euAdmin = !!useMe().data?.isAdmin; // depois de atrelada, só a diretoria desconecta
  const qc = useQueryClient();
  // volta do Google: ?google=ok | cancelado | expirado | sem-refresh | erro
  useEffect(() => {
    const r = new URLSearchParams(location.search).get("google");
    if (!r) return;
    const MSG: Record<string, string> = { ok: "Agenda Google conectada. Seus compromissos já bloqueiam o horário no painel.", cancelado: "Conexão cancelada no Google.", expirado: "O link de conexão expirou. Clique em Conectar de novo.", "sem-refresh": "O Google não liberou acesso contínuo: remova o acesso do app em myaccount.google.com → Segurança → Apps de terceiros e conecte de novo.", erro: "Não deu para conectar a agenda. Tente de novo." };
    (r === "ok" ? toast.success : toast.error)(MSG[r] ?? MSG.erro!);
    history.replaceState(null, "", location.pathname);
  }, []);
  const st = useQuery({ queryKey: ["google", "status"], queryFn: () => api.get<{ disponivel: boolean; workspace: boolean }>("/api/google/status") });
  const conectar = useMutation({ mutationFn: () => api.post<{ url: string }>("/api/google/conectar"), onSuccess: (r) => { location.href = r.url; }, onError: (e) => toast.error((e as Error).message) });
  const desconectar = useMutation({ mutationFn: () => api.del(`/api/google/conectar/${especialistaId}`), onSuccess: () => { toast.success("Agenda desconectada."); qc.invalidateQueries({ queryKey: ["especialista", especialistaId] }); qc.invalidateQueries({ queryKey: ["especialistas"] }); }, onError: (e) => toast.error((e as Error).message) });
  const workspace = !!email && /@place2u\.com\.br$/i.test(email) && !!st.data?.workspace;
  return (
    <section className="card mb-6 p-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold tracking-tight">Agenda Google {souEu ? "(a sua)" : ""}</h2>
          <p className="mt-0.5 text-sm text-ink-muted">{conectado ? `Conectada${email ? ` como ${email}` : ""}: os compromissos pessoais entram como ocupado e o painel não marca em cima.` : workspace ? "Conta do Workspace: a Place2u já lê esta agenda pela conta de serviço." : email ? `${email} está fora do Workspace: precisa conectar a agenda uma vez para o painel enxergar os compromissos.` : "Sem e-mail do Google ainda."}</p>
        </div>
        {conectado ? <Badge tone="bg-emerald-950/50 text-emerald-300 ring-emerald-900">conectada</Badge> : workspace ? <Badge tone="bg-emerald-950/50 text-emerald-300 ring-emerald-900">pelo Workspace</Badge> : <Badge tone="bg-amber-950/50 text-amber-300 ring-amber-900">não conectada</Badge>}
        {souEu && !conectado && <Button size="sm" loading={conectar.isPending} disabled={st.data ? !st.data.disponivel : true} onClick={() => conectar.mutate()}>Conectar minha agenda Google</Button>}
        {conectado && euAdmin && <Button size="sm" variant="ghost" className="text-coral-600" onClick={() => { if (confirm("Desconectar esta agenda Google?")) desconectar.mutate(); }}>Desconectar</Button>}
      </div>
      {st.data && !st.data.disponivel && <p className="mt-2 text-xs text-ink-soft">Conexão por pessoa desligada no servidor: faltam GOOGLE_OAUTH_CLIENT_ID e GOOGLE_OAUTH_CLIENT_SECRET no .env.</p>}
    </section>
  );
}

interface AgendaExterna { id: string; nome: string; url_mascara: string; ativo: boolean; trabalho: boolean; lida_em: string | null; erro: string | null; ocupados: number; /** o link só libera livre/ocupado */ sem_nomes: boolean; /** endereço público do Google */ publica: boolean }
const quando = (s: string | null) => (s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "ainda não lida");

/**
 * iCal individual: (1) o link secreto da agenda desta pessoa para assinar no Google/Apple/Outlook;
 * (2) links iCal de OUTRAS agendas dela — o que estiver ocupado lá bloqueia o agendador aqui (link do cliente, painel, fila).
 */
function AgendaIcalCard({ especialistaId, souEu }: { especialistaId: string; souEu: boolean }) {
  const qc = useQueryClient();
  const chave = ["ical", especialistaId];
  const q = useQuery({ queryKey: chave, queryFn: () => api.get<{ link: string | null; agendas: AgendaExterna[]; max: number }>(`/api/especialistas/${especialistaId}/ical`) });
  const [nova, setNova] = useState({ nome: "", url: "", trabalho: true });
  const [ver, setVer] = useState(false);
  const ok = () => { qc.invalidateQueries({ queryKey: chave }); qc.invalidateQueries({ queryKey: ["agenda"] }); };
  const erro = (e: unknown) => toast.error((e as Error).message);
  const copiar = (t: string) => navigator.clipboard.writeText(t).then(() => toast.success("Link copiado."), () => toast.error("Não deu para copiar: selecione e copie à mão."));
  const novoLink = useMutation({ mutationFn: () => api.post<{ link: string | null }>(`/api/especialistas/${especialistaId}/ical/novo-link`), onSuccess: () => { toast.success("Link novo gerado. O antigo parou de funcionar: assine de novo onde usava."); ok(); }, onError: erro });
  const adicionar = useMutation({
    mutationFn: () => api.post<{ ok: boolean; trocou?: boolean; ocupados?: number; erro?: string }>(`/api/especialistas/${especialistaId}/ical/agendas`, nova),
    onSuccess: (r) => { r.ok ? toast.success(`${r.trocou ? "Link trocado" : "Agenda conectada"}: ${r.ocupados ?? 0} compromisso(s) já bloqueiam o horário.`) : toast.error(r.erro ?? "Agenda salva, mas a leitura falhou."); setNova({ nome: "", url: "", trabalho: true }); ok(); },
    onError: erro,
  });
  const sincronizar = useMutation({ mutationFn: (aid: string) => api.post<{ ok: boolean; ocupados?: number; erro?: string }>(`/api/especialistas/${especialistaId}/ical/agendas/${aid}/sincronizar`), onSuccess: (r) => { r.ok ? toast.success(`Atualizada: ${r.ocupados} compromisso(s).`) : toast.error(r.erro ?? "Falhou."); ok(); }, onError: erro });
  const alternar = useMutation({ mutationFn: (a: AgendaExterna) => api.patch(`/api/especialistas/${especialistaId}/ical/agendas/${a.id}`, { ativo: !a.ativo }), onSuccess: ok, onError: erro });
  const mudarTipo = useMutation({
    mutationFn: async (a: { id: string; trabalho: boolean }) => { await api.patch(`/api/especialistas/${especialistaId}/ical/agendas/${a.id}`, { trabalho: a.trabalho }); return api.post<{ ok: boolean; erro?: string }>(`/api/especialistas/${especialistaId}/ical/agendas/${a.id}/sincronizar`); },
    onSuccess: (r) => { r.ok ? toast.success("Agenda atualizada.") : toast.error(r.erro ?? "Salvo, mas a leitura falhou."); ok(); }, onError: erro });
  const remover = useMutation({ mutationFn: (aid: string) => api.del(`/api/especialistas/${especialistaId}/ical/agendas/${aid}`), onSuccess: () => { toast.success("Agenda removida."); ok(); }, onError: erro });
  if (q.error) return <section className="card mb-6 p-5"><LoadError error={q.error} retry={() => q.refetch()} /></section>;
  if (!q.data) return <section className="card mb-6 flex justify-center p-5"><Spinner /></section>;
  const d = q.data;
  return (
    <section className="card mb-6 p-5">
      <h2 className="text-lg font-semibold tracking-tight">Agenda iCal {souEu ? "(a sua)" : ""}</h2>
      <p className="mt-0.5 text-sm text-ink-muted">Individual: o link e as agendas abaixo são só desta pessoa.</p>

      <div className="mt-4 rounded-2xl bg-canvas p-4">
        <div className="font-semibold">1. Link da minha agenda (para assinar)</div>
        <p className="mt-0.5 text-sm text-ink-muted">Cole no Google Agenda (Outras agendas › + › Do URL), no Apple Calendário (Nova assinatura) ou no Outlook (Adicionar calendário › Da Internet). Atualiza sozinho. Não compartilhe: quem tiver o link vê os compromissos.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {d.link ? <>
            <Input readOnly value={ver ? d.link : d.link.replace(/[a-f0-9]{64}/, "••••••••••••")} className="h-10 min-w-0 flex-1 font-mono text-xs" onFocus={(e) => ver && e.target.select()} />
            <Button size="sm" variant="ghost" onClick={() => setVer(!ver)}>{ver ? "Esconder" : "Mostrar"}</Button>
            <Button size="sm" onClick={() => copiar(d.link!)}><Copy className="mr-1 h-4 w-4" />Copiar</Button>
          </> : <p className="flex-1 text-sm text-ink-muted">Este link mostra as datas pessoais, então só a própria pessoa e a diretoria conseguem copiar.</p>}
          <Button size="sm" variant="ghost" loading={novoLink.isPending} onClick={() => { if (confirm("Gerar um link novo? O atual para de funcionar na hora (use se o link vazou).")) novoLink.mutate(); }}>Gerar link novo</Button>
        </div>
      </div>

      <div className="mt-4 rounded-2xl bg-canvas p-4">
        <div className="font-semibold">2. Agendas de fora (bloqueiam o agendador)</div>
        <p className="mt-0.5 text-sm text-ink-muted">Cole o link iCal de outra agenda sua. Ninguém marca em cima do que estiver lá. <b>Agenda de trabalho</b>: as reuniões aparecem com o nome; almoço, médico e afins ficam “Ocupado”. <b>Agenda pessoal</b>: só o que é reunião ou cliente aparece com nome. Lida a cada 10 minutos.</p>
        <details className="mt-2 text-xs text-ink-soft">
          <summary className="cursor-pointer font-semibold text-brand-700">Onde acho o link?</summary>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            <li><b>Google Agenda</b>: Configurações › clique na agenda › Integrar agenda › “Endereço secreto no formato iCal”. O endereço público não serve: ele só mostra “ocupado” ou deixa a sua agenda aberta para qualquer pessoa.</li>
            <li><b>Outlook / Microsoft 365</b>: Configurações › Calendário › Calendários compartilhados › Publicar um calendário › link ICS.</li>
            <li><b>Apple iCloud</b>: Calendário › compartilhar › “Calendário público” › copiar link (webcal://).</li>
            <li><b>Calendly, Cal.com, Notion, outros</b>: procure “exportar” ou “assinar” agenda (iCal / ICS).</li>
          </ul>
        </details>
        <div className="mt-3 divide-y divide-line">
          {d.agendas.length === 0 && <p className="py-2 text-sm text-ink-soft">Nenhuma agenda de fora ainda.</p>}
          {d.agendas.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{a.nome} <span className="font-mono text-xs text-ink-soft">{a.url_mascara}</span></div>
                <div className={cn("text-xs", a.erro ? "text-coral-600" : "text-ink-muted")}>{a.erro ? `Falhou: ${a.erro} (os horários da última leitura boa continuam bloqueando)` : `${a.ocupados} compromisso(s) · lida ${quando(a.lida_em)}`}</div>
                {a.sem_nomes ? <div className="mt-1 text-xs text-coral-600">As reuniões chegam sem nome, só como “Ocupado”: este link não libera os detalhes. Copie no Google o “Endereço secreto no formato iCal” e cole abaixo. Ele entra no lugar deste.</div>
                  : a.publica && <div className="mt-1 text-xs text-coral-600">Esta agenda está pública no Google: quem souber o seu e-mail consegue ver as reuniões. Cole abaixo o “Endereço secreto no formato iCal” (entra no lugar deste) e depois desmarque “Disponibilizar para o público” no Google.</div>}
              </div>
              <Select aria-label={`Tipo da agenda ${a.nome}`} className="h-9 w-44 text-sm" value={a.trabalho ? "t" : "p"} disabled={mudarTipo.isPending} onChange={(e) => mudarTipo.mutate({ id: a.id, trabalho: e.target.value === "t" })}><option value="t">Agenda de trabalho</option><option value="p">Agenda pessoal</option></Select>
              {a.ativo ? <Badge tone="bg-emerald-950/50 text-emerald-300 ring-emerald-900">ativa</Badge> : <Badge tone="bg-amber-950/50 text-amber-300 ring-amber-900">pausada</Badge>}
              <Button size="sm" variant="ghost" loading={sincronizar.isPending && sincronizar.variables === a.id} onClick={() => sincronizar.mutate(a.id)} aria-label="Ler agora"><RefreshCw className="h-4 w-4" /></Button>
              <Button size="sm" variant="ghost" onClick={() => alternar.mutate(a)}>{a.ativo ? "Pausar" : "Ativar"}</Button>
              <button type="button" className="rounded-full p-1.5 text-ink-muted hover:bg-surface hover:text-coral-600" aria-label="Remover" onClick={() => { if (confirm(`Remover a agenda “${a.nome}”? Os horários dela deixam de bloquear.`)) remover.mutate(a.id); }}><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
        {(d.agendas.length < d.max || d.agendas.some((a) => a.sem_nomes || a.publica)) && (
          <form className="mt-3 grid gap-2 sm:grid-cols-[160px_1fr_180px_auto]" onSubmit={(e) => { e.preventDefault(); adicionar.mutate(); }}>
            <Input placeholder="Nome (ex.: Pessoal)" value={nova.nome} onChange={(e) => setNova({ ...nova, nome: e.target.value })} required maxLength={80} />
            <Input placeholder="https://… ou webcal://… (.ics)" value={nova.url} onChange={(e) => setNova({ ...nova, url: e.target.value })} required autoComplete="off" spellCheck={false} />
            <Select aria-label="Tipo da agenda" value={nova.trabalho ? "t" : "p"} onChange={(e) => setNova({ ...nova, trabalho: e.target.value === "t" })}><option value="t">Agenda de trabalho</option><option value="p">Agenda pessoal</option></Select>
            <Button type="submit" loading={adicionar.isPending}>Conectar</Button>
          </form>
        )}
      </div>
    </section>
  );
}
