const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const brl0 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
export const money = (v: number | string | null | undefined, cents = true) => (v == null || v === "" ? "—" : (cents ? brl : brl0).format(Number(v)));

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const MESES_LONGOS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export const parseDate = (d: string) => new Date(`${d}T12:00:00`);
export function dayMonth(d: string | null | undefined) {
  if (!d) return "—";
  const x = parseDate(d);
  return `${x.getDate()} ${MESES[x.getMonth()]}`;
}
export function weekday(d: string) { return DIAS[parseDate(d).getDay()]; }
export function dateRange(a: string, b: string) {
  const x = parseDate(a), y = parseDate(b);
  if (x.getMonth() === y.getMonth() && x.getFullYear() === y.getFullYear()) return `${x.getDate()}–${y.getDate()} ${MESES[y.getMonth()]}`;
  return `${dayMonth(a)} – ${dayMonth(b)}`;
}
export function fullDate(d: string | null | undefined) {
  if (!d) return "—";
  const x = parseDate(d);
  return `${DIAS[x.getDay()]}, ${x.getDate()} de ${MESES_LONGOS[x.getMonth()]} de ${x.getFullYear()}`;
}
export function dateTime(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}
export function relative(iso: string | null | undefined) {
  if (!iso) return "";
  const diff = (Date.now() - new Date(iso).getTime()) / 60000;
  if (diff < 1) return "agora";
  if (diff < 60) return `há ${Math.round(diff)} min`;
  if (diff < 1440) return `há ${Math.round(diff / 60)} h`;
  return dateTime(iso);
}
export function todayISO() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
export function addDays(d: string, n: number) {
  const t = Date.parse(`${d}T00:00:00Z`) + n * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}
export function diffDays(a: string, b: string) { return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000); }
export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
export const time = (t: string | null | undefined) => (t ? t.slice(0, 5) : "");
export function phoneBR(p: string | null | undefined) {
  const d = String(p || "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return p || "";
}
export function whatsappLink(p: string | null | undefined, text = "") {
  const d = String(p || "").replace(/\D/g, "");
  if (d.length < 10) return null;
  return `https://wa.me/${d.length <= 11 ? "55" + d : d}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
export const initials = (name: string) => name.replace(/^(Airbnb|Booking|Vrbo|Direto)\s*-\s*/i, "").split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join("") || "?";
export const cleanGuest = (name: string) => name.replace(/^(Airbnb|Booking|Vrbo|Direto)\s*-\s*/i, "");
/** Só a primeira letra maiúscula (a classe CSS "capitalize" põe maiúscula em todas as palavras: "De Novembro"). */
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
