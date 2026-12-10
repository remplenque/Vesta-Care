// Navegación del shell ELEAM: barra superior con Turno · Residentes · Dispositivos; Registros y perfil (con los planes)
// desde el menú del perfil; el plano se edita en el panel derecho del turno; tema claro / oscuro guardado.
import { expect, test } from "@playwright/test";
import { Demo, entrar } from "./demo";

const AROMOS = "org-los-aromos";

test.describe("navegación ELEAM", () => {
  test.beforeAll(async ({ request }) => {
    await new Demo(request).reset();
  });

  test("la barra superior tiene solo las tres vistas del turno", async ({ page }) => {
    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/turno`);
    const nav = page.getByRole("navigation", { name: "Secciones" }).filter({ visible: true });
    await expect(nav.getByRole("link")).toHaveText([/Turno/, /Residentes/, /Dispositivos/]);
    await expect(nav.getByRole("link", { name: /Turno/ })).toHaveAttribute("aria-current", "page");
    await nav.getByRole("link", { name: /Dispositivos/ }).click();
    await expect(page.getByRole("heading", { name: "Dispositivos", level: 1 })).toBeVisible();
  });

  test("registros (bitácora, traslados, consentimientos) en una sola vista, desde el menú del perfil", async ({ page }) => {
    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/residentes`);
    await page.getByRole("button", { name: /Perfil de/ }).click();
    await page.getByRole("menuitem", { name: /Registros/ }).click();
    await expect(page).toHaveURL(/\/registro/);
    await expect(page.getByRole("heading", { name: "Bitácora", level: 1 })).toBeVisible();
    await page.getByRole("navigation", { name: "Registros" }).getByRole("link", { name: "Traslados" }).click();
    await expect(page.getByRole("heading", { name: "Traslados", level: 1 })).toBeVisible();
    await page.getByRole("navigation", { name: "Registros" }).getByRole("link", { name: "Consentimientos" }).click();
    await expect(page.getByRole("heading", { name: "Consentimientos", level: 1 })).toBeVisible();
  });

  test("las rutas antiguas llevan a su lugar nuevo", async ({ page }) => {
    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/bitacora`);
    await expect(page).toHaveURL(/\/registro\?ver=bitacora/);
    await page.goto(`/eleam/${AROMOS}/planes`);
    await expect(page).toHaveURL(/\/perfil/);
    await expect(page.getByRole("heading", { name: "Plan de la residencia" })).toBeVisible();
    await page.goto(`/eleam/${AROMOS}/plano`);
    await expect(page).toHaveURL(/\/turno\?panel=plano/);
    await expect(page.getByRole("tab", { name: "Plano" })).toHaveAttribute("aria-selected", "true");
  });

  test("el perfil muestra los planes", async ({ page }) => {
    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/turno`);
    await page.getByRole("button", { name: /Perfil de/ }).click();
    await page.getByRole("menuitem", { name: "Mi perfil y plan" }).click();
    await expect(page.getByRole("heading", { name: "Mi perfil", level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Plan de la residencia" })).toBeVisible();
    await expect(page.getByText("Tu plan")).toBeVisible();
  });

  test("el plano se edita en el panel derecho y el gemelo muestra el borrador", async ({ page }) => {
    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/turno`);
    await page.getByRole("tab", { name: "Plano" }).click();
    await expect(page.getByRole("heading", { name: "Editar el plano" })).toBeVisible();
    await page.getByRole("button", { name: "Agregar zona" }).click();
    await page.getByRole("menuitem", { name: "Sala de estar" }).click();
    await expect(page.getByText("Vista previa del plano · sin guardar")).toBeVisible();
    await expect(page.getByText("Hay cambios sin guardar.")).toBeVisible();
    // La cola sigue a un clic: la pestaña Alertas no pierde el borrador.
    await page.getByRole("tab", { name: /Alertas/ }).click();
    await expect(page.getByRole("list", { name: "Cola de alertas" }).or(page.getByText("Todo en calma por ahora"))).toBeVisible();
    await page.getByRole("tab", { name: "Plano" }).click();
    await expect(page.getByText("Hay cambios sin guardar.")).toBeVisible();
  });

  test("el tema claro se elige en el menú y se recuerda", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/residentes`);
    await expect(page.locator("html")).toHaveAttribute("data-tema", "oscuro");
    await page.getByRole("button", { name: /Perfil de/ }).click();
    await page.getByRole("menuitemradio", { name: "Claro" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-tema", "claro");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-tema", "claro");
  });
});
