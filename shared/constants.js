// Rotbound — constantes partilhadas entre anfitrião (simulação) e clientes (ecrã).
export const VERSION = '0.8.0';
export const TILE = 32;            // píxeis por bloco
export const CHUNK = 32;           // blocos por chunk
export const WORLD = 2048;         // blocos por lado
export const CHUNKS = WORLD / CHUNK;
export const CENTER = WORLD / 2;
// As camadas ficam na mesma grelha, cada uma WORLD blocos abaixo da anterior:
// 0 = superfície, 1 = subsolo (caves.js), 2 = fundo dos lagos (sea.js)
export const WORLD_H = WORLD * 5;      // superfície, cavernas, fundo dos lagos, 1.º andar e 2.º andar
export const CHUNKS_H = CHUNKS * 5;
export const layerOf = (y) => y < WORLD ? 0 : Math.min(4, Math.floor(y / WORLD));
export const isUp = (y) => y >= WORLD * 3;     // andares de cima das casas
export const levelOf = (l) => l > 2 ? l - 2 : 0; // andar a que corresponde a camada
export const openAir = (l) => !l || l > 2;     // a rua e os andares veem-se uns aos outros
export const FLOOR_H = 2.7;                    // altura de um andar
// y no referencial de outra camada, quando as duas são rua ou andares
export const relY = (y, my) => { const a = layerOf(y), b = layerOf(my); return a !== b && openAir(a) && openAir(b) ? y + (b - a) * WORLD : y; };
export const isUnder = (y) => y >= WORLD && y < WORLD * 3;      // qualquer camada que não seja a superfície
export const isSea = (y) => y >= WORLD * 2 && y < WORLD * 3;    // debaixo de água
export const TICK_RATE = 20;       // ticks de simulação por segundo
export const DT = 1 / TICK_RATE;
export const ACTIVE_CHUNK_RADIUS = 3;
export const PORT = 7777;
export const DISCOVERY_PORT = 7778;
export const MAX_PLAYERS = 4;

// Ciclo do dia (segundos reais) — total 18 min
export const PHASES = [
  { k: 'amanhecer', name: 'Amanhecer', dur: 60 },
  { k: 'dia', name: 'Dia', dur: 600 },
  { k: 'crepusculo', name: 'Crepúsculo', dur: 60 },
  { k: 'noite', name: 'Noite', dur: 360 },
];
export const DAY_LENGTH = PHASES.reduce((a, p) => a + p.dur, 0);

export function phaseAt(clock) {
  let t = clock % DAY_LENGTH;
  for (let i = 0; i < PHASES.length; i++) {
    if (t < PHASES[i].dur) return { i, ...PHASES[i], t, frac: t / PHASES[i].dur };
    t -= PHASES[i].dur;
  }
  return { i: 0, ...PHASES[0], t: 0, frac: 0 };
}
// 0 = dia pleno, 1 = noite cerrada
export function darknessAt(clock) {
  const p = phaseAt(clock);
  if (p.k === 'dia') return 0;
  if (p.k === 'noite') return 1;
  if (p.k === 'crepusculo') return p.frac;
  return 1 - p.frac;
}

// ---------- Terreno ----------
export const T = {
  VAZIO: 0, RELVA: 1, FLORESTA: 2, AREIA: 3, AGUA: 4, AGUA_FUNDA: 5, LAMA: 6,
  ROCHA_CHAO: 7, ASFALTO: 8, SOALHO: 9, TERRA_PODRE: 10, ERVA_SECA: 11, CRATERA: 12, LADRILHO: 13, CAVERNA: 14,
  FUNDO: 15, RUINA: 16, PLACA_PESO: 17, CAMARA: 18, HORTA: 19, HORTA_MOLHADA: 20,
};
export const TERRAIN = {
  [T.VAZIO]: { name: 'Vazio', solid: true, color: '#000' },
  [T.RELVA]: { name: 'Relva', color: '#4f7a34' },
  [T.FLORESTA]: { name: 'Relva escura', color: '#36602a' },
  [T.AREIA]: { name: 'Areia', color: '#b9a46a' },
  [T.AGUA]: { name: 'Água', color: '#2f5f8a', slow: 0.5 },
  [T.AGUA_FUNDA]: { name: 'Água funda', solid: true, color: '#1c3d63' },
  [T.LAMA]: { name: 'Lama', color: '#4d4a2e', slow: 0.8 },
  [T.ROCHA_CHAO]: { name: 'Chão de pedra', color: '#6b6b6b' },
  [T.ASFALTO]: { name: 'Asfalto', color: '#3c3c40' },
  [T.SOALHO]: { name: 'Soalho', color: '#7a5a3a' },
  [T.TERRA_PODRE]: { name: 'Terra podre', color: '#3c4428' },
  [T.ERVA_SECA]: { name: 'Erva seca', color: '#7d8040' },
  [T.CRATERA]: { name: 'Cratera', color: '#1e2414' },
  [T.LADRILHO]: { name: 'Ladrilho', color: '#8f9599' },
  [T.CAVERNA]: { name: 'Chão de caverna', color: '#4a4450' },
  [T.FUNDO]: { name: 'Fundo do lago', color: '#8a8a62' },
  [T.RUINA]: { name: 'Laje antiga', color: '#6c8480' },
  [T.PLACA_PESO]: { name: 'Placa de peso', color: '#b49448' },
  [T.CAMARA]: { name: 'Câmara selada', color: '#4c6468' },
  [T.HORTA]: { name: 'Terra cavada', color: '#6e4e30' },
  [T.HORTA_MOLHADA]: { name: 'Terra regada', color: '#43301f' },
};

// ---------- Objetos (camada de cima) ----------
// tool: 'hand' (qualquer coisa parte), 'axe' (machado mais eficaz), 'pick' (exige picareta de tier >= tier)
// built: construído por jogadores (os zombies atacam-no; recolhe-se no modo de construção)
export const O = {
  NADA: 0, ARVORE: 1, ARVORE_MORTA: 2, ARBUSTO: 3, ERVA_ALTA: 4, ARBUSTO_BAGAS: 5, ARBUSTO_VAZIO: 6,
  ERVAS_MED: 7, PEDRAS: 8, ROCHA: 9, CARVAO: 10, FERRO: 11, ENXOFRE: 12, CRISTAL: 13, CARRO: 14,
  CAIXOTE: 15, PAREDE_VELHA: 16, CAMA_VELHA: 17, BOMBA_GAS: 18, ARMARIO_MED: 19, CAIXA_MILITAR: 20,
  CORACAO: 21, PLACA: 22, ESTANTE: 23, PAREDE_BETAO: 24, CERCA: 25, CULTIVO: 26, MESA: 27, SACOS: 28, TENDA: 29,
  PAREDE_MADEIRA: 30, PORTA_MADEIRA: 31, ESPIGOES: 32, PAREDE_PEDRA: 33, PAREDE_METAL: 34, PORTA_METAL: 35,
  ARAME: 36, MINA: 37, TORRE: 38, HOLOFOTE: 39, GERADOR: 40, TOCHA: 41, FOGUEIRA: 42, BANCADA: 43,
  FORJA: 44, BANCADA_ARMAS: 45, LABORATORIO: 46, BAU: 47, CAMA: 48, PURIFICADOR: 49,
  PORTA_MADEIRA_ABERTA: 50, PORTA_METAL_ABERTA: 51,
  ENTRADA_MINA: 52, ESCADA: 53, ROCHA_FUNDA: 54, COGUMELO: 55, CAIXOTE_MINA: 56,
  ALGAS: 57, CORAL: 58, OSTRA: 59, BOLHAS: 60, CASCO: 61, CAIXOTE_NAUFRAGIO: 62, PAREDE_RUINA: 63, SELO: 64, COFRE_ANTIGO: 65,
  TABULETA: 66, LUZ_APAGADA: 67, LUZ_ACESA: 68, ESTATUA: 69, ALAVANCA: 70,
  PILAR_PEIXE: 71, PILAR_LUA: 72, PILAR_SOL: 73, PILAR_ANCORA: 74, PILAR_PEIXE_ON: 75, PILAR_LUA_ON: 76, PILAR_SOL_ON: 77, PILAR_ANCORA_ON: 78,
  TRIGO_1: 79, TRIGO_2: 80, TRIGO_3: 81, CENOURA_1: 82, CENOURA_2: 83, CENOURA_3: 84, TOMATE_1: 85, TOMATE_2: 86, TOMATE_3: 87, BATATA_1: 88, BATATA_2: 89, BATATA_3: 90,
  VEDACAO: 91, CANCELA: 92, CANCELA_ABERTA: 93, FOGUEIRA_APAGADA: 94, MERCADOR: 95, CAIXA_AEREA: 96, ESCADA_CASA: 97, ESCADA_TOPO: 98, JANELA: 99, CARRO_AVARIADO: 100,
};

export const OBJECTS = [];
function def(id, o) { OBJECTS[id] = { id, hp: 10, solid: false, tool: 'hand', tier: 0, drops: [], ...o }; }
def(O.NADA, { name: '', hp: 0 });
def(O.ARVORE, { name: 'Árvore', hp: 60, solid: true, tool: 'axe', drops: [['madeira', 4, 1], ['madeira', 1, 0.5]], regrow: 'tree' });
def(O.ARVORE_MORTA, { name: 'Tronco morto', hp: 40, solid: true, tool: 'axe', drops: [['madeira', 2, 1]] });
def(O.ARBUSTO, { name: 'Arbusto', hp: 8, drops: [['fibra', 2, 1], ['madeira', 1, 0.3]] });
def(O.ERVA_ALTA, { name: 'Erva alta', hp: 4, drops: [['fibra', 1, 1], ['fibra', 1, 0.4], ['sementes_trigo', 1, 0.07]] });
def(O.ARBUSTO_BAGAS, { name: 'Arbusto de bagas', hp: 6, drops: [['bagas', 3, 1]], becomes: O.ARBUSTO_VAZIO });
def(O.ARBUSTO_VAZIO, { name: 'Arbusto (sem bagas)', hp: 8, drops: [['fibra', 2, 1]], regrowTo: O.ARBUSTO_BAGAS });
def(O.ERVAS_MED, { name: 'Ervas medicinais', hp: 3, drops: [['erva', 1, 1], ['erva', 1, 0.3]] });
def(O.PEDRAS, { name: 'Pedras soltas', hp: 3, drops: [['pedra', 1, 1], ['pedra', 1, 0.5]] });
def(O.ROCHA, { name: 'Rocha', hp: 80, solid: true, tool: 'pick', tier: 1, drops: [['pedra', 3, 1], ['pedra', 1, 0.5]] });
def(O.CARVAO, { name: 'Veio de carvão', hp: 100, solid: true, tool: 'pick', tier: 1, drops: [['carvao', 2, 1], ['pedra', 1, 0.5]] });
def(O.FERRO, { name: 'Minério de ferro', hp: 140, solid: true, tool: 'pick', tier: 1, drops: [['minerio_ferro', 2, 1], ['minerio_ferro', 1, 0.3]] });
def(O.ENXOFRE, { name: 'Enxofre', hp: 100, solid: true, tool: 'pick', tier: 1, drops: [['enxofre', 2, 1]] });
def(O.CRISTAL, { name: 'Cristal da Podridão', hp: 220, solid: true, tool: 'pick', tier: 2, drops: [['cristal', 1, 1], ['cristal', 1, 0.25]] });
def(O.CARRO, { name: 'Carro abandonado', hp: 160, solid: true, tool: 'axe', drops: [['sucata', 4, 1], ['combustivel', 1, 0.6], ['componente', 1, 0.2]] });
def(O.CAIXOTE, { name: 'Caixote', hp: 20, solid: true, loot: 'casa', interact: true, crate: true });
def(O.PAREDE_VELHA, { name: 'Parede velha', hp: 250, solid: true, tool: 'axe', drops: [['madeira', 2, 1], ['sucata', 1, 0.3]] });
def(O.CAMA_VELHA, { name: 'Cama velha', hp: 20, solid: true, drops: [['tecido', 3, 1], ['madeira', 2, 1]] });
def(O.BOMBA_GAS, { name: 'Bomba de gasolina', hp: 60, solid: true, loot: 'posto', interact: true });
def(O.ARMARIO_MED, { name: 'Armário médico', hp: 40, solid: true, loot: 'hospital', interact: true });
def(O.CAIXA_MILITAR, { name: 'Caixa militar', hp: 80, solid: true, loot: 'bunker', interact: true });
def(O.CORACAO, { name: 'Coração da Podridão', hp: 60000, solid: true, tool: 'none', light: 6, lightColor: 0xa0e040 });
def(O.PAREDE_BETAO, { name: 'Parede de betão', hp: 600, solid: true, tool: 'pick', tier: 1, drops: [['pedra', 3, 1], ['sucata', 1, 0.4]] });
def(O.CERCA, { name: 'Cerca', hp: 30, solid: true, tool: 'axe', drops: [['madeira', 1, 1]] });
def(O.CULTIVO, { name: 'Cultivo abandonado', hp: 4, drops: [['bagas', 2, 0.5], ['fibra', 1, 1], ['erva', 1, 0.15], ['sementes_trigo', 2, 0.3], ['sementes_cenoura', 1, 0.28], ['sementes_tomate', 1, 0.2], ['sementes_batata', 1, 0.25]] });
def(O.MESA, { name: 'Mesa', hp: 25, solid: true, tool: 'axe', drops: [['madeira', 2, 1]] });
def(O.SACOS, { name: 'Sacos de areia', hp: 120, solid: true, drops: [['tecido', 1, 0.6], ['pedra', 1, 0.5]] });
def(O.TENDA, { name: 'Tenda', hp: 20, solid: true, drops: [['tecido', 2, 1], ['corda', 1, 0.5]] });
def(O.ESTANTE, { name: 'Estante', hp: 60, solid: true, loot: 'estante', interact: true, books: true });
def(O.PLACA, { name: 'Nota de sobrevivente', hp: 10, solid: false, interact: true, note: true });

// cavernas
def(O.ENTRADA_MINA, { name: 'Entrada de mina', hp: 1000, tool: 'none', interact: true, passage: 1 });
def(O.ESCADA_CASA, { name: 'Escada', hp: 150, solid: true, built: true, item: 'escada_casa', interact: true, stair: 1, noDig: true, repair: 'madeira' });
def(O.ESCADA_TOPO, { name: 'Escada para baixo', hp: 1000, solid: true, tool: 'none', interact: true, stair: -1 });
def(O.JANELA, { name: 'Janela', hp: 90, solid: true, built: true, item: 'janela', see: true, repair: 'madeira' }); // não deixa passar, mas vê-se e dispara-se através dela
def(O.CARRO_AVARIADO, { name: 'Carro avariado', hp: 400, solid: true, tool: 'none', interact: true, wreck: true });
def(O.ESCADA, { name: 'Escada para a superfície', hp: 1000, tool: 'none', interact: true, passage: -1, light: 4, lightColor: 0xbfd8ff, natural: true });
def(O.ROCHA_FUNDA, { name: 'Rocha funda', hp: 90, solid: true, tool: 'pick', tier: 1, drops: [['pedra', 2, 1]] });
def(O.COGUMELO, { name: 'Cogumelos luminosos', hp: 3, drops: [['cogumelo', 1, 1], ['cogumelo', 1, 0.5]], light: 2.6, lightColor: 0x50d8ff, natural: true });
def(O.CAIXOTE_MINA, { name: 'Caixote de mineiro', hp: 20, solid: true, loot: 'mina', interact: true, crate: true });

// fundo dos lagos
def(O.ALGAS, { name: 'Algas', hp: 3, drops: [['alga', 1, 1], ['alga', 1, 0.5], ['fibra', 1, 0.3]] });
def(O.CORAL, { name: 'Coral luminoso', hp: 30, solid: true, tool: 'pick', tier: 1, drops: [['coral', 1, 1], ['coral', 1, 0.4]], light: 2.4, lightColor: 0xff8ac0, natural: true });
def(O.OSTRA, { name: 'Ostra gigante', hp: 12, drops: [['ostra', 1, 1], ['perola', 1, 0.35]] });
def(O.BOLHAS, { name: 'Fenda de ar', hp: 1000, tool: 'none', air: true });
def(O.CASCO, { name: 'Casco de barco', hp: 200, solid: true, tool: 'axe', drops: [['madeira', 2, 1], ['sucata', 1, 0.4]] });
def(O.CAIXOTE_NAUFRAGIO, { name: 'Caixote afundado', hp: 20, solid: true, loot: 'naufragio', interact: true, crate: true });
// ruínas com enigmas (no fundo dos lagos e nas cavernas)
def(O.PAREDE_RUINA, { name: 'Muralha antiga', hp: 60000, solid: true, tool: 'none', msg: 'Esta pedra não se parte. Tem de haver outra maneira.' });
def(O.SELO, { name: 'Porta selada', hp: 60000, solid: true, tool: 'none', msg: 'A porta só abre quando o enigma for resolvido.' });
def(O.COFRE_ANTIGO, { name: 'Cofre antigo', hp: 1000, solid: true, tool: 'none', loot: 'tesouro', interact: true, light: 3, lightColor: 0xffe080, natural: true });
def(O.TABULETA, { name: 'Tábua gravada', hp: 1000, tool: 'none', interact: true, tablet: true });
def(O.LUZ_APAGADA, { name: 'Lanterna apagada', hp: 1000, solid: true, tool: 'none', interact: true, lamp: O.LUZ_ACESA });
def(O.LUZ_ACESA, { name: 'Lanterna acesa', hp: 1000, solid: true, tool: 'none', interact: true, lamp: O.LUZ_APAGADA, light: 4, lightColor: 0x70f0ff, natural: true });
def(O.ESTATUA, { name: 'Estátua pesada', hp: 1000, solid: true, tool: 'none', interact: true, push: true });
def(O.ALAVANCA, { name: 'Alavanca antiga', hp: 1000, tool: 'none', interact: true, lever: true });
export const SYMBOLS = ['o Peixe', 'a Lua', 'o Sol', 'a Âncora'];
for (let i = 0; i < 4; i++) {
  def(O.PILAR_PEIXE + i, { name: 'Pilar: ' + SYMBOLS[i].slice(2), hp: 1000, solid: true, tool: 'none', interact: true, seal: i });
  def(O.PILAR_PEIXE_ON + i, { name: 'Pilar aceso: ' + SYMBOLS[i].slice(2), hp: 1000, solid: true, tool: 'none', light: 3.5, lightColor: 0xffd070, natural: true });
}

// quintas
['Trigo', 'Cenouras', 'Tomates', 'Batatas'].forEach((n, i) => [' (rebento)', ' (a crescer)', ' (pronto a colher)'].forEach((s, j) => def(O.TRIGO_1 + i * 3 + j, { name: n + s, hp: 3, crop: j, ...(j === 2 ? { interact: true } : {}) })));
def(O.VEDACAO, { name: 'Vedação', hp: 80, solid: true, built: true, item: 'vedacao', repair: 'madeira' });
def(O.CANCELA, { name: 'Cancela', hp: 80, solid: true, built: true, item: 'cancela', door: O.CANCELA_ABERTA, repair: 'madeira', interact: true });
def(O.CANCELA_ABERTA, { name: 'Cancela (aberta)', hp: 80, built: true, item: 'cancela', door: O.CANCELA, open: true, repair: 'madeira', interact: true });
def(O.FOGUEIRA_APAGADA, { name: 'Fogueira apagada', hp: 80, built: true, item: 'fogueira', interact: true, relight: true, repair: 'pedra' });
// acontecimentos
def(O.MERCADOR, { name: 'Mercador', hp: 60000, solid: true, tool: 'none', interact: true, shop: true, light: 4, lightColor: 0xffc070, natural: true });
def(O.CAIXA_AEREA, { name: 'Caixa aérea', hp: 200, solid: true, tool: 'none', loot: 'aerea', interact: true, crate: true });

def(O.PAREDE_MADEIRA, { name: 'Parede de madeira', hp: 150, solid: true, built: true, item: 'parede_madeira', repair: 'madeira' });
def(O.PORTA_MADEIRA, { name: 'Porta de madeira', hp: 120, solid: true, built: true, item: 'porta_madeira', door: O.PORTA_MADEIRA_ABERTA, repair: 'madeira', interact: true });
def(O.PORTA_MADEIRA_ABERTA, { name: 'Porta de madeira (aberta)', hp: 120, solid: false, built: true, item: 'porta_madeira', door: O.PORTA_MADEIRA, open: true, repair: 'madeira', interact: true });
def(O.ESPIGOES, { name: 'Espigões de madeira', hp: 100, built: true, item: 'espigoes', trap: 5, repair: 'madeira' });
def(O.PAREDE_PEDRA, { name: 'Parede de pedra', hp: 400, solid: true, built: true, item: 'parede_pedra', repair: 'pedra' });
def(O.PAREDE_METAL, { name: 'Parede de metal', hp: 900, solid: true, built: true, item: 'parede_metal', noDig: true, repair: 'lingote' });
def(O.PORTA_METAL, { name: 'Porta de metal', hp: 700, solid: true, built: true, item: 'porta_metal', door: O.PORTA_METAL_ABERTA, noDig: true, repair: 'lingote', interact: true });
def(O.PORTA_METAL_ABERTA, { name: 'Porta de metal (aberta)', hp: 700, solid: false, built: true, item: 'porta_metal', door: O.PORTA_METAL, open: true, repair: 'lingote', interact: true });
def(O.ARAME, { name: 'Arame farpado', hp: 200, built: true, item: 'arame', trap: 3, slow: 0.4, repair: 'lingote' });
def(O.MINA, { name: 'Mina terrestre', hp: 30, built: true, item: 'mina', mine: 80 });
def(O.TORRE, { name: 'Torre automática', hp: 300, solid: true, built: true, item: 'torre', turret: true, repair: 'lingote' });
def(O.HOLOFOTE, { name: 'Holofote', hp: 150, solid: true, built: true, item: 'holofote', light: 13, lightColor: 0xfff6d0, powered: true, repair: 'lingote' });
def(O.GERADOR, { name: 'Gerador', hp: 250, solid: true, built: true, item: 'gerador', generator: true, interact: true, repair: 'lingote' });
def(O.TOCHA, { name: 'Tocha', hp: 20, built: true, item: 'tocha', light: 5.5, lightColor: 0xffb060 });
def(O.FOGUEIRA, { name: 'Fogueira', hp: 80, built: true, item: 'fogueira', light: 7, lightColor: 0xff9a40, station: 'fogueira', repair: 'pedra' });
def(O.BANCADA, { name: 'Bancada de Trabalho', hp: 200, solid: true, built: true, item: 'bancada', station: 'bancada', repair: 'madeira' });
def(O.FORJA, { name: 'Forja', hp: 400, solid: true, built: true, item: 'forja', station: 'forja', light: 3, lightColor: 0xff6020, repair: 'pedra' });
def(O.BANCADA_ARMAS, { name: 'Bancada de Armas', hp: 400, solid: true, built: true, item: 'bancada_armas', station: 'bancada_armas', repair: 'lingote' });
def(O.LABORATORIO, { name: 'Laboratório', hp: 400, solid: true, built: true, item: 'laboratorio', station: 'laboratorio', light: 2.5, lightColor: 0x80ffd0, repair: 'lingote' });
def(O.BAU, { name: 'Baú', hp: 150, solid: true, built: true, item: 'bau', chest: true, interact: true, repair: 'madeira' });
def(O.CAMA, { name: 'Cama', hp: 120, solid: false, built: true, item: 'cama', bed: true, interact: true, repair: 'madeira' });
def(O.PURIFICADOR, { name: 'Purificador', hp: 1500, solid: true, built: true, item: 'purificador', purifier: true, interact: true, light: 8, lightColor: 0x60ffb0, repair: 'lingote' });

// objetos baixos: dá para saltar por cima e ficar em cima deles (altura em blocos)
for (const [o, h] of [[O.CERCA, 1], [O.MESA, 0.86], [O.SACOS, 0.95], [O.CAIXOTE, 0.9], [O.CAIXOTE_MINA, 0.9], [O.CAIXA_MILITAR, 0.9], [O.CAMA_VELHA, 0.55], [O.TENDA, 1], [O.CARRO, 1.1], [O.BAU, 0.74], [O.BANCADA, 0.9], [O.CAIXOTE_NAUFRAGIO, 0.9], [O.VEDACAO, 1], [O.CANCELA, 1], [O.CAIXA_AEREA, 1.1]]) OBJECTS[o].low = h;

// debaixo de água nada-se por cima das coisas: altura de cada objeto (a rocha vai até à superfície)
const FULL_ROCK = new Set([O.ROCHA_FUNDA, O.CARVAO, O.FERRO, O.ENXOFRE, O.CRISTAL]);
export const seaLow = (o) => { const d = OBJECTS[o]; if (!d.solid || FULL_ROCK.has(o)) return undefined; return d.low ?? (d.built || o === O.CASCO || o === O.PAREDE_RUINA || o === O.SELO ? 2.6 : 1.3); };
export const SEA_TOP = 5.2;        // altura a que se chega à superfície
export const ROOF_Z = 2.6;         // topo do telhado das câmaras seladas
// segundos de ar sem equipamento, e quanto cada peça acrescenta
export const AIR = 35;

export const STATIONS = {
  maos: { name: 'Mãos' },
  bancada: { name: 'Bancada de Trabalho' },
  forja: { name: 'Forja' },
  bancada_armas: { name: 'Bancada de Armas' },
  laboratorio: { name: 'Laboratório' },
  fogueira: { name: 'Fogueira' },
};

export function isSolidTile(terrain, obj) {
  if (TERRAIN[terrain]?.solid) return true;
  return !!OBJECTS[obj]?.solid;
}

// ---------- Zombies e animais ----------
export const ZT = {
  errante: { id: 1, name: 'Errante', hp: 30, speed: 1.6, dmg: 10, r: 0.34, xp: 10, night: 1, wBreak: 10 },
  corredor: { id: 2, name: 'Corredor', hp: 20, speed: 4.6, dmg: 8, r: 0.3, xp: 12, night: 3, wBreak: 8 },
  brutamontes: { id: 3, name: 'Brutamontes', hp: 200, speed: 1.35, dmg: 30, r: 0.5, xp: 40, night: 5, wBreak: 30, push: 4 },
  cuspidor: { id: 4, name: 'Cuspidor', hp: 40, speed: 2.1, dmg: 15, r: 0.34, xp: 20, night: 7, wBreak: 8, ranged: true },
  explosivo: { id: 5, name: 'Explosivo', hp: 50, speed: 2.5, dmg: 60, r: 0.36, xp: 20, night: 10, wBreak: 0, explode: true },
  escavador: { id: 6, name: 'Escavador', hp: 80, speed: 2.1, dmg: 15, r: 0.34, xp: 25, night: 12, wBreak: 12, dig: true },
  rastejante: { id: 8, name: 'Rastejante', hp: 26, speed: 3.3, dmg: 9, r: 0.3, xp: 14, night: 1, wBreak: 6 }, // só nas cavernas
  afogado: { id: 9, name: 'Afogado', hp: 45, speed: 2.5, dmg: 12, r: 0.34, xp: 18, night: 1, wBreak: 6 }, // só no fundo dos lagos
  rei: { id: 7, name: 'Rei da Podridão', hp: 3000, speed: 1.4, dmg: 50, r: 0.9, xp: 1000, night: 21, wBreak: 80, boss: true },
};
export const ZT_BY_ID = Object.fromEntries(Object.entries(ZT).map(([k, v]) => [v.id, k]));

export const ANIMALS = {
  coelho: { id: 20, name: 'Coelho', hp: 10, speed: 4.2, r: 0.25, drops: [['carne_crua', 1, 1]] },
  veado: { id: 21, name: 'Veado', hp: 35, speed: 4.6, r: 0.4, drops: [['carne_crua', 3, 1], ['tecido', 1, 0.4]] },
  javali: { id: 22, name: 'Javali', hp: 50, speed: 3.4, r: 0.4, dmg: 12, aggressive: true, drops: [['carne_crua', 3, 1]] },
  perca: { id: 23, name: 'Perca', hp: 6, speed: 3.6, r: 0.2, fish: true, drops: [['peixe_perca', 1, 1]] },
  carpa: { id: 24, name: 'Carpa', hp: 12, speed: 2.8, r: 0.28, fish: true, drops: [['peixe_carpa', 1, 1]] },
  medusa: { id: 25, name: 'Medusa', hp: 14, speed: 0.9, r: 0.35, fish: true, sting: 9, drops: [['gelatina', 1, 1]] },
  lucio: { id: 26, name: 'Lúcio gigante', hp: 120, speed: 4.3, r: 0.5, fish: true, dmg: 20, aggressive: true, hunter: 9, drops: [['peixe_lucio', 2, 1], ['perola', 1, 0.5]] },
  galinha: { id: 28, name: 'Galinha', hp: 8, speed: 3, r: 0.22, farm: true, drops: [['carne_crua', 1, 1]] },
  ovelha: { id: 29, name: 'Ovelha', hp: 30, speed: 2.8, r: 0.4, farm: true, drops: [['carne_crua', 2, 1], ['la', 1, 0.7]] },
  vaca: { id: 30, name: 'Vaca', hp: 60, speed: 2.4, r: 0.5, farm: true, drops: [['carne_crua', 5, 1], ['tecido', 2, 0.6]] },
  cao: { id: 31, name: 'Cão vadio', hp: 70, speed: 7, r: 0.28, drops: [] }, // estes dois são geridos por server/people.js
  sobrevivente: { id: 32, name: 'Sobrevivente', hp: 120, speed: 5, r: 0.3, drops: [] },
};
export const ANIMAL_BY_ID = Object.fromEntries(Object.entries(ANIMALS).map(([k, v]) => [v.id, k]));

// Projéteis enviados no lote de entidades
export const PROJ = { acido: 40, molotov: 41, flecha: 42, fogo: 43 };

export const PLAYER = {
  r: 0.32, walk: 4.6, run: 7.0, dodgeSpeed: 12, dodgeTime: 0.25, dodgeCost: 20, swim: 3.1, swimRun: 4.5, jumpV: 7.1, gravity: 20, jumpCost: 6,
  reach: 2.3, placeReach: 5.5,
};
export const PLAYER_COLORS = [0x4fa3ff, 0xffc93c, 0xff6b9a, 0x7dff8a];

export const SLOT = { HOTBAR: 8, MAIN: 24, BACKPACK: 8, CHEST: 24 };

export function xpForLevel(l) { return 100 + 60 * (l - 1); }

export function hash2(x, y, s = 0) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
