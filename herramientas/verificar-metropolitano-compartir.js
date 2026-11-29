/* «Comparte el torneo» en la página del Metropolitano 2026
 * (js/metropolitano-compartir.js en metropolitano-2026.html) y lo que reparte
 * herramientas/metropolitano-difusion.js: la historia, la publicación y el
 * afiche (documentos/metropolitano-2026/afiche-metropolitano-2026.pdf).
 *
 * Lo que se rompe acá no da ningún error: un QR que no se lee o lleva a otra
 * página, un mensaje que promete el precio regular cuando ya hay recargo, el
 * enlace de WhatsApp sin el texto, una imagen que no está, o la ficha
 * invitando a inscribirse cuando todo cerró. Se comprueba:
 *
 *   1. Los archivos: existen, del tamaño que piden las redes, y el QR de las
 *      dos imágenes se lee (jsQR) y lleva a la página.
 *   2. La página, en un navegador con el reloj puesto en cada etapa: la
 *      ficha, la ventana, el mensaje con el plazo de ese día, WhatsApp con el
 *      mensaje entero, copiar, las descargas, el inglés (con ?lang=en), el
 *      celular sin desbordar, y la ficha escondida cuando todo cerró.
 *
 * Uso:  node herramientas/verificar-todo.js metropolitano-compartir
 */
const fs = require("fs");
const path = require("path");
const jsQR = require("jsqr");
const { chromium } = require("playwright");

const RAIZ = path.join(__dirname, "..");
const BASE = process.env.BASE_URL || process.env.BASE || "http://localhost:8777";
const URL_PAGINA = "https://ajedrez-integral.com/metropolitano-2026";
const IMAGENES = { "img/metropolitano-2026/historia.jpg": [1080, 1920], "img/metropolitano-2026/publicacion.jpg": [1080, 1350] };
const AFICHE = "documentos/metropolitano-2026/afiche-metropolitano-2026.pdf";

let fallos = 0;
const mal = (m, d) => { console.log("  ✗ " + m + (d ? "\n      " + String(d).slice(0, 500) : "")); fallos += 1; };
const ok = (c, m, d) => (c ? console.log("  ✓ " + m) : mal(m, d));

// Los píxeles de una imagen, leídos en el navegador (como los vería la cámara).
async function leerQr(page, rel) {
  const b64 = fs.readFileSync(path.join(RAIZ, rel)).toString("base64");
  const img = await page.evaluate(async (b) => {
    const i = new Image(); i.src = "data:image/jpeg;base64," + b; await i.decode();
    const c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight;
    const g = c.getContext("2d"); g.drawImage(i, 0, 0);
    return { w: c.width, h: c.height, datos: Array.from(g.getImageData(0, 0, c.width, c.height).data) };
  }, b64);
  const r = jsQR(Uint8ClampedArray.from(img.datos), img.w, img.h);
  return { w: img.w, h: img.h, qr: r ? r.data : null };
}

// La página en un día dado (hora de Costa Rica), con la base doblada por la red.
async function abrir(ctx, dia) {
  const p = await ctx.newPage();
  p.errores = []; p.on("pageerror", (e) => p.errores.push(e.message));
  await p.clock.install({ time: new Date(dia + "T10:00:00-06:00") });
  await p.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
  await p.route("**/rest/v1/rpc/metropolitano_quien_viene", (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  await p.goto(BASE + "/metropolitano-2026.html");
  return p;
}
const seVe = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return !!(e && e.checkVisibility()); }, sel);
const textoDe = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return e ? e.textContent : ""; }, sel);

(async () => {
  console.log("=== El código ===");
  const js = fs.readFileSync(path.join(RAIZ, "js/metropolitano-compartir.js"), "utf8");
  const html = fs.readFileSync(path.join(RAIZ, "metropolitano-2026.html"), "utf8");
  ok(!/innerHTML|insertAdjacentHTML/.test(js), "el módulo arma todo con textContent (nada de innerHTML)");
  ok(/<li id="ficha-compartir"><\/li>/.test(html) && /<script src="js\/metropolitano-compartir\.js"><\/script>/.test(html), "la página tiene su ficha y carga el módulo");
  const gen = fs.readFileSync(path.join(RAIZ, "herramientas/metropolitano-difusion.js"), "utf8");
  ok(/require\("\.\.\/js\/metropolitano-reglas\.js"\)/.test(gen) && /require\("\.\/lib\/marca-agua"\)/.test(gen),
    "el generador saca las cifras de las reglas y la marca de agua de su única copia");

  console.log("\n=== Los archivos ===");
  const nav = await chromium.launch();
  const ctx = await nav.newContext({ viewport: { width: 1100, height: 900 }, serviceWorkers: "block", permissions: ["clipboard-read", "clipboard-write"] });
  try {
    const p0 = await ctx.newPage();
    for (const [rel, [w, h]] of Object.entries(IMAGENES)) {
      if (!fs.existsSync(path.join(RAIZ, rel))) { mal(rel + ": no existe (node herramientas/metropolitano-difusion.js)"); continue; }
      const r = await leerQr(p0, rel);
      ok(r.w === w && r.h === h, rel + ": mide " + w + " × " + h, r.w + " × " + r.h);
      ok(r.qr === URL_PAGINA, rel + ": su QR se lee y lleva a la página", r.qr);
    }
    await p0.close();
    const pdf = fs.existsSync(path.join(RAIZ, AFICHE)) ? fs.readFileSync(path.join(RAIZ, AFICHE)) : null;
    ok(pdf && pdf.subarray(0, 5).toString() === "%PDF-" && /\/MediaBox\s*\[\s*0 0 612 792\s*\]/.test(pdf.toString("latin1")), "el afiche es un PDF de una página tamaño carta");

    console.log("\n=== La página: precio regular (1 de diciembre) ===");
    let p = await abrir(ctx, "2026-12-01");
    ok(await seVe(p, "#ficha-compartir a"), "la ficha «Comparte el torneo» se ve en «Todo el torneo»");
    await p.click("#ficha-compartir a");
    await p.waitForFunction(() => document.getElementById("compartir").open);
    ok(await p.evaluate(() => location.hash === "#compartir"), "abre su ventana, con su dirección (#compartir)");
    const m = await textoDe(p, "#compartir-mensaje");
    ok(/XLVII Torneo Internacional Metropolitano 2026/.test(m) && /\$5 060 en premios/.test(m.replace(/ | /g, " ")) && /Desde \$12 \(blitz\)/.test(m) && /GM, IM y WGM juegan gratis/.test(m),
      "el mensaje dice el torneo, los premios, desde cuánto y que los titulados juegan gratis", m);
    ok(/Precio regular hasta el 16 de diciembre; después, 30 % más en los clásicos \(hasta el 20 de diciembre\)\./.test(m), "y el plazo de hoy: precio regular hasta el 16", m);
    ok(m.trim().endsWith(URL_PAGINA), "y termina con el enlace a la página, en español sin ?lang", m.slice(-80));
    const wa = await p.getAttribute("#compartir-whatsapp", "href");
    ok(wa && wa.startsWith("https://wa.me/?text=") && decodeURIComponent(wa.slice(20)) === m, "«Mandar por WhatsApp» lleva el mensaje entero", wa && wa.slice(0, 120));
    ok((await p.getAttribute("#compartir-whatsapp", "target")) === "_blank" && /noopener/.test(await p.getAttribute("#compartir-whatsapp", "rel")), "y se abre aparte, con noopener");
    await p.click("#compartir-copiar");
    await p.waitForFunction(() => /copiado/.test(document.getElementById("compartir-estado").textContent));
    ok((await p.evaluate(() => navigator.clipboard.readText())) === m, "«Copiar el mensaje» lo copia y lo dice en un role=status");
    const bajar = await p.$$eval("#compartir-cuerpo a[download]", (as) => as.map((a) => a.getAttribute("href")));
    ok(JSON.stringify(bajar) === JSON.stringify([...Object.keys(IMAGENES), AFICHE]), "se pueden bajar la historia, la publicación y el afiche", bajar.join(" "));
    for (const h of bajar) {
      const r = await p.request.get(BASE + "/" + h);
      ok(r.ok(), h + ": el sitio lo sirve", r.status());
    }
    await p.waitForFunction(() => [...document.querySelectorAll("#compartir-cuerpo img")].every((i) => i.complete && i.naturalWidth > 0));
    ok((await p.$$eval("#compartir-cuerpo img", (is) => is.every((i) => i.alt.length > 20))), "las vistas previas cargan y dicen qué muestran (alt)");
    await p.keyboard.press("Escape");
    await p.click("#metro-idioma"); await p.click("#metro-idiomas [data-idioma='en']");
    ok(/Share the tournament/.test(await textoDe(p, "#ficha-compartir")), "en inglés, la ficha");
    await p.click("#ficha-compartir a");
    await p.waitForFunction(() => document.getElementById("compartir").open);
    const me = await textoDe(p, "#compartir-mensaje");
    ok(/47th Metropolitano International Tournament 2026/.test(me) && /Regular price until December 16/.test(me) && me.trim().endsWith(URL_PAGINA + "?lang=en"),
      "y el mensaje en inglés, con el enlace en inglés (?lang=en)", me);
    await p.keyboard.press("Escape");
    // El francés vive en js/metropolitano-fr.js (`compartir`): si no llega, saldría en español.
    await p.click("#metro-idioma"); await p.click("#metro-idiomas [data-idioma='fr']");
    await p.click("#ficha-compartir a");
    await p.waitForFunction(() => document.getElementById("compartir").open);
    const mf = await textoDe(p, "#compartir-mensaje");
    ok(/Partagez le tournoi/.test(await textoDe(p, "#compartir-titulo")) && /Tarif normal jusqu’au 16 décembre/.test(mf) && mf.trim().endsWith(URL_PAGINA + "?lang=fr"),
      "y en francés (sus textos, de js/metropolitano-fr.js)", mf);
    await p.keyboard.press("Escape");
    await p.click("#metro-idioma"); await p.click("#metro-idiomas [data-idioma='es']");
    ok(p.errores.length === 0, "sin errores en la página", p.errores.join(" | "));
    await p.close();

    console.log("\n=== En el celular ===");
    const cel = await nav.newContext({ viewport: { width: 360, height: 760 }, serviceWorkers: "block" });
    p = await abrir(cel, "2026-12-01");
    await p.click("#ficha-compartir a");
    await p.waitForFunction(() => document.getElementById("compartir").open);
    ok(await p.evaluate(() => { const d = document.getElementById("compartir"); return d.scrollWidth <= d.clientWidth + 1 && document.documentElement.scrollWidth <= 361; }),
      "la ventana no desborda a lo ancho en 360 px");
    await cel.close();

    console.log("\n=== Las otras etapas ===");
    p = await abrir(ctx, "2026-12-18");
    await p.click("#ficha-compartir a"); await p.waitForFunction(() => document.getElementById("compartir").open);
    ok(/Últimos días para los clásicos: cierran el 20 de diciembre\./.test(await textoDe(p, "#compartir-mensaje")) && !/Precio regular/.test(await textoDe(p, "#compartir-mensaje")),
      "el 18, con recargo: «últimos días», sin prometer el precio regular");
    await p.close();
    p = await abrir(ctx, "2026-12-24");
    await p.click("#ficha-compartir a"); await p.waitForFunction(() => document.getElementById("compartir").open);
    ok(/Los clásicos ya cerraron; el blitz se recibe hasta el 26 de diciembre\./.test(await textoDe(p, "#compartir-mensaje")), "el 24: solo el blitz");
    await p.close();
    p = await abrir(ctx, "2026-12-27");
    ok(!(await seVe(p, "#ficha-compartir")) && !(await seVe(p, "#ficha-compartir a")), "el 27, con todo cerrado, la ficha ya no invita a nada");
    ok(p.errores.length === 0, "sin errores", p.errores.join(" | "));
    await p.close();
  } finally {
    await nav.close();
  }
  console.log(fallos ? `\n${fallos} fallo(s).` : "\nTodo bien.");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
