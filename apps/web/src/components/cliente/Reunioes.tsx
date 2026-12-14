/** Reuniões do cliente: a próxima em destaque e as outras em linhas que cabem no celular (data num bloco, botões embaixo, nunca ao lado do texto). */
import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, ChevronRight, Video } from "lucide-react";
import { diaDe, hora } from "@/lib/agenda";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";

export interface ReuniaoCliente { id: string; titulo: string; inicio: string; fim: string; meet_link: string | null; link_sala: string | null; drive_link: string | null; tem_plano?: boolean; status: string; confirmacao: "pendente" | "confirmado" | "recusado"; pode_remarcar: boolean }
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const SEMANA = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const semana = (dia: string) => SEMANA[new Date(`${dia}T12:00:00Z`).getUTCDay()]!;
/** hoje · amanhã · em 5 dias */
function quando(dia: string) { const n = Math.round((Date.parse(`${dia}T12:00:00Z`) - Date.parse(`${hojeSP()}T12:00:00Z`)) / 86_400_000); return n <= 0 ? "Hoje" : n === 1 ? "Amanhã" : `Em ${n} dias`; }

function BlocoData({ dia, forte }: { dia: string; forte?: boolean }) {
  return (
    <div className={cn("flex h-[60px] w-[60px] shrink-0 flex-col items-center justify-center rounded-2xl leading-none", forte ? "bg-[var(--escola)] text-white" : "bg-surface")}>
      <span className="text-[24px] font-semibold tabular-nums tracking-tight">{Number(dia.slice(8, 10))}</span>
      <span className={cn("mt-1 text-xs font-medium", !forte && "text-ink-muted")}>{MES[Number(dia.slice(5, 7)) - 1]}</span>
    </div>
  );
}

interface Acoes { onConfirmar: (id: string) => void; onRemarcar: (id: string) => void; onCancelar: (id: string) => void; confirmando: string | null }
function Cartao({ r, destaque, onConfirmar, onRemarcar, onCancelar, confirmando }: { r: ReuniaoCliente; destaque?: boolean } & Acoes) {
  const dia = diaDe(r.inicio), link = r.link_sala ?? r.meet_link, ok = r.confirmacao === "confirmado";
  // perto da hora, entrar é o que importa; antes disso, confirmar a presença
  const perto = Date.parse(r.inicio) - Date.now() < 60 * 60_000, entrarPrimeiro = !!link && (ok || perto);
  const entrar = link && <a key="entrar" href={link} target="_blank" rel="noreferrer" className={cn("inline-flex h-12 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-semibold sm:h-11", entrarPrimeiro ? "btn-escuro bg-ink text-canvas" : "btn-leve border border-line")}><Video className="h-4 w-4" />Entrar na reunião</a>;
  const confirmar = !ok && <Button key="confirmar" className="h-12 rounded-full text-[15px] sm:h-11" loading={confirmando === r.id} onClick={() => onConfirmar(r.id)}>Confirmar presença</Button>;
  return (
    <li className={cn("rounded-[20px] bg-canvas p-4 sm:p-5", destaque && "ring-2 ring-[var(--escola)]")} data-reuniao={r.id}>
      <div className="flex items-center gap-4">
        <BlocoData dia={dia} forte={destaque} />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-ink-muted">{destaque ? `Próxima · ${quando(dia).toLowerCase()}` : quando(dia)}</p>
          <p className="text-[17px] font-semibold leading-snug">{semana(dia)}</p>
          <p className="text-[15px] tabular-nums">{hora(r.inicio)} às {hora(r.fim)}</p>
        </div>
      </div>
      {ok && <p className="mt-3 flex items-center gap-1.5 text-sm font-medium text-emerald-300"><CheckCircle2 className="h-4 w-4" />Presença confirmada</p>}
      {(destaque || !ok || perto) && <div className="mt-4 flex flex-col gap-2 sm:flex-row">{entrarPrimeiro ? <>{entrar}{confirmar}</> : <>{confirmar}{(destaque || perto) && entrar}</>}</div>}
      {!link && <p className="mt-3 text-sm text-ink-muted">O link da reunião chega no seu e-mail.</p>}
      {(r.pode_remarcar || (link && !destaque && !perto)) && (
        <div className="-mx-2 -mb-2 mt-2 flex flex-wrap text-sm font-medium">
          {link && !destaque && !perto && <a href={link} target="_blank" rel="noreferrer" className="flex min-h-11 items-center px-2 text-ink-muted hover:text-ink">Abrir link</a>}
          {r.pode_remarcar && <button type="button" onClick={() => onRemarcar(r.id)} className="min-h-11 px-2 text-ink-muted hover:text-ink">Remarcar</button>}
          {r.pode_remarcar && <button type="button" onClick={() => { if (confirm("Cancelar esta reunião?")) onCancelar(r.id); }} className="min-h-11 px-2 text-coral-600">Cancelar</button>}
        </div>
      )}
    </li>
  );
}

export function ProximasReunioes({ itens, ...acoes }: { itens: ReuniaoCliente[] } & Acoes) {
  const [todas, setTodas] = useState(false);
  if (!itens.length) return <p className="mt-2 text-ink-muted">Nenhuma reunião marcada. Escolha um horário logo abaixo.</p>;
  const [prox, ...resto] = itens, ver = todas ? resto : resto.slice(0, 2);
  return (
    <div className="mt-5 space-y-3">
      <ul><Cartao r={prox!} destaque {...acoes} /></ul>
      {ver.length > 0 && <ul className="space-y-3">{ver.map((r) => <Cartao key={r.id} r={r} {...acoes} />)}</ul>}
      {resto.length > ver.length && <button type="button" onClick={() => setTodas(true)} className="min-h-11 text-sm font-semibold underline underline-offset-4">Ver mais {resto.length - ver.length}</button>}
    </div>
  );
}

export function ReunioesAnteriores({ itens, base }: { itens: ReuniaoCliente[]; base: string }) {
  const [todas, setTodas] = useState(false);
  if (!itens.length) return null;
  const ver = todas ? itens : itens.slice(0, 3);
  return (
    <div className="[&:not(:first-child)]:mt-5">
      <h3 className="text-lg font-semibold">Reuniões anteriores</h3>
      <ul className="mt-2 divide-y divide-line">{ver.map((r) => { const dia = diaDe(r.inicio), tem = [r.drive_link && "gravação", r.tem_plano && "resumo"].filter(Boolean).join(" e "); return (
        <li key={r.id}><Link to={`${base}/r/${r.id}`} className="flex min-h-16 items-center gap-3 py-3">
          <span className="min-w-0 flex-1"><span className="block font-medium">{Number(dia.slice(8, 10))} de {MES[Number(dia.slice(5, 7)) - 1]}, {semana(dia).replace("-feira", "").toLowerCase()}</span><span className="block text-sm text-ink-muted">{tem ? `Ver ${tem}` : "Ver detalhes"}</span></span>
          <ChevronRight className="h-5 w-5 shrink-0 text-ink-soft" />
        </Link></li>); })}</ul>
      {itens.length > ver.length && <button type="button" onClick={() => setTodas(true)} className="min-h-11 text-sm font-semibold underline underline-offset-4">Ver todas ({itens.length})</button>}
    </div>
  );
}
