// npm run versao 0.2.1 — muda a versão do jogo no package.json e no código (têm de ser iguais
// para o multijogador e para o atualizador funcionarem).
import fs from 'node:fs';
const v = (process.argv[2] || '').replace(/^v/, '');
if (!/^\d+\.\d+\.\d+$/.test(v)) { console.log('Uso: npm run versao 0.2.1'); process.exit(1); }
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')); const old = pkg.version; pkg.version = v;
fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');
const c = fs.readFileSync('shared/constants.js', 'utf8').replace(/export const VERSION = '[^']*';/, `export const VERSION = '${v}';`);
fs.writeFileSync('shared/constants.js', c);
console.log(`Versão ${old} → ${v}. No GitHub, cria o Release com a tag v${v} e anexa "Rotbound Setup ${v}.exe".`);
