// Sin "use client": el layout (componente de servidor) inserta este script en <head>.
export const CLAVE_TEMA = "vesta-tema";
export const CLARO_SISTEMA = "(prefers-color-scheme: light)";

/** Se ejecuta en <head> antes de pintar: sin parpadeo del tema equivocado. */
export const SCRIPT_TEMA = `(function(){try{var p=localStorage.getItem("${CLAVE_TEMA}");var t=p==="claro"||p==="oscuro"?p:(matchMedia("${CLARO_SISTEMA}").matches?"claro":"oscuro");document.documentElement.dataset.tema=t}catch(e){document.documentElement.dataset.tema="oscuro"}})()`;
