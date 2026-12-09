/**
 * Gravação à prova de queda (PlaceMeet): cada pedaço de 5 s do MediaRecorder vai primeiro para o IndexedDB do navegador
 * e depois sobe para o servidor, em ordem (POST /api/eventos/:id/gravacao/parte). O servidor responde até onde já tem;
 * o que subiu sai do IndexedDB. Rede caiu → os pedaços esperam no navegador e sobem quando voltar. Página recarregou →
 * o que ficou no IndexedDB sobe sozinho na próxima abertura da sala. "Parar e salvar" só finaliza depois de tudo subir.
 */
import { api } from "@/lib/api";

export interface Parte { k: string; evento: string; sessao: string; n: number; blob: Blob }
const DB = "placemeet-gravacao", STORE = "partes";

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, erro) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { const s = r.result.createObjectStore(STORE, { keyPath: "k" }); s.createIndex("evento", "evento"); };
    r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error);
  });
}
async function tx<T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await abrir();
  return new Promise((ok, erro) => {
    const t = db.transaction(STORE, modo); const req = f(t.objectStore(STORE));
    t.oncomplete = () => { ok(req ? (req as IDBRequest<T>).result : undefined); db.close(); }; t.onerror = () => { erro(t.error); db.close(); };
  });
}
export const chave = (evento: string, sessao: string, n: number) => `${evento}|${sessao}|${String(n).padStart(6, "0")}`;
/** true = guardou no IndexedDB; false = navegador sem IndexedDB (o chamador guarda na memória) */
export const guardarParte = (p: Omit<Parte, "k">) => tx("readwrite", (s) => { s.put({ ...p, k: chave(p.evento, p.sessao, p.n) }); }).then(() => true, () => false);
export const partesDoEvento = async (evento: string) => ((await tx<Parte[]>("readonly", (s) => s.index("evento").getAll(evento)).catch(() => [])) ?? []).sort((a, b) => a.k.localeCompare(b.k));
const apagar = (k: string) => tx("readwrite", (s) => { s.delete(k); }).catch(() => undefined);

/**
 * Envia, em ordem, tudo o que está guardado para o evento (de qualquer sessão). Devolve quantas partes ainda faltam.
 * `memoria` cobre o navegador sem IndexedDB (aba anônima antiga): as partes ficam só na memória, mas sobem do mesmo jeito.
 */
export async function enviarPendentes(evento: string, memoria: Parte[] = []): Promise<number> {
  const guardadas = await partesDoEvento(evento);
  const todas = [...guardadas, ...memoria.filter((m) => !guardadas.some((g) => g.k === m.k))].sort((a, b) => a.k.localeCompare(b.k));
  const porSessao = new Map<string, Parte[]>();
  for (const p of todas) porSessao.set(p.sessao, [...(porSessao.get(p.sessao) ?? []), p]);
  let faltam = todas.length;
  for (const [sessao, partes] of porSessao) {
    for (let i = 0; i < partes.length; i++) {
      const p = partes[i];
      const fd = new FormData(); fd.append("sessao", sessao); fd.append("n", String(p.n)); fd.append("arquivo", new File([p.blob], `parte-${p.n}.webm`, { type: "audio/webm" }));
      let r: { ate: number; esperado?: number };
      try { r = await api.post(`/api/eventos/${evento}/gravacao/parte`, fd); } catch { return faltam; } // sem rede: tenta de novo depois
      // tudo até r.ate já está no servidor
      for (const q of partes) if (q.n <= r.ate && !(q as any).ok) { (q as any).ok = true; faltam--; await apagar(q.k); const j = memoria.indexOf(q); if (j >= 0) memoria.splice(j, 1); }
      if (r.esperado != null && r.esperado < p.n) { // o servidor pulou um pedaço: recomeça desta sessão a partir do esperado
        const k = partes.findIndex((q) => q.n === r.esperado);
        if (k < 0) break; // pedaço perdido de vez: segue com o que tem (o servidor fica com o trecho até antes do buraco)
        i = k - 1;
      }
    }
  }
  return Math.max(0, faltam);
}

export const finalizar = (evento: string) => api.post<{ status: string; erro?: string | null; minutos: number; sessoes: number }>(`/api/eventos/${evento}/gravacao/finalizar`, {});
export const novaSessao = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
