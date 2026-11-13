// Genera el tema de celular del Metropolitano 2026: fondos (1440x3200) e íconos (512x512).
const { chromium } = require("C:/Users/angul/Pagina-Completa/node_modules/playwright");
const fs = require("fs");
const path = require("path");
const REPO = "C:/Users/angul/Pagina-Completa";
const S = "C:/Users/angul/AppData/Local/Temp/claude/s/869379766405/scratchpad";
const OUT = REPO + "/tema-celular-metropolitano";
const url = (p) => "file:///" + p.replace(/\\/g, "/");

const NAVY = "#1d134d";
const COLORES = { A: "#043576", B: "#377746", U14: "#d01c58", Blitz: "#085ba4", teal: "#0e7c86", oliva: "#5f6604", marron: "#7a2e0e", navy: NAVY, morado: "#4a3a9e" };

const fuente = `@font-face{font-family:Q;font-weight:700;src:url('${url(REPO + "/fonts/quicksand-700-latin.woff2")}')}`;

function fondo({ fondo, logo, texto, hojas, logoY, claro, logoW = 1100 }) {
  return `<!doctype html><html><head><style>${fuente}
  *{margin:0;box-sizing:border-box}
  body{width:1440px;height:3200px;overflow:hidden;position:relative;background:${fondo};font-family:Q,sans-serif}
  .arr{position:absolute;top:-40px;left:50%;transform:translateX(-50%);width:2300px}
  .aba{position:absolute;bottom:-30px;left:50%;transform:translateX(-50%);width:2300px}
  .logo{position:absolute;left:50%;transform:translateX(-50%);top:${logoY}px;width:${logoW}px}
  .txt{position:absolute;left:0;right:0;top:${logoY + 520}px;text-align:center;color:${claro ? NAVY : "#fff"};font-size:58px;line-height:1.35;letter-spacing:1px}
  .txt b{display:block;font-size:66px;color:${claro ? "#d01c58" : "#f5b000"}}
  .tablero{position:absolute;inset:0;opacity:${claro ? 0.03 : 0.035};
    background-image:conic-gradient(#fff 25%,transparent 0 50%,#fff 0 75%,transparent 0);background-size:360px 360px}
  </style></head><body>
  ${claro ? "" : '<div class="tablero"></div>'}
  <img class="arr" src="${hojas.arriba}"><img class="aba" src="${hojas.abajo}">
  ${logo ? `<img class="logo" src="${logo}">` : ""}
  ${texto ? `<div class="txt"><b>XLVII Torneo Internacional</b>26 al 30 de diciembre de 2026<br>Estadio Nacional · Costa Rica</div>` : ""}
  </body></html>`;
}

// Glifos en la cuadrícula de 24 (trazo 2, puntas redondas).
const G = {
  telefono: `<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>`,
  mensajes: `<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/><path d="M8 12h.01M12 12h.01M16 12h.01" stroke-width="3"/>`,
  whatsapp: `<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/><g transform="translate(7.2 7.2) scale(.4)"><path stroke-width="4.5" d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></g>`,
  camara: `<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>`,
  galeria: `<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>`,
  internet: `<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>`,
  ajustes: `<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>`,
  calendario: `<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01" stroke-width="2.6"/>`,
  reloj: `<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>`,
  contactos: `<circle cx="12" cy="7" r="4"/><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/>`,
  correo: `<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>`,
  mapas: `<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>`,
  videos: `<rect x="2" y="5" width="20" height="14" rx="4"/><path d="M10 9l5 3-5 3z" fill="#fff"/>`,
  tienda: `<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>`,
  calculadora: `<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8"/><path d="M16 14v4M16 10h.01M12 10h.01M8 10h.01M12 14h.01M8 14h.01M12 18h.01M8 18h.01" stroke-width="2.4"/>`,
  notas: `<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8M16 13H8M16 17H8"/>`,
  musica: `<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>`,
  archivos: `<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>`,
  nube: `<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>`,
  videollamada: `<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>`,
  torneos: `<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>`,
  redes: `<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>`,
  banco: `<path d="M3 22h18"/><path d="M6 18v-7M10 18v-7M14 18v-7M18 18v-7"/><path d="M12 2 20 7H4z"/>`,
  grabadora: `<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>`,
  clima: `<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>`,
  linterna: `<path d="M18 6c0 2-2 2-2 4v10a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V10c0-2-2-2-2-4V2h12z"/><path d="M6 6h12M12 12v2"/>`,
  descargas: `<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>`,
  // Los de ajedrez llevan el caballo (♞) relleno.
  ajedrez: "♞", lichess: "♚", chesscom: "♟", pareo: "♜",
};

// Qué ícono va con qué color (los de los torneos y roles del Metropolitano).
const ICONOS = [
  ["telefono", "B"], ["mensajes", "Blitz"], ["whatsapp", "B"], ["camara", "morado"], ["galeria", "U14"],
  ["internet", "A"], ["ajustes", "morado"], ["calendario", "U14"], ["reloj", "teal"], ["contactos", "oliva"],
  ["correo", "marron"], ["mapas", "B"], ["videos", "U14"], ["tienda", "teal"], ["calculadora", "oliva"],
  ["notas", "marron"], ["musica", "U14"], ["archivos", "Blitz"], ["nube", "A"], ["videollamada", "teal"],
  ["torneos", "morado"], ["redes", "Blitz"], ["banco", "B"], ["grabadora", "marron"], ["clima", "A"],
  ["linterna", "oliva"], ["descargas", "teal"], ["ajedrez", "morado"], ["lichess", "oliva"],
  ["chesscom", "B"], ["pareo", "U14"],
];

function oscuro(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * f));
  return `rgb(${c.join(",")})`;
}

function icono(nombre, color) {
  const g = G[nombre];
  const glifo = g.length <= 2
    ? `<text x="256" y="350" text-anchor="middle" font-size="300" fill="#fff" font-family="Segoe UI Symbol">${g}</text>`
    : `<g transform="translate(136 136) scale(10)" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${g}</g>`;
  // La hoja amarilla con puntos fucsia, como las de las bases, asomándose en la esquina.
  return `<!doctype html><html><head><style>*{margin:0}body{width:512px;height:512px;background:transparent}</style></head><body>
  <svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
   <defs>
    <linearGradient id="f" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="${oscuro(color, 0.72)}"/></linearGradient>
    <clipPath id="c"><rect width="512" height="512" rx="128"/></clipPath>
   </defs>
   <g clip-path="url(#c)">
    <rect width="512" height="512" fill="url(#f)"/>
    <g transform="translate(470 470) rotate(-40)">
      <ellipse rx="70" ry="150" fill="#f5b000"/>
      <path d="M0 -140V140" stroke="#7a2e0e" stroke-width="6"/>
      <circle cx="-30" cy="-80" r="9" fill="#d01c58"/><circle cx="30" cy="-40" r="9" fill="#d01c58"/><circle cx="-30" cy="0" r="9" fill="#d01c58"/>
    </g>
    
    ${glifo}
   </g>
  </svg></body></html>`;
}

async function ver(p, html) {
  fs.writeFileSync(S + "/pagina.html", html);
  await p.goto(url(S + "/pagina.html"), { waitUntil: "load" });
}
(async () => {
  const nav = await chromium.launch({ channel: "msedge" });
  const p = await nav.newPage({ viewport: { width: 1440, height: 3200 } });
  const hojasT = { arriba: url(S + "/hojas-arriba.png"), abajo: url(S + "/hojas-abajo.png") };
  const hojasB = { arriba: url(REPO + "/img/metropolitano-2026/hojas-arriba.jpg"), abajo: url(REPO + "/img/metropolitano-2026/hojas-abajo.jpg") };
  const logoB = url(REPO + "/img/metropolitano-2026/logo-blanco.png");
  const logoC = url(REPO + "/img/metropolitano-2026/logo.png");
  const grad = (c) => `linear-gradient(180deg, ${c} 0%, ${oscuro(c, 0.55)} 100%)`;
  const fondos = [
    ["01-inicio-marino.png", { fondo: grad(NAVY), logo: logoB, logoY: 560, logoW: 760, hojas: hojasT }],
    ["02-bloqueo-marino.png", { fondo: grad(NAVY), logo: logoB, texto: true, logoY: 1500, hojas: hojasT }],
    ["03-claro-blanco.png", { fondo: "#fff", logo: logoC, texto: true, logoY: 1350, hojas: hojasB, claro: true }],
    ["04-torneo-A-azul.png", { logoW: 760, fondo: grad(COLORES.A), logo: logoB, logoY: 560, hojas: hojasT }],
    ["05-torneo-B-verde.png", { logoW: 760, fondo: grad(COLORES.B), logo: logoB, logoY: 560, hojas: hojasT }],
    ["06-torneo-U14-fucsia.png", { logoW: 760, fondo: grad(COLORES.U14), logo: logoB, logoY: 560, hojas: hojasT }],
    ["07-blitz-azul.png", { logoW: 760, fondo: grad(COLORES.Blitz), logo: logoB, logoY: 560, hojas: hojasT }],
  ];
  for (const [n, o] of fondos) {
    await ver(p, fondo(o));
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: OUT + "/fondos/" + n });
  }
  await p.setViewportSize({ width: 512, height: 512 });
  for (const [n, c] of ICONOS) {
    await ver(p, icono(n, COLORES[c]));
    await p.screenshot({ path: OUT + "/iconos/" + n + ".png", omitBackground: true });
  }
  // Hoja de muestra de todos los íconos sobre el fondo, para revisar de un vistazo.
  await p.setViewportSize({ width: 1440, height: 3200 });
  const celdas = ICONOS.map(([n]) => `<div><img src="${url(OUT + "/iconos/" + n + ".png")}"><span>${n}</span></div>`).join("");
  await ver(p, `<!doctype html><style>${fuente}body{margin:0;width:1440px;height:3200px;background:url('${url(OUT + "/fondos/01-inicio-marino.png")}');font-family:Q}
   .g{position:absolute;top:1020px;left:90px;right:90px;display:grid;grid-template-columns:repeat(5,1fr);gap:34px 20px}
   .g div{text-align:center}.g img{width:190px}.g span{display:block;color:#fff;font-size:34px;margin-top:8px}</style><div class="g">${celdas}</div>`);
  await p.screenshot({ path: OUT + "/vista-previa-inicio.png" });
  await nav.close();
  console.log("listo");
})();
