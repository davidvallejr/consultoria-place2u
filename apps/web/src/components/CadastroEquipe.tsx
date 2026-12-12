/** Configurações › Permissões: o link único de cadastro da equipe e os pedidos esperando permissão (os mesmos do sino). */
import { toast } from "sonner";
import { Copy } from "lucide-react";
import { useAcoesAcesso, usePedidosAcesso } from "@/lib/pedidos-acesso";
import { PedidoAcesso } from "@/components/PedidoAcesso";
import { Button, Card, Input, LoadError, SectionTitle } from "@/components/ui";

export function CadastroEquipe() {
  const { q, pedidos, conferidos } = usePedidosAcesso();
  const { link, todos } = useAcoesAcesso();
  if (q.error) return <Card className="mb-6 p-5"><LoadError error={q.error} retry={() => q.refetch()} /></Card>;
  if (!q.data) return null;
  const url = q.data.link;
  return (
    <Card className="mb-6 p-5">
      {pedidos.length > 0 && (
        <div className="mb-6">
          <SectionTitle title={`${pedidos.length} esperando sua permissão`} subtitle="A senha nova só vale depois que você permite." action={conferidos > 0 && <Button size="sm" loading={todos.isPending} onClick={() => todos.mutate()}>Permitir {conferidos} com WhatsApp igual ao cadastro</Button>} />
          <ul className="divide-y divide-line">{pedidos.map((p) => <li key={p.id} className="py-3"><PedidoAcesso p={p} /></li>)}</ul>
        </div>
      )}
      <SectionTitle title="Link de cadastro da equipe" subtitle="Um link só para todos: a pessoa acha o nome, cria a senha e espera a sua permissão. A diretoria não aparece na lista." />
      {url ? (
        <div className="flex flex-wrap items-center gap-2">
          <Input readOnly value={url} aria-label="Link de cadastro" onFocus={(e) => e.target.select()} className="h-10 min-w-0 flex-1 basis-72" />
          <Button variant="outline" onClick={() => navigator.clipboard.writeText(url).then(() => toast.success("Link copiado."), () => toast.error("Não consegui copiar. Selecione o link e copie."))}><Copy className="h-4 w-4" />Copiar link</Button>
          <Button variant="ghost" loading={link.isPending} onClick={() => confirm("O link atual para de funcionar. Criar outro?") && link.mutate(true)}>Trocar</Button>
          <Button variant="ghost" disabled={link.isPending} onClick={() => confirm("Ninguém mais consegue se cadastrar por este link. Desligar?") && link.mutate(false)}>Desligar</Button>
        </div>
      ) : <Button loading={link.isPending} onClick={() => link.mutate(true)}>Criar o link</Button>}
    </Card>
  );
}
