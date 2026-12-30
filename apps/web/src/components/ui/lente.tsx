"use client";
// La gota de vidrio que marca lo elegido en una barra, un dock o un control segmentado: en vez de prender y apagar cada
// opción, una sola pieza viaja entre ellas con un resorte interrumpible. Con `arrastrable` se puede tomar y soltar sobre
// otra opción. Es decorativa: el estado real lo dan aria-current / data-state de cada opción.
import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";
import { elastico, enReposo, movimientoReducido, pasoResorte, proyectar, velocidad, type Punto } from "@/lib/resorte";

const ACTIVA = '[aria-current="page"], [data-state="on"], [data-state="active"]';

/** Va como primer hijo de la pista (que debe ser `relative`); las opciones, enlaces o botones, encima con `z-[1]`. */
export function Lente({ className, arrastrable, enLista }: { className?: string; arrastrable?: boolean; /** La pista es un `<ul>`: la gota tiene que ser `<li>`. */ enLista?: boolean }) {
  const Tag = enLista ? "li" : "span";
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const lente = ref.current;
    const pista = lente?.parentElement;
    if (!lente || !pista) return;
    const opciones = () => [...pista.querySelectorAll<HTMLElement>("a, button")];
    // offsetLeft y no getBoundingClientRect: no lo altera la animación de entrada de la página.
    const caja = (el: HTMLElement) => {
      let x = 0;
      let y = 0;
      for (let n: HTMLElement | null = el; n && n !== pista; n = n.offsetParent as HTMLElement | null) {
        x += n.offsetLeft;
        y += n.offsetTop;
      }
      return { x, y, w: el.offsetWidth, h: el.offsetHeight };
    };

    let x: Punto = { x: 0, v: 0 };
    let w: Punto = { x: 0, v: 0 };
    let destino: { x: number; y: number; w: number; h: number } | null = null;
    let rebote = 1;
    let cuadro = 0;
    let antes = 0;
    let visible = false;
    let gesto: { id: number; x0: number; agarre: number; activo: boolean; muestras: { t: number; p: number }[] } | null = null;
    let tragarClic = false;

    const pintar = () => {
      // Al correr se estira un poco en el sentido del movimiento, como una gota.
      const estira = Math.min(0.1, Math.abs(x.v) / 9000);
      const alza = gesto?.activo ? 1.05 : 1;
      lente.style.width = `${w.x}px`;
      lente.style.transform = `translate3d(${x.x}px, ${destino?.y ?? 0}px, 0) scale(${alza + estira}, ${alza - estira * 0.6})`;
    };
    const animar = (t: number) => {
      cuadro = 0;
      if (!destino) return;
      const dt = Math.min(0.05, (t - antes) / 1000 || 1 / 60);
      antes = t;
      if (!gesto?.activo) x = pasoResorte(x, destino.x, dt, rebote);
      w = pasoResorte(w, destino.w, dt);
      const quieto = !gesto?.activo && enReposo(x, destino.x) && enReposo(w, destino.w);
      if (quieto) {
        x = { x: destino.x, v: 0 };
        w = { x: destino.w, v: 0 };
        rebote = 1;
      }
      pintar();
      if (!quieto && !gesto?.activo) cuadro = requestAnimationFrame(animar);
    };
    const mover = () => {
      if (cuadro) return;
      antes = performance.now();
      cuadro = requestAnimationFrame(animar);
    };
    const irA = (el: HTMLElement | null, saltar = false) => {
      if (!el || !el.offsetWidth) {
        visible = false;
        lente.style.opacity = "0";
        return;
      }
      destino = caja(el);
      lente.style.height = `${destino.h}px`;
      if (!visible || saltar || movimientoReducido()) {
        x = { x: destino.x, v: 0 };
        w = { x: destino.w, v: 0 };
        pintar();
      } else mover();
      visible = true;
      lente.style.opacity = "1";
    };
    const activa = () => pista.querySelector<HTMLElement>(ACTIVA);

    irA(activa());
    const cambios = new MutationObserver(() => irA(activa()));
    cambios.observe(pista, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-current", "data-state"] });
    const tamano = new ResizeObserver(() => !gesto?.activo && irA(activa(), true));
    tamano.observe(pista);
    // Un contador que aparece ensancha una opción sin cambiar la pista. Si la gota va en camino, solo se corrige el destino.
    const ancho = new ResizeObserver(() => !gesto?.activo && irA(activa()));
    opciones().forEach((o) => ancho.observe(o));

    const limpiar = () => {
      cancelAnimationFrame(cuadro);
      cambios.disconnect();
      tamano.disconnect();
      ancho.disconnect();
    };
    if (!arrastrable) return limpiar;

    const posicion = (e: PointerEvent) => e.clientX - pista.getBoundingClientRect().left;
    const abajo = (e: PointerEvent) => {
      tragarClic = false;
      if (e.button !== 0 || !e.isPrimary || !activa()?.contains(e.target as Node)) return;
      const p = posicion(e);
      gesto = { id: e.pointerId, x0: p, agarre: p - x.x, activo: false, muestras: [{ t: e.timeStamp, p }] };
    };
    const arrastrar = (e: PointerEvent) => {
      if (!gesto || e.pointerId !== gesto.id || !destino) return;
      const p = posicion(e);
      if (!gesto.activo) {
        if (Math.abs(p - gesto.x0) < 8) return; // un toque con pulso tembloroso no es un arrastre
        gesto.activo = true;
        gesto.agarre += p - gesto.x0; // sin salto al superar el umbral
        pista.setPointerCapture(e.pointerId);
      }
      gesto.muestras = [...gesto.muestras.slice(-11), { t: e.timeStamp, p }];
      const cajas = opciones().map(caja);
      const min = Math.min(...cajas.map((c) => c.x));
      const max = Math.max(...cajas.map((c) => c.x + c.w)) - w.x;
      const libre = p - gesto.agarre;
      x.x = libre < min ? min + elastico(libre - min, w.x) : libre > max ? max + elastico(libre - max, w.x) : libre;
      x.v = velocidad(gesto.muestras);
      pintar();
    };
    const soltar = (e: PointerEvent) => {
      if (!gesto || e.pointerId !== gesto.id) return;
      const g = gesto;
      gesto = null;
      if (!g.activo) return;
      tragarClic = e.type === "pointerup"; // el navegador igual manda un clic al soltar
      const v = e.type === "pointerup" ? velocidad(g.muestras) : 0;
      const centro = x.x + w.x / 2 + proyectar(v);
      const cerca = opciones()
        .map((el) => ({ el, d: Math.abs(caja(el).x + el.offsetWidth / 2 - centro) }))
        .sort((a, b) => a.d - b.d)[0]?.el;
      const elegida = e.type === "pointerup" && cerca ? cerca : activa();
      rebote = Math.abs(v) > 200 ? 0.8 : 1; // rebota solo si venía con envión
      x.v = v;
      irA(elegida ?? null);
      if (elegida && elegida !== activa()) elegida.click();
    };
    const clic = (e: MouseEvent) => {
      if (!tragarClic || !e.isTrusted) return;
      tragarClic = false;
      e.preventDefault();
      e.stopPropagation();
    };
    const nada = (e: Event) => e.preventDefault();
    pista.style.touchAction = "pan-y";
    pista.addEventListener("pointerdown", abajo);
    pista.addEventListener("pointermove", arrastrar);
    pista.addEventListener("pointerup", soltar);
    pista.addEventListener("pointercancel", soltar);
    pista.addEventListener("click", clic, true);
    pista.addEventListener("dragstart", nada);
    return () => {
      limpiar();
      pista.removeEventListener("pointerdown", abajo);
      pista.removeEventListener("pointermove", arrastrar);
      pista.removeEventListener("pointerup", soltar);
      pista.removeEventListener("pointercancel", soltar);
      pista.removeEventListener("click", clic, true);
      pista.removeEventListener("dragstart", nada);
    };
  }, [arrastrable]);
  return <Tag ref={ref as React.Ref<never>} aria-hidden className={cn("lente pointer-events-none absolute left-0 top-0 rounded-full opacity-0", className)} />;
}
