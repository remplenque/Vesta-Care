import { describe, expect, it } from "vitest";
import { conPrevio, esDeLoMismo } from "./previo";

describe("datos previos mientras carga", () => {
  it("los conserva cuando solo cambia lo que refresca", () => {
    expect(esDeLoMismo(["bitacora", "los-aromos", "desde=2"], ["bitacora", "los-aromos", "desde=1"])).toBe(true);
    expect(esDeLoMismo(["tendencia", "jorge", "fc", "7d"], ["tendencia", "jorge", "fc", "24h"], 3)).toBe(true);
  });
  it("no muestra los de otra persona, otra residencia u otra métrica", () => {
    expect(esDeLoMismo(["eventos", "jorge", 80], ["eventos", "marta", 80])).toBe(false);
    expect(esDeLoMismo(["bitacora", "santa-clara", ""], ["bitacora", "los-aromos", ""])).toBe(false);
    expect(esDeLoMismo(["tendencia", "jorge", "spo2", "24h"], ["tendencia", "jorge", "fc", "24h"], 3)).toBe(false);
  });
  it("sin consulta anterior no hay nada que conservar", () => {
    expect(esDeLoMismo(["ficha", "jorge"], undefined)).toBe(false);
    expect(conPrevio(["ficha", "jorge"]).placeholderData({ nombre: "Marta" }, undefined)).toBeUndefined();
    expect(conPrevio(["ficha", "jorge", 2]).placeholderData("previo", { queryKey: ["ficha", "jorge", 1] })).toBe("previo");
  });
});
