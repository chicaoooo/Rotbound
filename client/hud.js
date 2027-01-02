// HUD e janelas (HTML por cima do jogo): barras, barra rápida, relógio, minimapa, inventário,
// crafting, habilidades, baús, mapa, chat e avisos.
import { icons } from './art.js';
import { store } from './store.js';
import { settings, keys, ACTIONS, TOUCH } from './settings.js';
import { recipeState, learnable, alwaysOn } from '../shared/recipes.js';
import { SKILLS, TREES } from '../shared/skills.js';
import { JOBS, JOB_NAME } from '../shared/people.js';
import { OBJECTS, TERRAIN, O, T, CHUNK, CHUNKS, WORLD, CENTER, isUnder, layerOf, PLAYER_COLORS, PHASES, DAY_LENGTH, phaseAt, STATIONS, SLOT } from '../shared/constants.js';

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const colorCss = (i) => '#' + (PLAYER_COLORS[i] ?? 0xcccccc).toString(16).padStart(6, '0');

export class Hud {
  constructor(game) {
    this.g = game; this.items = game.items; this.recipes = game.recipes;
    this.root = $('#hud'); this.root.innerHTML = HUD_HTML; this.root.style.display = 'block';
    this.inv = null; this.panel = null; this.tab = 'inv'; this.pick = null; this.chest = null; this.mapOpen = false;
    this.craftStation = 'maos'; this.mapZoom = 2; this.markers = [];
    this.markers = store.get('markers_' + game.seed, []) || [];
    this.chunkImgs = new Map();
    this.mapChunks = new Map(); this.mapAsked = new Set(); this.mapWant = []; this.mapGen = []; this.trade = null; // mapa de outras sessões e troca
    this.buildHotbar();
    this.mini = $('#minimap'); this.miniCtx = this.mini.getContext('2d');
    this.map = $('#mapcanvas'); this.mapCtx = this.map.getContext('2d');
    $('#chatin').addEventListener('blur', () => { if (document.hasFocus()) this.closeChat(); });
    $('#pclose').onclick = () => this.closePanel();
    $('#chatin').addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { const t = e.target.value.trim(); if (t) this.g.net.send({ t: 'chat', text: t }); e.target.value = ''; this.closeChat(); }
      if (e.key === 'Escape') { e.target.value = ''; this.closeChat(); }
    });
    this.root.addEventListener('contextmenu', e => e.preventDefault());
    // mapa: arrastar desloca, clique marca, clique direito apaga, botão do meio chama os companheiros
    const at = (e) => { const r = this.map.getBoundingClientRect(), z = this.mapZoom; return [this.g.me.x + this.panX + (e.clientX - r.left - r.width / 2) / z, this.g.me.y + this.panY + (e.clientY - r.top - r.height / 2) / z]; };
    this.panX = this.panY = 0; let drag = null;
    this.map.addEventListener('pointerdown', (e) => {
      const [wx, wy] = at(e), z = this.mapZoom; e.preventDefault();
      if (e.button === 1) this.g.net.send({ t: 'ping', x: wx, y: wy, kind: 'mapa' });
      else if (e.button === 2) { this.markers = this.markers.filter(m => Math.hypot(m.x - wx, m.y - wy) > 12 / z); store.set('markers_' + this.g.seed, this.markers); }
      else if (e.button === 0) { drag = { x: e.clientX, y: e.clientY, px: this.panX, py: this.panY, moved: false }; this.map.setPointerCapture(e.pointerId); }
    });
    this.map.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.hypot(dx, dy) > 5) drag.moved = true; if (drag.moved) { this.panX = drag.px - dx / this.mapZoom; this.panY = drag.py - dy / this.mapZoom; this.drawMap(); } });
    this.map.addEventListener('pointerup', (e) => { if (drag && !drag.moved) { const [x, y] = at(e), n = TOUCH ? this.markers.filter(m => Math.hypot(m.x - x, m.y - y) > 16 / this.mapZoom) : this.markers; if (n.length < this.markers.length) this.markers = n; else this.markers.push({ x, y }); store.set('markers_' + this.g.seed, this.markers); } drag = null; });
    $('#mapme').onclick = () => { this.panX = this.panY = 0; this.drawMap(); }; $('#mapx').onclick = () => this.g.scene.toFp(); $('#mapin').onclick = () => this.g.scene.zoomStep(1); $('#mapout').onclick = () => this.g.scene.zoomStep(-1);
    this.tip = $('#tip');
    this.cursorInfo = $('#cursorinfo');
    window.addEventListener('mousemove', (e) => { this.mouseX = e.clientX; this.mouseY = e.clientY; this.cursorInfo.style.left = e.clientX + 18 + 'px'; this.cursorInfo.style.top = e.clientY + 14 + 'px'; if (this.tip.style.display === 'block') { this.tip.style.left = Math.min(innerWidth - 260, e.clientX + 16) + 'px'; this.tip.style.top = Math.min(innerHeight - 140, e.clientY + 16) + 'px'; } });
  }
  destroy() { this.root.innerHTML = ''; this.root.style.display = 'none'; }
  get typing() { const a = document.activeElement; return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA'); }
  get blocking() { return !!this.panel || this.noteOpen || this.mapOpen || this.typing || this.g.paused; }

  // ---------- barra rápida ----------
  buildHotbar() {
    const hb = $('#hotbar');
    for (let i = 0; i < 8; i++) {
      const s = el('div', 'slot hot', `<span class="key">${i + 1}</span>`); s.dataset.i = i;
      s.addEventListener('mousedown', (e) => { if (this.panel === 'inv') this.slotClick({ c: 'p', i }, e); else { this.g.selectSlot(i); } e.stopPropagation(); });
      this.hover(s, () => this.inv?.inv[i]);
      hb.appendChild(s);
    }
  }
  slotHtml(it) {
    if (!it) return '';
    const d = this.items[it.id]; let h = `<img src="${icons[it.id]}" draggable="false">`;
    if (it.n > 1) h += `<span class="n">${it.n}</span>`;
    if (d?.dur && it.d != null && it.d < d.dur) { const f = Math.max(0, it.d / d.dur); h += `<span class="dur"><i style="width:${f * 100}%;background:${f > 0.5 ? '#6c6' : f > 0.2 ? '#dc4' : '#d44'}"></i></span>`; }
    if (d?.kind === 'ranged' && !d.bow) h += `<span class="ammo">${it.a}</span>`;
    return h;
  }
  hover(node, getItem) {
    node.addEventListener('mouseenter', () => { const it = getItem(); if (!it) return; this.showTip(it); });
    node.addEventListener('mouseleave', () => { this.tip.style.display = 'none'; });
  }
  showTip(it) {
    const d = this.items[it.id]; if (!d) return;
    let s = `<b>${esc(d.name)}</b>`;
    if (d.kind === 'melee') s += `<br>Dano ${d.dmg} · ${d.cd <= 0.4 ? 'Rápida' : d.cd >= 0.7 ? 'Lenta' : 'Média'} · alcance ${d.range}`;
    if (d.kind === 'ranged') s += `<br>Dano ${d.dmg}${d.pellets ? ' × ' + d.pellets : ''} · ${d.bow ? 'silencioso' : 'ruído ' + d.noise + ' blocos'}<br>Munição: ${this.items[d.ammo].name}${d.mag > 1 ? ' · carregador ' + d.mag : ''}`;
    if (d.axe) s += `<br>Corta árvores (força ${d.axe})`;
    if (d.pick) s += `<br>Mina ${d.pick >= 2 ? 'pedra, ferro e cristais' : 'pedra, carvão, ferro e enxofre'}`;
    if (d.kind === 'food') s += `<br>+${d.food} de fome${d.inf > 0 ? ` · <span class="bad">+${d.inf} infeção</span>` : d.inf < 0 ? ` · ${d.inf} infeção` : ''}${d.regen ? ' · regenera vida' : ''}`;
    if (d.kind === 'med') s += `<br>${d.heal ? '+' + d.heal + ' vida ' : ''}${d.inf ? d.inf + ' infeção ' : ''}${d.vaccine ? 'imune à infeção ' + d.vaccine + ' noites' : ''}`;
    if (d.kind === 'armor') s += `<br>${['Cabeça', 'Peito', 'Pernas'][d.slot ?? 1]}${d.red ? ` · reduz o dano em ${Math.round(d.red * 100)} %` : ''}`;
    if (d.kind === 'rod') s += `<br>Alcance ${d.range} blocos${d.luck ? ` · sorte ${'★'.repeat(d.luck)}` : ''}`;
    if (d.kind === 'place' && !d.floor) { const o = OBJECTS[d.obj]; s += `<br>Bloco · vida ${o.hp}<br><span class="dim">${TOUCH ? 'Põe-se com o botão do cubo' : 'Clique direito para colocar (ou B)'}</span>`; }
    if (d.kind === 'food' || d.kind === 'med' || d.kind === 'book') s += `<br><span class="dim">${TOUCH ? 'Na mão, toca na espada' : 'Clique esquerdo'} para ${d.kind === 'book' ? 'ler' : 'usar'}</span>`;
    if (d.kind === 'book') { const l = learnable(this.recipes, d.st); const kn = l.filter(r => this.g.unlocked.has(r.id)).length; s += `<br>${esc(STATIONS[d.st].name)}: ${kn}/${l.length} receitas aprendidas`; }
    if (d.dur && it.d != null) s += `<br><span class="dim">Durabilidade ${Math.max(0, Math.round(it.d))}/${d.dur}</span>`;
    if (d.desc) s += `<br><span class="dim">${esc(d.desc)}</span>`;
    this.tip.innerHTML = s; this.tip.style.display = 'block';
  }
  setInv(m) {
    this.inv = m;
    const hs = document.querySelectorAll('#hotbar .slot');
    hs.forEach((s, i) => { s.innerHTML = `<span class="key">${i + 1}</span>` + this.slotHtml(m.inv[i]); s.classList.toggle('sel', i === m.sel); });
    if (this.panel === 'inv') this.renderPanel();
  }

  // ---------- painel (Tab) ----------
  togglePanel(tab) {
    if (this.panel && (!tab || this.tab === tab)) return this.closePanel();
    this.panel = 'inv'; if (tab) this.tab = tab; this.showPanel(); this.renderPanel();
  }
  showPanel() { $('#panel').style.display = 'grid'; this.g.keys.clear(); this.g.mouseL = false; this.g.unlock(); }
  closePanel() {
    setTimeout(() => this.g.lock(), 0);
    this.panel = null; this.pick = null; $('#panel').style.display = 'none'; this.tip.style.display = 'none';
    if (this.chest) { this.g.net.send({ t: 'chestClose' }); this.chest = null; }
    if (this.trade) { this.g.net.send({ t: 'trade', a: 'cancel' }); this.trade = null; } if (this.shop) { this.g.net.send({ t: 'shopClose' }); this.shop = null; } this.npc = null;
  }
  openChest(m) { this.chest = m; this.panel = 'inv'; this.tab = 'inv'; this.showPanel(); this.renderPanel(); }
  openTrade(m) {
    const fresh = !this.trade; this.trade = m;
    if (fresh) { this.chest = null; this.pick = null; this.panel = 'inv'; this.tab = 'inv'; if (this.mapOpen) this.g.scene.toFp(); this.showPanel(); }
    this.renderPanel();
  }
  // sobrevivente: estado, tarefa e o que se lhe pode dar
  openNpc(id) { this.npc = id; this.sure = 0; this.chest = this.trade = null; this.panel = 'inv'; this.tab = 'inv'; if (this.mapOpen) this.g.scene.toFp(); this.showPanel(); this.renderPanel(); }
  npcChanged() { if (this.npc && this.panel) { if (this.g.npcs.has(this.npc)) this.renderPanel(); else this.closePanel(); } }
  renderNpc(body) {
    const q = this.g.npcs.get(this.npc), r = el('div', 'col npc'); if (!q) return; const send = (a) => this.g.net.send({ t: 'npcdo', id: q.id, a }), bar = (n, v, c) => `<div class="nb"><span>${n}</span><i><b style="width:${v}%;background:${c}"></b></i></div>`;
    r.appendChild(el('div', '', bar('Vida', q.hp, '#c8452f') + bar('Comida', q.f, '#d89a3a') + `<p class="dim">${q.w ? 'Arma: ' + esc(this.items[q.w].name) : 'Sem arma boa. Põe uma na mão e dá-lha.'}</p>`)); r.appendChild(el('h3', '', 'O que deve fazer'));
    for (const k in JOBS) { const b = el('button', 'job' + (q.j === k ? ' on' : ''), `<b>${JOBS[k].n}</b><small>${JOBS[k].d}</small>`); b.onclick = () => { send(k); this.closePanel(); }; r.appendChild(b); }
    const row = el('div', 'nrow'); for (const [a, n] of [['arma', 'Dar a arma da mão'], ['saco', 'Pedir o que traz'], ['adeus', 'Mandar embora']]) { const b = el('button', 'btn', a === 'adeus' && this.sure === q.id ? 'Tens a certeza?' : n); b.onclick = () => { if (a === 'adeus' && this.sure !== q.id) { this.sure = q.id; b.textContent = 'Tens a certeza?'; return; } send(a); }; row.appendChild(b); } r.appendChild(row);
    r.appendChild(el('p', 'dim', 'As tarefas ficam presas ao sítio onde estás agora. Os trabalhadores guardam tudo no baú mais perto e é de lá que comem.')); body.prepend(r);
  }
  // loja do mercador: cada linha é uma troca direta
  openShop(m) { if (!m.l) { this.shop = null; if (this.panel) this.closePanel(); return; } const fresh = !this.shop; this.shop = m; if (fresh) { this.chest = null; this.trade = null; this.panel = 'inv'; this.tab = 'inv'; if (this.mapOpen) this.g.scene.toFp(); this.showPanel(); } this.renderPanel(); }
  renderShop(body) {
    const r = el('div', 'col shop'); r.appendChild(el('h3', '', 'Trocas de hoje'));
    this.shop.l.forEach(([a, n, b, k, left], i) => { const have = this.count(b), ok = left > 0 && have >= k, q = el('div', 'offer' + (ok ? '' : ' off'), `<img src="${icons[b]}"><span><b>${k}× ${esc(this.items[b].name)}</b><small>tens ${have}</small></span><i>→</i><img src="${icons[a]}"><span><b>${n}× ${esc(this.items[a].name)}</b><small>${left ? 'restam ' + left : 'esgotado'}</small></span>`), bt = el('button', ok ? 'pri' : '', 'Trocar'); bt.disabled = !ok; bt.onclick = () => this.g.net.send({ t: 'buy', i }); q.appendChild(bt); r.appendChild(q); });
    body.prepend(r);
  }
  closeTrade() { if (this.trade) { this.trade = null; this.pick = null; if (this.panel) this.renderPanel(); } }
  renderTrade(body) {
    const t = this.trade, right = el('div', 'col trade');
    right.appendChild(el('h3', '', 'A tua oferta' + (t.ok ? ' <span class="good">✓ confirmada</span>' : '')));
    const a = el('div', 'grid g4' + (t.ok ? ' okd' : '')); t.mine.forEach((it, i) => a.appendChild(this.makeSlot({ c: 't', i }, it))); right.appendChild(a);
    right.appendChild(el('h3', 'mt', `<span style="color:${colorCss(t.c)}">${esc(t.with)}</span> oferece` + (t.ok2 ? ' <span class="good">✓ confirmado</span>' : '')));
    const b = el('div', 'grid g4' + (t.ok2 ? ' okd' : ''));
    t.theirs.forEach((it) => { const s = el('div', 'slot', this.slotHtml(it)); this.hover(s, () => it); b.appendChild(s); }); right.appendChild(b);
    const act = el('div', 'actions'), no = el('button', '', 'Cancelar'), ok = el('button', 'pri', t.ok ? 'Retirar confirmação' : 'Confirmar troca');
    no.onclick = () => this.g.net.send({ t: 'trade', a: 'cancel' }); ok.onclick = () => this.g.net.send({ t: 'trade', a: 'ok', on: !t.ok, v: t.v });
    act.append(no, ok); right.appendChild(act);
    right.appendChild(el('p', 'dim small', (TOUCH ? 'Em Rápido, um toque' : 'Shift+clique') + ' põe ou tira um item da oferta. Se alguém mudar a oferta, as duas confirmações são anuladas.'));
    body.appendChild(right);
  }
  closeChest() { if (this.chest) { this.chest = null; if (this.panel) this.renderPanel(); } }
  slotClick(ref, e) {
    if (TOUCH) e = { button: this.tmode === 'meia' ? 2 : 0, shiftKey: this.tmode === 'rapido' };
    if (e.button === 0 && e.shiftKey) { this.g.net.send({ t: 'quick', from: ref }); this.pick = null; return this.renderPanel(); }
    if (!this.pick) {
      const it = this.refItem(ref); if (!it) return;
      this.pick = { ...ref, half: e.button === 2 }; return this.renderPanel();
    }
    if (this.pick.c !== ref.c || this.pick.i !== ref.i) this.g.net.send({ t: 'inv', from: { c: this.pick.c, i: this.pick.i }, to: ref, half: this.pick.half });
    this.pick = null; this.renderPanel();
  }
  refItem(ref) {
    if (!this.inv) return null;
    if (ref.c === 't') return this.trade?.mine[ref.i];
    if (ref.c === 'p') return this.inv.inv[ref.i]; if (ref.c === 'a') return this.inv.armor[ref.i]; if (ref.c === 'c') return this.chest?.slots[ref.i];
    return null;
  }
  makeSlot(ref, it, extraCls = '') {
    const s = el('div', 'slot ' + extraCls, this.slotHtml(it));
    if (this.pick && this.pick.c === ref.c && this.pick.i === ref.i) s.classList.add('picked');
    s.addEventListener('mousedown', (e) => { this.slotClick(ref, e); e.stopPropagation(); e.preventDefault(); });
    this.hover(s, () => this.refItem(ref));
    return s;
  }
  renderPanel() {
    const p = $('#panel'); if (!this.panel || !this.inv) return;
    const tabs = $('#tabs', p);
    tabs.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.t === this.tab); b.onclick = () => { this.tab = b.dataset.t; this.renderPanel(); }; });
    $('#ptitle').textContent = this.npc && this.tab === 'inv' ? this.g.npcs.get(this.npc)?.n || '' : this.shop ? this.shop.title : this.trade ? 'Troca' : this.chest ? this.chest.title || 'Baú' : { inv: 'Inventário', craft: 'Crafting', skills: 'Habilidades', ach: 'Conquistas', help: 'Como jogar' }[this.tab];
    const aB = tabs.querySelector('[data-t=ach]'); if (this.ach) aB.innerHTML = `Conquistas <span class="dim small">${this.ach.filter(a => a.done).length}/${this.ach.length}</span>`;
    const spB = tabs.querySelector('[data-t=skills]'); spB.innerHTML = 'Habilidades' + (this.inv.sp ? ` <span class="badge">${this.inv.sp}</span>` : '');
    const body = $('#pbody', p); this._rendering = true; body.innerHTML = '';
    if (TOUCH && this.tab === 'inv') { // faz as vezes do Shift e do botão direito
      const t = el('div', 'tmodo', `<span>Um toque move</span><div class="seg">${[['', 'Tudo'], ['meia', 'Metade'], ['rapido', 'De uma vez']].map(([m, n]) => `<button data-m="${m}" class="${(this.tmode || '') === m ? 'on' : ''}">${n}</button>`).join('')}</div>`);
      t.onclick = (e) => { const m = e.target.dataset.m; if (m == null) return; this.tmode = m; this.pick = null; this.renderPanel(); }; body.appendChild(t);
    }
    if (this.tab === 'inv') this.renderInv(body);
    if (this.tab === 'craft') this.renderCraft(body);
    if (this.tab === 'skills') this.renderSkills(body);
    if (this.tab === 'ach') this.renderAch(body);
    if (this.tab === 'help') body.innerHTML = helpHtml();
    this._rendering = false;
    if (this.tab === 'craft' && this._searchFocus) { const i = $('#craftsearch'); if (i) { i.focus(); const c = this._caret ?? i.value.length; i.setSelectionRange(c, c); } }
  }
  renderInv(body) {
    const m = this.inv;
    const left = el('div', 'col');
    left.appendChild(el('h3', '', `Inventário <span class="dim">(${m.size - 8}${m.size > 32 ? ' com mochila' : ''} espaços + barra rápida)</span>`));
    const hot = el('div', 'grid g8'); for (let i = 0; i < 8; i++) hot.appendChild(this.makeSlot({ c: 'p', i }, m.inv[i], i === m.sel ? 'sel' : '')); left.appendChild(hot);
    const main = el('div', 'grid g8 mt'); for (let i = 8; i < m.size; i++) main.appendChild(this.makeSlot({ c: 'p', i }, m.inv[i])); left.appendChild(main);
    const ar = el('div', 'armor'); ['Cabeça', 'Peito', 'Pernas'].forEach((n, i) => { const w = el('div', 'arw'); w.appendChild(this.makeSlot({ c: 'a', i }, m.armor[i], 'arm')); w.appendChild(el('span', 'dim', n)); ar.appendChild(w); });
    left.appendChild(el('h3', 'mt', 'Armadura'));
    left.appendChild(ar);
    left.appendChild(el('p', 'dim small', TOUCH ? 'Toca para pegar e toca noutro espaço para largar.' : 'Clique para pegar e clique noutro espaço para largar. Shift + clique move rápido e clique direito pega metade.'));
    body.appendChild(left);
    if (this.npc) this.renderNpc(body); else if (this.shop) this.renderShop(body); else if (this.trade) this.renderTrade(body);
    else if (this.chest) {
      const right = el('div', 'col');
      right.appendChild(el('h3', '', (this.chest.title || 'Baú') + (this.chest.lock ? ` <span class="dim">🔒 ${esc(this.chest.lock)}</span>` : ' <span class="dim">(partilhado)</span>')));
      const g = el('div', 'grid g6'); this.chest.slots.forEach((it, i) => g.appendChild(this.makeSlot({ c: 'c', i }, it))); right.appendChild(g);
      body.appendChild(right);
    } else {
      const right = el('div', 'col stats');
      const lvl = `<h3>Nível ${m.lvl}</h3><div class="xpbar"><i style="width:${(m.xp / m.need * 100).toFixed(0)}%"></i></div><p class="dim">${m.xp} / ${m.need} XP${m.sp ? ` · <b class="good">${m.sp} ponto(s) para gastar</b>` : ''}</p>`;
      right.innerHTML = lvl + `<p class="dim">${m.bed ? 'Cama: ' + m.bed.x + ', ' + m.bed.y : 'Sem cama (renasces no ponto inicial)'}</p>`;
      body.appendChild(right);
    }
  }
  stationsNear() {
    const s = new Set(['maos']); const w = this.g.world; const me = this.g.me;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const o = OBJECTS[w.getO(Math.floor(me.x) + dx, Math.floor(me.y) + dy)]; if (o?.station) s.add(o.station); }
    return s;
  }
  count(id) { let n = 0; for (const it of this.inv.inv) if (it && it.id === id) n += it.n; return n; }
  renderCraft(body) {
    const near = this.stationsNear();
    const wrap = el('div', 'craft');
    const st = el('div', 'stations');
    for (const k of ['maos', 'bancada', 'forja', 'bancada_armas', 'laboratorio', 'fogueira']) {
      const l = learnable(this.recipes, k); const kn = l.filter(r => this.g.unlocked.has(r.id)).length;
      const prog = l.length ? ` <span class="prog">${kn}/${l.length}</span>` : '';
      const b = el('button', (this.craftStation === k ? 'on ' : '') + (near.has(k) ? 'near' : ''), STATIONS[k].name + (near.has(k) ? ' ✓' : '') + prog);
      b.onclick = () => { this.craftStation = k; this.renderPanel(); }; st.appendChild(b);
    }
    // barra de pesquisa: procura em todas as estações
    const sbar = el('div', 'csearch');
    const inp = el('input'); inp.type = 'text'; inp.id = 'craftsearch'; inp.placeholder = 'Pesquisar item… (procura em todas as bancadas)'; inp.value = this.craftQuery || ''; inp.autocomplete = 'off';
    const clr = el('button', 'cclear', '✕'); clr.title = 'Limpar'; clr.style.visibility = this.craftQuery ? 'visible' : 'hidden';
    sbar.append(inp, clr); wrap.appendChild(sbar);
    inp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { if (inp.value) { this.craftQuery = ''; this.renderPanel(); } else inp.blur(); e.preventDefault(); }
      if (e.key === 'Tab') { e.preventDefault(); inp.blur(); this.closePanel(); }
      if (e.key === 'Enter') { const first = list.querySelector('.recipe.can .mk'); if (first) first.click(); }
    });
    inp.addEventListener('keyup', (e) => e.stopPropagation());
    inp.addEventListener('input', () => { this.craftQuery = inp.value; this._searchFocus = true; this._caret = inp.selectionStart; this.renderPanel(); });
    inp.addEventListener('focus', () => { this._searchFocus = true; });
    inp.addEventListener('blur', () => { if (!this._rendering) this._searchFocus = false; });
    clr.onclick = () => { this.craftQuery = ''; this._searchFocus = true; this._caret = 0; this.renderPanel(); };
    const norm = (t) => String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const q = norm((this.craftQuery || '').trim());
    if (!q) wrap.appendChild(st);
    const list = el('div', 'rlist');
    let recipes;
    if (q) {
      // primeiro os itens cujo nome corresponde; depois os que usam esse item como ingrediente
      const byName = this.recipes.filter(r => norm(this.items[r.out].name).includes(q) || norm(r.out).includes(q));
      const byIng = this.recipes.filter(r => !byName.includes(r) && Object.keys(r.in).some(id => norm(this.items[id].name).includes(q)));
      recipes = [...byName, ...byIng];
      const nb = byName.length;
      list.appendChild(el('p', 'dim small sres', recipes.length ? `${nb} resultado(s)${byIng.length ? ` · e ${byIng.length} receita(s) que usam este item` : ''}` : 'Nenhum item encontrado.'));
      recipes._split = nb;
    } else {
      recipes = this.recipes.filter(r => r.st === this.craftStation);
      if (!near.has(this.craftStation)) list.appendChild(el('p', 'warnp', `Tens de estar a menos de 3 blocos de: ${this.craftStation === 'fogueira' ? 'uma Fogueira' : STATIONS[this.craftStation].name}.`));
    }
    recipes.forEach((r, idx) => {
      if (q && idx === recipes._split && idx > 0) list.appendChild(el('p', 'dim small sres', 'Receitas que usam este item:'));
      const d = this.items[r.out];
      const ok = near.has(r.st);
      const rs = recipeState(r, this.g.unlocked, this.recipes);
      const can = rs.ok && ok && Object.entries(r.in).every(([id, q2]) => this.count(id) >= q2);
      const row = el('div', 'recipe' + (can ? ' can' : '') + (rs.ok ? '' : ' locked'));
      const stName = r.st === 'maos' ? 'Mãos' : STATIONS[r.st].name;
      const stTag = q ? `<span class="sttag ${ok ? 'near' : ''}" title="${ok ? 'Estás perto desta estação' : 'Precisas de estar perto desta estação'}">${esc(stName)}${ok ? ' ✓' : ''}</span>` : '';
      row.innerHTML = `<img src="${icons[r.out]}"><div class="rn"><b>${rs.ok ? '' : '🔒 '}${esc(d.name)}${r.n > 1 ? ' ×' + r.n : ''}</b>${stTag}${rs.ok ? '' : `<div class="lockmsg">${rs.gate ? `Aprende todas as receitas desta estação (${rs.have}/${rs.need})` : `Encontra um <img src="${icons[rs.book]}">${esc(this.items[rs.book].name)} (estantes)`}</div>`}<div class="ing">${Object.entries(r.in).map(([id, q2]) => `<span class="${this.count(id) >= q2 ? '' : 'miss'}"><img src="${icons[id]}">${q2} ${esc(this.items[id].name)}</span>`).join('')}</div></div>`;
      const b = el('button', 'mk', rs.ok ? 'Fazer' : '🔒'); b.disabled = !can;
      b.onclick = (e) => { this.g.net.send({ t: 'craft', r: r.id, n: e.shiftKey ? 5 : 1 }); };
      row.appendChild(b); if (TOUCH && rs.ok) { const b5 = el('button', 'mk x5', '×5'); b5.disabled = !can; b5.onclick = () => this.g.net.send({ t: 'craft', r: r.id, n: 5 }); row.appendChild(b5); }
      const tag = row.querySelector('.sttag'); if (tag) tag.onclick = () => { this.craftStation = r.st; this.craftQuery = ''; this._searchFocus = false; this.renderPanel(); };
      this.hover(row.querySelector('img'), () => ({ id: r.out, n: 1 }));
      list.appendChild(row);
    });
    wrap.appendChild(list);
    const held = this.inv.inv[this.inv.sel];
    if (held && this.items[held.id]?.dur && held.d < this.items[held.id].dur) {
      const rb = el('button', 'repair', `Reparar ${esc(this.items[held.id].name)} (metade dos materiais, na estação onde foi feito)`);
      rb.onclick = () => this.g.net.send({ t: 'repair' }); wrap.appendChild(rb);
    }
    wrap.appendChild(el('p', 'dim small', TOUCH ? 'Na pesquisa, toca na estação de um resultado para a abrir.' : 'Shift+clique em Fazer cria 5 de uma vez · Enter na pesquisa faz o primeiro item possível · clica na estação de um resultado para a abrir.'));
    body.appendChild(wrap);
  }
  renderSkills(body) {
    const m = this.inv;
    const wrap = el('div', 'skills');
    wrap.appendChild(el('p', '', `Pontos disponíveis: <b class="${m.sp ? 'good' : ''}">${m.sp}</b> · Ganhas 1 ponto por nível (XP de matar, recolher, criar e sobreviver noites).`));
    const cols = el('div', 'scols');
    for (const tr of TREES) {
      const c = el('div', 'scol'); c.appendChild(el('h3', '', tr));
      for (const [k, s] of Object.entries(SKILLS).filter(([, s]) => s.tree === tr)) {
        const lv = m.skills[k] || 0;
        const row = el('div', 'skill', `<b>${esc(s.name)}</b><div class="pips">${[0, 1, 2].map(i => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div><div class="dim small">${esc(s.desc)}</div>`);
        if (m.sp > 0 && lv < 3) { const b = el('button', 'plus', '+'); b.onclick = () => this.g.net.send({ t: 'skill', k }); row.appendChild(b); }
        c.appendChild(row);
      }
      cols.appendChild(c);
    }
    wrap.appendChild(cols); body.appendChild(wrap);
  }

  // ---------- missões (canto superior direito) ----------
  setQuests(m) { this.quests = m; this.renderQuests(); }
  toggleQuests() { this.questsHidden = !this.questsHidden; store.set('qhide', this.questsHidden); this.renderQuests(); }
  renderQuests() {
    const box = $('#quests'); const m = this.quests; if (!box || !m) return;
    if (this.questsHidden == null) this.questsHidden = !!store.get('qhide', false);
    const rew = (r) => r && r.length ? `<div class="qrew" title="Recompensa">${r.map(([id, n]) => `<img src="${icons[id]}">${n}`).join(' ')}</div>` : '';
    const bar = (p, n) => `<div class="qbar"><i style="width:${Math.min(100, p / n * 100)}%"></i></div><span class="qn">${p}/${n}</span>`;
    const prevMain = this._lastMain;
    let h = `<div class="qhead"><span>Missões</span><span class="dim"><kbd>${keys.label('missoes')}</kbd> ${this.questsHidden ? 'mostrar' : 'esconder'}</span></div>`;
    if (!this.questsHidden) {
      if (m.main) h += `<div class="quest main${prevMain && prevMain !== m.main.t ? ' new' : ''}"><div class="qt"><span class="qnum">${m.idx + 1}/${m.total}</span> ${esc(m.main.t)}</div><div class="qd">${esc(m.main.d)}</div><div class="qprog">${bar(m.main.p, m.main.n)}${rew(m.main.rew)}</div></div>`;
      else h += `<div class="quest main done"><div class="qt">★ Todas as missões principais cumpridas</div></div>`;
      if (m.daily.length) h += `<div class="qsub">Diárias <span class="dim">(mudam ao amanhecer)</span></div>`;
      for (const q of m.daily) h += `<div class="quest${q.done ? ' done' : ''}"><div class="qt">${q.done ? '✓ ' : ''}${esc(q.t)}</div>${q.done ? '' : `<div class="qd">${esc(q.d)}</div><div class="qprog">${bar(q.p, q.n)}${rew(q.rew)}</div>`}</div>`;
    }
    box.innerHTML = h; this._lastMain = m.main?.t;
  }

  // ---------- conquistas ----------
  setAch(m) { this.ach = m.l; if (this.panel && this.tab === 'ach') this.renderPanel(); }
  achPopup(m) {
    const n = $('#achpop'); const d = el('div', 'achpop', `<img src="${icons[m.icon]}"><div><div class="ahead">Conquista desbloqueada</div><b>${esc(m.title)}</b><div class="dim small">${esc(m.d)}</div></div>`);
    n.appendChild(d); setTimeout(() => d.classList.add('fade'), 4500); setTimeout(() => d.remove(), 5300);
  }
  renderAch(body) {
    const list = this.ach || [];
    const done = list.filter(a => a.done).length;
    const wrap = el('div', 'achwrap');
    wrap.appendChild(el('div', 'achtop', `<b>${done} / ${list.length}</b> conquistas do grupo <div class="xpbar"><i style="width:${list.length ? done / list.length * 100 : 0}%"></i></div>`));
    const cats = [...new Set(list.map(a => a.cat))];
    for (const c of cats) {
      wrap.appendChild(el('h3', 'mt', esc(c)));
      const g = el('div', 'achgrid');
      for (const a of list.filter(a => a.cat === c)) {
        const card = el('div', 'achcard' + (a.done ? ' done' : ''));
        card.innerHTML = `<img src="${icons[a.icon]}"><div class="ainfo"><b>${esc(a.t)}</b><div class="dim small">${esc(a.d)}</div>` +
          (a.done ? `<div class="adone">✓ Desbloqueada${a.done.n ? ' na noite ' + a.done.n : ''}</div>` : `<div class="qprog"><div class="qbar"><i style="width:${a.p / a.n * 100}%"></i></div><span class="qn">${a.p}/${a.n}</span></div>`) + `</div>`;
        g.appendChild(card);
      }
      wrap.appendChild(g);
    }
    body.appendChild(wrap);
  }

  // ---------- chat / avisos ----------
  openChat() { const c = $('#chatin'); c.style.display = 'block'; c.focus(); $('#chat').classList.add('open'); this.g.mouseL = false; this.g.unlock(); }
  get chatOpen() { return $('#chat').classList.contains('open'); }
  closeChat() { const c = $('#chatin'), o = $('#chat'); if (!o.classList.contains('open')) return; o.classList.remove('open'); c.blur(); c.style.display = 'none'; this.g.lock(); }
  chat(from, text, c) {
    const log = $('#chatlog'); const line = el('div', 'cl');
    line.innerHTML = from ? `<b style="color:${c === -1 ? '#9cf' : colorCss(c)}">${esc(from)}:</b> ${esc(text)}` : esc(text);
    log.appendChild(line); while (log.children.length > 40) log.firstChild.remove();
    log.scrollTop = log.scrollHeight; line.dataset.t = performance.now();
  }
  notice(text, kind = 'info') {
    const n = $('#notices'); const d = el('div', 'notice ' + kind, esc(text)); n.appendChild(d);
    setTimeout(() => d.classList.add('fade'), kind === 'victory' ? 9000 : 3500); setTimeout(() => d.remove(), kind === 'victory' ? 10000 : 4500);
    while (n.children.length > 4) n.firstChild.remove();
  }
  toast(text) {
    const n = $('#toasts'); const d = el('div', 'toast', esc(text)); n.appendChild(d);
    setTimeout(() => d.classList.add('fade'), 1800); setTimeout(() => d.remove(), 2400);
    while (n.children.length > 6) n.firstChild.remove();
  }
  // a nota solta o rato; qualquer clique, a tecla de interagir ou o Esc fecham-na
  note(text) { const n = $('#note'); n.innerHTML = `<p>${esc(text)}</p><span class="dim">${TOUCH ? 'Toca para fechar' : `Clica em qualquer sítio ou carrega em ${esc(keys.label('interagir'))} para fechar`}</span>`; n.style.display = 'block'; this.noteOpen = true; this.g.keys.clear(); this.g.mouseL = false; this.g.unlock(); }
  closeNote() { if (!this.noteOpen) return; this.noteOpen = false; $('#note').style.display = 'none'; this.g.lock(); }
  hurtFlash(a) { const v = $('#vignette'); v.style.opacity = Math.min(0.8, 0.3 + a); clearTimeout(this._vt); this._vt = setTimeout(() => v.style.opacity = 0, 140); }

  // ---------- atualização por frame ----------
  update(dt) {
    const g = this.g, me = g.me, s = g.meState;
    if (!s) return;
    const bar = (id, v, max = 100) => { const e = $(id); e.style.width = Math.max(0, Math.min(100, v / max * 100)) + '%'; };
    bar('#b-hp i', s.hp); bar('#b-hu i', s.hu); bar('#b-st i', s.st, s.ms); bar('#b-in i', s.in);
    $('#b-hp b').textContent = Math.ceil(s.hp); $('#b-hu b').textContent = Math.ceil(s.hu); $('#b-st b').textContent = Math.ceil(s.st); $('#b-in b').textContent = Math.floor(s.in) + (s.vac ? ' 💉' : '');
    const ar = $('#b-ar'); ar.style.display = s.o2 != null ? 'block' : 'none'; if (s.o2 != null) { bar('#b-ar i', s.o2, s.om); $('#b-ar b').textContent = s.o2 >= 60 ? `${Math.floor(s.o2 / 60)}:${String(Math.floor(s.o2 % 60)).padStart(2, '0')}` : Math.ceil(s.o2); ar.classList.toggle('danger', s.o2 < 10); }
    $('#b-in').classList.toggle('danger', s.in > 50);
    $('#b-hu').classList.toggle('danger', s.hu < 15);
    // relógio
    const t = g.time; const ph = phaseAt(g.clock);
    const name = { amanhecer: 'Amanhecer', dia: 'Dia', crepusculo: 'Crepúsculo', noite: 'Noite' }[t.ph];
    const left = Math.max(0, Math.ceil(ph.dur - ph.t)); const under = layerOf(me.y);
    $('#clock').innerHTML = `<div class="ph ${t.ph}">${name}</div><div class="cnum">${t.ph === 'noite' ? 'Noite ' + t.n : 'Dia ' + (t.n + 1)}</div><div class="dim">${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</div>` +
      (t.b ? '<div class="blood">LUA DE SANGUE</div>' : (((t.n + 1) % 7 === 0 && t.ph !== 'noite') ? '<div class="bloodw">Lua de Sangue esta noite</div>' : '')) +
      (t.fin ? `<div class="blood">Purificador: ${t.fin}s</div>` : '') + (t.v ? '<div class="good">Podridão purificada</div>' : '') +
      (s.rot ? '<div class="rotw">Na Podridão</div>' : '') + (under && under < 3 ? `<div class="cavew">${under > 1 ? 'Debaixo de água' : 'Nas cavernas'}</div>` : t.w && t.w !== 'limpo' ? `<div class="cavew">${{ nublado: 'Nublado', chuva: 'Chuva', trovoada: 'Trovoada', nevoeiro: 'Nevoeiro' }[t.w]}</div>` : '');
    // dial
    const frac = (g.clock % DAY_LENGTH) / DAY_LENGTH; $('#dialhand').style.transform = `rotate(${frac * 360}deg)`;
    // companheiros
    const mates = g.players.filter(p => p.id !== g.myId);
    $('#mates').innerHTML = mates.map(p => `<div class="mate"><b style="color:${colorCss(p.c)}">${esc(p.n)}</b>${g.voice.talking(p.id) ? ' 🔊' : ''}${layerOf(p.y) !== under ? ` <span class="dim">${['à superfície', 'nas cavernas', 'debaixo de água', 'no 1.º andar', 'no 2.º andar'][layerOf(p.y)]}</span>` : ''}${p.f & 1 ? ' <span class="bad">CAÍDO ' + p.dt + 's</span>' : p.f & 2 ? ' <span class="dim">morto</span>' : ''}<div class="mhp"><i style="width:${p.hp}%"></i></div></div>`).join('') + [...g.npcs.values()].filter(q => q.j !== 'espera').map(q => `<div class="mate folk"><b>${esc(q.n)}</b> <span class="${q.dn || q.f < 20 ? 'bad' : 'dim'}">${q.dn ? 'caiu, ' + q.dn + 's' : q.f < 20 ? 'com fome' : JOB_NAME[q.j]}</span><div class="mhp"><i style="width:${q.hp}%"></i></div></div>`).join('');
    // info junto ao cursor
    const it = this.inv?.inv[this.inv.sel]; let ci = '';
    if (it) {
      const d = this.items[it.id];
      if (d.kind === 'ranged') ci = d.bow ? `${this.count(d.ammo)} ${this.items[d.ammo].name.toLowerCase()}` : `${it.a}/${d.mag} · ${this.count(d.ammo)}`;
      else if (d.kind === 'can') ci = `Água ${it.a || 0}/${d.mag}`; else if (d.kind === 'seed') ci = `${it.n}`;
      else if (d.kind === 'rod') { const fb = g.players.find(p => p.id === g.myId)?.fb; ci = fb ? fb[2] ? 'PUXA!' : 'À espera…' : `${this.count('isco')} iscos`; }
      else if (!g.scene?.fp && (d.kind === 'throw' || d.kind === 'place')) ci = `${it.n}`;
      if (!g.scene?.fp && d.dur && it.d != null) ci += (ci ? ' · ' : '') + Math.round(it.d / d.dur * 100) + '%';
      if (s.rl) ci = `A recarregar ${Math.round(s.rl * 100)}%`;
    }
    if (s.rv) ci = `A reanimar ${Math.round(s.rv * 100)}%`;
    const fp = g.scene?.fp; this.cursorInfo.classList.toggle('fix', !!fp); this.cursorInfo.textContent = ci; this.cursorInfo.style.display = ci && !this.panel ? 'block' : 'none';
    $('#click').style.display = fp && !g.locked && !g.fakeLock && g.wantLock() && !this.typing && !g.dead ? 'flex' : 'none';
    this.frames = (this.frames || 0) + 1; this.fpsT = (this.fpsT || 0) + dt; if (this.fpsT > 0.5) { const e = $('#fps'); e.style.display = settings.get('fps') ? 'block' : 'none'; e.textContent = Math.round(this.frames / this.fpsT) + ' fps'; this.frames = this.fpsT = 0; }
    $('#mic').style.display = g.voice.me ? 'block' : 'none';
    this.stepMap();
    $('#buildhint').style.display = g.build ? 'block' : 'none';
    $('#deadmsg').style.display = g.dead ? 'flex' : 'none';
    // chat esmaece
    const now = performance.now();
    if (!$('#chat').classList.contains('open')) for (const l of $('#chatlog').children) l.style.opacity = now - l.dataset.t > 12000 ? 0 : 1;
    // minimapa a 5 fps
    this._mt = (this._mt || 0) + dt;
    if (this._mt > (this.mapOpen ? 0.06 : 0.2)) { this._mt = 0; if (this.mapOpen) this.drawMap(); else if (settings.get('minimapa')) this.drawMinimap(); }
  }

  // ---------- mapa / minimapa ----------
  // chunks já explorados noutras sessões: pedem-se ao anfitrião à medida que aparecem no mapa
  mapChunk(k) {
    const seen = this.g.explored[k >> 3] >> (k & 7) & 1;
    if (k >= CHUNKS * CHUNKS && !seen) { // nas cavernas o mapa só mostra o que está à volta
      if (Math.max(Math.abs(k % CHUNKS - Math.floor(this.g.me.x / CHUNK)), Math.abs(((k / CHUNKS) | 0) - Math.floor(this.g.me.y / CHUNK))) > 1) return null;
      this.g.explored[k >> 3] |= 1 << (k & 7);
    }
    const c = this.g.world.chunks.get(k) || this.mapChunks.get(k); if (c) return c;
    if (seen && !this.mapAsked.has(k)) { this.mapAsked.add(k); this.mapWant.push(k); }
    return null;
  }
  addMapChunk(c) { this.mapChunks.set(c.cx + c.cy * CHUNKS, c); }
  genMapChunks(l) { this.mapGen.push(...l); }
  stepMap() {
    if (this.mapWant.length) this.g.net.send({ t: 'mapq', l: this.mapWant.splice(0, 512) });
    for (let i = 0; i < 4 && this.mapGen.length; i++) { const k = this.mapGen.pop(); this.addMapChunk(this.g.generator.generate(k % CHUNKS, (k / CHUNKS) | 0)); }
  }
  chunkImage(c) {
    let img = this.chunkImgs.get(c.cx + c.cy * CHUNKS);
    if (!img || img.dirty) {
      if (!img) { const cv = document.createElement('canvas'); cv.width = CHUNK; cv.height = CHUNK; img = { cv, ctx: cv.getContext('2d') }; this.chunkImgs.set(c.cx + c.cy * CHUNKS, img); }
      const id = img.ctx.createImageData(CHUNK, CHUNK); const d = id.data;
      const rot = this.g.world.rot;
      for (let i = 0; i < CHUNK * CHUNK; i++) {
        const x = c.cx * CHUNK + (i % CHUNK), y = c.cy * CHUNK + ((i / CHUNK) | 0);
        let col = TCOL[c.t[i]];
        const o = c.o[i];
        if (o) col = OCOL[o] || col;
        if ((c.t[i] === T.CAVERNA || c.t[i] === T.FUNDO) && (o === O.FERRO || o === O.CARVAO || o === O.ENXOFRE || o === O.CRISTAL)) col = OCOL[O.ROCHA_FUNDA]; // o minério não aparece no mapa
        if (o === O.ENTRADA_MINA || o === O.ESCADA) img.ent = [x, y];
        if (rot.isRot(x, y) && (!o || o === O.ARVORE)) col = (c.t[i] === T.AGUA || c.t[i] === T.AGUA_FUNDA) ? 0x2c3420 : o ? 0x3d302a : 0x3c4428;
        d[i * 4] = col >> 16; d[i * 4 + 1] = (col >> 8) & 255; d[i * 4 + 2] = col & 255; d[i * 4 + 3] = 255;
      }
      img.ctx.putImageData(id, 0, 0); img.dirty = false;
    }
    return img.cv;
  }
  markChunk(c) { const img = this.chunkImgs.get(c.cx + c.cy * CHUNKS); if (img) img.dirty = true; }
  markAllChunks() { for (const img of this.chunkImgs.values()) img.dirty = true; }
  drawWorldMap(ctx, w, h, z, big) {
    const me = this.g.me, ox = big ? this.panX : 0, oy = big ? this.panY : 0; ctx.fillStyle = '#07060a'; ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = false;
    const x0 = me.x + ox - w / 2 / z, y0 = (me.y >= WORLD * 3 ? me.y % WORLD : me.y) + oy - h / 2 / z;
    const under = layerOf(me.y) > 2 ? 0 : layerOf(me.y), top = under * CHUNKS; // só a camada onde estou (nos andares mostra a rua)
    const cx0 = Math.max(0, Math.floor(x0 / CHUNK)), cy0 = Math.max(top, Math.floor(y0 / CHUNK)); const ents = [];
    const cx1 = Math.min(CHUNKS - 1, Math.floor((x0 + w / z) / CHUNK)), cy1 = Math.min(top + CHUNKS - 1, Math.floor((y0 + h / z) / CHUNK));
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const k = cx + cy * CHUNKS; const c = this.mapChunk(k); if (!c) continue;
      const im = this.chunkImage(c); const e = this.chunkImgs.get(k).ent; if (e) ents.push(e);
      ctx.drawImage(im, Math.floor((cx * CHUNK - x0) * z), Math.floor((cy * CHUNK - y0) * z), Math.ceil(CHUNK * z), Math.ceil(CHUNK * z));
    }
    // o que está na outra camada aparece na mesma posição, esbatido
    const P = (x, y) => [(x - x0) * z, (y % WORLD + top * CHUNK - y0) * z];
    const faded = (y, fn) => { ctx.globalAlpha = layerOf(y) === under || layerOf(y) > 2 && !under ? 1 : 0.45; fn(); ctx.globalAlpha = 1; };
    for (const [ex, ey] of ents) { const [px, py] = P(ex + 0.5, ey + 0.5), q = big ? 6 : 5; ctx.fillStyle = '#ffd070'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.beginPath(); if (under) { ctx.moveTo(px - q, py + q); ctx.lineTo(px + q, py + q); ctx.lineTo(px, py - q); } else { ctx.moveTo(px - q, py - q); ctx.lineTo(px + q, py - q); ctx.lineTo(px, py + q); } ctx.closePath(); ctx.fill(); ctx.stroke(); }
    const dot = (x, y, r, col, ring) => { const [px, py] = P(x, y); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(px, py, r, 0, 7); ctx.fill(); if (ring) { ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.stroke(); } };
    // cratera
    const [ccx, ccy] = P(CENTER, CENTER); if (big) { ctx.strokeStyle = 'rgba(150,200,60,0.6)'; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.arc(ccx, ccy, Math.max(6, this.g.world.rot.radius * z), 0, 7); ctx.stroke(); ctx.setLineDash([]); }
    if (big) {
      // direção da cratera se fora do ecrã
      ctx.fillStyle = '#e09040'; ctx.font = '600 16px "Barlow Condensed"';
      if (ccx < 0 || ccy < 0 || ccx > w || ccy > h) { const a = Math.atan2(ccy - h / 2, ccx - w / 2); const ex = w / 2 + Math.cos(a) * (Math.min(w, h) / 2 - 30), ey = h / 2 + Math.sin(a) * (Math.min(w, h) / 2 - 30); ctx.fillText('▲ Cratera da Podridão', ex - 60, ey); }
      else ctx.fillText('Cratera', ccx + 8, ccy);
    }
    for (const e of this.g.events || []) { if (under) break; const [px, py] = P(e.x, e.y), q = big ? 7 : 5, c = { aviao: '#ff8a5a', mercador: '#ffd070', horda: '#ff4a3a', acampamento: '#8fd0ff', meteorito: '#b8f060', sobrevivente: '#70e0a0' }[e.k]; ctx.fillStyle = c; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(px, py - q); ctx.lineTo(px + q, py); ctx.lineTo(px, py + q); ctx.lineTo(px - q, py); ctx.closePath(); ctx.fill(); ctx.stroke(); if (big) { ctx.font = '600 15px "Barlow Condensed"'; ctx.fillText(e.n, px + 11, py + 5); } }
    for (const m of this.markers) { if (layerOf(m.y) !== under) continue; const [px, py] = P(m.x, m.y); ctx.fillStyle = '#ffd040'; ctx.fillRect(px - 3, py - 3, 6, 6); ctx.strokeStyle = '#000'; ctx.strokeRect(px - 3, py - 3, 6, 6); }
    if (this.inv?.bed) faded(this.inv.bed.y, () => dot(this.inv.bed.x, this.inv.bed.y, big ? 5 : 3, '#e04040', true));
    if (this.inv?.bp) { const [px, py] = P(this.inv.bp.x, this.inv.bp.y); ctx.font = (big ? 16 : 11) + 'px sans-serif'; ctx.fillText('🎒', px - 6, py + 5); }
    for (const pg of this.g.pings) dot(pg.x, pg.y, big ? 6 : 4, '#ffe040', true);
    for (const p of this.g.players) if (p.id !== this.g.myId) faded(p.y, () => dot(p.x, p.y, big ? 5 : 3, colorCss(p.c), true));
    const [mx, my] = P(me.x, me.y);
    ctx.save(); ctx.translate(mx, my); ctx.rotate(this.g.aim); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-4, -4); ctx.lineTo(-4, 4); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#000'; ctx.stroke(); ctx.restore();
  }
  drawMinimap() { const c = this.mini; this.drawWorldMap(this.miniCtx, c.width, c.height, 1.25, false); }
  // o mapa é a vista 2D mais afastada: ocupa o ecrã todo
  setMap(on) { if (this.mapOpen === on) return; this.mapOpen = on; $('#mapwrap').style.display = on ? 'block' : 'none'; this.root.classList.toggle('mapon', on); this.panX = this.panY = 0; if (on) this.drawMap(); }
  drawMap() { if (this.map.width !== innerWidth || this.map.height !== innerHeight) { this.map.width = innerWidth; this.map.height = innerHeight; } this.drawWorldMap(this.mapCtx, this.map.width, this.map.height, this.mapZoom, true); const me = this.g.me; $('#mappos').textContent = `${Math.floor(me.x)}, ${Math.floor(me.y % WORLD)}${['', ', nas cavernas', ', debaixo de água'][layerOf(me.y)]}`; }
}

const TCOL = {}; for (const [k, v] of Object.entries(TERRAIN)) TCOL[k] = parseInt(v.color.slice(1), 16);
const OCOL = {
  [O.ARVORE]: 0x1f4a1c, [O.ARVORE_MORTA]: 0x3d302a, [O.ROCHA]: 0x8a8a8e, [O.CARVAO]: 0x2a2a2e, [O.FERRO]: 0xb07040, [O.ENXOFRE]: 0xd8c030, [O.CRISTAL]: 0x8ad040,
  [O.CARRO]: 0x8a4a3a, [O.PAREDE_VELHA]: 0x9a8a7a, [O.CAIXOTE]: 0xc09060, [O.PAREDE_BETAO]: 0xa8a69e, [O.CERCA]: 0x8a6a40, [O.VEDACAO]: 0xa07c4c, [O.CANCELA]: 0xc09a60, [O.CANCELA_ABERTA]: 0xc09a60, [O.MERCADOR]: 0xffd070, [O.CAIXA_AEREA]: 0xff8a5a, [O.SACOS]: 0xb8a678, [O.TENDA]: 0x5f6a3a, [O.CULTIVO]: 0x7aae40, [O.ESTANTE]: 0x6a4422, [O.CORACAO]: 0xc0ff40,
  [O.ROCHA_FUNDA]: 0x1b181f, [O.COGUMELO]: 0x50c8e8, [O.CAIXOTE_MINA]: 0xe0a050,
};
for (const o of OBJECTS) if (o && o.built) OCOL[o.id] = o.id === O.PAREDE_PEDRA ? 0xb0b0b8 : o.id === O.PAREDE_METAL || o.id === O.PORTA_METAL ? 0xc0d0e0 : 0xd09050;

const HUD_HTML = `
<div id="vignette"></div>
<div id="click"><p>Clica para continuares a jogar</p></div>
<div id="aim"></div>
<div id="topleft"><canvas id="minimap" width="168" height="168"></canvas><div id="mates"></div></div>
<div id="rightcol"><div id="clockwrap"><div id="clock"></div><div id="dial"><div id="dialhand"></div></div></div><div id="quests"></div></div>
<div id="bars">
  <div class="bar" id="b-ar"><span>Ar</span><i></i><b></b></div>
  <div class="bar" id="b-hp"><span>Vida</span><i></i><b></b></div>
  <div class="bar" id="b-hu"><span>Fome</span><i></i><b></b></div>
  <div class="bar" id="b-st"><span>Estamina</span><i></i><b></b></div>
  <div class="bar" id="b-in"><span>Infeção</span><i></i><b></b></div>
</div>
<div id="hotbar"></div><div id="mic">A falar</div>
<div id="buildhint"><b>Construção</b> ${TOUCH ? 'a espada coloca, o cubo recolhe' : 'clique esquerdo ou direito coloca; com a mão livre, clique direito recolhe'}</div>
<div id="notices"></div><div id="toasts"></div><div id="achpop"></div><div id="fps"></div>
<div id="chat"><div id="chatlog"></div><input id="chatin" maxlength="200" placeholder="Escreve e carrega Enter (/ajuda para comandos)"></div>
<div id="mapwrap"><canvas id="mapcanvas"></canvas><aside id="mapside"><h2>Mapa</h2><p id="mappos"></p><ul><li><i style="background:#ffd070"></i>Entrada de mina</li><li><i style="background:#ffd040"></i>Marcador teu</li><li><i style="background:#e04040"></i>A tua cama</li><li><i style="background:#96c83c"></i>Podridão</li></ul><p class="dim">${TOUCH ? 'Arrasta para mover, dois dedos para ampliar. Um toque marca; outro em cima apaga.' : 'Arrasta para mover. Clique marca, clique direito apaga, botão do meio avisa os companheiros.'}</p><div class="mapbtns"><button id="mapin" aria-label="Aproximar">+</button><button id="mapout" aria-label="Afastar">−</button><button id="mapme">Onde estou</button></div><button class="btn pri" id="mapx">Voltar ao jogo</button></aside></div>
<div id="panel"><div id="tabs"><button data-t="inv">Inventário</button><button data-t="craft">Crafting</button><button data-t="skills">Habilidades</button><button data-t="ach">Conquistas</button><button data-t="help">Como jogar</button></div><button id="pclose">Fechar</button><div class="pmain"><h2 id="ptitle"></h2><div id="pbody"></div></div></div>
<div id="note"></div>
<div id="deadmsg"><div><b>Morreste</b><span>A renascer. A tua mochila ficou onde caíste.</span></div></div>
<div id="tip"></div><div id="cursorinfo"></div>
`;

// ajuda com as teclas que o jogador escolheu
const KEYS = (k, row) => `${row('Rato', 'Olhar e apontar')}${row(['frente', 'esquerda', 'tras', 'direita'].map(k).join(' '), 'Andar')}${row(k('saltar'), 'Saltar. Dá para passar por cima de cercas, mesas, caixotes e sacos de areia')}${row(k('correr') + ' ' + k('esquivar'), 'Correr e esquivar')}
${row(k('interagir') + ' na água funda', 'Mergulhar. Debaixo de água nadas para onde olhas e ' + k('saltar') + ' sobe')}${row('Enxada', 'Clica na relva para cavar. Depois semeia, rega (enche o regador na água) e colhe')}${row('Trigo ou ração', 'Com ele na mão, ' + k('interagir') + ' alimenta e domestica galinhas, ovelhas e vacas')}${row('Sobreviventes', 'Ajuda quem grita por socorro. ' + k('interagir') + ' recruta e dá tarefas: seguir, guardar, recolher ou tratar da quinta. Comem do baú mais perto')}${row('Cão', 'Dá-lhe carne três vezes e é teu. ' + k('interagir') + ' manda ficar ou chama')}${row('Clique com a cana', 'Lançar a linha. Quando a boia mergulhar, clica outra vez')}
${row('Clique esquerdo', 'Atacar, usar a ferramenta, comer')}${row('Clique direito', 'Colocar o bloco da mão')}${row('<kbd>1</kbd> a <kbd>8</kbd> ou roda', 'Mudar de item')}
${row(k('interagir'), 'Abrir, apanhar, dormir. Manter para reanimar')}${row(k('recarregar'), 'Recarregar')}${row(k('construir'), 'Modo de construção')}
${row(k('inventario'), 'Inventário, crafting e habilidades')}${row(k('largar'), 'Largar o item (com Shift, todos)')}
${row('<kbd>Ctrl</kbd> + roda, ' + k('afastar') + ' ' + k('aproximar'), 'Zoom: ao afastar, a câmara sobe para a vista 2D e depois para o mapa')}${row(k('mapa'), 'Abrir o mapa e voltar')}
${row(k('trocar') + ' ' + k('dar'), 'Trocar com um companheiro, ou dar-lhe o item')}${row(k('falar') + ' ' + k('chat'), 'Falar (manter) e escrever')}${row('Botão do meio', 'Marcar um ponto para os companheiros')}${row([...'ajuda aqui municao'.split(' ')].map(k).join(' '), '«Ajuda!», «Aqui!», «Preciso de munição»')}`;
export function helpHtml() {
  const k = (a) => `<kbd>${esc(keys.label(a))}</kbd>`, row = (t, d) => `<tr><td>${t}</td><td>${d}</td></tr>`;
  return `<div class="help"><table>
${TOUCH ? row('Lado esquerdo', 'Arrasta para andar. Empurra para lá do círculo para correres') + row('Lado direito', 'Arrasta para olhar, mesmo com o dedo em cima da espada') + row('Espada', 'Atacar, usar a ferramenta, comer, disparar. Mantém para repetir') + row('Cubo', 'Colocar o bloco da mão. Na construção, recolhe') + row('Mão', 'Abrir, apanhar, dormir, mergulhar. Mantém para reanimar') + row('Seta para cima', 'Saltar. Debaixo de água, subir') + row('Setas', 'Esquivar') + row('Cana de pesca', 'Toca na espada para lançar e outra vez quando a boia mergulhar') + row('Enxada', 'Toca na espada virado para a relva para cavar. Depois semeia, rega (enche o regador na água) e colhe com a mão') + row('Trigo ou ração', 'Com ele na barra, a mão alimenta e domestica galinhas, ovelhas e vacas') + row('Mochila', 'Inventário, crafting e habilidades. No cimo escolhes se um toque move tudo, metade ou de uma vez') + row('Três pontos', 'Construir, largar, missões, chat e trocas') : KEYS(k, row)}
</table>
<h3>Primeiros passos</h3>
<ol>
<li>Parte erva alta e arbustos à mão para teres <b>fibra</b>, apanha <b>pedras soltas</b> e corta árvores para teres <b>madeira</b>.</li>
<li>No crafting: corda, depois machado e picareta de pedra, depois a <b>bancada de trabalho</b>.</li>
<li>Quase todas as receitas estão bloqueadas. Lê os <b>livros</b> das <b>estantes</b> das casas: cada um ensina uma receita a todo o grupo. A bancada seguinte só se faz depois de saber todas as receitas da atual.</li>
<li>Antes do crepúsculo, faz paredes, uma porta, tochas e uma fogueira. Os zombies não nascem perto da luz.</li>
<li>Os blocos danificados recuperam se não levarem dano durante 8 segundos. Para tirar uma parede tua, bate-lhe.</li>
<li>Faz uma <b>cama</b> para renasceres nela e um <b>baú</b>. Cozinha a carne na fogueira. O chá de ervas baixa a infeção.</li>
<li>Nas montanhas há carvão e ferro para a <b>forja</b>. Na cidade há sucata e componentes para a <b>bancada de armas</b>. Os cristais servem para o <b>laboratório</b>.</li>
<li>Nas <b>minas</b> das montanhas há muito minério, mas é sempre noite e há Rastejantes. Leva tochas.</li>
<li>Nas oficinas e nos postos há <b>carros avariados</b>. Repara um (4 componentes e 1 combustível), entra com ${keys.label('interagir')} e conduz com as teclas de andar. ${keys.label('saltar')} é o travão de mão e ${keys.label('grito')} a buzina. Por trás abre-se a bagageira; com combustível ou sucata na mão, abasteces ou reparas.</li>
<li>Muitas casas têm <b>andares</b>: sobe pelas escadas, dispara das janelas e, se for preciso, salta para a rua. Também podes construir os teus com a <b>escada</b> e o <b>soalho</b>.</li>
<li>Para ganhar, derrota o Rei da Podridão na noite 21 e leva o Purificador ao Coração da Podridão, no centro do mapa.</li>
</ol></div>`;
}
