// O mínimo do Node que o server/game.js usa, para o anfitrião correr dentro de um Web Worker no telemóvel.
const B64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
class Buf extends Uint8Array { toString(enc) { return enc === 'base64' ? B64(this) : new TextDecoder().decode(this); } }
export const Buffer = {
  from(v, a, n) {
    if (typeof v === 'string') { if (a !== 'base64') return new Buf(new TextEncoder().encode(v)); const s = atob(v), o = new Buf(s.length); for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; }
    return v instanceof ArrayBuffer ? new Buf(v, a, n) : new Buf(v);
  },
};
// ficheiros em memória; quem grava a sério (IndexedDB) fica à escuta em fs.onRename
const files = new Map();
const fs = {
  files, onRename: null,
  existsSync: (f) => files.has(f), readFileSync: (f) => files.get(f), mkdirSync() {}, writeFileSync(f, s) { files.set(f, s); },
  renameSync(a, b) { const s = files.get(a); files.delete(a); fs.onRename?.(b, s); }, unlinkSync(f) { files.delete(f); },
};
export default fs;
export const dirname = (f) => f.slice(0, Math.max(0, f.lastIndexOf('/')));
