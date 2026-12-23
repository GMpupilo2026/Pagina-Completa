#!/usr/bin/env node
/* Las conferencias magistrales del Metropolitano 2026
   (metropolitano-conferencias.html), en un navegador, con un doble de Supabase.

   · las claves y las opciones que manda la página son las de la fila del
     formulario en la base (herramientas/metropolitano-conferencias-campos.json):
     una clave que no esté ahí, la base la descarta sin avisar;
   · no se manda sin conferencia, nombre, correo, relación ni la casilla de
     privacidad, y cada falta se dice junto a su campo;
   · si la base rechaza, no dice «Listo»;
   · el archivo del calendario lleva solo las conferencias elegidas, a su hora
     de Costa Rica;
   · cada conferencia se cierra a la hora en que empieza, y con todas no hay
     formulario;
   · la ficha está en metropolitano-2026.html, a la vista.
   Ver «Las conferencias del Metropolitano» en
   docs/decisiones/cuentas-y-formularios.md.

   Uso:  node herramientas/verificar-todo.js metropolitano-conferencias     */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const BASE = process.env.BASE_URL || "http://localhost:8777";
let fallos = 0;
function ok(cond, msg, detalle) {
  if (cond) console.log("  ✓ " + msg);
  else { fallos += 1; console.log("  ✗ " + msg + (detalle !== undefined ? "  →  " + JSON.stringify(detalle) : "")); }
}
const DEF = JSON.parse(fs.readFileSync(path.join(__dirname, "metropolitano-conferencias-campos.json"), "utf8"));
const def = (id) => DEF.campos.find((c) => c.id === id);
const DOBLE = `window.__rpc = []; window.__contesta = { ok: true };
window.__subidos = [];
window.sb = {
  storage: { from: (b) => ({ upload: (r) => { window.__subidos.push(b + ":" + r); return Promise.resolve({ error: window.__subida || null }); } }) },
  rpc: (n, a) => { window.__rpc.push({ n: n, a: a }); return Promise.resolve({ data: window.__contesta, error: null }); },
  auth: { getSession: () => Promise.resolve({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
};`;

const ADMIN = (si) => `window.sb.auth.getSession = () => Promise.resolve({ data: { session: { user: { id: "x" } } } });
{ const rpc = window.sb.rpc; window.sb.rpc = (n, a) => n === "soy_admin" ? Promise.resolve({ data: ${si}, error: null }) : rpc(n, a); }`;
async function abrir(nav, ahora, pagina = "metropolitano-conferencias.html", ancho = 390, admin = null) {
  const ctx = await nav.newContext({ viewport: { width: ancho, height: 850 }, serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.clock.install({ time: new Date(ahora) });
  await page.route("**/js/vendor/supabase.js", (r) => r.fulfill({ contentType: "application/javascript", body: "" }));
  await page.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: DOBLE + (admin == null ? "" : "\n" + ADMIN(admin)) }));
  await page.goto(BASE + "/" + pagina);
  return { ctx, page, errores };
}
const visible = (p, s) => p.evaluate((x) => document.querySelector(x).checkVisibility(), s);
const texto = (p, s) => p.evaluate((x) => document.querySelector(x).textContent.trim(), s);

(async () => {
  const nav = await chromium.launch();
  try {
    console.log("\nLas claves");
    let { ctx, page, errores } = await abrir(nav, "2026-12-22T15:00:00-06:00");
    const M = await page.evaluate(() => { const m = window.MetropolitanoConferencias; return { F: m.FORMULARIO, P: m.PROMOCION, SLUG: m.SLUG, CAMPOS: m.CAMPOS, C: m.CONFERENCIAS }; });
    ok(M.SLUG === DEF.slug && JSON.stringify(M.CAMPOS) === JSON.stringify(DEF.campos.map((c) => c.id)), "el slug y los campos son los de la fila", M);
    ok(JSON.stringify(M.C.map((c) => c.nombre)) === JSON.stringify(def("conferencias").opciones), "las tres conferencias se llaman como en la fila");
    ok(M.C[0].inicio === "2026-12-25T15:00:00-06:00" && M.C[1].inicio === "2026-12-27T15:30:00-06:00" && M.C[2].inicio === "2026-12-31T10:00:00-06:00" && M.C[2].inicio === DEF.cierra_el, "25 a las 3:00 p. m., 27 a las 3:30 p. m. y 31 a las 10:00 a. m.; la base cierra con la última");
    ok(JSON.stringify(await page.locator("#vinculo option").allTextContents()) === JSON.stringify(["Elige una opción", ...def("vinculo").opciones]), "las relaciones con el torneo son las de la fila");

    ok(M.F === DEF.id && M.C.map((c) => c.precio).join() === "7500,5000,7500" && M.P.precio === 10000 && M.P.cuales.join() === "1,3", "la fila del comprobante, ₡7 500, ₡5 000 y ₡7 500, y la 1 con la 3 a ₡10 000", M);

    console.log("\nEl formulario");
    ok(!(await visible(page, "#formulario")), "el formulario no se ve en la página");
    await page.click('a[href="#inscribirme"] >> nth=0');
    ok(await visible(page, "#formulario") && await page.evaluate(() => { const d = document.getElementById("inscribirme"), r = d.getBoundingClientRect(); return d.matches(":modal") && d.contains(document.elementFromPoint(r.left + r.width / 2, r.top + 20)); }), "con «Inscribirme» se abre encima de todo");
    await page.fill("#nombre", "Queda");
    await page.goBack();
    ok(!(await visible(page, "#formulario")) && /metropolitano-conferencias/.test(page.url()) && !page.url().includes("#"), "«Atrás» la cierra sin salir de la página", page.url());
    await page.click("#abrir-2");
    ok(await page.isChecked("#conferencia-2") && !(await page.isChecked("#conferencia-1")) && await page.inputValue("#nombre") === "Queda", "el botón de la 2 la deja marcada, y lo escrito no se pierde");
    await page.click("#cerrar");
    ok(!(await visible(page, "#formulario")), "«Cerrar» la cierra");
    await page.waitForFunction(() => !location.hash);
    await page.click('a[href="#inscribirme"] >> nth=0');
    await page.uncheck("#conferencia-2");
    await page.fill("#nombre", "");
    await page.click("#enviar");
    ok(await page.evaluate(() => window.__rpc.length) === 0, "vacío no se manda");
    const faltas = await page.evaluate(() => [...document.querySelectorAll("[data-error]")].filter((e) => e.textContent && e.checkVisibility()).map((e) => e.id));
    ok(faltas.join() === "error-conferencias,error-nombre,error-correo,error-vinculo,error-comprobante,error-acepta", "cada falta, junto a su campo", faltas);
    ok(await page.evaluate(() => document.activeElement.id) === "conferencia-1", "el foco va a lo primero que falta");
    await page.check("#conferencia-1");
    await page.fill("#nombre", "Ana <b>Prueba</b>");
    await page.fill("#correo", "ana@ejemplo.com");
    await page.fill("#personas", "11");
    await page.selectOption("#vinculo", "Público en general");
    await page.check("#acepta");
    await page.click("#enviar");
    ok(await page.evaluate(() => window.__rpc.length) === 0 && /1 al 10/.test(await texto(page, "#error-personas")), "once personas, no");
    await page.fill("#personas", "2");
    const plano = async () => (await texto(page, "#total")).replace(/\u00a0/g, " ");
    ok(/₡15 000 \(2 personas × ₡7 500\)/.test(await plano()), "dos personas a una: ₡15 000", await plano());
    await page.check("#conferencia-2");
    ok(/₡25 000 \(2 personas × ₡12 500\)/.test(await plano()), "dos a la 1 y la 2, sin promoción: ₡25 000", await plano());
    await page.check("#conferencia-3");
    ok(/₡30 000 \(2 personas × ₡15 000, con la 1 y la 3/.test(await plano()), "dos a las tres: ₡30 000", await plano());
    await page.uncheck("#conferencia-2");
    ok(/₡20 000 \(2 personas × ₡10 000, con la 1 y la 3/.test(await plano()), "dos a la 1 y la 3: ₡20 000", await plano());
    await page.uncheck("#conferencia-1");
    await page.uncheck("#conferencia-3");
    await page.check("#conferencia-2");
    ok(/₡10 000 \(2 personas × ₡5 000\)/.test(await plano()), "dos a la 2 sola: ₡10 000", await plano());
    await page.check("#conferencia-1");
    await page.uncheck("#conferencia-2");
    await page.click("#enviar");
    ok(await page.evaluate(() => window.__rpc.length + window.__subidos.length) === 0 && /comprobante/.test(await texto(page, "#error-comprobante")), "sin comprobante no se manda");
    await page.setInputFiles("#comprobante", { name: "sinpe.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
    await page.evaluate(() => { window.__subida = { message: "sin red" }; });
    await page.click("#enviar");
    await page.waitForFunction(() => /No se pudo subir/.test(document.getElementById("msg").textContent));
    ok(await page.evaluate(() => window.__rpc.length) === 0 && await page.isEnabled("#enviar"), "si el comprobante no sube, no se manda y se puede reintentar");
    await page.evaluate(() => { window.__subida = null; window.__subidos = []; });
    await page.evaluate(() => { window.__contesta = { ok: false, error: "Este formulario ya no está recibiendo respuestas" }; });
    await page.click("#enviar");
    await page.waitForFunction(() => /ya no está/.test(document.getElementById("msg").textContent));
    ok(!(await visible(page, "#listo")) && await visible(page, "#formulario"), "si la base rechaza, lo dice y no aparece «Listo»");
    await page.evaluate(() => { window.__contesta = { ok: true }; });
    await page.click("#enviar");
    await page.waitForFunction(() => !document.getElementById("listo").hidden);
    const m = await page.evaluate(() => window.__rpc.at(-1));
    ok(m.n === "responder_formulario" && m.a.p_slug === DEF.slug && !!m.a.p_version_privacidad, "manda al sistema de formularios, con la versión de privacidad");
    ok(JSON.stringify(Object.keys(m.a.p_respuestas)) === JSON.stringify(M.CAMPOS), "manda exactamente las claves de la fila", m.a.p_respuestas);
    ok(m.a.p_respuestas.personas === 2 && m.a.p_respuestas.conferencias.join() === M.C[0].nombre, "dos personas a la primera");
    ok(m.a.p_respuestas.total_crc === 15000 && m.a.p_respuestas.comprobante.length === 1 && m.a.p_respuestas.comprobante[0].startsWith(DEF.id + "/") && (await page.evaluate(() => window.__subidos)).join() === "formulario-adjuntos:" + m.a.p_respuestas.comprobante[0], "con el total y el comprobante, subido una sola vez a la carpeta de la fila", m.a.p_respuestas);
    ok(!(await page.locator("main").textContent()).includes("702630800"), "la cédula de quien cobra no se publica");
    ok(await page.evaluate(() => !document.querySelector("#listo-nombre b")) && /<b>/.test(await texto(page, "#listo-nombre")), "el nombre va como texto");
    ok(!(await visible(page, "#formulario")) && await visible(page, "#listo"), "queda la pantalla de «Listo»");
    const ics = await page.evaluate(() => window.MetropolitanoConferencias.calendario());
    ok(/DTSTART;TZID=America\/Costa_Rica:20261225T150000/.test(ics) && !/202612(27|31)T/.test(ics), "el calendario lleva solo la elegida, a las 3:00 p. m.");
    await page.click("#otra");
    ok(await visible(page, "#formulario") && await page.inputValue("#nombre") === "" && !(await page.isChecked("#acepta")) && await page.locator("#comprobante-lista li").count() === 0, "«Inscribir a otra persona» lo deja limpio");
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "en el celular, sin barra de lado");
    ok(await page.evaluate(() => [...document.querySelectorAll("main img")].every((i) => i.complete && i.naturalWidth > 0)), "los afiches cargan");
    ok(await visible(page, "#patrocinador") && await page.getAttribute("#patrocinador", "alt") === "Unlimited Chess Costa Rica", "el logo del patrocinador, a la vista y con su nombre");
    ok(!errores.length, "sin errores de JavaScript", errores);
    await ctx.close();

    console.log("\nEl cierre");
    ({ ctx, page } = await abrir(nav, "2026-12-25T14:59:00-06:00"));
    await page.click("#abrir-1");
    ok(await page.isEnabled("#conferencia-1"), "el 25 a las 2:59 p. m. la primera sigue abierta");
    ok(await page.isChecked("#conferencia-1"), "y su botón la deja marcada");
    await page.clock.runFor(90000);
    ok(await page.isDisabled("#conferencia-1") && !(await page.isChecked("#conferencia-1")) && await visible(page, "#cerrada-1") && await page.isEnabled("#conferencia-2"), "a las 3:00 se cierra sola, y la segunda no");
    await ctx.close();
    ({ ctx, page } = await abrir(nav, "2026-12-27T15:30:00-06:00", "metropolitano-conferencias.html#inscribirme"));
    ok(await page.isDisabled("#conferencia-2") && await page.isEnabled("#conferencia-3") && await visible(page, "#formulario"), "el 27 a las 3:30 p. m. solo queda la del 31");
    await ctx.close();
    ({ ctx, page } = await abrir(nav, "2026-12-31T10:00:00-06:00", "metropolitano-conferencias.html#inscribirme"));
    ok(!(await visible(page, "#formulario")) && await visible(page, "#cerrado") && !(await visible(page, "#abrir-1")), "el 31 a las 10:00 a. m. ya no hay formulario");
    await ctx.close();
    ({ ctx, page } = await abrir(nav, "2026-12-31T10:00:00-06:00", "metropolitano-conferencias.html#inscribirme", 390, false));
    await page.waitForTimeout(200);
    ok(!(await visible(page, "#formulario")), "con sesión pero sin administrar, cerrado igual");
    await ctx.close();
    ({ ctx, page } = await abrir(nav, "2026-12-31T10:00:00-06:00", "metropolitano-conferencias.html#inscribirme", 390, true));
    await page.waitForFunction(() => document.getElementById("formulario").checkVisibility()).catch(() => {});
    await page.clock.runFor(31000);
    ok(await visible(page, "#formulario") && !(await visible(page, "#cerrado")) && await page.isEnabled("#conferencia-1"), "administración sí puede inscribir, también a una que ya empezó");
    await ctx.close();

    console.log("\nLa ficha");
    ({ ctx, page } = await abrir(nav, "2026-12-22T15:00:00-06:00", "metropolitano-2026.html", 1280));
    ok(await visible(page, '#fichas a[href="metropolitano-conferencias.html"]'), "está en la página del Metropolitano, a la vista");
    await ctx.close();
  } finally { await nav.close(); }
  console.log(fallos ? `\n✗ ${fallos} fallo(s).` : "\n✓ Todo bien.");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
