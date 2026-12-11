# Previsor — app de preparación ante emergencias (PWA 100 % offline)

Idioma: español. El usuario es Tony.

## Equipo de agentes (`.claude/agents/`)
Empieza siempre por **coordinador**, que reparte a: `contenidos` (guías, kits, cifras), `frontend-ux` (pantallas y estilos),
`offline-datos` (service worker, IndexedDB, compartir) y `qa` (revisión final: APTO / DEVOLVER).

## Arquitectura
- HTML + CSS + JavaScript sin frameworks ni build. Se sirve como estático (`npx http-server .`).
- `js/db.js` IndexedDB (stores: pantry, checklist, contacts, plan, settings, poi, map, products, deleted). Cambiar esquema = subir `DB_VERSION`.
- `js/app.js` router por hash y vistas `view*`. `js/map.js` mapa vectorial en canvas con datos de OpenStreetMap (Overpass) descargados por zona.
- `js/scan.js` foto → código de barras (BarcodeDetector) + fecha de caducidad (Tesseract, en `vendor/`, offline) + Open Food Facts si hay red.
- `js/sync.js` sincronización familiar con Supabase (RPC `previsor_push`/`previsor_pull`, ver `supabase/schema.sql`); `js/qr.js` QR sin red.
- APK Android con Capacitor 9 (`android/`, `capacitor.config.json`); CI en `.github/workflows/android.yml` publica el APK en Releases. Tras cambiar la web no hay que tocar `android/`: el CI hace `build:web` + `cap sync`. Usa Node 24 para la CLI de Capacitor.
- `js/barcode.js` lee códigos de barras y QR (BarcodeDetector o ZXing incluido).
- `sw.js` cache-first. Todo fichero nuevo va en `ASSETS` (o `OCR_ASSETS`) y se sube `CACHE_VERSION`.

## Reglas
- Nada de CDN ni peticiones de red salvo Overpass y Open Food Facts, y solo cuando el usuario lo pide con conexión.
- No descargar teselas de tile.openstreetmap.org (su política prohíbe la descarga masiva para offline).
- Original: no copiar nombre, textos ni diseño de otras apps de preppers.
