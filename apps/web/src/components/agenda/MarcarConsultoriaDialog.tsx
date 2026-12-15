/**
 * Marcar consultoria (Sucesso do Cliente / gestão). Escolhe o cliente, o dia e a hora; o sistema mostra quem atende pela cadência:
 * consultor de consultoria → especialista → consultor de assessoria → head → analista → (último caso) consultor externo.
 * Especialista e assessoria só antes das 09:00 ou a partir das 16:00. Cada pessoa de fora aparece com o motivo.
 */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { distribuicao as D } from "@place2u/domain";
import { api } from "@/lib/api";
import { isoSP } from "@/lib/agenda";
import { Button, Dialog, Field, Input, Select, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";

interface Contrato { id: string; status: string; tipo?: string; cliente_empresa: string | null; cliente_nome: string; duracao_min: number; reunioes_mes?: number; reunioes_por_mes?: number }
type Resp = { inicio: string; fim: string; equipe?: { id: string; nome: string; funcao: string; livre: boolean }[] } & D.Resultado;
const FUNCAO_TXT: Record<string, string> = { consultor: "Consultor", cs: "Sucesso do cliente" };

export function MarcarConsultoriaDialog({ aberto, onClose, diaInicial, soEquipe = false }: { aberto: boolean; onClose: () => void; diaInicial?: string; /** atendimento: só a equipe ligada ao cliente */ soEquipe?: boolean }) {
  const qc = useQueryClient();
  const [contrato, setContrato] = useState(""), [busca, setBusca] = useState("");
  const [dia, setDia] = useState(diaInicial ?? new Date().toISOString().slice(0, 10)), [horaTxt, setHora] = useState("17:00"), [dur, setDur] = useState(60);
  const [quem, setQuem] = useState<string | null>(null), [externo, setExterno] = useState(false);
  useEffect(() => { if (aberto) { setContrato(""); setBusca(""); setQuem(null); setExterno(false); if (diaInicial) setDia(diaInicial); } }, [aberto]); // eslint-disable-line react-hooks/exhaustive-deps
  const contratos = useQuery({ queryKey: ["contratos"], enabled: aberto, queryFn: () => api.get<{ items: Contrato[] }>("/api/contratos") });
  const lista = useMemo(() => (contratos.data?.items ?? []).filter((k) => k.status === "ativo" && k.tipo !== "assessoria" && `${k.cliente_empresa ?? ""} ${k.cliente_nome}`.toLowerCase().includes(busca.toLowerCase())), [contratos.data, busca]);
  const inicio = /^\d{2}:\d{2}$/.test(horaTxt) && dia ? isoSP(dia, horaTxt) : null;
  const dist = useQuery({ queryKey: ["distribuicao", inicio, dur, contrato], enabled: aberto && !!inicio && (!!contrato || !soEquipe), queryFn: () => api.get<Resp>(`/api/distribuicao?inicio=${encodeURIComponent(inicio!)}&duracao=${dur}${contrato ? `&contrato=${contrato}` : ""}`) });
  const equipe = dist.data?.equipe ?? [];
  useEffect(() => { setQuem(equipe.length ? equipe.find((x) => x.livre)?.id ?? null : dist.data?.sugeridos[0]?.id ?? null); setExterno(false); }, [dist.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const externos = dist.data?.porNivel.find((p) => p.nivel === "externo")?.pessoas ?? [];
  const marcar = useMutation({
    mutationFn: () => api.post<{ aviso: string | null }>("/api/eventos", { especialista_id: quem, tipo: "encontro_consultoria", inicio, duracao_min: dur, contrato_id: contrato || null, objetivo: "consultoria" }),
    onSuccess: (r) => { toast.success(r.aviso ?? "Consultoria marcada. Já está na agenda de quem atende."); qc.invalidateQueries({ queryKey: ["agenda"] }); qc.invalidateQueries({ queryKey: ["distribuicao"] }); onClose(); },
    onError: (e) => toast.error((e as Error).message),
  });
  const k = (contratos.data?.items ?? []).find((x) => x.id === contrato);
  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onClose()} size="lg" title="Marcar consultoria" description="O sistema distribui pela cadência da casa. Especialistas e consultores de assessoria só antes das 09:00 ou a partir das 16:00."
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={marcar.isPending} disabled={!quem || !inicio || !contrato || (soEquipe && !equipe.length)} onClick={() => marcar.mutate()}>Marcar consultoria</Button></>}>
      <div className="space-y-4">
        <Field label="Cliente" hint={k ? `${k.reunioes_mes ?? 0}/${k.reunioes_por_mes ?? "?"} reuniões no mês` : "Contratos ativos de consultoria."}>
          <div className="space-y-1.5">
            <Input placeholder="Buscar cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <Select value={contrato} onChange={(e) => { setContrato(e.target.value); const c = lista.find((x) => x.id === e.target.value); if (c?.duracao_min) setDur(c.duracao_min); }}>
              <option value="">Escolha o cliente…</option>
              {lista.map((c) => <option key={c.id} value={c.id}>{c.cliente_empresa || c.cliente_nome}</option>)}
            </Select>
          </div>
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Dia"><Input type="date" value={dia} onChange={(e) => setDia(e.target.value)} /></Field>
          <Field label="Hora"><Input type="time" value={horaTxt} onChange={(e) => setHora(e.target.value)} /></Field>
          <Field label="Duração"><Select value={dur} onChange={(e) => setDur(Number(e.target.value))}>{[30, 45, 60, 90, 120].map((d) => <option key={d} value={d}>{d} min</option>)}</Select></Field>
        </div>
        {soEquipe && !contrato ? <p className="hint">Escolha o cliente: aparecem só o consultor e o Sucesso do cliente ligados a ele.</p> : equipe.length > 0 ? (
          <div className="space-y-2" data-equipe>
            <p className="text-sm font-semibold">Equipe deste cliente</p>
            <div className="flex flex-wrap gap-1.5">{equipe.map((x) => (
              <button key={x.id} type="button" disabled={!x.livre} onClick={() => { setQuem(x.id); setExterno(false); }} className={cn("rounded-full px-3 py-1 text-xs ring-1 disabled:opacity-40", quem === x.id ? "bg-brand-700 text-white ring-brand-700" : "ring-line hover:bg-canvas")}>
                {x.nome} <span className="opacity-70">· {FUNCAO_TXT[x.funcao] ?? x.funcao}{x.livre ? "" : " · ocupado"}</span></button>))}</div>
            {!equipe.some((x) => x.livre) && <p className="text-xs text-coral-600">Ninguém da equipe deste cliente está livre neste horário. Tente outro.</p>}
          </div>
        ) : soEquipe && dist.data ? <p className="text-sm text-coral-600">Este cliente ainda não tem consultor nem CS ligados. Peça à gestão para ligar a equipe na ficha do cliente.</p> : dist.isLoading ? <Spinner /> : dist.error ? <p className="text-sm text-coral-600">{(dist.error as Error).message}</p> : dist.data && (
          <div className="space-y-2">
            <p className="text-sm font-semibold">Quem atende {dist.data.nivel_da_vez ? <span className="text-brand-700">· {D.NIVEL_TXT[dist.data.nivel_da_vez]}</span> : <span className="text-coral-600">· ninguém da casa livre neste horário</span>}</p>
            <ol className="space-y-1.5" data-fila>
              {dist.data.porNivel.filter((p) => p.nivel !== "externo").map((p, i) => {
                const livres = p.pessoas.filter((x) => x.motivo === "livre"), vez = p.nivel === dist.data!.nivel_da_vez;
                return (
                  <li key={p.nivel} className={cn("rounded-xl border px-3 py-2 text-sm", vez ? "border-brand-600 bg-brand-950/20" : "border-line")}>
                    <div className="flex items-center justify-between gap-2"><span className="font-medium">{i + 1}. {D.NIVEL_TXT[p.nivel]}</span>
                      <span className="text-xs text-ink-muted">{!p.pessoas.length ? "ninguém neste nível" : livres.length ? `${livres.length} livre(s)` : "cheio"}</span></div>
                    {vez && <div className="mt-2 flex flex-wrap gap-1.5">{livres.map((x) => (
                      <button key={x.id} type="button" onClick={() => { setQuem(x.id); setExterno(false); }} className={cn("rounded-full px-3 py-1 text-xs ring-1", quem === x.id ? "bg-brand-700 text-white ring-brand-700" : "ring-line hover:bg-canvas")}>
                        {x.nome} <span className="opacity-70">· {x.no_mes}{x.cota != null ? `/${x.cota}` : ""} no mês</span></button>))}</div>}
                    {!vez && p.pessoas.length > 0 && !livres.length && <p className="mt-1 text-xs text-ink-soft">{[...new Set(p.pessoas.map((x) => D.MOTIVO_TXT[x.motivo]))].join(" · ")}</p>}
                  </li>
                );
              })}
            </ol>
            {dist.data.oferecer_externo && (
              <div className="rounded-xl border border-dashed border-amber-500/60 p-3 text-sm">
                <p className="font-medium">Último caso: passar para consultor externo</p>
                {!externos.length ? <p className="mt-1 text-xs text-ink-muted">Nenhum consultor externo cadastrado. Cadastre em Parceiros com o nível “Consultor externo”.</p> : (
                  <div className="mt-2 flex flex-wrap gap-1.5">{externos.map((x) => <button key={x.id} type="button" disabled={x.motivo !== "livre"} onClick={() => { setQuem(x.id); setExterno(true); }} className={cn("rounded-full px-3 py-1 text-xs ring-1 disabled:opacity-40", quem === x.id && externo ? "bg-amber-600 text-white ring-amber-600" : "ring-line")}>{x.nome}{x.motivo !== "livre" ? ` · ${D.MOTIVO_TXT[x.motivo]}` : ""}</button>)}</div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
