#!/usr/bin/env node
/* Los casos reales del Aula de Arbitraje (js/aula-arbitraje/casos-reales.js),
 * sin navegador ni red.
 *
 * Lo que puede perderse sin dar ningún error, y por eso se mira acá:
 *   - un caso sin fuentes: el caso se ve igual, pero ya no se puede comprobar
 *     que pasó así (y ningún caso se inventa);
 *   - una respuesta sin su artículo, o citando «el reglamento» sin decir de
 *     qué documento del Handbook sale (la misma regla que el examen de
 *     arbitraje: un árbitro no discute de memoria);
 *   - una pregunta que se acierta por el largo de la opción;
 *   - un id de video mal escrito: la página no carga nada y no avisa;
 *   - un id de caso repetido o con caracteres que la dirección #real- no lee.
 *
 * Además mira que aula-arbitraje.html cargue video-embebido.js y el banco
 * antes de su lógica, que tenga la pestaña «Casos reales», que no haya vuelto
 * la página pública casos-arbitraje.html (los casos viven solo en el Aula) y
 * que la CSP siga dejando incrustar youtube-nocookie.com.
 *
 * Ver «Los casos reales, con video» en docs/decisiones/juegos-y-torneos.md.
 *
 *     node herramientas/verificar-aula-casos-reales.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const RAIZ = path.join(__dirname, "..");
const leer = (r) => fs.readFileSync(path.join(RAIZ, r), "utf8");

let fallos = 0;
function mal(donde, msg) { console.log("  ✗ " + donde + ": " + msg); fallos++; }

const ctx = { window: {} };
vm.runInNewContext(leer("js/aula-arbitraje/casos-reales.js"), ctx);
const CASOS = ctx.window.AULA_CASOS_REALES;

if (!Array.isArray(CASOS) || CASOS.length < 3) {
  console.log("  ✗ el banco no trae window.AULA_CASOS_REALES con al menos tres casos");
  process.exit(1);
}

const texto = (v) => typeof v === "string" && v.trim().length > 0;
const ids = new Set();
const FUENTE_OK = /Handbook|\(ARB\)|\(ACC\)|no está en el Handbook|[Rr]eglamento del torneo/;

CASOS.forEach((c, n) => {
  const id = (c && c.id) || "caso #" + (n + 1);
  if (!/^[a-z0-9-]+$/.test(c.id || "")) mal(id, "el id solo puede llevar minúsculas, números y guiones (la dirección #real- lo lee así)");
  if (ids.has(c.id)) mal(id, "id repetido");
  ids.add(c.id);

  for (const campo of ["titulo", "tema", "partida", "torneo", "fecha", "resumen"]) {
    if (!texto(c[campo])) mal(id, "le falta `" + campo + "`");
  }
  for (const campo of ["hechos", "desenlace"]) {
    if (!Array.isArray(c[campo]) || !c[campo].length || !c[campo].every(texto)) mal(id, "`" + campo + "` tiene que ser una lista de párrafos");
  }

  if (!Array.isArray(c.fuentes) || !c.fuentes.length) mal(id, "no tiene fuentes: un caso real sin fuentes no se puede comprobar");
  else c.fuentes.forEach((f, k) => {
    if (!f || !texto(f.texto) || !/^https:\/\/[^\s"<>]+$/.test(f.url || "")) mal(id, "la fuente " + (k + 1) + " necesita `texto` y una `url` https");
  });

  if (c.video) {
    if (!/^[A-Za-z0-9_-]{11}$/.test(c.video.id || "")) mal(id, "el id del video de YouTube no tiene la forma de un id (11 caracteres)");
    if (!texto(c.video.titulo) || !texto(c.video.canal)) mal(id, "el video necesita su `titulo` y su `canal` (se dice de quién es)");
    if (c.video.inicio != null && !(Number.isInteger(c.video.inicio) && c.video.inicio >= 0)) mal(id, "`video.inicio` va en segundos enteros");
  }
  if (c.videoEnlace) {
    if (!/^https:\/\/[^\s"<>]+$/.test(c.videoEnlace.url || "") || !texto(c.videoEnlace.sitio) || !texto(c.videoEnlace.texto)) mal(id, "`videoEnlace` necesita url https, sitio y texto");
  }

  if (!Array.isArray(c.pasos) || c.pasos.length !== 3) { mal(id, "tiene que traer tres preguntas: qué compruebas, qué decides, qué haces después"); return; }
  c.pasos.forEach((p, k) => {
    const donde = id + " / pregunta " + (k + 1);
    if (!texto(p.pregunta)) mal(donde, "sin enunciado");
    if (!Array.isArray(p.opciones) || p.opciones.length !== 4 || !p.opciones.every(texto)) { mal(donde, "tiene que traer cuatro opciones"); return; }
    if (new Set(p.opciones.map((o) => o.trim())).size !== 4) mal(donde, "hay opciones repetidas");
    if (!Number.isInteger(p.correcta) || p.correcta < 0 || p.correcta > 3) mal(donde, "`correcta` va de 0 a 3");
    if (!texto(p.explicacion)) mal(donde, "sin explicación");
    if (!texto(p.fuente)) mal(donde, "no cita de dónde sale la respuesta en `fuente`");
    else if (!FUENTE_OK.test(p.fuente)) mal(donde, "la fuente no dice de qué documento sale (Handbook con su código, o el reglamento del torneo): \"" + p.fuente + "\"");
    /* Ninguna opción puede delatarse por el largo (la regla del examen de
       arbitraje, un poco más holgada porque acá las opciones son frases
       enteras). */
    const largos = p.opciones.map((o) => o.length);
    const falsaMasLarga = Math.max.apply(null, largos.filter((_, j) => j !== p.correcta));
    if (largos[p.correcta] - falsaMasLarga >= 15) mal(donde, "la correcta es " + (largos[p.correcta] - falsaMasLarga) + " caracteres más larga que cualquier otra: se acierta por el largo");
  });
});

/* La página del Aula. */
const html = leer("aula-arbitraje.html");
const pos = (src) => html.indexOf('<script src="' + src + '"></script>');
for (const src of ["js/video-embebido.js", "js/aula-arbitraje/casos-reales.js", "js/aula-arbitraje-pagina.js"]) {
  if (pos(src) < 0) mal("aula-arbitraje.html", "no carga " + src);
}
if (pos("js/aula-arbitraje/casos-reales.js") > pos("js/aula-arbitraje-pagina.js") || pos("js/video-embebido.js") > pos("js/aula-arbitraje-pagina.js")) {
  mal("aula-arbitraje.html", "el banco y video-embebido.js tienen que cargarse antes que la lógica del Aula");
}
if (!/<a href="#reales" data-aula-tab="reales">Casos reales<\/a>/.test(html)) mal("aula-arbitraje.html", "falta la pestaña «Casos reales»");
if (fs.existsSync(path.join(RAIZ, "casos-arbitraje.html"))) mal("casos-arbitraje.html", "volvió la página pública: los casos reales viven solo en el Aula, con licencia");
const csp = (leer("_headers").match(/Content-Security-Policy:[^\n]*/) || [""])[0];
if (!/frame-src[^;]*https:\/\/www\.youtube-nocookie\.com/.test(csp)) mal("_headers", "la CSP ya no deja incrustar youtube-nocookie.com: los videos no cargarían");

if (fallos) { console.log("\n❌ " + fallos + " problema(s) en los casos reales del Aula"); process.exit(1); }
console.log("✓ " + CASOS.length + " casos reales en el Aula, cada uno con sus fuentes, tres preguntas citadas y la página en orden");

/*! rev bfb5bbb0d2d82f9f */
