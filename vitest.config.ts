import { defineConfig } from "vitest/config";
import { existsSync, readFileSync } from "node:fs";

// Lê o .env (como o Litoral) para os módulos da API que importam env.ts. Testes puros (domínio) não tocam no banco.
const env: Record<string, string> = {};
if (existsSync(".env")) for (const l of readFileSync(".env", "utf8").split("\n")) { const m = l.match(/^(\w+)=(.*)$/); if (m) env[m[1]] = m[2]; }

export default defineConfig({
  test: {
    include: ["packages/**/*.test.ts", "apps/api/src/**/*.test.ts"],
    environment: "node",
    env: { DATABASE_URL: "postgres://x:x@127.0.0.1:1/x", ...env, ...(process.env.TESTE_ENVIO_DB ? { DATABASE_URL: process.env.TESTE_ENVIO_DB } : {}), VITEST: "true", JOBS_ENABLED: "false", GOOGLE_SA_JSON: "" },
    fileParallelism: false,
  },
});
