// Lector de códigos (barras y QR) para todos los dispositivos: usa BarcodeDetector si existe
// (Chrome Android) y si no ZXing incluido en la app (APK, iPhone, escritorio). Sin red.
const CODES = (() => {
  let zx;
  function loadZxing() {
    if (window.ZXing) return Promise.resolve(window.ZXing);
    return (zx ||= new Promise((ok, ko) => {
      const s = document.createElement('script'); s.src = 'vendor/zxing/zxing.min.js';
      s.onload = () => ok(window.ZXing); s.onerror = () => ko(new Error('No se pudo cargar el lector de códigos')); document.head.appendChild(s);
    }));
  }
  const NATIVE = { barcode: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'], qr: ['qr_code'] };
  // source: HTMLImageElement o HTMLCanvasElement. kind: 'barcode' | 'qr'. Devuelve lista de textos.
  async function read(source, kind) {
    if ('BarcodeDetector' in window) {
      try {
        const supported = await BarcodeDetector.getSupportedFormats();
        const formats = NATIVE[kind].filter((f) => supported.includes(f));
        if (formats.length) { const r = await new BarcodeDetector({ formats }).detect(source); if (r.length) return r.map((c) => c.rawValue); }
      } catch { /* seguimos con ZXing */ }
    }
    const Z = await loadZxing();
    const w = source.naturalWidth || source.width, h = source.naturalHeight || source.height;
    const hints = new Map();
    hints.set(Z.DecodeHintType.TRY_HARDER, true);
    hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E, Z.BarcodeFormat.CODE_128]);
    const reader = kind === 'qr' ? new Z.QRCodeReader() : new Z.MultiFormatOneDReader(hints);
    // ZXing es sensible al tamaño y al margen: probamos varias escalas, con borde blanco y girada 90°.
    for (const rot of [0, 90]) for (const target of [1200, 800, 1700, 500]) {
      const sc = Math.min(target / Math.max(w, h), 3), pad = Math.round(target * 0.05);
      const iw = Math.round(w * sc), ih = Math.round(h * sc);
      const c = document.createElement('canvas'); const x = c.getContext('2d');
      [c.width, c.height] = rot ? [ih + 2 * pad, iw + 2 * pad] : [iw + 2 * pad, ih + 2 * pad];
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      if (rot) { x.translate(c.width, 0); x.rotate(Math.PI / 2); }
      x.drawImage(source, pad, pad, iw, ih);
      try {
        const bmp = new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(c)));
        return [reader.decode(bmp, hints).getText()];
      } catch { /* probamos la siguiente variante */ } finally { reader.reset?.(); }
    }
    return [];
  }
  return { read };
})();
