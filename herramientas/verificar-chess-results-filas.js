#!/usr/bin/env node
/* Lo que se lee de chess-results trae TODAS las filas, no las primeras 150.

   chess-results muestra 150 filas de cada lista (la lista inicial art=0, la
   clasificación art=1, el pareo art=2, el cuadro cruzado art=5, los jugadores
   de un torneo por equipos art=16…) y pide tocar «Mostrar lista completa»
   para el resto. Ese enlace es la misma página con zeilen=99999. Sin él, a un
   torneo de más de 150 jugadores le faltan los del 151 en adelante, y no da
   ningún error: la página se ve completa. zeilen=0 también corta (comprobado
   el 19/12/2026 con la lista del Centroamericano, tnr1494141: llega al 150 y
   trae «Mostrar lista completa»).

   Pasó dos veces: la lista para el pareo del Metropolitano marcaba como
   «Falta» a quien ya estaba cargado, y el Centroamericano pedía las banderas
   con zeilen=0. Ver «Todas las filas, no las primeras 150» en
   docs/decisiones/cuentas-y-formularios.md.

   Este verificador lee el código que le pide páginas a chess-results (las
   Edge Functions y los scripts de herramientas/) y exige zeilen=99999 en cada
   pedido de una lista: la línea que llama a fetch/pedir/leer con un art= que
   no sea la ficha de un jugador (art=9, que es una sola persona), y la
   variable con que se arma la dirección antes de pedirla. Los enlaces que solo se muestran
   (url:, enlace) no cuentan: los abre una persona, que puede tocar el botón.

       node herramientas/verificar-chess-results-filas.js
*/
const fs = require("fs");
const path = require("path");

const RAIZ = path.join(__dirname, "..");
const CARPETAS = ["supabase/functions", "herramientas"];
const FUERA = /(^|\/)(node_modules|vendor)\/|(^|\/)verificar-[^/]*$|(^|\/)lib\//;

function archivos(dir) {
  const salida = [];
  for (const e of fs.readdirSync(path.join(RAIZ, dir), { withFileTypes: true })) {
    const rel = path.posix.join(dir, e.name);
    if (FUERA.test(rel)) continue;
    if (e.isDirectory()) salida.push(...archivos(rel));
    else if (/\.(ts|js|py)$/.test(e.name)) salida.push(rel);
  }
  return salida;
}

// Una línea de código (sin comentarios) que PIDE una página de chess-results.
const PIDE = /\b(fetch|pedir|pedir_red|leer|urlopen|get)\s*\(/;
const ART = /art=(\d+|\$\{art\}|\{art\})/g;

const malos = [];
let revisados = 0;
for (const rel of CARPETAS.flatMap(archivos)) {
  const texto = fs.readFileSync(path.join(RAIZ, rel), "utf8");
  if (!/chess-results|CR_BASE/.test(texto)) continue;
  const lineas = texto.split("\n");
  const esCodigo = (l) => !/^\s*(\/\/|#|\*|\/\*)/.test(l);
  // Las variables «base» del archivo que ya llevan todas las filas.
  const basesBuenas = new Set();
  for (const l of lineas) {
    const m = /\b(?:const|let|var)?\s*(\w*base\w*)\s*=\s*.*\.aspx\?lan=/i.exec(l);
    if (m && esCodigo(l) && /zeilen=99999/.test(l)) basesBuenas.add(m[1]);
  }
  lineas.forEach((l, i) => {
    // Un pedido: la llamada, o la variable con que se arma la dirección antes
    // de pedirla (const urlPareo = base + "&art=2"…). Un `url:` de un objeto
    // es un enlace para mostrar, no un pedido.
    const arma = /\b(?:const|let|var)\s+\w+\s*=/.test(l) && /\.aspx|\bbase\b/i.test(l);
    if (!esCodigo(l) || !(PIDE.test(l) || arma)) return;
    const arts = [...l.matchAll(ART)].map((m) => m[1]);
    if (!arts.length || arts.every((a) => a === "9")) return;
    revisados += 1;
    if (/zeilen=99999/.test(l)) return;
    const base = /\b(\w*base\w*)\s*\+/i.exec(l);
    if (base && basesBuenas.has(base[1])) return;
    // Una base que se pide sumándole todas las filas (pizarra-torneo:
    // leer: base + "&zeilen=99999", ver: base).
    const asignada = /\b(?:const|let|var)\s+(\w+)\s*=/.exec(l);
    if (asignada && new RegExp("\\b" + asignada[1] + "\\s*\\+\\s*[\"'`]&zeilen=99999").test(texto)) return;
    malos.push(rel + ":" + (i + 1) + "  " + l.trim().slice(0, 160));
  });
}

let fallas = 0;
const cierto = (que, ok, detalle) => {
  console.log((ok ? "  ✓ " : "  ✗ ") + que + (ok || !detalle ? "" : "\n      " + detalle));
  if (!ok) fallas += 1;
};

cierto("encontró los pedidos de listas a chess-results (si no encuentra ninguno, el verificador dejó de ver el código)", revisados >= 8, "solo " + revisados);
cierto("cada pedido de una lista a chess-results lleva zeilen=99999 (si no, corta en 150 filas)", !malos.length, malos.join("\n      "));

if (fallas) { console.log("✗ " + fallas + " comprobación(es) fallaron"); process.exit(1); }
console.log("✓ Lo que se lee de chess-results trae todas las filas (" + revisados + " pedidos revisados).");

/*! rev bfb5bbb0d2d82f9f */
