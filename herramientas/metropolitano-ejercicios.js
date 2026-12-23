#!/usr/bin/env node
/* «Ejercicios de la ronda» del Metropolitano 2026: los busca y los deja en
 * data/metropolitano-ejercicios.json, que lee la página
 * (js/metropolitano-ejercicios.js). Lo corre solo, durante el torneo,
 * .github/workflows/metropolitano-ejercicios.yml. Ver «Los ejercicios de la
 * ronda» en docs/decisiones/juegos-y-torneos.md.
 *
 *   node herramientas/metropolitano-ejercicios.js
 *        [--ronda N] [--categoria A|B|U14]   volver a buscar esa ronda
 *        [--enlace <transmisión>] [--ensayo] probar con otra transmisión
 *        [--archivo otro.json] [--resumen archivo.md] [--profundidad 18]
 *
 * No hay que instalar nada: chess.js y Stockfish 19 son los del sitio.
 *
 * 1. De dónde salen las partidas: de las transmisiones de Lichess que hay en
 *    «Torneos» (salas_torneo): los enlaces de la sala del Metropolitano y las
 *    salas que «Pareo para DGT» crea solas, que llevan la clasificación de
 *    chess-results de su torneo (así se sabe cuáles son del Metropolitano).
 * 2. Cada categoría va por su cuenta: la U14 empieza un día después que el A y
 *    el B, y esperar a las tres dejaría sus rondas sin publicar.
 * 3. Una ronda está lista cuando terminaron todas sus partidas. Si alguna se
 *    quedó sin resultado, se publica pasado de sobra lo que dura la ronda, y
 *    SOLO con las partidas terminadas: de una que se está jugando no sale nada.
 *    Antes de la hora oficial de la ronda tampoco: un ensayo de la
 *    transmisión, con partidas simuladas, no se publica nunca.
 * 4. La evaluación de cada jugada es la de Lichess si la trae y, si no, la de
 *    Stockfish: Lichess no siempre evalúa una transmisión.
 * 5. js/ejercicios-partidas.js elige las posiciones y Stockfish confirma que
 *    hay UNA sola jugada que gana. Quedan hasta 5 por categoría.
 * 6. Nada de quién jugó: solo la categoría y, si en la partida se jugó la
 *    jugada buena, el apellido de quien la encontró.
 */
"use strict";
const fs = require("fs");
const path = require("path");

const RAIZ = path.join(__dirname, "..");
const { Chess } = require(path.join(RAIZ, "js/vendor/chess.js"));
const L = require(path.join(RAIZ, "js/lichess-transmision.js"));
const E = require(path.join(RAIZ, "js/ejercicios-partidas.js"));
const R = require(path.join(RAIZ, "js/metropolitano-reglas.js"));
const { base, motor, conPaciencia, STOCKFISH_DEL_SITIO } = require("./lib/ejercicios-motor.js");

const SALA = "metropolitano-2026";          // la clave de la sala en salas_torneo
const CATEGORIAS = ["A", "B", "U14"];       // el blitz no: 3 minutos no dan para esto
const POR_CATEGORIA = 5;
const CANDIDATAS_MAX = 60;
const PROFUNDIDAD_EVAL = 11;                // solo para encontrar dónde hubo un error
const HORA = 3600000;
const MARGEN = 2 * HORA;                    // después de lo que dura la ronda, no se espera más

// «XLVII Metropolitano International Tournament A 2026» → «A»; «… Sub-14 2026» → «U14».
// La «a» minúscula de una frase no cuenta; el blitz, «BLITZ»; si no se sabe, «».
function categoriaDe(texto) {
  const t = String(texto || "");
  if (/\bblitz\b/i.test(t)) return "BLITZ";
  if (/\b(?:U|Sub)[\s-]*14\b/i.test(t)) return "U14";
  const m = t.match(/(?:^|[^A-Za-zÀ-ÿ0-9])([AB])(?![A-Za-zÀ-ÿ0-9])/);
  return m ? m[1] : "";
}

// Las transmisiones del Metropolitano que dicen las salas:
// [{ enlace: { id, es }, categoria, texto }]; la categoría, si la sala la dice.
function transmisiones(salas) {
  const out = [];
  const poner = (enlace, categoria, texto) => { if (enlace && !out.some((x) => x.enlace.id === enlace.id)) out.push({ enlace, categoria, texto: texto || "" }); };
  (salas || []).forEach((s) => {
    if (s.clave === SALA) (Array.isArray(s.enlaces) ? s.enlaces : []).forEach((e) => poner(L.idDeEnlace(e && e.url), "", e && e.texto));
  });
  (salas || []).forEach((s) => {
    if (s.tipo !== "lichess" || !/^[A-Za-z0-9]{8}$/.test(s.lichess_id || "")) return;
    const urls = (Array.isArray(s.pizarras) ? s.pizarras : []).map((p) => String((p && p.url) || "")).join(" ");
    const cat = CATEGORIAS.find((c) => new RegExp("tnr" + R.TORNEOS[c].chessResults + "\\b").test(urls));
    if (cat) poner({ id: s.lichess_id, es: "torneo" }, cat, s.nombre);
  });
  return out;
}

async function salas() {
  const b = base();
  const res = await fetch(b.url + "/rest/v1/salas_torneo?select=clave,nombre,tipo,lichess_id,enlaces,pizarras", { headers: { apikey: b.clave, Authorization: "Bearer " + b.clave } });
  if (!res.ok) throw new Error("La base respondió " + res.status + " al leer las salas");
  return res.json();
}

// ¿Ya se puede publicar? "no" (todavía no), "si" (terminó) o "tarde" (se acabó
// la espera: solo con las terminadas). `juegos` son los de la ronda.
function lista(categoria, ronda, juegos, ahora, ensayo) {
  if (!ensayo) {
    const oficial = R.rondas(categoria)[ronda - 1];
    if (!oficial || ahora < Date.parse(oficial.inicio)) return "no";
    if (juegos.length && juegos.every((g) => g.resultado)) return "si";
    return ahora > Date.parse(oficial.fin) + MARGEN && juegos.some((g) => g.resultado) ? "tarde" : "no";
  }
  return juegos.some((g) => g.resultado) ? "si" : "no";
}

// La evaluación de las jugadas que no la traen, desde las blancas y en la misma
// escala de Lichess (js/lichess-transmision.js: un mate en 3 es 97).
async function evaluar(juegos, analizar) {
  for (const g of juegos) {
    if (!g.jugadas.length || g.jugadas.filter((j) => j.eval != null).length / g.jugadas.length >= 0.8) continue;
    for (const j of g.jugadas) {
      if (j.eval != null) continue;
      const p = new Chess(j.fen);
      const blancas = p.turn() === "w" ? 1 : -1;
      if (p.in_checkmate()) { j.eval = -100 * blancas; continue; }
      if (p.game_over()) { j.eval = 0; continue; }
      const l = (await analizar(j.fen, 1, PROFUNDIDAD_EVAL))[0];
      if (l) j.eval = blancas * (l.mate != null ? (l.mate > 0 ? 100 - l.mate : -100 - l.mate) : l.cp / 100);
    }
  }
}

// Los ejercicios de unas partidas, con lo único que se publica de cada uno.
async function ejerciciosDe(juegos, categoria, analizar, cuantos) {
  const terminadas = juegos.filter((g) => g.resultado && g.jugadas.length);
  terminadas.forEach((g) => { g.categoria = categoria; });
  await evaluar(terminadas, analizar);
  const cands = E.candidatas(terminadas).slice(0, CANDIDATAS_MAX);
  const ok = [];
  for (const c of cands) { const e = await E.verificar(c, analizar, { Chess }); if (e) ok.push(e); }
  const elegidos = E.elegir(ok, cuantos).map((e) => {
    const x = { categoria: e.categoria, fen: e.fen, solucion: e.solucion, despues: e.despues, tema: e.tema.tipo };
    if (e.tema.tipo === "mate") x.mate = e.tema.n;
    if (e.logro) x.logro = e.logro;
    return x;
  });
  return { elegidos, partidas: terminadas.length, revisadas: cands.length, buenas: ok.length };
}

// Los de una categoría entran al final de su ronda (o reemplazan a los suyos):
// los que alguien ya vio no cambian de número.
function guardar(datos, ronda, categoria, elegidos) {
  const k = String(ronda);
  datos.rondas[k] = (datos.rondas[k] || []).filter((e) => e.categoria !== categoria).concat(elegidos);
  if (!datos.rondas[k].length) delete datos.rondas[k];
  datos.hechas[categoria] = [...new Set((datos.hechas[categoria] || []).concat(ronda))].sort((a, b) => a - b);
}

// El archivo, siempre igual de ordenado: un ejercicio por línea.
function texto(datos) {
  const rondas = Object.keys(datos.rondas).map(Number).sort((a, b) => a - b);
  const hechas = CATEGORIAS.filter((c) => (datos.hechas[c] || []).length).map((c) => JSON.stringify(c) + ": " + JSON.stringify(datos.hechas[c]));
  return "{\n  \"sala\": \"" + SALA + "\",\n  \"hechas\": {" + (hechas.length ? " " + hechas.join(", ") + " " : "") + "},\n  \"rondas\": {" +
    rondas.map((n) => "\n    \"" + n + "\": [" + datos.rondas[n].map((e) => "\n      " + JSON.stringify(e)).join(",") + "\n    ]").join(",") + (rondas.length ? "\n  " : "") + "}\n}\n";
}

function arg(nombre, defecto) {
  const i = process.argv.indexOf("--" + nombre);
  return i === -1 ? defecto : process.argv[i + 1];
}

async function main() {
  const archivo = path.resolve(arg("archivo", path.join(RAIZ, "data/metropolitano-ejercicios.json")));
  const ensayo = process.argv.includes("--ensayo");
  const soloRonda = Number(arg("ronda", 0)) || 0, soloCategoria = arg("categoria", "");
  const resumen = [];
  let datos;
  // Solo se empieza de cero si el archivo no existe: uno roto no se pisa.
  try { datos = JSON.parse(fs.readFileSync(archivo, "utf8")); } catch (e) { if (e.code !== "ENOENT") throw e; datos = {}; }
  datos.rondas = datos.rondas || {};
  datos.hechas = datos.hechas || {};

  const fuentes = arg("enlace") ? [{ enlace: L.idDeEnlace(arg("enlace")), categoria: soloCategoria, texto: "" }].filter((x) => x.enlace) : transmisiones(await salas());
  if (!fuentes.length) { console.log("Todavía no hay una transmisión de Lichess del Metropolitano en «Torneos»: nada que buscar."); return; }

  const torneos = new Map();
  for (const f of fuentes) {
    const ev = await conPaciencia(() => L.torneosDelEvento(f.enlace));
    ev.torneos.forEach((t) => {
      if (ensayo && t.id !== f.enlace.id) return;    // un ensayo mira solo el torneo del enlace
      const solo = ev.torneos.length === 1 || ensayo;
      const categoria = (solo && f.categoria) || categoriaDe(t.nombre) || (solo ? categoriaDe(f.texto) : "");
      if (CATEGORIAS.includes(categoria) && !torneos.has(t.id)) torneos.set(t.id, { id: t.id, nombre: t.nombre, categoria });
      else if (!categoria) console.log("No sé de qué categoría es la transmisión «" + t.nombre + "»: se salta.");
    });
  }

  let analizar = null, fallo = null;
  const ahora = Date.now();
  try {
    for (const t of torneos.values()) {
      try {
        const rondas = (await conPaciencia(() => L.rondas(t.id))).rondas;
        for (const r of rondas.sort((a, b) => a.numero - b.numero)) {
          const n = r.numero;
          if (soloCategoria && t.categoria !== soloCategoria) continue;
          if (soloRonda ? n !== soloRonda : (datos.hechas[t.categoria] || []).includes(n)) continue;
          const oficial = R.rondas(t.categoria)[n - 1];
          if (!ensayo && (!oficial || ahora < Date.parse(oficial.inicio))) continue;
          const juegos = L.leerPgn(await conPaciencia(() => L.pgn(r.id)), Chess);
          const estado = lista(t.categoria, n, juegos, ahora, ensayo);
          const nombre = "Ronda " + n + " del " + R.TORNEOS[t.categoria].nombre;
          if (estado === "no") { console.log(nombre + ": todavía se juega (" + juegos.filter((g) => g.resultado).length + " de " + juegos.length + " partidas terminadas)."); continue; }
          analizar = analizar || motor(Number(arg("profundidad", 18)));
          const x = await ejerciciosDe(juegos, t.categoria, analizar, POR_CATEGORIA);
          guardar(datos, n, t.categoria, x.elegidos);
          fs.writeFileSync(archivo, texto(datos));   // ya queda guardada, aunque falle la siguiente
          const linea = nombre + ": " + x.partidas + " partidas, " + x.revisadas + " posiciones revisadas, " + x.buenas + " con una sola jugada que gana; se publican " + x.elegidos.length + ".";
          console.log(linea);
          resumen.push("- " + linea);
        }
      } catch (e) {
        console.error(R.TORNEOS[t.categoria].nombre + ": no se pudo buscar (" + (e && e.message) + "); queda para la vuelta siguiente.");
        fallo = fallo || e;
      }
    }
  } finally { if (analizar) analizar.cerrar(); }

  const r = arg("resumen");
  if (r && resumen.length) fs.appendFileSync(r, "Ejercicios de la ronda del Metropolitano 2026, buscados en las partidas de Lichess y confirmados con Stockfish.\n\n" + resumen.join("\n") + "\n");
  if (fallo && !resumen.length) throw fallo;
}

module.exports = { categoriaDe, transmisiones, lista, evaluar, ejerciciosDe, guardar, texto, CATEGORIAS, POR_CATEGORIA };
if (require.main === module) {
  if (!process.env.STOCKFISH) process.env.STOCKFISH = STOCKFISH_DEL_SITIO;
  main().catch((e) => { console.error(e); process.exit(1); });
}

/*! rev bfb5bbb0d2d82f9f */
