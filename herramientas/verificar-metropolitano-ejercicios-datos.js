/* «Ejercicios de la ronda» del Metropolitano 2026, sin navegador: lo publicado
 * (data/metropolitano-ejercicios.json) y el buscador
 * (herramientas/metropolitano-ejercicios.js).
 *
 * Se publican solos: si una solución no es legal, el ejercicio no se puede
 * resolver; si se cuela un nombre, alguien ve publicado cómo perdió; y si se
 * mira una partida sin terminar, se le estaría soplando a quien la juega. Nada
 * de eso da error. Lo corre el flujo antes de abrir su PR, y el CI. La página la
 * prueba verificar-metropolitano-ejercicios.js.
 *
 *   node herramientas/verificar-metropolitano-ejercicios-datos.js
 */
"use strict";
const fs = require("fs");
const path = require("path");

const RAIZ = path.join(__dirname, "..");
const { Chess } = require(path.join(RAIZ, "js/vendor/chess.js"));
const L = require(path.join(RAIZ, "js/lichess-transmision.js"));
const M = require("./metropolitano-ejercicios.js");
const { problemas } = require("./lib/ejercicios-revisar.js");

let fallos = 0;
function ok(nombre, cond, detalle) {
  if (cond) console.log("  ✓ " + nombre);
  else { fallos++; console.log("  ✗ " + nombre + (detalle ? " — " + String(detalle).slice(0, 600) : "")); }
}
const REGLA = { categoria: /^(A|B|U14)$/, maximo: M.CATEGORIAS.length * M.POR_CATEGORIA };

console.log("1. Lo publicado");
const crudo = fs.readFileSync(path.join(RAIZ, "data/metropolitano-ejercicios.json"), "utf8");
const real = JSON.parse(crudo);
ok("cada ejercicio es legal, con su línea, y sin nombres", !problemas(real, REGLA).length, problemas(real, REGLA).join(" | "));
ok("el archivo trae solo la sala, las rondas hechas y los ejercicios",
  JSON.stringify(Object.keys(real)) === '["sala","hechas","rondas"]' && real.sala === "metropolitano-2026" &&
  Object.entries(real.hechas).every(([c, l]) => M.CATEGORIAS.includes(c) && l.every((n) => Number.isInteger(n) && n >= 1 && n <= 9)));
ok("toda ronda con ejercicios de una categoría está anotada como hecha",
  Object.entries(real.rondas).every(([n, l]) => l.every((e) => (real.hechas[e.categoria] || []).includes(Number(n)))));
const PRUEBA = JSON.parse(fs.readFileSync(path.join(__dirname, "datos/metropolitano-ejercicios-prueba.json"), "utf8"));
ok("los de prueba también son legales", !problemas(PRUEBA, REGLA).length, problemas(PRUEBA, REGLA).join(" | "));
const roto = JSON.parse(JSON.stringify(PRUEBA));
roto.rondas["3"][0].logro = "Mora Vargas, Ana";
roto.rondas["3"][1].solucion = ["a1a8"];
roto.rondas["3"][2].blancas = "Alguien";
roto.rondas["3"][3].categoria = "U14F";
const pr = problemas(roto, REGLA).join(" | ");
ok("y salta con un nombre entero, una jugada ilegal, el nombre de un jugador o una categoría que no existe",
  /logro/.test(pr) && /ilegal/.test(pr) && /blancas/.test(pr) && /categoría «U14F»/.test(pr), pr);

console.log("2. De qué torneo son las partidas");
const cat = M.categoriaDe;
ok("la categoría, por el nombre que tienen los torneos en chess-results",
  cat("XLVII Metropolitano International Tournament A 2026") === "A" && cat("XLVII Metropolitano International Tournament B 2026") === "B" &&
  cat("XLVII Metropolitano International Tournament Sub-14 2026") === "U14" && cat("Metropolitano U14") === "U14");
ok("el blitz va aparte, y una «a» suelta en una frase no es el A",
  cat("XLVII Metropolitano Blitz 2026") === "BLITZ" && cat("Partidas en vivo, ronda a ronda") === "" && cat("") === "");
const T = require(path.join(RAIZ, "js/metropolitano-reglas.js")).TORNEOS;
const pizarra = (c) => [{ titulo: "Clasificación", url: "https://chess-results.com/tnr" + T[c].chessResults + ".aspx?lan=2" }];
const tr = M.transmisiones([
  { clave: "otro", tipo: "lichess", lichess_id: "zzzzzzzz", pizarras: [{ url: "https://chess-results.com/tnr1.aspx" }], enlaces: [] },
  { clave: "metro-u14", tipo: "lichess", lichess_id: "cccccccc", pizarras: pizarra("U14"), enlaces: [] },
  { clave: "metro-blitz", tipo: "lichess", lichess_id: "dddddddd", pizarras: pizarra("BLITZ"), enlaces: [] },
  { clave: "metro-a", tipo: "lichess", lichess_id: "aaaaaaaa", pizarras: pizarra("A"), enlaces: [] },
  { clave: "metropolitano-2026", tipo: "enlaces", lichess_id: null, pizarras: [], enlaces: [{ texto: "Bases", url: "https://fcacostarica.com/x.pdf" }, { texto: "En vivo", url: "https://lichess.org/broadcast/metro-a/aaaaaaaa" }] },
]).map((x) => x.enlace.id + x.categoria);
ok("las transmisiones: el enlace de la sala del Metropolitano y las salas que crea «Pareo para DGT», sin repetir, sin el blitz ni otros torneos",
  JSON.stringify(tr) === '["aaaaaaaa","ccccccccU14"]', JSON.stringify(tr));

console.log("3. Cuándo se publica una ronda");
const h = (t) => Date.parse(t + ":00-06:00"), fin = { resultado: "1-0" }, sigue = { resultado: "" };
ok("un ensayo (partidas terminadas antes de la hora oficial) no se publica", M.lista("A", 1, [fin, fin], h("2026-12-25T18:00")) === "no");
ok("con todas terminadas, sí; con una en juego, todavía no",
  M.lista("A", 1, [fin, fin], h("2026-12-26T13:00")) === "si" && M.lista("A", 1, [fin, sigue], h("2026-12-26T13:00")) === "no");
ok("si una quedó sin resultado, se deja de esperar pasado de sobra el final",
  M.lista("A", 1, [fin, sigue], h("2026-12-26T15:30")) === "no" && M.lista("A", 1, [fin, sigue], h("2026-12-26T16:30")) === "tarde");
ok("sin ninguna partida terminada, nunca; y una ronda que no existe, tampoco",
  M.lista("A", 1, [sigue], h("2026-12-28T10:00")) === "no" && M.lista("A", 1, [], h("2026-12-28T10:00")) === "no" && M.lista("A", 10, [fin], h("2026-12-31T10:00")) === "no");

console.log("4. Los ejercicios");
const leer = () => L.leerPgn(fs.readFileSync(path.join(__dirname, "datos/lichess-prueba/ronda.pgn"), "utf8"), Chess);
(async () => {
  // Un Stockfish de mentira que repite las evaluaciones de Lichess, desde quien mueve.
  const originales = leer(), sabe = new Map();
  originales.forEach((g) => g.jugadas.forEach((j) => { if (j.eval != null) sabe.set(j.fen, j.eval); }));
  let pedidas = 0;
  const falso = async (fen) => { pedidas++; const e = sabe.get(fen) || 0, s = fen.split(" ")[1] === "w" ? 1 : -1;
    return [Math.abs(e) >= 90 ? { cp: null, mate: s * Math.sign(e) * (100 - Math.abs(e)), pv: [] } : { cp: Math.round(100 * s * e), mate: null, pv: [] }]; };
  const con = leer();
  await M.evaluar(con, falso);
  const yaEstaban = pedidas;
  const sin = leer(); sin.forEach((g) => g.jugadas.forEach((j) => { j.eval = null; }));
  await M.evaluar(sin, falso);
  const iguales = sin.every((g, i) => g.jugadas.every((j, k) => { const o = originales[i].jugadas[k].eval; return o == null || new Chess(j.fen).game_over() || Math.abs(j.eval - o) < 0.011; }));
  ok("sin la evaluación de Lichess, la pone Stockfish, del mismo lado y en la misma escala", pedidas > yaEstaban && iguales && sin.some((g) => g.jugadas.some((j) => j.eval < 0)), pedidas + " " + yaEstaban);

  // De una partida que se está jugando no sale nada: ni se analiza.
  const vistos = new Set();
  const js = leer(); js.forEach((g) => { g.resultado = ""; });
  const nada = await M.ejerciciosDe(js, "A", async (fen) => { vistos.add(fen); return [{ cp: 500, pv: [] }, { cp: 0, pv: [] }]; }, 5);
  ok("de una partida sin terminar no sale ningún ejercicio, ni se analiza", js.length > 0 && !nada.elegidos.length && nada.partidas === 0 && vistos.size === 0);

  // Una terminada: la jugada de la partida es la única que gana.
  const buenas = leer(); buenas.forEach((g) => { g.resultado = "1-0"; });
  const jugada = new Map(); buenas.forEach((g) => g.jugadas.forEach((j, i) => { if (i) jugada.set(g.jugadas[i - 1].fen, j.de + j.a); }));
  const x = await M.ejerciciosDe(buenas, "U14", async (fen) => {
    const pv = jugada.get(fen); const otra = new Chess(fen).moves({ verbose: true }).find((m) => m.from + m.to !== pv);
    return pv && otra ? [{ cp: 420, pv: [pv] }, { cp: 30, pv: [otra.from + otra.to] }] : [];
  }, 5);
  const datos = { rondas: {}, hechas: {} };
  M.guardar(datos, 2, "U14", x.elegidos);
  const salida = M.texto(datos);
  ok("los elegidos salen con su categoría y pasan la revisión", x.elegidos.length > 0 && x.elegidos.every((e) => e.categoria === "U14") && !problemas(JSON.parse(salida), REGLA).length, problemas(JSON.parse(salida), REGLA).join(" | "));
  const nombres = [...new Set(buenas.flatMap((g) => [g.blancas.nombre, g.negras.nombre]))].filter(Boolean);
  ok("nada de quién jugó en el archivo: ni el nombre entero ni el enlace", nombres.length > 0 && !nombres.some((n) => salida.includes(n)) && !/lichess|http/.test(salida));

  // Cada categoría entra en su ronda sin mover ni borrar las de las otras.
  const e = (c, fen) => ({ categoria: c, fen });
  const d = { rondas: {}, hechas: {} };
  M.guardar(d, 1, "A", [e("A", "a1"), e("A", "a2")]); M.guardar(d, 1, "U14", [e("U14", "u1")]); M.guardar(d, 2, "B", []);
  ok("la U14 llega después y entra al final de su ronda; una ronda sin ejercicios queda anotada y no aparece",
    d.rondas["1"].map((q) => q.fen).join() === "a1,a2,u1" && JSON.stringify(d.hechas) === '{"A":[1],"U14":[1],"B":[2]}' && !("2" in d.rondas));
  ok("el archivo publicado está escrito como lo escribe el buscador", crudo.replace(/\r\n/g, "\n") === M.texto(real));

  // El flujo y el CI hablan del mismo archivo y de la misma rama.
  const flujo = fs.readFileSync(path.join(RAIZ, ".github/workflows/metropolitano-ejercicios.yml"), "utf8");
  const ci = fs.readFileSync(path.join(RAIZ, ".github/workflows/verificar.yml"), "utf8");
  ok("el flujo sube solo el archivo de datos, desde la rama que «Verificar» reconoce",
    /git add data\/metropolitano-ejercicios\.json\n/.test(flujo.replace(/\r/g, "")) && /rama="datos\/metropolitano-ejercicios-/.test(flujo) &&
    /== datos\/metropolitano-ejercicios-\* \]\]/.test(ci) && /= data\/metropolitano-ejercicios\.json \]/.test(ci));

  console.log(fallos ? "\n✗ " + fallos + " fallo(s)" : "\nTodo bien.");
  process.exit(fallos ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
