/** Link de uso único que chega no WhatsApp: o cliente cria a própria senha e já entra no painel. */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "@/lib/api";
import { Button, Field, Input, Spinner } from "@/components/ui";
import { Logo } from "@/components/Logo";

export default function CriarSenhaPage() {
  const { token = "" } = useParams(), nav = useNavigate(), qc = useQueryClient();
  const q = useQuery({ queryKey: ["convite-senha", token], queryFn: () => api.get<{ email: string; nome: string }>(`/api/auth/convite/${token}`), retry: false });
  const [nova, setNova] = useState(""), [repete, setRepete] = useState(""), [erro, setErro] = useState<string | null>(null), [salvando, setSalvando] = useState(false);
  async function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro(null);
    if (nova.length < 8) return setErro("A senha precisa de pelo menos 8 caracteres.");
    if (nova !== repete) return setErro("As duas senhas não são iguais.");
    setSalvando(true);
    try { const r = await api.post<{ destino: string }>(`/api/auth/convite/${token}`, { nova }); qc.clear(); nav(r.destino, { replace: true }); }
    catch (x) { setErro((x as Error).message); setSalvando(false); }
  }
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas p-5">
      <div className="w-full max-w-sm rounded-3xl border border-line bg-surface p-6 shadow-sm">
        <Logo />
        {q.isLoading ? <div className="flex h-32 items-center justify-center"><Spinner /></div>
          : q.error ? <>
            <h1 className="mt-6 text-xl font-semibold">Link sem validade</h1>
            <p className="mt-2 text-sm text-ink-muted">{(q.error as Error).message}</p>
            <Link to="/entrar" className="mt-5 inline-block text-sm font-semibold text-brand-600 hover:underline">Ir para a entrada</Link>
          </> : <form onSubmit={salvar} className="mt-6 space-y-4">
            <div>
              <h1 className="text-xl font-semibold">{q.data?.nome ? `${q.data.nome}, crie a sua senha` : "Crie a sua senha"}</h1>
              <p className="mt-1 text-sm text-ink-muted">O seu login é <strong className="break-all text-ink">{q.data?.email}</strong>. Este link funciona uma vez só.</p>
            </div>
            <Field label="Nova senha" hint="Pelo menos 8 caracteres."><Input type="password" autoComplete="new-password" value={nova} onChange={(e) => setNova(e.target.value)} autoFocus /></Field>
            <Field label="Repita a senha"><Input type="password" autoComplete="new-password" value={repete} onChange={(e) => setRepete(e.target.value)} /></Field>
            {/* o e-mail vai junto para o gerenciador de senhas do celular guardar o login certo */}
            <input type="email" autoComplete="username" value={q.data?.email ?? ""} readOnly hidden />
            {erro && <p role="alert" className="text-sm text-coral-600">{erro}</p>}
            <Button type="submit" className="w-full" loading={salvando}>Criar senha e entrar</Button>
          </form>}
      </div>
    </main>
  );
}
