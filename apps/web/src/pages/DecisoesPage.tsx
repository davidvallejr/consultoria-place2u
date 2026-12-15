/** Central de Decisões: o que espera uma pessoa. O sistema mostra fatos, recomenda e guarda o porquê; quem executa é gente, na tela de sempre. */
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { comportamento as B, decisoes as D, dna as DNA } from "@place2u/domain";
import { useMerovingio } from "@/components/Merovingio";
import { api } from "@/lib/api";
import { dateTime, plural } from "@/lib/format";
import { Button, Dialog, Field, Input, LoadError, PageHeader, Select, Spinner, Tabs, Textarea } from "@/components/ui";
import { Tabela } from "@/components/Tabela";
import { cn } from "@/lib/cn";

interface Linha { id: string; tipo: D.Tipo; titulo: string; cliente: string | null; cliente_id: string | null; motivo: D.Motivo | null; prazo: string; status: D.Status; risco: D.Risco; por_nome: string; resultado: string | null }
interface LeituraIA { leitura: string; hipoteses: string[]; perguntar: string[]; recomendacao: string; contra: string; em: string }
interface Ficha extends Omit<Linha, "risco"> { relato: string; analise: D.Analise; leitura_ia: LeituraIA | null; escolhida: string | null; funcionou: boolean | null; decidido_em: string | null; historico: { acao: string; texto: string; por: string; em: string }[]; precedentes: { id: string; status: D.Status; escolhida: string | null; resultado: string | null; funcionou: boolean | null; decidido_em: string }[] }
interface Lista { itens: Linha[]; decide: boolean; criterios: number }
const CHAVE = ["decisoes"];
const emAberto = (l: { status: D.Status }) => l.status === "aberta" || l.status === "revisao";
const dia = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const hoje = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
/** a chave da alternativa vira nome; texto escrito por quem decidiu fica como está */
const caminho = (e: string | null) => (e && e in D.ALTERNATIVAS ? D.ALTERNATIVAS[e as D.Alternativa].nome : e);
const PASSOS: Record<string, string> = { aprovar: "aprovou", modificar: "aprovou com mudança", rejeitar: "rejeitou", revisar: "pediu mais informação", complementar: "completou", resultado: "registrou o resultado" };
const FILTROS = { abertas: "Para decidir", sem_resultado: "Falta o resultado", todas: "Todas" } as const;
type Filtro = keyof typeof FILTROS;
const passa: Record<Filtro, (l: Linha) => boolean> = { abertas: emAberto, sem_resultado: (l) => !emAberto(l) && !l.resultado, todas: () => true };

export default function DecisoesPage() {
  const [sp, setSp] = useSearchParams(), ver = sp.get("ver"), [filtro, setFiltro] = useState<Filtro>("abertas"), [novo, setNovo] = useState<Rascunho | null>(null);
  const q = useQuery({ queryKey: CHAVE, queryFn: () => api.get<Lista>("/api/decisoes") }), abrir = (id: string | null) => setSp(id ? { ver: id } : {}, { replace: true });
  const [aba, setAba] = useState<"pedidos" | "mesa">("pedidos");
  return (
    <div className="page py-6">
      <PageHeader title="Central de Decisões" subtitle="O sistema recomenda. Quem decide é você." actions={<Button onClick={() => setNovo({})}>Novo pedido</Button>} />
      {q.data?.decide && <Tabs className="mb-5" value={aba} onChange={setAba} items={[{ value: "pedidos", label: "Pedidos", count: q.data.itens.filter(emAberto).length }, { value: "mesa", label: "Mesa" }]} />}
      {aba === "mesa" ? <Mesa levar={setNovo} /> : <>
      {!!q.data?.criterios && <p className="mb-5 rounded-2xl bg-canvas p-4 text-sm">{plural(q.data.criterios, "critério espera", "critérios esperam")} a sua aprovação para valer nas IAs. <Link to="/dna" className="font-semibold underline underline-offset-4">Abrir o DNA Estratégico</Link></p>}
      <Tabela nome="Decisões" erro={q.error} tentar={() => q.refetch()} chave={(l) => l.id} texto={(l) => `${l.titulo} ${l.cliente ?? ""} ${l.por_nome}`} placeholder="Buscar pedido ou cliente" aoAbrir={(l) => abrir(l.id)}
        itens={q.data?.itens.filter(passa[filtro])} vazio={filtro === "abertas" ? "Nenhuma decisão esperando." : "Nada por aqui ainda."}
        filtros={<div className="flex flex-wrap gap-1.5" role="group" aria-label="Mostrar">{(Object.keys(FILTROS) as Filtro[]).map((f) => <button key={f} type="button" aria-pressed={filtro === f} onClick={() => setFiltro(f)} className={cn("chip min-h-10", filtro === f && "chip-on")}>{FILTROS[f]}{q.data && f !== "todas" && <span className="tabular-nums opacity-70">{q.data.itens.filter(passa[f]).length}</span>}</button>)}</div>}
        colunas={[
          { t: "Pedido", v: (l) => <span className="block max-w-80">{l.titulo}<span className="block text-xs text-ink-muted">{D.TIPOS[l.tipo]}{l.motivo ? `: ${D.MOTIVOS[l.motivo].toLowerCase()}` : ""}</span></span>, ord: (l) => l.titulo },
          { t: "Situação", v: (l) => D.STATUS[l.status], ord: (l) => Object.keys(D.STATUS).indexOf(l.status) },
          { t: "Risco", a: "sm", v: (l) => <span className={cn(l.risco === "alto" && "font-semibold")}>{D.RISCOS[l.risco]}</span>, ord: (l) => Object.keys(D.RISCOS).indexOf(l.risco) },
          { t: "Decidir até", a: "sm", v: (l) => <span className={cn(emAberto(l) && l.prazo < hoje() && "font-semibold text-coral-600")}>{dia(l.prazo)}{emAberto(l) && l.prazo < hoje() ? ", passou" : ""}</span>, ord: (l) => l.prazo },
          { t: "Quem pediu", a: "lg", v: (l) => l.por_nome, ord: (l) => l.por_nome },
        ]} />
      </>}
      {novo && <Novo inicial={novo} onClose={() => setNovo(null)} aoAbrir={(id) => { setNovo(null); setAba("pedidos"); abrir(id); }} />}
      {ver && <Ver key={ver} id={ver} decide={!!q.data?.decide} onClose={() => abrir(null)} />}
    </div>
  );
}

const Bloco = ({ t, children }: { t: string; children: React.ReactNode }) => <section><h3 className="font-semibold">{t}</h3><div className="mt-1.5 text-sm leading-relaxed">{children}</div></section>;
const Lista = ({ itens }: { itens: string[] }) => <ul className="list-disc space-y-1 pl-5">{itens.map((x) => <li key={x}>{x}</li>)}</ul>;
function Analise({ a }: { a: D.Analise }) {
  return (
    <>
      <Bloco t="O que está acontecendo"><p>{a.acontece} {a.por_que}</p></Bloco>
      <Bloco t="O que fazer"><p className="text-base font-semibold">{a.recomendada ? D.ALTERNATIVAS[a.recomendada].nome : a.recomendacao}</p>{a.recomendada && <p className="mt-1">{a.recomendacao}</p>}
        <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">{[["Quem faz", a.quem], ["Decidir em", plural(a.prazo_dias, "dia", "dias")], ["Risco", D.RISCOS[a.risco]], ["Como saber se deu certo", a.como_validar], ["Impacto", a.impacto], ["Precisa de aprovação", "Sim, da diretoria ou do head"]].map(([t, v]) => <div key={t}><dt className="text-xs text-ink-muted">{t}</dt><dd>{v}</dd></div>)}</dl></Bloco>
      {a.alternativas.length > 1 && <Bloco t="Outros caminhos"><p>{a.alternativas.filter((x) => x !== a.recomendada).map((x) => D.ALTERNATIVAS[x].nome).join(", ")}.</p></Bloco>}
      {a.evidencias.length > 0 && <Bloco t="O que sabemos"><ul className="divide-y divide-line">{a.evidencias.map((e, i) => <li key={i} className="grid gap-x-4 py-2 sm:grid-cols-[8.5rem_1fr]"><span className={cn("text-xs leading-5 text-ink-muted", e.marca === "ausente" && "font-semibold text-ink")}>{D.MARCAS[e.marca]}</span><span className="whitespace-pre-line">{e.texto}</span></li>)}</ul></Bloco>}
    </>
  );
}

function Ver({ id, decide, onClose }: { id: string; decide: boolean; onClose: () => void }) {
  const qc = useQueryClient(), k = [...CHAVE, id], q = useQuery({ queryKey: k, queryFn: () => api.get<Ficha>(`/api/decisoes/${id}`) }), d = q.data;
  const [acao, setAcao] = useState<D.Acao | null>(null), [texto, setTexto] = useState(""), [escolhida, setEscolhida] = useState(""), [deu, setDeu] = useState<"" | "sim" | "nao">("");
  const m = useMutation({ mutationFn: ({ rota, corpo }: { rota: string; corpo: object; ok: string }) => api.post<Ficha>(`/api/decisoes/${id}/${rota}`, corpo), onError: (e) => toast.error((e as Error).message),
    onSuccess: (r, { ok }) => { qc.setQueryData(k, r); void qc.invalidateQueries({ queryKey: CHAVE, exact: true }); setAcao(null); setTexto(""); setEscolhida(""); toast.success(ok); } });
  const aberto = !!d && emAberto(d), ia = d?.leitura_ia;
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} side size="lg" title={d?.titulo ?? "Decisão"} description={d && `${D.STATUS[d.status]}. Pedido por ${d.por_nome}.`}
      footer={d && aberto && decide && !acao ? <><Button variant="ghost" onClick={() => setAcao("revisar")}>Pedir informação</Button><Button variant="ghost" onClick={() => setAcao("rejeitar")}>Rejeitar</Button><Button variant="outline" onClick={() => setAcao("modificar")}>Mudar</Button><Button onClick={() => setAcao("aprovar")}>Aprovar</Button></> : undefined}>
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !d ? <div className="flex h-40 items-center justify-center"><Spinner /></div> : (
        <div className="space-y-7">
          {acao && <form className="space-y-3 rounded-2xl bg-canvas p-4" onSubmit={(e) => { e.preventDefault(); m.mutate({ rota: "decidir", corpo: { acao, escolhida: escolhida || null, justificativa: texto }, ok: "Decisão registrada." }); }}>
            <h3 className="font-semibold">{{ aprovar: `Aprovar: ${caminho(d.analise.recomendada) ?? d.analise.recomendacao}`, modificar: "O que fica no lugar", rejeitar: "Rejeitar o pedido", revisar: "O que falta saber" }[acao]}</h3>
            {acao === "modificar" && <Field label="Caminho">{d.tipo === "cancelamento" ? <Select value={escolhida} onChange={(e) => setEscolhida(e.target.value)}><option value="">Escolher</option>{Object.entries(D.ALTERNATIVAS).map(([x, a]) => <option key={x} value={x}>{a.nome}</option>)}</Select> : <Input value={escolhida} maxLength={600} onChange={(e) => setEscolhida(e.target.value)} />}</Field>}
            <Field label={acao === "revisar" ? "Pergunta para quem pediu" : "Justificativa"}><Textarea rows={3} maxLength={2000} value={texto} onChange={(e) => setTexto(e.target.value)} /></Field>
            <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setAcao(null)}>Voltar</Button><Button type="submit" loading={m.isPending} disabled={texto.trim().length < 5 || (acao === "modificar" && !escolhida)}>Registrar</Button></div>
          </form>}
          {d.status === "revisao" && !acao && <form className="space-y-3 rounded-2xl bg-canvas p-4" onSubmit={(e) => { e.preventDefault(); m.mutate({ rota: "complementar", corpo: { texto }, ok: "Enviado para decisão." }); }}>
            <p className="text-sm"><b>Falta saber:</b> {d.historico.filter((h) => h.acao === "revisar").at(-1)?.texto}</p><Field label="Resposta"><Textarea rows={3} maxLength={2000} value={texto} onChange={(e) => setTexto(e.target.value)} /></Field>
            <div className="flex justify-end"><Button type="submit" loading={m.isPending} disabled={texto.trim().length < 5}>Completar</Button></div></form>}
          {!aberto && <Bloco t="Decisão"><p className="text-base font-semibold">{d.status === "rejeitada" ? "Pedido rejeitado" : caminho(d.escolhida)}</p>
            {d.status !== "rejeitada" && <p className="mt-1">Nada muda sozinho. {d.cliente_id ? <>Faça a mudança em <Link to="/contratos" className="font-semibold underline underline-offset-4">Contratos</Link>.</> : "Quem pediu executa."}</p>}
            {d.resultado ? <p className="mt-3"><b>{d.funcionou ? "Funcionou." : "Não funcionou."}</b> {d.resultado}</p> : <form className="mt-4 space-y-3 rounded-2xl bg-canvas p-4" onSubmit={(e) => { e.preventDefault(); m.mutate({ rota: "resultado", corpo: { resultado: texto, funcionou: deu === "sim" }, ok: "Resultado registrado." }); }}>
              <Field label="O que aconteceu depois"><Textarea rows={2} maxLength={2000} value={texto} onChange={(e) => setTexto(e.target.value)} /></Field><Field label="Funcionou?"><Select value={deu} onChange={(e) => setDeu(e.target.value as typeof deu)}><option value="">Escolher</option><option value="sim">Sim</option><option value="nao">Não</option></Select></Field>
              <div className="flex justify-end"><Button type="submit" loading={m.isPending} disabled={!deu || texto.trim().length < 5}>Registrar resultado</Button></div></form>}</Bloco>}
          <Analise a={d.analise} />
          {decide && (ia ? <Bloco t="Segunda leitura, por IA"><p>{ia.leitura}</p><p className="mt-2"><b>Recomenda:</b> {ia.recomendacao}</p>{ia.contra && <p className="mt-2"><b>Contra:</b> {ia.contra}</p>}{ia.hipoteses.length > 0 && <><p className="mt-3 font-semibold">Hipóteses</p><Lista itens={ia.hipoteses} /></>}{ia.perguntar.length > 0 && <><p className="mt-3 font-semibold">Perguntar ao cliente</p><Lista itens={ia.perguntar} /></>}</Bloco>
            : aberto && <Button variant="outline" loading={m.isPending && m.variables?.rota === "ia"} onClick={() => m.mutate({ rota: "ia", corpo: {}, ok: "Leitura pronta." })}>Pedir segunda leitura à IA</Button>)}
          {d.precedentes.length > 0 && <Bloco t="Casos parecidos"><ul className="space-y-2">{d.precedentes.map((p) => <li key={p.id}><b>{p.status === "rejeitada" ? "Rejeitado" : caminho(p.escolhida)}</b> em {dia(p.decidido_em)}. {p.resultado ? `${p.funcionou ? "Funcionou" : "Não funcionou"}: ${p.resultado}` : "Resultado ainda não registrado."}</li>)}</ul></Bloco>}
          {d.historico.length > 0 && <Bloco t="Histórico"><ul className="space-y-2">{d.historico.map((h, i) => <li key={i}><b>{h.por}</b> {PASSOS[h.acao] ?? h.acao}. {h.texto}<span className="block text-xs text-ink-muted">{dateTime(h.em)}</span></li>)}</ul></Bloco>}
        </div>)}
    </Dialog>
  );
}

function Novo({ inicial, onClose, aoAbrir }: { inicial: Rascunho; onClose: () => void; aoAbrir: (id: string) => void }) {
  const qc = useQueryClient(), clientes = useQuery({ queryKey: ["clientes-decisao"], queryFn: () => api.get<{ items: { id: string; nome: string; empresa: string | null }[] }>("/api/clientes") });
  const [f, setF] = useState({ tipo: "cancelamento" as D.Tipo, titulo: "", cliente_id: "", motivo: "" as D.Motivo | "", relato: "", recomendacao: "", risco: "medio" as D.Risco, ...inicial }), p = (x: Partial<typeof f>) => { setF({ ...f, ...x }); simular.reset(); };
  const corpo = () => ({ ...f, cliente_id: f.cliente_id || null, motivo: f.motivo || null }), erro = (e: unknown) => { toast.error((e as Error).message); };
  const simular = useMutation({ mutationFn: () => api.post<D.Analise>("/api/decisoes/simular", corpo()), onError: erro });
  const criar = useMutation({ mutationFn: () => api.post<{ id: string }>("/api/decisoes", corpo()), onError: erro, onSuccess: (r) => { void qc.invalidateQueries({ queryKey: CHAVE, exact: true }); toast.success("Pedido enviado para decisão."); aoAbrir(r.id); } });
  const cancela = f.tipo === "cancelamento", pronto = f.relato.trim().length >= 10 && (cancela ? !!f.motivo : f.titulo.trim().length >= 3 && f.recomendacao.trim().length >= 10);
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} size="lg" title="Novo pedido" description="Simular mostra a análise sem gravar nem avisar ninguém."
      footer={<><Button variant="outline" disabled={!pronto} loading={simular.isPending} onClick={() => simular.mutate()}>Simular</Button><Button disabled={!pronto || (cancela && !f.cliente_id)} loading={criar.isPending} onClick={() => criar.mutate()}>Enviar para decisão</Button></>}>
      <div className="space-y-4">
        <Field label="Tipo"><Select value={f.tipo} onChange={(e) => p({ tipo: e.target.value as D.Tipo })}>{Object.entries(D.TIPOS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></Field>
        <Field label={cancela ? "Cliente" : "Cliente (opcional)"}><Select value={f.cliente_id} onChange={(e) => p({ cliente_id: e.target.value })}><option value="">Escolher</option>{clientes.data?.items.map((c) => <option key={c.id} value={c.id}>{c.empresa || c.nome}</option>)}</Select></Field>
        {cancela ? <Field label="Motivo que o cliente deu"><Select value={f.motivo} onChange={(e) => p({ motivo: e.target.value as D.Motivo })}><option value="">Escolher</option>{Object.entries(D.MOTIVOS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></Field>
          : <Field label="Título"><Input maxLength={160} value={f.titulo} onChange={(e) => p({ titulo: e.target.value })} /></Field>}
        <Field label={cancela ? "O que ele disse" : "O que está acontecendo"}><Textarea rows={3} maxLength={2000} value={f.relato} onChange={(e) => p({ relato: e.target.value })} /></Field>
        {!cancela && <><Field label="O que você recomenda"><Textarea rows={2} maxLength={1000} value={f.recomendacao} onChange={(e) => p({ recomendacao: e.target.value })} /></Field>
          <Field label="Risco"><Select value={f.risco} onChange={(e) => p({ risco: e.target.value as D.Risco })}>{Object.entries(D.RISCOS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></Field></>}
        {simular.data && <div className="space-y-6 border-t border-line pt-5" aria-live="polite"><p className="text-sm font-semibold">Simulação. Nada foi gravado.</p><Analise a={simular.data} /></div>}
      </div>
    </Dialog>
  );
}

/** o que a Mesa leva para um pedido: já vem escrito, a pessoa confere antes de enviar */
type Rascunho = Partial<{ tipo: D.Tipo; titulo: string; cliente_id: string; relato: string; recomendacao: string; risco: D.Risco }>;
interface Mesa { clientes: { cliente_id: string; cliente: string; consultor: string; observado: string[]; principal: B.HipoteseK; confianca: B.Confianca }[] }
interface Entrando { items: { cliente_id: string; nome: string; consultor: string | null; decisao: DNA.Decisao | null }[] }
const URGENTE = ["reconectar", "cobrar_cliente", "destravar", "recuperar"];
const Secao = ({ t, sub, children }: { t: string; sub: string; children: React.ReactNode }) => <section><h2 className="text-lg font-semibold">{t}</h2><p className="text-sm text-ink-muted">{sub}</p><div className="mt-3">{children}</div></section>;
const Linha = ({ titulo, texto, acao }: { titulo: React.ReactNode; texto: React.ReactNode; acao?: () => void }) => <li className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-3 text-sm"><div className="min-w-0 max-w-3xl flex-1 basis-72"><p className="font-semibold">{titulo}</p><p className="mt-0.5 leading-relaxed">{texto}</p></div>{acao && <Button size="sm" variant="outline" onClick={acao}>Levar para decisão</Button>}</li>;
const Nada = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-ink-muted">{children}</p>;

/** o uso do produto e do serviço pelos clientes de consultoria, numa tela. Cada linha vira um pedido escrito, que a pessoa confere antes de enviar. */
function Mesa({ levar }: { levar: (r: Rascunho) => void }) {
  const mv = useMerovingio(), m = useQuery({ queryKey: ["decisoes-mesa"], queryFn: () => api.get<Mesa>("/api/decisoes/mesa") }), o = useQuery({ queryKey: ["onboarding-clientes"], queryFn: () => api.get<Entrando>("/api/onboarding/clientes") });
  const urgentes = (mv.data?.leituras ?? []).filter((l) => URGENTE.includes(l.arquetipo.k)).sort((a, b) => URGENTE.indexOf(a.arquetipo.k) - URGENTE.indexOf(b.arquetipo.k)).slice(0, 10);
  const parados = (o.data?.items ?? []).filter((l) => l.decisao);
  const carregando = (x: { isLoading: boolean; error: unknown; refetch: () => unknown }) => x.error ? <LoadError error={x.error} retry={() => void x.refetch()} /> : x.isLoading ? <Spinner /> : null;
  return (
    <div className="space-y-10">
      <Secao t="Entrando" sub="Clientes novos que pararam no onboarding e o que fazer com cada um.">
        {carregando(o) ?? (parados.length ? <ul className="divide-y divide-line border-y border-line">{parados.map((l) => <Linha key={l.cliente_id} titulo={<>{l.nome} <span className="font-normal text-ink-muted">· {l.decisao!.diagnostico}{l.consultor ? ` · ${l.consultor}` : ""}</span></>} texto={<>{l.decisao!.acao} <Link to="/onboarding" className="font-semibold underline underline-offset-4">Abrir no onboarding</Link></>} />)}</ul> : <Nada>Ninguém parado na entrada.</Nada>)}
      </Secao>
      <Secao t="Carteira" sub="Leitura do Merovíngio: os contratos em que o cliente está usando menos o serviço, e a próxima jogada.">
        {carregando(mv) ?? <>{mv.data && <p className="mb-2 text-sm">{mv.data.padroes.leitura}</p>}
          {urgentes.length ? <ul className="divide-y divide-line border-y border-line">{urgentes.map((l) => { const j = l.caminho.jogadas[0]; return <Linha key={l.contrato_id} titulo={<>{l.cliente} <span className="font-normal text-ink-muted">· {l.arquetipo.rotulo} · {l.consultor}</span></>} texto={<>{l.arquetipo.tese}{j && <> <b>Próxima jogada:</b> {j.titulo}.</>}</>}
            acao={() => levar({ tipo: "outro", cliente_id: l.cliente_id, titulo: `${l.arquetipo.rotulo}: ${l.cliente}`, relato: `${l.arquetipo.tese} ${l.cadeia_causal.map((x) => x.elo).join(" ")}`.slice(0, 2000), recomendacao: j ? `${j.titulo}. ${j.detalhe}`.slice(0, 1000) : "" })} />; })}</ul> : <Nada>Nenhum contrato em situação urgente.</Nada>}</>}
      </Secao>
      <Secao t="Clientes que mudaram" sub="Comparados com eles mesmos nas últimas 8 semanas. A causa é hipótese até alguém confirmar.">
        {carregando(m) ?? (m.data!.clientes.length ? <ul className="divide-y divide-line border-y border-line">{m.data!.clientes.map((c) => <Linha key={c.cliente_id} titulo={<>{c.cliente} <span className="font-normal text-ink-muted">· {c.consultor}</span></>} texto={<>{c.observado.join(" ")} <b>Investigar:</b> {B.HIPOTESES[c.principal].nome.toLowerCase()} ({B.CONFIANCA[c.confianca].toLowerCase()}).</>}
          acao={() => levar({ tipo: "outro", cliente_id: c.cliente_id, titulo: `Mudança de comportamento: ${c.cliente}`, relato: c.observado.join(" "), recomendacao: B.HIPOTESES[c.principal].acao })} />)}</ul> : <Nada>Nenhum cliente mudou em relação ao próprio histórico.</Nada>)}
      </Secao>
    </div>
  );
}
