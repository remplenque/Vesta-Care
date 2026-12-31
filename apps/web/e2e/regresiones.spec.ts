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
    // Exacto: el gráfico dice además "Pulso: no autorizado…" y a veces alcanza a cargar antes.
    await expect(page.getByText("No autorizado por la persona", { exact: true })).toHaveCount(2); // pulso y oxígeno
    await page.reload();
    await expect(page.getByText(/Pulso: no autorizado por la persona/)).toBeVisible();
  });

  test("al resolver la última urgente con el filtro puesto, la cola vuelve a mostrar las demás", async ({ page, request }) => {
    const demo = new Demo(request);
    await caida(request, demo, "860000000000108");
    const alerta = await demo.esperarAlerta(AROMOS, "R02_CAIDA", "Sergio Lillo", 10_000);
    const ts = Math.floor((await demo.ahora()).getTime() / 1000);
    await request.post("/ingest/gcare_4g", { data: { imei: "860000000000107", type: "BATT", ts, data: { pct: 4 } } });
    await expect.poll(async () => (await demo.alertas(AROMOS)).some((a) => a.regla === "R09_BATERIA")).toBe(true);
    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/turno`);
    const filtro = page.getByRole("group", { name: "Filtrar alertas por severidad" }).getByRole("button", { name: /Urgentes/ });
    await filtro.click();
    const bateria = page.getByRole("article").filter({ hasText: /[Bb]atería/ });
    await expect(bateria).toHaveCount(0);
    const auth = { authorization: `Bearer ${await demo.token("paula@losaromos.demo")}` };
    await request.post(`/api/alertas/${alerta.id}/resolver`, { headers: auth, data: { tipo: "atendida", nota: "Bien" } });
    await expect(filtro).toHaveCount(0);
    await expect(bateria.first()).toBeVisible();
  });

  test("en el plano, un clic solo selecciona; un arrastre se deshace en un paso", async ({ page }) => {
    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/turno?panel=plano`);
    const deshacer = page.getByRole("button", { name: "Deshacer" });
    const rehacer = page.getByRole("button", { name: "Rehacer" });
    const zona = page.getByRole("application").getByRole("button").first();
    await zona.click();
    await expect(zona).toHaveAttribute("aria-pressed", "true");
    await expect(deshacer).toBeDisabled();
    const x0 = await zona.getAttribute("x");
    const c = (await zona.boundingBox())!;
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
    await page.mouse.down();
    await page.mouse.move(c.x + c.width / 2 + 60, c.y + c.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect(deshacer).toBeEnabled();
    await deshacer.click();
    await expect(zona).toHaveAttribute("x", x0!);
    await expect(deshacer).toBeDisabled();
    await zona.click();
    await expect(rehacer).toBeEnabled(); // seleccionar no borra lo que se puede rehacer
  });

  test("la representante que retira todo puede volver a otorgar", async ({ page, request }) => {
    const demo = new Demo(request);
    const sergio = (await demo.get<{ id: string; ref: string }[]>(`orgs/${AROMOS}/personas`)).find((p) => p.ref === "r08")!;
    const auth = { authorization: `Bearer ${await demo.token("claudia@familia.demo")}` };
    const { vigente } = await (await request.get(`/api/personas/${sergio.id}/consentimientos`, { headers: auth })).json();
    expect((await request.post(`/api/consentimientos/${vigente.id}/revocar`, { headers: auth })).ok()).toBeTruthy();
    await entrar(page, "claudia@familia.demo", `/familia/${AROMOS}/hoy`);
    await expect(page.getByText(/Como su representante, puedes volver a otorgarlo/)).toBeVisible();
    await page.getByRole("link", { name: "Revisar el permiso" }).click();
    await expect(page.getByRole("button", { name: "Siguiente" })).toBeVisible();
  });

  test("la familia puede retirar una solicitud de traslado que envió", async ({ page }) => {
    await entrar(page, "carolina@familia.demo", "/familia/fam-gonzalez/trasladar");
    await page.getByRole("radio", { name: /Los Aromos/ }).click();
    await page.getByRole("button", { name: "Siguiente" }).click();
    await page.getByRole("button", { name: "Siguiente" }).click();
    await page.getByRole("button", { name: /Enviar|Solicitar|Confirmar/ }).click();
    await page.goto("/familia/fam-gonzalez/trasladar");
    await expect(page.getByText("Esperando respuesta")).toBeVisible();
    await page.getByRole("button", { name: "Retirar la solicitud" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Retirar solicitud" }).click();
    await expect(page.getByText("Esperando respuesta")).toHaveCount(0);
    await expect(page.getByRole("radio", { name: /Los Aromos/ })).toBeVisible();
  });

  test("quitar un acceso y cancelar una invitación liberan el lugar del plan", async ({ page }) => {
    await entrar(page, "carolina@familia.demo", "/familia/fam-gonzalez/circulo");
    await expect(page.getByText(/Usas 2 de 2 lugares/)).toBeVisible();
    await page.getByRole("button", { name: /Quitar acceso a Matías/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Quitar acceso" }).click();
    await expect(page.getByText(/Usas 1 de 2 lugares/)).toBeVisible();
    await page.getByRole("button", { name: "Invitar", exact: true }).click();
    const dialogo = page.getByRole("dialog");
    await dialogo.getByLabel(/Correo/).fill("vecina@ejemplo.cl");
    await dialogo.getByRole("button", { name: /Invitar|Enviar/ }).click();
    await expect(page.getByText(/Usas 2 de 2 lugares.*contando la invitación pendiente/)).toBeVisible();
    await page.getByRole("button", { name: /Cancelar la invitación de/ }).click();
    await expect(page.getByText(/Usas 1 de 2 lugares/)).toBeVisible();
  });

  test("en el teléfono, las cifras de la ficha se leen enteras", async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const jorge = (await new Demo(request).get<{ id: string; ref: string }[]>(`orgs/${AROMOS}/personas`)).find((p) => p.ref === "r01")!;
    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/residentes/${jorge.id}`);
    const cifra = page.locator(".text-metric").first();
    await expect(cifra).toHaveText(/^\d+/);
    const cortadas = await page.locator(".text-metric").evaluateAll((els) => els.filter((e) => e.parentElement!.scrollWidth > e.parentElement!.clientWidth + 1).length);
    expect(cortadas).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });

  test("una dirección que no existe explica qué pasó y ofrece volver", async ({ page }) => {
    await page.goto("/no-existe");
    await expect(page.getByRole("heading", { level: 1, name: "No encontramos esta página" })).toBeVisible();
    await page.getByRole("link", { name: "Volver al inicio" }).click();
    await page.waitForURL((u) => u.pathname === "/");
  });

  test("en Registros se cambia de pestaña sin mover la página de lado, también con letra grande", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/registro`);
    await page.evaluate(() => (document.documentElement.style.fontSize = "150%"));
    await page.getByRole("navigation", { name: "Registros" }).getByRole("link", { name: "Consentimientos" }).click();
    const titulo = page.getByRole("heading", { level: 1, name: "Consentimientos" });
    await expect(titulo).toBeVisible();
    const caja = await titulo.evaluate((e) => ({ izq: e.getBoundingClientRect().left, sobra: e.scrollWidth - e.clientWidth }));
    expect(caja.izq).toBeGreaterThanOrEqual(0);
    expect(caja.sobra).toBeLessThanOrEqual(1);
  });
});
