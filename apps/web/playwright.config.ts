import { defineConfig, devices } from "@playwright/test";

// Un test por escenario S01–S11 (spec F10). Todos comparten la API y la base de la demo, así que corren en serie:
// cada test vuelve al seed con /api/sim/reset antes de lanzar su escenario.
// Si la API (:8000) o la web (:3000) ya están arriba (make dev), se reutilizan.
const WEB = process.env.E2E_WEB ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: WEB,
    locale: "es-CL",
    timezoneId: "America/Santiago",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: [
    { command: "make -C ../.. api", url: "http://127.0.0.1:8000/health", reuseExistingServer: true, timeout: 120_000 },
    { command: "pnpm dev --port 3000", url: WEB, reuseExistingServer: true, timeout: 180_000 },
  ],
});
