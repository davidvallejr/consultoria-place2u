import type { Config } from "tailwindcss";
import colors from "tailwindcss/colors";
import plugin from "tailwindcss/plugin";

type Escala = Record<string, string>;
const SHADES = ["50", "100", "200", "300", "400", "500", "600", "700", "800", "900", "950"];
const SAND = ["50", "100", "200", "300", "400", "500"];
const CORAL = ["50", "100", "200", "500", "600", "700", "900", "950"];
const v = (nome: string) => `rgb(var(--c-${nome}) / <alpha-value>)`;
const escala = (nome: string, shades = SHADES) => Object.fromEntries(shades.map((s) => [s, v(`${nome}-${s}`)]));
const rgb = (hex: string) => { const h = hex.replace("#", ""); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(" "); };
/** no claro as tintas se espelham: 950 (fundo escuro) ↔ 50 (fundo claro), 300 (texto claro) ↔ 700 (texto escuro) */
const espelho = (e: Escala): Escala => Object.fromEntries(SHADES.map((s) => [s, e[String(1000 - Number(s) === 0 ? 50 : 1000 - Number(s))] ?? e[s]!]));
const vars = (nome: string, e: Escala) => Object.fromEntries(Object.entries(e).map(([s, hex]) => [`--c-${nome}-${s}`, rgb(hex)]));

/** Tema escuro (padrão) e claro: mesmos nomes de classe, só as variáveis mudam. */
const TEMAS = {
  escuro: {
    brand: { 50: "#2a1a10", 100: "#3b2214", 200: "#52301b", 300: "#7a3f1a", 400: "#a53a00", 500: "#c24400", 600: "#ed5300", 700: "#ff6f21", 800: "#ff8b4d", 900: "#ffb68f", 950: "#ffd4bd" },
    sand: { 50: "#1c1a17", 100: "#2a2520", 200: "#3d352b", 300: "#5c4d3a", 400: "#8a7050", 500: "#c9a875" },
    coral: { 50: "#2a1410", 100: "#3d1a12", 200: "#5e2618", 500: "#f0573c", 600: "#ff6b50", 700: "#ff8a74", 900: "#3d1a12", 950: "#2a1410" },
    emerald: colors.emerald, amber: colors.amber, sky: colors.sky, violet: colors.violet,
    base: { ink: "#fafafa", "ink-muted": "#a3a3a3", "ink-soft": "#737373", line: "#2a2a2a", canvas: "#0a0a0a", surface: "#171717" },
  },
  claro: {
    brand: { 50: "#fff4ed", 100: "#ffe6d5", 200: "#ffd0b0", 300: "#ffb185", 400: "#ff8f55", 500: "#ff7a33", 600: "#ea580c", 700: "#ff6f21", 800: "#c2410c", 900: "#9a3412", 950: "#7c2d12" },
    sand: { 50: "#faf8f5", 100: "#f3efe8", 200: "#e6ddd0", 300: "#cdbba2", 400: "#a8895f", 500: "#8a6a3d" },
    coral: { 50: "#fff1ee", 100: "#ffe1da", 200: "#ffc8bb", 500: "#e5482d", 600: "#d63d22", 700: "#b8321b", 900: "#ffe1da", 950: "#fff1ee" },
    emerald: espelho(colors.emerald), amber: espelho(colors.amber), sky: espelho(colors.sky), violet: espelho(colors.violet),
    base: { ink: "#16212b", "ink-muted": "#5b6875", "ink-soft": "#7d8995", line: "#e8ebef", canvas: "#f5f6f8", surface: "#ffffff" },
  },
};
const cssDo = (t: (typeof TEMAS)["escuro"]) => ({
  ...vars("brand", t.brand as Escala), ...vars("sand", t.sand as Escala), ...vars("coral", t.coral as Escala),
  ...vars("emerald", t.emerald as Escala), ...vars("amber", t.amber as Escala), ...vars("sky", t.sky as Escala), ...vars("violet", t.violet as Escala),
  ...Object.fromEntries(Object.entries(t.base).map(([k, hex]) => [`--c-${k}`, rgb(hex)])),
});

/** Tokens da marca. Componentes usam só estes nomes (nada de hex solto no código). */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: { cliente: ['"Hanken Grotesk"', "system-ui", "-apple-system", "sans-serif"], sans: ["system-ui", "-apple-system", '"Inter Variable"', "Inter", "-apple-system", "Segoe UI", "Roboto", "sans-serif"] },
      // cores por variável CSS: tema escuro (padrão, como o app.place2u.com.br) e claro (html[data-tema="claro"]) — ver TEMAS abaixo
      colors: {
        brand: escala("brand"), sand: escala("sand", SAND), coral: escala("coral", CORAL),
        emerald: escala("emerald"), amber: escala("amber"), sky: escala("sky"), violet: escala("violet"),
        ink: { DEFAULT: v("ink"), muted: v("ink-muted"), soft: v("ink-soft") },
        line: v("line"), canvas: v("canvas"), surface: v("surface"),
        // canais
        airbnb: "#ff385c", booking: "#1a56db", vrbo: "#7c3aed", direto: "#0d9488",
      },
      // medidas em index.css: o painel da equipe é discreto; a área do cliente e as páginas públicas são macias
      borderRadius: { lg: "var(--r-lg)", xl: "var(--r-xl)", "2xl": "var(--r-2xl)", "3xl": "var(--r-3xl)", "4xl": "var(--r-4xl)", botao: "var(--r-botao)" },
      boxShadow: {
        card: "var(--s-card)",
        soft: "var(--s-soft)",
        pop: "0 18px 48px -16px rgba(16,24,40,.28), 0 6px 16px -8px rgba(16,24,40,.12)",
        float: "0 4px 14px rgba(16,24,40,.08), 0 12px 32px -8px rgba(16,24,40,.16)",
        ring: "0 0 0 1px rgba(16,24,40,.06), 0 8px 24px -10px rgba(16,24,40,.18)",
      },
      keyframes: { "fade-in": { from: { opacity: "0", transform: "translateY(4px)" }, to: { opacity: "1", transform: "none" } } },
      animation: { "fade-in": "fade-in .18s ease-out" },
    },
  },
  plugins: [plugin(({ addBase }) => addBase({ ":root": { ...cssDo(TEMAS.escuro), colorScheme: "dark" }, 'html[data-tema="claro"]': { ...cssDo(TEMAS.claro), colorScheme: "light" } }))],
} satisfies Config;
