// Lo que queda debajo del primer pantallazo entra una vez, al llegar a él.
const entra = new IntersectionObserver(vistos => {
  for (const v of vistos) if (v.isIntersecting) {
    entra.unobserve(v.target);
    v.target.classList.add(v.target.matches('[data-imprime]') ? 'imprime' : 'llega');
    v.target.classList.remove('espera');
  }
}, { rootMargin: '0px 0px -12% 0px' });
for (const el of document.querySelectorAll('.bloque h2, .carta, .bloque video, .partes dl div, details, .precio h2, [data-imprime]'))
  if (el.getBoundingClientRect().top > innerHeight) { el.classList.add('espera'); entra.observe(el); }
// Quien ya tiene tienda en este equipo entra directo.
if (localStorage.getItem('checkout-cuenta')) document.querySelectorAll('a[href="/checkout/entrar"].grande').forEach(a => a.innerHTML = '<span lang="es">Abrir mi tienda</span><span lang="en">Open my shop</span>');
// El texto cambia por CSS; esto pone lo que CSS no alcanza.
const raiz = document.documentElement, titulo = document.title;
const ajusta = () => {
  document.title = raiz.lang === 'en' ? 'Checkout, your shop’s till on your phone' : titulo;
  for (const i of document.querySelectorAll('img[data-en]')) { i.dataset.es ??= i.alt; i.alt = i.dataset[raiz.lang]; }
};
document.querySelector('#idioma').onclick = () => {
  raiz.lang = raiz.lang === 'es' ? 'en' : 'es';
  localStorage.setItem('lang', raiz.lang);
  document.querySelectorAll('video').forEach(v => v.pause());
  ajusta();
};
ajusta();
