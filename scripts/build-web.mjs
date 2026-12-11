// Copia la web a www/ (lo que empaqueta Capacitor en el APK).
import { cpSync, rmSync, mkdirSync } from 'node:fs';
const OUT = 'www';
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT);
for (const f of ['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'data', 'icons', 'vendor']) cpSync(f, `${OUT}/${f}`, { recursive: true });
console.log('www/ lista');
