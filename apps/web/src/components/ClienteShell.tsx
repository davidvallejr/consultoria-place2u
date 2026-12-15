/**
 * Moldura das telas do cliente (painel, tarefa, aula, certificado): papel, folha e tinta da área do cliente, cabeçalho leve
 * que fica no topo e a assinatura discreta da plataforma no pé. A cor da consultoria entra como --escola.
 */
import { useQuery } from "@tanstack/react-query";
import { Navigate, useLocation } from "react-router-dom";
import { api } from "@/lib/api";
import { useConsultoria } from "@/lib/consultoria";
import { Logo } from "@/components/Logo";
import { TemaBotao } from "@/components/TemaBotao";
import { cn } from "@/lib/cn";
import { entradaQuery, raizDoCliente } from "@/lib/entrada";
import { TermosGate } from "@/components/TermosGate";
import { BotaoGuiaCliente, GuiaCliente, VideoDeAbertura } from "@/components/GuiaTela";
import { MedicaoCliente } from "@/components/cliente/Medicao";

export function ClienteShell({ children, acoes, base, estreito }: { children: React.ReactNode; acoes?: React.ReactNode; base?: string; estreito?: boolean }) {
  const c = useConsultoria().data;
  const escola = useQuery({ queryKey: ["cliente-escola", base], enabled: !!base, staleTime: 300_000, queryFn: () => api.get<{ cor: string }>(`${base}/escola`) });
  // enquanto a entrada não termina, qualquer endereço do cliente volta para ela
  const entrada = useQuery({ ...entradaQuery(base ?? ""), enabled: !!base }).data, etapa = entrada?.etapa, aqui = useLocation().pathname, raiz = base ? raizDoCliente(base) : aqui;
  if (etapa === "perfil" && aqui.replace(/\/$/, "") !== raiz) return <Navigate to={raiz} replace />;
  const guia = !base || (!!etapa && etapa !== "perfil");
  const cor = escola.data?.cor ?? c?.marca.cor ?? "#ff6f21";
  return (
    <div className="area-cliente min-h-dvh" style={{ ["--escola" as string]: cor }}>
      <header className="sticky top-0 z-30 border-b border-line/70 bg-canvas/80 backdrop-blur-xl">
        <div className={cn("mx-auto flex h-16 items-center gap-3 px-5 sm:px-8", estreito ? "max-w-3xl" : "max-w-[1200px]")}><Logo /><div className="ml-auto flex items-center gap-3">{guia && <BotaoGuiaCliente />}{acoes}<TemaBotao /></div></div>
      </header>
      {base && <TermosGate base={base} />}
      {base && <MedicaoCliente base={base} />}
      {guia && <GuiaCliente automatico={etapa !== "encontro"} />}
      {/* primeiro acesso (nada respondido ainda na entrada): o vídeo que explica o painel é a tela inteira */}
      {entrada?.etapa === "perfil" && entrada.passos.every((p) => !p.feito) && <VideoDeAbertura />}
      <main className={cn("mx-auto px-4 pb-20 pt-4 sm:px-8 sm:pt-6", estreito ? "max-w-3xl" : "max-w-[1200px]")}>{children}</main>
      <footer className="pb-10 text-center text-xs text-ink-soft"><p>{c && !c.casa ? `${c.marca.nome}, feito com Place2u Consultoria` : "Place2u"}</p>{base && <p className="mx-auto mt-1 max-w-md px-4">Para deixar este painel mais fácil, registramos onde ele é clicado. O que você digita não é guardado.</p>}</footer>
    </div>
  );
}

/** O selo do mínimo necessário: um arco que se completa (e vira medalha quando o certificado sai). */
export function Selo({ feitos, total, certificado, tamanho = 148 }: { feitos: number; total: number; certificado: boolean; tamanho?: number }) {
  const pct = total ? feitos / total : 0, r = 62, volta = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: tamanho, height: tamanho }} role="img" aria-label={`Mínimo necessário: ${feitos} de ${total}`}>
      <svg viewBox="0 0 148 148" className="h-full w-full -rotate-90">
        <circle cx="74" cy="74" r={r} fill="none" stroke="rgb(var(--c-line))" strokeWidth="8" />
        <circle cx="74" cy="74" r={r} fill="none" stroke="var(--escola)" strokeWidth="8" strokeLinecap="round" strokeDasharray={volta}
          className="selo-arco" style={{ strokeDashoffset: volta * (1 - pct) }} ref={(el) => { if (el && !el.dataset.desenhado) { el.dataset.desenhado = "1"; el.style.strokeDashoffset = String(volta); requestAnimationFrame(() => requestAnimationFrame(() => { el.style.strokeDashoffset = String(volta * (1 - pct)); })); } }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {certificado ? <><span className="text-[13px] font-semibold text-[var(--escola)]">Concluído</span><span className="mt-0.5 text-xs text-ink-muted">certificado pronto</span></>
          : <><span className={cn(tamanho < 130 ? "text-[28px]" : "text-[34px]", "font-semibold leading-none tracking-tight tabular-nums")}>{feitos}<span className="text-ink-soft">/{total}</span></span><span className={cn("text-ink-muted", tamanho < 130 ? "mt-1 text-[11px]" : "mt-1.5 text-xs")}>{tamanho < 130 ? "essenciais" : "essenciais feitos"}</span></>}
      </div>
    </div>
  );
}
