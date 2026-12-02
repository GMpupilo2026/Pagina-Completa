/* Verifica que el bot de Oscar no regale piezas por cortar la cuenta a mitad
 * de un cambio (el efecto horizonte; ver «La quiescencia» en js/bot-oscar.js).
 *
 *   node herramientas/verificar-bot-maestro-no-regala.js
 *
 * El 1/12/2026 Oscar vio que el nivel Maestro de bot.html regalaba piezas.
 * Eran dos cosas, y se comprueban las dos:
 *
 *  1. La búsqueda propia (la que usan las variantes, y el nivel Avanzado)
 *     contaba el material al llegar al fondo tal como quedaba: «la dama se
 *     come un peón defendido» valía un peón ganado, porque la recaptura
 *     quedaba un paso más allá. Con la búsqueda fija en UNA jugada —justo
 *     donde el horizonte muerde— el bot tiene que ver que la dama se pierde.
 *     Y sin `captura()` en el adaptador tiene que volver a la cuenta en seco
 *     de antes: así se sabe que es la quiescencia la que lo salva.
 *  2. En el ajedrez de siempre (Estándar, Niebla, A ciegas) el Maestro juega
 *     con el motor del bot de Oscar (js/chess-bot.js, Stockfish): bot.html
 *     tiene que cargarlo antes que js/bot.js, y bot.js tiene que preguntarle.
 *
 * Sin navegador: la parte de Stockfish se probó a mano en el navegador; acá
 * se comprueba que la conexión está hecha.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const RAIZ = path.resolve(__dirname, "..");
let Chess;
try {
  ({ Chess } = require(path.join(RAIZ, "node_modules/chess.js")));
} catch (e) {
  console.error("Falta chess.js. Corre:  npm install");
  process.exit(1);
}

let fallos = 0;
const comprobar = (cond, msg) => { if (!cond) fallos++; console.log((cond ? "  ok    " : "  FALLA ") + msg); };

const HTML = require("./lib/codigo-de-pagina").leer("bot.html");
function tramo(desde, hasta) {
  const a = HTML.indexOf(desde);
  const b = HTML.indexOf(hasta, a);
  if (a < 0 || b < 0) { console.error(`No encuentro "${desde}" en bot.html`); process.exit(1); }
  return HTML.slice(a, b);
}
const FUENTE_EVAL = tramo("const VALOR = {", "const MODALIDADES = {") + "\n" + tramo("function materialDeTablero(", "function adaptadorCrazyhouse(");
const { adaptadorChess } = new Function("Chess", FUENTE_EVAL + "\nreturn { adaptadorChess };")(Chess);

function cargarBot(profundidad) {
  const src = fs.readFileSync(path.join(RAIZ, "js/bot-oscar.js"), "utf8")
    .replace(/const PRESUPUESTO_MS = \{[^}]*\};/, "const PRESUPUESTO_MS = { 3: 600000, 4: 600000 };")
    .replace(/const PROFUNDIDAD_MAXIMA = \{[^}]*\};/, `const PROFUNDIDAD_MAXIMA = { 3: ${profundidad}, 4: ${profundidad} };`);
  const win = {};
  new Function("window", src)(win);
  return win.BotOscar;
}
const bot = cargarBot(1);

/* El mismo adaptador sin `captura()`, también en cada posición que se prueba
   desde él: quitársela solo a la raíz no alcanza, sus hijas la traerían. */
function sinCaptura(ad) {
  const c = Object.assign({}, ad);
  delete c.captura;
  c.probar = (j) => { const d = ad.probar(j); return d ? sinCaptura(d) : null; };
  return c;
}

function jugada(fen, quitarCaptura) {
  const ad = adaptadorChess(new Chess(fen));
  const j = bot.jugar(quitarCaptura ? sinCaptura(ad) : ad, 4);
  return j ? j.san : null;
}

console.log("1. La búsqueda sigue los cambios hasta el final (profundidad fija en 1)");
const CEBOS = [
  // La dama puede comerse un peón defendido por otro peón.
  { fen: "4k3/8/4p3/3p4/8/8/8/3QK3 w - - 0 1", mala: "Qxd5" },
  // La torre puede comerse un caballo defendido por un peón.
  { fen: "4k3/8/8/2p5/3n4/8/8/3RK3 w - - 0 1", mala: "Rxd4" },
  // Con negras: la dama se come un peón que defiende el caballo.
  { fen: "3qk3/8/8/8/3P4/5N2/8/4K3 b - - 0 1", mala: "Qxd4" },
];
for (const c of CEBOS) {
  const conQ = jugada(c.fen, false);
  comprobar(conQ && conQ !== c.mala, `${c.fen.split(" ")[0]}: no juega ${c.mala} (jugó ${conQ})`);
  // Sin captura() es la cuenta en seco: el bot muerde el cebo. Si no lo
  // mordiera, la prueba de arriba no estaría probando la quiescencia.
  comprobar(jugada(c.fen, true) === c.mala, `  …y sin captura() en el adaptador sí cae en ${c.mala} (la prueba prueba algo)`);
}

// Una captura buena no la deja de hacer por la quiescencia: la dama se come
// una torre que nadie defiende.
comprobar(jugada("4k3/8/8/3r4/8/8/8/3QK3 w - - 0 1", false) === "Qxd5", "una torre suelta sí se la come");

console.log("\n2. En el ajedrez de siempre, el Maestro usa el motor del bot de Oscar");
const posMotor = HTML.indexOf('src="js/chess-bot.js"'), posBot = HTML.indexOf('src="js/bot.js"');
comprobar(posMotor > 0 && posMotor < posBot, "bot.html carga js/chess-bot.js antes que js/bot.js");
const BOT_JS = fs.readFileSync(path.join(RAIZ, "js/bot.js"), "utf8");
comprobar(/MAESTRO_CON_MOTOR = \{[^}]*estandar: true[^}]*\}/.test(BOT_JS), "Estándar está en MAESTRO_CON_MOTOR");
comprobar(/await jugadaDelMaestro\(/.test(BOT_JS) && /OscarBot\.getMove\(/.test(BOT_JS), "turnoDelBot le pregunta al motor");

if (fallos) { console.log(`\n${fallos} comprobación(es) fallaron.`); process.exit(1); }
console.log("\nTodo en orden.");

/*! rev bfb5bbb0d2d82f9f */
