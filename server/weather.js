// Meteorologia: céu limpo, nublado, chuva, trovoada e nevoeiro. É igual em todo o mapa e decide-se no anfitrião.
import { O, OBJECTS, WORLD, isUnder, TERRAIN, T, TICK_RATE } from '../shared/constants.js';

const rand = Math.random;
// para onde cada tempo costuma passar, e quantos segundos dura
const NEXT = {
  limpo: [['nublado', 5], ['nevoeiro', 2]], nublado: [['limpo', 3], ['chuva', 5], ['nevoeiro', 1]],
  chuva: [['nublado', 3], ['trovoada', 3], ['limpo', 1]], trovoada: [['chuva', 4], ['nublado', 2]], nevoeiro: [['limpo', 3], ['nublado', 2]],
};
const LAST = { limpo: [200, 380], nublado: [80, 160], chuva: [110, 220], trovoada: [80, 150], nevoeiro: [110, 200] };
export const WEATHER = { limpo: 'Céu limpo', nublado: 'Nublado', chuva: 'Chuva', trovoada: 'Trovoada', nevoeiro: 'Nevoeiro' };
const SAY = { chuva: 'Começou a chover. As fogueiras ao relento vão apagar-se.', trovoada: 'Vem aí uma trovoada! Afasta-te das árvores.', nevoeiro: 'O nevoeiro está a descer. Não vais ver quem vem lá.' };
const INDOOR = new Set([T.SOALHO, T.LADRILHO]);

export class Weather {
  constructor(g) { this.g = g; this.k = 'limpo'; this.t = 240; this.boltT = 10; }
  get wet() { return this.k === 'chuva' || this.k === 'trovoada'; }
  get noise() { return this.k === 'trovoada' ? 0.5 : this.k === 'chuva' ? 0.65 : 1; } // a chuva abafa o barulho
  set(k, t) {
    if (!LAST[k]) return; this.k = k; this.t = t ?? LAST[k][0] + rand() * (LAST[k][1] - LAST[k][0]); this.boltT = 4 + rand() * 6;
    if (SAY[k]) this.g.broadcast({ t: 'n', text: SAY[k], kind: k === 'trovoada' ? 'warn' : 'info' });
    if (this.wet) this.g.ev('weather', 'chuva'); this.g.ev('weather', k);
  }
  // debaixo de telha, ou encostado a pelo menos duas paredes
  sheltered(x, y) {
    const w = this.g.world; if (isUnder(y) || INDOOR.has(w.getT(x, y))) return true; let n = 0;
    for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const d = OBJECTS[w.getO(x + i, y + j)]; if (d.solid && !d.low) n++; } return n >= 2;
  }
  update(dt) {
    const g = this.g; this.t -= dt;
    if (this.t <= 0) { const L = NEXT[this.k]; let r = rand() * L.reduce((a, b) => a + b[1], 0), k = L[0][0]; for (const [n, w] of L) { r -= w; if (r <= 0) { k = n; break; } } this.set(k); }
    if (!this.wet) return;
    for (const f of g.fires) f.t -= dt * 1.5; // o fogo dos cocktails dura menos
    if (g.tick % (TICK_RATE * 3) === 0) for (const k of [...g.lights]) { const [x, y] = k.split(',').map(Number); if (g.world.getO(x, y) === O.FOGUEIRA && rand() < 0.35 && !this.sheltered(x, y)) { const m = g.meta.get(k); g.setTile(x, y, O.FOGUEIRA_APAGADA, g.world.getH(x, y)); if (m) g.meta.set(k, m); g.fx.push({ k: 'snd', s: 'hiss', x, y }); } }
    if (this.k !== 'trovoada' || (this.boltT -= dt) > 0) return;
    this.boltT = 5 + rand() * 11; const L = g.alivePlayers().filter(p => !isUnder(p.y)); if (!L.length) return;
    const p = L[(rand() * L.length) | 0], a = rand() * 6.283, d = 9 + rand() * 38; this.strike(Math.floor(p.x + Math.cos(a) * d), Math.floor(p.y % WORLD + Math.sin(a) * d));
  }
  // o raio procura a árvore mais perto e queima quem lá estiver
  strike(x, y) {
    const g = this.g, near = (x, y) => g.alivePlayers().some(p => Math.hypot(p.x - x - 0.5, p.y - y - 0.5) < 5), tree = g.findNear(x, y, 6, (o) => o.id === O.ARVORE); if (tree && !near(tree.x, tree.y)) { x = tree.x; y = tree.y; } if (near(x, y)) return;
    const o = g.world.getO(x, y); if (o === O.ARVORE) { g.setTile(x, y, O.ARVORE_MORTA); g.fires.push({ id: g.nextId++, x: x + 0.5, y: y + 0.5, r: 1.4, t: 6, dmg: 8, owner: null }); } else if (TERRAIN[g.world.getT(x, y)]?.solid) return;
    g.fx.push({ k: 'bolt', x: x + 0.5, y: y + 0.5 }); g.makeNoise(x, y, 18);
    for (const e of [...g.queryEnts(x + 0.5, y + 0.5, 3)]) if (Math.hypot(e.x - x - 0.5, e.y - y - 0.5) < 3 && !e.tame) g.hurtEnt(e, 90, null, 0, 0, false);
  }
  state() { return { k: this.k, t: this.t }; }
  load(d) { if (d && LAST[d.k]) { this.k = d.k; this.t = +d.t || 60; } }
}
