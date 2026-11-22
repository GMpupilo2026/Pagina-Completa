/* Verifica la calibración y la lectura de js/lector-tablero.js (Notara) con
 * casillas como las de un tablero de vinilo de verdad. Sin navegador: las
 * casillas se arman con los números que se midieron en la foto de un torneo
 * (22/11): una vacía es lisa, una pieza crema sobre casilla crema apenas
 * cambia la luz pero sí el contorno, y la pieza de adelante se levanta sobre
 * la casilla de atrás y la ensucia. Con promedios, esas pocas vacías sucias
 * corrían el «vacía» hasta tapar las piezas claras sobre casilla clara. Ver
 * «La calibración que no se deja ensuciar» en
 * docs/decisiones/juegos-y-torneos.md.
 *
 *   node herramientas/verificar-lector-calibrar.js
 */
"use strict";
const { Chess } = require("chess.js");
const L = require("../js/lector-tablero.js").LectorTablero;

let fallos = 0;
function igual(nombre, hallado, esperado) {
  const ok = JSON.stringify(hallado) === JSON.stringify(esperado);
  if (!ok) fallos++;
  console.log((ok ? "  ✓ " : "  ✗ ") + nombre + (ok ? "" : " — hallado " + JSON.stringify(hallado) + ", se esperaba " + JSON.stringify(esperado)));
}

let s = 11;
const azar = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
const oscura = (k) => ((k >> 3) + (k & 7)) % 2 === 0;
const FONDO = { true: 100, false: 203 }; // verde y crema, como en la foto
/* Una casilla de 8 × 8 puntos. `que`: «.» vacía, «B» o «N» con su pieza (un
 * disco en el medio con brillo arriba y sombra abajo), y `sucia`: la pieza de
 * adelante («B» o «N») tapando la mitad de abajo. */
function casilla(k, que, sucia) {
  const fondo = FONDO[oscura(k)], P = new Float32Array(64);
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
    let v = fondo + (azar() - 0.5) * 4;
    const d = Math.hypot(i - 3.5, j - 3.5);
    // La crema sobre crema: casi la misma luz, con brillo y sombra (lo que se midió: 180 a 228 sobre 203).
    if (que === "B" && d < 3.2) v = 205 + (j < 3 ? 20 : j > 5 ? -22 : 0) + (azar() - 0.5) * 10;
    if (que === "N" && d < 3.2) v = 40 + (j < 3 ? 25 : 0) + (azar() - 0.5) * 10;
    if (sucia && j >= 4 && i >= 2 && i <= 5) v = sucia === "B" ? 225 + (azar() - 0.5) * 12 : 38 + (azar() - 0.5) * 12;
    P[j * 8 + i] = v;
  }
  return P;
}
// La de adelante de cada casilla: la de la fila de abajo (la cámara mira desde las blancas).
const FRENTE = Array.from({ length: 64 }, (_, k) => (k >= 8 ? [k - 8] : []));
function tablero(posicion) {
  const todas = [];
  for (let k = 0; k < 64; k++) {
    const adelante = k >= 8 && posicion[k - 8] !== "." ? posicion[k - 8] : null;
    todas.push(casilla(k, posicion[k], posicion[k] === "." ? adelante : null));
  }
  todas.frente = FRENTE;
  return todas;
}
const mal = (lectura, posicion) => L.diferentes(lectura, posicion, FRENTE);

console.log("Calibrar con la posición inicial, con la fila 3 ensuciada por los peones");
const inicial = L.INICIAL, t0 = tablero(inicial), cal = L.calibrar(t0, inicial);
{
  const det = L.leerDetalle(t0, cal);
  igual("lee las 64 casillas de la posición inicial", mal(det.lectura, inicial), []);
  igual("las vacías detrás de los peones blancos quedan marcadas «puede ser la de adelante»", det.lectura.slice(16, 24), "bbbbbbbb");
  igual("y una vez asentadas con la partida, son vacías", L.asentar(det.lectura, inicial, FRENTE).slice(16, 24), "........");
  igual("el «vacía» aprendido es liso, no el de las ensuciadas", [cal["."].true.borde < 4, cal["."].false.borde < 4], [true, true]);
  igual("las blancas se aprenden más claras que las negras", [cal.blanca.true > cal.negra.true, cal.blanca.false > cal.negra.false], [true, true]);
}

console.log("\nUna partida, con la calibración de la inicial");
{
  const j = new Chess();
  let errores = 0, anotadas = 0, total = 0, sinRef = 0;
  // Como en la página: de cada posición quieta se guarda cómo se veía cada casilla.
  let ref = { puntos: L.leerDetalle(t0, cal).puntos, pos: inicial };
  for (const san of ["d4", "f5", "Nf3", "Nf6", "Bf4", "e6", "e3", "Be7", "Bd3", "O-O", "O-O", "d6", "c4", "Nc6", "Nc3", "Qe8"]) {
    const antes = new Chess(j.fen());
    j.move(san);
    const pos = L.esperada(j), todas = tablero(pos), det = L.leerDetalle(todas, cal, ref);
    errores += mal(det.lectura, pos).length;
    const r = L.decidir(antes, det.lectura, det.seguridad, { frente: FRENTE, cambio: det.cambio });
    total++;
    if (r && r.jugadas && r.jugadas.length === 1 && r.jugadas[0] === san) anotadas++;
    const solo = L.leerDetalle(todas, cal), r2 = L.decidir(antes, solo.lectura, solo.seguridad, { frente: FRENTE });
    if (r2 && r2.jugadas && r2.jugadas.length === 1 && r2.jugadas[0] === san) sinRef++;
    ref = { puntos: L.leerDetalle(todas, cal).puntos, pos };
  }
  igual("ninguna casilla mal leída en 16 posiciones (piezas crema sobre crema incluidas)", errores, 0);
  igual("y anota las 16 jugadas, una por una", [anotadas, total], [16, 16]);
  igual("sin saber cómo se veía antes, varias se confunden con «la de adelante» (por eso se guarda)", sinRef < 16, true);
}

console.log("\nLo que se confundía");
{
  // Sale el caballo de g1: g1 queda vacía. Y un peón llega detrás de otro del mismo color.
  const j = new Chess(); j.move("Nf3");
  const ref = { puntos: L.leerDetalle(t0, cal).puntos, pos: inicial };
  const pos = L.esperada(j), det = L.leerDetalle(tablero(pos), cal, ref);
  igual("la casilla que dejó el caballo se lee vacía", det.lectura[6], ".");
  igual("f3, que cambió sin que cambiara f2, es una pieza y no «la de adelante»", det.lectura[21], "B");
  igual("h3, que no cambió, sigue vacía aunque esté ensuciada por h2", det.lectura[23], ".");
  igual("y la jugada sale sola: Cf3, no Ch3", (L.decidir(new Chess(), det.lectura, det.seguridad, { frente: FRENTE, cambio: det.cambio }) || {}).jugadas, ["Nf3"]);
  /* Un peón que avanza una casilla y no ensucia la de atrás: e2 queda con la
   * sombra del rey («b») y e3 se ve como antes se veía la sombra del peón
   * («b»). Leído así, «no pasó nada» lo explica igual de bien; lo que lo
   * decide es que e2 y e3 CAMBIARON y eso alguien lo tiene que explicar. */
  const visto = inicial.split(""); visto[12] = "b"; visto[20] = "b";
  const seg = new Float32Array(64).fill(1), cambio = new Uint8Array(64); cambio[12] = 1; cambio[20] = 1;
  igual("un cambio tiene que quedar explicado: e2 y e3 cambiaron, fue e3", (L.decidir(new Chess(), visto.join(""), seg, { frente: FRENTE, cambio }) || {}).jugadas, ["e3"]);
  igual("sin saber qué cambió, eso mismo no se anota (se ve igual que no haber jugado)", L.decidir(new Chess(), visto.join(""), seg, { frente: FRENTE }), null);
  // Una pieza crema sobre casilla crema en el medio del tablero, sola.
  const sola = ".".repeat(27) + "B" + ".".repeat(36); // d4 es oscura; e4 (28) clara
  const clara = ".".repeat(28) + "B" + ".".repeat(35);
  igual("una pieza crema sola sobre casilla crema se ve", L.asentar(L.leer(tablero(clara), cal), clara, FRENTE)[28], "B");
  igual("y sobre casilla verde también", L.asentar(L.leer(tablero(sola), cal), sola, FRENTE)[27], "B");
  igual("un tablero vacío se lee vacío", L.leer(tablero(".".repeat(64)), cal), ".".repeat(64));
}

console.log(fallos ? "\n" + fallos + " comprobaciones fallaron." : "\nTodo bien.");
process.exit(fallos ? 1 : 0);

/*! rev bfb5bbb0d2d82f9f */
