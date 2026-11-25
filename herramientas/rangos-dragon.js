#!/usr/bin/env node
/* Arma las posiciones de los dos finales del examen de rango Dragón
   (herramientas/rangos/dragon.json), confirmadas con la tabla de finales de
   Lichess (tablebase.lichess.ovh, exacta hasta 7 piezas).

   - Dama contra peón en séptima («qp», se gana con blancas): el peón negro a
     un paso de coronar, apoyado por su rey, y la dama y el rey blancos lejos.
     Se queda con las que la tabla da ganadas, sin resolverse en la primera
     jugada (la mejor no captura) y con trabajo (dtz de 8 a 40). Los peones de
     alfil y de torre suelen ser tablas: la tabla los descarta sola.
   - La defensa de Philidor («phil», se salva con negras): torre contra torre
     y peón, el peón blanco en quinta con su rey al lado, el rey negro en la
     casilla de coronar (o al lado) y la torre negra en su tercera fila. Se
     queda con las que la tabla da TABLAS con negras al mover y donde pocas
     jugadas salvan (de 1 a 6): si casi todo salva, no hay nada que saber.

   Ninguna posición se inventa: el script arma candidatas con esa forma y la
   tabla decide. Lo que dijo queda guardado en el archivo, el verificador lo
   vuelve a exigir sin red, y examen-mate le pregunta a la misma tabla en
   cada jugada.

     node herramientas/rangos-dragon.js   # necesita red; escribe el archivo

   Ver «El examen de Dragón» en docs/decisiones/puntos-y-premios.md. */

const fs = require("fs");
const path = require("path");
const RAIZ = path.join(__dirname, "..");
const { Chess } = require(path.join(RAIZ, "node_modules/chess.js"));
const DESTINO = path.join(RAIZ, "herramientas/rangos/dragon.json");
const COL = "abcdefgh";
const sq = (c, r) => COL[c] + r;

function fenDe(piezas, turno) {
    let fen = "";
    for (let r = 8; r >= 1; r--) {
        let v = 0;
        for (let c = 0; c < 8; c++) {
            const x = piezas[sq(c, r)];
            if (!x) { v++; continue; }
            if (v) { fen += v; v = 0; }
            fen += x;
        }
        if (v) fen += v;
        if (r > 1) fen += "/";
    }
    return fen + " " + turno + " - - 0 1";
}
// Legal con ese turno y sin jaque al que no mueve (ni al que mueve: posición de examen tranquila).
function legal(fen) {
    const g = new Chess();
    if (!g.load(fen) || g.in_check() || g.game_over()) return false;
    const otro = fen.replace(/ ([wb]) /, (_, t) => " " + (t === "w" ? "b" : "w") + " ");
    const h = new Chess();
    return h.load(otro) && !h.in_check();
}

function candidatasQP() {
    const out = [];
    for (const p of [1, 2, 3, 4, 5, 6]) {                       // peón negro en segunda, de b a g
        const peon = sq(p, 2);
        for (const [dc, dr] of [[-1, 1], [1, 1], [-1, 2], [1, 2], [0, 3]]) {   // el rey negro lo apoya
            const kc = p + dc, kr = dr;
            if (kc < 0 || kc > 7) continue;
            for (const dama of ["h8", "a8", "h5", "a5"]) {
                for (const rey of ["h8", "a8", "e8", "h6", "a6"]) {
                    const piezas = {};
                    piezas[peon] = "p"; piezas[sq(kc, kr)] = "k"; piezas[dama] = "Q"; piezas[rey] = "K";
                    if (Object.keys(piezas).length !== 4) continue;
                    const fen = fenDe(piezas, "w");
                    if (legal(fen)) out.push(fen);
                }
            }
        }
    }
    return out;
}

function candidatasPhil() {
    const out = [];
    for (let p = 1; p <= 6; p++) {                              // peón blanco en quinta, de b a g
        for (const lado of [-1, 1]) {                           // el rey blanco al lado del peón
            const kb = p + lado;
            if (kb < 0 || kb > 7) continue;
            for (const kn of [p, p - 1, p + 1]) {               // el rey negro en la casilla de coronar o al lado
                if (kn < 0 || kn > 7) continue;
                for (let tn = 0; tn < 8; tn++) {                // la torre negra en su tercera fila (la sexta)
                    if (Math.abs(tn - p) < 2 || Math.abs(tn - kb) < 1) continue;
                    for (const tb of ["a7", "h7", "a1", "h1"]) {   // la torre blanca
                        const piezas = {};
                        piezas[sq(p, 5)] = "P"; piezas[sq(kb, 5)] = "K"; piezas[sq(kn, 8)] = "k";
                        piezas[sq(tn, 6)] = "r"; piezas[tb] = "R";
                        if (Object.keys(piezas).length !== 5) continue;
                        const fen = fenDe(piezas, "b");
                        if (legal(fen)) out.push(fen);
                    }
                }
            }
        }
    }
    return out;
}

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function tabla(fen) {
    for (let i = 0; i < 4; i++) {
        const r = await fetch("https://tablebase.lichess.ovh/standard?fen=" + encodeURIComponent(fen));
        if (r.ok) return r.json();
        await espera(3000 * (i + 1));
    }
    throw new Error("la tabla de Lichess no contestó: " + fen);
}
const id = (pre, fen) => pre + "-" + fen.split(" ")[0].replace(/\//g, "-");

async function principal() {
    const qp = [], phil = [];
    for (const fen of candidatasQP()) {
        const t = await tabla(fen); await espera(350);
        const mejor = t.moves && t.moves[0];
        if (t.category !== "win" || !mejor || mejor.zeroing || !(t.dtz >= 8 && t.dtz <= 40)) continue;
        qp.push({ id: id("qp", fen), fen, tabla: { category: t.category, dtz: t.dtz, dtm: t.dtm, mejor: mejor.san } });
    }
    for (const fen of candidatasPhil()) {
        const t = await tabla(fen); await espera(350);
        if (t.category !== "draw") continue;
        // Con negras al mover, la categoría de cada jugada es la de las BLANCAS después de
        // ella: salvan las que las dejan sin ganar («draw», o ganar solo pasadas las 50 jugadas).
        const salvan = (t.moves || []).filter((m) => ["draw", "loss", "blessed-loss", "cursed-win"].includes(m.category));
        if (salvan.length < 1 || salvan.length > 6) continue;
        phil.push({ id: id("phil", fen), fen, tabla: { category: t.category, salvan: salvan.map((m) => m.san), jugadas: t.moves.length } });
    }
    if (qp.length < 8 || phil.length < 8) throw new Error(`muy pocas posiciones: ${qp.length} de dama contra peón y ${phil.length} de Philidor`);
    fs.writeFileSync(DESTINO, JSON.stringify({
        fuente: "Armadas por herramientas/rangos-dragon.js y confirmadas con la tabla de finales de Lichess (tablebase.lichess.ovh). No se editan a mano.",
        qp, phil,
    }, null, 1) + "\n");
    console.log(`escrito ${path.relative(RAIZ, DESTINO)}: ${qp.length} de dama contra peón y ${phil.length} de Philidor`);
}

if (require.main === module) principal().catch((e) => { console.error(e.message); process.exit(1); });
module.exports = { candidatasQP, candidatasPhil, DESTINO };

/*! rev bfb5bbb0d2d82f9f */
