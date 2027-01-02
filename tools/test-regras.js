// Testes das regras sem ecrã: cavernas, mapa revelado, trocas, estruturas do Tiled, voz e porta no router.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import dgram from 'node:dgram';
import WebSocket from 'ws';
import { startServer, readStructures, loadData } from '../server/server.js';
import { openPort } from '../server/upnp.js';
import { Generator, stepPlayer, lineOfSight } from '../shared/world.js';
import { lampNeighbours } from '../shared/sea.js';
import { LOOT, rollFish } from '../server/loot.js';
import { MAIN, DAILY } from '../server/quests.js';
import { ACHIEVEMENTS } from '../server/achievements.js';
import { TEMPLATES } from '../shared/structures.js';
import { encode, decode } from '../client/voice.js';
import { CROPS } from '../shared/crops.js';
import { O, T, OBJECTS, TERRAIN, CHUNK, CHUNKS, WORLD, VERSION } from '../shared/constants.js';

loadData();
const tests = []; const test = (n, f) => tests.push([n, f]);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rotbound-')); const wait = (ms) => new Promise(r => setTimeout(r, ms));
const host = (o = {}) => startServer({ port: 0, host: '127.0.0.1', seed: '7', lan: false, log: (m) => { if (/^Erro/.test(m)) console.log(m); }, ...o });
const fake = (g, name) => { const msgs = []; const p = g.addPlayer(name, (m) => msgs.push(m), true); p.msgs = msgs; return p; };
const join = (srv, name, pass) => new Promise((res) => {
  const ws = new WebSocket(`ws://127.0.0.1:${srv.port}`), c = { ws, bin: [] };
  ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', name, pass, ver: VERSION })));
  ws.on('message', (d, b) => { if (b) return c.bin.push(d); const m = JSON.parse(d); if (m.t === 'welcome') { c.w = m; res(c); } if (m.t === 'reject') { c.reject = m.reason; res(c); } });
});

test('estruturas do Tiled: todas legíveis e com letras conhecidas', () => {
  const d = readStructures(); assert.equal(Object.keys(TEMPLATES).length, Object.keys(d.mapas).length); assert.ok(Object.keys(TEMPLATES).length >= 11);
  for (const [n, t] of Object.entries(TEMPLATES)) assert.ok(t.rows.join('').trim().length > 20, n);
});
test('cavernas: cada mina tem escada por baixo e dá para outra mina sem picareta', () => {
  for (const seed of [7, 99]) {
    const g = new Generator(seed), es = []; for (let cy = 0; cy < CHUNKS; cy++) for (let cx = 0; cx < CHUNKS; cx++) { const e = g.caves.entranceIn(cx, cy); if (e) es.push(e); }
    assert.ok(es.length > 40);
    const cs = new Map(), at = (x, y) => { const k = (x >> 5) + ',' + (y >> 5); if (!cs.has(k)) cs.set(k, g.generate(x >> 5, y >> 5)); const c = cs.get(k), i = (y & 31) * CHUNK + (x & 31); return [c.t[i], c.o[i]]; };
    const e = es[es.length >> 1];
    assert.equal(at(e.x, e.y)[1], O.ENTRADA_MINA); assert.equal(at(e.x, e.y + WORLD)[1], O.ESCADA);
    const near = es.filter(q => q !== e).sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y))[0];
    const seen = new Set([e.x + ',' + (e.y + WORLD)]), q = [[e.x, e.y + WORLD]]; let hit = false;
    for (let i = 0; i < q.length && !hit && i < 80000; i++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = q[i][0] + dx, y = q[i][1] + dy, k = x + ',' + y; if (seen.has(k)) continue; const [t, o] = at(x, y); if (TERRAIN[t].solid || OBJECTS[o].solid) continue;
      seen.add(k); q.push([x, y]); if (x === near.x && y === near.y + WORLD) hit = true;
    }
    assert.ok(hit, 'mina vizinha inalcançável');
  }
});
test('descer, subir, mortos-vivos lá em baixo e mapa gravado', async () => {
  const save = path.join(tmp, 'a.json'); let srv = await host({ savePath: save }); let g = srv.game; const p = fake(g, 'Ana');
  const e = g.nearestEntrance(p); p.x = e.x + 0.5; p.y = e.y + 1.5; for (let i = 0; i < 20; i++) { g.step(); g.outbound(() => {}); }
  g.interact(p, e.x + 0.5, e.y + 0.5); assert.ok(p.y > WORLD && !g.world.solid(Math.floor(p.x), Math.floor(p.y)));
  let z = 0; for (let i = 0; i < 1400 && !z; i++) { p.hp = 100; p.infection = 0; g.step(); g.outbound(() => {}); z = g.countZ(); } assert.ok(z > 0, 'sem zombies nas cavernas');
  const n = (q) => q.explored.reduce((a, v) => a + v.toString(2).replaceAll('0', '').length, 0), ex = n(p); assert.ok(ex >= 49 + 9, 'explorados: ' + ex);
  g.interact(p, e.x + 0.5, e.y + WORLD + 0.5); assert.equal(p.y > WORLD, false);
  g.removePlayer(p.id); await srv.close();
  srv = await host({ savePath: save }); g = srv.game; const p2 = fake(g, 'Ana'); assert.equal(n(p2), ex);
  const sent = []; g.handle(p2, { t: 'mapq', l: [0, (p2.x >> 5) + (p2.y >> 5) * CHUNKS, 'x', -1, 1e9] }); assert.equal(p2.mapQ.length, 1);
  g.sendMap(p2, (q, b) => sent.push(b)); assert.ok(sent.length + p2.msgs.filter(m => m.t === 'mapg').length === 1); await srv.close();
});
test('o chefe não desaparece quando o jogador desce', async () => {
  const srv = await host(), g = srv.game, p = fake(g, 'Ana'), e = g.nearestEntrance(p); const b = g.spawnZombie('rei', p.x + 10, p.y);
  p.x = e.x + 0.5; p.y = e.y + WORLD + 1.5; for (let i = 0; i < 60; i++) { p.hp = 100; g.step(); g.outbound(() => {}); } assert.ok(g.entities.has(b.id)); await srv.close();
});
test('troca: nada se perde nem se duplica', async () => {
  const srv = await host(), g = srv.game, a = fake(g, 'Ana'), b = fake(g, 'Bruno'); b.x = a.x + 1; b.y = a.y;
  const tot = (id) => [a, b].reduce((s, p) => s + g.count(p, id) + (p.trade ? p.trade.side[p.id].offer.reduce((q, i) => q + (i?.id === id ? i.n : 0), 0) : 0), 0);
  const open = () => { g.trades.handle(a, { a: 'ask' }); g.trades.handle(b, { a: 'ask' }); assert.ok(a.trade && a.trade === b.trade); };
  const slot = (p, id) => p.inv.findIndex(i => i?.id === id); g.addItem(a, 'madeira', 30); g.addItem(b, 'lingote', 5);
  open(); g.handle(a, { t: 'quick', from: { c: 'p', i: slot(a, 'madeira') } }); g.handle(b, { t: 'inv', from: { c: 'p', i: slot(b, 'lingote') }, to: { c: 't', i: 3 } });
  assert.equal(g.count(a, 'madeira'), 0); assert.equal(tot('madeira'), 30);
  const v = a.trade.v; g.trades.confirm(a, true, v); assert.equal(a.trade.side[a.id].ok, false, 'confirmou logo a seguir a uma mudança');
  a.trade.at = 0; g.trades.confirm(a, true, v); g.handle(b, { t: 'quick', from: { c: 't', i: 3 } }); assert.equal(a.trade.side[a.id].ok, false, 'a mudança tem de anular a confirmação');
  g.trades.confirm(a, true, v); assert.equal(a.trade.side[a.id].ok, false, 'confirmou uma oferta antiga');
  g.handle(b, { t: 'quick', from: { c: 'p', i: slot(b, 'lingote') } }); a.trade.at = 0; g.trades.confirm(a, true, a.trade.v); g.trades.confirm(b, true, b.trade.v);
  assert.equal(a.trade, null); assert.equal(g.count(a, 'lingote'), 5); assert.equal(g.count(b, 'madeira'), 30);
  open(); g.handle(b, { t: 'quick', from: { c: 'p', i: slot(b, 'madeira') } }); b.x += 20; g.step(); assert.equal(a.trade, null); assert.equal(g.count(b, 'madeira'), 30);
  b.x = a.x + 1; open(); g.handle(b, { t: 'quick', from: { c: 'p', i: slot(b, 'madeira') } }); g.removePlayer(b.id); assert.ok(g.savedPlayers.Bruno.inv.some(i => i?.id === 'madeira' && i.n === 30));
  for (const i of [0.5, 'map', NaN, -1, 99]) g.handle(a, { t: 'inv', from: { c: 'p', i: 0 }, to: { c: 'p', i } }); assert.ok(a.inv[0]); await srv.close();
});
test('rede: voz reencaminhada, palavra-passe limitada e mensagens estragadas', async () => {
  const srv = await host({ password: 'segredo' }); const a = await join(srv, 'Ana', 'segredo'), b = await join(srv, 'Bruno', 'segredo');
  const pk = Buffer.alloc(328, 7); pk[0] = 4; a.ws.send(pk); a.ws.send(Buffer.alloc(900, 4)); a.ws.send(JSON.stringify({ t: 'i', s: 'x', mx: 'NaN', ax: null, fire: true })); await wait(250);
  const got = b.bin.filter(d => d[0] === 4); assert.equal(got.length, 1); assert.equal(got[0].readUInt32LE(1), a.w.id); assert.equal(got[0].length, 332); assert.equal(a.bin.filter(d => d[0] === 4).length, 0);
  assert.ok([...srv.game.players.values()].every(p => Number.isFinite(p.x) && Number.isFinite(p.input.ax)));
  assert.equal((await fetch(`http://127.0.0.1:${srv.port}/%E0%A4%A`)).status, 400); assert.equal((await fetch(`http://127.0.0.1:${srv.port}/client/..%2fpackage.json`)).status, 404);
  let r; for (let i = 0; i < 6; i++) r = await join(srv, 'Zé' + i, 'errada'); assert.match(r.reject, /tentativas/); await srv.close();
});
test('comandos só para o anfitrião', async () => {
  const srv = await host(), g = srv.game, p = fake(g, 'Ana'); p.isLocal = false; g.chat(p, '/dar lingote 5'); assert.equal(g.count(p, 'lingote'), 0); p.isLocal = true; g.chat(p, '/dar lingote 5'); assert.equal(g.count(p, 'lingote'), 5); await srv.close();
});
test('voz: compressão com pouca perda', () => {
  const x = Float32Array.from({ length: 6400 }, (_, i) => Math.sin(i / 9) * 0.4 + Math.sin(i / 23) * 0.2), y = decode(encode(x, { p: 0, i: 0 }), { p: 0, i: 0 });
  let s = 0, e = 0; for (let i = 200; i < x.length; i++) { s += x[i] ** 2; e += (x[i] - y[i]) ** 2; } assert.ok(10 * Math.log10(s / e) > 20);
});
// router a fingir: responde ao SSDP e ao SOAP como um router verdadeiro
async function router({ ip = '203.0.113.9', permanentOnly = false, busy = [] } = {}) {
  const maps = new Map(), type = 'urn:schemas-upnp-org:service:WANIPConnection:1';
  const web = http.createServer((q, r) => {
    if (q.url === '/d.xml') return r.end(`<root><service><serviceType>${type}</serviceType><controlURL>/ctl</controlURL></service></root>`);
    let b = ''; q.on('data', c => b += c).on('end', () => {
      const v = (t) => b.match(new RegExp(`<${t}>([^<]*)<`))?.[1], err = (c) => { r.statusCode = 500; r.end(`<errorCode>${c}</errorCode><errorDescription>x</errorDescription>`); };
      if (b.includes('GetExternalIPAddress')) return r.end(`<NewExternalIPAddress>${ip}</NewExternalIPAddress>`);
      const p = +v('NewExternalPort'); if (b.includes('DeletePortMapping')) { maps.delete(p); return r.end('<ok/>'); }
      if (permanentOnly && v('NewLeaseDuration') !== '0') return err(725); if (busy.includes(p)) return err(718);
      maps.set(p, { to: v('NewInternalClient') + ':' + v('NewInternalPort') }); r.end('<ok/>');
    });
  });
  await new Promise(r => web.listen(0, '127.0.0.1', r)); const udp = dgram.createSocket('udp4'); await new Promise(r => udp.bind(0, '127.0.0.1', r));
  udp.on('message', (m, f) => udp.send(`HTTP/1.1 200 OK\r\nLOCATION: http://127.0.0.1:${web.address().port}/d.xml\r\n\r\n`, f.port, f.address));
  return { maps, opts: { host: '127.0.0.1', port: udp.address().port, wait: 1500 }, close() { web.close(); web.closeAllConnections(); udp.close(); } };
}
test('internet: abre e fecha a porta no router', async () => {
  const r = await router({ permanentOnly: true, busy: [7777] }); const m = await openPort(7777, r.opts); assert.equal(m.address, '203.0.113.9:7778'); assert.equal(r.maps.get(7778).to, '127.0.0.1:7777');
  await m.close(); assert.equal(r.maps.size, 0); r.close();
  const c = await router({ ip: '100.80.1.2' }); await assert.rejects(openPort(7777, c.opts), (e) => e.cgnat === true); c.close();
  await assert.rejects(openPort(7777, { host: '127.0.0.1', port: 9, wait: 200 }), /UPnP/);
});
test('internet: exige palavra-passe e fecha com o mundo', async () => {
  const r = await router(); const srv = await host({ upnp: r.opts }); assert.equal((await srv.openNet({ password: 'abc' })).ok, false); assert.equal(r.maps.size, 0);
  const o = await srv.openNet({ password: 'segredo' }); assert.ok(o.ok, o.error); assert.match(o.address, /^203\.0\.113\.9:\d+$/); assert.equal(r.maps.size, 1);
  assert.match((await join(srv, 'Zé', '')).reject, /Palavra-passe/); await srv.close(); assert.equal(r.maps.size, 0); r.close();
});
// lago com a ruína pedida, e um jogador à superfície por cima dela
const lake = (srv, kind) => { const g = srv.game, p = fake(g, 'Mergulhador'), s = g.world.gen.sea.nearest(1024, 1024, kind, 20); p.x = s.x + s.w / 2; p.y = s.y + s.h / 2; p.z = 0; return { g, p, s, D: WORLD * 2 }; };
const run = (g, p, n, inp = {}) => { for (let i = 0; i < n; i++) { p.inputs.push({ s: ++p.lastSeq, mx: 0, my: 0, a: 0, ax: p.x, ay: p.y, ...inp }); g.updatePlayer(p, 0.05); } };
test('mergulho: nadar, descer, gastar ar, bolhas, afogar e voltar a subir', async () => {
  const srv = await host(); try {
    const { g, p, D } = lake(srv, 'naufragio'); assert.equal(g.world.getT(Math.floor(p.x), Math.floor(p.y)), T.AGUA_FUNDA);
    const x0 = p.x; run(g, p, 20, { mx: 1 }); assert.ok(p.x - x0 > 2 && p.x - x0 < 4, 'nada devagar'); assert.ok(p.stamina < 99, 'nadar cansa');
    g.interact(p, p.x, p.y); assert.ok(p.y >= D, 'mergulhou'); assert.ok(p.msgs.some(m => m.t === 'pass' && m.to === 2)); assert.ok(g.stats['visit:lago']);
    run(g, p, 200); assert.ok(p.z < 3.5, 'afunda devagar'); assert.ok(p.air < 26 && p.air > 24, 'gasta ar: ' + p.air); run(g, p, 40, { mz: -1 }); assert.ok(p.z < 0.1 || p.z > 2.5);
    g.setTile(Math.floor(p.x), Math.floor(p.y), O.BOLHAS, 1000); run(g, p, 20); assert.equal(p.air, 35, 'as bolhas enchem'); g.setTile(Math.floor(p.x), Math.floor(p.y), 0, 0);
    p.air = 0; const hp = p.hp; run(g, p, 40); assert.ok(p.hp < hp - 10, 'afoga-se'); p.hp = 100;
    run(g, p, 60, { jump: true }); assert.ok(p.y < WORLD, 'volta à superfície'); run(g, p, 20); assert.equal(p.air, 35);
    p.inv[0] = g.newItem('barbatanas', 1); p.inv[1] = g.newItem('mascara', 1); p.inv[2] = g.newItem('garrafa_ar', 1); for (const i of [0, 1, 2]) g.invQuick(p, { c: 'p', i });
    assert.deepEqual(p.armor.map(a => a?.id), ['mascara', 'garrafa_ar', 'barbatanas']); assert.equal(g.airMax(p), 180); run(g, p, 2); assert.equal(p.fins, 1);
    g.invMove(p, { c: 'a', i: 0 }, { c: 'a', i: 1 }); assert.equal(p.armor[0].id, 'mascara', 'cada peça no seu lugar');
  } finally { srv.close(); }
});
test('enigmas: pilares por ordem, lanternas e estátuas abrem a câmara', async () => {
  const srv = await host(); try {
    const g = srv.game, p = fake(g, 'Sabio'); const at = (s, x, y) => { p.x = x + 0.5; p.y = y + 0.5 + s.oy; p.z = 0; }, W = WORLD * 2;
    const use = (s, [x, y], from) => { at(s, x + from[0], y + from[1]); g.interact(p, x + 0.5, y + s.oy + 0.5); };
    const site = (k) => { const q = g.world.gen.sea.nearest(1024, 1024, k, 20), s = g.world.gen.sea.ruinAt(q.x, q.y + W); g.world.chunkAt(s.x, s.y + W); return s; }, door = (s) => g.world.getO(s.door[0], s.door[1] + s.oy);
    let s = site('selos'); const pil = []; s.cells.forEach((c, i) => { if (c >= '0' && c <= '3') pil[+c] = [s.x + i % s.w, s.y + (i / s.w | 0)]; });
    use(s, pil[s.order[1]], [0, 1]); assert.equal(g.entities.size, 1, 'errar acorda um guarda'); for (const q of s.order) use(s, pil[q], [0, 1]); assert.equal(door(s), 0);
    // a câmara abre e o cofre dá tesouro
    const K = s.cells.indexOf('K'), kx = s.x + K % s.w, ky = s.y + (K / s.w | 0), up = s.door[1] > ky ? 1 : -1; at(s, kx, ky + up); g.interact(p, kx + 0.5, ky + s.oy + 0.5); assert.ok(g.count(p, 'perola') >= 2); assert.ok(g.stats['loot:tesouro']);
    s = site('luzes'); let sol = null; for (let m = 0; m < 512 && !sol; m++) { const on = [...s.on]; for (let i = 0; i < 9; i++) if (m >> i & 1) for (const n of lampNeighbours(i)) on[n] = !on[n]; if (on.every(Boolean)) sol = m; }
    for (let i = 0; i < 9; i++) if (sol >> i & 1) use(s, s.lamps[i], [1, 0]); assert.equal(door(s), 0);
    s = site('estatuas'); const fx = s.cells[4 * s.w + 4] === 'T' || s.cells[6 * s.w + 4] === 'T' ? 1 : -1, fy = s.cells.indexOf('K') < 40 ? 1 : -1, P = (i, j) => [s.x + (fx > 0 ? i : 12 - i), s.y + (fy > 0 ? j : 10 - j)], push = (i, j, a, b) => use(s, P(i, j), [a * fx, b * fy]);
    push(4, 6, 1, 0); push(3, 6, 0, 1); push(9, 7, 0, 1); push(9, 6, 0, 1); push(8, 9, 0, 1); assert.equal(door(s), O.SELO); use(s, P(8, 4), [0, 1]); assert.equal(g.world.getO(...[P(4, 6)[0], P(4, 6)[1] + W]), O.ESTATUA, 'a alavanca repõe');
    push(4, 6, 1, 0); push(3, 6, 0, 1); push(9, 7, 0, 1); push(9, 6, 0, 1); push(8, 9, 0, 1); push(8, 8, 0, 1); push(8, 7, 1, 0); push(7, 7, 1, 0); assert.equal(door(s), 0); assert.equal(g.stats['puzzlekind:*'], 3);
  } finally { srv.close(); }
});
test('mergulho: o anfitrião aceita nadar para cima e para baixo', async () => {
  const srv = await host(); try { const { g, p } = lake(srv, 'selos'); p.inputs.length = 0; g.onInput(p, { s: 1, mx: 0, my: 0, mz: -0.5, a: 0 }); assert.equal(p.inputs[0].mz, -0.5); g.onInput(p, { s: 2, mz: 99 }); assert.equal(p.inputs[1].mz, 1); } finally { srv.close(); }
});
test('pesca: lança, espera, puxa na altura certa e gasta isco', async () => {
  const srv = await host(); try {
    const { g, p } = lake(srv, 'selos'); p.inv[0] = g.newItem('cana_pesca', 1); p.inv[1] = g.newItem('isco', 3); p.sel = 0;
    const click = () => { p.cd = 0; run(g, p, 1, { fire: true, ax: p.x + 4, ay: p.y }); run(g, p, 1); }; click(); assert.ok(p.fishing); assert.equal(g.count(p, 'isco'), 2);
    click(); assert.equal(p.fishing, null, 'puxar cedo não dá nada'); click(); let n = 0; while (!(p.fishing.bite > 0) && n++ < 400) { p.stamina = 100; run(g, p, 1); } assert.ok(p.fishing.bite > 0); click(); assert.equal(g.stats['fish:*'], 1); assert.equal(p.inv[0].d, 59);
    const all = new Set(); for (const b of ['lago', 'pantano', 'caverna']) for (let i = 0; i < 4000; i++) all.add(rollFish(b, { deep: i & 1, night: i & 2, rot: i & 4, luck: 3 })); for (const id in g.items) if (g.items[id].fish) assert.ok(all.has(id), id); for (const id of all) assert.ok(g.items[id], id);
  } finally { srv.close(); }
});
const field = (srv) => { // jogador num prado limpo, com o chão todo de relva à volta
  const g = srv.game, p = g.addPlayer('Quim', () => {}, true), w = g.world; p.x = 1000.5; p.y = 1000.5; w.rot.radius = 0; for (let y = 975; y < 1026; y++) for (let x = 975; x < 1026; x++) { const c = w.chunkAt(x, y), i = (y % CHUNK) * CHUNK + x % CHUNK; c.t[i] = T.RELVA; c.o[i] = 0; } g.entities.clear(); g.clock = 100; return { g, p, w };
};
test('tempo: a chuva apaga fogueiras ao relento, rega a horta e o raio queima árvores', async () => {
  const srv = await host(); try {
    const { g, p, w } = field(srv); g.setTile(1003, 1000, O.FOGUEIRA); g.setTile(1006, 1000, O.FOGUEIRA); g.setTile(1007, 1000, O.PAREDE_MADEIRA); g.setTile(1006, 1001, O.PAREDE_MADEIRA); g.setTerrain(1000, 1003, T.HORTA);
    g.weather.set('chuva', 999); for (let i = 0; i < 2400; i++) { g.tick++; g.weather.update(1 / 20); g.farm.update(1 / 20); } assert.equal(w.getO(1003, 1000), O.FOGUEIRA_APAGADA); assert.equal(w.getO(1006, 1000), O.FOGUEIRA, 'abrigada'); assert.equal(w.getT(1000, 1003), T.HORTA_MOLHADA);
    g.addItem(p, 'madeira', 1); p.x = 1002.5; g.interact(p, 1003.5, 1000.5); assert.equal(w.getO(1003, 1000), O.FOGUEIRA); g.setTile(1015, 1000, O.ARVORE); g.weather.strike(1015, 1001); assert.equal(w.getO(1015, 1000), O.ARVORE_MORTA);
  } finally { srv.close(); }
});
test('sobreviventes: recrutar, lutar, guardar, recolher, tratar da quinta, comer e cair', async () => {
  const srv = await host(); try {
    const { g, p, w } = field(srv), P = g.people, run = (s, f) => { for (let i = 0; i < s * 20; i++) { g.tick++; g.buildHash(); for (const e of [...g.entities.values()]) if (!e.dead) { if (e.kind === 'n') P.tick(e, 1 / 20); else if (e.kind === 'z') g.updateZombie(e, 1 / 20); } if (f?.()) return true; } return false; }; g.phase = 'dia';
    const e = P.make('sobrevivente', 1003.5, 1000.5); e.seen = true; const z = g.spawnZombie('errante', 1006, 1000.5); g.buildHash(); p.x = 1002.5; g.interact(p, e.x, e.y); assert.ok(!e.tame, 'não vem com zombies por perto'); g.entities.delete(z.id); g.buildHash(); g.interact(p, e.x, e.y); assert.ok(e.tame); assert.equal(e.job, 'seguir');
    // segue por uma porta fechada, fecha-a atrás de si e não sai pela parede
    for (let y = 995; y <= 1005; y++) g.setTile(1008, y, O.PAREDE_MADEIRA); for (let x = 1008; x < 1018; x++) { g.setTile(x, 995, O.PAREDE_MADEIRA); g.setTile(x, 1005, O.PAREDE_MADEIRA); } for (let y = 995; y <= 1005; y++) g.setTile(1017, y, O.PAREDE_MADEIRA); g.setTile(1008, 1003, O.PORTA_MADEIRA);
    p.x = 1013.5; p.y = 998.5; assert.ok(run(12, () => Math.hypot(e.x - p.x, e.y - p.y) < 3.5 && e.x > 1009.5), 'entrou na casa'); run(3); assert.equal(w.getO(1008, 1003), O.PORTA_MADEIRA, 'porta fechada');
    // guarda: mata quem se aproxima; balas do jogador não o atingem
    P.order(p, { id: e.id, a: 'guardar' }); const z2 = g.spawnZombie('errante', 1015, 1003.5, { elite: false }); z2.hp = 30; assert.ok(run(15, () => z2.dead), 'matou o zombie'); g.buildHash(); assert.ok(![...g.queryEnts(e.x, e.y, 3)].includes(e));
    // os zombies também lhes batem; cai e levanta-se com uma ligadura
    e.hp = 5; P.hurt(e, 50, null); assert.ok(e.dn > 0); p.x = e.x + 1; p.y = e.y; g.interact(p, e.x, e.y); assert.ok(e.dn > 0, 'sem ligadura não'); g.addItem(p, 'ligadura', 1); p.sel = 7; g.interact(p, e.x, e.y); assert.equal(e.dn, 0); assert.equal(g.count(p, 'ligadura'), 0);
    // recolher: enche o baú
    p.x = 1000.5; p.y = 1000.5; e.x = 1001.5; e.y = 1000.5; g.setTile(998, 1000, O.BAU); for (const [x, y] of [[995, 995], [1002, 993], [1004, 1006]]) g.setTile(x, y, O.ARVORE); P.order(p, { id: e.id, a: 'recolher' }); e.food = 100;
    assert.ok(run(90, () => g.meta.get('998,1000')?.chest?.some(s => s?.id === 'madeira' && s.n >= 9)), 'madeira no baú'); assert.ok(g.regrow.length >= 3);
    // come do baú
    g.meta.get('998,1000').chest[5] = g.newItem('pao', 3); e.food = 30; run(11); assert.ok(e.food > 60, 'comeu'); assert.equal(g.meta.get('998,1000').chest[5].n, 2);
    // quinta: rega, colhe e volta a semear
    const c = CROPS.trigo; for (let i = 0; i < 4; i++) { g.setTerrain(1000 + i, 1004, T.HORTA); g.setTile(1000 + i, 1004, c.o + (i < 2 ? 2 : 0)); g.farm.crops.set(`${1000 + i},1004`, i < 2 ? 9999 : 0); } P.order(p, { id: e.id, a: 'quinta' });
    assert.ok(run(40, () => g.meta.get('998,1000').chest.some(s => s?.id === c.out)), 'trigo no baú'); assert.equal(w.getO(1000, 1004), c.o); assert.equal(w.getT(1003, 1004), T.HORTA_MOLHADA);
    // gravar e repor
    const st = JSON.parse(JSON.stringify(P.state())); g.entities.clear(); P.restore(st); const r = P.team()[0]; assert.equal(r.name, e.name); assert.equal(r.job, 'quinta');
    r.food = 0; r.starve = 1e6; g.meta.get('998,1000').chest.fill(null); run(0.1); assert.equal(P.team().length, 0, 'foi-se com fome');
  } finally { srv.close(); }
});
test('cão: ganhar confiança, seguir, morder, mandar ficar e descansar em vez de morrer', async () => {
  const srv = await host(); try {
    const { g, p } = field(srv), P = g.people, d = P.make('cao', 1002, 1000.5), run = (s, f) => { for (let i = 0; i < s * 20; i++) { g.tick++; g.buildHash(); for (const e of [...g.entities.values()]) if (!e.dead) { if (e.kind === 'n') P.tick(e, 1 / 20); else g.updateZombie(e, 1 / 20); } if (f?.()) return true; } return false; }; g.phase = 'dia';
    p.inv[7] = g.newItem('carne_crua', 5); p.sel = 7; for (let i = 0; i < 3; i++) g.interact(p, d.x, d.y); assert.ok(d.tame); assert.equal(p.inv[7].n, 2); p.x = 1012; assert.ok(run(6, () => Math.hypot(d.x - p.x, d.y - p.y) < 3));
    const z = g.spawnZombie('errante', p.x + 5, p.y, { elite: false }); z.hp = 25; assert.ok(run(10, () => z.dead)); g.drops.clear(); p.sel = 6; p.x = d.x + 1; p.y = d.y; g.interact(p, d.x, d.y); assert.equal(d.job, 'ficar'); const x = d.x; p.x += 15; run(3); assert.ok(Math.abs(d.x - x) < 3);
    P.hurt(d, 999, null); assert.ok(d.dn > 0); run(61); assert.ok(!d.dead && d.hp > 0 && !(d.dn > 0)); const l = P.list()[0]; assert.equal(l.k, 1);
    assert.ok(g.events.start('sobrevivente') !== undefined); g.step(); g.encodeEntities(p);
  } finally { srv.close(); }
});
test('andares: mapas, subir, descer, disparar da janela, zombies na escada, construir e saltar', async () => {
  for (const [n, t] of Object.entries(TEMPLATES)) for (const u of t.up || []) { assert.equal(u.length, t.rows.length, n); for (const r of u) assert.equal(r.length, t.rows[0].length, n); }
  const srv = await host(); try {
    const { g, p, w } = field(srv), up = (y) => y + WORLD * 3, clear = () => { for (const e of [...g.entities.values()]) g.entities.delete(e.id); };
    // casa gerada: há uma escada na rua e a saída por cima, no mesmo sítio
    let hit = null; for (let cy = 20; cy < 44 && !hit; cy++) for (let cx = 20; cx < 44 && !hit; cx++) { w.ensure(cx, cy); const c = w.chunks.get(cx + cy * CHUNKS), i = c.o.indexOf(O.ESCADA_CASA); if (i >= 0) hit = [cx * CHUNK + i % CHUNK, cy * CHUNK + (i / CHUNK | 0)]; } assert.ok(hit); w.ensure(hit[0] / CHUNK | 0, up(hit[1]) / CHUNK | 0); assert.equal(w.getO(hit[0], up(hit[1])), O.ESCADA_TOPO);
    // escada feita pelo jogador
    p.inv[7] = g.newItem('escada_casa', 2); p.sel = 7; g.place(p, 1003, 1000); assert.equal(w.getO(1003, 1000), O.ESCADA_CASA); assert.equal(w.getO(1003, up(1000)), O.ESCADA_TOPO); assert.equal(w.getT(1002, up(999)), T.SOALHO);
    p.x = 1002.2; g.interact(p, 1003.5, 1000.5); assert.ok(p.y > WORLD * 3, 'subiu'); assert.equal(p.msgs, undefined);
    p.inv[7] = g.newItem('soalho', 10); const fx = Math.floor(p.x), fy = Math.floor(p.y); g.place(p, 1001, fy); assert.equal(w.getT(1001, fy), T.SOALHO); g.place(p, 998, fy); assert.equal(w.getT(998, fy), T.VAZIO, 'sem apoio não');
    p.inv[7] = g.newItem('janela', 2); g.place(p, 1001, fy); assert.equal(w.getO(1001, fy), O.JANELA);
    // da janela acerta-se na rua
    clear(); p.x = 1002.5; p.y = fy + 0.5; const z = g.spawnZombie('errante', 995.5, fy % WORLD + 0.5, { elite: false }); g.buildHash(); const r = g.raycast(p.x - 0.4, p.y, Math.PI, 15, p); assert.equal(r.ent, z); assert.equal(g.nearestPlayer(z.x, z.y).p, p);
    // o zombie sobe atrás do jogador
    g.clock = 100; z.night = false; let up2 = false; for (let i = 0; i < 20 * 25 && !up2; i++) { p.hp = 100; z.aggro = 9; z.nx = z.x; z.ny = z.y; g.step(); up2 = z.y > WORLD * 3; } assert.ok(up2, 'o zombie subiu'); clear();
    g.encodeEntities(p); g.setTile(1001, fy, 0, 0); p.x = 1001.5; p.y = fy + 0.5; p.hp = 100; g.interact(p, 1000.5, fy + 0.5); assert.ok(p.y < WORLD, 'saltou'); assert.ok(p.hp < 100 && p.hp > 50);
    // desmontar a escada tira a saída
    p.x = 1002.2; p.y = 1000.5; g.collect(p, 1003, 1000); assert.equal(w.getO(1003, up(1000)), 0);
  } finally { srv.close(); }
});
test('carros: reparar, conduzir, prever, atropelar, bater, bagageira, boleia, sair e gravar', async () => {
  const save = path.join(os.tmpdir(), `rb-carro-${process.pid}.json`), srv = await host({ savePath: save }); try {
    const { g, p, w } = field(srv), drive = (n, mx, my, jump) => { for (let i = 0; i < n; i++) { p.inputs.push({ s: ++sq, mx, my, jump, a: 0, ax: 0, ay: 0 }); g.step(); } }; let sq = 0; g.clock = 200; g.spawnZombie = ((f) => (...a) => a[3]?.test ? f.apply(g, a) : null)(g.spawnZombie);
    p.x = 1001.9; g.setTile(1003, 1000, O.CARRO_AVARIADO); g.interact(p, 1003.5, 1000.5); assert.equal(w.getO(1003, 1000), O.CARRO_AVARIADO, 'sem peças não'); g.addItem(p, 'componente', 4); g.addItem(p, 'combustivel', 2); p.sel = 7; p.inv[7] = null; g.interact(p, 1003.5, 1000.5); assert.equal(w.getO(1003, 1000), 0); assert.equal(g.count(p, 'componente'), 0); assert.equal(g.stats['car:*'], 1);
    const c = [...g.cars.all()][0]; assert.ok(c.f > 0 && c.h > 0); c.a = 0; c.x = 990; c.y = 1000.5; p.x = 990; p.y = 1002; g.cars.list();
    // a pé não se atravessa
    for (let i = 0; i < 30; i++) { p.inputs.push({ s: ++sq, mx: 0, my: -1, a: 0, ax: 0, ay: 0 }); g.step(); } assert.ok(p.y > 1001.5, 'travado pelo carro');
    g.interact(p, 990, 1000.5); assert.equal(p.car?.s, 0); const y0 = c.y, fuel = c.f, q = { x: p.x, y: p.y, car: { ...p.car } }; // o cliente prevê o mesmo caminho
    for (let i = 0; i < 40; i++) { const inp = { s: ++sq, mx: i > 20 ? 0.5 : 0, my: -1, a: 0, ax: 0, ay: 0 }; stepPlayer(q, inp, w, 1 / 20); p.inputs.push(inp); g.step(); }
    assert.ok(c.x > 996 && c.y > y0 + 0.2, `andou ${c.x}, ${c.y}`); assert.ok(Math.hypot(q.x - p.x, q.y - p.y) < 1e-6, 'previsão certa'); assert.ok(c.f < fuel); assert.equal(p.x, c.x);
    g.interact(p); assert.ok(p.car, 'em andamento não se sai'); drive(40, 0, 0, true); assert.equal(c.v, 0);
    // atropelar
    c.x = p.x = 985; c.y = p.y = 1000.5; c.a = p.car.a = 0; const z = g.spawnZombie('errante', 995, 1000.5, { test: 1, elite: false }); g.updateZombie = () => {}; drive(45, 0, -1); assert.ok(z.dead || z.hp < z.maxHp * 0.3, 'atropelado'); g.entities.delete(z.id);
    // bater numa parede
    c.x = p.x = 985; for (let y = 996; y < 1006; y++) g.setTile(1000, y, O.PAREDE_BETAO, 9999); const h = c.h; drive(50, 0, -1); assert.ok(c.h < h, 'estragou-se'); assert.ok(c.x < 999, 'não atravessou'); for (let y = 996; y < 1006; y++) g.setTile(1000, y, 0, 0);
    // a chapa aguenta pelo condutor
    const hp = p.hp, h2 = c.h; g.hurtPlayer(p, 20, { x: 1, y: 1, def: {} }); assert.equal(p.hp, hp); assert.ok(c.h < h2);
    // boleia: amigo e sobrevivente
    drive(30, 0, 0, true); g.drops.clear(); const r = fake(g, 'Rui'); r.x = c.x; r.y = c.y + 1.3; g.interact(r, c.x, c.y); assert.equal(r.car?.s, 1); const e = g.people.make('sobrevivente', c.x - 3, c.y + 2, { tame: 1, lead: 'Quim', job: 'seguir' }); g.step(); assert.equal(e.ride, c.id); drive(20, 0, -1); assert.equal(r.x, c.x); assert.ok(Math.abs(e.x - c.x) < 1);
    drive(60, 0, 0, true); g.interact(r); g.interact(p); assert.ok(!p.car && !r.car); g.step(); assert.equal(e.ride, 0); assert.ok(!w.solid(Math.floor(p.x), Math.floor(p.y)));
    // abastecer, reparar e bagageira
    e.x += 12; p.sel = 7; p.inv[7] = g.newItem('combustivel', 1); p.x = c.x; p.y = c.y + 1.2; c.f = 10; g.drops.clear(); g.interact(p, c.x, c.y); assert.equal(c.f, 35); g.addItem(p, 'sucata', 2); p.sel = p.inv.findIndex(i => i?.id === 'sucata'); const h3 = c.h = 100; g.interact(p, c.x, c.y); assert.ok(c.h > h3);
    g.drops.clear(); p.sel = 7; c.a = 0; p.x = c.x - 2.1; p.y = c.y; g.interact(p, c.x - 1.6, c.y); assert.equal(p.openChest, `carro,${c.id}`); p.inv[7] = g.newItem('madeira', 5); g.invQuick(p, { c: 'p', i: 7 }); assert.equal(g.meta.get(p.openChest).chest[0].n, 5); g.step(); assert.ok(p.openChest); p.x += 20; g.step(); assert.equal(p.openChest, null);
    g.save(); const g2 = (await host({ savePath: save })); try { const c2 = [...g2.game.cars.all()][0]; assert.equal(c2.id, c.id); assert.ok(Math.abs(c2.x - c.x) < 1e-6); assert.equal(c2.f, c.f); assert.equal(g2.game.meta.get(`carro,${c.id}`).chest[0].id, 'madeira'); } finally { g2.close(); }
  } finally { srv.close(); fs.rmSync(save, { force: true }); }
});
test('quinta: cavar, semear, regar, colher, domesticar e criar', async () => {
  const srv = await host(); try {
    const { g, p, w } = field(srv), use = (id, x, y) => { let i = p.inv.findIndex(s => s?.id === id); if (i < 0) { i = p.inv.findIndex(s => !s); p.inv[i] = g.newItem(id, id.startsWith('sem') || id === 'racao' ? 20 : 1); } p.inv[7] = [p.inv[i], p.inv[i] = p.inv[7]][0]; p.sel = 7; p.cd = 0; p.input = { a: 0, ax: x + 0.5, ay: y + 0.5, fire: true }; g.playerAttack(p); };
    use('sementes_trigo', 1001, 1000); assert.equal(w.getO(1001, 1000), 0, 'sem cavar não dá'); use('enxada', 1001, 1000); assert.equal(w.getT(1001, 1000), T.HORTA); use('sementes_trigo', 1001, 1000); assert.equal(w.getO(1001, 1000), O.TRIGO_1);
    const grow = (n) => { for (let i = 0; i < n; i++) { g.tick = (Math.floor(g.tick / 20) + 1) * 20; g.farm.update(1); } }; grow(300); assert.equal(w.getO(1001, 1000), O.TRIGO_1, 'seca não cresce');
    const can = () => { p.inv[6] = { id: 'regador', n: 1, a: 5 }; p.sel = 6; p.cd = 0; p.input = { a: 0, ax: 1001.5, ay: 1000.5, fire: true }; g.playerAttack(p); }; can(); assert.equal(w.getT(1001, 1000), T.HORTA_MOLHADA); grow(300); assert.equal(w.getO(1001, 1000), O.TRIGO_2); can(); grow(400); assert.equal(w.getO(1001, 1000), O.TRIGO_3);
    g.interact(p, 1001.5, 1000.5); assert.ok(g.count(p, 'trigo') >= 2); assert.equal(w.getO(1001, 1000), 0);
    const feed = (a) => { p.inv[5] = { id: 'racao', n: 20 }; p.sel = 5; g.interact(p, a.x, a.y); }, a = g.spawnAnimal('vaca', 1001, 1001), b = g.spawnAnimal('vaca', 1001, 1002); for (const v of [a, b]) { feed(v); feed(v); assert.ok(v.tame); }
    for (let i = 0; i < 400; i++) g.farm.tick(a, 1); assert.ok(a.ready); p.sel = 4; g.interact(p, a.x, a.y); assert.ok(g.count(p, 'leite') >= 1); feed(a); feed(a); feed(b); feed(b); const herd = () => [...g.entities.values()].filter(e => e.tame).length; assert.equal(herd(), 3, 'nasceu uma cria');
    p.x = 1400; g.step(); assert.equal(herd(), 3, 'não desaparecem ao longe'); const st = JSON.parse(JSON.stringify(g.farm.state())); g.entities.clear(); g.farm.load(st); assert.equal(herd(), 3);
  } finally { srv.close(); }
});
test('acontecimentos: caixa aérea, mercador, horda, acampamento e meteorito', async () => {
  const srv = await host(); try {
    const { g, p, w } = field(srv); for (let y = 880; y < 1120; y++) for (let x = 880; x < 1120; x++) { const c = w.chunkAt(x, y), i = (y % CHUNK) * CHUNK + x % CHUNK; c.t[i] = T.RELVA; c.o[i] = 0; } const ev = g.events, run = (s) => { for (let i = 0; i < s * 20; i++) { g.tick++; g.buildHash(); ev.update(1 / 20); ev.t = 999; } };
    const at = (e) => w.getO(Math.floor(e.x), Math.floor(e.y)); let e = ev.start('aviao'); run(10); assert.equal(at(e), O.CAIXA_AEREA); p.x = e.x + 1.2; p.y = e.y; g.interact(p, e.x, e.y); assert.ok(g.count(p, 'balas') >= 15); run(1); assert.ok(!ev.list.length); assert.equal(g.stats['event:aviao'], 1);
    p.x = p.y = 1000.5; e = ev.start('mercador'); assert.equal(at(e), O.MERCADOR); p.x = e.x + 1.2; p.y = e.y; p.inv.fill(null); g.interact(p, e.x, e.y); assert.equal(p.shop, e.id); const o = e.offers[0]; ev.buy(p, 0); assert.equal(g.count(p, o[0]), 0, 'sem pagar não leva'); g.addItem(p, o[2], o[3]); ev.buy(p, 0); assert.equal(g.count(p, o[0]), o[1]); run(301); assert.equal(at(e), 0);
    p.x = p.y = 1000.5; g.night = 3; e = ev.start('horda'); assert.ok(e.ids.length > 5); const z = g.entities.get(e.ids[0]), d0 = Math.hypot(z.x - p.x, z.y - p.y); ev.end(e); g.entities.clear(); assert.ok(d0 > 25); e = ev.start('acampamento'); for (const id of e.ids) g.entities.delete(id); p.x = e.x + 3; p.y = e.y; run(1.5); assert.equal(g.stats['event:acampamento'], 1);
    p.x = p.y = 1000.5; e = ev.start('meteorito'); run(5); assert.equal(at(e), O.CRISTAL);
  } finally { srv.close(); }
});
test('dados: receitas, saque e missões usam itens que existem', async () => {
  const srv = await host(); try { const g = srv.game; for (const r of g.recipes) for (const id of [r.out, ...Object.keys(r.in)]) assert.ok(g.items[id], r.id + ' → ' + id); for (const t in LOOT) for (const [id] of LOOT[t]) assert.ok(g.items[id], id); for (const q of [...MAIN, ...DAILY]) for (const [id] of q.rew) assert.ok(g.items[id], id); for (const a of ACHIEVEMENTS) assert.ok(g.items[a.icon], a.id + ' → ' + a.icon); } finally { srv.close(); }
});
test('salto: sobe e desce, passa por cima de objetos baixos e não atravessa paredes', () => {
  const w = { o: new Map(), getT: () => T.RELVA, getO(x, y) { return this.o.get(x + ',' + y) || 0; }, solid(x, y) { return !!OBJECTS[this.getO(x, y)].solid; }, blocked(x, y) { return this.solid(x, y); } };
  const run = (o, jump, n = 60) => { w.o.clear(); if (o) w.o.set('5,0', o); const p = { x: 3.5, y: 0.5, stamina: 100 }; let top = 0, on = 0; for (let i = 0; i < n; i++) { stepPlayer(p, { mx: 1, my: 0, jump: jump && p.x > 3.6 }, w, 1 / 20); top = Math.max(top, p.z); if (!p.vz && p.z > 0) on = p.z; } return { ...p, top, on }; };
  const f = run(0, false); assert.equal(f.top, 0); const j = run(0, true); assert.ok(j.top > 1 && j.top < 1.4, 'altura ' + j.top);
  for (let o = 1; o < OBJECTS.length; o++) { const d = OBJECTS[o]; if (!d?.solid) continue; assert.ok(run(o, false).x < 5, d.name); if (d.low) assert.ok(run(o, true).x > 6.5, 'saltar ' + d.name); else assert.ok(run(o, true).x < 5, 'não saltar ' + d.name); }
  const p = { x: 4.5, y: 0.5, z: 1.2, vz: 0, stamina: 100 }; w.o.clear(); w.o.set('4,0', O.CAIXOTE); for (let i = 0; i < 20; i++) stepPlayer(p, {}, w, 1 / 20); assert.equal(p.z, OBJECTS[O.CAIXOTE].low); assert.ok(lineOfSight(w, 1.5, 0.5, 4.5, 0.5));
  for (let i = 0; i < 20; i++) stepPlayer(p, { my: 1 }, w, 1 / 20); assert.equal(p.z, 0); assert.ok(p.y > 1.5);
  assert.equal(run(0, true).downed, undefined); const c = { x: 3, y: 0.5, downed: true, stamina: 100 }; stepPlayer(c, { jump: true }, w, 1 / 20); assert.equal(c.z, 0);
});

const only = process.argv[2]; // opcional: só os testes cujo nome contém este texto
let bad = 0, ran = 0;
for (const [n, f] of tests) { if (only && !n.includes(only)) continue; ran++; try { await f(); console.log('✓', n); } catch (e) { bad++; console.log('✗', n, '\n ', e.stack); } }
fs.rmSync(tmp, { recursive: true, force: true });
console.log(bad ? `${bad} de ${ran} testes falharam` : `${ran} testes passaram`); process.exit(bad ? 1 : 0);
