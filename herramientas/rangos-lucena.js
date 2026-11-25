#!/usr/bin/env node
/* Arma las posiciones de Lucena del examen de rango Dama o Rey
   (herramientas/rangos/lucena.json).

   La posición de Lucena: el rey blanco en la casilla de coronar, delante de su
   peón en séptima; el rey negro cortado por la torre blanca a dos columnas, y
   la torre negra dando jaques desde el otro lado. Se gana «construyendo el
   puente». Ninguna posición se inventa: el script arma las candidatas con esa
   forma (peones de b a g, el rey negro a uno u otro lado, en séptima u
   octava, y la torre negra en distintas columnas) y se queda SOLO con las que
   la tabla de finales de Lichess (tablebase.lichess.ovh, exacta hasta 7
   piezas) da como ganadas con blancas al mover, que no se resuelven en la
   primera jugada (la mejor no captura ni corona) y que piden trabajo (dtz de
   8 a 30). Lo que dijo la tabla queda guardado en el archivo: el verificador
   lo vuelve a exigir sin red, y examen-mate le pregunta a la misma tabla en
   cada jugada.

     node herramientas/rangos-lucena.js   # necesita red; escribe el archivo

   Ver «El examen de Dama o Rey» en docs/decisiones/puntos-y-premios.md. */

const fs = require("fs");
const path = require("path");
const RAIZ = path.join(__dirname, "..");
const { Chess } = require(path.join(RAIZ, "node_modules/chess.js"));
const DESTINO = path.join(RAIZ, "herramientas/rangos/lucena.json");
const COL = "abcdefgh";

function candidatas() {
    const out = [];
    for (let p = 1; p <= 6; p++) {                       // peón de b a g
        for (const lado of [1, -1]) {                    // el rey negro a la derecha o a la izquierda
            const kN = p + 2 * lado, tB = p + lado;
            if (kN < 0 || kN > 7) continue;
            for (const filaRey of [7, 8]) {
                for (let tN = 0; tN < 8; tN++) {         // la torre negra, del otro lado del peón
                    if (Math.sign(tN - p) !== -lado || Math.abs(tN - p) < 1) continue;
                    const piezas = {};
                    piezas[COL[p] + "8"] = "K"; piezas[COL[p] + "7"] = "P";
                    piezas[COL[tB] + "1"] = "R";
                    piezas[COL[kN] + filaRey] = "k"; piezas[COL[tN] + "2"] = "r";
                    if (Object.keys(piezas).length !== 5) continue;
                    let fen = "";
                    for (let r = 8; r >= 1; r--) {
                        let v = 0;
                        for (let c = 0; c < 8; c++) {
                            const x = piezas[COL[c] + r];
                            if (!x) { v++; continue; }
                            if (v) { fen += v; v = 0; }
                            fen += x;
                        }
                        if (v) fen += v;
                        if (r > 1) fen += "/";
                    }
                    fen += " w - - 0 1";
                    const g = new Chess();
                    if (!g.load(fen) || g.in_check() || g.game_over()) continue;
                    // El rey negro tampoco puede estar en jaque con negras al mover (posición ilegal).
                    if (new Chess(fen.replace(" w ", " b ")).in_check()) continue;
                    out.push(fen);
                }
            }
        }
    }
    return out;
}

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function tabla(fen) {
    for (let i = 0; i < 3; i++) {
        const r = await fetch("https://tablebase.lichess.ovh/standard?fen=" + encodeURIComponent(fen));
        if (r.ok) return r.json();
        await espera(2000 * (i + 1));
    }
    throw new Error("la tabla de Lichess no contestó: " + fen);
}

async function principal() {
    const elegidas = [];
    for (const fen of candidatas()) {
        const t = await tabla(fen);
        await espera(400);
        const mejor = t.moves && t.moves[0];
        if (t.category !== "win" || !mejor || mejor.zeroing || mejor.conversion) continue;
        if (!(t.dtz >= 8 && t.dtz <= 30)) continue;
        elegidas.push({ id: "lucena-" + fen.split(" ")[0].replace(/\//g, "-"), fen, tabla: { category: t.category, dtz: t.dtz, dtm: t.dtm, mejor: mejor.san } });
    }
    if (elegidas.length < 8) throw new Error("muy pocas posiciones de Lucena: " + elegidas.length);
    fs.writeFileSync(DESTINO, JSON.stringify({
        fuente: "Armadas por herramientas/rangos-lucena.js y confirmadas con la tabla de finales de Lichess (tablebase.lichess.ovh). No se editan a mano.",
        posiciones: elegidas,
    }, null, 1) + "\n");
    console.log(`escrito ${path.relative(RAIZ, DESTINO)}: ${elegidas.length} posiciones`);
}

if (require.main === module) principal().catch((e) => { console.error(e.message); process.exit(1); });
module.exports = { candidatas, DESTINO };

/*! rev bfb5bbb0d2d82f9f */
