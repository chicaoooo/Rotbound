// Carros: medidas, condução (igual no anfitrião e no cliente, para se poder prever) e colisões.
import { O, T, TERRAIN, PLAYER, WORLD } from './constants.js';

export const CAR = { id: 33, L: 1.72, W: 0.8, H: 1.5, road: 14, off: 9, back: 4.5, tank: 100, can: 25, burn: 0.045, hp: 300, seats: 4, trunk: 24 };
// lugares em relação ao centro: [para a frente, para a direita]
export const SEATS = [[-0.12, -0.36], [-0.12, 0.36], [-0.92, -0.36], [-0.92, 0.36]];
const R = 0.66, S = [-1, 0, 1], BIG = new Set([T.ASFALTO, T.LADRILHO, T.SOALHO]);

// quantos blocos sólidos o carro está a pisar
const wreckBy = (w, i, j) => w.getO(i + 1, j) === O.CARRO_AVARIADO || w.getO(i - 1, j) === O.CARRO_AVARIADO || w.getO(i, j + 1) === O.CARRO_AVARIADO || w.getO(i, j - 1) === O.CARRO_AVARIADO; // é mais comprido do que um bloco
export function carHits(w, x, y, a, out, id) {
  let n = 0; const c = Math.cos(a), s = Math.sin(a);
  for (const k of S) { const px = x + c * k, py = y + s * k; for (let j = Math.floor(py - R); j <= Math.floor(py + R); j++) for (let i = Math.floor(px - R); i <= Math.floor(px + R); i++) if (w.solid(i, j) || wreckBy(w, i, j)) { n++; if (out) out.push([i, j]); } }
  for (const q of w.cars || []) if (q.id !== id && Math.abs(q.x - x) < 4 && Math.abs(q.y - y) < 4) for (const k of S) for (const m of S) if (Math.hypot(x + c * k - q.x - Math.cos(q.a) * m, y + s * k - q.y - Math.sin(q.a) * m) < R * 2) n++; // outros carros
  return n;
}
// ponto (x, y) visto do carro: [à frente, à direita]
export function carLocal(c, x, y) { const dx = x - c.x, dy = y - c.y, k = Math.cos(c.a), s = Math.sin(c.a); return [dx * k + dy * s, -dx * s + dy * k]; }
export function carDist(c, x, y) { const [f, r] = carLocal(c, x, y); return Math.hypot(Math.max(0, Math.abs(f) - CAR.L), Math.max(0, Math.abs(r) - CAR.W)); }
export const atTrunk = (c, x, y) => { const [f, r] = carLocal(c, x, y); return f < -CAR.L && Math.abs(r) < 1; };
// rumo de um carro avariado: ao comprido para onde houver espaço
export const wreckAngle = (w, x, y) => w.solid(x, y - 1) || w.solid(x, y + 1) ? 0 : Math.PI / 2;

// inp.my: acelerar (-1) ou travar/recuar (1); inp.mx: volante; inp.jump: travão de mão
export function stepCar(p, inp, w, dt) {
  const c = p.car, res = { ran: false, dodged: false, moved: false, jumped: false, landed: false, drive: true }; p.z = p.vz = p.kx = p.ky = p.mvx = p.mvy = 0; p.dodgeT = 0; if (c.s) { p.x += Math.cos(c.a) * c.v * dt; p.y += Math.sin(c.a) * c.v * dt; return res; } // à boleia
  const t = c.f > 0 && c.h > 0 ? Math.max(-1, Math.min(1, -(inp.my || 0))) : 0, st = Math.max(-1, Math.min(1, inp.mx || 0)), g = w.getT(Math.floor(p.x), Math.floor(p.y)), top = (BIG.has(g) ? CAR.road : CAR.off) * (TERRAIN[g]?.slow || 1);
  let v = c.v; const s0 = Math.sign(v), stop = (k) => { v -= s0 * Math.min(Math.abs(v), k * dt); };
  if (inp.jump) stop(17); else if (t > 0) { if (v < 0) stop(16); else if (v < top) v = Math.min(top, v + 7.5 * t * (1.15 - v / top) * dt); } else if (t < 0) { if (v > 0.2) stop(14); else v = Math.max(-CAR.back, v + 5 * t * dt); } else stop(1.2 + Math.abs(v) * 0.3);
  if (v > top) v = Math.max(top, v - 7 * dt); if (Math.abs(v) < 0.02) v = 0;
  const now = carHits(w, p.x, p.y, c.a, null, c.id), ok = (x, y, a) => { const n = carHits(w, x, y, a, null, c.id); return !n || n <= now && Math.abs(v) < 2; }; if (now) v = Math.max(-1.5, Math.min(1.5, v));
  if (st && v) { const a = c.a + st * Math.max(-1.9, Math.min(1.9, v * 0.42)) * (Math.abs(v) > 9 ? 0.72 : 1) * (inp.jump ? 1.35 : 1) * dt; if (ok(p.x, p.y, a)) c.a = Math.atan2(Math.sin(a), Math.cos(a)); }
  if (v) {
    const dx = Math.cos(c.a) * v * dt, dy = Math.sin(c.a) * v * dt, nx = Math.max(3, Math.min(WORLD - 3, p.x + dx)), ny = Math.max(3, Math.min(WORLD - 3, p.y + dy)); res.moved = true;
    if (ok(nx, ny, c.a)) { p.x = nx; p.y = ny; }
    else {
      res.hit = []; carHits(w, nx, ny, c.a, res.hit, c.id); const sx = Math.abs(dx) > Math.abs(dy) ? [[nx, p.y, Math.abs(dy)], [p.x, ny, Math.abs(dx)]] : [[p.x, ny, Math.abs(dx)], [nx, p.y, Math.abs(dy)]], q = sx.find(([x, y, l]) => l < Math.abs(v) * dt * 0.75 && ok(x, y, c.a));
      if (q) { p.x = q[0]; p.y = q[1]; res.crash = Math.abs(v) * 0.15; v *= 0.9; } else { res.crash = Math.abs(v); v *= -0.22; }
    }
  }
  c.v = v; return res;
}
// quem anda a pé não atravessa os carros
export function carPush(p, w, move) {
  const fix = (c) => { const [f, r] = carLocal(c, p.x, p.y), L = CAR.L + PLAYER.r, W = CAR.W + PLAYER.r; if (Math.abs(f) >= L || Math.abs(r) >= W) return; const k = Math.cos(c.a), s = Math.sin(c.a); let df = 0, dr = 0; if (L - Math.abs(f) < W - Math.abs(r)) df = Math.sign(f || 1) * (L - Math.abs(f)); else dr = Math.sign(r || 1) * (W - Math.abs(r)); move(w, p, df * k - dr * s, df * s + dr * k, PLAYER.r); };
  for (const c of w.cars || []) if (Math.abs(c.x - p.x) < 4 && Math.abs(c.y - p.y) < 4) fix(c);
  const x = Math.floor(p.x), y = Math.floor(p.y); for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (w.getO(x + i, y + j) === O.CARRO_AVARIADO) fix({ x: x + i + 0.5, y: y + j + 0.5, a: wreckAngle(w, x + i, y + j) });
}
