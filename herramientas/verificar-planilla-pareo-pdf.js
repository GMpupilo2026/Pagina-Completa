/* La planilla para imprimir (herramientas/planilla-pareo-pdf.js) se lee bien con «📷 Planilla».
 *
 * No hay Google Vision acá: se abre la planilla en el navegador, se mide dónde quedó de verdad
 * cada número impreso y cada casilla, y se arman las «palabras» que devolvería Vision (el número
 * con su caja, y una jugada escrita en cada casilla). Eso pasa por
 * PlanillaReconstruir.hojasDeLaFoto(), el mismo código que lee las fotos, y cada jugada tiene que
 * caer en SU casilla:
 *   - escrita al centro de la casilla (lo que pide la planilla);
 *   - escrita pegada al borde izquierdo de la casilla de las Negras, o al derecho de la de las
 *     Blancas (lo peor que se hace a mano): la raya entre Blancas y Negras tiene que caer donde el
 *     lector parte las dos;
 *   - con las DOS planillas en una sola foto, una al lado de la otra, y un poco torcidas;
 *   - y que de las 60 jugadas salga la partida entera con reconstruir().
 * Además: el PDF está en la raíz y la planilla lleva la marca de agua.
 *     node herramientas/verificar-todo.js planilla-pareo-pdf */
"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const { Chess } = require("chess.js");
const R = require("../js/planilla-reconstruir.js");
const { html } = require("./planilla-pareo-pdf.js");

let pruebas = 0, fallos = 0;
function ok(nombre, cond, detalle) {
  pruebas++;
  if (cond) console.log("  ✓ " + nombre);
  else { fallos++; console.log("  ✗ " + nombre + (detalle ? " → " + detalle : "")); }
}

// Una partida de verdad de 60 jugadas (la de la planilla del Centroamericano, alargada con jugadas legales).
function partida(n) {
  const g = new Chess();
  const base = "f4 Nf6 Nf3 d5 e3 c5 b3 Nc6 Bb5 Bd7 Bb2 Qb6 Bxc6 Bxc6 O-O g6 a4 Bg7 Qe2 O-O Ne5 Rad8 d3 Qc7 Nxc6 Qxc6 Nd2 Rfe8 Rad1 a6 g4 b5 axb5 axb5 Qf3 Qd7 h3 Ra8 g5 Nh5 Bxg7 Nxg7 c4 Red8 Nb1 bxc4 dxc4 d4 Nc3 Rab8 Nb5 Nf5 Rfe1 d3 Rd2".split(" ");
  base.forEach((m) => g.move(m));
  // se completa con la primera jugada legal que no sea captura ni jaque, para que la partida siga larga
  while (g.history().length < n) {
    const ms = g.moves({ verbose: true });
    const m = ms.find((x) => !x.captured && !/[+#]/.test(x.san)) || ms[0];
    if (!m) break;
    g.move(m.san);
  }
  return g.history();
}
const ES = { K: "R", Q: "D", R: "T", B: "A", N: "C" };
const enEspanol = (s) => s.replace(/^[KQRBN]/, (p) => ES[p]).replace(/=([QRBN])/, (m, p) => "=" + ES[p]).replace(/O/g, "0");

(async () => {
  const navegador = await chromium.launch();
  const pagina = await navegador.newPage({ viewport: { width: 816, height: 1056 }, deviceScaleFactor: 2 });
  // Mide cada planilla de la página (una, o dos en la hoja de dos por hoja), en px de la página.
  async function medir(contenido, ancho, alto) {
    await pagina.setViewportSize({ width: ancho, height: alto });
    await pagina.setContent(contenido, { waitUntil: "load" });
    return pagina.evaluate(() => [...document.querySelectorAll(".hoja")].map((hoja) => {
    const caja = (el) => { const r = el.getBoundingClientRect(); return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }; };
    const n = [...hoja.querySelectorAll("[data-n]")].map((el) => {
      // la caja del número es la del texto, no la de la casilla
      const rango = document.createRange(); rango.selectNodeContents(el);
      const r = rango.getBoundingClientRect();
      return { n: +el.dataset.n, caja: { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom } };
    });
    const c = {};
    hoja.querySelectorAll("[data-celda]").forEach((el) => { c[el.dataset.celda] = caja(el); });
    // el logo: el dibujo de la marca de agua como máscara, pintado del azul de la marca
    const marca = hoja.querySelector(".marca");
    const est = marca ? getComputedStyle(marca) : null;
    const pie = hoja.querySelector(".pie").getBoundingClientRect(), r = hoja.getBoundingClientRect();
    return { n, c, marca: marca ? { mascara: (est.webkitMaskImage || est.maskImage || "").slice(0, 30), color: est.backgroundColor, opacidad: est.opacity, visible: marca.checkVisibility(), abajo: marca.getBoundingClientRect().bottom } : null, ancho: r.width, primeraCasilla: hoja.querySelector("table.bloque").getBoundingClientRect().top, cabe: pie.bottom <= r.bottom && hoja.scrollHeight <= hoja.clientHeight + 1 };
    }));
  }
  const [medida] = await medir(html(), 816, 1056);
  const medias = await medir(html({ dosPorHoja: true }), 1056, 816);
  const [carta40] = await medir(html({ jugadas: 40 }), 816, 1056);
  const medias40 = await medir(html({ dosPorHoja: true, jugadas: 40 }), 1056, 816);
  await navegador.close();

  const jugadas = partida(120);
  const ESCALA = 3; // px de la foto por px de la página (una foto de unos 2400 px de ancho)

  /* Las palabras de una planilla: los 60 números y una jugada por casilla. `donde` dice en qué parte
     de la casilla se escribe; dx/inclinacion mueven y tuercen la hoja en la foto. */
  function palabras({ donde = "centro", dx = 0, inclinacion = 0, de = medida } = {}) {
    const medida = de;
    const p = (x, y) => ({ x: (x + dx + y * inclinacion) * ESCALA, y: (y - x * inclinacion) * ESCALA });
    const w = (text, b) => {
      const a = p(b.x0, b.y0), z = p(b.x1, b.y1);
      return { text, bbox: { x0: Math.round(a.x), y0: Math.round(a.y), x1: Math.round(z.x), y1: Math.round(z.y) } };
    };
    const out = medida.n.map((x) => w(String(x.n), x.caja));
    jugadas.forEach((san, i) => {
      const fila = Math.floor(i / 2) + 1, negras = i % 2 === 1;
      const c = medida.c[fila + (negras ? "n" : "b")];
      if (!c) return;
      const texto = enEspanol(san);
      const largo = Math.min(c.x1 - c.x0 - 4, texto.length * 13); // ~13 px (3,4 mm) por letra a mano
      let x0 = (c.x0 + c.x1) / 2 - largo / 2;
      if (donde === "borde") x0 = negras ? c.x0 + 2 : c.x1 - 2 - largo;
      out.push(w(texto, { x0, x1: x0 + largo, y0: c.y0 + (c.y1 - c.y0) * 0.2, y1: c.y1 - (c.y1 - c.y0) * 0.2 }));
    });
    return out;
  }
  const esperado = jugadas.slice(0, 120).map(enEspanol);
  const comparar = (hoja) => esperado.map((s, i) => (hoja[i] === s ? null : `${i}: «${hoja[i] || ""}» en vez de «${s}»`)).filter(Boolean);

  console.log("\n=== La planilla: números, casillas y marca de agua ===");
  ok("los 60 números impresos, en tres bloques de 20", medida.n.length === 60 && medida.n.every((x, i) => x.n === i + 1), String(medida.n.length));
  ok("las 120 casillas (Blancas y Negras de cada renglón), y todo cabe en la hoja", Object.keys(medida.c).length === 120 && medida.cabe, Object.keys(medida.c).length + " " + medida.cabe);
  ok("lleva el logo de Ajedrez Integral a color (el azul de la marca, sin transparencia), en el encabezado y no sobre las casillas",
    medida.marca && medida.marca.visible && medida.marca.mascara.startsWith('url("data:image/png') && medida.marca.color === "rgb(16, 42, 67)" && medida.marca.opacidad === "1" && medida.marca.abajo < medida.primeraCasilla,
    JSON.stringify(medida.marca));

  console.log("\n=== Lo que se escribe, en su casilla ===");
  const una = R.hojasDeLaFoto(palabras());
  ok("una planilla sola: sale por los números (no por filas sueltas)", una.metodo === "numeros" && una.hojas.length === 1, una.metodo + " " + una.hojas.length);
  const malCentro = comparar(una.hojas[0] || []);
  ok("escritas al centro de la casilla, las 120 medias jugadas caen cada una en la suya", !malCentro.length, malCentro.slice(0, 4).join(" · "));
  const borde = R.hojasDeLaFoto(palabras({ donde: "borde" }));
  const malBorde = comparar(borde.hojas[0] || []);
  ok("pegadas a la raya entre Blancas y Negras, tampoco se cruzan de lado", !malBorde.length, malBorde.slice(0, 4).join(" · "));

  console.log("\n=== Las dos planillas en una foto ===");
  const dos = R.hojasDeLaFoto(palabras({ inclinacion: 0.012 }).concat(palabras({ dx: medida.ancho + 30, inclinacion: 0.012 })));
  ok("encuentra las dos planillas", dos.hojas.length === 2, String(dos.hojas.length));
  const malDos = dos.hojas.map(comparar);
  ok("y en las dos, torcidas un poco (0,7°), cada jugada en su casilla", malDos.length === 2 && malDos.every((m) => !m.length), malDos.map((m) => m.slice(0, 3).join(" · ")).join(" | "));

  console.log("\n=== Y la partida entera ===");
  const r = R.reconstruir(Chess, dos.hojas);
  const salio = r.jugadas.map((j) => j.san);
  const hasta = jugadas.findIndex((s, i) => salio[i] !== s);
  ok("reconstruir() saca las 120 medias jugadas exactas", hasta === -1 && salio.length === 120, `hasta ${hasta}, ${salio.length} medias`);

  console.log("\n=== Dos planillas por hoja (media carta, como las de la FCA) ===");
  ok("la hoja acostada trae dos planillas, cada una con sus 60 números, sus 120 casillas y su logo, y todo cabe",
    medias.length === 2 && medias.every((m) => m.n.length === 60 && Object.keys(m.c).length === 120 && m.cabe && m.marca && m.marca.visible),
    JSON.stringify(medias.map((m) => [m.n.length, Object.keys(m.c).length, m.cabe])));
  for (const donde of ["centro", "borde"]) {
    const hoja = R.hojasDeLaFoto(palabras({ de: medias[0], donde }).concat(palabras({ de: medias[1], donde })));
    const mal = hoja.hojas.map(comparar);
    ok(`la foto de la hoja entera da las dos planillas, cada jugada en su casilla (${donde === "centro" ? "al centro" : "pegadas a la raya"})`,
      hoja.hojas.length === 2 && mal.every((m) => !m.length), hoja.hojas.length + " hojas · " + mal.map((m) => m.slice(0, 3).join(" · ")).join(" | "));
  }

  console.log("\n=== La de 40 jugadas (dos bloques de 20, casillas más anchas) ===");
  const ancho = (m) => m.c["1b"].x1 - m.c["1b"].x0;
  ok("trae 40 números y 80 casillas, y todo cabe (una por hoja y dos por hoja)",
    [carta40, ...medias40].every((m) => m.n.length === 40 && Object.keys(m.c).length === 80 && m.cabe && m.marca && m.marca.visible),
    JSON.stringify([carta40, ...medias40].map((m) => [m.n.length, Object.keys(m.c).length, m.cabe])));
  ok("las casillas salen más anchas que en la de 60 (al menos un 40 % más)",
    ancho(carta40) > ancho(medida) * 1.4 && ancho(medias40[0]) > ancho(medias[0]) * 1.4,
    `${ancho(medida).toFixed(0)}→${ancho(carta40).toFixed(0)} px · ${ancho(medias[0]).toFixed(0)}→${ancho(medias40[0]).toFixed(0)} px`);
  const comparar40 = (hoja) => esperado.slice(0, 80).map((s, i) => (hoja[i] === s ? null : `${i}: «${hoja[i] || ""}» en vez de «${s}»`)).filter(Boolean)
    .concat(hoja.slice(80).some(Boolean) ? ["sobra algo después de la 40"] : []);
  for (const donde of ["centro", "borde"]) {
    const una40 = R.hojasDeLaFoto(palabras({ de: carta40, donde }));
    const dos40 = R.hojasDeLaFoto(palabras({ de: medias40[0], donde }).concat(palabras({ de: medias40[1], donde })));
    const mal = [una40, dos40].flatMap((x) => x.hojas.map(comparar40));
    ok(`una por hoja y dos por hoja: cada jugada en su casilla (${donde === "centro" ? "al centro" : "pegadas a la raya"})`,
      una40.hojas.length === 1 && dos40.hojas.length === 2 && mal.every((m) => !m.length),
      `${una40.hojas.length}+${dos40.hojas.length} hojas · ` + mal.map((m) => m.slice(0, 3).join(" · ")).join(" | "));
  }
  const r40 = R.reconstruir(Chess, R.hojasDeLaFoto(palabras({ de: medias40[0] }).concat(palabras({ de: medias40[1] }))).hojas);
  const s40 = r40.jugadas.map((j) => j.san);
  ok("reconstruir() saca las 80 medias jugadas exactas", s40.length === 80 && s40.every((s, i) => s === jugadas[i]), s40.length + " medias");

  console.log("\n=== Los PDF ===");
  for (const [nombre, como] of [["planilla-pareo-integral.pdf", ""], ["planilla-pareo-integral-dos-por-hoja.pdf", " --dos-por-hoja --salida planilla-pareo-integral-dos-por-hoja.pdf"]]) {
    const pdf = path.join(__dirname, "..", nombre);
    ok(`${nombre} está en la raíz (node herramientas/planilla-pareo-pdf.js${como})`, fs.existsSync(pdf) && fs.statSync(pdf).size > 20000, fs.existsSync(pdf) ? fs.statSync(pdf).size + " bytes" : "no está");
  }

  console.log(`\n${pruebas - fallos}/${pruebas} comprobaciones bien.`);
  if (fallos) { console.log(`✗ ${fallos} fallaron.`); process.exit(1); }
  console.log("✓ Todo bien.");
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
