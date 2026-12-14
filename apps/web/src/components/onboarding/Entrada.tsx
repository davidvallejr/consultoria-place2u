/**
 * A entrada do cliente: a primeira fase do jogo. Um passo por tela; cada um acende um lampião do caminho e abre o próximo.
 * Não sabe de onde vêm os dados: o painel salva de verdade, o editor da equipe só mostra como fica.
 */
import "../jogo/jogo.css";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { jogo as J, NICHOS, onboarding as O, UFS } from "@place2u/domain";
import { Avatar, Button, Field, Select, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";
import { CANAIS } from "@/lib/agenda";
import { embedDe } from "@/components/PlanoAcao";
import { EscolherHeroi, PECAS_NO_MAXIMO } from "@/components/jogo/EscolherHeroi";
import { Heroi } from "@/components/jogo/Heroi";
import { Icone } from "./Icone";

export interface PassoDaEntrada extends O.Passo { feito: boolean; apresentados: O.Apresentado[] }
export interface DadosEntrada {
  etapa: O.Etapa; nome: string; contrato_id: string | null; passos: PassoDaEntrada[]; respostas: O.Respostas; sugestao: O.Respostas;
  consultor: (ReturnType<typeof O.apresentar> & { canais: string[] }) | null; dicas: O.Passo[];
}

const MARCADO = "border-[var(--escola,#ff6f21)] bg-[var(--escola,#ff6f21)]/10 ring-1 ring-[var(--escola,#ff6f21)]";
export const BOTAO = "h-12 rounded-full px-7 text-[15px]";

function Caminho({ total, feitos, onde, avatar }: { total: number; feitos: number; onde: number; avatar: string | null }) {
  const x = (i: number) => `${total > 1 ? 9 + (i * 82) / (total - 1) : 50}%`;
  const [anda, setAnda] = useState(false), antes = useRef(onde);
  useEffect(() => { if (antes.current === onde) return; antes.current = onde; setAnda(true); const t = setTimeout(() => setAnda(false), 1100); return () => clearTimeout(t); }, [onde]);
  return (
    <div className="caminho" role="progressbar" aria-label="O seu caminho na entrada" aria-valuemin={0} aria-valuemax={total} aria-valuenow={feitos} aria-valuetext={`${feitos} de ${total} passos concluídos`}>
      <div className="caminho-dia" style={{ opacity: total ? feitos / total : 0 }} />
      <svg viewBox="0 0 1000 120" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-[62%] w-full" aria-hidden><path d="M0 62Q120 10 240 48T480 40T720 52T1000 22V120H0Z" fill="#12213c" opacity=".55" /><path d="M0 92Q260 78 520 90T1000 84V120H0Z" fill="#0a121d" /></svg>
      {Array.from({ length: total }, (_, i) => { const acesa = i < feitos; return (
        <svg key={i} viewBox="-12 -90 24 94" className="caminho-lampiao" style={{ left: x(i) }} aria-hidden>
          <path d="M0 2V-44M-7 2H7" stroke="#0a121d" strokeWidth="5" strokeLinecap="round" /><path d="M-11 -46H11L8 -76H-8Z" fill={acesa ? "#ffc857" : "#1b2838"} stroke="#0a121d" strokeWidth="3.500" strokeLinejoin="round" /><path d="M-11 -77H11L0 -87Z" fill="#0a121d" />
        </svg>); })}
      {avatar && <div className="caminho-heroi" style={{ left: x(onde) }}><Heroi avatar={avatar} forma={1} pecas={[]} andando={anda} className="h-full w-full" /></div>}
    </div>
  );
}

const Opcoes = ({ opcoes, valor, onChange, nome }: { opcoes: [string, string][]; valor: string[]; onChange: (v: string) => void; nome: string }) => (
  <div className="grid gap-2.5 sm:grid-cols-2" role="group" aria-label={nome}>{opcoes.map(([id, t]) => (
    <button key={id} type="button" aria-pressed={valor.includes(id)} onClick={() => onChange(id)} className={cn("flex min-h-14 items-center gap-3 rounded-2xl border px-4 py-3 text-left font-medium transition", valor.includes(id) ? MARCADO : "border-line hover:border-ink-soft")}>
      <span className="min-w-0 flex-1">{t}</span>{valor.includes(id) && <Check className="h-5 w-5 shrink-0 text-[var(--escola,#ff6f21)]" aria-hidden />}
    </button>))}</div>
);

function Pergunta({ p, v, por }: { p: O.Passo; v: O.Respostas; por: (x: O.Respostas) => void }) {
  const unica = (campo: "momento" | "modelo" | "estrutura" | "estilo", o: Record<string, string>) => <Opcoes nome={p.titulo} opcoes={Object.entries(o)} valor={v[campo] ? [v[campo]!] : []} onChange={(x) => por({ [campo]: x })} />;
  switch (p.tipo) {
    case "avatar": return <EscolherHeroi valor={v.avatar ?? null} onChange={(avatar) => por({ avatar })} forma={5} pecas={PECAS_NO_MAXIMO} />;
    case "momento": return unica("momento", J.MOMENTOS_JOGO);
    case "modelo": return unica("modelo", J.MODELOS);
    case "estrutura": return unica("estrutura", J.ESTRUTURAS);
    case "estilo": return unica("estilo", J.ESTILOS);
    case "canais": { const c = v.canais ?? []; return <Opcoes nome={p.titulo} opcoes={CANAIS.filter((x) => (J.CANAIS_JOGO as readonly string[]).includes(x.value)).map((x) => [x.value, x.label])} valor={c} onChange={(x) => por({ canais: c.includes(x) ? c.filter((y) => y !== x) : [...c, x] })} />; }
    case "negocio": { const nichos = v.nicho && !NICHOS.includes(v.nicho) ? [v.nicho, ...NICHOS] : NICHOS; return (
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="De que estado você envia?"><Select className="h-12" value={v.uf ?? ""} onChange={(e) => por({ uf: e.target.value || null })}><option value="">Escolher</option>{UFS.map((u) => <option key={u}>{u}</option>)}</Select></Field>
        <Field label="O que você vende?"><Select className="h-12" value={v.nicho ?? ""} onChange={(e) => por({ nicho: e.target.value || null })}><option value="">Escolher</option>{nichos.map((n) => <option key={n}>{n}</option>)}</Select></Field>
      </div>); }
    case "objetivo": { const falta = O.OBJETIVO_MIN - (v.objetivo ?? "").trim().length; return <Field label="Sua resposta" hint={falta > 0 ? "Uma frase já ajuda. Exemplo: vender todo dia e saber quanto sobra." : undefined}><Textarea rows={4} maxLength={600} value={v.objetivo ?? ""} onChange={(e) => por({ objetivo: e.target.value })} /></Field>; }
    default: return null;
  }
}

/** o conteúdo de uma explicação: na entrada e nos cartões do painel */
export function Explicacao({ p }: { p: O.Passo }) {
  const video = p.video ? embedDe(p.video) : null;
  return (
    <div className="space-y-6">
      {video ? <div className="aspect-video overflow-hidden rounded-2xl bg-black"><iframe src={video} title={p.titulo} className="h-full w-full" allow="accelerometer; encrypted-media; picture-in-picture" allowFullScreen /></div>
        : p.video ? <a href={p.video} target="_blank" rel="noreferrer" className="font-semibold text-[var(--escola,#ff6f21)] underline underline-offset-4">Assistir ao vídeo</a> : null}
      {p.itens.length > 0 && <ul className="grid gap-x-8 gap-y-5 sm:grid-cols-2">{p.itens.map((i, n) => (
        <li key={n} className="flex gap-4"><Icone nome={i.icone} className="mt-0.5 h-6 w-6 shrink-0 text-[var(--escola,#ff6f21)]" /><span className="min-w-0">{i.titulo && <span className="block font-semibold">{i.titulo}</span>}<span className="block leading-relaxed text-ink-muted">{i.texto}</span></span></li>))}</ul>}
      {p.link && <a href={p.link.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center rounded-full px-5 font-semibold ring-1 ring-line hover:ring-ink-soft">{p.link.rotulo}</a>}
    </div>
  );
}

function Consultor({ c }: { c: DadosEntrada["consultor"] }) {
  if (!c) return <p className="rounded-2xl bg-canvas p-5 text-ink-muted">Estamos escolhendo a pessoa certa para o seu negócio. Assim que estiver definido, ela aparece no seu painel.</p>;
  const canais = CANAIS.filter((x) => c.canais.includes(x.value)).map((x) => x.label);
  return (
    <div className="flex flex-col gap-5 sm:flex-row sm:items-center" data-consultor>
      <Avatar name={c.nome} src={c.foto_url} className="h-32 w-32 text-4xl" />
      <div className="min-w-0"><p className="text-2xl font-semibold">{c.nome}</p>{c.cargo && <p className="text-ink-muted">{c.cargo}{canais.length > 0 && `, ${canais.join(" e ")}`}</p>}
        {c.apresentacao && <p className="mt-3 max-w-lg whitespace-pre-line leading-relaxed">{c.apresentacao}</p>}</div>
    </div>
  );
}
export const Equipe = ({ itens }: { itens: O.Apresentado[] }) => (
  <ul className="divide-y divide-line">{itens.map((a, i) => (
    <li key={i} className="flex gap-4 py-4 first:pt-0">
      <span className="flex shrink-0 -space-x-3">{a.pessoas.length ? a.pessoas.slice(0, 2).map((x) => <Avatar key={x.nome} name={x.nome} src={x.foto_url} className="h-12 w-12 ring-2 ring-surface" />) : <Icone nome="UserRound" className="h-12 w-12 rounded-full bg-canvas p-3 text-ink-muted" />}</span>
      <span className="min-w-0 flex-1"><span className="block font-semibold">{a.papel}</span><span className="block leading-relaxed">{a.ajuda}</span>
        <span className="mt-0.5 block text-sm text-ink-muted">{a.pessoas.length ? a.pessoas.map((x) => x.nome).join(", ") : "Em breve você conhece quem vai ser."}</span>
        {a.link && <a href={a.link} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-semibold text-[var(--escola,#ff6f21)] underline-offset-4 hover:underline">Falar com {a.pessoas.length === 1 ? a.pessoas[0]!.nome.split(" ")[0] : "a equipe"}</a>}</span>
    </li>))}</ul>
);

function Conferir({ c, valor, onChange }: { c: O.Conferir; valor: number | null; onChange: (n: number) => void }) {
  const certo = valor === c.certa;
  return (
    <fieldset className="rounded-2xl bg-canvas p-5" data-conferir><legend className="sr-only">{c.pergunta}</legend><p className="font-semibold" aria-hidden>{c.pergunta}</p>
      <div className="mt-3 grid gap-2.5">{c.opcoes.map((o, i) => (
        <button key={i} type="button" aria-pressed={valor === i} onClick={() => onChange(i)} className={cn("min-h-12 rounded-2xl border bg-surface px-4 py-2.5 text-left font-medium transition", valor !== i ? "border-line hover:border-ink-soft" : certo ? "border-emerald-600 ring-1 ring-emerald-600" : "border-amber-500 ring-1 ring-amber-500")}>{o}</button>))}</div>
      <p role="status" className="mt-3 leading-relaxed empty:hidden">{valor == null ? "" : certo ? <><b>Isso mesmo.</b> {c.porque}</> : "Ainda não. Leia de novo aqui em cima e tente a outra."}</p>
    </fieldset>
  );
}

/** o que falta para poder continuar; null = pode */
function pronto(p: O.Passo, v: O.Respostas, resposta: number | null): string | null {
  if (O.ehPergunta(p.tipo)) return O.respondida(p.tipo, v) ? null : p.tipo === "avatar" ? "Escolha quem vai representar você." : p.tipo === "negocio" ? "Preencha os dois campos." : "Escolha uma resposta.";
  if (p.tipo === "objetivo") return O.lerObjetivo(v) ? null : "Escreva pelo menos uma frase.";
  return p.conferir && resposta !== p.conferir.certa ? "Responda a pergunta para continuar." : null;
}

export function Entrada({ d, salvando, onSalvar, ajuda, rodape }: { d: DadosEntrada; salvando: boolean; /** resolve quando gravou */ onSalvar: (p: PassoDaEntrada, valor: unknown) => Promise<unknown>; ajuda?: (texto: string) => Promise<unknown>; rodape?: React.ReactNode }) {
  const feitos = d.passos.filter((p) => p.feito).length, vez = d.passos.findIndex((p) => !p.feito), daVez = vez < 0 ? d.passos.length - 1 : vez;
  const [vendo, setVendo] = useState<number | null>(null); // voltou para rever um passo já feito
  const i = Math.min(vendo ?? daVez, daVez), p = d.passos[i];
  const topo = useRef<HTMLHeadingElement>(null), primeira = useRef(true);
  const [v, setV] = useState<O.Respostas>({ ...d.sugestao, ...d.respostas }), [resposta, setResposta] = useState<number | null>(null);
  useEffect(() => { setResposta(p?.feito && p.conferir ? p.conferir.certa : null); if (primeira.current) { primeira.current = false; return; } topo.current?.focus({ preventScroll: true }); scrollTo({ top: 0 }); }, [p?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p) return null;
  const falta = pronto(p, v, resposta);
  const continuar = async () => {
    const valor = p.tipo === "negocio" ? { uf: v.uf, nicho: v.nicho } : O.ehPergunta(p.tipo) || p.tipo === "objetivo" ? { [p.tipo]: v[p.tipo as "avatar"] } : { resposta };
    if (await onSalvar(p, valor).then(() => true, () => false)) setVendo(i < daVez ? i + 1 : null);
  };
  return (
    <section className="folha overflow-hidden" data-entrada={p.id}>
      <Caminho total={d.passos.length} feitos={feitos} onde={i} avatar={v.avatar ?? null} />
      <form className="passo-entra p-5 sm:p-10" key={p.id} onSubmit={(e) => { e.preventDefault(); if (!falta && !salvando) void continuar(); }}>
        <p className="text-sm text-ink-muted">{i === 0 && !feitos ? `Olá, ${d.nome}. São ${d.passos.length} passos rápidos e cada um fica salvo.` : `Passo ${i + 1} de ${d.passos.length}`}</p>
        <div className="mt-2 flex items-start gap-3"><Icone nome={p.icone} className="mt-1 h-7 w-7 shrink-0 text-[var(--escola,#ff6f21)] sm:mt-1.5 sm:h-8 sm:w-8" />
          <h1 ref={topo} tabIndex={-1} className="max-w-2xl text-[26px] font-semibold leading-tight outline-none sm:text-[36px]">{p.titulo}</h1></div>
        {p.texto && <p className="mt-3 max-w-2xl whitespace-pre-line text-base leading-relaxed text-ink-muted sm:text-lg">{p.texto}</p>}
        <div className="mt-7 max-w-3xl space-y-7">
          <Pergunta p={p} v={v} por={(x) => setV((a) => ({ ...a, ...x }))} />
          {p.tipo === "consultor" && <Consultor c={d.consultor} />}
          {p.tipo === "equipe" && <Equipe itens={p.apresentados} />}
          {(p.itens.length > 0 || p.video || p.link) && <Explicacao p={p} />}
          {p.conferir && <Conferir c={p.conferir} valor={resposta} onChange={setResposta} />}
        </div>
        <div className="sticky bottom-0 z-10 -mx-5 mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line bg-surface px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:static sm:mx-0 sm:border-0 sm:p-0">
          {i > 0 && <Button variant="ghost" className="h-12 rounded-full px-3" aria-label="Voltar um passo" disabled={salvando} onClick={() => setVendo(i - 1)}><ArrowLeft className="h-5 w-5" /></Button>}
          <Button type="submit" className={cn(BOTAO, "max-sm:flex-1")} disabled={!!falta} loading={salvando}>{feitos >= d.passos.length - 1 && i === daVez ? "Concluir" : O.ehPergunta(p.tipo) || p.tipo === "objetivo" ? "Salvar e continuar" : "Continuar"}</Button>
          {falta && <span className="text-sm text-ink-muted max-sm:w-full">{falta}</span>}
        </div>
      </form>
      {(ajuda || rodape) && <div className="space-y-3 border-t border-line px-5 py-5 text-sm text-ink-muted sm:px-10">{rodape}{ajuda && <Ajuda key={p.id} pedir={ajuda} />}</div>}
    </section>
  );
}

function Ajuda({ pedir }: { pedir: (texto: string) => Promise<unknown> }) {
  const [tela, setTela] = useState<"" | "abrir" | "enviado">(""), [texto, setTexto] = useState(""), [indo, setIndo] = useState(false);
  if (tela === "enviado") return <p role="status">Recebemos. Alguém do Sucesso do cliente vai chamar você.</p>;
  if (!tela) return <button type="button" className="min-h-11 underline underline-offset-4 hover:text-ink" onClick={() => setTela("abrir")}>Ficou com dúvida neste passo? Peça ajuda</button>;
  return (
    <form className="max-w-xl space-y-3" onSubmit={async (e) => { e.preventDefault(); setIndo(true); const ok = await pedir(texto).then(() => true, () => false); setIndo(false); if (ok) setTela("enviado"); }}>
      <Field label="O que não ficou claro? (opcional)"><Textarea rows={2} maxLength={500} value={texto} onChange={(e) => setTexto(e.target.value)} /></Field>
      <div className="flex gap-2"><Button type="submit" loading={indo}>Pedir ajuda</Button><Button variant="ghost" onClick={() => setTela("")}>Cancelar</Button></div>
    </form>
  );
}

/** o portão abriu: o que ele conquistou e o próximo passo, que é marcar com o consultor */
export function PortaoAberto({ d, onIr }: { d: DadosEntrada; onIr: (para: "marcar" | "inicio") => void }) {
  const livre = d.etapa === "livre", nome = d.consultor?.nome.split(" ")[0];
  return (
    <section className="folha overflow-hidden" data-portao-aberto>
      <Caminho total={d.passos.length || 12} feitos={d.passos.length || 12} onde={(d.passos.length || 12) - 1} avatar={d.respostas.avatar ?? null} />
      <div className="passo-entra p-5 sm:p-10">
        <h1 className="max-w-2xl text-[30px] font-semibold leading-tight sm:text-[44px]" tabIndex={-1}>O portão abriu, {d.nome}.</h1>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-ink-muted">{!d.contrato_id ? "A sua entrada está completa. Estamos definindo o seu consultor e, assim que ele estiver pronto, a agenda aparece aqui no painel." : livre ? "A sua trilha está montada com o que você respondeu. Tudo no painel está liberado." : <>A sua trilha está montada e você ganhou a primeira medalha. Agora marque o primeiro encontro{nome ? ` com ${nome}` : ""}: é nele que abrem o plano, as aulas e a biblioteca.</>}</p>
        <div className="mt-8 flex flex-wrap gap-3">{d.contrato_id && !livre && <Button className={BOTAO} onClick={() => onIr("marcar")}>Escolher o horário</Button>}
          <Button variant={d.contrato_id && !livre ? "secondary" : "primary"} className={BOTAO} onClick={() => onIr("inicio")}>Abrir meu painel</Button></div>
      </div>
    </section>
  );
}
