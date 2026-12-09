import { describe, expect, it } from "vitest";
import { duracionSueno, enZona, hace, hora, minutosDesde, num } from "./formato";

const AHORA = Date.parse("2026-12-09T15:00:00Z");
const antes = (min: number) => new Date(AHORA - min * 60_000).toISOString();

describe("hace", () => {
  it("dice «ahora» bajo 45 s y «sin datos» sin fecha", () => {
    expect(hace(new Date(AHORA - 30_000).toISOString(), AHORA)).toBe("ahora");
    expect(hace(null, AHORA)).toBe("sin datos");
  });
  it("cuenta minutos, horas con minutos (bajo 6 h) y días", () => {
    expect(hace(antes(12), AHORA)).toBe("hace 12 min");
    expect(hace(antes(2 * 60 + 25), AHORA)).toBe("hace 2 h 25 min");
    expect(hace(antes(8 * 60 + 25), AHORA)).toBe("hace 8 h");
    expect(hace(antes(26 * 60), AHORA)).toBe("ayer");
    expect(hace(antes(3 * 24 * 60), AHORA)).toBe("hace 3 días");
  });
  it("no devuelve tiempos negativos si el evento viene del futuro (reloj adelantado)", () => {
    expect(hace(antes(-5), AHORA)).toBe("ahora");
    expect(minutosDesde(antes(-5), AHORA)).toBe(0);
  });
});

describe("enZona", () => {
  const zonas = [{ id: "H4", nombre: "Habitación 4" }] as Parameters<typeof enZona>[0];
  it("arma la frase sin repetir «En»", () => {
    expect(enZona(zonas, "H4")).toBe("En Habitación 4");
    expect(enZona(zonas, "casa")).toBe("En casa");
    expect(enZona(zonas, "fuera")).toBe("Fuera de la residencia");
    expect(enZona(zonas, null)).toBeNull();
  });
});

describe("formato es-CL", () => {
  it("separa miles con punto y decimales con coma", () => {
    expect(num(2488)).toBe("2.488");
    expect(num(0.74, 1)).toBe("0,7");
    expect(num(null)).toBe("—");
  });
  it("muestra la hora de Santiago en 24 h", () => {
    expect(hora("2026-12-09T13:42:00Z")).toBe("10:42"); // verano: UTC−3
  });
  it("escribe el sueño en horas y minutos", () => {
    expect(duracionSueno(270)).toBe("4 h 30 min");
    expect(duracionSueno(480)).toBe("8 h");
    expect(duracionSueno(null)).toBe("—");
  });
});
