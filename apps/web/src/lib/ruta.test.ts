import { describe, expect, it } from "vitest";
import { rutaInterna } from "./ruta";

describe("rutaInterna", () => {
  it("acepta rutas de la app con sus parámetros", () => {
    expect(rutaInterna("/eleam/los-aromos/registro?ver=traslados#t")).toBe("/eleam/los-aromos/registro?ver=traslados#t");
  });
  it("rechaza lo que sale a otro sitio", () => {
    for (const r of ["//malo.cl", "/\\malo.cl", "/\t/malo.cl", "https://malo.cl", "javascript:alert(1)", "malo.cl", "", null])
      expect(rutaInterna(r), String(r)).toBeNull();
  });
});
