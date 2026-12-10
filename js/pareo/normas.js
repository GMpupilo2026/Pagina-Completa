/* ===== Pareo Integral — las normas de título y los datos para los informes de FIDE =====
 *
 * Lo que en Swiss-Manager es «Informes → Información de títulos FIDE» (quién
 * hizo norma, la revisión de un jugador con el artículo que falla y «qué le
 * hace falta en la última ronda») y lo que piden los formularios IT1, IT3,
 * FA1 e IA1. Lógica pura, sin pantalla: la usan pareo.html y los
 * verificadores en Node.
 *
 * Quien juzga la norma no es este archivo: es js/normas-titulo.js (el B.01 de
 * 2024, artículo por artículo), que se le pasa como `NT`. Ese archivo es
 * código con licencia y la página lo carga recién al abrir el panel de
 * normas (ver «Las normas de título dentro de Pareo» en
 * docs/decisiones/juegos-y-torneos.md). Las normas de árbitro y la categoría
 * del torneo salen de js/normas-torneo.js (abierto), que se pasa como `NTo`.
 */
(function (raiz) {
  "use strict";

  const T = typeof module !== "undefined" && module.exports ? require("./torneo.js") : raiz.PareoTorneo;

  // Lo que vale cada resultado para la norma: el de la partida, no el de los
  // puntos del torneo (un torneo con 3 puntos por victoria sigue siendo 1, ½, 0).
  const VALOR = { "1": 1, "=": 0.5, "0": 0, "+": 1, "-": 0, U: 1, F: 1, H: 0.5, Z: 0 };
  const eloFide = (t, j) => T.elosDe(t, j).fide;
  const porId = (t) => new Map(t.jugadores.map((j) => [j.id, j]));

  // Las partidas de un jugador como las pide NormasTitulo.evaluar, hasta la
  // ronda `hasta` (todas, si no se dice). `supuesto`: { ronda, codigo } para
  // probar un resultado que todavía no está ("1", "=" o "0").
  function jugadorParaNormas(t, id, hasta, supuesto) {
    const mapa = porId(t);
    const j = mapa.get(id);
    const R = hasta == null ? t.rondas.length : Math.min(hasta, t.rondas.length);
    const partidas = [];
    for (let r = 0; r < R; r++) {
      const s = T.situacion(t, r, id);
      let codigo = s.codigo;
      if (s.tipo === "pendiente") {
        if (!supuesto || supuesto.ronda !== r) continue;
        codigo = supuesto.codigo;
      }
      const rival = s.rival != null ? mapa.get(s.rival) : null;
      const jugada = (s.tipo === "partida" || s.tipo === "pendiente") && !!rival;
      partidas.push({
        ronda: r + 1,
        puntos: VALOR[codigo] != null ? VALOR[codigo] : 0,
        jugada,
        // 1.4.1c cuenta solo la incomparecencia a favor y el bye del pareo.
        ...(jugada ? {} : { puntos: codigo === "+" || codigo === "U" ? 1 : 0 }),
        rival: rival ? { nombre: rival.nombre, fed: String(rival.fed || "").toUpperCase(), titulo: String(rival.titulo || "").toUpperCase(), elo: eloFide(t, rival) } : null,
      });
    }
    return { nombre: j.nombre, fed: String(j.fed || "").toUpperCase(), sexo: j.sexo === "m" ? "m" : j.sexo === "w" ? "f" : "", partidas };
  }

  const opcionesDe = (t) => ({ sistema: t.sistema === "todos" ? "todos" : "suizo", rondas: T.rondasDelTorneo(t), exentoFederaciones: !!t.normasExento });

  // El aviso de los Elo de NormasTitulo habla de chess-results; acá son los del torneo.
  const alElo = (x) => (/chess-results/.test(x) ? "Los Elo: aquí van los Elo FIDE anotados en el torneo; vale la lista vigente al empezar el torneo (1.4.6a)." : x);

  // ¿Este torneo puede dar normas de título? Solo un suizo o todos contra
  // todos individual (el B.01 no habla de la eliminación ni del Keizer).
  const sirveParaNormas = (t) => !!t && t.tipo !== "equipos" && (t.sistema === "suizo" || t.sistema === "todos");

  // Cada jugador con lo que el B.01 dice de él: las normas logradas y, si
  // no, la más cerca. Solo quien jugó al menos 8 partidas (con menos no hay
  // norma posible, 1.4.1). Ordenados: primero quien tiene norma.
  function evaluarTorneo(t, NT, hasta) {
    const out = [];
    for (const j of t.jugadores) {
      const datos = jugadorParaNormas(t, j.id, hasta);
      if (datos.partidas.filter((p) => p.jugada).length < 8) continue;
      const e = NT.evaluar(datos, opcionesDe(t));
      out.push({ id: j.id, nombre: j.nombre, titulos: e.titulos, conNorma: e.titulos.filter((x) => x.norma).map((x) => x.titulo), revisar: e.revisar.map(alElo) });
    }
    return out.sort((a, b) => b.conNorma.length - a.conNorma.length || a.nombre.localeCompare(b.nombre, "es"));
  }

  // «¿Qué me hace falta en la última ronda?»: para quien tiene la última
  // ronda emparejada y sin resultado, las normas con cada resultado posible.
  // Devuelve [{ codigo: "1" | "=" | "0", normas: [titulo…] }] o null si no
  // tiene partida pendiente.
  function escenarios(t, NT, id) {
    const r = t.rondas.length - 1;
    if (r < 0) return null;
    const s = T.situacion(t, r, id);
    if (s.tipo !== "pendiente") return null;
    return ["1", "=", "0"].map((codigo) => {
      const e = NT.evaluar(jugadorParaNormas(t, id, null, { ronda: r, codigo }), opcionesDe(t));
      return { codigo, normas: e.titulos.filter((x) => x.norma).map((x) => x.titulo) };
    });
  }

  // El campo como lo pide NormasTorneo.evaluar (Elo FIDE estándar).
  const campoTorneo = (t) => t.jugadores.map((j) => ({ titulo: String(j.titulo || "").toUpperCase(), fed: String(j.fed || "").toUpperCase(), elo: eloFide(t, j), sexo: j.sexo === "w" ? "f" : j.sexo === "m" ? "m" : "" }));
  function normasDeArbitro(t, NTo) {
    return NTo.evaluar(campoTorneo(t), {
      rondas: T.rondasDelTorneo(t),
      minutos: Number(t.normasMinutos) || 120,
      porDia: Number(t.normasPorDia) || 1,
      sistema: t.sistema === "todos" ? "todos" : "suizo",
      estandar: t.normasEstandar !== false,
    });
  }

  // Lo que pide el IT3 (el informe del torneo): datos que el árbitro pasa al
  // formulario oficial de FIDE. No es el formulario: es lo que va en él.
  function datosIT3(t) {
    const feds = new Map();
    for (const j of t.jugadores) { const f = String(j.fed || "").toUpperCase(); if (f) feds.set(f, (feds.get(f) || 0) + 1); }
    const titulos = {};
    for (const j of t.jugadores) { const x = String(j.titulo || "").toUpperCase(); if (x) titulos[x] = (titulos[x] || 0) + 1; }
    const conElo = t.jugadores.filter((j) => eloFide(t, j) > 0);
    return {
      nombre: t.nombre || "", ciudad: t.ciudad || "", federacion: t.federacion || "",
      fechaInicio: t.fechaInicio || "", fechaFin: t.fechaFin || "",
      sistema: t.sistema, rondas: T.rondasDelTorneo(t), jugadas: t.rondas.length, ritmo: t.ritmo || "",
      arbitro: t.arbitro || "", arbitroAdjunto: t.arbitroAdjunto || "",
      jugadores: t.jugadores.length, conElo: conElo.length,
      promedioElo: conElo.length ? Math.round(conElo.reduce((a, j) => a + eloFide(t, j), 0) / conElo.length) : 0,
      federaciones: [...feds.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
      titulos: Object.entries(titulos).sort((a, b) => T.TITULOS.indexOf(a[0]) - T.TITULOS.indexOf(b[0])),
    };
  }

  // Lo que pide el IT1 de una norma: los rivales, ronda por ronda, con su
  // título, federación, Elo y el resultado; y el promedio y el rendimiento.
  function datosIT1(t, NT, id, titulo) {
    const datos = jugadorParaNormas(t, id);
    const e = NT.evaluar(datos, opcionesDe(t)).titulos.find((x) => x.titulo === titulo);
    if (!e || !e.mejor) return null;
    const fuera = new Set((e.mejor.ignoradas || []).map((x) => x.ronda));
    const j = porId(t).get(id);
    return {
      jugador: { nombre: j.nombre, fed: datos.fed, fideId: j.fideId || "", titulo: j.titulo || "", nacimiento: j.nacimiento || "", elo: eloFide(t, j) },
      titulo, norma: e.norma, ra: e.mejor.ra, rp: e.mejor.rp, puntos: e.mejor.puntos, partidas: e.mejor.n, valeComo: e.mejor.valeComo,
      rondas: datos.partidas.map((p) => Object.assign({}, p, { cuenta: p.jugada && !fuera.has(p.ronda) })),
      chequeos: e.mejor.chequeos,
    };
  }

  const api = { jugadorParaNormas, evaluarTorneo, escenarios, normasDeArbitro, datosIT3, datosIT1, sirveParaNormas, campoTorneo };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else raiz.PareoNormas = api;
})(typeof self !== "undefined" ? self : this);

/*! rev bfb5bbb0d2d82f9f */
