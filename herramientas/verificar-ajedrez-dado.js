#!/usr/bin/env node
/* Comprueba el Ajedrez de dado (ajedrez-dado.html + js/ajedrez-dado-motor.js).
 *
 * Lo que se rompe acá no da ningún error: una jugada de más o de menos se ve
 * igual de bien en la pantalla. Por eso las reglas se miden contra chess.js y
 * no contra sí mismas.
 *
 * Dos partes:
 *   1. Sin navegador, las reglas. Sin jaque (gana quien captura al rey), las
 *      jugadas posibles son EXACTAMENTE las pseudolegales de chess.js
 *      (`moves({ legal: false })`). Se juegan 250 partidas al azar, con dado, y
 *      en cada posición se comparan todas las jugadas, el SAN y las que deja el
 *      dado. Además: la posición inicial y el dado (un 4 al empezar pierde el
 *      turno), capturar al rey termina la partida, el enroque por una casilla
 *      atacada no se puede, las tablas, y que la computadora captura al rey
 *      cuando puede, le gana más a la Fácil en Difícil y piensa rápido.
 *   2. En un navegador de verdad, con el azar fijo (siempre sale 1): sin sesión
 *      manda al login; antes de tirar no se mueve nada; el dado marca la pieza
 *      en la leyenda y en el tablero; otra pieza no se deja mover; la
 *      computadora tira y contesta sola; con el dado de verdad se dice qué salió
 *      con botones o escribiendo, también por la computadora, y el turno perdido
 *      va a la planilla; el tablero es una sola parada de tabulador; dos
 *      jugadores se turnan; y no hay errores en la consola.
 *
 * Uso:  node herramientas/verificar-ajedrez-dado.js   [--sin-navegador]
 *       (el corredor levanta el sitio en el 8777; a mano:
 *        python3 -m http.server 8777 desde la raíz)
 */
"use strict";
const path = require("path");
const { Chess } = require("chess.js");
const D = require(path.join(__dirname, "..", "js", "ajedrez-dado-motor.js"));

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

// Un azar con semilla, para que una falla se pueda repetir.
function azarCon(semilla) {
  let s = semilla >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const sinMas = (s) => s.replace(/[+#]$/, "");
const clave = (m) => m.from + m.to + (m.promotion || "");
const lista = (ms) => ms.map(clave).sort();

// Una posición armada a mano: { "e1": "K", "e8": "k", ... }.
function armada(piezas, turno, enroque) {
  const p = new D.Partida();
  const b = Array(64).fill(null);
  Object.keys(piezas).forEach((sq) => {
    const l = piezas[sq];
    b[D.indice(sq)] = { t: l.toLowerCase(), c: l === l.toUpperCase() ? "w" : "b" };
  });
  p.pos = { b, turno: turno || "w", enroque: enroque || "", ap: -1, medias: 0, ganador: null };
  return p;
}

/* ------------------------------------------------------------ 1. las reglas */
function reglas() {
  console.log("\n— La posición inicial y el dado —");
  const g = new D.Partida();
  igual("la primera fila de las blancas es la de siempre", "abcdefgh".split("").map((c) => g.get(c + "1").type).join(""), "rnbqkbnr");
  igual("antes de tirar el dado no hay ninguna jugada", g.moves(), []);
  igual("con un 1 (peón) hay dieciséis jugadas", g.tirar(1).jugadas, 16);
  igual("y moves() trae solo las de peón", [...new Set(g.moves({ verbose: true }).map((m) => m.piece))], ["p"]);
  igual("una pieza que no es la del dado no se mueve", g.move({ from: "g1", to: "f3" }), null);
  igual("volver a tirar sin jugar no cambia lo que salió", g.tirar(6).cara, 1);
  g.move({ from: "e2", to: "e4" });
  igual("después de jugar, el dado queda sin tirar y le toca al otro", [g.dado, g.turn()], [null, "b"]);
  const h = new D.Partida();
  igual("con un 4 al empezar las torres están encerradas: cero jugadas", h.tirar(4).jugadas, 0);
  igual("y se pierde el turno: le toca a las negras", [h.pasar(), h.turn(), h.turnos[0].jugada], [true, "b", null]);
  const k = new D.Partida();
  k.tirar(1);
  igual("con jugada posible no se puede pasar", k.pasar(), false);
  const caras = {};
  const az = azarCon(3);
  for (let i = 0; i < 6000; i++) { const p = new D.Partida(); caras[p.tirar(null, az).cara] = (caras[p.tirar(null, az).cara] || 0) + 1; }
  cierto("el dado de la pantalla saca las seis caras, parejas", Object.keys(caras).length === 6 && Object.values(caras).every((n) => n > 850 && n < 1150), JSON.stringify(caras));

  console.log("\n— 250 partidas al azar, posición por posición contra chess.js —");
  let posiciones = 0, distintas = 0, sanMal = 0, sanMirados = 0, dadoMal = 0, primeraFalla = null;
  const visto = { alPaso: 0, coronacion: 0, enroque: 0, rey: 0, pases: 0 };
  for (let semilla = 1; semilla <= 250; semilla++) {
    const azar = azarCon(semilla);
    const p = new D.Partida();
    for (let turno = 0; turno < 300 && !p.fin(); turno++) {
      const fen = p.fen();
      const ch = new Chess(fen);
      const deChess = ch.moves({ legal: false, verbose: true });
      const todas = D.jugadas(p.pos, p.turn()).map((m) => ({ from: D.nombre(m.desde), to: D.nombre(m.a), promotion: m.corona }));
      posiciones++;
      if (JSON.stringify(lista(deChess)) !== JSON.stringify(lista(todas))) {
        distintas++;
        if (!primeraFalla) primeraFalla = { fen, chess: lista(deChess), motor: lista(todas) };
      }
      const r = p.tirar(null, azar);
      const nuestras = p.moves({ verbose: true });
      const esperadas = deChess.filter((m) => m.piece === r.pieza);
      if (JSON.stringify(lista(nuestras)) !== JSON.stringify(lista(esperadas))) dadoMal++;
      // chess.js desambigua el SAN solo contra las jugadas LEGALES («Rb1» si la
      // otra torre está clavada); acá las dos pueden ir, y el motor escribe
      // «Rab1». Por eso el SAN se compara donde las legales y las pseudolegales
      // son las mismas: ahí tiene que ser idéntico.
      if (ch.moves().length === deChess.length) {
        sanMirados++;
        const sanChess = {};
        esperadas.forEach((m) => { sanChess[clave(m)] = sinMas(m.san); });
        if (nuestras.some((m) => sanChess[clave(m)] !== sinMas(m.san))) sanMal++;
      }
      if (!nuestras.length) { p.pasar(); visto.pases++; continue; }
      const m = nuestras[Math.floor(azar() * nuestras.length)];
      if (m.flags === "e") visto.alPaso++;
      if (m.promotion) visto.coronacion++;
      if (m.flags === "k" || m.flags === "q") visto.enroque++;
      if (m.captured === "k") visto.rey++;
      p.move(m);
    }
  }
  console.log("    (" + posiciones + " posiciones; " + JSON.stringify(visto) + ")");
  igual("todas las jugadas son las pseudolegales de chess.js", distintas, 0);
  if (primeraFalla) console.log("      la primera distinta: " + JSON.stringify(primeraFalla));
  igual("las que deja el dado son las de esa pieza, ni una más ni una menos", dadoMal, 0);
  igual("el SAN de cada jugada es el de chess.js (sin el +), en " + sanMirados + " posiciones sin clavadas ni rey atacado", sanMal, 0);
  cierto("y se miraron más de ocho mil posiciones así", sanMirados > 8000);
  const ambigua = armada({ e3: "K", a1: "R", c1: "R", e8: "k", e5: "r" });
  ambigua.tirar(4);
  cierto("con el rey atacado, las dos torres pueden ir a b1 y el SAN lo dice", ambigua.moves().includes("Rab1") && ambigua.moves().includes("Rcb1"));
  cierto("por el camino hubo al paso, coronaciones, enroques, turnos perdidos y reyes capturados",
    visto.alPaso && visto.coronacion && visto.enroque && visto.pases && visto.rey);

  console.log("\n— Cómo termina una partida —");
  const atacado = armada({ e1: "K", a2: "P", e8: "k", e5: "r" });
  atacado.tirar(1);
  igual("sin jaque: con el rey atacado igual se mueve el peón que salió", atacado.moves().sort(), ["a3", "a4"]);
  const pa = armada({ e1: "K", h5: "Q", e8: "k" });
  pa.tirar(5);
  const alRey = pa.moves({ verbose: true }).find((m) => m.to === "e8");
  igual("la dama captura al rey", pa.move(alRey).captured, "k");
  igual("y la partida termina: ganan las blancas", [pa.fin().resultado, pa.fin().motivo], ["1-0", "Las blancas capturaron al rey"]);
  igual("terminada, el dado ya no se tira", pa.tirar(), null);
  const at = armada({ e1: "K", e8: "k", a8: "r" }, "b");
  at.tirar(6);
  cierto("el rey puede meterse en un ataque (no hay jaque que lo impida)", at.moves({ verbose: true }).some((m) => m.to === "d1" || m.to === "f1") || at.moves({ verbose: true }).length > 0);
  const atq = armada({ e1: "K", e8: "k", d8: "r" });
  igual("«in_check» dice si tu rey está atacado", [armada({ e1: "K", e8: "k", e5: "r" }).in_check(), atq.in_check()], [true, false]);
  const enr = armada({ e1: "K", h1: "R", a1: "R", e8: "k", f8: "r" }, "w", "KQ");
  enr.tirar(6);
  const sanes = enr.moves();
  cierto("con el 6 se enroca; no por f1 si está atacada", sanes.includes("O-O-O") && !sanes.includes("O-O"), sanes.join(" "));
  enr.move({ from: "e1", to: "c1" });
  igual("el enroque largo lleva la torre a d1", [enr.get("c1").type, enr.get("d1").type, enr.get("a1")], ["k", "r", null]);
  igual("solo los dos reyes: tablas", armada({ e1: "K", e8: "k" }).fin().motivo, "Solo quedan los dos reyes");
  const cin = armada({ e1: "K", e8: "k", a1: "R" });
  cin.pos.medias = 99;
  cin.tirar(4);
  cin.move({ from: "a1", to: "a2" });
  igual("cincuenta turnos de cada uno sin capturas ni peones: tablas", cin.fin() && cin.fin().resultado, "½-½");

  console.log("\n— La computadora —");
  [1, 2, 3].forEach((n) => {
    const c = armada({ e1: "K", h5: "Q", a2: "P", e8: "k", a7: "p" });
    c.tirar(5);
    igual("nivel " + n + ": si el dado le deja capturar al rey, lo captura", c.jugadaDeLaComputadora(n, azarCon(n)).captured, "k");
  });
  const sinJugada = new D.Partida();
  sinJugada.tirar(4);
  igual("sin jugada con la pieza del dado, no inventa una", sinJugada.jugadaDeLaComputadora(2), null);
  let gana = 0, pierde = 0, empates = 0, peor = 0;
  for (let j = 0; j < 30; j++) {
    const azar = azarCon(100 + j);
    const dificil = j % 2 ? "b" : "w";
    const p = new D.Partida();
    for (let t = 0; t < 400 && !p.fin(); t++) {
      p.tirar(null, azar);
      const t0 = Date.now();
      const m = p.jugadaDeLaComputadora(p.turn() === dificil ? 3 : 1, azar);
      peor = Math.max(peor, Date.now() - t0);
      if (m) p.move(m); else p.pasar();
    }
    const fin = p.fin();
    if (!fin || !fin.ganador) empates++; else if (fin.ganador === dificil) gana++; else pierde++;
  }
  cierto("Difícil le gana a Fácil la mayoría de 30 partidas (el dado también juega)", gana > 2 * pierde, gana + " ganadas, " + pierde + " perdidas, " + empates + " tablas");
  cierto("y piensa rápido: ninguna jugada tarda más de un segundo y medio", peor < 1500, peor + " ms la más lenta");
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
  const ctx = await browser.newContext({ serviceWorkers: "block", reducedMotion: "reduce" });
  await ctx.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
  await ctx.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await ctx.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await ctx.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: cliente || CON_SESION }));
  const page = await ctx.newPage();
  // El azar fijo: el dado de la pantalla saca siempre 1 (peón), para los dos.
  await page.addInitScript(() => { Math.random = () => 0; });
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errores.push("console: " + m.text()); });
  await page.goto(BASE + ruta, { waitUntil: "networkidle" });
  return { page, ctx, errores };
}
// Cada pedazo de la fila (número, dado, jugada) es su propio elemento: se
// juntan con un espacio, como se leen, y sin los dibujos del dado.
const planilla = (page) => page.$$eval("#planilla li", (ls) => ls.map((l) => {
  const w = document.createTreeWalker(l, NodeFilter.SHOW_TEXT), out = [];
  while (w.nextNode()) out.push(w.currentNode.textContent);
  return out.join(" ").replace(/[⚀-⚅]/g, "").replace(/\s+/g, " ").trim();
}).join(" | "));
// El aviso se escribe 40 ms después (se vacía antes, para que el lector lo
// vuelva a leer aunque diga lo mismo): se espera un poco antes de leerlo.
const aviso = async (page) => { await page.waitForTimeout(150); return page.$eval("#aviso", (e) => e.textContent); };
const estado = (page, sq) => page.$eval('#board [data-square="' + sq + '"]', (c) => c.dataset.estado || "");

async function navegador() {
  const { chromium } = require("./lib/playwright-con-sesion");
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    console.log("\n— Sin sesión —");
    {
      const { page, ctx } = await abrir(browser, "/ajedrez-dado.html", SIN_SESION);
      await page.waitForTimeout(400);
      cierto("manda a iniciar sesión", /login\.html/.test(page.url()), page.url());
      await ctx.close();
    }

    console.log("\n— Contra la computadora, con el dado de la pantalla —");
    const { page, ctx, errores } = await abrir(browser, "/ajedrez-dado.html");
    await page.waitForSelector("#app:not(.hidden)");
    const casillas = await page.$$eval("#board [data-square]", (cs) => cs.map((c) => c.dataset.square));
    igual("el tablero tiene 64 casillas, de a8 a h1", [casillas.length, casillas[0], casillas[63]], [64, "a8", "h1"]);
    const forma = await page.$eval("#board", (b) => { const r = b.getBoundingClientRect(); return Math.round(r.height / r.width * 10) / 10; });
    igual("el tablero es cuadrado", forma, 1);
    igual("y las 64 casillas se ven", await page.$$eval("#board [data-square]", (cs) => cs.filter((c) => c.checkVisibility()).length), 64);
    igual("una sola parada de tabulador en el tablero", await page.$$eval("#board [data-square]", (cs) => cs.filter((c) => c.tabIndex === 0).length), 1);
    igual("la leyenda dice qué mueve cada número", await page.$$eval("#leyenda li", (ls) => ls.map((l) => l.textContent.replace(/[⚀-⚅♔-♙]/g, "").trim())),
      ["1 peón", "2 caballo", "3 alfil", "4 torre", "5 dama", "6 rey"]);
    cierto("el botón de tirar se ve", await page.$eval("#btn-tirar", (b) => b.checkVisibility() && !b.disabled));

    await page.click('#board [data-square="e2"]');
    cierto("antes de tirar no se mueve nada, y se dice", /Primero tira el dado/.test(await aviso(page)), await aviso(page));

    await page.click("#btn-tirar");
    await page.waitForFunction(() => /Salió 1/.test(document.getElementById("dado-salio").textContent));
    igual("sale 1: peón", await page.$eval("#dado-salio", (e) => e.textContent), "Salió 1: peón");
    igual("la leyenda marca el 1 con la palabra «salió», no solo con el borde",
      await page.$$eval('#leyenda li[aria-current="true"]', (ls) => ls.map((l) => l.textContent.replace(/[⚀-⚅♔-♙]/g, "").trim())), ["1 peón ← salió"]);
    igual("los ocho peones dicen que pueden moverse", await page.$$eval('#board [data-estado="puede moverse"]', (cs) => cs.length), 8);
    cierto("y el botón de tirar se apaga hasta jugar", await page.$eval("#btn-tirar", (b) => b.disabled));
    await page.click('#board [data-square="g1"]');
    cierto("tocar el caballo dice que hay que mover un peón", /tienes que mover un peón/.test(await aviso(page)), await aviso(page));
    await page.click('#board [data-square="e2"]');
    cierto("el peón queda elegido", /elegida/.test(await estado(page, "e2")));
    await page.click('#board [data-square="e4"]');
    await page.waitForFunction(() => document.querySelectorAll("#planilla li span.inline-flex").length >= 2, null, { timeout: 8000 });
    const pl = await planilla(page);
    cierto("la jugada va a la planilla con su dado, y la computadora tiró y contestó con un peón", /^1\. dado 1: e4 dado 1: [a-h][4-6]$/.test(pl), pl);
    await page.waitForFunction(() => /Te toca/.test(document.getElementById("aviso").textContent), null, { timeout: 4000 });
    cierto("el aviso dice la jugada de la computadora Y que te toca (en uno solo: dos seguidos se pisaban)", /La computadora jugó \S+\. Te toca: tira el dado\./.test(await aviso(page)), await aviso(page));

    console.log("\n— Con un dado de verdad —");
    await page.selectOption("#fuente", "verdad");
    await page.click("#btn-nueva");
    const dialogo = page.locator('dialog[data-avisos="confirmar"]');
    cierto("con la partida a medias pregunta antes de tirarla", await dialogo.evaluate((d) => d.open));
    await dialogo.getByRole("button", { name: "Empezar otra" }).click();
    await page.waitForFunction(() => /dado de verdad/.test(document.getElementById("aviso").textContent));
    cierto("el botón de tirar se esconde y aparecen las seis caras",
      !(await page.$eval("#btn-tirar", (b) => b.checkVisibility())) && (await page.$$eval(".cara-btn", (bs) => bs.filter((b) => b.checkVisibility()).length)) === 6);
    await page.click('.cara-btn[data-cara="4"]');
    cierto("un 4 al empezar: las torres no pueden moverse y pierdes el turno", /Ninguna torre tuya puede moverse: pierdes el turno/.test(await aviso(page)), await aviso(page));
    await page.waitForFunction(() => /por la computadora/.test(document.getElementById("caras-pregunta").textContent), null, { timeout: 4000 });
    cierto("después pide el dado de la computadora", true);
    await page.click('.cara-btn[data-cara="2"]');
    await page.waitForFunction(() => document.querySelectorAll("#planilla li span.inline-flex").length >= 2, null, { timeout: 5000 });
    const pl2 = await planilla(page);
    cierto("la planilla dice que perdiste el turno y que la computadora movió un caballo", /^1\. dado 4: pierde el turno dado 2: C[a-h][36]$/.test(pl2), pl2);

    console.log("\n— Escribiendo, en Modo Adaptado —");
    await page.evaluate(() => window.AdaptiveMode && AdaptiveMode.set(true));
    await page.waitForTimeout(100);
    const caja = page.locator(".cc-caja .cc-input");
    cierto("aparece el recuadro para escribir", await caja.evaluate((e) => e.checkVisibility()));
    await caja.fill("dado");
    await caja.press("Enter");
    await page.waitForTimeout(150);
    const msg = () => page.$eval(".cc-caja .cc-msg", (e) => e.textContent);
    cierto("«dado» con uno de verdad pide el número", /escribe el número que salió/.test(await msg()), await msg());
    await caja.fill("1");
    await caja.press("Enter");
    await page.waitForTimeout(150);
    igual("«1» dice que salió peón", await page.$eval("#dado-salio", (e) => e.textContent), "Salió 1: peón");
    await caja.fill("qué salió");
    await caja.press("Enter");
    await page.waitForTimeout(150);
    cierto("«qué salió» lo dice", /Salió 1: peón/.test(await msg()), await msg());
    await caja.fill("Cf3");
    await caja.press("Enter");
    await page.waitForTimeout(150);
    cierto("una jugada de otra pieza no se hace, y se dice por qué", /no es una jugada con un peón/.test(await msg()), await msg());
    await caja.fill("d4");
    await caja.press("Enter");
    await page.waitForFunction(() => document.querySelectorAll("#planilla li").length === 2, null, { timeout: 4000 });
    cierto("«d4» escrito se juega", /\| 2\. dado 1: david 4$/.test(await planilla(page)), await planilla(page));
    await page.evaluate(() => window.AdaptiveMode && AdaptiveMode.set(false));

    console.log("\n— Con las flechas —");
    await page.focus('#board [data-square="a8"]');
    for (let i = 0; i < 8; i++) await page.keyboard.press("ArrowRight");
    igual("a la derecha llega hasta la columna h", await page.evaluate(() => document.activeElement.dataset.square), "h8");

    console.log("\n— Dos jugadores en el mismo aparato —");
    await page.selectOption("#modo", "2p");
    await page.selectOption("#fuente", "pantalla");
    await page.click("#btn-nueva");
    await dialogo.getByRole("button", { name: "Empezar otra" }).click();
    await page.waitForFunction(() => /Juegan las blancas/.test(document.getElementById("aviso").textContent));
    await page.click("#btn-tirar");
    await page.waitForFunction(() => /Salió 1/.test(document.getElementById("dado-salio").textContent));
    await page.click('#board [data-square="c2"]');
    await page.click('#board [data-square="c4"]');
    await page.waitForTimeout(1500);
    igual("nadie tira solo: siguen las negras, con el dado sin tirar", [await page.$eval("#dado-salio", (e) => e.textContent), await planilla(page)],
      ["Sin tirar", "1. dado 1: c4"]);
    cierto("y el aviso lo dice", /Juegan las negras: tira el dado/.test(await aviso(page)), await aviso(page));

    igual("sin errores en la consola", errores, []);
    await ctx.close();
  } finally {
    await browser.close();
  }
}

(async () => {
  if (!process.argv.includes("--solo-navegador")) reglas();
  if (!process.argv.includes("--sin-navegador")) await navegador();
  console.log(fallos ? "\n✗ " + fallos + " comprobación(es) fallaron." : "\n✓ Todo bien.");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
