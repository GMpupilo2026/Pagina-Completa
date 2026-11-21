/* Pareo Integral: los números de mesa para la sala (abrirNumerosDeMesa en
 * js/pareo/pagina-impresion.js y .pi-numero* en css/styles.css).
 *
 *   - el botón está antes de emparejar la ronda 1, en «Imprimir» de cada
 *     ronda y en «Las mesas de la sala» de un evento;
 *   - se elige cuántos por hoja (1, 2, 4, 6, 8, 10 o 12) y dice cuántas hojas
 *     salen; la elección queda guardada para la próxima vez;
 *   - un número por mesa, con el número de la sala (V.mesaFisica): en un
 *     evento, las mesas de todos sus torneos;
 *   - arriba, el logo de la organización de este navegador y el de Ajedrez
 *     Integral abajo; sin logo de organización, el de Ajedrez Integral arriba;
 *   - al imprimir se ve, cada hoja trae los que se pidieron, el número entra
 *     en su cartel y se agranda o achica con él; un cartel ancho pone «MESA»
 *     al lado;
 *   - los colores de la franja pasan AA (blanco sobre el color y el color
 *     sobre blanco).
 *
 * Uso:  python3 -m http.server 8777      (desde la raíz del sitio)
 *       node herramientas/verificar-pareo-numeros-mesa.js
 */
const path = require("path");
const fs = require("fs");
const { chromium } = require("playwright");

const RAIZ = path.join(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || process.env.BASE || "http://localhost:8777";
const T = require(path.join(RAIZ, "js/pareo/torneo.js"));
const P = require("./lib/pareo-pruebas");

let fallos = 0;
const mal = (m, detalle) => { console.log("  ✗ " + m + (detalle ? "\n      " + String(detalle).slice(0, 2500) : "")); fallos += 1; };
const bien = (m) => console.log("  ✓ " + m);
const ok = (c, m, detalle) => (c ? bien(m) : mal(m, detalle));
const igual = (m, a, b) => {
  const ja = JSON.stringify(a), jb = JSON.stringify(b);
  ok(ja === jb, m, ja === jb ? "" : "esperaba " + jb + ", salió " + ja);
};

const persona = (n) => ({ id: "j" + n, nombre: "PRUEBA " + n, institucion: "LICEO " + (n % 3), elo: 1500 + n, retiradoDespuesDe: null });
const sembrar = (lista, abierto, extra) => (page) => page.addInitScript(([l, a, x]) => {
  if (localStorage.getItem("pareo_lista_v1")) return;
  localStorage.setItem("pareo_lista_v1", JSON.stringify(l.map(([id, t], i) => ({ id, nombre: t.nombre, actualizado: 10 - i, evento: t.evento ? { id: t.evento.id, nombre: t.evento.nombre } : null }))));
  for (const [id, t] of l) localStorage.setItem("pareo_torneo_v1_" + id, JSON.stringify(t));
  localStorage.setItem("pareo_abierto_v1", a);
  for (const [k, v] of Object.entries(x || {})) localStorage.setItem(k, v);
}, [lista, abierto, extra]);
const contarImpresiones = (page) => page.evaluate(() => { window.__impresiones = 0; window.print = () => { window.__impresiones += 1; }; });
const dialogo = "#pi-numeros-dialogo[open]";

// Contraste WCAG entre dos colores #rrggbb.
function contraste(a, b) {
  const lum = (h) => {
    const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

// Cómo quedan los carteles en el papel: se mide con la página en modo
// impresión y el ancho de lo imprimible de una hoja carta (203,9 mm).
async function medirImpresion(page) {
  await page.setViewportSize({ width: 771, height: 1000 });
  await page.emulateMedia({ media: "print" });
  const r = await page.evaluate(() => {
    const cartas = [...document.querySelectorAll(".pi-numero")];
    const primero = cartas[0];
    const caja = primero.getBoundingClientRect();
    const n = primero.querySelector(".pi-numero-n").getBoundingClientRect();
    return {
      visibles: cartas.filter((c) => c.checkVisibility()).length,
      marcaCentro: (document.getElementById("pi-marca-agua") || { checkVisibility: () => false }).checkVisibility(),
      entra: n.top >= caja.top - 1 && n.bottom <= caja.bottom + 1 && n.left >= caja.left - 1 && n.right <= caja.right + 1,
      tamano: parseFloat(getComputedStyle(primero.querySelector(".pi-numero-n")).fontSize),
      lado: getComputedStyle(primero.querySelector(".pi-numero-cuerpo")).flexDirection,
      alto: caja.height,
      porHoja: [...document.querySelectorAll(".pi-numeros-hoja")].map((h) => h.querySelectorAll(".pi-numero").length),
    };
  });
  await page.emulateMedia({ media: "screen" });
  await page.setViewportSize({ width: 1280, height: 1000 });
  return r;
}

async function imprimirCon(page, porHoja, opciones) {
  await page.waitForSelector(dialogo);
  await page.selectOption("#pi-numeros-por-hoja", String(porHoja));
  if (opciones && opciones.categoria !== undefined) await page.setChecked("#pi-numeros-categoria", opciones.categoria);
  if (opciones && opciones.color) await page.selectOption("#pi-numeros-color", opciones.color);
  if (opciones && opciones.colorN !== undefined) await page.selectOption("#pi-numeros-color-n", opciones.colorN);
  if (opciones && opciones.letra) await page.selectOption("#pi-numeros-letra", opciones.letra);
  if (opciones && opciones.tamano) await page.selectOption("#pi-numeros-tamano", opciones.tamano);
  if (opciones && opciones.fondo) await page.selectOption("#pi-numeros-fondo", opciones.fondo);
  if (opciones && opciones.colorCat !== undefined) await page.selectOption("#pi-numeros-color-cat", opciones.colorCat);
  const cuenta = await page.textContent("#pi-numeros-cuenta");
  await page.click("#pi-numeros-imprimir");
  await page.waitForFunction(() => window.__impresiones > 0);
  return cuenta;
}

async function pruebaTorneoSolo(browser) {
  console.log("\n=== Un torneo solo, antes de la ronda 1 ===");
  // 7 jugadores: 4 mesas (la cuarta, la del que descansa).
  const a = T.nuevo({ nombre: "PRUEBA ELIMINATORIA – U12", rondasTotales: 5, jugadores: [1, 2, 3, 4, 5, 6, 7].map(persona) });
  const { ctx, page, errores } = await P.abrirPagina(browser, BASE, "", sembrar([["ta", a]], "ta"));
  await contarImpresiones(page);
  await page.click('[data-ficha="rondas"]');
  await page.waitForSelector("#pi-numeros-mesa-antes");
  ok(await P.vis(page, "#pi-numeros-mesa-antes"), "el botón «Números de mesa» se ve antes de emparejar la ronda 1");
  await page.click("#pi-numeros-mesa-antes");
  await page.waitForSelector(dialogo);
  igual("abre la ventana con 8 por hoja de entrada, y dice cuántos salen", [await page.inputValue("#pi-numeros-por-hoja"), await page.textContent("#pi-numeros-cuenta")], ["8", "Salen 4 números en 1 hoja carta."]);
  igual("se puede elegir 1, 2, 4, 6, 8, 10 o 12 por hoja", await page.$$eval("#pi-numeros-por-hoja option", (l) => l.map((x) => x.value)), ["1", "2", "4", "6", "8", "10", "12"]);
  ok(!(await page.isChecked("#pi-numeros-categoria")), "un torneo solo: sin la categoría de entrada (ya va en el nombre)");
  ok(/logo de Ajedrez Integral/.test(await page.textContent("#pi-numeros-logo")), "sin organización, dice que va el logo de Ajedrez Integral y dónde subir el propio");
  // Los colores: AA con blanco, en los dos sentidos.
  const colores = await page.$$eval("#pi-numeros-color option", (l) => l.map((x) => x.value));
  const peor = Math.min(...colores.map((c) => contraste(c, "#ffffff")));
  ok(colores.length >= 2 && peor >= 4.5, "los colores de la franja pasan AA con el blanco (el peor: " + peor.toFixed(2) + ")");
  await page.selectOption("#pi-numeros-por-hoja", "1");
  igual("al cambiar cuántos por hoja, cambia la cuenta", await page.textContent("#pi-numeros-cuenta"), "Salen 4 números en 4 hojas carta.");
  await page.click("#pi-numeros-dialogo button:has-text('Cancelar')");
  ok(!(await page.$("#pi-numeros-dialogo")), "«Cancelar» cierra sin imprimir");

  await page.click("#pi-numeros-mesa-antes");
  const cuenta = await imprimirCon(page, 2, { color: colores[2] });
  igual("2 por hoja: 2 hojas", cuenta, "Salen 4 números en 2 hojas carta.");
  igual("un número por mesa, en orden", await page.$$eval(".pi-numero", (l) => l.map((x) => x.dataset.numero)), ["1", "2", "3", "4"]);
  igual("arriba el logo de Ajedrez Integral, y no otra vez abajo", [await page.$eval(".pi-numero-logo", (i) => i.getAttribute("src")), await page.$$eval(".pi-numero-ai", (l) => l.length)], ["img/marca-agua-ajedrez-integral.png", 0]);
  igual("con el nombre del torneo arriba y sin categoría", [await page.textContent(".pi-numero-titulo"), await page.textContent(".pi-numero-cat")], ["PRUEBA ELIMINATORIA – U12", ""]);
  igual("con el color elegido", await page.$eval(".pi-numero-cab", (n) => getComputedStyle(n).backgroundColor), "rgb(22, 101, 52)");
  igual("y el número, de entrada, del mismo color que la franja", await page.$eval(".pi-numero-n", (n) => getComputedStyle(n).color), "rgb(22, 101, 52)");
  const dos = await medirImpresion(page);
  igual("al imprimir: se ven los 4, dos por hoja", [dos.visibles, dos.porHoja], [4, [2, 2]]);
  ok(dos.entra, "el número entra en su cartel");
  ok(!dos.marcaCentro, "sin la marca del centro de la hoja (el logo ya va en cada cartel)");
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  ok(!(await page.$(".pi-numero")), "después de imprimir se limpia");

  // Uno por hoja contra doce por hoja: el número crece con el cartel.
  await page.click("#pi-numeros-mesa-antes");
  igual("recuerda lo que se eligió la vez anterior", [await page.inputValue("#pi-numeros-por-hoja"), await page.inputValue("#pi-numeros-color")], ["2", colores[2]]);
  const coloresN = await page.$$eval("#pi-numeros-color-n option", (l) => l.map((x) => x.value));
  igual("el color del número: «el mismo de la franja» de entrada, y los mismos colores (AA sobre blanco)", [await page.inputValue("#pi-numeros-color-n"), coloresN], ["", [""].concat(colores)]);
  await imprimirCon(page, 1, { colorN: colores[3] });
  igual("con otro color para el número, el número cambia y la franja no", [await page.$eval(".pi-numero-n", (n) => getComputedStyle(n).color), await page.$eval(".pi-numero-cab", (n) => getComputedStyle(n).backgroundColor)], ["rgb(127, 29, 29)", "rgb(22, 101, 52)"]);
  const uno = await medirImpresion(page);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await page.click("#pi-numeros-mesa-antes");
  igual("y también lo recuerda", await page.inputValue("#pi-numeros-color-n"), colores[3]);
  // La letra del número.
  igual("la letra: seis del sitio, la clásica de entrada", [await page.inputValue("#pi-numeros-letra"), await page.$$eval("#pi-numeros-letra option", (l) => l.map((x) => x.value))],
    ["merriweather", ["merriweather", "inter", "atkinson", "cinzel", "quicksand", "comic"]]);
  ok(/Merriweather/.test(await page.$eval(".pi-numeros-muestra-n", (n) => getComputedStyle(n).fontFamily)), "la muestra de la ventana, con la letra elegida");
  await page.selectOption("#pi-numeros-letra", "cinzel");
  igual("al cambiar la letra, cambia la muestra (con el color del número)", [/^Cinzel/.test(await page.$eval(".pi-numeros-muestra-n", (n) => getComputedStyle(n).fontFamily)), await page.$eval(".pi-numeros-muestra-n", (n) => getComputedStyle(n).color)], [true, "rgb(127, 29, 29)"]);
  await page.click("#pi-numeros-dialogo button:has-text('Cancelar')");
  await page.click("#pi-numeros-mesa-antes");
  await imprimirCon(page, 6, { letra: "cinzel" });
  ok(/^Cinzel/.test(await page.$eval(".pi-numero-n", (n) => getComputedStyle(n).fontFamily)), "el número sale con esa letra");
  // La impresión espera a document.fonts.load: la letra ya está (o llega
  // enseguida, si el servidor de prueba tardó en dársela la primera vez).
  ok(await page.waitForFunction(() => document.fonts.check("700 100px Cinzel", "12"), null, { timeout: 3000 }).then(() => true, () => false), "y la letra está bajada (no sale la de respaldo)");
  ok(!/Cinzel/.test(await page.$eval(".pi-numero-mesa", (n) => getComputedStyle(n).fontFamily)), "solo el número: «MESA» sigue con la de la página");
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await page.click("#pi-numeros-mesa-antes");
  igual("y la recuerda", await page.inputValue("#pi-numeros-letra"), "cinzel");
  await imprimirCon(page, 12);
  const doce = await medirImpresion(page);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await page.click("#pi-numeros-mesa-antes");
  await imprimirCon(page, 8);
  const ocho = await medirImpresion(page);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await page.click("#pi-numeros-mesa-antes");
  await imprimirCon(page, 6);
  const seis = await medirImpresion(page);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  ok(uno.tamano > seis.tamano * 1.5 && seis.tamano > doce.tamano, "el número se ajusta solo: " + [uno, seis, ocho, doce].map((x) => Math.round(x.tamano) + " px").join(" · ") + " (1, 6, 8 y 12 por hoja)");
  ok([uno, seis, ocho, doce].every((x) => x.entra), "y siempre entra en su cartel");
  igual("cada hoja alcanza: 8 por hoja, 4 carteles de 1/4 de alto", [ocho.porHoja, Math.round(ocho.alto)], [[4], Math.round((279.4 - 13) / 4 / 25.4 * 96)]);
  igual("un cartel ancho (8 por hoja) pone «MESA» al lado; uno alto (6), encima", [ocho.lado, seis.lado], ["row", "column"]);
  ok(!errores.length, "sin errores en la página", errores.join(" | "));
  await ctx.close();
}

async function pruebaEvento(browser) {
  console.log("\n=== Un evento con dos torneos y el logo de la organización ===");
  const EV = { id: "ev1", nombre: "PRUEBA EVENTO 2026" };
  const a = T.nuevo({ nombre: "PRUEBA EVENTO 2026 — U12", grupo: "U12", rondasTotales: 5, jugadores: [1, 2, 3, 4, 5, 6].map(persona) });
  T.fijarNumeracion(a);
  a.rondas = [{ mesas: [{ b: "j1", n: "j2", r: "" }, { b: "j3", n: "j4", r: "" }, { b: "j5", n: "j6", r: "" }], ausencias: {} }];
  const b = T.nuevo({ nombre: "PRUEBA EVENTO 2026 — U16", grupo: "U16", rondasTotales: 5, mesaInicial: 4, jugadores: [7, 8, 9].map(persona) });
  [a, b].forEach((t, i) => Object.assign(t, { evento: EV, ordenEnEvento: i }));
  const logo = "data:image/jpeg;base64," + fs.readFileSync(path.join(RAIZ, "img/adapz/logo.jpg")).toString("base64");
  const org = JSON.stringify({ id: "11111111-1111-4111-8111-111111111111", clave: "k", nombre: "PRUEBA ORGANIZACIÓN", logo });
  const { ctx, page, errores } = await P.abrirPagina(browser, BASE, "", sembrar([["ta", a], ["tb", b]], "ta", { pareo_organizador_v1: org }));
  await contarImpresiones(page);

  // Desde «Imprimir» de la ronda.
  await page.click('[data-ficha="rondas"]');
  await P.clicEnMenu(page, "#pi-numeros-mesa");
  await page.waitForSelector(dialogo);
  ok(await page.isChecked("#pi-numeros-categoria"), "un evento con varios torneos: con la categoría de entrada");
  ok(/logo de PRUEBA ORGANIZACIÓN/.test(await page.textContent("#pi-numeros-logo")), "dice que va el logo de la organización");
  // El color de la categoría.
  igual("el color de la categoría: «el mismo de la franja» de entrada, y el mismo juego de colores",
    [await page.inputValue("#pi-numeros-color-cat"), await page.$$eval("#pi-numeros-color-cat option", (l) => l.length), await page.isDisabled("#pi-numeros-color-cat")], ["", 6, false]);
  ok(await P.vis(page, ".pi-numeros-muestra-cat") && (await page.textContent(".pi-numeros-muestra-cat")) === "U12", "la muestra trae la categoría de la primera mesa");
  await page.setChecked("#pi-numeros-categoria", false);
  igual("sin categoría, la muestra no la trae y su color se apaga", [await P.vis(page, ".pi-numeros-muestra-cat"), await page.isDisabled("#pi-numeros-color-cat")], [false, true]);
  await page.setChecked("#pi-numeros-categoria", true);
  await page.selectOption("#pi-numeros-color-cat", "#7f1d1d");
  igual("al elegir un color, la muestra lo toma", await page.$eval(".pi-numeros-muestra-cat", (n) => getComputedStyle(n).color), "rgb(127, 29, 29)");
  await imprimirCon(page, 8);
  igual("la categoría sale de ese color, y «MESA» sigue con el de la franja",
    [await page.$eval(".pi-numero-cat", (n) => getComputedStyle(n).color), await page.$eval(".pi-numero-mesa", (n) => getComputedStyle(n).color)], ["rgb(127, 29, 29)", "rgb(16, 42, 67)"]);
  // U12: 6 jugadores → mesas 1-3; U16: 3 jugadores desde la 4 → 4 y 5.
  igual("las mesas de todo el evento, con el número de la sala", await page.$$eval(".pi-numero", (l) => l.map((x) => x.dataset.numero)), ["1", "2", "3", "4", "5"]);
  igual("con la categoría de cada mesa", [await page.textContent('[data-numero="2"] .pi-numero-cat'), await page.textContent('[data-numero="5"] .pi-numero-cat')], ["U12", "U16"]);
  igual("y el nombre del evento arriba", await page.textContent(".pi-numero-titulo"), "PRUEBA EVENTO 2026");
  ok(/^data:image\/jpeg/.test(await page.$eval(".pi-numero-logo", (i) => i.getAttribute("src"))), "arriba el logo de la organización");
  igual("y abajo, siempre, el de Ajedrez Integral", await page.$$eval(".pi-numero-ai", (l) => l.map((i) => i.getAttribute("src"))), Array(5).fill("img/marca-agua-ajedrez-integral.png"));
  ok(await page.$$eval(".pi-numero img", (l) => l.every((i) => i.complete && i.naturalWidth > 0)), "las imágenes ya cargaron cuando se abre la impresión");
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));

  // Desde «Las mesas de la sala».
  await page.click('[data-ficha="archivos"]');
  await page.waitForSelector("#pi-sala-numeros");
  await page.click("#pi-sala-numeros");
  await page.waitForSelector(dialogo);
  igual("el color de la categoría queda guardado", await page.inputValue("#pi-numeros-color-cat"), "#7f1d1d");
  await imprimirCon(page, 4, { categoria: false });
  igual("también desde «Las mesas de la sala», y la categoría se puede quitar", [await page.$$eval(".pi-numero", (l) => l.length), await page.$$eval(".pi-numero-cat", (l) => l.map((x) => x.textContent).join(""))], [5, ""]);
  ok(!errores.length, "sin errores en la página", errores.join(" | "));
  await ctx.close();
}

// Que cada número (con «MESA» al lado, si va al lado) quepa en su cartel sin
// pisar la franja de arriba ni el pie: se mide el renglón del número contra
// la caja del medio, en todos los carteles de la impresión.
async function todosCaben(page) {
  await page.setViewportSize({ width: 771, height: 1000 });
  await page.emulateMedia({ media: "print" });
  const r = await page.evaluate(() => [...document.querySelectorAll(".pi-numero")].map((c) => {
    const caja = c.getBoundingClientRect();
    const cab = c.querySelector(".pi-numero-cab").getBoundingClientRect();
    const pie = c.querySelector(".pi-numero-pie").getBoundingClientRect();
    const n = c.querySelector(".pi-numero-n").getBoundingClientRect();
    const m = c.querySelector(".pi-numero-mesa").getBoundingClientRect();
    const t = 1;
    const dentro = (x) => x.top >= cab.bottom - t && x.bottom <= pie.top + t && x.left >= caja.left - t && x.right <= caja.right + t;
    return { numero: c.dataset.numero, cabe: dentro(n) && dentro(m) && (m.right <= n.left + t || m.bottom <= n.top + t), tam: parseFloat(getComputedStyle(c.querySelector(".pi-numero-n")).fontSize) };
  }));
  await page.emulateMedia({ media: "screen" });
  await page.setViewportSize({ width: 1280, height: 1000 });
  return r;
}

async function pruebaTamano(browser) {
  console.log("\n=== El tamaño del número ===");
  // 23 jugadores: mesas 1 a 12, para probar con dos cifras.
  const a = T.nuevo({ nombre: "PRUEBA TAMAÑO", rondasTotales: 5, jugadores: Array.from({ length: 23 }, (_, i) => persona(i + 1)) });
  const { ctx, page, errores } = await P.abrirPagina(browser, BASE, "", sembrar([["ta", a]], "ta"));
  await contarImpresiones(page);
  await page.click('[data-ficha="rondas"]');
  await page.click("#pi-numeros-mesa-antes");
  await page.waitForSelector(dialogo);
  igual("cuatro tamaños, el de siempre de entrada", [await page.inputValue("#pi-numeros-tamano"), await page.$$eval("#pi-numeros-tamano option", (l) => l.map((x) => x.textContent))],
    ["1", ["Pequeño", "Mediano", "Grande (el de siempre)", "Muy grande"]]);
  const antes = await page.$eval(".pi-numeros-muestra-n", (n) => parseFloat(getComputedStyle(n).fontSize));
  await page.selectOption("#pi-numeros-tamano", "0.7");
  ok(await page.$eval(".pi-numeros-muestra-n", (n) => parseFloat(getComputedStyle(n).fontSize)) < antes, "la muestra se achica con «Pequeño»");
  await page.click("#pi-numeros-dialogo button:has-text('Cancelar')");

  const tam = {};
  for (const t of ["0.7", "1", "1.15"]) {
    await page.click("#pi-numeros-mesa-antes");
    await imprimirCon(page, 6, { tamano: t, letra: "merriweather" });
    tam[t] = (await todosCaben(page))[0].tam;
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  }
  ok(tam["0.7"] < tam["1"] && tam["1"] < tam["1.15"] && Math.abs(tam["0.7"] / tam["1"] - 0.7) < 0.02, "el número cambia de tamaño: " + ["0.7", "1", "1.15"].map((t) => Math.round(tam[t]) + " px").join(" · "));
  // El más grande, con la letra más ancha y dos cifras, en cada cantidad por hoja.
  const malos = [];
  for (const letra of ["merriweather", "inter", "atkinson", "cinzel", "quicksand", "comic"]) {
    for (const porHoja of [1, 2, 4, 6, 8, 10, 12]) {
      await page.click("#pi-numeros-mesa-antes");
      await imprimirCon(page, porHoja, { tamano: "1.15", letra });
      await page.evaluate((f) => document.fonts.load("700 100px " + f, "0123456789"), letra === "comic" ? "'Comic Neue'" : letra === "atkinson" ? "'Atkinson Hyperlegible'" : letra[0].toUpperCase() + letra.slice(1));
      for (const x of await todosCaben(page)) if (!x.cabe) malos.push(letra + " · " + porHoja + " por hoja · mesa " + x.numero);
      await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    }
  }
  ok(!malos.length, "«Muy grande» cabe siempre: las seis letras, de 1 a 12 por hoja, con dos cifras, sin pisar la franja ni el pie", malos.slice(0, 8).join(" | "));
  await page.click("#pi-numeros-mesa-antes");
  igual("y el tamaño queda guardado", await page.inputValue("#pi-numeros-tamano"), "1.15");

  // El color del fondo.
  const fondos = await page.$$eval("#pi-numeros-fondo option", (l) => l.map((x) => x.value));
  igual("el fondo: blanco de entrada, y siete para elegir", [await page.inputValue("#pi-numeros-fondo"), fondos.length], ["#ffffff", 7]);
  const colores = await page.$$eval("#pi-numeros-color option", (l) => l.map((x) => x.value));
  let peor = { r: 99 };
  for (const f of fondos) for (const c of colores) { const r = contraste(c, f); if (r < peor.r) peor = { r, c, f }; }
  ok(peor.r >= 4.5, "cada color (del número y de la franja, que tiñe «MESA» y la categoría) pasa AA sobre cada fondo: el peor, " + peor.c + " sobre " + peor.f + ", " + peor.r.toFixed(2));
  await page.selectOption("#pi-numeros-fondo", "#fef9c3");
  igual("la muestra toma el fondo", await page.$eval("#pi-numeros-muestra", (n) => getComputedStyle(n).backgroundColor), "rgb(254, 249, 195)");
  await page.click("#pi-numeros-dialogo button:has-text('Cancelar')");
  await page.click("#pi-numeros-mesa-antes");
  await imprimirCon(page, 8, { fondo: "#eef6fd", tamano: "1" });
  igual("y cada cartel también", [...new Set(await page.$$eval(".pi-numero", (l) => l.map((x) => getComputedStyle(x).backgroundColor)))], ["rgb(238, 246, 253)"]);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await page.click("#pi-numeros-mesa-antes");
  igual("y queda guardado", await page.inputValue("#pi-numeros-fondo"), "#eef6fd");
  await page.click("#pi-numeros-dialogo button:has-text('Cancelar')");
  ok(!errores.length, "sin errores en la página", errores.join(" | "));
  await ctx.close();
}

async function pruebaLogoDelTorneo(browser) {
  console.log("\n=== El logo de cada torneo ===");
  const EV = { id: "ev2", nombre: "PRUEBA EVENTO LOGOS" };
  const a = T.nuevo({ nombre: "PRUEBA EVENTO LOGOS — U12", grupo: "U12", rondasTotales: 5, jugadores: [1, 2, 3, 4].map(persona) });
  const b = T.nuevo({ nombre: "PRUEBA EVENTO LOGOS — U16", grupo: "U16", rondasTotales: 5, mesaInicial: 3, jugadores: [7, 8].map(persona) });
  [a, b].forEach((t, i) => Object.assign(t, { evento: EV, ordenEnEvento: i }));
  const orgLogo = "data:image/jpeg;base64," + fs.readFileSync(path.join(RAIZ, "img/adapz/ccdr-pz.jpg")).toString("base64");
  const org = JSON.stringify({ id: "22222222-2222-4222-8222-222222222222", clave: "k", nombre: "PRUEBA ORG", logo: orgLogo });
  const { ctx, page, errores } = await P.abrirPagina(browser, BASE, "", sembrar([["ta", a], ["tb", b]], "ta", { pareo_organizador_v1: org }));
  await contarImpresiones(page);
  await page.click('[data-ficha="torneo"]');
  await page.waitForSelector("#pi-logo-torneo-archivo");
  ok(await P.vis(page, "#pi-logo-torneo-archivo") && !(await P.vis(page, "#pi-logo-torneo-vista")), "la ficha Torneo tiene «Logo del torneo», sin logo todavía");
  await page.setInputFiles("#pi-logo-torneo-archivo", path.join(RAIZ, "img/adapz/logo.jpg"));
  await page.waitForSelector("#pi-logo-torneo-vista:not([hidden])");
  igual("al subirlo lo dice", await page.textContent("#pi-logo-torneo-estado"), "Logo guardado.");
  const tras = await P.esperarGuardado(page, (l) => l.some((x) => x.idLista === "ta" && x.logo));
  const guardadoA = tras.find((x) => x.idLista === "ta");
  ok(/^data:image\/(webp|png);base64,/.test(guardadoA.logo) && guardadoA.logo.length <= 190000, "queda guardado con el torneo, achicado (" + guardadoA.logo.length + " caracteres)");
  ok(!tras.find((x) => x.idLista === "tb").logo, "y el otro torneo del evento no lo toma solo");

  await page.click('[data-ficha="rondas"]');
  await page.click("#pi-numeros-mesa-antes");
  await page.waitForSelector(dialogo);
  igual("la ventana dice que va el de cada torneo y, el que no tiene, el de la organización", await page.textContent("#pi-numeros-logo"), "Arriba va el logo de cada torneo; el que no tiene, lleva el de tu organización.");
  await imprimirCon(page, 4);
  const src = await page.$$eval(".pi-numero", (l) => l.map((x) => [x.dataset.numero, x.querySelector(".pi-numero-logo").getAttribute("src").slice(0, 40), !!x.querySelector(".pi-numero-ai")]));
  igual("U12 (mesas 1-2) con el logo del torneo, U16 (mesa 3) con el de la organización; el de Ajedrez Integral abajo en todas",
    src.map(([n, s, ai]) => [n, s === guardadoA.logo.slice(0, 40) ? "torneo" : s === orgLogo.slice(0, 40) ? "org" : s, ai]), [["1", "torneo", true], ["2", "torneo", true], ["3", "org", true]]);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));

  await page.click('[data-ficha="torneo"]');
  await page.click("#pi-logo-torneo-todos");
  igual("«Usar en todos los torneos del evento» lo copia", await page.textContent("#pi-logo-torneo-estado"), "Listo: todos los torneos del evento llevan este logo.");
  const copiado = await P.esperarGuardado(page, (l) => l.every((x) => x.logo));
  ok(copiado.find((x) => x.idLista === "tb").logo === guardadoA.logo, "y el otro torneo queda con el mismo");
  await page.click('[data-ficha="rondas"]');
  await page.click("#pi-numeros-mesa-antes");
  await page.waitForSelector(dialogo);
  igual("con logo en todos, la ventana lo dice", await page.textContent("#pi-numeros-logo"), "Arriba va el logo de cada torneo.");
  await page.click("#pi-numeros-dialogo button:has-text('Cancelar')");

  await page.click('[data-ficha="torneo"]');
  await page.click("#pi-logo-torneo-quitar");
  await P.esperarGuardado(page, (l) => !l.find((x) => x.idLista === "ta").logo);
  ok(!(await P.vis(page, "#pi-logo-torneo-vista")), "«Quitar el logo» lo saca del torneo");
  ok(!errores.length, "sin errores en la página", errores.join(" | "));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    await pruebaTorneoSolo(browser);
    await pruebaEvento(browser);
    await pruebaLogoDelTorneo(browser);
    await pruebaTamano(browser);
  } catch (e) {
    mal("la prueba se cayó", e && e.stack);
  }
  await browser.close();
  if (fallos) { console.log("\n✗ " + fallos + " comprobación(es) fallaron"); process.exit(1); }
  console.log("\n✓ Todo bien");
})();

/*! rev bfb5bbb0d2d82f9f */
