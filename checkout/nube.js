// Entrar con Google y guardar la tienda en Firestore, sin DOM. Cada negocio es un documento: negocios/{nid}.
import CONFIG from './firebase.js';
import { nuevoCodigo } from './acceso.js';
import { duenoDeNid } from './negocios.js';
import { LISTAS, corteDe, huella, llave, partir, unir } from './mezcla.js';

const SDK = 'https://www.gstatic.com/firebasejs/12.16.0/';
// shortcut: lo reciente y cada mes cerrado van comprimidos en un documento cada uno (tope de 1 MiB, unas 12.000 ventas); partir por quincena si un mes llega ahí.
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
// Con qué cuenta se está hablando con la nube: puede no ser la del negocio abierto.
export const sesion = async () => { await preparar(); return auth.currentUser?.uid || ''; };
export async function token(uid) {
  if (await sesion() !== uid) throw Object.assign(new Error('Vuelve a entrar con Google'), { codigo: 'google' });
  return auth.currentUser.getIdToken();
}

const DOCUMENTOS = () => `projects/${CONFIG.projectId}/databases/(default)/documents`;
const direccion = ruta => `${CONFIG.emulador?.datos || 'https://firestore.googleapis.com'}/v1/${DOCUMENTOS()}${ruta}`;
// Quién puede qué lo deciden las reglas: aquí solo hace falta haber entrado.
async function pedir(nid, metodo, consulta = '', cuerpo, ruta = `/negocios/${nid}`) {
  await preparar();
  if (!auth.currentUser) throw new Error('Vuelve a entrar con Google para seguir guardando en la nube');
  const r = await fetch(`${direccion(ruta)}${consulta}`, {
    method: metodo, cache: 'no-store', signal: AbortSignal.timeout(30000),
    headers: { Authorization: `Bearer ${await auth.currentUser.getIdToken()}`, ...(cuerpo && { 'Content-Type': 'application/json' }) },
    body: cuerpo && JSON.stringify(cuerpo),
  }).catch(() => { throw new Error('Sin conexión con la nube'); });
  if (r.status === 404) return null;
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  // La versión que se iba a reemplazar ya no es la que está guardada: otro equipo escribió antes.
  if (['FAILED_PRECONDITION', 'ALREADY_EXISTS'].includes(j.error?.status)) throw Object.assign(new Error('La tienda cambió en otro equipo'), { choque: true });
  if (j.error?.status === 'PERMISSION_DENIED') throw Object.assign(new Error('Esta cuenta no tiene permiso en esa tienda'), { denegado: true });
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
export const version = async nid => (await pedir(nid, 'GET', '?mask.fieldPaths=v'))?.updateTime ?? null;
const rutaMes = (nid, mes = '') => `/negocios/${nid}/meses${mes && '/' + mes}`;
async function escribir(nid, v, objeto, anterior, ruta) {
  const condicion = anterior ? `updateTime=${encodeURIComponent(anterior)}` : 'exists=false';
  const d = await pedir(nid, 'PATCH', `?currentDocument.${condicion}`, { fields: { v: { integerValue: String(v) }, datos: { bytesValue: await empacar(objeto) } } }, ruta);
  if (!d) throw Object.assign(new Error('La tienda se borró de la nube'), { choque: true });
  return d.updateTime;
}

// Documento principal: v 2, con lo reciente y el índice de meses cerrados { mes: { h: huella, t: versión } }.
// Se guarda como `reciente` y no como `db` para que la versión 1.1.1 falle al leerlo en vez de quedarse sin historia.
// Solo baja los meses que cambiaron desde `conocidos`, los que este equipo no tiene (`tiene`) y los que se fuercen.
export async function traer(nid, { conocidos = {}, tiene = new Set(), forzar = new Set() } = {}) {
  const d = await pedir(nid, 'GET');
  if (!d) return null;
  const p = await desempacar(d.fields.datos.bytesValue);
  const db = p.reciente || p.db; // p.db = formato viejo
  const meses = { ...p.meses };
  const bajar = [...new Set([...Object.keys(meses), ...forzar])].filter(m => forzar.has(m) || !tiene.has(m) || conocidos[m]?.h !== meses[m].h);
  // De a cuatro: ni uno por uno ni todos a la vez.
  const docs = [];
  // Anuladas que solo están en un mes escrito sin llegar a anotarse en el índice: las existencias del principal no las cuentan.
  const sinContar = [];
  for (let i = 0; i < bajar.length; i += 4) docs.push(...await Promise.all(bajar.slice(i, i + 4).map(m => pedir(nid, 'GET', '', undefined, rutaMes(nid, m)))));
  for (const [i, m] of bajar.entries()) {
    const doc = docs[i];
    if (!doc) {
      if (p.meses?.[m]) throw new Error(`Falta el historial de ${m} en la nube. Aquí no se cambió nada`);
      continue;
    }
    const mes = await desempacar(doc.fields.datos.bytesValue);
    for (const k of LISTAS) if (mes[k]?.length) db[k] = unir(db[k], mes[k]);
    const h = huella(mes);
    if (p.meses?.[m]?.h !== h) sinContar.push(...(mes.ventas || []).filter(v => v.anulada).map(llave));
    meses[m] = { h, t: doc.updateTime };
  }
  return { version: d.updateTime, db, cuenta: p.cuenta, meses, sinContar, marcas: p.marcas || {}, viejo: !p.reciente };
}

// Primero los meses cerrados que cambiaron y al final el principal: si algo falla, el índice sigue apuntando a lo de antes.
// `reemplaza` deja en la nube solo lo de este equipo (cuando se eligió esta tienda sobre otra).
export async function subir(nid, { db, cuenta, meses: conocidos = {}, marcas = {}, reemplaza }, anterior) {
  const { reciente, meses } = partir(db, corteDe());
  const indice = reemplaza ? {} : { ...conocidos };
  for (const [m, datos] of Object.entries(meses)) {
    const h = huella(datos);
    if (conocidos[m]?.h === h) { indice[m] = conocidos[m]; continue; }
    // Sin tienda todavía, un mes que ya esté es de una primera subida cortada: se escribe encima (si no, no subiría nunca).
    const t = conocidos[m]?.t ?? (anterior ? undefined : (await pedir(nid, 'GET', '?mask.fieldPaths=v', undefined, rutaMes(nid, m)))?.updateTime);
    try { indice[m] = { h, t: await escribir(nid, 1, datos, t, rutaMes(nid, m)) }; }
    catch (e) { if (e.choque) e.mes = m; throw e; }
  }
  const version = await escribir(nid, 2, { reciente, cuenta, meses: indice, marcas }, anterior);
  if (reemplaza) for (const m of Object.keys(conocidos)) if (!indice[m]) await pedir(nid, 'DELETE', '', undefined, rutaMes(nid, m));
  return { version, meses: indice };
}
// Se cierra la puerta primero (miembros e invitaciones) y los datos van al final.
export async function borrar(nid, { catalogo = true } = {}) {
  const uid = await sesion();
  if (duenoDeNid(nid) !== uid) throw new Error('Solo quien creó la tienda la puede borrar');
  for (const [coleccion, extra] of [['miembros'], ['invitaciones', id => `/codigos/${id}`], ['letras'], ['meses']])
    for (let hay; (hay = await listar(nid, coleccion)).length;) for (const { id } of hay) {
      if (extra) await pedir(nid, 'DELETE', '', undefined, extra(id));
      await pedir(nid, 'DELETE', '', undefined, `/negocios/${nid}/${coleccion}/${id}`);
    }
  // Lo que compartió lleva el nombre de la cuenta: se va con su última tienda.
  if (catalogo) for (let suyos; (suyos = await consultar(uid, 'uid', uid)).length;) for (const d of suyos) await pedir(uid, 'DELETE', '', undefined, `/catalogo/${d.codigo}_${uid}`);
  await pedir(nid, 'DELETE', '', undefined, `/negocios/${nid}/avisos/hoy`); // lo que dejó la 1.x
  await pedir(nid, 'DELETE');
}

// ---------- equipos: miembros, invitaciones y letra de cada equipo ----------
const valor = x => x instanceof Date ? { timestampValue: x.toISOString() } : { stringValue: x };
const campos = o => ({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, valor(v)])) });
const objeto = d => d && { id: d.name.split('/').pop(), ...Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, Object.values(v)[0]])) };
const listar = async (nid, coleccion) => ((await pedir(nid, 'GET', '?pageSize=300', undefined, `/negocios/${nid}/${coleccion}`))?.documents || []).map(objeto);
// Todo o nada: con `nueva`, falla si el documento ya existe.
const nueva = (ruta, datos, sello) => ({ update: { name: DOCUMENTOS() + ruta, ...campos(datos) }, currentDocument: { exists: false }, ...(sello && { updateTransforms: [{ fieldPath: sello, setToServerValue: 'REQUEST_TIME' }] }) });
const fuera = ruta => ({ delete: DOCUMENTOS() + ruta });
const commit = writes => pedir(null, 'POST', '', { writes }, ':commit');
const rechazado = e => e.denegado || e.choque;

export const miembro = async (nid, uid) => objeto(await pedir(nid, 'GET', '', undefined, `/negocios/${nid}/miembros/${uid}`));
export const equipos = async nid => ({ miembros: await listar(nid, 'miembros'), invitaciones: await listar(nid, 'invitaciones') });

// Código de 20 signos (99 bits), un solo uso y 24 h.
export async function crearInvitacion(nid, persona, tienda) {
  const codigo = (nuevoCodigo() + nuevoCodigo()).replaceAll('-', '').slice(0, 20);
  const vence = new Date(Date.now() + 864e5);
  await commit([nueva(`/negocios/${nid}/invitaciones/${codigo}`, { vence, persona }), nueva(`/codigos/${codigo}`, { nid, vence, tienda: tienda.slice(0, 80), persona })]);
  return codigo;
}
export const cancelarInvitacion = (nid, codigo) => commit([fuera(`/negocios/${nid}/invitaciones/${codigo}`), fuera(`/codigos/${codigo}`)]);

// A qué tienda invita un código: se puede mirar antes de entrar con Google. null = gastado, anulado o inventado.
export async function invitacion(codigo) {
  const r = await fetch(direccion('/codigos/' + encodeURIComponent(codigo)), { cache: 'no-store', signal: AbortSignal.timeout(20000) })
    .catch(() => { throw new Error('Para aceptar la invitación hace falta internet'); });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`La nube no respondió (${r.status})`);
  const d = objeto(await r.json());
  return { ...d, vence: Date.parse(d.vence) };
}

export async function quitarMiembro(nid, uid) {
  await pedir(nid, 'DELETE', '', undefined, `/negocios/${nid}/miembros/${uid}`);
  for (const l of await listar(nid, 'letras')) if (l.uid === uid) await pedir(nid, 'DELETE', '', undefined, `/negocios/${nid}/letras/${l.id}`);
}

const LETRAS = [...'BCDEFGHIJKLMNOPQRSTUVWXYZ'];
const SIN_LETRAS = 'No quedan letras de equipo libres: quite un equipo que ya no use';
// La letra es el id del documento: si dos equipos piden la misma a la vez, solo uno la crea.
export async function apartarLetra(nid, aparato, anterior) {
  const uid = await sesion();
  for (const letra of anterior ? [anterior, ...LETRAS] : LETRAS) {
    const ruta = `/negocios/${nid}/letras/${letra}`;
    try { await commit([nueva(ruta, { uid, aparato })]); return letra; }
    catch (e) {
      if (!rechazado(e)) throw e;
      // La que este mismo equipo ya tenía se reutiliza.
      if (letra === anterior) {
        const ya = await pedir(nid, 'GET', '', undefined, ruta).then(objeto, x => { if (!x.denegado) throw x; });
        if (ya?.uid === uid && ya.aparato === aparato) return letra;
      }
    }
  }
  throw new Error(SIN_LETRAS);
}

// Un solo commit: crea al miembro, aparta su letra y gasta la invitación. Las reglas exigen las tres cosas juntas.
export async function unirse(nid, codigo, { correo, aparato }) {
  const uid = await sesion();
  if (await miembro(nid, uid)) return { equipo: await apartarLetra(nid, aparato) }; // otro equipo de quien ya es miembro
  const viva = async () => { const i = await invitacion(codigo); return i?.nid === nid && i.vence > Date.now() ? i : null; };
  let inv = await viva();
  for (const equipo of LETRAS) {
    if (!inv) break;
    try {
      await commit([
        nueva(`/negocios/${nid}/miembros/${uid}`, { nombre: inv.persona, correo, equipo, codigo }, 'desde'),
        nueva(`/negocios/${nid}/letras/${equipo}`, { uid, aparato }),
        fuera(`/negocios/${nid}/invitaciones/${codigo}`), fuera(`/codigos/${codigo}`),
      ]);
      return { equipo, persona: inv.persona };
    } catch (e) {
      if (!rechazado(e)) throw e;
      inv = await viva(); // si sigue viva, lo ocupado era la letra
    }
  }
  throw new Error(inv ? SIN_LETRAS : 'La invitación ya se usó, se canceló o venció. Pida una nueva');
}

// Índice de negocios de la cuenta.
export const misNegocios = async uid => JSON.parse((await pedir(uid, 'GET', '', undefined, `/cuentas/${uid}`))?.fields.datos.stringValue || '[]');
export const guardarNegocios = (uid, lista) => pedir(uid, 'PATCH', '', campos({ datos: JSON.stringify(lista) }), `/cuentas/${uid}`);

// ---------- catálogo que hacen las tiendas: catalogo/{codigo}_{uid} ----------
const CAMPOS = ['codigo', 'nombre', 'foto', 'quien', 'uid'];
async function consultar(uid, campo, valor) {
  const r = await pedir(uid, 'POST', '', { structuredQuery: { from: [{ collectionId: 'catalogo' }], where: { fieldFilter: { field: { fieldPath: campo }, op: 'EQUAL', value: { stringValue: valor } } }, limit: 20 } }, ':runQuery');
  return (r || []).filter(x => x.document).map(x => Object.fromEntries(CAMPOS.map(c => [c, x.document.fields[c]?.stringValue || ''])));
}
export const registrados = (uid, codigo) => consultar(uid, 'codigo', codigo);
export const compartir = (uid, p) => pedir(uid, 'PATCH', '', { fields: Object.fromEntries(CAMPOS.map(c => [c, { stringValue: c === 'uid' ? uid : p[c] }])) }, `/catalogo/${p.codigo}_${uid}`);

// ---------- avisos del banco ----------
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
