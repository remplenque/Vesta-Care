"use client";
// Gemelo de la residencia: maqueta de arcilla pastel (prompt de diseño §6, spec §10).
import { CameraControls, CameraControlsImpl, Instance, Instances } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef, useSyncExternalStore, type RefObject } from "react";
import { Box3, Color, MathUtils, Vector3, type Group, type Mesh, type MeshBasicMaterial, type Object3D } from "three";
import type { Alerta, Estado, Persona, Plano, Severidad } from "@/lib/tipos";
import { centro, limites, muros, posicionesMarcadores, GROSOR_MURO, type Limites } from "./geometria";
import { ESTADO_TOKEN, ZONA_TOKEN, color } from "./colores";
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
    <div data-gemelo className={cn("overflow-hidden", props.className)} role="group" aria-roledescription="plano" aria-label={props.etiqueta}>
      <Canvas
        key={props.modo}
        shadows
        flat
        orthographic={orto}
        dpr={[1, 2]}
        frameloop={hayCritica && !reducido ? "always" : "demand"}
        camera={orto ? { position: [30, 30, 30], zoom: 24, near: -200, far: 400 } : { position: [22, 24, 26], fov: 35, near: 0.5, far: 400 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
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
                    ? "rounded-full bg-crit-bg px-2 py-0.5 text-caption font-semibold text-crit shadow-1"
                    : s === "atencion"
                      ? "rounded-full bg-warn-bg px-2 py-0.5 text-caption font-semibold text-warn shadow-1"
                      : z.tipo === "habitacion"
                        ? "text-caption font-medium text-muted opacity-0 transition-opacity duration-[var(--dur)] group-data-[cerca=1]/capa:opacity-100"
                        : "text-caption font-medium text-muted",
                )}
                style={{ visibility: "hidden" }}
              >
                {z.nombre}
              </span>
            );
          })}
        {(props.plano.exterior ?? []).map((e) => (
          <span key={e.id} ref={enlazar(`e:${e.id}`)} className="absolute left-0 top-0 whitespace-nowrap text-caption font-medium text-muted" style={{ visibility: "hidden" }}>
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
              "pointer-events-auto absolute left-0 top-0 grid cursor-pointer place-items-center rounded-full bg-bg p-0.5 shadow-2 will-change-transform",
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
  const pro = modo === "3d";
  const alturaMuro = pro ? 1.2 : 0.6;
  const pisos = plano.pisos.map((p) => p.id);
  const fondo = useMemo(() => color("--surface"), []);

  return (
    <>
      <color attach="background" args={[fondo]} />
      <ambientLight intensity={1.55} />
      <hemisphereLight args={[color("--bg"), color("--gemelo-base"), 0.5]} />
      <directionalLight
        castShadow
        position={[L.ancho * 0.35, 26, L.alto * 0.6]}
        intensity={1.15}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-L.ancho}
        shadow-camera-right={L.ancho}
        shadow-camera-top={L.alto}
        shadow-camera-bottom={-L.alto}
        shadow-radius={8}
        shadow-bias={-0.0004}
      />
      <Camara L={L} pro={pro} foco={foco} plano={plano} reducido={reducido} piso={piso} pisos={pisos} registroRef={registroRef} />
      <Proyector registroRef={registroRef} />
      <Base L={L} />
      {(plano.exterior ?? []).map((e) => (
        <Exterior key={e.id} e={e} L={L} registroRef={registroRef} />
      ))}
      {pisos.map((pid, i) => (
        <PisoGrupo key={pid} indice={i} visible={!pro || piso == null || piso === pid} activo={piso == null || piso === pid} pro={pro} reducido={reducido}>
          <Zonas plano={plano} piso={pid} L={L} sev={sev} />
          <Muros plano={plano} piso={pid} L={L} alto={alturaMuro} />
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

function Base({ L }: { L: Limites }) {
  return (
    <mesh receiveShadow position={[0, -0.06, 0]}>
      <boxGeometry args={[L.ancho + 8, 0.1, L.alto + 8]} />
      <meshStandardMaterial color={color("--gemelo-base")} roughness={1} metalness={0} />
    </mesh>
  );
}

function Exterior({ e, L, registroRef }: { e: { id: string; nombre: string; x: number; y: number; w: number; h: number }; L: Limites; registroRef: RefObject<Registro> }) {
  const [cx, cz] = centro(e, L);
  const registrar = useRegistrar(registroRef, `e:${e.id}`);
  const arboles = useMemo(() => {
    const out: [number, number, number][] = [];
    const n = Math.max(2, Math.round(e.w / 4));
    for (let i = 0; i < n; i++) out.push([cx - e.w / 2 + ((i + 0.5) * e.w) / n, 0, cz + (i % 2 ? -1 : 1) * (e.h / 2 - 1.2)]);
    return out;
  }, [cx, cz, e.w, e.h]);
  return (
    <group>
      <mesh receiveShadow position={[cx, 0.01, cz]}>
        <boxGeometry args={[e.w, 0.06, e.h]} />
        <meshStandardMaterial color={color("--zona-patio")} roughness={1} />
      </mesh>
      {arboles.map((p, i) => (
        <group key={i} position={p}>
          <mesh castShadow position={[0, 0.35, 0]}>
            <cylinderGeometry args={[0.07, 0.09, 0.7, 10]} />
            <meshStandardMaterial color={color("--gemelo-base")} roughness={1} />
          </mesh>
          <mesh castShadow position={[0, 1.0, 0]}>
            <sphereGeometry args={[0.55, 20, 16]} />
            <meshStandardMaterial color={color("--gemelo-arbol")} roughness={1} />
          </mesh>
        </group>
      ))}
      <group ref={registrar} position={[cx, 0.1, cz]} />
    </group>
  );
}

const Zonas = memo(function Zonas({ plano, piso, L, sev }: { plano: Plano; piso: string; L: Limites; sev: Map<string, Severidad> }) {
  const zonas = plano.zonas.filter((z) => z.piso === piso);
  return (
    <group>
      {zonas.map((z) => {
        const [x, zz] = centro(z, L);
        const s = sev.get(z.id);
        const c = s === "critica" ? "--crit-bg" : s === "atencion" ? "--warn-bg" : ZONA_TOKEN[z.tipo];
        return (
          <group key={z.id}>
            <mesh receiveShadow position={[x, 0.04, zz]}>
              <boxGeometry args={[z.w - 0.02, 0.08, z.h - 0.02]} />
              <meshStandardMaterial color={color(c)} roughness={1} metalness={0} />
            </mesh>
            {s && <BordeAlerta x={x} z={zz} w={z.w} h={z.h} sev={s} />}
          </group>
        );
      })}
    </group>
  );
});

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
  return (
    <Instances limit={Math.max(1, lista.length)} range={lista.length} castShadow receiveShadow>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color={color("--gemelo-muro")} roughness={0.95} metalness={0} />
      {lista.map((m, i) => (
        <Instance key={i} position={[m.x, alto / 2 + 0.08, m.z]} rotation={[0, m.rot, 0]} scale={[m.largo, alto, GROSOR_MURO]} />
      ))}
    </Instances>
  );
});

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
  const blanco = useMemo(() => color("--bg"), []);
  const gris = useMemo(() => color("--nodata-bg"), []);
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
      c.setLookAt(bx + E.ancho * 0.55, E.ancho * 0.75, bz + E.alto * 1.6, bx, 0, bz, false);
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

