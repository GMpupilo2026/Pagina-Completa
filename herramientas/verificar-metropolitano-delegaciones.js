#!/usr/bin/env node
/* Las delegaciones del Metropolitano en metropolitano-inscritos.html: el
 * «Resumen por delegación» (js/metropolitano-delegaciones.js) y la lista
 * agrupada por delegación.
 *
 * Con un doble de la base: dos delegaciones (una con alguien que se agregó
 * después, en otro envío con `agregado_a`, y una persona anulada), y una
 * inscripción suelta. Comprueba:
 *   - una fila por delegación, por nombre, con el agregado contado en la suya
 *     y la anulada fuera;
 *   - los montos (dólares y colones), lo verificado y lo por revisar, las
 *     licencias, las camas y noches-cama del hospedaje, la alimentación y el
 *     parqueo en colones con sus placas, y la fila de totales;
 *   - el CSV trae las mismas cifras;
 *   - «Agrupar la lista: Por delegación» pone un título por delegación, el
 *     delegado primero, y las sueltas al final plegadas;
 *   - «Ver en la lista» agrupa y lleva el foco al título de la delegación;
 *   - lo escrito por la persona (el nombre de la delegación) va como texto.
 *
 * Ver «Las delegaciones, juntas y con su resumen» en
 * docs/decisiones/cuentas-y-formularios.md.
 *
 *   node herramientas/verificar-metropolitano-delegaciones.js   (con el sitio en BASE_URL o en el 8777)
 */
const fs = require("fs");
const { chromium } = require("./lib/playwright-con-sesion");

const BASE = process.env.BASE_URL || "http://localhost:8777";
let fallas = 0;
const cierto = (n, c, extra) => { if (c) console.log("  ✓ " + n); else { fallas++; console.log("  ✗ " + n + (extra !== undefined ? "\n      " + JSON.stringify(extra).slice(0, 600) : "")); } };
const igual = (n, a, b) => cierto(n, JSON.stringify(a) === JSON.stringify(b), { obtenido: a, esperado: b });

const G1 = "11111111-1111-1111-1111-111111111111", G1B = "11111111-1111-1111-1111-22222222222b", G2 = "33333333-3333-3333-3333-333333333333";
const ins = (o) => Object.assign({
  estado: "activa", rol: "jugador", sexo: "m", nombre: "Ana", apellidos: "Mora", documento_tipo: "cedula", documento: "1", correo: "a@b.cr", telefono: "8888-0000",
  nacimiento: "1990-01-01", pais_residencia: "Costa Rica", nacionalidad: "Costa Rica", provincia: "Limón", canton: "Talamanca", origen: "cr",
  torneos: ["B", "BLITZ"], clasico: "B", comidas: [], condicion: [], titulo: null, elo_estandar: 1500, fide_id: null, sin_fide: true,
  monto_usd: 0, monto_crc: 0, iva_usd: 0, licencia_crc: 0, tipo_cambio: 445.11, pago_estado: "por_revisar", creado: "2026-12-15T15:00:00Z", foto: "f.jpg",
  acepta_publicidad: false, grupo: null, agregado_a: null, delegacion: null, es_delegado: false, hospedaje: false, acompanantes: 0, parqueo: false, parqueo_dias: [], parqueo_usd: 0,
}, o);
const INSCRIPCIONES = [
  // Talamanca: el delegado juega, con licencia y parqueo; una jugadora; un acompañante con parqueo y otra placa.
  ins({ id: "t1", numero: 10, grupo: G1, delegacion: "Talamanca <b>Limón</b>", es_delegado: true, nombre: "Henry", apellidos: "Gabb Torres", telefono: "8700-1111",
    monto_usd: 56.58, monto_crc: 25186, licencia_crc: 5000, hospedaje: true, hospedaje_desde: "2026-12-25", hospedaje_hasta: "2026-12-31", acompanantes: 1,
    parqueo: true, placa: "869694", parqueo_dias: ["2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30"], parqueo_usd: 16.85 }),
  ins({ id: "t2", numero: 11, grupo: G1, delegacion: "Talamanca <b>Limón</b>", nombre: "Nayareth", apellidos: "Gabb Díaz", sexo: "f", monto_usd: 28.5, monto_crc: 12686,
    hospedaje: true, hospedaje_desde: "2026-12-25", hospedaje_hasta: "2026-12-31", comidas: ["almuerzo"], alimentacion: "si", comidas_usd: 20 }),
  ins({ id: "t3", numero: 12, grupo: G1, delegacion: "Talamanca <b>Limón</b>", rol: "acompanante", torneos: [], clasico: null, nombre: "Eilin", apellidos: "Díaz",
    monto_usd: 16.85, monto_crc: 7500, parqueo: true, placa: "ZLS332", placa2: "ABC123", parqueo_dias: ["2026-12-26", "2026-12-27"], parqueo_usd: 16.85, alimentacion: "tal_vez" }),
  // Anulada: no cuenta.
  ins({ id: "t4", numero: 13, grupo: G1, delegacion: "Talamanca <b>Limón</b>", estado: "anulada", nombre: "Zoe", monto_usd: 57, monto_crc: 25371 }),
  // Agregado después a Talamanca: su propio envío, verificado.
  ins({ id: "t5", numero: 20, grupo: G1B, agregado_a: G1, delegacion: "Talamanca <b>Limón</b>", nombre: "Brainer", apellidos: "García", monto_usd: 28.5, monto_crc: 12686, pago_estado: "verificado" }),
  // Coto Brus: delegado que no juega y un jugador del A, verificados.
  ins({ id: "c1", numero: 30, grupo: G2, delegacion: "Coto Brus", es_delegado: true, rol: "delegado", torneos: [], clasico: null, nombre: "Rosa", apellidos: "Vega", pago_estado: "no_aplica" }),
  ins({ id: "c2", numero: 31, grupo: G2, delegacion: "Coto Brus", nombre: "Luis", apellidos: "Arias", torneos: ["A"], clasico: "A", elo_estandar: 2000, monto_usd: 75, monto_crc: 33383, pago_estado: "verificado" }),
  // Suelta.
  ins({ id: "s1", numero: 40, nombre: "Eugenio", apellidos: "Chinchilla", monto_usd: 45, monto_crc: 20030, pago_estado: "verificado", club: "Lenox" }),
];

(async () => {
  const nav = await chromium.launch();
  try {
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", acceptDownloads: true });
    const json = (r, cuerpo, status) => r.fulfill({ status: status || 200, contentType: "application/json", body: JSON.stringify(cuerpo) });
    const p = await ctx.newPage();
    const errores = []; p.on("pageerror", (e) => errores.push(e.message));
    await p.route("**/rest/v1/**", (r) => json(r, []));
    await p.route("**/rest/v1/profiles**", (r) => json(r, { is_admin: true }));
    await p.route("**/rest/v1/metropolitano_inscripciones**", (r) => json(r, INSCRIPCIONES));
    await p.route("**/rest/v1/rpc/metropolitano_tipo_cambio", (r) => json(r, { venta: 445.11, fecha: "2026-12-15" }));
    await p.goto(BASE + "/metropolitano-inscritos.html");
    // El resumen va en su ventana, que abre la ficha «Resumen por delegación» de las cifras (pedido del dueño, 19/12/2026).
    await p.locator('#cifras [data-abre-ventana="delegaciones"]').waitFor({ timeout: 15000 });
    igual("antes de tocar la ficha, el resumen no ocupa la página", await p.$eval("#delegaciones", (s) => s.checkVisibility()), false);
    await p.click('#cifras [data-abre-ventana="delegaciones"]');
    await p.waitForFunction(() => { const d = document.getElementById("delegaciones-ventana"); return d.open && d.matches(":modal") && d.checkVisibility(); });
    igual("la ficha y la ventana dicen «Resumen por delegación»",
      [await p.textContent('#cifras [data-abre-ventana="delegaciones"] p'), await p.textContent("#delegaciones-titulo")], ["Resumen por delegación", "Resumen por delegación"]);
    await p.locator("#delegaciones-tabla").waitFor({ timeout: 15000 });
    const limpio = (t) => t.replace(/\s+/g, " ").trim();

    console.log("   El resumen");
    const filas = await p.$$eval("#delegaciones-tabla tbody tr", (l) => l.map((tr) => [...tr.children].map((c) => c.textContent.replace(/\s+/g, " ").trim())));
    igual("una fila por delegación, por nombre (el agregado va en la suya)", filas.map((f) => f[0].split("Delegado")[0]), ["Coto Brus", "Talamanca <b>Limón</b>"]);
    cierto("lo escrito por la persona va como texto", (await p.locator("#delegaciones b").count()) === 0);
    const [coto, tala] = filas;
    cierto("el delegado con su código y su teléfono", tala[0].includes("Delegado: Henry Gabb Torres (MET-0010)") && tala[0].includes("8700-1111"), tala[0]);
    cierto("dice que la delegación vino en dos envíos", tala[0].includes("2 envíos"), tala[0]);
    cierto("4 personas, sin la anulada, con sus roles y torneos", tala[1].startsWith("4") && tala[1].includes("3 jugadores, 1 acompañante") && tala[1].includes("B 3") && tala[1].includes("Blitz 3"), tala[1]);
    cierto("el total en dólares y colones", tala[2].includes("$130.43") && tala[2].includes("₡58") && tala[2].includes("058"), tala[2]);
    cierto("cómo va el pago y lo que falta revisar", tala[3].includes("1 verificado, 3 por revisar") && tala[3].includes("Falta revisar $101.93 (₡45 372)") && tala[3].includes("Sin el visto bueno de tesorería"), tala[3]);
    cierto("las licencias FCA", tala[4].includes("1 ·") && tala[4].includes("5") && tala[4].includes("000"), tala[4]);
    cierto("el hospedaje: 3 camas (una con su acompañante), 18 noches-cama, del 25 al 31", /^3 camas · 18 noches-cama · 25 dic\.? al 31 dic\.?$/.test(tala[5]), tala[5]);
    cierto("la alimentación y los que aún no saben", tala[6].includes("1 persona · $20.00 (₡8 902)") && tala[6].includes("1 aún no saben"), tala[6]);
    cierto("el parqueo en colones, con los días y las placas", tala[7].includes("2 vehículos · 7 días") && tala[7].includes("₡15") && tala[7].includes("869694, ZLS332 o ABC123"), tala[7]);
    cierto("una delegación sin hospedaje ni parqueo lo dice", coto[5] === "No" && coto[7] === "No", coto);
    cierto("un delegado que no juega cuenta como delegado", coto[1].includes("1 jugador, 1 delegado") && coto[1].includes("A 1"), coto[1]);
    const total = await p.$eval("#delegaciones-tabla tfoot tr", (tr) => [...tr.children].map((c) => c.textContent.replace(/\s+/g, " ").trim()));
    cierto("la fila de totales suma las dos (6 personas, $205.43)", total[0] === "Total (2)" && total[1].startsWith("6") && total[2].includes("$205.43"), total);
    cierto("y lo verificado de las dos ($103.50)", total[3].includes("Verificado $103.50 (₡46 069)") && total[3].includes("Falta revisar $101.93 (₡45 372)"), total[3]);

    console.log("   El CSV");
    const [descarga] = await Promise.all([p.waitForEvent("download"), p.click("#delegaciones-csv")]);
    const csv = fs.readFileSync(await descarga.path(), "utf8").replace(/^﻿/, "").split("\r\n").map((l) => l.split(";"));
    const cab = csv[0], fila = (nombre) => csv.find((f) => f[0] === nombre), col = (f, c) => f[cab.indexOf(c)];
    const t = fila("Talamanca <b>Limón</b>");
    cierto("trae una fila por delegación y la de totales", csv.length === 4 && csv[3][0] === "Total", csv.map((f) => f[0]));
    igual("con las cifras de Talamanca", [col(t, "Personas"), col(t, "Total USD"), col(t, "Total CRC"), col(t, "Licencias CRC"), col(t, "Camas"), col(t, "Noches-cama"), col(t, "Vehículos"), col(t, "Parqueo CRC")],
      ["4", "130.43", "58058", "5000", "3", "18", "2", "15000"]);

    await p.click("#delegaciones-cerrar");
    await p.waitForFunction(() => !document.getElementById("delegaciones-ventana").open);

    console.log("   La lista agrupada");
    await p.selectOption("#f-vista", "delegacion");
    const titulos = await p.$$eval("#filas tr[data-delegacion], #filas tr[data-seccion]", (l) => l.map((tr) => tr.textContent.replace(/\s+/g, " ").trim()));
    cierto("un título por delegación, con personas, delegado, total y pago", titulos.length === 3 && titulos[0].startsWith("Coto Brus · 2 personas · delegado Rosa Vega")
      && titulos[1].startsWith("Talamanca <b>Limón</b> · 4 personas · delegado Henry Gabb Torres (8700-1111) · $130.43"), titulos);
    cierto("las sueltas al final, plegadas", titulos[2].startsWith("Inscripciones sueltas, sin delegación (1)") && !(await p.textContent("#filas")).includes("Chinchilla"), titulos[2]);
    const orden = await p.$$eval("#filas tr", (l) => l.map((tr) => tr.dataset.delegacion ? "#" : (tr.children[0] || {}).textContent.replace(/\s+/g, " ").trim().slice(0, 8)));
    igual("el delegado primero; el agregado y el acompañante dentro de Talamanca", orden.slice(0, 7), ["#", "MET-0030", "MET-0031", "#", "MET-0010", "MET-0011", "MET-0020"]);
    await p.click("#filas tr[data-seccion=sueltas] button");
    cierto("«Mostrar» abre las sueltas", (await p.textContent("#filas")).includes("Chinchilla"));
    await p.click("#filtros-boton");
    await p.fill("#f-texto", "nayareth");
    const filtrado = limpio(await p.textContent("#filas"));
    cierto("con un filtro, el título dice cuántos se ven", filtrado.includes("Se ven 1 de 4 por los filtros"), filtrado);
    await p.fill("#f-texto", "");

    console.log("   Ver en la lista");
    await p.selectOption("#f-vista", "");
    await p.click('#cifras [data-abre-ventana="delegaciones"]');
    await p.click('#delegaciones button[aria-label="Ver la delegación Coto Brus en la lista"]');
    igual("«Ver en la lista» cierra la ventana del resumen", await p.evaluate(() => document.getElementById("delegaciones-ventana").open), false);
    igual("agrupa por delegación", await p.inputValue("#f-vista"), "delegacion");
    igual("y lleva el foco al título de la delegación", await p.evaluate(() => document.activeElement && document.activeElement.id), "delegacion-" + G2);
    // El desplazamiento puede ser suave: se espera a que el título llegue (y no quede bajo el encabezado fijo).
    const visible = await p.waitForFunction(() => { const r = document.activeElement.getBoundingClientRect(), h = document.getElementById("header").getBoundingClientRect();
      return r.top >= h.bottom && r.bottom <= innerHeight; }, null, { timeout: 5000 }).then(() => true, () => false);
    cierto("el título queda en pantalla", visible);
    igual("sin errores en la página", errores, []);
  } finally { await nav.close(); }
  if (fallas) { console.log("\n✗ " + fallas + " fallas"); process.exit(1); }
  console.log("\n✓ Las delegaciones del Metropolitano están bien");
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
