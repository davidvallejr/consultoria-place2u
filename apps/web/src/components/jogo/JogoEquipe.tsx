/** A trilha do cliente vista pela equipe: o mesmo mapa, com ajuste das missões e a conferência da estratégia. */
import "./jogo.css";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { jogo as J, jornada as Jo } from "@place2u/domain";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { Button, Dialog, Field, LoadError, Select, Spinner, Textarea } from "@/components/ui";
import { Estrelas } from "@/components/Avaliar";
import { CriarPersonagem } from "./CriarPersonagem";
import { Amuletos, Cinto, Estagio } from "./Competencias";
import { DesenvolverAgora, Reconhecer } from "./Desenvolver";
import { Heroi } from "./Heroi";
import { MissaoAberta } from "./MissaoAberta";
import { Mundo } from "./Mundo";
import { semanaTxt, type JogoE } from "./tipos";

export function JogoEquipe({ contratoId }: { contratoId: string }) {
  const qc = useQueryClient(), eu = useMe().data, chave = ["jogo-equipe", contratoId], url = `/api/jogo/contrato/${contratoId}`;
  const q = useQuery({ queryKey: chave, queryFn: () => api.get<JogoE>(url) });
  const [reconhecer, setReconhecer] = useState<{ id?: string } | null>(null);
  const [heroi, setHeroi] = useState<J.AvatarId | null>(null), [escolhida, setEscolhida] = useState<string | null>(null), [janela, setJanela] = useState<"personagem" | "missao" | "pedir" | "devolver" | null>(null);
  const fazer = useMutation({ mutationFn: ({ f }: { f: () => Promise<JogoE>; aviso: string }) => f(), onSuccess: (r, v) => { qc.setQueryData(chave, r); void qc.invalidateQueries({ queryKey: ["progresso"] }); setJanela(null); toast.success(v.aviso); }, onError: (e) => toast.error((e as Error).message) });
  const ir = (aviso: string, f: () => Promise<JogoE>) => fazer.mutate({ f, aviso });
  if (q.error) return <LoadError error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <div className="card flex h-40 items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  const j = q.data, v = j.validacao, trancada = j.etapas.find((e) => e.estado === "trancada");
  const acao = (m: J.Missao) => (m.tipo === "modelo" && j.personagem ? <Button variant="secondary" loading={fazer.isPending} onClick={() => ir("Missão tirada da trilha.", () => api.del(`${url}/missao/${encodeURIComponent(m.ref_id)}`))}>Tirar da trilha</Button> : null);
  return (
    <section className="card overflow-hidden" data-jogo-equipe>
      <div className="flex flex-wrap items-center gap-4 p-5">
        <Heroi avatar={j.avatar} forma={j.forma} pecas={j.pecas} className="h-20 w-16 shrink-0" />
        <div className="min-w-0 flex-1 basis-60"><h2 className="text-lg font-semibold">A trilha de {j.cliente}</h2>
          <p className="text-sm text-ink-muted">{j.personagem ? <>{j.titulo}, nível {j.nivel}. {j.feitas} de {j.total} missões e {j.medalhas.filter((m) => m.ganha).length} medalhas.</> : "A trilha ainda não foi montada. Ele responde no painel dele, ou vocês respondem juntos por aqui."}</p></div>
        <div className="flex flex-wrap gap-2"><Button variant={j.personagem ? "secondary" : "primary"} onClick={() => setJanela("personagem")}>{j.personagem ? "Ver respostas" : "Montar a trilha dele"}</Button>{j.personagem && <Button variant="secondary" onClick={() => setJanela("missao")}>Pôr missão</Button>}
          {j.personagem && trancada && <Button variant="secondary" loading={fazer.isPending} onClick={() => { if (confirm(`Abrir ${trancada.nome} agora? O cliente passa a ver as missões dela destrancadas.`)) ir(`${trancada.nome} aberta.`, () => api.post(`${url}/abrir`, { fase: trancada.id })); }}>Abrir etapa</Button>}</div>
      </div>
      {j.total > 0 && <><Mundo jogo={j} escolhida={escolhida} onEscolher={setEscolhida} /><div className="p-5"><MissaoAberta jogo={j} chave={escolhida} acao={acao} /></div></>}
      <div className="grid gap-6 border-t border-line p-5 md:grid-cols-3">
        <div><h3 className="font-semibold">Estratégia</h3>
          {!v ? <p className="mt-1 text-sm text-ink-muted">Depois das respostas, um especialista confere a trilha.</p> : <>
            <p className="mt-1 text-sm text-ink-muted">{v.situacao === "validada" ? `Validada por ${v.por ?? "alguém da gestão"}${v.em ? ` em ${semanaTxt(v.em)}` : ""}.` : v.situacao === "pedida" ? `Aguardando a conferência de ${v.apoio}.` : "Ainda não conferida por um especialista."}</p>
            <div className="mt-3 flex flex-wrap gap-2">{j.confere && v.situacao !== "validada" && <Button loading={fazer.isPending} onClick={() => ir("Trilha validada.", () => api.post(`${url}/validacao`, { acao: "validar" }))}>Validar trilha</Button>}
              {j.confere && v.situacao !== "montando" && <Button variant="secondary" onClick={() => setJanela("devolver")}>Pedir ajuste</Button>}
              {v.situacao === "montando" && (eu?.isAdmin || !j.confere) && <Button variant={j.confere ? "secondary" : "primary"} onClick={() => setJanela("pedir")}>Pedir conferência</Button>}</div></>}</div>
        <div><h3 className="font-semibold">Como conduzir</h3><p className="mt-1 text-sm text-ink-muted">{j.dica ?? "As respostas dele dizem como ele prefere avançar."}</p></div>
        <div><h3 className="font-semibold">Semanas dele</h3>{j.semanas.length ? <ul className="mt-1 space-y-2 text-sm">{j.semanas.slice(0, 4).map((s) => <li key={s.semana}><span className="flex items-center gap-2"><span className="tabular-nums text-ink-muted">{semanaTxt(s.semana)}</span><Estrelas nota={s.nota} /></span>{s.comentario && <span className="block text-ink-muted">{s.comentario}</span>}</li>)}</ul> : <p className="mt-1 text-sm text-ink-muted">Ele ainda não contou como foi a semana.</p>}</div>
      </div>
      <div className="grid gap-8 border-t border-line p-5 lg:grid-cols-2">
        <Estagio jogo={j} quem="equipe" />
        <div><div className="mb-3 flex flex-wrap items-center gap-2"><h3 className="mr-auto font-semibold">Desenvolver agora</h3>{j.ativo && <Button size="sm" onClick={() => setReconhecer({})}>Reconhecer competência</Button>}</div><DesenvolverAgora itens={j.desenvolver} onReconhecer={j.ativo ? (id) => setReconhecer({ id }) : undefined} /></div>
      </div>
      <div className="grid gap-8 border-t border-line p-5 xl:grid-cols-2">{([["Competências técnicas", Cinto], ["Comportamento", Amuletos]] as const).map(([t, C]) => <div key={t} className="min-w-0"><h3 className="mb-3 font-semibold">{t}</h3>
        <C equipe habilidades={j.habilidades} treinando={j.treinando} caixa={j.contrato_id} acao={(h) => (j.ativo && h.reconhece ? <Button onClick={() => setReconhecer({ id: h.id })}>Reconhecer</Button> : null)}
          tirar={(r) => (eu?.isAdmin || eu?.papel === "head" || r.por_id === eu?.id ? <button type="button" className="min-h-9 shrink-0 text-ink-muted underline underline-offset-4 hover:text-ink" onClick={() => { if (confirm("Tirar este reconhecimento?")) ir("Reconhecimento tirado.", () => api.del(`${url}/reconhecer/${r.id}`)); }}>Tirar</button> : null)} /></div>)}</div>
      {reconhecer && <Reconhecer contratoId={contratoId} cliente={j.cliente} inicial={reconhecer.id} onClose={() => setReconhecer(null)} />}
      <Dialog open={janela === "personagem"} onOpenChange={(x) => { if (!x) { setJanela(null); setHeroi(null); } }} size="lg" title={`As respostas de ${j.cliente}`} description="Mudar uma resposta refaz as missões que ele ainda não começou."><CriarPersonagem equipe avatar={heroi ?? (j.avatar as J.AvatarId | null)} onAvatar={setHeroi} jogo={j} salvando={fazer.isPending} onSalvar={(p) => ir("Trilha pronta.", () => api.put(`${url}/personagem`, p))} /></Dialog>
      {janela === "missao" && <PorMissao url={url} salvando={fazer.isPending} onClose={() => setJanela(null)} onSalvar={(b) => ir("Missão na trilha.", () => api.post(`${url}/missao`, b))} />}
      {(janela === "pedir" || janela === "devolver") && <Conferir pedir={janela === "pedir"} atual={v?.apoio_id ?? null} fora={j.consultor_id} salvando={fazer.isPending} onClose={() => setJanela(null)} onSalvar={(b) => ir(janela === "pedir" ? "Conferência pedida. O especialista recebeu o aviso." : "Ajuste pedido ao consultor.", () => api.post(`${url}/validacao`, { acao: janela, ...b }))} />}
    </section>
  );
}

function PorMissao({ url, salvando, onClose, onSalvar }: { url: string; salvando: boolean; onClose: () => void; onSalvar: (b: { treino_id: string; fase: string }) => void }) {
  const q = useQuery({ queryKey: ["jogo-missoes", url], queryFn: () => api.get<{ items: { id: string; titulo: string; frente: string | null; fase: string }[] }>(`${url}/missoes`), staleTime: 0 });
  const [id, setId] = useState(""), [fase, setFase] = useState("");
  return (
    <Dialog open onOpenChange={(x) => !x && onClose()} size="sm" title="Pôr missão na trilha" footer={<Button loading={salvando} disabled={!id || !fase} onClick={() => onSalvar({ treino_id: id, fase })}>Pôr na trilha</Button>}>
      <div className="space-y-4"><Field label="Missão"><Select value={id} onChange={(e) => { setId(e.target.value); setFase(q.data?.items.find((t) => t.id === e.target.value)?.fase ?? ""); }}><option value="">{q.isLoading ? "Carregando" : "Escolher"}</option>{q.data?.items.map((t) => <option key={t.id} value={t.id}>{t.titulo}</option>)}</Select></Field>
        <Field label="Etapa"><Select value={fase} onChange={(e) => setFase(e.target.value)}><option value="">Escolher</option>{Jo.ETAPAS.map((e) => <option key={e.id} value={e.id}>{J.NOME_ETAPA[e.id]}</option>)}</Select></Field></div>
    </Dialog>
  );
}
function Conferir({ pedir, atual, fora, salvando, onClose, onSalvar }: { pedir: boolean; atual: string | null; fora: string; salvando: boolean; onClose: () => void; onSalvar: (b: { apoio_id?: string; recado: string | null }) => void }) {
  const q = useQuery({ queryKey: ["jogo-apoios"], enabled: pedir, queryFn: () => api.get<{ items: { id: string; nome: string; cargo: string | null }[] }>("/api/jogo/apoios") });
  const [id, setId] = useState(atual ?? ""), [recado, setRecado] = useState("");
  return (
    <Dialog open onOpenChange={(x) => !x && onClose()} size="sm" title={pedir ? "Pedir conferência" : "Pedir ajuste"} description={pedir ? "O especialista recebe um aviso e abre a trilha deste cliente." : "O consultor recebe o aviso com o que precisa mudar."}
      footer={<Button loading={salvando} disabled={pedir ? !id : recado.trim().length < 3} onClick={() => onSalvar({ ...(pedir ? { apoio_id: id } : {}), recado: recado.trim() || null })}>{pedir ? "Enviar pedido" : "Enviar ajuste"}</Button>}>
      <div className="space-y-4">{pedir && <Field label="Especialista"><Select value={id} onChange={(e) => setId(e.target.value)}><option value="">Escolher</option>{q.data?.items.filter((x) => x.id !== fora).map((x) => <option key={x.id} value={x.id}>{x.nome}{x.cargo ? ` (${x.cargo})` : ""}</option>)}</Select></Field>}
        <Field label={pedir ? "Recado (opcional)" : "O que precisa mudar"}><Textarea value={recado} maxLength={500} onChange={(e) => setRecado(e.target.value)} /></Field></div>
    </Dialog>
  );
}
