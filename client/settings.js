// Configurações do jogador e teclas. Cada mudança é guardada logo e avisa quem estiver à escuta.
import { store } from './store.js';

export const DEFAULTS = {
  // jogo
  sens: 1, inverter: false, balanco: 1, tremor: 1, roda: 'barra', dano: true, dicas: true, bussola: true, minimapa: true, fps: false, escala: 1,
  // vídeo
  qualidade: 'media', sombras: 1, distancia: 52, resolucao: 1, antialias: true, erva: 1, fov: 75, brilho: 1,
};
// app de telemóvel (ver mobile/): controlos de toque e gráficos leves de origem
export const TOUCH = !!globalThis.rotbound?.mobile;
export const PRESETS = {
  baixa: { sombras: 0, distancia: 34, resolucao: 0.7, antialias: false, erva: 0 },
  media: { sombras: 1, distancia: 52, resolucao: 1, antialias: true, erva: 1 },
  alta: { sombras: 2, distancia: 64, resolucao: 1, antialias: true, erva: 2 },
};
if (TOUCH) Object.assign(DEFAULTS, { qualidade: 'baixa', ...PRESETS.baixa, balanco: 0.6, minimapa: true });
const subs = new Set();
export const settings = {
  get(k) { return store.get('cfg_' + k, DEFAULTS[k]); },
  set(k, v) { store.set('cfg_' + k, v); if (k in PRESETS.media) store.set('cfg_qualidade', Object.keys(PRESETS).find(p => Object.entries(PRESETS[p]).every(([a, b]) => this.get(a) === b)) || 'outra'); for (const f of subs) f(k); },
  preset(p) { for (const [k, v] of Object.entries(PRESETS[p])) store.set('cfg_' + k, v); store.set('cfg_qualidade', p); for (const f of subs) f('qualidade'); },
  reset(keys) { for (const k of keys) store.set('cfg_' + k, DEFAULTS[k]); for (const f of subs) f('*'); },
  on(f) { subs.add(f); return () => subs.delete(f); },
};

// ação → [nome, tecla de origem, grupo]
export const ACTIONS = {
  frente: ['Andar para a frente', 'KeyW', 'Movimento'], tras: ['Andar para trás', 'KeyS', 'Movimento'], esquerda: ['Andar para a esquerda', 'KeyA', 'Movimento'], direita: ['Andar para a direita', 'KeyD', 'Movimento'],
  correr: ['Correr', 'ShiftLeft', 'Movimento'], saltar: ['Saltar', 'Space', 'Movimento'], esquivar: ['Esquivar', 'KeyC', 'Movimento'],
  interagir: ['Interagir, apanhar, reanimar (manter)', 'KeyE', 'Ações'], recarregar: ['Recarregar', 'KeyR', 'Ações'], construir: ['Modo de construção', 'KeyB', 'Ações'], largar: ['Largar item', 'KeyQ', 'Ações'], grito: ['Grito de Guerra', 'KeyV', 'Ações'],
  inventario: ['Inventário e crafting', 'Tab', 'Janelas'], mapa: ['Mapa', 'KeyM', 'Janelas'], missoes: ['Mostrar ou esconder missões', 'KeyJ', 'Janelas'], afastar: ['Afastar o zoom', 'Minus', 'Janelas'], aproximar: ['Aproximar o zoom', 'Equal', 'Janelas'],
  chat: ['Escrever no chat', 'Enter', 'Companheiros'], falar: ['Falar (manter)', 'KeyF', 'Companheiros'], dar: ['Dar o item da mão', 'KeyG', 'Companheiros'], trocar: ['Trocar itens', 'KeyT', 'Companheiros'],
  ajuda: ['Gritar «Ajuda!»', 'KeyZ', 'Companheiros'], aqui: ['Gritar «Aqui!»', 'KeyX', 'Companheiros'], municao: ['Pedir munição', 'KeyN', 'Companheiros'],
};
export const keys = {
  code(a) { return (store.get('teclas', {}) || {})[a] || ACTIONS[a][1]; },
  action(code) { for (const a in ACTIONS) if (this.code(a) === code) return a; return { ArrowUp: 'frente', ArrowDown: 'tras', ArrowLeft: 'esquerda', ArrowRight: 'direita', ShiftRight: 'correr', NumpadAdd: 'aproximar', NumpadSubtract: 'afastar' }[code] || null; },
  // devolve a ação que ficou com a tecla antiga (troca), se houver
  bind(a, code) { const m = { ...(store.get('teclas', {}) || {}) }, old = this.code(a), other = Object.keys(ACTIONS).find(b => b !== a && this.code(b) === code); m[a] = code; if (other) m[other] = old; store.set('teclas', m); for (const f of subs) f('teclas'); return other || null; },
  reset() { store.set('teclas', {}); for (const f of subs) f('teclas'); },
  label(a) { return TOUCH ? TOUCH_LABEL[a] || ACTIONS[a][0] : codeLabel(this.code(a)); },
};
const TOUCH_LABEL = { interagir: 'Mão', saltar: 'Saltar', inventario: 'Mochila', mapa: 'Mapa', construir: 'Construir', recarregar: 'Recarregar', missoes: 'Missões', esquivar: 'Esquivar', largar: 'Largar' };
let layout = null; globalThis.navigator?.keyboard?.getLayoutMap?.().then(m => { layout = m; }).catch(() => {});
export function codeLabel(c) {
  const n = { Space: 'Espaço', ShiftLeft: 'Shift', ShiftRight: 'Shift dir.', ControlLeft: 'Ctrl', ControlRight: 'Ctrl dir.', AltLeft: 'Alt', AltRight: 'AltGr', Enter: 'Enter', Tab: 'Tab', Backspace: 'Apagar', CapsLock: 'Caps', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' }[c]; if (n) return n;
  const l = layout?.get(c); if (l) return l.toUpperCase(); return { Minus: '−', Equal: '+' }[c] || c.replace(/^(Key|Digit)/, '').replace('Numpad', 'Num ');
}
