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
 *   - lo escrito por la gente va como texto.
 *
 * Ver «La lista para el pareo» en docs/decisiones/cuentas-y-formularios.md.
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
const COLUMNAS = ["ID_No", "Name", "Sex", "Fed", "Clubnumber", "ClubName", "Birthday", "Rtg_Nat", "Fide_No", "Rtg_Int", "Title", "K"];

(async () => {
  const nav = await chromium.launch();
  try {
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    const json = (r, cuerpo, status) => r.fulfill({ status: status || 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(cuerpo) });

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
    igual("sin errores en la página", pErr, []);
    await p.close();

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

    /* ----- 4. Celular ----- */
    const m = await nav.newContext({ viewport: { width: 375, height: 812 }, serviceWorkers: "block" });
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
