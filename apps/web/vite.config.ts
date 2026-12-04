import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const api = process.env.API_URL ?? "http://127.0.0.1:3110";
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: { port: 5183, host: "127.0.0.1", proxy: { "/api": { target: api, ws: true }, "/files": api } },
  build: { target: "es2020", sourcemap: false, rollupOptions: { output: { manualChunks: { react: ["react", "react-dom", "react-router-dom"], query: ["@tanstack/react-query"] } } } },
});
