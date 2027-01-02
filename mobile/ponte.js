// Faz no telemóvel o papel do electron/preload.cjs: a mesma window.rotbound, com o anfitrião num Web Worker
// e as coisas do sistema (jogos na rede, sair) pedidas à app Android.
import * as mundos from './mundos.js';
const A = window.RotboundAndroid || null;
let worker = null, sock = null, closed = null, lanned = null, paused = false, hidden = false;

// com a mesma forma de um WebSocket, para o client/net.js não notar a diferença
class LocalSocket {
  constructor() { this.readyState = 0; this.bufferedAmount = 0; sock = this; if (worker) worker.postMessage({ c: 'open' }); else setTimeout(() => this.onerror?.(), 0); }
  send(d) { if (this.readyState === 1) worker?.postMessage({ c: 'msg', d }); }
  close() { if (this.readyState === 3) return; this.readyState = 3; worker?.postMessage({ c: 'leave' }); this.onclose?.(); }
}
const json = (u) => fetch(u).then(r => r.json());
const slug = (n) => (n || 'mundo').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mundo';
const end = () => { worker?.terminate(); worker = null; const s = sock; sock = null; if (s && s.readyState !== 3) { s.readyState = 3; s.onclose?.(); } closed?.(); closed = null; lanned?.({ ok: false, error: 'O mundo fechou.' }); lanned = null; };
const sync = (save) => worker?.postMessage({ c: 'pause', on: paused || hidden, save });

const openLan = (o, say = true) => new Promise((ok) => { if (!worker) return ok({ ok: false, error: 'Não há nenhum mundo aberto.' }); lanned = ok; let f = ''; try { f = A.ficha(); } catch {} worker.postMessage({ c: 'lan', o: { password: o.password, maxPlayers: o.maxPlayers, say, hub: f && `ws://${location.host}/anfitriao?${f}` } }); });

window.rotbound = {
  mobile: true,
  socket: () => new LocalSocket(),
  async host(o) {
    try {
      await window.rotbound.stopHost(); paused = false;
      const all = await mundos.list(), names = new Set(all.map(m => m.file)); let file = o.file; const exists = !!file;
      if (!file) { file = slug(o.name); let i = 2; while (names.has(file)) file = slug(o.name) + '-' + i++; }
      const [items, recipes, structs] = await Promise.all([json('/shared/data/items.json'), json('/shared/data/recipes.json'), json('/estruturas.json')]);
      worker = new Worker('/anfitriao.js');
      await new Promise((ok, no) => {
        worker.onerror = (e) => no(new Error(e.message || 'O mundo não arrancou.'));
        worker.onmessage = ({ data: m }) => {
          if (m.c === 'msg') { if (sock?.readyState === 1) sock.onmessage?.({ data: m.d }); }
          else if (m.c === 'open') { if (sock) { sock.readyState = 1; sock.onopen?.(); } }
          else if (m.c === 'started') ok(); else if (m.c === 'lan') { lanned?.(m.r); lanned = null; } else if (m.c === 'error') no(new Error(m.e)); else if (m.c === 'closed') end();
        };
        worker.postMessage({ c: 'start', o: { ...o, file, exists, items, recipes, structs } });
      });
      const r = o.solo ? { ok: true } : await openLan(o, false); if (!r.ok) { await window.rotbound.stopHost(); return r; }
      return { ok: true, url: 'local:', port: r.port || 0, ips: r.ips || [] };
    } catch (e) { end(); return { ok: false, error: String(e.message || e) }; }
  },
  stopHost: () => new Promise((ok) => { if (!worker) return ok(true); const t = setTimeout(end, 15000); closed = () => { clearTimeout(t); ok(true); }; worker.postMessage({ c: 'stop' }); }),
  openLan: (o) => openLan(o),
  pause(on) { paused = on; sync(false); },
  saves: async () => (await mundos.list()).sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt))),
  deleteSave: (f) => mundos.del(f),
  lan: async () => { try { return A ? JSON.parse(A.jogos()) : []; } catch { return []; } },
  quit: () => A?.sair(),
};
// ao passar para segundo plano o mundo pára e fica gravado: o Android pode fechar a app sem avisar
document.addEventListener('visibilitychange', () => { hidden = document.hidden; sync(hidden); });
// botão de voltar do Android: faz de Esc, e no menu principal sai
window.rotboundVoltar = () => {
  const a = document.activeElement; if (a?.tagName === 'INPUT' && a.type !== 'range' && a.type !== 'checkbox') { a.blur(); return; }
  const m = document.getElementById('menu'); if (m?.style.display === 'block' && !m.querySelector('#back, .dialog')) return A?.sair();
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true }));
};
