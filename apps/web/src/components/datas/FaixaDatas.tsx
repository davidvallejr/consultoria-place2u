/**
 * A faixa grande das datas no multicalendário: ícone grande + nome, em cima dos dias do evento, para todo mundo se organizar.
 * Evento presencial (tipo "feira") sai em cor cheia. O nome pode passar para os dias vizinhos; o que se cruza desce uma linha.
 */
import { useMemo } from "react";
import { fimDe, horaTxt, periodoCurto, type DataImportante } from "@/lib/datas";
import { diffDays, todayISO } from "@/lib/format";
import { DataPopover, IconeGrande } from "@/components/datas/IconeData";
import { cn } from "@/lib/cn";

const VAO = 3;
export function FaixaDatas({ datas, inicio, dias, cellW, celular, canto, maxLinhas = 3 }: { datas: DataImportante[]; inicio: string; dias: number; cellW: number; celular?: boolean; canto?: React.ReactNode; maxLinhas?: number }) {
  const alto = celular ? 46 : 54, hoje = todayISO();
  const { lugares, linhas } = useMemo(() => {
    const minimo = celular ? 96 : 124, total = dias * cellW;
    const l = datas.map((d) => {
      const i0 = Math.max(0, diffDays(inicio, d.data)), i1 = Math.min(dias, diffDays(inicio, fimDe(d)) + 1);
      if (i1 <= 0 || i0 >= dias || i1 <= i0) return null;
      const largura = Math.min(total, Math.max((i1 - i0) * cellW, minimo));
      const left = Math.max(0, Math.min(total - largura, ((i0 + i1) * cellW - largura) / 2));
      return { d, left, largura };
    }).filter((x): x is NonNullable<typeof x> => !!x)
      // eventos presenciais pegam a primeira linha
      .sort((a, b) => Number(b.d.tipo === "feira") - Number(a.d.tipo === "feira") || a.left - b.left);
    // a ordem não é só por posição: cada um procura a primeira linha em que não bate em ninguém
    const postos: { left: number; fim: number; linha: number }[] = [];
    const lug = l.map((x) => {
      let linha = 0; const fim = x.left + x.largura;
      while (postos.some((p) => p.linha === linha && p.left < fim && x.left < p.fim)) linha++;
      postos.push({ left: x.left, fim, linha });
      return { ...x, linha };
    });
    return { lugares: lug, linhas: Math.min(maxLinhas, Math.max(1, ...lug.map((x) => x.linha + 1))) };
  }, [datas, inicio, dias, cellW, celular, maxLinhas]);
  return (
    <div className="flex" data-faixa-datas>
      {canto}
      <div className="relative shrink-0" style={{ width: dias * cellW, height: linhas * alto + VAO }}>
        {lugares.filter((x) => x.linha < linhas).map(({ d, left, largura, linha }) => <Marca key={`${d.id}-${d.data}`} d={d} passou={fimDe(d) < hoje} pequeno={celular} style={{ position: "absolute", left: left + 2, width: largura - 4, top: linha * alto + VAO, height: alto - VAO }} />)}
      </div>
    </div>
  );
}

/** um evento: ícone grande + nome; clicar abre o cartão com tudo */
export function Marca({ d, passou, pequeno, className, style }: { d: DataImportante; passou?: boolean; pequeno?: boolean; className?: string; style?: React.CSSProperties }) {
  const presencial = d.tipo === "feira" && !d.oculta;
  const texto = `${d.titulo} · ${periodoCurto(d)}${d.hora ? ` ${horaTxt(d)}` : ""}`;
  return (
    <DataPopover d={d} align="center">
      <button type="button" title={texto} aria-label={texto} data-marca={d.titulo}
        className={cn("flex items-center justify-center gap-2 overflow-hidden rounded-xl border px-2 text-left hover:brightness-95", presencial ? "text-white" : "text-ink", passou && "opacity-50", className)}
        style={{ background: presencial ? `color-mix(in srgb, ${d.cor} 78%, #000)` : `${d.cor}1f`, borderColor: presencial ? d.cor : `${d.cor}66`, ...style }}>
        <IconeGrande d={d} tamanho={pequeno ? 20 : 26} />
        <span className={cn("line-clamp-2 min-w-0 break-words font-bold leading-tight", pequeno ? "text-[11px]" : "text-xs")}>{d.titulo}</span>
      </button>
    </DataPopover>
  );
}
