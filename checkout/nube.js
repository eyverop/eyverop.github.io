// Entrar con Google y guardar la tienda en Firestore, sin DOM. Cada cuenta tiene un documento: negocios/{uid}.
import CONFIG from './firebase.js';

const SDK = 'https://www.gstatic.com/firebasejs/12.16.0/';
// shortcut: la tienda entera va comprimida en un documento (tope de 1 MiB, unas 5 MB sin comprimir); separar las ventas en documentos al llegar ahí.
const TOPE = 1000000;
export const hayNube = Boolean(CONFIG);

let sdk, auth, cargando;
// Se carga al mostrar el botón: si se espera al toque, el navegador puede bloquear la ventana de Google.
export function preparar() {
  return cargando ||= (async () => {
    const [app, m] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js')]);
    const a = m.getAuth(app.initializeApp(CONFIG));
    if (CONFIG.emulador) m.connectAuthEmulator(a, CONFIG.emulador.auth, { disableWarnings: true });
    a.languageCode = 'es';
    await a.authStateReady();
    [sdk, auth] = [m, a];
  })().catch(() => { cargando = null; throw new Error('Para usar Google hace falta internet'); });
}

const MENSAJES = {
  'auth/popup-blocked': 'El navegador bloqueó la ventana de Google. Permítela y vuelve a tocar el botón',
  'auth/network-request-failed': 'Para usar Google hace falta internet',
  'auth/unauthorized-domain': 'Esta dirección no está autorizada en Firebase (Authentication → Configuración)',
};
export async function entrarConGoogle() {
  await preparar();
  const google = new sdk.GoogleAuthProvider();
  google.setCustomParameters({ prompt: 'select_account' });
  try {
    const { user } = await sdk.signInWithPopup(auth, google);
    return { uid: user.uid, nombre: user.displayName || '', correo: user.email || '' };
  } catch (e) {
    if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(e.code)) throw new DOMException('cancelado', 'AbortError');
    throw new Error(MENSAJES[e.code] || 'Google no respondió. Inténtalo de nuevo');
  }
}
export const salirDeGoogle = async () => { await preparar(); await sdk.signOut(auth); };

async function pedir(uid, metodo, consulta = '', cuerpo, ruta = `/negocios/${uid}`) {
  await preparar();
  if (auth.currentUser?.uid !== uid) throw new Error('Vuelve a entrar con Google para seguir guardando en la nube');
  const base = CONFIG.emulador?.datos || 'https://firestore.googleapis.com';
  const r = await fetch(`${base}/v1/projects/${CONFIG.projectId}/databases/(default)/documents${ruta}${consulta}`, {
    method: metodo, cache: 'no-store', signal: AbortSignal.timeout(30000),
    headers: { Authorization: `Bearer ${await auth.currentUser.getIdToken()}`, ...(cuerpo && { 'Content-Type': 'application/json' }) },
    body: cuerpo && JSON.stringify(cuerpo),
  }).catch(() => { throw new Error('Sin conexión con la nube'); });
  if (r.status === 404) return null;
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  // La versión que se iba a reemplazar ya no es la que está guardada: otro equipo escribió antes.
  if (['FAILED_PRECONDITION', 'ALREADY_EXISTS'].includes(j.error?.status)) throw Object.assign(new Error('La tienda cambió en otro equipo'), { choque: true });
  throw new Error(`La nube no respondió (${r.status})`);
}

const flujo = (datos, paso) => new Response(new Blob([datos]).stream().pipeThrough(paso));
export async function empacar(objeto) {
  const b = new Uint8Array(await flujo(JSON.stringify(objeto), new CompressionStream('gzip')).arrayBuffer());
  if (b.length > TOPE) throw new Error('La tienda ya no cabe en la nube. Sigue guardada en este equipo: descarga una copia');
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
}
export const desempacar = texto => flujo(Uint8Array.from(atob(texto), c => c.charCodeAt(0)), new DecompressionStream('gzip')).json();

// La versión es la hora que pone el servidor; null = todavía no hay tienda en la nube.
export const version = async uid => (await pedir(uid, 'GET', '?mask.fieldPaths=v'))?.updateTime ?? null;
export async function traer(uid) {
  const d = await pedir(uid, 'GET');
  return d && { version: d.updateTime, ...await desempacar(d.fields.datos.bytesValue) };
}
export async function subir(uid, paquete, anterior) {
  const condicion = anterior ? `updateTime=${encodeURIComponent(anterior)}` : 'exists=false';
  const d = await pedir(uid, 'PATCH', `?currentDocument.${condicion}`, { fields: { v: { integerValue: '1' }, datos: { bytesValue: await empacar(paquete) } } });
  if (!d) throw Object.assign(new Error('La tienda se borró de la nube'), { choque: true });
  return d.updateTime;
}
export async function borrar(uid) {
  // Lo que compartió lleva su nombre: se va con la tienda.
  for (let suyos; (suyos = await consultar(uid, 'uid', uid)).length;) for (const d of suyos) await pedir(uid, 'DELETE', '', undefined, `/catalogo/${d.codigo}_${uid}`);
  await pedir(uid, 'DELETE', '', undefined, AVISOS(uid));
  await pedir(uid, 'DELETE');
}

// ---------- catálogo que hacen las tiendas: catalogo/{codigo}_{uid} ----------
const CAMPOS = ['codigo', 'nombre', 'foto', 'quien', 'uid'];
async function consultar(uid, campo, valor) {
  const r = await pedir(uid, 'POST', '', { structuredQuery: { from: [{ collectionId: 'catalogo' }], where: { fieldFilter: { field: { fieldPath: campo }, op: 'EQUAL', value: { stringValue: valor } } }, limit: 20 } }, ':runQuery');
  return (r || []).filter(x => x.document).map(x => Object.fromEntries(CAMPOS.map(c => [c, x.document.fields[c]?.stringValue || ''])));
}
export const registrados = (uid, codigo) => consultar(uid, 'codigo', codigo);
export const compartir = (uid, p) => pedir(uid, 'PATCH', '', { fields: Object.fromEntries(CAMPOS.map(c => [c, { stringValue: c === 'uid' ? uid : p[c] }])) }, `/catalogo/${p.codigo}_${uid}`);

// ---------- avisos del banco ----------
// El equipo que lee el correo deja aquí lo que llegó hoy; los demás lo miran mientras cobran.
const AVISOS = uid => `/negocios/${uid}/avisos/hoy`;
export const guardarAvisos = (uid, lista) => pedir(uid, 'PATCH', '', { fields: { datos: { stringValue: JSON.stringify(lista) } } }, AVISOS(uid));
export const traerAvisos = async uid => JSON.parse((await pedir(uid, 'GET', '', undefined, AVISOS(uid)))?.fields.datos.stringValue || '[]');

let permiso = ''; // dura una hora y solo vive en la memoria de esta página
export const leeCorreo = () => Boolean(permiso);
export async function conectarCorreo(uid) {
  await preparar();
  if (auth.currentUser?.uid !== uid) throw new Error('Vuelve a entrar con Google para conectar el correo');
  const google = new sdk.GoogleAuthProvider();
  google.addScope('https://www.googleapis.com/auth/gmail.readonly');
  google.setCustomParameters({ login_hint: auth.currentUser.email });
  try {
    permiso = sdk.GoogleAuthProvider.credentialFromResult(await sdk.reauthenticateWithPopup(auth.currentUser, google)).accessToken;
  } catch (e) {
    if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(e.code)) throw new DOMException('cancelado', 'AbortError');
    throw new Error(e.code === 'auth/user-mismatch' ? 'Elige la misma cuenta de Google de la tienda' : MENSAJES[e.code] || 'Google no dio el permiso del correo');
  }
}
export async function gmail(ruta) {
  const r = await fetch(`${CONFIG.emulador?.gmail || 'https://gmail.googleapis.com'}/gmail/v1/users/me/${ruta}`, { headers: { Authorization: `Bearer ${permiso}` }, cache: 'no-store', signal: AbortSignal.timeout(20000) })
    .catch(() => { throw new Error('Sin conexión con Gmail: se vuelve a intentar'); });
  if (r.ok) return r.json();
  const razon = (await r.json().catch(() => ({}))).error?.message || '';
  if (![401, 403].includes(r.status) || /quota|rate/i.test(razon)) throw new Error(`Gmail no respondió (${r.status}): se vuelve a intentar`);
  permiso = '';
  throw new Error(r.status === 401 ? 'El permiso del correo venció: vuelve a conectarlo' : /has not been used|disabled/.test(razon) ? 'Falta activar la API de Gmail en Google Cloud' : 'Google no dio permiso para leer el correo: marca la casilla al conectarlo');
}
