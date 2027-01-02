// O anfitrião dentro do telemóvel: o mesmo Game do PC, num Web Worker. Quem joga aqui liga-se por mensagens; os outros pela rede.
// Faz o papel do server/server.js: apresentação, ciclo de 20 passos por segundo, gravação e fecho.
import { Game } from '../server/game.js';
import { TICK_RATE, VERSION } from '../shared/constants.js';
import { seedFromString } from '../shared/noise.js';
import { loadStructures } from '../shared/structures.js';
import fs from './shims.js';
import * as mundos from './mundos.js';

let game = null, running = false, stopped = false, opts = null, writing = Promise.resolve(), writeErr = false, file0 = null;
const post = (m, t) => self.postMessage(m, t);
const log = (s) => { if (/Erro/.test(s)) console.error(s); };
const sendBin = (p, buf) => { if (p.ws?.readyState === 1) p.ws.send(buf); };
const conns = new Map(), fails = new Map(); // id → ligação (0 é quem joga neste telemóvel); endereço → palavras-passe falhadas

// uma ligação ao mundo, com o que o Game espera de um WebSocket (as mesmas regras do server/server.js)
class Conn {
  constructor(id, addr, out, hangup) { this.id = id; this.addr = addr; this.out = out; this.hangup = hangup; this.readyState = 1; this.player = null; this.rejected = false; this.voiceN = this.voiceT = 0; conns.set(id, this); this.timer = id ? setTimeout(() => { if (!this.player) this.close(); }, 10000) : 0; }
  get bufferedAmount() { return 0; } // as filas estão do lado da app, uma por jogador
  send(d) { if (this.readyState === 1) this.out(d); }
  json(m) { this.send(JSON.stringify(m)); }
  close() { if (this.readyState !== 1) return; this.hangup?.(); this.gone(); }
  gone() { this.readyState = 3; clearTimeout(this.timer); conns.delete(this.id); if (this.player && game) { const p = this.player; this.player = null; game.removePlayer(p.id); } }
  message(d) {
    if (!game || this.readyState !== 1) return; if (typeof d !== 'string') return this.voice(d);
    let m; try { m = JSON.parse(d); } catch { return; } if (!m || typeof m !== 'object') return;
    if (this.player) { try { game.handle(this.player, m); } catch (e) { log('Erro a processar mensagem: ' + e.stack); } return; }
    if (m.t !== 'hello' || this.rejected) return;
    const no = (reason) => { this.rejected = true; this.json({ t: 'reject', reason }); setTimeout(() => this.close(), 200); }, name = String(m.name || '').trim().slice(0, 16) || 'Sobrevivente';
    if (m.ver !== VERSION) return no(`Versão diferente (anfitrião ${VERSION}, tu ${m.ver}).`);
    if (this.id) {
      const f = fails.get(this.addr), now = Date.now(), recent = f && now - f.t < 60000;
      if (recent && f.n >= 5) return no('Demasiadas tentativas. Espera um minuto.');
      if (opts.password && m.pass !== opts.password) { fails.set(this.addr, { n: recent ? f.n + 1 : 1, t: now }); return no('Palavra-passe errada.'); }
      fails.delete(this.addr);
    }
    if (game.players.size >= opts.maxPlayers) return no(`O mundo está cheio (${opts.maxPlayers}/${opts.maxPlayers}).`);
    if ([...game.players.values()].some(p => p.name.toLowerCase() === name.toLowerCase())) return no('Já há um jogador com esse nome neste mundo. Muda o teu em «Jogas como», no menu principal.');
    this.player = game.addPlayer(name, (x) => this.json(x), !this.id); this.player.ws = this;
    const w = game.welcome(this.player); w.ips = lan?.ips || []; w.port = lan?.port || 0; w.local = !this.id; this.json(w);
    if (this.id) game.broadcast({ t: 'n', text: `${name} entrou no jogo.` });
  }
  voice(d) { // o anfitrião só reencaminha o som; dos telemóveis não sai voz, mas um PC pode estar no mundo
    const v = new Uint8Array(d); if (!this.player || v.length < 12 || v.length > 600 || v[0] !== 4) return;
    const now = Date.now(); if (now - this.voiceT > 1000) { this.voiceT = now; this.voiceN = 0; } if (++this.voiceN > 40) return;
    const o = new Uint8Array(v.length + 4); o[0] = 4; new DataView(o.buffer).setUint32(1, this.player.id, true); o.set(v.subarray(1), 5);
    for (const q of game.players.values()) if (q !== this.player) sendBin(q, o.buffer);
  }
}

// ---------- abrir o mundo à rede: a app atende as ligações e traz tudo para aqui (ver Rede.java) ----------
let hub = null, lan = null, infoT = 0; const enc = new TextEncoder(), dec = new TextDecoder();
const pack = (id, k, d) => { const u = typeof d === 'string' ? enc.encode(d) : new Uint8Array(d || 0), o = new Uint8Array(u.length + 5); new DataView(o.buffer).setUint32(0, id, true); o[4] = k; o.set(u, 5); if (hub?.readyState === 1) hub.send(o); };
const announce = () => { if (game) pack(0, 5, JSON.stringify({ rotbound: 1, name: game.opts.name, host: conns.get(0)?.player?.name || 'Telemóvel', players: game.players.size, max: opts.maxPlayers, port: lan.port, pass: !!opts.password, ver: VERSION, night: game.night })); };
function openLan(o) {
  if (lan) return Promise.resolve({ ok: true, ...lan });
  return new Promise((done) => {
    const fail = (error) => { clearTimeout(t); const h = hub; hub = null; h?.close(); done({ ok: false, error }); }, t = setTimeout(() => fail('A app não respondeu. Fecha o jogo e abre outra vez.'), 6000);
    if (!o.hub) return fail('Este telemóvel não deixa abrir o mundo à rede.');
    hub = new WebSocket(o.hub); hub.binaryType = 'arraybuffer'; hub.onopen = () => pack(0, 0);
    hub.onclose = hub.onerror = () => { if (!lan) return fail('Não foi possível abrir o mundo à rede.'); clearInterval(infoT); lan = null; hub = null; for (const c of [...conns.values()]) if (c.id) c.gone(); };
    hub.onmessage = ({ data }) => {
      const id = new DataView(data).getUint32(0, true), k = new Uint8Array(data)[4], d = data.slice(5), c = conns.get(id);
      if (k === 1) c?.message(dec.decode(d)); else if (k === 2) c?.message(d); else if (k === 3) { if (id) c?.gone(); }
      else if (k === 4) new Conn(id, dec.decode(d), (x) => pack(id, typeof x === 'string' ? 1 : 2, x), () => pack(id, 3));
      else if (k === 0) {
        const r = JSON.parse(dec.decode(d)); if (!r.ok) return fail('As portas do jogo estão todas ocupadas neste telemóvel.'); clearTimeout(t);
        lan = { port: r.port, ips: r.ips }; opts.password = String(o.password || ''); opts.maxPlayers = Math.max(2, Math.min(4, +o.maxPlayers || 4)); stopped = false;
        announce(); infoT = setInterval(announce, 1000); done({ ok: true, ...lan });
      }
    };
  });
}

fs.onRename = (file, json) => {
  const meta = { name: game.opts.name, night: game.night, savedAt: new Date().toISOString(), victory: game.victory, seed: game.world.seed, players: Object.keys(game.savedPlayers), difficulty: game.opts.difficulty || 'normal', hardcore: !!game.opts.hardcore, friendlyFire: !!game.opts.friendlyFire, quests: game.qMain || 0, ach: Object.keys(game.ach || {}).length };
  writing = writing.then(() => mundos.put(file, json, meta)).then(() => { writeErr = false; }, (e) => {
    log('Erro a gravar: ' + e); if (!writeErr) game?.broadcast({ t: 'n', text: 'Não foi possível gravar o mundo. Há espaço livre no telemóvel?', kind: 'bad' }); writeErr = true;
  });
};

async function start(o) {
  loadStructures(o.structs); fs.files.clear(); stopped = false;
  if (o.exists) { const s = await mundos.read(o.file); if (!s) throw new Error('Não encontrei a gravação deste mundo.'); fs.files.set(o.file, s); }
  opts = { name: o.name, seed: seedFromString(String(o.seed ?? '0')), password: '', maxPlayers: 1, friendlyFire: !!o.friendlyFire, hardcore: !!o.hardcore, difficulty: o.difficulty || 'normal', savePath: o.file, lan: false, cheats: true, log };
  game = new Game(opts, { items: o.items, recipes: o.recipes }); fs.files.clear(); running = true; last = performance.now(); acc = 0;
  setTimeout(loop, 50);
}

const stepMs = 1000 / TICK_RATE; let last = 0, acc = 0;
function loop() {
  if (!running) return;
  const now = performance.now(); acc += now - last; last = now;
  if (stopped) { acc = 0; return setTimeout(loop, 200); }
  let n = 0;
  while (acc >= stepMs && n < 5) { try { game.step(); game.outbound(sendBin); } catch (e) { log('Erro na simulação: ' + e.stack); } acc -= stepMs; n++; }
  if (acc > stepMs * 5) acc = 0;
  if (game.hardcoreOver) {
    running = false; game.opts.savePath = null; writing = writing.then(() => mundos.del(file0)).catch(() => {});
    setTimeout(() => close('Modo Hardcore: o mundo foi apagado.'), 3000); return;
  }
  setTimeout(loop, Math.max(1, stepMs - acc - 1));
}
async function close(reason) {
  if (!game) return; running = false; const g = game;
  g.save(); g.broadcast({ t: 'bye', reason: reason || 'O anfitrião fechou o mundo.' }); for (const c of [...conns.values()]) c.close();
  clearInterval(infoT); await writing; game = null;
  if (hub) { const h = hub; lan = null; hub = null; h.onclose = h.onerror = null; for (let i = 0; i < 20 && h.bufferedAmount; i++) await new Promise(r => setTimeout(r, 50)); h.close(); await new Promise(r => setTimeout(r, 150)); }
  post({ c: 'closed' });
}

self.onmessage = async ({ data: m }) => {
  try {
    if (m.c === 'start') { file0 = m.o.file; await start(m.o); post({ c: 'started' }); }
    else if (m.c === 'open') { new Conn(0, 'local', (d) => post({ c: 'msg', d })); post({ c: 'open' }); }
    else if (m.c === 'msg') conns.get(0)?.message(m.d);
    else if (m.c === 'leave') conns.get(0)?.gone();
    else if (m.c === 'lan') { const r = await openLan(m.o); if (r.ok && m.o.say) game.broadcast({ t: 'n', text: 'O mundo está aberto à rede local!', kind: 'good' }); post({ c: 'lan', r }); }
    else if (m.c === 'stop') { if (game) await close(); else post({ c: 'closed' }); }
    else if (m.c === 'pause') { stopped = m.on && !lan; if (m.save && game && running) { game.save(); await writing; } } // com amigos no mundo, não pára
  } catch (e) { console.error(e); post({ c: 'error', e: String(e?.message || e) }); }
};
