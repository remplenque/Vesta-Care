// Auditoría WCAG 2.1 AA automática (axe) de las pantallas clave, teclado en la cola y el diálogo Resolver,
// y tamaño táctil de los controles en 390 px. Complementa la revisión manual documentada en docs/DISENO_PLAN.md.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { Demo, entrar } from "./demo";

const AROMOS = "org-los-aromos";

const PANTALLAS = [
  { nombre: "turno", como: "paula@losaromos.demo", ruta: `/eleam/${AROMOS}/turno` },
  { nombre: "residentes", como: "paula@losaromos.demo", ruta: `/eleam/${AROMOS}/residentes` },
  { nombre: "consentimientos ELEAM", como: "paula@losaromos.demo", ruta: `/eleam/${AROMOS}/registro?ver=consentimientos` },
  { nombre: "bitácora", como: "paula@losaromos.demo", ruta: `/eleam/${AROMOS}/registro?ver=bitacora` },
  { nombre: "perfil y planes", como: "paula@losaromos.demo", ruta: `/eleam/${AROMOS}/perfil` },
  { nombre: "familia hoy", como: "carolina@familia.demo", ruta: "/familia/org-fam-gonzalez/hoy" },
  { nombre: "familia consentimiento", como: "carolina@familia.demo", ruta: "/familia/org-fam-gonzalez/consentimiento" },
  { nombre: "familia alertas", como: "carolina@familia.demo", ruta: "/familia/org-fam-gonzalez/alertas" },
];

/** Fija el tema antes de cargar (lo que haría la preferencia guardada). */
const fijarTema = (page: Page, tema: "claro" | "oscuro") => page.addInitScript((t) => localStorage.setItem("vesta-tema", t), tema);

async function auditar(page: Page) {
  const r = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    // Indicador de desarrollo de Next.js: no existe en producción.
    .exclude("nextjs-portal")
    .analyze();
  return r.violations.map((v) => `${v.id} (${v.impact}): ${v.help} → ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`);
}

/** Controles visibles de menos de 44 × 44 px (WCAG 2.5.5, exigido por el prompt de diseño en teléfono). */
async function controlesChicos(page: Page) {
  // Medir en reposo: las entradas (página, avisos, píldora urgente) escalan o desplazan un instante. Los loops
  // (punto en vivo, pulso de alerta) no terminan nunca y no cambian el tamaño de un control.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => Number.isFinite(Number(a.effect?.getComputedTiming().endTime)))
        .map((a) => a.finished.catch(() => {})),
    ),
  );
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("button, a[href], [role=button], input:not([type=hidden]), select, [role=tab], [role=radio]")]
      // fuera: indicador de dev de Next, pines del gemelo (su alternativa es la franja de residentes),
      // lo que solo existe para lectores de pantalla y los enlaces dentro de una frase (excepción «inline» de WCAG)
      .filter((el) => !el.closest("nextjs-portal") && !el.closest("[data-gemelo]") && el.offsetParent !== null)
      .filter((el) => !el.classList.contains("sr-only") && !(el.tagName === "A" && el.closest("p")))
      .map((el) => {
        // un input dentro de su <label> clicable cuenta con el área de la etiqueta
        const zona = (el.closest("label") as HTMLElement | null) ?? el;
        const r = zona.getBoundingClientRect();
        return { t: (el.getAttribute("aria-label") || el.textContent || el.tagName).trim().slice(0, 40), w: Math.round(r.width), h: Math.round(r.height) };
      })
      .filter((x) => x.w > 0 && (x.w < 44 || x.h < 44)),
  );
}

test.describe("accesibilidad", () => {
  test.beforeAll(async ({ request }) => {
    const demo = new Demo(request);
    await demo.reset();
    await demo.iniciar("S02"); // una alerta crítica real en la cola
    await demo.velocidad(60);
    await demo.esperarAlerta(AROMOS, "R02_CAIDA", "Sergio Lillo", 30_000);
    await demo.velocidad(1);
  });

  // Los dos temas: el oscuro ("vidrio de bosque") y el claro ("vidrio de día").
  for (const tema of ["oscuro", "claro"] as const)
    for (const p of PANTALLAS) {
      test(`axe AA sin violaciones · ${p.nombre} · ${tema}`, async ({ page }) => {
        await fijarTema(page, tema);
        await entrar(page, p.como, p.ruta);
        await page.waitForLoadState("networkidle").catch(() => {});
        await expect(page.locator("html")).toHaveAttribute("data-tema", tema);
        expect(await auditar(page)).toEqual([]);
      });
    }

  test("teclado: cola de alertas y diálogo Resolver", async ({ page }) => {
    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/turno`);
    const cola = page.getByRole("list", { name: "Cola de alertas" });
    const reconocer = cola.locator("li").first().getByRole("button", { name: "Reconocer" });
    await expect(reconocer).toBeVisible();

    // se llega con Tab, sin ratón
    let llegó = false;
    for (let i = 0; i < 60 && !llegó; i++) {
      await page.keyboard.press("Tab");
      llegó = await reconocer.evaluate((b) => b === document.activeElement);
    }
    expect(llegó, "el botón Reconocer de la primera alerta se alcanza con Tab").toBe(true);

    // Resolver abre un diálogo con el foco adentro; Escape lo cierra y el foco vuelve al botón
    const resolver = cola.locator("li").first().getByRole("button", { name: "Resolver" });
    await resolver.focus();
    await page.keyboard.press("Enter");
    const dialogo = page.getByRole("dialog", { name: "Resolver alerta" });
    await expect(dialogo).toBeVisible();
    expect(await dialogo.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    // el foco no sale del diálogo
    for (let i = 0; i < 12; i++) await page.keyboard.press("Tab");
    expect(await dialogo.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    // sin nota no se puede resolver: el error se anuncia
    await dialogo.getByRole("button", { name: "Resolver" }).click();
    await expect(dialogo.getByRole("alert")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialogo).toBeHidden();
    await expect(resolver).toBeFocused();
  });

  test("anuncio en vivo de alertas urgentes", async ({ page }) => {
    await entrar(page, "paula@losaromos.demo", `/eleam/${AROMOS}/turno`);
    await expect(page.locator('[aria-live="assertive"]').filter({ hasText: "Sergio Lillo" })).toHaveCount(1);
  });

  test.describe("390 px", () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    for (const p of PANTALLAS.filter((x) => x.como.startsWith("carolina") || x.nombre === "turno")) {
      test(`controles táctiles de al menos 44 × 44 · ${p.nombre}`, async ({ page }) => {
        await entrar(page, p.como, p.ruta);
        await page.waitForLoadState("networkidle").catch(() => {});
        const chicos = await controlesChicos(page);
        expect(chicos, JSON.stringify(chicos)).toEqual([]);
      });
    }

    test("controles táctiles de al menos 44 × 44 · familia persona (tendencias)", async ({ page }) => {
      await entrar(page, "carolina@familia.demo", "/familia/org-fam-gonzalez/hoy");
      await page.locator('a[href*="/persona/"]').first().click();
      await page.waitForURL(/\/persona\//);
      await page.waitForLoadState("networkidle").catch(() => {});
      const chicos = await controlesChicos(page);
      expect(chicos, JSON.stringify(chicos)).toEqual([]);
    });
  });
});
