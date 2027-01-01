// Abrir uma porta no router por UPnP IGD, sem dependências: assim os amigos entram pela internet no
// mundo que está a correr no computador do anfitrião. A porta fecha-se ao fechar o mundo; se a app
// falhar, o router fecha-a sozinho ao fim de uma hora (quando aceita prazos).
import dgram from 'node:dgram';
import http from 'node:http';
import net from 'node:net';

const LEASE = 3600;
const isPrivate = (ip) => /^(10\.|127\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip);
const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const tag = (x, t) => { const m = x.match(new RegExp(`<(?:\\w+:)?${t}[^>]*>([^<]*)<`, 'i')); return m ? unxml(m[1].trim()) : null; };

function request(url, { method = 'GET', headers = {}, body = '' } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method, headers, timeout: 4000 }, (res) => {
      let s = ''; res.setEncoding('utf8');
      res.on('data', c => { s += c; if (s.length > 1e6) req.destroy(new Error('resposta demasiado grande')); });
      res.on('end', () => resolve({ status: res.statusCode, body: s })); res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('o router não respondeu'))); req.on('error', reject); req.end(body);
  });
}
// pergunta à rede onde está o router (SSDP)
function discover({ host = '239.255.255.250', port = 1900, wait = 3000 } = {}) {
  return new Promise((resolve, reject) => {
    const sock = dgram.createSocket('udp4'); const found = new Set();
    const done = () => { clearTimeout(timer); try { sock.close(); } catch {} found.size ? resolve([...found]) : reject(new Error('O router não respondeu: o UPnP deve estar desligado.')); };
    const timer = setTimeout(done, wait); let soon = null;
    sock.on('error', () => {});
    sock.on('message', (b, from) => {
      const m = b.toString().match(/^location:\s*(\S+)/im); if (!m) return;
      try { const u = new URL(m[1]); if (u.protocol !== 'http:' || u.hostname !== from.address || !isPrivate(u.hostname)) return; found.add(u.href); soon ??= setTimeout(done, 400); } catch {}
    });
    sock.bind(() => {
      for (const st of ['urn:schemas-upnp-org:device:InternetGatewayDevice:1', 'urn:schemas-upnp-org:device:InternetGatewayDevice:2', 'urn:schemas-upnp-org:service:WANIPConnection:1'])
        sock.send(`M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: ${st}\r\n\r\n`, port, host, () => {});
    });
  });
}
async function gateway(opts) {
  for (const loc of await discover(opts)) {
    try {
      const d = await request(loc);
      for (const s of d.body.match(/<service>[\s\S]*?<\/service>/gi) || []) {
        const type = tag(s, 'serviceType'); if (!/:WAN(IP|PPP)Connection:/.test(type || '')) continue;
        const ctl = new URL(tag(s, 'controlURL'), tag(d.body, 'URLBase') || loc);
        if (ctl.hostname !== new URL(loc).hostname) continue;
        return { ctl: ctl.href, type, local: await localAddress(ctl) };
      }
    } catch {}
  }
  throw new Error('O router respondeu, mas não deixa abrir portas.');
}
// o IP deste computador na rede do router
function localAddress(u) {
  return new Promise((resolve, reject) => { const s = net.connect(+u.port || 80, u.hostname, () => { resolve(s.localAddress.replace(/^::ffff:/, '')); s.destroy(); }); s.setTimeout(3000, () => s.destroy(new Error('sem resposta'))); s.on('error', reject); });
}
async function soap(g, action, args = {}) {
  const body = `<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:${action} xmlns:u="${g.type}">${Object.entries(args).map(([k, v]) => `<${k}>${v}</${k}>`).join('')}</u:${action}></s:Body></s:Envelope>`;
  const r = await request(g.ctl, { method: 'POST', body, headers: { 'Content-Type': 'text/xml; charset="utf-8"', 'Content-Length': Buffer.byteLength(body), SOAPAction: `"${g.type}#${action}"` } });
  if (r.status !== 200) { const e = new Error('O router recusou abrir a porta (' + (tag(r.body, 'errorDescription') || r.status) + ').'); e.code = +tag(r.body, 'errorCode') || r.status; throw e; }
  return r.body;
}
// devolve { address: 'IP:porta', close() }
export async function openPort(port, opts) {
  const g = await gateway(opts);
  const ip = tag(await soap(g, 'GetExternalIPAddress'), 'NewExternalIPAddress');
  if (!ip || !net.isIPv4(ip)) throw new Error('O router não tem ligação à internet.');
  if (isPrivate(ip)) { const e = new Error('O teu operador de internet não te dá um IP público (CGNAT), por isso ninguém consegue entrar diretamente.'); e.cgnat = true; throw e; }
  let ext = port, lease = LEASE;
  const add = () => soap(g, 'AddPortMapping', { NewRemoteHost: '', NewExternalPort: ext, NewProtocol: 'TCP', NewInternalPort: port, NewInternalClient: g.local, NewEnabled: 1, NewPortMappingDescription: 'Rotbound', NewLeaseDuration: lease });
  for (let i = 0; ; i++) {
    try { await add(); break; } catch (e) {
      if (i > 8) throw e;
      if (e.code === 725 && lease) lease = 0;          // só aceita aberturas sem prazo
      else if (e.code === 718) ext++;                  // porta já usada por outro computador
      else throw e;
    }
  }
  const renew = lease ? setInterval(() => add().catch(() => {}), LEASE * 500) : null; renew?.unref?.();
  return { address: `${ip}:${ext}`, async close() { clearInterval(renew); try { await soap(g, 'DeletePortMapping', { NewRemoteHost: '', NewExternalPort: ext, NewProtocol: 'TCP' }); } catch {} } };
}
