// Un e2e por escenario de la demo (spec §13, criterios de la tabla de escenarios y fase F10).
// Cada test vuelve al seed, lanza su escenario por la API de control y comprueba el criterio en la API y en la UI.
// El reloj virtual se acelera cuando el criterio no depende del tiempo real.
import { expect, test } from "@playwright/test";
import { Demo, entrar } from "./demo";

const AROMOS = "org-los-aromos";
const min = (n: number) => n * 60_000;

test.describe("escenarios de la demo", () => {
  test("S01 · día normal: ninguna alerta crítica en 1 h virtual", async ({ page, request }) => {
    const demo = new Demo(request);
    await demo.reset();
    const inicio = await demo.iniciar("S01");
    await demo.velocidad(360);
    await expect.poll(async () => (await demo.ahora()).getTime() - inicio.getTime(), { timeout: 40_000, intervals: [500] }).toBeGreaterThan(min(60));

    const criticas = (await demo.alertas(AROMOS)).filter((a) => a.severidad === "critica" && new Date(a.abierta_en) >= inicio);
    expect(criticas, "alertas críticas nuevas").toHaveLength(0);

    await entrar(page, "jessica@losaromos.demo", `/eleam/${AROMOS}/turno`);
    await expect(page.getByRole("heading", { name: "Turno", level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: /alertas/i, level: 2 })).toBeVisible();
  });

  test("S02 · caída nocturna: crítica en < 2 s, escala a los 3 min, la familia la ve, se resuelve desde la UI", async ({ page, request }) => {
    const demo = new Demo(request);
    await demo.reset();
    await demo.iniciar("S02"); // x10: la caída llega a los 90 s virtuales = 9 s reales
    const t0 = Date.now();
    const alerta = await demo.esperarAlerta(AROMOS, "R02_CAIDA", "Sergio Lillo", 30_000);
    const latencia = Date.now() - (t0 + 9_000);
    expect(alerta.severidad).toBe("critica");
    expect(alerta.zona).toBe("H4");
    expect(latencia, "ms desde que el reloj manda la caída hasta que la alerta existe").toBeLessThan(2_000 + 300);

    // la directora la ve primera en la cola
    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/turno`);
    const cola = page.getByRole("list", { name: "Cola de alertas" });
    await expect(cola.locator("li").first()).toContainText("Sergio Lillo");

    // nadie la reconoce: a los 3 min virtuales escala
    await demo.velocidad(60);
    await expect
      .poll(async () => (await demo.alertas(AROMOS)).find((a) => a.id === alerta.id)?.escalada_en ?? null, { timeout: 20_000, intervals: [500] })
      .not.toBeNull();
    const escalada = (await demo.alertas(AROMOS)).find((a) => a.id === alerta.id)!;
    const espera = new Date(escalada.escalada_en!).getTime() - new Date(escalada.abierta_en).getTime();
    expect(espera).toBeGreaterThanOrEqual(min(3));
    expect(espera).toBeLessThan(min(4));
    await demo.velocidad(1);

    // Claudia (familiar vinculada con Conexión Familia) la ve, sin plano ni ubicación exacta
    const familia = await page.context().browser()!.newPage();
    await familia.goto("/entrar?como=claudia%40familia.demo");
    await familia.waitForURL((u) => !u.pathname.startsWith("/entrar"), { timeout: 30_000 });
    await expect(familia.getByText("Necesita ayuda").first()).toBeVisible();
    await expect(familia.getByRole("button", { name: /Llamar a la residencia/ }).first()).toBeVisible();
    await expect(familia.getByRole("link", { name: /Ver ubicación/ })).toHaveCount(0);
    // nadie la ha reconocido: no se le puede decir que ya la están atendiendo
    await expect(familia.getByText(/Todavía nadie confirma que la está atendiendo/)).toBeVisible();

    // reconocer y resolver desde la cola
    const tarjeta = cola.locator("li").filter({ hasText: "Sergio Lillo" }).first();
    await tarjeta.getByRole("button", { name: "Reconocer" }).click();
    await expect.poll(async () => (await demo.alertas(AROMOS)).find((a) => a.id === alerta.id)?.estado).toBe("reconocida");
    await expect(familia.getByText(/está atendiendo la alerta/)).toBeVisible();
    await familia.close();
    await tarjeta.getByRole("button", { name: "Resolver" }).click();
    const dialogo = page.getByRole("dialog", { name: "Resolver alerta" });
    await dialogo.getByLabel(/nota/i).fill("Estaba en el suelo junto a la cama, sin golpes. Se avisó a enfermería.");
    await dialogo.getByRole("button", { name: "Resolver" }).click();
    await expect.poll(async () => (await demo.alertas(AROMOS)).find((a) => a.id === alerta.id)?.estado).toBe("resuelta");
  });

  test("S03 · fuga por el patio: R03 crítica y última posición", async ({ page, request }) => {
    const demo = new Demo(request);
    await demo.reset();
    await demo.iniciar("S03");
    await demo.velocidad(60);
    const alerta = await demo.esperarAlerta(AROMOS, "R03_FUGA", "Luis Cárcamo", 30_000);
    expect(alerta.severidad).toBe("critica");
    const luis = await demo.persona(AROMOS, "r02");
    expect(luis.zona === null || luis.zona === "fuera" || luis.zona === "FUERA", `zona ${luis.zona}`).toBeTruthy();
    await demo.velocidad(1);

    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/turno`);
    const tarjeta = page.getByRole("list", { name: "Cola de alertas" }).locator("li").filter({ hasText: "Luis Cárcamo" }).first();
    await expect(tarjeta).toBeVisible();
  });

  test("S04 · reloj descargado: R09 y después R08", async ({ page, request }) => {
    const demo = new Demo(request);
    await demo.reset();
    await demo.iniciar("S04");
    await demo.velocidad(360);
    const bateria = await demo.esperarAlerta(AROMOS, "R09_BATERIA", "Ramón Fuentealba", 30_000);
    const sinDatos = await demo.esperarAlerta(AROMOS, "R08_SIN_DATOS", "Ramón Fuentealba", 40_000);
    // spec R09: info bajo 15 %, atención bajo 5 %
    expect(["info", "atencion"]).toContain(bateria.severidad);
    expect(sinDatos.severidad).toBe("atencion");
    expect(new Date(bateria.abierta_en).getTime()).toBeLessThan(new Date(sinDatos.abierta_en).getTime());
    await expect
      .poll(async () => (await demo.alertas(AROMOS)).find((a) => a.id === bateria.id)?.severidad, { timeout: 20_000 })
      .toBe("atencion"); // bajo 5 % sube de info a atención
    expect((await demo.persona(AROMOS, "r07")).sin_datos).toBe(true);
    await demo.velocidad(1);

    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/turno`);
    await expect(page.getByRole("list", { name: "Cola de alertas" }).locator("li").filter({ hasText: "Ramón Fuentealba" }).first()).toBeVisible();
  });

  test("S05 · FC alta sostenida: R05 recién a los 10 min", async ({ request }) => {
    const demo = new Demo(request);
    await demo.reset();
    const inicio = await demo.iniciar("S05");
    await demo.velocidad(60);
    const alerta = await demo.esperarAlerta(AROMOS, "R05_FC_ALTA", "María Contreras", 30_000);
    const tras = new Date(alerta.abierta_en).getTime() - inicio.getTime();
    expect(alerta.severidad).toBe("atencion");
    expect(tras, "min virtuales hasta la alerta").toBeGreaterThanOrEqual(min(9.5));
    expect(tras).toBeLessThanOrEqual(min(14));
    await demo.velocidad(1);
  });

  test("S06 · consentimiento revocado: no se guardan posiciones y la auditoría lo muestra", async ({ page, request }) => {
    const demo = new Demo(request);
    await demo.reset();
    const inicio = await demo.iniciar("S06");
    await demo.velocidad(60);
    type Registro = { ts: string; accion: string; persona_nombre: string | null };
    await expect
      .poll(
        async () =>
          (await demo.get<Registro[]>(`orgs/${AROMOS}/auditoria`)).filter(
            (r) => r.accion === "evento_rechazado_consentimiento" && r.persona_nombre === "Eduardo Bravo" && new Date(r.ts) >= inicio,
          ).length,
        { timeout: 30_000, intervals: [500] },
      )
      .toBeGreaterThanOrEqual(2);
    const eduardo = await demo.persona(AROMOS, "r10");
    expect(eduardo.ubicacion_autorizada).toBe(false);
    await demo.velocidad(1);

    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/turno`);
    await page.getByRole("button", { name: /Eduardo Bravo/ }).first().click();
    await expect(page.getByText("Ubicación no autorizada por la persona.")).toBeVisible();
  });

  test("S07 · datos en lote con retraso: sincronización y sueño de Rosa", async ({ page, request }) => {
    const demo = new Demo(request);
    await demo.reset();
    await demo.iniciar("S07");
    await demo.velocidad(60);
    await entrar(page, "carolina@familia.demo", "/familia/org-fam-gonzalez/hoy");
    await expect(page.getByText(/Sincronizado hace \d+ min/).first()).toBeVisible({ timeout: 30_000 });
    const rosa = await demo.persona("org-fam-gonzalez", "f01", "carolina@familia.demo");
    const insights = await demo.get<{ texto: string }[] | { items: { texto: string }[] }>(`personas/${rosa.id}/insights`, "carolina@familia.demo");
    const textos = (Array.isArray(insights) ? insights : insights.items).map((i) => i.texto);
    expect(textos.some((t) => /durmió menos de 5 horas las últimas \d+ noches/.test(t)), textos.join(" | ")).toBe(true);
    await demo.velocidad(1);
  });

  test("S08 · sale y vuelve: «Afuera desde las 10:42» y luego «En casa»", async ({ page, request }) => {
    const demo = new Demo(request);
    await demo.reset();
    await demo.iniciar("S08");
    await entrar(page, "felipe@familia.demo", "/familia/org-fam-perez/hoy");
    await demo.velocidad(360);
    await expect(page.getByText(/Afuera desde (las )?10:42/).first()).toBeVisible({ timeout: 40_000 });
    await expect(page.getByText("En casa").first()).toBeVisible({ timeout: 40_000 });
    await demo.velocidad(1);
  });

  test("S09 · SOS en modo Familia: crítica a Patricia con ubicación", async ({ page, request }) => {
    const demo = new Demo(request);
    await demo.reset();
    await demo.iniciar("S09");
    await demo.velocidad(60);
    const alerta = await demo.esperarAlerta("org-fam-munoz", "R01_SOS", "Elena Muñoz", 30_000, "patricia@familia.demo");
    expect(alerta.severidad).toBe("critica");
    await demo.velocidad(1);

    await entrar(page, "patricia@familia.demo", "/familia/org-fam-munoz/hoy");
    await expect(page.getByText("Necesita ayuda").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Llamar a Elena" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ver ubicación" })).toBeVisible();
  });

  test("S10 · traslado de Jorge a Los Aromos con su historial", async ({ page, request }) => {
    const demo = new Demo(request);
    await demo.reset();
    await demo.iniciar("S10"); // deja a Jorge en su casa, cuidado por Rodrigo
    await expect
      .poll(async () => (await demo.get<{ ref: string }[]>("orgs/org-fam-araya/personas", "rodrigo@familia.demo")).some((p) => p.ref === "r01"), {
        timeout: 20_000,
      })
      .toBe(true);

    // Rodrigo pide el traslado
    await entrar(page, "rodrigo@familia.demo", "/familia/org-fam-araya/trasladar");
    await page.getByRole("radio", { name: /Residencia Los Aromos/ }).check();
    await page.getByRole("button", { name: "Siguiente" }).click();
    await page.getByRole("button", { name: "Siguiente" }).click();
    await page.getByRole("button", { name: "Enviar solicitud" }).click();
    await expect(page.getByRole("heading", { name: "Solicitud enviada" })).toBeVisible();

    // Paula lo acepta y le asigna cama
    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/registro?ver=traslados`);
    await page.getByRole("button", { name: "Aceptar traslado" }).first().click();
    const dialogo = page.getByRole("dialog");
    await dialogo.getByRole("button", { name: "Aceptar traslado" }).click();
    await expect(dialogo).toBeHidden();

    const jorge = await demo.persona(AROMOS, "r01");
    const eventos = await demo.get<unknown[] | { items: unknown[] }>(`personas/${jorge.id}/eventos`);
    expect((Array.isArray(eventos) ? eventos : eventos.items).length, "historial previo visible en Los Aromos").toBeGreaterThan(0);
    const consent = await demo.get<{ versiones: { version: number }[]; vigente: { version: number } | null }>(`personas/${jorge.id}/consentimientos`);
    expect(consent.versiones.length, "consentimiento reconfirmado: nueva versión").toBeGreaterThan(1);
    expect(consent.vigente?.version).toBe(Math.max(...consent.versiones.map((v) => v.version)));
    const me = await demo.get<{ vinculos: { persona_nombre: string; conexion_familia_activa: boolean }[] }>("me", "rodrigo@familia.demo");
    const vinculo = me.vinculos.find((v) => v.persona_nombre === "Jorge Araya");
    expect(vinculo?.conexion_familia_activa, "Rodrigo queda como familiar vinculado con Conexión Familia").toBe(true);
  });

  test("S11 · recorrido con beacons: S102 → comedor → S102", async ({ request }) => {
    const demo = new Demo(request);
    await demo.reset();
    await demo.iniciar("S11");
    await demo.velocidad(60);
    const zonas: string[] = [];
    const fin = Date.now() + 25_000;
    while (Date.now() < fin) {
      const z = (await demo.persona("org-santa-clara", "s03", "marcelo@santaclara.demo")).zona;
      if (z && zonas.at(-1) !== z) zonas.push(z);
      const i = zonas.indexOf("COM");
      if (i > 0 && zonas.slice(i).includes("S102")) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    await demo.velocidad(1);
    const i = zonas.indexOf("COM");
    expect(zonas, "secuencia de zonas de Gladys").toContain("COM");
    expect(zonas.slice(0, i)).toContain("S102");
    expect(zonas.slice(i)).toContain("S102");
  });
});

