/**
 * Ao vivo e acessos (diretoria): quem está no sistema agora e em qual tela, onde passam mais tempo e de onde entraram
 * (país/estado/cidade pela Cloudflare; "ver no mapa" abre o Google Maps no ponto).
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { api } from "@/lib/api";
import { Badge, LoadError, Select, Spinner } from "@/components/ui";

interface Online { rota: string; tela: string; publico: string; nome: string | null; cidade: string | null; regiao: string | null; ha_seg: number }
interface Tela { rota: string; tela: string; publico: string; segundos: number; visitas: number }
interface Acesso { nome: string; origem: string; pais: string | null; regiao: string | null; cidade: string | null; lat: number | null; lon: number | null; ip: string | null; em: string; cliente: boolean }
interface Regiao { regiao: string; cidade: string; n: number; lat: number | null; lon: number | null }
interface Dados { online: Online[]; porTela: { rota: string; tela: string; n: number }[]; telas: Tela[]; acessos: Acesso[]; regioes: Regiao[] }

const dur = (s: number) => s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1).replace(".", ",")} h`;
const PUB: Record<string, string> = { equipe: "Equipe", cliente: "Cliente", visitante: "Visitante" };
const ORIGEM: Record<string, string> = { login: "senha", codigo: "código", google: "Google", link_cliente: "link do cliente" };
const mapa = (lat: number | null, lon: number | null, q: string) => lat != null && lon != null ? `https://www.google.com/maps?q=${lat},${lon}` : `https://www.google.com/maps/search/${encodeURIComponent(q)}`;
const lugar = (a: { cidade: string | null; regiao: string | null; pais?: string | null }) => [a.cidade, a.regiao, a.pais].filter(Boolean).join(" · ") || "região não informada";

export default function AoVivoPage() {
  const [dias, setDias] = useState("7");
  const q = useQuery({ queryKey: ["presenca", dias], refetchInterval: 15_000, queryFn: () => api.get<Dados>(`/api/presenca?dias=${dias}`) });
  if (q.isLoading) return <div className="grid h-60 place-items-center"><Spinner /></div>;
  if (q.isError || !q.data) return <LoadError error={q.error} retry={() => void q.refetch()} />;
  const d = q.data; const maxSeg = Math.max(1, ...d.telas.map((t) => t.segundos));
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6" data-ao-vivo>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-bold">Ao vivo e acessos</h1><p className="text-sm text-ink-muted">Atualiza a cada 15 segundos. Região pelo IP (Cloudflare).</p></div>
        <Select value={dias} onChange={(e) => setDias(e.target.value)} className="w-40"><option value="1">Hoje</option><option value="7">7 dias</option><option value="30">30 dias</option></Select>
      </div>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-3xl border border-line bg-surface p-5"><p className="text-sm text-ink-muted">Online agora</p><p className="text-4xl font-bold" data-online>{d.online.length}</p>
          <p className="text-xs text-ink-muted">{["equipe", "cliente", "visitante"].map((p) => `${d.online.filter((o) => o.publico === p).length} ${PUB[p].toLowerCase()}`).join(" · ")}</p></div>
        <div className="rounded-3xl border border-line bg-surface p-5 md:col-span-2"><p className="mb-2 text-sm text-ink-muted">Em quais telas agora</p>
          {d.porTela.length === 0 ? <p className="text-sm text-ink-muted">Ninguém online.</p> : <div className="flex flex-wrap gap-2">{d.porTela.map((t) => <Badge key={t.rota}>{t.tela} · {t.n}</Badge>)}</div>}</div>
      </section>

      <section className="rounded-3xl border border-line bg-surface p-5">
        <h2 className="mb-3 font-semibold">Quem está online</h2>
        {d.online.length === 0 ? <p className="text-sm text-ink-muted">Ninguém agora.</p> : (
          <table className="w-full text-sm"><thead className="text-left text-xs text-ink-muted"><tr><th className="py-1">Pessoa</th><th>Tela</th><th>Há</th><th>De onde</th></tr></thead>
            <tbody>{d.online.map((o, i) => <tr key={i} className="border-t border-line"><td className="py-2">{o.nome ?? PUB[o.publico]} <span className="text-xs text-ink-muted">· {PUB[o.publico]}</span></td><td>{o.tela}</td><td>{dur(o.ha_seg)}</td><td className="text-ink-muted">{lugar(o)}</td></tr>)}</tbody></table>)}
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-3xl border border-line bg-surface p-5">
          <h2 className="mb-3 font-semibold">Telas com mais tempo</h2>
          {d.telas.length === 0 ? <p className="text-sm text-ink-muted">Ainda sem dados.</p> : <div className="space-y-2" data-telas>{d.telas.map((t) => (
            <div key={t.rota + t.publico}><div className="flex justify-between text-sm"><span>{t.tela} <span className="text-xs text-ink-muted">· {PUB[t.publico]}</span></span><span className="text-ink-muted">{dur(t.segundos)} · {t.visitas} visita(s)</span></div>
              <div className="mt-1 h-2 rounded-full bg-canvas"><div className="h-2 rounded-full bg-coral-600" style={{ width: `${(t.segundos / maxSeg) * 100}%` }} /></div></div>))}</div>}
        </div>
        <div className="rounded-3xl border border-line bg-surface p-5">
          <h2 className="mb-3 font-semibold">De onde entram</h2>
          {d.regioes.length === 0 ? <p className="text-sm text-ink-muted">Ainda sem acessos.</p> : <ul className="space-y-1.5 text-sm">{d.regioes.map((r, i) => (
            <li key={i} className="flex items-center justify-between"><span>{[r.cidade, r.regiao].filter(Boolean).join(" · ")}</span>
              <span className="flex items-center gap-3"><span className="text-ink-muted">{r.n} acesso(s)</span><a className="inline-flex items-center gap-1 text-coral-600 hover:underline" target="_blank" rel="noreferrer" href={mapa(r.lat, r.lon, [r.cidade, r.regiao].filter(Boolean).join(", "))}><MapPin className="h-3.5 w-3.5" />mapa</a></span></li>))}</ul>}
        </div>
      </section>

      <section className="rounded-3xl border border-line bg-surface p-5">
        <h2 className="mb-3 font-semibold">Últimos acessos</h2>
        {d.acessos.length === 0 ? <p className="text-sm text-ink-muted">Nenhum ainda.</p> : (
          <table className="w-full text-sm" data-acessos><thead className="text-left text-xs text-ink-muted"><tr><th className="py-1">Quando</th><th>Quem</th><th>Como</th><th>De onde</th><th>IP</th></tr></thead>
            <tbody>{d.acessos.map((a, i) => <tr key={i} className="border-t border-line"><td className="py-2 whitespace-nowrap">{new Date(a.em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
              <td>{a.nome} {a.cliente && <Badge>cliente</Badge>}</td><td className="text-ink-muted">{ORIGEM[a.origem] ?? a.origem}</td>
              <td><a className="hover:underline" target="_blank" rel="noreferrer" href={mapa(a.lat, a.lon, lugar(a))}>{lugar(a)}</a></td><td className="font-mono text-xs text-ink-muted">{a.ip ?? "—"}</td></tr>)}</tbody></table>)}
      </section>
    </div>
  );
}
