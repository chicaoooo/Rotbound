// O fundo dos lagos: a terceira camada do mundo (y + 2 * WORLD).
// Por baixo da água funda há fundo aberto; por baixo de terra, rocha. Nos lagos maiores há naufrágios
// e ruínas com enigmas. As ruínas também aparecem nas cavernas. Tudo sai da seed, sem guardar nada:
// o anfitrião volta a pedir a ruína de um sítio sempre que alguém lhe mexe.
import { CHUNK, CHUNKS, WORLD, T, O, OBJECTS, hash2 } from './constants.js';
import { makeNoise2D } from './noise.js';

const REGION = 52, EDGE = 32, DEEP = WORLD * 2;
// # muralha, D porta selada, c câmara, K cofre, k caixote, f laje, T tábua, A alavanca,
// 0-3 pilares, L lanterna, p placa de peso, S estátua, . livre
const SHELL = ['...#######...', '...#ckKkc#...', '...#ccccc#...', '######D######'];
export const RUINS = {
  selos: [...SHELL, '#fffTfffffff#', '#f0fffffff1f#', '#fffffffffff#', '#fffff#fffff#', '#f2fffffff3f#', '#fffffffffff#', '####fffff####'],
  luzes: [...SHELL, '#fffTfffffff#', '#fffLfLfLfff#', '#fffffffffff#', '#fffLfLfLfff#', '#fffffffffff#', '#fffLfLfLfff#', '####fffff####'],
  estatuas: [...SHELL, '#fffTfffAfff#', '#ffpf#f#fpff#', '#fffSfffffff#', '#fffffpffSff#', '#ffff#f#ffff#', '#fffffffSfff#', '####fffff####'],
};
const WRECKS = [
  ['....HHH....', '...HsssH...', '..HskssHH..', '..HssssssH.', '.HsssNssH..', '.HHsHHHHH..', '.HsssssssH.', '.HskssssssH', '..sssssksH.', '..HsssssH..', '...HssHH...', '....HHH....'],
  ['...HHHHHHHHHH....', '.HHsssssHssskHH..', 'HssskssssssssssH.', 'HsssssssHssssNssH', '.HHssssssssskHH..', '...HHHssHHHHH....'],
];

export class Sea {
  constructor(gen) { this.gen = gen; this.seed = gen.seed; this.cache = new Map(); this.n = makeNoise2D(this.seed ^ 0x9999); }
  // água funda à superfície (e algumas margens): é aí que há fundo aberto
  open(x, y) { const b = this.gen.biome(x, y); return b === 'agua_funda' || b === 'agua' && this.n(x / 9, y / 9) > -0.2; }
  deep(x, y) { return this.gen.biome(x, y) === 'agua_funda'; }
  // o que há numa região: ruína, naufrágio ou nada
  siteIn(rx, ry) {
    const k = rx + ',' + ry; let s = this.cache.get(k); if (s !== undefined) return s;
    s = null; const h = (i) => hash2(rx, ry, this.seed + 900 + i), r = h(0), wreck = r < 0.36;
    const kind = wreck ? 'naufragio' : ['selos', 'luzes', 'estatuas'][(h(1) * 3) | 0];
    const rows = wreck ? WRECKS[(h(2) * WRECKS.length) | 0] : RUINS[kind], W = rows[0].length, H = rows.length;
    for (let i = 0; i < 10 && !s; i++) {
      const x = rx * REGION + 2 + ((h(10 + i) * (REGION - W - 4)) | 0), y = ry * REGION + 2 + ((h(30 + i) * (REGION - H - 4)) | 0);
      if (x < EDGE || y < EDGE || x + W > WORLD - EDGE || y + H > WORLD - EDGE) continue;
      let ok = true; for (let b = -1; b <= H && ok; b += 4) for (let a = -1; a <= W; a += 4) if (!this.deep(x + a, y + b)) { ok = false; break; }
      if (ok && this.deep(x + W, y + H) && this.deep(x + W, y) && this.deep(x, y + H)) s = makeSite(kind, rows, x, y, h(3) < 0.5, h(4) < 0.5, this.seed);
    }
    this.cache.set(k, s); return s;
  }
  siteAt(x, y) { const s = this.siteIn(Math.floor(x / REGION), Math.floor(y / REGION)); return s && inside(s, x, y) ? s : null; }
  // a ruína de um bloco do mundo, em qualquer camada
  ruinAt(x, y) { const s = y >= DEEP ? this.siteAt(x, y - DEEP) : y >= WORLD ? this.gen.caves.ruinAt(x, y - WORLD) : null; return s && s.kind !== 'naufragio' ? { ...s, oy: y >= DEEP ? DEEP : WORLD } : null; }
  nearest(x, y, ruin, R = 12) {
    let b = null, bd = 1e9; const cx = Math.floor(x / REGION), cy = Math.floor(y / REGION);
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const s = this.siteIn(cx + i, cy + j); if (!s || ruin && s.kind !== ruin) continue; const d = Math.hypot(s.x + s.w / 2 - x, s.y + s.h / 2 - y); if (d < bd) { bd = d; b = s; } }
    return b;
  }
  generate(ch) { // ch.cy já vem com o deslocamento da camada
    const s = this.seed, x0 = ch.cx * CHUNK, y0 = (ch.cy - CHUNKS * 2) * CHUNK;
    for (let ly = 0; ly < CHUNK; ly++) for (let lx = 0; lx < CHUNK; lx++) {
      const x = x0 + lx, y = y0 + ly, i = ly * CHUNK + lx; let t = T.FUNDO, o = 0;
      if (x < EDGE || y < EDGE || x >= WORLD - EDGE || y >= WORLD - EDGE) { ch.t[i] = T.VAZIO; continue; }
      const r = hash2(x, y, s + 801);
      if (!this.open(x, y)) o = r < 0.02 ? O.FERRO : r < 0.03 ? O.CARVAO : O.ROCHA_FUNDA;
      else {
        const k = this.n(x / 12 + 40, y / 12);
        if (r < 0.0022) o = O.BOLHAS; else if (r < 0.0036) o = O.CAIXOTE_NAUFRAGIO; else if (r < 0.0085) o = O.OSTRA;
        else if (r < 0.018) o = O.PEDRAS; else if (r < 0.026) o = O.ROCHA; else if (k < -0.3 && r < 0.11) o = O.CORAL; else if (r > (k > 0.1 ? 0.72 : 0.96)) o = O.ALGAS;
      }
      ch.t[i] = t; ch.o[i] = o; ch.h[i] = OBJECTS[o].hp;
    }
    const a0 = Math.floor(x0 / REGION) - 1, b0 = Math.floor(y0 / REGION) - 1;
    for (let b = b0; b <= b0 + 2; b++) for (let a = a0; a <= a0 + 2; a++) { const q = this.siteIn(a, b); if (q) stampSite(ch, q, x0, y0, T.FUNDO); }
  }
}

const inside = (s, x, y) => x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h;
// prepara uma ruína: células já rodadas, ordem dos pilares, lanternas acesas
export function makeSite(kind, rows, x, y, fx, fy, seed) {
  const h = rows.length, w = rows[0].length, cells = [], h2 = (i) => hash2(x, y, seed + 950 + i); const s = { kind, x, y, w, h, cells, lamps: [], plates: [], statues: [], door: null };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const c = rows[fy ? h - 1 - j : j][fx ? w - 1 - i : i]; cells.push(c);
    if (c === 'L') s.lamps.push([x + i, y + j]); if (c === 'p') s.plates.push([x + i, y + j]); if (c === 'S') s.statues.push([x + i, y + j]); if (c === 'D') s.door = [x + i, y + j];
  }
  if (kind === 'selos') { s.order = [0, 1, 2, 3]; for (let i = 3; i > 0; i--) { const j = (h2(i) * (i + 1)) | 0; [s.order[i], s.order[j]] = [s.order[j], s.order[i]]; } }
  if (kind === 'luzes') { // começa resolvido e toca em três lanternas ao acaso: há sempre solução
    s.on = new Array(9).fill(true); const pick = [0, 1, 2, 3, 4, 5, 6, 7, 8].sort((a, b) => h2(20 + a) - h2(20 + b)).slice(0, 3);
    for (const q of pick) for (const n of lampNeighbours(q)) s.on[n] = !s.on[n];
  }
  return s;
}
// as lanternas estão numa grelha de 3 por 3: cada uma muda também as de cima, baixo e lados
export function lampNeighbours(i) { const x = i % 3, y = (i / 3) | 0, L = [i]; if (x) L.push(i - 1); if (x < 2) L.push(i + 1); if (y) L.push(i - 3); if (y < 2) L.push(i + 3); return L; }
export function riddle(s) {
  if (s.kind === 'selos') return '«' + s.order.map((q, i) => ['Ao princípio', 'Depois', 'Logo a seguir', 'E por fim'][i] + ' ' + ['o que tem escamas', 'a que muda de cara todas as noites', 'o que ninguém consegue fitar', 'a que prende os barcos ao fundo'][q]).join('. ') + '.» Quatro pilares esperam, por esta ordem.';
  if (s.kind === 'luzes') return '«Cada chama acorda ou adormece as vizinhas. Só quando as nove arderem juntas a porta se abre.»';
  return '«Três guardiões, três lugares dourados. Empurra-os até lá e o caminho abre-se.» Por baixo, em letra miúda: a alavanca devolve-os ao princípio.';
}
export function stampSite(ch, s, x0, y0, out) {
  for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) {
    const lx = s.x + i - x0, ly = s.y + j - y0; if (lx < 0 || ly < 0 || lx >= CHUNK || ly >= CHUNK) continue;
    const c = s.cells[j * s.w + i], k = ly * CHUNK + lx; if (c === '.') { if (out === T.CAVERNA) continue; if (ch.o[k] === O.ROCHA_FUNDA) ch.o[k] = 0; ch.h[k] = OBJECTS[ch.o[k]].hp; continue; }
    let t = T.RUINA, o = 0;
    if (c === '#') o = O.PAREDE_RUINA; else if (c === 'D') o = O.SELO; else if (c === 'c') t = T.CAMARA; else if (c === 'K') { t = T.CAMARA; o = O.COFRE_ANTIGO; } else if (c === 'k') { if (s.kind === 'naufragio') t = T.SOALHO; else t = T.CAMARA; o = O.CAIXOTE_NAUFRAGIO; }
    else if (c === 'T') o = O.TABULETA; else if (c === 'A') o = O.ALAVANCA; else if (c === 'L') o = s.on[s.lamps.findIndex(q => q[0] === s.x + i && q[1] === s.y + j)] ? O.LUZ_ACESA : O.LUZ_APAGADA;
    else if (c === 'p') t = T.PLACA_PESO; else if (c === 'S') o = O.ESTATUA; else if (c >= '0' && c <= '3') o = O.PILAR_PEIXE + +c;
    else if (c === 'H') { t = T.SOALHO; o = O.CASCO; } else if (c === 's') t = T.SOALHO; else if (c === 'N') { t = T.SOALHO; o = O.PLACA; }
    ch.t[k] = t; ch.o[k] = o; ch.h[k] = OBJECTS[o].hp;
  }
}
