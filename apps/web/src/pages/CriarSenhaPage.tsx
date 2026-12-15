/** Link de uso único que chega no WhatsApp: o cliente confere os dados do cadastro, cria a própria senha e já entra no painel. */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "@/lib/api";
import { Button, Field, Input, Spinner } from "@/components/ui";
import { Logo } from "@/components/Logo";

interface Convite { email: string; nome: string; cadastro?: { nome: string | null; empresa: string | null; telefone: string | null } }

export default function CriarSenhaPage() {
  const { token = "" } = useParams(), nav = useNavigate(), qc = useQueryClient();
  const q = useQuery({ queryKey: ["convite-senha", token], queryFn: () => api.get<Convite>(`/api/auth/convite/${token}`), retry: false });
  // primeiro ele confere o que está no cadastro; só depois aparece a senha
  const k = q.data?.cadastro, dados = k ? ([["Nome", k.nome], ["Empresa", k.empresa], ["E-mail (o seu login)", q.data!.email], ["WhatsApp", k.telefone]] as [string, string | null][]).filter((d): d is [string, string] => !!d[1]) : [];
  const [conferido, setConferido] = useState(false);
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
          </> : dados.length > 0 && !conferido ? <div className="mt-6 space-y-4">
            <div>
              <h1 className="text-xl font-semibold">{q.data?.nome ? `${q.data.nome}, confira os seus dados` : "Confira os seus dados"}</h1>
              <p className="mt-1 text-sm text-ink-muted">É com eles que a equipe fala com você.</p>
            </div>
            <dl className="divide-y divide-line rounded-2xl border border-line">
              {dados.map(([rotulo, valor]) => <div key={rotulo} className="px-4 py-2.5"><dt className="text-xs text-ink-muted">{rotulo}</dt><dd className="break-words font-medium">{valor}</dd></div>)}
            </dl>
            <Button type="button" className="w-full" autoFocus onClick={() => setConferido(true)}>Confirmar e criar a senha</Button>
            <p className="text-sm text-ink-muted">Algum dado errado? Avise a equipe pelo WhatsApp em que este link chegou. Você pode criar a senha mesmo assim.</p>
          </div> : <form onSubmit={salvar} className="mt-6 space-y-4">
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
