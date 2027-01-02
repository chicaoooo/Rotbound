// Estruturas (casas, bunkers, quintas…) desenhadas no Tiled: https://www.mapeditor.org
// Os mapas estão em shared/data/estruturas/*.tmj e usam o conjunto de blocos rotbound.tsj.
// O gerador escolhe um mapa conforme o bioma (biomas.json), roda-o/espelha-o ao acaso e copia-o para o chunk.
//
// Cada bloco do conjunto tem uma propriedade «letra» (o nome aparece no Tiled). Célula vazia = limpa os
// objetos e mantém o terreno. Propriedades do mapa: «chao» (terreno do interior) e «campo» (terreno dos
// cultivos), com um nome de T em constants.js. Tamanho máximo: 30 × 30 blocos.
// Camadas a mais são os andares de cima (até dois). Cada andar sobe-se pela «Escada» do andar de baixo.
import { T, O } from './constants.js';

export const TEMPLATES = {};   // nome → { floor, field, rows }
export const BY_BIOME = {};    // bioma → [[nome, peso], …]
export const CHANCE = {};      // bioma → [probabilidade de um chunk ter estruturas, quantas tenta]

// d = { tileset, biomas, mapas: { nome: mapa do Tiled } }
export function loadStructures(d) {
  const letters = new Map();
  for (const t of d.tileset.tiles) { const p = (t.properties || []).find(p => p.name === 'letra'); if (p) letters.set(t.id, p.value); }
  for (const o of [TEMPLATES, BY_BIOME, CHANCE]) for (const k of Object.keys(o)) delete o[k];
  for (const [name, m] of Object.entries(d.mapas)) {
    const layer = m.layers.find(l => l.type === 'tilelayer' && Array.isArray(l.data));
    if (!layer) throw new Error(`Estrutura «${name}»: no Tiled, grava o mapa em JSON com o formato de camada CSV.`);
    if (m.width > 30 || m.height > 30) throw new Error(`Estrutura «${name}»: o tamanho máximo é 30 × 30 blocos.`);
    const first = m.tilesets[0].firstgid; const read = (layer) => { const rows = [];
    for (let y = 0; y < m.height; y++) {
      let r = '';
      for (let x = 0; x < m.width; x++) { const g = layer.data[y * m.width + x] & 0x1fffffff; r += g ? letters.get(g - first) ?? ' ' : ' '; }
      rows.push(r);
    } return rows; }, rows = read(layer);
    const prop = (k) => { const v = (m.properties || []).find(p => p.name === k)?.value; if (v && T[v] == null) throw new Error(`Estrutura «${name}»: terreno desconhecido «${v}».`); return v ? T[v] : null; };
    const up = m.layers.filter(l => l !== layer && l.type === 'tilelayer' && Array.isArray(l.data)).map(read);
    TEMPLATES[name] = { floor: prop('chao'), field: prop('campo'), rows, up }; // up: 1.º e 2.º andar (camadas seguintes do mapa)
  }
  for (const [b, v] of Object.entries(d.biomas)) {
    for (const [n] of v.estruturas) if (!TEMPLATES[n]) throw new Error(`biomas.json: não existe o mapa «${n}.tmj».`);
    BY_BIOME[b] = v.estruturas; CHANCE[b] = [v.chance, v.tentativas];
  }
}

export function transform(rows, rot, mirror) {
  const w = Math.max(...rows.map(r => r.length));
  let g = rows.map(r => r.padEnd(w, ' ').split(''));
  if (mirror) g = g.map(r => r.reverse());
  for (let k = 0; k < rot; k++) {
    const h = g.length, ww = g[0].length;
    const n = [];
    for (let x = 0; x < ww; x++) { const row = []; for (let y = h - 1; y >= 0; y--) row.push(g[y][x]); n.push(row); }
    g = n;
  }
  return g;
}

const OUTDOOR = new Set([' ', 'f', 's', 'T', 'k', 'K', 'p', 'r', 'o', 'v', 'a', 'g']);
export const CELL = {
  '#': () => O.PAREDE_VELHA, 'B': () => O.PAREDE_BETAO, 'f': () => O.CERCA, 's': () => O.SACOS, 'T': () => O.TENDA, 'p': () => O.CULTIVO,
  'c': (r) => r < 0.7 ? O.CAIXOTE : 0, 'C': () => O.CAIXOTE, 'e': (r) => r < 0.85 ? O.ESTANTE : 0, 'b': () => O.CAMA_VELHA, 't': () => O.MESA,
  'm': () => O.ARMARIO_MED, 'x': (r) => r < 0.8 ? O.CAIXA_MILITAR : 0, 'g': () => O.BOMBA_GAS, 'k': (r) => r < 0.6 ? O.CARRO : 0,
  'j': () => O.JANELA, 'S': () => O.ESCADA_CASA,
  'K': () => O.CARRO_AVARIADO, 'n': (r) => r < 0.5 ? O.PLACA : 0, 'r': () => O.ROCHA, 'o': () => O.FERRO, 'v': () => O.CARVAO,
};
export const isOutdoor = (ch) => OUTDOOR.has(ch);
