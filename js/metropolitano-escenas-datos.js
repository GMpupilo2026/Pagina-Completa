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
 *   MetroEscenasDatos.partida(torneo, mesa) → { fen, blancas, negras, resultado,
 *                                     relojes } o null; relojes: { blancas,
 *                                     negras } en segundos (null si no se sabe),
 *                                     el que juega ya descontado; ultima: {
 *                                     desde, hasta, numero, texto } (la
 *                                     última jugada, en notación española:
 *                                     «7… d6», «8. Ac4») o null; evaluacion:
 *                                     { cp } | { mate } para las blancas, o
 *                                     null (todavía no, o no se permite);
 *                                     conEval: si se dibuja la barra
 *                                     banderas: { blancas, negras }: el código
 *                                     ISO de su bandera (img/banderas/) o null;
 *                                     elos: { blancas, negras }: su Elo o null
 *   MetroEscenasDatos.siguiente(torneo, ahora) → la próxima ronda según el
 *                                     horario de las bases: { torneo,
 *                                     torneoNombre, nombre, numero, faltan }
 *                                     (faltan en segundos), o null si ya no
 *                                     queda ninguna; sin torneo, la más
 *                                     próxima de todos
 *   MetroEscenasDatos.evaluar(si)     permite la evaluación del motor (la
 *                                     sala la llama con el retraso del video)
 *
 * LAS BANDERAS: la federación sale de [WhiteFed]/[BlackFed] del PGN si
 * Lichess la trae y, si no, de la clasificación de chess-results, buscando
 * al jugador por su nombre (sin tildes, comas ni orden: «Pérez, Ana» es
 * «Ana Perez»). La federación FIDE («CRC») se pasa a la bandera ISO («cr»)
 * con js/gafetes-banderas.js, la tabla de los gafetes. Sin dato, sin bandera.
 *
 * EL ELO, igual: [WhiteElo]/[BlackElo] del PGN y, si no viene (o es 0), el de
 * la clasificación de chess-results por el nombre. Sin Elo, no se escribe.
 *
 * LA EVALUACIÓN DEL MOTOR es la de los tableros DGT (js/pareo-dgt-evaluacion.js,
 * Stockfish en esta computadora, una posición a la vez y guardada por FEN), y
 * con la misma regla: solo con 15 minutos o más de retraso del VIDEO. En vivo,
 * alguien con el celular en la sala podría ver la transmisión y soplársela a
 * un jugador. Sin permiso no se analiza nada (no se gasta la computadora).
 *
 * LOS RELOJES salen de los comentarios [%clk h:mm:ss] que Lichess pone en
 * cada jugada (DGT los manda desde el reloj): el último de cada color es lo
 * que le quedaba al jugar. Al que le toca se le descuenta el tiempo desde que
 * ESTA página vio la posición por primera vez: no es exacto (Lichess ya va con
 * retraso y se pregunta cada 10 s), pero corre como un reloj y se corrige
 * solo en la jugada siguiente. Terminada la partida, no corre.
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
  let conEval = false;        // la evaluación, solo con 15 min o más de retraso del video
  let mesasVistas = new Set(); // «t|mesa» de los tableros de las escenas miradas
  const EV = () => window.PareoDGTEvaluacion;

  const R = () => window.MetropolitanoReglas;
  const NOMBRE = (t) => (R() && R().TORNEOS[t] ? R().TORNEOS[t].nombre : t);

  function usar(escenas) {
    const tb = new Set(), ta = new Set(), mv = new Set();
    for (const e of escenas || []) {
      for (const f of (e && e.fuentes) || []) {
        if (f.oculto) continue;
        // El tablero pide también la clasificación: de ahí sale el país.
        if (f.tipo === "tablero") { tb.add(f.torneo); ta.add(f.torneo); mv.add(f.torneo + "|" + f.mesa); }
        // Un texto con «{blancas A 1}» también necesita esa partida (el nombre).
        if (f.tipo === "texto") for (const m of String(f.texto || "").matchAll(/\{(?:blancas|negras)\s+([A-Za-z0-9]+)\s+\d+\}/g)) { tb.add(m[1]); ta.add(m[1]); }
        if (f.tipo === "tabla") ta.add(f.torneo);
      }
    }
    const nuevo = [...tb].some((t) => !tableros.has(t)) || [...ta].some((t) => !tablas.has(t));
    tableros = tb; tablas = ta; mesasVistas = mv;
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
        const antes = partidas[t] || {};
        for (const p of lista) {
          const viejo = antes[p.mesa];
          // La misma partida que hace 10 s: se queda como estaba. Jugarla otra
          // vez con chess.js cuesta unos 3,5 ms, y las 60 de una ronda frenaban
          // el lienzo ~200 ms (cinco cuadros de la grabación, un tirón).
          if (viejo && viejo.pgn === p.pgn) { porMesa[p.mesa] = viejo; continue; }
          const jugado = jugar(p.pgn);
          if (!jugado) continue;
          const fen = jugado.fen;
          porMesa[p.mesa] = {
            pgn: p.pgn,
            fen, blancas: p.blancas, negras: p.negras, resultado: p.resultado,
            relojes: relojesDe(p.pgn),
            ultima: jugado.ultima,
            feds: { blancas: etiqueta(p.pgn, "WhiteFed"), negras: etiqueta(p.pgn, "BlackFed") },
            elos: { blancas: Number(etiqueta(p.pgn, "WhiteElo")) || 0, negras: Number(etiqueta(p.pgn, "BlackElo")) || 0 },
            // Desde cuándo está ESTA posición (para descontarle al que piensa).
            desde: viejo && viejo.fen === fen ? viejo.desde : Date.now(),
          };
        }
        partidas[t] = porMesa;
      }));
      pedirEvaluaciones();
    } finally {
      leyendoLichess = false;
    }
  }

  // La posición de ahora, jugando el PGN con chess.js (0.10.3).
  // La posición y la última jugada (casillas, número y cómo se escribe).
  const LETRA_ES = { K: "R", Q: "D", R: "T", B: "A", N: "C" };
  const enEspanol = (san) => san.replace(/^[KQRBN]/, (l) => LETRA_ES[l]).replace(/=([QRBN])/, (_, l) => "=" + LETRA_ES[l]);
  function jugar(pgn) {
    if (!window.Chess || !pgn) return null;
    const c = new window.Chess();
    const limpio = String(pgn).replace(/\{[^}]*\}/g, " ");
    if (!c.load_pgn(limpio, { sloppy: true })) return null;
    const fen = c.fen();
    const hechas = c.history({ verbose: true });
    const u = hechas[hechas.length - 1];
    let ultima = null;
    if (u) {
      // El número de la jugada: el de la FEN, que sube después de las negras.
      const completa = Number(fen.split(" ")[5]) || 1;
      const numero = u.color === "b" ? completa - 1 : completa;
      ultima = { desde: u.from, hasta: u.to, numero, texto: numero + (u.color === "b" ? "… " : ". ") + enEspanol(u.san) };
    }
    return { fen, ultima };
  }
  const fenDe = (pgn) => { const j = jugar(pgn); return j ? j.fen : null; };

  // Lo que le quedaba a cada uno en su última jugada, de los [%clk h:mm:ss]
  // (alternan: blancas, negras, blancas…, desde la primera jugada).
  function relojesDe(pgn) {
    const cuerpo = String(pgn || "").replace(/^\[[^\]]*\]\s*$/gm, "");
    const tiempos = [...cuerpo.matchAll(/\[%clk\s+(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)\]/g)]
      .map((m) => Number(m[1]) * 3600 + Number(m[2]) * 60 + Math.floor(Number(m[3])));
    if (!tiempos.length) return null;
    const ultimo = (par) => { for (let i = tiempos.length - 1; i >= 0; i--) if (i % 2 === par) return tiempos[i]; return null; };
    return { blancas: ultimo(0), negras: ultimo(1) };
  }

  const etiqueta = (pgn, k) => { const m = new RegExp("^\\[" + k + ' "([^"]*)"\\]', "m").exec(pgn || ""); return m ? m[1].trim() : ""; };

  // El nombre sin tildes, comas ni orden de palabras.
  const clave = (n) => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9ñ ]+/g, " ").split(/\s+/).filter(Boolean).sort().join(" ");

  // El jugador en la clasificación de chess-results, por su nombre.
  function enClasificacion(t, nombre) {
    const c = leidas[t] && leidas[t].clasificacion;
    const k = clave(nombre);
    return (k && c && (c.jugadores || []).find((x) => clave(x.nombre) === k)) || null;
  }

  function banderaDe(t, nombre, fed) {
    const B = window.GafetesBanderas;
    if (!B) return null;
    let f = fed;
    if (!f) { const j = enClasificacion(t, nombre); f = j ? j.fed : ""; }
    return (f && B.iso(f)) || null;
  }

  function eloDe(t, nombre, delPgn) {
    if (delPgn > 0) return delPgn;
    const j = enClasificacion(t, nombre);
    const e = j ? Number(j.elo) : 0;
    return e > 0 ? e : null;
  }

  // Al motor, solo las posiciones de los tableros que se miran, y con permiso.
  function pedirEvaluaciones() {
    if (!conEval || !EV()) return;
    const fens = [];
    for (const k of mesasVistas) {
      const [t, mesa] = k.split("|");
      const p = partidas[t] && partidas[t][mesa];
      if (p) fens.push(p.fen);
    }
    EV().pedir(fens);
  }

  function evaluar(si) {
    const antes = conEval;
    conEval = !!si && !!EV();
    if (conEval && !antes) pedirEvaluaciones();
    if (!conEval && antes && EV()) EV().pedir([]);
  }

  // ------------------------------------------------------------- la cuenta regresiva

  // La siguiente ronda, del horario de las bases (MetropolitanoReglas.rondas,
  // con su hora de Costa Rica ya escrita como instante: no depende de la zona
  // de la computadora). Es la hora del horario: si la ronda se atrasa, la
  // cuenta llega a la hora anunciada y pasa a la siguiente.
  function siguiente(t, ahora) {
    if (!R() || typeof R().rondas !== "function") return null;
    const n = ahora == null ? Date.now() : ahora;
    const torneos = t ? [String(t).toUpperCase()] : Object.keys(R().HORARIOS || {});
    let mejor = null;
    for (const k of torneos) {
      for (const r of R().rondas(k)) {
        const ms = new Date(r.inicio).getTime() - n;
        if (ms > 0 && (!mejor || ms < mejor.ms)) mejor = { torneo: k, nombre: r.nombre, numero: r.numero, ms };
      }
    }
    if (!mejor) return null;
    return { torneo: mejor.torneo, torneoNombre: NOMBRE(mejor.torneo), nombre: mejor.nombre, numero: mejor.numero, faltan: Math.ceil(mejor.ms / 1000) };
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
    const p = partidas[t] && partidas[t][mesa];
    if (!p) return null;
    const turno = p.fen.split(" ")[1] === "b" ? "negras" : "blancas";
    const enJuego = !p.resultado || p.resultado === "*";
    let relojes = null;
    if (p.relojes) {
      relojes = { blancas: p.relojes.blancas, negras: p.relojes.negras };
      if (enJuego && relojes[turno] != null) relojes[turno] = Math.max(0, relojes[turno] - (Date.now() - p.desde) / 1000);
    }
    return {
      fen: p.fen, blancas: p.blancas, negras: p.negras, resultado: p.resultado, relojes, turno: enJuego ? turno : null, ultima: p.ultima || null,
      conEval, evaluacion: conEval ? EV().de(p.fen) : null,
      banderas: { blancas: banderaDe(t, p.blancas, p.feds && p.feds.blancas), negras: banderaDe(t, p.negras, p.feds && p.feds.negras) },
      elos: { blancas: eloDe(t, p.blancas, p.elos && p.elos.blancas), negras: eloDe(t, p.negras, p.elos && p.elos.negras) },
    };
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

  return { usar, partida, tabla, rondas, siguiente, fenDe, relojesDe, jugar, evaluar };
})();

/*! rev bfb5bbb0d2d82f9f */
