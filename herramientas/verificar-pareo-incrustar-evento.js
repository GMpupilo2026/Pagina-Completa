/* «Torneos en Pareo Integral»: los resultados de un evento entero para
 * incrustar (/incrustar/evento/<id>, que arma worker.js y pinta
 * js/pareo-incrustar.js), con el contador de visitas que suma desde todos los
 * sitios que la muestran, y su lugar en torneos-en-vivo.html. Lo que se
 * prueba, porque se rompe sin dar ningún error:
 *   - el evento son el torneo y sus hermanos (mismo organizador, misma fecha,
 *     mismo nombre de evento), en pestañas que son enlaces y no pierden la
 *     elegida cuando la página se vuelve a pedir sola;
 *   - la primera visita suma (public.pareo_sumar_visita) con el sitio que la
 *     mostró (el host del Referer); volver a pedirla sola (&r=1), cambiar de
 *     pestaña y los robots NO suman; y nada de caché en el camino, que se
 *     comería visitas;
 *   - con el contador caído la página sale igual, sin el número;
 *   - se ve dentro del iframe de otro sitio, con el total;
 *   - torneos-en-vivo.html pone el mismo iframe para la sala que tiene un
 *     torneo de Pareo entre sus enlaces, y no para las demás;
 *   - «Ponerlo en tu página» da el código del evento entero.
 *
 * Uso:  python3 -m http.server 8777      (desde la raíz del sitio)
 *       node herramientas/verificar-pareo-incrustar-evento.js
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const RAIZ = path.join(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || process.env.BASE || "http://localhost:8777";
const T = require(path.join(RAIZ, "js/pareo/torneo.js"));
const PP = require(path.join(RAIZ, "js/pareo/publicar.js"));

let fallos = 0;
const ok = (c, m, detalle) => {
  if (c) console.log("  ✓ " + m);
  else { console.log("  ✗ " + m + (detalle ? "\n      " + String(detalle).slice(0, 400) : "")); fallos += 1; }
};
const igual = (m, a, b) => ok(JSON.stringify(a) === JSON.stringify(b), m, "esperaba " + JSON.stringify(b) + ", salió " + JSON.stringify(a));

const ORG = "77777777-7777-4777-8777-777777777777";
const ID1 = "88888888-8888-4888-8888-888888888881";
const ID2 = "88888888-8888-4888-8888-888888888882";
function torneo(nombre, ids) {
  const t = T.nuevo({ nombre, rondasTotales: 3, mesaInicial: 1, fechaInicio: "2026-12-26",
    jugadores: ids.map((id, k) => ({ id, nombre: "PRUEBA " + id.toUpperCase(), elo: 2000 - 100 * k })) });
  t.rondas = [{ mesas: [{ b: ids[0], n: ids[2], r: "1-0" }, { b: ids[3], n: ids[1], r: "=" }], ausencias: {} }];
  return t;
}
const T1 = torneo("Metropolitano PRUEBA (Abierto)", ["a", "b", "c", "d"]);
const T2 = torneo("Metropolitano PRUEBA (Femenino)", ["e", "f", "g", "h"]);
const FILAS = [
  { id: ID1, nombre: T1.nombre, evento: "", lugar: "Estadio Nacional", fecha: "2026-12-26", datos: PP.datosPublicos(T1) },
  { id: ID2, nombre: T2.nombre, evento: "", lugar: "Estadio Nacional", fecha: "2026-12-26", datos: PP.datosPublicos(T2) },
];

async function cargarWorker() {
  const fuente = fs.readFileSync(path.join(RAIZ, "worker.js"), "utf8");
  return (await import("data:text/javascript;base64," + Buffer.from(fuente).toString("base64"))).default;
}

// El doble de Supabase para el worker: la fila base, los hermanos y el contador.
function supabase(opciones) {
  const o = Object.assign({ total: 41, contador: true }, opciones);
  return async (u, init) => {
    u = String(u);
    if (/\/rpc\/pareo_(sumar_visita|visitas_total)/.test(u)) {
      if (!o.contador) return new Response('{"message":"no existe"}', { status: 404 });
      const sumar = /sumar/.test(u);
      return new Response(JSON.stringify(o.total + (sumar ? 1 : 0)), { status: 200 });
    }
    if (/select=id,organizador_id,fecha,evento&id=eq\./.test(u)) return new Response(JSON.stringify([{ id: ID1, organizador_id: ORG, fecha: "2026-12-26", evento: "" }]), { status: 200 });
    if (/select=id,nombre,evento,lugar,fecha,datos&organizador_id=eq\./.test(u)) return new Response(JSON.stringify(FILAS), { status: 200 });
    return new Response("[]", { status: 200 });
  };
}

(async () => {
  const worker = await cargarWorker();
  const env = { ASSETS: { fetch: () => new Response("archivo", { status: 200 }) } };
  const pedir = async (ruta, cabeceras, opciones) => {
    const preguntas = [];
    const doble = supabase(opciones);
    globalThis.fetch = async (u, init) => { preguntas.push({ u: String(u), cuerpo: init && init.body ? String(init.body) : "" }); return doble(u, init); };
    const res = await worker.fetch(new Request("https://ajedrez-integral.com" + ruta, { headers: cabeceras || {} }), env);
    return { estado: res.status, html: await res.text(), cabeceras: Object.fromEntries(res.headers), preguntas };
  };
  const NAVEGADOR = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36", Referer: "https://www.fcacostarica.com/torneo-metropolitano-2026/" };

  console.log("\n=== Lo que arma el worker ===");
  const r = await pedir("/incrustar/evento/" + ID1, NAVEGADOR);
  igual("contesta 200 con la página", r.estado, 200);
  const csp = r.cabeceras["content-security-policy"] || "";
  ok(/frame-ancestors \*/.test(csp) && !r.cabeceras["x-frame-options"] && /script-src 'self'(;|$)/.test(csp), "otra página la puede meter en un iframe, y solo corre sus propios archivos", csp);
  ok(/no-store/.test(r.cabeceras["cache-control"] || ""), "nada de caché en el camino: cada visita llega al worker", r.cabeceras["cache-control"]);
  const hermanos = r.preguntas.find((x) => /organizador_id=eq\./.test(x.u));
  ok(hermanos && hermanos.u.includes("organizador_id=eq." + ORG) && hermanos.u.includes("fecha=eq.2026-12-26") && /evento=eq\.(&|$)/.test(hermanos.u), "pide los torneos del mismo organizador, fecha y evento", hermanos && hermanos.u);
  const suma = r.preguntas.find((x) => /pareo_sumar_visita/.test(x.u));
  ok(suma && JSON.parse(suma.cuerpo).p_torneo === ID1 && JSON.parse(suma.cuerpo).p_origen === "fcacostarica.com", "la primera visita suma, con el sitio que la mostró (sin www)", suma && suma.cuerpo);
  const datos = JSON.parse((r.html.match(/<script type="application\/json" id="pi-inc-datos">([\s\S]*?)<\/script>/) || [])[1] || "null");
  igual("la página trae los dos torneos y el total", datos && [datos.torneos.map((x) => x.id), datos.visitas, datos.ancla], [[ID1, ID2], 42, ID1]);
  ok(/<meta http-equiv="refresh" content="60;url=\?r=1">/.test(r.html), "se vuelve a pedir sola cada minuto, con &r=1", (r.html.match(/<meta http-equiv="refresh"[^>]*>/) || [])[0]);

  const rRef = await pedir("/incrustar/evento/" + ID1 + "?t=" + ID2 + "&r=1", NAVEGADOR);
  ok(!rRef.preguntas.some((x) => /sumar/.test(x.u)) && rRef.preguntas.some((x) => /pareo_visitas_total/.test(x.u)), "con &r=1 (refresco o pestaña) no suma: solo lee el total");
  ok(/content="60;url=\?t=88888888-8888-4888-8888-888888888882&amp;r=1"/.test(rRef.html), "y el refresco se queda en la pestaña elegida");
  const rBot = await pedir("/incrustar/evento/" + ID1, { "User-Agent": "Mozilla/5.0 (compatible; Googlebot/2.1)" });
  ok(!rBot.preguntas.some((x) => /sumar/.test(x.u)), "un robot no suma");
  const rDir = await pedir("/incrustar/evento/" + ID1, { "User-Agent": NAVEGADOR["User-Agent"] });
  const sDir = rDir.preguntas.find((x) => /sumar/.test(x.u));
  ok(sDir && JSON.parse(sDir.cuerpo).p_origen === "directo", "sin Referer, cuenta como «directo»");
  const rSin = await pedir("/incrustar/evento/" + ID1, NAVEGADOR, { contador: false });
  const dSin = JSON.parse((rSin.html.match(/id="pi-inc-datos">([\s\S]*?)<\/script>/) || [])[1] || "null");
  ok(rSin.estado === 200 && dSin && dSin.visitas === null, "con el contador caído la página sale igual, sin el número");
  const rMal = await pedir("/incrustar/evento/no-es-un-id", NAVEGADOR);
  ok(rMal.preguntas.length === 0, "lo que no es un id no pregunta nada");

  console.log("\n=== Dentro del iframe de otra página ===");
  const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined });
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  const pedidosIncrustar = [];
  const rutaWorker = async (route) => {
    const u = new URL(route.request().url());
    pedidosIncrustar.push(u.pathname + u.search);
    globalThis.fetch = supabase();
    const res = await worker.fetch(new Request("https://ajedrez-integral.com" + u.pathname + u.search, { headers: { "User-Agent": NAVEGADOR["User-Agent"], Referer: route.request().headers().referer || "" } }), env);
    route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() });
  };
  await page.route(/\/incrustar\//, rutaWorker);
  await page.route("https://fca-prueba.test/**", (route) => route.fulfill({ status: 200, contentType: "text/html",
    body: `<!DOCTYPE html><html><body><h1>FCA PRUEBA</h1><iframe id="f" src="${BASE}/incrustar/evento/${ID1}" title="Resultados" width="700" height="640"></iframe></body></html>` }));
  await page.goto("https://fca-prueba.test/", { waitUntil: "load" });
  let marco = page.frame({ url: /\/incrustar\/evento\// });
  await marco.waitForSelector("#pi-inc-tabla");
  igual("las pestañas: una por torneo, con lo que no comparten, y la elegida marcada", await marco.$$eval('nav[aria-label="Torneos del evento"] a', (l) => l.map((a) => [a.textContent, a.getAttribute("aria-current")])), [["Abierto", "page"], ["Femenino", null]]);
  igual("el título es lo que comparten los nombres", await marco.textContent("h1"), "Metropolitano PRUEBA");
  ok(/42 visitas/.test(await marco.textContent("#pi-inc-visitas")), "abajo, el total de visitas de todos los sitios", await marco.textContent("#pi-inc-visitas"));
  ok(await marco.$eval("#pi-inc-tabla", (x) => x.checkVisibility() && x.getBoundingClientRect().height > 50), "la clasificación se ve de verdad");
  await marco.click('nav[aria-label="Torneos del evento"] a >> text=Femenino');
  await page.waitForFunction(() => true);
  marco = page.frame({ url: /t=88888888-8888-4888-8888-888888888882/ });
  for (let i = 0; !marco && i < 50; i++) { await page.waitForTimeout(100); marco = page.frame({ url: /t=88888888-8888-4888-8888-888888888882/ }); }
  await marco.waitForSelector("#pi-inc-tabla");
  ok(/PRUEBA E/.test(await marco.textContent("#pi-inc-tabla")) && !/PRUEBA A/.test(await marco.textContent("#pi-inc-tabla")), "tocar «Femenino» muestra ese torneo");
  ok(/[?&]r=1/.test(pedidosIncrustar[pedidosIncrustar.length - 1]), "y el cambio de pestaña va con &r=1 (no es otra visita)", pedidosIncrustar.join(" | "));
  await marco.click('nav[aria-label="Qué mostrar"] a >> text=Mesas de la ronda');
  for (let i = 0; i < 50 && !(page.frame({ url: /ver=ronda/ })); i++) await page.waitForTimeout(100);
  marco = page.frame({ url: /ver=ronda/ });
  await marco.waitForSelector("#pi-inc-tabla caption");
  ok(/Ronda 1/.test(await marco.textContent("#pi-inc-tabla caption")) && /t=88888888-8888-4888-8888-888888888882/.test(marco.url()), "«Mesas de la ronda» se queda en el mismo torneo", marco.url());
  ok(!errores.length, "sin errores en la consola", errores.join(" | "));
  await ctx.close();

  console.log("\n=== En torneos-en-vivo.html ===");
  {
    const ctx2 = await browser.newContext({ serviceWorkers: "block" });
    const p2 = await ctx2.newPage();
    const errores2 = [];
    p2.on("pageerror", (e) => errores2.push(String(e)));
    await p2.route(/\/incrustar\//, rutaWorker);
    const sala = (clave, nombre, enlaces) => ({ id: clave, clave, nombre, descripcion: "", emoji: "♟", tipo: "enlaces", lichess_id: null, enlaces, pizarras: null, video_url: null, quiniela: null, tema: null, visible: true, orden: 1, created_at: "2026-11-01T00:00:00Z" });
    await p2.route("**/rest/v1/salas_torneo**", (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify([
        sala("metropolitano-prueba", "Metropolitano PRUEBA", [{ url: "https://ajedrez-integral.com/torneos-pareo.html#t=" + ID1, texto: "Resultados en Pareo Integral" }]),
        sala("otra-prueba", "Otra PRUEBA", [{ url: "https://chess-results.com/tnr1.aspx?lan=2", texto: "Resultados" }]),
      ]) }));
    await p2.goto(BASE + "/torneos-en-vivo.html", { waitUntil: "load" });
    await p2.waitForSelector("#salas-resultados iframe");
    const marcos = await p2.$$eval("#salas-resultados iframe", (l) => l.map((f) => [new URL(f.src).pathname, f.title]));
    igual("un iframe del evento, solo para la sala con un torneo de Pareo", marcos, [["/incrustar/evento/" + ID1, "Resultados de Metropolitano PRUEBA"]]);
    ok(await p2.$eval("#salas-resultados", (x) => x.checkVisibility()), "la sección se ve");
    ok(/Resultados en vivo: Metropolitano PRUEBA/.test(await p2.textContent("#salas-resultados h2")), "con su título");
    ok(!errores2.length, "sin errores en la consola", errores2.join(" | "));
    await ctx2.close();
  }

  console.log("\n=== «Ponerlo en tu página» con todo el evento ===");
  {
    const ctx3 = await browser.newContext({ serviceWorkers: "block" });
    const p3 = await ctx3.newPage();
    const errores3 = [];
    p3.on("pageerror", (e) => errores3.push(String(e)));
    const columnas = require("./lib/pareo-pruebas").columnasPedidas;
    await p3.route("**/rest/v1/pareo_publicados**", (route) => {
      const u = new URL(route.request().url());
      const fila = Object.assign({ rondas: 1, rondas_total: 3, jugadores: 4, actualizado: "2026-12-26T15:00:00Z", organizador_id: null }, FILAS[0]);
      const objeto = /vnd\.pgrst\.object/.test(route.request().headers().accept || "");
      const cuerpo = objeto ? columnas(u.searchParams.get("select") || "", fila) : [columnas(u.searchParams.get("select") || "", fila)];
      route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(cuerpo) });
    });
    await p3.goto(BASE + "/torneos-pareo.html#t=" + ID1, { waitUntil: "networkidle" });
    await p3.waitForSelector("#tp-incrustar");
    await p3.click("#tp-incrustar");
    ok((await p3.inputValue("#tp-incrustar-codigo")).includes('/incrustar/' + ID1 + '"'), "empieza con el torneo solo, como antes");
    await p3.check("#tp-incrustar-alcance-evento");
    const codigo = await p3.inputValue("#tp-incrustar-codigo");
    ok(codigo.startsWith('<iframe src="https://ajedrez-integral.com/incrustar/evento/' + ID1 + '"') && /title="Resultados de Metropolitano PRUEBA \(Abierto\)"/.test(codigo) && /height="640"/.test(codigo), "«Todos los del evento» da el código del evento entero", codigo);
    await p3.check("#tp-incrustar-ver-ronda");
    ok(/\/incrustar\/evento\/[^"]+\?ver=ronda"/.test(await p3.inputValue("#tp-incrustar-codigo")), "y se combina con «Las mesas de la última ronda»");
    ok(!errores3.length, "sin errores en la consola", errores3.join(" | "));
    await ctx3.close();
  }

  await browser.close();
  console.log(fallos ? "\n✗ " + fallos + " comprobación(es) fallaron" : "\nTodo bien.");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
