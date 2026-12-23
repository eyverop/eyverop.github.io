// Íconos propios: trazo de 1,75 en una caja de 24.
const T = {
  hoy: '<path d="M4 11.5 12 5l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z"/><path d="M9.5 20.5v-6h5v6"/>',
  vender: '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><path d="M8 8.5v7M11 8.5v7M13.5 8.5v7M16 8.5v7"/>',
  productos: '<path d="m12 3.5 8 4.25v8.5l-8 4.25-8-4.25v-8.5z"/><path d="m4.2 7.9 7.8 4.2 7.8-4.2M12 12.1v8.2"/>',
  fiado: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.8 19.5c.5-3.3 3-5.3 6.2-5.3s5.7 2 6.2 5.3M16 5.4a3.4 3.4 0 0 1 0 6.2M18 14.7c1.8.7 3 2.3 3.3 4.8"/>',
  ventas: '<path d="M6 3.5h12v17l-2.4-1.6-1.8 1.6-1.8-1.6-1.8 1.6-1.8-1.6L6 20.5z"/><path d="M9 8h6M9 11.5h6"/>',
  ajustes: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  camara: '<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7H8l1.3-2h5.4L16 7h2.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z"/><circle cx="12" cy="13" r="3.5"/>',
  buscar: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  sigue: '<path d="m9.5 6 6 6-6 6"/>',
  atras: '<path d="m14.5 6-6 6 6 6"/>',
  efectivo: '<rect x="3" y="6.5" width="18" height="11" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
  tarjeta: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 14.5h3"/>',
  transferencia: '<path d="M4 9h15l-3.5-3.5M20 15H5l3.5 3.5"/>',
  caja: '<path d="M5 10.5h14l1.5 5v4a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-4z"/><path d="M3.5 15.5h17M10 18h4M7 10.5v-3h5v3M9.5 7.5v-4M8 3.5h8v3h-3"/>',
  equis: '<path d="m6 6 12 12M18 6 6 18"/>',
  mixto: '<path d="M12 4v16M4 12h16"/><rect x="4" y="4" width="16" height="16" rx="3"/>',
};
export const icGoogle = '<svg class="ic-g" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24s.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
export const ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${T[n]}</svg>`;
