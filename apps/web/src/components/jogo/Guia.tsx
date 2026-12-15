/**
 * David do Valle falando com o cliente. Ele é o fundador da Place2u, então só aparece na casa: nas outras consultorias
 * (white label) o mesmo texto sai sem ele.
 */
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useConsultoria } from "@/lib/consultoria";
import { Empresario, type Pose } from "./Empresario";

/** o texto vira a fala dele */
export function Guia({ pose, children, className }: { pose: Pose; children: ReactNode; className?: string }) {
  if (!useConsultoria().data?.casa) return <div className={className}>{children}</div>;
  return (
    <div className={cn("flex items-start gap-3 sm:gap-4", className)} data-guia={pose}>
      <Empresario pose={pose} rotulo className="h-[75px] w-[72px] shrink-0 sm:h-[100px] sm:w-24" />
      <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md bg-surface px-4 py-3 ring-1 ring-line"><p className="mb-0.5 text-sm font-semibold text-[var(--escola,#ff6f21)]">David do Valle</p>{children}</div>
    </div>
  );
}
/** só a reação dele, ao lado de alguma coisa */
export function Reacao({ pose, className }: { pose: Pose; className?: string }) {
  return useConsultoria().data?.casa ? <Empresario pose={pose} rotulo className={className} /> : null;
}
