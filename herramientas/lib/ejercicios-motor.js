/* Lo que comparten los buscadores de «Ejercicios de la ronda»
 * (herramientas/centroamericano-ejercicios.js y metropolitano-ejercicios.js):
 * leer la base con la clave pública, hablar con Stockfish y esperar a Lichess.
 * Ver «Los ejercicios de la ronda» en docs/decisiones/juegos-y-torneos.md.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const RAIZ = path.join(__dirname, "..", "..");
// El Stockfish 19 del sitio: no hay que instalar nada.
const STOCKFISH_DEL_SITIO = path.join(RAIZ, "js/vendor/stockfish/stockfish-19-lite-single.js");

// La dirección y la clave pública de la base, de js/supabase-client.js (la
// clave «anon» es pública por diseño: lo que se lee lo decide la RLS).
function base() {
  const t = fs.readFileSync(path.join(RAIZ, "js/supabase-client.js"), "utf8");
  const url = (t.match(/SUPABASE_URL\s*=\s*"([^"]+)"/) || [])[1];
  const clave = (t.match(/SUPABASE_ANON_KEY\s*=\s*"([^"]+)"/) || [])[1];
  if (!url || !clave) throw new Error("No encontré la dirección de la base en js/supabase-client.js");
  return { url, clave };
}

// Stockfish: analizar(fen, multipv, profundidad) → [{ cp, mate, pv }], desde
// quien mueve. STOCKFISH dice cuál; si es un .js (el del sitio), corre con node.
function motor(profundidad) {
  const ruta = process.env.STOCKFISH || ["/usr/games/stockfish", "/usr/bin/stockfish", "/usr/local/bin/stockfish"].find((r) => fs.existsSync(r)) || "stockfish";
  const sf = /\.js$/.test(ruta) ? spawn(process.execPath, [ruta]) : spawn(ruta);
  sf.on("error", (e) => { console.error("No pude abrir Stockfish (" + ruta + "): " + e.message); process.exit(1); });
  let buf = "", espera = null;
  sf.stdout.on("data", (d) => { buf += d; if (espera && /bestmove/.test(buf)) { const t = buf; buf = ""; const e = espera; espera = null; e(t); } });
  sf.stdin.write("uci\nsetoption name Threads value 2\nsetoption name Hash value 128\n");
  let cola = Promise.resolve();
  function analizar(fen, mpv, hasta) {
    const prof = hasta || profundidad;
    const p = cola.then(() => new Promise((ok) => {
      buf = ""; espera = ok;
      sf.stdin.write("setoption name MultiPV value " + mpv + "\nposition fen " + fen + "\ngo depth " + prof + "\n");
    })).then((t) => {
      const res = [];
      t.split("\n").forEach((l) => {
        const m = l.match(/ depth (\d+) .*multipv (\d+) score (cp|mate) (-?\d+).* pv (.+)$/);
        if (m && +m[1] === prof) res[+m[2] - 1] = { cp: m[3] === "cp" ? +m[4] : null, mate: m[3] === "mate" ? +m[4] : null, pv: m[5].trim().split(/\s+/) };
      });
      return res.filter(Boolean);
    });
    cola = p.catch(() => {});
    return p;
  }
  analizar.cerrar = () => sf.kill();
  return analizar;
}

// Lichess contesta 429 cuando se le pide mucho seguido y pide esperar un
// minuto antes de volver a pedir. El 3 de noviembre eso tumbaba la vuelta
// entera después de la ronda 1, y como el archivo se escribía al final, no se
// publicaba ni la ronda que ya estaba lista.
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function conPaciencia(pedir, intentos = 4) {
  for (let i = 1; ; i++) {
    try { return await pedir(); } catch (e) {
      if (i >= intentos || !/ 429 /.test(String(e && e.message))) throw e;
      console.log("Lichess pidió esperar (429); se vuelve a intentar en " + (60 * i) + " s.");
      await espera(60000 * i);
    }
  }
}

module.exports = { base, motor, conPaciencia, STOCKFISH_DEL_SITIO };

/*! rev bfb5bbb0d2d82f9f */
