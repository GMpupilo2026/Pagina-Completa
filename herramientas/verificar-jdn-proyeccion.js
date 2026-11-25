/* Comprueba en el navegador jdn-proyeccion.html (la proyección JDN por
   comité), con un doble de Supabase y datos inventados de jdn_inscripciones
   y de «Ajedrez estudiantil» (data/ajedrez-estudiantil*.json):

   - sin licencia se ve el candado y no se piden los inscritos;
   - con licencia se ve la tabla general: un comité mío (San José, con ⭐)
     primero, después Alajuela; U-12/U-16/U-20, registrados, en trámite y no
     convocados contados bien, y el cuerpo técnico no cuenta como atleta;
   - «activos 2026» solo cuenta a quien se le encontró un torneo con ese año
     en los datos de Ajedrez estudiantil, y dice «n de m» sobre quienes se
     pudo buscar, no sobre el total;
   - la ficha de un comité lista a sus atletas con su cédula, su fecha de
     nacimiento, su categoría, el estado del trámite escrito (no solo el
     color) y el enlace a su historial si se encontró a alguien;
   - «Elo Nacional» cuenta, por comité y en la ficha de cada atleta, a quien
     se encuentra por el nombre completo (no por palabra suelta) entre los
     menores de 20 años activos de elo_nacional_activos, con su club;
   - «Jugadores 2025–2027» (jdn_trayectoria): por defecto solo oficiales y
     posibles de 2027 (a quien ya no le da la edad no), ordenados por Elo
     nacional; la categoría de 2027 sale de la edad que cumple en 2027 (y
     dice si un oficial sube una), el filtro por equipo mira los tres años,
     «Cambian de comité» y la búsqueda por cédula, y Lichess enlaza.

   Ver «Proyección JDN por comité» en docs/decisiones/juegos-y-torneos.md.

   Uso:  node herramientas/verificar-jdn-proyeccion.js   (con el sitio en el 8777) */
"use strict";
const { chromium } = require("./lib/playwright-con-sesion");

const BASE = process.env.BASE_URL || "http://localhost:8777";
let fallos = 0;
function igual(nombre, hallado, esperado) {
    const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
    if (a !== b) { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos++; }
    else console.log("  ✓ " + nombre);
}

const FILAS = [];
function fila(comite, tipo, nombre, categoria, estado, identificacion, nacimiento) {
    FILAS.push({ comite, tipo, nombre, categoria, estado, identificacion: identificacion || null, nacimiento: nacimiento || null });
}
fila("San José", "Atleta", "Mora Vargas, Ana", "U-12 INDIVIDUAL", "REGISTRADO", "900000011", "2013-12-02");
fila("San José", "Atleta", "Solis Rojas, Juan", "U-16 POR EQUIPOS", "PASE CANTONAL", "900000012", "2011-01-06");
fila("San José", "Atleta", "Quesada Mena, Eva", "U-20 INDIVIDUAL", "NO CONVOCATORIA", "900000013", "2008-08-25");
fila("San José", "Entrenador", "Perez Soto, Carlos", "CUERPO TÉCNICO", "REGISTRADO", "900000014", "2000-10-21");
fila("Alajuela", "Atleta", "Rojas Arias, Luis", "U-12 POR EQUIPOS", "APROBADO ICODER", "900000015", "2013-04-19");
fila("Alajuela", "Atleta", "Brenes Soto, Laura", "U-16 INDIVIDUAL", "DEBEN CORREGIR LO SOLICITADO", "900000016", "2014-11-22");

// Ana y Laura están en el Elo Nacional (con su club de hoy); Juan y Eva no
// se encuentran (ninguno de los dos está en ELO, a propósito: Juan SÍ se
// encuentra en Ajedrez estudiantil pero NO en el Elo Nacional, para probar
// que son dos cruces independientes).
const ELO = [
    { nombre: "Mora Vargas, Ana", club: "San José", edad: 12 },
    { nombre: "Brenes Soto, Laura", club: "Alajuela", edad: 15 },
];

// Jugadores 2025–2027. Lía: oficial con Escazú en U-20 aunque por edad
// (cumple 15) le toca U-16, y antes jugó con Desamparados (cambia de comité).
// Leo: posible, cumple 13 en 2027 (U-16, puede subir a U-20). Ana: ya no le
// da la edad (cumple 22). Mía: oficial con San José, sin historial ni Elo.
const TRAY = [
    { identificacion: "900000001", nombre: "Lía Prueba Uno", nacimiento: "2012-02-29", comite_2025: "Desamparados", categorias_2025: ["U-16 INDIVIDUAL"], comite_2026: "Desamparados", categorias_2026: ["U-16 INDIVIDUAL"], comite_2027: "Escazú", categoria_2027: "U-20 INDIVIDUAL", estado_2027: "ADVERTENCIA ATLETA DE OTRO CCDR", fide_id: "9000001", titulo: null, elo_nacional: 1503, fide_estandar: 1539, fide_rapido: 1515, fide_blitz: null, elo_lista: "noviembre de 2026", lichess: "lia_prueba", chesscom: null },
    { identificacion: "900000002", nombre: "Leo Prueba Dos", nacimiento: "2014-08-27", comite_2025: null, categorias_2025: [], comite_2026: "San José", categorias_2026: ["U-12 POR EQUIPOS"], comite_2027: null, categoria_2027: null, estado_2027: null, fide_id: "9000002", titulo: "WCM", elo_nacional: 1700, fide_estandar: 1600, fide_rapido: null, fide_blitz: null, elo_lista: "noviembre de 2026", lichess: null, chesscom: "leo_prueba" },
    { identificacion: "900000003", nombre: "Ana Prueba Tres", nacimiento: "2005-01-14", comite_2025: "Cartago", categorias_2025: ["U-20 POR EQUIPOS"], comite_2026: null, categorias_2026: [], comite_2027: null, categoria_2027: null, estado_2027: null, fide_id: null, titulo: null, elo_nacional: 1900, fide_estandar: null, fide_rapido: null, fide_blitz: null, elo_lista: null, lichess: null, chesscom: null },
    { identificacion: "900000004", nombre: "Mía Prueba Cuatro", nacimiento: "2009-10-19", comite_2025: null, categorias_2025: [], comite_2026: null, categorias_2026: [], comite_2027: "San José", categoria_2027: "U-20 POR EQUIPOS", estado_2027: "REGISTRADO", fide_id: null, titulo: null, elo_nacional: null, fide_estandar: null, fide_rapido: null, fide_blitz: null, elo_lista: null, lichess: null, chesscom: null },
];

const T = (clave, anio) => [clave, anio, "Regional", "C", "JDE de prueba " + anio, anio + "-05-01", "", "", 10, 5, "Individual", "Clásico"];
const TORNEOS = {
    actualizado: "2026-10-08",
    columnas: ["clave", "anio", "etapa", "categoria", "nombre", "inicio", "lugar", "region", "jugadores", "rondas", "modalidad", "ritmo"],
    torneos: [T(201, 2026), T(202, 2024)],
};
const JUGADORES = {
    actualizado: "2026-10-08",
    jugadores: [["Mora Vargas, Ana", "mora vargas ana"], ["Solis Rojas, Juan", "solis rojas juan"], ["Brenes Soto, Laura", "brenes soto laura"]],
    instituciones: [],
    columnas_participaciones: ["clave", "jugador", "institucion", "puesto", "puntos", "elo"],
    // Ana jugó en 2026 (activa); Juan solo en 2024 (se le encuentra, pero no activo); a Eva no se le encuentra.
    participaciones: [[201, 0, null, 1, 4, null], [202, 1, null, 2, 3, null], [201, 2, null, 1, 5, null]],
    columnas_equipos: ["clave", "institucion", "puesto", "puntos"],
    equipos: [],
};

function doble(tieneLicencia) {
    return `
window.SUPABASE_URL = "https://falso.supabase.co";
window.SUPABASE_ANON_KEY = "anon-falsa";
(function () {
  const FILAS = ${JSON.stringify(FILAS)};
  const ELO = ${JSON.stringify(ELO)};
  const TRAY = ${JSON.stringify(TRAY)};
  const LICENCIA = ${tieneLicencia ? "true" : "false"};
  window.__pedidos = [];
  function respuesta(data, error) { return Promise.resolve({ data, error: error || null }); }
  function consulta(tabla) {
    const q = { _tabla: tabla, _desde: 0, _hasta: 999 };
    ["select", "eq", "order", "in", "update", "insert", "single", "maybeSingle", "limit"].forEach((m) => { q[m] = () => q; });
    q.range = (a, b) => { q._desde = a; q._hasta = b; return q; };
    q.then = (ok, mal) => {
      let data = [];
      if (tabla === "jdn_inscripciones") {
        window.__pedidos.push("jdn_inscripciones " + q._desde);
        data = LICENCIA ? FILAS.slice(q._desde, Math.min(q._hasta + 1, q._desde + 1000)) : [];
      }
      if (tabla === "elo_nacional_activos") {
        window.__pedidos.push("elo_nacional_activos " + q._desde);
        data = LICENCIA ? ELO.slice(q._desde, Math.min(q._hasta + 1, q._desde + 1000)) : [];
      }
      if (tabla === "jdn_trayectoria") {
        window.__pedidos.push("jdn_trayectoria " + q._desde);
        data = LICENCIA ? TRAY.slice(q._desde, Math.min(q._hasta + 1, q._desde + 1000)) : [];
      }
      return Promise.resolve({ data, error: null }).then(ok, mal);
    };
    return q;
  }
  window.sb = {
    auth: {
      getSession: () => respuesta({ session: { user: { id: "yo" }, access_token: "x" } }),
      getUser: () => respuesta({ user: { id: "yo" } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      mfa: { getAuthenticatorAssuranceLevel: () => respuesta({ currentLevel: "aal1", nextLevel: "aal1" }), listFactors: () => respuesta({ all: [], totp: [] }) },
    },
    rpc: (nombre, args) => {
      window.__pedidos.push(nombre);
      if (nombre === "tengo_herramienta") return respuesta(LICENCIA && args.p_herramienta === "jdn-proyeccion");
      return respuesta(null);
    },
    from: (t) => consulta(t),
    functions: { invoke: () => respuesta(null) },
    channel: () => ({ on() { return this; }, subscribe() { return this; }, unsubscribe() {} }),
    removeChannel: () => {},
  };
  window.supabase = { createClient: () => window.sb };
})();`;
}

async function abrir(browser, ruta, tieneLicencia) {
    const ctx = await browser.newContext({ serviceWorkers: "block" });
    await ctx.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: doble(tieneLicencia) }));
    await ctx.route("**/js/vendor/supabase.js", (r) => r.fulfill({ contentType: "application/javascript", body: "" }));
    await ctx.route("**/data/ajedrez-estudiantil.json*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(TORNEOS) }));
    await ctx.route("**/data/ajedrez-estudiantil-jugadores.json*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(JUGADORES) }));
    await ctx.route(/supabase\.co|sentry|googletagmanager/, (r) => r.abort());
    const p = await ctx.newPage();
    p.on("pageerror", (e) => { console.log("  ✗ error en la página: " + e.message); fallos++; });
    await p.goto(BASE + "/" + ruta, { waitUntil: "load" });
    return { ctx, p };
}
const visible = (p, sel) => p.$eval(sel, (e) => e.checkVisibility());
const filasTabla = (p) => p.$$eval("#tabla-comites tbody tr", (trs) => trs.map((t) => [...t.cells].map((c) => c.textContent.trim())));

(async () => {
    const browser = await chromium.launch();

    console.log("\n=== Sin licencia ===");
    let { ctx, p } = await abrir(browser, "jdn-proyeccion.html", false);
    await p.waitForFunction(() => !document.getElementById("loading").checkVisibility());
    igual("se ve el candado y no la página", [await visible(p, "#denegado"), await visible(p, "#app")], [true, false]);
    igual("no pide los inscritos ni la trayectoria", await p.evaluate(() => window.__pedidos.filter((x) => x.startsWith("jdn_")).length), 0);
    await ctx.close();

    console.log("\n=== Con licencia: la tabla general ===");
    ({ ctx, p } = await abrir(browser, "jdn-proyeccion.html", true));
    await p.waitForFunction(() => document.getElementById("app").checkVisibility());
    const m = await filasTabla(p);
    igual("San José (el mío) va primero, con ⭐, después Alajuela",
        m.map((f) => f[0]), ["⭐ San José", "Alajuela"]);
    igual("San José: U-12 1, U-16 1, U-20 1, total 3, registrados 1, en trámite 1, no convocados 1",
        m[0].slice(1, 8), ["1", "1", "1", "3", "1", "1", "1"]);
    igual("el cuerpo técnico (Carlos) no suma como atleta de San José", m[0][4], "3");
    igual("Alajuela: U-12 1, U-16 1, U-20 0, total 2, registrados 0, en trámite 2, no convocados 0",
        m[1].slice(1, 8), ["1", "1", "0", "2", "0", "2", "0"]);
    igual("San José: activos 2026 es «1 de 2» (Ana activa, Juan encontrado pero no activo, Eva sin dato no cuenta)",
        m[0][8], "1 de 2");
    igual("Alajuela: activos 2026 es «1 de 1» (Laura activa, Luis sin dato no cuenta)", m[1][8], "1 de 1");
    igual("San José: Elo Nacional es 1 (solo Ana; Juan y Eva no están en ELO aunque Juan sí esté en Ajedrez estudiantil)", m[0][9], "1");
    igual("Alajuela: Elo Nacional es 1 (Laura)", m[1][9], "1");

    console.log("\n=== La ficha de un comité ===");
    await p.click("#tabla-comites button:text-is('⭐ San José')");
    await p.waitForFunction(() => document.getElementById("ficha").checkVisibility());
    igual("abre la ficha de San José y esconde la tabla general", [await visible(p, "#ficha"), await visible(p, "#general")], [true, false]);
    igual("el enlace lleva el comité", await p.evaluate(() => location.hash), "#san-jose");
    const filaAna = await p.$eval("#ficha tbody tr:has-text('Mora Vargas')", (t) => [...t.cells].map((c) => c.textContent.trim()));
    igual("a Ana se le ve la cédula, la fecha de nacimiento (DD/MM/AAAA), el estado escrito y el enlace de activa en 2026",
        [filaAna[1], filaAna[2], filaAna[4], /Sí, ver historial/.test(filaAna[5])], ["900000011", "02/12/2013", "✅ Registrado", true]);
    igual("a Ana se le ve su club y edad del Elo Nacional", filaAna[6], "San José · 12 años");
    const filaEva = await p.$eval("#ficha tbody tr:has-text('Quesada Mena')", (t) => [...t.cells].map((c) => c.textContent.trim()));
    igual("a Eva (sin dato en Ajedrez estudiantil) le dice «Sin dato», no que no esté activa",
        [filaEva[4], filaEva[5]], ["⬛ No convocado", "Sin dato"]);
    const filaJuan = await p.$eval("#ficha tbody tr:has-text('Solis Rojas')", (t) => [...t.cells].map((c) => c.textContent.trim()));
    igual("a Juan (encontrado en Ajedrez estudiantil pero no en el Elo Nacional) el Elo Nacional le dice «No encontrado»",
        filaJuan[6], "No encontrado");
    await ctx.close();

    console.log("\n=== Jugadores 2025–2027 ===");
    ({ ctx, p } = await abrir(browser, "jdn-proyeccion.html", true));
    await p.waitForFunction(() => document.getElementById("app").checkVisibility());
    const tr = () => p.$$eval("#tabla-trayectoria tbody tr", (trs) => trs.map((t) => [...t.cells].map((c) => c.textContent.trim())));
    const filtrar = async (id, v) => { await p.selectOption("#" + id, v); };
    let t = await tr();
    igual("por defecto: oficiales y posibles, por Elo nacional (Leo 1700, Lía 1503, Mía sin Elo); Ana (cumple 22) no sale",
        t.map((f) => f[0].replace(/\d.*$/, "").trim()), ["Leo Prueba Dos", "Lía Prueba Uno", "Mía Prueba Cuatro"]);
    igual("la cuenta lo dice escrito", await p.textContent("#tr-cuenta"), "3 jugadores: 2 oficiales 2027 y 1 posible.");
    const fLía = t.find((f) => f[0].startsWith("Lía")), fLeo = t.find((f) => f[0].startsWith("Leo"));
    igual("Lía: oficial U-20 aunque le toca U-16 (sube una), con su comité de cada año y que cambia",
        [/U-20 INDIVIDUAL \(le toca U-16, sube una\)/.test(fLía[1]), /cumple 15 años en 2027/.test(fLía[1]), fLía[2].startsWith("Desamparados"), /^Escazú/.test(fLía[4]), /Advertencia: atleta de otro comité/.test(fLía[4]), /Cambia de comité/.test(fLía[4])],
        [true, true, true, true, true, true]);
    igual("Leo: posible, U-16 por edad (puede subir a U-20), no jugó 2025, FIDE con título y Chess.com",
        [/^U-16 · puede subir a U-20/.test(fLeo[1]), fLeo[2], /Posible, sin inscribir/.test(fLeo[4]), fLeo[5], fLeo[6], fLeo[8]],
        [true, "No jugó", true, "1700", "WCM 1600 · — · —", "leo_prueba"]);
    igual("el usuario de Lichess enlaza a su perfil",
        await p.$eval("#tabla-trayectoria a[href*='lichess']", (a) => a.getAttribute("href")), "https://lichess.org/@/lia_prueba");
    await filtrar("tr-equipo", "Desamparados");
    igual("filtro por equipo: Desamparados trae a Lía (jugó ahí en 2025 y 2026, aunque en 2027 va con Escazú)",
        (await tr()).map((f) => f[0].startsWith("Lía")), [true]);
    await filtrar("tr-equipo", "San José");
    igual("filtro por equipo: San José trae a Leo (2026) y a Mía (2027)", (await tr()).length, 2);
    await filtrar("tr-equipo", "");
    await filtrar("tr-situacion", "cambia");
    igual("«Cambian de comité» solo trae a Lía", (await tr()).map((f) => f[0].startsWith("Lía")), [true]);
    await filtrar("tr-situacion", "todos");
    igual("«Todos» también trae a Ana, que ya no le da la edad", (await tr()).some((f) => f[0].startsWith("Ana") && /Ya no le da la edad/.test(f[1])), true);
    await filtrar("tr-situacion", "");
    await filtrar("tr-categoria", "U-16");
    igual("categoría U-16 de 2027: solo Leo (Lía va inscrita en U-20)", (await tr()).map((f) => f[0].startsWith("Leo")), [true]);
    await filtrar("tr-categoria", "");
    await p.fill("#tr-buscar", "900000004");
    igual("la búsqueda por cédula encuentra a Mía", (await tr()).map((f) => f[0].startsWith("Mía")), [true]);
    await ctx.close();

    await browser.close();
    console.log(fallos ? `\n✗ ${fallos} comprobación(es) fallaron.` : "\n✓ Todo bien.");
    process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
