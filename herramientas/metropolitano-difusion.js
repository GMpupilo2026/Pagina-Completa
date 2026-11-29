/* Genera lo que se reparte para invitar al Metropolitano 2026, con la cara de
 * su página (las hojas y el logo de las bases, su azul marino):
 *
 *   img/metropolitano-2026/historia.jpg
 *       1080 × 1920: la historia de Instagram y el estado de WhatsApp.
 *   img/metropolitano-2026/publicacion.jpg
 *       1080 × 1350: la publicación de Instagram y de Facebook (4:5, la que
 *       más ocupa en el muro sin recortarse).
 *   documentos/metropolitano-2026/afiche-metropolitano-2026.pdf
 *       El afiche tamaño carta para pegar en los clubes, los colegios y los
 *       torneos de diciembre, con el código QR a la página.
 *
 * Los tres llevan el QR (que se puede escanear desde otra pantalla) y la
 * marca de agua de Ajedrez Integral (herramientas/lib/marca-agua.js), como
 * todo documento que sale del sitio. Los precios, los premios y las fechas
 * salen de js/metropolitano-reglas.js, la misma copia que usan la página y la
 * inscripción: si la FCA cambia una cifra, se cambia ahí y se vuelve a correr
 * este script. Nada dice «quedan N días»: lo impreso no se puede corregir.
 *
 * Los usa la ficha «Comparte el torneo» (js/metropolitano-compartir.js). Ver
 * «Comparte el torneo» en docs/decisiones/cuentas-y-formularios.md.
 *
 * No se editan a mano: se vuelven a generar con este script.
 *
 * Uso:  node herramientas/metropolitano-difusion.js
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");
const R = require("../js/metropolitano-reglas.js");
const MARCA = require("./lib/marca-agua").MARCA_AGUA;

const RAIZ = path.join(__dirname, "..");
const URL_PAGINA = "https://ajedrez-integral.com/metropolitano-2026";
const URL_CORTA = "ajedrez-integral.com/metropolitano-2026";
const HISTORIA = path.join(RAIZ, "img/metropolitano-2026/historia.jpg");
const PUBLICACION = path.join(RAIZ, "img/metropolitano-2026/publicacion.jpg");
const AFICHE = path.join(RAIZ, "documentos/metropolitano-2026/afiche-metropolitano-2026.pdf");

/* ===================== Los datos, de las reglas ===================== */
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
// «2026-12-16» → «16 de diciembre» (un día de calendario: se lee como texto).
const dia = (iso) => { const [, m, d] = iso.split("-").map(Number); return d + " de " + MESES[m - 1]; };
const PREMIOS_TOTAL = Object.values(R.PREMIOS).flat().reduce((s, p) => s + p[1], 0);
const usd = (n) => "$" + n.toLocaleString("es-CR");
const CATEGORIAS = Object.entries(R.TORNEOS).map(([k, T]) => ({
  k, nombre: k === "BLITZ" ? "Blitz" : T.corto, color: T.color, precio: usd(T.usd), ritmo: T.ritmo,
  quien: { A: "1900+ de Elo FIDE", B: "menos de 1900 o sin Elo", U14: "nacidos desde " + R.NACIDOS_U14_DESDE, BLITZ: "abierto · 30 de diciembre" }[k],
  primero: R.PREMIOS[k][0][1],
}));
const TITULADOS = R.TITULOS_GRATIS.join(", ").replace(/, ([^,]+)$/, " y $1");
// El plazo, sin «quedan N días» (lo impreso no se corrige): el 16 todavía es precio regular.
const diaSiguiente = Number(R.CIERRE_REGULAR.slice(8)) + 1;
const PLAZO = "Precio regular hasta el " + dia(R.CIERRE_REGULAR) + ". Del " + diaSiguiente + " al " + dia(R.CIERRE_CLASICOS)
  + ", " + Math.round(R.RECARGO * 100) + " % más en los clásicos.";

// El QR, con la misma librería del sitio (js/vendor/qrcode.js) y su margen blanco de 4 módulos.
function qrSvg(texto) {
  const q = require(path.join(RAIZ, "js/vendor/qrcode.js"))(0, "M");
  q.addData(texto);
  q.make();
  const n = q.getModuleCount(), borde = 4, lado = n + borde * 2;
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += "M" + (x + borde) + " " + (y + borde) + "h1v1h-1z";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}" shape-rendering="crispEdges"><rect width="${lado}" height="${lado}" fill="#fff"/><path d="${d}" fill="#1d134d"/></svg>`;
}

/* ===================== El diseño ===================== */
const archivo = (rel) => "file://" + path.join(RAIZ, rel);
const MARINO = "#1d134d";
const COMUN = `
  @font-face { font-family: Inter; font-weight: 100 900; src: url('${archivo("fonts/inter-variable-latin.woff2")}') format('woff2'); }
  @font-face { font-family: Inter; font-weight: 100 900; src: url('${archivo("fonts/inter-variable-latin-ext.woff2")}') format('woff2');
    unicode-range: U+0100-02BA, U+1E00-1EFF; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Inter, sans-serif; color: ${MARINO}; background: #fff; }
  .lienzo { position: relative; overflow: hidden; background: #fff; display: flex; flex-direction: column; align-items: center; text-align: center; }
  .hojas { display: block; width: 100%; object-fit: cover; flex: none; }
  .logo { display: block; height: auto; }
  .numeral { font-weight: 700; letter-spacing: .14em; text-transform: uppercase; }
  .titulo { font-weight: 800; line-height: 1.05; }
  .cuando { font-weight: 700; }
  .cats { display: grid; grid-template-columns: repeat(2, 1fr); width: 100%; }
  .cat { color: #fff; text-align: left; display: flex; flex-direction: column; }
  .cat b { font-weight: 800; line-height: 1; }
  .cat .precio { font-weight: 800; }
  .cat span { font-weight: 600; opacity: .95; }
  .premios { font-weight: 800; }
  .premios em { font-style: normal; color: #b0213c; }
  .gratis { font-weight: 700; }
  .plazo { font-weight: 700; background: #fff3c4; color: #5a3d00; }
  .qr-fila { display: flex; align-items: center; text-align: left; }
  .qr { flex: none; background: #fff; border: 3px solid ${MARINO}; }
  .qr svg { display: block; width: 100%; height: 100%; }
  .qr-texto b { display: block; font-weight: 800; }
  .qr-texto span { display: block; font-weight: 700; white-space: nowrap; }
  .qr-texto i { display: block; font-style: normal; font-weight: 600; opacity: .8; }
  .pie { display: flex; align-items: center; justify-content: center; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; }
  .pie img { width: auto; }
  .marca { position: absolute; opacity: .16; }`;

// Las cuatro categorías, una caja de color cada una (letra blanca: los colores tienen 4,5:1 o más).
const cajas = () => CATEGORIAS.map((c) => `<div class="cat" style="background:${c.color}">
  <b>${c.nombre}</b><span class="precio">${c.precio}</span><span>${c.quien}</span><span>${c.ritmo}</span></div>`).join("");
const qrFila = (titulo) => `<div class="qr-fila"><div class="qr">${qrSvg(URL_PAGINA)}</div>
  <div class="qr-texto"><b>${titulo}</b><span>${URL_CORTA}</span><i lang="en">Scan for English · Français</i></div></div>`;
const pieFca = `<div class="pie"><img src="${archivo("img/fca-logo.png")}" alt="">Federación Costarricense de Ajedrez</div>`;

/* La historia: 1080 × 1920. Lo de arriba y lo de abajo deja libre lo que tapan
   los botones de Instagram (unos 250 px arriba y abajo). */
const HTML_HISTORIA = `<!doctype html><html lang="es"><head><meta charset="utf-8"><style>${COMUN}
  html, body { width: 1080px; height: 1920px; overflow: hidden; }
  .lienzo { width: 1080px; height: 1920px; }
  .hojas.arriba { height: 190px; object-position: top; }
  .hojas.abajo { height: 140px; object-position: bottom; margin-top: auto; }
  .logo { width: 480px; margin-top: 4px; }
  .numeral { font-size: 30px; margin-top: 18px; }
  .titulo { font-size: 74px; margin-top: 6px; }
  .cuando { font-size: 36px; margin-top: 18px; line-height: 1.35; }
  .cats { gap: 20px; padding: 0 70px; margin-top: 30px; }
  .cat { border-radius: 26px; padding: 22px 28px; gap: 6px; }
  .cat b { font-size: 52px; }
  .cat .precio { font-size: 40px; }
  .cat span { font-size: 25px; }
  .premios { font-size: 46px; margin-top: 28px; }
  .gratis { font-size: 30px; margin-top: 12px; }
  .plazo { font-size: 28px; margin: 28px 70px 0; padding: 16px 26px; border-radius: 18px; line-height: 1.3; }
  .qr-fila { gap: 30px; margin-top: 26px; }
  .qr { width: 250px; height: 250px; padding: 6px; border-radius: 20px; }
  .qr-texto b { font-size: 40px; }
  .qr-texto span { font-size: 26px; margin-top: 8px; }
  .qr-texto i { font-size: 24px; margin-top: 10px; }
  .pie { gap: 14px; font-size: 20px; margin-top: 18px; }
  .pie img { height: 54px; }
  .marca { right: 30px; bottom: 26px; width: 150px; }
</style></head><body><div class="lienzo">
  <img class="hojas arriba" src="${archivo("img/metropolitano-2026/hojas-arriba.jpg")}" alt="">
  <img class="logo" src="${archivo("img/metropolitano-2026/logo.png")}" alt="">
  <p class="numeral">XLVII Torneo Internacional</p>
  <h1 class="titulo">Metropolitano 2026</h1>
  <p class="cuando">Del 26 al 30 de diciembre<br>Estadio Nacional · La Sabana</p>
  <div class="cats">${cajas()}</div>
  <p class="premios"><em>${usd(PREMIOS_TOTAL)}</em> en premios</p>
  <p class="gratis">${TITULADOS} juegan gratis</p>
  <p class="plazo">${PLAZO}</p>
  ${qrFila("Inscríbete aquí")}
  ${pieFca}
  <img class="hojas abajo" src="${archivo("img/metropolitano-2026/hojas-abajo.jpg")}" alt="">
  <img class="marca" src="${archivo(MARCA)}" alt="">
</div></body></html>`;

/* La publicación: 1080 × 1350. */
const HTML_PUBLICACION = `<!doctype html><html lang="es"><head><meta charset="utf-8"><style>${COMUN}
  html, body { width: 1080px; height: 1350px; overflow: hidden; }
  .lienzo { width: 1080px; height: 1350px; }
  .hojas.arriba { height: 120px; object-position: top; }
  .hojas.abajo { height: 90px; object-position: bottom; margin-top: auto; }
  .logo { width: 380px; margin-top: 6px; }
  .numeral { font-size: 24px; margin-top: 10px; }
  .titulo { font-size: 60px; margin-top: 2px; }
  .cuando { font-size: 30px; margin-top: 10px; }
  .cats { grid-template-columns: repeat(4, 1fr); gap: 14px; padding: 0 50px; margin-top: 26px; }
  .cat { border-radius: 20px; padding: 16px 16px; gap: 4px; }
  .cat b { font-size: 40px; }
  .cat .precio { font-size: 32px; }
  .cat span { font-size: 19px; }
  .premios { font-size: 40px; margin-top: 24px; }
  .gratis { font-size: 26px; margin-top: 6px; }
  .plazo { font-size: 23px; margin: 18px 60px 0; padding: 12px 20px; border-radius: 14px; }
  .qr-fila { gap: 26px; margin-top: 22px; }
  .qr { width: 210px; height: 210px; padding: 5px; border-radius: 16px; }
  .qr-texto b { font-size: 36px; }
  .qr-texto span { font-size: 24px; margin-top: 6px; }
  .qr-texto i { font-size: 21px; margin-top: 8px; }
  .pie { gap: 12px; font-size: 17px; margin-top: 16px; }
  .pie img { height: 44px; }
  .marca { right: 24px; bottom: 18px; width: 120px; }
</style></head><body><div class="lienzo">
  <img class="hojas arriba" src="${archivo("img/metropolitano-2026/hojas-arriba.jpg")}" alt="">
  <img class="logo" src="${archivo("img/metropolitano-2026/logo.png")}" alt="">
  <p class="numeral">XLVII Torneo Internacional</p>
  <h1 class="titulo">Metropolitano 2026</h1>
  <p class="cuando">Del 26 al 30 de diciembre · Estadio Nacional, La Sabana</p>
  <div class="cats">${cajas()}</div>
  <p class="premios"><em>${usd(PREMIOS_TOTAL)}</em> en premios</p>
  <p class="gratis">${TITULADOS} juegan gratis</p>
  <p class="plazo">${PLAZO}</p>
  ${qrFila("Inscríbete aquí")}
  ${pieFca}
  <img class="hojas abajo" src="${archivo("img/metropolitano-2026/hojas-abajo.jpg")}" alt="">
  <img class="marca" src="${archivo(MARCA)}" alt="">
</div></body></html>`;

/* El afiche: tamaño carta, para imprimir. Lleva además el primer premio de
   cada categoría y el QR grande, que se escanea desde lejos. */
const HTML_AFICHE = `<!doctype html><html lang="es"><head><meta charset="utf-8"><style>${COMUN}
  @page { size: Letter; margin: 0; }
  html, body { width: 215.9mm; height: 279.4mm; }
  .lienzo { width: 215.9mm; height: 279.4mm; }
  .hojas.arriba { height: 26mm; object-position: top; }
  .hojas.abajo { height: 20mm; object-position: bottom; margin-top: auto; }
  .logo { width: 82mm; margin-top: 1mm; }
  .numeral { font-size: 11pt; margin-top: 2mm; }
  .titulo { font-size: 32pt; margin-top: .5mm; }
  .cuando { font-size: 14pt; margin-top: 2mm; }
  .cats { grid-template-columns: repeat(4, 1fr); gap: 3.5mm; padding: 0 14mm; margin-top: 6mm; }
  .cat { border-radius: 4mm; padding: 3.5mm; gap: 1mm; }
  .cat b { font-size: 20pt; }
  .cat .precio { font-size: 15pt; }
  .cat span { font-size: 8.5pt; }
  .premios { font-size: 18pt; margin-top: 5mm; }
  .gratis { font-size: 12pt; margin-top: 1.5mm; }
  .primeros { font-size: 11pt; font-weight: 600; margin-top: 1mm; }
  .plazo { font-size: 11pt; margin: 4mm 18mm 0; padding: 2.5mm 5mm; border-radius: 3mm; }
  .qr-fila { gap: 8mm; margin-top: 6mm; }
  .qr { width: 62mm; height: 62mm; padding: 1.5mm; border-radius: 4mm; border-width: .8mm; }
  .qr-texto b { font-size: 20pt; }
  .qr-texto span { font-size: 11pt; margin-top: 2mm; }
  .qr-texto i { font-size: 10pt; margin-top: 2mm; }
  .qr-texto ul { list-style: none; margin-top: 3mm; font-size: 10.5pt; font-weight: 600; line-height: 1.55; }
  .qr-texto li::before { content: "♟ "; color: #b0213c; }
  .pie { gap: 3mm; font-size: 8pt; margin-top: 5mm; }
  .pie img { height: 12mm; }
  .marca { left: 50%; top: 55%; width: 120mm; transform: translate(-50%, -50%) rotate(-15deg); opacity: .07; }
  .hecho { position: absolute; left: 0; right: 0; bottom: 2.5mm; font-size: 7pt; color: #fff; text-shadow: 0 0 2px ${MARINO}; }
</style></head><body><div class="lienzo">
  <img class="hojas arriba" src="${archivo("img/metropolitano-2026/hojas-arriba.jpg")}" alt="">
  <img class="logo" src="${archivo("img/metropolitano-2026/logo.png")}" alt="">
  <p class="numeral">XLVII Torneo Internacional</p>
  <h1 class="titulo">Metropolitano 2026</h1>
  <p class="cuando">Del sábado 26 al miércoles 30 de diciembre · Estadio Nacional, La Sabana</p>
  <div class="cats">${cajas()}</div>
  <p class="premios"><em>${usd(PREMIOS_TOTAL)}</em> en premios</p>
  <p class="primeros">Primer lugar: ${CATEGORIAS.map((c) => c.nombre + " " + usd(c.primero)).join(" · ")}</p>
  <p class="gratis">${TITULADOS} juegan gratis · ${Math.round(R.DESCUENTO_SENIOR * 100)} % menos para mayores de ${R.EDAD_SENIOR}</p>
  <p class="plazo">${PLAZO}</p>
  <div class="qr-fila"><div class="qr">${qrSvg(URL_PAGINA)}</div>
    <div class="qr-texto"><b>Escanea e inscríbete</b><span>${URL_CORTA}</span>
      <ul><li>Inscripción individual o de todo el club</li><li>Pago por SINPE, transferencia o PayPal</li><li>Calendario, premios y bases</li><li>Hospedaje y alimentación en el Estadio</li></ul>
      <i lang="en">Scan for English · Français</i></div></div>
  ${pieFca}
  <img class="hojas abajo" src="${archivo("img/metropolitano-2026/hojas-abajo.jpg")}" alt="">
  <img class="marca" src="${archivo(MARCA)}" alt="">
  <p class="hecho">Afiche hecho por Ajedrez Integral · ajedrez-integral.com</p>
</div></body></html>`;

(async () => {
  const navegador = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "metro-"));
  // Nada se sale del lienzo: si un texto crece (otra cifra, otro plazo), el script avisa en vez de cortarlo.
  const revisar = async (p, nombre) => {
    const sobra = await p.evaluate(() => { const l = document.querySelector(".lienzo"); return l.scrollHeight - l.clientHeight; });
    if (sobra > 1) throw new Error(nombre + ": el contenido no cabe (sobran " + sobra + " px)");
  };
  try {
    for (const [html, destino, w, h] of [[HTML_HISTORIA, HISTORIA, 1080, 1920], [HTML_PUBLICACION, PUBLICACION, 1080, 1350]]) {
      const p = await navegador.newPage({ viewport: { width: w, height: h } });
      fs.writeFileSync(path.join(tmp, "imagen.html"), html);
      await p.goto("file://" + path.join(tmp, "imagen.html"), { waitUntil: "load" });
      await p.evaluate(() => document.fonts.ready);
      await revisar(p, path.basename(destino));
      await p.screenshot({ path: destino, type: "jpeg", quality: 88 });
      await p.close();
      console.log("✓", path.relative(RAIZ, destino));
    }
    const p = await navegador.newPage();
    fs.writeFileSync(path.join(tmp, "afiche.html"), HTML_AFICHE);
    await p.goto("file://" + path.join(tmp, "afiche.html"), { waitUntil: "load" });
    await p.evaluate(() => document.fonts.ready);
    await p.emulateMedia({ media: "print" });
    await revisar(p, "afiche");
    fs.mkdirSync(path.dirname(AFICHE), { recursive: true });
    await p.pdf({ path: AFICHE, format: "Letter", printBackground: true, margin: { top: 0, bottom: 0, left: 0, right: 0 } });
    console.log("✓", path.relative(RAIZ, AFICHE));
  } finally {
    await navegador.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
