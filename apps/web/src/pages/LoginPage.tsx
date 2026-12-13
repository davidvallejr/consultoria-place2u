/** Tela de entrada no layout do fork: metade formulário (Senha / Código no WhatsApp), metade foto. */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Button, Field, Input } from "@/components/ui";
import { Logo } from "@/components/Logo";
import { useConsultoria } from "@/lib/consultoria";

export default function LoginPage() {
  const [email, setEmail] = useState<string>((useLocation().state as { email?: string } | null)?.email ?? ""); // vem preenchido do link de cadastro
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // "codigo": sem senha — código de 6 dígitos no WhatsApp cadastrado na equipe (manda pelo número da Place2u)
  const [modo, setModo] = useState<"codigo" | "senha">("senha");
  const [codigo, setCodigo] = useState("");
  const [enviado, setEnviado] = useState(false);
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const qc = useQueryClient();
  // Entrar com Google: aparece só quando o app OAuth está configurado no servidor; o desfecho volta em ?erro=
  const google = useQuery({ queryKey: ["login-google"], queryFn: () => api.get<{ login: boolean }>("/api/auth/google/status"), staleTime: 300_000 });
  const erroGoogle = ERROS_GOOGLE[sp.get("erro") ?? ""];
  const urlGoogle = `/api/auth/google${sp.get("volta") ? `?volta=${encodeURIComponent(sp.get("volta")!)}` : ""}`;

  async function pedirCodigo() {
    setErro(null); setLoading(true);
    try { await api.post("/api/auth/codigo", { email: email.trim() }); setEnviado(true); setCodigo(""); }
    catch (e) { setErro((e as Error).message); } finally { setLoading(false); }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (modo === "codigo" && !enviado) return pedirCodigo();
    setErro(null); setLoading(true);
    try {
      if (modo === "codigo") await api.post("/api/auth/codigo/entrar", { email: email.trim(), codigo });
      else await api.post("/api/auth/login", { email: email.trim(), senha });
      qc.clear();
      const me = await api.get<{ papel: string }>("/api/me");
      const volta = sp.get("volta");
      nav(me.papel === "cliente" ? "/meu" : me.papel === "closer" ? "/cobrar" : volta && volta.startsWith("/") && !volta.startsWith("/entrar") ? volta : "/hoje", { replace: true });
    } catch (e) { setErro((e as Error).message); } finally { setLoading(false); }
  }

  const consultoria = useConsultoria(), marca = consultoria.data?.marca.nome ?? "Place2u";
  return (
    <div className="area-cliente grid min-h-dvh lg:grid-cols-2">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Logo />
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          <h1 className="text-[40px] font-semibold leading-tight">Entrar</h1>
          <p className="mt-2 text-ink-muted">Equipe da {marca} e clientes com acesso ao painel.</p>
          {erroGoogle && !erro && <p role="alert" className="mt-6 rounded-xl bg-coral-950 px-3 py-2 text-sm font-medium text-coral-700">{erroGoogle}</p>}
          {google.data?.login && (
            <>
              <a href={urlGoogle} className="mt-6 flex h-12 w-full items-center justify-center gap-3 rounded-full border border-line bg-surface text-sm font-semibold shadow-card hover:bg-canvas">
                <GoogleG /> Entrar com Google
              </a>
              <div className="mt-5 flex items-center gap-3 text-xs text-ink-muted"><span className="h-px flex-1 bg-line" />ou com e-mail<span className="h-px flex-1 bg-line" /></div>
            </>
          )}
          <div className="mt-6 flex gap-1 rounded-full bg-canvas p-1 text-sm font-semibold">
            {([["senha", "Senha"], ["codigo", "Código no WhatsApp"]] as const).map(([k, n]) => (
              <button key={k} type="button" onClick={() => { setModo(k); setErro(null); }} className={`flex-1 rounded-full px-3 py-2 ${modo === k ? "bg-surface shadow-card" : "text-ink-muted"}`}>{n}</button>))}
          </div>
          <form onSubmit={submit} className="mt-5 space-y-4">
            <Field label="E-mail"><Input type="email" autoComplete="username" required value={email} onChange={(e) => { setEmail(e.target.value); setEnviado(false); }} autoFocus /></Field>
            {modo === "senha" ? (
              <Field label="Senha"><Input type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} /></Field>
            ) : enviado && (
              <>
                <p className="rounded-xl bg-emerald-950/50 px-3 py-2 text-sm text-emerald-300">Se esse e-mail tem conta com WhatsApp cadastrado, mandamos um código de 6 dígitos. Vale por 10 minutos.</p>
                <Field label="Código"><Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))} className="text-center text-2xl font-bold tracking-[0.4em]" autoFocus /></Field>
              </>
            )}
            {erro && <p role="alert" className="rounded-xl bg-coral-950 px-3 py-2 text-sm font-medium text-coral-700">{erro}</p>}
            <Button type="submit" size="lg" className="w-full" loading={loading} disabled={modo === "codigo" && enviado && codigo.length !== 6}>{modo === "senha" ? "Entrar" : enviado ? "Entrar" : "Receber código"}</Button>
            {modo === "codigo" && enviado && <button type="button" className="w-full text-sm underline" onClick={pedirCodigo}>Mandar outro código</button>}
          </form>
          <p className="mt-6 text-sm text-ink-muted">{modo === "senha" ? <>Primeiro acesso ou esqueceu a senha? Entre com o <button type="button" className="font-semibold underline" onClick={() => setModo("codigo")}>código no WhatsApp</button>.</> : `Sem acesso? Peça ao gestor da ${marca}.`}</p>
          <p className="mt-8 text-xs text-ink-muted"><Link to="/privacidade" className="hover:underline">Política de Privacidade</Link> · <Link to="/termos-de-servico" className="hover:underline">Termos de Serviço</Link></p>
        </div>
      </div>
      <div className="relative hidden overflow-hidden lg:block" style={{ background: "#0d607d" }}>
        <img src="https://images.unsplash.com/photo-1497366216548-37526070297c?w=1600&q=70&auto=format" alt="" className="absolute inset-0 h-full w-full object-cover opacity-60" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
        <div className="absolute bottom-12 left-12 right-12 text-white">
          <p className="text-3xl font-bold leading-tight tracking-tight">Contratos, reuniões, gravações e evolução de cada cliente em um só lugar.</p>
          <p className="mt-3 text-white/80">{consultoria.data && !consultoria.data.casa ? `${marca} · feito com Place2u Consultoria` : "Place2u · consultoria e assessoria de marketplace"}</p>
        </div>
      </div>
    </div>
  );
}

/** Mensagens de ?erro= devolvidas pelo login com Google (as mesmas de ERROS_LOGIN_GOOGLE na API). */
const ERROS_GOOGLE: Record<string, string> = {
  "google-desligado": "O login com Google ainda não foi ligado neste painel.",
  "google-cancelado": "Login com Google cancelado.",
  "google-expirado": "O login com Google demorou demais. Tente de novo.",
  "google-sem-conta": "Esse e-mail do Google não tem acesso a este painel. Peça ao gestor para cadastrar você.",
  "google-erro": "Não foi possível entrar com Google agora. Tente de novo ou use a senha.",
};

/** "G" oficial do Google (cores da marca, como pedem as diretrizes do botão). */
function GoogleG() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
