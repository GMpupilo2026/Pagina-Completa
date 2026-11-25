#!/usr/bin/env node
/* Comprueba «La historia del ajedrez» (historia-ajedrez.html), sin navegador:
 *
 *  - el contenido (material/historia-del-ajedrez/historia.json): cuatro tomos,
 *    quince capítulos con su resumen y su «Para recordar», y las 489 partidas
 *    del libro numeradas seguido en cada tomo; cada una se vuelve a jugar con
 *    chess.js desde su posición inicial (o su FEN) y ninguna jugada falla;
 *  - que no se copió el texto de Kasparov: ningún campo largo en inglés y
 *    ningún comentario «{…}» entre las jugadas;
 *  - la migración: compartir con alumnos solo este material, solo quien lo
 *    tiene y solo con SUS alumnos, y las funciones cerradas a public y anon;
 *  - las puertas: la tarjeta del panel (solo con puede_bajar), el grupo
 *    «Aprender» del panel docente y del adaptado, Materiales de clase en
 *    admin, y la página que lee la misma ruta.
 *
 * Ver «La historia del ajedrez» en docs/decisiones/cursos-y-material.md.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { Chess } = require("chess.js");

const RAIZ = path.resolve(__dirname, "..");
const leer = (r) => fs.readFileSync(path.join(RAIZ, r), "utf8");
let fallos = 0;
function cierto(nombre, ok, detalle) {
  console.log((ok ? "  ✓ " : "  ✗ ") + nombre + (ok || !detalle ? "" : " — " + detalle));
  if (!ok) fallos++;
}

console.log("\n=== El contenido ===");
const datos = JSON.parse(leer("material/historia-del-ajedrez/historia.json"));
cierto("se llama «La historia del ajedrez»", datos.titulo === "La historia del ajedrez");
cierto("cuatro tomos", datos.tomos.length === 4, String(datos.tomos.length));
const caps = datos.tomos.flatMap((t) => t.capitulos);
cierto("quince capítulos", caps.length === 15, String(caps.length));
cierto("cada capítulo con resumen y «Para recordar»", caps.every((c) => c.titulo && c.figura && c.periodo && c.resumen.length >= 2 && c.recordar.length >= 2),
  caps.filter((c) => !(c.resumen.length >= 2 && c.recordar.length >= 2)).map((c) => c.titulo).join(", "));
cierto("once campeones del mundo, en orden", datos.campeones.length === 11 && datos.campeones.every((c, i) => c.n === i + 1));

const porTomo = { 1: 148, 2: 149, 3: 85, 4: 107 };
let total = 0, malas = [], saltos = [], conComentario = 0;
datos.tomos.forEach((t) => {
  const ps = t.capitulos.flatMap((c) => c.secciones.flatMap((s) => s.partidas));
  cierto(`tomo ${t.tomo}: ${porTomo[t.tomo]} partidas`, ps.length === porTomo[t.tomo] && t.total === ps.length, String(ps.length));
  ps.forEach((p, i) => {
    total++;
    if (p.n !== i + 1) saltos.push(`tomo ${t.tomo}: ${p.n} en el lugar ${i + 1}`);
    if (/[{}()]/.test(p.jugadas)) conComentario++;
    const g = p.fen ? new Chess(p.fen) : new Chess();
    for (const j of p.jugadas.split(" ")) {
      if (!g.move(j)) { malas.push(`tomo ${t.tomo} n.º ${p.n}: ${j}`); break; }
    }
  });
});
cierto("489 partidas en total", total === 489, String(total));
cierto("numeradas seguido, como en el libro", !saltos.length, saltos.slice(0, 3).join("; "));
cierto("todas las jugadas son legales con chess.js", !malas.length, malas.slice(0, 3).join("; "));
cierto("las jugadas van solas, sin comentarios ni variantes", conComentario === 0, String(conComentario));

// Kasparov escribe en inglés en el PGN: si un texto largo trae palabras
// inglesas comunes, se coló su texto.
const textos = [];
(function juntar(x) {
  if (typeof x === "string") textos.push(x);
  else if (Array.isArray(x)) x.forEach(juntar);
  else if (x && typeof x === "object") Object.entries(x).forEach(([k, v]) => { if (k !== "jugadas" && k !== "fen") juntar(v); });
})(datos);
const enIngles = textos.filter((s) => s.length > 60 && (s.match(/\b(the|and|which|with|this|was|his|of)\b/g) || []).length >= 3);
cierto("ningún texto largo en inglés (no se copió el comentario de Kasparov)", !enIngles.length, enIngles[0] && enIngles[0].slice(0, 80));
cierto("el texto dice de dónde salen las partidas", /Kasparov/.test(datos.fuente) && /resumen de Ajedrez Integral/.test(datos.fuente));

console.log("\n=== La migración ===");
const migs = fs.readdirSync(path.join(RAIZ, "supabase/migraciones")).filter((f) => /historia_del_ajedrez\.sql$/.test(f));
cierto("hay una migración de la historia", migs.length === 1, migs.join(", "));
const sql = migs.length ? leer("supabase/migraciones/" + migs[0]) : "";
cierto("solo se puede pasar a los alumnos este material", /p_producto\s*<>\s*all\s*\(array\['historia-del-ajedrez'\]\)/.test(sql));
cierto("quien comparte tiene que poder bajarlo y ser profesor del alumno", /public\.puede_bajar\(p_producto\)\s+and\s+public\.soy_profesor_de\(p_alumno\)/.test(sql));
cierto("el permiso va envuelto en coalesce (con auth.uid() nulo no pasa)", /if not coalesce\(\s*public\.soy_admin\(\)/.test(sql));
cierto("un profesor solo quita lo que dio él", /m\.otorgado_por = \(select auth\.uid\(\)\) or coalesce\(public\.soy_admin\(\), false\)/.test(sql));
cierto("sus alumnos se arman una vez (interno.alumnos_de)", /in \(select interno\.alumnos_de\(\(select auth\.uid\(\)\)\)\)/.test(sql));
cierto("las dos funciones cerradas a public y anon", /revoke execute on function public\.material_compartir_alumno\(text, uuid, boolean\) from public, anon/.test(sql)
  && /revoke execute on function public\.material_mis_alumnos\(text\) from public, anon/.test(sql));
cierto("se le comparte al profe Oscar", /'historia-del-ajedrez', '30761e7a-cb28-49f2-ba55-4b89de9e41d3'/.test(sql));

console.log("\n=== Las puertas ===");
const clases = leer("js/clases.js");
cierto("la tarjeta del panel pregunta puede_bajar('historia-del-ajedrez')", /puede_bajar", \{ p_producto: "historia-del-ajedrez"/.test(clases));
cierto("en el panel docente va en «Aprender»", /title: "Aprender", hrefs: \[[^\]]*"historia-ajedrez\.html"/.test(clases));
cierto("en el panel adaptado va en «Aprender y estudiar»", /title: "Aprender y estudiar"[^\n]*"historia-ajedrez\.html"/.test(clases));
const adm = leer("js/admin-materiales.js");
cierto("está en Materiales de clase de admin", /producto: "historia-del-ajedrez"[\s\S]{0,600}href: "historia-ajedrez\.html"/.test(adm));
const js = leer("js/historia-ajedrez.js");
const html = leer("historia-ajedrez.html");
cierto("la página lee la ruta del generador", js.includes('"material/historia-del-ajedrez/historia.json"'));
cierto("la página carga su código y el visor", html.includes('src="js/historia-ajedrez.js"') && html.includes('src="js/visor-linea.js"'));
cierto("la página exige sesión (va en academia-cabecera.py)", /"historia-ajedrez\.html"/.test(leer("herramientas/academia-cabecera.py")) && html.includes("guardia: inicio"));
cierto("compartir va por la función que valida, nunca escribiendo la tabla", js.includes('sb.rpc("material_compartir_alumno"') && !/from\("material_compartido"\)/.test(js));
cierto("sin alert/confirm/prompt", !/\b(alert|confirm|prompt)\(/.test(js.replace(/Avisos\.(avisar|confirmar)\(/g, "")));

console.log(fallos ? `\n✗ ${fallos} comprobación(es) fallaron` : "\n✓ La historia del ajedrez está bien");
process.exit(fallos ? 1 : 0);

/*! rev bfb5bbb0d2d82f9f */
