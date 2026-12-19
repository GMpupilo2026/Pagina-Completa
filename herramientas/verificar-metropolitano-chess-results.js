#!/usr/bin/env node
/* La Edge Function metropolitano-chess-results: lo que no necesita navegador.

   1. supabase/functions/metropolitano-chess-results/lista-inicial.ts lee la
      lista inicial de chess-results (art=0) como la escribe de verdad (copiada
      de la del Metropolitano A 2026, tnr1559854, el 9/12/2026): el número
      inicial, el nombre aunque venga dentro de un enlace, el FIDE-ID dentro
      del enlace a FIDE, la federación, el Elo y el título; las columnas por
      el encabezado, aunque cambien de lugar o falten; sin la tabla, nada.
   2. index.ts: pregunta el permiso con el token de quien llama (nunca con la
      clave de servicio), por las dos puertas (con cuenta y con el enlace sin
      cuenta), solo pide art=0 de chess-results.com y tiene un tope de
      torneos; y está anotada en funciones-desplegadas.txt con verify_jwt.

   Ver «La lista para el pareo, contra chess-results» en
   docs/decisiones/cuentas-y-formularios.md.

       node herramientas/verificar-todo.js metropolitano-chess-results        */
"use strict";
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const RAIZ = path.join(__dirname, "..");
const leer = (...r) => fs.readFileSync(path.join(RAIZ, ...r), "utf8");
let fallos = 0;
const cierto = (n, c, extra) => { if (c) console.log("  ✓ " + n); else { fallos++; console.log("  ✗ " + n + (extra !== undefined ? "\n      " + JSON.stringify(extra).slice(0, 600) : "")); } };
const igual = (n, a, b) => cierto(n, JSON.stringify(a) === JSON.stringify(b), { salió: a, esperaba: b });

// Como la escribe chess-results: encabezado con <th>, bandera, título sin encabezado, el nombre en un enlace, el FIDE-ID en otro.
const fila = (no, fed, tit, nombre, id, elo, sexo) => `<tr class="CRng2 ${fed}"><td class="CRc">${no}</td><td class="CR"><div class="tn_${fed}"></div></td><td class="CR">${tit}</td>` +
  `<td class="CR"><a Class="CRdb" href="https://chess-results.com/tnr1559854.aspx?lan=2&amp;art=9&amp;snr=${no}">${nombre}</a></td>` +
  `<td>${id ? `<a href="http://ratings.fide.com/profile/${id}" target="_blank">${id}</a>` : ""}</td><td class="CR">${fed}</td><td class="CRr">${elo}</td><td class="CRc">${sexo}</td><td class="CR"></td></tr>`;
const REAL = `<h2>XLVII Metropolitano International Tournament A 2026</h2><table class="CRs1"><tr class="CRng1b"><th class="CRc">No.</th><th class="CRc">&nbsp;</th><th class="CR"></th>` +
  `<th class="CR">Nombre</th><th class="CRr">FIDE-ID</th><th class="CR">FED</th><th class="CRr">FIDE</th><th class="CRc">sexo</th><th class="CR">Club/Ciudad</th></tr>` +
  fila(1, "CUB", "GM", "Berdayes Ason, Dylan Isidro", "3516016", "2462", "") +
  fila(4, "CUB", "WGM", "Arribas Robaina, Maritza", "3501418", "2254", "w") +
  fila(26, "CRC", "", "Soto Wittmann, Ernesto &amp; <b>Cía</b>", "", "0", "") + `</table><table><tr><td>No.</td><td>Nombre</td></tr><tr><td>99</td><td>Otra tabla</td></tr></table>`;
// Otro torneo, con las columnas en otro orden, sin FIDE-ID y con «Elo».
const OTRO = `<table class="CRs1"><tr><td>Nombre</td><td>Elo</td><td>No.</td><td>FED</td></tr><tr><td>Mora, Ana</td><td>1800</td><td>3</td><td>crc</td></tr></table>`;

function correr(codigo) {
  const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", codigo], { encoding: "utf8", cwd: RAIZ });
  if (r.status !== 0) { console.log("  ✗ no se pudo correr el módulo: " + (r.stderr || "").split("\n").slice(0, 6).join(" | ")); fallos++; return null; }
  return JSON.parse(r.stdout);
}

console.log("=== 1. La lista inicial de chess-results ===");
const res = correr(`import { listaInicial, nombreDelTorneo } from "./supabase/functions/metropolitano-chess-results/lista-inicial.ts";
console.log(JSON.stringify({ real: listaInicial(${JSON.stringify(REAL)}), nombre: nombreDelTorneo(${JSON.stringify(REAL)}),
  otro: listaInicial(${JSON.stringify(OTRO)}), nada: listaInicial("<html><p>Torneo no encontrado</p></html>") }));`);
if (res) {
  igual("la del A: número, nombre, FIDE-ID, federación, Elo y título; sin Elo, null; el nombre como texto", res.real, [
    { no: 1, nombre: "Berdayes Ason, Dylan Isidro", fideId: "3516016", fed: "CUB", elo: 2462, titulo: "GM" },
    { no: 4, nombre: "Arribas Robaina, Maritza", fideId: "3501418", fed: "CUB", elo: 2254, titulo: "WGM" },
    { no: 26, nombre: "Soto Wittmann, Ernesto & Cía", fideId: "", fed: "CRC", elo: null, titulo: "" },
  ]);
  igual("el nombre del torneo", res.nombre, "XLVII Metropolitano International Tournament A 2026");
  igual("con las columnas en otro orden y sin FIDE-ID, por el encabezado", res.otro, [{ no: 3, nombre: "Mora, Ana", fideId: "", fed: "CRC", elo: 1800, titulo: "" }]);
  igual("sin la tabla, nadie", res.nada, []);
}

console.log("=== 2. La función ===");
const fn = leer("supabase", "functions", "metropolitano-chess-results", "index.ts").replace(/^\s*\/\/.*$/gm, "");
cierto("pregunta el permiso con el token de quien llama", /global\s*:\s*\{\s*headers\s*:\s*\{\s*Authorization/.test(fn));
cierto("nunca usa la clave de servicio", !/SERVICE_ROLE/.test(fn));
cierto("con cuenta, metropolitano_pareo_enlace_estado (equipo o administración)", /rpc\("metropolitano_pareo_enlace_estado"\)/.test(fn));
cierto("con el enlace, metropolitano_pareo_lista_enlace con el token, y ok:true", /rpc\("metropolitano_pareo_lista_enlace", \{ p_token: token \}\)/.test(fn) && /\.ok !== true/.test(fn));
const urls = fn.match(/https:\/\/[^\s"'`]+/g) || [];
igual("solo pide a chess-results.com: art=0 (la lista) y, para el público, art=1 o art=2, siempre con todas las filas (zeilen=99999: si no, corta en 150)", urls, ["https://s3.chess-results.com/tnr${tnr}.aspx?lan=2&art=0&turdet=YES&zeilen=99999", "https://s3.chess-results.com/tnr${tnr}.aspx?lan=2&art=${art}&turdet=YES&zeilen=99999"]);
cierto("y art solo puede ser 1 (clasificación) o 2 (pareos)", /art: 1 \| 2/.test(fn) && /pagina\(tnr, 1\)/.test(fn) && /pagina\(tnr, 2\)/.test(fn));
cierto("con un tope de torneos y solo números", /MAX_TORNEOS = \d+/.test(fn) && /Number\.isInteger\(t\)/.test(fn));
const anotada = leer("supabase", "esquema", "funciones-desplegadas.txt").split("\n").find((l) => /^metropolitano-chess-results\s/.test(l));
cierto("anotada en funciones-desplegadas.txt con verify_jwt en true", !!anotada && /^metropolitano-chess-results\s+true\s/.test(anotada), anotada);
const reglas = leer("js", "metropolitano-reglas.js");
cierto("los cuatro torneos tienen su número de chess-results en MetropolitanoReglas", ["A", "B", "U14", "BLITZ"].every((t) => new RegExp("\\n\\s+" + t + ": \\{[^\\n]*chessResults: \\d{6,}").test(reglas)));

console.log(fallos ? "\n✗ " + fallos + " comprobación(es) fallaron" : "\n✓ Todo bien.");
process.exit(fallos ? 1 : 0);

/*! rev bfb5bbb0d2d82f9f */
