// Dónde queda la tienda en este equipo. localStorage guarda lo reciente (escritura inmediata);
// las ventas, abonos, compras y pagos de meses anteriores al pasado, en IndexedDB, un registro por mes.
// Un registro viejo solo sale de localStorage cuando ya se leyó de vuelta de IndexedDB.
import { ARCHIVABLES, corteDe, fnv, llave, partir, unir } from './mezcla.js';

export function enIndexedDB(nombre) {
  let base;
  const abrir = () => base ||= new Promise((ok, mal) => {
    const p = indexedDB.open(nombre, 1);
    const reloj = setTimeout(() => mal(new Error('El almacenamiento no responde')), 8000);
    p.onupgradeneeded = () => p.result.createObjectStore('meses');
    p.onsuccess = () => { clearTimeout(reloj); p.result.onversionchange = () => { p.result.close(); base = null; }; ok(p.result); };
    p.onerror = () => { clearTimeout(reloj); mal(p.error); };
  }).catch(e => { base = null; throw e; });
  const hacer = async (modo, fn) => {
    // 'strict': lo escrito está en disco antes de quitarlo de localStorage, aunque se vaya la luz.
    const t = (await abrir()).transaction('meses', modo, { durability: 'strict' });
    return new Promise((ok, mal) => {
      let r;
      t.oncomplete = () => ok(r);
      t.onabort = t.onerror = () => mal(t.error);
      fn(t.objectStore('meses'), x => r = x);
    });
  };
  return {
    leer: k => hacer('readonly', (s, dar) => s.get(k).onsuccess = e => dar(e.target.result)),
    // Leer y escribir en la misma transacción: otra pestaña no se cuela en medio.
    cambiar: (k, fn) => hacer('readwrite', s => s.get(k).onsuccess = e => s.put(fn(e.target.result), k)),
    quitar: empieza => hacer('readwrite', s => s.getAllKeys().onsuccess = e => e.target.result.filter(k => k.startsWith(empieza)).forEach(k => s.delete(k))),
    async borrar() {
      (await base?.catch(() => null))?.close();
      base = null;
      await new Promise(ok => { const p = indexedDB.deleteDatabase(nombre); p.onsuccess = p.onerror = p.onblocked = () => ok(); });
    },
  };
}

const CAMBIAN = ['anulada', 'anuladaEn', 'aviso', 'sinConfirmar', 'aparte', 'duda', 'n']; // lo de un registro que puede cambiar

export function crear(CLAVE, local = globalThis.localStorage, meses = enIndexedDB(CLAVE)) {
  const INDICE = CLAVE + '-archivo'; // { gen, meses }: aparte, para que no se pierda si algo reescribe CLAVE
  const guardados = new WeakMap(); // registro → cómo estaba cuando quedó a salvo en IndexedDB
  const nuevaGen = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const estadoDe = x => Object.fromEntries(CAMBIAN.map(c => [c, x[c]]));
  // Campo por campo y sin armar textos: se mira en cada venta, con años de historia en memoria.
  const falta = x => { const e = guardados.get(x); return !e || e.anulada !== x.anulada || e.anuladaEn !== x.anuladaEn || e.aviso !== x.aviso || e.sinConfirmar !== x.sinConfirmar || e.aparte !== x.aparte || e.duda !== x.duda || e.n !== x.n; };
  // Mover entre los dos almacenes, de a uno: también entre pestañas.
  let cola = Promise.resolve();
  const turno = fn => globalThis.navigator?.locks ? navigator.locks.request(CLAVE + '-alm', fn) : (cola = cola.then(fn, fn));

  // `sig` = cambio de tienda a medias: vale si CLAVE alcanzó a escribirse.
  function indice() {
    const i = JSON.parse(local.getItem(INDICE) || 'null') || { gen: 'a', meses: [] };
    if (!i.sig) return i;
    const { gen, meses: lista } = fnv(local.getItem(CLAVE) || '') === i.sig.h ? i.sig : i;
    local.setItem(INDICE, JSON.stringify({ gen, meses: lista }));
    return { gen, meses: lista };
  }

  const conViejos = (viejos, db) => {
    const x = { ...db };
    for (const k of ARCHIVABLES) if (viejos[k]?.length) x[k] = unir(viejos[k], db[k] || []);
    return x;
  };

  const viejos = () => turno(async () => {
    const { gen, meses: lista } = indice();
    const todo = Object.fromEntries(ARCHIVABLES.map(k => [k, []]));
    const leidos = await Promise.all(lista.map(m => meses.leer(gen + '/' + m)));
    leidos.forEach((r, i) => {
      if (!r) throw new Error('Falta el historial de ' + lista[i]);
      for (const k of ARCHIVABLES) for (const x of r[k] || []) { guardados.set(x, estadoDe(x)); todo[k].push(x); }
    });
    return todo;
  });

  // Escribe y vuelve a leer. Devuelve cómo estaba cada registro al escribirlo: lo que cambie mientras tanto sigue pendiente.
  async function escribir(gen, porMes) {
    const fotos = Object.values(porMes).flatMap(r => ARCHIVABLES.flatMap(k => r[k].map(x => [x, estadoDe(x)])));
    for (const [mes, r] of Object.entries(porMes)) {
      const clave = gen + '/' + mes;
      await meses.cambiar(clave, antes => Object.fromEntries(ARCHIVABLES.map(k => [k, unir(antes?.[k], r[k])])));
      const hay = await meses.leer(clave);
      for (const k of ARCHIVABLES) {
        const estan = new Set((hay?.[k] || []).map(llave));
        if (!r[k].every(x => estan.has(llave(x)))) throw new Error('No se pudo guardar el historial de ' + mes);
      }
    }
    return fotos;
  }

  function serializar(db, base, corte) {
    const x = { ...db };
    for (const k of ARCHIVABLES) if (db[k]) x[k] = db[k].filter(r => r.fecha >= corte || falta(r));
    return JSON.stringify(base ? { ...x, base } : x);
  }

  return {
    viejos, conViejos,
    completar: async parte => indice().meses.length ? conViejos(await viejos(), parte) : parte,
    generacion: () => indice().gen,

    // Lo reciente y lo viejo que aún no está a salvo. Lanza si no cabe.
    persistir(db, base, corte = corteDe()) { local.setItem(CLAVE, serializar(db, base, corte)); },

    // Pasa a IndexedDB lo viejo pendiente. Después hay que volver a persistir para que salga de localStorage.
    // Sin nada viejo pendiente no se espera a nadie: la app abre sin tocar IndexedDB.
    archivar: async (db, corte = corteDe()) => ARCHIVABLES.some(k => db[k]?.some(r => r.fecha < corte && falta(r))) && turno(async () => {
      const pendiente = {};
      for (const k of ARCHIVABLES) pendiente[k] = (db[k] || []).filter(r => r.fecha < corte && falta(r));
      const porMes = partir(pendiente, corte).meses;
      if (!Object.keys(porMes).length) return false;
      const { gen, meses: lista } = indice();
      const fotos = await escribir(gen, porMes);
      local.setItem(INDICE, JSON.stringify({ gen, meses: [...new Set([...lista, ...Object.keys(porMes)])].sort() }));
      // Solo con el índice escrito se puede quitar de localStorage.
      for (const [x, e] of fotos) guardados.set(x, e);
      return true;
    }),

    // La tienda entera cambia (restaurar, traer otra): se escribe aparte y el paso a ella es una sola escritura de CLAVE.
    reemplazar: (db, base, corte = corteDe()) => turno(async () => {
      const antes = indice(), gen = nuevaGen();
      const porMes = partir(db, corte).meses;
      const fotos = await escribir(gen, porMes);
      const previas = fotos.map(([x]) => [x, guardados.get(x)]);
      for (const [x, e] of fotos) guardados.set(x, e);
      const nuevo = { gen, meses: Object.keys(porMes).sort() };
      try {
        const texto = serializar(db, base, corte);
        local.setItem(INDICE, JSON.stringify({ ...antes, sig: { ...nuevo, h: fnv(texto) } }));
        local.setItem(CLAVE, texto);
      } catch (e) {
        for (const [x, p] of previas) p ? guardados.set(x, p) : guardados.delete(x);
        local.setItem(INDICE, JSON.stringify(antes));
        await meses.quitar(gen + '/').catch(() => {});
        throw e;
      }
      local.setItem(INDICE, JSON.stringify(nuevo));
      await meses.quitar(antes.gen + '/').catch(() => {});
    }),

    // Deshacer un cambio que no se pudo guardar: localStorage sigue como antes.
    revertir(db, vacia, corte = corteDe()) {
      const crudo = local.getItem(CLAVE);
      const { base, ...antes } = crudo ? JSON.parse(crudo) : vacia;
      const atras = {};
      for (const k of ARCHIVABLES) atras[k] = (db[k] || []).filter(r => r.fecha < corte && guardados.has(r)).map(r => {
        if (!falta(r)) return r;
        const s = guardados.get(r);
        for (const c of CAMBIAN) s[c] === undefined ? delete r[c] : r[c] = s[c];
        return r;
      });
      return conViejos(atras, antes);
    },

    guardarDanada: texto => meses.cambiar('danada', () => texto),
    danada: () => meses.leer('danada'),
    async borrar() {
      local.removeItem(INDICE);
      await meses.borrar();
    },
  };
}
