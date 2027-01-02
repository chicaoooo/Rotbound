// Controlos de toque (app de telemóvel): manípulo à esquerda, olhar arrastando à direita e botões.
// As ações passam pelas mesmas teclas do PC, por isso a lógica do jogo não sabe que é um telemóvel.
import { keys, settings } from './settings.js';
const $ = (s, r = document) => r.querySelector(s);
const CSS = `
body.touch { --sl:env(safe-area-inset-left,0px); --sr:env(safe-area-inset-right,0px); -webkit-tap-highlight-color:transparent; touch-action:none; overscroll-behavior:none; }
.touch .sheet, .touch .scroll, .touch #pbody, .touch #tabs, .touch #mapside { touch-action:pan-y; }
#toque { position:absolute; inset:0; z-index:9; touch-action:none; display:none; } #toque.on { display:block; }
#toque .tb { position:absolute; display:flex; align-items:center; justify-content:center; border-radius:50%; background:rgba(13,18,16,.5); border:2px solid rgba(236,231,216,.38); color:var(--bone); font:600 15px/1 var(--h); text-align:center; touch-action:none; zoom:var(--ui); }
#toque .tb svg { width:54%; height:54%; fill:none; stroke:currentColor; stroke-width:2; stroke-linecap:round; stroke-linejoin:round; pointer-events:none; } #toque .tb.dn { background:rgba(184,208,74,.55); } #toque .tb.hide { display:none; } #toque .tb.hot { border-color:var(--moss); background:rgba(143,166,54,.55); }
#toque .top { border-radius:8px; width:42px; height:42px; top:10px; }
#t-atacar { width:80px; height:80px; right:calc(78px + var(--sr)); bottom:62px; } #t-saltar { width:60px; height:60px; right:calc(12px + var(--sr)); bottom:18px; } #t-interagir { width:60px; height:60px; right:calc(12px + var(--sr)); bottom:90px; }
#t-por { width:56px; height:56px; right:calc(166px + var(--sr)); bottom:68px; } #t-esquivar { width:46px; height:46px; right:calc(82px + var(--sr)); bottom:10px; } #t-recarregar { width:48px; height:48px; right:calc(84px + var(--sr)); bottom:150px; }
#t-pausa { right:calc(10px + var(--sr)); } #t-mais { right:calc(58px + var(--sr)); } #t-mapa { right:calc(106px + var(--sr)); } #t-inventario { right:calc(154px + var(--sr)); }
#manip { position:absolute; width:116px; height:116px; margin:-58px; border-radius:50%; border:2px solid rgba(236,231,216,.3); background:rgba(13,18,16,.28); pointer-events:none; opacity:.55; } #manip.dn { opacity:1; } #manip.run { border-color:var(--moss); } #manip i { position:absolute; left:50%; top:50%; width:50px; height:50px; margin:-25px; border-radius:50%; background:rgba(236,231,216,.5); }
#maism { position:absolute; right:calc(10px + var(--sr)); top:60px; width:300px; display:none; grid-template-columns:1fr 1fr; gap:6px; padding:10px; background:rgba(13,18,16,.94); border:1px solid var(--line); border-radius:8px; } #maism.on { display:grid; } #maism button { padding:11px 8px; border-radius:5px; background:var(--ink3); font-weight:600; text-align:center; } #maism button.on { background:var(--moss); color:var(--ink); }
.touch #topleft { left:calc(10px + var(--sl)); top:10px; } .touch #minimap { width:92px; height:92px; } .touch #mates .mate { width:110px; font-size:12px; margin-top:4px; }
.touch #bars { left:calc(112px + var(--sl)); top:10px; bottom:auto; width:134px; } .nomini.touch #bars { left:calc(10px + var(--sl)); } .touch #bars .bar { height:15px; margin:0 0 3px; } .touch #bars .bar span, .touch #bars .bar b { line-height:15px; font-size:11px; } .touch #bars #b-hp { height:19px; } .touch #bars #b-hp span, .touch #bars #b-hp b { line-height:19px; font-size:13px; }
.touch #rightcol { right:calc(206px + var(--sr)); top:10px; width:200px; } .touch #clock .ph { font-size:17px; } .touch #clock { font-size:12px; line-height:1.25; } .touch #dial { width:32px; height:32px; } .touch #dialhand { height:12px; transform-origin:50% 14px; }
.touch #quests { margin-top:6px; padding:5px 9px 6px; font-size:12px; pointer-events:auto; } .touch #quests .qhead { font-size:14px; } .touch #quests:not(.big) .qhead, .touch #quests:not(.big) .quest:not(.main), .touch #quests:not(.big) .qsub, .touch #quests:not(.big) .qd, .touch #quests:not(.big) .qrew { display:none; } .touch #quests .quest { margin-top:0; } .touch #quests.big .quest { margin-top:7px; } .touch #quests.big { max-height:calc(100vh - 150px); overflow:auto; touch-action:pan-y; background:rgba(13,18,16,.9); } .touch #quests.off { display:none; }
.touch #hotbar { bottom:8px; gap:3px; } .touch #hotbar .slot { width:42px; height:42px; } .touch #hotbar .slot img { left:4px; top:4px; width:30px; height:30px; } .touch .slot .key { display:none; }
.touch #toasts { right:auto; left:50%; bottom:78px; transform:translateX(-50%); text-align:center; font-size:13px; } .touch #cursorinfo.fix { bottom:56px; font-size:15px; } .touch #buildhint { bottom:84px; font-size:12px; white-space:nowrap; } .touch #notices { top:31%; } .mais-on #quests { visibility:hidden; } .touch .csearch { margin-right:96px; } .touch .notice { font-size:21px; margin:3px; } .touch .notice.blood, .touch .notice.victory { font-size:29px; }
.touch #aim { top:calc(50% + 20px); } .touch #aim b { font-size:15px; } .touch #aim span { font-size:14px; margin-top:3px; } .touch #click { display:none!important; }
.touch #chat { left:calc(12px + var(--sl)); bottom:auto; top:128px; width:270px; font-size:12px; } .touch #chatlog { max-height:84px; } .touch #chat.open { top:10px; width:min(460px,60vw); z-index:30; font-size:14px; } .touch #chat.open #chatlog { max-height:110px; }
.touch #achpop { top:60px; } .touch #deadmsg b { font-size:54px; } .touch #deadmsg div { margin-top:0; }
.touch #panel { width:min(1000px,calc(100vw - 16px - var(--sl) - var(--sr))); height:calc(100vh - 12px); grid-template-columns:118px 1fr; } .touch #tabs { padding:8px 6px; overflow:auto; } .touch #tabs button { padding:10px 8px; font-size:16px; } .touch .tabhint { display:none; } .touch .pmain { padding:10px 14px; } .touch .pmain h2 { font-size:22px; margin-bottom:8px; } .touch #pclose { right:10px; top:8px; padding:9px 16px; } .touch #pbody { gap:14px 20px; } .touch .rlist { grid-template-columns:repeat(auto-fill,minmax(270px,1fr)); } .touch .mk { padding:11px 15px; } .touch .mk.x5 { padding:11px 9px; background:var(--ink3); color:var(--bone); margin-left:-6px; } .touch .stations button { padding:8px 11px; } .touch .scols { grid-template-columns:1fr; } .touch .plus { width:38px; height:34px; top:5px; }
.tmodo { display:flex; align-items:center; gap:10px; width:100%; color:var(--dim); font-size:13px; } .tmodo .seg button { padding:7px 13px; }
.touch #tip { pointer-events:none; } .touch #mapside { width:calc(170px + var(--sl)); padding:12px 12px 12px calc(12px + var(--sl)); font-size:12px; } .touch #mapside h2 { font-size:24px; margin:0 0 4px; } .touch #mapside li { margin:2px 0; } .touch #mapside ul { margin:6px 0; } .touch .mapbtns { flex-wrap:wrap; } .touch .mapbtns button { padding:9px 13px; }
.touch .sheet { padding:16px 26px 18px calc(26px + var(--sl)); } .touch .sheet.home { width:min(560px,100vw); } .touch .title { font-size:54px; } .touch .sub { margin:4px 0 8px; font-size:15px; } .touch .nav { padding:7px 14px; } .touch .nav span { font-size:22px; } .touch .nav.pri span { font-size:27px; } .touch .nav small { font-size:12.5px; } .touch .who { padding-top:10px; margin-top:0; } .touch .hint { display:none; } .touch .back { padding:8px 14px 8px 0; margin-bottom:6px; } .touch h2 { font-size:28px; margin-bottom:8px; } .touch .actions { margin-top:10px; } .touch .sheet .scroll { min-height:60px; } .touch .wlist { flex:none; overflow:visible; } .touch input[type=range] { height:30px; } .touch input[type=range]::-webkit-slider-thumb { width:20px; height:28px; margin-top:-12px; } .touch .seg button { padding:8px 14px; } .touch .link.del { padding:10px 6px; } .touch #wmap { width:180px; height:180px; } .touch .two { grid-template-columns:1fr 190px; overflow:visible; flex:none; } .touch .home nav { display:grid; grid-template-columns:1fr 1fr; gap:2px 22px; max-width:500px; align-items:start; }
.touch .sheet { overflow:auto; } .touch .lanlist { flex:none; margin-bottom:6px; } .touch .sheet:has(#ip) .note2 { order:9; }
.touch #chatin { width:100%; padding:10px 12px; background:var(--ink2); color:var(--bone); border:1px solid var(--line); border-radius:4px; font:inherit; font-size:16px; }
`;
const I = { // desenhos dos botões
  atacar: '<path d="M14 4l6-1-1 6-9 9-5-5z"/><path d="M4 14l6 6M7 17l-4 4"/>', saltar: '<path d="M12 20V5M5 12l7-7 7 7"/>', interagir: '<path d="M8 12V5.5a1.5 1.5 0 013 0V11m0-1V4a1.5 1.5 0 013 0v7m0-5a1.5 1.5 0 013 0v8c0 4-2 7-6 7-3 0-4.500-1.500-6-4l-2-3.500c-.8-1.500 1-2.500 2-1.500L8 15"/>',
  por: '<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/>', esquivar: '<path d="M4 7l6 5-6 5M12 7l6 5-6 5"/>', recarregar: '<path d="M20 12a8 8 0 11-2.500-5.800M20 3v5h-5"/>', pausa: '<path d="M8 5v14M16 5v14"/>', mais: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="4"/>', mapa: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>', inventario: '<path d="M6 9a6 6 0 0112 0v11H6zM9 9h6M9 14h6v6H9zM10 3h4"/>',
};
const LABEL = { atacar: 'Atacar ou usar', saltar: 'Saltar', interagir: 'Interagir', por: 'Colocar', esquivar: 'Esquivar', recarregar: 'Recarregar', pausa: 'Pausa', mais: 'Mais', mapa: 'Mapa', inventario: 'Inventário' };
const TOP = ['inventario', 'mapa', 'mais', 'pausa'];
const MORE = [['construir', 'Construir'], ['largar', 'Largar item'], ['missoes', 'Missões'], ['chat', 'Escrever'], ['trocar', 'Trocar'], ['dar', 'Dar item'], ['ajuda', '«Ajuda!»'], ['aqui', '«Aqui!»'], ['municao', 'Pedir munição'], ['grito', 'Grito de Guerra']];
const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
const press = (a) => key('keydown', a === 'pausa' ? 'Escape' : keys.code(a)), release = (a) => key('keyup', keys.code(a));

export function touchStyles() { const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); document.body.classList.add('touch'); document.addEventListener('contextmenu', e => e.preventDefault()); }

export function startTouch(G) {
  const root = document.createElement('div'); root.id = 'toque';
  root.innerHTML = `<div id="manip"><i></i></div>${Object.keys(I).map(k => `<div class="tb ${TOP.includes(k) ? 'top' : ''}" id="t-${k}" data-a="${k}" role="button" aria-label="${LABEL[k]}"><svg viewBox="0 0 24 24">${I[k]}</svg></div>`).join('')}<div id="maism">${MORE.map(([a, t]) => `<button data-m="${a}">${t}</button>`).join('')}</div>`;
  $('#hud').before(root);
  const man = $('#manip', root), knob = $('i', man), more = $('#maism', root), b = (k) => $('#t-' + k, root), R = 52;
  const home = () => { man.style.left = 'calc(104px + var(--sl))'; man.style.top = 'calc(100% - 92px)'; man.classList.remove('dn', 'run'); knob.style.transform = ''; }; home();
  const fechaMais = () => { more.classList.remove('on'); document.body.classList.remove('mais-on'); };
  const ptr = new Map(); let stick = null;   // dedo → { o que faz, última posição }
  const unstick = () => { stick = null; G.stick = null; G.keys.delete('correr'); home(); };
  const move = (x, y) => {
    let dx = x - stick.x, dy = y - stick.y; const d = Math.hypot(dx, dy), lim = Math.min(1, R / (d || 1)), m = Math.min(1, d / R), dead = m < 0.16;
    knob.style.transform = `translate(${dx * lim}px,${dy * lim}px)`;
    G.stick = dead ? null : { f: -dy / d * m, d: dx / d * m };
    const run = d > R * 1.35 && -dy > Math.abs(dx) * 0.7; man.classList.toggle('run', run); if (run) G.keys.add('correr'); else G.keys.delete('correr'); // empurrar para lá do círculo é correr
  };
  const up = (p) => {
    if (p.k === 'stick') unstick(); if (!p.a) return; b(p.a).classList.remove('dn');
    if (p.a === 'atacar') G.scene?.onPointer(0, false); else if (p.a === 'por') G.scene?.onPointer(2, false); else if (!TOP.includes(p.a)) release(p.a);
  };
  const down = (e) => {
    const m = e.target.closest('#maism button'); if (m) return; e.preventDefault(); // sem os cliques de rato que o navegador inventa
    const a = e.target.closest('.tb')?.dataset.a; try { root.setPointerCapture(e.pointerId); } catch {}
    if (a !== 'mais') fechaMais();
    const p = { k: 'look', a, x: e.clientX, y: e.clientY }; ptr.set(e.pointerId, p);
    if (a) {
      b(a).classList.add('dn'); navigator.vibrate?.(8);
      if (a === 'atacar') G.scene?.onPointer(0, true); else if (a === 'por') G.scene?.onPointer(2, true);
      else if (a === 'mais') { document.body.classList.toggle('mais-on', more.classList.toggle('on')); more.querySelector('[data-m=construir]').classList.toggle('on', G.build); }
      else if (TOP.includes(a)) { up(p); ptr.delete(e.pointerId); press(a); } else press(a);
    } else if (e.clientX < innerWidth * 0.42 && !stick) { p.k = 'stick'; stick = { x: e.clientX, y: e.clientY }; man.style.left = e.clientX + 'px'; man.style.top = e.clientY + 'px'; man.classList.add('dn'); move(e.clientX, e.clientY); }
  };
  root.addEventListener('pointerdown', down);
  root.addEventListener('pointermove', (e) => {
    const p = ptr.get(e.pointerId); if (!p) return; if (p.k === 'stick') return move(e.clientX, e.clientY);
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; if (G.scene?.fp && !G.dead) G.scene.view.look(dx * 2.3, dy * 2.3);
  });
  const end = (e) => { const p = ptr.get(e.pointerId); if (!p) return; ptr.delete(e.pointerId); up(p); };
  root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end);
  more.addEventListener('click', (e) => { const a = e.target.dataset.m; if (!a) return; fechaMais(); if (a === 'missoes') { $('#quests').classList.toggle('off'); return; } press(a); if (a !== 'chat') release(a); });
  const reset = () => { for (const p of ptr.values()) up(p); ptr.clear(); if (stick) unstick(); fechaMais(); };
  // a barra rápida tem de responder também com outro dedo no ecrã (o rato inventado só segue o primeiro dedo)
  $('#hotbar').addEventListener('pointerdown', (e) => { const s = e.target.closest('.slot'); if (s && !G.hud.panel) { e.preventDefault(); G.selectSlot(+s.dataset.i); } }, true);
  $('#quests').addEventListener('click', () => $('#quests').classList.toggle('big'));
  // mapa: dois dedos ampliam
  const mp = new Map(); let pinch = 0; const mw = $('#mapwrap'), dist = () => { const [p, q] = [...mp.values()]; return Math.hypot(p.x - q.x, p.y - q.y); };
  mw.addEventListener('pointerdown', (e) => { if (e.target.id !== 'mapcanvas') return; mp.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (mp.size === 2) pinch = dist(); if (mp.size > 1) e.stopPropagation(); }, true);
  mw.addEventListener('pointermove', (e) => { if (!mp.has(e.pointerId)) return; mp.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (!pinch) return; e.stopPropagation(); if (mp.size === 2) { const d = dist(); G.hud.mapZoom = Math.max(0.35, Math.min(14, G.hud.mapZoom * d / (pinch || 1))); pinch = d; G.hud.drawMap(); } }, true);
  const mend = (e) => { if (!mp.delete(e.pointerId)) return; if (pinch) e.stopPropagation(); if (!mp.size) pinch = 0; }; mw.addEventListener('pointerup', mend, true); mw.addEventListener('pointercancel', mend, true);
  let raf = 0, was = false, tipT = 0;
  const loop = () => {
    raf = requestAnimationFrame(loop); const on = !G.hud.blocking && !!G.scene; if (on !== was) { was = on; root.classList.toggle('on', on); if (!on) reset(); }
    const tip = $('#tip'); if (tip?.style.display === 'block') { if (!tipT) tipT = performance.now(); else if (performance.now() - tipT > 2600) { tip.style.display = 'none'; tipT = 0; } } else tipT = 0;
    if (!on) return; const d = G.items[G.held()?.id], place = d?.kind === 'place';
    b('por').classList.toggle('hide', !place && !G.build); b('recarregar').classList.toggle('hide', !(d?.kind === 'ranged' && !d.bow)); b('por').classList.toggle('hot', place && !G.build);
    const act = !!$('#aim span'); b('interagir').classList.toggle('hot', act);
  };
  loop();
  return () => { cancelAnimationFrame(raf); root.remove(); };
}
