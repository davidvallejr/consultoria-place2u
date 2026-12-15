/**
 * Fila de atendimento (PR-04): toda mensagem de cliente com tipo, dono e prazo em horário útil.
 * Atrasou → sino do dono; 2× o prazo → head; urgente sem resposta em 1 h útil → diretoria.
 * Responder no WhatsApp (grupo ou conversa) fecha o item sozinho; "Resolvido" fecha o que pedia solução.
 */
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { KeyRound } from "lucide-react";
import { atendimento as A } from "@place2u/domain";
import { api } from "@/lib/api";
import { RoteiroCrise } from "@/components/RoteiroCrise";
import { Tabela } from "@/components/Tabela";
import { Badge, Button, Dialog, LoadError, Select, Spinner, Tabs } from "@/components/ui";

interface Item {
  id: string; origem: "grupo" | "conversa"; cliente: string | null; empresa: string | null; grupo: string | null; dono: string | null;
  tipo: A.Tipo; tema: string; sentimento: A.Sentimento; sinais: A.Sinal[]; resumo: string; classificado_por: string;
  status: "aberto" | "respondido"; roteiro: string | null; resposta_financeira?: string; recebida_em: string; respondida_em: string | null; respondido_por: string | null; nivel: 0 | 1 | 2 | 3; restam: number | null;
}
interface Dados { itens: Item[]; metricas: { recebidas: number; respondidas: number; no_prazo: number; mediana_min: number; abertas: number }; grupos_sem_cliente: { jid: string; nome: string }[]; ia: boolean; relatorios?: { id: string; semana: string; cliente_id: string; cliente: string }[]; implantacoes?: { contrato_id: string; cliente_id: string; cliente: string; dia: number; feitos: number; total: number; atrasados: number }[] }

type Aba = "responder" | "solucao" | "implantacao" | "relatorio" | "grupo";
const horas = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60}` : ""}`);
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { weekday: "short", hour: "2-digit", minute: "2-digit" });

export default function AtendimentoPage() {
  const qc = useQueryClient(), nav = useNavigate();
  const q = useQuery({ queryKey: ["atendimento"], queryFn: () => api.get<Dados>("/api/atendimento"), refetchInterval: 60_000 });
  const clientes = useQuery({ queryKey: ["clientes"], enabled: !!q.data?.grupos_sem_cliente.length, queryFn: () => api.get<{ items: { id: string; nome: string; empresa: string | null }[] }>("/api/clientes") });
  const inval = () => { void qc.invalidateQueries({ queryKey: ["atendimento"] }); void qc.invalidateQueries({ queryKey: ["atendimento-sino"] }); };
  const erro = (e: unknown) => toast.error((e as Error).message);
  const mudar = useMutation({ mutationFn: (b: { id: string; status?: string; tipo?: string }) => api.patch(`/api/atendimento/${b.id}`, b), onSuccess: inval, onError: erro });
  const vincular = useMutation({ mutationFn: (b: { jid: string; cliente_id: string }) => api.patch(`/api/atendimento/grupos/${encodeURIComponent(b.jid)}`, { cliente_id: b.cliente_id }), onSuccess: () => { toast.success("Grupo vinculado: as próximas mensagens entram na fila."); inval(); }, onError: erro });
  const [aberto, setAberto] = useState<string | null>(null);
  const [aba, setAba] = useState<Aba>("responder");

  const { responder, solucao } = useMemo(() => {
    const it = q.data?.itens ?? [];
    return { responder: it.filter((i) => i.status === "aberto").sort((a, b) => b.nivel - a.nivel || (a.restam ?? 0) - (b.restam ?? 0)), solucao: it.filter((i) => i.status === "respondido") };
  }, [q.data]);

  if (q.isLoading) return <div className="flex h-[40vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  if (q.error || !q.data) return <LoadError error={q.error} retry={() => q.refetch()} />;
  const d = q.data, m = d.metricas, implantacoes = d.implantacoes ?? [], relatorios = d.relatorios ?? [], grupos = d.grupos_sem_cliente;
  const atrasadas = responder.filter((i) => i.nivel > 0).length;
  // as outras filas só viram aba quando têm alguma coisa
  const abas: { value: Aba; label: string; count: number }[] = [
    { value: "responder", label: "Para responder", count: responder.length }, { value: "solucao", label: "Falta resolver", count: solucao.length },
    ...(implantacoes.length ? [{ value: "implantacao" as const, label: "Implantações", count: implantacoes.length }] : []),
    ...(relatorios.length ? [{ value: "relatorio" as const, label: "Relatórios", count: relatorios.length }] : []),
    ...(grupos.length ? [{ value: "grupo" as const, label: "Grupos sem cliente", count: grupos.length }] : []),
  ];
  const atual = abas.some((x) => x.value === aba) ? aba : "responder", lista = atual === "responder" ? responder : solucao;
  const i = d.itens.find((x) => x.id === aberto), nomeDe = (x: Item) => x.empresa || x.cliente || "Cliente";

  return (
    <div className="page space-y-4 py-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Fila de atendimento</h1>
        <p className="mt-1 text-[15px] text-ink-muted">
          {responder.length ? <>{responder.length} esperando resposta{atrasadas > 0 && <>, <b className="text-coral-700">{atrasadas} {atrasadas === 1 ? "atrasada" : "atrasadas"}</b></>}.</> : "Ninguém esperando resposta."}
          {m.respondidas > 0 && ` Em 7 dias, ${Math.round((100 * m.no_prazo) / m.respondidas)}% saíram no prazo.`}
        </p>
      </div>
      <Tabs value={atual} onChange={setAba} items={abas} />

      {(atual === "responder" || atual === "solucao") && (
        <Tabela key={atual} nome={atual === "responder" ? "Mensagens para responder" : "Mensagens para resolver"} itens={lista} chave={(x) => x.id} texto={(x) => `${x.empresa ?? ""} ${x.cliente ?? ""} ${x.resumo} ${x.tema} ${x.dono ?? ""} ${A.TIPO_TXT[x.tipo]}`} placeholder="Buscar cliente, assunto ou responsável" aoAbrir={(x) => setAberto(x.id)} vazio={atual === "responder" ? "Ninguém esperando resposta." : "Nada pendente de solução."}
          colunas={[
            { t: "Cliente", v: (x) => <span className="block max-w-[14rem] truncate">{nomeDe(x)}</span>, ord: nomeDe },
            { t: "Mensagem", v: (x) => <span className="line-clamp-1 text-ink-muted">{x.resumo || "(sem texto)"}</span>, a: "sm", className: "w-full" },
            { t: "Responsável", v: (x) => <span className="whitespace-nowrap">{x.dono?.split(" ").slice(0, 2).join(" ") ?? "ninguém"}</span>, ord: (x) => x.dono, a: "md" },
            atual === "responder"
              ? { t: "Prazo", v: (x) => <span className="whitespace-nowrap">{x.restam == null ? "sem prazo" : x.restam < 0 ? <span className="font-semibold text-coral-700">atrasado {horas(-x.restam)}</span> : x.restam === 0 ? "vence agora" : horas(x.restam)}</span>, ord: (x) => x.restam }
              : { t: "Respondido", v: (x) => <span className="whitespace-nowrap">{x.respondida_em ? quando(x.respondida_em) : ""}</span>, ord: (x) => x.respondida_em },
          ]} />
      )}
      {atual === "implantacao" && (
        <Tabela nome="Implantações" itens={implantacoes} chave={(x) => x.contrato_id} texto={(x) => x.cliente} placeholder="Buscar cliente" link={(x) => `/clientes/${x.cliente_id}?aba=contratos`}
          colunas={[
            { t: "Cliente", v: (x) => x.cliente, ord: (x) => x.cliente }, { t: "Dia", v: (x) => Math.max(0, x.dia), ord: (x) => x.dia },
            { t: "Passos feitos", v: (x) => `${x.feitos} de ${x.total}`, ord: (x) => x.feitos / Math.max(1, x.total) },
            { t: "Atrasados", v: (x) => (x.atrasados ? <span className="font-semibold text-coral-700">{x.atrasados}</span> : 0), ord: (x) => x.atrasados },
          ]} />
      )}
      {atual === "relatorio" && (
        <Tabela nome="Relatórios da semana" itens={relatorios} chave={(x) => x.id} texto={(x) => x.cliente} placeholder="Buscar cliente" link={(x) => `/clientes/${x.cliente_id}?aba=contratos`}
          colunas={[{ t: "Cliente", v: (x) => x.cliente, ord: (x) => x.cliente }, { t: "O que falta", v: () => "Conferir e enviar no grupo" }]} />
      )}
      {atual === "grupo" && (
        <Tabela nome="Grupos sem cliente" itens={grupos} chave={(x) => x.jid} texto={(x) => x.nome} placeholder="Buscar grupo"
          colunas={[
            { t: "Grupo", v: (x) => x.nome, ord: (x) => x.nome },
            { t: "Cliente", className: "w-72", v: (x) => <Select aria-label={`Cliente do grupo ${x.nome}`} defaultValue="" className="h-9 w-full min-w-36 text-sm" onChange={(e) => e.target.value && vincular.mutate({ jid: x.jid, cliente_id: e.target.value })}>
              <option value="">Vincular ao cliente…</option>{(clientes.data?.items ?? []).map((c) => <option key={c.id} value={c.id}>{c.empresa ? `${c.empresa} (${c.nome})` : c.nome}</option>)}</Select> },
          ]} />
      )}

      {i && (
        <Dialog open onOpenChange={(v) => !v && setAberto(null)} size="md" title={nomeDe(i)} description={`${i.origem === "grupo" ? `Grupo ${i.grupo ?? ""}` : "Conversa direta"}, ${quando(i.recebida_em)}`}
          footer={<>
            <Button variant="ghost" className="mr-auto" onClick={() => nav(`/selo?atendimento=${i.id}`)}>Abrir caso S.E.L.O.</Button>
            <Select aria-label="Tipo" value={i.tipo} onChange={(e) => mudar.mutate({ id: i.id, tipo: e.target.value })} className="h-10 w-36 text-sm">{A.TIPOS.map((t) => <option key={t} value={t}>{A.TIPO_TXT[t]}</option>)}</Select>
            {i.status === "aberto"
              ? <Button variant="outline" onClick={() => { mudar.mutate({ id: i.id, status: "ignorado" }); setAberto(null); }}>Não precisa</Button>
              : <Button onClick={() => { mudar.mutate({ id: i.id, status: "resolvido" }); setAberto(null); }}>Resolvido</Button>}
          </>}>
          <div className="space-y-3">
            <p className="text-base">{i.resumo || "(sem texto)"}</p>
            {i.sinais.length > 0 && <div className="flex flex-wrap gap-2">{i.sinais.map((s) => <Badge key={s} tone="bg-amber-950/50 text-amber-300 ring-amber-900">{s === "contem_senha" && <KeyRound className="h-3 w-3" />}{A.SINAL_TXT[s]}</Badge>)}</div>}
            <RoteiroCrise id={i.id} roteiro={i.roteiro} senha={i.sinais.includes("contem_senha")} aberto={i.status === "aberto"} financeira={i.resposta_financeira} />
            <p className="text-sm text-ink-muted">
              Responsável: {i.dono ?? "ninguém"}.{" "}
              {i.status === "aberto" && i.restam !== null && (i.restam < 0 ? <b className="text-coral-700">Atrasado {horas(-i.restam)}{i.nivel >= 2 ? `, ${A.NIVEL_TXT[i.nivel]}` : ""}.</b> : i.restam === 0 ? "Vence agora." : `Vence em ${horas(i.restam)}.`)}
              {i.respondida_em && `Respondido ${quando(i.respondida_em)}${i.respondido_por ? ` por ${i.respondido_por}` : ""}.`}
            </p>
          </div>
        </Dialog>
      )}
    </div>
  );
}
