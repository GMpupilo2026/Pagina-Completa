/* Comprueba oscar-angulo-seminarios.html, la trayectoria de seminarios y
 * cursos de Oscar Angulo:
 *   - cada seminario dice su fecha, su nombre y de dónde sale («Fuente: …»);
 *   - las fuentes con enlace van a FIDE por https y abren en otra pestaña
 *     con rel="noopener noreferrer";
 *   - ninguna fuente enlaza a Google Drive: los certificados son de Oscar y
 *     se nombran, no se publican;
 *   - el resumen de arriba cuenta lo mismo que la lista;
 *   - la página está en el sitemap y «Sobre Oscar» la enlaza.
 * Ver «La trayectoria de seminarios» en docs/decisiones/juegos-y-torneos.md.
 *
 *     node herramientas/verificar-oscar-angulo-seminarios.js
 */
"use strict";
const fs = require("fs");
const path = require("path");

const RAIZ = path.join(__dirname, "..");
const leer = (r) => fs.readFileSync(path.join(RAIZ, r), "utf8");

let fallos = 0;
function mal(msg) { console.log("  ✗ " + msg); fallos++; }

const html = leer("oscar-angulo-seminarios.html");
const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));

const seccion = (id) => {
  const i = main.indexOf('aria-labelledby="' + id + '"');
  if (i < 0) { mal("falta la sección " + id); return ""; }
  return main.slice(i, main.indexOf("</section>", i));
};
const items = (s) => s.split(/<li\b/).slice(1);

const lector = items(seccion("se-lector-t"));
const formacion = items(seccion("se-formacion-t"));
if (!lector.length) mal("no hay ningún seminario como lector");

[...lector, ...formacion].forEach((li, n) => {
  const nombre = (li.match(/<h3[^>]*>([^<]+)<\/h3>/) || [])[1] || "seminario #" + (n + 1);
  if (!/<p class="[^"]*text-accent-700[^"]*">[^<]+<\/p>/.test(li)) mal(nombre + ": sin fecha");
  if (!/>Fuente: /.test(li)) mal(nombre + ": no dice de dónde sale («Fuente: …»)");
});

for (const a of main.matchAll(/<a\b[^>]*href="(https?:[^"]+)"[^>]*>/g)) {
  const [etiqueta, url] = a;
  if (/drive\.google|docs\.google/.test(url)) mal("enlaza a Google Drive: " + url);
  if (!/^https:\/\//.test(url)) mal("enlace sin https: " + url);
  if (!/target="_blank"/.test(etiqueta) || !/rel="noopener noreferrer"/.test(etiqueta)) mal("enlace externo sin target=_blank y rel=noopener noreferrer: " + url);
}

/* El resumen dice cuántos: «Un seminario como lector y seis seminarios y
   cursos de formación». Los títulos y certificaciones (los que empiezan con
   «Título de» o «Entrenador Categoría») no cuentan como seminarios. */
const NUM = { un: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 };
const resumen = main.match(/(\w+) seminarios? como lector y (\w+) seminarios y cursos de formación/i);
if (!resumen) mal("el resumen ya no dice cuántos seminarios hay");
else {
  const cursos = formacion.filter((li) => !/<h3[^>]*>(Título de|Entrenador Categoría)/.test(li)).length;
  if (NUM[resumen[1].toLowerCase()] !== lector.length) mal("el resumen dice " + resumen[1] + " como lector y la lista tiene " + lector.length);
  if (NUM[resumen[2].toLowerCase()] !== cursos) mal("el resumen dice " + resumen[2] + " de formación y la lista tiene " + cursos);
}

if (!/<loc>https:\/\/ajedrez-integral\.com\/oscar-angulo-seminarios<\/loc>/.test(leer("sitemap.xml"))) mal("no está en sitemap.xml");
if (!/href="oscar-angulo-seminarios\.html"/.test(leer("sobre-oscar.html"))) mal("«Sobre Oscar» no la enlaza");
if (!/<link rel="canonical" href="https:\/\/ajedrez-integral\.com\/oscar-angulo-seminarios">/.test(html)) mal("la dirección canónica no es la de la página");

if (fallos) { console.log("\n✗ " + fallos + " problema(s) en la trayectoria de seminarios"); process.exit(1); }
console.log("✓ trayectoria de seminarios: " + lector.length + " como lector y " + formacion.length + " de formación, cada uno con su fecha y su fuente");

/*! rev bfb5bbb0d2d82f9f */
