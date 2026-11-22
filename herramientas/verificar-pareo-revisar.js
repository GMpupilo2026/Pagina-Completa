/* Pareo Integral: elegir Elo FIDE o Elo Nacional, y revisar la ronda antes
 * de publicarla (js/pareo/torneo.js, js/pareo/publicar.js, pareo.html con
 * js/pareo/pagina-rondas.js, js/pareo/pagina-torneo.js,
 * js/pareo/pagina-jugadores.js, js/pareo/pagina-listas.js,
 * js/pareo/pagina-vivo.js, js/pareo/pagina-adjuntos.js, js/pareo/pagina.js).
 *
 * Lo que se prueba, porque se rompe sin dar ningún error:
 *   - cada jugador lleva los dos Elo y el torneo elige cuál usa: el orden
 *     inicial sale del elegido, y quien no lo tiene entra con el otro;
 *   - un jugador de antes (solo `elo`) no pierde su Elo al elegir;
 *   - sin elegir, todo queda como estaba (el Elo de la lista nacional sigue
 *     siendo el nacional aunque se edite el nombre);
 *   - con «Revisar la ronda antes de publicarla», la ronda recién
 *     emparejada NO sale de la computadora: ni a lo publicado, ni al enlace
 *     en vivo, ni a los adjuntos, ni al proyector, y un resultado que llega
 *     de un adjunto no entra;
 *   - «Publicar la ronda» la manda a todos.
 *
 * Uso:  python3 -m http.server 8777      (desde la raíz del sitio)
 *       node herramientas/verificar-pareo-revisar.js
 */
const path = require("path");
const { chromium } = require("playwright");

const RAIZ = path.join(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || process.env.BASE || "http://localhost:8777";
const T = require(path.join(RAIZ, "js/pareo/torneo.js"));
const PP = require(path.join(RAIZ, "js/pareo/publicar.js"));
const P = require("./lib/pareo-pruebas");

let fallos = 0;
const mal = (m, detalle) => { console.log("  ✗ " + m + (detalle ? "\n      " + String(detalle).slice(0, 400) : "")); fallos += 1; };
const bien = (m) => console.log("  ✓ " + m);
const ok = (c, m, detalle) => (c ? bien(m) : mal(m, detalle));
const igual = (m, a, b) => {
  const ja = JSON.stringify(a), jb = JSON.stringify(b);
  ok(ja === jb, m, ja === jb ? "" : "esperaba " + jb + ", salió " + ja);
};
const formulario = 'dialog[data-avisos="formulario"][open]';

// Cuatro jugadores: A y B con los dos Elo (al revés uno del otro), C solo
// con el Nacional y D de antes (solo `elo`, sin decir de cuál).
function jugadoresElo() {
  return [
    { id: "a", nombre: "PRUEBA ANA", elo: 1800, eloFide: 1800, eloNac: 1500 },
    { id: "b", nombre: "PRUEBA BETO", elo: 1600, eloFide: 1600, eloNac: 1900 },
    { id: "c", nombre: "PRUEBA CARO", elo: 1700, eloFide: 0, eloNac: 1700 },
    { id: "d", nombre: "PRUEBA DANI", elo: 1650 },
  ];
}

// Seis jugadores con la ronda 1 jugada, publicado, con enlace en vivo y un adjunto.
function torneoJugado() {
  const ids = ["a", "b", "c", "d", "e", "f"];
  const t = T.nuevo({ nombre: "PRUEBA REVISAR", rondasTotales: 3, mesaInicial: 1, fechaInicio: "2026-11-22",
    jugadores: ids.map((id, k) => ({ id, nombre: "PRUEBA " + id.toUpperCase(), elo: [1900, 1800, 1700, 1600, 1500, 1400][k], retiradoDespuesDe: null })) });
  T.fijarNumeracion(t);
  t.rondas = [{ mesas: [{ b: "a", n: "d", r: "1-0" }, { b: "e", n: "b", r: "0-1" }, { b: "c", n: "f", r: "1-0" }], ausencias: {}, emparejada: 1 }];
  return t;
}

function pruebaSinNavegador() {
  console.log("\n=== Elo FIDE o Elo Nacional ===");
  const t = T.nuevo({ nombre: "PRUEBA ELO", jugadores: jugadoresElo() });
  const elos = () => t.jugadores.map((j) => j.elo);
  igual("sin elegir, no se toca nada", [T.aplicarElo(t), elos()], [0, [1800, 1600, 1700, 1650]]);
  igual("el orden inicial, con el Elo anotado", T.ordenInicial(t), ["a", "c", "d", "b"]);
  t.eloUso = "nacional";
  igual("con el Nacional: cambia a quien lo tiene distinto", T.aplicarElo(t), 2);
  igual("cada uno con su Nacional; el de antes (sin decir de cuál) se queda con el suyo", elos(), [1500, 1900, 1700, 1650]);
  igual("y el orden inicial sale del Nacional", T.ordenInicial(t), ["b", "c", "d", "a"]);
  t.eloUso = "fide";
  T.aplicarElo(t);
  igual("con el FIDE: quien no tiene FIDE entra con el Nacional (nadie queda sin Elo)", elos(), [1800, 1600, 1700, 1650]);
  igual("un jugador de antes, en un torneo válido solo para Elo Nacional, cuenta como Nacional",
    [T.elosDe({ validoElo: "nacional" }, { elo: 1650 }), T.elosDe({}, { elo: 1650 })], [{ fide: 0, nac: 1650 }, { fide: 1650, nac: 0 }]);
  igual("un Elo fuera de rango no cuenta", T.elosDe({}, { eloFide: 9999, eloNac: -5 }), { fide: 0, nac: 0 });
  const eq = T.nuevo({ tipo: "equipos", eloUso: "nacional", jugadores: [{ id: "e1", nombre: "EQUIPO", elo: 1500, integrantes: [{ id: "i1", nombre: "X", elo: 1500, eloFide: 1500, eloNac: 1900 }] }] });
  igual("en equipos no se toca (el Elo del equipo es el promedio de sus tableros)", [T.aplicarElo(eq), eq.jugadores[0].elo], [0, 1500]);

  console.log("\n=== La ronda en revisión no viaja ===");
  const j = torneoJugado();
  ok(!T.enRevision(j) && T.publico(j) === j, "sin ronda en revisión, el torneo sale tal cual");
  j.rondas.push({ mesas: [{ b: "a", n: "b", r: null }, { b: "c", n: "d", r: null }, { b: "e", n: "f", r: null }], ausencias: {}, borrador: true });
  ok(T.enRevision(j), "la última ronda con `borrador` está en revisión");
  igual("para los demás, el torneo llega hasta la ronda anterior", [T.publico(j).rondas.length, j.rondas.length], [1, 2]);
  igual("lo que se publica no la trae", PP.datosPublicos(j).rondas.length, 1);
  ok(!JSON.stringify(PP.datosPublicos(j)).includes("borrador"), "ni dice que hay una en revisión");
  delete j.rondas[1].borrador;
  igual("publicada, viaja", PP.datosPublicos(j).rondas.length, 2);
  const uno = torneoJugado();
  uno.rondas = [Object.assign(uno.rondas[0], { borrador: true })];
  igual("la ronda 1 en revisión: para los demás el torneo todavía no empezó", T.publico(uno).rondas.length, 0);
}

const sembrar = (t, extra) => (p) => p.addInitScript(({ x, e }) => {
  if (sessionStorage.getItem("__sembrado")) return;
  sessionStorage.setItem("__sembrado", "1");
  localStorage.setItem("pareo_lista_v1", JSON.stringify([{ id: "tp", nombre: x.nombre, actualizado: 1 }]));
  localStorage.setItem("pareo_torneo_v1_tp", JSON.stringify(x));
  localStorage.setItem("pareo_abierto_v1", "tp");
  for (const [k, v] of Object.entries(e || {})) localStorage.setItem(k, v);
}, { x: t, e: extra });

const guardado = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("pareo_torneo_v1_tp")));

async function pruebaElo(browser) {
  console.log("\n=== Elegir el Elo en la ficha Torneo ===");
  const t = T.nuevo({ nombre: "PRUEBA ELO", rondasTotales: 3, jugadores: jugadoresElo().map((j) => Object.assign({ retiradoDespuesDe: null }, j)) });
  const { ctx, page, errores } = await P.abrirPagina(browser, BASE, "", sembrar(t));
  await page.click('[data-ficha="torneo"]');
  ok(await P.vis(page, "#pi-elo-uso-caja select"), "«Elo para emparejar» está a la vista");
  igual("empieza en «El que se anotó a cada jugador»", await page.$eval('select[name="eloUso"]', (s) => s.value), "");
  igual("y ofrece FIDE y Nacional, escritos",
    await page.$$eval('select[name="eloUso"] option', (l) => l.map((o) => [o.value, /FIDE|Nacional|anotó/.test(o.textContent)])), [["", true], ["fide", true], ["nacional", true]]);
  await page.selectOption('select[name="eloUso"]', "nacional");
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pareo_torneo_v1_tp")).eloUso === "nacional");
  let g = await guardado(page);
  igual("al elegir el Nacional, cada jugador queda con el suyo", g.jugadores.map((j) => j.elo), [1500, 1900, 1700, 1650]);
  await page.click('[data-ficha="jugadores"]');
  await page.waitForSelector("#pi-jugadores-tabla tbody tr, #pi-p-jugadores table tbody tr");
  const filas = await page.$$eval("#pi-p-jugadores table tbody tr", (l) => l.map((tr) => tr.textContent));
  ok(filas.some((x) => /PRUEBA BETO/.test(x) && /1900/.test(x)) && filas.some((x) => /PRUEBA ANA/.test(x) && /1500/.test(x)), "la lista de jugadores muestra el Elo elegido", filas.join(" | "));

  console.log("\n=== Los dos Elo al agregar y al editar ===");
  ok(await P.vis(page, '#pi-p-jugadores input[name="eloNac"]') && await P.vis(page, '#pi-p-jugadores input[name="elo"]'), "el formulario de alta pide el Elo FIDE y el Elo Nacional");
  const f = await page.$('#pi-p-jugadores form:has(input[name="eloNac"])');
  await (await f.$('input[name="nombre"]')).fill("PRUEBA EVA");
  await (await f.$('input[name="elo"]')).fill("2000");
  await (await f.$('input[name="eloNac"]')).fill("1750");
  await (await f.$('button[type="submit"]')).click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pareo_torneo_v1_tp")).jugadores.length === 5);
  g = await guardado(page);
  const eva = g.jugadores.find((j) => j.nombre === "PRUEBA EVA");
  igual("quien entra con los dos queda con el elegido (el Nacional) y guarda los dos", [eva.elo, eva.eloFide, eva.eloNac], [1750, 2000, 1750]);
  // Editar a Ana: los dos campos, cada uno con lo suyo.
  await page.evaluate(() => { const b = [...document.querySelectorAll("#pi-p-jugadores table tbody tr")].find((tr) => /PRUEBA ANA/.test(tr.textContent)).querySelector("button"); b.click(); });
  await page.waitForSelector(formulario + ' [name="eloNac"]');
  igual("al editar salen los dos, cada uno con lo suyo",
    [await page.$eval(formulario + ' [name="elo"]', (i) => i.value), await page.$eval(formulario + ' [name="eloNac"]', (i) => i.value)], ["1800", "1500"]);
  await page.fill(formulario + ' [name="eloNac"]', "1555");
  await page.click(formulario + " [data-avisos-aceptar]");
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pareo_torneo_v1_tp")).jugadores[0].eloNac === 1555);
  g = await guardado(page);
  igual("cambiar el Nacional cambia el Elo que usa el torneo", [g.jugadores[0].elo, g.jugadores[0].eloFide], [1555, 1800]);

  console.log("\n=== El CSV de jugadores trae los dos Elo, y vuelve a entrar igual ===");
  await page.click('[data-ficha="archivos"]');
  const descarga = page.waitForEvent("download");
  await page.click("#pi-bajar-jugadores");
  const csv = require("fs").readFileSync(await (await descarga).path(), "utf8").replace(/^\uFEFF/, "");
  const lineas = csv.split(/\r?\n/).filter(Boolean).map((l) => l.split(";").map((c) => c.replace(/^"|"$/g, "")));
  igual("la cabecera termina en «Elo FIDE» y «Elo Nacional», después de las de siempre", [lineas[0][2], lineas[0].slice(-2)], ["Elo", ["Elo FIDE", "Elo Nacional"]]);
  const filaDe = (n) => { const l = lineas.find((x) => x[0] === n); return [l[2], l[l.length - 2], l[l.length - 1]]; };
  igual("Ana: el que usa el torneo (el Nacional), su FIDE y su Nacional", filaDe("PRUEBA ANA"), ["1555", "1800", "1555"]);
  igual("Caro, solo con el Nacional: la del FIDE va vacía, no en cero", filaDe("PRUEBA CARO"), ["1700", "", "1700"]);
  igual("Dani, de antes: su Elo cuenta como FIDE", filaDe("PRUEBA DANI"), ["1650", "1650", ""]);
  // Subirlo a un torneo vacío: la columna «Elo» (aquí, el Nacional) no se
  // puede leer como FIDE; manda «Elo FIDE».
  const vacio = await P.abrirPagina(browser, BASE, "", sembrar(T.nuevo({ nombre: "PRUEBA VUELTA", rondasTotales: 3, jugadores: [] })));
  await vacio.page.setInputFiles("#pi-subir-lista", { name: "jugadores.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") });
  await vacio.page.waitForFunction(() => JSON.parse(localStorage.getItem("pareo_torneo_v1_tp")).jugadores.length === 5);
  const vuelta = (await guardado(vacio.page)).jugadores;
  const de = (n) => { const j = vuelta.find((x) => x.nombre === n); return [j.eloFide, j.eloNac]; };
  igual("al volver a subirlo, cada Elo cae en su lugar", [de("PRUEBA ANA"), de("PRUEBA CARO"), de("PRUEBA DANI"), de("PRUEBA EVA")], [[1800, 1555], [0, 1700], [1650, 0], [2000, 1750]]);
  igual("sin errores en la página", vacio.errores, []);
  await vacio.ctx.close();

  console.log("\n=== Volver al FIDE ===");
  await page.click('[data-ficha="torneo"]');
  await page.selectOption('select[name="eloUso"]', "fide");
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pareo_torneo_v1_tp")).eloUso === "fide");
  g = await guardado(page);
  igual("cada uno con su FIDE; Caro, que no tiene, con el Nacional; Dani, de antes, con el suyo", g.jugadores.map((j) => j.elo), [1800, 1600, 1700, 1650, 2000]);
  igual("sin errores en la página", errores, []);
  await ctx.close();

  console.log("\n=== Sin elegir, nada cambia ===");
  const t2 = T.nuevo({ nombre: "PRUEBA SIN ELEGIR", rondasTotales: 3, jugadores: [{ id: "a", nombre: "PRUEBA ANA", elo: 1500, eloFide: 1800, eloNac: 1500, retiradoDespuesDe: null }] });
  const b = await P.abrirPagina(browser, BASE, "", sembrar(t2));
  await b.page.click('[data-ficha="jugadores"]');
  await b.page.evaluate(() => document.querySelector("#pi-p-jugadores table tbody tr button").click());
  await b.page.waitForSelector(formulario + ' [name="nombre"]');
  await b.page.fill(formulario + ' [name="nombre"]', "PRUEBA ANA MARIA");
  await b.page.click(formulario + " [data-avisos-aceptar]");
  await b.page.waitForFunction(() => JSON.parse(localStorage.getItem("pareo_torneo_v1_tp")).jugadores[0].nombre === "PRUEBA ANA MARIA");
  g = await guardado(b.page);
  igual("corregir el nombre no le cambia el Elo que tenía (el de la lista nacional sigue siéndolo)", g.jugadores[0].elo, 1500);
  igual("sin errores en la página", b.errores, []);
  await b.ctx.close();
}

async function dobleFuncion(page) {
  const pedidos = [];
  await page.route("**/functions/v1/pareo-publicar", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 200, body: "ok" });
    const body = JSON.parse(route.request().postData() || "{}");
    pedidos.push(body);
    let r = { ok: true, id: body.id };
    if (body.accion === "cola") r = { ok: true, cola: [], vistos: [] };
    return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(r) });
  });
  return pedidos;
}

async function pruebaRevisar(browser) {
  console.log("\n=== Revisar la ronda antes de publicarla ===");
  const t = torneoJugado();
  t.publicado = { id: "00000000-0000-4000-8000-000000000001", clave: "clave-1", hora: 1 };
  t.liveCodigo = "vivo1234";
  t.adjuntos = [{ codigo: "adj12345", rango: "1-3", activo: true, nombre: "ADJUNTO DE PRUEBA" }];
  let pedidos;
  const { ctx, page, errores } = await P.abrirPagina(browser, BASE, "", async (p) => { pedidos = await dobleFuncion(p); await sembrar(t, { pareo_ficha_v1: "rondas" })(p); });
  const publicados = () => pedidos.filter((x) => x.accion === "actualizar" || x.accion === "crear");
  const ultimo = (canal) => page.evaluate((c) => { const l = window.__enviados.filter((x) => x.canal === c && x.evento === "estado"); return l.length ? l[l.length - 1].payload : null; }, canal);

  // La ronda 1 (jugada): el enlace en vivo y el adjunto, prendidos.
  await page.click("#pi-rondas-nav button >> nth=0");
  await P.clicEnMenu(page, "#pi-menu-compartir .pi-menu-lista button >> nth=0");
  await page.waitForSelector("#pi-ver-en-vivo", { state: "visible" });
  await page.check("#pi-ver-en-vivo");
  await page.waitForFunction(() => window.__enviados.some((x) => x.canal === "pareo-vivo-vivo1234" && x.evento === "estado"));
  await page.waitForFunction(() => window.__canales.has("pareo-adjunto-adj12345"));
  await page.evaluate(() => window.__llega("pareo-adjunto-adj12345", "pedir", {}));
  igual("antes: el enlace en vivo va por la ronda 1", (await ultimo("pareo-vivo-vivo1234")).ronda.n, 1);
  igual("y el adjunto también", (await ultimo("pareo-adjunto-adj12345")).ronda, 1);

  // La ronda 2, con la casilla.
  await page.click("#pi-rondas-nav button >> nth=1");
  await page.waitForSelector("#pi-revisar-rondas");
  ok(await P.vis(page, "#pi-revisar-rondas"), "antes de emparejar está la casilla «Revisar la ronda antes de publicarla»");
  ok(!(await page.isChecked("#pi-revisar-rondas")), "apagada de entrada: sin tocarla, todo sigue como siempre");
  await page.check("#pi-revisar-rondas");
  const antes = publicados().length;
  await page.click("#pi-emparejar");
  await page.waitForSelector("#pi-publicar-ronda");
  ok(await P.vis(page, "#pi-ronda-borrador") && await P.vis(page, "#pi-publicar-ronda"), "emparejada, la ronda dice que está en revisión y trae el botón «Publicar»");
  igual("el botón dice lo que hace", (await page.textContent("#pi-publicar-ronda")).trim(), "Publicar la ronda 2");
  igual("el foco queda en él", await page.evaluate(() => document.activeElement.id), "pi-publicar-ronda");
  ok(/en revisión/.test(await page.textContent("#pi-rondas-nav")), "la barra de rondas también lo dice, escrito");
  ok(!(await page.$("#pi-menu-compartir")) && !(await page.$("#pi-menu-arbitros")), "en revisión no se comparte ni se reparte a los adjuntos");
  let g = await guardado(page);
  igual("en esta computadora la ronda 2 ya está, marcada en revisión", [g.rondas.length, g.rondas[1].borrador, g.revisarRondas], [2, true, true]);
  ok(await page.$("#pi-modificar-ronda, #pi-ronda .pi-zona-peligro"), "se puede modificar o deshacer mientras tanto");

  // Nada sale: se espera más que la espera de la publicación (5 s).
  await page.evaluate(() => window.__llega("pareo-adjunto-adj12345", "pedir", {}));
  await page.evaluate(() => window.__llega("pareo-vivo-vivo1234", "pedir", {}));
  await page.waitForTimeout(6500);
  const despues = publicados().slice(antes);
  ok(despues.every((x) => x.torneo.rondas.length === 1), "lo publicado sigue con una sola ronda", JSON.stringify(despues.map((x) => x.torneo.rondas.length)));
  igual("el enlace en vivo sigue en la ronda 1", (await ultimo("pareo-vivo-vivo1234")).ronda.n, 1);
  igual("el adjunto sigue viendo la ronda 1", (await ultimo("pareo-adjunto-adj12345")).ronda, 1);
  // Un resultado que llega de un adjunto para la ronda en revisión no entra.
  await page.evaluate(() => window.__llega("pareo-adjunto-adj12345", "resultado", { mesa: 1, ronda: 2, r: "1-0" }));
  await page.waitForTimeout(300);
  g = await guardado(page);
  igual("un resultado que manda un adjunto a la ronda en revisión no entra", g.rondas[1].mesas[0].r, null);
  // El proyector: la última publicada.
  await page.click("#pi-proyectar-ronda");
  await page.waitForSelector("#pi-proyectar .pi-py-mesa");
  igual("el proyector muestra la ronda 1, no la que está en revisión", await page.textContent("#pi-py-titulo"), "Ronda 1");
  await page.click("#pi-py-salir");
  // Con todos los resultados puestos y sin publicar, la ronda 3 no se empareja.
  await page.click("#pi-rondas-nav button >> nth=1");
  await P.anotar(page, "1-0");
  await page.waitForFunction(() => document.querySelectorAll("#pi-rondas-nav button").length === 3);
  await page.click("#pi-rondas-nav button >> nth=2");
  await page.waitForSelector("#pi-revision-primero");
  ok(await P.vis(page, "#pi-revision-primero") && !(await page.$("#pi-emparejar")), "sin publicarla no se empareja la ronda siguiente: primero hay que publicar");
  igual("y esos resultados tampoco salieron", (await ultimo("pareo-vivo-vivo1234")).ronda.n, 1);

  console.log("\n=== Publicar la ronda ===");
  await page.click("#pi-rondas-nav button >> nth=1");
  await page.click("#pi-publicar-ronda");
  await page.waitForFunction(() => !document.getElementById("pi-ronda-borrador"));
  g = await guardado(page);
  igual("ya no está en revisión", [g.rondas.length, "borrador" in g.rondas[1]], [2, false]);
  ok(await page.$("#pi-menu-compartir"), "y vuelve «Compartir»");
  await page.waitForFunction(() => { const l = window.__enviados.filter((x) => x.canal === "pareo-vivo-vivo1234" && x.evento === "estado"); return l.length && l[l.length - 1].payload.ronda && l[l.length - 1].payload.ronda.n === 2; });
  bien("el enlace en vivo pasa a la ronda 2");
  igual("el adjunto recibe la ronda 2", (await ultimo("pareo-adjunto-adj12345")).ronda, 2);
  await page.waitForTimeout(6500);
  ok(publicados().some((x) => x.torneo.rondas.length === 2), "y lo publicado ya trae la ronda 2");
  await page.click("#pi-proyectar-ronda");
  await page.waitForSelector("#pi-proyectar .pi-py-mesa");
  igual("el proyector, la ronda 2", await page.textContent("#pi-py-titulo"), "Ronda 2");
  igual("sin errores en la página", errores, []);
  await ctx.close();

  console.log("\n=== La ronda 1 en revisión: el torneo todavía no se publica ===");
  const nuevo = T.nuevo({ nombre: "PRUEBA REVISAR UNO", rondasTotales: 3, revisarRondas: true,
    jugadores: ["a", "b", "c", "d"].map((id, k) => ({ id, nombre: "PRUEBA " + id.toUpperCase(), elo: 1800 - k * 100, retiradoDespuesDe: null })) });
  let pedidos2;
  const b = await P.abrirPagina(browser, BASE, "", async (p) => { pedidos2 = await dobleFuncion(p); await sembrar(nuevo, { pareo_ficha_v1: "rondas" })(p); });
  await b.page.waitForSelector("#pi-emparejar");
  ok(await b.page.isChecked("#pi-revisar-rondas"), "la casilla se recuerda en el torneo");
  await b.page.click("#pi-emparejar");
  await b.page.waitForSelector("#pi-publicar-ronda");
  await b.page.waitForTimeout(1500);
  igual("con la ronda 1 en revisión, el torneo no se publica solo", pedidos2.filter((x) => x.accion === "crear").length, 0);
  await b.page.click("#pi-publicar-ronda");
  await b.page.waitForFunction(() => !document.getElementById("pi-ronda-borrador"));
  for (let i = 0; i < 40 && !pedidos2.some((x) => x.accion === "crear"); i++) await b.page.waitForTimeout(100);
  const crear = pedidos2.find((x) => x.accion === "crear");
  igual("al publicarla, se publica con su ronda 1", crear && crear.torneo.rondas.length, 1);
  igual("sin errores en la página", b.errores, []);
  await b.ctx.close();
}

(async () => {
  pruebaSinNavegador();
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    await pruebaElo(browser);
    await pruebaRevisar(browser);
  } catch (e) {
    mal("la prueba se cortó", e && e.stack ? e.stack : String(e));
  } finally {
    await browser.close();
  }
  console.log(fallos ? "\n" + fallos + " fallo(s)." : "\nTodo bien.");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
