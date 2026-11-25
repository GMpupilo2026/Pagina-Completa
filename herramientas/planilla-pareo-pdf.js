/* ===== La planilla para imprimir, hecha para «📷 Planilla» de Pareo Integral =====
 *
 * Arma planilla-pareo-integral.pdf (una por hoja carta) y planilla-pareo-integral-dos-por-hoja.pdf
 * (dos de media carta en una hoja carta acostada, con una raya para cortar), en la raíz: se
 * descargan desde el sitio.
 * Es una planilla de anotación común, de 60 jugadas, pero dibujada a la medida
 * del lector de planillas (js/planilla-reconstruir.js, hojasDeLaFoto()), que se
 * guía por los números impresos para saber en qué casilla cae cada palabra:
 *
 *   - tres bloques de 20 renglones (1-20, 21-40, 41-60), cada uno con su
 *     columna de números, Blancas y Negras: el lector arma las columnas con
 *     los números y cuenta el bloque por la decena;
 *   - números grandes, en negrita y negro puro, sin nada pegado: son lo que
 *     Vision tiene que leer sí o sí;
 *   - Blancas y Negras del mismo ancho (lo pidió el dueño, 19/11). El lector
 *     parte las dos un poco más a la derecha de la raya (NEGRAS_DESDE, 0,565
 *     del bloque desde el centro del número, medido con las planillas de la
 *     FCA), así que una jugada de las Negras escrita muy pegada a la raya
 *     tiene unos 4 mm de margen; verificar-planilla-pareo-pdf.js lo comprueba
 *     con letra de tamaño normal, al centro y pegada a la raya;
 *   - las rayas en gris claro y los renglones altos: la letra no toca las
 *     rayas y Vision no junta dos renglones;
 *   - el logo de Ajedrez Integral a color (el dibujo de la marca de agua, en el azul de la
 *     marca) en el encabezado, lejos de las casillas.
 *
 * Arriba, el nombre del torneo en grande (en lugar de «Planilla de
 * anotación»: así se gana espacio), categoría, ronda, mesa, fecha y los dos jugadores;
 * abajo, el resultado y las firmas con su espacio. De consejos, solo qué hacer
 * si uno se equivoca. Una planilla por hoja carta.
 *
 *     node herramientas/planilla-pareo-pdf.js
 *     node herramientas/planilla-pareo-pdf.js --dos-por-hoja --salida planilla-pareo-integral-dos-por-hoja.pdf
 *     node herramientas/planilla-pareo-pdf.js --torneo "Nombre del torneo" --salida otra.pdf
 *     node herramientas/planilla-pareo-pdf.js --jugadas 40 …   (dos bloques de 20: casillas más anchas)
 *
 * Sin --torneo, el título es una raya para escribirlo a mano. Con
 * CHROMIUM=/ruta/al/chrome se le puede indicar un Chromium ya instalado.
 * require() de este archivo devuelve { html, MEDIDAS } sin generar nada: lo
 * usa el verificador.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const RAIZ = path.join(__dirname, "..");

function incrustar(relativo) {
  return "data:image/png;base64," + fs.readFileSync(path.join(RAIZ, relativo)).toString("base64");
}

// Medidas en mm. Un bloque: número + Blancas + Negras (las dos del mismo ancho). CARTA es una
// planilla por hoja carta; MEDIA, media carta (dos por hoja carta acostada, como las de la FCA del
// Centroamericano, que el lector ya leyó bien).
const CARTA = { ancho: 215.9, alto: 279.4, pad: [8, 10, 6], numero: 8.3, blancas: 28.5, negras: 28.5, renglon: 9.9,
  letra: { h1: 17, campo: 9.5, aviso: 8.5, th: 8, n: 12, firma: 8.5, creditos: 6.5 }, marca: 26, firmaAlto: 13, campoAlto: 6, gap: 5 };
const MEDIA = { ancho: 139.7, alto: 215.9, pad: [5, 5, 4], numero: 6.3, blancas: 18.5, negras: 18.5, renglon: 7.8,
  letra: { h1: 12, campo: 7.5, aviso: 6.5, th: 6, n: 9.5, firma: 6.5, creditos: 5 }, marca: 17, firmaAlto: 9, campoAlto: 4.6, gap: 3 };
[CARTA, MEDIA].forEach((m) => { m.bloque = m.numero + m.blancas + m.negras; m.bloques = 3; });

/* La de 40 jugadas (lo pidió el dueño el 21/11, para que haya más espacio): dos bloques de 20 en vez
   de tres, que el lector entiende igual (sus bloques son siempre de 20: 1-20, 21-40). Los renglones
   quedan iguales y las casillas mucho más anchas: se reparte el mismo ancho entre dos bloques. */
function conJugadas(m, jugadas) {
  const bloques = jugadas === 40 ? 2 : 3;
  if (bloques === 3) return m;
  const total = m.ancho - 2 * m.pad[1];
  const numero = +(m.numero * 1.2).toFixed(1);
  const casilla = +((total / bloques - numero) / 2).toFixed(2);
  return Object.assign({}, m, { bloques, numero, blancas: casilla, negras: casilla, bloque: numero + 2 * casilla });
}
const MEDIDAS = CARTA;

function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

function bloque(b, m) {
  let filas = "";
  for (let f = 1; f <= 20; f++) {
    const n = b * 20 + f;
    filas += `<tr><td class="n" data-n="${n}">${n}</td><td class="c" data-celda="${n}b"></td><td class="c" data-celda="${n}n"></td></tr>`;
  }
  return `<table class="bloque" data-bloque="${b}">
    <colgroup><col style="width:${m.numero}mm"><col style="width:${m.blancas}mm"><col style="width:${m.negras}mm"></colgroup>
    <thead><tr><th>#</th><th>Blancas</th><th class="neg">Negras</th></tr></thead><tbody>${filas}</tbody></table>`;
}

// Las reglas de una planilla de un tamaño, todas debajo de su clase (.carta o .media).
function estilo(c, m) {
  const L = m.letra;
  return `
  .${c} { width: ${m.ancho}mm; height: ${m.alto}mm; padding: ${m.pad[0]}mm ${m.pad[1]}mm ${m.pad[2]}mm; position: relative; overflow: hidden; }
  .${c} .marca { position: absolute; top: ${m.pad[0] - 3}mm; right: ${m.pad[1]}mm; width: ${m.marca}mm; height: ${(m.marca * 564 / 760).toFixed(2)}mm; }
  .${c} .cabeza { margin-right: ${m.marca + 4}mm; }
  .${c} h1 { margin: 0 0 ${m.gap * 0.6}mm; font-size: ${L.h1}pt; line-height: 1.15; min-height: ${L.h1 * 0.45}mm; }
  .${c} h1.a-mano { display: flex; align-items: flex-end; gap: 2mm; }
  .${c} h1.a-mano i { flex: 1; border-bottom: .3mm solid #555; height: ${L.h1 * 0.45}mm; }
  .${c} .fila { display: flex; gap: ${m.gap}mm; margin-bottom: ${m.gap * 0.5}mm; }
  .${c} .campo { display: flex; align-items: flex-end; gap: 1.5mm; font-size: ${L.campo}pt; font-weight: 600; white-space: nowrap; }
  .${c} .campo i { flex: 1; border-bottom: .3mm solid #555; height: ${m.campoAlto}mm; }
  .${c} .aviso { margin: 0 0 ${m.gap * 0.4}mm; font-size: ${L.aviso}pt; color: #222; }
  .${c} .bloques { display: flex; width: ${(m.bloque * m.bloques).toFixed(1)}mm; }
  .${c} table.bloque { border-collapse: collapse; table-layout: fixed; width: ${m.bloque}mm; }
  .${c} th { height: ${L.th * 0.68}mm; font-size: ${L.th}pt; text-transform: uppercase; letter-spacing: .05em; background: #e9e9e9; border: .25mm solid #9a9a9a; padding: 0; }
  .${c} th.neg { background: #333; color: #fff; }
  .${c} td { height: ${m.renglon}mm; border: .25mm solid #b4b4b4; padding: 0; }
  .${c} td.n { text-align: center; font-weight: 700; font-size: ${L.n}pt; color: #000; background: #fff; }
  .${c} .pie { display: flex; justify-content: space-between; align-items: flex-end; margin-top: ${m.gap * 0.6}mm; font-size: ${L.campo}pt; }
  .${c} .resultado label { margin-right: ${m.gap * 0.7}mm; font-weight: 600; }
  .${c} .resultado .caja { display: inline-block; width: ${L.campo * 0.5}mm; height: ${L.campo * 0.5}mm; border: .3mm solid #333; vertical-align: -1mm; margin-right: 1mm; }
  .${c} .firma { width: ${m.ancho * 0.27}mm; text-align: center; font-size: ${L.firma}pt; }
  .${c} .firma i { display: block; height: ${m.firmaAlto}mm; border-bottom: .3mm solid #555; margin-bottom: .8mm; }
  .${c} .creditos { position: absolute; bottom: ${m.pad[2] * 0.45}mm; left: ${m.pad[1]}mm; right: ${m.pad[1]}mm; font-size: ${L.creditos}pt; color: #777; text-align: center; }`;
}

function planilla(c, m, torneo, marca) {
  const campo = (etq, ancho) => `<div class="campo" style="flex:${ancho}"><span>${esc(etq)}</span><i></i></div>`;
  const titulo = torneo ? `<h1>${esc(torneo)}</h1>` : `<h1 class="a-mano"><span>Torneo:</span><i></i></h1>`;
  return `<div class="hoja ${c}">
  <div class="marca" role="img" aria-label="Ajedrez Integral"></div>
  <div class="cabeza">
    ${titulo}
    <div class="fila">${campo("Categoría:", 1.5)}${campo("Ronda:", 1)}${campo("Mesa:", 1)}${campo("Fecha:", 1.4)}</div>
    <div class="fila">${campo("Blancas:", 1)}</div>
    <div class="fila">${campo("Negras:", 1)}</div>
  </div>
  <p class="aviso">Si te equivocas, tacha con una raya y escribe la jugada buena al lado, dentro de la misma casilla.</p>
  <div class="bloques">${Array.from({ length: m.bloques }, (_, b) => bloque(b, m)).join("")}</div>
  <div class="pie">
    <div class="resultado"><label><span class="caja"></span>1-0</label><label><span class="caja"></span>½-½</label><label><span class="caja"></span>0-1</label></div>
    <div class="firma"><i></i>Firma de las Blancas</div>
    <div class="firma"><i></i>Firma de las Negras</div>
  </div>
  <div class="creditos">ajedrez-integral.com · Pareo Integral</div>
</div>`;
}

/* opciones: { torneo, dosPorHoja }. Con dosPorHoja, la hoja carta va acostada con dos planillas de
   media carta y una raya punteada en el medio para cortar. */
function html(opciones) {
  const o = opciones || {};
  const torneo = String(o.torneo || "").trim();
  const marca = incrustar(require("./lib/marca-agua").MARCA_AGUA);
  const jugadas = o.jugadas === 40 ? 40 : 60;
  const m = conJugadas(o.dosPorHoja ? MEDIA : CARTA, jugadas);
  const c = o.dosPorHoja ? "media" : "carta";
  const cuerpo = o.dosPorHoja
    ? `<div class="pliego">${planilla(c, m, torneo, marca)}${planilla(c, m, torneo, marca)}<div class="corte" aria-hidden="true"></div></div>`
    : planilla(c, m, torneo, marca);
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Planilla — ${esc(torneo || "Pareo Integral")}</title>
<style>
  @page { size: ${o.dosPorHoja ? "Letter landscape" : "Letter"}; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: #fff; color: #111; font-family: "Helvetica Neue", Arial, sans-serif; }
  .pliego { display: flex; width: 279.4mm; height: 215.9mm; position: relative; }
  /* El logo a color (lo pidió el dueño, 21/11): el dibujo de la marca de agua de Ajedrez Integral
     (el caballo, el peón y el nombre, sin el de Oscar) como máscara, pintado del azul de la marca
     del sitio (#102a43, el theme-color), sin transparencia. */
  .marca { background-color: #102a43; -webkit-mask: url("${marca}") center / contain no-repeat; mask: url("${marca}") center / contain no-repeat; }
  .corte { position: absolute; top: 3mm; bottom: 3mm; left: 139.7mm; border-left: .3mm dashed #999; }${estilo(c, m)}
</style></head><body>${cuerpo}</body></html>`;
}

module.exports = { html, MEDIDAS, CARTA, MEDIA };

if (require.main === module) {
  const arg = (nombre) => { const i = process.argv.indexOf(nombre); return i > 0 ? process.argv[i + 1] : undefined; };
  const destino = path.resolve(RAIZ, arg("--salida") || "planilla-pareo-integral.pdf");
  (async () => {
    const { chromium } = require("playwright");
    const navegador = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
    const pagina = await navegador.newPage();
    const dosPorHoja = process.argv.includes("--dos-por-hoja");
    const jugadas = Number(arg("--jugadas")) === 40 ? 40 : 60;
    await pagina.setContent(html({ torneo: arg("--torneo"), dosPorHoja, jugadas }), { waitUntil: "load" });
    await pagina.pdf({ path: destino, format: "Letter", landscape: dosPorHoja, printBackground: true, margin: { top: 0, bottom: 0, left: 0, right: 0 } });
    await navegador.close();
    console.log("listo:", path.relative(RAIZ, destino));
  })().catch((e) => { console.error(e); process.exit(1); });
}

/*! rev bfb5bbb0d2d82f9f */
