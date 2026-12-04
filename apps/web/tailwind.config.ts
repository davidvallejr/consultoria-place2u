import type { Config } from "tailwindcss";

/** Tokens da marca. Componentes usam só estes nomes (nada de hex solto no código). */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: { sans: ['"Inter Variable"', "Inter", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"] },
      colors: {
        // mar da Baixada: azul-petróleo como cor principal
        brand: { 50: "#ecfbfd", 100: "#cff3f8", 200: "#a5e6f0", 300: "#67d1e4", 400: "#22b3cf", 500: "#0796b4", 600: "#08779a", 700: "#0d607d", 800: "#134f66", 900: "#154257", 950: "#07293b" },
        sand: { 50: "#fcfaf6", 100: "#f7f1e7", 200: "#eee2cc", 300: "#e0c9a3", 400: "#c9a875", 500: "#a8844f" },
        coral: { 50: "#fff3f1", 100: "#ffe3de", 500: "#f0573c", 600: "#dd3c20", 700: "#b92f17" },
        ink: { DEFAULT: "#16212b", muted: "#5b6875", soft: "#8a96a3" },
        line: "#e8ebef",
        canvas: "#f5f6f8",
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
