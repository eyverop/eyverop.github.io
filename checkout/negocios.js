// Varios negocios en un equipo y enlaces de invitación, sin DOM.

// El primer negocio de una cuenta es su propio uid; los demás, uid_abcd.
export const duenoDeNid = nid => nid.split('_')[0];
export function nuevoNid(uid) {
  const letras = 'abcdefghijkmnpqrstuvwxyz23456789';
  return `${uid}_${[...crypto.getRandomValues(new Uint8Array(4))].map(b => letras[b % 32]).join('')}`;
}
const NID = /^[A-Za-z0-9]+(_[a-z0-9]{4})?$/;

// El registro de antes no traía negocio: era el de su propia cuenta.
export const registro = x => x && { nid: x.uid, rol: 'dueno', equipo: '', ...x };

// Prefijo de las claves del navegador: el primer negocio que hubo en el equipo conserva las suyas.
export const prefijo = activo => activo && NID.test(activo) ? `checkout:${activo}` : 'checkout';
// A cuál hay que ir para abrir `nid`: '' es el primero, que también se usa si el equipo está vacío.
export const activoDe = (nid, primero, vacio) => vacio || registro(primero)?.nid === nid ? '' : nid;

export const enlaceDe = (base, nid, codigo) => `${base}entrar#invita=${nid}.${codigo}`;
// Acepta el enlace entero, el fragmento o el código escrito a mano (ahí el negocio se averigua después).
export function leerInvitacion(texto) {
  const enlace = /#invita=([^.\s]+)\.([A-Z0-9]{20})(?![A-Za-z0-9])/.exec(texto);
  if (enlace) return NID.test(enlace[1]) ? { nid: enlace[1], codigo: enlace[2] } : null;
  const codigo = texto.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return codigo.length === 20 && !texto.includes('#') ? { codigo } : null;
}
export const conGuiones = codigo => codigo.match(/.{1,4}/g).join('-');

// Une la lista de la nube con la de este equipo; lo de aquí manda (puede no haber subido todavía).
export const unirNegocios = (nube, aqui) => [...new Map([...nube, ...aqui].map(n => [n.nid, n])).values()]
  .filter(n => NID.test(n.nid) && typeof n.nombre === 'string');
