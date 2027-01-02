// Acontecimentos ao acaso: caixa lançada de avião, mercador, horda de passagem, acampamento cercado e meteorito.
import { MAX_PEOPLE } from '../shared/people.js';
import { O, OBJECTS, T, TERRAIN, WORLD, isUnder } from '../shared/constants.js';

const rand = Math.random, key = (x, y) => x + ',' + y;
const side = (dx, dy) => { const a = Math.atan2(dy, dx), i = Math.round(a / (Math.PI / 4)) & 7; return ['a leste', 'a sudeste', 'a sul', 'a sudoeste', 'a oeste', 'a noroeste', 'a norte', 'a nordeste'][i]; };
// o que o mercador troca: [dá, quantidade, pede, quantidade]
const SHOP = [
  ['balas', 12, 'sucata', 8], ['cartuchos', 6, 'sucata', 9], ['ligadura', 2, 'bagas', 10], ['antibioticos', 1, 'erva', 8], ['kit_medico', 1, 'perola', 2], ['combustivel', 2, 'carvao', 8], ['componente', 2, 'lingote', 4],
  ['polvora', 6, 'carvao', 6], ['isco', 8, 'carne_podre', 2], ['sementes_trigo', 4, 'fibra', 8], ['sementes_cenoura', 4, 'bagas', 8], ['sementes_tomate', 3, 'madeira', 12], ['sementes_batata', 4, 'pedra', 12],
  ['corda', 4, 'fibra', 10], ['tecido', 6, 'ovo', 4], ['lingote', 4, 'trigo', 10], ['cristal', 1, 'peixe_dourado', 1], ['livro_metalurgia', 1, 'perola', 3], ['livro_armas', 1, 'cristal', 2], ['livro_quimica', 1, 'perola', 4], ['componente', 3, 'leite', 4], ['mascara', 1, 'peixe_truta', 4],
];
const KINDS = { aviao: 4, mercador: 3, horda: 2.5, acampamento: 2.5, meteorito: 1.5, sobrevivente: 3 };

export class Events {
  constructor(g) { this.g = g; this.t = 200; this.list = []; this.last = null; this.dirty = false; }
  update(dt) {
    const g = this.g;
    for (const e of [...this.list]) { e.t -= dt; this['tick_' + e.k]?.(e, dt); if (e.t <= 0) this.end(e); }
    if (g.phase !== 'dia' || g.finale || (this.t -= dt) > 0) { this.flush(); return; }
    this.t = 170 + rand() * 170; const L = Object.entries(KINDS).filter(([k]) => k !== this.last && !(k === 'sobrevivente' && g.people.team().length >= MAX_PEOPLE) && !(k === 'horda' && g.night < 2)); let r = rand() * L.reduce((a, b) => a + b[1], 0);
    for (const [k, w] of L) { r -= w; if (r <= 0) { if (!this.start(k)) this.t = 25; break; } } this.flush();
  }
  flush() { if (this.dirty) { this.dirty = false; this.g.broadcast(this.state()); } }
  state() { return { t: 'evs', l: this.list.filter(e => e.x != null && !e.hide).map(e => ({ id: e.id, k: e.k, x: e.x, y: e.y, n: e.name })) }; }
  add(k, name, x, y, t, extra = {}) { const e = { id: this.g.nextId++, k, name, x, y, t, ...extra }; this.list.push(e); this.dirty = true; this.last = k; return e; }
  end(e) { const i = this.list.indexOf(e); if (i >= 0) this.list.splice(i, 1); this['end_' + e.k]?.(e); this.dirty = true; }
  // lugar livre e plano a uma certa distância de alguém que esteja à superfície
  spot(r0, r1, clear = 1) {
    const g = this.g, L = g.alivePlayers().filter(p => !isUnder(p.y)); if (!L.length) return null; const p = L[(rand() * L.length) | 0];
    for (let n = 0; n < 50; n++) {
      const a = rand() * 6.283, d = r0 + rand() * (r1 - r0), x = Math.floor(p.x + Math.cos(a) * d), y = Math.floor(p.y % WORLD + Math.sin(a) * d); if (x < 8 || y < 8 || x > WORLD - 8 || y > WORLD - 8) continue; let ok = true;
      for (let j = -clear; j <= clear && ok; j++) for (let i = -clear; i <= clear && ok; i++) { const t = g.world.getT(x + i, y + j), o = OBJECTS[g.world.getO(x + i, y + j)]; if (TERRAIN[t].solid || t === T.AGUA || t === T.LAMA || o.solid || o.built || g.world.rot.isRot(x + i, y + j)) ok = false; }
      if (ok && !L.some(q => Math.hypot(q.x - x, q.y % WORLD - y) < r0 * 0.8)) return { x, y, p, dir: side(x - p.x, y - p.y % WORLD) };
    } return null;
  }
  say(text, kind = 'info', snd) { this.g.broadcast({ t: 'n', text, kind, snd }); }
  start(k) { return this['start_' + k]?.(); }

  // ---- caixa lançada de avião
  start_aviao() {
    const s = this.spot(45, 85); if (!s) return false; const a = rand() * 6.283;
    this.say(`Ouve-se um avião ${s.dir}. Vai largar qualquer coisa!`, 'good', 'plane'); this.g.broadcast({ t: 'plane', x: s.x + 0.5, y: s.y + 0.5, a, d: 9 });
    return this.add('aviao', 'Caixa aérea', s.x + 0.5, s.y + 0.5, 420, { drop: 9 });
  }
  tick_aviao(e, dt) {
    const g = this.g, x = Math.floor(e.x), y = Math.floor(e.y);
    if (e.drop > 0) { e.drop -= dt; if (e.drop <= 0) { g.setTile(x, y, O.CAIXA_AEREA); g.fx.push({ k: 'snd', s: 'thud', x, y }); g.makeNoise(x, y, 40); const n = 2 + Math.min(6, g.night * 0.4) * g.D.count | 0; for (let i = 0; i < n; i++) g.spawnZombie('errante', e.x + Math.cos(i * 1.9) * 7, e.y + Math.sin(i * 1.9) * 7); } return; }
    if (g.world.getO(x, y) !== O.CAIXA_AEREA) { e.t = 0; g.ev('event', 'aviao'); }
  }
  end_aviao(e) { const x = Math.floor(e.x), y = Math.floor(e.y); if (this.g.world.getO(x, y) === O.CAIXA_AEREA) this.g.setTile(x, y, 0, 0); }

  // ---- mercador de passagem
  start_mercador() {
    const s = this.spot(20, 45); if (!s) return false; const L = [...SHOP], offers = []; while (offers.length < 6) offers.push([...L.splice((rand() * L.length) | 0, 1)[0], 3]);
    this.g.setTile(s.x, s.y, O.MERCADOR); this.say(`Um mercador montou a banca ${s.dir}. Fica só uns minutos.`, 'good', 'bell');
    return this.add('mercador', 'Mercador', s.x + 0.5, s.y + 0.5, 300, { offers });
  }
  tick_mercador(e) { if (this.g.world.getO(Math.floor(e.x), Math.floor(e.y)) !== O.MERCADOR) e.t = 0; else if (this.g.phase === 'crepusculo' && e.t > 10) { e.t = 10; } }
  end_mercador(e) { const x = Math.floor(e.x), y = Math.floor(e.y); if (this.g.world.getO(x, y) === O.MERCADOR) this.g.setTile(x, y, 0, 0); this.say('O mercador foi-se embora.'); for (const p of this.g.players.values()) if (p.shop === e.id) { p.shop = null; p.send({ t: 'shop', l: null }); } }
  merchant(x, y) { return this.list.find(e => e.k === 'mercador' && Math.floor(e.x) === x && Math.floor(e.y) === y); }
  open(p, x, y) { const e = this.merchant(x, y); if (!e) { this.g.setTile(x, y, 0, 0); return; } p.shop = e.id; p.send({ t: 'shop', title: 'Mercador', l: e.offers }); }
  buy(p, i) {
    const g = this.g, e = this.list.find(e => e.id === p.shop); const o = e?.offers[i]; if (!o || o[4] <= 0 || Math.hypot(e.x - p.x, e.y - p.y) > 4) return;
    if (g.count(p, o[2]) < o[3]) return g.notice(p, `Falta-te ${g.items[o[2]].name}`);
    g.remove(p, o[2], o[3]); g.addItem(p, o[0], o[1]); o[4]--; g.toast(p, `+${o[1]} ${g.items[o[0]].name}`); g.ev('get', o[0], o[1]); g.ev('buy', o[0]); g.fx.push({ k: 'snd', s: 'pickup', x: p.x, y: p.y });
    for (const q of g.players.values()) if (q.shop === e.id) q.send({ t: 'shop', title: 'Mercador', l: e.offers });
  }

  // ---- horda a atravessar o mapa: só ataca quem se aproximar ou fizer barulho
  start_horda() {
    const s = this.spot(38, 52); if (!s) return false; const g = this.g, a = Math.atan2(s.p.y - s.y, s.p.x - s.x) + (rand() < 0.5 ? 1 : -1) * (0.35 + rand() * 0.25), n = Math.round((9 + Math.min(14, g.night)) * g.D.count), ids = [];
    for (let i = 0; i < n; i++) { const x = s.x + 0.5 + (rand() - 0.5) * 9, y = s.y + 0.5 + (rand() - 0.5) * 9; if (g.world.solid(Math.floor(x), Math.floor(y))) continue; const z = g.spawnZombie(g.night > 4 && rand() < 0.12 ? 'brutamontes' : 'errante', x, y, { elite: false }); if (z) { z.march = a; z.marchT = 150; ids.push(z.id); } }
    this.say(`Uma horda vai a passar ${s.dir}. Fica quieto e deixa-a ir, ou prepara-te.`, 'warn', 'roar'); return this.add('horda', 'Horda', s.x, s.y, 150, { ids, n: ids.length });
  }
  tick_horda(e) { const g = this.g; if (g.tick % 20) return; let x = 0, y = 0, n = 0; for (const id of e.ids) { const z = g.entities.get(id); if (z) { x += z.x; y += z.y; n++; } } if (!n) { e.t = 0; if (e.killed) g.ev('event', 'horda'); return; } e.x = x / n; e.y = y / n; this.dirty = true; }

  // ---- pedido de socorro no rádio: acampamento militar cercado
  start_acampamento() {
    const s = this.spot(48, 90, 2); if (!s) return false; const g = this.g;
    for (const [i, j, o] of [[0, 0, O.CAIXA_MILITAR], [2, 0, O.SACOS], [2, 1, O.SACOS], [2, -1, O.SACOS], [-2, 1, O.TENDA], [-1, -2, O.SACOS], [0, -2, O.SACOS], [-2, -1, O.CAIXOTE]]) { const k = key(s.x + i, s.y + j); g.meta.delete(k); g.setTile(s.x + i, s.y + j, o); }
    const n = Math.round((6 + Math.min(10, g.night * 0.7)) * g.D.count), ids = []; for (let i = 0; i < n; i++) { const a = i / n * 6.283, z = g.spawnZombie(g.night > 2 && rand() < 0.25 ? 'corredor' : 'errante', s.x + Math.cos(a) * 5.5, s.y + Math.sin(a) * 5.5); if (z) { z.camp = [s.x, s.y]; ids.push(z.id); } }
    this.say(`Rádio: «…acampamento cercado ${s.dir}… deixámos a caixa… não conseguimos voltar…»`, 'warn', 'radio'); return this.add('acampamento', 'Pedido de socorro', s.x + 0.5, s.y + 0.5, 480, { ids });
  }
  tick_acampamento(e) { const g = this.g; if (g.tick % 20) return; if (g.meta.get(key(Math.floor(e.x), Math.floor(e.y)))?.looted || !e.ids.some(id => g.entities.has(id)) && g.alivePlayers().some(p => Math.hypot(p.x - e.x, p.y - e.y) < 12)) { e.t = 0; this.say('O acampamento está livre. A caixa é vossa.', 'good'); g.ev('event', 'acampamento'); for (const p of g.alivePlayers()) if (Math.hypot(p.x - e.x, p.y - e.y) < 40) g.giveXP(p, 40); } }

  // ---- sobrevivente em apuros: afasta os zombies e fala com ele
  start_sobrevivente() {
    const s = this.spot(34, 60, 2); if (!s) return false; const g = this.g, w = g.people.make('sobrevivente', s.x + 0.5, s.y + 0.5), n = Math.round((3 + Math.min(5, g.night * 0.4)) * g.D.count), L = [[1, 1], [-1, 1], [0, 2]];
    for (const [i, j] of L) g.setTile(s.x + i, s.y + j, O.SACOS); for (let i = 0; i < n; i++) { const a = i / n * 6.283, z = g.spawnZombie('errante', s.x + Math.cos(a) * 6.5, s.y + Math.sin(a) * 6.5, { elite: false }); if (z) z.camp = [s.x, s.y]; }
    this.say(`Alguém grita por ajuda ${s.dir}!`, 'warn', 'radio'); return this.add('sobrevivente', w.name + ' precisa de ajuda', w.x, w.y, 420, { who: w.id });
  }
  tick_sobrevivente(e) { const w = this.g.entities.get(e.who); if (!w || w.tame) { e.t = 0; if (w) this.g.ev('event', 'sobrevivente'); } }
  end_sobrevivente(e) { const w = this.g.entities.get(e.who); if (w && !w.tame) { this.g.entities.delete(w.id); this.say(`${w.name} não esperou mais.`); } }

  // ---- meteorito
  start_meteorito() {
    const s = this.spot(30, 60); if (!s) return false; this.g.broadcast({ t: 'meteor', x: s.x + 0.5, y: s.y + 0.5, d: 4 }); this.say(`Uma luz risca o céu ${s.dir}!`, 'warn', 'meteor');
    return this.add('meteorito', 'Meteorito', s.x + 0.5, s.y + 0.5, 300, { drop: 4, hide: true });
  }
  tick_meteorito(e, dt) {
    const g = this.g, x = Math.floor(e.x), y = Math.floor(e.y); if (e.drop > 0) { e.drop -= dt; if (e.drop > 0) return; e.hide = false; this.dirty = true;
      g.explode(e.x, e.y, 3, 60, false); for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const d = Math.hypot(i, j), o = OBJECTS[g.world.getO(x + i, y + j)]; if (d > 2.3 || o.built || TERRAIN[g.world.getT(x + i, y + j)].solid) continue; if (d < 0.5 || d > 0.9 && d < 1.1 && rand() < 0.4) g.setTile(x + i, y + j, O.CRISTAL); else if (d < 1.5 && rand() < 0.6) g.setTile(x + i, y + j, rand() < 0.6 ? O.FERRO : O.ENXOFRE); else if (rand() < 0.5) g.fires.push({ id: g.nextId++, x: x + i + 0.5, y: y + j + 0.5, r: 0.8, t: 8, dmg: 6, owner: null }); }
      g.makeNoise(x, y, 50); return; }
    if (g.world.getO(x, y) !== O.CRISTAL) { e.t = 0; g.ev('event', 'meteorito'); }
  }
}
