"use client";
// Gemelo de la residencia: una maqueta de arquitectura sobre su terreno (pasto, árboles, sendero), con muebles que
// dicen qué es cada sala. De día, muros blancos; de noche, muros de vidrio con filo de luz. Spec §10.
import { CameraControls, CameraControlsImpl, Instance, Instances } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Maximize, Minus, Plus, type LucideIcon } from "lucide-react";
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
import type { Estado, Persona, Plano, Severidad, Zona } from "@/lib/tipos";
import { useTema } from "@/lib/tema";
import { ubicar, separar, type Caja, type Punto } from "./capa";
import { centro, encuadrar, limites, lugarDe, muros, posicionesMarcadores, GROSOR_MURO, type Limites, type V3 } from "./geometria";
import { azar, bancasPatio, entrada, muebles, parcela, sendero, vegetacion, type MaterialMueble, type Mueble, type Parcela, type Planta } from "./entorno";
import { ESTADO_TOKEN, color, numero } from "./colores";
import { severidadPorZona } from "./severidad";
import { textura, type TipoTextura } from "./texturas";
import { ZONA_TOKEN, type PropsGemelo } from "./tipos";
import { PersonaAvatar } from "@/components/vesta/persona-avatar";
import { cn } from "@/lib/cn";

/** Altura entre pisos (m): con todos a la vista se separan para ver el de abajo; al elegir uno, el edificio se junta. */
const sepPisos = (piso: string | null | undefined) => (piso == null ? 4.8 : 3);
/** Paso máximo de una animación (s): el lienzo duerme entre cambios y, sin tope, el primer cuadro llegaba de golpe al destino. */
const PASO_MAX = 1 / 30;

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

/** Registro compartido: objetos 3D cuya posición se proyecta a la capa DOM (avatares y nombres de zona). */
type Registro = {
  objetos: Map<string, Object3D>;
  elementos: Map<string, HTMLElement>;
  raiz: { current: HTMLDivElement | null };
  /** Tamaño de cada nombre de zona, medido una vez por texto. */
  medidas: WeakMap<HTMLElement, { clave: string; w: number; h: number }>;
  /** Pisos apilados a la vista, de abajo hacia arriba: con ellos se sabe a quién tapa el piso de arriba. */
  losas: { y: number; rects: { x0: number; x1: number; z0: number; z1: number }[] }[];
  /** Zoom (orto) o distancia (persp.) desde el que se muestran los nombres de habitación. */
  umbral: number;
  /** Controles de la cámara para los botones de la capa DOM. */
  camara: { acercar: (k: number) => void; verTodo: () => void } | null;
};

export default function Gemelo(props: PropsGemelo) {
  const reducido = useMovimientoReducido();
  const tema = useTema();
  const hayCritica = props.personas.some((p) => p.estado === "critica");
  const orto = props.modo === "2.5d";
  const raiz = useRef<HTMLDivElement>(null);
  // Registro mutable compartido por la escena y la capa DOM: vive en un ref (no en el render).
  const registroRef = useRef<Registro>({ objetos: new Map(), elementos: new Map(), raiz, medidas: new WeakMap(), losas: [], umbral: 20, camara: null });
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
        camera={orto ? { position: [30, 30, 30], zoom: 24, near: -200, far: 400 } : { position: [22, 24, 26], fov: FOV, near: 0.5, far: 400 }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        aria-hidden
      >
        <Escena {...props} reducido={reducido} registroRef={registroRef} sev={sev} />
      </Canvas>
      {/* Capa DOM: un solo árbol React, posiciones escritas por frame (sin un root por etiqueta). */}
      <div ref={raiz} data-cerca="1" className="pointer-events-none absolute inset-0" aria-hidden>
        {props.plano.zonas
          .filter((z) => z.tipo !== "pasillo")
          .map((z) => {
            const s = sev.get(z.id);
            return (
              <span
                key={z.id}
                ref={enlazar(`z:${z.id}`)}
                data-alerta={s ? 1 : undefined}
                data-lejos={z.tipo === "habitacion" && !s ? "no" : undefined}
                className={cn(
                  "absolute left-0 top-0 whitespace-nowrap will-change-transform",
                  s === "critica"
                    ? "rounded-full border border-crit/60 bg-fondo/85 px-2 py-0.5 text-caption font-semibold text-crit shadow-crit"
                    : s === "atencion"
                      ? "rounded-full border border-warn/60 bg-fondo/85 px-2 py-0.5 text-caption font-semibold text-warn shadow-1"
                      : z.tipo === "habitacion"
                        ? "halo text-caption font-medium text-text"
                        : "halo text-caption font-semibold text-text",
                )}
                style={{ visibility: "hidden" }}
              >
                {z.nombre}
              </span>
            );
          })}
        {(props.plano.exterior ?? []).map((e) => (
          <span key={e.id} ref={enlazar(`e:${e.id}`)} className="absolute left-0 top-0 halo whitespace-nowrap text-caption font-semibold text-text" style={{ visibility: "hidden" }}>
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
              // Bajo el piso de arriba: atenuado y detrás. Quien tiene una alerta se ve siempre entero.
              props.seleccion === p.id ? "z-10 shadow-focus" : p.estado === "critica" || p.estado === "atencion" ? "z-[2]" : "z-[1] data-[tapado=1]:z-0 data-[tapado=1]:opacity-65",
            )}
            style={{ visibility: "hidden" }}
          >
            <PersonaAvatar iniciales={p.iniciales} estado={p.estado} tamano="sm" />
          </button>
        ))}
      </div>
      {/* Mover la cámara sin arrastrar ni rueda (WCAG 2.5.7), y volver cuando se pierde el edificio de vista. */}
      <div role="group" aria-label="Cámara del plano" className="absolute bottom-3 right-3 z-[5] flex flex-col overflow-hidden rounded-full border border-border bg-[var(--vidrio-grueso)] shadow-1">
        <BotonCamara nombre="Acercar" icono={Plus} onClick={() => registroRef.current.camara?.acercar(1.35)} />
        <BotonCamara nombre="Alejar" icono={Minus} onClick={() => registroRef.current.camara?.acercar(1 / 1.35)} />
        <BotonCamara nombre="Ver toda la residencia" icono={Maximize} onClick={() => registroRef.current.camara?.verTodo()} />
      </div>
      <p className="pointer-events-none absolute bottom-3 left-3 rounded-full border border-border bg-[var(--vidrio-grueso)] px-3 py-1 text-caption text-muted shadow-1">
        Arrastra para {orto ? "mover" : "girar"} · <span className="pointer-coarse:hidden">rueda</span>
        <span className="hidden pointer-coarse:inline">pellizca</span> para acercar
      </p>
    </div>
  );
}

function BotonCamara({ nombre, icono: I, onClick }: { nombre: string; icono: LucideIcon; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={nombre}
      title={nombre}
      onClick={onClick}
      className="grid size-9 place-items-center text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:text-accent-700 focus-visible:shadow-[inset_0_0_0_2px_var(--accent-500)] focus-visible:outline-none max-sm:size-11"
    >
      <I aria-hidden className="size-4 stroke-[2]" />
    </button>
  );
}

const _v = new Vector3();
const _hacia = new Vector3();
const _obj = new Vector3();

/** Deja en el registro dónde está cada piso superior (solo con todos a la vista: con uno elegido no hay nada encima). */
function Losas({ plano, L, sep, pisos, registroRef }: { plano: Plano; L: Limites; sep: number; pisos: string[]; registroRef: RefObject<Registro> }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    registroRef.current.losas = pisos.slice(1).map((id, i) => ({
      y: (i + 1) * sep,
      rects: plano.zonas.filter((z) => z.piso === id).map((z) => ({ x0: z.x - L.cx, x1: z.x + z.w - L.cx, z0: L.cy - z.y - z.h, z1: L.cy - z.y })),
    }));
    invalidate();
  });
  return null;
}

const AVATAR = 36;
/** Anclas que no se dibujan en la capa: su piso (o uno de sus padres) está oculto o no es el elegido. */
const callada = (o: Object3D) => {
  for (let a: Object3D | null = o; a; a = a.parent) if (!a.visible || a.userData.callado) return true;
  return false;
};

/** ¿Hay un piso entre este punto y la cámara? Quien está abajo se ve a través, atenuado: si no, parece estar arriba. */
function tapado(p: Vector3, hacia: Vector3, losas: Registro["losas"]) {
  if (hacia.y <= 0) return false;
  return losas.some(({ y, rects }) => {
    if (y <= p.y) return false;
    const k = (y - p.y) / hacia.y;
    const x = p.x + hacia.x * k;
    const z = p.z + hacia.z * k;
    return rects.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
  });
}

/**
 * Proyecta cada objeto registrado a píxeles y mueve su elemento DOM (transform). Los avatares que se enciman se abren
 * unos píxeles y los nombres buscan un hueco; uno que no cabe se oculta en vez de quedar a medias. Va último en la
 * escena: así lee las posiciones y la visibilidad de este mismo cuadro.
 */
function Proyector({ registroRef }: { registroRef: RefObject<Registro> }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const controls = useThree((s) => s.controls) as unknown as { getTarget?: (v: Vector3) => Vector3 } | null;
  useFrame(() => {
    controls?.getTarget?.(_obj);
    const reg = registroRef.current;
    const c = camera as unknown as { isOrthographicCamera?: boolean; zoom: number; position: Vector3 };
    const cerca = c.isOrthographicCamera ? c.zoom > reg.umbral : c.position.distanceTo(_obj) < reg.umbral;
    const raiz = reg.raiz.current;
    if (raiz && raiz.dataset.cerca !== (cerca ? "1" : "0")) raiz.dataset.cerca = cerca ? "1" : "0";
    const poner = (el: HTMLElement, p: Punto | null) => {
      if (p) el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
      const v = p ? "visible" : "hidden";
      if (el.style.visibility !== v) el.style.visibility = v;
    };
    const pines: { el: HTMLElement; p: Punto }[] = [];
    const nombres: { el: HTMLElement; p: Punto; alerta: boolean }[] = [];
    reg.elementos.forEach((el, id) => {
      const o = reg.objetos.get(id);
      if (!o || callada(o)) return poner(el, null);
      o.getWorldPosition(_v);
      if (c.isOrthographicCamera) _hacia.copy(c.position).sub(_obj);
      else _hacia.copy(c.position).sub(_v);
      const abajo = reg.losas.length > 0 && tapado(_v, _hacia, reg.losas);
      _v.project(camera);
      if (_v.z >= 1) return poner(el, null);
      const p = { x: (_v.x * 0.5 + 0.5) * size.width, y: (-_v.y * 0.5 + 0.5) * size.height };
      if (id.startsWith("p:")) {
        if (el.dataset.tapado !== (abajo ? "1" : "0")) el.dataset.tapado = abajo ? "1" : "0";
        pines.push({ el, p });
      } else if (abajo && el.dataset.alerta !== "1") poner(el, null);
      else if (el.dataset.lejos === "no" && !cerca) poner(el, null);
      else nombres.push({ el, p, alerta: el.dataset.alerta === "1" });
    });
    const lugares = separar(pines.map((x) => x.p), AVATAR + 2, 20);
    const ocupado: Caja[] = lugares.map((p) => ({ ...p, w: AVATAR, h: AVATAR }));
    // Los botones de la cámara y la pista de abajo también tapan.
    ocupado.push({ x: size.width - 34, y: size.height - 78, w: 52, h: 146 }, { x: 140, y: size.height - 26, w: 272, h: 32 });
    pines.forEach((x, i) => poner(x.el, lugares[i]));
    nombres.sort((a, b) => Number(b.alerta) - Number(a.alerta));
    for (const { el, p, alerta } of nombres) {
      const clave = `${el.className}|${el.textContent}`;
      let m = reg.medidas.get(el);
      if (m?.clave !== clave) reg.medidas.set(el, (m = { clave, w: el.offsetWidth, h: el.offsetHeight }));
      const lugar = ubicar({ ...p, w: m.w, h: m.h }, ocupado, { w: size.width, h: size.height }, alerta);
      if (lugar) ocupado.push({ ...lugar, w: m.w, h: m.h });
      poner(el, lugar ?? (alerta ? p : null)); // una zona en alerta se nombra siempre
    }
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
  const activo = piso != null && pisos.includes(piso) ? piso : null; // un piso que ya no existe no puede dejar la escena vacía
  const sep = sepPisos(activo);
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
      <Camara L={L} pro={pro} foco={foco} plano={plano} reducido={reducido} piso={activo} alto={alturaMuro} registroRef={registroRef} />
      <Terreno plano={plano} L={L} P={P} />
      {(plano.exterior ?? []).map((e) => (
        <Exterior key={e.id} e={e} L={L} registroRef={registroRef} />
      ))}
      <Vegetacion plano={plano} L={L} P={P} />
      {pisos.map((pid, i) => (
        <PisoGrupo key={pid} altura={i * sep} oculto={activo != null && i > pisos.indexOf(activo)} callado={activo != null && activo !== pid} reducido={reducido}>
          {i > 0 && <Losa zonas={plano.zonas.filter((z) => z.piso === pid)} L={L} />}
          <Zonas plano={plano} piso={pid} L={L} sev={sev} />
          <Muros plano={plano} piso={pid} L={L} alto={alturaMuro} />
          <Muebles plano={plano} piso={pid} L={L} />
          <Etiquetas plano={plano} piso={pid} L={L} alto={alturaMuro} registroRef={registroRef} />
          <Marcadores personas={personas} plano={plano} L={L} pro={pro} piso={pid} seleccion={seleccion} reducido={reducido} registroRef={registroRef} />
        </PisoGrupo>
      ))}
      <Losas plano={plano} L={L} sep={sep} pisos={activo == null ? pisos : []} registroRef={registroRef} />
      <Proyector registroRef={registroRef} />
    </>
  );
}

/**
 * Pisos apilados. Al elegir uno, los de arriba se levantan y desaparecen; los de abajo quedan como base, sin nombres ni
 * avatares (`callado`), para que un segundo piso no flote sobre el pasto.
 */
function PisoGrupo({ altura, oculto, callado, reducido, children }: { altura: number; oculto: boolean; callado: boolean; reducido: boolean; children: React.ReactNode }) {
  const ref = useRef<Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  const iniciado = useRef(false);
  const objetivo = altura + (oculto ? 6 : 0);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const directo = reducido || !iniciado.current;
    iniciado.current = true;
    const y = directo ? objetivo : MathUtils.damp(g.position.y, objetivo, 8, Math.min(dt, PASO_MAX));
    const visible = !oculto || Math.abs(y - objetivo) > 0.2;
    // Un cuadro más cada vez que algo cambia: las mallas instanciadas leen la posición del cuadro anterior.
    if (Math.abs(y - g.position.y) > 1e-4 || visible !== g.visible) invalidate();
    g.position.y = y;
    g.visible = visible;
  });
  return (
    <group ref={ref} userData={{ callado }}>
      {children}
    </group>
  );
}

/** Caja que libera su memoria de GPU al cambiar de tamaño: al arrastrar una zona en el editor se crea una por metro. */
function useCaja(w: number, h: number, d: number, tile: number) {
  const g = useMemo(() => cajaConUV(w, h, d, tile), [w, h, d, tile]);
  useEffect(() => () => g.dispose(), [g]);
  return g;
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
  const geo = useCaja(R.w, 0.6, R.h, 5);
  const vereda = useCaja(E.w + 1.8, 0.06, E.h + 1.8, 2);
  const s = useMemo(() => sendero(plano, P), [plano, P]);
  const geoS = useCaja(s?.rect.w ?? 1, 0.05, s?.rect.h ?? 1, 2);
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
      {s && (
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
  const geo = useCaja(e.w - 0.5, 0.04, e.h - 0.5, 4);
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
  children,
}: {
  items: Instancia[];
  geometria: BufferGeometry;
  color?: Color;
  colores?: Color[];
  sombra?: boolean;
  rugosidad?: number;
  plano?: boolean;
  /** Material propio; sin él, uno mate del `color`. */
  children?: React.ReactNode;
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
      {children ?? <meshStandardMaterial color={colores ? "#ffffff" : c} roughness={rugosidad} flatShading={plano} />}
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
  copa: copaGeometria(7),
};

/** Árboles, coníferas, arbustos y flores, cada familia en un solo dibujo instanciado. */
function Vegetacion({ plano, L, P }: { plano: Plano; L: Limites; P: Parcela }) {
  const v = useMemo(() => vegetacion(plano, L, P), [plano, L, P]);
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
      <Instanciado items={capas.follaje} geometria={GEO.copa} colores={capas.tonos} />
      <Instanciado items={capas.conos} geometria={GEO.cono} color={color("--gemelo-conifera")} plano />
      <Instanciado items={capas.arbustos} geometria={GEO.copa} colores={capas.tonosArbustos} />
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
    const lista: Mueble[] = [...muebles(plano.zonas.filter((z) => z.piso === piso), plano.zonas.filter((z) => z.piso === piso), L, entrada(plano, parcela(plano))), ...(piso === plano.pisos[0]?.id ? bancasPatio(plano, L) : [])];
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
      {zonas.map((z, i) => (
        <PisoZona key={z.id} z={z} L={L} s={sev.get(z.id)} orden={i} />
      ))}
    </group>
  );
});

function PisoZona({ z, L, s, orden }: { z: Zona; L: Limites; s?: Severidad; orden: number }) {
  const [x, zz] = centro(z, L);
  const geo = useCaja(z.w - 0.02, 0.08, z.h - 0.02, 2);
  const c = s === "critica" ? "--gemelo-crit-piso" : s === "atencion" ? "--gemelo-warn-piso" : ZONA_TOKEN[z.tipo];
  return (
    <group>
      <mesh geometry={geo} receiveShadow position={[x, 0.04 + orden * 0.0004, zz]}>
        {/* el escalón mínimo evita que dos zonas encimadas en un borrador parpadeen */}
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

/**
 * Muros y su filo de luz (la línea brillante del plano sobre el bosque oscuro), cada uno en un solo dibujo. Van en
 * `Instanciado` y no en `<Instances>` de drei: ese fija su capacidad al montar, y los muros de una zona recién agregada
 * no aparecían en la vista previa.
 */
const Muros = memo(function Muros({ plano, piso, L, alto }: { plano: Plano; piso: string; L: Limites; alto: number }) {
  const { cuerpos, filos } = useMemo(() => {
    const ent = plano.zonas.some((z) => z.tipo === "hall" && z.piso === piso) ? entrada(plano, parcela(plano)) : null;
    const lista = muros(plano.zonas.filter((z) => z.piso === piso), L, ent ? [ent] : []);
    return {
      cuerpos: lista.map((m): Instancia => ({ x: m.x, y: alto / 2 + 0.08, z: m.z, sx: m.largo, sy: alto, sz: GROSOR_MURO, giro: m.rot })),
      filos: lista.map((m): Instancia => ({ x: m.x, y: alto + 0.09, z: m.z, sx: m.largo + GROSOR_MURO * 0.02, sy: 0.03, sz: GROSOR_MURO * 1.04, giro: m.rot })),
    };
  }, [plano, piso, L, alto]);
  const opacidad = useMemo(() => numero("--gemelo-muro-opacidad", 0.4), []);
  const vidrio = opacidad < 1;
  return (
    <>
      <Instanciado items={filos} geometria={GEO.caja} sombra={false}>
        <meshBasicMaterial color={color("--gemelo-filo")} toneMapped={false} />
      </Instanciado>
      {/* De noche, muros de vidrio (translúcidos, sin escribir profundidad: los residentes se ven a través). De día, muros
          blancos cortados a media altura, como una maqueta de arquitectura. */}
      <Instanciado items={cuerpos} geometria={GEO.caja}>
        <meshStandardMaterial
          color={color("--gemelo-muro")}
          roughness={vidrio ? 0.2 : 0.85}
          metalness={vidrio ? 0.05 : 0}
          transparent={vidrio}
          opacity={opacidad}
          depthWrite={!vidrio}
        />
      </Instanciado>
    </>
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
  const blanco = useMemo(() => color("--gemelo-capsula"), []);
  const gris = useMemo(() => color("--gemelo-capsula-off"), []);
  // `<Instances>` fija su capacidad al montar: se reserva para todos, porque cualquiera puede llegar a este piso.
  const n = Math.max(1, personas.length);
  return (
    <group>
      <Instances key={`c${n}`} limit={n} range={aqui.length} castShadow>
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
      <Instances key={`a${n}`} limit={n} range={aqui.length}>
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
      {seleccion && pos.get(seleccion)?.piso === piso && <Seleccion key={seleccion} destino={pos.get(seleccion)!} reducido={reducido} />}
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
    const directo = !iniciado.current || reducido;
    iniciado.current = true;
    const paso = Math.min(dt, PASO_MAX);
    const x = directo ? d.x : MathUtils.damp(o.position.x, d.x, 6, paso);
    const z = directo ? d.z : MathUtils.damp(o.position.z, d.z, 6, paso);
    // Las instancias se dibujan con la posición del cuadro anterior: tras cada cambio se pide uno más.
    if (Math.abs(x - o.position.x) + Math.abs(z - o.position.z) + Math.abs(y - o.position.y) > 5e-4) invalidate();
    o.position.set(x, y, z);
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
  useSeguir(ref, destino, 0.11, reducido); // el pulso acompaña a la persona mientras cambia de zona
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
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

function Seleccion({ destino, reducido }: { destino: Destino; reducido: boolean }) {
  const ref = useRef<Mesh>(null);
  const c = useMemo(() => color("--accent-500"), []);
  useSeguir(ref, destino, 0.105, reducido);
  return (
    <mesh ref={ref} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.66, 0.76, 48]} />
      <meshBasicMaterial color={c} toneMapped={false} />
    </mesh>
  );
}

const FOV = 35;
/** Desde dónde mira la cámara al partir: isométrica fija en 2.5D; en 3D, un punto de vista que después se gira. */
const VISTA = { iso: { azimut: Math.PI / 4, polar: 0.96 }, orbita: { azimut: 0.575, polar: 0.93 } };

/**
 * Cámara: 2.5D ortográfica isométrica fija (zoom y pan limitados); 3D orbital con límites. Parte encuadrando el
 * edificio completo en el lienzo que haya (también en teléfono) y viaja a la zona en foco. Un cambio del plano o del
 * tamaño de la ventana no le quita la vista a quien ya movió la cámara.
 */
function Camara({
  L,
  pro,
  foco,
  plano,
  reducido,
  piso,
  alto,
  registroRef,
}: {
  L: Limites;
  pro: boolean;
  foco?: string | null;
  plano: Plano;
  reducido: boolean;
  piso: string | null;
  alto: number;
  registroRef: RefObject<Registro>;
}) {
  const ref = useRef<CameraControls>(null);
  const size = useThree((s) => s.size);
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const sep = sepPisos(piso);
  const pisos = plano.pisos.map((p) => p.id);
  // Edificio sin el exterior, del suelo al último muro a la vista.
  const E = limites(plano.zonas.length ? { zonas: plano.zonas } : plano);
  const nivel = Math.max(0, piso == null ? pisos.length - 1 : pisos.indexOf(piso));
  const { azimut, polar } = pro ? VISTA.orbita : VISTA.iso;
  const esquinas: V3[] = [E.minX, E.maxX].flatMap((x) => [E.minY, E.maxY].flatMap((y) => [0, nivel * sep + alto].map((h): V3 => [x - L.cx, h, L.cy - y])));
  const casa = encuadrar(esquinas, azimut, polar, size.width, size.height, pro ? FOV : undefined);
  const huella = `${E.ancho}×${E.alto}·${nivel}·${size.width}×${size.height}`;

  // Lo último que se calculó, para los efectos que solo deben correr cuando cambia el foco o el tamaño.
  const datos = useRef({ casa, sep, plano, L, pro });
  useEffect(() => {
    datos.current = { casa, sep, plano, L, pro };
  });
  const movida = useRef(false);
  const lista = useRef(false);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const A = CameraControlsImpl.ACTION;
    const { casa: k } = datos.current;
    c.smoothTime = reducido ? 0 : 0.28;
    c.draggingSmoothTime = reducido ? 0 : 0.12;
    c.dollyToCursor = true;
    c.boundaryFriction = 0.2;
    if (!pro) {
      c.minAzimuthAngle = c.maxAzimuthAngle = VISTA.iso.azimut;
      c.minPolarAngle = c.maxPolarAngle = VISTA.iso.polar;
      c.minZoom = k.zoom * 0.7;
      c.maxZoom = Math.max(k.zoom * 3.2, 40); // en un lienzo chico, acercarse alcanza igual para leer una habitación
      c.mouseButtons.left = A.TRUCK;
      c.mouseButtons.right = A.TRUCK;
      c.mouseButtons.wheel = A.ZOOM;
      c.touches.one = A.TOUCH_TRUCK;
      c.touches.two = A.TOUCH_ZOOM_TRUCK;
    } else {
      c.minPolarAngle = 0.25;
      c.maxPolarAngle = 1.2; // nunca bajo el piso
      c.minDistance = 8;
      c.maxDistance = k.distancia * 1.5;
      c.mouseButtons.left = A.ROTATE;
      c.mouseButtons.right = A.TRUCK;
      c.mouseButtons.wheel = A.DOLLY;
    }
    registroRef.current.umbral = pro ? k.distancia * 0.7 : k.zoom * 1.3;
  }, [pro, reducido, huella, registroRef]);

  // La cámara no se aleja del terreno: antes en 3D se podía perder la residencia de vista.
  useEffect(() => {
    ref.current?.setBoundary(new Box3(new Vector3(-L.ancho / 2 - 4, -1, -L.alto / 2 - 4), new Vector3(L.ancho / 2 + 4, nivel * sep + 2, L.alto / 2 + 4)));
  }, [L.ancho, L.alto, nivel, sep]);

  // Al crecer el plano cambia el centro de la escena: la cámara se corre lo mismo y la imagen no salta.
  const origen = useRef({ x: L.cx, y: L.cy });
  useEffect(() => {
    const c = ref.current;
    const dx = origen.current.x - L.cx;
    const dz = L.cy - origen.current.y;
    origen.current = { x: L.cx, y: L.cy };
    if (!c || !lista.current || (!dx && !dz)) return;
    c.getTarget(_obj);
    c.moveTo(_obj.x + dx, _obj.y, _obj.z + dz, false);
  }, [L.cx, L.cy]);

  /** Vuelve al edificio completo. `entera`: también recupera el ángulo de partida. */
  const irACasa = (animar: boolean, entera: boolean) => {
    const c = ref.current;
    if (!c) return;
    const { casa: k, pro: es3d } = datos.current;
    const [x, y, z] = k.mira;
    if (entera) c.setLookAt(x + k.hacia[0] * k.distancia, y + k.hacia[1] * k.distancia, z + k.hacia[2] * k.distancia, x, y, z, animar);
    else {
      c.moveTo(x, y, z, animar);
      if (es3d) c.dollyTo(k.distancia, animar);
    }
    if (!es3d) c.zoomTo(k.zoom, animar);
    movida.current = false;
  };
  const irA = useRef(irACasa);
  useEffect(() => {
    irA.current = irACasa;
  });

  // Tamaño nuevo de la ventana o del edificio: se reencuadra, salvo que alguien esté mirando otra cosa.
  useEffect(() => {
    if (movida.current || (foco && lista.current)) return;
    irA.current(false, !lista.current);
    lista.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- el foco tiene su propio efecto; aquí solo importa el tamaño
  }, [huella]);

  // Viaje a la zona en foco (~600 ms) o corte directo con reduced-motion.
  const antes = useRef<string | null>(null);
  useEffect(() => {
    const c = ref.current;
    const clave = `${foco ?? ""}|${piso ?? ""}`;
    if (!c || antes.current === clave) return;
    const primera = antes.current == null;
    antes.current = clave;
    const { plano: pl, L: l, casa: k, sep: s, pro: es3d } = datos.current;
    const z = lugarDe(pl, foco);
    if (!z) {
      if (!primera) irA.current(!reducido, false);
      return;
    }
    const [x, zz] = centro(z, l);
    c.moveTo(x, pl.pisos.findIndex((p) => p.id === z.piso) * s, zz, !reducido);
    if (es3d) c.dollyTo(Math.min(14, k.distancia * 0.6), !reducido);
    else c.zoomTo(Math.min(k.zoom * 2.2, c.maxZoom), !reducido);
    movida.current = false;
  }, [foco, piso, reducido]);

  useEffect(() => {
    const c = ref.current;
    const reg = registroRef.current;
    if (!c) return;
    const tocar = () => {
      movida.current = true;
    };
    c.addEventListener("controlstart", tocar);
    reg.camara = {
      acercar: (k) => {
        movida.current = true;
        if (datos.current.pro) c.dollyTo(Math.min(c.maxDistance, Math.max(c.minDistance, c.distance / k)), !reducido);
        else c.zoomTo(Math.min(c.maxZoom, Math.max(c.minZoom, (c.camera as { zoom: number }).zoom * k)), !reducido);
      },
      verTodo: () => irA.current(!reducido, true),
    };
    return () => {
      c.removeEventListener("controlstart", tocar);
      reg.camara = null;
    };
  }, [registroRef, reducido]);

  // El navegador puede soltar la GPU (equipo que despierta, teléfono en segundo plano): al volver, se dibuja de nuevo.
  useEffect(() => {
    const lienzo = gl.domElement;
    const volver = () => invalidate();
    lienzo.addEventListener("webglcontextrestored", volver);
    return () => lienzo.removeEventListener("webglcontextrestored", volver);
  }, [gl, invalidate]);

  return <CameraControls ref={ref} makeDefault />;
}
