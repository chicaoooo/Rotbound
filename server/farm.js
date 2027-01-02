// Quintas: cavar, semear, regar, colher e criar animais.
import { O, OBJECTS, T, ANIMALS, PLAYER, TICK_RATE, isUnder } from '../shared/constants.js';
import { CROPS, CROP_OF, CROP_BY_SEED, SOIL, TILLABLE, DRY_TIME, LIVESTOCK, FEED, FED_TIME } from '../shared/crops.js';
import { collideMove } from '../shared/world.js';

const rand = Math.random, key = (x, y) => x + ',' + y, unkey = (k) => k.split(',').map(Number);

export class Farm {
  constructor(g) { this.g = g; this.wet = new Map(); this.crops = new Map(); } // "x,y" → segundos molhada / crescimento
  aim(p, r = PLAYER.reach + 0.4) { const x = Math.floor(p.input.ax), y = Math.floor(p.input.ay); return Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) <= r ? { x, y, t: this.g.world.getT(x, y), o: this.g.world.getO(x, y) } : null; }
  snd(s, x, y) { this.g.fx.push({ k: 'snd', s, x: x + 0.5, y: y + 0.5 }); }
  use(p, it, d) {
    const g = this.g; p.cd = d.cd || 0.35; const a = this.aim(p); if (!a) return;
    if (d.kind === 'hoe') {
      if (SOIL.has(a.t) && !a.o) return; if (a.o && CROP_OF.has(a.o)) return this.harvest(p, a.x, a.y);
      if (a.o && [O.ERVA_ALTA, O.ARBUSTO, O.CULTIVO].includes(a.o)) { g.hitObject(p, a.x, a.y, a.o, d); return; }
      if (a.o || !TILLABLE.has(a.t) || isUnder(a.y)) return g.notice(p, a.o ? 'Tira primeiro o que está em cima' : 'Aqui não dá para cultivar');
      if (g.world.rot.isRot(a.x, a.y)) return g.notice(p, 'A terra está podre'); g.setTerrain(a.x, a.y, g.weather.wet ? T.HORTA_MOLHADA : T.HORTA); if (g.weather.wet) this.wet.set(key(a.x, a.y), DRY_TIME);
      this.snd('dig', a.x, a.y); g.ev('till'); g.wear(p, it); return;
    }
    if (d.kind === 'seed') {
      const c = CROP_BY_SEED[it.id]; if (!SOIL.has(a.t)) return g.notice(p, 'Cava primeiro a terra com uma enxada'); if (a.o) return;
      g.setTile(a.x, a.y, c.o); this.crops.set(key(a.x, a.y), 0); g.consumeHeld(p); this.snd('plant', a.x, a.y); g.ev('plant', c.k); return;
    }
    if (d.kind === 'can') {
      if (a.t === T.AGUA || a.t === T.AGUA_FUNDA) { it.a = d.mag; p.invDirty = true; this.snd('splash', a.x, a.y); return; }
      if (!(it.a > 0)) return g.notice(p, 'O regador está vazio. Enche-o na água.'); let n = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (this.water(a.x + i, a.y + j)) n++; if (!n) return g.notice(p, 'Aponta para a terra cavada');
      it.a--; p.invDirty = true; this.snd('water', a.x, a.y); g.ev('water', null, n);
    }
  }
  water(x, y) { const t = this.g.world.getT(x, y); if (!SOIL.has(t)) return false; this.wet.set(key(x, y), DRY_TIME); if (t === T.HORTA) this.g.setTerrain(x, y, T.HORTA_MOLHADA); return true; }
  harvest(p, x, y) {
    const g = this.g, o = g.world.getO(x, y), q = CROP_OF.get(o); if (!q) return false; const [c, st] = q, k = key(x, y);
    const give = (id, n) => { if (n > 0) { g.addItem(p, id, n); g.toast(p, `+${n} ${g.items[id].name}`); g.ev('get', id, n); } };
    if (st < 2) { give(c.seed, 1); this.crops.delete(k); g.setTile(x, y, 0, 0); g.fx.push({ k: 'break', x: x + 0.5, y: y + 0.5, o }); return true; }
    give(c.out, c.n[0] + (rand() * (c.n[1] - c.n[0] + 1) | 0) + (rand() < 0.25 * g.sk(p, 'recoletor') ? 1 : 0)); give(c.seed, rand() < 0.75 ? 1 : 2); g.giveXP(p, 3); g.ev('harvest', c.out);
    g.fx.push({ k: 'break', x: x + 0.5, y: y + 0.5, o }); this.snd('pickup', x, y);
    if (c.again) { this.crops.set(k, c.time - c.again); g.setTile(x, y, c.o + 1); } else { this.crops.delete(k); g.setTile(x, y, 0, 0); } return true;
  }
  update(dt) {
    const g = this.g; for (const a of g.entities.values()) if (a.tame) this.tick(a, dt);
    if (g.tick % TICK_RATE) return; const rain = g.weather.wet;
    for (const [k, t] of this.wet) { const [x, y] = unkey(k); if (rain) { this.wet.set(k, DRY_TIME); continue; } if (t > 1) this.wet.set(k, t - 1); else { this.wet.delete(k); if (g.world.getT(x, y) === T.HORTA_MOLHADA) g.setTerrain(x, y, T.HORTA); } }
    for (const [k, v] of this.crops) {
      const [x, y] = unkey(k), q = CROP_OF.get(g.world.getO(x, y)); if (!q) { this.crops.delete(k); continue; } if (g.world.rot.isRot(x, y)) { if (rand() < 0.02) { this.crops.delete(k); g.setTile(x, y, 0, 0); } continue; }
      if (rain && g.world.getT(x, y) === T.HORTA) this.water(x, y); if (!this.wet.has(k) || q[1] === 2) continue; const c = q[0], n = v + 1, st = n >= c.time ? 2 : n >= c.time * 0.4 ? 1 : 0; this.crops.set(k, n); if (st !== q[1]) g.setTile(x, y, c.o + st);
    }
    if (rain && g.tick % 200 === 0) for (const k of this.soilNear()) this.water(...k);
  }
  *soilNear() { const g = this.g; for (const p of g.alivePlayers()) for (let j = -14; j <= 14; j++) for (let i = -14; i <= 14; i++) { const x = Math.floor(p.x) + i, y = Math.floor(p.y) + j; if (g.world.getT(x, y) === T.HORTA) yield [x, y]; } }

  // ---- animais
  animalAt(p, ax, ay) { let b = null, bd = 1.3; for (const a of this.g.entities.values()) if (LIVESTOCK[a.type] && !a.dead && Math.hypot(a.x - p.x, a.y - p.y) < 2.8) { const d = ax == null ? Math.hypot(a.x - p.x, a.y - p.y) - 1.2 : Math.hypot(a.x - ax, a.y - ay); if (d < bd) { bd = d; b = a; } } return b; }
  interact(p, a) {
    const g = this.g, L = LIVESTOCK[a.type], it = g.held(p);
    if (it && FEED.has(it.id)) {
      if (a.fed > FED_TIME * 0.6 && !a.baby && a.tame) { if (!a.love) { const o = [...g.entities.values()].find(b => b !== a && b.type === a.type && b.tame && !b.baby && b.love > 0 && Math.hypot(b.x - a.x, b.y - a.y) < 8); g.consumeHeld(p); a.love = 60; this.heart(a); if (o && this.count(a.type) < 12) { a.love = o.love = 0; a.rest = o.rest = 600; const b = this.make(a.type, (a.x + o.x) / 2, (a.y + o.y) / 2, { baby: 900 }); b.home = a.home; g.toast(p, `Nasceu: ${a.def.name}!`); g.ev('breed', a.type); } else g.toast(p, 'Alimenta outro da mesma espécie aqui perto'); } return; }
      g.consumeHeld(p); a.fed = FED_TIME; this.heart(a); this.snd('eat', a.x - 0.5, a.y - 0.5);
      if (!a.tame) { a.trust = (a.trust || 0) + 1; if (a.trust >= 2) { a.tame = 1; a.home = [a.x, a.y]; a.flee = 0; g.notice(p, `${a.def.name}: agora é da tua quinta. Fecha-a num cercado.`, 'good'); g.ev('tame', a.type); if (g.stats['tame:' + a.type] === 1) g.ev('tamekind', a.type); g.giveXP(p, 10); } else g.toast(p, 'Está a ganhar confiança…'); } return;
    }
    if (!a.tame) return g.notice(p, 'Dá-lhe trigo, cenouras ou ração para o domesticar'); if (a.baby) return g.toast(p, 'Ainda é uma cria'); if (!(a.fed > 0)) return g.notice(p, `${a.def.name}: tem fome. Dá-lhe trigo, cenouras ou ração.`);
    if (L.lay || !(a.ready)) return g.toast(p, L.lay ? 'Os ovos ficam no chão' : 'Ainda não está pronta'); a.ready = false; a.prod = 0; g.addItem(p, L.out, L.n); g.toast(p, `+${L.n} ${g.items[L.out].name}`); g.ev('get', L.out, L.n); this.snd('pickup', a.x, a.y);
  }
  heart(a) { this.g.fx.push({ k: 'heart', x: a.x, y: a.y }); }
  count(type) { let n = 0; for (const a of this.g.entities.values()) if (a.tame && a.type === type) n++; return n; }
  make(type, x, y, extra = {}) { return Object.assign(this.g.spawnAnimal(type, x, y), { tame: 1, home: [x, y], fed: FED_TIME, prod: 0 }, extra); }
  tick(a, dt) {
    if (!LIVESTOCK[a.type]) return; if (a.love > 0) a.love = Math.max(0, a.love - dt); if (a.baby > 0) { a.baby -= dt; if (a.baby <= 0) a.baby = 0; return; } if (!(a.fed > 0)) return; a.fed -= dt; const L = LIVESTOCK[a.type]; if (a.ready) return;
    a.prod = (a.prod || 0) + dt; if (a.prod < L.every) return; if (L.lay) { a.prod = 0; this.g.dropItem(a.x, a.y, this.g.newItem(L.out, 1), { keep: 1 }); this.snd('cluck', a.x, a.y); } else a.ready = true;
  }
  // segue quem lhe mostra comida; senão passeia perto de casa. Devolve a direção ou null.
  steer(a) {
    const g = this.g; for (const p of g.players.values()) { if (p.dead || p.downed) continue; const it = g.held(p), d = Math.hypot(p.x - a.x, p.y - a.y); if (it && FEED.has(it.id) && d < 9) { if (a.tame) a.home = [a.x, a.y]; return d > 1.5 ? [p.x - a.x, p.y - a.y, 0.55] : [0, 0, 0]; } }
    if (a.tame && Math.hypot(a.home[0] - a.x, a.home[1] - a.y) > 6) return [a.home[0] - a.x, a.home[1] - a.y, 0.4]; return null;
  }
  // gado abandonado aparece nos prados, de dia
  spawn(dt) {
    const g = this.g; this.herdT = (this.herdT ?? 20) - dt; if (this.herdT > 0) return; this.herdT = 45; if (g.phase !== 'dia') return; let n = 0; for (const e of g.entities.values()) if (LIVESTOCK[e.type] && !e.tame) n++; if (n >= 4) return;
    const pos = g.findSpawnPos(20, 34); if (!pos || isUnder(pos.y) || g.world.rot.isRot(Math.floor(pos.x), Math.floor(pos.y)) || !TILLABLE.has(g.world.getT(Math.floor(pos.x), Math.floor(pos.y)))) return; const r = rand(), t = r < 0.45 ? 'galinha' : r < 0.75 ? 'ovelha' : 'vaca';
    for (let i = 0; i < 2; i++) g.spawnAnimal(t, pos.x + i * 0.8, pos.y);
  }
  state() { return { wet: [...this.wet], crops: [...this.crops], herd: [...this.g.entities.values()].filter(a => a.tame && LIVESTOCK[a.type]).map(a => ({ type: a.type, x: a.x, y: a.y, hp: a.hp, home: a.home, fed: a.fed, prod: a.prod || 0, ready: a.ready, baby: a.baby, love: 0 })) }; }
  load(d) { if (!d) return; this.wet = new Map(d.wet || []); this.crops = new Map(d.crops || []); for (const { type, x, y, hp, ...e } of d.herd || []) if (ANIMALS[type]) { const a = this.make(type, x, y, e); a.hp = hp; } }
}
