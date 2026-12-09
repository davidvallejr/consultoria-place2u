/**
 * Rede de proteção: se uma tela der erro, mostra um aviso com "Recarregar" em vez de deixar tudo branco.
 * Use com key={location.pathname} — ao trocar de página o aviso some sozinho.
 */
import React from "react";
import { avisarErro, ehFalhaDeCarga, recarregarUmaVez } from "@/lib/protecao";

type Props = { children: React.ReactNode; compacto?: boolean };
type Estado = { erro: Error | null };

export class ProtecaoTela extends React.Component<Props, Estado> {
  state: Estado = { erro: null };
  static getDerivedStateFromError(erro: Error): Estado { return { erro }; }
  componentDidCatch(erro: Error, info: React.ErrorInfo) {
    if (ehFalhaDeCarga(erro)) { recarregarUmaVez(); return; } // já avisado pelo lazySeguro
    avisarErro("render", erro, (info.componentStack ?? "").slice(0, 1500));
  }
  render() {
    if (!this.state.erro) return this.props.children;
    const carga = ehFalhaDeCarga(this.state.erro);
    return (
      <div className={this.props.compacto ? "page py-16 text-center" : "flex min-h-[70vh] items-center justify-center p-6 text-center"}>
        <div className="mx-auto max-w-md">
          <h1 className="text-xl font-bold">{carga ? "O sistema foi atualizado" : "Esta tela teve um problema"}</h1>
          <p className="mt-2 text-ink-muted">
            {carga ? "Recarregue para abrir a versão nova." : "Já avisamos a equipe. Recarregue a página; se continuar, volte ao início e tente de novo."}
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <button type="button" onClick={() => window.location.reload()} className="rounded-lg bg-brand-600 px-4 py-2 font-semibold text-white">Recarregar</button>
            <a href="/" className="rounded-lg border border-line px-4 py-2 font-semibold">Voltar ao início</a>
          </div>
        </div>
      </div>
    );
  }
}
