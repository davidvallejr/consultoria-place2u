import type { Config } from "tailwindcss";

/** Tokens da marca. Componentes usam só estes nomes (nada de hex solto no código). */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: { sans: ["system-ui", "-apple-system", '"Inter Variable"', "Inter", "-apple-system", "Segoe UI", "Roboto", "sans-serif"] },
      colors: {
        // tema escuro do app.place2u.com.br: a escala "brand" é a laranja da marca invertida para tintas escuras
        // (bg-brand-50 = tinta escura, text-brand-900 = laranja claro, bg-brand-700 = botão laranja #ff6f21)
        brand: { 50: "#2a1a10", 100: "#3b2214", 200: "#52301b", 300: "#7a3f1a", 400: "#a53a00", 500: "#c24400", 600: "#ed5300", 700: "#ff6f21", 800: "#ff8b4d", 900: "#ffb68f", 950: "#ffd4bd" },
        sand: { 50: "#1c1a17", 100: "#2a2520", 200: "#3d352b", 300: "#5c4d3a", 400: "#8a7050", 500: "#c9a875" },
        coral: { 50: "#2a1410", 100: "#3d1a12", 500: "#f0573c", 600: "#ff6b50", 700: "#ff8a74", 900: "#3d1a12", 950: "#2a1410" },
        ink: { DEFAULT: "#fafafa", muted: "#a3a3a3", soft: "#737373" },
        line: "#2a2a2a",
        canvas: "#0a0a0a",
        surface: "#171717",
        // canais
        airbnb: "#ff385c", booking: "#1a56db", vrbo: "#7c3aed", direto: "#0d9488",
      },
      borderRadius: { lg: "12px", xl: "16px", "2xl": "22px", "3xl": "28px", "4xl": "36px" },
      boxShadow: {
        card: "0 1px 2px rgba(16,24,40,.04), 0 2px 8px -2px rgba(16,24,40,.06)",
        soft: "0 2px 6px rgba(16,24,40,.04), 0 12px 32px -12px rgba(16,24,40,.14)",
        pop: "0 18px 48px -16px rgba(16,24,40,.28), 0 6px 16px -8px rgba(16,24,40,.12)",
        float: "0 4px 14px rgba(16,24,40,.08), 0 12px 32px -8px rgba(16,24,40,.16)",
        ring: "0 0 0 1px rgba(16,24,40,.06), 0 8px 24px -10px rgba(16,24,40,.18)",
      },
      keyframes: { "fade-in": { from: { opacity: "0", transform: "translateY(4px)" }, to: { opacity: "1", transform: "none" } } },
      animation: { "fade-in": "fade-in .18s ease-out" },
    },
  },
  plugins: [],
} satisfies Config;
