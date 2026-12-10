/* Pareo Integral: los premios en dinero (PareoPremios.repartirDinero en
 * js/pareo/premios.js, la pantalla en js/pareo/pagina-clasificacion.js y el
 * informe de premiación en js/pareo/evento.js).
 *
 * Lo que se prueba, porque se rompe sin dar ningún error:
 *   - los tres repartos entre empatados: por desempate (solo se reparte
 *     entre los que los desempates no separaron), en partes iguales entre
 *     los empatados en puntos y el sistema Hort con su porcentaje;
 *   - la suma de lo repartido es la suma de los montos de los puestos que
 *     ocupan los que cobran (no se pierde ni se inventa plata);
 *   - los montos se leen como los escribe una persona («60 000», «40.000»);
 *   - quien cobra de la clasificación general no se lleva un premio especial;
 *   - en la página: guardar los montos, la tabla de quién cobra, el total,
 *     el monto de un premio especial y el informe de premiación del evento.
 *
 * Uso:  python3 -m http.server 8777      (desde la raíz del sitio)
 *       node herramientas/verificar-pareo-premios-dinero.js [--sin-navegador]
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const RAIZ = path.join(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || process.env.BASE || "http://localhost:8777";
const T = require(path.join(RAIZ, "js/pareo/torneo.js"));
const E = require(path.join(RAIZ, "js/pareo/equipos.js"));
const V = require(path.join(RAIZ, "js/pareo/evento.js"));
const PR = require(path.join(RAIZ, "js/pareo/premios.js"));
const P = require("./lib/pareo-pruebas");

let fallos = 0;
const mal = (m, detalle) => { console.log("  ✗ " + m + (detalle ? "\n      " + String(detalle).slice(0, 400) : "")); fallos += 1; };
const bien = (m) => console.log("  ✓ " + m);
const ok = (c, m, detalle) => (c ? bien(m) : mal(m, detalle));
const igual = (m, a, b) => {
  const ja = JSON.stringify(a), jb = JSON.stringify(b);
  ok(ja === jb, m, ja === jb ? "" : "esperaba " + jb + ", salió " + ja);
};

// Tres empatados en 6 puntos (separados por desempate), dos en 5 que los
// desempates no separan (el mismo puesto 4) y uno en 4.
const FILAS = [{ id: "a", puesto: 1, puntos: 6 }, { id: "b", puesto: 2, puntos: 6 }, { id: "c", puesto: 3, puntos: 6 },
  { id: "d", puesto: 4, puntos: 5 }, { id: "e", puesto: 4, puntos: 5 }, { id: "x", puesto: 6, puntos: 4 }];
const MONTOS = "1000, 600; 400\n300, 100";
const reparto = (modo, hort) => PR.repartirDinero({ premiosDinero: { montos: MONTOS, modo, hort } }, FILAS).map((x) => [x.id, x.monto]);
const suma = (xs) => Math.round(xs.reduce((a, x) => a + x[1], 0) * 100) / 100;

// Ocho jugadores y una ronda con resultados, para la página.
function torneo() {
  const datos = [["a", "PRUEBA ANA", 1900, "w"], ["b", "PRUEBA BETO", 1700, "m"], ["c", "PRUEBA CAROL", 1650, "w"], ["d", "PRUEBA DIANA", 1500, "w"],
    ["e", "PRUEBA EVA", 1450, "w"], ["f", "PRUEBA FER", 1400, "m"], ["g", "PRUEBA GABY", 1300, "w"], ["h", "PRUEBA HUGO", 1200, "m"]];
  const t = T.nuevo({ nombre: "PRUEBA DINERO", rondasTotales: 1,
    jugadores: datos.map(([id, nombre, elo, sexo]) => ({ id, nombre, elo, sexo, institucion: "LICEO " + id.toUpperCase(), retiradoDespuesDe: null })) });
  T.fijarNumeracion(t);
  t.rondas = [{ mesas: [{ b: "a", n: "e", r: "1-0" }, { b: "f", n: "b", r: "0-1" }, { b: "c", n: "g", r: "1-0" }, { b: "h", n: "d", r: "=" }], ausencias: {} }];
  return t;
}

function pruebaSinNavegador() {
  console.log("\n=== Los repartos entre empatados ===");
  igual("por desempate: cada uno lo de su puesto; los del mismo puesto se reparten el 4.º y el 5.º", reparto("desempate"), [["a", 1000], ["b", 600], ["c", 400], ["d", 200], ["e", 200]]);
  igual("en partes iguales: los tres de 6 puntos se reparten 1000 + 600 + 400", reparto("iguales"), [["a", 666.67], ["b", 666.67], ["c", 666.67], ["d", 200], ["e", 200]]);
  igual("Hort al 50 %: la mitad de cada premio por desempate y la otra mitad en partes iguales", reparto("hort", 50), [["a", 833.33], ["b", 633.33], ["c", 533.33], ["d", 200], ["e", 200]]);
  igual("Hort al 0 % es por desempate, y al 100 %, en partes iguales", [reparto("hort", 0), reparto("hort", 100)], [reparto("desempate"), reparto("iguales")]);
  for (const modo of ["desempate", "iguales", "hort"]) ok(Math.abs(suma(reparto(modo, 50)) - 2400) < 0.02, "con " + modo + " se reparte justo lo anotado (2400)", suma(reparto(modo, 50)));
  igual("con más montos que jugadores, cobran todos y lo demás no se reparte", PR.repartirDinero({ premiosDinero: { montos: [10, 5, 1] } }, FILAS.slice(0, 2)).map((x) => x.monto), [10, 5]);

  console.log("\n=== Leer los montos ===");
  igual("«100.000; 60 000, 12.5»: miles con punto o espacio y céntimos", PR.leerMontos("100.000; 60 000, 12.5"), [100000, 60000, 12.5]);
  igual("un monto que no es número no se acepta", PR.leerMontos("1000, mil"), null);
  igual("vacío es sin premios", PR.leerMontos("  "), []);
  igual("el monto se escribe con espacio de miles y coma de céntimos", [PR.textoMonto(125000), PR.textoMonto(62500.5, "$")], ["₡125 000", "$62 500,50"]);
  igual("un premio especial guarda tantos montos como ganadores", PR.normalizar({ tipo: "mujer", cuantos: 2, montos: "500, 300, 100" }), { tipo: "mujer", cuantos: 2, montos: [500, 300] });

  console.log("\n=== Nadie se lleva dos premios ===");
  const t = torneo();
  const filas = V.aplicarDesempate(t, E.clasificacion(t, t.desempates));
  const de = (id) => t.jugadores.find((j) => j.id === id);
  t.premiosEspeciales = [{ tipo: "mujer", montos: [50] }];
  const sinDinero = PR.asignar(t, filas, de).especiales[0].ganadores[0];
  t.premiosDinero = { montos: filas.slice(0, 5).map(() => 100) };
  const cobran = PR.repartirDinero(t, filas).map((x) => x.id);
  const conDinero = PR.asignar(t, filas, de).especiales[0].ganadores[0];
  ok(conDinero && !cobran.includes(conDinero.id) && conDinero.id !== sinDinero.id, "la mejor mujer pasa a la siguiente que no cobra de la general", JSON.stringify({ cobran, sinDinero, conDinero }));
  igual("el ganador del especial lleva su monto", conDinero && conDinero.monto, 50);
  igual("el total suma la general y los especiales", PR.totalDinero(t), 550);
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
  await page.click('[data-ficha="clasificacion"]');
  await page.waitForSelector("#pi-dinero-montos");
  ok(!(await P.vis(page, "#pi-dinero-hort")), "el porcentaje de Hort solo aparece con el sistema Hort");
  await page.fill("#pi-dinero-montos", "mil");
  await page.click("#pi-dinero-guardar");
  await page.waitForSelector("dialog[data-avisos][open], [data-avisos-tostada], [role=alert]", { state: "attached" }).catch(() => {});
  ok(!(await P.leerTodos(page))[0].premiosDinero, "un monto mal escrito no se guarda");
  await page.fill("#pi-dinero-montos", "100 000, 60.000, 40000");
  await page.selectOption("#pi-dinero-modo", "hort");
  ok(await P.vis(page, "#pi-dinero-hort"), "con Hort pide el porcentaje");
  await page.click("#pi-dinero-guardar");
  const g = await P.esperarGuardado(page, (l) => !!l[0].premiosDinero);
  igual("queda guardado en el torneo", g[0].premiosDinero, { montos: [100000, 60000, 40000], moneda: "₡", modo: "hort", hort: 50 });
  await page.waitForSelector("#pi-dinero-tabla");
  const filas = await page.$$eval("#pi-dinero-tabla tbody tr", (xs) => xs.map((x) => [x.dataset.id, Number(x.querySelector("[data-monto]").dataset.monto)]));
  // Ganan a, b y c con 1 punto; tras una ronda los desempates no los separan
  // (el mismo puesto), así que también la parte «por desempate» va igual.
  igual("la tabla dice quién cobra y cuánto: los tres de 1 punto, en el mismo puesto, se reparten 200 000", filas.map((f) => f[1]), [66666.67, 66666.67, 66666.67]);
  ok(/₡200 000/.test(await page.textContent("#pi-dinero-total")), "y el total en premios");
  await page.selectOption("#pi-premio-tipo", "mujer");
  await page.fill("#pi-premio-montos", "25 000");
  await page.click("#pi-premio-agregar");
  await page.waitForSelector("#pi-premios-lista li");
  const li = await page.textContent("#pi-premios-lista li");
  ok(/₡25 000/.test(li) && !filas.some((f) => li.includes(t.jugadores.find((j) => j.id === f[0]).nombre + " (")), "el premio especial dice su monto y no se lo lleva quien ya cobra", li);
  ok(/₡225 000/.test(await page.textContent("#pi-dinero-total")), "el total suma el especial");
  igual("sin errores en la página", errores, []);
  await ctx.close();

  console.log("\n=== El informe de premiación ===");
  const b = V.premiacion({ nombre: "PRUEBA" }, [Object.assign(torneo(), { premiosDinero: g[0].premiosDinero, premiosEspeciales: [{ tipo: "mujer", cuantos: 1, montos: [25000] }] })]);
  const tablas = b.bloques.filter((x) => x.tipo === "tabla");
  ok(tablas.some((x) => x.encabezados[0] === "Premio en dinero" && x.filas.length === 3 && x.filas.every((f) => /^₡\d/.test(f[4]))), "trae la tabla del dinero con los tres que cobran", JSON.stringify(tablas.map((x) => x.encabezados[0])));
  ok(tablas.some((x) => x.encabezados[0] === "Premio especial" && x.encabezados.includes("Monto") && /₡25 000/.test(JSON.stringify(x.filas))), "y el monto del premio especial");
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
