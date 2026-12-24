// Avisos de transferencia: qué bancos se aceptan, si el correo es de verdad del banco y cuánto llegó. Sin DOM ni red.
// Los dominios se comprobaron en DNS en diciembre de 2026. Un correo cuenta si viene del dominio o de un subdominio.
export const BANCOS = [
  ['bancolombia', 'Bancolombia', ['bancolombia.com.co', 'bancolombia.com', 'notificacionesbancolombia.com']],
  ['nequi', 'Nequi', ['nequi.com.co', 'nequi.com']],
  ['daviplata', 'Daviplata y Davivienda', ['daviplata.com', 'davivienda.com']],
  ['lulo', 'Lulo Bank', ['lulobank.com']],
  ['nu', 'Nu', ['nu.com.co', 'nu.com.mx', 'nubank.com.br']],
  ['bbva', 'BBVA', ['bbva.com.co', 'bbva.com', 'bbva.mx']],
  ['bogota', 'Banco de Bogotá', ['bancodebogota.com.co', 'bancodebogota.com']],
  ['occidente', 'Banco de Occidente', ['bancodeoccidente.com.co']],
  ['popular', 'Banco Popular', ['bancopopular.com.co']],
  ['avvillas', 'AV Villas', ['bancoavvillas.com.co', 'avvillas.com.co']],
  ['cajasocial', 'Banco Caja Social', ['bancocajasocial.com']],
  ['colpatria', 'Scotiabank Colpatria', ['scotiabankcolpatria.com']],
  ['itau', 'Itaú', ['itau.co']],
  ['dale', 'dale!', ['dale.com.co']],
  ['movii', 'MOVii', ['movii.com.co']],
  ['rappipay', 'RappiPay', ['rappipay.co', 'rappipay.com']],
  ['mercadopago', 'Mercado Pago', ['mercadopago.com', 'mercadopago.com.co', 'mercadolibre.com']],
  ['yape', 'Yape y BCP', ['yape.pe', 'yape.com.pe', 'bcp.com.pe', 'viabcp.com']],
  ['interbank', 'Interbank', ['interbank.pe']],
  ['pichincha', 'Banco Pichincha', ['pichincha.com']],
  ['guayaquil', 'Banco Guayaquil', ['bancoguayaquil.com']],
  ['banorte', 'Banorte', ['banorte.com']],
  ['banamex', 'Banamex', ['banamex.com', 'citibanamex.com']],
  ['santandermx', 'Santander México', ['santander.com.mx']],
  ['bancoestado', 'BancoEstado', ['bancoestado.cl']],
  ['galicia', 'Banco Galicia', ['bancogalicia.com.ar']],
  ['uala', 'Ualá', ['uala.com.ar']],
  ['general', 'Banco General', ['bgeneral.com', 'bancogeneral.com']],
].map(([id, nombre, dominios]) => ({ id, nombre, dominios }));

export const dominioLimpio = t => {
  const d = t.trim().toLowerCase().replace(/^.*@/, '');
  if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(d)) throw new Error('Escribe el correo o dominio del banco, como avisos@mibanco.com');
  if (/(^|\.)(gmail|googlemail|hotmail|outlook|live|yahoo|icloud|proton|protonmail)\.[a-z.]+$/.test(d)) throw new Error('Ese es un correo personal: cualquiera podría enviarte un aviso falso');
  return d;
};
// elegidos: { bancos: ['nequi'], otros: ['mibanco.com'] }
export const bancosDe = e => [...BANCOS.filter(b => e.bancos.includes(b.id)), ...e.otros.map(d => ({ id: d, nombre: d, dominios: [d] }))];
export const consulta = (bancos, desde) => `from:(${bancos.flatMap(b => b.dominios).join(' OR ')}) after:${Math.floor(desde / 1000)}`;

const es = (dominio, propio) => dominio === propio || dominio.endsWith('.' + propio);
const correoDe = t => (/<([^<>\s]+@[^<>\s]+)>\s*$/.exec(t)?.[1] || /^\s*([^<>\s]+@[^<>\s]+)\s*$/.exec(t)?.[1] || '').toLowerCase();
const buzon = c => { const [a, d] = c.toLowerCase().split('@'); return /^(gmail|googlemail)\.com$/.test(d) ? a.replace(/\+.*|\./g, '') + '@gmail.com' : c.toLowerCase(); };

// El remitente se puede escribir a mano; lo que no se puede falsificar es la firma que Gmail comprueba al recibirlo.
export function bancoDe(cabeceras, bancos) {
  const todas = n => cabeceras.filter(c => c.name.toLowerCase() === n).map(c => c.value);
  const froms = todas('from');
  if (froms.length !== 1) return null;
  const dominio = correoDe(froms[0]).split('@')[1];
  const banco = dominio && bancos.find(b => b.dominios.some(d => es(dominio, d)));
  if (!banco) return null;
  const revision = todas('authentication-results')[0] || ''; // la primera la pone Gmail; las de abajo podrían venir en el correo
  if (!/^\s*mx\.google\.com;/.test(revision)) return null;
  const partes = revision.toLowerCase().replace(/\([^()]*\)/g, '').split(';');
  const firmado = partes.some(p => /\bdmarc=pass\b/.test(p) && /header\.from=([a-z0-9.-]+)/.exec(p)?.[1] === dominio)
    || partes.some(p => { const d = /\bdkim=pass\b/.test(p) && /header\.(?:i=[^\s@]*@|d=)([a-z0-9.-]+)/.exec(p)?.[1]; return d && banco.dominios.some(x => es(d, x)); });
  return firmado ? banco : null;
}

export function dinero(t) {
  const n = t.replace(/[^\d.,]/g, '').replace(/[.,]+$/, '');
  return Number(n.replace(/[.,]\d{1,2}$/, '').replace(/[.,]/g, '')) || 0;
}
const ENTRA = /\b(recibiste|has recibido|te (?:enviaron|transfirieron|consignaron|pagaron|lleg[oó])|te (?:envi[oó]|transfiri[oó]|consign[oó]|pag[oó]|yape[oó])|recibimos un (?:abono|pago)|(?:transferencia|consignaci[oó]n|abono|pago|dinero|plata) recibid[oa])/i;
const SALE = /\b(compraste|pagaste|enviaste|transferiste|retiraste|realizaste|hiciste|yapeaste)\b/i;
const VALOR = /(?:\$|\bCOP|\bS\/\.?|\bMXN|\bUSD)\s*\$?\s*(\d[\d.,]*)/i;
// El número que el cliente muestra en su comprobante. Fechas, valores, horas, cuentas y celulares no cuentan.
const REF = /\b(?:comprobante|referencia|ref\b\.?|transacci[oó]n|aprobaci[oó]n|autorizaci[oó]n|operaci[oó]n|CUS\b)(?:\s+(?:de\s+)?(?:la\s+)?(?:pago|transacci[oó]n|operaci[oó]n|aprobaci[oó]n))?(?:\s*(?:n[uú]mero\b|num\b\.?|nro\b\.?|no\b\.?|n[°º]|#|:|\.|es\b))*\s*([a-z0-9][a-z0-9-]{3,29})(?![\p{L}\d-]|[.,/:]\d)/giu;
const refDe = t => [...t.matchAll(REF)].map(m => m[1]).find(r => r.replace(/\D/g, '').length >= 4 && !/^(3\d{9}|\d{4}-\d\d?-\d\d?|\d\d?-\d\d?-\d{2,4})$/.test(r));
// Con varios negocios en un mismo correo: el aviso debe nombrar los 4 últimos de la cuenta o celular que recibe.
const paraCuenta = (t, c) => !c || /^\d{4}$/.test(c) && new RegExp(`(?:\\*|\\b(?:cuenta|cta|celular|llave|producto|ahorros|corriente|terminad[ao] en)\\b[^\\d$]{0,20}?)\\s*\\d*${c}(?!\\d|[.,]\\d)|(?<!\\d)3\\d{5}${c}(?!\\d)`, 'i').test(t);
// Solo avisos de plata que entra: los de compras y retiros no interesan.
export function leerAviso(texto, cuenta) {
  const t = texto.replace(/[\s ]+/g, ' ');
  const e = ENTRA.exec(t);
  if (!e) return null;
  const desde = t.slice(e.index, e.index + 260);
  const v = VALOR.exec(desde);
  if (!v || SALE.test(desde.slice(0, v.index)) || SALE.test(t.slice(Math.max(0, e.index - 60), e.index))) return null;
  const monto = dinero(v[1]);
  if (!monto || !paraCuenta(t, cuenta)) return null;
  const N = '([A-ZÁÉÍÓÚÑ][\\p{L}.\'*]*(?: [\\p{L}.\'*]+){0,5}?)';
  const FIN = '(?=\\s+(?:en|a|por|el|desde|con|hacia|al|te|ha|su|tu)\\b|\\s*[,.:;*\\d$]|\\s*$)';
  const quien = new RegExp(`(?<!\\p{L})de (?!la cuenta|tu|una|un )${N}${FIN}`, 'u').exec(desde)?.[1]
    || new RegExp(`(?<!\\p{L})${N} te (?:envi|transfiri|consign|pag|yape)`, 'u').exec(t.slice(Math.max(0, e.index - 60), e.index + 14))?.[1] || '';
  const ref = refDe(t);
  return { monto, quien: quien.trim().slice(0, 60), ...(ref && { ref }) };
}

const deBase64 = t => new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
const sinEtiquetas = h => h.replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;/gi, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(n, 0x10ffff))).replace(/&([aeiou])acute;/gi, (_, l) => ({ a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú' })[l.toLowerCase()]).replace(/&ntilde;/gi, 'ñ').replace(/&dollar;/g, '$').replace(/&amp;/g, '&');
// decodificar: Apps Script no tiene atob ni TextDecoder; el lector pasa el suyo.
export function cuerpoDe(parte, decodificar = deBase64) {
  const hojas = p => p.parts ? p.parts.flatMap(hojas) : [p];
  const de = tipo => hojas(parte).filter(p => p.mimeType === tipo && p.body?.data).map(p => decodificar(p.body.data)).join(' ');
  return `${de('text/plain')} ${sinEtiquetas(de('text/html'))}`;
}

// Mensaje de Gmail → { id, banco, monto, quien, fecha, duda } o null si no es un aviso fiable de plata recibida.
export function transferenciaDe(mensaje, bancos, miCorreo, cuenta, decodificar) {
  const cabeceras = mensaje.payload.headers;
  const banco = bancoDe(cabeceras, bancos);
  if (!banco) return null;
  const aviso = leerAviso(cuerpoDe(mensaje.payload, decodificar), cuenta);
  if (!aviso) return null;
  // Un aviso verdadero de otra persona, reenviado tal cual, conserva la firma: se delata por el destinatario.
  // Un segundo «To» se puede agregar encima sin romper la firma: también se duda.
  const tos = cabeceras.filter(c => c.name.toLowerCase() === 'to');
  const para = tos.flatMap(c => c.value.split(',')).map(correoDe).filter(Boolean);
  return { id: mensaje.id, banco: banco.nombre, ...aviso, fecha: Number(mensaje.internalDate), duda: tos.length !== 1 || !para.some(p => buzon(p) === buzon(miCorreo)) };
}
