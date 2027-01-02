// Pixel art gerada por código (sem ficheiros de imagem): terrenos e transições, objetos, sombras,
// personagens animadas e ícones.
import { T, O, OBJECTS, TERRAIN, ZT, ANIMALS, PLAYER_COLORS, hash2 } from '../shared/constants.js';

const S = 32;
export const frames = {};     // nome → {x,y,w,h}
export const icons = {};      // id de item → dataURL (para o HUD em HTML)
let atlas, actx, cursorX = 0, cursorY = 0, rowH = 0;
const ATLAS_W = 2048;

function hex(c) { return typeof c === 'number' ? '#' + c.toString(16).padStart(6, '0') : c; }
function shade(c, f) {
  c = hex(c); const n = parseInt(c.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (f > 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; } else { r *= 1 + f; g *= 1 + f; b *= 1 + f; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingEnabled = false; return [c, x]; }

// --- primitivas ---
function D(ctx) {
  return {
    ctx,
    rect(x, y, w, h, c) { ctx.fillStyle = hex(c); ctx.fillRect(Math.round(x / 2) * 2, Math.round(y / 2) * 2, Math.max(2, Math.round(w / 2) * 2), Math.max(2, Math.round(h / 2) * 2)); return this; },
    circ(x, y, r, c) { ctx.fillStyle = hex(c); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); return this; },
    ell(x, y, rx, ry, c, rot = 0) { ctx.fillStyle = hex(c); ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); ctx.fill(); return this; },
    line(x0, y0, x1, y1, c, w = 2) { ctx.strokeStyle = hex(c); ctx.lineWidth = Math.max(2, w); ctx.lineCap = 'square'; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); return this; },
    poly(pts, c) { ctx.fillStyle = hex(c); ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]); ctx.closePath(); ctx.fill(); return this; },
    px(x, y, c) { ctx.fillStyle = hex(c); ctx.fillRect(Math.floor(x / 2) * 2, Math.floor(y / 2) * 2, 2, 2); return this; },
  };
}
// limpa o anti-aliasing e acrescenta contorno (aspeto pixel art)
// Pós-processamento "pixel art": tira o anti-aliasing, reduz a paleta, acende a borda de cima,
// escurece a de baixo e põe contorno escuro à volta.
function crisp(ctx, w, h, outline = '#140f12', shadeEdges = true) {
  const im = ctx.getImageData(0, 0, w, h), d = im.data;
  for (let i = 3; i < d.length; i += 4) d[i] = d[i] > 96 ? 255 : 0;
  const a = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) a[i] = d[i * 4 + 3];
  // paleta reduzida (posterização)
  for (let i = 0; i < w * h; i++) if (a[i]) for (let k = 0; k < 3; k++) d[i * 4 + k] = Math.min(255, Math.round(d[i * 4 + k] / 17) * 17);
  if (shadeEdges) {
    const src = new Uint8ClampedArray(d);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (!a[i]) continue;
      const up = y > 0 && a[i - w], down = y < h - 1 && a[i + w], left = x > 0 && a[i - 1];
      let f = 0;
      if (!up) f = 0.22; else if (!left) f = 0.1;
      if (!down) f = -0.28;
      if (f) for (let k = 0; k < 3; k++) { const v = src[i * 4 + k]; d[i * 4 + k] = f > 0 ? v + (255 - v) * f : v * (1 + f); }
    }
  }
  if (outline) {
    const n = parseInt(outline.slice(1), 16); const or = (n >> 16) & 255, og = (n >> 8) & 255, ob = n & 255;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (a[i]) continue;
      if ((x > 0 && a[i - 1]) || (x < w - 1 && a[i + 1]) || (y > 0 && a[i - w]) || (y < h - 1 && a[i + w])) { d[i * 4] = or; d[i * 4 + 1] = og; d[i * 4 + 2] = ob; d[i * 4 + 3] = 255; }
    }
  }
  ctx.putImageData(im, 0, 0);
}
// Cada frame fica com 2 px de margem e as bordas "esticadas" para fora (extrusão):
// assim, com zoom fracionário, a placa gráfica nunca vai buscar cor ao frame vizinho.
const PAD = 2;
function add(name, c) {
  const w = c.width, h = c.height;
  if (cursorX + w + PAD * 2 > ATLAS_W) { cursorX = 0; cursorY += rowH; rowH = 0; }
  const x = cursorX + PAD, y = cursorY + PAD;
  actx.drawImage(c, x, y);
  for (let k = 1; k <= PAD; k++) {
    actx.drawImage(c, 0, 0, w, 1, x, y - k, w, 1);          // cima
    actx.drawImage(c, 0, h - 1, w, 1, x, y + h - 1 + k, w, 1); // baixo
    actx.drawImage(c, 0, 0, 1, h, x - k, y, 1, h);          // esquerda
    actx.drawImage(c, w - 1, 0, 1, h, x + w - 1 + k, y, 1, h); // direita
  }
  actx.drawImage(c, 0, 0, 1, 1, x - PAD, y - PAD, PAD, PAD); actx.drawImage(c, w - 1, 0, 1, 1, x + w, y - PAD, PAD, PAD);
  actx.drawImage(c, 0, h - 1, 1, 1, x - PAD, y + h, PAD, PAD); actx.drawImage(c, w - 1, h - 1, 1, 1, x + w, y + h, PAD, PAD);
  frames[name] = { x, y, w, h };
  cursorX += w + PAD * 2; rowH = Math.max(rowH, h + PAD * 2);
}
// Cada sprite é desenhado a metade da resolução (16×16) e ampliado 2× sem suavização:
// píxeis grandes e nítidos.
const PX = 2;
function sprite(name, fn, { w = S, h = S, outline = '#140f12', raw = false } = {}) {
  const lw = w / PX, lh = h / PX;
  const [c, ctx] = canvas(lw, lh); ctx.save(); ctx.scale(1 / PX, 1 / PX); fn(D(ctx), ctx); ctx.restore();
  if (!raw) crisp(ctx, lw, lh, outline, !!outline);
  const [big, bctx] = canvas(w, h); bctx.drawImage(c, 0, 0, w, h); add(name, big); return big;
}

// --- terreno ---
function terrainTile(id, v, rotten) {
  const L = S / PX; const [c, ctx] = canvas(L, L);
  const water = id === T.AGUA || id === T.AGUA_FUNDA;
  const base = rotten ? (water ? '#2c3420' : TERRAIN[T.TERRA_PODRE].color) : TERRAIN[id].color;
  const seed = id * 31 + v * 7 + (rotten ? 99 : 0);
  const P = (x, y, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, 1, 1); };
  // base com 3 tons e algum pontilhado (dithering)
  const tones = [shade(base, -0.1), shade(base, 0), shade(base, 0.07)];
  for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) {
    const r = hash2(x, y, seed);
    let t = r < 0.18 ? 0 : r > 0.86 ? 2 : 1;
    if (water) t = ((x + y * 2 + v * 3) % 8 < 2) ? 2 : r < 0.25 ? 0 : 1;
    P(x, y, tones[t]);
  }
  const rnd = (k) => hash2(k, v, seed + 3);
  const at = (k) => [(rnd(k) * L) | 0, (rnd(k + 40) * L) | 0];
  if (!rotten && (id === T.RELVA || id === T.FLORESTA || id === T.ERVA_SECA)) {
    // tufos de erva em forma de "v"
    for (let k = 0; k < 4; k++) { const [x, y] = at(k); P(x, y, shade(base, -0.22)); P(x + 1, y - 1, shade(base, 0.16)); P(x + 2, y, shade(base, -0.22)); }
    if (v === 3 && id !== T.FLORESTA) P(5 + (seed % 6), 6, id === T.ERVA_SECA ? '#c8b860' : '#c890a8');
  }
  if (water) { const [x, y] = at(1); P(x, y, shade(base, 0.25)); P(x + 1, y, shade(base, 0.25)); }
  if (rotten && !water) for (let k = 0; k < 3; k++) { const [x, y] = at(k); P(x, y, '#64723a'); P(x + 1, y, '#64723a'); if (k === 1) P(x, y + 2, '#9cbc4a'); }
  if (id === T.ASFALTO) { for (let k = 0; k < 3; k++) { const [x, y] = at(k); P(x, y, shade(base, -0.25)); } if (v === 1) { ctx.fillStyle = '#b0a050'; ctx.fillRect(7, 0, 2, 5); ctx.fillRect(7, 9, 2, 5); } }
  if (id === T.SOALHO) { ctx.fillStyle = shade(base, -0.28); for (let y = 0; y < L; y += 4) ctx.fillRect(0, y, L, 1); for (let r = 0; r < 4; r++) ctx.fillRect(((r * 5 + v * 3) % 14) + 1, r * 4, 1, 4); }
  if (id === T.LADRILHO) { ctx.fillStyle = shade(base, -0.18); ctx.fillRect(0, 7, L, 1); ctx.fillRect(7, 0, 1, L); ctx.fillRect(0, 15, L, 1); ctx.fillRect(15, 0, 1, L); }
  if (id === T.ROCHA_CHAO) for (let k = 0; k < 3; k++) { const [x, y] = at(k); P(x, y, shade(base, -0.2)); P(x + 1, y, shade(base, -0.2)); P(x, y - 1, shade(base, 0.12)); }
  if (id === T.AREIA) for (let k = 0; k < 4; k++) { const [x, y] = at(k); P(x, y, '#d8c890'); }
  if (id === T.LAMA) for (let k = 0; k < 2; k++) { const [x, y] = at(k); P(x, y, shade(base, -0.3)); P(x + 1, y, shade(base, -0.3)); }
  if (id === T.CAVERNA) for (let k = 0; k < 3; k++) { const [x, y] = at(k); P(x, y, shade(base, -0.28)); P(x + 1, y, shade(base, -0.28)); P(x + 1, y - 1, shade(base, 0.14)); if (k === 0) P((x + 7) % L, y, '#6a6478'); }
  if (id === T.FUNDO) for (let k = 0; k < 3; k++) { const [x, y] = at(k); ctx.fillStyle = shade(base, k ? 0.14 : -0.16); ctx.fillRect(x, y, 4, 1); ctx.fillRect(x + 2, y + 1, 4, 1); }
  if (id === T.RUINA || id === T.CAMARA || id === T.PLACA_PESO) { ctx.fillStyle = shade(base, -0.3); ctx.fillRect(0, 15, L, 1); ctx.fillRect(15, 0, 1, L); ctx.fillStyle = shade(base, 0.16); ctx.fillRect(0, 0, L, 1); ctx.fillRect(0, 0, 1, L); if (v === 1) { const [x, y] = at(0); ctx.fillStyle = shade(base, -0.25); ctx.fillRect(x, y, 1, 4); ctx.fillRect(x + 1, y + 3, 3, 1); } if (v === 2) { const [x, y] = at(1); ctx.fillStyle = '#4f7a4c'; ctx.fillRect(x, y, 3, 2); } }
  if (id === T.PLACA_PESO) { ctx.strokeStyle = '#f0d070'; ctx.lineWidth = 1; ctx.strokeRect(3.5, 3.5, 9, 9); ctx.fillStyle = '#f0d070'; ctx.fillRect(7, 7, 2, 2); }
  if (id === T.HORTA || id === T.HORTA_MOLHADA) for (let y = 0; y < L; y += 4) { ctx.fillStyle = shade(base, -0.28); ctx.fillRect(0, y, L, 1); ctx.fillStyle = shade(base, 0.14); ctx.fillRect(0, y + 2, L, 1); for (let k = 0; k < 2; k++) P((rnd(y + k) * L) | 0, y + 3, shade(base, 0.24)); }
  if (id === T.CRATERA) for (let k = 0; k < 3; k++) { const [x, y] = at(k); P(x, y, '#55662a'); }
  const [big, bctx] = canvas(S, S); bctx.drawImage(c, 0, 0, S, S);
  add((rotten ? 'r' : 't') + id + '_' + v, big);
}

// Transição entre terrenos: a margem do vizinho entra pelo bloco com um recorte irregular.
// dir: 0 cima, 1 direita, 2 baixo, 3 esquerda (o lado onde está o vizinho)
export const EDGE_ORDER = [T.AGUA_FUNDA, T.AGUA, T.LAMA, T.AREIA, T.ROCHA_CHAO, T.CAVERNA, T.ERVA_SECA, T.RELVA, T.FLORESTA];
function edgeTile(id, dir, v, rotten) {
  const L = S / PX; const [c, ctx] = canvas(L, L); const base = rotten ? TERRAIN[T.TERRA_PODRE].color : TERRAIN[id].color;
  let d = 2;
  for (let k = 0; k < L; k++) {
    const r = hash2(k, v, id * 7 + dir * 13 + 400); d = Math.max(1, Math.min(4, d + (r < 0.33 ? -1 : r > 0.66 ? 1 : 0)));
    if (k === 0 || k === L - 1) d = 2; // as pontas batem certo com o bloco do lado
    for (let j = 0; j <= d; j++) {
      const x = dir === 0 || dir === 2 ? k : dir === 1 ? L - 1 - j : j, y = dir === 1 || dir === 3 ? k : dir === 2 ? L - 1 - j : j;
      ctx.fillStyle = j === d ? 'rgba(0,0,0,0.28)' : shade(base, j === d - 1 ? 0.1 : hash2(k, j, id) < 0.3 ? -0.1 : 0); ctx.fillRect(x, y, 1, 1);
    }
  }
  const [big, bctx] = canvas(S, S); bctx.drawImage(c, 0, 0, S, S); add((rotten ? 'er' : 'e' + id) + '_' + dir + '_' + v, big);
}
// árvore grande (48×60): tronco no bloco, copa a passar para os blocos de cima
function bigTree(d, v, dead) {
  if (dead) {
    d.ell(24, 56, 10, 3, '#3d302a').rect(20, 24, 8, 32, '#4a3a33').rect(20, 24, 3, 32, '#5d4a41');
    d.line(23, 30, 9, 12, '#4a3a33', 4).line(25, 26, 38, 8, '#4a3a33', 4).line(24, 38, 40, 28, '#3d302a', 3).line(14, 18, 6, 20, '#3d302a', 2).line(33, 14, 44, 14, '#3d302a', 2).line(24, 26, 24, 6, '#4a3a33', 3); return;
  }
  const g = ['#2f6b2a', '#3a7230', '#275c2c'][v];
  d.ell(24, 56, 10, 3, '#3f2a18').rect(20, 38, 8, 18, '#5a3b22').rect(20, 38, 3, 18, '#74502f').line(21, 54, 15, 57, '#5a3b22', 3).line(27, 54, 33, 57, '#5a3b22', 3);
  if (v === 2) { // pinheiro
    for (const [y, w] of [[44, 21], [32, 18], [21, 14], [11, 9]]) d.poly([24 - w, y, 24, y - 20, 24 + w, y], shade(g, -0.22)).poly([24 - w + 3, y - 3, 23, y - 19, 25, y - 3], shade(g, 0.1));
    return;
  }
  const blob = v === 0 ? [[24, 22, 19], [12, 27, 11], [36, 27, 11], [24, 34, 13]] : [[24, 20, 17], [13, 20, 11], [34, 24, 13], [22, 32, 14]];
  for (const [x, y, r] of blob) d.circ(x, y + 2, r, shade(g, -0.34));
  for (const [x, y, r] of blob) d.circ(x - 1, y - 1, r - 3, g);
  for (const [x, y, r] of [[18, 13, 7], [30, 18, 5], [12, 23, 5], [25, 27, 5]]) d.circ(x, y, r, shade(g, 0.14)).circ(x - 2, y - 2, r - 3, shade(g, 0.3));
  for (let i = 0; i < 16; i++) { const a = hash2(i, v, 77) * 6.28, r = hash2(i, v, 78) * 17; d.px(24 + Math.cos(a) * r, 23 + Math.sin(a) * r, i % 2 ? shade(g, -0.3) : shade(g, 0.4)); }
}
// --- objetos ---
function tree(d, dead, v = 0) {
  if (dead) {
    d.rect(14, 12, 5, 18, '#4a3a33').line(16, 16, 7, 7, '#4a3a33', 3).line(17, 14, 26, 5, '#4a3a33', 3).line(16, 22, 25, 17, '#3d302a', 2).circ(16, 28, 4, '#3d302a');
    return;
  }
  d.rect(14, 22, 5, 9, '#5a3b22');
  const g = ['#2f6b2a', '#326f2c', '#2b6327'][v % 3];
  d.circ(16, 14, 12, shade(g, -0.25)).circ(11, 12, 7, g).circ(21, 11, 7, g).circ(16, 18, 8, g).circ(16, 9, 6, shade(g, 0.12)).circ(12, 9, 3, shade(g, 0.3)).circ(20, 15, 3, shade(g, 0.15));
}
function rock(d, speck, tone = '#8a8a8e') {
  d.poly([4, 24, 6, 10, 14, 4, 24, 6, 29, 16, 27, 27, 14, 29], shade(tone, -0.1)).poly([7, 21, 9, 11, 15, 7, 22, 8, 26, 16, 24, 23, 14, 25], tone).poly([10, 12, 15, 8, 20, 9, 17, 13], shade(tone, 0.25));
  if (speck) for (const [x, y] of [[10, 18], [18, 15], [21, 21], [13, 13], [16, 22], [22, 12]]) d.rect(x, y, 3, 3, speck).px(x, y, shade(speck, 0.4));
}
function caveTop(d, ore) {
  d.rect(0, 0, 32, 32, '#2b2732');
  for (let i = 0; i < 9; i++) { const x = hash2(i, 3, 5) * 30, y = hash2(i, 7, 5) * 30; d.rect(x, y, 4, 2, i % 2 ? '#37323f' : '#211e27'); }
  if (ore) for (const [x, y] of [[6, 7], [19, 5], [12, 15], [24, 17], [7, 24], [18, 25]]) d.rect(x, y, 4, 4, ore).px(x, y, shade(ore, 0.45)).px(x + 2, y + 4, shade(ore, -0.4));
}
// parede de caverna vista de frente (quando o bloco de baixo está aberto)
function caveFront(d, ore) {
  caveTop(d, ore); d.rect(0, 12, 32, 20, '#4b4453').rect(0, 12, 32, 2, '#6d6478').rect(0, 28, 32, 4, '#2e2934');
  for (let i = 0; i < 7; i++) { const x = hash2(i, 9, 6) * 30, y = 15 + hash2(i, 4, 6) * 11; d.rect(x, y, 2, 5, '#39343f').px(x + 2, y, '#5d5568'); }
  if (ore) for (const [x, y] of [[5, 16], [15, 21], [24, 15], [21, 24], [9, 25]]) d.rect(x, y, 4, 4, ore).px(x, y, shade(ore, 0.5));
}
export const CAVE_ORE = { [O.ROCHA_FUNDA]: null, [O.CARVAO]: '#121216', [O.FERRO]: '#c0703a', [O.ENXOFRE]: '#e8d030', [O.CRISTAL]: '#9ad848' };
function planks(d, c, vertical) {
  d.rect(1, 1, 30, 30, c);
  for (let i = 0; i < 4; i++) vertical ? d.rect(1 + i * 8, 1, 1, 30, shade(c, -0.3)) : d.rect(1, 1 + i * 8, 30, 1, shade(c, -0.3));
  d.rect(1, 1, 30, 2, shade(c, 0.2));
}
// símbolos dos pilares: peixe, lua, sol, âncora
function glyph(d, k, c) {
  if (k === 0) d.ell(15, 15, 6, 4, c).poly([19, 15, 25, 10, 25, 20], c);
  else if (k === 1) { d.circ(16, 15, 7, c).circ(19, 13, 6, c === '#ffe28a' ? '#a08c54' : '#7c9490'); }
  else if (k === 2) { d.circ(16, 15, 4, c); for (let a = 0; a < 8; a++) d.line(16 + Math.cos(a * 0.785) * 6, 15 + Math.sin(a * 0.785) * 6, 16 + Math.cos(a * 0.785) * 8, 15 + Math.sin(a * 0.785) * 8, c, 2); }
  else d.rect(15, 8, 3, 15, c).rect(11, 11, 11, 2, c).line(9, 17, 12, 22, c, 2).line(23, 17, 20, 22, c, 2).rect(12, 21, 9, 2, c);
}
const OBJ_DRAW = {
  [O.ARVORE]: (d) => tree(d, false), [O.ARVORE_MORTA]: (d) => tree(d, true),
  [O.ARBUSTO]: (d) => d.circ(16, 18, 9, '#3d7a35').circ(11, 15, 5, '#4a8a3f').circ(21, 16, 5, '#4a8a3f').circ(16, 13, 4, '#5a9a4a'),
  [O.ERVA_ALTA]: (d) => { for (let i = 0; i < 7; i++) d.line(8 + i * 3, 28, 6 + i * 3 + (i % 3), 12 + (i % 2) * 5, i % 2 ? '#6a9a40' : '#7db04a', 2); },
  [O.ARBUSTO_BAGAS]: (d) => { d.circ(16, 18, 9, '#2f6a35').circ(11, 15, 5, '#3a7a3f').circ(21, 16, 5, '#3a7a3f'); for (const [x, y] of [[10, 16], [16, 12], [21, 18], [14, 21], [19, 13], [23, 22]]) d.circ(x, y, 2, '#d0304a').px(x - 1, y - 1, '#ff90a0'); },
  [O.ARBUSTO_VAZIO]: (d) => d.circ(16, 18, 8, '#3d6a35').circ(11, 15, 4, '#4a7a3f').circ(21, 16, 4, '#4a7a3f'),
  [O.ERVAS_MED]: (d) => { for (let i = 0; i < 5; i++) d.line(16, 27, 8 + i * 4, 14, '#4f9a50', 2); for (const [x, y] of [[8, 13], [16, 10], [24, 13], [12, 11], [20, 11]]) d.circ(x, y, 2, '#f0f0f0').px(x, y, '#f0d040'); },
  [O.PEDRAS]: (d) => d.circ(11, 20, 4, '#8a8a8e').circ(20, 23, 3, '#7a7a80').circ(18, 15, 3, '#9a9aa0').px(10, 18, '#c0c0c4'),
  [O.ROCHA]: (d) => rock(d), [O.CARVAO]: (d) => rock(d, '#1c1c20'), [O.FERRO]: (d) => rock(d, '#c0703a'), [O.ENXOFRE]: (d) => rock(d, '#e8d030', '#9a9070'),
  [O.CRISTAL]: (d) => { rock(d, null, '#3e4432'); d.poly([10, 24, 13, 6, 17, 24], '#8ad040').poly([15, 24, 20, 3, 24, 24], '#b0e860').poly([19, 26, 25, 12, 28, 26], '#6aa82a').line(19, 6, 20, 18, '#ecffc8', 1); },
  [O.CARRO]: (d) => { d.rect(2, 7, 28, 18, '#7a4030').rect(7, 9, 9, 14, '#5a7a8a').rect(18, 9, 6, 14, '#4a6a78').rect(2, 7, 28, 2, '#9a5a40'); d.rect(4, 5, 5, 3, '#1a1a1a').rect(22, 5, 5, 3, '#1a1a1a').rect(4, 24, 5, 3, '#1a1a1a').rect(22, 24, 5, 3, '#1a1a1a'); d.rect(26, 14, 3, 4, '#8a6a30'); },
  [O.CAIXOTE]: (d) => { d.rect(5, 6, 22, 20, '#a07040').rect(5, 6, 22, 3, '#c09060'); d.line(6, 8, 26, 25, '#704a28', 2).line(26, 8, 6, 25, '#704a28', 2); },
  [O.PAREDE_VELHA]: (d) => { d.rect(0, 0, 32, 32, '#6a5a50'); for (let y = 0; y < 32; y += 8) { d.rect(0, y, 32, 1, '#4a3c34'); for (let x = (y / 8) % 2 ? 0 : 8; x < 32; x += 16) d.rect(x, y, 1, 8, '#4a3c34'); } d.rect(0, 0, 32, 2, '#8a7a6a'); },
  [O.CAMA_VELHA]: (d) => { d.rect(6, 3, 20, 26, '#704a30').rect(8, 5, 16, 22, '#a0a0b8').rect(9, 6, 14, 6, '#e0e0e8').rect(8, 16, 16, 11, '#6a6a90'); },
  [O.BOMBA_GAS]: (d) => { d.rect(8, 4, 16, 24, '#b03030').rect(11, 7, 10, 7, '#202020').rect(12, 8, 8, 5, '#80e080').rect(22, 14, 4, 10, '#303030'); },
  [O.ARMARIO_MED]: (d) => { d.rect(5, 4, 22, 24, '#e8e8e8').rect(5, 4, 22, 2, '#ffffff').rect(14, 9, 4, 14, '#d02020').rect(9, 14, 14, 4, '#d02020'); },
  [O.CAIXA_MILITAR]: (d) => { d.rect(3, 7, 26, 18, '#4a5a30').rect(3, 7, 26, 3, '#5f7040').rect(6, 13, 20, 1, '#2a3418').rect(13, 15, 6, 4, '#c0b060'); },
  [O.CORACAO]: (d) => { d.circ(16, 16, 13, '#1e2a10').circ(16, 16, 10, '#5a7a1a').circ(13, 13, 5, '#9ac040').circ(19, 18, 4, '#6a8a1a').circ(12, 12, 2, '#e0ff90'); d.line(3, 6, 10, 11, '#3a4a1a', 2).line(29, 8, 22, 12, '#3a4a1a', 2).line(5, 28, 11, 21, '#3a4a1a', 2); },
  [O.PAREDE_BETAO]: (d) => { d.rect(0, 0, 32, 32, '#7c7a72').rect(0, 0, 32, 3, '#a09d94'); d.rect(0, 15, 32, 2, '#5c5a54'); for (const [x, y] of [[5, 7], [20, 9], [11, 22], [25, 25], [16, 4]]) d.rect(x, y, 2, 2, '#66645c'); d.line(22, 18, 27, 28, '#55534c', 2); },
  ...Object.fromEntries([0, 1, 2].flatMap(j => [
    [O.TRIGO_1 + j, (d) => { for (let i = 0; i < 8; i++) { const x = 4 + (i % 4) * 8, y = i < 4 ? 15 : 30, h = [6, 11, 14][j]; d.line(x, y, x + (i % 2 ? 1 : -1), y - h, j === 2 ? '#d0a840' : '#7aa840', 2); if (j === 2) d.ell(x + (i % 2 ? 1 : -1), y - h, 2, 4, '#eccc64'); } }],
    [O.CENOURA_1 + j, (d) => { for (const [x, y] of [[9, 14], [23, 14], [9, 28], [23, 28]]) { for (let i = -1; i <= 1; i++) d.line(x, y, x + i * (2 + j * 2), y - 5 - j * 3, '#4f9a3c', 2); if (j === 2) d.ell(x, y, 3, 2, '#e87828'); } }],
    [O.TOMATE_1 + j, (d) => { for (const [x, y] of [[9, 15], [23, 15], [9, 30], [23, 30]]) { d.ell(x, y - 2 - j * 3, 3 + j * 1.5, 2 + j * 3, '#3f7c30'); if (j === 2) d.circ(x - 3, y - 5, 2, '#d8362a').circ(x + 2, y - 11, 2, '#d8362a').circ(x + 3, y - 4, 2, '#e85040'); } }],
    [O.BATATA_1 + j, (d) => { for (const [x, y] of [[9, 14], [23, 14], [9, 28], [23, 28]]) { d.ell(x, y - 2, 3 + j * 2, 2 + j * 1.5, j === 2 ? '#5c8a3a' : '#467c38').px(x, y - 4, '#8abc60'); if (j === 2) d.circ(x + 4, y + 1, 2, '#b89058').px(x - 1, y - 4, '#f0e8ff'); } }],
  ])),
  [O.VEDACAO]: (d) => OBJ_DRAW[O.CERCA](d),
  [O.CANCELA]: (d) => { d.rect(1, 3, 4, 26, '#6a4422').rect(27, 3, 4, 26, '#6a4422').rect(5, 8, 22, 3, '#b07a44').rect(5, 15, 22, 3, '#b07a44').rect(5, 22, 22, 3, '#b07a44').line(6, 24, 26, 9, '#8a5a30', 2).rect(23, 14, 3, 4, '#404448'); },
  [O.CANCELA_ABERTA]: (d) => { d.rect(1, 3, 4, 26, '#6a4422').rect(27, 3, 4, 26, '#6a4422').rect(4, 20, 4, 11, '#b07a44'); },
  [O.FOGUEIRA_APAGADA]: (d) => { for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; d.circ(16 + Math.cos(a) * 10, 17 + Math.sin(a) * 10, 3, '#6a6a70'); } d.circ(16, 17, 7, '#2e2a28').line(9, 22, 23, 12, '#1c1614', 3).line(9, 12, 23, 22, '#1c1614', 3); },
  [O.MERCADOR]: (d) => { d.rect(10, 8, 12, 12, '#54683c').circ(16, 7, 5, '#d8a888').rect(9, 2, 14, 3, '#6a4c30').rect(1, 18, 30, 11, '#8e6438').rect(1, 27, 30, 3, '#5a3c20').rect(4, 20, 6, 5, '#3a7a5a').rect(13, 20, 6, 5, '#a83a30').rect(22, 20, 6, 5, '#e0b040'); for (let i = 0; i < 6; i++) d.rect(i * 5 + 1, 0, 5, 3, i % 2 ? '#e8dcc0' : '#a83a30'); },
  [O.CAIXA_AEREA]: (d) => { d.rect(3, 6, 26, 22, '#6a7448').rect(3, 6, 26, 3, '#8a9460').rect(8, 6, 3, 22, '#3a3f2a').rect(21, 6, 3, 22, '#3a3f2a').rect(14, 11, 4, 12, '#c03828').rect(10, 15, 12, 4, '#c03828').poly([22, 2, 32, 0, 32, 14, 26, 10], '#d88838'); },
  [O.CERCA]: (d) => { d.rect(4, 4, 4, 26, '#8a5a30').rect(24, 4, 4, 26, '#8a5a30').rect(0, 9, 32, 4, '#a06c3a').rect(0, 20, 32, 4, '#a06c3a').rect(4, 2, 4, 3, '#b07a44').rect(24, 2, 4, 3, '#b07a44'); },
  [O.CULTIVO]: (d) => { d.rect(2, 22, 28, 6, '#5a4228'); for (let i = 0; i < 4; i++) { const x = 5 + i * 7; d.line(x, 26, x, 10, '#6a9a34', 2).line(x, 16, x - 3, 12, '#7aae40', 2).line(x, 14, x + 3, 9, '#7aae40', 2); if (i % 2 === 0) d.rect(x - 1, 7, 3, 3, '#d8c040'); else d.rect(x + 1, 9, 3, 3, '#c03a3a'); } },
  [O.MESA]: (d) => { d.rect(4, 7, 24, 16, '#9a6a3a').rect(4, 7, 24, 3, '#b8844c').rect(6, 22, 3, 6, '#6a4422').rect(23, 22, 3, 6, '#6a4422').rect(12, 11, 7, 5, '#d8d0b8').rect(13, 12, 5, 1, '#8a8070'); },
  [O.SACOS]: (d) => { for (const [x, y] of [[1, 17], [11, 17], [21, 17], [6, 8], [16, 8]]) d.rect(x, y, 10, 9, '#b8a678').rect(x, y, 10, 2, '#d0c090').rect(x + 1, y + 7, 8, 2, '#8a7a52'); },
  [O.TENDA]: (d) => { d.poly([2, 28, 16, 4, 30, 28], '#5f6a3a').poly([16, 4, 30, 28, 16, 28], '#4a5430').poly([12, 28, 16, 16, 20, 28], '#202418').line(16, 4, 16, 28, '#3a4024', 2); },
  [O.ESTANTE]: (d) => { d.rect(3, 3, 26, 26, '#5a3a20').rect(5, 5, 22, 22, '#3a2412'); const C = ['#a03030', '#3060a0', '#c0a030', '#307040', '#5a7a2a', '#c06020'];
    for (let row = 0; row < 3; row++) { d.rect(5, 11 + row * 7, 22, 1, '#6a4422'); for (let i = 0; i < 6; i++) if ((row * 7 + i * 3) % 5) d.rect(6 + i * 3.5, 6 + row * 7, 3, 5, C[(row + i) % 6]); } },
  [O.PLACA]: (d) => { d.rect(9, 8, 14, 17, '#e8dcb0').line(11, 12, 21, 12, '#806040', 1).line(11, 16, 20, 16, '#806040', 1).line(11, 20, 18, 20, '#806040', 1); },
  [O.ENTRADA_MINA]: (d) => { d.rect(0, 0, 32, 32, '#57534e').poly([2, 32, 5, 8, 16, 2, 27, 8, 30, 32], '#0b0a0d').rect(3, 8, 4, 24, '#8a5a30').rect(25, 8, 4, 24, '#8a5a30').rect(2, 5, 28, 5, '#a06c3a').rect(2, 5, 28, 1, '#c08a50'); for (let y = 16; y < 32; y += 6) d.rect(11, y, 10, 2, '#6a4a2a'); d.rect(11, 14, 2, 18, '#7a5632').rect(19, 14, 2, 18, '#7a5632').rect(14, 1, 4, 5, '#ffcf60'); },
  [O.ESCADA_CASA]: (d) => { d.rect(3, 1, 26, 30, '#5a3c22'); for (let y = 2; y < 30; y += 5) d.rect(5, y, 22, 4, y % 2 ? '#a87844' : '#9a6c3c'); d.poly([16, 6, 23, 14, 9, 14], '#f0e0a0'); },
  [O.ESCADA_TOPO]: (d) => { d.rect(1, 1, 30, 30, '#5a3c22').rect(4, 4, 24, 24, '#14100c'); for (let y = 5; y < 20; y += 5) d.rect(7, y, 18, 3, '#6a4a28'); d.poly([16, 25, 23, 17, 9, 17], '#f0e0a0'); },
  [O.JANELA]: (d) => { d.rect(0, 0, 32, 32, '#8a7c64').rect(3, 8, 26, 16, '#5a3c22').rect(5, 10, 22, 12, '#9fd0e0').rect(15, 10, 2, 12, '#5a3c22').line(7, 20, 13, 12, '#e0f4fa', 1); },
  [O.CARRO_AVARIADO]: (d) => { d.rect(5, 1, 22, 30, '#3c5a78').rect(7, 9, 18, 6, '#1c2428').rect(7, 22, 18, 5, '#1c2428').rect(7, 2, 18, 6, '#2a2a2c').circ(13, 5, 2, '#d08030').circ(20, 5, 2, '#8a8a90'); },
  [O.ESCADA]: (d) => { d.ell(16, 17, 13, 13, '#8fa6bd').ell(16, 17, 10, 10, '#c8dcf0'); d.rect(9, 1, 3, 30, '#8a5a30').rect(20, 1, 3, 30, '#8a5a30'); for (let y = 4; y < 30; y += 6) d.rect(9, y, 14, 3, '#b07a44'); },
  [O.ROCHA_FUNDA]: (d) => caveTop(d),
  [O.ALGAS]: (d) => { for (let i = 0; i < 5; i++) { const x = 6 + i * 5; d.line(x, 30, x + (i % 2 ? 3 : -3), 18, '#2f7a4c', 3).line(x + (i % 2 ? 3 : -3), 18, x + (i % 2 ? -1 : 2), 5 + (i * 7 % 6), '#46a064', 2); } },
  [O.CORAL]: (d) => { for (const [x, y, c] of [[9, 9, '#e05a90'], [22, 7, '#f08ab0'], [16, 4, '#ff9ac0'], [26, 15, '#c8487c']]) d.line(16, 28, x, y, c, 4).circ(x, y, 3, c).px(x, y, '#ffe0f0'); },
  [O.OSTRA]: (d) => { d.ell(16, 20, 12, 8, '#8a7a90').ell(16, 17, 11, 6, '#b8a8bc').ell(16, 19, 8, 3, '#3a2c3c').circ(16, 18, 3, '#fff4f8'); },
  [O.BOLHAS]: (d) => { d.ell(16, 25, 9, 4, '#3a4440').ell(16, 25, 6, 2, '#101816'); for (const [x, y, r] of [[13, 18, 3], [19, 13, 4], [14, 7, 3], [21, 4, 2]]) d.circ(x, y, r, '#bfeaff').circ(x - 1, y - 1, 1, '#ffffff'); },
  [O.CASCO]: (d) => { planks(d, '#5c4636'); d.rect(0, 0, 32, 3, '#3c2c22').rect(0, 29, 32, 3, '#3c2c22').rect(6, 10, 7, 4, '#3f6a4a').rect(20, 20, 6, 3, '#3f6a4a'); },
  [O.CAIXOTE_NAUFRAGIO]: (d) => { d.rect(4, 7, 24, 20, '#6a5a44').rect(4, 7, 24, 3, '#8a7a5c').line(5, 10, 27, 26, '#4a3c2c', 2).line(27, 10, 5, 26, '#4a3c2c', 2).rect(18, 20, 8, 5, '#3f7a54').rect(6, 8, 6, 3, '#3f7a54'); },
  [O.PAREDE_RUINA]: (d) => { d.rect(0, 0, 32, 32, '#7c9490'); for (let y = 0; y < 32; y += 11) { d.rect(0, y, 32, 1, '#4a5e5c'); for (let x = (y / 11) % 2 ? 4 : 12; x < 32; x += 16) d.rect(x, y, 1, 11, '#4a5e5c'); } d.rect(0, 0, 32, 2, '#a4bcb6').rect(4, 20, 6, 4, '#4c7a58').rect(21, 8, 5, 3, '#4c7a58'); },
  [O.SELO]: (d) => { d.rect(0, 0, 32, 32, '#5a6a68').rect(2, 2, 28, 28, '#8a7440').circ(16, 16, 9, '#3c3420').circ(16, 16, 7, '#f0cc60').circ(16, 16, 3, '#3c3420').rect(15, 2, 2, 28, '#5c4c28'); },
  [O.COFRE_ANTIGO]: (d) => { d.rect(3, 9, 26, 18, '#4a6a68').rect(3, 7, 26, 7, '#6a8c86').rect(3, 13, 26, 2, '#e0b84a').rect(13, 11, 6, 8, '#ffe07a').rect(15, 14, 2, 3, '#4a3a10').rect(3, 7, 3, 20, '#e0b84a').rect(26, 7, 3, 20, '#e0b84a'); },
  [O.TABULETA]: (d) => { d.rect(7, 4, 18, 25, '#8ea4a0').rect(7, 4, 18, 3, '#b4c8c2'); for (let i = 0; i < 5; i++) d.rect(10, 10 + i * 3, 12 - (i % 3) * 3, 1, '#2c3c3a'); },
  [O.LUZ_APAGADA]: (d) => { d.rect(11, 18, 10, 12, '#6c8480').rect(8, 27, 16, 3, '#566c68').circ(16, 12, 8, '#34484c').circ(16, 12, 5, '#1c2a2e'); },
  [O.LUZ_ACESA]: (d) => { d.rect(11, 18, 10, 12, '#6c8480').rect(8, 27, 16, 3, '#566c68').circ(16, 12, 8, '#48c8dc').circ(16, 12, 5, '#d0ffff'); },
  [O.ESTATUA]: (d) => { d.rect(7, 24, 18, 6, '#5c706c').rect(10, 12, 12, 13, '#8ca4a0').circ(16, 8, 6, '#a4bcb6').rect(12, 7, 3, 2, '#2c3c3a').rect(17, 7, 3, 2, '#2c3c3a').rect(8, 14, 3, 9, '#7a908c').rect(21, 14, 3, 9, '#7a908c'); },
  [O.ALAVANCA]: (d) => { d.rect(8, 22, 16, 7, '#6c8480').line(16, 23, 23, 6, '#b08040', 3).circ(23, 6, 3, '#e05a40'); },
  ...Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7].map(i => [O.PILAR_PEIXE + i, (d) => { const on = i > 3, c = on ? '#ffe28a' : '#24322f'; d.rect(6, 2, 20, 28, on ? '#a08c54' : '#7c9490').rect(4, 26, 24, 4, '#566c68').rect(4, 2, 24, 3, '#a4bcb6'); glyph(d, i % 4, c); }])),
  [O.COGUMELO]: (d) => { for (const [x, y, r] of [[11, 18, 6], [21, 14, 5], [20, 25, 4]]) { d.rect(x - 1, y, 3, r + 4, '#d8e8e0').ell(x, y, r, r * 0.65, '#2a9ac0').ell(x - 1, y - 1, r * 0.6, r * 0.35, '#70e0ff').px(x + 2, y, '#e0ffff'); } },
  [O.CAIXOTE_MINA]: (d) => { d.rect(4, 8, 24, 19, '#7a5632').rect(4, 8, 24, 3, '#a07a4a').rect(4, 15, 24, 2, '#5a3d20').rect(6, 8, 3, 19, '#6a747c').rect(23, 8, 3, 19, '#6a747c').rect(13, 13, 6, 6, '#c0a040').rect(15, 15, 2, 3, '#3a2a10'); },
  [O.PAREDE_MADEIRA]: (d) => { planks(d, '#9a6a3a', true); d.rect(1, 8, 30, 2, '#6a4422').rect(1, 22, 30, 2, '#6a4422'); for (const x of [4, 12, 20, 28]) { d.px(x, 8, '#d0d0d0').px(x, 22, '#d0d0d0'); } },
  [O.PORTA_MADEIRA]: (d) => { planks(d, '#8a5a30', true); d.rect(4, 4, 24, 24, '#7a4c26').rect(6, 6, 20, 20, '#8a5a30').rect(22, 15, 3, 3, '#e0c040'); },
  [O.PORTA_MADEIRA_ABERTA]: (d) => { d.rect(1, 1, 5, 30, '#8a5a30').rect(1, 1, 5, 2, '#a07040').rect(26, 1, 5, 30, '#6a4422'); },
  [O.ESPIGOES]: (d) => { d.rect(4, 22, 24, 4, '#6a4422'); for (let i = 0; i < 4; i++) { d.poly([5 + i * 6, 24, 8 + i * 6, 4 + (i % 2) * 4, 11 + i * 6, 24], '#a07a4a'); d.px(8 + i * 6, 5 + (i % 2) * 4, '#e0d0b0'); } },
  [O.PAREDE_PEDRA]: (d) => { d.rect(0, 0, 32, 32, '#8a8a90'); for (let y = 0; y < 32; y += 8) { d.rect(0, y, 32, 1, '#5a5a60'); for (let x = (y / 8) % 2 ? 4 : 12; x < 32; x += 16) d.rect(x, y, 1, 8, '#5a5a60'); } d.rect(0, 0, 32, 2, '#aaaab0'); d.rect(3, 3, 4, 2, '#a0a0a8').rect(20, 19, 4, 2, '#a0a0a8'); },
  [O.PAREDE_METAL]: (d) => { d.rect(0, 0, 32, 32, '#6a747c').rect(0, 15, 32, 2, '#4a525a').rect(15, 0, 2, 32, '#4a525a').rect(0, 0, 32, 2, '#9aa4ac'); for (const [x, y] of [[3, 3], [28, 3], [3, 12], [28, 12], [3, 20], [28, 20], [3, 28], [28, 28]]) d.rect(x, y, 2, 2, '#b0bac0'); },
  [O.PORTA_METAL]: (d) => { d.rect(0, 0, 32, 32, '#5a646c').rect(3, 3, 26, 26, '#6a747c').rect(3, 3, 26, 2, '#9aa4ac').rect(22, 14, 4, 4, '#d0b030').rect(6, 8, 12, 2, '#4a525a').rect(6, 22, 12, 2, '#4a525a'); },
  [O.PORTA_METAL_ABERTA]: (d) => { d.rect(1, 1, 5, 30, '#6a747c').rect(1, 1, 5, 2, '#9aa4ac').rect(26, 1, 5, 30, '#4a525a'); },
  [O.ARAME]: (d) => { d.rect(3, 6, 2, 22, '#5a4a3a').rect(27, 6, 2, 22, '#5a4a3a'); for (let k = 0; k < 3; k++) { const y = 10 + k * 6; d.line(3, y, 29, y + 2, '#b0b0b8', 1); for (let x = 6; x < 28; x += 5) d.line(x - 1, y - 2, x + 1, y + 2, '#c8c8d0', 1).line(x + 1, y - 2, x - 1, y + 2, '#c8c8d0', 1); } },
  [O.MINA]: (d) => d.circ(16, 17, 8, '#4a5030').circ(16, 17, 6, '#5a6038').circ(16, 16, 2, '#e03030'),
  [O.TORRE]: (d) => { d.rect(6, 6, 20, 20, '#4a5258').rect(6, 6, 20, 3, '#6a747a').circ(16, 16, 7, '#3a4046').rect(16, 14, 14, 4, '#2a2e32').rect(28, 13, 3, 6, '#1a1c1e'); },
  [O.HOLOFOTE]: (d) => { d.rect(10, 18, 12, 10, '#3a3a40').circ(16, 13, 9, '#5a5a62').circ(16, 13, 7, '#f8f0c0').circ(14, 11, 3, '#ffffff'); },
  [O.GERADOR]: (d) => { d.rect(3, 7, 26, 18, '#c0a020').rect(3, 7, 26, 3, '#e0c040').rect(7, 12, 10, 9, '#3a3a3a').rect(20, 12, 6, 3, '#5a5a5a').rect(20, 17, 6, 3, '#5a5a5a'); for (let i = 0; i < 4; i++) d.rect(8, 13 + i * 2, 8, 1, '#5a5a5a'); },
  [O.TOCHA]: (d) => { d.rect(15, 14, 3, 16, '#6a4422').circ(16, 11, 5, '#ff8a20').circ(16, 10, 3, '#ffd060').px(16, 8, '#ffffff'); },
  [O.FOGUEIRA]: (d) => { for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; d.circ(16 + Math.cos(a) * 10, 17 + Math.sin(a) * 10, 3, '#7a7a80'); } d.line(9, 22, 23, 12, '#5a3a20', 3).line(9, 12, 23, 22, '#5a3a20', 3); d.circ(16, 16, 6, '#ff6a10').circ(16, 15, 4, '#ffb030').circ(16, 14, 2, '#fff0a0'); },
  [O.BANCADA]: (d) => { d.rect(2, 6, 28, 20, '#8a5a30').rect(2, 6, 28, 3, '#aa7a4a').rect(5, 11, 8, 3, '#9a9aa0').line(18, 12, 26, 20, '#6a6a70', 2).rect(20, 10, 4, 4, '#6a4422'); },
  [O.FORJA]: (d) => { d.rect(3, 4, 26, 24, '#5a5a60').rect(3, 4, 26, 3, '#7a7a80').rect(8, 12, 16, 12, '#2a1a14').rect(10, 16, 12, 7, '#ff5a10').rect(12, 18, 8, 4, '#ffb030'); },
  [O.BANCADA_ARMAS]: (d) => { d.rect(2, 6, 28, 20, '#4a5240').rect(2, 6, 28, 3, '#6a7460').rect(5, 12, 14, 3, '#202020').rect(8, 15, 3, 5, '#202020').rect(22, 10, 5, 12, '#c0a040'); },
  [O.LABORATORIO]: (d) => { d.rect(2, 6, 28, 20, '#d8e0e4').rect(2, 6, 28, 3, '#ffffff').rect(6, 10, 4, 10, '#60e0b0').rect(13, 13, 4, 7, '#80c840').rect(20, 11, 6, 9, '#4a5a64').rect(21, 12, 4, 3, '#80ffd0'); },
  [O.BAU]: (d) => { d.rect(4, 7, 24, 19, '#8a5a2a').rect(4, 7, 24, 7, '#a06a34').rect(4, 13, 24, 2, '#5a3a1a').rect(14, 12, 4, 5, '#e0c040').rect(4, 7, 2, 19, '#5a3a1a').rect(26, 7, 2, 19, '#5a3a1a'); },
  [O.CAMA]: (d) => { d.rect(6, 2, 20, 28, '#7a4a28').rect(8, 4, 16, 24, '#c03a3a').rect(9, 5, 14, 6, '#f0f0f0').rect(8, 14, 16, 2, '#a02a2a'); },
  [O.PURIFICADOR]: (d) => { d.rect(4, 4, 24, 24, '#5a6a70').circ(16, 16, 9, '#2a3a40').circ(16, 16, 6, '#60ffb0').circ(16, 16, 3, '#e0fff0'); for (const [x, y] of [[6, 6], [24, 6], [6, 24], [24, 24]]) d.rect(x, y, 3, 3, '#90a0a8'); },
};

// --- personagens (viradas para a direita) ---
// k = passo da animação (0 parado, 1–4 a andar): pernas e braços alternam
const SWING = [0, 5, 0, -5, 0];
function legs(d, s, c, w = 5) { if (!s) return; d.ell(15 + s, 16 - w, 5, 3, c).ell(15 - s, 16 + w, 5, 3, c).rect(18 + s, 14 - w, 3, 4, '#2a2018').rect(18 - s, 14 + w, 3, 4, '#2a2018'); }
function human(d, shirt, skin = '#e0b090', hair = '#3a2a1a', k = 0) {
  const s = SWING[k]; legs(d, s, '#3a4258');
  d.ell(15, 16, 8, 11, shade(shirt, -0.15)).ell(15, 16, 7, 10, shirt);
  d.ell(18 - s * 0.5, 7, 5, 3, shade(shirt, -0.1)).ell(18 + s * 0.5, 25, 5, 3, shade(shirt, -0.1)).circ(22 - s * 0.6, 7, 3, skin).circ(22 + s * 0.6, 25, 3, skin); // braços e mãos
  d.rect(7, 11, 4, 10, '#5a4a2a').rect(7, 11, 4, 2, '#7a6a42'); // mochila
  d.circ(15, 16, 6, skin).ell(13, 16, 5, 6, hair).px(19, 14, '#1a1010').px(19, 18, '#1a1010');
}
function zombie(d, t, k = 0) {
  const s = SWING[k];
  const skin = { errante: '#7a9a6a', corredor: '#8aa07a', brutamontes: '#6a8a5a', cuspidor: '#a0a05a', explosivo: '#9a8a5a', escavador: '#7a6a4a', rastejante: '#a8a4b0', rei: '#4a5a3a', afogado: '#7aa09c' }[t];
  const cloth = { errante: '#5a5a7a', corredor: '#7a4a4a', brutamontes: '#4a4a4a', cuspidor: '#6a7040', explosivo: '#7a5a3a', escavador: '#5a4a30', rastejante: '#3c3a44', rei: '#1c2412', afogado: '#2c4a52' }[t];
  if (t === 'brutamontes') {
    legs(d, s, '#2e2e30', 7);
    d.ell(15, 16, 11, 14, shade(cloth, -0.2)).ell(15, 16, 10, 13, cloth).circ(24 - s * 0.5, 4, 5, skin).circ(24 + s * 0.5, 28, 5, skin).ell(8, 16, 3, 8, shade(cloth, -0.35)).circ(15, 16, 7, skin).rect(18, 13, 2, 2, '#ff2020').rect(18, 18, 2, 2, '#ff2020').rect(8, 10, 4, 3, '#4a6a3a');
    return;
  }
  if (t === 'rei') {
    d.ell(30, 32, 22, 27, shade(cloth, -0.2)).ell(30, 32, 20, 25, cloth).circ(52, 10, 8, skin).circ(52, 54, 8, skin).circ(30, 32, 14, skin)
      .rect(37, 26, 4, 3, '#e8d040').rect(37, 35, 4, 3, '#e8d040');
    for (const [x, y] of [[18, 22], [16, 32], [18, 42], [24, 18], [24, 46]]) d.poly([x, y - 4, x - 7, y, x, y + 4], '#9ad848');
    for (const [x, y] of [[10, 14], [8, 48], [40, 8], [42, 56], [22, 6]]) d.circ(x, y, 3, '#4a6a20');
    return;
  }
  if (t === 'rastejante') { // corpo comprido, braços a puxar pelo chão
    d.ell(10, 16, 9, 6, '#3c3a44').ell(9, 16, 7, 4, '#57525f').rect(3, 12, 2, 8, '#8a2020');
    d.line(14, 11, 24 + s, 4, skin, 3).line(14, 21, 24 - s, 28, skin, 3).circ(25 + s, 4, 2.5, skin).circ(25 - s, 28, 2.5, skin);
    d.circ(20, 16, 6, skin).rect(23, 12, 2, 2, '#70e0ff').rect(23, 18, 2, 2, '#70e0ff').rect(25, 15, 2, 3, '#3a1010').rect(14, 14, 3, 2, shade(skin, -0.3)); return;
  }
  const thin = t === 'corredor'; legs(d, s, shade(cloth, -0.35), thin ? 4 : 5);
  const bodyR = thin ? 6 : t === 'cuspidor' ? 9 : 8;
  d.ell(14, 16, bodyR, thin ? 9 : 11, shade(cloth, -0.2)).ell(14, 16, bodyR - 1, thin ? 8 : 10, cloth);
  const q = s * 0.4;
  d.line(16, 9, 27 + q, 6, skin, 3).line(16, 23, 27 - q, 25, skin, 3).circ(27 + q, 6, 2, skin).circ(27 - q, 25, 2, skin);
  d.rect(6, 13, 3, 5, shade(cloth, -0.4)).rect(8, 20, 3, 2, shade(cloth, 0.2)); // roupa rasgada
  d.circ(15, 16, 6, skin).rect(18, 13, 2, 2, '#ffe040').rect(18, 18, 2, 2, '#ffe040');
  d.rect(9, 12, 3, 2, shade(skin, -0.3)).rect(11, 20, 2, 3, '#8a2020');
  if (t === 'cuspidor') d.circ(19, 16, 3, '#c0e040').circ(10, 10, 3, '#b0c040');
  if (t === 'explosivo') for (const [x, y] of [[9, 9], [10, 22], [6, 16], [14, 25]]) d.circ(x, y, 3, '#ff9020').px(x, y, '#ffe080');
  if (t === 'escavador') d.line(26, 4, 31, 2, '#e0e0d0', 1).line(26, 27, 31, 29, '#e0e0d0', 1).rect(6, 10, 6, 12, '#5a4a2a');
}
function fish(d, c, c2, L, W, s) { d.poly([16 - L, 16, 5 - s * 0.3, 16 - W - 2 + s, 5 - s * 0.3, 16 + W + 2 + s], c2).ell(17, 16, L, W, c2).ell(17, 15.5, L - 1, W - 1.5, c).px(17 + L - 4, 14, '#101010').px(17 + L - 4, 18, '#101010'); }
function animal(d, t, k = 0) {
  if (t === 'cao') { const s = SWING[k] * 0.6; d.rect(19 + s, 10, 4, 3, '#f0e2c8').rect(19 - s, 19, 4, 3, '#f0e2c8').rect(6 - s, 10, 4, 3, '#a8743c').rect(6 + s, 19, 4, 3, '#a8743c').ell(13, 16, 10, 5, '#a8743c').rect(6, 15, 13, 2, '#4a3020').line(4, 16, 0, 13 + s, '#a8743c', 2).circ(23, 16, 4.5, '#a8743c').rect(26, 14, 5, 4, '#f0e2c8').rect(20, 10, 4, 3, '#4a3020').rect(20, 19, 4, 3, '#4a3020').px(30, 15, '#181010').px(30, 16, '#181010'); return; }
  if (t === 'sobrevivente') { const s = SWING[k]; d.rect(16 + s, 9, 6, 4, '#3a3a30').rect(16 - s, 19, 6, 4, '#3a3a30').ell(15, 16, 6, 10, '#7a5a3c').ell(14, 16, 4, 6, '#5a4a30').circ(21 + s * 0.4, 7, 2.5, '#e0b090').circ(21 - s * 0.4, 25, 2.5, '#e0b090').circ(16, 16, 5.5, '#e0b090').ell(14.5, 16, 5, 5.5, '#4a3020'); return; }
  if (t === 'perca') return fish(d, '#8aa85a', '#c0703a', 8, 4, SWING[k] * 0.6); if (t === 'carpa') return fish(d, '#b08a4a', '#7a5a30', 10, 6, SWING[k] * 0.6);
  if (t === 'lucio') { fish(d, '#5c7a44', '#3a5230', 14, 5, SWING[k] * 0.6); d.rect(27, 13, 4, 7, '#3a5230').px(30, 14, '#ffffff').px(30, 18, '#ffffff'); return; }
  if (t === 'medusa') { d.circ(16, 16, 10, '#b070d0').circ(16, 16, 7, '#d8a0f0').circ(16, 16, 3, '#ffe0ff'); for (let i = 0; i < 8; i++) d.circ(16 + Math.cos(i * 0.785) * (11 + k % 2), 16 + Math.sin(i * 0.785) * (11 + k % 2), 2, '#a060c0'); return; }
  const s = SWING[k] * 0.6, lc = t === 'javali' ? '#2a2018' : t === 'veado' ? '#7a5230' : '#806448', w = t === 'coelho' ? 4 : 6;
  if (s) d.rect(20 + s, 14 - w, 4, 3, lc).rect(20 - s, 15 + w, 4, 3, lc).rect(7 - s, 14 - w, 4, 3, lc).rect(7 + s, 15 + w, 4, 3, lc);
  if (t === 'coelho') { d.ell(15, 16, 7, 5, '#a08060').circ(22, 16, 4, '#a08060').ell(22, 11, 1.5, 4, '#b09070').ell(22, 21, 1.5, 4, '#b09070').circ(9, 16, 2, '#f0f0f0').px(24, 15, '#101010'); }
  if (t === 'galinha') { d.ell(15, 16, 7, 6, '#f2ece0').poly([9, 16, 4, 11, 4, 21], '#dcd2be').circ(22, 16, 3.5, '#f8f4ea').rect(25, 15, 3, 2, '#e89a28').rect(20, 15, 4, 2, '#d03028'); }
  if (t === 'ovelha') { d.ell(14, 16, 11, 9, '#e8e2d4').ell(13, 14, 8, 6, '#f6f2e8').ell(25, 16, 4.5, 3.5, '#40362e').px(27, 14, '#f0e8d0').px(27, 18, '#f0e8d0'); }
  if (t === 'vaca') { d.ell(13, 16, 13, 10, '#eee8dc').ell(9, 12, 5, 4, '#3a2c24').ell(17, 20, 5, 4, '#3a2c24').ell(26, 16, 5, 5, '#3a2c24').rect(28, 13, 3, 6, '#e0a8a0').line(24, 11, 26, 8, '#e8dcb8', 2).line(24, 21, 26, 24, '#e8dcb8', 2); }
  if (t === 'veado') { d.ell(14, 16, 11, 6, '#9a6a3a').circ(26, 16, 4, '#9a6a3a').line(27, 13, 30, 6, '#d8c8a0', 1).line(27, 19, 30, 26, '#d8c8a0', 1).line(29, 8, 26, 6, '#d8c8a0', 1).line(29, 24, 26, 26, '#d8c8a0', 1).px(28, 15, '#101010'); }
  if (t === 'javali') { d.ell(14, 16, 11, 8, '#4a3a2a').circ(25, 16, 5, '#5a4632').rect(29, 13, 2, 2, '#e8e0c0').rect(29, 18, 2, 2, '#e8e0c0').rect(6, 10, 10, 2, '#2a2018').px(26, 14, '#101010'); }
}

// --- ícones de itens ---
const ICON = {
  soalho: (d) => { d.rect(3, 6, 26, 20, '#5a3c22'); for (let i = 0; i < 4; i++) d.rect(4, 7 + i * 5, 24, 4, i % 2 ? '#8a6238' : '#9a7044'); },
  madeira: (d) => { d.rect(4, 8, 24, 7, '#8a5a30').rect(6, 17, 22, 7, '#9a6a3a').circ(5, 11, 3.5, '#c09060').circ(7, 20, 3.5, '#d0a070'); },
  fibra: (d) => { for (let i = 0; i < 6; i++) d.line(8 + i * 3, 28, 12 + i * 2, 4, i % 2 ? '#a0b050' : '#b8c060', 2); d.rect(9, 16, 16, 3, '#8a6a30'); },
  pedra: (d) => { d.circ(14, 18, 9, '#8a8a8e').circ(18, 14, 7, '#9a9aa0').circ(15, 12, 3, '#c0c0c4'); },
  carvao: (d) => { d.circ(13, 18, 8, '#2a2a2e').circ(20, 14, 7, '#1c1c20').px(17, 11, '#6a6a7a').px(10, 16, '#5a5a6a'); },
  minerio_ferro: (d) => { rock(d, '#c0703a'); },
  enxofre: (d) => { d.circ(14, 18, 8, '#d8c030').circ(19, 13, 6, '#e8d850').px(17, 11, '#fff8a0'); },
  sucata: (d) => { d.rect(5, 14, 14, 10, '#7a7a80').rect(14, 8, 12, 9, '#9a6a4a').line(6, 26, 26, 22, '#5a5a60', 3).px(16, 10, '#c0c0c0'); },
  tecido: (d) => { d.poly([5, 10, 26, 6, 28, 22, 7, 26], '#c0b0a0').line(8, 14, 24, 11, '#a09080', 1).line(9, 19, 25, 16, '#a09080', 1); },
  componente: (d) => { d.rect(6, 8, 20, 16, '#2a6a3a').rect(10, 12, 12, 8, '#1a1a1a'); for (let i = 0; i < 4; i++) { d.rect(11 + i * 3, 5, 1, 3, '#d0c060').rect(11 + i * 3, 24, 1, 3, '#d0c060'); } },
  combustivel: (d) => { d.rect(8, 6, 16, 22, '#c02a2a').rect(8, 6, 16, 3, '#e04a4a').rect(17, 2, 5, 5, '#303030').line(11, 12, 21, 24, '#902020', 2); },
  erva: (d) => { for (let i = 0; i < 4; i++) d.line(16, 28, 7 + i * 6, 10, '#4f9a50', 2); for (const [x, y] of [[7, 9], [13, 7], [19, 7], [25, 9]]) d.circ(x, y, 2.5, '#f0f0f0'); },
  cogumelo: (d) => OBJ_DRAW[O.COGUMELO](d),
  sopa_cogumelos: (d) => { d.ell(16, 18, 12, 9, '#4a5a6a').ell(16, 15, 10, 5, '#b8a078').circ(12, 15, 2.5, '#2a9ac0').circ(19, 14, 2.5, '#2a9ac0').px(12, 14, '#a0f0ff'); },
  corda: (d) => { d.circ(16, 16, 10, '#b08a50').circ(16, 16, 6, 'rgba(0,0,0,0)'); d.ctx.globalCompositeOperation = 'destination-out'; d.circ(16, 16, 5, '#000'); d.ctx.globalCompositeOperation = 'source-over'; d.line(10, 10, 22, 22, '#8a6a30', 1); },
  lingote: (d) => { d.poly([4, 22, 9, 12, 27, 12, 28, 22], '#9aa4ac').poly([9, 12, 12, 8, 25, 8, 27, 12], '#c0cad0'); },
  polvora: (d) => { d.ell(16, 22, 12, 6, '#2a2a2a').ell(16, 18, 8, 5, '#3a3a3a').px(14, 16, '#6a6a6a'); },
  cristal: (d) => { d.poly([9, 26, 13, 6, 18, 26], '#8ad040').poly([14, 26, 20, 3, 25, 26], '#b0e860').line(19, 7, 20, 20, '#ecffc8', 1); },
  coracao_negro: (d) => { d.circ(11, 13, 7, '#1a2410').circ(21, 13, 7, '#1a2410').poly([4, 15, 16, 29, 28, 15], '#1a2410').circ(10, 11, 2, '#6a8a2a'); },
  carne_podre: (d) => { d.ell(16, 17, 11, 8, '#6a7a40').circ(12, 15, 3, '#8a9a50').px(20, 19, '#3a4a20').px(14, 21, '#3a4a20'); },
  bagas: (d) => { for (const [x, y] of [[10, 14], [17, 11], [22, 17], [14, 21], [20, 23]]) d.circ(x, y, 4, '#d0304a').px(x - 1, y - 2, '#ff90a0'); d.line(16, 4, 17, 10, '#3a6a2a', 2); },
  carne_crua: (d) => { d.ell(16, 16, 11, 8, '#d05060').ell(14, 15, 6, 4, '#e88090').circ(25, 20, 3, '#f0f0e0'); },
  enxada: (d) => { d.line(7, 28, 22, 7, '#8a5a30', 3).poly([17, 3, 29, 9, 26, 15, 20, 10], '#9a9aa2').line(18, 4, 28, 9, '#d0d0d8', 1); },
  regador: (d) => { d.rect(9, 12, 13, 15, '#5a8a9a').rect(9, 12, 13, 3, '#7ab0c0').line(22, 22, 29, 12, '#5a8a9a', 3).rect(26, 9, 5, 4, '#8ac0d0').line(10, 11, 14, 5, '#3a6a7a', 2).line(14, 5, 20, 11, '#3a6a7a', 2); },
  trigo: (d) => { for (let i = -2; i <= 2; i++) { d.line(16, 29, 16 + i * 5, 11, '#b08c34', 1.5); for (let k = 0; k < 3; k++) d.ell(16 + i * (5 - k * 0.5), 6 + k * 4 + Math.abs(i), 2.2, 2.6, k % 2 ? '#d8b048' : '#ecc860'); } d.rect(12, 21, 8, 3, '#8a5a30'); },
  cenoura: (d) => { d.poly([10, 10, 20, 12, 25, 28, 21, 29], '#e87828').poly([10, 10, 14, 10, 22, 28, 21, 29], '#f49848').line(12, 10, 7, 3, '#4f9a3c', 2).line(14, 10, 14, 2, '#5cac44', 2).line(15, 11, 21, 4, '#4f9a3c', 2); },
  tomate: (d) => { d.circ(16, 18, 10, '#d8362a').circ(13, 15, 3, '#f07060').line(16, 9, 10, 7, '#3f7c30', 2).line(16, 9, 22, 7, '#3f7c30', 2).line(16, 10, 16, 4, '#3f7c30', 2); },
  batata: (d) => { d.ell(16, 17, 11, 8, '#b89058').ell(14, 14, 6, 3, '#cca870').px(20, 18, '#7a5c34').px(11, 20, '#7a5c34').px(16, 22, '#7a5c34'); },
  ...Object.fromEntries([['trigo', '#e0bc50'], ['cenoura', '#e87828'], ['tomate', '#d8362a'], ['batata', '#b89058']].map(([k, c]) => ['sementes_' + k, (d) => { d.poly([7, 9, 25, 9, 27, 28, 5, 28], '#c8ac78').rect(8, 6, 16, 4, '#a88c58').circ(16, 19, 6, '#f0e4c4').circ(16, 19, 4, c); }])),
  racao: (d) => { d.poly([6, 10, 26, 10, 28, 28, 4, 28], '#9a7a4a').rect(9, 6, 14, 5, '#7a5c34').circ(12, 20, 2, '#e0bc50').circ(18, 18, 2, '#e0bc50').circ(16, 24, 2, '#c84040').circ(22, 23, 2, '#e0bc50'); },
  ovo: (d) => { d.ell(16, 18, 8, 10, '#f0dcc0').ell(13, 14, 3, 4, '#fff4e4'); },
  leite: (d) => { d.rect(10, 10, 12, 18, '#f4f4f0').rect(12, 4, 8, 6, '#d8d8d4').rect(11, 3, 10, 3, '#4a8ac0').rect(10, 16, 12, 6, '#8ac0e8'); },
  la: (d) => { d.circ(11, 18, 7, '#e8e2d4').circ(20, 19, 7, '#dcd6c6').circ(15, 12, 7, '#f6f2e8').circ(22, 13, 5, '#ece6d8'); },
  pao: (d) => { d.ell(16, 18, 12, 8, '#b06c30').ell(16, 16, 11, 6, '#d09048').line(10, 13, 13, 19, '#f0c888', 2).line(16, 12, 18, 19, '#f0c888', 2).line(21, 13, 23, 18, '#f0c888', 2); },
  batata_assada: (d) => { d.ell(16, 19, 12, 8, '#8a5a30').ell(16, 16, 8, 4, '#f0d890').rect(14, 13, 4, 3, '#fff4b0'); },
  sopa_legumes: (d) => { d.ell(16, 19, 13, 9, '#4a5a6a').ell(16, 15, 11, 5, '#d87838').circ(12, 15, 2, '#f0a040').circ(18, 14, 2, '#5cac44').circ(21, 16, 2, '#e8d0a0'); },
  omelete: (d) => { d.ell(16, 18, 13, 8, '#e8e8e8').ell(16, 17, 10, 6, '#f4c840').circ(12, 16, 2, '#d8362a').circ(19, 18, 2, '#d8362a').circ(17, 14, 1.5, '#4f9a3c'); },
  bolo: (d) => { d.rect(5, 15, 22, 12, '#c88848').rect(5, 12, 22, 5, '#f8ece0').rect(5, 20, 22, 2, '#a83050'); for (const x of [9, 16, 23]) d.circ(x, 11, 2.5, '#c02848'); },
  carne_cozinhada: (d) => { d.ell(16, 16, 11, 8, '#8a4a2a').ell(14, 15, 6, 4, '#a86a3a').circ(25, 20, 3, '#f0f0e0'); },
  bagas_assadas: (d) => { for (const [x, y] of [[10, 14], [17, 11], [22, 17], [14, 21], [20, 23]]) d.circ(x, y, 4, '#7a2030').px(x - 1, y - 2, '#c05060'); },
  estufado: (d) => { d.ell(16, 18, 12, 9, '#6a4a3a').ell(16, 15, 10, 5, '#a06030').circ(12, 15, 2, '#d05050').circ(19, 14, 2, '#50a050'); },
  cha_ervas: (d) => { d.rect(8, 10, 14, 16, '#e0e0e0').rect(9, 11, 12, 4, '#7aa050').rect(22, 14, 4, 7, '#e0e0e0'); },
  ligadura: (d) => { d.rect(6, 11, 20, 10, '#f0f0f0').rect(6, 11, 20, 2, '#ffffff').rect(14, 11, 4, 10, '#e0d0d0'); },
  antibioticos: (d) => { d.rect(10, 9, 12, 18, '#f0a020').rect(9, 5, 14, 5, '#ffffff').rect(12, 15, 8, 6, '#ffffff'); },
  kit_medico: (d) => { d.rect(4, 8, 24, 18, '#e8e8e8').rect(13, 4, 6, 5, '#909090').rect(14, 11, 4, 12, '#d02020').rect(10, 15, 12, 4, '#d02020'); },
  vacina: (d) => { d.line(5, 27, 22, 10, '#e0f0ff', 5).line(22, 10, 28, 4, '#c0c0c0', 1).line(8, 24, 18, 14, '#60e0b0', 3); },
  lanca: (d) => { d.line(4, 28, 24, 8, '#9a6a3a', 3).poly([22, 6, 29, 3, 26, 10], '#c0c0c0'); },
  machado_pedra: (d) => { d.line(8, 28, 20, 6, '#8a5a30', 3).poly([17, 5, 27, 8, 25, 16, 18, 12], '#8a8a8e'); },
  picareta_pedra: (d) => { d.line(10, 28, 18, 8, '#8a5a30', 3).poly([6, 10, 16, 4, 28, 9, 17, 9], '#8a8a8e'); },
  taco: (d) => { d.line(6, 28, 24, 6, '#9a6a3a', 5); for (const [x, y] of [[20, 8], [24, 12], [17, 11], [22, 5]]) d.px(x, y, '#e0e0e0').px(x + 1, y - 1, '#e0e0e0'); },
  catana: (d) => { d.line(6, 28, 10, 24, '#3a2a1a', 4).poly([9, 22, 26, 4, 29, 6, 12, 25], '#d0d8e0').line(12, 22, 27, 6, '#ffffff', 1); },
  machado_ferro: (d) => { d.line(8, 28, 20, 6, '#6a4422', 3).poly([16, 4, 28, 7, 27, 18, 18, 12], '#b0bac0'); },
  picareta_ferro: (d) => { d.line(10, 28, 18, 8, '#6a4422', 3).poly([5, 11, 16, 3, 29, 9, 17, 8], '#b0bac0'); },
  lamina_podridao: (d) => { d.line(6, 28, 10, 24, '#1c2412', 4).poly([9, 22, 26, 3, 30, 5, 12, 25], '#7ab830').line(12, 22, 27, 5, '#e8ffc0', 1); },
  martelo: (d) => { d.line(8, 28, 18, 10, '#8a5a30', 3).rect(12, 4, 14, 7, '#7a7a80'); },
  arco: (d) => { d.ctx.strokeStyle = '#8a5a30'; d.ctx.lineWidth = 3; d.ctx.beginPath(); d.ctx.arc(8, 16, 13, -1.2, 1.2); d.ctx.stroke(); d.line(12, 4, 12, 28, '#e0e0e0', 1); },
  pistola: (d) => { d.rect(6, 10, 20, 6, '#3a3a40').rect(8, 15, 6, 11, '#2a2a2e').rect(24, 10, 3, 3, '#5a5a60'); },
  cacadeira: (d) => { d.rect(2, 13, 28, 4, '#3a3a40').rect(2, 15, 10, 7, '#6a4422').rect(16, 17, 6, 3, '#5a3a1a'); },
  espingarda: (d) => { d.rect(2, 12, 28, 4, '#2a2a2e').rect(2, 14, 8, 7, '#3a3a40').rect(14, 16, 5, 9, '#2a2a2e').rect(20, 16, 3, 5, '#3a3a40'); },
  molotov: (d) => { d.rect(11, 12, 10, 16, '#4a8a4a').rect(13, 7, 6, 6, '#3a6a3a').rect(13, 3, 6, 5, '#e0d0b0').circ(16, 3, 3, '#ff8020'); },
  flecha: (d) => { d.line(5, 27, 25, 7, '#9a6a3a', 2).poly([23, 5, 29, 3, 27, 9], '#c0c0c0').line(5, 27, 9, 27, '#e0e0e0', 2).line(5, 27, 5, 23, '#e0e0e0', 2); },
  balas: (d) => { for (let i = 0; i < 3; i++) d.rect(8 + i * 6, 10, 4, 14, '#d0a030').rect(8 + i * 6, 7, 4, 4, '#c08040'); },
  cartuchos: (d) => { for (let i = 0; i < 2; i++) d.rect(8 + i * 9, 8, 7, 16, '#c02a2a').rect(8 + i * 9, 20, 7, 5, '#d0a030'); },
  armadura_couro: (d) => { d.poly([6, 6, 12, 4, 20, 4, 26, 6, 26, 26, 6, 26], '#8a5a30').rect(13, 4, 6, 6, '#5a3a1a').rect(6, 16, 20, 2, '#6a4422'); },
  armadura_ferro: (d) => { d.poly([6, 6, 12, 4, 20, 4, 26, 6, 26, 26, 6, 26], '#9aa4ac').rect(13, 4, 6, 6, '#5a646c').rect(6, 16, 20, 2, '#6a747c').px(10, 10, '#e0e8f0'); },
  armadura_podridao: (d) => { d.poly([6, 6, 12, 4, 20, 4, 26, 6, 26, 26, 6, 26], '#3a4a22').rect(13, 4, 6, 6, '#1c2412').poly([10, 20, 13, 10, 16, 20], '#9ad848').poly([17, 20, 20, 12, 23, 20], '#9ad848'); },
  livro_carpintaria: (d) => book(d, '#8a5a2a', '#d0a060'),
  livro_metalurgia: (d) => book(d, '#4a5a6a', '#c0ccd8'),
  livro_armas: (d) => book(d, '#4a5a30', '#d0b040'),
  livro_quimica: (d) => book(d, '#2a6a5a', '#80ffd0'),
  mochila: (d) => { d.rect(7, 7, 18, 21, '#6a5a3a').rect(9, 4, 14, 5, '#5a4a2a').rect(10, 15, 12, 8, '#7a6a4a').rect(15, 15, 2, 3, '#d0b030'); },
  alga: (d) => OBJ_DRAW[O.ALGAS](d), coral: (d) => OBJ_DRAW[O.CORAL](d), ostra: (d) => OBJ_DRAW[O.OSTRA](d),
  perola: (d) => d.circ(16, 16, 9, '#d8ccd8').circ(15, 15, 7, '#f4ecf6').circ(12, 12, 3, '#ffffff'),
  gelatina: (d) => d.ell(16, 18, 11, 8, '#b070d0').ell(15, 16, 8, 5, '#d8a0f0').ell(12, 14, 3, 2, '#ffe8ff'),
  isco: (d) => { d.line(8, 24, 12, 16, '#d08070', 4).line(12, 16, 18, 20, '#e09a88', 4).line(18, 20, 24, 9, '#d08070', 4); },
  mascara: (d) => { d.rect(4, 10, 24, 12, '#20262a').rect(7, 12, 8, 8, '#70c8e0').rect(17, 12, 8, 8, '#70c8e0').rect(8, 13, 3, 3, '#e0ffff').rect(18, 13, 3, 3, '#e0ffff').line(27, 20, 29, 4, '#e0a030', 3); },
  garrafa_ar: (d) => { d.rect(11, 8, 11, 20, '#d0a030').rect(11, 8, 4, 20, '#f0cc60').rect(14, 4, 5, 4, '#70787c').line(19, 5, 27, 12, '#202428', 2).rect(11, 15, 11, 2, '#3a3a3a'); },
  garrafa_dupla: (d) => { for (const x of [6, 17]) d.rect(x, 8, 9, 20, '#3c8ab0').rect(x, 8, 3, 20, '#78c0e0').rect(x + 2, 4, 4, 4, '#70787c'); d.rect(6, 15, 20, 3, '#2a2a2a').rect(10, 3, 12, 2, '#70787c'); },
  barbatanas: (d) => { for (const x of [3, 17]) d.poly([x + 4, 4, x + 9, 4, x + 13, 28, x, 28], '#2f7a9a').poly([x + 5, 14, x + 7, 14, x + 7, 27, x + 4, 27], '#1c546c').rect(x + 3, 3, 7, 5, '#1c2a30'); },
  tridente: (d) => { d.line(5, 28, 20, 13, '#6a5a3a', 3).line(20, 13, 28, 5, '#60d0c0', 3).line(16, 11, 21, 4, '#60d0c0', 2).line(21, 16, 28, 11, '#60d0c0', 2).line(15, 11, 22, 17, '#a0f0e0', 2); },
  arpoeira: (d) => { d.rect(4, 13, 20, 4, '#3a4a50').rect(4, 15, 6, 9, '#6a4422').line(12, 12, 31, 12, '#c0ccd0', 1).rect(27, 10, 4, 2, '#e0e8ea').rect(20, 17, 3, 4, '#2a3438'); },
  arpao: (d) => { d.line(4, 28, 26, 6, '#a0acb0', 2).poly([22, 5, 29, 3, 27, 10], '#e0e8ea').line(20, 9, 23, 15, '#a0acb0', 2); },
  cana_pesca: (d) => rod(d, '#9a6a3a', '#d04030'), cana_reforcada: (d) => rod(d, '#5a7a8a', '#e0b040'), cana_mestre: (d) => rod(d, '#7a3a8a', '#f4ecf6'),
  peixe_perca: (d) => fishIcon(d, '#8aa85a', '#c0703a', 5), peixe_carpa: (d) => fishIcon(d, '#c09a54', '#8a6430', 7), peixe_truta: (d) => fishIcon(d, '#a8b4b8', '#c0607a', 5), peixe_lucio: (d) => fishIcon(d, '#6c8a4c', '#3a5230', 4),
  peixe_cego: (d) => fishIcon(d, '#e8d8dc', '#c8a8b0', 4, true), peixe_podre: (d) => { fishIcon(d, '#8aa040', '#4a5a20', 6); d.circ(18, 11, 2, '#ffe040').circ(14, 12, 2, '#ffe040'); }, peixe_dourado: (d) => { fishIcon(d, '#ffc830', '#e07a10', 6); d.px(10, 6, '#ffffff').px(24, 7, '#ffffff').px(8, 25, '#ffffff'); },
  peixe_enguia: (d) => { d.line(4, 22, 11, 14, '#4a5a3a', 5).line(11, 14, 19, 20, '#5c6e48', 5).line(19, 20, 27, 10, '#4a5a3a', 5).px(27, 9, '#ffe040'); },
  peixe_grelhado: (d) => { fishIcon(d, '#a8642c', '#6a3a18', 6); for (const x of [13, 17, 21]) d.line(x, 12, x - 2, 20, '#3c2010', 1); },
  enguia_fumada: (d) => { d.line(5, 21, 12, 14, '#7a4420', 5).line(12, 14, 20, 20, '#945a2c', 5).line(20, 20, 27, 11, '#7a4420', 5); },
  caldeirada: (d) => { d.ell(16, 19, 13, 9, '#3a4a5a').ell(16, 15, 11, 5, '#d0703a').ell(12, 14, 4, 2, '#e8d0b0').ell(20, 16, 3, 2, '#e8d0b0').px(16, 13, '#50a050').px(18, 13, '#50a050'); },
  salada_algas: (d) => { d.ell(16, 19, 12, 8, '#d8d0c0'); for (let i = 0; i < 6; i++) d.line(7 + i * 3, 16, 10 + i * 3, 9 + i % 3 * 2, i % 2 ? '#2f7a4c' : '#46a064', 2); },
  cadeado: (d) => { d.ctx.strokeStyle = '#a0a0a8'; d.ctx.lineWidth = 3; d.ctx.beginPath(); d.ctx.arc(16, 13, 6, Math.PI, 0); d.ctx.stroke(); d.rect(8, 13, 16, 13, '#d0b030').rect(15, 17, 2, 5, '#5a4a10'); },
};

function rod(d, c, c2) { d.line(5, 29, 27, 4, c, 2).line(5, 29, 10, 23, '#2a2420', 4).circ(12, 23, 3, '#70787c').line(27, 4, 28, 20, '#e0e0e0', 1).circ(28, 22, 2.5, c2); }
function fishIcon(d, c, c2, h, blind) { d.poly([10, 16, 3, 16 - h - 1, 3, 16 + h + 1], c2).ell(18, 16, 11, h, c2).ell(18, 15, 10, h - 1.5, c).line(15, 16 - h, 20, 16 - h - 2, c2, 2); if (!blind) d.circ(25, 14, 1.6, '#101010'); }
function book(d, c, mark) {
  d.poly([7, 6, 23, 4, 26, 24, 10, 27], shade(c, -0.25)).poly([6, 5, 22, 3, 25, 23, 9, 26], c).rect(8, 24, 15, 2, '#e8e0c8').line(9, 7, 11, 25, shade(c, -0.4), 2);
  d.circ(16, 14, 4, mark);
}
function lightTex(size, inner = 0) {
  const [c, ctx] = canvas(size, size); const g = ctx.createRadialGradient(size / 2, size / 2, size * inner / 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.55, 'rgba(255,255,255,0.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size); return c;
}
function coneTex(size) {
  const [c, ctx] = canvas(size, size);
  const g = ctx.createRadialGradient(0, size / 2, 0, 0, size / 2, size);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.7, 'rgba(255,255,255,0.7)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, size / 2); const a = 0.45;
  ctx.arc(0, size / 2, size, -a, a); ctx.closePath(); ctx.fill(); return c;
}

export function buildArt(items) {
  [atlas, actx] = canvas(ATLAS_W, 2048);
  // terreno: 4 variantes cada, normal e podre
  for (const id of Object.values(T)) for (let v = 0; v < 4; v++) { terrainTile(id, v, false); terrainTile(id, v, true); }
  for (const [id, fn] of Object.entries(OBJ_DRAW)) sprite('o' + id, fn);
  sprite('o' + O.ARVORE + '_1', (d) => tree(d, false, 1)); sprite('o' + O.ARVORE + '_2', (d) => tree(d, false, 2));
  for (let k = 1; k <= 3; k++) sprite('crack' + k, (d) => { const c = 'rgb(20,10,10)'; d.line(8, 6, 14, 14, c, 1).line(14, 14, 11, 22, c, 1); if (k > 1) d.line(22, 8, 18, 16, c, 1).line(18, 16, 24, 25, c, 1); if (k > 2) d.line(4, 20, 12, 26, c, 1).line(26, 4, 28, 12, c, 1); }, { outline: null });
  // animação de andar: frame base + _1 … _4
  for (let k = 0; k <= 4; k++) { const x = k ? '_' + k : '';
    for (const t of Object.keys(ZT)) if (t !== 'rei' || !k) sprite('z_' + t + x, (d) => zombie(d, t, k), t === 'rei' ? { w: 64, h: 64 } : {});
    for (const t of Object.keys(ANIMALS)) sprite('a_' + t + x, (d) => animal(d, t, k)); }
  for (const id of EDGE_ORDER) for (let dir = 0; dir < 4; dir++) for (let v = 0; v < 2; v++) edgeTile(id, dir, v, false);
  for (let dir = 0; dir < 4; dir++) for (let v = 0; v < 2; v++) edgeTile(T.RELVA, dir, v, true);
  for (let v = 0; v < 3; v++) sprite('tree_' + v, (d) => bigTree(d, v), { w: 48, h: 60 });
  sprite('tree_dead', (d) => bigTree(d, 0, true), { w: 48, h: 60 });
  for (const [id, ore] of Object.entries(CAVE_ORE)) { sprite('c' + id, (d) => caveTop(d, ore), { outline: null }); sprite('c' + id + 'f', (d) => caveFront(d, ore), { outline: null }); }
  // sombras: no chão por baixo das coisas e ao pé das paredes (ficam semitransparentes, fora do «crisp»)
  const soft = (name, w, h, fn) => { const [c, x] = canvas(w / PX, h / PX); fn(x, w / PX, h / PX); const [b, bx] = canvas(w, h); bx.drawImage(c, 0, 0, w, h); add(name, b); };
  for (const [n, w, h] of [['sh_s', 28, 16], ['sh_m', 36, 20], ['sh_l', 60, 30]]) soft(n, w, h, (x, a, b) => { for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const q = ((i + 0.5) / a * 2 - 1) ** 2 + ((j + 0.5) / b * 2 - 1) ** 2; if (q < 1) { x.fillStyle = `rgba(0,0,0,${q < 0.6 ? 0.34 : 0.18})`; x.fillRect(i, j, 1, 1); } } });
  soft('sh_wall', 32, 14, (x, a, b) => { for (let j = 0; j < b; j++) { x.fillStyle = `rgba(0,0,0,${j < 3 ? 0.4 : j < 5 ? 0.24 : 0.1})`; x.fillRect(0, j, a, 1); } });
  // pormenores soltos no chão
  const DECO = [['#d8c84a', '#f0e890'], ['#c86a9a', '#f0b0d0'], ['#d8d8e8', '#ffffff']];
  DECO.forEach(([a, b], v) => soft('deco_' + v, 32, 32, (x) => { for (let i = 0; i < 4; i++) { const px = 3 + (hash2(i, v, 91) * 10 | 0), py = 3 + (hash2(i, v, 92) * 10 | 0); x.fillStyle = '#3a6a2a'; x.fillRect(px, py + 1, 1, 2); x.fillStyle = a; x.fillRect(px - 1, py, 3, 1); x.fillRect(px, py - 1, 1, 1); x.fillStyle = b; x.fillRect(px, py, 1, 1); } }));
  soft('deco_3', 32, 32, (x) => { for (let i = 0; i < 6; i++) { x.fillStyle = i % 2 ? '#8a5a2a' : '#6a7a30'; x.fillRect(2 + (hash2(i, 5, 93) * 12 | 0), 2 + (hash2(i, 5, 94) * 12 | 0), 2, 1); } });
  soft('deco_4', 32, 32, (x) => { for (let i = 0; i < 5; i++) { const px = 2 + (hash2(i, 6, 95) * 11 | 0), py = 2 + (hash2(i, 6, 96) * 11 | 0); x.fillStyle = '#85828a'; x.fillRect(px, py, 2, 1); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(px, py + 1, 2, 1); } });
  for (let k = 0; k <= 4; k++) PLAYER_COLORS.forEach((c, i) => sprite('p' + i + (k ? '_' + k : ''), (d) => human(d, c, ['#e0b090', '#c08a60', '#f0c8a0', '#8a5a3a'][i], ['#3a2a1a', '#1a1a1a', '#a06030', '#2a1a10'][i], k)));
  sprite('p_down', (d) => { d.ell(16, 16, 12, 7, '#606070').circ(26, 16, 5, '#e0b090'); });
  sprite('acid', (d) => d.circ(16, 16, 5, '#a0e040').circ(14, 14, 2, '#e0ff90'));
  for (const [i, c, d] of [[0, '#4a6b86', '#3a546a'], [1, '#8a4034', '#6c3228'], [2, '#6c7a4a', '#54603a'], [3, '#b8a070', '#94805a']]) sprite('car' + i, (g) => { for (const x of [5, 21]) g.rect(x, 7, 6, 2, '#1a1a1c').rect(x, 23, 6, 2, '#1a1a1c'); g.rect(0, 8, 32, 16, c).rect(1, 9, 30, 14, d).rect(0, 9, 32, 14, c).rect(20, 10, 2, 12, '#1c2a32').rect(18, 10, 2, 12, '#2c414c').rect(6, 10, 2, 12, '#1c2a32').rect(8, 9, 10, 14, d).rect(9, 10, 8, 12, c).rect(31, 9, 1, 3, '#f4ecc0').rect(31, 20, 1, 3, '#f4ecc0').rect(0, 9, 1, 3, '#a02424').rect(0, 20, 1, 3, '#a02424'); });
  sprite('backpack', (d) => ICON.mochila(d));
  sprite('ping', (d) => d.poly([16, 30, 6, 12, 16, 2, 26, 12], '#ffe040').circ(16, 12, 4, '#ffffff'));
  // ícones de itens
  for (const id of Object.keys(items)) {
    const def = items[id];
    let fn = ICON[id];
    if (!fn && def.kind === 'place') fn = OBJ_DRAW[def.obj];
    if (!fn) fn = (d) => d.circ(16, 16, 8, '#c0c0c0');
    const c = sprite('i_' + id, fn);
    icons[id] = c.toDataURL();
  }
  const light = lightTex(256), cone = coneTex(512), glow = lightTex(64, 0);
  return { atlas, frames, light, cone, glow };
}
