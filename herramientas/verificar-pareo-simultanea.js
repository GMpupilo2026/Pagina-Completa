/* Pareo Integral: la simultánea (T.rondaSimultanea, T.resumenSimultanea en
 * js/pareo/torneo.js; la ficha Torneo en js/pareo/pagina-torneo.js).
 *
 * Lo que se prueba, porque se rompe sin dar ningún error:
 *   - una sola ronda: el simultaneador contra todos, una mesa por rival;
 *   - el simultaneador es el elegido (o el n.º 1), con el color de
 *     `colorInicial` en todas las mesas o alternado mesa por mesa;
 *   - el resumen cuenta ganadas, tablas y perdidas del simultaneador,
 *     también las incomparecencias;
 *   - el TRF dice «Simultaneous» y al leerlo vuelve a ser una simultánea;
 *   - «Modificar la ronda» no se ofrece (no es un suizo);
 *   - en la página: elegir el sistema y al simultaneador, emparejar y ver
 *     el resumen en la clasificación.
 *
 * Uso:  python3 -m http.server 8777      (desde la raíz del sitio)
 *       node herramientas/verificar-pareo-simultanea.js [--sin-navegador]
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const RAIZ = path.join(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || process.env.BASE || "http://localhost:8777";
const T = require(path.join(RAIZ, "js/pareo/torneo.js"));
const V = require(path.join(RAIZ, "js/pareo/evento.js"));
const P = require("./lib/pareo-pruebas");

let fallos = 0;
const mal = (m, detalle) => { console.log("  ✗ " + m + (detalle ? "\n      " + String(detalle).slice(0, 400) : "")); fallos += 1; };
const bien = (m) => console.log("  ✓ " + m);
const ok = (c, m, detalle) => (c ? bien(m) : mal(m, detalle));
const igual = (m, a, b) => {
  const ja = JSON.stringify(a), jb = JSON.stringify(b);
  ok(ja === jb, m, ja === jb ? "" : "esperaba " + jb + ", salió " + ja);
};

function torneo(extra) {
  return T.nuevo(Object.assign({ nombre: "PRUEBA SIMULTANEA", sistema: "simultanea",
    jugadores: ["a", "b", "c", "d", "e"].map((id, i) => ({ id, nombre: "PRUEBA " + id.toUpperCase(), elo: 2200 - i * 100, retiradoDespuesDe: null })) }, extra || {}));
}
const pares = (R) => R.mesas.map((m) => m.b + "-" + m.n);

function pruebaSinNavegador() {
  console.log("\n=== La ronda ===");
  let t = torneo();
  igual("una sola ronda", T.rondasDelTorneo(t), 1);
  igual("el n.º 1 contra los otros cuatro, con blancas en todas", pares(T.rondaFija(t, 0)), ["a-b", "a-c", "a-d", "a-e"]);
  t = torneo({ simultaneador: "c", colorInicial: "b" });
  igual("el elegido (C), con negras en todas", pares(T.rondaFija(t, 0)), ["a-c", "b-c", "d-c", "e-c"]);
  t = torneo({ simulAlternar: true });
  igual("alternando: blancas, negras, blancas, negras", pares(T.rondaFija(t, 0)), ["a-b", "c-a", "a-d", "e-a"]);
  t = torneo({ simultaneador: "nadie" });
  igual("un simultaneador que no está vuelve al n.º 1", T.simultaneadorDe(t), "a");

  console.log("\n=== El resumen ===");
  t = torneo({ simulAlternar: true });
  t.rondas = [T.rondaFija(t, 0)];
  // a-b 1-0 (gana A), c-a 1-0 (pierde A), a-d = , e-a sin resultado
  t.rondas[0].mesas[0].r = "1-0"; t.rondas[0].mesas[1].r = "1-0"; t.rondas[0].mesas[2].r = "=";
  igual("1 ganada, 1 tablas, 1 perdida, 1½ de 3 y una por jugar", T.resumenSimultanea(t), { id: "a", ganadas: 1, tablas: 1, perdidas: 1, puntos: 1.5, jugadas: 3, faltan: 1 });
  t.rondas[0].mesas[3].r = "-+"; // E (blancas) no se presentó: gana A
  igual("la incomparecencia del rival cuenta como ganada", T.resumenSimultanea(t).ganadas, 2);

  console.log("\n=== El TRF y lo demás ===");
  const trf = T.aTrf(t);
  ok(/^092 Individual: Simultaneous/m.test(trf), "el TRF dice «Simultaneous»", trf.split("\n").find((l) => l.startsWith("092")));
  igual("al leerlo vuelve a ser una simultánea", T.deTrf(trf).sistema, "simultanea");
  ok(!V.sePuedeModificar(t, 0), "«Modificar la ronda» no se ofrece en una simultánea");
}

async function pruebaPagina(browser) {
  const { ctx, page, errores } = await P.abrirPagina(browser, BASE);
  console.log("\n=== En la página ===");
  await page.click('[data-ficha="jugadores"]');
  await page.click("#pi-pegar-caja summary");
  await page.fill("#pi-pegar", ["PRUEBA MAESTRA;CLUB;2300", "PRUEBA UNO;CLUB;1800", "PRUEBA DOS;CLUB;1600", "PRUEBA TRES;CLUB;1400"].join("\n"));
  await page.click("#pi-pegar-agregar");
  await page.click('[data-ficha="torneo"]');
  await page.check('input[name="sistema"][value="simultanea"]');
  await page.waitForFunction(() => document.querySelector("#pi-campo-simultaneador").checkVisibility());
  ok(await P.vis(page, '#pi-campo-simul-alternar'), "con «Simultánea» aparecen el simultaneador y alternar colores");
  ok(!(await P.vis(page, "#pi-campo-rondas")), "y no se pide el número de rondas");
  const opciones = await page.$$eval('select[name="simultaneador"] option', (os) => os.map((o) => o.textContent));
  igual("el simultaneador se elige entre los jugadores; de entrada, el n.º 1", [opciones.length, await page.$eval('select[name="simultaneador"]', (s) => s.selectedOptions[0].textContent)], [4, "PRUEBA MAESTRA"]);
  await page.check('input[name="simulAlternar"]');
  const g = await P.esperarGuardado(page, (l) => l[0].sistema === "simultanea" && l[0].simulAlternar === true);
  ok(!!g.length, "el sistema y alternar quedan guardados");
  await page.click('[data-ficha="rondas"]');
  ok(/PRUEBA MAESTRA juega contra los otros 3/.test(await page.textContent("[data-simul]")), "la ronda explica quién juega contra quién");
  await page.click("#pi-emparejar");
  const todos = await P.esperarGuardado(page, (l) => l[0].rondas.length === 1);
  const t = todos[0];
  const m = t.jugadores.find((j) => j.nombre === "PRUEBA MAESTRA").id;
  ok(t.rondas[0].mesas.length === 3 && t.rondas[0].mesas.every((x) => x.b === m || x.n === m), "tres mesas, la maestra en todas", JSON.stringify(t.rondas[0].mesas));
  igual("colores alternados: blancas, negras, blancas", t.rondas[0].mesas.map((x) => x.b === m ? "b" : "n"), ["b", "n", "b"]);
  for (let i = 0; i < 3; i++) { await page.waitForSelector("#pi-mesa-" + i); }
  // Mesa por mesa: 1-0 (gana la maestra), 1-0 (con negras: pierde) y tablas.
  const resultados = ["1-0", "1-0", "="];
  for (let i = 0; i < 3; i++) await page.locator("#pi-ronda select").nth(i).selectOption(resultados[i]);
  await P.esperarGuardado(page, (l) => l[0].rondas[0].mesas.every((x) => x.r));
  await page.click('[data-ficha="clasificacion"]');
  const nota = await page.textContent("#pi-clas-nota");
  ok(/PRUEBA MAESTRA: 1 ganadas, 1 tablas y 1 perdidas, 1½ de 3/.test(nota), "la clasificación dice cómo le fue a la maestra", nota);
  igual("sin errores en la página", errores, []);
  await ctx.close();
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
