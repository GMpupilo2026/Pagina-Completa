#!/usr/bin/env node
/* Verifica el portón del parqueo del Metropolitano 2026
 * (metropolitano-porton.html, js/metropolitano-porton.js y la regla común,
 * js/metropolitano-placa.js).
 *
 * Con un doble de Supabase (nunca la base real) y el reloj de la página puesto
 * el 27/12/2026 a las 9:00 en Costa Rica:
 *   - sin permiso (42501), el candado;
 *   - con la placa completa contesta sola, sin tocar nada: verde si tiene
 *     acceso; roja, con el motivo, si el pago no está verificado, si apartó
 *     otro día, si no está en la lista o si el espacio ya se usó con la otra
 *     placa; da igual con guion, espacio o minúsculas;
 *   - con la placa a medias no dice ni sí ni no: ofrece las que coinciden;
 *   - «Revisar» (o la tecla) contesta, y NO anota la entrada;
 *   - «Anotar que entró» la manda a la base y deja lista la siguiente;
 *   - sin la lista no dice que no; si el internet se cae después, sigue
 *     contestando y dice de qué hora es la lista;
 *   - sin internet (js/metropolitano-porton-sin-red.js), con el service worker
 *     de verdad: se descarga sola, se vuelve a abrir sin red y con el token
 *     vencido, contesta y anota; lo anotado espera en el celular y al volver la
 *     señal se manda una vez, con su hora; lo que la base rechaza se dice; al
 *     cerrar la sesión, sin permiso o pasado el torneo, la lista se borra;
 *   - un «no» vuelve a leer la lista: si el pago se acaba de verificar, pasa a sí;
 *   - un día sin parqueo lo avisa y no deja anotar;
 *   - de forma horizontal ocupa toda la pantalla, sin bajar ni barra de lado, sin
 *     el encabezado ni el pie; el teclado propio escribe la placa, el nombre y
 *     el celular, y sus teclas se pueden tocar (se miden);
 *   - «Dejar pasar y cobrarle después»: pide nombre, celular y su permiso, lo
 *     manda a la base y la placa queda en verde; un día sin parqueo, practica;
 *   - se instala como su propia app, horizontal;
 *   - contraste AA de las dos respuestas, texto de la gente como texto, y en el
 *     celular la respuesta se ve sin bajar ni barra de lado.
 *
 * Ver «El portón: la placa y sí o no» en docs/decisiones/cuentas-y-formularios.md.
 *
 *   node herramientas/verificar-metropolitano-porton.js   (con el sitio en BASE_URL o en el 8777)
 *   CAPTURAS=<carpeta> guarda las pantallas.
 */
"use strict";
const path = require("path");
const { chromium } = require("./lib/playwright-con-sesion");

const BASE = process.env.BASE_URL || "http://localhost:8777";
let fallas = 0;
const cierto = (n, c, extra) => { if (c) console.log("  ✓ " + n); else { fallas++; console.log("  ✗ " + n + (extra !== undefined ? "\n      " + JSON.stringify(extra).slice(0, 600) : "")); } };
const igual = (n, a, b) => cierto(n, JSON.stringify(a) === JSON.stringify(b), { obtenido: a, esperado: b });

const HOY = "2026-12-27";
const fila = (o) => Object.assign({ nombre_fide: null, sexo: "f", es_delegado: false, delegacion: null, parqueo: true, placa2: null, pago_verificado: true, rol: "jugador" }, o);
const filasNuevas = () => [
  fila({ id: "p1", numero: 41, nombre: "Rosa", apellidos: "Vega", placa: "BCD123", placa2: "MOT456", parqueo_dias: [HOY, "2026-12-28"] }),
  fila({ id: "p2", numero: 42, nombre: "Juan", apellidos: "Solís <b>Rojas</b>", placa: "BCD789", parqueo_dias: [HOY] }),
  fila({ id: "p3", numero: 43, nombre: "Eva", apellidos: "Ríos", placa: "QRS555", parqueo_dias: ["2026-12-28"] }),
  fila({ id: "p4", numero: 44, nombre: "Leo", apellidos: "Mata", placa: "TUV111", parqueo_dias: [HOY], pago_verificado: false }),
  fila({ id: "p5", numero: 45, nombre: "Ada", apellidos: "Cruz", placa: "123456", parqueo_dias: [HOY], delegacion: "Escazú" }),
  // Un proveedor: no se inscribe ni paga, y su entrada de hoy viene en su fila.
  fila({ id: "v1", numero: null, libre: true, nombre: "Café Prueba", apellidos: "", rol: "proveedor", delegacion: "Proveedor", placa: "CL909131", parqueo_dias: [HOY], entradas: [] }),
  fila({ id: "v2", numero: null, libre: true, nombre: "Tienda Prueba", apellidos: "", rol: "proveedor", delegacion: "Proveedor", placa: "WWW094", parqueo_dias: [HOY], entradas: [{ inscripcion: "v2", dia: "2026-12-26", placa: "WWW094", entro: "2026-12-26T14:00:00Z" }, { inscripcion: "v2", dia: HOY, placa: "WWW094", entro: HOY + "T14:10:00Z" }] }),
];
const json = (r, cuerpo) => r.fulfill({ contentType: "application/json", body: JSON.stringify(cuerpo) });

async function abrir(ctx, m, ahora) {
  const p = await ctx.newPage();
  p.errores = []; p.on("pageerror", (e) => p.errores.push(e.message));
  if (ahora) { await p.clock.install({ time: new Date(ahora) }); }
  await p.route("**/rest/v1/**", (r) => json(r, []));
  await p.route("**/rest/v1/rpc/metropolitano_parqueo_lista", (r) => {
    m.lecturas++;
    if (m.caida) return r.abort();
    if (m.sinPermiso) return r.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ code: "42501", message: "No." }) });
    json(r, m.filas);
  });
  await p.route("**/rest/v1/metropolitano_parqueo_entradas**", (r) => {
    if (m.caida) return r.abort();
    const dia = (/dia=eq\.([0-9-]+)/.exec(decodeURIComponent(r.request().url())) || [])[1];
    json(r, m.entradas.filter((e) => e.dia === dia));
  });
  await p.route("**/rest/v1/rpc/metropolitano_parqueo_entrada", (r) => {
    const q = JSON.parse(r.request().postData()); m.pedidas.push(q);
    if (m.caida) return r.abort();
    const x = m.filas.find((f) => f.placa === q.p_placa || f.placa2 === q.p_placa);
    let e = m.entradas.find((y) => y.inscripcion === x.id && y.dia === HOY);
    const nueva = !e;
    if (nueva) { e = { inscripcion: x.id, dia: HOY, placa: q.p_placa, entro: HOY + "T15:00:00Z" }; m.entradas.push(e); }
    if (nueva && q.p_entro) e.entro = q.p_entro;
    const misma = e.placa === q.p_placa;
    json(r, { id: x.id, dia: HOY, ok: misma, estado: nueva ? "entra" : misma ? "misma_placa" : "ya_ingreso", entro: e.entro, entro_placa: e.placa, error: misma ? null : "Ya ingresó ese cupo hoy, con la placa " + e.placa + "." });
  });
  await p.route("**/rest/v1/rpc/metropolitano_parqueo_manual_porton", (r) => (m.caida ? r.abort() : json(r, m.manuales)));
  await p.route("**/rest/v1/rpc/metropolitano_parqueo_manual_anotar", (r) => {
    if (m.caida) return r.abort();
    const q = JSON.parse(r.request().postData()); m.aMano.push(q);
    if (m.yaPago === q.p_placa) return json(r, { ok: false, estado: "tiene_acceso", error: "Sí tiene acceso." });
    const fila = { id: "m" + m.aMano.length, dia: HOY, placa: q.p_placa, nombre: q.p_nombre, entro: q.p_entro || HOY + "T15:05:00Z", cobrado: false };
    m.manuales.push(fila);
    json(r, { ok: true, estado: "anotado", fila });
  });
  await p.goto(BASE + "/metropolitano-porton.html");
  return p;
}
const mundo = () => ({ filas: filasNuevas(), entradas: [], pedidas: [], manuales: [], aMano: [], lecturas: 0, caida: false, sinPermiso: false });
const tipo = (p) => p.getAttribute("#respuesta", "data-tipo");
const texto = (p) => p.textContent("#respuesta");
const esperar = (p, t, re) => p.waitForFunction(([a, b]) => { const c = document.getElementById("respuesta"); return c.dataset.tipo === a && new RegExp(b).test(c.textContent); }, [t, re], { timeout: 8000 });
const prueba = async (p, nombre, placa, t, re) => {
  await p.fill("#placa", placa);
  const ok = await esperar(p, t, re).then(() => true, () => false);
  cierto(nombre, ok, { tipo: await tipo(p), texto: await texto(p) });
};
// El contraste de lo pintado de verdad.
const contraste = (p) => p.evaluate(() => {
  const n = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
  const l = (c) => { const [r, g, b] = n(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const c = getComputedStyle(document.getElementById("respuesta")); const a = l(c.color), b = l(c.backgroundColor);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
});

(async () => {
  const nav = await chromium.launch();
  const captura = async (p, nombre) => { if (process.env.CAPTURAS) await p.screenshot({ path: path.join(process.env.CAPTURAS, nombre + ".png") }); };
  try {
    const ctx = await nav.newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: "block" });
    const AHORA = HOY + "T15:00:00Z";

    console.log("   Sin permiso");
    let m = Object.assign(mundo(), { sinPermiso: true });
    let p = await abrir(ctx, m, AHORA);
    await p.locator("#denegado").waitFor({ state: "visible", timeout: 25000 });
    cierto("sin permiso, el candado y no la placa", !(await p.locator("#placa").isVisible()));
    await p.close();

    console.log("   La placa y sí o no");
    m = mundo();
    p = await abrir(ctx, m, AHORA);
    await p.locator("#placa").waitFor({ state: "visible", timeout: 25000 });
    cierto("el cursor ya está en la placa", await p.evaluate(() => document.activeElement.id === "placa"));
    await prueba(p, "la placa a medias no contesta: ofrece las que coinciden", "BCD", "nada", "BCD123.*BCD789");
    await captura(p, "a-medias");
    await p.click('#respuesta [data-placa="BCD789"]');
    cierto("tocar una la revisa: sí", (await tipo(p)) === "si" && /SÍ TIENE ACCESO/.test(await texto(p)));
    cierto("lo escrito por la gente va como texto", /<b>Rojas<\/b>/.test(await texto(p)) && (await p.locator("#respuesta b").count()) === 0);
    await prueba(p, "la placa completa contesta sola: sí", "BCD123", "si", "SÍ TIENE ACCESO.*BCD123.*Rosa Vega");
    await captura(p, "si");
    cierto("el verde tiene contraste AA", (await contraste(p)) >= 4.5, await contraste(p));
    cierto("en el celular la respuesta y el botón se ven sin bajar", await p.evaluate(() => document.getElementById("anotar").getBoundingClientRect().bottom <= innerHeight && scrollY === 0), await p.evaluate(() => document.getElementById("anotar").getBoundingClientRect().bottom));
    cierto("y sin barra de lado", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await prueba(p, "con guion, espacio y minúsculas es la misma", "bcd - 123", "si", "BCD123");
    await prueba(p, "sin el pago verificado: no, y por qué", "TUV111", "no", "NO TIENE ACCESO.*pago no está verificado");
    cierto("con un «no», sin botón para anotar", !(await p.locator("#anotar").isVisible()));
    cierto("el rojo tiene contraste AA", (await contraste(p)) >= 4.5, await contraste(p));
    await prueba(p, "apartó otro día: no, y dice cuáles", "QRS555", "no", "No apartó este día.*28");
    await prueba(p, "una que no está: no", "ZZZ000", "no", "no está en la lista");
    await captura(p, "no");
    await prueba(p, "un proveedor, que no paga: sí, con su nombre", "cl 909131", "si", "SÍ TIENE ACCESO.*Café Prueba · Proveedor");
    cierto("y se le puede anotar la entrada", await p.locator("#anotar").isVisible());
    await prueba(p, "un proveedor que ya entró hoy: sí, y a qué hora", "WWW094", "si", "Ya había entrado hoy a las 8:10");
    await prueba(p, "una letra mal: no, pero ofrece la parecida", "BCD124", "no", "Parecidas:.*BCD123");
    await prueba(p, "CL123456 ofrece la 123456 registrada", "CL123456", "nada", "123456");
    await prueba(p, "dos caracteres que no coinciden con nada: todavía no dice que no", "ZZ", "nada", "Sigue escribiendo");
    await p.fill("#placa", "BCD1"); await p.press("#placa", "Enter");
    cierto("«Revisar» con la placa a medias: no", (await tipo(p)) === "no", await texto(p));

    console.log("   Anotar la entrada");
    await p.fill("#placa", "BCD123"); await p.press("#placa", "Enter");
    await esperar(p, "si", "BCD123");
    igual("la tecla de revisar no anota nada", m.pedidas, []);
    await p.click("#anotar");
    await p.waitForFunction(() => /Anotada la entrada de BCD123/.test(document.getElementById("anotado").textContent));
    igual("el botón la manda a la base con la placa", m.pedidas, [{ p_placa: "BCD123" }]);
    cierto("y queda lista la siguiente", await p.evaluate(() => document.getElementById("placa").value === "" && document.activeElement.id === "placa"));
    await prueba(p, "la misma placa otra vez: sí, y dice a qué hora entró", "BCD123", "si", "Ya había entrado hoy");
    cierto("sin volver a anotarla", !(await p.locator("#anotar").isVisible()));
    await prueba(p, "la otra placa del mismo espacio: no", "MOT456", "no", "ya se usó hoy: entró la placa BCD123");

    console.log("   La lista al día y sin internet");
    await p.fill("#placa", "");
    m.filas.find((x) => x.id === "p4").pago_verificado = true;
    await p.clock.runFor(5000);
    await prueba(p, "si el pago se acaba de verificar, el «no» pasa solo a sí", "TUV111", "si", "Leo Mata");
    m.caida = true;
    await p.clock.runFor(21000);
    await p.waitForFunction(() => /Sin conexión/.test(document.getElementById("lista-estado").textContent), null, { timeout: 8000 });
    await prueba(p, "sin internet sigue contestando con la última lista", "123456", "si", "Ada Cruz · Escazú");
    const antes = m.pedidas.length;
    await p.click("#anotar");
    await p.waitForFunction(() => /Anotada 123456 .*en este celular/.test(document.getElementById("anotado").textContent), null, { timeout: 8000 });
    cierto("lo anotado sin señal queda en el celular, y arriba dice que falta enviarlo", /1 anotada sin enviar/.test(await p.textContent("#lista-estado")), await p.textContent("#lista-estado"));
    await prueba(p, "y esa placa ya cuenta como que entró", "123456", "si", "Ya había entrado hoy a las 9:00");
    m.caida = false;
    await p.clock.runFor(21000);
    await p.waitForFunction(() => /Lista al día/.test(document.getElementById("lista-estado").textContent) && !/sin enviar/.test(document.getElementById("lista-estado").textContent), null, { timeout: 8000 });
    const mandadas = m.pedidas.slice(antes + 1);
    cierto("al volver la señal se manda sola, una vez y con la hora en que pasó", mandadas.length === 1 && mandadas[0].p_placa === "123456" && new RegExp("^" + HOY + "T15:0").test(mandadas[0].p_entro || ""), mandadas);
    await p.clock.runFor(21000);
    igual("y no se vuelve a mandar", m.pedidas.length, antes + 2);
    igual("sin errores en la página", p.errores, []);
    await p.close();

    m = Object.assign(mundo(), { caida: true });
    const limpio = await nav.newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: "block" });
    p = await abrir(limpio, m, AHORA);
    await p.locator("#placa").waitFor({ state: "visible", timeout: 25000 });
    await prueba(p, "si nunca se pudo leer la lista, no dice que no", "BCD123", "nada", "Todavía no hay lista");
    await limpio.close();

    console.log("   Un día sin parqueo, y en oscuro");
    m = mundo();
    p = await abrir(ctx, m, "2026-12-20T15:00:00Z");
    await p.locator("#placa").waitFor({ state: "visible", timeout: 25000 });
    m.filas[0].parqueo_dias = ["2026-12-26"]; await p.clock.runFor(21000);
    await prueba(p, "antes del torneo contesta por el primer día", "BCD123", "si", "SÍ TIENE ACCESO");
    cierto("lo avisa y no deja anotar", /Hoy no hay parqueo.*26 de diciembre/.test(await p.textContent("#otro-dia")) && await p.locator("#otro-dia").isVisible() && !(await p.locator("#anotar").isVisible()));
    await p.evaluate(() => document.documentElement.classList.add("dark"));
    await p.clock.runFor(1000); await p.waitForTimeout(500);   // el cambio de color es gradual
    await captura(p, "oscuro");
    cierto("en oscuro, la respuesta también tiene contraste AA", (await contraste(p)) >= 4.5);
    // Se usa al sol: la pantalla va en claro aunque la plataforma esté en oscuro, y todo se lee.
    const claro = await p.evaluate(() => {
      const l = (s) => { const [r, g, b] = s.match(/[\d.]+/g).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const fondo = (e) => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/, 0\)$/.test(c)) return c; } return "rgb(255, 255, 255)"; };
      const malos = [...document.querySelectorAll("#app button, #app label, #app p, #app span, #app a, #placa, #m-nombre, #m-telefono")].filter((e) => {
        const a = l(getComputedStyle(e).color), b = l(fondo(e));
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) < 4.5;
      }).map((e) => e.id || e.className || e.textContent);
      return { fondo: l(getComputedStyle(document.getElementById("app")).backgroundColor) > 0.7, malos };
    });
    cierto("en oscuro sigue clara, y cada texto, tecla y botón tiene contraste AA", claro.fondo && !claro.malos.length, claro);
    await p.close();

    console.log("   Horizontal, en todo el celular");
    for (const [w, h] of [[740, 320], [844, 390]]) {
      m = mundo();
      m.manuales = [{ id: "v1", dia: "2026-12-26", placa: "OLD001", nombre: "Pia Sol", entro: "2026-12-26T15:00:00Z", cobrado: false }];
      p = await abrir(ctx, m, AHORA);
      await p.setViewportSize({ width: w, height: h });
      await p.locator("#placa").waitFor({ state: "visible", timeout: 25000 });
      const medida = () => p.evaluate(() => {
        const a = document.getElementById("app").getBoundingClientRect();
        const fuera = [...document.querySelectorAll("#app button, #app input")].filter((x) => x.checkVisibility()).map((x) => [x, x.getBoundingClientRect()]).filter(([, q]) => q.left < 0 || q.top < 0 || q.right > innerWidth + .5 || q.bottom > innerHeight + .5).map(([x]) => x.id || x.textContent);
        const teclas = [...document.querySelectorAll(".porton-tecla")].map((x) => x.getBoundingClientRect());
        return { llena: Math.round(a.width) === innerWidth && Math.round(a.height) === innerHeight, fuera, alto: Math.min(...teclas.map((q) => q.height)), ancho: Math.min(...teclas.map((q) => q.width)),
          sobra: ["#header", "#migas", "footer"].filter((x) => document.querySelector(x).checkVisibility()), barra: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight };
      });
      let md = await medida();
      cierto(w + "×" + h + ": llena la pantalla, sin encabezado ni pie, y todo a la vista", md.llena && !md.sobra.length && !md.fuera.length && !md.barra, md);
      cierto("las teclas se pueden tocar (24 px o más)", md.alto >= 24 && md.ancho >= 24, md);
      for (const t of "ZZZ99") await p.click('[data-tecla="' + t + '"]');
      await p.click('[data-tecla="<"]'); await p.click('[data-tecla="9"]'); await p.click('[data-tecla="9"]');
      igual("el teclado propio escribe y borra", await p.inputValue("#placa"), "ZZZ999");
      cierto("y el del celular no se abre", (await p.getAttribute("#placa", "inputmode")) === "none" && await p.evaluate(() => document.activeElement.id === "placa"));
      await esperar(p, "no", "no está en la lista");
      await captura(p, "horizontal-no-" + w);
      cierto("la respuesta queda a la derecha de la placa", await p.evaluate(() => document.getElementById("respuesta").getBoundingClientRect().left > document.getElementById("placa").getBoundingClientRect().right));

      await p.click("#dejar");
      md = await medida();
      cierto("al dejar pasar, todo sigue a la vista", !md.fuera.length && !md.barra, md);
      for (const t of ["A", "N", "A", "_", "M", "O", "R", "A"]) await p.click('[data-tecla="' + t + '"]');
      await p.click("#m-guardar");
      igual("sin el celular no se guarda", [m.aMano.length, await p.evaluate(() => document.activeElement.id)], [0, "m-telefono"]);
      for (const t of "88887777") await p.click('[data-tecla="' + t + '"]');
      await captura(p, "horizontal-manual-" + w);
      await p.click("#m-guardar"); await p.waitForTimeout(150);
      igual("ni sin su permiso", m.aMano.length, 0);
      await p.check("#m-acepta"); await p.click("#m-guardar");
      await p.waitForFunction(() => /ZZZ999 puede pasar/.test(document.getElementById("anotado").textContent), null, { timeout: 8000 });
      igual("se manda a la base la placa, el nombre y el celular", m.aMano, [{ p_placa: "ZZZ999", p_nombre: "Ana Mora", p_telefono: "88887777" }]);
      cierto("y queda lista la siguiente", await p.evaluate(() => document.getElementById("placa").value === "" && document.activeElement.id === "placa"));
      await prueba(p, "esa placa ya sale en verde", "ZZZ999", "si", "Ya se dejó pasar hoy.*cobrarle después.*Ana Mora");
      await captura(p, "horizontal-si-" + w);
      await prueba(p, "una que quedó debiendo otro día, lo dice", "OLD001", "no", "Debe el parqueo de:.*26");
      await prueba(p, "a quien está inscrito se le pone el nombre solo", "QRS555", "no", "Eva Ríos");
      await p.click("#dejar");
      igual("el nombre ya viene y el cursor está en el celular", [await p.inputValue("#m-nombre"), await p.evaluate(() => document.activeElement.id)], ["EVA RÍOS", "m-telefono"]);
      m.caida = true;
      await p.fill("#m-telefono", "8888 1111"); await p.check("#m-acepta"); await p.click("#m-guardar");
      await p.waitForFunction(() => /QRS555 puede pasar.*en este celular/.test(document.getElementById("anotado").textContent), null, { timeout: 8000 });
      cierto("sin internet, el carro por cobrar también queda en el celular", /1 anotada sin enviar/.test(await p.textContent("#lista-estado")));
      md = await medida();
      cierto("con eso escrito arriba, todo sigue a la vista", !md.fuera.length && !md.barra, md);
      m.yaPago = "QRS555"; m.caida = false;
      await p.clock.runFor(21000);
      await p.waitForFunction(() => /Lista al día/.test(document.getElementById("lista-estado").textContent) && !/sin enviar/.test(document.getElementById("lista-estado").textContent), null, { timeout: 8000 });
      cierto("si mientras tanto pagó, no se le cobra: se anota su entrada, con la misma hora", m.aMano.length === 2 && m.pedidas.length === 1 && m.pedidas[0].p_placa === "QRS555" && !!m.pedidas[0].p_entro && m.pedidas[0].p_entro === m.aMano[1].p_entro, [m.aMano, m.pedidas]);
      await prueba(p, "una placa para cancelar", "ZZZ777", "no", "no está en la lista");
      await p.click("#dejar"); await p.click("#m-cancelar");
      cierto("cancelar vuelve a la placa", await p.locator("#placa").isVisible() && !(await p.locator("#manual").isVisible()));
      igual("sin errores", p.errores, []);
      await p.close();
    }
    m = mundo();
    p = await abrir(ctx, m, "2026-12-20T15:00:00Z");
    await p.setViewportSize({ width: 740, height: 320 });
    await p.locator("#placa").waitFor({ state: "visible", timeout: 25000 });
    await p.fill("#placa", "ZZZ999"); await p.click("#dejar");
    await p.fill("#m-nombre", "Ana"); await p.fill("#m-telefono", "88887777"); await p.check("#m-acepta"); await captura(p, "horizontal-practica"); await p.click("#m-guardar");
    await p.waitForFunction(() => /Práctica: ZZZ999.*No se guardó nada/.test(document.getElementById("anotado").textContent), null, { timeout: 8000 });
    igual("un día sin parqueo se practica y no se manda nada", m.aMano, []);
    await p.click("#mas"); await captura(p, "horizontal-mas");
    cierto("«Más» abre el menú con cómo instalarla", /Instalarla como app/.test(await p.textContent("#mas-dialogo[open]")));
    await p.close();
    const man = JSON.parse(require("fs").readFileSync(path.join(__dirname, "../manifest-metropolitano-porton.json"), "utf8"));
    cierto("se instala como su propia app: horizontal y a toda la pantalla", man.orientation === "landscape" && man.display_override[0] === "fullscreen" && man.start_url === "/metropolitano-porton.html", man);

    console.log("   Descargada, sin internet de verdad");
    {
      // Con el service worker del sitio y las rutas en el contexto: lo que cuenta es la red.
      const c2 = await nav.newContext({ viewport: { width: 740, height: 320 } });
      m = mundo();
      p = await abrir(c2, m, AHORA);
      await p.waitForFunction(() => /sirve sin internet/.test(document.getElementById("lista-estado").textContent), null, { timeout: 30000 }).catch(() => {});
      cierto("al abrirla con internet se descarga sola y lo dice", /sirve sin internet/.test(await p.textContent("#lista-estado")), await p.textContent("#lista-estado"));
      await captura(p, "sin-red-al-dia");
      const guardado = await p.evaluate(() => localStorage.getItem("metro_porton_lista_v1"));
      cierto("la lista queda en el celular sin lo que el portón no usa", /BCD123/.test(guardado) && !/nombre_fide|numero|sexo/.test(guardado), guardado);
      await p.click("#mas");
      cierto("«Más» dice cuántas placas hay y tiene el botón", /Descargada en este celular: 8 placas/.test(await p.textContent("#sin-red-estado")), await p.textContent("#sin-red-estado"));
      const lee = m.lecturas;
      await p.click("#sin-red-bajar");
      await p.waitForFunction(() => /✓ Descargada/.test(document.getElementById("sin-red-estado").textContent), null, { timeout: 15000 });
      cierto("«Descargar los datos ahora» vuelve a leer la lista", m.lecturas > lee);
      await captura(p, "sin-red-mas");
      await p.close();

      await c2.setOffline(true); m.caida = true;
      const vencer = (exp) => c2.addInitScript((e) => { const k = Object.keys(localStorage).find((x) => /-auth-token$/.test(x)); const v = JSON.parse(localStorage.getItem(k)); v.expires_at = e; localStorage.setItem(k, JSON.stringify(v)); }, exp);
      await vencer(1000);
      p = await c2.newPage(); p.errores = []; p.on("pageerror", (e) => p.errores.push(e.message));
      await p.clock.install({ time: new Date(HOY + "T18:00:00Z") });
      const t0 = Date.now();
      await p.goto(BASE + "/metropolitano-porton.html");
      const abre = await p.locator("#placa").waitFor({ state: "visible", timeout: 10000 }).then(() => true, () => false);
      cierto("sin red y con el token vencido, abre enseguida y no manda al login", abre && /metropolitano-porton/.test(p.url()) && Date.now() - t0 < 6000, [p.url(), Date.now() - t0]);
      cierto("dice que está sin conexión y de qué hora es la lista", /Sin conexión.*las 9:0/.test(await p.textContent("#lista-estado")), await p.textContent("#lista-estado"));
      await prueba(p, "contesta que sí", "BCD123", "si", "Rosa Vega");
      await captura(p, "sin-red-si");
      await p.click("#anotar");
      await prueba(p, "contesta que no, y por qué", "TUV111", "no", "pago no está verificado");
      await prueba(p, "la otra placa del espacio anotado sin señal: no", "MOT456", "no", "entró la placa BCD123 a las 12:0");
      await prueba(p, "otra más, para anotar", "BCD789", "si", "Juan");
      await p.click("#anotar");
      cierto("dice cuántas faltan por enviar", /2 anotadas sin enviar/.test(await p.textContent("#lista-estado")), await p.textContent("#lista-estado"));
      await captura(p, "sin-red-cola");
      igual("sin errores en la página", p.errores, []);
      await p.close();

      // Vuelve el internet: BCD123 entra; el espacio de BCD789 lo usó otra placa desde otro celular.
      await c2.setOffline(false); m.caida = false; m.pedidas = [];
      m.filas[1].placa2 = "OTRA99"; m.entradas = [{ inscripcion: "p2", dia: HOY, placa: "OTRA99", entro: HOY + "T14:00:00Z" }];
      await vencer(4102444800);
      p = await abrir(c2, m, HOY + "T19:00:00Z");
      await p.waitForFunction(() => /1 por revisar/.test(document.getElementById("lista-estado").textContent), null, { timeout: 15000 }).catch(() => {});
      igual("con internet se mandan las dos, en orden y con su hora", m.pedidas.map((q) => [q.p_placa, String(q.p_entro).slice(0, 13)]), [["BCD123", HOY + "T18"], ["BCD789", HOY + "T18"]]);
      cierto("la que la base no aceptó se avisa, no se pierde callada", /1 por revisar en «Más»/.test(await p.textContent("#lista-estado")), await p.textContent("#lista-estado"));
      await p.click("#mas");
      cierto("y «Más» dice cuál y por qué", /BCD789.*Ya ingresó ese cupo hoy, con la placa OTRA99/.test(await p.textContent("#sin-red-cola")), await p.textContent("#sin-red-cola"));
      await captura(p, "sin-red-rechazada");
      await p.click("#sin-red-cola button");
      cierto("«Ya lo vi» la quita", !/por revisar/.test(await p.textContent("#lista-estado")) && (await p.evaluate(() => localStorage.getItem("metro_porton_cola_v1"))) === null);
      await p.click("#mas-cerrar");
      m.sinPermiso = true; await p.clock.runFor(21000);
      await p.waitForFunction(() => !localStorage.getItem("metro_porton_lista_v1"), null, { timeout: 8000 }).catch(() => {});
      igual("si la base dice que ya no puede usarlo, la lista se borra del celular", await p.evaluate(() => localStorage.getItem("metro_porton_lista_v1")), null);
      m.sinPermiso = false; await p.clock.runFor(21000);
      await p.waitForFunction(() => localStorage.getItem("metro_porton_lista_v1"), null, { timeout: 8000 });
      const lista = (dia, cuenta) => p.evaluate(([d, c]) => { const h = window.HoraCR.hoy; window.HoraCR.hoy = () => d; const x = window.PortonSinRed.leerLista(c); window.HoraCR.hoy = h; return !!x; }, [dia, cuenta]);
      const cuenta = await p.evaluate(() => window.PortonSinRed.cuentaGuardada());
      igual("vale para esa cuenta hasta el último día", await lista("2026-12-30", cuenta), true);
      igual("pasado el torneo se borra", [await lista("2026-12-31", cuenta), await p.evaluate(() => localStorage.getItem("metro_porton_lista_v1"))], [false, null]);
      await p.clock.runFor(21000);
      await p.waitForFunction(() => localStorage.getItem("metro_porton_lista_v1"), null, { timeout: 8000 });
      igual("con otra cuenta tampoco se lee, y se borra", [await lista("2026-12-27", "otra"), await p.evaluate(() => localStorage.getItem("metro_porton_lista_v1"))], [false, null]);
      await p.clock.runFor(21000);
      await p.waitForFunction(() => localStorage.getItem("metro_porton_lista_v1"), null, { timeout: 8000 });
      // El doble vuelve a poner la sesión y el login regresa al portón: se mira al pasar por él.
      await c2.addInitScript(() => { if (/login/.test(location.pathname)) sessionStorage.setItem("en-login", String(localStorage.getItem("metro_porton_lista_v1"))); });
      await p.click("#mas"); await p.click("#salir");
      await p.getByRole("button", { name: "Cerrar mi sesión" }).last().click();
      await p.waitForFunction(() => sessionStorage.getItem("en-login"), null, { timeout: 10000 }).catch(() => {});
      igual("cerrar la sesión lleva al login, con la lista ya borrada", await p.evaluate(() => sessionStorage.getItem("en-login")), "null");
      await c2.close();
    }

    console.log("   El celular del portón");
    m = mundo();
    p = await ctx.newPage();
    await p.route("**/rest/v1/**", (r) => json(r, []));
    await p.route("**/rest/v1/rpc/metropolitano_dispositivo_yo", (r) => json(r, { numero: 3, nombre: "Portón", funcion: "porton", activo: true, sesion: true }));
    await p.goto(BASE + "/metropolitano-guarda.html");
    await p.waitForURL(/metropolitano-porton\.html$/, { timeout: 10000 }).catch(() => {});
    cierto("el celular con la tarea del portón va a esta página", /metropolitano-porton\.html$/.test(p.url()), p.url());
    await p.goto(BASE + "/metropolitano-parqueo.html");
    await p.locator("#metro-celular").waitFor({ timeout: 10000 });
    cierto("y también puede abrir la lista completa", /metropolitano-parqueo\.html$/.test(p.url()), p.url());
    await p.close();
  } finally {
    await nav.close();
  }
  console.log(fallas ? "\n✗ " + fallas + " fallas" : "\n✓ Todo bien");
  process.exit(fallas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
