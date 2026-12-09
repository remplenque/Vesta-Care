import { defineConfig } from "vitest/config";

// Pruebas unitarias de la web (lógica pura: formato es-CL, geometría del gemelo, tokens).
// Los flujos completos viven en e2e/ (Playwright).
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    alias: { "@/": new URL("./src/", import.meta.url).pathname },
    env: { TZ: "America/Santiago" },
  },
});
