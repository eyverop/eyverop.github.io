// Configuración web de tu proyecto de Firebase. No es secreta: los datos los protegen las reglas de firestore.rules.
// null = sin nube: la app no muestra Google y todo queda en el equipo. Pasos en docs/GOOGLE.md.
// { apiKey: '…', authDomain: 'tu-proyecto.firebaseapp.com', projectId: 'tu-proyecto', acceso: 'https://…workers.dev' }
// acceso: el servicio de nube/acceso (PIN, equipos y lector de pagos). Sin él, el PIN vive en cada equipo y no hay lector. Pasos en docs/ACCESO-ES.md.
export default { apiKey: 'AIzaSyAsvOjgcSaR6O0Grct6NqC7rqb-E-2rtMc', authDomain: 'checkoutya.firebaseapp.com', projectId: 'checkoutya', acceso: 'https://checkout-acceso.eyverop.workers.dev/' };
