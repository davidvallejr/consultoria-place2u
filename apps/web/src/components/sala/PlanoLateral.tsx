/**
 * Plano ao vivo — a lateral da sala onde o plano vai se MONTANDO enquanto a conversa acontece.
 * Dos dois lados (quem conduz e quem recebe: cliente ou parceiro) o plano aparece crescendo: cada item entra com um
 * "encaixe", se agrupa em Próximo passo × Próxima etapa e mostra o quanto do 5W2H já está definido (7 pontinhos).
 * Quem conduz: escreve, edita, pede sugestões à IA e abre a revisão. Quem recebe: acompanha, propõe itens e confirma.
 * Antes de encerrar: o sistema pergunta o que falta (quem fará? até quando?) e os dois lados confirmam.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, Sparkles, Plus, Pencil, Trash2, Lock, Undo2, X } from "lucide-react";
import { planoVivo as PV } from "@place2u/domain";
import { api } from "@/lib/api";
import { salaAoVivo } from "@/lib/sala-ao-vivo";
import { cn } from "@/lib/cn";

type Item = PV.ItemPlano;
type Rascunho = Omit<Item, "id" | "autor">;
const vazio = (): Rascunho => ({ o_que: "", quem: "", quando: "", como: "", por_que: "", onde: "", quanto: "", etapa: "proximo_passo", natureza: "entrega" });
const COR: Record<PV.Natureza, string> = {
  entrega: "bg-sky-400/15 text-sky-200 ring-sky-300/30",
  dever: "bg-amber-400/15 text-amber-200 ring-amber-300/30",
  aprovado: "bg-emerald-400/15 text-emerald-200 ring-emerald-300/30",
  nao_aprovado: "bg-rose-400/15 text-rose-200 ring-rose-300/30",
};
const dataBR = (d: string) => (d ? d.split("-").reverse().slice(0, 2).join("/") : "");

interface Props {
  plano: PV.PlanoVivo;
  lado: PV.Lado;
  eventoId: string;
  /** manda uma ação para a sala (o servidor aplica e devolve o plano a todos) */
  enviar: (acao: PV.AcaoPlano) => void;
  erro: { erro: string; perguntas: { id: string; texto: string }[] } | null;
  limparErro: () => void;
  onFechar: () => void;
}

export function PlanoLateral({ plano, lado, eventoId, enviar, erro, limparErro, onFechar }: Props) {
  const conduz = lado === "equipe";
  const [editando, setEditando] = useState<{ id: string | null; r: Rascunho } | null>(null);
  const [sugestoes, setSugestoes] = useState<Rascunho[]>([]);
  const [pensando, setPensando] = useState(false);
  const [aviso, setAviso] = useState("");
  // itens que acabaram de chegar ganham o brilho de "encaixe"
  const vistos = useRef(new Set<string>());
  const novos = useMemo(() => { const n = new Set(plano.itens.filter((i) => !vistos.current.has(i.id)).map((i) => i.id)); return n; }, [plano.itens]);
  useEffect(() => { const t = setTimeout(() => { for (const i of plano.itens) vistos.current.add(i.id); }, 1600); return () => clearTimeout(t); }, [plano.itens]);
  const fim = useRef<HTMLDivElement>(null);
  useEffect(() => { if (novos.size) fim.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [novos]);

  const bloqueado = plano.fase === "confirmado";
  const meuOk = !!plano.confirmacoes[lado];
  const total = plano.itens.length;
  const completos = plano.itens.filter((i) => !PV.faltasDoItem(i).length).length;

  async function sugerir() {
    setPensando(true); setAviso("");
    try {
      const r = await api.post<{ sugestoes: Rascunho[] }>(`/api/plano-vivo/${eventoId}/sugerir`, { texto: salaAoVivo.recente() });
      setSugestoes(r.sugestoes); if (!r.sugestoes.length) setAviso("A IA não achou compromissos novos na conversa recente.");
    } catch (e) { setAviso((e as Error).message); } finally { setPensando(false); }
  }
  function salvar() {
    if (!editando || !editando.r.o_que.trim()) return;
    enviar(editando.id ? { a: "editar", id: editando.id, item: { ...editando.r } } : { a: "add", item: { ...editando.r } });
    setEditando(null);
  }
  const podeMexer = (i: Item) => !bloqueado && (conduz || i.autor.lado === "convidado");

  return (
    <aside data-plano className="flex h-full w-full flex-col overflow-hidden rounded-2xl bg-[#0b1220]/95 text-white ring-1 ring-white/10 backdrop-blur">
      <header className="flex items-start justify-between gap-2 border-b border-white/10 px-4 py-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.18em] text-cyan-300/80">Plano ao vivo</p>
          <p className="text-sm font-semibold">{total ? `${total} ${total === 1 ? "item" : "itens"} · ${completos} com quem e quando` : "Montando enquanto conversamos"}</p>
        </div>
        <button type="button" onClick={onFechar} aria-label="Recolher plano" className="rounded-full p-1.5 text-white/60 hover:bg-white/10 hover:text-white"><ChevronLeft className="h-4 w-4 rotate-180" /></button>
      </header>

      {/* a "obra": barra que enche conforme o plano fica completo */}
      <div className="h-1 bg-white/5"><div className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-700" style={{ width: `${total ? (completos / total) * 100 : 0}%` }} /></div>

      <div className="flex-1 space-y-4 overflow-y-auto px-3 py-3">
        {!total && (
          <div className="mt-6 px-3 text-center text-sm text-white/55">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-dashed border-cyan-300/40"><Plus className="h-5 w-5 text-cyan-300/70" /></div>
            {conduz ? "Cada combinado que surgir na conversa vira um item aqui. A outra parte vê o plano se formando ao vivo." : "O que for combinado nesta reunião vai aparecer aqui, item por item. Você também pode propor um."}
          </div>
        )}
        {(["proximo_passo", "proxima_etapa"] as const).map((etapa) => {
          const lista = plano.itens.filter((i) => i.etapa === etapa);
          if (!lista.length) return null;
          return (
            <section key={etapa}>
              <p className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-white/50">
                <span className={cn("h-1.5 w-1.5 rounded-full", etapa === "proximo_passo" ? "bg-cyan-300" : "bg-violet-300")} />{PV.ETAPA_TXT[etapa]}
              </p>
              <ol className="relative space-y-2 border-l border-white/10 pl-3">
                {lista.map((i) => {
                  const faltas = PV.faltasDoItem(i);
                  const perguntado = erro?.perguntas.some((p) => p.id === i.id);
                  return (
                    <li key={i.id} className={cn("group relative rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/10 transition", novos.has(i.id) && "animate-[abrir_.5s_ease-out] ring-cyan-300/60 shadow-[0_0_24px_-6px_rgba(34,211,238,.6)]", perguntado && "ring-amber-300/70")}>
                      <span className={cn("absolute -left-[17px] top-4 h-2 w-2 rounded-full", faltas.length ? "bg-white/30" : "bg-emerald-400")} />
                      <div className="flex items-start justify-between gap-2">
                        <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1", COR[i.natureza])}>{PV.NATUREZA_TXT[i.natureza]}</span>
                        {podeMexer(i) && (
                          <span className="flex gap-1 opacity-0 transition group-hover:opacity-100">
                            <button type="button" aria-label="Editar" onClick={() => setEditando({ id: i.id, r: { ...i } })} className="rounded p-1 text-white/50 hover:text-white"><Pencil className="h-3.5 w-3.5" /></button>
                            <button type="button" aria-label="Remover" onClick={() => enviar({ a: "remover", id: i.id })} className="rounded p-1 text-white/50 hover:text-rose-300"><Trash2 className="h-3.5 w-3.5" /></button>
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-sm font-medium leading-snug">{i.o_que}</p>
                      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-white/65">
                        {i.quem && <span>👤 {i.quem}</span>}
                        {i.quando && <span>📅 até {dataBR(i.quando)}</span>}
                        {i.quanto && <span>🎯 {i.quanto}</span>}
                        {i.onde && <span>📍 {i.onde}</span>}
                      </div>
                      {(i.como || i.por_que) && <p className="mt-1 text-[12px] text-white/50">{i.como}{i.como && i.por_que ? " — " : ""}{i.por_que && <em>{i.por_que}</em>}</p>}
                      <div className="mt-2 flex items-center gap-1" title={`5W2H: ${PV.preenchidos(i)} de 7 definidos`}>
                        {PV.CAMPOS_5W2H.map((c) => <span key={c.k} className={cn("h-1 flex-1 rounded-full", String(i[c.k]).trim() ? "bg-cyan-300/80" : "bg-white/10")} />)}
                      </div>
                      {faltas.length > 0 && <p className="mt-1.5 text-[11px] text-amber-200/80">Falta: {faltas.map((k) => PV.CAMPOS_5W2H.find((c) => c.k === k)!.rotulo.toLowerCase()).join(", ")}</p>}
                      {i.autor.lado === "convidado" && <p className="mt-1 text-[10px] text-white/40">proposto por {i.autor.nome.split(" ")[0]}</p>}
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}

        {/* sugestões da IA (só quem conduz vê): aceitar vira item */}
        {conduz && sugestoes.length > 0 && (
          <section className="rounded-xl border border-dashed border-violet-300/40 p-2">
            <p className="mb-1 flex items-center gap-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-violet-200/80"><Sparkles className="h-3.5 w-3.5" /> A IA ouviu estes combinados</p>
            {sugestoes.map((s, k) => (
              <div key={k} className="flex items-start gap-2 rounded-lg px-1 py-1.5 text-sm">
                <p className="flex-1"><span className="text-white/90">{s.o_que}</span>{(s.quem || s.quando) && <span className="text-white/50"> · {s.quem}{s.quando && ` até ${dataBR(s.quando)}`}</span>}</p>
                <button type="button" aria-label="Aceitar" onClick={() => { enviar({ a: "add", item: { ...s } }); setSugestoes((x) => x.filter((_, j) => j !== k)); }} className="rounded-full bg-emerald-400/20 p-1 text-emerald-200 hover:bg-emerald-400/30"><Check className="h-3.5 w-3.5" /></button>
                <button type="button" aria-label="Descartar" onClick={() => setSugestoes((x) => x.filter((_, j) => j !== k))} className="rounded-full p-1 text-white/40 hover:text-white"><X className="h-3.5 w-3.5" /></button>
              </div>
            ))}
          </section>
        )}
        <div ref={fim} />
      </div>

      {/* perguntas antes de fechar */}
      {erro && (
        <div className="mx-3 mb-2 rounded-xl bg-amber-400/10 p-3 text-[13px] text-amber-100 ring-1 ring-amber-300/30">
          <div className="flex justify-between gap-2"><p className="font-semibold">{erro.erro}</p><button type="button" onClick={limparErro} aria-label="Fechar"><X className="h-3.5 w-3.5" /></button></div>
          {erro.perguntas.map((p) => (
            <button key={p.id} type="button" disabled={!conduz} onClick={() => { const i = plano.itens.find((x) => x.id === p.id); if (i) setEditando({ id: i.id, r: { ...i } }); }} className="mt-1 block text-left underline-offset-2 hover:underline">• {p.texto}</button>
          ))}
        </div>
      )}
      {aviso && <p className="mx-3 mb-2 text-[12px] text-white/60">{aviso}</p>}

      {/* edição / novo item */}
      {editando ? (
        <div className="space-y-2 border-t border-white/10 p-3 text-sm">
          <textarea autoFocus rows={2} value={editando.r.o_que} onChange={(e) => setEditando({ ...editando, r: { ...editando.r, o_que: e.target.value } })} placeholder="O que será feito?" className="w-full resize-none rounded-lg bg-white/10 px-3 py-2 outline-none ring-cyan-300/50 placeholder:text-white/40 focus:ring-2" />
          <div className="grid grid-cols-2 gap-2">
            <input value={editando.r.quem} onChange={(e) => setEditando({ ...editando, r: { ...editando.r, quem: e.target.value } })} placeholder="Quem fará" className="rounded-lg bg-white/10 px-3 py-1.5 outline-none placeholder:text-white/40" />
            <input type="date" value={editando.r.quando} onChange={(e) => setEditando({ ...editando, r: { ...editando.r, quando: e.target.value } })} className="rounded-lg bg-white/10 px-3 py-1.5 outline-none [color-scheme:dark]" />
            <input value={editando.r.como} onChange={(e) => setEditando({ ...editando, r: { ...editando.r, como: e.target.value } })} placeholder="Como" className="rounded-lg bg-white/10 px-3 py-1.5 outline-none placeholder:text-white/40" />
            <input value={editando.r.por_que} onChange={(e) => setEditando({ ...editando, r: { ...editando.r, por_que: e.target.value } })} placeholder="Por quê" className="rounded-lg bg-white/10 px-3 py-1.5 outline-none placeholder:text-white/40" />
            <input value={editando.r.onde} onChange={(e) => setEditando({ ...editando, r: { ...editando.r, onde: e.target.value } })} placeholder="Onde (canal, loja…)" className="rounded-lg bg-white/10 px-3 py-1.5 outline-none placeholder:text-white/40" />
            <input value={editando.r.quanto} onChange={(e) => setEditando({ ...editando, r: { ...editando.r, quanto: e.target.value } })} placeholder="Quanto (meta, custo)" className="rounded-lg bg-white/10 px-3 py-1.5 outline-none placeholder:text-white/40" />
            <select value={editando.r.natureza} onChange={(e) => setEditando({ ...editando, r: { ...editando.r, natureza: e.target.value as PV.Natureza } })} className="rounded-lg bg-white/10 px-2 py-1.5 outline-none [color-scheme:dark]">
              {Object.entries(PV.NATUREZA_TXT).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
            </select>
            <select value={editando.r.etapa} onChange={(e) => setEditando({ ...editando, r: { ...editando.r, etapa: e.target.value as PV.Etapa } })} className="rounded-lg bg-white/10 px-2 py-1.5 outline-none [color-scheme:dark]">
              {Object.entries(PV.ETAPA_TXT).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditando(null)} className="rounded-full px-3 py-1.5 text-white/60 hover:text-white">Cancelar</button>
            <button type="button" onClick={salvar} disabled={!editando.r.o_que.trim()} className="rounded-full bg-cyan-400 px-4 py-1.5 font-semibold text-ink disabled:opacity-40">{editando.id ? "Salvar" : "Adicionar"}</button>
          </div>
        </div>
      ) : (
        <footer className="space-y-2 border-t border-white/10 p-3">
          {plano.fase === "confirmado" ? (
            <div className="rounded-xl bg-emerald-400/10 p-3 text-[13px] text-emerald-100 ring-1 ring-emerald-300/30">
              <p className="flex items-center gap-1.5 font-semibold"><Lock className="h-3.5 w-3.5" /> Plano confirmado pelos dois lados</p>
              {Object.values(plano.confirmacoes).map((c) => c && <p key={c.nome} className="text-[12px] text-emerald-100/70">{c.nome} · {new Date(c.em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</p>)}
              {conduz && <button type="button" onClick={() => enviar({ a: "reabrir" })} className="mt-1 flex items-center gap-1 text-[12px] underline"><Undo2 className="h-3 w-3" /> Reabrir para ajustar</button>}
            </div>
          ) : plano.fase === "revisao" ? (
            <div className="space-y-2">
              <p className="text-[13px] text-white/80">Revisão: confira o plano acima. Confirmando, ele vai para {conduz ? "o painel e o acompanhamento" : "o seu painel"}.</p>
              <div className="flex gap-2 text-[12px] text-white/60">
                <span className={cn(plano.confirmacoes.equipe && "text-emerald-300")}>{plano.confirmacoes.equipe ? "✓" : "○"} quem conduz</span>
                <span className={cn(plano.confirmacoes.convidado && "text-emerald-300")}>{plano.confirmacoes.convidado ? "✓" : "○"} {conduz ? "a outra parte" : "você"}</span>
              </div>
              <button type="button" disabled={meuOk} onClick={() => enviar({ a: "confirmar" })} className="w-full rounded-full bg-emerald-400 py-2 text-sm font-bold text-ink disabled:opacity-50">{meuOk ? "Você já confirmou · aguardando" : "Confirmo o plano"}</button>
              {conduz && <button type="button" onClick={() => enviar({ a: "reabrir" })} className="w-full text-[12px] text-white/50 hover:text-white">Voltar a editar</button>}
            </div>
          ) : (
            <>
              <div className="flex gap-2">
                <button type="button" onClick={() => setEditando({ id: null, r: vazio() })} className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white/10 py-2 text-sm hover:bg-white/15"><Plus className="h-4 w-4" /> {conduz ? "Item" : "Propor item"}</button>
                {conduz && <button type="button" onClick={sugerir} disabled={pensando} className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-violet-500/25 py-2 text-sm text-violet-100 hover:bg-violet-500/35 disabled:opacity-50"><Sparkles className={cn("h-4 w-4", pensando && "animate-pulse")} /> {pensando ? "Ouvindo…" : "Sugerir da conversa"}</button>}
              </div>
              {conduz && total > 0 && <button type="button" onClick={() => { limparErro(); enviar({ a: "revisar" }); }} className="w-full rounded-full bg-cyan-400 py-2 text-sm font-bold text-ink">Fechar o plano e pedir confirmação</button>}
            </>
          )}
        </footer>
      )}
    </aside>
  );
}
