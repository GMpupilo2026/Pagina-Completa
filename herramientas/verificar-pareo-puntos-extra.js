/* Pareo Integral: los puntos extra en la clasificación (`j.puntosExtra`, el
 * «Pts. add.» de Swiss-Manager; puntosExtra en js/pareo/desempates.js, la
 * ficha del jugador en js/pareo/pagina-jugadores.js y la columna en
 * js/pareo/pagina-clasificacion.js).
 *
 * Lo que se prueba, porque se rompe sin dar ningún error:
 *   - los puntos extra suman al ordenar y en la columna de puntos;
 *   - NO cambian los desempates de nadie (el Buchholz de los rivales sigue
 *     siendo lo jugado) ni lo que ve el motor de emparejamiento;
 *   - el encuentro directo se arma con los empatados en el total;
 *   - en la página: se anotan en «Editar» con su motivo (sin motivo no), y
 *     la clasificación trae la columna «Extra» y el motivo escrito.
 *
 * Uso:  python3 -m http.server 8777      (desde la raíz del sitio)
 *       node herramientas/verificar-pareo-puntos-extra.js [--sin-navegador]
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const RAIZ = path.join(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || process.env.BASE || "http://localhost:8777";
const T = require(path.join(RAIZ, "js/pareo/torneo.js"));
const D = require(path.join(RAIZ, "js/pareo/desempates.js"));
const X = require(path.join(RAIZ, "js/pareo/textos.js"));
const P = require("./lib/pareo-pruebas");

let fallos = 0;
const mal = (m, detalle) => { console.log("  ✗ " + m + (detalle ? "\n      " + String(detalle).slice(0, 400) : "")); fallos += 1; };
const bien = (m) => console.log("  ✓ " + m);
const ok = (c, m, detalle) => (c ? bien(m) : mal(m, detalle));
const igual = (m, a, b) => {
  const ja = JSON.stringify(a), jb = JSON.stringify(b);
  ok(ja === jb, m, ja === jb ? "" : "esperaba " + jb + ", salió " + ja);
};
const dialogo = 'dialog[data-avisos="formulario"][open]';

// Cuatro jugadores, dos rondas: A 2, B 1, C 1, D 0.
function torneo() {
  const t = T.nuevo({ nombre: "PRUEBA EXTRA", rondasTotales: 2,
    jugadores: ["a", "b", "c", "d"].map((id, i) => ({ id, nombre: "PRUEBA " + id.toUpperCase(), elo: 2000 - i * 100, retiradoDespuesDe: null })) });
  T.fijarNumeracion(t);
  t.rondas = [
    { mesas: [{ b: "a", n: "c", r: "1-0" }, { b: "d", n: "b", r: "0-1" }], ausencias: {} },
    { mesas: [{ b: "b", n: "a", r: "0-1" }, { b: "c", n: "d", r: "1-0" }], ausencias: {} },
  ];
  return t;
}
const orden = (filas) => filas.map((f) => f.id + ":" + f.puntos);

function pruebaSinNavegador() {
  console.log("\n=== Suman al ordenar, no en los desempates ===");
  const t = torneo();
  const antes = D.clasificacion(t, ["BH", "DE"]);
  igual("sin puntos extra: A 2, B 1, C 1, D 0", orden(antes).filter((x, i) => i === 0 || i === 3), ["a:2", "d:0"]);
  t.jugadores.find((j) => j.id === "d").puntosExtra = 2;
  t.jugadores.find((j) => j.id === "d").puntosExtraMotivo = "PRUEBA";
  const despues = D.clasificacion(t, ["BH", "DE"]);
  const fila = (id) => despues.find((f) => f.id === id);
  igual("D con +2 suma 2 en la columna de puntos y marca el extra", [fila("d").puntos, fila("d").extra], [2, 2]);
  igual("el Buchholz de todos sigue siendo lo jugado", despues.map((f) => [f.id, f.valores.BH]).sort(), antes.map((f) => [f.id, f.valores.BH]).sort());
  ok(fila("a").puesto === 1 && fila("d").puesto <= 2, "D queda con A arriba (los dos con 2 en el total)", JSON.stringify(orden(despues)));
  // A y D no jugaron entre sí: el encuentro directo no los separa, y el
  // grupo de empatados del DE es el del total (A y D), no el de lo jugado.
  ok(fila("a").valores.DE === 0 && fila("d").valores.DE === 0, "el encuentro directo se arma con A y D, empatados en el total", JSON.stringify(despues));
  igual("el emparejamiento sigue con lo jugado (T.puntos)", T.puntos(t, "d"), 0);
  t.jugadores.find((j) => j.id === "a").puntosExtra = -1.5;
  igual("un descuento baja al jugador (A con −1½ queda con ½)", D.clasificacion(t, ["BH"]).find((f) => f.id === "a").puntos, 0.5);
  t.jugadores.find((j) => j.id === "a").puntosExtra = "basura";
  igual("lo que no es número cuenta 0", D.clasificacion(t, ["BH"]).find((f) => f.id === "a").puntos, 2);
}

async function pruebaPagina(browser) {
  const t = torneo();
  const sembrar = (page) => page.addInitScript((x) => {
    if (localStorage.getItem("pareo_lista_v1")) return;
    localStorage.setItem("pareo_lista_v1", JSON.stringify([{ id: "tp", nombre: x.nombre, actualizado: 1 }]));
    localStorage.setItem("pareo_torneo_v1_tp", JSON.stringify(x));
    localStorage.setItem("pareo_abierto_v1", "tp");
  }, t);
  const { ctx, page, errores } = await P.abrirPagina(browser, BASE, "", sembrar);
  console.log("\n=== En la página ===");
  await page.click('[data-ficha="jugadores"]');
  await page.click(`button[aria-label="${X.t("es", "editarA", { n: "PRUEBA D" })}"]`);
  await page.waitForSelector(dialogo);
  await page.fill(dialogo + ' [name="puntosExtra"]', "1,5");
  await page.click(dialogo + " [data-avisos-aceptar]");
  await page.waitForTimeout(300);
  ok(!(await P.leerTodos(page))[0].jugadores.find((j) => j.id === "d").puntosExtra, "sin motivo no se guardan");
  await page.click(`button[aria-label="${X.t("es", "editarA", { n: "PRUEBA D" })}"]`);
  await page.waitForSelector(dialogo);
  await page.fill(dialogo + ' [name="puntosExtra"]', "1,5");
  await page.fill(dialogo + ' [name="puntosExtraMotivo"]', "PRUEBA puntos de la fase anterior");
  await page.click(dialogo + " [data-avisos-aceptar]");
  const g = await P.esperarGuardado(page, (l) => l[0].jugadores.some((j) => j.puntosExtra === 1.5));
  igual("con motivo quedan guardados: +1,5 y el motivo", [g[0].jugadores.find((j) => j.id === "d").puntosExtra, g[0].jugadores.find((j) => j.id === "d").puntosExtraMotivo], [1.5, "PRUEBA puntos de la fase anterior"]);
  await page.click('[data-ficha="clasificacion"]');
  await page.waitForSelector("#pi-tabla-clas [data-extra]");
  const enc = await page.$$eval("#pi-tabla-clas thead th", (l) => l.map((x) => x.textContent));
  ok(enc.includes("Extra"), "la clasificación trae la columna «Extra»", JSON.stringify(enc));
  igual("en la fila de D: +1½ y 1½ en los puntos", await page.$eval('#pi-tabla-clas tr[data-id="d"]', (tr) => [tr.querySelector("[data-extra]").textContent, tr.querySelector(".font-bold").textContent]), ["+1½", "1½"]);
  ok(/PRUEBA puntos de la fase anterior/.test(await page.textContent('#pi-clas-leyenda [data-motivo="d"]')), "el motivo queda escrito debajo de la tabla");
  await page.click('[data-ficha="jugadores"]');
  await page.click(`button[aria-label="${X.t("es", "editarA", { n: "PRUEBA D" })}"]`);
  await page.waitForSelector(dialogo);
  await page.fill(dialogo + ' [name="puntosExtra"]', "");
  await page.click(dialogo + " [data-avisos-aceptar]");
  const g2 = await P.esperarGuardado(page, (l) => !l[0].jugadores.some((j) => j.puntosExtra));
  ok(!g2[0].jugadores.find((j) => j.id === "d").puntosExtraMotivo, "vaciar los puntos extra borra también el motivo");
  await page.click('[data-ficha="clasificacion"]');
  ok(!(await page.$$eval("#pi-tabla-clas thead th", (l) => l.map((x) => x.textContent))).includes("Extra"), "sin puntos extra no hay columna");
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
