// Sin internet y rápido: la app se abre desde el teléfono. VERSION la pone scripts/version.mjs al publicar y trae todos los archivos juntos.
const VERSION = '7cbfa42333';
const CACHE = 'checkout-' + VERSION;
const FOTOS = 'checkout-fotos-2'; // la 1 guardaba fotos que ya no se muestran
const ARCHIVOS = ['app.html', 'base.css', 'app.css', 'app.js', 'logica.js', 'mezcla.js', 'almacen.js', 'caja.js', 'correo.js', 'pagos.js', 'lector.js', 'catalogo.js', 'acceso.js', 'nube.js', 'porteria.js', 'negocios.js', 'firebase.js', 'demo.js', 'iconos.js', 'camara.js', 'icono.svg', 'simbolo.svg', 'icono-180.png', 'icono-512.png', 'fuentes/lilita-one.woff2', 'fuentes/atkinson.woff2', 'manifest.webmanifest'];
const APARTE = ['catalogo/latam.tsv', 'zxing/reader/index.js', 'zxing/share.js', 'zxing/zxing_reader.wasm']; // pesados: se guardan al usarlos
const LECTOR = APARTE.slice(1); // 1 MB: solo donde el navegador no lee códigos por su cuenta
const RUTAS = new Set([...ARCHIVOS, ...APARTE].map(a => new URL(a, location).pathname));
const PROBANDO = location.hostname === '127.0.0.1'; // al programar, primero lo que hay en el disco

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE)
  .then(c => c.addAll(('BarcodeDetector' in self ? ARCHIVOS : [...ARCHIVOS, ...LECTOR]).map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== FOTOS && /^(cuadra|checkout)-/.test(k)).map(k => caches.delete(k))))));

async function traer(e, clave, cache) {
  const r = await fetch(e.request);
  if (r.ok) { const copia = r.clone(); e.waitUntil(caches.open(cache).then(c => c.put(clave, copia))); }
  return r;
}
// Se guardan las últimas 400 fotos del catálogo, para verlas sin internet.
async function foto(e) {
  const c = await caches.open(FOTOS);
  const ya = await c.match(e.request.url);
  if (ya) return ya;
  const r = await fetch(e.request);
  if (r.ok) { const copia = r.clone(); e.waitUntil(c.put(e.request.url, copia).then(() => c.keys()).then(ks => Promise.all(ks.slice(0, -400).map(k => c.delete(k))))); }
  return r;
}
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin === location.origin && url.pathname.startsWith('/checkout/catalogo/fotos/')) return e.respondWith(foto(e));
  // /inicio, /demo/vender y demás son la misma página
  const ruta = e.request.mode === 'navigate' && /^\/[a-z/]+$/.test(url.pathname) ? '/checkout/app.html' : url.pathname;
  if (url.origin !== location.origin || !RUTAS.has(ruta)) return;
  const guardado = () => caches.open(CACHE).then(c => c.match(ruta));
  e.respondWith(PROBANDO ? traer(e, ruta, CACHE).catch(guardado) : guardado().then(r => r || traer(e, ruta, CACHE)));
});
