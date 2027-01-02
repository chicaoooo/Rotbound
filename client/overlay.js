// O que se escreve por cima do mundo, em 3D ou em 2D: mira, nomes, barras de vida, números de dano,
// bússola, setas para os companheiros e direção de onde vem o dano.
import { carDist, atTrunk } from '../shared/car.js';
import { JOB_NAME, MEAT } from '../shared/people.js';
import { TILE, WORLD, FLOOR_H, openAir, CENTER, T, isSea, layerOf, OBJECTS, O, ZT, ZT_BY_ID, ANIMALS, ANIMAL_BY_ID, PLAYER_COLORS } from '../shared/constants.js';
import { LIVESTOCK, FEED } from '../shared/crops.js';
import { settings, keys, TOUCH } from './settings.js';

const css = (c) => '#' + PLAYER_COLORS[c].toString(16).padStart(6, '0');
const EV = { aviao: '#ff8a5a', mercador: '#ffd070', horda: '#ff4a3a', acampamento: '#8fd0ff', meteorito: '#b8f060', sobrevivente: '#70e0a0' };
const wrap = (a) => { while (a > Math.PI) a -= 6.283185; while (a < -Math.PI) a += 6.283185; return a; };
const F = '"Barlow Condensed", "Arial Narrow", sans-serif';

export class Overlay {
  constructor(G, scene) { this.G = G; this.s = scene; this.hurtT = 0; this.hurtA = 0; this.hitT = 0; this.aimEl = document.getElementById('aim'); this.lastAim = ''; }
  hurt() { const G = this.G, me = G.me; let b = null, bd = 6; for (const e of this.s.ents) if (e.k < 20 || e.k === 22 || e.k === 25 || e.k === 26) { const d = Math.hypot(e.x - me.x, e.y - me.y); if (d < bd) { bd = d; b = e; } } this.hurtT = b ? 0.9 : 0; if (b) this.hurtA = Math.atan2(b.y - me.y, b.x - me.x); }
  draw(dt, in3d) {
    const G = this.G, s = this.s, cv = G.overCanvas, c = G.overCtx, W = innerWidth, H = innerHeight, me = G.me, fp = s.fp && s.fly < 0.06, v2 = s.cam.worldView, z = s.cam.zoom;
    c.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0); c.clearRect(0, 0, W, H); this.hurtT -= dt; this.hitT -= dt;
    if (G.hud.mapOpen) { this.label(''); return; }
    const under = layerOf(me.y), at = in3d ? (x, y, h) => s.view.project(x, y, h) : (x, y, h) => { const X = (x * TILE - v2.x) * z, Y = (y * TILE - v2.y) * z - h * 20 * z; return { x: X, y: Y, on: X > 0 && Y > 0 && X < W && Y < H, d: 10 }; };
    const text = (t, x, y, col, size = 15, al = 1, w = 600) => { c.globalAlpha = al; c.font = `${w} ${size}px ${F}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 3.5; c.lineJoin = 'round'; c.strokeStyle = 'rgba(0,0,0,.8)'; c.strokeText(t, x, y); c.fillStyle = col; c.fillText(t, x, y); c.globalAlpha = 1; };
    // vista 2D: chuva e nevoeiro por cima do mundo
    if (!in3d && under === 0) { const w = G.time.w, now = performance.now() / 1000; if (w === 'nevoeiro') { c.fillStyle = 'rgba(170,182,184,.34)'; c.fillRect(0, 0, W, H); } if (w === 'chuva' || w === 'trovoada') { c.fillStyle = 'rgba(20,30,44,.26)'; c.fillRect(0, 0, W, H); c.strokeStyle = 'rgba(200,220,235,.4)'; c.lineWidth = 1.2; c.beginPath(); const n = w === 'chuva' ? 150 : 260; for (let i = 0; i < n; i++) { const q = now * 1.7 + i * 0.618, x = ((i * 397.3 + Math.floor(q) * 113) % W), y = (q % 1) * (H + 40) - 20; c.moveTo(x, y); c.lineTo(x - 3, y + 16); } c.stroke(); } if (s.boltT > 0) { s.boltT -= dt; c.fillStyle = `rgba(225,235,255,${Math.min(0.55, s.boltT * 2.6)})`; c.fillRect(0, 0, W, H); } }
    // barras de vida dos inimigos feridos
    for (const e of s.ents) {
      if (e.k >= 40 || e.k === 33 || !(e.hp < 255 || e.k === ZT.rei.id) || in3d && Math.hypot(e.x - me.x, e.y - me.y) > 22) continue; const big = e.k === ZT.rei.id, p = at(e.x, e.y, in3d ? (big ? 4.1 : e.k === ZT.rastejante.id ? 0.95 : e.k === ZT.brutamontes.id ? 2.5 : e.k >= 20 ? 1.3 : 2.05) + (under === 2 ? (s.view.anim.get(e.id)?.hb || 0) : 0) : 1.1);
      if (!p.on || in3d && !s.view.sees(e.x, e.y)) continue; const k = in3d ? Math.max(0.5, Math.min(1, 7 / p.d)) : 0.6, w = (big ? 150 : 52) * k; c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(p.x - w / 2 - 1, p.y - 1, w + 2, 6 * k + 2); c.fillStyle = e.k < 20 ? '#d2452f' : '#e0b04a'; c.fillRect(p.x - w / 2, p.y, w * e.hp / 255, 6 * k);
    }
    for (const f of s.floats) { const q = 1 - f.life / 0.8, p = at(f.x, f.y, 1.7 + q * 0.7 + (f.lo || 0) * FLOOR_H); if (p.on) text(f.text, p.x, p.y, f.color, f.text[0] === '✦' ? 24 : 18, Math.min(1, f.life * 3), 700); }
    // companheiros: nome, estado e balão
    for (const p of G.players) {
      const mine = p.id === G.myId; if (p.f & 2 || layerOf(p.y) !== under) continue; const q = mine ? me : s.pls.get(p.id) || p, o = s.plObjs.get(p.id), a = at(q.x, q.y, (p.f & 5 ? 0.9 : 2.05) + (q.z || 0)); let y = a.y;
      if (mine && fp) { if (o?.bubbleT > 0) text(o.bubble, W / 2, H * 0.72, '#fff', 20); continue; } if (!a.on) continue;
      if (!mine) { text(p.n, a.x, y, css(p.c), 16, a.d > 30 ? 0.7 : 1); if (a.d > 12) text(Math.round(a.d) + ' m', a.x, y + 14, '#cfd6d2', 12, 0.8); y -= 18; }
      if (p.f & 1) { text(`CAÍDO ${p.dt}s` + (p.rv ? ` · ${Math.round(p.rv / 4 * 100)}%` : ''), a.x, y, '#ff6a55', 16, 1, 700); y -= 20; } else if (p.f & 4) { text('a dormir', a.x, y, '#a9c2ff', 14); y -= 18; }
      if (o?.bubbleT > 0) { c.font = `600 17px ${F}`; const w = c.measureText(o.bubble).width + 16; c.fillStyle = '#ece7d8'; c.beginPath(); c.roundRect(a.x - w / 2, y - 16, w, 24, 3); c.fill(); c.fillStyle = '#121715'; c.textAlign = 'center'; c.fillText(o.bubble, a.x, y - 4); }
    }
    if (in3d) { if (fp) { if (settings.get('bussola')) this.compass(c, W, under, text); this.cross(c, W, H); } else this.label(''); }
    else { this.arrows(c, W, H, under, at); this.label(''); }
    if (G.pred.car) this.dash(c, W, H, text);
    if (fp && this.hurtT > 0) { const a = wrap(this.hurtA - s.view.yaw) - Math.PI / 2; c.globalAlpha = Math.min(1, this.hurtT * 1.6) * 0.85; c.strokeStyle = '#d2452f'; c.lineWidth = 9; c.beginPath(); c.arc(W / 2, H / 2, 128, a - 0.38, a + 0.38); c.stroke(); c.globalAlpha = 1; }
  }
  dash(c, W, H, text) { // velocidade, combustível e estado do carro
    const q = this.G.pred.car, x = W / 2, y = H - 92, kmh = Math.round(Math.abs(q.v) * 4.2); c.fillStyle = 'rgba(12,16,15,.72)'; c.beginPath(); c.roundRect(x - 150, y - 24, 300, 48, 6); c.fill(); text(String(kmh), x - 104, y - 3, '#fff', 32, 1, 700); text('km/h', x - 104, y + 16, '#aab4b0', 11);
    for (const [i, n, v, col] of [[0, 'Combustível', q.f / 100, q.f < 12 ? '#e0503a' : '#e0a53d'], [1, 'Carro', q.h / 300, q.h < 90 ? '#e0503a' : '#7fb86a']]) { const Y = y - 10 + i * 20; c.textAlign = 'left'; c.textBaseline = 'middle'; c.font = `600 13px ${F}`; c.fillStyle = '#d6dcd8'; c.fillText(n, x - 62, Y); c.fillStyle = 'rgba(255,255,255,.14)'; c.fillRect(x + 8, Y - 4, 128, 8); c.fillStyle = col; c.fillRect(x + 8, Y - 4, 128 * Math.max(0, Math.min(1, v)), 8); }
  }
  targets(under) { // pontos de interesse para a bússola e para as setas
    const G = this.G, L = []; for (const p of G.players) if (p.id !== G.myId && !(p.f & 2)) L.push([p.x, p.y, css(p.c), p.n]); for (const p of G.pings) L.push([p.x, p.y, '#ffe040', p.from]);
    if (openAir(under)) for (const e of G.events || []) L.push([e.x, e.y, EV[e.k] || '#fff', e.n]);
    for (const q of G.npcs.values()) if (q.dn && q.x != null && layerOf(q.y) === under) L.push([q.x, q.y, '#ff6a55', q.n + ' caiu']);
    if (G.inv?.bp) L.push([G.inv.bp.x, G.inv.bp.y, '#e5a13d', 'Mochila']);
    if (under === 2 && G.meState?.o2 < G.meState?.om * 0.6) { const me = G.me, b = (this.s.view.vents || []).reduce((q, v) => { const d = Math.hypot(v[0] - me.x, v[1] - me.y); return !q || d < q[2] ? [v[0], v[1], d] : q; }, null); if (b) L.push([b[0], b[1], '#9fe8ff', 'Ar']); }
    return L;
  }
  compass(c, W, under, text) {
    const G = this.G, yaw = this.s.view.yaw, me = G.me, w = Math.min(440, W * (TOUCH ? 0.25 : 0.36)), y = 22, X = (a) => W / 2 + wrap(a - yaw) / 1.45 * w / 2, vis = (a) => Math.abs(wrap(a - yaw)) < 1.45, al = (a) => 1 - Math.pow(Math.abs(wrap(a - yaw)) / 1.45, 3);
    c.strokeStyle = 'rgba(236,231,216,.5)'; c.lineWidth = 1.5; for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12; if (!vis(a) || i % 6 === 0) continue; c.globalAlpha = al(a) * 0.8; c.beginPath(); c.moveTo(X(a), y - (i % 3 ? 3 : 6)); c.lineTo(X(a), y + (i % 3 ? 3 : 6)); c.stroke(); } c.globalAlpha = 1;
    [['E', 0], ['S', Math.PI / 2], ['O', Math.PI], ['N', -Math.PI / 2]].forEach(([n, a]) => { if (vis(a)) text(n, X(a), y, n === 'N' ? '#b8d04a' : '#ece7d8', 20, al(a), 700); });
    const mark = (x, yy, col, n) => { const a = Math.atan2(yy % WORLD - me.y % WORLD, x - me.x), off = Math.max(-1.45, Math.min(1.45, wrap(a - yaw))), px = W / 2 + off / 1.45 * w / 2; c.fillStyle = col; c.strokeStyle = 'rgba(0,0,0,.8)'; c.lineWidth = 2; c.beginPath(); if (Math.abs(off) >= 1.44) { const k = Math.sign(off); c.moveTo(px + k * 12, y); c.lineTo(px + k * 2, y - 7); c.lineTo(px + k * 2, y + 7); } else { c.moveTo(px, y + 11); c.lineTo(px - 6, y + 20); c.lineTo(px + 6, y + 20); } c.closePath(); c.stroke(); c.fill(); if (n) { const d = Math.round(Math.hypot(x - me.x, yy % WORLD - me.y % WORLD)); text(`${n} ${d} m${layerOf(yy) !== under ? layerOf(yy) < under ? ' ↑' : ' ↓' : ''}`, Math.max(w * 0.2, px), y + 30, col, 13); } };
    for (const m of G.hud.markers) if (layerOf(m.y) === under) mark(m.x, m.y, '#ffd040'); if (G.inv?.bed) mark(G.inv.bed.x, G.inv.bed.y, '#e0705c'); mark(CENTER, CENTER, '#8fbf3a'); for (const t of this.targets(under)) mark(...t);
  }
  cross(c, W, H) {
    const G = this.G, s = this.s, h = s.view.hit, me = G.me; if (G.dead || G.hud.panel || G.paused) { this.label(''); return; }
    const it = G.held(), d = it && G.items[it.id], gun = d?.kind === 'ranged', x = W / 2, y = H / 2, g = gun ? 7 + s.view.recoil * 9 : 4, col = h?.ent ? h.ent.k > 30 ? '#8fe070' : '#ff6a55' : '#fff'; c.lineCap = 'round';
    for (const [w, k] of [[4, 'rgba(0,0,0,.55)'], [2, col]]) { c.strokeStyle = k; c.lineWidth = w; c.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(x + a * g, y + b * g); c.lineTo(x + a * (g + (gun ? 7 : 3)), y + b * (g + (gun ? 7 : 3))); } c.stroke(); }
    if (this.hitT > 0) { c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { c.moveTo(x + a * 10, y + b * 10); c.lineTo(x + a * 16, y + b * 16); } c.stroke(); } c.lineCap = 'butt';
    // legenda do alvo e o que a tecla de interagir faz
    let n = '', bar = '', act = ''; const E = `<kbd>${keys.label('interagir')}</kbd> `;
    if (h?.ent?.k === 33) { const e = h.ent, near = carDist(e, me.x, me.y) < 1.1; n = 'Carro'; bar = `<i><b style="width:${Math.round(e.hp / 2.55)}%"></b></i>`; if (!e.hp) n += '<small>motor desfeito</small>'; if (near) act = E + (it?.id === 'combustivel' ? 'Abastecer' : it?.id === 'sucata' && e.hp < 255 ? `Reparar (2 sucatas${e.hp ? '' : ' e 1 componente'})` : atTrunk(e, me.x, me.y) ? 'Abrir a bagageira' : 'Entrar'); }
    else if (h?.ent?.k > 30) { const e = h.ent, q = G.npcs.get(e.id), near = Math.hypot(e.x - me.x, e.y - me.y) < 2.8, dog = e.k === 31, wild = !(e.f & 128); n = wild && dog ? 'Cão vadio' : esc(q?.n || '');
      if (q) { n += `<small class="calm">${q.dn ? 'sem forças' : JOB_NAME[q.j]}${!wild && q.f < 25 ? ', com fome' : ''}</small>`; if (q.hp < 100 || q.dn) bar = `<i><b style="width:${q.hp}%"></b></i>`; }
      if (near) act = e.f & 64 ? E + 'Levantar (1 ligadura)' : dog ? MEAT.has(it?.id) ? E + 'Dar carne' : wild ? '<small>dá-lhe carne</small>' : E + (q?.j === 'seguir' ? 'Mandar ficar' : 'Chamar') : wild ? E + 'Falar' : d?.kind === 'food' && !(d.inf > 6) && q?.f < 90 ? E + 'Dar comida' : E + 'Dar uma tarefa'; }
    else if (h?.ent) { const e = h.ent; n = e.k < 20 ? ZT[ZT_BY_ID[e.k]].name : ANIMALS[ANIMAL_BY_ID[e.k]]?.name || ''; const L = LIVESTOCK[ANIMAL_BY_ID[e.k]]; if (L) { if (e.f & 64) n += ' (cria)'; if (Math.hypot(e.x - me.x, e.y - me.y) < 2.8) act = FEED.has(it?.id) ? E + 'Alimentar' : e.f & 32 && L.verb ? E + L.verb : e.f & 128 ? '' : '<small>dá-lhe trigo, cenouras ou ração</small>'; } }
    else if (h?.o && Math.hypot(h.x - me.x, h.y - me.y) < 4) { const o = OBJECTS[h.o], hp = G.world.getH(h.tx, h.ty); n = o.name; if (o.tool === 'pick' && Math.hypot(h.x - me.x, h.y - me.y) < 2.6 && (d?.pick || 0) < o.tier) n += `<small>precisa de ${o.tier > 1 ? 'picareta de ferro' : 'picareta'}</small>`; if (o.hp > 10 && hp && hp < o.hp) bar = `<i><b style="width:${Math.round(hp / o.hp * 100)}%"></b></i>`; if (o.station && Math.hypot(h.x - me.x, h.y - me.y) < 3.4) act = `<kbd>${keys.label('inventario')}</kbd> Usar`; }
    const near = (o) => o.stair ? (o.stair > 0 ? 'Subir' : 'Descer') : o.wreck ? 'Reparar (4 componentes, 1 combustível)' : o.shop ? 'Negociar' : o.crop === 2 ? 'Colher' : o.relight ? 'Acender (1 madeira)' : o.door ? (o.open ? 'Fechar' : 'Abrir') : o.chest ? 'Abrir baú' : o.bed ? (G.time.ph === 'noite' || G.time.ph === 'crepusculo' ? 'Dormir' : 'Renascer aqui') : o.passage ? (o.passage > 0 ? 'Descer à mina' : 'Subir à superfície') : o.loot ? (o.loot === 'tesouro' ? 'Abrir o cofre' : 'Revistar') : o.lamp ? 'Tocar' : o.seal != null ? 'Acender' : o.push ? 'Empurrar' : o.lever ? 'Puxar' : o.tablet ? 'Ler' : o.note ? 'Ler' : o.generator || o.purifier ? 'Abastecer' : 'Interagir';
    const dn = G.players.find(p => p.id !== G.myId && p.f & 1 && Math.hypot(p.x - me.x, p.y - me.y) < 1.8); const dr = G.drops.reduce((b, q) => { const k = Math.hypot(q.x - me.x, q.y - me.y); return k < (b?.[1] ?? 1.7) ? [q, k] : b; }, null);
    if (dn) act = E + `(manter) Reanimar ${esc(dn.n)}`; else if (dr) act = E + `Apanhar ${dr[0].bp ? 'mochila' : esc(G.items[dr[0].it].name)}`; else if (h?.ent?.k > 30 && act) ; else if (h?.o && OBJECTS[h.o].interact && Math.hypot(h.x - me.x, h.y - me.y) < 2.4) act = E + near(OBJECTS[h.o]); else if (layerOf(me.y) === 0 && G.world.getT(Math.floor(me.x), Math.floor(me.y)) === T.AGUA_FUNDA) act = E + 'Mergulhar';
    if (G.pred.car) { n = bar = act = ''; }
    const fb = G.players.find(p => p.id === G.myId)?.fb; if (fb && fb[2]) act = '<b>PUXA!</b>';
    if (G.meState?.rv) act = ''; this.label((n ? `<b>${n}</b>` : '') + bar + (act ? `<span>${act}</span>` : ''));
  }
  label(h) { if (h !== this.lastAim) { this.lastAim = h; this.aimEl.innerHTML = h; } }
  arrows(c, W, H, under, at) { // vista 2D: setas nas bordas do ecrã
    const me = this.G.me; for (let [x, y, col, n] of this.targets(under)) {
      const d = Math.round(Math.hypot(x - me.x, y % WORLD - me.y % WORLD)); if (layerOf(y) !== under) { n += [' (superfície)', ' (cavernas)', ' (fundo do lago)', ' (1.º andar)', ' (2.º andar)'][layerOf(y)]; y += (under - layerOf(y)) * WORLD; } const p = at(x, y, 0), m = 34; if (p.x > m && p.y > m && p.x < W - m && p.y < H - m) continue;
      const a = Math.atan2(p.y - H / 2, p.x - W / 2), t = Math.min(Math.abs((W / 2 - m) / Math.cos(a)), Math.abs((H / 2 - m) / Math.sin(a))), sx = W / 2 + Math.cos(a) * t, sy = H / 2 + Math.sin(a) * t;
      c.save(); c.translate(sx, sy); c.rotate(a); c.fillStyle = col; c.strokeStyle = '#000'; c.lineWidth = 2; c.beginPath(); c.moveTo(13, 0); c.lineTo(-7, -9); c.lineTo(-7, 9); c.closePath(); c.fill(); c.stroke(); c.restore(); c.font = `600 14px ${F}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.85)'; const lx = sx - Math.cos(a) * 34, ly = sy - Math.sin(a) * 24; c.strokeText(`${n} ${d} m`, lx, ly); c.fillStyle = '#fff'; c.fillText(`${n} ${d} m`, lx, ly);
    }
  }
}
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
