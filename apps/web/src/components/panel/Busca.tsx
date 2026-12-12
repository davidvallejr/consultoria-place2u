/**
 * Busca do topo ("Buscar cliente ou pessoa", ⌘K): clientes, pessoas da equipe e telas do painel num lugar só.
 * Abre pelo campo do topo ou por ⌘K / Ctrl+K; Enter abre o primeiro resultado.
 */
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { api } from "@/lib/api";
import type { Me } from "@/lib/session";
import { Avatar, Dialog, Input } from "@/components/ui";
import { buscarNoMenu } from "./menu";
import { permissoes as PM } from "@place2u/domain";

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
interface Item { to: string; titulo: string; sub: string; tipo: "cliente" | "pessoa" | "tela"; foto?: string | null }

export function Busca({ me }: { me: Me }) {
  const [aberta, setAberta] = useState(false);
  const [q, setQ] = useState("");
  const nav = useNavigate();
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setAberta(true); } };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, []);
  const gestao = PM.veTudo(me.papel, "clientes");
  const clientes = useQuery({ queryKey: ["clientes"], enabled: aberta && gestao, queryFn: () => api.get<{ items: { id: string; nome: string; empresa: string | null; cnpj?: string | null }[] }>("/api/clientes") });
  const pessoas = useQuery({ queryKey: ["especialistas"], enabled: aberta && gestao, queryFn: () => api.get<{ items: { id: string; nome: string; cargo: string | null; foto_url: string | null; ativo: boolean }[] }>("/api/especialistas") });

  const itens = useMemo<Item[]>(() => {
    const t = semAcento(q.trim());
    const casa = (s: string) => !t || semAcento(s).includes(t);
    const cl = (clientes.data?.items ?? []).filter((c) => casa(`${c.empresa ?? ""} ${c.nome} ${c.cnpj ?? ""}`)).slice(0, 6)
      .map((c): Item => ({ to: `/clientes/${c.id}`, titulo: c.empresa || c.nome, sub: c.empresa ? c.nome : "Cliente", tipo: "cliente" }));
    const ps = (pessoas.data?.items ?? []).filter((p) => p.ativo && casa(`${p.nome} ${p.cargo ?? ""}`)).slice(0, 4)
      .map((p): Item => ({ to: `/especialistas/${p.id}`, titulo: p.nome, sub: p.cargo ?? "Equipe", tipo: "pessoa", foto: p.foto_url }));
    const telas = t ? buscarNoMenu(me, q).flatMap((g) => g.abas.map((a): Item => ({ to: a.to, titulo: a.label, sub: g.grupo.label, tipo: "tela" }))).slice(0, 5) : [];
    return [...cl, ...ps, ...telas];
  }, [q, clientes.data, pessoas.data, me]);
  const ir = (to: string) => { setAberta(false); setQ(""); nav(to); };

  return (
    <>
      <button type="button" onClick={() => setAberta(true)} className="hidden h-10 w-full max-w-md items-center gap-2.5 rounded-full border border-line bg-surface px-4 text-sm text-ink-soft transition hover:border-ink-soft lg:flex" aria-label="Buscar cliente ou pessoa">
        <Search className="h-4 w-4" /><span className="min-w-0 flex-1 truncate text-left">{gestao ? "Buscar cliente ou pessoa" : "Buscar tela"}</span>
        <kbd className="rounded-md bg-canvas px-1.5 py-0.5 text-[11px] font-semibold text-ink-soft">⌘K</kbd>
      </button>
      <Dialog open={aberta} onOpenChange={setAberta} size="md" title="Buscar" description={gestao ? "Clientes, pessoas da equipe e telas do painel." : "Telas do painel."}>
        <Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && itens[0]) ir(itens[0].to); }} placeholder="Nome, empresa, CNPJ ou tela" autoFocus className="mb-3" aria-label="Buscar" />
        <ul className="space-y-0.5">
          {itens.map((i) => (
            <li key={`${i.tipo}${i.to}`}>
              <button type="button" onClick={() => ir(i.to)} className="flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left hover:bg-canvas">
                {i.tipo === "tela" ? <span className="grid h-8 w-8 place-items-center rounded-full bg-canvas"><Search className="h-4 w-4 text-ink-soft" /></span> : <Avatar name={i.titulo} src={i.foto} className="h-8 w-8 text-xs" />}
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{i.titulo}</span><span className="block truncate text-xs text-ink-muted">{i.sub}</span></span>
              </button>
            </li>
          ))}
          {!itens.length && <li className="px-3 py-6 text-center text-sm text-ink-muted">{q ? "Nada encontrado. Tente o nome da empresa ou o CNPJ." : "Digite para buscar."}</li>}
        </ul>
      </Dialog>
    </>
  );
}
