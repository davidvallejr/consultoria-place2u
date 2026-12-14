/** A equipe muda a entrada do cliente aqui: textos, ícones, ordem, vídeo, pergunta de conferência e passos novos. */
import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { onboarding as O } from "@place2u/domain";
import { api } from "@/lib/api";
import { Button, Dialog, Field, Input, Popover, PopoverClose, PopoverContent, PopoverTrigger, Select, Switch, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";
import { Entrada, Explicacao, PortaoAberto, type DadosEntrada } from "./Entrada";
import { Icone } from "./Icone";

export interface ConfigOnboarding { passos: O.Passo[]; versao: number; pode_editar: boolean; eu: string | null; equipe: O.PessoaBase[] }
export const CONFIG = ["onboarding-config"];
const mover = <T,>(l: T[], i: number, n: number) => { const r = [...l], [x] = r.splice(i, 1); r.splice(i + n, 0, x!); return r; };
const semIndice = <T,>(l: T[], i: number) => l.filter((_, x) => x !== i);
const trocar = <T,>(l: T[], i: number, x: Partial<T>) => l.map((y, n) => (n === i ? { ...y, ...x } : y));

function EscolherIcone({ valor, onChange, disabled }: { valor: O.Icone; onChange: (i: O.Icone) => void; disabled?: boolean }) {
  return (
    <Popover><PopoverTrigger asChild><button type="button" disabled={disabled} aria-label="Trocar o ícone" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-line hover:border-ink-soft disabled:opacity-60"><Icone nome={valor} className="h-5 w-5" /></button></PopoverTrigger>
      <PopoverContent className="w-[min(21rem,90vw)] p-3"><div className="grid max-h-64 grid-cols-7 gap-1 overflow-y-auto">{O.ICONES.map((i) => <PopoverClose asChild key={i}><button type="button" aria-label={i} aria-pressed={i === valor} onClick={() => onChange(i)} className={cn("grid h-10 place-items-center rounded-lg hover:bg-canvas", i === valor && "bg-ink text-canvas hover:bg-ink")}><Icone nome={i} className="h-5 w-5" /></button></PopoverClose>)}</div></PopoverContent></Popover>
  );
}
const Botoes = ({ i, total, nome, onMover, onTirar }: { i: number; total: number; nome: string; onMover: (n: number) => void; onTirar: () => void }) => (
  <span className="flex shrink-0"><Button size="icon" variant="ghost" aria-label={`Subir ${nome}`} disabled={i === 0} onClick={() => onMover(-1)}><ArrowUp className="h-4 w-4" /></Button><Button size="icon" variant="ghost" aria-label={`Descer ${nome}`} disabled={i === total - 1} onClick={() => onMover(1)}><ArrowDown className="h-4 w-4" /></Button><Button size="icon" variant="ghost" aria-label={`Tirar ${nome}`} onClick={onTirar}><Trash2 className="h-4 w-4" /></Button></span>
);

export function EditorPassos({ c: atual }: { c: ConfigOnboarding }) {
  // a lista aberta é a de quando entrou: uma atualização no meio não apaga o que está sendo escrito
  const [c, setC] = useState(atual), qc = useQueryClient(), [passos, setPassos] = useState(c.passos), [id, setId] = useState(c.passos[0]?.id ?? ""), [ver, setVer] = useState(false);
  const mudou = JSON.stringify(passos) !== JSON.stringify(c.passos), i = Math.max(0, passos.findIndex((p) => p.id === id)), p = passos[i]!, trava = !c.pode_editar;
  useEffect(() => { if (!mudou) return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener("beforeunload", f); return () => removeEventListener("beforeunload", f); }, [mudou]);
  const salvar = useMutation({
    mutationFn: () => api.put<{ passos: O.Passo[]; versao: number }>("/api/onboarding", { passos, versao: c.versao }),
    onSuccess: (r) => { qc.setQueryData<ConfigOnboarding>(CONFIG, (a) => a && { ...a, ...r }); setC((a) => ({ ...a, ...r })); setPassos(r.passos); toast.success("Salvo. Já vale para os próximos passos de cada cliente."); }, onError: (e) => toast.error((e as Error).message),
  });
  const por = (x: Partial<O.Passo>) => setPassos((l) => trocar(l, i, x));
  const novo = () => { const n: O.Passo = { id: `info-${Date.now().toString(36)}`, tipo: "informacao", icone: "Lightbulb", titulo: "Novo passo", texto: "", itens: [], video: null, link: null, pessoas: [], conferir: null, para: "todos", onde: "entrada", visual: "lista", ativo: true }; setPassos([...passos.slice(0, i + 1), n, ...passos.slice(i + 1)]); abrir(n.id); };
  // no celular o formulário fica abaixo da lista: leva até ele
  const abrir = (x: string) => { setId(x); if (innerWidth < 1024) setTimeout(() => document.querySelector("[data-editor]")?.scrollIntoView({ block: "start" })); };
  const info = p.tipo === "informacao", perg = O.ehPergunta(p.tipo);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {c.pode_editar ? <><Button disabled={!mudou} loading={salvar.isPending} onClick={() => salvar.mutate()}>Salvar</Button>{mudou && <Button variant="ghost" onClick={() => { if (confirm("Descartar o que você mudou?")) setPassos(c.passos); }}>Descartar</Button>}</> : <p className="text-sm text-ink-muted">Seu perfil só consulta. Quem edita é o Sucesso do cliente e a gestão.</p>}
        {c.pode_editar && <Button variant="ghost" className="ml-auto" onClick={() => { if (confirm("Trocar a lista inteira pelo roteiro padrão? Nada muda para o cliente até você salvar.")) { setPassos(structuredClone(O.PADRAO)); setId(O.PADRAO[0]!.id); } }}>Usar o roteiro padrão</Button>}
        <Button variant="secondary" className={cn(!c.pode_editar && "ml-auto")} onClick={() => setVer(true)}>Ver como o cliente</Button>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start">
        <div className="card min-w-0 p-2">
          <ol>{passos.map((x, n) => (
            <li key={x.id}><button type="button" aria-current={n === i} onClick={() => abrir(x.id)} className={cn("flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm", n === i ? "bg-canvas font-semibold" : "hover:bg-canvas/60", !x.ativo && "opacity-50")}>
              <Icone nome={x.icone} className="h-5 w-5 shrink-0 text-ink-muted" /><span className="min-w-0 flex-1"><span className="block truncate">{x.titulo}</span><span className="block truncate text-xs font-normal text-ink-muted">{!x.ativo ? "Desligado" : x.onde !== "entrada" ? O.ONDE[x.onde] : x.para !== "todos" ? O.PARA[x.para] : O.TIPO_NOME[x.tipo]}</span></span></button></li>))}</ol>
          {c.pode_editar && <Button variant="ghost" className="mt-1 w-full justify-start" onClick={novo}><Plus className="h-4 w-4" />Adicionar passo depois deste</Button>}
        </div>
        <fieldset disabled={trava} className="card min-w-0 scroll-mt-32 space-y-6 p-5 sm:p-6" key={p.id} data-editor={p.id}>
          <div className="flex flex-wrap items-center gap-2"><p className="mr-auto text-sm text-ink-muted">{O.TIPO_NOME[p.tipo]}{perg && ". Monta a trilha, por isso não sai."}</p>
            {c.pode_editar && <><Button size="icon" variant="ghost" aria-label="Subir o passo" disabled={i <= 1} onClick={() => setPassos(mover(passos, i, -1))}><ArrowUp className="h-4 w-4" /></Button><Button size="icon" variant="ghost" aria-label="Descer o passo" disabled={i === 0 || i === passos.length - 1} onClick={() => setPassos(mover(passos, i, 1))}><ArrowDown className="h-4 w-4" /></Button>
              {info && <Button size="icon" variant="ghost" aria-label="Excluir o passo" onClick={() => { if (confirm(`Excluir "${p.titulo}"?`)) { setPassos(semIndice(passos, i)); setId(passos[Math.max(0, i - 1)]!.id); } }}><Trash2 className="h-4 w-4" /></Button>}</>}</div>
          <div className="flex items-end gap-3"><EscolherIcone valor={p.icone} onChange={(icone) => por({ icone })} disabled={trava} /><Field label="Título" className="flex-1"><Input maxLength={120} value={p.titulo} onChange={(e) => por({ titulo: e.target.value })} /></Field></div>
          <Field label="Texto"><Textarea rows={3} maxLength={1500} value={p.texto} onChange={(e) => por({ texto: e.target.value })} /></Field>
          {!perg && <Switch checked={p.ativo} onChange={(ativo) => por({ ativo })} disabled={trava} label="Mostrar este passo" />}
          {info && <div className="grid gap-4 sm:grid-cols-2"><Field label="Onde aparece"><Select value={p.onde} onChange={(e) => por({ onde: e.target.value as O.Onde })}>{Object.entries(O.ONDE).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></Field><Field label="Para quem"><Select value={p.para} onChange={(e) => por({ para: e.target.value as O.Para })}>{Object.entries(O.PARA).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></Field></div>}
          {p.tipo === "equipe" ? <Contatos p={p} equipe={c.equipe} por={por} trava={trava} /> : (info || p.tipo === "consultor") && <Itens p={p} por={por} trava={trava} />}
          <div className="grid gap-4 sm:grid-cols-2"><Field label="Vídeo (YouTube ou Vimeo)"><Input inputMode="url" placeholder="https://" value={p.video ?? ""} onChange={(e) => por({ video: e.target.value || null })} /></Field>
            <Field label="Botão: endereço"><Input inputMode="url" placeholder="https://" value={p.link?.url ?? ""} onChange={(e) => por({ link: e.target.value ? { rotulo: p.link?.rotulo ?? "Abrir", url: e.target.value } : null })} /></Field>
            {p.link && <Field label="Botão: texto"><Input maxLength={60} value={p.link.rotulo} onChange={(e) => por({ link: { ...p.link!, rotulo: e.target.value } })} /></Field>}</div>
          {info && p.onde === "entrada" && <Pergunta p={p} por={por} trava={trava} />}
        </fieldset>
      </div>
      {ver && <Previa passos={passos} equipe={c.equipe} inicio={p.onde === "entrada" ? p.id : null} solto={p.onde === "entrada" ? null : p} onClose={() => setVer(false)} />}
    </div>
  );
}

type Parte = { p: O.Passo; por: (x: Partial<O.Passo>) => void; trava: boolean };
const Itens = ({ p, por, trava }: Parte) => (
  <section><h3 className="font-semibold">Pontos da explicação</h3>{p.tipo === "informacao" && <Field label="Como aparecem" className="mt-3"><Select value={p.visual} onChange={(e) => por({ visual: e.target.value as O.Visual })}>{Object.entries(O.VISUAL).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></Field>}<ul className="mt-3 space-y-3">{p.itens.map((x, n) => (
    <li key={n} className="flex flex-wrap items-start gap-2 sm:flex-nowrap"><EscolherIcone valor={x.icone} disabled={trava} onChange={(icone) => por({ itens: trocar(p.itens, n, { icone }) })} /><div className="min-w-0 flex-1 space-y-2"><Input aria-label={`Título do ponto ${n + 1}`} placeholder="Título" maxLength={100} value={x.titulo} onChange={(e) => por({ itens: trocar(p.itens, n, { titulo: e.target.value }) })} /><Textarea aria-label={`Texto do ponto ${n + 1}`} placeholder="Texto" rows={2} maxLength={400} value={x.texto} onChange={(e) => por({ itens: trocar(p.itens, n, { texto: e.target.value }) })} /></div>
      {!trava && <Botoes i={n} total={p.itens.length} nome={`o ponto ${n + 1}`} onMover={(d) => por({ itens: mover(p.itens, n, d) })} onTirar={() => por({ itens: semIndice(p.itens, n) })} />}</li>))}</ul>
    {!trava && p.itens.length < 12 && <Button variant="ghost" className="mt-2" onClick={() => por({ itens: [...p.itens, { icone: "Star", titulo: "", texto: "" }] })}><Plus className="h-4 w-4" />Adicionar ponto</Button>}</section>
);
function Pergunta({ p, por, trava }: Parte) {
  const c = p.conferir, mudar = (x: Partial<O.Conferir>) => por({ conferir: { ...c!, ...x } });
  if (!c) return trava ? null : <Button variant="ghost" onClick={() => por({ conferir: { pergunta: "", opcoes: ["", ""], certa: 0, porque: "" } })}><Plus className="h-4 w-4" />Adicionar pergunta para conferir se ele entendeu</Button>;
  return (
    <section className="space-y-3"><div className="flex items-center"><h3 className="mr-auto font-semibold">Pergunta para conferir</h3>{!trava && <Button size="sm" variant="ghost" onClick={() => por({ conferir: null })}>Tirar a pergunta</Button>}</div>
      <p className="text-sm text-ink-muted">O cliente só continua quando acerta. Pode tentar quantas vezes quiser.</p>
      <Field label="Pergunta"><Input maxLength={200} value={c.pergunta} onChange={(e) => mudar({ pergunta: e.target.value })} /></Field>
      <ul className="space-y-2">{c.opcoes.map((o, n) => <li key={n} className="flex items-center gap-2"><label className="flex min-h-11 items-center gap-2 text-sm"><input type="radio" name={`certa-${p.id}`} checked={c.certa === n} onChange={() => mudar({ certa: n })} />certa</label><Input aria-label={`Opção ${n + 1}`} maxLength={160} value={o} onChange={(e) => mudar({ opcoes: c.opcoes.map((y, m) => (m === n ? e.target.value : y)) })} />{!trava && c.opcoes.length > 2 && <Button size="icon" variant="ghost" aria-label={`Tirar a opção ${n + 1}`} onClick={() => mudar({ opcoes: semIndice(c.opcoes, n), certa: c.certa > n ? c.certa - 1 : c.certa === n ? 0 : c.certa })}><Trash2 className="h-4 w-4" /></Button>}</li>)}</ul>
      {!trava && c.opcoes.length < 5 && <Button size="sm" variant="ghost" onClick={() => mudar({ opcoes: [...c.opcoes, ""] })}><Plus className="h-4 w-4" />Opção</Button>}
      <Field label="O que dizer quando ele acerta"><Textarea rows={2} maxLength={400} value={c.porque} onChange={(e) => mudar({ porque: e.target.value })} /></Field></section>
  );
}
function Contatos({ p, equipe, por, trava }: Parte & { equipe: O.PessoaBase[] }) {
  const cargos = [...new Set(equipe.map((e) => e.cargo).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, "pt-BR")), valor = (x: O.Contato) => (x.quem === "consultor" ? "consultor" : `${x.quem}:${x.quem === "cargo" ? x.cargo : x.pessoa_id}`);
  const ler = (v: string): Partial<O.Contato> => { const k = v.indexOf(":"), q = k < 0 ? v : v.slice(0, k), r = v.slice(k + 1); return { quem: q as O.Contato["quem"], cargo: q === "cargo" ? r : null, pessoa_id: q === "pessoa" ? r : null }; };
  return (
    <section><h3 className="font-semibold">Quem aparece</h3><p className="text-sm text-ink-muted">Cargo mostra quem ocupa o cargo hoje. Se a equipe mudar, a tela do cliente muda junto.</p>
      <ul className="mt-3 space-y-5">{p.pessoas.map((x, n) => (
        <li key={n} className="flex flex-wrap items-start gap-2 sm:flex-nowrap"><div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
          <Select aria-label={`Quem, contato ${n + 1}`} value={valor(x)} onChange={(e) => por({ pessoas: trocar(p.pessoas, n, ler(e.target.value)) })}><option value="consultor">O consultor do cliente</option><optgroup label="Cargo">{[...new Set([...cargos, ...(x.cargo ? [x.cargo] : [])])].map((k) => <option key={k} value={`cargo:${k}`}>{k}</option>)}</optgroup><optgroup label="Pessoa">{equipe.map((e) => <option key={e.id} value={`pessoa:${e.id}`}>{e.nome}</option>)}</optgroup></Select>
          <Input aria-label={`Função, contato ${n + 1}`} placeholder="Como o cliente chama" maxLength={80} value={x.papel} onChange={(e) => por({ pessoas: trocar(p.pessoas, n, { papel: e.target.value }) })} />
          <Textarea aria-label={`Ajuda em quê, contato ${n + 1}`} className="sm:col-span-2" placeholder="Ajuda em quê" rows={2} maxLength={300} value={x.ajuda} onChange={(e) => por({ pessoas: trocar(p.pessoas, n, { ajuda: e.target.value }) })} />
          <Input aria-label={`Link de contato ${n + 1}`} className="sm:col-span-2" inputMode="url" placeholder="Link do contato (opcional): https://wa.me/55…" value={x.link ?? ""} onChange={(e) => por({ pessoas: trocar(p.pessoas, n, { link: e.target.value || null }) })} /></div>
          {!trava && <Botoes i={n} total={p.pessoas.length} nome={`o contato ${n + 1}`} onMover={(d) => por({ pessoas: mover(p.pessoas, n, d) })} onTirar={() => por({ pessoas: semIndice(p.pessoas, n) })} />}</li>))}</ul>
      {!trava && p.pessoas.length < 12 && <Button variant="ghost" className="mt-2" onClick={() => por({ pessoas: [...p.pessoas, { quem: "consultor", cargo: null, pessoa_id: null, papel: "", ajuda: "", link: null }] })}><Plus className="h-4 w-4" />Adicionar contato</Button>}</section>
  );
}

/** a entrada de verdade, com respostas de mentira: nada é gravado */
function Previa({ passos, equipe, inicio, solto, onClose }: { passos: O.Passo[]; equipe: O.PessoaBase[]; inicio: string | null; solto: O.Passo | null; onClose: () => void }) {
  const exemplo = equipe.find((e) => /consultor/i.test(e.cargo ?? "")) ?? equipe[0] ?? null;
  const [tipo, setTipo] = useState<"consultoria" | "assessoria">(() => { const x = passos.find((p) => p.id === inicio); return x?.para === "assessoria" ? "assessoria" : "consultoria"; });
  const lista = O.passosDaEntrada(passos, false, tipo), de = Math.max(0, lista.findIndex((x) => x.id === inicio));
  const [feitos, setFeitos] = useState<string[]>(() => lista.slice(0, de).map((x) => x.id));
  const tudo: O.Respostas = { avatar: "aurora", base: "loja", momento: "comecando", canais: ["ML"], modelo: "revenda", estrutura: "sozinho", estilo: "passo", uf: "SP", nicho: null, numeros: { faturamento: 20000, margem: 18, preco: "custo", estoque: "proprio", ads: 500, erp: "Bling", meta: 60000, indicador: "faturamento" }, fiscal: { cnpj: "11222333000181", inscricao_estadual: "", certificado_a1: "tem", regime: "simples", decisor: "Cliente", quem_paga: "Cliente" } };
  const d: DadosEntrada = { etapa: "perfil", nome: "Cliente", contrato_id: "exemplo", respostas: de ? tudo : {}, sugestao: {}, dicas: [], consultor: exemplo ? { ...O.apresentar(exemplo), canais: ["ML"] } : null,
    passos: lista.map((x) => ({ ...x, feito: feitos.includes(x.id), apresentados: O.resolverPessoas(x.pessoas, equipe, exemplo) })) };
  const fim = lista.every((x) => feitos.includes(x.id));
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} size="xl" title="Como o cliente vê" description="Prévia com um cliente de exemplo. Nada é gravado."
      footer={!solto && <div className="mr-auto"><Select aria-label="Tipo de contrato do exemplo" value={tipo} onChange={(e) => { setTipo(e.target.value as typeof tipo); setFeitos([]); }}><option value="consultoria">Cliente de consultoria</option><option value="assessoria">Cliente de assessoria</option></Select></div>}>
      {solto ? <div className="space-y-4"><h2 className="text-xl font-semibold">{solto.titulo}</h2><p className="text-ink-muted">{solto.texto}</p><Explicacao p={solto} /></div>
        : fim ? <PortaoAberto d={{ ...d, etapa: "encontro", respostas: tudo }} onIr={onClose} /> : <Entrada key={tipo} d={d} salvando={false} onSalvar={(p) => { setFeitos((f) => [...new Set([...f, p.id])]); return Promise.resolve(); }} />}
    </Dialog>
  );
}
