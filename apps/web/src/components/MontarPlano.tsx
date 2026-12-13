/**
 * Buscar e montar o plano: o consultor escreve o problema do cliente, acha a aula, o vídeo ou o treino, assiste ali mesmo e
 * vai somando ao plano. Cada conteúdo leva prazo, peso e um recado; ao criar, vira dever de casa na jornada do cliente.
 */
import { useDeferredValue, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Check, CheckCircle2, FileText, ListPlus, PlayCircle, Plus, Search, Settings2, X } from "lucide-react";
import { ATALHOS_BUSCA, CANAIS_CONTEUDO, prazosDoPlano } from "@place2u/domain";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { dayMonth } from "@/lib/format";
import { useMe } from "@/lib/session";
import { Button, Dialog, Field, Input, LoadError, PageHeader, Select, Spinner, Textarea } from "@/components/ui";
import { MidiaView, RESP_TXT, type Midia, type Resp } from "@/components/PlanoAcao";
import { Estrela } from "@/components/Estante";
import { BlocosView, type Bloco } from "@/components/TarefaPagina";

interface Achado { id: string; titulo: string; descricao: string | null; passos: string[]; responsavel: Resp; prazo_dias: number; midias: Midia[]; blocos: Bloco[]; canais: string[]; curso_id: string | null; curso: string | null; modulo: string | null; modulo_id: string | null; video: boolean; frente: string | null; chave: boolean; favorito: boolean }
interface Busca { total: number; aproximado: boolean; cursos: { id: string; titulo: string; n: number }[]; no_plano: string[]; itens: Achado[] }
interface NoPlano { id: string; titulo: string; responsavel: Resp; obrigatorio: boolean; orientacao: string }
interface Contrato { id: string; status: string; cliente_id: string; cliente_empresa: string | null; cliente_nome: string; especialista_nome: string; tipo: string }
interface Criado { criadas: number; da_equipe: number; ja_estavam: number; sem_acesso: number; avisados: number }

const GUARDA = "place-prime:plano-em-montagem";
const lerGuardado = (): NoPlano[] => { try { const x = JSON.parse(sessionStorage.getItem(GUARDA) ?? "[]"); return Array.isArray(x) ? x : []; } catch { return []; } };
const hojeSP = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const semAcento = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const nomeCliente = (k: Contrato) => k.cliente_empresa || k.cliente_nome;

/** miniatura do YouTube (o vídeo em si só carrega quando a pessoa abre) */
function Miniatura({ a }: { a: Achado }) {
  const url = [...(a.blocos ?? []), ...(a.midias ?? [])].map((b) => b.url ?? "").find((u) => /youtu/.test(u));
  const yt = url?.match(/(?:youtu\.be\/|watch\?v=|shorts\/|embed\/)([\w-]{11})/)?.[1];
  return (
    <span className="relative flex aspect-video w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-canvas text-ink-soft sm:w-36">
      {yt ? <img src={`https://i.ytimg.com/vi/${yt}/mqdefault.jpg`} alt="" loading="lazy" className="h-full w-full object-cover" /> : a.video ? null : <FileText className="h-7 w-7" strokeWidth={1.5} />}
      {a.video && <PlayCircle className="absolute h-8 w-8 text-white drop-shadow" strokeWidth={1.75} />}
    </span>
  );
}

export function MontarPlano({ onGerenciar }: { onGerenciar: () => void }) {
  const me = useMe(); const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const contrato = params.get("contrato") ?? "";
  const [q, setQ] = useState(params.get("q") ?? "");
  const termo = useDeferredValue(q.trim());
  const [para, setPara] = useState<"cliente" | "equipe">("cliente");
  const [canal, setCanal] = useState(""); const [formato, setFormato] = useState(""); const [curso, setCurso] = useState(""); const [destaque, setDestaque] = useState("");
  const [limite, setLimite] = useState(24);
  const [plano, setPlano] = useState<NoPlano[]>(lerGuardado);
  const [ver, setVer] = useState<Achado | null>(null);
  const [aberto, setAberto] = useState(false);
  useEffect(() => { try { sessionStorage.setItem(GUARDA, JSON.stringify(plano)); } catch { /* sem armazenamento, o plano vale só nesta tela */ } }, [plano]);
  useEffect(() => setLimite(24), [termo, para, canal, formato, curso, destaque]);

  const contratos = useQuery({ queryKey: ["contratos"], queryFn: () => api.get<{ items: Contrato[] }>("/api/contratos") });
  const ativos = (contratos.data?.items ?? []).filter((k) => k.status === "ativo");
  const busca = useQuery({
    queryKey: ["busca-conteudo", termo, para, canal, formato, curso, contrato, limite, destaque], placeholderData: keepPreviousData,
    queryFn: () => api.get<Busca>(`/api/treinos/busca?${new URLSearchParams(Object.entries({ q: termo, para, canal, formato, curso, destaque, contrato, limite: String(limite) }).filter(([, v]) => v))}`),
  });
  const d = busca.data;
  const jaTem = new Set(d?.no_plano ?? []), escolhidos = new Set(plano.map((p) => p.id));
  const por = (a: Achado) => setPlano((l) => (l.some((x) => x.id === a.id) ? l.filter((x) => x.id !== a.id) : l.length >= 50 ? (toast.error("Um plano aceita até 50 conteúdos."), l) : [...l, { id: a.id, titulo: a.titulo, responsavel: a.responsavel, obrigatorio: true, orientacao: "" }]));
  const porTodos = () => { const novos = (d?.itens ?? []).filter((a) => !escolhidos.has(a.id) && !jaTem.has(a.id)); setPlano((l) => [...l, ...novos.map((a) => ({ id: a.id, titulo: a.titulo, responsavel: a.responsavel, obrigatorio: true, orientacao: "" }))].slice(0, 50)); };
  const trocarContrato = (id: string) => setParams((p) => { if (id) p.set("contrato", id); else p.delete("contrato"); return p; }, { replace: true });
  const podeMontar = me.data?.papel !== "marketing";
  const painel = <Plano plano={plano} setPlano={setPlano} contrato={contrato} setContrato={trocarContrato} contratos={ativos} jaTem={jaTem} onCriado={() => { setPlano([]); void qc.invalidateQueries(); }} />;

  return (
    <div className="page py-6">
      <PageHeader title="Buscar e montar o plano" subtitle="Escreva o problema do cliente, escolha as aulas e os treinos e crie o plano dele." actions={<Button variant="outline" onClick={onGerenciar}><Settings2 className="h-4 w-4" />Gerenciar a biblioteca</Button>} />
      <div className={cn("grid items-start gap-6", podeMontar && "lg:grid-cols-[minmax(0,1fr)_360px]")}>
        <div className="min-w-0 space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-soft" />
            <Input type="search" aria-label="Buscar conteúdo" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ex.: vendas caíram, ACOS alto, nota fiscal no Bling" className="h-12 pl-12 text-base" />
          </div>
          {!q && <div className="flex flex-wrap gap-1.5">{ATALHOS_BUSCA.map((a) => <button key={a} type="button" onClick={() => setQ(a)} className="chip h-9 px-3 text-sm">{a}</button>)}</div>}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full bg-surface p-1 ring-1 ring-line">{([["cliente", "Para o cliente"], ["equipe", "Para a equipe"]] as const).map(([v, n]) => (
              <button key={v} type="button" aria-pressed={para === v} onClick={() => { setPara(v); setCurso(""); }} className={cn("h-9 rounded-full px-4 text-sm font-semibold transition", para === v ? "bg-brand-600 text-white" : "text-ink-muted hover:text-ink")}>{n}</button>))}
            </div>
            <Select aria-label="Destaque" value={destaque} onChange={(e) => setDestaque(e.target.value)} className="h-10 w-auto"><option value="">Toda a biblioteca</option><option value="chave">Aulas-chave</option><option value="favorito">Minhas favoritas</option></Select>
            <Select aria-label="Canal" value={canal} onChange={(e) => setCanal(e.target.value)} className="h-10 w-auto"><option value="">Todos os canais</option>{CANAIS_CONTEUDO.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</Select>
            <Select aria-label="Formato" value={formato} onChange={(e) => setFormato(e.target.value)} className="h-10 w-auto"><option value="">Vídeo e leitura</option><option value="video">Só com vídeo</option><option value="leitura">Só leitura e tarefa</option></Select>
            {!!d?.cursos.length && <Select aria-label="Curso" value={curso} onChange={(e) => setCurso(e.target.value)} className="h-10 w-full sm:w-auto sm:max-w-[260px]"><option value="">Todos os cursos</option>{d.cursos.map((c) => <option key={c.id} value={c.id}>{c.titulo} ({c.n})</option>)}</Select>}
          </div>

          {busca.error ? <LoadError error={busca.error} retry={() => busca.refetch()} /> : !d ? <Spinner /> : <>
            <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted" aria-live="polite">
              <span>{d.total === 1 ? "1 conteúdo" : `${d.total} conteúdos`}{d.aproximado && ". Nenhum tem tudo o que você escreveu; estes são os mais próximos"}</span>
              {podeMontar && para === "cliente" && (curso || termo) && d.itens.length > 1 && d.total <= 24 && <button type="button" onClick={porTodos} className="ml-auto inline-flex items-center gap-1.5 font-semibold text-brand-700"><ListPlus className="h-4 w-4" />Pôr todos no plano</button>}
            </div>
            <ul className="space-y-2">{d.itens.map((a) => { const on = escolhidos.has(a.id), tem = jaTem.has(a.id); return (
              <li key={a.id} className={cn("card flex items-center gap-3 p-3", on && "ring-2 ring-brand-500")}>
                <button type="button" onClick={() => setVer(a)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <Miniatura a={a} />
                  <span className="min-w-0">
                    <span className="line-clamp-3 font-semibold leading-snug sm:line-clamp-2">{a.titulo}</span>
                    {a.descricao && <span className="mt-0.5 hidden text-sm text-ink-muted sm:line-clamp-2">{a.descricao}</span>}
                    <span className="mt-1 line-clamp-1 text-xs text-ink-soft">{a.chave && <b className="text-amber-400">Aula-chave · </b>}{a.curso ? `${a.curso} · ${a.modulo}` : [a.frente, `faz: ${RESP_TXT[a.responsavel]}`].filter(Boolean).join(" · ")}</span>
                  </span>
                </button>
                <Estrela treinoId={a.id} titulo={a.titulo} favorito={a.favorito} />
                {podeMontar && (tem ? <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-400"><CheckCircle2 className="h-4 w-4" />Já no plano</span>
                  : <button type="button" aria-pressed={on} aria-label={on ? `Tirar do plano: ${a.titulo}` : `Pôr no plano: ${a.titulo}`} onClick={() => por(a)} className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition", on ? "border-brand-600 bg-brand-600 text-white" : "border-line hover:border-brand-500")}>{on ? <Check className="h-5 w-5" /> : <Plus className="h-5 w-5" />}</button>)}
              </li>); })}
            </ul>
            {!d.total && <p className="card p-6 text-center text-sm text-ink-muted">{destaque === "favorito" ? "Você ainda não favoritou nada aqui. Toque na estrela de um conteúdo." : destaque === "chave" ? "Nenhuma aula-chave marcada aqui ainda. Quem marca é a gestão, dentro da aula." : "Nada encontrado. Tente outra palavra ou tire os filtros."}</p>}
            {d.total > d.itens.length && limite < 200 && <div className="text-center"><Button variant="outline" loading={busca.isFetching} onClick={() => setLimite((l) => Math.min(200, l + 48))}>Ver mais</Button></div>}
          </>}
        </div>
        {podeMontar && <aside className="sticky top-20 hidden max-h-[calc(100dvh-6rem)] overflow-y-auto lg:block"><div className="card p-4 pb-24">{painel}</div></aside>}
      </div>

      {podeMontar && plano.length > 0 && !aberto && <div className="fixed inset-x-0 bottom-24 z-40 flex justify-center px-4 lg:hidden"><Button onClick={() => setAberto(true)}>Ver o plano ({plano.length})</Button></div>}
      <Dialog open={aberto} onOpenChange={setAberto} title="Plano do cliente">{painel}</Dialog>
      <Dialog open={!!ver} onOpenChange={(v) => !v && setVer(null)} size="lg" title={ver?.titulo} description={ver?.curso ? `${ver.curso} · ${ver.modulo}` : undefined}
        footer={ver && podeMontar && <><Button variant="ghost" onClick={() => setVer(null)}>Fechar</Button>{!jaTem.has(ver.id) && <Button onClick={() => { por(ver); setVer(null); }}>{escolhidos.has(ver.id) ? "Tirar do plano" : "Pôr no plano"}</Button>}</>}>
        {ver && <div className="space-y-4">
          {ver.descricao && <p className="text-sm text-ink-muted">{ver.descricao}</p>}
          <BlocosView blocos={ver.blocos} />
          {ver.midias.map((m, i) => <MidiaView key={i} m={m} />)}
          {ver.passos.length > 0 && <div><p className="mb-1 text-sm font-semibold">Depois de ver, fazer</p><ul className="list-disc space-y-1 pl-5 text-sm">{ver.passos.map((p, i) => <li key={i}>{p}</li>)}</ul></div>}
        </div>}
      </Dialog>
    </div>
  );
}

/** O plano em montagem: cliente, ordem, recado e prazos. */
function Plano({ plano, setPlano, contrato, setContrato, contratos, jaTem, onCriado }: { plano: NoPlano[]; setPlano: (f: (l: NoPlano[]) => NoPlano[]) => void; contrato: string; setContrato: (id: string) => void; contratos: Contrato[]; jaTem: Set<string>; onCriado: () => void }) {
  const [ritmo, setRitmo] = useState(2); const [avisar, setAvisar] = useState(false); const [evento, setEvento] = useState("");
  const [filtro, setFiltro] = useState(""); const [feito, setFeito] = useState<(Criado & { cliente_id: string; nome: string }) | null>(null);
  useEffect(() => setEvento(""), [contrato]);
  const k = contratos.find((x) => x.id === contrato);
  const reunioes = useQuery({ queryKey: ["jornada-reunioes", contrato], enabled: !!contrato, queryFn: () => api.get<{ items: { id: string; inicio: string }[] }>(`/api/jornada/contrato/${contrato}/reunioes`) });
  const novos = plano.filter((p) => !jaTem.has(p.id));
  const prazos = prazosDoPlano(novos.length, ritmo, hojeSP());
  const prazoDe = (id: string) => prazos[novos.findIndex((p) => p.id === id)] ?? null;
  const criar = useMutation({
    mutationFn: () => api.post<Criado>(`/api/jornada/contrato/${contrato}/plano`, { treinos: novos.map((p) => p.id), evento_id: evento || null, avisar,
      detalhes: Object.fromEntries(novos.map((p, i) => [p.id, { prazo: prazos[i], obrigatorio: p.obrigatorio, orientacao: p.orientacao.trim() || undefined }])) }),
    onSuccess: (r) => { setFeito({ ...r, cliente_id: k!.cliente_id, nome: nomeCliente(k!) }); onCriado(); }, onError: (e) => toast.error((e as Error).message),
  });
  const mudar = (id: string, x: Partial<NoPlano>) => setPlano((l) => l.map((p) => (p.id === id ? { ...p, ...x } : p)));
  const mover = (i: number, s: -1 | 1) => setPlano((l) => { const n = [...l]; const t = n[i + s]; if (!t) return l; n[i + s] = n[i]!; n[i] = t; return n; });
  const lista = contratos.filter((x) => !filtro || x.id === contrato || semAcento(`${nomeCliente(x)} ${x.cliente_nome}`).includes(semAcento(filtro)));

  if (feito && !plano.length) return (
    <div className="space-y-3 text-sm">
      <p className="flex items-center gap-2 text-base font-semibold"><CheckCircle2 className="h-5 w-5 text-emerald-400" />Plano criado</p>
      <p>{feito.criadas + feito.da_equipe === 1 ? "1 conteúdo entrou" : `${feito.criadas + feito.da_equipe} conteúdos entraram`} no plano de {feito.nome}.</p>
      {feito.da_equipe > 0 && <p className="text-ink-muted">{feito.da_equipe === 1 ? "1 é tarefa" : `${feito.da_equipe} são tarefas`} da equipe, e não do cliente.</p>}
      {feito.sem_acesso > 0 && <p className="text-ink-muted">{feito.sem_acesso} ficaram de fora: são só para a equipe.</p>}
      {avisar && <p className="text-ink-muted">{feito.avisados > 0 ? "O aviso no WhatsApp está na fila." : "O aviso no WhatsApp não saiu: o cliente está sem número ou a automação está desligada."}</p>}
      <div className="flex flex-wrap gap-2"><Link to={`/clientes/${feito.cliente_id}?aba=plano`} className="inline-flex h-10 items-center rounded-full bg-brand-600 px-4 font-semibold text-white">Abrir o cliente</Link><Button variant="ghost" onClick={() => setFeito(null)}>Montar outro</Button></div>
    </div>
  );
  return (
    <div className="space-y-3">
      <h2 className="hidden font-semibold lg:block">Plano do cliente</h2>
      <Field label="Cliente"><div className="space-y-1.5">
        {contratos.length > 8 && <Input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Filtrar pelo nome" className="h-9 text-sm" />}
        <Select aria-label="Cliente" value={contrato} onChange={(e) => setContrato(e.target.value)}><option value="">Escolha o cliente</option>{lista.map((x) => <option key={x.id} value={x.id}>{nomeCliente(x)} · {x.especialista_nome.split(" ")[0]}</option>)}</Select></div>
      </Field>
      {!plano.length ? <p className="rounded-2xl border border-dashed border-line p-4 text-sm text-ink-muted">Toque no + dos conteúdos para montar o plano aqui.</p> : <>
        <ol className="space-y-2">{plano.map((p, i) => (
          <li key={p.id} className={cn("rounded-2xl border border-line p-3 text-sm", jaTem.has(p.id) && "opacity-60")}>
            <div className="flex items-start gap-2"><span className="font-semibold tabular-nums text-ink-soft">{i + 1}.</span><span className="min-w-0 flex-1 font-semibold leading-snug">{p.titulo}</span>
              <button type="button" aria-label={`Tirar: ${p.titulo}`} onClick={() => setPlano((l) => l.filter((x) => x.id !== p.id))} className="-m-1 p-1 text-ink-soft hover:text-ink"><X className="h-4 w-4" /></button></div>
            {jaTem.has(p.id) ? <p className="mt-1 text-xs text-ink-muted">Este cliente já tem. Não vai repetir.</p> : <>
              <div className="mt-2 flex items-center gap-2 text-xs text-ink-muted">
                <span>{prazoDe(p.id) ? `até ${dayMonth(prazoDe(p.id))}` : "prazo padrão"}</span>
                {p.responsavel === "cliente" ? <button type="button" aria-pressed={p.obrigatorio} onClick={() => mudar(p.id, { obrigatorio: !p.obrigatorio })} className={cn("rounded-full px-2 py-1 font-semibold", p.obrigatorio ? "bg-brand-50 text-brand-800" : "bg-canvas")}>{p.obrigatorio ? "obrigatório" : "recomendado"}</button> : <span>faz: {RESP_TXT[p.responsavel]}</span>}
                <span className="ml-auto flex"><button type="button" aria-label="Subir" disabled={!i} onClick={() => mover(i, -1)} className="p-1.5 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button><button type="button" aria-label="Descer" disabled={i === plano.length - 1} onClick={() => mover(i, 1)} className="p-1.5 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button></span>
              </div>
              <Textarea aria-label={`Orientação para ${p.titulo}`} value={p.orientacao} maxLength={600} onChange={(e) => mudar(p.id, { orientacao: e.target.value })} placeholder={p.responsavel === "cliente" ? "Orientação para o cliente (opcional)" : "Observação (opcional)"} className="mt-1 min-h-[44px] text-sm" />
            </>}
          </li>))}
        </ol>
        <Field label="Ritmo"><Select value={ritmo} onChange={(e) => setRitmo(Number(e.target.value))}>{[1, 2, 3, 5].map((n) => <option key={n} value={n}>{n} por semana</option>)}<option value={0}>Prazo padrão de cada um</option></Select></Field>
        {!!reunioes.data?.items.length && <Field label="Combinado na reunião"><Select value={evento} onChange={(e) => setEvento(e.target.value)}><option value="">Nenhuma</option>{reunioes.data.items.map((r) => <option key={r.id} value={r.id}>{new Date(r.inicio).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</option>)}</Select></Field>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-brand-600" checked={avisar} onChange={(e) => setAvisar(e.target.checked)} />Avisar o cliente no WhatsApp</label>
        <Button className="w-full" loading={criar.isPending} disabled={!k || !novos.length} onClick={() => criar.mutate()}>{k ? `Criar o plano de ${nomeCliente(k)}` : "Escolha o cliente"}</Button>
      </>}
    </div>
  );
}
