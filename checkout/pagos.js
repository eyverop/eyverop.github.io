// Pagos por transferencia: unir lo que llega, saber cuál ya se usó y decir si un comprobante llegó. Sin DOM ni red.
// Ante la duda, nunca «llegó».
export const VIEJO = 30 * 60000;

// Lo que viene del lector o de otro equipo se revisa campo por campo.
export function limpio(p) {
  if (!p || typeof p.id !== 'string' || !p.id || typeof p.banco !== 'string' || typeof p.quien !== 'string'
    || !Number.isInteger(p.monto) || p.monto <= 0 || !Number.isInteger(p.fecha)) return null;
  return { id: p.id.slice(0, 80), banco: p.banco.slice(0, 80), monto: p.monto, quien: p.quien.slice(0, 60), ...(typeof p.ref === 'string' && p.ref && { ref: p.ref.slice(0, 30) }), fecha: p.fecha, duda: p.duda !== false };
}
// De viejo a nuevo y sin quitar ninguno, como las demás listas: mezcla.js las junta entre equipos.
export function unir(viejos = [], llegados) {
  const ids = new Set(viejos.map(p => p.id));
  const nuevos = llegados.filter(p => !ids.has(p.id) && ids.add(p.id));
  return { nuevos, lista: nuevos.length ? [...nuevos, ...viejos].sort((a, b) => a.fecha - b.fecha) : viejos };
}

const norma = r => String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// Dos correos del mismo banco con igual número y valor, casi a la vez, son el mismo pago.
const gemelo = (a, b) => a.ref && b.ref && a.banco === b.banco && a.monto === b.monto && norma(a.ref) === norma(b.ref) && Math.abs(a.fecha - b.fecha) < 600000;
// Devuelve pago → venta que ya lo usó (las anuladas lo sueltan).
export function usos(db) {
  const ventas = db.ventas.filter(v => !v.anulada && v.aviso);
  const porId = new Map(ventas.map(v => [v.aviso.id, v]));
  return p => porId.get(p.id) || ventas.find(v => gemelo(v.aviso, p));
}
// Lo más nuevo primero. La lista guardada más lo que solo queda en las ventas: un comprobante muy viejo sigue saliendo como usado.
export function todos(db) {
  return [...unir(db.pagos || [], db.ventas.filter(v => !v.anulada && v.aviso).map(v => ({ duda: false, ...v.aviso }))).lista].sort((a, b) => b.fecha - a.fecha);
}
export const estadoDe = (pago, usado) => {
  const venta = usado(pago);
  return venta ? { tipo: 'usado', venta } : { tipo: pago.duda ? 'dudoso' : 'libre' };
};

// Por los últimos dígitos del comprobante, por valor o por nombre.
export function buscar(lista, texto) {
  const q = texto.trim();
  if (!q) return [];
  if (/\d/.test(q)) {
    const n = /^[$\d.,\s]+$/.test(q) ? Number(q.replace(/\D/g, '')) : 0;
    const r = norma(q);
    return lista.filter(p => p.monto === n || r.length >= 4 && norma(p.ref).endsWith(r));
  }
  const llano = t => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return lista.filter(p => llano(p.quien).includes(llano(q)));
}

// { tipo: llego | otro-valor | ya-usado | dudoso | no-llega | sin-vigilar, pago?, venta?, viejo?, sinRef? } o null si falta qué buscar.
export function veredicto(db, { monto = 0, ref = '', vigilando, ahora = Date.now() }) {
  const r = norma(ref);
  if (r ? r.length < 4 : !monto) return null;
  const lista = todos(db);
  const usado = usos(db);
  const suyos = lista.filter(p => r ? norma(p.ref).endsWith(r) : p.monto === monto);
  const vale = p => !monto || p.monto === monto;
  const libre = p => !p.duda && !usado(p);
  // ciego: sin vigilar, otro equipo pudo usarlo ya.
  const es = (tipo, pago) => ({ tipo, pago, venta: usado(pago), viejo: ahora - pago.fecha > VIEJO, ciego: !vigilando });
  let p;
  if ((p = suyos.find(p => vale(p) && libre(p)))) return es('llego', p);
  if ((p = suyos.find(p => vale(p) && usado(p)))) return es('ya-usado', p);
  if ((p = suyos.find(p => vale(p)))) return es('dudoso', p);
  if (suyos.length) return es(usado(suyos[0]) ? 'ya-usado' : 'otro-valor', suyos[0]);
  return { tipo: vigilando ? 'no-llega' : 'sin-vigilar', sinRef: r && monto ? lista.find(p => !p.ref && p.monto === monto && libre(p)) : undefined };
}

// Solo cuenta como valor lo escrito como plata ($2000, 2.000): «2000» a secas son los últimos dígitos de un comprobante.
export const valorEscrito = q => /^[$\d.,\s]+$/.test(q) && /[$.,]/.test(q) ? Number(q.replace(/\D/g, '')) : 0;

// Con la lista completa, o cortada por llena, basta pedir desde una hora antes: un buzón lleno no queda «sin vigilar».
export const siguienteDesde = ({ revisado, falta, sobra }, anterior) => revisado && (sobra || !falta) ? revisado - 36e5 : anterior;

// «Atento» solo si la última revisión salió bien, está completa y es reciente.
export const atento = ({ ultima, error, falta }, ahora = Date.now()) => Boolean(ultima && !error && !falta && ahora - ultima < 45000);

// Para la demostración.
const EJEMPLOS = [['Nequi', 18500, 'Carlos Ruiz', 'M10482733'], ['Bancolombia', 42000, 'Ana Gómez', '7781204456'], ['Daviplata y Davivienda', 9800, 'Luis Mora', '55310027']];
export const ejemplo = (n, ahora) => {
  const [banco, monto, quien, ref] = EJEMPLOS[n % EJEMPLOS.length];
  return { id: 'demo' + n, banco, monto, quien, ref: ref + (n >= EJEMPLOS.length ? n : ''), fecha: ahora, duda: false };
};
export const ejemplos = ahora => EJEMPLOS.map((_, i) => ejemplo(i, ahora - (i + 1) * 1500000));
