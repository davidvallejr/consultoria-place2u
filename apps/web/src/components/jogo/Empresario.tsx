/**
 * O Empresário: o guia do cliente, desenhado a partir do fundador da Place2u. Cabelo curto com degradê e topete, olhos claros,
 * rosto sem barba, porte forte, camiseta preta, aliança, cruz no punho esquerdo e a ponta da tatuagem tribal sob a manga
 * direita. Uma pose para cada momento do cliente: explica, pensa, aprova, reprova, comemora e sente a dor do problema.
 * Não depende de mais nada do site, de propósito: dá para desenhar fora dele (folha de poses, e-mail, roteiro de vídeo).
 */
import { useId, type ReactNode } from "react";

export const POSES = {
  bracos: "de braços cruzados, confiante", pensa: "pensando, com o punho no queixo", explica: "explicando, com o dedo para cima", joia: "fazendo sinal de positivo",
  dois: "com os dois polegares para cima", nao: "fazendo sinal de negativo", vitoria: "comemorando com o punho erguido", desespero: "com as mãos na cabeça", cabisbaixo: "de cabeça baixa",
} as const;
export type Pose = keyof typeof POSES;

const PELE = "#e8b792", SOMBRA = "#cb8f68", UNHA = "#f6dcc8", CABELO = "#241812", MECHA = "#513b2e", IRIS = "#7b8a52", TINTA = "#141d29";
const TEE = "#17181c", DOBRA = "#32343d", BOCA = "#5b211f", LABIO = "#8f443b", LINGUA = "#d46a66", OURO = "#e2b23f", TATU = "#222a36", ESCOLA = "var(--escola, #ff6f21)";

type P = readonly [number, number];
const n1 = (v: number) => Math.round(v * 10) / 10;
const mix = (a: P, b: P, t: number): P => [n1(a[0] + (b[0] - a[0]) * t), n1(a[1] + (b[1] - a[1]) * t)];
/** ombro direito (à esquerda de quem olha) e ombro esquerdo */
const OD: P = [60, 157], OE: P = [180, 157];

/** braço em três pontos: ombro, cotovelo e punho. A manga cobre a parte de cima; `tribal` deixa a ponta da tatuagem aparecer sob ela. */
function Braco({ o, c, p, manga = 0.56, tribal }: { o: P; c: P; p: P; manga?: number; tribal?: number }) {
  const fim = mix(o, c, manga), rad = Math.atan2(c[1] - o[1], c[0] - o[0]), nx = n1(-Math.sin(rad) * 17.5), ny = n1(Math.cos(rad) * 17.5);
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={`M${o}L${c}`} stroke={SOMBRA} strokeWidth="31.4" /><path d={`M${c}L${p}`} stroke={SOMBRA} strokeWidth="27.4" />
      <path d={`M${o}L${c}`} stroke={PELE} strokeWidth="29" /><path d={`M${c}L${p}`} stroke={PELE} strokeWidth="25" />
      {tribal && <path transform={`translate(${mix(o, c, manga + 0.07)}) rotate(${n1((rad * 180) / Math.PI - 90)}) scale(${tribal})`} fill={TATU} stroke="none"
        d="M-11 -8C-4 -6 -1 0 0 12C1 0 5 -6 11 -8C9 3 5 11 0 18C-5 11 -9 3 -11 -8ZM-13 3C-9 5 -7 9 -6 14C-10 12 -13 8 -13 3ZM13 3C9 5 7 9 6 14C10 12 13 8 13 3Z" />}
      <circle cx={o[0]} cy={o[1]} r="17.5" fill={TEE} /><path d={`M${o}L${fim}`} stroke={TEE} strokeWidth="35" strokeLinecap="butt" />
      <path d={`M${n1(fim[0] + nx)} ${n1(fim[1] + ny)}L${n1(fim[0] - nx)} ${n1(fim[1] - ny)}`} stroke={DOBRA} strokeWidth="2.4" />
    </g>
  );
}
const SOLTO_E = <Braco o={OE} c={[197, 214]} p={[192, 268]} />;

const MAO = { fill: PELE, stroke: SOMBRA, strokeWidth: 1.1 } as const;
/** punho fechado visto de frente. Com `polegar`, é o sinal de positivo ou de negativo; `anel` é a aliança, na mão esquerda. */
function Punho({ em, gira = 0, espelha, polegar, anel }: { em: P; gira?: number; espelha?: boolean; polegar?: "cima" | "baixo"; anel?: boolean }) {
  const k = polegar ? 1.18 : 1;
  return (
    <g transform={`translate(${em}) rotate(${gira}) scale(${espelha ? -k : k} ${polegar === "baixo" ? -k : k})`}>
      {polegar && <><rect x="-10" y="-37" width="14" height="31" rx="7" {...MAO} /><rect x="-6.5" y="-34.5" width="7" height="7.5" rx="3.2" fill={UNHA} opacity=".65" /></>}
      <rect x="-15" y="-13" width="30" height="28" rx="9.5" {...MAO} />
      {polegar ? <path d="M-13 -5.5H13M-14 1.5H14M-13 8.5H13" stroke={SOMBRA} strokeWidth="1.5" strokeLinecap="round" />
        : <><path d="M-7.5 -12V-3M0 -13V-3M7.5 -12V-3" stroke={SOMBRA} strokeWidth="1.5" strokeLinecap="round" /><rect x="-15" y="-1" width="23" height="10.5" rx="5.2" {...MAO} /></>}
      {anel && (polegar ? <rect x="-3" y="2.3" width="3.4" height="5.5" rx="1" fill={OURO} /> : <rect x="3.8" y="-9.6" width="7.4" height="3" rx="1" fill={OURO} />)}
    </g>
  );
}
const Aponta = ({ em }: { em: P }) => (
  <g transform={`translate(${em})`}>
    <rect x="-4.5" y="-41" width="11" height="34" rx="5.5" {...MAO} />
    <rect x="-14" y="-12" width="28" height="26" rx="9" {...MAO} /><path d="M2.5 -3V9M9 -4V8" stroke={SOMBRA} strokeWidth="1.5" strokeLinecap="round" />
    <rect x="-15.5" y="-2" width="19" height="10.5" rx="5.2" {...MAO} />
  </g>
);
/** mão aberta agarrando o cabelo */
const NaCabeca = ({ em, gira, anel }: { em: P; gira: number; anel?: boolean }) => (
  <g transform={`translate(${em}) rotate(${gira})`}>
    {[0, 1, 2, 3].map((i) => <rect key={i} x={n1(-12.4 + i * 6.3)} y={n1(-23 + Math.abs(1.5 - i) * 2)} width="5.6" height="18" rx="2.8" {...MAO} />)}
    <rect x="-13" y="-9" width="26" height="21" rx="8" {...MAO} />
    {anel && <rect x="-6.1" y="-10.5" width="5.6" height="2.8" fill={OURO} />}
  </g>
);
/** os quatro dedos de uma mão apoiada no outro braço */
const Dedos = ({ em, gira = 0 }: { em: P; gira?: number }) => (
  <g transform={`translate(${em}) rotate(${gira})`}>{[0, 1, 2, 3].map((i) => <rect key={i} x={n1(i * 5.9)} y={Math.abs(1.5 - i)} width="5.3" height="14" rx="2.65" {...MAO} />)}</g>
);

const SOBR = {
  normal: ["M97 72.5Q104 69 113 71.5", "M127 71.5Q136 69 143 72.5"], erguida: ["M97 72.5Q104 69 113 71.5", "M127 68.5Q136 64.5 143 69"],
  alta: ["M97 69.5Q104 65 113 68", "M127 68Q136 65 143 69.5"], franzida: ["M97 68.5L113 73.5", "M127 73.5L143 68.5"],
  triste: ["M97 73Q105 68.5 113 68", "M127 68Q135 68.5 143 73"], grito: ["M96 66Q104 60.5 112 65", "M128 65Q136 60.5 144 66"],
} as const;
interface Cara { sobr: keyof typeof SOBR; olhos: "normal" | "riso" | "bravo" | "baixos" | "arregalados"; boca: "sorriso" | "dentes" | "aberta" | "fala" | "reta" | "brava" | "grito"; /** para onde olha, em unidades do desenho */ olhar?: P }

function olho(cx: number, l: -1 | 1, tipo: Cara["olhos"], [dx, dy]: P) {
  if (tipo === "baixos") return <path key={cx} d={`M${cx - 6} 78.5Q${cx} 83 ${cx + 6} 78.5`} stroke={TINTA} strokeWidth="1.7" fill="none" strokeLinecap="round" />;
  const ry = tipo === "arregalados" ? 5.6 : tipo === "riso" ? 3 : tipo === "bravo" ? 2.8 : 3.5, r = tipo === "arregalados" ? 2.7 : Math.min(3.2, ry - 0.1), rx = tipo === "arregalados" ? 6.8 : 6.2;
  return (
    <g key={cx}>
      <ellipse cx={cx} cy="79.5" rx={rx} ry={ry} fill="#fff" /><circle cx={cx + dx} cy={79.5 + dy} r={r} fill={IRIS} /><circle cx={cx + dx} cy={79.5 + dy} r={tipo === "arregalados" ? 1.2 : 1.5} fill="#1a1712" /><circle cx={cx + dx + 1} cy={78.5 + dy} r=".8" fill="#fff" />
      <path d={tipo === "bravo" ? `M${cx - 6.6} ${l < 0 ? 77.2 : 79.6}L${cx + 6.6} ${l < 0 ? 79.6 : 77.2}` : `M${cx - rx - 0.4} 79Q${cx} ${n1(78.2 - ry * 1.15)} ${cx + rx + 0.4} 79`} stroke={TINTA} strokeWidth="1.5" fill="none" strokeLinecap="round" />
      {tipo === "riso" && <path d={`M${cx - 5.5} 82.4Q${cx} 80.4 ${cx + 5.5} 82.4`} stroke={SOMBRA} strokeWidth="1.3" fill="none" strokeLinecap="round" />}
    </g>
  );
}
function Boca({ tipo }: { tipo: Cara["boca"] }) {
  const linha = (d: string) => <path d={d} stroke={LABIO} strokeWidth="2.1" fill="none" strokeLinecap="round" />;
  switch (tipo) {
    case "sorriso": return linha("M110 104Q120 110 130 103.5");
    case "reta": return linha("M113 105.5Q120 104.5 127 105.5");
    case "brava": return linha("M111 107.5Q120 102 129 107.5");
    case "fala": return <><path d="M114 103Q120 101 126 103Q127 110 120 110.5Q113 110 114 103Z" fill={BOCA} /><path d="M115.2 103.3Q120 101.9 124.8 103.3L124.4 105.4H115.6Z" fill="#fff" /></>;
    case "dentes": return <><path d="M108 101.5Q120 104.5 132 101.5Q131 113 120 113.5Q109 113 108 101.5Z" fill={BOCA} /><path d="M110 102.6Q120 105.4 130 102.6L129.2 107.2Q120 109.2 110.8 107.2Z" fill="#fff" /></>;
    case "aberta": return <><path d="M107 100.5Q120 103.5 133 100.5Q132 116.5 120 117Q108 116.5 107 100.5Z" fill={BOCA} /><path d="M109 101.6Q120 104.6 131 101.6L130.2 107Q120 109.2 109.8 107Z" fill="#fff" /><path d="M113 113.5Q120 109.5 127 113.5Q124 116.5 120 116.5Q116 116.5 113 113.5Z" fill={LINGUA} /></>;
    case "grito": return <><path d="M108 101Q120 98.5 132 101Q135 119 120 121Q105 119 108 101Z" fill={BOCA} /><path d="M110.5 101.6Q120 99.4 129.5 101.6L129 105.6Q120 103.8 111 105.6Z" fill="#fff" /><path d="M112 116Q120 113.8 128 116L127 118.4Q120 119.6 113 118.4Z" fill="#fff" /><path d="M113.5 113Q120 108.5 126.5 113Q126 115.5 120 115Q114 115.5 113.5 113Z" fill={LINGUA} /></>;
  }
}
function Cabeca({ cara }: { cara: Cara }) {
  // o queixo desce quando a boca abre
  const q = cara.boca === "grito" ? 7 : cara.boca === "aberta" ? 3 : 0, olhar = cara.olhar ?? [0, 0], riso = cara.boca === "dentes" || cara.boca === "aberta";
  return (
    <>
      <path d="M89 75C83 72 81 80 83 86.5C84.5 91.5 88 92.5 90 90.5ZM151 75C157 72 159 80 157 86.5C155.5 91.5 152 92.5 150 90.5Z" fill={PELE} stroke={SOMBRA} strokeWidth="1.1" />
      <path d={`M89 76C89 52 101 44 120 44C139 44 151 52 151 76V${91 + q * 0.4}C151 ${104 + q * 0.7} 142 ${114 + q} 129 ${118 + q}Q120 ${120.5 + q} 111 ${118 + q}C98 ${114 + q} 89 ${104 + q * 0.7} 89 ${91 + q * 0.4}Z`} fill={PELE} />
      <path d={`M89 76C89 60 95 52 103 48C96 62 95 ${98 + q * 0.6} 109 ${117.3 + q}C97 ${113 + q} 89 ${104 + q * 0.7} 89 ${91 + q * 0.4}Z`} fill={SOMBRA} opacity=".4" />
      {/* degradê nas laterais e topete */}
      <path d="M90.5 64.5C92.6 60 94.5 56.5 97 54.5V75C94.5 76.5 90.5 73 90.5 64.5ZM149.5 64.5C148.5 60 146.4 55.5 144 52V75C146.5 76.5 149.5 73 149.5 64.5Z" fill={CABELO} opacity=".42" />
      <path d="M89 66C85.5 47 91 33 103 27.5C108 24.5 116 23.5 122 24C128 23 137 25 143 30C151.5 37 154.5 48 151 66L149.5 64.5C148.5 60 146.4 55.5 144 52L143 55.5C141 51 137.5 48.5 133 48.5L133 53C129.5 49 125 47 120.5 47.5L121 52C117 48 112 47.5 107.5 49.5L109 54C105 51.5 100.5 52 97 54.5C94.5 56.5 92.6 60 90.5 64.5Z" fill={CABELO} />
      <path d="M98 42C101 35 108 30.5 116 30M110 43.5C114 37.5 121 34.5 129 35M125 44.5C129 40 135 39 141 42" stroke={MECHA} strokeWidth="2.2" fill="none" strokeLinecap="round" opacity=".8" />
      {SOBR[cara.sobr].map((d) => <path key={d} d={d} stroke={CABELO} strokeWidth="3.5" fill="none" strokeLinecap="round" />)}
      {olho(105, -1, cara.olhos, olhar)}{olho(135, 1, cara.olhos, olhar)}
      <path d="M121 82L118 95.5Q120.5 98 124 96.8" stroke={SOMBRA} strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      {riso && <path d="M104.5 98.5Q102.5 103.5 105 109M135.5 98.5Q137.5 103.5 135 109" stroke={SOMBRA} strokeWidth="1.3" fill="none" strokeLinecap="round" />}
      <Boca tipo={cara.boca} />
    </>
  );
}

/** cada pose: o rosto, o quanto a cabeça inclina e os braços, atrás (`meio`) ou na frente da cabeça */
function partes(pose: Pose): { gira?: number; desce?: number; cara: Cara; meio?: ReactNode; frente?: ReactNode } {
  switch (pose) {
    case "bracos": case "cabisbaixo": {
      const meio = <><Braco o={OD} c={[47, 214]} p={[166, 202]} tribal={1} /><Braco o={OE} c={[193, 214]} p={[88, 230]} /><Dedos em={[60, 217]} /></>;
      return pose === "bracos" ? { cara: { sobr: "erguida", olhos: "normal", boca: "sorriso" }, meio } : { gira: 9, desce: 4, cara: { sobr: "triste", olhos: "baixos", boca: "reta" }, meio };
    }
    case "pensa": return { gira: 4, cara: { sobr: "normal", olhos: "normal", boca: "sorriso", olhar: [1.8, -0.6] },
      frente: <><Braco o={OD} c={[47, 212]} p={[152, 229]} tribal={1} /><Braco o={OE} c={[172, 228]} p={[143, 148]} /><Dedos em={[150, 222]} gira={8} /><Punho em={[138, 130]} gira={-14} anel /></> };
    case "explica": return { cara: { sobr: "alta", olhos: "normal", boca: "fala" }, meio: SOLTO_E, frente: <><Braco o={OD} c={[36, 210]} p={[45, 144]} tribal={1} /><Aponta em={[46, 128]} /></> };
    case "joia": return { cara: { sobr: "alta", olhos: "riso", boca: "dentes" }, meio: SOLTO_E, frente: <><Braco o={OD} c={[38, 208]} p={[60, 188]} tribal={1} /><Punho em={[66, 176]} polegar="cima" /></> };
    case "dois": return { cara: { sobr: "alta", olhos: "riso", boca: "aberta" },
      frente: <><Braco o={OD} c={[38, 208]} p={[60, 188]} tribal={1} /><Punho em={[66, 176]} polegar="cima" /><Braco o={OE} c={[202, 208]} p={[180, 188]} /><Punho em={[174, 176]} polegar="cima" espelha anel /></> };
    case "nao": return { gira: -3, cara: { sobr: "franzida", olhos: "bravo", boca: "brava" }, meio: SOLTO_E, frente: <><Braco o={OD} c={[34, 202]} p={[58, 186]} tribal={1} /><Punho em={[66, 180]} polegar="baixo" /></> };
    case "vitoria": return { gira: -10, cara: { sobr: "alta", olhos: "riso", boca: "aberta", olhar: [-1.5, -1] },
      meio: <><Braco o={OE} c={[201, 208]} p={[180, 187]} /><Punho em={[174, 177]} espelha anel /></>, frente: <><Braco o={OD} c={[38, 98]} p={[46, 48]} manga={0.5} tribal={1.25} /><Punho em={[47, 32]} /></> };
    case "desespero": return { cara: { sobr: "grito", olhos: "arregalados", boca: "grito" },
      frente: <><Braco o={OD} c={[20, 106]} p={[76, 60]} manga={0.5} tribal={1.1} /><NaCabeca em={[90, 50]} gira={52} /><Braco o={OE} c={[220, 106]} p={[164, 60]} manga={0.5} />
        <path d="M-3.2 0H3.2M0 -3.2V3.2" transform="translate(178 72) rotate(-39)" stroke={TATU} strokeWidth="1.5" strokeLinecap="round" /><NaCabeca em={[150, 50]} gira={-52} anel /></> };
  }
}

export function Empresario({ pose = "bracos", className, rotulo }: { pose?: Pose; className?: string; /** descreve a imagem para quem usa leitor de tela */ rotulo?: boolean }) {
  const uid = useId().replace(/:/g, ""), x = partes(pose);
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 250" className={className} role={rotulo ? "img" : undefined} aria-label={rotulo ? `O Empresário ${POSES[pose]}` : undefined} aria-hidden={rotulo ? undefined : true} data-empresario={pose}>
      <defs><clipPath id={`e${uid}`}><rect width="240" height="250" rx="30" /></clipPath></defs>
      <g clipPath={`url(#e${uid})`}>
        <rect width="240" height="250" fill={ESCOLA} /><circle cx="120" cy="118" r="104" fill="#fff" opacity=".13" />
        {/* camiseta preta, ombros largos */}
        <path d="M95 126C83 132 66 137 54 144C46 149 44 160 47 172L60 250H180L193 172C196 160 194 149 186 144C174 137 157 132 145 126C137 135 103 135 95 126Z" fill={TEE} />
        <path d="M101 102V128C108 138 132 138 139 128V102Z" fill={PELE} /><path d="M101 102V112C110 125 130 125 139 112V102Z" fill={SOMBRA} />
        <path d="M95 126C103 138 137 138 145 126" stroke={DOBRA} strokeWidth="4" fill="none" strokeLinecap="round" />
        {x.meio}
        <g transform={`rotate(${x.gira ?? 0} 120 124) translate(0 ${x.desce ?? 0})`}><Cabeca cara={x.cara} /></g>
        {x.frente}
      </g>
    </svg>
  );
}
