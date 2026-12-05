#!/usr/bin/env node
/* La práctica con reloj, las partidas entre alumnos y el «a ciegas» de la
   clase en vivo.

   La base (migración partidas_y_reloj_de_la_clase), comprobada impersonando
   roles: el profe arma una partida entre dos alumnos suyos durante la clase y
   queda ligada a ella (el trigger ligar_a_la_clase_abierta, el mismo de las
   preguntas), y resumen_de_la_clase la cuenta para los dos, desde su lado,
   junto con la derrota por tiempo de la práctica.

   Aquí, con el doble de verificar-clase-registrada.js:

   - el emparejador (js/partidas-clase.js): parejas sin repetir a nadie, el
     que sobra se dice, y con el mismo azar sale lo mismo;
   - el reloj elegido viaja en la práctica (crearPractica, la única puerta);
   - «Emparejar» arma una partida por pareja con el ritmo elegido, desde la
     posición inicial, la del tablero o una de ajedrez 960 sorteada (sin
     enroque), y la lista de la clase dice cómo va y cuál 960 es;
   - las 960 posiciones: la numeración de siempre (518 = la normal), todas
     distintas, con las reglas del 960 y válidas en chess.js;
   - la alumna ve su reloj, al mover se le descuenta lo que pensó más el
     incremento, y al caer la partida termina por tiempo;
   - con las piezas ocultas, la alumna ve la partida escrita;
   - el resumen del cierre cuenta las partidas entre alumnos;
   - las partidas, DENTRO de la clase (js/clase-partidas.js): a la alumna se le
     abre la suya en una ventana encima (estandar.html en un marco, con
     ?en-clase=1) y el aviso de pareo no se la lleva a otra página; el profe
     las ve todas a la vez, con su tablero y su reloj, y «Terminar la práctica
     de partidas» termina las que siguen en juego, y a la alumna se le cierra
     la ventana.

   Con el sitio en localhost:8777 y playwright:
       node herramientas/verificar-clase-partidas.js
*/
const fs = require("fs");
const path = require("path");
const { chromium } = require("./lib/playwright-con-sesion");
const R = require("./verificar-clase-registrada.js");

const { abrir, CHROME } = R;
const CLASE = { id: "c-viva", created_by: "u-profe", started_at: new Date().toISOString(), ended_at: null };
const INICIAL = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const FINAL = "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1";

let fallos = 0;
function igual(nombre, hallado, esperado) {
  const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
  if (a !== b) { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos += 1; }
  else console.log("  ✓ " + nombre + ": " + a);
}
const seVe = (page, sel) => page.evaluate((s) => { const el = document.querySelector(s); return !!(el && el.checkVisibility()); }, sel);

function pruebaEmparejador() {
  console.log("\n=== El emparejador ===");
  const w = {};
  new Function("window", fs.readFileSync(path.join(__dirname, "..", "js", "partidas-clase.js"), "utf8"))(w);
  const P = w.PartidasClase;
  let semilla = 7;
  const azar = () => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647; };
  const r = P.emparejar(["a", "b", "c", "d", "e"], azar);
  const todos = r.parejas.flatMap((p) => [p.blancas, p.negras]).concat([r.sobra]);
  igual("dos parejas y uno que sobra", [r.parejas.length, !!r.sobra], [2, true]);
  igual("nadie repetido ni perdido", todos.slice().sort(), ["a", "b", "c", "d", "e"]);
  semilla = 7;
  igual("con el mismo azar, lo mismo", P.emparejar(["a", "b", "c", "d", "e"], azar), r);
  igual("con un número par no sobra nadie", P.emparejar(["a", "b"]).sobra, null);
  igual("el estado de una partida, dicho", P.estado({ result: "black", white_id: "a", black_id: "b" }, (x) => x.toUpperCase()), "Ganó B (negras)");
  igual("en juego, sin ventaja, no dice de más", P.estado({ status: "playing", white_id: "a", black_id: "b", moves: ["e4"], fen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1" }, (x) => x.toUpperCase()), "En juego · 1 jugadas");
  igual("en juego, con blancas arriba, lo dice", P.estado({ status: "playing", white_id: "a", black_id: "b", moves: ["e4", "d5", "exd5"], fen: "rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2" }, (x) => x.toUpperCase()), "En juego · 3 jugadas · A +1");
  igual("en juego, con negras arriba, lo dice", P.estado({ status: "playing", white_id: "a", black_id: "b", moves: ["e4", "e5", "Nf3", "d6", "Bc4", "Bg4", "Nc3", "g6", "Nxe5", "Bxd1"], fen: "rn1qkbnr/ppp2p1p/3p2p1/4N3/2B1P3/2N5/PPPP1PPP/R1BbK2R w KQkq - 0 6" }, (x) => x.toUpperCase()), "En juego · 10 jugadas · B +8");
  igual("por empezar, sin jugadas todavía", P.estado({ status: "playing", white_id: "a", black_id: "b", moves: [], fen: null }, (x) => x.toUpperCase()), "Por empezar");
  igual("la ventaja de material, solo cuenta piezas", P.ventajaDeMaterial("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"), 0);
  igual("el reloj", [P.reloj(61000), P.reloj(9100), P.reloj(-5)], ["1:01", "0:10", "0:00"]);
  const t0 = Date.parse("2026-12-01T10:00:00Z");
  const enJuego = { status: "playing", fen: INICIAL, white_time_left: 180, black_time_left: 175, clock_updated_at: "2026-12-01T10:00:00Z" };
  igual("corre solo el reloj del que mueve", [P.relojDe(enJuego, "w", t0 + 30000), P.relojDe(enJuego, "b", t0 + 30000)], [150, 175]);
  igual("antes del «listo» no corre ninguno", P.relojDe(Object.assign({}, enJuego, { clock_updated_at: null }), "w", t0 + 30000), 180);
  igual("terminada, no corre", P.relojDe(Object.assign({}, enJuego, { status: "finished" }), "w", t0 + 30000), 180);
  igual("nunca baja de cero", P.relojDe(enJuego, "w", t0 + 999000), 0);
  igual("sin reloj, nada", P.relojDe({ status: "playing", fen: INICIAL }, "w", t0), null);

  console.log("\n=== Las posiciones del ajedrez 960 ===");
  const { Chess } = require("chess.js");
  const filas = Array.from({ length: 960 }, (_, i) => P.filaDe960(i));
  igual("la 518 es la posición normal", P.filaDe960(518), "RNBQKBNR");
  igual("la 0 y la 959, con la numeración de siempre", [P.filaDe960(0), P.filaDe960(959)], ["BBQNNRKR", "RKRNNQBB"]);
  igual("son 960 distintas", new Set(filas).size, 960);
  const malas = filas.filter((f) => {
    const alfiles = [...f].map((p, i) => (p === "B" ? i % 2 : -1)).filter((x) => x >= 0);
    const torres = [...f].map((p, i) => (p === "R" ? i : -1)).filter((x) => x >= 0);
    const rey = f.indexOf("K");
    const cuenta = (p) => f.split(p).length - 1;
    return alfiles.length !== 2 || alfiles[0] === alfiles[1] || torres.length !== 2 || !(torres[0] < rey && rey < torres[1])
      || cuenta("Q") !== 1 || cuenta("N") !== 2 || cuenta("K") !== 1;
  });
  igual("todas: alfiles de distinto color, rey entre las torres, piezas completas", malas, []);
  const invalidas = filas.map((_, i) => P.fen960(i)).filter((fen) => {
    const c = new Chess();
    return !c.validate_fen(fen).valid || !c.load(fen) || c.moves().length < 1 || /O-O/.test(c.moves().join(" "));
  });
  igual("las 960 cargan en chess.js, se pueden jugar y no ofrecen enroque", invalidas, []);
  igual("del número a la FEN y de vuelta", [0, 518, 734, 959].map((n) => P.numeroDe960(P.fen960(n))), [0, 518, 734, 959]);
  igual("una posición que no es de 960 no tiene número", [P.numeroDe960(INICIAL), P.numeroDe960(FINAL), P.numeroDe960(null)], [null, null, null]);
  igual("el sorteo da del 0 al 959", [P.azar960(() => 0), P.azar960(() => 0.9999999)], [0, 959]);
}

async function pruebaProfesor(browser) {
  console.log("\n=== El profe: práctica con reloj y partidas entre alumnos ===");
  const { page, ctx, errores } = await abrir(browser, "u-profe", CLASE, {
    game_state: [{ id: 7, owner_id: "u-profe", fen: FINAL, moves: [], start_fen: FINAL, arrows: [], circles: [], active_player_color: "both", vista: null, comentarios: {} }],
    game_rooms: [
      { id: "g1", class_session_id: "c-viva", created_by: "u-profe", white_id: "u-ana", black_id: "u-beto", status: "finished", result: "white", moves: ["e4"], created_at: "1" },
    ],
  });
  await page.waitForFunction(() => document.querySelectorAll("#practice-reloj option").length > 0, null, { timeout: 10000 });
  await page.evaluate(() => activateTeacherTab("practicar"));
  await page.selectOption("#practice-reloj", "180");
  await page.selectOption("#practice-incremento", "2");
  await page.click("#start-practice-btn");
  await page.waitForFunction(() => window.__inserts.some((i) => i.tabla === "practice_sessions"), null, { timeout: 5000 });
  igual("la práctica lleva el reloj y el incremento", await page.evaluate(() => {
    const f = window.__inserts.filter((i) => i.tabla === "practice_sessions").pop().fila;
    return [f.reloj_segundos, f.incremento_segundos];
  }), [180, 2]);

  igual("la lista de la clase dice cómo va", await page.evaluate(() =>
    [...document.querySelectorAll("#partidas-lista li span")].map((s) => s.textContent)),
    ["Alumno (blancas) – Alumno (negras) · Ganó Alumno (blancas)"]);
  igual("con un enlace para mirarla", await page.getAttribute("#partidas-lista a", "href"), "estandar.html?room=g1");

  await page.click("#emparejar-btn");
  igual("con menos de dos conectados no arma nada", /al menos dos alumnos/.test(await page.textContent("#partidas-msg")), true);
  await page.evaluate(() => { window.__entraAlumno(); window.__entraOtroAlumno(); });
  await page.selectOption("#partidas-ritmo", "2");
  igual("la nota del 960 no se ve con la posición inicial", await seVe(page, "#partidas-posicion-nota"), false);
  await page.selectOption("#partidas-posicion", "tablero");
  await page.click("#emparejar-btn");
  await page.waitForFunction(() => window.__inserts.some((i) => i.tabla === "game_rooms"), null, { timeout: 5000 });
  const filas = await page.evaluate(() => window.__inserts.filter((i) => i.tabla === "game_rooms").pop().fila);
  igual("una partida para la pareja, estándar", [filas.length, filas[0].variant], [1, "estandar"]);
  igual("con los dos conectados", [filas[0].white_id, filas[0].black_id].sort(), ["u-ana", "u-beto"]);
  igual("el ritmo elegido (10 + 5)", [filas[0].initial_seconds, filas[0].increment_seconds, filas[0].white_time_left], [600, 5, 600]);
  igual("desde la posición del tablero", filas[0].fen, FINAL);
  igual("y lo dice", /Se armó 1 partida \(10 \+ 5\)/.test(await page.textContent("#partidas-msg")), true);

  /* La pareja nueva, como la deja la base (el trigger la liga a la clase), y
     Realtime avisa: la lista se recarga. */
  await page.evaluate((fen) => {
    const fila = { id: "g2", class_session_id: "c-viva", created_by: "u-profe", white_id: "u-ana", black_id: "u-beto", variant: "estandar",
      status: "playing", result: null, moves: [], fen, fen_inicial: fen, white_time_left: 600, black_time_left: 600, clock_updated_at: null, created_at: "2" };
    window.__tablas.game_rooms.push(fila);
    window.__cambioEnBase("game_rooms", fila, "INSERT");
  }, "bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w - - 0 1");
  await page.waitForFunction(() => document.querySelectorAll("#partidas-lista li").length === 2, null, { timeout: 5000 });
  igual("la de 960 dice cuál posición es", /· 960 n.º 0 · Por empezar$/.test(await page.evaluate(() =>
    document.querySelectorAll("#partidas-lista li span")[1].textContent)), true);
  igual("con una en juego, se puede terminar la práctica", await seVe(page, "#partidas-terminar-btn"), true);
  igual("y ver todas las partidas", await page.textContent("#partidas-ver-todas-btn"), "👀 Ver todas las partidas (2)");
  await page.click("#partidas-ver-todas-btn");
  igual("las muestra todas a la vez, en una ventana", [await seVe(page, "#partidas-todas"), await page.getAttribute("#partidas-ver-todas-btn", "aria-expanded")], [true, "true"]);
  igual("un tablero por partida, con sus casillas", await page.evaluate(() =>
    [...document.querySelectorAll("#partidas-todas-grilla li")].map((li) => li.querySelectorAll(".partida-tablero [data-square]").length)), [64, 64]);
  igual("con quién juega cada color, escrito", await page.evaluate(() =>
    [...document.querySelectorAll("#partidas-todas-grilla li")].map((li) => li.querySelector(".partida-blancas .partida-nombre").textContent)),
    ["♔ Ana Rojas (blancas)", "♔ Ana Rojas (blancas)"]);
  igual("y el reloj de la que está en juego", await page.evaluate(() =>
    document.querySelectorAll("#partidas-todas-grilla li")[1].querySelector(".partida-blancas .partida-reloj").textContent), "10:00");
  await page.click("#partidas-todas-terminar");
  const dialogo = page.locator('dialog[data-avisos="confirmar"]');
  igual("terminar pregunta antes", await dialogo.evaluate((d) => d.open), true);
  await dialogo.getByRole("button", { name: "Terminar las partidas" }).click();
  await page.waitForFunction(() => window.__updates.some((u) => u.tabla === "game_rooms"), null, { timeout: 5000 });
  const fin = await page.evaluate(() => window.__updates.filter((u) => u.tabla === "game_rooms").pop());
  igual("termina sin ganador las de ESTA clase que siguen en juego", [fin.campos.status, "result" in fin.campos, fin.donde],
    ["finished", false, [["class_session_id", "c-viva"], ["status", "playing"]]]);
  igual("la que ya había terminado se queda como estaba", await page.evaluate(() => window.__tablas.game_rooms[0].result), "white");
  await page.waitForFunction(() => /Se terminó 1 partida/.test(document.getElementById("partidas-msg").textContent), null, { timeout: 5000 });
  igual("y lo dice", await page.textContent("#partidas-msg"), "Se terminó 1 partida. Tus alumnos volvieron a la clase.");
  await page.waitForFunction(() => document.getElementById("partidas-todas-terminar").hidden, null, { timeout: 5000 });
  igual("sin partidas en juego, ya no hay qué terminar", await seVe(page, "#partidas-terminar-btn"), false);
  await page.keyboard.press("Escape");
  igual("Escape vuelve a la clase", await seVe(page, "#partidas-todas"), false);

  // Ajedrez 960: la sala de siempre, desde una posición sorteada y sin enroque.
  const insertsDePartidas = () => page.evaluate(() => window.__inserts.filter((i) => i.tabla === "game_rooms").length);
  await page.selectOption("#partidas-posicion", "960-misma");
  igual("con el 960 elegido, se ve la nota de qué es y que va sin enroque", await seVe(page, "#partidas-posicion-nota"), true);
  await page.click("#emparejar-btn");
  await page.waitForFunction(() => window.__inserts.filter((i) => i.tabla === "game_rooms").length >= 2, null, { timeout: 5000 });
  const f960 = await page.evaluate(() => {
    const fila = window.__inserts.filter((i) => i.tabla === "game_rooms").pop().fila[0];
    return { fila, n: PartidasClase.numeroDe960(fila.fen) };
  });
  igual("arranca desde una posición de 960, sin enroque", [typeof f960.n, f960.fila.variant, / w - - 0 1$/.test(f960.fila.fen)], ["number", "estandar", true]);
  igual("y dice cuál es", (await page.textContent("#partidas-msg")).includes("de ajedrez 960 desde la posición n.º " + f960.n + " ("), true);
  await page.selectOption("#partidas-posicion", "960-cada");
  await page.click("#emparejar-btn");
  await page.waitForFunction(() => window.__inserts.filter((i) => i.tabla === "game_rooms").length >= 3, null, { timeout: 5000 });
  igual("una al azar para cada pareja también arranca en 960", await page.evaluate(() =>
    PartidasClase.numeroDe960(window.__inserts.filter((i) => i.tabla === "game_rooms").pop().fila[0].fen) !== null), true);
  igual("y lo dice", /cada una con su posición al azar, sin enroque/.test(await page.textContent("#partidas-msg")), true);
  igual("tres tandas de partidas armadas", await insertsDePartidas(), 3);
  igual("sin errores en consola", errores, []);
  await ctx.close();
}

async function pruebaAlumnaPartida(browser) {
  console.log("\n=== La alumna juega su partida sin salir de la clase ===");
  const partida = { id: "g2", class_session_id: "c-viva", created_by: "u-profe", white_id: "u-ana", black_id: "u-beto", variant: "estandar",
    status: "playing", result: null, moves: [], fen: INICIAL, created_at: "2" };
  const { page, ctx, errores } = await abrir(browser, "u-ana", CLASE, {
    game_rooms: [
      // Una vieja, de otra clase, que quedó en juego: no se le abre.
      { id: "g-vieja", class_session_id: "c-otra", created_by: "u-profe", white_id: "u-ana", black_id: "u-beto", variant: "estandar", status: "playing", moves: [], created_at: "1" },
      partida,
    ],
  }, { antes: (ctx) => ctx.route("**/estandar.html*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>partida</title><p>partida</p>" })) });
  await page.waitForFunction(() => { const v = document.getElementById("partida-ventana"); return v && v.checkVisibility(); }, null, { timeout: 10000 });
  igual("se le abre su partida encima de la clase", await page.getAttribute("#partida-ventana-marco", "src"), "estandar.html?room=g2&en-clase=1");
  igual("el título dice qué es", await page.textContent("#partida-ventana-titulo"), "♟️ Tu partida con un compañero");
  igual("y sigue en la clase: el aviso de pareo no se la lleva", [new URL(page.url()).pathname, await page.evaluate(() => !!document.getElementById("juego-aviso"))], ["/sesion.html", false]);
  await page.click("#partida-ventana-cerrar");
  igual("«Volver a la clase» la esconde, sin terminarla", [await seVe(page, "#partida-ventana"), await page.getAttribute("#partida-ventana-marco", "src")], [false, "estandar.html?room=g2&en-clase=1"]);
  igual("y el aviso deja volver", [await seVe(page, "#partida-aviso"), await page.textContent("#partida-aviso-abrir")], [true, "Volver a tu partida"]);
  await page.click("#partida-aviso-abrir");
  igual("vuelve a la misma partida", await seVe(page, "#partida-ventana"), true);
  await page.evaluate((p) => window.__cambioEnBase("game_rooms", Object.assign({}, p, { status: "finished", result: null })), partida);
  igual("cuando el profe termina la práctica, se le cierra la ventana", [await seVe(page, "#partida-ventana"), await page.getAttribute("#partida-ventana-marco", "src")], [false, null]);
  igual("sin aviso de volver", await seVe(page, "#partida-aviso"), false);

  // Una partida que termina jugando (mate) se queda a la vista, para ver cómo terminó.
  const otra = Object.assign({}, partida, { id: "g3", created_at: "3" });
  await page.evaluate((p) => window.__cambioEnBase("game_rooms", p, "INSERT"), otra);
  igual("la partida siguiente se abre sola", await page.getAttribute("#partida-ventana-marco", "src"), "estandar.html?room=g3&en-clase=1");
  await page.evaluate((p) => window.__cambioEnBase("game_rooms", Object.assign({}, p, { status: "finished", result: "white" })), otra);
  igual("terminada con resultado, se queda abierta", [await seVe(page, "#partida-ventana"), await page.textContent("#partida-ventana-titulo")], [true, "♟️ Tu partida terminó"]);
  igual("sin errores en consola", errores, []);
  await ctx.close();
}

async function pruebaAlumnaReloj(browser) {
  console.log("\n=== La alumna juega la práctica con reloj ===");
  const sesion = { id: "p1", fen: FINAL, level: "max", created_by: "u-profe", reloj_segundos: 180, incremento_segundos: 2,
    created_at: new Date().toISOString(), ended_at: null };
  let r = await abrir(browser, "u-ana", CLASE, {
    practice_sessions: [sesion],
    practice_games: [{ id: "pg1", session_id: "p1", student_id: "u-ana", fen: FINAL, moves: [], status: "playing", student_color: "w", attempts: 1, reloj_ms: 20000 }],
  });
  await r.page.waitForFunction(() => /Tu reloj/.test(document.getElementById("practice-reloj-alumno").textContent), null, { timeout: 10000 });
  igual("ve su reloj", /⏱️ Tu reloj: 0:(20|19)/.test(await r.page.textContent("#practice-reloj-alumno")), true);
  await r.page.waitForTimeout(1200);
  await r.page.evaluate(() => practiceBoard.jugar({ from: "a1", to: "a8" }));
  await r.page.waitForFunction(() => window.__updates.some((u) => u.tabla === "practice_games" && "reloj_ms" in u.campos), null, { timeout: 5000 });
  const reloj = await r.page.evaluate(() => window.__updates.filter((u) => u.tabla === "practice_games" && "reloj_ms" in u.campos).pop().campos);
  igual("al mover se descuenta lo que pensó y se suma el incremento", reloj.reloj_ms > 20000 && reloj.reloj_ms < 21000, true);
  igual("y la jugada va con él", reloj.moves, ["Ra8#"]);
  igual("sin errores en consola", r.errores, []);
  await r.ctx.close();

  r = await abrir(browser, "u-ana", CLASE, {
    practice_sessions: [sesion],
    practice_games: [{ id: "pg1", session_id: "p1", student_id: "u-ana", fen: FINAL, moves: [], status: "playing", student_color: "w", attempts: 1, reloj_ms: 1200 }],
  });
  await r.page.waitForFunction(() => window.__updates.some((u) => u.tabla === "practice_games" && u.campos.status === "timeout"), null, { timeout: 8000 });
  igual("al caer, termina por tiempo", await r.page.evaluate(() =>
    window.__updates.filter((u) => u.tabla === "practice_games" && u.campos.status === "timeout").pop().campos), { status: "timeout", reloj_ms: 0 });
  await r.page.waitForTimeout(300);
  igual("se le dice", await r.page.textContent("#practice-card-status"), "⏱️ Se quedó sin tiempo");
  igual("y en voz", await r.page.textContent("#practice-reloj-aviso"), "Se te acabó el tiempo.");
  igual("ya no mueve", await r.page.evaluate(() => practiceBoard.interactive), false);
  igual("sin errores en consola", r.errores, []);
  await r.ctx.close();
}

async function pruebaACiegas(browser) {
  console.log("\n=== A ciegas: la partida escrita ===");
  const fila = { id: 7, owner_id: "u-profe", fen: null, moves: ["e4", "e5", "Nf3"], start_fen: null, arrows: [], circles: [],
    active_player_color: "both", vista: null, comentarios: {}, pieces_hidden: true };
  const { page, ctx, errores } = await abrir(browser, "u-ana", CLASE, { game_state: [fila] });
  await page.waitForFunction(() => !document.getElementById("jugadas-a-ciegas").hidden, null, { timeout: 10000 });
  igual("con las piezas ocultas ve las jugadas", await page.textContent("#jugadas-a-ciegas"),
    "🙈 Piezas ocultas: síguela de memoria. Jugadas: 1. e4 e5 2. Cf3.");
  await page.evaluate((f) => window.__cambioEnBase("game_state", Object.assign({}, f, { pieces_hidden: false })), fila);
  igual("con las piezas a la vista, no", await seVe(page, "#jugadas-a-ciegas"), false);
  igual("sin errores en consola", errores, []);
  await ctx.close();
}

async function pruebaResumen(browser) {
  console.log("\n=== El resumen del cierre cuenta las partidas entre alumnos ===");
  const { page, ctx, errores } = await abrir(browser, "u-profe", CLASE, {
    class_attendance: [{ session_id: "c-viva", student_id: "u-ana" }],
    game_rooms: [{ id: "g1", class_session_id: "c-viva", created_by: "u-profe", white_id: "u-ana", black_id: "u-beto", status: "finished", result: "black", moves: [] }],
  });
  await page.waitForSelector("#clase-cerrar-btn:not(.hidden)", { timeout: 10000 });
  await page.click("#clase-cerrar-btn");
  await page.waitForFunction(() => /partida entre alumnos/.test(document.getElementById("clase-resumen").textContent), null, { timeout: 5000 });
  igual("el titular la cuenta una vez", await page.textContent("#clase-resumen p"), "En esta clase: 1 partida entre alumnos.");
  igual("y la fila de Ana dice cómo le fue", await page.evaluate(() =>
    [...document.querySelectorAll("#clase-resumen tbody tr")].map((tr) => [...tr.children].map((c) => c.textContent)).find((f) => f[0] === "Ana Rojas")),
    ["Ana Rojas", "—", "—", "1 partida: 1 perdida"]);
  igual("sin errores en consola", errores, []);
  await ctx.close();
}

(async () => {
  try { pruebaEmparejador(); } catch (e) { console.log("  ✗ el emparejador se cayó: " + (e && e.stack || e)); fallos += 1; }
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    await pruebaProfesor(browser);
    await pruebaAlumnaReloj(browser);
    await pruebaAlumnaPartida(browser);
    await pruebaACiegas(browser);
    await pruebaResumen(browser);
  } catch (e) {
    console.log("  ✗ la prueba se cayó: " + (e && e.stack || e));
    fallos += 1;
  } finally {
    await browser.close();
  }
  console.log(fallos ? `\n${fallos} fallo(s).` : "\nTodo bien: práctica con reloj, partidas entre alumnos y a ciegas.");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
