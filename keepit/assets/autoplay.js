// Videos that start when they scroll into view (muted, as browsers require) and pause when they leave.
// A video with data-sonido has sound: while it plays muted, a large blue pill (#1F1FFF) with a blinking speaker offers to turn the sound on.
// <script src="/assets/autoplay.js" data-solo-aviso> only adds the pill and the pause on leaving (the page starts its own videos).
(() => {
  const soloAviso = document.currentScript?.hasAttribute('data-solo-aviso')
  const TEXTO = { es: 'Activar sonido', en: 'Tap for sound', zh: '开启声音' }
  const css = document.createElement('style')
  css.textContent = `.sonido.sonido{position:absolute;left:16px;bottom:16px;z-index:3;display:inline-flex;align-items:center;gap:10px;min-height:52px;padding:0 22px 0 16px;border:0;border-radius:999px;background:#1F1FFF;color:#fff;font:700 17px/1 system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:.01em;box-shadow:0 8px 28px rgb(31 31 255/.45),0 0 0 2px rgb(255 255 255/.9);cursor:pointer;animation:sonido-entra .35s ease both,sonido-late 2.4s ease-in-out .35s infinite}
.sonido.sonido svg{width:26px;height:26px;flex:none;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.sonido.sonido svg .cono{fill:currentColor}
.sonido.sonido svg .onda{animation:sonido-onda 1.2s ease-in-out infinite}
.sonido.sonido svg .onda+.onda{animation-delay:.3s}
.sonido.sonido{display:inline-flex!important;opacity:1!important;transform:none!important;left:16px!important;right:auto!important;top:auto!important;bottom:16px!important;width:auto!important;margin:0!important;white-space:nowrap}
.sonido.sonido.arriba{top:16px!important;bottom:auto!important}
.sonido.sonido>span{all:unset}
.sonido.sonido[hidden]{display:none!important}
.sonido.sonido:hover{background:#3d3dff}
button.sonido:focus-visible{outline:3px solid #fff;outline-offset:3px}
@media (max-width:520px){.sonido.sonido{min-height:44px;padding:0 16px 0 12px;font-size:15px;left:10px!important;bottom:10px!important}.sonido.sonido.arriba{top:10px!important}.sonido.sonido svg{width:22px;height:22px}}
@keyframes sonido-entra{from{opacity:0;translate:0 6px}}
@keyframes sonido-onda{0%,100%{opacity:.15}50%{opacity:1}}
@keyframes sonido-late{0%,100%{box-shadow:0 8px 28px rgb(31 31 255/.45),0 0 0 2px rgb(255 255 255/.9)}50%{box-shadow:0 8px 36px rgb(31 31 255/.7),0 0 0 6px rgb(31 31 255/.35)}}
@media (prefers-reduced-motion:reduce){.sonido.sonido,.sonido.sonido svg .onda{animation:none}}`
  document.head.append(css)
  // Speaker with two waves that blink in turn: it says "this has sound" without words.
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
    // Inside a button the pill is a label and the button's own click turns the sound on.
    const pill = document.createElement(boton ? 'span' : 'button')
    pill.className = 'sonido'; pill.innerHTML = ICONO + '<span></span>'; pill.hidden = true
    if (v.controls) pill.classList.add('arriba') // keep the native control bar clear
    if (boton) boton.addEventListener('click', e => { if (v.muted && !v.paused) { e.stopImmediatePropagation(); e.preventDefault(); activar(v) } }, true)
    else { pill.type = 'button'; pill.onclick = e => { e.stopPropagation(); activar(v) } }
    caja.append(pill)
    const pintar = () => { pill.hidden = !(v.muted && !v.paused); pill.lastChild.textContent = texto(); if (!boton) pill.setAttribute('aria-label', texto()) }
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
