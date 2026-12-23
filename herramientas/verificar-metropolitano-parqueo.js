#!/usr/bin/env node
/* Verifica el control de acceso vehicular del Metropolitano 2026
 * (metropolitano-parqueo.html y js/metropolitano-parqueo.js).
 *
 * Con un doble de Supabase (nunca la base real) y el reloj de la página
 * puesto el 27/12/2026 a las 9:00 en Costa Rica (un día del parqueo):
 *   - sin ser administración ni del equipo (la base contesta 42501), el candado;
 *   - el día de hoy elegido, y la lista de quién tiene derecho a entrar: solo
 *     quien apartó ese día con el pago verificado (no el del pago por revisar,
 *     no el que apartó otro día);
 *   - las cifras (con derecho, ya entraron, faltan, sin pago verificado);
 *   - «Entra» lo manda a la base con la placa; la fila pasa a «Entró» y sale
 *     de «Faltan»; la otra placa del mismo espacio sale como «ya ingresó ese
 *     cupo», y si la base lo dice, el aviso que hay que cerrar;
 *   - buscar una placa sin derecho la pone en rojo con el motivo; una placa
 *     desconocida, «no tiene parqueo»;
 *   - otro día: se mira, sin botones para anotar;
 *   - el QR del gafete de quien tiene parqueo lo encuentra;
 *   - lo escrito por la gente va como texto; en el celular, sin barra de lado.
 *
 * Ver «El control de acceso vehicular» en docs/decisiones/cuentas-y-formularios.md.
 *
 *   node herramientas/verificar-metropolitano-parqueo.js   (con el sitio en BASE_URL o en el 8777)
 */
"use strict";
const { chromium } = require("./lib/playwright-con-sesion");

const BASE = process.env.BASE_URL || "http://localhost:8777";
let fallas = 0;
const cierto = (n, c, extra) => { if (c) console.log("  ✓ " + n); else { fallas++; console.log("  ✗ " + n + (extra !== undefined ? "\n      " + JSON.stringify(extra).slice(0, 600) : "")); } };
const igual = (n, a, b) => cierto(n, JSON.stringify(a) === JSON.stringify(b), { obtenido: a, esperado: b });

const HOY = "2026-12-27";
const fila = (o) => Object.assign({ nombre_fide: null, sexo: "f", es_delegado: false, delegacion: null, parqueo: true, placa2: null, pago_verificado: true }, o);
const FILAS = [
  fila({ id: "p1", numero: 41, rol: "arbitro", nombre: "Rosa", apellidos: "Vega", placa: "BCD123", placa2: "MOT456", parqueo_dias: [HOY, "2026-12-28"] }),
  fila({ id: "p2", numero: 42, rol: "entrenador", sexo: "m", nombre: "Juan", apellidos: "Solís <b>Rojas</b>", placa: "JKL789", parqueo_dias: [HOY] }),
  fila({ id: "p3", numero: 43, rol: "parqueo", nombre: "Eva", apellidos: "Ríos", placa: "QRS555", parqueo_dias: ["2026-12-28"] }),
  fila({ id: "p4", numero: 44, rol: "acompanante", sexo: "m", nombre: "Leo", apellidos: "Mata", placa: "TUV111", parqueo_dias: [HOY], pago_verificado: false }),
  fila({ id: "p5", numero: 45, rol: "delegado", nombre: "Ada", apellidos: "Cruz", placa: "AAA999", parqueo_dias: [HOY], delegacion: "Escazú" }),
];

(async () => {
  const nav = await chromium.launch();
  try {
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    const json = (r, cuerpo) => r.fulfill({ contentType: "application/json", body: JSON.stringify(cuerpo) });

    /* ----- 1. Sin permiso ----- */
    console.log("   Sin permiso");
    const n = await ctx.newPage();
    const nErr = []; n.on("pageerror", (e) => nErr.push(e.message));
    await n.route("**/rest/v1/**", (r) => json(r, []));
    await n.route("**/rest/v1/rpc/metropolitano_parqueo_lista", (r) => r.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ code: "42501", message: "Solo administración y el equipo organizador usan el control de acceso vehicular." }) }));
    await n.goto(BASE + "/metropolitano-parqueo.html");
    await n.locator("#denegado").waitFor({ state: "visible", timeout: 10000 });
    cierto("sin permiso, el candado y nada de la lista", await n.locator("#denegado").isVisible() && !(await n.locator("#app").isVisible()));
    igual("sin errores sin permiso", nErr, []);
    await n.close();

    /* ----- Los carros por cobrar (js/metropolitano-por-cobrar.js) ----- */
    console.log("   Por cobrar");
    const c = await ctx.newPage();
    const cErr = []; c.on("pageerror", (e) => cErr.push(e.message));
    let puede = true;
    const deben = [
      { id: "m1", dia: HOY, placa: "ZZZ999", nombre: "Ana <b>Mora</b>", telefono: "88887777", monto_crc: 1500, entro: HOY + "T15:05:00Z", cobrado_en: null, codigo: null, por: "Carlos Mora" },
      { id: "m2", dia: "2026-12-26", placa: "YYY111", nombre: "Leo Mata", telefono: "+50588881111", monto_crc: 1500, entro: "2026-12-26T15:05:00Z", cobrado_en: null, codigo: "MET-0044", por: null },
    ];
    const cobros = [];
    await c.route("**/rest/v1/**", (r) => json(r, []));
    await c.route("**/rest/v1/rpc/metropolitano_parqueo_por_cobrar", (r) => json(r, { puede_cobrar: puede, filas: deben }));
    await c.route("**/rest/v1/rpc/metropolitano_parqueo_manual_cobrado", (r) => { const q = JSON.parse(r.request().postData()); cobros.push(q); deben.find((x) => x.id === q.p_id).cobrado_en = q.p_cobrado ? HOY + "T16:00:00Z" : null; return json(r, { ok: true }); });
    await c.goto(BASE + "/metropolitano-parqueo.html");
    await c.locator("#por-cobrar li").first().waitFor({ timeout: 10000 });
    const tc = await c.textContent("#por-cobrar");
    cierto("dice quién debe, cuánto, a qué hora entró y quién lo anotó", /Por cobrar: 2 \(₡3 000\)/.test(tc) && /88887777/.test(tc) && /9:05/.test(tc) && /lo anotó Carlos Mora/.test(tc) && /MET-0044/.test(tc), tc);
    cierto("el nombre va como texto", (await c.locator("#por-cobrar li b").count()) === 0);
    const wa = await c.locator("#por-cobrar li a").evaluateAll((l) => l.map((a) => decodeURIComponent(a.href)));
    cierto("el WhatsApp va al número con el código del país y el mensaje escrito", /wa\.me\/50688887777\?text=.*ZZZ999.*₡1 500.*SINPE/.test(wa[0]) && /wa\.me\/50588881111\?/.test(wa[1]), wa);
    if (process.env.CAPTURAS) await c.locator("#por-cobrar").screenshot({ path: process.env.CAPTURAS + "/por-cobrar.png" });
    await c.click('#por-cobrar [data-placa="ZZZ999"] button:has-text("Ya pagó")');
    await c.waitForFunction(() => /Por cobrar: 1 .*Pagados: 1/.test(document.getElementById("por-cobrar").textContent));
    igual("«Ya pagó» lo manda a la base", cobros, [{ p_id: "m1", p_cobrado: true }]);
    puede = false;
    await c.reload();
    await c.locator("#por-cobrar li").first().waitFor({ timeout: 10000 });
    cierto("el equipo ve la lista pero no marca los pagos", (await c.locator("#por-cobrar li button").count()) === 0);
    await c.route("**/rest/v1/rpc/metropolitano_parqueo_por_cobrar", (r) => r.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ code: "42501", message: "No." }) }));
    await c.reload();
    await c.locator("#app").waitFor({ state: "visible", timeout: 10000 });
    await c.waitForTimeout(300);
    cierto("al usuario del portón no le sale", !(await c.locator("#por-cobrar").evaluate((e) => e.checkVisibility())));
    igual("sin errores", cErr, []);
    await c.close();

    /* ----- 2. El portón ----- */
    console.log("   El portón");
    // Las entradas en memoria, como la clave (inscripción, día) de la base.
    const entradas = [];
    const pedidas = [];
    let otroCelular = false;   // si es true, la base dice que JKL789 ya entró por otro celular
    const p = await ctx.newPage();
    const pErr = []; p.on("pageerror", (e) => pErr.push(e.message));
    await p.clock.setFixedTime(new Date(HOY + "T15:00:00Z"));
    await p.addInitScript(() => {
      window.BarcodeDetector = class { async detect() { return [{ rawValue: "https://ajedrez-integral.com/metropolitano-2026#parqueo=" + encodeURIComponent("Vega, Rosa") + "&p=BCD123" }]; } };
      navigator.mediaDevices.getUserMedia = async () => { const c = document.createElement("canvas"); c.width = 64; c.height = 64; c.getContext("2d").fillRect(0, 0, 64, 64); return c.captureStream(5); };
    });
    await p.route("**/rest/v1/**", (r) => json(r, []));
    // Una persona del equipo (no administración): la lista sale de la función, no de la tabla.
    await p.route("**/rest/v1/profiles**", (r) => json(r, { is_admin: false }));
    let pidioTabla = false;
    await p.route("**/rest/v1/metropolitano_inscripciones**", (r) => { pidioTabla = true; json(r, []); });
    await p.route("**/rest/v1/rpc/metropolitano_parqueo_lista", (r) => json(r, FILAS));
    await p.route("**/rest/v1/metropolitano_parqueo_entradas**", (r) => {
      const dia = (/dia=eq\.([0-9-]+)/.exec(decodeURIComponent(r.request().url())) || [])[1];
      json(r, entradas.filter((e) => e.dia === dia));
    });
    await p.route("**/rest/v1/rpc/metropolitano_parqueo_entrada", (r) => {
      const q = JSON.parse(r.request().postData()); pedidas.push(q);
      const x = FILAS.find((f) => f.placa === q.p_placa || f.placa2 === q.p_placa);
      if (otroCelular && x.id === "p2" && !entradas.some((e) => e.inscripcion === "p2")) entradas.push({ inscripcion: "p2", dia: HOY, placa: "JKL789", entro: HOY + "T14:50:00Z" });
      const e = entradas.find((y) => y.inscripcion === x.id && y.dia === HOY);
      const base = { id: x.id, dia: HOY, placa_leida: q.p_placa };
      if (e) return json(r, Object.assign(base, { ok: e.placa === q.p_placa, estado: e.placa === q.p_placa ? "misma_placa" : "ya_ingreso", entro: e.entro, entro_placa: e.placa }));
      const nueva = { inscripcion: x.id, dia: HOY, placa: q.p_placa, entro: HOY + "T15:00:00Z" };
      entradas.push(nueva);
      json(r, Object.assign(base, { ok: true, estado: "entra", entro: nueva.entro, entro_placa: nueva.placa }));
    });
    await p.goto(BASE + "/metropolitano-parqueo.html");
    await p.waitForFunction(() => /Faltan/.test(document.getElementById("cifras").textContent), null, { timeout: 15000 });
    cierto("la lista sale de metropolitano_parqueo_lista, sin leer la tabla de inscripciones", !pidioTabla);
    cierto("el día elegido es hoy", /27.*\(hoy\)/.test(await p.locator('#dias button[aria-pressed="true"]').textContent()));
    const cif = (await p.textContent("#cifras")).replace(/\s+/g, "");
    cierto("las cifras: 3 con derecho, 0 entraron, 3 faltan, 1 sin pago verificado", /Conderechohoy3/.test(cif) && /Yaentraron0/.test(cif) && /Faltan3/.test(cif) && /pagoverificado1/.test(cif), cif);
    const lista = await p.textContent("#lista");
    cierto("la lista trae a quien apartó hoy con el pago verificado, ordenada por placa", /AAA999[\s\S]*BCD123 · MOT456[\s\S]*JKL789/.test(lista), lista);
    cierto("y no al del pago por revisar ni al que apartó otro día", !/TUV111/.test(lista) && !/QRS555/.test(lista), lista);
    cierto("lo escrito por la gente va como texto", /Solís <b>Rojas<\/b>/.test(lista) && (await p.locator("#lista b").count()) === 0);

    // Entra Rosa con su primera placa.
    await p.click('[data-entra-placa="BCD123"]');
    await p.waitForFunction(() => /Entra: placa BCD123/.test(document.getElementById("estado").textContent));
    igual("«Entra» lo manda a la base con la placa", pedidas, [{ p_placa: "BCD123" }]);
    cierto("y Rosa sale de «Faltan»", !/BCD123/.test(await p.textContent("#lista")));
    cierto("las cifras: 1 entró, faltan 2", /Yaentraron1/.test((await p.textContent("#cifras")).replace(/\s+/g, "")) && /Faltan2/.test((await p.textContent("#cifras")).replace(/\s+/g, "")));
    await p.click('#filtros button:has-text("Ya entraron")');
    cierto("en «Ya entraron» dice con qué placa y a qué hora, sin botones", /Entró a las .* con la placa BCD123/.test(await p.textContent("#lista")) && (await p.locator("#lista [data-entra-placa]").count()) === 0, await p.textContent("#lista"));
    await p.click('#filtros button:has-text("Faltan")');

    // Llega la otra placa del mismo espacio.
    await p.fill("#buscar", "mot 456");
    await p.waitForFunction(() => /YA INGRESÓ ESE CUPO/.test(document.getElementById("lista").textContent));
    cierto("la otra placa del mismo espacio: «ya ingresó ese cupo», sin botón", /entró con la placa BCD123/.test(await p.textContent("#lista")) && (await p.locator("[data-entra-placa]").count()) === 0);

    // Otro celular ya dejó pasar a Juan: la base lo dice.
    otroCelular = true;
    await p.fill("#buscar", "JKL");
    await p.waitForSelector('[data-entra-placa="JKL789"]');
    pedidas.length = 0;
    // Como si esta pantalla no se hubiera puesto al día: la base contesta «misma placa».
    await p.click('[data-entra-placa="JKL789"]');
    await p.waitForFunction(() => /Es el mismo vehículo/.test(document.getElementById("estado").textContent));
    cierto("si otro celular ya lo anotó, la base no lo anota dos veces y la pantalla lo dice", entradas.filter((e) => e.inscripcion === "p2").length === 1);

    // Placas sin derecho.
    await p.fill("#buscar", "TUV111");
    await p.waitForSelector("#sin-derecho li");
    const sd = await p.textContent("#sin-derecho");
    cierto("una placa con el pago por revisar: en rojo, que no tiene derecho y por qué", /NO TIENE DERECHO A ENTRAR HOY/.test(sd) && /pago no está verificado/.test(sd), sd);
    cierto("y su recuadro rojo se ve", await p.locator("#sin-derecho li").first().evaluate((e) => e.checkVisibility()));
    await p.fill("#buscar", "QRS555");
    await p.waitForFunction(() => /No apartó este día/.test(document.getElementById("sin-derecho").textContent));
    cierto("quien apartó otro día: dice sus días", /Sus días: .*28/.test(await p.textContent("#sin-derecho")));
    await p.fill("#buscar", "ZZZ000");
    await p.waitForFunction(() => /La placa ZZZ000 no tiene parqueo/.test(document.getElementById("sin-derecho").textContent));
    cierto("una placa desconocida: no tiene parqueo", true);
    await p.fill("#buscar", "");

    // El QR del gafete de quien tiene parqueo.
    await p.click("#escanear");
    await p.waitForFunction(() => /Encontrado con el QR/.test(document.getElementById("estado").textContent), null, { timeout: 8000 });
    cierto("el QR del gafete encuentra a Rosa", /MET-0041 · Rosa Vega/.test(await p.textContent("#lista")));
    await p.fill("#buscar", "");

    // Otro día: se mira, no se anota.
    await p.click('#dias button:has-text("28")');
    await p.waitForFunction(() => /28 de diciembre/.test(document.getElementById("lista-titulo").textContent));
    const l28 = await p.textContent("#lista");
    cierto("otro día: la lista de ese día (Rosa y Eva), sin botones para anotar", /BCD123/.test(l28) && /QRS555/.test(l28) && !/JKL789/.test(l28) && (await p.locator("[data-entra-placa]").count()) === 0, l28);
    cierto("y dice que la entrada se anota el mismo día", /se anota el mismo día/.test(l28));

    // Un proveedor: no paga, no tiene código, y su entrada viene en su fila.
    FILAS.push(fila({ id: "v1", numero: null, libre: true, rol: "proveedor", nombre: "Café Prueba", apellidos: "", delegacion: "Proveedor", placa: "CL909131", parqueo_dias: [HOY],
      entradas: [{ inscripcion: "v1", dia: HOY, placa: "CL909131", entro: HOY + "T14:10:00Z" }] }));
    await p.click('#dias button:has-text("27")');
    await p.fill("#buscar", "CL909131");
    const conProveedor = await p.waitForFunction(() => /CL909131/.test(document.getElementById("lista").textContent), null, { timeout: 8000 }).then(() => true, () => false);
    const lp = await p.textContent("#lista");
    cierto("un proveedor sale con su nombre y «No paga», sin código inventado", conProveedor && /No paga · Café Prueba · Proveedor/.test(lp) && !/MET-/.test(lp), lp);
    cierto("y si ya entró hoy, a qué hora, sin botón", /Entró a las 8:10/.test(lp) && (await p.locator("#lista [data-entra-placa]").count()) === 0, lp);
    await p.fill("#buscar", "");

    // En el celular, sin barra de lado.
    await p.setViewportSize({ width: 375, height: 800 });
    cierto("en el celular, sin barra de desplazamiento de lado", await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    igual("sin errores en la página", pErr, []);
    await p.close();

    /* ----- 3. Los inscritos llevan a la guarda y al acceso vehicular ----- */
    const fs = require("fs"), path = require("path");
    const ins = fs.readFileSync(path.join(__dirname, "..", "metropolitano-inscritos.html"), "utf8");
    // Los botones salen de la barra común de las páginas del Metropolitano (js/metropolitano-paginas.js).
    const barra = fs.readFileSync(path.join(__dirname, "..", "js", "metropolitano-paginas.js"), "utf8");
    cierto("los inscritos tienen el botón a la guarda de dispositivos y al acceso vehicular",
      /src="js\/metropolitano-paginas\.js"/.test(ins) && /"metropolitano-guarda\.html"/.test(barra) && /"metropolitano-parqueo\.html"/.test(barra));
  } finally {
    await nav.close();
  }
  console.log(fallas ? "\n✗ " + fallas + " fallas" : "\n✓ Todo bien");
  process.exit(fallas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
