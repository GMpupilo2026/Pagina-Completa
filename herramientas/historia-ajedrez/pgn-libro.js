/* ===== La historia del ajedrez — leer los PGN de «Mis geniales predecesores» =====
 *
 * Los cuatro tomos de Kasparov vienen en PGN (la edición de Everyman): cada
 * «partida» es una partida de verdad o un encabezado del libro (un capítulo o
 * una sección), que se reconoce porque no tiene negras ("?").
 *
 * De acá sale SOLO lo que es un hecho: quién jugó, dónde, cuándo, el resultado
 * y las jugadas de la línea principal. Los comentarios y las variantes de
 * Kasparov se tiran: son su texto, y no se copian (ver «La historia del
 * ajedrez» en docs/decisiones/cursos-y-material.md).
 *
 * El texto viene en latín-1 y el tomo 3 con saltos de línea \r: se normaliza.
 */
"use strict";

function normalizar(buf) {
  // Latin-1 → texto; \r\n y \r sueltos → \n.
  return buf.toString("latin1").replace(/\r\n?/g, "\n");
}

/* Parte el archivo en registros { tags, movetext }. Un «[» al principio de una
   línea es una etiqueta solo fuera de un comentario: hay comentarios que
   empiezan una línea con corchetes. */
function registros(texto) {
  const out = [];
  let i = 0, prof = 0, actual = null, enLinea = true;
  const n = texto.length;
  while (i < n) {
    const c = texto[i];
    if (prof === 0 && enLinea && c === "[") {
      const fin = texto.indexOf("\n", i);
      const linea = texto.slice(i, fin < 0 ? n : fin);
      const m = /^\[([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/.exec(linea);
      if (m) {
        if (!actual || actual.movetext.trim()) { actual = { tags: {}, movetext: "" }; out.push(actual); }
        actual.tags[m[1]] = m[2];
        i = fin < 0 ? n : fin + 1;
        enLinea = true;
        continue;
      }
    }
    if (c === "{") prof++;
    else if (c === "}") prof = Math.max(0, prof - 1);
    if (actual) actual.movetext += c;
    enLinea = c === "\n";
    i++;
  }
  return out;
}

/* La línea principal: sin comentarios {…}, sin comentarios de línea «;», sin
   variantes (…) anidadas, sin NAG ($n) ni !? y sin números de jugada. */
function lineaPrincipal(movetext) {
  let s = "", prof = 0, enComentario = false;
  for (let i = 0; i < movetext.length; i++) {
    const c = movetext[i];
    if (enComentario) { if (c === "}") enComentario = false; continue; }
    if (c === "{") { enComentario = true; continue; }
    if (c === ";") { const f = movetext.indexOf("\n", i); i = f < 0 ? movetext.length : f; continue; }
    if (c === "(") { prof++; continue; }
    if (c === ")") { prof = Math.max(0, prof - 1); continue; }
    if (prof === 0) s += c;
  }
  return s
    .replace(/\$\d+/g, " ")
    .replace(/\d+\.(\.\.)?/g, " ")
    .split(/\s+/)
    .map((t) => t.replace(/[!?]+$/g, "").replace(/[+#]+$/g, (m) => m))
    .filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t));
}

module.exports = { normalizar, registros, lineaPrincipal };

/*! rev bfb5bbb0d2d82f9f */
