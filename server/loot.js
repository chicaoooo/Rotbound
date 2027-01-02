// Tabelas de saque e notas de sobreviventes.
export const LOOT = {
  mina: [['carvao', 2, 6, 0.6], ['minerio_ferro', 2, 5, 0.5], ['tocha', 1, 3, 0.5], ['corda', 1, 2, 0.3], ['polvora', 2, 5, 0.3], ['lingote', 1, 2, 0.25], ['enxofre', 1, 3, 0.25],
    ['molotov', 1, 1, 0.1], ['picareta_ferro', 1, 1, 0.05], ['componente', 1, 1, 0.12], ['cristal', 1, 1, 0.06], ['carne_cozinhada', 1, 2, 0.2]],
  casa: [['tecido', 1, 3, 0.6], ['sucata', 1, 3, 0.5], ['bagas', 2, 4, 0.3], ['ligadura', 1, 1, 0.25], ['corda', 1, 2, 0.3],
    ['combustivel', 1, 1, 0.15], ['componente', 1, 1, 0.12], ['balas', 3, 8, 0.07], ['madeira', 2, 5, 0.3], ['carne_cozinhada', 1, 2, 0.15]],
  hospital: [['ligadura', 1, 3, 0.7], ['antibioticos', 1, 1, 0.35], ['erva', 1, 3, 0.5], ['componente', 1, 2, 0.4], ['tecido', 2, 4, 0.5], ['kit_medico', 1, 1, 0.1]],
  posto: [['combustivel', 1, 3, 0.9], ['sucata', 1, 2, 0.5], ['componente', 1, 1, 0.2], ['molotov', 1, 1, 0.12]],
  bunker: [['balas', 5, 15, 0.7], ['cartuchos', 3, 6, 0.4], ['componente', 1, 3, 0.6], ['lingote', 2, 4, 0.5], ['polvora', 2, 5, 0.4],
    ['pistola', 1, 1, 0.12], ['armadura_couro', 1, 1, 0.15], ['mina', 1, 1, 0.15]],
  naufragio: [['sucata', 2, 4, 0.6], ['corda', 1, 3, 0.5], ['lingote', 1, 3, 0.35], ['tecido', 2, 4, 0.4], ['arpao', 2, 5, 0.3], ['componente', 1, 2, 0.25], ['perola', 1, 1, 0.12], ['polvora', 2, 4, 0.2],
    ['barbatanas', 1, 1, 0.05], ['mascara', 1, 1, 0.06], ['kit_medico', 1, 1, 0.08]],
  aerea: [['balas', 15, 30, 1], ['kit_medico', 1, 2, 0.8], ['componente', 3, 6, 0.9], ['lingote', 4, 8, 0.8], ['cartuchos', 6, 12, 0.6], ['combustivel', 2, 4, 0.6], ['antibioticos', 1, 3, 0.5], ['molotov', 1, 3, 0.4], ['mina', 1, 3, 0.3], ['racao', 4, 8, 0.4], ['cristal', 1, 2, 0.25]],
  tesouro: [['perola', 2, 4, 1], ['lingote', 5, 10, 1], ['componente', 2, 5, 0.9], ['cristal', 2, 4, 0.7], ['balas', 10, 24, 0.5], ['kit_medico', 1, 2, 0.5], ['tridente', 1, 1, 0.3], ['garrafa_ar', 1, 1, 0.2], ['cana_mestre', 1, 1, 0.12], ['cacadeira', 1, 1, 0.12]],
};

// livros: os mais avançados aparecem mais perto da Cratera e na cidade
export function rollBooks(x, y, biome, where) {
  const d = Math.hypot(x - 1024, y - 1024) / 1024;
  const w = {
    livro_carpintaria: d > 0.6 ? 6 : 2,
    livro_metalurgia: (d > 0.78 ? 1 : 4) + (biome === 'montanha' ? 5 : 0) + (biome === 'cidade' ? 1 : 0),
    livro_armas: (d < 0.62 ? 3 : 0.4) + (where === 'bunker' ? 12 : 0) + (biome === 'cidade' ? 1 : 0),
    livro_quimica: (d < 0.45 ? 2.5 : 0.3) + (where === 'hospital' ? 12 : 0),
  };
  if (biome === 'floresta' || biome === 'planicie' || biome === 'pantano') w.livro_carpintaria += 3;
  const pick = () => { let s = 0; for (const v of Object.values(w)) s += v; let r = Math.random() * s; for (const [k, v] of Object.entries(w)) { r -= v; if (r <= 0) return k; } return 'livro_carpintaria'; };
  const out = [[pick(), 1]];
  if (Math.random() < 0.35) out.push([pick(), 1]);
  if (Math.random() < 0.4) out.push([Math.random() < 0.5 ? 'tecido' : 'madeira', 1 + (Math.random() * 2 | 0)]);
  return out;
}

export function rollLoot(table, rnd = Math.random) {
  const out = [];
  for (const [id, a, b, p] of LOOT[table] || []) if (rnd() < p) out.push([id, a + Math.floor(rnd() * (b - a + 1))]);
  if (!out.length) out.push([rnd() < 0.5 ? 'tecido' : 'sucata', 1]);
  return out;
}

// Pesca: [item, peso, condição]. A sorte (cana e isco) torna os raros mais prováveis e o lixo menos.
const FISH = [
  ['peixe_perca', 30, () => true], ['peixe_carpa', 18, (b, c) => b !== 'caverna'], ['peixe_truta', 16, (b, c) => c.deep && b !== 'caverna'], ['peixe_enguia', 14, (b, c) => b === 'pantano' || c.night],
  ['peixe_cego', 40, (b) => b === 'caverna'], ['peixe_lucio', 6, (b, c) => c.deep], ['peixe_podre', 40, (b, c) => c.rot], ['peixe_dourado', 1.6, () => true, 'raro'],
  ['perola', 1, (b, c) => c.deep, 'raro'], ['alga', 9, () => true, 'lixo'], ['tecido', 5, () => true, 'lixo'], ['sucata', 7, () => true, 'lixo'], ['corda', 3, () => true, 'lixo'],
];
export const FISH_XP = { peixe_truta: 6, peixe_enguia: 7, peixe_cego: 7, peixe_lucio: 12, peixe_dourado: 30 };
export function rollFish(biome, c, rnd = Math.random) {
  const L = FISH.filter(f => f[2](biome, c)).map(f => [f[0], f[1] * (f[3] === 'raro' ? 1 + c.luck * 0.9 : f[3] === 'lixo' ? 1 / (1 + c.luck * 0.6) : 1)]);
  let r = rnd() * L.reduce((a, f) => a + f[1], 0); for (const [id, w] of L) { r -= w; if (r <= 0) return id; } return L[0][0];
}

export const NOTES = [
  'Dia 3. A terra no centro ficou roxa. Os animais fugiram primeiro. Devíamos ter ido com eles.',
  '«Não durmam ao relento. Eles não nascem onde há luz.» — escrito a carvão numa tábua.',
  'O hospital da cidade ainda tem antibióticos no armário do fundo. Fui lá ontem. Não voltei a lá ir.',
  'Os grandes partem madeira como se fosse papel. Pedra aguenta. Metal aguenta mais.',
  'Ouvi dizer que no bunker militar ainda há munição. A sul da cidade, junto às montanhas.',
  'Os que cavam aparecem DENTRO das casas. Só o metal os pára.',
  'Contei sete noites. Na sétima a lua ficou vermelha e vieram todos de uma vez.',
  'A Cratera tem um coração. Bate. Ouço-o daqui à noite.',
  'Dizem que um purificador limpa a Podridão. Precisas do coração negro do Rei para o fazer funcionar.',
  'Os explosivos correm para as paredes. Mata-os de longe, por amor de Deus.',
  'Chá de ervas não cura, mas ajuda. Os antibióticos é que curam.',
  'Sem os livros certos não passas da bancada. Procura nas estantes das casas, das bibliotecas e das oficinas.',
  'Os manuais de armas estão nos bunkers. Os de química, no hospital.',
  'Há minas abertas nas montanhas. Lá em baixo é sempre noite, mas o ferro está por todo o lado.',
  'Os que rastejam nas galerias não gostam de tochas. Deixa uma em cada curva.',
  'O meu avô dizia que há uma vila inteira no fundo do lago. Muros, pilares, portas. Ninguém acreditava.',
  'Debaixo de água as balas não servem para nada. Um arpão serve.',
  'Das fendas do fundo sai ar. Já me salvaram duas vezes.',
  'O peixe morde melhor com isco. E à noite sobem as enguias.',
  'Com trigo na mão, as vacas vêm atrás de mim. Duas mãos-cheias e já não se vão embora.',
  'A terra só dá com água. Quando chove, não preciso do regador.',
  'Se passar uma horda ao longe, deita-te e não respires. Eles não vêm por ti. Ainda.',
  'Na trovoada não fiques debaixo das árvores.',
  'Se fores mordido demasiadas vezes, a febre não passa. E depois já não és tu.',
];
