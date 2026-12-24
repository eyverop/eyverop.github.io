// Caja registradora: qué billetes y monedas hay y con cuáles dar el vuelto. Sin DOM.
// El número del identificador es el valor; 1000b es el billete de mil, que convive con la moneda.
const numeroDe = v => (v.equipo || '') + v.n; // la misma de logica.js, que ya importa este archivo
export const BILLETES = ['100000', '50000', '20000', '10000', '5000', '2000', '1000b'];
export const MONEDAS = ['1000', '500', '200', '100', '50'];
export const PIEZAS = [...BILLETES, ...MONEDAS];
export const sumar = piezas => Object.entries(piezas).reduce((s, [p, n]) => s + parseInt(p) * n, 0);
export const limpiar = piezas => Object.fromEntries(PIEZAS.filter(p => piezas[p] > 0).map(p => [p, piezas[p]]));
export const validas = x => Boolean(x) && typeof x === 'object' && Object.entries(x).every(([p, n]) => PIEZAS.includes(p) && Number.isInteger(n) && n >= 0);

// Menos piezas que suman el valor, sin pasar de las que hay (hay = null: sin límite). Devuelve null si no se puede.
// Lo que no llega a una moneda de 50 se redondea a favor del cliente.
export function darVuelto(valor, hay = null) {
  const meta = Math.ceil(valor / 50);
  if (meta <= 0) return {};
  if (meta > 10000) return null; // shortcut: hasta $500.000 de vuelto; más que eso se registra sin detalle
  let mejor = new Array(meta + 1).fill(null);
  mejor[0] = { n: 0 };
  for (const p of PIEZAS) {
    const paso = parseInt(p) / 50;
    const sigue = mejor.slice();
    for (let v = paso; v <= meta; v++) {
      const tope = Math.min(Math.floor(v / paso), hay ? hay[p] || 0 : 4);
      for (let k = 1; k <= tope; k++) {
        const base = mejor[v - k * paso];
        if (base && (!sigue[v] || base.n + k < sigue[v].n)) sigue[v] = { n: base.n + k, p, k, base };
      }
    }
    mejor = sigue;
  }
  if (!mejor[meta]) return null;
  const piezas = {};
  for (let x = mejor[meta]; x.p; x = x.base) piezas[x.p] = x.k;
  return limpiar(piezas);
}

// Todo lo que movió efectivo desde una fecha, en orden. valor > 0 entra, < 0 sale.
export function movimientos(db, desde = 0) {
  const r = (db.caja || []).map(m => ({ ...m, valor: m.tipo === 'sale' ? -m.valor : m.valor, texto: m.motivo, [m.tipo === 'sale' ? 'sale' : 'entra']: m.piezas }));
  for (const v of db.ventas) {
    if (!v.pago.efectivo) continue;
    const { entra, sale } = v.piezas || {};
    const valor = entra ? sumar(entra) - sumar(sale) : v.pago.efectivo;
    r.push({ tipo: 'venta', n: v.n, fecha: v.fecha, valor, entra, sale, texto: `Venta #${numeroDe(v)}`, quien: v.vendedor });
    // Se devuelve lo recibido y se recupera el vuelto: la venta al revés.
    // Una anulada antes de que existiera la caja no trae fecha: se toma como devuelta en el momento
    if (v.anulada) r.push({ tipo: 'anulada', n: v.n, fecha: v.anuladaEn || v.fecha, valor: -valor, entra: sale, sale: entra, texto: `Devolución de la venta #${numeroDe(v)}`, quien: v.vendedor });
  }
  for (const a of db.abonos) if ((a.metodo || 'efectivo') === 'efectivo') r.push({ tipo: 'abono', fecha: a.fecha, valor: a.valor, texto: `Abono de ${db.clientes.find(c => c.id === a.clienteId)?.nombre || 'cliente'}`, quien: a.vendedor });
  return r.filter(m => m.fecha >= desde).sort((a, b) => a.fecha - b.fecha);
}

// Lo que debe haber: el último conteo y lo que se movió después. `suelto` es el efectivo del que no se anotaron billetes.
export function estado(db) {
  const conteo = (db.caja || []).findLast(m => m.tipo === 'conteo');
  if (!conteo) return null;
  const piezas = { ...conteo.piezas };
  let total = conteo.valor;
  for (const m of movimientos(db, conteo.fecha)) {
    if (m.tipo === 'conteo' || m.fecha === conteo.fecha) continue;
    total += m.valor;
    for (const [p, n] of Object.entries(m.entra || {})) piezas[p] = (piezas[p] || 0) + n;
    for (const [p, n] of Object.entries(m.sale || {})) piezas[p] = (piezas[p] || 0) - n;
  }
  const hay = limpiar(piezas); // si se dio una que no figuraba, falta en lo suelto
  return { desde: conteo.fecha, total, piezas: hay, suelto: total - sumar(hay) };
}

export function mover(db, { tipo, valor, piezas, motivo, quien, id, fecha = Date.now() }) {
  if (!['conteo', 'entra', 'sale'].includes(tipo)) throw new Error('Movimiento inválido');
  if (piezas && !validas(piezas)) throw new Error('Cantidad de billetes inválida');
  const detalle = piezas && limpiar(piezas);
  const total = detalle && Object.keys(detalle).length ? sumar(detalle) : valor;
  if (!Number.isInteger(total) || total < 0 || (tipo !== 'conteo' && !total)) throw new Error('Escribe cuánto dinero es');
  if (tipo !== 'conteo' && !motivo) throw new Error('Escribe el motivo');
  const antes = estado(db);
  if (tipo === 'sale' && antes && total > antes.total) throw new Error('En la caja no hay tanto dinero');
  const m = { id: id || 'c' + fecha + '-' + (db.caja || []).length, tipo, fecha, valor: total, motivo: motivo || (antes ? 'Conteo' : 'Apertura'), quien, ...(detalle && (Object.keys(detalle).length || tipo === 'conteo') && { piezas: detalle }) };
  if (tipo === 'conteo' && antes) m.esperado = antes.total;
  (db.caja ||= []).push(m);
  return m;
}
