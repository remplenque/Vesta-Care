// Los gestos del vidrio líquido (D-054): la gota del dock se arrastra, los diálogos son hojas en teléfono, y con letra
// grande o pantalla angosta nada se encima.
import { expect, test, type Page } from "@playwright/test";
import { Demo, entrar } from "./demo";

const HOY = "/familia/fam-araya/hoy";
const TURNO = "/eleam/org-los-aromos/turno";
const quieto = (page: Page) => page.waitForTimeout(700);

test.describe("vidrio líquido", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeAll(async ({ request }) => {
    const demo = new Demo(request);
    await demo.reset();
    const ts = Math.floor((await demo.ahora()).getTime() / 1000);
    await request.post("/ingest/gcare_4g", { data: { imei: "860000000000108", type: "FALL", ts, data: {} } });
    await demo.esperarAlerta("org-los-aromos", "R02_CAIDA", "Sergio Lillo", 10_000);
  });

  test("la gota del dock se arrastra a otra sección, y tocar sigue funcionando", async ({ page }) => {
    await entrar(page, "rodrigo@familia.demo", HOY);
    const dock = page.getByRole("navigation", { name: "Secciones" });
    const hoy = (await dock.getByRole("link", { name: "Hoy" }).boundingBox())!;
    const circulo = (await dock.getByRole("link", { name: "Círculo" }).boundingBox())!;
    const lente = dock.locator(".lente");
    const y = hoy.y + hoy.height / 2;
    await quieto(page);
    await page.mouse.move(hoy.x + 20, y);
    await page.mouse.down();
    await page.mouse.move(hoy.x + 30, y);
    await page.mouse.move(hoy.x + 70, y);
    expect(Math.abs((await lente.boundingBox())!.x - hoy.x - 40)).toBeLessThan(8); // sigue el dedo
    await page.mouse.move(circulo.x + 20, y, { steps: 8 });
    await page.waitForTimeout(150); // sin envión
    await page.mouse.move(circulo.x + 21, y);
    await page.mouse.up();
    await expect(page).toHaveURL(/circulo$/);
    await expect.poll(async () => Math.abs((await lente.boundingBox())!.x - circulo.x)).toBeLessThan(2);
    await dock.getByRole("link", { name: "Hoy" }).click();
    await expect(page).toHaveURL(/hoy$/);
  });

  test("la hoja baja con el dedo: poco vuelve, harto cierra y devuelve el foco", async ({ page }) => {
    await entrar(page, "paula@losaromos.demo", TURNO);
    const abrir = page.getByRole("button", { name: "Resolver" }).first();
    await abrir.click();
    const hoja = page.getByRole("dialog");
    await quieto(page);
    const caja = (await hoja.boundingBox())!;
    const bajar = async (px: number) => {
      await page.mouse.move(150, caja.y + 20);
      await page.mouse.down();
      await page.mouse.move(150, caja.y + 40);
      await page.mouse.move(150, caja.y + 40 + px, { steps: 6 });
      await page.waitForTimeout(150);
      await page.mouse.move(150, caja.y + 41 + px);
      await page.mouse.up();
    };
    await bajar(60);
    await expect.poll(async () => Math.abs((await hoja.boundingBox())!.y - caja.y)).toBeLessThan(2);
    await bajar(caja.height * 0.6);
    await expect(hoja).toHaveCount(0);
    await expect(abrir).toBeFocused();
  });

  for (const [caso, ancho, letra] of [["pantalla de 320 px", 320, "100%"], ["letra al 150 %", 390, "150%"]] as const)
    test(`la barra y el dock no se enciman · ${caso}`, async ({ page }) => {
      await page.setViewportSize({ width: ancho, height: 700 });
      for (const [quien, ruta] of [["paula@losaromos.demo", TURNO], ["rodrigo@familia.demo", HOY]] as const) {
        await entrar(page, quien, ruta);
        await page.addStyleTag({ content: `html { font-size: ${letra} }` });
        await quieto(page);
        const problemas = await page.evaluate(() => {
          const visibles = [...document.querySelectorAll<HTMLElement>("header a, header button, nav a")].filter((e) => e.offsetWidth);
          // El contenido real de cada control (texto e íconos), no solo su caja
          const cajas = visibles.map((e) => {
            const partes = [...e.childNodes]
              .filter((n) => !(n instanceof HTMLElement && n.classList.contains("sr-only")))
              .map((n) => {
                const r = document.createRange();
                if (n instanceof Element && n.lastElementChild?.classList.contains("sr-only")) return n.getBoundingClientRect();
                r.selectNode(n);
                return r.getBoundingClientRect();
              })
              .filter((r) => r.width > 0);
            const de = (f: (r: DOMRect) => number, m: typeof Math.min) => m(...partes.map(f));
            return { t: e.textContent ?? "", left: de((r) => r.left, Math.min), right: de((r) => r.right, Math.max), top: de((r) => r.top, Math.min), bottom: de((r) => r.bottom, Math.max) };
          });
          const choques = cajas.flatMap((a, i) =>
            cajas.slice(i + 1).filter((b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1).map((b) => `${a.t} × ${b.t}`),
          );
          return { choques, desborde: document.documentElement.scrollWidth - innerWidth };
        });
        expect(problemas).toEqual({ choques: [], desborde: 0 });
      }
    });
});
