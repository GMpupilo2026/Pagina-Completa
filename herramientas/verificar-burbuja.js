/* Comprueba, en un navegador de verdad y con un Supabase de mentira, la
   burbuja de "quién está conectado" (js/burbuja-en-linea.js).

   Existe porque TODO lo que se rompe acá se rompe callado, y lo descubre la
   persona que no puede arreglarlo:

   1. QUE LO QUE LLEGA POR EL CANAL NO SE CREA. Un canal de presencia de
      Supabase lo escucha y lo escribe cualquiera con sesión: no pasa por la
      RLS. Si la lista pintara lo que le llega, un intruso saldría en la
      burbuja del profesor con el nombre que él mismo eligiera, y la pantalla
      se vería perfecta. El nombre que se pinta sale de `profiles`, donde la
      RLS solo le devuelve sus alumnos.
   2. QUE NO HAYA CHAT. La burbuja solo dice quién está conectado: ni campo
      para escribir ni consultas a `class_chat_messages`.
   3. QUE AL ALUMNO NO LE ESTORBE. No se le pinta nada — se mide lo que
      calcula el navegador, no la clase, que es la lección que dejó el cartel
      de instalar la app.
   4. QUE EL ALUMNO SE ANUNCIE A TODOS SUS PROFESORES, no solo al principal:
      con dos, al segundo la burbuja le diría "0 alumnos en línea" para
      siempre y no fallaría nada.
   5. QUE "CONECTADO" SIGNIFIQUE LO MISMO que en el resto del sitio: con la
      pestaña de fondo se deja de anunciar, como en js/tiempo-plataforma.js.
   6. QUE EL NOMBRE AJENO NO SE EJECUTE: lo escribe el propio alumno.
   7. QUE QUIEN ADMINISTRA VEA A TODOS. Nadie se anuncia en su canal: si
      escuchara solo el suyo, diría "0 alumnos en línea" con la Academia
      llena. Pasó, con una clase entera conectada.
   8. QUE EL ALUMNO EN LA CLASE EN VIVO CUENTE. sesion.html no pinta la
      burbuja, pero el alumno ahí se anuncia (`data-solo-anunciar`), aunque
      no toque nada y aunque la pestaña quede de fondo.

   Uso:  python3 -m http.server 8777    (desde la raíz del sitio)
         node herramientas/verificar-burbuja.js                              */
const { chromium } = require("./lib/playwright-con-sesion");
const fs = require("fs");
const path = require("path");

const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || "http://localhost:8777";
const RAIZ = path.dirname(__dirname);
const PAGINA = "/subgrupos.html";   // liviana y de la Academia: la burbuja va en todas

const ADMIN = { id: "u-admin", role: "profesor", is_admin: true, full_name: "Oscar Angulo", email: "o@x.cr" };
const PROFE = { id: "u-profe", role: "profesor", is_admin: false, full_name: "Karina Rojas", email: "karina@x.cr" };
const OTRA_PROFE = { id: "u-profe2", role: "profesor", is_admin: false, full_name: "Laura Mena", email: "laura@x.cr" };
const ANA = { id: "u-ana", role: "alumno", is_admin: false, full_name: "Ana Rojas", email: "ana@x.cr" };
/* Su nombre ataca de las dos formas a la vez: una etiqueta para el cuerpo y
   una comilla para un atributo. La misma trampa que ya se le puso a Informes. */
const SOFIA = {
  id: "u-sofia", role: "alumno", is_admin: false, email: "sofia@x.cr",
  full_name: 'Sofía <img src=x onerror="window.__xss=1"> "Muñoz"',
};

function clienteFalso(cfg) {
  return `
window.__consultas = [];
window.__canales = {};
(function () {
  const PERFILES = ${JSON.stringify(cfg.perfiles || [])};
  const YO = ${JSON.stringify(cfg.yo)};
  const CLASES = ${JSON.stringify(cfg.clases || [])};
  let CHAT = ${JSON.stringify(cfg.chat || [])};

  function constructor(tabla, filasBase) {
    const anotado = { tabla: tabla, eq: {}, in: null, gt: null, insert: null, limite: null };
    window.__consultas.push(anotado);
    let filas = (filasBase || []).slice(), unica = false;
    const b = {
      select() { return b; },
      eq(col, val) { anotado.eq[col] = val; filas = filas.filter((r) => String(r[col]) === String(val)); return b; },
      /* Filtra DE VERDAD: un doble que devolviera siempre la tabla entera
         daría por buena una burbuja que mezcla los hilos de dos alumnos. */
      in(col, vals) { anotado.in = { col: col, vals: vals }; filas = filas.filter((r) => vals.indexOf(r[col]) >= 0); return b; },
      gt(col, val) { anotado.gt = { col: col, val: val }; filas = filas.filter((r) => String(r[col]) > String(val)); return b; },
      order(col, o) { const asc = !o || o.ascending !== false;
        filas = filas.slice().sort((x, y) => (String(x[col]) < String(y[col]) ? -1 : 1) * (asc ? 1 : -1)); return b; },
      limit(n) { anotado.limite = n; filas = filas.slice(0, n); return b; },
      insert(obj) { anotado.insert = obj; CHAT = CHAT.concat([Object.assign({
        id: "m" + (CHAT.length + 1), created_at: new Date().toISOString(),
      }, obj)]); filas = []; return b; },
      single() { unica = true; return b; },
      maybeSingle() { unica = true; return b; },
      then(res, rej) {
        const d = unica ? (filas.length ? filas[0] : null) : filas;
        return Promise.resolve({ data: d, error: null }).then(res, rej);
      },
    };
    return b;
  }

  function tablaDe(t) {
    if (t === "profiles") return PERFILES;
    if (t === "class_chat_messages") {
      // Como lo devuelve PostgREST con el join a profiles por sender_id.
      return CHAT.map((m) => Object.assign({}, m, {
        profiles: PERFILES.filter((p) => p.id === m.sender_id)[0] || null,
      }));
    }
    return [];
  }

  /* El doble de un canal de presencia. Guarda lo que se anuncia (track) para
     poder comprobar A QUIÉN se anuncia el alumno, y deja sembrar presencia
     ajena desde la prueba para ver qué hace la pantalla con ella. */
  function canalFalso(nombre) {
    const c = {
      nombre: nombre, syncs: [], cambios: [], tracks: [], untracks: 0, estado: {},
      on(tipo, a, b) {
        if (tipo === "presence") c.syncs.push(b || a);
        else c.cambios.push({ opciones: a, cb: b });
        return c;
      },
      subscribe(cb) { if (cb) cb("SUBSCRIBED"); return c; },
      presenceState() { return c.estado; },
      track(meta) { c.tracks.push(meta); return Promise.resolve("ok"); },
      untrack() { c.untracks += 1; return Promise.resolve("ok"); },
      unsubscribe() { return Promise.resolve("ok"); },
    };
    window.__canales[nombre] = c;
    return c;
  }

  /* Siembra quién está conectado y dispara el sync, como haría Realtime. */
  window.__sembrar = function (nombre, metas) {
    const c = window.__canales[nombre];
    if (!c) return "no existe el canal " + nombre;
    c.estado = {};
    metas.forEach((m) => { c.estado[m.id] = [m]; });
    c.syncs.forEach((f) => f());
    return "ok";
  };

  window.sb = {
    auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: YO }, access_token: "t" } } }),
            signOut: () => Promise.resolve({}) },
    from: (t) => constructor(t, tablaDe(t)),
    rpc: (n) => constructor(n, n === "mis_clases" ? CLASES : []),
    channel: ${JSON.stringify(!!cfg.sinCanales)} ? undefined : (n) => canalFalso(n),
    removeChannel: () => {},
  };
})();
`;
}

let fallos = 0;
function igual(nombre, hallado, esperado) {
  const a = typeof hallado === "object" ? JSON.stringify(hallado) : String(hallado);
  const b = typeof esperado === "object" ? JSON.stringify(esperado) : String(esperado);
  if (a !== b) { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos += 1; }
  else console.log("  ✓ " + nombre + ": " + a);
}

async function abrir(browser, cfg) {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  /* Como la pone el generador en sesion.html: se reescribe la línea de la
     página liviana en vez de abrir la clase entera con el doble. */
  if (cfg.soloAnunciar) {
    await ctx.route("**" + PAGINA, async (r) => {
      const resp = await r.fetch();
      const cuerpo = (await resp.text()).replace('js/burbuja-en-linea.js"', 'js/burbuja-en-linea.js" data-solo-anunciar');
      r.fulfill({ response: resp, body: cuerpo });
    });
  }
  await ctx.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await ctx.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await ctx.route("**/js/supabase-client.js", (r) =>
    r.fulfill({ status: 200, contentType: "application/javascript", body: clienteFalso(cfg) }));
  const page = await ctx.newPage();
  await page.goto(BASE + PAGINA, { waitUntil: "networkidle" });
  // La burbuja se monta sola; se espera a que exista o a que se decida no pintarla.
  await page.waitForTimeout(1200);
  return { page, ctx };
}

/* Lo que se VE de la burbuja, leído de la pantalla y no de ninguna variable. */
const LEER = () => {
  const b = document.getElementById("burbuja-boton");
  const panel = document.getElementById("burbuja-panel");
  return {
    hayBurbuja: !!document.getElementById("burbuja-en-linea"),
    botonVisible: !!b && b.checkVisibility(),
    etiqueta: b ? b.innerText.replace(/\s+/g, " ").trim() : null,
    panelVisible: !!panel && panel.checkVisibility(),
    titulo: panel ? (panel.querySelector("#burbuja-titulo") || {}).textContent : null,
    filas: Array.from(document.querySelectorAll("#burbuja-cuerpo [data-alumno]"))
      .map((f) => ({ id: f.dataset.alumno, texto: f.innerText.replace(/\s+/g, " ").trim() })),
    hayCampo: !!document.querySelector("#burbuja-en-linea input, #burbuja-en-linea textarea, #burbuja-en-linea form"),
  };
};

/* Ni una consulta al chat: la burbuja ya no lo tiene. */
const CONSULTAS_CHAT = () => window.__consultas.filter((c) => c.tabla === "class_chat_messages").length;

async function pruebaProfesor(browser) {
  console.log("\n=== La burbuja de quien da clase ===");
  const r = await abrir(browser, {
    yo: "u-profe", perfiles: [PROFE, ANA, SOFIA],
    chat: [],
  });
  const p = r.page;

  igual("la burbuja se monta", (await p.evaluate(LEER)).hayBurbuja, "true");
  igual("sin nadie conectado dice cero",
    (await p.evaluate(LEER)).etiqueta, "🟢 0 alumnos en línea");

  /* Se anuncian dos alumnos suyos Y UN INTRUSO que no lo es. El intruso manda
     el nombre que quiere: es lo que puede hacer cualquiera con sesión, porque
     un canal de presencia no pasa por la RLS. */
  igual("se siembra la presencia en el canal del profesor",
    await p.evaluate(() => window.__sembrar("academia-en-linea:u-profe", [
      { id: "u-ana", nombre: "Ana Rojas", pagina: "Mates", desde: new Date().toISOString() },
      { id: "u-sofia", nombre: "NOMBRE FALSO DEL CANAL", pagina: "4×4", desde: new Date().toISOString() },
      { id: "u-intruso", nombre: "Soy tu alumno", pagina: "Informes", desde: new Date().toISOString() },
    ])), "ok");
  await p.waitForTimeout(400);

  igual("cuenta SOLO a los alumnos que la base reconoce",
    (await p.evaluate(LEER)).etiqueta, "🟢 2 alumnos en línea");
  igual("los nombres se piden acotados con .in, nunca la tabla entera",
    await p.evaluate(() => {
      const c = window.__consultas.filter((x) => x.tabla === "profiles" && x.in);
      return c.length ? c[c.length - 1].in.vals.slice().sort().join(",") : "(sin .in)";
    }), "u-ana,u-intruso,u-sofia");

  // Se abre el panel.
  await p.click("#burbuja-boton");
  await p.waitForTimeout(300);
  let v = await p.evaluate(LEER);
  igual("el panel se ve", v.panelVisible, "true");
  igual("el intruso NO se pinta", v.filas.map((f) => f.id).sort().join(","), "u-ana,u-sofia");
  igual("el nombre que se pinta es el de la BASE, no el del canal",
    v.filas.some((f) => f.texto.indexOf("NOMBRE FALSO") >= 0) ? "salió el del canal" : "el de la base",
    "el de la base");
  igual("el nombre ajeno no se ejecuta",
    await p.evaluate(() => window.__xss === undefined ? "no se ejecutó" : "SE EJECUTÓ"), "no se ejecutó");
  igual("…y se sigue viendo, literal",
    v.filas.some((f) => f.texto.indexOf('Sofía <img src=x onerror="window.__xss=1"> "Muñoz"') >= 0), "true");
  igual("dice en qué página anda cada uno",
    v.filas.filter((f) => /Mates|4×4/.test(f.texto)).length, "2");

  igual("no hay ningún campo para escribir", v.hayCampo, "false");
  igual("las filas no son botones (no abren nada)",
    await p.evaluate(() => document.querySelectorAll("#burbuja-cuerpo button").length), "0");
  igual("no se consulta el chat", await p.evaluate(CONSULTAS_CHAT), "0");

  // Escape cierra y devuelve el foco al botón.
  await p.keyboard.press("Escape");
  await p.waitForTimeout(200);
  igual("Escape cierra el panel", (await p.evaluate(LEER)).panelVisible, "false");
  igual("…y el foco vuelve al botón",
    await p.evaluate(() => document.activeElement && document.activeElement.id), "burbuja-boton");

  await r.ctx.close();
}

async function pruebaAdmin(browser) {
  console.log("\n=== Quien administra ve a los alumnos de todos ===");
  const r = await abrir(browser, {
    yo: "u-admin", perfiles: [ADMIN, PROFE, OTRA_PROFE, ANA, SOFIA], chat: [],
  });
  const p = r.page;
  igual("escucha su canal y el de cada profesor",
    await p.evaluate(() => Object.keys(window.__canales).sort().join(",")),
    "academia-en-linea:u-admin,academia-en-linea:u-profe,academia-en-linea:u-profe2");

  const ahora = new Date().toISOString();
  await p.evaluate((t) => window.__sembrar("academia-en-linea:u-profe", [
    { id: "u-ana", nombre: "Ana", pagina: "Clase en vivo", desde: t }]), ahora);
  await p.waitForTimeout(300);
  /* El error que tenía: cada sync vaciaba la lista y dejaba solo los del
     último canal que habló. Ana tiene que seguir cuando habla el otro. */
  await p.evaluate((t) => window.__sembrar("academia-en-linea:u-profe2", [
    { id: "u-sofia", nombre: "Sofía", pagina: "Mates", desde: t },
    { id: "u-ana", nombre: "Ana", pagina: "Mates", desde: "2000-01-01T00:00:00Z" }]), ahora);
  await p.waitForTimeout(400);
  igual("junta a los alumnos de los dos profesores, sin repetir a nadie",
    (await p.evaluate(LEER)).etiqueta, "🟢 2 alumnos en línea");
  await p.click("#burbuja-boton");
  await p.waitForTimeout(300);
  igual("de quien sale en dos canales, se pinta el anuncio más reciente",
    (await p.evaluate(LEER)).filas.filter((f) => f.id === "u-ana").map((f) => /Clase en vivo/.test(f.texto)).join(), "true");
  await r.ctx.close();
}

async function pruebaEnClase(browser) {
  console.log("\n=== En la clase en vivo (data-solo-anunciar) ===");
  let r = await abrir(browser, {
    soloAnunciar: true, yo: "u-ana", perfiles: [ANA, PROFE], chat: [],
    clases: [{ profesor_id: "u-profe", profesor: "Karina Rojas", es_principal: true, clase_abierta: true }],
  });
  const canal = "academia-en-linea:u-profe";
  igual("al alumno no se le pinta nada", (await r.page.evaluate(LEER)).hayBurbuja, "false");
  igual("se anuncia a su profesor como «Clase en vivo»",
    await r.page.evaluate((c) => (window.__canales[c].tracks[0] || {}).pagina, canal), "Clase en vivo");
  /* Mirar y escuchar la clase es estar: ni la pestaña de fondo lo saca. */
  await r.page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { get: () => "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await r.page.waitForTimeout(400);
  igual("con la pestaña de fondo sigue anunciado",
    await r.page.evaluate((c) => window.__canales[c].untracks, canal), "0");
  await r.ctx.close();

  r = await abrir(browser, { soloAnunciar: true, yo: "u-profe", perfiles: [PROFE, ANA], chat: [] });
  igual("a quien da clase tampoco (ya tiene su lista)",
    [(await r.page.evaluate(LEER)).hayBurbuja, await r.page.evaluate(() => Object.keys(window.__canales).length)].join("|"),
    "false|0");
  await r.ctx.close();
}

async function pruebaAlumna(browser) {
  console.log("\n=== La burbuja de la alumna ===");
  const DOS_PROFES = [
    { profesor_id: "u-profe", profesor: "Karina Rojas", es_principal: true, clase_abierta: false },
    { profesor_id: "u-profe2", profesor: "Laura Mena", es_principal: false, clase_abierta: false },
  ];

  let r = await abrir(browser, { yo: "u-ana", perfiles: [ANA, PROFE, OTRA_PROFE], clases: DOS_PROFES, chat: [] });
  let v = await r.page.evaluate(LEER);
  igual("a la alumna no se le pinta nada", [v.hayBurbuja, v.botonVisible].join("|"), "false|false");

  /* El error fácil: anunciarse solo al profesor principal. Al segundo la
     burbuja le diría "0 alumnos en línea" para siempre y no fallaría nada. */
  igual("se anuncia a SUS DOS profesores",
    await r.page.evaluate(() => Object.keys(window.__canales)
      .filter((n) => n.indexOf("academia-en-linea:") === 0).sort().join(",")),
    "academia-en-linea:u-profe,academia-en-linea:u-profe2");
  igual("y en los dos manda su página, no su correo",
    await r.page.evaluate(() => {
      const t = (window.__canales["academia-en-linea:u-profe2"].tracks || [])[0] || {};
      return [t.id, !!t.pagina, t.email === undefined].join("|");
    }), "u-ana|true|true");
  igual("no se consulta el chat", await r.page.evaluate(CONSULTAS_CHAT), "0");
  await r.ctx.close();

  // 3. Un alumno sin ningún profesor no tiene a quién anunciarse.
  r = await abrir(browser, { yo: "u-ana", perfiles: [ANA], clases: [], chat: [] });
  igual("sin profesores no se monta nada", (await r.page.evaluate(LEER)).hayBurbuja, "false");
  await r.ctx.close();
}

async function pruebaInactividad(browser) {
  console.log("\n=== \"Conectado\" quiere decir lo mismo que en el resto del sitio ===");
  const r = await abrir(browser, {
    yo: "u-ana", perfiles: [ANA, PROFE], chat: [],
    clases: [{ profesor_id: "u-profe", profesor: "Karina Rojas", es_principal: true, clase_abierta: false }],
  });
  const canal = "academia-en-linea:u-profe";
  igual("con la pestaña visible se anuncia",
    await r.page.evaluate((c) => window.__canales[c].tracks.length > 0, canal), "true");

  /* Con la pestaña de fondo se deja de anunciar, igual que
     js/tiempo-plataforma.js deja de tocar su fila: si no, el profesor vería
     "conectado" a quien dejó la página abierta y se fue. */
  await r.page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { get: () => "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await r.page.waitForTimeout(400);
  igual("con la pestaña de fondo se deja de anunciar",
    await r.page.evaluate((c) => window.__canales[c].untracks > 0, canal), "true");
  await r.ctx.close();
}

/* Sin navegador: que la línea esté donde tiene que estar y no donde no. */
function pruebaPaginas() {
  console.log("\n=== Dónde va y dónde no ===");
  const cab = fs.readFileSync(path.join(RAIZ, "herramientas/academia-cabecera.py"), "utf8");
  const lista = (cab.match(/^PAGINAS = \[([\s\S]*?)\]/m) || [])[1] || "";
  const paginas = (lista.match(/"([^"]+\.html)"/g) || []).map((s) => s.slice(1, -1));
  const sin = (((cab.match(/^SIN_BURBUJA = \{([^}]*)\}/m) || [])[1] || "").match(/"([^"]+)"/g) || [])
    .map((s) => s.slice(1, -1));
  const solo = (((cab.match(/^SOLO_ANUNCIA = \{([^}]*)\}/m) || [])[1] || "").match(/"([^"]+)"/g) || [])
    .map((s) => s.slice(1, -1));

  igual("la lista de páginas de la Academia no está vacía", paginas.length > 40, "true");
  /* Las tres que van sin burbuja, escritas acá para que quitársela a una
     cuarta sea una decisión y no un descuido: sesion.html ya tiene su propio
     chat con la lista de conectados, examen.html no puede permitirse un panel
     que se despliega solo, y tienda.html tenía el botón de pedido JUSTO
     DEBAJO de ella — la burbuja flota fija en esa esquina y no dejaba
     comprar. */
  /* Y arbitro.html, el panel de una cuenta de árbitro: no tiene a quién
     anunciarse (ver «Las cuentas de árbitro» en docs/decisiones/permisos-y-roles.md).
     Ni seminario.html, que abre gente de afuera con esa misma cuenta (ver
     «Los seminarios de arbitraje»). */
  igual("las cinco exceptuadas están escritas", sin.slice().sort().join(","), "arbitro.html,examen.html,seminario.html,sesion.html,tienda.html");

  igual("sesion.html la lleva solo para anunciar", solo.join(","), "sesion.html");

  const malas = [], sinScript = [];
  for (const p of paginas) {
    const s = fs.readFileSync(path.join(RAIZ, p), "utf8");
    const m = s.match(/<!-- burbuja: inicio -->([\s\S]*?)<!-- burbuja: fin -->/);
    const soloAnuncia = solo.indexOf(p) >= 0;
    if (sin.indexOf(p) >= 0 && !soloAnuncia) { if (m) malas.push(p); continue; }
    if (!m) { sinScript.push(p); continue; }
    if (soloAnuncia !== /data-solo-anunciar/.test(m[1])) malas.push(p + " (data-solo-anunciar mal puesto)");
    // La ruta relativa tiene que llegar de verdad al archivo: un 404 no avisa.
    const src = (m[1].match(/src="([^"]+)"/) || [])[1] || "";
    const destino = path.resolve(path.dirname(path.join(RAIZ, p)), src);
    if (!fs.existsSync(destino)) malas.push(p + " (la ruta " + src + " no llega al archivo)");
  }
  igual("todas las páginas de la Academia la llevan", sinScript.join(", ") || "(todas)", "(todas)");
  igual("ninguna la lleva donde no debe y ninguna ruta es un 404", malas.join(", ") || "(ninguna)", "(ninguna)");
}

/* La burbuja se agrega a 56 páginas que ya funcionaban. Si revienta, no solo
   no aparece: deja un TypeError en la consola de páginas que no tienen nada
   que ver con ella — y ahí es donde se esconden los errores de verdad. Pasó:
   los dobles de media docena de verificadores no tienen canales de presencia,
   y `verificar-notas.js` empezó a fallar por «sin errores en la consola». */
async function pruebaNoEnsucia(browser) {
  console.log("\n=== Un cliente recortado no la hace reventar ===");
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const errores = [];
  await ctx.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await ctx.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await ctx.route("**/js/supabase-client.js", (r) => r.fulfill({
    status: 200, contentType: "application/javascript",
    body: clienteFalso({ yo: "u-profe", perfiles: [PROFE], chat: [], sinCanales: true }),
  }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errores.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errores.push(m.text()); });
  await page.goto(BASE + PAGINA, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);

  igual("sin canales de presencia no se monta", (await page.evaluate(LEER)).hayBurbuja, "false");
  igual("…y no deja ni un error en la consola",
    errores.filter((e) => /burbuja|sb\.|is not a function/i.test(e)).join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

(async () => {
  pruebaPaginas();
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    await pruebaProfesor(browser);
    await pruebaAdmin(browser);
    await pruebaEnClase(browser);
    await pruebaAlumna(browser);
    await pruebaInactividad(browser);
    await pruebaNoEnsucia(browser);
  } finally { await browser.close(); }
  console.log(fallos ? `\n❌ ${fallos} comprobaciones fallaron.` : "\n✅ La burbuja hace lo que promete.");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
