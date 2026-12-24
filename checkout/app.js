import * as L from './logica.js';
import * as M from './mezcla.js';
import * as AL from './almacen.js';
import * as A from './acceso.js';
import { cuentaDemo, demo } from './demo.js';
import * as N from './nube.js';
import * as G from './negocios.js';
import * as C from './camara.js';
import * as K from './catalogo.js';
import * as T from './correo.js';
import * as PG from './pagos.js';
import * as LE from './lector.js';
import { BILLETES, MONEDAS, PIEZAS, darVuelto, estado, mover, movimientos, sumar } from './caja.js';
import * as P from './porteria.js';
import { ic, icGoogle } from './iconos.js';

// Sin HTTPS no hay cuentas, cámara ni modo sin conexión: mientras eyver.top no tenga certificado, la app se abre en Firebase.
if (location.hostname === 'eyver.top' && !isSecureContext) location.replace('https://checkoutya.web.app' + location.pathname.slice('/checkout'.length));

const ACTIVO = 'checkout-activo'; // qué negocio está abierto en este equipo; vacío = el primero
const CLAVE = G.prefijo(localStorage.getItem(ACTIVO)); // prefijo de todo lo del negocio abierto
const CUENTA = CLAVE + '-cuenta';
const SESION = CLAVE + '-sesion'; // quién entró: hasta salir o hasta que la app se bloquea por inactividad
const PINES = CLAVE + '-pines'; // { id de usuario: PIN derivado }: para entrar sin internet; no sale de este equipo
const PASE = CLAVE + '-pase'; // la sesión que dio la portería y si desde esta red se ven los pagos
const ENTRADAS = CLAVE + '-entradas'; // entradas hechas sin internet, por registrar
const ACTIVIDAD = 'checkout-actividad'; // cuándo se tocó la app por última vez, en cualquier pestaña
const NUBE = CLAVE + '-nube';
const CAMARA = 'checkout-camara';
const ABIERTAS = CLAVE + '-abiertas'; // cuentas sin cobrar: siguen ahí al recargar o cambiar de turno
const COMPARTIR = CLAVE + '-compartir'; // productos por publicar cuando haya internet
const NEGOCIOS = 'checkout-negocios'; // { uid: [{ nid, nombre, rol }] }: para cambiar sin internet
const APARATO = 'checkout-aparato'; // distingue este equipo al apartar su letra
// Datos guardados cuando la app se llamaba Cuadra. Se quita antes de poner: las dos copias a la vez podrían no caber.
for (const k of ['', '-cuenta', '-nube']) {
  const v = localStorage.getItem('cuadra' + k);
  if (v !== null && localStorage.getItem('checkout' + k) === null) { localStorage.removeItem('cuadra' + k); localStorage.setItem('checkout' + k, v); }
}
const $ = (s, raiz = document) => raiz.querySelector(s);
const $$ = (s, raiz = document) => [...raiz.querySelectorAll(s)];
const vista = $('#vista');
const dlg = $('#dlg');
const esc = x => String(x).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
// Direcciones de antes: app.html#vender, app.html?demo#vender
if (location.pathname === '/checkout/app.html') {
  const demo = new URLSearchParams(location.search).get('demo');
  history.replaceState(null, '', (demo === null ? '/checkout/' : '/checkout/demo/') + (location.hash.slice(1) || { acceso: 'entrar', nueva: 'crear' }[demo] || (demo === null ? 'entrar' : 'inicio')));
}
// /demo/… es la tienda de ejemplo, en memoria: /demo/entrar muestra el acceso y /demo/crear, la tienda nueva.
const esDemo = /^\/checkout\/demo(\/|$)/.test(location.pathname);
const raiz = esDemo ? '/checkout/demo/' : '/checkout/';
const creando = location.pathname === '/checkout/demo/crear';
// La invitación va en el fragmento (no llega al servidor) y se quita de la barra al leerla.
let convite = null;
if (!esDemo && N.hayNube && location.hash.startsWith('#invita=')) {
  convite = G.leerInvitacion(location.hash) || {};
  history.replaceState(null, '', location.pathname);
}
addEventListener('hashchange', () => { if (location.hash.startsWith('#invita=')) location.reload(); });

// ---------- datos ----------
// db está completo en memoria. En disco: lo reciente en localStorage y los meses viejos en IndexedDB (almacen.js).
const alm = AL.crear(CLAVE);
const DANADA = CLAVE + '-danada';
let base = null; // resumen de lo último sincronizado: viaja en la misma clave que los datos, así cambian juntos
let soloLectura = ''; // si no se pudo leer todo, no se escribe nada encima
let avisoInicial = '';
let hayDanada = false;
let db = await cargar();
async function cargar() {
  if (esDemo) return demo();
  const crudo = localStorage.getItem(CLAVE);
  let parte = L.PRUEBA_VACIA();
  if (crudo) try {
    const { base: b, ...datos } = JSON.parse(crudo);
    parte = L.validarCopia(datos);
    base = b || null;
  } catch {
    await apartar(crudo);
    // Con nube: se vuelve a traer y se junta como si aquí no hubiera nada, para no subir una tienda vacía encima.
    const n = JSON.parse(localStorage.getItem(NUBE) || 'null');
    if (n?.version) {
      localStorage.setItem(NUBE, JSON.stringify({ ...n, version: 'danada' }));
      base = M.resumen(L.PRUEBA_VACIA(), {});
    }
  }
  hayDanada ||= Object.keys(localStorage).some(k => k.startsWith(DANADA + '-'));
  try {
    const todo = await alm.completar(parte);
    // Lo que ya es de meses viejos pasa a IndexedDB; si falla, se queda donde estaba.
    if (crudo && !soloLectura && await alm.archivar(todo).catch(() => false)) try { alm.persistir(todo, base); } catch { /* se intenta en el próximo cambio */ }
    return todo;
  } catch {
    soloLectura = 'No se pudo leer el historial guardado. No se ha cambiado nada: cierre la app y vuelva a abrirla';
    avisoInicial = soloLectura;
    return parte;
  }
}
// Los datos que no se entienden se apartan antes de escribir nada; si no hay dónde, no se escribe.
async function apartar(crudo) {
  hayDanada = true;
  avisoInicial = 'Los datos guardados estaban dañados; se apartó una copia.';
  try { return localStorage.setItem(DANADA + '-' + Date.now(), crudo); } catch { /* no hay espacio: a IndexedDB */ }
  try { await alm.guardarDanada(crudo); }
  catch {
    soloLectura = 'Los datos guardados están dañados y no hay espacio para apartarlos. Descargue la copia dañada';
    avisoInicial = soloLectura;
  }
}
async function descargarDanada() {
  const clave = Object.keys(localStorage).filter(k => k.startsWith(DANADA + '-')).sort().at(-1);
  const texto = clave ? localStorage.getItem(clave) : await alm.danada().catch(() => '') || localStorage.getItem(CLAVE);
  bajar('checkout-datos-danados.json', texto, 'application/json');
}
document.addEventListener('click', e => { if (e.target.closest('[data-danada]')) intentar(descargarDanada)(); });
const tarjetaDanada = () => hayDanada && !db.ventas.length
  ? '<div class="carta campos"><p class="alerta" role="status">Los datos guardados estaban dañados y se apartaron.</p><button type="button" class="btn" data-danada>Descargar datos dañados</button></div>' : '';

const guardar = () => { if (!esDemo) alm.persistir(db, base); };
let porArchivar;
function archivarPronto() {
  clearTimeout(porArchivar);
  porArchivar = setTimeout(async () => { try { if (await alm.archivar(db)) guardar(); } catch { /* sigue en localStorage */ } }, 2000);
}
// Aplica un cambio y lo guarda; si no cabe en disco, lo deshace (sin copiar toda la historia antes).
function cambiar(fn) {
  if (soloLectura) throw new Error(soloLectura);
  try {
    const r = fn(db);
    guardar();
    // Ya quedó guardado: nada de lo que sigue puede presentarlo como fallido (se repetiría la venta).
    try { marcar(); } catch { /* se sube con el próximo cambio */ }
    if (!esDemo) archivarPronto();
    return r;
  } catch (e) {
    if (!esDemo) db = alm.revertir(db, L.PRUEBA_VACIA());
    throw e.name === 'QuotaExceededError' ? new Error('No hay espacio: descarga una copia en Ajustes') : e;
  }
}

// ---------- copia de seguridad ----------
// Lleva todos los meses y nunca la clave del lector de correo.
const textoCopia = datos => JSON.stringify(datos, (k, v) => k === 'lector' ? undefined : v);
const copiaDe = (datos, cual) => bajar(`checkout-${cual ? cual + '-' : ''}${new Date().toISOString().slice(0, 10)}.json`, textoCopia(datos), 'application/json');
const COPIA = CLAVE + '-copia'; // cuándo se descargó la última, y hasta cuándo no recordar
function descargarCopia() {
  if (soloLectura) return aviso(soloLectura); // una copia a medias parecería completa
  copiaDe(db);
  if (!esDemo) localStorage.setItem(COPIA, Date.now());
}
function recordarCopia() {
  if (esDemo || !soyDueno() || nube) return '';
  const ultima = Number(localStorage.getItem(COPIA));
  if (Date.now() < Number(localStorage.getItem(COPIA + '-luego')) || (ultima ? Date.now() - ultima < 7 * 864e5 : db.ventas.length < 20)) return '';
  return `<div class="carta campos" id="recordar-copia"><p role="status"><b>${ultima ? 'Hace más de una semana que no descarga una copia.' : 'Todavía no tiene una copia de sus ventas.'}</b> Los datos viven solo en este equipo.</p>
    <div class="acciones"><button type="button" class="btn p" data-copia="ya">Descargar copia</button><button type="button" class="btn" data-copia="luego">Mañana</button></div></div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-copia]');
  if (!b) return;
  if (b.dataset.copia === 'ya') descargarCopia();
  else localStorage.setItem(COPIA + '-luego', Date.now() + 864e5);
  $('#recordar-copia').remove();
});
async function restaurar(copia) {
  if (soloLectura) throw new Error(soloLectura);
  delete copia.avisos?.lector; // el lector es el de este equipo, nunca el de un archivo
  if (db.avisos?.lector) copia.avisos = { bancos: [], otros: [], ...copia.avisos, lector: db.avisos.lector };
  const poner = async () => {
    // Con nube no se borran ventas: los otros equipos las tienen y volverían a medias. Lo demás queda como en la copia.
    if (nube) for (const k of M.LISTAS) if (db[k] || copia[k]) copia[k] = M.unir(db[k], copia[k]);
    if (!esDemo) await alm.reemplazar(copia, base);
    db = copia;
    marcar();
  };
  await (nube ? navigator.locks.request(NUBE, poner) : poner());
}

let cuenta = creando ? null : esDemo ? cuentaDemo() : JSON.parse(localStorage.getItem(CUENTA));
const reciente = () => Date.now() - Number(localStorage.getItem(ACTIVIDAD)) < P.BLOQUEO;
let yo = esDemo ? (creando || location.pathname === '/checkout/demo/entrar' ? null : cuenta.usuarios[0]) : reciente() && cuenta?.usuarios.find(u => u.id === localStorage.getItem(SESION)) || null;
if (!esDemo && !yo) for (const k of [SESION, PASE]) localStorage.removeItem(k);
const rolDe = u => u.rol === 'dueno' ? 'Administra' : 'Vende';
// En el equipo de un invitado nadie administra, diga lo que diga la tienda descargada: manda la nube.
const soyDueno = () => yo?.rol === 'dueno' && nube?.rol !== 'miembro';
const guardarCuenta = (subir = true) => {
  if (esDemo) return;
  localStorage.setItem(CUENTA, JSON.stringify(cuenta));
  if (subir) marcar();
};
function entrar(u) {
  const sigue = bloqueado && yo?.id === u.id;
  if (!esDemo) { localStorage.setItem(ACTIVIDAD, Date.now()); localStorage.setItem(SESION, u.id); }
  if (sigue) { quitarCandado(); pintarAprobar(); return programar(); }
  yo = u;
  if (!pantallaDe()) ponerRuta(casa());
  arrancar();
}
function salir(ver) {
  yo = null;
  porEntrar = null;
  if (!esDemo) for (const k of [SESION, PASE]) localStorage.removeItem(k);
  dlg.close();
  ponerRuta('entrar');
  arrancar(ver);
}

// ---------- portería: PIN, equipo y red ----------
// Con nube responde el servicio de nube/acceso; sin él, o sin internet, vale el PIN guardado en este equipo.
const conPorteria = () => P.hay && !esDemo && Boolean(nube);
const pase = () => esDemo ? null : JSON.parse(localStorage.getItem(PASE));
const idDe = u => u.google || (u.rol === 'dueno' ? nube.uid : u.id); // cómo se llama cada quien en la portería
const propio = u => u.rol === 'dueno' || Boolean(u.google); // entra con su propia cuenta de Google
let porEntrar = null; // { u, pin }: entró sin internet; se confirma al volver la conexión
let bloqueado = false;
async function portero(op, datos) {
  const { sesion = '' } = pase() || {};
  try { return await P.llamar(nube, op, { sesion, ...datos }); }
  catch (e) {
    if (yo && !bloqueado && (pase()?.sesion || '') === sesion) {
      if (e.codigo === 'bloqueado') equipoBloqueado();
      else if (e.codigo === 'sesion' && !porEntrar) bloquear();
    }
    throw e;
  }
}
function ponerPase({ sesion = pase()?.sesion, red, pendientes = 0 }) {
  const antes = pase();
  localStorage.setItem(PASE, JSON.stringify({ sesion, red, pendientes }));
  if (antes?.pendientes !== pendientes) pintarAprobar();
  if (antes && antes.red !== red && pantallaDe() === 'pagos') repintar();
}
let pinesDemo = {};
const pines = () => esDemo ? pinesDemo : JSON.parse(localStorage.getItem(PINES)) || {};
async function guardarPin(u, pin) {
  const reg = pin && await A.guardarClave(pin), p = pines();
  if (reg) p[u.id] = reg; else delete p[u.id];
  if (esDemo) pinesDemo = p; else localStorage.setItem(PINES, JSON.stringify(p));
}
const porRegistrar = () => JSON.parse(localStorage.getItem(ENTRADAS)) || [];
const anotarEntrada = (u, bien) => localStorage.setItem(ENTRADAS, JSON.stringify([...porRegistrar(), { hora: Date.now(), persona: idDe(u), bien }].slice(-50)));
async function registrarEntradas() {
  const van = porRegistrar();
  if (!van.length) return;
  await portero('registrar', { entradas: van });
  localStorage.setItem(ENTRADAS, JSON.stringify(porRegistrar().slice(van.length)));
}
// r: lo que contestó la portería, o nada si se entró con el PIN de este equipo.
function abrirTurno(u, r, pin) {
  if (conPorteria()) {
    porEntrar = r ? null : { u: u.id, pin };
    if (r) {
      ponerPase(r);
      registrarEntradas().catch(() => {});
      const ya = pines()[u.id];
      (ya ? A.esClave(pin, ya) : Promise.resolve(false)).then(igual => igual || guardarPin(u, pin));
      // Las claves de antes viajaban derivadas con la tienda: con la portería ya no hacen falta.
      if (u.rol === 'dueno' && (cuenta.recuperacion || cuenta.usuarios.some(x => x.clave))) {
        delete cuenta.recuperacion;
        for (const x of cuenta.usuarios) delete x.clave;
        guardarCuenta();
      }
    } else localStorage.removeItem(PASE);
  }
  entrar(u);
  if (nube) sincronizar();
  if (r?.aviso && !dlg.open) dialogo('Revise su PIN', `<p>${esc(r.aviso)}</p>`);
}
async function probarPin(u, pin, fin) {
  const local = pines()[u.id];
  if (conPorteria()) {
    let r;
    try { r = await portero('entrar', { persona: idDe(u), pin, equipo: await P.nombreEquipo() }); }
    catch (e) {
      if (e.codigo === 'pin' && local && await A.esClave(pin, local)) await guardarPin(u); // lo cambiaron: aquí tampoco vale
      if (e.codigo === 'bloqueado') return equipoBloqueado();
      if (e.codigo === 'sin-pin' && propio(u)) return aPantalla(() => crearPin(u, fin));
      if (e.codigo === 'google' && !local) return aPantalla(() => conGoogle(() => probarPin(u, pin, fin)));
      if (!local || (e.codigo && e.codigo !== 'google')) throw e;
    }
    if (r) return r.espera ? aPantalla(() => enEspera(u, pin, fin)) : fin(r, pin);
    try { await conClave(local, pin, 'El PIN no es correcto'); }
    catch (e) { if (e.mal) anotarEntrada(u, false); throw e; }
    anotarEntrada(u, true);
  } else await conClave(local, pin, 'El PIN no es correcto');
  return fin(null, pin);
}
// Cada minuto y al volver la conexión: ¿sigue valiendo esta sesión?
async function mirarEstado() {
  if (!conPorteria() || !yo || bloqueado || document.hidden || !navigator.onLine || $('#app').hidden) return;
  const quien = yo, van = porEntrar;
  if (!van) return void await portero('estado').then(r => { if (yo === quien && !bloqueado) ponerPase(r); }, () => {});
  try {
    const r = await portero('entrar', { persona: idDe(quien), pin: van.pin, equipo: await P.nombreEquipo() });
    if (porEntrar !== van) return;
    if (r.espera) return bloquear();
    porEntrar = null;
    ponerPase(r);
    registrarEntradas().catch(() => {});
    revisarYa();
  } catch (e) {
    if (porEntrar !== van) return;
    if (e.codigo === 'pin') await guardarPin(quien);
    if (['pin', 'sin-pin', 'espera'].includes(e.codigo)) bloquear();
  }
}
function equipoBloqueado() {
  localStorage.removeItem(PINES);
  aPantalla(() => {
    pantalla('Este equipo está bloqueado', 'Quien administra la tienda lo bloqueó. Solo se abre desde otro equipo, en Ajustes → Equipo → Accesos.', volver('Volver'));
    $('#otro').onclick = () => acceso();
  });
}
const aPantalla = ver => yo ? salir(ver) : ver();

// Sin tocar la app dos minutos, pide el PIN. Lo que se estaba cobrando queda detrás.
const candado = $('#candado');
function bloquear() {
  if (!yo || bloqueado || esDemo || $('#app').hidden) return;
  bloqueado = true;
  porEntrar = null;
  for (const k of [SESION, PASE]) localStorage.removeItem(k);
  pararCamara();
  clearTimeout(relojVigia);
  cinta.textContent = '';
  candado.innerHTML = `<div class="entrada"><div><header><h1 id="candado-t">Hola, ${esc(yo.nombre)}</h1><p class="ayuda">Escribe tu PIN para seguir donde ibas.</p></header>
    <form>${campoPin('pin', 'PIN', 'candado-pin')}${pie('Seguir')}</form><div class="enlaces"><button type="button" class="enlace" id="candado-salir">${personas().length > 1 ? 'Cambiar de persona' : 'Cerrar sesión'}</button></div></div></div>`;
  $('#candado-salir').onclick = () => salir();
  candado.showModal();
  alPin($('form', candado), yo, (r, pin) => abrirTurno(yo, r, pin));
}
function quitarCandado() {
  bloqueado = false;
  candado.close();
  candado.innerHTML = '';
}
candado.addEventListener('cancel', e => e.preventDefault());
candado.addEventListener('close', () => { if (bloqueado) candado.showModal(); }); // Chrome cierra con el segundo Esc
let tocado = 0;
function tocar() {
  if (esDemo || !yo || bloqueado) return;
  if (!reciente()) return bloquear(); // el equipo despertó: ese toque no cuenta como actividad
  if (Date.now() - tocado > 3000) localStorage.setItem(ACTIVIDAD, tocado = Date.now());
}
for (const t of ['pointerdown', 'keydown', 'input', 'click']) addEventListener(t, tocar, { capture: true, passive: true });
const mirarInactividad = () => { if (yo && !esDemo && !reciente()) bloquear(); };
setInterval(mirarInactividad, Math.min(5000, P.BLOQUEO / 4));

let generacion = esDemo ? '' : alm.generacion();
addEventListener('storage', e => {
  if (esDemo) return;
  if (e.key === SESION && yo) {
    if (!e.newValue) return bloquear(); // otra pestaña se bloqueó o cerró sesión
    if (e.newValue !== yo.id) return location.reload();
    if (bloqueado) entrar(yo);
  }
  if (e.key === NUBE) { nube = leerNube(); if (nube?.fuera) { dlg.close(); arrancar(); } }
  if (e.key === CLAVE) {
    // Otra pestaña quitó o cambió toda la tienda: se abre de nuevo.
    if (!e.newValue || (generacion && alm.generacion() !== generacion)) return location.reload();
    const { base: b, ...parte } = JSON.parse(localStorage.getItem(CLAVE));
    base = b || null;
    db = alm.conViejos(db, parte); // lo de la otra pestaña manda sobre lo de esta
    repintar();
  }
  if (e.key === CLAVE + '-archivo' && e.newValue) {
    if (generacion && alm.generacion() !== generacion) return location.reload();
    generacion = alm.generacion();
    alm.viejos().then(v => { db = alm.conViejos(v, db); }, () => {});
  }
  if (e.key === CUENTA) {
    cuenta = JSON.parse(localStorage.getItem(CUENTA));
    if (!yo) return;
    yo = cuenta?.usuarios.find(u => u.id === yo.id);
    if (!yo) salir();
  }
});

// ---------- nube ----------
// nube = { nid, uid, correo, version, pendiente, rol, equipo }: qué negocio es, con qué cuenta se entra, qué versión
// tiene este equipo, cuántos cambios faltan por subir y la letra con la que numera (null = falta apartarla).
const leerNube = () => esDemo || !N.hayNube ? null : G.registro(JSON.parse(localStorage.getItem(NUBE)));
let nube = leerNube();
let estadoNube = '';
let choque = false; // solo al unir una tienda de aquí a una cuenta que ya tenía otra
let subida;
const guardarNube = x => { nube = x; x ? localStorage.setItem(NUBE, JSON.stringify(x)) : localStorage.removeItem(NUBE); };
function decir(texto) { estadoNube = texto; if ($('#nube-estado')) $('#nube-estado').textContent = texto; }
function marcar() {
  if (!leerNube()) return;
  guardarNube({ ...leerNube(), pendiente: (leerNube().pendiente || 0) + 1 });
  clearTimeout(subida);
  subida = setTimeout(sincronizar, 1500);
}
const elNegocio = () => nube.nid;
// La marca de cada subida: si llegó pero la respuesta se perdió, se reconoce y no se cuenta dos veces.
const INTENTO = CLAVE + '-intento';
const EQUIPO = CLAVE + '-equipo';
const esteEquipo = () => localStorage.getItem(EQUIPO) || (localStorage.setItem(EQUIPO, nuevoId()), localStorage.getItem(EQUIPO));
// Quien ya estaba al día antes de tener base: lo que hay es lo sincronizado.
if (nube?.version && !nube.pendiente && !base && cuenta) base = M.resumen(db, cuenta);
const tieneMeses = () => new Set(Object.keys(M.partir(db).meses));
// Una sola pestaña a la vez, para que no choquen entre ellas.
const enTurno = fn => navigator.locks.request(NUBE, async () => {
  nube = leerNube();
  if (!nube || nube.fuera) return;
  if (await N.sesion() !== nube.uid) throw new Error('Vuelve a entrar con Google para seguir guardando en la nube');
  return fn();
});
async function sincronizar() {
  if (!leerNube() || nube.fuera || !cuenta) return; // sin cuenta todavía se está bajando
  if (soloLectura) return decir(soloLectura);
  if (!navigator.onLine) return decir('Sin internet: se guarda aquí y se sube al volver.');
  try {
    await enTurno(async () => { await conLetra(); await sincronizarYa(); });
    await publicar();
    if (nube && !nube.fuera && !choque) await anotarNegocio();
  } catch (e) {
    if (e.denegado && await sinAcceso().catch(() => false)) return;
    decir(e.choque ? 'Otro equipo está guardando: se vuelve a intentar.' : e.message);
  }
}
async function sincronizarYa() {
  const forzar = new Set();
  for (let vez = 0; ; vez++) {
    const actual = await N.version(elNegocio());
    if (!actual && nube.version) {
      await quitarDeLista(nube.uid, nube.nid);
      // A un invitado no le queda una copia suelta: sin tienda en la nube, sin acceso.
      if (nube.rol === 'miembro') { guardarNube({ ...nube, fuera: true }); dlg.close(); return arrancar(); }
      guardarNube(null);
      return decir('Esta tienda se borró de la nube. Aquí sigue completa.');
    }
    if (actual && (actual !== nube.version || forzar.size)) {
      const remota = await N.traer(elNegocio(), { conocidos: base?.meses, tiene: tieneMeses(), forzar });
      const intento = JSON.parse(localStorage.getItem(INTENTO) || 'null');
      const llego = intento && remota.marcas[esteEquipo()] === intento.marca;
      // Sin nada en común: son dos tiendas distintas y no se juntan solas.
      if (!nube.version && !llego && db.productos.length + db.clientes.length + M.LISTAS.reduce((s, k) => s + (db[k]?.length || 0), 0)) {
        choque = true;
        decir('Esa cuenta ya tiene otra tienda. Falta elegir con cuál seguir.');
        return resolverChoque();
      }
      if (!nube.version && !llego) await aplicar(remota);
      else await integrar(remota, llego ? intento.base : base);
    }
    choque = false;
    if (!nube.pendiente) return decir('Al día en la nube.');
    try {
      await subirTienda(nube.version);
      return decir('Al día en la nube.');
    } catch (e) {
      // Cada mes que quedó sin anotar en el índice cuesta una vuelta más.
      if (!e.choque || vez >= (e.mes ? 100 : 4)) throw e;
      if (e.mes) forzar.add(e.mes);
      await new Promise(ok => setTimeout(ok, 200 * 2 ** Math.min(vez, 4) * (.5 + Math.random())));
    }
  }
}
// Lo que se envía es una foto del momento: lo que se venda mientras sube queda para la siguiente.
async function subirTienda(anterior, extra) {
  const van = nube.pendiente;
  const { fallos, bloqueo, ...sin } = cuenta;
  const listas = Object.fromEntries(M.LISTAS.filter(k => db[k]).map(k => [k, db[k].map(x => ({ ...x }))]));
  const { tienda, productos, clientes, avisos } = db;
  const foto = { db: { ...db, ...structuredClone({ tienda, productos, clientes, avisos }), ...listas }, cuenta: structuredClone(sin) };
  if (!avisos) delete foto.db.avisos;
  delete foto.db.pagos; // cada equipo guarda los que vio: por la nube llegarían a quien no puede verlos
  const enviada = M.resumen(foto.db, foto.cuenta);
  const marcaSubida = nuevoId();
  try { localStorage.setItem(INTENTO, JSON.stringify({ marca: marcaSubida, base: { ...enviada, meses: base?.meses } })); } catch { /* sin espacio: solo se pierde la detección de respuesta perdida */ }
  const { version, meses } = await N.subir(elNegocio(), { ...foto, meses: base?.meses, marcas: { ...base?.marcas, [esteEquipo()]: marcaSubida }, ...extra }, anterior);
  base = { ...enviada, meses, marcas: { ...base?.marcas, [esteEquipo()]: marcaSubida } };
  try { guardar(); } catch { /* la base vieja vale: la marca de la subida la recupera */ }
  const quedan = (leerNube()?.pendiente || 0) - van;
  guardarNube({ ...leerNube(), version, pendiente: Math.max(0, quedan) });
  localStorage.removeItem(INTENTO);
  if (quedan > 0) subida = setTimeout(sincronizar, 1500);
}
function revisarRemota(remota) {
  if (!remota) throw new Error('La tienda ya no está en la nube');
  const datos = L.validarCopia(remota.db);
  if (!remota.cuenta?.usuarios?.length) throw new Error('La tienda de la nube está incompleta');
  return datos;
}
const resumenDe = (datos, remota, antes) => {
  const r = M.resumen(datos, remota.cuenta);
  return { ...r, anuladas: [...new Set([...antes?.anuladas || [], ...r.anuladas])], meses: remota.meses, marcas: remota.marcas };
};
// Junta lo de la nube con lo de aquí. Los meses viejos que llegan se guardan antes de tocar db.
async function integrar(remota, desde) {
  const datos = revisarRemota(remota);
  const r = M.mezclar(desde, { db, cuenta }, { db: datos, cuenta: remota.cuenta, sinContar: remota.sinContar });
  const antes = { db, cuenta: structuredClone(cuenta), base };
  db = r.db;
  base = resumenDe(datos, remota, desde);
  try {
    if (r.renombradas) await alm.reemplazar(db, base);
    else try { guardar(); } catch (e) {
      // Llegó mucha historia de golpe: lo viejo pasa primero a IndexedDB.
      if (e.name !== 'QuotaExceededError') throw e;
      await alm.archivar(db);
      guardar();
    }
  } catch (e) {
    ({ db, base } = antes);
    throw e.name === 'QuotaExceededError' ? new Error('No hay espacio para traer lo de la nube. Descargue una copia en Ajustes') : e;
  }
  ponerCuenta(r.cuenta);
  guardarNube({ ...leerNube(), version: remota.version });
  archivarPronto();
  if (!desde) aviso('Se juntaron las ventas de dos equipos. Revise las existencias.');
  r.avisos.forEach(a => dialogosPendientes.push(a));
  verPendientes();
  if (r.cambio) repintar();
}
// Cambia la cuenta sin cambiar los objetos: hay formularios que los tienen en la mano.
function ponerCuenta(nueva) {
  const { fallos = 0, bloqueo = 0 } = cuenta || {};
  if (cuenta) {
    const usuarios = nueva.usuarios.map(u => {
      const ya = cuenta.usuarios.find(x => x.id === u.id);
      if (!ya || ya === u) return u;
      for (const k of Object.keys(ya)) if (!(k in u)) delete ya[k];
      return Object.assign(ya, u);
    });
    cuenta.usuarios.splice(0, cuenta.usuarios.length, ...usuarios);
    Object.assign(cuenta, nueva, { usuarios: cuenta.usuarios, fallos, bloqueo });
  } else cuenta = { ...nueva, fallos, bloqueo };
  localStorage.setItem(CUENTA, JSON.stringify(cuenta));
  if (!yo) return;
  yo = cuenta.usuarios.find(u => u.id === yo.id) || (yo.google ? duenoDe(yo.google) : null);
  if (!yo) salir();
}
// Cambia lo de este equipo por lo de la nube.
async function aplicar(remota) {
  if (soloLectura) throw new Error(soloLectura);
  const datos = revisarRemota(remota);
  const nueva = resumenDe(datos, remota);
  await alm.reemplazar(datos, nueva);
  generacion = alm.generacion();
  db = datos;
  base = nueva;
  soloLectura = '';
  ponerCuenta(remota.cuenta);
  guardarNube({ ...nube, version: remota.version, pendiente: 0 });
  repintar();
}
const duenoDe = uid => cuenta.usuarios.find(u => u.rol === 'dueno' && u.google === uid);
// Con un diálogo abierto o alguien escribiendo no se repinta: se hace al terminar.
let porPintar = false;
const dialogosPendientes = [];
function repintar() {
  if (!yo) return;
  porPintar = dlg.open || (vista.contains(document.activeElement) && document.activeElement.matches('input,select,textarea'));
  if (!porPintar) pintar();
}
function verPendientes() {
  if (!dialogosPendientes.length || dlg.open || !yo || bloqueado) return;
  dialogo('Revise estas ventas', dialogosPendientes.splice(0).map(t => `<p class="ayuda">${esc(t)}</p>`).join(''));
}
vista.addEventListener('focusout', () => setTimeout(() => { if (porPintar) repintar(); }, 100));
// Antes de cobrar se mira la nube, sin hacer esperar al cliente más de 1,5 s.
async function alDiaAntesDe(seguir) {
  // Con una elección pendiente no se sincroniza aquí: su diálogo taparía el cobro cada vez.
  if (choque || !leerNube() || !navigator.onLine) return seguir();
  await Promise.race([sincronizar(), new Promise(ok => setTimeout(ok, 1500))]);
  if (!dlg.open && carrito().length) seguir();
}
// Con un solo equipo en la tienda se mira cada 5 minutos: cada vuelta gasta lecturas del plan gratis, que comparten todas las tiendas.
let mirado = 0;
const soloEste = () => Object.keys(base?.marcas || {}).every(m => m === esteEquipo());
setInterval(() => {
  if (document.hidden || !yo || choque || (soloEste() && !nube?.pendiente && Date.now() - mirado < 3e5)) return;
  mirado = Date.now();
  sincronizar();
}, 20000);
function resolverChoque() {
  if (!choque || dlg.open || !yo || bloqueado) return;
  if (!soyDueno()) return aviso('La tienda cambió en otro equipo. Quien administra debe entrar y elegir.');
  const via = (valor, titulo, texto) => `<label class="via"><input type="radio" name="cual" value="${valor}" required><b>${titulo}</b><small>${texto}</small></label>`;
  dialogo('¿Con cuál tienda sigues?', `<div class="campos"><p class="ayuda">Esa cuenta ya tenía otra tienda. La que no elijas se descarga como copia, para que no pierdas ventas.</p>
    <div class="dos-vias">${via('nube', 'La de la nube', 'La que ya estaba en esa cuenta')}${via('equipo', 'La de este equipo', `${db.ventas.length} ventas y ${db.productos.length} productos`)}</div></div>`, async d => {
    await enTurno(async () => {
      const remota = await N.traer(elNegocio());
      if (d.cual === 'nube') { copiaDe(db, 'este-equipo'); await aplicar(remota); }
      else {
        if (remota) copiaDe(remota.db, 'nube');
        await subirTienda(remota?.version, { meses: remota?.meses, reemplaza: true });
      }
      choque = false;
      decir('Al día en la nube.');
    });
  }, { boton: 'Seguir con esta', cerrar: 'Después' });
}
const botonGoogle = texto => `<button type="button" class="btn grande google" id="google">${icGoogle}${texto}</button>`;
function alGoogle(fn) {
  const b = $('#google');
  if (!b) return;
  N.preparar().catch(() => {});
  b.onclick = async () => { b.disabled = true; await intentar(async () => fn(await N.entrarConGoogle()))(); b.disabled = false; };
}
// Primera vez en este equipo: trae la tienda de esa cuenta o empieza una nueva.
async function empezarConGoogle(g) {
  const lista = G.unirNegocios(await N.misNegocios(g.uid), []); // solo ids con forma de negocio
  if (lista.some(n => n.nid !== g.uid)) return elegirNegocio(g, lista);
  return abrirPropio(g);
}
async function abrirPropio(g) {
  if (activoPara(g.uid) !== (localStorage.getItem(ACTIVO) || '')) return abrirNegocio({ nid: g.uid, rol: 'dueno' }, g);
  const remota = await N.traer(g.uid);
  if (!remota) return crearTienda(g);
  // La copia sale antes de reemplazar: si algo se corta, ya está descargada.
  if (db.ventas.length + db.productos.length) { copiaDe(db, 'este-equipo'); aviso('Había otra tienda aquí: se descargó una copia'); }
  guardarNube({ nid: g.uid, uid: g.uid, correo: g.correo, rol: 'dueno', equipo: null });
  if (P.hay && !cuenta) return bajarTienda(); // primero la portería: a un equipo sin aprobar no se le baja nada
  try { await conLetra(); await aplicar(remota); } catch (e) { guardarNube(null); throw e; }
  acceso();
}
// Tienda que ya existe en este equipo: la une a una cuenta de Google.
async function vincular(g) {
  soloDueno();
  yo.google = g.uid;
  guardarCuenta(false);
  // Si esa cuenta ya tenía tienda, este es otro equipo y necesita letra.
  const equipo = await N.version(g.uid) ? null : '';
  guardarNube({ nid: g.uid, uid: g.uid, correo: g.correo, rol: 'dueno', equipo, version: null, pendiente: 1 });
  pintar();
  await sincronizar(); // si esa cuenta ya tenía tienda, pregunta con cuál seguir
  if (conPorteria() && !choque) aPantalla(() => pedirPin(cuenta.usuarios.find(u => u.google === g.uid)));
}
async function olvidarEquipo() {
  clearTimeout(subida);
  clearTimeout(porArchivar);
  for (const k of [CLAVE, CUENTA, SESION, PINES, PASE, ENTRADAS, NUBE, ABIERTAS, COMPARTIR, INTENTO, EQUIPO, COPIA, COPIA + '-luego', ...Object.keys(localStorage).filter(k => k.startsWith(DANADA + '-'))]) localStorage.removeItem(k);
  localStorage.removeItem(ACTIVO);
  await alm.borrar();
}
// ¿Queda en el equipo otro negocio que use la nube? Entonces no se cierra la sesión de Google.
const otrosEnEquipo = () => Object.keys(localStorage).some(k => /^checkout(:\w+)?-nube$/.test(k) && k !== NUBE);
async function revalidar(pin) {
  if (!nube && pines()[yo.id]) return conClave(pines()[yo.id], pin, 'El PIN no es correcto');
  if ((await N.entrarConGoogle()).uid !== yo.google) throw new Error('Esa no es la cuenta de Google de esta tienda');
}

// ---------- negocios e invitaciones ----------
const aparato = () => localStorage.getItem(APARATO) || (localStorage.setItem(APARATO, nuevoId()), localStorage.getItem(APARATO));
const recordarLetra = (nid, letra) => localStorage.setItem('checkout-letra:' + nid, letra);
async function conLetra() {
  if (!nube || nube.equipo !== null) return;
  const equipo = await N.apartarLetra(nube.nid, aparato(), localStorage.getItem('checkout-letra:' + nube.nid));
  recordarLetra(nube.nid, equipo);
  guardarNube({ ...leerNube(), equipo });
}
const listaDe = uid => JSON.parse(localStorage.getItem(NEGOCIOS) || '{}')[uid] || [];
const guardarLista = (uid, lista) => localStorage.setItem(NEGOCIOS, JSON.stringify({ ...JSON.parse(localStorage.getItem(NEGOCIOS) || '{}'), [uid]: lista }));
// En qué hueco del equipo va un negocio: el que ya tiene, el primero si está libre o uno con sufijo.
function activoPara(nid) {
  if (localStorage.getItem(G.prefijo(nid) + '-cuenta') || localStorage.getItem(G.prefijo(nid) + '-nube')) return nid;
  return G.activoDe(nid, JSON.parse(localStorage.getItem('checkout-nube')), !['checkout', 'checkout-cuenta', 'checkout-nube'].some(k => localStorage.getItem(k)));
}
const enEquipo = nid => Boolean(localStorage.getItem(G.prefijo(activoPara(nid)) + '-cuenta'));
let anotado = '';
async function anotarNegocio() {
  const este = { nid: nube.nid, nombre: db.tienda.nombre, rol: nube.rol };
  if (anotado === JSON.stringify(este)) return;
  const arriba = await N.misNegocios(nube.uid);
  const lista = G.unirNegocios(arriba, [...listaDe(nube.uid).filter(n => enEquipo(n.nid)), este]);
  if (JSON.stringify(lista) !== JSON.stringify(arriba)) await N.guardarNegocios(nube.uid, lista);
  guardarLista(nube.uid, lista);
  anotado = JSON.stringify(este);
}
async function quitarDeLista(uid, nid) {
  guardarLista(uid, listaDe(uid).filter(n => n.nid !== nid));
  // shortcut: si no hay internet, queda en la lista de la nube y al abrirlo dirá que ya no está.
  try {
    const arriba = await N.misNegocios(uid);
    if (arriba.some(n => n.nid === nid)) await N.guardarNegocios(uid, arriba.filter(n => n.nid !== nid));
  } catch { /* la lista no da permisos */ }
}
// Deja un negocio como el abierto y recarga: cada uno tiene sus propias claves.
async function abrirNegocio({ nid, rol }, g, extra) {
  const activo = activoPara(nid);
  const clave = G.prefijo(activo);
  let antes = G.registro(JSON.parse(localStorage.getItem(clave + '-nube')));
  if (antes?.nid !== nid) antes = null;
  if (!(antes && !antes.fuera && localStorage.getItem(clave + '-cuenta')) && !navigator.onLine) throw new Error('Sin internet: esa tienda todavía no está en este equipo');
  localStorage.setItem(clave + '-nube', JSON.stringify({ version: null, pendiente: 0, equipo: null, ...antes, nid, uid: g.uid, correo: g.correo, rol, fuera: undefined, ...extra }));
  for (const k of [SESION, PASE, clave + '-sesion', clave + '-pase']) localStorage.removeItem(k); // cada tienda pide su PIN
  activo ? localStorage.setItem(ACTIVO, activo) : localStorage.removeItem(ACTIVO);
  location.href = raiz + 'entrar';
}
const puedeCambiar = () => Boolean(!esDemo && nube && yo?.google === nube.uid);
const filaNegocio = n => `<li><button type="button" class="fila" data-nid="${esc(n.nid)}" ${n.nid === nube?.nid ? 'aria-current="true"' : ''}><span class="crece"><b>${esc(n.nombre)}</b><small>${n.rol === 'dueno' ? 'Usted administra' : 'Usted vende'}${n.nid === nube?.nid ? ' · Abierto' : ''}</small></span>${ic('sigue')}</button></li>`;
async function menuNegocios() {
  const { uid, correo, nid, rol } = nube;
  const arriba = navigator.onLine ? await Promise.race([N.misNegocios(uid).catch(() => null), new Promise(ok => setTimeout(ok, 2500, null))]) : null;
  if (arriba) guardarLista(uid, G.unirNegocios(arriba, listaDe(uid).filter(n => enEquipo(n.nid))));
  const lista = G.unirNegocios(listaDe(uid), [{ nid, nombre: db.tienda.nombre, rol }]);
  dialogo('Sus negocios', `<ul class="lista">${lista.map(filaNegocio).join('')}</ul>
    <div class="campos opciones"><button type="button" class="btn" id="nuevo-negocio">${ic('mas')}Crear otro negocio</button><button type="button" class="btn" id="con-codigo">Tengo un código de invitación</button></div>`);
  clic('[data-nid]', async b => {
    if (b.dataset.nid === nid) return dlg.close();
    if (nube.pendiente) await Promise.race([sincronizar(), new Promise(ok => setTimeout(ok, 4000))]); // lo que no suba queda guardado aquí
    if (choque) throw new Error('Antes elija con cuál tienda seguir, en Ajustes');
    await abrirNegocio(lista.find(n => n.nid === b.dataset.nid), { uid, correo });
  }, dlg);
  clic('#nuevo-negocio', crearNegocio, dlg);
  clic('#con-codigo', () => dialogo('Código de invitación', `<div class="campos">${campoCodigo}</div>`, d => { const c = leerCodigo(d.codigo); return () => { convite = c; arrancar(); }; }, { boton: 'Revisar' }), dlg);
}
const campoCodigo = '<label>Código o enlace que le enviaron<input name="codigo" required autocomplete="off" autocapitalize="characters" spellcheck="false"></label>';
function leerCodigo(texto) {
  const c = G.leerInvitacion(texto);
  if (!c) throw new Error('Ese código no está completo: son 20 letras y números');
  return c;
}
function crearNegocio() {
  dialogo('Crear otro negocio', '<div class="campos"><p class="ayuda">Tendrá sus propios productos, ventas, equipo y PIN, en la misma cuenta de Google.</p><label>Nombre de la tienda<input name="tienda" required maxlength="80" autocomplete="off"></label></div>', d => {
    const tienda = d.tienda.trim();
    if (!tienda) throw new Error('Falta el nombre');
    const nid = G.nuevoNid(nube.uid);
    const clave = G.prefijo(nid);
    const { id, nombre, google } = yo;
    const nueva = L.PRUEBA_VACIA();
    nueva.tienda.nombre = tienda;
    localStorage.setItem(clave, JSON.stringify(nueva));
    localStorage.setItem(clave + '-cuenta', JSON.stringify({ v: 1, usuarios: [{ id, nombre, google, rol: 'dueno' }] }));
    localStorage.setItem(clave + '-nube', JSON.stringify({ nid, uid: nube.uid, correo: nube.correo, version: null, pendiente: 1, rol: 'dueno', equipo: '' }));
    for (const k of [SESION, PASE]) localStorage.removeItem(k);
    guardarLista(nube.uid, G.unirNegocios(listaDe(nube.uid), [{ nid: nube.nid, nombre: db.tienda.nombre, rol: nube.rol }, { nid, nombre: tienda, rol: 'dueno' }]));
    localStorage.setItem(ACTIVO, nid);
    return () => location.href = raiz + 'entrar';
  }, { boton: 'Crear negocio' });
}

// El usuario de este equipo enlazado con la cuenta de Google; si la tienda no lo trae, se crea.
function usuarioPropio() {
  const miembro = nube.rol === 'miembro';
  let u = cuenta.usuarios.find(u => u.google === nube.uid && (miembro || u.rol === 'dueno'));
  if (u) return u;
  const base = (nube.persona || nube.correo.split('@')[0]).slice(0, 40);
  let nombre = base;
  for (let i = 2; cuenta.usuarios.some(u => u.nombre.toLowerCase() === nombre.toLowerCase()); i++) nombre = `${base} ${i}`;
  u = { id: nuevoId(), nombre, rol: miembro ? 'vendedor' : 'dueno', google: nube.uid };
  cuenta.usuarios.push(u);
  guardarCuenta();
  return u;
}
// Negocio recién abierto en este equipo: se baja y se entra.
function bajarTienda() {
  const { rol, uid, correo, persona } = nube;
  if (conPorteria()) return pedirPin({ google: uid, nombre: persona || correo.split('@')[0], rol: rol === 'miembro' ? 'vendedor' : 'dueno' }, traerTienda);
  traerTienda();
}
function traerTienda(r, pin) {
  pantalla('Abriendo la tienda', 'Se bajan los datos a este equipo.', `<p id="baja-estado" role="status">Un momento…</p>${botonGoogle('Entrar con Google')}
    <div class="enlaces"><button type="button" class="enlace" id="reintentar">Reintentar</button><button type="button" class="enlace" id="dejar">Cancelar</button></div>`);
  const seguir = async () => {
    try {
      if (await N.sesion() !== nube.uid) throw new Error(`Entre con la cuenta ${nube.correo}`);
      await conLetra();
      const remota = await N.traer(nube.nid);
      if (!remota) throw new Error('Esa tienda ya no está en la nube');
      await aplicar(remota);
      r ? abrirTurno(usuarioPropio(), r, pin) : pedirPin(usuarioPropio());
    } catch (e) {
      if (e.denegado && await sinAcceso().catch(() => false)) return;
      if ($('#baja-estado')) $('#baja-estado').textContent = e.message;
    }
  };
  $('#reintentar').onclick = seguir;
  $('#dejar').onclick = intentar(async () => { await olvidarEquipo(); location.href = raiz + 'entrar'; });
  alGoogle(seguir);
  seguir();
}
function elegirNegocio(g, lista) {
  const propia = lista.some(n => n.nid === g.uid) ? [] : [{ nid: g.uid, nombre: 'Mi propia tienda', rol: 'dueno' }];
  pantalla('¿Cuál negocio abre?', `Entró como ${esc(g.correo)}.`, `<ul class="lista">${[...lista, ...propia].map(filaNegocio).join('')}</ul><div class="enlaces">${volver('Volver')}</div>`);
  $('#otro').onclick = bienvenida;
  clic('[data-nid]', b => b.dataset.nid === g.uid ? abrirPropio(g) : abrirNegocio(lista.find(n => n.nid === b.dataset.nid), g), $('#acceso'));
}
async function pantallaInvitacion() {
  const c = convite;
  const dejar = () => { convite = null; arrancar(); };
  const mostrar = (titulo, texto, html = '') => {
    pantalla(titulo, texto, `${html}<div class="enlaces">${volver('Ahora no')}</div>`);
    $('#otro').onclick = dejar;
  };
  mostrar('Invitación', 'Revisando la invitación…');
  let inv;
  try { inv = c.codigo ? await N.invitacion(c.codigo) : null; }
  catch (e) {
    if (convite !== c) return;
    mostrar('Invitación', esc(e.message), '<button type="button" class="btn p grande" id="reintentar">Reintentar</button>');
    return void ($('#reintentar').onclick = pantallaInvitacion);
  }
  if (convite !== c) return;
  if (!inv || inv.vence < Date.now() || (c.nid && c.nid !== inv.nid)) return mostrar('La invitación ya no sirve', 'Cada invitación sirve una sola vez y dura un día. Pida una nueva a quien administra la tienda.');
  mostrar(`Le invitaron a ${esc(inv.tienda)}`, `Va a atender como ${esc(inv.persona)}. Entre con su propia cuenta de Google.`, botonGoogle('Continuar con Google'));
  alGoogle(async g => {
    if (G.duenoDeNid(inv.nid) === g.uid) return abrirNegocio({ nid: inv.nid, rol: 'dueno' }, g);
    const { equipo, persona = inv.persona } = await N.unirse(inv.nid, c.codigo, { correo: g.correo, aparato: aparato() });
    recordarLetra(inv.nid, equipo);
    guardarLista(g.uid, G.unirNegocios(listaDe(g.uid), [{ nid: inv.nid, nombre: inv.tienda, rol: 'miembro' }]));
    await abrirNegocio({ nid: inv.nid, rol: 'miembro' }, g, { equipo, persona });
  });
}
// ¿Quitaron a este invitado? Solo se da por cierto si la nube dice que ya no está en la lista.
async function sinAcceso() {
  if (nube?.rol !== 'miembro' || await N.sesion() !== nube.uid || await N.miembro(nube.nid, nube.uid)) return false;
  await quitarDeLista(nube.uid, nube.nid);
  guardarNube({ ...nube, fuera: true });
  dlg.close();
  arrancar();
  return true;
}
function pantallaFuera() {
  const falta = nube.pendiente;
  const tienda = esc(db.tienda.nombre);
  pantalla('Ya no tiene acceso', `Quien administra ${tienda} quitó este equipo.`, `${falta ? `<p class="alerta" role="status">Hay cambios hechos aquí que no alcanzaron a subir. Descárguelos y entréguelos a quien administra.</p>
    <div class="acciones"><button type="button" class="btn p" id="resto">Descargar lo que no se subió</button></div>` : '<p class="ayuda">La tienda se quitó de este equipo.</p>'}
    <button type="button" class="btn grande" id="olvidar">${falta ? 'Quitar la tienda de este equipo' : 'Entendido'}</button>`);
  if (!falta) olvidarEquipo();
  if ($('#resto')) $('#resto').onclick = () => copiaDe(db, 'sin-subir');
  $('#olvidar').onclick = intentar(async () => { if (falta) await olvidarEquipo(); location.href = raiz + 'entrar'; });
}

// Ajustes → Equipo: quien entra con su propia cuenta de Google.
async function pintarEquipos() {
  const caja = $('#equipos');
  let datos;
  try { datos = await N.equipos(nube.nid); }
  catch (e) { return void (caja.textContent = e.message); }
  if (!caja.isConnected) return;
  const { miembros, invitaciones } = datos;
  const fila = (nombre, detalle, botones) => `<li><span class="crece"><b>${esc(nombre)}</b><small>${esc(detalle)}</small></span>${botones}</li>`;
  const boton = (dato, valor, texto, nombre) => `<button type="button" class="btn" data-${dato}="${esc(valor)}" aria-label="${texto} ${esc(nombre)}">${texto}</button>`;
  caja.innerHTML = miembros.length + invitaciones.length ? `<ul class="lista">${miembros.map(m => fila(m.nombre, `${m.correo} · Equipo ${m.equipo}`, (conPorteria() ? boton('pin-de', m.id, 'Cambiar PIN', m.nombre) : '') + boton('fuera', m.id, 'Quitar', m.nombre))).join('')}${invitaciones.map(i => {
    const viva = Date.parse(i.vence) > Date.now();
    return fila(i.persona, viva ? `Invitación pendiente · vence ${fechaHora(Date.parse(i.vence))}` : 'La invitación venció', (viva ? boton('ver', i.id, 'Enviar', i.persona) : '') + boton('anular', i.id, 'Cancelar', i.persona));
  }).join('')}</ul>` : '<p class="ayuda">Todavía no ha invitado a ningún equipo.</p>';
  clic('[data-ver]', b => mostrarInvitacion(b.dataset.ver, invitaciones.find(i => i.id === b.dataset.ver).persona), caja);
  clic('[data-anular]', async b => { await N.cancelarInvitacion(nube.nid, b.dataset.anular); await pintarEquipos(); }, caja);
  clic('[data-pin-de]', b => cambiarPinDe(miembros.find(m => m.id === b.dataset.pinDe), true), caja);
  clic('[data-fuera]', b => {
    const m = miembros.find(m => m.id === b.dataset.fuera);
    confirmar(`¿Quitar el equipo de ${m.nombre}?`, 'Pierde el acceso de inmediato. Sus ventas ya guardadas se conservan. Si conocía el PIN de otra persona, cámbielo también.', 'Quitar', async () => {
      soloDueno();
      await N.quitarMiembro(nube.nid, m.id);
      if (conPorteria()) await portero('quitar', { persona: m.id });
      cuenta.usuarios = cuenta.usuarios.filter(u => u.rol === 'dueno' || u.google !== m.id);
      guardarCuenta();
    });
  }, caja);
}
function invitar() {
  dialogo('Invitar un equipo', '<div class="campos"><p class="ayuda">La persona entra en su celular con su propia cuenta de Google. Podrá cobrar y fiar; no podrá abrir Ajustes ni borrar la tienda. Recibe los datos de la tienda, incluidos sus clientes.</p><label>Nombre de la persona<input name="persona" required maxlength="40" autocomplete="off"></label></div>', async d => {
    soloDueno();
    const persona = d.persona.trim();
    if (!persona) throw new Error('Falta el nombre');
    if (!nube.version) await sincronizar();
    if (!nube?.version) throw new Error('Primero hay que guardar la tienda en la nube. Revise la conexión');
    const codigo = await N.crearInvitacion(nube.nid, persona, db.tienda.nombre);
    return () => mostrarInvitacion(codigo, persona);
  }, { boton: 'Crear invitación' });
}
function mostrarInvitacion(codigo, persona) {
  const enlace = G.enlaceDe(location.origin + raiz, nube.nid, codigo);
  const texto = `${persona}, le invito a ${db.tienda.nombre} en Checkout. Abra este enlace: ${enlace} (código ${G.conGuiones(codigo)}). Sirve una sola vez y vence en un día.`;
  dialogo(`Invitación para ${persona}`, `<p class="ayuda">Sirve una sola vez y vence en un día. Envíela solo a esa persona.</p><p class="codigo largo">${G.conGuiones(codigo)}</p>
    <div class="campos opciones"><a class="btn p" href="https://wa.me/?text=${encodeURIComponent(texto)}" target="_blank" rel="noopener">Enviar por WhatsApp</a><button type="button" class="btn" id="copiar-enlace">Copiar enlace</button></div>`);
  clic('#copiar-enlace', async () => { await navigator.clipboard.writeText(enlace); aviso('Enlace copiado'); }, dlg);
}

// ---------- utilidades de interfaz ----------
let reloj;
function aviso(texto) {
  $('#aviso').textContent = texto;
  clearTimeout(reloj);
  reloj = setTimeout(() => $('#aviso').textContent = '', 4000);
}
const ignorar = e => e.name === 'AbortError' || e.name === 'NotFoundError'; // la persona canceló
const intentar = fn => async (...a) => { try { await fn(...a); } catch (e) { if (!ignorar(e)) aviso(e.message); } };
const alEnviar = (form, fn) => form.onsubmit = async e => {
  e.preventDefault();
  const boton = $('button:not([type=button])', form);
  const error = $('.error', form);
  error.textContent = '';
  if (boton) boton.disabled = true;
  try { await fn(Object.fromEntries(new FormData(form))); } catch (x) { error.textContent = x.message; }
  if (boton) boton.disabled = false;
};
function dialogo(titulo, html, alGuardar, { boton = 'Guardar', peligro = false, cerrar = 'Cancelar' } = {}) {
  dlg.innerHTML = `<form><h1 id="dlg-t" tabindex="-1">${esc(titulo)}</h1>${html}<div class="pie"><p class="error" role="alert"></p>
    <button type="button" class="btn" data-cerrar>${alGuardar ? cerrar : 'Cerrar'}</button>${alGuardar ? `<button class="btn ${peligro ? 'peligro' : 'p'}">${boton}</button>` : ''}</div></form>`;
  const form = $('form', dlg);
  $('[data-cerrar]', dlg).onclick = () => dlg.close();
  alEnviar(form, async d => {
    const sigue = await alGuardar?.(d);
    dlg.close();
    pintar();
    sigue?.();
  });
  if (!dlg.open) dlg.showModal();
  if (bloqueado) { candado.close(); candado.showModal(); } // el PIN, siempre encima
  dlg.scrollTop = 0;
  if (matchMedia('(pointer: coarse)').matches || !$('input', form)) $('h1', form).focus(); // no abrir el teclado sin querer
  return form;
}
const confirmar = (titulo, texto, boton, fn) => dialogo(titulo, `<p class="ayuda">${esc(texto)}</p>`, fn, { boton, peligro: true });
function bajar(nombre, contenido, tipo) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const clic = (selector, fn, raiz = vista) => $$(selector, raiz).forEach(el => el.onclick = intentar(() => fn(el)));
const avatar = u => esc([...u.nombre][0].toUpperCase());
const cabecera = (titulo, extra = '') => `${puedeCambiar() ? `<button type="button" class="negocio" data-negocios aria-haspopup="dialog">${esc(db.tienda.nombre)}<span aria-hidden="true">▾</span><span class="solo-voz">: cambiar de negocio</span></button>` : ''}<div class="cab"><h1>${titulo}</h1>${extra}<button class="avatar" data-yo aria-label="Cuenta de ${esc(yo.nombre)}">${avatar(yo)}</button></div>`
  + (titulo === 'Fiado' ? '<p class="letrero cartel c3">Hoy no fío, mañana sí<span>Mentiras. Fíe tranquilo.</span></p>' : '');
const vacio = (icono, titulo, texto, boton = '') => `<div class="vacio">${ic(icono)}<p><b>${titulo}</b>${texto}</p>${boton}</div>`;
const fechaHora = f => new Date(f).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' });
// La foto propia manda; la del catálogo guardada antes cede a su versión sobre blanco.
const fotoDe = p => { const c = p.codigo && K.deCodigo(p.codigo)?.foto; return K.fotoSegura(p.foto && !p.foto.startsWith('data:') && c?.startsWith('/') ? c : p.foto ?? c); };
const mini = p => {
  const f = fotoDe(p), tipo = K.tipoDe(p.nombre);
  return f ? `<img class="mini" src="${f}" alt="" loading="lazy" data-tipo="${tipo}">` : `<span class="mini" aria-hidden="true">${ic(tipo)}</span>`;
};
document.addEventListener('load', e => { if (e.target.matches?.('img.mini')) e.target.classList.add('cargada'); }, true);
document.addEventListener('error', e => { // sin internet: queda el dibujo
  if (!e.target.matches?.('img.mini')) return;
  const s = document.createElement('span');
  s.className = 'mini';
  s.ariaHidden = 'true';
  s.innerHTML = ic(e.target.dataset.tipo);
  e.target.replaceWith(s);
}, true);
const soloDueno = () => { if (!soyDueno()) throw new Error('Esto solo lo hace quien administra la tienda'); };

// ---------- recibo: un solo dibujo sirve para pantalla, PDF e impresora ----------
// El símbolo a una tinta (marca/simbolo-tinta.svg): la térmica no tiene color.
const SIMBOLO = new Path2D('M4 12L34 7L94 3L97 32L64 50L98 66L95 93L56 96L49 90L43 97L6 94ZM11 20a4 4 0 1 0 8 0a4 4 0 1 0-8 0ZM72.4 69.1L70.2 72.9L67.5 76.3L64.4 79.3L61 81.8L57.3 83.7L53.3 85L49.2 85.7L45.1 85.8L40.9 85.3L36.8 84.1L32.9 82.4L29.2 80.1L25.7 77.3L22.6 74L19.9 70.3L17.7 66.3L15.9 62L14.7 57.4L14 52.8L13.8 48.2L14.2 43.6L15.2 39.1L16.7 34.8L18.7 30.9L21.2 27.2L24.1 24.1L27.3 21.3L30.9 19.2L34.8 17.6L38.8 16.6L42.9 16.2L47.1 16.4L51.2 17.2L55.2 18.7L59.1 20.7L62.7 23.3L53.6 34.8L51.7 33.8L49.7 33.1L47.8 32.7L45.8 32.6L43.9 32.8L42.1 33.4L40.5 34.2L38.9 35.3L37.6 36.7L36.4 38.3L35.5 40.1L34.8 42.1L34.4 44.3L34.3 46.5L34.4 48.8L34.7 51.1L35.3 53.4L36.2 55.7L37.3 57.8L38.6 59.8L40.1 61.7L41.7 63.3L43.5 64.7L45.4 65.8L47.3 66.6L49.3 67.2L51.3 67.4L53.2 67.3L55 66.9L56.8 66.2L58.4 65.3L59.8 64L61 62.5L62.1 60.8L62.9 58.8L63.4 56.8Z');
function lienzo(v) {
  const ancho = db.tienda.papel === 80 ? 576 : 384;
  const lineas = L.recibo(db, v);
  const c = document.createElement('canvas');
  const x = c.getContext('2d');
  const fuente = g => g ? '400 32px "Lilita One",Impact,sans-serif' : '500 22px "Atkinson Hyperlegible Next",Verdana,sans-serif';
  const partir = (texto, max) => {
    const out = [''];
    for (const palabra of texto.split(/(?<= )/)) {
      if (x.measureText(out.at(-1) + palabra).width > max && out.at(-1)) out.push('');
      for (const letra of palabra) {
        if (x.measureText(out.at(-1) + letra).width > max) out.push('');
        out[out.length - 1] += letra;
      }
    }
    return out;
  };
  const filas = lineas.flatMap(l => {
    if (l.raya) return [l];
    x.font = fuente(l.g);
    const trozos = partir(l.t, ancho - 16 - (l.d ? x.measureText(l.d).width + 8 : 0));
    return trozos.map((t, i) => ({ ...l, t, d: i === trozos.length - 1 ? l.d : undefined }));
  });
  const altoDe = l => l.raya ? 16 : l.g ? 40 : 30;
  c.width = ancho;
  c.height = filas.reduce((s, l) => s + altoDe(l), 120);
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#000'; x.textBaseline = 'top';
  x.save(); x.translate(ancho / 2 - 40, 12); x.scale(.8, .8); x.fill(SIMBOLO, 'evenodd'); x.restore();
  let y = 108;
  for (const l of filas) {
    if (l.raya) x.fillRect(8, y + 7, ancho - 16, 2);
    else {
      x.font = fuente(l.g);
      x.textAlign = l.c ? 'center' : 'left';
      x.fillText(l.t, l.c ? ancho / 2 : 8, y);
      if (l.d) { x.textAlign = 'right'; x.fillText(l.d, ancho - 8, y); }
    }
    y += altoDe(l);
  }
  return c;
}

const SERVICIOS = [0x18f0, 0xff00, 0xffe0, 'e7810a71-73ae-499d-8c15-faa9aef0c3f2', '49535343-fe7d-4ae5-8fa9-9fafd205e455'];
let impresora; // característica BLE ya conectada
async function imprimirBluetooth(v) {
  if (!navigator.bluetooth) throw new Error('Este navegador no tiene Bluetooth: usa Imprimir');
  if (!impresora?.service.device.gatt.connected) {
    const d = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICIOS });
    const servicios = await (await d.gatt.connect()).getPrimaryServices();
    for (const s of servicios) {
      impresora = (await s.getCharacteristics()).find(c => c.properties.writeWithoutResponse || c.properties.write);
      if (impresora) break;
    }
    if (!impresora) throw new Error('Ese equipo no es una impresora compatible');
  }
  const c = lienzo(v);
  const datos = L.escpos(c.getContext('2d').getImageData(0, 0, c.width, c.height).data, c.width, c.height);
  for (let i = 0; i < datos.length; i += 100) {
    const trozo = datos.slice(i, i + 100);
    if (impresora.properties.write) await impresora.writeValueWithResponse(trozo);
    else { await impresora.writeValueWithoutResponse(trozo); await new Promise(r => setTimeout(r, 20)); }
  }
}

function pdfDe(v) {
  const c = lienzo(v);
  const jpeg = Uint8Array.from(atob(c.toDataURL('image/jpeg', .92).split(',')[1]), x => x.charCodeAt(0));
  return new File([L.pdfDeJpeg(jpeg, c.width, c.height, db.tienda.papel)], `recibo-${L.numeroDe(v)}.pdf`, { type: 'application/pdf' });
}

async function enviarWhatsApp(v) {
  const archivo = pdfDe(v);
  if (navigator.canShare?.({ files: [archivo] })) return navigator.share({ files: [archivo], title: `Recibo #${L.numeroDe(v)}` });
  const tel = L.telefonoWa(db.clientes.find(c => c.id === v.clienteId)?.telefono);
  bajar(archivo.name, archivo, archivo.type);
  open(`https://wa.me/${tel}?text=${encodeURIComponent(`Recibo #${L.numeroDe(v)} de ${db.tienda.nombre}: ${L.pesos(v.total)}`)}`, '_blank', 'noopener');
  aviso('PDF descargado: adjúntalo en el chat');
}

async function verRecibo(id, reciente = false) {
  await Promise.all(['500 22px "Atkinson Hyperlegible Next"', '400 32px "Lilita One"'].map(f => document.fonts.load(f))); // el lienzo no espera a la fuente
  const v = db.ventas.find(v => v.id === id);
  const img = lienzo(v).toDataURL();
  dialogo(reciente ? 'Venta registrada' : `Venta #${L.numeroDe(v)}`, `${v.vuelto ? `<p class="vuelto">Vuelto <strong class="num">${L.pesos(v.vuelto)}</strong></p>` : ''}
    <div class="recibo"><div class="ranura ${reciente ? 'imprime' : ''}"><div><div class="tira"><img src="${img}" alt="Recibo de la venta ${L.numeroDe(v)}, total ${L.pesos(v.total)}"></div></div></div></div>
    <div class="acciones rejilla">
      <button type="button" class="btn p" id="r-wa">WhatsApp</button><button type="button" class="btn" id="r-bt">Bluetooth</button>
      <button type="button" class="btn" id="r-imp">Imprimir</button><button type="button" class="btn" id="r-pdf">PDF</button>
      ${v.anulada || !soyDueno() ? '' : '<button type="button" class="btn peligro" id="r-anular">Anular venta</button>'}
    </div>${reciente ? `<a class="enlace" href="${raiz}ventas">Ver las ventas de hoy</a>` : ''}`);
  if (reciente) $('a', dlg).onclick = () => { diaVentas = ''; filtro = ''; };
  $('#r-bt').onclick = intentar(() => imprimirBluetooth(v));
  $('#r-imp').onclick = async () => { $('#papel').innerHTML = `<img src="${img}" alt="">`; await $('#papel img').decode(); print(); };
  $('#r-wa').onclick = intentar(() => enviarWhatsApp(v));
  $('#r-pdf').onclick = () => { const f = pdfDe(v); bajar(f.name, f, f.type); };
  const a = $('#r-anular');
  if (a) a.onclick = () => confirmar(`¿Anular la venta #${L.numeroDe(v)}?`, 'El inventario se devuelve y la deuda se quita. La venta queda marcada en el historial.', 'Anular venta',
    () => { soloDueno(); cambiar(db => L.anular(db, v.id)); });
}

// ---------- Hoy ----------
const inicioDia = () => new Date().setHours(0, 0, 0, 0);
const inicioMes = () => new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
const bajos = () => db.productos.filter(p => !p.archivado && p.stock !== null && p.stock >= 0 && p.stock <= p.minimo);
const negativos = () => db.productos.filter(p => !p.archivado && p.stock < 0);

function inicio() {
  const quien = soyDueno() ? null : yo.id;
  const hoy = L.resumen(db, inicioDia(), quien);
  const mes = L.resumen(db, inicioMes());
  const porCobrar = db.clientes.reduce((s, c) => s + Math.max(0, L.saldoDe(db, c.id)), 0);
  const gana = desde => L.ganancia(db.ventas.filter(v => v.fecha >= desde));
  const ganaHoy = gana(inicioDia()), ganaMes = gana(inicioMes());
  const sinCosto = db.productos.filter(p => !p.archivado && p.costo === undefined).length;
  const dias = L.porDia(db);
  const tope = Math.max(1, ...dias.map(d => d.total));
  const linea = (t, v, c = '') => `<p class="${c}"><span>${t}</span><b>${v}</b></p>`;
  const cifra = (t, v) => `<div><small>${t}</small><b class="num">${v}</b></div>`;
  const nombreDia = f => new Date(f).toLocaleDateString('es-CO', { weekday: 'short' }).slice(0, 3);
  const fecha = new Date().toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
  const barra = d => Math.max(3, d.total / tope * 120);
  vista.innerHTML = `${cabecera(`<small>${fecha[0].toUpperCase() + fecha.slice(1)}</small>Hola, ${esc(yo.nombre)}`)}
    <div class="dia">
      <div class="monto"><small>${quien ? 'Tus ventas de hoy' : 'Ventas de hoy'}</small><strong class="num">${L.pesos(hoy.total)}</strong>
        <small>${hoy.cantidad === 1 ? '1 venta' : hoy.cantidad + ' ventas'}${quien ? '' : ` · ${L.pesos(mes.total)} en el mes`}</small></div>
      <div class="ranura ${vista.classList.contains('entra') ? 'imprime' : ''}"><div><div class="tira">
        <b class="c">${esc(db.tienda.nombre)}</b><small class="c">Cierre parcial</small><hr>
        ${linea('Efectivo', L.pesos(hoy.por.efectivo))}${linea('Tarjeta', L.pesos(hoy.por.tarjeta))}${linea('Transferencia', L.pesos(hoy.por.transferencia))}${linea('Fiado', L.pesos(hoy.por.fiado))}
        <hr>${linea('Total', L.pesos(hoy.total), 't')}</div></div></div>
    </div>
    ${quien ? '' : `<div class="cifras">${cifra('Por cobrar', L.pesos(porCobrar))}${cifra('Abonos de hoy', L.pesos(hoy.abonos))}${estado(db) ? cifra('En la caja', L.pesos(estado(db).total)) : ''}
      ${cifra('Ganancia de hoy', L.pesos(ganaHoy.valor))}${cifra('Ganancia del mes', L.pesos(ganaMes.valor))}
      ${Object.entries(mes.iva).map(([t, v]) => cifra(`IVA ${t} % del mes`, L.pesos(v))).join('')}</div>
      ${ganaMes.sinCosto || sinCosto ? `<p class="ayuda">${ganaMes.sinCosto ? `Ventas que no entran en la ganancia por tener productos sin costo: ${ganaHoy.sinCosto} hoy, ${ganaMes.sinCosto} en el mes. ` : ''}${sinCosto ? `Productos sin costo: ${sinCosto}. Anótelo en <a href="${raiz}productos">Productos</a>.` : ''}</p>` : ''}`}
    ${tarjetaDanada()}${recordarCopia()}<div class="dos">
      ${quien ? '' : `<section><h2>Últimos 7 días</h2>${dias.some(d => d.total) ? "" : '<p class="ayuda">Todavía no hay ventas esta semana. La primera pinta la primera barra.</p>'}<ul class="dias">${dias.map(d => `<li><svg viewBox="0 0 40 120" preserveAspectRatio="none" role="img" aria-label="${L.pesos(d.total)}"><title>${L.pesos(d.total)}</title>
        <rect y="${120 - barra(d)}" width="40" height="${barra(d)}" rx="6"/></svg>${nombreDia(d.fecha)}</li>`).join('')}</ul></section>`}
      <section><h2>Se está acabando</h2>${bajos().length ? `<ul class="lista">${bajos().map(p => `<li><span class="crece"><b>${esc(p.nombre)}</b></span><span class="alerta">Quedan ${L.existencias(p)}</span></li>`).join('')}</ul>`
        : vacio('productos', 'Nada por reponer', 'Aquí verás lo que esté por agotarse.')}</section>
      ${negativos().length ? `<section><h2>Existencias por revisar</h2><p class="ayuda">Se vendió más de lo anotado. Cuente lo que hay y corríjalo en Productos.</p>
        <ul class="lista">${negativos().map(p => `<li><span class="crece"><b>${esc(p.nombre)}</b></span><span class="alerta">${L.existencias(p)}</span></li>`).join('')}</ul></section>` : ''}
    </div>${sePuedeInstalar() ? `<div class="carta instala"><span class="crece"><b>Llévala en tu pantalla de inicio</b><small>Abre más rápido y funciona sin internet.</small></span><button class="btn p" id="instalar">Instalar app</button></div>` : ''}`;
  clic('#instalar', instalar);
}

// ---------- instalar como app ----------
let invitacion; // la da el navegador cuando la app se puede instalar
const esIphone = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const sePuedeInstalar = () => !esDemo && !matchMedia('(display-mode: standalone)').matches && !navigator.standalone && Boolean(invitacion || esIphone);
async function instalar() {
  if (!invitacion) return void dialogo('Instalar en el iPhone', '<ol class="pasos-ios"><li>Abre esta página en Safari.</li><li>Toca Compartir, el cuadro con la flecha hacia arriba.</li><li>Elige «Agregar a inicio» y confirma.</li></ol>');
  await invitacion.prompt();
  invitacion = null; // cada invitación sirve una vez
  pintar();
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); invitacion = e; if (yo && !dlg.open && pantallaDe() === 'inicio') pintar(); });
addEventListener('appinstalled', () => { invitacion = null; if (yo && !dlg.open) pintar(); });

// ---------- Vender ----------
let abiertas = [{ n: 1, items: [] }];
let cual = 0;
if (!esDemo) {
  try {
    const g = JSON.parse(localStorage.getItem(ABIERTAS));
    if (g?.abiertas.length && g.abiertas.every(c => Number.isInteger(c.n) && Array.isArray(c.items))) { abiertas = g.abiertas; cual = abiertas[g.cual] ? g.cual : 0; }
  } catch { localStorage.removeItem(ABIERTAS); }
}
const carrito = () => abiertas[cual].items;
const guardarAbiertas = () => { if (!esDemo) localStorage.setItem(ABIERTAS, JSON.stringify({ abiertas, cual })); };
function quitarCuenta() {
  abiertas.splice(cual, 1);
  if (!abiertas.length) abiertas.push({ n: 1, items: [] });
  cual = Math.min(cual, abiertas.length - 1);
  guardarAbiertas();
}
const producto = id => db.productos.find(p => p.id === id);
const llevados = id => carrito().reduce((s, i) => s + (i.id === id ? i.cant : 0), 0);
const falta = id => { const p = producto(id); return Boolean(p) && p.stock !== null && llevados(id) > p.stock; };
const quedan = p => `Quedan ${L.existencias(p, Math.max(0, p.stock))}`;
function avisarFalta(id) {
  if (!falta(id)) return false;
  aviso(`Ojo: ${producto(id).nombre}. ${quedan(producto(id))} y la cuenta lleva más.`);
  return true;
}
// Suma a la cuenta. Devuelve true si avisó que no alcanza.
function meter(nuevo) {
  const i = carrito().find(i => i.id === nuevo.id && Boolean(i.peso) === Boolean(nuevo.peso));
  if (!i) carrito().push(nuevo);
  else {
    if (i.valor !== undefined || nuevo.valor !== undefined) i.valor = L.valorDe(i) + L.valorDe(nuevo);
    i.cant += nuevo.cant;
  }
  guardarAbiertas();
  if ($('#cuenta')) pintarCarrito();
  return avisarFalta(nuevo.id);
}
function agregar(p) {
  if (p.peso) return void pedirPeso(p);
  const { id, nombre, precio, iva } = p;
  return meter({ id, nombre, precio, iva, cant: 1 });
}
// linea: la que se está corrigiendo; sin ella se suma a la cuenta.
function pedirPeso(p, linea) {
  const form = dialogo(p.nombre, `<div class="campos"><p class="ayuda">${L.pesos(p.precio)} el kilo</p>
    <label>Se pide en<select name="modo"><option value="g">Gramos</option><option value="lb">Libras (500 g)</option><option value="kg">Kilos</option><option value="plata">Plata ($)</option></select></label>
    <label>Cuánto<input name="cuanto" type="number" inputmode="decimal" min="0" step="any" required value="${linea?.cant ?? ''}"></label>
    <p class="vuelto" role="status"><span id="sale-rotulo">Vale</span> <strong class="num" id="sale-valor"></strong></p></div>`, d => {
    const cant = L.gramos(d.modo, Number(d.cuanto), p.precio);
    const item = { id: p.id, nombre: p.nombre, precio: p.precio, iva: p.iva, peso: true, cant, ...(d.modo === 'plata' && { valor: Math.round(Number(d.cuanto)) }) };
    if (!linea) return () => meter(item);
    delete linea.valor;
    Object.assign(linea, item);
    guardarAbiertas();
    return () => avisarFalta(p.id);
  }, { boton: linea ? 'Cambiar' : 'Agregar' });
  form.oninput = () => {
    const { modo, cuanto } = form.elements;
    let g = 0;
    try { g = L.gramos(modo.value, Number(cuanto.value), p.precio); } catch { /* todavía sin valor */ }
    const plata = modo.value === 'plata';
    $('#sale-rotulo').textContent = plata ? 'Pese' : 'Vale';
    $('#sale-valor').textContent = !g ? '' : plata ? L.cantidadDe({ peso: true, cant: g }) : L.pesos(L.valorDe({ peso: true, cant: g, precio: p.precio }));
  };
  form.oninput();
  form.elements.cuanto.focus();
}
function pedirCantidad(linea) {
  if (linea.peso) return pedirPeso(producto(linea.id) || linea, linea);
  const form = dialogo(linea.nombre, `<label>Cantidad<input name="cant" type="number" inputmode="numeric" min="1" max="99999" step="1" required value="${linea.cant}"></label>`, d => {
    linea.cant = Number(d.cant);
    guardarAbiertas();
    return () => avisarFalta(linea.id);
  }, { boton: 'Listo' });
  form.elements.cant.select();
}
// Algo que no está en el inventario: no mueve existencias.
function cobrarValor() {
  const form = dialogo('Cobrar un valor', `<div class="campos"><label>Nombre (opcional)<input name="nombre" maxlength="60" placeholder="Varios" autocomplete="off"></label>
    <label>Precio<input name="precio" type="number" inputmode="numeric" min="1" step="1" required></label></div>`, d => {
    // shortcut: sin IVA; poner la tasa aquí si una tienda responsable de IVA lo pide
    meter({ id: nuevoId(), nombre: d.nombre.trim() || 'Varios', precio: Number(d.precio), iva: 0, cant: 1 });
  }, { boton: 'Agregar' });
  form.elements.precio.focus();
}
function marcarTeclas() {
  $$('#lista [data-id]').forEach(b => {
    const i = carrito().find(i => i.id === b.dataset.id);
    $('.llevan', b).textContent = i ? `Lleva ${L.cantidadDe(i)}` : '';
    if (i) b.dataset.n = L.cantidadDe(i); else delete b.dataset.n;
  });
}
const conCodigo = codigo => db.productos.find(p => p.codigo && L.codigoLimpio(p.codigo) === L.codigoLimpio(codigo));
function porCodigo(codigo) {
  const p = conCodigo(codigo);
  if (p?.archivado) aviso(`${p.nombre} está archivado: actívelo en Productos`);
  else if (p) { if (agregar(p) === false) aviso(`${p.nombre} agregado`); }
  else if (soyDueno()) return proponer(codigo, agregar);
  else aviso('Ese código no está creado: pídelo a quien administra');
}
function pintarCarrito() {
  const items = carrito();
  for (const c of abiertas) L.alPrecio(c.items, db.productos);
  $('#fichas').innerHTML = `${abiertas.map((c, k) => `<button class="btn" data-cual="${k}" aria-pressed="${k === cual}">Cuenta ${c.n}${c.items.length ? `<small class="num">${L.pesos(L.totalDe(c.items))}</small>` : ''}</button>`).join('')}<button class="btn" id="otra" aria-label="Abrir otra cuenta">${ic('mas')}</button>`;
  clic('[data-cual]', b => { cual = Number(b.dataset.cual); guardarAbiertas(); pintarCarrito(); });
  clic('#otra', () => {
    let n = 1;
    while (abiertas.some(c => c.n === n)) n++;
    cual = abiertas.push({ n, items: [] }) - 1;
    guardarAbiertas();
    pintarCarrito();
  });
  const numero = (i, k) => `<button class="cant num" data-cant="${k}" aria-label="Cambiar cantidad de ${esc(i.nombre)}: ${L.cantidadDe(i)}">${L.cantidadDe(i)}</button>`;
  const paso = (i, k, d, signo, rotulo) => `<button data-k="${k}" data-d="${d}" aria-label="${rotulo} ${esc(i.nombre)}">${signo}</button>`;
  $('#cuenta').innerHTML = items.map((i, k) => `<li><span class="crece"><b>${esc(i.nombre)}</b><small class="num">${L.pesos(L.valorDe(i))}${i.peso ? ` · ${L.pesos(i.precio)}/kg` : ''}</small>
    ${i.antes !== undefined ? `<small class="alerta">Cambió el precio: antes ${L.pesos(i.antes)}</small>` : i.cambio ? '<small class="alerta">Cambió en Productos</small>' : ''}
    ${falta(i.id) ? `<small class="alerta">${quedan(producto(i.id))}</small>` : ''}</span>
    <span class="pasos">${i.peso ? paso(i, k, 0, '×', 'Quitar') + numero(i, k)
      : paso(i, k, -1, '−', 'Quitar uno de') + numero(i, k) + paso(i, k, 1, '+', 'Sumar uno de')}</span></li>`).join('') || '<li class="nada">Toca un producto o lee su código.</li>';
  clic('#cuenta [data-d]', b => {
    const i = items[b.dataset.k], d = Number(b.dataset.d);
    i.cant += d;
    if (!d || !i.cant) items.splice(b.dataset.k, 1);
    guardarAbiertas();
    pintarCarrito();
    if (d > 0) avisarFalta(i.id);
  });
  clic('#cuenta [data-cant]', b => pedirCantidad(items[b.dataset.cant]));
  marcarTeclas();
  $('#cual').textContent = `Cuenta ${abiertas[cual].n}`;
  $('#descartar').hidden = !items.length && abiertas.length === 1;
  clic('#descartar', () => {
    if (items.length) return confirmar(`¿Descartar la cuenta ${abiertas[cual].n}?`, 'Se quitan sus productos sin registrar la venta.', 'Descartar', quitarCuenta);
    quitarCuenta();
    pintarCarrito();
  });
  const total = L.pesos(L.totalDe(items));
  $('#suma').textContent = total;
  $('#cobrar').textContent = 'Cobrar';
  $('#cobrar').disabled = !items.length;
  const cuantos = items.reduce((s, i) => s + (i.peso ? 1 : i.cant), 0), cartel = $('.total');
  $('#cuantos').textContent = !cuantos ? 'Toque un cartel' : cuantos === 1 ? '1 producto' : `${cuantos} productos`;
  cartel.style.setProperty('--crece', Math.min(cuantos, 8));
  if (Number(cartel.dataset.n ?? cuantos) !== cuantos) { cartel.classList.remove('pega'); void cartel.offsetWidth; cartel.classList.add('pega'); }
  cartel.dataset.n = cuantos;
}

function vender() {
  vista.innerHTML = `${cabecera('Vender')}<div class="venta"><section>
      <div class="fichas" id="fichas" role="group" aria-label="Cuentas abiertas"></div>
      ${barra}
      <button class="btn" id="suelto">Cobrar un valor</button>
      <div class="teclas" id="lista"></div><div id="catalogo"></div></section>
    <section class="cuenta"><div class="cab"><h2 class="crece" id="cual"></h2><button class="enlace" id="descartar">Descartar</button></div><ul id="cuenta"></ul>
      <div class="total cartel c2"><p class="suma"><span id="cuantos"></span><strong class="num" id="suma"></strong></p>
      <button class="btn p grande" id="cobrar"></button></div></section></div>`;
  usarBarra((hallados, q) => {
    $('#lista').innerHTML = L.ordenVenta(db, hallados.filter(p => !p.archivado)).slice(0, 48).map(p => `<button data-id="${esc(p.id)}">${mini(p)}<b>${esc(p.nombre)}</b><span class="num">${L.pesos(p.precio)}${p.peso ? ' / kg' : ''}</span><em class="llevan"></em></button>`).join('')
      || (soyDueno() ? '' : `<p class="ayuda">${q ? 'Ningún producto coincide.' : 'Los productos los crea quien administra.'}</p>`);
    clic('#lista button', b => agregar(producto(b.dataset.id)));
    marcarTeclas();
    pintarCatalogo(q, agregar);
  }, porCodigo);
  $('#cobrar').onclick = () => alDiaAntesDe(cobrar);
  $('#suelto').onclick = cobrarValor;
  pintarCarrito();
}

// ---------- catálogo: lo que ya viene registrado y lo que registran otras tiendas ----------
function pintarCatalogo(q, despues) {
  if (!soyDueno()) return; // poner precios es de quien administra
  const mios = new Set(db.productos.map(p => L.codigoLimpio(p.codigo)));
  const hay = K.buscar(q, 24, mios);
  $('#catalogo').innerHTML = hay.length ? `<section><h2>Del catálogo</h2><p class="ayuda">${K.cuantos().toLocaleString('es-CO')} productos de Latinoamérica con su código. Toca uno y ponle tu precio.</p>
    <div class="teclas">${hay.map(p => `<button data-codigo="${esc(p.codigo)}">${mini(p)}<b>${esc(p.nombre)}</b><small>Poner precio</small></button>`).join('')}</div>
    <p><small>Datos de <a href="https://world.openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a> y sus proyectos hermanos, con licencia ODbL. Las fotos son de tiendas en línea: <a href="/#creditos" target="_blank">créditos</a>.</small></p></section>`
    : q && !$('#lista [data-id]') ? '<p class="ayuda">Tampoco está en el catálogo. Escanea su código o créalo en Productos.</p>' : '';
  clic('#catalogo button', b => proponer(b.dataset.codigo, despues));
}
const registrable = c => /^\d{8,14}$/.test(c);
// Código que esta tienda no tiene: se ofrece lo del catálogo y lo que registraron otras tiendas.
async function proponer(codigo, despues) {
  if (dlg.open) return;
  await K.cargar();
  const limpio = L.codigoLimpio(codigo);
  const base = K.deCodigo(limpio);
  const otros = nube && registrable(limpio) && navigator.onLine
    ? await Promise.race([N.registrados(nube.uid, limpio).catch(() => []), new Promise(ok => setTimeout(ok, 2500, []))]) : [];
  if (dlg.open || !yo) return;
  if (!otros.length) return editarProducto(base ? { ...base, codigo, listo: true } : { codigo }, despues);
  const opciones = [...(base ? [{ ...base, de: 'Del catálogo' }] : []), ...otros.map(o => ({ ...o, de: `Registrado por ${o.uid === nube.uid ? 'tu tienda' : o.quien}` }))];
  dialogo('¿Es uno de estos?', `<p class="ayuda">Este código (${esc(codigo)}) ya lo registraron otras tiendas. Elige el tuyo o créalo aparte.</p>
    <ul class="lista">${opciones.map((o, k) => `<li><button type="button" class="fila" data-o="${k}">${mini(o)}<span class="crece"><b>${esc(o.nombre)}</b><small>${esc(o.de)}</small></span>${ic('sigue')}</button></li>`).join('')}</ul>
    <button type="button" class="btn" id="otro-p">${ic('mas')}Es otro producto: crearlo</button>`);
  clic('[data-o]', b => { const { nombre, foto } = opciones[b.dataset.o]; editarProducto({ codigo, nombre, foto, listo: true }, despues); }, dlg);
  clic('#otro-p', () => editarProducto({ codigo, foto: '' }, despues), dlg);
}
// Publica lo que quedó en espera. Cada tienda tiene una sola entrada por código.
async function publicar() {
  const enEspera = () => JSON.parse(localStorage.getItem(COMPARTIR) || '[]');
  for (const p of enEspera()) {
    if (!nube) return;
    await N.compartir(nube.uid, p);
    localStorage.setItem(COMPARTIR, JSON.stringify(enEspera().filter(x => JSON.stringify(x) !== JSON.stringify(p))));
  }
}
// Foto propia: cuadrada y liviana, porque viaja con los datos de la tienda.
const FOTOS_PROPIAS = 100; // shortcut: 100 fotos tomadas por la tienda (~900 KB); para más, guardarlas aparte en la nube
async function achicar(archivo) {
  const img = await createImageBitmap(archivo).catch(() => { throw new Error('Esa imagen no se puede abrir'); });
  const lado = Math.min(img.width, img.height);
  const c = document.createElement('canvas');
  c.width = c.height = 200;
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, 200, 200);
  x.drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, 200, 200);
  for (let q = .75; ; q -= .15) {
    const u = c.toDataURL('image/jpeg', q);
    if (u.length < 9000 || q < .3) return u;
  }
}

// ---------- buscador y escáner: los comparten Vender y Productos ----------
const barra = `<div class="barra"><div class="busca">${ic('buscar')}<input id="buscar" type="search" placeholder="Buscar o leer código" aria-label="Buscar o leer código" autocomplete="off"></div>
  <button class="btn" id="camara" aria-label="Escanear con la cámara">${ic('camara')}<span>Escanear</span></button></div><div id="escaner"></div>`;
let alLeer;
function usarBarra(listar, leido) {
  const buscar = $('#buscar');
  alLeer = leido;
  buscar.oninput = () => {
    const q = buscar.value.trim();
    const palabras = K.llano(q).split(/\s+/);
    listar(db.productos.filter(p => { const t = K.llano(p.nombre) + ' ' + p.codigo; return palabras.every(x => t.includes(x)); }), q);
  };
  if (!K.cuantos()) K.cargar().then(() => { if (K.cuantos() && buscar.isConnected) buscar.oninput(); });
  // Código escrito a mano y Enter; las ráfagas del lector las recoge la captura global.
  buscar.onkeydown = e => {
    const c = buscar.value.trim();
    if (e.key !== 'Enter' || !c || !(conCodigo(c) || /^\d{6,}$/.test(c))) return;
    e.preventDefault(); // el formulario que se abre no debe recibir este Enter
    buscar.value = '';
    buscar.oninput();
    leido(c);
  };
  clic('#camara', () => escaner.isConnected ? pararCamara() : escanear());
  buscar.oninput();
}

// Un lector USB o Bluetooth es un teclado muy rápido: se atiende esté donde esté el foco.
const rafaga = L.rafaga();
addEventListener('keydown', e => {
  if (bloqueado || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  const c = rafaga(e.key, e.timeStamp);
  if (!c || !yo || !(conCodigo(c) || /^\d{6,}$/.test(c))) return;
  if (dlg.open) return e.preventDefault(); // su Enter no debe guardar ni tocar nada
  if (!['vender', 'productos'].includes(pantallaDe() || casa())) return;
  e.preventDefault(); // tampoco activa el botón que tenga el foco
  e.stopPropagation();
  const campo = e.target;
  if (campo.matches?.('input') && campo.value.endsWith(c)) {
    campo.value = campo.value.slice(0, -c.length);
    campo.dispatchEvent(new Event('input', { bubbles: true }));
  }
  alLeer(c);
}, true);

const escaner = document.createElement('div'); // uno solo: sobrevive a los repintados
escaner.className = 'escaner';
escaner.innerHTML = `<div class="mira"><video playsinline muted></video></div>
  <div class="barra"><label class="crece">Cámara<select></select></label><button class="btn">Cerrar</button></div>`;
const video = $('video', escaner);
const elegir = $('select', escaner);
$('button', escaner).onclick = () => pararCamara();
elegir.onchange = intentar(() => { localStorage.setItem(CAMARA, elegir.value); return escanear(); });
let turno = 0; // cambia al parar: lo que siga en marcha de la cámara anterior se descarta
const soltar = flujo => flujo?.getTracks().forEach(t => t.stop());
function pararCamara() {
  turno++;
  soltar(video.srcObject);
  video.srcObject = null;
  escaner.remove();
}
function ponerEscaner() {
  $('#escaner').append(escaner);
  if (video.srcObject) video.play().catch(() => {}); // moverlo lo pausa
}
async function escanear() {
  pararCamara();
  const mio = turno;
  ponerEscaner();
  try {
    const flujo = await C.abrirCamara(localStorage.getItem(CAMARA));
    if (mio !== turno) return soltar(flujo);
    video.srcObject = flujo;
    const [pista] = flujo.getVideoTracks();
    pista.onended = () => { if (mio === turno) { pararCamara(); aviso('La cámara se desconectó'); } };
    await video.play().catch(() => {});
    const hay = await C.camaras(); // los nombres solo se ven después de dar el permiso
    const usada = pista.getSettings().deviceId;
    elegir.innerHTML = hay.map((c, i) => `<option value="${esc(c.deviceId)}" ${c.deviceId === usada ? 'selected' : ''}>${esc(C.nombreCamara(c.label, i))}</option>`).join('');
    const leer = await C.prepararLector();
    if (mio === turno) vigilar(leer, mio);
  } catch (e) {
    if (mio !== turno) return;
    pararCamara();
    throw e;
  }
}
async function vigilar(leer, mio) {
  let ultimo = '';
  let visto = 0;
  while (mio === turno) {
    const codigo = dlg.open ? '' : L.codigoLimpio(await leer(video).catch(() => '') || '');
    if (mio !== turno) return;
    if (dlg.open) visto = Date.now(); // al cerrar el formulario, el código que sigue delante no lo abre otra vez
    else if (codigo) {
      const nuevo = codigo !== ultimo || Date.now() - visto > 1500; // el mismo código no se suma dos veces seguidas
      if (nuevo) tocar(); // pasar productos por la cámara también es usar la app
      ultimo = codigo;
      visto = Date.now();
      if (nuevo) { navigator.vibrate?.(60); alLeer(codigo); }
    }
    await new Promise(r => setTimeout(r, 120));
  }
}

// ---------- cobrar ----------
const rotuloPieza = p => p === '1000b' ? 'Billete de $1.000' : p === '1000' ? 'Moneda de $1.000' : L.pesos(parseInt(p));
const enPiezas = x => PIEZAS.filter(p => x[p]).map(p => `${x[p]} × ${rotuloPieza(p)}`).join(', ');
function cobrar() {
  const items = carrito();
  L.alPrecio(items, db.productos);
  const total = L.totalDe(items);
  const cortos = [...new Set(items.map(i => i.id))].filter(falta).map(id => `${producto(id).nombre} (${quedan(producto(id)).toLowerCase()}, lleva ${L.cantidadDe({ peso: producto(id).peso, cant: llevados(id) })})`);
  const numero = (n, v, rotulo) => `<label>${rotulo}<input name="${n}" type="number" inputmode="numeric" min="0" step="1" value="${v}"></label>`;
  const pieza = p => `<button type="button" class="btn num" data-b="${p}" aria-label="Sumar ${rotuloPieza(p)}">${L.pesos(parseInt(p))}<b></b></button>`;
  let entra = {}; // billetes que entrega el cliente; vacío = solo se escribió el valor
  let sale = null;
  const form = dialogo(`Cobrar ${L.pesos(total)}`, `
    ${cortos.length ? `<p class="ayuda alerta" role="alert">No alcanzan las existencias: ${esc(cortos.join('; '))}. Puede vender igual y revisar después.</p>` : ''}
    <fieldset class="metodos" aria-label="Forma de pago">${[...L.METODOS, 'mixto'].map((m, i) => `<label><input type="radio" name="metodo" value="${m}" ${i ? '' : 'checked'}>${ic(m)}${m}</label>`).join('')}</fieldset>
    <div class="campos" data-para="efectivo">${numero('recibido', total, 'Recibido')}
      <div class="billetes"><button type="button" class="btn" id="exacto">Exacto</button>${BILLETES.map(pieza).join('')}</div>
      <div class="billetes monedas" role="group" aria-label="Monedas"><small>Monedas</small>${MONEDAS.map(pieza).join('')}</div>
      <p class="vuelto">Vuelto <strong class="num" id="vuelto"></strong></p><p class="ayuda" id="entrega"></p></div>
    <div class="par" data-para="mixto">${L.METODOS.map(m => numero(m, 0, m[0].toUpperCase() + m.slice(1))).join('')}</div>
    <div class="campos" data-para="transferencia mixto" id="llegan"></div>
    <div class="campos" data-para="fiado mixto"><label>Cliente<select name="cliente"><option value="">Elige un cliente</option>${db.clientes.map(c => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('')}</select></label>
      <details id="nuevo-cliente"><summary>Cliente nuevo</summary><div class="campos"><label>Nombre<input id="nc-nombre" maxlength="60" autocomplete="off"></label>
        <label>Celular<input id="nc-telefono" type="tel" maxlength="20" autocomplete="off"></label><button type="button" class="btn" id="nc-crear">Crear y elegir</button></div></details></div>`,
  d => {
    const pago = Object.fromEntries(L.METODOS.map(m => [m, d.metodo === 'mixto' ? Number(d[m]) : 0]));
    if (d.metodo !== 'mixto') pago[d.metodo] = d.metodo === 'efectivo' ? Number(d.recibido) : total;
    const cliente = ['fiado', 'mixto'].includes(d.metodo) ? d.cliente || null : null;
    const { llego, sinConfirmar } = confirmarPago(pago.transferencia, d);
    const piezas = d.metodo === 'efectivo' && sale && sumar(entra) ? { entra, sale } : undefined;
    const venta = cambiar(db => L.vender(db, items, pago, cliente, Date.now(), { id: yo.id, nombre: yo.nombre }, { piezas, aviso: llego, sinConfirmar, id: nuevoId(), equipo: nube?.equipo || undefined }));
    quitarCuenta();
    return () => verRecibo(venta.id, true);
  }, { boton: 'Registrar venta' });
  const ver = () => {
    const m = form.elements.metodo.value;
    $$('[data-para]', form).forEach(el => el.hidden = !el.dataset.para.split(' ').includes(m));
    const vuelto = Math.max(0, Number(form.elements.recibido.value) - total);
    $('#vuelto').textContent = L.pesos(vuelto);
    $$('[data-b] b', form).forEach(b => { const n = entra[b.parentNode.dataset.b]; b.textContent = n ? `×${n}` : ''; });
    const abierta = estado(db);
    const hay = abierta && Object.fromEntries(PIEZAS.map(p => [p, (abierta.piezas[p] || 0) + (entra[p] || 0)]));
    const exacto = hay && darVuelto(vuelto, hay);
    sale = exacto || darVuelto(vuelto);
    $('#entrega').textContent = !vuelto || !sale ? '' : `Entrega ${enPiezas(sale)}.${hay && !exacto ? ' Revisa: en la caja no figuran esos billetes.' : ''}`;
    pintarTransferencias();
  };
  form.oninput = e => { if (e.target.name === 'recibido') entra = {}; ver(); };
  clic('#exacto', () => { entra = {}; form.elements.recibido.value = total; ver(); }, form);
  clic('[data-b]', b => { entra[b.dataset.b] = (entra[b.dataset.b] || 0) + 1; form.elements.recibido.value = sumar(entra); ver(); }, form);
  form.dataset.total = total;
  // El cliente se crea aquí mismo: lo ya escrito en el cobro no se pierde.
  const crear = () => {
    const nombre = $('#nc-nombre').value.trim();
    $('.error', form).textContent = nombre ? '' : 'Escriba el nombre del cliente';
    if (!nombre) return $('#nc-nombre').focus();
    const c = { id: nuevoId(), nombre, telefono: $('#nc-telefono').value.trim() };
    cambiar(db => db.clientes.push(c));
    form.elements.cliente.add(new Option(c.nombre, c.id, true, true));
    $('#nuevo-cliente').open = false;
    $('#nc-nombre').value = $('#nc-telefono').value = '';
    aviso(`${c.nombre} creado`);
    form.elements.cliente.focus();
  };
  $('#nc-crear').onclick = intentar(crear);
  // Enter en esos campos crea el cliente; no registra la venta
  $('#nuevo-cliente').onkeydown = e => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); intentar(crear)(); } };
  pintarTransferencias();
  ver();
}

// ---------- transferencias: avisos que el banco manda al correo de quien administra ----------
const VOZ = 'checkout-voz';
// ultima: la última revisión completa. desde: desde cuándo pedir. vuelta: cambia al reconfigurar.
const vigia = { ultima: 0, intento: 0, error: '', falta: false, sobra: false, fallos: 0, desde: 0, vuelta: 0 };
let memoria = []; // lo leído en esta sesión: vuelve a la tienda aunque se reemplacen sus datos
let revisando = false;
let relojVigia;
let latido = { visto: null, puesto: 0 }; // modo «en este equipo»: hora de la última revisión compartida
const leidos = new Map(); // id → pago o null, para no pedir dos veces el mismo correo
const anunciados = new Set();
if (esDemo) Object.assign(db, { avisos: { bancos: ['nequi', 'bancolombia'], otros: [] }, pagos: PG.unir(db.pagos, PG.ejemplos(Date.now())).lista });
const conBancos = () => Boolean(db.avisos && db.avisos.bancos.length + db.avisos.otros.length);
const conLector = () => Boolean(db.avisos?.lector) && conPorteria();
// Los pagos se ven con la red aprobada; quien administra los ve siempre.
const veoPagos = () => !conPorteria() || soyDueno() || pase()?.red === true;
const dbVista = () => veoPagos() ? db : { ...db, pagos: [] };
const hayAvisos = () => esDemo || conLector() || Boolean(nube && conBancos());
const puedeConectar = () => !esDemo && nube && soyDueno() && nube.rol !== 'miembro' && !conLector() && !N.leeCorreo();
const botonReconectar = () => puedeConectar() ? `<button type="button" class="btn p grande" data-reconectar>${yaConecto ? 'Reconectar' : 'Conectar'} mi correo</button>` : '';
let yaConecto = false;
const horaDe = f => new Date(f).toLocaleTimeString('es-CO', { timeStyle: 'short' });
const hace = () => vigia.ultima ? `revisado hace ${Math.max(0, Math.round((Date.now() - vigia.ultima) / 1000))} s` : 'sin revisar todavía';
const miraAhora = () => navigator.onLine && PG.atento(vigia);
const porQueNo = () => !navigator.onLine ? 'Sin internet.' : vigia.error || (vigia.falta ? 'Poniéndose al día.' : !conLector() && !N.leeCorreo() ? 'Ningún equipo está leyendo el correo.' : '');
// Cambia el contenido solo si cambió: así no se pierden el foco ni lo que se está eligiendo.
const puesto = new WeakMap();
function poner(el, html) { if (el && puesto.get(el) !== html) { el.innerHTML = html; puesto.set(el, html); } }
const decirEn = (el, texto, mal = false) => { if (!el) return; if (el.textContent !== texto) el.textContent = texto; el.classList.toggle('alerta', mal); };
// La respuesta sobre un comprobante lleva la forma del veredicto, además de sus palabras.
function sentenciar(el, v, texto, mal) {
  decirEn(el, texto);
  const forma = !v ? (mal ? 'todavia' : '') : v.tipo === 'llego' ? (mal ? 'todavia' : 'llego') : { 'no-llega': 'todavia', 'sin-vigilar': 'sin-vigilar' }[v.tipo] || 'usado';
  for (const f of ['llego', 'todavia', 'usado', 'sin-vigilar']) el.classList.toggle(f, f === forma && Boolean(texto));
  el.classList.toggle('veredicto', Boolean(forma && texto));
}

function sonar() {
  try {
    const a = new AudioContext();
    for (const [tono, cuando] of [[880, 0], [1320, .16]]) {
      const o = a.createOscillator();
      const g = a.createGain();
      o.frequency.value = tono;
      g.gain.setValueAtTime(.25, a.currentTime + cuando);
      g.gain.exponentialRampToValueAtTime(.001, a.currentTime + cuando + .35);
      o.connect(g).connect(a.destination);
      o.start(a.currentTime + cuando);
      o.stop(a.currentTime + cuando + .4);
    }
    setTimeout(() => a.close(), 1000);
  } catch { /* sin sonido queda el anuncio */ }
}
const cinta = document.createElement('div');
cinta.id = 'llego';
cinta.setAttribute('role', 'status');
$('.cuerpo').prepend(cinta);
function anunciar(p) {
  cinta.innerHTML = `<span class="crece"><b>Llegaron ${L.pesos(p.monto)}${p.quien ? ' de ' + esc(p.quien) : ''}</b><small>${esc(p.banco)} · ${horaDe(p.fecha)}</small>${p.duda ? '<small class="alerta">Aviso reenviado: confírmelo en el banco</small>' : ''}</span>
    <a class="btn" href="${raiz}pagos">Ver pagos</a><button type="button" class="btn" aria-label="Cerrar el anuncio">${ic('equis')}</button>`;
  $('button', cinta).onclick = () => cinta.textContent = '';
  $('a', cinta).addEventListener('click', () => cinta.textContent = '');
  if (p.duda) return;
  sonar();
  if (localStorage.getItem(VOZ) !== 'no' && window.speechSynthesis) speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(`Llegaron ${p.monto} pesos${p.quien ? ' de ' + p.quien : ''}`), { lang: 'es-CO' }));
}
function recibir(lista) {
  if (nube?.fuera || bloqueado) return; // quitado: no se vuelve a escribir nada de la tienda
  const llegados = lista.map(PG.limpio).filter(Boolean);
  const { lista: pagos, nuevos } = PG.unir(db.pagos, llegados);
  if (nuevos.length) {
    // Sin marcar para subir: cada equipo los recibe solo, y subirlos haría chocar a dos equipos. Viajan con el próximo cambio.
    db.pagos = pagos;
    guardar();
  }
  const usado = PG.usos(db);
  for (const p of llegados.sort((a, b) => a.fecha - b.fecha)) {
    if (anunciados.has(p.id)) continue;
    anunciados.add(p.id);
    if (Date.now() - p.fecha < 300000 && !usado(p)) anunciar(p);
  }
}
// Este equipo lee el correo con el permiso de una hora y comparte lo de hoy con los demás.
async function leerCorreo(desde) {
  const bancos = T.bancosDe(db.avisos);
  const revisado = Date.now();
  const { messages = [], nextPageToken } = await N.gmail(`messages?maxResults=100&q=${encodeURIComponent(T.consulta(bancos, desde))}`);
  for (const { id } of messages) {
    if (!leidos.has(id)) leidos.set(id, T.transferenciaDe(await N.gmail(`messages/${encodeURIComponent(id)}?format=full`), bancos, nube.correo, db.avisos.cuenta));
  }
  return { pagos: messages.map(m => leidos.get(m.id)).filter(Boolean), falta: Boolean(nextPageToken), sobra: Boolean(nextPageToken), revisado };
}
const juntar = lista => memoria = PG.unir(memoria, lista.map(PG.limpio).filter(Boolean)).lista;
async function leerPagos() {
  if (esDemo) return { pagos: [], ultima: Date.now() };
  if (!navigator.onLine) throw new Error('Sin internet.');
  const desde = Math.max(vigia.desde, inicioDia() - 864e5);
  const pedirPagos = async () => {
    if (!conPorteria()) throw new Error('Ningún equipo está leyendo el correo.');
    if (!pase()) await mirarEstado();
    if (!pase()) throw new Error('Falta confirmar su PIN en línea.');
    const r = await portero('pagos', { desde, firma: LE.firmaDe(db.avisos) });
    ponerPase({ red: r.red, pendientes: r.pendientes });
    if (!r.red) throw new Error('Esta red no está aprobada: puede vender, pero los pagos se ven cuando quien administra la apruebe.');
    return r;
  };
  if (conLector()) {
    const r = await pedirPagos();
    if (r.compartido) throw new Error('El lector no está conectado: quien administra debe configurarlo en Ajustes.');
    return { ...r, pagos: juntar(r.pagos), ultima: Date.now() };
  }
  if (N.leeCorreo()) {
    const r = await leerCorreo(desde);
    const pagos = juntar(r.pagos);
    const ultima = Date.now();
    // Con la lista incompleta no cambia la hora compartida: los demás equipos no deben creer que se está al día.
    if (conPorteria() && pase() && (ultima - latido.puesto > 15000 || pagos.some(p => !anunciados.has(p.id)))) {
      const hora = r.falta ? latido.puesto : ultima;
      await portero('compartir', { hoy: { revisado: hora, lista: pagos.slice(-60), ...((r.sobra || pagos.length > 60) && { sobra: true }) } }).then(() => latido.puesto = hora, () => {});
    }
    return { ...r, pagos, ultima };
  }
  const { compartido: a = {} } = await pedirPagos();
  // Los relojes de dos equipos no coinciden: vale que la hora compartida haya cambiado desde la vuelta anterior.
  const cambio = latido.visto !== null && a.revisado !== latido.visto;
  latido.visto = a.revisado || 0;
  return { pagos: juntar(a.lista || []), ultima: cambio ? Date.now() : vigia.ultima, sobra: a.sobra === true };
}
const cobrando = () => dlg.open && Number($('#llegan')?.dataset.monto) > 0;
const cadencia = () => cobrando() || pantallaDe() === 'pagos' ? 6000 : 30000;
// Una revisión a la vez; con la app oculta, ninguna; tras un fallo, cada vez más despacio.
function programar() {
  clearTimeout(relojVigia);
  if (revisando || !yo || bloqueado || nube?.fuera || !hayAvisos() || document.hidden) return;
  relojVigia = setTimeout(revisarPagos, Math.max(0, vigia.intento + Math.min(cadencia() * 2 ** vigia.fallos, 120000) - Date.now()));
}
async function revisarPagos() {
  revisando = true;
  vigia.intento = Date.now();
  const { vuelta } = vigia;
  try {
    const r = await leerPagos();
    if (vuelta === vigia.vuelta && !bloqueado) {
      recibir(r.pagos);
      Object.assign(vigia, { ultima: r.falta ? vigia.ultima : r.ultima, falta: Boolean(r.falta), sobra: vigia.sobra || Boolean(r.sobra), desde: PG.siguienteDesde(r, vigia.desde), error: '', fallos: 0 });
    }
  } catch (e) {
    if (vuelta === vigia.vuelta) Object.assign(vigia, { error: e.message, fallos: Math.min(vigia.fallos + 1, 5) });
  }
  revisando = false;
  pintarVigia();
  programar();
}
function revisarYa() {
  Object.assign(vigia, { intento: 0, fallos: 0 });
  programar();
}
function olvidarVigia() {
  Object.assign(vigia, { ultima: 0, error: '', falta: false, sobra: false, desde: 0, vuelta: vigia.vuelta + 1 });
  memoria = [];
  latido = { visto: null, puesto: 0 };
  leidos.clear();
  revisarYa();
}
async function conectar() {
  await N.conectarCorreo(nube.uid);
  yaConecto = true;
  olvidarVigia();
  if (pantallaDe() === 'ajustes') pintar();
}
document.addEventListener('click', e => { if (e.target.closest('[data-reconectar]')) intentar(conectar)(); });
document.addEventListener('visibilitychange', () => { mirarInactividad(); programar(); });
addEventListener('online', () => { mirarEstado(); revisarYa(); });
setInterval(() => { if (!hayAvisos() || porEntrar) mirarEstado(); }, 60000); // con pagos a la vista, su respuesta ya lo dice
setInterval(() => { if (yo) pintarVigia(); }, 1000);
function pintarVigia() {
  pintarTransferencias();
  pintarPagos();
}

// Lo que se le dice a quien vende sobre un comprobante.
function dicho(v, monto, conRef) {
  const p = v.pago;
  const de = p && `${L.pesos(p.monto)}${p.quien ? ' de ' + p.quien : ''}, ${p.banco}, ${fechaHora(p.fecha)}${p.ref ? ', número ' + p.ref : ''}`;
  if (v.tipo === 'llego') return [`Sí llegó: ${de}.${conRef ? '' : ' Compare el nombre y la hora.'}${v.viejo ? ' Ojo: no es de ahora, revise la fecha.' : ''}${v.ciego ? ' Ojo: no estoy mirando y no sé si otro equipo ya lo usó.' : ''}`, v.viejo || v.ciego];
  if (v.tipo === 'ya-usado') return [`No entregue: ese pago ya se usó en la venta #${v.venta ? L.numeroDe(v.venta) : '?'}${v.venta ? ' del ' + fechaHora(v.venta.fecha) : ''} (${de}).`, true];
  if (v.tipo === 'otro-valor') return [`No entregue: ese número es de ${de}${monto ? `, no de ${L.pesos(monto)}` : ''}.`, true];
  if (v.tipo === 'dudoso') return [`Dudoso: el aviso llegó reenviado o para otro correo (${de}). Confírmelo en la app del banco.`, true];
  const otro = v.sinRef ? ` Hay uno de ese valor sin número en el correo${v.sinRef.quien ? ', de ' + v.sinRef.quien : ''}, a las ${horaDe(v.sinRef.fecha)}: compare nombre y hora.` : '';
  if (v.tipo === 'no-llega') return [`No ha llegado. No entregue aún.${vigia.sobra ? ' Hay tantos avisos que solo se leyeron los últimos: si pagó hace horas, búsquelo en el banco.' : ''}${otro}`, true];
  return [`No estoy mirando: no puedo decir si llegó. Confírmelo en la app del banco.${otro}`, true];
}

const montoPorLlegar = form => ({ transferencia: Number(form.dataset.total), mixto: Number(form.elements.transferencia.value) || 0 })[form.elements.metodo.value] || 0;
// El bloque de transferencias de «Cobrar». Nunca elige solo: dos clientes pueden pagar lo mismo.
function pintarTransferencias() {
  const caja = $('#llegan');
  if (!caja || !dlg.open) return;
  const form = caja.closest('form');
  const monto = montoPorLlegar(form);
  const antes = Number(caja.dataset.monto) || 0;
  caja.dataset.monto = monto;
  if (!hayAvisos()) return poner(caja, soyDueno() && !esDemo ? `<p class="ayuda">¿Quiere ver aquí cada transferencia apenas llegue? Configure sus bancos en <a href="${raiz}ajustes">Ajustes</a>.</p>` : '');
  if (!$('.cuales', caja)) {
    caja.innerHTML = `<p class="ayuda num esperando"></p><p class="dice" role="status"></p><div class="accion"></div><div class="cuales"></div>
      <label>Número del comprobante<input name="ref" autocomplete="off" maxlength="30" placeholder="Últimos 4 o más"></label><p class="comprobado" role="status"></p>
      <label class="casilla"><input type="checkbox" name="sin">Entregar sin confirmar</label>`;
  }
  if (!monto) return void delete caja.dataset.desde;
  caja.dataset.desde ||= Date.now();
  if (!antes) programar(); // al cobrar se revisa más seguido
  const desde = Number(caja.dataset.desde);
  const seg = Math.floor((Date.now() - desde) / 1000);
  const mira = miraAhora();
  const usado = PG.usos(db);
  const ref = form.elements.ref.value.trim();
  const v = ref && PG.veredicto(dbVista(), { monto, ref, vigilando: mira });
  const elegida = $('[name=aviso]:checked', caja)?.value;
  const pagos = dbVista().pagos || [];
  const libres = pagos.filter(p => p.fecha >= inicioDia() && !usado(p)).sort((a, b) => (b.monto === monto) - (a.monto === monto) || b.fecha - a.fecha).slice(0, 8);
  for (const p of [v?.tipo === 'llego' && v.pago, elegida && pagos.find(p => p.id === elegida && !usado(p))]) if (p && !libres.some(x => x.id === p.id)) libres.unshift(p);
  decirEn($('.esperando', caja), `Esperando ${L.pesos(monto)}… ${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, '0')} · ${hace()}`);
  const llegada = libres.find(p => p.monto === monto && !p.duda && p.fecha >= desde - 120000);
  const dice = $('.dice', caja);
  dice.classList.toggle('grande', Boolean(llegada));
  if (llegada) decirEn(dice, `Llegaron ${L.pesos(llegada.monto)}${llegada.quien ? ' de ' + llegada.quien : ''}. Tóquela si es de este cliente.`);
  else if (!mira) decirEn(dice, `No estoy mirando los avisos: no puedo decir si llegó. ${porQueNo()}`, true);
  else if (seg >= 120) decirEn(dice, 'Todavía no llega. No entregue aún: pida el número del comprobante.', true);
  else decirEn(dice, libres.length ? 'Toque la transferencia de este cliente.' : 'Aún no llega el aviso del banco.');
  poner($('.accion', caja), mira ? '' : botonReconectar());
  const fila = p => `<label><input type="radio" name="aviso" value="${esc(p.id)}" ${p.id === elegida ? 'checked' : ''}><span class="crece"><b class="num">${L.pesos(p.monto)}${p.quien ? ' · ' + esc(p.quien) : ''}</b>
    <small>${esc(p.banco)} · ${horaDe(p.fecha)}${p.ref ? ' · N.º ' + esc(p.ref) : ''}</small>${p.duda ? '<small class="alerta">Dudoso: confírmela en el banco</small>' : Date.now() - p.fecha > PG.VIEJO ? '<small class="alerta">No es de ahora</small>' : ''}</span>${p.monto === monto ? '<small>Valor exacto</small>' : ''}</label>`;
  poner($('.cuales', caja), libres.length ? `<fieldset class="llegadas" aria-label="Transferencias recibidas">${libres.map(fila).join('')}</fieldset>` : '');
  const [texto, mal] = v ? dicho(v, monto, true) : ['', false];
  sentenciar($('.comprobado', caja), v, texto, mal);
}
// Lo que se registra al vender. Sin avisos configurados, como siempre.
function confirmarPago(monto, d) {
  if (!monto || !hayAvisos()) return {};
  let llego = (dbVista().pagos || []).find(p => p.id === d.aviso);
  if (llego && PG.usos(db)(llego)) throw new Error('Esa transferencia ya pagó otra venta');
  if (llego && llego.monto < monto) throw new Error(`Esa transferencia es de ${L.pesos(llego.monto)}: no alcanza`);
  if (llego?.duda) llego = undefined;
  if (!llego && !d.sin) throw new Error('Toque la transferencia de este cliente o marque «Entregar sin confirmar»');
  return { llego, sinConfirmar: !llego };
}

// ---------- Pagos ----------
let topePagos = 50;
const porConfirmar = () => db.ventas.filter(v => v.sinConfirmar && !v.anulada && !v.aparte && v.pago.transferencia).reverse();
function pagos() {
  if (!hayAvisos()) {
    vista.innerHTML = cabecera('Pagos') + vacio('pagos', 'Sin avisos de pago', soyDueno() ? 'Configure sus bancos para ver aquí cada transferencia.' : 'Quien administra los configura en Ajustes.', soyDueno() ? `<a class="btn p" href="${raiz}ajustes">Ajustes</a>` : '');
    return;
  }
  if (!veoPagos()) {
    vista.innerHTML = cabecera('Pagos') + vacio('pagos', pase() ? 'Esta red no está aprobada' : 'Falta confirmar su PIN', pase() ? 'Puede vender. Los pagos se ven cuando quien administra apruebe esta red en Ajustes.' : 'Los pagos se ven al volver el internet.');
    return;
  }
  vista.innerHTML = `${cabecera('Pagos')}
    <div class="carta campos"><p class="estado-lector" id="lector-dice" role="status"></p><p class="ayuda num" id="lector-hace"></p><div id="lector-accion"></div>${esDemo ? '<div class="acciones"><button class="btn" id="simular">Simular que llega un pago</button></div>' : ''}</div>
    <div id="ultimo-pago"></div>
    <section><h2>Comprobar un pago</h2><div class="carta campos"><label>Número del comprobante, valor o nombre<input id="busca-pago" autocomplete="off" maxlength="60"></label><p id="dice-busca" role="status"></p><ul class="lista" id="halladas"></ul></div></section>
    <div id="sin-confirmar"></div>
    <section><h2>Últimos pagos</h2><div id="historial"></div></section>`;
  $('#busca-pago').oninput = pintarPagos;
  clic('#simular', () => { const n = db.pagos.length; recibir([PG.ejemplo(n, Date.now())]); pintarPagos(); });
  // Las listas se repintan solas: un solo oyente para sus botones.
  const tocado = intentar(e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.venta) return verRecibo(b.dataset.venta);
    if ('mas' in b.dataset) { topePagos += 100; return pintarPagos(); }
    if (b.dataset.emparejar) return emparejar(b.dataset.emparejar, $('select', b.closest('li')).value);
    if (b.dataset.aparte) confirmar('¿Marcar como cobrada aparte?', 'Úselo solo si usted comprobó en el banco que la plata sí entró.', 'Sí, entró', () => { soloDueno(); cambiar(db => { db.ventas.find(v => v.id === b.dataset.aparte).aparte = true; }); });
  });
  for (const id of ['#halladas', '#sin-confirmar', '#historial']) $(id).onclick = tocado;
  pintarPagos();
}
function emparejar(ventaId, pagoId) {
  cambiar(db => {
    const v = db.ventas.find(v => v.id === ventaId);
    const p = (db.pagos || []).find(p => p.id === pagoId);
    if (!v || !p || p.duda || p.monto < v.pago.transferencia || PG.usos(db)(p)) throw new Error('Elija un pago libre que alcance');
    v.aviso = { id: p.id, banco: p.banco, quien: p.quien, monto: p.monto, fecha: p.fecha, ...(p.ref && { ref: p.ref }) };
    delete v.sinConfirmar;
  });
  pintarPagos();
  aviso('Pago emparejado');
}
function filaPago(p, usado) {
  const e = PG.estadoDe(p, usado);
  return `<li><span class="crece"><b class="num">${L.pesos(p.monto)}${p.quien ? ' · ' + esc(p.quien) : ''}</b><small>${esc(p.banco)} · ${horaDe(p.fecha)}${p.ref ? ' · N.º ' + esc(p.ref) : ''}</small>
    <small class="sello ${e.tipo}">${{ libre: 'Sin usar', usado: 'Ya usado', dudoso: 'Dudoso: confírmelo en el banco' }[e.tipo]}</small></span>
    ${e.venta ? `<button class="btn" data-venta="${esc(e.venta.id)}">Venta #${L.numeroDe(e.venta)}</button>` : ''}</li>`;
}
function pintarPagos() {
  if (!$('#historial')) return;
  const mira = miraAhora();
  decirEn($('#lector-dice'), mira ? 'Atento a los pagos' : vigia.ultima ? `Sin vigilar desde las ${horaDe(vigia.ultima)}` : 'Sin vigilar todavía');
  $('#lector-dice').classList.toggle('apagado', !mira);
  decirEn($('#lector-hace'), mira ? `Revisado hace ${Math.max(0, Math.round((Date.now() - vigia.ultima) / 1000))} s` : porQueNo());
  poner($('#lector-accion'), mira ? '' : botonReconectar());
  const usado = PG.usos(db);
  const lista = PG.todos(db);
  const u = lista[0];
  poner($('#ultimo-pago'), u ? `<div class="ultimo cartel ama"><small>Último pago · ${fechaHora(u.fecha)}</small><strong class="num">${L.pesos(u.monto)}</strong><span>${esc(u.quien || 'Sin nombre')} · ${esc(u.banco)}</span>${u.duda ? '<small class="alerta">Dudoso: confírmelo en el banco</small>' : ''}</div>` : '');
  const q = $('#busca-pago').value.trim();
  const valor = PG.valorEscrito(q);
  const v = /\d/.test(q) ? PG.veredicto(db, valor ? { monto: valor, vigilando: mira } : { ref: q, vigilando: mira }) : null;
  const halladas = PG.buscar(lista, q).slice(0, 10);
  // Cifras a secas que coinciden con un valor pero con ningún comprobante: nunca es un «sí llegó».
  const suelto = /^\d+$/.test(q) && (!v || v.tipo === 'no-llega' || v.tipo === 'sin-vigilar') && lista.some(p => p.monto === Number(q));
  const [texto, mal] = suelto ? [`Ningún comprobante termina en ${q}. Hay pagos por ${L.pesos(Number(q))}: para comprobar por valor escriba $${q}.`, true]
    : v ? dicho(v, valor, !valor) : [q && !halladas.length ? 'Ningún pago con ese nombre.' : '', false];
  sentenciar($('#dice-busca'), suelto ? null : v, texto, mal);
  poner($('#halladas'), halladas.map(p => filaPago(p, usado)).join(''));
  $('#halladas').hidden = !halladas.length;
  const pendientes = porConfirmar();
  const libres = lista.filter(p => !p.duda && !usado(p));
  poner($('#sin-confirmar'), pendientes.length ? `<section><h2>Entregadas sin confirmar</h2><ul class="lista">${pendientes.map(v => {
    const sirven = libres.filter(p => p.monto >= v.pago.transferencia && p.fecha >= v.fecha - PG.VIEJO);
    return `<li class="pendiente"><span class="crece"><b class="num">${L.pesos(v.pago.transferencia)} · venta #${L.numeroDe(v)}</b><small>${fechaHora(v.fecha)}${v.vendedor ? ' · ' + esc(v.vendedor.nombre) : ''}</small></span>
      <button class="btn" data-venta="${esc(v.id)}">Ver</button>${sirven.length ? `<label>Pago que llegó<select>${sirven.map(p => `<option value="${esc(p.id)}">${L.pesos(p.monto)} · ${esc(p.quien || p.banco)} · ${horaDe(p.fecha)}</option>`).join('')}</select></label><button class="btn p" data-emparejar="${esc(v.id)}">Emparejar</button>` : '<small class="alerta">Aún no llega</small>'}
      ${soyDueno() ? `<button class="btn" data-aparte="${esc(v.id)}">Cobrada aparte</button>` : ''}</li>`;
  }).join('')}</ul></section>` : '');
  const dias = {};
  for (const p of lista.slice(0, topePagos)) (dias[new Date(p.fecha).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' })] ||= []).push(p);
  poner($('#historial'), lista.length ? Object.entries(dias).map(([dia, l]) => `<h3>${dia[0].toUpperCase() + dia.slice(1)}</h3><ul class="lista">${l.map(p => filaPago(p, usado)).join('')}</ul>`).join('')
    + (lista.length > topePagos ? '<button class="btn" data-mas>Ver más</button>' : '') : vacio('pagos', 'Aún no hay pagos', 'Aparecen aquí apenas el banco avise.'));
}

// ---------- transferencias en Ajustes ----------
let fuenteCorreo; // se pide antes del toque: copiar después de esperar puede fallar en iPhone
function ajustesPagos() {
  const a = db.avisos;
  const paso = (id, texto) => `<button type="button" class="btn" id="${id}">${texto}</button>`;
  return `<section><h2>Transferencias al instante</h2><form id="bancos" class="carta campos"><p class="ayuda">Cuando el banco avise al correo que llegó plata, suena aquí: no hace falta pedir captura. Se comparte con su equipo el valor, el banco, quién envía, el número y la hora.</p>
      <fieldset class="bancos"><legend>Sus bancos</legend>${T.BANCOS.map(b => `<label><input type="checkbox" name="b_${b.id}" ${a?.bancos.includes(b.id) ? 'checked' : ''}>${esc(b.nombre)}</label>`).join('')}</fieldset>
      <label>Otro banco: correo que envía sus avisos<input name="otros" autocomplete="off" placeholder="avisos@mibanco.com" value="${esc(a?.otros.join(', ') || '')}"></label>
      <label>Opcional: últimos 4 de la cuenta o celular que recibe<input name="cuenta" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" value="${esc(a?.cuenta || '')}"></label>
      <p class="ayuda">Úselo si varios negocios comparten un correo: un aviso que no los mencione no cuenta.</p>
      <label class="casilla"><input type="checkbox" id="voz" ${localStorage.getItem(VOZ) === 'no' ? '' : 'checked'}>Decirlo en voz alta (en este equipo)</label>
      <p class="error" role="alert"></p><button class="btn p">Guardar bancos</button></form>
    ${!conBancos() ? '' : `${!P.hay ? '' : `<div class="carta campos"><h3>Lector del dueño (recomendado)</h3>${!nube ? '<p class="ayuda">Primero una la tienda a su cuenta de Google, en Nube.</p></div>' : `
      <p class="ayuda">Un programa suyo, en su cuenta de Google, revisa el correo aunque su celular esté apagado. Checkout nunca recibe permiso sobre su correo.</p>
      <ol class="pasos-lector"><li>${paso('copiar-codigo', 'Copiar código')}</li>
        <li><a class="btn" href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">Abrir script.google.com</a> con la cuenta que recibe los avisos. Borre lo que hay y pegue el código.</li>
        <li>En Configuración del proyecto, active «Mostrar el archivo de manifiesto appsscript.json». ${paso('copiar-manifiesto', 'Copiar manifiesto')} y péguelo en ese archivo.</li>
        <li>Implementar → Nueva implementación → Aplicación web. Ejecutar como: <b>Yo</b>. Quién tiene acceso: <b>Cualquier usuario</b>.</li>
        <li>Autorice. Google avisará que no verificó la app (es la suya): Configuración avanzada → Ir al proyecto.</li>
        <li>Copie la URL que termina en /exec y péguela aquí.</li></ol>
      <form id="lector" class="campos"><label>URL del lector<input name="url" type="url" required autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec"></label>
        <p class="error" role="alert"></p><button class="btn p">Probar lector</button></form>
      <p id="lector-resultado" role="status">${conLector() ? 'Lector conectado.' : ''}</p>
      <p class="ayuda">Lee solo correos de los bancos elegidos y entrega banco, valor, quién, número y hora. No entrega asunto ni texto, y no puede enviar ni borrar. El permiso que Google le da al programa es de lectura de todo el buzón; el código, que usted puede leer, filtra por banco. La clave queda en el servicio de Checkout, nunca en los celulares: solo entrega los pagos de ayer y hoy a quien entró con su PIN, en un equipo y una red aprobados.</p>
      <p class="ayuda">Si cambia bancos o la cuenta, copie el código otra vez y publique una versión nueva (Implementar → Gestionar implementaciones → Editar).</p>
      <p class="ayuda">Para quitarlo: borre el proyecto en script.google.com o quite el acceso en <a href="https://myaccount.google.com/connections" target="_blank" rel="noopener">su cuenta de Google</a>.</p>
      ${a.lector ? `<div class="acciones">${paso('quitar-lector', 'Quitar lector de Checkout')}</div>` : ''}</div>`}`}
    <div class="carta campos"><h3>Rápido, en este equipo</h3>${!nube ? '<p class="ayuda">Primero una la tienda a su cuenta de Google, en Nube.</p>' : `<p class="ayuda">Este equipo lee ${esc(nube.correo)} con un permiso que abre todo el buzón y vence en una hora. La app solo busca los bancos elegidos. Debe quedar abierta y a la vista.</p>
      <p role="status">${conLector() ? 'No hace falta: usa el lector del dueño.' : N.leeCorreo() ? 'Conectado en este equipo.' : 'Sin conectar.'}</p>${botonReconectar()}`}</div>
    <p class="ayuda">Más seguro todavía: un correo usado solo para los pagos, puesto como correo de avisos en su banco (no sirve reenviarlos: saldrían como dudosos).</p>`}</section>`;
}
function alAjustarPagos() {
  if (!$('#bancos')) return;
  if (nube) N.preparar().catch(() => {}); // la ventana de Google solo se abre si sale justo después del toque
  fetch(new URL('./correo.js', import.meta.url)).then(r => r.ok ? r.text() : '').then(t => fuenteCorreo = t, () => {});
  alEnviar($('#bancos'), async d => {
    soloDueno();
    const bancos = T.BANCOS.filter(b => d['b_' + b.id]).map(b => b.id), otros = d.otros.split(',').filter(x => x.trim()).map(T.dominioLimpio);
    if (!bancos.length && !otros.length) throw new Error('Elija al menos un banco');
    const { lector } = db.avisos || {};
    cambiar(db => db.avisos = { bancos, otros, ...(d.cuenta && { cuenta: d.cuenta }), ...(lector && { lector }) });
    olvidarVigia();
    pintar();
    aviso(lector ? 'Guardado. Copie el código otra vez y publique la versión nueva' : 'Bancos guardados');
  });
  if ($('#voz')) $('#voz').onchange = e => localStorage.setItem(VOZ, e.target.checked ? 'si' : 'no');
  clic('#copiar-codigo', async () => {
    soloDueno();
    if (!fuenteCorreo) throw new Error('Espere un momento y toque otra vez');
    const clave = LE.nuevaClave(); // cada copia lleva la suya; el lector publicado sigue sirviendo hasta que publique esta
    await navigator.clipboard.writeText(LE.codigo(fuenteCorreo, db.avisos, clave));
    await portero('lector', { clave }).catch(e => { throw new Error(`${e.message}. El código copiado no sirve: cópielo otra vez`); });
    aviso('Código copiado: péguelo en script.google.com');
  });
  clic('#copiar-manifiesto', async () => { await navigator.clipboard.writeText(LE.MANIFIESTO); aviso('Manifiesto copiado'); });
  if ($('#lector')) alEnviar($('#lector'), async d => {
    soloDueno();
    const url = d.url.trim();
    if (!LE.URL_LECTOR.test(url)) throw new Error('Pegue la URL que empieza por https://script.google.com/macros/s/ y termina en /exec');
    decirEn($('#lector-resultado'), 'Probando…');
    try {
      const r = await portero('lector', { url, firma: LE.firmaDe(db.avisos) });
      cambiar(db => db.avisos.lector = true);
      olvidarVigia();
      decirEn($('#lector-resultado'), `Funciona: el lector respondió. Pagos de ayer y hoy: ${r.pagos}.`);
    } catch (e) {
      decirEn($('#lector-resultado'), '');
      throw e;
    }
  });
  clic('#quitar-lector', () => confirmar('¿Quitar el lector?', 'Checkout deja de preguntarle. Borre también el proyecto en script.google.com.', 'Quitar', async () => { await portero('lector', { quitar: true }); cambiar(db => delete db.avisos.lector); olvidarVigia(); }));
}

// ---------- caja registradora ----------
const campoPiezas = `<div class="piezas">${PIEZAS.map(p => `<label>${rotuloPieza(p)}<input name="p_${p}" type="number" inputmode="numeric" min="0" step="1" placeholder="0"></label>`).join('')}</div>`;
const diferencia = m => m.valor === m.esperado ? 'La caja cuadra' : m.valor < m.esperado ? `Faltan ${L.pesos(m.esperado - m.valor)}` : `Sobran ${L.pesos(m.valor - m.esperado)}`;
function moverCaja(tipo) {
  const [titulo, texto, boton] = tipo === 'entra' ? ['Entra dinero', 'Cambio, un préstamo o cualquier plata que no sea de una venta.', 'Registrar entrada']
    : tipo === 'sale' ? ['Sale dinero', 'Un pago a proveedor, un gasto o lo que retiras.', 'Registrar salida']
      : estado(db) ? ['Contar la caja', 'Cuenta lo que hay. La app te dice si falta o sobra.', 'Guardar conteo'] : ['Abrir la caja', 'Cuenta con cuánto dinero empiezas.', 'Abrir caja'];
  const form = dialogo(titulo, `<div class="campos"><p class="ayuda">${texto}</p>${tipo === 'conteo' ? '' : '<label>Motivo<input name="motivo" required maxlength="60" autocomplete="off"></label>'}
    <label>Valor<input name="valor" type="number" inputmode="numeric" min="0" step="1" required></label>
    <details ${tipo === 'conteo' ? 'open' : ''}><summary>Contar billetes y monedas</summary>${campoPiezas}</details></div>`, d => {
    const piezas = Object.fromEntries(PIEZAS.filter(p => Number(d['p_' + p])).map(p => [p, Number(d['p_' + p])]));
    const m = cambiar(db => mover(db, { tipo, valor: Number(d.valor), piezas: Object.keys(piezas).length ? piezas : undefined, motivo: d.motivo?.trim(), quien: { id: yo.id, nombre: yo.nombre }, id: nuevoId() }));
    if (m.esperado !== undefined) return () => dialogo(diferencia(m), `<p class="ayuda" data-cuadre="${m.valor === m.esperado ? 'cuadra' : m.valor < m.esperado ? 'falta' : 'sobra'}">Contaste ${L.pesos(m.valor)} y debía haber ${L.pesos(m.esperado)}. Desde ahora la caja sigue con lo que contaste.</p>`);
  }, { boton });
  form.oninput = e => {
    const de = p => form.elements['p_' + p];
    if (e.target.name.startsWith('p_')) form.elements.valor.value = PIEZAS.reduce((s, p) => s + parseInt(p) * Number(de(p).value), 0);
    else if (e.target.name === 'valor') PIEZAS.forEach(p => de(p).value = '');
  };
}
function caja() {
  const e = estado(db);
  if (!e) {
    vista.innerHTML = cabecera('Caja') + vacio('caja', 'La caja está cerrada', 'Cuenta con cuánto empiezas. Las ventas en efectivo se suman solas.', '<button class="btn p" data-mover="conteo">Abrir la caja</button>');
    return clic('[data-mover]', () => moverCaja('conteo'));
  }
  // Quien vende cuenta a ciegas: no ve el total ni nada que sumado lo revele, solo lo que anotó a mano.
  const ciego = !soyDueno();
  const hoy = movimientos(db, inicioDia()).filter(m => !ciego || (['entra', 'sale'].includes(m.tipo) && m.quien?.id === yo.id)).reverse();
  const suma = signo => hoy.filter(m => m.tipo !== 'conteo' && Math.sign(m.valor) === signo).reduce((s, m) => s + Math.abs(m.valor), 0);
  const cifra = (t, v) => `<div><small>${t}</small><b class="num">${v}</b></div>`;
  const billetes = PIEZAS.filter(p => e.piezas[p]).map(p => `<li><span class="crece"><b>${rotuloPieza(p)}</b><small class="num">${e.piezas[p]} ${e.piezas[p] === 1 ? 'unidad' : 'unidades'}</small></span><span class="num">${L.pesos(parseInt(p) * e.piezas[p])}</span></li>`);
  if (e.suelto || !billetes.length) billetes.push(`<li><span class="crece"><b>Sin detalle</b><small>Efectivo registrado sin decir en qué billetes</small></span><span class="num">${L.pesos(e.suelto)}</span></li>`);
  const detalle = m => [m.entra && enPiezas(m.entra) && 'Entró ' + enPiezas(m.entra), m.sale && enPiezas(m.sale) && 'Salió ' + enPiezas(m.sale)].filter(Boolean).join('. ');
  vista.innerHTML = `${cabecera('Caja')}
    <div class="dia en-caja"><div class="monto">${ciego ? `<small>La caja está abierta</small><strong>Cuente sin mirar</strong><small>Al guardar el conteo verá si cuadra.</small>`
      : `<small>Debe haber</small><strong class="num">${L.pesos(e.total)}</strong><small>Desde el conteo de ${fechaHora(e.desde)}</small>`}</div>
      <div class="acciones"><button class="btn" data-mover="conteo">Contar</button><button class="btn" data-mover="entra">Entra dinero</button><button class="btn" data-mover="sale">Sale dinero</button></div></div>
    ${ciego ? '' : `<div class="cifras">${cifra('Entró hoy', L.pesos(suma(1)))}${cifra('Salió hoy', L.pesos(suma(-1)))}</div>`}
    <div class="dos">${ciego ? '' : `<section><h2>Billetes y monedas</h2><ul class="lista">${billetes.join('')}</ul></section>`}
    <section><h2>${ciego ? 'Lo que usted anotó hoy' : 'Movimientos de hoy'}</h2>${hoy.length ? `<ul class="lista">${hoy.map(m => `<li><span class="crece"><b>${esc(m.texto)}</b><small>${new Date(m.fecha).toLocaleTimeString('es-CO', { timeStyle: 'short' })}${m.quien ? ' · ' + esc(m.quien.nombre) : ''}${m.esperado === undefined ? '' : ' · ' + diferencia(m)}</small>${m.tipo !== 'conteo' && detalle(m) ? `<small>${detalle(m)}</small>` : ''}</span>
      <span class="num ${m.valor < 0 ? 'alerta' : ''}">${L.pesos(m.valor)}</span></li>`).join('')}</ul>` : vacio('caja', 'Sin movimientos hoy', 'Aquí verás cada entrada y salida de efectivo.')}</section></div>`;
  clic('[data-mover]', b => moverCaja(b.dataset.mover));
}

// ---------- Productos ----------
function editarProducto(p = {}, despues) {
  let foto = p.foto === '' ? '' : fotoDe({ nombre: '', ...p }) || p.foto;
  const comparte = !p.id && !p.listo && nube;
  const form = dialogo(p.id ? 'Editar producto' : 'Nuevo producto', `<div class="campos">
    <div class="con-foto"><div id="foto"></div><div class="campos"><label class="btn">${ic('camara')}<span>Tomar o elegir foto</span><input type="file" accept="image/*" id="archivo"></label><button type="button" class="enlace" id="sin-foto">Quitar foto</button></div></div>
    <label>Nombre<input name="nombre" required maxlength="80" value="${esc(p.nombre || '')}"></label>
    <label>Código de barras<input name="codigo" maxlength="40" value="${esc(p.codigo || '')}"></label>
    <label class="via"><input type="checkbox" name="peso" ${p.peso ? 'checked' : ''}><b>Se vende por peso</b><small>El precio es por kilo y las existencias se escriben en kilos.</small></label>
    <div class="par"><label><span data-rotulo="Precio con IVA|Precio por kilo, con IVA"></span><input name="precio" type="number" inputmode="numeric" min="0" step="1" required value="${p.precio ?? ''}"></label>
    <label>IVA<select name="iva">${L.IVAS.map(i => `<option value="${i}" ${p.iva === i ? 'selected' : ''}>${i} %</option>`).join('')}</select></label>
    <label><span data-rotulo="Costo (opcional)|Costo por kilo (opcional)"></span><input name="costo" type="number" inputmode="numeric" min="0" step="1" value="${p.costo ?? ''}"></label>
    <label><span data-rotulo="Existencias|Existencias en kilos"></span><input name="stock" type="number" placeholder="Sin control" value="${p.stock == null ? '' : p.peso ? p.stock / 1000 : p.stock}"></label>
    <label><span data-rotulo="Avisar cuando queden|Avisar cuando queden (kilos)"></span><input name="minimo" type="number" min="0" value="${p.peso ? (p.minimo ?? 1000) / 1000 : p.minimo ?? 3}"></label></div>
    ${p.id ? `<label class="via"><input type="checkbox" name="archivado" ${p.archivado ? 'checked' : ''}><b>Archivar: ya no lo vendo</b><small>Sale de Vender y del buscador. Las ventas y reportes lo conservan.</small></label>` : ''}
    ${comparte ? `<label class="via"><input type="checkbox" name="comparte" checked><b>Compartir con otras tiendas</b><small>Si tiene código de barras, se publican el código, el nombre, la foto y tu nombre (${esc(yo.nombre)}). El precio no.</small></label>` : ''}</div>`,
  d => {
    soloDueno();
    const f = d.peso ? 1000 : 1;
    const nuevo = {
      id: p.id || nuevoId(), nombre: d.nombre.trim(), codigo: d.codigo.trim(), precio: Number(d.precio),
      iva: Number(d.iva), stock: d.stock === '' ? null : Math.round(Number(d.stock) * f), minimo: Math.round(Number(d.minimo) * f),
      peso: Boolean(d.peso), archivado: Boolean(d.archivado), costo: d.costo === '' ? undefined : Number(d.costo),
      ...(foto !== undefined && { foto }),
    };
    if (!nuevo.nombre) throw new Error('Falta el nombre');
    if (nuevo.codigo && db.productos.some(x => L.codigoLimpio(x.codigo) === L.codigoLimpio(nuevo.codigo) && x.id !== nuevo.id)) throw new Error('Ese código ya es de otro producto');
    if (foto?.startsWith('data:') && db.productos.filter(x => x.id !== nuevo.id && x.foto?.startsWith('data:')).length >= FOTOS_PROPIAS) throw new Error(`Ya hay ${FOTOS_PROPIAS} fotos propias: quita esta o la de otro producto`);
    cambiar(db => {
      const i = db.productos.findIndex(x => x.id === nuevo.id);
      // Solo pisa lo que cambió aquí: otro equipo pudo tocar el resto con el formulario abierto.
      if (i < 0) db.productos.push(nuevo); else db.productos[i] = M.sobre(p, { ...p, ...nuevo }, db.productos[i]);
      if (nuevo.costo === undefined && i < 0) delete nuevo.costo;
    });
    const codigo = L.codigoLimpio(nuevo.codigo);
    if (d.comparte && registrable(codigo) && nuevo.nombre.length > 1) {
      const cola = JSON.parse(localStorage.getItem(COMPARTIR) || '[]').filter(x => x.codigo !== codigo);
      localStorage.setItem(COMPARTIR, JSON.stringify([...cola, { codigo, nombre: nuevo.nombre, foto: foto?.startsWith('data:') ? foto : '', quien: yo.nombre }])); // sale con la próxima subida
    }
    return () => despues?.(nuevo); // ya cerrado este diálogo: puede abrir el del peso
  });
  const porPeso = () => {
    const si = form.elements.peso.checked;
    $$('[data-rotulo]', form).forEach(el => el.textContent = el.dataset.rotulo.split('|')[Number(si)]);
    for (const n of ['stock', 'minimo']) form.elements[n].step = si ? '0.001' : '1';
  };
  form.elements.peso.onchange = porPeso;
  porPeso();
  const verFoto = () => { $('#foto').innerHTML = mini({ nombre: p.nombre || '?', foto }); $('#sin-foto').hidden = !foto; };
  $('#archivo').onchange = async e => {
    if (!e.target.files[0]) return;
    try { foto = await achicar(e.target.files[0]); verFoto(); } catch (x) { $('.error', form).textContent = x.message; }
  };
  $('#sin-foto').onclick = () => { foto = ''; verFoto(); };
  verFoto();
  // recién escaneado: lo que sigue es escribir el nombre, o el precio si el nombre ya venía
  if (p.codigo && !p.id) form.elements[p.nombre ? 'precio' : 'nombre'].focus();
}
// ---------- entra mercancía ----------
function entraMercancia() {
  const activos = db.productos.filter(p => !p.archivado).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const abierta = estado(db);
  const historial = (db.compras || []).slice(-20).reverse();
  const form = dialogo('Entra mercancía', `<div class="campos">
    <label>Producto<select name="producto" required><option value="">Elija un producto</option>${activos.map(p => `<option value="${esc(p.id)}">${esc(p.nombre)}</option>`).join('')}</select></label>
    <div class="par"><label><span id="em-cant">Cantidad</span><input name="cant" type="number" inputmode="decimal" min="0" step="any" required></label>
    <label>Costo total<input name="costo" type="number" inputmode="numeric" min="1" step="1" required></label></div>
    <label>Proveedor (opcional)<input name="proveedor" maxlength="60" autocomplete="off"></label>
    <label class="via"><input type="checkbox" name="caja" ${abierta ? '' : 'disabled'}><b>Lo pagué de la caja</b><small>${abierta ? 'Anota la salida de ese dinero.' : 'La caja está cerrada: ábrala en Caja para anotar la salida.'}</small></label>
    <p class="ayuda" id="em-hay" role="status"></p></div>
    <h2>Entradas</h2><ul class="lista">${historial.map(c => `<li><span class="crece"><b>${esc(c.nombre)}</b><small>${new Date(c.fecha).toLocaleDateString('es-CO')} · ${L.cantidadDe(c)}${c.proveedor ? ' · ' + esc(c.proveedor) : ''}</small></span><span class="num">${L.pesos(c.costo)}</span></li>`).join('') || '<li class="ayuda">Todavía no hay entradas.</li>'}</ul>`,
  d => {
    soloDueno();
    const p = producto(d.producto);
    const cant = Number(d.cant) * (p?.peso ? 1000 : 1);
    const c = cambiar(db => L.comprar(db, { productoId: d.producto, cant: p?.peso ? Math.round(cant) : cant, costo: Number(d.costo), proveedor: d.proveedor.trim(), deCaja: Boolean(d.caja), quien: { id: yo.id, nombre: yo.nombre }, id: nuevoId() }));
    return () => aviso(`Entraron ${L.cantidadDe(c)} de ${c.nombre}`);
  }, { boton: 'Registrar entrada' });
  form.elements.producto.onchange = () => {
    const p = producto(form.elements.producto.value);
    $('#em-cant').textContent = p?.peso ? 'Kilos' : 'Cantidad';
    $('#em-hay').textContent = !p ? '' : `${p.stock === null ? 'No lleva control de existencias' : 'Hay ' + L.existencias(p)}${p.costo === undefined ? ' · sin costo anotado' : ` · costo actual ${L.pesos(p.costo)}${p.peso ? ' el kilo' : ''}`}.`;
  };
}

const guardado = p => aviso(`${p.nombre} guardado`);
const registrar = codigo => conCodigo(codigo) ? editarProducto(conCodigo(codigo), guardado) : proponer(codigo, guardado);

function productos() {
  const nuevo = `<button class="btn p" data-nuevo>${ic('mas')}Nuevo</button>`;
  const detalle = p => `${mini(p)}<span class="crece"><b>${esc(p.nombre)}</b><small class="num">${L.pesos(p.precio)}${p.peso ? ' / kg' : ''} · IVA ${p.iva} %</small>${soyDueno() && p.costo === undefined && !p.archivado ? '<small class="alerta">Sin costo</small>' : ''}</span>
    ${p.stock === null ? '' : `<small class="num ${p.stock <= p.minimo ? 'alerta' : ''}">${p.stock <= p.minimo ? 'Quedan ' + L.existencias(p) : L.existencias(p) + ' disponibles'}</small>`}`;
  const hay = db.productos.length > 0;
  vista.innerHTML = cabecera('Productos', soyDueno() && hay ? nuevo : '') + (hay || soyDueno() ? `<section>${barra}${soyDueno() && hay ? '<button class="btn" id="entra">Entra mercancía</button>' : ''}${hay ? '' : vacio('productos', 'Aún no hay productos', 'Escanea un código, elige uno del catálogo o créalo a mano.', nuevo)}<ul class="lista" id="lista"></ul><details id="archivo-p" hidden><summary></summary><ul class="lista" id="archivados"></ul></details><div id="catalogo"></div></section>`
    : vacio('productos', 'Aún no hay productos', 'Los crea quien administra la tienda.'));
  clic('[data-nuevo]', () => editarProducto());
  clic('#entra', entraMercancia);
  if (!$('#buscar')) return;
  usarBarra((hallados, q) => {
    const activos = hallados.filter(p => !p.archivado), guardados = soyDueno() ? hallados.filter(p => p.archivado) : [];
    $('#lista').innerHTML = activos.map(p => `<li>${soyDueno() ? `<button class="fila" data-id="${esc(p.id)}">${detalle(p)}${ic('sigue')}</button>` : detalle(p)}</li>`).join('')
      || (q && !guardados.length ? '<li class="ayuda">Ningún producto coincide.</li>' : '');
    $('#archivo-p').hidden = !guardados.length;
    $('#archivo-p summary').textContent = `Archivados (${guardados.length})`;
    $('#archivados').innerHTML = guardados.map(p => `<li>${detalle(p)}<button class="btn" data-activar="${esc(p.id)}" aria-label="Volver a activar ${esc(p.nombre)}">Activar</button></li>`).join('');
    clic('[data-activar]', b => {
      soloDueno();
      cambiar(db => db.productos.find(p => p.id === b.dataset.activar).archivado = false);
      aviso(`${producto(b.dataset.activar).nombre} vuelve a Vender`);
      $('#buscar').oninput();
    });
    clic('.fila', b => editarProducto(producto(b.dataset.id)));
    pintarCatalogo(q, guardado);
  }, codigo => soyDueno() ? registrar(codigo) : aviso(conCodigo(codigo)?.nombre || 'Ese código no está creado: pídelo a quien administra'));
}

// ---------- Fiado ----------
function fiado() {
  const nuevo = `<button class="btn p" data-nuevo>${ic('mas')}Cliente</button>`;
  const hoy = inicioDia();
  vista.innerHTML = cabecera('Fiado', db.clientes.length ? nuevo : '') + (db.clientes.length ? `<ul class="lista">${L.porCobrar(db, hoy).map(({ c, saldo: s, vencido }) => {
    return `<li><button class="fila" data-ver="${esc(c.id)}"><span class="crece"><b>${esc(c.nombre)}</b><small>${esc(c.telefono || 'Sin celular')}</small>
      ${s > 0 && c.promesa !== undefined ? `<small class="${vencido ? 'alerta' : ''}">${vencido ? 'Vencido: prometió el' : c.promesa === hoy ? 'Paga hoy,' : 'Paga el'} ${L.diaLargo(c.promesa)}</small>` : ''}</span>
      <span class="num ${vencido ? 'alerta' : ''}">${s > 0 ? 'Debe ' + L.pesos(s) : s < 0 ? 'A favor ' + L.pesos(-s) : 'Al día'}</span>${ic('sigue')}</button></li>`;
  }).join('')}</ul>` : vacio('fiado', 'Nadie te debe', 'Agrega a quienes compran a crédito.', nuevo));
  clic('[data-nuevo]', () => dialogo('Nuevo cliente', `<div class="campos"><label>Nombre<input name="nombre" required maxlength="60"></label>
    <label>Celular<input name="telefono" type="tel" maxlength="20" placeholder="Para recordarle por WhatsApp"></label></div>`, d => {
    if (!d.nombre.trim()) throw new Error('Falta el nombre');
    cambiar(db => db.clientes.push({ id: nuevoId(), nombre: d.nombre.trim(), telefono: d.telefono.trim() }));
  }));
  clic('.fila', b => estadoCuenta(db.clientes.find(c => c.id === b.dataset.ver)));
}

function estadoCuenta(c) {
  const saldo = L.saldoDe(db, c.id);
  const movs = [
    ...db.ventas.filter(v => !v.anulada && v.clienteId === c.id && v.pago.fiado).map(v => ({ fecha: v.fecha, texto: `Venta #${L.numeroDe(v)}`, valor: v.pago.fiado })),
    ...db.abonos.filter(a => a.clienteId === c.id).map(a => ({ fecha: a.fecha, texto: 'Abono', valor: -a.valor })),
  ].sort((a, b) => b.fecha - a.fecha);
  const enlace = () => `https://wa.me/${L.telefonoWa(c.telefono)}?text=${encodeURIComponent(L.mensajeCobro(db.tienda, c, saldo, inicioDia()))}`;
  const form = dialogo(c.nombre, `<p class="vuelto">${saldo < 0 ? 'A favor' : 'Saldo'} <strong class="num">${L.pesos(Math.abs(saldo))}</strong></p>
    ${saldo > 0 ? `<label>Abono<input name="valor" type="number" inputmode="numeric" min="1" max="${saldo}" step="1" required></label>
    <label>Cómo paga<select name="metodo">${L.METODOS.slice(0, 3).map(m => `<option value="${m}">${m[0].toUpperCase() + m.slice(1)}</option>`).join('')}</select></label>
    <label>Promete pagar el<input id="promesa" type="date" value="${c.promesa === undefined ? '' : textoDia(c.promesa)}"></label>
    <a class="btn" id="cobro-wa" href="${esc(enlace())}" target="_blank" rel="noopener">Recordar por WhatsApp</a>` : ''}
    <ul class="lista">${movs.map(m => `<li><span class="crece"><b>${m.texto}</b><small>${new Date(m.fecha).toLocaleDateString('es-CO')}</small></span><span class="num">${L.pesos(m.valor)}</span></li>`).join('') || '<li>Sin movimientos todavía.</li>'}</ul>`,
  saldo > 0 ? d => { cambiar(db => L.abonar(db, c.id, Number(d.valor), Date.now(), d.metodo, { id: yo.id, nombre: yo.nombre }, nuevoId())); } : null, { boton: 'Registrar abono', cerrar: 'Cerrar' });
  // La fecha se guarda al elegirla, sin exigir un abono
  const fecha = $('#promesa', form);
  if (fecha) fecha.onchange = intentar(() => {
    const [a, m, d] = fecha.value.split('-').map(Number);
    cambiar(db => {
      const x = db.clientes.find(x => x.id === c.id);
      if (fecha.value) x.promesa = new Date(a, m - 1, d).getTime(); else delete x.promesa;
      c = x;
    });
    $('#cobro-wa').href = enlace();
    pintar(); // la lista de atrás se reordena
    aviso(fecha.value ? 'Fecha de pago guardada' : 'Fecha de pago quitada');
  });
}

// ---------- Ventas ----------
let diaVentas = ''; // '' = hoy
let filtro = '';
const textoDia = f => { const d = new Date(f); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'); };
function ventas() {
  const hoy = textoDia(Date.now());
  const [a, m, d] = (diaVentas || hoy).split('-').map(Number);
  const desde = new Date(a, m - 1, d).getTime();
  const hasta = new Date(a, m - 1, d + 1).getTime();
  const lista = db.ventas.filter(v => v.fecha >= desde && v.fecha < hasta && (!filtro || v.pago[filtro])).reverse();
  const r = L.resumen(db, desde, null, hasta);
  const ficha = (id, texto, valor) => `<button class="btn" data-filtro="${id}" aria-pressed="${id === filtro}">${texto}<small class="num">${L.pesos(valor)}</small></button>`;
  vista.innerHTML = cabecera('Ventas', soyDueno() && db.ventas.length ? '<button class="btn" id="csv">Exportar</button>' : '') + (db.ventas.length
    ? `<section><div class="elige-dia"><button class="btn" data-salto="-1" aria-label="Día anterior">${ic('atras')}</button><label>Día<input type="date" id="dia" value="${diaVentas || hoy}" max="${hoy}"></label><button class="btn" data-salto="1" aria-label="Día siguiente" ${diaVentas ? '' : 'disabled'}>${ic('sigue')}</button></div>
      <div class="fichas" role="group" aria-label="Forma de pago">${ficha('', 'Todas', r.total)}${L.METODOS.map(x => ficha(x, x[0].toUpperCase() + x.slice(1), r.por[x])).join('')}</div>
      ${lista.length ? `<ul class="lista">${lista.map(v => `<li><button class="fila" data-ver="${esc(v.id)}"><span class="crece"><b class="num">${L.pesos(v.total)}</b>
      <small>#${L.numeroDe(v)} · ${new Date(v.fecha).toLocaleTimeString('es-CO', { timeStyle: 'short' })}${v.vendedor ? ' · ' + esc(v.vendedor.nombre) : ''}</small></span>
      <small class="${v.anulada ? 'alerta' : 'pago'}">${v.anulada ? 'Anulada' : L.METODOS.filter(m => v.pago[m]).join(' + ')}</small>${ic('sigue')}</button></li>`).join('')}</ul>`
      : vacio('ventas', filtro ? 'Ninguna venta así este día' : 'Sin ventas este día', 'Elige otro día para ver sus recibos.')}</section>`
    : vacio('ventas', 'Aún no hay ventas', 'La primera aparecerá aquí con su recibo.', `<a class="btn p" href="${raiz}vender">Vender</a>`));
  const ir = dia => { diaVentas = dia >= hoy ? '' : dia; pintar(); };
  if ($('#dia')) $('#dia').onchange = e => ir(e.target.value || hoy);
  clic('[data-salto]', b => ir(textoDia(new Date(a, m - 1, d + Number(b.dataset.salto)))));
  clic('[data-filtro]', b => { filtro = b.dataset.filtro; pintar(); });
  clic('.fila', b => verRecibo(b.dataset.ver));
  clic('#csv', () => bajar('ventas.csv', '\ufeff' + L.csv(L.filasVentas(db.ventas, soyDueno())), 'text/csv'));
}

// ---------- Ajustes y cuentas ----------
const campoClave = (nombre, rotulo, auto = 'new-password') => `<label>${rotulo}<input name="${nombre}" type="password" required autocomplete="${auto}"></label>`;
const campoPin = (nombre, rotulo, id = '') => `<label>${rotulo}<input class="pin" ${id && `id="${id}"`} name="${nombre}" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="off" title="Seis cifras"></label>`;
const pinesNuevos = `${campoPin('pin', 'PIN nuevo (6 cifras)')}${campoPin('repite', 'Repite el PIN')}`;
async function conClave(registro, clave, error = 'La clave no es correcta') {
  const s = A.espera(cuenta);
  if (s) throw new Error(`Demasiados intentos. Espera ${s} s`);
  const bien = cuenta.demo || await A.esClave(clave, registro);
  bien ? A.olvidarFallos(cuenta) : A.anotarFallo(cuenta);
  guardarCuenta(false);
  if (!bien) throw Object.assign(new Error(error), { mal: true });
}

function ajustes() {
  if (!soyDueno()) { ponerRuta('vender'); return pintar(true); }
  const t = db.tienda;
  const campo = (n, rotulo) => `<label>${rotulo}<input name="${n}" maxlength="80" value="${esc(t[n] ?? '')}"></label>`;
  vista.innerHTML = `${cabecera('Ajustes')}<div class="dos">
    <section><h2>Tienda y recibo</h2><form id="f" class="carta campos">${campo('nombre', 'Nombre de la tienda')}
      <div class="par">${campo('nit', 'NIT')}${campo('telefono', 'Teléfono')}</div>${campo('direccion', 'Dirección')}${campo('llave', 'Llave Bre-B (sale en los recordatorios de pago)')}
      <label>Papel de la impresora<select name="papel"><option value="58">58 mm (2")</option><option value="80" ${t.papel === 80 ? 'selected' : ''}>80 mm (3")</option></select></label>
      <p class="error" role="alert"></p><button class="btn p">Guardar cambios</button></form>
      <div class="acciones"><button class="btn" id="dian">¿Debo facturar a la DIAN?</button></div></section>
    <section><h2>Equipo</h2><ul class="lista">${cuenta.usuarios.filter(u => u.rol === 'dueno' || !u.google).map(u => `<li><span class="avatar" aria-hidden="true">${avatar(u)}</span><span class="crece"><b>${esc(u.nombre)}</b><small>${u.rol === 'dueno' ? 'Administra: ve y cambia todo' : 'Vende: cobra y fía'}</small><small class="alerta" data-sin-pin="${esc(u.id)}" ${conPorteria() || esDemo || u.rol === 'dueno' || u.clave || pines()[u.id] ? 'hidden' : ''}>Sin PIN: todavía no puede entrar</small></span>
      ${u.rol === 'dueno' ? '' : `<button class="btn" data-pin="${esc(u.id)}" aria-label="Cambiar el PIN de ${esc(u.nombre)}">Cambiar PIN</button><button class="btn" data-quitar="${esc(u.id)}" aria-label="Quitar a ${esc(u.nombre)}">Quitar</button>`}</li>`).join('')}</ul>
      <div class="acciones"><button class="btn" id="vendedor">${ic('mas')}Agregar persona</button></div>
      ${nube ? `<h3>Equipos con su propia cuenta</h3><div id="equipos" aria-live="polite"><p class="ayuda">Cargando…</p></div>
      <div class="acciones"><button class="btn" id="invitar">${ic('mas')}Invitar un equipo</button></div>` : ''}${conPorteria() ? '<h3 id="accesos-t">Accesos</h3><div id="accesos" aria-live="polite"><p class="ayuda">Cargando…</p></div>' : ''}</section>
    ${!N.hayNube || esDemo ? '' : `<section><h2>Nube</h2><div class="carta campos">${nube
    ? `<p class="ayuda">Guardada en la cuenta <b>${esc(nube.correo)}</b>. Entra con ella en otro equipo y sigue donde quedaste. Puede cobrar en varios equipos a la vez: las ventas se juntan solas.</p><p id="nube-estado" role="status">${esc(estadoNube)}</p>
      <div class="acciones"><button class="btn" id="sinc">${choque ? 'Elegir tienda' : 'Guardar ahora'}</button><button class="btn" id="quitar-equipo">Quitar de este equipo</button></div>`
    : `<p class="ayuda">Une la tienda a tu cuenta de Google: queda guardada en la nube y la abres desde otro equipo. Incluye los nombres y teléfonos de tus clientes.</p><p id="nube-estado" role="status">${esc(estadoNube)}</p>${botonGoogle('Continuar con Google')}`}</div></section>`}
    ${esDemo ? '' : ajustesPagos()}
    <section><h2>Copia de seguridad</h2><div class="carta campos"><p class="ayuda">${nube ? 'La nube guarda lo último. Una copia aparte te deja volver a un día anterior.' : 'Los datos viven solo en este equipo. Descarga una copia cada semana.'} Los PIN no van en la copia.</p>
      <div class="acciones"><button class="btn" id="copia">Descargar copia</button>${hayDanada ? '<button type="button" class="btn" data-danada>Descargar datos dañados</button>' : ''}</div>
      <label>Restaurar desde un archivo<input id="restaurar" type="file" accept=".json,application/json"></label></div></section>
    <section><h2>Borrar la tienda</h2><div class="carta campos"><p class="ayuda">Elimina cuentas, ventas, productos y clientes de este equipo${nube ? ' y de la nube' : ''}.</p>
      <div class="acciones"><button class="btn peligro" id="borrar">Borrar todo</button></div></div></section></div>`;
  alEnviar($('#f'), d => {
    cambiar(db => db.tienda = M.sobre(t, { ...t, ...d, nombre: d.nombre.trim() || 'Mi tienda', llave: d.llave.trim(), papel: Number(d.papel) }, db.tienda));
    pintar();
    aviso('Cambios guardados');
  });
  clic('#dian', guiaDian);
  alAjustarPagos();
  clic('#vendedor', () => dialogo('Agregar persona', `<div class="campos"><p class="ayuda">Podrá cobrar, fiar y recibir abonos. No podrá anular, cambiar precios ni abrir Ajustes.</p>
    <label>Nombre<input name="nombre" required maxlength="40" autocomplete="off"></label>${pinesNuevos}</div>`, async d => {
    soloDueno();
    const nombre = d.nombre.trim();
    if (!nombre) throw new Error('Falta el nombre');
    if (cuenta.usuarios.some(u => u.nombre.toLowerCase() === nombre.toLowerCase())) throw new Error('Ya hay alguien con ese nombre');
    A.revisarPin(d.pin, d.repite);
    const u = { id: nuevoId(), nombre, rol: 'vendedor' };
    if (conPorteria()) await portero('pin', { persona: u.id, nombre, pin: d.pin });
    await guardarPin(u, d.pin);
    cuenta.usuarios.push(u);
    guardarCuenta();
  }, { boton: 'Agregar' }));
  clic('[data-pin]', b => cambiarPinDe(cuenta.usuarios.find(u => u.id === b.dataset.pin)));
  clic('[data-quitar]', b => {
    const u = cuenta.usuarios.find(u => u.id === b.dataset.quitar);
    confirmar(`¿Quitar a ${u.nombre}?`, 'Ya no podrá entrar. Sus ventas se conservan. Si conocía el PIN de otra persona, cámbielo también.', 'Quitar', async () => { if (conPorteria()) await portero('quitar', { persona: u.id }); await guardarPin(u); cuenta.usuarios = cuenta.usuarios.filter(x => x.id !== u.id); guardarCuenta(); });
  });
  alGoogle(vincular);
  if (nube) { pintarEquipos(); clic('#invitar', invitar); }
  if (conPorteria()) pintarAccesos();
  clic('#sinc', async () => { if (!choque) decir('Guardando…'); await sincronizar(); });
  clic('#quitar-equipo', () => confirmar('¿Quitar la tienda de este equipo?', 'En la nube sigue completa. Para volver a abrirla aquí, entra con tu cuenta de Google.', 'Quitar', async () => {
    await sincronizar();
    if (!nube || nube.pendiente || choque) throw new Error('Faltan cambios por subir. Conéctate e inténtalo de nuevo');
    if (!otrosEnEquipo()) await N.salirDeGoogle();
    await olvidarEquipo();
    location.href = '/checkout/';
  }));
  clic('#copia', descargarCopia);
  $('#restaurar').onchange = intentar(async e => {
    const archivo = e.target.files[0];
    e.target.value = '';
    if (!archivo) return;
    let copia;
    try { copia = L.validarCopia(JSON.parse(await archivo.text())); } catch { throw new Error('El archivo no es una copia de Checkout válida'); }
    confirmar('¿Reemplazar los datos?', `La copia tiene ${copia.ventas.length} ventas. ${nube ? 'Las ventas que ya tiene se conservan y se suman las de la copia; productos, clientes y datos de la tienda quedan como en la copia.' : 'Los datos actuales se pierden.'}`, 'Reemplazar', async () => { await restaurar(copia); abiertas = [{ n: 1, items: [] }]; cual = 0; guardarAbiertas(); });
  });
  clic('#borrar', () => dialogo('¿Borrar la tienda?', `<div class="campos"><p class="ayuda">No se puede deshacer. Descarga antes una copia si quieres conservar algo.</p>${!nube && pines()[yo.id] || esDemo ? campoPin('pin', 'Tu PIN') : '<p class="ayuda">Google te pedirá confirmar tu cuenta.</p>'}</div>`, async d => {
    if (!esDemo) {
      await revalidar(d.pin);
      if (nube) {
        clearTimeout(subida);
        await enTurno(async () => {
          const { uid, nid } = nube;
          // El catálogo compartido es de la cuenta: solo se va con su última tienda.
          const quedan = (await N.misNegocios(uid)).some(n => n.nid !== nid && G.duenoDeNid(n.nid) === uid) || (nid !== uid && Boolean(await N.version(uid)));
          await N.borrar(nid, { catalogo: !quedan });
          if (conPorteria()) await portero('borrar'); // al final: si algo falla antes, se puede repetir
          await quitarDeLista(uid, nid);
          await olvidarEquipo();
        });
        if (leerNube()) throw new Error('No se pudo borrar. Inténtelo de nuevo');
        if (!otrosEnEquipo()) await N.salirDeGoogle();
      }
      await olvidarEquipo();
    }
    location.href = '/checkout/';
  }, { boton: 'Borrar todo', peligro: true }));
}

function guiaDian() {
  const D = L.DIAN;
  const orienta = {
    simple: ['Sí debe facturar', 'Los inscritos en el SIMPLE están obligados a expedir factura o documento equivalente. Consulte a su contador cómo hacerlo.'],
    noResponsable: ['Parece no responsable de IVA', 'Según sus respuestas, cumple las condiciones. Las personas naturales no responsables de IVA que las cumplen no están obligadas a expedir factura. Confirme qué dice su RUT.'],
    contador: ['Consulte a su contador', 'Alguna condición no se cumple o no está segura: puede que deba inscribirse como responsable de IVA y facturar.'],
  };
  const form = dialogo('¿Debo facturar a la DIAN?', `<div class="campos"><p class="ayuda">Guía corta para tiendas. No es asesoría tributaria. En 2026, 3.500 UVT son ${L.pesos(D.tope)} (UVT ${L.pesos(D.uvt)}). Para las cifras del año pasado, si están cerca de ese valor, pregunte a su contador con qué UVT se comparan.</p>
    ${D.preguntas.map(([k, t]) => `<label>${t}<select name="${k}"><option value="">Elija</option><option value="si">Sí</option><option value="no">No</option><option value="nose">No sé</option></select></label>`).join('')}
    <div class="campos" id="dian-r" role="status"></div>
    <p class="ayuda">Consultado el ${D.consultado}. Fuentes oficiales: ${D.fuentes.map(([t, u]) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`).join(' · ')}. El recibo de Checkout no es factura electrónica.</p></div>`);
  form.onchange = () => {
    const r = Object.fromEntries(new FormData(form));
    // Lo del SIMPLE decide solo; para lo demás hacen falta todas las respuestas
    const listo = r.simple === 'si' || D.preguntas.every(([k]) => r[k]);
    const [titulo, texto] = listo ? orienta[L.orientarDian(r)] : ['', ''];
    $('#dian-r').innerHTML = listo ? `<p class="vuelto"><strong>${titulo}</strong></p><p>${texto}</p>` : '';
  };
}

function miCuenta() {
  dialogo(yo.nombre, `<p class="ayuda">${rolDe(yo)} en ${esc(db.tienda.nombre)}</p><div class="campos opciones">
    ${puedeCambiar() ? '<button type="button" class="btn" id="c-negocio">Cambiar de negocio</button>' : ''}
    ${soyDueno() ? `<a class="btn" href="${raiz}ajustes">Ajustes de la tienda</a>` : ''}${sePuedeInstalar() ? '<button type="button" class="btn" id="c-app">Instalar app</button>' : ''}
    <button type="button" class="btn" id="c-pin">Cambiar mi PIN</button><button type="button" class="btn" id="c-salir">Cerrar sesión</button></div>`);
  $$('a', dlg).forEach(a => a.onclick = () => dlg.close());
  $('#c-salir').onclick = () => salir();
  clic('#c-negocio', menuNegocios, dlg);
  clic('#c-app', async () => { dlg.close(); await instalar(); }, dlg);
  $('#c-pin').onclick = () => dialogo('Cambiar mi PIN', `<div class="campos">${campoPin('actual', 'PIN actual')}${pinesNuevos}</div>`, async d => {
    A.revisarPin(d.pin, d.repite);
    if (conPorteria()) ponerPase(await portero('pin', { persona: idDe(yo), actual: d.actual, pin: d.pin }));
    else await conClave(pines()[yo.id], d.actual, 'El PIN actual no es correcto');
    await guardarPin(yo, d.pin);
    return () => aviso('PIN guardado');
  }, { boton: 'Guardar PIN' });
}
function cambiarPinDe({ id, nombre }, propia = false) {
  dialogo(`PIN de ${nombre}`, `<div class="campos"><p class="ayuda">El anterior deja de servir y se cierra su sesión.</p>${pinesNuevos}</div>`, async d => {
    soloDueno();
    A.revisarPin(d.pin, d.repite);
    if (conPorteria()) await portero('pin', { persona: id, nombre, propia, pin: d.pin });
    if (!propia) await guardarPin({ id }, d.pin);
    return () => aviso('PIN guardado: dígaselo solo a esa persona');
  }, { boton: 'Guardar PIN' });
}

// Ajustes → Equipo → Accesos: equipos, redes y entradas.
const QUE = { entro: 'Entró', fallo: 'PIN equivocado', equipo: 'Equipo nuevo, sin aprobar', bloqueado: 'Intentó entrar en un equipo bloqueado', red: 'Entró desde una red nueva', 'sin-internet': 'Entró sin internet', 'sin-internet-fallo': 'PIN equivocado, sin internet', pin: 'PIN cambiado', reinicio: 'Pidió cambiar el PIN sin el código' };
async function pintarAccesos() {
  const caja = $('#accesos');
  let r;
  try { r = await portero('panel'); }
  catch (e) { return void (caja.textContent = e.message); }
  if (!caja.isConnected) return;
  const boton = (op, id, texto, de, c = '') => `<button type="button" class="btn ${c}" data-op="${op}" data-id="${esc(id)}" aria-label="${texto}: ${esc(de)}">${texto}</button>`;
  const fila = (nombre, detalle, resto) => `<li class="acceso"><span class="crece"><b>${esc(nombre)}</b><small>${esc(detalle)}</small></span>${resto}</li>`;
  const visto = x => `${x.quien || 'Alguien'} · ${fechaHora(x.visto)}`;
  const esperan = [...r.equipos.filter(e => e.estado === 'espera').map(e => fila(e.nombre, `Equipo nuevo · ${visto(e)}`, boton('ok', e.id, 'Aprobar', e.nombre, 'p') + boton('bloquea', e.id, 'Bloquear', e.nombre))),
    ...r.redes.filter(x => x.estado === 'espera').map(x => fila(`Red ${x.id}`, `Red nueva · ${visto(x)}`, boton('red', x.id, 'Aprobar', x.id, 'p') + boton('sin-red', x.id, 'Quitar', x.id)))];
  const equipos = r.equipos.filter(e => e.estado !== 'espera').map(e => fila(e.nombre, `${e.este ? 'Este equipo · ' : ''}${e.estado === 'bloqueado' ? 'Bloqueado · ' : ''}${visto(e)}`,
    e.este ? '' : e.estado === 'bloqueado' ? boton('ok', e.id, 'Desbloquear', e.nombre) + boton('olvida', e.id, 'Quitar', e.nombre)
      : `${boton('bloquea', e.id, 'Bloquear equipo', e.nombre)}<label class="casilla"><input type="checkbox" data-libre="${esc(e.id)}" ${e.libre ? 'checked' : ''}>Ver pagos desde cualquier red</label>`));
  const redes = r.redes.filter(x => x.estado === 'ok').map(x => fila(x.id, `${x.esta ? 'Esta red · ' : ''}${visto(x)}`, x.esta ? '' : boton('sin-red', x.id, 'Quitar', x.id)));
  const lista = l => `<ul class="lista">${l.join('')}</ul>`;
  const abiertos = $$('details', caja).map(d => d.open);
  caja.innerHTML = `${esperan.length ? `<p class="alerta" role="status"><b>Por aprobar</b></p>${lista(esperan)}` : ''}${lista(equipos)}
    <details><summary>Redes aprobadas (${redes.length})</summary><p class="ayuda">Desde otra red se puede vender, pero no ver los pagos hasta que la apruebe. Los datos móviles cambian de red: en ese celular marque «Ver pagos desde cualquier red».</p>${lista(redes)}</details>
    <details><summary>Últimas entradas</summary><p class="ayuda">Se guardan 90 días. Dígaselo a su equipo.</p>${lista(r.entradas.map(e => fila(`${e.nombre} · ${QUE[e.que] || e.que}`, [fechaHora(e.hora), e.equipo, e.ip].filter(Boolean).join(' · '), '')))}</details>
    <div class="acciones"><button type="button" class="btn" id="cerrar-todas">Cerrar todas las sesiones</button></div>`;
  $$('details', caja).forEach((d, i) => d.open = abiertos[i]);
  for (const u of cuenta.usuarios) { const x = $(`[data-sin-pin="${CSS.escape(u.id)}"]`); if (x) x.hidden = u.rol === 'dueno' || r.personas.includes(idDe(u)); }
  const OPS = { ok: id => ['equipo', { id, estado: 'ok' }], bloquea: id => ['equipo', { id, estado: 'bloqueado' }], olvida: id => ['equipo', { id, quitar: true }], red: id => ['red', { id }], 'sin-red': id => ['red', { id, quitar: true }] };
  const hacer = async (op, datos) => { soloDueno(); await portero(op, datos); await Promise.all([pintarAccesos(), mirarEstado()]); };
  clic('[data-op]', b => hacer(...OPS[b.dataset.op](b.dataset.id)), caja);
  $$('[data-libre]', caja).forEach(x => x.onchange = intentar(() => hacer('equipo', { id: x.dataset.libre, estado: 'ok', libre: x.checked })));
  clic('#cerrar-todas', () => confirmar('¿Cerrar todas las sesiones?', 'Todos, también usted, tendrán que escribir su PIN. Las ventas a medias no se pierden.', 'Cerrar todas', async () => { soloDueno(); await portero('cerrar'); return () => bloquear(); }), caja);
}
const porAprobar = document.createElement('p');
porAprobar.className = 'demo';
porAprobar.setAttribute('role', 'status');
$('.cuerpo').prepend(porAprobar);
function pintarAprobar() {
  const n = yo && soyDueno() && pase()?.pendientes || 0;
  porAprobar.hidden = !n;
  poner(porAprobar, n ? `${n === 1 ? 'Hay un acceso nuevo' : `Hay ${n} accesos nuevos`} por aprobar. <a href="${raiz}ajustes">Revisar</a>` : '');
  if (n) $('a', porAprobar).onclick = () => setTimeout(() => $('#accesos-t')?.scrollIntoView());
}

// ---------- Acceso ----------
const escenaAcceso = `<aside class="escena" aria-hidden="true"><img src="/checkout/icono-512.png" alt="" width="300" height="300"><p>Aquí todo se dice en grande</p></aside><div class="entrada"></div>`;
let paso = 0; // cambia con cada pantalla: lo que llegue tarde para la anterior se descarta
function pantalla(titulo, texto, html) {
  paso++;
  if (!$('.entrada')) $('#acceso').innerHTML = escenaAcceso;
  $('.entrada').innerHTML = `<div><a class="logo" href="/checkout/"><img src="/checkout/simbolo.svg" alt="" width="44" height="44">Checkout</a><header><h1>${titulo}</h1><p class="ayuda">${texto}</p></header>${html}</div>`;
  return $('.entrada form');
}
const pie = boton => `<p class="error" role="alert"></p><button class="btn p grande">${boton}</button>`;
const volver = texto => `<button type="button" class="enlace" id="otro">${ic('atras')}${texto}</button>`;

// Con la cuenta del dueño entran él y quien atiende con él; cada invitado, solo en su equipo.
const personas = () => cuenta.usuarios.filter(u => !nube || (u.google ? u.google === nube.uid : nube.rol !== 'miembro'));
function acceso() {
  if (convite) return pantallaInvitacion();
  if (nube?.fuera) return pantallaFuera();
  if (!cuenta && nube) return bajarTienda();
  if (!cuenta) return N.hayNube && !esDemo ? bienvenida() : crearTienda();
  // En el equipo de un invitado solo entra esa persona.
  if (nube?.rol === 'miembro') usuarioPropio();
  const hay = personas();
  if (hay.length === 1) return pedirPin(hay[0]);
  pantalla('¿Quién atiende?', esc(db.tienda.nombre), `<div class="perfiles">${hay.map(u => `<button data-u="${esc(u.id)}"><span class="avatar" aria-hidden="true">${avatar(u)}</span><span>${esc(u.nombre)}<small>${rolDe(u)}</small></span></button>`).join('')}</div>`);
  clic('[data-u]', b => pedirPin(cuenta.usuarios.find(u => u.id === b.dataset.u)), $('#acceso'));
}

function bienvenida() {
  pantalla('Abre tu tienda', 'Entra con tu cuenta de Google para crear tu negocio o seguir con el que ya tienes.', `<div class="dos-vias">${botonGoogle('Continuar con Google')}
    <p class="ayuda">Tu tienda queda guardada en la nube, en un espacio que solo abre tu cuenta. Incluye los datos de tus clientes.</p></div>
    <div class="enlaces"><button type="button" class="enlace" id="local">Seguir sin cuenta, solo en este equipo</button><button type="button" class="enlace" id="invitado">Tengo una invitación</button><a class="enlace" href="/checkout/demo">Ver la demostración</a></div>`);
  alGoogle(empezarConGoogle);
  $('#invitado').onclick = () => {
    const form = pantalla('Tengo una invitación', 'La crea quien administra la tienda, en Ajustes.', `<form>${campoCodigo}${pie('Revisar')}</form>${volver('Volver')}`);
    $('#otro').onclick = bienvenida;
    alEnviar(form, d => { convite = leerCodigo(d.codigo); arrancar(); });
  };
  $('#local').onclick = () => crearTienda();
}

// Las pantallas del PIN terminan en fin(r, pin): abrir el turno o, en un equipo nuevo, bajar antes la tienda.
const enlacesPin = (mas = '') => `<div class="enlaces">${!cuenta ? volver('Cancelar') : personas().length > 1 ? volver('Cambiar de persona') : ''}${mas}</div>`;
function alVolver() {
  if ($('#otro')) $('#otro').onclick = intentar(async () => { if (cuenta) return acceso(); await olvidarEquipo(); location.href = raiz + 'entrar'; });
}
function pedirPin(u, fin = (r, pin) => abrirTurno(u, r, pin)) {
  if (esDemo || pines()[u.id]) return escribirPin(u, fin);
  if (!conPorteria()) return primerPin(u, fin);
  pantalla(`Hola, ${esc(u.nombre)}`, 'Un momento…', enlacesPin());
  alVolver();
  const aqui = paso;
  portero('mira', { persona: idDe(u) }).then(r => {
    if (aqui !== paso) return;
    if (r.pin) return escribirPin(u, fin);
    if (propio(u)) return crearPin(u, fin);
    pantalla(`Hola, ${esc(u.nombre)}`, 'Todavía no tienes PIN. Quien administra lo pone en Ajustes → Equipo.', enlacesPin());
    alVolver();
  }).catch(async e => {
    if (aqui !== paso) return;
    if (e.codigo === 'google') return conGoogle(() => pedirPin(u, fin));
    if (e.codigo === 'fuera' && await sinAcceso().catch(() => false)) return;
    if (aqui !== paso) return;
    pantalla(`Hola, ${esc(u.nombre)}`, esc(e.message), `<button type="button" class="btn p grande" id="reintentar">Reintentar</button>${enlacesPin()}`);
    $('#reintentar').onclick = () => pedirPin(u, fin);
    alVolver();
  });
}
function alPin(form, u, fin) {
  const campo = form.elements.pin;
  alEnviar(form, async d => {
    try { await probarPin(u, d.pin, fin); } catch (e) { campo.value = ''; campo.focus(); throw e; }
  });
  campo.oninput = () => { if (/^\d{6}$/.test(campo.value) && !$('button:not([type=button])', form).disabled) form.requestSubmit(); };
  campo.focus();
}
function escribirPin(u, fin) {
  const olvido = u.rol === 'dueno' && (esDemo || conPorteria() || cuenta?.recuperacion);
  const form = pantalla(`Hola, ${esc(u.nombre)}`, esDemo ? 'Escribe tu PIN para abrir tu turno. En la demostración sirve cualquiera.' : 'Escribe tu PIN para abrir tu turno.', `<form>${campoPin('pin', 'PIN')}${pie('Entrar')}</form><div id="sin-google"></div>
    ${enlacesPin(olvido ? '<button type="button" class="enlace" id="olvido">Olvidé mi PIN</button>' : '')}
    ${u.rol === 'dueno' ? '' : '<p class="ayuda">¿Olvidaste tu PIN? Quien administra puede ponerte otro.</p>'}${avisoRegistro()}`);
  alPin(form, u, fin);
  alVolver();
  if (olvido) $('#olvido').onclick = () => recuperar(u, fin);
  const aqui = paso;
  // Sin la cuenta de Google abierta se puede vender con el PIN, pero nada llega a la nube.
  if (nube && navigator.onLine) N.sesion().then(uid => {
    if (aqui !== paso || uid === nube.uid) return;
    $('#sin-google').innerHTML = `<p class="ayuda">Se cerró la cuenta ${esc(nube.correo)} en este equipo.</p>${botonGoogle('Entrar con Google')}`;
    alGoogle(g => { suCuenta(g); $('#sin-google').innerHTML = ''; form.elements.pin.focus(); });
  }, () => {});
}
const avisoRegistro = () => conPorteria() ? '<p class="ayuda">Cada entrada queda registrada para quien administra: hora, equipo y red (IP). Se borra a los 90 días.</p>' : '';
const suCuenta = g => { if (g.uid !== nube.uid) throw new Error(`Entra con la cuenta ${nube.correo}`); };
function conGoogle(seguir) {
  pantalla('Confirma que eres tú', `Entra con la cuenta ${esc(nube.correo)}.`, `${botonGoogle('Entrar con Google')}${enlacesPin()}`);
  alVolver();
  alGoogle(g => { suCuenta(g); return seguir(); });
}
function crearPin(u, fin) {
  const form = pantalla('Crea tu PIN', 'Seis cifras para abrir tu turno. No lo compartas: cada entrada queda a tu nombre.', `<form>${pinesNuevos}${pie('Crear PIN')}</form>${enlacesPin()}${avisoRegistro()}`);
  alVolver();
  const crear = async pin => {
    let r;
    try { r = await portero('crear', { pin, nombre: u.nombre, equipo: await P.nombreEquipo() }); }
    catch (e) {
      if (e.codigo === 'google') return conGoogle(() => crear(pin));
      if (e.codigo === 'bloqueado') return equipoBloqueado();
      if (e.codigo === 'ya') return escribirPin(u, fin);
      throw e;
    }
    if (r.espera) return enEspera(u, pin, fin);
    r.codigo ? mostrarCodigo(r.codigo, () => fin(r, pin)) : fin(r, pin);
  };
  alEnviar(form, d => { A.revisarPin(d.pin, d.repite); return crear(d.pin); });
}
function enEspera(u, pin, fin) {
  const dueno = u.rol === 'dueno';
  pantalla('Falta aprobar este equipo', dueno ? 'Es la primera vez que entras aquí. Confirma con Google que eres tú.' : 'Es la primera vez que se usa. Quien administra lo aprueba en Ajustes → Equipo → Accesos.',
    `${dueno ? botonGoogle('Entrar con Google') : '<p class="error" role="alert"></p><button type="button" class="btn p grande" id="reintentar">Ya lo aprobó</button>'}${enlacesPin()}`);
  alVolver();
  if (dueno) return alGoogle(g => { suCuenta(g); return probarPin(u, pin, fin); });
  $('#reintentar').onclick = intentar(async () => {
    const aqui = paso;
    await probarPin(u, pin, fin);
    if (paso === aqui + 1 && $('#reintentar')) aviso('Todavía no lo aprueban');
  });
}
// Sin portería: el PIN vive solo en este equipo.
function primerPin(u, fin) {
  const vieja = Boolean(u.clave), google = !vieja && u.google && N.hayNube;
  if (google) {
    pantalla(`Hola, ${esc(u.nombre)}`, 'Entra con tu cuenta de Google para crear tu PIN en este equipo.', `${botonGoogle('Entrar con Google')}${enlacesPin()}`);
    alGoogle(g => { if (g.uid !== u.google) throw new Error('Esa no es la cuenta de Google de esta tienda'); elegir(); });
    return alVolver();
  }
  if (vieja) return elegir();
  pantalla(`Hola, ${esc(u.nombre)}`, 'Todavía no tienes PIN en este equipo. Quien administra lo pone en Ajustes → Equipo.', enlacesPin(u.rol === 'dueno' && cuenta.recuperacion ? '<button type="button" class="enlace" id="olvido">Tengo el código de recuperación</button>' : ''));
  if ($('#olvido')) $('#olvido').onclick = () => recuperar(u, fin);
  alVolver();
  function elegir() {
    const form = pantalla('Crea tu PIN', vieja ? 'Ahora se entra con un PIN de 6 cifras. Escribe tu clave por última vez.' : 'Seis cifras para abrir tu turno en este equipo.', `<form>${vieja ? campoClave('clave', 'Tu clave de antes', 'current-password') : ''}${pinesNuevos}${pie('Crear PIN')}</form>
      ${enlacesPin(vieja && u.rol === 'dueno' && cuenta.recuperacion ? '<button type="button" class="enlace" id="olvido">Olvidé mi clave</button>' : '')}`);
    if ($('#olvido')) $('#olvido').onclick = () => recuperar(u, fin);
    alVolver();
    alEnviar(form, async d => {
      A.revisarPin(d.pin, d.repite);
      if (vieja) await conClave(u.clave, d.clave);
      await guardarPin(u, d.pin);
      if (vieja && !nube) { delete u.clave; guardarCuenta(); } // con nube la usan los demás equipos para crear el suyo
      fin(null, d.pin);
    });
  }
}

function recuperar(u, fin) {
  const nubeSi = conPorteria();
  const form = pantalla('Cambia tu PIN', nubeSi ? 'Con el código que guardaste cambia ahora mismo. Si no lo tienes, déjalo vacío: podrás cambiarlo en 24 horas, y se cancela si alguien entra antes con el PIN actual.' : 'Escribe el código que guardaste al crear la tienda y elige un PIN nuevo.', `<form>
    <label>Código de recuperación<input name="codigo" ${nubeSi ? '' : 'required'} autocomplete="off" autocapitalize="characters" placeholder="XXXX-XXXX-XXXX-XXXX"></label>${pinesNuevos}${pie('Cambiar PIN y entrar')}</form>
    ${volver('Volver')}`);
  $('#otro').onclick = () => pedirPin(u, fin);
  const cambiar = async d => {
    let r;
    try { r = await portero('recuperar', { pin: d.pin, codigo: d.codigo.trim(), equipo: await P.nombreEquipo() }); }
    catch (e) { if (e.codigo === 'google') return conGoogle(() => cambiar(d)); throw e; }
    if (r.codigo) return mostrarCodigo(r.codigo, () => fin(r, d.pin));
    pantalla('Falta un día', `Vuelve aquí el ${fechaHora(r.desde)} y repite el cambio. Si entras antes con tu PIN de siempre, se cancela.`, volver('Volver'));
    $('#otro').onclick = () => pedirPin(u, fin);
  };
  alEnviar(form, async d => {
    A.revisarPin(d.pin, d.repite);
    if (nubeSi) return cambiar(d);
    await conClave(cuenta.recuperacion, A.limpiarCodigo(d.codigo), 'El código no es correcto');
    await guardarPin(u, d.pin);
    delete u.clave;
    mostrarCodigo(await codigoLocal(), () => fin(null, d.pin));
  });
}
async function codigoLocal() {
  const codigo = A.nuevoCodigo(); // cada código sirve una sola vez
  cuenta.recuperacion = await A.guardarClave(A.limpiarCodigo(codigo));
  guardarCuenta();
  return codigo;
}
function mostrarCodigo(codigo, seguir) {
  const form = pantalla('Guarda este código', 'Sirve para entrar si olvidas tu PIN. No se vuelve a mostrar.', `<form><p class="codigo">${codigo}</p>
    <div class="acciones"><button type="button" class="btn" id="copiar">Copiar código</button></div>${pie('Ya lo guardé')}</form>`);
  $('#copiar').onclick = intentar(async () => { await navigator.clipboard.writeText(codigo); aviso('Código copiado'); });
  alEnviar(form, seguir);
}

function crearTienda(g) { // g: cuenta de Google, o nada si la tienda queda solo en este equipo
  const previa = !esDemo && db.ventas.length + db.productos.length > 0;
  const form = pantalla('Crea tu tienda', previa ? 'Se quedan los productos y ventas que ya tienes en este equipo.' : g ? `Se guardará en la cuenta ${esc(g.correo)}.` : 'Toma un minuto. La cuenta separa turnos y cuida tus precios. No pide correo ni internet.', `<form>
    <label>Nombre de la tienda<input name="tienda" required maxlength="80" autocomplete="organization" value="${esc(previa && db.tienda.nombre !== 'Mi tienda' ? db.tienda.nombre : '')}"></label>
    <label>Tu nombre<input name="nombre" required maxlength="40" autocomplete="${g ? 'name' : 'username'}" value="${esc(g?.nombre.slice(0, 40) || '')}"></label>${g ? '' : pinesNuevos}${pie('Crear tienda')}</form>
    ${N.hayNube && !esDemo ? volver('Volver') : '<a class="enlace" href="/checkout/demo">Probar sin cuenta</a>'}`);
  if ($('#otro')) $('#otro').onclick = bienvenida;
  alEnviar(form, async d => {
    const nombre = d.nombre.trim();
    if (!nombre || !d.tienda.trim()) throw new Error('Faltan los nombres');
    if (!g) A.revisarPin(d.pin, d.repite);
    if (!esDemo && localStorage.getItem(CUENTA)) return location.reload(); // otra pestaña se adelantó
    const u = { id: nuevoId(), nombre, rol: 'dueno', ...(g && { google: g.uid }) };
    cambiar(db => db.tienda.nombre = d.tienda.trim());
    cuenta = { v: 1, usuarios: [u] };
    if (g) {
      guardarCuenta(false);
      guardarNube({ nid: g.uid, uid: g.uid, correo: g.correo, rol: 'dueno', equipo: '', version: null, pendiente: 1 });
      return pedirPin(u);
    }
    await guardarPin(u, d.pin);
    mostrarCodigo(await codigoLocal(), () => abrirTurno(u, null, d.pin));
  });
}

// ---------- navegación ----------
const PANTALLAS = { inicio, vender, productos, fiado, ventas, caja, pagos, ajustes };
const PESTANAS = [['inicio', 'hoy', 'Hoy'], ['vender', 'vender', 'Vender'], ['productos', 'productos', 'Productos'], ['fiado', 'fiado', 'Fiado'], ['ventas', 'ventas', 'Ventas'], ['pagos', 'pagos', 'Pagos'], ['caja', 'caja', 'Caja']];
const EN_BARRA = ['vender', 'pagos', 'fiado', 'caja'];
const pantallaDe = (ruta = location.pathname) => ruta.startsWith(raiz) && Object.hasOwn(PANTALLAS, ruta.slice(raiz.length)) ? ruta.slice(raiz.length) : null;
const casa = () => soyDueno() ? 'inicio' : 'vender';
const ponerRuta = nombre => history.replaceState(null, '', raiz + nombre);
function pintar(entra = false) {
  const leyendo = !entra && escaner.isConnected; // al guardar se repinta la misma pantalla: la cámara sigue
  if (!leyendo) pararCamara();
  const nombre = pantallaDe() || casa();
  vista.classList.toggle('entra', entra);
  const sec = id => !EN_BARRA.includes(id);
  $('nav').classList.remove('abierto');
  const marca = `<img src="/checkout/simbolo.svg" alt="" width="40" height="40"><span>${esc(db.tienda.nombre)}</span>`;
  $('nav').innerHTML = `${puedeCambiar() ? `<button type="button" class="marca" data-negocios aria-haspopup="dialog">${marca}<span aria-hidden="true">▾</span><span class="solo-voz">: cambiar de negocio</span></button>` : `<div class="marca">${marca}</div>`}
    ${PESTANAS.map(([id, icono, texto]) => `<a href="${raiz}${id}" ${sec(id) ? 'class="sec"' : ''} ${id === nombre ? 'aria-current="page"' : ''}>${ic(icono)}${texto}</a>`).join('')}
    <button class="mas ${sec(nombre) && PESTANAS.some(p => p[0] === nombre) ? 'aqui' : ''}" aria-expanded="false">${ic('mas')}Más</button>
    <button class="quien" data-yo><span class="avatar" aria-hidden="true">${avatar(yo)}</span><span>${esc(yo.nombre)}<small>${rolDe(yo)}</small></span></button>`;
  PANTALLAS[nombre]();
  pintarAprobar();
  clic('[data-yo]', miCuenta, document);
  clic('nav .mas', b => b.setAttribute('aria-expanded', $('nav').classList.toggle('abierto')), document);
  clic('[data-negocios]', menuNegocios, document);
  if (leyendo && $('#escaner')) ponerEscaner();
  programar();
}
function arrancar(ver = acceso) {
  pararCamara();
  if (!pantallaDe() && !(creando && !cuenta)) ponerRuta(yo ? casa() : 'entrar');
  const dentro = Boolean(yo) && !convite && !nube?.fuera;
  $('#acceso').hidden = dentro;
  $('#app').hidden = !dentro;
  $('#demo').hidden = !esDemo;
  if (bloqueado) quitarCandado();
  if (dentro) { $('#acceso').innerHTML = ''; pintar(true); } else { vista.innerHTML = ''; ver(); }
  if (!yo) $('.entrada')?.insertAdjacentHTML('beforeend', tarjetaDanada());
  verPendientes();
  scrollTo(0, 0);
}
const mostrar = () => { if (!yo || $('#app').hidden) return; dlg.close(); pintar(true); scrollTo(0, 0); };
addEventListener('popstate', mostrar);
addEventListener('keydown', e => { if (e.key === 'Escape' && $('nav.abierto')) { $('nav .mas').click(); $('nav .mas').focus(); } });
document.addEventListener('click', e => {
  const a = e.target.closest('a');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey || a.origin !== location.origin || !pantallaDe(a.pathname)) return;
  e.preventDefault();
  if (a.pathname !== location.pathname) history.pushState(null, '', a.pathname);
  mostrar();
});
arrancar();
if (avisoInicial) aviso(avisoInicial);
// La copia dañada que no cupo en localStorage se busca sin frenar el arranque.
if (!esDemo && !hayDanada) alm.danada().then(d => { if (d) { hayDanada = true; repintar(); } }, () => {});
if (!esDemo) navigator.storage?.persist?.();
if (nube) sincronizar();
mirarEstado();
addEventListener('online', sincronizar);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar(); });
dlg.addEventListener('close', () => setTimeout(() => { resolverChoque(); if (porPintar) repintar(); verPendientes(); }));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/checkout/sw.js');
