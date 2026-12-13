/**
 * Passeio guiado: ilumina uma parte da tela por vez e explica para que serve. Abre sozinho na primeira visita
 * (do cliente e da equipe) e pode ser refeito. Parada cujo alvo não está na tela é pulada: cada um vê só o que tem.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";

export interface Parada { alvo: string; titulo: string; texto: string }
const visivel = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].find((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; }) ?? null;
/** outra janela na frente (termos, primeiro acesso): espera a pessoa resolver */
const ocupada = () => !!document.querySelector("[data-termos], [role=dialog]:not([data-passeio])");

/** espera a tela ficar livre e chama uma vez */
export function useAbrirQuandoLivre(ligado: boolean, abrir: () => void) {
  const f = useRef(abrir); f.current = abrir;
  useEffect(() => {
    if (!ligado) return;
    let livres = 0;
    const t = setInterval(() => { livres = ocupada() ? 0 : livres + 1; if (livres >= 3) { clearInterval(t); f.current(); } }, 500);
    return () => clearInterval(t);
  }, [ligado]);
}

export function Passeio({ paradas, aberto, onFim }: { paradas: Parada[]; aberto: boolean; onFim: () => void }) {
  const [lista, setLista] = useState<Parada[]>([]), [i, setI] = useState(0), [r, setR] = useState<DOMRect | null>(null);
  const caixa = useRef<HTMLDivElement>(null), botao = useRef<HTMLButtonElement>(null);
  const [alt, setAlt] = useState(190);
  useLayoutEffect(() => {
    if (!aberto) return;
    const l = paradas.filter((p) => visivel(p.alvo));
    setLista(l); setI(0); if (!l.length) onFim();
  }, [aberto]); // eslint-disable-line react-hooks/exhaustive-deps
  const p = aberto ? lista[i] : undefined;
  const medir = useCallback(() => { const el = p && visivel(p.alvo); setR(el ? el.getBoundingClientRect() : null); if (caixa.current) setAlt(caixa.current.offsetHeight); }, [p]);
  useEffect(() => {
    if (!p) return;
    const el = visivel(p.alvo), b = el?.getBoundingClientRect();
    // parte alta da seção logo abaixo do topo; item de menu já está à vista e não rola
    if (el && b && (b.top < 64 || b.bottom > innerHeight)) { const fixo = !!el.closest("header, nav, aside"); if (!fixo) scrollTo({ top: scrollY + b.top - 90, behavior: "instant" as ScrollBehavior }); else el.scrollIntoView({ block: "nearest" }); }
    medir(); const t = setTimeout(medir, 80);
    botao.current?.focus({ preventScroll: true });
    addEventListener("resize", medir); addEventListener("scroll", medir, true);
    return () => { clearTimeout(t); removeEventListener("resize", medir); removeEventListener("scroll", medir, true); };
  }, [p, medir]);
  useEffect(() => {
    if (!p) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFim();
      if (e.key === "Tab") { const bs = [...(caixa.current?.querySelectorAll("button") ?? [])], k = bs.indexOf(document.activeElement as HTMLButtonElement); e.preventDefault(); bs[(k + (e.shiftKey ? -1 : 1) + bs.length) % bs.length]?.focus(); }
    };
    addEventListener("keydown", tecla); return () => removeEventListener("keydown", tecla);
  }, [p, onFim]);
  if (!p || !r) return null;
  const M = 12, larg = Math.min(360, innerWidth - 2 * M), topo = Math.max(8, r.top - 6), base = Math.min(innerHeight - 8, r.bottom + 6);
  // ao lado quando o alvo é um item estreito (menu lateral); senão embaixo; senão em cima; alvo maior que a tela: encostado embaixo
  const lado = r.width < 320 && r.right + M + larg < innerWidth && r.left < 80 && r.top > 64;
  const top = lado ? Math.min(Math.max(M, r.top - 8), innerHeight - alt - M) : base + M + alt < innerHeight ? base + M : topo - M - alt > 0 ? topo - M - alt : innerHeight - alt - M;
  const left = lado ? r.right + M + 6 : Math.min(Math.max(M, r.left), innerWidth - larg - M);
  const ultimo = i === lista.length - 1;
  return createPortal(
    <div className="fixed inset-0 z-[90] print:hidden" onClick={(e) => e.stopPropagation()}>
      <div aria-hidden className="pointer-events-none fixed rounded-2xl ring-2 ring-white/80 transition-all duration-200 motion-reduce:transition-none" style={{ top: topo, left: Math.max(6, r.left - 6), width: Math.min(innerWidth - 12, r.width + 12), height: Math.max(0, base - topo), boxShadow: "0 0 0 9999px rgb(0 0 0 / .62)" }} />
      <div ref={caixa} role="dialog" aria-modal="true" aria-labelledby="passeio-titulo" aria-describedby="passeio-texto" data-passeio className="fixed rounded-2xl bg-surface p-5 text-ink shadow-2xl" style={{ top, left, width: larg }}>
        <h2 id="passeio-titulo" className="text-lg font-semibold leading-snug">{p.titulo}</h2>
        <p id="passeio-texto" className="mt-1.5 text-[15px] leading-relaxed text-ink-muted">{p.texto}</p>
        <div className="mt-4 flex items-center gap-2">
          <span className="text-sm tabular-nums text-ink-muted">{i + 1} de {lista.length}</span>
          {!ultimo && <button type="button" onClick={onFim} className="min-h-11 px-2 text-sm text-ink-muted hover:text-ink">Pular</button>}
          <span className="flex-1" />
          {i > 0 && <button type="button" onClick={() => setI(i - 1)} className="min-h-11 rounded-full px-3 text-sm font-semibold hover:bg-canvas">Voltar</button>}
          <button ref={botao} type="button" onClick={() => (ultimo ? onFim() : setI(i + 1))} className={cn("min-h-11 rounded-full bg-ink px-5 text-sm font-semibold text-canvas")}>{ultimo ? "Concluir" : "Próximo"}</button>
        </div>
      </div>
    </div>, document.querySelector(".area-cliente") ?? document.body); // dentro da área do cliente para herdar a letra e as cores dela
}

export const PASSEIO_CLIENTE: Parada[] = [
  { alvo: "#inicio", titulo: "Comece sempre por aqui", texto: "No alto fica o seu próximo passo, o que você contratou e quantas reuniões ainda tem neste mês." },
  { alvo: "#reunioes", titulo: "Suas reuniões", texto: "Entre na sala, confirme presença ou remarque até 24 horas antes. Depois da reunião, a gravação e o resumo ficam guardados aqui." },
  { alvo: "#marcar", titulo: "Marque quando precisar", texto: "Só aparecem horários em que o seu consultor está livre." },
  { alvo: "#tarefas", titulo: "Seu plano de ação", texto: "O que foi combinado na reunião, com prazo e passo a passo. Marque como feito para a próxima reunião avançar." },
  { alvo: "#aulas", titulo: "Aulas por plataforma", texto: "Você continua de onde parou. Dá para voltar e rever o que já assistiu; o restante libera conforme você assiste." },
  { alvo: "#pagamentos", titulo: "Seus pagamentos", texto: "As parcelas e o botão para pagar a próxima." },
  { alvo: "[data-refazer-passeio]", titulo: "Ficou com dúvida?", texto: "Refaça este passeio quando quiser, por este botão." },
];
const item = (rota: string) => `aside a[href="${rota}"], header nav a[href="${rota}"], nav a[href="${rota}"]`;
export const PASSEIO_EQUIPE: Parada[] = [
  { alvo: item("/hoje"), titulo: "Início", texto: "O resumo do seu dia: reuniões, pendências e datas que estão chegando." },
  { alvo: item("/agenda"), titulo: "Agenda", texto: "Suas reuniões e os horários bloqueados. O cliente só consegue marcar onde você está livre." },
  { alvo: item("/carteira"), titulo: "Carteira", texto: "Seus clientes numa tabela: próxima reunião, tarefas, aulas vistas, prazo do contrato e se o pagamento está em dia." },
  { alvo: item("/clientes"), titulo: "Clientes", texto: "A ficha de cada cliente, com plano de ação, reuniões e contratos." },
  { alvo: item("/atendimento"), titulo: "Atendimento", texto: "As mensagens dos clientes com dono e prazo. O número mostra o que está atrasado." },
  { alvo: item("/escalar"), titulo: "Pedir ajuda", texto: "Travou em um cliente? Reserve um horário com o especialista certo." },
  { alvo: item("/treinos"), titulo: "Capacitação", texto: "Busque uma aula ou um passo a passo e coloque no plano do cliente." },
  { alvo: item("/aprender"), titulo: "Suas aulas", texto: "Os cursos por plataforma, com o que você já viu e de onde continuar." },
  { alvo: "header input[placeholder^='Nome, empresa'], header button[aria-label='Buscar']", titulo: "Busca", texto: "Digite 3 letras de um nome, empresa ou tela e vá direto." },
  { alvo: "[data-avisos]", titulo: "Avisos", texto: "Reuniões marcadas, datas e pedidos chegam neste sino." },
  { alvo: "[aria-label='Abrir o menu do perfil']", titulo: "Seu perfil", texto: "Conecte o Google Agenda, defina seus horários e abra os Primeiros passos, onde dá para refazer este passeio." },
];
