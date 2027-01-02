// Cultivos: cada um tem três blocos seguidos (rebento, a crescer, maduro). Partilhado pelo anfitrião e pelo ecrã.
import { O, T } from './constants.js';
export const CROPS = {
  trigo: { o: O.TRIGO_1, name: 'Trigo', seed: 'sementes_trigo', out: 'trigo', n: [2, 4], time: 620, color: 0xe0bc50 },
  cenoura: { o: O.CENOURA_1, name: 'Cenouras', seed: 'sementes_cenoura', out: 'cenoura', n: [2, 3], time: 520, color: 0xe87828 },
  tomate: { o: O.TOMATE_1, name: 'Tomates', seed: 'sementes_tomate', out: 'tomate', n: [2, 4], time: 760, again: 300, color: 0xd83a2c },
  batata: { o: O.BATATA_1, name: 'Batatas', seed: 'sementes_batata', out: 'batata', n: [3, 5], time: 840, color: 0xb89058 },
};
export const CROP_OF = new Map(); // bloco → [cultivo, fase 0–2]
for (const c of Object.values(CROPS)) for (let i = 0; i < 3; i++) CROP_OF.set(c.o + i, [c, i]);
export const CROP_BY_SEED = Object.fromEntries(Object.entries(CROPS).map(([k, c]) => [c.seed, { k, ...c }]));
export const SOIL = new Set([T.HORTA, T.HORTA_MOLHADA]);
export const TILLABLE = new Set([T.RELVA, T.FLORESTA, T.LAMA, T.ERVA_SECA]);
export const DRY_TIME = 420;     // segundos que a terra regada fica molhada
// animais da quinta: o que comem, o que dão e de quanto em quanto tempo
export const LIVESTOCK = {
  galinha: { out: 'ovo', every: 210, lay: true, verb: '' },
  ovelha: { out: 'la', every: 520, n: 3, verb: 'Tosquiar' },
  vaca: { out: 'leite', every: 380, n: 2, verb: 'Ordenhar' },
};
export const FEED = new Set(['trigo', 'racao', 'cenoura']);
export const FED_TIME = 1080;    // um dia inteiro
