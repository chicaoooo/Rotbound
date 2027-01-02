// Cena do Phaser: desenha o estado (mundo, entidades, efeitos) e recolhe os inputs.
// O Phaser só desenha; a simulação corre no anfitrião (com previsão local do próprio movimento).
import { TILE, CHUNK, CHUNKS, WORLD, relY, levelOf, isUp, FLOOR_H, isUnder, isSea, layerOf, DT, OBJECTS, TERRAIN, O, T, ZT, ZT_BY_ID, ANIMAL_BY_ID, PROJ, PLAYER, PLAYER_COLORS, darknessAt, hash2 } from '../shared/constants.js';
import { stepPlayer } from '../shared/world.js';
import * as audio from './audio.js';
import { EDGE_ORDER, CAVE_ORE } from './art.js';
import { View3D } from './view3d.js';
import { settings, keys, TOUCH } from './settings.js';
import { Overlay } from './overlay.js';

const ROT_TERRAIN = new Set([T.RELVA, T.FLORESTA, T.ERVA_SECA, T.LAMA, T.AREIA, T.AGUA, T.AGUA_FUNDA, T.ROCHA_CHAO]);
const OBJ_PARTICLE = { [O.ARVORE]: 0x6a4a2a, [O.ARVORE_MORTA]: 0x4a3a33, [O.ROCHA]: 0x8a8a8e, [O.CARVAO]: 0x2a2a2e, [O.FERRO]: 0xb07040, [O.ENXOFRE]: 0xd8c030, [O.CRISTAL]: 0x9ad848, [O.PAREDE_PEDRA]: 0x9a9aa0, [O.PAREDE_METAL]: 0x8a949c, [O.CARRO]: 0x8a4a3a, [O.PAREDE_BETAO]: 0x8a887e, [O.SACOS]: 0xb8a678, [O.TENDA]: 0x5f6a3a, [O.CERCA]: 0x8a5a30, [O.VEDACAO]: 0x8a5a30, [O.CANCELA]: 0x8a5a30, [O.CAIXA_AEREA]: 0x6a7448, ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [O.TRIGO_1 + i, 0x6c9a3c])), [O.MESA]: 0x8a5a30, [O.ROCHA_FUNDA]: 0x5d5568, [O.COGUMELO]: 0x50c8e8, [O.CAIXOTE_MINA]: 0xa07a4a };
// transições entre terrenos: o de maior prioridade entra pelo vizinho
const EDGE_PRI = {}; EDGE_ORDER.forEach((t, i) => { EDGE_PRI[t] = i + 1; });
const ROT_PRI = 50, DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const NO_SHADOW = new Set([O.ERVA_ALTA, O.PEDRAS, O.PLACA, O.CULTIVO, O.ENTRADA_MINA, O.ESCADA, O.MINA, O.ARAME, O.ESPIGOES, O.PORTA_MADEIRA_ABERTA, O.PORTA_METAL_ABERTA, O.BOLHAS, O.ALGAS, O.CANCELA_ABERTA, O.FOGUEIRA_APAGADA, ...Array.from({ length: 12 }, (_, i) => O.TRIGO_1 + i)]);
const WALLS = new Set([O.PAREDE_VELHA, O.PAREDE_BETAO, O.PAREDE_MADEIRA, O.PAREDE_PEDRA, O.PAREDE_METAL, O.PORTA_MADEIRA, O.PORTA_METAL, O.ROCHA_FUNDA, O.PAREDE_RUINA, O.SELO, O.CASCO]);
const STEP_SND = { [T.AGUA]: 'agua', [T.LAMA]: 'lama', [T.SOALHO]: 'madeira', [T.ASFALTO]: 'pedra', [T.LADRILHO]: 'pedra', [T.ROCHA_CHAO]: 'pedra', [T.CAVERNA]: 'pedra', [T.RUINA]: 'pedra', [T.CAMARA]: 'pedra', [T.PLACA_PESO]: 'pedra', [T.FUNDO]: 'lama', [T.AGUA_FUNDA]: 'agua' };
// frame de andar a partir da distância percorrida; parado = frame base
function walkFrame(a, x, y, now) {
  const d = a.wx == null ? 0 : Math.hypot(x - a.wx, y - a.wy); a.wx = x; a.wy = y;
  if (d > 2) return ''; a.wd = (a.wd || 0) + d;
  if (d > 0.002) a.wt = now; if (now - (a.wt || 0) > 120) return '';
  return '_' + (1 + (Math.floor(a.wd * 3.2) & 3));
}

export function snapZoom(z) { return Math.max(0.5, Math.min(1.75, Math.round(z * TILE) / TILE)); }
export const MAP_MAX = 14; // píxeis por bloco: abaixo disto a vista 2D passa a mapa do mundo

const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export function makeScene(G) {
  // para a frente e para o lado, de -1 a 1: as teclas, ou o manípulo de toque
  const axes = () => { const k = G.keys, s = G.stick; return s ? [s.f, s.d] : [(k.has('frente') ? 1 : 0) - (k.has('tras') ? 1 : 0), (k.has('direita') ? 1 : 0) - (k.has('esquerda') ? 1 : 0)]; };
  return class GameScene extends Phaser.Scene {
    constructor() { super('game'); }
    create() {
      const art = G.art;
      this.textures.addCanvas('atlas', art.atlas);
      const tex = this.textures.get('atlas');
      for (const [n, f] of Object.entries(art.frames)) tex.add(n, 0, f.x, f.y, f.w, f.h);
      this.ground = this.add.blitter(0, 0, 'atlas').setDepth(0);
      this.decalG = this.add.graphics().setDepth(1);
      this.shadows = this.add.blitter(0, 0, 'atlas').setDepth(1.5); this.entSh = this.add.blitter(0, 0, 'atlas').setDepth(3.5);
      this.objs = this.add.blitter(0, 0, 'atlas').setDepth(2);
      this.buildG = this.add.graphics().setDepth(2.5);
      this.ghost = this.add.image(0, 0, 'atlas', 'o30').setAlpha(0.5).setDepth(2.6).setVisible(false);
      this.fxG = this.add.graphics().setDepth(6);
      this.topG = this.add.graphics().setDepth(7);
      this.dropPool = []; this.entImgs = new Map(); this.plObjs = new Map();
      this.particles = []; this.tracers = []; this.swings = []; this.decals = []; this.floats = []; this.flashes = [];
      this.cam = this.cameras.main; this.cam.setRoundPixels(true); this.cam.setBackgroundColor('#000');
      this.applyZoom();
      this.camX = G.me.x; this.camY = G.me.y;
      this.acc = 0; this.lightScan = 0; this.lights = [];
      this.input.mouse.disableContextMenu();
      // vista 2D: os botões chegam pelo Phaser; em 3D, pelo documento (com o rato preso)
      this.input.on('pointerdown', (p) => { if (this.mode === '2d') this.onPointer(p.button, true); });
      this.input.on('pointerup', (p) => this.onPointer(p.button, false));
      this.mode = 'fp'; this.fly = 0;      // fly: 0 = olhos do jogador, 1 = lá em cima, a olhar para baixo
      this.view = new View3D(G, settings); this.over = new Overlay(G, this); this.bindMouse();
      this.hitAnims = new Map(); this.animPool = []; this.carS = new Map();
      this.scale.on('resize', () => this.applyZoom());
      G.scene = this;
    }
    // zoom "ajustado" para cada bloco ocupar um número inteiro de píxeis no ecrã (sem riscas entre blocos)
    fade() { this.cam.fadeIn(450, 0, 0, 0); const c = document.getElementById('fade'); c.style.transition = 'none'; c.style.opacity = 1; requestAnimationFrame(() => requestAnimationFrame(() => { c.style.transition = 'opacity .7s'; c.style.opacity = 0; })); }
    applyZoom() { G.zoom = snapZoom(G.zoom); this.cam.setZoom(G.zoom); }

    // ---------------- vista: primeira pessoa ↔ 2D ↔ mapa ----------------
    get fp() { return this.mode === 'fp'; }
    // dir > 0 aproxima, dir < 0 afasta
    zoomStep(dir) {
      if (this.mode === 'fp') { if (dir < 0) this.toMap(false); return; }
      const h = G.hud;
      if (h.mapOpen) { const z = h.mapZoom * (dir > 0 ? 1.25 : 0.8); if (z > MAP_MAX) { if (TOUCH) return this.toFp(); h.setMap(false); this.cam.setZoom(G.zoom = 0.5); return; } h.mapZoom = Math.max(0.35, z); return; }
      const z = G.zoom * (dir > 0 ? 1.3 : 1 / 1.3);
      if (z > 1.7) return this.toFp(); if (z < 0.5) { h.mapZoom = MAP_MAX; h.setMap(true); return; }
      G.zoom = z; this.applyZoom();
    }
    toMap(far) { this.mode = '2d'; G.zoom = 1.375; this.applyZoom(); G.unlock(); G.mouseL = G.mouseR = false; if (far) { G.hud.mapZoom = G.hud.lastMapZoom || 2.5; this.fly = 1; G.hud.setMap(true); } }
    toFp() { if (G.hud.mapOpen) { G.hud.lastMapZoom = G.hud.mapZoom; G.hud.setMap(false); } if (this.mode === 'fp') return; this.view.yaw = G.aim; this.view.pitch = Math.min(0.1, Math.max(-0.25, this.view.pitch)); this.mode = 'fp'; G.zoom = Math.max(G.zoom, 1); G.mouseL = G.mouseR = false; G.lock(); }
    bindMouse() {
      const ui = (e) => e.target.closest?.('#hud .slot, #panel, #mapwrap, #note, #pause, #chatin, #menu, button, input');
      const on = (t, f, o) => { window.addEventListener(t, f, o); this.unb.push(() => window.removeEventListener(t, f, o)); }; this.unb = [];
      if (!TOUCH) on('mousemove', (e) => { if (this.mode === 'fp' && (G.locked || G.fakeLock)) this.view.look(e.movementX, e.movementY); });
      if (!TOUCH) on('mousedown', (e) => { if (this.mode !== 'fp' || G.hud.blocking || ui(e)) return; if (!G.locked && !G.fakeLock) { G.lock(); return; } this.onPointer(e.button, true); });
      on('mouseup', (e) => this.onPointer(e.button, false));
      on('contextmenu', (e) => e.preventDefault());
      on('wheel', (e) => {
        if (G.paused || ui(e) && !e.target.closest('#mapwrap') && !(G.locked && !G.hud.panel)) return; const out = e.deltaY > 0;
        if (e.ctrlKey || this.mode === '2d' || settings.get('roda') === 'zoom') { if (!G.hud.panel) this.zoomStep(out ? -1 : 1); return; }
        if (!G.hud.blocking) G.selectSlot((G.inv?.sel ?? 0) + (out ? 1 : -1));
      }, { passive: true });
    }
    destroyView() { for (const f of this.unb) f(); this.view.destroy(); }

    // entrar ou sair do carro
    ride(c) {
      if (!!c === (this.carA != null)) return; if (!c) { this.carA = null; return; }
      this.carA = this.prevA = c.a; this.view.yaw = c.a; this.view.pitch = -0.08; G.build = false; if (!c.s) G.hud.toast(`${keys.label('frente')}/${keys.label('tras')}: acelerar e travar. ${keys.label('saltar')}: travão de mão. ${keys.label('grito')}: buzina. ${keys.label('interagir')}: sair.`);
    }
    engines(dt) { // som do motor mais perto
      const me = G.me; let b = null, bd = 30; const c = G.pred.car; if (c && !c.s && c.f > 0 && c.h > 0) { audio.setEngine(1, Math.min(1, Math.abs(c.v) / 14)); return; }
      for (const e of this.ents) if (e.k === 33) { const o = this.carS.get(e.id) || { x: e.x, y: e.y, v: 0 }, v = Math.hypot(e.x - o.x, e.y - o.y) / Math.max(dt, 0.001); o.v += (Math.min(16, v) - o.v) * Math.min(1, dt * 5); o.x = e.x; o.y = e.y; this.carS.set(e.id, o); const d = Math.hypot(e.x - me.x, e.y - me.y); if (e.f & 8 && d < bd) { bd = d; b = { o, e }; } }
      if (b) audio.setEngine(1 - bd / 30, Math.min(1, b.o.v / 14), bd < 2 ? 0 : this.pan(b.e.x, b.e.y)); else audio.setEngine(0, 0);
    }

    // ---------------- entradas ----------------
    onPointer(btn, down) {
      if (G.hud.blocking && down) return;
      if (down) audio.unlock();
      if (btn === 0) {
        G.mouseL = down;
        if (down) { G.clickLatch = true; const k = G.items[G.held()?.id]?.kind; if (k === 'food' || k === 'med' || k === 'book' || k === 'misc') this.view.use = 0; } // garante que um clique rápido chega ao anfitrião
        if (down && G.build) { this.placeAtCursor(); this.lastPlace = this.cursorTile(); }
      }
      if (btn === 2) {
        G.mouseR = down;
        if (down) {
          if (G.build) { this._collect = true; G.net.send({ t: 'collect', ...this.cursorTile() }); this._collect = false; }
          else { const it = G.held(); if (it && G.items[it.id].kind === 'place') { this.placeAtCursor(); this.lastPlace = this.cursorTile(); } }
        }
      }
      if (btn === 1 && down) { const w = this.mouseWorld(); G.net.send({ t: 'ping', x: w.x, y: w.y }); }
    }
    cursorTile() { if (this.fp) { const h = this.view.hit; const it = G.held(); if (G.items[it?.id]?.kind === 'place' && !this._collect) return this.view.placeTile(); return h && h.tx >= 0 ? { x: h.tx, y: h.ty } : { x: 0, y: 0 }; } const w = this.mouseWorld(); return { x: Math.floor(w.x), y: Math.floor(w.y) }; }
    placeAtCursor() { const c = this.cursorTile(); G.net.send({ t: 'place', x: c.x, y: c.y }); }
    mouseWorld() { if (this.fp) return this.view.hit || G.me; const p = this.input.activePointer; const w = this.cam.getWorldPoint(p.x, p.y); return { x: w.x / TILE, y: w.y / TILE }; }

    sendInput() {
      const k = G.keys; const blocked = G.hud.typing || G.paused;
      let mx = 0, my = 0;
      if (!blocked) { 
        const [f, d] = axes();
        if (G.pred.car) { mx = this.steer = +d.toFixed(3); my = +(-f).toFixed(3); this.brake = f < 0 || k.has('saltar'); } // volante e acelerador
        else if (this.fp) { const c = Math.cos(this.view.yaw), s = Math.sin(this.view.yaw); mx = +(f * c - d * s).toFixed(4); my = +(f * s + d * c).toFixed(4); } else { mx = +d.toFixed(4); my = +(-f).toFixed(4); } // em 3D anda-se para onde se olha
      }
      // debaixo de água nada-se para onde se olha, também para cima e para baixo
      let mz = 0; if (this.fp && isSea(G.pred.y) && !blocked) { const f = axes()[0], sp = Math.sin(this.view.pitch); if (f && Math.abs(sp) > 0.12) { mz = +(f * sp).toFixed(3); const q = 1 - Math.abs(sp) * 0.6; mx = +(mx * q).toFixed(4); my = +(my * q).toFixed(4); } }
      const w = this.mouseWorld();
      const inp = {
        t: 'i', s: ++G.seq, mx, my, ...(mz ? { mz } : {}), run: !blocked && k.has('correr'), dodge: G.dodgeReq && !blocked, jump: (k.has('saltar') || G.jumpReq) && !G.hud.blocking,
        a: +G.aim.toFixed(3), fire: !!((G.mouseL || G.clickLatch) && !G.build && !G.hud.blocking), ax: +w.x.toFixed(2), ay: +w.y.toFixed(2),
      };
      G.dodgeReq = false; G.jumpReq = false; G.clickLatch = false;
      G.net.send(inp);
      const p = G.pred; this.prevA = p.car?.a; this.prevX = p.x; this.prevY = p.y; this.prevZ = p.z || 0;
      if (!G.dead) { stepPlayer(p, inp, G.world, DT); if (G.pending.length < 120) G.pending.push(inp); }
      // construção contínua ao arrastar
      if (G.build && G.mouseL && !G.hud.blocking) { const c = this.cursorTile(); if (!this.lastPlace || c.x !== this.lastPlace.x || c.y !== this.lastPlace.y) { this.placeAtCursor(); this.lastPlace = c; } }
    }

    // ---------------- ciclo ----------------
    update(time, delta) {
      const dt = Math.min(0.1, delta / 1000);
      G.clock += dt;
      const me = G.me; const time3 = time / 1000;
      this.ents = this.interpEntities(); this.pls = this.interpPlayers();
      if (this.fp) { this.view.hit = this.view.pick(this.ents); G.aim = this.view.yaw; }
      else { const mw = this.mouseWorld(); if (!G.hud.mapOpen) G.aim = Math.atan2(mw.y - me.y, mw.x - me.x); }
      this.acc += dt;
      let n = 0;
      while (this.acc >= DT && n < 4) { this.sendInput(); this.acc -= DT; n++; }
      if (this.acc > DT) this.acc = 0;
      const a = this.acc / DT;
      const decay = Math.exp(-dt * 10); G.offX *= decay; G.offY *= decay;
      if (this.prevX == null) { this.prevX = G.pred.x; this.prevY = G.pred.y; }
      me.x = this.prevX + (G.pred.x - this.prevX) * a + G.offX;
      me.y = this.prevY + (G.pred.y - this.prevY) * a + G.offY; me.z = (this.prevZ || 0) + ((G.pred.z || 0) - (this.prevZ || 0)) * a;
      if (G.pred.car) { const c = G.pred.car, p0 = this.prevA ?? c.a, na = p0 + wrapA(c.a - p0) * a, old = this.carA; this.carA = old == null ? na : old + wrapA(na - old) * (1 - Math.exp(-dt * 25)); if (old != null && this.fp) this.view.yaw = wrapA(this.view.yaw + wrapA(this.carA - old)); } // a vista roda com o carro
      // câmara com ligeira inclinação para o rato
      // câmara presa ao jogador + inclinação suave para o rato (calculada no ecrã, sem realimentação)
      const ptr = this.input.activePointer, zz = this.cam.zoom;
      let lx = (ptr.x - this.scale.width / 2) / (TILE * zz) * 0.2, ly = (ptr.y - this.scale.height / 2) / (TILE * zz) * 0.2;
      const ll = Math.hypot(lx, ly); if (ll > 3) { lx *= 3 / ll; ly *= 3 / ll; }
      if (G.hud.blocking) { lx = 0; ly = 0; }
      const k = 1 - Math.exp(-dt * 6);
      this.leanX = (this.leanX || 0) + (lx - (this.leanX || 0)) * k; this.leanY = (this.leanY || 0) + (ly - (this.leanY || 0)) * k;
      this.camX = me.x + this.leanX; this.camY = me.y + this.leanY;
      // câmara alinhada ao píxel do ecrã
      const z = this.cam.zoom;
      this.cam.centerOn(Math.round(this.camX * TILE * z) / z, Math.round(this.camY * TILE * z) / z);
      // em 2D parado não se gasta tempo no 3D, e vice-versa
      const goal = this.fp ? 0 : 1; this.fly += Math.sign(goal - this.fly) * Math.min(Math.abs(goal - this.fly), dt / 0.75);
      const show2 = this.fly > 0.97, show3 = this.fly < 1; const c3 = this.view.cv, op = show3 ? 1 : 0; if (this._op !== op) { this._op = op; c3.style.opacity = op; c3.style.pointerEvents = 'none'; }
      this.cam.setVisible(show2 && !G.hud.mapOpen); document.getElementById('light').style.display = show2 && !G.hud.mapOpen ? 'block' : 'none';
      this.stepPlayers(time, dt);
      if (show2 && !G.hud.mapOpen) { this.drawWorld(time); this.drawDrops(); this.drawEntities(time); this.drawPlayers(time, dt); this.drawBuild(); this.drawLights(dt); } else this.fireFx();
      this.drawFx(dt);
      if (show3 && !G.hud.mapOpen) this.view.render(this, dt, time3, this.ents, this.pls, this.fly); else if ((this.view.frame++ & 3) === 0) this.view.stream();
      this.over.draw(dt, show3);
      this.flashes = this.flashes.filter(f => (f.t -= dt) > 0);
      G.hud.update(dt);
      this.engines(dt);
      audio.setRain(isUnder(me.y) ? 0 : { chuva: 0.7, trovoada: 1 }[G.time.w] || 0, this.view.indoor(Math.floor(me.x), Math.floor(me.y)));
      audio.setMood(isSea(me.y) ? 'agua' : isUnder(me.y) ? 'caverna' : G.time.b || G.time.fin ? 'sangue' : G.time.ph === 'noite' || G.time.ph === 'crepusculo' ? 'noite' : 'dia');
    }

    isRot(x, y) {
      const ck = ((x / CHUNK) | 0) + ((y / CHUNK) | 0) * CHUNKS;
      let c = G.rotCache.get(ck);
      if (!c) { c = new Uint8Array(CHUNK * CHUNK); const x0 = ((x / CHUNK) | 0) * CHUNK, y0 = ((y / CHUNK) | 0) * CHUNK; for (let i = 0; i < CHUNK * CHUNK; i++) c[i] = G.world.rot.isRot(x0 + (i % CHUNK), y0 + ((i / CHUNK) | 0)) ? 1 : 0; G.rotCache.set(ck, c); }
      return c[(y % CHUNK) * CHUNK + (x % CHUNK)] === 1;
    }

    drawWorld(time) {
      const v = this.cam.worldView;
      const tx0 = Math.floor(v.x / TILE) - 1, ty0 = Math.floor(v.y / TILE) - 1, tx1 = Math.ceil((v.x + v.width) / TILE) + 1, ty1 = Math.ceil((v.y + v.height) / TILE) + 1;
      this.ground.clear(); this.objs.clear(); this.shadows.clear();
      const w = G.world; const wave = Math.floor(time / 700);
      const cracks = []; const animObjs = [];
      for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) {
        const c = w.chunkAt(x, y); if (!c) continue;
        const i = (y % CHUNK) * CHUNK + (x % CHUNK);
        const t = c.t[i];
        let vv = (hash2(x, y, 11) * 4) | 0;
        if (t === T.AGUA || t === T.AGUA_FUNDA) vv = (vv + wave) & 3;
        const rot = ROT_TERRAIN.has(t) && this.isRot(x, y);
        this.ground.create(x * TILE, y * TILE, (rot ? 'r' : 't') + t + '_' + vv);
        const o = c.o[i];
        const water = t === T.AGUA || t === T.AGUA_FUNDA;
        // margens: cada vizinho de maior prioridade entra por este bloco
        const pri = rot && !water ? ROT_PRI : EDGE_PRI[t] || 0;
        if (pri) for (let d = 0; d < 4; d++) {
          const nx = x + DIRS[d][0], ny = y + DIRS[d][1], nt = w.getT(nx, ny); const np = EDGE_PRI[nt]; if (!np) continue;
          const nw = nt === T.AGUA || nt === T.AGUA_FUNDA, nr = !nw && ROT_TERRAIN.has(nt) && this.isRot(nx, ny);
          if ((nr ? ROT_PRI : np) > pri) this.ground.create(x * TILE, y * TILE, (nr ? 'er_' : 'e' + nt + '_') + d + '_' + ((x + y) & 1));
        }
        if (!o && !rot) { const q = hash2(x, y, 21); if ((t === T.RELVA || t === T.FLORESTA) && q < 0.05) this.ground.create(x * TILE, y * TILE, 'deco_' + (t === T.FLORESTA && q < 0.03 ? 3 : (q * 1000 | 0) % 3)); else if ((t === T.CAVERNA || t === T.ROCHA_CHAO) && q < 0.06) this.ground.create(x * TILE, y * TILE, 'deco_4'); }
        if (!OBJECTS[o].solid || !WALLS.has(o)) { const up = w.getO(x, y - 1); if (WALLS.has(up) || (t === T.CAVERNA || t === T.FUNDO) && CAVE_ORE[up] !== undefined) this.shadows.create(x * TILE, y * TILE, 'sh_wall'); }
        if (o) {
          let f = 'o' + o;
          if (o === O.ARVORE) { f = rot ? 'tree_dead' : 'tree_' + ((hash2(x, y, 3) * 3) | 0); } else if (o === O.ARVORE_MORTA) f = 'tree_dead';
          const big = f.startsWith('tree');
          if ((t === T.CAVERNA || t === T.FUNDO) && CAVE_ORE[o] !== undefined) { const so = w.getO(x, y + 1); f = 'c' + o + (w.chunkAt(x, y + 1) && !(CAVE_ORE[so] !== undefined) && w.getT(x, y + 1) !== T.VAZIO ? 'f' : ''); }
          else if (big) this.shadows.create(x * TILE - 12, y * TILE + 14, 'sh_l');
          else if (!WALLS.has(o) && !NO_SHADOW.has(o)) this.shadows.create(x * TILE - 2, y * TILE + 15, 'sh_m');
          const hk = x + ',' + y; const ht = this.hitAnims.get(hk);
          if (ht != null) animObjs.push([x, y, f, ht]); else if (big) this.objs.create(x * TILE - 8, y * TILE - 28, f); else this.objs.create(x * TILE, y * TILE, f);
          const def = OBJECTS[o];
          if (def.hp > 30 && c.h[i] < def.hp * 0.85 && (def.built || def.solid)) cracks.push(x, y, c.h[i] / def.hp);
        }
      }
      this.drawHitAnims(animObjs);
      for (let k = 0; k < cracks.length; k += 3) { const f = cracks[k + 2]; this.objs.create(cracks[k] * TILE, cracks[k + 1] * TILE, f < 0.3 ? 'crack3' : f < 0.6 ? 'crack2' : 'crack1'); }
      // manchas de sangue no chão
      const g = this.decalG; g.clear();
      const now = performance.now();
      this.decals = this.decals.filter(d => now - d.t < 40000);
      for (const d of this.decals) { const al = Math.min(0.55, (40000 - (now - d.t)) / 40000); g.fillStyle(d.c, al); g.fillCircle(d.x * TILE, d.y * TILE, d.r); g.fillCircle(d.x * TILE + d.r * 0.7, d.y * TILE + d.r * 0.3, d.r * 0.6); }
      // ciclo das luzes (a 10 Hz)
      if (time - this.lightScan > 100) { this.lightScan = time; this.scanLights(tx0, ty0, tx1, ty1); }
    }
    // animação ao bater num objeto: abana, achata e pisca
    drawHitAnims(list) {
      const now = performance.now(); const DUR = 240;
      let i = 0;
      for (const [x, y, f, t0] of list) {
        const age = now - t0; if (age > DUR) { this.hitAnims.delete(x + ',' + y); const b = f.startsWith('tree'); this.objs.create(x * TILE - (b ? 8 : 0), y * TILE - (b ? 28 : 0), f); continue; }
        const t = age / DUR, k = 1 - t;
        let img = this.animPool[i]; if (!img) { img = this.add.image(0, 0, 'atlas', f).setDepth(2.05).setOrigin(0.5, 0.95); this.animPool[i] = img; }
        img.setVisible(true).setFrame(f)
          .setPosition(x * TILE + 16 + Math.sin(t * 38) * 2.5 * k, y * TILE + 30)
          .setScale(1 + 0.12 * Math.sin(t * Math.PI) * k, 1 - 0.1 * Math.sin(t * Math.PI) * k)
          .setRotation(Math.sin(t * 26) * 0.09 * k);
        if (age < 60) img.setTintFill(0xffffff); else img.clearTint();
        i++;
      }
      for (; i < this.animPool.length; i++) this.animPool[i].setVisible(false);
    }
    scanLights(tx0, ty0, tx1, ty1) {
      const L = []; const w = G.world; const m = 14;
      for (let y = ty0 - m; y <= ty1 + m; y++) for (let x = tx0 - m; x <= tx1 + m; x++) {
        const o = w.getO(x, y); if (!o) continue; const def = OBJECTS[o]; if (!def.light) continue;
        if (def.powered && !G.powered.has(x + ',' + y)) continue;
        L.push({ x: x + 0.5, y: y + 0.5, r: def.light, c: def.lightColor, flick: o === O.TOCHA || o === O.FOGUEIRA });
      }
      this.lights = L;
    }
    drawDrops() {
      const list = G.drops; let i = 0;
      const v = this.cam.worldView; const bob = Math.sin(performance.now() / 300) * 2;
      for (const d of list) {
        if (d.x * TILE < v.x - 40 || d.x * TILE > v.right + 40 || d.y * TILE < v.y - 40 || d.y * TILE > v.bottom + 40) continue;
        let img = this.dropPool[i]; if (!img) { img = this.add.image(0, 0, 'atlas', 'backpack').setDepth(3); this.dropPool[i] = img; }
        img.setVisible(true).setFrame(d.bp ? 'backpack' : 'i_' + d.it).setScale(d.bp ? 0.8 : 0.6).setPosition(d.x * TILE, d.y * TILE + bob);
        i++;
      }
      for (; i < this.dropPool.length; i++) this.dropPool[i].setVisible(false);
    }
    // quem está noutro andar passa para o meu referencial: lo = andares de diferença, y0 = posição verdadeira
    shift(e) { const y = relY(e.y, G.me.y); return y === e.y ? e : { ...e, y, y0: e.y, lo: levelOf(layerOf(e.y)) - levelOf(layerOf(G.me.y)) }; }
    interpEntities() {
      const S = G.entSnaps; if (!S.length) return [];
      const rt = performance.now() - 140;
      let s0 = S[0], s1 = S[0];
      for (let i = 0; i < S.length; i++) { if (S[i].t <= rt) s0 = S[i]; if (S[i].t >= rt) { s1 = S[i]; break; } s1 = S[i]; }
      const span = s1.t - s0.t; const a = span > 0 ? Math.max(0, Math.min(1, (rt - s0.t) / span)) : 1;
      const out = [];
      for (const [id, e1] of s1.m) {
        const e0 = s0.m.get(id);
        if (e0 && Math.abs(e1.y - e0.y) < 200) out.push({ ...e1, x: e0.x + (e1.x - e0.x) * a, y: e0.y + (e1.y - e0.y) * a });
        else out.push(e1);
      }
      return out.map(e => this.shift(e));
    }
    drawEntities(time) {
      const ents = this.ents;
      const seen = new Set();
      const g = this.fxG; this.entSh.clear();
      for (const e of ents) {
        seen.add(e.id);
        if (e.k === 33) { const mine = G.pred.car?.id === e.id; let img = this.entImgs.get(e.id); if (!img) { img = this.add.image(0, 0, 'atlas', 'car' + e.id % 4).setDepth(5.2); this.entImgs.set(e.id, img); } img.setPosition((mine ? G.me.x : e.x) * TILE, (mine ? G.me.y : e.y) * TILE).setRotation(mine ? this.carA ?? e.a : e.a).setScale(1.72); continue; }
        let img = this.entImgs.get(e.id);
        let frame, scale = 1;
        if (e.k < 20) frame = 'z_' + ZT_BY_ID[e.k];
        else if (e.k < 40) frame = 'a_' + ANIMAL_BY_ID[e.k];
        else if (e.k === PROJ.acido) frame = 'acid';
        else if (e.k === PROJ.molotov) { frame = 'i_molotov'; scale = 0.7; }
        else if (e.k === PROJ.fogo) frame = null;
        if (e.k === PROJ.fogo) {
          if (Math.random() < 0.9) for (let i = 0; i < 2; i++) this.particles.push({ x: e.x + (Math.random() - 0.5) * 3, y: e.y + (Math.random() - 0.5) * 3, vx: 0, vy: -1.5 - Math.random(), life: 0.5, max: 0.5, c: Math.random() < 0.5 ? 0xff7020 : 0xffc040, s: 3 });
          continue;
        }
        if (!img) { img = this.add.image(0, 0, 'atlas', frame).setDepth(4); this.entImgs.set(e.id, img); }
        if (e.k < 40) {
          const king = e.k === ZT.rei.id; if (!king) frame += walkFrame(img, e.x, e.y, time);
          const sh = king ? 'sh_l' : 'sh_s'; this.entSh.create(e.x * TILE - (king ? 30 : 14), e.y * TILE - (king ? 2 : 2), sh);
        }
        img.setFrame(frame).setPosition(e.x * TILE, e.y * TILE).setScale(scale);
        if (e.k < 40) img.setRotation(e.a);
        else img.setRotation(e.k === PROJ.molotov ? time / 80 : 0);
        if (e.f & 1) img.setTintFill(0xffffff);
        else if (e.f & 16) img.setTint(0xffa060);
        else if (e.f & 4) img.setTint(0x90ff90);
        else if (e.f & 32 && e.k < 20) img.setTint(0xff7090);
        else if (e.f & 64 && e.k > 30) img.setTint(0x907070);
        else img.clearTint();
        if (e.f & 8) img.setScale(scale * (1 + 0.06 * Math.sin(time / 40)));
        // elites brilham
        if (e.f & 4) { g.fillStyle(0x60ff60, 0.12); g.fillCircle(e.x * TILE, e.y * TILE, 20); }
        if (e.f & 16 && Math.random() < 0.4) this.particles.push({ x: e.x, y: e.y, vx: 0, vy: -2, life: 0.4, max: 0.4, c: 0xff8020, s: 3 });
        // barra de vida
        if (e.k < 40 && (e.hp < 255 || e.k === ZT.brutamontes.id || e.k === ZT.rei.id)) {
          const big = e.k === ZT.rei.id; const w = big ? 70 : 26; const yy = e.y * TILE - (big ? 44 : 22);
          g.fillStyle(0x000000, 0.6); g.fillRect(e.x * TILE - w / 2, yy, w, big ? 6 : 3);
          g.fillStyle(e.k < 20 ? (big ? 0x8ad040 : 0xd04040) : e.k > 30 ? 0x70c050 : 0xd0a040, 0.9); g.fillRect(e.x * TILE - w / 2, yy, w * e.hp / 255, big ? 6 : 3);
        }
      }
      for (const [id, img] of this.entImgs) if (!seen.has(id)) { img.destroy(); this.entImgs.delete(id); }
    }
    interpPlayers() {
      const S = G.plSnaps; if (!S.length) return new Map();
      const rt = performance.now() - 100;
      let s0 = S[0], s1 = S[0];
      for (let i = 0; i < S.length; i++) { if (S[i].t <= rt) s0 = S[i]; if (S[i].t >= rt) { s1 = S[i]; break; } s1 = S[i]; }
      const span = s1.t - s0.t; const a = span > 0 ? Math.max(0, Math.min(1, (rt - s0.t) / span)) : 1;
      const m = new Map();
      for (const p1 of s1.pl) { const p0 = s0.pl.find(q => q.id === p1.id); m.set(p1.id, this.shift(p0 && Math.abs(p1.y - p0.y) < 200 ? { ...p1, x: p0.x + (p1.x - p0.x) * a, y: p0.y + (p1.y - p0.y) * a, z: (p0.z || 0) + ((p1.z || 0) - (p0.z || 0)) * a } : p1)); }
      return m;
    }
    // o que não depende da vista: objetos dos jogadores, passos e balões
    stepPlayers(time, dt) {
      const seen = new Set();
      for (const p of G.players) {
        seen.add(p.id); const mine = p.id === G.myId, ip = mine ? { x: G.me.x, y: G.me.y, z: G.me.z } : this.pls.get(p.id) || p;
        let o = this.plObjs.get(p.id);
        if (!o) { o = { body: this.add.image(0, 0, 'atlas', 'p0').setDepth(5), held: this.add.image(0, 0, 'atlas', 'i_lanca').setDepth(5.1).setScale(0.75), swing: 0, swingA: 0, swingArc: 0, dist: 0, bubbleT: 0 }; this.plObjs.set(p.id, o); }
        if (o.swing > 0) o.swing -= dt; if (o.bubbleT > 0) o.bubbleT -= dt;
        const d = o.lx == null ? 0 : Math.hypot(ip.x - o.lx, ip.y - o.ly); o.lx = ip.x; o.ly = ip.y; if (d < 2) o.dist += d;
        const z = ip.z || 0; if (o.lz > 0 && !z) o.dist = 9; o.lz = z; // passo ao aterrar
        if (!(p.f & 7) && !p.cr && !z && !isSea(ip.y) && o.dist > 1.3) { o.dist = 0; const d2 = Math.hypot(ip.x - G.me.x, ip.y - G.me.y); if (d2 < 14) audio.play('step_' + (STEP_SND[G.world.getT(Math.floor(ip.x), Math.floor(ip.y))] || 'erva'), (mine ? 0.8 : 0.7) * (1 - d2 / 14), this.pan(ip.x, ip.y, 12)); }
      }
      for (const [id, o] of this.plObjs) if (!seen.has(id)) { o.body.destroy(); o.held.destroy(); this.plObjs.delete(id); }
    }
    // som à esquerda ou à direita, conforme o lado para onde se olha
    pan(x, y, r = 20) { const dx = x - G.me.x, dy = y - G.me.y, a = this.fp ? this.view.yaw : -Math.PI / 2; const k = -dx * Math.sin(a) + dy * Math.cos(a), d = Math.hypot(dx, dy); return Math.max(-0.9, Math.min(0.9, k / Math.max(d, r * 0.4))); }
    fireFx() { for (const e of this.ents) { if (e.k === PROJ.fogo && Math.random() < 0.9) for (let i = 0; i < 2; i++) this.particles.push({ x: e.x + (Math.random() - 0.5) * 3, y: e.y + (Math.random() - 0.5) * 3, vx: 0, vy: -1.5 - Math.random(), life: 0.5, max: 0.5, c: Math.random() < 0.5 ? 0xff7020 : 0xffc040, s: 5 }); if (e.f & 16 && e.k < 40 && Math.random() < 0.4) this.particles.push({ x: e.x, y: e.y, vx: 0, vy: -2, life: 0.4, max: 0.4, c: 0xff8020, s: 4 }); } }
    canPlace(c, obj) { const t = G.world.getT(c.x, c.y); if (G.items[G.held()?.id]?.floor) return isUp(c.y) && t === T.VAZIO && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => G.world.getT(c.x + i, c.y + j) !== T.VAZIO) && Math.hypot(c.x + 0.5 - G.me.x, c.y + 0.5 - G.me.y) <= PLAYER.placeReach; return !G.world.getO(c.x, c.y) && !TERRAIN[t].solid && t !== T.AGUA && Math.hypot(c.x + 0.5 - G.me.x, c.y + 0.5 - G.me.y) <= PLAYER.placeReach; }
    drawPlayers(time, dt) {
      const ps = this.pls; this.entSh2 = 0;
      for (const p of G.players) {
        const mine = p.id === G.myId, o = this.plObjs.get(p.id), ip = mine ? { ...p, x: G.me.x, y: G.me.y, z: G.me.z, a: G.aim } : (ps.get(p.id) || p);
        const px = ip.x * TILE, gy = ip.y * TILE, py = gy - (ip.z || 0) * 18;
        const dead = p.f & 2, down = p.f & 1, lying = p.f & 4, dodge = p.f & 8;
        if (p.cr) { o.body.setVisible(false); o.held.setVisible(false); continue; }
        o.body.setVisible(!dead).setPosition(px, py);
        if (down || lying) o.body.setFrame(down ? 'p_down' : 'p' + p.c).setRotation(lying ? -Math.PI / 2 : 0);
        else {
          o.body.setFrame('p' + p.c + walkFrame(o, ip.x, ip.y, time)).setRotation(ip.a);
          if (!dead) this.entSh.create(px - 14, gy - 2, 'sh_s');
        }
        o.body.setAlpha(dodge ? 0.6 : 1);
        if (p.f & 32) o.body.setTint(0xffd0a0); else o.body.clearTint();
        // item na mão (com animação de golpe)
        if (p.it && !dead && !down && !lying) {
          let ha = ip.a;
          if (o.swing > 0) { const f = 1 - Math.max(0, o.swing) / 0.14; ha = o.swingA - o.swingArc / 2 + o.swingArc * f; }
          const kind = G.items[p.it]?.kind;
          const dist = kind === 'ranged' || kind === 'melee' ? 14 : 12;
          o.held.setVisible(true).setFrame('i_' + p.it).setPosition(px + Math.cos(ha + 0.5) * dist, py + Math.sin(ha + 0.5) * dist).setRotation(ha + (kind === 'melee' ? Math.PI / 4 : 0));
          o.held.setFlipY(Math.cos(ha) < 0 && kind === 'ranged');
        } else o.held.setVisible(false);
      }
    }
    bubble(id, text) { const o = this.plObjs.get(id); if (o) { o.bubble = text; o.bubbleT = 3; } }

    // ---------------- efeitos ----------------
    fx(list) { // f.lo: aconteceu noutro andar
      for (const f of list) { const np = this.particles.length, nd = this.decals.length, nf = this.floats.length; this.fx1([f]); if (!f.lo) continue; this.decals.length = Math.min(this.decals.length, nd); for (let i = np; i < this.particles.length; i++) this.particles[i].lo = f.lo; for (let i = nf; i < this.floats.length; i++) this.floats[i].lo = f.lo; }
    }
    fx1(list) {
      const me = G.me;
      for (const f of list) {
        const x = f.x ?? f.x1, y = f.y ?? f.y1;
        const dist = x != null ? Math.hypot(x - me.x, y - me.y) : 0;
        const vol = Math.max(0, 1 - dist / 40), pan = x != null ? this.pan(x, y) : 0;
        switch (f.k) {
          case 'snd': audio.play(f.s, vol, pan); if (f.shake) this.shake(90, f.shake * vol); if (f.s.startsWith('shot_')) this.flashes.push({ x, y, t: 0.06 }); break;
          case 'swing': { const o = this.plObjs.get(f.id); if (f.id === G.myId) this.view.sw = 0; if (o) { o.swing = 0.14; o.swingA = f.a; o.swingArc = Math.min(2.4, f.arc * Math.PI / 180); } this.swings.push({ id: f.id, x: f.x, y: f.y, a: f.a, r: f.r, arc: f.arc * Math.PI / 180, life: 0.1 }); audio.play('swing', vol, pan); break; }
          case 'hit': {
            for (let i = 0; i < (f.crit ? 14 : 8); i++) { const a = Math.random() * 6.28, s = 2 + Math.random() * 5; this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.4, max: 0.4, c: f.blood === 2 ? 0xa02020 : f.pl ? 0xc02020 : 0x6a1a1a, s: 3 }); }
            if (Math.random() < 0.5) this.decals.push({ x: x + (Math.random() - 0.5) * 0.5, y: y + (Math.random() - 0.5) * 0.5, r: 4 + Math.random() * 6, c: f.blood === 2 ? 0x701515 : 0x4a1010, t: performance.now() });
            if (this.decals.length > 220) this.decals.shift();
            if (!f.pl) this.floatText(x, y - 0.3, (f.crit ? '✦' : '') + f.dmg, f.crit ? '#ffe040' : '#ffffff');
            audio.play(f.crit ? 'crit' : 'hit', vol, pan); break;
          }
          case 'die': audio.play('die', vol, pan); this.view.died(x, y, f.lo && { n: f.lo, s: (levelOf(layerOf(me.y)) ? layerOf(me.y) : 0) * WORLD - (levelOf(layerOf(me.y)) + f.lo ? levelOf(layerOf(me.y)) + f.lo + 2 : 0) * WORLD }); for (let i = 0; i < 16; i++) { const a = Math.random() * 6.28, s = 1 + Math.random() * 4; this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.6, max: 0.6, c: 0x3a4a2a, s: 4 }); } this.decals.push({ x, y, r: 11, c: 0x3a1010, t: performance.now() }); break;
          case 'chip': { this.hitAnims.delete(Math.floor(x) + ',' + Math.floor(y)); this.hitAnims.set(Math.floor(x) + ',' + Math.floor(y), performance.now()); const c = OBJ_PARTICLE[f.o] || 0x6a5a40; for (let i = 0; i < 4; i++) { const a = Math.random() * 6.28; this.particles.push({ x, y, vx: Math.cos(a) * 3, vy: Math.sin(a) * 3, life: 0.3, max: 0.3, c, s: 2 }); } audio.play('chip', vol, pan); break; }
          case 'break': { const c = OBJ_PARTICLE[f.o] || 0x7a6a50; for (let i = 0; i < 18; i++) { const a = Math.random() * 6.28, s = 1 + Math.random() * 5; this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.6, max: 0.6, c, s: 3 }); } audio.play('break', vol, pan); break; }
          case 'tracer': { const own = dist < 0.8; if (own) this.view.recoil = 1; this.tracers.push({ ...f, own, life: 0.07, c: 0xfff0a0 }); } this.flashes.push({ x: f.x1, y: f.y1, t: 0.05 }); break;
          case 'arrow': if (dist < 0.8) this.view.recoil = 0.5; this.tracers.push({ ...f, own: dist < 0.8, life: 0.12, c: 0xc0a070 }); audio.play('shot_arco', vol, pan); break;
          case 'boom': {
            for (let i = 0; i < (f.fire ? 25 : 50); i++) { const a = Math.random() * 6.28, s = 2 + Math.random() * 9; this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.7, max: 0.7, c: [0xff9020, 0xffd040, 0x606060, 0xff5010][i % 4], s: 4 }); }
            if (!f.fire) { this.shake(300, 0.02 * Math.max(0.2, vol)); audio.play('boom', vol, pan); this.decals.push({ x, y, r: 26, c: 0x1a1410, t: performance.now() }); }
            this.flashes.push({ x, y, t: 0.15, r: 7 }); break;
          }
          case 'acid': for (let i = 0; i < 10; i++) { const a = Math.random() * 6.28; this.particles.push({ x, y, vx: Math.cos(a) * 3, vy: Math.sin(a) * 3, life: 0.5, max: 0.5, c: 0xa0e040, s: 3 }); } audio.play('acid', vol, pan); break;
          case 'bolt': { this.view.bolt(x, y); this.boltT = 0.25; setTimeout(() => audio.play('thunder', Math.max(0.35, 1 - dist / 70), pan), Math.min(2200, dist * 28)); if (dist < 25) this.shake(260, 0.012); for (let i = 0; i < 30; i++) { const a = Math.random() * 6.28, s = 2 + Math.random() * 8; this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.6, max: 0.6, c: i % 2 ? 0xffe0a0 : 0xffffff, s: 3 }); } break; }
          case 'heart': for (let i = 0; i < 10; i++) { const a = Math.random() * 6.28; this.particles.push({ x, y, vx: Math.cos(a) * 1.6, vy: Math.sin(a) * 1.6, life: 0.9, max: 0.9, c: 0xff6080, s: 4 }); } audio.play('heart', vol, pan); break;
          case 'hurt': G.hud.hurtFlash(f.a); this.over.hurt(); this.shake(120, 0.006 + f.a * 0.01); audio.play('hurt'); break;
        }
      }
    }
    shake(ms, k) { this.cam.shake(ms, k * settings.get('tremor')); this.view.shake = Math.min(1, Math.max(this.view.shake, k * 28)); }
    floatText(x, y, text, color) { this.over.hitT = 0.12; if (settings.get('dano')) this.floats.push({ x: x + (Math.random() - 0.5) * 0.3, y, text, color, life: 0.8 }); if (this.floats.length > 60) this.floats.shift(); }
    drawFx(dt) {
      const g = this.fxG; g.clear();
      for (const p of this.particles) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.9; p.vy *= 0.9; g.fillStyle(p.c, Math.max(0, p.life / p.max)); g.fillRect(p.x * TILE - p.s / 2, p.y * TILE - p.s / 2, p.s, p.s); }
      this.particles = this.particles.filter(p => p.life > 0);
      if (this.particles.length > 1500) this.particles.splice(0, this.particles.length - 1500);
      for (const t of this.tracers) { t.life -= dt; g.lineStyle(2, t.c, Math.max(0, t.life * 12)); g.lineBetween(t.x1 * TILE, t.y1 * TILE, t.x2 * TILE, t.y2 * TILE); }
      this.tracers = this.tracers.filter(t => t.life > 0);
      for (const s of this.swings) {
        s.life -= dt; const o = s.id === G.myId ? G.me : null; const x = (o ? o.x : s.x) * TILE, y = (o ? o.y : s.y) * TILE;
        g.lineStyle(3, 0xffffff, Math.max(0, s.life * 5)); g.beginPath(); g.arc(x, y, s.r * TILE * 0.85, s.a - s.arc / 2, s.a + s.arc / 2); g.strokePath();
      }
      this.swings = this.swings.filter(s => s.life > 0);
      for (const f of this.floats) f.life -= dt;
      this.floats = this.floats.filter(f => f.life > 0);
      // pings
      const now = performance.now();
      G.pings = G.pings.filter(p => now - p.t < 7000);
      for (const p of G.pings) { const b = Math.sin(now / 150) * 3; g.fillStyle(0xffe040, 0.9); g.fillTriangle(p.x * TILE - 7, p.y * TILE - 20 + b, p.x * TILE + 7, p.y * TILE - 20 + b, p.x * TILE, p.y * TILE - 6 + b); g.lineStyle(2, 0xffe040, 0.6); g.strokeCircle(p.x * TILE, p.y * TILE, 6 + ((now - p.t) / 60) % 14); }
    }
    drawBuild() {
      const g = this.buildG; g.clear();
      const it = G.held(); const d = it && G.items[it.id];
      const show = !G.pred.car && (G.build || (d && d.kind === 'place'));
      if (!show || G.hud.blocking) { this.ghost.setVisible(false); return; }
      const c = this.cursorTile(); const me = G.me;
      if (G.build) {
        g.lineStyle(1, 0xffffff, 0.12);
        for (let k = -6; k <= 7; k++) { g.lineBetween((c.x + k) * TILE, (c.y - 6) * TILE, (c.x + k) * TILE, (c.y + 7) * TILE); g.lineBetween((c.x - 6) * TILE, (c.y + k) * TILE, (c.x + 7) * TILE, (c.y + k) * TILE); }
      }
      if (d && d.kind === 'place') {
        const ok = this.canPlace(c, d.obj);
        this.ghost.setVisible(true).setFrame(d.floor ? 't' + T.SOALHO + '_0' : 'o' + d.obj).setPosition(c.x * TILE + 16, c.y * TILE + 16).setTint(ok ? 0x80ff80 : 0xff6060);
        g.lineStyle(2, ok ? 0x40ff40 : 0xff4040, 0.9); g.strokeRect(c.x * TILE, c.y * TILE, TILE, TILE);
      } else {
        this.ghost.setVisible(false);
        const o = G.world.getO(c.x, c.y); const def = OBJECTS[o];
        g.lineStyle(2, def?.built ? 0xffc040 : 0xffffff, 0.6); g.strokeRect(c.x * TILE, c.y * TILE, TILE, TILE);
      }
    }

    // ---------------- luz (camada escura com círculos de luz) ----------------
    drawLights(dt) {
      const cv = G.lightCanvas, ctx = G.lightCtx; const W = cv.width, H = cv.height; const sc = W / this.scale.width;
      ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, W, H);
      const under = isUnder(G.me.y), sea = isSea(G.me.y);
      let dark = sea ? 0.55 + 0.4 * darknessAt(G.clock) : under ? 1 : darknessAt(G.clock); if (G.time.fin) dark = 1;
      const z = this.cam.zoom; const v = this.cam.worldView;
      const S = (x, y) => [((x * TILE) - v.x) * z * sc, ((y * TILE) - v.y) * z * sc];
      const R = (r) => r * TILE * z * sc;
      const now = performance.now();
      if (dark > 0.01) {
        ctx.fillStyle = sea ? `rgba(4,26,44,${dark})` : under ? 'rgba(2,2,7,0.965)' : G.time.b ? `rgba(30,2,6,${0.94 * dark})` : `rgba(3,3,10,${0.93 * dark})`;
        ctx.fillRect(0, 0, W, H);
        ctx.globalCompositeOperation = 'destination-out';
        const L = G.art.light, C = G.art.cone;
        const circle = (x, y, r, al = 1) => { const [sx, sy] = S(x, y); const rr = R(r); if (sx + rr < 0 || sy + rr < 0 || sx - rr > W || sy - rr > H) return; ctx.globalAlpha = al; ctx.drawImage(L, sx - rr, sy - rr, rr * 2, rr * 2); };
        for (const l of this.lights) circle(l.x, l.y, l.r * (l.flick ? 1 + Math.sin(now / 90 + l.x) * 0.04 : 1));
        for (const p of G.players) {
          if (p.f & 2 || p.cr) continue;
          const mine = p.id === G.myId; const pos = mine ? G.me : (this.plObjs.get(p.id)?.body ?? p);
          const x = mine ? pos.x : pos.x / TILE, y = mine ? pos.y : pos.y / TILE; const a = mine ? G.aim : p.a;
          circle(x, y, 3.6, 0.95);
          const [sx, sy] = S(x, y); const rr = R(12.5);
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(a); ctx.globalAlpha = 0.95; ctx.drawImage(C, 0, -rr, rr, rr * 2); ctx.restore();
        }
        for (const f of this.flashes) circle(f.x, f.y, f.r || 4, 0.8);
        for (const e of this.ents) if (e.k === 33 && (e.f & 8 || G.pred.car?.id === e.id)) { const my = G.pred.car?.id === e.id, q = my ? G.me : e, a = my ? this.carA ?? e.a : e.a; circle(q.x, q.y, 3.6, 0.95); if (!(e.f & 8)) continue; const [sx, sy] = S(q.x + Math.cos(a) * 1.4, q.y + Math.sin(a) * 1.4), rr = R(18); ctx.save(); ctx.translate(sx, sy); ctx.rotate(a); ctx.globalAlpha = 0.95; ctx.drawImage(C, 0, -rr * 0.6, rr, rr * 1.2); ctx.restore(); }
        ctx.globalAlpha = 1;
        // cor quente das fontes de luz
        ctx.globalCompositeOperation = 'lighter';
        for (const l of this.lights) {
          const [sx, sy] = S(l.x, l.y); const rr = R(l.r * 0.8); if (sx + rr < 0 || sy + rr < 0 || sx - rr > W || sy - rr > H) continue;
          const c = l.c || 0xffa040; const gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, rr);
          gr.addColorStop(0, `rgba(${c >> 16},${(c >> 8) & 255},${c & 255},${0.22 * dark})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = gr; ctx.fillRect(sx - rr, sy - rr, rr * 2, rr * 2);
        }
      }
      // crepúsculo: céu vermelho
      if (G.time.ph === 'crepusculo' && !under) { ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = `rgba(170,40,20,${0.22 * (1 - Math.abs(dark - 0.5) * 2) + 0.05})`; ctx.fillRect(0, 0, W, H); }
      if (G.meState?.rot) { ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(60,90,20,0.12)'; ctx.fillRect(0, 0, W, H); }
    }
  };
}
