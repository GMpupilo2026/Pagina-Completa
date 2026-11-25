/* La parte «Casos reales» del Aula de Arbitraje (aula-arbitraje.html#reales),
 * en el navegador, con la licencia destapada como en
 * verificar-aula-arbitraje-pagina.js (el candado lo prueba
 * verificar-candado-herramienta.js).
 *
 * Lo que comprueba:
 *   - la pestaña «Casos reales» lista todos los casos del banco, cada uno con
 *     su enlace #real-<id>, y queda marcada como la parte actual;
 *   - abrir un caso NO le pide nada a YouTube: el video se carga solo al pulsar
 *     «Ver el video», y entonces desde youtube-nocookie.com;
 *   - las tres preguntas salen de una en una; al contestar se marca la correcta
 *     (✓) y la elegida mal (✗), se explica y se cita la fuente; el desenlace
 *     aparece al final, con sus fuentes y el enlace al siguiente caso;
 *   - lo hecho queda en el aparato y la lista lo muestra;
 *   - el contraste de los enlaces nuevos, en claro y en oscuro (WCAG AA);
 *   - a 390 px no se desplaza a lo ancho, y no hay errores en la página.
 *
 * Ver «Los casos reales, con video» en docs/decisiones/juegos-y-torneos.md.
 *
 *     node herramientas/verificar-todo.js aula-casos-reales-pagina          */
"use strict";
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const BASE = process.env.BASE_URL || "http://localhost:8777";
const ctxBanco = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js/aula-arbitraje/casos-reales.js"), "utf8"), ctxBanco);
const CASOS = ctxBanco.window.AULA_CASOS_REALES;

let fallos = 0;
function igual(nombre, hallado, esperado) {
  const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
  if (a === b) console.log("  ✓ " + nombre);
  else { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos++; }
}

async function abrir(ctx, hash, oscuro, errores) {
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errores.push(e.message));
  await p.addInitScript((o) => { try { localStorage.setItem("theme", o ? "dark" : "light"); } catch (e) { /* nada */ } }, !!oscuro);
  await p.goto(BASE + "/aula-arbitraje.html" + hash, { waitUntil: "load" });
  await p.evaluate(() => window.CandadoHerramienta.liberar());
  await p.waitForFunction(() => document.getElementById("aula-vista").checkVisibility());
  return p;
}

/* El contraste de un elemento contra el fondo que de verdad tiene detrás. */
function contraste(p, sel) {
  return p.$eval(sel, (el) => {
    const rgb = (s) => s.match(/[\d.]+/g).map(Number);
    const lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    let n = el; const capas = [];
    while (n) { const c = rgb(getComputedStyle(n).backgroundColor); if (c.length < 4 || c[3] > 0) capas.push(c); if (c.length < 4 || c[3] === 1) break; n = n.parentElement; }
    let base = [255, 255, 255];
    for (let i = capas.length - 1; i >= 0; i--) { const c = capas[i], a = c.length < 4 ? 1 : c[3]; base = base.map((v, k) => v * (1 - a) + c[k] * a); }
    const t = lum(rgb(getComputedStyle(el).color)), f = lum(base);
    return (Math.max(t, f) + 0.05) / (Math.min(t, f) + 0.05);
  });
}

(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1280, height: 900 } });
  const aYoutube = [];
  await ctx.route(/youtube/, (r) => { aYoutube.push(r.request().url()); r.fulfill({ contentType: "text/html", body: "<p>video</p>" }); });
  await ctx.route(/sentry|googletagmanager|cloudflareinsights/, (r) => r.abort());
  const errores = [];

  console.log("\n=== La lista de casos reales ===");
  const p = await abrir(ctx, "#reales", false, errores);
  await p.waitForSelector("[data-real]");
  igual("lista todos los casos del banco, con su enlace",
    await p.$$eval("[data-real] a.aula-btn", (l) => l.map((a) => a.getAttribute("href"))),
    CASOS.map((c) => "#real-" + c.id));
  igual("la pestaña «Casos reales» es la actual",
    await p.$$eval('[data-aula-tab][aria-current="page"]', (l) => l.map((a) => a.textContent)), ["Casos reales"]);

  const c = CASOS.find((x) => x.video) || CASOS[0];
  console.log("\n=== Un caso: " + c.id + " ===");
  await p.click('[data-real="' + c.id + '"] a.aula-btn');
  await p.waitForSelector('[data-paso="0"]');
  igual("el título", await p.textContent("#aula-vista h2"), c.titulo);
  igual("los hechos, párrafo por párrafo", await p.$$eval("[data-hechos] p", (l) => l.map((x) => x.textContent)), c.hechos);
  igual("una sola pregunta a la vista", await p.$$eval("[data-paso]", (l) => l.length), 1);
  igual("el desenlace todavía no", await p.$eval("[data-desenlace]", (n) => n.checkVisibility()), false);
  if (c.video) {
    igual("abrir el caso no le pidió nada a YouTube", aYoutube.length, 0);
    await p.click("#aula-video-btn");
    await p.waitForSelector("[data-video] iframe");
    igual("al pulsar, el video viene de youtube-nocookie.com con su id",
      (await p.getAttribute("[data-video] iframe", "src")).startsWith("https://www.youtube-nocookie.com/embed/" + c.video.id), true);
  }

  for (let k = 0; k < c.pasos.length; k++) {
    const ps = c.pasos[k];
    const mala = [0, 1, 2, 3].find((i) => i !== ps.correcta);
    const eleg = k === 0 ? mala : ps.correcta;
    const caja = '[data-paso="' + k + '"]';
    await p.click(caja + ' .aula-opciones button[data-i="' + eleg + '"]');
    igual("pregunta " + (k + 1) + ": dice si estuvo bien",
      await p.textContent(caja + " .aula-fb b"), k === 0 ? "No es correcto." : "Correcto.");
    igual("pregunta " + (k + 1) + ": marca la correcta con ✓",
      (await p.textContent(caja + ' button[data-i="' + ps.correcta + '"]')).startsWith("✓ "), true);
    if (k === 0) igual("pregunta 1: marca la elegida mal con ✗", (await p.textContent(caja + ' button[data-i="' + mala + '"]')).startsWith("✗ "), true);
    igual("pregunta " + (k + 1) + ": cita la fuente", (await p.textContent(caja + " .aula-fb")).includes("Fuente: " + ps.fuente), true);
    igual("pregunta " + (k + 1) + ": ya no se puede volver a contestar",
      await p.$$eval(caja + " .aula-opciones button", (l) => l.every((b) => b.disabled)), true);
    if (k + 1 < c.pasos.length) await p.click(caja + " [data-fb] button");
  }
  igual("al final, el desenlace", await p.$eval("[data-desenlace]", (n) => n.checkVisibility()), true);
  igual("el marcador", await p.textContent("[data-marcador]"), "Acertaste " + (c.pasos.length - 1) + " de " + c.pasos.length + " a la primera.");
  igual("las fuentes, con su enlace", await p.$$eval(".aula-fuentes a", (l) => l.map((a) => a.href)), c.fuentes.map((f) => f.url));
  const sig = CASOS[(CASOS.indexOf(c) + 1) % CASOS.length];
  igual("el enlace al siguiente caso", await p.getAttribute("[data-siguiente]", "href"), "#real-" + sig.id);
  const claro = await contraste(p, ".aula-fuentes a");
  igual("los enlaces se leen en claro (≥ 4,5)", claro >= 4.5, true);

  console.log("\n=== Lo hecho queda en el aparato ===");
  await p.click('#aula-vista a.aula-btn[href="#reales"]');
  await p.waitForSelector("[data-real]");
  igual("la lista lo muestra en su tarjeta",
    (await p.textContent('[data-real="' + c.id + '"]')).includes((c.pasos.length - 1) + " de " + c.pasos.length + " a la primera"), true);

  console.log("\n=== En oscuro, un enlace directo y el celular ===");
  const ult = CASOS[CASOS.length - 1];
  const m = await abrir(ctx, "#real-" + ult.id, true, errores);
  await m.setViewportSize({ width: 390, height: 800 });
  await m.waitForSelector('[data-paso="0"]');
  igual("el enlace #real- abre ese caso", await m.textContent("#aula-vista h2"), ult.titulo);
  igual("a 390 px no se desplaza a lo ancho", await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  for (let k = 0; k < ult.pasos.length; k++) {
    await m.click('[data-paso="' + k + '"] .aula-opciones button[data-i="' + ult.pasos[k].correcta + '"]');
    if (k + 1 < ult.pasos.length) await m.click('[data-paso="' + k + '"] [data-fb] button');
  }
  const oscuro = await contraste(m, ".aula-fuentes a");
  igual("los enlaces se leen en oscuro (≥ 4,5)", oscuro >= 4.5, true);
  console.log("    (contraste de los enlaces: " + claro.toFixed(2) + " en claro, " + oscuro.toFixed(2) + " en oscuro)");

  igual("sin errores en la página", errores, []);
  await browser.close();
  if (fallos) { console.log("\n❌ " + fallos + " falla(s)"); process.exit(1); }
  console.log("\n✓ los casos reales del Aula, en orden");
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
