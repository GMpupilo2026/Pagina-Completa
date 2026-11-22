/* casos-arbitraje.html en el navegador.
 *
 * Lo que comprueba:
 *   - la portada lista todos los casos del banco, cada uno con su enlace #caso=;
 *   - abrir un caso NO le pide nada a YouTube: el video se carga solo al pulsar
 *     «Ver el video», y entonces desde youtube-nocookie.com;
 *   - las tres preguntas salen de una en una; al contestar se marca la correcta,
 *     se explica y se cita la fuente; el desenlace aparece al final, con sus
 *     fuentes y el enlace al siguiente caso;
 *   - lo hecho queda en el navegador y la portada lo muestra;
 *   - a 390 px no se desplaza a lo ancho, y no hay errores en la página.
 *
 * Ver «Casos reales de arbitraje» en docs/decisiones/juegos-y-torneos.md.
 *
 *     node herramientas/verificar-todo.js casos-arbitraje-pagina            */
"use strict";
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const BASE = process.env.BASE_URL || "http://localhost:8777";
const ctxBanco = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js/casos-arbitraje-banco.js"), "utf8"), ctxBanco);
const CASOS = ctxBanco.window.CASOS_ARBITRAJE;

let fallos = 0;
function igual(nombre, hallado, esperado) {
  const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
  if (a === b) console.log("  ✓ " + nombre);
  else { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos++; }
}

(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1280, height: 900 } });
  const aYoutube = [];
  await ctx.route(/youtube/, (r) => { aYoutube.push(r.request().url()); r.fulfill({ contentType: "text/html", body: "<p>video</p>" }); });
  await ctx.route(/sentry|googletagmanager|cloudflareinsights/, (r) => r.abort());
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(e.message));
  const visible = (sel) => p.$eval(sel, (n) => n.checkVisibility()).catch(() => false);

  console.log("\n=== La portada ===");
  await p.goto(BASE + "/casos-arbitraje.html", { waitUntil: "load" });
  await p.waitForSelector("#casos-lista li");
  igual("lista todos los casos del banco, con su enlace",
    await p.$$eval("#casos-lista a", (l) => l.map((a) => a.getAttribute("href"))),
    CASOS.map((c) => "#caso=" + c.id));
  igual("la cuenta de casos", await p.textContent("#casos-cuenta"), CASOS.length + " casos");

  const c = CASOS.find((x) => x.video) || CASOS[0];
  console.log("\n=== Un caso: " + c.id + " ===");
  await p.click('#casos-lista a[href="#caso=' + c.id + '"]');
  await p.waitForSelector("#paso-0");
  igual("se ve el caso y no la portada", [await visible("#caso-view"), await visible("#intro-view")], [true, false]);
  igual("el título", await p.textContent("#caso-titulo"), c.titulo);
  igual("los hechos, párrafo por párrafo", await p.$$eval("#caso-hechos p", (l) => l.map((x) => x.textContent)), c.hechos);
  igual("una sola pregunta a la vista", await p.$$eval("#caso-pasos fieldset", (l) => l.length), 1);
  igual("el desenlace todavía no", await visible("#caso-desenlace"), false);
  if (c.video) {
    igual("abrir el caso no le pidió nada a YouTube", aYoutube.length, 0);
    await p.click("#caso-video-btn");
    await p.waitForSelector("#caso-video iframe");
    const src = await p.getAttribute("#caso-video iframe", "src");
    igual("al pulsar, el video viene de youtube-nocookie.com con su id",
      src.startsWith("https://www.youtube-nocookie.com/embed/" + c.video.id), true);
  }

  for (let k = 0; k < c.pasos.length; k++) {
    const paso = c.pasos[k];
    const mala = [0, 1, 2, 3].find((i) => i !== paso.correcta);
    const eleg = k === 0 ? mala : paso.correcta;
    await p.click("#paso-" + k + ' button[data-opcion="' + eleg + '"]');
    igual("pregunta " + (k + 1) + ": dice si estuvo bien",
      await p.textContent("#paso-" + k + "-resp p.font-bold"), k === 0 ? "No es esa." : "Bien.");
    igual("pregunta " + (k + 1) + ": la correcta dice «✓ Correcta»",
      (await p.textContent("#paso-" + k + ' button[data-opcion="' + paso.correcta + '"]')).includes("✓ Correcta"), true);
    igual("pregunta " + (k + 1) + ": cita la fuente",
      (await p.textContent("#paso-" + k + "-resp")).includes("Fuente: " + paso.fuente), true);
    igual("pregunta " + (k + 1) + ": ya no se puede volver a contestar",
      await p.$$eval("#paso-" + k + " button[data-opcion]", (l) => l.every((b) => b.disabled)), true);
    if (k + 1 < c.pasos.length) await p.click("#paso-" + k + "-resp button");
  }
  igual("al final, el desenlace", await visible("#caso-desenlace"), true);
  igual("el marcador", await p.textContent("#caso-marcador"), "Acertaste " + (c.pasos.length - 1) + " de " + c.pasos.length + " a la primera.");
  igual("las fuentes, con su enlace", await p.$$eval("#caso-fuentes a", (l) => l.map((a) => a.href)), c.fuentes.map((f) => f.url));
  const sig = CASOS[(CASOS.indexOf(c) + 1) % CASOS.length];
  igual("el enlace al siguiente caso", await p.getAttribute("#caso-siguiente", "href"), "#caso=" + sig.id);

  console.log("\n=== Lo hecho queda en el navegador ===");
  await p.goto(BASE + "/casos-arbitraje.html", { waitUntil: "load" });
  await p.waitForSelector("#casos-lista li");
  igual("la portada lo muestra en su tarjeta",
    (await p.textContent('#casos-lista a[href="#caso=' + c.id + '"]')).includes("✓ Hecho: " + (c.pasos.length - 1) + " de " + c.pasos.length), true);
  igual("y en la cuenta", await p.textContent("#casos-cuenta"), CASOS.length + " casos · llevas 1 hecho");

  console.log("\n=== Un enlace directo y el celular ===");
  const m = await ctx.newPage();
  m.on("pageerror", (e) => errores.push(e.message));
  await m.setViewportSize({ width: 390, height: 800 });
  await m.goto(BASE + "/casos-arbitraje.html#caso=" + CASOS[CASOS.length - 1].id, { waitUntil: "load" });
  await m.waitForSelector("#paso-0");
  igual("el enlace #caso= abre ese caso", await m.textContent("#caso-titulo"), CASOS[CASOS.length - 1].titulo);
  igual("a 390 px no se desplaza a lo ancho", await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

  igual("sin errores en la página", errores, []);
  await browser.close();
  if (fallos) { console.log("\n❌ " + fallos + " falla(s)"); process.exit(1); }
  console.log("\n✓ casos-arbitraje.html en orden");
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
