#!/usr/bin/env node
/* Arma supabase/functions/_compartido/metropolitano-horarios.ts a partir de
 * js/metropolitano-reglas.js: la primera ronda de cada torneo del
 * Metropolitano 2026 (con su día y su hora de Costa Rica) y el nombre del
 * torneo, para el correo del día antes (metropolitano-correo).
 *
 * El horario vive en UNA sola copia, la de las reglas (que es la que leen la
 * página del torneo, la inscripción y el calendario). Una Edge Function no
 * puede leer un archivo de js/, así que este script lo copia; no se edita a
 * mano. verificar-metropolitano.js vuelve a armarlo y lo compara.
 *
 *   node herramientas/metropolitano-horarios-ts.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const R = require("../js/metropolitano-reglas.js");

function armar() {
  const primera = {}, nombres = {};
  Object.keys(R.HORARIOS).forEach((t) => {
    const [nombre, dm, hora] = R.HORARIOS[t][0];
    const [d, m] = dm.split("/");
    primera[t] = { nombre, fecha: "2026-" + m + "-" + d, hora };
    nombres[t] = R.TORNEOS[t] ? R.TORNEOS[t].nombre : t;
  });
  return "// Lo arma herramientas/metropolitano-horarios-ts.js a partir de js/metropolitano-reglas.js:\n"
    + "// no se edita a mano. La primera ronda de cada torneo (hora de Costa Rica) y su nombre.\n"
    + "export const PRIMERA_RONDA: Record<string, { nombre: string; fecha: string; hora: string }> = " + JSON.stringify(primera, null, 2) + ";\n"
    + "export const NOMBRE_TORNEO: Record<string, string> = " + JSON.stringify(nombres, null, 2) + ";\n";
}

const DESTINO = path.join(__dirname, "..", "supabase", "functions", "_compartido", "metropolitano-horarios.ts");
module.exports = { armar, DESTINO };
if (require.main === module) {
  const { estampar } = require("./lib/sello");
  fs.writeFileSync(DESTINO, estampar(armar(), DESTINO));
  console.log("Listo: " + path.relative(process.cwd(), DESTINO));
}

/*! rev bfb5bbb0d2d82f9f */
