#!/usr/bin/env node
/* Las partidas en vivo del Metropolitano 2026, en el visor del sitio y no en
 * la página de Lichess (metropolitano-2026.html, js/metropolitano-partidas.js,
 * js/centroamericano-partidas.js, css/metropolitano-partidas.css). Ver «Las
 * partidas del Metropolitano, en su propio visor» en
 * docs/decisiones/juegos-y-torneos.md.
 *
 *   npx --yes http-server -p 8777 . &   node herramientas/verificar-metropolitano-partidas.js
 *
 * Con una ronda de verdad de Lichess guardada (herramientas/datos/lichess-prueba/,
 * con los nombres cambiados). Con CAPTURAS=<carpeta> deja las pantallas ahí.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const BASE = process.env.BASE_URL || "http://localhost:8777";
const DATOS = path.join(__dirname, "datos", "lichess-prueba");
const TORNEO = JSON.parse(fs.readFileSync(path.join(DATOS, "torneo.json"), "utf8"));
const RONDA = JSON.parse(fs.readFileSync(path.join(DATOS, "ronda.json"), "utf8"));
const PGN = fs.readFileSync(path.join(DATOS, "ronda.pgn"), "utf8");

let fallos = 0;
function ok(nombre, cond, detalle) {
  if (cond) console.log("  ✓ " + nombre);
  else { fallos++; console.log("  ✗ " + nombre + (detalle !== undefined ? " — " + (typeof detalle === "string" ? detalle : JSON.stringify(detalle)) : "")); }
}

const TOURS = { AAAAaaaa: ["A", 1559854, "rondaAAA"], BBBBbbbb: ["B", 1559860, "rondaBBB"] };
const salas = [{ clave: "metropolitano-2026", tipo: "enlaces", enlaces: [], pizarras: [] }].concat(Object.entries(TOURS).map(([id, [c, tnr]]) => ({
  clave: "international-tournament-" + c, nombre: "XLVII Metropolitano International Tournament " + c + " 2026", tipo: "lichess", lichess_id: id, visible: true,
  enlaces: [{ url: "https://lichess.org/broadcast/xlvii-metropolitano-" + c + "/" + id, texto: "Verlo directo en Lichess" }],
  pizarras: [{ url: "https://chess-results.com/tnr" + tnr + ".aspx?lan=2", titulo: "Clasificación" }] })));

(async () => {
  const navegador = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const abrir = async (opciones) => {
    const ctx = await navegador.newContext(Object.assign({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" }, opciones));
    const p = await ctx.newPage();
    const errores = [], marcos = [];
    p.on("pageerror", (e) => errores.push(e.message));
    p.on("framenavigated", (f) => { if (/lichess/.test(f.url())) marcos.push(f.url()); });
    await p.clock.setFixedTime(new Date("2026-12-27T10:30:00-06:00"));
    await p.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (u.origin === new URL(BASE).origin) return /metropolitano-ejercicios\.json$/.test(u.pathname) ? r.fulfill({ json: { rondas: {} } }) : r.continue();
      if (/salas_torneo/.test(u.pathname)) return r.fulfill({ json: salas });
      if (u.hostname !== "lichess.org") return r.fulfill({ json: [] });
      let m = u.pathname.match(/^\/api\/broadcast\/(\w{8})$/);
      if (m && TOURS[m[1]]) {
        const [c, , ronda] = TOURS[m[1]];
        return r.fulfill({ json: Object.assign({}, TORNEO, { group: undefined, tour: Object.assign({}, TORNEO.tour, { id: m[1], name: "XLVII Metropolitano International Tournament " + c + " 2026" }),
          rounds: [{ id: ronda, name: "Ronda 1", ongoing: true, url: "https://lichess.org/x" }], defaultRoundId: ronda }) });
      }
      m = u.pathname.match(/^\/api\/broadcast\/-\/-\/(\w{8})$/);
      if (m) return r.fulfill({ json: RONDA });
      if (/\.pgn$/.test(u.pathname)) return r.fulfill({ contentType: "application/x-chess-pgn", body: PGN });
      return r.fulfill({ status: 404, json: {} });
    });
    await p.goto(BASE + "/metropolitano-2026.html");
    await p.waitForSelector("#ficha-partidas a");
    return { ctx, p, errores, marcos };
  };
  const foto = async (p, nombre) => { if (process.env.CAPTURAS) await p.screenshot({ path: path.join(process.env.CAPTURAS, "metro-" + nombre + ".png") }); };

  console.log("1. La lista");
  const { ctx, p, errores, marcos } = await abrir();
  ok("la ficha abre la ventana de la página, no Lichess", await p.getAttribute("#ficha-partidas a", "href") === "#partidas" && !/lichess/i.test(await p.textContent("#ficha-partidas")));
  await p.click("#ficha-partidas a");
  await p.waitForSelector("#partidas[open] .cac-partida");
  const n = RONDA.games.length;
  ok("salen las mesas de los dos torneos", await p.locator("#partidas .cac-partida").count() === 2 * n, await p.locator("#partidas .cac-partida").count());
  ok("cada una con el nombre de su torneo y su mesa", /^Metropolitano A · Ronda 1 · Mesa 1$/.test(await p.textContent("#partidas .cac-partida-cabeza")), await p.textContent("#partidas .cac-partida-cabeza"));
  ok("los torneos, en botones, con «Todas» puesta", JSON.stringify(await p.$$eval("[data-categorias] button", (l) => l.map((b) => [b.textContent, b.getAttribute("aria-pressed")]))) ===
    JSON.stringify([["Todas", "true"], ["Metropolitano A", "false"], ["Metropolitano B", "false"]]));
  ok("y el selector de categoría no se repite", !(await p.isVisible("[data-filtro='categoria']")));
  const medidas = await p.$eval("#partidas .cac-partida", (c) => { const t = c.querySelector(".cine-tablero").getBoundingClientRect(), j = [...c.querySelectorAll(".cac-partida-jugador")].map((x) => x.getBoundingClientRect()); return { ancho: t.width, tarjeta: c.getBoundingClientRect().width, negrasArriba: j[0].bottom <= t.top, blancasAbajo: j[1].top >= t.bottom, piezas: c.querySelectorAll(".cine-sq > span").length }; });
  ok("el tablero va grande, con las negras arriba y las blancas abajo", medidas.ancho > medidas.tarjeta * 0.8 && medidas.negrasArriba && medidas.blancasAbajo && medidas.piezas > 2, medidas);
  await p.waitForSelector("[data-momentos] .cac-momento");
  ok("los tableros van primero, y «Lo mejor de la ronda» después", await p.evaluate(() => !!(document.querySelector("[data-partidas]").compareDocumentPosition(document.querySelector("[data-momentos]")) & 4)));
  await foto(p, "lista");
  await p.click("[data-categorias] button >> nth=2");
  ok("al tocar el B quedan solo las del B", (await p.$$eval("#partidas .cac-partida-cabeza", (l) => l.map((x) => x.textContent))).every((x) => /^Metropolitano B/.test(x)) && await p.locator("#partidas .cac-partida").count() === n);

  console.log("2. Una partida");
  await p.click("#partidas .cac-partida-abrir");
  await p.waitForSelector("#partidas .cac-visor-jugada");
  ok("se abre encima, con su tablero y sus jugadas en español", await p.isVisible("#partidas [data-tablero]") && await p.locator("#partidas .cac-visor-jugada").count() > 10);
  await p.click("[data-nav='primera']"); await p.click("[data-nav='siguiente']");
  await p.waitForFunction(() => /Evaluaci/.test(document.querySelector("#partidas [data-eval]").textContent));
  ok("la evaluación, sin nombrar a Lichess", /Evaluación de la computadora/.test(await p.textContent("#partidas [data-eval]")), await p.textContent("#partidas [data-eval]"));
  await foto(p, "partida");
  ok("nada de la ventana nombra a Lichess ni lleva allá", await p.$eval("#partidas", (d) => !/lichess/i.test(d.innerText) && ![...d.querySelectorAll("a[href]")].some((a) => /lichess/i.test(a.href)) && !d.querySelector("iframe")));
  await p.click("[data-volver]");
  await p.waitForSelector("#partidas .cac-partida");
  ok("al volver sigue en el B", await p.getAttribute("[data-categorias] button >> nth=2", "aria-pressed") === "true");
  await p.click("#partidas [data-cerrar]");
  ok("«Cerrar» la cierra", !(await p.$eval("#partidas", (d) => d.open)));
  for (const [i, ficha, lista] of [["en", /Watch the games/, /Board 1/], ["fr", /Voir les parties/, /Échiquier 1/]]) {
    await p.click("#metro-idioma"); await p.click("#metro-idiomas [data-idioma='" + i + "']");
    await p.click("#ficha-partidas a");
    await p.waitForSelector("#partidas .cac-partida");
    ok("en " + (i === "en" ? "inglés" : "francés"), ficha.test(await p.textContent("#ficha-partidas")) && lista.test(await p.textContent("#partidas .cac-partida-cabeza")), await p.textContent("#partidas .cac-partida-cabeza"));
    await p.click("#partidas [data-cerrar]");
  }
  ok("ningún marco de Lichess", marcos.length === 0, marcos);
  ok("sin errores", errores.length === 0, errores);
  await ctx.close();

  console.log("3. En el celular y en modo oscuro");
  const c = await abrir({ viewport: { width: 390, height: 844 }, colorScheme: "dark" });
  await c.p.click("#ficha-partidas a");
  await c.p.waitForSelector("#partidas .cac-partida");
  await c.p.waitForTimeout(500);
  ok("no se sale de ancho", await c.p.$eval("#partidas", (d) => d.scrollWidth <= d.clientWidth + 1 && d.getBoundingClientRect().right <= innerWidth));
  await foto(c.p, "celular");
  await c.p.$eval("#partidas .cac-partida-abrir", (b) => b.click());
  await c.p.waitForSelector("#partidas .cac-visor-jugada");
  await foto(c.p, "celular-partida");
  ok("ni con la partida abierta", await c.p.$eval("#partidas", (d) => d.scrollWidth <= d.clientWidth + 1));
  ok("sin errores", c.errores.length === 0, c.errores);
  await navegador.close();
  console.log(fallos ? "\n✗ " + fallos + " fallas" : "\n✓ Todo en orden");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
