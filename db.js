// Petit magasin clé → valeur dans IndexedDB (repli en mémoire si indisponible).
let dbp = null;
const mem = new Map();
function open() {
  if (dbp) return dbp;
  dbp = new Promise(res => {
    setTimeout(() => res(null), 2000); // stockage indisponible (cadre isolé) : on garde tout en mémoire
    try {
      const r = indexedDB.open('coupdoeil', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch { res(null); }
  });
  return dbp;
}
function tx(mode, fn) {
  return open().then(db => new Promise(res => {
    if (!db) { res(fn(null)); return; }
    try {
      const t = db.transaction('kv', mode); const st = t.objectStore('kv');
      const r = fn(st);
      t.oncomplete = () => res(r && 'result' in r ? r.result : undefined);
      t.onerror = () => res(undefined);
    } catch { res(undefined); }
  }));
}
export const kv = {
  get: k => tx('readonly', st => st ? st.get(k) : { result: mem.get(k) }),
  set: (k, v) => tx('readwrite', st => st ? st.put(v, k) : (mem.set(k, v), null)),
  del: k => tx('readwrite', st => st ? st.delete(k) : (mem.delete(k), null)),
};
