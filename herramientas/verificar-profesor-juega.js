/* Comprueba, en un navegador de verdad y con un Supabase de mentira, que el
   profesor pueda SENTARSE a jugar y no solo repartir rivales:

   1. juegos.html — el formulario de "Asignar rivales" lo incluye a él, pero al
      final y en su propio grupo, para no cambiar el caso de todos los días
      (una partida entre dos alumnos, que tiene que seguir saliendo preseleccionada).
   2. juegos.html — la partida propia del profesor le aparece arriba, igual que
      al alumno; y en la lista de competir.html su botón dice "Jugar", no "Ver"
      (al alumno esa lista le llega sin Terminar ni Eliminar).
   3. juegos.html — el alumno no pierde nada de lo que tenía.
   3b. competir.html — retar a quien está en línea es de toda la Academia.
   4. torneos.html y torneo.html — el botón de inscribirse aparece también para
      quien organiza. Antes se le escondía, y esa era toda la razón por la que
      un profesor no podía jugar su propio torneo.

   Lo que hace cumplir la BASE (que la política deje crear esa partida) no se
   prueba acá: eso se comprobó impersonando roles en SQL, caso por caso. Esto es
   lo otro — que la página mande lo correcto y muestre lo correcto.

   Uso:  python3 -m http.server 8777    (desde la raíz del sitio)
         node herramientas/verificar-profesor-juega.js                        */
const { chromium } = require("./lib/playwright-con-sesion");

const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || "http://localhost:8777";

const PROFE = { id: "u-profe", role: "profesor", is_admin: false, full_name: "Karina Rojas", email: "karina@x.cr" };
const ANA   = { id: "u-ana",   role: "alumno",   is_admin: false, full_name: "Ana Rojas",    email: "ana@x.cr" };
const BRUNO = { id: "u-bruno", role: "alumno",   is_admin: false, full_name: "Bruno Mena",   email: "bruno@x.cr" };
const CARLA = { id: "u-carla", role: "alumno",   is_admin: false, full_name: "Carla Soto",   email: "carla@x.cr" };

/* Una partida en curso del PROFESOR contra Ana, y otra entre dos alumnos: así
   se ve que el botón cambia de nombre solo en la suya. */
const PARTIDA_MIA   = { id: "r-mia",   variant: "estandar", white_id: "u-profe", black_id: "u-ana",   status: "playing", created_at: "2026-09-16T10:00:00Z", result: null, initial_seconds: 600, increment_seconds: 0 };
const PARTIDA_AJENA = { id: "r-ajena", variant: "estandar", white_id: "u-bruno", black_id: "u-carla", status: "playing", created_at: "2026-09-16T09:00:00Z", result: null, initial_seconds: 600, increment_seconds: 0 };

const TORNEO = {
  id: "t-1", name: "Copa de setiembre", format: "swiss", variant: "estandar", status: "registration",
  created_by: "u-profe", initial_seconds: 600, increment_seconds: 0, total_rounds: null, current_round: 0,
  winner_ids: null, created_at: "2026-09-10T00:00:00Z",
};

function clienteFalso(datos, usuarioId) {
  return `
window.__inserts = [];
(function () {
  const DATOS = ${JSON.stringify(datos)};

  /* Un constructor que de verdad FILTRA. Sin esto no se puede probar nada de
     esta página: pide profiles tres veces seguidas con filtros distintos —mi
     perfil, mis alumnos, los nombres de unos ids— y un doble que devuelva
     siempre la tabla entera haría pasar la prueba con la página rota. */
  function constructor(tabla, filas) {
    let filas2 = (filas || []).slice(), unica = false, resultado = null;
    const cmp = (a, b) => String(a) === String(b);
    const b = {
      select() { return b; },
      eq(col, val) { filas2 = filas2.filter((r) => cmp(r[col], val)); return b; },
      neq(col, val) { filas2 = filas2.filter((r) => !cmp(r[col], val)); return b; },
      in(col, vals) { filas2 = filas2.filter((r) => (vals || []).some((v) => cmp(r[col], v))); return b; },
      is() { return b; },
      not() { return b; },
      or(expr) {
        const partes = String(expr).split(",").map((p) => p.split("."));
        filas2 = filas2.filter((r) => partes.some(([col, op, val]) =>
          op === "eq" && col.indexOf("->") === -1 && cmp(r[col], val)));
        return b;
      },
      order(col, opts) {
        const asc = !opts || opts.ascending !== false;
        filas2.sort((x, y) => (String(x[col]) < String(y[col]) ? -1 : 1) * (asc ? 1 : -1));
        return b;
      },
      limit(n) { filas2 = filas2.slice(0, n); return b; },
      range() { return b; },
      insert(fila) { window.__inserts.push({ tabla: tabla, fila: fila }); resultado = fila; return b; },
      update(fila) { window.__inserts.push({ tabla: tabla, update: fila }); resultado = fila; return b; },
      delete() { window.__inserts.push({ tabla: tabla, borra: true }); resultado = null; return b; },
      maybeSingle() { unica = true; return b; },
      single() { unica = true; return b; },
      then(res, rej) {
        let d = resultado !== null ? resultado : filas2;
        if (Array.isArray(d) && unica) d = d.length ? d[0] : null;
        return Promise.resolve({ data: d, error: null }).then(res, rej);
      },
    };
    return b;
  }

  window.sb = {
    auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: ${JSON.stringify(usuarioId)} }, access_token: "t" } } }), signOut: () => Promise.resolve({}) },
    from: (t) => constructor(t, DATOS.tablas[t] !== undefined ? DATOS.tablas[t] : []),
    /* nombres_de_jugadores() se resuelve DESDE la tabla de perfiles, filtrando por los
       ids que le pasan: es lo que hace la función de verdad. Devolviendo
       siempre la tabla entera, esta prueba daría por buena una página que le
       pone a la partida el nombre de quien no era. Y el correo nunca sale
       entero: esa función solo devuelve el nombre. */
    rpc: (n, args) => {
      if (n === "nombres_de_jugadores") {
        const pedidos = (args && args.p_ids) || [];
        return constructor(n, (DATOS.tablas.profiles || [])
          .filter((p) => pedidos.indexOf(p.id) >= 0)
          .map((p) => ({ id: p.id, nombre: p.full_name || String(p.email || "").split("@")[0] })));
      }
      // Una función que devuelve un objeto (no una lista), tal cual.
      if (DATOS.rpc[n] && !Array.isArray(DATOS.rpc[n])) return Promise.resolve({ data: DATOS.rpc[n], error: null });
      return constructor(n, DATOS.rpc[n] !== undefined ? DATOS.rpc[n] : []);
    },
    /* Las fotos de perfil (js/foto-perfil.js): la «dirección firmada» es un
       PNG de 1×1 que el navegador sí abre. */
    storage: { from: () => ({ createSignedUrls: (rutas) => Promise.resolve({ data: rutas.map((r) => ({ path: r, error: null,
      signedUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==#" + r })), error: null }) }) },
    /* El canal de presencia de mentira ANUNCIA a quien le siembren y dispara
       el sync, que es lo único que pinta la lista de "en línea ahora". Con un
       presenceState siempre vacío —como estaba— la lista salía vacía y esta
       prueba habría dado por buena cualquier regla de filtrado, incluida una
       que no deja retar a nadie: las dos se ven igual, "no hay nadie". */
    channel: (nombre) => {
      const c = {
        _sync: null,
        on(tipo, opts, cb) { if (tipo === "presence" && opts && opts.event === "sync") c._sync = cb; return c; },
        subscribe(cb) {
          Promise.resolve().then(() => {
            if (cb) cb("SUBSCRIBED");
            if (c._sync) c._sync();
          });
          return c;
        },
        track() { return Promise.resolve(); },
        presenceState() {
          const estado = {};
          (DATOS._enLinea || []).forEach((p) => { estado[p.id] = [p]; });
          return estado;
        },
      };
      window.__canales = (window.__canales || []).concat([nombre]);
      return c;
    },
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

async function pagina(browser, ruta, script) {
  const ctx = await browser.newContext();
  // Los de afuera se cortan: el cliente de Supabase se reemplaza por el doble
  // (abajo) y chess.js no lo usa ninguna de las tres páginas —los motores de
  // cartas y de 4 jugadores son archivos del sitio—. Cortarlos de verdad, en
  // vez de dejarlos fallar, es lo que permite exigir CERO errores de consola.
  await ctx.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
  await ctx.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await ctx.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await ctx.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: script }));
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errores.push("console: " + m.text()); });
  await page.goto(BASE + ruta, { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  return { page, ctx, errores };
}

const DATOS_JUEGOS = (alumnos, partidas) => ({
  rpc: { mis_clases: [] },
  tablas: {
    profiles: [PROFE, ANA, BRUNO, CARLA],
    game_rooms: partidas,
    fourplayer_games: [],
    desafios: [],
  },
  _alumnos: alumnos,
});

async function pruebaFormulario(browser) {
  console.log("\n=== juegos.html · el profesor entra en el formulario ===");
  const { page, ctx, errores } = await pagina(browser, "/juegos.html",
    clienteFalso(DATOS_JUEGOS(3, [PARTIDA_MIA, PARTIDA_AJENA]), "u-profe"));

  const opciones = await page.evaluate(() => {
    const sel = document.getElementById("white-select");
    return Array.from(sel.querySelectorAll("optgroup")).map((g) => ({
      grupo: g.label,
      items: Array.from(g.querySelectorAll("option")).map((o) => o.textContent),
    }));
  });
  igual("los alumnos van primero", opciones[0] && opciones[0].grupo, "Mis alumnos");
  igual("y el profesor al final, aparte", opciones[1] && opciones[1].grupo, "Yo");
  igual("con su nombre", opciones[1] && opciones[1].items.join(""), "Karina Rojas");

  // Lo que NO debe cambiar: la preselección de siempre.
  const pre = await page.evaluate(() => [
    document.getElementById("white-select").value,
    document.getElementById("black-select").value,
  ]);
  igual("blancas siguen arrancando en el primer alumno", pre[0], "u-ana");
  igual("negras en el segundo", pre[1], "u-bruno");

  // Armar la partida poniéndose él de blancas.
  await page.selectOption("#white-select", "u-profe");
  await page.selectOption("#black-select", "u-ana");
  await page.click("#create-room-form button[type=submit]");
  await page.waitForFunction(() => window.__inserts.some((i) => i.tabla === "game_rooms"), { timeout: 10000 });
  const fila = await page.evaluate(() => window.__inserts.filter((i) => i.tabla === "game_rooms").pop().fila);
  igual("manda al profesor como blancas", fila.white_id, "u-profe");
  igual("y al alumno como negras", fila.black_id, "u-ana");
  igual("firmada por él", fila.created_by, "u-profe");

  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

async function pruebaUnSoloAlumno(browser) {
  console.log("\n=== juegos.html · con un solo alumno, el rival soy yo ===");
  const datos = DATOS_JUEGOS(1, []);
  datos.tablas.profiles = [PROFE, ANA];
  const { page, ctx } = await pagina(browser, "/juegos.html", clienteFalso(datos, "u-profe"));
  const pre = await page.evaluate(() => [
    document.getElementById("white-select").value,
    document.getElementById("black-select").value,
  ]);
  igual("blancas: el único alumno", pre[0], "u-ana");
  igual("negras: el profesor (antes quedaban las dos en el mismo alumno)", pre[1], "u-profe");
  await ctx.close();
}

async function pruebaPartidaPropia(browser) {
  console.log("\n=== juegos.html · su partida la tiene a mano ===");
  const { page, ctx } = await pagina(browser, "/juegos.html",
    clienteFalso(DATOS_JUEGOS(3, [PARTIDA_MIA, PARTIDA_AJENA]), "u-profe"));

  const arriba = await page.evaluate(() => {
    const caja = document.getElementById("my-active-games");
    return { visible: !caja.closest(".hidden"), texto: caja.textContent.trim(), tarjetas: caja.querySelectorAll("a").length };
  });
  igual("el bloque de sus partidas se ve", arriba.visible, "true");
  igual("con una sola tarjeta (la suya, no la de los alumnos)", arriba.tarjetas, 1);
  igual("y dice contra quién", /Contra Ana Rojas/.test(arriba.texto), "true");
  igual("Juegos ya no trae la lista de partidas: se mudó a Competir",
    String(!!(await page.$("#ongoing-list")) || !!(await page.$("#en-linea-caja"))), "false");
  await ctx.close();

  /* «Partidas en curso» vive en competir.html desde que Competir tiene su
     propia tarjeta en el panel. */
  console.log("\n=== competir.html · en la lista, su partida dice Jugar ===");
  const c = await pagina(browser, "/competir.html",
    clienteFalso(DATOS_JUEGOS(3, [PARTIDA_MIA, PARTIDA_AJENA]), "u-profe"));
  const botones = await c.page.evaluate(() => {
    const filas = Array.from(document.querySelectorAll("#ongoing-list > div"));
    return filas.map((f) => ({ quienes: f.querySelector("h3").textContent, boton: f.querySelector("a").textContent }));
  });
  const mia = botones.find((b) => b.quienes.indexOf("Karina") !== -1);
  const ajena = botones.find((b) => b.quienes.indexOf("Karina") === -1);
  igual("en su partida el botón dice Jugar", mia && mia.boton, "♟️ Jugar");
  igual("en la de los alumnos sigue diciendo Ver", ajena && ajena.boton, "👀 Ver");
  igual("Competir lleva a Torneos", String(!!(await c.page.$("a[href='torneos.html']"))), "true");
  igual("y a TV en vivo", String(!!(await c.page.$("a[href='tv.html']"))), "true");
  igual("y a quien los arma se lo dice así", await c.page.textContent("#torneos-desc"), "Arma torneos para tus alumnos, con sus rondas y su tabla.");
  igual("y quien arma las partidas las puede terminar", String(await c.page.$$eval("#ongoing-list button", (bs) => bs.some((b) => b.textContent === "Terminar"))), "true");
  igual("sin errores en consola", c.errores.join(" | ") || "ninguno", "ninguno");
  await c.ctx.close();

  /* Al alumno la misma lista le llega sin Terminar ni Eliminar: no arma
     partidas, y la base tampoco lo dejaría. */
  const a = await pagina(browser, "/competir.html",
    clienteFalso(DATOS_JUEGOS(3, [PARTIDA_MIA]), "u-ana"));
  const alumno = await a.page.evaluate(() => ({
    filas: document.querySelectorAll("#ongoing-list > div").length,
    botones: Array.from(document.querySelectorAll("#ongoing-list button, #finished-list button")).map((b) => b.textContent),
  }));
  igual("el alumno ve su partida en la lista", alumno.filas, 1);
  igual("y a él Torneos le habla de los de su profesor", /arma tu profesor/.test(await a.page.textContent("#torneos-desc")), "true");
  igual("sin botones de Terminar ni Eliminar", alumno.botones.join(",") || "ninguno", "ninguno");
  igual("sin errores en consola", a.errores.join(" | ") || "ninguno", "ninguno");
  await a.ctx.close();
}

/* La partida terminada que no cuadró al revisarla (partidas_revision, que
   escribe la Edge Function partida-fin): su profe la ve marcada, con el
   motivo, y la da por revisada. Quién lee esa tabla lo decide la RLS (se
   comprobó impersonando roles en SQL); acá, que la página lo muestre bien y
   que al alumno ni siquiera se lo pida. */
async function pruebaRevision(browser) {
  console.log("\n=== competir.html · la partida que no cuadró, para revisar ===");
  const terminada = Object.assign({}, PARTIDA_AJENA, { id: "r-rara", status: "finished", result: "white" });
  const limpia = Object.assign({}, PARTIDA_AJENA, { id: "r-limpia", status: "finished", result: "draw", created_at: "2026-09-16T08:00:00Z" });
  const datos = DATOS_JUEGOS(3, [terminada, limpia]);
  // El nombre de la jugada lo escribe el navegador de un alumno: va como texto.
  datos.tablas.partidas_revision = [{ room_id: "r-rara", motivo: "jugada_ilegal", jugada: 11, detalle: "<b>Qxh7</b>", revisada_en: null }];
  const p = await pagina(browser, "/competir.html", clienteFalso(datos, "u-profe"));
  const tarjetas = await p.page.evaluate(() => Array.from(document.querySelectorAll("#finished-list > div")).map((f) => ({
    texto: f.textContent, negrita: !!f.querySelector("b"), boton: Array.from(f.querySelectorAll("button")).some((b) => b.textContent === "Ya la revisé"),
  })));
  const rara = tarjetas.find((t) => /Para revisar/.test(t.texto));
  igual("la partida que no cuadró dice por qué",
    rara && /Para revisar: Una jugada ilegal \(la número 11 de la lista: <b>Qxh7<\/b>\)\./.test(rara.texto), "true");
  igual("lo que escribió el alumno no se vuelve HTML", rara && rara.negrita, false);
  igual("trae «Ya la revisé»", rara && rara.boton, true);
  igual("la que cuadró, nada", tarjetas.filter((t) => /Para revisar/.test(t.texto)).length, 1);
  const visible = await p.page.$eval("#finished-list p.text-red-700", (e) => e.checkVisibility());
  igual("el aviso se ve: la lista de terminadas se abre sola", visible, true);
  igual("y el título lo dice", (await p.page.textContent("#para-revisar")).trim(), "· 1 para revisar");
  await p.page.evaluate(() => {
    window.__rpcs = [];
    const original = window.sb.rpc;
    window.sb.rpc = (n, a) => { window.__rpcs.push([n, a]); return original(n, a); };
  });
  await p.page.click("#finished-list button:has-text('Ya la revisé')");
  await p.page.waitForFunction(() => window.__rpcs.some((r) => r[0] === "marcar_partida_revisada"));
  igual("«Ya la revisé» le avisa a la base cuál", JSON.stringify(await p.page.evaluate(() => window.__rpcs.find((r) => r[0] === "marcar_partida_revisada")[1])), JSON.stringify({ p_room_id: "r-rara" }));
  igual("sin errores en consola", p.errores.join(" | ") || "ninguno", "ninguno");
  await p.ctx.close();

  const a = await pagina(browser, "/competir.html", clienteFalso(datos, "u-ana"));
  igual("al alumno no se le muestra (ni se le pide)", await a.page.evaluate(() => /Para revisar/.test(document.getElementById("finished-list").textContent)), false);
  igual("ni en el título", (await a.page.textContent("#para-revisar")).trim(), "");
  igual("sin errores en consola", a.errores.join(" | ") || "ninguno", "ninguno");
  await a.ctx.close();
}

/* Cómo andan las partidas en línea: lo que midieron las pantallas, solo para
   quien administra (mediciones_de_partidas() se lo niega a los demás en la
   base; acá, que la página lo pinte bien y que al profe ni se lo pida). */
async function pruebaMediciones(browser) {
  console.log("\n=== competir.html · cómo andan las partidas, para administración ===");
  const ADMIN = Object.assign({}, PROFE, { id: "u-admin", is_admin: true, full_name: "Ana Admin" });
  const datos = DATOS_JUEGOS(3, []);
  datos.tablas.profiles = datos.tablas.profiles.concat([ADMIN]);
  datos.rpc.mediciones_de_partidas = { dias: 30, partidas: 12, pantallas: 24, jugadas: 480, mediana_ms: 180, p95_ms: 1400, peor_ms: 6200, por_canal_rapido: 87, recortes: 2, recortes_en_jugadas: 2, recorte_mayor_s: 1.4 };
  const a = await pagina(browser, "/competir.html", clienteFalso(datos, "u-admin"));
  await a.page.waitForFunction(() => document.getElementById("mediciones-lista").children.length > 0, null, { timeout: 5000 }).catch(() => {});
  const texto = await a.page.evaluate(() => { const d = document.getElementById("mediciones"); d.open = true; return d.checkVisibility() ? d.textContent : ""; });
  igual("a quien administra le aparece, con lo medido escrito",
    /12 partidas medidas/.test(texto) && /180 ms/.test(texto) && /1,4 s/.test(texto) && /87 %/.test(texto) && /recortó 2 relojes/.test(texto) && /el mayor, 1,4 s/.test(texto), true);
  igual("sin errores en consola", a.errores.join(" | ") || "ninguno", "ninguno");
  await a.ctx.close();

  const p = await pagina(browser, "/competir.html", clienteFalso(datos, "u-profe"));
  await p.page.waitForTimeout(500);
  igual("al profe no se le muestra", await p.page.evaluate(() => document.getElementById("mediciones").checkVisibility()), false);
  await p.ctx.close();
}

async function pruebaAlumnoIntacto(browser) {
  console.log("\n=== juegos.html · al alumno no se le movió nada ===");
  const { page, ctx, errores } = await pagina(browser, "/juegos.html",
    clienteFalso(DATOS_JUEGOS(3, [PARTIDA_MIA]), "u-ana"));
  const v = await page.evaluate(() => ({
    partidas: document.getElementById("my-active-games").textContent.trim(),
    modalidades: document.querySelectorAll("#variant-grid > div").length,
    formulario: !!document.getElementById("teacher-view") && !document.getElementById("teacher-view").classList.contains("hidden"),
  }));
  igual("ve su partida contra el profesor", /Contra Karina Rojas/.test(v.partidas), "true");
  igual("y el catálogo de modalidades", v.modalidades > 5, "true");
  igual("sin el formulario del profesor", v.formulario, "false");
  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

async function pruebaAlumnoSinPartidas(browser) {
  console.log("\n=== juegos.html · el aviso de 'espera a que te asignen' es solo del alumno ===");
  for (const [quien, esperado] of [["u-ana", "true"], ["u-profe", "false"]]) {
    const { page, ctx } = await pagina(browser, "/juegos.html", clienteFalso(DATOS_JUEGOS(3, []), quien));
    const hay = await page.evaluate(() => /Espera a que tu profesor/.test(document.getElementById("my-active-games").textContent));
    igual((quien === "u-ana" ? "al alumno" : "al profesor") + " se le dice", String(hay), esperado);
    await ctx.close();
  }
}

/* Retarse es lo único que comparte toda la Academia. Antes había que
   compartir profesor, y eso dejaba la lista vacía casi siempre — que se lee
   igual que "no hay nadie conectado", así que el filtro de más no daba ningún
   error, solo dejaba al alumno sin con quién jugar.

   Bruno es alumno de otra clase (su profesor no es el de Ana) y Ana tiene que
   poder retarlo. Lo que se mide es la LISTA PINTADA, con su botón, no una
   variable de la página. */
async function pruebaEnLineaAbierto(browser) {
  console.log("\n=== competir.html · retar es de toda la Academia ===");
  const datos = DATOS_JUEGOS(3, []);
  datos._enLinea = [
    { id: "u-ana",   nombre: "Ana Rojas",  is_admin: false, role: "alumno" },
    { id: "u-bruno", nombre: "Bruno Mena", is_admin: false, role: "alumno" },
    { id: "u-profe", nombre: "Karina Rojas", is_admin: false, role: "profesor" },
  ];
  const { page, ctx, errores } = await pagina(browser, "/competir.html", clienteFalso(datos, "u-ana"));
  await page.waitForFunction(() => document.querySelectorAll("#en-linea-lista [data-retar]").length > 0, { timeout: 10000 });
  const v = await page.evaluate(() => ({
    quienes: Array.from(document.querySelectorAll("#en-linea-lista [data-retar]")).map((b) => b.dataset.retar),
    texto: document.getElementById("en-linea-lista").textContent,
    cuenta: document.getElementById("en-linea-cuenta").textContent,
  }));
  igual("un alumno de OTRA clase sale en la lista, con su botón de retar",
    v.quienes.sort(), ["u-bruno", "u-profe"]);
  igual("y sale con su nombre", /Bruno Mena/.test(v.texto), "true");
  igual("uno mismo no se puede retar", v.quienes.indexOf("u-ana"), "-1");
  igual("y la cuenta dice cuántos hay", v.cuenta, "2 personas");

  /* El reto se manda de verdad: es lo que la base tiene que aceptar ahora. */
  await page.click("#en-linea-lista [data-retar='u-bruno']");
  await page.waitForFunction(() => window.__inserts.some((i) => i.tabla === "desafios"), { timeout: 10000 });
  const fila = await page.evaluate(() => window.__inserts.filter((i) => i.tabla === "desafios").pop().fila);
  igual("el reto sale a nombre de quien lo manda", fila.de_id, "u-ana");
  igual("y va dirigido al de la otra clase", fila.para_id, "u-bruno");
  /* Después de retar: el foco se queda en el botón (antes el botón quedaba
     `disabled`, soltaba el foco al <body> y no se oía nada), el botón dice que
     espera y la región viva dice que el reto salió. */
  await page.waitForFunction(() => /Reto enviado/.test((document.getElementById("reto-anuncio") || {}).textContent || ""), { timeout: 3000 }).catch(() => {});
  const tras = await page.evaluate(() => {
    const b = document.querySelector("#en-linea-lista [data-retar='u-bruno']");
    const viva = document.getElementById("reto-anuncio");
    return {
      foco: document.activeElement === b,
      nombre: b && b.getAttribute("aria-label"),
      anuncio: viva && viva.getAttribute("role") === "status" ? viva.textContent : "",
    };
  });
  igual("después de retar, el foco sigue en el botón", String(tras.foco), "true");
  igual("y el botón dice a quién espera", tras.nombre, "Esperando a que Bruno Mena acepte");
  igual("y el reto se anuncia", tras.anuncio, "Reto enviado a Bruno Mena. Te avisamos cuando conteste.");
  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

/* Con la lista vacía se ofrece jugar contra Oscar. bot.html no se le ofrece a
   la cuenta ciega (se esconde: no está adaptado), así que a ella la frase la
   manda al Tablero, que sí se juega escribiendo. */
async function pruebaListaVaciaCiega(browser) {
  console.log("\n=== competir.html · la lista vacía, con la cuenta ciega ===");
  const datos = DATOS_JUEGOS(3, []);
  datos._enLinea = [{ id: "u-ana", nombre: "Ana Rojas", is_admin: false, role: "alumno" }];
  const enlace = async (ciega) => {
    // La marca la pone js/vision-cuenta.js con lo que diga la base.
    const d = JSON.parse(JSON.stringify(datos));
    d.tablas.vision_personas = ciega ? [{ persona_id: "u-ana", vision: "ciego" }] : [];
    const { page, ctx } = await pagina(browser, "/competir.html", clienteFalso(d, "u-ana"));
    await page.waitForFunction((c) => document.documentElement.classList.contains("modo-ciego") === c, ciega, { timeout: 10000 }).catch(() => {});
    await page.waitForFunction(() => /no hay nadie/.test(document.getElementById("en-linea-lista").textContent), { timeout: 10000 });
    const a = await page.evaluate(() => { const x = document.querySelector("#en-linea-lista a"); return x ? x.getAttribute("href") + " · " + x.textContent : ""; });
    await ctx.close();
    return a;
  };
  igual("sin la marca, la lista vacía ofrece el bot", await enlace(false), "bot.html · el bot de Oscar");
  igual("con la cuenta ciega, ofrece jugar contra Oscar en el Tablero", await enlace(true), "tablero.html · jugar contra Oscar en el Tablero");
}

async function pruebaTorneos(browser) {
  console.log("\n=== torneos.html · quien organiza también se inscribe ===");
  const datos = { rpc: {}, tablas: { profiles: [PROFE, ANA, BRUNO, CARLA], tournaments: [TORNEO], tournament_registrations: [] } };
  const { page, ctx, errores } = await pagina(browser, "/torneos.html", clienteFalso(datos, "u-profe"));
  const botones = await page.evaluate(() =>
    Array.from(document.querySelectorAll("#tournament-list button")).map((b) => b.textContent));
  igual("el profesor ve el botón de inscribirse", botones.join(","), "Inscribirme");

  await page.click("#tournament-list button");
  await page.waitForFunction(() => window.__inserts.some((i) => i.tabla === "tournament_registrations"), { timeout: 10000 });
  const fila = await page.evaluate(() => window.__inserts.filter((i) => i.tabla === "tournament_registrations").pop().fila);
  igual("y se inscribe a sí mismo", fila.player_id, "u-profe");
  igual("en ese torneo", fila.tournament_id, "t-1");
  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

async function pruebaTorneo(browser) {
  console.log("\n=== torneo.html · el botón ya no se le esconde al dueño ===");
  const datos = {
    rpc: {},
    tablas: {
      profiles: [PROFE, ANA, BRUNO, CARLA], tournaments: [TORNEO],
      tournament_registrations: [{ tournament_id: "t-1", player_id: "u-ana", registered_at: "2026-09-11T00:00:00Z" }],
      tournament_rounds: [], tournament_pairings: [],
    },
  };
  const { page, ctx, errores } = await pagina(browser, "/torneo.html?id=t-1", clienteFalso(datos, "u-profe"));
  const btn = await page.evaluate(() => {
    const b = document.getElementById("self-register-btn");
    return { escondido: b.classList.contains("hidden"), texto: b.textContent };
  });
  igual("el dueño ve el botón", btn.escondido, "false");
  igual("y dice Inscribirme", btn.texto, "Inscribirme");
  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

/* La tabla de posiciones de un torneo lleva la foto de perfil de cada uno
   (js/foto-perfil.js), o su inicial. Ver «La foto de perfil» en
   docs/decisiones/permisos-y-roles.md. */
async function pruebaFotosEnPosiciones(browser) {
  console.log("\n=== torneo.html · la foto en la tabla de posiciones ===");
  const datos = {
    rpc: {},
    tablas: {
      profiles: [PROFE, { ...ANA, foto_path: "u-ana/foto-aaaaaaaaaaaaaaaa.jpg" }, BRUNO, CARLA],
      tournaments: [{ ...TORNEO, status: "in_progress", total_rounds: 3 }],
      tournament_registrations: [
        { tournament_id: "t-1", player_id: "u-ana", registered_at: "2026-09-11T00:00:00Z" },
        { tournament_id: "t-1", player_id: "u-bruno", registered_at: "2026-09-11T00:00:01Z" },
      ],
      tournament_rounds: [], tournament_pairings: [],
    },
  };
  const { page, ctx, errores } = await pagina(browser, "/torneo.html?id=t-1", clienteFalso(datos, "u-profe"));
  await page.waitForFunction(() => document.querySelector("#standings-list img"), null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(150);
  const filas = await page.evaluate(() => [...document.querySelectorAll("#standings-list li")].map((li) => {
    const img = li.querySelector("img");
    const caja = li.querySelector("[data-foto-de]");
    return {
      texto: li.textContent.replace(/\s+/g, " ").trim(),
      foto: !!(img && img.checkVisibility() && img.naturalWidth > 0),
      inicial: caja && !img ? getComputedStyle(caja, "::before").content : null,
    };
  }));
  igual("se ve la tabla de posiciones", await page.evaluate(() => document.getElementById("standings-section").checkVisibility()), "true");
  igual("Ana con su foto, Bruno (sin foto) con su inicial",
    filas.map((f) => [f.texto.indexOf("Ana") >= 0 ? "Ana" : "Bruno", f.foto, f.inicial]).sort(),
    [["Ana", true, null], ["Bruno", false, '"B"']]);
  igual("la inicial no se cuela en el texto de la fila",
    filas.every((f) => /^\d+\. /.test(f.texto)), "true");
  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

/* «Tu Elo de Ajedrez Integral» y el ranking por modalidad, en Competir. Quién
   entra al ranking lo decide la base (elo_ranking(), la gente de mis
   academias); acá, que la página pida la modalidad que toca, pinte los nombres
   como texto y diga con palabras cuál fila es la propia. */
async function pruebaElo(browser) {
  console.log("\n=== competir.html · tu Elo y el ranking por modalidad ===");
  const datos = DATOS_JUEGOS(3, []);
  datos.tablas.elo_juego = [
    { player_id: "u-ana", variant: "estandar", elo: 1251.6, partidas: 3, mejor: 1260 },
    { player_id: "u-ana", variant: "cartas", elo: 1190, partidas: 25, mejor: 1190 },
    { player_id: "u-bruno", variant: "estandar", elo: 1300, partidas: 9, mejor: 1300 },
  ];
  datos.rpc.elo_ranking = [
    { player_id: "u-bruno", nombre: "<b>Bruno</b> Mena", elo: 1300, partidas: 25, puesto: 1, soy_yo: false },
    { player_id: "u-ana", nombre: "Ana Rojas", elo: 1190, partidas: 25, puesto: 2, soy_yo: true },
  ];
  const { page, ctx, errores } = await pagina(browser, "/competir.html", clienteFalso(datos, "u-ana"));
  await page.waitForFunction(() => document.querySelectorAll("#elo-ranking-lista li").length > 0, null, { timeout: 8000 }).catch(() => {});
  const mio = await page.evaluate(() => Array.from(document.querySelectorAll("#mi-elo-lista li")).map((li) => li.textContent));
  igual("«Tu Elo»: solo lo propio, de la más jugada a la menos",
    mio, ["Ajedrez de Cartas: 1190 · 25 partidas", "Ajedrez Estándar: 1252 · 3 partidas · tu mejor: 1260 · todavía se está acomodando"]);
  igual("el ranking se ve", await page.evaluate(() => document.getElementById("elo-ranking").checkVisibility()), true);
  igual("arranca en la modalidad que más jugó", await page.inputValue("#elo-ranking-modalidad"), "cartas");
  igual("ofrece las once modalidades de a dos", await page.evaluate(() => document.getElementById("elo-ranking-modalidad").options.length), 11);
  igual("las filas: puesto, nombre y Elo, y la propia dice «(tú)»",
    await page.evaluate(() => Array.from(document.querySelectorAll("#elo-ranking-lista li")).map((li) => li.textContent)),
    ["1. <b>Bruno</b> Mena: 1300 · 25 partidas", "2. Ana Rojas (tú): 1190 · 25 partidas"]);
  igual("un nombre con etiquetas no se vuelve HTML", await page.evaluate(() => document.querySelectorAll("#elo-ranking-lista b").length), 0);
  if (process.env.CAPTURA) await page.locator("#elo-ranking").screenshot({ path: process.env.CAPTURA });
  await page.evaluate(() => {
    window.__rpcs = [];
    const original = window.sb.rpc;
    window.sb.rpc = (n, a) => { window.__rpcs.push([n, a]); return n === "elo_ranking" ? Promise.resolve({ data: [], error: null }) : original(n, a); };
  });
  await page.selectOption("#elo-ranking-modalidad", "vampiro");
  await page.waitForFunction(() => /nadie de tu academia/.test(document.getElementById("elo-ranking-estado").textContent), null, { timeout: 5000 }).catch(() => {});
  igual("al cambiar de modalidad se le pide esa a la base", JSON.stringify(await page.evaluate(() => (window.__rpcs.find((r) => r[0] === "elo_ranking") || [])[1])), JSON.stringify({ p_variant: "vampiro" }));
  igual("y una modalidad sin partidas lo dice, sin filas viejas",
    await page.evaluate(() => document.getElementById("elo-ranking-estado").textContent + "|" + document.querySelectorAll("#elo-ranking-lista li").length),
    "Todavía nadie de tu academia terminó una partida en esta modalidad.|0");
  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    await pruebaFotosEnPosiciones(browser);
    await pruebaFormulario(browser);
    await pruebaUnSoloAlumno(browser);
    await pruebaPartidaPropia(browser);
    await pruebaRevision(browser);
    await pruebaMediciones(browser);
    await pruebaElo(browser);
    await pruebaAlumnoIntacto(browser);
    await pruebaAlumnoSinPartidas(browser);
    await pruebaEnLineaAbierto(browser);
    await pruebaListaVaciaCiega(browser);
    await pruebaTorneos(browser);
    await pruebaTorneo(browser);
  } finally {
    await browser.close();
  }
  console.log(fallos ? "\n" + fallos + " fallo(s)" : "\nTodo bien.");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
