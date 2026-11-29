// Atualizador: pergunta ao GitHub qual é o último Release e, se for mais recente,
// descarrega o instalador e abre-o (a app fecha-se para o instalador a poder substituir).
import https from 'node:https';
import http from 'node:http';
const client = (url) => (url.startsWith('http:') ? http : https);
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

// "0.2.0" > "0.1.10"?  (ignora o "v" da tag)
export function newer(a, b) {
  const pa = String(a).replace(/^v/i, '').split(/[.-]/).map(n => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/i, '').split(/[.-]/).map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const x = pa[i] || 0, y = pb[i] || 0; if (x !== y) return x > y; }
  return false;
}

function getJSON(url, redirects = 5) {
  return new Promise((resolve, reject) => {
    const req = client(url).get(url, { headers: { 'User-Agent': 'Rotbound-Updater', Accept: 'application/vnd.github+json' }, timeout: 8000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) { res.resume(); return resolve(getJSON(res.headers.location, redirects - 1)); }
      let body = ''; res.setEncoding('utf8'); res.on('data', c => body += c);
      res.on('end', () => { if (res.statusCode !== 200) return reject(new Error('GitHub respondeu ' + res.statusCode)); try { resolve(JSON.parse(body)); } catch (e) { reject(e); } });
    });
    req.on('timeout', () => req.destroy(new Error('Sem resposta do GitHub')));
    req.on('error', reject);
  });
}

// devolve { available, current, latest, notes, url, asset: {name, url, size} }
export async function checkForUpdate(repo, current, apiBase = 'https://api.github.com') {
  const rel = await getJSON(`${apiBase}/repos/${repo}/releases/latest`);
  const latest = String(rel.tag_name || '').replace(/^v/i, '');
  const exes = (rel.assets || []).filter(a => /\.exe$/i.test(a.name));
  const setup = exes.find(a => /setup/i.test(a.name)) || exes[0] || null;
  return {
    available: !!latest && newer(latest, current), current, latest,
    title: rel.name || 'v' + latest, notes: String(rel.body || '').slice(0, 2000), url: rel.html_url,
    asset: setup ? { name: setup.name, url: setup.browser_download_url, size: setup.size } : null,
  };
}

// descarrega para a pasta temporária, a seguir redireções; onProgress(0..1)
export function download(url, name, onProgress, redirects = 6) {
  const dest = path.join(os.tmpdir(), name.replace(/[^\w.\- ]/g, '_'));
  return new Promise((resolve, reject) => {
    const req = client(url).get(url, { headers: { 'User-Agent': 'Rotbound-Updater' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) { res.resume(); return resolve(download(res.headers.location, name, onProgress, redirects - 1)); }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('Download falhou (' + res.statusCode + ')')); }
      const total = +res.headers['content-length'] || 0; let got = 0;
      const out = fs.createWriteStream(dest);
      res.on('data', (c) => { got += c.length; if (total && onProgress) onProgress(got / total); });
      res.pipe(out);
      out.on('finish', () => out.close(() => resolve(dest)));
      out.on('error', reject); res.on('error', reject);
    });
    req.on('error', reject);
  });
}

export function runInstaller(file) {
  const child = spawn(file, [], { detached: true, stdio: 'ignore' });
  child.unref();
}
