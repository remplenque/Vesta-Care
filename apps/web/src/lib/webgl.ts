"use client";
import { useSyncExternalStore } from "react";

let puede: boolean | null = null;
/** ¿Hay WebGL 2? Se pregunta una vez: cada intento gasta un contexto y el navegador da pocos. */
function hayWebGL() {
  if (puede == null) {
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      puede = !!gl;
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      puede = false;
    }
  }
  return puede;
}
const nunca = () => () => {};

/** false en un equipo que no puede dibujar en 3D. En el servidor se asume que sí. */
export const useWebGL = () => useSyncExternalStore(nunca, hayWebGL, () => true);
