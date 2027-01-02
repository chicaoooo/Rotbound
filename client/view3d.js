// Vista 3D na primeira pessoa (three.js). Só desenha: o estado do jogo vem de G e da cena (scene.js).
// O mapa (x, y) do jogo fica no plano (X, Z); Y é a altura. Cada chunk tem uma malha de chão, uma de
// objetos e uma de telhados. Personagens, partículas e efeitos são caixas num só lote instanciado.
import { SEATS, carDist } from '../shared/car.js';
import * as THREE from '/lib/three/three.module.js';
import { CHUNK, CHUNKS, CHUNKS_H, WORLD, isUp, levelOf, openAir, FLOOR_H, isUnder, isSea, layerOf, OBJECTS, O, T, ZT, ZT_BY_ID, ANIMAL_BY_ID, PROJ, PLAYER, PLAYER_COLORS, darknessAt, phaseAt, hash2 } from '../shared/constants.js';
import { lineOfSight } from '../shared/world.js';
import { CAVE_ORE, EDGE_ORDER } from './art.js';
import { Mold, STRIDE, MOLDS, TREES, DEAD, DECO, BLOCKS, DOORS, FENCE, FENCES, AGAINST_WALL, FREE_TURN, AIM, TERRAIN_INDOOR, WALL_H, CAVE_H, SEA_H, rgb } from './models.js';

const PXT = 16;                       // píxeis de textura por bloco no chão
const ROT_TERRAIN = new Set([T.RELVA, T.FLORESTA, T.ERVA_SECA, T.LAMA, T.AREIA, T.AGUA, T.AGUA_FUNDA, T.ROCHA_CHAO]);
const WATER = new Set([T.AGUA, T.AGUA_FUNDA]);
const PRI = {}; EDGE_ORDER.forEach((t, i) => { PRI[t] = i + 1; });
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const LM = 256, LM_TILES = 72;        // mapa de luz: textura vista de cima à volta do jogador
const ROD = { cana_pesca: [0x9a7040, 0x8a6236, 0x4a3420, 0x888c90], cana_reforcada: [0x3c6e8c, 0x345e78, 0x2a2420, 0xb8bcc0], cana_mestre: [0x8c2f3c, 0x742632, 0x201c20, 0xf0c050] }, RODTIP = [1.68, 0.2, 0];
const SURF = 6.6;                     // altura da superfície da água, vista do fundo
const EYE = 1.62, clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, k) => a + (b - a) * k, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap = (a) => { while (a > Math.PI) a -= 6.283185; while (a < -Math.PI) a += 6.283185; return a; };
const cssLin = (c) => new THREE.Color(c);
const MAX_BOX = 9000;

// ---------- materiais: Lambert + mapa de luz + lanterna + brilho próprio ----------
export const U = {
  uT: { value: 0 }, uLMap: { value: null }, uLM: { value: new THREE.Vector3() }, uTorch: { value: 0 }, uAmbSky: { value: 1 }, uSea: { value: 0 },
  uHit: { value: Array.from({ length: 6 }, () => new THREE.Vector3(0, 0, -1)) },
};
export function patch(mat, kind) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      varying vec3 vW; varying vec2 vFx; uniform float uT;
      ${kind === 'chunk' ? 'attribute vec4 aFx; attribute float aSky; uniform vec3 uHit[6];' : kind === 'inst' ? 'attribute vec2 iFx;' : kind === 'ground' || kind === 'water' ? 'attribute float aSky;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      ${kind === 'chunk' ? `vec2 org = modelMatrix[3].xz; vec2 ph = org + position.xz; float sw = aFx.x / 255.0;
        transformed.xz += sw * vec2(sin(uT * 1.9 + ph.x * 0.8 + ph.y * 0.5), cos(uT * 1.5 + ph.y * 0.9 + ph.x * 0.3));
        for (int i = 0; i < 6; i++) if (uHit[i].z >= 0.0 && distance(aFx.zw + org, uHit[i].xy) < 0.5) { float k = 1.0 - uHit[i].z; float w = sin(uHit[i].z * 30.0) * 0.07 * k * position.y; transformed.x += w; transformed.z += w * 0.6; }
        vFx = vec2(aFx.y / 60.0, aSky);` : kind === 'inst' ? 'vFx = iFx;' : kind === 'ground' ? 'vFx = vec2(0.0, aSky);' : kind === 'water' ? 'vFx = vec2(0.0, aSky); transformed.y += sin(uT * 1.3 + (modelMatrix[3].x + position.x) * 1.1 + (modelMatrix[3].z + position.z) * 0.7) * 0.02;' : 'vFx = vec2(0.0, 1.0);'}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
      vec4 wp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        wp = instanceMatrix * wp;
      #endif
      vW = (modelMatrix * wp).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; varying vec2 vFx; uniform float uT, uTorch, uAmbSky, uSea; uniform sampler2D uLMap; uniform vec3 uLM;
      float h3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      ${kind === 'chunk' ? 'diffuseColor.rgb *= 0.9 + 0.2 * h3(mod(floor(vW * 16.0 + 0.21), 977.0));' : ''}
      ${kind === 'ground' || kind === 'chunk' ? 'if (uSea > 0.0) { vec2 q = vW.xz * 1.3 + vW.y * 0.4; float a = sin(q.x * 1.7 + uT * 0.9 + sin(q.y * 1.3 - uT * 0.6) * 1.6), b = sin(q.y * 1.9 - uT * 0.7 + sin(q.x * 1.5 + uT * 0.5) * 1.6); diffuseColor.rgb *= 1.0 + uSea * (pow(1.0 - abs(a + b) * 0.5, 6.0) * 1.1 - 0.12); }' : ''}
      ${kind === 'water' ? `{ vec2 q = floor(vW.xz * 8.0) / 8.0; float w = sin(q.x * 2.3 + uT * 1.1) + sin(q.y * 2.9 - uT * 0.9) + sin((q.x + q.y) * 1.7 + uT * 1.6); diffuseColor.rgb *= 0.86 + 0.12 * w; if (w > 2.3) diffuseColor.rgb += 0.18; }` : ''}`)
      .replace('#include <opaque_fragment>', `{
        vec3 N = normalize(normal); float dv = length(vViewPosition); vec3 Lv = vViewPosition / dv;
        vec2 luv = (vW.xz - uLM.xy) / uLM.z; vec3 lm = texture2D(uLMap, luv).rgb; lm *= lm * 1.15;
        float facing = 0.4 + 0.6 * max(dot(N, Lv), 0.0);
        float spot = smoothstep(0.80, 0.955, Lv.z) * pow(clamp(1.0 - dv / 19.0, 0.0, 1.0), 1.25) * 1.15 + 0.2 * pow(clamp(1.0 - dv / 5.0, 0.0, 1.0), 1.4);
        outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse * mix(0.1, 1.0, vFx.y) + diffuseColor.rgb * (lm * (0.55 + 0.45 * facing) + uTorch * spot * facing * vec3(1.0, 0.95, 0.84) + vFx.x);
      }
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'rb' + kind;
  return mat;
}
export const lambert = (o) => new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, ...o });

// ---------- lote de caixas ----------
export class Boxes {
  constructor(scene, mat, max, shadow) {
    const g = new THREE.BoxGeometry(1, 1, 1); this.fx = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2); g.setAttribute('iFx', this.fx);
    this.mesh = new THREE.InstancedMesh(g, mat, max); this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.frustumCulled = false; this.mesh.castShadow = shadow; this.mesh.receiveShadow = shadow; this.max = max; this.n = 0; scene.add(this.mesh);
    this.m = this.mesh.instanceMatrix.array; this.c = this.mesh.instanceColor.array; this.B = new Float32Array(12); this.J = new Float32Array(12);
    for (const a of [this.mesh.instanceMatrix, this.mesh.instanceColor, this.fx]) a.setUsage(THREE.DynamicDrawUsage);
    this.sky = 1; this.tint = null; this.addGlow = 0;
  }
  begin() { this.n = 0; }
  end() { const k = this.mesh, n = this.n; k.count = n; for (const [a, s] of [[k.instanceMatrix, 16], [k.instanceColor, 3], [this.fx, 2]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * s); a.needsUpdate = true; } }
  // base do boneco: posição, rumo no mapa, inclinação à frente, rolamento e escala
  base(x, y, z, a, s = 1, pitch = 0, roll = 0) { rot(this.B, pitch, Math.PI / 2 - a, roll, s); this.B[9] = x; this.B[10] = y; this.B[11] = z; return this; }
  // articulação: as caixas seguintes ficam relativas a este ponto
  joint(x, y, z, rx = 0, ry = 0, rz = 0) {
    rot(TMP, rx, ry, rz, 1); const B = this.B, J = this.J;
    for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) J[c * 3 + r] = B[r] * TMP[c * 3] + B[3 + r] * TMP[c * 3 + 1] + B[6 + r] * TMP[c * 3 + 2];
    for (let r = 0; r < 3; r++) J[9 + r] = B[9 + r] + B[r] * x + B[3 + r] * y + B[6 + r] * z; return this;
  }
  joint3(ry) { const c = Math.cos(ry), s = Math.sin(ry), J = this.J; for (let r = 0; r < 3; r++) { const a = J[r], b = J[6 + r]; J[r] = a * c - b * s; J[6 + r] = a * s + b * c; } return this; } // roda sobre o próprio eixo
  joint2(rx) { const c = Math.cos(rx), s = Math.sin(rx), J = this.J; for (let r = 0; r < 3; r++) { const a = J[3 + r], b = J[6 + r]; J[3 + r] = a * c + b * s; J[6 + r] = -a * s + b * c; } return this; }
  box(x, y, z, w, h, d, col, glow = 0) {
    if (this.n >= this.max) return this; const i = this.n++, m = this.m, o = i * 16, J = this.J;
    for (let r = 0; r < 3; r++) { m[o + r] = J[r] * w; m[o + 4 + r] = J[3 + r] * h; m[o + 8 + r] = J[6 + r] * d; m[o + 12 + r] = J[9 + r] + J[r] * x + J[3 + r] * y + J[6 + r] * z; }
    m[o + 3] = m[o + 7] = m[o + 11] = 0; m[o + 15] = 1;
    const k = col3(col), t = this.tint; for (let r = 0; r < 3; r++) this.c[i * 3 + r] = t ? lerp(k[r], t[r], t[3]) : k[r];
    this.fx.array[i * 2] = glow + this.addGlow; this.fx.array[i * 2 + 1] = this.sky; return this;
  }
  // caixa solta, sem boneco
  free(x, y, z, w, h, d, col, glow = 0, ry = 0) { const J = this.J, c = Math.cos(ry), s = Math.sin(ry); J.fill(0); J[0] = c; J[2] = -s; J[4] = 1; J[6] = s; J[8] = c; J[9] = x; J[10] = y; J[11] = z; return this.box(0, 0, 0, w, h, d, col, glow); }
}
const TMP = new Float32Array(12), COLS = new Map();
const col3 = (c) => { let k = COLS.get(c); if (!k) { k = rgb(c); COLS.set(c, k); } return k; };
function rot(out, x, y, z, s) { const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z); // Ry·Rx·Rz em colunas
  out[0] = (c * e + d * b * f) * s; out[1] = a * f * s; out[2] = (-d * e + c * b * f) * s; out[3] = (-c * f + d * b * e) * s; out[4] = a * e * s; out[5] = (d * f + c * b * e) * s; out[6] = d * a * s; out[7] = -b * s; out[8] = c * a * s; }

// ---------- bonecos ----------
const SKIN = [0xe0b090, 0xc08a60, 0xf0c8a0, 0x8a5a3a], HAIR = [0x3a2a1a, 0x1a1a1a, 0xa06030, 0x2a1a10];
export function human(b, c, w, o) { // w = fase do passo; o = { sw, aim, kind, pal }
  const P = o.pal, s = Math.sin(w) * o.move, shirt = P ? P[0] : PLAYER_COLORS[c], sk = P ? P[1] : SKIN[c], hair = P ? P[2] : HAIR[c], pants = P ? P[3] : 0x3c4250;
  for (const k of [-1, 1]) b.joint(k * 0.11, 0.82, 0, s * k * 0.75).box(0, -0.2, 0, 0.19, 0.42, 0.22, pants).box(0, -0.56, 0.01, 0.17, 0.34, 0.2, pants).box(0, -0.76, 0.05, 0.19, 0.13, 0.32, 0x2a221c);
  b.joint(0, 0.8, 0, 0.04).box(0, 0.3, 0, 0.44, 0.6, 0.26, shirt).box(0, 0.02, 0, 0.46, 0.09, 0.28, 0x3a2a1c).box(0, 0.32, -0.2, 0.34, 0.42, 0.16, 0x5a4a30).box(0.1, 0.32, 0.135, 0.12, 0.1, 0.01, 0xe6e0d0);
  b.joint(0, 1.43, 0, o.look || 0).box(0, 0.16, 0, 0.27, 0.3, 0.28, sk).box(0, 0.31, -0.02, 0.3, 0.1, 0.32, hair).box(0, 0.2, -0.13, 0.29, 0.22, 0.07, hair).box(-0.065, 0.17, 0.142, 0.045, 0.045, 0.01, 0x181818).box(0.065, 0.17, 0.142, 0.045, 0.045, 0.01, 0x181818).box(0, 0.1, 0.15, 0.05, 0.06, 0.03, sk);
  const sw = o.sw || 0;
  for (const k of [-1, 1]) { const r = k < 0; // braço direito (−x) segura o item
    const rx = o.hold && (r || o.two) ? -1.25 + (r ? sw * 1.5 : 0) : -s * k * 0.6; b.joint(k * 0.29, 1.36, 0, rx, 0, r && sw ? sw * 0.4 : o.two && !r ? -0.5 : 0).box(0, -0.15, 0, 0.14, 0.34, 0.17, shirt).box(0, -0.43, 0, 0.12, 0.26, 0.14, sk); }
}
// sobreviventes: camisola, pele, cabelo, calças
const FOLK = [[0x8a5a3c, 0xe0b090, 0x5a3a20, 0x4a4a3c], [0x3f6a5c, 0xf0c8a0, 0xb06a30, 0x35405a], [0x7a3a44, 0xc08a60, 0x1c1814, 0x4c4438], [0x5c6478, 0x8a5a3a, 0x181410, 0x3c3428], [0xa88a40, 0xf0c8a0, 0x8a8078, 0x3a4650], [0x6a4a78, 0xe0b090, 0x2a1a10, 0x403c38], [0x4a6a34, 0xc08a60, 0x6a3a1c, 0x5a4c38], [0x9a5028, 0xe8bc98, 0xd0a860, 0x2e3848]];
function folk(b, e, n, st, t) {
  const L = FOLK[(n?.l ?? e.id) % FOLK.length], sw = e.f & 8 ? 0.5 + 0.5 * Math.sin(t * 20) : 0, need = !(e.f & 128) && !(e.f & 64), long = (n?.l ?? 0) & 1; human(b, 0, st.w, { move: st.mv, pal: L, hold: n?.w || e.f & 8, sw });
  if (long) b.joint(0, 1.43, 0).box(0, 0.06, -0.16, 0.26, 0.34, 0.08, L[2]); if ((n?.l ?? 0) % 3 === 2) b.joint(0, 1.43, 0).box(0, 0.37, 0, 0.32, 0.1, 0.34, 0x6a5a34).box(0, 0.33, 0.2, 0.3, 0.03, 0.14, 0x6a5a34);
  if (need) for (const k of [-1, 1]) b.joint(k * 0.29, 1.4, 0, 0, 0, k * (2.6 + Math.sin(t * 7 + k) * 0.25)).box(0, -0.3, 0, 0.12, 0.6, 0.14, L[1]); // a acenar
  if (n?.w || e.f & 8) b.joint(-0.29, 1.36, 0, -1.25 + sw * 1.5).box(0, -0.58, 0.12, 0.05, 0.06, 0.4, 0x5a3a20).box(0, -0.58, 0.42, 0.03, 0.09, 0.42, 0xb8bcc0);
}
// carro: o = { c: cor, in: vou lá dentro, on: motor ligado, who: [cor do jogador por lugar], hp, spin, steer, dark }
const CARC = [0x4a6b86, 0x8a4034, 0x6c7a4a, 0xb8a070];
function car(b, o, t) {
  const c = CARC[o.c], d = [0x3a546a, 0x6c3228, 0x54603a, 0x94805a][o.c], k = 0x1c1c1e, gl = 0x1e2a31, j = o.on ? Math.sin(t * 47) * 0.004 : 0, L = o.on && o.dark ? 2.4 : 0.15; b.joint(0, j, 0);
  b.box(0, 0.36, 0, 1.5, 0.16, 3.34, 0x2a2c2e).box(0, 0.66, 1.18, 1.56, 0.44, 1.06, c).box(0, 0.895, 1.16, 1.3, 0.03, 0.9, d).box(0, 0.66, -1.4, 1.56, 0.46, 0.62, c).box(0, 0.9, -1.42, 1.3, 0.03, 0.46, d);
  for (const a of [-1, 1]) {
    b.box(a * 0.75, 0.66, -0.22, 0.07, 0.48, 1.8, c).box(a * 0.79, 0.74, -0.32, 0.012, 0.05, 1.5, d).box(a * 0.795, 0.8, 0.1, 0.02, 0.035, 0.14, 0xb8bcc0);
    b.box(a * 0.53, 0.66, 1.715, 0.3, 0.17, 0.03, 0xf4ecc8, L).box(a * 0.58, 0.68, -1.715, 0.26, 0.13, 0.03, 0xa02424, o.on ? (o.brake ? 2 : 0.7) : 0.05);
    b.joint(a * 0.69, 1.13, 0.5, -0.5).box(0, 0, 0, 0.055, 0.62, 0.055, c); b.joint(a * 0.69, 1.13, -1.02, 0.28).box(0, 0, 0, 0.055, 0.56, 0.06, c); b.joint(0, j, 0).box(a * 0.72, 1.12, -0.38, 0.05, 0.54, 0.06, c);
    for (const z of [1.06, -1.06]) b.joint(a * 0.71, 0.29, z, 0, z > 0 ? -(o.steer || 0) * 0.45 : 0).joint2(o.spin || 0).box(0, 0, 0, 0.19, 0.58, 0.42, k).box(0, 0, 0, 0.185, 0.42, 0.58, k).box(a * 0.09, 0, 0, 0.03, 0.26, 0.26, 0x8a8e92); b.joint(0, j, 0);
  }
  b.box(0, 1.415, -0.36, 1.42, 0.06, 1.36, c).box(0, 0.42, 1.74, 1.58, 0.13, 0.08, 0x606366).box(0, 0.42, -1.74, 1.58, 0.13, 0.08, 0x606366).box(0, 0.64, 1.715, 0.66, 0.14, 0.025, 0x1a1c1e).box(0, 0.58, -1.72, 0.34, 0.1, 0.02, 0xe8e4d4);
  b.box(0, 0.85, 0.56, 1.42, 0.2, 0.26, 0x26282a).box(-0.36, 0.955, 0.47, 0.34, 0.05, 0.1, 0x181a1c, 0.02); // painel
  for (const [s, r] of SEATS) { const x = -r; b.box(x, 0.55, s, 0.5, 0.16, 0.5, 0x4a3a2c).box(x, 0.86, s - 0.27, 0.48, 0.52, 0.12, 0x57442f); }
  b.joint(0.36, 0.95, 0.34, -1.05).joint3(-(o.steer || 0) * 1.1); b.box(0, 0, 0.16, 0.2, 0.024, 0.024, k).box(0, 0, -0.16, 0.2, 0.024, 0.024, k).box(0.16, 0, 0, 0.024, 0.024, 0.2, k).box(-0.16, 0, 0, 0.024, 0.024, 0.2, k).box(0.13, 0, 0.13, 0.07, 0.024, 0.07, k).box(-0.13, 0, 0.13, 0.07, 0.024, 0.07, k).box(0.13, 0, -0.13, 0.07, 0.024, 0.07, k).box(-0.13, 0, -0.13, 0.07, 0.024, 0.07, k).box(0, 0, 0, 0.32, 0.025, 0.05, 0x2a2c2e).box(0, 0.01, 0, 0.1, 0.03, 0.1, 0x3a3c3e);
  if (o.in) { const q = o.me; if (q === 0) for (const a of [-1, 1]) b.box(a * 0.165, 0.01, 0.02, 0.055, 0.05, 0.08, SKIN[o.who[0] ?? 0]); } // as minhas mãos no volante
  o.who.forEach((p, i) => { if (p == null || o.in && i === o.me) return; const [s, r] = SEATS[i], sh = PLAYER_COLORS[p] ?? 0x6a6a5a, sk = SKIN[p] ?? SKIN[0]; b.joint(-r, 0.62, s).box(0, 0.27, -0.06, 0.4, 0.5, 0.24, sh).box(0, 0.64, -0.03, 0.25, 0.27, 0.25, sk).box(0, 0.76, -0.05, 0.27, 0.08, 0.28, HAIR[p] ?? 0x2a1a10).box(0, 0.05, 0.18, 0.36, 0.14, 0.4, 0x3c4250).box(-0.06, 0.66, 0.1, 0.04, 0.04, 0.01, 0x181818).box(0.06, 0.66, 0.1, 0.04, 0.04, 0.01, 0x181818); for (const a of [-1, 1]) b.box(a * 0.19, 0.3, 0.16, 0.1, 0.11, 0.36, sh); });
  if (o.hp < 0.35) for (let i = 0; i < 7; i++) { const u = (t * 0.5 + i / 7) % 1, s = 0.1 + u * 0.4; b.joint(Math.sin(i * 9) * 0.2, 0.95 + u * 1.7, 1.2 - u * 0.5).box(0, 0, 0, s * (1 - u * 0.4), s, s, o.hp > 0 ? 0x9a9a98 : 0x2c2a28); }
}
function dog(b, w, mv, t, o) {
  const c = 0xa8743c, c2 = 0xf0e2c8, d = 0x4a3020, s = Math.sin(w) * (0.1 + mv * 0.7), sit = !o.run && mv < 0.08 && !o.down; const by = sit ? 0.36 : 0.44;
  for (const k of [-1, 1]) for (const f of [-1, 1]) b.joint(k * 0.1, by, f * 0.22, sit && f < 0 ? -1.1 : s * k * f).box(0, -by / 2, 0, 0.08, by, 0.09, f > 0 ? c2 : c);
  b.joint(0, by + 0.04, 0, sit ? -0.42 : 0).box(0, 0, 0, 0.25, 0.24, 0.58, c).box(0, -0.06, 0.08, 0.2, 0.16, 0.4, c2).box(0, 0.11, -0.05, 0.2, 0.04, 0.44, d);
  b.joint(0, by + 0.06, -0.28, 0.9 - (sit ? 0.5 : 0), Math.sin(t * (o.tame ? 14 : 4)) * 0.5).box(0, 0.02, -0.14, 0.06, 0.07, 0.3, c).box(0, 0.02, -0.3, 0.05, 0.06, 0.08, c2);
  const hy = by + (sit ? 0.36 : 0.24), hz = sit ? 0.26 : 0.36; b.joint(0, hy, hz, o.atk ? Math.sin(t * 22) * 0.4 : Math.sin(t * 1.3) * 0.08, 0, o.down ? 0 : Math.sin(t * 0.7) * 0.1).box(0, 0, 0, 0.2, 0.19, 0.2, c).box(0, -0.04, 0.15, 0.11, 0.1, 0.16, c2).box(0, 0, 0.235, 0.05, 0.04, 0.02, 0x181010).box(0, 0.08, 0.05, 0.05, 0.04, 0.14, c2);
  for (const k of [-1, 1]) b.box(k * 0.11, 0.04, -0.03, 0.03, 0.17, 0.1, d).box(k * 0.06, 0.035, 0.102, 0.03, 0.03, 0.01, 0x100c0a); if (!o.down && Math.sin(t * 0.6) > 0) b.box(0, -0.1, 0.17, 0.05, 0.02, 0.12, 0xe06a70);
  if (o.tame) b.joint(0, hy - 0.11, hz - 0.06, 0.3).box(0, 0, 0, 0.2, 0.05, 0.2, 0xc8302c).box(0, -0.04, 0.1, 0.04, 0.05, 0.02, 0xf0c840, 0.2);
}
const ZLOOK = {
  errante: { sk: 0x7f9560, sh: 0x5a5f78, pa: 0x4a4238, s: 1 }, corredor: { sk: 0x93a070, sh: 0x8c4a3c, pa: 0x38404c, s: 0.96, lean: 0.4, w: 0.85 }, brutamontes: { sk: 0x6c8254, sh: 0x4c4438, pa: 0x33302c, s: 1.3, w: 1.5 },
  cuspidor: { sk: 0x86ac4c, sh: 0x5c6a3c, pa: 0x45402f, s: 1, sac: 0xb8f050 }, explosivo: { sk: 0x9c8a54, sh: 0x7c5434, pa: 0x3e3628, s: 1.02, w: 1.25, belly: 0xff9030 }, escavador: { sk: 0x7c7a64, sh: 0x72603c, pa: 0x4a4434, s: 1, helm: 0xe0b030, claws: 1 },
  afogado: { sk: 0x7ca8a0, sh: 0x2c4a50, pa: 0x24343c, s: 1, lean: 0.55 }, rastejante: { sk: 0xb0a8a8, sh: 0x6a5c64, pa: 0x4c4450, s: 1 }, rei: { sk: 0x5c7a34, sh: 0x362c34, pa: 0x2a2428, s: 2, w: 1.35, crown: 1 },
};
export function zombie(b, type, w, mv, near, t) {
  const L = ZLOOK[type] || ZLOOK.errante, s = Math.sin(w) * (0.35 + mv * 0.5), W = L.w || 1, blood = 0x5c1616, eye = type === 'rei' ? 0xff5030 : type === 'rastejante' ? 0xf0e0ff : 0xffe060;
  const strike = near ? Math.sin(t * 9) * 0.45 : 0;
  if (type === 'rastejante') { // de gatas
    b.joint(0, 0.42, -0.05, 0.16).box(0, 0, 0, 0.36, 0.24, 0.72, L.sh).box(0, 0.13, -0.05, 0.1, 0.05, 0.6, L.sk).box(0.1, 0.1, 0.1, 0.14, 0.1, 0.2, blood);
    b.joint(0, 0.5, 0.42, 0.2 + strike * 0.5).box(0, 0.04, 0.1, 0.24, 0.24, 0.28, L.sk).box(0, -0.1, 0.16, 0.18, 0.07, 0.2, blood).box(-0.065, 0.08, 0.245, 0.05, 0.05, 0.01, eye, 1.4).box(0.065, 0.08, 0.245, 0.05, 0.05, 0.01, eye, 1.4);
    for (const k of [-1, 1]) { b.joint(k * 0.24, 0.45, 0.28, -0.5 + s * k).box(0, -0.2, 0.05, 0.09, 0.46, 0.1, L.sk).box(0, -0.42, 0.12, 0.13, 0.05, 0.2, L.sk); b.joint(k * 0.22, 0.4, -0.35, 0.5 - s * k).box(0, -0.18, -0.02, 0.11, 0.42, 0.12, L.pa); } return;
  }
  for (const k of [-1, 1]) b.joint(k * 0.12 * W, 0.8, 0, s * k).box(0, -0.2, 0, 0.18 * W, 0.42, 0.21, L.pa).box(0, -0.56, 0, 0.15 * W, 0.34, 0.17, k < 0 ? L.sk : L.pa).box(0, -0.75, 0.05, 0.16 * W, 0.11, 0.28, 0x2c2620);
  const ln = (L.lean || 0.14) + mv * 0.05;
  b.joint(0, 0.78, 0, ln, 0, Math.sin(w * 0.5) * 0.06).box(0, 0.3, 0, 0.42 * W, 0.6, 0.26 * (W > 1 ? 1.2 : 1), L.sh).box(0.08, 0.2, 0.14 * (W > 1 ? 1.2 : 1), 0.18, 0.2, 0.02, L.sk).box(-0.1, 0.36, 0.14 * (W > 1 ? 1.2 : 1), 0.12, 0.14, 0.025, blood);
  if (L.belly) b.box(0, 0.16, 0.16, 0.46, 0.42, 0.3, L.sk).box(0, 0.18, 0.32, 0.24, 0.22, 0.02, L.belly, 0.8 + Math.sin(t * 6) * 0.4);
  if (L.sac) b.box(0, 0.6, 0.16, 0.24, 0.2, 0.18, L.sac, 0.5);
  const fz = Math.sin(ln), hy = 0.78 + Math.cos(ln) * 0.62, hz = fz * 0.62;
  b.joint(0, hy, hz, 0.1 + Math.sin(w * 0.5) * 0.06, 0, 0.14).box(0, 0.17, 0.02, 0.27, 0.29, 0.28, L.sk).box(0, 0.0, 0.07, 0.2, 0.07, 0.2, 0x3a1414).box(-0.07, 0.19, 0.165, 0.055, 0.05, 0.01, eye, 1.3).box(0.07, 0.19, 0.165, 0.055, 0.05, 0.01, eye, 1.3).box(0.06, 0.32, -0.02, 0.17, 0.05, 0.24, 0x2c2a20).box(-0.12, 0.26, 0.08, 0.05, 0.12, 0.14, blood);
  if (L.helm) b.box(0, 0.36, 0, 0.34, 0.12, 0.36, L.helm).box(0, 0.38, 0.19, 0.1, 0.08, 0.04, 0xfff0b0, 0.7);
  if (L.crown) { for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; b.box(Math.cos(a) * 0.14, 0.4, Math.sin(a) * 0.14, 0.05, 0.22 + (i & 1) * 0.1, 0.05, 0x9ae040, 0.7); } b.joint(0, 0.78, 0, ln).box(0, 0.32, 0.17, 0.2, 0.26, 0.04, 0x9ae040, 1).box(-0.34, 0.58, 0, 0.3, 0.16, 0.36, 0x4a3a30).box(0.34, 0.58, 0, 0.3, 0.16, 0.36, 0x4a3a30); }
  for (const k of [-1, 1]) { b.joint(k * 0.28 * W, hy - 0.08, hz, -1.32 + k * 0.12 + Math.sin(w + k) * 0.1 - strike * (k > 0 ? 1 : 0.6)).box(0, -0.16, 0, 0.13 * W, 0.34, 0.15 * W, k < 0 ? L.sh : L.sk).box(0, -0.45, 0, 0.11 * W, 0.28, 0.12 * W, L.sk).box(0, -0.62, 0, 0.12 * W, 0.1, 0.13 * W, blood); if (L.claws) for (const q of [-0.05, 0, 0.05]) b.box(q, -0.74, 0, 0.025, 0.2, 0.03, 0xc8c0a8); }
}
function animal(b, type, w, mv) {
  const s = Math.sin(w) * (0.1 + mv * 0.6);
  if (type === 'perca' || type === 'carpa' || type === 'lucio') {
    const q = { perca: [0.34, 0.17, 0.08, 0x8aa85a, 0x6c5a34, 0xd07040], carpa: [0.55, 0.28, 0.16, 0xb88e4c, 0x8a6430, 0xc87838], lucio: [1.5, 0.38, 0.3, 0x5c7a44, 0x35492c, 0x8a5a38] }[type], [L, H, W, c, c2, f] = q, wg = Math.sin(w * 1.6) * 0.35;
    b.joint(0, 0, 0, 0, wg * 0.2).box(0, 0, 0, W, H, L * 0.62, c).box(0, H * 0.3, -L * 0.02, W * 0.7, H * 0.5, L * 0.56, c2).box(0, -H * 0.02, L * 0.38, W * 0.8, H * 0.72, L * 0.2, c).box(0, H * 0.62, -L * 0.05, W * 0.16, H * 0.5, L * 0.26, f);
    for (const k of [-1, 1]) b.box(k * W * 0.44, H * 0.12, L * 0.38, 0.012 + W * 0.05, H * 0.17, H * 0.17, 0x101010).box(k * W * 0.6, -H * 0.3, L * 0.1, W * 0.5, H * 0.08, L * 0.14, f);
    b.joint(0, 0, -L * 0.3, 0, wg).box(0, 0, -L * 0.09, W * 0.6, H * 0.5, L * 0.2, c).box(0, 0, -L * 0.25, W * 0.16, H * 1.05, L * 0.16, f);
    if (type === 'lucio') { b.joint(0, -0.03, L * 0.48, 0.12).box(0, 0.06, 0.16, 0.2, 0.09, 0.42, c).box(0, -0.06, 0.13, 0.17, 0.06, 0.36, c2); for (let i = 0; i < 4; i++) for (const k of [-1, 1]) b.box(k * 0.085, 0, 0.04 + i * 0.09, 0.02, 0.07, 0.02, 0xf4f0dc); for (const k of [-1, 1]) b.joint(0, 0, 0).box(k * 0.135, 0.09, L * 0.42, 0.03, 0.06, 0.06, 0xffd040, 0.8); }
    return;
  }
  if (type === 'medusa') { const q = 1 + Math.sin(w * 0.9) * 0.14; b.joint(0, 0, 0).box(0, 0.1, 0, 0.5 * q, 0.16 / q, 0.5 * q, 0xb070d8, 0.5).box(0, 0.2, 0, 0.34 * q, 0.12, 0.34 * q, 0xd8a0f4, 0.7).box(0, 0.02, 0, 0.56 * q, 0.05, 0.56 * q, 0xf0c8ff, 0.5); for (let i = 0; i < 6; i++) { const a = i * 1.047; b.joint(Math.cos(a) * 0.17, 0, Math.sin(a) * 0.17, Math.sin(w + i) * 0.22, 0, Math.cos(w * 0.8 + i) * 0.22).box(0, -0.32, 0, 0.035, 0.62, 0.035, 0xc890e8, 0.45); } return; }
  const legs = (x, y, z, h, t, c) => { for (const k of [-1, 1]) for (const f of [-1, 1]) b.joint(k * x, y, f * z, s * k * f).box(0, -h / 2, 0, t, h, t, c); };
  if (type === 'coelho') { const hop = Math.abs(Math.sin(w)) * 0.12 * mv; b.joint(0, 0.16 + hop, 0).box(0, 0.02, -0.03, 0.17, 0.18, 0.28, 0xa8937a).box(0, 0.06, -0.2, 0.08, 0.08, 0.07, 0xf0ece4).box(0, 0.14, 0.15, 0.13, 0.13, 0.15, 0xb09c84).box(-0.035, 0.28, 0.12, 0.035, 0.17, 0.04, 0xa08a72).box(0.035, 0.28, 0.12, 0.035, 0.17, 0.04, 0xa08a72).box(-0.068, 0.17, 0.18, 0.01, 0.03, 0.03, 0x101010).box(0.068, 0.17, 0.18, 0.01, 0.03, 0.03, 0x101010); return; }
  if (type === 'galinha') { const pk = mv < 0.1 ? Math.max(0, Math.sin(w * 0.15)) ** 8 : 0; for (const k of [-1, 1]) b.joint(k * 0.06, 0.17, 0, s * k * 1.4).box(0, -0.08, 0, 0.025, 0.17, 0.025, 0xe0a030).box(0, -0.16, 0.03, 0.07, 0.015, 0.08, 0xe0a030); b.joint(0, 0.27, 0).box(0, 0, 0, 0.21, 0.2, 0.3, 0xf2ece0).box(0, 0.1, -0.17, 0.12, 0.17, 0.08, 0xe4dccb).box(-0.115, 0.01, -0.01, 0.025, 0.13, 0.2, 0xdcd2be).box(0.115, 0.01, -0.01, 0.025, 0.13, 0.2, 0xdcd2be); b.joint(0, 0.36, 0.12, pk * 1.3).box(0, 0.08, 0.02, 0.1, 0.2, 0.1, 0xf6f0e6).box(0, 0.13, 0.1, 0.05, 0.04, 0.08, 0xe89a28).box(0, 0.21, 0.02, 0.03, 0.07, 0.11, 0xd03028).box(0, 0.06, 0.08, 0.03, 0.06, 0.03, 0xd03028).box(-0.052, 0.14, 0.04, 0.005, 0.025, 0.025, 0x101010).box(0.052, 0.14, 0.04, 0.005, 0.025, 0.025, 0x101010); return; }
  if (type === 'ovelha') { const gz = mv < 0.1 ? 0.5 + Math.sin(w * 0.1) * 0.4 : 0; legs(0.14, 0.36, 0.22, 0.36, 0.09, 0x3a322c); b.joint(0, 0.58, 0).box(0, 0, 0, 0.5, 0.44, 0.76, 0xece6d8).box(0, 0.23, 0.02, 0.38, 0.08, 0.6, 0xf6f2e8).box(0, 0, -0.4, 0.14, 0.18, 0.1, 0xe4dece).box(-0.26, -0.02, 0.05, 0.05, 0.32, 0.56, 0xe2dccc).box(0.26, -0.02, 0.05, 0.05, 0.32, 0.56, 0xe2dccc); b.joint(0, 0.72, 0.4, gz * 0.8).box(0, 0, 0.1, 0.2, 0.22, 0.26, 0x40362e).box(0, 0.13, 0.04, 0.24, 0.1, 0.16, 0xf2ece0).box(-0.15, 0.04, 0.03, 0.12, 0.06, 0.07, 0x40362e).box(0.15, 0.04, 0.03, 0.12, 0.06, 0.07, 0x40362e).box(-0.102, 0.03, 0.14, 0.006, 0.04, 0.04, 0xf0e8d0).box(0.102, 0.03, 0.14, 0.006, 0.04, 0.04, 0xf0e8d0); return; }
  if (type === 'vaca') { const gz = mv < 0.1 ? 0.35 + Math.sin(w * 0.08) * 0.35 : 0; legs(0.2, 0.62, 0.42, 0.62, 0.13, 0xe8e0d4); b.joint(0, 0.92, 0).box(0, 0, 0, 0.6, 0.6, 1.24, 0xeee8dc).box(0.02, 0.06, 0.28, 0.63, 0.5, 0.36, 0x3a2c24).box(-0.03, 0.1, -0.34, 0.63, 0.44, 0.3, 0x3a2c24).box(0, -0.33, -0.3, 0.26, 0.12, 0.28, 0xe0a8a0).box(0, 0.1, -0.64, 0.05, 0.05, 0.06, 0x3a2c24).box(0, -0.16, -0.67, 0.04, 0.5, 0.04, 0xeee8dc).box(0, -0.42, -0.67, 0.07, 0.12, 0.07, 0x3a2c24); b.joint(0, 1.12, 0.62, gz * 0.7).box(0, 0, 0.14, 0.32, 0.34, 0.42, 0x3a2c24).box(0, 0.02, 0.2, 0.12, 0.35, 0.32, 0xeee8dc).box(0, -0.09, 0.4, 0.28, 0.2, 0.14, 0xe0a8a0).box(-0.24, 0.08, 0, 0.18, 0.07, 0.1, 0x3a2c24).box(0.24, 0.08, 0, 0.18, 0.07, 0.1, 0x3a2c24).box(-0.17, 0.2, 0.04, 0.06, 0.14, 0.06, 0xe8dcb8).box(0.17, 0.2, 0.04, 0.06, 0.14, 0.06, 0xe8dcb8).box(-0.162, 0.06, 0.2, 0.006, 0.05, 0.05, 0x101010).box(0.162, 0.06, 0.2, 0.006, 0.05, 0.05, 0x101010); return; }
  if (type === 'veado') { legs(0.13, 0.7, 0.3, 0.7, 0.08, 0x7a5434); b.joint(0, 0.88, 0).box(0, 0, 0, 0.32, 0.38, 0.86, 0x9a6a3e).box(0, -0.13, 0, 0.28, 0.14, 0.7, 0xc8a67c).box(0, 0.05, -0.45, 0.1, 0.14, 0.06, 0xf0e8d8); b.joint(0, 1.02, 0.4, 0.5).box(0, 0.2, 0, 0.15, 0.48, 0.17, 0x9a6a3e); b.joint(0, 1.42, 0.62).box(0, 0, 0.06, 0.17, 0.17, 0.3, 0xa07246).box(0, -0.03, 0.23, 0.1, 0.1, 0.1, 0x3a2a1e).box(-0.09, 0.03, 0.1, 0.01, 0.04, 0.04, 0x101010).box(0.09, 0.03, 0.1, 0.01, 0.04, 0.04, 0x101010); for (const k of [-1, 1]) b.joint(k * 0.06, 1.5, 0.58, -0.2, 0, -k * 0.45).box(0, 0.2, 0, 0.035, 0.42, 0.035, 0xd8c8a4).box(0, 0.28, 0.07, 0.03, 0.03, 0.15, 0xd8c8a4).box(0, 0.4, 0.06, 0.03, 0.03, 0.13, 0xd8c8a4); return; }
  legs(0.14, 0.36, 0.26, 0.36, 0.11, 0x33261e); b.joint(0, 0.54, 0).box(0, 0, 0, 0.42, 0.44, 0.84, 0x54402f).box(0, 0.25, 0.04, 0.1, 0.1, 0.72, 0x2e221a); b.joint(0, 0.52, 0.48, 0.15).box(0, 0, 0.06, 0.3, 0.3, 0.3, 0x5c4634).box(0, -0.05, 0.26, 0.16, 0.16, 0.16, 0x8a6a58).box(-0.11, -0.07, 0.3, 0.035, 0.13, 0.05, 0xf0ead8).box(0.11, -0.07, 0.3, 0.035, 0.13, 0.05, 0xf0ead8).box(-0.155, 0.05, 0.1, 0.01, 0.045, 0.045, 0xff6040, 0.3).box(0.155, 0.05, 0.1, 0.01, 0.045, 0.045, 0xff6040, 0.3).box(-0.1, 0.19, 0, 0.08, 0.1, 0.04, 0x3e2e22).box(0.1, 0.19, 0, 0.08, 0.1, 0.04, 0x3e2e22);
}

const SKY_FS = `varying vec3 vD; uniform vec3 uTop, uHor, uSun, uSunC; uniform float uNight, uT, uCloud, uCover;
  float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
  void main() { vec3 d = normalize(vD); float y = max(d.y, 0.0); vec3 c = mix(uHor, uTop, pow(y, 0.55));
    float s = dot(d, uSun); c += uSunC * (smoothstep(0.9988, 0.9992, s) * 1.4 + pow(max(s, 0.0), 60.0) * 0.28 + pow(max(s, 0.0), 6.0) * 0.1) * (1.0 - uNight);
    vec3 m = normalize(vec3(-0.5, 0.62, 0.35)); float mo = dot(d, m); vec3 mc = mix(vec3(0.85, 0.9, 1.0), vec3(1.0, 0.16, 0.1), uCloud); c += mc * (smoothstep(0.9982, 0.9986, mo) * (0.75 + 0.25 * n(d.xz * 90.0)) + pow(max(mo, 0.0), 90.0) * 0.16) * uNight;
    if (d.y > 0.02) { vec2 q = d.xz / (d.y + 0.25); vec2 g = floor(q * 90.0); float st = h(g); c += step(0.9965, st) * uNight * (0.35 + 0.5 * h(g + 7.0)) * smoothstep(0.02, 0.3, d.y);
      vec2 cq = floor((q * 2.2 + uT * 0.006) * 22.0) / 22.0; float cl = n(cq) * 0.55 + n(cq * 2.1 + 3.0) * 0.3 + n(cq * 4.3) * 0.15; cl = smoothstep(0.52 - uCover * 0.5, 0.72 - uCover * 0.35, cl) * smoothstep(0.02, 0.35, d.y); c = mix(c, mix(uHor * 1.08 + uSunC * 0.1, uHor * 0.9, uNight) * (1.0 - uCover * (0.35 - 0.3 * n(cq * 1.3))), cl * (0.65 + uCover * 0.3)); }
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }`;

export class View3D {
  constructor(G, S) {
    this.G = G; this.S = S; this.chunks = new Map(); this.itemGeo = new Map(); this.corpses = []; this.anim = new Map(); this.fly = 0; this.lights = []; this.cracks = []; this.scanT = 0; this.frame = 0; this.sunT = 0;
    this.yaw = 0; this.pitch = 0; this.hit = null; this.sw = 1; this.recoil = 0; this.bob = 0; this.eyeH = EYE; this.shake = 0; this.use = 1;
    const cv = this.cv = document.createElement('canvas'); cv.id = 'view3d'; document.getElementById('game').appendChild(cv);
    const r = this.r = new THREE.WebGLRenderer({ canvas: cv, antialias: !!S.get('antialias'), powerPreference: 'high-performance' });
    r.autoClear = false; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; r.toneMapping = THREE.NoToneMapping; r.info.autoReset = false;
    const sc = this.scene = new THREE.Scene(); sc.fog = new THREE.Fog(0x000000, 10, 60); this.cam = new THREE.PerspectiveCamera(75, 1, 0.06, 400);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1); this.sun = new THREE.DirectionalLight(0xffffff, 1); sc.add(this.hemi, this.sun, this.sun.target);
    Object.assign(this.sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 140 }); this.sun.shadow.normalBias = 0.05; this.sun.shadow.bias = -0.0006;
    this.lmCv = document.createElement('canvas'); this.lmCv.width = this.lmCv.height = LM; this.lmX = this.lmCv.getContext('2d'); this.lmTex = new THREE.CanvasTexture(this.lmCv); this.lmTex.generateMipmaps = false; this.lmTex.minFilter = THREE.LinearFilter; this.lmTex.flipY = false; U.uLMap.value = this.lmTex;
    this.glowC = new Map();
    this.mObj = patch(lambert({ vertexColors: true }), 'chunk'); this.mInst = patch(lambert({}), 'inst'); this.mItem = patch(lambert({ vertexColors: true }), 'plain'); this.mWater = patch(lambert({ color: 0x3c76a4, transparent: true, opacity: 0.84 }), 'water');
    this.mRot = patch(lambert({ color: 0x46522a, transparent: true, opacity: 0.9 }), 'water');
    this.boxes = new Boxes(sc, this.mInst, MAX_BOX, true);
    // sombras redondas por baixo dos bonecos (à noite e com as sombras desligadas)
    const sg = new THREE.CircleGeometry(0.5, 12); sg.rotateX(-Math.PI / 2); this.blob = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.34, depthWrite: false }), 400); this.blob.frustumCulled = false; sc.add(this.blob);
    // halos à volta das luzes
    const gc = document.createElement('canvas'); gc.width = gc.height = 64; const gx = gc.getContext('2d'), gg = gx.createRadialGradient(32, 32, 0, 32, 32, 32); gg.addColorStop(0, 'rgba(255,255,255,.9)'); gg.addColorStop(0.25, 'rgba(255,255,255,.3)'); gg.addColorStop(1, 'rgba(255,255,255,0)'); gx.fillStyle = gg; gx.fillRect(0, 0, 64, 64);
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(120 * 3), 3)); hg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(120 * 3), 3));
    this.halo = new THREE.Points(hg, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(gc), size: 1.5, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); this.halo.frustumCulled = false; sc.add(this.halo);
    this.skyU = { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color() }, uNight: { value: 0 }, uT: U.uT, uCloud: { value: 0 }, uCover: { value: 0 } }; this.wx = { cloud: 0, rain: 0, fog: 0 }; this.flash = 0;
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(200, 24, 16), new THREE.ShaderMaterial({ uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, depthTest: false, vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: SKY_FS })); this.sky.renderOrder = -10; this.sky.frustumCulled = false; sc.add(this.sky);
    // chuva: riscos que se repetem à volta da câmara
    const rn = 3200, rp = new Float32Array(rn * 6), re = new Float32Array(rn * 2); for (let i = 0; i < rn; i++) { const a = Math.random(), b = Math.random(), c = Math.random(); for (let j = 0; j < 2; j++) { rp[i * 6 + j * 3] = a; rp[i * 6 + j * 3 + 1] = b; rp[i * 6 + j * 3 + 2] = c; re[i * 2 + j] = j; } }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3)); rg.setAttribute('aE', new THREE.BufferAttribute(re, 1)); this.rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uO: { value: new THREE.Vector3() }, uT: { value: 0 }, uA: { value: 0 }, uN: { value: 0 }, uC: { value: new THREE.Color() } },
      vertexShader: 'attribute float aE; uniform vec3 uO; uniform float uT, uN; varying float vA; void main() { vec3 s = vec3(26.0, 15.0, 26.0); vec3 p = position * s; p.x += uT * 1.5; p = vec3(mod(p.x - uO.x, s.x) + uO.x - 13.0, mod(p.y - uT * 21.0, s.y), mod(p.z - uO.z, s.z) + uO.z - 13.0); p.y += aE * 0.85; p.x -= aE * 0.06; float d = length(p.xz - uO.xz); vA = step(uN, d) * (1.0 - smoothstep(9.0, 13.0, d)) * (0.4 + 0.6 * aE); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }',
      fragmentShader: 'uniform vec3 uC; uniform float uA; varying float vA; void main() { if (vA < 0.01) discard; gl_FragColor = vec4(uC, vA * uA); }' })); this.rain.frustumCulled = false; this.rain.visible = false; sc.add(this.rain); this.bolts = [];
    // a superfície vista de baixo
    const sf = new THREE.PlaneGeometry(90, 90, 1, 1); sf.rotateX(Math.PI / 2); this.surfM = new THREE.MeshBasicMaterial({ color: 0x8fe0ee, side: THREE.DoubleSide, depthWrite: false });
    this.surfM.onBeforeCompile = (s) => { s.uniforms.uT = U.uT; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vS;').replace('#include <project_vertex>', '#include <project_vertex>\nvS = (modelMatrix * vec4(transformed, 1.0)).xz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vS; uniform float uT;').replace('#include <color_fragment>', '#include <color_fragment>\nvec2 q = floor(vS * 10.0) / 10.0; float a = sin(q.x * 1.1 + uT * 0.8 + sin(q.y * 0.9 + uT * 0.5) * 1.7), b = sin(q.y * 1.3 - uT * 0.7 + sin(q.x * 0.8 - uT * 0.4) * 1.7); diffuseColor.rgb *= 0.5 + 0.35 * (a + b) * 0.5 + 0.9 * pow(1.0 - abs(a - b) * 0.5, 8.0);'); }; this.surf = new THREE.Mesh(sf, this.surfM); this.surf.visible = false; sc.add(this.surf);
    // caixa do alvo e bloco fantasma
    this.sel = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, fog: false })); sc.add(this.sel);
    this.ghostM = lambert({ vertexColors: true, transparent: true, opacity: 0.4, emissive: 0x206020 }); this.ghost = new THREE.Mesh(new THREE.BufferGeometry(), this.ghostM); sc.add(this.ghost); this.ghostO = -1;
    this.drops = []; this.held = new Map(); this.lines = [];
    // mãos
    this.vs = new THREE.Scene(); this.vc = new THREE.PerspectiveCamera(58, 1, 0.01, 10); this.vh = new THREE.HemisphereLight(0xffffff, 0x777777, 1); this.vd = new THREE.DirectionalLight(0xffffff, 1); this.vd.position.set(-1, 2, 2); this.vs.add(this.vh, this.vd);
    this.hands = new THREE.Group(); this.vs.add(this.hands); this.vItem = new THREE.Mesh(new THREE.BufferGeometry(), lambert({ vertexColors: true })); this.hands.add(this.vItem); this.vId = null; this.arms = [0, 1].map(() => { const g = new THREE.Group(); this.hands.add(g); return g; }); this.armC = -1;
    this._m = new THREE.Matrix4(); this._v = new THREE.Vector3(); this._v2 = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._q2 = new THREE.Quaternion(); this._top = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2); this._e = new THREE.Euler(0, 0, 0, 'YXZ');
    this.apply(); this.off = S.on(() => this.apply());
  }
  apply() { // definições de vídeo
    const S = this.S, q = S.get('sombras'); this.shadowQ = q; this.sun.castShadow = q > 0; this.r.shadowMap.enabled = q > 0; const sz = q > 1 ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== sz) { this.sun.shadow.mapSize.set(sz, sz); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    this.far = S.get('distancia'); this.fov = S.get('fov'); this.bright = S.get('brilho'); const g = S.get('erva'); if (this.grass !== undefined && g !== this.grass) this.markAll(); this.grass = g;
    for (const m of [this.mObj, this.mInst, this.mItem, this.mWater, this.mRot]) m.needsUpdate = true; for (const c of this.chunks.values()) if (c.ground) c.ground.material.needsUpdate = true;
    this.resize();
  }
  resize() { const k = Math.min(window.devicePixelRatio || 1, 2) * this.S.get('resolucao'); this.w = innerWidth; this.hgt = innerHeight; this.r.setPixelRatio(k); this.r.setSize(this.w, this.hgt); this.cam.aspect = this.vc.aspect = this.w / this.hgt; this.vc.updateProjectionMatrix(); }
  destroy() {
    this.off?.(); for (const k of [...this.chunks.keys()]) this.drop(k); for (const g of this.itemGeo.values()) g.dispose(); this.scene.traverse((o) => { o.geometry?.dispose(); }); this.lmTex.dispose(); this.boxes.mesh.dispose();
    U.uLMap.value = null; this.r.dispose(); this.r.forceContextLoss(); this.cv.remove();
  }

  // ======================= terreno =======================
  noise(x, y) { const S = 15, X = x / S, Y = y / S, i = Math.floor(X), j = Math.floor(Y), u = X - i, v = Y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return lerp(lerp(hash2(i, j, 71), hash2(i + 1, j, 71), a), lerp(hash2(i, j + 1, 71), hash2(i + 1, j + 1, 71), a), b); }
  built(cx, cy) { const c = this.G.world.chunks.get(cx + cy * CHUNKS); if (!c) return false; if (c.built3 == null) { c.built3 = false; for (let i = 0; i < 1024; i++) if (TERRAIN_INDOOR.has(c.t[i]) || c.t[i] === T.ASFALTO) { c.built3 = true; break; } } return c.built3; }
  // altura do chão num canto de blocos: ondulação suave, plana junto de edifícios, margens a descer
  cornerH(x, y) {
    const w = this.G.world;
    if (isSea(y)) { let f = 1; for (let j = -3; j < 3 && f; j++) for (let i = -3; i < 3; i++) { const t = w.getT(x + i, y + j); if (t !== T.FUNDO && t !== T.VAZIO) { const d = Math.max(i < 0 ? -i - 1 : i, j < 0 ? -j - 1 : j); f = Math.min(f, d / 3); } } return ((this.noise(x * 1.3, y * 1.3) - 0.5) * 1.3 + (hash2(x, y, 72) - 0.5) * 0.1) * f; }
    if (isUp(y)) return 0; if (isUnder(y)) return (hash2(x, y, 72) - 0.5) * 0.06;
    let k = 1; const cx = Math.floor(x / CHUNK), cy = Math.floor(y / CHUNK);
    for (let j = cy - 1; j <= cy + 1 && k > 0; j++) for (let i = cx - 1; i <= cx + 1; i++) if (i >= 0 && j >= 0 && i < CHUNKS && this.built(i, j)) { const dx = Math.max(i * CHUNK - x, 0, x - (i + 1) * CHUNK), dy = Math.max(j * CHUNK - y, 0, y - (j + 1) * CHUNK); k = Math.min(k, clamp(Math.hypot(dx, dy) / 9, 0, 1)); }
    let wet = 0; for (const [a, b] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) if (WATER.has(w.getT(x + a, y + b))) wet++;
    const h = (this.noise(x, y) - 0.5) * 1.15 * k + (k ? (hash2(x, y, 73) - 0.5) * 0.05 : 0); return wet ? Math.min(h * (1 - wet / 4), 0.05) - wet * 0.17 : h;
  }
  // andares: cada camada desenha-se no seu sítio em relação àquela onde estou
  offset(c) { const L = (c.cy / CHUNKS) | 0, M = layerOf(this.G.me.y); return L === M ? [0, 0] : [(levelOf(L) - levelOf(M)) * FLOOR_H, (M - L) * WORLD]; }
  layers() { const M = layerOf(this.G.me.y); return openAir(M) ? [0, 3, 4] : [M]; }
  hasFloor(x, y) { return this.G.world.getT(x, y) !== T.VAZIO; }
  covered(X, Y) { const l = layerOf(Y); return l === 0 ? this.hasFloor(X, Y + WORLD * 3) : l === 3 && this.hasFloor(X, Y + WORLD); }
  up(c) { if (c.up == null) c.up = c.t.some(t => t !== T.VAZIO); return c.up; }
  settle() { const o0 = layerOf(this.G.me.y); for (const c of this.chunks.values()) { const [h, z] = this.offset(c), y0 = c.cy * CHUNK + z; for (const n of ['ground', 'obj', 'roof', 'water']) if (c[n]) c[n].position.set(c.cx * CHUNK, h + (n === 'water' ? -0.17 : 0), y0); } this.mlay = o0; }
  hAt(e) { return e.lo ? this.height(e.x, e.y0) + e.lo * FLOOR_H : this.height(e.x, e.y); } // e.lo: andares acima ou abaixo de mim
  height(x, y) { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j; const c = this.chunks.get(((i / CHUNK) | 0) + ((j / CHUNK) | 0) * CHUNKS); let a, b, d, e;
    if (c?.H) { const q = (j % CHUNK) * 33 + (i % CHUNK); a = c.H[q]; b = c.H[q + 1]; d = c.H[q + 33]; e = c.H[q + 34]; } else { a = this.cornerH(i, j); b = this.cornerH(i + 1, j); d = this.cornerH(i, j + 1); e = this.cornerH(i + 1, j + 1); }
    return lerp(lerp(a, b, u), lerp(d, e, u), v); }
  indoor(x, y) { return TERRAIN_INDOOR.has(this.G.world.getT(x, y)); }
  skyAt(x, y) { return isSea(y) ? this.G.world.getT(Math.floor(x), Math.floor(y)) === T.CAMARA ? 0.25 : 1 : isUnder(y) ? 0 : this.indoor(Math.floor(x), Math.floor(y)) ? 0.34 : 1; }

  markAll() { for (const c of this.chunks.values()) c.dirty = 3; }
  // bits: 1 = objetos, 2 = chão
  mark(cx, cy, bits = 1) { const c = this.chunks.get(cx + cy * CHUNKS); if (c) c.dirty |= bits; }
  loaded(cx, cy) { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = cx + i, b = cy + j; if (a < 0 || b < 0 || a >= CHUNKS || b >= CHUNKS_H || ((b / CHUNKS) | 0) !== ((cy / CHUNKS) | 0) || cy >= CHUNKS * 3 && (i || j)) continue; if (!this.G.world.chunks.has(a + b * CHUNKS)) return false; } return true; }
  chunkLoaded(cx, cy) { this.mark(cx, cy, 3); this.markBelow(cx, cy); }
  markBelow(cx, cy) { const L = (cy / CHUNKS) | 0; if (L === 3) this.mark(cx, cy - 3 * CHUNKS, 1); else if (L === 4) this.mark(cx, cy - CHUNKS, 1); }
  drop(k) { const c = this.chunks.get(k); if (!c) return; for (const n of ['ground', 'obj', 'roof', 'water']) { const m = c[n]; if (m) { this.scene.remove(m); m.geometry.dispose(); } } c.tex?.dispose(); c.ground?.material.dispose(); this.chunks.delete(k); }
  stream() { // constrói as malhas em falta, as mais próximas primeiro
    const me = this.G.me, pcx = Math.floor(me.x / CHUNK), pcy = Math.floor(me.y / CHUNK), R = Math.min(3, Math.ceil(this.far / CHUNK)); let best = null, bd = 1e9; const pby = pcy % CHUNKS, my = me.y % WORLD, LY = this.layers(); if (this.mlay !== layerOf(me.y)) this.settle();
    for (const L of LY) for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const cx = pcx + i, by = pby + j, cy = by + L * CHUNKS, k = cx + cy * CHUNKS; if (cx < 0 || by < 0 || cx >= CHUNKS || by >= CHUNKS) continue; if (L > 2) { const wc = this.G.world.chunks.get(k); if (!wc || !this.up(wc) && L !== layerOf(me.y)) continue; }
      const dx = Math.max(cx * CHUNK - me.x, 0, me.x - (cx + 1) * CHUNK), dy = Math.max(by * CHUNK - my, 0, my - (by + 1) * CHUNK), d = Math.hypot(dx, dy); if (d > this.far + 4) continue;
      const c = this.chunks.get(k); if (c && !c.dirty) continue; if (!c && !this.loaded(cx, cy)) continue;
      const pr = d - (c && c.dirty === 1 ? 20 : 0); if (pr < bd) { bd = pr; best = [cx, cy, k, c]; }
    }
    if (best) { const [cx, cy, k] = best; let c = best[3]; if (!c) { c = { cx, cy, dirty: 3 }; this.chunks.set(k, c); } if (c.dirty & 2) this.buildGround(c); this.buildObjects(c); c.dirty = 0; this.settle(); }
    if (this.frame % 60 === 0) for (const [k, c] of this.chunks) if (Math.abs(c.cx - pcx) > R + 1 || Math.abs(c.cy % CHUNKS - pby) > R + 1 || !LY.includes((c.cy / CHUNKS) | 0)) this.drop(k);
    return !!best;
  }
  ready() { const me = this.G.me; return this.chunks.has(Math.floor(me.x / CHUNK) + Math.floor(me.y / CHUNK) * CHUNKS); }

  buildGround(c) {
    const { cx, cy } = c, x0 = cx * CHUNK, y0 = cy * CHUNK, w = this.G.world, src = w.chunks.get(cx + cy * CHUNKS), art = this.G.art, S = this.scene; const under = isUnder(y0) && !isSea(y0);
    // textura: os mesmos blocos do mapa 2D
    if (!c.cv) { c.cv = document.createElement('canvas'); c.cv.width = c.cv.height = CHUNK * PXT; } const ctx = c.cv.getContext('2d'); ctx.imageSmoothingEnabled = false;
    const put = (n, x, y) => { const f = art.frames[n]; if (f) ctx.drawImage(art.atlas, f.x, f.y, f.w, f.h, x * PXT, y * PXT, PXT, PXT); };
    for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) {
      const t = src.t[y * CHUNK + x]; if (t === T.VAZIO && isUp(y0)) continue; const X = x0 + x, Y = y0 + y, wet = WATER.has(t), rot = ROT_TERRAIN.has(t) && this.G.scene.isRot(X, Y);
      put((rot && !wet ? 'r' + t : 't' + (wet ? T.LAMA : t)) + '_' + ((hash2(X, Y, 11) * 4) | 0), x, y); if (wet) { ctx.fillStyle = 'rgba(30,50,60,.45)'; ctx.fillRect(x * PXT, y * PXT, PXT, PXT); }
      const pri = rot && !wet ? 50 : wet ? 1 : PRI[t] || 0;
      if (pri) for (let d = 0; d < 4; d++) { const nx = X + DIRS[d][0], ny = Y + DIRS[d][1], nt = w.getT(nx, ny), np = PRI[nt]; if (!np || WATER.has(nt)) continue; const nr = ROT_TERRAIN.has(nt) && this.G.scene.isRot(nx, ny); if ((nr ? 50 : np) > pri) put((nr ? 'er_' : 'e' + nt + '_') + d + '_' + ((X + Y) & 1), x, y); }
    }
    if (!c.tex) { c.tex = new THREE.CanvasTexture(c.cv); c.tex.colorSpace = THREE.SRGBColorSpace; c.tex.magFilter = THREE.NearestFilter; c.tex.minFilter = THREE.LinearMipmapLinearFilter; c.tex.anisotropy = 4; c.tex.flipY = false; }
    c.tex.needsUpdate = true;
    const n = 33, H = c.H = new Float32Array(n * n), pos = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), sky = new Float32Array(n * n); const at = (x, y) => this.cornerH(x0 + x, y0 + y);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) H[y * n + x] = at(x, y);
    const h = (x, y) => x >= 0 && y >= 0 && x < n && y < n ? H[y * n + x] : at(x, y);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x; pos[i * 3] = x; pos[i * 3 + 1] = H[i]; pos[i * 3 + 2] = y; const dx = h(x - 1, y) - h(x + 1, y), dy = h(x, y - 1) - h(x, y + 1), l = Math.hypot(dx, 2, dy); nor[i * 3] = dx / l; nor[i * 3 + 1] = 2 / l; nor[i * 3 + 2] = dy / l; uv[i * 2] = x / 32; uv[i * 2 + 1] = y / 32;
      let s = 0; for (const [a, b] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) s += this.indoor(x0 + x + a, y0 + y + b) ? 0.34 : 1; sky[i] = under ? 0 : s / 4;
    }
    const idx = new Uint16Array(CHUNK * CHUNK * 6); let q = 0; for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) { if (isUp(y0) && src.t[y * CHUNK + x] === T.VAZIO) continue; const a = y * n + x; idx[q++] = a; idx[q++] = a + n; idx[q++] = a + 1; idx[q++] = a + 1; idx[q++] = a + n; idx[q++] = a + n + 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aSky', new THREE.BufferAttribute(sky, 1)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    if (c.ground) { c.ground.geometry.dispose(); c.ground.geometry = g; } else { c.ground = new THREE.Mesh(g, patch(lambert({ map: c.tex, side: THREE.FrontSide }), 'ground')); c.ground.position.set(x0, 0, y0); c.ground.receiveShadow = true; S.add(c.ground); } g.computeBoundingSphere();
    // água
    if (c.water) { S.remove(c.water); c.water.geometry.dispose(); c.water = null; }
    const wp = []; let rotW = 0; for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) if (WATER.has(src.t[y * CHUNK + x])) { const e = 0.02; wp.push(x - e, 0, y - e, x - e, 0, y + 1 + e, x + 1 + e, 0, y + 1 + e, x - e, 0, y - e, x + 1 + e, 0, y + 1 + e, x + 1 + e, 0, y - e); if (this.G.scene.isRot(x0 + x, y0 + y)) rotW++; }
    if (wp.length) { const k = wp.length / 3, a = Float32Array.from(wp), nn = new Float32Array(k * 3); for (let i = 0; i < k; i++) nn[i * 3 + 1] = 1; const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(a, 3)); wg.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); wg.setAttribute('aSky', new THREE.BufferAttribute(new Float32Array(k).fill(under ? 0 : 1), 1)); c.water = new THREE.Mesh(wg, rotW * 6 > k / 2 ? this.mRot : this.mWater); c.water.position.set(x0, -0.17, y0); c.water.receiveShadow = true; S.add(c.water); }
  }

  // ======================= objetos =======================
  full(x, y) { const o = this.G.world.getO(x, y); return !!BLOCKS[o] || (isUnder(y) && CAVE_ORE[o] !== undefined); }
  wallish(x, y) { const o = this.G.world.getO(x, y); return !!BLOCKS[o] || DOORS.has(o); }
  block(o, X, Y) { // bloco inteiro: só as faces à vista, com relevo conforme o material
    const m = new Mold(), cave = isUnder(Y) && CAVE_ORE[o] !== undefined, st = cave ? 'rocha' : BLOCKS[o].s, sea = isSea(Y), c = cave ? sea ? 0x56645c : 0x4e4758 : BLOCKS[o].c, H = cave ? sea ? SEA_H : CAVE_H + 0.5 : o === O.PAREDE_RUINA && !sea ? CAVE_H + 0.5 : WALL_H;
    const tone = (k, s) => { const f = 1 + (hash2(X * 7 + s, Y * 5 + k, 81) - 0.5) * 0.3; const g = (z) => clamp((c >> z & 255) * f, 0, 255) | 0; return g(16) << 16 | g(8) << 8 | g(0); };
    const roofed = this.indoor(X, Y) && !isUnder(Y); let any = false;
    for (let d = 0; d < 4; d++) {
      const [dx, dy] = DIRS[d]; if (this.full(X + dx, Y + dy)) continue; any = true;
      // P(u, h, p): u ao longo da face (0..1), h altura, p saliência
      const tx = -dy, ty = dx, P = (u, h, p = 0) => [dx * (0.5 + p) + tx * (u - 0.5), h, dy * (0.5 + p) + ty * (u - 0.5)];
      const Q = (u0, u1, h0, h1, col, p = 0, op) => m.quad(P(u1, h0, p), P(u0, h0, p), P(u0, h1, p), P(u1, h1, p), col, op); const B = isUp(Y) ? WALL_H - FLOOR_H : -0.7;
      if (st === 'rocha') { // superfície irregular que bate certo com o bloco do lado
        const J = (u, h) => { const wx = X + 0.5 + dx * 0.5 + tx * (u - 0.5), wy = Y + 0.5 + dy * 0.5 + ty * (u - 0.5), e = (s) => (hash2(Math.round(wx * 2), Math.round(wy * 2), s + Math.round(h * 4)) - 0.5) * 0.3; const edge = u === 0 || u === 1; return [dx * 0.5 + tx * (u - 0.5) + (edge ? 0 : dx * (e(300) - 0.08)), h + (h > 0 && h < H ? e(340) * 0.6 : 0), dy * 0.5 + ty * (u - 0.5) + (edge ? 0 : dy * (e(300) - 0.08))]; };
        const hs = H > 5 ? [-0.5, 0.9, 2.2, 3.8, 5.6, H] : [-0.2, 0.7, 1.5, 2.3, H]; for (let j = 0; j < hs.length - 1; j++) for (let i = 0; i < 2; i++) { const a = J((i + 1) / 2, hs[j]), b = J(i / 2, hs[j]), e = J(i / 2, hs[j + 1]), f = J((i + 1) / 2, hs[j + 1]); m.tri(a, b, e, tone(j * 2 + i, d)); m.tri(a, e, f, tone(j * 2 + i + 9, d)); }
        if (cave && CAVE_ORE[o]) { const oc = parseInt(CAVE_ORE[o].slice(1), 16), gl = o === O.CRISTAL ? 0.8 : o === O.ENXOFRE ? 0.12 : o === O.FERRO ? 0.05 : 0; for (let i = 0; i < 7; i++) { const u = 0.12 + hash2(X * 3 + i, Y, d + 90) * 0.76, h = 0.25 + hash2(X, Y * 3 + i, d + 95) * 2, p = P(u, h, 0.02), s = 0.14 + hash2(i, X + Y, 97) * 0.12; m.box(p[0], h, p[2], s, s * 0.8, s, oc, { ry: i, rz: i * 0.7, glow: gl }); } }
      } else if (st === 'tabua') { for (let i = 0; i < 4; i++) { const e = 0.012; Q(i / 4 + e, (i + 1) / 4 - e, B, H, tone(i, d), (hash2(X + i, Y, d) - 0.5) * 0.02); } Q(0, 1, B, H, 0x3a2614, -0.02); Q(0, 1, 0.35, 0.5, 0x6e4526, 0.03); Q(0, 1, 1.85, 2, 0x6e4526, 0.03); }
      else if (st === 'pedra') { Q(0, 1, B, H, 0x55555a, -0.015); for (let j = -1; j < Math.round(H / 0.357); j++) for (let i = 0; i < 3; i++) { const s = (j & 1) * 0.25, a = clamp(i / 2 - s, 0, 1), b = clamp((i + 1) / 2 - s, 0, 1); if (b - a > 0.05) Q(a + 0.015, b - 0.015, j * 0.357 + 0.015, (j + 1) * 0.357 - 0.015, tone(j * 3 + i, d), hash2(j, i + X, Y + d) * 0.02); } if (o === O.SELO) { Q(0.06, 0.94, 0.05, 2.4, 0x6c5a30, 0.03); Q(0.3, 0.7, 0.85, 1.65, 0xffd870, 0.05, { glow: 0.9 }); Q(0.42, 0.58, 1.05, 1.45, 0x2c2414, 0.06); Q(0.47, 0.53, 0.05, 0.85, 0x2c2414, 0.045); Q(0.47, 0.53, 1.65, 2.4, 0x2c2414, 0.045); } else if (o === O.PAREDE_RUINA && hash2(X, Y, d + 67) < 0.35) Q(0.1, 0.55, 0.1, 0.5 + hash2(X, Y, 68) * 1.2, 0x4c7a58, 0.03); }
      else if (st === 'metal') { Q(0, 1, B, H, 0x39464b, -0.01); for (let j = 0; j < 2; j++) { Q(0.02, 0.98, j * 1.25 + (j ? 0.02 : B), (j + 1) * 1.25 - 0.02, tone(j, d), 0.01); for (const u of [0.1, 0.9]) for (const h of [0.14, 1.1]) { const p = P(u, 0, 0.02); m.box(p[0], j * 1.25 + h, p[2], 0.05, 0.05, 0.05, 0xa8b4b8); } } Q(0.44, 0.56, B, H, 0x5c6c72, 0.03); }
      else if (st === 'betao') { Q(0, 1, B, 1.24, tone(0, d)); Q(0, 1, 1.26, H, tone(1, d)); Q(0, 1, 1.24, 1.26, 0x4a4a48); if (hash2(X, Y, d + 60) < 0.25) Q(0.2, 0.7, 0.3, 1.0, 0x77776f, 0.005); }
      else { // parede velha: reboco, rodapé e janelas entaipadas
        const inn = this.indoor(X + dx, Y + dy), win = hash2(X, Y, 62) < 0.4 && !this.wallish(X + dx, Y + dy) && !this.wallish(X - dx, Y - dy) && this.wallish(X + tx, Y + ty) && this.wallish(X - tx, Y - ty) && inn !== this.indoor(X - dx, Y - dy);
        const pc = inn ? [0xb4a88c, 0xa2ab98, 0xb39a8a][(X >> 5) * 7 % 3] : c, tn = (k) => { const f = 1 + (hash2(X * 3 + k, Y * 3, d + 64) - 0.5) * 0.16, g = (z) => clamp((pc >> z & 255) * f, 0, 255) | 0; return g(16) << 16 | g(8) << 8 | g(0); };
        Q(0, 1, B, 0.28, inn ? 0x6a4c30 : 0x77706a, 0.015);
        if (win) { Q(0, 1, 0.28, 0.95, tn(0)); Q(0, 1, 2.02, H, tn(1)); Q(0, 0.14, 0.95, 2.02, tn(2)); Q(0.86, 1, 0.95, 2.02, tn(3)); Q(0.14, 0.86, 0.95, 2.02, 0x10161a, -0.04, inn ? { glow: 0.03 } : undefined); for (let i = 0; i < 3; i++) { const t = (hash2(X + i, Y, d + 66) - 0.5) * 0.14, h = 1.02 + i * 0.34; m.quad(P(0.92, h + t, 0.03), P(0.08, h - t, 0.03), P(0.08, h + 0.2 - t, 0.03), P(0.92, h + 0.2 + t, 0.03), [0x8a6238, 0x74502e, 0x986e42][i]); } Q(0.08, 0.92, 0.88, 0.95, 0x6a4c30, 0.05); }
        else { Q(0, 1, 0.28, 1.5, tn(0)); Q(0, 1, 1.5, H, tn(1)); if (hash2(X, Y, d + 65) < 0.3) { Q(0.15, 0.6, 0.9, 1.35, 0x8a5a42, 0.004); Q(0.3, 0.75, 1.1, 1.6, 0x96644a, 0.005); } }
      }
    }
    if (!roofed && !this.covered(X, Y) && (any || !cave)) { const h = H + (cave ? 0 : 0); m.quad([-0.5, h, -0.5], [-0.5, h, 0.5], [0.5, h, 0.5], [0.5, h, -0.5], cave ? 0x17141c : tone(20, 0)); }
    return m.v.length ? m.done() : null;
  }
  buildObjects(c) {
    const { cx, cy } = c, x0 = cx * CHUNK, y0 = cy * CHUNK, G = this.G, w = G.world, src = w.chunks.get(cx + cy * CHUNKS), sea = isSea(y0), under = isUnder(y0) && !sea; const P = [], R = []; let n = 0, rn = 0; c.glows = [];
    const put = (m, x, y, a = 0, s = 1, sky = 1, sy = 0, sc = 1) => { if (!m || !m.length) return; P.push(m, x, y, a, s, sky, sy, sc); n += m.length / STRIDE; };
    for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) {
      const i = y * CHUNK + x, o = src.o[i], t = src.t[i], X = x0 + x, Y = y0 + y, ind = TERRAIN_INDOOR.has(t) && !under && !sea, sky = under ? 0 : ind ? 0.34 : sea && t === T.CAMARA ? 0.25 : 1, r = hash2(X, Y, 31), r2 = hash2(X, Y, 32), cxm = x + 0.5, cym = y + 0.5;
      if (!o) {
        if (this.grass && !under && !ind) { const rot = ROT_TERRAIN.has(t) && G.scene.isRot(X, Y), q = hash2(X, Y, 21), dens = this.grass > 1 ? 1 : 0.45; let k = null;
          if (rot && !WATER.has(t)) k = q < 0.16 * dens ? DECO.rot[0] : null; else if (t === T.RELVA || t === T.FLORESTA) k = q < 0.035 ? DECO.flowers[(q * 1000 | 0) % 3] : q < 0.035 + 0.42 * dens ? DECO.grass[t === T.FLORESTA ? 1 : 0] : null; else if (t === T.ERVA_SECA) k = q < 0.5 * dens ? DECO.dry[0] : null; else if (t === T.ROCHA_CHAO) k = q < 0.1 ? DECO.pebbles[0] : null; if (k) put(k, cxm, cym, r * 6.28, 0.8 + r2 * 0.5, 1); }
        else if ((under || sea) && hash2(X, Y, 21) < 0.08) put(DECO.pebbles[0], cxm, cym, r * 6.28, 1, 0);
      } else if (this.full(X, Y)) put(this.block(o, X, Y), cxm, cym, 0, 1, sky, 1);
      else {
        const rot = ROT_TERRAIN.has(t) && G.scene.isRot(X, Y);
        if (o === O.ARVORE || o === O.ARVORE_MORTA) put(rot || o === O.ARVORE_MORTA ? DEAD[r2 < 0.5 ? 0 : 1] : TREES[(hash2(X, Y, 3) * 3) | 0], cxm, cym, r * 6.28, 0.88 + r2 * 0.4, 1);
        else if (DOORS.has(o)) put(MOLDS[o][0], cxm, cym, this.wallish(X, Y - 1) || this.wallish(X, Y + 1) ? Math.PI / 2 : 0, 1, sky);
        else if (o === O.CANCELA || o === O.CANCELA_ABERTA) { const v = (q) => FENCES.has(w.getO(X, Y + q)) || this.wallish(X, Y + q); put(MOLDS[o][0], cxm, cym, v(-1) || v(1) ? Math.PI / 2 : 0, 1, sky); }
        else if (o === O.CERCA || o === O.VEDACAO) { put(FENCE.post, cxm, cym, 0, 1, sky); for (let d = 0; d < 4; d++) { const no = w.getO(X + DIRS[d][0], Y + DIRS[d][1]); if (FENCES.has(no) || BLOCKS[no] || DOORS.has(no)) put(FENCE.rail, cxm, cym, [Math.PI, Math.PI / 2, 0, -Math.PI / 2][d], 1, sky); } }
        else if (MOLDS[o]) { const v = MOLDS[o]; let a = 0; if (FREE_TURN.has(o)) a = r * 6.28; else if (AGAINST_WALL.has(o)) { for (let d = 0; d < 4; d++) if (this.wallish(X + DIRS[d][0], Y + DIRS[d][1])) { a = [0, -Math.PI / 2, Math.PI, Math.PI / 2][d]; break; } } else if (!OBJECTS[o].built) a = ((r * 4) | 0) * Math.PI / 2; put(v[(r2 * v.length) | 0], cxm, cym, a, OBJECTS[o].regrow || o === O.ERVA_ALTA || o === O.ROCHA ? 0.9 + r2 * 0.25 : 1, sky); }
      }
      // telhados e tetos de caverna
      if (ind && this.covered(X, Y)) { if (!BLOCKS[o]) { const m = new Mold(); m.quad([-0.5, WALL_H, -0.5], [0.5, WALL_H, -0.5], [0.5, WALL_H, 0.5], [-0.5, WALL_H, 0.5], t === T.SOALHO ? 0x6a4e34 : 0xa8aaa6); if (t === T.SOALHO && (X & 1) === 0) m.box(0, WALL_H - 0.1, 0, 0.12, 0.1, 1, 0x4c3622); R.push(m.done(), cxm, cym, 0, 1, 0.34, 1, 1); rn += R[R.length - 8].length / STRIDE; } }
      else if (ind) { const k = (a, b) => this.roofH(c, src, x + a, y + b), tile = t === T.SOALHO, m = new Mold(), h0 = WALL_H; const a = k(0, 0), b = k(1, 0), e = k(1, 1), f = k(0, 1), s = tile ? 0.42 : 0.07, f1 = 0.9 + r * 0.2, cc = tile ? [0x7c3f30, 0x8a4836][(x + y) & 1] : 0x55585a, c2 = ((cc >> 16) * f1 | 0) << 16 | ((cc >> 8 & 255) * f1 | 0) << 8 | ((cc & 255) * f1 | 0);
        const U2 = (q) => h0 + 0.12 + q * s, A = [-0.5, U2(a), -0.5], BB = [0.5, U2(b), -0.5], E = [0.5, U2(e), 0.5], F = [-0.5, U2(f), 0.5]; m.tri(A, F, E, c2).tri(A, E, BB, c2); if (!BLOCKS[o]) m.quad([-0.5, h0, -0.5], [0.5, h0, -0.5], [0.5, h0, 0.5], [-0.5, h0, 0.5], tile ? 0x6a4e34 : 0xa8aaa6);
        if (!BLOCKS[o] && tile && (X & 1) === 0) m.box(0, h0 - 0.1, 0, 0.12, 0.1, 1, 0x4c3622); for (let d = 0; d < 4; d++) { const [dx, dy] = DIRS[d]; if (!this.indoor(X + dx, Y + dy)) m.box(dx * 0.6, h0 - 0.06, dy * 0.6, dx ? 0.28 : 1.24, 0.19, dy ? 0.28 : 1.24, tile ? 0x5c2e24 : 0x484b4d); }
        R.push(m.done(), cxm, cym, 0, 1, 0.34, 1, 1); rn += R[R.length - 8].length / STRIDE; }
      else if (sea && t === T.CAMARA) { const m = new Mold(); m.box(0, 2.36, 0, 1, 0.24, 1, [0x7e9892, 0x728a84, 0x88a29a][(r * 3) | 0], {}); if (r2 < 0.25) m.box(r - 0.5, 2.59, 0, 0.4, 0.03, 0.5, 0x4c7a58); put(m.done(), cxm, cym, 0, 1, 0.8, 1); }
      else if (under && !this.full(X, Y)) { const m = new Mold(), h = (a, b) => CAVE_H + (this.noise((X + a) * 3, (Y + b) * 3) - 0.35) * 0.7, k = hash2(X, Y, 33), col = [0x3c3744, 0x443e4c, 0x38333f][(k * 3) | 0]; m.tri([-0.5, h(0, 0), -0.5], [0.5, h(1, 0), -0.5], [0.5, h(1, 1), 0.5], col).tri([-0.5, h(0, 0), -0.5], [0.5, h(1, 1), 0.5], [-0.5, h(0, 1), 0.5], col); if (k < 0.07) m.cone(0, CAVE_H + 0.15, 0, 0.16, 0, -0.5 - k * 5, 5, 0x5a5364); R.push(m.done(), cxm, cym, 0, 1, 0, 1, 1); rn += R[R.length - 8].length / STRIDE; }
    }
    this.setMesh(c, 'obj', P, n); this.setMesh(c, 'roof', R, rn);
  }
  // distância de um canto à borda do telhado (telhado de quatro águas)
  roofH(c, src, x, y) { let d = 0; const ok = (a, b) => this.indoor(c.cx * CHUNK + a, c.cy * CHUNK + b); for (let k = 1; k <= 4; k++) { for (let i = -k; i < k; i++) if (!ok(x + i, y - k) || !ok(x + i, y + k - 1) || !ok(x - k, y + i) || !ok(x + k - 1, y + i)) return d; d = k; } return d; }
  setMesh(c, name, L, n) {
    if (c[name]) { this.scene.remove(c[name]); c[name].geometry.dispose(); c[name] = null; } if (!n) return;
    const pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), col = new Uint16Array(n * 4), fx = new Uint8Array(n * 4), sk = new Uint8Array(n); let k = 0;
    for (let q = 0; q < L.length; q += 8) {
      const m = L[q], x = L[q + 1], y = L[q + 2], a = L[q + 3], s = L[q + 4], sky = L[q + 5] * 255, flat = L[q + 6], ca = Math.cos(a), sa = Math.sin(a), lx = Math.floor(x), ly = Math.floor(y), H = c.H, j = ly * 33 + lx, h = flat ? (H[j] + H[j + 1] + H[j + 33] + H[j + 34]) / 4 : (H[j] + H[j + 1] + H[j + 33] + H[j + 34]) / 4, tone = 0.92 + hash2(lx, ly, 35) * 0.16;
      for (let i = 0; i < m.length; i += STRIDE, k++) {
        const px = m[i] * s, pz = m[i + 2] * s; pos[k * 3] = x + px * ca + pz * sa; pos[k * 3 + 1] = h + m[i + 1] * s; pos[k * 3 + 2] = y - px * sa + pz * ca;
        nor[k * 4] = (m[i + 3] * ca + m[i + 5] * sa) * 127; nor[k * 4 + 1] = m[i + 4] * 127; nor[k * 4 + 2] = (-m[i + 3] * sa + m[i + 5] * ca) * 127;
        for (let e = 0; e < 3; e++) col[k * 4 + e] = Math.min(65535, m[i + 6 + e] * tone * 65535); col[k * 4 + 3] = 65535;
        fx[k * 4] = Math.min(255, m[i + 9] * 255); fx[k * 4 + 1] = Math.min(255, m[i + 10] * 60); fx[k * 4 + 2] = lx; fx[k * 4 + 3] = ly; sk[k] = sky;
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('color', new THREE.BufferAttribute(col, 4, true)); g.setAttribute('aFx', new THREE.BufferAttribute(fx, 4)); g.setAttribute('aSky', new THREE.BufferAttribute(sk, 1, true));
    const me = c[name] = new THREE.Mesh(g, this.mObj); me.position.set(c.cx * CHUNK, 0, c.cy * CHUNK); me.castShadow = true; me.receiveShadow = true; g.computeBoundingSphere(); this.scene.add(me);
  }
  // ícone do item em relevo (1 píxel = 1 cubo) ou o próprio objeto em miniatura
  geo(id) {
    let g = this.itemGeo.get(id); if (g) return g; const it = this.G.items[id]; let v;
    if (it?.kind === 'place' && (MOLDS[it.obj] || BLOCKS[it.obj])) { let m = MOLDS[it.obj]?.[0]; if (!m) { const k = new Mold(), c = BLOCKS[it.obj].c; k.box(0, 0, 0, 1, 1.2, 0.3, c); for (let i = 0; i < 3; i++) k.box(0, 0.12 + i * 0.4, 0.16, 1.02, 0.08, 0.02, (c >> 1) & 0x7f7f7f); m = k.done(); } v = Float32Array.from(m); let hi = 0, r = 0; for (let i = 0; i < v.length; i += STRIDE) { hi = Math.max(hi, v[i + 1]); r = Math.max(r, Math.abs(v[i]), Math.abs(v[i + 2])); } const s = 1 / Math.max(hi, r * 2); for (let i = 0; i < v.length; i += STRIDE) { v[i] *= s; v[i + 1] = (v[i + 1] - hi / 2) * s; v[i + 2] *= s; } }
    else if (it?.kind === 'rod') { const m = new Mold(), q = ROD[id] || ROD.cana_pesca; m.box(-0.22, -0.035, 0, 0.36, 0.07, 0.07, q[2]).box(0.02, -0.03, 0, 0.14, 0.06, 0.06, q[1]).box(0.04, -0.13, 0, 0.1, 0.1, 0.07, q[3]).box(0.04, -0.1, 0.055, 0.03, 0.03, 0.06, 0x202020); let X = 0.09, Y = 0; for (let i = 0; i < 6; i++) { const a = i * 0.045, l = 0.27, w = 0.045 - i * 0.006; m.box(X + Math.cos(a) * l / 2, Y + Math.sin(a) * l / 2 - w / 2, 0, l + 0.01, w, w, q[i & 1], { rz: a }); X += Math.cos(a) * l; Y += Math.sin(a) * l; if (i & 1) m.box(X - 0.02, Y - 0.05, 0, 0.02, 0.05, 0.02, q[3]); } v = m.done(); }
    else {
      const f = this.G.art.frames[id === 'backpack' ? 'backpack' : 'i_' + id] || this.G.art.frames.backpack, N = 16, c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); x.drawImage(this.G.art.atlas, f.x, f.y, f.w, f.h, 0, 0, 32, 32); const d = x.getImageData(0, 0, 32, 32).data;
      const on = (i, j) => i >= 0 && j >= 0 && i < N && j < N && d[((j * 2 + 1) * 32 + i * 2 + 1) * 4 + 3] > 100, m = new Mold(), u = 1 / N, t = u * 0.9;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (on(i, j)) { const q = ((j * 2 + 1) * 32 + i * 2 + 1) * 4, col = d[q] << 16 | d[q + 1] << 8 | d[q + 2], a = i * u - 0.5, b = a + u, h = 0.5 - j * u, l = h - u;
        m.quad([a, l, t], [b, l, t], [b, h, t], [a, h, t], col); m.quad([b, l, -t], [a, l, -t], [a, h, -t], [b, h, -t], col); if (!on(i, j - 1)) m.quad([a, h, t], [b, h, t], [b, h, -t], [a, h, -t], col); if (!on(i, j + 1)) m.quad([a, l, -t], [b, l, -t], [b, l, t], [a, l, t], col); if (!on(i - 1, j)) m.quad([a, l, -t], [a, l, t], [a, h, t], [a, h, -t], col); if (!on(i + 1, j)) m.quad([b, l, t], [b, l, -t], [b, h, -t], [b, h, t], col); }
      v = m.done();
    }
    const n = v.length / STRIDE, p = new Float32Array(n * 3), no = new Float32Array(n * 3), co = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { p[i * 3 + k] = v[i * STRIDE + k]; no[i * 3 + k] = v[i * STRIDE + 3 + k]; co[i * 3 + k] = Math.min(1, v[i * STRIDE + 6 + k] * (1 + v[i * STRIDE + 10])); }
    g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(no, 3)); g.setAttribute('color', new THREE.BufferAttribute(co, 3)); this.itemGeo.set(id, g); return g;
  }

  // ======================= mira =======================
  look(dx, dy) { if (Math.abs(dx) > 400 || Math.abs(dy) > 400) return; /* saltos falsos do rato ao prender */ const s = 0.0022 * this.S.get('sens'); this.yaw = wrap(this.yaw + dx * s); this.pitch = clamp(this.pitch - dy * s * (this.S.get('inverter') ? -1 : 1), -1.45, 1.45); }
  // marcha ao longo do olhar: devolve { x, y, tx, ty, o, ent, px, py, d } — px/py é o bloco livre antes do alvo
  pick(ents) {
    const me = this.G.me, w = this.G.world, cp = Math.cos(this.pitch), dx = Math.cos(this.yaw) * cp, dz = Math.sin(this.yaw) * cp, dy = Math.sin(this.pitch), y0 = this.height(me.x, me.y) + (me.z || 0) + this.eyeH; let px = Math.floor(me.x), py = Math.floor(me.y);
    const wet = isSea(me.y), high = isUp(me.y), lev = levelOf(layerOf(me.y)), near = ents.filter(e => e.k < 40 && e.id !== this.G.pred.car?.id && (e.x - me.x) * Math.cos(this.yaw) + (e.y - me.y) * Math.sin(this.yaw) > 0 && Math.hypot(e.x - me.x, e.y - me.y) < 26);
    for (let t = 0.2; t < 26; t += t < 6 ? 0.05 : 0.15) {
      const x = me.x + dx * t, z = me.y + dz * t, y = y0 + dy * t, tx = Math.floor(x), ty = Math.floor(z), air = high && !this.hasFloor(tx, ty), h = y - (air ? -lev * FLOOR_H : this.height(x, z)); // air: fora do andar, por cima da rua
      for (const e of near) { if (e.k === 33) { if (h < 1.5 && h > 0 && carDist(e, x, z) === 0) return { x, y: z, tx, ty, o: 0, ent: e, px, py, d: t }; continue; } const r = (e.k < 20 ? ZT[ZT_BY_ID[e.k]].r : 0.35) + 0.08, H = e.k === ZT.rei.id ? 3.6 : e.k === ZT.rastejante.id ? 0.75 : e.k < 20 ? 1.85 : e.k === 20 || e.k === 28 ? 0.55 : e.f & 64 && e.k > 30 ? 0.6 : e.k === 31 ? 0.95 : e.k === 32 ? 1.8 : e.k === 30 ? 1.5 : e.k === 29 ? 1 : 1.4, hb = wet ? (this.anim.get(e.id)?.hb || 0) - (e.k > 22 ? 0.35 : 0) : 0; const eh = e.lo ? y - this.hAt(e) : h; if (eh > hb - 0.1 && eh < hb + (wet && e.k > 22 ? 0.75 : H) && Math.hypot(e.x - x, e.y - z) < r) return { x: e.x, y: e.y, tx: Math.floor(e.x), ty: Math.floor(e.y), o: 0, ent: e, px, py, d: t }; }
      const o = w.getO(tx, ty);
      if (wet && y > SURF) return { x, y: z, tx, ty, o: 0, px, py, d: t };
      if (o === O.JANELA && h > 0.95 && h < 1.98) continue; // olha-se pela janela
      if (o) { const a = this.full(tx, ty) ? [BLOCKS[o] && o !== O.ROCHA_FUNDA ? 2.6 : wet ? SEA_H : 3, 0.5] : AIM[o]; if (h < a[0] && (a[1] >= 0.5 || Math.max(Math.abs(x - tx - 0.5), Math.abs(z - ty - 0.5)) < a[1])) return { x: tx + 0.5, y: ty + 0.5, tx, ty, o, px, py, d: t }; } else { px = tx; py = ty; }
      if (h <= 0) return { x, y: z, tx, ty, o: 0, px, py, d: t };
    }
    return { x: me.x + Math.cos(this.yaw) * 24, y: me.y + Math.sin(this.yaw) * 24, tx: -1, ty: -1, o: 0, px, py, d: 99 };
  }
  // bloco onde se constrói: o que se aponta, ou o mais longe dentro do alcance
  placeTile() { const h = this.hit, me = this.G.me; if (h) { const x = h.o ? h.px : h.tx, y = h.o ? h.py : h.ty; if (x >= 0 && Math.hypot(x + 0.5 - me.x, y + 0.5 - me.y) <= PLAYER.placeReach) return { x, y }; } return { x: Math.floor(me.x + Math.cos(this.yaw) * 3), y: Math.floor(me.y + Math.sin(this.yaw) * 3) }; }
  project(x, y, h) { const v = this._v.set(x, this.height(x, y) + h, y); const d = v.distanceTo(this.cam.position); v.project(this.cam); return { x: (v.x + 1) / 2 * this.w, y: (1 - v.y) / 2 * this.hgt, on: v.z < 1 && v.z > -1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1, d }; }

  // ======================= por frame =======================
  light(dark, under) { // luzes vistas de cima
    const x = this.lmX, me = this.G.me, now = performance.now(), k = LM / LM_TILES, X0 = me.x - LM_TILES / 2, Y0 = me.y - LM_TILES / 2, G = this.G; U.uLM.value.set(X0, Y0, LM_TILES);
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.fillStyle = '#000'; x.fillRect(0, 0, LM, LM); x.globalCompositeOperation = 'lighter'; const day = 1 - dark * 0.9, amt = under === 1 ? 1 : Math.max(dark, under ? 0.5 : 0.25);
    const put = (lx, ly, r, c, a) => { const px = (lx - X0) * k, py = (ly - Y0) * k, R = r * k; if (px + R < 0 || py + R < 0 || px - R > LM || py - R > LM) return; x.globalAlpha = clamp(a, 0, 1); x.drawImage(this.glowTex(c), px - R, py - R, R * 2, R * 2); };
    for (const l of this.lights) put(l.x, l.y, l.r * 1.15 * (l.flick ? 1 + Math.sin(now / 90 + l.x) * 0.04 + Math.sin(now / 37 + l.y) * 0.02 : 1), l.c || 0xffa040, 0.95 * amt);
    for (const f of G.scene.flashes) put(f.x, f.y, (f.r || 4) * 1.2, 0xffc070, 1);
    for (const p of G.players) { if (p.f & 2) continue; const mine = p.id === G.myId; if (mine && this.fly < 0.3) continue; const q = mine ? me : this.plPos?.get(p.id) || p, a = mine ? G.aim : q.a ?? p.a; put(q.x, q.y, 3.8, 0xfff0d0, 0.6 * amt); x.save(); x.translate((q.x - X0) * k, (q.y - Y0) * k); x.rotate(a); x.globalAlpha = 0.9 * amt; x.drawImage(G.art.cone, 0, -12.5 * k, 12.5 * k, 25 * k); x.restore(); }
    for (const e of this.ents || []) if (e.k === 33 && e.f & 8) { const my = G.pred.car?.id === e.id, a = my ? G.scene.carA ?? e.a : e.a, q = my ? me : e; x.save(); x.translate((q.x + Math.cos(a) * 1.4 - X0) * k, (q.y + Math.sin(a) * 1.4 - Y0) * k); x.rotate(a); x.globalAlpha = clamp(1.25 * amt, 0, 1); for (let i = 0; i < 2; i++) x.drawImage(G.art.cone, 0, -11 * k, 19 * k, 22 * k); x.restore(); put(q.x + Math.cos(a) * 7, q.y + Math.sin(a) * 7, 8, 0xffe8c0, 0.9 * amt); put(q.x, q.y, 3, 0xffe8c0, 0.5 * amt); }
    for (const e of this.ents || []) if (e.k === PROJ.fogo) put(e.x, e.y, 5, 0xff8030, 0.8);
    x.globalAlpha = 1; this.lmTex.needsUpdate = true; return day;
  }
  glowTex(c) { let t = this.glowC.get(c); if (!t) { t = document.createElement('canvas'); t.width = t.height = 64; const x = t.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32), m = (v) => (v + 255) / 2 | 0, s = `${m(c >> 16)},${m(c >> 8 & 255)},${m(c & 255)}`; g.addColorStop(0, `rgba(${s},1)`); g.addColorStop(0.35, `rgba(${s},.75)`); g.addColorStop(0.75, `rgba(${s},.25)`); g.addColorStop(1, `rgba(${s},0)`); x.fillStyle = g; x.fillRect(0, 0, 64, 64); this.glowC.set(c, t); } return t; }
  brightAt(x, y) { let b = 0; for (const l of this.lights) { const d = Math.hypot(l.x - x, l.y - y); if (d < l.r) b += (1 - d / l.r); } return Math.min(1, b); }
  scan() { const G = this.G, w = G.world, me = G.me, L = [], C = [], V = [], R = 36, mx = Math.floor(me.x), my = Math.floor(me.y);
    for (let y = my - R; y <= my + R; y++) for (let x = mx - R; x <= mx + R; x++) { const o = w.getO(x, y); if (!o) continue; const def = OBJECTS[o]; if (o === O.BOLHAS) V.push([x + 0.5, y + 0.5]); if (def.light && !(def.powered && !G.powered.has(x + ',' + y))) L.push({ x: x + 0.5, y: y + 0.5, r: def.light, c: def.lightColor, o, flick: o === O.TOCHA || o === O.FOGUEIRA || o === O.FORJA || o === O.MERCADOR }); if (def.hp > 30 && def.built && Math.abs(x - mx) < 16 && Math.abs(y - my) < 16) { const f = w.getH(x, y) / def.hp; if (f < 0.85) C.push([x, y, f, o]); } }
    this.lights = L; this.cracks = C; this.vents = V; }
  atmosphere(dark, under, t) {
    const ph = phaseAt(this.G.clock), b = this.G.time.b && dark > 0.3 || this.G.time.fin, sick = !!this.G.meState?.rot, sunK = ph.k === 'dia' ? ph.frac : ph.k === 'amanhecer' ? -0.06 * (1 - ph.frac) : 1 + 0.06 * (ph.k === 'crepusculo' ? ph.frac : 1);
    const el = Math.sin(clamp(sunK, 0, 1) * Math.PI) * 1.02 + 0.13, az = -0.35 + sunK * 2.7, low = 1 - smooth(0.13, 0.55, el), S = this.sunDir = [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el) * 0.8 + 0.3];
    const mix = (a, c, k) => new THREE.Color(a).lerp(new THREE.Color(c), k); let top = mix(0x4f86c0, 0x54608e, low), hor = mix(0xb4ccd8, 0xeaa468, low); top.lerp(cssLin(b ? 0x1c0407 : 0x060914), dark); hor.lerp(cssLin(b ? 0x3c0a0c : 0x0c111c), dark); if (sick) { top.lerp(cssLin(0x3e4a22), 0.5 * (1 - dark * 0.7)); hor.lerp(cssLin(0x788248), 0.55 * (1 - dark * 0.85)); } const sea = under === 2, mask = this.G.inv?.armor?.[0]?.id === 'mascara'; const X = this.wx, gy = X.cloud * 0.85; if (!under && gy > 0.01) { const gr = cssLin(0x8a969c).lerp(cssLin(0x0a0d12), dark), fg = cssLin(0xaab4b6).lerp(cssLin(0x12161a), dark); top.lerp(gr, gy).lerp(fg, X.fog * 0.9); hor.lerp(gr, gy * 0.85).lerp(fg, X.fog * 0.95); if (this.flash > 0) { top.lerp(cssLin(0xdfe8ff), this.flash * 0.7); hor.lerp(cssLin(0xdfe8ff), this.flash * 0.55); } } if (sea) { hor.copy(cssLin(0x1c6a80)).lerp(cssLin(0x03141f), dark); top.copy(hor); } else if (under) { top.set(0x020204); hor.set(0x030306); }
    this.skyU.uTop.value.copy(top); this.skyU.uHor.value.copy(hor); this.skyU.uSun.value.set(...S).normalize(); this.skyU.uSunC.value.set(low > 0.5 ? 0xffa050 : 0xfff0c8); this.skyU.uNight.value = dark; this.skyU.uCloud.value = b ? 1 : 0; this.skyU.uCover.value = X.cloud; this.sky.visible = !under;
    const f = this.scene.fog; f.color.copy(hor); const far = Math.min(this.far, 64) * (1 + this.fly * 1.5), nightF = lerp(1, 0.75, dark); f.near = (sea ? -2 : under ? 4 : far * (sick ? 0.05 : 0.35)) * nightF; f.far = sea ? (mask ? 30 : 20) * (1 - dark * 0.2) + this.fly * 50 : under ? 30 + this.fly * 60 : far * (sick ? 0.7 : 1) * lerp(lerp(1, 0.75, X.rain), 0.3, X.fog) + (X.fog ? this.fly * 60 * X.fog : 0); if (!under) f.near *= 1 - X.fog; this.r.setClearColor(hor, 1);
    const k = this.bright, d = 1 - dark; this.hemi.color.copy(mix(0xd6e6f4, 0xf0c8a0, low)).lerp(cssLin(b ? 0xb04038 : 0x7088b8), dark); this.hemi.groundColor.copy(mix(0x8c8468, 0x7a5c48, low)).lerp(cssLin(b ? 0x4a1c1a : 0x30384c), dark); if (sea) { this.hemi.color.copy(cssLin(0x9fe4f0)); this.hemi.groundColor.copy(cssLin(0x3a7884)); } this.hemi.intensity = (sea ? lerp(0.16, 1.5, d) : under ? 0.11 : lerp(0.15, 1.75, d) * (1 - X.cloud * 0.22) + this.flash * 2.5) * k;
    this.sun.color.copy(mix(0xfff2d8, 0xffa060, low)); this.sun.intensity = sea ? d * 0.9 * k : under ? 0 : d * 2.7 * k * (sick ? 0.5 : 1) * (1 - X.cloud * 0.86); if (dark > 0.97 && !under) { this.sun.color.set(b ? 0xff5040 : 0x8fa8dc); this.sun.intensity = 0.22 * k; S[0] = -0.5; S[1] = 0.62; S[2] = 0.35; }
    const me = this.G.me, g = 4, sx = Math.round(me.x / g) * g, sz = Math.round(me.y / g) * g, l = Math.hypot(...S); this.sun.target.position.set(sx, 0, sz); this.sun.position.set(sx + S[0] / l * 70, S[1] / l * 70, sz + S[2] / l * 70); this.sun.target.updateMatrixWorld(); this.sunUp = d;
  }
  // chuva, raios, avião, meteorito e fumo dos acontecimentos
  sky3d(dt, t, me, under, B) {
    const G = this.G, X = this.wx, now = performance.now(), R = this.rain; R.visible = !under && X.rain > 0.02; if (R.visible) { const u = R.material.uniforms; u.uO.value.set(me.x, 0, me.y); u.uT.value = t; u.uA.value = X.rain * 0.8; u.uN.value = this.indoor(Math.floor(me.x), Math.floor(me.y)) ? 4.5 : 0.7; u.uC.value.copy(this.scene.fog.color).lerp(cssLin(0xe4eef4), 0.45 + 0.25 * (1 - this.skyU.uNight.value)); B.sky = 1;
      for (let i = 0; i < 26 * X.rain; i++) { const q = Math.floor(t * 7 + i * 0.37), x = me.x + (hash2(i, q, 8) - 0.5) * 18, z = me.y + (hash2(i, q, 9) - 0.5) * 18; if (this.indoor(Math.floor(x), Math.floor(z))) continue; const k = (t * 7 + i * 0.37) % 1, wt = WATER.has(G.world.getT(Math.floor(x), Math.floor(z))), y = wt ? -0.14 : this.height(x, z); B.free(x, y + 0.02 + k * 0.05, z, 0.03 + k * 0.1, 0.012, 0.03 + k * 0.1, 0xc8d8e0, 0.15, i); } }
    this.flash = Math.max(0, this.flash - dt * 3.2); for (const b of this.bolts) { b.t -= dt; b.l.visible = b.t > 0 && !under && (b.t * 20 | 0) % 3 !== 1; if (b.t > 0.28) this.flash = 1; }
    const far = (x, y) => Math.hypot(x - me.x, y - me.y); if (under) return; B.sky = 1;
    for (const e of G.events || []) if ((e.k === 'aviao' || e.k === 'meteorito') && !(G.plane && e.k === 'aviao' && now - G.plane.t < G.plane.d * 1000) && far(e.x, e.y) < 75) { const c = e.k === 'aviao' ? 0xd85838 : 0x6a6a70, h = this.height(e.x, e.y); for (let i = 0; i < 26; i++) { const u = (t * 0.09 + i / 26) % 1, s = 0.15 + u * 1.3; B.free(e.x + Math.sin(u * 5 + i) * u * 0.7 + u * u * 4, h + 0.9 + u * 19, e.y + Math.cos(u * 4 + i * 2) * u * 0.6, s, s, s, c, 0.25 * (1 - u), i); } }
    const P = G.plane; if (P) { const s = (now - P.t) / 1000, k = (s - P.d + 5) * 17, x = P.x + Math.cos(P.a) * k, z = P.y + Math.sin(P.a) * k; if (s > P.d + 7) G.plane = null;
      if (far(x, z) < 110) { B.base(x, 24, z, P.a, 1.7); B.joint(0, 0, 0).box(0, 0, 0, 1, 1.1, 6, 0x6c7660).box(0, 0.1, 2.9, 0.8, 0.8, 1, 0x59624e).box(0, 0.45, 2.2, 0.7, 0.4, 0.8, 0x2c4450, 0.2).box(0, 0.5, 0.5, 9, 0.16, 1.3, 0x77816a).box(0, 0.5, -2.8, 3, 0.12, 0.8, 0x77816a).box(0, 1.1, -2.9, 0.14, 1.3, 0.9, 0x59624e); for (const q of [-1, 1]) B.joint(q * 2.4, 0.3, 1.1).box(0, 0, 0, 0.5, 0.5, 1.2, 0x444c3c).box(0, 0, 0.7, 2 * Math.abs(Math.sin(t * 40)) + 0.2, 0.12, 0.05, 0x202020); }
      if (s > P.d - 5 && s < P.d) { const h = (P.d - s) / 5 * 23, w = Math.sin(t * 1.6) * 0.15; B.base(P.x, h, P.y, 0, 1); B.joint(0, 0.5, 0, w, 0, w).box(0, 0, 0, 0.94, 0.9, 0.94, 0x6a7448).box(0, 3, 0, 2.6, 0.25, 2.6, 0xd88838).box(0, 2.75, 0, 3.1, 0.3, 1.8, 0xe8dcc0).box(0, 2.75, 0, 1.8, 0.3, 3.1, 0xe8dcc0); for (const a of [-1, 1]) for (const c of [-1, 1]) B.box(a * 0.7, 1.6, c * 0.7, 0.03, 2.4, 0.03, 0x403828); } }
    const Z = G.meteor; if (Z) { const s = (now - Z.t) / 1000 / Z.d; if (s >= 1) G.meteor = null; else for (let i = 0; i < 16; i++) { const u = Math.max(0, 1 - s + i * 0.012), q = i ? 0.9 - i * 0.05 : 1.2; B.free(Z.x + u * 34, u * 40, Z.y + u * 14, q, q, q, i < 2 ? 0xfff0c0 : i < 7 ? 0xffa040 : 0xc04820, 2.4, t * 9 + i); } }
  }
  bolt(x, y) {
    let b = this.bolts.find(b => b.t <= 0); if (!b) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 6 * 2 * 14), 3)); const l = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xe8f0ff, fog: false, side: THREE.DoubleSide })); l.frustumCulled = false; this.scene.add(l); b = { l, t: 0 }; this.bolts.push(b); }
    const a = b.l.geometry.attributes.position, n = 14, me = this.G.me, d = Math.hypot(x - me.x, y - me.y) || 1, px = -(y - me.y) / d, pz = (x - me.x) / d; let k = 0, ox = 0, oy = 0; const P = []; for (let i = 0; i <= n; i++) { P.push([x + ox, i * 3.4, y + oy]); ox += (Math.random() - 0.5) * 3; oy += (Math.random() - 0.5) * 3; }
    for (let i = 0; i < n; i++) for (const q of [0, 1]) { const A = P[i], C = P[i + 1], w = q ? 0.05 : 0.1 + d * 0.004; for (const [s, e] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { const v = e ? C : A; a.setXYZ(k++, v[0] + px * w * s + q * 0.4, v[1], v[2] + pz * w * s); } } a.needsUpdate = true; b.t = 0.42; this.flash = Math.max(this.flash, 1 - d / 120);
  }
  state(id, x, y) { let a = this.anim.get(id); if (!a) { a = { x, y, w: Math.random() * 6, mv: 0 }; this.anim.set(id, a); } a.seen = this.frame; return a; }
  step(a, x, y, dt, k = 4.2) { const d = Math.hypot(x - a.x, y - a.y); if (d < 2) { a.w += d * k; a.mv = lerp(a.mv, clamp(d / Math.max(dt, 0.001) / 3, 0, 1), 1 - Math.exp(-dt * 10)); } a.x = x; a.y = y; }

  render(scene, dt, t, ents, plPos, vis) {
    const G = this.G, me = G.me, B = this.boxes, s = G.meState, now = performance.now(); this.frame++; this.ents = ents; this.plPos = plPos; U.uT.value = t;
    const lay = layerOf(me.y), under = lay > 2 ? 0 : lay, sea = under === 2, swim = sea || !under && !(me.z > 0) && G.world.getT(Math.floor(me.x), Math.floor(me.y)) === T.AGUA_FUNDA, dark = under === 1 ? 1 : G.time.fin ? 1 : darknessAt(G.clock);
    if ((this.scanT -= dt) < 0) { this.scanT = 0.15; this.scan(); } this.stream(); if (this.frame < 40 || !this.ready()) this.stream();
    { const W = this.wx, k = G.time.w || 'limpo', q = 1 - Math.exp(-dt * 0.45), to = { limpo: [0, 0, 0], nublado: [0.75, 0, 0], chuva: [1, 0.75, 0.08], trovoada: [1.1, 1, 0.12], nevoeiro: [0.7, 0, 1] }[k]; if (!W.on) { [W.cloud, W.rain, W.fog] = to; W.on = 1; } W.cloud = lerp(W.cloud, to[0], q); W.rain = lerp(W.rain, to[1], q); W.fog = lerp(W.fog, to[2], q); } U.uSea.value = sea ? 1 - dark * 0.85 : 0; this.atmosphere(dark, under, t); this.surf.visible = sea; this.surf.position.set(me.x, SURF, me.y); this.surfM.color.copy(cssLin(0x8fe0ee)).lerp(cssLin(0x16384a), dark); this.light(dark, under);
    // câmara
    const mine = G.players.find(p => p.id === G.myId), down = mine && mine.f & 1, lying = mine && mine.f & 4, dead = G.dead; const a = this.state('me', me.x, me.y); this.step(a, me.x, me.y, dt);
    const gy0 = this.height(me.x, me.y), eh = swim ? (sea ? dead ? 0.3 : 0.9 : 0.22 - gy0 + Math.sin(t * 1.7) * 0.05) : dead ? 0.25 : G.pred.car ? 1.2 : down ? 0.5 : lying ? 0.75 : mine && mine.f & 8 ? 0.95 : EYE; this.eyeH = lerp(this.eyeH, eh, 1 - Math.exp(-dt * 12)); if (me.z > 0) a.mv *= 0.8; if (G.pred.car) a.mv = 0; const bobK = this.S.get('balanco') * a.mv * (1 - this.fly); const gy = this.height(me.x, me.y); this.gy = this.gy == null || Math.abs(gy - this.gy) > 2 ? gy : lerp(this.gy, gy, 1 - Math.exp(-dt * 14));
    const cam = this.cam; this.shake = Math.max(0, this.shake - dt * 2.2); const sh = this.shake * this.shake * this.S.get('tremor') * 0.3;
    this._e.set(this.pitch + (Math.random() - 0.5) * sh, -this.yaw - Math.PI / 2 + (Math.random() - 0.5) * sh, Math.cos(a.w * 0.5) * 0.006 * bobK + (down || dead ? 0.35 : 0) + (Math.random() - 0.5) * sh); this._q.setFromEuler(this._e); this._v2.set(me.x, this.gy + (me.z || 0) + this.eyeH + Math.sin(a.w) * 0.035 * bobK, me.y);
    if (G.pred.car && this.myCar && scene.carA != null) { const [s, r] = SEATS[G.pred.car.s], A = scene.carA, F = s - 0.06; this._v2.set(me.x + Math.cos(A) * F - Math.sin(A) * r, this.myCar.y + 1.2, me.y + Math.sin(A) * F + Math.cos(A) * r); } else this.myCar = null; // sentado no carro
    const f = this.fly = vis; const fl = f * f * (3 - 2 * f); cam.fov = lerp(this.fov, 50, fl); if (fl > 0) { const hTop = this.hgt / 32 / G.zoom / 2 / Math.tan(50 * Math.PI / 360); this._v2.lerp(this._v.set(me.x, hTop, me.y), fl * fl); this._q.slerp(this._top, fl); } cam.position.copy(this._v2); cam.quaternion.copy(this._q); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); this.sky.position.copy(cam.position);
    U.uTorch.value = (sea ? Math.max(0.35, dark) : under ? 1 : Math.max(dark, this.indoor(Math.floor(me.x), Math.floor(me.y)) ? 0.5 : 0)) * (1 - smooth(0, 0.4, f)) * (dead ? 0.15 : 1);
    for (const c of this.chunks.values()) { const L = (c.cy / CHUNKS) | 0, own = L === lay, on = own || f < 0.12; if (c.roof) c.roof.visible = f < 0.12; if (c.obj) c.obj.visible = on; if (c.ground) c.ground.visible = on; if (c.water) c.water.visible = on; }
    for (let i = 0, L = [...scene.hitAnims].slice(-6); i < 6; i++) { const h = U.uHit.value[i], e = L[i]; if (!e) { h.z = -1; continue; } const q = (now - e[1]) / 260; if (q > 1) { scene.hitAnims.delete(e[0]); h.z = -1; continue; } const [hx, hy] = e[0].split(','); h.set(+hx, +hy, q); }
    // bonecos
    B.begin(); let bn = 0; let bh = null; const blob = (x, y, r) => { if (bn < 400 && !sea) { this._m.makeScale(r, 1, r).setPosition(x, (bh ?? this.height(x, y)) + 0.025, y); this.blob.setMatrixAt(bn++, this._m); } }; const far2 = (this.far + 2) ** 2;
    for (let e of ents) { bh = e.lo ? this.hAt(e) : null;
      const nd = e.k < 40 && e.k !== 33 ? Math.hypot(e.x - me.x, e.y - me.y) : 9; const md = sea ? e.k < 20 ? 1.75 : 1.3 : 1; if (nd < md && f < 0.3) { const qx = nd > 0.05 ? (e.x - me.x) / nd : Math.cos(this.yaw), qy = nd > 0.05 ? (e.y - me.y) / nd : Math.sin(this.yaw); e = { ...e, x: me.x + qx * md, y: me.y + qy * md }; } // nunca dentro dos olhos
      if ((e.x - me.x) ** 2 + (e.y - me.y) ** 2 > far2) continue; const y = this.hAt(e); B.sky = e.lo ? this.skyAt(e.x, e.y0) : this.skyAt(e.x, e.y); B.tint = null; B.addGlow = 0;
      if (e.k >= 40) { if (e.k === PROJ.acido) { const q = 1.1 + Math.sin(t * 20 + e.id) * 0.03; B.free(e.x, y + q, e.y, 0.22, 0.22, 0.22, 0xa8f040, 0.9, t * 8).free(e.x - 0.1, y + q + 0.06, e.y, 0.12, 0.12, 0.12, 0xd8ff80, 0.9, t * 5); } else if (e.k === PROJ.molotov) B.free(e.x, y + 1.3, e.y, 0.1, 0.24, 0.1, 0x4a8a3a, 0.1, t * 12).free(e.x, y + 1.48, e.y, 0.09, 0.12, 0.09, 0xffa030, 2); else if (e.k === PROJ.flecha) B.free(e.x, y + 1.2, e.y, 0.5, 0.04, 0.04, 0xa88050, 0, -e.a); continue; }
      if (e.k === 33) { const my = G.pred.car?.id === e.id, x = my ? me.x : e.x, z = my ? me.y : e.y, s2 = this.state(e.id, x, z); s2.a = my ? scene.carA ?? e.a : s2.a == null ? e.a : s2.a + wrap(e.a - s2.a) * (1 - Math.exp(-dt * 14)); const A = s2.a, ca = Math.cos(A), sa = Math.sin(A), ds = Math.hypot(x - (s2.px ?? x), z - (s2.pz ?? z)) < 2 ? (x - (s2.px ?? x)) * ca + (z - (s2.pz ?? z)) * sa : 0, da = wrap(A - (s2.pa ?? A)); s2.px = x; s2.pz = z; s2.pa = A; s2.sp = (s2.sp || 0) + ds / 0.29;
        const v = ds / Math.max(dt, 0.001), to = my && !G.pred.car.s ? scene.steer || 0 : Math.abs(v) > 0.5 ? clamp(da / Math.max(dt, 0.001) / v * 2.4, -1, 1) : 0; s2.st = lerp(s2.st || 0, to, 1 - Math.exp(-dt * 9)); s2.v2 = lerp(s2.v2 ?? v, v, 1 - Math.exp(-dt * 4)); const hf = this.height(x + ca, z + sa), hb = this.height(x - ca, z - sa), hl = this.height(x + sa * 0.7, z - ca * 0.7), hr = this.height(x - sa * 0.7, z + ca * 0.7), yy = (hf + hb) / 2, pt = Math.atan2(hb - hf, 2), rl = Math.atan2(hl - hr, 1.4);
        s2.y = s2.y == null ? yy : lerp(s2.y, yy, 1 - Math.exp(-dt * 18)); s2.pt = lerp(s2.pt || 0, pt, 1 - Math.exp(-dt * 12)); s2.rl = lerp(s2.rl || 0, rl, 1 - Math.exp(-dt * 12)); B.sky = this.skyAt(x, z); B.base(x, s2.y, z, A, 1, s2.pt, s2.rl); const who = []; for (const p of G.players) if (p.cr?.[0] === e.id && !(p.f & 2)) who[p.cr[1]] = p.c;
        car(B, { c: e.id % 4, in: my && f < 0.3, me: G.pred.car?.s, on: e.f & 8, who, hp: my ? G.pred.car.h / 300 : e.hp / 255, spin: s2.sp, steer: s2.st, dark: dark > 0.35, brake: my && G.pred.car.v > 0.5 && (scene.brake || false) }, t); blob(x, z, 2.4); if (my) this.myCar = s2; continue; }
      const st = this.state(e.id, e.x, e.y); this.step(st, e.x, e.y, dt, e.k === ZT.rei.id ? 2.4 : 4.4); st.k = e.k; st.a = st.a == null ? e.a : st.a + wrap(e.a - st.a) * (1 - Math.exp(-dt * 14)); let wet = WATER.has(G.world.getT(Math.floor(e.x), Math.floor(e.y))) ? -0.2 : 0;
      if (sea) { // a altura a que cada bicho nada é só visual: perto de alguém, vem à altura dele
        const d = Math.hypot(e.x - me.x, e.y - me.y), fish = e.k > 22, own = fish ? 0.7 + hash2(e.id, 3, 9) * 2.6 + Math.sin(t * 0.5 + e.id) * 0.5 : 0.25 + hash2(e.id, 3, 9) * 0.8, tgt = (e.k === 23 || e.k === 24) ? own : lerp((me.z || 0) + (fish ? 0.7 : -0.35), own, smooth(2.5, 9, d));
        let lo = fish ? 0.35 : 0.02; const o2 = G.world.getO(Math.floor(e.x), Math.floor(e.y)); if (o2 && OBJECTS[o2].solid) lo += 1.3; st.hb = st.hb == null ? Math.max(lo, tgt) : lerp(st.hb, Math.max(lo, tgt), 1 - Math.exp(-dt * 2.5)); wet = st.hb;
      }
      if (e.f & 1) { B.tint = [1, 0.9, 0.85, 0.65]; B.addGlow = 0.35; } else if (e.f & 16) { B.tint = [1, 0.3, 0.05, 0.35]; B.addGlow = 0.3; } else if (e.f & 4) { B.tint = [0.1, 0.8, 0.1, 0.28]; B.addGlow = 0.08; } else if (e.f & 32 && e.k < 20) { B.tint = [0.9, 0.05, 0.1, 0.35]; B.addGlow = 0.12; }
      if (e.k < 20) { const ty = ZT_BY_ID[e.k], sc = (ZLOOK[ty]?.s || 1) * (e.f & 8 ? 1 + 0.07 * Math.sin(t * 25) : 1); B.base(e.x, y + wet, e.y, st.a, sc, sea ? 0.45 : 0); zombie(B, ty, st.w, st.mv, Math.hypot(e.x - me.x, e.y - me.y) < 1.6, t + e.id); blob(e.x, e.y, sc * 0.95); } else if (e.k > 30) { const n = G.npcs.get(e.id), down = e.f & 64;
        if (e.k === 31) { B.base(e.x, y + wet + (down ? 0.14 : 0), e.y, st.a, 1, 0, down ? 1.45 : 0); dog(B, st.w * 1.3, down ? 0 : st.mv, t + e.id, { tame: e.f & 128, atk: e.f & 8, down }); blob(e.x, e.y, 0.6); }
        else { B.base(e.x, y + wet + (down ? 0.16 : 0), e.y, st.a, 1, down ? -1.5 : 0); folk(B, e, n, down ? { w: 0, mv: 0 } : st, t + e.id); blob(e.x, e.y, 0.9); } } else { const ty = ANIMAL_BY_ID[e.k]; const bs = e.f & 64 ? 0.55 : 1; B.base(e.x, y + wet, e.y, st.a, bs); animal(B, ty, st.w * 1.4, st.mv); if (e.f & 128) { const [cy, cz, cw] = { galinha: [0.4, 0.13, 0.13], ovelha: [0.7, 0.34, 0.3], vaca: [1.02, 0.66, 0.4] }[ty] || [0.5, 0.3, 0.3]; B.joint(0, cy, cz, 0.5).box(0, 0, 0, cw, 0.05, cw, 0x2f7ab8); } blob(e.x, e.y, (ty === 'coelho' || ty === 'galinha' ? 0.4 : 0.95) * bs); }
    }
    B.addGlow = 0; B.tint = null;
    // mortos a cair
    bh = null; for (const c of this.corpses) { if (Math.abs(c.y - me.y) > 200) { c.t = 9; continue; } c.t += dt; const q = Math.min(1, c.t / 0.45), y = (c.h ?? this.height(c.x, c.y)) - Math.max(0, c.t - 5) * 0.25; B.sky = this.skyAt(c.x, c.y); B.base(c.x, y + 0.12 * q, c.y, c.a, c.k < 20 ? ZLOOK[ZT_BY_ID[c.k]]?.s || 1 : 1, c.k < 20 ? -q * q * 1.5 : 0, c.k < 20 ? 0 : q * 1.5); if (c.k < 20) zombie(B, ZT_BY_ID[c.k], 0.6, 0, false, 0); else animal(B, ANIMAL_BY_ID[c.k], 0, 0); } this.corpses = this.corpses.filter(c => c.t < 7);
    // jogadores
    const seenH = new Set(), b3 = B;
    for (const p of G.players) {
      const mineP = p.id === G.myId; if (p.cr || mineP && f < 0.22 || p.f & 2) continue; const q = mineP ? { x: me.x, y: me.y, z: me.z, a: G.aim } : plPos.get(p.id) || p; if ((q.x - me.x) ** 2 + (q.y - me.y) ** 2 > far2 || layerOf(q.y) !== lay) continue;
      const st = this.state('p' + p.id, q.x, q.y); this.step(st, q.x, q.y, dt); const o = scene.plObjs.get(p.id), deep = !sea && !(q.z > 0) && G.world.getT(Math.floor(q.x), Math.floor(q.y)) === T.AGUA_FUNDA, gear = p.dv | 0, y = deep ? -1.45 + Math.sin(t * 1.7 + p.id) * 0.05 : this.hAt(q) + (q.z || 0), it = p.it && G.items[p.it], flat = p.f & 5, sw = o?.swing > 0 ? Math.sin(clamp(1 - o.swing / 0.14, 0, 1) * Math.PI) : 0; B.sky = this.skyAt(q.x, q.y); if (p.f & 32) { B.tint = [1, 0.6, 0.3, 0.25]; } else B.tint = null;
      B.base(q.x, y + (flat ? 0.16 : p.f & 8 ? 0.1 : 0), q.y, q.a, 1, flat ? -1.5 : p.f & 8 ? 0.9 : sea ? 0.25 + st.mv * 0.75 : 0); human(B, p.c, st.w, { move: flat ? 0 : 0.3 + st.mv * 0.7 > 0.32 ? st.mv : 0, hold: !!it && !flat, two: it?.kind === 'ranged', sw }); if (gear & 1) b3.joint(0, 1.43, 0).box(0, 0.18, 0.15, 0.25, 0.13, 0.06, 0x60c0d8, 0.15).box(0, 0.18, 0, 0.29, 0.05, 0.3, 0x20262a); if (gear & 2) b3.joint(0, 0.8, 0, 0.04).box(-0.09, 0.3, -0.3, 0.15, 0.56, 0.15, 0xe0b040).box(0.09, 0.3, -0.3, 0.15, 0.56, 0.15, 0xe0b040); bh = q.lo ? this.hAt(q) : null; blob(q.x, q.y, 0.9); B.tint = null;
      if (it && !flat) { let m = this.held.get(p.id); if (!m) { m = new THREE.Mesh(this.geo(p.it), this.mItem); m.castShadow = true; this.scene.add(m); this.held.set(p.id, m); } m.geometry = this.geo(p.it); const ca = Math.cos(q.a), sa = Math.sin(q.a), fw = 0.62 - sw * 0.1, sd = it.kind === 'ranged' ? 0.12 : 0.29; m.position.set(q.x + ca * fw - sa * sd, y + 1.18 - sw * 0.3, q.y + sa * fw + ca * sd); m.rotation.set(0, Math.PI - q.a + Math.PI, 0, 'YXZ'); if (it.kind === 'melee') { m.rotation.z = -0.1 - sw * 1.4; } if (sea) m.rotation.x = 0; m.scale.setScalar(it.kind === 'place' ? 0.35 : 0.62); if (it.kind === 'rod') m.rotation.z = p.fb ? 0.25 : 0.7; m.visible = true; seenH.add(p.id); }
    }
    for (const [id, m] of this.held) if (!seenH.has(id)) { if (!G.players.some(p => p.id === id)) { this.scene.remove(m); this.held.delete(id); } else m.visible = false; }
    this.blob.count = bn; this.blob.instanceMatrix.needsUpdate = true; this.blob.visible = dark > 0.5 || !this.shadowQ;
    for (const l of this.lines) l.visible = false; let ln = 0;
    // linha e boia de quem está a pescar
    for (const p of G.players) { if (!p.fb) continue; const mp = p.id === G.myId, q = mp ? me : plPos.get(p.id) || p, a2 = mp ? this.yaw : q.a, [bx, by, bt] = p.fb, by0 = -0.14 + (bt ? -0.13 + Math.sin(t * 22) * 0.06 : Math.sin(t * 2 + bx) * 0.025); B.sky = 1;
      const v3 = new THREE.Vector3(...RODTIP), m = this.held.get(p.id); let l = this.lines[ln++]; if (!l) { const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(48), 3)); l = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xe8ecec })); l.frustumCulled = false; this.scene.add(l); this.lines.push(l); }
      if (mp && f < 0.05) { this.vItem.updateWorldMatrix(true, false); this.vItem.localToWorld(v3).project(this.vc); cam.updateMatrixWorld(); const tip = new THREE.Vector3(v3.x, v3.y, 0.5).unproject(cam).sub(cam.position).normalize(); v3.copy(cam.position).addScaledVector(tip, 1.5); } else if (m?.visible) { m.updateWorldMatrix(true, false); m.localToWorld(v3); } else v3.set(q.x + Math.cos(a2), 1.6, q.y + Math.sin(a2));
      const sx = v3.x, sy = v3.y, sz = v3.z, n = 16, lp = l.geometry.attributes.position; l.visible = true; B.free(bx, by0, by, 0.1, 0.12, 0.1, 0xf4f0e6).free(bx, by0 + 0.09, by, 0.1, 0.08, 0.1, 0xd83a2c, 0.1);
      for (let i = 0; i < n; i++) { const u = i / (n - 1), sag = bt ? 0 : Math.sin(u * Math.PI) * 0.5 * (1 - u * 0.3); lp.setXYZ(i, lerp(sx, bx, u), Math.max(-0.12, lerp(sy, by0 + 0.14, u) - sag), lerp(sz, by, u)); } lp.needsUpdate = true;
      if (bt && Math.random() < 0.4) scene.particles.push({ x: bx, y: by, vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.5) * 3, life: 0.35, max: 0.35, c: 0xbfe8f8, s: 2 }); }
    // bolhas das fendas, da respiração, e partículas a boiar
    if (sea) { B.sky = 1;
      for (const [x, y] of this.vents || []) { if (Math.abs(x - me.x) > 24 || Math.abs(y - me.y) > 24) continue; const h = this.height(x, y); for (let i = 0; i < 9; i++) { const u = (t * 0.33 + i / 9 + hash2(x | 0, i, 5)) % 1, s = 0.06 + hash2(i, y | 0, 6) * 0.12; B.free(x + Math.sin(t * 2 + i * 2) * 0.16 * u, h + u * (SURF - h), y + Math.cos(t * 1.7 + i) * 0.16 * u, s, s, s, 0xd4f6ff, 0.35); } }
      for (const p of G.players) { if (p.f & 2 || layerOf(p.y) !== 2) continue; const mp = p.id === G.myId, q = mp ? me : plPos.get(p.id) || p, a2 = mp ? this.yaw : q.a, h = this.height(q.x, q.y) + (q.z || 0) + 0.9; for (let i = 0; i < 4; i++) { const u = (t * 0.45 + i * 0.07) % 1; if (u > 0.6) continue; const s = (0.03 + i * 0.012) * (mp ? 0.45 : 1), r = mp ? 0.8 : 0.45; B.free(q.x + Math.cos(a2) * r + Math.sin(t * 5 + i) * 0.05 + i * 0.03, h + u * 3 - (mp ? 0.35 : 0), q.y + Math.sin(a2) * r, s, s, s, 0xd4f6ff, 0.3); } }
      for (let i = 0; i < 70; i++) { const gx = Math.floor(me.x / 14), gz = Math.floor(me.y / 14), X = (hash2(i, 1, 77) * 14 - me.x % 14 + 21) % 14 - 7 + me.x, Z = (hash2(i, 2, 77) * 14 - me.y % 14 + 21) % 14 - 7 + me.y; B.free(X, 0.3 + (hash2(i, 3, 77) * 6 + t * 0.05) % 6, Z, 0.018, 0.018, 0.018, 0xbfe0d8, 0.12); } }
    this.sky3d(dt, t, me, under, B);
    // itens no chão
    let dn = 0; for (const d of G.drops) { if ((d.x - me.x) ** 2 + (d.y - me.y) ** 2 > 900 || layerOf(d.y) !== lay) continue; let m = this.drops[dn]; if (!m) { m = new THREE.Mesh(this.geo('backpack'), this.mItem); m.castShadow = true; this.scene.add(m); this.drops.push(m); } m.geometry = this.geo(d.bp ? 'backpack' : d.it); m.visible = true; m.scale.setScalar(d.bp ? 0.6 : 0.36); m.position.set(d.x, this.height(d.x, d.y) + 0.32 + Math.sin(t * 2.4 + d.x * 3) * 0.05, d.y); m.rotation.set(0, t * 1.1 + d.x * 5, 0); dn++; } for (; dn < this.drops.length; dn++) this.drops[dn].visible = false;
    // partículas, sangue, rachas, riscos de tiro
    B.sky = this.skyAt(me.x, me.y);
    for (const p of scene.particles) { if (p.h == null) { p.h = 0.5 + Math.random() * 0.8; p.vh = p.vy < -1 && p.vx === 0 ? 1.6 : Math.random() * 3.2; if (p.vh === 1.6 && p.vx === 0) { p.h = 0.15 + Math.random() * 0.5; p.rise = 1; } p.hot = (p.c >> 16) > 0xe0 && (p.c & 255) < 0x60; } p.h += p.vh * dt; if (!p.rise) { p.vh -= 9 * dt; if (p.h < 0.03) { p.h = 0.03; p.vh = 0; p.vx *= 0.5; p.vy *= 0.5; } } const q = p.s * 0.022 * (0.4 + 0.6 * p.life / p.max); B.free(p.x, (p.lo || 0) * FLOOR_H + this.height(p.x, p.y) + p.h, p.y, q, q, q, p.c, p.hot ? 1.6 : 0.04, p.x * 9); }
    for (const d of scene.decals) { const q = d.r / 15, y = this.height(d.x, d.y); if (Math.abs(d.x - me.x) < 30 && Math.abs(d.y - me.y) < 30) B.free(d.x, y + 0.004 + (d.r % 1) * 0.004, d.y, q, 0.014, q, d.c, 0, d.r).free(d.x + q * 0.5, y + 0.004, d.y + q * 0.25, q * 0.6, 0.012, q * 0.6, d.c, 0, d.r * 2); }
    for (const [x, y, q, o] of this.cracks) { const n = q < 0.3 ? 5 : q < 0.6 ? 3 : 2, h = this.height(x + 0.5, y + 0.5), full = BLOCKS[o] || DOORS.has(o); if (!full) continue; for (let d = 0; d < 4; d++) { const [dx, dy] = DIRS[d]; if (this.full(x + dx, y + dy)) continue; for (let i = 0; i < n; i++) { const u = (hash2(x + i, y, d + 110) - 0.5) * 0.7, v = 0.3 + hash2(x, y + i, d + 115) * 1.8, L = 0.18 + hash2(i, x, y) * 0.3; B.free(x + 0.5 + dx * 0.535 - dy * u, h + v, y + 0.5 + dy * 0.535 + dx * u, dx ? 0.012 : 0.05, L, dy ? 0.012 : 0.05, 0x120c08).free(x + 0.5 + dx * 0.535 - dy * (u + 0.07), h + v + L * 0.5, y + 0.5 + dy * 0.535 + dx * (u + 0.07), dx ? 0.012 : 0.16, 0.05, dy ? 0.012 : 0.16, 0x120c08); } } }
    for (const r of scene.tracers) { const my = r.own, x1 = r.x1, y1 = r.y1, L = Math.hypot(r.x2 - x1, r.y2 - y1), a2 = Math.atan2(r.y2 - y1, r.x2 - x1), h = this.height(x1, y1) + (sea ? (me.z || 0) + 0.75 : 1.3), off = my ? 0.14 : 0; B.free((x1 + r.x2) / 2 - Math.sin(a2) * off, h, (y1 + r.y2) / 2 + Math.cos(a2) * off, L, r.c === 0xc0a070 ? 0.03 : 0.018, 0.02, r.c, r.c === 0xc0a070 ? 0.1 : 2, -a2); }
    for (const p of G.pings) if (layerOf(p.y) === lay) { const y = this.height(p.x, p.y), b2 = Math.sin(t * 6) * 0.1; B.free(p.x, y + 2.2 + b2, p.y, 0.3, 0.3, 0.3, 0xffe040, 1.2, t * 3).free(p.x, y + 1, p.y, 0.05, 2, 0.05, 0xffe040, 0.8); }
    B.end();
    // halos
    const hp = this.halo.geometry.attributes.position, hc = this.halo.geometry.attributes.color; let hn = 0; for (const l of this.lights) { if (hn >= 120) break; if (l.o === O.MERCADOR) continue; const o = l.o, h = o === O.TOCHA ? 1.28 : o === O.FOGUEIRA ? 0.4 : o === O.HOLOFOTE ? 2.15 : o === O.PURIFICADOR || o === O.CORACAO ? 1.5 : o === O.COGUMELO ? 0.3 : o === O.ESCADA ? 2.6 : o === O.MERCADOR ? 1.8 : o === O.LUZ_ACESA || o >= O.PILAR_PEIXE && o <= O.PILAR_ANCORA_ON ? 1 : 0.5; hp.setXYZ(hn, l.x, this.height(l.x, l.y) + h, l.y); const c = col3(l.c || 0xffa040), k = 0.28 + 0.5 * dark + (l.flick ? Math.sin(now / 80 + l.x * 7) * 0.06 : 0); hc.setXYZ(hn, c[0] * k, c[1] * k, c[2] * k); hn++; } this.halo.geometry.setDrawRange(0, hn); hp.needsUpdate = hc.needsUpdate = true;
    // alvo e construção
    const held = G.held(), hd = held && G.items[held.id], placing = hd?.kind === 'place' && f < 0.06 && !dead && !G.pred.car; this.sel.visible = false; this.ghost.visible = false; const H = this.hit;
    if (placing) { const c = this.placeTile(); if (this.ghostO !== hd.obj) { this.ghostO = hd.obj; this.ghost.geometry.dispose(); this.ghost.geometry = this.ghostGeo(hd.obj); } const ok = scene.canPlace(c, hd.obj); this.ghost.visible = !(H?.o && OBJECTS[H.o].interact); this.ghost.position.set(c.x + 0.5, this.height(c.x + 0.5, c.y + 0.5), c.y + 0.5); this.ghost.rotation.y = DOORS.has(hd.obj) && (this.wallish(c.x, c.y - 1) || this.wallish(c.x, c.y + 1)) ? Math.PI / 2 : 0; this.ghostM.emissive.set(ok ? 0x1e6a24 : 0x8a1810); this.sel.material.color.set(ok ? 0x80ff80 : 0xff5040); this.sel.visible = true; this.sel.scale.set(1.01, 0.04, 1.01); this.sel.position.set(c.x + 0.5, this.ghost.position.y + 0.03, c.y + 0.5); }
    else if (H && H.o && f < 0.06 && Math.hypot(H.x - me.x, H.y - me.y) <= 2.4) { const h = this.full(H.tx, H.ty) ? WALL_H : AIM[H.o][0]; this.sel.visible = true; this.sel.material.color.set(G.build && OBJECTS[H.o].built ? 0xffc040 : 0xffffff); this.sel.material.opacity = 0.45; const r = Math.min(1.02, AIM[H.o][1] * 2 + 0.16); this.sel.scale.set(r, h + 0.04, r); this.sel.position.set(H.x, this.height(H.x, H.y) + h / 2, H.y); }
    if (this.frame % 120 === 0) for (const [id, st] of this.anim) if (st.seen < this.frame - 100) this.anim.delete(id);
    // desenhar
    const r = this.r; r.info.reset(); if (this.shadowQ && this.sun.intensity > 0.3 && (this.shadowQ > 1 || this.frame % 2 === 0 || this.frame < 5)) r.shadowMap.needsUpdate = true; else if (this.shadowQ && this.frame % 20 === 0) r.shadowMap.needsUpdate = true; this.sun.castShadow = this.shadowQ > 0 && this.sun.intensity > 0.3;
    r.clear(); r.render(this.scene, cam);
    if (f < 0.05 && !dead && !lying && !(G.pred.car && (!G.pred.car.s || hd?.kind !== 'ranged'))) { this.viewmodel(dt, t, a, dark, mine, hd, held); r.clearDepth(); r.render(this.vs, this.vc); }
  }
  ghostGeo(o) { let m = MOLDS[o]?.[0]; if (!m) { const k = new Mold(); if (o == null) k.box(0, -0.06, 0, 1, 0.08, 1, 0x9a7044); else k.box(0, 0, 0, 1, WALL_H, 1, BLOCKS[o]?.c ?? 0xaaaaaa); m = k.done(); } const n = m.length / STRIDE, p = new Float32Array(n * 3), q = new Float32Array(n * 3), c = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { p[i * 3 + k] = m[i * STRIDE + k]; q[i * 3 + k] = m[i * STRIDE + 3 + k]; c[i * 3 + k] = m[i * STRIDE + 6 + k]; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; }
  // mãos e item na primeira pessoa
  viewmodel(dt, t, a, dark, mine, it, held) {
    const H = this.hands, c = mine?.c || 0, s = this.G.meState; if (this.armC !== c) { this.armC = c; for (const g of this.arms) { g.clear(); const add = (y, w, h, d, col) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert({ color: col })); m.position.y = y; g.add(m); }; add(0, 0.1, 0.13, 0.1, SKIN[c]); add(-0.14, 0.095, 0.16, 0.095, SKIN[c]); add(-0.42, 0.13, 0.42, 0.13, PLAYER_COLORS[c]); } }
    const id = held?.id || null; if (id !== this.vId) { this.vId = id; this.equip = 0; if (id) this.vItem.geometry = this.geo(id); } this.equip = Math.min(1, (this.equip ?? 1) + dt * 5); this.sw = Math.min(1, this.sw + dt / 0.3); this.use = Math.min(1, this.use + dt / 0.45); this.recoil = Math.max(0, this.recoil - dt * 6);
    const k = this.S.get('balanco') * a.mv, bx = Math.cos(a.w * 0.5) * 0.02 * k, by = -Math.abs(Math.sin(a.w * 0.5)) * 0.025 * k, e = this.sw, sw = e < 1 ? Math.sin(Math.sqrt(e) * Math.PI) : 0, wind = e < 1 ? Math.sin(e * Math.PI) : 0, use = this.use < 1 ? Math.sin(this.use * Math.PI) : 0, rl = s?.rl ? Math.sin(s.rl * Math.PI) : 0;
    const kind = it?.kind, gun = kind === 'ranged', R = this.arms[0], L = this.arms[1], V = this.vItem; H.position.set(bx, by - (1 - this.equip) * 0.5 - rl * 0.22, this.recoil * 0.07); H.rotation.set(this.recoil * 0.1 - rl * 0.5, 0, 0); V.visible = !!id; L.visible = gun || !id;
    if (gun) { const bow = it.bow; V.scale.setScalar(bow ? 0.62 : id === 'pistola' ? 0.36 : 0.62); V.position.set(bow ? 0.24 : 0.25, bow ? -0.18 : -0.21, -0.62); V.rotation.set(0, bow ? 0.5 : Math.PI / 2 + 0.06, bow ? 0.15 : 0.03, 'YXZ'); R.position.set(0.25, bow ? -0.18 : -0.32, bow ? -0.62 : -0.48); R.rotation.set(-1.05, 0, -0.12); L.position.set(bow ? 0.02 : 0.14, bow ? -0.24 : -0.33, bow ? -0.45 : id === 'pistola' ? -0.5 : -0.74); L.rotation.set(-1.1, 0, 0.5); }
    else if (kind === 'rod') { const fb = mine?.fb, pull = fb?.[2] ? 0.12 + Math.sin(t * 30) * 0.03 : 0; this.lift = lerp(this.lift || 0, fb ? 0.1 - pull : 0.5, 1 - Math.exp(-dt * 8)); V.scale.setScalar(0.62); V.position.set(0.26, -0.2 + wind * 0.08, -0.5); V.rotation.set(0, Math.PI / 2 + 0.16, this.lift + wind * 0.7, 'YXZ'); R.position.set(0.27, -0.3 + wind * 0.06, -0.44); R.rotation.set(-1.0, 0, -0.12); }
    else if (id) { const mel = kind === 'melee' || kind === 'hoe', pl = kind === 'place'; V.scale.setScalar(mel ? 0.46 : pl ? (BLOCKS[it.obj] || DOORS.has(it.obj) ? 0.13 : 0.3) : 0.3); const ux = use * -0.18, uy = use * 0.1; if (mel) { V.position.set(0.36 - sw * 0.34, -0.17 - sw * 0.12 + wind * 0.05, -0.62 - wind * 0.12); V.rotation.set(-0.35 - sw * 0.9, Math.PI / 2 + 0.35, -0.1, 'YXZ'); R.position.set(0.34 - sw * 0.34, -0.33 - sw * 0.05, -0.52 - wind * 0.1); } else { V.position.set(0.3 + ux - sw * 0.2, -0.2 + uy, -0.55 - wind * 0.15); V.rotation.set(0.1 + use * 0.5, -0.35 + (pl ? 0.5 : 0), 0, 'YXZ'); R.position.set(0.31 + ux - sw * 0.2, -0.34 + uy, -0.52 - wind * 0.15); } R.rotation.set(-0.95 - sw * 0.5, 0, -0.2 + sw * 0.5); }
    else { R.position.set(0.3 - sw * 0.24, -0.33 + wind * 0.12, -0.55 - wind * 0.25); R.rotation.set(-1.15 - wind * 0.3, 0, -0.15 + sw * 0.3); L.position.set(-0.3, -0.36, -0.55); L.rotation.set(-1.15, 0, 0.15); }
    const me = this.G.me, sky = this.skyAt(me.x, me.y), b = Math.max((1 - dark) * (0.35 + 0.65 * sky), this.brightAt(me.x, me.y) * 0.9, dark * 0.2); this.vh.intensity = (0.35 + b * 1.7) * this.bright; this.vd.intensity = b * 1.9 * this.bright; this.vh.color.copy(this.hemi.color).lerp(cssLin(0xffffff), 0.5);
  }
  // chamadas pelos efeitos da cena
  died(x, y, lo) { let best = null, bd = 1.2; for (const [id, st] of this.anim) if (st.k && !st.dead) { const d = Math.hypot(st.x - x, st.y - y); if (d < bd) { bd = d; best = st; } } if (best) { best.dead = true; if (best.k !== ZT.explosivo.id) this.corpses.push({ k: best.k, x, y, a: best.a || 0, t: 0, h: lo ? this.height(x, y - lo.s) + lo.n * FLOOR_H : undefined }); if (this.corpses.length > 30) this.corpses.shift(); } }
  sees(x, y) { const me = this.G.me; return lineOfSight(this.G.world, me.x, me.y, x, y); }
}
