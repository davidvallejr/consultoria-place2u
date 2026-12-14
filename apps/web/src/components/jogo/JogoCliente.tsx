/** A evolução do seller no painel dele: o mapa, a tarefa da vez, o estágio, as competências, as medalhas e a pergunta da semana. */
import "./jogo.css";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { X } from "lucide-react";
import { avaliacao as A, ferramentas as F, jogo as J } from "@place2u/domain";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { Button, Dialog, Textarea } from "@/components/ui";
import { EscolhaNota, Estrelas } from "@/components/Avaliar";
import { CriarPersonagem, type Respostas } from "./CriarPersonagem";
import { EscolherHeroi } from "./EscolherHeroi";
import { Heroi } from "./Heroi";
import { MissaoAberta } from "./MissaoAberta";
import { Mundo } from "./Mundo";
import { Amuletos, Cinto, Estagio } from "./Competencias";
import { BarraForca, Medalhas, Equipamentos, Problema } from "./Pecas";
import { semanaTxt, type JogoC } from "./tipos";

/** o que mudou desde a última visita neste aparelho: estágio, nível, reconhecimentos, ferramentas e medalhas */
function useConquistas(j: JogoC | null, chave: string) {
  const [novas, setNovas] = useState<string[]>([]), ganhas = j?.medalhas.filter((m) => m.ganha).map((m) => m.id).join() ?? "", sabe = j?.habilidades.map((h) => `${h.nivel}.${h.reconhecimentos.length}`).join() ?? "";
  useEffect(() => {
    if (!j) return;
    const saber = j.habilidades.filter((h) => h.tipo === "tecnica" && h.nivel > 0).map((h) => h.id), recs = j.habilidades.flatMap((h) => h.reconhecimentos.map((r) => ({ ...r, nome: h.nome })));
    try {
      const antes = JSON.parse(localStorage.getItem(chave) ?? "null") as { nivel: number; estagio?: number; medalhas: string[]; saber?: string[]; vistos?: string[] } | null;
      if (antes) { const x = [...(antes.estagio && j.estagio > antes.estagio ? [`Você evoluiu: agora é ${j.titulo.toLowerCase()}.`] : j.nivel > antes.nivel ? [`Você chegou ao nível ${j.nivel}.`] : []), ...(antes.vistos ? recs.filter((r) => !antes.vistos!.includes(r.id)).map((r) => `${r.por.split(" ")[0]} reconheceu: ${r.nome}.`) : []), ...(antes.saber ? saber.filter((id) => !antes.saber!.includes(id)).map((id) => `Ferramenta nova: ${F.ferramentaDe(id)?.nome}.`) : []), ...j.medalhas.filter((m) => m.ganha && !antes.medalhas.includes(m.id)).map((m) => `Conquista nova: ${m.nome}.`)]; if (x.length) setNovas(x.slice(0, 4)); }
      localStorage.setItem(chave, JSON.stringify({ nivel: j.nivel, estagio: j.estagio, saber, vistos: recs.map((r) => r.id), medalhas: j.medalhas.filter((m) => m.ganha).map((m) => m.id) }));
    } catch { /* sem storage: só não comemora */ }
  }, [j?.nivel, j?.estagio, ganhas, sabe, chave]); // eslint-disable-line react-hooks/exhaustive-deps
  return { novas, fechar: () => setNovas([]) };
}

type Aba = "tecnicas" | "comportamento" | "medalhas";
const ABAS: Record<Aba, string> = { tecnicas: "Competências técnicas", comportamento: "Comportamento", medalhas: "Conquistas" };

export function JogoCliente({ jogo: j, base, no, raiz }: { jogo: JogoC; base: string; /** põe o contrato escolhido no endereço */ no: (url: string) => string; raiz: string }) {
  const nav = useNavigate(), qc = useQueryClient(), guardar = `p2u-jogo:${j.contrato_id}`;
  const [escolhida, setEscolhida] = useState<string | null>(null), [editar, setEditar] = useState(false);
  const [avatar, setAvatar] = useState(j.avatar as J.AvatarId | null), [trocando, setTrocando] = useState(false);
  useEffect(() => setAvatar(j.avatar as J.AvatarId | null), [j.avatar]);
  const trocar = useMutation({ mutationFn: () => api.put(no(`${base}/jogo/avatar`), { avatar }), onSuccess: () => { toast.success("Imagem trocada."); setTrocando(false); atualizar(); }, onError: (e) => toast.error((e as Error).message) });
  const { novas, fechar } = useConquistas(j.personagem ? j : null, guardar);
  const atualizar = () => { for (const k of ["cliente-jogo", "cliente-publico", "cliente-jornada"]) void qc.invalidateQueries({ queryKey: [k] }); };
  const salvar = useMutation({ mutationFn: (p: Respostas) => api.put(no(`${base}/jogo/personagem`), p), onSuccess: () => { toast.success(j.personagem ? "Respostas salvas. A trilha foi refeita." : "Sua trilha está pronta."); setEditar(false); atualizar(); }, onError: (e) => toast.error((e as Error).message) });
  const [aba, setAba] = useState<Aba>("tecnicas"), treinar = useMutation({ mutationFn: (habilidade: string | null) => api.put(no(`${base}/jogo/treinando`), { habilidade }), onSuccess: (_, h) => { toast.success(h ? "Prioridade escolhida. O seu consultor foi avisado." : "Prioridade retirada."); atualizar(); }, onError: (e) => toast.error((e as Error).message) });
  const comecar = useMutation({ mutationFn: (id: string) => api.post<{ tarefa_id: string }>(no(`${base}/jogo/missao/${encodeURIComponent(id)}`)), onSuccess: (r) => { atualizar(); nav(`${raiz}/t/${r.tarefa_id}`); }, onError: (e) => toast.error((e as Error).message) });

  if (!j.personagem || editar) return (
    <section className="scroll-mt-16" id="trilha">
      <div className="grid gap-6 rounded-[26px] bg-surface p-5 ring-1 ring-line sm:p-7 lg:grid-cols-[220px_1fr]">
        <div className="lg:sticky lg:top-20 lg:self-start"><div className="flex items-end gap-4 lg:block"><Heroi avatar={avatar} forma={j.forma} className="h-36 w-28 shrink-0 lg:h-60 lg:w-48" />
          <div className="flex items-center gap-3 lg:mt-6 lg:rounded-2xl lg:bg-canvas lg:p-3"><Heroi avatar={avatar} forma={5} className="h-28 w-[90px] shrink-0 lg:h-24 lg:w-[76px]" /><p className="text-sm text-ink-muted">{j.personagem ? "O que você já começou continua na trilha." : "Assim você vai estar quando chegar a empresário do e-commerce."}</p></div></div></div>
        <div><h2 className="titulo">{j.personagem ? "Suas respostas" : `${j.nome}, sua evolução começa aqui`}</h2><p className="mb-5 mt-1 max-w-xl text-ink-muted">De quem vende em marketplace a empresário do e-commerce. Das suas respostas sai uma trilha feita para o seu negócio, com as competências técnicas e os comportamentos que essa mudança pede.</p>
          <CriarPersonagem jogo={j} salvando={salvar.isPending} onSalvar={(p) => salvar.mutate(p)} onDesistir={editar ? () => { setAvatar(j.avatar as J.AvatarId | null); setEditar(false); } : undefined} avatar={avatar} onAvatar={setAvatar} /></div>
      </div>
    </section>
  );
  const acao = (m: J.Missao) => (m.estado === "trancada" ? null : m.tipo === "modelo" ? (j.ativo ? <Button className="h-12 rounded-full px-7 text-[15px]" loading={comecar.isPending} onClick={() => comecar.mutate(m.ref_id)}>Começar tarefa</Button> : null)
    : <Button variant={m.estado === "feita" ? "secondary" : "primary"} className="h-12 rounded-full px-7 text-[15px]" onClick={() => nav(m.tipo === "tarefa" ? `${raiz}/t/${m.ref_id}` : `${raiz}/curso/${m.curso_id}?aula=${m.ref_id}`)}>{m.estado === "feita" ? "Rever" : "Continuar tarefa"}</Button>);
  const lugar = J.baseDe(j.personagem), ganhas = j.medalhas.filter((m) => m.ganha).length;
  return (
    <section className="scroll-mt-20 space-y-4 sm:space-y-5" id="trilha">
      <div className="overflow-hidden rounded-[26px] bg-surface ring-1 ring-line">
        <div className="flex flex-wrap items-center justify-between gap-x-3 px-5 py-4 sm:px-7"><div><h2 className="titulo">Sua trilha</h2><p className="mt-1 text-ink-muted">{j.feitas} de {j.total} tarefas concluídas.</p></div>
          {j.ativo && <button type="button" className="min-h-11 text-sm text-ink-muted underline underline-offset-4 hover:text-ink" onClick={() => setEditar(true)}>Mudar minhas respostas</button>}</div>
        <div className="relative"><Mundo jogo={j} escolhida={escolhida} onEscolher={setEscolhida} guardar={guardar} />
          {novas.length > 0 && <div className="absolute inset-x-3 bottom-5 z-10 flex justify-center"><div role="status" className="conquista flex max-w-md items-start gap-3 rounded-2xl bg-[#ffc857] py-3 pl-5 pr-2 text-[#3c2a05] shadow-xl"><div className="py-1">{novas.map((n) => <p key={n} className="font-semibold">{n}</p>)}</div><button type="button" aria-label="Fechar aviso" className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-black/10" onClick={fechar}><X className="h-5 w-5" /></button></div></div>}
        </div>
        <div className="p-5 sm:p-7"><Problema etapa={j.etapas.find((e) => e.id === j.etapa_atual)!} /><MissaoAberta jogo={j} chave={escolhida} acao={acao} /></div>
      </div>
      {j.semana && j.ativo && <PerguntaSemana semana={j.semana} url={no(`${base}/jogo/semana`)} sequencia={j.sequencia} onFeito={atualizar} />}
      <div className="grid gap-4 sm:gap-5 lg:grid-cols-[380px_1fr]">
        <div className="secao">
          <div className="flex items-center gap-4"><div className="shrink-0 rounded-[22px] bg-canvas px-2 pt-3"><Heroi avatar={j.avatar} forma={j.forma} className="h-36 w-28" rotulo={`Você no estágio ${j.titulo}, nível ${j.nivel}`} /></div>
            <div className="min-w-0"><p className="text-sm text-ink-muted">Você é</p><h3 className="text-2xl font-semibold leading-tight">{j.titulo}</h3><p className="mt-1 text-sm text-ink-muted">Nível {j.nivel}</p>{j.ativo && <button type="button" className="min-h-11 text-sm font-semibold underline underline-offset-4" onClick={() => setTrocando(true)}>{j.avatar ? "Trocar imagem" : "Escolher imagem"}</button>}</div></div>
          <div className="mt-4"><BarraForca jogo={j} /></div>
          <div className="mt-5"><Estagio jogo={j} quem="cliente" semTitulo /></div>
        </div>
        <div className="secao" id="equipamentos"><h3 className="text-xl font-semibold">O seu negócio hoje</h3><p className="mb-4 mt-1 max-w-2xl text-ink-muted">{j.estagio < 3 ? J.BASE_HOJE[lugar] : J.BASE_DEPOIS[lugar]} Cada tarefa concluída melhora um equipamento, e o lugar muda quando você evolui.</p>
          <Equipamentos pecas={j.pecas} /></div>
      </div>
      <div className="secao">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Sua evolução">{(Object.entries(ABAS) as [Aba, string][]).map(([id, t]) => <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => setAba(id)} className={cn("min-h-11 rounded-full px-4 text-sm font-semibold transition", aba === id ? "btn-escuro bg-ink text-canvas" : "text-ink-muted ring-1 ring-line hover:text-ink")}>{t}</button>)}</div>
      <div className="mt-5" role="tabpanel" aria-label={ABAS[aba]}>
        {aba === "medalhas" ? <><p className="mb-6 text-sm text-ink-muted">{ganhas} de {j.medalhas.length} alcançadas.</p><Medalhas medalhas={j.medalhas} /></> : <><p className="mb-4 max-w-2xl text-sm text-ink-muted">{aba === "tecnicas" ? "A sua caixa de ferramentas. Cada competência que você começa abre uma ferramenta de trabalho. Para dominar, a sua equipe confirma que você faz sozinho." : "Como um empresário age no dia a dia. Alguns saem do que você faz aqui, outros a sua equipe reconhece nas reuniões."}</p>
          {(() => { const C = aba === "tecnicas" ? Cinto : Amuletos; return <C key={aba} habilidades={j.habilidades} treinando={j.treinando} caixa={j.contrato_id} treinandoAgora={treinar.isPending} onTreinar={j.ativo ? (id) => treinar.mutate(id) : undefined} />; })()}</>}
      </div>
      <p className="mt-6 text-sm text-ink-muted">Quem trabalha pela sua evolução: <span className="text-ink">{j.aliados.consultor}</span> conduz o seu plano{j.aliados.especialista ? <>, <span className="text-ink">{j.aliados.especialista}</span> {j.aliados.validada ? "conferiu" : "confere"} a estratégia</> : null} e a equipe da Place2u confirma cada competência que você passa a fazer sozinho.</p>
      </div>
      <Dialog open={trocando} onOpenChange={(v) => { setTrocando(v); if (!v) setAvatar(j.avatar as J.AvatarId | null); }} title="Quem representa você?" size="lg" footer={<Button loading={trocar.isPending} disabled={!avatar || avatar === j.avatar} onClick={() => trocar.mutate()}>Usar esta imagem</Button>}>
        <p className="mb-4 text-sm text-ink-muted">Muda só a imagem. Sua evolução continua igual.</p><EscolherHeroi nome={j.nome} valor={avatar} onChange={setAvatar} forma={j.forma} />
      </Dialog>
    </section>
  );
}

function PerguntaSemana({ semana: s, url, sequencia, onFeito }: { semana: NonNullable<JogoC["semana"]>; url: string; sequencia: number; onFeito: () => void }) {
  const [nota, setNota] = useState(s.resposta?.nota ?? 0), [texto, setTexto] = useState(s.resposta?.comentario ?? ""), [mudar, setMudar] = useState(false);
  const enviar = useMutation({ mutationFn: () => api.post(url, { nota, comentario: texto.trim() || null }), onSuccess: () => { toast.success("Resposta enviada. Ela conta na sua evolução."); setMudar(false); onFeito(); }, onError: (e) => toast.error((e as Error).message) });
  if (s.resposta && !mudar) return <div className="flex flex-wrap items-center gap-x-3 px-1 text-sm" data-semana="respondida"><span className="text-ink-muted">Sua semana de {semanaTxt(s.semana)}</span><Estrelas nota={s.resposta.nota} tamanho={18} />{sequencia > 1 && <span className="text-ink-muted">{sequencia} semanas seguidas</span>}<button type="button" className="min-h-11 text-ink-muted underline underline-offset-4 hover:text-ink" onClick={() => setMudar(true)}>Mudar</button></div>;
  const falta = !nota || (A.pedeComentario(nota) && texto.trim().length < A.COMENTARIO_MIN);
  return (
    <form className="secao space-y-3" onSubmit={(e) => { e.preventDefault(); if (!falta) enviar.mutate(); }} data-semana="pergunta">
      <EscolhaNota pergunta={`Como foi a semana de ${semanaTxt(s.semana)} na sua consultoria?`} nota={nota} onChange={setNota} />
      {nota > 0 && <><label className="block text-sm"><span className="text-ink-muted">{A.pedeComentario(nota) ? "O que faltou para ser 5 estrelas?" : "Quer contar o que funcionou? (opcional)"}</span><Textarea className="mt-1 min-h-[76px]" maxLength={1000} value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
        <div className="flex flex-wrap items-center gap-3"><Button type="submit" loading={enviar.isPending} disabled={falta}>Enviar resposta</Button><span className="text-xs text-ink-muted">Quem lê é o seu consultor, o especialista e a direção.</span></div></>}
    </form>
  );
}
