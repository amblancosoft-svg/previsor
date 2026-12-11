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
