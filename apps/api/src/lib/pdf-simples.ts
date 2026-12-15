/** PDF de texto (A4, Helvetica, acentos em WinAnsi), sem biblioteca: proposta para o CRM guardar. Linhas longas quebram sozinhas. */
export interface LinhaPdf { texto: string; tamanho?: number; negrito?: boolean; espaco?: number }

const latin1 = (s: string) => Buffer.from(s.normalize("NFC").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, "-").replace(/…/g, "...").replace(/[^\x20-\xff]/g, " "), "latin1");
const esc = (b: Buffer) => b.toString("latin1").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
function quebrar(t: string, max: number): string[] {
  const out: string[] = [];
  for (const par of t.split("\n")) {
    let l = "";
    for (const w of par.split(/\s+/)) { if ((l + " " + w).trim().length > max) { if (l) out.push(l); l = w; } else l = (l + " " + w).trim(); }
    out.push(l);
  }
  return out;
}
export function pdfDeTexto(linhas: LinhaPdf[]): Buffer {
  const W = 595, H = 842, M = 56, paginas: string[][] = [[]];
  let y = H - M;
  for (const l of linhas) {
    const tam = l.tamanho ?? 10, alt = tam * 1.35, max = Math.floor((W - 2 * M) / (tam * 0.5));
    y -= l.espaco ?? 0;
    for (const t of quebrar(l.texto, max)) {
      if (y - alt < M) { paginas.push([]); y = H - M; }
      y -= alt;
      paginas.at(-1)!.push(`BT /${l.negrito ? "F2" : "F1"} ${tam} Tf ${M} ${y.toFixed(1)} Td (${esc(latin1(t))}) Tj ET`);
    }
  }
  const objs: string[] = [];
  const add = (s: string) => { objs.push(s); return objs.length; };
  const cat = add(""), pags = add(""), f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"), f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const kids: number[] = [];
  for (const p of paginas) {
    const s = p.join("\n"), c = add(`<< /Length ${Buffer.byteLength(s, "latin1")} >>\nstream\n${s}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pags} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`));
  }
  objs[cat - 1] = `<< /Type /Catalog /Pages ${pags} 0 R >>`;
  objs[pags - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  let out = "%PDF-1.4\n";
  const pos: number[] = [];
  objs.forEach((o, i) => { pos.push(Buffer.byteLength(out, "latin1")); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${pos.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root ${cat} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}
