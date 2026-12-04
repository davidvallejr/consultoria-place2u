import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Button, Field, Input } from "@/components/ui";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const qc = useQueryClient();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null); setLoading(true);
    try {
      await api.post("/api/auth/login", { email: email.trim(), senha });
      qc.clear();
      const volta = sp.get("volta");
      nav(volta && volta.startsWith("/") && !volta.startsWith("/entrar") ? volta : "/agenda", { replace: true });
    } catch (e) { setErro((e as Error).message); } finally { setLoading(false); }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-6">
      <div className="card w-full max-w-sm p-8">
        <p className="text-sm font-semibold text-brand-700">Place2u</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Agenda dos especialistas</h1>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <Field label="E-mail"><Input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></Field>
          <Field label="Senha"><Input type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} /></Field>
          {erro && <p role="alert" className="rounded-xl bg-coral-50 px-3 py-2 text-sm font-medium text-coral-700">{erro}</p>}
          <Button type="submit" size="lg" className="w-full" loading={loading}>Entrar</Button>
        </form>
      </div>
    </div>
  );
}
