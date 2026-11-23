#!/usr/bin/env node
/* Comprueba «Mis partidas» (mis-partidas.html, js/mis-partidas.js) en un
 * navegador de verdad, con un Supabase de mentira que FILTRA en el resolver,
 * incrusta el estudio de cada partida como lo haría la RLS (a quien no es su
 * dueño, solo el compartido) y anota lo que se escribe.
 *
 * Lo que se rompe acá no da ningún error: un «Analizar» que crea dos estudios
 * de la misma partida, un «Compartir» que dice «listo» sin que la base lo haya
 * guardado, un profe que ve como compartido lo que no lo está, o un «Ganaste»
 * donde perdió (el resultado se lee con el color). Y en Node: que la partida
 * tal como se carga (un PGN con encabezados) la lea el editor de «Mis
 * estudios», que es donde se analiza.
 *
 * Los permisos de verdad los pone la RLS (probada impersonando roles, ver
 * «Mis partidas» en docs/decisiones/entrenamiento.md); acá se mira la pantalla.
 *
 *   python3 -m http.server 8777    (desde la raíz del sitio)
 *   node herramientas/verificar-mis-partidas.js
 */
const { chromium } = require("./lib/playwright-con-sesion");
const { contestarAvisos } = require("./lib/avisos-prueba.js");
const E = require("../js/estudio-pgn.js");
const { Chess } = require("chess.js");

const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || "http://localhost:8777";

let fallos = 0;
function igual(n, hallado, esperado) {
  const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
  if (a !== b) { console.log(`  ✗ ${n}\n      esperaba: ${b}\n      salió:    ${a}`); fallos++; }
  else console.log(`  ✓ ${n}`);
}

// Una partida inventada, con la forma de las que se cargan (encabezados y jugadas en inglés).
const PGN = '[Event "Torneo de prueba"]\n[Date "2026.11.22"]\n[Round "1"]\n[White "Rojas Mora, Ana"]\n[Black "Solís Vega, Beto"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0\n';
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222", P = "33333333-3333-4333-8333-333333333333";
const partidas = () => [
  { id: "p1", alumno_id: A, torneo: "Torneo de prueba", fecha: "2026-11-22", ronda: 1, mesa: 3, color: "w", blancas: "Rojas Mora, Ana", negras: "Solís Vega, Beto", resultado: "1-0", pgn: PGN, nota: null, estudio_id: null },
  { id: "p2", alumno_id: A, torneo: "Torneo de prueba", fecha: "2026-11-22", ronda: 2, mesa: 1, color: "b", blancas: "Díaz <b>Luna</b>, Caro", negras: "Rojas Mora, Ana", resultado: "1-0", pgn: PGN, nota: "La planilla no se leyó con seguridad: revisa las jugadas.", estudio_id: "e2" },
  { id: "p3", alumno_id: A, torneo: "Torneo de prueba", fecha: "2026-11-22", ronda: 3, mesa: 1, color: "b", blancas: "Mena Ruiz, Dani", negras: "Rojas Mora, Ana", resultado: "1/2-1/2", pgn: PGN, nota: null, estudio_id: "e3" },
  { id: "p4", alumno_id: B, torneo: "Torneo de prueba", fecha: "2026-11-22", ronda: 1, mesa: 3, color: "b", blancas: "Rojas Mora, Ana", negras: "Solís Vega, Beto", resultado: "1-0", pgn: PGN, nota: null, estudio_id: "e4" },
];
const estudios = () => [
  { id: "e2", alumno_id: A, compartido: false, created_at: "2026-11-23T10:00:00Z", updated_at: "2026-11-23T11:00:00Z" },
  { id: "e3", alumno_id: A, compartido: true, created_at: "2026-11-23T10:00:00Z", updated_at: "2026-11-23T12:00:00Z" },
  { id: "e4", alumno_id: B, compartido: false, created_at: "2026-11-23T10:00:00Z", updated_at: "2026-11-23T10:00:00Z" },
];

function clienteFalso(yo, rol, opciones) {
  return `
(function () {
  window.__escrituras = []; window.__rpc = [];
  const YO = ${JSON.stringify(yo)}, ROL = ${JSON.stringify(rol)}, OPC = ${JSON.stringify(opciones || {})};
  const PARTIDAS = ${JSON.stringify(partidas())}, ESTUDIOS = ${JSON.stringify(estudios())};
  const PERFILES = [{ id: "${A}", full_name: "Ana Rojas Mora", role: "alumno", is_admin: false }, { id: "${B}", full_name: "Beto Solís Vega", role: "alumno", is_admin: false }, { id: "${P}", full_name: "Karina Profe", role: "profesor", is_admin: false }];
  // La RLS: las partidas, las propias y (al profe) las de sus alumnos; los estudios, los propios y los compartidos.
  const veoPartida = (p) => p.alumno_id === YO || ROL === "profesor";
  const veoEstudio = (e) => e.alumno_id === YO || (ROL === "profesor" && e.compartido);
  function consulta(tabla) {
    const filtros = []; let accion = null, datos = null, unica = false, rango = null, sel = "", cabeza = false;
    const q = {
      select(c, op) { sel = c || ""; if (op && op.head) cabeza = true; return q; },
      eq(c, v) { filtros.push(["eq", c, v]); return q; }, neq(c, v) { filtros.push(["neq", c, v]); return q; },
      in(c, v) { filtros.push(["in", c, v]); return q; },
      order() { return q; }, range(a, z) { rango = [a, z]; return q; },
      update(f) { accion = "update"; datos = f; return q; },
      maybeSingle() { unica = true; return q; }, single() { unica = true; return q; },
      then(res, rej) {
        let f;
        if (tabla === "partidas_alumno") {
          f = PARTIDAS.filter(veoPartida).map((p) => { const e = ESTUDIOS.find((x) => x.id === p.estudio_id && veoEstudio(x)); return Object.assign({}, p, { estudios: e ? Object.assign({}, e) : null }); });
          if (/estudios!inner/.test(sel)) f = f.filter((p) => p.estudios);
        } else if (tabla === "estudios") f = ESTUDIOS.filter(veoEstudio);
        else if (tabla === "profiles") f = PERFILES.map((x) => (x.id === YO ? Object.assign({}, x, { role: ROL }) : x));
        else f = [];
        // Los filtros se aplican EN EL RESOLVER: .update(x).eq(...) encadena.
        f = f.filter((x) => filtros.every(([op, c, v]) => {
          const val = c.indexOf(".") > 0 ? (x[c.split(".")[0]] || {})[c.split(".")[1]] : x[c];
          return op === "eq" ? String(val) === String(v) : op === "neq" ? String(val) !== String(v) : v.map(String).includes(String(val));
        }));
        if (accion === "update") {
          window.__escrituras.push({ tabla, datos, filtros: filtros.slice() });
          if (OPC.fallaCompartir) return Promise.resolve({ data: null, error: { message: "new row violates row-level security policy" } }).then(res, rej);
          f = f.filter((x) => x.alumno_id === YO);
          f.forEach((x) => Object.assign(x, datos, { updated_at: "2026-11-23T13:00:00Z" }));
        }
        if (rango) f = f.slice(rango[0], rango[1] + 1);
        if (cabeza) return Promise.resolve({ data: null, count: f.length, error: null }).then(res, rej);
        return Promise.resolve({ data: unica ? (f[0] || null) : f, error: null }).then(res, rej);
      },
    };
    return q;
  }
  window.sb = {
    auth: { getSession: () => Promise.resolve({ data: { session: YO ? { user: { id: YO }, access_token: "t" } : null } }),
            onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    from: (t) => consulta(t),
    rpc: (nombre, args) => {
      window.__rpc.push({ nombre, args });
      if (OPC.fallaAnalizar) return Promise.resolve({ data: null, error: { message: "Tu acceso a la Academia no está al día." } });
      const p = PARTIDAS.find((x) => x.id === args.p_partida && x.alumno_id === YO);
      if (!p) return Promise.resolve({ data: null, error: { message: "Esa partida no está en tus partidas." } });
      if (!p.estudio_id) { p.estudio_id = "e-nuevo"; ESTUDIOS.push({ id: "e-nuevo", alumno_id: YO, compartido: false, created_at: "x", updated_at: "x" }); }
      return Promise.resolve({ data: p.estudio_id, error: null });
    },
    channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {},
  };
})();`;
}

async function abrir(browser, ruta, yo, rol, opciones) {
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: (opciones && opciones.viewport) || { width: 1100, height: 900 } });
  await ctx.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
  await ctx.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: clienteFalso(yo, rol, opciones) }));
  // «Analizar» lleva a Mis estudios: acá solo importa ADÓNDE lleva.
  await ctx.route("**/entreno/mis-estudios.html*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>destino</title>" }));
  await ctx.addInitScript(contestarAvisos);
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errores.push(m.text()); });
  await page.goto(BASE + ruta, { waitUntil: "networkidle" });
  return { page, ctx, errores };
}

const tarjetas = (page) => page.evaluate(() => [...document.querySelectorAll("#mp-lista li")].map((li) => ({
  titulo: li.querySelector("h3").textContent,
  datos: li.querySelector("h3 + p").textContent,
  estado: li.querySelector("[data-estado]").textContent,
  botones: [...li.querySelectorAll("button, a")].map((b) => b.textContent),
  seVen: [...li.querySelectorAll("button, a")].every((b) => b.checkVisibility()),
})));

function pruebaPgn() {
  console.log("\n=== La partida, tal como se carga, la lee el editor de Mis estudios ===");
  const p = E.leer(PGN)[0];
  const linea = []; let n = p.raiz; while (n.hijos.length) { n = n.hijos[0]; linea.push(n.san); }
  igual("lee las siete medias jugadas, con sus encabezados", [linea.join(" "), p.etiquetas.White, p.avisos.length], ["e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#", "Rojas Mora, Ana", 0]);
  const g = new Chess(); g.load_pgn(E.escribir(p));
  igual("y lo que vuelve a escribir sigue siendo la misma partida", g.history().join(" "), "e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#");
}

async function pruebaAlumna(browser) {
  console.log("\n=== Mis partidas, las de la alumna ===");
  let r = await abrir(browser, "/mis-partidas.html", A, "alumno");
  let t = await tarjetas(r.page);
  igual("solo las suyas, por ronda, con el rival y cómo le fue según su color", t.map((x) => [x.titulo, x.datos]), [
    ["Ronda 1 · contra Beto Solís Vega", "Con blancas · Ganaste (1-0)"],
    ["Ronda 2 · contra Caro Díaz <b>Luna</b>", "Con negras · Perdiste (1-0)"],
    ["Ronda 3 · contra Dani Mena Ruiz", "Con negras · Tablas (½-½)"]]);
  igual("el nombre con marcas se escribe, no se interpreta", await r.page.evaluate(() => document.querySelectorAll("#mp-lista b").length), 0);
  igual("el estado de cada una, en palabras", t.map((x) => x.estado), ["Sin analizar", "En análisis · solo la ves tú", "Compartida con tu profe"]);
  igual("los botones dicen lo que hacen", t.map((x) => x.botones), [
    ["Analizar esta partida", "Bajar el PGN"],
    ["Seguir con el análisis", "Compartirla con mi profe", "Bajar el PGN"],
    ["Seguir con el análisis", "Dejar de compartirla", "Bajar el PGN"]]);
  igual("y se ven", t.every((x) => x.seVen), true);
  igual("el torneo, su fecha en palabras y la cuenta", await r.page.evaluate(() => [document.querySelector("#mp-lista h2").textContent, document.querySelector("#mp-lista h2 + p").textContent, document.getElementById("mp-cuenta").textContent]),
    ["Torneo de prueba", "22 de noviembre de 2026", "3 partidas · 1 compartida"]);
  if (process.env.FOTO) await r.page.screenshot({ path: process.env.FOTO, fullPage: true });   // para mirar la pantalla, no solo el DOM
  igual("la nota de la transcripción se muestra", await r.page.evaluate(() => document.querySelector("#partida-p2").textContent.includes("no se leyó con seguridad")), true);

  // compartir: lo que se escribe, y la tarjeta cambia con lo que DEVOLVIÓ la base
  await r.page.click("#partida-p2 [data-accion='compartir']");
  await r.page.waitForFunction(() => document.querySelector("#partida-p2 [data-estado]").textContent === "Compartida con tu profe");
  igual("compartir escribe el «compartido» de SU estudio", await r.page.evaluate(() => window.__escrituras), [{ tabla: "estudios", datos: { compartido: true }, filtros: [["eq", "id", "e2"]] }]);
  igual("el botón pasa a «Dejar de compartirla» y conserva el foco", await r.page.evaluate(() => [document.querySelector("#partida-p2 [data-accion='compartir']").textContent, document.activeElement.dataset.accion]), ["Dejar de compartirla", "compartir"]);
  await r.page.click("#partida-p2 [data-accion='compartir']");
  await r.page.waitForFunction(() => document.querySelector("#partida-p2 [data-estado]").textContent.startsWith("En análisis"));
  igual("y dejar de compartir la devuelve", await r.page.evaluate(() => window.__escrituras[1].datos), { compartido: false });

  igual("sin errores", r.errores.join(" | "), "");

  // analizar: la primera vez pide el estudio a la base; va a Mis estudios con ese id
  await Promise.all([r.page.waitForURL("**/entreno/mis-estudios.html?id=e-nuevo"), r.page.click("#partida-p1 [data-accion='analizar']")]);
  igual("«Analizar» crea el estudio con la función de la base y lleva a él", await r.page.evaluate(() => location.pathname + location.search), "/entreno/mis-estudios.html?id=e-nuevo");
  await r.ctx.close();

  r = await abrir(browser, "/mis-partidas.html", A, "alumno");
  await Promise.all([r.page.waitForURL("**/entreno/mis-estudios.html?id=e3"), r.page.click("#partida-p3 [data-accion='analizar']")]);
  await r.ctx.close();
  console.log("  ✓ la que ya tiene estudio va directo a él, sin crear otro");

  r = await abrir(browser, "/mis-partidas.html", A, "alumno", { fallaAnalizar: true, fallaCompartir: true });
  await r.page.click("#partida-p1 [data-accion='analizar']");
  await r.page.waitForSelector("text=acceso a la Academia");
  igual("si la base no deja analizar, se dice y no se va a ningún lado", await r.page.evaluate(() => [location.pathname, document.querySelector("#partida-p1 [data-accion='analizar']").disabled]), ["/mis-partidas.html", false]);
  await r.page.click("#partida-p2 [data-accion='compartir']");
  await r.page.waitForSelector("text=No se pudo compartir");
  igual("si la base no guardó el «compartir», la tarjeta NO dice compartida", await r.page.evaluate(() => document.querySelector("#partida-p2 [data-estado]").textContent), "En análisis · solo la ves tú");
  await r.ctx.close();

  r = await abrir(browser, "/mis-partidas.html", A, "alumno", { viewport: { width: 360, height: 740 } });
  igual("en el celular no se sale de la pantalla", await r.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await r.ctx.close();
}

async function pruebaProfe(browser) {
  console.log("\n=== Las partidas de una alumna, para su profe ===");
  let r = await abrir(browser, "/mis-partidas.html?alumno=" + A, P, "profesor");
  let t = await tarjetas(r.page);
  igual("el título dice de quién son", await r.page.evaluate(() => [document.getElementById("mp-titulo").textContent.trim(), document.title]), ["Las partidas de Ana Rojas Mora ♟️", "Las partidas de Ana Rojas Mora — Ajedrez Integral"]);
  igual("ve las tres; la que está en análisis sin compartir, para el profe «todavía no la compartió»", t.map((x) => [x.datos, x.estado]), [
    ["Con blancas · Ganó (1-0)", "Todavía no la compartió"], ["Con negras · Perdió (1-0)", "Todavía no la compartió"], ["Con negras · Tablas (½-½)", "Compartió su análisis"]]);
  igual("no tiene botones de analizar ni de compartir; el análisis compartido, sí lo abre", t.map((x) => x.botones), [["Bajar el PGN"], ["Bajar el PGN"], ["Ver su análisis", "Bajar el PGN"]]);
  igual("y lo abre en Mis estudios, en la vista del profe", await r.page.evaluate(() => document.querySelector("#partida-p3 a").getAttribute("href")), "entreno/mis-estudios.html?id=e3&alumno=" + A);
  igual("sin errores", r.errores.join(" | "), "");
  await r.ctx.close();

  r = await abrir(browser, "/mis-partidas.html", P, "profesor");
  t = await tarjetas(r.page);
  igual("sin elegir alumno: solo lo que le compartieron, con el nombre de quién", t.map((x) => [x.titulo, x.estado, x.botones]), [["Ronda 3 · Ana Rojas Mora contra Dani Mena Ruiz", "Compartió su análisis", ["Ver su análisis", "Bajar el PGN", "Todas sus partidas"]]]);
  igual("sin errores", r.errores.join(" | "), "");
  await r.ctx.close();

  r = await abrir(browser, "/mis-partidas.html", B, "profesor");
  t = await tarjetas(r.page);
  igual("quien da clase y también jugó ve SUS partidas, con sus botones", t.map((x) => [x.titulo, x.botones[0]]), [["Ronda 1 · contra Ana Rojas Mora", "Seguir con el análisis"]]);
  igual("y un enlace a lo que le compartieron", await r.page.evaluate(() => document.querySelector("#mp-intro + a").getAttribute("href")), "mis-partidas.html?compartidas=1");
  await r.ctx.close();
  r = await abrir(browser, "/mis-partidas.html?compartidas=1", B, "profesor");
  igual("que abre los análisis compartidos por sus alumnos", (await tarjetas(r.page)).map((x) => x.titulo), ["Ronda 3 · Ana Rojas Mora contra Dani Mena Ruiz"]);
  await r.ctx.close();

  r = await abrir(browser, "/mis-partidas.html?alumno=no-es-un-id", A, "alumno");
  igual("un ?alumno= que no es un id se ignora: ve las suyas", (await tarjetas(r.page)).length, 3);
  await r.ctx.close();
}

(async () => {
  pruebaPgn();
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    await pruebaAlumna(browser);
    await pruebaProfe(browser);
  } finally {
    await browser.close();
  }
  console.log(fallos ? `\n${fallos} fallo(s)` : "\nMis partidas muestra, analiza y comparte lo que debe.");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
