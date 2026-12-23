// Catálogo de productos que se venden en Latinoamérica: se descarga la primera vez que hace falta. Sin DOM.
// Datos de Open Food Facts, Open Beauty Facts y Open Products Facts (ODbL); fotos CC BY-SA, muchas recortadas sobre blanco. Se genera con scripts/catalogo.py y scripts/fotos-blancas.py.
import { codigoLimpio } from './logica.js';

const WEBS = { f: 'openfoodfacts', b: 'openbeautyfacts', p: 'openproductsfacts' };
export const llano = t => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function leerFila(linea) {
  const [codigo, nombre, marca, contenido, foto] = linea.split('\t');
  const n = llano(nombre);
  const texto = [nombre, n.includes(llano(marca)) ? '' : marca, contenido && !n.includes(llano(contenido)) ? contenido : ''].filter(Boolean).join(' ').slice(0, 80).trim();
  return { codigo, foto, nombre: texto[0].toUpperCase() + texto.slice(1) };
}
function urlDe(codigo, foto) {
  if (!foto) return '';
  if (foto === 'w') return `/checkout/catalogo/fotos/${codigo}.webp`; // recortada sobre blanco: scripts/fotos-blancas.py
  const [web, idioma, rev] = foto.split('.');
  const c = codigo.padStart(13, '0');
  return `https://images.${WEBS[web]}.org/images/products/${c.slice(0, 3)}/${c.slice(3, 6)}/${c.slice(6, 9)}/${c.slice(9)}/front_${idioma}.${rev}.200.jpg`;
}
const ficha = linea => { const f = leerFila(linea); return { ...f, foto: urlDe(f.codigo, f.foto) }; };
// Una foto es de esos sitios o va dentro de los datos: ninguna otra dirección se muestra.
export const fotoSegura = f => /^(https:\/\/images\.open(food|beauty|products)facts\.org\/[\w/.-]+|\/catalogo\/fotos\/\d+\.webp|data:image\/jpeg;base64,[\w+/=]+)$/.test(f || '') ? f : '';
export const fotoGrande = f => fotoSegura(f).replace(/\.200\.jpg$/, '.400.jpg');

let lineas = [], textos = [], codigos = new Map(), cargando;
export function leer(tsv) {
  lineas = tsv.split('\n').filter(Boolean);
  textos = lineas.map(l => llano(l.split('\t', 4).join(' ')));
  codigos = new Map(lineas.map((l, i) => [codigoLimpio(l.slice(0, l.indexOf('\t'))), i]));
}
export const cargar = () => cargando ||= fetch('/checkout/catalogo/latam.tsv').then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }).then(leer).catch(() => { cargando = null; }); // sin internet se sigue sin catálogo
export const cuantos = () => lineas.length;
export const deCodigo = c => { const i = codigos.get(codigoLimpio(c)); return i === undefined ? null : ficha(lineas[i]); };

// Todas las palabras, en cualquier orden. Lo vendido en Colombia va primero en el archivo.
export function buscar(q, tope = 24, omitir = new Set()) {
  const palabras = llano(q).split(/\s+/).filter(Boolean);
  const r = [];
  for (let i = 0; i < textos.length && r.length < tope; i++) {
    if (palabras.every(p => textos[i].includes(p))) { const f = ficha(lineas[i]); if (!omitir.has(codigoLimpio(f.codigo))) r.push(f); }
  }
  return r;
}
