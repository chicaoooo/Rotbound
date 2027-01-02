// Constrói o APK (Linux): junta o jogo num só ficheiro por página, compila a app Android e assina.
//   node mobile/construir.mjs [pasta de saída]        (--web pára depois de montar a página, para testar no navegador)
// Precisa de: esbuild, phaser e three em node_modules; aapt, javac, dalvik-exchange, zipalign, apksigner e android.jar (pacotes do Ubuntu).
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { execFileSync } from 'node:child_process'; import { createRequire } from 'node:module';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), M = path.join(ROOT, 'mobile');
const WEB = process.argv.includes('--web'), OUT = path.resolve(process.argv.slice(2).find(a => !a.startsWith('--')) || path.join(ROOT, 'dist-apk')), W = path.join(OUT, 'assets/www');
const NM = process.env.ROTBOUND_MODULES || path.join(ROOT, 'node_modules'), JAR = process.env.ANDROID_JAR || '/usr/lib/android-sdk/platforms/android-23/android.jar';
const esbuild = createRequire(path.join(NM, 'x.js'))('esbuild');
const { readStructures } = await import('../server/server.js');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')), [a, b, c] = pkg.version.split('.').map(Number), code = (a * 10000 + b * 100 + c) * 10 + +(process.env.ROTBOUND_REVISAO || 0);
fs.rmSync(OUT, { recursive: true, force: true }); for (const d of ['client', 'shared/data', 'lib']) fs.mkdirSync(path.join(W, d), { recursive: true });

const common = { bundle: true, minify: true, target: 'chrome87', charset: 'utf8', legalComments: 'none', logLevel: 'warning' };
const three = { name: 'three', setup(x) { x.onResolve({ filter: /^\/lib\/three\// }, (q) => ({ path: path.join(NM, 'three/build', path.basename(q.path)) })); } };
await esbuild.build({ ...common, entryPoints: [path.join(ROOT, 'client/main.js')], outfile: path.join(W, 'client/main.js'), format: 'esm', plugins: [three] });
await esbuild.build({ ...common, entryPoints: [path.join(M, 'ponte.js')], outfile: path.join(W, 'ponte.js'), format: 'iife' });
await esbuild.build({ ...common, entryPoints: [path.join(M, 'anfitriao.js')], outfile: path.join(W, 'anfitriao.js'), format: 'iife', alias: { 'node:fs': path.join(M, 'shims.js'), 'node:path': path.join(M, 'shim-path.js') }, inject: [path.join(M, 'shims.js')] });
let html = fs.readFileSync(path.join(ROOT, 'client/index.html'), 'utf8'); const put = (x, y) => { if (!html.includes(x)) throw new Error('index.html mudou: ' + x); html = html.replace(x, y); };
put('initial-scale=1"', 'initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover"'); put('<script src="/lib/phaser.min.js">', '<script src="/ponte.js"></script>\n<script src="/lib/phaser.min.js">');
fs.writeFileSync(path.join(W, 'client/index.html'), html);
fs.cpSync(path.join(ROOT, 'client/fonts'), path.join(W, 'client/fonts'), { recursive: true }); fs.copyFileSync(path.join(ROOT, 'client/icon.png'), path.join(W, 'client/icon.png'));
for (const f of ['items.json', 'recipes.json']) fs.copyFileSync(path.join(ROOT, 'shared/data', f), path.join(W, 'shared/data', f));
fs.copyFileSync(path.join(NM, 'phaser/dist/phaser.min.js'), path.join(W, 'lib/phaser.min.js')); fs.writeFileSync(path.join(W, 'estruturas.json'), JSON.stringify(readStructures(ROOT)));
if (WEB) process.exit(0);

const run = (x, ...args) => execFileSync(x, args, { stdio: ['ignore', 'inherit', 'inherit'] }), A = path.join(M, 'android'), res = path.join(OUT, 'res/mipmap-xxxhdpi'), raw = path.join(OUT, 'raw.apk');
fs.mkdirSync(res, { recursive: true }); fs.copyFileSync(path.join(ROOT, 'client/icon.png'), path.join(res, 'icon.png')); fs.mkdirSync(path.join(OUT, 'classes'));
const java = fs.readdirSync(path.join(A, 'java/pt/rotbound/game')).map(f => path.join(A, 'java/pt/rotbound/game', f));
run('javac', '-nowarn', '-source', '8', '-target', '8', '-bootclasspath', JAR, '-encoding', 'UTF-8', '-d', path.join(OUT, 'classes'), ...java);
run('dalvik-exchange', '--dex', '--output=' + path.join(OUT, 'classes.dex'), path.join(OUT, 'classes'));
run('aapt', 'package', '-f', '-M', path.join(A, 'AndroidManifest.xml'), '-S', path.join(OUT, 'res'), '-A', path.join(OUT, 'assets'), '-I', JAR, '-0', 'arsc', '--min-sdk-version', '24', '--target-sdk-version', '34', '--version-code', String(code), '--version-name', pkg.version, '-F', raw);
execFileSync('aapt', ['add', raw, 'classes.dex'], { cwd: OUT }); const zip = path.join(OUT, 'alinhado.apk'), apk = path.join(OUT, `Rotbound-${pkg.version}.apk`); run('zipalign', '-f', '-p', '4', raw, zip);
// a mesma chave em todas as versões: sem ela o Android não deixa atualizar por cima e as gravações perdem-se
const ks = process.env.ROTBOUND_CHAVE, pw = process.env.ROTBOUND_CHAVE_SENHA; if (!ks || !pw) throw new Error('Define ROTBOUND_CHAVE (ficheiro .jks) e ROTBOUND_CHAVE_SENHA.');
run('apksigner', 'sign', '--ks', ks, '--ks-pass', 'env:ROTBOUND_CHAVE_SENHA', '--out', apk, zip); run('apksigner', 'verify', '--verbose', apk); console.log(apk);
