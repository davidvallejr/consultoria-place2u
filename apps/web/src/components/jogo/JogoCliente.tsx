/** O jogo no painel do cliente: o mapa, a missão da vez, o personagem, as medalhas e a pergunta da semana. */
import "./jogo.css";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { X } from "lucide-react";
import { avaliacao as A, jogo as J } from "@place2u/domain";
import { api } from "@/lib/api";
import { Button, Dialog, Textarea } from "@/components/ui";
import { EscolhaNota, Estrelas } from "@/components/Avaliar";
import { CriarPersonagem, type Respostas } from "./CriarPersonagem";
import { EscolherHeroi, PECAS_NO_MAXIMO } from "./EscolherHeroi";
import { Heroi } from "./Heroi";
import { MissaoAberta } from "./MissaoAberta";
import { Mundo } from "./Mundo";
import { BarraForca, Equipamento, Medalhas } from "./Pecas";
import { semanaTxt, type JogoC } from "./tipos";

/** o que mudou desde a última visita neste aparelho (nível e medalhas) */
function useConquistas(j: JogoC | null, chave: string) {
  const [novas, setNovas] = useState<string[]>([]), ganhas = j?.medalhas.filter((m) => m.ganha).map((m) => m.id).join() ?? "";
  useEffect(() => {
    if (!j) return;
    try {
      const antes = JSON.parse(localStorage.getItem(chave) ?? "null") as { nivel: number; medalhas: string[] } | null;
      if (antes) { const x = [...(j.nivel > antes.nivel ? [`Você chegou ao nível ${j.nivel}${j.titulo !== J.tituloDe(antes.nivel, j.avatar) ? ` e agora é ${j.titulo}` : ""}.`] : []), ...j.medalhas.filter((m) => m.ganha && !antes.medalhas.includes(m.id)).map((m) => `Medalha nova: ${m.nome}.`)]; if (x.length) setNovas(x); }
      localStorage.setItem(chave, JSON.stringify({ nivel: j.nivel, medalhas: j.medalhas.filter((m) => m.ganha).map((m) => m.id) }));
    } catch { /* sem storage: só não comemora */ }
  }, [j?.nivel, ganhas, chave]); // eslint-disable-line react-hooks/exhaustive-deps
  return { novas, fechar: () => setNovas([]) };
}

export function JogoCliente({ jogo: j, base, no, raiz }: { jogo: JogoC; base: string; /** põe o contrato escolhido no endereço */ no: (url: string) => string; raiz: string }) {
  const nav = useNavigate(), qc = useQueryClient(), guardar = `p2u-jogo:${j.contrato_id}`;
  const [escolhida, setEscolhida] = useState<string | null>(null), [editar, setEditar] = useState(false);
  const [avatar, setAvatar] = useState(j.avatar as J.AvatarId | null), [trocando, setTrocando] = useState(false);
  useEffect(() => setAvatar(j.avatar as J.AvatarId | null), [j.avatar]);
  const trocar = useMutation({ mutationFn: () => api.put(no(`${base}/jogo/avatar`), { avatar }), onSuccess: () => { toast.success(`Agora você é ${J.avatarDe(avatar)?.nome}.`); setTrocando(false); atualizar(); }, onError: (e) => toast.error((e as Error).message) });
  const { novas, fechar } = useConquistas(j.personagem ? j : null, guardar);
  const atualizar = () => { for (const k of ["cliente-jogo", "cliente-publico", "cliente-jornada"]) void qc.invalidateQueries({ queryKey: [k] }); };
  const salvar = useMutation({ mutationFn: (p: Respostas) => api.put(no(`${base}/jogo/personagem`), p), onSuccess: () => { toast.success(j.personagem ? "Respostas salvas. A trilha foi refeita." : "Personagem criado. Sua trilha está pronta."); setEditar(false); atualizar(); }, onError: (e) => toast.error((e as Error).message) });
  const comecar = useMutation({ mutationFn: (id: string) => api.post<{ tarefa_id: string }>(no(`${base}/jogo/missao/${encodeURIComponent(id)}`)), onSuccess: (r) => { atualizar(); nav(`${raiz}/t/${r.tarefa_id}`); }, onError: (e) => toast.error((e as Error).message) });

  if (!j.personagem || editar) return (
    <section className="scroll-mt-16" id="trilha">
      <div className="grid gap-8 rounded-[26px] bg-surface p-5 ring-1 ring-line sm:p-10 lg:grid-cols-[220px_1fr]">
        <div className="lg:sticky lg:top-20 lg:self-start"><div className="flex items-end gap-4 lg:block"><Heroi avatar={avatar} forma={j.forma} pecas={j.pecas} className="h-36 w-28 shrink-0 lg:h-60 lg:w-48" />
          <div className="flex items-center gap-3 lg:mt-6 lg:rounded-2xl lg:bg-canvas lg:p-3"><Heroi avatar={avatar} forma={5} pecas={PECAS_NO_MAXIMO} className="h-28 w-[90px] shrink-0 lg:h-24 lg:w-[76px]" /><p className="text-sm text-ink-muted">{j.personagem ? "O que você já começou continua na trilha." : "Assim fica o personagem no nível máximo. Cada missão sua deixa ele mais perto disso."}</p></div></div></div>
        <div><h2 className="titulo">{j.personagem ? "Suas respostas" : `${j.nome}, o personagem é você`}</h2><p className="mb-7 mt-2 max-w-xl text-ink-muted">Das suas respostas sai uma trilha feita para o seu negócio. Você conclui missões, vence etapas e abre as próximas.</p>
          <CriarPersonagem jogo={j} salvando={salvar.isPending} onSalvar={(p) => salvar.mutate(p)} onDesistir={editar ? () => { setAvatar(j.avatar as J.AvatarId | null); setEditar(false); } : undefined} avatar={avatar} onAvatar={setAvatar} /></div>
      </div>
    </section>
  );
  const acao = (m: J.Missao) => (m.estado === "trancada" ? null : m.tipo === "modelo" ? (j.ativo ? <Button className="h-12 rounded-full px-7 text-[15px]" loading={comecar.isPending} onClick={() => comecar.mutate(m.ref_id)}>Começar missão</Button> : null)
    : <Button variant={m.estado === "feita" ? "secondary" : "primary"} className="h-12 rounded-full px-7 text-[15px]" onClick={() => nav(m.tipo === "tarefa" ? `${raiz}/t/${m.ref_id}` : `${raiz}/curso/${m.curso_id}?aula=${m.ref_id}`)}>{m.estado === "feita" ? "Rever" : "Continuar missão"}</Button>);
  const ganhas = j.medalhas.filter((m) => m.ganha).length;
  return (
    <section className="scroll-mt-16" id="trilha">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="titulo">Sua trilha</h2><p className="mt-1 text-ink-muted">{j.feitas} de {j.total} missões concluídas. Nível {j.nivel}, {j.titulo}.</p></div>
        {j.ativo && <button type="button" className="min-h-11 text-sm text-ink-muted underline underline-offset-4 hover:text-ink" onClick={() => setEditar(true)}>Mudar minhas respostas</button>}</div>
      <div className="mt-5 overflow-hidden rounded-[26px] bg-surface ring-1 ring-line">
        <div className="relative"><Mundo jogo={j} escolhida={escolhida} onEscolher={setEscolhida} guardar={guardar} />
          {novas.length > 0 && <div className="absolute inset-x-3 bottom-5 z-10 flex justify-center"><div role="status" className="conquista flex max-w-md items-start gap-3 rounded-2xl bg-[#ffc857] py-3 pl-5 pr-2 text-[#3c2a05] shadow-xl"><div className="py-1">{novas.map((n) => <p key={n} className="font-semibold">{n}</p>)}</div><button type="button" aria-label="Fechar aviso" className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-black/10" onClick={fechar}><X className="h-5 w-5" /></button></div></div>}
        </div>
        <div className="p-5 sm:p-7"><MissaoAberta jogo={j} chave={escolhida} acao={acao} /></div>
      </div>
      {j.semana && j.ativo && <PerguntaSemana semana={j.semana} url={no(`${base}/jogo/semana`)} sequencia={j.sequencia} onFeito={atualizar} />}
      <div className="mt-10 grid gap-8 lg:grid-cols-[260px_1fr]">
        <div className="text-center"><Heroi avatar={j.avatar} forma={j.forma} pecas={j.pecas} className="mx-auto h-64 w-52" rotulo={`Seu personagem no nível ${j.nivel}, ${j.titulo}`} /><p className="mt-3 text-lg font-semibold">{j.avatar ? J.avatarDe(j.avatar)?.nome : j.titulo}</p><p className="text-sm text-ink-muted">{j.avatar ? `${j.titulo}, nível ${j.nivel}` : `Nível ${j.nivel}`}</p>{j.ativo && <Button variant={j.avatar ? "ghost" : "primary"} className="mt-2" onClick={() => setTrocando(true)}>{j.avatar ? "Trocar personagem" : "Escolher personagem"}</Button>}<div className="mx-auto mt-3 max-w-[240px] text-left"><BarraForca jogo={j} /></div></div>
        <div><h3 className="text-lg font-semibold">Equipamento</h3><p className="text-sm text-ink-muted">Cada missão fortalece uma peça.</p><Equipamento pecas={j.pecas} className="mt-2" />
          <p className="mt-5 text-sm text-ink-muted">Quem caminha com você: <span className="text-ink">{j.aliados.consultor}</span>, seu consultor{j.aliados.especialista ? <>, e <span className="text-ink">{j.aliados.especialista}</span>, especialista{j.aliados.validada ? " que conferiu a sua estratégia" : ""}</> : null}.</p></div>
      </div>
      <h3 className="mt-10 text-lg font-semibold">Medalhas</h3><p className="mb-6 text-sm text-ink-muted">{ganhas} de {j.medalhas.length} conquistadas.</p>
      <Medalhas medalhas={j.medalhas} />
      <Dialog open={trocando} onOpenChange={(v) => { setTrocando(v); if (!v) setAvatar(j.avatar as J.AvatarId | null); }} title="Quem você quer ser?" size="lg" footer={<Button loading={trocar.isPending} disabled={!avatar || avatar === j.avatar} onClick={() => trocar.mutate()}>Usar este personagem</Button>}>
        <p className="mb-4 text-sm text-ink-muted">Nível, peças e medalhas continuam com você.</p><EscolherHeroi valor={avatar} onChange={setAvatar} forma={j.forma} pecas={j.pecas} />
      </Dialog>
    </section>
  );
}

function PerguntaSemana({ semana: s, url, sequencia, onFeito }: { semana: NonNullable<JogoC["semana"]>; url: string; sequencia: number; onFeito: () => void }) {
  const [nota, setNota] = useState(s.resposta?.nota ?? 0), [texto, setTexto] = useState(s.resposta?.comentario ?? ""), [mudar, setMudar] = useState(false);
  const enviar = useMutation({ mutationFn: () => api.post(url, { nota, comentario: texto.trim() || null }), onSuccess: () => { toast.success("Resposta enviada. Seu personagem ganhou força."); setMudar(false); onFeito(); }, onError: (e) => toast.error((e as Error).message) });
  if (s.resposta && !mudar) return <div className="mt-5 flex flex-wrap items-center gap-x-3 px-1 text-sm" data-semana="respondida"><span className="text-ink-muted">Sua semana de {semanaTxt(s.semana)}</span><Estrelas nota={s.resposta.nota} tamanho={18} />{sequencia > 1 && <span className="text-ink-muted">{sequencia} semanas seguidas</span>}<button type="button" className="min-h-11 text-ink-muted underline underline-offset-4 hover:text-ink" onClick={() => setMudar(true)}>Mudar</button></div>;
  const falta = !nota || (A.pedeComentario(nota) && texto.trim().length < A.COMENTARIO_MIN);
  return (
    <form className="mt-5 space-y-3 rounded-[22px] bg-surface p-5 ring-1 ring-line sm:p-6" onSubmit={(e) => { e.preventDefault(); if (!falta) enviar.mutate(); }} data-semana="pergunta">
      <EscolhaNota pergunta={`Como foi a semana de ${semanaTxt(s.semana)} na sua consultoria?`} nota={nota} onChange={setNota} />
      {nota > 0 && <><label className="block text-sm"><span className="text-ink-muted">{A.pedeComentario(nota) ? "O que faltou para ser 5 estrelas?" : "Quer contar o que funcionou? (opcional)"}</span><Textarea className="mt-1 min-h-[76px]" maxLength={1000} value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
        <div className="flex flex-wrap items-center gap-3"><Button type="submit" loading={enviar.isPending} disabled={falta}>Enviar resposta</Button><span className="text-xs text-ink-muted">Quem lê é o seu consultor, o especialista e a direção.</span></div></>}
    </form>
  );
}
