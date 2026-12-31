"use client";
// WebSocket por organización con reconexión exponencial. Códigos 4401/4403/4404 → sin acceso (no reintenta).
import { useEffect } from "react";
import { urlWs, WS_RENOVAR } from "./api";
import { useSesion } from "./sesion";
import { useVivo } from "./vivo";
import type { MensajeWs } from "./tipos";

/** Una red que se cae no cierra el socket: sin preguntar, la pantalla seguiría "en vivo" con datos viejos. */
const PREGUNTAR_MS = 12_000;
const ESPERAR_MS = 8_000;

let reintentar = () => {};
/** "Reintentar ahora": no espera el próximo intento. */
export const reconectarYa = () => reintentar();

export function useSocketOrg(slug: string | null, usuarioId: string | null) {
  useEffect(() => {
    if (!slug) return;
    const { reiniciar, aplicar, setConexion } = useVivo.getState();
    reiniciar(slug, usuarioId);
    let ws: WebSocket | null = null;
    let intento = 0;
    let cerrado = false;
    let ultimo = 0; // cuándo llegó algo por última vez
    let preguntado = 0; // cuándo se mandó un ping que sigue sin respuesta
    let timer: ReturnType<typeof setTimeout> | null = null;
    // Con el reloj a x60 llegan decenas de mensajes por segundo: se aplican juntos una vez por cuadro
    // (un solo render). Las alertas no esperan, y con la pestaña oculta no hay cuadros: se aplica al tiro.
    const cola: MensajeWs[] = [];
    let cuadro = 0;
    const vaciar = () => {
      cuadro = 0;
      for (const m of cola.splice(0)) aplicar(m);
    };

    const abrir = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      const este = new WebSocket(urlWs(`/ws/orgs/${slug}`));
      ws = este;
      ultimo = Date.now();
      preguntado = 0;
      este.onopen = () => {
        intento = 0;
      };
      este.onmessage = (e) => {
        if (ws !== este) return;
        ultimo = Date.now();
        preguntado = 0;
        let m: MensajeWs;
        try {
          m = JSON.parse(e.data);
        } catch {
          return;
        }
        if (m.t === "pong") return;
        cola.push(m);
        if (m.t === "alerta" || document.hidden) {
          if (cuadro) cancelAnimationFrame(cuadro);
          vaciar();
        } else if (!cuadro) cuadro = requestAnimationFrame(vaciar);
        if (m.t === "recargar" || m.t === "reset" || m.t === "traslado") ws?.send(JSON.stringify({ t: "snapshot" }));
      };
      este.onclose = (e) => {
        if (cerrado || ws !== este) return;
        if (e.code === WS_RENOVAR) {
          abrir();
          return;
        }
        if (e.code === 4401) {
          useSesion.getState().vencer();
          return;
        }
        if (e.code === 4403 || e.code === 4404) {
          setConexion("sin_acceso", "No tienes acceso a esta organización.");
          return;
        }
        perdida();
      };
    };
    const perdida = () => {
      setConexion("reconectando");
      const espera = Math.min(8000, 500 * 2 ** intento++);
      timer = setTimeout(abrir, espera);
    };
    /** Suelta el socket actual sin esperar su cierre, que con la red caída puede tardar minutos. */
    const soltar = () => {
      const viejo = ws;
      ws = null;
      viejo?.close();
    };
    reintentar = () => {
      if (cerrado || ws?.readyState === WebSocket.CONNECTING) return;
      soltar();
      abrir();
    };
    const sinRed = () => {
      if (!ws) return;
      soltar();
      if (timer) clearTimeout(timer);
      perdida();
    };
    const latido = setInterval(() => {
      if (ws?.readyState !== WebSocket.OPEN) return;
      const t = Date.now();
      // Se cuenta desde la pregunta, no desde el último dato: con la pestaña oculta este reloj corre una vez por minuto.
      if (preguntado) {
        if (t - preguntado > ESPERAR_MS) sinRed();
      } else if (t - ultimo > PREGUNTAR_MS) {
        preguntado = t;
        ws.send(JSON.stringify({ t: "ping" }));
      }
    }, 4000);
    const volvioLaRed = () => reintentar();
    window.addEventListener("online", volvioLaRed);
    window.addEventListener("offline", sinRed);
    abrir();
    const visible = () => {
      if (document.visibilityState === "visible" && ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: "snapshot" }));
    };
    document.addEventListener("visibilitychange", visible);
    return () => {
      cerrado = true;
      reintentar = () => {};
      clearInterval(latido);
      window.removeEventListener("online", volvioLaRed);
      window.removeEventListener("offline", sinRed);
      if (cuadro) cancelAnimationFrame(cuadro);
      document.removeEventListener("visibilitychange", visible);
      if (timer) clearTimeout(timer);
      ws?.close();
    };
  }, [slug, usuarioId]);
}
