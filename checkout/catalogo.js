// Catálogo de productos que se venden en Latinoamérica: se descarga la primera vez que hace falta. Sin DOM.
// Datos de Open Food Facts, Open Beauty Facts y Open Products Facts (ODbL), con scripts/catalogo.py; fotos de tiendas en línea, con scripts/fotos-tiendas.py.
import { codigoLimpio } from './logica.js';

export const llano = t => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function leerFila(linea) {
  const [codigo, nombre, marca, contenido, foto] = linea.split('\t');
  const n = llano(nombre);
  const texto = [nombre, n.includes(llano(marca)) ? '' : marca, contenido && !n.includes(llano(contenido)) ? contenido : ''].filter(Boolean).join(' ').slice(0, 80).trim();
  return { codigo, foto, nombre: texto[0].toUpperCase() + texto.slice(1) };
}
const ficha = linea => { const f = leerFila(linea); return { ...f, foto: f.foto === 'w' ? `/checkout/catalogo/fotos/${f.codigo}.webp` : '' }; };
// Una foto es del catálogo o va dentro de los datos: ninguna otra dirección se muestra, tampoco las que guardaron versiones anteriores.
export const fotoSegura = f => /^(\/catalogo\/fotos\/\d+\.webp|data:image\/jpeg;base64,[\w+/=]+)$/.test(f || '') ? f : '';

// Sin foto se ve un dibujo del tipo de producto: gana la primera palabra conocida del nombre («Galletas de leche» es galleta).
const TIPOS = Object.entries({
  galleta: 'galletas? galletitas? cookies? oreo crackers? alfajor(es)? brownies? barras? barritas? granola wafers? obleas?',
  pan: 'pan panes bread tostadas? arepas? tortillas? pizzas? ponque pastel bizcocho croissant bagels? muffins? empanadas?',
  lacteo: 'leche milk yogh?urt? yogur griego crema kumis kefir avena bebida nectar lala yoplait jugo',
  queso: 'quesos? quesito cheese mozzarella parmesano cheddar mantequilla margarina manteca butter',
  huevo: 'huevos? eggs?',
  carne: 'carne jamon salchichas? salchichon chorizos? pechuga pollo hamburguesas? nuggets tocineta tocino mortadela lomo res cerdo chicken beef pavo filetes?',
  lata: 'atun tuna sardinas? cerveza beer lomitos frijol(es)? garbanzos lentejas arvejas maiz soda energizante monster redbull',
  frasco: 'mermelada mayonesa miel mostaza dulce cafe nescafe cocoa cacao aceitunas? peanut pate arequipe honey ketchup compota pesto curry',
  helado: 'helados? paletas? ice',
  caramelo: 'choco(late)?s? gomitas? gomas? caramelos? chicles? bombon(es)? dulces candy mints? mentas? turron chocolatinas?',
  aseo: 'jabon shampoo champu detergente crema dental desodorante limpiador suavizante cloro blanqueador papel panales toallas acondicionador soap lavaloza desinfectante cepillo perfume locion',
  botella: 'aceite agua water gaseosa refresco coca coca-cola pepsi sprite fanta vino vinagre salsa te cola gatorade powerade zumo juice aderezo soya suero limonada ron',
  bolsa: 'papas arroz rice harina azucar sal pasta spaghetti espagueti fideos? cereal(es)? hojuelas zucaritas corn chips doritos cheetos takis nachos palomitas mani almendras nueces mezcla sopa caldo pure gelatina proteina protein whey yerba quinoa panela alimento lenteja semillas? especias? chicharron(es)? snacks? platanitos',
}).map(([tipo, palabras]) => [tipo, new RegExp(`^(${palabras.split(' ').join('|')})$`)]);
export function tipoDe(nombre) {
  for (const palabra of llano(nombre).split(/[^\w-]+/)) { const t = TIPOS.find(([, r]) => r.test(palabra)); if (t) return t[0]; }
  return 'productos';
}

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
