/**
 * O dia lá fora, atrás do cabeçalho do Início: a luz do horário e, se a gestão escolheu a cidade, o tempo de agora.
 * Só formas em CSS com movimento lento (nada de vídeo). Com "reduzir movimento", a cena fica parada.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { clima as C } from "@place2u/domain";
import { api } from "@/lib/api";
import { Button, Dialog, Field, Select } from "@/components/ui";

interface Clima { cidade: string | null; cidade_id: string | null; tempo: C.Tempo | null; edita: boolean; cidades?: { id: string; nome: string }[] }
export const useClima = () => useQuery({ queryKey: ["clima"], queryFn: () => api.get<Clima>("/api/clima"), staleTime: 15 * 60_000, refetchInterval: 30 * 60_000, retry: false });

type Luz = "amanhecer" | "dia" | "entardecer" | "noite";
const luzDe = (h: number): Luz => (h >= 5 && h < 8 ? "amanhecer" : h >= 8 && h < 17 ? "dia" : h >= 17 && h < 19 ? "entardecer" : "noite");
/** posições fixas: a cena não muda a cada visita à tela */
const GOTAS = Array.from({ length: 26 }, (_, i) => ({ left: `${(i * 37) % 100}%`, delay: `${-((i * 0.37) % 1.6)}s`, dur: `${1.1 + ((i * 7) % 5) / 10}s` }));
const ESTRELAS = Array.from({ length: 22 }, (_, i) => ({ left: `${(i * 43 + 7) % 100}%`, top: `${(i * 29) % 62}%`, t: 1 + (i % 3) * 0.5 }));
const Nuvem = ({ c }: { c: string }) => <svg viewBox="0 0 200 80" className={`cena-nuvem ${c}`}><path d="M28 78a24 24 0 0 1-2-48 34 34 0 0 1 64-12 28 28 0 0 1 43 14 23 23 0 0 1 39 10 18 18 0 0 1-2 36z" fill="currentColor" /></svg>;

export function CenaDoDia({ tempo, hora = new Date().getHours() }: { tempo: C.Tempo | null | undefined; hora?: number }) {
  const luz = luzDe(hora), ceu = tempo?.ceu ?? "limpo", molha = ceu === "chuva" || ceu === "tempestade", fechado = molha || ceu === "nublado" || ceu === "neblina";
  return (
    <div aria-hidden data-cena={`${luz} ${ceu}`} className={`cena cena-${luz} ${fechado ? "cena-fechado" : ""}`}>
      {luz === "noite" && !fechado && ESTRELAS.map((e, i) => <i key={i} className="cena-estrela" style={{ left: e.left, top: e.top, width: e.t, height: e.t }} />)}
      {!fechado && <i className={luz === "noite" ? "cena-lua" : "cena-sol"} />}
      {ceu !== "limpo" && ceu !== "neblina" && <><Nuvem c="cena-n1" /><Nuvem c="cena-n2" />{fechado && <Nuvem c="cena-n3" />}</>}
      {ceu === "neblina" && <><i className="cena-neblina" /><i className="cena-neblina cena-neblina-2" /></>}
      {molha && GOTAS.slice(0, ceu === "chuva" ? 18 : 26).map((g, i) => <i key={i} className="cena-gota" style={{ left: g.left, animationDelay: g.delay, animationDuration: g.dur }} />)}
      {ceu === "tempestade" && <svg viewBox="0 0 24 40" className="cena-raio"><path d="M14 0 2 22h8L7 40 22 15h-9z" fill="currentColor" /></svg>}
    </div>
  );
}

/** "27°, sol entre nuvens em Santos. Máxima de 30°, chuva a partir das 16h." A gestão toca para trocar a cidade. */
export function TempoAgora({ q }: { q: Clima | undefined }) {
  const [abrir, setAbrir] = useState(false), [id, setId] = useState(""), qc = useQueryClient();
  const salvar = useMutation({ mutationFn: (cidade: string | null) => api.put("/api/clima", { cidade }), onSuccess: () => { setAbrir(false); void qc.invalidateQueries({ queryKey: ["clima"] }); toast.success("Cidade salva. O Início de todos mostra o tempo de lá."); }, onError: (e) => toast.error((e as Error).message) });
  if (!q) return null;
  const t = q.tempo, abre = () => { setId(q.cidade_id ?? ""); setAbrir(true); };
  const frase = t && `${t.agora}°, ${t.texto} em ${q.cidade!.split(",")[0]}. ${t.chuva_as ? `Chuva a partir das ${t.chuva_as}, máxima` : "Máxima"} de ${t.max}°.`;
  return (
    <>
      {frase && <span className="text-sm text-ink-muted" title="Previsão: MET Norway">{q.edita ? <button type="button" onClick={abre} className="text-left hover:text-ink hover:underline">{frase}</button> : frase}</span>}
      {!t && q.edita && <button type="button" onClick={abre} className="text-sm text-ink-muted underline hover:text-ink">{q.cidade ? `Sem previsão de ${q.cidade.split(",")[0]} agora` : "Mostrar o tempo da sua cidade"}</button>}
      {abrir && <Dialog open onOpenChange={setAbrir} size="sm" title="Tempo no Início" footer={<>{q.cidade && <Button variant="ghost" onClick={() => salvar.mutate(null)}>Não mostrar</Button>}<Button loading={salvar.isPending} disabled={!id} onClick={() => salvar.mutate(id)}>Salvar cidade</Button></>}>
        <Field label="Cidade da equipe" hint="O Início de todos mostra o tempo desta cidade. A previsão vem do MET Norway."><Select value={id} onChange={(e) => setId(e.target.value)}><option value="">Escolha a cidade</option>{q.cidades?.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</Select></Field>
      </Dialog>}
    </>
  );
}
