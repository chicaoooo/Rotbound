// Mundos gravados no telemóvel (IndexedDB): os dados numa loja e o resumo para a lista noutra.
let dbP = null;
const open = () => dbP ||= new Promise((ok, no) => {
  const r = indexedDB.open('rotbound', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('dados'); r.result.createObjectStore('resumo'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => { dbP = null; no(r.error); };
});
const tx = async (stores, mode, fn) => { const db = await open(); return new Promise((ok, no) => { const t = db.transaction(stores, mode); const q = fn(t); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); };
export const put = (file, json, meta) => tx(['dados', 'resumo'], 'readwrite', (t) => { t.objectStore('dados').put(json, file); t.objectStore('resumo').put({ ...meta, file }, file); });
export const read = (file) => tx(['dados'], 'readonly', (t) => t.objectStore('dados').get(file));
export const list = () => tx(['resumo'], 'readonly', (t) => t.objectStore('resumo').getAll());
export const del = (file) => tx(['dados', 'resumo'], 'readwrite', (t) => { t.objectStore('dados').delete(file); t.objectStore('resumo').delete(file); });
