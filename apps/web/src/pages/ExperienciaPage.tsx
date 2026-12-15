/**
 * Gestão › Experiência do cliente: como os clientes usam o painel, quem está com dificuldade, onde travam, o que disseram
 * ("Foi fácil?") e o plano de melhorias com o antes e depois. Regras em domain/experiencia.ts.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { experiencia as X } from "@place2u/domain";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { Badge, Button, Dialog, Empty, Field, LoadError, PageHeader, Select, Spinner, Tabs, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";

type Sinal = { k: X.Sinal; texto: string; area: string | null };
interface Painel {
  dias: number; clarity: boolean;
  numeros: { clientes_ativos: number; entraram_7d: number; nunca_entraram: number; com_dificuldade: number; atencao: number; esforco: { n: number; media: number | null; facil_pct: number | null }; problemas: number; cliques: number };
  semanas: { semana: string; clientes: number }[];
  funil: { passo: string; titulo: string; chegaram: number; fizeram: number }[];
  areas: { area: string; nome: string; clientes: number; cliques: number; raiva: number; mortos: number; erros: number; problemas: number; taxa: number | null }[];
  cliques: { area: string; nome_area: string; alvo: string; n: number; clientes: number; raiva: number; mortos: number }[];
  erros: { mensagem: string; nome_area: string; n: number; clientes: number; ultimo: string }[];
  tempo: { rota: string; segundos: number; visitas: number }[];
  momentos: { momento: X.Momento; nome: string; n: number; media: number | null; facil_pct: number | null; confiavel: boolean }[];
  notas: { momento_nome: string; nota: number; texto: string | null; em: string; cliente: string; cliente_id: string }[];
  clientes: { id: string; nome: string; consultor: string | null; ultimo_acesso: string | null; nivel: X.Nivel; sinais: Sinal[]; alertas: { sinal: string; avisado_em: string; tratado_em: string | null; tratado_nome: string | null; tratado_texto: string | null }[] }[];
  achados: X.Achado[];
}
interface Melhoria { id: string; area: string | null; nome_area: string; problema: string; mudanca: string; status: X.StatusMelhoria; antes: X.Medida | null; depois: X.Medida | null; comparacao: { pronto: boolean; texto: string; veredito?: string } | null; resultado: string | null; por_nome: string; criado_em: string; no_ar_em: string | null }
type Aba = "analise" | "clientes" | "telas" | "disseram" | "plano";
const TOM: Record<X.Nivel, string> = { dificuldade: "bg-coral-500/15 text-coral-700 ring-coral-500/30", atencao: "bg-amber-500/15 text-amber-800 ring-amber-500/30", bem: "bg-surface text-ink-muted ring-line" };
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
const min = (s: number) => (s >= 3600 ? `${Math.round(s / 360) / 10} h` : `${Math.max(1, Math.round(s / 60))} min`);
const quando = (d: string | null) => { if (!d) return "Nunca"; const n = Math.floor((Date.now() - Date.parse(d)) / 86400_000); return n === 0 ? "Hoje" : n === 1 ? "Ontem" : `Há ${n} dias`; };

export default function ExperienciaPage() {
  const qc = useQueryClient(), [dias, setDias] = useState(30), [aba, setAba] = useState<Aba>("analise");
  const [nova, setNova] = useState<{ area: string | null; problema: string; mudanca: string } | null>(null);
  const q = useQuery({ queryKey: ["experiencia", dias], queryFn: () => api.get<Painel>(`/api/experiencia?dias=${dias}`) });
  const m = useQuery({ queryKey: ["experiencia-melhorias"], queryFn: () => api.get<{ items: Melhoria[] }>("/api/experiencia/melhorias") });
  const salvar = useMutation({
    mutationFn: (x: { id?: string; corpo: object }) => (x.id ? api.patch<{ items: Melhoria[] }>(`/api/experiencia/melhorias/${x.id}`, x.corpo) : api.post<{ items: Melhoria[] }>("/api/experiencia/melhorias", x.corpo)),
    onSuccess: (r, x) => { qc.setQueryData(["experiencia-melhorias"], r); if (!x.id) { setNova(null); setAba("plano"); toast.success("Melhoria no plano."); } },
    onError: (e) => toast.error((e as Error).message),
  });
  const d = q.data, n = d?.numeros;
  const abertas = (m.data?.items ?? []).filter((x) => !["feita", "descartada"].includes(x.status)).length;
  return (
    <div className="page py-6">
      <PageHeader title="Experiência do cliente" subtitle="Como os clientes usam o painel, onde travam e o que mudar."
        actions={<><Select aria-label="Período" value={String(dias)} onChange={(e) => setDias(Number(e.target.value))}><option value="7">7 dias</option><option value="30">30 dias</option><option value="90">90 dias</option></Select>
          <Button onClick={() => setNova({ area: null, problema: "", mudanca: "" })}>Nova melhoria</Button></>} />
      <Tabs<Aba> className="mb-5" value={aba} onChange={setAba} items={[{ value: "analise", label: "Análise" }, { value: "clientes", label: "Clientes", count: n ? n.com_dificuldade + n.atencao : undefined },
        { value: "telas", label: "Telas e cliques" }, { value: "disseram", label: "O que disseram" }, { value: "plano", label: "Plano de melhorias", count: abertas || undefined }]} />
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !d || !n ? <div className="flex h-40 items-center justify-center"><Spinner className="h-7 w-7" /></div> : (
        <>
          {aba === "analise" && <div className="space-y-8">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y border-line py-5 text-sm sm:grid-cols-3 lg:grid-cols-6">
              {[["Clientes ativos", n.clientes_ativos, ""], ["Entraram na semana", n.entraram_7d, pct(n.entraram_7d, n.clientes_ativos)], ["Nunca abriram o painel", n.nunca_entraram, pct(n.nunca_entraram, n.clientes_ativos)],
                ["Com dificuldade", n.com_dificuldade, n.atencao ? `${n.atencao} pedem atenção` : ""], ["Nota de esforço", n.esforco.media ?? "—", n.esforco.n ? `${n.esforco.n} respostas, ${n.esforco.facil_pct}% acharam fácil` : "Sem respostas ainda"],
                ["Problemas a cada 100 cliques", n.cliques >= X.MIN_CLIQUES ? Math.round((n.problemas / n.cliques) * 1000) / 10 : "—", `${n.cliques} cliques no período`]].map(([l, v, s]) => (
                <div key={l as string}><dt className="text-ink-muted">{l}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{v}</dd>{s && <dd className="text-xs text-ink-muted">{s}</dd>}</div>))}
            </dl>
            {!d.clarity && <p className="text-sm text-ink-muted">Mapa de calor e gravações das sessões: cole o código do Microsoft Clarity em <Link className="font-semibold text-ink underline underline-offset-4" to="/integracoes">Integrações</Link>.</p>}
            <section>
              <h2 className="mb-3 font-semibold">O que fazer primeiro</h2>
              {!d.achados.length ? <p className="text-sm text-ink-muted">Nada pedindo ação agora. Com mais uso do painel, a análise aponta onde os clientes travam.</p> : (
                <ol className="divide-y divide-line border-y border-line">{d.achados.map((a, i) => (
                  <li key={a.titulo} className="flex flex-wrap items-start gap-x-6 gap-y-2 py-4 text-sm">
                    <span className="w-6 font-semibold tabular-nums text-ink-muted">{i + 1}.</span>
                    <div className="min-w-0 flex-1 basis-72"><p className="font-semibold">{a.titulo}</p><p className="text-ink-muted">{a.evidencia}</p><p className="mt-1">{a.sugestao}</p></div>
                    <Button size="sm" variant="outline" onClick={() => setNova({ area: a.area, problema: `${a.titulo}. ${a.evidencia}`, mudanca: "" })}>Pôr no plano</Button>
                  </li>))}</ol>)}
            </section>
            <div className="grid gap-8 lg:grid-cols-2">
              <section>
                <h2 className="mb-3 font-semibold">Onboarding: onde os clientes param</h2>
                {!d.funil.length ? <p className="text-sm text-ink-muted">Nenhum cliente novo passou pelo onboarding nos últimos 6 meses.</p> : (
                  <table className="w-full text-sm"><thead><tr className="text-left text-xs text-ink-muted"><th className="pb-2 font-normal">Passo</th><th className="pb-2 text-right font-normal">Chegaram</th><th className="pb-2 text-right font-normal">Concluíram</th></tr></thead>
                    <tbody className="divide-y divide-line">{d.funil.map((f) => <tr key={f.passo}><td className="py-2 pr-3">{f.titulo}</td><td className="py-2 text-right tabular-nums">{f.chegaram}</td>
                      <td className={cn("py-2 text-right tabular-nums", f.fizeram < f.chegaram && "font-semibold text-coral-700")}>{f.fizeram} ({pct(f.fizeram, f.chegaram)})</td></tr>)}</tbody></table>)}
              </section>
              <section>
                <h2 className="mb-3 font-semibold">"Foi fácil?" por momento</h2>
                <table className="w-full text-sm"><thead><tr className="text-left text-xs text-ink-muted"><th className="pb-2 font-normal">Momento</th><th className="pb-2 text-right font-normal">Respostas</th><th className="pb-2 text-right font-normal">Nota média</th><th className="pb-2 text-right font-normal">Acharam fácil</th></tr></thead>
                  <tbody className="divide-y divide-line">{d.momentos.map((x) => <tr key={x.momento}><td className="py-2 pr-3">{x.nome}</td><td className="py-2 text-right tabular-nums">{x.n}</td>
                    <td className="py-2 text-right tabular-nums">{x.media ?? "—"}{x.n > 0 && !x.confiavel && <span className="text-xs text-ink-muted"> (poucas)</span>}</td><td className="py-2 text-right tabular-nums">{x.facil_pct === null ? "—" : `${x.facil_pct}%`}</td></tr>)}</tbody></table>
                <h2 className="mb-3 mt-8 font-semibold">Clientes que entraram, por semana</h2>
                {!d.semanas.length ? <p className="text-sm text-ink-muted">Sem acessos registrados nas últimas 8 semanas.</p> : (
                  <ul className="space-y-1.5 text-sm">{d.semanas.map((s) => { const max = Math.max(...d.semanas.map((x) => x.clientes)); return (
                    <li key={s.semana} className="flex items-center gap-3"><span className="w-20 shrink-0 tabular-nums text-ink-muted">{s.semana.slice(8, 10)}/{s.semana.slice(5, 7)}</span>
                      <span className="h-2.5 rounded-full bg-brand-700" style={{ width: `${Math.max(4, (s.clientes / max) * 70)}%` }} aria-hidden /><span className="tabular-nums">{s.clientes}</span></li>); })}</ul>)}
              </section>
            </div>
          </div>}

          {aba === "clientes" && (!d.clientes.length ? <Empty title="Nenhum cliente com contrato ativo." /> : (
            <div className="scroll-x"><table className="w-full min-w-[760px] text-sm"><caption className="sr-only">Clientes e sinais de dificuldade</caption>
              <thead><tr className="text-left text-xs text-ink-muted"><th className="pb-2 font-normal">Cliente</th><th className="pb-2 font-normal">Situação</th><th className="pb-2 font-normal">O que aconteceu</th><th className="pb-2 font-normal">Último acesso</th><th className="pb-2 font-normal">Aviso</th></tr></thead>
              <tbody className="divide-y divide-line">{d.clientes.map((c) => (
                <tr key={c.id} className="align-top"><td className="py-3 pr-4"><Link to={`/clientes/${c.id}`} className="font-semibold hover:underline">{c.nome}</Link>{c.consultor && <span className="block text-xs text-ink-muted">{c.consultor}</span>}</td>
                  <td className="py-3 pr-4"><Badge tone={TOM[c.nivel]}>{X.NIVEIS[c.nivel]}</Badge></td>
                  <td className="py-3 pr-4">{c.sinais.length ? <ul className="space-y-1">{c.sinais.map((s) => <li key={s.k}>{s.texto}</li>)}</ul> : <span className="text-ink-muted">—</span>}</td>
                  <td className="whitespace-nowrap py-3 pr-4">{quando(c.ultimo_acesso)}</td>
                  <td className="py-3 text-xs text-ink-muted">{c.alertas.length ? c.alertas.map((a) => <span key={a.sinal} className="block">{X.SINAIS[a.sinal as X.Sinal]?.nome}: {a.tratado_em ? `tratado por ${a.tratado_nome}` : `avisado ${quando(a.avisado_em).toLowerCase()}`}</span>) : "—"}</td></tr>))}</tbody></table></div>))}

          {aba === "telas" && <div className="space-y-8">
            <section><h2 className="mb-1 font-semibold">Atrito por parte do painel</h2><p className="mb-3 text-sm text-ink-muted">Clique repetido e erro contam dobrado. Com menos de {X.MIN_CLIQUES} cliques a taxa não aparece.</p>
              {!d.areas.length ? <p className="text-sm text-ink-muted">Ainda sem cliques registrados no período. A medição começou com esta versão.</p> : (
                <div className="scroll-x"><table className="w-full min-w-[640px] text-sm"><thead><tr className="text-left text-xs text-ink-muted"><th className="pb-2 font-normal">Parte</th><th className="pb-2 text-right font-normal">Clientes</th><th className="pb-2 text-right font-normal">Cliques</th><th className="pb-2 text-right font-normal">Repetidos</th><th className="pb-2 text-right font-normal">Sem resposta</th><th className="pb-2 text-right font-normal">Erros</th><th className="pb-2 text-right font-normal">A cada 100</th><th /></tr></thead>
                  <tbody className="divide-y divide-line">{d.areas.map((a) => <tr key={a.area}><td className="py-2 pr-3 font-medium">{a.nome}</td>{[a.clientes, a.cliques, a.raiva, a.mortos, a.erros].map((v, i) => <td key={i} className="py-2 text-right tabular-nums">{v}</td>)}
                    <td className={cn("py-2 text-right font-semibold tabular-nums", (a.taxa ?? 0) >= 5 && "text-coral-700")}>{a.taxa ?? "—"}</td>
                    <td className="py-2 pl-3 text-right"><button type="button" className="text-xs font-semibold underline underline-offset-4" onClick={() => setNova({ area: a.area, problema: `${a.nome}: ${a.problemas} problemas em ${a.cliques} cliques.`, mudanca: "" })}>Pôr no plano</button></td></tr>)}</tbody></table></div>)}
            </section>
            <section><h2 className="mb-1 font-semibold">Mapa de cliques</h2><p className="mb-3 text-sm text-ink-muted">Onde os clientes mais clicam. O mapa de calor visual e as gravações ficam no Microsoft Clarity.</p>
              {!d.cliques.length ? <p className="text-sm text-ink-muted">Sem cliques no período.</p> : (
                <div className="scroll-x"><table className="w-full min-w-[600px] text-sm"><thead><tr className="text-left text-xs text-ink-muted"><th className="pb-2 font-normal">Clicou em</th><th className="pb-2 font-normal">Parte</th><th className="pb-2 text-right font-normal">Cliques</th><th className="pb-2 text-right font-normal">Clientes</th><th className="pb-2 text-right font-normal">Repetidos</th><th className="pb-2 text-right font-normal">Sem resposta</th></tr></thead>
                  <tbody className="divide-y divide-line">{d.cliques.map((c) => <tr key={c.area + c.alvo}><td className="max-w-xs truncate py-2 pr-3">{c.alvo}</td><td className="py-2 pr-3 text-ink-muted">{c.nome_area}</td>{[c.n, c.clientes].map((v, i) => <td key={i} className="py-2 text-right tabular-nums">{v}</td>)}
                    <td className={cn("py-2 text-right tabular-nums", c.raiva > 0 && "font-semibold text-coral-700")}>{c.raiva}</td><td className={cn("py-2 text-right tabular-nums", c.mortos > 0 && "font-semibold text-coral-700")}>{c.mortos}</td></tr>)}</tbody></table></div>)}
            </section>
            <div className="grid gap-8 lg:grid-cols-2">
              <section><h2 className="mb-3 font-semibold">Mensagens de erro que os clientes viram</h2>
                {!d.erros.length ? <p className="text-sm text-ink-muted">Nenhuma no período.</p> : <ul className="divide-y divide-line border-y border-line text-sm">{d.erros.map((e) => <li key={e.mensagem + e.nome_area} className="py-2"><p>{e.mensagem}</p><p className="text-xs text-ink-muted">{e.n} vezes, {e.clientes} {e.clientes === 1 ? "cliente" : "clientes"}. Última: {dateTime(e.ultimo)}</p></li>)}</ul>}
              </section>
              <section><h2 className="mb-3 font-semibold">Tempo dos clientes por tela</h2>
                {!d.tempo.length ? <p className="text-sm text-ink-muted">Sem tempo registrado.</p> : <table className="w-full text-sm"><tbody className="divide-y divide-line">{d.tempo.map((t) => <tr key={t.rota}><td className="py-2 pr-3">{t.rota.replace("/c/:token", "Painel (link)").replace("/meu", "Painel (login)")}</td><td className="py-2 text-right tabular-nums">{min(t.segundos)}</td><td className="py-2 text-right tabular-nums text-ink-muted">{t.visitas} visitas</td></tr>)}</tbody></table>}
              </section>
            </div>
          </div>}

          {aba === "disseram" && (!d.notas.length ? <Empty title="Nenhuma resposta ainda.">O cliente responde "Foi fácil?" ao terminar o onboarding, marcar uma reunião e concluir uma tarefa, uma vez por mês em cada momento.</Empty> : (
            <ul className="divide-y divide-line border-y border-line">{d.notas.map((x, i) => (
              <li key={i} className="flex flex-wrap items-start gap-x-6 gap-y-1 py-3 text-sm"><span className={cn("w-10 text-lg font-semibold tabular-nums", x.nota <= 2 && "text-coral-700")}>{x.nota}</span>
                <div className="min-w-0 flex-1 basis-72"><p>{x.texto ? `“${x.texto}”` : <span className="text-ink-muted">Sem comentário.</span>}</p><p className="text-xs text-ink-muted"><Link to={`/clientes/${x.cliente_id}`} className="hover:underline">{x.cliente}</Link>, {x.momento_nome.toLowerCase()}, {dateTime(x.em)}</p></div></li>))}</ul>))}

          {aba === "plano" && (m.error ? <LoadError error={m.error} retry={() => m.refetch()} /> : !m.data ? <Spinner /> : !m.data.items.length ? <Empty title="Nenhuma melhoria no plano." action={<Button onClick={() => setNova({ area: null, problema: "", mudanca: "" })}>Nova melhoria</Button>}>Comece pela análise: cada achado pode virar uma melhoria, e o sistema mede o antes e o depois.</Empty> : (
            <ul className="divide-y divide-line border-y border-line">{m.data.items.map((x) => (
              <li key={x.id} className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3 py-4 text-sm">
                <div className="min-w-0 max-w-2xl flex-1 basis-80"><p className="text-xs text-ink-muted">{x.nome_area}. {x.por_nome}, {dateTime(x.criado_em)}</p><p className="mt-1"><b>Problema:</b> {x.problema}</p><p><b>Mudança:</b> {x.mudanca}</p>
                  {x.antes && <p className="mt-1 text-ink-muted">Antes (30 dias): {x.antes.taxa ?? "—"} problemas a cada 100 cliques{x.antes.nota !== null ? `, nota ${x.antes.nota}` : ""}.</p>}
                  {x.comparacao && <p className={cn("mt-1", x.comparacao.veredito === "Melhorou" ? "font-semibold text-emerald-700" : x.comparacao.veredito === "Piorou" ? "font-semibold text-coral-700" : "text-ink-muted")}>{x.comparacao.texto}</p>}
                  {x.resultado && <p className="mt-1"><b>Conclusão:</b> {x.resultado}</p>}</div>
                <Select aria-label="Situação" className="w-44" value={x.status} onChange={(e) => {
                  const status = e.target.value as X.StatusMelhoria, resultado = status === "feita" ? prompt("Em uma frase: o que aprendemos com esta mudança?") ?? undefined : undefined;
                  salvar.mutate({ id: x.id, corpo: { status, ...(resultado ? { resultado } : {}) } });
                }}>{Object.entries(X.STATUS_MELHORIA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
              </li>))}</ul>))}
        </>
      )}
      <Dialog open={!!nova} onOpenChange={(v) => !v && setNova(null)} title="Nova melhoria" footer={<><Button variant="ghost" onClick={() => setNova(null)}>Cancelar</Button><Button loading={salvar.isPending} onClick={() => nova && salvar.mutate({ corpo: nova })}>Pôr no plano</Button></>}>
        {nova && <div className="space-y-4">
          <Field label="Parte do painel"><Select value={nova.area ?? ""} onChange={(e) => setNova({ ...nova, area: e.target.value || null })}><option value="">Painel todo</option>{Object.entries(X.AREAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Problema (o que os dados ou o cliente mostraram)"><Textarea rows={3} value={nova.problema} onChange={(e) => setNova({ ...nova, problema: e.target.value })} /></Field>
          <Field label="Mudança (uma coisa só, para dar para medir)"><Textarea rows={3} value={nova.mudanca} onChange={(e) => setNova({ ...nova, mudanca: e.target.value })} /></Field>
          <p className="text-xs text-ink-muted">O sistema guarda como esta parte está agora. Quando a mudança entrar no ar, ele compara depois de {X.DIAS_PARA_MEDIR} dias.</p>
        </div>}
      </Dialog>
    </div>
  );
}
