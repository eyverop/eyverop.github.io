// Reglas puras de Checkout (sin DOM): las usa la app y las prueba tests/.
// Dinero en pesos enteros; los precios ya incluyen IVA.
import { limpiar, sumar, validas } from './caja.js';

// Un mismo UPC llega con 12 cifras o con un 0 delante, según el lector.
export const codigoLimpio = c => c.trim().replace(/^0(?=\d{12}$)/, '');
export const METODOS = ['efectivo', 'tarjeta', 'transferencia', 'fiado'];
export const IVAS = [0, 5, 19];
export const PRUEBA_VACIA = () => ({
  v: 1,
  tienda: { nombre: 'Mi tienda', nit: '', direccion: '', telefono: '', papel: 58 },
  productos: [], clientes: [], ventas: [], abonos: [], caja: [],
});

export const pesos = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export const totalDe = items => items.reduce((s, i) => s + i.precio * i.cant, 0);

export function ivaDe(items) {
  const bruto = {};
  for (const i of items) if (i.iva) bruto[i.iva] = (bruto[i.iva] || 0) + i.precio * i.cant;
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

// extra: { piezas: { entra, sale } } con los billetes de la mano a la caja, y { aviso } con la transferencia verificada.
export function vender(db, items, pago, clienteId = null, fecha = Date.now(), vendedor = null, { piezas, aviso } = {}) {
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
    n: db.ventas.reduce((m, v) => Math.max(m, v.n), 0) + 1,
    fecha, total, vuelto, clienteId, vendedor, anulada: false,
    items: items.map(({ id, nombre, precio, iva, cant }) => ({ id, nombre, precio, iva, cant })),
    pago: { ...pago, efectivo: pago.efectivo - vuelto },
    ...(piezas && { piezas: { entra: limpiar(piezas.entra), sale: limpiar(piezas.sale) } }),
    ...(aviso && { aviso: { id: aviso.id, banco: aviso.banco, quien: aviso.quien, monto: aviso.monto, fecha: aviso.fecha } }),
  };
  moverStock(db, venta.items, -1);
  db.ventas.push(venta);
  return venta;
}

function moverStock(db, items, signo) {
  for (const i of items) {
    const p = db.productos.find(p => p.id === i.id);
    if (p && p.stock !== null) p.stock += signo * i.cant;
  }
}

// Las ventas no se borran: se anulan y devuelven el inventario.
export function anular(db, n, fecha = Date.now()) {
  const v = db.ventas.find(v => v.n === n);
  if (!v || v.anulada) return;
  v.anulada = true;
  v.anuladaEn = fecha;
  moverStock(db, v.items, 1);
}

export const saldoDe = (db, clienteId) =>
  db.ventas.filter(v => !v.anulada && v.clienteId === clienteId).reduce((s, v) => s + v.pago.fiado, 0) -
  db.abonos.filter(a => a.clienteId === clienteId).reduce((s, a) => s + a.valor, 0);

export function abonar(db, clienteId, valor, fecha = Date.now(), metodo = 'efectivo', vendedor = null) {
  if (!Number.isInteger(valor) || valor <= 0) throw new Error('Escribe un valor mayor que cero');
  if (valor > saldoDe(db, clienteId)) throw new Error('El abono supera la deuda');
  db.abonos.push({ clienteId, valor, fecha, metodo, vendedor });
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

// Valida una copia de seguridad antes de reemplazar los datos.
export function validarCopia(d) {
  const texto = x => typeof x === 'string';
  const entero = Number.isInteger;
  const listas = ['productos', 'clientes', 'ventas', 'abonos'];
  const quien = u => u == null || (texto(u.id) && texto(u.nombre));
  const hay = (x, vale) => x === undefined || vale(x); // lo que no existía en las copias de antes
  const item = i => i && texto(i.nombre) && entero(i.precio) && entero(i.cant) && IVAS.includes(i.iva);
  const ok = d && d.v === 1 && d.tienda && texto(d.tienda.nombre) && listas.every(k => Array.isArray(d[k]))
    && d.productos.every(p => texto(p.id) && texto(p.nombre) && texto(p.codigo) && entero(p.precio)
      && hay(p.foto, texto) && IVAS.includes(p.iva) && (p.stock === null || entero(p.stock)) && entero(p.minimo))
    && d.clientes.every(c => texto(c.id) && texto(c.nombre) && texto(c.telefono))
    && d.ventas.every(v => entero(v.n) && entero(v.fecha) && entero(v.total) && Array.isArray(v.items)
      && v.items.every(item) && quien(v.vendedor) && v.pago && METODOS.every(m => entero(v.pago[m]))
      && hay(v.anuladaEn, entero) && hay(v.piezas, p => p && validas(p.entra) && validas(p.sale))
      && hay(v.aviso, a => a && texto(a.id) && texto(a.banco) && texto(a.quien) && entero(a.monto) && entero(a.fecha)))
    && d.abonos.every(a => texto(a.clienteId) && entero(a.valor) && entero(a.fecha) && hay(a.metodo, m => METODOS.includes(m)) && quien(a.vendedor))
    && hay(d.caja, c => Array.isArray(c) && c.every(m => ['conteo', 'entra', 'sale'].includes(m.tipo) && entero(m.fecha) && entero(m.valor) && texto(m.motivo) && hay(m.esperado, entero) && hay(m.piezas, validas) && quien(m.quien)))
    && hay(d.avisos, a => a && [a.bancos, a.otros].every(l => Array.isArray(l) && l.every(texto)));
  if (!ok) throw new Error('El archivo no es una copia de Checkout válida');
  return d;
}

// Líneas del recibo: { t: texto, d: texto a la derecha, c: centrado, g: grande, raya }
export function recibo(db, v) {
  const t = db.tienda;
  const cliente = db.clientes.find(c => c.id === v.clienteId);
  const L = [{ t: t.nombre, c: true, g: true }];
  if (t.nit) L.push({ t: 'NIT ' + t.nit, c: true });
  if (t.direccion) L.push({ t: t.direccion, c: true });
  if (t.telefono) L.push({ t: 'Tel. ' + t.telefono, c: true });
  L.push({ raya: true }, { t: 'Venta #' + v.n, d: new Date(v.fecha).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' }) });
  if (v.anulada) L.push({ t: '*** ANULADA ***', c: true, g: true });
  if (cliente) L.push({ t: 'Cliente: ' + cliente.nombre });
  if (v.vendedor) L.push({ t: 'Atendió: ' + v.vendedor.nombre });
  L.push({ raya: true });
  for (const i of v.items) L.push({ t: i.nombre }, { t: `  ${i.cant} x ${pesos(i.precio)}`, d: pesos(i.precio * i.cant) });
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
