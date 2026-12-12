/** /cadastro/:codigo — o link único da equipe: achar o próprio nome, informar e-mail e WhatsApp e criar a senha. Vale depois da aprovação da diretoria. */
import { useId, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, Clock } from "lucide-react";
import { api } from "@/lib/api";
import { Button, Field, Input, Spinner } from "@/components/ui";
import { Logo } from "@/components/Logo";
import { cn } from "@/lib/cn";

interface Pessoa { id: string; nome: string; cargo: string | null }
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const CHAVE = "p2u_pedido_acesso";
const ler = () => { try { return localStorage.getItem(CHAVE); } catch { return null; } };
const guardar = (t: string | null) => { try { if (t) localStorage.setItem(CHAVE, t); else localStorage.removeItem(CHAVE); } catch { /* sem armazenamento: só não lembra */ } };

export default function CadastroEquipePage() {
  const { codigo = "" } = useParams();
  const [pedido, setPedido] = useState<string | null>(ler);
  const trocar = (t: string | null) => { guardar(t); setPedido(t); };
  // quem já está dentro não precisa pedir de novo
  const eu = useQuery({ queryKey: ["cadastro-eu"], retry: false, queryFn: async () => { const r = await fetch("/api/me"); return r.ok ? ((await r.json()) as { nome: string }) : null; } }); // fetch direto: o api.get mandaria quem não entrou para /entrar
  return (
    <div className="area-cliente min-h-dvh px-6 py-8">
      <Logo />
      <main className="mx-auto w-full max-w-md py-10">{eu.data ? <JaDentro nome={eu.data.nome} /> : pedido ? <Acompanhar token={pedido} refazer={() => trocar(null)} /> : <Formulario codigo={codigo} onEnviado={trocar} />}</main>
    </div>
  );
}

function JaDentro({ nome }: { nome: string }) {
  return <><h1 className="text-[34px] font-semibold leading-tight">Você já está dentro, {nome.split(" ")[0]}</h1><p className="mt-2 text-ink-muted">Seu acesso está liberado neste aparelho. Não precisa se cadastrar de novo.</p><a href="/hoje" className="mt-6 inline-flex h-12 items-center rounded-full bg-brand-600 px-6 font-semibold text-white">Abrir o painel</a></>;
}

function Formulario({ codigo, onEnviado }: { codigo: string; onEnviado: (t: string) => void }) {
  const q = useQuery({ queryKey: ["cadastro-equipe", codigo], retry: false, queryFn: () => api.get<{ pessoas: Pessoa[] }>(`/api/public/cadastro-equipe/${encodeURIComponent(codigo)}`) });
  const [pessoa, setPessoa] = useState<Pessoa | null>(null);
  const [novo, setNovo] = useState(false);
  const [f, setF] = useState({ nome: "", email: "", telefone: "", senha: "", repete: "" });
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) });
  const difere = !!f.repete && f.repete !== f.senha;
  const enviar = useMutation({
    mutationFn: () => api.post<{ acompanhar?: string; entrou?: boolean }>(`/api/public/cadastro-equipe/${encodeURIComponent(codigo)}`, { usuario_id: novo ? null : pessoa?.id ?? null, nome: novo ? f.nome : undefined, email: f.email.trim(), telefone: f.telefone, senha: f.senha }),
    onSuccess: (r) => { if (r.entrou) { guardar(null); location.href = "/primeiros-passos"; } else if (r.acompanhar) onEnviado(r.acompanhar); },
  });
  if (q.error) return <><h1 className="text-3xl font-semibold">Link indisponível</h1><p className="mt-2 text-ink-muted">{(q.error as Error).message}</p></>;
  if (!q.data) return <div className="flex h-40 items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  return (
    <>
      <h1 className="text-[34px] font-semibold leading-tight">Crie o seu acesso</h1>
      <p className="mt-2 text-ink-muted">Já tinha login? Use esta página também: a senha nova substitui a antiga.</p>
      <p className="mt-4 rounded-2xl border border-line bg-surface px-4 py-3 text-sm">Já pediu e foi liberado? <Link to="/entrar?volta=/primeiros-passos" className="font-semibold underline">Entre aqui</Link>, sem pedir de novo.</p>
      <form className="mt-7 space-y-4" onSubmit={(e) => { e.preventDefault(); if (!difere && (novo || pessoa)) enviar.mutate(); }}>
        {novo ? <Field label="Nome completo"><Input required minLength={3} autoComplete="name" autoFocus {...campo("nome")} /></Field> : <EscolherNome pessoas={q.data.pessoas} valor={pessoa} onEscolher={setPessoa} />}
        <button type="button" className="text-sm font-semibold underline" onClick={() => { setNovo(!novo); setPessoa(null); }}>{novo ? "Voltar para a lista de nomes" : "Meu nome não está na lista"}</button>
        <Field label="E-mail" hint="É com ele que você vai entrar."><Input type="email" required autoComplete="username" {...campo("email")} /></Field>
        <Field label="WhatsApp com DDD" hint="Use o número que a empresa já tem, para a aprovação sair mais rápido."><Input type="tel" required autoComplete="tel" placeholder="(11) 99999-9999" {...campo("telefone")} /></Field>
        <Field label="Crie uma senha" hint="Pelo menos 8 caracteres."><Input type="password" required minLength={8} autoComplete="new-password" {...campo("senha")} /></Field>
        <Field label="Repita a senha" error={difere ? "As senhas estão diferentes." : null}><Input type="password" required autoComplete="new-password" {...campo("repete")} /></Field>
        {enviar.error && <p role="alert" className="rounded-xl bg-coral-950 px-3 py-2 text-sm font-medium text-coral-700">{(enviar.error as Error).message}</p>}
        <Button type="submit" size="lg" className="w-full" loading={enviar.isPending} disabled={difere || (!novo && !pessoa)}>Pedir acesso</Button>
      </form>
    </>
  );
}

/** lista suspensa com busca por qualquer parte do nome (ou cargo), com ou sem acento */
function EscolherNome({ pessoas, valor, onEscolher }: { pessoas: Pessoa[]; valor: Pessoa | null; onEscolher: (p: Pessoa | null) => void }) {
  const id = useId();
  const [texto, setTexto] = useState("");
  const [aberta, setAberta] = useState(false);
  const [foco, setFoco] = useState(0);
  const lista = useRef<HTMLUListElement>(null);
  const achadas = useMemo(() => { const ps = semAcento(texto).split(/\s+/).filter(Boolean); return pessoas.filter((p) => { const alvo = semAcento(`${p.nome} ${p.cargo ?? ""}`); return ps.every((x) => alvo.includes(x)); }); }, [pessoas, texto]);
  const escolher = (p: Pessoa) => { onEscolher(p); setTexto(""); setAberta(false); };
  const ir = (n: number) => { const i = Math.max(0, Math.min(achadas.length - 1, n)); setFoco(i); setAberta(true); lista.current?.children[i]?.scrollIntoView({ block: "nearest" }); };
  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) { setAberta(false); setTexto(""); } }}>
      <label htmlFor={id} className="label">Seu nome</label>
      <div className="relative">
        <Input id={id} role="combobox" aria-expanded={aberta} aria-controls={`${id}-l`} aria-autocomplete="list" aria-activedescendant={aberta && achadas[foco] ? `${id}-${foco}` : undefined} autoComplete="off" placeholder="Digite ou escolha na lista" className="pr-10"
          value={aberta ? texto : valor?.nome ?? ""} onFocus={() => { setAberta(true); setFoco(0); }} onClick={() => setAberta(true)}
          onChange={(e) => { setTexto(e.target.value); setAberta(true); setFoco(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); ir(aberta ? foco + 1 : 0); }
            else if (e.key === "ArrowUp") { e.preventDefault(); ir(foco - 1); }
            else if (e.key === "Enter" && aberta) { e.preventDefault(); if (achadas[foco]) escolher(achadas[foco]!); }
            else if (e.key === "Escape") setAberta(false);
          }} />
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
      </div>
      {aberta && (
        <ul ref={lista} id={`${id}-l`} role="listbox" aria-label="Nomes da equipe" className="absolute inset-x-0 z-20 mt-1 max-h-64 overflow-y-auto rounded-2xl border border-line bg-surface p-1 shadow-pop">
          {achadas.map((p, i) => (
            <li key={p.id} id={`${id}-${i}`} role="option" aria-selected={valor?.id === p.id} onMouseDown={(e) => { e.preventDefault(); escolher(p); }} onMouseEnter={() => setFoco(i)} className={cn("flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-sm", i === foco && "bg-canvas")}>
              <span className="min-w-0 flex-1 truncate font-semibold">{p.nome}</span>{p.cargo && <span className="shrink-0 text-xs text-ink-muted">{p.cargo}</span>}{valor?.id === p.id && <Check className="h-4 w-4 shrink-0" />}
            </li>
          ))}
          {!achadas.length && <li className="px-3 py-4 text-sm text-ink-muted">Nenhum nome com "{texto}". Tente só o primeiro nome.</li>}
        </ul>
      )}
    </div>
  );
}

function Acompanhar({ token, refazer }: { token: string; refazer: () => void }) {
  const q = useQuery({ queryKey: ["cadastro-pedido", token], retry: false, refetchInterval: (x) => (x.state.data?.status === "pendente" ? 10_000 : false), refetchIntervalInBackground: true, refetchOnMount: "always", queryFn: () => api.get<{ nome: string; email: string; status: "pendente" | "aprovado" | "recusado" }>(`/api/public/cadastro-equipe-pedido/${encodeURIComponent(token)}`) });
  const outro = <button type="button" onClick={refazer} className="mt-6 text-sm font-semibold underline">Esqueci a senha ou quero refazer o cadastro</button>;
  if (q.error) return <><p className="text-ink-muted">{(q.error as Error).message}</p>{outro}</>;
  if (!q.data) return <div className="flex h-40 items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  const { nome, email, status } = q.data;
  const primeiro = nome.split(" ")[0];
  if (status === "aprovado") return <><h1 className="text-[34px] font-semibold leading-tight">Acesso liberado, {primeiro}</h1><p className="mt-2 text-ink-muted">Entre com <b className="text-ink">{email}</b> e a senha que você criou.</p><Link to="/entrar?volta=/primeiros-passos" state={{ email }} className="mt-6 inline-flex h-12 items-center rounded-full bg-brand-600 px-6 font-semibold text-white">Entrar no painel</Link><div>{outro}</div></>;
  if (status === "recusado") return <><h1 className="text-[34px] font-semibold leading-tight">Pedido não aprovado</h1><p className="mt-2 text-ink-muted">Confira com a diretoria se o nome, o e-mail e o WhatsApp estavam certos e envie de novo.</p>{outro}</>;
  return <><Clock className="h-8 w-8 text-ink-muted" /><h1 className="mt-3 text-[34px] font-semibold leading-tight">Pedido enviado, {primeiro}</h1><p className="mt-2 text-ink-muted" role="status">A diretoria vai conferir e liberar. Deixe esta página aberta: ela muda sozinha quando o acesso sair. Depois, entre com <b className="text-ink">{email}</b>.</p><p className="mt-4 text-sm text-ink-muted">Não envie de novo: cada envio volta para o fim da fila. Se você já tinha sido liberado antes, <Link to="/entrar?volta=/primeiros-passos" state={{ email }} className="font-semibold text-ink underline">entre com a senha anterior</Link>.</p>{outro}</>;
}
