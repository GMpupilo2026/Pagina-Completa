/* ===== Ajedrez Integral — Ajedrez de dado: las reglas y la computadora =====
 *
 * Ajedrez de siempre en el tablero de siempre, con un dado: antes de cada
 * jugada se tira, y lo que sale dice qué pieza hay que mover.
 *
 *     1 peón · 2 caballo · 3 alfil · 4 torre · 5 dama · 6 rey
 *
 * Si ninguna pieza de ese tipo puede moverse, se pierde el turno. Y como el
 * dado puede negarte justo la pieza que te salvaba, **no hay jaque ni mate:
 * gana quien captura al rey** (la regla tradicional del ajedrez de dado). Con
 * jaque no se podría jugar: quien está en jaque y saca un peón que no lo tapa
 * no tendría jugada legal, pasaría, y el rival quedaría frente a un rey que no
 * puede capturar. Así que el rey puede quedar atacado, y hasta meterse en un
 * ataque: es un riesgo, porque el rival necesita sacar la pieza justa.
 *
 * Todo lo demás es ajedrez: el peón avanza dos desde su fila, captura al paso y
 * corona; el enroque se hace con el 6 (es jugada del rey) y con las condiciones
 * de siempre: ni el rey ni la torre se movieron, nada en medio, y el rey no
 * está atacado ni pasa por una casilla atacada. Son tablas si solo quedan los
 * dos reyes, o tras cincuenta turnos de cada uno sin capturas ni jugadas de
 * peón (un turno perdido también cuenta: si no, dos reyes y un dado avaro
 * podrían seguir para siempre).
 *
 * Sin DOM, para que el verificador lo cargue con `require` y lo compare con
 * chess.js (herramientas/verificar-ajedrez-dado.js): las jugadas de este juego
 * son EXACTAMENTE las pseudolegales de chess.js (`moves({ legal: false })`,
 * las que pueden dejar al rey atacado), filtradas por la pieza del dado. Así
 * las reglas no se comprueban contra sí mismas.
 *
 * `Partida` se presenta como una de chess.js (get, moves, move, turn, in_check,
 * history, fen): con eso el teclado del tablero (js/tablero-accesible.js), el
 * recuadro de comandos (js/cuadro-comandos.js, js/comandos-tablero.js), la
 * coronación (js/coronacion.js) y la posición en palabras funcionan sin una
 * línea propia. `moves()` devuelve solo las jugadas de la pieza que salió en
 * el dado (ninguna antes de tirarlo): así el tablero, el teclado y la jugada
 * escrita no dejan mover otra cosa, sin que cada uno lo sepa.
 */
(function (raiz) {
  "use strict";

  var COLUMNAS = "abcdefgh";
  var N = 64;
  var DADO = { 1: "p", 2: "n", 3: "b", 4: "r", 5: "q", 6: "k" };
  var CARA = { p: 1, n: 2, b: 3, r: 4, q: 5, k: 6 };
  var NOMBRE = { p: "peón", n: "caballo", b: "alfil", r: "torre", q: "dama", k: "rey" };
  var PLURAL = { p: "peones", n: "caballos", b: "alfiles", r: "torres", q: "damas", k: "reyes" };
  var VALOR = { p: 100, n: 300, b: 320, r: 500, q: 900, k: 0 };
  var REY = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  var CABALLO = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
  var GANA = 1000000;
  var PRIMERA = ["r", "n", "b", "q", "k", "b", "n", "r"];

  function nombre(i) { return COLUMNAS[i % 8] + (Math.floor(i / 8) + 1); }
  function indice(sq) {
    var m = /^([a-h])([1-8])$/.exec(String(sq || ""));
    return m ? (Number(m[2]) - 1) * 8 + COLUMNAS.indexOf(m[1]) : -1;
  }
  function dentro(f, r) { return f >= 0 && f < 8 && r >= 0 && r < 8; }
  function rival(c) { return c === "w" ? "b" : "w"; }

  /* ---------------------------------------------------------- la posición
     { b: 64 casillas (null o {t, c}), turno, enroque: "KQkq" (lo que queda),
       ap (casilla del al paso o -1), medias (turnos desde la última captura o
       jugada de peón), ganador ("w" | "b" | null: quién capturó al rey) } */
  function nuevaPosicion() {
    var b = [];
    for (var i = 0; i < N; i++) b.push(null);
    for (var f = 0; f < 8; f++) {
      b[f] = { t: PRIMERA[f], c: "w" };
      b[8 + f] = { t: "p", c: "w" };
      b[48 + f] = { t: "p", c: "b" };
      b[56 + f] = { t: PRIMERA[f], c: "b" };
    }
    return { b: b, turno: "w", enroque: "KQkq", ap: -1, medias: 0, ganador: null };
  }

  // ¿`por` ataca la casilla `sq`?
  function atacada(b, sq, por) {
    if (sq < 0) return false;
    var f = sq % 8, r = Math.floor(sq / 8), pd = por === "w" ? -1 : 1, k, nf, nr, p;
    for (k = -1; k <= 1; k += 2) {
      nf = f + k; nr = r + pd;
      if (dentro(nf, nr)) { p = b[nr * 8 + nf]; if (p && p.c === por && p.t === "p") return true; }
    }
    for (k = 0; k < 8; k++) {
      nf = f + CABALLO[k][0]; nr = r + CABALLO[k][1];
      if (dentro(nf, nr)) { p = b[nr * 8 + nf]; if (p && p.c === por && p.t === "n") return true; }
      nf = f + REY[k][0]; nr = r + REY[k][1];
      if (dentro(nf, nr)) { p = b[nr * 8 + nf]; if (p && p.c === por && p.t === "k") return true; }
    }
    for (k = 0; k < 8; k++) {
      nf = f + REY[k][0]; nr = r + REY[k][1];
      while (dentro(nf, nr)) {
        p = b[nr * 8 + nf];
        if (p) {
          if (p.c === por && (p.t === "q" || (k < 4 ? p.t === "r" : p.t === "b"))) return true;
          break;
        }
        nf += REY[k][0]; nr += REY[k][1];
      }
    }
    return false;
  }

  function casillaDelRey(b, c) {
    for (var i = 0; i < N; i++) if (b[i] && b[i].t === "k" && b[i].c === c) return i;
    return -1;
  }

  // Todas las jugadas del bando `c`, también las que dejan al rey atacado.
  function jugadas(pos, c) {
    var out = [], b = pos.b;
    if (pos.ganador) return out;
    for (var i = 0; i < N; i++) {
      var p = b[i];
      if (!p || p.c !== c) continue;
      var f = i % 8, r = Math.floor(i / 8);
      var agregar = (function (desde, pieza) {
        return function (a, extra) {
          var m = { desde: desde, a: a, t: pieza.t, captura: b[a] ? b[a].t : null };
          if (extra) for (var k in extra) m[k] = extra[k];
          out.push(m);
        };
      })(i, p);
      if (p.t === "p") {
        var d = c === "w" ? 1 : -1, ultima = c === "w" ? 7 : 0, inicio = c === "w" ? 1 : 6;
        var avanzar = function (a, extra) {
          if (Math.floor(a / 8) === ultima) {
            ["q", "r", "b", "n"].forEach(function (cor) {
              var e = { corona: cor };
              if (extra) for (var k in extra) e[k] = extra[k];
              agregar(a, e);
            });
          } else agregar(a, extra);
        };
        if (dentro(f, r + d) && !b[(r + d) * 8 + f]) {
          avanzar((r + d) * 8 + f);
          if (r === inicio && !b[(r + 2 * d) * 8 + f]) agregar((r + 2 * d) * 8 + f, { doble: true });
        }
        [-1, 1].forEach(function (df) {
          var nf = f + df, nr = r + d;
          if (!dentro(nf, nr)) return;
          var a = nr * 8 + nf;
          if (b[a] && b[a].c !== c) avanzar(a);
          else if (a === pos.ap && !b[a]) agregar(a, { alPaso: true, captura: "p" });
        });
      } else if (p.t === "n" || p.t === "k") {
        (p.t === "n" ? CABALLO : REY).forEach(function (dd) {
          var nf = f + dd[0], nr = r + dd[1];
          if (!dentro(nf, nr)) return;
          var a = nr * 8 + nf;
          if (!b[a] || b[a].c !== c) agregar(a);
        });
        if (p.t === "k") enroques(pos, c, i, agregar);
      } else {
        var dirs = p.t === "r" ? REY.slice(0, 4) : p.t === "b" ? REY.slice(4) : REY;
        dirs.forEach(function (dd) {
          var nf = f + dd[0], nr = r + dd[1];
          while (dentro(nf, nr)) {
            var a = nr * 8 + nf;
            if (b[a]) { if (b[a].c !== c) agregar(a); break; }
            agregar(a);
            nf += dd[0]; nr += dd[1];
          }
        });
      }
    }
    return out;
  }

  // El enroque, con las condiciones de siempre (el rey no está atacado ni pasa
  // por una casilla atacada): son las mismas que pide chess.js.
  function enroques(pos, c, i, agregar) {
    var b = pos.b, base = c === "w" ? 0 : 56, ellos = rival(c);
    if (i !== base + 4) return;
    var corto = c === "w" ? "K" : "k", largo = c === "w" ? "Q" : "q";
    var torre = function (sq) { return b[sq] && b[sq].t === "r" && b[sq].c === c; };
    if (pos.enroque.indexOf(corto) >= 0 && torre(base + 7) && !b[base + 5] && !b[base + 6] &&
        !atacada(b, base + 4, ellos) && !atacada(b, base + 5, ellos) && !atacada(b, base + 6, ellos)) {
      agregar(base + 6, { enroque: "corto" });
    }
    if (pos.enroque.indexOf(largo) >= 0 && torre(base) && !b[base + 1] && !b[base + 2] && !b[base + 3] &&
        !atacada(b, base + 4, ellos) && !atacada(b, base + 3, ellos) && !atacada(b, base + 2, ellos)) {
      agregar(base + 2, { enroque: "largo" });
    }
  }

  function quitarEnroque(der, sq) {
    var mapa = { 0: "Q", 7: "K", 4: "KQ", 56: "q", 63: "k", 60: "kq" };
    var fuera = mapa[sq];
    if (!fuera) return der;
    return der.split("").filter(function (x) { return fuera.indexOf(x) < 0; }).join("");
  }

  function hacer(pos, m) {
    var b = pos.b.slice(), p = b[m.desde];
    b[m.desde] = null;
    if (m.alPaso) b[m.a + (p.c === "w" ? -8 : 8)] = null;
    b[m.a] = m.corona ? { t: m.corona, c: p.c } : p;
    if (m.enroque) {
      var base = p.c === "w" ? 0 : 56;
      if (m.enroque === "corto") { b[base + 5] = b[base + 7]; b[base + 7] = null; }
      else { b[base + 3] = b[base]; b[base] = null; }
    }
    return {
      b: b, turno: rival(pos.turno),
      enroque: quitarEnroque(quitarEnroque(pos.enroque, m.desde), m.a),
      ap: m.doble ? (m.desde + m.a) / 2 : -1,
      medias: (p.t === "p" || m.captura) ? 0 : pos.medias + 1,
      ganador: m.captura === "k" ? p.c : null,
    };
  }

  // Perder el turno: le toca al otro, y el al paso se pierde (era para ya).
  function pasar(pos) {
    return { b: pos.b, turno: rival(pos.turno), enroque: pos.enroque, ap: -1, medias: pos.medias + 1, ganador: null };
  }

  function reyAtacado(pos, c) {
    c = c || pos.turno;
    return atacada(pos.b, casillaDelRey(pos.b, c), rival(c));
  }

  function soloReyes(b) {
    return !b.some(function (p) { return p && p.t !== "k"; });
  }

  // null mientras se juega; si terminó, { resultado, motivo, ganador }.
  function finDe(pos) {
    if (pos.ganador) {
      return { resultado: pos.ganador === "w" ? "1-0" : "0-1", ganador: pos.ganador,
               motivo: "Las " + (pos.ganador === "w" ? "blancas" : "negras") + " capturaron al rey" };
    }
    if (soloReyes(pos.b)) return { resultado: "½-½", ganador: null, motivo: "Solo quedan los dos reyes" };
    if (pos.medias >= 100) return { resultado: "½-½", ganador: null, motivo: "Cincuenta turnos de cada uno sin capturas ni jugadas de peón" };
    return null;
  }

  function fen(pos) {
    var filas = [];
    for (var r = 7; r >= 0; r--) {
      var s = "", vacias = 0;
      for (var f = 0; f < 8; f++) {
        var p = pos.b[r * 8 + f];
        if (!p) { vacias++; continue; }
        if (vacias) { s += vacias; vacias = 0; }
        s += p.c === "w" ? p.t.toUpperCase() : p.t;
      }
      if (vacias) s += vacias;
      filas.push(s);
    }
    return filas.join("/") + " " + pos.turno + " " + (pos.enroque || "-") + " " +
      (pos.ap >= 0 ? nombre(pos.ap) : "-") + " " + pos.medias + " 1";
  }

  /* La jugada escrita en SAN inglés, como la devuelve chess.js: los módulos del
     sitio la pasan a español o a palabras al mostrarla (ComandosTablero). No hay
     «#»: no hay mate. El «+» dice que el rey rival quedó atacado. */
  var LETRA = { k: "K", q: "Q", r: "R", b: "B", n: "N", p: "" };
  function san(pos, m, todas) {
    var s = "";
    if (m.enroque) s = m.enroque === "corto" ? "O-O" : "O-O-O";
    else if (m.t === "p") {
      if (m.captura) s += COLUMNAS[m.desde % 8] + "x";
      s += nombre(m.a);
      if (m.corona) s += "=" + LETRA[m.corona];
    } else {
      s += LETRA[m.t];
      var otras = (todas || jugadas(pos, pos.turno)).filter(function (x) { return x.t === m.t && x.a === m.a && x.desde !== m.desde; });
      if (otras.length) {
        var mismaCol = otras.some(function (x) { return x.desde % 8 === m.desde % 8; });
        var mismaFila = otras.some(function (x) { return Math.floor(x.desde / 8) === Math.floor(m.desde / 8); });
        s += !mismaCol ? COLUMNAS[m.desde % 8] : !mismaFila ? String(Math.floor(m.desde / 8) + 1) : nombre(m.desde);
      }
      if (m.captura) s += "x";
      s += nombre(m.a);
    }
    var n = hacer(pos, m);
    if (!n.ganador && reyAtacado(n)) s += "+";
    return s;
  }

  /* ------------------------------------------------------- la computadora
     Con dado no sirve el minimax de siempre: el rival no elige su mejor
     jugada, elige la mejor de la PIEZA QUE LE SALGA. Así que se promedia sobre
     las seis caras (expectimax): para cada jugada propia, qué tan bien le va al
     rival con cada número, y de eso el promedio. Capturar al rey gana en el
     acto. La profundidad y el azar separan los niveles:
       Fácil  — mira solo lo que gana ya, con mucho azar.
       Medio  — mira además qué puede hacerle el rival con cada número.
       Difícil — mira también su propia respuesta, otra vez con cada número. */
  var NIVELES = {
    1: { nombre: "Fácil", profundidad: 0, ruido: 260 },
    2: { nombre: "Medio", profundidad: 1, ruido: 25 },
    3: { nombre: "Difícil", profundidad: 2, ruido: 0 },
  };
  function evaluar(pos) {
    var s = 0;
    for (var i = 0; i < N; i++) {
      var p = pos.b[i];
      if (!p) continue;
      var v = VALOR[p.t], r = Math.floor(i / 8), f = i % 8;
      if (p.t === "p") v += (p.c === "w" ? r - 1 : 6 - r) * 10;
      if (p.t === "n" || p.t === "b") v += (f >= 2 && f <= 5 && r >= 2 && r <= 5) ? 12 : 0;
      s += p.c === "w" ? v : -v;
    }
    return pos.turno === "w" ? s : -s;
  }
  // Las jugadas que vale la pena mirar: coronar en torre o alfil nunca es mejor
  // que en dama (en caballo sí puede serlo).
  function paraPensar(ms) {
    return ms.filter(function (m) { return !m.corona || m.corona === "q" || m.corona === "n"; });
  }
  // Cuánto vale la posición para el que tiene el turno ANTES de tirar el dado.
  function antesDelDado(pos, prof) {
    if (prof <= 0) return evaluar(pos);
    if (finDe(pos)) return pos.ganador ? -GANA : 0;
    var todas = paraPensar(jugadas(pos, pos.turno)), suma = 0;
    for (var cara = 1; cara <= 6; cara++) suma += conDado(pos, todas, DADO[cara], prof);
    return suma / 6;
  }
  // Lo mejor que puede hacer el que tiene el turno si le salió la pieza `t`.
  function conDado(pos, todas, t, prof) {
    var ms = todas.filter(function (m) { return m.t === t; });
    if (!ms.length) return -antesDelDado(pasar(pos), prof - 1);
    var mejor = -Infinity;
    for (var i = 0; i < ms.length; i++) {
      if (ms[i].captura === "k") return GANA;
      var v = -antesDelDado(hacer(pos, ms[i]), prof - 1);
      if (v > mejor) mejor = v;
    }
    return mejor;
  }
  // La jugada interna elegida entre las de la pieza `t`. `azar` es una función
  // como Math.random (el verificador pasa una con semilla).
  function mejorJugada(pos, t, nivel, azar) {
    var cfg = NIVELES[nivel] || NIVELES[2];
    azar = azar || Math.random;
    var ms = paraPensar(jugadas(pos, pos.turno)).filter(function (m) { return m.t === t; });
    var mejor = null, mejorV = -Infinity;
    for (var i = 0; i < ms.length; i++) {
      if (ms[i].captura === "k") return ms[i];
      var v = -antesDelDado(hacer(pos, ms[i]), cfg.profundidad) + azar() * cfg.ruido;
      if (v > mejorV) { mejorV = v; mejor = ms[i]; }
    }
    return mejor;
  }

  /* ------------------------------------------- la partida, como en chess.js */
  function aFuera(pos, m, todas) {
    var flags = "";
    if (m.enroque) flags = m.enroque === "corto" ? "k" : "q";
    else if (m.alPaso) flags = "e";
    else if (m.doble) flags = "b";
    else if (m.captura) flags = "c";
    if (m.corona) flags = (m.captura ? "c" : "") + "p";
    if (!flags) flags = "n";
    var out = {
      color: pos.turno, from: nombre(m.desde), to: nombre(m.a), piece: m.t,
      flags: flags, san: san(pos, m, todas),
    };
    if (m.captura) out.captured = m.captura;
    if (m.corona) out.promotion = m.corona;
    return out;
  }

  function Partida() {
    this.pos = nuevaPosicion();
    this.dado = null;               // la cara que salió y todavía no se jugó
    this.pila = [];                 // las jugadas hechas (como chess.js)
    this.turnos = [];               // { color, dado, jugada | null (perdió el turno) }
  }
  Partida.prototype.get = function (sq) {
    var i = indice(sq);
    var p = i >= 0 ? this.pos.b[i] : null;
    return p ? { type: p.t, color: p.c } : null;
  };
  Partida.prototype.turn = function () { return this.pos.turno; };
  Partida.prototype.fen = function () { return fen(this.pos); };
  // «Jaque» acá quiere decir que tu rey está atacado: no obliga a nada, pero
  // conviene saberlo (el rival lo captura si le sale la pieza justa).
  Partida.prototype.in_check = function () { return !this.pos.ganador && reyAtacado(this.pos); };
  Partida.prototype.piezaDelDado = function () { return this.dado ? DADO[this.dado] : null; };
  // Las jugadas de la pieza del dado (ninguna si no se ha tirado o ya terminó).
  Partida.prototype.internas = function () {
    var t = this.piezaDelDado();
    if (!t || finDe(this.pos)) return [];
    return jugadas(this.pos, this.pos.turno).filter(function (m) { return m.t === t; });
  };
  Partida.prototype.moves = function (opts) {
    opts = opts || {};
    var pos = this.pos, todas = jugadas(pos, pos.turno), ms = this.internas();
    if (opts.square) {
      var i = indice(opts.square);
      ms = ms.filter(function (m) { return m.desde === i; });
    }
    var fuera = ms.map(function (m) { return aFuera(pos, m, todas); });
    return opts.verbose ? fuera : fuera.map(function (m) { return m.san; });
  };
  // Tirar el dado. `cara` (1–6) es para el dado de verdad y para el
  // verificador; sin ella, sale al azar. Devuelve { cara, pieza, jugadas }.
  Partida.prototype.tirar = function (cara, azar) {
    if (finDe(this.pos)) return null;
    if (this.dado) return { cara: this.dado, pieza: DADO[this.dado], jugadas: this.internas().length };
    cara = Number(cara);
    if (!(cara >= 1 && cara <= 6 && cara === Math.floor(cara))) cara = 1 + Math.floor((azar || Math.random)() * 6);
    this.dado = cara;
    return { cara: cara, pieza: DADO[cara], jugadas: this.internas().length };
  };
  // Perder el turno: solo si salió una pieza que no tiene jugada.
  Partida.prototype.pasar = function () {
    if (!this.dado || this.internas().length || finDe(this.pos)) return false;
    this.turnos.push({ color: this.pos.turno, dado: this.dado, jugada: null });
    this.pos = pasar(this.pos);
    this.dado = null;
    return true;
  };
  Partida.prototype.interna = function (jugada) {
    var desde = indice(jugada && jugada.from), a = indice(jugada && jugada.to);
    var cor = jugada && jugada.promotion ? String(jugada.promotion).toLowerCase() : null;
    var cand = this.internas().filter(function (m) { return m.desde === desde && m.a === a; });
    if (!cand.length) return null;
    if (cand[0].corona) return cand.filter(function (m) { return m.corona === (cor || "q"); })[0] || null;
    return cand[0];
  };
  // { from, to, promotion? } como en chess.js. Devuelve la jugada hecha o null.
  Partida.prototype.move = function (jugada) {
    var m = this.interna(jugada);
    if (!m) return null;
    var fuera = aFuera(this.pos, m, jugadas(this.pos, this.pos.turno));
    this.pila.push(fuera);
    this.turnos.push({ color: this.pos.turno, dado: this.dado, jugada: fuera });
    this.pos = hacer(this.pos, m);
    this.dado = null;
    return fuera;
  };
  Partida.prototype.history = function (opts) {
    return opts && opts.verbose ? this.pila.slice() : this.pila.map(function (j) { return j.san; });
  };
  Partida.prototype.fin = function () { return finDe(this.pos); };
  // La jugada que elige la computadora con el dado que salió, como la
  // devolvería moves({ verbose: true }); null si no tiene (le toca pasar).
  Partida.prototype.jugadaDeLaComputadora = function (nivel, azar) {
    var t = this.piezaDelDado();
    if (!t) return null;
    var m = mejorJugada(this.pos, t, nivel, azar);
    return m ? aFuera(this.pos, m) : null;
  };

  var API = {
    COLUMNAS: COLUMNAS, DADO: DADO, CARA: CARA, NOMBRE: NOMBRE, PLURAL: PLURAL, NIVELES: NIVELES,
    nombre: nombre, indice: indice, nuevaPosicion: nuevaPosicion, jugadas: jugadas,
    hacer: hacer, pasar: pasar, reyAtacado: reyAtacado, fen: fen, san: san, finDe: finDe,
    mejorJugada: mejorJugada, Partida: Partida,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (raiz) raiz.AjedrezDado = API;
})(typeof window !== "undefined" ? window : null);

/*! rev bfb5bbb0d2d82f9f */
