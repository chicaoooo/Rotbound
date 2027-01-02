// Todos os menus: principal, mundos, novo mundo, entrar, configurações, ajuda e pausa.
import { store } from './store.js';
import { settings, PRESETS, DEFAULTS, ACTIONS, TOUCH, keys, codeLabel } from './settings.js';
import { menuBg } from './menubg.js';
import { helpHtml } from './hud.js';
import * as audio from './audio.js';
import { PORT, VERSION, WORLD } from '../shared/constants.js';
import { Generator } from '../shared/world.js';
import { seedFromString } from '../shared/noise.js';

const R = window.rotbound || null;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const HINTS = ['Há minas nas montanhas. Leva tochas: lá em baixo é sempre noite.', 'Os zombies não nascem perto da luz.', 'De 7 em 7 noites a lua fica vermelha.', 'Os livros estão nas estantes. Lê-os para aprender receitas.', 'Os Escavadores não atravessam metal.', 'Mata os Explosivos de longe.', 'Chá de ervas baixa a infeção.', 'O Rei da Podridão acorda na noite 21.', 'Afasta o zoom para veres o mapa de cima.', 'Ouve com atenção: os passos vêm do lado certo.'];

let onBack = null;
window.addEventListener('keydown', (e) => { if (e.code !== 'Escape' || $('#menu').style.display !== 'block' || capturing) return; const d = $('#menu .dialog #dno'); if (d) d.click(); else onBack?.(); });
let ctx = null;   // { connect(url, name, pass, hostInfo), game() → G ou null, endGame(), served }
export function initMenus(c) { ctx = c; }
export function hideMenu() { $('#menu').style.display = 'none'; $('#menu').innerHTML = ''; menuBg.stop(); }

// ---------- esqueleto: folha à esquerda, com a cena 3D à direita ----------
function sheet(html, { wide = false, back = null, home = false } = {}) {
  const m = $('#menu'); m.style.display = 'block'; const keep = $('#menubg', m); if (keep) keep.remove();
  m.innerHTML = `<div class="sheet ${wide ? 'wide' : ''} ${home ? 'home' : ''}">${back ? `<button class="back" id="back">Voltar</button>` : ''}${html}</div><div class="hint">${HINTS[(Math.random() * HINTS.length) | 0]}</div><div class="ver">${VERSION}</div>`;
  if (keep) m.prepend(keep); menuBg.mount(m); if (back) $('#back').onclick = back; onBack = back; return m;
}
export function ask(text, ok = 'Sim', root = $('#menu')) { // o confirm() nativo bloqueia a escrita no Electron em Windows
  return new Promise((res) => { const d = document.createElement('div'); d.className = 'dialog'; d.innerHTML = `<div class="dbox"><p>${esc(text)}</p><div class="actions"><button id="dno">Cancelar</button><button class="danger" id="dyes">${esc(ok)}</button></div></div>`; root.appendChild(d); $('#dno', d).focus(); $('#dno', d).onclick = () => { d.remove(); res(false); }; $('#dyes', d).onclick = () => { d.remove(); res(true); }; });
}
const nav = (l) => `<nav>${l.filter(Boolean).map(([id, t, s, cls]) => `<button class="nav ${cls || ''}" id="${id}"><span>${t}</span>${s ? `<small>${s}</small>` : ''}</button>`).join('')}</nav>`;
const seg = (id, v, opts) => `<div class="seg" id="${id}">${opts.map(([k, t]) => `<button data-v="${k}" class="${String(k) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
const onSeg = (id, fn) => $$(`#${id} button`).forEach(b => b.onclick = () => { $$(`#${id} button`).forEach(x => x.classList.toggle('on', x === b)); fn(b.dataset.v); });
const myName = () => store.get('name', 'Sobrevivente');
const TITLE = '<h1 class="title">Rotbound</h1><p class="sub">De dia preparas-te. À noite aguentas.</p>';

// ---------- menu principal ----------
export async function mainMenu(msg) {
  const saves = R ? await R.saves().catch(() => []) : [], last = saves[0], h = ctx.served;
  const items = R ? [last && ['cont', 'Continuar', `${esc(last.name)}, noite ${last.night}`, 'pri'], ['play', 'Jogar', 'Os teus mundos, a solo ou com amigos', last ? '' : 'pri'], ['join', 'Entrar num jogo', TOUCH ? 'No telemóvel ou PC de um amigo' : 'Rede local ou internet']] : [h && ['here', `Entrar em ${esc(h.name)}`, `${h.players} de ${h.max} jogadores, noite ${h.night}${h.pass ? ', com palavra-passe' : ''}`, 'pri'], ['join', 'Entrar noutro jogo', 'Para criar mundos usa a app']];
  sheet(`${TITLE}<div class="err ${/^Mundo gravado/.test(msg || '') ? 'ok' : ''}" id="err" role="status">${esc(msg || '')}</div>${h?.pass && !R ? '<label class="field"><span>Palavra-passe</span><input id="hpass" type="password"></label>' : ''}${nav([...items, ['cfg', 'Configurações'], ['help', 'Como jogar'], R && ['quit', 'Sair']])}
    <label class="field who"><span>Jogas como</span><input id="pname" type="text" maxlength="16" value="${esc(myName())}"></label>${R ? '<div class="up" id="up"></div>' : ''}`, { home: true });
  $('#pname').oninput = (e) => { const n = e.target.value.trim(); if (n) store.set('name', n); };
  const go = (id, f) => { const b = $('#' + id); if (b) b.onclick = f; };
  go('cont', () => openWorld({ file: last.file, name: last.name })); go('play', () => worldsMenu()); go('join', () => joinMenu()); go('cfg', () => settingsMenu(() => mainMenu())); go('quit', () => R.quit());
  go('help', () => { sheet(`<h2>Como jogar</h2><div class="scroll">${helpHtml()}</div>`, { wide: true, back: () => mainMenu() }); });
  go('here', () => ctx.connect(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`, myName(), $('#hpass')?.value || '')); if (R) updates();
}
let upP = null;
async function updates(force) {
  const box = $('#up'); if (!box || !R.checkUpdate) return; if (!upP || force) { box.textContent = 'A procurar atualizações…'; upP = R.checkUpdate().catch(() => null); } const u = await upP; if (!document.body.contains(box)) return;
  if (!u?.available) { box.innerHTML = `<button class="link" id="upcheck">Procurar atualizações</button> <span>${force ? esc(u?.error || 'Tens a versão mais recente.') : ''}</span>`; $('#upcheck').onclick = () => updates(true); return; }
  box.innerHTML = `<b>Há uma versão nova: ${esc(u.latest)}</b><div class="bar0"><i></i></div><button class="btn pri" id="upgo">Atualizar</button> <button class="link" id="upnotes">Ver novidades</button>`; $('#upnotes').onclick = () => R.openUpdatePage();
  $('#upgo').onclick = async () => { const b = $('#upgo'); b.disabled = true; b.textContent = 'A descarregar…'; R.onUpdateProgress((f) => { const i = $('.bar0 i', box); if (i) i.style.width = Math.round(f * 100) + '%'; b.textContent = Math.round(f * 100) + ' %'; }); const r = await R.installUpdate(); b.disabled = !!r.ok && !r.opened; b.textContent = r.ok ? r.opened ? 'Atualizar' : 'A abrir o instalador…' : 'Tentar de novo'; if (!r.ok) $('b', box).textContent = r.error; };
}

// ---------- pré-visualização do mapa (mesmo gerador do anfitrião) ----------
const COL = { floresta: '#2f5a26', planicie: '#7a8440', montanha: '#86857f', pantano: '#4e4c2c', cidade: '#5c5c66', agua: '#2f5f8a', agua_funda: '#1c3d63', praia: '#c2ad72', cratera: '#2c3420' };
const gens = new Map();
export function generatorFor(text) { const s = seedFromString(text); let g = gens.get(s); if (!g) { g = new Generator(s); gens.set(s, g); if (gens.size > 12) gens.delete(gens.keys().next().value); } return g; }
function preview(cv, text, marks) {
  const g = generatorFor(text), OUT = cv.width, N = Math.min(OUT, 96), st = WORLD / N, t = document.createElement('canvas'); t.width = t.height = N; const x = t.getContext('2d'), im = x.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = (i + 0.5) * st, b = (j + 0.5) * st; let c = COL[g.biome(a | 0, b | 0)] || '#000'; if (Math.hypot(a - WORLD / 2, b - WORLD / 2) < 75) c = '#3c4428'; const n = parseInt(c.slice(1), 16); im.data.set([n >> 16, n >> 8 & 255, n & 255, 255], (j * N + i) * 4); }
  x.putImageData(im, 0, 0); const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(t, 0, 0, OUT, OUT); if (!marks) return; const sp = g.findSpawn(), k = OUT / WORLD;
  c.strokeStyle = '#b8d04a'; c.lineWidth = 2; c.beginPath(); c.arc(OUT / 2, OUT / 2, 75 * k + 4, 0, 7); c.stroke(); c.fillStyle = '#ece7d8'; c.strokeStyle = '#000'; c.beginPath(); c.arc(sp.x * k, sp.y * k, 5, 0, 7); c.fill(); c.stroke();
}
const DIFFS = [['facil', 'Fácil', 'Menos zombies e mais fracos. Fome e infeção mais lentas.'], ['normal', 'Normal', 'A experiência pensada para o jogo.'], ['dificil', 'Difícil', 'Hordas 40 % maiores, zombies mais fortes, fome mais rápida.']];
const ago = (iso) => { const s = (Date.now() - new Date(iso)) / 1000; if (!isFinite(s)) return ''; return s < 90 ? 'agora mesmo' : s < 3600 ? `há ${Math.round(s / 60)} min` : s < 86400 ? `há ${Math.round(s / 3600)} h` : s < 2592e3 ? `há ${Math.round(s / 86400)} dias` : new Date(iso).toLocaleDateString('pt-PT'); };

// ---------- mundos ----------
const mode = () => store.get('modo', 'solo');
const openRow = () => `<div class="open"><div class="set"><span>Quem pode entrar</span>${seg('wmode2', mode(), [['solo', 'Só eu'], ['lan', TOUCH ? 'Amigos no mesmo Wi-Fi' : 'Amigos na rede local']])}</div>
  <div id="lanopt" style="display:${mode() === 'lan' ? 'block' : 'none'}"><div class="set"><span>Jogadores</span>${seg('wmax', store.get('lanmax', 4), [[2, '2'], [3, '3'], [4, '4']])}</div><label class="field"><span>Palavra-passe</span><input id="wpass" type="text" placeholder="Opcional" value="${esc(store.get('lanpass', ''))}"></label></div><p class="note2">${TOUCH ? 'Sem Wi-Fi, um de vocês liga o hotspot e os outros ligam-se a ele. Também podes abrir o mundo a meio do jogo, no menu de pausa.' : 'Podes abrir o mundo à rede local ou à internet a meio do jogo, no menu de pausa.'}</p></div>`;
const bindOpen = () => { onSeg('wmode2', (v) => { store.set('modo', v); $('#lanopt').style.display = v === 'lan' ? 'block' : 'none'; }); onSeg('wmax', (v) => store.set('lanmax', +v)); $('#wpass').oninput = (e) => store.set('lanpass', e.target.value); };
async function openWorld(o) {
  const err = $('#err'); if (err) err.textContent = 'A preparar o mundo…'; const lan = mode() === 'lan', pass = lan ? store.get('lanpass', '') : '', r = await R.host({ solo: !lan, password: pass, maxPlayers: lan ? store.get('lanmax', 4) : 1, ...o });
  if (!r.ok) { if (err) err.textContent = r.error; return; } ctx.connect(r.url || `ws://127.0.0.1:${r.port}`, myName(), pass, { host: true, ips: r.ips, port: r.port, solo: !lan });
}
async function worldsMenu() {
  const saves = await R.saves(); if (!saves.length) return newWorldMenu(() => mainMenu());
  sheet(`<h2>Mundos</h2><button class="btn pri" id="mk">Criar mundo novo</button><div class="wlist scroll">${saves.map((w, i) => `<article class="wcard" data-i="${i}"><canvas width="72" height="72"></canvas><div><h3>${esc(w.name)}</h3><p>Noite ${w.night}, ${(DIFFS.find(d => d[0] === w.difficulty) || DIFFS[1])[1].toLowerCase()}${w.hardcore ? ', <em>hardcore</em>' : ''}${w.victory ? ', vitória' : ''}</p><p class="dim">${ago(w.savedAt)}${w.players.length ? '. ' + esc(w.players.slice(0, 4).join(', ')) : ''}. Missões ${w.quests}/25</p></div><button class="btn pri play">Jogar</button><button class="link del">Apagar</button></article>`).join('')}</div>${openRow()}<div class="err" id="err" role="status"></div>`, { wide: true, back: () => mainMenu() });
  bindOpen(); $('#mk').onclick = () => newWorldMenu(() => worldsMenu());
  $$('.wcard').forEach(c => { const w = saves[+c.dataset.i]; if (w.seed != null) setTimeout(() => preview($('canvas', c), String(w.seed)), 0); $('.play', c).onclick = c.ondblclick = () => openWorld({ file: w.file, name: w.name }); $('.del', c).onclick = async () => { if (await ask(`Apagar «${w.name}» para sempre? Não dá para desfazer.`, 'Apagar')) { await R.deleteSave(w.file); worldsMenu(); } }; });
}
function newWorldMenu(back) {
  const rnd = () => String(Math.floor(Math.random() * 1e9)); let diff = store.get('lastdiff', 'normal'), hc = false;
  sheet(`<h2>Mundo novo</h2><div class="two scroll"><div><label class="field"><span>Nome</span><input id="wname" type="text" maxlength="24" value="O meu mundo"></label>
    <div class="field"><span>Seed</span><input id="wseed" type="text" maxlength="24" value="${rnd()}" aria-label="Seed"><button class="btn" id="dice">Outra</button></div>
    <div class="set col"><span>Dificuldade</span>${seg('wdiff', diff, DIFFS.map(d => [d[0], d[1]]))}<p class="note2" id="dd">${DIFFS.find(d => d[0] === diff)[2]}</p></div>
    <label class="sw"><input type="checkbox" id="whc"><i></i><span>Hardcore<small>Uma só vida: a morte apaga o mundo.</small></span></label><label class="sw"><input type="checkbox" id="wff"><i></i><span>Fogo amigo<small>Os jogadores podem ferir-se uns aos outros.</small></span></label></div>
    <figure><canvas id="wmap" width="240" height="240"></canvas><figcaption>Ponto branco: início. Círculo verde: cratera da Podridão.</figcaption></figure></div>${openRow()}<div class="err" id="err" role="status"></div><div class="actions"><button class="btn pri big" id="go">Criar e jogar</button></div>`, { wide: true, back });
  bindOpen(); let t = 0; const draw = () => { clearTimeout(t); t = setTimeout(() => { const c = $('#wmap'); if (c) preview(c, $('#wseed').value.trim() || '0', true); }, 100); }; draw();
  $('#wseed').oninput = draw; $('#dice').onclick = () => { $('#wseed').value = rnd(); draw(); }; onSeg('wdiff', (v) => { diff = v; store.set('lastdiff', v); $('#dd').textContent = DIFFS.find(d => d[0] === v)[2]; }); $('#whc').onchange = (e) => { hc = e.target.checked; };
  if (!TOUCH) { $('#wname').focus(); $('#wname').select(); } $('#go').onclick = () => openWorld({ file: null, name: $('#wname').value.trim() || 'Mundo', seed: $('#wseed').value.trim() || rnd(), difficulty: diff, hardcore: hc, friendlyFire: $('#wff').checked });
}
function joinMenu() {
  sheet(`<h2>Entrar num jogo</h2>${R ? '<div class="lbl">Jogos na rede local</div><div class="lanlist" id="lan"><p>A procurar…</p></div>' : ''}<label class="field"><span>Endereço</span><input id="ip" type="text" placeholder="192.168.1.20" value="${esc(store.get('lastip', ''))}"></label><label class="field"><span>Palavra-passe</span><input id="pass" type="password" placeholder="Se tiver"></label>
    <p class="note2">O anfitrião vê o endereço no menu de pausa, em Convidar amigos. ${TOUCH ? 'Têm de estar todos no mesmo Wi-Fi, ou ligados ao hotspot de um de vocês.' : 'Na primeira vez, o Windows pode pedir autorização à firewall: aceita para redes privadas.'}</p><div class="err" id="err" role="status"></div><div class="actions"><button class="btn pri big" id="go">Entrar</button></div>`, { back: () => mainMenu() });
  $('#go').onclick = () => { let ip = $('#ip').value.trim(); if (!ip) { $('#err').textContent = 'Escreve o endereço do anfitrião ou escolhe um jogo da lista.'; return; } store.set('lastip', ip); if (!/:\d+$/.test(ip)) ip += ':' + PORT; ctx.connect(`ws://${ip}`, myName(), $('#pass').value); };
  $('#pass').onkeydown = $('#ip').onkeydown = (e) => { if (e.key === 'Enter') $('#go').click(); };
  if (R) { const tick = async () => { const l = await R.lan(), b = $('#lan'); if (!b) return clearInterval(t); b.innerHTML = l.length ? l.map(g => `<button data-ip="${esc(g.ip)}:${g.port}"><b>${esc(g.name)}</b><span>${esc(g.host)}, noite ${g.night}${g.pass ? ', com palavra-passe' : ''}</span><em>${g.players}/${g.max}</em></button>`).join('') : '<p>Ainda não apareceu nenhum. Podes escrever o endereço.</p>'; $$('button', b).forEach(d => { d.classList.toggle('on', d.dataset.ip === $('#ip').value); d.onclick = () => { $('#ip').value = d.dataset.ip; $$('button', b).forEach(x => x.classList.toggle('on', x === d)); }; }); }; const t = setInterval(tick, 1000); tick(); }
}

// ---------- configurações (no menu principal e na pausa) ----------
let capturing = null, cfgTab = 'jogo';
const pct = (v) => Math.round(v * 100) + ' %';
const CFG = {
  jogo: ['Jogo', [['sens', 'Sensibilidade do rato', 'r', 0.2, 3, 0.05, (v) => v.toFixed(2)], ['inverter', 'Inverter o rato na vertical', 'b'], ['roda', 'Roda do rato', 's', [['barra', 'Muda de item'], ['zoom', 'Muda o zoom']], 'Ctrl + roda muda sempre o zoom.'], ['balanco', 'Balanço da câmara ao andar', 'r', 0, 1, 0.1, pct], ['tremor', 'Tremor do ecrã', 'r', 0, 1, 0.1, pct], ['dano', 'Mostrar números de dano', 'b'], ['bussola', 'Mostrar a bússola', 'b'], ['minimapa', 'Mostrar o minimapa', 'b'], ['escala', 'Tamanho da interface', 'r', 0.8, 1.3, 0.05, pct]]],
  video: ['Vídeo', [['qualidade', 'Qualidade', 'p', [['baixa', 'Baixa'], ['media', 'Média'], ['alta', 'Alta']], 'Baixa se o jogo estiver lento.'], ['sombras', 'Sombras', 's', [[0, 'Não'], [1, 'Sim'], [2, 'Finas']]], ['erva', 'Erva e flores', 's', [[0, 'Não'], [1, 'Alguma'], [2, 'Muita']]], ['distancia', 'Distância de visão', 'r', 24, 64, 2, (v) => v + ' blocos'], ['resolucao', 'Resolução do 3D', 'r', 0.4, 1, 0.05, pct], ['antialias', 'Suavizar arestas', 'b', null, 'Só muda ao voltar a entrar no mundo.'], ['fov', 'Campo de visão', 'r', 55, 100, 1, (v) => v + '°'], ['brilho', 'Brilho', 'r', 0.6, 1.8, 0.05, pct], ['cheio', 'Ecrã inteiro', 'f'], ['fps', 'Mostrar imagens por segundo', 'b']]],
  som: ['Som e voz', [['vol', 'Efeitos', 'x', 0, 1, 0.05, pct], ['musica', 'Música', 'x', 0, 1, 0.05, pct], ['voz', 'Chat de voz', 'v', [['ptt', 'Premir para falar'], ['open', 'Sempre ligado'], ['off', 'Desligado']]], ['vozvol', 'Volume das vozes', 'x', 0, 2, 0.05, pct]]],
  teclas: ['Teclas', []],
};
if (TOUCH) { // no telemóvel não há rato, teclado nem janela
  const no = new Set(['roda', 'cheio', 'voz']); for (const c of Object.values(CFG)) c[1] = c[1].filter(r => !no.has(r[0])); delete CFG.teclas;
  CFG.jogo[1][0][1] = 'Sensibilidade ao olhar'; CFG.jogo[1][1][1] = 'Inverter o olhar na vertical'; CFG.som[0] = 'Som';
}
const SND = { vol: [() => audio.volume, (v) => { audio.setVolume(v); store.set('vol', v); }], musica: [() => audio.musicVol, (v) => { audio.setMusic(v); store.set('musica', v); }], vozvol: [() => store.get('vozvol', 1), (v) => { const G = ctx.game(); if (G) G.voice.setVol(v); else store.set('vozvol', v); }] };
function cfgHtml() {
  const rows = CFG[cfgTab][1].map(([k, n, t, a, b, c, f]) => { const sub = typeof b === 'string' ? `<small>${b}</small>` : '';
    if (t === 'r' || t === 'x') { const v = t === 'x' ? SND[k][0]() : settings.get(k); return `<label class="set"><span>${n}</span><input type="range" data-${t === 'x' ? 'x' : 'r'}="${k}" min="${a}" max="${b}" step="${c}" value="${v}"><output>${f(v)}</output></label>`; }
    if (t === 'b' || t === 'f') return `<label class="sw set"><span>${n}${sub}</span><input type="checkbox" data-b="${k}" ${(t === 'f' ? document.fullscreenElement : settings.get(k)) ? 'checked' : ''}><i></i></label>`;
    return `<div class="set"><span>${n}${sub}</span>${seg('c_' + k, t === 'v' ? store.get('voz', 'ptt') : settings.get(k), a)}</div>`; }).join('');
  const groups = {}; if (cfgTab === 'teclas') for (const [k, [n, , g]] of Object.entries(ACTIONS)) (groups[g] ||= []).push(`<div class="set"><span>${n}</span><button class="key" data-k="${k}">${esc(keys.label(k))}</button></div>`);
  return `<h2>Configurações</h2><div class="tabs2" role="tablist">${Object.entries(CFG).map(([k, [n]]) => `<button role="tab" aria-selected="${k === cfgTab}" data-t="${k}" class="${k === cfgTab ? 'on' : ''}">${n}</button>`).join('')}</div><div class="scroll cfg">${cfgTab === 'teclas' ? `<p class="note2">Carrega numa tecla e depois na nova. Esc cancela. Clique esquerdo ataca e usa; clique direito coloca blocos; botão do meio marca um ponto.</p>` + Object.entries(groups).map(([g, l]) => `<div class="lbl">${g}</div>${l.join('')}`).join('') : rows}</div><div class="actions"><button class="link" id="cfgreset">Repor ${cfgTab === 'teclas' ? 'as teclas' : 'esta página'}</button></div>`;
}
function bindCfg(root, redraw) {
  $$('.tabs2 button', root).forEach(b => b.onclick = () => { cfgTab = b.dataset.t; redraw(); });
  $$('input[data-r]', root).forEach(i => i.oninput = () => { const v = +i.value, k = i.dataset.r; settings.set(k, v); i.nextElementSibling.textContent = CFG[cfgTab][1].find(r => r[0] === k)[6](v); $$('#c_qualidade button', root).forEach(x => x.classList.toggle('on', x.dataset.v === settings.get('qualidade'))); });
  $$('input[data-x]', root).forEach(i => i.oninput = () => { SND[i.dataset.x][1](+i.value); i.nextElementSibling.textContent = pct(+i.value); }); $$('input[data-x="vol"]', root).forEach(i => i.onchange = () => { audio.unlock(); audio.play('pickup'); });
  $$('input[data-b]', root).forEach(i => i.onchange = () => { if (i.dataset.b === 'cheio') { if (i.checked) document.documentElement.requestFullscreen?.().catch(() => { i.checked = false; }); else document.exitFullscreen?.(); return; } settings.set(i.dataset.b, i.checked); if (i.dataset.b === 'antialias') $$('#c_qualidade button', root).forEach(x => x.classList.toggle('on', x.dataset.v === settings.get('qualidade'))); });
  for (const [k, , t] of CFG[cfgTab][1]) if (t === 's') onSeg('c_' + k, (v) => { settings.set(k, isNaN(v) ? v : +v); $$('#c_qualidade button', root).forEach(x => x.classList.toggle('on', x.dataset.v === settings.get('qualidade'))); }); else if (t === 'p') onSeg('c_' + k, (v) => { settings.preset(v); redraw(); }); else if (t === 'v') onSeg('c_' + k, (v) => { const G = ctx.game(); if (G) G.voice.setMode(v); else store.set('voz', v); });
  $$('.key', root).forEach(b => b.onclick = () => { capturing?.(); b.textContent = 'Carrega numa tecla…'; b.classList.add('on'); const h = (e) => { e.preventDefault(); e.stopImmediatePropagation(); end(); if (e.code !== 'Escape') keys.bind(b.dataset.k, e.code); redraw(); }; const end = () => { window.removeEventListener('keydown', h, true); setTimeout(() => { capturing = null; }, 0); }; capturing = () => { end(); b.classList.remove('on'); b.textContent = keys.label(b.dataset.k); }; window.addEventListener('keydown', h, true); });
  $('#cfgreset', root).onclick = () => { if (cfgTab === 'teclas') keys.reset(); else if (cfgTab === 'som') { for (const [k, d] of [['vol', 0.6], ['musica', 0.5], ['vozvol', 1]]) SND[k][1](d); } else settings.reset(CFG[cfgTab][1].map(r => r[0]).filter(k => k in DEFAULTS)); redraw(); };
}
function settingsMenu(back) { const draw = () => { const y = $('.cfg')?.scrollTop || 0; sheet(cfgHtml(), { wide: true, back: () => { capturing?.(); back(); } }); bindCfg($('#menu'), draw); $('.cfg').scrollTop = y; }; draw(); }

// ---------- pausa ----------
export function closePause() { capturing?.(); $('#pause').style.display = 'none'; $('#pause').innerHTML = ''; }
export function pauseMenu(page = 'main') {
  const G = ctx.game(), p = $('#pause'); if (!G) return; p.style.display = 'block'; G._page = page; const canInvite = G.host && R, home = () => pauseMenu('main'); const wrap = (h, back, wide) => { p.innerHTML = `<div class="sheet ${wide ? 'wide' : ''}">${back ? '<button class="back" id="back">Voltar</button>' : ''}${h}</div>`; if (back) $('#back', p).onclick = () => { capturing?.(); back(); }; };
  if (page === 'cfg') { const draw = () => { const y = $('.cfg', p)?.scrollTop || 0; wrap(cfgHtml(), home, true); bindCfg(p, draw); $('.cfg', p).scrollTop = y; }; return draw(); }
  if (page === 'help') return wrap(`<h2>Como jogar</h2><div class="scroll">${helpHtml()}</div>`, home, true);
  if (page === 'invite') {
    const ips = G.ips.length ? G.ips.map(i => `${i}:${G.port}`).join('<br>') : 'Sem rede local';
    wrap(`<h2>Convidar amigos</h2><div class="scroll"><section><h3>Na rede local</h3>${!G.host?.solo ? `<p>${TOUCH ? 'O mundo aparece sozinho em «Entrar num jogo» nos telemóveis que estejam no mesmo Wi-Fi ou no hotspot. Se não aparecer, escrevam este endereço. Mantém o jogo aberto neste telemóvel.' : 'Os amigos entram com este endereço, ou no navegador com http:// antes.'}</p><div class="ipbox">${ips}</div>` : `<div class="set"><span>Jogadores</span>${seg('lmax', 4, [[2, '2'], [3, '3'], [4, '4']])}</div><label class="field"><span>Palavra-passe</span><input id="lpass" type="text" placeholder="Opcional"></label><button class="btn pri" id="lopen">Abrir à rede local</button><div class="err" id="lerr" role="status"></div>`}</section>
      ${canInvite && !TOUCH ? `<section><h3>Pela internet</h3>${G.netAddr ? `<p>Envia este endereço e a palavra-passe. Entram em «Entrar num jogo».</p><div class="ipbox">${esc(G.netAddr)}</div>` : `<p>O mundo continua no teu computador e fecha quando saíres.</p><label class="field"><span>Palavra-passe</span><input id="npass" type="text" placeholder="4 letras ou mais"></label><button class="btn pri" id="nopen">Abrir à internet</button><div class="err" id="nerr" role="status"></div>`}</section>` : ''}</div>`, home);
    let max = 4; if ($('#lopen')) { onSeg('lmax', (v) => { max = +v; }); $('#lopen').onclick = async () => { $('#lerr').textContent = 'A abrir…'; const r = await R.openLan({ password: $('#lpass').value, maxPlayers: max }); if (!r.ok) { $('#lerr').textContent = r.error; return; } G.ips = r.ips; G.port = r.port; G.host.solo = false; pauseMenu('invite'); }; }
    if ($('#nopen')) $('#nopen').onclick = async () => {
      const err = $('#nerr'), b = $('#nopen'); err.textContent = 'A falar com o router…'; b.disabled = true; const r = await R.openNet({ password: $('#npass').value }); b.disabled = false; if (ctx.game() !== G) return; if (r.ips) { G.ips = r.ips; G.port = r.port; G.host.solo = false; }
      if (r.ok) { G.netAddr = r.address; if (G.paused && G._page === 'invite') pauseMenu('invite'); return; }
      const msg = r.error + (!r.lan ? '' : r.cgnat ? ' Podem jogar com uma rede virtual como o Radmin VPN ou o Tailscale: o mundo já está aberto para elas.' : ` Podes abrir à mão no router a porta TCP ${r.port} para ${r.ips[0] || 'este computador'}, ou usar o Radmin VPN ou o Tailscale: o mundo já está aberto para isso.`); if (document.body.contains(err)) err.textContent = msg; else G.hud.notice(r.error, 'warn');
    }; return;
  }
  wrap(`<h2>Pausa</h2><p class="note2">${esc(G.worldName)}, seed ${G.seed}. ${G.host?.solo && TOUCH ? 'O jogo está parado.' : 'O mundo continua a correr.'}</p>${nav([['res', 'Continuar', '', 'pri'], canInvite && ['inv', 'Convidar amigos', G.host.solo ? TOUCH ? 'Abrir o mundo a outros telemóveis' : 'Abrir à rede local ou à internet' : 'Ver o endereço'], ['cfg', 'Configurações'], ['help', 'Como jogar'], ['leave', G.host ? 'Gravar e sair' : 'Sair para o menu']])}`);
  $('#res', p).onclick = () => ctx.resume(); if (canInvite) $('#inv', p).onclick = () => pauseMenu('invite'); $('#cfg', p).onclick = () => pauseMenu('cfg'); $('#help', p).onclick = () => pauseMenu('help'); $('#leave', p).onclick = () => ctx.endGame();
}
export const pauseKey = () => { const G = ctx.game(); if (capturing) return true; if (G._page && G._page !== 'main') { pauseMenu('main'); return true; } return false; };
