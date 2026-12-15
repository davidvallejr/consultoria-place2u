/** Falta comunicar: o que foi feito e o cliente ainda não sabe, e o que pode virar problema se ninguém agir. */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { comunicacao as C } from "@place2u/domain";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { EnviarParaCliente } from "@/components/EnviarParaCliente";
import type { Pendencia } from "@/components/ComunicacaoCliente";
import { Tabela } from "@/components/Tabela";
import { PageHeader, Select } from "@/components/ui";

const ABA: Record<C.Motivo, string> = { nao_comunicado: "contratos", falhou: "contratos", sem_plano: "reunioes", sem_reuniao: "reunioes", vencendo: "contratos", sem_grupo: "contratos" };

export default function ComunicarPage() {
  const q = useQuery({ queryKey: ["comunicacao", "pendencias"], queryFn: () => api.get<{ items: Pendencia[] }>("/api/comunicacoes/pendencias"), refetchInterval: 60_000 });
  const [motivo, setMotivo] = useState<C.Motivo>("nao_comunicado"), [quem, setQuem] = useState("");
  const todos = q.data?.items ?? [], pessoas = [...new Set(todos.map((x) => x.responsavel).filter(Boolean) as string[])].sort();
  const n = (m: C.Motivo) => todos.filter((x) => x.motivo === m && (!quem || x.responsavel === quem)).length;
  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      <PageHeader title="Falta comunicar" subtitle="Trabalho feito que o cliente ainda não sabe, e o que precisa de ação da equipe" />
      <Tabela nome="Falta comunicar" itens={q.data && todos.filter((x) => x.motivo === motivo && (!quem || x.responsavel === quem))} erro={q.error} tentar={() => void q.refetch()}
        chave={(x) => `${x.motivo}:${x.ref ?? x.cliente_id}:${x.desde ?? ""}`} texto={(x) => `${x.cliente} ${x.titulo} ${x.responsavel ?? ""}`} placeholder="Buscar cliente"
        vazio={motivo === "nao_comunicado" ? "Tudo o que foi feito já foi comunicado." : "Nada por aqui."}
        filtros={<>
          <Select aria-label="O que mostrar" value={motivo} onChange={(e) => setMotivo(e.target.value as C.Motivo)} className="h-11 w-auto">{(Object.keys(C.MOTIVO_TXT) as C.Motivo[]).map((m) => <option key={m} value={m}>{C.MOTIVO_TXT[m]} ({n(m)})</option>)}</Select>
          {pessoas.length > 1 && <Select aria-label="Responsável" value={quem} onChange={(e) => setQuem(e.target.value)} className="h-11 w-auto"><option value="">Todos os responsáveis</option>{pessoas.map((p) => <option key={p}>{p}</option>)}</Select>}
        </>}
        colunas={[
          { t: "Cliente", v: (x) => <Link className="hover:underline" to={`/clientes/${x.cliente_id}?aba=${ABA[x.motivo]}`}>{x.cliente}</Link>, ord: (x) => x.cliente },
          { t: "O quê", v: (x) => x.titulo, ord: (x) => x.titulo },
          { t: "Responsável", v: (x) => x.responsavel ?? "ninguém", ord: (x) => x.responsavel, a: "md" },
          { t: "Desde", v: (x) => (x.desde ? <span className="whitespace-nowrap">{dateTime(x.desde)}</span> : ""), ord: (x) => x.desde, a: "sm" },
        ]}
        acoes={(x) => (x.tipo && x.ref ? <EnviarParaCliente pequeno tipo={x.tipo} refId={x.ref} /> : null)} />
    </div>
  );
}
