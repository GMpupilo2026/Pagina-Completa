// Generado por herramientas/defensa-mate-armar.js a partir de js/tipos-reglas.js y js/tipos-reglas-mas.js y herramientas/lib/finales-dtm.js y herramientas/lib/kpk.js.
// No se edita a mano. Ver la cabecera del script.
// ===== js/tipos-reglas.js =====
/* Las reglas de los Tipos de entrenamiento (entreno/tipos.html), sin DOM.
 *
 * Las usan tres lugares y por eso viven aparte: la página del alumno, el panel
 * del profesor en la clase en vivo (sesion.html) y los verificadores en Node
 * (herramientas/verificar-tipos.js). Lo que se comprueba es la regla que juega
 * el alumno, no una copia.
 *
 * Todo lo que necesita chess.js lo recibe como parámetro (`Chess`): en el
 * navegador es window.Chess y en Node el require("chess.js").Chess.
 */
(function (raiz) {
  "use strict";

  const FILAS = "abcdefgh";
  const NOMBRE = { p: "peón", n: "caballo", b: "alfil", r: "torre", q: "dama", k: "rey" };
  const NOMBRE_MAY = { p: "Peón", n: "Caballo", b: "Alfil", r: "Torre", q: "Dama", k: "Rey" };
  const LETRA_ES = { K: "R", Q: "D", R: "T", B: "A", N: "C" };
  const COLOR = { w: "blancas", b: "negras" };
  const REY = { w: "rey blanco", b: "rey negro" };
  const otro = (c) => (c === "w" ? "b" : "w");

  function sq(i) { return FILAS[i & 7] + ((i >> 3) + 1); }
  function idx(s) { return (+s[1] - 1) * 8 + FILAS.indexOf(s[0]); }

  /* FEN → 64 casillas ({t, c} o null), índice 0 = a1. */
  function tablero(fen) {
    const out = new Array(64).fill(null);
    const filas = fen.split(" ")[0].split("/");
    for (let r = 0; r < 8; r++) {
      let f = 0;
      for (const ch of filas[r]) {
        if (/\d/.test(ch)) { f += +ch; continue; }
        out[(7 - r) * 8 + f] = { t: ch.toLowerCase(), c: ch === ch.toUpperCase() ? "w" : "b" };
        f++;
      }
    }
    return out;
  }
  function colocacion(tab) {
    const filas = [];
    for (let r = 7; r >= 0; r--) {
      let s = "", vacias = 0;
      for (let f = 0; f < 8; f++) {
        const p = tab[r * 8 + f];
        if (!p) { vacias++; continue; }
        if (vacias) { s += vacias; vacias = 0; }
        s += p.c === "w" ? p.t.toUpperCase() : p.t;
      }
      if (vacias) s += vacias;
      filas.push(s);
    }
    return filas.join("/");
  }
  /* Para quien no ve (Modo Adaptado o cuenta ciega), la jugada en palabras
     («caballo felix 3»), la de ComandosTablero en todo el sitio; para los
     demás, en algebraica española. Sin página (los generadores y los
     verificadores en Node) siempre la española. */
  function paraQuienNoVe() {
    const doc = raiz.document && raiz.document.documentElement;
    return !!(doc && doc.classList && (doc.classList.contains("adaptive-mode") || doc.classList.contains("modo-ciego"))
      && raiz.ComandosTablero && raiz.ComandosTablero.jugadaParaMostrar);
  }
  function sanEs(san) {
    if (paraQuienNoVe()) return raiz.ComandosTablero.jugadaParaMostrar(String(san));
    return String(san).replace(/^[KQRBN]/, (c) => LETRA_ES[c]).replace(/=([QRBN])/, (_, c) => "=" + LETRA_ES[c]).replace(/^O-O-O/, "0-0-0").replace(/^O-O/, "0-0");
  }

  /* ¿Tiene sentido la cantidad de piezas de un bando? (8 peones como mucho, y
     cada pieza de más que las del principio necesita un peón que coronó). */
  function materialPosible(tab, c) {
    const n = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
    tab.forEach((x) => { if (x && x.c === c) n[x.t]++; });
    if (n.k !== 1 || n.p > 8) return false;
    const extra = Math.max(0, n.q - 1) + Math.max(0, n.r - 2) + Math.max(0, n.b - 2) + Math.max(0, n.n - 2);
    return n.p + extra <= 8;
  }

  /* =====================================================================
   * El Detective: ¿qué jugada se acaba de hacer?
   *
   * Una opción es {p, de, a, tipo}: tipo "normal", "corona" (en `a` está la
   * pieza coronada y en `de` había un peón), "enroque" (p = "k", de/a del rey)
   * o "alpaso". Es POSIBLE si existe una posición anterior legal —con o sin
   * una pieza capturada en `a`— desde la que esa jugada lleva exactamente a
   * la posición que se ve. Legal quiere decir, sobre todo, que el rey del
   * bando que ahora mueve NO estuviera en jaque antes: le tocaba al otro.
   * ===================================================================== */
  function retro(Chess, fenQ, op) {
    const partes = fenQ.split(" ");
    const turnoQ = partes[1];
    const mueve = otro(turnoQ);          // quien hizo la última jugada
    const Q = tablero(fenQ);
    const pa = Q[idx(op.a)];
    const res = (posible, motivo, antes) => ({ posible, motivo, antes: antes || null });
    if (!pa || pa.c !== mueve) return res(false, "no-esta");
    if (Q[idx(op.de)] && !(op.tipo === "enroque")) return res(false, "ocupada");

    // Posiciones anteriores candidatas.
    const bases = [];
    const P = Q.slice();
    if (op.tipo === "normal") {
      if (pa.t !== op.p) return res(false, "no-esta");
      P[idx(op.a)] = null; P[idx(op.de)] = { t: op.p, c: mueve };
      const capturas = [null, "q", "r", "b", "n", "p"];
      const filaA = +op.a[1];
      capturas.forEach((t) => {
        if (t === "p" && (filaA === 1 || filaA === 8)) return;
        const X = P.slice();
        if (t) X[idx(op.a)] = { t, c: turnoQ };
        bases.push({ tab: X, castling: "-", ep: "-", mov: { from: op.de, to: op.a } });
      });
    } else if (op.tipo === "corona") {
      if (pa.t === "p" || pa.t === "k" || pa.t !== op.p) return res(false, "no-esta");
      P[idx(op.a)] = null; P[idx(op.de)] = { t: "p", c: mueve };
      [null, "q", "r", "b", "n"].forEach((t) => {
        const X = P.slice();
        if (t) X[idx(op.a)] = { t, c: turnoQ };
        bases.push({ tab: X, castling: "-", ep: "-", mov: { from: op.de, to: op.a, promotion: op.p } });
      });
    } else if (op.tipo === "enroque") {
      if (pa.t !== "k") return res(false, "no-esta");
      const fila = mueve === "w" ? "1" : "8";
      const corto = op.a[0] === "g";
      const torreHoy = (corto ? "f" : "d") + fila, torreAntes = (corto ? "h" : "a") + fila;
      const t = Q[idx(torreHoy)];
      if (op.de !== "e" + fila || op.a !== (corto ? "g" : "c") + fila || !t || t.t !== "r" || t.c !== mueve) return res(false, "no-esta");
      if (Q[idx(op.de)] || Q[idx(torreAntes)]) return res(false, "ocupada");
      P[idx(op.a)] = null; P[idx(torreHoy)] = null;
      P[idx(op.de)] = { t: "k", c: mueve }; P[idx(torreAntes)] = { t: "r", c: mueve };
      const derecho = corto ? "k" : "q";
      bases.push({ tab: P, castling: mueve === "w" ? derecho.toUpperCase() : derecho, ep: "-", mov: { from: op.de, to: op.a } });
    } else if (op.tipo === "alpaso") {
      if (pa.t !== "p") return res(false, "no-esta");
      const capt = op.a[0] + op.de[1];
      if (Q[idx(capt)]) return res(false, "ocupada");
      P[idx(op.a)] = null; P[idx(op.de)] = { t: "p", c: mueve }; P[idx(capt)] = { t: "p", c: turnoQ };
      bases.push({ tab: P, castling: "-", ep: op.a, mov: { from: op.de, to: op.a } });
    } else return res(false, "no-esta");

    let motivo = "ilegal";
    const colQ = colocacion(Q);
    for (const b of bases) {
      if (!materialPosible(b.tab, turnoQ) || !materialPosible(b.tab, mueve)) { if (motivo === "ilegal") motivo = "material"; continue; }
      const col = colocacion(b.tab);
      // 1) el rey del que ahora mueve no podía estar en jaque antes
      const g1 = new Chess();
      if (!g1.load(col + " " + turnoQ + " - - 0 1")) continue;
      if (g1.in_check()) { motivo = "jaque-antes"; continue; }
      // 2) la jugada tenía que ser legal y dar exactamente lo que se ve
      const g = new Chess();
      if (!g.load(col + " " + mueve + " " + b.castling + " " + b.ep + " 0 1")) continue;
      const m = g.move(b.mov);
      if (!m) { if (motivo !== "jaque-antes") motivo = "ilegal"; continue; }
      if (g.fen().split(" ")[0] !== colQ) continue;
      return res(true, "", col + " " + mueve + " " + b.castling + " " + b.ep + " 0 1");
    }
    return res(false, motivo);
  }

  /* Todas las jugadas que, mirando solo cómo se mueven las piezas, podrían
     haber llevado a esta posición. Sin decidir si son legales: eso es retro(). */
  function candidatasRetro(fenQ) {
    const Q = tablero(fenQ);
    const mueve = otro(fenQ.split(" ")[1]);
    const out = [];
    const vacia = (i) => i >= 0 && i < 64 && !Q[i];
    const dirs = { r: [[1, 0], [-1, 0], [0, 1], [0, -1]], b: [[1, 1], [1, -1], [-1, 1], [-1, -1]] };
    dirs.q = dirs.r.concat(dirs.b);
    for (let i = 0; i < 64; i++) {
      const p = Q[i];
      if (!p || p.c !== mueve) continue;
      const f = i & 7, r = i >> 3;
      const add = (j, tipo, pp) => out.push({ p: pp || p.t, de: sq(j), a: sq(i), tipo: tipo || "normal" });
      if (p.t === "n" || p.t === "k") {
        const saltos = p.t === "n" ? [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]
          : [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
        saltos.forEach(([df, dr]) => {
          const nf = f + df, nr = r + dr;
          if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8 && vacia(nr * 8 + nf)) add(nr * 8 + nf);
        });
      } else if (p.t === "p") {
        const atras = mueve === "w" ? -1 : 1;
        const r1 = r + atras;
        if (r1 >= 1 && r1 <= 6) {
          if (vacia(r1 * 8 + f)) {
            add(r1 * 8 + f);
            const r2 = r + 2 * atras;
            if ((mueve === "w" ? r === 3 : r === 4) && vacia(r2 * 8 + f)) add(r2 * 8 + f);
          }
          [-1, 1].forEach((df) => {
            const nf = f + df;
            if (nf < 0 || nf > 7 || !vacia(r1 * 8 + nf)) return;
            add(r1 * 8 + nf);
            // al paso: el peón capturado estaba al lado del de origen
            if ((mueve === "w" ? r === 5 : r === 2) && vacia(r1 * 8 + f)) add(r1 * 8 + nf, "alpaso");
          });
        }
      } else {
        dirs[p.t].forEach(([df, dr]) => {
          let nf = f + df, nr = r + dr;
          while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8 && vacia(nr * 8 + nf)) { add(nr * 8 + nf); nf += df; nr += dr; }
        });
        // coronación: la pieza en la última fila pudo haber sido un peón
        if (p.t !== "k" && (mueve === "w" ? r === 7 : r === 0)) {
          const r1 = mueve === "w" ? 6 : 1;
          [-1, 0, 1].forEach((df) => {
            const nf = f + df;
            if (nf >= 0 && nf < 8 && vacia(r1 * 8 + nf)) add(r1 * 8 + nf, "corona");
          });
        }
      }
      if (p.t === "k") {
        const fila = mueve === "w" ? 0 : 7;
        if (r === fila && (f === 6 || f === 2)) out.push({ p: "k", de: "e" + (fila + 1), a: sq(i), tipo: "enroque" });
      }
    }
    return out;
  }

  function etiquetaRetro(op) {
    if (op.tipo === "enroque") return op.a[0] === "g" ? "Enroque corto (0-0)" : "Enroque largo (0-0-0)";
    if (op.tipo === "corona") return "Un peón de " + op.de + " coronó " + (op.p === "q" ? "dama" : NOMBRE[op.p]) + " en " + op.a;
    if (op.tipo === "alpaso") return "Peón de " + op.de + " capturó al paso en " + op.a;
    return NOMBRE_MAY[op.p] + " de " + op.de + " a " + op.a;
  }
  function claveRetro(op) { return [op.tipo, op.p, op.de, op.a].join(":"); }

  function explicacionRetro(motivo, turnoQ) {
    const mueve = otro(turnoQ);
    if (motivo === "jaque-antes") return "Imposible: antes de esa jugada el " + REY[turnoQ] + " ya habría estado en jaque, con las " + COLOR[mueve] + " por mover. Un jaque así nunca queda sin atender.";
    if (motivo === "ilegal") return "Imposible: esa jugada no era legal en la posición de antes (la pieza estaba clavada o el camino, cerrado).";
    if (motivo === "material") return "Imposible: para eso haría falta más material del que puede tener un bando.";
    return "Imposible: esa jugada no pudo dejar el tablero así.";
  }

  /* =====================================================================
   * ¿Qué quiere el rival?  La jugada que se busca es la del RIVAL.
   * Cuenta si es la de la solución, o cualquier mate cuando se promete mate.
   * ===================================================================== */
  function amenazaAcertada(Chess, item, mov) {
    const g = new Chess(item.fenRival);
    const m = g.move(mov);
    if (!m) return { legal: false, ok: false };
    const ok = m.san === item.amenaza || (item.mate === 1 && g.in_checkmate());
    return { legal: true, ok, san: m.san };
  }

  /* =====================================================================
   * Descarte: cuáles de las candidatas pierden. Se compara el conjunto.
   * ===================================================================== */
  function corregirDescarte(item, tachadas) {
    const set = new Set(tachadas);
    const filas = item.candidatas.map((c) => ({
      san: c.san, pierde: c.pierde, tachada: set.has(c.san),
      bien: c.pierde === set.has(c.san),
    }));
    return { filas, aciertos: filas.filter((f) => f.bien).length, total: filas.length, perfecto: filas.every((f) => f.bien) };
  }

  /* =====================================================================
   * La balanza: la aguja va de −5 a +5 (a favor de las blancas si es +).
   * El motor también se recorta a ±5: más que eso ya es «decisivo».
   * ===================================================================== */
  function recortar(v) { return Math.max(-5, Math.min(5, v)); }
  function puntosBalanza(estimado, real) {
    const e = recortar(estimado), r = recortar(real);
    const dif = Math.abs(e - r);
    const mismoLado = (e > 0.5 && r > 0.5) || (e < -0.5 && r < -0.5) || (Math.abs(e) <= 0.5 && Math.abs(r) <= 0.5);
    let estrellas = dif <= 0.75 ? 3 : dif <= 1.5 ? 2 : dif <= 3 ? 1 : 0;
    // del lado equivocado nunca es un acierto, aunque la distancia sea corta
    if (!mismoLado && Math.abs(r) > 1) estrellas = 0;
    return { diferencia: Math.round(dif * 10) / 10, estrellas, acierto: estrellas >= 2 };
  }
  function veredictoBalanza(v) {
    const a = Math.abs(v), lado = v > 0 ? "las blancas" : "las negras";
    if (a <= 0.5) return "igualdad";
    if (a <= 1.5) return "ventaja leve de " + lado;
    if (a <= 3) return "ventaja clara de " + lado;
    return "ventaja decisiva de " + lado;
  }
  function numeroBalanza(v) {
    const r = Math.round(v * 10) / 10;
    return (r > 0 ? "+" : r < 0 ? "−" : "") + Math.abs(r).toFixed(1).replace(".", ",");
  }

  /* =====================================================================
   * Fotografía: comparar el tablero reconstruido con el de verdad.
   * `colocado` es {casilla: "wq" | "bn" | …}.
   * ===================================================================== */
  function compararFoto(fen, colocado) {
    const real = tablero(fen);
    let aciertos = 0; const faltan = [], sobran = [], cambiadas = [];
    for (let i = 0; i < 64; i++) {
      const s = sq(i), r = real[i], c = colocado[s];
      const cr = r ? r.c + r.t : null;
      if (cr && c === cr) aciertos++;
      else if (cr && !c) faltan.push(s);
      else if (!cr && c) sobran.push(s);
      else if (cr && c) cambiadas.push(s);
    }
    const total = real.filter(Boolean).length;
    return { aciertos, total, faltan, sobran, cambiadas, errores: faltan.length + sobran.length + cambiadas.length };
  }
  /* «Rg1 Tf1 a2 b2» → piezas de UN color. La letra va en castellano (R, D, T,
     A, C) o sin letra para el peón; también entiende la inglesa (K Q R B N)
     cuando no choca: la R castellana es rey. */
  function leerPiezas(texto, color) {
    const out = {}, malas = [];
    const mapa = { R: "k", D: "q", T: "r", A: "b", C: "n", P: "p", K: "k", Q: "q", B: "b", N: "n" };
    String(texto || "").split(/[\s,;]+/).filter(Boolean).forEach((tok) => {
      const m = /^([RDTACPKQBN]?)([a-h])([1-8])$/i.exec(tok.trim());
      if (!m) { malas.push(tok); return; }
      const letra = m[1] ? m[1].toUpperCase() : "P";
      const t = mapa[letra];
      if (!t) { malas.push(tok); return; }
      out[m[2].toLowerCase() + m[3]] = color + t;
    });
    return { piezas: out, malas };
  }
  function estrellasFoto(errores, total) {
    if (errores === 0) return 3;
    if (errores <= Math.max(1, Math.round(total / 10))) return 2;
    if (errores <= Math.max(2, Math.round(total / 4))) return 1;
    return 0;
  }

  /* =====================================================================
   * Con lo justo: el rey negro se defiende solo.
   *
   * No juega perfecto (para eso haría falta la tabla entera en el navegador):
   * juega como un rival con malas intenciones, mirando una jugada suya y la
   * respuesta blanca. Si puede comerse una pieza suelta, se la come (así el
   * alumno aprende a no regalarla); si no, busca quedarse con casillas, lejos
   * del borde —y, contra alfil y caballo, de las esquinas del color del
   * alfil—, y huye de los mates que se ven venir. Si el alumno lo ahoga, son
   * tablas.
   * El número de jugadas mínimo de cada posición sí es exacto: lo calculó
   * herramientas/lib/finales-dtm.js contra la MEJOR defensa.
   * ===================================================================== */
  function defensaRey(Chess, fen) {
    const g = new Chess(fen);
    const movs = g.moves({ verbose: true });
    if (!movs.length) return null;
    const tab = tablero(fen);
    let colorAlfil = null;
    tab.forEach((p, i) => { if (p && p.c === "w" && p.t === "b") colorAlfil = ((i & 7) + (i >> 3)) % 2; });
    const hayCaballo = tab.some((p) => p && p.c === "w" && p.t === "n");
    const esquinas = [0, 7, 56, 63].filter((e) => colorAlfil !== null && (((e & 7) + (e >> 3)) % 2) === colorAlfil);
    /* Qué tan bien está el rey negro, con negras al mover: el mate es lo peor,
       el ahogado lo mejor (son tablas); si no, cuantas más casillas tenga y más
       lejos esté del borde (y de las esquinas que matan), mejor. */
    function valor() {
      if (g.in_checkmate()) return -1000;
      if (g.in_stalemate() || g.insufficient_material()) return 1000;
      const t = tablero(g.fen());
      const k = t.findIndex((p) => p && p.t === "k" && p.c === "b");
      const f = k & 7, r = k >> 3;
      let v = 3 * g.moves().length + 10 * Math.min(f, 7 - f, r, 7 - r);
      if (hayCaballo && esquinas.length) v += 4 * Math.min.apply(null, esquinas.map((e) => Math.max(Math.abs((e & 7) - f), Math.abs((e >> 3) - r))));
      return v;
    }
    /* Mira una jugada y la mejor respuesta blanca (dos medias jugadas): así no
       se mete solo en una red de mate que se ve a simple vista. */
    let mejor = null, mejorV = -Infinity;
    movs.forEach((m) => {
      g.move(m);
      let v;
      if (m.captured) v = 5000;                        // una pieza suelta: se la come
      else {
        v = Infinity;
        g.moves().forEach((w) => { g.move(w); v = Math.min(v, valor()); g.undo(); });
      }
      g.undo();
      if (v > mejorV) { mejorV = v; mejor = m; }
    });
    return mejor;
  }
  function estrellasFinal(jugadas, minimo) {
    if (jugadas <= minimo + 3) return 3;
    if (jugadas <= minimo + 12) return 2;
    return 1;
  }

  const TiposReglas = {
    tablero, colocacion, sq, idx, sanEs, otro, NOMBRE, COLOR, materialPosible,
    retro, candidatasRetro, etiquetaRetro, claveRetro, explicacionRetro,
    amenazaAcertada, corregirDescarte,
    puntosBalanza, veredictoBalanza, numeroBalanza, recortar,
    compararFoto, leerPiezas, estrellasFoto,
    defensaRey, estrellasFinal,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = TiposReglas;
  else raiz.TiposReglas = TiposReglas;
})(typeof window !== "undefined" ? window : globalThis);


// ===== js/tipos-reglas-mas.js =====
/* Las reglas de los Tipos de entrenamiento 8 a 14, sin DOM: el Barrido,
 * Intercambios, Conteo, Constrúyela tú, la Ruta segura y Rey y peón. (Adivina la jugada
 * del maestro y ¿Qué apertura es? no necesitan reglas propias: se corrigen
 * comparando jugadas o nombres.)
 *
 * Mismo contrato que js/tipos-reglas.js, del que usa las utilidades: lo cargan
 * la página, la clase en vivo y los verificadores en Node, y todo lo que pide
 * chess.js lo recibe como parámetro. Las definiciones de acá SON las del
 * ejercicio: el generador arma los bancos con estas mismas funciones y el
 * verificador las vuelve a correr, así que la respuesta que corrige la página
 * no puede separarse de la que se comprobó.
 */
(function (raiz) {
  "use strict";
  const R = typeof module !== "undefined" && module.exports ? require("./tipos-reglas.js") : raiz.TiposReglas;
  const VALOR = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
  const otro = R.otro;

  function conTurno(fen, turno) {
    const p = fen.split(" ");
    return [p[0], turno, p[2] || "-", "-", p[4] || "0", p[5] || "1"].join(" ");
  }
  function cargar(Chess, fen) { const g = new Chess(); return g.load(fen) ? g : null; }

  /* Casillas que ATACA un bando (no cuenta avances de peón), sobre un tablero
     de 64 (R.tablero). `sin` es una casilla que se hace de cuenta que está
     vacía (la pieza que se va a mover no tapa nada). */
  const DIRS = { r: [[1, 0], [-1, 0], [0, 1], [0, -1]], b: [[1, 1], [1, -1], [-1, 1], [-1, -1]] };
  DIRS.q = DIRS.r.concat(DIRS.b);
  const SALTOS = { n: [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]],
    k: [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] };
  function atacadas(tab, color, sin) {
    const out = new Set();
    const ocup = (i) => i !== sin && !!tab[i];
    tab.forEach((p, i) => {
      if (!p || p.c !== color || i === sin) return;
      const f = i & 7, r = i >> 3;
      const en = (df, dr) => { const nf = f + df, nr = r + dr; return nf >= 0 && nf < 8 && nr >= 0 && nr < 8 ? nr * 8 + nf : -1; };
      if (p.t === "p") {
        const d = color === "w" ? 1 : -1;
        [-1, 1].forEach((df) => { const j = en(df, d); if (j >= 0) out.add(j); });
      } else if (p.t === "n" || p.t === "k") {
        SALTOS[p.t].forEach(([df, dr]) => { const j = en(df, dr); if (j >= 0) out.add(j); });
      } else {
        DIRS[p.t].forEach(([df, dr]) => {
          let k = 1, j;
          while ((j = en(df * k, dr * k)) >= 0) { out.add(j); if (ocup(j)) break; k++; }
        });
      }
    });
    return out;
  }

  /* Qué piezas de `color` atacan DIRECTO la casilla i (sin saltar nada). */
  function atacantes(tab, color, i) {
    const out = [];
    tab.forEach((p, j) => {
      if (!p || p.c !== color || j === i) return;
      const solo = tab.map((x, k) => (k === j ? x : (x && k !== i ? { t: "x", c: "x" } : null)));
      // un tablero con esa pieza y todo lo demás como obstáculo neutro
      if (atacadas(solo.map((x) => (x && x.t === "x" ? { t: "p", c: "z" } : x)), color).has(i)) out.push(j);
    });
    return out;
  }

  /* ===================================================================
   * El Barrido: todos los jaques, todas las capturas y todas las amenazas.
   *
   * Las tres clases no se pisan: un jaque que además captura es JAQUE; una
   * captura sin jaque es CAPTURA; y una AMENAZA es una jugada tranquila (sin
   * jaque ni captura) después de la cual el bando que movió ataca una pieza
   * rival —que no sea el rey— que antes no atacaba así: sin defensa, o de más
   * valor que la pieza que la ataca. Descubiertas incluidas.
   * =================================================================== */
  function amenazados(Chess, fen, color) {
    // casillas de piezas rivales amenazadas por `color` en esta posición
    const tab = R.tablero(fen);
    const suyas = atacadas(tab, color);
    const defendidas = atacadas(tab, otro(color));
    const out = new Set();
    // el valor del atacante más barato de cada casilla
    const g = cargar(Chess, conTurno(fen, color));
    if (!g) return out;
    const barato = {};
    g.moves({ verbose: true, legal: false }).forEach((m) => {
      if (!m.captured) return;
      const v = VALOR[m.piece];
      if (!(m.to in barato) || v < barato[m.to]) barato[m.to] = v;
    });
    tab.forEach((p, i) => {
      if (!p || p.c === color || p.t === "k" || !suyas.has(i)) return;
      const s = R.sq(i);
      if (!defendidas.has(i) || (barato[s] !== undefined && barato[s] < VALOR[p.t])) out.add(s);
    });
    return out;
  }
  function barrido(Chess, fen) {
    const g = new Chess(fen);
    const yo = g.turn();
    const antes = amenazados(Chess, fen, yo);
    const res = { jaques: [], capturas: [], amenazas: [] };
    g.moves({ verbose: true }).forEach((m) => {
      if (/[+#]/.test(m.san)) { res.jaques.push(m.san); return; }
      if (m.captured) { res.capturas.push(m.san); return; }
      g.move(m);
      const despues = amenazados(Chess, g.fen(), yo);
      g.undo();
      for (const s of despues) if (!antes.has(s)) { res.amenazas.push(m.san); return; }
    });
    return res;
  }
  function corregirBarrido(esperadas, dadas) {
    const set = new Set(esperadas), vistas = new Set();
    const bien = [], mal = [];
    dadas.forEach((s) => { if (vistas.has(s)) return; vistas.add(s); (set.has(s) ? bien : mal).push(s); });
    const faltan = esperadas.filter((s) => !vistas.has(s));
    let estrellas = 0;
    if (!faltan.length && !mal.length) estrellas = 3;
    else if (faltan.length <= 1 && !mal.length) estrellas = 2;
    else if (bien.length * 2 >= esperadas.length && mal.length <= 1) estrellas = 1;
    return { bien, mal, faltan, estrellas };
  }

  /* ===================================================================
   * Intercambios: la cadena de capturas en UNA casilla.
   *
   * Cada bando captura siempre con la pieza de menos valor que PUEDA capturar
   * legalmente (una pieza clavada no puede). La primera captura la hace quien
   * mueve; de ahí en adelante cada uno puede seguir o parar, y para cuando
   * seguir le cuesta. El resultado es lo que gana (o pierde) quien empezó, en
   * peones: 1 el peón, 3 caballo y alfil, 5 la torre, 9 la dama.
   * =================================================================== */
  function intercambio(Chess, fen, casilla) {
    const g = new Chess(fen);
    const inicio = g.turn();
    const tab0 = R.tablero(fen);
    const ic = R.idx(casilla);
    const objetivo = tab0[ic];
    if (!objetivo || objetivo.c === inicio) return null;
    // quién ataca de entrada la casilla (de los dos bandos): el que entra
    // después sin estar acá, entró por rayos X
    const iniciales = { w: new Set(atacantes(tab0, "w", ic)), b: new Set(atacantes(tab0, "b", ic)) };
    const pasos = [];
    let rayos = false, clavada = false, corona = false, alPaso = false;
    for (let n = 0; n < 32; n++) {
      const legales = g.moves({ verbose: true }).filter((m) => m.to === casilla && m.captured);
      // una pieza que ataca la casilla y no puede capturar: está clavada
      const tabN = R.tablero(g.fen());
      atacantes(tabN, g.turn(), ic).forEach((j) => {
        if (tabN[j].t !== "k" && !legales.some((l) => l.from === R.sq(j))) clavada = true;
      });
      if (!legales.length) break;
      legales.sort((a, b) => VALOR[a.piece] - VALOR[b.piece] || (a.from < b.from ? -1 : 1));
      const m = legales[0];
      if (m.promotion) corona = true;
      if (m.flags.includes("e")) alPaso = true;
      if (!iniciales[g.turn()].has(R.idx(m.from))) rayos = true;
      pasos.push({ san: m.san, pieza: m.piece, color: g.turn(), gana: VALOR[m.captured] });
      g.move(m);
    }
    if (!pasos.length) return null;
    // de atrás para adelante: cada uno sigue solo si le conviene
    const S = new Array(pasos.length);
    for (let i = pasos.length - 1; i >= 0; i--) S[i] = pasos[i].gana - (i + 1 < pasos.length ? Math.max(0, S[i + 1]) : 0);
    let hasta = 1;
    while (hasta < pasos.length && S[hasta] > 0) hasta++;
    return { valor: S[0], pasos, jugadas: pasos.slice(0, hasta).map((p) => p.san), rayos, clavada, corona, alPaso };
  }
  /* «las negras ganan 1 punto», «las blancas pierden 3 puntos», «queda igual». */
  function textoIntercambio(v, color) {
    if (v === 0) return "queda igual";
    const n = Math.abs(v);
    return "las " + R.COLOR[color] + (v > 0 ? " ganan " : " pierden ") + n + (n === 1 ? " punto" : " puntos");
  }

  /* ===================================================================
   * Constrúyela tú: poner UNA pieza para que pase algo.
   *
   *   mate-ya      la pieza puesta da jaque mate ahora mismo;
   *   tenedor    un caballo que ataca a la vez dos piezas grandes (rey, dama,
   *                torre, o una pieza menor sin defensa) y que no se puede comer;
   *   clavada      una pieza de largo alcance que clava una pieza rival contra
   *                su rey, sin dar jaque y sin que se la puedan comer;
   *   mate-en-1    después de ponerla, el bando que la puso tiene mate en 1;
   *   quitar-mate  una pieza del bando que se defiende, puesta para que el
   *                rival ya no tenga mate en 1.
   * Vale cualquier casilla que cumpla: se comprueba jugando, no contra una
   * lista.
   * =================================================================== */
  function tieneMateEn1(g) {
    return g.moves().some((m) => { g.move(m); const e = g.in_checkmate(); g.undo(); return e; });
  }
  function construye(Chess, item, casilla) {
    const tab = R.tablero(item.fen);
    const i = R.idx(casilla);
    if (!/^[a-h][1-8]$/.test(casilla)) return { ok: false, motivo: "Esa no es una casilla." };
    if (tab[i]) return { ok: false, motivo: "Esa casilla ya está ocupada." };
    const color = item.pieza[0], tipo = item.pieza[1];
    if (tipo === "p" && (casilla[1] === "1" || casilla[1] === "8")) return { ok: false, motivo: "Un peón no puede estar en la primera ni en la última fila." };
    const B = tab.slice(); B[i] = { t: tipo, c: color };
    if (!R.materialPosible(B, color)) return { ok: false, motivo: "Con esa pieza de más, ese bando tendría más material del posible." };
    const obj = item.objetivo;
    // quién mueve después de ponerla
    const turno = obj === "mate-en-1" ? color : otro(color);
    const g = cargar(Chess, R.colocacion(B) + " " + turno + " - - 0 1");
    if (!g) return { ok: false, motivo: "Esa posición no es válida." };
    // el que NO mueve no puede estar en jaque
    const gOtro = cargar(Chess, R.colocacion(B) + " " + otro(turno) + " - - 0 1");
    if (gOtro && gOtro.in_check()) return { ok: false, motivo: "Así el rey del bando que no mueve quedaría en jaque: esa posición no puede existir." };
    const puedenComerla = () => g.moves({ verbose: true }).some((m) => m.to === casilla && m.captured);
    if (obj === "mate-ya") {
      return g.in_checkmate() ? { ok: true } : { ok: false, motivo: g.in_check() ? "Da jaque, pero el rey tiene salida." : "Ahí no da jaque." };
    }
    if (obj === "horquilla") {
      if (puedenComerla()) return { ok: false, motivo: "Ahí te lo comen." };
      const defendidas = atacadas(B, otro(color));
      const ataca = atacadas(B.map((p, j) => (j === i ? p : (p && p.c === color ? null : p))), color);
      const blancos = [];
      B.forEach((p, j) => {
        if (!p || p.c === color || !ataca.has(j)) return;
        if (p.t === "k" || p.t === "q" || p.t === "r" || ((p.t === "b" || p.t === "n") && !defendidas.has(j))) blancos.push(R.sq(j));
      });
      return blancos.length >= 2 ? { ok: true, blancos } : { ok: false, motivo: blancos.length ? "Ataca solo a una pieza que valga la pena (" + blancos[0] + ")." : "Desde ahí no ataca nada que valga la pena." };
    }
    if (obj === "clavada") {
      if (g.in_check()) return { ok: false, motivo: "Eso es un jaque, no una clavada." };
      if (puedenComerla()) return { ok: false, motivo: "Ahí te la comen." };
      const dirs = DIRS[tipo] || [];
      const f = i & 7, r = i >> 3;
      for (const [df, dr] of dirs) {
        let k = 1, primera = -1;
        for (;;) {
          const nf = f + df * k, nr = r + dr * k;
          if (nf < 0 || nf > 7 || nr < 0 || nr > 7) break;
          const j = nr * 8 + nf, p = B[j];
          if (p) {
            if (primera < 0) { if (p.c === color || p.t === "k") break; primera = j; }
            else { if (p.c !== color && p.t === "k") return { ok: true, clavada: R.sq(primera) }; break; }
          }
          k++;
        }
      }
      return { ok: false, motivo: "No queda ninguna pieza rival clavada contra su rey." };
    }
    if (obj === "mate-en-1") {
      return tieneMateEn1(g) ? { ok: true } : { ok: false, motivo: "Con la pieza ahí todavía no hay mate en 1." };
    }
    if (obj === "quitar-mate") {
      if (g.in_check()) return { ok: false, motivo: "Así le das jaque al rey rival: hay que tapar el mate, no dar jaque." };
      return tieneMateEn1(g) ? { ok: false, motivo: "El rival sigue teniendo mate en 1." } : { ok: true };
    }
    return { ok: false, motivo: "Objetivo desconocido." };
  }
  function solucionesConstruye(Chess, item) {
    const out = [];
    for (let i = 0; i < 64; i++) if (construye(Chess, item, R.sq(i)).ok) out.push(R.sq(i));
    return out;
  }

  /* ===================================================================
   * La ruta segura: llevar UNA pieza a su destino en el menor número de
   * jugadas, sin capturar y sin pisar nunca una casilla que el rival ataque
   * (tampoco la de llegada). Las demás piezas no se mueven. Lo que el rival
   * ataca se cuenta sin la pieza que viaja: ella no tapa nada.
   * =================================================================== */
  function pasosDesde(tab, i, tipo, prohibidas) {
    const f = i & 7, r = i >> 3, out = [];
    const libre = (j) => !tab[j];
    const en = (df, dr) => { const nf = f + df, nr = r + dr; return nf >= 0 && nf < 8 && nr >= 0 && nr < 8 ? nr * 8 + nf : -1; };
    if (tipo === "n" || tipo === "k") {
      SALTOS[tipo].forEach(([df, dr]) => { const j = en(df, dr); if (j >= 0 && libre(j) && !prohibidas.has(j)) out.push(j); });
    } else {
      DIRS[tipo].forEach(([df, dr]) => {
        let k = 1, j;
        while ((j = en(df * k, dr * k)) >= 0 && libre(j)) { if (!prohibidas.has(j)) out.push(j); k++; }
      });
    }
    return out;
  }
  function rutaPrep(fen, desde) {
    const tab = R.tablero(fen);
    const i = R.idx(desde), p = tab[i];
    const sinElla = tab.slice(); sinElla[i] = null;
    const prohibidas = atacadas(sinElla, otro(p.c));
    return { tab: sinElla, tipo: p.t, prohibidas };
  }
  function rutaMinima(fen, desde, hasta) {
    const { tab, tipo, prohibidas } = rutaPrep(fen, desde);
    const ini = R.idx(desde), fin = R.idx(hasta);
    if (prohibidas.has(fin) || tab[fin]) return null;
    const prev = new Array(64).fill(-2); prev[ini] = -1;
    const cola = [ini];
    while (cola.length) {
      const a = cola.shift();
      if (a === fin) break;
      for (const b of pasosDesde(tab, a, tipo, prohibidas)) if (prev[b] === -2) { prev[b] = a; cola.push(b); }
    }
    if (prev[fin] === -2) return null;
    const camino = [];
    for (let x = fin; x !== ini; x = prev[x]) camino.unshift(R.sq(x));
    return { n: camino.length, camino };
  }
  function pasoValido(fen, desdeOriginal, actual, siguiente) {
    const { tab, tipo, prohibidas } = rutaPrep(fen, desdeOriginal);
    const j = R.idx(siguiente);
    if (tab[j]) return { ok: false, motivo: "Esa casilla está ocupada: la ruta no captura." };
    if (prohibidas.has(j)) return { ok: false, motivo: siguiente + " está atacada por el rival." };
    if (pasosDesde(tab, R.idx(actual), tipo, new Set()).indexOf(j) < 0) return { ok: false, motivo: "La pieza no llega de " + actual + " a " + siguiente + " en una jugada." };
    return { ok: true };
  }
  function estrellasRuta(n, minimo) { return n <= minimo ? 3 : n === minimo + 1 ? 2 : 1; }

  /* ===================================================================
   * Rey y peón contra rey. La tabla (quién gana con cada posición) la arma
   * herramientas/lib/kpk.js y viaja en entreno/data/kpk.json como bits: un bit
   * por posición, 1 = ganan las blancas. El peón es siempre blanco.
   * =================================================================== */
  function kpkIndice(wk, bk, p, turno) { return ((turno === "w" ? 0 : 1) * 64 * 64 * 64) + (wk * 64 + bk) * 64 + p; }
  function kpkDesdeFen(fen) {
    const tab = R.tablero(fen);
    let wk = -1, bk = -1, p = -1, otros = 0;
    tab.forEach((x, i) => {
      if (!x) return;
      if (x.t === "k") { if (x.c === "w") wk = i; else bk = i; }
      else if (x.t === "p" && x.c === "w") p = i;
      else otros++;
    });
    if (wk < 0 || bk < 0 || p < 0 || otros) return null;
    return { wk, bk, p, turno: fen.split(" ")[1] };
  }
  function kpkGana(bits, fen) {
    const d = kpkDesdeFen(fen);
    if (!d) return null;
    const k = kpkIndice(d.wk, d.bk, d.p, d.turno);
    return !!(bits[k >> 3] & (1 << (k & 7)));
  }
  function bitsDeBase64(b64) {
    if (typeof atob === "function") { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
    return new Uint8Array(Buffer.from(b64, "base64"));
  }
  /* El rey negro, cuando ya está perdido, igual se defiende: se pone delante
     del peón (la casilla de coronar y su camino) y, si puede, se lo come. */
  function defensaKpk(Chess, bits, fen) {
    const g = new Chess(fen);
    const movs = g.moves({ verbose: true });
    if (!movs.length) return null;
    let mejor = null, mejorV = -Infinity;
    const d0 = kpkDesdeFen(fen);
    const pf = d0.p & 7;
    movs.forEach((m) => {
      g.move(m);
      let v;
      if (m.captured) v = 1000;
      else if (!kpkGana(bits, g.fen())) v = 500;                      // tablas: la elige
      else {
        const i = R.idx(m.to);
        v = -Math.max(Math.abs((i & 7) - pf), Math.abs((i >> 3) - 7));   // cerca de la casilla de coronar
      }
      g.undo();
      if (v > mejorV) { mejorV = v; mejor = m; }
    });
    return mejor;
  }

  /* =====================================================================
   * Aguanta (tipo 15): la única defensa. Cuenta SOLO la jugada que el motor
   * dio como la única que no pierde; cualquier otra pierde, y el banco trae
   * cómo la castiga el rival (item.refuta, por SAN).
   * ===================================================================== */
  function aguantaAcertada(Chess, item, mov) {
    const g = cargar(Chess, item.fen);
    const m = g && g.move(mov);
    if (!m) return { legal: false, ok: false };
    const ok = m.san === item.defensa;
    return { legal: true, ok, san: m.san, refuta: ok ? null : (item.refuta || {})[m.san] || null };
  }
  /* «El rival contesta Cxe5 y te da mate en 3» / «… y el motor te da −3,4». */
  function textoRefuta(r) {
    if (!r) return "";
    const tras = r.r ? "El rival contesta " + r.r : "El rival lo aprovecha";
    if (r.m) return tras + " y te da mate en " + r.m + ".";
    if (typeof r.e === "number") return tras + " y el motor te da " + R.numeroBalanza(r.e / 100) + ".";
    return tras + ".";
  }

  /* =====================================================================
   * Remata la ventaja (tipo 16): se empieza con +3 o más y se juega contra
   * el motor. Lo logra quien da mate o, al cumplir las jugadas del nivel,
   * sigue en +3 o más. Si en algún momento baja de +1,5, se escapó.
   * Todo en centipeones desde el lado del ALUMNO; un mate vale ±10 000.
   * ===================================================================== */
  const REMATA = { gana: 300, escapa: 150 };
  /* La evaluación del motor viene desde el lado del que tiene el turno. */
  function cpDelAlumno(score, turnoEnFen, alumno) {
    if (!score) return null;
    const v = score.type === "mate" ? (score.value > 0 ? 10000 : -10000) : score.value;
    return turnoEnFen === alumno ? v : -v;
  }
  function juicioRemata(cp) {
    if (cp === null || cp === undefined) return "sin-motor";
    if (cp >= REMATA.gana) return "gana";
    if (cp >= REMATA.escapa) return "duda";
    return "escapa";
  }
  /* Tres estrellas si nunca bajó de +3; dos si bajó pero lo recuperó; con
     pista, una. */
  function estrellasRemata(minimo, pista) {
    if (pista) return 1;
    return minimo >= REMATA.gana ? 3 : 2;
  }

  /* =====================================================================
   * Elige a tiempo (tipo 17): posiciones tranquilas con varias candidatas
   * razonables y un reloj. No hay «la única»: cuenta cuánto pierde la que
   * eligió contra la mejor, medido con el motor (centipeones, desde el lado
   * del alumno). Si se acaba el tiempo, cero: en una partida, se pierde.
   * En Modo Adaptado el tiempo se triplica: leer la posición con lector de
   * pantalla toma mucho más que mirarla.
   * ===================================================================== */
  const TIEMPO = { mejor: 30, buena: 110 };
  function estrellasTiempo(perdida) {
    if (perdida === null || perdida === undefined) return 0;   // se acabó el tiempo
    if (perdida <= TIEMPO.mejor) return 3;
    if (perdida <= TIEMPO.buena) return 2;
    return 0;
  }
  function segundosTiempo(base, adaptado) { return adaptado ? base * 3 : base; }

  /* =====================================================================
   * Salva las tablas (tipo 19): el espejo de Remata. Se empieza con menos
   * material pero en una posición que se puede aguantar (el motor da entre
   * −0,8 y +0,5) y se juega contra el motor. Lo logra quien llega a tablas
   * por reglamento (ahogado, repetición, 50 jugadas, material insuficiente) o
   * quien, al cumplir las jugadas del nivel, no bajó de −2,5 en ningún
   * momento. Si baja de −2,5, se perdió. Hay un peón y medio de margen para
   * la evaluación corta del navegador, que se mueve (ver Remata).
   * ===================================================================== */
  const TABLAS = { firme: -150, pierde: -250 };
  function juicioTablas(cp) {
    if (cp === null || cp === undefined) return "sin-motor";
    if (cp >= TABLAS.firme) return "firme";
    if (cp >= TABLAS.pierde) return "duda";
    return "perdida";
  }
  /* Tres estrellas si nunca bajó de −1,5; dos si pasó por la cuerda floja y
     aguantó igual; con pista, una. */
  function estrellasTablas(minimo, pista) {
    if (pista) return 1;
    return minimo >= TABLAS.firme ? 3 : 2;
  }


  /* =====================================================================
   * El ahogado (nivel 3 de Salva las tablas): una posición perdida donde hay
   * una jugada que FUERZA el ahogado, el del rival o el propio. «Forzar»
   * quiere decir contra todas las defensas, no contra la que el motor eligió:
   * quien mueve juega `m`; si el rival queda sin jugadas y sin jaque, ya está;
   * si no, cada respuesta legal del rival tiene que terminar en ahogado
   * enseguida (el propio: «te ahogan») o dejar otra jugada del alumno que
   * también lo fuerce, hasta `tope` jugadas del alumno. Mate, y cualquier
   * otra tabla (material insuficiente, repetición), no cuentan: la promesa de
   * la posición es el ahogado, y si el rival tiene un mate o una defensa que
   * lo evita, la jugada no sirve. Lo corre la página para corregir y el
   * verificador para comprobar el banco: la misma función, en Node.
   * ===================================================================== */
  function ahogadoSiguiente(g, n) {
    const buenas = [];
    for (const m of g.moves()) {
      g.move(m);
      let ok;
      if (g.in_stalemate()) ok = true;
      else if (g.game_over()) ok = false;
      else {
        ok = true;
        for (const r of g.moves()) {
          g.move(r);
          let sub;
          if (g.in_stalemate()) sub = true;
          else if (g.game_over() || n <= 1) sub = false;
          else sub = ahogadoSiguiente(g, n - 1).length > 0;
          g.undo();
          if (!sub) { ok = false; break; }
        }
      }
      g.undo();
      if (ok) buenas.push(m);
    }
    return buenas;
  }
  /* Las jugadas (SAN) del que mueve que fuerzan el ahogado en `tope` jugadas
     propias o menos; vacío si no hay. */
  function ahogadoForzado(Chess, fen, tope) {
    const g = cargar(Chess, fen);
    return g && !g.game_over() ? ahogadoSiguiente(g, tope) : [];
  }
  /* ¿Cuántas jugadas propias le cuesta, desde `g`, al que mueve? 0 si ya está
     ahogado; Infinity si no lo fuerza en `tope`. */
  function costoAhogado(g, tope) {
    if (g.in_stalemate()) return 0;
    if (g.game_over()) return Infinity;
    for (let n = 1; n <= tope; n++) if (ahogadoSiguiente(g, n).length) return n;
    return Infinity;
  }
  /* La respuesta del rival a una jugada que fuerza el ahogado: la que más se
     resiste (la que deja más jugadas por delante); a igualdad, la primera. Es
     la que muestra la página y la que anota el generador. null si el rival
     no tiene respuesta (ya lo ahogaron a él). */
  function defensaAhogado(Chess, fen, tope) {
    const g = cargar(Chess, fen);
    if (!g || g.game_over()) return null;
    let mejor = null, peor = -1;
    for (const r of g.moves()) {
      g.move(r);
      const c = g.in_stalemate() ? 0 : costoAhogado(g, Math.max(1, tope - 1));
      g.undo();
      if (c > peor) { peor = c; mejor = r; }
    }
    return mejor;
  }
  /* Una respuesta del rival que desbarata una jugada que NO fuerza el ahogado
     (para decir por qué no sirve); null si la jugada es mala por otra cosa. */
  function refutaAhogado(Chess, fen, san, tope) {
    const g = cargar(Chess, fen);
    if (!g || !g.move(san)) return null;
    if (g.in_stalemate()) return null;
    for (const r of g.moves()) {
      g.move(r);
      const sirve = g.in_stalemate() || (!g.game_over() && tope > 1 && ahogadoSiguiente(g, tope - 1).length > 0);
      const mate = g.in_checkmate();
      g.undo();
      if (!sirve) return { san: r, mate };
    }
    return null;
  }
  /* La línea completa de la solución, desde `fen`: la primera jugada buena, la
     defensa que más se resiste, y así hasta el ahogado. */
  function lineaAhogado(Chess, fen, tope) {
    const g = cargar(Chess, fen);
    const linea = [];
    let resta = tope;
    while (g && resta > 0 && !g.game_over()) {
      const buenas = ahogadoSiguiente(g, resta);
      if (!buenas.length) return null;
      const m = buenas[0];
      g.move(m); linea.push(m);
      if (g.in_stalemate()) return linea;
      const r = defensaAhogado(Chess, g.fen(), resta);
      if (!r) return null;
      g.move(r); linea.push(r);
      if (g.in_stalemate()) return linea;
      resta--;
    }
    return null;
  }
  /* Tres estrellas a la primera; con un error o con pista, una. */
  function estrellasAhogado(errores, pista) {
    if (pista) return 1;
    return errores === 0 ? 3 : errores === 1 ? 1 : 0;
  }

  /* ===================================================================
   * Conteo: contar ataques y defensas sobre las piezas en contacto para saber
   * si capturar conviene, y, cuando te acaban de capturar, si recapturar.
   *
   * Es la cuenta de Intercambios (cada bando captura con su pieza más barata
   * que pueda capturar legalmente y sigue solo mientras le conviene), pero
   * preguntada de otra manera, y sobre una casilla o sobre varias:
   *
   *   colgadas    las piezas rivales que se pueden capturar sin que nadie
   *               recapture;
   *   conteo      cuántas piezas atacan una casilla y cuántas la defienden
   *               (DIRECTO: una pieza detrás de otra no cuenta; por eso
   *               «rayos» y «clavada» se descartan en los niveles de contar);
   *   capturas    todas las casillas rivales capturables, cada una con el
   *               resultado de su cadena (cada casilla se cuenta por
   *               separado, como si fuera la única jugada);
   *   recuperar   te acaban de capturar una pieza: cómo termina el material,
   *               desde ANTES de esa captura, si recapturas.
   *
   * Sin coronaciones ni capturas al paso, que cambiarían el valor en medio.
   * =================================================================== */
  function conteoCasilla(Chess, fen, casilla) {
    const x = intercambio(Chess, fen, casilla);
    if (!x) return null;
    const tab = R.tablero(fen), ic = R.idx(casilla);
    const dueno = tab[ic].c, mueve = otro(dueno);
    const A = atacantes(tab, mueve, ic), D = atacantes(tab, dueno, ic);
    return Object.assign({}, x, {
      atacan: A.length, defienden: D.length,
      rey: A.concat(D).some((j) => tab[j].t === "k"),
    });
  }
  /* Las casillas con una pieza rival (que no es el rey) que el bando que mueve
     puede capturar, en el orden en que chess.js las genera. `null` si alguna
     captura sería una coronación o al paso. */
  function casillasCapturables(Chess, fen) {
    const g = cargar(Chess, fen);
    if (!g) return null;
    const vistas = [];
    let raro = false;
    g.moves({ verbose: true }).forEach((m) => {
      if (!m.captured) return;
      if (m.promotion || m.flags.includes("e")) raro = true;
      if (vistas.indexOf(m.to) < 0) vistas.push(m.to);
    });
    return raro ? null : vistas;
  }
  /* Las piezas que se pueden comer gratis: ninguna recaptura. `sinDefensa` es
     que, además, nadie las defiende (ni una pieza clavada que no podría
     recapturar): si no coinciden, la posición no sirve para preguntar «¿cuál
     está sin defensa?». */
  function colgadas(Chess, fen) {
    const caps = casillasCapturables(Chess, fen);
    if (!caps) return null;
    const out = [];
    caps.forEach((s) => {
      const x = conteoCasilla(Chess, fen, s);
      if (x && x.pasos.length === 1) out.push({ casilla: s, sinDefensa: x.defienden === 0, valor: x.valor });
    });
    return out;
  }
  /* Todas las casillas capturables con su cadena. `null` si no hay ninguna o si
     alguna tiene una coronación o una captura al paso en medio. */
  function capturas(Chess, fen) {
    const caps = casillasCapturables(Chess, fen);
    if (!caps || !caps.length) return null;
    const out = [];
    for (const s of caps) {
      const x = conteoCasilla(Chess, fen, s);
      if (!x || x.corona || x.alPaso) return null;
      const p = R.tablero(fen)[R.idx(s)];
      out.push({ casilla: s, pieza: p.t, valor: x.valor, pasos: x.pasos.length, x });
    }
    return out;
  }
  /* Te acaban de capturar `perdida` puntos en `casilla` y te toca: el balance
     desde antes de esa captura, si recapturas y cada bando sigue solo mientras
     le conviene. 0 es «recuperas justo lo que perdiste». */
  function recuperar(Chess, fenDespues, casilla, perdida) {
    const x = conteoCasilla(Chess, fenDespues, casilla);
    if (!x || x.corona || x.alPaso) return null;
    return Object.assign({}, x, { perdida, neto: x.valor - perdida });
  }
  /* «gana», «igual» o «pierde» según el signo. */
  function claseDe(v) { return v > 0 ? "gana" : v < 0 ? "pierde" : "igual"; }

  const TiposReglasMas = {
    TABLAS, juicioTablas, estrellasTablas,
    ahogadoForzado, defensaAhogado, refutaAhogado, lineaAhogado, estrellasAhogado,
    TIEMPO, estrellasTiempo, segundosTiempo,
    REMATA, cpDelAlumno, juicioRemata, estrellasRemata,
    aguantaAcertada, textoRefuta,
    VALOR, atacadas, atacantes, amenazados, barrido, corregirBarrido,
    intercambio, textoIntercambio,
    conteoCasilla, casillasCapturables, colgadas, capturas, recuperar, claseDe,
    construye, solucionesConstruye, tieneMateEn1,
    rutaMinima, pasoValido, estrellasRuta,
    kpkIndice, kpkDesdeFen, kpkGana, bitsDeBase64, defensaKpk,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = TiposReglasMas;
  else raiz.TiposReglasMas = TiposReglasMas;
})(typeof window !== "undefined" ? window : globalThis);


// ===== herramientas/lib/finales-dtm.js =====
/* Distancia exacta al mate (DTM) de los finales de «Con lo justo».
 *
 * Rey y una o dos piezas blancas contra el rey negro solo: dama, torre, dos
 * torres, dos alfiles, alfil y caballo. Resuelve la tabla ENTERA hacia atrás
 * (análisis retrógrado, como se arman las tablas de finales): parte de los
 * mates y retrocede jugada por jugada. Por eso el número que da es el mínimo
 * de verdad contra la mejor defensa, no «el mate que encontró el motor».
 * Stockfish no sirve para esto: a rey y torre le dio «mate en 20» a una
 * posición que se gana en menos, y el máximo teórico de ese final es 16.
 *
 * Captura: si el rey negro se come una pieza, el resultado sale de la tabla
 * del final que queda (rey y torre si se come una de las dos torres; tablas
 * si queda una pieza menor sola).
 *
 * Uso: const t = FinalesDTM.resolver("bn"); t.dtm(fen) → jugadas blancas
 * hasta el mate con blancas al mover (0 si no gana, null si la FEN no es de
 * ese final). Sin DOM: lo usan el generador y el verificador en Node.
 */
"use strict";

const ADY = [];      // casillas vecinas de cada casilla
const SALTO = [];    // saltos de caballo
for (let s = 0; s < 64; s++) {
  const f = s & 7, r = s >> 3;
  const a = [], c = [];
  for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) {
    if (!df && !dr) continue;
    const nf = f + df, nr = r + dr;
    if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) a.push(nr * 8 + nf);
  }
  [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]].forEach(([df, dr]) => {
    const nf = f + df, nr = r + dr;
    if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) c.push(nr * 8 + nf);
  });
  ADY.push(a); SALTO.push(c);
}
const DIR_T = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIR_A = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const DIRS = { r: DIR_T, b: DIR_A, q: DIR_T.concat(DIR_A) };
function adyacentes(a, b) { return Math.abs((a & 7) - (b & 7)) <= 1 && Math.abs((a >> 3) - (b >> 3)) <= 1; }

/* ¿La pieza de tipo t en s ataca la casilla x? `ocupada(q)` dice si hay algo
   en q (para las piezas de largo alcance). */
function ataca(t, s, x, ocupada) {
  if (s === x) return false;
  if (t === "n") return SALTO[s].indexOf(x) >= 0;
  if (t === "k") return adyacentes(s, x);
  const df = (x & 7) - (s & 7), dr = (x >> 3) - (s >> 3);
  const recta = df === 0 || dr === 0, diag = Math.abs(df) === Math.abs(dr);
  if (t === "r" && !recta) return false;
  if (t === "b" && !diag) return false;
  if (t === "q" && !recta && !diag) return false;
  const pf = Math.sign(df), pr = Math.sign(dr);
  let f = (s & 7) + pf, r = (s >> 3) + pr;
  while (f !== (x & 7) || r !== (x >> 3)) {
    if (ocupada(r * 8 + f)) return false;
    f += pf; r += pr;
  }
  return true;
}

/* Casillas desde donde la pieza t pudo haber llegado a s (para retroceder):
   las mismas a las que iría desde s, sin saltar nada ocupado. */
function origenes(t, s, ocupada) {
  if (t === "n") return SALTO[s].filter((x) => !ocupada(x));
  if (t === "k") return ADY[s].filter((x) => !ocupada(x));
  const out = [];
  DIRS[t].forEach(([df, dr]) => {
    let f = (s & 7) + df, r = (s >> 3) + dr;
    while (f >= 0 && f < 8 && r >= 0 && r < 8) {
      const q = r * 8 + f;
      if (ocupada(q)) break;
      out.push(q);
      f += df; r += dr;
    }
  });
  return out;
}

const CACHE = {};
const NUNCA = 255;   // el negro tiene una salida que no pierde (tablas)

/* piezas: "q", "r", "rr", "bb" o "bn" (las blancas, además del rey). */
function resolver(piezas) {
  if (CACHE[piezas]) return CACHE[piezas];
  const tipos = piezas.split("");
  const n = tipos.length;                 // 1 o 2
  const TAM = n === 1 ? 64 * 64 * 64 : 64 * 64 * 64 * 64;
  const idx = (wk, bk, p) => n === 1 ? ((wk * 64 + bk) * 64 + p[0]) : (((wk * 64 + bk) * 64 + p[0]) * 64 + p[1]);
  // Resultado en medias jugadas: W[i] = plies hasta el mate con blancas al mover
  // (1, 3, 5…; 0 = no gana); B[i] con negras al mover (0 = mate ya, 2, 4…;
  // -1 = no pierde). cuenta[i] = jugadas negras que todavía no se sabe que pierden.
  const W = new Int16Array(TAM);
  const B = new Int16Array(TAM).fill(-1);
  const cuenta = new Uint8Array(TAM);
  const validaW = new Uint8Array(TAM);

  const sub = n === 2 ? tipos.map((_, k) => {
    const queda = tipos[1 - k];
    return (queda === "q" || queda === "r") ? resolver(queda) : null;   // pieza menor sola: tablas
  }) : null;

  function decode(i) {
    if (n === 1) return { p: [i & 63], bk: (i >> 6) & 63, wk: (i >> 12) & 63 };
    return { p: [(i >> 6) & 63, i & 63], bk: (i >> 12) & 63, wk: (i >> 18) & 63 };
  }
  function atacadaPorBlancas(x, wk, p, bkFuera) {
    const ocup = (q) => q === wk || q === p[0] || (n === 2 && q === p[1]);
    // el rey negro no tapa nada (se mueve), por eso no está en `ocup`
    if (adyacentes(wk, x)) return true;
    for (let k = 0; k < n; k++) {
      if (p[k] === x) continue;
      if (ataca(tipos[k], p[k], x, ocup)) return true;
    }
    return false;
  }

  const porCapa = [];  // porCapa[ply] = índices B que pierden en `ply`
  const pendientesSub = []; // [ply] -> índices B a descontar cuando la subtabla gana en ply

  // 1) Posiciones con negras al mover: legalidad, mates, ahogados y capturas.
  //    cuenta[i] = jugadas negras que todavía no se sabe que pierden; NUNCA si
  //    alguna captura lleva a tablas (esa posición no se pierde nunca).
  for (let i = 0; i < TAM; i++) {
    const { p, bk, wk } = decode(i);
    if (wk === bk || p[0] === wk || p[0] === bk) continue;
    if (n === 2 && (p[1] === wk || p[1] === bk || p[1] === p[0])) continue;
    if (adyacentes(wk, bk)) continue;
    const enJaque = atacadaPorBlancas(bk, wk, p);
    // con blancas al mover, el negro no puede estar en jaque
    if (!enJaque) validaW[i] = 1;
    let legales = 0, seguro = false;
    for (const x of ADY[bk]) {
      if (x === wk) continue;
      const k = p.indexOf(x);
      if (k >= 0) {
        // captura: la pieza tiene que estar sin defender
        const resto = p.filter((_, j) => j !== k);
        const def = adyacentes(wk, x) || (resto.length && ataca(tipos[1 - k], resto[0], x, (q) => q === wk));
        if (def) continue;
        const d = (sub && sub[k]) ? sub[k].W[(wk * 64 + x) * 64 + resto[0]] : 0;
        if (!d) { seguro = true; continue; }
        legales++;
        (pendientesSub[d] = pendientesSub[d] || []).push(i);
        continue;
      }
      if (atacadaPorBlancas(x, wk, p)) continue;
      legales++;
    }
    if (legales === 0 && !seguro) {
      if (enJaque) { B[i] = 0; (porCapa[0] = porCapa[0] || []).push(i); }
      // ahogado: queda en -1 (tablas)
      continue;
    }
    cuenta[i] = seguro ? NUNCA : legales;
  }

  // 2) Hacia atrás, capa por capa.
  const maxPly = 400;
  for (let ply = 0; ply < maxPly; ply++) {
    if (ply % 2 === 0) {
      // capa de negras que pierden en `ply`: sus predecesoras (juegan blancas) ganan en ply+1
      const capa = porCapa[ply] || [];
      if (!capa.length && !pendientesSub.slice(ply).some((x) => x && x.length)) break;
      const nuevas = [];
      for (const i of capa) {
        const { p, bk, wk } = decode(i);
        const ocup = (q) => q === wk || q === bk || q === p[0] || (n === 2 && q === p[1]);
        // mueve el rey blanco hacia atrás
        for (const s of ADY[wk]) {
          if (ocup(s) || adyacentes(s, bk)) continue;
          const j = idx(s, bk, p);
          if (validaW[j] && !W[j]) { W[j] = ply + 1; nuevas.push(j); }
        }
        for (let k = 0; k < n; k++) {
          for (const s of origenes(tipos[k], p[k], ocup)) {
            const q = p.slice(); q[k] = s;
            const j = idx(wk, bk, q);
            if (validaW[j] && !W[j]) { W[j] = ply + 1; nuevas.push(j); }
          }
        }
      }
      porCapa[ply + 1] = nuevas;
    } else {
      // capa de blancas que ganan en `ply`: a sus predecesoras (juegan negras) les
      // queda una jugada menos que no pierde
      const capa = (porCapa[ply] || []);
      const nuevas = [];
      const descontar = (j) => {
        if (cuenta[j] === NUNCA || cuenta[j] === 0) return;
        if (--cuenta[j] === 0) { B[j] = ply + 1; nuevas.push(j); }
      };
      for (const i of capa) {
        const { p, bk, wk } = decode(i);
        const ocup = (q) => q === wk || q === p[0] || (n === 2 && q === p[1]);
        for (const s of ADY[bk]) {
          if (ocup(s) || adyacentes(s, wk)) continue;
          descontar(idx(wk, s, p));
        }
      }
      // capturas que llevan a una subtabla que gana en `ply`
      (pendientesSub[ply] || []).forEach(descontar);
      porCapa[ply + 1] = (porCapa[ply + 1] || []).concat(nuevas);
    }
  }

  const LETRAS = { q: "Q", r: "R", b: "B", n: "N" };
  function desdeFen(fen) {
    const filas = fen.split(" ")[0].split("/");
    let wk = -1, bk = -1; const ps = [];
    for (let r = 0; r < 8; r++) {
      let f = 0;
      for (const ch of filas[r]) {
        if (/\d/.test(ch)) { f += +ch; continue; }
        const s = (7 - r) * 8 + f;
        if (ch === "K") wk = s; else if (ch === "k") bk = s; else ps.push([ch, s]);
        f++;
      }
    }
    const quiero = tipos.map((t) => LETRAS[t]).slice().sort().join("");
    if (ps.map((x) => x[0]).sort().join("") !== quiero || wk < 0 || bk < 0) return null;
    // ordenar las piezas como `tipos`
    const usadas = [];
    const p = tipos.map((t) => {
      const k = ps.findIndex((x, j) => x[0] === LETRAS[t] && usadas.indexOf(j) < 0);
      usadas.push(k);
      return ps[k][1];
    });
    return { wk, bk, p, turno: fen.split(" ")[1] };
  }
  const tabla = {
    W, B,
    /* Jugadas blancas hasta el mate (juegan blancas). 0 = no se gana. */
    dtm(fen) {
      const d = desdeFen(fen);
      if (!d) return null;
      if (d.turno === "w") { const v = W[idx(d.wk, d.bk, d.p)]; return v ? (v + 1) / 2 : 0; }
      const v = B[idx(d.wk, d.bk, d.p)];
      return v < 0 ? 0 : v / 2;
    },
  };
  CACHE[piezas] = tabla;
  return tabla;
}

const FinalesDTM = { resolver };
if (typeof module !== "undefined" && module.exports) module.exports = FinalesDTM;


// ===== herramientas/lib/kpk.js =====
const Kpk = (function () {
const module = { exports: {} };
/* Rey y peón contra rey: quién gana en cada posición.
 *
 * Tabla entera, por iteración hacia adelante: una posición con blancas al
 * mover gana si ALGUNA jugada lleva a una posición ganada; con negras al mover,
 * si TODAS las jugadas llevan a una ganada. Se repite hasta que nada cambia.
 *
 * La coronación se resuelve en el acto: con dama o torre (lo que sirva), el
 * final está ganado salvo que el rey negro se coma la pieza nueva o quede
 * ahogado. Si el rey negro se come el peón, tablas.
 *
 * El peón es siempre blanco. Índice: turno (0 blancas, 1 negras) · rey blanco
 * · rey negro · peón, 64 cada uno (js/tipos-reglas-mas.js, kpkIndice). Sale
 * como bits (1 = ganan las blancas) para entreno/data/kpk.json.
 */
"use strict";
const ADY = [];
for (let s = 0; s < 64; s++) {
  const a = [];
  for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) {
    if (!df && !dr) continue;
    const f = (s & 7) + df, r = (s >> 3) + dr;
    if (f >= 0 && f < 8 && r >= 0 && r < 8) a.push(r * 8 + f);
  }
  ADY.push(a);
}
const ady = (a, b) => Math.abs((a & 7) - (b & 7)) <= 1 && Math.abs((a >> 3) - (b >> 3)) <= 1;
const peonAtaca = (p, x) => (x >> 3) === (p >> 3) + 1 && Math.abs((x & 7) - (p & 7)) === 1;

/* Tras coronar en q (negras al mover): ¿gana? Con dama o con torre. */
function coronaGana(wk, bk, q) {
  for (const tipo of ["q", "r"]) {
    const ocup = (s) => s === wk || s === q;
    const ataca = (x) => {
      if (ady(wk, x)) return true;
      const df = (x & 7) - (q & 7), dr = (x >> 3) - (q >> 3);
      const recta = df === 0 || dr === 0, diag = Math.abs(df) === Math.abs(dr);
      if (x === q) return false;
      if (tipo === "r" ? !recta : !(recta || diag)) return false;
      const pf = Math.sign(df), pr = Math.sign(dr);
      let f = (q & 7) + pf, r = (q >> 3) + pr;
      while (f !== (x & 7) || r !== (x >> 3)) { if (ocup(r * 8 + f)) return false; f += pf; r += pr; }
      return true;
    };
    // el rey negro se come la pieza sin defensa
    if (ady(bk, q) && !ady(wk, q)) continue;
    const salidas = ADY[bk].filter((x) => x !== wk && !ady(x, wk) && (x === q ? !ady(wk, q) : !ataca(x)));
    if (!salidas.length && !ataca(bk)) continue;   // ahogado
    return true;
  }
  return false;
}

function resolver() {
  const N = 64 * 64 * 64;
  const W = new Uint8Array(N), B = new Uint8Array(N);   // 1 = ganan las blancas
  const validaW = new Uint8Array(N), validaB = new Uint8Array(N);
  const id = (wk, bk, p) => (wk * 64 + bk) * 64 + p;
  for (let wk = 0; wk < 64; wk++) for (let bk = 0; bk < 64; bk++) for (let p = 8; p < 56; p++) {
    if (wk === bk || wk === p || bk === p || ady(wk, bk)) continue;
    const i = id(wk, bk, p);
    // blancas al mover: el rey negro no puede estar en jaque (del peón)
    if (!peonAtaca(p, bk)) validaW[i] = 1;
    validaB[i] = 1;
  }
  let cambios = 1, vueltas = 0;
  while (cambios) {
    cambios = 0; vueltas++;
    for (let wk = 0; wk < 64; wk++) for (let bk = 0; bk < 64; bk++) for (let p = 8; p < 56; p++) {
      const i = id(wk, bk, p);
      // ---- blancas al mover
      if (validaW[i] && !W[i]) {
        let gana = false;
        for (const x of ADY[wk]) {
          if (x === p || ady(x, bk)) continue;
          if (B[id(x, bk, p)] && validaB[id(x, bk, p)]) { gana = true; break; }
        }
        if (!gana) {
          const uno = p + 8;
          if (uno !== wk && uno !== bk) {
            if (uno >= 56) gana = coronaGana(wk, bk, uno);
            else if (B[id(wk, bk, uno)]) gana = true;
            if (!gana && (p >> 3) === 1) {
              const dos = p + 16;
              if (dos !== wk && dos !== bk && B[id(wk, bk, dos)]) gana = true;
            }
          }
        }
        if (gana) { W[i] = 1; cambios++; }
      }
      // ---- negras al mover
      if (validaB[i] && !B[i]) {
        let hay = false, todas = true;
        const enJaque = peonAtaca(p, bk);
        for (const x of ADY[bk]) {
          if (x === wk || ady(x, wk) || peonAtaca(p, x)) continue;
          hay = true;
          if (x === p) { todas = false; break; }            // se come el peón: tablas
          const j = id(wk, x, p);
          if (!(validaW[j] && W[j])) { todas = false; break; }
        }
        if (hay ? todas : enJaque) { B[i] = 1; cambios++; }
      }
    }
  }
  return { W, B, validaW, validaB, vueltas, id };
}

/* Los bits que viajan a la página: índice kpkIndice (turno · rey · rey · peón). */
function bits(t) {
  const N = 64 * 64 * 64;
  const out = new Uint8Array((2 * N) >> 3);
  for (let i = 0; i < N; i++) {
    if (t.validaW[i] && t.W[i]) out[i >> 3] |= 1 << (i & 7);
    const k = N + i;
    if (t.validaB[i] && t.B[i]) out[k >> 3] |= 1 << (k & 7);
  }
  return out;
}

module.exports = { resolver, bits, coronaGana };

return module.exports;
})();

// ===== los export para Deno =====
// js/tipos-reglas.js y js/tipos-reglas-mas.js se cuelgan de globalThis cuando no hay `module`.
export const TiposReglas = globalThis.TiposReglas;
export const TiposReglasMas = globalThis.TiposReglasMas;
export { FinalesDTM, Kpk };
