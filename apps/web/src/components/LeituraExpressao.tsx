/**
 * Leitura de expressão do cliente no vídeo (só na tela do consultor): MediaPipe Face Landmarker roda no navegador sobre o
 * stream remoto e devolve "blendshapes" (sorriso, sobrancelha franzida, olhar, boca aberta). Daí sai uma leitura simples:
 * atento · sorrindo · tenso · distraído, com a linha do tempo. É heurística de rosto, não leitura de mente — soma ao termômetro da fala.
 * Também mede piscadas, lábios pressionados e a inclinação da cabeça (acenos "sim" / balanços "não") e entrega as amostras ao
 * termômetro (lib/sala-ao-vivo) — só números. Só roda com o consentimento do cliente (a sala decide).
 * ponytail: modelo e lib via CDN (jsDelivr + storage do Google); nada é gravado nem enviado ao servidor.
 */
import { useEffect, useRef, useState } from "react";
import { salaAoVivo } from "@/lib/sala-ao-vivo";

type Estado = "carregando" | "sem_rosto" | "atento" | "sorrindo" | "tenso" | "distraido" | "erro";
const TXT: Record<Estado, { t: string; cor: string }> = {
  carregando: { t: "carregando leitura…", cor: "#64748b" }, sem_rosto: { t: "sem rosto no vídeo", cor: "#64748b" }, atento: { t: "atento", cor: "#0d607d" },
  sorrindo: { t: "sorrindo · engajado", cor: "#047857" }, tenso: { t: "tenso · franzindo", cor: "#dd3c20" }, distraido: { t: "olhando para fora", cor: "#b45309" }, erro: { t: "leitura indisponível", cor: "#64748b" },
};
const CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
const MODELO = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

export function LeituraExpressao({ stream, nome }: { stream: MediaStream | null; nome: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [estado, setEstado] = useState<Estado>("carregando");
  const [historico, setHistorico] = useState<Estado[]>([]);
  const [sinais, setSinais] = useState<{ sorriso: number; tensao: number; fala: number }>({ sorriso: 0, tensao: 0, fala: 0 });
  useEffect(() => { if (video.current && video.current.srcObject !== stream) video.current.srcObject = stream; }, [stream]);
  useEffect(() => {
    let vivo = true, timer: ReturnType<typeof setInterval> | null = null, lm: any = null;
    (async () => {
      try {
        const mod: any = await import(/* @vite-ignore */ `${CDN}/vision_bundle.mjs`);
        const files = await mod.FilesetResolver.forVisionTasks(`${CDN}/wasm`);
        lm = await mod.FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODELO }, runningMode: "VIDEO", numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true });
        if (!vivo) return;
        let tick = 0, anterior: Estado = "carregando";
        timer = setInterval(() => {
          const v = video.current; if (!v || v.readyState < 2 || !v.videoWidth) return;
          const r = lm.detectForVideo(v, performance.now());
          const bs: { categoryName: string; score: number }[] = r?.faceBlendshapes?.[0]?.categories ?? [];
          const mostrar = ++tick % 5 === 0; // amostra a ~7/s (acenos e piscadas), desenha a ~1,3/s
          if (!bs.length) { salaAoVivo.rosto({ t: Date.now(), presente: false, sorriso: 0, tensao: 0, fora: false, piscando: false, labios: 0, pitch: 0, yaw: 0 }); if (mostrar) { setEstado("sem_rosto"); setHistorico((h) => [...h.slice(-59), "sem_rosto"]); } return; }
          const g = (n: string) => bs.find((b) => b.categoryName === n)?.score ?? 0;
          const sorriso = (g("mouthSmileLeft") + g("mouthSmileRight")) / 2, tensao = (g("browDownLeft") + g("browDownRight")) / 2, fala = g("jawOpen");
          const fora = Math.max(g("eyeLookOutLeft"), g("eyeLookOutRight"), g("eyeLookInLeft"), g("eyeLookInRight"), g("eyeLookDownLeft"), g("eyeLookDownRight")) > 0.6;
          const e: Estado = sorriso > 0.45 ? "sorrindo" : tensao > 0.45 ? "tenso" : fora ? "distraido" : "atento";
          // cabeça: matriz 4x4 (coluna) → pitch (acena) e yaw (balança), em graus
          const m: number[] | undefined = r?.facialTransformationMatrixes?.[0]?.data;
          const pitch = m ? (Math.atan2(m[6], m[10]) * 180) / Math.PI : 0, yaw = m ? (Math.asin(Math.max(-1, Math.min(1, -m[2]))) * 180) / Math.PI : 0;
          salaAoVivo.rosto({ t: Date.now(), presente: true, sorriso, tensao, fora, piscando: (g("eyeBlinkLeft") + g("eyeBlinkRight")) / 2 > 0.5, labios: (g("mouthPressLeft") + g("mouthPressRight")) / 2, pitch, yaw });
          if (!mostrar) return;
          if (e !== anterior && (e === "tenso" || e === "sorrindo" || e === "distraido")) salaAoVivo.marcarMomento(e === "tenso" ? "Testa franzida" : e === "sorrindo" ? "Sorriso" : "Olhar fora da tela");
          anterior = e;
          setSinais({ sorriso, tensao, fala }); setEstado(e); setHistorico((h) => [...h.slice(-59), e]);
        }, 140);
      } catch (err) { console.warn("[expressão]", err); if (vivo) setEstado("erro"); }
    })();
    return () => { vivo = false; if (timer) clearInterval(timer); try { lm?.close(); } catch { /* já fechado */ } };
  }, []);
  const n = historico.length || 1;
  const pct = (e: Estado) => Math.round((100 * historico.filter((x) => x === e).length) / n);
  return (
    <div className="rounded-2xl border border-surface/10 bg-white/5 px-3 py-2 text-xs text-white">
      <video ref={video} autoPlay playsInline muted className="hidden" />
      <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: TXT[estado].cor }} /><span className="font-semibold">{nome.split(" ")[0]}:</span><span>{TXT[estado].t}</span>
        {historico.length > 3 && <span className="ml-auto text-white/60">😊 {pct("sorrindo")}% · 😐 {pct("atento")}% · 😠 {pct("tenso")}% · 👀 {pct("distraido")}%</span>}</div>
      {historico.length > 1 && <div className="mt-1.5 flex h-2 gap-px overflow-hidden rounded-full">{historico.map((e, i) => <div key={i} className="flex-1" style={{ background: TXT[e].cor, opacity: e === "sem_rosto" ? 0.3 : 1 }} />)}</div>}
      {estado !== "carregando" && estado !== "erro" && <p className="mt-1 text-[10px] text-white/50">sorriso {Math.round(sinais.sorriso * 100)} · tensão {Math.round(sinais.tensao * 100)} · falando {sinais.fala > 0.25 ? "sim" : "não"} — leitura de rosto, não de intenção; roda só no seu navegador.</p>}
    </div>
  );
}
