/** Acompanhamento é uma coisa só: o cliente e o parceiro que cuida dele. Cada pessoa vê as abas que o acesso dela permite. */
import { useNavigate } from "react-router-dom";
import { permissoes as PM } from "@place2u/domain";
import { podeTela, useMe } from "@/lib/session";
import { Tabs } from "@/components/ui";

export function AbasAcompanhamento({ atual }: { atual: "/acompanhamento" | "/desenvolvimento" }) {
  const nav = useNavigate(), me = useMe().data;
  if (!me || !podeTela(me, "/acompanhamento") || !podeTela(me, "/desenvolvimento") || !PM.veTudo(me.papel, "desenvolvimento")) return null;
  return <Tabs className="mb-5" value={atual} onChange={(v) => nav(v)} items={[{ value: "/acompanhamento", label: "Clientes" }, { value: "/desenvolvimento", label: "Parceiros" }]} />;
}
