#!/usr/bin/env node
/* Comprueba Caldeloco (caldeloco.html + js/caldeloco-motor.js).
 *
 * Las reglas son de un tablero que no es el de siempre (16×16, dos reyes por
 * bando), así que lo que se rompe acá no da ningún error: una jugada de más o
 * de menos se ve igual de bien en la pantalla. Por eso se miden contra
 * chess.js y no contra sí mismas.
 *
 * Dos partes:
 *   1. Sin navegador, las reglas. Una posición de ajedrez normal puesta en la
 *      esquina a1–h8 del tablero de 16×16, con UN rey por bando, tiene las
 *      mismas jugadas legales que en chess.js, contando solo las que se quedan
 *      en la esquina: sin nada afuera, nadie da jaque desde afuera. Se apartan
 *      las dos cosas que cambian a propósito: el peón negro sale de la fila 15
 *      (no de la 7) y el blanco corona en la 16 (no en la 8). Se juegan 300
 *      partidas al azar. Además: la posición inicial, los cuatro enroques, el
 *      rey que cae cuando no se pueden salvar los dos, que la partida sigue con
 *      un rey y se gana al derribar el segundo, y que la computadora juega
 *      legal y remata.
 *   2. En un navegador de verdad: sin sesión manda al login; con sesión el
 *      tablero tiene 256 casillas y una sola parada de tabulador, se juega
 *      tocando y escribiendo, la computadora contesta, «Deshacer» devuelve las
 *      dos jugadas, las flechas no se salen del tablero, y no hay errores en
 *      la consola.
 *
 * Uso:  node herramientas/verificar-caldeloco.js   [--sin-navegador]
 *       (el corredor levanta el sitio en el 8777; a mano:
 *        python3 -m http.server 8777 desde la raíz)
 */
"use strict";
const path = require("path");
const { Chess } = require("chess.js");
const M = require(path.join(__dirname, "..", "js", "caldeloco-motor.js"));

const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || "http://localhost:8777";

let fallos = 0;
function igual(nombre, hallado, esperado) {
  const a = typeof hallado === "object" ? JSON.stringify(hallado) : String(hallado);
  const b = typeof esperado === "object" ? JSON.stringify(esperado) : String(esperado);
  if (a !== b) { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos += 1; }
  else console.log("  ✓ " + nombre + ": " + (a.length > 90 ? a.slice(0, 90) + "…" : a));
}
function cierto(nombre, cond, detalle) { igual(nombre + (detalle ? " (" + detalle + ")" : ""), !!cond, true); }
function azarCon(semilla) {
  let s = semilla >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const casilla = (sq) => M.leerCasilla(sq);
const clave = (j) => M.nombre(j.fr, j.fc) + M.nombre(j.tr, j.tc) + (j.promo || "");

// La posición de chess.js puesta en la esquina a1–h8 del tablero de 16×16.
function desdeChess(ch) {
  const b = M.vacio(), campos = ch.fen().split(" "), enroques = campos[2];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const p = ch.get("abcdefgh"[c] + (r + 1));
    if (p) b[r][c] = { t: p.type, c: p.color, m: true };
  }
  const libre = (sq, letra) => { const x = casilla(sq), p = b[x.r][x.c]; if (p && enroques.indexOf(letra) >= 0) p.m = false; };
  for (const [color, fila, K, Q] of [["w", 0, "K", "Q"], ["b", 7, "k", "q"]]) {
    const rey = b[fila][4];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const p = b[r][c]; if (p && p.t === "k" && p.c === color) p.id = "izquierdo"; }
    if (rey && rey.t === "k" && rey.c === color && (enroques.indexOf(K) >= 0 || enroques.indexOf(Q) >= 0)) rey.m = false;
    libre("h" + (fila + 1), K);
    libre("a" + (fila + 1), Q);
  }
  return { b, turno: campos[1], ap: campos[3] === "-" ? null : casilla(campos[3]), cap: null, ult: null };
}

/* ------------------------------------------------------------ 1. las reglas */
function reglas() {
  console.log("\n— La posición inicial —");
  const ini = M.inicial();
  igual("blancas, fila 1: dos juegos completos", ini.b[0].map((p) => p.t).join(""), "rnbqkbnrrnbqkbnr");
  igual("negras, fila 16: lo mismo", ini.b[15].map((p) => p.t + p.c).join(" ").replace(/b(?= |$)/g, ""), "r n b q k b n r r n b q k b n r");
  igual("dos reyes por bando: el izquierdo en e y el derecho en m", M.reyes(ini.b, "w").map((k) => k.id + " " + M.nombre(k.r, k.c)), ["izquierdo e1", "derecho m1"]);
  igual("16 peones por bando, en las filas 2 y 15", [ini.b[1].filter((p) => p.t === "p").length, ini.b[14].filter((p) => p.t === "p").length], [16, 16]);
  igual("las primeras jugadas: 32 de peón y 8 de caballo", M.legales(ini).jugadas.length, 40);

  console.log("\n— 300 partidas al azar, posición por posición contra chess.js —");
  let posiciones = 0, distintas = 0, jaqueMal = 0, alPaso = 0, enroques = 0, primeraFalla = null;
  const fuera = (m) => (m.color === "b" && m.piece === "p" && m.flags.indexOf("b") >= 0) || (m.color === "w" && m.piece === "p" && m.to[1] === "8");
  const fueraNuestra = (pos, j) => { const p = pos.b[j.fr][j.fc]; return p.t === "p" && p.c === "w" && j.tr === 7; };
  for (let semilla = 1; semilla <= 300; semilla++) {
    const azar = azarCon(semilla), ch = new Chess();
    for (let ply = 0; ply < 140 && !ch.game_over(); ply++) {
      const pos = desdeChess(ch);
      const deChess = ch.moves({ verbose: true }).filter((m) => !fuera(m)).map((m) => m.from + m.to + (m.promotion || "")).sort();
      const nuestras = M.legales(pos).jugadas.filter((j) => j.tr < 8 && j.tc < 8 && !fueraNuestra(pos, j)).map(clave).sort();
      posiciones++;
      if (JSON.stringify(deChess) !== JSON.stringify(nuestras)) {
        distintas++;
        if (!primeraFalla) primeraFalla = { fen: ch.fen(), chess: deChess, motor: nuestras };
      }
      if (ch.in_check() !== (M.enJaque(pos, pos.turno).length > 0)) jaqueMal++;
      const todas = ch.moves({ verbose: true });
      const m = todas[Math.floor(azar() * todas.length)];
      if (m.flags.indexOf("e") >= 0) alPaso++;
      if (m.flags.indexOf("k") >= 0 || m.flags.indexOf("q") >= 0) enroques++;
      ch.move(m);
    }
  }
  console.log("    (" + posiciones + " posiciones; " + alPaso + " capturas al paso y " + enroques + " enroques por el camino)");
  igual("las jugadas legales son las mismas que las de chess.js", distintas, 0);
  if (primeraFalla) console.log("      la primera distinta: " + JSON.stringify(primeraFalla));
  igual("el jaque es el mismo", jaqueMal, 0);
  cierto("por el camino hubo al paso y enroques", alPaso > 0 && enroques > 0);

  console.log("\n— Lo que es propio de Caldeloco —");
  const libre = M.inicial();
  for (const c of [1, 2, 3, 5, 6, 9, 10, 11, 13, 14]) libre.b[0][c] = null;
  igual("cada rey se enroca con las torres de su juego, a los dos lados",
    M.legales(libre).jugadas.filter((j) => j.enroque).map((j) => M.nombre(j.fr, j.fc) + "-" + M.nombre(j.tr, j.tc)).sort(), ["e1-c1", "e1-g1", "m1-k1", "m1-o1"]);
  const enr = M.aplicar(libre, M.legales(libre).jugadas.find((j) => j.enroque && j.fc === 12 && j.tc === 14));
  igual("el enroque corto del rey derecho deja la torre en n1", [enr.b[0][14] && enr.b[0][14].t, enr.b[0][13] && enr.b[0][13].t, enr.b[0][15]], ["k", "r", null]);
  const doble = M.inicial();
  igual("el peón negro avanza dos desde la fila 15", M.legales(M.aplicar(doble, M.legales(doble).jugadas[0])).jugadas.some((j) => j.fr === 14 && j.tr === 12), true);

  // Los dos reyes blancos en la fila 1, una torre negra en la fila 1 y otra en
  // la 2: los dos quedan en jaque y no hay forma de salvarlos.
  const b = M.vacio();
  b[0][0] = { t: "k", c: "w", m: true, id: "izquierdo" };
  b[0][15] = { t: "k", c: "w", m: true, id: "derecho" };
  b[0][7] = { t: "r", c: "b", m: true };
  b[1][7] = { t: "r", c: "b", m: true };
  b[15][8] = { t: "k", c: "b", m: true, id: "derecho" };
  b[15][0] = { t: "p", c: "w", m: true };   // para que no sean solo reyes
  let pos = { b, turno: "w", ap: null, cap: null, ult: null };
  const L = M.legales(pos);
  cierto("si no se pueden salvar, igual hay jugadas (no es mate de una)", L.jugadas.length > 0 && L.forzado > 0, "forzado " + L.forzado);
  pos = M.aplicar(pos, L.jugadas[0]);
  const capRey = M.legales(pos).jugadas.filter((j) => pos.b[j.tr][j.tc] && pos.b[j.tr][j.tc].t === "k");
  cierto("y el rival puede capturar un rey en jaque", capRey.length > 0);
  const tras = M.aplicar(pos, capRey[0]);
  igual("la planilla dice que cae un rey", / \(cae un rey\)$/.test(M.nota(pos, capRey[0], tras)), true);
  igual("con un rey en pie, la partida sigue", [M.reyes(tras.b, "w").length, M.estado(tras).fin], [1, false]);

  // El último rey blanco, a tiro: derribarlo gana.
  const b2 = M.vacio();
  b2[0][0] = { t: "k", c: "w", m: true, id: "izquierdo" };
  b2[0][5] = { t: "q", c: "b", m: true };
  b2[15][8] = { t: "k", c: "b", m: true, id: "derecho" };
  b2[15][15] = { t: "k", c: "b", m: true, id: "izquierdo" };
  const fin = { b: b2, turno: "b", ap: null, cap: null, ult: null };
  const remate = M.jugadaDeLaComputadora(fin, azarCon(3));
  igual("la computadora derriba el último rey cuando puede", remate && M.nombre(remate.tr, remate.tc), "a1");
  const ganada = M.estado(M.aplicar(fin, remate));
  igual("y la partida termina: ganan las negras", [ganada.fin, ganada.gana], [true, "b"]);

  console.log("\n— La computadora contra sí misma —");
  let p2 = M.inicial(), n = 0, ilegal = 0;
  while (!M.estado(p2).fin && n < 200) {
    const j = M.jugadaDeLaComputadora(p2, azarCon(n + 11));
    if (!M.legales(p2).jugadas.some((x) => clave(x) === clave(j))) ilegal++;
    p2 = M.aplicar(p2, j);
    n++;
  }
  igual("200 medias jugadas, todas legales", [n, ilegal], [200, 0]);

  console.log("\n— Lo que se escribe —");
  const lj = (t) => { const q = M.leerJugada(t); return q && M.nombre(q.desde.r, q.desde.c) + M.nombre(q.hasta.r, q.hasta.c) + (q.promo || ""); };
  igual("«e2 e4», «m1-o1», «k12k10» y «e15 e16 D»", [lj("e2 e4"), lj("m1-o1"), lj("k12k10"), lj("e15 e16 D")], ["e2e4", "m1o1", "k12k10", "e15e16q"]);
  igual("una casilla que no existe no se lee", [lj("q2 q4"), lj("a17 a18")], [null, null]);
}

/* ------------------------------------------------------- 2. en el navegador */
const CON_SESION = `
(function () {
  window.sb = { auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: "u-ana" } } } }),
                        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    from: () => ({ select() { return this; }, eq() { return this; }, in() { return this; }, order() { return this; },
                   limit() { return this; }, upsert() { return this; }, insert() { return this; }, update() { return this; },
                   maybeSingle() { return Promise.resolve({ data: null, error: null }); },
                   single() { return Promise.resolve({ data: null, error: null }); },
                   then(r) { return Promise.resolve({ data: [], error: null }).then(r); } }),
    rpc: () => ({ then(r) { return Promise.resolve({ data: [], error: null }).then(r); } }),
    channel: () => ({ on() { return this; }, subscribe() { return this; }, track() {}, presenceState() { return {}; } }),
    removeChannel() {} };
})();
`;
const SIN_SESION = CON_SESION.replace('session: { user: { id: "u-ana" } }', "session: null");

async function abrir(browser, ruta, cliente) {
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1280, height: 1000 } });
  await ctx.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
  await ctx.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await ctx.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await ctx.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: cliente || CON_SESION }));
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errores.push("console: " + m.text()); });
  await page.goto(BASE + ruta, { waitUntil: "networkidle" });
  return { page, ctx, errores };
}
const planilla = (page) => page.$$eval("#planilla li", (ls) => ls.map((l) => l.textContent.replace(/\s+/g, " ").trim()).join(" "));

async function navegador() {
  const { chromium } = require("./lib/playwright-con-sesion");
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    console.log("\n— Sin sesión —");
    {
      const { page, ctx } = await abrir(browser, "/caldeloco.html", SIN_SESION);
      await page.waitForTimeout(400);
      cierto("manda a iniciar sesión", /login\.html/.test(page.url()), page.url());
      await ctx.close();
    }

    console.log("\n— Contra la computadora —");
    const { page, ctx, errores } = await abrir(browser, "/caldeloco.html");
    await page.waitForSelector("#app:not(.hidden)");
    const casillas = await page.$$eval("#board [data-square]", (cs) => cs.map((c) => c.dataset.square));
    igual("el tablero tiene 256 casillas, de a16 arriba a la izquierda a p1 abajo a la derecha", [casillas.length, casillas[0], casillas[255]], [256, "a16", "p1"]);
    const forma = await page.$eval("#board", (b) => { const r = b.getBoundingClientRect(); return [Math.round(r.height / r.width * 10) / 10, r.width > 300]; });
    igual("es cuadrado y se ve grande", forma, [1, true]);
    igual("las 256 casillas se ven", await page.$$eval("#board [data-square]", (cs) => cs.filter((c) => c.checkVisibility()).length), 256);
    igual("una sola parada de tabulador en el tablero", await page.$$eval("#board [data-square]", (cs) => cs.filter((c) => c.tabIndex === 0).length), 1);
    igual("la casilla dice qué tiene", await page.$eval('#board [data-square="m1"]', (c) => c.getAttribute("aria-label")), "m1, rey blanco derecho");
    igual("y la torre es «negra», no «negro»", await page.$eval('#board [data-square="p16"]', (c) => c.getAttribute("aria-label")), "p16, torre negra");
    igual("los cuatro reyes están en pie", await page.$eval("#reyes", (e) => (e.textContent.match(/en pie/g) || []).length), 4);

    await page.click('#board [data-square="e2"]');
    cierto("al tocar el peón queda elegido", /elegida/.test(await page.$eval('#board [data-square="e2"]', (c) => c.getAttribute("aria-label"))));
    await page.click('#board [data-square="e4"]');
    await page.waitForFunction(() => /^1\.\s*e2–e4\s+\S/.test(document.getElementById("planilla").textContent.trim()), null, { timeout: 5000 });
    cierto("la jugada y la respuesta de la computadora van a la planilla", /^1\. e2–e4 \S+/.test(await planilla(page)), await planilla(page));
    // El aviso se escribe 40 ms después (para que el lector lo lea otra vez).
    await page.waitForFunction(() => /te toca/i.test(document.getElementById("aviso").textContent), null, { timeout: 3000 }).catch(() => {});
    const aviso = await page.$eval("#aviso", (e) => e.textContent);
    cierto("el aviso dice de quién es el turno", /te toca/i.test(aviso), aviso);

    console.log("\n— Escribiendo —");
    await page.fill("#jugada", "l2 l4");
    await page.press("#jugada", "Enter");
    await page.waitForFunction(() => document.querySelectorAll("#planilla li").length === 2 && /2\.\s*l2–l4\s+\S/.test(document.querySelectorAll("#planilla li")[1].textContent), null, { timeout: 5000 });
    cierto("«l2 l4» escrito se juega, y la computadora contesta", /2\. l2–l4 \S/.test(await planilla(page)), await planilla(page));
    await page.fill("#jugada", "a1 a5");
    await page.press("#jugada", "Enter");
    await page.waitForTimeout(150);
    const msg = await page.$eval("#jugada-msg", (e) => e.textContent);
    cierto("una jugada que no se puede hacer no se hace, y se dice", /no se puede/.test(msg) && (await page.$$eval("#planilla li", (ls) => ls.length)) === 2, msg);

    console.log("\n— Deshacer —");
    const primera = await page.$eval("#planilla li", (li) => li.textContent);
    await page.click("#btn-deshacer");
    await page.waitForTimeout(700);
    igual("contra la computadora, deshace tu jugada y la de ella, y no vuelve a jugar sola",
      await page.$$eval("#planilla li", (ls) => ls.map((l) => l.textContent)), [primera]);

    console.log("\n— Con las flechas —");
    await page.focus('#board [data-square="a16"]');
    for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowRight");
    igual("a la derecha no se pasa de la columna p", await page.evaluate(() => document.activeElement.dataset.square), "p16");
    await page.keyboard.press("PageDown");
    igual("y hacia abajo llega a la fila 1", await page.evaluate(() => document.activeElement.dataset.square), "p1");
    await page.keyboard.press("Home");
    igual("Inicio va al principio de la fila", await page.evaluate(() => document.activeElement.dataset.square), "a1");

    console.log("\n— Dos jugadores en el mismo aparato —");
    await page.selectOption("#modo", "2p");
    await page.click("#btn-nueva");
    const dialogo = page.locator('dialog[data-avisos="confirmar"]');
    cierto("con la partida a medias pregunta antes de tirarla", await dialogo.evaluate((d) => d.open));
    await dialogo.getByRole("button", { name: "Empezar otra" }).click();
    await page.click('#board [data-square="d2"]');
    await page.click('#board [data-square="d4"]');
    await page.waitForTimeout(600);
    igual("nadie contesta solo: le toca a las negras", await planilla(page), "1. d2–d4");
    await page.click('#board [data-square="j15"]');
    await page.click('#board [data-square="j13"]');
    igual("y se juega por turnos", await planilla(page), "1. d2–d4 j15–j13");

    igual("sin errores en la consola", errores, []);
    await ctx.close();
  } finally {
    await browser.close();
  }
}

(async () => {
  reglas();
  if (!process.argv.includes("--sin-navegador")) await navegador();
  console.log(fallos ? "\n✗ " + fallos + " comprobación(es) fallaron." : "\n✓ Todo bien.");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
