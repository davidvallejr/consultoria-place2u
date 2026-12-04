import { defineConfig } from "vitest/config";

// Por enquanto só testes puros (domínio). Testes de integração com banco entram quando houver TEST_DATABASE_URL.
export default defineConfig({
  test: {
    include: ["packages/**/*.test.ts", "apps/api/src/**/*.test.ts"],
    environment: "node",
    env: { VITEST: "true", JOBS_ENABLED: "false" },
    fileParallelism: false,
  },
});
