// Sons sintetizados com WebAudio (sem ficheiros). Cada tipo de zombie tem o seu som.
let ctx = null, master = null, noiseBuf = null, muffle = null, sfx = null, reverb = null, wet = null, musicG = null, ambG = null;
export let volume = 0.6;
export function setVolume(v) { volume = v; if (master) master.gain.value = v; }
function init() {
  if (ctx) return;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = volume; muffle = ctx.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = 20000; master.connect(muffle).connect(ctx.destination);
    // cadeia: efeitos → compressor (os tiros não rebentam o som) + reverberação; música e ambiente à parte
    sfx = ctx.createDynamicsCompressor(); sfx.threshold.value = -14; sfx.ratio.value = 5; sfx.attack.value = 0.002; sfx.release.value = 0.15; sfx.connect(master);
    reverb = ctx.createConvolver(); const len = ctx.sampleRate * 1.8 | 0, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const x = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { lp += ((Math.random() * 2 - 1) - lp) * 0.35; x[i] = lp * Math.pow(1 - i / len, 3); } }
    reverb.buffer = ir; wet = ctx.createGain(); wet.gain.value = 0.12; sfx.connect(wet).connect(reverb).connect(master);
    musicG = ctx.createGain(); musicG.gain.value = musicVol * 0.5; musicG.connect(master);
    const mr = ctx.createGain(); mr.gain.value = 0.7; musicG.connect(mr).connect(reverb);
    ambG = ctx.createGain(); ambG.gain.value = 1; ambG.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    startWind(); setInterval(ambient, 250);
  } catch { ctx = null; }
}
export function unlock() { init(); if (ctx && ctx.state === 'suspended') ctx.resume(); }

function env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
function tone(type, f0, f1, dur, vol, pan = 0, delay = 0) {
  const t = ctx.currentTime + delay; const o = ctx.createOscillator(); const g = ctx.createGain(); const p = ctx.createStereoPanner();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  env(g, t, 0.005, vol, dur); p.pan.value = pan; o.connect(g).connect(p).connect(sfx); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, vol, freq = 1200, q = 1, pan = 0, type = 'lowpass', delay = 0) {
  const t = ctx.currentTime + delay; const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); const p = ctx.createStereoPanner(); p.pan.value = pan;
  env(g, t, 0.003, vol, dur); s.connect(f).connect(g).connect(p).connect(sfx); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}
function groan(f, dur, vol, pan, rough = 30) {
  const t = ctx.currentTime; const o = ctx.createOscillator(); const lfo = ctx.createOscillator(); const lg = ctx.createGain();
  const g = ctx.createGain(); const p = ctx.createStereoPanner(); const fl = ctx.createBiquadFilter();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 0.7, t + dur);
  lfo.frequency.value = rough; lg.gain.value = f * 0.15; lfo.connect(lg).connect(o.frequency);
  fl.type = 'lowpass'; fl.frequency.value = f * 4; p.pan.value = pan;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  o.connect(fl).connect(g).connect(p).connect(sfx); o.start(t); lfo.start(t); o.stop(t + dur); lfo.stop(t + dur);
}

const SOUNDS = {
  swing: (v, p) => { noise(0.09, 0.14 * v, 1900 + Math.random() * 900, 1.2, p, 'bandpass'); noise(0.06, 0.05 * v, 5000, 1, p, 'highpass', 0.02); },
  step_erva: (v, p) => { noise(0.05, 0.05 * v, 2600 + Math.random() * 900, 0.8, p, 'bandpass'); noise(0.04, 0.03 * v, 500, 1, p, 'lowpass', 0.03); },
  step_pedra: (v, p) => { noise(0.03, 0.07 * v, 1500 + Math.random() * 500, 2, p, 'bandpass'); tone('sine', 150 + Math.random() * 30, 80, 0.04, 0.04 * v, p); },
  step_madeira: (v, p) => { tone('triangle', 130 + Math.random() * 40, 70, 0.07, 0.07 * v, p); noise(0.03, 0.03 * v, 900, 1, p); },
  step_agua: (v, p) => { noise(0.16, 0.09 * v, 900 + Math.random() * 500, 2.5, p, 'bandpass'); tone('sine', 420, 760 + Math.random() * 300, 0.08, 0.02 * v, p, 0.05); },
  step_lama: (v, p) => { noise(0.1, 0.08 * v, 420, 2, p); tone('sine', 200, 90, 0.08, 0.03 * v, p, 0.03); },
  thunder: (v, p) => { noise(0.35, 0.5 * v, 2400, 0.5, p, 'lowpass'); noise(2.6, 0.55 * v, 130, 0.5, p, 'lowpass', 0.05); noise(1.8, 0.35 * v, 90, 0.5, p, 'lowpass', 0.9); },
  plane: (v, p) => { for (let i = 0; i < 4; i++) { tone('sawtooth', 78 + i * 3, 62 + i * 2, 7, 0.035 * v, p, i * 0.2); } noise(7, 0.08 * v, 240, 0.7, p, 'lowpass'); },
  bell: (v, p) => { for (const [f, d] of [[1046, 0], [1318, 0.22], [1046, 0.5]]) tone('sine', f, f * 0.995, 0.9, 0.1 * v, p, d); },
  radio: (v, p) => { for (let i = 0; i < 9; i++) noise(0.05 + Math.random() * 0.12, 0.12 * v, 1400 + Math.random() * 1600, 3, p, 'bandpass', i * 0.16); tone('square', 620, 620, 0.12, 0.03 * v, p, 1.5); },
  meteor: (v, p) => { noise(3.6, 0.22 * v, 700, 0.6, p, 'bandpass'); tone('sine', 900, 90, 3.6, 0.08 * v, p); },
  thud: (v, p) => { noise(0.3, 0.5 * v, 180, 0.8, p, 'lowpass'); tone('sine', 90, 40, 0.3, 0.3 * v, p); },
  hiss: (v, p) => noise(1.1, 0.16 * v, 4200, 0.7, p, 'highpass'),
  dig: (v, p) => { noise(0.16, 0.3 * v, 700, 0.8, p, 'lowpass'); noise(0.1, 0.12 * v, 2200, 1, p, 'bandpass', 0.05); },
  plant: (v, p) => noise(0.12, 0.2 * v, 900, 0.8, p, 'lowpass'),
  water: (v, p) => { noise(0.6, 0.14 * v, 2600, 0.9, p, 'bandpass'); for (let i = 0; i < 4; i++) tone('sine', 700 + Math.random() * 500, 1100, 0.06, 0.03 * v, p, i * 0.1); },
  cardoor: (v, p) => { noise(0.07, 0.3 * v, 500, 0.8, p, 'lowpass'); tone('sine', 120, 60, 0.12, 0.22 * v, p); },
  carstart: (v, p) => { for (let i = 0; i < 5; i++) tone('sawtooth', 62, 48, 0.1, 0.09 * v, p, 0.1 + i * 0.13); tone('sawtooth', 50, 96, 0.5, 0.12 * v, p, 0.78); noise(0.5, 0.1 * v, 300, 0.8, p, 'lowpass', 0.78); },
  crash: (v, p) => { noise(0.45, 0.55 * v, 900, 0.6, p, 'lowpass'); noise(0.3, 0.2 * v, 3800, 1.5, p, 'bandpass', 0.03); tone('sine', 95, 38, 0.3, 0.35 * v, p); for (let i = 0; i < 4; i++) tone('triangle', 1400 + Math.random() * 1600, 700, 0.07, 0.04 * v, p, 0.08 + i * 0.06); },
  runover: (v, p) => { noise(0.16, 0.5 * v, 380, 0.8, p, 'lowpass'); tone('sine', 85, 42, 0.18, 0.35 * v, p); },
  horn: (v, p) => { for (const f of [370, 466]) tone('sawtooth', f, f * 0.995, 0.5, 0.11 * v, p); },
  bark: (v, p) => { for (const d of [0, 0.2]) { tone('sawtooth', 420, 170, 0.1, 0.16 * v, p, d); noise(0.08, 0.16 * v, 900, 1.2, p, 'bandpass', d); } },
  growl: (v, p) => { for (let i = 0; i < 7; i++) tone('sawtooth', 84 + Math.random() * 16, 70, 0.09, 0.07 * v, p, i * 0.08); noise(0.6, 0.06 * v, 260, 2, p, 'bandpass'); },
  whine: (v, p) => { tone('sine', 900, 620, 0.35, 0.09 * v, p); tone('sine', 820, 520, 0.45, 0.08 * v, p, 0.42); },
  cluck: (v, p) => { for (const d of [0, 0.12, 0.26]) tone('square', 620, d > 0.2 ? 900 : 480, d > 0.2 ? 0.16 : 0.06, 0.035 * v, p, d); },
  heart: (v, p) => { tone('sine', 660, 880, 0.14, 0.08 * v, p); tone('sine', 880, 1100, 0.18, 0.07 * v, p, 0.12); },
  splash: (v, p) => { noise(0.5, 0.3 * v, 1400, 0.8, p, 'bandpass'); noise(0.9, 0.16 * v, 500, 0.7, p, 'lowpass', 0.08); for (let i = 0; i < 5; i++) tone('sine', 400 + Math.random() * 500, 900, 0.07, 0.04 * v, p, 0.2 + i * 0.07); },
  bubbles: (v, p) => { for (let i = 0; i < 6; i++) { const f = 260 + Math.random() * 500; tone('sine', f, f * 1.8, 0.07, 0.08 * v, p, i * 0.06 + Math.random() * 0.03); } },
  cast: (v, p) => { noise(0.25, 0.1 * v, 3200, 2, p, 'bandpass'); tone('sine', 500, 800, 0.08, 0.06 * v, p, 0.45); noise(0.12, 0.08 * v, 900, 1, p, 'bandpass', 0.45); },
  reel: (v, p) => { for (let i = 0; i < 7; i++) tone('square', 1500, 1300, 0.012, 0.04 * v, p, i * 0.045); },
  bite_fish: (v, p) => { for (let i = 0; i < 2; i++) { tone('sine', 320, 720, 0.1, 0.16 * v, p, i * 0.16); noise(0.12, 0.16 * v, 1000, 1.5, p, 'bandpass', i * 0.16); } tone('triangle', 990, 990, 0.12, 0.1 * v, p, 0.05); },
  lamp: (v, p) => { tone('triangle', 392, 392, 0.5, 0.12 * v, p); tone('sine', 784, 784, 0.7, 0.08 * v, p, 0.04); },
  wrong: (v, p) => { tone('sawtooth', 140, 90, 0.5, 0.12 * v, p); tone('sawtooth', 149, 84, 0.5, 0.1 * v, p); },
  solved: (v) => { [294, 370, 440, 587, 740].forEach((f, i) => tone('triangle', f, f, 0.7, 0.13 * v, 0, i * 0.14)); noise(1.6, 0.35 * v, 150, 0.7, 0, 'lowpass', 0.5); },
  push: (v, p) => noise(0.55, 0.4 * v, 220, 1.2, p),
  zap: (v, p) => { for (let i = 0; i < 4; i++) tone('sawtooth', 1200 + Math.random() * 900, 300, 0.03, 0.07 * v, p, i * 0.03); },
  groan_afogado: (v, p) => { groan(80, 1, 0.08 * v, p, 16); for (let i = 0; i < 4; i++) tone('sine', 200 + Math.random() * 300, 620, 0.07, 0.05 * v, p, 0.2 + i * 0.12); },
  passage: () => { for (let i = 0; i < 5; i++) { noise(0.06, 0.16, 800, 2, 0, 'bandpass', i * 0.13); tone('triangle', 170 - i * 9, 90, 0.07, 0.1, 0, i * 0.13); } noise(1.2, 0.1, 200, 0.7, 0, 'lowpass', 0.2); },
  trade: () => { tone('triangle', 660, 660, 0.09, 0.1); tone('triangle', 880, 880, 0.09, 0.1, 0, 0.09); tone('triangle', 1320, 1320, 0.2, 0.09, 0, 0.18); },
  groan_rastejante: (v, p) => { for (let i = 0; i < 5; i++) noise(0.025, 0.1 * v, 3200 + Math.random() * 1500, 6, p, 'bandpass', i * 0.05 + Math.random() * 0.02); groan(260, 0.4, 0.04 * v, p, 50); },
  hit: (v, p) => { noise(0.07, 0.25 * v, 800, 1, p); tone('square', 180, 60, 0.06, 0.08 * v, p); },
  crit: (v, p) => { noise(0.1, 0.3 * v, 1200, 1, p); tone('square', 400, 90, 0.1, 0.12 * v, p); },
  shot_pistola: (v, p) => { noise(0.02, 0.5 * v, 6000, 0.7, p, 'highpass'); tone('sine', 150, 45, 0.12, 0.35 * v, p); noise(0.5, 0.06 * v, 700, 0.5, p, 'lowpass', 0.06); noise(0.15, 0.5 * v, 3000, 0.7, p); tone('square', 220, 50, 0.08, 0.15 * v, p); },
  shot_cacadeira: (v, p) => { noise(0.03, 0.6 * v, 5000, 0.7, p, 'highpass'); tone('sine', 110, 32, 0.25, 0.5 * v, p); noise(0.8, 0.1 * v, 500, 0.5, p, 'lowpass', 0.08); tone('square', 700, 500, 0.03, 0.05 * v, p, 0.45); noise(0.35, 0.7 * v, 1500, 0.6, p); tone('sawtooth', 120, 30, 0.2, 0.2 * v, p); },
  shot_espingarda: (v, p) => { noise(0.015, 0.4 * v, 6500, 0.7, p, 'highpass'); tone('sine', 140, 50, 0.08, 0.28 * v, p); noise(0.09, 0.4 * v, 3500, 0.7, p); tone('square', 260, 70, 0.05, 0.1 * v, p); },
  shot_torre: (v, p) => { noise(0.08, 0.3 * v, 4000, 0.8, p); },
  shot_arco: (v, p) => { tone('triangle', 500, 200, 0.12, 0.12 * v, p); noise(0.1, 0.08 * v, 4000, 2, p, 'bandpass'); },
  boom: (v, p) => { tone('sine', 60, 22, 1.3, 0.6 * v, p); noise(1.8, 0.25 * v, 180, 0.5, p, 'lowpass', 0.1); for (let i = 0; i < 6; i++) noise(0.04, 0.08 * v, 1800, 2, p, 'bandpass', 0.3 + Math.random() * 0.7); noise(0.9, 0.9 * v, 400, 0.5, p); tone('sine', 90, 25, 0.7, 0.5 * v, p); },
  break: (v, p) => { noise(0.25, 0.35 * v, 900, 0.8, p); tone('square', 140, 50, 0.15, 0.1 * v, p); },
  chip: (v, p) => { noise(0.05, 0.14 * v, 1500 + Math.random() * 700, 2, p, 'bandpass'); tone('triangle', 260 + Math.random() * 60, 120, 0.05, 0.08 * v, p); },
  bite: (v, p) => { noise(0.12, 0.35 * v, 600, 2, p); tone('sawtooth', 200, 90, 0.1, 0.1 * v, p); },
  hurt: () => { tone('sawtooth', 180, 80, 0.2, 0.18); noise(0.15, 0.2, 500); },
  place: (v, p) => { tone('square', 140, 90, 0.07, 0.1 * v, p); noise(0.06, 0.1 * v, 700, 1, p); },
  craft: () => { tone('triangle', 520, 520, 0.08, 0.1); tone('triangle', 780, 780, 0.1, 0.1, 0, 0.08); },
  pickup: () => tone('triangle', 660, 990, 0.08, 0.08),
  eat: () => { noise(0.08, 0.12, 900, 3, 0, 'bandpass'); noise(0.08, 0.12, 900, 3, 0, 'bandpass', 0.12); },
  click: (v, p) => tone('square', 1800, 1800, 0.02, 0.08 * v, p),
  reload: (v, p) => { tone('square', 900, 600, 0.04, 0.08 * v, p); tone('square', 700, 1100, 0.05, 0.08 * v, p, 0.25); },
  spit: (v, p) => { noise(0.2, 0.25 * v, 1400, 4, p, 'bandpass'); },
  acid: (v, p) => noise(0.25, 0.2 * v, 3000, 1, p, 'highpass'),
  fire: (v, p) => noise(0.8, 0.3 * v, 700, 0.6, p),
  door: (v, p) => tone('sawtooth', 90, 140, 0.15, 0.08 * v, p),
  dodge: () => noise(0.12, 0.1, 1800, 1, 0, 'bandpass'),
  jump: (v, p) => noise(0.09, 0.07 * v, 900, 1, p, 'bandpass'),
  repair: (v, p) => { tone('square', 900, 700, 0.05, 0.1 * v, p); },
  alarm: () => { for (let i = 0; i < 3; i++) tone('triangle', 440, 330, 0.35, 0.14, 0, i * 0.45); },
  horde: () => groan(70, 1.6, 0.12, 0, 9),
  roar: () => { groan(55, 2.0, 0.3, 0, 14); noise(1.5, 0.15, 300); },
  shout: () => { tone('sawtooth', 220, 330, 0.4, 0.12); },
  victory: () => { [523, 659, 784, 1046].forEach((f, i) => tone('triangle', f, f, 0.4, 0.15, 0, i * 0.18)); },
  die: (v, p) => groan(90, 0.6, 0.12 * v, p, 20),
  groan_errante: (v, p) => groan(95 + Math.random() * 25, 1.1, 0.07 * v, p, 7),
  groan_corredor: (v, p) => groan(220 + Math.random() * 40, 0.45, 0.07 * v, p, 40),
  groan_brutamontes: (v, p) => groan(48, 1.4, 0.14 * v, p, 6),
  groan_cuspidor: (v, p) => { groan(140, 0.7, 0.06 * v, p, 25); noise(0.3, 0.05 * v, 2000, 3, p, 'bandpass'); },
  groan_explosivo: (v, p) => { groan(120, 0.6, 0.06 * v, p, 60); tone('sine', 900, 900, 0.05, 0.04 * v, p); },
  groan_escavador: (v, p) => { noise(0.6, 0.08 * v, 300, 1, p); groan(80, 0.6, 0.05 * v, p, 12); },
  groan_rei: (v, p) => groan(40, 2.2, 0.25 * v, p, 5),
};
export function play(name, vol = 1, pan = 0) {
  if (!ctx || !SOUNDS[name] || volume <= 0) return;
  try { SOUNDS[name](vol, Math.max(-1, Math.min(1, pan))); } catch {}
}

// ======================= Ambiente e música =======================
// A música é composta enquanto se joga: acordes lentos e notas soltas numa escala que depende do momento.
export let musicVol = 0.5;
export function setMusic(v) { musicVol = v; if (musicG) musicG.gain.setTargetAtTime(v * 0.5, ctx.currentTime, 0.2); }
const MOODS = {
  menu: { root: 45, scale: [0, 2, 3, 7, 8], chords: [[0, 7, 15], [-4, 3, 12], [-2, 5, 14], [-5, 7, 11]], beat: 7, notes: 0.5, wind: 0.03, cut: 900 },
  dia: { root: 50, scale: [0, 2, 4, 7, 9], chords: [[0, 7, 16], [-3, 4, 12], [5, 9, 12], [-5, 2, 11]], beat: 8, notes: 0.65, wind: 0.012, cut: 1400 },
  noite: { root: 43, scale: [0, 2, 3, 7, 8], chords: [[0, 7, 12], [-4, 3, 8], [1, 8, 13], [-2, 5, 10]], beat: 7, notes: 0.3, wind: 0.028, cut: 600, pulse: 0.05 },
  sangue: { root: 40, scale: [0, 1, 3, 6, 7], chords: [[0, 6, 12], [1, 7, 13], [0, 6, 15], [-1, 5, 12]], beat: 5, notes: 0.35, wind: 0.04, cut: 800, pulse: 0.12 },
  agua: { root: 41, scale: [0, 2, 5, 7, 9], chords: [[0, 7, 14], [-3, 4, 11], [-5, 2, 9], [-1, 7, 12]], beat: 10, notes: 0.45, wind: 0.05, cut: 500 },
  caverna: { root: 38, scale: [0, 2, 3, 7, 10], chords: [[0, 7], [-2, 5], [0, 8], [-4, 3]], beat: 10, notes: 0.35, wind: 0.02, cut: 420 },
};
let rainG = null, rainF = null;
export function setRain(v, inside) { if (!rainG) return; rainG.gain.setTargetAtTime(v * (inside ? 0.05 : 0.085), ctx.currentTime, 1.2); rainF.frequency.setTargetAtTime(inside ? 900 : 5200, ctx.currentTime, 0.3); }
// motor do carro mais perto: rot 0..1, vol 0..1
let eng = null;
export function setEngine(vol, rot, pan = 0) {
  if (!ctx) return; const t = ctx.currentTime; if (!eng) { if (!vol) return; const a = ctx.createOscillator(), b = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner(); a.type = 'sawtooth'; b.type = 'square'; f.type = 'lowpass'; f.Q.value = 1.5; g.gain.value = 0; a.connect(f); b.connect(f); f.connect(g).connect(p).connect(sfx); a.start(); b.start(); eng = { a, b, f, g, p }; }
  const gear = rot < 0.33 ? rot * 3 : rot < 0.66 ? 0.35 + (rot - 0.33) * 2 : 0.5 + (rot - 0.66) * 1.5, hz = 38 + gear * 62; eng.a.frequency.setTargetAtTime(hz, t, 0.06); eng.b.frequency.setTargetAtTime(hz * 0.502, t, 0.06); eng.f.frequency.setTargetAtTime(240 + rot * 900, t, 0.08); eng.g.gain.setTargetAtTime(vol * (0.05 + rot * 0.05), t, 0.08); eng.p.pan.setTargetAtTime(pan, t, 0.08);
}
let mood = 'menu', wind = null, nextBar = 0, bar = 0, nextPulse = 0;
export function setMood(m) {
  if (m === mood || !MOODS[m]) return; mood = m;
  if (!ctx) return;
  nextBar = Math.min(nextBar, ctx.currentTime + 2.5);
  wet.gain.setTargetAtTime(m === 'caverna' ? 0.55 : m === 'agua' ? 0.4 : 0.12, ctx.currentTime, 0.5); muffle.frequency.setTargetAtTime(m === 'agua' ? 850 : 20000, ctx.currentTime, 0.15);
}
const hz = (n) => 440 * Math.pow(2, (n - 69) / 12);
function startWind() {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 320; f.Q.value = 0.8; const g = ctx.createGain(); g.gain.value = 0;
  const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 0.09; lg.gain.value = 140; l.connect(lg).connect(f.frequency); l.start();
  s.connect(f).connect(g).connect(ambG); s.start(); wind = g;
  const r = ctx.createBufferSource(); r.buffer = noiseBuf; r.loop = true; r.playbackRate.value = 0.8; rainF = ctx.createBiquadFilter(); rainF.type = 'lowpass'; rainF.frequency.value = 5200; const h = ctx.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = 350; rainG = ctx.createGain(); rainG.gain.value = 0; r.connect(rainF).connect(h).connect(rainG).connect(ambG); r.start();
}
function note(type, n, t, a, hold, rel, vol, cut, pan = 0) {
  const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter(), p = ctx.createStereoPanner();
  o.type = type; o.frequency.value = hz(n); o.detune.value = Math.random() * 10 - 5; f.type = 'lowpass'; f.frequency.value = cut; p.pan.value = pan;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.setValueAtTime(vol, t + a + hold); g.gain.linearRampToValueAtTime(0, t + a + hold + rel);
  o.connect(f).connect(g).connect(p).connect(musicG); o.start(t); o.stop(t + a + hold + rel + 0.05);
}
function ambient() {
  if (!ctx || ctx.state !== 'running') return;
  const M = MOODS[mood], now = ctx.currentTime, r = Math.random;
  wind.gain.setTargetAtTime(M.wind * (0.7 + 0.5 * Math.sin(now / 7)), now, 1);
  if (musicVol > 0) {
    if (now > nextBar - 0.3) {
      const t = Math.max(now + 0.05, nextBar), ch = M.chords[bar++ % M.chords.length];
      for (const c of ch) { note('sawtooth', M.root + c, t, M.beat * 0.4, M.beat * 0.25, M.beat * 0.6, 0.045, M.cut, r() * 0.8 - 0.4); note('sine', M.root + c, t, M.beat * 0.3, M.beat * 0.3, M.beat * 0.6, 0.06, 2000); }
      note('sine', M.root + ch[0] - 12, t, 1, M.beat * 0.5, 2, 0.11, 400);
      for (let i = 0; i < 6; i++) if (r() < M.notes) { const n = M.root + 24 + M.scale[r() * M.scale.length | 0] + (r() < 0.25 ? 12 : 0); note('triangle', n, t + i * M.beat / 6 + r() * 0.1, 0.01, 0.05, 1.6, 0.07, 2600, r() * 1.2 - 0.6); }
      nextBar = t + M.beat;
    }
    if (M.pulse && now > nextPulse) { const gap = mood === 'sangue' ? 1.1 : 2.2; note('sine', 31, now + 0.03, 0.01, 0.05, 0.3, M.pulse * 2, 300); note('sine', 29, now + 0.27, 0.01, 0.05, 0.25, M.pulse * 1.4, 300); nextPulse = now + gap; }
  }
  const v = 0.5 + r() * 0.5, pan = r() * 1.6 - 0.8;
  if (mood === 'dia' && r() < 0.05) { const b = 2200 + r() * 1600, n = 2 + (r() * 4 | 0); for (let i = 0; i < n; i++) tone('sine', b * (1 + r() * 0.2), b * (0.85 + r() * 0.4), 0.07, 0.018 * v, pan, i * 0.11); }
  if ((mood === 'noite' || mood === 'menu') && r() < 0.14) { const b = 4100 + r() * 300; for (let i = 0; i < 3; i++) tone('sine', b, b, 0.03, 0.01 * v, pan, i * 0.055); }
  if (mood === 'noite' && r() < 0.006) { tone('sine', 420, 390, 0.35, 0.03 * v, pan); tone('sine', 390, 340, 0.6, 0.03 * v, pan, 0.45); } // coruja
  if (mood === 'agua' && r() < 0.12) SOUNDS.bubbles(0.35 * v, pan);
  if (mood === 'caverna' && r() < 0.09) { const b = 900 + r() * 900; tone('sine', b, b * 1.5, 0.05, 0.05 * v, pan); }
  if (mood === 'caverna' && r() < 0.01) noise(1.4, 0.06 * v, 160, 0.8, pan);
}
