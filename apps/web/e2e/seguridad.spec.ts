// Sesión, política de contenido y cortes de conexión (D-067, D-068).
import { expect, test } from "@playwright/test";
import { Demo, entrar, PASSWORD } from "./demo";

const TURNO = "/eleam/org-los-aromos/turno";

test("la sesión no queda al alcance de los scripts y salir la cierra en todas las pestañas", async ({ page, context }) => {
  await entrar(page, "paula@losaromos.demo", TURNO);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeAttached();
  const galleta = (await context.cookies()).find((c) => c.name === "vesta_sesion")!;
  expect(galleta).toMatchObject({ httpOnly: true, sameSite: "Strict" });
  expect(await page.evaluate(() => document.cookie + JSON.stringify(localStorage))).not.toContain(galleta.value);

  const otra = await context.newPage();
  await otra.goto("/eleam/org-los-aromos/residentes");
  await expect(otra.getByRole("heading", { name: "Residentes" })).toBeVisible();
  await page.getByRole("button", { name: /Perfil de/ }).click();
  await page.getByRole("menuitem", { name: "Salir" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  await otra.waitForURL((u) => u.pathname === "/");
  const r = await context.request.get("/api/me", { headers: { cookie: `vesta_sesion=${galleta.value}` } });
  expect(r.status()).toBe(401); // una copia de la cookie ya no sirve
});

test("cuando la sesión termina sola lo dice y al entrar se sigue donde estaba", async ({ page, context }) => {
  await entrar(page, "paula@losaromos.demo", "/eleam/org-los-aromos/dispositivos");
  await expect(page.getByRole("heading", { name: "Dispositivos" })).toBeVisible();
  await context.clearCookies();
  await page.reload();
  await expect(page.getByText("Tu sesión terminó.")).toBeVisible();
  await page.getByRole("button", { name: /Paula/ }).click();
  await page.waitForURL((u) => u.pathname.endsWith("/dispositivos"));
});

test("entrar con correo y contraseña: errores claros y foco donde corregir", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Entrar con correo y contraseña" }).click();
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByLabel("Correo", { exact: true })).toBeFocused();
  await expect(page.getByText("Escribe tu correo completo")).toBeVisible();
  await page.getByLabel("Correo", { exact: true }).fill("marta@familia.demo");
  await page.getByLabel("Contraseña", { exact: true }).fill("no-es");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByText("no coinciden")).toBeVisible();
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Mostrar la contraseña" }).click();
  await expect(page.getByLabel("Contraseña", { exact: true })).toHaveValue(PASSWORD);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL((u) => u.pathname.startsWith("/familia/"));
});

for (const [quien, ruta] of [
  ["paula@losaromos.demo", TURNO],
  ["carolina@familia.demo", "/familia/org-fam-gonzalez/hoy"],
])
  test(`sin conexión se avisa en el teléfono y se recupera sola: ${ruta}`, async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await entrar(page, quien, ruta);
    await expect(page.getByRole("navigation", { name: "Secciones" }).first()).toBeAttached();
    await context.setOffline(true);
    await expect(page.getByText("Sin conexión.")).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByText("Sin conexión.")).toBeHidden();
  });

test("las páginas cargan completas con la política de contenido puesta", async ({ page, request }) => {
  const bloqueos: string[] = [];
  page.on("console", (m) => /Content Security Policy|violates/i.test(m.text()) && bloqueos.push(`${page.url()}: ${m.text()}`));
  for (const ruta of ["/", "/demo/simulador", "/explica", "/explica/como-funciona", "/explica/reloj-4g", "/explica/ciclo-alerta", "/_sistema"]) {
    const r = await page.goto(ruta);
    const politica = r!.headers()["content-security-policy"];
    expect(politica, ruta).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic';/);
    await page.waitForLoadState("networkidle");
  }
  await entrar(page, "marcelo@santaclara.demo", "/eleam/org-santa-clara/turno"); // gemelo 3D
  await page.waitForLoadState("networkidle");
  expect(bloqueos).toEqual([]);

  // Un script inyectado no corre.
  await page.evaluate(() => {
    const d = document.createElement("div");
    d.innerHTML = `<img src=x onerror="window.colado = 1">`;
    document.body.append(d);
  });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as { colado?: number }).colado)).toBeUndefined();
  for (const [ruta, marco] of [["/", "DENY"], ["/explicadores/como-funciona.html", "SAMEORIGIN"]])
    expect((await request.get(ruta)).headers()["x-frame-options"]).toBe(marco);
});

test("demasiados intentos: dice cuánto esperar", async ({ request }) => {
  const probar = () => request.post("/api/auth/demo-login", { data: { email: "nadie@prueba.cl", password: "x" } });
  let r = await probar();
  for (let i = 0; i < 8 && r.status() === 401; i++) r = await probar();
  expect(r.status()).toBe(429);
  expect((await r.json()).detail).toMatch(/Espera \d+ minutos?/);
});

test("otra página no puede mover la demo", async ({ request }) => {
  await new Demo(request).velocidad(1); // sin Origin (scripts): sigue funcionando
  const r = await request.post("/api/sim/velocidad", { data: { x: 60 }, headers: { origin: "https://malo.cl", "sec-fetch-site": "cross-site" } });
  expect(r.status()).toBe(403);
});
