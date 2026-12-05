#!/usr/bin/env node
/* La ronda rápida, el aviso de quién no contesta y «Ver como alumno»
   (sesion.html).

   - La ronda rápida (js/clase-ronda.js): desde Táctica, 5 ejercicios al azar
     del tema y la dificultad elegidos; cada uno es una pregunta con tiempo que
     se califica SOLA con la solución del ejercicio (o un mate); al final, el
     resultado y un podio con su título.
   - Un test entero de «Mide tu fuerza» como ronda: solo los volúmenes que la
     cuenta puede bajar, las 8 posiciones en el orden del libro con el tiempo
     del libro y su enunciado, calificadas con la clave del libro (la jugada
     del libro o un mate); al final, la jugada de cada alumno, sus puntos, su
     nota y su fuerza con la tabla del libro, y la hoja de cálculo.
   - La participación pareja (js/clase-callados.js): al profe (solo a él) se le
     avisa quién lleva 3 o más de las últimas 4 preguntas sin contestar, sin
     contarle a quien entró tarde lo de antes; «Darle el turno» lo registra con
     origen 'profe' (no como un sorteo que no fue).
   - «Ver como alumno» (sesion.html?como=alumno): el profe ve su clase como un
     alumno, con la barra que lo dice, y NADA se manda: ni respuestas, ni
     cambios; la presencia entra como «vista-previa».

   Con el sitio en localhost:8777 y playwright:
       node herramientas/verificar-clase-ronda.js
*/
const fs = require("fs");
const path = require("path");
const { chromium } = require("./lib/playwright-con-sesion");
const R = require("./verificar-clase-registrada.js");

const { abrir, CHROME } = R;
const CLASE = { id: "c-viva", created_by: "u-profe", started_at: new Date().toISOString(), ended_at: null };
const INICIO = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

let fallos = 0;
function igual(nombre, hallado, esperado) {
  const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
  if (a !== b) { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos += 1; }
  else console.log("  ✓ " + nombre + ": " + a);
}
const seVe = (page, sel) => page.evaluate((s) => { const el = document.querySelector(s); return !!(el && el.checkVisibility()); }, sel);
const fila = (extra) => Object.assign({ id: 7, owner_id: "u-profe", fen: INICIO, moves: [], start_fen: INICIO, arrows: [], circles: [],
  active_player_color: "both", vista: null, comentarios: {}, elegido: null, pensar: null, encuesta: null, calentamiento: null, podio: null, equipos: null }, extra || {});
const preguntasHechas = (page) => page.evaluate(() => window.__inserts.filter((i) => i.tabla === "questions").map((i) => i.fila));

function laParteQueNoTocaLaPagina() {
  console.log("\n=== RondaRapida y Callados, solos ===");
  global.window = {};
  global.Chess = require("chess.js").Chess;
  const raiz = path.join(__dirname, "..");
  global.window.MtfFuerza = require("../js/mtf-fuerza.js");
  for (const f of ["repaso-clase.js", "clase-ronda.js", "clase-callados.js"]) {
    // Solo las partes puras (window.X = …): lo demás usa la página.
    const s = fs.readFileSync(path.join(raiz, "js", f), "utf8");
    const i = s.indexOf("window."), j = s.indexOf("})();", i) + 5;
    eval(s.slice(i, j));
  }
  const { RondaRapida, Callados } = global.window;
  const PASILLO = "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1";
  igual("buena: la jugada de la solución", RondaRapida.esBuena(PASILLO, ["Ra8#"], ["Ra8#"]), true);
  igual("buena: escrita de otra forma (a1a8)", RondaRapida.esBuena(PASILLO, ["a1a8"], ["Ra8#"]), true);
  igual("mala: otra jugada", RondaRapida.esBuena(PASILLO, ["Kf1"], ["Ra8#"]), false);
  // Dos torres: Ra8# y Rb8# dan mate (comprobado con chess.js). La solución guarda una sola.
  igual("buena: otro mate que no es el guardado", RondaRapida.esBuena("6k1/5ppp/8/8/8/8/5PPP/RR4K1 w - - 0 1", ["Rb8#"], ["Ra8#"]), true);
  igual("sin respuesta, mala", RondaRapida.esBuena(PASILLO, [], ["Ra8#"]), false);
  const cinco = RondaRapida.elegir(["a", "b", "c", "d", "e", "f", "g"], 5);
  igual("elige 5 sin repetir", [cinco.length, new Set(cinco).size], [5, 5]);
  igual("el resultado, con puesto compartido", RondaRapida.resultado([
    { student_id: "a", is_correct: true }, { student_id: "a", is_correct: false },
    { student_id: "b", is_correct: true }, { student_id: "c", is_correct: false }], { a: "Ana", b: "Beto", c: "Caro" })
    .map((x) => [x.nombre, x.buenas, x.puesto]), [["Ana", 1, 1], ["Beto", 1, 1], ["Caro", 0, 3]]);

  // «Mide tu fuerza»: la clave del libro (jugadas con casillas), no la solución en texto.
  const CLAVE = [{ from: "a1", to: "a8" }];
  igual("mtf: buena la de la clave", RondaRapida.esBuena(PASILLO, ["Ra8#"], null, CLAVE), true);
  igual("mtf: mala otra que no es mate", RondaRapida.esBuena(PASILLO, ["Ra7"], null, CLAVE), false);
  igual("mtf: la jugada escrita como en el libro", RondaRapida.escrita(PASILLO, ["a1a8"]), "Ra8#");
  // Dos alumnos, tres posiciones del libro (elos 1270, 1302, 1311): Ana
  // resuelve las tres, Beto una y deja una sin contestar.
  const P = [{ id: "m1", fen: PASILLO, elo: 1270 }, { id: "m2", fen: PASILLO, elo: 1302 }, { id: "m3", fen: PASILLO, elo: 1311 }];
  const rm = RondaRapida.resultadoMtf(P, [
    { student_id: "b", question_id: "m1", is_correct: true, moves: ["Ra8#"] }, { student_id: "b", question_id: "m2", is_correct: false, moves: ["Kf1"] },
    ...P.map((p) => ({ student_id: "a", question_id: p.id, is_correct: true, moves: ["a1a8"] }))], { a: "Ana", b: "=Beto" });
  const esperadoBeto = global.window.MtfFuerza.fuerza([{ elo: 1270, buena: true }, { elo: 1302, buena: false }, { elo: 1311, buena: false }]);
  igual("mtf: el resultado, por fuerza, con la jugada de cada uno", rm.map((x) => [x.nombre, x.celdas.map((c) => c.respondida ? (c.buena ? "✓" : "✗") + c.jugada : "—").join(" "), x.puntos, x.maximo, x.nota]),
    [["Ana", "✓Ra8# ✓Ra8# ✓Ra8#", 15, 15, 10], ["=Beto", "✓Ra8# ✗Kf1 —", 5, 15, 3.3]]);
  igual("mtf: la fuerza de Beto es la de la tabla del libro para esas posiciones (lo sin contestar vale 0)", rm[1].fuerza && rm[1].fuerza.texto, esperadoBeto.texto);
  const csv = RondaRapida.csvMtf("Mide tu fuerza 1, test 40", P, rm);
  igual("mtf: la hoja de cálculo, con el nombre que parece fórmula desarmado", csv.split("\r\n").slice(1, 4).map((l) => l.split(";").slice(0, 4).join(";")),
    ["Alumno;Posición 1;Posición 2;Posición 3", "Ana;buena: Ra8#;buena: Ra8#;buena: Ra8#", "'=Beto;buena: Ra8#;mala: Kf1;sin contestar"]);

  const t = (min) => new Date(Date.now() - min * 60000).toISOString();
  const qs = [{ id: "q5", created_at: t(1) }, { id: "q4", created_at: t(3), para_alumno: "u-x" }, { id: "q3", created_at: t(5) }, { id: "q2", created_at: t(7) }, { id: "q1", created_at: t(9) }];
  const resp = [{ question_id: "q5", student_id: "b" }, { question_id: "q3", student_id: "b" }, { question_id: "q2", student_id: "b" }, { question_id: "q1", student_id: "b" }, { question_id: "q2", student_id: "a" }];
  igual("avisa de quien no contestó 3 de las últimas 4 (la dirigida no cuenta)", Callados.calcular(qs, resp, [
    { id: "a", nombre: "Ana", desde: Date.now() - 3600000 }, { id: "b", nombre: "Beto", desde: Date.now() - 3600000 },
    { id: "c", nombre: "Caro", desde: Date.now() - 4 * 60000 }]).map((x) => [x.nombre, x.sin, x.de]), [["Ana", 3, 4]]);
}

async function pruebaRonda(browser) {
  console.log("\n=== La ronda rápida, desde Táctica ===");
  const { page, ctx, errores } = await abrir(browser, "u-profe", CLASE, { game_state: [fila()] });
  await page.evaluate(async () => {
    activateTeacherTab("tactica");
    await ensureTacticsLoaded();
    tacticsView = Object.assign({}, tacticsView, { level: "exercises", themeKey: Object.keys(tacticsData.themes)[0], diffIndex: 0 });
    renderTacticsView();
  });
  // El tiempo se elige al lado del botón, en Táctica mismo.
  await page.locator("#tactics-body").getByLabel("Tiempo por posición").selectOption("20");
  await page.locator("#tactics-body").getByRole("button", { name: /Ronda rápida con 5 de estos/ }).click();
  await page.waitForFunction(() => window.__inserts.some((i) => i.tabla === "questions"), null, { timeout: 5000 });
  const q1 = (await preguntasHechas(page))[0];
  igual("abre la primera: pregunta con tiempo, en la posición del ejercicio", [q1.prompt, q1.tiempo_limite, q1.expected_plies], ["⚡ Ronda rápida: 1 de 5", 20, 1]);
  const ej = await page.evaluate((fen) => Object.values(tacticsData.puzzles).find((p) => p.fen === fen), q1.fen);
  igual("y es un ejercicio del banco, que el tablero de la clase muestra", [!!ej, await page.evaluate(() => board.fen())], [true, q1.fen]);
  // Ana contesta la de la solución; Beto, otra jugada legal.
  await page.evaluate((sol) => {
    const q = window.__tablas.questions[window.__tablas.questions.length - 1];
    const g = new Chess(q.fen);
    const otra = g.moves().find((m) => m !== sol);
    window.__tablas.question_answers.push({ id: "r1", question_id: q.id, student_id: "u-ana", moves: [sol], is_correct: null },
      { id: "r2", question_id: q.id, student_id: "u-beto", moves: [otra], is_correct: null });
  }, ej.solution[0]);
  await page.click("#ronda-siguiente-btn");
  await page.waitForFunction(() => window.__inserts.filter((i) => i.tabla === "questions").length === 2, null, { timeout: 6000 });
  igual("se califica sola: Ana bien, Beto mal", await page.evaluate(() => window.__tablas.question_answers.filter((a) => a.id === "r1" || a.id === "r2").map((a) => a.is_correct)), [true, false]);
  igual("la primera quedó cerrada y ya va la segunda", [await page.evaluate(() => !!window.__tablas.questions[0].closed_at),
    (await preguntasHechas(page))[1].prompt], [true, "⚡ Ronda rápida: 2 de 5"]);
  await page.click("#ronda-terminar-btn");
  await page.waitForFunction(() => document.getElementById("ronda-resultado").checkVisibility(), null, { timeout: 5000 });
  igual("al terminar, el resultado", await page.evaluate(() => [...document.querySelectorAll("#ronda-resultado-lista li")].map((l) => l.textContent)),
    ["🥇 1.º Ana Rojas — 1 de 2 buena", "🥈 2.º Alumno — 0 de 2 buenas"]);
  igual("y las preguntas de la ronda, todas cerradas", await page.evaluate(() => window.__tablas.questions.every((q) => !!q.closed_at)), true);
  await page.click("#ronda-podio-btn");
  await page.waitForFunction(() => window.__updates.some((u) => u.tabla === "game_state" && u.campos.podio), null, { timeout: 5000 });
  const podio = await page.evaluate(() => window.__updates.filter((u) => u.campos.podio).pop().campos.podio);
  igual("el podio de la ronda, con su título", [podio.titulo, podio.lineas.map((l) => [l.id, l.puntos, l.puesto])], ["Podio de la ronda rápida", [["u-ana", 1, 1]]]);
  igual("y se ve con ese título", await page.textContent("#podio-titulo"), "Podio de la ronda rápida");
  igual("sin errores en consola", errores, []);
  await ctx.close();
}

async function pruebaMtf(browser) {
  console.log("\n=== Un test de «Mide tu fuerza» en la clase ===");
  const { page, ctx, errores } = await abrir(browser, "u-profe", CLASE, { game_state: [fila()] });
  await page.evaluate(() => { window.__puedeBajar = ["mide-tu-fuerza", "mide-tu-fuerza-7"]; activateTeacherTab("preguntar"); document.getElementById("ronda-caja").open = true; });
  await page.getByRole("button", { name: "Elegir el test" }).click();
  await page.waitForFunction(() => document.getElementById("mtf-clase-elegir").checkVisibility(), null, { timeout: 15000 });
  igual("solo los volúmenes que puede bajar, y solo tests enteros", await page.$$eval("#mtf-clase-test optgroup", (gs) => gs.map((g) => g.label + ": " + g.children.length)),
    ["Volumen 1: 45", "Volumen 7: 45"]);
  igual("el botón dice que abrió la lista", await page.getAttribute("#mtf-clase-cargar", "aria-expanded"), "true");
  await page.selectOption("#mtf-clase-test", "1:40");
  await page.click("#mtf-clase-empezar");
  await page.waitForFunction(() => window.__inserts.some((i) => i.tabla === "questions"), null, { timeout: 5000 });
  // Las del libro, para comparar: el volumen 1 se lee del disco.
  const libro = (() => { const c = { window: {} }; require("vm").runInNewContext(fs.readFileSync(path.join(__dirname, "..", "material/mide-tu-fuerza/banco.js"), "utf8"), c); return c.window; })();
  const delTest = libro.MIDE_TU_FUERZA_ITEMS.filter((it) => it.test === 40).sort((a, b) => a.n - b.n);
  const nivel = libro.MIDE_TU_FUERZA.NIVELES[Math.ceil(40 / libro.MIDE_TU_FUERZA.TEMAS.length) - 1];
  const q1 = (await preguntasHechas(page))[0];
  igual("la primera es la primera del test, con el tiempo del libro y su enunciado",
    [q1.fen === delTest[0].fen, q1.tiempo_limite, /^📘 Mide tu fuerza 1, test 40 .* · 1 de 8\. .*Juegan las (blancas|negras)/.test(q1.prompt), q1.dificultad],
    [true, Math.round(nivel.minutos * 60 / 8), true, delTest[0].rating]);
  igual("el enunciado no dice la jugada", q1.prompt.replace(/acaban de jugar [^.]*\./, "").includes(delTest[0].primera), false);
  // Ana contesta la del libro (con casillas); Beto, otra legal que no es mate.
  const contestar = (pos, ana) => page.evaluate(({ pos, ana }) => {
    const q = window.__tablas.questions[window.__tablas.questions.length - 1];
    const g = new Chess(q.fen);
    const otra = g.moves({ verbose: true }).find((m) => !(m.from === pos.from && m.to === pos.to) && (g.move(m), !g.in_checkmate() + (g.undo(), 0)));
    window.__tablas.question_answers.push({ id: "a" + q.id, question_id: q.id, student_id: "u-ana", moves: [ana ? pos.from + pos.to : otra.san], is_correct: null },
      { id: "b" + q.id, question_id: q.id, student_id: "u-beto", moves: [otra.san], is_correct: null });
  }, { pos, ana });
  await contestar(delTest[0].solucion, true);
  await page.click("#ronda-siguiente-btn");
  await page.waitForFunction(() => window.__inserts.filter((i) => i.tabla === "questions").length === 2, null, { timeout: 6000 });
  igual("la segunda es la segunda del test", (await preguntasHechas(page))[1].fen === delTest[1].fen, true);
  await contestar(delTest[1].solucion, false);
  await page.click("#ronda-terminar-btn");
  await page.waitForFunction(() => document.getElementById("ronda-resultado").checkVisibility(), null, { timeout: 5000 });
  igual("calificadas con la clave del libro: Ana bien y mal, Beto mal y mal",
    await page.evaluate(() => window.__tablas.question_answers.map((a) => a.student_id.slice(2) + ":" + a.is_correct)), ["ana:true", "beto:false", "ana:false", "beto:false"]);
  const F = require("../js/mtf-fuerza.js");
  const fAna = F.fuerza([{ elo: delTest[0].elo, buena: true }, { elo: delTest[1].elo, buena: false }]);
  const filas = await page.$$eval("#ronda-tabla-mtf tbody tr", (trs) => trs.map((tr) => [...tr.children].map((c) => c.textContent.replace(/\s+/g, " ").trim())));
  igual("la tabla: nombre, jugada de cada posición, puntos, nota y Elo", filas.map((f) => [f[0], f[3], f[4], f[5]]),
    [["Ana Rojas", "5/10", "5", F.textoCorto(fAna).replace(/^Elo /, "")], ["Alumno", "0/10", "0", F.textoCorto(F.fuerza([{ elo: delTest[0].elo, buena: false }, { elo: delTest[1].elo, buena: false }])).replace(/^Elo /, "")]]);
  igual("la jugada de Ana en la 1, escrita como en el libro", filas[0][1], "✅ buena: " + delTest[0].primera);
  igual("se ve la tabla y el botón de la hoja de cálculo", [await seVe(page, "#ronda-tabla-mtf"), await seVe(page, "#ronda-csv-btn")], [true, true]);
  const [descarga] = await Promise.all([page.waitForEvent("download"), page.click("#ronda-csv-btn")]);
  const contenido = fs.readFileSync(await descarga.path(), "utf8");
  igual("la hoja de cálculo trae el test y a los dos", [/^\ufeff?Test;Mide tu fuerza 1, test 40/.test(contenido), contenido.includes("Ana Rojas;buena: "), /\.csv$/.test(descarga.suggestedFilename())], [true, true, true]);
  igual("sin errores en consola", errores, []);
  await ctx.close();

  // Sin ningún volumen, se dice y no se ofrece nada.
  const b = await abrir(browser, "u-profe", CLASE, { game_state: [fila()] });
  await b.page.evaluate(() => { activateTeacherTab("preguntar"); document.getElementById("ronda-caja").open = true; });
  await b.page.getByRole("button", { name: "Elegir el test" }).click();
  await b.page.waitForFunction(() => /ningún volumen/.test(document.getElementById("mtf-clase-estado").textContent), null, { timeout: 8000 });
  igual("sin volúmenes, no hay lista", await seVe(b.page, "#mtf-clase-elegir"), false);
  await b.ctx.close();
}

async function pruebaCallados(browser) {
  console.log("\n=== Quién lleva un rato sin contestar ===");
  const ahora = Date.now();
  const q = (id, min) => ({ id, fen: INICIO, tipo: "jugada", class_session_id: "c-viva", created_by: "u-profe", closed_at: "x", expected_plies: 1,
    created_at: new Date(ahora - min * 1000).toISOString() });
  const { page, ctx, errores } = await abrir(browser, "u-profe", CLASE, {
    game_state: [fila()],
    questions: [q("q1", 40), q("q2", 30), q("q3", 20), q("q4", 10)],
    question_answers: [
      { id: "a1", question_id: "q1", student_id: "u-ana", moves: ["e4"] },
      ...["q1", "q2", "q3", "q4"].map((x, i) => ({ id: "b" + i, question_id: x, student_id: "u-beto", moves: ["e4"] })),
    ],
  });
  await page.evaluate(() => { window.__entraAlumno(); window.__entraOtroAlumno(); });
  await page.waitForFunction(() => document.getElementById("callados-aviso").checkVisibility(), null, { timeout: 5000 });
  igual("al profe le avisa de Ana, no de Beto", await page.evaluate(() => [...document.querySelectorAll("#callados-lista li span")].map((s) => s.textContent)),
    ["Ana Rojas — 3 de las últimas 4 sin contestar"]);
  await page.getByRole("button", { name: "Darle el turno a Ana Rojas" }).click();
  await page.waitForFunction(() => window.__inserts.some((i) => i.tabla === "clase_elegidos"), null, { timeout: 5000 });
  igual("el turno queda con origen «profe» (no como un sorteo)", await page.evaluate(() => [window.__inserts.find((i) => i.tabla === "clase_elegidos").fila.origen,
    window.__updates.filter((u) => u.campos.elegido).pop().campos.elegido.motivo]), ["profe", "profe"]);
  igual("sin errores en consola", errores, []);
  await ctx.close();

  const a = await abrir(browser, "u-ana", CLASE, { game_state: [fila()], questions: [q("q1", 40), q("q2", 30), q("q3", 20), q("q4", 10)] });
  await a.page.waitForTimeout(800);
  igual("la clase nunca lo ve", await seVe(a.page, "#callados-aviso"), false);
  await a.ctx.close();
}

async function pruebaVistaDeAlumno(browser) {
  console.log("\n=== «Ver como alumno» ===");
  {
    const { page, ctx, errores } = await abrir(browser, "u-profe", CLASE, { game_state: [fila()] });
    igual("el profe tiene el botón", await seVe(page, "#vista-alumno-btn"), true);
    const [ventana] = await Promise.all([ctx.waitForEvent("page"), page.click("#vista-alumno-btn")]);
    igual("abre otra ventana como alumno", new URL(ventana.url()).search, "?como=alumno");
    await ventana.close();
    igual("sin errores en consola", errores, []);
    await ctx.close();
  }
  const pregunta = { id: "q1", fen: INICIO, prompt: "¿Qué jugarías?", created_by: "u-profe", created_at: new Date().toISOString(), closed_at: null, expected_plies: 1, tipo: "jugada", class_session_id: "c-viva" };
  const { page, ctx, errores } = await abrir(browser, "u-profe", CLASE, {
    game_state: [fila({ podio: { at: "p", con_nombres: true, lineas: [{ id: "u-ana", nombre: "Ana Rojas", puntos: 3, puesto: 1 }] } })], questions: [pregunta],
  }, { ruta: "/sesion.html?como=alumno" });
  await page.waitForFunction(() => document.getElementById("question-card").checkVisibility(), null, { timeout: 10000 });
  igual("dice que es la vista de alumno y que no se manda nada", [await seVe(page, "#vista-previa-barra"), await page.textContent("#role-badge")], [true, "Vista de alumno"]);
  igual("ve lo del alumno: la pregunta y el podio con su lugar", [await seVe(page, "#question-card"), await page.textContent("#podio-tu-lugar")],
    [true, "Todavía no sumaste puntos en esta clase: contesta la próxima pregunta."]);
  igual("y no lo del profe", [await seVe(page, "#teacher-toolbar"), await seVe(page, "#teacher-tabs-wrap")], [false, false]);
  await page.click('#question-board [data-square="e2"]');
  await page.click('#question-board [data-square="e4"]');
  await page.waitForTimeout(600);
  igual("contestar no manda nada (ni la respuesta ni la de en curso)", await page.evaluate(() => window.__inserts.filter((i) => /question_answers|respuestas_en_curso/.test(i.tabla)).length), 0);
  igual("su presencia entra como «vista-previa», no como alumno", await page.evaluate(() => [...new Set((window.__tracks || []).map((t) => t.role))]), ["vista-previa"]);
  igual("sin errores en consola", errores, []);
  await ctx.close();
}

(async () => {
  laParteQueNoTocaLaPagina();
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    await pruebaRonda(browser);
    await pruebaMtf(browser);
    await pruebaCallados(browser);
    await pruebaVistaDeAlumno(browser);
  } catch (e) {
    console.log("  ✗ la prueba se cayó: " + (e && e.stack || e));
    fallos += 1;
  } finally {
    await browser.close();
  }
  console.log(fallos ? `\n${fallos} fallo(s).` : "\nTodo bien: la ronda rápida, el aviso de quién no contesta y la vista de alumno.");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
