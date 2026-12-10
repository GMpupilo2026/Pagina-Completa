/* Pareo Integral: fijar parejas antes de emparejar, no cruzar a dos de la
 * misma institución, el asterisco de las mesas hechas a mano y cambiar el
 * orden de las mesas (T.colorSugerido, T.juntarFijas, T.protegerInstitucion
 * en js/pareo/torneo.js; la op «mover» de V.modificarRonda en
 * js/pareo/evento.js; la ronda nueva en js/pareo/pagina-rondas.js).
 *
 * Lo que se prueba, porque se rompe sin dar ningún error:
 *   - el motor no empareja a quien tiene pareja fijada, y la pareja fijada
 *     entra donde le toca por puntos, con el bye del pareo siempre al final;
 *   - el color sugerido sale de la historia de colores;
 *   - la pasada por institución deja sin cruces lo que se puede, sin armar
 *     una pareja que ya jugó, sin tocar las mesas fijadas, y dice lo que no
 *     tuvo arreglo;
 *   - toda mesa que no es la del motor queda con `aMano` (el asterisco);
 *   - mover una mesa corre lo que apunta a ella por su número;
 *   - en la página: la casilla, las parejas fijadas, el asterisco con su
 *     leyenda y que «Deshacer el emparejamiento» devuelve las parejas fijadas.
 *
 * Uso:  python3 -m http.server 8777      (desde la raíz del sitio)
 *       node herramientas/verificar-pareo-fijas.js
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const RAIZ = path.join(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || process.env.BASE || "http://localhost:8777";
const T = require(path.join(RAIZ, "js/pareo/torneo.js"));
const V = require(path.join(RAIZ, "js/pareo/evento.js"));
const M = require(path.join(RAIZ, "js/pareo/motor.js"));
const P = require("./lib/pareo-pruebas");

let fallos = 0;
const mal = (m, detalle) => { console.log("  ✗ " + m + (detalle ? "\n      " + String(detalle).slice(0, 400) : "")); fallos += 1; };
const bien = (m) => console.log("  ✓ " + m);
const ok = (c, m, detalle) => (c ? bien(m) : mal(m, detalle));
const igual = (m, a, b) => {
  const ja = JSON.stringify(a), jb = JSON.stringify(b);
  ok(ja === jb, m, ja === jb ? "" : "esperaba " + jb + ", salió " + ja);
};

// Ocho jugadores de cuatro instituciones: el 1 y el 5 de la A, el 2 y el 6
// de la B… En la ronda 1 del Holandés (1-5, 2-6, 3-7, 4-8) chocan todos.
function ocho() {
  const inst = ["A", "B", "C", "D", "A", "B", "C", "D"];
  const jugadores = inst.map((x, i) => ({ id: "j" + (i + 1), nombre: "J" + (i + 1), elo: 2000 - i * 100, institucion: "Liceo " + x, retiradoDespuesDe: null }));
  return T.nuevo({ jugadores });
}
const choques = (t, mesas) => mesas.filter((m) => m.n != null && t.jugadores.find((j) => j.id === m.b).institucion === t.jugadores.find((j) => j.id === m.n).institucion);

async function pruebaSinNavegador() {
  console.log("\n=== No cruzar a dos de la misma institución ===");
  let t = ocho();
  T.fijarNumeracion(t);
  const ronda1 = [{ b: "j1", n: "j5", r: null }, { b: "j6", n: "j2", r: null }, { b: "j3", n: "j7", r: null }, { b: "j8", n: "j4", r: null }];
  let p = T.protegerInstitucion(t, 0, ronda1);
  igual("las cuatro mesas chocaban y quedan sin cruces", choques(t, p.mesas).length, 0);
  igual("dice que no queda ninguna sin arreglo", p.quedan, []);
  ok(p.cambiadas === 4 && p.mesas.every((m) => m.aMano), "las cuatro van con asterisco (aMano)", JSON.stringify(p.mesas));
  ok(p.mesas.every((m) => [m.b, m.n].every((id) => ronda1.some((x) => x.b === id || x.n === id))) && new Set(p.mesas.flatMap((m) => [m.b, m.n])).size === 8, "nadie se pierde ni se repite");
  ok(ronda1[0].aMano === undefined, "no toca la lista que recibe");
  // Una mesa fijada no se toca aunque choque.
  p = T.protegerInstitucion(t, 0, ronda1, [0]);
  igual("la mesa intocable queda como estaba", [p.mesas[0].b, p.mesas[0].n], ["j1", "j5"]);
  // Sin otra salida que repetir rivales, no la arma: la deja y lo dice.
  t = T.nuevo({ jugadores: [
    { id: "a", nombre: "A", institucion: "X" }, { id: "b", nombre: "B", institucion: "X" },
    { id: "c", nombre: "C", institucion: "Y" }, { id: "d", nombre: "D", institucion: "Y" }] });
  t.rondas = [{ mesas: [{ b: "a", n: "c", r: "=" }, { b: "d", n: "b", r: "=" }] }, { mesas: [{ b: "a", n: "d", r: "=" }, { b: "c", n: "b", r: "=" }] }];
  p = T.protegerInstitucion(t, 2, [{ b: "a", n: "b", r: null }, { b: "c", n: "d", r: null }]);
  igual("si separarlos obliga a repetir una partida, no se cambia", p.cambiadas, 0);
  igual("y avisa las dos mesas que quedan con cruce", p.quedan.map((x) => x.mesa), [0, 1]);
  // El bye no entra en el juego.
  t = ocho();
  p = T.protegerInstitucion(t, 0, [{ b: "j1", n: "j5", r: null }, { b: "j2", n: null, r: "bye" }]);
  igual("el bye del pareo no se toca", [p.mesas[1].b, p.mesas[1].n], ["j2", null]);

  console.log("\n=== El color sugerido y dónde entra una pareja fijada ===");
  t = ocho();
  t.rondas = [{ mesas: [{ b: "j1", n: "j5", r: "1-0" }, { b: "j6", n: "j2", r: "0-1" }, { b: "j3", n: "j7", r: "=" }, { b: "j8", n: "j4", r: "=" }] }];
  igual("quien llevó blancas juega con negras contra quien llevó negras", T.colorSugerido(t, 1, "j1", "j2"), "b");
  igual("y al revés también", T.colorSugerido(t, 1, "j2", "j1"), "w");
  const motorMesas = [{ b: "j3", n: "j4", r: null }, { b: "j7", n: "j8", r: null }, { b: "j5", n: "j6", r: null }];
  const juntas = T.juntarFijas(t, 1, motorMesas.concat([{ b: "j9", n: null, r: "bye" }]).filter((m) => m.b !== "j9"), [{ b: "j2", n: "j1" }]);
  igual("la pareja de los dos que llevan 1 punto va en la mesa 1", [juntas[0].b, juntas[0].n, !!juntas[0].aMano], ["j2", "j1", true]);
  const conBye = T.juntarFijas(t, 1, [{ b: "j3", n: "j4", r: null }, { b: "j5", n: null, r: "bye" }], [{ b: "j7", n: "j8" }]);
  igual("el bye del pareo sigue al final", conBye.map((m) => m.n === null), [false, false, true]);
  t = ocho();
  T.fijarNumeracion(t);
  const empatados = T.juntarFijas(t, 0, [{ b: "j3", n: "j7", r: null }, { b: "j8", n: "j4", r: null }], [{ b: "j1", n: "j2" }]);
  igual("con todos empatados, la pareja de los números 1 y 2 va en la mesa 1", [empatados[0].b, empatados[0].n], ["j1", "j2"]);

  console.log("\n=== El motor empareja al resto ===");
  t = ocho();
  T.fijarNumeracion(t);
  const paraMotor = { j1: "Z", j8: "Z" };
  const mesas = T.leerPareo(t, await M.enNode().emparejar(T.aTrf(t, { hasta: 0, proxima: { ausencias: paraMotor } })));
  const enMesas = mesas.flatMap((m) => [m.b, m.n]);
  ok(!enMesas.includes("j1") && !enMesas.includes("j8"), "los de la pareja fijada no salen del motor", JSON.stringify(mesas));
  igual("los otros seis, en tres mesas", [mesas.length, new Set(enMesas).size], [3, 6]);

  console.log("\n=== Mover una mesa ===");
  t = ocho();
  t.rondas = [{ mesas: [{ b: "j1", n: "j5", r: null }, { b: "j6", n: "j2", r: null }, { b: "j3", n: null, r: "bye" }],
    incidencias: [{ mesa: 1, texto: "x" }, { mesa: 2, texto: "y" }], confirmadas: ["0|1-0"] }];
  let res = V.modificarRonda(t, 0, { tipo: "mover", mesa: 0, d: 1 });
  const R = t.rondas[0];
  ok(res.ok && R.mesas[0].b === "j6" && R.mesas[1].b === "j1", "«Bajar una mesa» cambia la mesa 1 con la 2", JSON.stringify(R.mesas));
  igual("las incidencias se van con su mesa", R.incidencias.map((x) => x.texto + x.mesa), ["x2", "y1"]);
  igual("y lo confirmado también", R.confirmadas, ["1|1-0"]);
  ok(R.mesas[0].aMano && R.mesas[1].aMano, "las dos quedan con asterisco");
  igual("no se baja una mesa debajo del bye", V.modificarRonda(t, 0, { tipo: "mover", mesa: 1, d: 1 }).error, "noSeMueve");
  igual("ni se sube la primera", V.modificarRonda(t, 0, { tipo: "mover", mesa: 0, d: -1 }).error, "noSeMueve");
  t = ocho();
  t.rondas = [{ mesas: [{ b: "j1", n: "j5", r: null }, { b: "j6", n: "j2", r: null }] }];
  V.modificarRonda(t, 0, { tipo: "colores", mesa: 1 });
  ok(t.rondas[0].mesas[1].aMano && !t.rondas[0].mesas[0].aMano, "invertir colores también deja el asterisco, solo en esa mesa");
}

async function pruebaPagina(browser) {
  const { ctx, page, errores } = await P.abrirPagina(browser, BASE);
  console.log("\n=== En la página ===");
  await page.click('[data-ficha="jugadores"]');
  await page.click("#pi-pegar-caja summary");
  const inst = ["A", "B", "C", "D", "A", "B", "C", "D"];
  await page.fill("#pi-pegar", inst.map((x, i) => "PRUEBA " + (i + 1) + ";Liceo " + x + ";" + (2000 - i * 100)).join("\n"));
  await page.click("#pi-pegar-agregar");
  await page.click('[data-ficha="rondas"]');
  await page.waitForSelector("#pi-proteger-institucion");
  ok(await P.vis(page, "#pi-proteger-institucion"), "la ronda nueva trae «No emparejar a dos de la misma institución»");
  ok(await page.$eval("#pi-fijas", (d) => d.checkVisibility() && !d.open), "y «Fijar parejas antes de emparejar», cerrado");
  await page.check("#pi-proteger-institucion");
  await page.click("#pi-emparejar");
  let todos = await P.esperarGuardado(page, (l) => l[0].rondas.length === 1);
  const t = todos[0];
  const instDe = (id) => t.jugadores.find((j) => j.id === id).institucion;
  const R = t.rondas[0];
  igual("con la casilla, ninguna mesa cruza a dos del mismo liceo", R.mesas.filter((m) => m.n && instDe(m.b) === instDe(m.n)).length, 0);
  ok(R.mesas.every((m) => m.aMano), "las mesas cambiadas van marcadas", JSON.stringify(R.mesas));
  ok((R.incidencias || []).some((x) => x.tipo === "decision" && /misma institución/.test(x.texto)), "y queda en las incidencias");
  await page.waitForSelector("#pi-leyenda-a-mano");
  ok(await P.vis(page, "#pi-leyenda-a-mano"), "la leyenda del asterisco se ve debajo de las mesas");
  ok(/^\d+\*$/.test((await page.textContent("[data-a-mano]")).trim()), "y el número de mesa lleva el asterisco");
  ok(todos[0].protegerInstitucion === true, "la casilla se recuerda en el torneo");

  // Deshacer, fijar una pareja y volver a emparejar.
  await page.click(".pi-zona-peligro button");
  await page.click("dialog[data-avisos][open] [data-avisos-aceptar]").catch(() => null);
  await page.waitForSelector("#pi-emparejar");
  await page.uncheck("#pi-proteger-institucion");
  await page.click("#pi-fijas summary");
  const ids = t.jugadores.map((j) => j.id);
  await page.selectOption("#pi-fija-a", ids[0]);
  await page.selectOption("#pi-fija-b", ids[1]);
  await page.click("#pi-fija-agregar");
  todos = await P.esperarGuardado(page, (l) => ((l[0].pedidas || {}).parejas || []).length === 1);
  ok(await page.$eval("#pi-fija-agregar", (b) => document.activeElement === b), "el foco vuelve a «Fijar la pareja»");
  ok(/PRUEBA 1/.test(await page.textContent("#pi-fijas-lista")), "la pareja fijada aparece en la lista");
  await page.click("#pi-emparejar");
  todos = await P.esperarGuardado(page, (l) => l[0].rondas.length === 1);
  const R2 = todos[0].rondas[0];
  const fijada = R2.mesas.find((m) => [m.b, m.n].sort().join() === [ids[0], ids[1]].sort().join());
  ok(fijada && fijada.aMano, "la pareja fijada juega, con asterisco", JSON.stringify(R2.mesas));
  igual("las otras tres mesas son del motor, sin asterisco", R2.mesas.filter((m) => !m.aMano).length, 3);
  igual("y nadie juega dos veces", new Set(R2.mesas.flatMap((m) => [m.b, m.n])).size, 8);

  // Deshacer devuelve la pareja fijada.
  await page.click(".pi-zona-peligro button");
  await page.click("dialog[data-avisos][open] [data-avisos-aceptar]").catch(() => null);
  todos = await P.esperarGuardado(page, (l) => l[0].rondas.length === 0);
  igual("«Deshacer el emparejamiento» deja la pareja fijada como estaba", (todos[0].pedidas.parejas || []).length, 1);

  // Mover una mesa en la ronda en juego.
  await page.click("#pi-emparejar");
  todos = await P.esperarGuardado(page, (l) => l[0].rondas.length === 1);
  await page.click("#pi-modificar summary");
  const antes = todos[0].rondas[0].mesas.map((m) => m.b);
  await page.selectOption("#pi-mod-mover-mesa", "0");
  await page.click("#pi-mod-bajar");
  todos = await P.esperarGuardado(page, (l, b) => l[0].rondas[0].mesas[1].b === b, antes[0]);
  igual("«Bajar una mesa» cambia la 1 con la 2", todos[0].rondas[0].mesas.slice(0, 2).map((m) => m.b), [antes[1], antes[0]]);
  ok(await page.$eval("#pi-mod-bajar", (b) => document.activeElement === b), "el foco vuelve al botón");
  ok(!errores.length, "sin errores en la página", errores.join(" | "));
  await ctx.close();
}

(async () => {
  try { await pruebaSinNavegador(); } catch (e) { mal("la parte sin navegador se cayó", e.stack); }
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
