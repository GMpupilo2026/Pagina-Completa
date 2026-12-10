/* Pareo Integral: las normas de título dentro del torneo y los datos para
 * los informes de FIDE (js/pareo/normas.js y js/pareo/pagina-normas.js).
 *
 * Lo que se prueba, porque se rompe sin dar ningún error:
 *   - las partidas del torneo llegan a NormasTitulo como las pide el B.01:
 *     el Elo FIDE de cada rival, la federación y el título, 1-½-0 aunque el
 *     torneo dé 3 puntos por victoria, y el bye o la incomparecencia como
 *     no jugadas;
 *   - «¿qué le hace falta en la última ronda?» da normas distintas según
 *     gane, haga tablas o pierda;
 *   - los datos del IT1 dicen qué rondas cuentan, y los del IT3 cuentan
 *     federaciones y titulados;
 *   - en la página: sin la licencia (el aviso del worker) se dice qué falta;
 *     con el cálculo, la norma lograda, el detalle por artículo, la hoja del
 *     IT1 para imprimir y las normas de árbitro.
 *
 * Uso:  python3 -m http.server 8777      (desde la raíz del sitio)
 *       node herramientas/verificar-pareo-normas.js [--sin-navegador]
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const RAIZ = path.join(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || process.env.BASE || "http://localhost:8777";
const T = require(path.join(RAIZ, "js/pareo/torneo.js"));
const N = require(path.join(RAIZ, "js/pareo/normas.js"));
const NT = require(path.join(RAIZ, "js/normas-titulo.js"));
const NTo = require(path.join(RAIZ, "js/normas-torneo.js"));
const P = require("./lib/pareo-pruebas");

let fallos = 0;
const mal = (m, detalle) => { console.log("  ✗ " + m + (detalle ? "\n      " + String(detalle).slice(0, 400) : "")); fallos += 1; };
const bien = (m) => console.log("  ✓ " + m);
const ok = (c, m, detalle) => (c ? bien(m) : mal(m, detalle));
const igual = (m, a, b) => {
  const ja = JSON.stringify(a), jb = JSON.stringify(b);
  ok(ja === jb, m, ja === jb ? "" : "esperaba " + jb + ", salió " + ja);
};

// PRUEBA ANA (CRC) contra nueve titulados de cuatro federaciones, 9 rondas.
// Promedio de los rivales 2328: con 5½ de 9 (61 %, dp +80) no llega a la de
// IM (2450); con 6 (67 %, +125) sí; con 6½ (72 %, +166) también. Nunca GM.
const RIVALES = [["GM", "ESP", 2420], ["GM", "MEX", 2400], ["GM", "ARG", 2380], ["GM", "ESP", 2360], ["IM", "MEX", 2320], ["IM", "ARG", 2300], ["IM", "ESP", 2290], ["FM", "MEX", 2250], ["FM", "CRC", 2230]];
const RES = ["1", "=", "1", "=", "1", "0", "1", "=", null]; // 5½ de 8; la 9 por jugar
function torneo(puntos) {
  const jugadores = [{ id: "a", nombre: "PRUEBA ANA", fed: "CRC", eloFide: 2300, sexo: "w", fideId: "123456", retiradoDespuesDe: null }]
    .concat(RIVALES.map(([titulo, fed, elo], i) => ({ id: "r" + i, nombre: "PRUEBA RIVAL " + (i + 1), titulo, fed, eloFide: elo, sexo: "m", retiradoDespuesDe: null })));
  const t = T.nuevo({ nombre: "PRUEBA NORMAS", rondasTotales: 9, jugadores });
  if (puntos) t.puntos = Object.assign({}, t.puntos, puntos);
  T.fijarNumeracion(t);
  // Ana con blancas en las impares (1, 3…), con negras en las pares.
  const marcador = (r, blancas) => (r == null ? null : r === "=" ? "=" : ((r === "1") === blancas ? "1-0" : "0-1"));
  t.rondas = RES.map((r, i) => {
    const blancas = i % 2 === 0;
    return { mesas: [{ b: blancas ? "a" : "r" + i, n: blancas ? "r" + i : "a", r: marcador(r, blancas) }], ausencias: {} };
  });
  return t;
}

function pruebaSinNavegador() {
  console.log("\n=== Las partidas, como las pide el B.01 ===");
  let t = torneo();
  const d = N.jugadorParaNormas(t, "a");
  igual("8 partidas con resultado (la 9 está por jugar)", d.partidas.length, 8);
  igual("el rival lleva su Elo FIDE, federación y título", d.partidas[0].rival, { nombre: "PRUEBA RIVAL 1", fed: "ESP", titulo: "GM", elo: 2420 });
  igual("puntos 1, ½, 0 por partida", d.partidas.map((p) => p.puntos), [1, 0.5, 1, 0.5, 1, 0, 1, 0.5]);
  igual("la jugadora va como mujer (para WGM y WIM)", d.sexo, "f");
  const t3 = torneo({ victoria: 3, tablas: 1 });
  igual("con 3 puntos por victoria, para la norma sigue siendo 1-½-0", N.jugadorParaNormas(t3, "a").partidas.map((p) => p.puntos), [1, 0.5, 1, 0.5, 1, 0, 1, 0.5]);

  console.log("\n=== La última ronda ===");
  igual("con 8 jugadas y la 9 por jugar, nadie tiene norma todavía", N.evaluarTorneo(t, NT).map((x) => x.conNorma), [[]]);
  const esc = N.escenarios(t, NT, "a");
  igual("si gana o empata, IM (y las femeninas); si pierde, solo las femeninas (WGM y WIM)", esc.map((x) => [x.codigo, x.normas]), [["1", ["IM", "WGM", "WIM"]], ["=", ["IM", "WGM", "WIM"]], ["0", ["WGM", "WIM"]]]);
  igual("sin partida pendiente no hay escenarios", N.escenarios(t, NT, "r3"), null);

  console.log("\n=== Terminado: la norma y los datos para el IT1 y el IT3 ===");
  t.rondas[8].mesas[0].r = "1-0"; // Ana gana con blancas: 6½ de 9
  const ev = N.evaluarTorneo(t, NT);
  igual("con 6½ de 9, norma de IM, WGM y WIM", ev[0].conNorma, ["IM", "WGM", "WIM"]);
  const it1 = N.datosIT1(t, NT, "a", "IM");
  igual("IT1: Ra 2328, Rp 2494, 6½ de 9", [it1.norma, it1.ra, it1.rp, it1.puntos, it1.partidas], [true, 2328, 2494, 6.5, 9]);
  ok(it1.rondas.every((p) => p.cuenta) && it1.jugador.fideId === "123456", "IT1: las nueve rondas cuentan y va el ID FIDE");
  const it3 = N.datosIT3(t);
  igual("IT3: federaciones y titulados contados", [it3.jugadores, it3.conElo, it3.federaciones, it3.titulos], [10, 10, [["ESP", 3], ["MEX", 3], ["ARG", 2], ["CRC", 2]], [["GM", 4], ["IM", 3], ["FM", 2]]]);

  console.log("\n=== Lo que no es partida ===");
  const tb = torneo();
  tb.rondas[8].mesas[0] = { b: "a", n: null, r: "bye" };
  const pb = N.jugadorParaNormas(tb, "a").partidas;
  igual("el bye del pareo va como no jugada, con su punto (1.4.1c)", [pb.length, pb[8].jugada, pb[8].puntos], [9, false, 1]);
  tb.rondas[7].mesas[0].r = "+-"; // ronda 8: Ana (negras) pierde por incomparecencia
  igual("la incomparecencia no es partida jugada (1.4.2c)", N.jugadorParaNormas(tb, "a").partidas[7].jugada, false);
  const te = torneo(); te.tipo = "equipos";
  ok(!N.sirveParaNormas(te) && N.sirveParaNormas(t), "por equipos no hay normas de título; en un suizo sí");

  console.log("\n=== Normas de árbitro ===");
  const arb = N.normasDeArbitro(t, NTo);
  igual("con una norma de jugador posible: AI, y por eso también AF (3.12); un certificado", [arb.af.estado, arb.ai.estado, arb.certificados], ["si", "si", 1]);
}

async function pruebaPagina(browser) {
  const t = torneo();
  t.rondas[8].mesas[0].r = "1-0";
  const sembrar = (page) => page.addInitScript((x) => {
    if (localStorage.getItem("pareo_lista_v1")) return;
    localStorage.setItem("pareo_lista_v1", JSON.stringify([{ id: "tp", nombre: x.nombre, actualizado: 1 }]));
    localStorage.setItem("pareo_torneo_v1_tp", JSON.stringify(x));
    localStorage.setItem("pareo_abierto_v1", "tp");
  }, t);

  console.log("\n=== En la página, sin la licencia ===");
  {
    const { ctx, page, errores } = await P.abrirPagina(browser, BASE, "", async (p) => {
      await sembrar(p);
      // Lo que contesta el worker a quien no tiene la licencia.
      await p.route("**/js/normas-titulo.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: 'window.__codigoNegado = (window.__codigoNegado || []).concat("/js/normas-titulo.js");' }));
    });
    await page.click('[data-ficha="clasificacion"]');
    await page.waitForSelector("#pi-normas-revisar");
    ok(await P.vis(page, "#pi-normas-revisar"), "la clasificación trae «Revisar las normas»");
    await page.click("#pi-normas-revisar");
    await page.waitForSelector('[data-normas="licencia"]');
    ok(/licencia/.test(await page.textContent('[data-normas="licencia"]')) && await P.vis(page, '[data-normas="licencia"] a[href="normas-titulo.html"]'), "sin la licencia dice qué falta y enlaza la herramienta");
    igual("sin errores en la página", errores, []);
    await ctx.close();
  }

  console.log("\n=== En la página, con el cálculo ===");
  {
    const { ctx, page, errores } = await P.abrirPagina(browser, BASE, "", sembrar);
    await page.click('[data-ficha="clasificacion"]');
    await page.click("#pi-normas-revisar");
    await page.waitForSelector("#pi-normas-lista");
    igual("PRUEBA ANA con norma de IM, WGM y WIM", await page.$$eval('#pi-normas-lista li[data-id="a"] [data-norma]', (xs) => xs.map((x) => x.dataset.norma)), ["IM", "WGM", "WIM"]);
    const arts = await page.$$eval('#pi-normas-lista li[data-id="a"] details li', (xs) => xs.map((x) => x.dataset.art + ":" + x.dataset.ok));
    ok(arts.length >= 7 && arts.every((x) => x.endsWith(":true")), "el detalle, artículo por artículo, todo cumplido", arts.join(" "));
    ok(await page.$eval('#pi-normas-lista li[data-id="a"] details li', (n) => /cumple/.test(n.textContent)), "cada artículo dice con palabras si se cumple (no solo el ícono)");
    await page.click('#pi-normas-lista [data-it1="IM"]');
    await page.waitForSelector('#pi-plantilla [data-hoja="it1"]', { state: "attached" });
    igual("la hoja del IT1: 9 rondas y los totales", await page.$eval("#pi-plantilla", (n) => [n.querySelectorAll('[data-hoja="it1"] tbody tr').length, /2328/.test(n.textContent), /2494/.test(n.textContent)]), [9, true, true]);
    ok(await page.evaluate(() => document.body.classList.contains("pi-imprimiendo-plantilla")), "y se manda a imprimir como hoja aparte");
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    await page.click("#pi-normas-it3");
    await page.waitForSelector('#pi-plantilla [data-hoja="it3"]', { state: "attached" });
    ok(/ESP 3/.test(await page.textContent('#pi-plantilla [data-hoja="it3"]')), "la hoja del IT3 cuenta las federaciones");
    igual("normas de árbitro: FA, IA y categoría C", await page.$$eval("#pi-normas-arbitro [data-arbitro]", (xs) => xs.map((x) => x.dataset.arbitro)), ["af", "ai", "catC"]);
    await page.check("#pi-normas-exento");
    const g = await P.esperarGuardado(page, (l) => l[0].normasExento === true);
    ok(g[0].normasExento === true, "«exento del requisito de federaciones» queda guardado en el torneo");
    igual("sin errores en la página", errores, []);
    await ctx.close();
  }
}

(async () => {
  try { pruebaSinNavegador(); } catch (e) { mal("la parte sin navegador se cayó", e.stack); }
  if (!process.argv.includes("--sin-navegador")) {
    const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined });
    try { await pruebaPagina(browser); }
    catch (e) { mal("la prueba de la página se cayó", e.stack); }
    finally { await browser.close(); }
  }
  console.log(fallos ? `\n${fallos} fallo(s).` : "\nTodo bien.");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
