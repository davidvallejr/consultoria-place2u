/**
 * Monta o endereço SMTP a partir dos campos do painel (servidor, porta, login e senha).
 * Porta 465 = conexão já cifrada (smtps); qualquer outra (587, 25) = smtp com STARTTLS. Login e senha vão codificados:
 * senha com @, : ou / não quebra o endereço. Sem login ou sem senha não há endereço.
 */
export function smtpUrl(c: { servidor?: string | null; porta?: string | null; usuario?: string | null; senha?: string | null }): string | null {
  const usuario = c.usuario?.trim(), senha = c.senha ?? "";
  if (!usuario || !senha) return null;
  const servidor = (c.servidor?.trim() || "").replace(/^[a-z]+:\/\//i, "").replace(/[/:].*$/, "");
  const porta = Number(c.porta?.trim() || 465);
  if (!servidor || !/^[a-z0-9.-]+$/i.test(servidor) || !Number.isInteger(porta) || porta < 1 || porta > 65535) return null;
  return `${porta === 465 ? "smtps" : "smtp"}://${encodeURIComponent(usuario)}:${encodeURIComponent(senha)}@${servidor}:${porta}`;
}
