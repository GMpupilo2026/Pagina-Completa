#!/usr/bin/env node
/* Comprueba la ayuda de la Academia (ayuda.html y js/ayuda.js).
 *
 * Lo que se rompe acá no da ningún error: la página se ve igual.
 *  - Una parte de un rol que se pierde, o un tema que falta en ella (las
 *    familias preguntan por cobros y la parte de familia no los cuenta).
 *  - Un enlace «Más detalle en la guía» que apunta al capítulo de al lado:
 *    reordenar herramientas/guia/contenido.json corre los números, y el
 *    enlace se sigue viendo perfecto. Lo escribe academia-cabecera.py por el
 *    `id`; acá se comprueba que el número y el texto digan lo mismo.
 *  - Un nivel de encabezado saltado o un ancla del índice que no existe: la
 *    página se ve bien y es justo lo que la deja coja con lector de pantalla.
 *  - js/ayuda.js mandando a cada rol a la parte equivocada (a quien coordina
 *    sin la parte de profesor, a quien administra «como estudiante» a la de
 *    administración).
 *  - La tarjeta «Ayuda» fuera del panel de algún rol.
 *
 * No necesita navegador ni el sitio servido.
 *   node herramientas/verificar-ayuda.js
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const RAIZ = path.join(__dirname, "..");
const leer = (r) => fs.readFileSync(path.join(RAIZ, r), "utf8");

let fallos = 0;
function comprobar(bien, que, detalle) {
  if (bien) { console.log("  ok   " + que); return; }
  fallos++;
  console.log("  FALLA " + que + (detalle ? "\n         " + detalle : ""));
}
const texto = (h) => h.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

const html = leer("ayuda.html");
const main = (html.match(/<main[\s\S]*?<\/main>/) || [""])[0];

console.log("\n=== Una parte por rol, con sus temas ===");
const ROLES = ["alumno", "familia", "profesor", "coordinacion", "supervision"];
const partes = {};
for (const id of ROLES) {
  const m = main.match(new RegExp(`<section id="${id}"[^>]*>([\\s\\S]*?)</section>`));
  comprobar(!!m, `existe la parte «${id}»`);
  if (!m) continue;
  partes[id] = m[1];
  const h2 = m[1].match(/<h2 id="([^"]+)"/);
  comprobar(!!h2 && new RegExp(`<section id="${id}" aria-labelledby="${h2[1]}"`).test(main),
    `«${id}» se nombra con su <h2> (aria-labelledby)`);
}
// Los seis temas de la tarea: tareas, clase en vivo, informes, puntos y
// premios, torneos y cobros. Alumno, familia y profesor los traen todos;
// coordinación y supervisión, lo que de verdad hacen.
const TEMAS = {
  alumno: ["Tareas", "Clase en vivo", "Informes", "Puntos y premios", "Torneos", "Cobros"],
  familia: ["Informes a la casa", "Tareas", "Clase en vivo", "Puntos y premios", "Torneos", "Cobros"],
  profesor: ["Tareas", "Clase en vivo", "Informes a la casa", "Puntos y premios", "Torneos", "Cobros"],
  coordinacion: ["Cuentas e inscripciones", "Cobros", "Tareas, clase, informes y torneos"],
  supervision: ["Tus profesores", "Clase en vivo", "Tareas e informes", "Puntos y premios", "Cobros"],
};
for (const id of ROLES) {
  if (!partes[id]) continue;
  const h3 = [...partes[id].matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/g)].map((m) => texto(m[1]));
  for (const t of TEMAS[id]) {
    comprobar(h3.some((h) => h.includes(t)), `«${id}» cuenta «${t}»`, "temas: " + h3.join(" | "));
  }
  // Pasos cortos: cada tema trae una lista numerada, y ningún paso es un párrafo.
  const temas = partes[id].split(/<div class="ayuda-tema/).slice(1);
  comprobar(temas.length && temas.every((t) => /<ol[\s>]/.test(t)), `cada tema de «${id}» trae sus pasos numerados`);
  const largos = [...partes[id].matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => texto(m[1])).filter((t) => t.length > 220);
  comprobar(largos.length === 0, `los pasos de «${id}» son cortos (hasta 220 letras)`, largos[0]);
}

console.log("\n=== Encabezados, índice y anclas ===");
const niveles = [...main.matchAll(/<h([1-6])[\s>]/g)].map((m) => +m[1]);
comprobar(niveles[0] === 1 && niveles.filter((n) => n === 1).length === 1, "un solo <h1>, y es el primero");
const salto = niveles.findIndex((n, i) => i > 0 && n > niveles[i - 1] + 1);
comprobar(salto < 0, "ningún nivel de encabezado se salta", salto < 0 ? "" : `h${niveles[salto - 1]} → h${niveles[salto]}`);
const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const anclas = [...main.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
comprobar(anclas.length >= ROLES.length && anclas.every((a) => ids.has(a)), "cada ancla de la página existe",
  anclas.filter((a) => !ids.has(a)).join(", "));
const indice = [...((main.match(/<ul id="indice-roles"[\s\S]*?<\/ul>/) || [""])[0]).matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
comprobar(JSON.stringify(indice) === JSON.stringify(ROLES), "el índice lleva a las cinco partes, en orden", indice.join(", "));
comprobar(!/\son[a-z]+=/i.test(html), "ningún atributo on… (el código va en js/ayuda.js)");
comprobar(/<script src="js\/ayuda\.js"><\/script>/.test(html), "carga js/ayuda.js");
comprobar(/<p id="tu-parte" hidden/.test(main), "«Empieza por tu parte» llega escondido: sin js/ayuda.js no queda una caja vacía");
const emojis = [...main.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/g)].map((m) => m[1])
  .filter((h) => /^[^<\w«¿]/.test(h.trim()));
comprobar(emojis.length === 0, "el emoji de cada título va en <span aria-hidden>", emojis[0]);

console.log("\n=== Los enlaces a la guía del profesor ===");
const caps = JSON.parse(leer("herramientas/guia/contenido.json")).capitulos;
const enlaces = [...main.matchAll(/<a data-capitulo="([^"]+)" href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
comprobar(enlaces.length >= 5, `hay enlaces a la guía (${enlaces.length})`);
for (const [, id, href, t] of enlaces) {
  const i = caps.findIndex((c) => c.id === id);
  comprobar(i >= 0, `el capítulo «${id}» existe en la guía`);
  if (i < 0) continue;
  comprobar(href === `guia-del-profesor-accesible.html#cap-${i + 1}`, `«${id}» apunta a #cap-${i + 1}`,
    `${href} — corre python3 herramientas/academia-cabecera.py`);
  comprobar(texto(t).includes(`«${caps[i].titulo}»`), `el enlace a «${id}» dice el título del capítulo`, texto(t));
}
const guia = leer("guia-del-profesor-accesible.html");
comprobar(enlaces.every(([, , href]) => guia.includes(`id="${href.split("#")[1]}"`)),
  "y esas anclas existen en la guía accesible");

console.log("\n=== js/ayuda.js manda a cada quien a su parte ===");
const ctx = { window: {}, document: { readyState: "loading", addEventListener() {} } };
vm.runInNewContext(leer("js/ayuda.js"), ctx);
const partesDe = ctx.window.AyudaAcademia && ctx.window.AyudaAcademia.partesDe;
comprobar(typeof partesDe === "function", "expone partesDe()");
if (partesDe) {
  const casos = [
    ["alumno", { role: "alumno" }, null, ["alumno", "familia"]],
    ["profesor", { role: "profesor" }, null, ["profesor"]],
    ["quien coordina (también es profesor)", { role: "profesor", es_coordinador: true }, null, ["coordinacion", "profesor"]],
    ["quien supervisa", { role: "profesor", es_supervisor: true }, null, ["supervision"]],
    ["quien administra (no tiene una parte suya)", { role: "admin", is_admin: true }, "admin", []],
    ["administración «como estudiante»", { is_admin: true }, "alumno", ["alumno", "familia"]],
    ["administración «como profesor»", { is_admin: true }, "profesor", ["profesor"]],
    ["administración «como supervisor»", { is_admin: true }, "supervisor", ["supervision"]],
    ["un profesor «como estudiante»", { role: "profesor" }, "alumno", ["alumno", "familia"]],
    ["sin perfil", null, null, []],
  ];
  for (const [que, p, vista, espera] of casos) {
    const sale = Array.from(partesDe(p, vista));
    comprobar(JSON.stringify(sale) === JSON.stringify(espera), que + " → " + (espera.join(" y ") || "nada"), JSON.stringify(sale));
    comprobar(sale.every((id) => ROLES.includes(id)), "  y cada parte existe en la página");
  }
}

console.log("\n=== La tarjeta «Ayuda» en el panel de cada rol ===");
const clases = leer("js/clases.js");
comprobar(/const TILE_AYUDA = \{[^}]*href: "ayuda\.html"/.test(clases), "hay UNA tarjeta de ayuda (TILE_AYUDA)");
comprobar(/encuesta-profesor\.html" \},\s*TILE_AYUDA\s*\)/.test(clases), "al alumnado, al final de «Tu cuenta»");
comprobar(/\{ title: "Tu cuenta", hrefs: \[[^\]]*"ayuda\.html"/.test(clases), "al equipo docente, en «Tu cuenta» (PANEL_DOCENTE)");
comprobar(/PANEL_ADAPTADO[\s\S]*?title: "Tu cuenta", id: "cuenta", hrefs: \[[^\]]*"ayuda\.html"/.test(clases), "en el panel adaptado, en «Tu cuenta»");
comprobar(/href: "ayuda\.html"/.test(leer("js/paginas-supervisor.js")), "a quien supervisa");
comprobar(/href: "ayuda\.html"/.test(leer("js/paginas-admin.js")), "a quien administra");
comprobar(/"ayuda\.html": "ayuda[^"]*"/.test(clases), "el buscador del panel la encuentra con «ayuda»");
const cab = leer("herramientas/academia-cabecera.py");
comprobar(/"ayuda\.html"/.test((cab.match(/PAGINAS = \[[\s\S]*?\n\]/) || [""])[0]), "ayuda.html está en PAGINAS de academia-cabecera.py");
comprobar(/"ayuda\.html": \("Ayuda", "clases\.html"\)/.test(cab), "y en NOMBRE_Y_PADRE (migas: Academia › Ayuda)");

console.log(fallos ? `\n${fallos} comprobación(es) fallaron.` : "\nTodo bien.");
process.exit(fallos ? 1 : 0);

/*! rev bfb5bbb0d2d82f9f */
