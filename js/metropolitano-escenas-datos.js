/* Lo que necesitan las escenas de la sala de control de las cámaras del
 * Metropolitano 2026 (metropolitano-camaras.html) para dibujar tableros y
 * tablas: una sola copia para la grabadora y el editor.
 *
 *   - Los TABLEROS salen de la transmisión pública de Lichess de cada torneo
 *     (la que arma Pareo para DGT, ya con su retraso: el número lo guarda
 *     metropolitano_transmision.publico[t].lichess), de la ronda que Lichess
 *     muestra por defecto. La posición la saca chess.js del PGN de la
 *     partida: nada se inventa. Ojo: el tablero sale al aire con DOS retrasos,
 *     el de Lichess y, encima, el del video.
 *   - Las TABLAS (clasificación y pareo de una ronda) salen de chess-results,
 *     por la Edge Function metropolitano-chess-results (accion "escenas"), con
 *     el número de cada torneo de MetropolitanoReglas.TORNEOS (su única copia).
 *
 * Solo se pide lo que usan las escenas que se miran ahora (la del aire, la
 * vista previa): MetroEscenasDatos.usar([escenas]). Lichess cada 10 s y
 * chess-results cada minuto (la función guarda lo leído un minuto).
 *
 *   MetroEscenasDatos.usar(escenas)
 *   MetroEscenasDatos.partida(torneo, mesa) → { fen, blancas, negras, resultado } o null
 *   MetroEscenasDatos.tabla(torneo, que, ronda) → { titulo, columnas, filas } o null
 *   MetroEscenasDatos.rondas(torneo) → los números de las rondas armadas
 *
 * Ver «La sala de control como un OBS: escenas» en
 * docs/decisiones/cuentas-y-formularios.md.
 */
window.MetroEscenasDatos = (function () {
  "use strict";
  const CADA_LICHESS = 10000, CADA_TABLAS = 60000, CADA_TOURS = 60000, CADA_RONDA = 60000;
  let tableros = new Set();   // torneos con tablero en alguna escena mirada
  let tablas = new Set();     // torneos con tabla
  const partidas = {};        // t → { mesa → { fen, blancas, negras, resultado } }
  const leidas = {};          // t → { clasificacion, rondas }
  let tours = {};             // t → tour de Lichess
  let toursAl = 0;
  const rondaDe = {};         // t → { tour, id, al }
  let reloj = null;

  const R = () => window.MetropolitanoReglas;
  const NOMBRE = (t) => (R() && R().TORNEOS[t] ? R().TORNEOS[t].nombre : t);

  function usar(escenas) {
    const tb = new Set(), ta = new Set();
    for (const e of escenas || []) {
      for (const f of (e && e.fuentes) || []) {
        if (f.oculto) continue;
        if (f.tipo === "tablero") tb.add(f.torneo);
        if (f.tipo === "tabla") ta.add(f.torneo);
      }
    }
    const nuevo = [...tb].some((t) => !tableros.has(t)) || [...ta].some((t) => !tablas.has(t));
    tableros = tb; tablas = ta;
    if (!reloj) {
      reloj = { lichess: setInterval(leerLichess, CADA_LICHESS), tablas: setInterval(leerTablas, CADA_TABLAS) };
    }
    if (nuevo) { leerLichess(); leerTablas(); }
  }

  // ------------------------------------------------------------- Lichess

  let leyendoLichess = false;
  async function leerLichess() {
    if (leyendoLichess || !tableros.size || !window.MetroLichess) return;
    leyendoLichess = true;
    try {
      if (Date.now() - toursAl > CADA_TOURS) {
        const { data, error } = await window.sb.rpc("metropolitano_transmision_publico");
        if (!error && data && typeof data === "object") {
          tours = {};
          for (const [t, o] of Object.entries(data)) if (o && o.lichess) tours[t] = o.lichess;
          toursAl = Date.now();
        }
      }
      await Promise.all([...tableros].map(async (t) => {
        const tour = tours[t];
        if (!tour) { delete partidas[t]; return; }
        let r = rondaDe[t];
        if (!r || r.tour !== tour || Date.now() - r.al > CADA_RONDA) {
          const actual = await window.MetroLichess.rondaActual(tour).catch(() => null);
          if (actual) rondaDe[t] = r = { tour, id: actual.id, al: Date.now() };
        }
        if (!r) return;
        const lista = await window.MetroLichess.partidas(r.id).catch(() => null);
        if (!lista) return;
        const porMesa = {};
        for (const p of lista) {
          const fen = fenDe(p.pgn);
          if (fen) porMesa[p.mesa] = { fen, blancas: p.blancas, negras: p.negras, resultado: p.resultado };
        }
        partidas[t] = porMesa;
      }));
    } finally {
      leyendoLichess = false;
    }
  }

  // La posición de ahora, jugando el PGN con chess.js (0.10.3).
  function fenDe(pgn) {
    if (!window.Chess || !pgn) return null;
    const c = new window.Chess();
    const limpio = String(pgn).replace(/\{[^}]*\}/g, " ");
    return c.load_pgn(limpio, { sloppy: true }) ? c.fen() : null;
  }

  // ------------------------------------------------------------- chess-results

  let leyendoTablas = false;
  async function leerTablas() {
    if (leyendoTablas || !tablas.size || !R()) return;
    leyendoTablas = true;
    try {
      const pedido = {};
      for (const t of tablas) if (R().TORNEOS[t] && R().TORNEOS[t].chessResults) pedido[t] = R().TORNEOS[t].chessResults;
      if (!Object.keys(pedido).length) return;
      const { data, error } = await window.sb.functions.invoke("metropolitano-chess-results", { body: { accion: "escenas", torneos: pedido } });
      if (error || !data || !data.ok) return;
      for (const [t, o] of Object.entries(data.torneos || {})) leidas[t] = o;
    } catch (e) {
      /* se vuelve a intentar en un minuto */
    } finally {
      leyendoTablas = false;
    }
  }

  // ------------------------------------------------------------- lo que dibuja el motor

  function partida(t, mesa) {
    return (partidas[t] && partidas[t][mesa]) || null;
  }

  const nombreCR = (j) => (j ? (j.titulo ? j.titulo + " " : "") + j.nombre : "");

  function rondas(t) {
    const o = leidas[t];
    return o && Array.isArray(o.rondas) ? o.rondas.map((r) => r.ronda).sort((a, b) => a - b) : [];
  }

  function tabla(t, que, ronda) {
    const o = leidas[t];
    if (!o) return null;
    if (que === "clasificacion") {
      const c = o.clasificacion;
      if (!c || !Array.isArray(c.jugadores) || !c.jugadores.length) return null;
      return {
        titulo: NOMBRE(t) + " · Clasificación" + (c.ronda ? " tras la ronda " + c.ronda : ""),
        columnas: [{ nombre: "#", claro: true }, { nombre: "Jugador", ancho: true }, { nombre: "Elo", claro: true, derecha: true }, { nombre: "Pts", derecha: true }],
        filas: c.jugadores.map((j) => [j.puesto, nombreCR(j), j.elo || "", j.puntos]),
      };
    }
    const lista = Array.isArray(o.rondas) ? o.rondas : [];
    const r = ronda ? lista.find((x) => x.ronda === ronda) : lista.slice().sort((a, b) => a.ronda - b.ronda).pop();
    if (!r || !r.mesas || !r.mesas.length) return null;
    return {
      titulo: NOMBRE(t) + " · Ronda " + r.ronda,
      columnas: [{ nombre: "Mesa", claro: true }, { nombre: "Blancas", ancho: true }, { nombre: "Res.", claro: true }, { nombre: "Negras", ancho: true }],
      filas: r.mesas.map((m) => [m.mesa, nombreCR(m.blancas), m.resultado || "–", m.negras ? nombreCR(m.negras) : "libre"]),
    };
  }

  return { usar, partida, tabla, rondas, fenDe };
})();

/*! rev bfb5bbb0d2d82f9f */
