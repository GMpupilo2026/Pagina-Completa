#!/usr/bin/env node
/* Verifica la página de tesorería del Metropolitano 2026
 * (metropolitano-tesoreria.html, js/metropolitano-tesoreria.js).
 *
 * Con un doble de Supabase (nunca la base real):
 *   - sin permiso (la base contesta 42501) sale el candado;
 *   - con permiso, los pagos van por envío (la delegación junta), con el
 *     monto, el método, la referencia y la fecha y la hora del depósito en hora
 *     de Costa Rica, el comprobante para ver y bajar, y el detalle de cada
 *     persona; lo escrito por la gente va como texto;
 *   - los filtros (sin visto bueno, buscar, mostrar anuladas);
 *   - el visto bueno llama a metropolitano_tesoreria_revisar con el envío;
 *   - el Excel y el .zip de los comprobantes;
 *   - la lista de tesorería solo la ve administración, y agregar va por correo.
 *
 * Ver «La página de tesorería» en docs/decisiones/cuentas-y-formularios.md.
 *
 *   node herramientas/verificar-metropolitano-tesoreria.js   (con el sitio en BASE_URL o en el 8777)
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require("./lib/playwright-con-sesion");

const RAIZ = path.join(__dirname, "..");
const BASE = process.env.BASE_URL || "http://localhost:8777";
let fallas = 0;
const cierto = (n, c, extra) => { if (c) console.log("  ✓ " + n); else { fallas++; console.log("  ✗ " + n + (extra !== undefined ? "\n      " + JSON.stringify(extra).slice(0, 600) : "")); } };
const igual = (n, a, b) => cierto(n, JSON.stringify(a) === JSON.stringify(b), { obtenido: a, esperado: b });

const base = { estado: "activa", sexo: "m", documento_tipo: "cedula", origen: "cr", pais_residencia: "Costa Rica", torneos: ["A"], titulo: null, parqueo: false, parqueo_dias: [],
  parqueo_usd: 0, comidas_usd: 0, hospedaje: false, iva_usd: 0, codigo_descuento: null, descuento_pct: null, descuento_aplica: null, factura: null, nota_organizacion: null,
  revisado_en: null, creado: "2026-11-27T20:00:00Z", tesoreria_revisado_en: null, tesoreria_nota: null, tesoreria_revisado_por: null, pago_hora: null, pago_fecha: null };
const FILAS = [
  Object.assign({}, base, { id: "a1", numero: 12, grupo: "g1", delegacion: "Club <b>Heredia</b>", es_delegado: true, rol: "delegado", nombre: "Carlos", apellidos: "Rojas Vega",
    documento: "4-0123-0456", correo: "carlos@ejemplo.com", telefono: "+506 7000 0000", torneos: [], monto_usd: 0, monto_crc: 0, pago_metodo: "dolares", pago_referencia: "BCR-998877",
    pago_fecha: "2026-11-27", pago_hora: "14:30:00", pago_estado: "por_revisar", comprobante: "comprobante/abcdef12/pago.png",
    factura: { tipo: "juridica", identificacion: "3002291916", nombre: "Club Heredia", correo: "facturas@club.cr", provincia: "Heredia", canton: "Heredia", distrito: "Heredia", senas: "Frente al parque" } }),
  Object.assign({}, base, { id: "a2", numero: 13, grupo: "g1", delegacion: "Club <b>Heredia</b>", es_delegado: false, rol: "jugador", sexo: "f", nombre: "Andrea", apellidos: "Mora Solís",
    documento: "1-1111-2222", correo: null, telefono: null, monto_usd: 45, monto_crc: 20700, pago_metodo: "dolares", pago_referencia: "BCR-998877", pago_fecha: "2026-11-27", pago_hora: "14:30:00",
    pago_estado: "por_revisar", comprobante: null, parqueo: true, parqueo_dias: ["2026-12-26", "2026-12-27"], parqueo_usd: 6.52, codigo_descuento: "MET-ABCD-EFGH", descuento_pct: 20 }),
  Object.assign({}, base, { id: "b1", numero: 14, grupo: null, delegacion: null, es_delegado: false, rol: "jugador", sexo: "f", nombre: "Ana", apellidos: "Quesada", documento: "2-2222-3333",
    correo: "ana@ejemplo.com", telefono: "+506 8888 1111", monto_usd: 45, monto_crc: 20700, pago_metodo: "sinpe", pago_referencia: "SINPE 5544", pago_fecha: "2026-11-26", pago_hora: "09:05:00",
    pago_estado: "verificado", comprobante: "comprobante/12345678/sinpe.png", tesoreria_revisado_en: "2026-11-28T15:00:00Z", tesoreria_revisado_por: "Tesorero FCA" }),
  Object.assign({}, base, { id: "c1", numero: 15, grupo: null, delegacion: null, es_delegado: false, rol: "jugador", nombre: "Luis", apellidos: "Anulado", documento: "3-3333-4444",
    correo: "luis@ejemplo.com", telefono: "+506 8888 2222", monto_usd: 45, monto_crc: 20700, pago_metodo: "colones", pago_referencia: "X", pago_estado: "rechazado", estado: "anulada", comprobante: "comprobante/87654321/x.png" }),
];

(async () => {
  const nav = await chromium.launch();
  try {
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", acceptDownloads: true });

    // 1. Sin permiso: la base contesta 42501 y sale el candado.
    console.log("   Sin permiso");
    const n = await ctx.newPage();
    const nErr = []; n.on("pageerror", (e) => nErr.push(e.message));
    await n.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
    await n.route("**/rest/v1/rpc/metropolitano_tesoreria_pagos", (r) => r.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ code: "42501", message: "Esta página es de tesorería del Metropolitano." }) }));
    await n.goto(BASE + "/metropolitano-tesoreria.html");
    await n.locator("#denegado").waitFor({ state: "visible", timeout: 10000 });
    cierto("sin permiso, el candado y nada de los pagos", await n.locator("#denegado").isVisible() && !(await n.locator("#app").isVisible()));
    igual("sin errores sin permiso", nErr, []);
    await n.close();

    // 2. Tesorería (no administración): ve los pagos, no la lista de tesorería.
    console.log("   Tesorería");
    const t = await ctx.newPage();
    const tErr = []; t.on("pageerror", (e) => tErr.push(e.message));
    let revisado = null;
    await t.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
    await t.route("**/rest/v1/rpc/metropolitano_tesoreria_pagos", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(FILAS) }));
    await t.route("**/rest/v1/rpc/metropolitano_tesoreria_ver", (r) => r.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ code: "42501", message: "Solo administración" }) }));
    await t.route("**/rest/v1/rpc/metropolitano_tesoreria_revisar", (r) => { revisado = JSON.parse(r.request().postData());
      r.fulfill({ contentType: "application/json", body: JSON.stringify(["a1", "a2"].map((id) => ({ id, tesoreria_revisado_en: "2026-11-28T16:00:00Z", tesoreria_nota: revisado.p_nota, tesoreria_revisado_por: "Tesorero FCA" }))) }); });
    await t.route("**/storage/v1/object/**", (r) => r.fulfill({ contentType: "image/png", body: fs.readFileSync(path.join(RAIZ, "img", "fca-logo.png")) }));
    await t.goto(BASE + "/metropolitano-tesoreria.html");
    await t.locator("#envios article").first().waitFor({ timeout: 10000 });
    igual("los pagos van por envío: la delegación junta y la persona sola (la anulada no se ve)", await t.locator("#envios article").count(), 2);
    const del = t.locator('#envios article[data-envio="g1"]');
    const td = await del.textContent();
    cierto("el envío de la delegación dice sus códigos, la delegación como texto y cuántas personas", /MET-0012, MET-0013 · Delegación Club <b>Heredia<\/b> \(2 personas\)/.test(td), td.slice(0, 200));
    cierto("con el monto en dólares y en colones, el método y la referencia", /\$45\.00 · ₡20\s?700/.test(td) && /Transferencia en dólares/.test(td) && /BCR-998877/.test(td), td.slice(0, 600));
    cierto("y la fecha y la hora del depósito, en hora de Costa Rica", /27 de noviembre de 2026, 2:30\s?p\.\s?m\./.test(td), td.slice(0, 600));
    cierto("el comprobante se puede abrir y descargar", (await del.locator("text=⬇ Descargar").count()) >= 1);
    cierto("con los datos de la factura electrónica", /Factura electrónica/.test(td) && /3002291916/.test(td) && /Frente al parque/.test(td));
    await del.locator("details > summary").click();
    const det = await del.locator("details").textContent();
    cierto("y el detalle de cada persona: documento, lo que pidió (con su parqueo) y su monto", /Andrea Mora Solís/.test(det) && /1-1111-2222/.test(det) && /Parqueo 2 día\(s\): \$6\.52/.test(det) && /Metropolitano A/.test(det), det.slice(0, 500));
    cierto("el código de descuento se dice", /MET-ABCD-EFGH \(20 %, MET-0013\)/.test(td));
    cierto("tesorería no ve la lista de quién es de tesorería", !(await t.locator("#lista-tesoreria").isVisible()));
    const cif = await t.textContent("#cifras");
    cierto("las cifras: envíos con pago, por revisar, verificados y con visto bueno", /Envíos con pago2/.test(cif) && /Por revisar1/.test(cif) && /Verificados1/.test(cif) && /Con visto bueno de tesorería1/.test(cif), cif);
    // Filtros.
    await t.selectOption("#f-tesoreria", "sin");
    igual("«Sin visto bueno» deja solo la delegación", await t.locator("#envios article").count(), 1);
    await t.selectOption("#f-tesoreria", "");
    await t.fill("#f-texto", "sinpe 5544");
    igual("se busca por la referencia", await t.locator("#envios article").count(), 1);
    await t.fill("#f-texto", "");
    await t.check("#f-anuladas");
    igual("y con «Mostrar las anuladas» sale también la anulada", await t.locator("#envios article").count(), 3);
    await t.uncheck("#f-anuladas");
    // El visto bueno.
    await del.locator("[data-visto-bueno]").check();
    await del.locator("[data-nota-tesoreria]").fill("Visto en el estado de cuenta del BCR");
    await del.locator("button:has-text('Guardar')").click();
    await t.waitForFunction(() => /✓ Visto bueno de tesorería/.test(document.querySelector('#envios article[data-envio="g1"]').textContent));
    igual("el visto bueno llama a metropolitano_tesoreria_revisar con el envío (quien tiene el comprobante)", revisado, { p_id: "a1", p_revisado: true, p_nota: "Visto en el estado de cuenta del BCR" });
    cierto("y la tarjeta lo dice, con quién y cuándo", /Visto bueno de Tesorero FCA el/.test(await t.locator('#envios article[data-envio="g1"]').textContent()));
    // El Excel.
    const [xl] = await Promise.all([t.waitForEvent("download"), t.click("#bajar-excel")]);
    const xlsx = fs.readFileSync(await xl.path()).toString("utf8");
    cierto("el Excel trae una fila por persona con la fecha y la hora del depósito y el visto bueno", xl.suggestedFilename() === "Metropolitano 2026 - pagos para tesorería.xlsx"
      && /Hora del depósito/.test(xlsx) && /14:30/.test(xlsx) && /Mora Solís/.test(xlsx) && /BCR-998877/.test(xlsx), xl.suggestedFilename());
    // El .zip de los comprobantes.
    const [zp] = await Promise.all([t.waitForEvent("download"), t.click("#bajar-zip")]);
    const zb = fs.readFileSync(await zp.path());
    cierto("el .zip trae un comprobante por envío, con el código y el nombre", zb.slice(0, 2).toString() === "PK" && zb.includes("MET-0012 - Rojas-Vega-Carlos - comprobante.png")
      && zb.includes("MET-0014 - Quesada-Ana - comprobante.png") && !zb.includes("Anulado"), zp.suggestedFilename());
    igual("sin errores en la página de tesorería", tErr, []);
    await t.close();

    // 3. Administración: ve la lista de tesorería y agrega por correo.
    console.log("   Administración");
    const a = await ctx.newPage();
    const aErr = []; a.on("pageerror", (e) => aErr.push(e.message));
    let agregado = null; const invitaciones = [];
    await a.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
    await a.route("**/rest/v1/rpc/metropolitano_tesoreria_pagos", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(FILAS) }));
    await a.route("**/rest/v1/rpc/metropolitano_tesoreria_ver", (r) => r.fulfill({ contentType: "application/json",
      body: JSON.stringify(agregado ? [{ persona_id: "p1", nombre: "Tesorero FCA", correo: agregado.correo, agregado_en: "2026-11-28T16:00:00Z" }] : []) }));
    // La invitación va por la Edge Function: crea la cuenta si no existe y le manda el correo.
    await a.route("**/functions/v1/metropolitano-tesoreria-invitar", (r) => {
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }, body: "ok" });
      const b = JSON.parse(r.request().postData()); invitaciones.push(b); if (!agregado) agregado = b;
      r.fulfill({ contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ ok: true, nueva: invitaciones.length === 1, correo_enviado: true, con_contrasena: invitaciones.length === 1 }) }); });
    await a.goto(BASE + "/metropolitano-tesoreria.html");
    await a.locator("#lista-tesoreria").waitFor({ state: "visible", timeout: 10000 });
    cierto("administración ve «Quién es de tesorería», todavía vacío", /Todavía no hay nadie/.test(await a.textContent("#tesoreria-personas")));
    await a.fill("#tesoreria-nombre", "Tesorero FCA");
    await a.fill("#tesoreria-correo", "tesoreria@fcacostarica.com");
    await a.click("#tesoreria-agregar button[type=submit]");
    await a.waitForFunction(() => /Tesorero FCA/.test(document.getElementById("tesoreria-personas").textContent));
    igual("agregar un correo (con o sin cuenta) llama a la invitación con el correo y el nombre", agregado, { correo: "tesoreria@fcacostarica.com", nombre: "Tesorero FCA" });
    cierto("y dice que se creó la cuenta y le llegó la invitación con su usuario y una contraseña provisional", /Se creó su cuenta y quedó en tesorería\. Le llegó la invitación a tesoreria@fcacostarica\.com, con su usuario y una contraseña provisional/.test(await a.textContent("body")));
    await a.click("#tesoreria-personas button:has-text('Reenviar la invitación')");
    await a.waitForFunction(() => /Quedó en tesorería\. Le llegó la invitación/.test(document.body.textContent));
    igual("«Reenviar la invitación» la vuelve a mandar al mismo correo", invitaciones[1], { correo: "tesoreria@fcacostarica.com", nombre: "" });
    cierto("y la persona sale en la lista, con su botón para quitarla", (await a.locator("#tesoreria-personas button:has-text('Quitar')").count()) === 1);
    igual("sin errores en administración", aErr, []);
    await a.close();
  } finally {
    await nav.close();
  }
  console.log(fallas ? "\n" + fallas + " comprobación(es) fallaron." : "\nTodo bien.");
  process.exit(fallas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
