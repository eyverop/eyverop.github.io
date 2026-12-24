// Habla con la portería (nube/acceso/worker.js): PIN, equipos aprobados, registro de entradas y pagos. Sin DOM.
import CONFIG from './firebase.js';
import { token } from './nube.js';

export const hay = Boolean(CONFIG?.acceso);
export const BLOQUEO = 120000; // sin tocar la app, vuelve a pedir el PIN
const LLAVE = 'checkout-llave'; // la credencial de este equipo: solo se manda a la portería, que guarda su huella
const aparato = () => {
  if (!localStorage.getItem(LLAVE)) localStorage.setItem(LLAVE, Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join(''));
  return localStorage.getItem(LLAVE);
};

// Con `codigo`, contestó que no; sin él, no hubo respuesta y se sigue como sin internet.
export async function llamar({ nid, uid }, op, datos) {
  if (!navigator.onLine) throw new Error('Sin internet');
  // Con mala señal, cargar Google puede no terminar nunca.
  const idToken = await Promise.race([token(uid), new Promise((_, mal) => setTimeout(mal, 10000, new Error('Sin conexión: inténtalo de nuevo')))]);
  const r = await fetch(CONFIG.acceso, {
    method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(op === 'lector' || op === 'pagos' ? 35000 : 10000),
    headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...datos, nid, op, aparato: aparato() }),
  }).catch(() => { throw new Error('Sin conexión: inténtalo de nuevo'); });
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  throw Object.assign(new Error(j.error || 'El servicio no respondió. Inténtalo de nuevo'), r.status < 500 && j.codigo && { codigo: j.codigo });
}

// Para que el dueño reconozca el equipo en la lista: «SM-A155M · Chrome», «iPhone · Safari».
export async function nombreEquipo() {
  const ua = navigator.userAgent;
  const cual = l => l.find(([r]) => r.test(ua))?.[1];
  const modelo = (await navigator.userAgentData?.getHighEntropyValues?.(['model']).catch(() => null))?.model;
  return [modelo || cual([[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/CrOS/, 'Chromebook'], [/Mac/, 'Mac'], [/Linux/, 'Linux']]) || 'Equipo',
    cual([[/Edg/, 'Edge'], [/OPR/, 'Opera'], [/SamsungBrowser/, 'Samsung Internet'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']])].filter(Boolean).join(' · ');
}
