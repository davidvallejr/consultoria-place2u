/** As perguntas que montam a trilha e a imagem do seller. Das respostas sai a trilha, então cada uma muda alguma coisa no caminho. */
import { useState } from "react";
import { jogo as J, NICHOS, UFS } from "@place2u/domain";
import { Button, Field, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import { EscolherHeroi } from "./EscolherHeroi";
import type { JogoC } from "./tipos";

export type Respostas = J.Personagem & { avatar: J.AvatarId | null };

const CANAL: Record<string, string> = { ML: "Mercado Livre", SHO: "Shopee", AMZ: "Amazon", TTK: "TikTok Shop" };
function Opcoes<T extends string>({ pergunta, dica, opcoes, valor, onChange }: { pergunta: string; dica?: string; opcoes: Record<T, string>; valor: T[]; onChange: (v: T) => void }) {
  return (
    <fieldset><legend className="font-semibold">{pergunta}</legend>{dica && <p className="text-sm text-ink-muted">{dica}</p>}
      <div className="mt-2.5 flex flex-wrap gap-2">{(Object.entries(opcoes) as [T, string][]).map(([id, t]) => (
        <button key={id} type="button" aria-pressed={valor.includes(id)} onClick={() => onChange(id)} className={cn("min-h-11 rounded-2xl border px-4 py-2 text-left text-sm font-medium transition", valor.includes(id) ? "border-[var(--escola,#ff6f21)] bg-[var(--escola,#ff6f21)]/10 ring-1 ring-[var(--escola,#ff6f21)]" : "border-line hover:border-ink-soft")}>{t}</button>
      ))}</div></fieldset>
  );
}
/** `equipe`: o consultor respondendo junto pode deixar a escolha do personagem para o cliente */
export function CriarPersonagem({ jogo, salvando, onSalvar, onDesistir, equipe, avatar, onAvatar }: { jogo: Pick<JogoC, "nome" | "personagem" | "sugestao" | "forma" | "pecas">; salvando: boolean; onSalvar: (p: Respostas) => void; onDesistir?: () => void; equipe?: boolean; avatar: J.AvatarId | null; onAvatar: (id: J.AvatarId) => void }) {
  const [p, setP] = useState<Partial<J.Personagem>>(jogo.personagem ? { ...jogo.personagem, base: J.baseDe(jogo.personagem) } : { canais: jogo.sugestao.canais, uf: jogo.sugestao.uf, nicho: jogo.sugestao.nicho });
  const por = (x: Partial<J.Personagem>) => setP((a) => ({ ...a, ...x })), canais = p.canais ?? [];
  const semHeroi = !equipe && !avatar, falta = semHeroi || !p.base || !p.momento || !p.modelo || !p.estrutura || !p.estilo || !canais.length;
  const nichos = p.nicho && !NICHOS.includes(p.nicho) ? [p.nicho, ...NICHOS] : NICHOS;
  return (
    <form className="space-y-7" onSubmit={(e) => { e.preventDefault(); if (!falta) onSalvar({ base: p.base, modelo: p.modelo!, estrutura: p.estrutura!, momento: p.momento!, estilo: p.estilo!, canais, uf: p.uf ?? null, nicho: p.nicho ?? null, avatar }); }} data-criar-personagem>
      <fieldset><legend className="font-semibold">{equipe ? "Quem representa o cliente?" : "Quem representa você?"}</legend><p className="mb-3 text-sm text-ink-muted">{equipe ? "Pode deixar em branco: ele escolhe no painel dele." : "Dá para trocar quando quiser, sem perder nada."}</p><EscolherHeroi nome={jogo.nome} valor={avatar} onChange={onAvatar} forma={jogo.forma} /></fieldset>
      <Opcoes pergunta="Onde o seu negócio funciona hoje?" dica="É o cenário da sua evolução." opcoes={J.BASES} valor={p.base ? [p.base] : []} onChange={(base) => por({ base })} />
      <Opcoes pergunta="Em que ponto você está?" opcoes={J.MOMENTOS_JOGO} valor={p.momento ? [p.momento] : []} onChange={(momento) => por({ momento })} />
      <Opcoes pergunta="Onde você vende ou quer vender?" dica="Pode marcar mais de um." opcoes={CANAL} valor={canais} onChange={(c) => por({ canais: canais.includes(c) ? canais.filter((x) => x !== c) : [...canais, c] })} />
      <Opcoes pergunta="Como é o seu negócio?" opcoes={J.MODELOS} valor={p.modelo ? [p.modelo] : []} onChange={(modelo) => por({ modelo })} />
      <Opcoes pergunta="Quem trabalha com você?" opcoes={J.ESTRUTURAS} valor={p.estrutura ? [p.estrutura] : []} onChange={(estrutura) => por({ estrutura })} />
      <Opcoes pergunta="Como você prefere avançar?" opcoes={J.ESTILOS} valor={p.estilo ? [p.estilo] : []} onChange={(estilo) => por({ estilo })} />
      <div className="grid gap-4 sm:max-w-xl sm:grid-cols-2">
        <Field label="De que estado você envia?"><Select value={p.uf ?? ""} onChange={(e) => por({ uf: e.target.value || null })}><option value="">Escolher</option>{UFS.map((u) => <option key={u}>{u}</option>)}</Select></Field>
        <Field label="O que você vende?"><Select value={p.nicho ?? ""} onChange={(e) => por({ nicho: e.target.value || null })}><option value="">Escolher</option>{nichos.map((n) => <option key={n}>{n}</option>)}</Select></Field>
      </div>
      <div className="flex flex-wrap items-center gap-3"><Button type="submit" className="h-12 rounded-full px-7 text-[15px]" disabled={falta} loading={salvando}>{jogo.personagem ? "Salvar respostas" : equipe ? "Montar a trilha" : "Montar minha trilha"}</Button>
        {onDesistir && <Button variant="ghost" onClick={onDesistir}>Cancelar</Button>}{falta && <span className="text-sm text-ink-muted">{semHeroi ? "Escolha quem representa você e responda as seis perguntas." : "Responda as seis perguntas para continuar."}</span>}</div>
    </form>
  );
}
