/**
 * /planos — a vitrine da Place2u Consultoria (white label): os planos e o cadastro de uma consultoria nova
 * (ela escolhe o endereço e a própria senha; depois vai para o checkout da VallePay). Numa consultoria com a
 * assinatura pendente, a mesma página leva direto ao pagamento do plano dela.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, Loader2 } from "lucide-react";
import { plataforma as P } from "@place2u/domain";
import { api } from "@/lib/api";
import { useConsultoria } from "@/lib/consultoria";
import { Button, Field, Input, Select, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";

interface Plano { id: string; nome: string; preco_centavos: number; modulos: string[]; modulos_txt: string[]; limite_equipe: number | null; limite_clientes: number | null; ordem: number }
interface Vitrine { vendas_abertas: boolean; planos: Plano[]; segmentos: { id: string; label: string }[]; dominio: string }
const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 0 });

export default function PlanosPage() {
  const consultoria = useConsultoria();
  if (consultoria.data && !consultoria.data.casa) return <Regularizar nome={consultoria.data.marca.nome} />;
  return <Vitrine />;
}

/** consultoria com a assinatura pendente: o link do checkout do plano dela */
function Regularizar({ nome }: { nome: string }) {
  const q = useQuery({ queryKey: ["plataforma-checkout"], queryFn: () => api.get<{ checkout: string | null; status: string }>("/api/plataforma/checkout") });
  return (
    <Moldura>
      <div className="mx-auto max-w-md py-16 text-center">
        <h1 className="text-3xl font-bold tracking-tight">Regularizar a assinatura</h1>
        <p className="mt-3 text-ink-muted">{nome}: assim que o pagamento for confirmado, o acesso volta sozinho, com tudo como estava.</p>
        {q.isLoading ? <Spinner /> : q.data?.checkout ? <a href={q.data.checkout} className="mt-8 inline-flex h-12 items-center rounded-full bg-brand-600 px-8 font-semibold text-white shadow-pop">Ir para o pagamento</a>
          : <p className="mt-8 text-sm text-ink-muted">O link de pagamento ainda não foi configurado. Fale com o suporte da Place2u Consultoria.</p>}
      </div>
    </Moldura>
  );
}

function Moldura({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="border-b border-line"><div className="page flex h-16 items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-brand-600 text-sm font-bold text-white">P</span><span className="text-[17px] font-bold tracking-tight">Place2u Consultoria</span><a href="/entrar" className="ml-auto text-sm font-medium text-ink-muted hover:text-ink">Já sou cliente</a></div></header>
      <main className="page">{children}</main>
    </div>
  );
}

function Vitrine() {
  const q = useQuery({ queryKey: ["plataforma-planos"], queryFn: () => api.get<Vitrine>("/api/plataforma/planos") });
  const [escolhido, setEscolhido] = useState<string | null>(null);
  // duas portas: a escolha filtra os planos e já define os usos e o segmento do cadastro
  const [porta, setPorta] = useState<P.Uso | null>(null);
  const d = q.data;
  const planos = (d?.planos ?? []).filter((p) => porta === "equipe" ? p.modulos.includes("trilhas") : p.id !== "treinamentos");
  return (
    <Moldura>
      <section className="mx-auto max-w-3xl py-14 text-center">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-brand-600">Para consultorias, mentorias e empresas que treinam a equipe</p>
        <h1 className="mt-3 text-4xl font-bold leading-tight tracking-tight sm:text-5xl">O seu método, organizado e entregue como uma experiência.</h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-ink-muted">Clientes, reuniões na sua sala de vídeo, plano de ação com provas, jornada com certificado e aulas com vídeo e áudio medidos. Ou trilhas de integração para a sua equipe. Com a sua marca, no seu endereço, do zero.</p>
      </section>
      {d?.vendas_abertas && <section className="mx-auto grid max-w-3xl gap-4 pb-10 sm:grid-cols-2">{([["clientes", "Entregar consultoria, mentoria ou acompanhamento", "Contratos, reuniões, jornada do cliente e certificado."], ["equipe", "Treinar e integrar a sua equipe", "Onboarding, cultura, processos por setor e trilhas com prazo."]] as const).map(([id, t, s]) => (
        <button key={id} onClick={() => { setPorta(id); setEscolhido(null); }} className={cn("rounded-3xl bg-surface p-6 text-left ring-1 ring-line transition hover:ring-brand-400", porta === id && "ring-2 ring-brand-500")}>
          <b className="block text-lg tracking-tight">{t}</b><span className="mt-1 block text-sm text-ink-muted">{s}</span>
        </button>))}</section>}
      {q.isLoading ? <Spinner /> : !d?.vendas_abertas ? (
        <p className="mx-auto max-w-md rounded-2xl bg-surface p-6 text-center text-ink-muted ring-1 ring-line">As vendas estão fechadas no momento. Volte em breve.</p>
      ) : !porta ? null : (
        <>
          <section className="grid gap-4 pb-12 md:grid-cols-3">{planos.map((p, i) => (
            <article key={p.id} className={cn("flex flex-col rounded-3xl bg-surface p-6 ring-1 ring-line transition", escolhido === p.id && "ring-2 ring-brand-500", i === 1 && "md:-mt-3 md:shadow-pop")}>
              {i === 1 && <span className="mb-3 self-start rounded-full bg-brand-600 px-3 py-1 text-xs font-semibold text-white">Mais escolhido</span>}
              <h2 className="text-xl font-bold tracking-tight">{p.nome}</h2>
              <p className="mt-2"><span className="text-4xl font-bold tracking-tight">{reais(p.preco_centavos)}</span><span className="text-ink-muted">/mês</span></p>
              <p className="mt-1 text-sm text-ink-muted">{p.limite_equipe ? `até ${p.limite_equipe} pessoas na equipe` : "equipe ilimitada"} · {p.limite_clientes ? `até ${p.limite_clientes} clientes` : "clientes ilimitados"}</p>
              <ul className="mt-5 flex-1 space-y-2 text-sm">{p.modulos_txt.map((m) => <li key={m} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />{m}</li>)}</ul>
              <Button className="mt-6 w-full" variant={escolhido === p.id ? "primary" : "outline"} onClick={() => { setEscolhido(p.id); setTimeout(() => document.getElementById("cadastro")?.scrollIntoView({ behavior: "smooth" }), 50); }}>{escolhido === p.id ? "Plano escolhido" : "Escolher este plano"}</Button>
            </article>))}
          </section>
          {escolhido && <Cadastro key={porta} plano={d.planos.find((p) => p.id === escolhido)!} segmentos={d.segmentos} dominio={d.dominio} porta={porta} />}
        </>
      )}
    </Moldura>
  );
}

function Cadastro({ plano, segmentos, dominio, porta }: { plano: Plano; segmentos: { id: string; label: string }[]; dominio: string; porta: P.Uso }) {
  const [f, setF] = useState({ nome: "", empresa: "", email: "", telefone: "", senha: "", slug: "", segmento: porta === "equipe" ? "treinamento" : "" });
  const [slugTocado, setSlugTocado] = useState(false);
  const slug = slugTocado ? P.normalizarSlug(f.slug) : P.normalizarSlug(f.empresa);
  const [checado, setChecado] = useState<{ slug: string; disponivel: boolean; erro: string | null } | null>(null);
  useEffect(() => {
    if (slug.length < 3) { setChecado(null); return; }
    const t = setTimeout(() => void api.get<{ slug: string; disponivel: boolean; erro: string | null }>(`/api/plataforma/endereco/${encodeURIComponent(slug)}`).then(setChecado).catch(() => undefined), 350);
    return () => clearTimeout(t);
  }, [slug]);
  const [feito, setFeito] = useState<{ url: string; checkout: string | null } | null>(null);
  const enviar = useMutation({
    mutationFn: () => api.post<{ id: string; url: string; checkout: string | null }>("/api/plataforma/cadastro", { ...f, slug, plano: plano.id, segmento: f.segmento || undefined, usos: [porta], telefone: f.telefone || undefined }),
    onSuccess: (r) => { if (r.checkout) location.href = r.checkout; else setFeito(r); },
  });
  if (feito) return (
    <section id="cadastro" className="mx-auto mb-16 max-w-xl rounded-3xl bg-surface p-8 text-center ring-1 ring-line">
      <h2 className="text-2xl font-bold tracking-tight">Cadastro feito!</h2>
      <p className="mt-2 text-ink-muted">Assim que o pagamento for confirmado, o seu espaço abre em <b className="text-ink">{feito.url.replace(/^https?:\/\//, "")}</b> e você entra com o e-mail e a senha que acabou de criar.</p>
    </section>
  );
  const ok = f.nome.trim().length > 1 && f.empresa.trim().length > 1 && f.email.includes("@") && f.senha.length >= 8 && !!checado?.disponivel && checado.slug === slug;
  return (
    <section id="cadastro" className="mx-auto mb-16 max-w-xl rounded-3xl bg-surface p-8 ring-1 ring-line">
      <h2 className="text-2xl font-bold tracking-tight">{porta === "equipe" ? "Crie o espaço de treinamento da sua empresa" : "Crie o espaço da sua consultoria"}</h2>
      <p className="mt-1 text-sm text-ink-muted">Plano {plano.nome} · {reais(plano.preco_centavos)}/mês. O espaço nasce em branco, só seu.</p>
      <div className="mt-6 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Seu nome"><Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} autoComplete="name" /></Field>
          <Field label={porta === "equipe" ? "Nome da empresa" : "Nome da consultoria"}><Input value={f.empresa} onChange={(e) => setF({ ...f, empresa: e.target.value })} autoComplete="organization" /></Field>
          <Field label="E-mail (seu login)"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" /></Field>
          <Field label="WhatsApp (opcional)"><Input value={f.telefone} onChange={(e) => setF({ ...f, telefone: e.target.value })} autoComplete="tel" /></Field>
        </div>
        <Field label="Senha" hint="Pelo menos 8 caracteres. É com ela que você entra."><Input type="password" value={f.senha} onChange={(e) => setF({ ...f, senha: e.target.value })} autoComplete="new-password" /></Field>
        <Field label="Endereço do seu espaço" hint={checado && checado.slug === slug ? (checado.disponivel ? "Disponível." : checado.erro ?? "Indisponível.") : "Letras, números e hífen."}>
          <div className="flex items-center overflow-hidden rounded-xl ring-1 ring-line focus-within:ring-brand-500">
            <Input value={slugTocado ? f.slug : slug} onChange={(e) => { setSlugTocado(true); setF({ ...f, slug: e.target.value }); }} className="rounded-none border-0 ring-0" />
            <span className="whitespace-nowrap bg-canvas px-3 py-2.5 text-sm text-ink-muted">.{dominio}</span>
          </div>
        </Field>
        <Field label={porta === "equipe" ? "Tipo" : "Tipo de consultoria"}><Select value={f.segmento} onChange={(e) => setF({ ...f, segmento: e.target.value })}><option value="">Escolha…</option>{segmentos.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select></Field>
        {enviar.error && <p role="alert" className="rounded-xl bg-coral-950 px-3 py-2 text-sm font-medium text-coral-700">{(enviar.error as Error).message}</p>}
        <Button size="lg" className="w-full" disabled={!ok || enviar.isPending} onClick={() => enviar.mutate()}>{enviar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Criar e ir para o pagamento</Button>
      </div>
    </section>
  );
}
