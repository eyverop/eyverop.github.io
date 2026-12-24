import * as L from './logica.js';
import * as A from './acceso.js';
import { cuentaDemo, demo } from './demo.js';
import * as N from './nube.js';
import * as C from './camara.js';
import * as K from './catalogo.js';
import * as T from './correo.js';
import { BILLETES, MONEDAS, PIEZAS, darVuelto, estado, mover, movimientos, sumar } from './caja.js';
import { ic, icGoogle } from './iconos.js';

// Sin HTTPS no hay cuentas, cámara ni modo sin conexión: mientras eyver.top no tenga certificado, la app se abre en Firebase.
if (location.hostname === 'eyver.top' && !isSecureContext) location.replace('https://checkoutya.web.app' + location.pathname.slice('/checkout'.length));

const CLAVE = 'checkout';
const CUENTA = 'checkout-cuenta';
const SESION = 'checkout-sesion'; // quién entró: queda en el dispositivo hasta pulsar Salir
const NUBE = 'checkout-nube';
const CAMARA = 'checkout-camara';
const ABIERTAS = 'checkout-abiertas'; // cuentas sin cobrar: siguen ahí al recargar o cambiar de turno
const COMPARTIR = 'checkout-compartir'; // productos por publicar cuando haya internet
// Datos guardados cuando la app se llamaba Cuadra. Se quita antes de poner: las dos copias a la vez podrían no caber.
for (const k of ['', '-cuenta', '-nube']) {
  const v = localStorage.getItem('cuadra' + k);
  if (v !== null && localStorage.getItem(CLAVE + k) === null) { localStorage.removeItem('cuadra' + k); localStorage.setItem(CLAVE + k, v); }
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

// ---------- datos ----------
// shortcut: localStorage (~5 MB, miles de ventas); pasar a IndexedDB cuando se llene.
let db = cargar();
function cargar() {
  if (esDemo) return demo();
  const crudo = localStorage.getItem(CLAVE);
  if (!crudo) return L.PRUEBA_VACIA();
  try { return L.validarCopia(JSON.parse(crudo)); }
  catch {
    localStorage.setItem(CLAVE + '-danada-' + Date.now(), crudo); // no se pierde nada
    setTimeout(() => aviso('Los datos guardados estaban dañados; se apartó una copia.'));
    return L.PRUEBA_VACIA();
  }
}
// Aplica un cambio y lo guarda; si no cabe en disco, lo deshace.
function cambiar(fn) {
  const antes = JSON.stringify(db);
  try {
    const r = fn(db);
    if (!esDemo) localStorage.setItem(CLAVE, JSON.stringify(db));
    marcar();
    return r;
  } catch (e) {
    db = JSON.parse(antes);
    throw e.name === 'QuotaExceededError' ? new Error('No hay espacio: descarga una copia en Ajustes') : e;
  }
}

let cuenta = creando ? null : esDemo ? cuentaDemo() : JSON.parse(localStorage.getItem(CUENTA));
let yo = esDemo ? (creando || location.pathname === '/checkout/demo/entrar' ? null : cuenta.usuarios[0]) : cuenta?.usuarios.find(u => u.id === localStorage.getItem(SESION)) || null;
const rolDe = u => u.rol === 'dueno' ? 'Administra' : 'Vende';
const soyDueno = () => yo?.rol === 'dueno';
const guardarCuenta = (subir = true) => {
  if (esDemo) return;
  localStorage.setItem(CUENTA, JSON.stringify(cuenta));
  if (subir) marcar();
};
let porGoogle = false; // entró con Google en este turno: puede cambiar su clave sin saber la anterior
function entrar(u, google = false) {
  yo = u;
  porGoogle = google;
  if (!esDemo) localStorage.setItem(SESION, u.id);
  if (!pantallaDe()) ponerRuta(casa());
  arrancar();
}
function salir() {
  yo = null;
  if (!esDemo) localStorage.removeItem(SESION);
  dlg.close();
  ponerRuta('entrar');
  arrancar();
}
addEventListener('storage', e => {
  if (esDemo) return;
  if (e.key === NUBE) nube = leerNube();
  if (e.key === CLAVE) { db = cargar(); if (yo && !dlg.open) pintar(); }
  if (e.key === CUENTA) {
    cuenta = JSON.parse(localStorage.getItem(CUENTA));
    if (!yo) return;
    yo = cuenta?.usuarios.find(u => u.id === yo.id);
    if (!yo) salir();
  }
});

// ---------- nube ----------
// nube = { uid, correo, version, pendiente }: de quién es, qué versión tiene este equipo y cuántos cambios faltan por subir.
const leerNube = () => esDemo || !N.hayNube ? null : JSON.parse(localStorage.getItem(NUBE));
let nube = leerNube();
let estadoNube = '';
let choque = false;
let subida;
const guardarNube = x => { nube = x; x ? localStorage.setItem(NUBE, JSON.stringify(x)) : localStorage.removeItem(NUBE); };
function decir(texto) { estadoNube = texto; if ($('#nube-estado')) $('#nube-estado').textContent = texto; }
function marcar() {
  if (!leerNube()) return;
  guardarNube({ ...leerNube(), pendiente: (leerNube().pendiente || 0) + 1 });
  clearTimeout(subida);
  subida = setTimeout(sincronizar, 1500);
}
// Los intentos fallidos son de este equipo: no viajan.
const paquete = () => { const { fallos, bloqueo, ...c } = cuenta; return { db, cuenta: c }; };
// Una sola pestaña a la vez, para que no choquen entre ellas.
const enTurno = fn => navigator.locks.request(NUBE, async () => { nube = leerNube(); return nube && fn(); });
async function sincronizar() {
  if (!leerNube()) return;
  if (!navigator.onLine) return decir('Sin internet: se guarda aquí y se sube al volver.');
  try {
    await enTurno(async () => {
      const actual = await N.version(nube.uid);
      if (actual === nube.version) {
        if (nube.pendiente) await subirTienda(nube.version);
      } else if (!actual) {
        guardarNube(null);
        return decir('Esta tienda se borró de la nube. Aquí sigue completa.');
      } else if (nube.pendiente) throw Object.assign(new Error(), { choque: true });
      else if (dlg.open) return; // hay algo a medio escribir: se trae en la próxima vuelta
      else aplicar(await N.traer(nube.uid));
      choque = false;
      decir('Al día en la nube.');
    });
    await publicar();
  } catch (e) {
    if (!e.choque) return decir(e.message);
    choque = true;
    decir('Esta tienda cambió en otro equipo. Falta elegir con cuál seguir.');
    resolverChoque();
  }
}
async function subirTienda(anterior) {
  const van = nube.pendiente;
  const version = await N.subir(nube.uid, paquete(), anterior);
  const quedan = (leerNube()?.pendiente || 0) - van; // lo que se vendió mientras subía
  guardarNube({ ...nube, version, pendiente: Math.max(0, quedan) });
  if (quedan > 0) subida = setTimeout(sincronizar, 1500);
}
// Cambia lo de este equipo por lo de la nube.
function aplicar(remota) {
  if (!remota) throw new Error('La tienda ya no está en la nube');
  const datos = L.validarCopia(remota.db);
  if (!remota.cuenta?.usuarios?.length) throw new Error('La tienda de la nube está incompleta');
  const { fallos = 0, bloqueo = 0 } = cuenta || {};
  localStorage.setItem(CLAVE, JSON.stringify(datos));
  db = datos;
  cuenta = { ...remota.cuenta, fallos, bloqueo };
  localStorage.setItem(CUENTA, JSON.stringify(cuenta));
  guardarNube({ ...nube, version: remota.version, pendiente: 0 });
  if (!yo) return;
  yo = cuenta.usuarios.find(u => u.id === yo.id) || (yo.google ? duenoDe(yo.google) : null);
  yo ? pintar() : salir();
}
const duenoDe = uid => cuenta.usuarios.find(u => u.rol === 'dueno' && u.google === uid);
const copiaDe = (datos, cual) => bajar(`checkout-${cual}-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(datos), 'application/json');
function resolverChoque() {
  if (!choque || dlg.open || !yo) return;
  if (!soyDueno()) return aviso('La tienda cambió en otro equipo. Quien administra debe entrar y elegir.');
  const via = (valor, titulo, texto) => `<label class="via"><input type="radio" name="cual" value="${valor}" required><b>${titulo}</b><small>${texto}</small></label>`;
  dialogo('¿Con cuál tienda sigues?', `<div class="campos"><p class="ayuda">Hubo cambios aquí y en otro equipo a la vez. La que no elijas se descarga como copia, para que no pierdas ventas.</p>
    <div class="dos-vias">${via('nube', 'La de la nube', 'Lo último que guardó el otro equipo')}${via('equipo', 'La de este equipo', `${db.ventas.length} ventas y ${db.productos.length} productos`)}</div></div>`, async d => {
    await enTurno(async () => {
      const remota = await N.traer(nube.uid);
      if (d.cual === 'nube') { const aqui = db; aplicar(remota); copiaDe(aqui, 'este-equipo'); }
      else { await subirTienda(remota?.version); if (remota) copiaDe(remota.db, 'nube'); }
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
  const remota = await N.traer(g.uid);
  if (!remota) return crearTienda(g);
  const aqui = db;
  guardarNube({ uid: g.uid, correo: g.correo });
  try { aplicar(remota); } catch (e) { guardarNube(null); throw e; }
  if (aqui.ventas.length + aqui.productos.length) { copiaDe(aqui, 'este-equipo'); aviso('Había otra tienda aquí: se descargó una copia'); }
  const u = duenoDe(g.uid);
  if (!u) return acceso();
  entrar(u, true);
}
// Tienda que ya existe en este equipo: la une a una cuenta de Google.
async function vincular(g) {
  soloDueno();
  yo.google = g.uid;
  guardarCuenta(false);
  guardarNube({ uid: g.uid, correo: g.correo, version: null, pendiente: 1 });
  pintar();
  await sincronizar(); // si esa cuenta ya tenía tienda, pregunta con cuál seguir
}
function olvidarEquipo() {
  clearTimeout(subida);
  for (const k of [CLAVE, CUENTA, SESION, NUBE, ABIERTAS, COMPARTIR]) localStorage.removeItem(k);
}
async function revalidar(clave) {
  if (yo.clave) return conClave(yo.clave, clave);
  if ((await N.entrarConGoogle()).uid !== yo.google) throw new Error('Esa no es la cuenta de Google de esta tienda');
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
  dlg.innerHTML = `<form><h1 id="dlg-t" tabindex="-1">${esc(titulo)}</h1>${html}<p class="error" role="alert"></p><div class="pie">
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
const cabecera = (titulo, extra = '') => `<div class="cab"><h1>${titulo}</h1>${extra}<button class="avatar" data-yo aria-label="Cuenta de ${esc(yo.nombre)}">${avatar(yo)}</button></div>`;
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
function lienzo(v) {
  const ancho = db.tienda.papel === 80 ? 576 : 384;
  const lineas = L.recibo(db, v);
  const c = document.createElement('canvas');
  const x = c.getContext('2d');
  const fuente = g => `${g ? '700 28px' : '500 20px'} Inter,"Segoe UI",Roboto,sans-serif`;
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
  const altoDe = l => l.raya ? 16 : l.g ? 38 : 28;
  c.width = ancho;
  c.height = filas.reduce((s, l) => s + altoDe(l), 24);
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#000'; x.textBaseline = 'top';
  let y = 12;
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
  return new File([L.pdfDeJpeg(jpeg, c.width, c.height, db.tienda.papel)], `recibo-${v.n}.pdf`, { type: 'application/pdf' });
}

async function enviarWhatsApp(v) {
  const archivo = pdfDe(v);
  if (navigator.canShare?.({ files: [archivo] })) return navigator.share({ files: [archivo], title: `Recibo #${v.n}` });
  const tel = L.telefonoWa(db.clientes.find(c => c.id === v.clienteId)?.telefono);
  bajar(archivo.name, archivo, archivo.type);
  open(`https://wa.me/${tel}?text=${encodeURIComponent(`Recibo #${v.n} de ${db.tienda.nombre}: ${L.pesos(v.total)}`)}`, '_blank', 'noopener');
  aviso('PDF descargado: adjúntalo en el chat');
}

async function verRecibo(n, reciente = false) {
  await Promise.all(['500 20px Inter', '700 28px Inter'].map(f => document.fonts.load(f))); // el lienzo no espera a la fuente
  const v = db.ventas.find(v => v.n === n);
  const img = lienzo(v).toDataURL();
  dialogo(reciente ? 'Venta registrada' : `Venta #${v.n}`, `${v.vuelto ? `<p class="vuelto">Vuelto <strong class="num">${L.pesos(v.vuelto)}</strong></p>` : ''}
    <div class="recibo"><div class="ranura ${reciente ? 'imprime' : ''}"><div><div class="tira"><img src="${img}" alt="Recibo de la venta ${v.n}, total ${L.pesos(v.total)}"></div></div></div></div>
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
  if (a) a.onclick = () => confirmar(`¿Anular la venta #${v.n}?`, 'El inventario se devuelve y la deuda se quita. La venta queda marcada en el historial.', 'Anular venta',
    () => { soloDueno(); cambiar(db => L.anular(db, v.n)); });
}

// ---------- Hoy ----------
const inicioDia = () => new Date().setHours(0, 0, 0, 0);
const inicioMes = () => new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
const bajos = () => db.productos.filter(p => p.stock !== null && p.stock <= p.minimo);

function inicio() {
  const quien = soyDueno() ? null : yo.id;
  const hoy = L.resumen(db, inicioDia(), quien);
  const mes = L.resumen(db, inicioMes());
  const porCobrar = db.clientes.reduce((s, c) => s + Math.max(0, L.saldoDe(db, c.id)), 0);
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
      ${Object.entries(mes.iva).map(([t, v]) => cifra(`IVA ${t} % del mes`, L.pesos(v))).join('')}</div>`}
    <div class="dos">
      ${quien ? '' : `<section><h2>Últimos 7 días</h2><ul class="dias">${dias.map(d => `<li><svg viewBox="0 0 40 120" preserveAspectRatio="none" role="img" aria-label="${L.pesos(d.total)}"><title>${L.pesos(d.total)}</title>
        <rect y="${120 - barra(d)}" width="40" height="${barra(d)}" rx="6"/></svg>${nombreDia(d.fecha)}</li>`).join('')}</ul></section>`}
      <section><h2>Se está acabando</h2>${bajos().length ? `<ul class="lista">${bajos().map(p => `<li><span class="crece"><b>${esc(p.nombre)}</b></span><span class="alerta">Quedan ${p.stock}</span></li>`).join('')}</ul>`
        : vacio('productos', 'Nada por reponer', 'Aquí verás lo que esté por agotarse.')}</section>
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
function agregar({ id, nombre, precio, iva }) {
  const i = carrito().find(i => i.id === id);
  if (i) i.cant++; else carrito().push({ id, nombre, precio, iva, cant: 1 });
  guardarAbiertas();
  if ($('#cuenta')) pintarCarrito();
}
const conCodigo = codigo => db.productos.find(p => p.codigo && L.codigoLimpio(p.codigo) === L.codigoLimpio(codigo));
function porCodigo(codigo) {
  const p = conCodigo(codigo);
  if (p) { agregar(p); aviso(`${p.nombre} agregado`); }
  else if (soyDueno()) return proponer(codigo, agregar);
  else aviso('Ese código no está creado: pídelo a quien administra');
}
function pintarCarrito() {
  const items = carrito();
  $('#fichas').innerHTML = `${abiertas.map((c, k) => `<button class="btn" data-cual="${k}" aria-pressed="${k === cual}">Cuenta ${c.n}${c.items.length ? `<small class="num">${L.pesos(L.totalDe(c.items))}</small>` : ''}</button>`).join('')}<button class="btn" id="otra" aria-label="Abrir otra cuenta">${ic('mas')}</button>`;
  clic('[data-cual]', b => { cual = Number(b.dataset.cual); guardarAbiertas(); pintarCarrito(); });
  clic('#otra', () => {
    let n = 1;
    while (abiertas.some(c => c.n === n)) n++;
    cual = abiertas.push({ n, items: [] }) - 1;
    guardarAbiertas();
    pintarCarrito();
  });
  $('#cuenta').innerHTML = items.map((i, k) => `<li><span class="crece"><b>${esc(i.nombre)}</b><small class="num">${L.pesos(i.precio * i.cant)}</small></span>
    <span class="pasos"><button data-k="${k}" data-d="-1" aria-label="Quitar uno de ${esc(i.nombre)}">−</button><b class="num">${i.cant}</b>
    <button data-k="${k}" data-d="1" aria-label="Sumar uno de ${esc(i.nombre)}">+</button></span></li>`).join('') || '<li class="nada">Toca un producto o lee su código.</li>';
  clic('#cuenta button', b => {
    const i = items[b.dataset.k];
    i.cant += Number(b.dataset.d);
    if (!i.cant) items.splice(b.dataset.k, 1);
    guardarAbiertas();
    pintarCarrito();
  });
  $('#cual').textContent = `Cuenta ${abiertas[cual].n}`;
  $('#descartar').hidden = !items.length && abiertas.length === 1;
  clic('#descartar', () => {
    if (items.length) return confirmar(`¿Descartar la cuenta ${abiertas[cual].n}?`, 'Se quitan sus productos sin registrar la venta.', 'Descartar', quitarCuenta);
    quitarCuenta();
    pintarCarrito();
  });
  const total = L.pesos(L.totalDe(items));
  $('#suma').textContent = total;
  $('#cobrar').textContent = items.length ? `Cobrar ${total}` : 'Cobrar';
  $('#cobrar').disabled = !items.length;
}

function vender() {
  vista.innerHTML = `${cabecera('Vender')}<div class="venta"><section>
      <div class="fichas" id="fichas" role="group" aria-label="Cuentas abiertas"></div>
      ${barra}
      <div class="teclas" id="lista"></div><div id="catalogo"></div></section>
    <section class="cuenta"><div class="cab"><h2 class="crece" id="cual"></h2><button class="enlace" id="descartar">Descartar</button></div><ul id="cuenta"></ul>
      <p class="suma"><span>Total</span><strong class="num" id="suma"></strong></p>
      <button class="btn p grande" id="cobrar"></button></section></div>`;
  usarBarra((hallados, q) => {
    $('#lista').innerHTML = hallados.slice(0, 48).map(p => `<button data-id="${esc(p.id)}">${mini(p)}<b>${esc(p.nombre)}</b><span class="num">${L.pesos(p.precio)}</span></button>`).join('')
      || (soyDueno() ? '' : `<p class="ayuda">${q ? 'Ningún producto coincide.' : 'Los productos los crea quien administra.'}</p>`);
    clic('#lista button', b => agregar(db.productos.find(p => p.id === b.dataset.id)));
    pintarCatalogo(q, agregar);
  }, porCodigo);
  $('#cobrar').onclick = cobrar;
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
  // Un lector USB o Bluetooth escribe el código y pulsa Enter.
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
  const total = L.totalDe(items);
  const numero = (n, v, rotulo) => `<label>${rotulo}<input name="${n}" type="number" inputmode="numeric" min="0" step="1" value="${v}"></label>`;
  const pieza = p => `<button type="button" class="btn num" data-b="${p}" aria-label="Sumar ${rotuloPieza(p)}">${L.pesos(parseInt(p))}<b></b></button>`;
  let entra = {}; // billetes que entrega el cliente; vacío = solo se escribió el valor
  let sale = null;
  const form = dialogo(`Cobrar ${L.pesos(total)}`, `
    <fieldset class="metodos" aria-label="Forma de pago">${[...L.METODOS, 'mixto'].map((m, i) => `<label><input type="radio" name="metodo" value="${m}" ${i ? '' : 'checked'}>${ic(m)}${m}</label>`).join('')}</fieldset>
    <div class="campos" data-para="efectivo">${numero('recibido', total, 'Recibido')}
      <div class="billetes"><button type="button" class="btn" id="exacto">Exacto</button>${BILLETES.map(pieza).join('')}</div>
      <div class="billetes monedas" role="group" aria-label="Monedas"><small>Monedas</small>${MONEDAS.map(pieza).join('')}</div>
      <p class="vuelto">Vuelto <strong class="num" id="vuelto"></strong></p><p class="ayuda" id="entrega"></p></div>
    <div class="par" data-para="mixto">${L.METODOS.map(m => numero(m, 0, m[0].toUpperCase() + m.slice(1))).join('')}</div>
    <div class="campos" data-para="transferencia mixto" id="llegan"></div>
    <label data-para="fiado mixto">Cliente<select name="cliente"><option value="">Elige un cliente</option>${db.clientes.map(c => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('')}</select></label>`,
  d => {
    const pago = Object.fromEntries(L.METODOS.map(m => [m, d.metodo === 'mixto' ? Number(d[m]) : 0]));
    if (d.metodo !== 'mixto') pago[d.metodo] = d.metodo === 'efectivo' ? Number(d.recibido) : total;
    const cliente = ['fiado', 'mixto'].includes(d.metodo) ? d.cliente || null : null;
    const llego = pago.transferencia ? transferencias.find(t => t.id === d.aviso) : undefined;
    if (llego && llego.monto < pago.transferencia) throw new Error(`Esa transferencia es de ${L.pesos(llego.monto)}: no alcanza`);
    const piezas = d.metodo === 'efectivo' && sale && sumar(entra) ? { entra, sale } : undefined;
    const venta = cambiar(db => L.vender(db, items, pago, cliente, Date.now(), { id: yo.id, nombre: yo.nombre }, { piezas, aviso: llego }));
    quitarCuenta();
    return () => verRecibo(venta.n, true);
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
    if (['transferencia', 'mixto'].includes(m)) mirarTransferencias();
  };
  form.oninput = e => { if (e.target.name === 'recibido') entra = {}; ver(); };
  clic('#exacto', () => { entra = {}; form.elements.recibido.value = total; ver(); }, form);
  clic('[data-b]', b => { entra[b.dataset.b] = (entra[b.dataset.b] || 0) + 1; form.elements.recibido.value = sumar(entra); ver(); }, form);
  form.dataset.total = total;
  pintarTransferencias();
  ver();
}

// ---------- transferencias: avisos que el banco manda al correo de quien administra ----------
let transferencias = []; // las de hoy, la más nueva primero
let estadoCorreo = '';
let revisando = false;
let relojCorreo;
const hayAvisos = () => Boolean(nube && db.avisos && db.avisos.bancos.length + db.avisos.otros.length);
function sonar() {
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
}
function recibir(lista, callado) {
  const nuevas = lista.filter(t => !transferencias.some(x => x.id === t.id));
  transferencias = lista.filter(t => t.fecha >= inicioDia()).sort((a, b) => b.fecha - a.fecha);
  if (!nuevas.length) return;
  pintarTransferencias();
  if (callado) return;
  sonar();
  const t = nuevas.at(-1);
  aviso(`Llegaron ${L.pesos(t.monto)} por ${t.banco}${t.quien ? ' de ' + t.quien : ''}`);
}
function decirCorreo(texto) {
  if (texto === estadoCorreo) return;
  estadoCorreo = texto;
  if ($('#correo-estado')) $('#correo-estado').textContent = texto;
  pintarTransferencias();
}
function pintarTransferencias() {
  const caja = $('#llegan');
  if (!caja) return;
  const form = caja.closest('form');
  const total = Number(form.dataset.total);
  const elegida = form.elements.aviso?.value || form.querySelector('[name=aviso]:checked')?.value;
  const usadas = new Set(db.ventas.filter(v => v.aviso && !v.anulada).map(v => v.aviso.id));
  const libres = transferencias.filter(t => !usadas.has(t.id)).sort((a, b) => (b.monto === total) - (a.monto === total) || b.fecha - a.fecha).slice(0, 8);
  const fila = t => `<label><input type="radio" name="aviso" value="${esc(t.id)}" ${t.id === elegida ? 'checked' : ''}><span class="crece"><b class="num">${L.pesos(t.monto)}</b>
    <small>${esc(t.banco)}${t.quien ? ' · ' + esc(t.quien) : ''} · ${new Date(t.fecha).toLocaleTimeString('es-CO', { timeStyle: 'short' })}</small>${t.duda ? '<small class="alerta">Correo reenviado: confírmala en el banco</small>' : ''}</span>${t.monto === total ? '<small>Valor exacto</small>' : ''}</label>`;
  caja.innerHTML = !hayAvisos() ? (soyDueno() && !esDemo && N.hayNube ? `<p class="ayuda">¿Quieres ver aquí cada transferencia apenas llegue? Elige tus bancos en <a href="${raiz}ajustes">Ajustes</a>.</p>` : '')
    : `<p class="ayuda" role="status">${libres.length ? 'Toca la transferencia de este cliente.' : 'Esperando el aviso del banco…'} ${N.leeCorreo() ? '' : esc(estadoCorreo)}</p>${libres.length ? `<fieldset class="llegadas" aria-label="Transferencias recibidas">${libres.map(fila).join('')}</fieldset>` : ''}`;
}
// Este equipo lee el correo: cada 5 s busca avisos nuevos y los comparte con los demás equipos de la tienda.
const vistos = new Set();
async function revisarCorreo(callado = false) {
  clearTimeout(relojCorreo);
  if (revisando || !N.leeCorreo() || !hayAvisos()) return;
  revisando = true;
  const { uid, correo } = nube;
  try {
    const bancos = T.bancosDe(db.avisos);
    const { messages = [] } = await N.gmail(`messages?maxResults=25&q=${encodeURIComponent(T.consulta(bancos, inicioDia()))}`);
    const nuevas = [];
    for (const { id } of messages.filter(m => !vistos.has(m.id))) {
      const t = T.transferenciaDe(await N.gmail(`messages/${encodeURIComponent(id)}?format=full`), bancos, correo);
      vistos.add(id);
      if (t) nuevas.push(t);
    }
    decirCorreo('Atento a las transferencias. Deja la app abierta en este equipo.');
    if (nuevas.length) {
      recibir([...transferencias, ...nuevas], callado);
      await N.guardarAvisos(uid, transferencias.slice(0, 60));
    }
  } catch (e) {
    decirCorreo(e.message);
    if (!N.leeCorreo()) aviso(e.message);
  }
  revisando = false;
  if (N.leeCorreo()) relojCorreo = setTimeout(revisarCorreo, 5000);
}
// Los demás equipos miran solo mientras cobran una transferencia.
let mirando = false;
async function mirarTransferencias(primera = true) {
  if (N.leeCorreo() || !hayAvisos() || (primera && mirando)) return;
  mirando = true;
  try { recibir(await N.traerAvisos(nube.uid), primera); } catch (e) { decirCorreo(e.message); }
  if (dlg.open && $('#llegan')?.hidden === false) setTimeout(mirarTransferencias, 4000, false); else mirando = false;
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
    const m = cambiar(db => mover(db, { tipo, valor: Number(d.valor), piezas: Object.keys(piezas).length ? piezas : undefined, motivo: d.motivo?.trim(), quien: { id: yo.id, nombre: yo.nombre } }));
    if (m.esperado !== undefined) return () => dialogo(diferencia(m), `<p class="ayuda">Contaste ${L.pesos(m.valor)} y debía haber ${L.pesos(m.esperado)}. Desde ahora la caja sigue con lo que contaste.</p>`);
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
  const hoy = movimientos(db, inicioDia()).reverse();
  const suma = signo => hoy.filter(m => m.tipo !== 'conteo' && Math.sign(m.valor) === signo).reduce((s, m) => s + Math.abs(m.valor), 0);
  const cifra = (t, v) => `<div><small>${t}</small><b class="num">${v}</b></div>`;
  const billetes = PIEZAS.filter(p => e.piezas[p]).map(p => `<li><span class="crece"><b>${rotuloPieza(p)}</b><small class="num">${e.piezas[p]} ${e.piezas[p] === 1 ? 'unidad' : 'unidades'}</small></span><span class="num">${L.pesos(parseInt(p) * e.piezas[p])}</span></li>`);
  if (e.suelto || !billetes.length) billetes.push(`<li><span class="crece"><b>Sin detalle</b><small>Efectivo registrado sin decir en qué billetes</small></span><span class="num">${L.pesos(e.suelto)}</span></li>`);
  const detalle = m => [m.entra && enPiezas(m.entra) && 'Entró ' + enPiezas(m.entra), m.sale && enPiezas(m.sale) && 'Salió ' + enPiezas(m.sale)].filter(Boolean).join('. ');
  vista.innerHTML = `${cabecera('Caja')}
    <div class="dia en-caja"><div class="monto"><small>Debe haber</small><strong class="num">${L.pesos(e.total)}</strong><small>Desde el conteo de ${fechaHora(e.desde)}</small></div>
      <div class="acciones"><button class="btn" data-mover="conteo">Contar</button><button class="btn" data-mover="entra">Entra dinero</button><button class="btn" data-mover="sale">Sale dinero</button></div></div>
    <div class="cifras">${cifra('Entró hoy', L.pesos(suma(1)))}${cifra('Salió hoy', L.pesos(suma(-1)))}</div>
    <div class="dos"><section><h2>Billetes y monedas</h2><ul class="lista">${billetes.join('')}</ul></section>
    <section><h2>Movimientos de hoy</h2>${hoy.length ? `<ul class="lista">${hoy.map(m => `<li><span class="crece"><b>${esc(m.texto)}</b><small>${new Date(m.fecha).toLocaleTimeString('es-CO', { timeStyle: 'short' })}${m.quien ? ' · ' + esc(m.quien.nombre) : ''}${m.esperado === undefined ? '' : ' · ' + diferencia(m)}</small>${m.tipo !== 'conteo' && detalle(m) ? `<small>${detalle(m)}</small>` : ''}</span>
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
    <div class="par"><label>Precio con IVA<input name="precio" type="number" inputmode="numeric" min="0" step="1" required value="${p.precio ?? ''}"></label>
    <label>IVA<select name="iva">${L.IVAS.map(i => `<option value="${i}" ${p.iva === i ? 'selected' : ''}>${i} %</option>`).join('')}</select></label>
    <label>Existencias<input name="stock" type="number" step="1" placeholder="Sin control" value="${p.stock ?? ''}"></label>
    <label>Avisar cuando queden<input name="minimo" type="number" min="0" step="1" value="${p.minimo ?? 3}"></label></div>
    ${comparte ? `<label class="via"><input type="checkbox" name="comparte" checked><b>Compartir con otras tiendas</b><small>Si tiene código de barras, se publican el código, el nombre, la foto y tu nombre (${esc(yo.nombre)}). El precio no.</small></label>` : ''}</div>`,
  d => {
    soloDueno();
    const nuevo = {
      id: p.id || nuevoId(), nombre: d.nombre.trim(), codigo: d.codigo.trim(), precio: Number(d.precio),
      iva: Number(d.iva), stock: d.stock === '' ? null : Number(d.stock), minimo: Number(d.minimo),
      ...(foto !== undefined && { foto }),
    };
    if (!nuevo.nombre) throw new Error('Falta el nombre');
    if (nuevo.codigo && db.productos.some(x => L.codigoLimpio(x.codigo) === L.codigoLimpio(nuevo.codigo) && x.id !== nuevo.id)) throw new Error('Ese código ya es de otro producto');
    if (foto?.startsWith('data:') && db.productos.filter(x => x.id !== nuevo.id && x.foto?.startsWith('data:')).length >= FOTOS_PROPIAS) throw new Error(`Ya hay ${FOTOS_PROPIAS} fotos propias: quita esta o la de otro producto`);
    cambiar(db => {
      const i = db.productos.findIndex(x => x.id === nuevo.id);
      if (i < 0) db.productos.push(nuevo); else db.productos[i] = nuevo;
    });
    const codigo = L.codigoLimpio(nuevo.codigo);
    if (d.comparte && registrable(codigo) && nuevo.nombre.length > 1) {
      const cola = JSON.parse(localStorage.getItem(COMPARTIR) || '[]').filter(x => x.codigo !== codigo);
      localStorage.setItem(COMPARTIR, JSON.stringify([...cola, { codigo, nombre: nuevo.nombre, foto: foto?.startsWith('data:') ? foto : '', quien: yo.nombre }])); // sale con la próxima subida
    }
    despues?.(nuevo);
  });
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
const guardado = p => aviso(`${p.nombre} guardado`);
const registrar = codigo => conCodigo(codigo) ? editarProducto(conCodigo(codigo), guardado) : proponer(codigo, guardado);

function productos() {
  const nuevo = `<button class="btn p" data-nuevo>${ic('mas')}Nuevo</button>`;
  const detalle = p => `${mini(p)}<span class="crece"><b>${esc(p.nombre)}</b><small class="num">${L.pesos(p.precio)} · IVA ${p.iva} %</small></span>
    ${p.stock === null ? '' : `<small class="num ${p.stock <= p.minimo ? 'alerta' : ''}">${p.stock <= p.minimo ? 'Quedan ' + p.stock : p.stock + ' disponibles'}</small>`}`;
  const hay = db.productos.length > 0;
  vista.innerHTML = cabecera('Productos', soyDueno() && hay ? nuevo : '') + (hay || soyDueno() ? `<section>${barra}${hay ? '' : vacio('productos', 'Aún no hay productos', 'Escanea un código, elige uno del catálogo o créalo a mano.', nuevo)}<ul class="lista" id="lista"></ul><div id="catalogo"></div></section>`
    : vacio('productos', 'Aún no hay productos', 'Los crea quien administra la tienda.'));
  clic('[data-nuevo]', () => editarProducto());
  if (!$('#buscar')) return;
  usarBarra((hallados, q) => {
    $('#lista').innerHTML = hallados.map(p => `<li>${soyDueno() ? `<button class="fila" data-id="${esc(p.id)}">${detalle(p)}${ic('sigue')}</button>` : detalle(p)}</li>`).join('')
      || (q ? '<li class="ayuda">Ningún producto coincide.</li>' : '');
    clic('.fila', b => editarProducto(db.productos.find(p => p.id === b.dataset.id)));
    pintarCatalogo(q, guardado);
  }, codigo => soyDueno() ? registrar(codigo) : aviso(conCodigo(codigo)?.nombre || 'Ese código no está creado: pídelo a quien administra'));
}

// ---------- Fiado ----------
function fiado() {
  const nuevo = `<button class="btn p" data-nuevo>${ic('mas')}Cliente</button>`;
  vista.innerHTML = cabecera('Fiado', db.clientes.length ? nuevo : '') + (db.clientes.length ? `<ul class="lista">${db.clientes.map(c => {
    const s = L.saldoDe(db, c.id);
    return `<li><button class="fila" data-ver="${esc(c.id)}"><span class="crece"><b>${esc(c.nombre)}</b><small>${esc(c.telefono || 'Sin celular')}</small></span>
      <span class="num ${s > 0 ? 'alerta' : ''}">${s > 0 ? 'Debe ' + L.pesos(s) : s < 0 ? 'A favor ' + L.pesos(-s) : 'Al día'}</span>${ic('sigue')}</button></li>`;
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
    ...db.ventas.filter(v => !v.anulada && v.clienteId === c.id && v.pago.fiado).map(v => ({ fecha: v.fecha, texto: `Venta #${v.n}`, valor: v.pago.fiado })),
    ...db.abonos.filter(a => a.clienteId === c.id).map(a => ({ fecha: a.fecha, texto: 'Abono', valor: -a.valor })),
  ].sort((a, b) => b.fecha - a.fecha);
  const texto = `Hola ${c.nombre}, tu saldo en ${db.tienda.nombre} es ${L.pesos(saldo)}. ¡Gracias!`;
  dialogo(c.nombre, `<p class="vuelto">${saldo < 0 ? 'A favor' : 'Saldo'} <strong class="num">${L.pesos(Math.abs(saldo))}</strong></p>
    ${saldo > 0 ? `<label>Abono<input name="valor" type="number" inputmode="numeric" min="1" max="${saldo}" step="1" required></label>
    <label>Cómo paga<select name="metodo">${L.METODOS.slice(0, 3).map(m => `<option value="${m}">${m[0].toUpperCase() + m.slice(1)}</option>`).join('')}</select></label>
    <a class="btn" href="https://wa.me/${L.telefonoWa(c.telefono)}?text=${encodeURIComponent(texto)}" target="_blank" rel="noopener">Recordar por WhatsApp</a>` : ''}
    <ul class="lista">${movs.map(m => `<li><span class="crece"><b>${m.texto}</b><small>${new Date(m.fecha).toLocaleDateString('es-CO')}</small></span><span class="num">${L.pesos(m.valor)}</span></li>`).join('') || '<li>Sin movimientos todavía.</li>'}</ul>`,
  saldo > 0 ? d => { cambiar(db => L.abonar(db, c.id, Number(d.valor), Date.now(), d.metodo, { id: yo.id, nombre: yo.nombre })); } : null, { boton: 'Registrar abono', cerrar: 'Cerrar' });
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
      ${lista.length ? `<ul class="lista">${lista.map(v => `<li><button class="fila" data-ver="${v.n}"><span class="crece"><b class="num">${L.pesos(v.total)}</b>
      <small>#${v.n} · ${new Date(v.fecha).toLocaleTimeString('es-CO', { timeStyle: 'short' })}${v.vendedor ? ' · ' + esc(v.vendedor.nombre) : ''}</small></span>
      <small class="${v.anulada ? 'alerta' : 'pago'}">${v.anulada ? 'Anulada' : L.METODOS.filter(m => v.pago[m]).join(' + ')}</small>${ic('sigue')}</button></li>`).join('')}</ul>`
      : vacio('ventas', filtro ? 'Ninguna venta así este día' : 'Sin ventas este día', 'Elige otro día para ver sus recibos.')}</section>`
    : vacio('ventas', 'Aún no hay ventas', 'La primera aparecerá aquí con su recibo.', `<a class="btn p" href="${raiz}vender">Vender</a>`));
  const ir = dia => { diaVentas = dia >= hoy ? '' : dia; pintar(); };
  if ($('#dia')) $('#dia').onchange = e => ir(e.target.value || hoy);
  clic('[data-salto]', b => ir(textoDia(new Date(a, m - 1, d + Number(b.dataset.salto)))));
  clic('[data-filtro]', b => { filtro = b.dataset.filtro; pintar(); });
  clic('.fila', b => verRecibo(Number(b.dataset.ver)));
  clic('#csv', () => bajar('ventas.csv', '﻿' + L.csv([
    ['venta', 'fecha', 'total', ...L.METODOS, 'iva', 'anulada', 'atendió', 'productos'],
    ...db.ventas.map(v => [v.n, new Date(v.fecha).toLocaleString('es-CO'), v.total, ...L.METODOS.map(m => v.pago[m]),
      Object.values(L.ivaDe(v.items)).reduce((a, b) => a + b, 0), v.anulada ? 'sí' : 'no', v.vendedor?.nombre || '', v.items.map(i => `${i.cant} ${i.nombre}`).join(', ')]),
  ]), 'text/csv'));
}

// ---------- Ajustes y cuentas ----------
const campoClave = (nombre, rotulo, auto = 'new-password') => `<label>${rotulo}<input name="${nombre}" type="password" required autocomplete="${auto}"></label>`;
const clavesNuevas = `${campoClave('clave', 'Clave (mínimo 8 caracteres)')}${campoClave('repite', 'Repite la clave')}`;
async function conClave(registro, clave, error = 'La clave no es correcta') {
  const s = A.espera(cuenta);
  if (s) throw new Error(`Demasiados intentos. Espera ${s} s`);
  const bien = cuenta.demo || await A.esClave(clave, registro);
  bien ? A.olvidarFallos(cuenta) : A.anotarFallo(cuenta);
  guardarCuenta(false);
  if (!bien) throw new Error(error);
}

function ajustes() {
  if (!soyDueno()) { ponerRuta('vender'); return pintar(true); }
  const t = db.tienda;
  const campo = (n, rotulo) => `<label>${rotulo}<input name="${n}" maxlength="80" value="${esc(t[n])}"></label>`;
  vista.innerHTML = `${cabecera('Ajustes')}<div class="dos">
    <section><h2>Tienda y recibo</h2><form id="f" class="carta campos">${campo('nombre', 'Nombre de la tienda')}
      <div class="par">${campo('nit', 'NIT')}${campo('telefono', 'Teléfono')}</div>${campo('direccion', 'Dirección')}
      <label>Papel de la impresora<select name="papel"><option value="58">58 mm (2")</option><option value="80" ${t.papel === 80 ? 'selected' : ''}>80 mm (3")</option></select></label>
      <p class="error" role="alert"></p><button class="btn p">Guardar cambios</button></form></section>
    <section><h2>Equipo</h2><ul class="lista">${cuenta.usuarios.map(u => `<li><span class="avatar" aria-hidden="true">${avatar(u)}</span><span class="crece"><b>${esc(u.nombre)}</b><small>${u.rol === 'dueno' ? 'Administra: ve y cambia todo' : 'Vende: cobra y fía'}</small></span>
      ${u.rol === 'dueno' ? '' : `<button class="btn" data-quitar="${esc(u.id)}" aria-label="Quitar a ${esc(u.nombre)}">Quitar</button>`}</li>`).join('')}</ul>
      <div class="acciones"><button class="btn" id="vendedor">${ic('mas')}Agregar persona</button></div></section>
    ${!N.hayNube || esDemo ? '' : `<section><h2>Nube</h2><div class="carta campos">${nube
    ? `<p class="ayuda">Guardada en la cuenta <b>${esc(nube.correo)}</b>. Entra con ella en otro equipo y sigue donde quedaste. Cobra en un solo equipo a la vez.</p><p id="nube-estado" role="status">${esc(estadoNube)}</p>
      <div class="acciones"><button class="btn" id="sinc">${choque ? 'Elegir tienda' : 'Guardar ahora'}</button><button class="btn" id="quitar-equipo">Quitar de este equipo</button></div>`
    : `<p class="ayuda">Une la tienda a tu cuenta de Google: queda guardada en la nube y la abres desde otro equipo. Incluye los nombres y teléfonos de tus clientes.</p><p id="nube-estado" role="status">${esc(estadoNube)}</p>${botonGoogle('Continuar con Google')}`}</div></section>`}
    ${!N.hayNube || esDemo ? '' : `<section><h2>Transferencias al instante</h2><form id="bancos" class="carta campos"><p class="ayuda">Cuando el banco avise a ${nube ? `<b>${esc(nube.correo)}</b>` : 'tu correo'} que llegó plata, suena aquí y quien cobra la confirma con un toque. La app solo busca correos de los bancos que elijas, y comparte con tu equipo el valor, el banco, quién envía y la hora.</p>
      <fieldset class="bancos"><legend>Tus bancos</legend>${T.BANCOS.map(b => `<label><input type="checkbox" name="b_${b.id}" ${db.avisos?.bancos.includes(b.id) ? 'checked' : ''}>${esc(b.nombre)}</label>`).join('')}</fieldset>
      <label>Otro banco: correo que envía sus avisos<input name="otros" autocomplete="off" placeholder="avisos@mibanco.com" value="${esc(db.avisos?.otros.join(', ') || '')}"></label>
      <p id="correo-estado" role="status">${esc(estadoCorreo)}</p><p class="error" role="alert"></p>
      ${nube ? `<button class="btn p">${N.leeCorreo() ? 'Guardar bancos' : 'Guardar y conectar mi correo'}</button>` : '<p class="ayuda">Antes une la tienda a tu cuenta de Google, en Nube.</p>'}</form></section>`}
    <section><h2>Copia de seguridad</h2><div class="carta campos"><p class="ayuda">${nube ? 'La nube guarda lo último. Una copia aparte te deja volver a un día anterior.' : 'Los datos viven solo en este equipo. Descarga una copia cada semana.'} Las claves no van en la copia.</p>
      <div class="acciones"><button class="btn" id="copia">Descargar copia</button></div>
      <label>Restaurar desde un archivo<input id="restaurar" type="file" accept=".json,application/json"></label></div></section>
    <section><h2>Borrar la tienda</h2><div class="carta campos"><p class="ayuda">Elimina cuentas, ventas, productos y clientes de este equipo${nube ? ' y de la nube' : ''}.</p>
      <div class="acciones"><button class="btn peligro" id="borrar">Borrar todo</button></div></div></section></div>`;
  alEnviar($('#f'), d => {
    cambiar(db => db.tienda = { ...d, nombre: d.nombre.trim() || 'Mi tienda', papel: Number(d.papel) });
    pintar();
    aviso('Cambios guardados');
  });
  if (nube && $('#bancos')) {
    N.preparar().catch(() => {}); // la ventana de Google solo se abre si sale justo después del toque
    alEnviar($('#bancos'), async d => {
      const avisos = { bancos: T.BANCOS.filter(b => d['b_' + b.id]).map(b => b.id), otros: d.otros.split(',').filter(x => x.trim()).map(T.dominioLimpio) };
      if (!avisos.bancos.length && !avisos.otros.length) throw new Error('Elige al menos un banco');
      cambiar(db => db.avisos = avisos);
      if (!N.leeCorreo()) await N.conectarCorreo(nube.uid).catch(e => { if (!ignorar(e)) throw e; });
      vistos.clear();
      transferencias = [];
      pintar();
      await revisarCorreo(true); // las de antes se muestran sin sonar
    });
  }
  clic('#vendedor', () => dialogo('Agregar persona', `<div class="campos"><p class="ayuda">Podrá cobrar, fiar y recibir abonos. No podrá anular, cambiar precios ni abrir Ajustes.</p>
    <label>Nombre<input name="nombre" required maxlength="40" autocomplete="off"></label>${clavesNuevas}</div>`, async d => {
    soloDueno();
    const nombre = d.nombre.trim();
    if (!nombre) throw new Error('Falta el nombre');
    if (cuenta.usuarios.some(u => u.nombre.toLowerCase() === nombre.toLowerCase())) throw new Error('Ya hay alguien con ese nombre');
    A.revisarNueva(d.clave, d.repite);
    cuenta.usuarios.push({ id: nuevoId(), nombre, rol: 'vendedor', clave: await A.guardarClave(d.clave) });
    guardarCuenta();
  }, { boton: 'Agregar' }));
  clic('[data-quitar]', b => {
    const u = cuenta.usuarios.find(u => u.id === b.dataset.quitar);
    confirmar(`¿Quitar a ${u.nombre}?`, 'Ya no podrá entrar. Sus ventas se conservan.', 'Quitar', () => { cuenta.usuarios = cuenta.usuarios.filter(x => x.id !== u.id); guardarCuenta(); });
  });
  alGoogle(vincular);
  clic('#sinc', async () => { if (!choque) decir('Guardando…'); await sincronizar(); });
  clic('#quitar-equipo', () => confirmar('¿Quitar la tienda de este equipo?', 'En la nube sigue completa. Para volver a abrirla aquí, entra con tu cuenta de Google.', 'Quitar', async () => {
    await sincronizar();
    if (!nube || nube.pendiente || choque) throw new Error('Faltan cambios por subir. Conéctate e inténtalo de nuevo');
    await N.salirDeGoogle();
    olvidarEquipo();
    location.href = '/checkout/';
  }));
  clic('#copia', () => bajar(`checkout-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(db), 'application/json'));
  $('#restaurar').onchange = intentar(async e => {
    const archivo = e.target.files[0];
    e.target.value = '';
    if (!archivo) return;
    let copia;
    try { copia = L.validarCopia(JSON.parse(await archivo.text())); } catch { throw new Error('El archivo no es una copia de Checkout válida'); }
    confirmar('¿Reemplazar los datos?', `La copia tiene ${copia.ventas.length} ventas. Los datos actuales se pierden.`, 'Reemplazar', () => { cambiar(() => db = copia); abiertas = [{ n: 1, items: [] }]; cual = 0; guardarAbiertas(); });
  });
  clic('#borrar', () => dialogo('¿Borrar la tienda?', `<div class="campos"><p class="ayuda">No se puede deshacer. Descarga antes una copia si quieres conservar algo.</p>${yo.clave || esDemo ? campoClave('clave', 'Tu clave', 'current-password') : '<p class="ayuda">Google te pedirá confirmar tu cuenta.</p>'}</div>`, async d => {
    if (!esDemo) {
      await revalidar(d.clave);
      if (nube) { clearTimeout(subida); await enTurno(async () => { await N.borrar(nube.uid); olvidarEquipo(); }); await N.salirDeGoogle(); }
      olvidarEquipo();
    }
    location.href = '/checkout/';
  }, { boton: 'Borrar todo', peligro: true }));
}

function miCuenta() {
  dialogo(yo.nombre, `<p class="ayuda">${rolDe(yo)} en ${esc(db.tienda.nombre)}</p><div class="campos opciones">
    ${soyDueno() ? `<a class="btn" href="${raiz}ajustes">Ajustes de la tienda</a>` : ''}${sePuedeInstalar() ? '<button type="button" class="btn" id="c-app">Instalar app</button>' : ''}
    <button type="button" class="btn" id="c-clave">${yo.clave || esDemo ? 'Cambiar mi clave' : 'Poner una clave'}</button><button type="button" class="btn" id="c-salir">Cerrar sesión</button></div>`);
  $$('a', dlg).forEach(a => a.onclick = () => dlg.close());
  $('#c-salir').onclick = salir;
  clic('#c-app', async () => { dlg.close(); await instalar(); }, dlg);
  const pideActual = esDemo || (yo.clave && !porGoogle);
  $('#c-clave').onclick = () => dialogo(yo.clave || esDemo ? 'Cambiar mi clave' : 'Poner una clave', `<div class="campos">${pideActual ? campoClave('actual', 'Clave actual', 'current-password') : '<p class="ayuda">Con ella entras a tu turno aunque no haya internet.</p>'}${clavesNuevas}</div>`, async d => {
    A.revisarNueva(d.clave, d.repite);
    if (pideActual) await conClave(yo.clave, d.actual);
    yo.clave = await A.guardarClave(d.clave);
    guardarCuenta();
    return () => aviso('Clave guardada');
  }, { boton: 'Guardar clave' });
}

// ---------- Acceso ----------
const escenaAcceso = `<aside class="escena" aria-hidden="true"><div class="ranura imprime"><div><div class="tira"><b class="c">Checkout</b><small class="c">Cierre del día</small><hr>
  <p><span>Efectivo</span><b>✓</b></p><p><span>Tarjeta</span><b>✓</b></p><p><span>Transferencia</span><b>✓</b></p><p><span>Fiado</span><b>✓</b></p><hr><p class="t"><span>La caja</span><b>cuadra</b></p></div></div></div>
  <p class="lema">Cada venta,<br>en su lugar.</p></aside><div class="entrada"></div>`;
function pantalla(titulo, texto, html) {
  if (!$('.entrada')) $('#acceso').innerHTML = escenaAcceso; // el recibo se imprime una vez, no en cada paso
  $('.entrada').innerHTML = `<div><a class="logo" href="/checkout/"><img src="/checkout/icono.svg" alt="" width="36" height="36">Checkout</a><header><h1>${titulo}</h1><p class="ayuda">${texto}</p></header>${html}</div>`;
  return $('.entrada form');
}
const pie = boton => `<p class="error" role="alert"></p><button class="btn p grande">${boton}</button>`;
const volver = texto => `<button type="button" class="enlace" id="otro">${ic('atras')}${texto}</button>`;

function acceso() {
  if (!cuenta) return N.hayNube && !esDemo ? bienvenida() : crearTienda();
  pantalla('¿Quién atiende?', esc(db.tienda.nombre), `<div class="perfiles">${cuenta.usuarios.map(u => `<button data-u="${esc(u.id)}"><span class="avatar" aria-hidden="true">${avatar(u)}</span><span>${esc(u.nombre)}<small>${rolDe(u)}</small></span></button>`).join('')}</div>`);
  clic('[data-u]', b => pedirClave(cuenta.usuarios.find(u => u.id === b.dataset.u)), $('#acceso'));
}

function bienvenida() {
  pantalla('Abre tu tienda', 'Entra con tu cuenta de Google para crear tu negocio o seguir con el que ya tienes.', `<div class="dos-vias">${botonGoogle('Continuar con Google')}
    <p class="ayuda">Tu tienda queda guardada en la nube, en un espacio que solo abre tu cuenta. Incluye los datos de tus clientes.</p></div>
    <div class="enlaces"><button type="button" class="enlace" id="local">Seguir sin cuenta, solo en este equipo</button><a class="enlace" href="/checkout/demo">Ver la demostración</a></div>`);
  alGoogle(empezarConGoogle);
  $('#local').onclick = () => crearTienda();
}

function pedirClave(u) {
  const dueno = u.rol === 'dueno';
  const google = u.google && N.hayNube && !esDemo;
  const entraGoogle = g => { if (g.uid !== u.google) throw new Error('Esa no es la cuenta de Google de esta tienda'); entrar(u, true); sincronizar(); };
  if (google && !u.clave) {
    pantalla(`Hola, ${esc(u.nombre)}`, 'Entra con la cuenta de Google de la tienda.', `${botonGoogle('Entrar con Google')}<div class="enlaces">${volver('Cambiar de persona')}</div>`);
    alGoogle(entraGoogle);
    $('#otro').onclick = acceso;
    return;
  }
  const form = pantalla(`Hola, ${esc(u.nombre)}`, 'Entra con tu clave para abrir tu turno.', `${google ? botonGoogle('Entrar con Google') : ''}<form><input name="usuario" value="${esc(u.nombre)}" autocomplete="username" hidden>
    ${campoClave('clave', 'Clave', 'current-password')}${pie('Entrar')}</form>
    <div class="enlaces">${volver('Cambiar de persona')}${dueno && (esDemo || cuenta.recuperacion) ? '<button type="button" class="enlace" id="olvido">Olvidé mi clave</button>' : ''}</div>
    ${dueno ? '' : '<p class="ayuda">¿Olvidaste tu clave? Quien administra puede quitarte y agregarte de nuevo.</p>'}`);
  form.elements.clave.focus();
  alEnviar(form, async d => { await conClave(u.clave, d.clave); entrar(u); });
  $('#otro').onclick = acceso;
  if (google) alGoogle(entraGoogle);
  if ($('#olvido')) $('#olvido').onclick = () => recuperar(u);
}

function recuperar(u) {
  const form = pantalla('Recuperar el acceso', 'Escribe el código que guardaste al crear la tienda y elige una clave nueva.', `<form>
    <label>Código de recuperación<input name="codigo" required autocomplete="off" autocapitalize="characters" placeholder="XXXX-XXXX-XXXX-XXXX"></label>${clavesNuevas}${pie('Cambiar clave y entrar')}</form>
    ${volver('Volver')}`);
  $('#otro').onclick = () => pedirClave(u);
  alEnviar(form, async d => {
    A.revisarNueva(d.clave, d.repite);
    await conClave(cuenta.recuperacion, A.limpiarCodigo(d.codigo), 'El código no es correcto');
    u.clave = await A.guardarClave(d.clave);
    await mostrarCodigo(u);
  });
}

async function mostrarCodigo(u) {
  const codigo = A.nuevoCodigo(); // cada código sirve una sola vez
  cuenta.recuperacion = await A.guardarClave(A.limpiarCodigo(codigo));
  guardarCuenta();
  const form = pantalla('Guarda este código', 'Es la única forma de entrar si olvidas tu clave. No se vuelve a mostrar.', `<form><p class="codigo">${codigo}</p>
    <div class="acciones"><button type="button" class="btn" id="copiar">Copiar código</button></div>${pie('Ya lo guardé')}</form>`);
  $('#copiar').onclick = intentar(async () => { await navigator.clipboard.writeText(codigo); aviso('Código copiado'); });
  alEnviar(form, () => entrar(u));
}

function crearTienda(g) { // g: cuenta de Google, o nada si la tienda queda solo en este equipo
  const previa = !esDemo && db.ventas.length + db.productos.length > 0;
  const form = pantalla('Crea tu tienda', previa ? 'Se quedan los productos y ventas que ya tienes en este equipo.' : g ? `Se guardará en la cuenta ${esc(g.correo)}.` : 'Toma un minuto. La cuenta separa turnos y cuida tus precios. No pide correo ni internet.', `<form>
    <label>Nombre de la tienda<input name="tienda" required maxlength="80" autocomplete="organization" value="${esc(previa && db.tienda.nombre !== 'Mi tienda' ? db.tienda.nombre : '')}"></label>
    <label>Tu nombre<input name="nombre" required maxlength="40" autocomplete="${g ? 'name' : 'username'}" value="${esc(g?.nombre.slice(0, 40) || '')}"></label>${g ? '' : clavesNuevas}${pie('Crear tienda')}</form>
    ${N.hayNube && !esDemo ? volver('Volver') : '<a class="enlace" href="/checkout/demo">Probar sin cuenta</a>'}`);
  if ($('#otro')) $('#otro').onclick = bienvenida;
  alEnviar(form, async d => {
    const nombre = d.nombre.trim();
    if (!nombre || !d.tienda.trim()) throw new Error('Faltan los nombres');
    if (!g) A.revisarNueva(d.clave, d.repite);
    if (!esDemo && localStorage.getItem(CUENTA)) return location.reload(); // otra pestaña se adelantó
    const u = { id: nuevoId(), nombre, rol: 'dueno', ...(g ? { google: g.uid } : { clave: await A.guardarClave(d.clave) }) };
    cambiar(db => db.tienda.nombre = d.tienda.trim());
    cuenta = { v: 1, usuarios: [u] };
    if (g) {
      guardarCuenta(false);
      guardarNube({ uid: g.uid, correo: g.correo, version: null, pendiente: 1 });
      entrar(u, true);
      return void sincronizar();
    }
    await mostrarCodigo(u);
  });
}

// ---------- navegación ----------
const PANTALLAS = { inicio, vender, productos, fiado, ventas, caja, ajustes };
const PESTANAS = [['inicio', 'hoy', 'Hoy'], ['vender', 'vender', 'Vender'], ['productos', 'productos', 'Productos'], ['fiado', 'fiado', 'Fiado'], ['ventas', 'ventas', 'Ventas'], ['caja', 'caja', 'Caja']];
const pantallaDe = (ruta = location.pathname) => ruta.startsWith(raiz) && Object.hasOwn(PANTALLAS, ruta.slice(raiz.length)) ? ruta.slice(raiz.length) : null;
const casa = () => soyDueno() ? 'inicio' : 'vender';
const ponerRuta = nombre => history.replaceState(null, '', raiz + nombre);
function pintar(entra = false) {
  const leyendo = !entra && escaner.isConnected; // al guardar se repinta la misma pantalla: la cámara sigue
  if (!leyendo) pararCamara();
  const nombre = pantallaDe() || casa();
  vista.classList.toggle('entra', entra);
  $('nav').innerHTML = `<div class="marca"><img src="/checkout/icono.svg" alt="" width="32" height="32"><span>${esc(db.tienda.nombre)}</span></div>
    ${PESTANAS.map(([id, icono, texto]) => `<a href="${raiz}${id}" ${id === nombre ? 'aria-current="page"' : ''}>${ic(icono)}${texto}</a>`).join('')}
    <button class="quien" data-yo><span class="avatar" aria-hidden="true">${avatar(yo)}</span><span>${esc(yo.nombre)}<small>${rolDe(yo)}</small></span></button>`;
  PANTALLAS[nombre]();
  clic('[data-yo]', miCuenta, document);
  if (leyendo && $('#escaner')) ponerEscaner();
}
function arrancar() {
  pararCamara();
  if (!pantallaDe() && !(creando && !cuenta)) ponerRuta(yo ? casa() : 'entrar');
  $('#acceso').hidden = Boolean(yo);
  $('#app').hidden = !yo;
  $('#demo').hidden = !esDemo;
  if (yo) { $('#acceso').innerHTML = ''; pintar(true); } else { vista.innerHTML = ''; acceso(); }
  scrollTo(0, 0);
}
const mostrar = () => { if (!yo) return; dlg.close(); pintar(true); scrollTo(0, 0); };
addEventListener('popstate', mostrar);
document.addEventListener('click', e => {
  const a = e.target.closest('a');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey || a.origin !== location.origin || !pantallaDe(a.pathname)) return;
  e.preventDefault();
  if (a.pathname !== location.pathname) history.pushState(null, '', a.pathname);
  mostrar();
});
arrancar();
if (!esDemo) navigator.storage?.persist?.();
if (nube) sincronizar();
addEventListener('online', sincronizar);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar(); });
dlg.addEventListener('close', () => setTimeout(resolverChoque));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/checkout/sw.js');
