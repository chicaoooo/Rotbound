// Andares das casas: subir e descer, zombies nas escadas, construir em cima e vida nos andares.
import { CHUNK, CHUNKS, WORLD, O, OBJECTS, T, TERRAIN, PLAYER, layerOf, isUp, levelOf, relY } from '../shared/constants.js';
import { chunkKey } from '../shared/world.js';

const rand = Math.random, key = (x, y) => x + ',' + y, NEAR4 = [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
const NAMES = ['rés do chão', '1.º andar', '2.º andar'];

export class Floors {
  constructor(g) { this.g = g; }
  above(y) { const l = layerOf(y); return l === 0 ? y + WORLD * 3 : l === 3 ? y + WORLD : null; }
  below(y) { const l = layerOf(y); return l === 3 ? y - WORLD * 3 : l === 4 ? y - WORLD : null; }
  other(st, x, y) { return OBJECTS[this.g.world.getO(x, y)].stair > 0 ? this.above(y) : this.below(y); }
  load(x, y) { this.g.world.ensure((x / CHUNK) | 0, (y / CHUNK) | 0); }
  // bloco livre ao lado de uma escada
  landing(x, y, from) { const w = this.g.world, L = NEAR4.filter(([i, j]) => !w.solid(x + i, y + j)); if (!L.length) return null; if (from) L.sort((a, b) => Math.hypot(x + a[0] + 0.5 - from.x, y + a[1] + 0.5 - from.y) - Math.hypot(x + b[0] + 0.5 - from.x, y + b[1] + 0.5 - from.y)); return [x + L[0][0] + 0.5, y + L[0][1] + 0.5]; }
  use(p, x, y) {
    const g = this.g, ty = this.other(null, x, y); if (ty == null) return; this.load(x, ty); if (!OBJECTS[g.world.getO(x, ty)].stair) return g.notice(p, 'A escada não dá para lado nenhum');
    const s = this.landing(x, ty, { x: p.x, y: p.y + ty - y }); if (!s) return g.notice(p, 'A saída está tapada'); this.move(p, s[0], s[1]); g.fx.push({ k: 'snd', s: 'step_madeira', x: p.x, y: p.y }); if (isUp(p.y)) { g.ev('visit', 'andar'); this.wake(p, x, ty); }
  }
  move(p, x, y) {
    const g = this.g; if (p.openChest) { p.openChest = null; p.send({ t: 'chestClose' }); } g.trades.cancel(p); p.fishing = null;
    p.x = x; p.y = y; p.z = p.vz = p.kx = p.ky = p.mvx = p.mvy = 0; p.dodgeT = 0; p.lying = false; g.ffDirty = true; p.anchorT = 0; p.send({ t: 'pass', to: layerOf(y), text: NAMES[levelOf(layerOf(y))] });
  }
  // a primeira visita acorda quem lá estiver
  wake(p, x, y) {
    const g = this.g, k = key(x, y), m = g.meta.get(k) || {}; if (m.seen || m.owner) return; m.seen = 1; g.meta.set(k, m); g.world.chunkAt(x, y).modified = true;
    const L = []; for (let j = -14; j <= 14; j++) for (let i = -14; i <= 14; i++) { const d = Math.hypot(i, j); if (d > 4 && d < 15 && !g.world.solid(x + i, y + j)) L.push([x + i + 0.5, y + j + 0.5]); }
    for (let n = Math.round((1 + rand() * 2.5) * g.D.count); n > 0 && L.length; n--) { const [a, b] = L.splice((rand() * L.length) | 0, 1)[0]; g.spawnZombie(g.night > 4 && rand() < 0.2 ? 'corredor' : 'errante', a, b); }
  }
  // saltar de um andar: só para um bloco vazio e com a rua livre por baixo
  jump(p, ax, ay) {
    const g = this.g, w = g.world, tx = Math.floor(ax), ty = Math.floor(ay); if (!isUp(p.y) || w.getT(tx, ty) !== T.VAZIO || w.getO(tx, ty) || Math.hypot(tx + 0.5 - p.x, ty + 0.5 - p.y) > 2.2) return false;
    for (let t = 0.3; t < 1; t += 0.1) { const x = Math.floor(p.x + (tx + 0.5 - p.x) * t), y = Math.floor(p.y + (ty + 0.5 - p.y) * t); if (OBJECTS[w.getO(x, y)].solid) return false; }
    const l = levelOf(layerOf(p.y)), gy = relY(ty, 1); this.load(tx, gy); if (w.solid(tx, gy)) { g.notice(p, 'Lá em baixo não há onde cair'); return true; }
    this.move(p, tx + 0.5, gy + 0.5); g.hurtPlayer(p, l * 14, null); g.fx.push({ k: 'snd', s: 'thud', x: p.x, y: p.y }); return true;
  }
  // ---- perseguição: um sítio na camada do zombie que leva ao jogador
  stairFrom(x, y, dir) { return this.g.findNear(x, y, 18, (o) => o.stair === dir); }
  anchor(p) { // escada da rua que dá para o andar do jogador
    const g = this.g; if (!isUp(p.y)) return p; if (p.anchorT > g.tick && p.anchor) return p.anchor; p.anchorT = g.tick + 20; let x = p.x, y = p.y;
    for (let n = 0; n < 2 && isUp(y); n++) { const s = this.stairFrom(x, y, -1); if (!s) break; x = s.x + 0.5; y = this.below(s.y) + 0.5; } p.anchor = isUp(y) ? { x: p.x, y: relY(p.y, 1), none: 1 } : { x, y }; return p.anchor;
  }
  goal(z, p) { // alvo substituto quando estão em andares diferentes
    const a = layerOf(z.y), b = layerOf(p.y); if (a === b) return null; let s;
    if (!a) { const q = this.anchor(p); s = { x: q.x, y: q.y, none: q.none }; }
    else { if (!(z.stT > this.g.tick)) { z.stT = this.g.tick + 30; const f = this.stairFrom(z.x, z.y, b > a ? 1 : -1); z.stair = f && { x: f.x + 0.5, y: f.y + 0.5 }; } s = z.stair || { x: z.x, y: z.y, none: 1 }; }
    return { id: p.id, armor: p.armor, skills: p.skills, x: s.x, y: s.y, none: s.none, climb: 1 };
  }
  climb(z, s) {
    const g = this.g, x = Math.floor(s.x), y = Math.floor(s.y); if (s.none) return; const ty = this.other(null, x, y); if (ty == null) return; this.load(x, ty); z.cd = 1.3; z.atk = 1;
    const l = this.landing(x, ty); if (l) { z.x = l[0] + (rand() - 0.5) * 0.2; z.y = l[1] + (rand() - 0.5) * 0.2; z.kx = z.ky = 0; z.route = null; z.stT = 0; g.fx.push({ k: 'snd', s: 'step_madeira', x: z.x, y: z.y }); return; }
    for (const [i, j] of NEAR4) if (OBJECTS[g.world.getO(x + i, ty + j)].built) { g.damageTile(x + i, ty + j, z.def.wBreak * 1.3); return; } // saída tapada: força a passagem
  }
  next(z, t) { // próximo bloco do caminho dentro do andar
    const g = this.g; if (!z.route || z.route.t <= g.tick || Math.hypot(z.route.x - t.x, z.route.y - t.y) > 1.5) z.route = { x: t.x, y: t.y, t: g.tick + 20, l: g.people.path(z, t.x, t.y, 1.5) }; const l = z.route.l; if (!l) return null; while (l.length && Math.hypot(l[0][0] - z.x, l[0][1] - z.y) < 0.3) l.shift(); return l.length ? { x: Math.floor(l[0][0]), y: Math.floor(l[0][1]) } : null;
  }

  // ---- construir em cima
  raise(x, y, t) { // põe chão num bloco vazio; o chunk pode nunca ter sido enviado
    const g = this.g; this.load(x, y); if (g.world.getT(x, y) !== T.VAZIO) return; const c = g.world.chunkAt(x, y), k = chunkKey(c.cx, c.cy); if (!c.up) { c.up = true; for (const p of g.players.values()) p.sentChunks.delete(k); } g.setTerrain(x, y, t); g.ffDirty = true;
  }
  placed(x, y, o) { if (o !== O.ESCADA_CASA) return; const ty = this.above(y); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) this.raise(x + i, ty + j, T.SOALHO); if (!this.g.world.getO(x, ty)) this.g.setTile(x, ty, O.ESCADA_TOPO); this.g.meta.set(key(x, ty), { owner: 1 }); }
  removed(x, y) { const ty = this.above(y); if (ty == null) return; this.load(x, ty); if (this.g.world.getO(x, ty) === O.ESCADA_TOPO) this.g.setTile(x, ty, 0, 0); }
  floor(p, x, y) {
    const g = this.g, w = g.world; if (Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) > PLAYER.placeReach || layerOf(y) !== layerOf(p.y)) return; if (!isUp(y)) return g.notice(p, 'O soalho serve para aumentar os andares de cima. Faz primeiro uma escada.');
    if (w.getT(x, y) !== T.VAZIO || ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => w.getT(x + i, y + j) !== T.VAZIO)) return; this.raise(x, y, T.SOALHO); g.consumeHeld(p); g.fx.push({ k: 'snd', s: 'place', x, y }); g.ev('place', 'soalho');
  }
}
