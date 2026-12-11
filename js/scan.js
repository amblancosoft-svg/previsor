// Añadir productos con foto: código de barras (BarcodeDetector), lectura de la fecha de caducidad (OCR
// con Tesseract incluido en la app, sin red) y búsqueda del producto en Open Food Facts si hay conexión.
const SCAN = (() => {
  const MONTHS = { ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12 };
  const pad = (n) => String(n).padStart(2, '0');
  const fullYear = (y) => (y < 100 ? 2000 + y : y);
  const lastDay = (y, m) => new Date(y, m, 0).getDate();

  // Devuelve 'AAAA-MM-DD' o null a partir del texto leído en el envase.
  function parseExpiry(raw) {
    const text = raw.toUpperCase().replace(/[O]/g, (c, i, s) => (/\d/.test(s[i - 1] || '') || /\d/.test(s[i + 1] || '') ? '0' : c));
    const found = [];
    const add = (y, m, d, idx) => {
      y = fullYear(+y); m = +m; d = d == null ? lastDay(y, m) : +d;
      if (m < 1 || m > 12 || d < 1 || d > lastDay(y, m) || y < 2015 || y > 2045) return;
      found.push({ date: `${y}-${pad(m)}-${pad(d)}`, idx });
    };
    let m;
    const reYMD = /\b(20\d{2})[./\-\s](\d{1,2})[./\-\s](\d{1,2})\b/g;
    while ((m = reYMD.exec(text))) add(m[1], m[2], m[3], m.index);
    const reDMY = /\b(\d{1,2})[./\-\s](\d{1,2})[./\-\s](\d{2}|\d{4})\b/g;
    while ((m = reDMY.exec(text))) add(m[3], m[2], m[1], m.index);
    const reMonName = /\b(?:(\d{1,2})[./\-\s]?)?(ENE|JAN|FEB|MAR|ABR|APR|MAY|JUN|JUL|AGO|AUG|SEP|SET|OCT|NOV|DIC|DEC)[A-Z]*[./\-\s]?(\d{2}|\d{4})\b/g;
    while ((m = reMonName.exec(text))) add(m[3], MONTHS[m[2].toLowerCase()], m[1] ?? null, m.index);
    const reMY = /\b(\d{1,2})[./\-](20\d{2}|\d{2})\b(?![./\-]\d)/g;
    while ((m = reMY.exec(text))) if (!found.some((f) => Math.abs(f.idx - m.index) < 4)) add(m[2], m[1], null, m.index);
    if (!found.length) return null;
    // Preferimos la fecha que sigue a "CAD", "CONS. PREF", "EXP", "BBE"…; si no, la más lejana.
    const kw = /(CAD|CONS|PREF|EXP|BBE|BEST|BEFORE|VENC|USE BY|MHD|DLC)/g; const kwIdx = [];
    while ((m = kw.exec(text))) kwIdx.push(m.index);
    if (kwIdx.length) {
      const near = found.map((f) => ({ ...f, dist: Math.min(...kwIdx.map((k) => (f.idx >= k ? f.idx - k : 999))) })).sort((a, b) => a.dist - b.dist)[0];
      if (near.dist < 40) return near.date;
    }
    return found.map((f) => f.date).sort().pop();
  }

  async function loadImage(file) {
    const url = URL.createObjectURL(file);
    const img = new Image(); img.src = url; await img.decode(); URL.revokeObjectURL(url);
    return img;
  }
  function toCanvas(img, maxSide) {
    const s = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c;
  }
  const thumbnail = (img) => toCanvas(img, 320).toDataURL('image/jpeg', 0.7);

  async function readBarcode(img) {
    if (!('BarcodeDetector' in window)) return null;
    try {
      const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'] });
      const codes = await det.detect(toCanvas(img, 1600));
      return codes[0]?.rawValue || null;
    } catch { return null; }
  }

  let workerP;
  function ocrWorker() {
    if (!workerP) {
      workerP = new Promise((resolve, reject) => {
        const s = document.createElement('script'); s.src = 'vendor/tesseract/tesseract.min.js';
        s.onload = resolve; s.onerror = () => reject(new Error('No se pudo cargar el lector de texto')); document.head.appendChild(s);
      }).then(() => Tesseract.createWorker('eng', 1, {
        workerPath: new URL('vendor/tesseract/worker.min.js', location.href).href,
        corePath: new URL('vendor/tesseract/', location.href).href,
        langPath: new URL('vendor/tesseract/lang', location.href).href,
        gzip: false, cacheMethod: 'none',
      }));
      workerP.catch(() => (workerP = null));
    }
    return workerP;
  }
  async function readText(img) {
    const w = await ocrWorker();
    const c = toCanvas(img, 1800); const ctx = c.getContext('2d');
    // Blanco y negro con contraste alto: mejora la lectura de fechas impresas en latas.
    const d = ctx.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < d.data.length; i += 4) {
      const g = 0.3 * d.data[i] + 0.59 * d.data[i + 1] + 0.11 * d.data[i + 2];
      const v = Math.max(0, Math.min(255, (g - 128) * 1.6 + 128)); d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    }
    ctx.putImageData(d, 0, 0);
    const { data } = await w.recognize(c);
    return data.text || '';
  }

  const CAT_MAP = [[/water|eaux|agua/, 'Agua'], [/legume|lentil|chickpea|bean|garbanzo|lenteja|alubia/, 'Legumbres'], [/rice|pasta|cereal|arroz|bread|flour/, 'Cereales y pasta'],
    [/milk|dairy|leche|cheese/, 'Lácteos y UHT'], [/canned|conserva|tuna|atun|sardine|preserved/, 'Conservas'], [/snack|chocolate|biscuit|bar|nuts|galleta/, 'Snacks y energía'],
    [/baby/, 'Bebé'], [/pet|dog|cat-food/, 'Mascotas']];
  async function lookup(code) {
    const local = await DB.get('products', code);
    if (local) return local;
    if (!navigator.onLine) return null;
    try {
      const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_es,brands,quantity,product_quantity,energy-kcal_100g,nutriments,categories_tags`);
      if (!r.ok) return null;
      const j = await r.json(); if (j.status !== 1) return null;
      const p = j.product; const cats = (p.categories_tags || []).join(' ');
      const kcal100 = p.nutriments?.['energy-kcal_100g'];
      const grams = Number(p.product_quantity) || null;
      return {
        id: code,
        name: [p.product_name_es || p.product_name, p.brands?.split(',')[0]].filter(Boolean).join(' · '),
        cat: (CAT_MAP.find(([re]) => re.test(cats)) || [, 'Otros'])[1],
        kcal: kcal100 && grams ? Math.round((kcal100 * grams) / 100) : '',
        size: p.quantity || '',
      };
    } catch { return null; }
  }
  async function remember(item) {
    if (item.barcode) await DB.put('products', { id: item.barcode, name: item.name, cat: item.cat, unit: item.unit, kcal: item.kcal, size: item.size || '' });
  }

  // Analiza una o varias fotos y devuelve los datos encontrados.
  async function analyze(files, onStatus) {
    const out = {};
    for (const f of files) {
      const img = await loadImage(f);
      if (!out.photo) out.photo = thumbnail(img);
      if (!out.barcode) { onStatus('Buscando código de barras…'); out.barcode = await readBarcode(img); }
      if (!out.expiry) {
        onStatus('Leyendo la fecha de caducidad… (la primera vez tarda unos segundos)');
        try { out.text = await readText(img); out.expiry = parseExpiry(out.text); } catch (e) { out.ocrError = e.message; }
      }
    }
    if (out.barcode) { onStatus('Buscando el producto…'); out.product = await lookup(out.barcode); }
    return out;
  }

  return { analyze, parseExpiry, remember, lookup, hasBarcode: () => 'BarcodeDetector' in window };
})();
