/** O onboarding depois da entrada: um cartão por vez no painel e o que ainda espera o primeiro encontro. */
import { useState } from "react";
import { BookOpen, Circle, CircleCheck, Clock, GraduationCap, ListChecks, Lock } from "lucide-react";
import { liberacao as L, type onboarding as O } from "@place2u/domain";
import { Button, Input, Textarea } from "@/components/ui";
import { Explicacao, type DadosEntrada } from "./Entrada";
import { Icone } from "./Icone";

export function Dicas({ itens, onEntendi }: { itens: O.Passo[]; onEntendi: (id: string) => Promise<unknown> }) {
  const [indo, setIndo] = useState(false), p = itens[0];
  if (!p) return null;
  return (
    <section className="rounded-[22px] bg-surface p-5 ring-1 ring-line sm:p-8" data-dica={p.id}>
      <div className="flex items-start gap-3"><Icone nome={p.icone} className="mt-0.5 h-6 w-6 shrink-0 text-[var(--escola)]" /><h2 className="text-xl font-semibold leading-tight">{p.titulo}</h2></div>
      {p.texto && <p className="mb-5 mt-2 max-w-2xl whitespace-pre-line text-ink-muted">{p.texto}</p>}
      <Explicacao p={p} />
      <Button className="mt-6 h-11 rounded-full px-6" loading={indo} onClick={async () => { setIndo(true); await onEntendi(p.id).catch(() => undefined); setIndo(false); }}>Entendi</Button>
    </section>
  );
}

export function EsperaEncontro({ marcado }: { marcado: string | null }) {
  return (
    <section className="secao" data-espera-encontro>
      <h2 className="titulo">Abre depois do primeiro encontro</h2>
      <p className="mt-2 max-w-2xl text-ink-muted">{marcado ? `Seu primeiro encontro é ${marcado}. Assim que ele acontecer, isto aparece aqui sozinho.` : "Marque o seu primeiro encontro. Assim que ele acontecer, isto aparece aqui sozinho."}</p>
      <ul className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-3">{([[ListChecks, "Plano de ação", "As tarefas que saem do encontro, com prazo."], [GraduationCap, "Aulas obrigatórias", "As que o seu plano pede."], [BookOpen, "Cursos e biblioteca", "Tudo por plataforma, no seu ritmo."]] as const).map(([I, t, x]) => (
        <li key={t} className="flex gap-3 text-ink-muted"><I className="mt-0.5 h-5 w-5 shrink-0" aria-hidden /><span><span className="flex items-center gap-1.5 font-semibold text-ink">{t}<Lock className="h-3.5 w-3.5 text-ink-soft" aria-label="fechado" /></span>{x}</span></li>))}</ul>
    </section>
  );
}

type Agenda = NonNullable<DadosEntrada["agenda"]>;
export type Envio = { link?: string; planilha?: string; fotos?: File[] };
/** o que falta para a agenda abrir. O cliente faz e avisa; o sistema confere o que dá para conferir e a agenda abre sozinha. */
export function ContaPronta({ agenda, contrato, canais, onEnviar }: { agenda: Agenda; contrato: string | null; canais: string[]; onEnviar: (chave: string, x?: Envio) => Promise<unknown> }) {
  const [indo, setIndo] = useState<string | null>(null), [txt, setTxt] = useState<Record<string, string>>({}), [fotos, setFotos] = useState<File[]>([]);
  const prontos = agenda.itens.filter((i) => i.estado === "aprovado").length, acessos = canais.map((c) => L.COMO_ACESSO[c]).filter(Boolean);
  const enviar = async (chave: string, x?: Envio) => { setIndo(chave); await onEnviar(chave, x).catch(() => undefined); setIndo(null); };
  return (
    <section className="secao" id={agenda.aberta ? undefined : "marcar"} data-conta-pronta>
      <h2 className="titulo">{agenda.aberta ? "Adiante antes do encontro" : "Deixe a conta pronta"}</h2>
      <p className="mt-2 max-w-2xl text-ink-muted">{agenda.aberta ? "Isto não impede a reunião, mas faz o encontro render mais." : "Faça a sua parte e avise aqui. Com tudo pronto, a agenda abre na hora."} {prontos} de {agenda.itens.length} prontos.</p>
      <ul className="mt-5 divide-y divide-line">{agenda.itens.map((i) => { const meu = i.quem === "cliente" && i.chave !== "contrato" && (i.estado === "pendente" || i.estado === "devolvido"), t = txt[i.chave]?.trim() ?? ""; return (
        <li key={i.chave} className="py-4" data-item={i.chave} data-estado={i.estado}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <span className="flex min-w-0 flex-1 gap-3">{i.estado === "aprovado" ? <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden /> : i.estado === "enviado" ? <Clock className="mt-0.5 h-5 w-5 shrink-0 text-ink-soft" aria-hidden /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-ink-soft" aria-hidden />}
              <span><span className="block font-semibold">{i.titulo}</span>
                {i.estado === "aprovado" ? <span className="text-sm text-ink-muted">Pronto{i.nota ? `: ${i.nota}` : ""}</span> : i.estado === "enviado" ? <span className="text-sm text-ink-muted">A equipe está conferindo.</span> : <span className="text-sm text-ink-muted">{i.ajuda}{!i.bloqueia && !agenda.aberta ? " Não impede de marcar." : ""}</span>}
                {i.estado === "devolvido" && <span className="mt-1 block text-sm font-semibold">Ajuste: {i.nota}</span>}</span></span>
            {i.chave === "contrato" && i.estado !== "aprovado" && (contrato ? <a href={contrato} className="inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-ink px-6 text-sm font-semibold text-canvas">Assinar</a> : <span className="text-sm text-ink-muted">O link chega no seu WhatsApp.</span>)}
            {meu && !L.COM_LINK.includes(i.chave) && <Button className="h-11 shrink-0 rounded-full px-6" loading={indo === i.chave} disabled={!!indo} onClick={() => enviar(i.chave)}>Já fiz</Button>}
          </div>
          {meu && i.chave === "acesso" && acessos.length > 0 && <ul className="ml-8 mt-2 list-disc space-y-1 pl-4 text-sm text-ink-muted">{acessos.map((a) => <li key={a}>{a}</li>)}</ul>}
          {meu && i.chave === "planilha" && <div className="ml-8 mt-3 space-y-2"><Textarea rows={5} aria-label="Linhas da planilha" placeholder={"NCM\tNome\tDescrição\tPreço\tMedidas\tPeso\tLink de referência"} className="font-mono text-sm" value={txt.planilha ?? ""} onChange={(e) => setTxt({ ...txt, planilha: e.target.value })} />
            <Button className="h-11 rounded-full px-6" loading={indo === "planilha"} disabled={!!indo || !t} onClick={() => enviar("planilha", { planilha: t })}>Conferir planilha</Button></div>}
          {meu && i.chave === "fotos" && <div className="ml-8 mt-3 flex flex-col gap-2 sm:flex-row sm:items-center"><input type="file" accept="image/*" multiple aria-label="Fotos dos produtos" className="min-h-11 text-sm" onChange={(e) => setFotos([...(e.target.files ?? [])])} />
            <Input type="url" aria-label="Ou o link da pasta" placeholder="ou cole o link da pasta: https://" className="h-11 sm:w-64" value={txt.fotos ?? ""} onChange={(e) => setTxt({ ...txt, fotos: e.target.value })} />
            <Button className="h-11 rounded-full px-6" loading={indo === "fotos"} disabled={!!indo || (fotos.length < 3 && !t)} onClick={() => enviar("fotos", fotos.length >= 3 ? { fotos } : { link: t })}>Enviar</Button></div>}
        </li>); })}</ul>
    </section>
  );
}
