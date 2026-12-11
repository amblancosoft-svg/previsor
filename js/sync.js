// Sincronización familiar: todos los móviles con el mismo código comparten despensa, kits, contactos,
// plan y puntos propios del mapa. Funciona offline: los cambios se guardan y se envían cuando hay red.
// Servidor: Supabase (ver supabase/schema.sql). El código familiar nunca sale del móvil: se envía su hash.
const SYNC = (() => {
  const SYNC_STORES = SHARED_STORES;
  let timer, running = false;

  const getCfg = async () => (await DB.get('settings', 'sync')) || null;
  const setCfg = (cfg) => DB.raw('settings', { ...cfg, id: 'sync' });

  function newCode() {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const r = crypto.getRandomValues(new Uint8Array(12));
    const s = [...r].map((n) => abc[n % abc.length]).join('');
    return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
  }
  const normCode = (c) => c.toUpperCase().replace(/[^A-Z0-9]/g, '');
  async function familyHash(code) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('previsor:' + normCode(code)));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function rpc(cfg, fn, body) {
    const res = await fetch(`${cfg.url.replace(/\/$/, '')}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Servidor ${res.status}: ${(await res.text()).slice(0, 120)}`);
    return res.json();
  }

  async function syncNow() {
    const cfg = await getCfg();
    if (!cfg?.code || !cfg.url || !cfg.key || running || !navigator.onLine) return null;
    running = true;
    try {
      const fam = cfg.fam || (cfg.fam = await familyHash(cfg.code));
      // 1. Enviar cambios locales
      const since = cfg.lastPush || 0; const startedAt = Date.now(); const items = [];
      for (const s of SYNC_STORES) for (const it of await DB.all(s)) {
        if (s === 'poi' && it.osm) continue;
        if ((it.updated || 0) > since) items.push({ store: s, id: it.id, data: it, updated: it.updated || startedAt });
      }
      for (const d of await DB.all('deleted')) if (d.updated > since) items.push({ store: d.store, id: d.itemId, data: null, updated: d.updated, deleted: true });
      for (let i = 0; i < items.length; i += 500) await rpc(cfg, 'previsor_push', { fam, items: items.slice(i, i + 500) });
      // 2. Recibir cambios de la familia
      let lastPull = cfg.lastPull || 0, got = 0, rows;
      do {
        rows = await rpc(cfg, 'previsor_pull', { fam, since: lastPull });
        for (const r of rows) {
          lastPull = Math.max(lastPull, Number(r.server_ts));
          if (!SYNC_STORES.includes(r.store)) continue;
          const cur = await DB.get(r.store, r.id);
          if (cur && (cur.updated || 0) >= Number(r.updated)) continue;
          if (r.deleted) await DB.rawDel(r.store, r.id); else await DB.raw(r.store, { ...r.data, updated: Number(r.updated) });
          got++;
        }
      } while (rows.length >= 5000);
      await setCfg({ ...(await getCfg()), fam, lastPush: startedAt, lastPull, lastSync: Date.now(), error: '' });
      if (got) window.dispatchEvent(new CustomEvent('previsor:synced', { detail: { got } }));
      return { sent: items.length, got };
    } catch (e) {
      await setCfg({ ...(await getCfg()), error: e.message });
      throw e;
    } finally { running = false; }
  }

  const schedule = (ms = 3000) => { clearTimeout(timer); timer = setTimeout(() => syncNow().catch(() => {}), ms); };

  async function join({ url, key, code }) {
    const cfg = { url: url.trim(), key: key.trim(), code: code.trim().toUpperCase(), lastPush: 0, lastPull: 0 };
    cfg.fam = await familyHash(cfg.code);
    await setCfg(cfg);
    return syncNow();
  }
  async function leave() { await DB.rawDel('settings', 'sync'); }

  DB.onChange = (store) => { if (SYNC_STORES.includes(store)) schedule(); };
  window.addEventListener('online', () => schedule(500));
  setInterval(() => document.visibilityState === 'visible' && schedule(0), 60000);
  schedule(1000);

  return { syncNow, join, leave, getCfg, newCode, familyHash };
})();
