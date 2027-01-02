// Modelos 3D gerados por código: cada objeto do mapa é um pequeno molde de triângulos com cor por
// vértice. Os moldes copiam-se para a malha de cada chunk (ver view3d.js). 1 unidade = 1 bloco; y é a altura.
import { O, T, OBJECTS } from '../shared/constants.js';

const lin = (v) => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
const LUT = Float32Array.from({ length: 256 }, (_, i) => lin(i / 255));
export const rgb = (c) => [LUT[c >> 16 & 255], LUT[c >> 8 & 255], LUT[c & 255]];
const mul = (c, f) => { const g = (s) => Math.max(0, Math.min(255, Math.round((c >> s & 255) * f))); return g(16) << 16 | g(8) << 8 | g(0); };
function rng(s) { let a = (s * 2654435761) >>> 0 || 1; return () => { a ^= a << 13; a >>>= 0; a ^= a >>> 17; a ^= a << 5; a >>>= 0; return a / 4294967296; }; }

// Molde: 11 números por vértice — posição, normal, cor, oscilação ao vento, brilho próprio
export const STRIDE = 11;
export class Mold {
  constructor() { this.v = []; }
  tri(a, b, c, col, o = {}) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    if (o.up) { nx *= 0.3; nz *= 0.3; ny = 0.9; }
    const k = rgb(col), sw = o.sway || 0, gl = o.glow || 0;
    for (const p of [a, b, c]) this.v.push(p[0], p[1], p[2], nx, ny, nz, k[0], k[1], k[2], sw * Math.max(0, p[1]), gl);
    return this;
  }
  quad(a, b, c, d, col, o) { return this.tri(a, b, c, col, o).tri(a, c, d, col, o); }
  // caixa: centro em x/z, base em y; rx/ry/rz rodam à volta do centro da caixa
  box(x, y, z, w, h, d, col, o = {}) {
    const X = w / 2, Y = h / 2, Z = d / 2; const cy = y + Y;
    const s = [Math.sin(o.rx || 0), Math.sin(o.ry || 0), Math.sin(o.rz || 0)], c = [Math.cos(o.rx || 0), Math.cos(o.ry || 0), Math.cos(o.rz || 0)];
    const P = (a, b, e) => { let px = a * X, py = b * Y, pz = e * Z; let t = px * c[2] - py * s[2]; py = px * s[2] + py * c[2]; px = t; t = py * c[0] - pz * s[0]; pz = py * s[0] + pz * c[0]; py = t; t = px * c[1] + pz * s[1]; pz = -px * s[1] + pz * c[1]; px = t; return [x + px, cy + py, z + pz]; };
    const k = [P(-1, -1, -1), P(1, -1, -1), P(1, 1, -1), P(-1, 1, -1), P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)];
    this.quad(k[3], k[7], k[6], k[2], o.top ?? col, o); this.quad(k[4], k[5], k[6], k[7], o.front ?? col, o); this.quad(k[1], k[0], k[3], k[2], o.front ?? col, o);
    this.quad(k[5], k[1], k[2], k[6], col, o); this.quad(k[0], k[4], k[7], k[3], col, o);
    if (!o.noBottom) this.quad(k[0], k[1], k[5], k[4], col, o);
    return this;
  }
  // tronco de cone com n lados (r1 = 0 → cone)
  cone(x, y, z, r0, r1, h, n, col, o = {}) {
    const a0 = o.a || 0, lx = o.lx || 0, lz = o.lz || 0;
    for (let i = 0; i < n; i++) {
      const a = a0 + i / n * 6.2832, b = a0 + (i + 1) / n * 6.2832; const shade = o.vary ? mul(col, 1 + (((i * 7) % 5) / 5 - 0.4) * o.vary) : col;
      const A = [x + Math.cos(a) * r0, y, z + Math.sin(a) * r0], B = [x + Math.cos(b) * r0, y, z + Math.sin(b) * r0], C = [x + lx + Math.cos(b) * r1, y + h, z + lz + Math.sin(b) * r1], D = [x + lx + Math.cos(a) * r1, y + h, z + lz + Math.sin(a) * r1];
      if (r0) this.tri(A, C, B, shade, o); if (r1) { this.tri(A, D, C, shade, o); this.tri(D, [x + lx, y + h, z + lz], C, o.top ?? shade, o); }
      if (o.base) this.tri(A, B, [x, y, z], mul(col, 0.7), o);
    }
    return this;
  }
  // pedra: esfera baixa e irregular
  rock(x, y, z, rx, ry, rz, seed, col, o = {}) {
    const R = rng(seed + 11), N = o.n || 7, M = o.m || 4, P = [];
    for (let j = 0; j <= M; j++) { P.push([]); const t = j / M * 2.1; for (let i = 0; i < N; i++) { const a = (i + (j & 1) * 0.5) / N * 6.2832, q = 0.82 + R() * 0.32; P[j].push([x + Math.cos(a) * Math.sin(t) * rx * q, y + (Math.cos(t) * 0.68 + 0.32) * ry * (j ? q : 1), z + Math.sin(a) * Math.sin(t) * rz * q]); } }
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
      const k = (i + 1) % N, c = mul(col, 0.84 + R() * 0.32), a = P[j][i], b = P[j][k], d = P[j + 1][i], e = P[j + 1][k];
      if (j & 1) { this.tri(a, b, e, c, o); this.tri(a, e, d, c, o); } else { this.tri(a, b, d, c, o); this.tri(b, e, d, c, o); }
    }
    return this;
  }
  done() { const v = this.v; this.v = null; return Float32Array.from(v); }
}
const M = (fn, seed = 1) => { const m = new Mold(); fn(m, rng(seed)); return m.done(); };

const WOOD = 0x8a5a32, WOOD2 = 0x6e4526, IRON = 0x7d868c, STEEL = 0x56616a, STONE = 0x8c8c90, CLOTH = 0xa8242c;
export const WALL_H = 2.5;          // altura das paredes
export const SEA_H = 7.4;           // altura da rocha nas margens, debaixo de água (a superfície fica em 6.6)
export const CAVE_H = 2.7;          // altura do teto das cavernas

function tree(kind) { return M((m, r) => {
  const bark = [0x5a3d26, 0x6b4a2e, 0x4e3a2a][kind];
  if (kind === 1) { // pinheiro
    m.cone(0, -0.3, 0, 0.2, 0.1, 2.6, 6, bark, { vary: 0.3 }); let y = 1.3;
    for (let i = 0; i < 5; i++) { const R = 1.25 - i * 0.22; m.cone(0, y, 0, R, 0.08, 1.15 - i * 0.07, 8, mul(0x2c5230, 0.86 + i * 0.09), { a: i * 0.5, vary: 0.34, sway: 0.012, base: 1 }); y += 0.72; }
  } else { // folhosas
    m.cone(0, -0.3, 0, 0.27, 0.15, 2.5, 7, bark, { vary: 0.3, lx: 0.06 }); m.cone(0.05, 1.75, 0, 0.1, 0.05, 1.1, 4, bark, { lx: 0.6, lz: 0.25 }); m.cone(0, 1.6, 0, 0.1, 0.05, 1.1, 4, bark, { lx: -0.5, lz: -0.4 });
    const c = kind ? 0x52702e : 0x3f6b2e;
    for (const [x, y, z, s] of [[0, 2.5, 0, 1.25], [0.72, 2.3, 0.3, 0.8], [-0.66, 2.2, -0.45, 0.85], [-0.2, 2.25, 0.75, 0.75], [0.25, 3.2, -0.25, 0.8]]) m.rock(x, y, z, s, s * 0.85, s, (r() * 1e4) | 0, mul(c, 0.86 + r() * 0.3), { sway: 0.012, n: 7, m: 3 });
  }
}, kind + 3); }
const deadTree = (s) => M((m, r) => {
  m.cone(0, -0.3, 0, 0.24, 0.1, 3.1, 6, 0x54463c, { vary: 0.35, lx: 0.15 });
  for (let i = 0; i < 6; i++) { const a = r() * 6.28, y = 1.1 + i * 0.32, L = 0.5 + r() * 0.5; m.cone(0.05 + y * 0.04, y, 0, 0.07, 0.015, 0.45 + r() * 0.5, 4, 0x4a3d34, { lx: Math.cos(a) * L, lz: Math.sin(a) * L }); }
}, s + 20);
const bush = (berry, c = 0x3f6a2c) => M((m, r) => {
  for (const [x, y, z, s] of [[0, 0.02, 0, 0.42], [0.22, 0, 0.14, 0.28], [-0.2, 0, -0.14, 0.3], [-0.1, 0, 0.24, 0.25]]) m.rock(x, y, z, s, s * 1.15, s, (r() * 999) | 0, mul(c, 0.85 + r() * 0.35), { sway: 0.03 });
  if (berry) for (let i = 0; i < 11; i++) { const a = r() * 6.28, h = 0.14 + r() * 0.34, R = 0.45 - h * 0.35; m.box(Math.cos(a) * R, h, Math.sin(a) * R, 0.075, 0.075, 0.075, 0xd03040, { sway: 0.03, glow: 0.06 }); }
}, berry ? 31 : 32);
const blades = (n, R, h0, h1, cols, seed, w = 0.05) => M((m, r) => {
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28, q = Math.sqrt(r()) * R, x = Math.cos(a) * q, z = Math.sin(a) * q, h = h0 + r() * (h1 - h0), b = r() * 6.28, lx = (r() - 0.5) * 0.25, lz = (r() - 0.5) * 0.25, c = cols[(r() * cols.length) | 0];
    const A = [x - Math.cos(b) * w, -0.03, z - Math.sin(b) * w], B = [x + Math.cos(b) * w, -0.03, z + Math.sin(b) * w], C = [x + lx, h, z + lz];
    m.tri(A, B, C, c, { sway: 0.16, up: 1 }); m.tri(B, A, C, mul(c, 0.9), { sway: 0.16, up: 1 });
  }
}, seed);
const rocks = (ore, seed) => M((m, r) => {
  m.rock(0, -0.08, 0, 0.52, 0.98, 0.5, seed, STONE); m.rock(0.28, -0.05, 0.24, 0.26, 0.42, 0.26, seed + 1, 0x7c7c82);
  if (ore != null) for (let i = 0; i < 9; i++) { const a = r() * 6.28, y = 0.16 + r() * 0.62, R = 0.47 * Math.sqrt(1 - (y / 1.05) ** 2) + 0.02; m.box(Math.cos(a) * R, y, Math.sin(a) * R, 0.17, 0.15, 0.17, ore.c, { ry: r() * 3, rz: r(), glow: ore.g || 0 }); }
}, seed);
const crystal = () => M((m, r) => { m.rock(0, -0.1, 0, 0.5, 0.45, 0.5, 77, 0x5c6456); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28 + r() * 0.5, q = i ? 0.24 : 0, h = i ? 0.5 + r() * 0.6 : 1.45; m.cone(Math.cos(a) * q, 0.1, Math.sin(a) * q, 0.11, 0.07, h * 0.72, 5, 0x86c840, { lx: Math.cos(a) * q * 0.8, lz: Math.sin(a) * q * 0.8, glow: 0.4 }); m.cone(Math.cos(a) * q * 1.8, 0.1 + h * 0.72, Math.sin(a) * q * 1.8, 0.07, 0, h * 0.28, 5, 0xc4f070, { glow: 0.6 }); } }, 5);

const crate = (c, mark) => M((m) => {
  m.box(0, 0, 0, 0.8, 0.76, 0.8, mul(c, 0.82));
  for (const s of [-1, 1]) for (const y of [0, 0.66]) { m.box(0, y, s * 0.4, 0.86, 0.12, 0.06, c); m.box(s * 0.4, y, 0, 0.06, 0.12, 0.86, c); }
  for (const a of [-1, 1]) for (const b of [-1, 1]) m.box(a * 0.4, 0, b * 0.4, 0.09, 0.78, 0.09, mul(c, 1.08));
  for (let i = -1; i <= 1; i++) m.box(i * 0.25, 0.75, 0, 0.22, 0.035, 0.78, mul(c, 1 + i * 0.06));
  if (mark) for (const s of [-1, 1]) m.box(0, 0.28, s * 0.41, 0.24, 0.24, 0.02, mark);
});
const table = (c, top) => { const f = (m) => { m.box(0, 0.78, 0, 0.98, 0.08, 0.98, c); for (const a of [-1, 1]) for (const b of [-1, 1]) m.box(a * 0.4, 0, b * 0.4, 0.09, 0.78, 0.09, mul(c, 0.75)); }; return M((m, r) => { f(m, r); if (top) top(m, r); }); };
const shelf = () => M((m, r) => {
  const c = 0x5c3b20; m.box(-0.47, 0, 0, 0.06, 2, 0.5, c); m.box(0.47, 0, 0, 0.06, 2, 0.5, c); m.box(0, 0, -0.23, 0.9, 2, 0.04, mul(c, 0.7));
  for (let i = 0; i < 5; i++) { m.box(0, i * 0.48, 0, 0.9, 0.05, 0.5, c); if (i < 4) { let x = -0.4; while (x < 0.36) { const w = 0.05 + r() * 0.06, h = 0.26 + r() * 0.14; if (r() < 0.85) m.box(x + w / 2, i * 0.48 + 0.05, 0.06, w * 0.92, h, 0.28, [0x8a3030, 0x2e5a72, 0x587038, 0xb08a3a, 0x6a4a70, 0xb0a890][(r() * 6) | 0]); x += w; } } }
}, 9);
const bed = (c, old) => M((m) => { m.box(0, 0.12, 0, 0.9, 0.2, 1.0, old ? 0x5a4630 : WOOD); m.box(0, 0.32, 0, 0.84, 0.16, 0.94, old ? 0x9a9078 : 0xd8d2c0); m.box(0, 0.4, 0.14, 0.88, 0.12, 0.68, c); m.box(0, 0.46, -0.34, 0.6, 0.11, 0.22, old ? 0xa8a08c : 0xf0ece0); m.box(0, 0, -0.48, 0.94, 0.95, 0.07, old ? 0x4c3a28 : WOOD2); for (const a of [-1, 1]) m.box(a * 0.4, 0, 0.44, 0.08, 0.5, 0.08, WOOD2); });
const car = () => M((m) => {
  const c = 0x7e3f30, g = 0x2b3a40; m.box(0, 0.32, 0, 1.02, 0.42, 1.5, c); m.box(0, 0.74, 0.08, 0.9, 0.42, 0.8, mul(c, 0.9), { top: mul(c, 1.1) });
  m.box(0, 0.8, 0.08, 0.93, 0.28, 0.62, g); m.box(0, 0.8, 0.08, 0.8, 0.28, 0.84, g); m.box(0, 0.3, -0.76, 0.98, 0.14, 0.06, 0x4c4c4c); m.box(0, 0.3, 0.76, 0.98, 0.14, 0.06, 0x4c4c4c);
  for (const a of [-1, 1]) { for (const b of [-0.46, 0.48]) m.box(a * 0.46, 0, b, 0.16, 0.44, 0.44, 0x1c1c1e); m.box(a * 0.34, 0.5, -0.76, 0.18, 0.12, 0.04, 0xd8d0a8); m.box(a * 0.36, 0.5, 0.76, 0.16, 0.1, 0.04, 0x8a2020); }
  m.box(0.2, 0.735, -0.5, 0.35, 0.02, 0.3, 0x5a3a20); m.box(-0.3, 0.735, -0.4, 0.2, 0.02, 0.18, 0x6a4424);
});
// carro avariado: o mesmo feitio do que se conduz, sem capô e com o motor à vista
const wreck = () => M((m) => {
  const c = 0x4a6b86, d = mul(c, 0.8), k = 0x1c1c1e, g = 0x22303a; m.box(0, 0.3, 0, 1.56, 0.5, 3.4, c); m.box(0, 0.8, 1.14, 1.3, 0.1, 0.96, 0x26282a); m.box(0, 0.86, 1.1, 0.6, 0.16, 0.6, 0x6e7074); m.box(0.4, 0.86, 1.3, 0.24, 0.14, 0.3, 0x8a4a2a); m.box(-0.42, 0.86, 1.0, 0.2, 0.1, 0.4, 0x3a3a3e);
  m.box(0, 0.84, 0.52, 1.44, 0.05, 1.0, d, { rx: -1.15 }); m.box(0, 0.8, -1.3, 1.5, 0.14, 0.8, c); m.box(0, 0.8, -0.3, 1.36, 0.6, 1.3, g); m.box(0, 1.4, -0.3, 1.4, 0.07, 1.34, c);
  for (const a of [-1, 1]) { for (const z of [-0.98, -0.3, 0.38]) m.box(a * 0.69, 0.8, z, 0.07, 0.6, 0.07, c); m.box(a * 0.5, 0.55, 1.71, 0.28, 0.16, 0.04, 0xcfc8a4); m.box(a * 0.56, 0.58, -1.71, 0.26, 0.14, 0.04, 0x7a2020); for (const z of [-1.05, 1.08]) if (a + z < 2) m.box(a * 0.72, 0, z, 0.2, 0.58, 0.58, k); }
  m.box(0, 0.3, 1.73, 1.6, 0.14, 0.08, 0x585a5c); m.box(0, 0.3, -1.73, 1.6, 0.14, 0.08, 0x585a5c); m.box(0.5, 0.45, -0.1, 0.57, 0.28, 0.5, 0x7a4a2c); m.box(1.05, 0, 1.5, 0.3, 0.12, 0.4, 0xa03028);
});
const torch = () => M((m) => { m.cone(0, 0, 0, 0.055, 0.045, 1.1, 5, WOOD); m.box(0, 1.02, 0, 0.13, 0.13, 0.13, 0x3a2a1a); m.cone(0, 1.12, 0, 0.1, 0, 0.34, 5, 0xff9a30, { glow: 2.2, sway: 0.03 }); m.cone(0, 1.12, 0, 0.055, 0, 0.22, 4, 0xffe890, { glow: 3, sway: 0.03 }); });
const fire = () => M((m, r) => { for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28; m.rock(Math.cos(a) * 0.4, -0.02, Math.sin(a) * 0.4, 0.11, 0.17, 0.11, i, 0x7a7a7e); } for (let i = 0; i < 5; i++) m.box(0, 0.08, 0, 0.08, 0.09, 0.6, WOOD2, { ry: i * 1.26, rx: 0.35 }); for (let i = 0; i < 5; i++) { const a = i * 1.3; m.cone(Math.cos(a) * 0.11, 0.1, Math.sin(a) * 0.11, 0.12, 0, 0.42 + r() * 0.3, 5, i % 2 ? 0xffb040 : 0xff7420, { glow: 2.2, sway: 0.05 }); } m.cone(0, 0.1, 0, 0.1, 0, 0.55, 5, 0xffec9a, { glow: 3, sway: 0.05 }); });
const machine = (body, accent, fn) => M((m, r) => { m.box(0, 0, 0, 0.96, 0.1, 0.96, mul(body, 0.6)); m.box(0, 0.1, 0, 0.9, 0.86, 0.9, body, { top: mul(body, 1.15) }); fn(m, r, accent); });
const spikes = () => M((m, r) => { m.box(0, 0, -0.3, 0.94, 0.1, 0.1, WOOD2); m.box(0, 0, 0.3, 0.94, 0.1, 0.1, WOOD2); for (let i = 0; i < 12; i++) m.cone(-0.38 + (i % 4) * 0.25, 0.02, -0.3 + ((i / 4) | 0) * 0.3, 0.06, 0, 0.5 + r() * 0.16, 4, 0xa87c4c, { lx: (r() - 0.5) * 0.14, lz: (r() - 0.5) * 0.14 }); });
const wire = () => M((m, r) => { for (const z of [-0.3, 0.3]) for (const x of [-0.42, 0.42]) m.box(x, 0, z, 0.05, 0.62, 0.05, 0x5a4632, { rz: x * 0.3 }); for (let k = 0; k < 3; k++) for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28, x = -0.45 + i * 0.112; m.box(x, 0.28 + Math.sin(a * 2 + k) * 0.17, Math.cos(a * 2 + k) * 0.22 + (k - 1) * 0.14, 0.16, 0.022, 0.022, 0xa0a4a8, { rz: Math.cos(a * 2) * 0.9, ry: Math.sin(a * 2) }); } });
const note = () => M((m) => { m.box(0, 0, 0, 0.07, 0.95, 0.07, WOOD2); m.box(0, 0.72, 0.05, 0.46, 0.36, 0.04, WOOD); m.box(0, 0.76, 0.08, 0.3, 0.27, 0.01, 0xe6dcba, { glow: 0.12 }); });
const mine52 = () => M((m) => { // poço com escada e armação
  m.box(0, 0.02, 0, 0.94, 0.02, 0.94, 0x050506); for (const a of [-1, 1]) { m.box(a * 0.5, 0, 0, 0.14, 0.14, 1.14, WOOD2); m.box(0, 0, a * 0.5, 1.14, 0.14, 0.14, WOOD2); m.box(a * 0.5, 0, -0.5, 0.15, 2, 0.15, WOOD); m.box(a * 0.14, 0, -0.38, 0.05, 1.1, 0.05, WOOD); }
  m.box(0, 1.94, -0.5, 1.4, 0.16, 0.18, WOOD2); for (let i = 1; i < 4; i++) m.box(0, i * 0.27, -0.38, 0.3, 0.05, 0.05, WOOD); m.box(0, 1.55, -0.5, 0.05, 0.4, 0.05, 0x2a2a2a); m.box(0, 1.42, -0.5, 0.16, 0.2, 0.16, 0xffc860, { glow: 1.6 });
});
const ladder = () => M((m) => { for (const a of [-1, 1]) m.box(a * 0.24, 0, 0, 0.08, CAVE_H + 0.4, 0.08, WOOD); for (let i = 1; i < 9; i++) m.box(0, i * 0.31, 0, 0.44, 0.06, 0.06, WOOD); m.box(0, CAVE_H - 0.06, 0, 0.95, 0.04, 0.95, 0xd8ecff, { glow: 1.1 }); });
const shrooms = () => M((m, r) => { for (let i = 0; i < 7; i++) { const a = r() * 6.28, q = r() * 0.34, h = 0.1 + r() * 0.26, s = 0.06 + r() * 0.1; const x = Math.cos(a) * q, z = Math.sin(a) * q; m.cone(x, 0, z, 0.025, 0.02, h, 4, 0xd8e8ee); m.cone(x, h, z, s, 0, s * 0.9, 7, 0x48c0e6, { glow: 1, base: 1 }); } }, 44);
const heart = () => M((m, r) => { m.rock(0, 0.5, 0, 0.75, 1.9, 0.75, 3, 0x38521c, { glow: 0.3 }); m.rock(0, 1.05, 0, 0.46, 0.9, 0.5, 4, 0xa4e438, { glow: 1.4 }); for (let i = 0; i < 14; i++) { const a = i / 14 * 6.28, L = 0.6 + r() * 0.9; m.cone(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5, 0.17, 0.03, 0.5 + r() * 1.3, 5, 0x3a2a30, { lx: Math.cos(a) * L, lz: Math.sin(a) * L }); } });

// porta: vão no sentido do x (a parede corre em x); «open» deixa a folha encostada
export const doorMold = (metal, open) => M((m) => {
  const c = metal ? 0x6c7c7c : 0x85522a, f = metal ? 0x4a5658 : WOOD2;
  for (const a of [-1, 1]) m.box(a * 0.46, 0, 0, 0.1, WALL_H, 0.3, f); m.box(0, 2.12, 0, 0.84, WALL_H - 2.12, 0.28, f);
  const x = open ? -0.38 : 0, z = open ? 0.44 : 0, ry = open ? Math.PI / 2 : 0;
  m.box(x, 0.02, z, 0.82, 2.1, 0.09, c, { ry });
  if (!open) { for (const s of [-1, 1]) { if (metal) { m.box(0, 0.3, s * 0.055, 0.66, 0.66, 0.02, mul(c, 1.12)); m.box(0, 1.25, s * 0.055, 0.66, 0.6, 0.02, mul(c, 1.12)); } else { for (const y of [0.25, 1.05, 1.8]) m.box(0, y, s * 0.055, 0.82, 0.13, 0.03, mul(c, 0.72)); } m.box(0.3, 1, s * 0.08, 0.07, 0.07, 0.07, 0xe0b840); } }
  else m.box(x + 0.08, 1, z + 0.28, 0.07, 0.07, 0.07, 0xe0b840);
});
const fencePost = M((m) => { m.box(0, -0.2, 0, 0.13, 1.3, 0.13, WOOD); });
const fenceRail = M((m) => { m.box(0, 0.35, 0.25, 0.05, 0.12, 0.5, mul(WOOD, 0.9)); m.box(0, 0.78, 0.25, 0.05, 0.12, 0.5, WOOD); }); // de 0 a +z
export const FENCE = { post: fencePost, rail: fenceRail };
export const FENCES = new Set([O.CERCA, O.VEDACAO, O.CANCELA, O.CANCELA_ABERTA]);
const gateMold = (open) => M((m) => { for (const a of [-1, 1]) m.box(a * 0.45, -0.1, 0, 0.12, 1.25, 0.12, WOOD2); const x = open ? -0.4 : 0, z = open ? 0.4 : 0, ry = open ? Math.PI / 2 : 0; for (const y of [0.25, 0.55, 0.85]) m.box(x, y, z, 0.78, 0.1, 0.06, WOOD, { ry }); if (open) m.box(x, 0.5, z, 0.07, 0.12, 0.9, WOOD, { rx: 0.5 }); else { m.box(0, 0.5, 0, 0.9, 0.1, 0.05, mul(WOOD, 0.85), { rz: 0.72 }); m.box(0.34, 0.72, 0.06, 0.08, 0.08, 0.06, 0x404448); } });
const deadFire = M((m, r) => { for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28; m.rock(Math.cos(a) * 0.4, -0.02, Math.sin(a) * 0.4, 0.11, 0.17, 0.11, i, 0x6a6a70); } for (let i = 0; i < 5; i++) m.box(0, 0.06, 0, 0.08, 0.09, 0.6, 0x241c18, { ry: i * 1.26, rx: 0.3 }); m.box(0, 0, 0, 0.5, 0.04, 0.5, 0x3a3836, { ry: 0.6 }); });
// cultivos: fase 0 rebento, 1 a crescer, 2 maduro. Quatro pés por bloco, em regos.
const plants = (f) => (st, seed) => M((m, r) => { for (const x of [-0.25, 0.25]) for (const z of [-0.25, 0.25]) f(m, x + (r() - 0.5) * 0.1, z + (r() - 0.5) * 0.1, st, r); }, seed);
const leaf = (m, x, y, z, a, l, w, c, up = 0.5) => { const X = Math.cos(a), Z = Math.sin(a), t = [x + X * l, y + l * up, z + Z * l]; m.tri([x - Z * w, y, z + X * w], [x + Z * w, y, z - X * w], t, c, { sway: 0.1, up: 1 }); m.tri([x + Z * w, y, z - X * w], [x - Z * w, y, z + X * w], t, mul(c, 0.85), { sway: 0.1, up: 1 }); };
const wheat = plants((m, x, z, st, r) => { const n = st ? 7 : 4, h = [0.2, 0.6, 0.95][st], c = [0x7cae48, 0x86ac48, 0xd6ae48][st]; for (let i = 0; i < n; i++) { const a = r() * 6.28, q = r() * 0.14, X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q, H = h * (0.8 + r() * 0.35); leaf(m, X, 0, Z, a, 0.1, 0.03, c, H / 0.1); if (st === 2) m.cone(X + Math.cos(a) * 0.1, H - 0.1, Z + Math.sin(a) * 0.1, 0.035, 0.012, 0.24, 4, 0xe8c45c, { sway: 0.1 }); } });
const carrot = plants((m, x, z, st, r) => { const n = [3, 7, 9][st], l = [0.12, 0.26, 0.34][st]; for (let i = 0; i < n; i++) leaf(m, x, 0.03, z, i / n * 6.28 + r(), l * (0.7 + r() * 0.5), 0.035, [0x6cae44, 0x4f9a3c, 0x478e38][st], 1.1); if (st === 2) m.cone(x, -0.02, z, 0.07, 0.055, 0.12, 6, 0xe87828); });
const tomato = plants((m, x, z, st, r) => { if (!st) { for (let i = 0; i < 4; i++) leaf(m, x, 0.02, z, i * 1.57, 0.14, 0.05, 0x5c9c3c, 0.9); return; } const h = st === 1 ? 0.55 : 0.85; m.box(x, 0, z, 0.03, h + 0.15, 0.03, WOOD); for (let i = 0; i < 9; i++) leaf(m, x, 0.1 + i / 9 * h, z, i * 2.4, 0.2 + r() * 0.08, 0.07, i % 2 ? 0x3f7c30 : 0x4c8c38, 0.4); if (st === 2) for (let i = 0; i < 4; i++) { const a = i * 1.7 + r(); m.rock(x + Math.cos(a) * 0.12, 0.22 + i * 0.15, z + Math.sin(a) * 0.12, 0.06, 0.11, 0.06, i, 0xd8362a); } });
const potato = plants((m, x, z, st, r) => { const n = [4, 8, 10][st]; for (let i = 0; i < n; i++) leaf(m, x, 0.02 + (i % 3) * 0.08 * st, z, i / n * 6.28 + r(), [0.12, 0.22, 0.28][st], 0.07, [0x6a9c48, 0x467c38, 0x5c8a3a][st], 0.55); if (st === 2) { m.rock(x + 0.1, -0.02, z + 0.06, 0.08, 0.1, 0.06, 3, 0xb89058); m.cone(x, 0.3, z, 0.05, 0.02, 0.05, 5, 0xe8e0f4); } });
// mercador: uma pessoa de capa atrás de uma banca com toldo
const merchant = M((m, r) => {
  m.box(0, 0, 0.24, 0.96, 0.78, 0.44, 0x6e4a2a); m.box(0, 0.78, 0.24, 1.04, 0.06, 0.52, 0x8e6438); for (const a of [-1, 1]) m.box(a * 0.48, 0, 0.46, 0.05, 2.1, 0.05, WOOD2); for (const a of [-1, 1]) m.box(a * 0.48, 0, -0.44, 0.05, 2.3, 0.05, WOOD2);
  for (let i = 0; i < 6; i++) m.box(-0.45 + i * 0.18, 2.16, 0.02, 0.18, 0.05, 1.12, i % 2 ? 0xe8dcc0 : 0xa83a30, { rx: 0.2 });
  m.box(-0.12, 0, -0.18, 0.15, 0.8, 0.17, 0x38322c); m.box(0.12, 0, -0.18, 0.15, 0.8, 0.17, 0x38322c); m.box(0, 0.78, -0.18, 0.46, 0.64, 0.28, 0x54683c); for (const a of [-1, 1]) m.box(a * 0.28, 0.86, -0.06, 0.12, 0.5, 0.14, 0x4a5c36, { rx: -0.6 }); m.box(0, 1.44, -0.18, 0.28, 0.28, 0.28, 0xd8a888); m.box(0, 1.66, -0.18, 0.5, 0.04, 0.5, 0x5a4028); m.box(0, 1.68, -0.18, 0.3, 0.14, 0.3, 0x6a4c30); for (const a of [-1, 1]) m.box(a * 0.07, 1.57, -0.035, 0.04, 0.04, 0.01, 0x201810); m.box(0, 1.46, -0.03, 0.2, 0.08, 0.03, 0x8a8278);
  m.box(-0.3, 0.84, 0.24, 0.2, 0.16, 0.2, 0x9a7448); m.cone(0, 0.84, 0.3, 0.07, 0.05, 0.2, 7, 0x3a7a5a); m.box(0.26, 0.84, 0.22, 0.26, 0.07, 0.18, 0x8a3030); m.box(0.28, 0.91, 0.22, 0.24, 0.06, 0.17, 0x2e5a72); m.box(0.48, 1.7, 0.5, 0.12, 0.18, 0.12, 0xffc860, { glow: 1.8 });
});
const airCrate = M((m) => { m.box(0, 0, 0, 0.94, 0.9, 0.94, 0x6a7448); for (const s of [-1, 1]) { m.box(s * 0.3, -0.01, 0, 0.08, 0.93, 0.98, 0x3a3f2a); m.box(0, 0.36, s * 0.475, 0.4, 0.14, 0.02, 0xe8e0c8); m.box(0, 0.24, s * 0.478, 0.14, 0.38, 0.02, 0xc03828); m.box(s * 0.478, 0.24, 0, 0.02, 0.38, 0.14, 0xc03828); } m.box(0.1, 0.9, 0, 0.9, 0.05, 1.5, 0xe4dcc4, { rz: 0.08, ry: 0.3 }); m.box(0.62, 0, 0.3, 0.7, 0.05, 1.2, 0xd88838, { ry: 0.5 }); m.box(-0.3, 0.9, 0.3, 0.12, 0.16, 0.12, 0xff5030, { glow: 2 }); });

export const DECO = {
  grass: [blades(7, 0.42, 0.1, 0.3, [0x5d8a3c, 0x4b7a32, 0x6f9a48], 61, 0.03), blades(7, 0.42, 0.1, 0.26, [0x3e6a2c, 0x4a7636], 62, 0.03)],
  dry: [blades(7, 0.42, 0.14, 0.42, [0x9a9a50, 0x86883e, 0xaea65c], 63, 0.03)],
  flowers: [0xf0d850, 0xe486b4, 0xf0f0f4].map((c, i) => M((m, r) => { for (let k = 0; k < 4; k++) { const x = (r() - 0.5) * 0.7, z = (r() - 0.5) * 0.7, h = 0.16 + r() * 0.14; m.box(x, 0, z, 0.02, h, 0.02, 0x4a7a32, { sway: 0.15 }); m.box(x, h, z, 0.09, 0.05, 0.09, c, { sway: 0.15, ry: r() * 2 }); } }, 70 + i)),
  pebbles: [M((m, r) => { for (let k = 0; k < 4; k++) { const s = 0.04 + r() * 0.06; m.rock((r() - 0.5) * 0.8, -0.01, (r() - 0.5) * 0.8, s, s * 1.2, s, k, 0x77777c); } }, 80)],
  rot: [M((m, r) => { for (let k = 0; k < 3; k++) { const x = (r() - 0.5) * 0.7, z = (r() - 0.5) * 0.7, s = 0.07 + r() * 0.1; m.rock(x, -0.03, z, s, s * 1.3, s, k + 9, 0x7e9a34, { glow: 0.25 }); m.cone(x, 0, z, 0.03, 0, 0.3 + r() * 0.2, 4, 0x3a3422, { lx: 0.1 }); } }, 90)],
};
export const TREES = [tree(0), tree(1), tree(2)], DEAD = [deadTree(0), deadTree(1)];
const greenLab = (m) => { for (let i = 0; i < 3; i++) m.cone(-0.3 + i * 0.3, 0.86, 0.1, 0.07, 0.05, 0.28, 6, [0x60e0a0, 0x60a0f0, 0xe0d050][i], { glow: 0.5 }); m.box(0, 0.86, -0.32, 0.7, 0.5, 0.1, 0xd8dcdc); m.box(0, 0.96, -0.265, 0.5, 0.3, 0.01, 0x60ffc8, { glow: 0.9 }); };

const pillar = (k, on) => M((m) => {
  const c = on ? 0x9c8a58 : 0x7c9490; m.box(0, 0, 0, 0.84, 0.16, 0.84, 0x566c68); m.box(0, 0.16, 0, 0.6, 1.24, 0.6, c); m.box(0, 1.4, 0, 0.78, 0.14, 0.78, 0xa4bcb6);
  const g = on ? 0xffdc78 : 0x1c2a28, o = { glow: on ? 1.5 : 0.02 };
  for (let s = 0; s < 4; s++) { const a = s * Math.PI / 2, f = (u, y, w, h) => { const ca = Math.round(Math.cos(a)), sa = Math.round(Math.sin(a)); m.box(ca * u + sa * 0.305, y, -sa * u + ca * 0.305, ca ? w : 0.02, h, ca ? 0.02 : w, g, o); };
    if (k === 0) { f(-0.03, 0.72, 0.26, 0.16); f(0.03, 0.68, 0.14, 0.24); f(0.19, 0.68, 0.07, 0.24); } else if (k === 1) { f(-0.1, 0.62, 0.09, 0.34); f(0, 0.56, 0.16, 0.08); f(0, 0.94, 0.16, 0.08); f(0.09, 0.6, 0.06, 0.06); f(0.09, 0.92, 0.06, 0.06); }
    else if (k === 2) { f(0, 0.72, 0.17, 0.17); f(0, 0.52, 0.05, 0.12); f(0, 0.97, 0.05, 0.12); f(-0.2, 0.78, 0.12, 0.05); f(0.2, 0.78, 0.12, 0.05); for (const q of [-0.15, 0.15]) { f(q, 0.6, 0.06, 0.06); f(q, 0.93, 0.06, 0.06); } } else { f(0, 0.55, 0.06, 0.5); f(0, 0.92, 0.26, 0.06); f(0, 0.53, 0.3, 0.06); f(-0.17, 0.57, 0.06, 0.13); f(0.17, 0.57, 0.06, 0.13); } }
});
const lamp = (on) => M((m) => { m.box(0, 0, 0, 0.6, 0.14, 0.6, 0x566c68); m.cone(0, 0.14, 0, 0.2, 0.14, 0.6, 6, 0x7c9490); m.cone(0, 0.74, 0, 0.3, 0.3, 0.05, 6, 0xa4bcb6); m.rock(0, 0.82, 0, 0.24, 0.4, 0.24, 5, on ? 0x80f4ff : 0x26363a, { glow: on ? 1.8 : 0 }); });
const kelp = (n, H, seed) => M((m, r) => { for (let i = 0; i < n; i++) { const a = r() * 6.28, q = Math.sqrt(r()) * 0.36; let x = Math.cos(a) * q, z = Math.sin(a) * q; const h = H * (0.55 + r() * 0.45), seg = 4, c = [0x2f7a4c, 0x46a064, 0x3a8c44][(r() * 3) | 0], b = r() * 3.14, w = 0.07, ux = Math.cos(b) * w, uz = Math.sin(b) * w; for (let k = 0; k < seg; k++) { const nx = x + (r() - 0.5) * 0.16, nz = z + (r() - 0.5) * 0.16, y0 = k / seg * h - 0.04, y1 = (k + 1) / seg * h, t = k === seg - 1 ? 0.15 : 1; m.quad([x - ux, y0, z - uz], [x + ux, y0, z + uz], [nx + ux * t, y1, nz + uz * t], [nx - ux * t, y1, nz - uz * t], mul(c, 0.75 + k * 0.12), { sway: 0.1, up: 1 }); x = nx; z = nz; } } }, seed);

// objeto → lista de variantes de molde (as paredes e a rocha funda são blocos; ver view3d.js)
// escada íngreme com corrimão e alçapão, a saída no andar de cima e a janela com vidro partido
function stairUp() { const m = new Mold(); for (let i = 0; i < 9; i++) m.box(0, 0.12 + i * 0.28, 0.4 - i * 0.095, 0.72, 0.06, 0.24, i & 1 ? 0xa87844 : 0x9a6c3c); for (const k of [-0.4, 0.4]) { m.box(k, -0.02, 0, 0.07, 2.72, 0.14, 0x5a3c22, { rx: 0.32 * -1 }); m.box(k, 0.75, 0.2, 0.05, 2.2, 0.06, 0x6e4a2a, { rx: -0.32 }); } m.box(0, 2.42, 0, 1, 0.09, 1, 0x1a1410); for (const k of [-0.47, 0.47]) { m.box(k, 2.36, 0, 0.08, 0.13, 1, 0x5a3c22); m.box(0, 2.36, k, 1, 0.13, 0.08, 0x5a3c22); } return m.done(); }
function stairTop() { const m = new Mold(); m.box(0, 0, 0, 0.9, 0.012, 0.9, 0x0c0a08); for (let i = 0; i < 3; i++) m.box(0, 0.012 + i * 0.006, 0.28 - i * 0.2, 0.7, 0.012, 0.12, [0x7a5630, 0x5a4024, 0x3a2a18][i]); for (const k of [-0.46, 0.46]) { for (const z of [-0.46, 0.46]) m.box(k, 0, z, 0.07, 0.95, 0.07, 0x5a3c22); m.box(k, 0.88, 0, 0.06, 0.06, 0.92, 0x7a5430); m.box(k, 0.45, 0, 0.04, 0.05, 0.92, 0x6a4826); } m.box(0, 0.88, -0.46, 0.92, 0.06, 0.06, 0x7a5430); m.box(0, 0.45, -0.46, 0.92, 0.05, 0.04, 0x6a4826); return m.done(); }
function windowMold() { const m = new Mold(), c = 0xa89a82, w = 0x6a4c30, H = WALL_H; m.box(0, -0.2, 0, 1, 1.12, 0.3, c); m.box(0, 2.02, 0, 1, H - 2.02, 0.3, c); for (const k of [-0.45, 0.45]) m.box(k, 0.92, 0, 0.1, 1.1, 0.3, c); m.box(0, 0.9, 0, 1, 0.07, 0.42, w); m.box(0, 1.98, 0, 0.84, 0.06, 0.34, w); for (const k of [-0.39, 0.39]) m.box(k, 0.95, 0, 0.05, 1.05, 0.34, w); m.box(0, 0.95, 0, 0.035, 1.05, 0.06, w); m.tri([0.02, 0.97, 0], [0.37, 0.97, 0], [0.37, 1.3, 0], 0xa8d4dc).tri([-0.37, 1.98, 0], [-0.37, 1.6, 0], [-0.1, 1.98, 0], 0xa8d4dc); return m.done(); }

export const MOLDS = {
  [O.ARBUSTO]: [bush(false)], [O.ARBUSTO_VAZIO]: [bush(false, 0x4b6a34)], [O.ARBUSTO_BAGAS]: [bush(true)],
  [O.ERVA_ALTA]: [blades(34, 0.46, 0.4, 0.95, [0x6c9a40, 0x578434, 0x84ac52], 40), blades(30, 0.46, 0.4, 0.85, [0x6c9a40, 0x4e7a30, 0x9cb45c], 41)],
  [O.ERVAS_MED]: [M((m, r) => { for (let i = 0; i < 6; i++) { const a = r() * 6.28, q = r() * 0.25, x = Math.cos(a) * q, z = Math.sin(a) * q, h = 0.22 + r() * 0.2; m.cone(x, 0, z, 0.06, 0.01, h, 4, 0x3f9a52, { sway: 0.1 }); m.box(x, h, z, 0.12, 0.07, 0.12, 0xf4f4ff, { sway: 0.1, glow: 0.12 }); } }, 42)],
  [O.CULTIVO]: [M((m, r) => { for (const x of [-0.25, 0.25]) { m.box(x, -0.04, 0, 0.3, 0.1, 1, 0x5a3e28); for (let i = 0; i < 4; i++) { const z = -0.36 + i * 0.24; m.cone(x, 0.05, z, 0.1, 0.02, 0.4 + r() * 0.2, 5, 0x6a9a38, { sway: 0.1 }); m.box(x, 0.3, z, 0.1, 0.1, 0.1, r() < 0.5 ? 0xc84038 : 0xd8b040, { sway: 0.1 }); } } }, 43)],
  [O.PEDRAS]: [M((m, r) => { for (let i = 0; i < 4; i++) { const s = 0.1 + r() * 0.08; m.rock((r() - 0.5) * 0.6, -0.02, (r() - 0.5) * 0.6, s, s * 1.3, s, i + 5, 0x9a9aa0); } }, 45)],
  [O.ROCHA]: [rocks(null, 3), rocks(null, 8), rocks(null, 15)], [O.CARVAO]: [rocks({ c: 0x17171b }, 21)], [O.FERRO]: [rocks({ c: 0xc87840, g: 0.04 }, 22)], [O.ENXOFRE]: [rocks({ c: 0xecd638, g: 0.1 }, 23)], [O.CRISTAL]: [crystal()],
  [O.CARRO]: [car()], [O.CARRO_AVARIADO]: [wreck()], [O.CAIXOTE]: [crate(0xa97a48)], [O.CAIXOTE_MINA]: [crate(0x86643e, 0xe8b040)], [O.CAIXA_MILITAR]: [crate(0x5a6b3c, 0xe8e0c0)],
  [O.CAMA_VELHA]: [bed(0x5f6a80, true)], [O.CAMA]: [bed(CLOTH)],
  [O.BOMBA_GAS]: [M((m) => { m.box(0, 0, 0, 0.8, 0.12, 0.6, 0x8a8a8a); m.box(0, 0.12, 0, 0.6, 1.5, 0.42, 0xb03028); m.box(0, 1.62, 0, 0.66, 0.24, 0.46, 0xe8e4da); for (const s of [-1, 1]) m.box(0, 1.05, s * 0.215, 0.44, 0.34, 0.01, 0x1c2a22, { glow: 0.02 }); m.box(0.34, 0.55, 0, 0.08, 0.6, 0.08, 0x1c1c1c); m.box(0.36, 1.05, 0.08, 0.09, 0.16, 0.24, 0x2c2c2c); })],
  [O.ARMARIO_MED]: [M((m) => { m.box(0, 0, 0, 0.9, 1.75, 0.5, 0xe4e4de); for (const s of [-1, 1]) { m.box(0, 0.08, s * 0.255, 0.02, 1.6, 0.01, 0x9aa0a0); m.box(0, 1.05, s * 0.262, 0.42, 0.14, 0.01, 0xcc2a2a); m.box(0, 0.91, s * 0.264, 0.14, 0.42, 0.01, 0xcc2a2a); } })],
  [O.CORACAO]: [heart()], [O.PLACA]: [note()], [O.ESTANTE]: [shelf()],
  [O.MESA]: [table(WOOD, (m) => { m.box(0.2, 0.86, -0.1, 0.24, 0.02, 0.3, 0xd8d0b0, { ry: 0.3 }); m.cone(-0.24, 0.86, 0.15, 0.06, 0.07, 0.12, 6, 0xc8c8cc); })],
  [O.SACOS]: [M((m, r) => { for (let j = 0; j < 4; j++) for (let i = 0; i < 2 + (j & 1); i++) for (const z of [-0.26, 0.26]) m.box((i - (1 + (j & 1)) / 2) * (j & 1 ? 0.33 : 0.49), j * 0.24, z, j & 1 ? 0.31 : 0.47, 0.25, 0.48, mul(0xb6a478, 0.85 + r() * 0.28), { ry: (r() - 0.5) * 0.08 }); }, 50)],
  [O.TENDA]: [M((m) => { const c = 0x647040; m.quad([-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1.3, 0], [-0.5, 1.3, 0], c); m.quad([0.5, 0, -0.5], [-0.5, 0, -0.5], [-0.5, 1.3, 0], [0.5, 1.3, 0], mul(c, 0.85)); m.tri([0.48, 0, 0.5], [0.48, 0, -0.5], [0.48, 1.3, 0], mul(c, 0.55)); m.tri([-0.48, 0, -0.5], [-0.48, 0, 0.5], [-0.48, 1.3, 0], mul(c, 0.55)); m.box(0, 1.27, 0, 1.15, 0.05, 0.05, WOOD); })],
  [O.ESPIGOES]: [spikes()], [O.ARAME]: [wire()],
  [O.MINA]: [M((m) => { m.cone(0, 0, 0, 0.26, 0.24, 0.1, 10, 0x4e5a34); m.cone(0, 0.1, 0, 0.09, 0.08, 0.05, 8, 0xc03028, { glow: 0.35 }); })],
  [O.TORRE]: [M((m) => { m.box(0, 0, 0, 0.8, 0.14, 0.8, STEEL); m.cone(0, 0.14, 0, 0.2, 0.15, 0.75, 8, IRON); m.box(0, 0.85, 0, 0.5, 0.36, 0.5, STEEL, { top: IRON }); for (const s of [-0.1, 0.1]) m.box(s, 0.98, -0.5, 0.08, 0.08, 0.6, 0x26292c); m.box(0.18, 1.1, -0.26, 0.07, 0.07, 0.02, 0xff4030, { glow: 1.5 }); })],
  [O.HOLOFOTE]: [M((m) => { m.box(0, 0, 0, 0.7, 0.1, 0.7, STEEL); m.cone(0, 0.1, 0, 0.07, 0.05, 1.9, 6, IRON); m.box(0, 1.95, 0, 0.62, 0.42, 0.2, STEEL); for (const s of [-1, 1]) m.box(0, 2, s * 0.105, 0.5, 0.32, 0.01, 0xfff4cc, { glow: 0.9 }); })],
  [O.GERADOR]: [machine(0xc09a28, 0, (m) => { for (const s of [-1, 1]) for (let i = 0; i < 4; i++) m.box(-0.2, 0.3 + i * 0.13, s * 0.455, 0.36, 0.06, 0.01, 0x2a2a2a); m.box(0.2, 0.5, 0.455, 0.26, 0.26, 0.01, 0x3a444a); m.cone(0.25, 0.96, -0.2, 0.06, 0.06, 0.3, 6, 0x3a3a3a); })],
  [O.TOCHA]: [torch()], [O.FOGUEIRA]: [fire()], [O.FOGUEIRA_APAGADA]: [deadFire], [O.MERCADOR]: [merchant], [O.CAIXA_AEREA]: [airCrate],
  ...Object.fromEntries([wheat, carrot, tomato, potato].flatMap((f, i) => [0, 1, 2].map(j => [O.TRIGO_1 + i * 3 + j, [f(j, 60 + i * 9 + j), f(j, 63 + i * 9 + j), f(j, 66 + i * 9 + j)]]))),
  [O.VEDACAO]: [fencePost], [O.CANCELA]: [gateMold(false)], [O.CANCELA_ABERTA]: [gateMold(true)],
  [O.BANCADA]: [table(WOOD, (m) => { m.box(0, 0.42, 0, 0.84, 0.06, 0.84, mul(WOOD, 0.7)); m.box(0.16, 0.86, 0.1, 0.46, 0.03, 0.12, IRON, { ry: 0.5 }); m.box(-0.26, 0.86, -0.2, 0.3, 0.1, 0.2, 0x8c4030); m.box(0, 0.86, -0.46, 0.96, 0.62, 0.06, mul(WOOD, 0.85)); m.box(-0.2, 1.1, -0.42, 0.06, 0.28, 0.03, IRON); m.box(0.16, 1.15, -0.42, 0.28, 0.07, 0.03, STEEL); })],
  [O.FORJA]: [M((m, r) => { for (let j = 0; j < 4; j++) for (let i = 0; i < 2; i++) for (const s of [-1, 1]) { m.box((i - 0.5) * 0.47, j * 0.26, s * 0.3, 0.45, 0.25, 0.34, mul(0x77706c, 0.8 + r() * 0.35)); } m.box(0, 0.16, 0, 0.5, 0.42, 1, 0x1a1210); for (const s of [-1, 1]) m.box(0, 0.2, s * 0.502, 0.4, 0.28, 0.01, 0xff6a1c, { glow: 2.2 }); m.box(0, 1.04, 0, 0.96, 0.1, 0.96, 0x8a8480); m.cone(0, 1.14, 0, 0.32, 0.2, 1, 6, 0x6a6460, { vary: 0.2 }); })],
  [O.BANCADA_ARMAS]: [table(0x5b6a48, (m) => { m.box(0, 0, 0, 0.8, 0.5, 0.7, 0x48563a); m.box(0, 0.86, 0.05, 0.7, 0.06, 0.1, 0x24282a); m.box(0.2, 0.86, 0.14, 0.1, 0.05, 0.2, WOOD2); m.box(-0.3, 0.86, -0.25, 0.22, 0.18, 0.22, 0x8a7a3a); m.box(0, 0.86, -0.46, 0.96, 0.75, 0.05, 0x48563a); for (let i = 0; i < 3; i++) m.box(0, 1 + i * 0.2, -0.42, 0.6 - i * 0.12, 0.06, 0.04, 0x24282a); })],
  [O.LABORATORIO]: [table(0xc8ccca, greenLab)],
  [O.BAU]: [M((m) => { const c = 0x8e5a2e; m.box(0, 0, 0, 0.86, 0.46, 0.6, c); m.box(0, 0.48, 0, 0.9, 0.2, 0.64, mul(c, 0.85)); m.box(0, 0.68, 0, 0.9, 0.06, 0.46, mul(c, 0.95)); for (const a of [-0.34, 0.34]) m.box(a, 0, 0, 0.07, 0.75, 0.67, 0x5c5c60); for (const s of [-1, 1]) m.box(0, 0.38, s * 0.33, 0.14, 0.18, 0.03, 0xe0b840, { glow: 0.06 }); })],
  [O.PURIFICADOR]: [machine(0x4d626a, 0, (m) => { m.cone(0, 0.96, 0, 0.36, 0.28, 0.16, 10, 0x38474e); m.cone(0, 1.12, 0, 0.22, 0.22, 0.75, 10, 0x50ffb0, { glow: 1.5 }); m.cone(0, 1.87, 0, 0.3, 0.14, 0.22, 10, 0x38474e); for (const s of [-1, 1]) m.box(0, 0.4, s * 0.455, 0.5, 0.3, 0.01, 0x50ffb0, { glow: 0.9 }); for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.785; m.box(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5, 0.1, 1.5, 0.1, 0x38474e); } })],
  [O.ESCADA_CASA]: [stairUp()], [O.ESCADA_TOPO]: [stairTop()], [O.JANELA]: [windowMold()],
  [O.ENTRADA_MINA]: [mine52()], [O.ESCADA]: [ladder()], [O.COGUMELO]: [shrooms()],
  [O.ALGAS]: [kelp(5, 1.5, 50), kelp(4, 2.4, 51), kelp(6, 1, 52)],
  [O.CORAL]: [0, 1, 2].map((v) => M((m, r) => { const c = [0xe05a90, 0xf08a50, 0xb060d0][v]; for (let i = 0; i < 7; i++) { const a = i * 0.9 + r(), L = 0.14 + r() * 0.3, h = 0.4 + r() * 0.6; m.cone(0, -0.05, 0, 0.1, 0.06, h, 5, mul(c, 0.8 + r() * 0.35), { lx: Math.cos(a) * L, lz: Math.sin(a) * L, glow: 0.35 }); m.rock(Math.cos(a) * L, h - 0.1, Math.sin(a) * L, 0.1, 0.16, 0.1, i, mul(c, 1.25), { glow: 0.7, n: 5, m: 2 }); } }, 55 + v)),
  [O.OSTRA]: [M((m) => { m.rock(0, -0.1, 0, 0.42, 0.34, 0.36, 7, 0x7c6e84); m.rock(0, 0.2, -0.12, 0.4, 0.26, 0.26, 9, 0xa898b0); m.rock(0, 0.14, 0.08, 0.09, 0.16, 0.09, 3, 0xfff4fa, { glow: 0.6 }); })],
  [O.BOLHAS]: [M((m) => { for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28; m.rock(Math.cos(a) * 0.34, -0.05, Math.sin(a) * 0.34, 0.17, 0.24, 0.17, i + 2, 0x5c6a5c); } m.cone(0, 0, 0, 0.26, 0.26, 0.04, 8, 0x081010); })],
  [O.CAIXOTE_NAUFRAGIO]: [crate(0x7c6a4c, 0x4c9068)],
  [O.COFRE_ANTIGO]: [M((m) => { const c = 0x54787a; m.box(0, 0, 0, 0.94, 0.5, 0.66, c); m.box(0, 0.52, 0, 0.98, 0.24, 0.7, mul(c, 1.2)); m.box(0, 0.76, 0, 0.98, 0.08, 0.5, mul(c, 1.3)); m.box(0, 0.48, 0, 1, 0.05, 0.72, 0xffd860, { glow: 0.5 }); for (const a of [-0.38, 0.38]) m.box(a, 0, 0, 0.09, 0.85, 0.74, 0xd8ac40, { glow: 0.12 }); for (const s of [-1, 1]) m.box(0, 0.36, s * 0.36, 0.2, 0.26, 0.04, 0xffe080, { glow: 0.9 }); })],
  [O.TABULETA]: [M((m, r) => { m.box(0, 0, 0, 0.7, 0.1, 0.4, 0x566c68); m.box(0, 0.1, 0, 0.56, 1, 0.14, 0x94aca6); for (const s of [-1, 1]) for (let i = 0; i < 6; i++) m.box((r() - 0.5) * 0.1, 0.28 + i * 0.12, s * 0.075, 0.26 + r() * 0.14, 0.035, 0.01, 0x9cf0e4, { glow: 0.9 }); }, 60)],
  [O.LUZ_APAGADA]: [lamp(false)], [O.LUZ_ACESA]: [lamp(true)],
  [O.ESTATUA]: [M((m) => { const c = 0x8ca4a0; m.box(0, 0, 0, 0.86, 0.2, 0.86, 0x5c706c); m.box(0, 0.2, 0, 0.5, 0.66, 0.42, c); m.box(0, 0.86, 0, 0.64, 0.2, 0.46, mul(c, 1.08)); m.box(0, 1.06, 0, 0.36, 0.36, 0.36, mul(c, 1.15)); for (const s of [-1, 1]) { m.box(s * 0.33, 0.36, 0.02, 0.15, 0.62, 0.3, mul(c, 0.9)); for (const q of [-0.085, 0.085]) m.box(q, 1.22, s * 0.185, 0.07, 0.05, 0.01, 0xffd060, { glow: 0.8 }); } })],
  [O.ALAVANCA]: [M((m) => { m.box(0, 0, 0, 0.5, 0.26, 0.36, 0x6c8480); m.box(0.1, 0.2, 0, 0.07, 0.72, 0.07, 0xa87840, { rz: -0.4 }); m.box(0.24, 0.84, 0, 0.16, 0.16, 0.16, 0xe05840, { glow: 0.3 }); })],
  ...Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7].map(i => [O.PILAR_PEIXE + i, [pillar(i % 4, i > 3)]])),
  [O.PORTA_MADEIRA]: [doorMold(false, false)], [O.PORTA_MADEIRA_ABERTA]: [doorMold(false, true)], [O.PORTA_METAL]: [doorMold(true, false)], [O.PORTA_METAL_ABERTA]: [doorMold(true, true)], [O.CERCA]: [fencePost],
};
// objetos que ficam encostados à parede mais próxima (em vez de rodados ao acaso)
export const AGAINST_WALL = new Set([O.ESTANTE, O.ARMARIO_MED, O.CAMA_VELHA, O.BANCADA, O.BANCADA_ARMAS, O.LABORATORIO, O.CAMA, O.BAU, O.FORJA]);
export const FREE_TURN = new Set([O.ARVORE, O.ARVORE_MORTA, O.ARBUSTO, O.ARBUSTO_BAGAS, O.ARBUSTO_VAZIO, O.ERVA_ALTA, O.ERVAS_MED, O.PEDRAS, O.ROCHA, O.CARVAO, O.FERRO, O.ENXOFRE, O.CRISTAL, O.COGUMELO, O.FOGUEIRA, O.FOGUEIRA_APAGADA, O.ALGAS, O.CORAL, O.OSTRA, O.BOLHAS]);

// blocos inteiros: [cor, altura, estilo]
export const BLOCKS = {
  [O.PAREDE_VELHA]: { c: 0xa89a82, s: 'velha' }, [O.PAREDE_BETAO]: { c: 0x8f8f8a, s: 'betao' }, [O.PAREDE_MADEIRA]: { c: 0x9a6a3a, s: 'tabua' },
  [O.PAREDE_PEDRA]: { c: 0x8e8e94, s: 'pedra' }, [O.PAREDE_METAL]: { c: 0x74858a, s: 'metal' }, [O.ROCHA_FUNDA]: { c: 0x4e4758, s: 'rocha' },
  [O.PAREDE_RUINA]: { c: 0x7e9892, s: 'pedra' }, [O.SELO]: { c: 0x9a8248, s: 'pedra' }, [O.CASCO]: { c: 0x66503c, s: 'tabua' },
};
export const DOORS = new Set([O.PORTA_MADEIRA, O.PORTA_METAL, O.PORTA_MADEIRA_ABERTA, O.PORTA_METAL_ABERTA, O.JANELA]); // e janelas: encaixam nas paredes da mesma maneira

// altura e raio que contam para a mira
export const AIM = OBJECTS.map((d) => d && d.id ? [0.95, 0.46] : [0, 0]);
for (const k of Object.keys(BLOCKS)) AIM[k] = [WALL_H, 0.5];
for (const k of DOORS) AIM[k] = [WALL_H, 0.5];
AIM[O.CARRO_AVARIADO] = [1.3, 0.7];
Object.assign(AIM, {
  [O.ARVORE]: [2.6, 0.3], [O.ARVORE_MORTA]: [2.6, 0.28], [O.ERVA_ALTA]: [0.75, 0.4], [O.PEDRAS]: [0.25, 0.4], [O.ERVAS_MED]: [0.45, 0.35], [O.ARBUSTO]: [0.5, 0.45], [O.ARBUSTO_BAGAS]: [0.55, 0.45], [O.ARBUSTO_VAZIO]: [0.5, 0.45],
  ...Object.fromEntries([0, 1, 2, 3].flatMap(i => [[O.TRIGO_1 + i * 3, [0.25, 0.42]], [O.TRIGO_1 + i * 3 + 1, [0.5, 0.44]], [O.TRIGO_1 + i * 3 + 2, [i === 1 || i === 3 ? 0.4 : 0.9, 0.46]]])), [O.MERCADOR]: [2.2, 0.5], [O.CAIXA_AEREA]: [1, 0.5], [O.VEDACAO]: [1.1, 0.3], [O.CANCELA]: [1.1, 0.48], [O.CANCELA_ABERTA]: [1.1, 0.48], [O.FOGUEIRA_APAGADA]: [0.35, 0.45],
  [O.ESTANTE]: [2, 0.5], [O.ARMARIO_MED]: [1.75, 0.46], [O.BOMBA_GAS]: [1.85, 0.4], [O.CORACAO]: [2.6, 0.7], [O.TOCHA]: [1.45, 0.16], [O.FOGUEIRA]: [0.5, 0.45], [O.ESPIGOES]: [0.55, 0.5], [O.ARAME]: [0.6, 0.5], [O.MINA]: [0.16, 0.3],
  [O.PURIFICADOR]: [2.1, 0.5], [O.HOLOFOTE]: [2.35, 0.34], [O.TORRE]: [1.25, 0.42], [O.FORJA]: [2, 0.48], [O.ENTRADA_MINA]: [1.1, 0.5], [O.ESCADA]: [2.7, 0.34], [O.ESCADA_CASA]: [2.4, 0.46], [O.ESCADA_TOPO]: [0.9, 0.46], [O.COGUMELO]: [0.4, 0.4], [O.CAMA]: [0.6, 0.5], [O.CAMA_VELHA]: [0.6, 0.5], [O.CULTIVO]: [0.55, 0.5], [O.PLACA]: [1.1, 0.28], [O.CARRO]: [1.15, 0.52], [O.TENDA]: [1.2, 0.5], [O.ALGAS]: [1.2, 0.3], [O.OSTRA]: [0.45, 0.4], [O.BOLHAS]: [0.3, 0.4], [O.TABULETA]: [1.15, 0.34], [O.ESTATUA]: [1.45, 0.46], [O.ALAVANCA]: [1, 0.34],
});
for (let i = 0; i < 8; i++) AIM[O.PILAR_PEIXE + i] = [1.55, 0.42]; AIM[O.LUZ_APAGADA] = AIM[O.LUZ_ACESA] = [1.25, 0.34];
export const TERRAIN_INDOOR = new Set([T.SOALHO, T.LADRILHO]);
