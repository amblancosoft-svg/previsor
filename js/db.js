// Almacenamiento local con IndexedDB. Todo queda en el dispositivo.
const DB_NAME = 'previsor';
const DB_VERSION = 3;
// v2: poi (puntos del mapa), map (zona descargada), products (códigos de barras conocidos)
// v3: deleted (marcas de borrado para sincronizar con la familia)
const STORES = ['pantry', 'checklist', 'contacts', 'plan', 'settings', 'poi', 'map', 'products', 'deleted'];
// Lo que se comparte con la familia (sin ajustes personales ni la zona del mapa, que pesa mucho)
const SHARED_STORES = ['pantry', 'checklist', 'contacts', 'plan', 'poi'];

const DB = (() => {
  let dbPromise;
  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }
  async function tx(store, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const s = t.objectStore(store);
      const r = fn(s);
      t.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined);
      t.onerror = () => reject(t.error);
    });
  }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  return {
    uid,
    all: (store) => tx(store, 'readonly', (s) => s.getAll()),
    get: (store, id) => tx(store, 'readonly', (s) => s.get(id)),
    onChange: null, // lo usa la sincronización
    async put(store, obj) {
      const r = await tx(store, 'readwrite', (s) => s.put({ ...obj, id: obj.id || uid(), updated: Date.now() }));
      this.onChange?.(store); return r;
    },
    raw: (store, obj) => tx(store, 'readwrite', (s) => s.put(obj)),
    rawDel: (store, id) => tx(store, 'readwrite', (s) => s.delete(id)),
    async del(store, id) {
      await tx(store, 'readwrite', (s) => s.delete(id));
      if (SHARED_STORES.includes(store)) await tx('deleted', 'readwrite', (s) => s.put({ id: store + '|' + id, store, itemId: id, updated: Date.now() }));
      this.onChange?.(store);
    },
    clear: (store) => tx(store, 'readwrite', (s) => s.clear()),
    async exportAll(stores = STORES, extra = {}) {
      const out = { app: 'previsor', version: DB_VERSION, date: new Date().toISOString(), ...extra, data: {} };
      for (const s of stores) out.data[s] = (await this.all(s)).filter((x) => !(s === 'poi' && x.osm));
      return out;
    },
    // mode 'replace': borra y restaura. mode 'merge': junta por id y gana la versión más reciente.
    async importAll(json, mode = 'replace') {
      if (!json || json.app !== 'previsor' || !json.data) throw new Error('El fichero no es de Previsor');
      let n = 0;
      for (const s of STORES) {
        if (!Array.isArray(json.data[s])) continue;
        if (mode === 'replace') await this.clear(s);
        for (const item of json.data[s]) {
          if (!item || !item.id) continue;
          if (mode === 'merge') { const cur = await this.get(s, item.id); if (cur && (cur.updated || 0) >= (item.updated || 0)) continue; }
          await this.raw(s, item); n++;
        }
      }
      return n;
    },
  };
})();
