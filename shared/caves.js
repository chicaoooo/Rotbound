// Cavernas: a segunda profundidade do mundo.
// O subsolo usa a mesma grelha, mas em y + WORLD: o bloco por baixo de (x, y) é (x, y + WORLD).
// Assim a rede, as colisões, os zombies e a gravação funcionam lá em baixo sem nada de especial,
// e quem está em camadas diferentes fica sempre a mais de 2000 blocos de distância.
//
// As galerias são calculadas por chunk a partir da seed: cada região tem uma sala, as salas ligam-se
// por túneis, e cada entrada de mina da superfície tem uma galeria até à sala da sua região.
import { CHUNK, CHUNKS, WORLD, CENTER, T, O, OBJECTS, hash2 } from './constants.js';
import { makeNoise2D, fbm } from './noise.js';
import { RUINS, makeSite, stampSite } from './sea.js';

const REGION = 48, EDGE = 32, ROOM = 5;
const NATURAL = new Set([0, O.ROCHA, O.CARVAO, O.FERRO, O.CRISTAL, O.PEDRAS]);

export class Caves {
  constructor(gen) {
    this.gen = gen; this.seed = gen.seed; this.entr = new Map();
    this.nA = makeNoise2D(this.seed ^ 0x6666); this.nB = makeNoise2D(this.seed ^ 0x7777); this.nC = makeNoise2D(this.seed ^ 0x8888);
  }
  // entrada de mina de um chunk da superfície ({x, y}) ou null. Só há nas montanhas.
  entranceIn(cx, cy) {
    if (cx < 2 || cy < 2 || cx >= CHUNKS - 2 || cy >= CHUNKS - 2) return null;
    const k = cx + cy * CHUNKS; let e = this.entr.get(k);
    if (e !== undefined) return e;
    e = null;
    if (hash2(cx, cy, this.seed + 501) < 0.3) {
      let ch = null;
      for (let i = 0; i < 6 && !e; i++) {
        const lx = 4 + ((hash2(cx, cy, this.seed + 510 + i) * (CHUNK - 8)) | 0), ly = 4 + ((hash2(cx, cy, this.seed + 530 + i) * (CHUNK - 8)) | 0);
        if (this.gen.biome(cx * CHUNK + lx, cy * CHUNK + ly) !== 'montanha') continue;
        if (!ch) ch = this.gen.generateBase(cx, cy);
        let ok = true; // não pode calhar em cima de uma casa nem fora da montanha
        for (let dy = -2; dy <= 2 && ok; dy++) for (let dx = -2; dx <= 2; dx++) { const q = (ly + dy) * CHUNK + lx + dx; if (ch.t[q] !== T.ROCHA_CHAO || !NATURAL.has(ch.o[q])) { ok = false; break; } }
        if (ok) e = { x: cx * CHUNK + lx, y: cy * CHUNK + ly };
      }
    }
    this.entr.set(k, e);
    return e;
  }
  // desenha a boca da mina no chunk da superfície
  stampEntrance(ch) {
    const e = this.entranceIn(ch.cx, ch.cy); if (!e) return;
    const lx = e.x % CHUNK, ly = e.y % CHUNK;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const wall = dy === -1 && Math.abs(dx) <= 1 || dy === 0 && Math.abs(dx) === 1;
      const o = dx === 0 && dy === 0 ? O.ENTRADA_MINA : wall ? O.ROCHA : 0;
      const i = (ly + dy) * CHUNK + lx + dx; ch.o[i] = o; ch.h[i] = OBJECTS[o].hp;
    }
  }
  node(rx, ry) {
    return { x: rx * REGION + 10 + hash2(rx, ry, this.seed + 601) * (REGION - 20), y: ry * REGION + 10 + hash2(rx, ry, this.seed + 602) * (REGION - 20), r: 3.5 + hash2(rx, ry, this.seed + 603) * 3.5 };
  }
  // santuário com um enigma, encostado a algumas das salas que não têm acampamento
  ruinIn(rx, ry) {
    if (!this.ruins) this.ruins = new Map(); const k = rx + ',' + ry; let s = this.ruins.get(k); if (s !== undefined) return s; s = null;
    const r = hash2(rx, ry, this.seed + 605);
    if (r > 0.35 && r < 0.47) {
      const n = this.node(rx, ry), kind = ['selos', 'luzes', 'estatuas'][(hash2(rx, ry, this.seed + 606) * 3) | 0], rows = RUINS[kind], h = rows.length, flip = hash2(rx, ry, this.seed + 607) < 0.5;
      const x = Math.floor(n.x) - 6, y = flip ? Math.floor(n.y) : Math.floor(n.y) - h + 1;
      let ok = x > EDGE + 4 && y > EDGE + 4 && x < WORLD - EDGE - 20 && y < WORLD - EDGE - 20;
      for (let cy = Math.floor((y - 8) / CHUNK); ok && cy <= Math.floor((y + h + 8) / CHUNK); cy++) for (let cx = Math.floor((x - 4) / CHUNK); cx <= Math.floor((x + 17) / CHUNK); cx++) { const e = this.entranceIn(cx, cy); if (e && e.x > x - 4 && e.x < x + 17 && e.y > y - 8 && e.y < y + h + 8) { ok = false; break; } }
      if (ok) { s = makeSite(kind, rows, x, y, hash2(rx, ry, this.seed + 608) < 0.5, flip, this.seed); s.flip = flip; }
    }
    this.ruins.set(k, s); return s;
  }
  ruinAt(x, y) { const s = this.ruinIn(Math.floor(x / REGION), Math.floor(y / REGION)); return s && x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h ? s : null; }
  generate(ch) { // ch.cy já vem com o deslocamento do subsolo
    const s = this.seed, x0 = ch.cx * CHUNK, y0 = (ch.cy - CHUNKS) * CHUNK;
    const segs = [], rooms = [], ents = [];
    const r0x = Math.floor((x0 - 8) / REGION) - 1, r0y = Math.floor((y0 - 8) / REGION) - 1, r1x = Math.floor((x0 + CHUNK + 8) / REGION) + 1, r1y = Math.floor((y0 + CHUNK + 8) / REGION) + 1;
    for (let ry = r0y; ry <= r1y; ry++) for (let rx = r0x; rx <= r1x; rx++) {
      const a = this.node(rx, ry), b = this.node(rx + 1, ry), c = this.node(rx, ry + 1);
      rooms.push(a); segs.push([a.x, a.y, b.x, b.y]);
      if (hash2(rx, ry, s + 604) < 0.7) segs.push([a.x, a.y, c.x, c.y]);
    }
    const scy = ch.cy - CHUNKS;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const e = this.entranceIn(ch.cx + dx, scy + dy); if (!e) continue;
      const n = this.node(Math.floor(e.x / REGION), Math.floor(e.y / REGION));
      ents.push(e); segs.push([e.x + 0.5, e.y + 0.5, n.x, n.y]);
    }
    for (let ly = 0; ly < CHUNK; ly++) for (let lx = 0; lx < CHUNK; lx++) {
      const x = x0 + lx, y = y0 + ly, i = ly * CHUNK + lx;
      if (x < EDGE || y < EDGE || x >= WORLD - EDGE || y >= WORLD - EDGE) { ch.t[i] = T.VAZIO; continue; }
      // coordenadas deformadas: túneis tortos em vez de linhas retas
      const wx = x + 0.5 + this.nA(x / 13, y / 13) * 3.5, wy = y + 0.5 + this.nB(x / 13, y / 13) * 3.5;
      let open = false, tunnel = false;
      for (const e of ents) if ((x - e.x) ** 2 + (y - e.y) ** 2 <= ROOM * ROOM) { open = tunnel = true; break; }
      if (!open) for (const n of rooms) if ((wx - n.x) ** 2 + (wy - n.y) ** 2 < n.r * n.r) { open = tunnel = true; break; }
      if (!open) for (const g of segs) if (segDist2(wx, wy, g) < 2.9) { open = tunnel = true; break; }
      if (!open && fbm(this.nC, x / 26, y / 26, 2) > 0.36) open = true;
      const r = hash2(x, y, s + 701), dist = Math.hypot(x - CENTER, y - CENTER) / CENTER;
      let t = T.CAVERNA, o = 0;
      if (!open) {
        const rich = 1.7 - dist; // quanto mais perto do centro, mais minério
        if (r < 0.028 * rich) o = O.FERRO; else if (r < 0.055 * rich) o = O.CARVAO; else if (r < 0.064 * rich) o = O.ENXOFRE;
        else if (dist < 0.5 && r < 0.074 * rich) o = O.CRISTAL; else o = O.ROCHA_FUNDA;
      } else {
        if (!tunnel && this.nB(x / 9 + 90, y / 9) > 0.3) t = T.AGUA;
        else if (r < 0.014) o = O.COGUMELO; else if (r < 0.03) o = O.PEDRAS; else if (r < 0.033) o = O.CAIXOTE_MINA; else if (r < 0.0335) o = O.PLACA;
      }
      ch.t[i] = t; ch.o[i] = o; ch.h[i] = OBJECTS[o].hp;
    }
    const put = (x, y, o) => { const lx = x - x0, ly = y - y0; if (lx < 0 || ly < 0 || lx >= CHUNK || ly >= CHUNK) return; const i = ly * CHUNK + lx; ch.t[i] = T.CAVERNA; ch.o[i] = o; ch.h[i] = OBJECTS[o].hp; };
    // acampamentos de mineiros abandonados nalgumas salas
    for (let ry = r0y; ry <= r1y; ry++) for (let rx = r0x; rx <= r1x; rx++) {
      if (hash2(rx, ry, s + 605) > 0.35) continue;
      const n = this.node(rx, ry), nx = Math.floor(n.x), ny = Math.floor(n.y);
      if (nx < EDGE + 8 || ny < EDGE + 8 || nx > WORLD - EDGE - 8 || ny > WORLD - EDGE - 8) continue;
      put(nx - 1, ny, O.CAIXOTE_MINA); put(nx + 1, ny, O.CAIXOTE_MINA); put(nx, ny - 1, O.MESA); put(nx + 1, ny + 1, O.CAMA_VELHA);
    }
    for (let ry = r0y; ry <= r1y; ry++) for (let rx = r0x; rx <= r1x; rx++) {
      const q = this.ruinIn(rx, ry); if (!q) continue; stampSite(ch, q, x0, y0, T.CAVERNA);
      for (let j = 1; j <= 5; j++) for (let i = 4; i <= 8; i++) put(q.x + i, q.flip ? q.y - j : q.y + q.h - 1 + j, 0); // átrio aberto em frente à entrada
    }
    for (const e of ents) { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) put(e.x + dx, e.y + dy, 0); put(e.x, e.y, O.ESCADA); }
  }
}
function segDist2(px, py, [ax, ay, bx, by]) {
  const dx = bx - ax, dy = by - ay; const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return (px - ax - dx * t) ** 2 + (py - ay - dy * t) ** 2;
}
