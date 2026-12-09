// Ayudas de los e2e: control del simulador, sesión demo y esperas sobre la API (mismo origen que la web).
import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const PASSWORD = "vesta1234";

export interface Alerta {
  id: string;
  regla: string;
  severidad: "critica" | "atencion" | "info";
  estado: "abierta" | "reconocida" | "resuelta";
  persona_nombre: string;
  zona: string | null;
  abierta_en: string;
  escalada_en: string | null;
  reconocida_en: string | null;
  resuelta_en: string | null;
}

export interface Persona {
  id: string;
  ref: string;
  nombre_corto: string;
  zona: string | null;
  sin_datos: boolean;
  ubicacion_autorizada: boolean;
  afuera_desde: string | null;
}

export class Demo {
  private tokens = new Map<string, string>();
  constructor(private request: APIRequestContext) {}

  private async json<T>(r: Awaited<ReturnType<APIRequestContext["get"]>>): Promise<T> {
    expect(r.ok(), `${r.url()} → ${r.status()} ${await r.text()}`).toBeTruthy();
    return (await r.json()) as T;
  }

  /** Vuelve al seed (24 h de historial) con el reloj en x1. */
  async reset() {
    await this.json(await this.request.post("/api/sim/reset", { timeout: 60_000 }));
    this.tokens.clear();
  }

  /** Inicia un escenario y devuelve el instante virtual en que empezó. */
  async iniciar(eid: string): Promise<Date> {
    const r = await this.json<{ escenario_activo: { inicio: string } }>(await this.request.post(`/api/sim/escenarios/${eid}/iniciar`));
    return new Date(r.escenario_activo.inicio);
  }

  async velocidad(x: 1 | 10 | 60 | 360) {
    await this.json(await this.request.post("/api/sim/velocidad", { data: { x } }));
  }

  async ahora(): Promise<Date> {
    const r = await this.json<{ ahora: string }>(await this.request.get("/api/sim/estado"));
    return new Date(r.ahora);
  }

  async token(email: string): Promise<string> {
    const guardado = this.tokens.get(email);
    if (guardado) return guardado;
    const r = await this.json<{ token: string }>(await this.request.post("/api/auth/demo-login", { data: { email, password: PASSWORD } }));
    this.tokens.set(email, r.token);
    return r.token;
  }

  async get<T>(ruta: string, como = "paula@losaromos.demo"): Promise<T> {
    return this.json<T>(await this.request.get(`/api/${ruta}`, { headers: { authorization: `Bearer ${await this.token(como)}` } }));
  }

  async post<T>(ruta: string, data: unknown, como = "paula@losaromos.demo"): Promise<T> {
    return this.json<T>(await this.request.post(`/api/${ruta}`, { data, headers: { authorization: `Bearer ${await this.token(como)}` } }));
  }

  alertas(org: string, como?: string) {
    return this.get<Alerta[]>(`orgs/${org}/alertas`, como);
  }

  async persona(org: string, ref: string, como?: string): Promise<Persona> {
    const ps = await this.get<Persona[]>(`orgs/${org}/personas`, como);
    const p = ps.find((x) => x.ref === ref);
    expect(p, `persona ${ref} en ${org}`).toBeTruthy();
    return p!;
  }

  /** Espera a que aparezca una alerta de esa regla para esa persona (por nombre corto). */
  async esperarAlerta(org: string, regla: string, nombre: string, timeout = 30_000, como?: string): Promise<Alerta> {
    let hallada: Alerta | undefined;
    await expect
      .poll(async () => {
        hallada = (await this.alertas(org, como)).find((a) => a.regla === regla && a.persona_nombre === nombre);
        return !!hallada;
      }, { timeout, intervals: [300] })
      .toBe(true);
    return hallada!;
  }
}

/** Entra con el atajo de la demo y espera a que la ruta cargue. */
export async function entrar(page: Page, email: string, ruta: string) {
  await page.goto(`/entrar?como=${encodeURIComponent(email)}&ir=${encodeURIComponent(ruta)}`);
  await page.waitForURL((u) => u.pathname === ruta.split("?")[0], { timeout: 30_000 });
}
