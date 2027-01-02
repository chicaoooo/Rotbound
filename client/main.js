// Arranque do cliente: ligação ao anfitrião e o jogo. Os menus estão em menus.js.
import { buildArt } from './art.js';
import { Net, ClientWorld, readChunk } from './net.js';
import { Voice } from './voice.js';
import { loadStructures } from '../shared/structures.js';
import { Hud } from './hud.js';
import { initMenus, mainMenu, hideMenu, pauseMenu, closePause, pauseKey, generatorFor, esc } from './menus.js';
import { settings, keys, TOUCH } from './settings.js';
import { startTouch, touchStyles } from './toque.js';
import { makeScene } from './scene.js';
import * as audio from './audio.js';
import { stepPlayer } from '../shared/world.js';
import { DT, CHUNKS, CHUNK } from '../shared/constants.js';
import { store } from './store.js';

const R = window.rotbound || null;   // ponte do Electron (ausente no navegador)
const $ = (s) => document.querySelector(s);

let DATA = null, ART = null, G = null, servedByHost = null;

// Ctrl + roda é o zoom do jogo: impede o navegador/Electron de ampliar a página
window.addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
window.addEventListener('keydown', (e) => { if (e.ctrlKey && ['Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract', 'Digit0'].includes(e.code)) e.preventDefault(); });

async function boot() {
  const [items, recipes, structs] = await Promise.all([
    fetch(new URL('../shared/data/items.json', import.meta.url)).then(r => r.json()),
    fetch(new URL('../shared/data/recipes.json', import.meta.url)).then(r => r.json()),
    fetch('/estruturas.json').then(r => r.json()),
  ]);
  DATA = { items, recipes };
  loadStructures(structs);
  ART = buildArt(items);
  if (!R) { try { const r = await fetch('/info', { cache: 'no-store' }); if (r.ok) servedByHost = await r.json(); } catch {} }
  window.addEventListener('pointerdown', () => audio.unlock(), { once: false });
  audio.setVolume(store.get('vol', 0.6)); audio.setMusic(store.get('musica', 0.5)); audio.setMood('menu');
  initMenus({ connect, game: () => G, resume: () => togglePause(), endGame: () => endGame(null, true), served: servedByHost });
  await Promise.all(['600 20px "Barlow Condensed"', '700 20px "Barlow Condensed"', '400 16px Barlow', '600 16px Barlow'].map(f => document.fonts.load(f))).catch(() => {});
  if (TOUCH) touchStyles(); applyUi(); settings.on(applyUi);
  if (R?.autojoin) return connect(R.autojoin, R.autoname || 'Teste', '');
  mainMenu();
}

// ======================= Ligação e jogo =======================
function applyUi() { document.documentElement.style.setProperty('--ui', settings.get('escala')); document.body.classList.toggle('nomini', !settings.get('minimapa')); }
async function connect(url, name, pass, hostInfo = null) {
  $('#loading').style.display = 'flex'; $('#loading').textContent = 'A ligar…';
  const net = new Net();
  let welcome;
  try { welcome = await net.connect(url, name, pass); }
  catch (e) { $('#loading').style.display = 'none'; if (hostInfo && R) await R.stopHost(); return mainMenu(e.message); }
  hideMenu();
  startGame(net, welcome, hostInfo);
}

function startGame(net, w, hostInfo) {
  const world = new ClientWorld(w.seed); world.rot.load(w.rot);
  const explored = Uint8Array.from(atob(w.map || ''), c => c.charCodeAt(0));
  G = {
    net, world, items: DATA.items, recipes: DATA.recipes, art: ART, seed: w.seed, myId: w.id, worldName: w.name,
    host: hostInfo, ips: w.ips || [], port: w.port, isLocal: w.local,
    me: { x: w.spawn.x, y: w.spawn.y }, pred: { x: w.spawn.x, y: w.spawn.y, stamina: 100, dodgeT: 0, kx: 0, ky: 0 }, pending: [], seq: 0, offX: 0, offY: 0,
    players: [], plSnaps: [], entSnaps: [], drops: [], pings: [], events: w.evs || [], npcs: new Map((w.npcs || []).map(n => [n.id, n])), powered: new Set(w.pw || []), rotCache: new Map(), unlocked: new Set(w.rec || []),
    time: w.time, clock: w.time.c, inv: null, meState: null, keys: new Set(), mouseL: false, mouseR: false, build: false, dead: false, paused: false,
    explored, generator: generatorFor(String(w.seed)), zoom: 1.375, locked: false, aim: 0, dodgeReq: false, gotFirst: false,
    held() { return G.inv ? G.inv.inv[G.inv.sel] : null; },
    // rato preso ao centro enquanto se joga em 3D
    lock() { if (this.fakeLock || this.locked || !this.wantLock()) return; try { const q = document.getElementById('game').requestPointerLock({ unadjustedMovement: false }); q?.catch?.(() => {}); } catch {} },
    unlock() { if (document.pointerLockElement) { this._rel = true; document.exitPointerLock(); } },
    wantLock() { return !!this.scene?.fp && !this.hud.panel && !this.hud.noteOpen && !this.hud.typing && !this.hud.mapOpen && !this.paused; },
    selectSlot(i) { i = ((i % 8) + 8) % 8; if (G.inv) { G.inv.sel = i; G.hud.setInv(G.inv); } net.send({ t: 'sel', i }); },
  };
  G.hud = new Hud(G);
  const voice = G.voice = new Voice((b) => net.sendBin(b), (t) => G?.hud.notice(t, 'warn'));
  // camada de luz
  const lc = $('#light'); G.lightCanvas = lc; G.lightCtx = lc.getContext('2d');
  const oc = $('#overlay'); G.overCanvas = oc; G.overCtx = oc.getContext('2d');
  const resize = () => { lc.width = Math.ceil(innerWidth / 2); lc.height = Math.ceil(innerHeight / 2); const d = Math.min(window.devicePixelRatio || 1, TOUCH ? 1.5 : 9); oc.width = Math.round(innerWidth * d); oc.height = Math.round(innerHeight * d); };
  resize(); window.addEventListener('resize', resize); G._resize = resize;

  // ---- mensagens ----
  net.onBinary = (buf) => {
    const dv = new DataView(buf); const t = dv.getUint8(0);
    if (t === 4) return voice.receive(buf);
    if (t === 3) return G.hud.addMapChunk(readChunk(buf));
    if (t === 2) { const c = world.addChunkBin(buf); G.hud.markChunk(c); G.rotCache.delete(c.cx + c.cy * 64); G.scene?.view.chunkLoaded(c.cx, c.cy); }
    else if (t === 1) {
      const n = dv.getUint16(2, true); const m = new Map(); let o = 8;
      for (let i = 0; i < n; i++, o += 16) m.set(dv.getUint32(o, true), { id: dv.getUint32(o, true), k: dv.getUint8(o + 4), x: dv.getFloat32(o + 5, true), y: dv.getFloat32(o + 9, true), hp: dv.getUint8(o + 13), f: dv.getUint8(o + 14), a: dv.getUint8(o + 15) / 255 * Math.PI * 2 - Math.PI });
      world.cars = [...m.values()].filter(e => e.k === 33); G.entSnaps.push({ t: performance.now(), m }); if (G.entSnaps.length > 6) G.entSnaps.shift();
    }
  };
  // um bloco mudou: refaz a malha do chunk (e dos vizinhos, se estiver na borda)
  world.onObject = (x, y, c) => { const v = G.scene?.view; if (!v) return; v.mark(c.cx, c.cy); const i = x % CHUNK, j = y % CHUNK; if (!i) v.mark(c.cx - 1, c.cy); if (i === CHUNK - 1) v.mark(c.cx + 1, c.cy); if (!j) v.mark(c.cx, c.cy - 1); if (j === CHUNK - 1) v.mark(c.cx, c.cy + 1); };
  net.on('s', (m) => {
    G.time = m.time;
    if (Math.abs(G.clock - m.time.c) > 1.5) G.clock = m.time.c; else G.clock += (m.time.c - G.clock) * 0.1;
    G.players = m.pl; G.plSnaps.push({ t: performance.now(), pl: m.pl }); if (G.plSnaps.length > 8) G.plSnaps.shift();
    const mine = m.pl.find(p => p.id === G.myId);
    const me = m.me; G.meState = me;
    const wasDead = G.dead; G.dead = !!(mine && mine.f & 2); if (G.dead) G.hud.closeNote();
    const p = G.pred; const bx = p.x, by = p.y;
    Object.assign(p, { x: me.x, y: me.y, dodgeT: me.dT, dodgeX: me.dX, dodgeY: me.dY, kx: me.kx, ky: me.ky, mvx: me.vx || 0, mvy: me.vy || 0, z: me.z || 0, vz: me.vz || 0, stamina: me.st, exhausted: me.st < 5, downed: !!(mine && mine.f & 1), lying: !!(mine && mine.f & 4), dead: G.dead, fins: me.fn || 0, car: me.cr ? { ...me.cr } : null }); G.scene?.ride(me.cr);
    G.pending = G.pending.filter(i => i.s > me.ack);
    for (const i of G.pending) stepPlayer(p, i, world, DT);
    const dx = bx - p.x, dy = by - p.y; const sc = G.scene;
    if (!G.gotFirst || Math.hypot(dx, dy) > 4 || wasDead !== G.dead) { G.offX = G.offY = 0; if (sc) { sc.prevX = p.x; sc.prevY = p.y; sc.camX = p.x; sc.camY = p.y; } G.me.x = p.x; G.me.y = p.y; G.gotFirst = true; }
    else { G.offX += dx; G.offY += dy; if (sc && sc.prevX != null) { sc.prevX -= dx; sc.prevY -= dy; } }
    if (m.fx && sc) sc.fx(m.fx);
    // infeção alta: visão turva
    const gc = $('#game'); const inf = me.in;
    gc.style.filter = inf > 50 ? `blur(${((inf - 50) / 50 * 2).toFixed(2)}px) saturate(${1 - (inf - 50) / 120})` : '';
  });
  net.on('fx', (m) => G.scene && G.scene.fx(m.l));
  net.on('tiles', (m) => { for (const c of world.applyTiles(m.l)) G.hud.markChunk(c); });
  net.on('terr', (m) => { for (let i = 0; i < m.l.length; i += 3) { const x = m.l[i], y = m.l[i + 1], c = world.chunkAt(x, y); if (!c) continue; c.t[(y % CHUNK) * CHUNK + x % CHUNK] = m.l[i + 2]; G.hud.markChunk(c); c.up = null; c.built3 = null; G.scene?.view.markBelow(c.cx, c.cy); for (const [a, b] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) { const d = world.chunkAt(x + a, y + b); if (d && G.scene) G.scene.view.mark(d.cx, d.cy, 3); } } });
  net.on('evs', (m) => { G.events = m.l; });
  net.on('plane', (m) => { G.plane = { ...m, t: performance.now() }; }); net.on('meteor', (m) => { G.meteor = { ...m, t: performance.now() }; });
  net.on('npcs', (m) => { G.npcs = new Map(m.l.map(n => [n.id, n])); G.hud.npcChanged(); }); net.on('npc', (m) => G.hud.openNpc(m.id));
  net.on('shop', (m) => G.hud.openShop(m));
  net.on('inv', (m) => { G.inv = m; G.hud.setInv(m); });
  net.on('drops', (m) => { G.drops = m.l; });
  net.on('n', (m) => { G.hud.notice(m.text, m.kind); if (m.snd) audio.play(m.snd); G.hud.chat(null, m.text); });
  net.on('toast', (m) => G.hud.toast(m.text));
  net.on('chat', (m) => G.hud.chat(m.from, m.text, m.c));
  net.on('emote', (m) => { G.scene?.bubble(m.id, m.text); const p = G.players.find(p => p.id === m.id); G.hud.chat(p?.n || '?', m.text, p?.c); audio.play('click'); });
  net.on('ping', (m) => { G.pings.push({ x: m.x, y: m.y, from: m.from, c: m.c, t: performance.now() }); audio.play('pickup'); });
  net.on('note', (m) => G.hud.note(m.text));
  net.on('chest', (m) => G.hud.openChest(m));
  net.on('chestClose', () => G.hud.closeChest());
  net.on('mapg', (m) => G.hud.genMapChunks(m.l));
  net.on('trade', (m) => G.hud.openTrade(m));
  net.on('tradeClose', () => G.hud.closeTrade());
  net.on('pass', (m) => { G.scene?.fade(); if (m.to !== 2 && !G._sea) audio.play(m.text ? 'step_madeira' : 'passage'); G._sea = m.to === 2; G.hud.notice(m.text || ['De volta à superfície', 'Desceste à mina', 'Debaixo de água. Segura no salto para subir.'][m.to], 'info'); });
  net.on('quests', (m) => G.hud.setQuests(m));
  net.on('ach', (m) => G.hud.setAch(m));
  net.on('achv', (m) => { G.hud.achPopup(m); audio.play('victory'); G.hud.chat(null, `Conquista desbloqueada: ${m.title}`); });
  net.on('rec', (m) => { G.unlocked = new Set(m.l); if (G.hud.panel) G.hud.renderPanel(); });
  net.on('pw', (m) => { G.powered = new Set(m.l); });
  net.on('rot', (m) => { world.rot.load(m.rot); G.rotCache.clear(); G.hud.markAllChunks(); G.scene?.view.markAll(); });
  net.onClose = (reason) => endGame(reason || 'Ligação ao anfitrião perdida.');

  // ---- teclado ----
  const kd = (e) => {
    if (e.code === 'Escape' && G.paused) { if (!pauseKey()) togglePause(); return; }
    if (G.hud.typing) return;
    const c = e.code, a = keys.action(c);
    if (G.hud.noteOpen) { e.preventDefault(); if (!e.repeat && (c === 'Escape' || c === 'Enter' || a === 'interagir' || a === 'saltar' || a === 'inventario')) G.hud.closeNote(); return; }
    if (c === 'Escape') { if (performance.now() - (G._escT || 0) < 250) return; if (G.hud.mapOpen || !G.scene?.fp) G.scene.toFp(); else if (G.hud.panel) G.hud.closePanel(); else togglePause(); return; }
    if (a === 'inventario' || c === 'Tab') e.preventDefault();
    if (G.paused) return;
    if (a === 'inventario') { if (!e.repeat) G.hud.togglePanel(); return; }
    if (a === 'chat') { e.preventDefault(); G.hud.openChat(); G.keys.clear(); return; }
    if (a === 'saltar' || a === 'esquivar') e.preventDefault();
    if (a) G.keys.add(a); if (e.repeat) return;
    if (c.startsWith('Digit') && !a) { const i = +c.slice(5) - 1; if (i >= 0 && i < 8) G.selectSlot(i); return; }
    const sc = G.scene, w = sc ? sc.mouseWorld() : G.me;
    switch (a) {
      case 'esquivar': G.dodgeReq = true; break;
      case 'saltar': G.jumpReq = true; break;
      case 'mapa': if (!sc) break; if (sc.fp) sc.toMap(true); else sc.toFp(); break;
      case 'missoes': G.hud.toggleQuests(); break;
      case 'construir': G.build = !G.build; net.send({ t: 'build', on: G.build }); break;
      case 'interagir': net.send({ t: 'e', x: w.x, y: w.y }); net.send({ t: 'eh', on: true }); break;
      case 'recarregar': net.send({ t: 'reload' }); break;
      case 'largar': net.send({ t: 'drop', all: e.shiftKey }); break;
      case 'dar': net.send({ t: 'give' }); break;
      case 'trocar': net.send({ t: 'trade', a: 'ask' }); break;
      case 'falar': voice.press(true); break;
      case 'grito': net.send({ t: 'shout' }); break;
      case 'ajuda': case 'aqui': case 'municao': net.send({ t: 'emote', k: a }); break;
      case 'aproximar': sc?.zoomStep(1); break;
      case 'afastar': sc?.zoomStep(-1); break;
    }
  };
  const ku = (e) => { const a = keys.action(e.code); if (a) G.keys.delete(a); if (a === 'interagir') net.send({ t: 'eh', on: false }); if (a === 'falar') voice.press(false); };
  const blur = () => { G.keys.clear(); G.mouseL = G.mouseR = false; voice.press(false); };
  // o Esc solta o rato antes de chegar ao jogo: nesse caso abre a pausa
  const plc = () => { const on = !!document.pointerLockElement, was = G.locked; G.locked = on; if (was && !on) { G.mouseL = G.mouseR = false; if (!G._rel && document.hasFocus() && G.wantLock() && !G.hud.typing) { G._escT = performance.now(); togglePause(); } } G._rel = false; };
  const noteClick = (e) => { const h = G.hud; if (!h.noteOpen && !(h.chatOpen && !e.target.closest?.('#chat'))) return; e.preventDefault(); e.stopImmediatePropagation(); h.closeNote(); h.closeChat(); };
  window.addEventListener('mousedown', noteClick, true);
  document.addEventListener('pointerlockchange', plc);
  window.addEventListener('keydown', kd); window.addEventListener('keyup', ku); window.addEventListener('blur', blur);
  G._unbind = () => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', blur); document.removeEventListener('pointerlockchange', plc); window.removeEventListener('mousedown', noteClick, true); window.removeEventListener('resize', resize); };

  if (TOUCH) { G.fakeLock = true; const stop = startTouch(G), un = G._unbind; G._unbind = () => { un(); stop(); }; }
  G.phaser = new Phaser.Game({
    type: Phaser.AUTO, parent: 'game', backgroundColor: '#000000', pixelArt: true, roundPixels: true, banner: false,
    scale: { mode: Phaser.Scale.RESIZE, width: innerWidth, height: innerHeight }, audio: { noAudio: true },
    scene: [makeScene(G)],
  });
  $('#loading').style.display = 'none';
  const hostMsg = hostInfo && !hostInfo.solo ? ` Os amigos entram com o IP ${(G.ips[0] || '?')}:${G.port} (${TOUCH ? 'está na pausa' : 'Esc para ver'}).` : '';
  setTimeout(() => G?.hud.notice(`Bem-vindo a ${w.name}.${hostMsg}`, 'info'), 600);
  setTimeout(() => G?.hud.toast(TOUCH ? 'Arrasta à esquerda para andar e à direita para olhar.' : `${keys.label('inventario')}: inventário e crafting. ${keys.label('construir')}: construir. ${keys.label('mapa')}: mapa.`), 1500);
  setTimeout(() => G?.lock(), 300);
}

function togglePause() {
  if (G.host) R?.pause?.(!G.paused); // no telemóvel, a pausa pára mesmo o mundo
  if (G.paused) { G.paused = false; closePause(); G.lock(); return; }
  G.paused = true; G.keys.clear(); G.mouseL = false; G.unlock(); pauseMenu();
}

async function endGame(reason, voluntary) {
  if (!G) return;
  const g = G; G = null;
  g.net.onClose = null; g._unbind();
  try { g.scene?.destroyView(); } catch (e) { console.error(e); }
  if (document.pointerLockElement) document.exitPointerLock();
  try { g.phaser.destroy(true); } catch {}
  g.voice.destroy(); audio.setMood('menu');
  g.hud.destroy(); closePause(); $('#game').style.filter = '';
  const lc = $('#light'); lc.getContext('2d').clearRect(0, 0, lc.width, lc.height);
  const oc = $('#overlay'); oc.getContext('2d').clearRect(0, 0, oc.width, oc.height);
  g.net.close();
  if (g.host && R) await R.stopHost();
  mainMenu(voluntary ? (g.host ? 'Mundo gravado.' : '') : reason);
}

boot().catch(e => { document.body.innerHTML = `<pre style="color:#f88;padding:20px">Erro a arrancar: ${esc(e.stack || e)}</pre>`; });
