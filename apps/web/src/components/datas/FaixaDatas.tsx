/**
 * A faixa das datas no multicalendário: traço + nome, em cima dos dias do evento, para todo mundo se organizar.
 * A superfície diz o que é (ver naturezaDe): placa escura = presencial, hachura = feriado, branco = campanha e comemorativa. O nome pode passar para os dias vizinhos; o que se cruza desce uma linha.
 */
import { useMemo } from "react";
import { NATUREZA_TXT, fimDe, horaTxt, naturezaDe, periodoCurto, type DataImportante } from "@/lib/datas";
import { diffDays, todayISO } from "@/lib/format";
import { DataPopover, IconeGrande, SUPERFICIE } from "@/components/datas/IconeData";
import { cn } from "@/lib/cn";

const VAO = 3;
export function FaixaDatas({ datas, inicio, dias, cellW, celular, canto, maxLinhas = 3 }: { datas: DataImportante[]; inicio: string; dias: number; cellW: number; celular?: boolean; canto?: React.ReactNode; maxLinhas?: number }) {
  const alto = celular ? 46 : 54, hoje = todayISO();
  const { lugares, linhas } = useMemo(() => {
    const total = dias * cellW;
    const l = datas.map((d) => {
      const i0 = Math.max(0, diffDays(inicio, d.data)), i1 = Math.min(dias, diffDays(inicio, fimDe(d)) + 1);
      if (i1 <= 0 || i0 >= dias || i1 <= i0) return null;
      // palavra comprida ("Confraternização") ganha mais espaço para não quebrar no meio
      const longa = d.titulo.split(/\s+/).some((p) => p.length > 12), minimo = celular ? (longa ? 138 : 96) : longa ? 180 : 124;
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
        {lugares.filter((x) => x.linha < linhas).map(({ d, left, largura, linha }) => <Marca key={`${d.id}-${d.data}`} d={d} passou={fimDe(d) < hoje} pequeno={celular} legenda={largura >= 180} style={{ position: "absolute", left: left + 2, width: largura - 4, top: linha * alto + VAO, height: alto - VAO }} />)}
      </div>
    </div>
  );
}

/** um evento: traço + nome; clicar abre o cartão com tudo. `legenda` = segunda linha com o que é, quando cabe */
export function Marca({ d, passou, pequeno, legenda, className, style }: { d: DataImportante; passou?: boolean; pequeno?: boolean; legenda?: boolean; className?: string; style?: React.CSSProperties }) {
  const n = naturezaDe(d), sub = legenda && !pequeno ? NATUREZA_TXT[n] : "";
  const texto = `${d.titulo} · ${periodoCurto(d)}${d.hora ? ` ${horaTxt(d)}` : ""}`;
  return (
    <DataPopover d={d} align="start">
      <button type="button" title={texto} aria-label={texto} data-marca={d.titulo}
        className={cn("flex items-center overflow-hidden rounded-lg border text-left transition-colors", pequeno ? "gap-1.5 px-2" : "gap-2.5 px-3", SUPERFICIE[n], n === "presencial" ? "hover:brightness-125" : "hover:border-ink-soft", passou && "opacity-50", className)} style={style}>
        <IconeGrande d={d} tamanho={pequeno ? 14 : 19} />
        <span className="min-w-0">
          <span className={cn("hyphens-auto break-words font-semibold leading-tight", sub ? "block truncate" : "line-clamp-2", pequeno ? "text-[11px]" : "text-[13px]")}>{d.titulo}</span>
          {sub && <span className={cn("mt-0.5 block truncate text-[11px] leading-tight", n === "presencial" ? "text-white/70" : "text-ink-muted")}>{sub}</span>}
        </span>
      </button>
    </DataPopover>
  );
}
