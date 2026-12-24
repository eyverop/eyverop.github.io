// Reglas puras de Checkout (sin DOM): las usa la app y las prueba tests/.
// Dinero en pesos enteros; los precios ya incluyen IVA.
import { limpiar, mover, sumar, validas } from './caja.js';

// Un mismo UPC llega con 12 cifras o con un 0 delante, según el lector.
export const codigoLimpio = c => c.trim().replace(/^0(?=\d{12}$)/, '');
// Junta las teclas de un lector (menos de `max` ms entre una y otra, terminadas en Enter) y devuelve el código.
export function rafaga(max = 50) {
  let junto = '', antes = -Infinity;
  return (tecla, ahora) => {
    if (tecla === 'Shift') return null;
    const seguida = ahora - antes < max;
    antes = ahora;
    if (tecla === 'Enter') {
      const c = seguida ? junto : '';
      junto = '';
      return c.length >= 3 ? c : null;
    }
    junto = tecla.length === 1 ? (seguida ? junto : '') + tecla : '';
    return null;
  };
}
export const METODOS = ['efectivo', 'tarjeta', 'transferencia', 'fiado'];
export const IVAS = [0, 5, 19];
export const PRUEBA_VACIA = () => ({
  v: 1,
  tienda: { nombre: 'Mi tienda', nit: '', direccion: '', telefono: '', papel: 58 },
  productos: [], clientes: [], ventas: [], abonos: [], caja: [],
});

export const pesos = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');

// Lo que se vende por peso lleva la cantidad en gramos y el precio por kilo.
// `valor`: lo pedido en plata («$2.000 de queso») se cobra exacto aunque los gramos se redondeen.
export const valorDe = i => i.valor ?? (i.peso ? Math.round(i.precio * i.cant / 1000) : i.precio * i.cant);
export const cantidadDe = i => !i.peso ? String(i.cant) : i.cant < 1000 ? `${i.cant} g` : `${(i.cant / 1000).toLocaleString('es-CO', { maximumFractionDigits: 3 })} kg`;
export const totalDe = items => items.reduce((s, i) => s + valorDe(i), 0);
export const costoDe = i => i.peso ? Math.round(i.costo * i.cant / 1000) : i.costo * i.cant;
// Precio menos costo. Una venta con algún producto sin costo no entra: se cuenta aparte.
export function ganancia(ventas) {
  let valor = 0, sinCosto = 0;
  for (const v of ventas) {
    if (v.anulada) continue;
    if (v.items.some(i => i.costo === undefined)) sinCosto++;
    else valor += v.total - v.items.reduce((s, i) => s + costoDe(i), 0);
  }
  return { valor, sinCosto };
}
// Entra mercancía: suma existencias, promedia el costo y, si se pagó de la caja, anota la salida.
// `cant` en unidades o gramos; `costo` es lo que se pagó por todo.
export function comprar(db, { productoId, cant, costo, proveedor = '', deCaja, quien, id, fecha = Date.now() }) {
  const p = db.productos.find(p => p.id === productoId);
  if (!p) throw new Error('Elija el producto');
  if (!Number.isInteger(cant) || cant < 1) throw new Error('Escriba cuánto entró');
  if (!Number.isInteger(costo) || costo < 1) throw new Error('Escriba cuánto costó');
  if (deCaja) mover(db, { tipo: 'sale', valor: costo, motivo: 'Compra: ' + p.nombre, quien, fecha, id: id && 'c' + id });
  const porUno = p.peso ? 1000 : 1;
  const antes = p.costo !== undefined && p.stock > 0 ? p.stock : 0; // sin existencias o sin costo, manda el de ahora
  p.costo = Math.round(((antes ? p.costo * antes : 0) + costo * porUno) / (antes + cant));
  if (p.stock !== null) p.stock += cant;
  const compra = { id: id || 'e' + fecha + '-' + (db.compras || []).length, fecha, productoId, nombre: p.nombre, cant, costo, proveedor, quien, ...(p.peso && { peso: true }) };
  (db.compras ||= []).push(compra);
  return compra;
}
export const existencias = (p, n = p.stock) => p.peso ? `${(n / 1000).toLocaleString('es-CO', { maximumFractionDigits: 3 })} kg` : String(n);
// En Colombia la libra de tienda es de 500 g. «plata»: los gramos que salen por ese dinero.
export function gramos(modo, cuanto, precioKilo) {
  const g = Math.round(modo === 'plata' ? cuanto * 1000 / precioKilo : cuanto * { g: 1, lb: 500, kg: 1000 }[modo]);
  if (!(g >= 1 && g <= 1e6)) throw new Error('Escriba cuánto lleva');
  return g;
}

// Pone las líneas de una cuenta abierta al precio de hoy. Sin producto (borrado o archivado) quedan como estaban.
export function alPrecio(items, productos) {
  for (const i of items) {
    const p = productos.find(p => p.id === i.id);
    if (!p || p.archivado || Boolean(p.peso) !== Boolean(i.peso)) continue;
    if (p.nombre !== i.nombre || p.iva !== i.iva) i.cambio = true;
    if (p.precio !== i.precio) {
      i.antes ??= i.precio;
      if (i.valor !== undefined && p.precio) i.cant = Math.max(1, Math.round(i.valor * 1000 / p.precio));
    }
    Object.assign(i, { nombre: p.nombre, precio: p.precio, iva: p.iva });
    if (i.antes === i.precio) delete i.antes;
  }
}

// Lo que más veces se vendió en los 30 días anteriores a hoy va primero: el orden no cambia durante el día.
export function ordenVenta(db, productos, hoy = new Date()) {
  const dia = n => new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - n).getTime();
  const veces = new Map();
  for (const v of db.ventas) if (!v.anulada && v.fecha >= dia(30) && v.fecha < dia(0)) for (const i of v.items) veces.set(i.id, (veces.get(i.id) || 0) + 1);
  return [...productos].sort((a, b) => (veces.get(b.id) || 0) - (veces.get(a.id) || 0));
}

// Cada equipo numera sus ventas: el primero no lleva letra; los demás, sí. Así dos equipos no repiten número.
export const numeroDe = v => (v.equipo || '') + v.n;
// Lo guardado antes no tenía id. Sale de los datos, para que todos los equipos lleguen al mismo.
export function alDia(db) {
  for (const v of db.ventas) v.id ||= 'v' + numeroDe(v);
  for (const [k, l] of [['a', db.abonos], ['c', db.caja || []]]) l.forEach((x, i) => x.id ||= k + x.fecha + '-' + i);
  return db;
}

export function ivaDe(items) {
  const bruto = {};
  for (const i of items) if (i.iva) bruto[i.iva] = (bruto[i.iva] || 0) + valorDe(i);
  return Object.fromEntries(Object.entries(bruto).map(([t, b]) => [t, Math.round(b - b / (1 + t / 100))]));
}

// Devuelve el vuelto. Lo que no es efectivo no puede pasar del total.
export function revisarPago(total, pago, clienteId) {
  for (const m of METODOS) if (!Number.isInteger(pago[m]) || pago[m] < 0) throw new Error('Valor de pago inválido');
  const otros = pago.tarjeta + pago.transferencia + pago.fiado;
  if (otros > total) throw new Error('Tarjeta, transferencia y fiado superan el total');
  if (pago.efectivo + otros < total) throw new Error('Falta dinero: ' + pesos(total - pago.efectivo - otros));
  if (pago.fiado && !clienteId) throw new Error('Elige el cliente al que se le fía');
  return pago.efectivo + otros - total;
}

// extra: { piezas: { entra, sale } } con los billetes de la mano a la caja; { aviso } con la transferencia verificada;
// { sinConfirmar } si se entregó sin ver llegar la plata; { id, equipo } para que dos equipos no choquen.
export function vender(db, items, pago, clienteId = null, fecha = Date.now(), vendedor = null, { piezas, aviso, sinConfirmar, id, equipo = '' } = {}) {
  if (!items.length) throw new Error('La cuenta está vacía');
  for (const i of items) if (!Number.isInteger(i.cant) || i.cant < 1) throw new Error('Cantidad inválida: ' + i.nombre);
  const total = totalDe(items);
  const vuelto = revisarPago(total, pago, clienteId);
  if (piezas) {
    if (!validas(piezas.entra) || !validas(piezas.sale)) throw new Error('Cantidad de billetes inválida');
    if (sumar(piezas.entra) !== pago.efectivo) throw new Error('Los billetes recibidos no suman lo recibido');
    const resto = sumar(piezas.sale) - vuelto;
    if (resto < 0 || resto >= 50) throw new Error('Los billetes que entregas no suman el vuelto: ' + pesos(vuelto)); // se redondea a la moneda de 50
  }
  if (aviso && db.ventas.some(v => !v.anulada && v.aviso?.id === aviso.id)) throw new Error('Esa transferencia ya pagó otra venta');
  const venta = {
    n: db.ventas.reduce((m, v) => (v.equipo || '') === equipo ? Math.max(m, v.n) : m, 0) + 1,
    ...(equipo && { equipo }),
    fecha, total, vuelto, clienteId, vendedor, anulada: false,
    // el costo se congela con la venta: el de hoy del producto
    items: items.map(({ id, nombre, precio, iva, cant, peso, costo, valor }) => {
      const p = db.productos.find(p => p.id === id);
      if (p && Boolean(p.peso) === Boolean(peso)) costo = p.costo;
      return { id, nombre, precio, iva, cant, ...(peso && { peso }), ...(valor !== undefined && { valor }), ...(costo !== undefined && { costo }) };
    }),
    pago: { ...pago, efectivo: pago.efectivo - vuelto },
    ...(piezas && { piezas: { entra: limpiar(piezas.entra), sale: limpiar(piezas.sale) } }),
    ...(aviso && { aviso: { id: aviso.id, banco: aviso.banco, quien: aviso.quien, monto: aviso.monto, fecha: aviso.fecha, ...(aviso.ref && { ref: aviso.ref }) } }),
    ...(sinConfirmar && !aviso && { sinConfirmar: true }),
  };
  venta.id = id || 'v' + numeroDe(venta);
  moverStock(db, venta.items, -1);
  // deuda nueva: la promesa que quedó de una deuda ya saldada no cuenta
  if (pago.fiado && saldoDe(db, clienteId) <= 0) delete db.clientes.find(c => c.id === clienteId)?.promesa;
  db.ventas.push(venta);
  return venta;
}

function moverStock(db, items, signo) {
  for (const i of items) {
    const p = db.productos.find(p => p.id === i.id);
    // si después cambió entre unidades y peso, la cantidad vieja ya no dice nada
    if (p && p.stock !== null && Boolean(p.peso) === Boolean(i.peso)) p.stock += signo * i.cant;
  }
}

// Las ventas no se borran: se anulan y devuelven el inventario.
export function anular(db, id, fecha = Date.now()) {
  const v = db.ventas.find(v => v.id === id);
  if (!v || v.anulada) return;
  v.anulada = true;
  v.anuladaEn = fecha;
  moverStock(db, v.items, 1);
}

export const saldoDe = (db, clienteId) =>
  db.ventas.filter(v => !v.anulada && v.clienteId === clienteId).reduce((s, v) => s + v.pago.fiado, 0) -
  db.abonos.filter(a => a.clienteId === clienteId).reduce((s, a) => s + a.valor, 0);

export function abonar(db, clienteId, valor, fecha = Date.now(), metodo = 'efectivo', vendedor = null, id = 'a' + fecha + '-' + db.abonos.length) {
  if (!Number.isInteger(valor) || valor <= 0) throw new Error('Escribe un valor mayor que cero');
  if (valor > saldoDe(db, clienteId)) throw new Error('El abono supera la deuda');
  db.abonos.push({ id, clienteId, valor, fecha, metodo, vendedor });
  if (!saldoDe(db, clienteId)) delete db.clientes.find(c => c.id === clienteId)?.promesa;
}

// Fiado: primero los vencidos (el más atrasado arriba), luego los que prometieron, los demás que deben y al final los que están al día.
export function porCobrar(db, hoy) {
  const lista = db.clientes.map(c => {
    const saldo = saldoDe(db, c.id);
    return { c, saldo, vencido: saldo > 0 && c.promesa !== undefined && c.promesa < hoy };
  });
  const grupo = x => x.saldo <= 0 ? 3 : x.c.promesa === undefined ? 2 : x.vencido ? 0 : 1;
  return lista.sort((a, b) => grupo(a) - grupo(b) || (grupo(a) < 2 ? a.c.promesa - b.c.promesa : b.saldo - a.saldo));
}

export const diaLargo = f => new Date(f).toLocaleDateString('es-CO', { day: 'numeric', month: 'long' });
export function mensajeCobro(tienda, cliente, saldo, hoy) {
  const p = cliente.promesa;
  return [`Hola ${cliente.nombre}, le saluda ${tienda.nombre}. Su saldo es de ${pesos(saldo)}.`,
    p === undefined ? '' : p < hoy ? `Habíamos quedado para el ${diaLargo(p)}.` : `Quedamos para el ${diaLargo(p)}.`,
    tienda.llave ? `Si le queda fácil, puede enviarlo a nuestra llave Bre-B: ${tienda.llave}` : '',
    '¡Muchas gracias!'].filter(Boolean).join('\n');
}

// Con vendedorId cuenta solo las ventas de esa persona.
export function resumen(db, desde, vendedorId = null, hasta = Infinity) {
  const ventas = db.ventas.filter(v => !v.anulada && v.fecha >= desde && v.fecha < hasta && (!vendedorId || v.vendedor?.id === vendedorId));
  const por = Object.fromEntries(METODOS.map(m => [m, ventas.reduce((s, v) => s + v.pago[m], 0)]));
  return {
    cantidad: ventas.length,
    total: ventas.reduce((s, v) => s + v.total, 0),
    abonos: db.abonos.filter(a => a.fecha >= desde && a.fecha < hasta).reduce((s, a) => s + a.valor, 0),
    iva: ivaDe(ventas.flatMap(v => v.items)),
    por,
  };
}

// Total vendido en cada uno de los últimos días; el último es hoy.
export function porDia(db, dias = 7, hoy = new Date()) {
  return Array.from({ length: dias }, (_, i) => {
    const dia = n => new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - dias + 1 + i + n).getTime();
    const total = db.ventas.filter(v => !v.anulada && v.fecha >= dia(0) && v.fecha < dia(1)).reduce((s, v) => s + v.total, 0);
    return { fecha: dia(0), total };
  });
}

// Las celdas que empiezan por = + - @ se neutralizan para que Excel no las ejecute.
export function csv(filas) {
  return filas.map(f => f.map(c => {
    let s = String(c);
    if (typeof c === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(';')).join('\r\n');
}

export function telefonoWa(tel) {
  const d = String(tel || '').replace(/\D/g, '');
  return d.length === 10 && d.startsWith('3') ? '57' + d : d;
}

// ¿Facturar? Fuentes y fecha de consulta en DIAN. UVT 2026: Resolución DIAN 238 de 2025.
export const DIAN = {
  consultado: '23 de diciembre de 2026', uvt: 52374, tope: 3500 * 52374,
  preguntas: [
    ['persona', '¿La tienda es de una persona natural (no de una sociedad)?'],
    ['ingresos', '¿Los ingresos brutos del negocio fueron menores a 3.500 UVT el año pasado y también van por debajo este año?'],
    ['local', '¿Tiene un solo local, sede o negocio?'],
    ['franquicia', '¿Trabaja sin franquicia, concesión, regalías ni otro sistema que explote intangibles?'],
    ['aduana', '¿Está seguro de no ser usuario aduanero?'],
    ['contratos', '¿Ningún contrato de venta o servicio gravado llegó a 3.500 UVT, ni el año pasado ni este?'],
    ['bancos', '¿Sus consignaciones, depósitos e inversiones quedaron en 3.500 UVT o menos, el año pasado y este?'],
    ['simple', '¿Está inscrito en el Régimen Simple de Tributación (SIMPLE)?'],
  ],
  fuentes: [
    ['DIAN: condiciones para no ser responsable de IVA', 'https://www.dian.gov.co/impuestos/RUT/Paginas/Responsabilidades-y-Usuarios-Aduaneros.aspx'],
    ['DIAN, Resolución 165 de 2023: quién debe facturar (artículos 7 y 8)', 'https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0165_2023.htm'],
    ['DIAN, Resolución 238 de 2025: UVT de 2026', 'https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0238_2025.htm'],
  ],
};
// respuestas: { clave: 'si' | 'no' | 'nose' }. Ante la duda, al contador.
export function orientarDian(r) {
  if (r.simple === 'si') return 'simple';
  return DIAN.preguntas.every(([k]) => r[k] === (k === 'simple' ? 'no' : 'si')) ? 'noResponsable' : 'contador';
}

// Las filas del CSV de Ventas. Costo y ganancia solo salen para quien administra.
export function filasVentas(ventas, conCosto) {
  return [
    ['venta', 'fecha', 'total', ...METODOS, 'iva', 'anulada', 'atendió', 'productos', 'gramos por peso', ...(conCosto ? ['costo', 'ganancia'] : []), 'comprobante', 'sin confirmar'],
    ...ventas.map(v => {
      const costo = v.items.every(i => i.costo !== undefined) ? v.items.reduce((s, i) => s + costoDe(i), 0) : '';
      const a = v.aviso;
      return [numeroDe(v), new Date(v.fecha).toLocaleString('es-CO'), v.total, ...METODOS.map(m => v.pago[m]),
        Object.values(ivaDe(v.items)).reduce((s, x) => s + x, 0), v.anulada ? 'sí' : 'no', v.vendedor?.nombre || '',
        v.items.map(i => `${cantidadDe(i)} ${i.nombre}`).join(', '), v.items.reduce((s, i) => s + (i.peso ? i.cant : 0), 0) || '',
        // vacío: algún producto sin costo; una anulada no ganó nada
        ...(conCosto ? [costo, costo === '' || v.anulada ? '' : v.total - costo] : []),
        a ? [a.banco, a.quien, a.ref].filter(Boolean).join(' · ') : '', v.sinConfirmar ? 'sí' : 'no'];
    }),
  ];
}

// Valida una copia de seguridad antes de reemplazar los datos.
export function validarCopia(d) {
  const texto = x => typeof x === 'string';
  const entero = Number.isInteger;
  const listas = ['productos', 'clientes', 'ventas', 'abonos'];
  const quien = u => u == null || (texto(u.id) && texto(u.nombre));
  const hay = (x, vale) => x === undefined || vale(x); // lo que no existía en las copias de antes
  const item = i => i && texto(i.nombre) && entero(i.precio) && entero(i.cant) && IVAS.includes(i.iva) && hay(i.costo, entero) && hay(i.valor, entero) && bandera(i.peso);
  const bandera = x => x === undefined || typeof x === 'boolean';
  const ok = d && d.v === 1 && d.tienda && texto(d.tienda.nombre) && listas.every(k => Array.isArray(d[k]))
    && d.productos.every(p => texto(p.id) && texto(p.nombre) && texto(p.codigo) && entero(p.precio)
      && hay(p.foto, texto) && hay(p.costo, entero) && bandera(p.peso) && bandera(p.archivado) && IVAS.includes(p.iva) && (p.stock === null || entero(p.stock)) && entero(p.minimo))
    && d.clientes.every(c => texto(c.id) && texto(c.nombre) && texto(c.telefono) && hay(c.promesa, entero))
    && d.ventas.every(v => entero(v.n) && entero(v.fecha) && entero(v.total) && Array.isArray(v.items)
      && v.items.every(item) && quien(v.vendedor) && v.pago && METODOS.every(m => entero(v.pago[m]))
      && hay(v.anuladaEn, entero) && hay(v.piezas, p => p && validas(p.entra) && validas(p.sale))
      && hay(v.aviso, a => a && texto(a.id) && texto(a.banco) && texto(a.quien) && entero(a.monto) && entero(a.fecha) && hay(a.ref, texto))
      && hay(v.id, texto) && hay(v.equipo, texto) && bandera(v.sinConfirmar) && bandera(v.aparte))
    && d.abonos.every(a => texto(a.clienteId) && entero(a.valor) && entero(a.fecha) && hay(a.metodo, m => METODOS.includes(m)) && quien(a.vendedor))
    && hay(d.caja, c => Array.isArray(c) && c.every(m => ['conteo', 'entra', 'sale'].includes(m.tipo) && entero(m.fecha) && entero(m.valor) && texto(m.motivo) && hay(m.esperado, entero) && hay(m.piezas, validas) && quien(m.quien)))
    && hay(d.avisos, a => a && [a.bancos, a.otros].every(l => Array.isArray(l) && l.every(texto)) && hay(a.cuenta, texto) && hay(a.lector, l => l === true))
    && hay(d.tienda.llave, texto)
    && hay(d.pagos, l => Array.isArray(l) && l.every(p => p && texto(p.id) && texto(p.banco) && texto(p.quien) && entero(p.monto) && entero(p.fecha) && hay(p.ref, texto)))
    && hay(d.compras, l => Array.isArray(l) && l.every(c => c && texto(c.id) && entero(c.fecha) && texto(c.productoId) && texto(c.nombre) && entero(c.cant) && entero(c.costo) && texto(c.proveedor) && quien(c.quien)));
  if (!ok) throw new Error('El archivo no es una copia de Checkout válida');
  return alDia(d);
}

// Líneas del recibo: { t: texto, d: texto a la derecha, c: centrado, g: grande, raya }
export function recibo(db, v) {
  const t = db.tienda;
  const cliente = db.clientes.find(c => c.id === v.clienteId);
  const L = [{ t: t.nombre, c: true, g: true }];
  if (t.nit) L.push({ t: 'NIT ' + t.nit, c: true });
  if (t.direccion) L.push({ t: t.direccion, c: true });
  if (t.telefono) L.push({ t: 'Tel. ' + t.telefono, c: true });
  L.push({ raya: true }, { t: 'Venta #' + numeroDe(v), d: new Date(v.fecha).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' }) });
  if (v.anulada) L.push({ t: '*** ANULADA ***', c: true, g: true });
  if (cliente) L.push({ t: 'Cliente: ' + cliente.nombre });
  if (v.vendedor) L.push({ t: 'Atendió: ' + v.vendedor.nombre });
  L.push({ raya: true });
  for (const i of v.items) L.push({ t: i.nombre }, { t: `  ${cantidadDe(i)} x ${pesos(i.precio)}${i.peso ? '/kg' : ''}`, d: pesos(valorDe(i)) });
  L.push({ raya: true });
  for (const [tasa, valor] of Object.entries(ivaDe(v.items))) L.push({ t: `IVA ${tasa}% incluido`, d: pesos(valor) });
  L.push({ t: 'TOTAL', d: pesos(v.total), g: true });
  for (const m of METODOS) if (v.pago[m]) L.push({ t: m[0].toUpperCase() + m.slice(1), d: pesos(v.pago[m]) });
  if (v.vuelto) L.push({ t: 'Recibido', d: pesos(v.pago.efectivo + v.vuelto) }, { t: 'Vuelto', d: pesos(v.vuelto) });
  if (v.aviso) L.push({ t: 'Aviso de ' + v.aviso.banco, d: v.aviso.quien });
  L.push({ raya: true }, { t: '¡Gracias por su compra!', c: true }, { t: 'No es factura electrónica', c: true });
  return L;
}

// Imagen RGBA → ESC/POS (GS v 0), en franjas para no llenar el búfer de la impresora.
export function escpos(rgba, ancho, alto) {
  const bytesFila = Math.ceil(ancho / 8);
  const out = [0x1b, 0x40];
  for (let y0 = 0; y0 < alto; y0 += 128) {
    const h = Math.min(128, alto - y0);
    out.push(0x1d, 0x76, 0x30, 0, bytesFila & 255, bytesFila >> 8, h & 255, h >> 8);
    for (let y = y0; y < y0 + h; y++) {
      for (let b = 0; b < bytesFila; b++) {
        let byte = 0;
        for (let bit = 0; bit < 8; bit++) {
          const x = b * 8 + bit;
          if (x < ancho && rgba[(y * ancho + x) * 4] < 128) byte |= 0x80 >> bit;
        }
        out.push(byte);
      }
    }
  }
  out.push(0x1b, 0x64, 4); // avanza el papel
  return new Uint8Array(out);
}

// PDF de una página que envuelve el JPEG del recibo (así salen tildes y ñ sin fuentes).
export function pdfDeJpeg(jpeg, ancho, alto, anchoMm) {
  const w = +(anchoMm * 72 / 25.4).toFixed(2);
  const h = +(w * alto / ancho).toFixed(2);
  const enc = new TextEncoder();
  const partes = [];
  const posiciones = [];
  let largo = 0;
  const pon = x => { const b = typeof x === 'string' ? enc.encode(x) : x; partes.push(b); largo += b.length; };
  const obj = (...cuerpo) => { posiciones.push(largo); pon(`${posiciones.length} 0 obj\n`); cuerpo.forEach(pon); pon('\nendobj\n'); };
  const dibujo = `q ${w} 0 0 ${h} 0 0 cm /R Do Q`;
  pon('%PDF-1.4\n');
  obj('<</Type/Catalog/Pages 2 0 R>>');
  obj('<</Type/Pages/Kids[3 0 R]/Count 1>>');
  obj(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Resources<</XObject<</R 4 0 R>>>>/Contents 5 0 R>>`);
  obj(`<</Type/XObject/Subtype/Image/Width ${ancho}/Height ${alto}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpeg.length}>>\nstream\n`, jpeg, '\nendstream');
  obj(`<</Length ${dibujo.length}>>\nstream\n${dibujo}\nendstream`);
  const xref = largo;
  pon(`xref\n0 6\n0000000000 65535 f \n${posiciones.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}`);
  pon(`trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
  const pdf = new Uint8Array(largo);
  let i = 0;
  for (const p of partes) { pdf.set(p, i); i += p.length; }
  return pdf;
}
