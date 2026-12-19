/* Pareo para DGT (pareo-dgt.html) publica cada torneo en «Torneos» de la
 * página (js/pareo-dgt-sala.js): al crear la transmisión en Lichess, crea
 * también la sala de cine en salas_torneo.
 *
 * Lo que se rompe callado acá:
 *  - la sala sin la pizarra de chess-results: la sala de cine sumaría las 2
 *    mesas que se transmiten y mostraría una clasificación falsa con cara de
 *    buena;
 *  - una sala por cada clic o cada recarga (la misma transmisión dos veces en
 *    Torneos);
 *  - las categorías de un festival, que empiezan todas igual, peleándose la
 *    misma dirección;
 *  - una transmisión «solo con el enlace» anunciada en una página pública;
 *  - la casilla a la vista de quien tiene solo la licencia (la RLS no le
 *    deja escribir salas_torneo: le saldría un error en cada torneo);
 *  - un error de la sala que frena la ronda en Lichess.
 *
 * Con un doble de Supabase que aplica la RLS y los check de salas_torneo
 * (lib/doble-salas-torneo.js), uno de la Edge Function pareo-dgt y uno de
 * Lichess. Ver «La sala en Torneos, sola» en docs/decisiones/juegos-y-torneos.md.
 *
 *   python3 -m http.server 8777     (desde la raíz del sitio)
 *   node herramientas/verificar-pareo-dgt-sala.js
 */
const { chromium } = require("./lib/playwright-con-sesion");
const { dobleSalas, SALAS } = require("./lib/doble-salas-torneo");

const BASE = process.env.BASE_URL || "http://localhost:8777";
let fallos = 0;
function igual(nombre, hallado, esperado) {
  const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
  if (a !== b) { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos += 1; }
  else console.log("  ✓ " + nombre);
}

const FESTIVAL = "XXI Festival de Ajedrez Centroamericano y del Caribe 2026 - Sub ";
const TORNEOS = { 111111: FESTIVAL + "08 Absoluto", 222222: FESTIVAL + "08 Femenino" };
const IDS = { 111111: "TOUR1111", 222222: "TOUR2222" };

async function abrir(browser, opciones) {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const lichess = [];
  let nuevo = 0;
  await ctx.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await ctx.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await ctx.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: dobleSalas(opciones) }));
  await ctx.route("https://ejemplo.supabase.co/functions/v1/pareo-dgt", (r) => {
    const body = JSON.parse(r.request().postData() || "{}");
    if (body.accion === "lichess") {
      lichess.push(body.ruta);
      if (body.ruta === "/broadcast/new") {
        const nombre = new URLSearchParams(body.form).get("name");
        const tnr = Object.keys(TORNEOS).find((k) => TORNEOS[k] === nombre) || "111111";
        nuevo += 1;
        return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: 200, datos: { tour: { id: IDS[tnr], url: "https://lichess.org/broadcast/x/" + IDS[tnr] } } }) });
      }
      return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: 404, datos: { error: "no" } }) });
    }
    // chess-results: todavía sin ronda emparejada.
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ tnr: body.tnr, torneo: TORNEOS[body.tnr], ficha: {}, ronda: 0, mesas: [] }) });
  });
  await ctx.route("https://lichess.org/**", (r) => {
    const ruta = new URL(r.request().url()).pathname;
    lichess.push(ruta);
    const body = ruta === "/api/account" ? { id: "organiza", username: "Organiza" } : { error: "no" };
    r.fulfill({ status: ruta === "/api/account" ? 200 : 404, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(body) });
  });
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.goto(BASE + "/pareo-dgt.html", { waitUntil: "networkidle" });
  return { ctx, page, errores, lichess, creados: () => nuevo };
}

const vis = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && e.checkVisibility(); }, sel);
const bitacora = (page) => page.$$eval("#bitacora li", (ls) => ls.map((l) => l.textContent).join("\n"));

async function agregarYConectar(page, tnrs) {
  for (const tnr of tnrs) {
    await page.fill("#tnr", "https://chess-results.com/tnr" + tnr + ".aspx?lan=2");
    await page.fill("#mesas", "1-2");
    await page.click("#form-torneo button[type=submit]");
    await page.waitForFunction((n) => document.getElementById("bitacora").textContent.includes(n), TORNEOS[tnr].slice(-11));
  }
  await page.fill("#token", "lip_bueno");
  await page.click("#form-lichess button[type=submit]");
  await page.waitForFunction(() => /Conectado a Lichess como Organiza/.test(document.getElementById("lichess-estado").textContent));
}

(async () => {
  const browser = await chromium.launch();

  console.log("\n=== quien administra ===");
  {
    // Ya había una sala de otro torneo con la dirección que le tocaría a la
    // primera categoría: la nueva no la pisa.
    const ocupada = { id: "s-9", clave: "y-del-caribe-2026-sub-08-absoluto", nombre: "Otra sala", descripcion: "", emoji: "🏆", tipo: "lichess",
      lichess_id: "Otra1234", visible: true, orden: 4, enlaces: [], pizarras: [], created_at: "2026-10-01T00:00:00Z" };
    const { ctx, page, errores } = await abrir(browser, { admin: true, salas: SALAS.concat([ocupada]) });
    igual("la casilla se ve, marcada", [await vis(page, "#sala-publicar"), await page.isChecked("#sala-publicar")], [true, true]);
    await agregarYConectar(page, ["111111", "222222"]);
    await page.click("#btn-crear-torneos");
    await page.waitForFunction(() => (document.getElementById("bitacora").textContent.match(/publicado en Torneos/g) || []).length === 2);
    const nuevas = await page.evaluate(() => window.__salas().filter((s) => /^TOUR/.test(s.lichess_id)));
    igual("una sala por torneo, con su transmisión", nuevas.map((s) => s.lichess_id).sort(), ["TOUR1111", "TOUR2222"]);
    igual("cada categoría con su dirección, sin pisar la que ya estaba", nuevas.map((s) => s.clave).sort(),
      ["y-del-caribe-2026-sub-08-absoluto-2", "y-del-caribe-2026-sub-08-femenino"]);
    const a = nuevas.find((s) => s.lichess_id === "TOUR1111");
    igual("tipo Lichess, visible, con el nombre de chess-results", [a.tipo, a.visible, a.nombre], ["lichess", true, TORNEOS[111111]]);
    igual("con la clasificación oficial de chess-results (no la suma de las mesas transmitidas)", a.pizarras,
      [{ titulo: "Clasificación", url: "https://chess-results.com/tnr111111.aspx?lan=2" }]);
    igual("y el botón para verlo directo en Lichess", a.enlaces, [{ texto: "Verlo directo en Lichess", url: "https://lichess.org/broadcast/x/TOUR1111" }]);
    igual("la bitácora lleva a la sala de cine", await page.$$eval("#bitacora a", (as) => as.map((x) => x.getAttribute("href")).filter((h) => /^transmision/.test(h)).sort()),
      ["transmision.html?torneo=y-del-caribe-2026-sub-08-absoluto-2", "transmision.html?torneo=y-del-caribe-2026-sub-08-femenino"]);

    // Otra vez el botón: nada se repite.
    await page.click("#btn-crear-torneos");
    await page.waitForFunction(() => (document.getElementById("bitacora").textContent.match(/ya estaba en Lichess/g) || []).length === 2);
    await page.waitForTimeout(300);
    igual("otro clic no crea otra sala", await page.evaluate(() => window.__salas().filter((s) => /^TOUR/.test(s.lichess_id)).length), 2);
    // Recargar: el doble vuelve a empezar sin las salas nuevas, así que si la
    // página no recordara que ya la creó, la crearía otra vez.
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForFunction(() => /Conectado a Lichess/.test(document.getElementById("lichess-estado").textContent));
    await page.click("#btn-crear-torneos");
    await page.waitForFunction(() => (document.getElementById("bitacora").textContent.match(/ya estaba en Lichess/g) || []).length === 2);
    await page.waitForTimeout(300);
    igual("recargar tampoco: la sala creada queda anotada en esta computadora", await page.evaluate(() => window.__escrituras.length), 0);
    igual("sin errores en la página", errores, []);
    await ctx.close();
  }

  {
    // El torneo ya estaba en Lichess desde antes y su sala la crearon a mano:
    // no se duplica, y queda anotada.
    const amano = { id: "s-8", clave: "a-mano", nombre: "Hecha a mano", descripcion: "", emoji: "🏆", tipo: "lichess",
      lichess_id: "TOUR1111", visible: true, orden: 5, enlaces: [], pizarras: [], created_at: "2026-10-01T00:00:00Z" };
    const { ctx, page } = await abrir(browser, { admin: true, salas: SALAS.concat([amano]) });
    await agregarYConectar(page, ["111111"]);
    await page.click("#btn-crear-torneos");
    await page.waitForFunction(() => /ya tenía su sala en Torneos/.test(document.getElementById("bitacora").textContent));
    igual("si la transmisión ya tenía sala (hecha a mano), no se crea otra", await page.evaluate(() => window.__salas().filter((s) => s.lichess_id === "TOUR1111").map((s) => s.clave)), ["a-mano"]);
    await ctx.close();
  }

  {
    // Desmarcada, o con la transmisión «solo con el enlace»: no se publica.
    const { ctx, page, lichess } = await abrir(browser, { admin: true, salas: SALAS });
    await page.selectOption("#visibilidad", "unlisted");
    igual("con «Solo quien tiene el enlace» se dice que no se publica", /no se publica/.test(await page.textContent("#sala-publicar-nota")), true);
    await agregarYConectar(page, ["111111"]);
    await page.click("#btn-crear-torneos");
    await page.waitForFunction(() => /torneo creado en Lichess/.test(document.getElementById("bitacora").textContent));
    await page.waitForTimeout(300);
    igual("una transmisión que no es pública no se anuncia en Torneos", await page.evaluate(() => window.__salas().length), SALAS.length);
    igual("pero el torneo en Lichess sí se crea", lichess.includes("/broadcast/new"), true);
    await ctx.close();
  }
  {
    const { ctx, page } = await abrir(browser, { admin: true, salas: SALAS });
    await page.uncheck("#sala-publicar");
    await page.reload({ waitUntil: "networkidle" });
    igual("desmarcada, se recuerda al recargar", await page.isChecked("#sala-publicar"), false);
    await agregarYConectar(page, ["111111"]);
    await page.click("#btn-crear-torneos");
    await page.waitForFunction(() => /torneo creado en Lichess/.test(document.getElementById("bitacora").textContent));
    await page.waitForTimeout(300);
    igual("desmarcada, no se crea ninguna sala", await page.evaluate(() => window.__salas().length), SALAS.length);
    await ctx.close();
  }

  console.log("\n=== quien tiene solo la licencia ===");
  {
    const { ctx, page, errores } = await abrir(browser, { licencia: true, salas: SALAS });
    igual("se ve la herramienta, pero no la casilla (la RLS no le deja crear salas)", [await vis(page, "#app"), await vis(page, "#sala-publicar")], [true, false]);
    await agregarYConectar(page, ["111111"]);
    await page.click("#btn-crear-torneos");
    await page.waitForFunction(() => /torneo creado en Lichess/.test(document.getElementById("bitacora").textContent));
    await page.waitForTimeout(300);
    const texto = await bitacora(page);
    igual("ni sala ni error: no le tocaba", [await page.evaluate(() => window.__escrituras.length), /sala en Torneos/.test(texto)], [0, false]);
    igual("sin errores en la página", errores, []);
    await ctx.close();
  }

  await browser.close();
  console.log(fallos ? "\n✗ " + fallos + " fallo(s)" : "\n✓ todo bien");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
