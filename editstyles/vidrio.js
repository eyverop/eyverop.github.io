/* svgGlass de liquid-glass (MIT): refracta lo que pasa bajo la barra en Chromium; en los demás, desenfoque. */
{
const cromo = !!navigator.userAgentData?.brands?.some((b) => b.brand === 'Chromium');
const el = document.querySelector('[data-svg-glass]');
if (cromo && !matchMedia('(prefers-reduced-transparency:reduce)').matches) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.style.position = 'absolute'; svg.setAttribute('aria-hidden', 'true'); document.body.append(svg);
  svg.innerHTML = '<filter id="lg1" x="0" y="0" width="100%" height="100%" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feImage x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="map"/><feDisplacementMap in="SourceGraphic" in2="map" scale="0" xChannelSelector="R" yChannelSelector="G"/></filter>';
  const img = svg.querySelector('feImage'), disp = svg.querySelector('feDisplacementMap'), refract = +el.dataset.refract || 16;
  const build = () => {
    const w = el.offsetWidth, h = el.offsetHeight; if (!w || !h) return;
    const hw = w / 2, hh = h / 2, hmin = Math.min(hw, hh), r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, hmin), bez = hmin * .95;
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), data = g.createImageData(w, h), d = data.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const qx = x + .5 - hw, qy = y + .5 - hh, ax = Math.max(Math.abs(qx) - (hw - r), 0) * Math.sign(qx), ay = Math.max(Math.abs(qy) - (hh - r), 0) * Math.sign(qy), len = Math.hypot(ax, ay) || 1, fd = r - len, nx = ax / len, ny = ay / len;
      const k = 1 - Math.min(Math.max(fd / bez, 0), 1), b = k * k * .45 + (1 - Math.sqrt(Math.max(1 - k * k, 0))) * .55, i = (y * w + x) * 4;
      d[i] = 128 + nx * b * 127; d[i + 1] = 128 + ny * b * 127; d[i + 2] = 128; d[i + 3] = 255;
    }
    g.putImageData(data, 0, 0); img.setAttribute('href', c.toDataURL()); img.setAttribute('width', w); img.setAttribute('height', h); disp.setAttribute('scale', refract * 2);
  };
  el.classList.add('lg-svg-glass'); el.style.backdropFilter = 'url(#lg1) blur(3px) saturate(1.5) brightness(1.04)'; new ResizeObserver(build).observe(el);
}
}
