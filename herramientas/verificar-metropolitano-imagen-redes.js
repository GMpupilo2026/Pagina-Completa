/* Ajedrez Integral — verifica la imagen para compartir en redes del
 * Metropolitano 2026 (js/metropolitano-imagen-redes.js) en
 * metropolitano-mi-inscripcion.html, y que inscripcion-metropolitano.html la
 * cargue (js/inscripcion-metropolitano.js la abre al terminar).
 *
 *   1. El botón sale por persona activa, no a quien solo compra parqueo.
 *   2. La imagen mide 1080 × 1350, lleva la marca grande al lado de la foto y
 *      la foto en su marco; con otro código u hospedaje sale IDÉNTICA.
 *   3. La foto que se elige no se sube: ningún pedido sale de la página.
 *   4. Compartir manda el archivo JPEG; sin menú de compartir, se descarga.
 *   5. Se cierra con Escape y el foco vuelve; en inglés y francés dibuja.
 *
 * Uso:  node herramientas/verificar-todo.js metropolitano-imagen-redes
 */
const fs = require("fs"), path = require("path"), { chromium } = require("playwright");
const RAIZ = path.join(__dirname, ".."), BASE = process.env.BASE || "http://localhost:8777";
let fallas = 0;
const ok = (c, que, extra) => { console.log((c ? "  ✓ " : "  ✗ ") + que); if (!c) { fallas++; if (extra !== undefined) console.log("      " + JSON.stringify(extra)); } };
const TOK = "ab".repeat(32);
const persona = (n, o) => Object.assign({ id: "0000000" + n + "-1111-1111-1111-111111111111", codigo: "MET-000" + n, nombre: "Ana Lucía", apellidos: "Mora Solís", rol: "jugador", es_delegado: false, sexo: "f",
  torneos: ["A", "BLITZ"], estado: "activa", correo: "a@ejemplo.com", telefono: "88880000", emergencia: {}, origen: "cr", viaje: null, hospedaje: false, comidas: [], monto_usd: 0, pago_estado: "verificado" }, o);

(async () => {
  const html = fs.readFileSync(path.join(RAIZ, "inscripcion-metropolitano.html"), "utf8");
  ok(/js\/metropolitano-fr\.js[\s\S]*js\/metropolitano-imagen-redes\.js[\s\S]*js\/inscripcion-metropolitano\.js/.test(html) && /id="imagen-redes-boton" data-no-parqueo/.test(html), "la inscripción trae el botón y carga el módulo después del francés");
  const nav = await chromium.launch();
  try {
    const ctx = await nav.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 844 }, timezoneId: "America/Costa_Rica" });
    const p = await ctx.newPage(), errores = [];
    p.on("pageerror", (e) => errores.push(e.message));
    await p.addInitScript(() => { window.compartidos = []; navigator.canShare = (d) => !window.sinCompartir && !!d.files; navigator.share = async (d) => { window.compartidos.push([d.files[0].type, d.files[0].name, d.files[0].size, d.text]); }; });
    await p.route("**/rest/v1/rpc/metropolitano_mi_inscripcion", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, grupo: true, delegacion: "Club", puede_corregir: true, comprobantes: 0,
      pago: { estado: "verificado", total: 0 }, personas: [persona(1), persona(2, { rol: "parqueo", torneos: [] }), persona(3, { rol: "entrenador", torneos: [], nombre: "Luis" }), persona(4, { estado: "anulada" })] }) }));
    await p.goto(BASE + "/metropolitano-mi-inscripcion.html#t=" + TOK);
    await p.waitForSelector("#ficha:not(.hidden)", { timeout: 10000 });
    ok(await p.locator("[data-redes]").count() === 2, "el botón sale a la jugadora y al entrenador, no a quien solo compra parqueo ni a la anulada", await p.locator("[data-redes]").count());

    const pedidos = [];
    p.on("request", (r) => { if (r.method() !== "GET") pedidos.push(r.method() + " " + r.url()); });
    const lista = () => p.waitForFunction(() => { const b = document.getElementById("redes-bajar"); return b && !b.disabled; }, null, { timeout: 15000 });
    await p.locator("[data-redes]").first().click();
    await lista();
    const mide = () => p.evaluate(() => { const c = document.getElementById("redes-lienzo"), x = c.getContext("2d");
      const px = (a, b) => [...x.getImageData(a, b, 1, 1).data].slice(0, 3);
      const d = x.getImageData(560, 335, 450, 330).data; let t = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 300) t++;
      return { lado: [c.width, c.height], foto: px(295, 600), franja: px(80, 1062), marca: t / (d.length / 4), etiqueta: c.getAttribute("aria-label"), ancho: c.getBoundingClientRect().right <= innerWidth }; });
    const sin = await mide();
    ok(sin.lado.join() === "1080,1350" && sin.ancho, "mide 1080 × 1350 y en el celular cabe en la pantalla", sin);
    ok(sin.franja.join() === "4,53,118", "la franja es del color del A", sin.franja);
    ok(/Ana Lucía Mora Solís: ¡Voy a jugar! Metropolitano A \+ Blitz\. Ajedrez Integral/.test(sin.etiqueta), "la imagen dice lo que muestra a quien no la ve", sin.etiqueta);
    ok(!(await p.locator("#redes-quitar").isVisible()), "sin foto no ofrece quitarla");

    const png = Buffer.from(await p.evaluate(() => { const c = document.createElement("canvas"); c.width = 300; c.height = 400; const x = c.getContext("2d"); x.fillStyle = "rgb(200,120,40)"; x.fillRect(0, 0, 300, 400); return c.toDataURL("image/png").split(",")[1]; }), "base64");
    const [sel] = await Promise.all([p.waitForEvent("filechooser"), p.click("#redes-elegir")]);
    await sel.setFiles({ name: "yo.png", mimeType: "image/png", buffer: png });
    await p.waitForSelector("#redes-quitar:visible"); await lista();
    const con = await mide();
    ok(Math.abs(con.foto[0] - 200) < 8 && Math.abs(con.foto[2] - 40) < 8, "la foto elegida va en su marco", con.foto);
    ok(con.marca > 0.15, "la marca de Ajedrez Integral va grande al lado de la foto", con.marca);
    ok(pedidos.length === 0, "la foto no se sube a ningún lado", pedidos);

    await p.click("#redes-compartir");
    const comp = await p.evaluate(() => window.compartidos);
    ok(comp.length === 1 && comp[0][0] === "image/jpeg" && comp[0][2] > 20000 && /Ana Lucía Mora Solís\.jpg$/.test(comp[0][1]) && /Voy a jugar.*https:\/\/ajedrez-integral\.com\/metropolitano-2026$/.test(comp[0][3]), "«Compartir» manda la imagen en JPEG con el enlace del torneo", comp);
    const [malo] = await Promise.all([p.waitForEvent("filechooser"), p.click("#redes-elegir")]);
    await malo.setFiles({ name: "x.png", mimeType: "image/png", buffer: Buffer.from("no es una foto") });
    await p.waitForFunction(() => /no se pudo abrir/.test(document.getElementById("redes-estado").textContent));
    ok(await p.locator("#redes-quitar").isVisible(), "un archivo que no es foto lo dice y deja la que había");
    if (process.env.CAPTURA) await p.screenshot({ path: process.env.CAPTURA });
    await p.keyboard.press("Escape");
    await p.waitForSelector("#imagen-redes", { state: "detached", timeout: 5000 }).catch(() => {});
    ok(await p.locator("#imagen-redes").count() === 0 && await p.evaluate(() => document.activeElement.hasAttribute("data-redes")), "Escape la cierra y el foco vuelve al botón");

    await p.evaluate(() => { window.sinCompartir = true; });
    await p.locator("[data-redes]").nth(1).click(); await lista();
    ok(!(await p.locator("#redes-compartir").isVisible()), "sin menú de compartir archivos, no se ofrece");
    const [baja] = await Promise.all([p.waitForEvent("download"), p.click("#redes-bajar")]);
    const bytes = fs.readFileSync(await baja.path());
    ok(bytes[0] === 0xff && bytes[1] === 0xd8, "se descarga en JPEG");
    ok(/¡Ahí estaré! Entrenador/.test((await mide()).etiqueta), "el entrenador dice «¡Ahí estaré!», no que juega");
    await p.keyboard.press("Escape");

    const iguales = await p.evaluate(async () => {
      const base = { nombre: "Ana", apellidos: "Mora", rol: "jugador", sexo: "f", torneos: ["BLITZ"] }, r = [];
      for (const x of [base, Object.assign({}, base, { codigo: "MET-0999", hospedaje: true, placa: "ABC123", parqueo: true })]) { const c = document.createElement("canvas"); await window.MetroImagenRedes.dibujar(c, x, null, "es"); r.push(c.toDataURL()); }
      return r[0] === r[1];
    });
    ok(iguales, "con código, hospedaje y placa sale idéntica: no publica nada de eso");
    await p.goto(BASE + "/inscripcion-metropolitano.html");
    const et = await p.evaluate(async () => { const r = []; for (const i of ["en", "fr"]) { const c = document.createElement("canvas"); await window.MetroImagenRedes.dibujar(c, { nombre: "Ana", apellidos: "Mora", rol: "arbitro", torneos: [] }, null, i); r.push(c.getAttribute("aria-label")); } return r; });
    ok(/I'll be there! Arbiter/.test(et[0]) && /J’y serai ! Arbitre/.test(et[1]), "también en inglés y en francés", et);
    ok(!errores.length, "sin errores en la página", errores);
  } finally { await nav.close(); }
  console.log(fallas ? "\n" + fallas + " comprobación(es) fallaron." : "\nTodo bien.");
  process.exit(fallas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
