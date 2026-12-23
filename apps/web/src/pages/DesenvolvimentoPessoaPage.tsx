/**
 * Ficha de desenvolvimento de uma pessoa: perfil (DISC, status, capacidade, mentor, prontidão), carteira com a saúde de cada
 * contrato, matriz de competências com histórico e a linha do tempo de 1:1 e feedback com o combinado e a data para conferir.
 * O ciclo fecha quando o supervisor confere o combinado e anota a evolução observada.
 */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronLeft } from "lucide-react";
import { type saude, desenvolvimento as D } from "@place2u/domain";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import type { Especialista } from "@/lib/agenda";
import { Badge, Button, Field, Input, LoadError, PageHeader, Select, Spinner, Switch, Textarea } from "@/components/ui";
import { DiscBarras } from "@/components/DiscBarras";
import { cn } from "@/lib/cn";
import { COR_SAUDE, TOM_STATUS } from "./DesenvolvimentoPage";

interface Registro { id: string; tipo: D.TipoRegistro; data: string; situacao: string | null; traco_disc: D.Traco | null; feedback: string | null; combinado: string | null; reavaliar_em: string | null; evolucao: string | null; reavaliado_em: string | null; autor: string | null }
interface Ficha {
  hoje: string;
  pessoa: { id: string; nome: string; cargo: string | null; area: string | null; canais: string[]; disc: D.Disc | null; status_dev: D.StatusDev | null; pode_contar?: D.PossoContar[]; inicio_informado: string | null; data_entrada: string | null; aniversario: string | null;
    capacidade: number | null; capacidade_consultoria: number | null; capacidade_assessoria: number | null; mentor_id: string | null; mentor_nome: string | null; interesse_consultor: boolean;
    prontidao: Record<string, string>; matriz: string | null; matriz_efetiva: string | null; meses: number | null };
  competencias: { id: string; nome: string }[]; matrizes: string[];
  avaliacoes: { competencia_id: string; nome: string; nota: number; em: string }[];
  registros: Registro[];
  carteira: { contrato_id: string; cliente_id: string; cliente: string; tipo: string; fim: string; arquetipo: { rotulo: string; emoji: string; tese: string }; cor: saude.Cor; motivo: string | null }[];
}
const n = (s: string) => (s === "" ? null : Number(s));

export default function DesenvolvimentoPessoaPage() {
  const { id = "" } = useParams();
  const me = useMe();
  const gestao = !!(me.data?.isAdmin || me.data?.papel === "head");
  const q = useQuery({ queryKey: ["dev-pessoa", id], queryFn: () => api.get<Ficha>(`/api/desenvolvimento/pessoas/${id}`) });
  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data) return <div className="flex h-[40vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  const { pessoa: p } = q.data;
  const st = p.status_dev ? D.STATUS_DEV[p.status_dev] : null;
  return (
    <div className="page py-6">
      {gestao && <Link to="/desenvolvimento" className="mb-2 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ChevronLeft className="h-4 w-4" />Acompanhamento de contratos</Link>}
      <PageHeader title={p.nome} subtitle={[p.cargo, p.area, p.meses != null && `${p.meses} meses de contrato`, p.mentor_nome && `ponto focal: ${p.mentor_nome}`].filter(Boolean).join(" · ")}
        actions={st ? <Badge tone={TOM_STATUS[st.tom]}>{st.rotulo}</Badge> : undefined} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          {gestao ? <Perfil ficha={q.data} /> : <PerfilLeitura ficha={q.data} />}
          <Carteira ficha={q.data} />
        </div>
        <div className="space-y-6">
          <Competencias ficha={q.data} gestao={gestao} />
          <Registros ficha={q.data} gestao={gestao} />
        </div>
      </div>
    </div>
  );
}

function Perfil({ ficha }: { ficha: Ficha }) {
  const p = ficha.pessoa, qc = useQueryClient();
  const equipe = useQuery({ queryKey: ["especialistas"], queryFn: () => api.get<{ items: Especialista[] }>("/api/especialistas") });
  const inicial = () => ({ status_dev: p.status_dev ?? "", pode_contar: p.pode_contar ?? [], matriz: p.matriz ?? "", data_entrada: p.data_entrada ?? p.inicio_informado ?? "", aniversario: p.aniversario ?? "", capacidade_consultoria: p.capacidade_consultoria?.toString() ?? "", capacidade_assessoria: p.capacidade_assessoria?.toString() ?? "",
    mentor_id: p.mentor_id ?? "", D: p.disc?.D.toString() ?? "", I: p.disc?.I.toString() ?? "", S: p.disc?.S.toString() ?? "", C: p.disc?.C.toString() ?? "", interesse_consultor: p.interesse_consultor, prontidao: p.prontidao ?? {} });
  const [f, setF] = useState(inicial);
  useEffect(() => setF(inicial()), [ficha]); // eslint-disable-line react-hooks/exhaustive-deps
  const st = f.status_dev ? D.STATUS_DEV[f.status_dev as D.StatusDev] : null;
  const discVazio = [f.D, f.I, f.S, f.C].every((x) => x === "");
  const salvar = useMutation({
    mutationFn: () => api.patch(`/api/desenvolvimento/pessoas/${p.id}`, {
      status_dev: f.status_dev || null, pode_contar: f.pode_contar, matriz: f.matriz || null, data_entrada: f.data_entrada || null, aniversario: f.aniversario || null,
      capacidade_consultoria: n(f.capacidade_consultoria), capacidade_assessoria: n(f.capacidade_assessoria), mentor_id: f.mentor_id || null,
      disc: discVazio ? null : { D: Number(f.D || 0), I: Number(f.I || 0), S: Number(f.S || 0), C: Number(f.C || 0) },
      interesse_consultor: f.interesse_consultor, prontidao: f.prontidao,
    }),
    onSuccess: () => { toast.success("Perfil salvo."); qc.invalidateQueries({ queryKey: ["dev-pessoa", p.id] }); qc.invalidateQueries({ queryKey: ["desenvolvimento"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <section className="card p-5">
      <div className="flex items-center justify-between"><h2 className="text-lg font-semibold tracking-tight">Perfil</h2><Button size="sm" loading={salvar.isPending} onClick={() => salvar.mutate()}>Salvar</Button></div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Status" className="sm:col-span-2" hint={st ? `${st.explica} Exemplo: ${st.exemplo}` : "Escolha pela entrega do contrato, não pela pessoa."}><Select value={f.status_dev} onChange={(e) => setF({ ...f, status_dev: e.target.value })}><option value="">Sem status</option>{Object.entries(D.STATUS_DEV).map(([k, s]) => <option key={k} value={k}>{s.rotulo}</option>)}</Select></Field>
        <fieldset className="sm:col-span-2">
          <legend className="label">Posso contar para</legend>
          {f.status_dev === "operacional" ? <p className="text-sm text-ink-muted">Só execução do contrato.</p> : (
            <div className="flex flex-wrap gap-2">{(Object.entries(D.POSSO_CONTAR) as [D.PossoContar, string][]).map(([k, l]) => { const on = f.pode_contar.includes(k); return (
              <button key={k} type="button" aria-pressed={on} className={cn("chip h-9 px-3 text-sm", on && "chip-on")} onClick={() => setF({ ...f, pode_contar: on ? f.pode_contar.filter((x) => x !== k) : [...f.pode_contar, k] })}>{l}</button>); })}</div>)}
          <span className="hint block">Só a liderança vê esta marcação.</span>
        </fieldset>
        <Field label="Requisitos técnicos" hint={!f.matriz && p.matriz_efetiva ? `Pela função contratada: ${p.matriz_efetiva}` : undefined}><Select value={f.matriz} onChange={(e) => setF({ ...f, matriz: e.target.value })}><option value="">Os do escopo contratado</option>{ficha.matrizes.map((m) => <option key={m} value={m}>{m}</option>)}</Select></Field>
        <Field label="Início do contrato" hint={!p.data_entrada && p.inicio_informado ? `O parceiro informou ${p.inicio_informado.split("-").reverse().join("/")}. Salve a data para confirmar.` : undefined}><Input type="date" value={f.data_entrada} onChange={(e) => setF({ ...f, data_entrada: e.target.value })} /></Field>
        <Field label="Aniversário (DD/MM, opcional)"><Input value={f.aniversario} onChange={(e) => setF({ ...f, aniversario: e.target.value })} placeholder="25/03" maxLength={5} /></Field>
        <Field label="Capacidade · consultoria" hint={p.capacidade != null ? `Capacidade única hoje: ${p.capacidade}` : undefined}><Input type="number" min={0} value={f.capacidade_consultoria} onChange={(e) => setF({ ...f, capacidade_consultoria: e.target.value })} /></Field>
        <Field label="Capacidade · assessoria"><Input type="number" min={0} value={f.capacidade_assessoria} onChange={(e) => setF({ ...f, capacidade_assessoria: e.target.value })} /></Field>
        <Field label="Ponto focal técnico" className="sm:col-span-2"><Select value={f.mentor_id} onChange={(e) => setF({ ...f, mentor_id: e.target.value })}><option value="">Sem ponto focal</option>{(equipe.data?.items ?? []).filter((e) => e.id !== p.id && e.ativo).map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</Select></Field>
        <Field label="Estilo de comunicação · DISC (%)" className="sm:col-span-2" hint="Opcional e informado pelo próprio parceiro: Dominância, Influência, Estabilidade e Conformidade. Serve só para combinar parceiro e cliente.">
          <div className="grid grid-cols-4 gap-2">{(["D", "I", "S", "C"] as const).map((t) => <label key={t} className="text-xs text-ink-muted">{t}<Input type="number" min={0} max={100} value={f[t]} onChange={(e) => setF({ ...f, [t]: e.target.value })} aria-label={D.DISC[t].nome} /></label>)}</div>
        </Field>
        {f.status_dev !== "operacional" && <div className="sm:col-span-2"><Switch checked={f.interesse_consultor} onChange={(v) => setF({ ...f, interesse_consultor: v })} label="Interesse em ampliar o escopo (atender consultoria)" description="Abre a aptidão técnica: requisitos que já atende e o que falta para o novo escopo." /></div>}
        {f.status_dev !== "operacional" && f.interesse_consultor && D.PRONTIDAO.map((k) => (
          <Field key={k} label={k}><Select value={f.prontidao[k] ?? ""} onChange={(e) => { const pr = { ...f.prontidao }; if (e.target.value) pr[k] = e.target.value; else delete pr[k]; setF({ ...f, prontidao: pr }); }}><option value="">Não conferido</option>{Object.entries(D.NIVEIS_PRONTIDAO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
        ))}
      </div>
      <DiscBarras disc={p.disc} />
    </section>
  );
}

function PerfilLeitura({ ficha }: { ficha: Ficha }) {
  const p = ficha.pessoa;
  return (
    <section className="card p-5">
      <h2 className="text-lg font-semibold tracking-tight">Seu perfil</h2>
      {!D.lerDisc(p.disc) && <p className="mt-1 text-sm text-ink-muted">Estilo de comunicação não informado (opcional).</p>}
      <DiscBarras disc={p.disc} />
    </section>
  );
}

function Carteira({ ficha }: { ficha: Ficha }) {
  if (!ficha.carteira.length) return null;
  const ordem = { vermelho: 0, amarelo: 1, verde: 2 };
  return (
    <section className="card p-5">
      <h2 className="text-lg font-semibold tracking-tight">Carteira ({ficha.carteira.length})</h2>
      <p className="mt-0.5 text-sm text-ink-muted">A cor junta o contrato e a satisfação do cliente; vale a pior das duas.</p>
      <ul className="mt-3 divide-y divide-line">
        {[...ficha.carteira].sort((a, b) => ordem[a.cor] - ordem[b.cor]).map((k) => (
          <li key={k.contrato_id} className="flex items-center gap-3 py-2 text-sm">
            <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", COR_SAUDE[k.cor])} />
            <Link to={`/clientes/${k.cliente_id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">{k.cliente}</Link>
            <span className="truncate text-xs text-ink-muted" title={k.motivo ?? undefined}>{k.motivo ?? "Em dia"}</span>
            <span className="text-xs text-ink-soft">{k.tipo}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Competencias({ ficha, gestao }: { ficha: Ficha; gestao: boolean }) {
  const qc = useQueryClient();
  const [notas, setNotas] = useState<Record<string, string>>({});
  const historico = (cid: string) => ficha.avaliacoes.filter((a) => a.competencia_id === cid);
  const avaliar = useMutation({
    mutationFn: () => api.post(`/api/desenvolvimento/pessoas/${ficha.pessoa.id}/avaliacoes`, { notas: Object.entries(notas).filter(([, v]) => v).map(([competencia_id, v]) => ({ competencia_id, nota: Number(v) })) }),
    onSuccess: () => { toast.success("Conferência registrada."); setNotas({}); qc.invalidateQueries({ queryKey: ["dev-pessoa", ficha.pessoa.id] }); qc.invalidateQueries({ queryKey: ["desenvolvimento"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  if (!ficha.competencias.length) return <section className="card p-5"><h2 className="text-lg font-semibold tracking-tight">Requisitos técnicos</h2><p className="mt-1 text-sm text-ink-muted">Sem requisitos para este escopo. Escolha no perfil.</p></section>;
  return (
    <section className="card p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">Competências · {ficha.pessoa.matriz_efetiva}</h2>
        {gestao && <Button size="sm" loading={avaliar.isPending} disabled={!Object.values(notas).some(Boolean)} onClick={() => avaliar.mutate()}>Registrar conferência</Button>}
      </div>
      <p className="mt-0.5 text-sm text-ink-muted">Nível de 1 a 5 em cada requisito do escopo. Cada conferência fica no histórico.</p>
      <ul className="mt-3 space-y-2">
        {ficha.competencias.map((k) => {
          const h = historico(k.id), atual = h.at(-1)?.nota;
          return (
            <li key={k.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 text-sm">
              <span className="truncate">{k.nome}</span>
              <span className="flex items-center gap-1 text-xs text-ink-muted" title={h.map((a) => `${a.em}: ${a.nota}`).join("\n")}>
                {h.slice(-5).map((a, i) => <span key={i} className={cn("grid h-5 w-5 place-items-center rounded-md tabular-nums", i === Math.min(h.length, 5) - 1 ? "bg-ink text-canvas" : "bg-canvas")}>{a.nota}</span>)}
                {atual == null && "sem nota"}
              </span>
              {gestao ? <Select value={notas[k.id] ?? ""} onChange={(e) => setNotas({ ...notas, [k.id]: e.target.value })} className="h-8 w-20 px-2 text-sm" aria-label={`Nova nota de ${k.nome}`}><option value="">—</option>{[1, 2, 3, 4, 5].map((v) => <option key={v} value={v}>{v}</option>)}</Select> : <span />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Registros({ ficha, gestao }: { ficha: Ficha; gestao: boolean }) {
  const qc = useQueryClient(), hoje = ficha.hoje;
  const vazio = { tipo: "um_a_um", data: hoje, situacao: "", traco_disc: "", feedback: "", combinado: "", reavaliar_em: "" };
  const [f, setF] = useState(vazio);
  const [conferir, setConferir] = useState<Record<string, string>>({});
  const ok = () => { qc.invalidateQueries({ queryKey: ["dev-pessoa", ficha.pessoa.id] }); qc.invalidateQueries({ queryKey: ["desenvolvimento"] }); };
  const criar = useMutation({
    mutationFn: () => api.post(`/api/desenvolvimento/pessoas/${ficha.pessoa.id}/registros`, { ...f, traco_disc: f.traco_disc || null, feedback: f.feedback || null, combinado: f.combinado || null, reavaliar_em: f.reavaliar_em || null }),
    onSuccess: () => { toast.success("Registrado."); setF(vazio); ok(); }, onError: (e) => toast.error((e as Error).message),
  });
  const fechar = useMutation({
    mutationFn: (r: Registro) => api.patch(`/api/desenvolvimento/registros/${r.id}`, { evolucao: conferir[r.id] || null, reavaliado_em: hoje }),
    onSuccess: () => { toast.success("Ajuste conferido."); ok(); }, onError: (e) => toast.error((e as Error).message),
  });
  return (
    <section className="card p-5">
      <h2 className="text-lg font-semibold tracking-tight">Ocorrências e alinhamentos</h2>
      <p className="mt-0.5 text-sm text-ink-muted">{gestao ? "O fato na entrega, o ajuste acordado entre as empresas e quando conferir. Conferir e anotar o resultado fecha a ocorrência. O parceiro vê só o ajuste acordado e a data." : "O ajuste acordado entre as empresas e quando será conferido."}</p>
      {gestao && (
        <div className="mt-3 grid gap-2 rounded-2xl bg-canvas p-3 sm:grid-cols-3">
          <Field label="Tipo"><Select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>{Object.entries(D.TIPOS_REGISTRO).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="Data"><Input type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></Field>
          <Field label="Estilo envolvido (opcional)"><Select value={f.traco_disc} onChange={(e) => setF({ ...f, traco_disc: e.target.value })}><option value="">Nenhum</option>{(["D", "I", "S", "C"] as const).map((t) => <option key={t} value={t}>{t} · {D.DISC[t].nome}</option>)}</Select></Field>
          <Field label="Situação" className="sm:col-span-3"><Textarea rows={2} value={f.situacao} onChange={(e) => setF({ ...f, situacao: e.target.value })} placeholder="Fato observado na entrega: data, cliente e o que aconteceu." /></Field>
          <Field label="Retorno enviado ao parceiro" className="sm:col-span-3"><Textarea rows={2} value={f.feedback} onChange={(e) => setF({ ...f, feedback: e.target.value })} /></Field>
          <Field label="Ajuste acordado" className="sm:col-span-2"><Input value={f.combinado} onChange={(e) => setF({ ...f, combinado: e.target.value })} placeholder="O que muda na entrega: prazo, padrão ou escopo" /></Field>
          <Field label="Conferir em"><Input type="date" value={f.reavaliar_em} onChange={(e) => setF({ ...f, reavaliar_em: e.target.value })} /></Field>
          <div className="sm:col-span-3 flex justify-end"><Button size="sm" loading={criar.isPending} disabled={f.situacao.trim().length < 2} onClick={() => criar.mutate()}>Registrar</Button></div>
        </div>
      )}
      <ol className="mt-4 space-y-3">
        {ficha.registros.map((r) => {
          const vencido = r.reavaliar_em && !r.reavaliado_em && r.reavaliar_em < hoje;
          return (
            <li key={r.id} className="rounded-2xl border border-line p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                <Badge>{D.TIPOS_REGISTRO[r.tipo]}</Badge><span className="tabular-nums">{r.data.split("-").reverse().join("/")}</span>
                {r.traco_disc && <span>traço {r.traco_disc}</span>}{r.autor && <span>por {r.autor}</span>}
                {r.reavaliar_em && <span className={cn("ml-auto", vencido ? "text-coral-600" : r.reavaliado_em ? "text-emerald-300" : "")}>{r.reavaliado_em ? `conferido em ${r.reavaliado_em.split("-").reverse().join("/")}` : `conferir em ${r.reavaliar_em.split("-").reverse().join("/")}`}</span>}
              </div>
              {r.situacao && <p className="mt-1.5 whitespace-pre-wrap">{r.situacao}</p>}
              {r.feedback && <p className="mt-1 text-ink-muted"><span className="font-semibold text-ink">Retorno:</span> {r.feedback}</p>}
              {r.combinado && <p className="mt-1 text-ink-muted"><span className="font-semibold text-ink">Ajuste:</span> {r.combinado}</p>}
              {r.evolucao && <p className="mt-1 text-ink-muted"><span className="font-semibold text-ink">Resultado:</span> {r.evolucao}</p>}
              {gestao && r.reavaliar_em && !r.reavaliado_em && (
                <div className="mt-2 flex gap-2">
                  <Input value={conferir[r.id] ?? ""} onChange={(e) => setConferir({ ...conferir, [r.id]: e.target.value })} placeholder="Resultado observado" className="h-9 text-sm" aria-label="Resultado observado" />
                  <Button size="sm" variant="secondary" loading={fechar.isPending} onClick={() => fechar.mutate(r)}>Conferido</Button>
                </div>
              )}
            </li>
          );
        })}
        {!ficha.registros.length && <li className="text-sm text-ink-muted">Nenhuma ocorrência ou alinhamento registrado ainda.</li>}
      </ol>
    </section>
  );
}
