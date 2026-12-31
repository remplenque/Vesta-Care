// El plano del turno: pisos apilados, equipos sin gráficos 3D, zonas nuevas y dos personas editando a la vez.
import { expect, test, type Page } from "@playwright/test";
import { Demo, entrar } from "./demo";

const AROMOS = "org-los-aromos";
const SANTA = "org-santa-clara";
const pin = (page: Page, iniciales: string) => page.locator("[data-gemelo] button").filter({ hasText: new RegExp(`^${iniciales}$`) });

test.describe("plano", () => {
  test.beforeEach(async ({ request }) => {
    await new Demo(request).reset();
  });

  test("al elegir un piso solo quedan las personas de ese piso, en 2.5D y en 3D", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await entrar(page, "marcelo@santaclara.demo", `/eleam/${SANTA}/turno`);
    await expect(pin(page, "ÓF")).toBeVisible({ timeout: 20_000 });
    for (const vista of ["3D", "2.5D"]) {
      await page.getByLabel("Vista del gemelo").getByText(vista, { exact: true }).click();
      await page.getByText("Piso 1", { exact: true }).click();
      await expect(pin(page, "ÓF"), vista).toBeHidden({ timeout: 15_000 });
      await expect(pin(page, "HL"), vista).toBeVisible();
      await page.getByText("Piso 2", { exact: true }).click();
      await expect(pin(page, "ÓF"), vista).toBeVisible({ timeout: 15_000 });
      await expect(pin(page, "HL"), vista).toBeHidden();
    }
  });

  test("sin WebGL el turno sigue: plano simple, personas y alertas", async ({ page }) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, tipo: string, ...resto: unknown[]) {
        return tipo.startsWith("webgl") ? null : (original as (...a: unknown[]) => unknown).call(this, tipo, ...resto);
      } as typeof original;
    });
    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/turno`);
    await expect(page.locator('[data-gemelo="simple"]')).toBeVisible();
    await expect(page.getByText("Sin señal del reloj")).toBeVisible();
    await pin(page, "OS").click();
    await expect(page.getByRole("complementary", { name: /Olga Saavedra/ })).toBeVisible();
  });

  test("quien quitó el permiso de ubicación no está en el plano, pero sí en la tira", async ({ page }) => {
    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/turno`);
    await expect(pin(page, "JA")).toBeVisible({ timeout: 20_000 });
    await expect(pin(page, "EB")).toHaveCount(1);
    await expect(pin(page, "EB")).toBeHidden();
    await expect(page.getByRole("button", { name: /Eduardo/ })).toBeVisible();
  });

  test("las zonas nuevas no caen una encima de otra", async ({ page }) => {
    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/turno`);
    await page.getByRole("tab", { name: "Plano" }).click();
    for (let i = 0; i < 3; i++) {
      await page.getByRole("button", { name: "Agregar zona" }).click();
      await page.getByRole("menuitem", { name: "Habitación" }).click();
    }
    await expect(page.getByText(/se enciman/)).toHaveCount(0);
  });

  test("si otra persona guarda el plano, el borrador no se pierde ni la pisa", async ({ page, request }) => {
    const demo = new Demo(request);
    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/turno`);
    await page.getByRole("tab", { name: "Plano" }).click();
    await page.getByRole("button", { name: "Agregar zona" }).click();
    await page.getByRole("menuitem", { name: "Sala de estar" }).click();
    await expect(page.getByText("Hay cambios sin guardar.")).toBeVisible();

    const headers = { Authorization: `Bearer ${await demo.token("paula@losaromos.demo")}` };
    const vivo = await (await request.get(`/api/orgs/${AROMOS}/vivo`, { headers })).json();
    const plano = { ...vivo.plano, zonas: vivo.plano.zonas.map((z: { id: string }) => (z.id === "COM" ? { ...z, nombre: "Comedor grande" } : z)) };
    expect((await request.put(`/api/sitios/${vivo.org.sitio.id}/plano`, { headers, data: { plano } })).ok()).toBeTruthy();

    await expect(page.getByText(/Otra persona guardó el plano/)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("Hay cambios sin guardar.")).toBeVisible();
    await page.getByRole("button", { name: "Ver la versión nueva" }).click();
    await expect(page.getByText("Hay cambios sin guardar.")).toHaveCount(0);
    await page.getByRole("button", { name: "Deshacer" }).click(); // el borrador propio sigue ahí
    await expect(page.getByText("Hay cambios sin guardar.")).toBeVisible();
  });
});

test("el explicador del reloj no depende de sitios externos para dibujar", async ({ page }) => {
  await page.route(/^https:\/\//, (r) => r.abort());
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  await page.goto("/explica/reloj-4g");
  await expect(page.frameLocator("iframe").getByText("Reporta cada")).toBeVisible({ timeout: 20_000 });
  expect(errores).toEqual([]);
});
