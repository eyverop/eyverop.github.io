// «Lector del dueño»: un Apps Script en la cuenta de quien administra lee los avisos y solo entrega los pagos.
// Aquí se genera su código, a partir de correo.js: la misma lectura de la app. Sin DOM.
import { limpio } from './pagos.js';

export const URL_LECTOR = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]{20,}\/exec$/;
// Con qué bancos y cuenta se generó el código: un lector con la configuración de antes no vale.
export const firmaDe = ({ bancos, otros, cuenta }) => JSON.stringify([[...bancos].sort(), [...otros].sort(), cuenta || '']);
export const nuevaClave = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');

export const MANIFIESTO = JSON.stringify({
  timeZone: 'America/Bogota',
  runtimeVersion: 'V8',
  exceptionLogging: 'NONE',
  oauthScopes: ['https://www.googleapis.com/auth/gmail.readonly'],
  dependencies: { enabledAdvancedServices: [{ userSymbol: 'Gmail', serviceId: 'gmail', version: 'v1' }] },
  webapp: { executeAs: 'USER_DEPLOYING', access: 'ANYONE_ANONYMOUS' },
}, null, 2);

const SERVIDOR = String.raw`
// Solo lee: busca los avisos de los bancos elegidos y responde banco, valor, quién, número y hora. Nada más.
function doGet(e) {
  let r;
  try { r = responder(e && e.parameter || {}); }
  catch (x) { r = { ok: false, error: 'El lector no pudo leer el correo. Vuelva a autorizarlo en script.google.com' }; }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}
// Se compara la clave entera aunque falle al principio: el tiempo no dice cuánto se acertó.
function esClave(k) {
  let d = k.length ^ CLAVE.length;
  for (let i = 0; i < CLAVE.length; i++) d |= CLAVE.charCodeAt(i) ^ k.charCodeAt(i);
  return d === 0;
}
function responder(p) {
  if (typeof p.k !== 'string' || !esClave(p.k)) return { ok: false, error: 'Clave incorrecta: copie de nuevo el código desde Checkout' };
  if (p.c !== FIRMA) return { ok: false, error: 'El lector tiene los bancos de antes: copie el código otra vez y publique la versión nueva' };
  if (p.desde !== undefined && !/^\d{1,15}$/.test(p.desde)) return { ok: false, error: 'Petición inválida' };
  const ahora = Date.now();
  // Solo ayer y hoy. Por horas enteras: así los equipos piden lo mismo y comparten lo leído.
  const desde = Math.floor(Math.min(Math.max(Number(p.desde) || 0, ahora - 2 * 864e5), ahora) / 36e5) * 36e5;
  const cache = CacheService.getScriptCache();
  const llave = MARCA + 'lista' + desde;
  let ya = cache.get(llave);
  if (ya) return JSON.parse(ya);
  const cerrojo = LockService.getScriptLock();
  if (!cerrojo.tryLock(20000)) return { ok: false, error: 'El lector está ocupado: se vuelve a intentar' };
  try {
    ya = cache.get(llave);
    if (ya) return JSON.parse(ya);
    const r = revisar(cache, desde);
    try { cache.put(llave, JSON.stringify(r), 5); } catch (x) { /* más de 100 KB: se responde sin guardar */ }
    return r;
  } finally { cerrojo.releaseLock(); }
}
function textoDe(d) {
  return Utilities.newBlob(typeof d === 'string' ? Utilities.base64DecodeWebSafe(d + '='.repeat((4 - d.length % 4) % 4)) : d).getDataAsString('UTF-8');
}
function revisar(cache, desde) {
  const revisado = Date.now();
  const bancos = bancosDe(ELEGIDOS);
  let yo = cache.get(MARCA + 'yo');
  if (!yo) { yo = Gmail.Users.getProfile('me').emailAddress; cache.put(MARCA + 'yo', yo, 21600); }
  const pagos = [];
  let pagina, leidos = 0, pendientes = false;
  // shortcut: 3 páginas (300 correos); si hay más, se avisa y la app pide desde hace una hora.
  for (let n = 0; n < 3; n++) {
    const r = Gmail.Users.Messages.list('me', Object.assign({ q: consulta(bancos, desde), maxResults: 100 }, pagina && { pageToken: pagina }));
    for (const { id } of r.messages || []) {
      let t = cache.get(MARCA + id);
      if (t === null) {
        if (leidos >= 60) { pendientes = true; continue; } // el resto, en la siguiente vuelta
        leidos++;
        t = JSON.stringify(transferenciaDe(Gmail.Users.Messages.get('me', id, { format: 'full' }), bancos, yo, ELEGIDOS.cuenta, textoDe));
        cache.put(MARCA + id, t, 21600);
      }
      if (t !== 'null') pagos.push(JSON.parse(t));
    }
    pagina = r.nextPageToken;
    if (!pagina) break;
  }
  // sobra: ya se leyó todo lo listado y aún quedan correos más viejos sin listar.
  return Object.assign({ ok: true, pagos, revisado, falta: pendientes || Boolean(pagina) }, pagina && !pendientes && { sobra: true });
}
`;

// fuente: el texto de correo.js. marca: cambia con cada copia para no reutilizar lo leído con otra configuración.
export function codigo(fuente, avisos, clave, marca = Date.now().toString(36)) {
  const { bancos, otros, cuenta } = avisos;
  return `// Lector de pagos de Checkout. No lo comparta: lleva su clave.
const CLAVE = ${JSON.stringify(clave)};
const ELEGIDOS = ${JSON.stringify({ bancos, otros, cuenta: cuenta || '' })};
const FIRMA = ${JSON.stringify(firmaDe(avisos))};
const MARCA = ${JSON.stringify(marca + ':')};

${fuente.replace(/^export /gm, '')}${SERVIDOR}`;
}

// Lo llama solo la portería (nube/acceso/worker.js): la clave no pasa por los celulares.
export async function pedir({ url, clave }, firma, desde, buscar = fetch) {
  if (!URL_LECTOR.test(url)) throw new Error('La dirección del lector no es válida');
  let j;
  try {
    j = await (await buscar(`${url}?k=${encodeURIComponent(clave)}&c=${encodeURIComponent(firma)}&desde=${desde}`, { cache: 'no-store', signal: AbortSignal.timeout(30000) })).json();
  } catch { throw new Error('El lector no responde. Revise el internet y que el acceso sea «Cualquier usuario»'); }
  if (j?.ok !== true || !Array.isArray(j.pagos)) throw new Error(typeof j?.error === 'string' ? j.error.slice(0, 160) : 'El lector respondió algo que no se entiende');
  return { pagos: j.pagos.map(limpio).filter(Boolean), falta: j.falta === true, sobra: j.sobra === true, revisado: Number.isInteger(j.revisado) ? j.revisado : 0 };
}
