/* «Torneos en Pareo Integral»: publicar un torneo desde pareo.html y verlo en
 * torneos-pareo.html (js/pareo/publicar.js, js/pareo/pagina.js,
 * js/torneos-pareo-pagina.js; la Edge Function pareo-publicar y la tabla
 * public.pareo_publicados, que acá se reemplazan por dobles).
 *
 * Lo que se prueba, porque se rompe sin dar ningún error:
 *   - lo que viaja al publicar NUNCA lleva la fecha de nacimiento, el sexo
 *     ni las firmas del evento; el ID FIDE va solo a la función, que lo
 *     cambia por su huella y no lo guarda (se lee el código de la función);
 *   - con cada jugador va su resumen (puesto, puntos, rendimiento), el mismo
 *     de la clasificación;
 *   - sin marcar el permiso no se publica nada;
 *   - publicar guarda la clave en el torneo, y cada cambio se pone al día
 *     solo a los 5 segundos (una sola llamada aunque haya varios cambios);
 *   - «Dejar de publicar» pregunta, borra con la clave y lo olvida;
 *   - un evento se publica entero de un clic;
 *   - la página pública: la lista con su buscador, la clasificación, las
 *     rondas con la mesa de la sala y su buscador, cada jugador con sus
 *     rivales y colores, los otros torneos del mismo jugador, y que se vuelve
 *     a leer sola; nunca pide `*` ni la clave.
 *
 * Uso:  python3 -m http.server 8777      (desde la raíz del sitio)
 *       node herramientas/verificar-pareo-publicar.js
 */
const path = require("path");
const { chromium } = require("playwright");

const RAIZ = path.join(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || process.env.BASE || "http://localhost:8777";
const T = require(path.join(RAIZ, "js/pareo/torneo.js"));
const PP = require(path.join(RAIZ, "js/pareo/publicar.js"));
const P = require("./lib/pareo-pruebas");

let fallos = 0;
const mal = (m, detalle) => { console.log("  ✗ " + m + (detalle ? "\n      " + String(detalle).slice(0, 400) : "")); fallos += 1; };
const bien = (m) => console.log("  ✓ " + m);
const ok = (c, m, detalle) => (c ? bien(m) : mal(m, detalle));
const igual = (m, a, b) => {
  const ja = JSON.stringify(a), jb = JSON.stringify(b);
  ok(ja === jb, m, ja === jb ? "" : "esperaba " + jb + ", salió " + ja);
};
const dialogo = 'dialog[data-avisos="confirmar"][open]';

function torneo(nombre, evento) {
  const ids = ["a", "b", "c", "d", "e", "f"];
  const t = T.nuevo({ nombre, rondasTotales: 3, mesaInicial: 11, ritmo: "15 min + 5 s",
    jugadores: ids.map((id, k) => ({ id: nombre.slice(-2) + id, nombre: "PRUEBA " + id.toUpperCase() + " " + nombre.slice(-2), elo: 1800 - k * 100, institucion: "LICEO " + id.toUpperCase(),
      nacimiento: "2014-03-0" + (k + 1), sexo: k % 2 ? "m" : "w", fideId: "99900" + k, categoria: "Sub-12" })) });
  const j = t.jugadores.map((x) => x.id);
  t.rondas = [{ mesas: [{ b: j[0], n: j[3], r: "1-0" }, { b: j[4], n: j[1], r: "0-1" }, { b: j[2], n: j[5], r: "=" }], ausencias: {} },
    { mesas: [{ b: j[1], n: j[0], r: null }, { b: j[5], n: j[4], r: "1-0" }, { b: j[3], n: j[2], r: null }], ausencias: {} }];
  if (evento) t.evento = { id: "ev-pub", nombre: "PRUEBA EVENTO", firmas: [{ cargo: "principal", nombre: "X", jpeg: "AAAA" }], decisiones: {} };
  return t;
}

function pruebaSinNavegador() {
  console.log("\n=== Lo que viaja al publicar ===");
  const d = PP.datosPublicos(torneo("PRUEBA ABIERTO", true));
  const texto = JSON.stringify(d);
  ok(!/nacimiento|2014-03|"sexo"|firmas|AAAA/.test(texto), "ni nacimiento, ni sexo, ni firmas", texto.slice(0, 300));
  igual("sí van el nombre, el centro, el Elo y la categoría (y el ID FIDE, solo para la huella)", Object.keys(d.jugadores[0]).sort(), ["categoria", "elo", "fed", "fideId", "id", "institucion", "nombre", "retiradoDespuesDe", "titulo"]);
  // La clasificación tras la ronda 1 (la 2 no está completa): el resumen es el de ella.
  const E = require("../js/pareo/equipos.js"), V = require("../js/pareo/evento.js");
  const tR = torneo("PRUEBA ABIERTO", true);
  const clas = V.aplicarDesempate(tR, E.clasificacion(Object.assign({}, tR, { rondas: tR.rondas.slice(0, 1) }), tR.desempates));
  igual("con el resumen de cada jugador: el puesto y los puntos de la clasificación",
    d.resumen.map((x) => [x.id, x.puesto, x.puntos, x.rondas]), clas.map((f) => [f.id, f.puesto, f.puntos, 1]));
  const a = d.resumen.find((x) => x.id === "TOa");
  igual("y sus partidas: ganadas, tablas, perdidas y el rendimiento con Elo", [a.g, a.e, a.p, a.pe, typeof a.rp, typeof a.cambio], [1, 0, 0, 1, "number", "number"]);
  igual("un torneo sin rondas completas no lleva resumen", PP.datosPublicos(Object.assign(torneo("PRUEBA NADA", false), { rondas: [] })).resumen, []);
  igual("y el evento, solo con su nombre", d.evento, { nombre: "PRUEBA EVENTO" });
  igual("las rondas con sus resultados", d.rondas[0].mesas[0], { b: "TOa", n: "TOd", r: "1-0" });
  const conElo = Object.assign(torneo("PRUEBA ELO", false), { validoElo: "nacional" });
  igual("y si da Elo (la columna de la lista)", [PP.datosPublicos(conElo).validoElo, d.validoElo], ["nacional", ""]);
  igual("y el ritmo deducido del control, con el que filtra la lista (js/ritmo-control.js)",
    [PP.datosPublicos(Object.assign(torneo("PRUEBA R1", false), { ritmo: "3 + 2" })).ritmoTipo, d.ritmoTipo, PP.datosPublicos(Object.assign(torneo("PRUEBA R2", false), { ritmo: "" })).ritmoTipo], ["blitz", "rapido", ""]);
  // La función vuelve a limpiar lo que llega: el campo tiene que estar en su lista.
  const fn = require("fs").readFileSync(require("path").join(__dirname, "..", "supabase/functions/pareo-publicar/index.ts"), "utf8");
  // El código de las cámaras de Notara: con él, la página del torneo lleva a
  // «Partidas en vivo». Solo con las cámaras conectadas.
  const conCamaras = (c) => PP.datosPublicos(Object.assign(torneo("PRUEBA CAM", false), { camaras: c })).camaras;
  igual("el código de las cámaras va solo si están conectadas", [conCamaras({ codigo: "abcd2345", activo: true }), conCamaras({ codigo: "abcd2345", activo: false }), d.camaras], ["abcd2345", undefined, undefined]);
  // La sala (el plano del QR del gafete, js/pareo/sala.js): viaja y la función la guarda limpia.
  const sala = { filas: 2, porFila: 3, derecha: false, zigzag: true, frente: "la entrada", fondo: "la tarima", foto: "" };
  igual("la sala viaja al publicar (filas, mesas por fila, de qué lado, zigzag, adelante y al fondo)", PP.datosPublicos(Object.assign(torneo("PRUEBA SALA", false), { sala })).sala, sala);
  ok(/sala: limpiarSala\(v\.sala\)/.test(fn) && /function limpiarSala\(v: unknown\)[\s\S]{0,600}LOGO\.test\(v\.foto\) && v\.foto\.length <= 450000/.test(fn),
    "y la función la guarda limpia, con la foto solo si es una imagen chica (sin eso, el plano no llega al QR, callado)");
  ok(/camaras: codigo\(v\.camaras\)/.test(fn), "y la función lo guarda (sin eso, «Partidas en vivo» no sale nunca, callado)");
  ok(/validoElo: \["fide", "nacional", "no"\]\.includes\(v\.validoElo/.test(fn), "la función pareo-publicar lo guarda (sin eso se pierde al publicar, callado)");
  ok(/resumen: lista\(v\.resumen, 1000, filaResumen\)/.test(fn) && /provincia: PROVINCIAS\.has/.test(fn), "y el resumen y la provincia (sin eso, el ranking y «Por provincia» quedan vacíos)");
  // El ID FIDE: la función lo cambia por la huella y lo borra ANTES de guardar.
  const borra = fn.indexOf("delete j.fideId"), pone = fn.indexOf("await ponerIdentidad(t.jugadores)"), guarda = fn.indexOf('from("pareo_publicados").insert(');
  ok(borra > 0 && pone > 0 && pone < guarda && pone < fn.indexOf('from("pareo_publicados").update(cambio)'), "la función borra el ID FIDE (deja su huella) antes de guardar el torneo");
  ok(/ritmoTipo: \["clasico", "rapido", "blitz"\]\.includes\(v\.ritmoTipo/.test(fn), "y el ritmo (sin eso, el filtro de ritmo de la lista no encuentra nada)");
  ok(/sistema: \["todos", "scheveningen", "eliminacion", "keizer"\]\.includes\(v\.sistema/.test(fn), "y el sistema, también el Scheveningen, la eliminación directa y el Keizer (sin eso, la lista los muestra como suizo)");
  ok(/m\.llave = v\.llave/.test(fn) && /m\.tercer = true/.test(fn) && /dobleEliminacion: v\.sistema === "eliminacion"/.test(fn), "y la doble eliminación y el tercer puesto: la llave de cada mesa y las dos casillas del torneo (sin eso, la clasificación pública no sabe quién quedó fuera)");
  ok(/if \(v\.ko === true\)[\s\S]{0,200}m\.pasa = v\.pasa/.test(fn) && /v\.pasa === v\.b \|\| v\.pasa === v\.n/.test(fn),
    "y en la eliminación directa, quién pasó de cada mesa (y solo si es uno de los dos)");
  // Las pruebas abren Pareo Integral en localhost y la publicación es
  // automática: sin este candado cada corrida del CI llenaba la lista pública.
  ok(/req\.headers\.get\("origin"\) !== SITE_URL\) return json\(/.test(fn) && fn.indexOf('get("origin") !== SITE_URL') < fn.indexOf("await req.text()"),
    "la función solo publica lo que llega desde ajedrez-integral.com (antes de leer nada)");
  // El resultado de la mesa, al público al instante (ver su sección en
  // docs/decisiones/juegos-y-torneos.md).
  const leer = (r) => require("fs").readFileSync(require("path").join(__dirname, "..", r), "utf8");
  const actualizar = fn.slice(fn.indexOf('from("pareo_publicados").update(cambio)'), fn.indexOf('return json({ ok: true, id: pid });'));
  ok(/tocar\(SUPABASE_URL, SERVICE_ROLE_KEY, "pareo-publico-" \+ pid, "actualizado"\)/.test(actualizar),
    "al poner al día un torneo, la función toca su canal pareo-publico-<id> (la página pública lo vuelve a leer ya)");
  ok(/const q2 = body\.mesa === true \? q : q\.not\("codigo", "is", null\);/.test(fn)
    && /conMesa\(admin\.from\("pareo_cola"\)\.select\(/.test(fn) && /conMesa\(admin\.from\("pareo_cola"\)\.delete\(\)/.test(fn),
    "las filas de la Mesa del árbitro solo se le dan —y se le dejan borrar— a un Pareo que dice que las entiende (un Pareo viejo las borraba sin anotarlas)");
  // Igual con la partida que aprobó la organización (evento «partida»): solo para el Pareo que manda partidas: true.
  ok(/return body\.partidas === true \? q2 : q2\.neq\("evento", "partida"\);/.test(fn),
    "y las partidas que aprobó la organización, solo a un Pareo que dice que las entiende (partidas: true)");
  const mesa = leer("supabase/functions/centroamericano-mesa/index.ts");
  const aCola = mesa.slice(mesa.indexOf("const aCola = async"), mesa.indexOf("const leerPareoFresco"));
  ok(/from\("pareo_cola"\)\.insert\(/.test(aCola) && /else await tocar\(SUPABASE_URL, SERVICE_ROLE_KEY, "pareo-cola-" \+ torneoInfo\.pareo_id, "cola"\)/.test(aCola),
    "la Mesa del árbitro, al dejar algo en la cola, toca pareo-cola-<id> (el Pareo del principal la lee ya)");
  const armar = leer("herramientas/funciones-armar.js");
  ok(/"pareo-publicar": \[[^\]]*"toque-vivo\.ts"/.test(armar) && /"centroamericano-mesa": \[[^\]]*"toque-vivo\.ts"/.test(armar),
    "las dos funciones llevan toque-vivo.ts al desplegarse");
  const toque = leer("supabase/functions/_compartido/toque-vivo.ts");
  ok(/\/realtime\/v1\/api\/broadcast/.test(toque) && /catch \{\s*return false;/.test(toque) && !/payload: \{[^}]/.test(toque),
    "el toque va por la API de Broadcast, sin el dato, y si falla no tira (las vueltas de siempre siguen)");
  ok(require("./lib/pareo-pagina-fuente").leer().includes("const ESPERA_PUBLICAR = 5000;"), "Pareo publica a los 5 segundos de un cambio (eran 30)");
}

// El doble de la Edge Function: anota cada pedido y contesta como ella.
async function dobleFuncion(page) {
  const pedidos = [];
  let n = 0;
  await page.route("**/functions/v1/pareo-publicar", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 200, body: "ok" });
    const body = JSON.parse(route.request().postData() || "{}");
    pedidos.push(body);
    const r = body.accion === "crear" ? { ok: true, id: "00000000-0000-4000-8000-00000000000" + (++n), clave: "clave-" + n } : { ok: true, id: body.id };
    return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(r) });
  });
  return pedidos;
}

async function pruebaPublicar(browser) {
  console.log("\n=== Publicar desde Pareo Integral ===");
  const A = torneo("PRUEBA SUB-12", true), B = torneo("PRUEBA SUB-14", true);
  const sembrar = (page) => page.addInitScript((ts) => {
    if (localStorage.getItem("pareo_lista_v1")) return;
    localStorage.setItem("pareo_lista_v1", JSON.stringify(ts.map(([id, t], i) => ({ id, nombre: t.nombre, actualizado: 10 - i, evento: { id: "ev-pub", nombre: "PRUEBA EVENTO" } }))));
    for (const [id, t] of ts) localStorage.setItem("pareo_torneo_v1_" + id, JSON.stringify(t));
    localStorage.setItem("pareo_abierto_v1", "ta");
  }, [["ta", A], ["tb", B]]);
  let pedidos;
  const { ctx, page, errores } = await P.abrirPagina(browser, BASE, "", async (p) => { await p.clock.install(); pedidos = await dobleFuncion(p); await sembrar(p); });
  // Un torneo que ya empezó se publica solo (con el próximo cambio); acá,
  // sin cambios todavía, Archivos lo dice y «Publicar ahora» no espera.
  await page.click('[data-ficha="archivos"]');
  ok(/se publica solo/.test(await page.textContent("#pi-publicar")) && !(await page.$("#pi-publicar-permiso")), "un torneo empezado no pide permiso: se publica solo");
  await page.click("#pi-publicar-reintentar");
  await page.waitForSelector("#pi-publicar-enlace");
  igual("se publica con «crear»", pedidos.map((x) => x.accion), ["crear"]);
  ok(!/nacimiento|"sexo"|firmas/.test(JSON.stringify(pedidos[0])), "y sin datos de más");
  const [g] = (await P.esperarGuardado(page, (l) => l.some((t) => t.publicado))).filter((t) => t.publicado);
  igual("la clave queda en el torneo", [g.publicado.id.slice(-1), g.publicado.clave], ["1", "clave-1"]);
  ok(/torneos-pareo\.html#t=00000000-0000-4000-8000-000000000001$/.test(await page.getAttribute("#pi-publicar-enlace", "href")), "y se muestra su enlace público");

  console.log("\n=== Se pone al día solo ===");
  await page.click('[data-ficha="rondas"]');
  await P.anotar(page, "1-0");
  await page.clock.runFor(2000);
  igual("antes de 5 segundos no se manda nada", pedidos.length, 1);
  await page.clock.runFor(4000);
  await page.waitForFunction(() => true);
  const despues = pedidos.slice(1).map((x) => x.accion);
  igual("a los 5 segundos, UNA actualización", despues, ["actualizar"]);
  ok(pedidos[1] && pedidos[1].clave === "clave-1" && pedidos[1].torneo.rondas[1].mesas[0].r === "1-0", "con la clave y el resultado nuevo");
  await page.click('[data-ficha="archivos"]');
  await page.click("#pi-publicar-ahora");
  await page.waitForFunction((n) => true, pedidos.length);
  ok(pedidos[pedidos.length - 1].accion === "actualizar", "«Actualizar ahora» lo manda en el momento");

  console.log("\n=== Un torneo empezado no se quita ===");
  ok(!(await page.$("#pi-publicar-quitar")), "no hay «Dejar de publicar»");

  console.log("\n=== El otro torneo del evento, al anotar ===");
  await page.selectOption("#pi-lista", "tb");
  await page.click('[data-ficha="rondas"]');
  await P.anotar(page, "1-0");
  const todos = await P.esperarGuardado(page, (l) => l.filter((t) => t.publicado).length === 2);
  igual("se publica solo con el primer cambio, con su clave", todos.map((t) => t.publicado.clave).sort(), ["clave-1", "clave-2"]);
  ok(!errores.length, "sin errores en la página", errores.join(" | "));
  await ctx.close();
}

// El doble de la tabla pareo_publicados (PostgREST): contesta la lista, un
// torneo por su id y la búsqueda de un jugador en los demás.
async function dobleTabla(page, filas) {
  const pedidos = [];
  await page.route("**/rest/v1/pareo_publicados**", async (route) => {
    const u = new URL(route.request().url());
    const sel = u.searchParams.get("select") || "";
    pedidos.push({ select: sel, id: u.searchParams.get("id"), datos: u.searchParams.get("datos") });
    const columnas = (f) => require("./lib/pareo-pruebas").columnasPedidas(sel, f);
    const json = (status, x) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(x) });
    const id = u.searchParams.get("id");
    if (id && id.startsWith("eq.")) {
      const f = filas.find((x) => x.id === id.slice(3));
      const objeto = /vnd\.pgrst\.object/.test(route.request().headers().accept || "");
      if (objeto) return f ? json(200, columnas(f)) : json(406, { code: "PGRST116", message: "0 rows" });
      return json(200, f ? [columnas(f)] : []);
    }
    let lista = filas;
    const cs = u.searchParams.get("datos");
    if (cs && cs.startsWith("cs.")) {
      const nombre = JSON.parse(cs.slice(3)).jugadores[0].nombre;
      lista = filas.filter((f) => f.datos.jugadores.some((j) => j.nombre === nombre));
    }
    const neq = u.searchParams.get("id");
    if (neq && neq.startsWith("neq.")) lista = lista.filter((f) => f.id !== neq.slice(4));
    return json(200, lista.map(columnas));
  });
  return pedidos;
}

async function pruebaPagina(browser) {
  console.log("\n=== torneos-pareo.html ===");
  const fila = (id, t, actualizado) => ({ id, nombre: t.nombre, evento: t.evento ? t.evento.nombre : "", lugar: "San José", fecha: "2026-10-22", rondas: 1, rondas_total: 3,
    jugadores: t.jugadores.length, actualizado, datos: PP.datosPublicos(t), clave_hash: "NO-SE-LEE" });
  const A = torneo("PRUEBA SUB-12", true), B = torneo("PRUEBA SUB-14", false);
  // B tiene a un jugador que también jugó A, con el nombre escrito igual.
  B.jugadores[2].nombre = A.jugadores[0].nombre;
  const filas = [fila("11111111-1111-4111-8111-111111111111", A, "2026-10-22T15:00:00Z"), fila("22222222-2222-4222-8222-222222222222", B, "2026-10-21T15:00:00Z")];
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1100, height: 900 } });
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.clock.install();
  const pedidos = await dobleTabla(page, filas);
  const deLaLista = await P.dobleListaPareo(page, filas);
  await page.goto(BASE + "/torneos-pareo.html", { waitUntil: "networkidle" });
  await page.waitForSelector("#tp-lista li");
  // Un doble del canal en vivo (Broadcast): anota qué canales abre y deja
  // disparar el toque «actualizado» que manda la función al poner al día.
  await page.evaluate(() => {
    const h = {};
    window.__vivo = { abiertos: [], cerrados: [], llega: (c, e) => (h[c + "|" + e] || []).forEach((f) => f({ payload: {} })) };
    window.sb.channel = (nombre) => { window.__vivo.abiertos.push(nombre); return { nombre, on(t, f, cb) { (h[nombre + "|" + f.event] = h[nombre + "|" + f.event] || []).push(cb); return this; }, subscribe() { return this; } }; };
    window.sb.removeChannel = (c) => { window.__vivo.cerrados.push(c.nombre); return Promise.resolve("ok"); };
  });
  igual("la lista trae los dos, el más reciente primero", await page.$$eval("#tp-lista [data-torneo]", (l) => l.map((a) => a.dataset.torneo.slice(0, 1))), ["1", "2"]);
  igual("cada uno dice cómo va y cuántos son", await page.$eval("#tp-lista li", (li) => ["participantes", "rondas"].map((c) => li.querySelector('[data-col="' + c + '"] .tp-dato-valor').textContent)), ["6", "1/3"]);
  await page.fill("#tp-buscar", "sub-14");
  await page.waitForFunction(() => document.querySelectorAll("#tp-lista li").length === 1);
  ok(deLaLista.some((x) => x.p_buscar === "sub-14"), "el buscador filtra (sin importar mayúsculas), en la base");
  await page.fill("#tp-buscar", "");
  await page.waitForSelector('#tp-lista [data-torneo^="1"]');
  await page.click('#tp-lista [data-torneo^="1"]');
  await page.waitForSelector("#tp-tabla-clas");
  igual("abre en la clasificación, con el foco en el título", await page.evaluate(() => document.activeElement.id), "tp-titulo");
  const clas = await page.$$eval("#tp-tabla-clas tbody tr", (l) => l.map((tr) => [...tr.children].slice(0, 2).map((td) => td.textContent).join(" ")));
  igual("la clasificación tras la ronda 1 (la 2 está a medias)", clas.slice(0, 2), ["1 ☆PRUEBA A 12", "1 ☆PRUEBA B 12"]);
  ok(/Clasificación tras la ronda 1/.test(await page.textContent("#tp-clas-titulo")), "dice tras qué ronda");

  console.log("\n=== Las rondas ===");
  await page.click('nav[aria-label="Partes del torneo"] >> text=Rondas');
  await page.waitForSelector("#tp-tabla-ronda");
  igual("abre en la última ronda", await page.textContent("#tp-ronda-titulo"), "Ronda 2");
  igual("con la mesa de la sala y lo que se juega", await page.$$eval("#tp-tabla-ronda tbody tr", (l) => l.map((tr) => tr.children[0].textContent + ":" + tr.children[2].textContent)), ["11:jugando", "12:1 – 0", "13:jugando"]);
  await page.fill("#tp-buscar-mesa", "prueba f");
  igual("el buscador deja solo la mesa de ese jugador", await page.$$eval("#tp-tabla-ronda tbody tr", (l) => l.filter((tr) => tr.checkVisibility()).map((tr) => tr.dataset.mesa)), ["12"]);
  await page.selectOption("#tp-ronda", "1");
  await page.waitForFunction(() => (document.getElementById("tp-ronda-titulo") || {}).textContent === "Ronda 1");
  bien("se puede ver cualquier ronda");

  console.log("\n=== Cada jugador con sus rivales ===");
  await page.click('nav[aria-label="Partes del torneo"] >> text=Jugadores');
  await page.selectOption("#tp-jugador", { label: "PRUEBA A 12" });
  await page.waitForSelector("#tp-tabla-jugador");
  const filasJ = await page.$$eval("#tp-tabla-jugador tbody tr", (l) => l.map((tr) => [...tr.children].map((td) => td.textContent).join("|")));
  igual("ronda, mesa, rival, su Elo, el color y lo que sacó", filasJ, ["1|11|PRUEBA D 12|1500|Blancas|1", "2|11|PRUEBA B 12|1700|Negras|jugando"]);
  // «Ahora»: lo que ve quien llega por el QR de su gafete (la Eliminatoria
  // JDN de PZ), arriba y en grande: la ronda que se juega, su mesa, su rival
  // y su puesto con sus puntos. La mesa es la de la sala: este torneo empieza en la 11.
  igual("«Ahora»: la ronda, la mesa, el rival y el puesto", await page.$eval("#tp-ahora", (x) => [...x.children].map((p) => p.textContent)),
    ["Ronda 2 · se está jugando", "Mesa 11", "Color: Negras", "Rival: PRUEBA B 12 (1700)", "Puesto 1 de 6 · 1 punto tras la ronda 1"]);
  ok(await page.$eval("#tp-ahora-mesa", (x) => x.checkVisibility() && parseFloat(getComputedStyle(x).fontSize) >= 40), "el número de la mesa se ve, en grande");
  await page.waitForFunction(() => /Aparece en 1 torneo más/.test((document.getElementById("tp-otros-estado") || {}).textContent || ""));
  ok(/PRUEBA SUB-14/.test(await page.textContent("#tp-otros-lista")), "trae el otro torneo publicado donde jugó");
  ok(pedidos.some((x) => x.datos && x.datos.startsWith("cs.")), "lo busca por su nombre en los datos");
  await page.click("#tp-otros-lista a");
  await page.waitForFunction(() => /PRUEBA SUB-14/.test((document.getElementById("tp-titulo") || {}).textContent));
  igual("y lleva a su ficha en ese torneo", await page.$eval("#tp-jugador", (s) => s.selectedOptions[0].textContent), "PRUEBA A 12");

  console.log("\n=== Se vuelve a leer sola ===");
  const leidas = () => pedidos.filter((x) => x.id && x.id.startsWith("eq.")).length;
  const vivo = await page.evaluate(() => window.__vivo);
  igual("escucha el canal en vivo del torneo abierto, y al cambiar de torneo cierra el anterior",
    [vivo.abiertos.slice(-2), vivo.cerrados], [["pareo-publico-11111111-1111-4111-8111-111111111111", "pareo-publico-22222222-2222-4222-8222-222222222222"], ["pareo-publico-11111111-1111-4111-8111-111111111111"]]);
  let antes = leidas();
  await page.evaluate(() => { for (let i = 0; i < 5; i++) window.__vivo.llega("pareo-publico-22222222-2222-4222-8222-222222222222", "actualizado"); });
  await page.clock.runFor(500);
  await page.waitForFunction(() => true);
  igual("con el toque «actualizado» lo vuelve a leer en el momento, una sola vez aunque lleguen cinco", leidas() - antes, 1);
  antes = leidas();
  await page.evaluate(() => window.__vivo.llega("pareo-publico-22222222-2222-4222-8222-222222222222", "actualizado"));
  await page.clock.runFor(1000);
  await page.waitForFunction(() => true);
  igual("otro toque enseguida espera unos segundos (no es una ráfaga de lecturas)", leidas() - antes, 0);
  await page.clock.runFor(3000);
  await page.waitForFunction(() => true);
  igual("y después sí lo lee", leidas() - antes, 1);
  await page.evaluate(() => window.__vivo.llega("pareo-publico-11111111-1111-4111-8111-111111111111", "actualizado"));
  await page.clock.runFor(4000);
  await page.waitForFunction(() => true);
  igual("el toque de otro torneo no hace nada", leidas() - antes, 1);
  antes = leidas();
  await page.clock.runFor(61000);
  // El pedido de red sale después de que el reloj falso dispara el minuto y
  // tarda un rato real: se espera a que llegue (hasta 5 s), no se mira en el
  // acto. Mirando en el acto, con la máquina del CI cargada falló una vez
  // (19/12/2026, PR #1814) sin que la página hiciera nada mal.
  const pidioAlMinuto = () => pedidos.filter((x) => x.id && x.id.startsWith("eq.")).length > antes;
  for (let i = 0; i < 50 && !pidioAlMinuto(); i++) await new Promise((r) => setTimeout(r, 100));
  ok(pidioAlMinuto(), "al minuto vuelve a pedir el torneo abierto");
  ok(pedidos.every((x) => !/(^|,)\*($|,)|clave/.test(x.select)), "nunca pide «*» ni la clave", JSON.stringify(pedidos.map((x) => x.select)));
  await page.goto(BASE + "/torneos-pareo.html#t=99999999-9999-4999-8999-999999999999", { waitUntil: "networkidle" });
  await page.waitForFunction(() => /ya no está publicado/.test(document.getElementById("tp-contenido").textContent));
  bien("un torneo que ya no está dice que ya no está publicado");
  ok(!errores.length, "sin errores en la página", errores.join(" | "));
  await ctx.close();
}

(async () => {
  pruebaSinNavegador();
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    await pruebaPublicar(browser);
    await pruebaPagina(browser);
  } finally {
    await browser.close();
  }
  console.log(fallos ? "\n✗ " + fallos + " comprobación(es) fallaron" : "\nTodo bien.");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
