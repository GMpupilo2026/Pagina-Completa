#!/usr/bin/env node
/* Verifica la guarda de dispositivos del Metropolitano 2026
 * (metropolitano-guarda.html, js/metropolitano-guarda.js y el lector del QR
 * compartido con la acreditación, js/metropolitano-lector-qr.js).
 *
 * Con un doble de Supabase (nunca la base real) que lleva la guarda en
 * memoria y contesta como las funciones de la base (una bolsa guardada una
 * sola vez, una persona con una sola bolsa a la vez):
 *   - sin permiso (la base contesta 42501) sale el candado;
 *   - las cifras y la siguiente bolsa libre (la más chica sin usar);
 *   - el QR del gafete encuentra a la jugadora; se guarda en la bolsa
 *     sugerida con lo que deja (con los botones rápidos), y la tarjeta pasa a
 *     decir qué bolsa buscar y qué hay adentro;
 *   - al devolver: «con el gafete» marcado si se llegó por el QR, el aviso
 *     que confirma, y lo que se manda a la base; con identificación y sin
 *     nota, no se manda nada;
 *   - buscar por el número de la bolsa; una bolsa ocupada la rechaza la base
 *     y la página sugiere otra; quien no tiene inscripción se anota con su
 *     nombre y su teléfono; lo escrito por la gente va como texto;
 *   - «Lo que sigue guardado» por número de bolsa y «Devueltas hoy» con
 *     «Deshacer»;
 *   - las llaves de las habitaciones (js/metropolitano-llaves.js): sin anotar,
 *     la tenemos nosotros o quién la tiene, y no se pisa lo de otro celular;
 *   - las fichas en PDF: 16 por página, A4, con la marca de agua;
 *   - en el celular, sin barra de desplazamiento de lado.
 *
 * Ver «La guarda de dispositivos» en docs/decisiones/cuentas-y-formularios.md.
 *
 *   node herramientas/verificar-metropolitano-guarda.js   (con el sitio en BASE_URL o en el 8777)
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require("./lib/playwright-con-sesion");

const BASE = process.env.BASE_URL || "http://localhost:8777";
let fallas = 0;
const cierto = (n, c, extra) => { if (c) console.log("  ✓ " + n); else { fallas++; console.log("  ✗ " + n + (extra !== undefined ? "\n      " + JSON.stringify(extra).slice(0, 600) : "")); } };
const igual = (n, a, b) => cierto(n, JSON.stringify(a) === JSON.stringify(b), { obtenido: a, esperado: b });

const persona = (o) => Object.assign({ es_delegado: false, sexo: "f", delegacion: null, torneos: [], titulo: null, foto: null, menor: false, responsable: null, documento4: null }, o);
const PERSONAS = [
  persona({ id: "a1", numero: 40, codigo: "MET-0040", rol: "jugador", nombre: "Ana", apellidos: "Mora Solís", nombre_fide: "Mora Solis, Ana", torneos: ["A"], titulo: "WCM", documento4: "0456" }),
  persona({ id: "a2", numero: 41, codigo: "MET-0041", rol: "arbitro", nombre: "Rosa", apellidos: "Vega", nombre_fide: null }),
  persona({ id: "a3", numero: 42, codigo: "MET-0042", rol: "jugador", sexo: "m", nombre: "Juan", apellidos: "Solís <b>Rojas</b>", nombre_fide: "Solis Rojas, Juan", torneos: ["U14"], menor: true, responsable: { nombre: "Marta Rojas", telefono: "8888-1111" } }),
];
const AHORA = () => new Date().toISOString();

/* La guarda (y la organización) deciden su acceso en la base: quien está en el
   equipo puede ser un voluntario con cuenta de alumno y sin paquete, así que
   js/acceso-vigente.js no las tapa. */
{
  const av = fs.readFileSync(path.join(__dirname, "..", "js", "acceso-vigente.js"), "utf8");
  const fuera = (/FUERA_DE_LA_ACADEMIA = new Set\(\[([^\]]*)\]/.exec(av) || [])[1] || "";
  cierto("acceso-vigente.js no tapa la guarda ni la organización (un voluntario sin paquete)", /"metropolitano-guarda\.html"/.test(fuera) && /"metropolitano-organizacion\.html"/.test(fuera), fuera);
}

(async () => {
  const nav = await chromium.launch();
  try {
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", acceptDownloads: true });

    /* ----- 1. Sin permiso ----- */
    console.log("   Sin permiso");
    const n = await ctx.newPage();
    const nErr = []; n.on("pageerror", (e) => nErr.push(e.message));
    await n.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
    await n.route("**/rest/v1/rpc/metropolitano_guarda_personas", (r) => r.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ code: "42501", message: "Solo administración y el equipo organizador usan la guarda de dispositivos." }) }));
    await n.goto(BASE + "/metropolitano-guarda.html");
    await n.locator("#denegado").waitFor({ state: "visible", timeout: 10000 });
    cierto("sin permiso, el candado y nada de la guarda", await n.locator("#denegado").isVisible() && !(await n.locator("#app").isVisible()));
    igual("sin errores sin permiso", nErr, []);
    await n.close();

    /* ----- 2. La mesa ----- */
    console.log("   La mesa");
    // La guarda en memoria, como la lleva la base.
    let guarda = [{ id: "g0", bolsa: 1, inscripcion: "a2", nombre: "Rosa Vega", telefono: null, que: "celular azul", estado: "guardado", entregado: AHORA(), devuelto: null, comprobo: null, retiro: null, nota: null }];
    let sec = 1;
    const llamadas = { entregar: [], devolver: [], deshacer: [] };
    const p = await ctx.newPage();
    const pErr = []; p.on("pageerror", (e) => pErr.push(e.message));
    let pidioMarca = false;
    p.on("request", (q) => { if (/marca-agua-ajedrez-integral\.png/.test(q.url())) pidioMarca = true; });
    await p.addInitScript(() => {
      // Un lector de QR de prueba: «lee» el gafete de la jugadora apenas se abre la cámara.
      window.BarcodeDetector = class { async detect() { return [{ rawValue: window.__qrPrueba || "https://ajedrez-integral.com/metropolitano-2026#mi-ronda=" + encodeURIComponent("Mora Solis, Ana") + "&t=MET-0040" }]; } };
      navigator.mediaDevices.getUserMedia = async () => { const c = document.createElement("canvas"); c.width = 64; c.height = 64; c.getContext("2d").fillRect(0, 0, 64, 64); return c.captureStream(5); };
    });
    const json = (r, cuerpo) => r.fulfill({ contentType: "application/json", body: JSON.stringify(cuerpo) });
    await p.route("**/rest/v1/**", (r) => json(r, []));
    await p.route("**/rest/v1/rpc/metropolitano_guarda_personas", (r) => json(r, PERSONAS));
    // La lista: lo guardado y lo de hoy (el filtro que pide la página, de verdad).
    await p.route("**/rest/v1/metropolitano_guarda?**", (r) => {
      const u = decodeURIComponent(r.request().url());
      const desde = (/entregado\.gte\.([^,)]+)/.exec(u) || [])[1];
      const hoy = (t) => t && desde && new Date(t) >= new Date(desde);
      cierto("la lista pide lo guardado y lo de hoy", /estado\.eq\.guardado/.test(u) && !!desde, u);
      json(r, guarda.filter((g) => g.estado === "guardado" || hoy(g.entregado) || hoy(g.devuelto)));
    });
    await p.route("**/rest/v1/rpc/metropolitano_guarda_entregar", (r) => {
      const q = JSON.parse(r.request().postData()); llamadas.entregar.push(q);
      const x = PERSONAS.find((y) => y.id === q.p_inscripcion);
      const ocupada = guarda.find((g) => g.estado === "guardado" && g.bolsa === q.p_bolsa);
      const suya = x && guarda.find((g) => g.estado === "guardado" && g.inscripcion === x.id);
      if (suya) return json(r, { ok: false, error: x.nombre + " " + x.apellidos + " ya tiene guardada la bolsa " + suya.bolsa + ": lo nuevo va en esa misma bolsa." });
      if (ocupada) return json(r, { ok: false, ocupada: true, error: "La bolsa " + q.p_bolsa + " ya está guardada, a nombre de " + ocupada.nombre + ": usa otra." });
      const fila = { id: "g" + (sec++), bolsa: q.p_bolsa, inscripcion: q.p_inscripcion, nombre: x ? x.nombre + " " + x.apellidos : q.p_nombre, telefono: q.p_telefono || null, que: q.p_que,
        estado: "guardado", entregado: AHORA(), devuelto: null, comprobo: null, retiro: null, nota: null };
      guarda.push(fila); json(r, { ok: true, fila });
    });
    await p.route("**/rest/v1/rpc/metropolitano_guarda_devolver", (r) => {
      const q = JSON.parse(r.request().postData()); llamadas.devolver.push(q);
      const g = guarda.find((y) => y.id === q.p_id);
      Object.assign(g, { estado: "devuelto", devuelto: AHORA(), comprobo: q.p_comprobo, retiro: q.p_retiro || null, nota: q.p_nota || null });
      json(r, { ok: true, fila: g });
    });
    await p.route("**/rest/v1/rpc/metropolitano_guarda_deshacer", (r) => {
      const q = JSON.parse(r.request().postData()); llamadas.deshacer.push(q);
      const g = guarda.find((y) => y.id === q.p_id);
      // Como el índice único: si el número ya se le dio a otra persona, no se puede.
      if (g.estado === "devuelto" && guarda.some((y) => y.estado === "guardado" && (y.bolsa === g.bolsa || (g.inscripcion && y.inscripcion === g.inscripcion))))
        return json(r, { ok: false, error: "La bolsa " + g.bolsa + " ya se le dio a otra persona (o esa persona ya tiene otra bolsa): no se puede deshacer." });
      if (g.estado === "devuelto") Object.assign(g, { estado: "guardado", devuelto: null, comprobo: null, retiro: null, nota: null }); else g.estado = "anulado";
      json(r, { ok: true, fila: g });
    });
    await p.goto(BASE + "/metropolitano-guarda.html");
    await p.waitForFunction(() => /Siguiente bolsa libre/.test(document.getElementById("cifras").textContent), null, { timeout: 15000 });
    const cif = await p.textContent("#cifras");
    cierto("las cifras: 1 guardada y la siguiente bolsa libre es la 2", /Guardadas ahora1/.test(cif) && /Siguiente bolsa libre2/.test(cif), cif);
    cierto("«Lo que sigue guardado» lista la bolsa 1", /Bolsa 1 · Rosa Vega · celular azul/.test(await p.textContent("#guardadas")));

    // El QR del gafete encuentra a la jugadora.
    await p.click("#escanear");
    await p.waitForFunction(() => /Encontrado con el QR/.test(document.getElementById("estado").textContent), null, { timeout: 8000 });
    const tAna = await p.textContent("#resultados");
    cierto("el QR (con el &t= del 30/12) encuentra a la jugadora, con los últimos dígitos del documento", /MET-0040 · WCM Ana Mora Solís/.test(tAna) && /Documento terminado en 0456/.test(tAna), tAna);
    cierto("la cámara se apaga sola al encontrarla", !(await p.locator("#camara").isVisible()) && (await p.getAttribute("#escanear", "aria-expanded")) === "false");
    igual("la bolsa sugerida es la siguiente libre", await p.inputValue("#g-bolsa-a1"), "2");
    await p.click('#resultados button:has-text("+ Celular")');
    await p.click('#resultados button:has-text("+ Reloj inteligente")');
    igual("los botones rápidos escriben lo que deja", await p.inputValue("#g-que-a1"), "celular, reloj inteligente");
    await p.click('[data-entregar="a1"]');
    await p.waitForFunction(() => /Guardado en la bolsa 2/.test(document.getElementById("estado").textContent));
    igual("guardar llama a la base con la bolsa, la inscripción y lo que deja", llamadas.entregar[0], { p_bolsa: 2, p_inscripcion: "a1", p_nombre: null, p_telefono: null, p_que: "celular, reloj inteligente" });
    const bolsaAna = p.locator('#resultados .metro-bolsa[data-bolsa="2"]');
    cierto("la tarjeta pasa a decir qué bolsa buscar, en grande, y qué hay adentro", await bolsaAna.locator(".metro-bolsa-numero").evaluate((e) => e.checkVisibility() && parseFloat(getComputedStyle(e).fontSize) >= 28)
      && /Bolsa 2/.test(await bolsaAna.textContent()) && /Adentro: celular, reloj inteligente/.test(await bolsaAna.textContent()));
    cierto("y las cifras se ponen al día (siguiente libre: 3)", /Guardadas ahora2/.test(await p.textContent("#cifras")) && /Siguiente bolsa libre3/.test(await p.textContent("#cifras")));

    // Devolver: llegó por el QR, así que «mostró el gafete» va marcado.
    cierto("como se llegó por el QR, «Mostró el gafete» va marcado", await bolsaAna.locator('input[value="gafete"]').isChecked());
    await bolsaAna.locator('input[value="identificacion"]').check();
    await bolsaAna.locator("[data-devolver]").click();
    await p.waitForTimeout(300);
    cierto("con identificación y sin nota, no se manda nada", llamadas.devolver.length === 0 && !(await p.locator("dialog[open]").count()));
    await bolsaAna.locator('input[value="gafete"]').check();
    await bolsaAna.locator("[data-devolver]").click();
    await p.waitForSelector("dialog[open]");
    cierto("antes de anotarla, el aviso dice qué bolsa entregar y qué tiene que revisar", /Entrégale la bolsa 2 a Ana Mora Solís/.test(await p.textContent("dialog[open]")) && /celular, reloj inteligente/.test(await p.textContent("dialog[open]")));
    await p.click('dialog[open] button:has-text("Ya la entregué")');
    await p.waitForFunction(() => /Bolsa 2 devuelta/.test(document.getElementById("estado").textContent));
    igual("devolver llama a la base con cómo se comprobó", llamadas.devolver[0], { p_id: "g1", p_comprobo: "gafete", p_retiro: "", p_nota: "" });
    cierto("«Devueltas hoy» la lista, con cómo se comprobó", /Bolsa 2 · Ana Mora Solís · celular, reloj inteligente · a las .* con el gafete/.test(await p.textContent("#devueltas")), await p.textContent("#devueltas"));
    cierto("y su tarjeta vuelve a ofrecer guardar", (await p.locator('[data-entregar="a1"]').count()) === 1);

    // Buscar por el número de la bolsa.
    await p.fill("#buscar", "1");
    await p.waitForSelector('#resultados .metro-bolsa[data-bolsa="1"]');
    const t1 = await p.textContent("#resultados");
    cierto("el número solo encuentra la bolsa guardada con ese número", /MET-0041 · Rosa Vega/.test(t1) && /Adentro: celular azul/.test(t1), t1);
    cierto("buscando por número, «Trajo la ficha 1» va marcado", await p.locator('#resultados .metro-bolsa[data-bolsa="1"] input[value="ficha"]').isChecked());

    // Una bolsa ocupada: la base la rechaza y la página sugiere otra.
    await p.fill("#buscar", "Juan");
    await p.waitForSelector('[data-entregar="a3"]');
    const tJuan = await p.textContent("#resultados");
    cierto("el menor: quién puede retirar por él, y el nombre va como texto", /también puede retirar su responsable: Marta Rojas · 8888-1111/.test(tJuan) && /Solís <b>Rojas<\/b>/.test(tJuan), tJuan);
    await p.fill("#g-bolsa-a3", "1");
    await p.fill("#g-que-a3", "tableta");
    await p.click('[data-entregar="a3"]');
    await p.waitForFunction(() => /ya está guardada, a nombre de Rosa Vega/.test(document.body.textContent));
    // El mensaje sale primero; la sugerencia llega después de volver a leer la
    // guarda. Se espera a que cambie (sin reventar: lo que se mira es el valor).
    await p.waitForFunction(() => document.getElementById("g-bolsa-a3").value !== "1", null, { timeout: 5000 }).catch(() => {});
    igual("una bolsa ocupada la rechaza la base, y la página sugiere la siguiente libre", await p.inputValue("#g-bolsa-a3"), "2");

    // Quien no tiene inscripción.
    await p.fill("#buscar", "");
    await p.click("#abrir-sin-inscripcion");
    cierto("«Alguien sin inscripción» abre su formulario y lo dice", (await p.getAttribute("#abrir-sin-inscripcion", "aria-expanded")) === "true" && await p.locator("#g-nombre-libre").isVisible());
    await p.fill("#g-nombre-libre", "Papá de <i>Juan</i>");
    await p.fill("#g-tel-libre", "8777-0000");
    await p.fill("#g-que-libre", "computadora");
    await p.click('[data-entregar="libre"]');
    await p.waitForFunction(() => /Guardado en la bolsa 2: computadora/.test(document.getElementById("estado").textContent));
    igual("sin inscripción, se manda el nombre y el teléfono", llamadas.entregar[llamadas.entregar.length - 1], { p_bolsa: 2, p_inscripcion: null, p_nombre: "Papá de <i>Juan</i>", p_telefono: "8777-0000", p_que: "computadora" });
    cierto("y el formulario se cierra", !(await p.locator("#g-nombre-libre").count()) && (await p.getAttribute("#abrir-sin-inscripcion", "aria-expanded")) === "false");
    await p.fill("#buscar", "papa");
    await p.waitForSelector('#resultados .metro-bolsa[data-bolsa="2"]');
    cierto("se le encuentra por su nombre, sin «gafete» para elegir, y el nombre va como texto", /Papá de <i>Juan<\/i> · sin inscripción/.test(await p.textContent("#resultados"))
      && !(await p.locator('#resultados input[value="gafete"]').count()));
    const orden = await p.locator("#guardadas li").evaluateAll((xs) => xs.map((x) => (/Bolsa (\d+)/.exec(x.textContent) || [])[1]));
    igual("«Lo que sigue guardado» va por número de bolsa", orden, ["1", "2"]);

    // Deshacer una devolución: la bolsa 2 ya es del papá, así que la base no deja.
    await p.click("#devueltas [data-deshacer]");
    await p.waitForFunction(() => /ya se le dio a otra persona/.test(document.body.textContent));
    igual("«Deshacer» llama a la base, que no deja si el número ya se usó", llamadas.deshacer[0], { p_id: "g1" });
    cierto("y la bolsa sigue en «Devueltas hoy»", /Bolsa 2 · Ana Mora Solís/.test(await p.textContent("#devueltas")));
    // Anular la entrega del papá (se anotó por error).
    await p.fill("#buscar", "bolsa 2");
    await p.click('#resultados [data-anular]');
    await p.waitForSelector("dialog[open]");
    await p.click('dialog[open] button:has-text("Anular la entrega")');
    await p.waitForFunction(() => /Se anuló la entrega de la bolsa 2/.test(document.getElementById("estado").textContent));
    cierto("anular una entrega la saca de lo guardado", llamadas.deshacer.length === 2 && !/Bolsa 2/.test(await p.textContent("#guardadas")));

    // Las llaves de las habitaciones.
    let mov = 1;
    const llaves = [{ cuarto: "301", piso: 3, movimientos: [] }, { cuarto: "302", piso: 3, movimientos: [] }, { cuarto: "401", piso: 4, movimientos: [] }];
    const anotadas = [];
    const mover = (c, o) => c.movimientos.unshift(Object.assign({ id: mov++, nosotros: false, inscripcion: null, nombre: null, nota: null, anotado: AHORA() }, o));
    await p.route("**/rest/v1/rpc/metropolitano_llaves_ver", (r) => json(r, llaves));
    await p.route("**/rest/v1/rpc/metropolitano_llaves_recibir", (r) => {
      const sin = llaves.filter((c) => !c.movimientos.length); sin.forEach((c) => mover(c, { nosotros: true }));
      json(r, { ok: true, cuantas: sin.length });
    });
    await p.route("**/rest/v1/rpc/metropolitano_llaves_anotar", (r) => {
      const q = JSON.parse(r.request().postData()); anotadas.push(q);
      const c = llaves.find((y) => y.cuarto === q.p_cuarto), u = c.movimientos[0];
      if ((u ? u.id : null) !== q.p_visto) return json(r, { ok: false, cambio: true, error: "La llave de la " + q.p_cuarto + " se acaba de anotar en otro celular: revisa quién la tiene ahora." });
      const x = PERSONAS.find((y) => y.id === q.p_inscripcion);
      mover(c, { nosotros: q.p_nosotros, inscripcion: q.p_inscripcion, nombre: q.p_nosotros ? null : x ? x.nombre + " " + x.apellidos : q.p_nombre, nota: q.p_nota });
      json(r, { ok: true });
    });
    const llave = (n) => p.locator('[data-llave="' + n + '"]');
    const dice = (n, t) => p.waitForFunction(([k, s]) => { const e = document.querySelector('[data-llave="' + k + '"]'); return e && e.textContent.includes(s); }, [n, t], { timeout: 5000 }).then(() => true, () => false);
    cierto("las llaves empiezan cerradas", !(await p.locator("#llaves").isVisible()) && (await p.getAttribute("#abrir-llaves", "aria-expanded")) === "false");
    await p.click("#abrir-llaves");
    cierto("una llave sin movimientos sale «sin anotar», no como nuestra", await dice("301", "sin anotar") && /La tenemos nosotros: 0 · La tiene alguien: 0 · Sin anotar: 3/.test(await p.textContent("#llaves-cuenta")));
    await p.click('[data-alguien="301"]');
    await p.fill("#llave-quien", "MET-0040 · Ana Mora Solís");
    await p.fill("#llave-nota", "dos copias");
    await p.click('[data-llave="301"] button[type=submit]');
    cierto("la llave dice quién la tiene, con su código y la nota", await dice("301", "la tiene Ana Mora Solís (MET-0040)") && /dos copias/.test(await llave("301").textContent()));
    igual("con el código, se manda la inscripción", anotadas[0], { p_cuarto: "301", p_nosotros: false, p_inscripcion: "a1", p_nombre: null, p_nota: "dos copias", p_visto: null });
    await p.click("#llaves-recibir");
    await p.click('dialog[open] button:has-text("Sí, las tenemos")');
    cierto("«las sin anotar las tenemos nosotros» no toca la que tiene alguien", await dice("302", "la tenemos nosotros") && await dice("401", "la tenemos nosotros") && await dice("301", "la tiene Ana") && !(await p.locator("#llaves-recibir").isVisible()));
    await p.click('[data-alguien="302"]');
    await p.click('[data-llave="302"] button[type=submit]');
    await p.waitForTimeout(200);
    igual("sin nombre no se manda nada", anotadas.length, 1);
    await p.fill("#llave-quien", "Tío <b>Beto</b>");
    await p.click('[data-llave="302"] button[type=submit]');
    cierto("quien no está inscrito va por su nombre, como texto", await dice("302", "la tiene Tío <b>Beto</b>") && anotadas[1].p_inscripcion === null);
    await p.selectOption("#llaves-filtro", "persona");
    igual("el filtro deja solo las que tiene alguien", await p.locator("[data-llave]").evaluateAll((xs) => xs.map((x) => x.dataset.llave)), ["301", "302"]);
    await p.fill("#llaves-buscar", "ana mora");
    igual("se busca por el nombre", await p.locator("[data-llave]").evaluateAll((xs) => xs.map((x) => x.dataset.llave)), ["301"]);
    await p.fill("#llaves-buscar", ""); await p.selectOption("#llaves-filtro", "");
    await p.click('[data-nosotros="301"]');
    cierto("al devolverla, la tenemos nosotros y queda el historial", await dice("301", "la tenemos nosotros") && /se la llevó Ana Mora Solís/.test(await llave("301").textContent()), await llave("301").textContent());
    mover(llaves[2], { nombre: "Otro celular" });   // alguien más la anotó sin que esta pantalla lo sepa
    await p.click('[data-alguien="401"]');
    await p.fill("#llave-quien", "Rosa Vega");
    await p.click('[data-llave="401"] button[type=submit]');
    cierto("si otro celular la anotó antes, no se pisa y se ve lo suyo", await dice("401", "la tiene Otro celular"));
    igual("el nombre completo también se reconoce como inscrito", anotadas[anotadas.length - 1].p_inscripcion, "a2");
    if (process.env.CAPTURA) {
      await p.locator("#llaves").screenshot({ path: process.env.CAPTURA + "/llaves.png" });
      await p.setViewportSize({ width: 375, height: 800 });
      await p.click('[data-alguien="302"]');
      await p.evaluate(() => document.documentElement.classList.add("dark")); await p.waitForTimeout(700);
      await p.locator("#llaves").screenshot({ path: process.env.CAPTURA + "/llaves-cel.png" });
      await p.evaluate(() => document.documentElement.classList.remove("dark"));
      await p.click('[data-alguien="302"]');
      await p.setViewportSize({ width: 1280, height: 900 });
    }

    // Las fichas.
    const dim = await p.evaluate(async () => { const c = await window.MetroGuarda._paginaFichas(Array.from({ length: 16 }, (_, i) => i + 1)); return [c.width, c.height]; });
    igual("una página de fichas: A4 a 300 ppp", dim, [2480, 3508]);
    cierto("las fichas llevan la marca de agua de Ajedrez Integral", pidioMarca);
    await p.fill("#fichas-desde", "1"); await p.fill("#fichas-hasta", "20");
    const [descarga] = await Promise.all([p.waitForEvent("download"), p.click("#fichas-bajar")]);
    const ruta = await descarga.path();
    const pdf = fs.readFileSync(ruta, "latin1");
    cierto("baja un PDF con 2 páginas (16 + 4 fichas)", pdf.startsWith("%PDF") && (pdf.match(/\/Type\s*\/Page[^s]/g) || []).length === 2 && /fichas de la guarda 1-20\.pdf$/.test(descarga.suggestedFilename()), descarga.suggestedFilename());
    await p.fill("#fichas-hasta", "900");
    await p.click("#fichas-bajar");
    await p.waitForFunction(() => /400 fichas/.test(document.body.textContent));
    cierto("más de 400 fichas de una vez: lo dice y no arma nada", true);
    igual("sin errores en la mesa", pErr, []);

    // En el celular: nada se sale de lado.
    await p.setViewportSize({ width: 375, height: 800 });
    await p.fill("#buscar", "Juan");
    await p.waitForSelector('[data-entregar="a3"]');
    cierto("en el celular no hay desplazamiento de lado", await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await p.close();
  } finally { await nav.close(); }
  console.log(fallas ? `\n✗ ${fallas} comprobaciones fallaron.` : "\nLa guarda de dispositivos del Metropolitano funciona como se pidió.");
  process.exit(fallas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
