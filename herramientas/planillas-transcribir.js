#!/usr/bin/env node
// De lo que se LEE en la foto de las planillas de una mesa a la partida en PGN,
// y de ahí al SQL que la manda a Pareo Integral y a la página del torneo.
//
//   node herramientas/planillas-transcribir.js armar <entradas> <salida>
//       Cada <entradas>/<etiqueta>.json (lo escrito en las dos planillas, celda
//       por celda) → <salida>/pgn/<etiqueta>.pgn y <salida>/resumen.json, y dice
//       de cada una cuántas jugadas salieron, si se cortó, si termina en mate y
//       si el resultado cuadra con el oficial.
//   node herramientas/planillas-transcribir.js sql <salida> <id de quien organiza>
//       <salida>/publicar-N.sql (doce partidas cada uno) con la misma función de
//       «Aprobar y publicar», y <salida>/huellas.json para comprobar después que
//       lo publicado es idéntico.
//
// El JSON de una mesa:
//   { "etiqueta": "u12-r3-m01", "tnr": "p316…", "torneo": "Eliminatoria … – U12",
//     "ronda": 3, "mesa": 1, "blancas": "…", "negras": "…",
//     "oficial": "1-0",              // el resultado publicado en Pareo ("1-0", "0-1", "1/2-1/2")
//     "hojas": ["e4 e5 Cf3 Cc6 …", "e4 e5 Cf3 Cc6 …"] }   // una cadena por planilla; «_» es una celda vacía
//
// Lo de cada torneo (nombres de menores de edad, lo escrito en sus planillas)
// va en la carpeta temporal de la sesión, NUNCA en el repositorio. El paso a
// paso está en .claude/skills/planillas-a-pgn/SKILL.md; el porqué, en «Las
// partidas que faltan: de la foto al PGN, paso a paso»
// (docs/decisiones/juegos-y-torneos.md).
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { Chess } = require("chess.js");
const R = require("../js/planilla-reconstruir.js");
const PO = require("../js/planilla-ocr.js");

const POR_ARCHIVO = 12;   // partidas por archivo de SQL: más, y el pedido a la base se hace incómodo de mandar

// La huella de una partida: sus jugadas, sin encabezados ni espacios. Pareo guarda el PGN a su manera
// (sin los encabezados), así que se compara solo lo que no cambia.
const huella = (pgn) => crypto.createHash("md5").update(String(pgn).replace(/\[[^\]]*\]/g, "").replace(/\s+/g, "")).digest("hex");

function celdasDe(hoja) {
  return (Array.isArray(hoja) ? hoja : String(hoja).trim().split(/\s+/)).map((c) => (c === "_" ? "" : c));
}

// Una mesa: la partida legal que mejor explica lo escrito en sus hojas.
function armarUna(e) {
  const hojas = (e.hojas_tal_cual || e.hojas || []).map(celdasDe);
  const r = R.reconstruir(Chess, hojas, { haz: 300 });
  const g = new Chess();
  r.jugadas.forEach((j) => g.move(j.san));
  const mate = g.in_checkmate();
  const porMate = mate ? (g.turn() === "b" ? "1-0" : "0-1") : null;
  // El resultado: el oficial si se sabe; si no, el del mate; si no, «*». Nunca el de la casilla de la planilla.
  const res = e.oficial || porMate || "*";
  const avisos = [];
  if (r.ilegibleDesde !== null) avisos.push("se corta: ilegible desde la jugada " + (Math.floor(r.ilegibleDesde / 2) + 1));
  if (porMate && e.oficial && porMate !== e.oficial) avisos.push("termina en mate " + porMate + " pero el resultado oficial es " + e.oficial);
  if (!e.oficial) avisos.push("sin resultado oficial");
  const cuenta = (x) => r.jugadas.filter((j) => j.estado === x).length;
  if (r.jugadas.length && cuenta("dudosa") * 5 >= r.jugadas.length) avisos.push("una de cada cinco jugadas, o más, quedó dudosa: revisar a mano");
  const sinMarcas = Object.assign({}, r, { jugadas: r.jugadas.map((j) => Object.assign({}, j, { estado: "leida" })) });
  const cab = { Event: e.torneo, Date: e.fecha || "????.??.??", Round: String(e.ronda), White: e.blancas, Black: e.negras, Result: r.ilegibleDesde === null ? res : "*" };
  let texto = "";
  r.jugadas.forEach((j, i) => { texto += (i % 2 === 0 ? (i / 2 + 1) + ". " : "") + PO.sanEnEspanol(j.san) + (j.estado === "dudosa" ? "?" : j.estado === "corregida" ? "*" : "") + " "; });
  return {
    etiqueta: e.etiqueta, tnr: e.tnr, ronda: e.ronda, mesa: e.mesa,
    medias: r.jugadas.length, ilegibleDesde: r.ilegibleDesde, mate, resultado: cab.Result,
    corregidas: cuenta("corregida"), dudosas: cuenta("dudosa"), avisos, texto: texto.trim(),
    dudosasDetalle: r.jugadas.map((j, i) => (j.estado === "dudosa" ? (Math.floor(i / 2) + 1) + (i % 2 ? "…" : ".") + PO.sanEnEspanol(j.san) + " [" + j.escrito.join(" | ") + "]" + (j.alternativa ? " o " + PO.sanEnEspanol(j.alternativa) : "") : null)).filter(Boolean),
    // el de publicar va sin las marcas de duda: quien lo aprueba ya lo revisó
    pgn: R.aPgn(Chess, sinMarcas, cab),
  };
}

function armar(dirEntradas, dirSalida) {
  const archivos = fs.readdirSync(dirEntradas).filter((f) => f.endsWith(".json")).sort();
  if (!archivos.length) throw new Error("No hay ningún .json en " + dirEntradas);
  fs.mkdirSync(path.join(dirSalida, "pgn"), { recursive: true });
  const resumen = [];
  for (const f of archivos) {
    const e = JSON.parse(fs.readFileSync(path.join(dirEntradas, f), "utf8"));
    for (const k of ["etiqueta", "tnr", "torneo", "ronda", "mesa", "blancas", "negras"]) if (e[k] == null || e[k] === "") throw new Error(f + ": falta «" + k + "»");
    const u = armarUna(e);
    fs.writeFileSync(path.join(dirSalida, "pgn", u.etiqueta + ".pgn"), u.pgn);
    resumen.push(u);
    console.log((u.avisos.length ? "⚠ " : "✓ ") + u.etiqueta.padEnd(14) + String(u.medias).padStart(4) + " medias" + (u.mate ? ", mate" : "") + ", " + u.resultado +
      ", " + u.corregidas + " corregidas, " + u.dudosas + " dudosas" + (u.avisos.length ? "  ← " + u.avisos.join("; ") : ""));
    if (u.dudosasDetalle.length) console.log("    dudosas: " + u.dudosasDetalle.join("  "));
  }
  fs.writeFileSync(path.join(dirSalida, "resumen.json"), JSON.stringify(resumen.map((u) => Object.assign({}, u, { pgn: undefined })), null, 1));
  console.log("\n" + resumen.length + " partida(s) en " + path.join(dirSalida, "pgn") + "; " + resumen.filter((u) => u.avisos.length).length + " con aviso.");
  return resumen;
}

function sql(dirSalida, organiza) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(organiza))) throw new Error("El id de quien organiza no tiene forma de id.");
  const resumen = JSON.parse(fs.readFileSync(path.join(dirSalida, "resumen.json"), "utf8"));
  const huellas = {};
  const sentencias = [];
  for (const u of resumen) {
    if (!/^p[0-9a-f]{32}$/.test(String(u.tnr))) throw new Error(u.etiqueta + ": el torneo no es de Pareo Integral (tnr «" + u.tnr + "»)");
    const pgn = fs.readFileSync(path.join(dirSalida, "pgn", u.etiqueta + ".pgn"), "utf8");
    const g = new Chess();
    if (!g.load_pgn(pgn) || !g.history().length) throw new Error(u.etiqueta + ": el PGN no se abre");
    if (pgn.includes("$q$") || pgn.length > 12000) throw new Error(u.etiqueta + ": el PGN no se puede mandar así");
    huellas[u.etiqueta] = huella(pgn);
    sentencias.push("select public.centroamericano_partida_aprobar('" + u.tnr + "', " + Number(u.ronda) + ", " + Number(u.mesa) + ", $q$" + pgn + "$q$);");
  }
  // Con la sesión de quien organiza el evento, para que la función compruebe lo mismo que desde la página:
  // la licencia, que el torneo sea suyo y que la mesa exista en lo publicado.
  const cabeza = "begin;\nset local role authenticated;\nselect set_config('request.jwt.claims', '" + JSON.stringify({ sub: organiza, role: "authenticated", aal: "aal2" }) + "', true);\n";
  let n = 0;
  for (let i = 0; i < sentencias.length; i += POR_ARCHIVO) {
    n += 1;
    fs.writeFileSync(path.join(dirSalida, "publicar-" + n + ".sql"), cabeza + sentencias.slice(i, i + POR_ARCHIVO).join("\n") + "\ncommit;\n");
  }
  fs.writeFileSync(path.join(dirSalida, "huellas.json"), JSON.stringify(huellas, null, 1));
  console.log(sentencias.length + " partida(s) en " + n + " archivo(s) publicar-N.sql; las huellas, en huellas.json.");
  return { archivos: n, huellas };
}

module.exports = { armarUna, armar, sql, huella };

if (require.main === module) {
  const [que, a, b] = process.argv.slice(2);
  try {
    if (que === "armar" && a && b) armar(a, b);
    else if (que === "sql" && a && b) sql(a, b);
    else { console.error("Uso: planillas-transcribir.js armar <entradas> <salida>  |  sql <salida> <id de quien organiza>"); process.exit(2); }
  } catch (e) { console.error("✗ " + e.message); process.exit(1); }
}

/*! rev bfb5bbb0d2d82f9f */
