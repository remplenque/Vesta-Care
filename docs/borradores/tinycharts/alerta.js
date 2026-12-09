/* Una noche, una alerta: borrador interno (licencia Tinycharts no comercial; no se publica en el producto).
   Un flowchart: la cadena de estados baja por el centro, con dibujos de cada momento a los lados. */
const X = 700, YS = {durmiendo: 300, cayo: 450, abierta: 600, reconocida: 900, resuelta: 1080}, XE = 1060, YE = 750;
const words = (x, y, s, anchor = 'start') => out.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" class="it" font-size="18.5" fill="${INK}" letter-spacing=".5">${s}</text>`);
const small = (x, y, s, anchor = 'start') => out.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" class="it" font-size="15.5" fill="#5e4c3d">${s}</text>`);
function chip(cx, y, text) { const w = Math.max(92, text.length * 14.6 + 30); tag(cx - w / 2, y, w, text, tagN++); }
function pl(sx, sy, w, d, h = 40) { const [x, y] = at(sx, sy); board(x - 14, y - 14, w + 28, d + 28, 7, '#efe9da', '#c8bfa9', 12); cast(x, y, w, d, h); layShades(); }
/* la cama de Rosa: patas, colchón, almohada y frazada */
function cama(sx, sy) { const [x, y] = at(sx, sy), W = '#c9a27c';
  for (const [a, b] of [[0, 0], [120, 0], [0, 58], [120, 58]]) box(x + a, y + b, 0, 6, 6, 20, {left: W, marks: false, ink: 1});
  box(x, y, 20, 126, 64, 10, {left: W, top: '#d8b892', marks: false, ink: 1.1});
  box(x + 2, y + 2, 30, 122, 60, 9, {left: '#e8e2d4', top: '#fffdf6', marks: false, ink: 1});
  box(x + 92, y + 8, 39, 26, 48, 7, {left: '#e8e2d4', top: '#fbf7ec', marks: false, ink: .9});
  box(x + 4, y + 1, 39, 74, 62, 4, {left: PAL.sky, top: '#c8dcf3', marks: false, ink: .9});
  box(x + 126, y - 4, 0, 6, 72, 46, {left: W, top: '#d8b892', marks: false, ink: 1}); }
/* el baño: baldosas en el piso, un lavamanos y la barra de apoyo */
function bano(sx, sy) { const [x, y] = at(sx, sy);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) flat([P(x + i * 30, y + j * 30), P(x + i * 30 + 28, y + j * 30), P(x + i * 30 + 28, y + j * 30 + 28), P(x + i * 30, y + j * 30 + 28)], (i + j) % 2 ? '#dfeaee' : '#fffdf6');
  box(x + 96, y - 10, 0, 24, 30, 52, {left: '#dfeaee', top: '#f4f7f6', marks: false, ink: 1});
  lifeTurn(x + 108, y + 5, 52, [[11, 0], [12, 3], [9, 6]], '#fffdf6', {wall: 1.4, sink: 4, cap: '#dfeaee', seam: false});
  lifePipe([P(x - 2, y + 20, 40), P(x - 2, y + 70, 40)], 2.2, '#a6a4a4'); }
/* el mesón del turno con la pantalla del gemelo */
function turno(sx, sy) { const [x, y] = at(sx, sy);
  box(x, y, 0, 150, 56, 62, {left: '#e4dbcb', top: '#efe7d8', marks: false, ink: 1.1});
  box(x + 40, y + 8, 62, 66, 8, 44, {left: '#5a5470', top: '#6b6585', marks: false, ink: 1});
  for (let i = 0; i < 3; i++) box(x + 46 + i * 20, y + 7, 72, 14, 1, 12, {left: i === 1 ? PAL.rose : '#a9c8ee', top: '#fffdf6', marks: false, ink: .5});
  lifeCup(x + 128, y + 30, 62, 7); }
function draw(seed) {
  begin(seed); OX = 700; OY = 300;
  title('un flujo · statechart · borrador interno', 'Una noche, una alerta');
  out.push(`<text x="72" y="240" class="it" font-size="22" fill="${INK}" letter-spacing=".8">de la caída de Rosa al «ya estoy con ella»</text>`);
  const O = k => `class="spring obj" data-k="${k}"`;
  const links = (...ps) => ps.forEach(p => out.push(`<path class="link" d="M${p.map(q => q.join(' ')).join('L')}" fill="none" stroke="#a89c8a" stroke-width="1.7" stroke-dasharray="0.1 5.6" stroke-linecap="round"/>`));
  links([[600, 330], [360, 420]], [[600, 480], [360, 560]], [[790, 610], [1090, 470]], [[600, 930], [330, 980]], [[1120, 800], [1180, 900]]);
  group(O(0) + ' data-state="durmiendo"', () => { pl(210, 380, 140, 80, 56); cama(210, 380); group('class="bob"', () => person(120, 430, {hair: 'bun', hairCol: '#d9d4cc', shirt: PAL.pink, arm: 'down', look: 1, say: 'zzz'})); });
  group(O(1) + ' data-state="cayo"', () => { pl(240, 560, 120, 90, 52); bano(240, 560); person(210, 640, {hair: 'bun', hairCol: '#d9d4cc', shirt: PAL.pink, arm: 'up', look: 1, sit: 1, say: '¡ay!'}); small(90, 720, 'el reloj siente el golpe'); ticks(260, 600, 14, -2.6, -.6, 4, 10); });
  group(O(2) + ' data-state="abierta"', () => { pl(1080, 360, 150, 56, 62); turno(1080, 360); person(1250, 450, {hair: 'short', shirt: PAL.sage, arm: 'front', look: -1, say: 'suena en la pantalla'}); });
  group(O(3) + ' data-state="escalada"', () => { person(1200, 960, {hair: 'long', shirt: PAL.gold, arm: 'up', look: -1, say: '¿alguien está con Rosa?'}); small(1330, 1095, 'la directora recibe el aviso', 'end'); });
  group(O(4) + ' data-state="reconocida"', () => { group('class="bob"', () => person(250, 1010, {hair: 'short', shirt: PAL.sage, arm: 'wave', look: 1, say: 'voy en camino'})); small(130, 1090, 'Daniela la toma'); });
  group(O(5) + ' data-state="resuelta"', () => { person(430, 1250, {hair: 'bun', hairCol: '#d9d4cc', shirt: PAL.pink, arm: 'down', look: 1, sit: 1, say: 'ya estoy mejor'}); person(500, 1250, {hair: 'short', shirt: PAL.sage, arm: 'front', look: -1, say: 'ya estoy con ella'}); small(360, 1320, 'nota: «resbaló, sin lesión»'); });
  for (const [px, py] of [[500, 250], [960, 300], [1240, 700], [880, 1200], [140, 820]]) plus(px, py);
  route([X, YS.durmiendo + 58], [X, YS.cayo - 9]); words(X + 16, YS.durmiendo + 110, 'se levanta de noche');
  route([X, YS.cayo + 58], [X, YS.abierta - 9]); words(X + 16, YS.cayo + 110, 'el reloj siente el golpe');
  route([X, YS.abierta + 58], [X, YS.reconocida - 9]); words(X - 16, YS.abierta + 160, 'alguien la toma', 'end');
  route([X + 90, YS.abierta + 27], [XE, YE - 9]); words(X + 120, YS.abierta + 62, '[3 min sin respuesta]');
  route([XE, YE + 58], [X + 80, YS.reconocida + 27], false); words(XE - 10, YE + 130, 'la directora llama al turno', 'end');
  route([X, YS.reconocida + 58], [X, YS.resuelta - 9]); words(X + 16, YS.reconocida + 120, 'resolver [alguien la vio]');
  out.push(`<path id="trail" fill="none" stroke="${RED}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" opacity=".6"/>`);
  chip(X, YS.durmiendo, 'DURMIENDO'); chip(X, YS.cayo, 'SE CAYÓ'); chip(X, YS.abierta, 'ALERTA ABIERTA'); chip(XE, YE, 'ESCALADA'); chip(X, YS.reconocida, 'RECONOCIDA'); chip(X, YS.resuelta, 'RESUELTA');
  out.push(`<text x="72" y="1346" class="it" font-size="14.5" fill="#5e4c3d">Ilustrativo. El escalamiento a los 3 minutos viene de config/reglas.yaml (escalamiento_min).</text>`);
  out.push(`<text x="72" y="1370" class="it" font-size="14.5" fill="#5e4c3d">Borrador interno: la licencia de Tinycharts no permite uso comercial sin Tinycharts Pro.</text>`);
  group('id="token"', () => dot(0, 0, 13, '#d8554f', 1.2));
  finish();
}
const STOPS = {
  durmiendo: {at: [X, YS.durmiendo], k: 0, say: 'Rosa duerme. Su reloj 4G mide el pulso cada pocos minutos.'},
  cayo: {at: [X, YS.cayo], k: 1, say: 'Se levantó al baño y resbaló. El acelerómetro del reloj siente el golpe.'},
  abierta: {at: [X, YS.abierta], k: 2, say: 'La regla R02 abre una alerta crítica: suena en el turno y en el teléfono de la familia.'},
  escalada: {at: [XE, YE], k: 3, say: 'Pasaron 3 minutos sin que nadie la tomara: la directora recibe el aviso.'},
  reconocida: {at: [X, YS.reconocida], k: 4, say: 'Daniela la toma: todos ven que alguien va en camino.'},
  resuelta: {at: [X, YS.resuelta], k: 5, say: 'Resuelta con tipo y nota. Queda en la bitácora y en la auditoría.'},
};
function init(ctx) {
  const token = document.getElementById('token'), trail = document.getElementById('trail'), objs = [...document.querySelectorAll('.obj')];
  let name = 'durmiendo', vista = false, path = [], d = 0, moving = false, auto = false, autoT = 0, inked = [];
  const seat = p0 => { const p = onRoute(p0); token.setAttribute('transform', `translate(${p[0]} ${p[1]})`); if (inked.length) { inked.push(p); trail.setAttribute('d', 'M' + inked.map(q => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('L')); } };
  const paint = () => { objs.forEach(o => o.classList.toggle('on', +o.dataset.k === STOPS[name].k)); ctx.say(STOPS[name].say); };
  const via = {escalada: [[X + 90, YS.abierta + 27], [XE, YS.abierta + 27]], reconocidaDesdeEscalada: [[XE, YS.reconocida + 27], [X + 80, YS.reconocida + 27]]};
  function go(next, mid) { if (moving) return; moving = true; path = [STOPS[name].at, ...(mid || []), STOPS[next].at]; d = 0; name = next; ctx.clear(); }
  const noTodavia = () => ctx.say('Todavía no: nadie ha visto a Rosa. Primero alguien tiene que tomar la alerta.');
  const siguiente = () => ({durmiendo: () => go('cayo'), cayo: () => go('abierta'), abierta: () => { vista = true; go('reconocida'); }, escalada: () => { vista = true; go('reconocida', via.reconocidaDesdeEscalada); }, reconocida: () => go('resuelta')}[name] || (() => {}))();
  function menu() { ctx.clear(); if (auto) return;
    if (name === 'durmiendo') { ctx.button('next stop', siguiente); ctx.button('play it in order', () => { auto = true; autoT = .5; ctx.clear(); }); return; }
    if (name === 'cayo') { ctx.button('next stop', siguiente); return; }
    if (name === 'abierta') { ctx.button('alguien la toma', () => { vista = true; go('reconocida'); }); ctx.button('pasan 3 minutos', () => go('escalada', via.escalada)); ctx.button('resolver', noTodavia); return; }
    if (name === 'escalada') { ctx.button('la directora llama al turno', () => { vista = true; go('reconocida', via.reconocidaDesdeEscalada); }); ctx.button('resolver', noTodavia); return; }
    if (name === 'reconocida') { ctx.button('resolver', () => { if (!vista) return noTodavia(); go('resuelta'); }); return; }
    ctx.button('otra noche', reset); }
  function reset() { name = 'durmiendo'; vista = false; inked = []; trail.removeAttribute('d'); seat(STOPS.durmiendo.at); inked = [STOPS.durmiendo.at]; paint(); menu(); }
  ctx.hint('toca a las personas también'); reset();
  return { tick(t, dt) {
    if (auto && !moving) { autoT -= dt; if (autoT <= 0) { autoT = .9; if (name === 'resuelta') auto = false; else siguiente(); if (!auto) menu(); } }
    if (!moving) return; d += dt * 1.5; const n = path.length - 1, u = Math.min(n, d * n / Math.max(1, n * .55)), i = Math.min(n - 1, Math.floor(u)), f = u - i, e = f * f * (3 - 2 * f);
    const here = [lerp(path[i][0], path[i + 1][0], e), lerp(path[i][1], path[i + 1][1], e)]; seat(here); ctx.focus(here[0], here[1], 1.6);
    if (u >= n) { moving = false; const p = STOPS[name].at; ctx.focus(p[0], p[1], 1.6, auto ? 0 : 2.4); paint(); menu(); } } };
}
