#!/usr/bin/env node
/* Verifica «Pareos y partidas» del Metropolitano 2026:
 *   - la página pública (metropolitano-pareos.html, js/metropolitano-pareos.js y
 *     js/metropolitano-pareos-dibujo.js): sin nada publicado lo dice; con algo,
 *     solo salen los torneos, las vistas y las partidas publicadas; las rondas,
 *     el buscador, la partida en el tablero y su enlace directo; nada de afuera
 *     entra como HTML; en el celular no se desborda; el contraste de cada torneo;
 *   - la de administración (metropolitano-publicar.html,
 *     js/metropolitano-publicar.js): publicar manda los cuatro torneos tal como
 *     están; varias partidas en un PGN, completadas de chess-results; la que no
 *     es legal no se guarda; mostrar, ocultar, destacar, corregir y borrar;
 *     quien no administra ve el candado;
 *   - la Edge Function metropolitano-chess-results: lo apagado no sale.
 *
 * Ver «Pareos y partidas del Metropolitano» en docs/decisiones/cuentas-y-formularios.md.
 *
 *   node herramientas/verificar-metropolitano-pareos.js   (con el sitio en BASE_URL o en el 8777)
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require("./lib/playwright-con-sesion");

const BASE = process.env.BASE_URL || "http://localhost:8777";
const FOTOS = process.env.FOTOS;   // carpeta donde dejar capturas, si se pide
const leer = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
let fallas = 0;
const cierto = (n, c, extra) => { if (c) console.log("  ✓ " + n); else { fallas++; console.log("  ✗ " + n + (extra !== undefined ? "\n      " + JSON.stringify(extra).slice(0, 900) : "")); } };
const igual = (n, a, b) => cierto(n, JSON.stringify(a) === JSON.stringify(b), { obtenido: a, esperado: b });

const J = (no, nombre, titulo, elo, fed) => ({ no, nombre, titulo: titulo || "", elo, fed });
const RONDAS = [
  { ronda: 1, mesas: [
    { mesa: 1, blancas: J(1, "Mora Solis, Ana", "WFM", 2010, "CRC"), negras: J(3, "Arias <b>Perez</b>, Juan", "", 1905, "GUA"), resultado: "1 - 0" },
    { mesa: 2, blancas: J(4, "Zuniga Vargas, Maria de los Angeles", "", 1920, "CRC"), negras: J(2, "Rojas, Luis", "FM", 2250, "PAN"), resultado: "½ - ½" },
    { mesa: 3, blancas: J(5, "Cruz, Eva", "", 1900, "CRC"), negras: null, resultado: "bye" }] },
  { ronda: 2, mesas: [{ mesa: 1, blancas: J(2, "Rojas, Luis", "FM", 2250, "PAN"), negras: J(1, "Mora Solis, Ana", "WFM", 2010, "CRC"), resultado: "" }] },
];
const CLAS = { ronda: 1, jugadores: [{ puesto: 1, no: 1, titulo: "WFM", nombre: "Mora Solis, Ana", fed: "CRC", elo: 2010, puntos: "1" }, { puesto: 2, no: 2, titulo: "FM", nombre: "Rojas, Luis", fed: "PAN", elo: 2250, puntos: "½" }] };
const ID1 = "11111111-1111-4111-8111-111111111111", ID2 = "22222222-2222-4222-8222-222222222222";
const partida = (o) => Object.assign({ id: ID1, torneo: "A", ronda: 1, mesa: 1, blancas: "Mora Solis, Ana", negras: "Arias <b>Perez</b>, Juan", elo_blancas: 2010, elo_negras: 1905,
  resultado: "1-0", jugadas: "e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#", nota: "Mate en siete medias jugadas", destacada: false }, o);
const TODO = { chess: 1559854, rondas: "todas", resultados: true, elo: true, federacion: true, clasificacion: true };

async function publica(ctx, publico, tablas, ruta) {
  const p = await ctx.newPage();
  p.errores = [];
  p.on("pageerror", (e) => p.errores.push(e.message));
  p.publico = publico; p.tablas = tablas; p.pedidos = [];
  await p.route("**/rest/v1/rpc/metropolitano_pareos_publico", (r) => (p.publico ? r.fulfill({ json: p.publico }) : r.fulfill({ status: 503, json: {} })));
  await p.route("**/functions/v1/metropolitano-chess-results", (r) => { p.pedidos.push(r.request().postDataJSON()); return p.tablas ? r.fulfill({ json: { ok: true, torneos: p.tablas, leido: "2026-12-26T15:10:00Z" } }) : r.fulfill({ status: 503, json: { ok: false, error: "caído" } }); });
  await p.goto(BASE + "/metropolitano-pareos.html" + (ruta || ""));
  return p;
}
const ve = (p, s) => p.locator(s).first().isVisible();

// El doble de Supabase de la página de administración: guarda de verdad y filtra lo que se le pide.
const DOBLE = `window.SUPABASE_URL="https://doble.invalid";window.SUPABASE_ANON_KEY="x";
(function(){
  const S = window.__S = { admin: !/noadmin/.test(location.search), publico: {}, partidas: JSON.parse(sessionStorage.partidas||"[]"), rpc: [] };
  const fn = {
    metropolitano_pareos_poner: ({p}) => (S.publico = p),
    metropolitano_partidas_guardar: ({p}) => { p.forEach((x) => { const v = S.partidas.find((g) => x.id ? g.id === x.id : x.mesa && g.torneo===x.torneo&&g.ronda===x.ronda&&g.mesa===x.mesa);
        if (v) { const { visible, ...resto } = x; Object.assign(v, resto); } else S.partidas.push({ destacada:false, ...x, id: crypto.randomUUID() }); }); return p.length; },
    metropolitano_partidas_marcar: ({p_ids,p_visible,p_destacada}) => { S.partidas.forEach((g) => { if (p_ids.includes(g.id)) { if (p_visible!==null) g.visible=p_visible; if (p_destacada!==null) g.destacada=p_destacada; } }); return p_ids.length; },
    metropolitano_partida_borrar: ({p_id}) => { S.partidas = S.partidas.filter((g) => g.id !== p_id); return true; },
    mis_funciones_coordinacion: () => [],
  };
  const consulta = (tabla) => { const q = { r:[0,999] }; const o = {
      select: () => o, order: () => o, eq: () => o, in: () => o, limit: () => o, range: (a,b) => { q.r=[a,b]; return o; },
      maybeSingle: () => { q.uno = true; return o; }, single: () => { q.uno = true; return o; },
      then: (si, no) => Promise.resolve().then(() => {
        const filas = !S.admin ? [] : tabla==="metropolitano_pareos" ? [{ publico: S.publico }] : tabla==="metropolitano_partidas" ? JSON.parse(JSON.stringify(S.partidas)).slice(q.r[0], q.r[1]+1) : [];
        return { data: q.uno ? filas[0]||null : filas, error: null }; }).then(si, no) }; return o; };
  window.sb = {
    auth: { getSession: async () => ({ data: { session: { user: { id: "yo" }, access_token: "x" } } }), getUser: async () => ({ data: { user: { id: "yo" } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe(){} } } }) },
    from: consulta,
    rpc: (n, a) => { S.rpc.push([n, a]); const r = Promise.resolve(fn[n] ? { data: fn[n](JSON.parse(JSON.stringify(a||{}))), error: null } : { data: null, error: null }); return r; },
    channel: () => { const c = { on: () => c, subscribe: () => c, unsubscribe(){} }; return c; }, removeChannel(){},
    functions: { invoke: async (n, { body }) => { S.invoke = body; return { data: { ok: true, torneos: { A: { rondas: ${JSON.stringify(RONDAS)}, clasificacion: ${JSON.stringify(CLAS)} }, B: { rondas: [] }, U14: { rondas: [], error: "x" }, BLITZ: { rondas: [] } } }, error: null }; } },
  };
})();`;

(async () => {
  const nav = await chromium.launch();
  try {
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", permissions: ["clipboard-read", "clipboard-write"] });

    console.log("\n=== La página pública ===");
    const vacia = await publica(ctx, { pareos: { A: { ...TODO, rondas: [], clasificacion: false } }, partidas: [] }, {});
    await vacia.waitForFunction(() => /Todavía no hay nada publicado/.test(document.getElementById("mp-nada-texto").textContent));
    cierto("sin nada publicado, lo dice y no le pide nada a chess-results", await ve(vacia, "#mp-nada") && !(await ve(vacia, "#mp-todo")) && !vacia.pedidos.length, vacia.pedidos);
    await vacia.close();
    const caida = await publica(ctx, null, {});
    await caida.waitForFunction(() => /No se pudo leer/.test(document.getElementById("mp-nada-texto").textContent));
    cierto("si la base no contesta, lo dice", await ve(caida, "#mp-nada"));
    await caida.close();

    const p = await publica(ctx, { pareos: { A: TODO, B: { ...TODO, rondas: [], clasificacion: false } }, partidas: [partida(), partida({ id: ID2, torneo: "BLITZ", ronda: 3, mesa: null, blancas: "Quesada, Pepe", negras: "Vega, Rosa", destacada: true })] },
      { A: { rondas: RONDAS, clasificacion: CLAS } });
    await p.locator(".mp-mesa").first().waitFor();
    const textos = (s) => p.locator(s).allTextContents();
    igual("solo los torneos con algo publicado", await textos("#mp-torneos button"), ["Metropolitano A", "Metropolitano Blitz"]);
    igual("sus vistas", await textos("#mp-vistas button"), ["Pareos", "Clasificación", "Partidas"]);
    igual("le pide a la función solo lo publicado, sin elegir nada", p.pedidos[0], { accion: "pareos" });
    cierto("abre en la última ronda, con su día y su hora de Costa Rica", /Ronda 2/.test(await p.textContent(".mp-cabeza h2")) && /sábado,? 26 de diciembre.*4:00/i.test(await p.textContent(".mp-cabeza p")), await p.textContent(".mp-cabeza"));
    cierto("la mesa sin jugar dice «Por jugar»", (await p.textContent(".mp-res")) === "Por jugar");
    await p.click("#mp-r-1");
    igual("la ronda 1, con sus resultados y el bye", await textos(".mp-mesa .mp-res"), ["1 – 0", "½ – ½", "Bye"]);
    cierto("el foco se queda en la ronda que se tocó", await p.evaluate(() => document.activeElement.id === "mp-r-1"));
    cierto("un nombre con HTML sale como texto", (await p.locator(".mp-mesas b").count()) === 0 && /Arias <b>Perez/.test(await p.textContent(".mp-mesa")));
    if (FOTOS) await p.screenshot({ path: path.join(FOTOS, "publica.png"), fullPage: true });
    await p.fill("#mp-buscar", "zúñiga");
    igual("el buscador, sin tildes, deja su mesa", await p.locator(".mp-mesa").evaluateAll((e) => e.map((x) => x.checkVisibility())), [false, true, false]);
    await p.fill("#mp-buscar", "");
    igual("solo la mesa con partida publicada tiene «Ver partida»", await p.locator(".mp-mesa").evaluateAll((e) => e.map((x) => !!x.querySelector(".mp-ver"))), [true, false, false]);
    await p.click(".mp-ver");
    cierto("la partida se abre en el tablero, con su comentario", await ve(p, "#mp-ventana .visor-tablero") && /Mate en siete/.test(await p.textContent("#mp-ventana")) && (await p.locator("#mp-ventana .visor-sq").count()) === 64);
    if (FOTOS) await p.screenshot({ path: path.join(FOTOS, "partida.png") });
    await p.click("#mp-ventana .visor-controles button:last-child");
    await p.waitForFunction(() => document.querySelector("#mp-ventana .visor-escrita").textContent.includes("jaque mate"), null, { timeout: 5000 }).catch(() => {});
    cierto("y llega al mate", await p.evaluate(() => !!document.querySelector('#mp-ventana [data-square="f7"] span')) && /jaque mate/.test(await p.textContent("#mp-ventana .visor-escrita")));
    await p.click("#mp-ventana button:has-text('Copiar')");
    await p.waitForFunction(() => /copiada/.test(document.querySelector("#mp-ventana").textContent));
    const pgn = await p.evaluate(() => navigator.clipboard.readText());
    cierto("el PGN copiado, completo y con su fecha", /\[Date "2026\.12\.26"\]/.test(pgn) && /\[Round "1"\]/.test(pgn) && /1\. e4 e5 2\. Bc4 Nc6 3\. Qh5 Nf6 4\. Qxf7# 1-0/.test(pgn), pgn);
    cierto("la dirección lleva la partida", p.url().includes("p=" + ID1), p.url());
    const directo = p.url().slice(p.url().indexOf("#"));
    await p.keyboard.press("Escape");
    await p.waitForFunction(() => !location.hash.includes("p=") && document.activeElement.className === "mp-ver", null, { timeout: 5000 }).catch(() => {});
    cierto("al cerrar, el foco vuelve y la dirección la suelta", await p.evaluate(() => document.activeElement.className === "mp-ver") && !p.url().includes("p="));
    await p.click("#mp-v-clasificacion");
    igual("la clasificación", await p.locator(".mp-tabla tbody tr").allTextContents(), ["1WFM Mora Solis, AnaCRC20101", "2FM Rojas, LuisPAN2250½"]);
    await p.click("#mp-t-BLITZ");
    igual("el Blitz solo tiene partidas, y la destacada lo dice", [await textos("#mp-vistas button"), await textos(".mp-destacada")], [["Partidas"], ["★ Destacada"]]);
    const contraste = await p.evaluate(() => {
      const lum = (c) => { const v = c.match(/\d+/g).slice(0, 3).map((x) => x / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
      return window.MetroPareos.ORDEN.map((t) => { const c = document.createElement("div"); c.className = "mp"; window.MetroPareos.pintarTorneo(c, t); const k = document.createElement("div"); k.className = "mp-cabeza"; c.append(k); document.body.append(c);
        const s = getComputedStyle(k), a = lum(s.color), b = lum(s.backgroundColor); c.remove(); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); });
    });
    cierto("el encabezado de cada torneo pasa 4,5:1", contraste.every((x) => x >= 4.5), contraste);
    igual("sin errores de JavaScript", p.errores, []);
    await p.close();
    const d = await publica(ctx, { pareos: {}, partidas: [partida()] }, null, directo);
    await d.locator("#mp-ventana .visor-tablero").waitFor();
    cierto("el enlace directo abre la partida, aunque chess-results no esté", true);
    await d.close();
    // Una ronda llena del torneo son 55 tableros (25/12/2026).
    const muchas = [1, 2, 3].flatMap((ronda) => Array.from({ length: 55 }, (_, k) => partida({ id: "33333333-3333-4333-8333-" + String(ronda * 1000 + k).padStart(12, "0"),
      ronda, mesa: k + 1, blancas: "Blancas" + (k + 1) + ", Ana", negras: "Negras" + (k + 1) + ", Juan", destacada: ronda === 2 && k === 54 })));
    const llena = await publica(ctx, { pareos: {}, partidas: muchas }, null);
    await llena.locator(".mp-partidas > li:not([hidden])").first().waitFor();
    const aLaVista = () => llena.locator(".mp-partidas > li").evaluateAll((e) => e.filter((x) => x.checkVisibility()).map((x) => x.querySelector(".mp-chico").textContent));
    const tercera = await aLaVista();
    igual("con 55 partidas por ronda, se ve una ronda a la vez, y empieza por la última", [tercera.length, tercera[0], tercera[54]], [55, "Ronda 3 · Mesa 1", "Ronda 3 · Mesa 55"]);
    await llena.click("#mp-r-2");
    const segunda = await aLaVista();
    igual("al tocar otra ronda salen las suyas, la destacada primero", [segunda.length, segunda[0], segunda[1], await llena.textContent(".mp-cabeza h2")], [55, "Ronda 2 · Mesa 55", "Ronda 2 · Mesa 1", "Partidas de la ronda 2"]);
    await llena.fill("#mp-buscar", "blancas7,");
    igual("buscar a un jugador trae sus partidas de todas las rondas", await aLaVista(), ["Ronda 3 · Mesa 7", "Ronda 2 · Mesa 7", "Ronda 1 · Mesa 7"]);
    await llena.close();
    // Pantalla completa, para proyectar: 55 mesas en un proyector de 1920 × 1080.
    const sala = await nav.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: "block" });
    const LARGOS = ["Zuniga Vargas, Maria de los Angeles", "Mora Solis, Ana", "Hernandez Montenegro, Jose Francisco", "Rojas, Luis", "Fernandez-Castro Villalobos, Sebastian"];
    const mesasDe = (n) => ({ ronda: 1, mesas: Array.from({ length: n }, (_, k) => ({ mesa: k + 1, blancas: J(k + 1, LARGOS[k % 5], k % 4 ? "" : "WFM", 2300 - k, "CRC"), negras: J(k + 99, LARGOS[(k + 2) % 5], "", 1900 - k, "GUA"), resultado: k % 3 ? "½ - ½" : "" })) });
    const mesas55 = mesasDe(55);
    const s = await publica(sala, { pareos: { A: TODO }, partidas: [partida()] }, { A: { rondas: [mesas55], clasificacion: CLAS } });
    await s.locator(".mp-mesa").first().waitFor();
    const mira = () => s.evaluate(() => ({ nativa: !!document.fullscreenElement, encabezado: document.getElementById("header").checkVisibility(), pie: document.querySelector("footer").checkVisibility(),
      columnas: new Set([...document.querySelectorAll(".mp-mesa")].map((x) => Math.round(x.getBoundingClientRect().left))).size, boton: document.getElementById("mp-pantalla").textContent }));
    await s.click("#mp-pantalla");
    await s.waitForFunction(() => document.fullscreenElement);
    igual("a pantalla completa: sin encabezado ni pie, y las mesas en columnas", await mira(), { nativa: true, encabezado: false, pie: false, columnas: 2, boton: "Salir de pantalla completa" });
    cierto("nada se sale de lado", await s.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    if (FOTOS) await s.screenshot({ path: path.join(FOTOS, "sala.png") });
    // El pareo entero cabe: todas las mesas dentro de la pantalla, sin bajar y sin nombres cortados.
    const entero = (q) => q.evaluate(() => { const m = [...document.querySelectorAll(".mp-mesa")].filter((x) => x.checkVisibility());
      return { mesas: m.length, baja: document.documentElement.scrollHeight > innerHeight, fuera: m.filter((x) => { const r = x.getBoundingClientRect(); return r.top < 0 || r.bottom > innerHeight + 1 || r.right > innerWidth + 1; }).length,
        altos: new Set(m.map((x) => Math.round(x.getBoundingClientRect().height / 2))).size, partidos: [...document.querySelectorAll(".mp-nombre")].filter((x) => x.getBoundingClientRect().height > parseFloat(getComputedStyle(x).fontSize) * 1.9).length, cortados: [...document.querySelectorAll(".mp-nombre")].filter((x) => x.scrollWidth > x.clientWidth).length, letra: parseFloat(getComputedStyle(document.querySelector(".mp-nombre")).fontSize) }; });
    const e55 = await entero(s);
    cierto("las 55 mesas caben enteras en la pantalla, con letra legible", e55.mesas === 55 && !e55.baja && !e55.fuera && !e55.cortados && !e55.partidos && e55.letra >= 14, e55);
    // El reloj gigante, con la computadora atrasada dos horas: manda la hora del servidor.
    const cr = await nav.newContext({ viewport: { width: 1366, height: 768 }, serviceWorkers: "block", timezoneId: "Europe/Madrid" });
    await cr.addInitScript(() => { const real = Date.now.bind(Date); Date.now = () => real() - 7200000; });
    await cr.route("**/robots.txt?hora=*", (r) => r.fulfill({ status: 200, headers: { date: new Date().toUTCString() }, body: "" }));
    const k = await publica(cr, { pareos: { A: TODO }, partidas: [] }, { A: { rondas: [mesasDe(23)], clasificacion: CLAS } });
    await k.locator(".mp-mesa").first().waitFor();
    await k.click("#mp-ver-reloj");
    await k.waitForFunction(() => document.fullscreenElement);
    await k.waitForTimeout(600);
    const lee = async () => { const t = await k.textContent("#mp-reloj-hora"); const m = t.match(/^(\d+):(\d\d):(\d\d) (a|p)/); return m ? ((m[1] % 12) + (m[4] === "p" ? 12 : 0)) * 3600 + m[2] * 60 + +m[3] : -1; };
    const h1 = await lee(), deberia = Math.floor((Date.now() / 1000 - 21600) % 86400);
    cierto("el reloj da la hora de Costa Rica aunque la computadora esté mal puesta", h1 >= 0 && [0, 1, 2, 86399, 86398].includes((h1 - deberia + 86400) % 86400), [h1, deberia]);
    const grande = await k.evaluate(() => { const c = document.querySelector(".mp-reloj-cifras").getBoundingClientRect(); return { ancho: c.width / innerWidth, dentro: c.left >= 0 && c.right <= innerWidth, baja: document.documentElement.scrollHeight > innerHeight, pareo: document.querySelector(".mp-mesa").checkVisibility(), ronda: document.getElementById("mp-reloj-ronda").textContent }; });
    cierto("gigante, sin bajar, sin el pareo detrás y con la hora de la ronda", grande.ancho > 0.6 && grande.dentro && !grande.baja && !grande.pareo && /Metropolitano A · Ronda 1: sábado/.test(grande.ronda), grande);
    if (FOTOS) await k.screenshot({ path: path.join(FOTOS, "reloj.png") });
    await k.waitForTimeout(1500);
    cierto("y avanza", (await lee()) !== h1);
    await k.click("#mp-reloj-volver");
    const vuelto = await entero(k);
    cierto("al volver, el pareo sigue entero a pantalla completa", vuelto.mesas === 23 && !vuelto.baja && !vuelto.fuera && await k.evaluate(() => !!document.fullscreenElement && document.activeElement.id === "mp-ver-reloj"), vuelto);
    if (FOTOS) await k.screenshot({ path: path.join(FOTOS, "con-boton.png") });
    await k.click("#mp-ver-reloj");
    await k.click("#mp-reloj-salir");
    await k.waitForFunction(() => !document.fullscreenElement);
    cierto("salir de la pantalla completa quita también el reloj", !(await ve(k, "#mp-reloj")) && await ve(k, ".mp-mesa"));
    igual("el reloj, sin errores de JavaScript", k.errores, []);
    await cr.close();
    await Promise.all([[1366, 768, 55, 10], [1280, 720, 55, 9], [3840, 2160, 55, 24], [1920, 1080, 80, 11], [1366, 768, 23, 16], [1366, 768, 12, 18]].map(async ([ancho, alto, n, minimo]) => {
      const cx = await nav.newContext({ viewport: { width: ancho, height: alto }, serviceWorkers: "block" });
      const q = await publica(cx, { pareos: { A: TODO }, partidas: [] }, { A: { rondas: [mesasDe(n)], clasificacion: CLAS } });
      await q.locator(".mp-mesa").first().waitFor();
      await q.click("#mp-pantalla");
      await q.waitForFunction(() => document.fullscreenElement);
      await q.waitForTimeout(200);
      const e = await entero(q);
      cierto(`${n} mesas caben enteras en ${ancho} × ${alto} (letra de ${e.letra} px)`, e.mesas === n && !e.baja && !e.fuera && !e.cortados && !e.partidos && e.altos <= 2 && e.letra >= minimo, e);
      if (FOTOS) await q.screenshot({ path: path.join(FOTOS, `sala-${ancho}-${n}.png`) });
      await cx.close();
    }));
    await s.click(".mp-ver >> nth=0");
    const tablero = () => s.evaluate(() => { const t = document.querySelector("#mp-ventana .visor-tablero").getBoundingClientRect(); const e = document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2); const j = document.querySelector("#mp-ventana .visor-jugadas").getBoundingClientRect();
      return { jugadas: j.top > 0 && j.bottom <= innerHeight, pieza: parseFloat(getComputedStyle(document.querySelector("#mp-ventana .visor-sq")).fontSize) / (t.width / 8), ancho: Math.round(t.width), encima: !!e && !!e.closest("#mp-ventana"), ventana: document.getElementById("mp-ventana").getBoundingClientRect().width }; });
    const t1 = await tablero();
    cierto("la partida también llena la pantalla, con el tablero y las piezas grandes y las jugadas a la vista", t1.jugadas && t1.pieza > 0.6 && t1.encima && t1.ventana === 1920 && t1.ancho > 600, t1);
    if (FOTOS) await s.screenshot({ path: path.join(FOTOS, "sala-partida.png") });
    await s.click("#mp-ventana button:has-text('Cerrar')");
    await s.waitForFunction(() => !document.getElementById("mp-ventana"));
    cierto("al cerrar la partida, los pareos siguen a pantalla completa", (await mira()).nativa);
    await s.click("#mp-pantalla");
    await s.waitForFunction(() => !document.fullscreenElement && !document.documentElement.classList.contains("mp-completa"));
    igual("el botón sale y todo vuelve", await mira(), { nativa: false, encabezado: true, pie: true, columnas: 1, boton: "Pantalla completa" });
    // Desde la partida: la ventana no queda tapada por la página, y al cerrarla se sale.
    await s.click(".mp-ver >> nth=0");
    await s.click("#mp-ventana-pantalla");
    await s.waitForFunction(() => document.fullscreenElement && document.getElementById("mp-ventana").open);
    await s.waitForTimeout(200);
    const t2 = await tablero();
    cierto("desde la partida, queda encima y con el tablero grande", t2.encima && t2.ancho > 600, t2);
    await s.click("#mp-ventana button:has-text('Cerrar')");
    await s.waitForFunction(() => !document.getElementById("mp-ventana") && !document.fullscreenElement);
    cierto("y al cerrarla se sale de la pantalla completa", !(await s.evaluate(() => document.documentElement.classList.contains("mp-completa"))));
    // Donde el navegador no la da (el iPhone), llena la ventana y Escape la quita.
    await s.evaluate(() => { document.documentElement.requestFullscreen = undefined; document.documentElement.webkitRequestFullscreen = undefined; });
    await s.click("#mp-pantalla");
    const sin = await mira();
    await s.keyboard.press("Escape");
    igual("sin pantalla del navegador, llena la ventana, y Escape la quita", [sin.nativa, sin.encabezado, (await mira()).encabezado], [false, false, true]);
    igual("sin errores de JavaScript", s.errores, []);
    await sala.close();
    const f = await publica(ctx, { pareos: { A: TODO }, partidas: [] }, null);
    await f.waitForFunction(() => /No se pudieron leer los pareos/.test(document.body.textContent));
    cierto("si chess-results no contesta, lo dice", true);
    await f.close();
    const cel = await nav.newContext({ viewport: { width: 360, height: 760 }, serviceWorkers: "block", colorScheme: "dark", deviceScaleFactor: 2 });
    const c = await publica(cel, { pareos: { A: TODO }, partidas: [partida()] }, { A: { rondas: RONDAS.slice(0, 1), clasificacion: CLAS } });
    await c.locator(".mp-mesa").first().waitFor();
    const cabe = () => c.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    const pareosCabe = await cabe();
    if (FOTOS) await c.screenshot({ path: path.join(FOTOS, "celular.png"), fullPage: true });
    await c.click("#mp-v-partidas");
    igual("en el celular, los nombres de una partida empiezan donde empieza su tarjeta", await c.evaluate(() => { const t = document.querySelector(".mp-partida"); return Math.round(t.querySelector(".mp-lado").getBoundingClientRect().left - t.querySelector(".mp-chico").getBoundingClientRect().left); }), 0);
    await c.click("#mp-v-pareos");
    await c.click(".mp-ver");
    const visorCabe = await c.evaluate(() => { const v = document.querySelector("#mp-ventana"); return v.scrollWidth <= v.clientWidth + 1; });
    if (FOTOS) await c.screenshot({ path: path.join(FOTOS, "celular-partida.png") });
    cierto("en el celular, los botones de la partida no tapan su título", await c.evaluate(() => { const v = document.querySelector("#mp-ventana .metro-ventana-cabeza"), t = v.querySelector("h2").getBoundingClientRect();
      return t.height < 70 && [...v.querySelectorAll("button")].every((b) => b.getBoundingClientRect().top >= t.bottom - 1); }));
    cierto("en el celular, ni el pareo ni la partida se salen de lado", pareosCabe && visorCabe, [pareosCabe, visorCabe]);
    await cel.close();

    console.log("\n=== La de administración ===");
    const admin = async (q) => {
      const a = await ctx.newPage();
      a.errores = [];
      a.on("pageerror", (e) => a.errores.push(e.message));
      await a.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "text/javascript", body: DOBLE }));
      await a.goto(BASE + "/metropolitano-publicar.html" + (q || ""));
      return a;
    };
    const no = await admin("?noadmin");
    await no.locator("#denegado").waitFor();
    cierto("quien no administra ve el candado", !(await ve(no, "#app")));
    await no.close();
    const a = await admin();
    await a.locator("#pub-torneos fieldset").nth(3).waitFor();
    await a.waitForFunction(() => /rondas 1, 2/.test(document.querySelector("#pub-torneos").textContent));
    cierto("dice qué rondas tienen pareo y cuál torneo no contestó", /no contestó/.test(await a.locator('fieldset[data-torneo="U14"]').textContent()));
    const A = a.locator('fieldset[data-torneo="A"]'), B = a.locator('fieldset[data-torneo="B"]');
    cierto("nada publicado al empezar, y las casillas de rondas escondidas", await A.locator('input[value="ninguna"]').isChecked() && !(await A.locator('[data-ronda="1"]').isVisible()));
    await A.locator('input[value="elegir"]').check();
    await A.locator('[data-ronda="1"]').check();
    await A.locator('[data-ronda="3"]').check();
    await A.locator('[data-dato="elo"]').uncheck();
    await B.locator('input[value="todas"]').check();
    cierto("avisa que hay cambios sin publicar", /sin publicar/.test(await a.textContent("#pub-estado")));
    await a.click("#pub-guardar");
    await a.waitForFunction(() => document.getElementById("pub-estado").textContent === "Publicado.");
    const mandado = await a.evaluate(() => window.__S.publico);
    igual("manda los cuatro torneos, tal como quedaron", [Object.keys(mandado), mandado.A, mandado.B.rondas, mandado.U14.rondas],
      [["A", "B", "U14", "BLITZ"], { chess: 1559854, rondas: [1, 3], resultados: true, elo: false, federacion: true, clasificacion: true }, "todas", []]);

    // Tres partidas: una completa; una sin nombres (sale de chess-results), en español; una ilegal.
    await a.fill("#pgn-texto", '[White "Mora Solis, Ana"]\n[Black "Arias, Juan"]\n[Round "1.1"]\n[Result "1-0"]\n\n1. e4 {[%clk 1:30:00]} e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0\n\n[White "?"]\n[Black "?"]\n[Round "1"]\n[Board "2"]\n\n1. Cf3 d5 2. d4 Cf6 *\n\n[White "X"]\n[Black "Y"]\n[Round "1.9"]\n\n1. e4 e5 2. Ke3 *\n');
    await a.click("#pgn-revisar");
    cierto("lee las tres y dice cuántas tienen error", /^3 partidas\. 1 con error/.test(await a.textContent("#pgn-estado")), await a.textContent("#pgn-estado"));
    igual("la que no trae nombres se completa de chess-results", await a.evaluate(() => ["blancas", "negras", "elo_negras", "resultado", "mesa"].map((k) => document.getElementById("rev-1-" + k).value)), ["Zuniga Vargas, Maria de los Angeles", "Rojas, Luis", "2250", "1/2-1/2", "2"]);
    if (FOTOS) await a.screenshot({ path: path.join(FOTOS, "admin.png"), fullPage: true });
    await a.click("#pgn-guardar");
    await a.locator("#lis > li").nth(1).waitFor();
    const g = () => a.evaluate(() => window.__S.partidas.map((x) => [x.mesa, x.jugadas, x.visible, x.destacada, x.nota]));
    igual("guarda las dos legales, en notación inglesa y ocultas", await g(), [[1, "e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#", false, false, ""], [2, "Nf3 d5 d4 Nf6", false, false, ""]]);
    const fila = a.locator("#lis > li").first();
    await fila.locator("button:has-text('Mostrar en la página')").click();
    await a.waitForFunction(() => window.__S.partidas[0].visible && /1 se ve/.test(document.getElementById("lis-estado").textContent));
    await fila.locator("button:has-text('Destacar')").click();
    await a.waitForFunction(() => window.__S.partidas[0].destacada && /Destacada/.test(document.querySelector("#lis > li").textContent));
    cierto("mostrar y destacar cambian solo esa, y el foco se queda en el botón", !(await a.evaluate(() => window.__S.partidas[1].visible)) && /^lis-estrella/.test(await a.evaluate(() => document.activeElement.id)));
    await fila.locator("button:has-text('Corregir')").click();
    await a.fill("#rev-0-nota", "Una miniatura");
    await a.locator("#rev-0-nota").press("Tab");
    await a.click("#pgn-guardar");
    await a.waitForFunction(() => /Una miniatura/.test(document.getElementById("lis").textContent));
    igual("corregir no la esconde ni la duplica", (await g()).map((x) => [x[0], x[2], x[4]]), [[1, true, "Una miniatura"], [2, false, ""]]);
    // La misma mesa otra vez: avisa que reemplaza y, con la casilla, la muestra.
    await a.fill("#pgn-texto", '[Round "1.2"]\n\n1. d4 d5 *');
    await a.click("#pgn-revisar");
    cierto("avisa que reemplaza a la guardada", /esta la reemplaza/.test(await a.textContent("#pgn-lista")));
    await a.check("#pgn-visible");
    await a.click("#pgn-guardar");
    await a.waitForFunction(() => window.__S.partidas[1].visible === true);
    igual("la reemplaza y queda a la vista", (await g())[1].slice(0, 3), [2, "d4 d5", true]);
    // Dos en la misma mesa en un solo envío, y una sin ronda: no se guardan.
    const antes = await a.evaluate(() => window.__S.rpc.length);
    await a.fill("#pgn-texto", '[Round "2.1"]\n[White "P"]\n[Black "Q"]\n\n1. d4 d5 *\n\n[Round "2.1"]\n[White "P"]\n[Black "Q"]\n\n1. e4 *');
    await a.click("#pgn-revisar");
    await a.click("#pgn-guardar");
    await a.waitForFunction(() => /Hay dos partidas/.test(document.body.textContent));
    await a.fill("#pgn-texto", '[White "P"]\n[Black "Q"]\n\n1. d4 d5 *');
    await a.click("#pgn-revisar");
    await a.click("#pgn-guardar");
    await a.waitForFunction(() => /le falta la ronda/.test(document.body.textContent));
    cierto("dos en la misma mesa, o una sin ronda, no se mandan", (await a.evaluate(() => window.__S.rpc.filter((x) => /partidas_guardar/.test(x[0])).length)) === 3 && antes > 0);
    await a.click("#pgn-cancelar");
    await a.click("#lis-ocultar");
    await a.waitForFunction(() => window.__S.partidas.every((x) => !x.visible));
    cierto("«Ocultar todas estas»", true);
    await a.locator("#lis > li").first().locator("button:has-text('Borrar')").click();
    await a.locator("dialog button:has-text('Borrar la partida')").click();
    await a.waitForFunction(() => window.__S.partidas.length === 1 && document.querySelectorAll("#lis > li").length === 1);
    cierto("borrar pregunta antes y borra una", true);
    // Una ronda entera de una vez: los 55 tableros de la transmisión.
    await a.fill("#pgn-texto", Array.from({ length: 55 }, (_, k) => '[White "Blancas' + (k + 1) + ', Ana"]\n[Black "Negras' + (k + 1) + ', Juan"]\n[Round "3.' + (k + 1) + '"]\n[Result "1-0"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0').join("\n\n"));
    await a.click("#pgn-revisar");
    igual("lee las 55 partidas de una ronda sin errores", (await a.textContent("#pgn-estado")).trim(), "55 partidas. Todas se leen bien.");
    await a.click("#pgn-guardar");
    await a.waitForFunction(() => window.__S.partidas.filter((x) => x.ronda === 3).length === 55, null, { timeout: 10000 });
    igual("y las guarda todas juntas, cada una en su mesa y ocultas aunque la tanda anterior se mostrara", await a.evaluate(() => { const r = window.__S.partidas.filter((x) => x.ronda === 3); return [new Set(r.map((x) => x.mesa)).size, r.some((x) => x.visible)]; }), [55, false]);
    igual("sin errores de JavaScript", a.errores, []);
    await a.close();

    console.log("\n=== Lo apagado no sale del servidor ===");
    // Se corre losPareos() de la Edge Function con chess-results y la base de mentira.
    const ts = leer("supabase/functions/metropolitano-chess-results/index.ts");
    const cuerpo = ts.slice(ts.indexOf("async function losPareos("), ts.indexOf("Deno.serve("))
      .replace(/\(comoQuienLlama: [^)]*>\)/, "(comoQuienLlama)").replace(/ as \{ pareos\?: unknown \} \| null/, "").replace(/ as Record<string, Elegido>/, "")
      .replace(/const torneos: [^=]+=/, "const torneos =").replace(/\(n: number\)/, "(n)").replace(/\(j: MesaCR[^)]*\)/, "(j)").replace(/const salida: [^=]+=/, "const salida =");
    const correr = (pareos) => new Function("TORNEOS_PUBLICOS", "pagina", "leer", "leerRondas", "clasificacionDe", "json", cuerpo + "; return losPareos;")(
      ["A", "B", "U14", "BLITZ"], async (tnr, art) => ({ html: "art" + art }), async () => ({ ok: true, jugadores: CLAS.jugadores.map((j) => ({ ...j, fideId: "6500170" })) }),
      () => RONDAS.map((r) => ({ ...r, mesas: r.mesas.map((m) => ({ ...m, blancas: { no: m.blancas.no, titulo: "", nombre: m.blancas.nombre }, negras: m.negras && { no: m.negras.no, titulo: "", nombre: m.negras.nombre } })) })), () => CLAS, (x) => x)({ rpc: async () => ({ data: { pareos } }) }).then((x) => JSON.parse(JSON.stringify(x)));
    const poco = await correr({ A: { chess: 1, rondas: [1], resultados: false, elo: false, federacion: false, clasificacion: false }, B: { chess: 2, rondas: [], clasificacion: false } });
    igual("solo la ronda elegida, y nada del torneo sin elegir", [Object.keys(poco.torneos), poco.torneos.A.rondas.map((r) => r.ronda), "clasificacion" in poco.torneos.A], [["A"], [1], false]);
    igual("sin resultados, sin Elo y sin federación; el bye sí", poco.torneos.A.rondas[0].mesas.map((m) => [m.resultado, "elo" in m.blancas, "fed" in m.blancas]), [["", false, false], ["", false, false], ["bye", false, false]]);
    const sinElo = await correr({ A: { ...TODO, elo: false, federacion: false } });
    cierto("la clasificación tampoco los lleva si están apagados", sinElo.torneos.A.clasificacion.jugadores.length === 2 && !/"(elo|fed)":/.test(JSON.stringify(sinElo.torneos.A)), sinElo.torneos.A.clasificacion);
    const todo = await correr({ A: TODO });
    cierto("con todo encendido, el Elo y la federación salen, y el ID FIDE nunca", todo.torneos.A.rondas.length === 2 && todo.torneos.A.rondas[0].mesas[0].blancas.elo === 2010 && todo.torneos.A.rondas[0].mesas[0].blancas.fed === "CRC" && !/6500170|fideId/.test(JSON.stringify(todo)), todo);
  } finally {
    await nav.close();
  }
  console.log(fallas ? `\n✗ ${fallas} falla(s).` : "\n✓ Todo bien.");
  process.exit(fallas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
