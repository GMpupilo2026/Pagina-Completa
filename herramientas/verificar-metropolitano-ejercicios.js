/* «Ejercicios de la ronda» en la página del Metropolitano 2026
 * (js/metropolitano-ejercicios.js y js/ejercicios-ronda.js), con los de prueba
 * (herramientas/datos/metropolitano-ejercicios-prueba.json: posiciones de
 * partidas de verdad, con los apellidos cambiados).
 *
 * Lo que se rompe acá no da error: la ficha se queda en «Muy pronto» con los
 * ejercicios ya publicados, o un texto sale en español en la página en inglés.
 * Los datos y el buscador los prueba verificar-metropolitano-ejercicios-datos.js,
 * y resolver en detalle, verificar-centroamericano-ejercicios.js: es la misma
 * ventana.
 *
 *   python3 -m http.server 8777     (desde la raíz del sitio)
 *   node herramientas/verificar-metropolitano-ejercicios.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const RAIZ = path.join(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || "http://localhost:8777";
const { Chess } = require(path.join(RAIZ, "js/vendor/chess.js"));
const PRUEBA = JSON.parse(fs.readFileSync(path.join(__dirname, "datos/metropolitano-ejercicios-prueba.json"), "utf8"));

let fallos = 0;
function ok(nombre, cond, detalle) {
  if (cond) console.log("  ✓ " + nombre);
  else { fallos++; console.log("  ✗ " + nombre + (detalle ? " — " + String(detalle).slice(0, 700) : "")); }
}

// El contraste de un texto contra el primer fondo que no es transparente.
const CONTRASTE = (sel) => {
  const n = (c) => (c.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const mezcla = (a, b) => a.slice(0, 3).map((v, i) => v * (a[3] == null ? 1 : a[3]) + b[i] * (1 - (a[3] == null ? 1 : a[3])));
  const e = document.querySelector(sel);
  const capas = [];
  for (let x = e; x; x = x.parentElement) { const c = n(getComputedStyle(x).backgroundColor); if (c[3] === 0) continue; capas.push(c); if (c[3] == null || c[3] === 1) break; }
  let fondo = [255, 255, 255];
  capas.reverse().forEach((c) => { fondo = mezcla(c, fondo); });
  const [a, b] = [lum(n(getComputedStyle(e).color)), lum(fondo)].sort((p, q) => q - p);
  return Math.round(((a + 0.05) / (b + 0.05)) * 10) / 10;
};

(async () => {
  const nav = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined });
  try {
    const abrirPagina = async (datos, extra, tema) => {
      const ctx = await nav.newContext({ viewport: { width: 430, height: 1000 }, serviceWorkers: "block", colorScheme: tema || "light" });
      const p = await ctx.newPage();
      p.errores = [];
      p.on("pageerror", (e) => p.errores.push(e.message));
      await p.route(/supabase\.co|lichess\.org|chess-results/, (r) => r.abort());
      await p.route(/data\/metropolitano-ejercicios\.json/, (r) => (datos ? r.fulfill({ contentType: "application/json", body: JSON.stringify(datos) }) : r.abort()));
      await p.goto(BASE + "/metropolitano-2026.html" + (extra || ""), { waitUntil: "load" });
      await p.waitForFunction(() => window.MetroEjercicios);
      await p.waitForTimeout(300);
      return p;
    };
    const afuera = (p) => p.evaluate(() => {
      const f = document.querySelector("#ficha-ejercicios .metro-ficha"), h = document.getElementById("hoy-ejercicios");
      return { tag: f.tagName, href: f.getAttribute("href"), texto: f.textContent, hoy: h.checkVisibility() ? h.textContent : "" };
    });

    console.log("1. Antes del primer ejercicio");
    for (const [que, datos] of [["sin ninguno", { rondas: {} }], ["si el archivo no llega", null]]) {
      const p = await abrirPagina(datos);
      const a = await afuera(p);
      ok(que + ", la ficha sigue con su candado y «Hoy» no dice nada", a.tag === "DIV" && /Muy pronto/.test(a.texto) && !a.hoy && !p.errores.length, JSON.stringify(a) + p.errores.join());
      await p.context().close();
    }

    console.log("2. Con ejercicios");
    const p = await abrirPagina(PRUEBA);
    const a = await afuera(p);
    ok("la ficha se enciende sola, sin candado, y «Hoy en el torneo» lo avisa", a.tag === "A" && a.href === "#ejercicios" && /Resolver los de la ronda 3/.test(a.texto) && !/pronto|🔒/i.test(a.texto) && /Ya están los ejercicios de la ronda 3/.test(a.hoy), JSON.stringify(a));
    await p.focus("#ficha-ejercicios a");
    await p.keyboard.press("Enter");
    await p.waitForSelector("#ejercicios[open] [data-ejercicio]", { timeout: 5000 }).catch(() => {});
    const l = await p.evaluate(() => ({ n: document.querySelectorAll("#ejercicios [data-ejercicio]").length, casillas: document.querySelectorAll("#ejercicios [data-ejercicio] .cine-sq").length,
      rondas: [...document.querySelectorAll("#ejercicios [data-ejercicios-ronda]")].map((b) => b.textContent + ":" + b.getAttribute("aria-pressed")).join(), texto: document.getElementById("ejercicios-contenido").innerText,
      ancho: document.getElementById("ejercicios").scrollWidth <= document.getElementById("ejercicios").clientWidth }));
    const total = PRUEBA.rondas["3"].length;
    ok("con el teclado se abre en la última ronda: un botón por ronda y una tarjeta con su tablero y su categoría", l.n === total && l.casillas === 64 * total && l.rondas === "Ronda 1:false,Ronda 3:true" && ["Metropolitano A", "Metropolitano B", "Metropolitano U14"].every((c) => l.texto.includes(c)), JSON.stringify(l));
    ok("entra en un celular sin correrse de lado, y no dice ningún nombre", l.ancho && !PRUEBA.rondas["3"].some((e) => e.logro && l.texto.includes(e.logro)));

    // Resolver uno de una sola jugada, escribiéndola.
    const i = PRUEBA.rondas["3"].findIndex((e) => e.solucion.length === 1 && e.logro);
    const e = PRUEBA.rondas["3"][i], g = new Chess(e.fen);
    const san = g.move({ from: e.solucion[0].slice(0, 2), to: e.solucion[0].slice(2, 4), promotion: e.solucion[0][4] }).san;
    const es = san.replace(/[KQRBN]/g, (x) => ({ K: "R", Q: "D", R: "T", B: "A", N: "C" })[x]);
    await p.click('#ejercicios [data-ejercicio="' + i + '"]');
    const abierto = await p.evaluate(() => { const c = [...document.querySelectorAll(".cac-ejercicio-tablero [data-square]")].map((x) => x.getBoundingClientRect()).flatMap((r) => [r.width, r.height]);
      return { n: c.length / 2, min: Math.min(...c), max: Math.max(...c), foco: document.activeElement.className, donde: document.querySelector(".cac-ejercicio").innerText }; });
    ok("el ejercicio: 64 casillas iguales, el foco en la pregunta y en qué categoría pasó", abierto.n === 64 && abierto.min > 20 && abierto.max - abierto.min < 1.5 && /pregunta/.test(abierto.foco) && /Pasó en la ronda 3 del Metropolitano/.test(abierto.donde), JSON.stringify(abierto));
    await p.fill("#ejercicio-jugada", "zz9"); await p.press("#ejercicio-jugada", "Enter"); await p.waitForTimeout(100);
    const cara = await p.$eval("[data-aviso]", (x) => x.textContent + "|" + getComputedStyle(x, "::before").backgroundImage);
    ok("lo que no se entiende se dice, con la cara del profe Oscar al lado", /^No entendí/.test(cara) && /casi\.webp/.test(cara), cara);
    await p.fill("#ejercicio-jugada", es); await p.press("#ejercicio-jugada", "Enter");
    await p.waitForSelector("[data-resultado]", { timeout: 3000 }).catch(() => {});
    const r = await p.evaluate(() => { const x = document.querySelector("[data-resultado]"); return { r: x && x.dataset.resultado, texto: x ? x.innerText : "", foco: document.activeElement.textContent }; });
    ok("resuelto: qué gana y el apellido de quien la encontró en la partida", r.r === "bien" && r.texto.includes("En la partida la encontró " + e.logro + "."), JSON.stringify(r));
    await p.click("[data-volver]");
    ok("al volver, cuenta el resuelto, y queda en este aparato", /resolviste 1 de/.test(await p.$eval("#ejercicios-contenido", (x) => x.innerText)) && (await p.evaluate(() => JSON.parse(localStorage.getItem("metro_ejercicios_resueltos")).length)) === 1);
    await p.click("#ejercicios [data-cerrar]");
    ok("«Cerrar» la cierra", !(await p.evaluate(() => document.getElementById("ejercicios").open)));
    ok("sin errores en la página", !p.errores.length, p.errores.join(" | "));
    await p.context().close();

    console.log("3. En inglés y en francés, y con la dirección directa");
    for (const [lang, ficha, hoy, pregunta, titulo] of [["en", /Round puzzles.*only one winning move.*Solve round 3/, /The puzzles of round 3/, /to move\. How do you/, "Round puzzles"], ["fr", /Exercices de la ronde.*un seul coup gagnant.*Résoudre ceux de la ronde 3/, /Les exercices de la ronde 3/, /jouent\. Comment/, "Exercices de la ronde"]]) {
      const q = await abrirPagina(PRUEBA, "?lang=" + lang + "#ejercicios");
      await q.waitForSelector("#ejercicios[open] [data-ejercicio]", { timeout: 5000 }).catch(() => {});
      const b = await afuera(q);
      await q.click('#ejercicios [data-ejercicio="0"]');
      const t = await q.evaluate(() => document.getElementById("ejercicios-titulo").textContent.replace("🧩", "").trim() + "|" + document.querySelector(".cac-ejercicio-pregunta").textContent);
      ok(lang + ": la ficha, el aviso, la ventana y el ejercicio", ficha.test(b.texto) && hoy.test(b.hoy) && t.startsWith(titulo + "|") && pregunta.test(t), JSON.stringify(b) + t);
      await q.context().close();
    }

    console.log("4. El contraste, en claro y en oscuro");
    for (const tema of ["light", "dark"]) {
      const q = await abrirPagina(PRUEBA, "#ejercicios", tema);
      await q.waitForSelector("#ejercicios[open] [data-ejercicio]");
      const m = {};
      for (const s of ['[data-ejercicios-ronda][aria-pressed="true"]', '[data-ejercicios-ronda][aria-pressed="false"]', ".cac-ejercicio-nombre", ".cac-ejercicio-dato"]) m[s] = await q.evaluate(CONTRASTE, "#ejercicios " + s);
      await q.click('#ejercicios [data-ejercicio="0"]');
      await q.fill("#ejercicio-jugada", "zz9"); await q.press("#ejercicio-jugada", "Enter");
      for (const s of ["[data-aviso]", "[data-pista]", "#ejercicio-jugada", ".cac-ejercicio-pregunta"]) m[s] = await q.evaluate(CONTRASTE, "#ejercicios " + s);
      await q.click("[data-solucion]");
      for (const s of ["[data-resultado]", "[data-siguiente]"]) m[s] = await q.evaluate(CONTRASTE, "#ejercicios " + s);
      await q.hover("[data-siguiente]");
      m["siguiente con el mouse encima"] = await q.evaluate(CONTRASTE, "#ejercicios [data-siguiente]");
      ok((tema === "dark" ? "oscuro" : "claro") + ": todo a 4,5:1 o más", Object.values(m).every((v) => v >= 4.5), JSON.stringify(m));
      await q.context().close();
    }
  } finally {
    await nav.close();
  }
  console.log(fallos ? "\n✗ " + fallos + " fallo(s)" : "\nTodo bien.");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
