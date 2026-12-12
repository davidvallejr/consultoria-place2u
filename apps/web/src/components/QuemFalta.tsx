/** Configurações › Permissões: quantos da equipe já usam o painel e quem falta entrar (primeiro quem tem mais contrato na mão). */
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy } from "lucide-react";
import { Button, Card, SectionTitle } from "@/components/ui";

interface Pessoa { id: string; nome: string; papel: string; ativo: boolean; ultimo_login: string | null; cargo: string | null; contratos: number; agenda: boolean }

export function QuemFalta({ usuarios }: { usuarios: Pessoa[] }) {
  const qc = useQueryClient();
  const equipe = usuarios.filter((u) => u.ativo && u.papel !== "admin" && u.papel !== "prestador");
  const falta = equipe.filter((u) => !u.ultimo_login).sort((a, b) => b.contratos - a.contratos || a.nome.localeCompare(b.nome));
  if (!falta.length) return null;
  const contratos = falta.reduce((s, u) => s + u.contratos, 0), agenda = equipe.filter((u) => u.agenda).length;
  const copiar = () => {
    const link = qc.getQueryData<{ link: string | null }>(["cadastro-equipe-admin"])?.link;
    if (!link) return toast.error("Crie o link de cadastro primeiro.");
    void navigator.clipboard.writeText(`Pessoal, falta criar o acesso ao painel: ${falta.map((u) => u.nome).join(", ")}.\n\nÉ rápido: abra o link, escolha o seu nome e crie a senha. Assim que o acesso for liberado, o painel mostra o passo a passo.\n${link}`)
      .then(() => toast.success("Mensagem copiada."), () => toast.error("Não consegui copiar."));
  };
  return (
    <Card className="mb-6 p-5">
      <SectionTitle title={`${equipe.length - falta.length} de ${equipe.length} já entraram no painel`} subtitle={`${contratos ? `${contratos} contrato(s) ativo(s) estão com quem ainda não entrou. ` : ""}${agenda} de ${equipe.length} trouxeram a própria agenda.`}
        action={<Button variant="outline" onClick={copiar}><Copy className="h-4 w-4" />Copiar mensagem para o grupo</Button>} />
      <details>
        <summary className="cursor-pointer text-sm font-semibold">Ver quem falta ({falta.length})</summary>
        <ul className="mt-2 grid gap-x-6 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {falta.map((u) => <li key={u.id} className="flex items-baseline gap-2 py-1"><span className="min-w-0 truncate font-medium">{u.nome}</span><span className="shrink-0 text-xs text-ink-muted">{u.contratos ? `${u.contratos} contrato(s)` : u.cargo}</span></li>)}
        </ul>
      </details>
    </Card>
  );
}
