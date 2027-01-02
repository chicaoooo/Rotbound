// Carros: reparar, entrar e sair, conduzir, atropelar, combustível, bagageira e gravação.
import { O, OBJECTS, PLAYER, TICK_RATE, layerOf } from '../shared/constants.js';
import { collideMove } from '../shared/world.js';
import { CAR, carHits, carLocal, carDist, atTrunk, wreckAngle } from '../shared/car.js';

const rand = Math.random, box = (c) => 'carro,' + c.id, DEF = { id: CAR.id };

export class Cars {
  constructor(g) { this.g = g; g.world.cars = []; }
  *all() { for (const c of this.g.entities.values()) if (c.kind === 'c') yield c; }
  // a lista que trava quem anda a pé: o rumo vai com a precisão que o cliente recebe
  list() { this.g.world.cars = [...this.all()].map(c => ({ id: c.id, x: Math.fround(c.x), y: Math.fround(c.y), a: (Math.round((c.a + Math.PI) / (2 * Math.PI) * 255) & 255) / 255 * Math.PI * 2 - Math.PI })); }
  make(x, y, a, o = {}) { const g = this.g, c = { id: g.nextId++, kind: 'c', type: 'carro', def: DEF, x, y, a, v: 0, f: 30, h: CAR.hp, r: 1.2, hp: 1, maxHp: 1, seats: new Array(CAR.seats).fill(null), ...o }; g.entities.set(c.id, c); this.hp(c, 0); this.list(); return c; }
  // sítio livre para o carro, o mais perto possível
  spot(x, y, a0) { const g = this.g; for (let r = 0; r <= 4; r += 0.5) for (let i = 0; i < (r ? 12 : 1); i++) for (const a of [a0, a0 + Math.PI / 2, a0 + Math.PI / 4, a0 - Math.PI / 4]) { const X = x + Math.cos(i * 0.5236) * r, Y = y + Math.sin(i * 0.5236) * r; if (!carHits(g.world, X, Y, a) && ![...this.all()].some(c => Math.hypot(c.x - X, c.y - Y) < 3)) return [X, Y, a]; } return null; }
  hp(c, n) { c.h = Math.max(0, Math.min(CAR.hp, c.h + n)); c.hp = c.h / CAR.hp; this.sync(c); }
  riders(c) { return c.seats.map(id => id && this.g.players.get(id)).filter(Boolean); }
  sync(c) { for (const q of this.riders(c)) if (q.car) { q.car.h = c.h; q.car.f = c.f; q.car.v = c.v; q.car.a = c.a; q.x = c.x; q.y = c.y; } }
  snd(c, s, shake) { this.g.fx.push({ k: 'snd', s, x: c.x, y: c.y, ...(shake ? { shake } : {}) }); }

  // ---- o que a tecla de interagir faz
  at(p, ax, ay) { let b = null, bd = 1.1; for (const c of this.all()) { if (layerOf(c.y) !== layerOf(p.y)) continue; const d = carDist(c, p.x, p.y); if (d < bd && (ax == null || carDist(c, ax, ay) < 0.5)) { bd = d; b = c; } } return b; }
  interact(p, c) {
    const g = this.g, it = g.held(p);
    if (it?.id === 'combustivel') { if (c.f > CAR.tank - 5) return g.toast(p, 'O depósito está cheio'); g.consumeHeld(p); c.f = Math.min(CAR.tank, c.f + CAR.can); this.snd(c, 'water'); g.toast(p, `Depósito: ${Math.round(c.f)}%`); return this.sync(c); }
    if (it?.id === 'sucata' && c.h < CAR.hp) { if (c.h <= 0) { if (g.count(p, 'componente') < 1) return g.notice(p, 'O motor morreu. Precisas também de 1 Componente eletrónico.'); g.remove(p, 'componente', 1); } if (g.count(p, 'sucata') < 2) return g.notice(p, 'Precisas de 2 Sucatas'); g.remove(p, 'sucata', 2); this.hp(c, CAR.hp * 0.2); this.snd(c, 'craft'); return g.toast(p, `Carro: ${Math.round(c.h / CAR.hp * 100)}%`); }
    if (atTrunk(c, p.x, p.y)) { const k = box(c); let m = g.meta.get(k); if (!m) g.meta.set(k, m = { chest: new Array(CAR.trunk).fill(null) }); p.openChest = k; this.snd(c, 'door'); return p.send({ t: 'chest', k, slots: m.chest, lock: null, title: 'Bagageira' }); }
    this.enter(p, c);
  }
  enter(p, c) {
    const g = this.g, i = c.seats.findIndex(s => !s || !g.players.has(s)); if (i < 0) return g.notice(p, 'O carro está cheio'); if (Math.abs(c.v) > 3) return;
    if (p.openChest) { p.openChest = null; p.send({ t: 'chestClose' }); } p.fishing = null; p.build = false; c.seats[i] = p.id; p.car = { id: c.id, s: i, a: c.a, v: c.v, f: c.f, h: c.h }; p.inputs.length = 0; this.sync(c); this.snd(c, 'cardoor'); g.ev('visit', 'carro');
    if (!i) { if (c.h <= 0) g.notice(p, 'O motor morreu. Repara-o com sucata na mão.', 'warn'); else if (c.f <= 0) g.notice(p, 'Sem combustível. Sai e abastece com combustível na mão.', 'warn'); else this.snd(c, 'carstart'); }
  }
  // kick: sai à força (morte, desligou-se, teletransporte)
  leave(p, kick) {
    const g = this.g, c = p.car && g.entities.get(p.car.id); if (!p.car) return true; if (c && !kick && Math.abs(c.v) > 4) { g.toast(p, 'Trava primeiro'); return false; }
    const i = p.car.s; p.car = null; if (!c) return true; c.seats[i] = null; if (!i) c.v = 0; const k = Math.cos(c.a), s = Math.sin(c.a), side = i % 2 ? 1 : -1, W = CAR.W + PLAYER.r + 0.12, L = CAR.L + PLAYER.r + 0.12;
    const q = [[0, side * W], [-1, side * W], [1, side * W], [0, -side * W], [-1, -side * W], [-L, 0], [L, 0]].map(([f, r]) => [c.x + f * k - r * s, c.y + f * s + r * k]).find(([x, y]) => { for (const a of [-PLAYER.r, PLAYER.r]) for (const b of [-PLAYER.r, PLAYER.r]) if (g.world.solid(Math.floor(x + a), Math.floor(y + b))) return false; return true; });
    if (q) [p.x, p.y] = q; else g.unstick(p); p.kx = p.ky = p.mvx = p.mvy = 0; p.inputs.length = 0; this.snd(c, 'cardoor'); return true;
  }
  repair(p, x, y) {
    const g = this.g; if (g.count(p, 'componente') < 4 || g.count(p, 'combustivel') < 1) return g.notice(p, `Para o pôr a andar: 4 Componentes eletrónicos (tens ${g.count(p, 'componente')}) e 1 Combustível (tens ${g.count(p, 'combustivel')}).`);
    const a = wreckAngle(g.world, x, y), h = g.world.getH(x, y); g.setTile(x, y, 0, 0); const s = this.spot(x + 0.5, y + 0.5, a); if (!s) { g.setTile(x, y, O.CARRO_AVARIADO, h); return g.notice(p, 'Não há espaço à volta. Tira primeiro o que está a tapar o carro.'); }
    g.remove(p, 'componente', 4); g.remove(p, 'combustivel', 1); const c = this.make(...s, { f: CAR.can + 5, h: CAR.hp * 0.6 }); this.snd(c, 'craft'); this.snd(c, 'carstart'); g.notice(p, 'O motor pegou! Entra pela porta. A bagageira abre-se por trás.', 'good'); g.giveXP(p, 80); g.ev('car');
  }
  horn(p) { const c = this.g.entities.get(p.car.id); if (!c || c.hornT > this.g.tick) return; c.hornT = this.g.tick + 12; this.snd(c, 'horn'); this.g.makeNoise(c.x, c.y, 35); }

  // ---- condução
  moved(p, r, dt) {
    const g = this.g, c = g.entities.get(p.car.id); if (!c) return; if (p.car.s) { p.x = c.x; p.y = c.y; return; } const b = p.car.v; c.x = p.x; c.y = p.y; c.a = p.car.a; c.v = b;
    if (r.moved && c.f > 0) { c.f = Math.max(0, c.f - Math.abs(b) * dt * CAR.burn); g.stats['drive:*'] = (g.stats['drive:*'] || 0) + Math.abs(b) * dt; if (c.f <= 0) g.notice(p, 'Acabou o combustível.', 'warn'); else if (c.f < 12 && !c.low) { c.low = 1; g.notice(p, 'O depósito está quase vazio.', 'warn'); } if (c.f > 15) c.low = 0; }
    if (r.crash > 2.5) { // bater: parte o que for fraco e estraga o carro
      this.snd(c, 'crash', 0.004 + r.crash * 0.0008); g.makeNoise(c.x, c.y, 18); for (const [x, y] of r.hit || []) { const o = OBJECTS[g.world.getO(x, y)]; if (o.hp && !o.noDig && (o.built || o.hp <= 160) && !o.chest && !o.wreck) g.damageTile(x, y, r.crash * r.crash * 1.3); }
      if (r.crash > 5) { this.hp(c, -(r.crash - 4) * 4); if (r.crash > 11) for (const q of this.riders(c)) g.hurtPlayer(q, (r.crash - 10) * 2, null); }
    }
    for (const z of g.queryEnts(c.x, c.y, 3.4)) this.run(c, z, p); this.sync(c); p.car.v = c.v;
  }
  run(c, z, p) { // atropelar
    const g = this.g; if (z.dead || layerOf(z.y) !== layerOf(c.y)) return; const [f, r] = carLocal(c, z.x, z.y), L = CAR.L + z.r, W = CAR.W + z.r; if (Math.abs(f) >= L || Math.abs(r) >= W) return; const v = Math.abs(c.v), k = Math.cos(c.a), s = Math.sin(c.a);
    if (v > 3 && f * c.v > 0 && !(z.ranT > g.tick)) { const heavy = z.def.boss || z.type === 'brutamontes'; z.ranT = g.tick + 10; this.snd(c, 'runover', 0.003); const side = Math.sign(r || 1) * 2.5; g.hurtEnt(z, v * 9, p, k * c.v * 0.9 - s * side, s * c.v * 0.9 + k * side); this.hp(c, -(heavy ? 22 : v * 0.3)); c.v *= heavy ? 0.35 : 0.94; if (z.dead || z.hp <= 0) { if (z.kind === 'z') g.ev('runover'); return; } }
    if (L - Math.abs(f) < W - Math.abs(r)) { const d = Math.sign(f) * (L - Math.abs(f)); collideMove(g.world, z, d * k, d * s, z.r); } else { const d = Math.sign(r || 1) * (W - Math.abs(r)); collideMove(g.world, z, -d * s, d * k, z.r); }
  }
  // a chapa aguenta as pancadas dos zombies enquanto o carro não estiver desfeito
  shield(p, dmg) { const g = this.g, c = g.entities.get(p.car.id); if (!c || c.h <= 0) return false; this.hp(c, -dmg * 0.7); this.snd(c, 'thud'); if (c.h <= 0) { this.snd(c, 'hiss'); for (const q of this.riders(c)) g.notice(q, 'O carro está desfeito! Sai daí.', 'bad'); } return true; }
  blast(x, y, r, dmg) { for (const c of this.all()) { const d = Math.hypot(c.x - x, c.y - y); if (d < r + 1) this.hp(c, -dmg * (1 - d / (r + 2))); } }
  tick(c, dt) {
    const g = this.g, L = this.riders(c); for (let i = 0; i < c.seats.length; i++) if (c.seats[i] && !(g.players.get(c.seats[i])?.car?.id === c.id)) { c.seats[i] = null; if (!i) c.v = 0; }
    c.atk = !!c.seats[0] && c.f > 0 && c.h > 0; for (const q of L) { q.x = c.x; q.y = c.y; if (q.downed || q.dead) this.leave(q, true); }
    if (c.atk && g.tick % TICK_RATE === c.id % TICK_RATE) g.makeNoise(c.x, c.y, 7 + Math.abs(c.v) * 1.1);
    const np = g.nearestPlayer(c.x, c.y); if (!np || np.d > 60) return; for (const z of g.queryEnts(c.x, c.y, 3.4)) this.run(c, z, g.players.get(c.seats[0]) || null); this.sync(c);
    for (const e of g.people.all()) if (!e.ride && Math.abs(e.x - c.x) < 3.4 && Math.abs(e.y - c.y) < 3.4) { const v = c.v; c.v = 0; this.run(c, e, null); c.v = v; } // os amigos desviam-se
  }
  near(k, p) { const c = this.g.entities.get(+k.slice(6)); return !!c && carDist(c, p.x, p.y) < 1.6; }
  state() { return [...this.all()].map(({ id, x, y, a, f, h }) => ({ id, x, y, a, f, h })); }
  restore(l) { for (const { x, y, a, ...o } of l || []) { this.make(x, y, a, o); this.g.nextId = Math.max(this.g.nextId, o.id + 1); } }
}
