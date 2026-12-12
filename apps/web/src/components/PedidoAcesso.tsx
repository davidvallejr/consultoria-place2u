/** Um pedido de acesso com Permitir e Recusar: no sino, na lista de pedidos e na linha da pessoa em Permissões. */
import { useState } from "react";
import { tiposUsuario as TU } from "@place2u/domain";
import { useAcoesAcesso, type Pedido } from "@/lib/pedidos-acesso";
import { Badge, Button, Select } from "@/components/ui";
import { cn } from "@/lib/cn";

const ATENCAO = "bg-amber-500/15 text-amber-700 ring-amber-500/30 dark:text-amber-300";
const OK = "bg-emerald-500/15 text-emerald-600 ring-emerald-500/30 dark:text-emerald-300";
const WHATS = { confere: "WhatsApp igual ao cadastro", diferente: "WhatsApp diferente do cadastro", sem_cadastro: "Sem WhatsApp no cadastro" };

export function PedidoAcesso({ p, estreito, semNome }: { p: Pedido; /** no sino: botões embaixo */ estreito?: boolean; semNome?: boolean }) {
  const { decidir } = useAcoesAcesso();
  const [tipo, setTipo] = useState("");
  const duvida = !p.usuario_id ? null : p.repetido ? "Há mais de um pedido diferente para este nome." : p.whatsapp === "diferente" ? "O WhatsApp informado é diferente do cadastro." : p.whatsapp === "sem_cadastro" ? "Não há WhatsApp no cadastro para comparar." : null;
  const permitir = () => { if (!duvida || confirm(`${duvida}\n\nPermitir a entrada de ${p.nome} com ${p.email} e ${p.telefone}?`)) decidir.mutate({ p, permitir: true, tipo }); };
  return (
    <div className={cn("flex gap-3", estreito ? "flex-col" : "flex-wrap items-center")}>
      <div className={cn("min-w-0 space-y-1", !estreito && "flex-1 basis-72")}>
        {!semNome && <div className="text-sm font-semibold">{p.nome}{p.cargo && <span className="font-normal text-ink-muted"> · {p.cargo}</span>}</div>}
        <div className="break-words text-xs text-ink-muted">{semNome && "Pediu acesso: "}{p.telefone} · {p.email}{p.email_atual && p.email_atual.toLowerCase() !== p.email && ` (hoje: ${p.email_atual})`}</div>
        <div className="flex flex-wrap gap-1.5">
          {!p.usuario_id ? <Badge tone={ATENCAO}>Não estava na lista</Badge> : <Badge tone={p.whatsapp === "confere" ? OK : ATENCAO}>{WHATS[p.whatsapp]}</Badge>}
          {p.repetido && <Badge tone={ATENCAO}>Mais de um pedido para este nome</Badge>}
          {p.ja_tem_senha && !estreito && <Badge>Troca a senha atual</Badge>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!p.usuario_id && <Select value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label={`Tipo de usuário de ${p.nome}`} className="h-9 w-52 text-sm"><option value="">Escolha o tipo</option>{TU.TIPOS_USUARIO.filter((t) => t.papel === "especialista").map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</Select>}
        <Button size="sm" loading={decidir.isPending && decidir.variables?.permitir} disabled={decidir.isPending || (!p.usuario_id && !tipo)} onClick={permitir} aria-label={`Permitir a entrada de ${p.nome}`}>Permitir</Button>
        <Button size="sm" variant="ghost" disabled={decidir.isPending} onClick={() => confirm(`Recusar o pedido de ${p.nome}?`) && decidir.mutate({ p, permitir: false })} aria-label={`Recusar o pedido de ${p.nome}`}>Recusar</Button>
      </div>
    </div>
  );
}
