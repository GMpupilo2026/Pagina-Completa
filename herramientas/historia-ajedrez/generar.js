#!/usr/bin/env node
/* ===== La historia del ajedrez — generar el contenido =====
 *
 *   node herramientas/historia-ajedrez/generar.js <carpeta-con-los-pgn>
 *
 * La carpeta trae los cuatro PGN de «My Great Predecessors» (Everyman) como
 * mgp1.pgn … mgp4.pgn. NO van al repositorio: traen los comentarios de
 * Kasparov, que son su texto. De ellos se toma solo lo que es un hecho (los
 * datos de cada partida y sus jugadas), se junta con el resumen propio de
 * textos.js y se escribe material/historia-del-ajedrez/historia.json, detrás
 * del candado de material/ (puede_bajar('historia-del-ajedrez')).
 *
 * Solo entran las partidas NUMERADAS del libro («12: Hastings»), con su
 * número: las que el libro trae sin número son fragmentos de teoría o de
 * análisis. Cada partida se juega entera con chess.js desde su posición
 * inicial (o su FEN, si el libro arranca a mitad de partida): si una sola
 * jugada no es legal, el generador se detiene. Ninguna posición se inventa.
 *
 * Ver «La historia del ajedrez» en docs/decisiones/cursos-y-material.md.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { Chess } = require("chess.js");
const L = require("./pgn-libro");
const T = require("./textos");

const RAIZ = path.resolve(__dirname, "..", "..");
const SALIDA = path.join(RAIZ, "material", "historia-del-ajedrez", "historia.json");
const PRINCIPALES_SIN_NUMERO = new Set(["Tigran the Ninth", "Boris the Tenth"]);
const IGNORAR = new Set(["About this Publication", "Introduction"]);

function fallar(msg) { console.error("✗ " + msg); process.exit(1); }

/* «McDonnell, A.» → «A. McDonnell»; «Fischer, RJ.» → «R. J. Fischer». */
/* Los que el PGN no trae como «Apellido, Inicial». */
const NOMBRES = { "Consultants": "el duque de Brunswick y el conde Isouard" };

function nombre(n) {
  if (NOMBRES[n.trim()]) return NOMBRES[n.trim()];
  const m = /^([^,]+),\s*(.+)$/.exec(n.trim());
  if (!m) return n.trim();
  let ini = m[2].trim();
  if (/^[A-Z]{2,3}\.?$/.test(ini)) ini = ini.replace(/\./g, "").split("").map((l) => l + ".").join(" ");
  else if (/^[A-Z][a-z]?$/.test(ini)) ini += "."; // «Lasker, Em» → «Em. Lasker»
  return ini + " " + m[1].trim();
}

function anio(fecha) { const m = /^(\d{4})/.exec(fecha || ""); return m ? Number(m[1]) : null; }

function leerTomo(dir, t) {
  const archivo = path.join(dir, `mgp${t}.pgn`);
  if (!fs.existsSync(archivo)) fallar(`No encuentro ${archivo}`);
  const regs = L.registros(L.normalizar(fs.readFileSync(archivo)));
  const capitulos = [];
  let cap = null, sec = null, esperada = 1;
  for (const r of regs) {
    const g = r.tags;
    const esEncabezado = !g.Black || g.Black === "?";
    if (esEncabezado) {
      const h = (g.White || "").trim();
      if (IGNORAR.has(h)) continue;
      if (/^\d+\s*:/.test(h) || PRINCIPALES_SIN_NUMERO.has(h)) {
        const texto = T.CAPITULOS[h];
        if (!texto) fallar(`Tomo ${t}: falta el capítulo «${h}» en textos.js`);
        cap = Object.assign({ id: `t${t}-c${capitulos.length + 1}` }, texto, { secciones: [] });
        capitulos.push(cap);
        sec = null;
      } else {
        if (!cap) fallar(`Tomo ${t}: la sección «${h}» viene antes de un capítulo`);
        const titulo = T.SECCIONES[h];
        if (!titulo) fallar(`Tomo ${t}: falta traducir la sección «${h}» en textos.js`);
        sec = { titulo, partidas: [] };
        cap.secciones.push(sec);
      }
      continue;
    }
    const num = /^(\d+)\s*[:.]\s*(.*)$/.exec(g.Event || "");
    if (!num) continue; // sin número: teoría o análisis del texto, no una partida del libro
    const n = Number(num[1]);
    if (n !== esperada) fallar(`Tomo ${t}: esperaba la partida ${esperada} y vino la ${n}`);
    esperada++;
    if (!cap) fallar(`Tomo ${t}: la partida ${n} viene antes de un capítulo`);
    if (!sec) { sec = { titulo: null, partidas: [] }; cap.secciones.push(sec); }

    const jugadas = L.lineaPrincipal(r.movetext);
    const ch = g.FEN ? new Chess(g.FEN) : new Chess();
    if (g.FEN && !ch.validate_fen(g.FEN).valid) fallar(`Tomo ${t}, partida ${n}: FEN inválido`);
    const san = [];
    for (const j of jugadas) {
      const m = ch.move(j, { sloppy: true });
      if (!m) fallar(`Tomo ${t}, partida ${n}: «${j}» no es legal después de ${san.join(" ")}`);
      san.push(m.san);
    }
    if (!san.length) fallar(`Tomo ${t}, partida ${n}: sin jugadas`);
    const p = {
      n,
      blancas: nombre(g.White),
      negras: nombre(g.Black),
      lugar: T.lugarEs(num[2].trim()),
      anio: anio(g.Date),
      resultado: g.Result && g.Result !== "*" ? g.Result : null,
      jugadas: san.join(" "),
    };
    if (g.FEN) p.fen = g.FEN;
    if (g.ECO && /^[A-E]\d\d$/.test(g.ECO)) p.eco = g.ECO;
    sec.partidas.push(p);
  }
  capitulos.forEach((c) => { c.secciones = c.secciones.filter((s) => s.partidas.length); });
  return { tomo: t, ...T.TOMOS[t], capitulos, total: esperada - 1 };
}

function main() {
  const dir = process.argv[2];
  if (!dir) fallar("Uso: node herramientas/historia-ajedrez/generar.js <carpeta-con-mgp1..4.pgn>");
  const tomos = [1, 2, 3, 4].map((t) => leerTomo(dir, t));
  const usados = new Set();
  tomos.forEach((tm) => tm.capitulos.forEach((c) => usados.add(c.titulo)));
  const sinUsar = Object.values(T.CAPITULOS).filter((c) => !usados.has(c.titulo));
  if (sinUsar.length) fallar("Capítulos de textos.js que no aparecen en los PGN: " + sinUsar.map((c) => c.titulo).join(", "));

  const datos = {
    titulo: "La historia del ajedrez",
    fuente: "Partidas de «Mis geniales predecesores», de Garry Kasparov (cuatro tomos), con la numeración del libro. El texto es un resumen de Ajedrez Integral.",
    introduccion: T.INTRODUCCION,
    campeones: T.CAMPEONES,
    tomos,
  };
  fs.mkdirSync(path.dirname(SALIDA), { recursive: true });
  fs.writeFileSync(SALIDA, JSON.stringify(datos) + "\n");
  const total = tomos.reduce((a, t) => a + t.total, 0);
  console.log(`✓ ${path.relative(RAIZ, SALIDA)}: ${tomos.length} tomos, ${tomos.reduce((a, t) => a + t.capitulos.length, 0)} capítulos, ${total} partidas (${tomos.map((t) => t.total).join(" + ")}), todas legales con chess.js`);
}

main();

/*! rev bfb5bbb0d2d82f9f */
