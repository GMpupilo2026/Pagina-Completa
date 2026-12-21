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
 *   - «Debe calzar con el comprobante»: el monto en la moneda del método y qué
 *     está pagando cada persona (el precio de PayPal con su comisión, el
 *     parqueo, el código de descuento), con el total igual al guardado;
 *   - el comprobante se abre en una ventana encima de la página y se cierra
 *     sin salir de ella;
 *   - los filtros (sin visto bueno, buscar, mostrar anuladas);
 *   - el visto bueno llama a metropolitano_tesoreria_revisar con el envío;
 *   - el estado del pago lo cambia tesorería para todo el envío; rechazar pide
 *     el motivo (le llega a la persona);
 *   - un envío sin comprobante se lo adjunta a mano: sube el archivo y llama a
 *     metropolitano_tesoreria_comprobante; cambiarlo es solo de administración;
 *   - varios comprobantes por envío (si pagaron por separado): «Agregar otro
 *     comprobante» los suma con quién y cuándo, el .zip los trae todos y
 *     administración quita uno agregado;
 *   - corregir a mano los datos del cobro (depósito, monto por persona, motivo);
 *   - sumar días de parqueo a quien ya tiene (los que le faltan, el lleno no,
 *     con la estimación del cobro y el motivo);
 *   - el Excel y el .zip de los comprobantes (con los días de parqueo);
 *   - la revisión de pagos en Excel: la más nueva, con la fecha de sus datos, y
 *     sin archivo la sección no se ve;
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
    pago_estado: "por_revisar", comprobante: null, parqueo: true, parqueo_dias: ["2026-12-26", "2026-12-27"], parqueo_usd: 6.52, placa: "BCD123", placa2: "MOT456", codigo_descuento: "MET-ABCD-EFGH", descuento_pct: 20 }),
  Object.assign({}, base, { id: "b1", numero: 14, grupo: null, delegacion: null, es_delegado: false, rol: "jugador", sexo: "f", nombre: "Ana", apellidos: "Quesada", documento: "2-2222-3333", torneos: ["B"],
    correo: "ana@ejemplo.com", telefono: "+506 8888 1111", monto_usd: 45, monto_crc: 20700, pago_metodo: "sinpe", pago_referencia: "SINPE 5544", pago_fecha: "2026-11-26", pago_hora: "09:05:00",
    pago_estado: "verificado", comprobante: "comprobante/12345678/sinpe.png", tesoreria_revisado_en: "2026-11-28T15:00:00Z", tesoreria_revisado_por: "Tesorero FCA" }),
  Object.assign({}, base, { id: "d1", numero: 16, grupo: null, delegacion: null, es_delegado: false, rol: "jugador", nombre: "Gustavo", apellidos: "Paypal", documento: "1-1036-0681", torneos: ["B"],
    correo: "g@ejemplo.com", telefono: "+506 8630 0000", monto_usd: 47.93, monto_crc: 22048, pago_metodo: "paypal", pago_referencia: "9JT066982F109064Y", pago_fecha: "2026-11-06", pago_hora: "14:29:00",
    pago_estado: "por_revisar", comprobante: "comprobante/aaaa1111/paypal.png" }),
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
    cierto("sin permiso, no dice que la base falló", !(await n.locator("#fallo").isVisible()));
    igual("sin errores sin permiso", nErr, []);
    await n.close();

    // 1b. La base falla con otro error: se dice, sin el candado de «no tienes permiso».
    const f = await ctx.newPage();
    await f.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
    await f.route("**/rest/v1/rpc/metropolitano_tesoreria_pagos", (r) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ code: "54023", message: "cannot pass more than 100 arguments to a function" }) }));
    await f.goto(BASE + "/metropolitano-tesoreria.html");
    await f.locator("#fallo, #denegado").filter({ visible: true }).first().waitFor({ timeout: 10000 });
    cierto("si la base falla, lo dice y no muestra el candado", await f.locator("#fallo").isVisible() && !(await f.locator("#denegado").isVisible()) && !(await f.locator("#app").isVisible()));
    cierto("y trae el detalle del error", /54023/.test(await f.textContent("#fallo-detalle")));
    await f.close();

    // 2. Tesorería (no administración): ve los pagos, no la lista de tesorería.
    console.log("   Tesorería");
    const t = await ctx.newPage();
    const tErr = []; t.on("pageerror", (e) => tErr.push(e.message));
    let revisado = null, pagoPedido = null;
    await t.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
    await t.route("**/rest/v1/rpc/metropolitano_tesoreria_pagos", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(FILAS) }));
    await t.route("**/rest/v1/rpc/metropolitano_tesoreria_ver", (r) => r.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ code: "42501", message: "Solo administración" }) }));
    await t.route("**/rest/v1/rpc/metropolitano_tesoreria_revisar", (r) => { revisado = JSON.parse(r.request().postData());
      r.fulfill({ contentType: "application/json", body: JSON.stringify(["a1", "a2"].map((id) => ({ id, tesoreria_revisado_en: "2026-11-28T16:00:00Z", tesoreria_nota: revisado.p_nota, tesoreria_revisado_por: "Tesorero FCA" }))) }); });
    await t.route("**/rest/v1/rpc/metropolitano_tesoreria_pago", (r) => { pagoPedido = JSON.parse(r.request().postData());
      r.fulfill({ contentType: "application/json", body: JSON.stringify(["a1", "a2"].map((id) => ({ id, pago_estado: pagoPedido.p_pago_estado, nota_organizacion: pagoPedido.p_motivo, revisado_en: "2026-11-29T21:00:00Z" }))) }); });
    let cobroPedido = null;
    await t.route("**/rest/v1/rpc/metropolitano_tesoreria_cobro", (r) => { cobroPedido = JSON.parse(r.request().postData());
      r.fulfill({ contentType: "application/json", body: JSON.stringify([{ id: "b1", pago_metodo: cobroPedido.p_metodo, pago_referencia: cobroPedido.p_referencia, pago_fecha: cobroPedido.p_fecha,
        pago_hora: cobroPedido.p_hora + ":00", monto_usd: cobroPedido.p_montos[0].usd, monto_crc: cobroPedido.p_montos[0].crc, pago_estado: "verificado",
        cobro_a_mano: { por: "u-tes", en: "2026-11-29T22:00:00Z", motivo: cobroPedido.p_motivo, por_nombre: "Tesorero FCA" } }]) }); });
    await t.route("**/rest/v1/rpc/metropolitano_parqueo_ver", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ disponible: true, precio_crc_dia: 1500, precio_usd_dia: 3.26,
      dias: [{ dia: "2026-12-26", quedan: 10 }, { dia: "2026-12-27", quedan: 10 }, { dia: "2026-12-28", quedan: 4 }, { dia: "2026-12-29", quedan: 9 }, { dia: "2026-12-30", quedan: 0 }] }) }));
    let parqueoPedido = null;
    await t.route("**/rest/v1/rpc/metropolitano_tesoreria_parqueo", (r) => { parqueoPedido = JSON.parse(r.request().postData());
      r.fulfill({ contentType: "application/json", body: JSON.stringify({ id: "a2", parqueo_dias: ["2026-12-26", "2026-12-27", "2026-12-28"], parqueo_usd: 9.78, monto_usd: 48.26, monto_crc: 22200,
        pago_estado: "por_revisar", sumado_usd: 3.26, sumado_crc: 1500, cobro_a_mano: { por: "u-tes", en: "2026-12-17T22:00:00Z", motivo: "Parqueo: se sumó el 28/12. " + parqueoPedido.p_motivo, por_nombre: "Tesorero FCA" } }) }); });
    await t.route("**/storage/v1/object/**", (r) => r.fulfill({ contentType: "image/png", body: fs.readFileSync(path.join(RAIZ, "img", "fca-logo.png")) }));
    let bajada = null;
    await t.route("**/storage/v1/object/list/metropolitano-tesoreria", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify([
      { name: "revision-de-pagos_2026-12-17_0900.xlsx", metadata: { size: 1000000 } }, { name: "revision-de-pagos_2026-12-18_2220.xlsx", metadata: { size: 15558439 } }, { name: "otra-cosa.xlsx", metadata: { size: 5 } }]) }));
    await t.route("**/storage/v1/object/metropolitano-tesoreria/**", (r) => { bajada = r.request().url(); r.fulfill({ contentType: "application/octet-stream", body: "xlsx" }); });
    await t.goto(BASE + "/metropolitano-tesoreria.html");
    await t.locator("#envios article").first().waitFor({ timeout: 10000 });
    // La revisión de pagos en Excel: la más nueva, con la fecha de sus datos.
    await t.locator("#revision").waitFor({ state: "visible", timeout: 10000 });
    cierto("la revisión en Excel dice de cuándo son los datos y cuánto pesa", /18 de diciembre de 2026, 10:20\s?p\.\s?m\./.test(await t.textContent("#revision-fecha")) && /15,6 MB/.test(await t.textContent("#bajar-revision")), await t.textContent("#revision"));
    const [rev] = await Promise.all([t.waitForEvent("download"), t.click("#bajar-revision")]);
    cierto("y baja la más nueva, con su nombre", /revision-de-pagos_2026-12-18_2220\.xlsx/.test(bajada || "") && rev.suggestedFilename() === "Metropolitano 2026 - revision de pagos 2026-12-18.xlsx", [bajada, rev.suggestedFilename()]);
    igual("los pagos van por envío: la delegación junta y las personas solas (la anulada no se ve)", await t.locator("#envios article").count(), 3);
    const del = t.locator('#envios article[data-envio="g1"]');
    const td = await del.textContent();
    cierto("el envío de la delegación dice sus códigos, la delegación como texto y cuántas personas", /MET-0012, MET-0013 · Delegación Club <b>Heredia<\/b> \(2 personas\)/.test(td), td.slice(0, 200));
    cierto("con el monto en dólares y en colones, el método y la referencia", /\$45\.00/.test(td) && /Equivale a ₡20\s?700/.test(td) && /Transferencia en dólares/.test(td) && /BCR-998877/.test(td), td.slice(0, 600));
    // Lo que debe calzar: el monto en la moneda del método y qué está pagando.
    const cot = (clave) => t.locator('#envios article[data-envio="' + clave + '"] [data-cotejo]');
    igual("con transferencia en dólares, lo que debe calzar va en dólares", await cot("g1").locator("[data-esperado]").textContent(), "$45.00");
    const cotDel = await cot("g1").textContent();
    cierto("la delegación dice qué paga cada persona: el torneo, el parqueo y el código de descuento, con su subtotal", /MET-0013 · Andrea Mora Solís/.test(cotDel) && /Metropolitano A\$75\.00/.test(cotDel)
      && /Parqueo, 2 días\$6\.52/.test(cotDel) && /Código de descuento MET-ABCD-EFGH \(−20 %\)−\$36\.52/.test(cotDel) && /Subtotal de Andrea\$45\.00/.test(cotDel) && /Total del envío\$45\.00/.test(cotDel), cotDel);
    igual("con SINPE, lo que debe calzar va en colones", (await cot("b1").locator("[data-esperado]").textContent()).replace(/\s/g, " "), "₡20 700");
    const cotS = await cot("b1").textContent();
    cierto("y el desglose suma lo mismo en colones", /Metropolitano B\$45\.00/.test(cotS) && /Total del envío\$45\.00 = ₡20\s?700/.test(cotS), cotS);
    const cotPP = await cot("d1").textContent();
    cierto("con PayPal, el precio con su comisión, y se explica", /Metropolitano B · precio de PayPal \(\$45 \+ comisión\)\$47\.93/.test(cotPP) && /Total del envío\$47\.93/.test(cotPP)
      && /ya trae la comisión/.test(cotPP) && !/Ajuste|Descuento sobre/.test(cotPP), cotPP);
    // El comprobante se abre encima de la página y se cierra sin salir de ella.
    const antesUrl = t.url(), paginas = ctx.pages().length;
    const abrirComp = () => t.locator('#envios article[data-envio="d1"] a[aria-haspopup="dialog"]').click();
    await t.waitForSelector('#envios article[data-envio="d1"] a[aria-haspopup="dialog"]');
    await abrirComp();
    const vent = t.locator("dialog.adjunto-ventana");
    await vent.waitFor({ state: "visible", timeout: 5000 });
    cierto("el comprobante se abre en una ventana encima, con la imagen y su título", await vent.evaluate((d) => d.open && d.matches(":modal") && !!d.querySelector("img[src^='blob:']"))
      && /Comprobante · MET-0016 Gustavo Paypal/.test(await vent.textContent()));
    igual("sin abrir otra pestaña ni salir de la página", [t.url(), ctx.pages().length], [antesUrl, paginas]);
    await vent.locator("[data-ajustar]").click();
    cierto("«Ver en tamaño real» agranda la imagen", (await vent.locator("[data-ajustar]").getAttribute("aria-pressed")) === "true" && /max-w-none/.test(await vent.locator("img").getAttribute("class")));
    await t.keyboard.press("Escape");
    await vent.waitFor({ state: "hidden", timeout: 5000 });
    cierto("Esc la cierra y la página sigue ahí", !(await vent.evaluate((d) => d.open)) && t.url() === antesUrl && (await t.locator("#envios article").count()) === 3);
    await abrirComp();
    await vent.waitFor({ state: "visible", timeout: 5000 });
    await vent.locator("[data-cerrar]").click();
    await vent.waitFor({ state: "hidden", timeout: 5000 });
    cierto("y también el botón «Cerrar»", !(await vent.evaluate((d) => d.open)));
    cierto("y la fecha y la hora del depósito, en hora de Costa Rica", /27 de noviembre de 2026, 2:30\s?p\.\s?m\./.test(td), td.slice(0, 600));
    cierto("el comprobante se puede abrir y descargar", (await del.locator("text=⬇ Descargar").count()) >= 1);
    cierto("con los datos de la factura electrónica", /Factura electrónica/.test(td) && /3002291916/.test(td) && /Frente al parque/.test(td));
    await del.locator("details:not([data-corregir-cobro]):not([data-sumar-parqueo]) > summary").click();
    const det = await del.locator("details:not([data-corregir-cobro]):not([data-sumar-parqueo])").textContent();
    cierto("y el detalle de cada persona: documento, lo que pidió (con su parqueo) y su monto", /Andrea Mora Solís/.test(det) && /1-1111-2222/.test(det) && /Parqueo 2 día\(s\): \$6\.52/.test(det) && /Metropolitano A/.test(det), det.slice(0, 500));
    cierto("tesorería no ve la lista de quién es de tesorería", !(await t.locator("#lista-tesoreria").isVisible()));
    const cif = await t.textContent("#cifras");
    cierto("las cifras: envíos con pago, por revisar, verificados y con visto bueno", /3Envíos con pago/.test(cif) && /2Por revisar/.test(cif) && /1Verificados/.test(cif) && /1Con visto bueno de tesorería/.test(cif), cif);
    // Filtros.
    await t.selectOption("#f-tesoreria", "sin");
    igual("«Sin visto bueno» deja la delegación y el de PayPal", await t.locator("#envios article").count(), 2);
    await t.selectOption("#f-tesoreria", "");
    await t.fill("#f-texto", "sinpe 5544");
    igual("se busca por la referencia", await t.locator("#envios article").count(), 1);
    await t.fill("#f-texto", "");
    await t.check("#f-anuladas");
    igual("y con «Mostrar las anuladas» sale también la anulada", await t.locator("#envios article").count(), 4);
    await t.uncheck("#f-anuladas");
    // El visto bueno.
    await del.locator("[data-visto-bueno]").check();
    await del.locator("[data-nota-tesoreria]").fill("Visto en el estado de cuenta del BCR");
    await del.locator("button:text-is('Guardar')").click();
    await t.waitForFunction(() => /✓ Visto bueno de tesorería/.test(document.querySelector('#envios article[data-envio="g1"]').textContent));
    igual("el visto bueno llama a metropolitano_tesoreria_revisar con el envío (quien tiene el comprobante)", revisado, { p_id: "a1", p_revisado: true, p_nota: "Visto en el estado de cuenta del BCR" });
    cierto("y la tarjeta lo dice, con quién y cuándo", /Visto bueno de Tesorero FCA el/.test(await t.locator('#envios article[data-envio="g1"]').textContent()));
    // El Excel.
    const [xl] = await Promise.all([t.waitForEvent("download"), t.click("#bajar-excel")]);
    const xlsx = fs.readFileSync(await xl.path()).toString("utf8");
    cierto("el Excel trae una fila por persona con la fecha y la hora del depósito y el visto bueno", xl.suggestedFilename() === "Metropolitano 2026 - pagos para tesoreria.xlsx"
      && /Hora del depósito/.test(xlsx) && /14:30/.test(xlsx) && /Mora Solís/.test(xlsx) && /BCR-998877/.test(xlsx), xl.suggestedFilename());
    cierto("el Excel trae los días de parqueo pagados", /Días de parqueo/.test(xlsx) && /pagó 2 días: .*26.* y .*27/.test(xlsx), "sin la columna de días de parqueo");
    cierto("el Excel trae las placas del parqueo", /Placas/.test(xlsx) && /BCD123 o MOT456/.test(xlsx), "sin la columna de placas");
    // El .zip de los comprobantes.
    const [zp] = await Promise.all([t.waitForEvent("download"), t.click("#bajar-zip")]);
    const zb = fs.readFileSync(await zp.path());
    cierto("el .zip trae un comprobante por envío, con el código y el nombre", zb.slice(0, 2).toString() === "PK" && zb.includes("MET-0012 - Rojas-Vega-Carlos - comprobante.png")
      && zb.includes("MET-0014 - Quesada-Ana - comprobante.png") && !zb.includes("Anulado"), zp.suggestedFilename());
    cierto("el .zip trae los días de parqueo pagados de cada persona con parqueo", zb.includes("Parqueo - días pagados.txt")
      && /pagó 2 días: .*26.* y .*27/.test(zb.toString("utf8")), "sin el archivo del parqueo");
    // El estado del pago (pedido del dueño, 29/11/2026).
    const ep = (clave) => t.locator('#envios article[data-envio="' + clave + '"] [data-estado-pago]');
    igual("cada envío trae su estado del pago para cambiarlo, con el de ahora elegido", [await ep("g1").locator("select").inputValue(), await ep("b1").locator("select").inputValue()], ["por_revisar", "verificado"]);
    await ep("g1").locator("select").selectOption("rechazado");
    cierto("al elegir «Rechazado» aparece el motivo", await ep("g1").locator("[data-motivo]").isVisible());
    await ep("g1").locator("button:has-text('Cambiar el estado')").click();
    await t.waitForTimeout(300);
    igual("sin motivo no se rechaza", pagoPedido, null);
    await ep("g1").locator("[data-motivo]").fill("El monto no calza: llegaron $40");
    await ep("g1").locator("button:has-text('Cambiar el estado')").click();
    await t.waitForFunction(() => /Pago: Rechazado/.test(document.querySelector('#envios article[data-envio="g1"]').textContent));
    igual("llama a metropolitano_tesoreria_pago con el envío, el estado y el motivo", pagoPedido, { p_id: "a1", p_pago_estado: "rechazado", p_motivo: "El monto no calza: llegaron $40" });
    cierto("y avisa que no sale ningún correo solo", /No se mandó ningún correo/.test(await t.textContent("body")));
    cierto("tesorería no ve «Cambiar el primer comprobante» (eso es de administración), pero sí «Agregar otro comprobante»",
      (await t.locator("text=Cambiar el primer comprobante").count()) === 0 && (await t.locator('#envios article[data-envio="b1"] label:has-text("Agregar otro comprobante")').count()) === 1);
    // Corregir a mano los datos del cobro (pedido del dueño, 29/11/2026).
    const cc = t.locator('#envios article[data-envio="b1"] [data-corregir-cobro]');
    await cc.locator("summary").click();
    igual("«Corregir los datos del cobro» trae lo que está guardado", [await cc.locator("[data-cobro-metodo]").inputValue(), await cc.locator("[data-cobro-referencia]").inputValue(),
      await cc.locator("[data-cobro-fecha]").inputValue(), await cc.locator("[data-cobro-hora]").inputValue(), await cc.locator('[data-cobro-persona="b1"] input').first().inputValue()],
      ["sinpe", "SINPE 5544", "2026-11-26", "09:05", "45.00"]);
    await cc.locator('[data-cobro-persona="b1"] input').first().fill("50");
    igual("al cambiar los dólares propone los colones al tipo de cambio de las bases", await cc.locator('[data-cobro-persona="b1"] input').nth(1).inputValue(), "23000");
    await cc.locator("[data-cobro-referencia]").fill("SINPE 7788");
    await cc.locator("button:has-text('Guardar la corrección')").click();
    await t.waitForTimeout(300);
    igual("sin motivo no se corrige", cobroPedido, null);
    await cc.locator("[data-cobro-motivo]").fill("El código era del 50 %");
    await cc.locator("button:has-text('Guardar la corrección')").click();
    await t.waitForFunction(() => /Cobro corregido a mano por Tesorero FCA/.test(document.querySelector('#envios article[data-envio="b1"]').textContent));
    igual("llama a metropolitano_tesoreria_cobro con el depósito, el monto de cada persona y el motivo", cobroPedido,
      { p_id: "b1", p_metodo: "sinpe", p_referencia: "SINPE 7788", p_fecha: "2026-11-26", p_hora: "09:05", p_montos: [{ id: "b1", usd: 50, crc: 23000 }], p_motivo: "El código era del 50 %" });
    const tb1 = await t.locator('#envios article[data-envio="b1"] [data-cotejo]').textContent();
    cierto("la tarjeta muestra el monto nuevo, quién lo corrigió y por qué", /\$50\.00/.test(tb1) && /Motivo: El código era del 50 %/.test(tb1) && /SINPE 7788/.test(tb1), tb1.slice(0, 400));
    // Sumar días de parqueo: solo donde alguien tiene parqueo, solo los días que le faltan.
    igual("«Sumar días de parqueo» solo en el envío con parqueo", [await t.locator('#envios article[data-envio="g1"] [data-sumar-parqueo]').count(),
      await t.locator('#envios article[data-envio="b1"] [data-sumar-parqueo]').count()], [1, 0]);
    const sp = t.locator('#envios article[data-envio="g1"] [data-sumar-parqueo]');
    await sp.locator("summary").click();
    cierto("dice qué placa y qué días ya tiene", /MET-0013 · placa BCD123 o MOT456 · ya tiene 2 días/.test(await sp.locator("[data-parqueo-tiene]").textContent()), await sp.locator("[data-parqueo-tiene]").textContent());
    igual("ofrece solo los días que le faltan, y el lleno no se puede marcar", await sp.locator("[data-parqueo-dia]").evaluateAll((cs) => cs.map((c) => c.value + (c.disabled ? " lleno" : ""))),
      ["2026-12-28", "2026-12-29", "2026-12-30 lleno"]);
    await sp.locator('[data-parqueo-dia="2026-12-28"]').check();
    const est = await sp.locator("[data-parqueo-cuanto]").textContent();
    cierto("estima lo que se suma: ₡1 500 por día, en dólares al tipo de cambio", /₡1\s?500/.test(est) && /\$3\.26/.test(est), est);
    await sp.locator("button:has-text('Sumar los días')").click();
    await t.waitForTimeout(300);
    igual("sin motivo no se suma", parqueoPedido, null);
    await sp.locator("[data-parqueo-motivo]").fill("Pagó el 28 por SINPE");
    await sp.locator("button:has-text('Sumar los días')").click();
    await t.waitForFunction(() => /Parqueo, 3 días/.test(document.querySelector('#envios article[data-envio="g1"] [data-cotejo]').textContent));
    igual("llama a metropolitano_tesoreria_parqueo con la persona, los días y el motivo", parqueoPedido, { p_id: "a2", p_dias: ["2026-12-28"], p_motivo: "Pagó el 28 por SINPE" });
    const tg1 = await t.locator('#envios article[data-envio="g1"] [data-cotejo]').textContent();
    cierto("la tarjeta queda con los 3 días, el monto nuevo y el motivo", /Parqueo, 3 días\$9\.78/.test(tg1) && /se sumó el 28\/12\. Pagó el 28 por SINPE/.test(tg1), tg1.slice(0, 900));
    cierto("y avisa qué se sumó", /se sumó ₡1\s?500/i.test(await t.locator("body").textContent()));
    igual("sin errores en la página de tesorería", tErr, []);
    await t.close();

    // 2b. Adjuntar el comprobante a mano a un envío que llegó sin él.
    console.log("   Adjuntar a mano");
    const m = await ctx.newPage();
    const mErr = []; m.on("pageerror", (e) => mErr.push(e.message));
    const FILAS_SIN = FILAS.map((x) => x.id === "d1" ? Object.assign({}, x, { comprobante: null }) : x);
    let subido = null, adjunto = null;
    await m.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
    await m.route("**/rest/v1/rpc/metropolitano_tesoreria_pagos", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(FILAS_SIN) }));
    await m.route("**/rest/v1/rpc/metropolitano_tesoreria_ver", (r) => r.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ code: "42501", message: "Solo administración" }) }));
    const adjuntos = [];
    await m.route("**/rest/v1/rpc/metropolitano_tesoreria_comprobante", (r) => { adjunto = JSON.parse(r.request().postData()); adjuntos.push(adjunto);
      // El primero pasa a ser el comprobante; el segundo se agrega a la lista.
      const fila = adjuntos.length === 1 ? { id: "d1", comprobante: adjunto.p_ruta, comprobante_a_mano_en: "2026-11-29T20:00:00Z", comprobante_a_mano_por: "Tesorero FCA", comprobantes_extra: [] }
        : { id: "d1", comprobante: adjuntos[0].p_ruta, comprobante_a_mano_en: "2026-11-29T20:00:00Z", comprobante_a_mano_por: "Tesorero FCA",
            comprobantes_extra: [{ ruta: adjunto.p_ruta, por: "otra-persona", en: "2026-11-29T21:00:00Z", por_nombre: "Tesorero FCA" }] };
      r.fulfill({ contentType: "application/json", body: JSON.stringify([fila]) }); });
    await m.route("**/storage/v1/object/**", (r) => {
      if (r.request().method() === "POST" && /\/object\/metropolitano-2026\/comprobante\//.test(r.request().url())) {
        subido = decodeURIComponent(r.request().url().split("/object/metropolitano-2026/")[1]);
        return r.fulfill({ contentType: "application/json", body: JSON.stringify({ Key: "metropolitano-2026/" + subido }) });
      }
      r.fulfill({ contentType: "image/png", body: fs.readFileSync(path.join(RAIZ, "img", "fca-logo.png")) });
    });
    await m.goto(BASE + "/metropolitano-tesoreria.html");
    const sin = m.locator('#envios article[data-envio="d1"]');
    await sin.waitFor({ timeout: 10000 });
    cierto("el envío sin comprobante lo dice y trae «Adjuntar comprobante»", /Sin comprobante\./.test(await sin.textContent()) && (await sin.locator("label:has-text('Adjuntar comprobante')").count()) === 1);
    await sin.locator("[data-adjuntar-comprobante]").setInputFiles(path.join(RAIZ, "img", "fca-logo.png"));
    await m.waitForFunction(() => /adjuntado a mano por Tesorero FCA/.test(document.querySelector('#envios article[data-envio="d1"]').textContent), null, { timeout: 10000 });
    cierto("sube el archivo a la carpeta comprobante/ del bucket", /^comprobante\/[a-z0-9-]{8,64}\/[A-Za-z0-9._-]+\.(jpg|png|webp|pdf)$/.test(subido || ""), subido);
    igual("y llama a metropolitano_tesoreria_comprobante con el envío y esa ruta", adjuntos[0], { p_id: "d1", p_ruta: subido });
    const ya = m.locator('#envios article[data-envio="d1"]');
    await ya.locator('a[aria-haspopup="dialog"]').first().waitFor({ timeout: 5000 });
    cierto("la tarjeta muestra el comprobante (se abre en la ventana) y quién lo adjuntó", (await ya.locator('a[aria-haspopup="dialog"]').count()) >= 1 && !/Sin comprobante\./.test(await ya.textContent()));
    // Pagaron por separado: se agrega otro comprobante al mismo envío.
    cierto("con un comprobante puesto, la tarjeta ofrece «Agregar otro comprobante»", (await ya.locator("label:has-text('Agregar otro comprobante')").count()) === 1);
    const primero = subido;
    await ya.locator("[data-adjuntar-comprobante]").setInputFiles(path.join(RAIZ, "img", "fca-logo.png"));
    await m.waitForFunction(() => /2 comprobantes/.test(document.querySelector('#envios article[data-envio="d1"]').textContent), null, { timeout: 10000 });
    cierto("sube otro archivo, distinto del primero", subido && subido !== primero, subido);
    igual("y lo agrega (sin pedir reemplazar el primero)", adjuntos[1], { p_id: "d1", p_ruta: subido });
    const ya2 = m.locator('#envios article[data-envio="d1"]');
    await m.waitForFunction(() => document.querySelectorAll('#envios article[data-envio="d1"] [data-comprobantes] a[aria-haspopup="dialog"]').length >= 2, null, { timeout: 5000 });
    const detExtra = await ya2.locator("[data-comprobantes-extra]").textContent();
    cierto("la tarjeta muestra los dos y quién agregó el segundo", /2\.º agregado por Tesorero FCA/.test(detExtra), detExtra);
    cierto("tesorería no quita un comprobante que agregó otra persona", (await ya2.locator("[data-quitar-comprobante]").count()) === 0);
    igual("sin errores al adjuntar", mErr, []);
    await m.close();

    // 3. Administración: ve la lista de tesorería y agrega por correo.
    console.log("   Administración");
    const a = await ctx.newPage();
    const aErr = []; a.on("pageerror", (e) => aErr.push(e.message));
    let agregado = null, quitado = null; const invitaciones = [];
    await a.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
    // La delegación g1 pagó en tres partes: dos más los mandó la persona (sin cuenta), uno al inscribirse y otro con su enlace.
    const DE_LA_PERSONA = [{ ruta: "comprobante/44445555/parte-2.png", por: null, en: "2026-11-27T15:00:00Z", origen: "formulario" },
      { ruta: "comprobante/55556666/parte-3.pdf", por: null, en: "2026-11-28T15:00:00Z", origen: "correccion" }];
    const FILAS_DOS = FILAS.map((x) => x.id === "b1" ? Object.assign({}, x, { comprobantes_extra: [{ ruta: "comprobante/22223333/segundo.png", por: "otra-persona", en: "2026-11-29T21:00:00Z", por_nombre: "Tesorero FCA" }] })
      : x.grupo === "g1" ? Object.assign({}, x, { comprobantes_extra: DE_LA_PERSONA }) : x);
    await a.route("**/rest/v1/rpc/metropolitano_tesoreria_pagos", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(FILAS_DOS) }));
    await a.route("**/rest/v1/rpc/metropolitano_tesoreria_comprobante_quitar", (r) => { quitado = JSON.parse(r.request().postData());
      r.fulfill({ contentType: "application/json", body: JSON.stringify([{ id: "b1", comprobantes_extra: [] }]) }); });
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
    await a.locator('#envios article[data-envio="b1"]').waitFor({ timeout: 5000 });
    cierto("administración sí puede cambiar un comprobante ya recibido", (await a.locator('#envios article[data-envio="b1"] label:has-text("Cambiar el primer comprobante")').count()) === 1);
    // Administración quita un comprobante agregado (el de b1 trae uno de más).
    const b1 = a.locator('#envios article[data-envio="b1"]');
    cierto("el envío con dos comprobantes los muestra y administración lo puede quitar", /2 comprobantes/.test(await b1.textContent()) && (await b1.locator("[data-quitar-comprobante]").count()) === 1);
    const g1 = a.locator('#envios article[data-envio="g1"]');
    const detG1 = await g1.locator("[data-comprobantes-extra]").textContent();
    cierto("los comprobantes que mandó la persona se ven todos (3) y dicen de dónde vinieron: al inscribirse y con su enlace",
      /3 comprobantes/.test(await g1.textContent()) && /2\.º mandado por la persona al inscribirse/.test(detG1) && /3\.º mandado por la persona con su enlace/.test(detG1), detG1);
    await b1.locator("[data-quitar-comprobante]").click();
    await a.locator("button:has-text('Quitar el comprobante')").click();
    await a.waitForFunction(() => !/2 comprobantes/.test(document.querySelector('#envios article[data-envio="b1"]').textContent), null, { timeout: 5000 });
    igual("«Quitar» pide confirmar y llama a metropolitano_tesoreria_comprobante_quitar con el envío y la ruta", quitado, { p_id: "b1", p_ruta: "comprobante/22223333/segundo.png" });
    igual("sin errores en administración", aErr, []);
    await a.close();

    // 4. Todo desglosado (pedido del dueño, 21/12/2026): la licencia FCA, el senior y cada comida en su línea.
    // El caso real: B + Blitz con la licencia, $67.87, corregido a mano; antes los $10.87 salían como «Corregido a mano: <motivo>».
    console.log("   Desglose completo");
    const DES = [
      Object.assign({}, base, { id: "e1", numero: 54, rol: "jugador", nombre: "Pedro", apellidos: "Licencia", torneos: ["B", "BLITZ"], monto_usd: 67.87, monto_crc: 31220, licencia_crc: 5000,
        pago_metodo: "dolares", pago_estado: "por_revisar", comprobante: "comprobante/e1/x.png",
        cobro_a_mano: { por: "u-tes", en: "2026-11-30T04:14:22Z", motivo: "Se quitó el código de descuento del 100 %: pagó el precio de lista", por_nombre: "Profe Oscar" } }),
      // Sin licencia_crc en la fila (antes de la migración): la diferencia de ₡5 000 justos se reconoce como la licencia.
      Object.assign({}, base, { id: "e2", numero: 55, rol: "jugador", nombre: "Pablo", apellidos: "Sinlicencia", torneos: ["B", "BLITZ"], monto_usd: 67.87, monto_crc: 31220,
        pago_metodo: "dolares", pago_estado: "por_revisar", comprobante: "comprobante/e2/x.png" }),
      Object.assign({}, base, { id: "e3", numero: 56, rol: "jugador", nombre: "Rosa", apellidos: "Senior", torneos: ["B"], nacimiento: "1950-03-01", monto_usd: 40.5 + 9, monto_crc: 22770, licencia_crc: 0,
        comidas_usd: 9, menu: [{ comida: "almuerzo", nombre: "Casado de pollo", dias: 2, usd: 9 }], pago_metodo: "dolares", pago_estado: "por_revisar", comprobante: "comprobante/e3/x.png" }),
    ];
    const d = await ctx.newPage();
    const dErr = []; d.on("pageerror", (e) => dErr.push(e.message));
    await d.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
    await d.route("**/rest/v1/rpc/metropolitano_tesoreria_pagos", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(DES) }));
    await d.route("**/rest/v1/rpc/metropolitano_tesoreria_ver", (r) => r.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ code: "42501", message: "Solo administración" }) }));
    await d.route("**/storage/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
    await d.goto(BASE + "/metropolitano-tesoreria.html");
    await d.locator('#envios article[data-envio="e1"]').waitFor({ timeout: 10000 });
    const des = async (id) => (await d.locator('#envios article[data-envio="' + id + '"] [data-cotejo] tbody').textContent()).replace(/\s+/g, " ");
    const e1 = await des("e1");
    cierto("la licencia FCA sale en su línea, con sus colones, y no como «corregido a mano»", /Metropolitano B\s?\$45\.00/.test(e1) && /Metropolitano Blitz\s?\$12\.00/.test(e1)
      && /Licencia FCA de un torneo \(₡5 000\)\s?\$10\.87/.test(e1.replace(/[  ]/g, " ")) && !/Corregido a mano|Corrección a mano/.test(e1), e1);
    cierto("y el motivo de la corrección sigue abajo, en su nota", /Motivo: Se quitó el código de descuento del 100 %/.test(await d.locator('#envios article[data-envio="e1"] [data-cobro-a-mano]').textContent()));
    const e2 = await des("e2");
    cierto("sin el dato de la licencia en la fila, los ₡5 000 justos se reconocen como la licencia", /Licencia FCA de un torneo/.test(e2) && !/Ajuste|Descuento/.test(e2), e2);
    const e3 = await des("e3");
    cierto("el 10 % senior va en el precio del clásico y cada comida con su plato y sus días", /Metropolitano B \(−10 % senior\)\s?\$40\.50/.test(e3) && /Almuerzo: Casado de pollo \(2 días\)\s?\$9\.00/.test(e3)
      && !/Licencia|Ajuste|Descuento sobre/.test(e3), e3);
    igual("sin errores en el desglose", dErr, []);
    await d.close();
  } finally {
    await nav.close();
  }
  console.log(fallas ? "\n" + fallas + " comprobación(es) fallaron." : "\nTodo bien.");
  process.exit(fallas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
