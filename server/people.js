// Sobreviventes recrutados e o cão: caminhos, combate, ofícios, fome e gravação.
import { O, OBJECTS, T, TERRAIN, ANIMALS, DAY_LENGTH, TICK_RATE, layerOf, isSea, isUnder } from '../shared/constants.js';
import { collideMove, lineOfSight } from '../shared/world.js';
import { carDist } from '../shared/car.js';
import { CROP_OF, SOIL, LIVESTOCK, FEED, FED_TIME, CROP_BY_SEED } from '../shared/crops.js';
import { JOBS, MAX_PEOPLE, MEAT, NAMES, DOG_NAMES, DIGS } from '../shared/people.js';

const rand = Math.random, key = (x, y) => x + ',' + y, unkey = (k) => k.split(',').map(Number), dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const pickOne = (l) => l[(rand() * l.length) | 0], DOWN = 75, WAKE = 60;
const GROW = new Map([[O.ARVORE, 600], [O.PEDRAS, 700], [O.ARBUSTO_BAGAS, 240]]); // o que se recolhe e quanto demora a voltar
const DIR = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class People {
  constructor(g) { this.g = g; this.last = ''; this.strayT = 150; }
  *all() { for (const e of this.g.entities.values()) if (e.kind === 'n' && !e.dead) yield e; }
  team() { return [...this.all()].filter(e => e.type === 'sobrevivente' && e.tame); }
  dogs() { return [...this.all()].filter(e => e.type === 'cao'); }
  make(type, x, y, extra = {}) {
    const g = this.g, def = ANIMALS[type], used = new Set([...this.all()].map(e => e.name)), names = (type === 'cao' ? DOG_NAMES : NAMES).filter(n => !used.has(n));
    const e = { id: g.nextId++, kind: 'n', type, def, x, y, hp: def.hp, maxHp: def.hp, r: def.r, kx: 0, ky: 0, stun: 0, flash: 0, cd: 0, a: 0, atk: 0, armor: [], skills: {}, name: pickOne(names.length ? names : ['Alguém']), look: (rand() * 8) | 0, job: type === 'cao' ? 'seguir' : 'espera', food: 70, home: [x, y], hit: -1e9, bag: {}, skip: new Set(), t: rand() * 2, ...extra };
    g.entities.set(e.id, e); return e;
  }
  // ---- informação para os clientes
  info(e) { return { id: e.id, n: e.name, k: e.type === 'cao' ? 1 : 0, j: e.tame ? e.job : 'espera', l: e.look, hp: Math.round(Math.max(0, e.hp) / e.maxHp * 100), f: Math.round(e.food), dn: e.dn > 0 ? Math.ceil(e.dn / 5) * 5 : 0, w: e.weapon?.id, own: e.lead, ...(e.dn > 0 && e.tame ? { x: Math.round(e.x), y: Math.round(e.y) } : {}) }; }
  list() { return [...this.all()].map(e => this.info(e)); }
  sync() { const l = this.list(), s = JSON.stringify(l); if (s !== this.last) { this.last = s; this.g.broadcast({ t: 'npcs', l }); } }

  // ---- caminhos
  door(x, y) { const o = OBJECTS[this.g.world.getO(x, y)]; return o.door && !o.open; }
  free(x, y) { const w = this.g.world, o = OBJECTS[w.getO(x, y)]; if (o.trap || o.mine || TERRAIN[w.getT(x, y)].solid || w.getT(x, y) === T.AGUA_FUNDA) return false; return !w.solid(x, y) || this.door(x, y); }
  clear(a, x, y) { // linha direta com a largura do corpo
    const d = Math.hypot(x - a.x, y - a.y); if (d < 0.05) return true; const nx = -(y - a.y) / d * 0.3, ny = (x - a.x) / d * 0.3, n = Math.ceil(d * 3);
    for (let i = 1; i <= n; i++) for (const s of [-1, 0, 1]) { const q = i / n, cx = Math.floor(a.x + (x - a.x) * q + nx * s), cy = Math.floor(a.y + (y - a.y) * q + ny * s); if (!this.free(cx, cy) || this.door(cx, cy)) return false; } return true;
  }
  path(e, gx, gy, stop) { // procura em largura, limitada
    const sx = Math.floor(e.x), sy = Math.floor(e.y), from = new Map([[key(sx, sy), null]]), q = [[sx, sy]]; let end = null;
    for (let i = 0; i < q.length && i < 3200; i++) {
      const [x, y] = q[i]; if (Math.hypot(x + 0.5 - gx, y + 0.5 - gy) <= stop) { end = q[i]; break; }
      for (const [dx, dy] of DIR) { const nx = x + dx, ny = y + dy, k = key(nx, ny); if (from.has(k) || Math.abs(nx - sx) > 34 || Math.abs(ny - sy) > 34 || !this.free(nx, ny)) continue; from.set(k, q[i]); q.push([nx, ny]); }
    }
    if (!end) return null; const out = []; for (let c = end; c; c = from.get(key(c[0], c[1]))) out.push([c[0] + 0.5, c[1] + 0.5]); out.reverse(); out.shift(); return out;
  }
  // anda até ficar a «stop» do destino. Devolve 1 ao chegar, 0 a caminho, -1 sem caminho.
  go(e, x, y, stop, sp, dt) {
    const g = this.g, d = Math.hypot(x - e.x, y - e.y); if (d <= stop) { e.route = null; return 1; }
    let tx = x, ty = y;
    if (d > 24 || !this.clear(e, x, y)) {
      if (!e.route || e.route.t <= g.tick || Math.hypot(e.route.x - x, e.route.y - y) > 1.5) e.route = { x, y, t: g.tick + 30 + (rand() * 10 | 0), l: this.path(e, x, y, Math.max(stop, 0.75)) };
      const l = e.route.l; if (!l) return -1; while (l.length && (Math.hypot(l[0][0] - e.x, l[0][1] - e.y) < 0.2 || l.length > 1 && this.clear(e, ...l[1]))) l.shift(); if (!l.length) return d <= stop + 0.6 ? 1 : 0; [tx, ty] = l[0];
      const dx = Math.floor(tx), dy = Math.floor(ty); if (this.door(dx, dy) && Math.hypot(tx - e.x, ty - e.y) < 1.3) this.toggle(e, dx, dy);
    } else e.route = null;
    const t0 = TERRAIN[g.world.getT(Math.floor(e.x), Math.floor(e.y))], l = Math.hypot(tx - e.x, ty - e.y) || 1, v = Math.min(sp * (t0.slow || 1) * dt, l);
    collideMove(g.world, e, (tx - e.x) / l * v, (ty - e.y) / l * v, e.r); e.a = Math.atan2(ty - e.y, tx - e.x); return 0;
  }
  toggle(e, x, y) { const g = this.g, o = g.world.getO(x, y); g.setTile(x, y, OBJECTS[o].door, g.world.getH(x, y)); g.fx.push({ k: 'snd', s: 'door', x, y }); if (e) e.door = { x, y, t: 1.2 }; }
  shutDoor(e, dt) { // fecha a porta atrás de si
    const d = e.door; if (!d || (d.t -= dt) > 0) return; const o = OBJECTS[this.g.world.getO(d.x, d.y)]; if (!o.open) { e.door = null; return; }
    for (const q of [...this.g.players.values(), ...this.g.entities.values()]) if (Math.hypot(q.x - d.x - 0.5, q.y - d.y - 0.5) < 1) { d.t = 0.4; return; } e.door = null; this.toggle(null, d.x, d.y);
  }

  // ---- combate
  foe(e, r, c = e, cr = r) { let b = null, bd = r; for (const z of this.g.queryEnts(e.x, e.y, r)) { if (z.kind !== 'z') continue; const d = dist(z, e); if (d < bd && dist(z, c) < cr && lineOfSight(this.g.world, e.x, e.y, z.x, z.y)) { bd = d; b = z; } } return b; }
  fight(e, z, dt) {
    const g = this.g, d = dist(e, z), reach = e.r + z.r + 0.75, dog = e.type === 'cao'; if (d > reach * 0.9) this.go(e, z.x, z.y, reach * 0.85, dog ? 7 : 5.4, dt); else e.a = Math.atan2(z.y - e.y, z.x - e.x);
    if (d > reach || e.cd > 0) return; const w = e.weapon && g.items[e.weapon.id], dmg = dog ? 11 : Math.max(12, (w?.dmg || 0) * 0.8); e.cd = dog ? 0.7 : Math.max(0.6, w?.cd || 0); e.atkT = 0.3;
    g.hurtEnt(z, dmg * (0.85 + rand() * 0.3), null, Math.cos(e.a) * 4, Math.sin(e.a) * 4); z.nx = e.x; z.ny = e.y; g.fx.push({ k: 'snd', s: dog ? 'bite' : 'swing', x: e.x, y: e.y });
  }
  // alguém mais perto do zombie do que o jogador?
  near(z, d) {
    if (z.def.ranged || z.def.boss) return null; let b = null, bd = Math.min(d, 8);
    for (const e of this.all()) { if (e.ride || e.dn > 0 || !e.tame && (e.type === 'cao' || !e.seen)) continue; const q = dist(e, z); if (q < bd && lineOfSight(this.g.world, z.x, z.y, e.x, e.y)) { bd = q; b = e; } } return b ? { p: b, d: bd } : null;
  }
  hurt(e, dmg, src) {
    const g = this.g; if (e.dead || e.dn > 0 || e.ride) return; e.hp -= dmg * g.D.dmg * 0.6; e.flash = 3; e.hit = g.tick; g.fx.push({ k: 'hit', x: e.x, y: e.y, dmg: Math.round(dmg * 0.6), blood: 1, pl: 1 });
    if (src) { const a = Math.atan2(e.y - src.y, e.x - src.x); e.kx += Math.cos(a) * 3; e.ky += Math.sin(a) * 3; }
    if (e.hp > 0) return; e.hp = 0; e.route = null; if (e.type === 'cao') { e.dn = WAKE; g.fx.push({ k: 'snd', s: 'whine', x: e.x, y: e.y }); this.say(`${e.name} ficou sem forças. Precisa de descansar um bocado.`, 'warn'); }
    else { e.dn = DOWN; this.say(`${e.name} caiu! Leva-lhe uma ligadura depressa.`, 'bad'); }
  }
  say(text, kind = 'info') { this.g.broadcast({ t: 'n', text, kind }); }
  die(e, text) { const g = this.g; e.dead = true; g.entities.delete(e.id); for (const id in e.bag) if (e.bag[id] > 0) g.dropItem(e.x, e.y, g.newItem(id, e.bag[id])); if (e.weapon) g.dropItem(e.x, e.y, e.weapon); this.say(text, 'bad'); }
  blast(x, y, r, dmg) { for (const e of this.all()) { const d = Math.hypot(e.x - x, e.y - y); if (d < r) this.hurt(e, dmg * (1 - d / (r + 1)), { x, y }); } }

  // ---- conversa (tecla de interagir)
  at(p, ax, ay) { let b = null, bd = ax == null ? 1.6 : 0.65; for (const e of this.all()) { const dp = e.ride ? 99 : dist(e, p); if (dp > 2.8 || layerOf(e.y) !== layerOf(p.y)) continue; const d = ax == null ? dp : Math.hypot(e.x - ax, e.y - ay); if (d < bd) { bd = d; b = e; } } return b; }
  heart(e) { this.g.fx.push({ k: 'heart', x: e.x, y: e.y }); }
  interact(p, e) {
    const g = this.g, it = g.held(p), d = it && g.items[it.id];
    if (e.dn > 0) { if (g.count(p, 'ligadura') < 1) return g.notice(p, e.type === 'cao' ? 'Com uma ligadura levanta-se já. Senão, espera que descanse.' : 'Precisas de 1 Ligadura para o levantar'); g.remove(p, 'ligadura', 1); e.dn = 0; e.hp = e.maxHp * 0.5; e.hit = g.tick; this.heart(e); g.giveXP(p, 10); g.ev('revive'); g.notice(p, `${e.name} está de pé outra vez.`, 'good'); return this.sync(); }
    if (e.type === 'cao') {
      if (it && MEAT.has(it.id)) {
        if (e.tame && e.food > 90 && e.hp >= e.maxHp) return g.toast(p, `${e.name} não tem fome`);
        g.consumeHeld(p); e.food = Math.min(100, e.food + 35); e.hp = Math.min(e.maxHp, e.hp + 30); this.heart(e); g.fx.push({ k: 'snd', s: 'eat', x: e.x, y: e.y });
        if (!e.tame) { e.trust = (e.trust || 0) + 1; if (e.trust < 3) return g.toast(p, 'Abana a cauda. Quer mais…'); e.tame = 1; e.lead = p.name; e.job = 'seguir'; e.food = 100; g.fx.push({ k: 'snd', s: 'bark', x: e.x, y: e.y }); g.notice(p, `O cão é teu! Chama-se ${e.name}.`, 'good'); g.giveXP(p, 30); g.ev('dog'); } return this.sync();
      }
      if (!e.tame) return g.notice(p, 'Está desconfiado. Dá-lhe carne.'); this.heart(e); if (e.job === 'seguir' && e.lead !== p.name) return g.toast(p, `Festas ao ${e.name}`);
      e.job = e.job === 'seguir' ? 'ficar' : 'seguir'; e.lead = p.name; e.home = [e.x, e.y]; g.fx.push({ k: 'snd', s: 'bark', x: e.x, y: e.y }); g.toast(p, e.job === 'seguir' ? `${e.name} vem contigo` : `${e.name} fica aqui`); return this.sync();
    }
    if (!e.tame) {
      if (this.foe(e, 11)) return g.notice(p, `${e.name}: «Primeiro livra-nos destes zombies!»`, 'warn'); if (this.team().length >= MAX_PEOPLE) return g.notice(p, `Já são ${MAX_PEOPLE} sobreviventes no grupo. Não há comida para mais.`);
      e.tame = 1; e.lead = p.name; e.job = 'seguir'; e.home = [e.x, e.y]; e.food = Math.max(e.food, 60); this.heart(e); g.notice(p, `${e.name} juntou-se a ti. Carrega outra vez para lhe dares uma tarefa.`, 'good'); g.giveXP(p, 40); g.ev('recruit'); return this.sync();
    }
    if (d?.kind === 'food' && !(d.inf > 6) && e.food < 90) { g.consumeHeld(p); this.feed(e, d); g.toast(p, `${e.name} agradece`); return this.sync(); }
    p.send({ t: 'npc', id: e.id });
  }
  feed(e, d) { e.food = Math.min(100, e.food + d.food * 1.5); e.hp = Math.min(e.maxHp, e.hp + d.food * 0.4); e.starve = 0; e.warned = false; this.g.fx.push({ k: 'snd', s: 'eat', x: e.x, y: e.y }); }
  order(p, m) {
    const g = this.g, e = g.entities.get(m.id); if (!e || e.kind !== 'n' || e.type !== 'sobrevivente' || !e.tame || e.dn > 0 || p.dead || dist(e, p) > 8) return; const a = String(m.a);
    if (Object.hasOwn(JOBS, a)) { if (isSea(p.y)) return; e.job = a; e.lead = p.name; e.home = [p.x, p.y]; e.task = null; e.skip.clear(); g.toast(p, `${e.name}: ${JOBS[a].n.toLowerCase()}`); if ((a === 'recolher' || a === 'quinta') && !this.chest(e)) g.notice(p, `${e.name} precisa de um baú aqui perto para guardar as coisas.`); }
    else if (a === 'arma') { const it = g.held(p), d = it && g.items[it.id]; if (d?.kind !== 'melee') return g.notice(p, 'Põe na mão a arma que lhe queres dar'); if (it.n > 1) { it.n--; } else p.inv[p.sel] = null; const old = e.weapon; e.weapon = { ...it, n: 1 }; if (old) g.addItemObj(p, old); p.invDirty = true; g.toast(p, `${e.name} recebeu: ${d.name}`); }
    else if (a === 'saco') { let n = 0; for (const id in e.bag) if (e.bag[id] > 0) { g.addItem(p, id, e.bag[id]); n += e.bag[id]; } e.bag = {}; g.toast(p, n ? `${e.name} entregou ${n} coisas` : 'Não traz nada'); }
    else if (a === 'adeus') { for (const id in e.bag) if (e.bag[id] > 0) g.addItem(p, id, e.bag[id]); if (e.weapon) g.addItemObj(p, e.weapon); e.dead = true; g.entities.delete(e.id); this.say(`${e.name} seguiu o seu caminho.`); }
    this.sync();
  }

  // ---- baús
  chest(e) { const g = this.g, c = g.findNear(e.home[0], e.home[1], 9, (o, x, y) => o.chest && !g.meta.get(key(x, y))?.lock); return c; }
  slots(c) { const k = key(c.x, c.y); let m = this.g.meta.get(k); if (!m) this.g.meta.set(k, m = {}); if (!m.chest) m.chest = new Array(24).fill(null); return m.chest; }
  store(c, bag) {
    const g = this.g, l = this.slots(c); let put = 0; for (const id in bag) { const st = g.stackOf(id); let n = bag[id]; for (const s of l) if (n > 0 && s?.id === id && s.n < st) { const q = Math.min(n, st - s.n); s.n += q; n -= q; put += q; } for (let i = 0; i < l.length && n > 0; i++) if (!l[i]) { const q = Math.min(n, st); l[i] = g.newItem(id, q); n -= q; put += q; } if (n > 0) bag[id] = n; else delete bag[id]; }
    if (put) { g.chestChanged(key(c.x, c.y)); g.fx.push({ k: 'snd', s: 'pickup', x: c.x, y: c.y }); } return put;
  }
  eat(e) { // serve-se do baú, a começar pela comida mais fraca
    const c = this.chest(e) || this.g.findNear(e.x, e.y, 9, (o, x, y) => o.chest && !this.g.meta.get(key(x, y))?.lock); if (!c) return false; const l = this.slots(c); let b = -1, bv = 1e9;
    l.forEach((s, i) => { const d = s && this.g.items[s.id]; if (d?.kind === 'food' && !(d.inf > 6) && d.food < bv) { bv = d.food; b = i; } }); if (b < 0) return false; const s = l[b], d = this.g.items[s.id]; if (--s.n <= 0) l[b] = null; this.g.chestChanged(key(c.x, c.y)); this.feed(e, d); return true;
  }
  give(e, id, n) { if (n > 0) e.bag[id] = (e.bag[id] || 0) + n; }
  load(e) { let n = 0; for (const id in e.bag) n += e.bag[id]; return n; }

  // ---- ofícios
  deposit(e, dt) {
    const c = this.chest(e); if (!c) { if (this.go(e, e.home[0], e.home[1], 1.5, 3.6, dt) && !e.moan) { e.moan = 1; this.say(`${e.name} não tem onde guardar as coisas. Põe um baú ao pé.`, 'warn'); } return; }
    const r = this.go(e, c.x + 0.5, c.y + 0.5, 1.5, 3.8, dt); if (!r) return; e.bring = false; if (r < 0) { e.rest = 4; return; } e.moan = 0; if (!this.store(c, e.bag) && this.load(e)) { e.rest = 20; if (!e.full) { e.full = 1; this.say(`O baú de ${e.name} está cheio.`, 'warn'); } } else e.full = 0;
  }
  work(e, dt) {
    const g = this.g; if (e.rest > 0) { e.rest -= dt; return; } if (e.bring || this.load(e) >= 14) { e.bring = true; return this.deposit(e, dt); }
    if (!e.task) { if ((e.look2 = (e.look2 || 0) - dt) > 0) return this.idle(e, dt); e.look2 = 1.5; e.task = e.job === 'quinta' ? this.farmTask(e) : this.gatherTask(e); if (!e.task) { if (this.load(e)) e.bring = true; else if (e.job === 'recolher') e.look2 = 8; return; } e.task.w = 0; }
    const k = e.task, tx = k.ent ? k.ent.x : k.x + 0.5, ty = k.ent ? k.ent.y : k.y + 0.5; if (k.ent ? k.ent.dead : !k.ok()) { e.task = null; return; }
    const r = this.go(e, tx, ty, 1.35, 3.8, dt); if (r < 0) { if (!k.ent) e.skip.add(key(k.x, k.y)); e.task = null; return; } if (!r) return;
    e.a = Math.atan2(ty - e.y, tx - e.x); const b = k.w; k.w += dt; if (k.chop && Math.floor(b / 0.8) !== Math.floor(k.w / 0.8)) { e.atkT = 0.3; g.fx.push({ k: 'chip', x: tx, y: ty, o: k.o }); } if (k.w < k.t) return; k.done(); e.task = null;
  }
  gatherTask(e) {
    const g = this.g, hx = Math.floor(e.home[0]), hy = Math.floor(e.home[1]), L = []; for (let j = -16; j <= 16; j++) for (let i = -16; i <= 16; i++) { const x = hx + i, y = hy + j, o = g.world.getO(x, y); if (GROW.has(o) && !e.skip.has(key(x, y)) && !g.world.rot.isRot(x, y)) L.push([x, y, o, Math.hypot(i, j)]); }
    if (!L.length) return null; L.sort((a, b) => a[3] - b[3]); const [x, y, o] = pickOne(L.slice(0, 6)), def = OBJECTS[o];
    return { x, y, o, chop: 1, t: o === O.ARVORE ? 7 : 2, ok: () => g.world.getO(x, y) === o, done: () => {
      for (const [id, n, ch] of def.drops) if (rand() < ch) this.give(e, id, n); g.fx.push({ k: 'break', x: x + 0.5, y: y + 0.5, o }); const nb = def.becomes || 0; g.setTile(x, y, nb, nb ? OBJECTS[nb].hp : 0); g.regrow.push({ x, y, o, t: g.tick + GROW.get(o) * TICK_RATE }); } };
  }
  farmTask(e) {
    const g = this.g, hx = Math.floor(e.home[0]), hy = Math.floor(e.home[1]), best = [null, null, null], bd = [1e9, 1e9, 1e9], see = (i, x, y, v) => { const d = Math.hypot(x - e.x, y - e.y); if (d < bd[i]) { bd[i] = d; best[i] = v; } };
    for (let j = -14; j <= 14; j++) for (let i = -14; i <= 14; i++) { const x = hx + i, y = hy + j, t = g.world.getT(x, y); if (!SOIL.has(t) || e.skip.has(key(x, y))) continue; const o = g.world.getO(x, y), q = CROP_OF.get(o); if (q?.[1] === 2) see(0, x, y, [x, y, q[0]]); else if (q && t === T.HORTA) see(1, x, y, [x, y]); else if (!o && Object.keys(e.bag).some(id => CROP_BY_SEED[id])) see(2, x, y, [x, y]); }
    if (best[0]) { const [x, y, c] = best[0]; return { x, y, t: 0.7, ok: () => g.world.getO(x, y) === c.o + 2, done: () => { const k = key(x, y); this.give(e, c.out, c.n[0] + (rand() * (c.n[1] - c.n[0] + 1) | 0)); g.fx.push({ k: 'break', x: x + 0.5, y: y + 0.5, o: c.o + 2 }); g.farm.snd('pickup', x, y); if (c.again) { g.farm.crops.set(k, c.time - c.again); g.setTile(x, y, c.o + 1); } else { g.farm.crops.set(k, 0); g.setTile(x, y, c.o); if (rand() < 0.25) this.give(e, c.seed, 1); } g.ev('harvest', c.out); } }; }
    if (best[1]) { const [x, y] = best[1]; return { x, y, t: 0.9, ok: () => g.world.getT(x, y) === T.HORTA, done: () => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) g.farm.water(x + i, y + j); g.farm.snd('water', x, y); } }; }
    if (best[2]) { const [x, y] = best[2], id = Object.keys(e.bag).find(i => CROP_BY_SEED[i]), c = CROP_BY_SEED[id]; return { x, y, t: 0.7, ok: () => !g.world.getO(x, y) && SOIL.has(g.world.getT(x, y)), done: () => { if (--e.bag[id] <= 0) delete e.bag[id]; g.setTile(x, y, c.o); g.farm.crops.set(key(x, y), 0); g.farm.snd('plant', x, y); } }; }
    for (const a of g.entities.values()) { const L = LIVESTOCK[a.type]; if (!L || !a.tame || Math.hypot(a.x - e.home[0], a.y - e.home[1]) > 16) continue;
      if (a.ready && !L.lay) return { ent: a, t: 1, done: () => { if (!a.ready) return; a.ready = false; a.prod = 0; this.give(e, L.out, L.n); g.farm.snd('pickup', a.x - 0.5, a.y - 0.5); } };
      if (!(a.fed > FED_TIME * 0.15) && Object.keys(e.bag).some(i => FEED.has(i))) return { ent: a, t: 1, done: () => { const id = Object.keys(e.bag).find(i => FEED.has(i)); if (!id) return; if (--e.bag[id] <= 0) delete e.bag[id]; a.fed = FED_TIME; g.farm.heart(a); } };
    }
    for (const d of g.drops.values()) if (d.item?.id === 'ovo' && Math.hypot(d.x - e.home[0], d.y - e.home[1]) < 14) { const x = Math.floor(d.x), y = Math.floor(d.y); if (!e.skip.has(key(x, y))) return { x, y, t: 0.3, ok: () => g.drops.has(d.id), done: () => { this.give(e, 'ovo', d.item.n); g.drops.delete(d.id); g.dropsDirty = true; } }; }
    return null;
  }
  idle(e, dt, r = 4) { e.t -= dt; if (e.t <= 0) { e.t = 3 + rand() * 6; e.w = rand() < 0.45 ? null : [e.home[0] + (rand() - 0.5) * r, e.home[1] + (rand() - 0.5) * r]; } const far = Math.hypot(e.x - e.home[0], e.y - e.home[1]) > r; const q = e.w || (far ? e.home : null); if (q && this.go(e, q[0], q[1], 0.5, far ? 3.6 : 1.6, dt)) e.w = null; }
  follow(e, dt) {
    const g = this.g, L = [...g.players.values()].find(p => p.name === e.lead && !p.dead); if (!L || isSea(L.y)) { e.home = e.still || (e.still = [e.x, e.y]); return this.idle(e, dt); } e.still = null; const dog = e.type === 'cao', d = dist(e, L);
    if (L.car && d < 7 && [...this.all()].filter(q => q.ride === L.car.id).length < 4) { e.ride = L.car.id; e.route = null; g.fx.push({ k: 'snd', s: 'cardoor', x: e.x, y: e.y }); return; } // vai de boleia
    if (layerOf(L.y) !== layerOf(e.y) || d > 32 || e.lost > 6) { e.lost = 0; const s = this.beside(L); if (s) { e.x = s[0]; e.y = s[1]; e.route = null; } return; }
    const slot = (e.id % 5) * 1.25, stop = dog ? 2 : 2.4, on = e.walk ? d > stop : d > stop + 1.4; e.walk = on; if (!on) { e.lost = 0; if (dog) this.sniff(e, L, dt); return; }
    const tx = L.x + Math.cos(slot) * 0.8, ty = L.y + Math.sin(slot) * 0.8, ok = this.free(Math.floor(tx), Math.floor(ty)), r = this.go(e, ok ? tx : L.x, ok ? ty : L.y, stop * 0.8, d > 9 ? 8.4 : d > 5 ? 6.6 : dog ? 5 : 4.4, dt); if (r < 0) e.lost = (e.lost || 0) + dt; else e.lost = 0;
  }
  beside(p) { for (let n = 0; n < 24; n++) { const a = rand() * 6.283, d = 1.3 + rand() * 1.8, x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d; if ((this.g.world.cars || []).some(c => carDist(c, Math.floor(x) + 0.5, Math.floor(y) + 0.5) < 0.35)) continue; if (this.free(Math.floor(x), Math.floor(y)) && !this.door(Math.floor(x), Math.floor(y)) && this.clear({ x: p.x, y: p.y }, x, y)) return [Math.floor(x) + 0.5, Math.floor(y) + 0.5]; } return null; }
  sniff(e, L, dt) {
    const g = this.g; if (g.phase !== 'dia' || isUnder(e.y)) return; e.digT = (e.digT ?? 200 + rand() * 200) - dt; if (e.digT > 0) return; const t = g.world.getT(Math.floor(e.x), Math.floor(e.y)); if (TERRAIN[t].solid || t === T.AGUA || t === T.SOALHO || t === T.ASFALTO || t === T.LADRILHO) { e.digT = 15; return; }
    e.digT = 240 + rand() * 240; const [id, n] = pickOne(DIGS); g.dropItem(e.x, e.y, g.newItem(id, n)); g.fx.push({ k: 'snd', s: 'dig', x: e.x, y: e.y }, { k: 'snd', s: 'bark', x: e.x, y: e.y }); g.toast(L, `${e.name} desenterrou: ${g.items[id].name}`);
  }
  warn(e, dt) { // o cão ladra quando pressente zombies que ainda não se veem
    const g = this.g; e.barkT = (e.barkT || 0) - dt; if (e.barkT > 0) return; e.barkT = 1; let b = null, bd = 22; for (const z of g.queryEnts(e.x, e.y, 22)) if (z.kind === 'z') { const d = dist(z, e); if (d < bd) { bd = d; b = z; } } if (!b || bd < 8) return; e.barkT = 25; g.fx.push({ k: 'snd', s: 'growl', x: e.x, y: e.y }, { k: 'snd', s: 'bark', x: e.x, y: e.y });
    const s = ['a leste', 'a sudeste', 'a sul', 'a sudoeste', 'a oeste', 'a noroeste', 'a norte', 'a nordeste'][Math.round(Math.atan2(b.y - e.y, b.x - e.x) / (Math.PI / 4)) & 7]; for (const p of g.players.values()) if (!p.dead && dist(p, e) < 20) g.toast(p, `${e.name} rosna: zombies ${s}`);
  }

  // ---- ciclo
  tick(e, dt) {
    const g = this.g, np = g.nearestPlayer(e.x, e.y); if (!np || np.d > 70 && !(e.tame && e.job === 'seguir')) { if (!e.tame && np && np.d > 130) g.entities.delete(e.id); return; }
    if (e.ride) { const L = e.job === 'seguir' && [...g.players.values()].find(p => p.name === e.lead && !p.dead); if (L && L.car) { e.x = L.x; e.y = L.y; return; } e.ride = 0; const s = this.beside(L || e); if (s) { e.x = s[0]; e.y = s[1]; } e.route = null; }
    if (e.flash > 0) e.flash--; if (e.cd > 0) e.cd -= dt; if (e.atkT > 0) e.atkT -= dt; e.atk = e.atkT > 0; if (e.kx || e.ky) { collideMove(g.world, e, e.kx * dt, e.ky * dt, e.r); e.kx *= 0.8; e.ky *= 0.8; if (Math.abs(e.kx) + Math.abs(e.ky) < 0.1) e.kx = e.ky = 0; }
    this.shutDoor(e, dt); const dog = e.type === 'cao';
    if (e.dn > 0) { e.dn -= dt; if (e.dn <= 0) { e.dn = 0; if (dog) { e.hp = e.maxHp * 0.5; if (e.tame) this.say(`${e.name} já se levantou.`, 'good'); } else this.die(e, `${e.name} morreu.`); } return; }
    if (g.tick - e.hit > 160 && e.hp < e.maxHp && e.food > 0) e.hp = Math.min(e.maxHp, e.hp + dt * 1.2);
    for (const q of this.all()) if (q !== e && !(q.dn > 0)) { const d = dist(q, e); if (d < 0.7 && d > 0.01) collideMove(g.world, e, (e.x - q.x) / d * dt * 1.5, (e.y - q.y) / d * dt * 1.5, e.r); } // não se amontoam
    if (!e.tame) return dog ? this.stray(e, np, dt) : this.waiting(e, np, dt);
    if (!this.hunger(e, dt)) return; if (dog) this.warn(e, dt);
    const fol = e.job === 'seguir', L = fol && [...g.players.values()].find(p => p.name === e.lead && !p.dead), post = { x: e.home[0], y: e.home[1] }, z = fol ? this.foe(e, L ? 8 : 6, L || e, 11) : e.job === 'guardar' ? this.foe(e, 10, post, 11) : this.foe(e, 4.5);
    if (z && !(dog && z.def.explode)) return this.fight(e, z, dt); if (fol) return this.follow(e, dt);
    if (e.job === 'recolher' || e.job === 'quinta') { if (g.phase === 'dia' || g.phase === 'amanhecer') return this.work(e, dt); if (this.load(e) && !(e.rest > 0)) return this.deposit(e, dt); if (e.rest > 0) e.rest -= dt; }
    this.idle(e, dt, e.job === 'guardar' ? 3 : 2);
  }
  hunger(e, dt) {
    const g = this.g, dog = e.type === 'cao'; e.food = Math.max(0, e.food - 100 / (2 * DAY_LENGTH) * g.D.hunger * dt); if (g.tick % 200 === e.id % 200 && e.food < 55 && !dog) this.eat(e);
    if (e.food < 20 && !e.warned) { e.warned = true; this.say(dog ? `${e.name} tem fome. Dá-lhe carne.` : `${e.name} tem fome. Dá-lhe comida ou guarda alguma no baú.`, 'warn'); } if (e.food >= 20) e.warned = false;
    if (e.food > 0) { e.starve = 0; return true; } if (dog) { e.hp = Math.max(e.maxHp * 0.2, e.hp - dt * 0.5); return true; } e.starve = (e.starve || 0) + dt; if (e.starve < DAY_LENGTH * 0.4) return true; this.die(e, `${e.name} foi-se embora com fome.`); return false;
  }
  waiting(e, np, dt) { if (np.d < 20) e.seen = true; const z = e.seen && this.foe(e, 2.2); if (z) this.fight(e, z, dt); else if (np.d < 9) e.a = Math.atan2(np.p.y - e.y, np.p.x - e.x); }
  stray(e, np, dt) { // ronda, foge de quem corre e aproxima-se de quem mostra carne
    const g = this.g, it = np.d < 11 && g.held(np.p); if (it && MEAT.has(it.id)) { if (np.d > 1.7) this.go(e, np.p.x, np.p.y, 1.6, 3, dt); else e.a = Math.atan2(np.p.y - e.y, np.p.x - e.x); return; }
    if (np.d < 4 && !e.trust) { const a = Math.atan2(e.y - np.p.y, e.x - np.p.x); collideMove(g.world, e, Math.cos(a) * 4 * dt, Math.sin(a) * 4 * dt, e.r); e.a = a; e.home = [e.x, e.y]; return; } this.idle(e, dt, 10);
  }
  update(dt) {
    const g = this.g; if (g.tick % TICK_RATE === 0) this.sync(); if ((this.strayT -= dt) > 0) return; this.strayT = 90; if (g.phase !== 'dia') return;
    const D = this.dogs(); if (D.some(d => !d.tame) || D.length >= Math.max(1, g.players.size) || rand() > 0.4) return; const s = g.findSpawnPos(18, 30); if (!s || isUnder(s.y) || g.world.rot.isRot(Math.floor(s.x), Math.floor(s.y))) return; this.make('cao', s.x, s.y); g.fx.push({ k: 'snd', s: 'bark', x: s.x, y: s.y });
  }
  slept() { for (const e of this.all()) if (e.tame && e.food > 0) { e.food = Math.max(5, e.food - 15); e.hp = e.dn > 0 ? e.hp : e.maxHp; e.skip.clear(); } }
  state() { return [...this.all()].filter(e => e.tame).map(({ type, x, y, hp, name, look, job, food, home, bag, lead, weapon, dn, starve }) => ({ type, x, y, hp, name, look, job, food, home, bag, lead, weapon, dn, starve })); }
  restore(l) { for (const { type, x, y, ...e } of l || []) if (type === 'cao' || type === 'sobrevivente') this.make(type, x, y, { ...e, tame: 1 }); }
}
