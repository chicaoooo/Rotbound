// Gente e cão: ofícios, nomes e valores partilhados entre anfitrião e cliente.
export const JOBS = {
  seguir: { n: 'Seguir', d: 'Anda contigo e luta ao teu lado.' },
  guardar: { n: 'Guardar', d: 'Fica de vigia aqui e ataca os zombies que se aproximem.' },
  recolher: { n: 'Recolher', d: 'Traz madeira, pedra e bagas dos arredores para o baú mais perto.' },
  quinta: { n: 'Tratar da quinta', d: 'Rega, colhe, volta a semear e trata dos animais.' },
};
export const JOB_NAME = { seguir: 'segue-te', guardar: 'de guarda', recolher: 'a recolher', quinta: 'na quinta', espera: 'precisa de ajuda', ficar: 'à espera' };
export const MAX_PEOPLE = 4;
export const MEAT = new Set(['carne_crua', 'carne_cozinhada', 'carne_podre', 'peixe_grelhado']);
export const NAMES = ['Rui', 'Inês', 'Tomás', 'Marta', 'Zé', 'Beatriz', 'Nuno', 'Carla', 'Hugo', 'Lurdes', 'Duarte', 'Sofia', 'Óscar', 'Leonor', 'Vasco', 'Amélia'];
export const DOG_NAMES = ['Bolota', 'Faísca', 'Pantufa', 'Trovão', 'Farrusco', 'Piruças', 'Canela', 'Tejo'];
// o que o cão pode desenterrar
export const DIGS = [['sucata', 2], ['balas', 3], ['corda', 1], ['tecido', 1], ['componente', 1], ['sementes_trigo', 2], ['sementes_batata', 2], ['ligadura', 1], ['carvao', 2]];
