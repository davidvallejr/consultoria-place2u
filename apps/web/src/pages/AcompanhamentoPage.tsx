/**
 * Acompanhamento › Clientes: a lógica do Painel do Squad com os dados do sistema. Mapa de calor (um bloco por cliente, os
 * mais graves primeiro), o que precisa de decisão hoje e o quadro Críticos, Acompanhar e Em dia.
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Search } from "lucide-react";
import { saude as S } from "@place2u/domain";
import { api } from "@/lib/api";
import { COR_CLIENTE, dataCurta, ORDEM_COR, type ClienteNaLista, type PainelClientes } from "@/lib/saude";
import { AbasAcompanhamento } from "@/components/AbasAcompanhamento";
import { Renovacoes } from "@/components/Renovacao";
import { MudarSituacao } from "@/components/SaudeDoCliente";
import { achar } from "@/components/Tabela";
import { Button, Input, LoadError, PageHeader, Select, Spinner } from "@/components/ui";

const TITULO: Record<S.Cor, string> = { vermelho: "Críticos", amarelo: "Acompanhar", verde: "Em dia" };
const DICA: Record<S.Cor, string> = { vermelho: "Ação imediata", amarelo: "Podem virar críticos", verde: "Sem sinal de alerta" };
const POR_VEZ = 8;

export default function AcompanhamentoPage() {
  const q = useQuery({ queryKey: ["saude"], queryFn: () => api.get<PainelClientes>("/api/saude") });
  const [busca, setBusca] = useState(""), [consultor, setConsultor] = useState(""), [mudar, setMudar] = useState<string | null>(null);
  const consultores = useMemo(() => [...new Map((q.data?.clientes ?? []).map((c) => [c.especialista_id, c.consultor])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [q.data]);
  const lista = useMemo(() => (q.data?.clientes ?? []).filter((c) => (!consultor || c.especialista_id === consultor) && (!busca.trim() || achar(`${c.cliente} ${c.consultor}`, busca.trim()))), [q.data, busca, consultor]);

  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data) return <div className="flex h-[40vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  const da = (cor: S.Cor) => lista.filter((c) => c.saude.cor === cor), comResultado = lista.filter((c) => c.saude.resultado).length;

  return (
    <div className="page py-6">
      <PageHeader title="Saúde dos clientes" subtitle="A cor junta o contrato e a satisfação do cliente; vale a pior das duas. O cliente não vê esta tela." />
      <AbasAcompanhamento atual="/acompanhamento" />

      <div className="mb-5 grid grid-cols-3 gap-2 sm:gap-3">
        {ORDEM_COR.map((cor) => { const c = COR_CLIENTE[cor]; return (
          <a key={cor} href={`#${cor}`} className="rounded-2xl p-3 sm:p-4" style={{ background: c.fundo, color: c.texto }}>
            <div className="text-sm font-semibold">{TITULO[cor]}</div><div className="text-3xl font-bold tabular-nums">{da(cor).length}</div><div className="hidden text-xs sm:block">{DICA[cor]}</div>
          </a>); })}
      </div>

      {q.data.decisoes.length > 0 && (
        <section className="card mb-5 p-5"><h2 className="font-semibold">O que precisa de decisão hoje</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{q.data.decisoes.map((t) => <li key={t}>{t}</li>)}</ul></section>
      )}

      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1"><Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" /><Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente ou consultor" aria-label="Buscar cliente ou consultor" className="h-11 pl-9" /></div>
        {consultores.length > 1 && <Select aria-label="Consultor" value={consultor} onChange={(e) => setConsultor(e.target.value)} className="h-11 w-full sm:w-60"><option value="">Todos os consultores</option>{consultores.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}</Select>}
      </div>

      <Renovacoes filtro={(c) => (!consultor || c.especialista_id === consultor) && (!busca.trim() || achar(`${c.cliente} ${c.consultor}`, busca.trim()))} />

      <section className="card mb-5 p-5">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1"><h2 className="font-semibold">Mapa de calor</h2>
          {ORDEM_COR.map((cor) => <span key={cor} className="flex items-center gap-1.5 text-xs text-ink-muted"><span aria-hidden className="h-3 w-3 rounded" style={{ background: COR_CLIENTE[cor].fundo }} />{TITULO[cor]}</span>)}
          <span className="text-xs text-ink-muted">🚩 Com resultado ({comResultado})</span></div>
        <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-1.5">
          {lista.map((c) => { const k = COR_CLIENTE[c.saude.cor]; return (
            <Link key={c.cliente_id} to={`/clientes/${c.cliente_id}`} title={`${c.cliente} · ${c.consultor}\n${c.motivo ?? "Sem sinal de alerta"}`} aria-label={`${c.cliente}: ${S.SITUACAO[c.saude.cor]}${c.saude.resultado ? ", com resultado" : ""}`}
              className="flex h-14 items-center rounded-lg px-2 text-xs font-semibold leading-tight outline-offset-2 hover:brightness-95" style={{ background: k.fundo, color: k.texto }}><span className="line-clamp-2 [overflow-wrap:anywhere]">{c.saude.resultado && "🚩 "}{c.cliente}</span></Link>); })}
        </div>
        {!lista.length && <p className="mt-3 text-sm text-ink-muted">Nenhum cliente neste filtro.</p>}
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-3">
        {ORDEM_COR.map((cor) => <Coluna key={cor} cor={cor} itens={da(cor)} muda={q.data!.muda} aoMudar={setMudar} />)}
      </div>
      {mudar && <MudarSituacao id={mudar} onClose={() => setMudar(null)} />}
    </div>
  );
}

function Coluna({ cor, itens, muda, aoMudar }: { cor: S.Cor; itens: ClienteNaLista[]; muda: boolean; aoMudar: (id: string) => void }) {
  const [quantos, setQuantos] = useState(POR_VEZ);
  return (
    <section id={cor} className="card scroll-mt-24 p-4" style={{ borderTop: `4px solid ${COR_CLIENTE[cor].forte}` }}>
      <h2 className="font-semibold">{TITULO[cor]} <span className="tabular-nums text-ink-muted">({itens.length})</span></h2>
      <ul className="mt-1 divide-y divide-line">
        {itens.slice(0, quantos).map((c) => (
          <li key={c.cliente_id} className="py-3 text-sm">
            <Link to={`/clientes/${c.cliente_id}`} className="font-semibold hover:underline">{c.saude.resultado && <span title="Com resultado">🚩 </span>}{c.cliente}</Link>
            <p>{c.motivo ?? "Sem sinal de alerta"}</p>
            {cor !== "verde" && c.proxima_acao && <p className="text-ink-muted"><span className="font-semibold">Próxima ação:</span> {c.proxima_acao}</p>}
            <p className="text-xs text-ink-muted">{c.consultor}{c.proximo_encontro ? ` · próximo encontro ${dataCurta(c.proximo_encontro)}` : c.ultimo_encontro ? ` · último encontro ${dataCurta(c.ultimo_encontro)}` : ""}{c.saude.situacao ? ` · marcado por ${c.saude.situacao.por_nome.split(" ")[0]} até ${dataCurta(c.saude.situacao.vale_ate)}` : ""}</p>
            {muda && <button type="button" onClick={() => aoMudar(c.cliente_id)} className="mt-1 min-h-8 font-semibold text-brand-600 hover:underline" aria-label={`Mudar situação de ${c.cliente}`}>Mudar situação</button>}
          </li>
        ))}
      </ul>
      {!itens.length && <p className="mt-2 text-sm text-ink-muted">Nenhum cliente aqui.</p>}
      {itens.length > quantos && <Button size="sm" variant="secondary" className="mt-2 w-full" onClick={() => setQuantos(itens.length)}>Ver todos ({itens.length})</Button>}
    </section>
  );
}
