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

export function revisarPin(pin, repetido = pin) {
  if (typeof pin !== 'string' || !/^\d{6}$/.test(pin)) throw new Error('El PIN son 6 cifras');
  if (pin !== repetido) throw new Error('Los dos PIN no coinciden');
  if (/^(\d)\1+$/.test(pin) || '01234567890'.includes(pin) || '09876543210'.includes(pin) || /^(\d\d)\1\1$/.test(pin) || /^(\d{3})\1$/.test(pin)) throw new Error('Ese PIN es muy fácil de adivinar. Elige otro');
  return pin;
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
