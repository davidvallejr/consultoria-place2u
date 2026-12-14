/** Como cada pessoa aparece para o cliente: foto e poucas linhas. Cada um cuida da sua; quem cuida do onboarding, de todas. */
import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { onboarding as O } from "@place2u/domain";
import { api } from "@/lib/api";
import { Avatar, Button, Dialog, Field, Textarea } from "@/components/ui";
import { Tabela } from "@/components/Tabela";
import { CONFIG, type ConfigOnboarding } from "./EditorPassos";

export function Apresentacoes({ c }: { c: ConfigOnboarding }) {
  const [id, setId] = useState<string | null>(null), pessoa = c.equipe.find((e) => e.id === id), pode = (e: O.PessoaBase) => c.pode_editar || e.id === c.eu;
  const falta = (e: O.PessoaBase) => [...(e.foto_url ? [] : ["foto"]), ...(e.apresentacao ? [] : ["apresentação"])];
  return (
    <>
      <Tabela nome="Apresentação da equipe" itens={[...c.equipe].sort((a, b) => Number(b.id === c.eu) - Number(a.id === c.eu))} chave={(e) => e.id} texto={(e) => `${e.nome} ${e.cargo ?? ""}`} placeholder="Buscar pessoa ou cargo" apagado={(e) => !pode(e)} aoAbrir={(e) => (pode(e) ? setId(e.id) : toast("Cada pessoa edita a própria apresentação."))}
        colunas={[
          { t: "Pessoa", v: (e) => <span className="flex items-center gap-3"><Avatar name={e.nome} src={e.foto_url} className="h-9 w-9 text-xs" />{e.nome}</span>, ord: (e) => e.nome },
          { t: "Cargo", a: "sm", v: (e) => e.cargo ?? "—", ord: (e) => e.cargo },
          { t: "O que o cliente lê", a: "lg", v: (e) => <span className="line-clamp-2 max-w-md">{e.apresentacao ?? <span className="text-ink-muted">Sem texto ainda</span>}</span> },
          { t: "Falta", v: (e) => falta(e).join(" e ") || "Nada", ord: (e) => falta(e).length },
        ]} />
      {pessoa && <Editar e={pessoa} onClose={() => setId(null)} />}
    </>
  );
}
function Editar({ e, onClose }: { e: O.PessoaBase; onClose: () => void }) {
  const qc = useQueryClient(), [texto, setTexto] = useState(e.apresentacao ?? ""), [foto, setFoto] = useState<File | null>(null), [previa, setPrevia] = useState(e.foto_url), campo = useRef<HTMLInputElement>(null);
  const salvar = useMutation({
    mutationFn: async () => { if (foto) { const f = new FormData(); f.append("arquivo", foto); await api.post(`/api/onboarding/pessoa/${e.id}/foto`, f); } await api.put(`/api/onboarding/pessoa/${e.id}`, { apresentacao: texto || null }); },
    onSuccess: () => { toast.success("Apresentação salva."); void qc.invalidateQueries({ queryKey: CONFIG }); onClose(); }, onError: (x) => toast.error((x as Error).message),
  });
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title={e.nome} description="É assim que o cliente conhece você no onboarding." footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={salvar.isPending} onClick={() => salvar.mutate()}>Salvar</Button></>}>
      <div className="space-y-5"><div className="flex items-center gap-5"><Avatar name={e.nome} src={previa} className="h-24 w-24 text-2xl" /><input ref={campo} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Foto" tabIndex={-1} onChange={(x) => { const f = x.target.files?.[0]; if (f) { setFoto(f); setPrevia(URL.createObjectURL(f)); } }} /><Button variant="secondary" onClick={() => campo.current?.click()}>{previa ? "Trocar a foto" : "Escolher a foto"}</Button></div>
        <Field label="Apresentação" hint={`Em que você é bom e como vai ajudar. ${texto.length} de 400 letras.`}><Textarea rows={4} maxLength={400} value={texto} onChange={(x) => setTexto(x.target.value)} /></Field></div>
    </Dialog>
  );
}
