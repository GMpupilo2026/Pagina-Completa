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
    { identificacion: "0900000004", nombre: "Mía Prueba Cuatro", nacimiento: "2009-10-19", comite_2025: null, categorias_2025: [], comite_2026: null, categorias_2026: [], comite_2027: "San José", categoria_2027: "U-20 POR EQUIPOS", estado_2027: "REGISTRADO", fide_id: null, titulo: null, elo_nacional: null, fide_estandar: null, fide_rapido: null, fide_blitz: null, elo_lista: null, lichess: null, chesscom: null },
];
// Para los posibles equipos: siete posibles de Pérez Zeledón en U-16 (cumplen
// 15 en 2027). Cinco por equipos en la rama abierta (Equipo 1 con los cuatro de
// más Elo, Equipo 2 con el quinto), una en la femenina y uno que jugó
// individual. Ema Dos tuvo pase cantonal en 2026; Eva Uno era del Equipo 1.
const pz = (n, nombre, elo, extra) => Object.assign({ identificacion: "90000010" + n, nombre, nacimiento: "2012-05-05", comite_2025: null, categorias_2025: [], comite_2026: "Pérez Zeledón", categorias_2026: ["U-16 POR EQUIPOS"], comite_2027: null, categoria_2027: null, estado_2027: null, fide_id: null, titulo: null, elo_nacional: elo, fide_estandar: null, fide_rapido: null, fide_blitz: null, elo_lista: null, lichess: null, chesscom: null, estado_2025: null, estado_2026: "REGISTRADO", rama: "abierta", equipo_2026: null }, extra || {});
TRAY.push(
    pz(1, "Eva Equipo Uno", 1800, { equipo_2026: 1 }),
    pz(2, "Ema Equipo Dos", 1650, { estado_2026: "PASE CANTONAL" }),
    pz(3, "Eli Equipo Tres", 1600),
    pz(4, "Edu Equipo Cuatro", 1550),
    pz(5, "Eri Equipo Cinco", 1500),
    pz(6, "Fe Femenina Seis", 1580, { rama: "femenina" }),
    pz(7, "Ivo Individual Siete", 1900, { categorias_2026: ["U-16 INDIVIDUAL"] }),
);

const T = (clave, anio) => [clave, anio, "Regional", "C", "JDE de prueba " + anio, anio + "-05-01", "", "", 10, 5, "Individual", "Clásico"];
const TORNEOS = {
    actualizado: "2026-10-08",
    columnas: ["clave", "anio", "etapa", "categoria", "nombre", "inicio", "lugar", "region", "jugadores", "rondas", "modalidad", "ritmo"],
    torneos: [T(201, 2026), T(202, 2024)],
};
const JUGADORES = {
    actualizado: "2026-10-08",
    // El cuarto, Leo de los jugadores 2025–2027: su historial (un torneo de 2026, 4 de 5).
    jugadores: [["Mora Vargas, Ana", "mora vargas ana"], ["Solis Rojas, Juan", "solis rojas juan"], ["Brenes Soto, Laura", "brenes soto laura"], ["Prueba Dos, Leo", "prueba dos leo"]],
    instituciones: [],
    columnas_participaciones: ["clave", "jugador", "institucion", "puesto", "puntos", "elo"],
    // Ana jugó en 2026 (activa); Juan solo en 2024 (se le encuentra, pero no activo); a Eva no se le encuentra.
    participaciones: [[201, 0, null, 1, 4, null], [202, 1, null, 2, 3, null], [201, 2, null, 1, 5, null], [201, 3, null, 2, 4, null]],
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
  // jdn_jugadores (Resultados JDN): Leo en la eliminatoria 2025 y Lía en la
  // final 2024; uno de 2019, que la página no pide, no debe salir.
  // jdn_actividad: Leo jugó dos torneos en 2026 (un suizo clásico con rivales
  // con Elo y una liga por equipos rápida, sin rivales); nadie más.
  const ACT = [
    { identificacion: "900000002", tnr: 1001, torneo: "Abierto de Prueba", tipo: "suizo", inicio: "2026-03-01", ritmo: "clásico", elo: 1700, partidas: 5, puntos: "3.5", con_elo: 5, puntos_elo: "3.5", elo_rivales: 1600 },
    { identificacion: "900000002", tnr: 1002, torneo: "Liga de Prueba", tipo: "equipos", inicio: "2026-05-10", ritmo: "rápido", elo: null, partidas: 4, puntos: "2.0", con_elo: 0, puntos_elo: "0.0", elo_rivales: null },
  ];
  const JDNJ = [
    { edicion: "2025-E", codigo: "Z2-U16-IA", tnr: 1, equipo: null, tablero: null, nombre: "Prueba Dos, Leo", elo: 1700, partidas: 7, puntos: "4.5", elo_rivales: 1600 },
    { edicion: "2024-F", codigo: "C-U16-IF", tnr: 2, equipo: null, tablero: null, nombre: "Prueba Uno, Lia", elo: 1500, partidas: 6, puntos: "3.0", elo_rivales: 1550 },
    { edicion: "2019-E", codigo: "Z2-U12-IA", tnr: 3, equipo: null, tablero: null, nombre: "Prueba Uno, Lia", elo: 1400, partidas: 7, puntos: "7.0", elo_rivales: 1400 },
  ];
  const LICENCIA = ${tieneLicencia ? "true" : "false"};
  window.__pedidos = [];
  // jdn_equipos_plan de verdad: el upsert junta por identificación y el
  // delete borra solo las filas que cumplen TODOS los eq() (en el resolver).
  window.__plan = [];
  window.__guardados = [];
  // jdn_analisis de verdad: uno ya anotado de Leo. La base pone el id y la
  // fecha (cada escritura, un minuto más tarde que la anterior).
  window.__analisis = [{ id: "a1", titulo: "Leo en la apertura", texto: "Juega 1.e4 siempre.\\nCuidado con la Siciliana.", comite: "San José", categoria: "U-16", rama: "abierta", identificacion: "900000002", creado: "2026-11-20T15:00:00Z", actualizado: "2026-11-20T15:00:00Z" }];
  let reloj = 0;
  const ahora = () => new Date(Date.UTC(2026, 10, 26, 15, ++reloj)).toISOString();
  function respuesta(data, error) { return Promise.resolve({ data, error: error || null }); }
  function consulta(tabla) {
    const q = { _tabla: tabla, _desde: 0, _hasta: 999, _filtros: [] };
    ["select", "order", "single", "maybeSingle", "limit"].forEach((m) => { q[m] = () => q; });
    q.update = (v) => { q._update = v; return q; };
    q.insert = (v) => { q._insert = v; return q; };
    q.in = (c, v) => { q._in = Object.assign(q._in || {}, { [c]: v }); return q; };
    q.eq = (c, v) => { q._filtros.push([c, v]); return q; };
    q.upsert = (filas) => { q._upsert = filas; return q; };
    q.delete = () => { q._borrar = true; return q; };
    q.range = (a, b) => { q._desde = a; q._hasta = b; return q; };
    q.then = (ok, mal) => {
      let data = [];
      if (tabla === "jdn_equipos_plan") {
        if (!LICENCIA) return Promise.resolve({ data: null, error: { message: "sin licencia" } }).then(ok, mal);
        if (q._upsert) {
          window.__guardados.push(q._upsert.length);
          for (const f of q._upsert) { window.__plan = window.__plan.filter((x) => x.identificacion !== f.identificacion); window.__plan.push(f); }
          data = null;
        } else if (q._borrar) {
          window.__plan = window.__plan.filter((x) => !q._filtros.every(([c, v]) => x[c] === v));
          data = null;
        } else data = window.__plan.slice(q._desde, q._hasta + 1);
      }
      if (tabla === "jdn_analisis") {
        if (!LICENCIA) return Promise.resolve({ data: null, error: { message: "sin licencia" } }).then(ok, mal);
        const cumple = (x) => q._filtros.every(([c, v]) => x[c] === v);
        if (q._insert) {
          const t = ahora();
          window.__analisis.push(Object.assign({ id: "a" + (window.__analisis.length + 10), texto: "", comite: null, categoria: null, rama: null, identificacion: null }, q._insert, { creado: t, actualizado: t }));
          data = null;
        } else if (q._update) {
          window.__analisis.forEach((x) => { if (cumple(x)) Object.assign(x, q._update, { actualizado: ahora() }); });
          data = null;
        } else if (q._borrar) {
          window.__analisis = window.__analisis.filter((x) => !cumple(x));
          data = null;
        } else data = window.__analisis.slice().sort((a, b) => b.actualizado.localeCompare(a.actualizado)).slice(q._desde, q._hasta + 1).map((x) => Object.assign({}, x));
      }
      if (tabla === "jdn_actualizaciones") {
        // La última puesta al día de los confirmados 2027 (jdn-2027-diario).
        data = LICENCIA ? [{ cuando: "2026-11-26T23:00:30Z", atletas: 34, nuevos: [{ nombre: "Eli Prueba Cinco", comite: "Naranjo", categoria: "U-20 INDIVIDUAL", elo: null }], cambios: [{ nombre: "Leo Prueba Dos" }], quitados: [], sin_quitar: 0, error: null }] : [];
      }
      if (tabla === "jdn_inscripciones") {
        window.__pedidos.push("jdn_inscripciones " + q._desde);
        data = LICENCIA ? FILAS.slice(q._desde, Math.min(q._hasta + 1, q._desde + 1000)) : [];
      }
      if (tabla === "elo_nacional_activos") {
        window.__pedidos.push("elo_nacional_activos " + q._desde);
        data = LICENCIA ? ELO.slice(q._desde, Math.min(q._hasta + 1, q._desde + 1000)) : [];
      }
      if (tabla === "jdn_actividad") {
        data = LICENCIA ? ACT.slice(q._desde, q._hasta + 1) : [];
      }
      if (tabla === "jdn_jugadores") {
        // Filtra de verdad por el in("edicion", …) que pide la página.
        const eds = q._in && q._in.edicion;
        data = LICENCIA ? JDNJ.filter((f) => !eds || eds.includes(f.edicion)).slice(q._desde, q._hasta + 1) : [];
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
    igual("por defecto: oficiales y posibles, por Elo nacional (Mía sin Elo al final); Ana (cumple 22) no sale",
        t.map((f) => f[0].replace(/\d.*$/, "").trim()),
        ["Ivo Individual Siete", "Eva Equipo Uno", "Leo Prueba Dos", "Ema Equipo Dos", "Eli Equipo Tres", "Fe Femenina Seis", "Edu Equipo Cuatro", "Lía Prueba Uno", "Eri Equipo Cinco", "Mía Prueba Cuatro"]);
    igual("la cuenta lo dice escrito", await p.textContent("#tr-cuenta"), "10 jugadores: 2 oficiales 2027 y 8 posibles.");
    const fEva = t.find((f) => f[0].startsWith("Eva")), fEma = t.find((f) => f[0].startsWith("Ema"));
    igual("2026 dice el equipo con que jugó (Eva, Equipo 1) y si llegó por pase cantonal (Ema)",
        [/Equipo 1/.test(fEva[3]), /Pase cantonal/.test(fEva[3]), /Pase cantonal/.test(fEma[3])], [true, false, true]);
    const fLía = t.find((f) => f[0].startsWith("Lía")), fLeo = t.find((f) => f[0].startsWith("Leo"));
    igual("Lía: oficial U-20 aunque le toca U-16 (sube una), con su comité de cada año y que cambia",
        [/U-20 INDIVIDUAL \(le toca U-16, sube una\)/.test(fLía[1]), /cumple 15 años en 2027/.test(fLía[1]), fLía[2].startsWith("Desamparados"), /^Escazú/.test(fLía[4]), /Advertencia: atleta de otro comité/.test(fLía[4]), /Cambia de comité/.test(fLía[4])],
        [true, true, true, true, true, true]);
    igual("Leo: posible, U-16 por edad (puede subir a U-20), no jugó 2025, FIDE con título y Chess.com",
        [/^U-16 · puede subir a U-20/.test(fLeo[1]), fLeo[2], /Posible, sin inscribir/.test(fLeo[4]), fLeo[5], fLeo[6], fLeo[8]],
        [true, "No jugó", true, "1700", "WCM 1600 · — · —", "leo_prueba"]);
    igual("Leo: en la tabla, debajo del nombre solo la cédula y el nacimiento (los enlaces a Resultados JDN y al historial están en su ficha)",
        await p.evaluate(() => {
            const fila = (n) => [...document.querySelectorAll("#tabla-trayectoria tbody tr")].find((t) => t.cells[0].textContent.startsWith(n));
            const c = fila("Leo").cells[0];
            return [c.querySelectorAll("a").length, /Estudiantiles/.test(c.textContent), c.textContent.replace("Leo Prueba Dos", "").trim()];
        }), [0, false, "900000002 · 27/08/2014"]);
    igual("las columnas de cada año dicen el comité, la categoría y el pase cantonal, sin las líneas de torneos de los JDN (están en la ficha)",
        await p.evaluate(() => {
            const fila = (n) => [...document.querySelectorAll("#tabla-trayectoria tbody tr")].find((t) => t.cells[0].textContent.startsWith(n));
            return [/Eliminatoria|Final/.test(fila("Leo").cells[3].textContent + fila("Lía").cells[2].textContent),
                /^San José/.test(fila("Leo").cells[3].textContent.trim())];
        }), [false, true]);
    igual("Actividad 2026 de Leo, corta: torneos, partidas, puntos, rivales con Elo y lo esperado (5 contra 1600 con 1700 esperaban 3,2; sacó 3,5), sin la lista de torneos (está en la ficha); Mía sin torneos",
        await p.evaluate(() => {
            const fila = (n) => [...document.querySelectorAll("#tabla-trayectoria tbody tr")].find((t) => t.cells[0].textContent.startsWith(n));
            const c = fila("Leo").cells[9];
            return [/2 torneos · 9 partidas · 5,5 pts \(61 %\)/.test(c.textContent), /Rivales con Elo: 1600 de media · \+0,3 sobre lo esperado/.test(c.textContent),
                c.querySelectorAll("details, a").length, fila("Mía").cells[9].textContent.trim()];
        }), [true, true, 0, "Sin torneos en 2026"]);
    // La ficha del jugador: su nombre es un botón que abre un <dialog> con
    // todos sus torneos de 2026 (js/jdn-ficha-jugador.js).
    await p.evaluate(() => [...document.querySelectorAll("#tabla-trayectoria tbody tr")].find((t) => t.cells[0].textContent.startsWith("Leo")).cells[0].querySelector("button").click());
    igual("el nombre de Leo abre su ficha: un diálogo modal, a la vista, con su nombre de título",
        await p.evaluate(() => { const d = document.getElementById("ficha-jugador"); return [!!d && d.matches(":modal"), !!d && d.checkVisibility(), document.getElementById("ficha-jugador-titulo").textContent]; }),
        [true, true, "Leo Prueba Dos"]);
    igual("la ficha trae cada torneo de 2026 en orden de fecha, con su enlace, ritmo, sistema, puntos, %, rivales, rendimiento (1600 + 400 × (2 × 0,7 − 1) = 1760) y lo esperado",
        await p.evaluate(() => {
            const d = document.getElementById("ficha-jugador");
            const tablas = d.querySelectorAll("table");
            const filas = [...tablas[1].tBodies[0].rows].map((r) => [...r.cells].map((c) => c.textContent.trim()));
            return [filas.length, filas[0], filas[1], [...tablas[1].querySelectorAll("a")].map((a) => a.getAttribute("href"))];
        }),
        [2, ["01/03/2026", "Abierto de Prueba", "clásico", "Suizo", "1700", "5", "3,5", "70 %", "1600 (5)", "1760", "+0,3"],
            ["10/05/2026", "Liga de Prueba", "rápido", "Por equipos", "—", "4", "2", "50 %", "—", "—", "—"],
            ["https://chess-results.com/tnr1001.aspx?lan=2", "https://chess-results.com/tnr1002.aspx?lan=2"]]);
    igual("la ficha suma por ritmo y el total de 2026 (2 torneos, 9 partidas, 5,5 puntos, 61 %)",
        await p.evaluate(() => [...document.getElementById("ficha-jugador").querySelectorAll("table")[0].tBodies[0].rows].map((r) => [...r.cells].map((c) => c.textContent.trim()).join("|"))),
        ["Clásico|1|5|3,5|70 %|1600|1760", "Rápido|1|4|2|50 %|—|—", "Todo 2026|2|9|5,5|61 %|1600|1760"]);
    igual("la ficha trae sus datos (comités, FIDE) y los enlaces a Resultados JDN y al historial estudiantil",
        await p.evaluate(() => { const d = document.getElementById("ficha-jugador"); return [/Comité 2026\s*San José/.test(d.textContent) && /2026 · Eliminatoria 2025: individual · 4,5 de 7 · rivales 1600/.test(d.textContent), /WCM 1600/.test(d.textContent), [...d.querySelectorAll("a")].map((a) => a.getAttribute("href")).filter((h) => !h.includes("chess-results"))]; }),
        [true, true, ["https://ratings.fide.com/profile/9000002", "https://www.chess.com/member/leo_prueba", "jdn-comites.html#~~j=prueba+dos+leo", "historial-jugador.html?j=prueba%20dos%20leo"]]);
    await p.keyboard.press("Escape");
    // El foco vuelve en el evento «close», que llega un instante después de la tecla.
    await p.waitForFunction(() => !document.getElementById("ficha-jugador").open && document.activeElement && document.activeElement.textContent === "Leo Prueba Dos", null, { timeout: 3000 }).catch(() => {});
    igual("Escape la cierra y el foco vuelve al nombre de Leo",
        await p.evaluate(() => [document.getElementById("ficha-jugador").open, document.activeElement.textContent]), [false, "Leo Prueba Dos"]);
    await p.evaluate(() => [...document.querySelectorAll("#tabla-trayectoria tbody tr")].find((t) => t.cells[0].textContent.startsWith("Mía")).cells[0].querySelector("button").click());
    igual("la ficha de Mía, sin torneos, lo dice",
        await p.evaluate(() => /No aparece en ningún torneo de 2026/.test(document.getElementById("ficha-jugador").textContent)), true);
    await p.keyboard.press("Escape");
    await filtrar("tr-orden", "actividad");
    igual("ordenar por actividad pone primero a quien más partidas jugó (Leo)", (await tr())[0][0].startsWith("Leo"), true);
    await filtrar("tr-orden", "nacional");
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
    await filtrar("tr-situacion", "traslado");
    igual("«Tuvieron pase cantonal o no convocatoria» solo trae a Ema", (await tr()).map((f) => f[0].startsWith("Ema")), [true]);
    await filtrar("tr-situacion", "todos");
    igual("«Todos» también trae a Ana, que ya no le da la edad", (await tr()).some((f) => f[0].startsWith("Ana") && /Ya no le da la edad/.test(f[1])), true);
    await filtrar("tr-situacion", "");
    await filtrar("tr-categoria", "U-16");
    const u16 = (await tr()).map((f) => f[0]);
    igual("categoría U-16 de 2027: Leo y los siete de Pérez Zeledón, no Lía (va inscrita en U-20)",
        [u16.length, u16.some((n) => n.startsWith("Leo")), u16.some((n) => n.startsWith("Lía"))], [8, true, false]);
    await filtrar("tr-categoria", "");
    await p.fill("#tr-buscar", "900000004");
    igual("la búsqueda por cédula encuentra a Mía", (await tr()).map((f) => f[0].startsWith("Mía")), [true]);
    await p.fill("#tr-buscar", "");

    // El .xlsx de js/tabla-excel.js va sin comprimir: los XML de las hojas se
    // leen tal cual dentro del archivo.
    const bajar = async (selector) => {
        const [d] = await Promise.all([p.waitForEvent("download"), p.click(selector)]);
        const ruta = await d.path();
        return { nombre: d.suggestedFilename(), texto: require("fs").readFileSync(ruta).toString("utf8") };
    };
    const hojas = (texto) => texto.split(/<\?xml[^>]*\?>/).filter((x) => x.startsWith("\n<worksheet"));
    await filtrar("tr-equipo", "San José");
    let xl = await bajar("#tr-excel");
    let h = hojas(xl.texto);
    igual("«Bajar en Excel lo que se ve» baja jdn-jugadores-2025-2027.xlsx con lo filtrado (San José: Leo y Mía, no Lía)",
        [xl.nombre, h.length, /Leo Prueba Dos/.test(h[0]), /Mía Prueba Cuatro/.test(h[0]), /Lía Prueba Uno/.test(h[0])], ["jdn-jugadores-2025-2027.xlsx", 2, true, true, false]);
    igual("la segunda hoja trae cada torneo de 2026 de los que se ven (los dos de Leo, con su enlace)",
        [/Abierto de Prueba/.test(h[1]), /Liga de Prueba/.test(h[1]), /tnr1001\.aspx/.test(h[1])], [true, true, true]);
    igual("la cédula con cero adelante va como texto (0900000004) y el Elo como número",
        [/<t xml:space="preserve">0900000004<\/t>/.test(h[0]), /<v>1700<\/v>/.test(h[0])], [true, true]);
    await filtrar("tr-equipo", "");

    console.log("\n=== Posibles equipos 2027 ===");
    const equipos = () => p.$$eval("#eq-contenido article", (as) => as.map((a) => ({
        titulo: a.querySelector("h4").textContent.trim(),
        resumen: a.querySelector("p").textContent.trim(),
        jugadores: [...a.querySelectorAll("li")].map((li) => li.querySelector(".font-semibold").textContent.trim()),
    })));
    igual("arranca en un comité mío (Pérez Zeledón va antes que San José), U-16, rama abierta",
        [await p.inputValue("#eq-comite"), await p.inputValue("#eq-categoria"), await p.inputValue("#eq-rama")], ["Pérez Zeledón", "U-16", "abierta"]);
    let eqs = await equipos();
    igual("los cuatro de más Elo en el Equipo 1, en orden de tablero; el quinto en el Equipo 2; ni la de la rama femenina ni el individual",
        eqs.map((e) => [e.titulo, e.jugadores]),
        [["Equipo 1", ["Eva Equipo Uno", "Ema Equipo Dos", "Eli Equipo Tres", "Edu Equipo Cuatro"]], ["Equipo 2", ["Eri Equipo Cinco"]]]);
    igual("el Equipo 1 dice su promedio de Elo nacional", /Promedio Elo nacional 1650/.test(eqs[0].resumen), true);
    igual("quien jugó individual en 2026 sale entre los individuales",
        await p.$eval("#eq-contenido details", (d) => d.textContent.includes("Ivo Individual Siete")), true);
    igual("la tarjeta trae un renglón por año: «No jugó», el comité con su pase cantonal, y 2027 sin inscribir e inactivo",
        await p.$$eval("#eq-contenido article li", (lis) => { const r = (li) => [...li.querySelectorAll("span.block > span.block")].map((x) => x.textContent.trim()); return [r(lis[0]), r(lis[1])]; }),
        [["2025: No jugó", "2026: Pérez Zeledón", "2027: Sin inscribir · Inactivo"], ["2025: No jugó", "2026: Pérez Zeledón · pase cantonal", "2027: Sin inscribir · Inactivo"]]);
    igual("sin ajustes no se ofrece «Volver a lo automático»", await p.$$eval("#eq-contenido button", (bs) => bs.some((b) => b.textContent === "Volver a lo automático")), false);

    await p.click("#eq-contenido button[aria-label='Bajar a Eva Equipo Uno un tablero']");
    await p.waitForFunction(() => window.__guardados.length === 1);
    eqs = await equipos();
    igual("bajar a Eva un tablero la deja en el T2 y sube a Ema", eqs[0].jugadores.slice(0, 2), ["Ema Equipo Dos", "Eva Equipo Uno"]);
    igual("se guarda TODO el grupo (cinco por equipos y el individual), con el tablero de cada quien",
        await p.evaluate(() => [window.__guardados[0], window.__plan.find((f) => f.identificacion === "900000101").tablero, window.__plan.find((f) => f.identificacion === "900000102").tablero]),
        [6, 2, 1]);
    await p.selectOption("#eq-contenido select[aria-label='Mover a Edu Equipo Cuatro']", "e2");
    await p.waitForFunction(() => window.__guardados.length === 2);
    eqs = await equipos();
    igual("mover a Edu al Equipo 2 lo saca del 1 y lo pone después de Eri", eqs.map((e) => e.jugadores), [["Ema Equipo Dos", "Eva Equipo Uno", "Eli Equipo Tres"], ["Eri Equipo Cinco", "Edu Equipo Cuatro"]]);

    await p.selectOption("#eq-comite", "__todos__");
    const ranking = await p.$$eval("#eq-contenido tbody tr", (trs) => trs.map((t) => [...t.cells].map((c) => c.textContent.trim()).slice(0, 4)));
    igual("«Todos los comités» ordena los equipos de U-16 abierta por Elo promedio (con los ajustes)",
        ranking, [["1", "⭐ San José", "Equipo 1", "1700"], ["2", "⭐ Pérez Zeledón", "Equipo 1", "1683"], ["3", "⭐ Pérez Zeledón", "Equipo 2", "1525"]]);
    await p.selectOption("#eq-comite", "Pérez Zeledón");
    await p.selectOption("#eq-rama", "femenina");
    igual("en la rama femenina sale Fe sola", (await equipos()).map((e) => e.jugadores), [["Fe Femenina Seis"]]);
    await p.selectOption("#eq-rama", "abierta");

    await p.click("#eq-contenido button:text-is('Volver a lo automático')");
    await p.click("dialog button:text-is('Volver a lo automático'), [role=dialog] button:text-is('Volver a lo automático')");
    await p.waitForFunction(() => window.__plan.length === 0);
    igual("«Volver a lo automático» borra lo guardado y vuelve a armar por Elo",
        (await equipos()).map((e) => e.jugadores[0]), ["Eva Equipo Uno", "Eri Equipo Cinco"]);

    xl = await bajar("#eq-excel");
    h = hojas(xl.texto);
    igual("«Bajar los equipos en Excel» trae U-16 abierta de todos los comités en tres hojas (ranking, equipos, individuales)",
        [xl.nombre, h.length, /Ranking U-16 rama abierta/.test(xl.texto)], ["jdn-equipos-2027-U-16-abierta.xlsx", 3, true]);
    igual("el ranking pone primero a San José (Leo, 1700) y la hoja de equipos trae a cada quien con su tablero",
        [h[0].indexOf("San José") < h[0].indexOf("Pérez Zeledón"), /Eva Equipo Uno/.test(h[1]), /Leo Prueba Dos/.test(h[1]), /Ivo Individual Siete/.test(h[2]), /Fe Femenina Seis/.test(xl.texto)],
        [true, true, true, true, false]);
    await p.selectOption("#eq-comite", "San José");
    igual("la tarjeta de Leo: un renglón por año, Activo con sus 2 torneos de la temporada y su Elo, sin el detalle de los torneos (está en la ficha)",
        await p.$eval("#eq-contenido article li[data-ced='900000002']", (li) => { const r = (li) => [...li.querySelectorAll("span.block > span.block")].map((x) => x.textContent.trim()); return [r(li), /Nac\. 1700/.test(li.textContent), /Eliminatoria|Estudiantiles|partidas/.test(li.textContent)]; }),
        [["2025: No jugó", "2026: San José", "2027: Sin inscribir · Activo (2 torneos)"], true, false]);
    await p.evaluate(() => [...document.querySelectorAll("#eq-contenido button")].find((b) => b.textContent === "Leo Prueba Dos").click());
    igual("en la tarjeta, el nombre de Leo también abre su ficha con sus torneos",
        await p.evaluate(() => [document.getElementById("ficha-jugador").matches(":modal"), document.getElementById("ficha-jugador").querySelectorAll("table")[1].tBodies[0].rows.length]), [true, 2]);
    await p.keyboard.press("Escape");

    igual("arriba dice cuándo se pusieron al día los confirmados 2027 (en hora de Costa Rica) y qué cambió",
        await p.$eval("#act-2027", (e) => e.textContent),
        "Confirmados 2027 puestos al día el 26 de noviembre, 5:00 p. m. (34 atletas en el informe del ICODER): entró Eli Prueba Cinco (Naranjo); cambió algo de Leo Prueba Dos. Se ponen al día solos cada hora de 8 a. m. a 5 p. m.");
    // ---- Mis análisis (js/jdn-analisis.js) ----
    console.log("\n=== Mis análisis ===");
    igual("«Posibles equipos 2027» va primero, después «Mis análisis» y luego los jugadores",
        await p.evaluate(() => ["equipos", "analisis", "trayectoria", "general"].map((id) => document.getElementById(id)).every((e, i, a) => !i || (a[i - 1].compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING))), true);
    igual("la lista trae el análisis ya anotado de Leo: título, de qué trata, el texto con su salto de línea y el botón a su ficha",
        await p.evaluate(() => {
            const li = document.querySelector("#an-lista li");
            return [document.querySelectorAll("#an-lista li").length, li.querySelector("h3").textContent, /San José · U-16 · rama abierta · Leo Prueba Dos/.test(li.textContent),
                li.querySelector("p.whitespace-pre-wrap").textContent, !!li.querySelector("button[aria-haspopup=dialog]"), document.getElementById("an-cuenta").textContent];
        }), [1, "Leo en la apertura", true, "Juega 1.e4 siempre.\nCuidado con la Siciliana.", true, "1 de 1 análisis."]);
    await p.selectOption("#eq-comite", "San José");
    await p.selectOption("#eq-categoria", "U-16");
    await p.selectOption("#eq-rama", "abierta");
    igual("en «Posibles equipos», San José · U-16 · abierta muestra el análisis de ese grupo",
        await p.evaluate(() => [document.getElementById("eq-analisis-titulo").textContent, /Leo en la apertura/.test(document.getElementById("eq-analisis-lista").textContent)]),
        ["Tus análisis de San José · U-16 · rama abierta", true]);
    await p.selectOption("#eq-categoria", "U-12");
    igual("en U-12 ese análisis (de U-16) no sale", await p.$eval("#eq-analisis-lista", (u) => u.textContent.trim()), "Todavía ninguno.");
    await p.click("#eq-anotar");
    igual("«Anotar un análisis de este grupo» deja el formulario con San José · U-12 · abierta y el foco en el título",
        await p.evaluate(() => [document.getElementById("an-comite").value, document.getElementById("an-categoria").value, document.getElementById("an-rama").value, document.activeElement.id]),
        ["San José", "U-12", "abierta", "an-titulo"]);
    await p.click("#an-guardar");
    igual("sin título no se guarda y lo dice",
        await p.evaluate(() => [window.__analisis.length, document.getElementById("an-estado").textContent]), [1, "Ponle un título al análisis."]);
    await p.fill("#an-titulo", "San José U-12: <b>los gemelos</b>");
    await p.fill("#an-texto", "Fuertes en finales.");
    await p.fill("#an-jugador", "Nadie Que Exista");
    await p.click("#an-guardar");
    igual("un jugador que no está en la lista no se guarda", await p.evaluate(() => [window.__analisis.length, /no está en la lista/.test(document.getElementById("an-estado").textContent)]), [1, true]);
    await p.fill("#an-jugador", "");
    await p.click("#an-guardar");
    await p.waitForFunction(() => window.__analisis.length === 2);
    igual("se guarda con su grupo, y la lista lo pone primero (el último que cambió), con el título como texto y no como HTML",
        await p.evaluate(() => {
            const n = window.__analisis.find((x) => x.id !== "a1");
            const li = document.querySelector("#an-lista li");
            return [n.titulo, n.comite, n.categoria, n.rama, n.identificacion, li.querySelector("h3").textContent, !!li.querySelector("h3 b"), document.getElementById("an-estado").textContent, document.getElementById("an-titulo").value];
        }), ["San José U-12: <b>los gemelos</b>", "San José", "U-12", "abierta", null, "San José U-12: <b>los gemelos</b>", false, "Análisis guardado.", ""]);
    igual("y sale en el grupo de «Posibles equipos»", await p.$eval("#eq-analisis-lista", (u) => /los gemelos/.test(u.textContent)), true);
    await p.click("#an-lista li[data-id='a1'] button[aria-label^='Editar']");
    igual("«Editar» lo carga en el formulario, con el jugador escrito como «Nombre (cédula)»",
        await p.evaluate(() => [document.getElementById("an-titulo").value, document.getElementById("an-jugador").value, document.getElementById("an-guardar").textContent, document.getElementById("an-cancelar").checkVisibility()]),
        ["Leo en la apertura", "Leo Prueba Dos (900000002)", "Guardar los cambios", true]);
    await p.fill("#an-texto", "Ahora juega 1.d4.");
    await p.click("#an-guardar");
    await p.waitForFunction(() => window.__analisis.find((x) => x.id === "a1").texto === "Ahora juega 1.d4.");
    igual("guardar los cambios actualiza ese mismo, sin crear otro", await p.evaluate(() => [window.__analisis.length, document.querySelector("#an-lista li").getAttribute("data-id")]), [2, "a1"]);
    await p.fill("#an-buscar", "gemelos");
    igual("buscar filtra la lista", await p.evaluate(() => [document.querySelectorAll("#an-lista li").length, document.getElementById("an-cuenta").textContent]), [1, "1 de 2 análisis."]);
    await p.fill("#an-buscar", "");
    // La ficha de Leo trae su análisis y deja anotar otro.
    await p.evaluate(() => [...document.querySelectorAll("#tabla-trayectoria tbody tr")].find((t) => t.cells[0].textContent.startsWith("Leo")).cells[0].querySelector("button").click());
    igual("la ficha de Leo trae sus análisis",
        await p.evaluate(() => { const d = document.getElementById("ficha-jugador"); return [/Tus análisis de este jugador/.test(d.textContent), /Ahora juega 1\.d4\./.test(d.textContent), /los gemelos/.test(d.textContent)]; }), [true, true, false]);
    await p.evaluate(() => [...document.querySelectorAll("#ficha-jugador button")].find((b) => b.textContent === "Anotar un análisis de este jugador").click());
    igual("«Anotar un análisis de este jugador» cierra la ficha y pone a Leo en el formulario",
        await p.evaluate(() => [document.getElementById("ficha-jugador").open, document.getElementById("an-jugador").value, document.getElementById("an-comite").value, document.activeElement.id]),
        [false, "Leo Prueba Dos (900000002)", "San José", "an-titulo"]);
    await p.click("#an-cancelar");
    // Borrar pide confirmar con un aviso de la página.
    await p.click("#an-lista li[data-id='a1'] button[aria-label^='Borrar']");
    await p.waitForSelector("dialog.avisos-dialogo[open]");
    await p.evaluate(() => [...document.querySelectorAll("dialog.avisos-dialogo[open] button")].find((b) => b.textContent === "Borrar el análisis").click());
    await p.waitForFunction(() => window.__analisis.length === 1);
    igual("borrar, después de confirmar, lo quita de la base y de la lista", await p.evaluate(() => [window.__analisis[0].id !== "a1", document.querySelectorAll("#an-lista li").length]), [true, 1]);
    const xa = await bajar("#an-excel");
    igual("«Bajar mis análisis en Excel» baja mis-analisis-jdn.xlsx con lo que se ve", [xa.nombre, /los gemelos/.test(xa.texto)], ["mis-analisis-jdn.xlsx", true]);
    // ---- Pasar a un jugador a otro comité y el INSCRITO de 2027 ----
    console.log("\n=== Pasar a otro comité ===");
    await p.selectOption("#eq-comite", "Escazú");
    await p.selectOption("#eq-categoria", "U-20");
    await p.selectOption("#eq-rama", "abierta");
    igual("quien ya está inscrito en 2027 dice INSCRITO (Lía, en Escazú)",
        await p.$eval("#eq-contenido li[data-ced='900000001']", (li) => { const r = (li) => [...li.querySelectorAll("span.block > span.block")].map((x) => x.textContent.trim()); return [r(li), li.querySelector("strong").textContent]; }),
        [["2025: Desamparados", "2026: Desamparados", "2027: Escazú · INSCRITO · Inactivo"], "INSCRITO"]);
    await p.selectOption("#eq-comite", "Pérez Zeledón");
    await p.selectOption("#eq-categoria", "U-16");
    igual("«Mover a…» ofrece pasar a otro comité, sin el propio",
        await p.$eval("#eq-contenido select[aria-label='Mover a Eri Equipo Cinco']", (s) => { const g = s.querySelector("optgroup"); return [g.label, [...g.querySelectorAll("option")].some((o) => o.value === "mSan José"), [...g.querySelectorAll("option")].some((o) => o.value === "mPérez Zeledón")]; }),
        ["Pasar a otro comité", true, false]);
    const antes = await p.evaluate(() => window.__guardados.length);
    await p.selectOption("#eq-contenido select[aria-label='Mover a Eri Equipo Cinco']", "mSan José");
    await p.waitForFunction((n) => window.__guardados.length > n, antes);
    igual("pasar a Eri a San José lo guarda allá (con su categoría y su rama), lo saca de Pérez Zeledón y lo dice",
        await p.evaluate(() => {
            const f = window.__plan.find((x) => x.identificacion === "900000105");
            return [f.comite, f.categoria, f.rama, document.querySelector("#eq-contenido").textContent.includes("Eri Equipo Cinco"), /Eri Equipo Cinco pasó a San José/.test(document.body.textContent)];
        }), ["San José", "U-16", "abierta", false, true]);
    await p.selectOption("#eq-comite", "San José");
    igual("en San José ya sale Eri", await p.$eval("#eq-contenido", (c) => c.textContent.includes("Eri Equipo Cinco")), true);

    await ctx.close();

    await browser.close();
    console.log(fallos ? `\n✗ ${fallos} comprobación(es) fallaron.` : "\n✓ Todo bien.");
    process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
