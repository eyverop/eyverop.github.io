const { tipos: TIPOS, emociones: EMOS, estilos: E } = window.EDITSTYLES;
const MU = window.MUESTRAS || {}, RD = window.REFERENCIAS;
const FUN = { gancho: 'Gancho', problema: 'Problema', promesa: 'Promesa', giro: 'Giro', demostracion: 'Demostración', explicar: 'Explica', prueba: 'Prueba', transicion: 'Paso', marca: 'Marca', accion: 'Acción' };
const FMT = { vertical: 'Vertical', horizontal: 'Horizontal', cuadrado: 'Cuadrado' }, ROLES = ['Ritmo y cortes', 'Transiciones', 'Letra y color'];
const FAM = RD?.familias || {};
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const quieto = matchMedia('(prefers-reduced-motion:reduce)'), bajo = matchMedia('(max-height:720px) and (min-width:761px)'), movil = matchMedia('(max-width:760px), (orientation:portrait) and (max-width:1024px), (max-height:500px) and (max-width:1000px)');
const segundos = (s) => s.toLocaleString('es', { maximumFractionDigits: 1 }) + ' s';

// Un estilo y una referencia se ven igual: pantalla, partes y ficha.
const formato = (ar) => (ar > 1.05 ? 'horizontal' : ar < .95 ? 'vertical' : 'cuadrado');
const pieza = (k, id, nombre, m, base, d) => ({ k, id, clave: k + ':' + id, nombre, ar: m.ancho / m.alto, dur: m.dur, poster: m.poster ?? m.dur / 2, tramos: m.tramos, base, d, sonido: k === 'ref', fmt: formato(m.ancho / m.alto) });
const ESTILOS = E.filter((e) => MU[e.id]).map((e) => pieza('estilo', e.id, e.nombre, MU[e.id], 'mv/' + e.id, e));
const REFS = (RD?.lista || []).map((r) => pieza('ref', r.id, r.producto, r, 'ref/' + r.id, r)).sort((a, b) => !!b.d.ads - !!a.d.ads || b.d.nota - a.d.nota);
const de = (id) => ESTILOS.find((x) => x.id === id), porId = (id) => de(id) || (hayRefs && REFS.find((x) => x.id === id)) || null;
for (const x of ESTILOS) x.busca = norm([x.nombre, x.d.gesto, x.d.cuando, ...x.d.etiquetas, ...x.d.tipos.map((t) => TIPOS[t]), ...x.d.emociones.map((t) => EMOS[t])].join(' '));
for (const x of REFS) x.busca = norm([x.nombre, x.d.titulo, x.d.autor, x.d.gesto, FAM[x.d.familia], x.d.estilo, ...x.d.tipos.map((t) => TIPOS[t]), ...x.d.emociones.map((t) => EMOS[t])].join(' '));

const st = { modo: 'inicio', act: null, otro: null, comparando: false, grupo: '', q: '', tipo: new Set(), emo: new Set(), fmt: new Set(), fam: new Set(), mezcla: null, emoMezcla: null, rol: 0, mudo: false, elegir: false, parada: quieto.matches || !!navigator.connection?.saveData };
let V = [], hayRefs = false;

// ---------- filtros ----------
const universo = () => (st.grupo === 'ref' ? REFS : ESTILOS);
const pasa = (x) => (!st.grupo || st.grupo === 'ref' || x.d.grupo === st.grupo)
  && (!st.tipo.size || x.d.tipos.some((t) => st.tipo.has(t))) && (!st.emo.size || x.d.emociones.some((t) => st.emo.has(t)))
  && (!st.fmt.size || st.fmt.has(x.fmt)) && (st.grupo !== 'ref' || !st.fam.size || st.fam.has(x.d.familia))
  && (!st.q || norm(st.q).split(/\s+/).every((p) => x.busca.includes(p)))
  && (st.modo !== 'mezcla' || !st.emoMezcla || x.d.emociones.includes(st.emoMezcla));
const lista = () => universo().filter(pasa);
const GRUPOS = { tipo: [TIPOS, 'Tipo', (x, k) => x.d.tipos.includes(k)], emo: [EMOS, 'Emoción', (x, k) => x.d.emociones.includes(k)], fmt: [FMT, 'Formato', (x, k) => x.fmt === k], fam: [FAM, 'Familia', (x, k) => x.d.familia === k] };

function pintaFiltros() {
  for (const [g, [mapa, nombre, ok]] of Object.entries(GRUPOS)) {
    const p = $('#p-' + g), b = $(`[data-f=${g}]`), set = st[g];
    if (!p.children.length) p.innerHTML = Object.entries(mapa).map(([k, v]) => `<button class="chip" data-g="${g}" data-k="${k}">${esc(v)}<span></span></button>`).join('');
    for (const c of p.children) { c.setAttribute('aria-pressed', set.has(c.dataset.k)); c.lastChild.textContent = universo().filter((x) => ok(x, c.dataset.k)).length; }
    b.classList.toggle('con', set.size > 0);
    b.firstChild.textContent = set.size === 1 ? mapa[[...set][0]] : set.size ? `${nombre}: ${set.size}` : nombre;
  }
  $('[data-f=fam]').hidden = st.grupo !== 'ref';
  const n = lista().length, total = universo().length, que = st.grupo === 'ref' ? 'referencias' : 'estilos';
  const hay = st.tipo.size + st.emo.size + st.fmt.size + (st.grupo === 'ref' ? st.fam.size : 0) + (st.q ? 1 : 0) + (st.grupo === 'motion' || st.grupo === 'montaje' ? 1 : 0);
  $('#limpiar').hidden = !hay;
  $('#cuantos').textContent = st.modo === 'mezcla' && st.emoMezcla ? `${n} estilos de ${EMOS[st.emoMezcla].toLowerCase()}` : hay ? `${n} de ${total} ${que}` : st.grupo === 'ref' ? `Referencias · ${total} videos estudiados` : `Todos · ${total} estilos`;
}
const pill = () => { const b = $('#seg [aria-pressed=true]'), p = $('#seg .pill'); p.style.width = b.offsetWidth + 'px'; p.style.transform = `translateX(${b.offsetLeft}px)`; };
function grupo(g) { st.grupo = g; $$('#seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.grupo === g)); pill(); }

// ---------- rollo ----------
const rollo = $('#rollo'), cels = new Map();
const alto = () => (movil.matches ? 58 : bajo.matches ? 56 : 80);
function medidas(x) { const h = alto(), w = Math.round(Math.max(x.nombre.length > 12 ? 116 : 0, Math.min(h * 1.7778, Math.max(movil.matches ? 72 : 84, h * x.ar)))); return { h, w, fw: Math.max(w, h * x.ar) }; }
function cuadro(x, i) { const { w, fw } = medidas(x); return `${-(i * fw + (fw - w) / 2)}px 50%`; }
function montaRollo() {
  for (const x of [...ESTILOS, ...(hayRefs ? REFS : [])]) {
    let c = cels.get(x.clave);
    if (!c) {
      c = document.createElement('button'); c.className = 'cel'; c.dataset.clave = x.clave; c.tabIndex = -1;
      c.setAttribute('aria-label', `${x.nombre}: ${x.d.gesto}`); c.innerHTML = `<i></i><span>${esc(x.nombre)}</span>`;
      c.firstChild.style.backgroundImage = `url(${x.base}.t.webp)`; cels.set(x.clave, c); rollo.append(c);
    }
    const { w, fw } = medidas(x); c.style.setProperty('--w', w + 'px'); c.firstChild.style.backgroundSize = `${8 * fw}px auto`; c.firstChild.style.backgroundPosition = cuadro(x, Math.min(7, Math.floor(x.poster / x.dur * 8)));
  }
  if (!$('.vacio', rollo)) rollo.insertAdjacentHTML('beforeend', '<div class="vacio" hidden><p><strong>Ningún estilo cumple todo eso.</strong> Quita un filtro o mezcla varios estilos con la misma emoción.</p><button class="btn" data-limpiar>Quitar filtros</button></div>');
}
const porClave = (k) => (k.startsWith('ref:') ? REFS : ESTILOS).find((x) => x.clave === k);
function filtrar(anima = true) {
  const antes = new Map(), ver = new Set(lista().map((x) => x.clave)), a = rollo.scrollLeft, z = a + rollo.clientWidth;
  if (anima && !quieto.matches) for (const [k, c] of cels) if (!c.hidden) { const l = c.offsetLeft; if (l < z && l + c.offsetWidth > a) antes.set(k, l - a); }
  for (const [k, c] of cels) c.hidden = !ver.has(k);
  $('.vacio', rollo).hidden = ver.size > 0;
  pintaFiltros(); marca(false);
  if (anima && !quieto.matches) for (const k of ver) {
    const c = cels.get(k); if (!c) continue; const l = c.offsetLeft - rollo.scrollLeft; if (l > rollo.clientWidth || l < -200) continue;
    const d = antes.get(k);
    c.animate(d === undefined ? [{ opacity: 0 }, { opacity: 1 }] : [{ transform: `translateX(${d - l}px)` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.22,1,.36,1)' });
  }
}
let tocado = -1e4;
const ocupado = () => st.modo === 'inicio' && (rollo.matches(':hover') || rollo.contains(document.activeElement) || performance.now() - tocado < 8000);
function marca(suave = true) {
  const sel = (st.modo === 'mezcla' ? st.mezcla || [] : [st.act, st.otro].filter(Boolean)).map((x) => x.clave);
  const clave = (st.modo === 'mezcla' ? st.mezcla?.[st.rol] : st.otro || st.act)?.clave;
  rollo.classList.toggle('hay', sel.length > 0 && st.modo !== 'inicio');
  rollo.classList.toggle('pide', st.comparando);
  for (const [k, c] of cels) { c.setAttribute('aria-current', sel.includes(k)); c.tabIndex = -1; }
  const foco = cels.get(clave)?.hidden === false ? cels.get(clave) : null, primero = foco || $$('.cel', rollo).find((c) => !c.hidden);
  if (primero) primero.tabIndex = 0;
  if (foco && !ocupado()) rollo.scrollTo({ left: foco.offsetLeft + foco.offsetWidth / 2 - rollo.clientWidth / 2, behavior: suave && !quieto.matches ? 'smooth' : 'auto' });
}

// ---------- textos que se copian ----------
const prompt = (e) => `Edita este video con el estilo «${e.nombre}» de la skill videos (${e.guia}). Gesto: ${e.gesto} Formato ${e.formato}, ${e.duracion}. Colores, letra y objeto de mi marca; del estilo toma el ritmo y los gestos.`;
const promptMezcla = (emo, [a, b, c]) => `Edita este video con un estilo mezcla para transmitir ${EMOS[emo].toLowerCase()}: ritmo y cortes de «${a.nombre}» (${a.guia}), transiciones de «${b.nombre}» (${b.guia}) y letra y color de «${c.nombre}» (${c.guia}). Si funciona, guárdalo como estilo nuevo.`;
const receta = (r) => `Haz un anuncio de mi SaaS con la mecánica de esta referencia (estilo ${de(r.estilo)?.nombre || r.estilo}, guía ${de(r.estilo)?.d.guia || `estilos/${r.estilo}.md`} y criterio edicion/saas-premium.md).\n\nIdea: ${r.gesto}\nCómo aplicarla: ${r.copia}\nTruco principal: ${r.truco}\nEvita: ${r.debil}\n\nRitmo:\n${r.tramos.map((t) => `${t[0]}-${t[1]} s · ${FUN[t[2]]}: ${t[3]}`).join('\n')}\n\nNo copies marca, textos ni material ajenos.`;
let reloj; const toast = (t) => { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(reloj); reloj = setTimeout(() => el.classList.remove('on'), 2200); };
async function copiar(texto, ok) {
  try { await navigator.clipboard.writeText(texto); } catch { const a = document.createElement('textarea'); a.value = texto; a.style.cssText = 'position:fixed;opacity:0'; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); }
  toast(ok);
}
function copiaActual() {
  if (st.modo === 'mezcla') return st.mezcla ? copiar(promptMezcla(st.emoMezcla, st.mezcla.map((x) => x.d)), 'Receta de la mezcla copiada') : toast('Elige una emoción y crea la mezcla.');
  if (!st.act) return;
  st.act.k === 'ref' ? copiar(receta(st.act.d), `Receta de ${st.act.nombre} copiada`) : copiar(prompt(st.act.d), `Prompt de ${st.act.nombre} copiado`);
}

// ---------- pantalla ----------
const pant = $('#pant'), lado = $('#lado'), caps = $('#caps'), peli = $('#pelicula i');
const tele = (x, extra = '') => `<div class="tele"><div class="fondo" style="background-image:url(${x.base}.webp)"></div><video src="${x.base}.mp4" poster="${x.base}.webp" playsinline loop muted preload="auto" aria-hidden="true" tabindex="-1"></video><button class="toca" data-toca aria-label="Pausar o seguir ${esc(x.nombre)}"></button>${extra}<div class="ct">${x.sonido ? '<button data-son></button>' : ''}<button data-ver></button></div></div>`;
function botones() { V.forEach(({ v, x, el }) => { const b = $('[data-ver]', el), s = $('[data-son]', el); if (b) b.textContent = v.paused ? 'Ver' : 'Pausa'; if (s && x.sonido) s.textContent = v.muted ? 'Con sonido' : 'Silenciar'; }); }
function conecta(xs, gesto) {
  V = $$('.tele', pant).map((el, i) => ({ el, x: xs[i], v: $('video', el), k: -1 }));
  V.forEach(({ v, x }, i) => {
    ['play', 'pause', 'volumechange'].forEach((n) => v.addEventListener(n, botones));
    v.muted = !(x.sonido && gesto && !st.mudo && i === V.findIndex((o) => o.x.sonido));
    if (quieto.matches && !gesto) { v.currentTime = x.poster; return; }
    v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
  });
  botones();
}
function pelicula(x) { const h = $('.techo').offsetHeight, p = h * x.ar * 8; peli.style.width = `calc(100% + ${p}px)`; peli.style.backgroundImage = `url(${x.base}.t.webp)`; peli.dataset.p = p; }
const largo = (s) => Math.max(...s.split(/\s+/).map((p) => p.length), 4);
const titular = (s, par) => `<h1 class="${par ? 'par' : s.includes(' ') ? 'tit' : ''}" style="--n:${largo(s)}">${esc(s)}</h1>`;
const fila = (a, b) => (b ? `<dt>${a}</dt><dd>${esc(b)}</dd>` : '');
const barra = (x, n) => { const T = Math.max(x.dur, x.tramos.at(-1)[1]); return `<div class="cap" data-n="${n}" role="group" aria-label="Partes de ${esc(x.nombre)}">${x.tramos.map((t, i) => `<button data-t="${t[0]}" style="flex-grow:${(t[1] - t[0]) / T * 100};--i:${i}" aria-label="${FUN[t[2]]}, segundo ${t[0].toLocaleString('es')}" title="${FUN[t[2]]}, ${segundos(t[0])}">${FUN[t[2]]}</button>`).join('')}<i></i></div>`; };
const barraEmos = (si) => `<div class="cap" role="group" aria-label="Emoción"><span class="rot" aria-hidden="true">Emoción</span>${Object.entries(EMOS).map(([id, v], i) => `<button data-emo="${id}" aria-pressed="${si(id)}" style="--i:${i}">${v}</button>`).join('')}</div>`;
const reinicia = (el) => { el.classList.remove('entra'); void el.offsetWidth; el.classList.add('entra'); };
function pintaLado(html, ac) { lado.innerHTML = `<div class="lee entra" tabindex="0" role="region" aria-label="Detalles">${html}</div><div class="ac">${ac}</div>`; }
// En el teléfono la barra se desplaza: la parte o la emoción activa queda siempre a la vista.
const centra = (b) => { const c = b.parentElement; c.scrollTo({ left: b.offsetLeft - (c.clientWidth - b.offsetWidth) / 2, behavior: quieto.matches ? 'auto' : 'smooth' }); };
function pintaCaps(html, libre) { caps.innerHTML = html; caps.classList.toggle('libre', !!libre); const p = $('[aria-pressed=true]', caps); if (p) centra(p); if (caps.dataset.de !== html) { caps.dataset.de = html; reinicia(caps); } }

// Al cambiar de vista con el teclado, si el botón pulsado ya no existe el foco pasa a la ficha.
let teclado = false, enfocado = null;
addEventListener('keydown', () => { teclado = true; }, true); addEventListener('pointerdown', () => { teclado = false; }, true);
addEventListener('focusin', (ev) => { enfocado = ev.target; });
function acaba(dir) { marca(); url(dir); if (dir && movil.matches) scrollTo(0, 0); if (teclado && enfocado && !enfocado.isConnected) $('.lee', lado).focus({ preventScroll: true }); }

// Portada: la bobina pasa todos los estilos, uno por corte, hasta que alguien elige.
let bobina = 0, corte = 0, previo = null;
const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));
const enPantalla = () => (performance.now() - corte < 400 && previo) || st.act; // quien pulsa justo tras un corte quería el anterior
function inicio(dir) {
  st.modo = 'inicio'; st.otro = null; st.comparando = false; st.mezcla = null;
  const video = (c) => `<video class="${c}" playsinline muted loop preload="auto" aria-hidden="true" tabindex="-1"></video>`;
  pant.className = 'pant portada';
  pant.innerHTML = `<div class="tele"><div class="fondo"></div>${video('')}${video('espera-corte')}<button class="toca" data-abrir aria-label="Abrir este estilo"></button><div class="rotulo" aria-hidden="true"><span></span></div><div class="ct"><button data-ver></button></div></div>`;
  $$('video', pant).forEach((v) => ['play', 'pause'].forEach((n) => v.addEventListener(n, botones)));
  V = [];
  pintaLado(`<h1 class="tit">Elige el plano antes del primer corte.</h1>
    <p class="lead">Cada estilo de la skill <code>videos</code> con su preview, para decidir cómo se edita un video antes de empezar. Filtra por tipo de video y por la emoción que quieres transmitir, copia el estilo o mezcla tres.</p>
    <ol class="pasos" aria-label="Cómo se usa"><li><b>01</b>Elige un estilo</li><li><b>02</b>Copia el prompt</li><li><b>03</b>Pégalo junto a tu video</li></ol>
    <p class="cuando">${E.length} estilos de edición · ${E.filter((e) => e.grupo === 'motion').length} motion · ${E.filter((e) => e.grupo === 'montaje').length} montaje</p>`,
  '<button class="btn pri todo" data-abrir>Abrir este estilo</button>');
  pintaCaps(barraEmos((k) => st.emo.has(k)), true);
  filtrar(false); acaba(dir); corre();
}
async function corre() {
  const turno = ++bobina, vivo = () => turno === bobina, tl = $('.tele', pant), pase = () => { const l = lista(); return l.length ? l : ESTILOS; };
  let vis = $('video:not(.espera-corte)', tl), esp = $('video.espera-corte', tl);
  const carga = (v, x) => new Promise((ok) => {
    v.onloadedmetadata = () => { v.currentTime = st.parada ? x.poster : Math.max(.01, Math.min(x.poster - 1, x.dur - 2.6)); };
    v.onseeked = () => ok(true); v.onerror = () => ok(false); v.src = `${x.base}.mp4`;
  });
  const muestra = (x) => {
    previo = st.act; corte = performance.now(); st.act = x;
    [vis, esp] = [esp, vis]; esp.classList.add('espera-corte'); esp.pause(); vis.classList.remove('espera-corte');
    if (!st.parada) vis.play().catch(() => {});
    $('.fondo', tl).style.backgroundImage = `url(${x.base}.webp)`; $('.toca', tl).setAttribute('aria-label', `Abrir ${x.nombre}`);
    $('.rotulo span', tl).innerHTML = `${esc(x.nombre)}<small>${x.d.emociones.map((e) => EMOS[e]).join(', ')}</small>`;
    V = [{ el: tl, x, v: vis, k: -1, mudo: true }]; pelicula(x); marca(); botones();
  };
  let l = pase(), x = l[Math.max(0, l.indexOf(st.act))];
  await carga(esp, x); if (!vivo()) return; muestra(x);
  while (vivo()) {
    l = pase();
    if (st.parada || l.length < 2) { await dormir(300); continue; }
    x = l[(l.indexOf(st.act) + 1) % l.length];
    await Promise.all([carga(esp, x), dormir(2400)]);
    while (vivo() && (document.hidden || st.parada || $('[data-abrir]:is(:hover,:focus-visible)', lado))) await dormir(200);
    if (vivo() && pase().includes(x)) muestra(x);
  }
}

const usar = (x) => (st.elegir ? `<button class="btn pri todo" data-usar="${x.k === 'ref' ? x.d.estilo : x.id}">${x.k === 'ref' ? `Usar el estilo ${esc(de(x.d.estilo)?.nombre || '')}` : 'Usar este'}</button>` : '');
function ficha(x) {
  const d = x.d;
  if (x.k === 'ref') return `<dl class="ficha">${fila('Nota', `${d.nota}/5 · ${Math.round(d.dur)} s${d.voz ? ' · voz' : ''}`) + fila('Estilo', de(d.estilo)?.nombre || d.estilo) + fila('Gancho', d.gancho) + fila('Emoción', d.emocion) + fila('Truco', d.truco) + fila('Para tu SaaS', d.copia) + fila('Le falla', d.debil) + fila('Se repite', d.patrones.map((p) => RD.patrones[p]).join('. ') + '.') + fila('Familia', FAM[d.familia]) + fila('Autor', d.autor)}</dl>`;
  return `<p class="cuando">${esc(d.cuando)}</p><dl class="ficha">${fila('Para', d.tipos.map((t) => TIPOS[t]).join(', ')) + fila('Emoción', d.emociones.map((t) => EMOS[t]).join(', ')) + fila('Formato', `${d.formato} · ${d.duracion}`) + fila('Sonido', d.voz) + fila('Rasgos', d.etiquetas.join(', '))}<dt>Guía</dt><dd><code>videos/${esc(d.guia)}</code></dd></dl>`;
}
function abrir(x, { gesto = true, dir = 'push' } = {}) {
  bobina++; const mismo = st.act === x && st.modo === 'pieza' && !st.otro; if (mismo) return;
  st.modo = 'pieza'; st.act = x; st.otro = null; st.comparando = false;
  if ((x.k === 'ref') !== (st.grupo === 'ref')) grupo(x.k === 'ref' ? 'ref' : '');
  if (!lista().includes(x)) quitaFiltros();
  filtrar(false);
  pant.className = 'pant'; pant.innerHTML = tele(x);
  pintaLado(`${titular(x.nombre)}<p class="gesto">${esc(x.d.gesto)}</p><p class="ahora"></p>${ficha(x)}`,
    `${usar(x)}<button class="btn ${st.elegir ? '' : 'pri '}todo" data-copiar>${x.k === 'ref' ? 'Copiar receta' : 'Copiar prompt'}</button><button class="btn" data-comparar>Comparar</button>${x.k === 'ref' ? `<button class="btn" data-estilo="${x.d.estilo}">Estilo ${esc(de(x.d.estilo)?.nombre || '')}</button>` : '<button class="btn" data-otro>Otro al azar</button>'}`);
  pintaCaps(barra(x, 0)); conecta([x], gesto); pelicula(x); acaba(dir);
}
function comparar(y, dir = 'push') {
  bobina++; const x = st.act; st.modo = 'pieza'; st.otro = y; st.comparando = false;
  pant.className = 'pant par' + (x.ar > 1.05 && y.ar > 1.05 && !movil.matches ? ' pila' : '');
  const quedar = (z) => `<button class="rotulo" data-quedar="${z.id}"><span>${esc(z.nombre)}<small>Quedarme con este</small></span></button>`;
  pant.innerHTML = tele(x, quedar(x)) + tele(y, quedar(y));
  pintaLado(`${titular(`${x.nombre} y ${y.nombre}`, true)}<p class="ahora"></p><p class="ahora"></p><p class="cuando">Si eliges otro abajo, cambia el segundo.</p>`, '<button class="btn pri todo" data-salir>Dejar de comparar</button>');
  pintaCaps(barra(x, 0) + barra(y, 1)); conecta([x, y], true); pelicula(x); acaba(dir);
}

// Mezcla: una emoción, tres papeles. Cada papel se puede cambiar desde la tira.
const baraja = (l) => { l = [...l]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
const paneRol = (x, i) => `<div class="tele" data-id="${x?.id || ''}">${x ? `<div class="fondo" style="background-image:url(${x.base}.webp)"></div><video src="${x.base}.mp4" poster="${x.base}.webp" playsinline loop muted preload="auto" aria-hidden="true" tabindex="-1"></video><button class="toca" data-rol="${i}" aria-label="${ROLES[i]}: ${esc(x.nombre)}. Cambiar este papel"></button>` : ''}<div class="rotulo${x ? '' : ' hueco'}"><span>${esc(x ? x.nombre : ROLES[i])}${x ? `<small>${ROLES[i]}</small>` : ''}</span></div></div>`;
function rol(i, anima = true) {
  const ps = $$('.tele', pant), antes = ps.map((p) => p.getBoundingClientRect()); st.rol = i;
  ps.forEach((p, n) => { p.classList.toggle('viva', n === i); $('.rotulo', p).classList.toggle('vivo', n === i && !!st.mezcla); $('.toca', p)?.setAttribute('aria-pressed', n === i); });
  if (!anima || quieto.matches) return;
  ps.forEach((p, n) => { const a = antes[n], b = p.getBoundingClientRect(); if (a.width !== b.width || a.top !== b.top) p.animate([{ transformOrigin: '0 0', transform: `translate(${a.left - b.left}px,${a.top - b.top}px) scale(${a.width / b.width},${a.height / b.height})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)' }); });
}
function mezclar(emo = st.emoMezcla, fija, dir = 'push') {
  const con = ESTILOS.filter((x) => x.d.emociones.includes(emo));
  if (emo && !fija && con.length < 3) return toast('Aún no hay tres estilos con esa emoción');
  bobina++; st.modo = 'mezcla'; st.otro = null; st.comparando = false; st.emoMezcla = emo;
  if (st.grupo === 'ref') grupo('');
  if (emo && !fija) st.rol = 0;
  st.mezcla = emo ? fija || baraja(con).slice(0, 3) : null;
  const viejas = pant.classList.contains('trio') ? $$('.tele', pant) : (pant.innerHTML = '', []);
  pant.className = 'pant trio';
  ROLES.forEach((_, i) => { const x = st.mezcla?.[i]; if (viejas[i] && viejas[i].dataset.id === (x?.id || '')) return; const t = document.createElement('template'); t.innerHTML = paneRol(x, i); viejas[i] ? viejas[i].replaceWith(t.content) : pant.append(t.content); });
  rol(st.rol, false); V = [];
  if (st.mezcla) { conecta(st.mezcla, true); pelicula(st.mezcla[0]); }
  pintaLado(`<h1 class="tit">Una emoción, tres estilos.</h1><p class="lead">Elige lo que quieres que sienta quien lo vea. Se toma el ritmo de un estilo, las transiciones de otro y la letra y el color de un tercero, todos de esa emoción.</p>${st.mezcla ? `<dl class="ficha">${st.mezcla.map((x, i) => fila(ROLES[i], x.nombre)).join('')}</dl><p class="cuando">Pulsa un video y elige otro en la tira para cambiar solo ese papel.</p>` : '<p class="cuando">Elige una emoción y crea la mezcla.</p>'}`,
    st.mezcla ? `${st.elegir ? '<button class="btn pri todo" data-usar-mezcla>Usar esta mezcla</button>' : ''}<button class="btn ${st.elegir ? '' : 'pri'}" data-copiar>Copiar receta</button><button class="btn" data-remezclar>Otra mezcla</button>` : '<button class="btn pri todo" data-remezclar>Crear mezcla</button>');
  pintaCaps(barraEmos((k) => k === emo), true); filtrar(false); acaba(dir);
}

// ---------- dirección, teclado y clics ----------
function url(dir) {
  $('#b-mezcla').setAttribute('aria-pressed', st.modo === 'mezcla');
  if (!dir) return;
  const p = new URLSearchParams();
  if (st.modo === 'mezcla') { p.set('mezcla', (st.mezcla || []).map((x) => x.id).join('.')); if (st.emoMezcla) p.set('emocion', st.emoMezcla); }
  else if (st.modo === 'pieza') { p.set(st.act.k === 'ref' ? 'referencia' : 'estilo', st.act.id); if (st.otro) p.set('con', st.otro.id); }
  const s = p.toString(), destino = location.pathname + (s ? '?' + s : '');
  if (destino !== location.pathname + location.search) try { history[dir + 'State'](null, '', destino); } catch { /* abierta como archivo suelto, el navegador no deja cambiar la dirección */ }
}
function leer() {
  const p = new URLSearchParams(location.search), x = porId(p.get('estilo') || p.get('referencia')), y = porId(p.get('con'));
  if (p.has('mezcla')) { const t = p.get('mezcla').split('.').map(de).filter(Boolean), e = EMOS[p.get('emocion')] ? p.get('emocion') : null; return mezclar(e, e && t.length === 3 ? t : undefined, null); }
  if (!x) return inicio(null);
  abrir(x, { gesto: false, dir: null });
  if (y && y !== x) comparar(y, null);
}
function quitaFiltros() { for (const g of ['tipo', 'emo', 'fmt', 'fam']) st[g].clear(); st.q = ''; $('#q').value = ''; if (st.grupo !== 'ref') grupo(''); }
function refiltra() {
  rollo.scrollLeft = 0; filtrar(); if (st.modo !== 'inicio') return;
  $$('[data-emo]', caps).forEach((b) => b.setAttribute('aria-pressed', st.emo.has(b.dataset.emo))); st.act = null; corre();
}
function elegir(x, dir) {
  if (st.modo === 'mezcla' && st.mezcla && x.k === 'estilo') { const m = [...st.mezcla], ya = m.indexOf(x); if (ya === st.rol) return; if (ya >= 0) m[ya] = m[st.rol]; m[st.rol] = x; return mezclar(st.emoMezcla, m, dir); }
  if (st.modo === 'pieza' && (st.comparando || st.otro) && x !== st.act) return comparar(x, dir);
  abrir(x, { dir });
}
function paso(d) { const l = lista(); if (!l.length) return; const i = l.indexOf(st.otro || (st.modo === 'mezcla' ? st.mezcla?.[st.rol] : st.act)); elegir(l[(i + d + l.length) % l.length], 'replace'); }
const cualquiera = (menos) => { let l = lista().filter((x) => x !== menos); const ads = st.tipo.has('anuncio') ? l.filter((x) => x.d.prioridad || x.d.ads) : []; if (ads.length) l = ads; return l[Math.floor(Math.random() * l.length)]; };
function sorpresa() { const x = cualquiera(st.act); if (!x) return toast(st.grupo === 'ref' ? 'Ninguna referencia con estos filtros' : 'Ningún estilo con estos filtros'); abrir(x); }
function pausa() { if (st.modo === 'inicio') { st.parada = !V[0]?.v.paused; if (V[0]) st.parada ? V[0].v.pause() : V[0].v.play().catch(() => {}); return; } const para = V.some(({ v }) => !v.paused); V.forEach(({ v }) => (para ? v.pause() : v.play().catch(() => {}))); }
function pideComparar(b) { if (st.modo !== 'pieza') return; if (st.otro) return abrir(st.act); st.comparando = !st.comparando; b ||= $('[data-comparar]'); if (b) { b.textContent = st.comparando ? 'Elige otro abajo' : 'Comparar'; b.setAttribute('aria-pressed', st.comparando); } rollo.classList.toggle('pide', st.comparando); }
function aEmocion(k) { if (st.modo === 'mezcla') return mezclar(k); st.emo.has(k) ? st.emo.delete(k) : st.emo.add(k); refiltra(); }

pant.addEventListener('click', (ev) => {
  const b = ev.target.closest('button'); if (!b) return; const o = V.find((z) => z.el.contains(b));
  if ('abrir' in b.dataset) return abrir(enPantalla());
  if (b.dataset.rol) { rol(+b.dataset.rol); return marca(); }
  if (b.dataset.quedar) return abrir(porId(b.dataset.quedar));
  if (st.modo === 'inicio') return pausa();
  if ('son' in b.dataset) { const suena = o.v.muted; V.forEach((z) => { z.v.muted = true; }); o.v.muted = !suena; st.mudo = !suena; if (suena && o.v.paused) o.v.play().catch(() => {}); return; }
  o.v.paused ? o.v.play().catch(() => {}) : o.v.pause();
});
lado.addEventListener('click', (ev) => {
  const b = ev.target.closest('button'); if (!b) return; const d = b.dataset;
  if ('abrir' in d) abrir(enPantalla()); else if ('copiar' in d) copiaActual(); else if ('comparar' in d) pideComparar(b); else if ('otro' in d) sorpresa();
  else if (d.estilo) abrir(de(d.estilo)); else if ('salir' in d) abrir(st.act); else if ('remezclar' in d) mezclar(st.emoMezcla || baraja(Object.keys(EMOS))[0]);
  else if (d.usar) enviar({ tipo: 'estilo', ids: [d.usar] }); else if ('usarMezcla' in d) enviar({ tipo: 'mezcla', emocion: st.emoMezcla, ids: st.mezcla.map((x) => x.id) });
});
caps.addEventListener('click', (ev) => {
  const b = ev.target.closest('button'); if (!b) return; if (b.dataset.emo) return aEmocion(b.dataset.emo);
  const o = V[+b.parentElement.dataset.n]; o.v.currentTime = +b.dataset.t + .01; o.v.play().catch(() => {});
});
rollo.addEventListener('click', (ev) => { const c = ev.target.closest('.cel'); if (c) return elegir(porClave(c.dataset.clave)); if (ev.target.closest('[data-limpiar]')) { quitaFiltros(); refiltra(); } });
rollo.addEventListener('pointermove', (ev) => { const c = ev.target.closest('.cel'); if (!c || ev.pointerType === 'touch') return; const r = c.getBoundingClientRect(); c.firstChild.style.backgroundPosition = cuadro(porClave(c.dataset.clave), Math.max(0, Math.min(7, Math.floor((ev.clientX - r.left) / r.width * 8)))); });
rollo.addEventListener('pointerout', (ev) => { const c = ev.target.closest('.cel'); if (!c || c.contains(ev.relatedTarget)) return; const x = porClave(c.dataset.clave); c.firstChild.style.backgroundPosition = cuadro(x, Math.min(7, Math.floor(x.poster / x.dur * 8))); });
['pointermove', 'touchmove', 'wheel'].forEach((n) => rollo.addEventListener(n, () => { tocado = performance.now(); }, { passive: true }));
rollo.addEventListener('wheel', (ev) => { if (Math.abs(ev.deltaY) <= Math.abs(ev.deltaX) || ev.ctrlKey) return; ev.preventDefault(); rollo.scrollLeft += ev.deltaY; }, { passive: false });
$('#seg').addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (!b) return; grupo(b.dataset.grupo); if (st.modo === 'mezcla' && st.grupo === 'ref') { st.act = REFS[0]; st.modo = 'inicio'; return abrir(REFS[0]); } refiltra(); });
$$('.menu').forEach((m) => {
  m.addEventListener('click', (ev) => { const c = ev.target.closest('.chip'); if (!c) return; const s = st[c.dataset.g]; s.has(c.dataset.k) ? s.delete(c.dataset.k) : s.add(c.dataset.k); refiltra(); });
  m.addEventListener('beforetoggle', (ev) => { const b = $(`[popovertarget=${m.id}]`), si = ev.newState === 'open'; b.classList.toggle('abierto', si); if (!si) return; const r = b.getBoundingClientRect(); m.style.left = Math.max(12, Math.min(r.left, innerWidth - 392)) + 'px'; m.style.bottom = innerHeight - r.top + 8 + 'px'; });
});
$('#limpiar').onclick = () => { quitaFiltros(); refiltra(); }; $('#inicio').onclick = () => inicio('push'); $('#azar').onclick = sorpresa;
$('#b-mezcla').onclick = () => (st.modo === 'mezcla' ? inicio('push') : mezclar(st.emo.size === 1 ? [...st.emo][0] : null));
let tq; $('#q').addEventListener('input', (ev) => { clearTimeout(tq); tq = setTimeout(() => { st.q = ev.target.value.trim(); refiltra(); }, 120); });
$('#q').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { clearTimeout(tq); st.q = ev.target.value.trim(); filtrar(); const x = lista()[0]; if (x) elegir(x); ev.target.blur(); } if (ev.key === 'Escape') { ev.target.value = ''; st.q = ''; refiltra(); ev.target.blur(); } });
const ay = $('#ayuda'); $('#b-ayuda').onclick = () => ay.showModal(); $('.cerrar', ay).onclick = () => ay.close(); ay.addEventListener('click', (ev) => { if (ev.target === ay) ay.close(); });
addEventListener('keydown', (ev) => {
  if (ev.ctrlKey || ev.metaKey || ev.altKey || ay.open || ev.target.matches('input,textarea') || $('.menu:popover-open')) return;
  const k = ev.key.toLowerCase();
  if (k === 'arrowright' || k === 'arrowleft') { ev.preventDefault(); const enRollo = rollo.contains(document.activeElement); paso(k === 'arrowright' ? 1 : -1); if (enRollo) $('.cel[tabindex="0"]', rollo)?.focus({ preventScroll: true }); }
  else if (k === ' ' && !ev.target.closest('button,.lee')) { ev.preventDefault(); pausa(); }
  else if (k === '/') { ev.preventDefault(); $('#q').focus(); } else if (k === 'c') copiaActual(); else if (k === 'v') pideComparar(); else if (k === 'm') $('#b-mezcla').click(); else if (k === 'r') sorpresa();
  else if (k === 'escape') { if (st.comparando) pideComparar(); else if (st.modo !== 'inicio') inicio('push'); } else if (/^[1-9]$/.test(k)) $$('button', caps)[k - 1]?.click();
});
addEventListener('popstate', leer);
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { montaRollo(); pill(); marca(false); if (V[0]) pelicula(V[0].x); }, 120); });

// Un solo reloj: cabezal, parte activa y película del techo.
(function late() {
  if (V.length && st.modo !== 'mezcla') {
    const barras = $$('.cap', caps), ah = $$('.ahora', lado);
    V.forEach((o, n) => {
      const c = barras[n]; if (o.mudo || !c) return; const T = Math.max(o.x.dur, o.x.tramos.at(-1)[1]), t = o.v.currentTime;
      const k = Math.max(0, o.x.tramos.findLastIndex((p) => t >= p[0])), bs = $$('button', c), a = o.x.tramos[k];
      // con etiquetas visibles los anchos no son proporcionales al tiempo: el cabezal avanza dentro de la parte activa
      c.lastElementChild.style.transform = `translateX(${movil.matches ? bs[k].offsetLeft + Math.max(0, Math.min(1, (t - a[0]) / (a[1] - a[0]))) * bs[k].offsetWidth : Math.min(1, t / T) * c.clientWidth}px)`;
      if (k !== o.k) { o.k = k; bs.forEach((b, i) => b.classList.toggle('on', i === k)); if (movil.matches) centra(bs[k]); const p = a; if (ah[n]) ah[n].innerHTML = `<b>${FUN[p[2]]}${st.otro ? ` en ${esc(o.x.nombre)}` : `, ${segundos(p[0])}`}</b>${esc(p[3])}`; }
    });
  }
  if (V.length && !quieto.matches) { const { v, x } = V[0]; peli.style.transform = `translateX(${-(v.currentTime / x.dur) * +peli.dataset.p}px)`; }
  requestAnimationFrame(late);
})();

// ---------- modo elección: lo abre «node elegir.mjs» y espera la respuesta ----------
async function enviar(cuerpo) {
  try {
    const r = await fetch('api/elegir', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) }); if (!r.ok) throw 0;
    $('#espera').innerHTML = '<p><strong>Elección enviada a Claude.</strong> <small>Ya puedes cerrar esta pestaña.</small></p>'; toast('Enviado. Claude empieza a editar');
  } catch { toast('No se pudo enviar: copia el prompt y pégalo'); }
}
$('#e-azar').onclick = () => enviar({ tipo: 'azar' }); $('#e-mezcla').onclick = () => { if (st.modo !== 'mezcla') $('#b-mezcla').click(); };
if (/^(127\.|localhost)/.test(location.hostname)) fetch('api/estado').then((r) => (r.ok ? r.json() : null)).then((s) => {
  if (!s) return; st.elegir = true; $('#espera').hidden = false;
  if (s.tarea) $('#tarea').firstChild.textContent = `Para: ${s.tarea}. Toca «Usar este» en un estilo, o deja que elija por ti. Si no eliges, en `;
  const fin = Date.now() + s.ms, t = setInterval(() => { const q = Math.max(0, fin - Date.now()), c = $('#cuenta'); if (!c || !q) return clearInterval(t); c.textContent = `${Math.floor(q / 60000)}:${String(Math.floor(q / 1000) % 60).padStart(2, '0')}`; }, 500);
  if (s.tipo && TIPOS[s.tipo]) { st.tipo.add(s.tipo); st.act = st.modo === 'inicio' ? null : st.act; }
  st.modo = ''; // la ficha ya pintada no tiene los botones de elegir: se vuelve a pintar
  leer();
}).catch(() => {});

// ---------- arranque: las referencias solo existen si sus clips están en este equipo ----------
montaRollo(); grupo(''); document.fonts?.ready.then(pill); leer();
if (REFS.length) { const i = new Image(); i.onload = () => { hayRefs = true; $('#b-ref').hidden = false; montaRollo(); filtrar(false); pill(); const p = new URLSearchParams(location.search); if (p.has('referencia') || p.has('con')) leer(); }; i.src = REFS[0].base + '.webp'; }
