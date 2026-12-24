// Juntar lo de este equipo con lo de la nube sin perder ni duplicar nada. Sin DOM.
// base = resumen() de lo último sincronizado; aqui y nube = { db, cuenta }. No cambia lo que recibe.

export const LISTAS = ['ventas', 'abonos', 'caja', 'compras', 'pagos'];
export const ARCHIVABLES = ['ventas', 'abonos', 'compras', 'pagos']; // las que se parten por mes

// Lo que no cambia nunca de un registro: dos con el mismo id pero distinto momento o valor son dos.
// Se recuerda: con años de ventas, armarla cada vez se notaba al sincronizar.
const llaves = new WeakMap();
export const llave = x => {
  let k = llaves.get(x);
  if (k === undefined) llaves.set(x, k = x.id + '|' + x.fecha + '|' + (x.total ?? x.valor ?? x.monto ?? x.costo));
  return k;
};
// Lo que sí puede cambiar.
export const marca = x => (x.anulada ? 1 : 0) + ',' + (x.anuladaEn || '') + ',' + (x.aviso?.id || '') + ',' + (x.sinConfirmar ? 1 : 0) + ',' + (x.duda ? 1 : 0) + ',' + (x.aparte ? 1 : 0) + ',' + (x.n || '');

// El mes pasado y el actual son «lo reciente».
export const corteDe = (ahora = Date.now()) => { const d = new Date(ahora); return new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime(); };
let ultimo = { desde: 0, hasta: 0 }; // los registros vienen por fecha: casi siempre es el mismo mes
export const mesDe = fecha => {
  if (!(fecha >= ultimo.desde && fecha < ultimo.hasta)) {
    const d = new Date(fecha), a = d.getFullYear(), m = d.getMonth();
    ultimo = { desde: new Date(a, m, 1).getTime(), hasta: new Date(a, m + 1, 1).getTime(), mes: a + '-' + String(m + 1).padStart(2, '0') };
  }
  return ultimo.mes;
};

export function fnv(s, h = 0x811c9dc5) {
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
// Huella de un mes: la misma con los mismos registros, en cualquier orden.
const huellas = new WeakMap(); // la parte de la llave, que no cambia
const huellaDe = x => {
  let h = huellas.get(x);
  if (h === undefined) huellas.set(x, h = fnv(llave(x)));
  return fnv(marca(x), h);
};
export const huella = mes => ARCHIVABLES.map(k => {
  let s = 0;
  for (const x of mes[k] || []) s = (s + huellaDe(x)) >>> 0;
  return (mes[k]?.length || 0) + '.' + s.toString(36);
}).join('-');

// { reciente: db sin lo viejo, meses: { 'AAAA-MM': { ventas, abonos, compras, pagos } } }
export function partir(db, corte = corteDe()) {
  const reciente = { ...db }, meses = {};
  for (const k of ARCHIVABLES) {
    if (!db[k]) continue;
    reciente[k] = db[k].filter(x => {
      if (x.fecha >= corte) return true;
      ((meses[mesDe(x.fecha)] ||= { ventas: [], abonos: [], compras: [], pagos: [] })[k]).push(x);
      return false;
    });
  }
  return { reciente, meses };
}

const porFecha = l => l.every((x, i) => !i || l[i - 1].fecha <= x.fecha) ? l : l.sort((a, b) => a.fecha - b.fecha);

function unirRegistro(a, b) {
  if (marca(a) === marca(b)) return a;
  const anulada = a.anulada || b.anulada;
  const fechas = [a.anuladaEn, b.anuladaEn].filter(Boolean);
  const aviso = b.aviso || a.aviso;
  const x = { ...a, ...b };
  if ('anulada' in x) x.anulada = Boolean(anulada);
  if (fechas.length) x.anuladaEn = Math.min(...fechas);
  if (aviso) { x.aviso = aviso; delete x.sinConfirmar; }
  else if (a.sinConfirmar || b.sinConfirmar) x.sinConfirmar = true;
  // Se devuelve el objeto que ya había: lo que está en pantalla sigue apuntando a él.
  return marca(x) === marca(a) ? a : marca(x) === marca(b) ? b : x;
}

// Unión de dos listas que solo crecen. Lo de `b` va primero: manda su orden.
export function unir(a = [], b = []) {
  const mios = new Map(a.map(x => [llave(x), x]));
  const out = b.map(y => {
    const k = llave(y), x = mios.get(k);
    mios.delete(k);
    return x ? unirRegistro(x, y) : y;
  });
  for (const x of mios.values()) out.push(x);
  return porFecha(out);
}

// Un valor largo (una foto) se recuerda por su huella: la base pesa poco.
const corto = v => { const s = JSON.stringify(v) ?? ''; return s.length > 80 ? '#' + s.length + '.' + fnv(s).toString(36) : s; };
const resumir = o => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, corto(v)]));
const porId = l => Object.fromEntries((l || []).map(x => [x.id, resumir(x)]));

export function resumen(db, cuenta, ahora = Date.now()) {
  const corte = corteDe(ahora);
  const { usuarios, fallos, bloqueo, ...resto } = cuenta || {};
  return {
    corte,
    ids: [...db.ventas, ...(db.compras || [])].filter(x => x.fecha >= corte).map(llave),
    anuladas: db.ventas.filter(v => v.anulada).map(llave),
    productos: porId(db.productos), clientes: porId(db.clientes), usuarios: porId(usuarios),
    tienda: resumir(db.tienda), avisos: resumir(db.avisos), cuenta: resumir(resto),
  };
}

const mismo = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

// Campo por campo: gana quien lo cambió desde `base`; si los dos, `a`.
export function campos(base, a = {}, b = {}) {
  const x = {};
  for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
    const v = base ? (corto(a[k]) === (base[k] ?? '') ? b[k] : a[k]) : k in a ? a[k] : b[k];
    if (v !== undefined) x[k] = v;
  }
  const es = o => { const ks = Object.keys(o); return ks.length === Object.keys(x).length && ks.every(k => mismo(o[k], x[k])); };
  return es(a) ? a : es(b) ? b : x;
}

// Lo que un formulario abierto cambió respecto a lo que mostraba (`antes`), puesto sobre lo que hay ahora.
export const sobre = (antes, nuevo, actual) => actual && antes ? campos(resumir(antes), nuevo, actual) : nuevo;

const igualQueBase = (base, x) => Object.keys({ ...base, ...x }).every(k => corto(x[k]) === (base[k] ?? ''));

// Productos, clientes y personas. Un borrado se respeta si el otro lado no lo tocó.
function fichas(base, a = [], b = [], extra) {
  const mios = new Map(a.map(x => [x.id, x]));
  const out = [];
  for (const y of b) {
    const x = mios.get(y.id), antes = base?.[y.id];
    mios.delete(y.id);
    if (x) out.push(extra ? extra(antes, x, y, campos(antes, x, y)) : campos(antes, x, y));
    else if (!antes || !igualQueBase(antes, y)) out.push(y);
  }
  for (const x of mios.values()) if (!base?.[x.id] || !igualQueBase(base[x.id], x)) out.push(x);
  return out;
}

// Lo que una venta o una compra movió en los dos lados a la vez, para no contarlo dos veces.
function repetido(base, aqui, nube, sinContar) {
  const corr = {};
  if (!base) return corr;
  const conocidas = new Set(base.ids), anuladas = new Set(base.anuladas);
  const suma = (id, n) => { if (n) corr[id] = (corr[id] || 0) + n; };
  const conocida = (x, k) => x.fecha < base.corte || conocidas.has(k) || anuladas.has(k);
  const mias = new Map(aqui.ventas.map(v => [llave(v), v]));
  for (const n of nube.ventas) {
    const k = llave(n), a = mias.get(k);
    if (!a) continue;
    const antes = conocida(n, k) ? anuladas.has(k) ? 0 : -1 : 0;
    const enA = a.anulada ? 0 : -1, enN = n.anulada && (anuladas.has(k) || !sinContar.has(k)) ? 0 : -1;
    const junto = a.anulada || n.anulada ? 0 : -1;
    const f = (junto - antes) - (enA - antes) - (enN - antes);
    for (const i of n.items) suma(i.id, f * i.cant);
  }
  const compras = new Set((aqui.compras || []).map(llave));
  for (const c of nube.compras || []) if (compras.has(llave(c)) && !conocida(c, llave(c))) suma(c.productoId, -c.cant);
  return corr;
}

export function mezclar(base, aqui, nube) {
  const avisos = [];
  let renombradas = false;
  const db = { ...nube.db, ...aqui.db };

  for (const k of LISTAS) {
    if (!aqui.db[k] && !nube.db[k]) continue;
    const enNube = new Set((nube.db[k] || []).map(llave));
    let l = unir(aqui.db[k], nube.db[k]);
    // Dos registros distintos con el mismo id (datos sin id propio): el que no se ha subido cambia de id.
    const usados = new Set(l.filter(x => enNube.has(llave(x))).map(x => x.id));
    l = l.map(x => {
      if (enNube.has(llave(x))) return x;
      if (!usados.has(x.id)) { usados.add(x.id); return x; }
      renombradas = true;
      const id = x.id + '.' + x.fecha.toString(36) + '.' + (x.total ?? x.valor ?? x.monto ?? x.costo).toString(36);
      usados.add(id);
      return { ...x, id };
    });
    if (k === 'ventas') l = sinRepetidos(l, new Set(l.filter(x => enNube.has(llave(x))).map(x => x.id)), avisos);
    // Un número o una transferencia corregidos obligan a reescribir el historial: si no, volvería lo de antes.
    renombradas ||= avisos.length > 0;
    db[k] = l;
  }

  const corr = repetido(base, aqui.db, nube.db, new Set(nube.sinContar));
  db.productos = fichas(base?.productos, aqui.db.productos, nube.db.productos, (antes, a, n, x) => {
    const b = antes?.stock === undefined ? null : JSON.parse(antes.stock);
    if (!Number.isInteger(a.stock) || !Number.isInteger(n.stock) || !Number.isInteger(b)) return x;
    const stock = n.stock + (a.stock - b) + (corr[n.id] || 0);
    return stock === x.stock ? x : stock === a.stock && mismo({ ...x, stock }, a) ? a : { ...x, stock };
  });
  db.clientes = fichas(base?.clientes, aqui.db.clientes, nube.db.clientes);
  db.tienda = campos(base?.tienda, aqui.db.tienda, nube.db.tienda);
  if (aqui.db.avisos || nube.db.avisos) db.avisos = campos(base?.avisos, aqui.db.avisos, nube.db.avisos);

  let cuenta = aqui.cuenta || nube.cuenta;
  if (aqui.cuenta && nube.cuenta) {
    const { usuarios: ua, fallos, bloqueo, ...a } = aqui.cuenta;
    const { usuarios: un, fallos: _f, bloqueo: _b, ...n } = nube.cuenta;
    cuenta = { ...campos(base?.cuenta, a, n), usuarios: fichas(base?.usuarios, ua, un), ...(fallos !== undefined && { fallos }), ...(bloqueo !== undefined && { bloqueo }) };
  }
  const iguales = (a, b) => a === b || (a?.length === b?.length && a.every((x, i) => x === b[i]));
  const cambio = !mismo(cuenta, aqui.cuenta) || db.tienda !== aqui.db.tienda || db.avisos !== aqui.db.avisos
    || !['productos', 'clientes', ...LISTAS].every(k => iguales(db[k], aqui.db[k]));
  return { db, cuenta, avisos, renombradas, cambio };
}

// Números repetidos y transferencias usadas dos veces.
function sinRepetidos(ventas, enNube, avisos) {
  const numero = v => (v.equipo || '') + v.n;
  const usados = new Set(ventas.filter(v => enNube.has(v.id)).map(numero));
  const ultimo = {};
  for (const v of ventas) ultimo[v.equipo || ''] = Math.max(ultimo[v.equipo || ''] || 0, v.n);
  let out = ventas.map(v => {
    if (enNube.has(v.id)) return v;
    if (!usados.has(numero(v))) { usados.add(numero(v)); return v; }
    const x = { ...v, n: ++ultimo[v.equipo || ''] };
    avisos.push(`La venta #${numero(v)} de este equipo pasa a ser la #${numero(x)}: otro equipo ya tenía ese número.`);
    usados.add(numero(x));
    return x;
  });
  const primera = new Map();
  for (const v of out) {
    if (v.anulada || !v.aviso) continue;
    const p = primera.get(v.aviso.id);
    if (!p || v.fecha < p.fecha || (v.fecha === p.fecha && v.id < p.id)) primera.set(v.aviso.id, v);
  }
  return out.map(v => {
    if (v.anulada || !v.aviso || primera.get(v.aviso.id) === v) return v;
    const { aviso, ...x } = v;
    avisos.push(`La misma transferencia se usó en las ventas #${numero(primera.get(aviso.id))} y #${numero(v)}. La #${numero(v)} queda sin confirmar: revísela en el banco.`);
    return { ...x, sinConfirmar: true };
  });
}
