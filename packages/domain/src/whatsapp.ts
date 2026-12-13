/** O que fazer quando a conexão do WhatsApp (Baileys) fecha. Regra pura: o pareamento só é apagado quando não serve mais. */
export type AoFechar = { acao: "ja" | "religar" | "parar" | "apagar"; erro: string | null };
/**
 * `pareado` = as credenciais já têm o número. Logo depois de ler o código, o WhatsApp SEMPRE fecha com 515 e espera a
 * conexão voltar com as mesmas credenciais: apagar aí faz o pareamento nunca terminar.
 */
export function aoFechar(o: { codigo: number | undefined; pareado: boolean; proposital?: boolean }): AoFechar {
  if (o.codigo === 401) return { acao: "apagar", erro: o.proposital ? null : "O número foi desconectado no celular. Conecte de novo." };
  if (o.proposital) return { acao: "parar", erro: null };
  if (o.codigo === 515) return { acao: "ja", erro: null };
  if (!o.pareado) return { acao: "apagar", erro: "O código venceu sem ser lido. Clique em Conectar número para gerar outro." };
  if (o.codigo === 440) return { acao: "parar", erro: "Este número foi aberto em outro sistema. Feche lá e conecte de novo." };
  if (o.codigo === 403) return { acao: "parar", erro: "O WhatsApp recusou este número. Abra o WhatsApp no celular e veja se há algum aviso." };
  return { acao: "religar", erro: "A conexão caiu. Tentando de novo." };
}
/** espera entre tentativas: 5 s, 10 s, 20 s… até 5 min */
export const esperaReligar = (tentativa: number) => Math.min(300_000, 5_000 * 2 ** Math.min(10, Math.max(0, tentativa)));
