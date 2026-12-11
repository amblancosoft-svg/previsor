// Previsor: app de preparación ante emergencias, 100 % offline.
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const main = $('#main');

const PANTRY_CATS = ['Agua', 'Conservas', 'Cereales y pasta', 'Legumbres', 'Lácteos y UHT', 'Snacks y energía', 'Bebé', 'Mascotas', 'Higiene', 'Medicinas', 'Otros'];

function daysUntil(dateStr) {
  if (!dateStr) return Infinity;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.round((new Date(dateStr + 'T00:00:00') - today) / 86400000);
}
function expiryBadge(dateStr) {
  const d = daysUntil(dateStr);
  if (d === Infinity) return '<span class="badge">Sin fecha</span>';
  if (d < 0) return `<span class="badge bad">Caducado hace ${-d} d</span>`;
  if (d <= 30) return `<span class="badge warn">Caduca en ${d} d</span>`;
  return `<span class="badge ok">${new Date(dateStr).toLocaleDateString('es-ES')}</span>`;
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2200);
}

// ---------- Vistas ----------
async function viewHome() {
  const pantry = await DB.all('pantry');
  const checks = await DB.all('checklist');
  const done = new Set(checks.filter((c) => c.done).map((c) => c.id));
  const expired = pantry.filter((p) => daysUntil(p.expiry) < 0).length;
  const soon = pantry.filter((p) => { const d = daysUntil(p.expiry); return d >= 0 && d <= 30; }).length;
  const kits = CHECKLIST_TEMPLATES.map((t) => {
    const custom = checks.filter((c) => c.list === t.id);
    const total = t.items.length + custom.length;
    const ok = t.items.filter(([id]) => done.has(id)).length + custom.filter((c) => c.done).length;
    return { ...t, pct: total ? Math.round((ok / total) * 100) : 0 };
  });
  const avg = Math.round(kits.reduce((a, k) => a + k.pct, 0) / kits.length);
  main.innerHTML = `
    <section class="hero">
      <div class="ring" style="--p:${avg}"><span>${avg}%</span></div>
      <div><h2>Tu nivel de preparación</h2><p class="muted">Media de tus kits completados</p></div>
    </section>
    <a class="sos" href="tel:112">📞 Llamar al 112</a>
    <div class="grid2">
      <a class="tile ${expired ? 'bad' : ''}" href="#/despensa"><b>${expired}</b><span>caducados</span></a>
      <a class="tile ${soon ? 'warn' : ''}" href="#/despensa"><b>${soon}</b><span>caducan en 30 días</span></a>
    </div>
    <h3>Kits</h3>
    ${kits.map((k) => `<a class="row link" href="#/kits/${k.id}"><span class="ico">${k.icon}</span><span class="grow">${esc(k.title)}<div class="bar"><i style="width:${k.pct}%"></i></div></span><b>${k.pct}%</b></a>`).join('')}
    <h3>Herramientas</h3>
    <div class="grid2">
      <a class="tile" href="#/calculadora"><b>🧮</b><span>Calculadora de reservas</span></a>
      <a class="tile" href="#/ajustes"><b>👨‍👩‍👧</b><span>Familia, compartir y copias</span></a>
    </div>`;
}

async function pantryStats(items) {
  const hh = (await DB.get('settings', 'calc')) || { adultos: 2, ninos: 0, mayores: 0, mascotasKg: 0 };
  const daily = CALC.compute({ ...hh, dias: 1 });
  const ok = items.filter((i) => daysUntil(i.expiry) >= 0);
  const kcal = ok.reduce((a, i) => a + (Number(i.kcal) || 0) * (Number(i.qty) || 0), 0);
  const litros = ok.filter((i) => i.cat === 'Agua').reduce((a, i) => a + (Number(i.qty) || 0) * (i.unit === 'L' ? 1 : Number(i.litros) || 0), 0);
  const sinKcal = ok.filter((i) => !i.kcal && !['Agua', 'Higiene', 'Medicinas', 'Mascotas'].includes(i.cat)).length;
  return { kcal, litros, sinKcal, personas: daily.personas,
    diasComida: daily.kcal ? kcal / daily.kcal : 0, diasAgua: daily.agua ? litros / daily.agua : 0 };
}

async function viewPantry() {
  const items = (await DB.all('pantry')).sort((a, b) => daysUntil(a.expiry) - daysUntil(b.expiry));
  const filter = sessionStorage.getItem('pantryFilter') || '';
  const q = sessionStorage.getItem('pantryQ') || '';
  const shown = items.filter((i) => (!filter || i.cat === filter) && (!q || (i.name + ' ' + (i.loc || '')).toLowerCase().includes(q.toLowerCase())));
  const st = await pantryStats(items);
  const fmtD = (d) => (d >= 1 ? Math.floor(d) : d > 0 ? '<1' : 0);
  main.innerHTML = `
    <div class="head"><h2>Despensa</h2><button class="btn" id="add">＋ Añadir</button></div>
    <button class="btn primary block" id="scan">📷 Añadir con foto (código y caducidad)</button>
    <div class="grid2">
      <a class="tile ${st.diasComida < 3 ? 'warn' : ''}" href="#/calculadora"><b>${fmtD(st.diasComida)} días</b><span>de comida para ${st.personas} pers. (${Math.round(st.kcal).toLocaleString('es-ES')} kcal)</span></a>
      <a class="tile ${st.diasAgua < 3 ? 'warn' : ''}" href="#/calculadora"><b>${fmtD(st.diasAgua)} días</b><span>de agua (${Math.round(st.litros)} L)</span></a>
    </div>
    ${st.sinKcal ? `<p class="muted small">${st.sinKcal} producto(s) sin kcal no cuentan en los días de comida. Edítalos para añadirlas.</p>` : ''}
    <div class="grid2 filters">
      <label>Buscar<input id="q" type="search" value="${esc(q)}" placeholder="Nombre o ubicación"></label>
      <label>Categoría<select id="f"><option value="">Todas (${items.length})</option>${PANTRY_CATS.map((c) => `<option ${c === filter ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    </div>
    ${shown.length ? '' : '<p class="empty">Aún no hay nada aquí. Añade lo que tienes guardado, con una foto o a mano, y te avisaremos antes de que caduque.</p>'}
    <ul class="list">${shown.map((i) => `
      <li class="row" data-id="${i.id}">
        ${i.photo ? `<img class="thumb" src="${i.photo}" alt="">` : ''}
        <span class="grow"><b>${esc(i.name)}</b><br><small class="muted">${esc(i.qty)} ${esc(i.unit)} · ${esc(i.cat)}${i.loc ? ' · ' + esc(i.loc) : ''}</small><br>${expiryBadge(i.expiry)}</span>
        <button class="icon use" data-use="${i.id}" aria-label="Consumir una unidad de ${esc(i.name)}">−1</button>
      </li>`).join('')}</ul>`;
  $('#f').onchange = (e) => { sessionStorage.setItem('pantryFilter', e.target.value); viewPantry(); };
  $('#q').onchange = (e) => { sessionStorage.setItem('pantryQ', e.target.value); viewPantry(); };
  $('#add').onclick = () => pantryForm();
  $('#scan').onclick = () => scanSheet();
  main.querySelectorAll('[data-use]').forEach((b) => (b.onclick = async (e) => {
    e.stopPropagation();
    const it = items.find((i) => i.id === b.dataset.use);
    const qty = Math.max(0, (Number(it.qty) || 0) - 1);
    if (qty === 0 && confirm(`Se ha acabado "${it.name}". ¿Quitarlo de la despensa?`)) await DB.del('pantry', it.id);
    else await DB.put('pantry', { ...it, qty });
    viewPantry();
  }));
  main.querySelectorAll('li[data-id]').forEach((li) => (li.onclick = () => pantryForm(items.find((i) => i.id === li.dataset.id))));
}

function scanSheet() {
  openSheet(`<h2>Añadir con foto</h2>
    <p class="muted">Haz una foto donde se vea el <b>código de barras</b> y otra de la <b>fecha de caducidad</b> (puedes elegir las dos a la vez). Todo se procesa en el móvil, sin internet.</p>
    <label class="btn primary block">📷 Hacer o elegir fotos<input type="file" id="ph" accept="image/*" capture="environment" multiple hidden></label>
    <p id="sst" class="muted small" aria-live="polite"></p>
`);
  $('#ph').onchange = async (e) => {
    const files = [...e.target.files]; if (!files.length) return;
    try {
      const r = await SCAN.analyze(files, (s) => ($('#sst').textContent = s));
      const p = r.product || {};
      const msg = [r.barcode ? `Código ${r.barcode}${r.product ? ' ✔' : ' (producto no encontrado, complétalo a mano)'}` : 'Sin código de barras',
        r.expiry ? `Caducidad leída: ${new Date(r.expiry).toLocaleDateString('es-ES')} — revísala` : 'No se leyó la fecha: ponla a mano'].join(' · ');
      pantryForm({ name: p.name || '', cat: p.cat, unit: p.unit || 'ud', kcal: p.kcal || '', size: p.size || '', barcode: r.barcode || '', expiry: r.expiry || '', photo: r.photo, qty: 1 }, msg);
    } catch (err) { $('#sst').textContent = 'No se pudo analizar la foto: ' + err.message; }
  };
}

function pantryForm(item = {}, notice = '') {
  openSheet(`
    <h2>${item.id ? 'Editar' : 'Añadir'} producto</h2>
    ${notice ? `<p class="notice">${esc(notice)}</p>` : ''}
    ${item.photo ? `<img class="photo" src="${item.photo}" alt="Foto del producto">` : ''}
    <form id="pf">
      <label>Nombre<input name="name" required value="${esc(item.name)}" placeholder="Ej. Lentejas en bote"></label>
      <label>Categoría<select name="cat">${PANTRY_CATS.map((c) => `<option ${c === item.cat ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <div class="grid2">
        <label>Cantidad<input name="qty" type="number" min="0" step="any" value="${esc(item.qty ?? 1)}"></label>
        <label>Unidad<input name="unit" value="${esc(item.unit ?? 'ud')}" list="units"></label>
      </div>
      <datalist id="units"><option>ud</option><option>L</option><option>kg</option><option>latas</option><option>paquetes</option></datalist>
      <label>Fecha de caducidad<input name="expiry" type="date" value="${esc(item.expiry)}"></label>
      <div class="grid2">
        <label>kcal por unidad<input name="kcal" type="number" min="0" value="${esc(item.kcal)}" placeholder="Ej. 400"></label>
        <label>Código de barras<input name="barcode" inputmode="numeric" value="${esc(item.barcode)}"></label>
      </div>
      <label>Ubicación<input name="loc" value="${esc(item.loc)}" placeholder="Ej. Trastero, estante 2"></label>
      <div class="actions">
        ${item.id ? '<button type="button" class="btn danger" id="del">Borrar</button>' : ''}
        <button class="btn primary">Guardar</button>
      </div>
    </form>`);
  const form = $('#pf');
  form.barcode.onchange = async () => {
    const p = await SCAN.lookup(form.barcode.value.trim());
    if (p && !form.name.value) { form.name.value = p.name || ''; if (p.cat) form.cat.value = p.cat; if (p.kcal) form.kcal.value = p.kcal; if (p.unit) form.unit.value = p.unit; }
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const saved = { ...item, ...f, qty: Number(f.qty), kcal: f.kcal === '' ? '' : Number(f.kcal) };
    await DB.put('pantry', saved); await SCAN.remember(saved);
    closeSheet(); toast('Guardado'); location.hash === '#/despensa' ? viewPantry() : (location.hash = '#/despensa');
  };
  if (item.id) $('#del').onclick = async () => { if (confirm('¿Borrar este producto?')) { await DB.del('pantry', item.id); closeSheet(); viewPantry(); } };
}
async function viewKits(id) {
  const checks = await DB.all('checklist');
  const byId = Object.fromEntries(checks.map((c) => [c.id, c]));
  if (!id) {
    main.innerHTML = `<h2>Kits y checklists</h2>` + CHECKLIST_TEMPLATES.map((t) => {
      const custom = checks.filter((c) => c.list === t.id);
      const ok = t.items.filter(([i]) => byId[i]?.done).length + custom.filter((c) => c.done).length;
      return `<a class="row link" href="#/kits/${t.id}"><span class="ico">${t.icon}</span><span class="grow"><b>${esc(t.title)}</b><br><small class="muted">${esc(t.note)}</small></span><b>${ok}/${t.items.length + custom.length}</b></a>`;
    }).join('');
    return;
  }
  const t = CHECKLIST_TEMPLATES.find((x) => x.id === id);
  if (!t) return (location.hash = '#/kits');
  const custom = checks.filter((c) => c.list === id);
  const all = [...t.items.map(([i, text]) => ({ id: i, text, done: !!byId[i]?.done })), ...custom];
  main.innerHTML = `
    <a href="#/kits" class="back">‹ Kits</a>
    <h2>${t.icon} ${esc(t.title)}</h2><p class="muted">${esc(t.note)}</p>
    <ul class="list checks">${all.map((c) => `
      <li class="row"><label class="grow check"><input type="checkbox" data-id="${c.id}" ${c.done ? 'checked' : ''}><span>${esc(c.text)}</span></label>
      ${c.custom ? `<button class="icon" data-del="${c.id}" aria-label="Quitar">✕</button>` : ''}</li>`).join('')}</ul>
    <form id="addc" class="inline"><label class="sr" for="nc">Nuevo elemento</label><input id="nc" placeholder="Añadir algo propio…" required><button class="btn">＋</button></form>`;
  main.querySelectorAll('input[type=checkbox]').forEach((cb) => (cb.onchange = async () => {
    const prev = byId[cb.dataset.id] || custom.find((c) => c.id === cb.dataset.id) || { id: cb.dataset.id };
    await DB.put('checklist', { ...prev, done: cb.checked });
    byId[cb.dataset.id] = { ...prev, done: cb.checked };
  }));
  main.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => { await DB.del('checklist', b.dataset.del); viewKits(id); }));
  $('#addc').onsubmit = async (e) => {
    e.preventDefault();
    await DB.put('checklist', { id: 'u-' + DB.uid(), list: id, text: $('#nc').value.trim(), custom: true, done: false });
    viewKits(id);
  };
}

function viewGuides(id) {
  if (!id) {
    const cats = [...new Set(GUIDES.map((g) => g.cat))];
    main.innerHTML = `<h2>Guías de supervivencia</h2>
      <label class="sr" for="q">Buscar guía</label><input id="q" type="search" placeholder="Buscar: agua, apagón, fuego…">
      <div id="gl">${cats.map((c) => `<h3>${c}</h3>` + GUIDES.filter((g) => g.cat === c).map((g) =>
        `<a class="row link" data-text="${esc((g.title + ' ' + g.steps.join(' ')).toLowerCase())}" href="#/guias/${g.id}"><span class="ico">${g.icon}</span><span class="grow">${esc(g.title)}</span>›</a>`).join('')).join('')}</div>`;
    $('#q').oninput = (e) => {
      const q = e.target.value.toLowerCase();
      main.querySelectorAll('#gl a').forEach((a) => (a.hidden = q && !a.dataset.text.includes(q)));
    };
    return;
  }
  const g = GUIDES.find((x) => x.id === id);
  if (!g) return (location.hash = '#/guias');
  main.innerHTML = `<a href="#/guias" class="back">‹ Guías</a>
    <h2>${g.icon} ${esc(g.title)}</h2>
    <ol class="steps">${g.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
    <p class="muted small">Fuente: ${esc(g.source)}. Información orientativa; en una emergencia sigue siempre las indicaciones del 112 y las autoridades.</p>`;
}

async function viewPlan() {
  const contacts = await DB.all('contacts');
  const plan = (await DB.get('plan', 'main')) || { id: 'main' };
  const fields = [
    ['puntoCerca', 'Punto de encuentro cerca de casa', 'Ej. Portal del colegio'],
    ['puntoLejos', 'Punto de encuentro fuera del barrio', 'Ej. Casa de la abuela'],
    ['contactoFuera', 'Contacto fuera de la zona', 'Persona a la que todos avisan'],
    ['canal', 'Canal de walkie / emisora', 'Ej. PMR canal 7'],
    ['medica', 'Información médica (alergias, medicación, grupo sanguíneo)', ''],
    ['notas', 'Otras notas (llaves de paso, mascotas…)', ''],
  ];
  main.innerHTML = `
    <h2>Plan familiar</h2>
    <div class="head"><h3>Contactos de emergencia</h3><button class="btn" id="addct">＋ Añadir</button></div>
    <ul class="list">
      <li class="row"><span class="ico">🚑</span><span class="grow"><b>Emergencias</b><br><small class="muted">112</small></span><a class="btn" href="tel:112">Llamar</a></li>
      ${contacts.map((c) => `<li class="row" data-id="${c.id}"><span class="ico">👤</span><span class="grow"><b>${esc(c.name)}</b><br><small class="muted">${esc(c.rel)} · ${esc(c.phone)}</small></span><a class="btn" href="tel:${esc(c.phone)}">Llamar</a></li>`).join('')}
    </ul>
    <h3>Qué hacemos si pasa algo</h3>
    <form id="planf">
      ${fields.map(([k, l, p]) => (k === 'medica' || k === 'notas'
        ? `<label>${l}<textarea name="${k}" rows="3">${esc(plan[k])}</textarea></label>`
        : `<label>${l}<input name="${k}" value="${esc(plan[k])}" placeholder="${p}"></label>`)).join('')}
      <button class="btn primary">Guardar plan</button>
    </form>`;
  $('#addct').onclick = () => contactForm();
  main.querySelectorAll('li[data-id]').forEach((li) => (li.onclick = (e) => { if (e.target.tagName !== 'A') contactForm(contacts.find((c) => c.id === li.dataset.id)); }));
  $('#planf').onsubmit = async (e) => {
    e.preventDefault();
    await DB.put('plan', { ...plan, ...Object.fromEntries(new FormData(e.target)) });
    toast('Plan guardado');
  };
}

function contactForm(c = {}) {
  openSheet(`<h2>${c.id ? 'Editar' : 'Nuevo'} contacto</h2>
    <form id="cf">
      <label>Nombre<input name="name" required value="${esc(c.name)}"></label>
      <label>Teléfono<input name="phone" type="tel" required value="${esc(c.phone)}"></label>
      <label>Relación<input name="rel" value="${esc(c.rel)}" placeholder="Ej. Hermana, vecino, médico"></label>
      <div class="actions">${c.id ? '<button type="button" class="btn danger" id="del">Borrar</button>' : ''}<button class="btn primary">Guardar</button></div>
    </form>`);
  $('#cf').onsubmit = async (e) => { e.preventDefault(); await DB.put('contacts', { ...c, ...Object.fromEntries(new FormData(e.target)) }); closeSheet(); viewPlan(); };
  if (c.id) $('#del').onclick = async () => { if (confirm('¿Borrar contacto?')) { await DB.del('contacts', c.id); closeSheet(); viewPlan(); } };
}

async function viewCalc() {
  const saved = (await DB.get('settings', 'calc')) || { id: 'calc', adultos: 2, ninos: 0, mayores: 0, mascotasKg: 0, dias: 3 };
  const fields = [['adultos', 'Adultos'], ['ninos', 'Niños (<12)'], ['mayores', 'Mayores (65+)'], ['mascotasKg', 'Mascotas (kg en total)'], ['dias', 'Días de autonomía']];
  main.innerHTML = `<a href="#/" class="back">‹ Inicio</a><h2>Calculadora de reservas</h2>
    <form id="cf" class="grid2">${fields.map(([k, l]) => `<label>${l}<input type="number" min="0" name="${k}" value="${saved[k]}"></label>`).join('')}</form>
    <div id="res"></div>
    <p class="muted small">Referencia: 4 L de agua por persona y día (beber, cocinar e higiene mínima) y 1.400–2.000 kcal según edad. La UE recomienda poder aguantar al menos 72 horas.</p>`;
  const render = () => {
    const v = Object.fromEntries([...new FormData($('#cf'))].map(([k, x]) => [k, Math.max(0, Number(x) || 0)]));
    const r = CALC.compute(v);
    $('#res').innerHTML = `<div class="results">
      <div><b>${r.agua} L</b><span>de agua (${r.garrafas8} garrafas de 8 L)</span></div>
      <div><b>${r.kcal.toLocaleString('es-ES')}</b><span>kcal de comida</span></div>
      <div><b>≈ ${r.latas}</b><span>latas de conserva de 400 kcal</span></div>
      <div><b>${r.arrozKg} kg</b><span>de arroz o pasta (40 % de la energía)</span></div>
      <div><b>${r.pilas}</b><span>pilas de repuesto</span></div></div>`;
    DB.put('settings', { id: 'calc', ...v });
  };
  $('#cf').oninput = render; render();
}

const NATIVE = !!window.Capacitor?.isNativePlatform?.();
async function shareOrDownload(obj, filename) {
  if (NATIVE) { // APK: se guarda en la caché y se abre el menú de compartir de Android
    const { Filesystem, Share } = window.Capacitor.Plugins;
    const { uri } = await Filesystem.writeFile({ path: filename, data: JSON.stringify(obj), directory: 'CACHE', encoding: 'utf8' });
    try { await Share.share({ title: 'Datos de Previsor', files: [uri], dialogTitle: 'Enviar a…' }); } catch (e) { if (!/cancel/i.test(e.message)) toast('No se pudo compartir: ' + e.message); }
    return;
  }
  const file = new File([JSON.stringify(obj)], filename, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Datos de Previsor' }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: filename });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function viewSettings() {
  const day = new Date().toISOString().slice(0, 10);
  const cfg = await SYNC.getCfg();
  const C = window.PREVISOR_CONFIG || {};
  const famHtml = cfg?.code ? `
    <div class="results"><div><b>${esc(cfg.code)}</b><span>tu código familiar</span></div></div>
    <p class="muted small">${cfg.lastSync ? 'Última sincronización: ' + new Date(cfg.lastSync).toLocaleString('es-ES') : 'Aún no se ha sincronizado'}${cfg.error ? ' · ⚠️ ' + esc(cfg.error) : ''}</p>
    <button class="btn primary block" id="snow">🔄 Sincronizar ahora</button>
    <button class="btn block" id="sqr">🔳 Mostrar QR para unir a un familiar</button>
    <button class="btn danger block" id="sleave">Salir de la familia</button>` : `
    <p>Con un código, todos los móviles de la familia comparten despensa, kits, contactos, plan y puntos del mapa. Sin red sigue funcionando y se pone al día al volver la conexión.</p>
    <form id="fam">
      <label>Código familiar<input name="code" placeholder="Ej. ABCD-EFGH-JKLM" autocomplete="off"></label>
      <details ${C.supabaseUrl ? '' : 'open'}><summary class="muted small">Servidor</summary>
        <label>URL del servidor<input name="url" value="${esc(cfg?.url || C.supabaseUrl || '')}" placeholder="https://xxxx.supabase.co"></label>
        <label>Clave pública<input name="key" value="${esc(cfg?.key || C.supabaseKey || '')}"></label>
      </details>
      <p id="fst" class="muted small" aria-live="polite"></p>
      <div class="grid2"><button type="button" class="btn" id="fnew">✨ Crear familia</button><button class="btn primary">Unirme</button></div>
      <label class="btn block">📷 Unirme escaneando un QR<input type="file" id="fscan" accept="image/*" capture="environment" hidden></label>
    </form>`;
  main.innerHTML = `<a href="#/" class="back">‹ Inicio</a>
    <h2>Familia</h2>${famHtml}
    <h2>Compartir sin internet</h2>
    <p class="muted">Envía tus datos por WhatsApp, Bluetooth o USB, o enseña un QR. Al recibir se <b>fusiona</b>: no se borra nada y gana el cambio más reciente.</p>
    <button class="btn block" id="share">📤 Compartir mis datos (archivo)</button>
    <label class="btn block">📥 Recibir datos (archivo)<input type="file" id="merge" accept="application/json,.json" hidden></label>
    <div class="grid2"><button class="btn" id="qrplan">🔳 QR de plan y contactos</button>
      <label class="btn">📷 Leer QR<input type="file" id="qrread" accept="image/*" capture="environment" hidden></label></div>
    <h2>Copia de seguridad</h2>
    <p class="muted">Tus datos están en este dispositivo. Guarda una copia completa de vez en cuando.</p>
    <button class="btn block" id="exp">⬇️ Guardar copia completa</button>
    <label class="btn block">♻️ Restaurar copia (reemplaza todo)<input type="file" id="imp" accept="application/json,.json" hidden></label>
    <h3>Estado</h3>
    <p id="st" class="muted"></p>
    <button class="btn danger block" id="wipe">Borrar todos mis datos</button>`;
  $('#st').textContent = (navigator.onLine ? '🟢 Con conexión' : '🔴 Sin conexión') + ' · ' +
    (NATIVE || navigator.serviceWorker?.controller ? 'Lista para usar offline ✅' : 'Preparando modo offline…');

  const joinWith = async (data) => {
    if (!data.url || !data.key) throw new Error('Falta la URL o la clave del servidor');
    if (!/^[A-Z0-9]{4}-?[A-Z0-9]{4}-?[A-Z0-9]{4}$/i.test(data.code.trim())) throw new Error('El código tiene que ser como ABCD-EFGH-JKLM');
    if (!navigator.onLine) throw new Error('Para unirte hace falta conexión la primera vez');
    const r = await SYNC.join(data);
    toast(`Unido a la familia · ${r ? r.got : 0} elementos recibidos`); viewSettings();
  };
  if (cfg?.code) {
    $('#snow').onclick = async () => { try { const r = await SYNC.syncNow(); toast(r ? `Enviados ${r.sent} · recibidos ${r.got}` : 'Sin conexión: se sincronizará luego'); } catch (e) { toast('Error: ' + e.message); } viewSettings(); };
    $('#sqr').onclick = () => QR.show({ t: 'join', url: cfg.url, key: cfg.key, code: cfg.code }, 'Unirse a mi familia', 'Tu familiar abre Previsor › Familia › «Unirme escaneando un QR» y hace una foto a este código. Contiene el código familiar: enséñalo solo a tu familia.');
    $('#sleave').onclick = async () => { if (confirm('Dejarás de sincronizar. Tus datos se quedan en este móvil. ¿Seguir?')) { await SYNC.leave(); viewSettings(); } };
  } else {
    const form = $('#fam');
    $('#fnew').onclick = () => { form.code.value = SYNC.newCode(); $('#fst').textContent = 'Código creado. Pulsa «Unirme» para empezar y luego compártelo con tu familia.'; };
    form.onsubmit = async (e) => {
      e.preventDefault();
      try { await joinWith(Object.fromEntries(new FormData(form))); } catch (err) { $('#fst').textContent = '⚠️ ' + err.message; }
    };
    $('#fscan').onchange = async (e) => {
      try { const d = await QR.readFile(e.target.files[0]); if (d.t !== 'join') throw new Error('Ese QR no es de unirse a una familia'); await joinWith(d); }
      catch (err) { $('#fst').textContent = '⚠️ ' + err.message; }
    };
  }
  $('#qrplan').onclick = async () => {
    const plan = await DB.get('plan', 'main'); const contacts = (await DB.all('contacts')).map(({ id, name, phone, rel, updated }) => ({ id, name, phone, rel, updated }));
    QR.show({ t: 'data', data: { plan: plan ? [plan] : [], contacts } }, 'Plan y contactos', 'Tu familiar abre Previsor › Familia › «Leer QR» y hace una foto. Funciona sin internet.');
  };
  $('#qrread').onchange = async (e) => {
    try {
      const d = await QR.readFile(e.target.files[0]);
      if (d.t === 'join') return joinWith(d);
      const n = await DB.importAll({ app: 'previsor', data: d.data }, 'merge'); toast(`Recibido: ${n} elementos`);
    } catch (err) { toast('⚠️ ' + err.message); }
  };
  $('#share').onclick = async () => shareOrDownload(await DB.exportAll(SHARED_STORES, { kind: 'familia' }), `previsor-familia-${day}.json`);
  $('#exp').onclick = async () => shareOrDownload(await DB.exportAll(), `previsor-copia-${day}.json`);
  $('#merge').onchange = async (e) => {
    try { const n = await DB.importAll(JSON.parse(await e.target.files[0].text()), 'merge'); toast(`Recibido: ${n} elementos nuevos o actualizados`); }
    catch (err) { alert('No se pudo recibir: ' + err.message); }
  };
  $('#imp').onchange = async (e) => {
    if (!confirm('Se reemplazarán tus datos por los de la copia. ¿Seguir?')) return;
    try { await DB.importAll(JSON.parse(await e.target.files[0].text()), 'replace'); toast('Copia restaurada'); }
    catch (err) { alert('No se pudo restaurar: ' + err.message); }
  };
  $('#wipe').onclick = async () => {
    if (!confirm('Se borrará la despensa, los kits, los contactos, el plan y el mapa de este móvil. ¿Seguro?')) return;
    for (const s of STORES) await DB.clear(s);
    toast('Datos borrados'); viewSettings();
  };
}

// ---------- Hoja inferior (formularios) ----------
function openSheet(html) { $('#sheet-body').innerHTML = html; $('#sheet').showModal(); }
function closeSheet() { $('#sheet').close(); }
$('#sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); });

// ---------- Router ----------
const routes = { '': viewHome, despensa: viewPantry, kits: viewKits, guias: viewGuides, plan: viewPlan, calculadora: viewCalc, ajustes: viewSettings, mapa: viewMap };
async function route() {
  const [name = '', arg] = location.hash.replace(/^#\/?/, '').split('/');
  (routes[name] || viewHome)(arg);
  document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('on', a.dataset.r === name));
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
// Si llegan cambios de la familia, refrescamos la pantalla (salvo con un formulario abierto)
window.addEventListener('previsor:synced', (e) => { toast(`Familia: ${e.detail.got} cambios recibidos`); if (!$('#sheet').open) route(); });
route();

// ---------- Offline ----------
function updateNet() { document.body.classList.toggle('offline', !navigator.onLine); }
window.addEventListener('online', updateNet); window.addEventListener('offline', updateNet); updateNet();
// En el APK los ficheros ya van dentro de la app: no hace falta service worker.
if ('serviceWorker' in navigator && !window.Capacitor?.isNativePlatform?.()) navigator.serviceWorker.register('sw.js');
