// Chat de voz. O microfone é reduzido a 16 kHz mono e comprimido em ADPCM (4 bits por amostra, ~64 kbit/s);
// o anfitrião reencaminha os pacotes pela mesma ligação do jogo, por isso funciona em LAN e pela internet
// sem servidores de terceiros. Cada pacote leva o estado do codificador: perder um não estraga os seguintes.
import { store } from './store.js';
const RATE = 16000, FRAME = 640; // 40 ms
const STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const IDX = [-1, -1, -1, -1, 2, 4, 6, 8];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
function advance(st, code) {
  const s = STEP[st.i]; let d = s >> 3; if (code & 4) d += s; if (code & 2) d += s >> 1; if (code & 1) d += s >> 2;
  st.p = clamp(st.p + (code & 8 ? -d : d), -32768, 32767); st.i = clamp(st.i + IDX[code & 7], 0, 88); return st.p;
}
export function encode(pcm, st) { // Float32 → bytes
  const out = new Uint8Array(pcm.length >> 1);
  for (let k = 0; k < pcm.length; k++) {
    let diff = clamp(pcm[k] * 32767 | 0, -32768, 32767) - st.p, code = 0; const s = STEP[st.i];
    if (diff < 0) { code = 8; diff = -diff; }
    if (diff >= s) { code |= 4; diff -= s; } if (diff >= s >> 1) { code |= 2; diff -= s >> 1; } if (diff >= s >> 2) code |= 1;
    advance(st, code); out[k >> 1] |= k & 1 ? code << 4 : code;
  }
  return out;
}
export function decode(bytes, st) {
  const out = new Float32Array(bytes.length * 2);
  for (let k = 0; k < out.length; k++) out[k] = advance(st, k & 1 ? bytes[k >> 1] >> 4 : bytes[k >> 1] & 15) / 32768;
  return out;
}
const WORKLET = `registerProcessor('rb-mic', class extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(${FRAME}); this.n = 0; this.acc = 0; this.sum = 0; this.cnt = 0; }
  process(inputs) { const x = inputs[0][0]; if (!x) return true; const r = ${RATE} / sampleRate;
    for (let i = 0; i < x.length; i++) { this.sum += x[i]; this.cnt++; this.acc += r;
      if (this.acc >= 1) { this.acc -= 1; this.buf[this.n++] = this.sum / this.cnt; this.sum = 0; this.cnt = 0; if (this.n === ${FRAME}) { this.port.postMessage(this.buf.slice()); this.n = 0; } } }
    return true; } });`;

export class Voice {
  // mode: 'ptt' (premir F), 'open' (sempre ligado, com corte do silêncio) ou 'off'
  constructor(send, notify) {
    this.send = send; this.notify = notify; this.mode = store.get('voz', 'ptt'); this.vol = store.get('vozvol', 1);
    this.key = false; this.st = { p: 0, i: 0 }; this.tail = 0; this.speakers = new Map(); this.sending = 0; this.stream = null;
    if (this.mode === 'open') this.startMic();
  }
  setMode(m) { this.mode = m; store.set('voz', m); if (m === 'off') this.stopMic(); else if (m === 'open') this.startMic(); }
  setVol(v) { this.vol = v; store.set('vozvol', v); if (this.out) this.out.gain.value = v; }
  press(on) { this.key = on; if (on && this.mode === 'ptt') this.startMic(); }
  audio() {
    if (!this.ctx) { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); this.out = this.ctx.createGain(); this.out.gain.value = this.vol; this.out.connect(this.ctx.destination); }
    if (this.ctx.state === 'suspended') this.ctx.resume(); return this.ctx;
  }
  async startMic() {
    if (this.stream || this.starting || this.dead) return;
    if (!navigator.mediaDevices?.getUserMedia) { if (!this.warned) { this.warned = true; this.notify('No navegador só podes ouvir. Para falar, usa a app do jogo.'); } return; }
    this.starting = true;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (this.dead || this.mode === 'off') { s.getTracks().forEach(t => t.stop()); return; }
      const ctx = this.audio(); const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
      await ctx.audioWorklet.addModule(url); URL.revokeObjectURL(url);
      this.stream = s; this.src = ctx.createMediaStreamSource(s); this.node = new AudioWorkletNode(ctx, 'rb-mic', { numberOfOutputs: 0 });
      this.node.port.onmessage = (e) => this.onFrame(e.data); this.src.connect(this.node);
      if (this.dead) this.stopMic();
    } catch (e) { this.notify(e.name === 'NotAllowedError' ? 'O microfone não tem autorização. Vê as definições de privacidade do Windows.' : 'Não foi possível usar o microfone.'); }
    finally { this.starting = false; }
  }
  stopMic() { try { this.src?.disconnect(); this.node?.disconnect(); } catch {} this.stream?.getTracks().forEach(t => t.stop()); this.stream = this.src = this.node = null; }
  onFrame(pcm) {
    let on = this.mode === 'ptt' && this.key;
    if (this.mode === 'open') { let e = 0; for (const v of pcm) e += v * v; if (Math.sqrt(e / pcm.length) > 0.012) this.tail = 8; on = this.tail-- > 0; }
    if (!on) return;
    const buf = new Uint8Array(8 + FRAME / 2), dv = new DataView(buf.buffer);
    buf[0] = 4; dv.setInt16(1, this.st.p, true); buf[3] = this.st.i;
    buf.set(encode(pcm, this.st), 8); this.sending = performance.now(); this.send(buf);
  }
  // pacote do anfitrião: [4][id u32][preditor i16][índice u8][4 livres][dados]
  receive(buf) {
    const dv = new DataView(buf); if (buf.byteLength < 14 || this.mode === 'off') return;
    const id = dv.getUint32(1, true); const pcm = decode(new Uint8Array(buf, 12), { p: dv.getInt16(5, true), i: Math.min(88, dv.getUint8(7)) });
    let s = this.speakers.get(id); if (!s) { s = { next: 0, at: 0 }; this.speakers.set(id, s); }
    s.at = performance.now();
    const ctx = this.audio(); if (ctx.state !== 'running') return;
    const now = ctx.currentTime; if (s.next < now + 0.02) s.next = now + 0.1; else if (s.next > now + 0.6) return; // atraso a mais: salta
    const b = ctx.createBuffer(1, pcm.length, RATE); b.copyToChannel(pcm, 0);
    const n = ctx.createBufferSource(); n.buffer = b; n.connect(this.out); n.start(s.next); s.next += b.duration;
  }
  talking(id) { const s = this.speakers.get(id); return !!s && performance.now() - s.at < 250; }
  get me() { return performance.now() - this.sending < 250; }
  destroy() { this.dead = true; this.stopMic(); try { this.ctx?.close(); } catch {} }
}
