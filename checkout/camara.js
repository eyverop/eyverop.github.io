// Cámara y lectura de códigos de barras. Chrome en Android y Mac lee solo; para iPhone, Windows y el resto se carga zxing/.
const FALLOS = {
  NotAllowedError: 'Falta el permiso de la cámara: actívalo en el candado junto a la dirección y vuelve a intentar',
  NotFoundError: 'No hay ninguna cámara conectada',
  NotReadableError: 'Otra aplicación está usando la cámara: ciérrala y vuelve a intentar',
};
export async function abrirCamara(id) {
  if (!navigator.mediaDevices) throw new Error('La cámara solo funciona con una dirección segura (https)');
  const pedir = cual => navigator.mediaDevices.getUserMedia({ video: { ...cual, width: { ideal: 1280 }, height: { ideal: 720 } } });
  const trasera = { facingMode: 'environment' };
  try {
    return await pedir(id ? { deviceId: { exact: id } } : trasera).catch(e => {
      if (id && ['OverconstrainedError', 'NotFoundError'].includes(e.name)) return pedir(trasera); // la elegida ya no está conectada
      throw e;
    });
  } catch (e) { throw new Error(FALLOS[e.name] || 'No se pudo abrir la cámara'); }
}

export const camaras = async () => (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
// Android dice «camera2 0, facing back» y Windows agrega el número de fábrica.
export const nombreCamara = (rotulo, i) => {
  const lado = /facing (back|front)/.exec(rotulo)?.[1];
  return lado ? `${lado === 'back' ? 'Trasera' : 'Frontal'} ${i + 1}` : rotulo.replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '') || `Cámara ${i + 1}`;
};

const NATIVOS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'];
async function crearLector() {
  const sabe = 'BarcodeDetector' in self ? await BarcodeDetector.getSupportedFormats() : [];
  if (sabe.includes('ean_13')) {
    const d = new BarcodeDetector({ formats: NATIVOS.filter(f => sabe.includes(f)) });
    return async video => (await d.detect(video))[0]?.rawValue;
  }
  const z = await import('./zxing/reader/index.js');
  await z.prepareZXingModule({ overrides: { locateFile: f => new URL('zxing/' + f, import.meta.url).href }, fireImmediately: true });
  const x = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  return async video => {
    const { videoWidth: w, videoHeight: h } = video;
    if (!w) return;
    if (x.canvas.width !== w || x.canvas.height !== h) Object.assign(x.canvas, { width: w, height: h });
    x.drawImage(video, 0, 0);
    const [r] = await z.readBarcodes(x.getImageData(0, 0, w, h), { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE', 'Code128', 'Code39', 'QRCode'], maxNumberOfSymbols: 1 });
    return r?.text;
  };
}
let lector;
export const prepararLector = () => lector ??= crearLector().catch(() => {
  lector = undefined;
  throw new Error('No se pudo cargar el lector: conéctate a internet y vuelve a intentar');
});
