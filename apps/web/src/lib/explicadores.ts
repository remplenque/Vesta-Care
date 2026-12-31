/** Explicadores interactivos (HTML autocontenido en /public/explicadores, generados con skills de Claude). */
export interface Explicador {
  slug: string;
  titulo: string;
  resumen: string;
  skill: string;
  publico: "todos" | "equipo" | "familia";
  /** Dibuja con WebGL: sin él se avisa en vez de mostrar una pantalla vacía. */
  webgl?: boolean;
}

export const EXPLICADORES: Explicador[] = [
  { slug: "como-funciona", titulo: "Cómo funciona Vesta", resumen: "Del reloj a la pantalla del turno: cada pieza del recorrido de un dato, en una maqueta isométrica.", skill: "anatomy", publico: "todos" },
  { slug: "arquitectura", titulo: "Arquitectura del sistema", resumen: "Componentes, secuencia de una alerta, estados y modelo de datos, en diagramas navegables.", skill: "seecode", publico: "equipo" },
  { slug: "ciclo-alerta", titulo: "La vida de una alerta", resumen: "Abierta, reconocida, escalada, resuelta: los estados reales de cada alerta y qué la hace avanzar.", skill: "seecode", publico: "equipo" },
  { slug: "deteccion-caidas", titulo: "Cómo el reloj detecta una caída", resumen: "El acelerómetro por dentro: caída libre, impacto y quietud, la regla R02 paso a paso.", skill: "teardown", publico: "todos", webgl: true },
  { slug: "reloj-4g", titulo: "El reloj SOS 4G, despiezado", resumen: "Ábrelo por capas y mira cuánto dura la batería según cada cuánto reporta, y qué pasa si pierde la señal.", skill: "machine", publico: "todos", webgl: true },
  { slug: "pulso-optico", titulo: "Cómo un reloj mide el pulso", resumen: "La luz verde entra a la piel, cada latido absorbe un poco más y el reloj cuenta esas ondas.", skill: "anima", publico: "familia" },
  { slug: "dotacion-turno", titulo: "¿Cuánta gente necesita un turno?", resumen: "El turno de noche como una línea: alertas y rondas pasan por el panel y las cuidadoras. Suma una persona y mira la espera.", skill: "factory", publico: "equipo", webgl: true },
];

export const explicador = (slug: string) => EXPLICADORES.find((e) => e.slug === slug);
