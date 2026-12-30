// Errores que ya ocurrieron y no deben volver: el panel del residente sin alerta útil, los datos de la sesión anterior
// en el mismo navegador y los signos vitales visibles después de retirar el permiso.
import { expect, test, type APIRequestContext } from "@playwright/test";
import { Demo, entrar } from "./demo";

const AROMOS = "org-los-aromos";

async function caida(request: APIRequestContext, demo: Demo, imei: string) {
  const ts = Math.floor((await demo.ahora()).getTime() / 1000);
  const r = await request.post("/ingest/gcare_4g", { data: { imei, type: "FALL", ts, data: {} } });
  expect(r.ok()).toBeTruthy();
}

test.describe("regresiones", () => {
  test.beforeEach(async ({ request }) => {
    await new Demo(request).reset();
  });

  test("al elegir al residente en la tira, el panel deja reconocer y resolver su alerta", async ({ page, request }) => {
    const demo = new Demo(request);
    await caida(request, demo, "860000000000108");
    const alerta = await demo.esperarAlerta(AROMOS, "R02_CAIDA", "Sergio Lillo", 10_000);
    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/turno`);
    await page.getByRole("button", { name: /Sergio.*Lillo Navarrete.*Urgente/ }).click();
    const panel = page.getByRole("complementary", { name: /Sergio Lillo/ });
    await expect(panel.getByText("Posible caída")).toBeVisible();
    const estado = async () => (await demo.alertas(AROMOS)).find((a) => a.id === alerta.id)?.estado;
    await panel.getByRole("button", { name: "Reconocer" }).click();
    await expect.poll(estado).toBe("reconocida");
    await panel.getByRole("button", { name: "Resolver" }).click();
    const dialogo = page.getByRole("dialog", { name: "Resolver alerta" });
    await dialogo.getByLabel(/nota/i).fill("Se levantó sola, sin golpes.");
    await dialogo.getByRole("button", { name: "Resolver" }).click();
    await expect.poll(estado).toBe("resuelta");
  });

  test("quien entra después en el mismo navegador no ve los avisos de la persona anterior", async ({ page, request }) => {
    const demo = new Demo(request);
    await caida(request, demo, "860000000000106");
    const alerta = await demo.esperarAlerta(AROMOS, "R02_CAIDA", "Teresa Valdés", 10_000);
    await demo.velocidad(60);
    await expect
      .poll(async () => (await demo.alertas(AROMOS)).find((a) => a.id === alerta.id)?.escalada_en ?? null, { timeout: 20_000 })
      .not.toBeNull();
    await demo.velocidad(1);

    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/turno`);
    await page.getByRole("button", { name: /^Notificaciones/ }).click();
    await expect(page.getByText(/Sin respuesta: Posible caída/)).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: /Perfil de/ }).click();
    await page.getByRole("menuitem", { name: /Salir/ }).click();
    await page.waitForURL((u) => u.pathname === "/");

    // la respuesta de la persona nueva no llega nunca: solo se vería lo que quedó guardado
    await page.route("**/api/notificaciones", () => {});
    await page.getByRole("button", { name: /Marcelo/ }).first().click();
    await page.waitForURL(/\/turno/);
    await page.getByRole("button", { name: /^Notificaciones/ }).click();
    await expect(page.getByText("Nada nuevo por ahora.")).toBeVisible();
    await expect(page.getByText(/Sin respuesta/)).toHaveCount(0);
  });

  test("al retirar los signos vitales, la ficha dice que no están autorizados", async ({ page, request }) => {
    const demo = new Demo(request);
    const jorge = (await demo.get<{ id: string; ref: string }[]>(`orgs/${AROMOS}/personas`)).find((p) => p.ref === "r01")!;
    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/residentes/${jorge.id}`);
    await expect(page.getByText("No autorizado por la persona")).toHaveCount(0);
    const { vigente } = await demo.get<{ vigente: { otorgado_por: string; representante: unknown; alcances: string[] } }>(
      `personas/${jorge.id}/consentimientos`,
    );
    const r = await request.post(`/api/personas/${jorge.id}/consentimientos`, {
      headers: { authorization: `Bearer ${await demo.token("paula@losaromos.demo")}` },
      data: { ...vigente, alcances: vigente.alcances.filter((a) => a !== "vitales") },
    });
    expect(r.ok()).toBeTruthy();
    await expect(page.getByText("No autorizado por la persona")).toHaveCount(2); // pulso y oxígeno
    await page.reload();
    await expect(page.getByText(/Pulso: no autorizado por la persona/)).toBeVisible();
  });
});
