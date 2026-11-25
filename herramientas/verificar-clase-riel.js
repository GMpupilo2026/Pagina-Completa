#!/usr/bin/env node
/* El riel de la clase en vivo, en prueba (js/clase-riel.js).
 *
 * Lo que se rompe acá no da ningún error: el riel le sale a quien no lo
 * prueba, una herramienta queda escondida detrás de una categoría que nadie
 * abre, el buscador lleva a un botón que no se ve, o la llamada vuelve a
 * ocupar media pantalla. Se comprueba, mirando la pantalla
 * (checkVisibility, no las clases):
 *
 *   - que sin su fila en vistas_en_prueba la pantalla sea la de siempre;
 *   - que con la fila arranque en «Plan», con un solo panel a la vista;
 *   - que tocar una categoría abra la suya y tocarla otra vez la cierre;
 *   - que la lista de alumnos se vea siempre y lo demás de esa tarjeta solo
 *     en «Alumnos»;
 *   - que la llamada se achique a lo de siempre y «Más opciones» la abra;
 *   - que el CSS y grupoDe() digan lo mismo: lo que el riel esconde tiene su
 *     categoría, y lo que no tiene categoría se sigue viendo;
 *   - que el buscador lleve a algo escondido detrás de otra categoría;
 *   - que «Vista de siempre» devuelva la pantalla de siempre y se recuerde;
 *   - que a la alumna no se le pinte nada.
 *
 * Con el sitio en localhost:8777 y playwright:
 *     node herramientas/verificar-clase-riel.js                              */
const { chromium } = require("./lib/playwright-con-sesion");
const { abrir, igual, CHROME } = require("./verificar-clase-registrada.js");

const CLASE = { id: "s-1", title: null, created_by: "u-profe", ended_at: null,
                started_at: "2026-11-24T15:00:00Z", notes: null };
const PRUEBA = { vistas_en_prueba: [{ profile_id: "u-profe", vista: "clase_riel" }] };

const seVe = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  return !!el && el.checkVisibility();
}, sel);
const abierto = (page) => page.evaluate(() => document.documentElement.dataset.riel);

/* Hace como si el profe estuviera dentro de la llamada: lo que pinta
   clase-llamada.js al entrar (la conexión de verdad no se prueba acá; la
   prueba verificar-clase-llamada.js). */
const entrarALaLlamada = (page) => page.evaluate(() => {
  document.getElementById("llamada-entrar").hidden = true;
  for (const id of ["llamada-mic", "llamada-modos", "llamada-pregunta", "llamada-dictar", "llamada-marcar",
    "llamada-grupos", "llamada-salir", "llamada-quien", "llamada-habla", "llamada-turnos"]) {
    document.getElementById(id).hidden = false;
  }
});

async function pruebaSinFila(browser) {
  console.log("\n=== Sin la fila en vistas_en_prueba: la pantalla de siempre ===");
  const { page, ctx, errores } = await abrir(browser, "u-profe", CLASE);
  await page.waitForSelector("#buscar-herramienta:not([hidden])", { timeout: 15000 });
  await page.waitForTimeout(500);
  igual("no se arma el riel", await page.evaluate(() => !!document.getElementById("clase-riel")), false);
  igual("<html> sin la clase del riel", await page.evaluate(() => document.documentElement.classList.contains("clase-riel")), false);
  igual("las pestañas de siempre se ven", await seVe(page, "#teacher-tabs"), true);
  igual("el motor se ve, como siempre", await seVe(page, "#engine-panel"), true);
  igual("elegir al azar se ve, como siempre", await seVe(page, "#elegir-azar"), true);
  igual("sin errores en la página", errores, []);
  await ctx.close();
}

async function pruebaRiel(browser) {
  console.log("\n=== Con la fila: el riel ===");
  const { page, ctx, errores } = await abrir(browser, "u-profe", CLASE, PRUEBA);
  await page.waitForSelector("#clase-riel", { timeout: 15000 });
  await page.waitForTimeout(400);

  igual("nueve categorías y «Vista de siempre»", await page.evaluate(() =>
    [...document.querySelectorAll("#clase-riel button")].map((b) => b.textContent.trim())),
    ["📋Plan", "📚Material", "🧩Táctica", "🧠Entrenar", "❓Preguntar", "🎯Practicar", "👥Alumnos", "📖Aperturas", "🎧Llamada", "↩︎ Vista de siempre"]);
  igual("arranca en «Plan»", await abierto(page), "plan");
  igual("…con su botón apretado", await page.evaluate(() =>
    document.querySelector('[data-riel-grupo="plan"]').getAttribute("aria-pressed")), "true");
  igual("se ve el plan", await seVe(page, "#plan-panel"), true);
  igual("las pestañas de siempre no se ven (el riel las reemplaza)", await seVe(page, "#teacher-tabs"), false);
  igual("el motor se ve siempre", await seVe(page, "#engine-panel"), true);
  igual("las aperturas de maestros, solo en «Aperturas»", await seVe(page, "#explorador-panel"), false);
  igual("«Tu material» no se ve fuera de «Material»", await seVe(page, "#teacher-toolbar"), false);
  igual("el botón del modo sencillo no se ve (con el riel no hace falta)", await seVe(page, "#modo-sencillo-btn"), false);
  igual("la lista de alumnos se ve siempre", await seVe(page, "#students-list"), true);
  igual("elegir al azar, solo en «Alumnos»", await seVe(page, "#elegir-azar"), false);

  await page.click('[data-riel-grupo="preguntar"]');
  igual("«Preguntar» abre su panel", await seVe(page, "#question-panel"), true);
  igual("…y se va el plan", await seVe(page, "#plan-panel"), false);
  igual("…apretando la pestaña de siempre (sesion.js la recuerda)", await page.evaluate(() =>
    document.getElementById("teacher-tab-preguntar").getAttribute("aria-selected")), "true");

  await page.click('[data-riel-grupo="preguntar"]');
  igual("tocarla otra vez la cierra", await abierto(page), "");
  igual("…y no queda ningún panel", await page.evaluate(() =>
    ["#plan-panel", "#question-panel", "#explorador-panel", "#teacher-toolbar", "#tactics-panel", "#practice-panel"]
      .some((s) => document.querySelector(s).checkVisibility())), false);
  igual("…pero los alumnos siguen", await seVe(page, "#students-list"), true);

  await page.click('[data-riel-grupo="alumnos"]');
  igual("«Alumnos» trae elegir al azar", await seVe(page, "#elegir-azar"), true);
  await page.click('[data-riel-grupo="aperturas"]');
  igual("«Aperturas» trae las aperturas de maestros", await seVe(page, "#explorador-panel"), true);
  igual("…y el motor sigue a la vista", await seVe(page, "#engine-panel"), true);
  await page.click('[data-riel-grupo="material"]');
  igual("«Material» trae tu material", await seVe(page, "#toggle-pdf-btn"), true);

  // Se recuerda en el aparato.
  igual("la categoría abierta queda guardada", await page.evaluate(() => localStorage.getItem("clase_riel_grupo_v1")), "material");
  igual("sin errores en la página", errores, []);
  await ctx.close();
}

async function pruebaLlamada(browser) {
  console.log("\n=== La llamada, achicada ===");
  const { page, ctx, errores } = await abrir(browser, "u-profe", CLASE, PRUEBA);
  await page.waitForSelector("#clase-riel", { timeout: 15000 });
  await page.waitForTimeout(400);
  igual("fuera de la llamada: nada debajo del tablero", await seVe(page, "#llamada"), false);
  await page.click('[data-riel-grupo="llamada"]');
  igual("«Llamada» del riel trae la caja", await seVe(page, "#llamada"), true);
  igual("…con el botón para abrirla", await seVe(page, "#llamada-entrar"), true);
  await page.click('[data-riel-grupo="llamada"]');
  igual("cerrar «Llamada» la vuelve a esconder", await seVe(page, "#llamada"), false);

  await entrarALaLlamada(page);
  igual("dentro: el micrófono", await seVe(page, "#llamada-mic"), true);
  igual("dentro: quién puede hablar", await seVe(page, "#llamada-modos"), true);
  igual("dentro: siguiente mano", await seVe(page, "#llamada-siguiente"), true);
  igual("dentro: terminar", await seVe(page, "#llamada-salir"), true);
  for (const id of ["llamada-grupos", "llamada-pregunta", "llamada-dictar", "llamada-marcar", "llamada-ronda", "llamada-quien", "llamada-ajustes"]) {
    igual("dentro, achicada: no se ve #" + id, await seVe(page, "#" + id), false);
  }
  const chica = await page.evaluate(() => document.getElementById("llamada").getBoundingClientRect().height);
  igual("achicada mide menos de 360 px", chica < 360, true);

  await page.click("#clase-riel-llamada-mas");
  igual("«Más opciones» abre la categoría «Llamada»", await abierto(page), "llamada");
  igual("…y aparecen los grupos", await seVe(page, "#llamada-grupos"), true);
  igual("…y los ajustes", await seVe(page, "#llamada-ajustes"), true);
  igual("…con el botón diciendo que se achica", await page.evaluate(() =>
    document.getElementById("clase-riel-llamada-mas").textContent), "▴ Achicar la llamada");
  await page.click("#clase-riel-llamada-mas");
  igual("«Achicar» la vuelve a achicar", await seVe(page, "#llamada-grupos"), false);
  igual("sin errores en la página", errores, []);
  await ctx.close();
}

/* El CSS esconde y grupoDe() le dice al buscador qué abrir: si uno esconde
   algo que el otro no conoce, el buscador deja de ofrecerlo (o lleva a algo
   que no se ve). Lo que se veía con el riel apagado se compara con lo que
   se ve con el riel encendido y ninguna categoría abierta. */
async function pruebaCssYMapa(browser) {
  console.log("\n=== El CSS y grupoDe() dicen lo mismo ===");
  const { page, ctx } = await abrir(browser, "u-profe", CLASE, PRUEBA);
  await page.waitForSelector("#clase-riel", { timeout: 15000 });
  await page.waitForTimeout(400);
  await entrarALaLlamada(page);
  const malos = await page.evaluate(() => {
    const piezas = () => [
      ...document.querySelectorAll("#herramientas-profe > *, #teacher-tabs-wrap > [data-tab-panel], #students-panel > *, #llamada > *, #llamada > .grid > *, #llamada-turnos label"),
    ].filter((el) => el.id !== "clase-riel" && el.id !== "clase-riel-llamada-mas");
    ClaseRiel.encender(false);
    const antes = new Map(piezas().map((el) => [el, el.checkVisibility()]));
    ClaseRiel.encender(true);
    ClaseRiel.abrir(null);
    const fallas = [];
    for (const [el, seVeia] of antes) {
      if (!seVeia) continue;
      const nombre = el.id || (el.tagName.toLowerCase() + " en #" + el.parentElement.id);
      // La categoría es la del nodo o la de alguno de sus antepasados.
      let grupo = null;
      for (let n = el; n && n !== document.body && !grupo; n = n.parentElement) grupo = ClaseRiel.grupoDe(n);
      const seVe = el.checkVisibility();
      // Las pestañas: con el riel apagado se veía la abierta; con todo
      // cerrado tiene que esconderse, y su categoría es la de su pestaña.
      if (grupo && seVe) fallas.push(nombre + ": grupoDe() dice «" + grupo + "» pero el CSS no lo esconde");
      if (!grupo && !seVe && el.id !== "teacher-tabs") fallas.push(nombre + ": el CSS lo esconde y grupoDe() no sabe en qué categoría está");
    }
    return fallas;
  });
  igual("nada escondido sin categoría, ninguna categoría sin esconder", malos, []);
  await ctx.close();
}

async function pruebaBuscador(browser) {
  console.log("\n=== El buscador abre la categoría ===");
  const { page, ctx, errores } = await abrir(browser, "u-profe", CLASE, PRUEBA);
  await page.waitForSelector("#clase-riel", { timeout: 15000 });
  await page.waitForTimeout(400);
  await page.click('[data-riel-grupo="plan"]');   // cierra: nada abierto
  igual("con todo cerrado", await abierto(page), "");

  await page.fill("#buscar-herramienta-campo", "ronda");
  await page.waitForTimeout(150);
  await page.keyboard.press("Enter");
  igual("«ronda» abre «Preguntar»", await abierto(page), "preguntar");
  igual("…y se ve la ronda", await seVe(page, "#ronda-caja"), true);
  igual("…con el foco ahí", await page.evaluate(() => document.getElementById("ronda-caja").contains(document.activeElement)), true);

  // La lista anterior se cierra 120 ms después de dejar el campo: se espera.
  await page.waitForTimeout(300);
  await page.fill("#buscar-herramienta-campo", "stockfish");
  await page.waitForTimeout(150);
  await page.keyboard.press("Enter");
  igual("«stockfish» no cambia de categoría: el motor ya está a la vista", await abierto(page), "preguntar");
  igual("…con el foco en el botón del motor", await page.evaluate(() => document.activeElement.id), "engine-toggle-btn");

  await page.waitForTimeout(300);
  await page.fill("#buscar-herramienta-campo", "azar");
  await page.waitForTimeout(150);
  await page.keyboard.press("Enter");
  igual("«azar» abre «Alumnos»", await abierto(page), "alumnos");
  igual("…con el foco en elegir al azar", await page.evaluate(() => document.activeElement.id), "elegir-azar-btn");
  igual("sin errores en la página", errores, []);
  await ctx.close();
}

async function pruebaVistaDeSiempre(browser) {
  console.log("\n=== «Vista de siempre» y volver ===");
  const { page, ctx, errores } = await abrir(browser, "u-profe", CLASE, PRUEBA);
  await page.waitForSelector("#clase-riel", { timeout: 15000 });
  await page.waitForTimeout(400);
  await page.click(".clase-riel-siempre");
  igual("se va la clase del riel", await page.evaluate(() => document.documentElement.classList.contains("clase-riel")), false);
  igual("vuelven las pestañas", await seVe(page, "#teacher-tabs"), true);
  igual("vuelve el motor", await seVe(page, "#engine-panel"), true);
  igual("no se ve el riel", await seVe(page, "#clase-riel"), false);
  igual("queda el botón para volver al riel, con el foco", await page.evaluate(() =>
    document.activeElement.id === "clase-riel-volver" && document.activeElement.checkVisibility()), true);

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#clase-riel-volver", { timeout: 15000, state: "attached" });
  await page.waitForTimeout(400);
  igual("recargando, se recuerda la vista de siempre", await page.evaluate(() => document.documentElement.classList.contains("clase-riel")), false);
  await page.click("#clase-riel-volver");
  igual("«Probar el riel» lo vuelve a encender", await page.evaluate(() => document.documentElement.classList.contains("clase-riel")), true);
  igual("…y se esconde ese botón", await seVe(page, "#clase-riel-volver"), false);
  igual("sin errores en la página", errores, []);
  await ctx.close();
}

/* Los tableros de los alumnos durante la práctica: con el riel, arriba del
   tablero y a todo el ancho (caben más por fila); sin él, donde siempre. */
async function pruebaPractica(browser) {
  console.log("\n=== Los tableros de la práctica, a todo el ancho ===");
  const { page, ctx, errores } = await abrir(browser, "u-profe", CLASE, PRUEBA);
  await page.setViewportSize({ width: 1920, height: 950 });
  await page.waitForSelector("#clase-riel", { timeout: 15000 });
  await page.waitForTimeout(400);
  // Como si hubiera una ronda: la sección a la vista con ocho tarjetas de 190 px.
  const medir = () => page.evaluate(() => {
    const sec = document.getElementById("practice-boards-section");
    sec.classList.remove("hidden");
    const grid = document.getElementById("practice-boards-grid");
    if (!grid.children.length) {
      grid.style.gridTemplateColumns = "repeat(auto-fill, minmax(min(190px, 100%), 190px))";
      for (let i = 0; i < 8; i++) { const d = document.createElement("div"); d.style.height = "40px"; grid.appendChild(d); }
    }
    const tops = [...grid.children].map((c) => Math.round(c.getBoundingClientRect().top));
    const tablero = document.querySelector(".proyector-columna").getBoundingClientRect();
    return { porFila: tops.filter((t) => t === tops[0]).length, arribaDelTablero: sec.getBoundingClientRect().bottom <= tablero.top + 1,
             enLaColumna: Boolean(sec.closest(".proyector-columna")) };
  });
  const con = await medir();
  igual("con el riel, arriba del tablero", con.arribaDelTablero, true);
  igual("…fuera de la columna del tablero", con.enLaColumna, false);
  igual("…y caben al menos cinco por fila", con.porFila >= 5, true);
  await page.click(".clase-riel-siempre");
  const sin = await medir();
  igual("con la vista de siempre, vuelve a la columna del tablero", sin.enLaColumna, true);
  igual("sin errores en la página", errores, []);
  await ctx.close();
}

async function pruebaAlumna(browser) {
  console.log("\n=== A la alumna, nada ===");
  const semilla = { vistas_en_prueba: [{ profile_id: "u-ana", vista: "clase_riel" }] };
  const { page, ctx } = await abrir(browser, "u-ana", CLASE, semilla);
  await page.waitForTimeout(1200);
  igual("no se le arma el riel, ni anotada", await page.evaluate(() => !!document.getElementById("clase-riel")), false);
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    await pruebaSinFila(browser);
    await pruebaRiel(browser);
    await pruebaLlamada(browser);
    await pruebaCssYMapa(browser);
    await pruebaBuscador(browser);
    await pruebaVistaDeSiempre(browser);
    await pruebaPractica(browser);
    await pruebaAlumna(browser);
  } finally {
    await browser.close();
  }
  const fallos = require("./verificar-clase-registrada.js").fallos();
  console.log(fallos ? "\n" + fallos + " fallo(s)." : "\nTodo bien: el riel ordena sin esconder nada para siempre.");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
