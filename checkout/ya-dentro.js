// Quien ya entró en este equipo no ve la portada: va directo a su tienda (la sesión dura hasta pulsar Salir), salvo a los créditos.
if (localStorage.getItem('checkout-sesion') && localStorage.getItem('checkout-cuenta') && !/[/#]creditos$/.test(location.href)) location.replace('/checkout/entrar');
// Antes de pintar, para que no se vea el otro idioma. `lang` es la clave del portfolio, que comparte dominio.
document.documentElement.lang = localStorage.getItem('lang') || (navigator.language.startsWith('es') ? 'es' : 'en');
