// Videos that start when they scroll into view (muted, as browsers require) and pause when they leave.
// A video with data-sonido has sound: while it plays muted, a blue square (#1F1FFF) in the middle slowly fades in and out, offering to turn the sound on.
// <script src="/assets/autoplay.js" data-solo-aviso> only adds the square and the pause on leaving (the page starts its own videos).
(() => {
  const soloAviso = document.currentScript?.hasAttribute('data-solo-aviso')
  const TEXTO = { es: 'Activar sonido', en: 'Tap for sound', zh: '开启声音' }
  const css = document.createElement('style')
  css.textContent = `.sonido.sonido{position:absolute!important;inset:0!important;margin:auto!important;width:136px!important;height:136px!important;box-sizing:border-box;z-index:3;display:flex!important;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:12px!important;border:0;border-radius:0!important;transform:none!important;background:#1F1FFF;color:#fff;font:700 16px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center;cursor:pointer;animation:sonido-aparece 4.8s ease-in-out infinite}
.sonido.sonido svg{width:44px;height:44px;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.sonido.sonido svg .cono{fill:currentColor}
.sonido.sonido>span{all:unset}
.sonido.sonido[hidden]{display:none!important}
.sonido.sonido:hover,button.sonido:focus-visible{animation:none}
button.sonido:focus-visible{outline:3px solid #fff;outline-offset:3px}
@media (max-width:520px){.sonido.sonido{width:104px!important;height:104px!important;gap:8px;font-size:14px}.sonido.sonido svg{width:32px;height:32px}}
@keyframes sonido-aparece{0%,100%{opacity:0}35%,65%{opacity:1}}
@media (prefers-reduced-motion:reduce){.sonido.sonido{animation:none}}`
  document.head.append(css)
  const ICONO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="cono" d="M3 9.5v5h3.5L11 19V5L6.5 9.5z"/><path class="onda" d="M15 9a4 4 0 0 1 0 6"/><path class="onda" d="M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>'
  const texto = () => TEXTO[(document.documentElement.lang || 'en').slice(0, 2)] || TEXTO.en

  const activar = v => { v.dataset.oido = '1'; v.muted = false; v.currentTime = 0; v.play().catch(() => {}) }
  const pausar = v => { v.dataset.nuestro = '1'; v.pause() }

  for (const v of document.querySelectorAll('video')) {
    v.addEventListener('pause', () => { if (v.dataset.nuestro) delete v.dataset.nuestro; else if (!v.ended) v.dataset.pausado = '1' })
    v.addEventListener('play', () => delete v.dataset.pausado)
    if (!v.hasAttribute('data-sonido')) continue
    const caja = v.parentElement, boton = v.closest('button')
    if (getComputedStyle(caja).position === 'static') caja.style.position = 'relative'
    // Inside a button the square is a label and the button's own click turns the sound on.
    const cuadro = document.createElement(boton ? 'span' : 'button')
    cuadro.className = 'sonido'; cuadro.innerHTML = ICONO + '<span></span>'; cuadro.hidden = true
    if (boton) boton.addEventListener('click', e => { if (v.muted && !v.paused) { e.stopImmediatePropagation(); e.preventDefault(); activar(v) } }, true)
    else { cuadro.type = 'button'; cuadro.onclick = e => { e.stopPropagation(); activar(v) } }
    caja.append(cuadro)
    const pintar = () => { cuadro.hidden = !(v.muted && !v.paused); cuadro.lastChild.textContent = texto(); if (!boton) cuadro.setAttribute('aria-label', texto()) }
    for (const ev of ['play', 'playing', 'pause', 'volumechange']) v.addEventListener(ev, pintar)
    new MutationObserver(pintar).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
  }

  const io = new IntersectionObserver(es => es.forEach(({ target: v, isIntersecting }) => {
    if (!isIntersecting) { if (!v.paused) { v.dataset.fuera = '1'; pausar(v) } return }
    const volver = v.dataset.fuera; delete v.dataset.fuera
    if (volver || (!soloAviso && !v.dataset.pausado)) {
      if (!v.dataset.oido) v.muted = true
      v.play().catch(() => {})
    }
  }), { threshold: 0.4 })
  document.querySelectorAll('video').forEach(v => io.observe(v))
})()
