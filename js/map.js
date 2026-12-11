// Mapa offline: descarga una vez (con red) puntos de interés y caminos de OpenStreetMap
// para una zona y luego los dibuja sin conexión, con tu posición GPS (el GPS no necesita red).
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

const POI_TYPES = {
  agua: { label: 'Fuente de agua potable', icon: '🚰', color: '#3fa7e0' },
  manantial: { label: 'Manantial', icon: '💧', color: '#62c5f0' },
  pozo: { label: 'Pozo / punto de agua', icon: '🪣', color: '#2b7fb8' },
  refugio: { label: 'Refugio', icon: '⛺', color: '#7d9a4a' },
  farmacia: { label: 'Farmacia', icon: '💊', color: '#3ecf8e' },
  hospital: { label: 'Hospital / centro de salud', icon: '🏥', color: '#e0533d' },
  desfibrilador: { label: 'Desfibrilador', icon: '⚡', color: '#f06a9a' },
  bomberos: { label: 'Bomberos', icon: '🚒', color: '#ff7a3d' },
  policia: { label: 'Policía', icon: '👮', color: '#6d8cf0' },
  gasolinera: { label: 'Gasolinera', icon: '⛽', color: '#c9a227' },
  supermercado: { label: 'Supermercado', icon: '🛒', color: '#b98be0' },
  propio: { label: 'Mi punto', icon: '📌', color: '#e0a526' },
};

function classify(t) {
  if (t.amenity === 'drinking_water' || t.drinking_water === 'yes' && t.amenity === 'fountain') return 'agua';
  if (t.natural === 'spring') return 'manantial';
  if (t.amenity === 'water_point' || t.man_made === 'water_well' || t.man_made === 'water_tap') return 'pozo';
  if (t.amenity === 'shelter' || t.tourism === 'alpine_hut' || t.tourism === 'wilderness_hut') return 'refugio';
  if (t.amenity === 'pharmacy') return 'farmacia';
  if (t.amenity === 'hospital' || t.amenity === 'clinic' || t.amenity === 'doctors') return 'hospital';
  if (t.emergency === 'defibrillator') return 'desfibrilador';
  if (t.amenity === 'fire_station') return 'bomberos';
  if (t.amenity === 'police') return 'policia';
  if (t.amenity === 'fuel') return 'gasolinera';
  if (t.shop === 'supermarket') return 'supermercado';
  return null;
}

function overpassQuery(lat, lon, km) {
  const a = `(around:${Math.round(km * 1000)},${lat},${lon})`;
  const roads = km <= 3
    ? 'motorway|trunk|primary|secondary|tertiary|unclassified|residential|track|path|footway|living_street'
    : km <= 8 ? 'motorway|trunk|primary|secondary|tertiary|unclassified|track' : 'motorway|trunk|primary|secondary';
  return `[out:json][timeout:90];
(
  nwr["amenity"~"^(drinking_water|water_point|shelter|pharmacy|hospital|clinic|doctors|fire_station|police|fuel)$"]${a};
  nwr["amenity"="fountain"]["drinking_water"="yes"]${a};
  nwr["natural"="spring"]${a};
  nwr["man_made"~"^(water_well|water_tap)$"]${a};
  nwr["tourism"~"^(alpine_hut|wilderness_hut)$"]${a};
  nwr["emergency"="defibrillator"]${a};
  nwr["shop"="supermarket"]${a};
)->.p;
.p out center tags;
way["highway"~"^(${roads})$"]${a};
out geom;
way["waterway"~"^(river|stream|canal)$"]${a};
out geom;`;
}

async function downloadArea(lat, lon, km, onStatus) {
  const body = 'data=' + encodeURIComponent(overpassQuery(lat, lon, km));
  let json, lastErr;
  for (const url of OVERPASS) {
    try {
      onStatus(`Descargando datos de ${new URL(url).host}…`);
      const res = await fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      if (!res.ok) throw new Error('El servidor respondió ' + res.status);
      json = await res.json(); break;
    } catch (e) { lastErr = e; }
  }
  if (!json) throw lastErr || new Error('Sin respuesta');
  const r5 = (n) => Math.round(n * 1e5) / 1e5;
  const pois = [], lines = [];
  for (const el of json.elements) {
    if (el.type === 'way' && el.geometry && (el.tags?.highway || el.tags?.waterway)) {
      const kind = el.tags.waterway ? 'agua' : (/^(motorway|trunk|primary|secondary)$/.test(el.tags.highway) ? 'mayor' : /^(track|path|footway)$/.test(el.tags.highway) ? 'senda' : 'calle');
      lines.push({ k: kind, n: el.tags.name || '', g: el.geometry.map((p) => [r5(p.lat), r5(p.lon)]) });
      continue;
    }
    const t = el.tags || {}; const type = classify(t);
    const la = el.lat ?? el.center?.lat, lo = el.lon ?? el.center?.lon;
    if (!type || la == null) continue;
    pois.push({ id: `osm-${el.type[0]}${el.id}`, type, lat: r5(la), lon: r5(lo), name: t.name || '', note: [t.opening_hours, t.phone, t.description, t.drinking_water === 'no' ? 'Marcada como NO potable' : ''].filter(Boolean).join(' · '), osm: true });
  }
  onStatus('Guardando en el dispositivo…');
  for (const p of await DB.all('poi')) if (p.osm) await DB.del('poi', p.id);
  for (const p of pois) await DB.put('poi', p);
  await DB.put('map', { id: 'area', lat, lon, km, lines, date: new Date().toISOString(), count: pois.length });
  return { pois: pois.length, lines: lines.length };
}

// ---------- Geometría ----------
const R_EARTH = 6371000;
function distance(a, b) {
  const toR = Math.PI / 180, dLat = (b.lat - a.lat) * toR, dLon = (b.lon - a.lon) * toR;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.sqrt(h));
}
function bearing(a, b) {
  const toR = Math.PI / 180, y = Math.sin((b.lon - a.lon) * toR) * Math.cos(b.lat * toR);
  const x = Math.cos(a.lat * toR) * Math.sin(b.lat * toR) - Math.sin(a.lat * toR) * Math.cos(b.lat * toR) * Math.cos((b.lon - a.lon) * toR);
  const deg = (Math.atan2(y, x) / toR + 360) % 360;
  return { deg: Math.round(deg), dir: ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'][Math.round(deg / 45) % 8] };
}
const fmtDist = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);

// ---------- Vista ----------
const MapState = { me: null, watch: null, filter: new Set(Object.keys(POI_TYPES)), adding: false };

async function viewMap() {
  const area = await DB.get('map', 'area');
  const pois = await DB.all('poi');
  main.innerHTML = `
    <div class="head"><h2>Mapa offline</h2><button class="btn" id="dl">⬇️ ${area ? 'Actualizar zona' : 'Descargar zona'}</button></div>
    ${area ? `<p class="muted small">Zona guardada: ${area.km} km alrededor · ${area.count} puntos · ${new Date(area.date).toLocaleDateString('es-ES')}</p>`
      : '<p class="empty">Descarga tu zona <b>ahora que tienes conexión</b>: fuentes, manantiales, refugios, farmacias, hospitales y caminos. Después funciona sin red con el GPS del móvil.</p>'}
    <div class="mapwrap"><canvas id="cv" aria-label="Mapa de la zona"></canvas>
      <div class="mapbtns"><button class="icon" id="zin" aria-label="Acercar">＋</button><button class="icon" id="zout" aria-label="Alejar">－</button><button class="icon" id="loc" aria-label="Centrar en mi posición">◎</button></div>
      <p class="attr">© colaboradores de OpenStreetMap</p></div>
    <div class="chips" id="chips">${Object.entries(POI_TYPES).map(([k, t]) => `<button class="chip ${MapState.filter.has(k) ? 'on' : ''}" data-k="${k}">${t.icon} ${t.label.split(' ')[0]}</button>`).join('')}</div>
    <div class="grid2"><button class="btn" id="mark">📌 Guardar mi posición</button><button class="btn" id="tapadd">${MapState.adding ? 'Toca el mapa…' : '✍️ Marcar en el mapa'}</button></div>
    <h3>Más cercanos</h3><ul class="list" id="near"></ul>`;

  const cv = $('#cv'), ctx = cv.getContext('2d');
  const center = { lat: area?.lat ?? MapState.me?.lat ?? 40.4168, lon: area?.lon ?? MapState.me?.lon ?? -3.7038 };
  let view = { ...center, mpp: area ? (area.km * 2000) / 340 : 20 }; // metros por píxel

  function project(lat, lon) {
    const x = (lon - view.lon) * (Math.PI / 180) * R_EARTH * Math.cos(view.lat * Math.PI / 180) / view.mpp;
    const y = -(lat - view.lat) * (Math.PI / 180) * R_EARTH / view.mpp;
    return [cv.width / 2 / devicePixelRatio + x, cv.height / 2 / devicePixelRatio + y];
  }
  function unproject(x, y) {
    const dx = x - cv.width / 2 / devicePixelRatio, dy = y - cv.height / 2 / devicePixelRatio;
    return { lat: view.lat - (dy * view.mpp) / R_EARTH * (180 / Math.PI), lon: view.lon + (dx * view.mpp) / (R_EARTH * Math.cos(view.lat * Math.PI / 180)) * (180 / Math.PI) };
  }
  const visible = () => pois.filter((p) => MapState.filter.has(p.type));

  function draw() {
    const w = cv.clientWidth, h = cv.clientHeight;
    cv.width = w * devicePixelRatio; cv.height = h * devicePixelRatio;
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    ctx.fillStyle = '#10140c'; ctx.fillRect(0, 0, w, h);
    const styles = { agua: ['#2b6f99', 2], mayor: ['#c9a227', 2.5], calle: ['#4d5a40', 1.2], senda: ['#6b5a3a', 1] };
    for (const l of area?.lines || []) {
      const [c, lw] = styles[l.k] || styles.calle; ctx.strokeStyle = c; ctx.lineWidth = lw;
      if (l.k === 'senda') ctx.setLineDash([4, 3]); else ctx.setLineDash([]);
      ctx.beginPath(); l.g.forEach(([la, lo], i) => { const [x, y] = project(la, lo); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke();
    }
    ctx.setLineDash([]);
    if (area) { // radio descargado
      const [cx, cy] = project(area.lat, area.lon); ctx.strokeStyle = '#33402a'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, cy, (area.km * 1000) / view.mpp, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.font = '16px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const p of visible()) {
      const [x, y] = project(p.lat, p.lon); if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue;
      ctx.fillStyle = POI_TYPES[p.type].color; ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.fill();
      ctx.fillText(POI_TYPES[p.type].icon, x, y + 1);
    }
    if (MapState.me) {
      const [x, y] = project(MapState.me.lat, MapState.me.lon);
      ctx.fillStyle = 'rgba(224,165,38,.25)'; ctx.beginPath(); ctx.arc(x, y, Math.max(8, (MapState.me.acc || 0) / view.mpp), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e0a526'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    // escala
    const scaleM = [50, 100, 200, 500, 1000, 2000, 5000, 10000].find((m) => m / view.mpp > 60) || 10000;
    ctx.strokeStyle = '#eef0e6'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(10, h - 14); ctx.lineTo(10 + scaleM / view.mpp, h - 14); ctx.stroke();
    ctx.fillStyle = '#eef0e6'; ctx.font = '11px system-ui'; ctx.textAlign = 'left'; ctx.fillText(fmtDist(scaleM), 10, h - 24);
    ctx.textAlign = 'left'; ctx.font = 'bold 13px system-ui'; ctx.fillText('N ↑', 10, 18);
  }

  function renderNear() {
    const from = MapState.me || center;
    const list = visible().map((p) => ({ ...p, d: distance(from, p) })).sort((a, b) => a.d - b.d).slice(0, 15);
    $('#near').innerHTML = list.length ? list.map((p) => `<li class="row" data-id="${p.id}"><span class="ico">${POI_TYPES[p.type].icon}</span><span class="grow"><b>${esc(p.name || POI_TYPES[p.type].label)}</b><br><small class="muted">${esc(POI_TYPES[p.type].label)}</small></span><b>${fmtDist(p.d)} ${bearing(from, p).dir}</b></li>`).join('')
      : '<p class="muted">No hay puntos con estos filtros.</p>';
    $('#near').querySelectorAll('li').forEach((li) => (li.onclick = () => poiSheet(pois.find((p) => p.id === li.dataset.id))));
  }

  function poiSheet(p) {
    const from = MapState.me;
    const t = POI_TYPES[p.type];
    const isWater = ['agua', 'manantial', 'pozo'].includes(p.type);
    openSheet(`<h2>${t.icon} ${esc(p.name || t.label)}</h2>
      <p class="muted">${esc(t.label)}${p.note ? ' · ' + esc(p.note) : ''}</p>
      ${from ? `<div class="results"><div><b>${fmtDist(distance(from, p))}</b><span>hacia el ${bearing(from, p).dir} (${bearing(from, p).deg}°)</span></div></div>` : '<p class="muted">Activa tu posición (◎) para ver distancia y dirección.</p>'}
      <p class="small muted">${p.lat}, ${p.lon}</p>
      ${isWater && p.type !== 'agua' ? '<p class="small">⚠️ Agua no controlada: <a href="#/guias/agua" onclick="closeSheet()"><u>potabilízala antes de beber</u></a>.</p>' : ''}
      <div class="actions">${p.osm ? '' : '<button class="btn danger" id="pdel">Borrar</button>'}<button class="btn primary" id="pgo">Centrar</button></div>`);
    $('#pgo').onclick = () => { view.lat = p.lat; view.lon = p.lon; view.mpp = Math.min(view.mpp, 4); closeSheet(); draw(); };
    if (!p.osm) $('#pdel').onclick = async () => { await DB.del('poi', p.id); closeSheet(); viewMap(); };
  }

  async function addPoint(lat, lon) {
    const name = prompt('Nombre del punto (ej. Pozo del cortijo, Escondite, Coche):');
    if (name === null) return;
    await DB.put('poi', { id: 'u-' + DB.uid(), type: 'propio', lat: +lat.toFixed(5), lon: +lon.toFixed(5), name: name || 'Mi punto', note: '' });
    MapState.adding = false; viewMap();
  }

  // Interacción: arrastrar, rueda, pellizco, tocar
  let drag = null, pinch = null; const pts = new Map();
  cv.onpointerdown = (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.offsetX, e.offsetY]); drag = { x: e.offsetX, y: e.offsetY, moved: false }; if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), mpp: view.mpp }; } };
  cv.onpointermove = (e) => {
    if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.offsetX, e.offsetY]);
    if (pinch && pts.size === 2) { const [a, b] = [...pts.values()]; view.mpp = Math.min(200, Math.max(0.5, pinch.mpp * pinch.d / Math.hypot(a[0] - b[0], a[1] - b[1]))); drag.moved = true; draw(); return; }
    const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    const c = unproject(cv.clientWidth / 2 - dx, cv.clientHeight / 2 - dy); view.lat = c.lat; view.lon = c.lon; drag.x = e.offsetX; drag.y = e.offsetY; draw();
  };
  cv.onpointerup = (e) => {
    pts.delete(e.pointerId); if (pts.size < 2) pinch = null;
    if (drag && !drag.moved) {
      const c = unproject(e.offsetX, e.offsetY);
      if (MapState.adding) return addPoint(c.lat, c.lon);
      const hit = visible().map((p) => { const [x, y] = project(p.lat, p.lon); return { p, d: Math.hypot(x - e.offsetX, y - e.offsetY) }; }).sort((a, b) => a.d - b.d)[0];
      if (hit && hit.d < 22) poiSheet(hit.p);
    }
    drag = null;
  };
  cv.onwheel = (e) => { e.preventDefault(); view.mpp = Math.min(200, Math.max(0.5, view.mpp * (e.deltaY > 0 ? 1.25 : 0.8))); draw(); };
  $('#zin').onclick = () => { view.mpp = Math.max(0.5, view.mpp / 1.6); draw(); };
  $('#zout').onclick = () => { view.mpp = Math.min(200, view.mpp * 1.6); draw(); };
  $('#loc').onclick = () => startGps(true);
  $('#chips').onclick = (e) => { const k = e.target.closest('.chip')?.dataset.k; if (!k) return; MapState.filter.has(k) ? MapState.filter.delete(k) : MapState.filter.add(k); e.target.closest('.chip').classList.toggle('on'); draw(); renderNear(); };
  $('#mark').onclick = () => (MapState.me ? addPoint(MapState.me.lat, MapState.me.lon) : (toast('Buscando tu posición…'), startGps(true, true)));
  $('#tapadd').onclick = () => { MapState.adding = !MapState.adding; $('#tapadd').textContent = MapState.adding ? 'Toca el mapa…' : '✍️ Marcar en el mapa'; };
  $('#dl').onclick = () => downloadSheet(center);

  function startGps(recenter, thenMark) {
    if (!navigator.geolocation) return toast('Este dispositivo no tiene GPS');
    if (MapState.watch != null) navigator.geolocation.clearWatch(MapState.watch);
    let first = true;
    MapState.watch = navigator.geolocation.watchPosition((pos) => {
      MapState.me = { lat: pos.coords.latitude, lon: pos.coords.longitude, acc: pos.coords.accuracy };
      if (first && recenter) { view.lat = MapState.me.lat; view.lon = MapState.me.lon; }
      if (first && thenMark) addPoint(MapState.me.lat, MapState.me.lon);
      first = false; if (document.body.contains(cv)) { draw(); renderNear(); }
    }, (err) => toast('Sin posición: ' + err.message), { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
  }

  new ResizeObserver(draw).observe(cv);
  draw(); renderNear();
}

function downloadSheet(center) {
  openSheet(`<h2>Descargar zona</h2>
    <p class="muted">Necesita conexión solo ahora. Se guardan fuentes, manantiales, refugios, farmacias, hospitales, desfibriladores, gasolineras, supermercados, caminos y ríos.</p>
    <form id="df">
      <button type="button" class="btn block" id="gps">📍 Usar mi posición actual</button>
      <div class="grid2"><label>Latitud<input name="lat" type="number" step="any" required value="${center.lat}"></label><label>Longitud<input name="lon" type="number" step="any" required value="${center.lon}"></label></div>
      <label>Radio<select name="km"><option value="2">2 km (barrio, con calles)</option><option value="5" selected>5 km (ciudad)</option><option value="10">10 km (comarca)</option><option value="20">20 km (solo puntos y carreteras)</option></select></label>
      <p id="dst" class="muted small" aria-live="polite"></p>
      <button class="btn primary block">Descargar</button>
    </form>`);
  $('#gps').onclick = () => navigator.geolocation?.getCurrentPosition((p) => { $('#df').lat.value = p.coords.latitude.toFixed(5); $('#df').lon.value = p.coords.longitude.toFixed(5); }, (e) => ($('#dst').textContent = 'No se pudo obtener la posición: ' + e.message), { enableHighAccuracy: true, timeout: 20000 });
  $('#df').onsubmit = async (e) => {
    e.preventDefault();
    if (!navigator.onLine) return ($('#dst').textContent = 'Ahora no hay conexión. Prueba cuando tengas red.');
    const f = e.target; f.querySelector('.primary').disabled = true;
    try {
      const r = await downloadArea(+f.lat.value, +f.lon.value, +f.km.value, (s) => ($('#dst').textContent = s));
      closeSheet(); toast(`Zona guardada: ${r.pois} puntos`); viewMap();
    } catch (err) { $('#dst').textContent = 'Error al descargar: ' + err.message; f.querySelector('.primary').disabled = false; }
  };
}
