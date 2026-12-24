// Tienda ficticia para probar sin cuenta, para las capturas y para el video.
import { mover } from './caja.js';
import { PRUEBA_VACIA, comprar, totalDe, vender } from './logica.js';

export const cuentaDemo = () => ({
  v: 1, demo: true,
  usuarios: [{ id: 'u0', nombre: 'Camila', rol: 'dueno' }, { id: 'u1', nombre: 'Andrés', rol: 'vendedor' }, { id: 'u2', nombre: 'Laura', rol: 'vendedor' }],
});

export function demo() {
  const db = PRUEBA_VACIA();
  db.tienda = { nombre: 'Tienda La Esquina', nit: '900.000.000-0', direccion: 'Calle 10 # 4-21', telefono: '300 000 0000', papel: 58 };
  const P = [
    ['Arroz 500 g', '7700001', 2600, 0, 90, '7702511000014'], ['Panela 1 kg', '7700002', 5200, 0, 60, '7709990514032'], ['Café molido 300 g', '7700003', 9800, 5, 44, '7702032109227'],
    ['Gaseosa 1,75 L', '7700004', 6500, 19, 25, '7702535025482'], ['Jabón de baño x 3', '7700005', 3200, 19, 70, '7702010920615'], ['Leche 900 ml', '7700006', 4300, 0, 33, '7707361719802'],
    ['Galletas surtidas', '7700007', 4800, 19, 80, '7702025143894'], ['Aceite 900 ml', '7700008', 11500, 19, 48, '7701018065991'], ['Huevos x 12', '7700009', 8900, 0, 40, '7709678011495'],
  ];
  // Costos de ejemplo; a las galletas les falta, para que se vea el aviso
  const C = [2000, 4100, 7600, 4800, 2200, 3400, undefined, 8900, 7000];
  db.productos = P.map(([nombre, codigo, precio, iva, stock, foto], i) => ({ id: 'p' + i, nombre, codigo, precio, iva, stock, minimo: 5, foto: `/checkout/catalogo/fotos/${foto}.webp`, ...(C[i] && { costo: C[i] }) }));
  // Por peso: precio y costo por kilo, existencias en gramos
  db.productos.push({ id: 'p9', nombre: 'Queso campesino', codigo: '', precio: 24000, costo: 17000, iva: 0, stock: 4000, minimo: 1000, peso: true });
  db.clientes = [{ id: 'c0', nombre: 'Doña Marta', telefono: '3000000001' }, { id: 'c1', nombre: 'Don Julio', telefono: '3000000002' },
    { id: 'c2', nombre: 'Rosa, la del 3', telefono: '3000000003' }, { id: 'c3', nombre: 'Taller Gómez', telefono: '3000000004' }, { id: 'c4', nombre: 'Profe Nidia', telefono: '3000000005' }];
  const { usuarios } = cuentaDemo();
  const hoy = new Date();
  const venta = (ids, metodo, cliente, dias, u, extra) => {
    const items = ids.map(([i, cant]) => ({ ...db.productos[i], cant }));
    const total = totalDe(items);
    // Las de hoy, a esta misma hora: nunca caen en ayer
    const fecha = dias ? new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - dias, 11, 20).getTime() : hoy.getTime();
    vender(db, items, { efectivo: 0, tarjeta: 0, transferencia: 0, fiado: 0, [metodo]: total }, cliente, fecha, { id: usuarios[u].id, nombre: usuarios[u].nombre }, extra);
  };
  const hace = n => new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - n, 8).getTime();
  comprar(db, { id: 'e0', productoId: 'p0', cant: 24, costo: 48000, proveedor: 'Distribuidora de ejemplo', quien: { id: 'u0', nombre: 'Camila' }, fecha: hace(6) });
  venta([[2, 4], [8, 6], [0, 10]], 'efectivo', null, 6, 1);
  venta([[7, 5], [6, 8]], 'tarjeta', null, 5, 2);
  venta([[1, 6], [4, 8], [0, 12]], 'efectivo', null, 4, 1);
  venta([[0, 2], [7, 1]], 'fiado', 'c2', 4, 1);
  venta([[3, 2], [6, 3]], 'fiado', 'c3', 3, 2);
  venta([[8, 1], [5, 2]], 'fiado', 'c4', 3, 1);
  venta([[2, 7], [5, 10]], 'transferencia', null, 3, 0);
  venta([[8, 8], [3, 9], [7, 3]], 'efectivo', null, 2, 2);
  venta([[2, 9], [6, 10], [1, 8]], 'tarjeta', null, 1, 1);
  mover(db, { tipo: 'conteo', piezas: { 20000: 2, 10000: 3, 5000: 4, 2000: 5, 1000: 12, 500: 10, 200: 15 }, quien: { id: 'u1', nombre: 'Andrés' }, fecha: hoy.getTime() - 1 });
  venta([[0, 6], [1, 4], [2, 2]], 'efectivo', null, 0, 1);
  venta([[8, 3], [6, 4]], 'transferencia', null, 0, 2);
  venta([[7, 2], [5, 4]], 'fiado', 'c0', 0, 1);
  venta([[3, 5], [4, 2]], 'tarjeta', null, 0, 0);
  venta([[3, 7], [5, 15]], 'efectivo', null, 0, 2);
  venta([[0, 2], [1, 1]], 'fiado', 'c1', 0, 1);
  // Una transferencia que ya pagó su venta y otra que todavía no
  const llego = (id, banco, monto, quien, ref) => ({ id, banco, monto, quien, ref, fecha: hoy.getTime(), duda: false });
  db.pagos = [llego('t0', 'Nequi', 12000, 'Pedro Ejemplo', 'M0000001'), llego('t1', 'Bancolombia', 8900, 'Ana Ejemplo', '0000002')];
  venta([[9, 500]], 'transferencia', null, 0, 1, { aviso: db.pagos[0] });
  // Doña Marta quedó de pagar hace dos días; Don Julio, en cinco
  db.clientes[0].promesa = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 2).getTime();
  db.clientes[1].promesa = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 5).getTime();
  for (const i of [2, 3, 4]) db.clientes[i].promesa = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 3 * i).getTime();
  return db;
}
