#!/usr/bin/env node
/* La partida doble: dos partidas a la vez contra la misma persona, una con
   blancas y otra con negras (doble.html, js/doble.js). Ver «Partida doble:
   dos partidas a la vez contra la misma persona» en
   docs/decisiones/juegos-y-torneos.md.

   La base (migración partida_doble), comprobada impersonando a dos alumnos en
   una transacción deshecha: el reto doble solo en estándar, las dos salas con
   los colores invertidos y apuntándose una a la otra, y `doble_de` que nadie
   más pone ni cambia.

   Aquí, en un navegador de verdad, con un Supabase de mentira (cada marco
   tiene el suyo, con los mismos datos):

   1. El marcador (PartidaDoble.marcador): 1 la ganada, ½ las tablas, nada la
      terminada sin resultado, y escrito «1½».
   2. Competir: la casilla «Partida doble» se ve solo con ajedrez estándar, el
      reto la manda (y uno de siempre no manda la columna), quien recibe el
      reto lee que es doble, aceptarlo lleva a doble.html, y la tarjeta de una
      sala doble lleva a doble.html y lo dice.
   3. doble.html, jugando: los dos tableros son estandar.html en su modo «en
      clase», el 1 el de blancas; cada uno dice su tablero en el estado y en
      la voz; se mueve en los dos (escribiendo la jugada, el camino de quien
      no ve); la jugada del rival llega y se dice con su tablero; al terminar
      las dos sale el marcador combinado y se anuncia; un aviso que no viene
      de uno de los dos marcos no cuenta.
   4. Una sala sin pareja abierta en doble.html se va a estandar.html.

   Uso:  python3 -m http.server 8777      (desde la raíz del sitio)
         npm install
         node herramientas/verificar-partida-doble.js                         */
const { chromium } = require("playwright");

const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || "http://localhost:8777";

const ANA = { id: "u-ana", full_name: "Ana Rojas", email: "ana@x.cr", role: "alumno", is_admin: false };
const BRUNO = { id: "u-bruno", full_name: "Bruno Mena", email: "bruno@x.cr", role: "alumno", is_admin: false };
const INICIAL = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const TRAS_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1";

function sala(id, blancas, negras, pareja) {
  return {
    id, variant: "estandar", white_id: blancas, black_id: negras, status: "playing", result: null,
    moves: [], fen: INICIAL, initial_seconds: 600, increment_seconds: 0,
    white_time_left: 600, black_time_left: 600, clock_updated_at: null,
    white_ready: true, black_ready: true, created_by: "u-bruno", created_at: "2026-12-05T15:00:00Z",
    updated_at: "2026-12-05T15:00:00Z", doble_de: pareja,
  };
}

/* El Supabase de mentira, para la página y para cada marco (addInitScript corre
   en todos). Filtra de verdad, un update cambia la fila guardada (la página la
   vuelve a leer), anota inserts y updates, y `__cambio()` hace de Realtime:
   cambia la fila y avisa a los canales que escuchan esa sala. */
function doble(datos, usuarioId) {
  return `
try { localStorage.setItem("oscarBlindMode_v1", "1"); localStorage.setItem("oscarMoveHelpShown_v1", "1"); } catch (e) {}
window.__inserts = []; window.__updates = []; window.__rpcs = [];
(function () {
  const DATOS = ${JSON.stringify(datos)};
  window.__datos = DATOS;
  const cmp = (a, b) => String(a) === String(b);
  function constructor(tabla, origen) {
    let filas = (origen || []).slice(), unica = false, insertado = null, cambio = null, borrar = false;
    const donde = [];
    const b = {
      select() { return b; },
      eq(c, v) { donde.push([c, v]); filas = filas.filter((r) => cmp(r[c], v)); return b; },
      neq(c, v) { filas = filas.filter((r) => !cmp(r[c], v)); return b; },
      in(c, vs) { filas = filas.filter((r) => (vs || []).some((v) => cmp(r[c], v))); return b; },
      is() { return b; }, not() { return b; }, or() { return b; }, gte() { return b; }, lte() { return b; },
      order() { return b; }, limit(n) { filas = filas.slice(0, n); return b; }, range() { return b; },
      insert(f) { insertado = f; window.__inserts.push({ tabla, fila: f }); return b; },
      upsert(f) { insertado = f; return b; },
      update(f) { cambio = f; return b; },
      delete() { borrar = true; return b; },
      maybeSingle() { unica = true; return b; }, single() { unica = true; return b; },
      then(res, rej) {
        let d;
        if (cambio !== null) {
          window.__updates.push({ tabla, campos: cambio, donde });
          filas.forEach((r) => Object.assign(r, cambio, { updated_at: new Date().toISOString() }));
          d = filas.map((r) => Object.assign({}, r));
        } else if (insertado !== null) d = Array.isArray(insertado) ? insertado : [Object.assign({ id: "nuevo-" + tabla }, insertado)];
        else if (borrar) d = [];
        else d = filas.map((r) => Object.assign({}, r));
        if (unica) d = d.length ? d[0] : null;
        return Promise.resolve({ data: d, error: null }).then(res, rej);
      },
    };
    return b;
  }
  const canales = [];
  window.__cambio = function (tabla, fila) {
    const guardada = (DATOS.tablas[tabla] || []).find((r) => cmp(r.id, fila.id));
    if (guardada) Object.assign(guardada, fila); else (DATOS.tablas[tabla] = DATOS.tablas[tabla] || []).push(fila);
    canales.forEach((c) => c.oyentes.forEach((o) => {
      if (o.tipo !== "postgres_changes" || (o.filtro && o.filtro.table && o.filtro.table !== tabla)) return;
      const f = o.filtro && o.filtro.filter;
      if (f && /^id=eq\\./.test(f) && f.slice(6) !== String(fila.id)) return;
      if (f && !/^id=eq\\./.test(f)) { const [col, val] = f.split("=eq."); if (!cmp(fila[col], val)) return; }
      o.cb({ new: Object.assign({}, guardada || fila), eventType: (o.filtro && o.filtro.event) || "UPDATE" });
    }));
  };
  window.sb = {
    auth: {
      getSession: () => Promise.resolve({ data: { session: { user: { id: ${JSON.stringify(usuarioId)} }, access_token: "t" } } }),
      getUser: () => Promise.resolve({ data: { user: { id: ${JSON.stringify(usuarioId)} } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signOut: () => Promise.resolve({}),
    },
    from: (t) => constructor(t, DATOS.tablas[t] || []),
    rpc: (n, args) => {
      window.__rpcs.push({ n, args });
      if (n === "nombres_de_jugadores") {
        const ids = (args && args.p_ids) || [];
        return constructor(n, (DATOS.tablas.profiles || []).filter((p) => ids.includes(p.id)).map((p) => ({ id: p.id, nombre: p.full_name })));
      }
      if (n === "aceptar_desafio") return Promise.resolve({ data: DATOS.aceptar || null, error: null });
      return Promise.resolve({ data: null, error: null });
    },
    channel: (nombre) => {
      const c = {
        nombre, oyentes: [],
        on(tipo, filtro, cb) { c.oyentes.push({ tipo, filtro, cb }); return c; },
        subscribe(cb) {
          if (cb) setTimeout(() => cb("SUBSCRIBED"), 0);
          // La presencia de Competir: quien esté en DATOS.presencia aparece conectado.
          setTimeout(() => c.oyentes.filter((o) => o.tipo === "presence").forEach((o) => o.cb({})), 20);
          return c;
        },
        track() { return Promise.resolve(); }, untrack() { return Promise.resolve(); },
        presenceState() { const e = {}; (DATOS.presencia || []).forEach((p) => { e[p.id] = [p]; }); return e; },
        send() { return Promise.resolve("ok"); },
        unsubscribe() { return Promise.resolve(); },
      };
      canales.push(c);
      return c;
    },
    removeChannel: () => Promise.resolve(),
    removeAllChannels: () => Promise.resolve(),
  };
})();
`;
}

let fallos = 0;
function igual(nombre, hallado, esperado) {
  const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
  if (a !== b) { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos += 1; }
  else console.log("  ✓ " + nombre + ": " + a);
}
function ok(nombre, cond, detalle) {
  if (cond) console.log("  ✓ " + nombre);
  else { console.log("  ✗ " + nombre + (detalle !== undefined ? "  →  " + JSON.stringify(detalle) : "")); fallos += 1; }
}

async function abrir(browser, url, datos, usuarioId) {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  await ctx.addInitScript(doble(datos, usuarioId));
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.goto(BASE + url);
  return { ctx, page, errores };
}

function datosDeLaDoble() {
  return {
    tablas: {
      profiles: [ANA, BRUNO],
      // La sala que abre el enlace es la de Bruno con blancas: el tablero 1
      // tiene que ser igual el de Ana con blancas.
      game_rooms: [sala("sala-b", "u-bruno", "u-ana", "sala-a"), sala("sala-a", "u-ana", "u-bruno", "sala-b")],
    },
  };
}

async function pruebaMarcador(browser) {
  console.log("\n=== 1. El marcador de las dos partidas ===");
  const { page, ctx } = await abrir(browser, "/doble.html?room=sala-b", datosDeLaDoble(), "u-ana");
  await page.waitForFunction(() => !!window.PartidaDoble, null, { timeout: 10000 });
  const r = await page.evaluate(() => {
    const P = window.PartidaDoble;
    const s = (w, b, status, result) => ({ white_id: w, black_id: b, status, result });
    return [
      P.marcador([s("a", "b", "finished", "white"), s("b", "a", "finished", "draw")], "a", "b"),
      P.marcador([s("a", "b", "finished", "black"), s("b", "a", "finished", "white")], "a", "b"),
      P.marcador([s("a", "b", "finished", null), s("b", "a", "playing", null)], "a", "b"),
      [P.formatoPuntos(1.5), P.formatoPuntos(0.5), P.formatoPuntos(0), P.formatoPuntos(2)],
      [P.puntosDichos(1.5), P.puntosDichos(0.5), P.puntosDichos(1)],
    ];
  });
  igual("ganada y tablas: 1½ – ½", r[0], { a: 1.5, b: 0.5, terminadas: 2 });
  igual("las dos para el rival: 0 – 2", r[1], { a: 0, b: 2, terminadas: 2 });
  igual("sin resultado no reparte; en juego no cuenta", r[2], { a: 0, b: 0, terminadas: 1 });
  igual("escrito", r[3], ["1½", "½", "0", "2"]);
  igual("dicho", r[4], ["1 y medio", "medio", "1"]);
  await ctx.close();
}

async function pruebaCompetir(browser) {
  console.log("\n=== 2. Retar a una partida doble desde Competir ===");
  const datos = {
    tablas: {
      profiles: [ANA, BRUNO],
      desafios: [],
      game_rooms: [
        sala("sala-a", "u-ana", "u-bruno", "sala-b"),
        Object.assign(sala("sala-b", "u-bruno", "u-ana", "sala-a"), { created_at: "2026-12-05T14:30:00Z" }),
        Object.assign(sala("sala-sola", "u-ana", "u-bruno", null), { created_at: "2026-12-05T14:00:00Z" }),
      ],
    },
    presencia: [{ id: "u-bruno", nombre: "Bruno Mena", role: "alumno" }],
    aceptar: "sala-a",
  };
  const { page, ctx, errores } = await abrir(browser, "/competir.html", datos, "u-ana");
  await page.waitForFunction(() => document.querySelectorAll("#reto-modalidad option").length > 1, null, { timeout: 15000 });
  const seVe = (sel) => page.evaluate((s) => { const el = document.querySelector(s); return !!(el && el.checkVisibility()); }, sel);
  await page.selectOption("#reto-modalidad", "estandar");
  igual("con ajedrez estándar se ofrece la partida doble", await seVe("#reto-doble"), true);
  await page.selectOption("#reto-modalidad", "cartas");
  igual("con otra modalidad, no", await seVe("#reto-doble"), false);
  await page.selectOption("#reto-modalidad", "estandar");

  await page.waitForSelector('[data-retar="u-bruno"]', { timeout: 10000 });
  await page.click('[data-retar="u-bruno"]');
  await page.waitForFunction(() => window.__inserts.some((i) => i.tabla === "desafios"), null, { timeout: 5000 });
  const comun = await page.evaluate(() => window.__inserts.filter((i) => i.tabla === "desafios").pop().fila);
  igual("un reto de siempre no manda la columna doble", "doble" in comun, false);

  // El botón vuelve a «Retar» cuando el reto se cancela por falta de respuesta; se fuerza.
  await page.evaluate(() => { const b = document.querySelector('[data-retar="u-bruno"]'); b.removeAttribute("aria-disabled"); });
  await page.check("#reto-doble");
  await page.click('[data-retar="u-bruno"]');
  await page.waitForFunction(() => window.__inserts.filter((i) => i.tabla === "desafios").length === 2, null, { timeout: 5000 });
  const reto = await page.evaluate(() => window.__inserts.filter((i) => i.tabla === "desafios").pop().fila);
  igual("el reto doble lo pide", [reto.modalidad, reto.doble, reto.para_id], ["estandar", true, "u-bruno"]);
  await page.waitForFunction(() => /partida doble/.test(document.getElementById("reto-anuncio").textContent), null, { timeout: 3000 }).catch(() => {});
  igual("y lo dice", await page.textContent("#reto-anuncio"), "Reto a partida doble enviado a Bruno Mena. Te avisamos cuando conteste.");

  // Las tarjetas de las partidas en curso.
  await page.waitForFunction(() => document.querySelectorAll("#ongoing-list a").length >= 3, null, { timeout: 8000 });
  const tarjetas = await page.evaluate(() => [...document.querySelectorAll("#ongoing-list > div")].map((d) =>
    [d.querySelector("a").getAttribute("href"), /doble/.test(d.querySelector("p").textContent)]));
  igual("las dos salas dobles llevan a doble.html y lo dicen; la sola, a estandar.html", tarjetas,
    [["doble.html?room=sala-a", true], ["doble.html?room=sala-b", true], ["estandar.html?room=sala-sola", false]]);

  // Le llega un reto doble de Bruno y lo acepta.
  await page.evaluate(() => window.__cambio("desafios", { id: "reto-1", de_id: "u-bruno", para_id: "u-ana", modalidad: "estandar",
    estado: "pendiente", initial_seconds: 300, increment_seconds: 0, doble: true }));
  await page.waitForSelector('[data-reto="reto-1"]', { timeout: 5000 });
  ok("quien recibe lee que es doble", /partida doble: dos a la vez, una con blancas y otra con negras/.test(await page.textContent('[data-reto="reto-1"]')),
    await page.textContent('[data-reto="reto-1"]'));
  await Promise.all([
    page.waitForURL(/doble\.html\?room=sala-a/, { timeout: 8000 }).catch(() => {}),
    page.click('[data-aceptar="reto-1"]'),
  ]);
  igual("aceptarlo lleva a doble.html con la sala que devolvió la base", new URL(page.url()).pathname + new URL(page.url()).search, "/doble.html?room=sala-a");
  igual("sin errores de JavaScript", errores.filter((e) => !/Navigation|Target closed/.test(e)), []);
  await ctx.close();
}

async function marco(page, n) {
  await page.waitForFunction((k) => {
    const m = document.getElementById("doble-marco-" + k);
    const w = m && m.contentWindow;
    return !!(w && w.document && w.document.getElementById("board") && w.document.querySelectorAll("#board [data-square]").length === 64
      && w.document.getElementById("status-banner").textContent);
  }, n, { timeout: 20000 });
  return page.frameLocator("#doble-marco-" + n);
}
const enMarco = (page, n, fn, arg) => page.evaluate(([k, src, a]) => {
  const w = document.getElementById("doble-marco-" + k).contentWindow;
  return w.eval("(" + src + ")")(a);
}, [n, fn.toString(), arg]);

async function pruebaDoble(browser) {
  console.log("\n=== 3. doble.html: los dos tableros, jugando ===");
  const { page, ctx, errores } = await abrir(browser, "/doble.html?room=sala-b", datosDeLaDoble(), "u-ana");
  await page.waitForFunction(() => { const a = document.getElementById("app"); return a && a.checkVisibility(); }, null, { timeout: 15000 });
  igual("el tablero 1 es el de blancas, el 2 el de negras, en su modo «en clase»",
    [await page.getAttribute("#doble-marco-1", "src"), await page.getAttribute("#doble-marco-2", "src")],
    ["estandar.html?room=sala-a&en-clase=1&tablero=1", "estandar.html?room=sala-b&en-clase=1&tablero=2"]);
  igual("cada uno dice con qué juegas", [await page.textContent("#doble-quien-1"), await page.textContent("#doble-quien-2")],
    ["Juegas con blancas contra Bruno Mena.", "Juegas con negras contra Bruno Mena."]);
  igual("los marcos tienen nombre", [await page.getAttribute("#doble-marco-1", "title"), await page.getAttribute("#doble-marco-2", "title")],
    ["Tablero 1: Juegas con blancas contra Bruno Mena.", "Tablero 2: Juegas con negras contra Bruno Mena."]);
  igual("el marcador arranca en 0 – 0", await page.textContent("#doble-marcador"), "Ana Rojas 0 – 0 Bruno Mena");

  await marco(page, 1); await marco(page, 2);
  const visto = await enMarco(page, 1, () => ({
    encabezado: !!(document.getElementById("header") && document.getElementById("header").checkVisibility()),
    estado: document.getElementById("status-banner").textContent,
  }));
  igual("adentro, sin encabezado ni migas", visto.encabezado, false);
  igual("el estado dice su tablero", visto.estado, "Tablero 1 — Es tu turno.");
  igual("y el otro también", await enMarco(page, 2, () => document.getElementById("status-banner").textContent),
    "Tablero 2 — Esperando la jugada de Bruno Mena…");
  igual("el tablero accesible lleva su número", await enMarco(page, 1, () => document.getElementById("board").getAttribute("aria-label")), "Tablero 1 de la partida doble");
  await page.waitForFunction(() => document.getElementById("doble-como-1").textContent === "Es tu turno.", null, { timeout: 5000 });
  igual("cómo va cada una, arriba", [await page.textContent("#doble-como-1"), await page.textContent("#doble-como-2")], ["Es tu turno.", "Le toca a Bruno Mena."]);

  // Ana mueve en el tablero 1 escribiendo la jugada (el camino de quien no ve).
  const t1 = page.frameLocator("#doble-marco-1");
  await t1.locator("#move-input").fill("e4");
  await t1.locator("#move-input").press("Enter");
  await page.waitForFunction(() => {
    const w = document.getElementById("doble-marco-1").contentWindow;
    return w.__updates.some((u) => u.tabla === "game_rooms" && (u.campos.moves || []).length === 1);
  }, null, { timeout: 8000 });
  const guardada = await enMarco(page, 1, () => window.__updates.filter((u) => u.tabla === "game_rooms" && u.campos.moves).pop());
  igual("la jugada se guarda en SU sala", [guardada.campos.moves, guardada.donde[0]], [["e4"], ["id", "sala-a"]]);
  await page.waitForFunction(() => document.getElementById("doble-como-1").textContent === "Le toca a Bruno Mena.", null, { timeout: 5000 }).catch(() => {});
  igual("arriba ya le toca a Bruno en el 1", await page.textContent("#doble-como-1"), "Le toca a Bruno Mena.");
  await page.waitForFunction(() => /Jugaste/.test(document.getElementById("doble-marco-1").contentDocument.getElementById("move-input-status").textContent), null, { timeout: 3000 }).catch(() => {});
  ok("la voz dice el tablero de la jugada propia", /^Tablero 1: Jugaste peón /.test(await enMarco(page, 1, () => document.getElementById("move-input-status").textContent)),
    await enMarco(page, 1, () => document.getElementById("move-input-status").textContent));

  // Bruno mueve en el tablero 2 (llega por Realtime).
  await enMarco(page, 2, (fen) => window.__cambio("game_rooms", { id: "sala-b", fen, moves: ["e4"], updated_at: new Date().toISOString() }), TRAS_E4);
  await page.waitForFunction(() => document.getElementById("doble-como-2").textContent === "Es tu turno.", null, { timeout: 8000 }).catch(() => {});
  igual("la jugada del rival llega al tablero 2", await page.textContent("#doble-como-2"), "Es tu turno.");
  await page.waitForFunction(() => /jugó/.test(document.getElementById("doble-marco-2").contentDocument.getElementById("move-input-status").textContent), null, { timeout: 3000 }).catch(() => {});
  ok("y la voz dice en qué tablero fue", /^Tablero 2: Bruno Mena jugó peón /.test(await enMarco(page, 2, () => document.getElementById("move-input-status").textContent)),
    await enMarco(page, 2, () => document.getElementById("move-input-status").textContent));

  // Ana contesta en el 2, también escribiendo.
  const t2 = page.frameLocator("#doble-marco-2");
  await t2.locator("#move-input").fill("e5");
  await t2.locator("#move-input").press("Enter");
  await page.waitForFunction(() => {
    const w = document.getElementById("doble-marco-2").contentWindow;
    return w.__updates.some((u) => u.tabla === "game_rooms" && (u.campos.moves || []).length === 2);
  }, null, { timeout: 8000 }).catch(() => {});
  const otra = await enMarco(page, 2, () => (window.__updates.filter((u) => u.tabla === "game_rooms" && u.campos.moves).pop() || {}));
  igual("se mueve en los dos: la del 2 en la sala del 2", [otra.campos && otra.campos.moves, otra.donde && otra.donde[0]], [["e4", "e5"], ["id", "sala-b"]]);

  // Un aviso que no viene de uno de los dos marcos no cuenta.
  await page.evaluate(() => window.postMessage({ fuente: "partida-doble", tablero: "1", room: "sala-a", status: "finished", result: "black" }, location.origin));
  await page.waitForTimeout(300);
  igual("un aviso de afuera no mueve el marcador", await page.textContent("#doble-marcador"), "Ana Rojas 0 – 0 Bruno Mena");

  // Terminan las dos: Ana gana con blancas el 1 y el 2 es tablas.
  await enMarco(page, 1, () => window.__cambio("game_rooms", { id: "sala-a", status: "finished", result: "white", updated_at: new Date().toISOString() }));
  await page.waitForFunction(() => /1 – 0/.test(document.getElementById("doble-marcador").textContent), null, { timeout: 8000 }).catch(() => {});
  igual("terminada una, el marcador la cuenta", [await page.textContent("#doble-marcador"), await page.textContent("#doble-marcador-nota")],
    ["Ana Rojas 1 – 0 Bruno Mena", "Terminó una de las dos; la otra sigue."]);
  await enMarco(page, 2, () => window.__cambio("game_rooms", { id: "sala-b", status: "finished", result: "draw", updated_at: new Date().toISOString() }));
  await page.waitForFunction(() => /1½ – ½/.test(document.getElementById("doble-marcador").textContent), null, { timeout: 8000 }).catch(() => {});
  igual("terminadas las dos: 1½ – ½", [await page.textContent("#doble-marcador"), await page.textContent("#doble-marcador-nota")],
    ["Ana Rojas 1½ – ½ Bruno Mena", "Terminaron las dos partidas."]);
  igual("el resultado de cada una", [await page.textContent("#doble-como-1"), await page.textContent("#doble-como-2")],
    ["Ganó Ana Rojas (blancas).", "Terminó en tablas."]);
  await page.waitForTimeout(200);
  igual("y se anuncia", await page.textContent("#doble-anuncio"), "Terminaron las dos partidas. Marcador: Ana Rojas 1 y medio, Bruno Mena medio.");

  // «Ir al tablero 2» lleva el foco adentro del tablero 2.
  await page.click("#doble-ir-2");
  igual("«Ir al tablero 2» deja el foco en ese tablero", await page.evaluate(() => {
    const m = document.getElementById("doble-marco-2");
    return document.activeElement === m && !!m.contentDocument.activeElement && !!m.contentDocument.activeElement.closest("#board");
  }), true);
  igual("sin errores de JavaScript", errores, []);
  await ctx.close();
}

async function pruebaSinPareja(browser) {
  console.log("\n=== 4. Una sala sin pareja se juega en su página ===");
  const datos = { tablas: { profiles: [ANA, BRUNO], game_rooms: [sala("sola", "u-ana", "u-bruno", null)] } };
  const { page, ctx } = await abrir(browser, "/doble.html?room=sola", datos, "u-ana");
  await page.waitForURL(/estandar\.html\?room=sola/, { timeout: 10000 }).catch(() => {});
  igual("se va a estandar.html", new URL(page.url()).pathname + new URL(page.url()).search, "/estandar.html?room=sola");
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    await pruebaMarcador(browser);
    await pruebaCompetir(browser);
    await pruebaDoble(browser);
    await pruebaSinPareja(browser);
  } catch (e) {
    console.log("  ✗ la prueba se cayó: " + (e && e.stack || e));
    fallos += 1;
  } finally {
    await browser.close();
  }
  console.log(fallos ? `\n${fallos} fallo(s).` : "\nTodo bien: la partida doble.");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
