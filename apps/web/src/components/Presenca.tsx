/** Ping de presença: diz ao servidor em que tela esta aba está (a cada 30s e a cada troca de tela). Sem dados pessoais além da rota. */
import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

const ABA = (() => { try { const k = "p2u_aba"; let v = sessionStorage.getItem(k); if (!v) { v = Math.random().toString(36).slice(2) + Date.now().toString(36); sessionStorage.setItem(k, v); } return v; } catch { return Math.random().toString(36).slice(2); } })();
const enviar = (rota: string, saiu = false) => {
  const corpo = JSON.stringify({ aba: ABA, rota, saiu });
  if (saiu && navigator.sendBeacon) { navigator.sendBeacon("/api/public/presenca", new Blob([corpo], { type: "application/json" })); return; }
  void fetch("/api/public/presenca", { method: "POST", headers: { "content-type": "application/json" }, body: corpo, keepalive: true, credentials: "same-origin" }).catch(() => undefined);
};

export function Presenca() {
  const loc = useLocation(); const rota = useRef(loc.pathname);
  useEffect(() => { rota.current = loc.pathname; enviar(loc.pathname); }, [loc.pathname]);
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") enviar(rota.current); }, 30_000);
    const vis = () => { if (document.visibilityState === "visible") enviar(rota.current); };
    const sai = () => enviar(rota.current, true);
    document.addEventListener("visibilitychange", vis); window.addEventListener("pagehide", sai);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); window.removeEventListener("pagehide", sai); };
  }, []);
  return null;
}
