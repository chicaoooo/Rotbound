// Fundo dos menus: um acampamento em 3D, à noite, com mortos-vivos a aproximar-se da fogueira.
import * as THREE from '/lib/three/three.module.js';
import { Boxes, human, zombie, patch, lambert, U } from './view3d.js';
import { MOLDS, TREES, DEAD, DECO, STRIDE } from './models.js';
import { O, hash2 } from '../shared/constants.js';

let S = null;
function build() {
  const cv = document.createElement('canvas'); cv.id = 'menubg';
  const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true }); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.setPixelRatio(Math.min(1.25, devicePixelRatio || 1));
  const sc = new THREE.Scene(); sc.background = new THREE.Color(0x0a1016); sc.fog = new THREE.Fog(0x0a1016, 7, 26);
  const cam = new THREE.PerspectiveCamera(46, 1, 0.1, 60);
  const list = [], put = (m, x, z, a = 0, s = 1) => list.push([m, x, z, a, s]);
  put(MOLDS[O.FOGUEIRA][0], 0, 0); put(MOLDS[O.TENDA][0], -2.6, -2.2, 0.5, 1.5); put(MOLDS[O.CAIXOTE][0], 2, -1.6, 0.3); put(MOLDS[O.CAIXOTE][0], 2.7, -0.9, 1); put(MOLDS[O.CARRO][0], 4.4, -4.2, 0.8, 1.4); put(MOLDS[O.BAU][0], -1.6, -1, 0.9); for (let i = 0; i < 5; i++) put(MOLDS[O.SACOS][0], 3.8 + Math.sin(i * 0.25) * 0.5, 0.2 + i * 0.96, 1.57); put(MOLDS[O.TOCHA][0], 3.5, -2);
  for (let i = 0; i < 90; i++) { const a = hash2(i, 1, 5) * 6.28, d = 6.5 + hash2(i, 2, 5) * 15, x = Math.cos(a) * d, z = Math.sin(a) * d; if (z > 2 && Math.abs(x) < 7) continue; put(hash2(i, 3, 5) < 0.2 ? DEAD[i & 1] : TREES[(hash2(i, 4, 5) * 3) | 0], x, z, i, 0.95 + hash2(i, 5, 5) * 0.5); }
  for (let i = 0; i < 260; i++) { const a = hash2(i, 7, 5) * 6.28, d = 1.4 + Math.sqrt(hash2(i, 8, 5)) * 12; put(i % 9 ? DECO.grass[1] : MOLDS[O.ERVA_ALTA][0], Math.cos(a) * d, Math.sin(a) * d, i, 1.1); }
  let n = 0; for (const l of list) n += l[0].length / STRIDE; const p = new Float32Array(n * 3), q = new Float32Array(n * 3), c = new Float32Array(n * 3), e = new Float32Array(n * 3); let k = 0;
  for (const [m, x, z, a, s] of list) { const ca = Math.cos(a), sa = Math.sin(a); for (let i = 0; i < m.length; i += STRIDE, k++) { p.set([x + (m[i] * ca + m[i + 2] * sa) * s, m[i + 1] * s, z + (-m[i] * sa + m[i + 2] * ca) * s], k * 3); q.set([m[i + 3] * ca + m[i + 5] * sa, m[i + 4], -m[i + 3] * sa + m[i + 5] * ca], k * 3); const g = 1 + m[i + 10] * 6; c.set([m[i + 6] * g, m[i + 7] * g, m[i + 8] * g], k * 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); const w = new THREE.Mesh(g, lambert({ vertexColors: true })); w.castShadow = w.receiveShadow = true; sc.add(w);
  const gr = new THREE.Mesh(new THREE.CircleGeometry(40, 40), lambert({ color: 0x3a5030 })); gr.rotation.x = -Math.PI / 2; gr.receiveShadow = true; sc.add(gr);
  sc.add(new THREE.HemisphereLight(0x6c86b4, 0x1a2018, 0.5)); const moon = new THREE.DirectionalLight(0x8ca6dc, 0.55); moon.position.set(-6, 9, -5); sc.add(moon);
  const fire = new THREE.PointLight(0xff8a3c, 34, 17, 1.7); fire.position.set(0, 1, 0); fire.castShadow = true; fire.shadow.mapSize.set(512, 512); fire.shadow.bias = -0.004; fire.shadow.normalBias = 0.05; sc.add(fire); const torch = new THREE.PointLight(0xffa050, 6, 6, 1.8); torch.position.set(3.5, 1.5, -1.8); sc.add(torch);
  U.uLMap.value ||= new THREE.DataTexture(new Uint8Array(4), 1, 1); U.uLMap.value.needsUpdate = true; const B = new Boxes(sc, patch(lambert({}), 'inst'), 900, true); B.sky = 1;
  const zs = []; const spawn = (z, d) => Object.assign(z, { a: Math.PI * (1.02 + Math.random() * 0.96), d, sp: 0.22 + Math.random() * 0.25, k: ['errante', 'errante', 'errante', 'corredor', 'brutamontes', 'cuspidor', 'escavador'][(Math.random() * 7) | 0], w: Math.random() * 6 }); for (let i = 0; i < 8; i++) zs.push(spawn({}, 5 + Math.random() * 7));
  return { cv, r, sc, cam, B, zs, spawn, fire, torch, parts: [], raf: 0, last: 0 };
}
function frame(t) {
  if (!S || !document.body.contains(S.cv)) return; S.raf = requestAnimationFrame(frame); if (t - S.last < 30) return; const dt = Math.min(0.1, (t - S.last) / 1000); S.last = t; t /= 1000; U.uT.value = t; U.uTorch.value = 0;
  const { B, cam, r } = S, W = S.cv.clientWidth || innerWidth, H = S.cv.clientHeight || innerHeight; if (S.W !== W || S.H !== H) { S.W = W; S.H = H; r.setSize(W, H, false); cam.aspect = W / H; }
  const sh = Math.min(3.4, W / H * 1.35); cam.position.set(-sh * 0.55 + Math.sin(t * 0.11) * 0.35, 1.75 + Math.sin(t * 0.17) * 0.08, 6.6); cam.lookAt(-sh * 0.75, 1.15, 0); cam.updateProjectionMatrix();
  const fl = 1 + Math.sin(t * 9) * 0.07 + Math.sin(t * 23) * 0.05; S.fire.intensity = 34 * fl; S.fire.position.x = Math.sin(t * 7) * 0.05; S.torch.intensity = 6 * fl;
  B.begin(); B.base(-1.15, 0.02, 1.35, -0.85); human(B, 0, 0, { move: 0, look: 0.1 + Math.sin(t * 0.8) * 0.06 }); B.base(1.25, 0.02, 0.9, -2.3); human(B, 1, 0, { move: 0, hold: 1, two: 1, look: Math.sin(t * 0.5) * 0.08 }); B.joint(0.05, 1.18, 0.62).box(0, 0, 0, 0.06, 0.09, 0.8, 0x2a2c30).box(0, -0.07, -0.2, 0.05, 0.14, 0.24, 0x6e4526);
  for (const z of S.zs) { const m = z.k === 'corredor' ? 1.9 : 1; z.d -= z.sp * dt * m; z.w += z.sp * dt * m * 5; if (z.d < 3.9) S.spawn(z, 11 + Math.random() * 3); const a = z.a; B.base(Math.cos(a) * z.d, 0, Math.sin(a) * z.d, a + Math.PI, z.k === 'brutamontes' ? 1.3 : 1); zombie(B, z.k, z.w, 0.3, false, t); }
  if (Math.random() < 0.5) S.parts.push([(Math.random() - 0.5) * 0.3, 0.5, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.4, 0.9 + Math.random(), 1.6]); S.parts = S.parts.filter(p => (p[5] -= dt) > 0); for (const p of S.parts) { p[0] += p[3] * dt; p[1] += p[4] * dt; B.free(p[0], p[1], p[2], 0.025, 0.025, 0.025, 0xffa040, 2 * p[5]); }
  B.end(); r.render(S.sc, cam);
}
export const menuBg = {
  mount(root) { try { S ||= build(); } catch { return; } root.prepend(S.cv); cancelAnimationFrame(S.raf); S.raf = requestAnimationFrame(frame); },
  // liberta a placa gráfica enquanto se joga
  stop() { if (!S) return; cancelAnimationFrame(S.raf); S.cv.remove(); S.sc.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); S.r.dispose(); S.r.forceContextLoss(); S = null; U.uLMap.value = null; },
};
