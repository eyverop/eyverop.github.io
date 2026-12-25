// Quien ya tiene tienda en este equipo entra directo.
if (localStorage.getItem('checkout-cuenta')) document.querySelectorAll('a.crear').forEach(a => a.innerHTML = '<span lang="es">Abrir mi tienda</span><span lang="en">Open my shop</span>');
// El texto cambia por CSS; esto pone lo que CSS no alcanza.
const raiz = document.documentElement;
const ajusta = () => {
  for (const i of document.querySelectorAll('img[data-en]')) { i.dataset.es ??= i.alt; i.alt = i.dataset[raiz.lang]; }
};
document.querySelector('#idioma').onclick = () => {
  raiz.lang = raiz.lang === 'es' ? 'en' : 'es';
  localStorage.setItem('lang', raiz.lang);
  document.querySelectorAll('video').forEach(v => v.pause());
  ajusta();
};
ajusta();
// Créditos: /creditos en la dirección abre la ventana; al cerrarla, sale de la dirección. Los enlaces viejos llevan #creditos.
const PORTADA = new URL('./', location).pathname, CREDITOS = PORTADA + 'creditos'; // en eyver.top, bajo /checkout/
const creditos = document.querySelector('#creditos'), enlaces = [...document.querySelectorAll('a[href="creditos"]')];
let enlace = enlaces.at(-1); // el foco vuelve al que la abrió; si se entró por la dirección, al del pie
for (const a of enlaces) a.addEventListener('click', e => {
  if (e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  enlace = a;
  if (location.pathname !== CREDITOS) history.pushState(null, '', CREDITOS);
  segunDireccion();
});
const segunDireccion = () => {
  if (location.hash === '#creditos') history.replaceState(history.state, '', CREDITOS);
  if (location.pathname !== CREDITOS) { if (creditos.open) creditos.close(); }
  // El primer clic le da sonido al video: sin pausarlo, sonaría detrás de la ventana.
  else if (!creditos.open) { document.querySelectorAll('video').forEach(v => v.pause()); creditos.showModal(); }
};
addEventListener('popstate', segunDireccion); // también salta al cambiar el #
creditos.querySelector('button').onclick = () => creditos.close();
// Al entrar por /creditos el navegador enfoca la ventana: el foco va a la hoja, que es la que se desplaza.
creditos.onfocus = () => creditos.querySelector('.hoja').focus();
let fuera; // seleccionar texto y soltar fuera no la cierra
creditos.onpointerdown = e => { fuera = e.target === creditos; };
creditos.onclick = e => { if (fuera && e.target === creditos) creditos.close(); };
creditos.onclose = () => {
  if (location.pathname === CREDITOS) history.replaceState(history.state, '', PORTADA);
  enlace.focus({ preventScroll: true }); // Safari no enfoca el enlace al hacer clic
};
segunDireccion();
