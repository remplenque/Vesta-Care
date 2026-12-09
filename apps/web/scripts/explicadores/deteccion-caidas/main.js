// Detección de caídas (skill "teardown"): el reloj en la muñeca, su acelerómetro MEMS abierto y el detector de umbral
// que decide si fue una caída. Una sola entrada, el tiempo de la escena, mueve la muñeca, la masa de prueba del sensor,
// el gráfico y las etapas del detector: nada en pantalla puede contradecir al modelo (modelo.js).
import * as THREE from 'three';
import { curva, DURACION, detector, ESCENAS, LATENCIA_4G, UMBRAL } from './modelo.js';

const $ = (h) => { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstChild; };
const fmt = (n, d = 2) => n.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
const quieto = matchMedia('(prefers-reduced-motion: reduce)');
const ACENTO = 0x7c6fae, CRIT = 0xd46a6a;

// ------------------------------------------------------------ escena 3D (unidades: cm)
const app = document.getElementById('app');
const canvas = document.createElement('canvas');
canvas.setAttribute('aria-hidden', 'true');
app.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf3f2ef);
scene.fog = new THREE.Fog(0xf3f2ef, 260, 520);
const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 2000);
scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d2c4, 1.6));
const sol = new THREE.DirectionalLight(0xffffff, 2.2);
sol.position.set(60, 160, 90);
sol.castShadow = true;
sol.shadow.mapSize.set(2048, 2048);
Object.assign(sol.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 10, far: 400 });
scene.add(sol);

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...o });
const piso = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), mat(0xeeeae2, { roughness: 0.9 }));
piso.rotation.x = -Math.PI / 2;
piso.receiveShadow = true;
scene.add(piso);
// baldosas del baño: juntas en una rejilla de 30 cm
const juntas = new THREE.GridHelper(300, 10, 0xd9d3c6, 0xd9d3c6);
juntas.position.y = 0.05;
scene.add(juntas);

// la muñeca: antebrazo y mano esquemática, con el reloj encima
const muneca = new THREE.Group();
scene.add(muneca);
const piel = mat(0xe8c4a8, { roughness: 0.75 });
const brazo = new THREE.Mesh(new THREE.CapsuleGeometry(3.2, 24, 8, 24), piel);
brazo.rotation.z = Math.PI / 2;
brazo.position.x = -12;
const mano = new THREE.Mesh(new THREE.SphereGeometry(4.2, 24, 16), piel);
mano.scale.set(1.5, 0.7, 1.05);
mano.position.x = 6;
for (const m of [brazo, mano]) { m.castShadow = true; muneca.add(m); }

// el reloj, por capas: correa, caja inferior, batería, placa, chip del acelerómetro, módem, pantalla y bisel
const reloj = new THREE.Group();
reloj.position.set(-3, 3.2, 0);
muneca.add(reloj);
const capa = (geo, material, y, nombre) => { const m = new THREE.Mesh(geo, material); m.position.y = y; m.castShadow = true; m.userData = { y, nombre }; reloj.add(m); return m; };
const correa = new THREE.Mesh(new THREE.TorusGeometry(3.45, 0.55, 12, 48, Math.PI * 1.15), mat(0x5f538f, { roughness: 0.85 }));
correa.rotation.set(Math.PI / 2, 0, Math.PI * 0.92);
correa.scale.set(1, 1.55, 1);
correa.position.y = -3.2;
reloj.add(correa);
const caja = capa(new THREE.CylinderGeometry(2.3, 2.4, 0.7, 48), mat(0xc9ccd1, { metalness: 0.6, roughness: 0.4 }), 0.35, 'caja');
const bateria = capa(new THREE.CylinderGeometry(1.7, 1.7, 0.35, 40), mat(0xb7bcc4, { metalness: 0.7, roughness: 0.35 }), 0.85, 'batería');
const placa = capa(new THREE.CylinderGeometry(2.05, 2.05, 0.12, 40), mat(0x2f4f3a, { roughness: 0.7 }), 1.15, 'placa');
const chip = capa(new THREE.BoxGeometry(0.5, 0.16, 0.5), mat(0x1f2328, { roughness: 0.5 }), 1.3, 'acelerómetro');
chip.position.x = 0.7;
const modem = capa(new THREE.BoxGeometry(0.9, 0.18, 0.7), mat(0x3a3f47, { metalness: 0.3 }), 1.3, 'módem 4G');
modem.position.set(-0.6, 1.3, 0.3);
const pantalla = capa(new THREE.CylinderGeometry(2.1, 2.1, 0.15, 48), mat(0x23212c, { roughness: 0.25, metalness: 0.1, emissive: 0x1a1726 }), 1.55, 'pantalla');
const bisel = capa(new THREE.TorusGeometry(2.2, 0.18, 12, 48), mat(0xc9ccd1, { metalness: 0.6, roughness: 0.35 }), 1.62, 'bisel');
bisel.rotation.x = Math.PI / 2;
const sos = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.5, 20), mat(0xe7b3b3));
sos.rotation.z = Math.PI / 2;
sos.position.set(2.55, 0.6, 0.6);
reloj.add(sos);
const capas = [caja, bateria, placa, chip, modem, pantalla, bisel];
const halo = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.55, 32), new THREE.MeshBasicMaterial({ color: ACENTO, side: THREE.DoubleSide, transparent: true, opacity: 0 }));
halo.rotation.x = -Math.PI / 2;
chip.add(halo);

// el sensor bajo la lupa (×400): anclas, resortes, masa de prueba y peines de condensadores
const lupa = new THREE.Group();
scene.add(lupa);
const silicio = mat(0xb9b0d6, { roughness: 0.4, metalness: 0.2 });
const fijo = mat(0x8d8a96, { roughness: 0.5, metalness: 0.3 });
const marco = new THREE.Mesh(new THREE.BoxGeometry(16, 0.6, 12), mat(0xdcd8e4, { roughness: 0.8, transparent: true, opacity: 0.55 }));
marco.position.y = -4.5;
lupa.add(marco);
const masa = new THREE.Group();
lupa.add(masa);
const bloque = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 4), silicio);
bloque.castShadow = true;
masa.add(bloque);
const dedosMoviles = [], dedosFijos = [];
for (let i = 0; i < 5; i++) {
  const z = -1.6 + i * 0.8;
  for (const s of [-1, 1]) {
    const d = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.25, 0.22), silicio);
    d.position.set(s * 4.1, 0, z);
    masa.add(d);
    dedosMoviles.push(d);
    const f = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.25, 0.22), fijo);
    f.position.set(s * 4.6, 0, z + 0.4);
    lupa.add(f);
    dedosFijos.push(f);
  }
}
for (const s of [-1, 1]) { const ancla = new THREE.Mesh(new THREE.BoxGeometry(0.8, 9, 4.6), fijo); ancla.position.set(s * 6.2, -0.2, 0); lupa.add(ancla); }
const resortes = [];
for (const s of [-1, 1]) {
  const pts = Array.from({ length: 13 }, () => new THREE.Vector3(0, 0, 0));
  const linea = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x5f538f }));
  linea.userData.s = s;
  lupa.add(linea);
  resortes.push(linea);
}
const anclaArriba = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.6, 4.4), fijo);
anclaArriba.position.y = 5.2;
lupa.add(anclaArriba);
const anclaAbajo = anclaArriba.clone();
anclaAbajo.position.y = -4.0;
lupa.add(anclaAbajo);

// ------------------------------------------------------------ consola (HTML encima del lienzo)
const ui = $(`<div class="vc-ui">
  <header class="vc-cab"><p class="vc-eyebrow">Explicador · detección de caídas</p><h1>Cómo el reloj sabe que alguien se cayó</h1>
  <p class="vc-sub">Un acelerómetro del tamaño de un grano de arroz, cuatro umbrales y unos 2 segundos hasta la pantalla del turno.</p></header>
  <nav class="vc-izq" aria-label="Controles">
    <p class="vc-rot">Escena</p><div class="vc-grupo" data-g="escena"></div>
    <p class="vc-rot">Vista</p><div class="vc-grupo" data-g="vista"></div>
    <div class="vc-fila"><button class="vc-bt" data-acc="pausa" aria-pressed="false">Pausa</button><button class="vc-bt" data-acc="otra">Repetir</button></div>
    <p class="vc-nota" data-nota></p>
  </nav>
  <ol class="vc-etapas" aria-label="Etapas del detector"></ol>
  <section class="vc-graf" aria-label="Aceleración medida"><div class="vc-lectura"><span class="vc-num" data-num>1,00 g</span><span data-fase>caminando</span></div><canvas></canvas></section>
  <button class="vc-tour" data-acc="tour"><i></i><span>Recorrido automático · toca para tomar el control</span></button>
  <p class="vc-viva" aria-live="polite" data-viva></p>
</div>`);
app.appendChild(ui);
const ESC = Object.keys(ESCENAS);
const VISTAS = { muneca: 'Muñeca', abrir: 'Abrir el reloj', sensor: 'Sensor ×400' };
const ETAPAS = [
  ['libre', 'Caída libre', `|a| bajo ${fmt(UMBRAL.libre, 1)} g por ${Math.round(UMBRAL.libreMin * 1000)} ms`],
  ['impacto', 'Impacto', `más de ${fmt(UMBRAL.impacto, 0)} g dentro de ${fmt(UMBRAL.ventanaImpacto, 1)} s`],
  ['quieta', 'Quietud', `${fmt(UMBRAL.quietud, 0)} s sin moverse`],
  ['alerta', 'Alerta R02', `en el turno ~${fmt(LATENCIA_4G, 0)} s después`],
];
const gEsc = ui.querySelector('[data-g="escena"]'), gVis = ui.querySelector('[data-g="vista"]');
for (const k of ESC) gEsc.appendChild($(`<button class="vc-bt" data-esc="${k}">${ESCENAS[k].nombre}</button>`));
for (const [k, v] of Object.entries(VISTAS)) gVis.appendChild($(`<button class="vc-bt" data-vista="${k}">${v}</button>`));
const lista = ui.querySelector('.vc-etapas');
for (const [k, t, d] of ETAPAS) lista.appendChild($(`<li data-et="${k}"><b>${t}</b><span>${d}</span></li>`));
const graf = ui.querySelector('.vc-graf canvas'), gx = graf.getContext('2d');

// ------------------------------------------------------------ estado
let escena = 'caida', vista = 'muneca', t = 0, pausado = false, abierto = 0, sensor = 0;
let tour = !quieto.matches, tourT = 0, ultimaEntrada = performance.now(), visible = true, frame = 0, ultimo = 0;
let serie = curva(escena), anunciado = '';
const RECORRIDO = [ // [segundo del recorrido, escena, vista]
  [0, 'caida', 'muneca'], [2.2, 'caida', 'sensor'], [6.4, 'caida', 'abrir'], [10, 'tropiezo', 'sensor'], [14.5, 'sentarse', 'muneca'],
];
const LARGO_TOUR = 19.5;
const marcar = () => {
  ui.querySelectorAll('[data-esc]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.esc === escena)));
  ui.querySelectorAll('[data-vista]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.vista === vista)));
  ui.querySelector('[data-acc="pausa"]').setAttribute('aria-pressed', String(pausado));
  ui.querySelector('[data-acc="pausa"]').textContent = pausado ? 'Seguir' : 'Pausa';
  ui.querySelector('[data-nota]').textContent = vista === 'sensor' ? 'La masa de silicio cuelga de resortes entre peines de condensadores. Con 1 g cuelga; en caída libre flota al centro; con el golpe choca el tope.' : ESCENAS[escena].nota;
  ui.querySelector('.vc-tour').classList.toggle('on', tour);
};
const elegir = (e) => { if (e !== escena) { escena = e; serie = curva(e); } t = 0; marcar(); };
const tomarControl = () => { ultimaEntrada = performance.now(); if (tour) { tour = false; marcar(); } };
ui.addEventListener('click', (ev) => {
  const b = ev.target.closest('button');
  if (!b) return;
  if (b.dataset.acc === 'tour') { tour = !tour; tourT = 0; ultimaEntrada = performance.now(); marcar(); return; }
  tomarControl();
  if (b.dataset.esc) elegir(b.dataset.esc);
  if (b.dataset.vista) { vista = b.dataset.vista; marcar(); }
  if (b.dataset.acc === 'pausa') { pausado = !pausado; marcar(); }
  if (b.dataset.acc === 'otra') { t = 0; pausado = false; marcar(); }
  correr();
});
let arrastre = null, orbita = 0, orbitaObj = 0, camY = 60;
canvas.addEventListener('pointerdown', (e) => { tomarControl(); arrastre = { x: e.clientX, o: orbitaObj }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => { if (arrastre) { orbitaObj = arrastre.o + (e.clientX - arrastre.x) * 0.006; correr(); } });
canvas.addEventListener('pointerup', () => { arrastre = null; });
addEventListener('keydown', (e) => {
  const mapa = { 1: () => elegir('caida'), 2: () => elegir('tropiezo'), 3: () => elegir('sentarse'), ' ': () => { pausado = !pausado; marcar(); } };
  if (mapa[e.key] && !e.target.closest?.('button')) { e.preventDefault(); tomarControl(); mapa[e.key](); correr(); }
});

// ------------------------------------------------------------ dibujo
function tamano() {
  const w = app.clientWidth, h = app.clientHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const r = graf.getBoundingClientRect();
  graf.width = Math.round(r.width * (devicePixelRatio || 1));
  graf.height = Math.round(r.height * (devicePixelRatio || 1));
}
addEventListener('resize', () => { tamano(); correr(); });

function grafico(d) {
  const W = graf.width, H = graf.height, k = devicePixelRatio || 1, pad = 30 * k, top = 8 * k, bot = 18 * k;
  const X = (s) => pad + (s / DURACION) * (W - pad - 8 * k), Y = (g) => top + (1 - Math.min(g, 5) / 5) * (H - top - bot);
  gx.clearRect(0, 0, W, H);
  gx.font = `${11 * k}px Inter, system-ui, sans-serif`;
  gx.fillStyle = '#8a8f98';
  gx.strokeStyle = '#e6e3ec';
  gx.lineWidth = k;
  for (const g of [0, 1, 2, 3, 4, 5]) { gx.beginPath(); gx.moveTo(pad, Y(g)); gx.lineTo(W - 8 * k, Y(g)); gx.stroke(); gx.fillText(`${g} g`, 2 * k, Y(g) + 4 * k); }
  for (let s = 0; s <= DURACION; s += 1) gx.fillText(`${s} s`, X(s) - 6 * k, H - 3 * k);
  // ventanas del detector
  if (d.impactoEn > 0) { gx.fillStyle = 'rgba(212,106,106,.08)'; gx.fillRect(X(d.impactoEn - 0.45), top, X(d.impactoEn) - X(d.impactoEn - 0.45), H - top - bot); }
  if (d.quietoDesde > 0) { const fin = d.confirmadaEn > 0 ? d.confirmadaEn : Math.min(t, DURACION); gx.fillStyle = 'rgba(124,111,174,.10)'; gx.fillRect(X(d.quietoDesde), top, X(fin) - X(d.quietoDesde), H - top - bot); }
  gx.setLineDash([4 * k, 4 * k]);
  for (const [g, c, txt] of [[UMBRAL.libre, '#7c6fae', 'caída libre'], [UMBRAL.impacto, '#d46a6a', 'impacto']]) {
    gx.strokeStyle = c; gx.beginPath(); gx.moveTo(pad, Y(g)); gx.lineTo(W - 8 * k, Y(g)); gx.stroke();
    gx.fillStyle = c; gx.fillText(txt, W - 80 * k, Y(g) - 4 * k);
  }
  gx.setLineDash([]);
  gx.strokeStyle = '#2c2a36';
  gx.lineWidth = 2 * k;
  gx.beginPath();
  for (const [s, g] of serie) { if (s > t) break; const x = X(s), y = Y(g); if (s === 0) gx.moveTo(x, y); else gx.lineTo(x, y); }
  gx.stroke();
  gx.fillStyle = '#7c6fae';
  gx.beginPath(); gx.arc(X(t), Y(d.a), 4 * k, 0, 7); gx.fill();
}

function etapas(d) {
  const hecho = { libre: ['libre', 'impacto', 'quieta', 'confirmada'].includes(d.fase) || d.impactoEn > 0, impacto: d.impactoEn > 0, quieta: d.confirmadaEn > 0, alerta: d.alertaEn > 0 && t >= d.alertaEn };
  const activo = { libre: d.fase === 'libre', impacto: false, quieta: d.fase === 'quieta', alerta: d.fase === 'confirmada' && t < d.alertaEn };
  for (const li of lista.children) {
    const k = li.dataset.et;
    li.dataset.estado = d.fase === 'descartada' && !hecho[k] ? 'no' : hecho[k] ? 'si' : activo[k] ? 'ahora' : '';
  }
  const txt = d.fase === 'descartada' ? `Descartado: ${d.motivo}. No se envía alerta.`
    : d.alertaEn > 0 && t >= d.alertaEn ? `Alerta R02 en el turno y en la familia, ${fmt(d.alertaEn - d.impactoEn, 1)} s después del golpe.`
    : d.fase === 'confirmada' ? 'Caída confirmada: el reloj la envía por 4G.'
    : d.fase === 'quieta' ? `Quieta ${fmt(t - d.quietoDesde, 1)} de ${fmt(UMBRAL.quietud, 0)} s…`
    : d.fase === 'impacto' ? `Impacto de ${fmt(d.pico, 1)} g.` : d.fase === 'libre' ? 'Caída libre: el sensor casi no siente peso.' : 'Caminando.';
  ui.querySelector('[data-fase]').textContent = txt;
  ui.querySelector('[data-num]').textContent = `${fmt(d.a)} g`;
  const anuncio = d.fase === 'descartada' ? txt : d.alertaEn > 0 && t >= d.alertaEn ? txt : '';
  if (anuncio && anuncio !== anunciado) { anunciado = anuncio; ui.querySelector('[data-viva]').textContent = anuncio; }
  if (!anuncio) anunciado = '';
}

function pose(dt) {
  const e = ESCENAS[escena], d = detector(escena, t);
  const h = e.altura(t) * 100, giro = e.giro(t);
  muneca.position.set(0, h + 3.4, 0);
  muneca.rotation.set(giro, 0, -giro * 0.12); // gira sobre el eje del antebrazo: el reloj queda de lado al caer
  const k = quieto.matches ? 1 : 1 - Math.exp(-dt / 0.35);
  abierto += ((vista === 'abrir' || vista === 'sensor' ? 1 : 0) - abierto) * k;
  sensor += ((vista === 'sensor' ? 1 : 0) - sensor) * k;
  capas.forEach((m, i) => { m.position.y = m.userData.y + abierto * (i * 1.1 + (m === chip ? 2.2 : 0)); });
  halo.material.opacity = abierto * (0.5 + 0.5 * Math.sin(performance.now() / 300));
  const alerta = d.alertaEn > 0 && t >= d.alertaEn;
  pantalla.material.emissive.setHex(alerta ? CRIT : d.fase === 'confirmada' ? ACENTO : 0x1a1726);
  pantalla.material.emissiveIntensity = alerta ? 0.6 + 0.4 * Math.sin(performance.now() / 160) : 0.4;
  // la masa se desplaza con la fuerza medida: en caída libre queda al centro, con 1 g cuelga, con el golpe se va al tope
  const desp = Math.max(-1.1, Math.min(1.1, -(d.a - 1) * 0.42 - 0.3));
  masa.position.y = desp;
  resortes.forEach((r) => {
    const s = r.userData.s, p = r.geometry.attributes.position;
    for (let i = 0; i < 13; i++) { const u = i / 12, y0 = s > 0 ? 4.9 : -3.7, y1 = s > 0 ? desp + 1.5 : desp - 1.5; p.setXYZ(i, (i % 2 ? 0.7 : -0.7) * (i > 0 && i < 12 ? 1 : 0), y0 + (y1 - y0) * u, 0); }
    p.needsUpdate = true;
  });
  const pos = new THREE.Vector3();
  reloj.getWorldPosition(pos);
  // cámara: lejos para ver la caída entera, cerca para abrir el reloj
  orbita += (orbitaObj - orbita) * k;
  const lejos = 170 - 120 * abierto + 30 * sensor, ang = 0.75 + orbita, alto = 0.55 - 0.25 * abierto;
  // la cámara sigue a la muñeca con retraso (se ve caer) y mira un poco por debajo, para que el gráfico no la tape
  camY += (pos.y - 12 * (1 - abierto) + 3 * sensor - camY) * (quieto.matches ? 1 : 1 - Math.exp(-dt / 0.6));
  const foco = new THREE.Vector3(pos.x, camY, pos.z);
  camera.position.set(foco.x + Math.sin(ang) * lejos, foco.y + lejos * alto, foco.z + Math.cos(ang) * lejos);
  camera.lookAt(foco);
  // la lupa flota sobre el reloj, en el plano de la pantalla, con el eje de medida vertical
  const derecha = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  lupa.position.copy(pos).addScaledVector(derecha, 7 * sensor).add(new THREE.Vector3(0, 17 * sensor, 0));
  lupa.rotation.y = ang;
  lupa.scale.setScalar(Math.max(0.001, 0.95 * sensor));
  lupa.visible = sensor > 0.01;
  etapas(d);
  grafico(d);
}

function tick(ahora) {
  const dt = ultimo ? Math.min(0.05, (ahora - ultimo) / 1000) : 1 / 60;
  ultimo = ahora;
  if (!tour && !quieto.matches && ahora - ultimaEntrada > 25000) { tour = true; tourT = 0; marcar(); }
  if (tour) {
    tourT = (tourT + dt) % LARGO_TOUR;
    const paso = RECORRIDO.filter(([s]) => s <= tourT).pop();
    if (paso[1] !== escena) { escena = paso[1]; serie = curva(escena); t = 0; marcar(); }
    if (paso[2] !== vista) { vista = paso[2]; marcar(); }
    pausado = false;
  }
  if (!pausado) t = Math.min(DURACION, t + dt);
  pose(dt);
  renderer.render(scene, camera);
  const quietoYa = pausado || (!tour && t >= DURACION && Math.abs(orbitaObj - orbita) < 1e-3);
  frame = visible && !document.hidden && !quietoYa ? requestAnimationFrame(tick) : 0;
}
function correr() { if (!frame && visible) { ultimo = 0; frame = requestAnimationFrame(tick); } }
new IntersectionObserver((e) => { visible = e[e.length - 1].isIntersecting; if (visible) correr(); }).observe(app);
document.addEventListener('visibilitychange', correr);
function escenaFija() { tour = false; escena = 'caida'; serie = curva(escena); t = DURACION; vista = 'sensor'; marcar(); pose(1); renderer.render(scene, camera); }
quieto.addEventListener('change', () => (quieto.matches ? escenaFija() : correr()));
tamano();
marcar();
if (quieto.matches) escenaFija(); else correr();
