"use client";
// WebSocket por organización con reconexión exponencial. Códigos 4401/4403/4404 → sin acceso (no reintenta).
import { useEffect } from "react";
import { token, urlWs, WS_RENOVAR } from "./api";
import { useVivo } from "./vivo";
import type { MensajeWs } from "./tipos";

export function useSocketOrg(slug: string | null, usuarioId: string | null) {
  useEffect(() => {
    if (!slug) return;
    const { reiniciar, aplicar, setConexion } = useVivo.getState();
    reiniciar(slug, usuarioId);
    let ws: WebSocket | null = null;
    let intento = 0;
    let cerrado = false;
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
      const tk = token();
      if (!tk) {
        setConexion("sin_acceso", "Tu sesión terminó. Vuelve a entrar.");
        return;
      }
      ws = new WebSocket(urlWs(`/ws/orgs/${slug}?token=${encodeURIComponent(tk)}`));
      ws.onopen = () => {
        intento = 0;
      };
      ws.onmessage = (e) => {
        let m: MensajeWs;
        try {
          m = JSON.parse(e.data);
        } catch {
          return;
        }
        cola.push(m);
        if (m.t === "alerta" || document.hidden) {
          if (cuadro) cancelAnimationFrame(cuadro);
          vaciar();
        } else if (!cuadro) cuadro = requestAnimationFrame(vaciar);
        if (m.t === "recargar" || m.t === "reset" || m.t === "traslado") ws?.send(JSON.stringify({ t: "snapshot" }));
      };
      ws.onclose = (e) => {
        if (cerrado) return;
        if (e.code === WS_RENOVAR) {
          abrir();
          return;
        }
        if (e.code === 4401 || e.code === 4403 || e.code === 4404) {
          setConexion(
            "sin_acceso",
            e.code === 4401 ? "Tu sesión terminó. Vuelve a entrar." : "No tienes acceso a esta organización.",
          );
          return;
        }
        setConexion("reconectando");
        const espera = Math.min(8000, 500 * 2 ** intento++);
        timer = setTimeout(abrir, espera);
      };
    };
    abrir();
    const visible = () => {
      if (document.visibilityState === "visible" && ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: "snapshot" }));
    };
    document.addEventListener("visibilitychange", visible);
    return () => {
      cerrado = true;
      if (cuadro) cancelAnimationFrame(cuadro);
      document.removeEventListener("visibilitychange", visible);
      if (timer) clearTimeout(timer);
      ws?.close();
    };
  }, [slug, usuarioId]);
}
