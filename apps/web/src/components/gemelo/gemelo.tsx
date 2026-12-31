"use client";
// Gemelo de la residencia: una maqueta de arquitectura sobre su terreno (pasto, árboles, sendero), con muebles que
// dicen qué es cada sala. De día, muros blancos; de noche, muros de vidrio con filo de luz. Spec §10.
import { CameraControls, CameraControlsImpl, Instance, Instances } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore, type RefObject } from "react";
import {
  Box3,
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  MathUtils,
  Object3D,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type Group,
  type InstancedMesh,
  type Mesh,
  type MeshBasicMaterial,
} from "three";
import type { Alerta, Estado, Persona, Plano, Severidad, Zona } from "@/lib/tipos";
import { useTema } from "@/lib/tema";
import { centro, limites, muros, posicionesMarcadores, GROSOR_MURO, type Limites } from "./geometria";
import { azar, bancasPatio, muebles, parcela, sendero, vegetacion, type MaterialMueble, type Mueble, type Parcela, type Planta } from "./entorno";
import { ESTADO_TOKEN, ZONA_TOKEN, color, numero } from "./colores";
import { textura, type TipoTextura } from "./texturas";
import { PersonaAvatar } from "@/components/vesta/persona-avatar";
import { cn } from "@/lib/cn";

export type ModoGemelo = "2.5d" | "3d";

export interface PropsGemelo {
  plano: Plano;
  personas: Persona[];
  alertas: Alerta[];
  modo: ModoGemelo;
  /** Zona a la que viaja la cámara (clic en una alerta). */
  foco?: string | null;
  seleccion?: string | null;
  onSeleccionar?: (personaId: string) => void;
  piso?: string | null; // null = todos (solo 3D)
  etiqueta: string;
  className?: string;
}

const SEP_PISOS = 3.4;

const MOVIMIENTO_REDUCIDO = "(prefers-reduced-motion: reduce)";
function useMovimientoReducido() {
  return useSyncExternalStore(
    (avisar) => {
      const m = window.matchMedia(MOVIMIENTO_REDUCIDO);
      m.addEventListener("change", avisar);
      return () => m.removeEventListener("change", avisar);
    },
    () => window.matchMedia(MOVIMIENTO_REDUCIDO).matches,
    () => false,
  );
}

/** Severidad más alta abierta por zona. */
function severidadPorZona(alertas: Alerta[]) {
  const orden: Record<Severidad, number> = { critica: 0, atencion: 1, info: 2 };
  const m = new Map<string, Severidad>();
  for (const a of alertas) {
    if (a.estado === "resuelta") continue;
    const z = a.zona ?? a.habitacion;
    if (!z || a.severidad === "info") continue;
    const prev = m.get(z);
    if (!prev || orden[a.severidad] < orden[prev]) m.set(z, a.severidad);
  }
  return m;
}

/** Registro compartido: objetos 3D cuya posición se proyecta a la capa DOM (avatares y nombres de zona). */
type Registro = {
  objetos: Map<string, Object3D>;
  elementos: Map<string, HTMLElement>;
  raiz: { current: HTMLDivElement | null };
  /** Zoom (orto) o distancia (persp.) desde el que se muestran los nombres de habitación. */
  umbral: number;
};

export default function Gemelo(props: PropsGemelo) {
  const reducido = useMovimientoReducido();
  const tema = useTema();
  const hayCritica = props.personas.some((p) => p.estado === "critica");
  const orto = props.modo === "2.5d";
  const raiz = useRef<HTMLDivElement>(null);
  // Registro mutable compartido por la escena y la capa DOM: vive en un ref (no en el render).
  const registroRef = useRef<Registro>({ objetos: new Map(), elementos: new Map(), raiz, umbral: 20 });
  const sev = useMemo(() => severidadPorZona(props.alertas), [props.alertas]);
  const enlazar = (id: string) => (el: HTMLElement | null) => {
    if (el) registroRef.current.elementos.set(id, el);
    else registroRef.current.elementos.delete(id);
  };
  return (
    <div
      data-gemelo
      className={cn("overflow-hidden", props.className)}
      style={{ background: "linear-gradient(180deg, var(--gemelo-cielo-alto), var(--gemelo-cielo-bajo) 70%)" }}
      role="group"
      aria-roledescription="plano"
      aria-label={props.etiqueta}
    >
      {/* El lienzo se rearma al cambiar de modo o de tema: los colores, luces y texturas salen de los tokens. */}
      <Canvas
        key={`${props.modo}-${tema}`}
        shadows="percentage"
        flat
        orthographic={orto}
        dpr={[1, 2]}
        frameloop={hayCritica && !reducido ? "always" : "demand"}
        camera={orto ? { position: [30, 30, 30], zoom: 24, near: -200, far: 400 } : { position: [22, 24, 26], fov: 35, near: 0.5, far: 400 }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        aria-hidden
      >
        <Escena {...props} reducido={reducido} registroRef={registroRef} sev={sev} />
      </Canvas>
      {/* Capa DOM: un solo árbol React, posiciones escritas por frame (sin un root por etiqueta). */}
      <div ref={raiz} data-cerca="1" className="group/capa pointer-events-none absolute inset-0" aria-hidden>
        {props.plano.zonas
          .filter((z) => z.tipo !== "pasillo")
          .map((z) => {
            const s = sev.get(z.id);
            return (
              <span
                key={z.id}
                ref={enlazar(`z:${z.id}`)}
                className={cn(
                  "absolute left-0 top-0 whitespace-nowrap will-change-transform",
                  s === "critica"
                    ? "rounded-full border border-crit/60 bg-fondo/85 px-2 py-0.5 text-caption font-semibold text-crit shadow-crit"
                    : s === "atencion"
                      ? "rounded-full border border-warn/60 bg-fondo/85 px-2 py-0.5 text-caption font-semibold text-warn shadow-1"
                      : z.tipo === "habitacion"
                        ? "halo text-caption font-medium text-text opacity-0 transition-opacity duration-[var(--dur)] group-data-[cerca=1]/capa:opacity-100"
                        : "halo text-caption font-medium text-text",
                )}
                style={{ visibility: "hidden" }}
              >
                {z.nombre}
              </span>
            );
          })}
        {(props.plano.exterior ?? []).map((e) => (
          <span key={e.id} ref={enlazar(`e:${e.id}`)} className="absolute left-0 top-0 halo whitespace-nowrap text-caption font-medium text-text" style={{ visibility: "hidden" }}>
            {e.nombre}
          </span>
        ))}
        {props.personas.map((p) => (
          <button
            key={p.id}
            ref={enlazar(`p:${p.id}`)}
            type="button"
            tabIndex={-1}
            onClick={() => props.onSeleccionar?.(p.id)}
            className={cn(
              "pointer-events-auto absolute left-0 top-0 grid cursor-pointer place-items-center rounded-full bg-fondo p-0.5 shadow-2 will-change-transform after:absolute after:-inset-1 after:rounded-full",
              props.seleccion === p.id && "z-10 shadow-focus",
            )}
            style={{ visibility: "hidden" }}
          >
            <PersonaAvatar iniciales={p.iniciales} estado={p.estado} tamano="sm" />
          </button>
        ))}
      </div>
    </div>
  );
}

const _v = new Vector3();
const _obj = new Vector3();

/** Proyecta cada objeto registrado a píxeles y mueve su elemento DOM (transform). */
function Proyector({ registroRef }: { registroRef: RefObject<Registro> }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const controls = useThree((s) => s.controls) as unknown as { getTarget?: (v: Vector3) => Vector3 } | null;
  useFrame(() => {
    controls?.getTarget?.(_obj);
    const c = camera as unknown as { isOrthographicCamera?: boolean; zoom: number; position: Vector3 };
    const cerca = c.isOrthographicCamera ? c.zoom > registroRef.current.umbral : c.position.distanceTo(_obj) < registroRef.current.umbral;
    const raiz = registroRef.current.raiz.current;
    if (raiz && raiz.dataset.cerca !== (cerca ? "1" : "0")) raiz.dataset.cerca = cerca ? "1" : "0";
    registroRef.current.elementos.forEach((el, id) => {
      const o = registroRef.current.objetos.get(id);
      let vis = !!o;
      for (let a: Object3D | null = o ?? null; a && vis; a = a.parent) vis = a.visible;
      if (!o || !vis) {
        el.style.visibility = "hidden";
        return;
      }
      o.getWorldPosition(_v).project(camera);
      const x = (_v.x * 0.5 + 0.5) * size.width;
      const y = (-_v.y * 0.5 + 0.5) * size.height;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
      el.style.visibility = _v.z < 1 ? "visible" : "hidden";
    });
  });
  return null;
}

/** Registra un objeto 3D bajo un id para la capa DOM. */
function useRegistrar(registroRef: RefObject<Registro>, id: string) {
  return (o: Object3D | null) => {
    if (o) registroRef.current.objetos.set(id, o);
    else registroRef.current.objetos.delete(id);
  };
}

function Escena({
  plano,
  personas,
  modo,
  foco,
  seleccion,
  piso,
  reducido,
  registroRef,
  sev,
}: PropsGemelo & { reducido: boolean; registroRef: RefObject<Registro>; sev: Map<string, Severidad> }) {
  const L = useMemo(() => limites(plano), [plano]);
  const P = useMemo(() => parcela(plano), [plano]);
  const pro = modo === "3d";
  const alturaMuro = pro ? 1.25 : 0.75;
  const pisos = plano.pisos.map((p) => p.id);
  const luces = useMemo(
    () => ({
      ambiente: numero("--gemelo-luz-ambiente", 1.4),
      cielo: numero("--gemelo-luz-cielo", 0.45),
      sol: numero("--gemelo-luz-sol", 1),
    }),
    [],
  );
  const W = P.rect.w;
  const H = P.rect.h;
  const alcance = Math.max(W, H) * 0.72;

  return (
    <>
      <ambientLight intensity={luces.ambiente} />
      <hemisphereLight args={[color("--gemelo-cielo"), color("--gemelo-base"), luces.cielo]} />
      {/* Sol (o luna) desde arriba a la izquierda de la pantalla: las sombras caen hacia atrás y a la derecha. */}
      <directionalLight
        castShadow
        color={color("--gemelo-sol")}
        position={[-W * 0.42, 30, H * 0.5]}
        intensity={luces.sol}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-alcance}
        shadow-camera-right={alcance}
        shadow-camera-top={alcance}
        shadow-camera-bottom={-alcance}
        shadow-camera-near={1}
        shadow-camera-far={120}
        shadow-radius={6}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
      />
      <Camara L={L} pro={pro} foco={foco} plano={plano} reducido={reducido} piso={piso} pisos={pisos} registroRef={registroRef} />
      <Proyector registroRef={registroRef} />
      <Terreno plano={plano} L={L} P={P} />
      {(plano.exterior ?? []).map((e) => (
        <Exterior key={e.id} e={e} L={L} registroRef={registroRef} />
      ))}
      <Vegetacion plano={plano} L={L} P={P} />
      {pisos.map((pid, i) => (
        <PisoGrupo key={pid} indice={i} visible={!pro || piso == null || piso === pid} activo={piso == null || piso === pid} pro={pro} reducido={reducido}>
          {i > 0 && <Losa zonas={plano.zonas.filter((z) => z.piso === pid)} L={L} />}
          <Zonas plano={plano} piso={pid} L={L} sev={sev} />
          <Muros plano={plano} piso={pid} L={L} alto={alturaMuro} />
          <Muebles plano={plano} piso={pid} L={L} />
          <Etiquetas plano={plano} piso={pid} L={L} alto={alturaMuro} registroRef={registroRef} />
          <Marcadores personas={personas} plano={plano} L={L} pro={pro} piso={pid} seleccion={seleccion} reducido={reducido} registroRef={registroRef} />
        </PisoGrupo>
      ))}
    </>
  );
}

/** Pisos apilados (3D): al elegir uno, los demás se separan y se ocultan con una animación suave. */
function PisoGrupo({
  indice,
  visible,
  activo,
  pro,
  reducido,
  children,
}: {
  indice: number;
  visible: boolean;
  activo: boolean;
  pro: boolean;
  reducido: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  const objetivo = pro ? (visible ? indice * SEP_PISOS * (activo ? 1 : 1) : indice * SEP_PISOS + 6) : 0;
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const y = reducido ? objetivo : MathUtils.damp(g.position.y, objetivo, 8, dt);
    g.position.y = y;
    if (Math.abs(y - objetivo) > 0.001) invalidate();
    g.visible = visible || Math.abs(y - objetivo) > 0.2;
  });
  return <group ref={ref}>{children}</group>;
}

/** Geometría de caja con las UV de la cara superior estiradas para que la textura se repita cada `tile` metros. */
function cajaConUV(w: number, h: number, d: number, tile: number): BufferGeometry {
  const g = new BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / tile), uv.getY(i) * (d / tile));
  return g;
}

/** El terreno: un bloque de tierra con pasto encima (la maqueta "sobre la mesa"), la vereda que rodea la casa y el sendero de entrada. */
function Terreno({ plano, L, P }: { plano: Plano; L: Limites; P: Parcela }) {
  const R = P.rect;
  const E = P.edificio;
  const [cx, cz] = centro(R, L);
  const [ex, ez] = centro(E, L);
  const geo = useMemo(() => cajaConUV(R.w, 0.6, R.h, 5), [R.w, R.h]);
  const vereda = useMemo(() => cajaConUV(E.w + 1.8, 0.06, E.h + 1.8, 2), [E.w, E.h]);
  const s = useMemo(() => sendero(plano, P), [plano, P]);
  const geoS = useMemo(() => (s ? cajaConUV(s.rect.w, 0.05, s.rect.h, 2) : null), [s]);
  const pasto = useMemo(() => color("--gemelo-pasto"), []);
  const tierra = useMemo(() => color("--gemelo-tierra"), []);
  const piedra = useMemo(() => color("--gemelo-sendero"), []);
  const [sx, sz] = s ? centro(s.rect, L) : [0, 0];
  return (
    <group>
      <mesh geometry={geo} position={[cx, -0.3, cz]} receiveShadow>
        {/* caras: +x, −x, +y (pasto), −y, +z, −z */}
        <meshStandardMaterial attach="material-0" color={tierra} roughness={1} />
        <meshStandardMaterial attach="material-1" color={tierra} roughness={1} />
        <meshStandardMaterial attach="material-2" color={pasto} map={textura("pasto")} roughness={1} />
        <meshStandardMaterial attach="material-3" color={tierra} roughness={1} />
        <meshStandardMaterial attach="material-4" color={tierra} roughness={1} />
        <meshStandardMaterial attach="material-5" color={tierra} roughness={1} />
      </mesh>
      <mesh geometry={vereda} position={[ex, 0.02, ez]} receiveShadow>
        <meshStandardMaterial color={piedra} map={textura("piedra")} roughness={0.95} />
      </mesh>
      {geoS && (
        <mesh geometry={geoS} position={[sx, 0.015, sz]} receiveShadow>
          <meshStandardMaterial color={piedra} map={textura("piedra")} roughness={0.95} />
        </mesh>
      )}
    </group>
  );
}

/** Losa bajo cada zona de un piso superior (3D): el canto de hormigón que separa los niveles. Solo bajo las zonas, para
 *  que lo que no tiene piso encima (terrazas, patios de luz) deje ver el nivel de abajo. */
function Losa({ zonas, L }: { zonas: Zona[]; L: Limites }) {
  const c = useMemo(() => color("--gemelo-losa"), []);
  return (
    <group>
      {zonas.map((z) => {
        const [x, zz] = centro(z, L);
        return (
          <mesh key={z.id} position={[x, -0.12, zz]} receiveShadow castShadow>
            <boxGeometry args={[z.w + 0.02, 0.24, z.h + 0.02]} />
            <meshStandardMaterial color={c} roughness={1} />
          </mesh>
        );
      })}
    </group>
  );
}

/** Patio exterior: césped más cuidado con borde de piedra y bancas; el ancla del nombre va al centro. */
function Exterior({ e, L, registroRef }: { e: { id: string; nombre: string; x: number; y: number; w: number; h: number }; L: Limites; registroRef: RefObject<Registro> }) {
  const [cx, cz] = centro(e, L);
  const registrar = useRegistrar(registroRef, `e:${e.id}`);
  const geo = useMemo(() => cajaConUV(e.w - 0.5, 0.04, e.h - 0.5, 4), [e.w, e.h]);
  const borde = useMemo(() => color("--gemelo-sendero"), []);
  const t = 0.25;
  return (
    <group>
      <mesh geometry={geo} position={[cx, 0.02, cz]} receiveShadow>
        <meshStandardMaterial color={color("--zona-patio")} map={textura("pasto")} roughness={1} />
      </mesh>
      {(
        [
          [cx, cz - e.h / 2 + t / 2, e.w, t],
          [cx, cz + e.h / 2 - t / 2, e.w, t],
          [cx - e.w / 2 + t / 2, cz, t, e.h],
          [cx + e.w / 2 - t / 2, cz, t, e.h],
        ] as const
      ).map(([x, z, w, h], i) => (
        <mesh key={i} position={[x, 0.05, z]} receiveShadow castShadow>
          <boxGeometry args={[w, 0.1, h]} />
          <meshStandardMaterial color={borde} roughness={0.9} />
        </mesh>
      ))}
      <group ref={registrar} position={[cx, 0.1, cz]} />
    </group>
  );
}

type Instancia = { x: number; y: number; z: number; sx: number; sy: number; sz: number; giro?: number };

/** Muchas copias de una geometría en un solo dibujo (árboles, muebles). Las matrices se escriben una vez. */
function Instanciado({
  items,
  geometria,
  color: c,
  colores,
  sombra = true,
  rugosidad = 1,
  plano = false,
}: {
  items: Instancia[];
  geometria: BufferGeometry;
  color?: Color;
  colores?: Color[];
  sombra?: boolean;
  rugosidad?: number;
  plano?: boolean;
}) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new Object3D();
    items.forEach((it, i) => {
      o.position.set(it.x, it.y, it.z);
      o.scale.set(it.sx, it.sy, it.sz);
      o.rotation.set(0, it.giro ?? 0, 0);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      if (colores) m.setColorAt(i, colores[i % colores.length]);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, [items, colores]);
  if (!items.length) return null;
  return (
    <instancedMesh ref={ref} args={[geometria, undefined, items.length]} castShadow={sombra} receiveShadow>
      <meshStandardMaterial color={colores ? "#ffffff" : c} roughness={rugosidad} flatShading={plano} />
    </instancedMesh>
  );
}

/** Follaje: una esfera abollada (ruido determinista) para que las copas no parezcan bolas perfectas. */
function copaGeometria(semilla: number) {
  const g = new IcosahedronGeometry(1, 3);
  const r = azar(semilla);
  const p = g.attributes.position;
  const ruido = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let f = ruido.get(k);
    if (f == null) {
      f = 0.88 + r() * 0.24;
      ruido.set(k, f);
    }
    p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.92, p.getZ(i) * f);
  }
  g.computeVertexNormals();
  return g;
}

const GEO = {
  caja: new BoxGeometry(1, 1, 1),
  cilindro: new CylinderGeometry(0.5, 0.5, 1, 18),
  tronco: new CylinderGeometry(0.07, 0.11, 1, 8),
  esfera: new SphereGeometry(0.5, 16, 12),
  cono: new ConeGeometry(1, 1, 10),
};

/** Árboles, coníferas, arbustos y flores, cada familia en un solo dibujo instanciado. */
function Vegetacion({ plano, L, P }: { plano: Plano; L: Limites; P: Parcela }) {
  const v = useMemo(() => vegetacion(plano, L, P), [plano, L, P]);
  const copa = useMemo(() => copaGeometria(7), []);
  const copas = useMemo(() => [color("--gemelo-copa-1"), color("--gemelo-copa-2"), color("--gemelo-copa-3")], []);
  const flores = useMemo(() => [color("--gemelo-flor-1"), color("--gemelo-flor-2")], []);
  const capas = useMemo(() => {
    const troncos: Instancia[] = [];
    const follaje: Instancia[] = [];
    const tonos: Color[] = [];
    const conos: Instancia[] = [];
    for (const a of v.arboles) {
      const k = a.escala;
      troncos.push({ x: a.x, y: 0.7 * k, z: a.z, sx: k * 1.4, sy: 1.4 * k, sz: k * 1.4 });
      // Tres masas de follaje: una central alta y dos laterales más bajas.
      const r = azar(Math.round((a.x + 100) * 977 + (a.z + 100) * 131));
      const masas: [number, number, number, number][] = [
        [0, 2.05, 0, 1.0],
        [0.55, 1.65, 0.25, 0.72],
        [-0.45, 1.75, -0.35, 0.68],
      ];
      for (const [dx, dy, dz, rr] of masas) {
        const c = Math.cos(a.giro);
        const s = Math.sin(a.giro);
        const t = rr * k * (0.92 + r() * 0.16);
        follaje.push({ x: a.x + (dx * c - dz * s) * k, y: dy * k, z: a.z + (dx * s + dz * c) * k, sx: t, sy: t, sz: t, giro: a.giro });
        tonos.push(copas[(a.tono + (dx > 0 ? 1 : 0)) % 3]);
      }
    }
    for (const c of v.coniferas) {
      const k = c.escala;
      troncos.push({ x: c.x, y: 0.35 * k, z: c.z, sx: k * 1.6, sy: 0.7 * k, sz: k * 1.6 });
      conos.push({ x: c.x, y: 1.25 * k, z: c.z, sx: 0.95 * k, sy: 1.5 * k, sz: 0.95 * k, giro: c.giro });
      conos.push({ x: c.x, y: 2.15 * k, z: c.z, sx: 0.7 * k, sy: 1.3 * k, sz: 0.7 * k, giro: c.giro });
    }
    const arbustos: Instancia[] = v.arbustos.map((b) => ({ x: b.x, y: 0.28 * b.escala, z: b.z, sx: 0.62 * b.escala, sy: 0.48 * b.escala, sz: 0.62 * b.escala, giro: b.giro }));
    const tonosArbustos = v.arbustos.map((b) => copas[b.tono]);
    const flor: Instancia[] = v.flores.map((f: Planta) => ({ x: f.x, y: 0.12, z: f.z, sx: 0.16 * f.escala, sy: 0.14 * f.escala, sz: 0.16 * f.escala }));
    const tonosFlor = v.flores.map((f) => flores[f.tono]);
    return { troncos, follaje, tonos, conos, arbustos, tonosArbustos, flor, tonosFlor };
  }, [v, copas, flores]);
  return (
    <group>
      <Instanciado items={capas.troncos} geometria={GEO.tronco} color={color("--gemelo-tronco")} />
      <Instanciado items={capas.follaje} geometria={copa} colores={capas.tonos} />
      <Instanciado items={capas.conos} geometria={GEO.cono} color={color("--gemelo-conifera")} plano />
      <Instanciado items={capas.arbustos} geometria={copa} colores={capas.tonosArbustos} />
      <Instanciado items={capas.flor} geometria={GEO.esfera} colores={capas.tonosFlor} sombra={false} />
    </group>
  );
}

const MATERIAL_TOKEN: Record<MaterialMueble, string> = {
  madera: "--gemelo-madera",
  tela: "--gemelo-tela",
  blanco: "--gemelo-blanco",
  sofa: "--gemelo-sofa",
  metal: "--gemelo-metal",
  maceta: "--gemelo-maceta",
  planta: "--gemelo-copa-2",
};

/** Muebles del piso: agrupados por forma y material, un dibujo por grupo. */
const Muebles = memo(function Muebles({ plano, piso, L }: { plano: Plano; piso: string; L: Limites }) {
  const grupos = useMemo(() => {
    const lista: Mueble[] = [...muebles(plano.zonas.filter((z) => z.piso === piso), plano.zonas, L), ...(piso === plano.pisos[0]?.id ? bancasPatio(plano, L) : [])];
    const m = new Map<string, Mueble[]>();
    for (const x of lista) m.set(`${x.forma}:${x.mat}`, [...(m.get(`${x.forma}:${x.mat}`) ?? []), x]);
    return [...m.entries()];
  }, [plano, piso, L]);
  return (
    <group>
      {grupos.map(([clave, items]) => {
        const [forma, mat] = clave.split(":") as [Mueble["forma"], MaterialMueble];
        return (
          <Instanciado
            key={clave}
            items={items}
            geometria={forma === "caja" ? GEO.caja : forma === "cilindro" ? GEO.cilindro : GEO.esfera}
            color={color(MATERIAL_TOKEN[mat])}
            rugosidad={mat === "metal" ? 0.5 : 0.95}
          />
        );
      })}
    </group>
  );
});

const TEXTURA_ZONA: Record<Zona["tipo"], TipoTextura> = {
  habitacion: "madera",
  comedor: "madera",
  estar: "madera",
  enfermeria: "baldosa",
  banos: "baldosa",
  pasillo: "liso",
  hall: "piedra",
  patio: "pasto",
};

const Zonas = memo(function Zonas({ plano, piso, L, sev }: { plano: Plano; piso: string; L: Limites; sev: Map<string, Severidad> }) {
  const zonas = plano.zonas.filter((z) => z.piso === piso);
  return (
    <group>
      {zonas.map((z) => (
        <PisoZona key={z.id} z={z} L={L} s={sev.get(z.id)} />
      ))}
    </group>
  );
});

function PisoZona({ z, L, s }: { z: Zona; L: Limites; s?: Severidad }) {
  const [x, zz] = centro(z, L);
  const geo = useMemo(() => cajaConUV(z.w - 0.02, 0.08, z.h - 0.02, 2), [z.w, z.h]);
  const c = s === "critica" ? "--gemelo-crit-piso" : s === "atencion" ? "--gemelo-warn-piso" : ZONA_TOKEN[z.tipo];
  return (
    <group>
      <mesh geometry={geo} receiveShadow position={[x, 0.04, zz]}>
        <meshStandardMaterial color={color(c)} map={textura(TEXTURA_ZONA[z.tipo])} roughness={0.9} metalness={0} />
      </mesh>
      {s && <BordeAlerta x={x} z={zz} w={z.w} h={z.h} sev={s} />}
    </group>
  );
}

/** Contorno de la zona en alerta (sobre el piso, color de estado). */
function BordeAlerta({ x, z, w, h, sev }: { x: number; z: number; w: number; h: number; sev: Severidad }) {
  const c = color(sev === "critica" ? "--crit-dot" : "--warn-dot");
  const t = 0.09;
  const lados: [number, number, number, number][] = [
    [x, z - h / 2 + t / 2 + 0.05, w - 0.1, t],
    [x, z + h / 2 - t / 2 - 0.05, w - 0.1, t],
    [x - w / 2 + t / 2 + 0.05, z, t, h - 0.1],
    [x + w / 2 - t / 2 - 0.05, z, t, h - 0.1],
  ];
  return (
    <group>
      {lados.map(([px, pz, sw, sh], i) => (
        <mesh key={i} position={[px, 0.085, pz]}>
          <boxGeometry args={[sw, 0.01, sh]} />
          <meshBasicMaterial color={c} />
        </mesh>
      ))}
    </group>
  );
}

const Muros = memo(function Muros({ plano, piso, L, alto }: { plano: Plano; piso: string; L: Limites; alto: number }) {
  const lista = useMemo(() => muros(plano.zonas.filter((z) => z.piso === piso), L), [plano, piso, L]);
  const opacidad = useMemo(() => numero("--gemelo-muro-opacidad", 0.4), []);
  const vidrio = opacidad < 1;
  return (
    <>
      <FiloMuros lista={lista} alto={alto} />
      <Instances limit={Math.max(1, lista.length)} range={lista.length} castShadow receiveShadow>
      <boxGeometry args={[1, 1, 1]} />
      {/* De noche, muros de vidrio (translúcidos, sin escribir profundidad: los residentes se ven a través). De día, muros
          blancos cortados a media altura, como una maqueta de arquitectura. */}
      <meshStandardMaterial
        color={color("--gemelo-muro")}
        roughness={vidrio ? 0.2 : 0.85}
        metalness={vidrio ? 0.05 : 0}
        transparent={vidrio}
        opacity={opacidad}
        depthWrite={!vidrio}
      />
      {lista.map((m, i) => (
        <Instance key={i} position={[m.x, alto / 2 + 0.08, m.z]} rotation={[0, m.rot, 0]} scale={[m.largo, alto, GROSOR_MURO]} />
      ))}
      </Instances>
    </>
  );
});

/** Filo de luz sobre cada muro: la línea brillante que dibuja el plano sobre el bosque oscuro. Una sola malla instanciada. */
function FiloMuros({ lista, alto }: { lista: ReturnType<typeof muros>; alto: number }) {
  const c = useMemo(() => color("--gemelo-filo"), []);
  return (
    <Instances limit={Math.max(1, lista.length)} range={lista.length}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color={c} toneMapped={false} />
      {lista.map((m, i) => (
        <Instance key={i} position={[m.x, alto + 0.09, m.z]} rotation={[0, m.rot, 0]} scale={[m.largo + GROSOR_MURO * 0.02, 0.03, GROSOR_MURO * 1.04]} />
      ))}
    </Instances>
  );
}

/** Anclas de los nombres de zona (borde sur de cada zona, sobre el muro). */
function Etiquetas({ plano, piso, L, alto, registroRef }: { plano: Plano; piso: string; L: Limites; alto: number; registroRef: RefObject<Registro> }) {
  return (
    <group>
      {plano.zonas
        .filter((z) => z.piso === piso && z.tipo !== "pasillo")
        .map((z) => {
          const [x, zz] = centro(z, L);
          return <Ancla key={z.id} registroRef={registroRef} id={`z:${z.id}`} pos={[x, alto + 0.1, zz + z.h / 2 - 0.45]} />;
        })}
    </group>
  );
}

function Ancla({ registroRef, id, pos }: { registroRef: RefObject<Registro>; id: string; pos: [number, number, number] }) {
  const registrar = useRegistrar(registroRef, id);
  return <group ref={registrar} position={pos} />;
}

/** Marcadores: cápsula blanca (Instances) + anillo de estado en la base (Instances) + iniciales (billboard). */
function Marcadores({
  personas,
  plano,
  L,
  pro,
  piso,
  seleccion,
  reducido,
  registroRef,
}: {
  personas: Persona[];
  plano: Plano;
  L: Limites;
  pro: boolean;
  piso: string;
  seleccion?: string | null;
  reducido: boolean;
  registroRef: RefObject<Registro>;
}) {
  const pos = useMemo(() => posicionesMarcadores(personas, plano, L, pro), [personas, plano, L, pro]);
  const aqui = personas.filter((p) => pos.get(p.id)?.piso === piso);
  const colores = useMemo(() => {
    const m: Partial<Record<Estado, Color>> = {};
    (Object.keys(ESTADO_TOKEN) as Estado[]).forEach((e) => (m[e] = color(ESTADO_TOKEN[e])));
    return m as Record<Estado, Color>;
  }, []);
  const blanco = useMemo(() => color("--gemelo-capsula"), []);
  const gris = useMemo(() => color("--gemelo-capsula-off"), []);
  const n = Math.max(1, aqui.length);
  return (
    <group>
      <Instances limit={n} range={aqui.length} castShadow>
        <capsuleGeometry args={[0.3, 0.5, 6, 16]} />
        <meshStandardMaterial roughness={0.9} metalness={0} />
        {aqui.map((p) => (
          <MarcadorCapsula
            key={p.id}
            p={p}
            destino={pos.get(p.id)!}
            col={p.estado === "sin_monitoreo" ? gris : blanco}
            seleccionado={seleccion === p.id}
            reducido={reducido}
          />
        ))}
      </Instances>
      <Instances limit={n} range={aqui.length}>
        <ringGeometry args={[0.42, 0.58, 40]} />
        <meshBasicMaterial toneMapped={false} />
        {aqui
          .filter((p) => p.estado !== "sin_monitoreo")
          .map((p) => (
            <AnilloEstado key={p.id} destino={pos.get(p.id)!} col={colores[p.estado]} reducido={reducido} />
          ))}
      </Instances>
      {aqui.map((p) => (
        <AnclaPersona key={p.id} id={p.id} destino={pos.get(p.id)!} reducido={reducido} registroRef={registroRef} />
      ))}
      {aqui
        .filter((p) => p.estado === "critica")
        .map((p) => (
          <Pulso key={p.id} destino={pos.get(p.id)!} reducido={reducido} />
        ))}
      {seleccion && pos.get(seleccion)?.piso === piso && <Seleccion destino={pos.get(seleccion)!} />}
    </group>
  );
}

type Destino = { x: number; z: number };

/** Mueve un objeto hacia su destino con amortiguación (o corte directo con reduced-motion). */
function useSeguir(ref: React.RefObject<{ position: Vector3 } | null>, d: Destino, y: number, reducido: boolean) {
  const invalidate = useThree((s) => s.invalidate);
  const iniciado = useRef(false);
  useFrame((_, dt) => {
    const o = ref.current;
    if (!o) return;
    if (!iniciado.current || reducido) {
      o.position.set(d.x, y, d.z);
      iniciado.current = true;
      return;
    }
    o.position.x = MathUtils.damp(o.position.x, d.x, 6, dt);
    o.position.z = MathUtils.damp(o.position.z, d.z, 6, dt);
    o.position.y = y;
    if (Math.abs(o.position.x - d.x) + Math.abs(o.position.z - d.z) > 0.002) invalidate();
  });
}

function MarcadorCapsula({
  p,
  destino,
  col,
  seleccionado,
  reducido,
}: {
  p: Persona;
  destino: Destino;
  col: Color;
  seleccionado: boolean;
  reducido: boolean;
}) {
  const ref = useRef<{ position: Vector3 }>(null);
  useSeguir(ref, destino, seleccionado ? 0.68 : 0.6, reducido);
  return (
    <Instance ref={ref as never} color={col} name={p.id} />
  );
}

function AnilloEstado({ destino, col, reducido }: { destino: Destino; col: Color; reducido: boolean }) {
  const ref = useRef<{ position: Vector3; rotation: { x: number } }>(null);
  useSeguir(ref, destino, 0.1, reducido);
  useEffect(() => {
    if (ref.current) ref.current.rotation.x = -Math.PI / 2;
  }, []);
  return <Instance ref={ref as never} color={col} rotation={[-Math.PI / 2, 0, 0]} />;
}

function AnclaPersona({ id, destino, reducido, registroRef }: { id: string; destino: Destino; reducido: boolean; registroRef: RefObject<Registro> }) {
  const ref = useRef<Group>(null);
  const registrar = useRegistrar(registroRef, `p:${id}`);
  useSeguir(ref, destino, 1.35, reducido);
  return (
    <group
      ref={(g) => {
        ref.current = g;
        registrar(g);
      }}
    />
  );
}

/** Anillo expansivo cada 1.6 s (escala 1 → 1.8, opacidad .5 → 0). Con reduced-motion: anillo fijo. */
function Pulso({ destino, reducido }: { destino: Destino; reducido: boolean }) {
  const ref = useRef<Mesh>(null);
  const crit = useMemo(() => color("--crit-dot"), []);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    m.position.set(destino.x, 0.11, destino.z);
    const mat = m.material as MeshBasicMaterial;
    if (reducido) {
      m.scale.setScalar(1.35);
      mat.opacity = 0.6;
      return;
    }
    const t = (clock.elapsedTime % 1.6) / 1.6;
    const e = 1 - (1 - t) ** 3;
    m.scale.setScalar(1 + 0.8 * e);
    mat.opacity = 0.5 * (1 - e);
  });
  return (
    <mesh ref={ref} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.58, 0.72, 48]} />
      <meshBasicMaterial color={crit} transparent toneMapped={false} depthWrite={false} />
    </mesh>
  );
}

function Seleccion({ destino }: { destino: Destino }) {
  const c = useMemo(() => color("--accent-500"), []);
  return (
    <mesh position={[destino.x, 0.105, destino.z]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.66, 0.76, 48]} />
      <meshBasicMaterial color={c} toneMapped={false} />
    </mesh>
  );
}

/** Cámara: 2.5D ortográfica isométrica fija (zoom y pan limitados); 3D orbital con límites. Viaja a la zona en foco. */
function Camara({
  L,
  pro,
  foco,
  plano,
  reducido,
  piso,
  pisos,
  registroRef,
}: {
  L: Limites;
  pro: boolean;
  foco?: string | null;
  plano: Plano;
  reducido: boolean;
  piso?: string | null;
  pisos: string[];
  registroRef: RefObject<Registro>;
}) {
  const ref = useRef<CameraControls>(null);
  const size = useThree((s) => s.size);
  // Extensión proyectada del edificio (sin el exterior) en vista isométrica (azimut 45°).
  const E = useMemo(() => limites({ ...plano, exterior: [] }), [plano]);
  const diag = (E.ancho + E.alto) * Math.SQRT1_2;
  const bx = E.cx - L.cx;
  const bz = -(E.cy - L.cy);
  const zoomBase = Math.max(8, Math.min((size.width * 0.88) / diag, (size.height * 0.9) / (diag * 0.66)));
  const yPiso = pro && piso ? pisos.indexOf(piso) * SEP_PISOS : 0;
  useEffect(() => {
    registroRef.current.umbral = pro ? 26 : zoomBase * 1.3;
  }, [registroRef, pro, zoomBase]);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const A = CameraControlsImpl.ACTION;
    c.smoothTime = reducido ? 0 : 0.28;
    c.draggingSmoothTime = 0.12;
    if (!pro) {
      c.minAzimuthAngle = c.maxAzimuthAngle = Math.PI / 4;
      c.minPolarAngle = c.maxPolarAngle = 0.96;
      c.minZoom = zoomBase * 0.8;
      c.maxZoom = zoomBase * 3.2;
      c.mouseButtons.left = A.TRUCK;
      c.mouseButtons.right = A.TRUCK;
      c.mouseButtons.wheel = A.ZOOM;
      c.touches.one = A.TOUCH_TRUCK;
      c.touches.two = A.TOUCH_ZOOM_TRUCK;
      c.dollyToCursor = true;
      c.setBoundary(new Box3(new Vector3(-L.ancho / 2, -1, -L.alto / 2), new Vector3(L.ancho / 2, 1, L.alto / 2)));
      c.boundaryFriction = 0.2;
      c.setLookAt(30 + bx, 30 * 0.92, 30 + bz, bx, 0, bz, false);
      c.zoomTo(zoomBase, false);
    } else {
      c.minPolarAngle = 0.25;
      c.maxPolarAngle = 1.2; // nunca bajo el piso
      c.minDistance = 8;
      c.maxDistance = Math.max(30, L.ancho * 2);
      c.mouseButtons.left = A.ROTATE;
      c.mouseButtons.right = A.TRUCK;
      c.mouseButtons.wheel = A.DOLLY;
      const k = 1.3; // un poco más lejos: se ve el edificio completo sobre su terreno
      c.setLookAt(bx + E.ancho * 0.55 * k, E.ancho * 0.75 * k, bz + E.alto * 1.6 * k, bx, 0, bz, false);
    }
  }, [pro, zoomBase, L, E, bx, bz, reducido]);

  // Viaje a la zona en foco (~600 ms) o corte directo con reduced-motion.
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const z = foco ? plano.zonas.find((zz) => zz.id === foco) : null;
    if (!z) {
      c.moveTo(bx, yPiso, bz, !reducido);
      if (!pro) c.zoomTo(zoomBase, !reducido);
      return;
    }
    const [x, zz] = centro(z, L);
    const y = pro ? plano.pisos.findIndex((p) => p.id === z.piso) * SEP_PISOS : 0;
    c.moveTo(x, y, zz, !reducido);
    if (pro) c.dollyTo(14, !reducido);
    else c.zoomTo(Math.min(zoomBase * 2.2, c.maxZoom), !reducido);
  }, [foco, plano, L, pro, zoomBase, reducido, yPiso, bx, bz]);

  return <CameraControls ref={ref} makeDefault />;
}

