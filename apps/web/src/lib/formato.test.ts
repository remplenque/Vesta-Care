import { describe, expect, it } from "vitest";
import { duracionSueno, enZona, hace, hora, marcaCuidado, minutosDesde, num, textoSenal } from "./formato";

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

describe("textoSenal", () => {
  const reloj = {} as NonNullable<Parameters<typeof textoSenal>[0]["dispositivo"]>;
  it("distingue no tener reloj, esperar la primera señal y la última recibida", () => {
    expect(textoSenal({ dispositivo: null, ultima_senal: null }, AHORA)).toBe("Sin reloj");
    expect(textoSenal({ dispositivo: reloj, ultima_senal: null }, AHORA)).toBe("Esperando la primera señal");
    expect(textoSenal({ dispositivo: reloj, ultima_senal: antes(12) }, AHORA)).toBe("hace 12 min");
  });
});

describe("marcaCuidado y duración", () => {
  it("escribe las marcas con tilde y en minúscula o mayúscula inicial", () => {
    expect(marcaCuidado("riesgo_caida")).toBe("riesgo de caída");
    expect(marcaCuidado("riesgo_caida", true)).toBe("Riesgo de caída");
  });
  it("no llega nunca a 60 minutos", () => expect(duracionSueno(479.6)).toMatch(/^8 h/));
});
