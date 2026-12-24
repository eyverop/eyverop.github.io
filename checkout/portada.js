// Lo que queda debajo del primer pantallazo entra una vez, al llegar a él.
const entra = new IntersectionObserver(vistos => {
  for (const v of vistos) if (v.isIntersecting) {
    entra.unobserve(v.target);
    v.target.classList.add(v.target.matches('[data-imprime]') ? 'imprime' : 'llega');
    v.target.classList.remove('espera');
  }
}, { rootMargin: '0px 0px -12% 0px' });
for (const el of document.querySelectorAll('.titulo, .carta, .doble, .emblema, .bloque video, .menudo div, .paisaje, .preguntas h2, details, .final > *, [data-imprime]'))
  if (el.getBoundingClientRect().top > innerHeight) { el.classList.add('espera'); entra.observe(el); }
// Quien ya tiene tienda en este equipo entra directo.
if (localStorage.getItem('checkout-cuenta')) document.querySelectorAll('a[href="/checkout/entrar"].grande').forEach(a => a.innerHTML = '<span lang="es">Abrir mi tienda</span><span lang="en">Open my shop</span>');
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
// Créditos: #creditos en la dirección abre la ventana; al cerrarla, sale de la dirección.
const creditos = document.querySelector('#creditos'), enlace = document.querySelector('a[href="#creditos"]');
// La ventana sale del enlace y vuelve a él; si no está a la vista, sube desde el centro.
const origen = () => {
  const r = enlace.getBoundingClientRect(), visible = r.bottom > 0 && r.top < innerHeight;
  const v = visible ? { dx: r.x + r.width / 2 - raiz.clientWidth / 2, dy: r.y + r.height / 2 - innerHeight / 2, w: r.width + 24, h: r.height + 12 } : {};
  for (const k of ['dx', 'dy', 'w', 'h']) visible ? creditos.style.setProperty('--' + k, v[k] + 'px') : creditos.style.removeProperty('--' + k);
};
const cerrar = () => { origen(); creditos.close(); };
const segunDireccion = () => {
  if (location.hash !== '#creditos') { if (creditos.open) cerrar(); }
  else if (!creditos.open) { origen(); creditos.showModal(); }
};
addEventListener('hashchange', segunDireccion);
creditos.querySelector('button').onclick = cerrar;
// Al entrar con #creditos el navegador enfoca la ventana: el foco va a la hoja, que es la que se desplaza.
creditos.onfocus = () => creditos.querySelector('.hoja').focus();
creditos.oncancel = origen; // Escape
let fuera; // seleccionar texto y soltar fuera no la cierra
creditos.onpointerdown = e => { fuera = e.target === creditos; };
creditos.onclick = e => { if (fuera && e.target === creditos) cerrar(); };
creditos.onclose = () => {
  if (location.hash === '#creditos') history.replaceState(history.state, '', location.pathname + location.search);
  enlace.focus({ preventScroll: true }); // Safari no enfoca el enlace al hacer clic
};
segunDireccion();
