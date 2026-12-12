/** Configurações: a central da diretoria, no formato das Configurações Master do Litoral. A lista e as permissões vêm de `menu.ts`. */
import { Link } from "react-router-dom";
import { PageHeader } from "@/components/ui";
import { CONFIGURACOES, abasDo } from "@/components/panel/menu";
import { useMe } from "@/lib/session";

export default function ConfiguracoesPage() {
  const { data: me } = useMe();
  if (!me) return null;
  return (
    <div className="page max-w-4xl py-6">
      <PageHeader title="Configurações" />
      <ul className="grid gap-3 sm:grid-cols-2">
        {abasDo(CONFIGURACOES, me).filter((a) => a.to !== "/configuracoes").map((a) => (
          <li key={a.to}><Link to={a.to} className="flex h-full min-h-[76px] items-center gap-4 rounded-xl border border-line bg-surface px-5 py-4 transition-colors hover:border-brand-300 hover:bg-brand-50">
            <a.icon className="h-6 w-6 shrink-0 text-brand-700" strokeWidth={1.75} />
            <span className="min-w-0"><span className="block font-semibold">{a.label}</span>{a.dica && <span className="mt-0.5 block text-sm text-ink-muted">{a.dica}</span>}</span>
          </Link></li>
        ))}
      </ul>
    </div>
  );
}
