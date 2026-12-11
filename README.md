# Previsor

App de preparación ante emergencias que funciona **sin conexión** una vez abierta por primera vez.

- **Despensa**: inventario con caducidades, días de comida y agua para tu familia, alta con foto (código de barras y fecha leída con OCR en el móvil).
- **Kits**: mochila 72 h, kit de casa, coche y botiquín, con elementos propios.
- **Mapa offline**: descarga tu zona (fuentes, manantiales, pozos, refugios, farmacias, hospitales, desfibriladores, gasolineras, caminos y ríos de OpenStreetMap) y úsala sin red con el GPS.
- **Guías**: agua, apagón, inundación, incendio, terremoto, calor, primeros auxilios, comunicaciones, evacuación.
- **Plan familiar**: contactos, puntos de encuentro, información médica.
- **Calculadora** de reservas y **compartir con la familia** por archivo (fusiona sin borrar).

## Probar
```bash
npx http-server . -p 8080
# abre http://localhost:8080, espera unos segundos y corta la red: sigue funcionando
```
Para instalarla en el móvil hace falta servirla por HTTPS (p. ej. GitHub Pages) y pulsar «Añadir a pantalla de inicio».

Datos del mapa © colaboradores de OpenStreetMap (ODbL). Productos: Open Food Facts (ODbL). OCR: Tesseract.js (Apache 2.0).

## Sincronización familiar (opcional)
1. Crea un proyecto gratuito en Supabase.
2. En *SQL Editor*, pega y ejecuta `supabase/schema.sql`.
3. En *Settings › API* copia la *Project URL* y la clave *anon public* y ponlas en `js/config.js` (o escríbelas en la app, en Familia).
4. En la app: Familia › «Crear familia» › «Unirme». Los demás se unen con el código o escaneando el QR.

Los datos solo se pueden leer o escribir conociendo el código familiar (al servidor solo llega su hash).
Sin conexión todo sigue funcionando y los cambios se envían cuando vuelve la red.

## APK para Android
Cada push a `main` compila el APK en GitHub Actions (`.github/workflows/android.yml`) y lo publica en
**Releases** (`Previsor-0.1.N.apk`). Desde el móvil: Releases › último › descargar el `.apk` › instalar.

- Empaquetado con Capacitor (`capacitor.config.json`, carpeta `android/`). La web se copia a `www/` con `npm run build:web`.
- Permisos: cámara (fotos y QR) y ubicación (mapa). Todo funciona sin red; en el APK no se usa service worker.
- Firma: `android/app/previsor-debug.keystore` (no secreta) para que cada versión se instale encima de la anterior.
  Antes de publicar en Google Play hay que pasar a una firma privada guardada como secreto del repositorio.

Compilar en local (con Android SDK y Node 24): `npm ci && npm run android:sync && cd android && ./gradlew assembleDebug`.
