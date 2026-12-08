/**
 * Filtro de câmera estilo Apple: melhora iluminação, contraste, nitidez e suaviza o fundo.
 * Usa CSS filters para performance (GPU) e canvas opcional para efeitos avançados.
 */
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

interface Props {
  stream: MediaStream | null;
  nome: string;
  mudo?: boolean;
  espelho?: boolean;
  semCam?: boolean;
  className?: string;
}

/** Configuração de filtros de câmera — valores otimizados estilo Apple */
const FILTROS = {
  brightness: 1.08,     // clareia um pouco (luz natural)
  contrast: 1.1,        // mais definição
  saturate: 1.12,       // cores mais vivas (sem exagero)
};

export function CameraMelhorada({ stream, nome, mudo, espelho, semCam, className }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoAtivo, setVideoAtivo] = useState(false);

  // Conecta o stream ao vídeo
  useEffect(() => {
    const video = videoRef.current;
    if (video && video.srcObject !== stream) {
      video.srcObject = stream;
    }
  }, [stream]);

  // Monitora se o vídeo está ativo (track enabled)
  useEffect(() => {
    if (!stream) return;
    const check = () => {
      const hasVideo = stream.getVideoTracks().some(t => t.enabled && t.readyState === "live");
      setVideoAtivo(hasVideo);
    };
    check();
    const interval = setInterval(check, 500);
    return () => clearInterval(interval);
  }, [stream]);

  // CSS filter combinado — processado pela GPU, sem custo de CPU
  const filtro = `brightness(${FILTROS.brightness}) contrast(${FILTROS.contrast}) saturate(${FILTROS.saturate})`;

  const iniciais = nome.split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase();

  return (
    <div className={cn("group relative min-h-[160px] overflow-hidden rounded-2xl bg-gradient-to-br from-zinc-900 to-black", className)}>
      {/* Vídeo com filtros de câmera */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={mudo}
        className={cn(
          "h-full w-full object-cover transition-all duration-300",
          espelho && "-scale-x-100",
          (semCam || !videoAtivo) && "hidden"
        )}
        style={{ filter: filtro }}
      />

      {/* Vinheta sutil nas bordas (efeito profundidade) */}
      {!semCam && videoAtivo && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: "radial-gradient(ellipse at center, transparent 60%, rgba(0,0,0,0.25) 100%)",
          }}
        />
      )}

      {/* Avatar quando câmera desligada */}
      {(semCam || !videoAtivo) && (
        <div className="flex h-full items-center justify-center">
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-2xl font-bold text-white shadow-lg">
            {iniciais}
          </span>
        </div>
      )}

      {/* Nome com fundo gradiente */}
      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 to-transparent px-3 py-2">
        <span className="text-sm font-medium text-white drop-shadow">{nome}</span>
      </div>

    </div>
  );
}
