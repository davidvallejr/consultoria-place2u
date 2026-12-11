/**
 * Acesso direto às Minhas finanças (tela /financas/login e celular): mesma senha do Place Prime, senha só das finanças,
 * ou só pelo botão do painel. A escolha fica no Financeiro; com "mesma senha" ele confere aqui a cada login.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { KeyRound } from "lucide-react";
import { api } from "@/lib/api";
import { Button, Field, Input } from "@/components/ui";

export interface AcessoFin { modo: "mesma" | "propria" | "nenhum" | "sem_conta"; email: string; tem_senha_aqui: boolean; mesma_disponivel: boolean }
export const useAcessoFinancas = (ligado = true) => useQuery({ queryKey: ["financas-acesso"], enabled: ligado, queryFn: () => api.get<AcessoFin>("/api/financas/acesso"), retry: false });

export function AcessoFinancas() {
  const qc = useQueryClient();
  const q = useAcessoFinancas();
  const [modo, setModo] = useState<"mesma" | "propria" | "nenhum" | null>(null);
  const [senha, setSenha] = useState(""), [conf, setConf] = useState("");
  const m = useMutation({
    mutationFn: () => api.post<{ modo: string }>("/api/financas/acesso", { modo: escolhido, senha: escolhido === "propria" ? senha : null }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["financas-acesso"] }); setSenha(""); setConf(""); setModo(null); toast.success("Acesso às finanças salvo."); },
    onError: (e) => toast.error((e as Error).message),
  });
  if (q.isLoading) return null;
  if (q.error || !q.data) return null;
  const d = q.data;
  const atual = d.modo === "sem_conta" ? "nenhum" : d.modo;
  const escolhido = modo ?? (atual === "nenhum" && d.mesma_disponivel && d.tem_senha_aqui ? "mesma" : atual);
  const forte = senha.length >= 12 && /[a-z]/i.test(senha) && /\d/.test(senha);
  const pronto = escolhido === "propria" ? forte && senha === conf : escolhido !== atual || d.modo === "sem_conta";
  const opcao = (v: "mesma" | "propria" | "nenhum", titulo: string, texto: string, desligado = false) => (
    <label className={`flex cursor-pointer gap-3 rounded-xl border p-3 text-sm ${escolhido === v ? "border-sky-500 bg-sky-500/5" : "border-line"} ${desligado ? "pointer-events-none opacity-50" : ""}`}>
      <input type="radio" name="acesso-fin" className="mt-1" checked={escolhido === v} onChange={() => setModo(v)} disabled={desligado} />
      <span><b>{titulo}</b><br /><span className="text-ink-muted">{texto}</span></span>
    </label>
  );
  return (
    <div className="space-y-3" data-acesso-financas>
      <div className="flex items-center gap-2 font-semibold"><KeyRound className="h-4 w-4" />Login e senha das finanças</div>
      <p className="text-sm text-ink-muted">Para entrar direto em <b>/financas</b> (ou pelo celular) com o e-mail <b>{d.email}</b>. Hoje: <b>{atual === "mesma" ? "mesma senha do Place Prime" : atual === "propria" ? "senha própria das finanças" : "só pelo botão do painel"}</b>.</p>
      <div className="space-y-2">
        {d.mesma_disponivel && opcao("mesma", "Usar a mesma senha do Place Prime", d.tem_senha_aqui ? "Uma senha só para tudo. Trocou aqui, vale lá na hora." : "Você entra aqui sem senha (Google ou código): crie uma em Trocar senha primeiro.", !d.tem_senha_aqui)}
        {opcao("propria", "Criar uma senha só para as finanças", "Separada da senha do painel.")}
        {opcao("nenhum", "Só pelo botão do painel", "Sem login direto; entra sempre por aqui.")}
      </div>
      {escolhido === "propria" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Senha das finanças" hint="12+ caracteres, com letras e números."><Input type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} /></Field>
          <Field label="Repita a senha" error={conf && conf !== senha ? "As senhas não conferem." : null}><Input type="password" autoComplete="new-password" value={conf} onChange={(e) => setConf(e.target.value)} /></Field>
        </div>
      )}
      <Button disabled={!pronto} loading={m.isPending} onClick={() => m.mutate()}>Salvar acesso</Button>
    </div>
  );
}
