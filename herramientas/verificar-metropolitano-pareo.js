#!/usr/bin/env node
/* Verifica la lista para el pareo del Metropolitano 2026
 * (metropolitano-pareo.html y js/metropolitano-pareo.js).
 *
 * Con un doble de Supabase (nunca la base real) y de la Edge Function
 * licencia-fca:
 *   - sin ser administración ni del equipo (la base contesta 42501), el candado;
 *   - la lista sale de metropolitano_pareo_lista, sin leer la tabla de
 *     inscripciones;
 *   - un botón por torneo con su cuenta, y el Excel de cada uno: la hoja
 *     «EloCR» con las columnas de la lista de Elo de la FCA, en su orden; en
 *     ID_No el carné de la FCA como texto (vacío sin él); ordenado por Elo; el
 *     nombre de FIDE si lo tiene;
 *     «m»/«f»; el año; la delegación o el club; el Elo nacional y el K de la
 *     FCA por el ID FIDE (vacíos sin ID FIDE); el Elo de blitz en el Blitz;
 *   - la casilla «Solo los que tienen el pago verificado» deja fuera los otros;
 *   - si la FCA no contesta, la página lo dice y el Elo nacional va vacío;
 *   - lo escrito por la gente va como texto;
 *   - el enlace sin cuenta (metropolitano-pareo-enlace.html#t=…): la lista
 *     sale de metropolitano_pareo_lista_enlace con la clave pública y el
 *     token, sin sesión y sin llamar a metropolitano_pareo_lista; con un token
 *     malo o sin token, el aviso de que no sirve y nada de la lista;
 *   - la caja «Enlace sin cuenta»: administración enciende y copia, cambia
 *     (con confirmación) y apaga; el resto del equipo solo ve si está
 *     encendido, sin los botones;
 *   - chess-results (con un doble de la Edge Function
 *     metropolitano-chess-results): el enlace de cada torneo; quién ya está
 *     cargado (por el ID FIDE o por el nombre, sin tildes ni orden), quién
 *     falta y quién está allá sin estar en la lista; el Excel de solo los que
 *     faltan; si la función no contesta, la página lo dice y lo demás sigue;
 *     con el enlace sin cuenta, el pedido lleva el token;
 *   - la lista aparte «En chess-results pero no en nuestro sistema», de todos
 *     los torneos: primero los que no están inscritos, después los inscritos
 *     en otro torneo (con cuál), como texto, y su Excel;
 *   - «Cambios para el pareo»: la nota de quien ya no juega, como texto, con
 *     dónde aparece todavía en chess-results; no entra en ningún Excel; sin
 *     notas no hay cuadro; con el enlace sin cuenta también sale.
 *
 * Ver «La lista para el pareo» y «El enlace sin cuenta de la lista para el
 * pareo» en docs/decisiones/cuentas-y-formularios.md.
 *
 *   node herramientas/verificar-metropolitano-pareo.js   (con el sitio en BASE_URL o en el 8777)
 */
"use strict";
const { chromium } = require("./lib/playwright-con-sesion");

const BASE = process.env.BASE_URL || "http://localhost:8777";
let fallas = 0;
const cierto = (n, c, extra) => { if (c) console.log("  ✓ " + n); else { fallas++; console.log("  ✗ " + n + (extra !== undefined ? "\n      " + JSON.stringify(extra).slice(0, 900) : "")); } };
const igual = (n, a, b) => cierto(n, JSON.stringify(a) === JSON.stringify(b), { obtenido: a, esperado: b });

const fila = (o) => Object.assign({ nombre_fide: null, sexo: "m", nacimiento_anio: 1990, federacion: "CRC", origen: "cr", fide_id: null, titulo: null,
  elo_estandar: null, elo_blitz: null, delegacion: null, club: null, torneos: ["B"], pago_al_dia: true }, o);
const FILAS = [
  fila({ numero: 1, nombre: "Ana", apellidos: "Mora Solís", nombre_fide: "Mora Solis, Ana", sexo: "f", nacimiento_anio: 2001, fide_id: "6500170", titulo: "WFM", elo_estandar: 2010, elo_blitz: 1950, delegacion: "Escazú", torneos: ["A", "BLITZ"] }),
  fila({ numero: 2, nombre: "Luis", apellidos: "Rojas <b>Vega</b>", fide_id: "6500374", elo_estandar: 1700, elo_blitz: 1800, club: "Club Heredia", torneos: ["B", "BLITZ"], pago_al_dia: false }),
  fila({ numero: 3, nombre: "Eva", apellidos: "Cruz", sexo: "f", nacimiento_anio: 2013, torneos: ["U14"], delegacion: "Pérez Zeledón", club: "ADAPZ" }),
  fila({ numero: 4, nombre: "Juan", apellidos: "Arias", fide_id: "6544126", elo_estandar: 1700, torneos: ["B"], federacion: "GUA", origen: "fuera" }),
];
const FCA = { "6500170": { activo: true, carnet: "0001", elo: 2100, k: 10 }, "6500374": { activo: false, carnet: "0003", elo: 1750, k: 20 } };
// Lo que «tiene» chess-results: el B con Juan (por su ID FIDE) y alguien que no está en la lista;
// el A con Ana escrita como allá (con tilde, otro orden de mayúsculas, sin ID FIDE).
const CR = {
  // Luis está inscrito en el B y el Blitz, pero lo cargaron también en el A.
  1559854: { ok: true, nombre: "Metropolitano A", jugadores: [{ no: 1, nombre: "MORA SOLÍS, Ana", fideId: "", fed: "CRC", elo: 2010, titulo: "WFM" },
    { no: 2, nombre: "Rojas Vega, Luis", fideId: "6500374", fed: "CRC", elo: 1700, titulo: "" }] },
  1559860: { ok: true, nombre: "Metropolitano B", jugadores: [
    { no: 1, nombre: "Arias Perez, J. C.", fideId: "6544126", fed: "GUA", elo: 1700, titulo: "" },
    { no: 2, nombre: "Quesada, <i>Pepe</i>", fideId: "", fed: "CRC", elo: null, titulo: "" }] },
  1559863: { ok: true, nombre: "Metropolitano U14", jugadores: [] },
  1559867: { ok: false, error: "chess-results respondió 503" },
};
const COLUMNAS = ["ID_No", "Name", "Sex", "Fed", "Clubnumber", "ClubName", "Birthday", "Rtg_Nat", "Fide_No", "Rtg_Int", "Title", "K"];

(async () => {
  const nav = await chromium.launch();
  try {
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    const json = (r, cuerpo, status) => r.fulfill({ status: status || 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(cuerpo) });
    // La función de chess-results, para todas las páginas que no ponen la suya.
    let pedidosCr = [];
    const dobleCr = (r) => {
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }, body: "ok" });
      const cuerpo = JSON.parse(r.request().postData() || "{}");
      pedidosCr.push({ cuerpo, auth: r.request().headers()["authorization"] || "" });
      const torneos = {}; (cuerpo.tnrs || []).forEach((t) => { torneos[t] = CR[t] || { ok: false, error: "?" }; });
      json(r, { ok: true, torneos });
    };
    await ctx.route("**/functions/v1/metropolitano-chess-results", dobleCr);

    /* ----- 1. Sin permiso ----- */
    console.log("   Sin permiso");
    const n = await ctx.newPage();
    const nErr = []; n.on("pageerror", (e) => nErr.push(e.message));
    await n.route("**/rest/v1/**", (r) => json(r, []));
    await n.route("**/rest/v1/rpc/metropolitano_pareo_lista", (r) => json(r, { code: "42501", message: "Solo administración y el equipo organizador bajan la lista para el pareo." }, 403));
    await n.goto(BASE + "/metropolitano-pareo.html");
    await n.locator("#denegado").waitFor({ state: "visible", timeout: 10000 });
    cierto("sin permiso, el candado y nada de la lista", await n.locator("#denegado").isVisible() && !(await n.locator("#app").isVisible()));
    igual("sin errores sin permiso", nErr, []);
    await n.close();

    /* ----- 2. La lista ----- */
    console.log("   La lista");
    const p = await ctx.newPage();
    const pErr = []; p.on("pageerror", (e) => pErr.push(e.message));
    let pidioTabla = false, idsFca = null;
    await p.route("**/rest/v1/**", (r) => json(r, []));
    await p.route("**/rest/v1/profiles**", (r) => json(r, { is_admin: false }));
    await p.route("**/rest/v1/metropolitano_inscripciones**", (r) => { pidioTabla = true; json(r, []); });
    await p.route("**/rest/v1/rpc/metropolitano_pareo_lista", (r) => json(r, FILAS));
    await p.route("**/functions/v1/licencia-fca", (r) => {
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }, body: "ok" });
      idsFca = JSON.parse(r.request().postData()).ids;
      const lic = {}; idsFca.forEach((id) => { if (FCA[id]) lic[id] = FCA[id]; });
      json(r, { ok: true, fecha: "2026-12-06", licencias: lic });
    });
    await p.goto(BASE + "/metropolitano-pareo.html");
    await p.waitForFunction(() => /lista oficial de la FCA/.test(document.getElementById("fca").textContent), null, { timeout: 15000 });
    cierto("la lista sale de metropolitano_pareo_lista, sin leer la tabla de inscripciones", !pidioTabla);
    igual("a la FCA se le mandan solo los ID FIDE", (idsFca || []).slice().sort(), ["6500170", "6500374", "6544126"]);
    cierto("dice de qué fecha es la lista de la FCA", /6 de diciembre de 2026/.test(await p.textContent("#fca")), await p.textContent("#fca"));
    const botones = await p.$$eval("[data-bajar]", (bs) => bs.map((b) => b.dataset.bajar + ":" + b.textContent.trim()));
    igual("un botón por torneo", botones.map((b) => b.split(":")[0]), ["A", "B", "U14", "BLITZ"]);
    const textoB = (await p.textContent("#t-B")) + " " + (await p.locator("section", { has: p.locator("#t-B") }).textContent());
    cierto("el B: 2 jugadores, 1 con el pago sin verificar, 1 sin carné y 1 sin Elo nacional", /2 jugadores · 1 con el pago sin verificar · 1 sin carné de la FCA · 1 sin Elo nacional/.test(textoB), textoB);
    cierto("lo escrito por la gente va como texto", /Rojas <b>Vega<\/b>/.test(await p.textContent("#torneos")) && (await p.locator("#torneos b").count()) === 0);

    // El Excel: se atrapa lo que se manda a TablaExcel.bajar.
    await p.evaluate(() => { window.__bajados = []; window.TablaExcel.bajar = (nombre, hojas) => window.__bajados.push({ nombre, hojas }); });
    for (const t of ["A", "B", "U14", "BLITZ"]) await p.click(`[data-bajar="${t}"]`);
    const bajados = await p.evaluate(() => window.__bajados);
    igual("cuatro archivos, uno por torneo", bajados.map((b) => b.nombre), ["A", "B", "U14", "Blitz"].map((t) => "Metropolitano 2026 - Metropolitano " + t + " - inscritos para Swiss-Manager.xlsx"));
    cierto("cada uno con una sola hoja «EloCR» y las columnas de la lista de la FCA, en su orden",
      bajados.every((b) => b.hojas.length === 1 && b.hojas[0].nombre === "EloCR" && JSON.stringify(b.hojas[0].filas[0]) === JSON.stringify(COLUMNAS)));
    const hoja = (t) => bajados[["A", "B", "U14", "BLITZ"].indexOf(t)].hojas[0].filas.slice(1);
    igual("el A: el carné de la FCA como texto, nombre de FIDE, «f», el año, la delegación, el Elo nacional y el K de la FCA, el título",
      hoja("A"), [[{ texto: "0001" }, "Mora Solis, Ana", "f", "CRC", "", "Escazú", 2001, 2100, "6500170", 2010, "WFM", 10]]);
    igual("el B: ordenado por Elo y, a igual Elo, por nombre; sin Elo nacional quien la FCA no tiene; la federación de afuera",
      hoja("B"), [["", "Arias, Juan", "m", "GUA", "", "", 1990, "", "6544126", 1700, "", ""], [{ texto: "0003" }, "Rojas <b>Vega</b>, Luis", "m", "CRC", "", "Club Heredia", 1990, 1750, "6500374", 1700, "", 20]]);
    igual("el U14: sin ID FIDE ni Elo, todo vacío menos lo que hay (la delegación antes que el club)",
      hoja("U14"), [["", "Cruz, Eva", "f", "CRC", "", "Pérez Zeledón", 2013, "", "", "", "", ""]]);
    igual("el Blitz: con el Elo de blitz, ordenado por él", hoja("BLITZ").map((f) => [f[1], f[9]]), [["Mora Solis, Ana", 1950], ["Rojas <b>Vega</b>, Luis", 1800]]);
    cierto("en la lista de la pantalla, el carné con sus ceros", /Carné[\s\S]*0003/.test(await p.locator("section", { has: p.locator("#t-B") }).textContent()));

    // Solo con el pago verificado.
    await p.check("#solo-al-dia");
    const textoB2 = await p.locator("section", { has: p.locator("#t-B") }).textContent();
    cierto("con la casilla, el B tiene 1 jugador", /1 jugador(?!es)/.test(textoB2), textoB2);
    await p.evaluate(() => { window.__bajados = []; });
    await p.click('[data-bajar="B"]');
    const b2 = await p.evaluate(() => window.__bajados[0].hojas[0].filas.slice(1).map((f) => f[1]));
    igual("y su Excel deja fuera al del pago sin verificar", b2, ["Arias, Juan"]);

    /* chess-results */
    console.log("   Contra chess-results");
    await p.uncheck("#solo-al-dia");
    await p.waitForFunction(() => /revisado a las/.test((document.getElementById("cr-estado") || {}).textContent || ""), null, { timeout: 15000 });
    cierto("dice a qué hora se revisó, sin doble punto", /revisado a las \d{1,2}:\d{2}\s?[ap]\.\s?m\. Quien/.test(await p.textContent("#cr-estado")), await p.textContent("#cr-estado"));
    igual("a la función se le piden los cuatro torneos, por su número", (pedidosCr[0] && pedidosCr[0].cuerpo.tnrs) || null, [1559854, 1559860, 1559863, 1559867]);
    const hrefs = await p.$$eval("[data-chess-results]", (as) => as.map((a) => a.dataset.chessResults + " " + a.href + " " + a.target));
    igual("el enlace de cada torneo a su página de chess-results, en otra pestaña", hrefs,
      ["A 1559854", "B 1559860", "U14 1559863", "BLITZ 1559867"].map((x) => { const [t, n] = x.split(" "); return t + " https://chess-results.com/tnr" + n + ".aspx?lan=2 _blank"; }));
    const cruce = (t) => p.textContent(`[data-cruce="${t}"]`);
    igual("el A: Ana está, aunque allá su nombre lleve tilde y mayúsculas", await cruce("A"), "En chess-results: 2 cargados · no falta nadie de esta lista · 1 está en chess-results y no en la lista");
    igual("el B: Juan está por su ID FIDE (con otro nombre), falta Luis, y sobra uno", await cruce("B"), "En chess-results: 2 cargados · falta 1 de esta lista · 1 está en chess-results y no en la lista");
    igual("el U14: nadie cargado todavía", await cruce("U14"), "En chess-results: 0 cargados · falta 1 de esta lista");
    cierto("el Blitz: chess-results no contestó y lo dice", /No se pudo leer este torneo en chess-results: chess-results respondió 503/.test(await cruce("BLITZ")), await cruce("BLITZ"));
    const colCr = await p.locator("section", { has: p.locator("#t-B") }).locator("tbody tr").evaluateAll((trs) => trs.map((tr) => tr.cells[2].textContent + ": " + tr.cells[0].textContent));
    igual("en la tabla del B, la columna «Chess-results» con el número inicial o «Falta»", colCr, ["Arias, Juan: Sí, n.º 1", "Rojas <b>Vega</b>, Luis: Falta"]);
    igual("«Bajar solo los que faltan» solo donde ya hay cargados y falta alguien", await p.$$eval("[data-bajar-faltan]", (bs) => bs.map((b) => b.dataset.bajarFaltan + ": " + b.textContent)), ["B: Bajar solo los que faltan en chess-results (1)"]);
    await p.evaluate(() => { window.__bajados = []; });
    await p.click('[data-bajar-faltan="B"]');
    const bf = await p.evaluate(() => window.__bajados[0]);
    igual("y su Excel trae solo a Luis, con el nombre que lo dice", [bf.nombre, bf.hojas[0].filas.slice(1).map((f) => f[1])], ["Metropolitano 2026 - Metropolitano B - faltan en chess-results para Swiss-Manager.xlsx", ["Rojas <b>Vega</b>, Luis"]]);
    cierto("sin notas no hay cuadro de cambios", (await p.locator("#cambios").count()) === 0);
    const sobran = p.locator('[data-sobran="B"]');
    await sobran.locator("summary").click();
    cierto("quién está en chess-results y no en la lista, como texto", /n\.º 2 · Quesada, <i>Pepe<\/i>/.test(await sobran.textContent()) && (await sobran.locator("i").count()) === 0, await sobran.textContent());

    // La lista aparte, de todos los torneos.
    igual("la lista aparte dice cuántos no están y cuántos están en otro torneo", await p.textContent("#cr-sobran-cuenta"),
      "1 no está entre los inscritos (con la inscripción activa y el pago no rechazado) · 1 está inscrito en otro torneo.");
    const aparte = await p.locator("#cr-sobran tbody tr").evaluateAll((trs) => trs.map((tr) => [...tr.cells].map((c) => c.textContent)));
    igual("primero el que no está, después el inscrito en otro torneo, con cuál y su código", aparte, [
      ["Metropolitano B", "2", "Quesada, <i>Pepe</i>", "", "CRC", "", "", "No está"],
      ["Metropolitano A", "2", "Rojas Vega, Luis", "6500374", "CRC", "1700", "", "Inscrito en Metropolitano B y Metropolitano Blitz (MET-0002)"]]);
    cierto("los nombres de chess-results van como texto también ahí", (await p.locator("#cr-sobran i").count()) === 0);
    cierto("la lista aparte va después de los torneos", await p.evaluate(() => !!(document.getElementById("torneos").compareDocumentPosition(document.getElementById("cr-sobran")) & Node.DOCUMENT_POSITION_FOLLOWING)));
    await p.evaluate(() => { window.__bajados = []; });
    await p.click("#cr-sobran-bajar");
    const ba = await p.evaluate(() => window.__bajados[0]);
    igual("su Excel: una hoja con las mismas filas", [ba.nombre, ba.hojas[0].nombre, ba.hojas[0].filas], ["Metropolitano 2026 - en chess-results y no en el sistema.xlsx", "No inscritos", [
      ["Torneo", "No.", "Nombre", "ID FIDE", "Fed", "Elo FIDE", "Título", "En nuestro sistema"],
      ["Metropolitano B", 2, "Quesada, <i>Pepe</i>", "", "CRC", "", "", "No está"],
      ["Metropolitano A", 2, "Rojas Vega, Luis", "6500374", "CRC", 1700, "", "Inscrito en Metropolitano B y Metropolitano Blitz (MET-0002)"]]]);
    const antes = pedidosCr.length;
    await p.click("#cr-revisar");
    await p.waitForFunction((n) => /revisado a las/.test(document.getElementById("cr-estado").textContent), antes);
    cierto("«Volver a revisar chess-results» la pide otra vez", pedidosCr.length === antes + 1);
    igual("sin errores en la página", pErr, []);
    await p.close();

    /* ----- 2a. Cambios para el pareo ----- */
    console.log("   Cambios para el pareo");
    const CON_NOTA = FILAS.concat([fila({ numero: 5, nombre: "Pepe", apellidos: "Quesada <i>", nombre_fide: "Quesada, <i>Pepe</i>", torneos: [], juega: false,
      nota_pareo: "Sacar del <b>B</b>: queda solo como delegado.", nota_pareo_en: "2026-12-23T02:30:00Z" })]);
    const w = await ctx.newPage();
    const wErr = []; w.on("pageerror", (x) => wErr.push(x.message));
    await w.route("**/rest/v1/**", (r) => json(r, []));
    await w.route("**/rest/v1/rpc/metropolitano_pareo_lista", (r) => json(r, CON_NOTA));
    await w.route("**/functions/v1/licencia-fca", (r) => json(r, { ok: true, fecha: null, licencias: {} }));
    await w.goto(BASE + "/metropolitano-pareo.html");
    await w.waitForFunction(() => /aparece en/.test((document.getElementById("cambios") || {}).textContent || ""), null, { timeout: 15000 });
    igual("la nota, con su código, la hora de Costa Rica y dónde sigue en chess-results",
      await w.locator('[data-cambio="5"] p').evaluateAll((ps) => ps.map((x) => x.textContent.replace(/\s/g, " ").replace(/anotado el .*22 de diciembre.*8:30.*/, "anotado OK"))),
      ["Quesada, <i>Pepe</i>", "Sacar del <b>B</b>: queda solo como delegado.", "MET-0005 · anotado OK", "En chess-results aparece en: Metropolitano B (n.º 2)."]);
    cierto("va como texto y antes de los torneos", (await w.locator("#cambios b, #cambios i").count()) === 0
      && await w.evaluate(() => !!(document.getElementById("cambios").compareDocumentPosition(document.getElementById("torneos")) & Node.DOCUMENT_POSITION_FOLLOWING)));
    cierto("en la lista aparte dice que ya no juega, no que está inscrito", /Ya no juega \(MET-0005\)/.test(await w.textContent("#cr-sobran")) && /^1 no está/.test(await w.textContent("#cr-sobran-cuenta")), await w.textContent("#cr-sobran"));
    await w.evaluate(() => { window.__bajados = []; window.TablaExcel.bajar = (nombre, hojas) => window.__bajados.push({ nombre, hojas }); });
    for (const t of ["A", "B", "U14", "BLITZ"]) await w.click(`[data-bajar="${t}"]`);
    cierto("quien ya no juega no entra en ningún Excel", !/Quesada/.test(JSON.stringify(await w.evaluate(() => window.__bajados))));
    igual("sin errores con cambios", wErr, []);
    await w.close();

    /* ----- 2b. La función de chess-results no contesta ----- */
    const f = await ctx.newPage();
    const fErr = []; f.on("pageerror", (x) => fErr.push(x.message));
    await f.route("**/rest/v1/**", (r) => json(r, []));
    await f.route("**/rest/v1/rpc/metropolitano_pareo_lista", (r) => json(r, FILAS));
    await f.route("**/functions/v1/licencia-fca", (r) => json(r, { ok: true, fecha: null, licencias: {} }));
    await f.route("**/functions/v1/metropolitano-chess-results", (r) => r.request().method() === "OPTIONS"
      ? r.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }, body: "ok" })
      : json(r, { ok: false, error: "Solo administración y el equipo organizador del Metropolitano." }, 403));
    await f.goto(BASE + "/metropolitano-pareo.html");
    await f.waitForFunction(() => /No se pudo revisar chess-results/.test((document.getElementById("cr-estado") || {}).textContent || ""), null, { timeout: 15000 });
    cierto("sin chess-results, lo dice con el motivo, y los enlaces y los Excel siguen", /equipo organizador/.test(await f.textContent("#cr-estado")) && (await f.locator("[data-chess-results]").count()) === 4 && (await f.locator("[data-bajar]").count()) === 4 && (await f.locator("[data-bajar-faltan]").count()) === 0 && (await f.locator("#cr-sobran").count()) === 0);
    igual("sin errores sin chess-results", fErr, []);
    await f.close();

    /* ----- 3. La FCA no contesta ----- */
    console.log("   La FCA no contesta");
    const q = await ctx.newPage();
    const qErr = []; q.on("pageerror", (e) => qErr.push(e.message));
    await q.route("**/rest/v1/**", (r) => json(r, []));
    await q.route("**/rest/v1/rpc/metropolitano_pareo_lista", (r) => json(r, FILAS));
    await q.route("**/functions/v1/licencia-fca", (r) => r.request().method() === "OPTIONS"
      ? r.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }, body: "ok" })
      : json(r, { ok: false, error: "La lista de la Federación no contestó." }, 502));
    await q.goto(BASE + "/metropolitano-pareo.html");
    await q.waitForFunction(() => /no contestó/.test(document.getElementById("fca").textContent), null, { timeout: 15000 });
    await q.evaluate(() => { window.__bajados = []; window.TablaExcel.bajar = (nombre, hojas) => window.__bajados.push({ nombre, hojas }); });
    await q.click('[data-bajar="A"]');
    const a2 = await q.evaluate(() => window.__bajados[0].hojas[0].filas[1]);
    cierto("la página lo dice, y el Excel sale igual con el carné, el Elo nacional y el K vacíos", a2[0] === "" && a2[7] === "" && a2[11] === "" && a2[9] === 2010, a2);
    igual("sin errores sin la FCA", qErr, []);
    await q.close();

    /* ----- 4. El enlace sin cuenta ----- */
    console.log("   El enlace sin cuenta");
    const TOKEN = "ab".repeat(32);
    const sinCuenta = await nav.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    await sinCuenta.route("**/functions/v1/metropolitano-chess-results", dobleCr);
    pedidosCr = [];
    const e = await sinCuenta.newPage();
    const eErr = []; e.on("pageerror", (x) => eErr.push(x.message));
    let pidioLista = false, pedidoEnlace = null;
    await e.route("**/rest/v1/**", (r) => json(r, []));
    await e.route("**/rest/v1/rpc/metropolitano_pareo_lista", (r) => { pidioLista = true; json(r, FILAS); });
    await e.route("**/rest/v1/rpc/metropolitano_pareo_lista_enlace", (r) => {
      const cuerpo = JSON.parse(r.request().postData() || "{}");
      pedidoEnlace = { token: cuerpo.p_token, auth: r.request().headers()["authorization"] || "" };
      json(r, cuerpo.p_token === TOKEN ? { ok: true, lista: FILAS.concat([fila({ numero: 5, nombre: "Pepe", apellidos: "Quesada", torneos: [], juega: false, nota_pareo: "Sacar del B." })]) } : { ok: false, error: "enlace" });
    });
    await e.route("**/functions/v1/licencia-fca", (r) => json(r, { ok: true, fecha: null, licencias: {} }));
    await e.goto(BASE + "/metropolitano-pareo-enlace.html#t=" + TOKEN);
    await e.locator("[data-bajar]").first().waitFor({ timeout: 15000 });
    cierto("sin cuenta, la página no manda al login", /metropolitano-pareo-enlace\.html/.test(e.url()), e.url());
    cierto("la lista sale de metropolitano_pareo_lista_enlace con el token, y no de la de cuenta", pedidoEnlace && pedidoEnlace.token === TOKEN && !pidioLista, pedidoEnlace);
    cierto("el pedido va con la clave pública, sin sesión", pedidoEnlace && /^Bearer eyJ/.test(pedidoEnlace.auth) && JSON.parse(Buffer.from(pedidoEnlace.auth.split(".")[1], "base64").toString()).role === "anon");
    cierto("con el enlace, los mismos cuatro torneos", (await e.locator("[data-bajar]").count()) === 4);
    cierto("con el enlace, también los cambios para el pareo", /Sacar del B\./.test(await e.textContent("#cambios")));
    cierto("con el enlace, sin la caja de manejarlo", (await e.locator("#enlace-caja").count()) === 0);
    await e.evaluate(() => { window.__bajados = []; window.TablaExcel.bajar = (nombre, hojas) => window.__bajados.push({ nombre, hojas }); });
    await e.click('[data-bajar="A"]');
    igual("y el Excel sale igual", await e.evaluate(() => window.__bajados[0].hojas[0].filas[1][1]), "Mora Solis, Ana");
    await e.waitForFunction(() => /revisado a las/.test((document.getElementById("cr-estado") || {}).textContent || ""), null, { timeout: 15000 });
    cierto("con el enlace, chess-results se pide con la clave pública y el token", pedidosCr.length >= 1 && pedidosCr[0].cuerpo.token === TOKEN && /^Bearer eyJ/.test(pedidosCr[0].auth), pedidosCr[0] && pedidosCr[0].cuerpo);
    for (const malo of ["#t=" + "cd".repeat(32), "", "#t=corto"]) {
      const g = await sinCuenta.newPage();
      await g.route("**/rest/v1/**", (r) => json(r, []));
      await g.route("**/rest/v1/rpc/metropolitano_pareo_lista_enlace", (r) => json(r, { ok: false, error: "enlace" }));
      await g.goto(BASE + "/metropolitano-pareo-enlace.html" + malo);
      await g.locator("#denegado").waitFor({ state: "visible", timeout: 10000 });
      cierto("con «" + (malo || "sin token") + "», el enlace no sirve y no hay lista", /no sirve/.test(await g.textContent("#denegado")) && !(await g.locator("#app").isVisible()));
      await g.close();
    }
    igual("sin errores con el enlace", eErr, []);
    await sinCuenta.close();

    /* ----- 5. La caja del enlace, con cuenta ----- */
    console.log("   La caja del enlace");
    const caja = async (admin) => {
      const k = await ctx.newPage();
      const kErr = []; k.on("pageerror", (x) => kErr.push(x.message));
      const estado = { encendido: false, creado: null, visto_at: null };
      const llamadas = [];
      await k.route("**/rest/v1/**", (r) => json(r, []));
      await k.route("**/rest/v1/rpc/metropolitano_pareo_lista", (r) => json(r, FILAS));
      await k.route("**/functions/v1/licencia-fca", (r) => json(r, { ok: true, fecha: null, licencias: {} }));
      await k.route("**/rest/v1/rpc/metropolitano_pareo_enlace_estado", (r) => json(r, Object.assign({ puede_manejar: admin }, estado)));
      await k.route("**/rest/v1/rpc/metropolitano_pareo_enlace", (r) => {
        const renovar = JSON.parse(r.request().postData() || "{}").p_renovar;
        llamadas.push(renovar ? "cambiar" : "encender");
        if (!admin) return json(r, { code: "42501", message: "Solo administración" }, 403);
        estado.encendido = true; estado.creado = "2026-12-09T15:00:00Z";
        json(r, { token: (renovar ? "cd" : "ab").repeat(32), creado: estado.creado, visto_at: null });
      });
      await k.route("**/rest/v1/rpc/metropolitano_pareo_enlace_apagar", (r) => { llamadas.push("apagar"); estado.encendido = false; json(r, null); });
      await k.goto(BASE + "/metropolitano-pareo.html");
      await k.locator("#enlace-caja").waitFor({ state: "visible", timeout: 15000 });
      return { k, kErr, llamadas };
    };
    const ad = await caja(true);
    const k = ad.k;
    await k.evaluate(() => { navigator.clipboard.writeText = (t) => { window.__copiado = t; return Promise.resolve(); }; });
    cierto("apagado, lo dice", /Apagado/.test(await k.textContent("#enlace-situacion")));
    cierto("administración ve «Encender y copiar» y no «Cambiar» ni «Apagar» todavía",
      await k.locator("#enlace-encender").isVisible() && !(await k.locator("#enlace-cambiar").isVisible()) && !(await k.locator("#enlace-apagar").isVisible()));
    await k.click("#enlace-encender");
    await k.waitForFunction(() => /Encendido/.test(document.getElementById("enlace-situacion").textContent));
    const copiado = await k.evaluate(() => window.__copiado);
    igual("copia el enlace con el token detrás del #", copiado, BASE.replace(/\/$/, "") + "/metropolitano-pareo-enlace.html#t=" + "ab".repeat(32));
    cierto("y lo muestra en el cuadro", (await k.inputValue("#enlace-url")) === copiado);
    cierto("encendido: «Copiar», «Cambiar» y «Apagar»", /^Copiar el enlace$/.test((await k.textContent("#enlace-encender")).trim()) && await k.locator("#enlace-cambiar").isVisible() && await k.locator("#enlace-apagar").isVisible());
    await k.click("#enlace-cambiar");
    await k.getByRole("button", { name: "Cambiar el enlace" }).last().click();
    await k.waitForFunction(() => /anterior ya no sirve/.test(document.getElementById("enlace-copiado").textContent));
    cierto("cambiarlo pide confirmación y copia el nuevo", ad.llamadas.includes("cambiar") && /#t=(cd){32}$/.test(await k.evaluate(() => window.__copiado)));
    await k.click("#enlace-apagar");
    await k.getByRole("button", { name: "Apagar el enlace" }).last().click();
    await k.waitForFunction(() => /Apagado/.test(document.getElementById("enlace-situacion").textContent));
    cierto("apagarlo pide confirmación, y queda apagado sin el cuadro", ad.llamadas.includes("apagar") && !(await k.locator("#enlace-url-caja").isVisible()));
    igual("sin errores en la caja", ad.kErr, []);
    await k.close();
    const eq = await caja(false);
    cierto("el resto del equipo ve el estado, sin botones", /Apagado/.test(await eq.k.textContent("#enlace-situacion")) && !(await eq.k.locator("#enlace-acciones").isVisible()) && await eq.k.locator("#enlace-solo-admin").isVisible());
    await eq.k.close();

    /* ----- 6. Celular ----- */
    const m = await nav.newContext({ viewport: { width: 375, height: 812 }, serviceWorkers: "block" });
    await m.route("**/functions/v1/metropolitano-chess-results", dobleCr);
    const c = await m.newPage();
    await c.route("**/rest/v1/**", (r) => json(r, []));
    await c.route("**/rest/v1/rpc/metropolitano_pareo_lista", (r) => json(r, FILAS));
    await c.route("**/functions/v1/licencia-fca", (r) => json(r, { ok: true, fecha: null, licencias: {} }));
    await c.goto(BASE + "/metropolitano-pareo.html");
    await c.locator("[data-bajar]").first().waitFor({ timeout: 15000 });
    cierto("en el celular, sin barra de lado", await c.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await m.close();
  } finally {
    await nav.close();
  }
  console.log(fallas ? `\n✗ ${fallas} falla(s).` : "\n✓ Todo bien.");
  process.exit(fallas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
