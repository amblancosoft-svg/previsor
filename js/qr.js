// QR sin red: generar (vendor/qrcode) y leer desde una foto (BarcodeDetector).
const QR = (() => {
  const PREFIX = 'PREVISOR1:';
  function svg(text) {
    qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
    const q = qrcode(0, 'L'); q.addData(text); q.make();
    return q.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
  }
  const encode = (obj) => PREFIX + JSON.stringify(obj);
  function show(obj, title, help) {
    const text = encode(obj);
    if (new TextEncoder().encode(text).length > 2300) return toast('Demasiados datos para un QR: usa «Compartir mis datos»');
    openSheet(`<h2>${esc(title)}</h2><div class="qr">${svg(text)}</div><p class="muted small">${esc(help)}</p>`);
  }
  async function readFile(file) {
    const img = new Image(); img.src = URL.createObjectURL(file); await img.decode();
    const codes = await CODES.read(img, 'qr');
    URL.revokeObjectURL(img.src);
    const raw = codes.find((v) => v.startsWith(PREFIX));
    if (!raw) throw new Error('No se encontró un QR de Previsor en la foto');
    return JSON.parse(raw.slice(PREFIX.length));
  }
  return { show, readFile };
})();
