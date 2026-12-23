// Cuentas de la tienda en este equipo. Las claves se guardan derivadas (PBKDF2), nunca en claro.
// shortcut: el acceso separa turnos y permisos, no cifra los datos del navegador; pasar a un servidor al usar varios equipos.
const VUELTAS = 600000;
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I/L
const aHex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const deHex = h => Uint8Array.from(h.match(/../g), x => parseInt(x, 16));

async function derivar(clave, sal, vueltas) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return aHex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: deHex(sal), iterations: vueltas }, base, 256));
}

export async function guardarClave(clave, vueltas = VUELTAS) {
  const sal = aHex(crypto.getRandomValues(new Uint8Array(16)));
  return { sal, vueltas, hash: await derivar(clave, sal, vueltas) };
}
export const esClave = async (clave, reg) => await derivar(clave, reg.sal, reg.vueltas) === reg.hash;

export function revisarNueva(clave, repetida) {
  if (clave.length < 8) throw new Error('La clave necesita al menos 8 caracteres');
  if (clave !== repetida) throw new Error('Las claves no coinciden');
}

export function nuevoCodigo() {
  let c = '';
  while (c.length < 16) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && c.length < 16) c += ALFABETO[b % 31];
  return c.match(/.{4}/g).join('-');
}
export const limpiarCodigo = c => c.toUpperCase().replace(/[^A-Z0-9]/g, '');

// Cinco fallos seguidos obligan a esperar: 30 s, 60 s, 120 s…
export function espera(cuenta, ahora = Date.now()) {
  return Math.max(0, Math.ceil(((cuenta.bloqueo || 0) - ahora) / 1000));
}
export function anotarFallo(cuenta, ahora = Date.now()) {
  cuenta.fallos = (cuenta.fallos || 0) + 1;
  if (cuenta.fallos % 5 === 0) cuenta.bloqueo = ahora + 30000 * 2 ** (cuenta.fallos / 5 - 1);
}
export function olvidarFallos(cuenta) { cuenta.fallos = 0; cuenta.bloqueo = 0; }
