/**
 * Motores de reglas de las variantes de Juegos que no son ajedrez normal
 * (variante.html, juegos.html):
 *
 *   Variantes.Abrazos  — "Ajedrez de abrazos": nadie captura. Cuando una pieza
 *                        llega a la casilla de una enemiga, las dos se abrazan y
 *                        forman una unidad que pertenece a quien la abrazó y que
 *                        mueve con las reglas de CUALQUIERA de sus piezas. Gana
 *                        quien abraza a la unidad que lleva al rey rival.
 *   Variantes.Camaleon — "Camaleón": cada pieza mueve como la pieza que empieza la
 *                        partida en la columna donde está: a y h como torre, b y g
 *                        como caballo, c y f como alfil, d como dama, e como rey.
 *                        Los peones mueven siempre como peones. Jaque y mate de
 *                        siempre, con esos movimientos.
 *   Variantes.Ciegas   — ajedrez normal (delega en chess.js): la gracia está en la
 *                        pantalla (variante.html), que no muestra las piezas.
 *   Variantes.Vampiro  — "Ajedrez Vampiro": mueve igual que el ajedrez normal
 *                        (delega en chess.js), pero al capturar, la pieza que
 *                        captura se transforma en el tipo de la pieza capturada,
 *                        conservando SU PROPIO color. El rey nunca se transforma
 *                        (si no, dejaría de haber rey y rompería jaque/mate). Si
 *                        un peón corona capturando, gana la transformación de
 *                        Vampiro sobre la corona. No detecta tablas por triple
 *                        repetición (in_threefold_repetition de chess.js
 *                        reconstruye el tablero reproduciendo el historial de
 *                        jugadas, y esa reproducción no sabe nada de estas
 *                        transformaciones — pisaría el tablero real); sí
 *                        detecta jaque mate, ahogado, material insuficiente y
 *                        la regla de 50 jugadas.
 *   Variantes.Volcanes — "Volcanes": ajedrez normal (chess.js) en el que cada 6
 *                        medias jugadas hacen erupción 4 casillas anunciadas,
 *                        se pierde la pieza que esté en cada una y queda lava
 *                        que tapa el paso por 1 o 2 turnos (ver la clase).
 *
 * Todos comparten la misma interfaz, que es la que usa js/variantes-board.js:
 *   load(texto) / serialize()      posición completa como texto (va en game_rooms.fen)
 *   turn()                          "w" | "b"
 *   get(casilla)                    { color, types: ["n","r"], label } o null
 *   movesFrom(casilla)              [{ from, to, promotion? }]
 *   move({from, to, promotion})     { san, gameOver, result } o null si es ilegal
 *   inCheck()                       true si el bando que mueve está en jaque (donde exista)
 *   pieceNames                      nombres en español para lector de pantalla
 *
 * Las jugadas se anotan con letras en español (R rey, D dama, T torre, A alfil,
 * C caballo; el peón sin letra).
 */
(function () {
  "use strict";

  const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
  const LETRA = { k: "R", q: "D", r: "T", b: "A", n: "C", p: "" };
  const NOMBRE = { k: "rey", q: "dama", r: "torre", b: "alfil", n: "caballo", p: "peón" };
  const ORDEN = { k: 0, q: 1, r: 2, b: 3, n: 4, p: 5 };
  const START_BOARD = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";

  function sq(f, r) { return f >= 0 && f < 8 && r >= 1 && r <= 8 ? FILES[f] + r : null; }
  function fileOf(s) { return FILES.indexOf(s[0]); }
  function rankOf(s) { return parseInt(s[1], 10); }
  function otro(c) { return c === "w" ? "b" : "w"; }

  // Tablero FEN (solo la parte de las piezas) → mapa casilla → {type, color}
  function parseBoard(fenBoard) {
    const out = {};
    fenBoard.split("/").forEach((row, i) => {
      const rank = 8 - i;
      let f = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) { f += parseInt(ch, 10); continue; }
        out[FILES[f] + rank] = { type: ch.toLowerCase(), color: ch === ch.toUpperCase() ? "w" : "b" };
        f++;
      }
    });
    return out;
  }
  function boardToFen(board) {
    const rows = [];
    for (let rank = 8; rank >= 1; rank--) {
      let row = "", empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = board[FILES[f] + rank];
        if (!p) { empty++; continue; }
        if (empty) { row += empty; empty = 0; }
        row += p.color === "w" ? p.type.toUpperCase() : p.type;
      }
      if (empty) row += empty;
      rows.push(row);
    }
    return rows.join("/");
  }

  // Casillas alcanzables desde `from` moviendo como `tipo` (sin peones), con
  // `ocupada(sq)` → null | "propia" | "enemiga". Las de deslizamiento se frenan
  // en la primera pieza (y la incluyen si es enemiga).
  function destinos(from, tipo, ocupada) {
    const f = fileOf(from), r = rankOf(from), out = [];
    const desliza = (dirs) => dirs.forEach(([df, dr]) => {
      let x = f + df, y = r + dr;
      while (true) {
        const s = sq(x, y); if (!s) break;
        const o = ocupada(s);
        if (o === "propia") break;
        out.push(s);
        if (o === "enemiga") break;
        x += df; y += dr;
      }
    });
    const saltos = (deltas) => deltas.forEach(([df, dr]) => { const s = sq(f + df, r + dr); if (s && ocupada(s) !== "propia") out.push(s); });
    const ORT = [[1, 0], [-1, 0], [0, 1], [0, -1]], DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
    if (tipo === "r") desliza(ORT);
    else if (tipo === "b") desliza(DIAG);
    else if (tipo === "q") desliza(ORT.concat(DIAG));
    else if (tipo === "n") saltos([[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]);
    else if (tipo === "k") saltos(ORT.concat(DIAG));
    return out;
  }
  // Peón: avances (solo a vacías) y "capturas" diagonales (solo a enemigas).
  function destinosPeon(from, color, ocupada) {
    const f = fileOf(from), r = rankOf(from), dir = color === "w" ? 1 : -1, inicio = color === "w" ? 2 : 7, out = [];
    const uno = sq(f, r + dir);
    if (uno && !ocupada(uno)) {
      out.push(uno);
      const dos = sq(f, r + 2 * dir);
      if (r === inicio && dos && !ocupada(dos)) out.push(dos);
    }
    [[1, dir], [-1, dir]].forEach(([df, dr]) => { const s = sq(f + df, r + dr); if (s && ocupada(s) === "enemiga") out.push(s); });
    return out;
  }
  function ultimaFila(color, s) { return rankOf(s) === (color === "w" ? 8 : 1); }

  /* ======================= CAMALEÓN ======================= */
  const COLUMNA_TIPO = { a: "r", h: "r", b: "n", g: "n", c: "b", f: "b", d: "q", e: "k" };

  class Camaleon {
    constructor() { this.load(Camaleon.START); }
    static get START() { return START_BOARD + " w - - 0 1"; }
    get pieceNames() { return NOMBRE; }
    load(texto) {
      const partes = (texto || Camaleon.START).trim().split(/\s+/);
      this.board = parseBoard(partes[0]);
      this.turno = partes[1] === "b" ? "b" : "w";
      this.numero = parseInt(partes[5], 10) || 1;
      // Medias jugadas sin captura ni avance de peón (la regla de las 50
      // jugadas). Antes iba siempre en 0 y la partida no terminaba nunca.
      this.semi = parseInt(partes[4], 10) || 0;
      this.ultimo = null;
    }
    serialize() { return boardToFen(this.board) + " " + this.turno + " - - " + this.semi + " " + this.numero; }
    // La posición, para la triple repetición: piezas y turno (no hay enroque ni al paso).
    clave() { return boardToFen(this.board) + " " + this.turno; }
    medias() { return this.semi; }
    turn() { return this.turno; }
    get(s) {
      const p = this.board[s]; if (!p) return null;
      const como = p.type === "p" ? "p" : COLUMNA_TIPO[s[0]];
      return { color: p.color, types: [p.type], mueveComo: como,
        label: (p.color === "w" ? "Blanco " : "Negro ") + NOMBRE[p.type] + (como !== p.type ? ", mueve como " + NOMBRE[como] : "") };
    }
    _ocupada(board, color) {
      return (s) => { const p = board[s]; return p ? (p.color === color ? "propia" : "enemiga") : null; };
    }
    _pseudo(board, from) {
      const p = board[from];
      const oc = this._ocupada(board, p.color);
      if (p.type === "p") return destinosPeon(from, p.color, oc);
      return destinos(from, COLUMNA_TIPO[from[0]], oc);
    }
    _atacada(board, s, porColor) {
      for (const from in board) {
        const p = board[from]; if (p.color !== porColor) continue;
        if (p.type === "p") {
          const dir = p.color === "w" ? 1 : -1;
          if (rankOf(s) === rankOf(from) + dir && Math.abs(fileOf(s) - fileOf(from)) === 1) return true;
          continue;
        }
        if (destinos(from, COLUMNA_TIPO[from[0]], this._ocupada(board, p.color)).indexOf(s) !== -1) return true;
      }
      return false;
    }
    _rey(board, color) { for (const s in board) if (board[s].type === "k" && board[s].color === color) return s; return null; }
    _aplicar(board, from, to) {
      const nb = Object.assign({}, board);
      const p = Object.assign({}, nb[from]);
      delete nb[from];
      if (p.type === "p" && ultimaFila(p.color, to)) p.type = "q";
      nb[to] = p;
      return nb;
    }
    _enJaque(board, color) { const k = this._rey(board, color); return !!k && this._atacada(board, k, otro(color)); }
    inCheck() { return this._enJaque(this.board, this.turno); }
    movesFrom(from) {
      const p = this.board[from];
      if (!p || p.color !== this.turno) return [];
      return this._pseudo(this.board, from)
        .filter((to) => !this._enJaque(this._aplicar(this.board, from, to), p.color))
        .map((to) => ({ from, to }));
    }
    allMoves() { const out = []; for (const s in this.board) if (this.board[s].color === this.turno) out.push.apply(out, this.movesFrom(s)); return out; }
    move(m) {
      const legal = this.movesFrom(m.from).find((x) => x.to === m.to);
      if (!legal) return null;
      const p = this.board[m.from], captura = !!this.board[m.to];
      // desambiguación: otra pieza del mismo tipo que también llega
      const otras = Object.keys(this.board).filter((s) => s !== m.from && this.board[s].color === p.color && this.board[s].type === p.type && this.movesFrom(s).some((x) => x.to === m.to));
      let san;
      if (p.type === "p") san = (captura ? m.from[0] + "x" : "") + m.to + (ultimaFila(p.color, m.to) ? "=D" : "");
      else {
        let des = "";
        if (otras.length) des = otras.every((s) => s[0] !== m.from[0]) ? m.from[0] : otras.every((s) => s[1] !== m.from[1]) ? m.from[1] : m.from;
        san = LETRA[p.type] + des + (captura ? "x" : "") + m.to;
      }
      this.semi = p.type === "p" || captura ? 0 : this.semi + 1;
      this.board = this._aplicar(this.board, m.from, m.to);
      if (this.turno === "b") this.numero++;
      this.turno = otro(this.turno);
      const jaque = this.inCheck(), sinJugadas = this.allMoves().length === 0;
      let gameOver = false, result = null, motivo = null;
      if (sinJugadas) { gameOver = true; result = jaque ? (this.turno === "w" ? "black" : "white") : "draw"; san += jaque ? "#" : ""; }
      else if (jaque) san += "+";
      if (!gameOver && this.semi >= 100) { gameOver = true; result = "draw"; motivo = "cincuenta"; }
      this.ultimo = { from: m.from, to: m.to };
      return { san, gameOver, result, captura, motivo };
    }
  }

  /* ======================= ABRAZOS ======================= */
  class Abrazos {
    constructor() { this.load(Abrazos.START); }
    static get START() {
      const b = parseBoard(START_BOARD), u = {};
      for (const s in b) u[s] = { color: b[s].color, types: [b[s].type] };
      return JSON.stringify({ v: 1, t: "w", n: 1, b: Abrazos._compact(u) });
    }
    // "veces" cuenta cuántas piezas originales terminaron fusionadas acá (empieza
    // en 1). Se guarda aparte de "types" porque dos piezas del MISMO tipo se
    // abrazan sin agregar ningún tipo nuevo (p. ej. peón+peón sigue siendo solo
    // "p") — sin este contador, ese abrazo se vería IDÉNTICO a una captura
    // común, tanto en el tablero como para quien lee el estado guardado.
    static _compact(u) {
      const o = {};
      for (const s in u) o[s] = u[s].color + ":" + u[s].types.join("") + ((u[s].veces || 1) > 1 ? ":" + u[s].veces : "");
      return o;
    }
    get pieceNames() { return NOMBRE; }
    load(texto) {
      let d;
      try { d = JSON.parse(texto); } catch (e) { d = null; }
      if (!d || !d.b) d = JSON.parse(Abrazos.START);
      this.board = {};
      for (const s in d.b) {
        const [c, t, v] = d.b[s].split(":");
        this.board[s] = { color: c, types: t.split(""), veces: v ? parseInt(v, 10) : 1 };
      }
      this.turno = d.t === "b" ? "b" : "w";
      this.numero = d.n || 1;
      this.terminado = d.fin || null; // "white" | "black" cuando ya hubo abrazo al rey
      // Medias jugadas sin abrazo ni avance de peón: la regla de las 50 jugadas
      // (el abrazo es la captura de esta variante: tampoco tiene vuelta atrás).
      this.semi = d.s || 0;
      this.ultimo = null;
    }
    serialize() { return JSON.stringify({ v: 1, t: this.turno, n: this.numero, s: this.semi || undefined, b: Abrazos._compact(this.board), fin: this.terminado || undefined }); }
    // La posición, para la triple repetición: las unidades y el turno.
    // Con las casillas ordenadas: el objeto guarda las piezas en el orden en que
    // se movieron, y la misma posición se escribiría distinto.
    clave() { const c = Abrazos._compact(this.board); return this.turno + " " + Object.keys(c).sort().map((k) => k + "=" + c[k]).join(","); }
    medias() { return this.semi; }
    turn() { return this.turno; }
    static tiposOrdenados(types) { return types.slice().sort((a, b) => ORDEN[a] - ORDEN[b]); }
    get(s) {
      const u = this.board[s]; if (!u) return null;
      const t = Abrazos.tiposOrdenados(u.types);
      const nombres = t.map((x) => NOMBRE[x]);
      const veces = u.veces || 1;
      let base = t.length === 1 ? nombres[0] : "unión de " + nombres.slice(0, -1).join(", ") + " y " + nombres[nombres.length - 1];
      // Cuando el abrazo fue entre piezas del mismo tipo, se avisa igual —
      // si no, se ve y se lee exactamente como una captura común.
      if (t.length === 1 && veces > 1) base += " (unión de " + veces + " piezas)";
      const label = (u.color === "w" ? "Blancas: " : "Negras: ") + base;
      return { color: u.color, types: t, veces, label };
    }
    _ocupada(color) { return (s) => { const u = this.board[s]; return u ? (u.color === color ? "propia" : "enemiga") : null; }; }
    inCheck() { return false; }
    movesFrom(from) {
      const u = this.board[from];
      if (!u || u.color !== this.turno || this.terminado) return [];
      const oc = this._ocupada(u.color), set = new Set();
      u.types.forEach((t) => { (t === "p" ? destinosPeon(from, u.color, oc) : destinos(from, t, oc)).forEach((s) => set.add(s)); });
      return Array.from(set).map((to) => ({ from, to }));
    }
    allMoves() { const out = []; for (const s in this.board) if (this.board[s].color === this.turno) out.push.apply(out, this.movesFrom(s)); return out; }
    move(m) {
      if (!this.movesFrom(m.from).some((x) => x.to === m.to)) return null;
      const u = this.board[m.from], destino = this.board[m.to];
      const letras = Abrazos.tiposOrdenados(u.types).map((t) => LETRA[t] || "P").join("");
      let types = u.types.slice(), veces = u.veces || 1, abrazo = false, ganaRey = false;
      if (destino) {
        abrazo = true;
        if (destino.types.indexOf("k") !== -1) ganaRey = true;
        destino.types.forEach((t) => { if (types.indexOf(t) === -1) types.push(t); });
        veces += destino.veces || 1;
      }
      if (types.indexOf("p") !== -1 && ultimaFila(u.color, m.to)) { types = types.filter((t) => t !== "p"); if (types.indexOf("q") === -1) types.push("q"); }
      this.semi = abrazo || u.types.indexOf("p") !== -1 ? 0 : (this.semi || 0) + 1;
      delete this.board[m.from];
      this.board[m.to] = { color: u.color, types, veces };
      const san = letras + m.from + (abrazo ? "♥" : "-") + m.to + (ganaRey ? "#" : "");
      let gameOver = false, result = null, motivo = null;
      if (ganaRey) { gameOver = true; result = u.color === "w" ? "white" : "black"; this.terminado = result; }
      if (this.turno === "b") this.numero++;
      this.turno = otro(this.turno);
      if (!gameOver && this.allMoves().length === 0) { gameOver = true; result = "draw"; }
      if (!gameOver && this.semi >= 100) { gameOver = true; result = "draw"; motivo = "cincuenta"; }
      this.ultimo = { from: m.from, to: m.to };
      return { san, gameOver, result, abrazo, motivo };
    }
  }

  /* ======================= CIEGAS (chess.js) ======================= */
  const EN_A_ES = { K: "R", Q: "D", R: "T", B: "A", N: "C" };
  const ES_A_EN = { R: "K", D: "Q", T: "R", A: "B", C: "N" };
  class Ciegas {
    constructor() { this.game = new Chess(); }
    static get START() { return "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"; }
    get pieceNames() { return NOMBRE; }
    load(fen) { this.game.load(fen || Ciegas.START); }
    serialize() { return this.game.fen(); }
    // La posición, para la triple repetición: la de js/repeticion.js (con la
    // captura al paso solo si de verdad se puede hacer).
    clave() { return window.Repeticion ? Repeticion.clave(this.game) : this.game.fen().split(" ").slice(0, 4).join(" "); }
    medias() { return parseInt(this.game.fen().split(" ")[4], 10) || 0; }
    turn() { return this.game.turn(); }
    get(s) { const p = this.game.get(s); return p ? { color: p.color, types: [p.type], label: (p.color === "w" ? "Blanco " : "Negro ") + NOMBRE[p.type] } : null; }
    inCheck() { return this.game.in_check(); }
    movesFrom(from) { return this.game.moves({ square: from, verbose: true }).map((m) => ({ from: m.from, to: m.to, promotion: m.promotion })); }
    static sanEs(san) { return san.replace(/^[KQRBN]/, (c) => EN_A_ES[c]).replace(/=([QRBN])/, (_, c) => "=" + EN_A_ES[c]); }
    _terminar(mv) {
      let gameOver = false, result = null;
      let motivo = null;
      if (this.game.in_checkmate()) { gameOver = true; result = this.game.turn() === "w" ? "black" : "white"; }
      else if (this.game.in_draw()) {
        gameOver = true; result = "draw";
        if (this.medias() >= 100) motivo = "cincuenta";
        else if (this.game.in_threefold_repetition()) motivo = "repeticion";
      }
      return { san: Ciegas.sanEs(mv.san), sanEn: mv.san, gameOver, result, captura: !!mv.captured, motivo };
    }
    move(m) {
      const mv = this.game.move({ from: m.from, to: m.to, promotion: m.promotion || "q" });
      return mv ? this._terminar(mv) : null;
    }
    // Jugada escrita: algebraica española (Cf3, Rf1 = rey), o casillas (g1f3 / g1-f3).
    moveText(texto) {
      const t = (texto || "").trim().replace(/\s+/g, "").replace(/0-0-0/i, "O-O-O").replace(/0-0/i, "O-O");
      if (!t) return null;
      const coord = t.match(/^([a-h][1-8])-?([a-h][1-8])(?:=?([qrbnQRBNdtacDTAC]))?$/);
      if (coord) {
        let prom = coord[3] ? coord[3].toUpperCase() : null;
        if (prom && ES_A_EN[prom]) prom = ES_A_EN[prom];
        const mv = this.game.move({ from: coord[1], to: coord[2], promotion: prom ? prom.toLowerCase() : "q" });
        return mv ? this._terminar(mv) : null;
      }
      /* Lo escrito en español va primero y SOLO: la R es siempre el rey, como en
         todo el sitio («Rf1» no mueve nunca una torre). Lo que no cambia al
         pasarlo (Nf3, Bb5, e4) se prueba tal cual. */
      const es = t.replace(/^([RDTAC])(?=[a-h1-8x])/, (_, c) => ES_A_EN[c]).replace(/=([DTAC])$/, (_, c) => "=" + ES_A_EN[c]).replace(/=([DTAC])([+#])$/, (_, c, x) => "=" + ES_A_EN[c] + x);
      const intentos = [es];
      for (const s of intentos) {
        const mv = this.game.move(s, { sloppy: true });
        if (mv) return this._terminar(mv);
      }
      return null;
    }
  }

  /* ======================= VAMPIRO (chess.js) ======================= */
  class Vampiro {
    constructor() { this.game = new Chess(); }
    static get START() { return "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"; }
    get pieceNames() { return NOMBRE; }
    load(fen) { this.game.load(fen || Vampiro.START); }
    serialize() { return this.game.fen(); }
    clave() { return Ciegas.prototype.clave.call(this); }
    medias() { return Ciegas.prototype.medias.call(this); }
    turn() { return this.game.turn(); }
    get(s) { const p = this.game.get(s); return p ? { color: p.color, types: [p.type], label: (p.color === "w" ? "Blanco " : "Negro ") + NOMBRE[p.type] } : null; }
    inCheck() { return this.game.in_check(); }
    // Las 4 variantes de corona que chess.js genera para una captura no aplican
    // acá (la transformación de Vampiro las reemplaza a todas por igual): se
    // muestran como una sola jugada, sin elegir corona.
    movesFrom(from) {
      const vistos = new Set(), out = [];
      this.game.moves({ square: from, verbose: true }).forEach((m) => {
        const forzada = !!m.captured;
        const clave = m.to + (forzada ? "" : m.promotion || "");
        if (vistos.has(clave)) return;
        vistos.add(clave);
        out.push({ from: m.from, to: m.to, promotion: forzada ? undefined : m.promotion });
      });
      return out;
    }
    move(m) {
      const mv = this.game.move({ from: m.from, to: m.to, promotion: m.promotion || "q" });
      if (!mv) return null;
      let transformo = false, tipoFinal = mv.piece;
      if (mv.captured && mv.piece !== "k" && mv.captured !== mv.piece) {
        if (this.game.remove(mv.to) && this.game.put({ type: mv.captured, color: mv.color }, mv.to)) {
          transformo = true;
          tipoFinal = mv.captured;
        }
      }
      // El san de chess.js puede traer una corona ("=Q") y un jaque ("+"/"#")
      // que ya no valen tras la transformación: se recalculan desde cero. Y se
      // anota en español (Cf3), como las demás variantes.
      let san = Ciegas.sanEs(mv.san.replace(/=[QRBN]/, "").replace(/[+#]$/, ""));
      if (transformo && LETRA[tipoFinal]) san += "=" + LETRA[tipoFinal];
      const jaqueMate = this.game.in_checkmate();
      const jaque = !jaqueMate && this.game.in_check();
      // No se usa in_draw()/in_threefold_repetition(): esas reconstruyen la
      // posición reproduciendo this.history() desde el arranque, y esa
      // reproducción no sabe nada de la transformación que se acaba de hacer
      // con remove()/put() — "revive" la pieza original y pisa el tablero
      // real (bug real, encontrado y confirmado con una prueba antes de subir
      // esto). Por eso se arma la misma condición a mano con los únicos
      // sub-chequeos que sí leen el tablero actual sin reproducir nada.
      const semiJugadas = parseInt(this.game.fen().split(" ")[4], 10) || 0;
      const tablas = !jaqueMate && (this.game.in_stalemate() || this.game.insufficient_material() || semiJugadas >= 100);
      if (jaqueMate) san += "#";
      else if (jaque) san += "+";
      let gameOver = false, result = null, motivo = null;
      if (jaqueMate) { gameOver = true; result = mv.color === "w" ? "white" : "black"; }
      else if (tablas) { gameOver = true; result = "draw"; if (semiJugadas >= 100) motivo = "cincuenta"; }
      return { san, gameOver, result, captura: !!mv.captured, transformo, tipoFinal, motivo };
    }
  }

  /* ======================= VOLCANES (chess.js) =======================
     Ajedrez normal, pero cada VOLCAN_CADA medias jugadas (la primera, al
     llegar a VOLCAN_PRIMERA) hacen erupción VARIAS casillas a la vez (4, en
     las partidas de ahora) y la pieza que esté en cada una se pierde. Las
     casillas se anuncian VOLCAN_AVISO medias jugadas antes (dos jugadas de
     cada uno), así que siempre hay tiempo de quitarse.
       · Si en un volcán está un REY, ese bando pierde (si están los dos
         reyes, tablas).
       · Si la erupción deja atacado al rey de quien acaba de mover (le quita
         la pieza que lo tapaba), ese rey queda indefenso: pierde. Es como
         dejar el rey en jaque, y estaba anunciado.
       · Lo mismo si la LAVA que lo tapaba se enfría justo después de su
         jugada: también estaba anunciado (motivo "lava").
       · Después de la erupción, cada casilla queda con LAVA 2 o 4 medias
         jugadas (uno o dos turnos de cada uno, sorteado): ninguna pieza puede
         ir ahí mientras tanto, y la lava TAPA EL PASO como si fuera una
         pieza: la torre, el alfil y la dama no la cruzan, el peón no avanza
         dos por encima de ella, y tampoco se ataca a través de ella (un jaque
         por detrás de la lava no es jaque). El caballo salta, como siempre.
         Para eso se juega sobre una «sombra» del tablero (_sombra()): la
         misma posición con un peón propio de quien mueve en cada casilla con
         lava, que tapa igual que una pieza y nadie puede tomar. Un peón y no
         otra pieza porque nunca hace que la anotación de otra jugada cambie
         (Cbd2): un peón no llega a la casilla de una pieza. Las jugadas de
         esos peones se descartan y la posición de verdad (this.game) es la
         de la sombra sin ellos. Por eso también el jaque, el mate y el
         ahogado se miran en la sombra: un rey en jaque cuya única salida es
         la lava está mateado, y chess.js no lo sabe.
     Lo sorteado va en variant_state al crear la partida (sorteo(), ver
     estadoInicial en js/juegos-comun.js): `volcanes` es la lista de grupos
     (la erupción número k usa volcanes[k % largo]) y `lava`, cuántas medias
     jugadas dura la de cada grupo. Las partidas de antes guardaban una lista
     de casillas sueltas, sin lava: se siguen jugando con su regla de
     entonces (un volcán por vez, sin lava). Cuántas medias jugadas van se
     lee del FEN (número de jugada y turno), así que no hace falta la planilla. */
  const VOLCAN_PRIMERA = 10, VOLCAN_CADA = 6, VOLCAN_AVISO = 4;
  const VOLCAN_POR_ERUPCION = 4, VOLCAN_GRUPOS = 24, VOLCAN_LAVA = [2, 4];
  const esCasilla = (s) => typeof s === "string" && /^[a-h][1-8]$/.test(s);
  class Volcanes extends Ciegas {
    constructor() { super(); this.grupos = []; this.lava = []; }
    static get PRIMERA() { return VOLCAN_PRIMERA; }
    static get CADA() { return VOLCAN_CADA; }
    static get AVISO() { return VOLCAN_AVISO; }
    static get POR_ERUPCION() { return VOLCAN_POR_ERUPCION; }
    /* Lo que se guarda en variant_state: VOLCAN_GRUPOS erupciones de
       VOLCAN_POR_ERUPCION casillas distintas de las filas 3 a 6 (el medio del
       tablero), cada una con su lava de 2 o 4 medias jugadas. Dos erupciones
       seguidas (también la última y la primera, que se siguen al dar la
       vuelta) no comparten casilla: así un volcán anunciado nunca cae sobre
       lava que todavía no se enfrió. */
    static sorteo(azar) {
      const rnd = azar || Math.random, todas = [];
      for (let r = 3; r <= 6; r++) for (const f of FILES) todas.push(f + r);
      const volcanes = [], lava = [];
      for (let k = 0; k < VOLCAN_GRUPOS; k++) {
        const prohibidas = new Set((volcanes[k - 1] || []).concat(k === VOLCAN_GRUPOS - 1 ? volcanes[0] : []));
        const libres = todas.filter((s) => !prohibidas.has(s));
        for (let i = libres.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = libres[i]; libres[i] = libres[j]; libres[j] = t; }
        volcanes.push(libres.slice(0, VOLCAN_POR_ERUPCION));
        lava.push(VOLCAN_LAVA[Math.floor(rnd() * VOLCAN_LAVA.length)]);
      }
      return { volcanes, lava };
    }
    static medias(fen) {
      const p = String(fen || "").split(" ");
      return ((parseInt(p[5], 10) || 1) - 1) * 2 + (p[1] === "b" ? 1 : 0);
    }
    configurar(estado) {
      const lista = estado && Array.isArray(estado.volcanes) ? estado.volcanes : [];
      if (lista.every((x) => typeof x === "string")) {
        // Partida de antes: una casilla por erupción y sin lava.
        this.grupos = lista.filter(esCasilla).map((s) => [s]);
        this.lava = [];
      } else {
        this.grupos = lista.map((g) => (Array.isArray(g) ? g.filter(esCasilla) : []));
        const lava = Array.isArray(estado.lava) ? estado.lava : [];
        this.lava = this.grupos.map((_, k) => (VOLCAN_LAVA.indexOf(lava[k]) !== -1 ? lava[k] : 0));
      }
    }
    jugadas() { return Volcanes.medias(this.game.fen()); }
    /* La posición, para la triple repetición: la de chess.js y además en qué
       punto del ciclo de volcanes va la partida. Las mismas piezas con otro
       volcán por venir (o con lava en otro lado) no son la misma posición, así
       que solo se repite cuando el ciclo también coincide. */
    clave() {
      const n = this.jugadas(), ciclo = VOLCAN_CADA * Math.max(this.grupos.length, 1);
      const fase = n < VOLCAN_PRIMERA ? "a" + n : "c" + ((n - VOLCAN_PRIMERA) % ciclo);
      return Ciegas.prototype.clave.call(this) + " " + fase;
    }
    // Qué erupción toca al llegar a `n` medias jugadas (su número en la lista), o -1.
    _grupoEn(n) {
      if (!this.grupos.length || n < VOLCAN_PRIMERA || (n - VOLCAN_PRIMERA) % VOLCAN_CADA) return -1;
      return ((n - VOLCAN_PRIMERA) / VOLCAN_CADA) % this.grupos.length;
    }
    // Las casillas que hacen erupción al llegar a `n` medias jugadas, o null.
    erupcionEn(n) {
      const k = this._grupoEn(n);
      return k === -1 || !this.grupos[k].length ? null : this.grupos[k];
    }
    // La erupción más reciente: { casillas, en (medias jugadas), lava } o null.
    _anterior() {
      const n = this.jugadas();
      if (n < VOLCAN_PRIMERA || !this.grupos.length) return null;
      const en = VOLCAN_PRIMERA + Math.floor((n - VOLCAN_PRIMERA) / VOLCAN_CADA) * VOLCAN_CADA;
      const k = this._grupoEn(en);
      return { casillas: this.grupos[k], en, lava: this.lava[k] || 0 };
    }
    // Los próximos volcanes: { casillas, casilla (la primera), faltan (medias jugadas), anunciado }.
    proximo() {
      if (!this.grupos.length) return null;
      const n = this.jugadas();
      const k = n < VOLCAN_PRIMERA ? 0 : Math.floor((n - VOLCAN_PRIMERA) / VOLCAN_CADA) + 1;
      const en = VOLCAN_PRIMERA + k * VOLCAN_CADA, casillas = this.erupcionEn(en) || [];
      return { casillas, casilla: casillas[0] || null, faltan: en - n, anunciado: en - n <= VOLCAN_AVISO };
    }
    // La última erupción, si fue en esta jugada o la anterior (para marcarla).
    ultima() {
      const a = this._anterior(), n = this.jugadas();
      return a && n - a.en <= 1 ? { casillas: a.casillas, casilla: a.casillas[0], hace: n - a.en } : null;
    }
    // Dónde hay lava ahora: { casillas, faltan (medias jugadas hasta que se enfría) } o null.
    lavaActiva() {
      const a = this._anterior(), n = this.jugadas();
      return a && a.lava && n - a.en < a.lava ? { casillas: a.casillas, faltan: a.en + a.lava - n } : null;
    }
    _enLava(s) { const l = this.lavaActiva(); return !!l && l.casillas.indexOf(s) !== -1; }
    // Lo que el tablero escribe en una casilla (js/variantes-board.js).
    marca(s) {
      const p = this.proximo();
      if (p && p.anunciado && p.casillas.indexOf(s) !== -1) {
        return { emoji: "🌋", cuenta: String(p.faltan),
          texto: "volcán: hace erupción " + (p.faltan === 1 ? "después de la próxima jugada" : "dentro de " + p.faltan + " jugadas") };
      }
      const l = this.lavaActiva();
      if (l && l.casillas.indexOf(s) !== -1) {
        return { emoji: "🔥", cuenta: String(l.faltan),
          texto: "lava: no se puede poner ninguna pieza aquí; se enfría " + (l.faltan === 1 ? "después de la próxima jugada" : "dentro de " + l.faltan + " jugadas") };
      }
      const u = this.ultima();
      if (u && u.casillas.indexOf(s) !== -1) return { emoji: "💥", texto: "aquí acaba de hacer erupción un volcán" };
      return null;
    }
    /* La posición con la lava puesta como peones de `color` (el que mueve, si
       no se dice): tapan el paso y los ataques igual que una pieza. */
    _sombra(color) {
      const l = this.lavaActiva(), c = color || this.game.turn();
      const p = this.game.fen().split(" ");
      if (p[1] !== c) { p[1] = c; p[3] = "-"; }
      /* La captura al paso nunca va a la lava. Y no puede quedar anotada en
         una casilla con lava: ahí va el peón de la sombra, y chess.js genera
         la captura al paso hacia una casilla ocupada y se cae en make_move
         («null.type»). Pasaba con un avance de dos que cruza una casilla que
         hace erupción en esa misma jugada (d7-d5 con volcán en d6). */
      if (l && l.casillas.indexOf(p[3]) !== -1) p[3] = "-";
      const g = new Chess();
      g.load(p.join(" "));
      if (l) l.casillas.forEach((s) => { if (!g.get(s)) g.put({ type: "p", color: c }, s); });
      return g;
    }
    _validas(g) { return g.moves({ verbose: true }).filter((m) => !this._enLava(m.from) && !this._enLava(m.to)); }
    // Ninguna pieza puede quedarse en la lava ni pasar por ella.
    movesFrom(from) {
      if (this._enLava(from)) return [];
      return this._validas(this._sombra()).filter((m) => m.from === from).map((m) => ({ from: m.from, to: m.to, promotion: m.promotion }));
    }
    _hayJugadas() { return this._validas(this._sombra()).length > 0; }
    inCheck() { return this._sombra().in_check(); }
    // Después de quitar una pieza: los enroques y la captura al paso que ya no valen.
    _arreglar() {
      const p = this.game.fen().split(" "), g = this.game;
      const es = (s, t, c) => { const x = g.get(s); return !!x && x.type === t && x.color === c; };
      let enroque = "";
      if (p[2].indexOf("K") !== -1 && es("e1", "k", "w") && es("h1", "r", "w")) enroque += "K";
      if (p[2].indexOf("Q") !== -1 && es("e1", "k", "w") && es("a1", "r", "w")) enroque += "Q";
      if (p[2].indexOf("k") !== -1 && es("e8", "k", "b") && es("h8", "r", "b")) enroque += "k";
      if (p[2].indexOf("q") !== -1 && es("e8", "k", "b") && es("a8", "r", "b")) enroque += "q";
      p[2] = enroque || "-";
      if (p[3] !== "-") {
        const peon = p[3][0] + (p[3][1] === "3" ? "4" : "5");
        if (!es(peon, "p", p[3][1] === "3" ? "w" : "b")) p[3] = "-";
      }
      g.load(p.join(" "));
    }
    // ¿El rey de `color` está atacado, aunque no le toque mover? (la lava tapa)
    _reyAtacado(color) {
      return this._sombra(color).in_check();
    }
    move(m) {
      if (this._enLava(m.from) || this._enLava(m.to)) return null;
      /* La jugada se hace en la sombra (con la lava tapando) y la posición
         de verdad es la que queda, sin los peones de la lava. */
      const lava = this.lavaActiva(), sombra = this._sombra();
      const mv = sombra.move({ from: m.from, to: m.to, promotion: m.promotion || "q" });
      if (!mv) return null;
      if (lava) lava.casillas.forEach((s) => { const x = sombra.get(s); if (x && x.type === "p" && x.color === mv.color) sombra.remove(s); });
      this.game.load(sombra.fen());
      let san = Ciegas.sanEs(mv.san).replace(/[+#]$/, ""), gameOver = false, result = null, erupcion = null, motivo = null;
      /* Tomar al rey solo se puede en una partida que quedó así antes de la
         regla de la lava que se enfría (abajo): ahí termina. Seguir calculando
         no se puede: sin rey, chess.js busca el enroque desde una casilla que
         no existe y se cae («undefined.type»). */
      if (mv.captured === "k") {
        return { san: san + "#", gameOver: true, result: mv.color === "w" ? "white" : "black", captura: true, erupcion, motivo: "lava" };
      }
      const grupo = this.erupcionEn(this.jugadas());
      if (grupo) {
        const casillas = grupo.map((c) => ({ casilla: c, pieza: this.game.get(c) || null }));
        erupcion = { casillas, casilla: casillas[0].casilla, pieza: casillas[0].pieza, rey: false };
        san += " 🌋" + casillas.map((x) => x.casilla + (x.pieza ? "×" + (LETRA[x.pieza.type] || "P") : "")).join(",");
        casillas.forEach((x) => { if (x.pieza) this.game.remove(x.casilla); });
        // La casilla de la captura al paso quedó con lava: ya no se puede tomar
        // al paso (la posición guardada y la de la repetición lo dicen igual).
        const fenErupcion = this.game.fen().split(" ");
        if (this.lavaActiva() && grupo.indexOf(fenErupcion[3]) !== -1) { fenErupcion[3] = "-"; this.game.load(fenErupcion.join(" ")); }
        const reyes = casillas.filter((x) => x.pieza && x.pieza.type === "k").map((x) => x.pieza.color);
        if (reyes.length) {
          gameOver = true; erupcion.rey = "volcan";
          result = reyes.length > 1 ? "draw" : reyes[0] === "w" ? "black" : "white";
        } else if (casillas.some((x) => x.pieza)) {
          this._arreglar();
          if (this._reyAtacado(mv.color)) { gameOver = true; result = mv.color === "w" ? "black" : "white"; erupcion.rey = "expuesto"; }
        }
      }
      // La lava que tapaba al rey de quien movió se enfrió con esta jugada.
      if (!gameOver && lava && !this.lavaActiva() && this._reyAtacado(mv.color)) {
        gameOver = true; result = mv.color === "w" ? "black" : "white"; motivo = "lava";
      }
      if (!gameOver) {
        /* Mate, ahogado y tablas se arman a mano: in_draw() reproduce la
           planilla desde el arranque y no sabe de las piezas que quemó un
           volcán, y in_checkmate() no sabe que no se puede ir a la lava. */
        const jaque = this.inCheck(), sinJugadas = !this._hayJugadas();
        const semi = parseInt(this.game.fen().split(" ")[4], 10) || 0;
        if (jaque) san += sinJugadas ? "#" : "+";
        if (sinJugadas && jaque) { gameOver = true; result = this.game.turn() === "w" ? "black" : "white"; }
        else if (sinJugadas || this.game.insufficient_material() || semi >= 100) { gameOver = true; result = "draw"; if (semi >= 100) motivo = "cincuenta"; }
      }
      return { san, gameOver, result, captura: !!mv.captured, erupcion, motivo };
    }
    // Lo escrito se entiende igual que en Ciegas, pero la jugada pasa por move().
    moveText(texto) {
      const g = this._sombra();
      const mv = Ciegas.prototype.moveText.call({ game: g, _terminar: (x) => x }, texto);
      return mv ? this.move({ from: mv.from, to: mv.to, promotion: mv.promotion }) : null;
    }
  }

  window.Variantes = { Abrazos, Camaleon, Ciegas, Vampiro, Volcanes, LETRA, NOMBRE, COLUMNA_TIPO,
    // Misiones secretas es ajedrez normal (Ciegas, sin esconder nada): la
    // misión la mira js/misiones-secretas.js.
    crear(id) { return id === "abrazos" ? new Abrazos() : id === "camaleon" ? new Camaleon() : id === "vampiro" ? new Vampiro() : id === "volcanes" ? new Volcanes() : new Ciegas(); },
    inicio(id) { return id === "abrazos" ? Abrazos.START : id === "camaleon" ? Camaleon.START : id === "vampiro" ? Vampiro.START : Ciegas.START; } };
})();

/*! rev bfb5bbb0d2d82f9f */
