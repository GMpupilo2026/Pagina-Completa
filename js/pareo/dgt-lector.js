/* ===== Pareo para DGT — leer tableros DGT de verdad, sin LiveChess =====
 *
 * «Transmitir sin LiveChess» (pareo-dgt.html): la página abre el puerto COM de
 * cada cadena de tableros (o de cada tablero USB) con Web Serial, les pide las
 * jugadas y el reloj, arma cada partida con chess.js y la empuja a la ronda de
 * Lichess. Es lo que hace LiveChess, del otro lado de la misma conversación
 * que js/pareo/dgt-tablero.js (el tablero virtual) aprendió a contestar.
 *
 * El protocolo es el de la descripción oficial de DGT (dgtbrd.h, versión de
 * 2015, en test/dgtbrd-ruud.h del repositorio well69/picochess-1):
 *   - Se habla siempre en MODO BUS, como LiveChess: es el modo en que arranca
 *     el tablero y sirve igual para un tablero USB solo que para una cadena
 *     de 50. Cada pedido son 4 bytes: comando (0x81–0x8d), la dirección del
 *     tablero en dos bytes de 7 bits y la suma de los tres (módulo 128). La
 *     dirección es el número de serie (01025 → 08 01).
 *   - Cada respuesta: código, largo TOTAL en dos bytes de 7 bits, dirección,
 *     datos y la suma de todo lo anterior. Con la suma mal, se vuelve a pedir
 *     (los cambios, con 0x84: si no, se pierden).
 *   - Para encontrar los tableros de una cadena: ping a la dirección 0 (todos
 *     contestan, repartidos al azar en 1,1 s para no chocar), a cada uno que
 *     contestó se le manda «ignorar el próximo ping general» (0x8a) y se
 *     repite hasta que nadie nuevo conteste.
 *   - Las jugadas: 0x83 trae lo que pasó desde el último 0x83, en el formato
 *     de la memoria del tablero: 0x40–0x5f + casilla (una pieza que se apoya
 *     o se levanta: pieza 0), 0x60–0x69 / 0x70–0x79 + minutos + segundos (el
 *     reloj que quedó parado al apretar: 0x70 el de la izquierda), y etiquetas
 *     de un byte (0x6a encendido, 0x6f posición inicial…).
 *   - El reloj: 0x81 trae 7 bytes (BWTIME): horas, minutos y segundos (BCD)
 *     del lado derecho y del izquierdo, y el estado (corriendo, de quién es
 *     el turno, sin reloj). Si el 4.º o el 7.º byte terminan en 0x0a es un
 *     acuse del reloj, no tiempos.
 *   - Las casillas: 0 = a8 … 63 = h1, contando desde arriba a la izquierda
 *     con el conector a la izquierda. Si las blancas juegan del otro lado, el
 *     tablero no da vuelta la numeración: lo deduce la partida.
 *
 * La partida se arma con chess.js: después de cada respuesta se compara el
 * tablero de verdad con la posición; si coincide con la de una jugada legal
 * (o dos, en un blitz rápido) se anota; si coincide con una posición de hace
 * poco, alguien corrigió una jugada y se vuelve atrás; si no coincide con
 * nada (una pieza en la mano) se espera.
 *
 *   DgtLector.crearFlujo()                → { empujar(bytes) → [mensajes] }
 *   DgtLector.pedido(cmd, dir)            → los 4 bytes de un pedido en modo bus
 *   DgtLector.leerBus(msg)                → { codigo, dir, datos } | null (suma mal)
 *   DgtLector.leerMemoria(datos)          → [{ tipo: "pieza"|"reloj"|"marca", … }]
 *   DgtLector.leerReloj(datos)            → { derecha, izquierda, corriendo, turno, sinReloj } | null
 *   DgtLector.crearPartida(Chess, opc)    → la partida de un tablero (ver abajo);
 *                                           opc.guardada: lo que dio p.guardar(), para seguirla
 *   DgtLector.textoPgn(jugadas, tiempos, resultado, comentarios) → «1. e4 { [%clk 0:04:58] } … 1-0»
 *       comentarios: { índice de la jugada (0 = la primera): texto }, el del
 *       comentarista; va en el mismo { } que el reloj, como lo lee Lichess.
 *   DgtLector.reglasDeTablas(Chess, jugadas) → { repeticion, cincuenta, automatica }: la triple
 *                                           repetición y las 50 jugadas sobre la posición de ahora
 *   DgtLector.armadoInicial(casillas)   → { orientacion, diferencias }: lo que tiene encima contra la
 *                                           posición inicial (derecho, dado vuelta o de costado)
 *   DgtLector.textoArmado(armado)        → [«falta un caballo blanco en g1», …]: qué arreglar
 *   DgtLector.partidasDeMemoria(Chess, eventos) → [{ jugadas, tiempos, resultado, rehechas, dudoso }]: las partidas
 *                                           que quedaron en la memoria del tablero (lo que trae 0x86)
 *   DgtLector.partidasPorCaminos(Chess, eventos) → lo mismo, sin que una jugada mal leída la trabe (ver abajo)
 *   DgtLector.crearCadena(puerto, opc)    → encontrar y leer los tableros de un puerto
 *
 * Lógica pura (recibe la clase Chess y el puerto), para el navegador y Node:
 * lo prueba verificar-pareo-dgt-lector.js con los tableros virtuales.
 */
(function (raiz) {
  "use strict";

  const ESPERA_LARGA_MS = 15000;   // 8192 bytes, el mensaje más largo que se acepta, son unos 9 s a 9600 baudios
  const CMD = { RELOJ: 0x81, TABLERO: 0x82, CAMBIOS: 0x83, REPETIR: 0x84, MEMORIA: 0x86, PING: 0x87, IGNORAR_PING: 0x8a, VERSION: 0x8b };
  const MSG = { TABLERO: 0x83, RELOJ: 0x84, CAMBIOS: 0x85, MEMORIA: 0x86, PING: 0x87, VERSION: 0x89 };
  const INICIAL = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
  const LETRA = ".PRNBKQprnbkq";

  const suma = (bytes) => bytes.reduce((a, b) => a + b, 0) & 0x7f;
  const direccion = (n) => [(n >> 7) & 0x7f, n & 0x7f];
  const pedido = (cmd, dir) => { const d = direccion(dir); return [cmd, d[0], d[1], suma([cmd, d[0], d[1]])]; };

  // ------------------------------------------------------------ los mensajes

  // Junta los bytes que llegan (en pedazos, como los da el puerto) en
  // mensajes enteros. Un mensaje empieza con un byte con el bit 0x80 y trae su
  // largo total; lo que no empieza así (ruido, un choque en el bus) se tira
  // byte a byte hasta encontrar un comienzo creíble.
  //
  // «Creíble» es: un código que un tablero manda (0x83–0x89), con el largo
  // que ese código puede tener, y la suma bien. Sin eso, el eco de un pedido
  // (algunos adaptadores del bus devuelven lo que manda la computadora: 83 23
  // 36 3c al tablero 4534) se leía como un mensaje de 4534 bytes y la página
  // se quedaba esperándolo, tragándose todas las respuestas de verdad: los
  // tableros se encontraban (el ping general va a la dirección 0, un largo
  // imposible) y después ninguno contestaba (pasó con la primera cadena de
  // verdad, el 2/11).
  const LARGO_MAXIMO = { 0x83: 70, 0x84: 13, 0x85: 0x2000, 0x86: 0x2000, 0x87: 6, 0x88: 6, 0x89: 16 };
  function crearFlujo() {
    let buf = [];
    return {
      empujar(bytes) {
        for (const b of bytes) buf.push(b);
        const out = [];
        for (;;) {
          while (buf.length && !LARGO_MAXIMO[buf[0]]) buf.shift();
          if (buf.length < 3) break;
          const largo = (buf[1] << 7) | buf[2];
          if ((buf[1] & 0x80) || (buf[2] & 0x80) || largo < 6 || largo > LARGO_MAXIMO[buf[0]]) { buf.shift(); continue; }
          if (buf.length < largo) break;
          const m = buf.slice(0, largo);
          if (suma(m.slice(0, -1)) !== m[m.length - 1]) { buf.shift(); continue; }
          out.push(m);
          buf = buf.slice(largo);
        }
        return out;
      },
      pendiente: () => buf.length,
      vaciar() { buf = []; },
    };
  }

  // Una respuesta en modo bus, con su suma comprobada.
  function leerBus(m) {
    if (!m || m.length < 6) return null;
    const largo = (m[1] << 7) | m[2];
    if (largo !== m.length || suma(m.slice(0, -1)) !== m[m.length - 1]) return null;
    return { codigo: m[0], dir: (m[3] << 7) | m[4], datos: m.slice(5, -1) };
  }

  const bcd = (b) => ((b >> 4) & 0x0f) * 10 + (b & 0x0f);

  // Los 7 bytes del reloj (BWTIME), o null si es un acuse del reloj.
  function leerReloj(d) {
    if (!d || d.length < 7) return null;
    if ((d[0] & 0x0f) === 0x0a || (d[3] & 0x0f) === 0x0a) return null;
    const lado = (h, m, s) => ({ segundos: (h & 0x0f) * 3600 + bcd(m) * 60 + bcd(s), bandera: !!(h & 0x10) || !!(h & 0x40) });
    const st = d[6];
    return {
      derecha: lado(d[0], d[1], d[2]),
      izquierda: lado(d[3], d[4], d[5]),
      corriendo: !!(st & 0x01),
      // De quién es el reloj que baja. Medido con relojes de verdad (26/12/2026,
      // las 14 partidas en juego del Metropolitano A): con 0x10 baja el de la
      // derecha y con 0x08 el de la izquierda, al revés de como se leía.
      turno: st & 0x08 ? "izquierda" : st & 0x10 ? "derecha" : null,
      bateriaBaja: !!(st & 0x04),
      sinReloj: !!(st & 0x20),
    };
  }

  // La memoria del tablero (lo que trae 0x83 o 0x86), evento por evento.
  function leerMemoria(d) {
    const out = [];
    for (let i = 0; i < d.length; i++) {
      const b = d[i];
      if (b >= 0x40 && b <= 0x5f) {
        if (i + 1 >= d.length) break;
        out.push({ tipo: "pieza", casilla: d[i + 1] & 0x3f, pieza: b & 0x0f });
        i += 1;
      } else if ((b >= 0x60 && b <= 0x69) || (b >= 0x70 && b <= 0x79)) {
        if (i + 2 >= d.length) break;
        out.push({ tipo: "reloj", lado: b & 0x10 ? "izquierda" : "derecha", segundos: (b & 0x0f) * 3600 + bcd(d[i + 1]) * 60 + bcd(d[i + 2]) });
        i += 2;
      } else {
        const marcas = { 0x6a: "encendido", 0x6c: "cuatro-filas", 0x6d: "vacio", 0x6f: "inicio", 0x7a: "inicio-rotado", 0x7b: "comienzo", 0x7c: "reinicio" };
        if (marcas[b]) out.push({ tipo: "marca", marca: marcas[b] });
      }
    }
    return out;
  }

  // ------------------------------------------------------------ la partida

  // Las 64 casillas (orden DGT) como la parte de piezas de un FEN.
  function colocacion(casillas) {
    let s = "";
    for (let f = 0; f < 8; f++) {
      let vacias = 0;
      for (let c = 0; c < 8; c++) {
        const p = casillas[f * 8 + c] || 0;
        const l = p > 0 && p < 13 ? LETRA[p] : null;
        if (!l) { vacias += 1; continue; }
        if (vacias) { s += vacias; vacias = 0; }
        s += l;
      }
      if (vacias) s += vacias;
      if (f < 7) s += "/";
    }
    return s;
  }
  const girar = (casillas) => casillas.slice().reverse();
  const nombre = (i) => String.fromCharCode(97 + (i % 8)) + (8 - Math.floor(i / 8));
  // La parte de piezas de un FEN, casilla por casilla (de a8 a h1).
  function expandir(piezas) {
    const out = [];
    for (const ch of piezas) {
      if (ch === "/") continue;
      if (ch >= "1" && ch <= "8") for (let i = 0; i < Number(ch); i++) out.push(".");
      else out.push(ch);
    }
    return out;
  }
  const piezasDe = (fen) => String(fen).split(" ")[0];

  const reloj = (seg) => {
    const s = Math.max(0, Math.round(seg));
    return Math.floor(s / 3600) + ":" + String(Math.floor(s / 60) % 60).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
  };

  // ------------------------------------------------------------ la jugada probable

  // Cuando el tablero no coincide con ninguna jugada legal, qué se jugó según
  // las piezas: lo que se movió de una casilla a otra, y por qué chess.js no
  // lo acepta (fuera de turno, deja al rey en jaque, esa pieza no se mueve
  // así). Es lo que el árbitro necesita para ir a la mesa sabiendo qué mirar.
  //   jugadaProbable(Chess, fen, piezas) → { jugada, color, legal, motivo, articulo, antes, texto, sancion } | null
  //   articulo: el de las Leyes del Ajedrez de la FIDE que dice por qué no
  //   vale (3.1 a 3.9); sancion: qué hace el árbitro si ya se apretó el reloj
  //   (art. 7.5), solo con una jugada ilegal. El texto lleva el artículo; la
  //   sanción va aparte, porque la versión corta para la tablet del árbitro
  //   (480 caracteres) no la aguanta.
  //   fen: la posición de la partida; piezas: la parte de piezas de un FEN con
  //   el tablero de verdad. Sin diferencias, null.
  const LETRA_ES = { k: "R", q: "D", r: "T", b: "A", n: "C", p: "" };
  const NOMBRE_ES = { k: "el rey", q: "la dama", r: "la torre", b: "el alfil", n: "el caballo", p: "el peón" };
  const PIEZA_SUELTA = { k: "el rey", q: "una dama", r: "una torre", b: "un alfil", n: "un caballo", p: "un peón" };
  const colorDe = (c) => (c === c.toUpperCase() ? "w" : "b");
  const colorTxt = (c) => (c === "w" ? "las blancas" : "las negras");
  const conColor = (c) => {
    const t = c.toLowerCase(), fem = t === "q" || t === "r";
    return PIEZA_SUELTA[t] + (colorDe(c) === "w" ? (fem ? " blanca" : " blanco") : (fem ? " negra" : " negro"));
  };
  const idx = (sq) => (8 - Number(sq[1])) * 8 + (sq.charCodeAt(0) - 97);
  const esEnroque = (j) => j.pieza.toLowerCase() === "k" && Math.abs(j.from.charCodeAt(0) - j.to.charCodeAt(0)) === 2;

  // Lee las diferencias como UNA jugada (normal, captura, coronación, al paso o
  // enroque): { pieza, from, to, promo, captura, comePropia } o null.
  function comoUnaJugada(a, b) {
    const dif = [];
    for (let i = 0; i < 64; i++) if (a[i] !== b[i]) dif.push(i);
    const pone = dif.filter((i) => b[i] !== ".");
    const quita = dif.filter((i) => b[i] === "." && a[i] !== ".");
    // El enroque: el rey y la torre del mismo color en casillas nuevas.
    if (pone.length === 2 && quita.length === 2) {
      const rey = pone.find((i) => b[i].toLowerCase() === "k"), torre = pone.find((i) => b[i].toLowerCase() === "r");
      if (rey == null || torre == null || colorDe(b[rey]) !== colorDe(b[torre])) return null;
      const deRey = quita.find((i) => a[i] === b[rey]);
      if (deRey == null || !quita.some((i) => a[i] === b[torre]) || Math.abs(deRey - rey) !== 2) return null;
      return { pieza: b[rey], from: nombre(deRey), to: nombre(rey), promo: null, captura: false, comePropia: false };
    }
    if (pone.length !== 1 || quita.length < 1 || quita.length > 2) return null;
    const d = pone[0], X = b[d], c = colorDe(X);
    const corona = Math.floor(d / 8) === (c === "w" ? 0 : 7) && X.toLowerCase() !== "p" && X.toLowerCase() !== "k";
    const desde = quita.filter((i) => a[i] === X || (corona && a[i] === (c === "w" ? "P" : "p")));
    if (desde.length !== 1) return null;
    const o = desde[0];
    const otra = quita.find((i) => i !== o);
    // La segunda casilla vacía solo puede ser el peón comido al paso.
    if (otra != null && !(a[o].toLowerCase() === "p" && a[otra].toLowerCase() === "p" && colorDe(a[otra]) !== c &&
      Math.floor(otra / 8) === Math.floor(o / 8) && otra % 8 === d % 8)) return null;
    return { pieza: a[o], from: nombre(o), to: nombre(d), promo: a[o] !== X ? X.toLowerCase() : null,
      captura: a[d] !== "." || otra != null, comePropia: a[d] !== "." && colorDe(a[d]) === c };
  }

  // En notación larga y en español: «Cf3-g5», «Ab4xe1», «e7-e8=D», «O-O».
  const escribir = (j) => esEnroque(j) ? (j.to[0] === "g" ? "O-O" : "O-O-O")
    : LETRA_ES[j.pieza.toLowerCase()] + j.from + (j.captura ? "x" : "-") + j.to + (j.promo ? "=" + LETRA_ES[j.promo] : "");

  // ¿Por qué chess.js no acepta esa jugada? null si es legal.
  // El artículo de las Leyes de la FIDE de cómo se mueve cada pieza.
  const ART_PIEZA = { b: "3.2", r: "3.3", q: "3.4", n: "3.6", p: "3.7", k: "3.8.1" };
  const SANCION = "Si ya apretó el reloj, es una jugada ilegal completada (art. 7.5): se vuelve a la posición de antes y juega con la misma pieza si puede (art. 4.3); " +
    "el rival recibe dos minutos más (uno en blitz), y la segunda jugada ilegal completada del mismo jugador pierde la partida (tablas si el rival ya no puede dar mate). Lo decide el árbitro.";
  // ¿Un alfil, una torre o una dama que va por su línea pero con algo en medio? (art. 3.5)
  function salta(ch, j) {
    const t = j.pieza.toLowerCase();
    if (!"brq".includes(t)) return false;
    const f0 = j.from.charCodeAt(0) - 97, r0 = Number(j.from[1]), f1 = j.to.charCodeAt(0) - 97, r1 = Number(j.to[1]);
    const df = f1 - f0, dr = r1 - r0;
    const recta = df === 0 || dr === 0, diagonal = Math.abs(df) === Math.abs(dr);
    if (!((t === "r" && recta) || (t === "b" && diagonal) || (t === "q" && (recta || diagonal)))) return false;
    const n = Math.max(Math.abs(df), Math.abs(dr));
    for (let i = 1; i < n; i++) if (ch.get(String.fromCharCode(97 + f0 + Math.sign(df) * i) + (r0 + Math.sign(dr) * i))) return true;
    return false;
  }
  function porQue(Chess, fen, j) {
    const c = colorDe(j.pieza);
    const partes = fen.split(" ");
    const enTurno = partes[1] === c;
    const igual = (m) => m.from === j.from && m.to === j.to && (!j.promo || m.promotion === j.promo);
    if (enTurno && new Chess(fen).moves({ verbose: true }).some(igual)) return { motivo: null, articulo: null };
    const fuera = enTurno ? "" : "le tocaba a " + colorTxt(partes[1]);
    // Las jugadas de ese color, como si le tocara (sin el al paso: ese derecho
    // era de quien estaba en turno).
    const suyo = new Chess();
    if (!suyo.load([partes[0], c, partes[2], enTurno ? partes[3] : "-", partes[4] || "0", partes[5] || "1"].join(" "))) return { motivo: fuera || "no es una jugada posible", articulo: null };
    let porque = "", articulo = null;
    if (j.comePropia) { porque = "cae sobre una pieza de su propio color"; articulo = "3.1"; }
    else if (!suyo.moves({ legal: false, verbose: true }).some(igual)) {
      if (esEnroque(j)) { porque = "no se puede enrocar así (el rey o la torre ya se movieron, o el rey está en jaque o pasa por una casilla atacada)"; articulo = "3.8.2"; }
      else if (salta(suyo, j)) { porque = NOMBRE_ES[j.pieza.toLowerCase()] + " no puede saltar por encima de otra pieza"; articulo = "3.5"; }
      else { porque = NOMBRE_ES[j.pieza.toLowerCase()] + " no se mueve así"; articulo = ART_PIEZA[j.pieza.toLowerCase()]; }
    } else if (!suyo.moves({ verbose: true }).some(igual)) {
      porque = suyo.in_check() ? "su rey estaba en jaque y esa jugada no lo saca del jaque" : "deja a su propio rey en jaque";
      articulo = "3.9.2";
    }
    if (fuera && porque) return { motivo: fuera + ", y además " + porque, articulo };
    return { motivo: fuera || porque || null, articulo: porque ? articulo : null };
  }

  function jugadaProbable(Chess, fen, piezas) {
    const a = expandir(piezasDe(fen)), b = expandir(piezas);
    const dif = [];
    for (let i = 0; i < 64; i++) if (a[i] !== b[i]) dif.push(i);
    if (!dif.length) return null;
    const armar = (j, fenDe, antes) => {
      const { motivo, articulo } = porQue(Chess, fenDe, j);
      const color = colorTxt(colorDe(j.pieza));
      const jugada = escribir(j);
      const que = esEnroque(j) ? "el enroque " + jugada : jugada + " (" + NOMBRE_ES[j.pieza.toLowerCase()] + " de " + j.from + " a " + j.to + ")";
      const texto = "Según las piezas, " + (antes ? "después de " + antes + ", " : "") + color + " jugaron " + que +
        (motivo ? ": es ilegal, porque " + motivo + (articulo ? " (Leyes de la FIDE, art. " + articulo + ")" : "") + "." : ", que es legal: el tablero no la registró (quizá una pieza quedó mal apoyada).");
      return { jugada, color, legal: !motivo, motivo, articulo: motivo ? articulo : null, antes: antes || null, texto, sancion: motivo ? SANCION : null };
    };
    const j = comoUnaJugada(a, b);
    if (j) return armar(j, fen);
    // Una jugada buena y después la que no: se prueba cada jugada legal que
    // sale de una casilla que cambió.
    const ch = new Chess(fen);
    for (const m of ch.moves({ verbose: true })) {
      if (!dif.includes(idx(m.from))) continue;
      ch.move(m);
      const fen2 = ch.fen();
      ch.undo();
      const j2 = comoUnaJugada(expandir(piezasDe(fen2)), b);
      if (j2) { const r = armar(j2, fen2, espSan(m.san)); if (!r.legal) return r; }
    }
    // Ni una ni dos: se dice qué casillas no cuadran.
    const solo = (texto) => ({ jugada: null, color: null, legal: false, motivo: null, articulo: null, antes: null, texto, sancion: null });
    if (dif.length === 1) {
      const i = dif[0];
      if (b[i] === ".") return solo("Según las piezas, falta " + conColor(a[i]) + " en " + nombre(i) + ": ¿se cayó o la levantaron?");
      if (a[i] === ".") return solo("Según las piezas, sobra " + conColor(b[i]) + " en " + nombre(i) + ", que en la partida está vacía.");
      return solo("Según las piezas, en " + nombre(i) + " hay " + conColor(b[i]) + " y en la partida " + conColor(a[i]) + ".");
    }
    const lista = dif.slice(0, 4).map((i) => nombre(i) + ": " + (b[i] === "." ? "vacía en el tablero; en la partida, " + conColor(a[i])
      : "en el tablero " + conColor(b[i]) + (a[i] === "." ? "; en la partida, vacía" : "; en la partida, " + conColor(a[i]))));
    return solo("Según las piezas, no es una sola jugada: " + lista.join(" · ") + (dif.length > 4 ? " y " + (dif.length - 4) + " casillas más" : "") + ".");
  }
  // El SAN de chess.js con las letras en español (Nf3 → Cf3).
  const espSan = (san) => String(san).replace(/[KQRBN]/g, (l) => LETRA_ES[l.toLowerCase()]);

  // La partida de un tablero. Se le pasa lo que llega del tablero y devuelve
  // las jugadas nuevas.
  //   opciones.atras: hasta cuántas jugadas puede corregir (volver atrás); 4.
  //   opciones.blancasA: "izquierda" | "derecha" | null (lo deduce del reloj).
  function crearPartida(Chess, opciones) {
    const o = opciones || {};
    const chess = new Chess();
    const casillas = new Array(64).fill(0);
    let rotado = null;              // ¿las blancas juegan del lado contrario al conector?
    let blancasA = o.blancasA || null;
    // Antes de la primera jugada, el reloj que corre es el de las blancas: se
    // sabe de qué lado juegan sin esperar a que alguien juegue (para mostrar y
    // transmitir el reloj desde que lo ponen a correr). Es provisional: si
    // tocaron el reloj antes de empezar, la primera jugada lo corrige.
    let blancasAntes = null;
    let alRevesEn = -1;             // la última que se contó
    let alReves = 0;                // jugadas seguidas en que apretó el reloj del otro lado (ver relojParado)
    let desde = null;               // el FEN desde el que se sigue, si faltan las jugadas del comienzo (ver seguirDesdeAqui)
    const relojes = [];             // segundos que le quedaban a quien hizo cada jugada
    const sans = [];                // las jugadas en SAN: chess.history() las vuelve a armar todas cada vez (caro)
    // De cada jugada: a qué hora se anotó (la línea de tiempo para un reclamo)
    // y de dónde salió: "t" del tablero, "m" a mano, "r" rehecha (el tablero
    // no la vio: un corte de luz o de señal).
    const horas = [], origenes = [];
    let aMano = false;              // el tablero no cuenta: las jugadas se anotan en la pantalla
    let ultimoReloj = null;
    let resultado = "*";
    let trabadaDesde = null;        // desde cuándo el tablero no coincide con la partida
    // Dónde se detuvo el reloj (con la partida empezada y sin bandera): al
    // terminar, los jugadores paran el reloj y muchas veces siguen moviendo
    // piezas para analizar. Esas jugadas no son de la partida: quien mira
    // decide si terminó ahí (terminarEn) o si siguen jugando (seguir).
    let parado = null;              // { jugadas, desde }
    let seguirHastaQueCorra = false;   // «Siguen jugando»: no se vuelve a preguntar hasta que el reloj corra
    let cerrada = false;            // terminada en una jugada: lo que se mueva después ya no cuenta
    const ahoraMs = o.ahora || (() => Date.now());
    const p = { cambios: 0 };

    const fisico = () => (rotado ? girar(casillas) : casillas);
    const ladoDe = (color) => (!blancasA ? null : color === "w" ? blancasA : blancasA === "izquierda" ? "derecha" : "izquierda");

    function ponerResultado() {
      if (chess.in_checkmate()) resultado = chess.turn() === "w" ? "0-1" : "1-0";
      // La triple repetición no: sobre el tablero hay que reclamarla, y la anota el árbitro.
      else if (chess.in_stalemate() || chess.insufficient_material()) resultado = "1/2-1/2";
    }

    // Busca la jugada (o las dos) que llevan de la posición de la partida a
    // la del tablero.
    function buscar(objetivo) {
      // Solo se prueban las jugadas que salen de una casilla que cambió: una
      // jugada deja vacía la casilla de donde sale, y la del rival no la puede
      // volver a llenar con lo mismo. Así, con 50 tableros y alguien con una
      // pieza en la mano, no se prueban las 1200 parejas de jugadas cada vez.
      const antes = expandir(piezasDe(chess.fen())), despues = expandir(objetivo);
      const cambio = new Set();
      for (let i = 0; i < 64; i++) if (antes[i] !== despues[i]) cambio.add(nombre(i));
      if (!cambio.size || cambio.size > 10) return null;
      // chess.js arma el SAN de cada jugada que genera (caro): se le piden solo
      // las de las casillas que cambiaron.
      const desde = () => [].concat(...[...cambio].map((sq) => chess.moves({ square: sq, verbose: true })));
      const primeras = desde();
      for (const m of primeras) {
        chess.move(m);
        const una = piezasDe(chess.fen()) === objetivo;
        chess.undo();
        if (una) return [m];
      }
      for (const m of primeras) {
        chess.move(m);
        for (const m2 of desde()) {
          chess.move(m2);
          const dos = piezasDe(chess.fen()) === objetivo;
          chess.undo();
          if (dos) { chess.undo(); return [m, m2]; }
        }
        chess.undo();
      }
      return null;
    }

    // ---- Seguir desde la posición de ahora: a la partida le faltan jugadas
    // del comienzo que nadie leyó (un corte con las partidas andando). La base
    // va SIEMPRE con las blancas por jugar: todo lo demás (los relojes, el
    // número de la jugada, la sala) cuenta de a pares desde las blancas. Si en
    // realidad les tocaba a las negras, su primera jugada no se anota: la base
    // pasa a ser la posición de después (jugaronLasNegras).
    function ponerBase(piezas, resto) {
      const en = (sq, l) => expandir(piezas)[idx(sq)] === l;
      const enroques = (en("e1", "K") ? (en("h1", "R") ? "K" : "") + (en("a1", "R") ? "Q" : "") : "") +
        (en("e8", "k") ? (en("h8", "r") ? "k" : "") + (en("a8", "r") ? "q" : "") : "");
      const fen = piezas + (resto || " w " + (enroques || "-") + " - 0 1");
      if (!chess.load(fen)) return false;
      desde = fen;
      return true;
    }
    function jugaronLasNegras(objetivo) {
      const base = desde;
      chess.load(base.replace(" w ", " b "));
      const m = buscar(objetivo);
      if (!m) { chess.load(base); return null; }
      chess.move(m[0]);
      const f = chess.fen().split(" ");
      ponerBase(f[0], " w " + f[2] + " " + f[3] + " 0 1");
      blancasAntes = null;                 // el reloj que corría era el de las negras
      p.cambios += 1;
      return m.slice(1);
    }
    // Solo sin jugadas: Lichess no cambia la posición inicial de una partida
    // que ya tiene más de una. Devuelve si se pudo (un rey de cada color y
    // ningún peón en la primera ni en la última fila).
    // Con `soltar`, también con jugadas: se sueltan (lo pide una persona, que
    // tiene que borrar esa partida en Lichess para que entre de nuevo).
    p.seguirDesdeAqui = function (soltar) {
      if (rotado === null || (sans.length && !soltar) || resultado !== "*" || cerrada || aMano) return false;
      const piezas = colocacion(fisico()), filas = piezas.split("/");
      if (piezas === INICIAL || (piezas.match(/K/g) || []).length !== 1 || (piezas.match(/k/g) || []).length !== 1 || /p/i.test(filas[0] + filas[7])) return false;
      const antes = chess.fen();
      if (!sans.length && !ponerBase(piezas)) { chess.load(antes); return false; }
      if (sans.length) {
        if (!new Chess().load(piezas + " w - - 0 1")) return false;
        sans.length = 0; relojes.length = 0; horas.length = 0; origenes.length = 0; parado = null;
        ponerBase(piezas);
      }
      blancasA = null; blancasAntes = null; trabadaDesde = null;
      p.cambios += 1;
      return true;
    };
    p.desde = () => desde;
    // Trabada y con jugadas: ¿lo que hay encima puede ser la misma partida, más
    // adelante? Las piezas no vuelven: si hay más que antes (se tolera una mal
    // puesta) están armando la siguiente, y los reyes juntos son la marca de que
    // terminó. Así una partida entera no se suelta sola al recoger las piezas.
    p.puedeSerMasAdelante = function () {
      if (rotado === null) return false;
      const a = expandir(piezasDe(chess.fen())), b = expandir(colocacion(fisico()));
      const cuantas = (x, re) => x.filter((l) => re.test(l)).length;
      for (const re of [/[A-Z]/, /[a-z]/, /P/, /p/]) if (cuantas(b, re) > cuantas(a, re) + 1) return false;
      const K = b.indexOf("K"), k = b.indexOf("k");
      return K >= 0 && k >= 0 && Math.max(Math.abs((K >> 3) - (k >> 3)), Math.abs((K & 7) - (k & 7))) > 1;
    };
    // La partida entera, como quedó en la memoria del tablero (una de
    // partidasDeMemoria). Entra solo si trae más jugadas que la de ahora y
    // termina en lo que el tablero tiene encima, o a una o dos jugadas (leer la
    // memoria tarda, y mientras tanto siguen jugando), o a una pieza en la mano.
    // Con `elegida`, la eligió una persona de la lista: entra aunque la partida
    // ya tenga resultado (se respeta) o las piezas ya se hayan movido.
    p.ponerDeMemoria = function (x, elegida) {
      if (!x || !x.jugadas.length || aMano) return false;
      if (!elegida && (desde && sans.length || resultado !== "*" || cerrada || x.jugadas.length <= sans.length)) return false;
      const ch = new Chess();
      for (const san of x.jugadas) if (!ch.move(san)) return false;
      const final = expandir(piezasDe(ch.fen()));
      const lejos = (cs) => expandir(colocacion(cs)).filter((l, i) => l !== final[i]).length;
      const giro = elegida && rotado !== null ? rotado : lejos(girar(casillas)) < lejos(casillas);
      if (!elegida && lejos(giro ? girar(casillas) : casillas) > 10) return false;
      const prueba = crearPartida(Chess, { guardada: { jugadas: x.jugadas, rotado: giro } });
      prueba.tablero(casillas);
      if (!elegida && (prueba.jugadas().length < x.jugadas.length || prueba.diferencias().length > 2)) return false;
      const viejas = horas.slice(), iguales = sans.findIndex((san, i) => san !== x.jugadas[i]);
      const k = iguales < 0 ? sans.length : iguales;
      chess.reset(); desde = null; rotado = giro;
      sans.length = 0; relojes.length = 0; horas.length = 0; origenes.length = 0;
      x.jugadas.forEach((san, i) => {
        sans.push(chess.move(san).san);
        relojes.push(x.tiempos && x.tiempos[i] != null ? x.tiempos[i] : null);
        horas.push(i < k ? viejas[i] : ahoraMs());
        origenes.push(x.rehechas ? "r" : "t");
      });
      if (x.blancasA) blancasA = x.blancasA;
      trabadaDesde = null;
      if (resultado === "*") ponerResultado();
      p.cambios += 1;
      p.revisar();
      anotarTrabada();
      return true;
    };

    // Una jugada más (o varias), con su hora y de dónde salió.
    function anotar(movs, origen) {
      const nuevas = movs.map((m) => chess.move(m).san);
      for (const san of nuevas) { sans.push(san); relojes.push(null); horas.push(ahoraMs()); origenes.push(origen || "t"); }
      return nuevas;
    }
    // Quita las últimas k jugadas (de la partida y de chess.js).
    function quitar(k) {
      for (let i = 0; i < k && sans.length; i++) { chess.undo(); sans.pop(); relojes.pop(); horas.pop(); origenes.pop(); }
    }

    p.revisar = function () {
      if (resultado !== "*" || cerrada || aMano) return { nuevas: [], atras: 0 };
      if (rotado === null) {
        if (colocacion(casillas) === INICIAL) rotado = false;
        else if (colocacion(girar(casillas)) === INICIAL) rotado = true;
        else return { nuevas: [], atras: 0 };   // todavía no está armado: se espera la posición inicial
        p.cambios += 1;   // «Lista para empezar»: sin esto, la fila seguía en «Esperando la posición inicial»
      }
      const ahora = colocacion(fisico());
      if (ahora === piezasDe(chess.fen())) return { nuevas: [], atras: 0 };
      // Seguía desde una posición a medias y las piezas se volvieron a armar
      // sin ninguna jugada: es la partida de verdad, desde el principio.
      if (desde && !sans.length && ahora === INICIAL) { chess.reset(); desde = null; blancasA = null; blancasAntes = null; p.cambios += 1; return { nuevas: [], atras: 0 }; }
      let encontradas = buscar(ahora);
      if (!encontradas && desde && !sans.length) encontradas = jugaronLasNegras(ahora);
      if (encontradas && !encontradas.length) return { nuevas: [], atras: 0 };
      if (encontradas) {
        const nuevas = anotar(encontradas);
        ponerResultado();
        p.cambios += 1;
        return { nuevas, atras: 0 };
      }
      // Las piezas otra vez en la posición inicial no son una corrección: se
      // terminó la partida y se arma la siguiente (y si se tomara por «deshacer
      // todo», una partida corta se borraría entera).
      if (ahora === INICIAL) return { nuevas: [], atras: 0 };
      // Una corrección: el tablero volvió a una posición de hace poco, o se
      // leyó mal una jugada a medio hacer (en un enroque que empieza por la
      // torre, Tf1 parece una jugada entera hasta que llega el rey: se vuelve
      // atrás la Tf1 y aparece O-O).
      const hechas = chess.history({ verbose: true });
      for (let k = 1; k <= Math.min(o.atras || 4, hechas.length); k++) {
        for (let i = 0; i < k; i++) chess.undo();
        const otra = piezasDe(chess.fen()) === ahora ? [] : buscar(ahora);
        if (otra) {
          // chess.js ya volvió k atrás: se recortan las listas a la par.
          sans.splice(sans.length - k, k); relojes.splice(relojes.length - k, k); horas.splice(horas.length - k, k); origenes.splice(origenes.length - k, k);
          const nuevas = anotar(otra);
          ponerResultado();
          p.cambios += 1;
          return { nuevas, atras: k };
        }
        for (let i = hechas.length - k; i < hechas.length; i++) chess.move(hechas[i]);
      }
      return { nuevas: [], atras: 0 };       // una pieza en la mano: se espera
    };

    // Las casillas donde el tablero no coincide con la partida (con la partida
    // empezada): [{ casilla: "e4", tablero: "N", partida: "." }]. Vacío si
    // coincide; null si todavía espera la posición inicial.
    p.diferencias = function () {
      if (rotado === null) return null;
      const a = expandir(colocacion(fisico())), b = expandir(piezasDe(chess.fen()));
      const out = [];
      for (let i = 0; i < 64; i++) if (a[i] !== b[i]) out.push({ casilla: nombre(i), tablero: a[i], partida: b[i] });
      return out;
    };
    // Una pieza en la mano dura segundos; una pieza mal puesta o una jugada
    // ilegal, mucho más: quien mira cuánto lleva así decide si avisar.
    function anotarTrabada() {
      const d = resultado === "*" && !cerrada && !aMano ? p.diferencias() : [];
      if (d && d.length) { if (trabadaDesde === null) trabadaDesde = ahoraMs(); }
      else trabadaDesde = null;
    }
    p.trabadaDesde = () => trabadaDesde;
    // Qué se jugó según las piezas, cuando no coincide con ninguna jugada
    // legal (ver jugadaProbable). null si coincide o espera la posición inicial.
    p.jugadaProbable = () => (rotado === null || resultado !== "*" || cerrada || aMano ? null : jugadaProbable(Chess, chess.fen(), colocacion(fisico())));

    // Lo que trae el tablero.
    p.tablero = function (todas) { for (let i = 0; i < 64; i++) casillas[i] = todas[i] || 0; const r = p.revisar(); anotarTrabada(); return r; };
    p.memoria = function (eventos) {
      let nuevas = [], atras = 0;
      const juntar = (r) => { if (r.atras) { nuevas = nuevas.slice(0, Math.max(0, nuevas.length - r.atras)); atras += r.atras; } nuevas = nuevas.concat(r.nuevas); };
      // Se revisa al apretar el reloj y al final de la tanda, no después de
      // cada pieza: a mitad de una jugada el tablero puede parecer otra.
      for (const e of eventos) {
        // Mientras espera la posición inicial se mira pieza por pieza: si en
        // la misma tanda se arman las piezas y se hace la primera jugada, la
        // posición inicial no se vería nunca.
        if (e.tipo === "pieza") { casillas[e.casilla] = e.pieza; if (rotado === null) juntar(p.revisar()); }
        else if (e.tipo === "reloj") { juntar(p.revisar()); p.relojParado(e.lado, e.segundos); }
      }
      juntar(p.revisar());
      anotarTrabada();
      return { nuevas, atras };
    };

    // El reloj que quedó parado al apretar es el de quien acaba de jugar.
    p.relojParado = function (lado, segundos) {
      const n = sans.length;
      if (!n || cerrada) return;
      const quien = n % 2 ? "w" : "b";
      if (!blancasA) blancasA = quien === "w" ? lado : lado === "izquierda" ? "derecha" : "izquierda";
      // Tres jugadas seguidas en que aprieta el reloj del otro lado: los relojes
      // estaban cruzados. Se dan vuelta, y los tiempos anotados (del rival) se sueltan.
      if (trabadaDesde === null) {
        if (ladoDe(quien) === lado) alReves = 0;
        else if (alRevesEn !== n) { alReves += 1; alRevesEn = n; }   // una vez por jugada
        if (alReves >= 3) {
          alReves = 0;
          blancasA = blancasA === "izquierda" ? "derecha" : "izquierda";
          relojes.fill(null);
          p.cambios += 1;
        }
      }
      if (ladoDe(quien) === lado && relojes[n - 1] == null) { relojes[n - 1] = segundos; p.cambios += 1; }
    };

    // Una lectura entera del reloj (0x81).
    p.reloj = function (r) {
      if (!r || r.sinReloj) return;
      ultimoReloj = r;
      const n = sans.length;
      anotarParado(r, n);
      if (!n) { if (!blancasA && r.corriendo && r.turno) blancasAntes = r.turno; return; }
      // Después de la primera jugada de las blancas, corre el reloj de las negras.
      // Si ya se sabía qué reloj corría antes de empezar, se espera a que corra
      // el otro: con las blancas sin apretar todavía, sigue corriendo el suyo.
      if (!blancasA && n === 1 && r.turno && r.corriendo) {
        if (!blancasAntes) blancasA = r.turno === "izquierda" ? "derecha" : "izquierda";
        else if (r.turno !== blancasAntes) blancasA = blancasAntes;
      }
      if (!n || !blancasA) return;
      const quien = n % 2 ? "w" : "b";
      const contrario = quien === "w" ? "b" : "w";
      if (r.turno === ladoDe(contrario) && relojes[n - 1] == null) { relojes[n - 1] = r[ladoDe(quien)].segundos; p.cambios += 1; }
      if (r[ladoDe("w")].bandera || r[ladoDe("b")].bandera) p.cambios += 1;
    };

    // El reloj detenido (no por bandera) con la partida andando marca dónde
    // pudo terminar; si vuelve a correr, era una pausa (un reclamo, una
    // ilegal) y se olvida.
    function anotarParado(r, n) {
      if (r.corriendo) {
        seguirHastaQueCorra = false;
        if (parado) { parado = null; p.cambios += 1; }
        return;
      }
      if (!n || cerrada || resultado !== "*" || parado || seguirHastaQueCorra) return;
      if (r.izquierda.bandera || r.derecha.bandera) return;
      parado = { jugadas: n, desde: ahoraMs() };
      p.cambios += 1;
    }
    // { jugadas: las que había al detenerse, despues: las que se hicieron
    // desde entonces, desde: la hora } o null.
    p.parado = () => (parado && !cerrada ? { jugadas: parado.jugadas, despues: Math.max(0, sans.length - parado.jugadas), desde: parado.desde } : null);
    // «Siguen jugando»: era una pausa; no se pregunta otra vez hasta que el reloj corra.
    p.seguir = function () { parado = null; seguirHastaQueCorra = true; p.cambios += 1; };
    // «Terminó ahí»: la partida queda con sus primeras n jugadas, y lo que se
    // mueva después en el tablero ya no se anota. El resultado sigue aparte
    // (chess-results o el árbitro).
    p.terminarEn = function (n) {
      n = Math.max(0, Math.min(sans.length, Math.floor(n)));
      quitar(sans.length - n);
      cerrada = true;
      parado = null;
      trabadaDesde = null;
      p.cambios += 1;
    };
    p.cerrada = () => cerrada;

    // ---- A mano: cuando un tablero falla a media partida (o lee mal una
    // jugada), quien mira sigue la partida en la pantalla. Mientras tanto el
    // tablero no cuenta; al volver a él, si coincide, sigue solo.
    p.aMano = () => aMano;
    p.ponerAMano = function (si) {
      si = !!si;
      if (si === aMano) return;
      aMano = si;
      trabadaDesde = null;
      p.cambios += 1;
      if (!si) { p.revisar(); anotarTrabada(); }
    };
    // «Cf3», «Nf3», «exd5», «O-O», «0-0», «e8=D»: en español o en inglés.
    // La jugada legal en la posición de ahora (sin hacerla), o null.
    function leerJugada(texto) {
      const t = String(texto || "").trim().replace(/0-0-0/g, "O-O-O").replace(/0-0/g, "O-O")
        .replace(/^[CATDR]/, (l) => ({ C: "N", A: "B", T: "R", D: "Q", R: "K" })[l])
        .replace(/=([CATD])/i, (_, l) => "=" + ({ C: "N", A: "B", T: "R", D: "Q" })[l.toUpperCase()]);
      if (!t) return null;
      let mv = null;
      try { mv = chess.move(t, { sloppy: true }); } catch (_) { mv = null; }
      if (mv) chess.undo();
      return mv;
    }
    // Devuelve la jugada anotada (SAN) o null si no es legal.
    p.jugarAMano = function (texto) {
      if (!aMano || resultado !== "*" || cerrada) return null;
      const mv = leerJugada(texto);
      if (!mv) return null;
      const [san] = anotar([mv], "m");
      ponerResultado();
      p.cambios += 1;
      return san;
    };
    // Quita la última jugada (solo a mano: con el tablero, la volvería a leer).
    p.quitarUltima = function () {
      if (!aMano || !sans.length || cerrada) return null;
      const san = sans[sans.length - 1];
      quitar(1);
      if (resultado !== "*") resultado = "*";
      p.cambios += 1;
      return san;
    };

    // ---- Corregir una jugada mal leída (el tablero vio otra, o una pieza
    // mal puesta la descuadró): la jugada n (0 = la primera de las blancas)
    // pasa a ser `texto`, y las que seguían se vuelven a jugar mientras sigan
    // siendo legales; las que ya no lo son se quitan (quien corrige las anota
    // a mano o acomoda el tablero). Conserva la hora y el reloj de cada una;
    // la corregida queda con origen «c». Un resultado que salía de la
    // posición (mate, ahogado) se vuelve a calcular; uno puesto se respeta.
    // Devuelve { san, anterior, siguen, quitadas } o null si no es legal.
    p.corregir = function (n, texto) {
      if (!Number.isInteger(n) || n < 0 || n >= sans.length) return null;
      const de = (i) => ({ san: sans[i], reloj: relojes[i], hora: horas[i], origen: origenes[i] });
      const antes = sans.map((_, i) => de(i));
      const dePosicion = chess.in_checkmate() || chess.in_stalemate() || chess.insufficient_material();
      const meter = (x, san, origen) => { sans.push(san); relojes.push(x.reloj); horas.push(x.hora); origenes.push(origen || x.origen); };
      quitar(sans.length - n);
      const mv = leerJugada(texto);
      if (!mv || mv.san === antes[n].san) {
        // No es legal (o es la misma): todo queda como estaba.
        for (const x of antes.slice(n)) { chess.move(x.san); meter(x, x.san); }
        return null;
      }
      chess.move(mv);
      meter(antes[n], mv.san, "c");
      let siguen = 0;
      for (const x of antes.slice(n + 1)) {
        let m = null;
        try { m = chess.move(x.san); } catch (_) { m = null; }
        if (!m) break;
        meter(x, m.san);
        siguen += 1;
      }
      if (dePosicion) { resultado = "*"; ponerResultado(); }
      trabadaDesde = null;
      p.cambios += 1;
      return { san: mv.san, anterior: antes[n].san, siguen, quitadas: antes.length - n - 1 - siguen };
    };

    // ---- Jugadas rehechas: después de un corte (de luz o de señal) el
    // tablero vuelve con varias jugadas hechas que no vio. Se buscan las que
    // llevan de la partida a lo que tiene encima, hasta `max` (6): cada una
    // sale de una casilla que todavía no está como en el tablero y llega a
    // otra que tampoco (así se prueban pocas, no miles), salvo una sola
    // «escala» por partida (una pieza que juega dos veces). Si dos órdenes
    // distintos llegan a lo mismo (Cf3 y Cc3 cambiados) se dice: el orden
    // puede no ser el real. Lo llama la página cuando la partida lleva un rato
    // sin coincidir, no a cada lectura.
    p.rehacer = function (max, topePasos) {
      if (resultado !== "*" || cerrada || aMano || rotado === null) return null;
      const objetivo = colocacion(fisico());
      if (objetivo === piezasDe(chess.fen())) return null;
      const tope = Math.min(8, max || 6);
      const sols = [], camino = [];
      let pasos = 0;
      // Si el reloj corre y se sabe de qué lado juegan las blancas, después
      // de las jugadas rehechas le toca a quien tiene el reloj corriendo: así
      // no se «explica» una pieza mal puesta con jugadas que nadie hizo.
      const rl = ultimoReloj;
      const turnoCuadra = () => !(rl && rl.corriendo && rl.turno && blancasA) || ladoDe(chess.turn()) === rl.turno;
      // `escalas`: cuántas jugadas pueden caer en una casilla que al final
      // queda como estaba (una pieza que juega dos veces: Dh5 y después Dxf7).
      function dfs(resta, escalas) {
        if (sols.length > 1 || pasos > (topePasos || 200000)) return;
        const ahora = expandir(piezasDe(chess.fen())), meta = expandir(objetivo);
        const dif = [];
        for (let i = 0; i < 64; i++) if (ahora[i] !== meta[i]) dif.push(i);
        if (!dif.length) { if (!resta && turnoCuadra()) sols.push(camino.slice()); return; }
        // Una jugada cambia 2 casillas (3 al paso, 4 al enrocar).
        if (!resta || dif.length > 4 * resta) return;
        const llegada = new Set(dif.map(nombre));
        for (const i of dif) {
          for (const m of chess.moves({ square: nombre(i), verbose: true })) {
            const escala = !llegada.has(m.to);
            if (escala && (!escalas || resta < 2)) continue;
            pasos += 1;
            chess.move(m); camino.push(m);
            dfs(resta - 1, escala ? escalas - 1 : escalas);
            camino.pop(); chess.undo();
            if (sols.length > 1) return;
          }
        }
      }
      // Primero las más cortas, y sin escalas antes que con una.
      for (let n = 1; n <= tope && !sols.length; n++) { dfs(n, 0); if (!sols.length) dfs(n, 1); }
      if (!sols.length) return null;
      const nuevas = anotar(sols[0], "r");
      ponerResultado();
      trabadaDesde = null;
      p.cambios += 1;
      return { jugadas: nuevas, dudoso: sols.length > 1 };
    };

    // La línea de tiempo: cada jugada con su hora, cuánto pensó (desde la
    // jugada anterior), el reloj que le quedó y de dónde salió.
    p.linea = () => sans.map((san, i) => ({
      n: i + 1, san, hora: horas[i], origen: origenes[i], reloj: relojes[i],
      penso: horas[i] != null && i > 0 && horas[i - 1] != null ? Math.max(0, Math.round((horas[i] - horas[i - 1]) / 1000)) : null,
    }));
    // Si se cerró por error: se vuelven a anotar las jugadas (las que falten
    // se buscan contra lo que tiene el tablero, como siempre).
    p.reabrir = function () { if (!cerrada) return; cerrada = false; p.cambios += 1; const r = p.revisar(); anotarTrabada(); return r; };

    // La bandera que cayó, según la última lectura del reloj: de qué lado y,
    // si ya se sabe, de qué color.
    p.bandera = function () {
      const r = ultimoReloj;
      if (!r) return null;
      const lado = r.izquierda.bandera ? "izquierda" : r.derecha.bandera ? "derecha" : null;
      if (!lado) return null;
      return { lado, color: blancasA ? (lado === blancasA ? "w" : "b") : null, segundos: r[lado === "izquierda" ? "derecha" : "izquierda"].segundos };
    };

    p.ponerResultado = function (r) { resultado = r; trabadaDesde = null; p.cambios += 1; };
    p.resultado = () => resultado;
    p.jugadas = () => sans.slice();
    p.fen = () => chess.fen();
    // La última jugada en UCI («e2e4»), para marcarla en un tablero dibujado.
    p.ultima = () => { const h = chess.history({ verbose: true }); const m = h[h.length - 1]; return m ? m.from + m.to : ""; };
    p.casillas = () => casillas.slice();     // el tablero de verdad, como está ahora
    p.rotado = () => rotado;
    p.blancasA = () => blancasA || blancasAntes;
    p.ultimoReloj = () => ultimoReloj;
    p.tiempos = () => relojes.slice();

    // Las jugadas en PGN, con el reloj de cada una ({[%clk 0:04:58]}).
    p.texto = () => textoPgn(sans, relojes, resultado);

    // Lo que se guarda para no perder la partida si se recarga la página
    // (y se le vuelve a pasar a crearPartida en opciones.guardada).
    p.guardar = () => Object.assign({ jugadas: sans.slice(), tiempos: relojes.slice(), resultado, rotado, blancasA, horas: horas.slice() },
      desde ? { desde } : {}, origenes.some((x) => x !== "t") ? { origenes: origenes.slice() } : {}, cerrada ? { cerrada: true } : {}, aMano ? { aMano: true } : {});

    if (o.guardada) {
      const g = o.guardada;
      if (g.desde && chess.load(g.desde)) desde = g.desde;
      for (const san of g.jugadas || []) {
        const mv = chess.move(san);
        if (!mv) break;
        sans.push(mv.san);
        relojes.push(null);
        horas.push(null);
        origenes.push("t");
      }
      (g.tiempos || []).slice(0, sans.length).forEach((t, i) => { relojes[i] = t == null ? null : t; });
      (g.horas || []).slice(0, sans.length).forEach((h, i) => { horas[i] = h == null ? null : h; });
      (g.origenes || []).slice(0, sans.length).forEach((x, i) => { if (x === "m" || x === "r" || x === "c") origenes[i] = x; });
      if (g.aMano) aMano = true;
      if (g.resultado) resultado = g.resultado;
      if (typeof g.rotado === "boolean") rotado = g.rotado;
      if (g.blancasA) blancasA = g.blancasA;
      if (g.cerrada) cerrada = true;
      // El tablero es el de la partida hasta que llegue el de verdad.
      const lugar = expandir(piezasDe(chess.fen())).map((c) => Math.max(0, LETRA.indexOf(c)));
      const fis = rotado ? girar(lugar) : lugar;
      for (let i = 0; i < 64; i++) casillas[i] = fis[i];
    }
    return p;
  }

  // ------------------------------------------------------------ la memoria del tablero

  // Las partidas que quedaron en la memoria de un tablero (0x86: todo desde
  // la última marca de comienzo), para bajarlas sin haber armado un torneo:
  // la partida que se jugó con la computadora apagada, o la que se cortó.
  // Se reproduce el tablero evento por evento y cada partida se arma igual
  // que en vivo (crearPartida). Una partida nueva empieza al volver la
  // posición inicial (la marca 0x6f / 0x7a, o las piezas armadas de nuevo);
  // al encender o con la marca de comienzo, el tablero se vuelve a contar
  // desde vacío (lo que sigue es lo que tiene encima).
  //   opc.pasos: cuánto buscar en cada «rehacer»; opc.ms: el tiempo total (al
  //   recuperar sola a media ronda, la página no se puede quedar pegada).
  function partidasDeMemoria(Chess, eventos, opc) {
    const q = opc || {}, hasta = q.ms ? Date.now() + q.ms : Infinity;
    const tab = new Array(64).fill(0);
    const salida = [];
    let p = crearPartida(Chess), rehechas = 0, dudoso = false;
    // Jugadas que el tablero vio de golpe (un corte a media partida): se
    // rehacen al apoyar una pieza, si lo que no coincide es poco.
    const rehacer = () => {
      const d = p.trabadaDesde() !== null && p.diferencias();
      const r = d && d.length && d.length <= 12 && Date.now() < hasta ? p.rehacer(6, q.pasos) : null;
      if (r) { rehechas += r.jugadas.length; dudoso = dudoso || r.dudoso; }
    };
    const cerrar = () => {
      rehacer();
      if (p.jugadas().length) salida.push({ jugadas: p.jugadas(), tiempos: p.tiempos(), resultado: p.resultado(), rehechas, dudoso, blancasA: p.blancasA() });
      p = crearPartida(Chess); rehechas = 0; dudoso = false;
    };
    // Las piezas armadas para empezar, de cualquiera de los dos lados.
    const armado = () => colocacion(tab) === INICIAL || colocacion(girar(tab)) === INICIAL;
    const ini = expandir(INICIAL).map((l) => Math.max(0, LETRA.indexOf(l)));
    for (const e of eventos || []) {
      if (e.tipo === "marca") {
        if (e.marca === "encendido" || e.marca === "comienzo" || e.marca === "reinicio") tab.fill(0);
        else if (e.marca === "inicio" || e.marca === "inicio-rotado") {
          const filas = e.marca === "inicio" ? ini : girar(ini);
          for (let i = 0; i < 64; i++) tab[i] = filas[i];
          cerrar();
          p.tablero(tab);
        }
        continue;
      }
      if (e.tipo === "pieza") {
        tab[e.casilla] = e.pieza;
        // La partida nueva arranca con el tablero entero, no solo con esta pieza.
        if (armado() && p.jugadas().length) { cerrar(); p.tablero(tab); continue; }
      }
      p.memoria([e]);
      if (e.tipo === "pieza" && e.pieza) rehacer();
    }
    cerrar();
    return salida;
  }

  // La misma memoria, leída sin comprometerse: partidasDeMemoria anota cada
  // jugada apenas cuadra, y una pieza que pasó por otra casilla (o que el
  // tablero leyó como otra) deja una jugada falsa de la que ya no se sale. Acá
  // se guardan TODAS las posiciones legales que el tablero llegó a mostrar,
  // cada una colgada de las que la pudieron traer; la partida es el camino con
  // más posiciones vistas al apretar el reloj, que llega a lo último que se
  // vio encima. Con toda la partida a la vista, las falsas quedan sin salida.
  //   → como partidasDeMemoria: [{ jugadas, tiempos, resultado, rehechas, dudoso, blancasA, llega }]
  //     llega: ¿termina en lo último que el tablero tuvo encima en esa partida?
  function partidasPorCaminos(Chess, eventos, opc) {
    const q = opc || {}, tope = Date.now() + (q.ms || 20000);
    const NUM = (piezas) => expandir(piezas).map((l) => Math.max(0, LETRA.indexOf(l)));
    const ini = NUM(INICIAL), iniG = girar(ini);
    const es = (a, b) => { for (let i = 0; i < 64; i++) if (a[i] !== b[i]) return false; return true; };
    // Los tramos: de una posición inicial a la siguiente.
    const tramos = [], tab = new Array(64).fill(0);
    let tr = null;
    const abrir = (giro) => { if (!tr || tr.evs.some((e) => e.tipo === "pieza")) { tr = { giro, evs: [] }; tramos.push(tr); } else tr.giro = giro; };
    for (const e of eventos || []) {
      if (e.tipo === "marca") {
        if (e.marca === "encendido" || e.marca === "comienzo" || e.marca === "reinicio") { tab.fill(0); if (tr) tr.evs.push({ tipo: "vaciar" }); }
        else if (e.marca === "inicio" || e.marca === "inicio-rotado") { const g = e.marca !== "inicio"; for (let i = 0; i < 64; i++) tab[i] = (g ? iniG : ini)[i]; abrir(g); }
        continue;
      }
      if (e.tipo === "pieza") {
        tab[e.casilla] = e.pieza;
        if (e.pieza && (es(tab, ini) || es(tab, iniG))) { abrir(es(tab, iniG)); continue; }
      }
      if (tr) tr.evs.push(e);
    }
    return tramos.map((x) => caminoDe(x)).filter((x) => x && x.jugadas.length);

    function caminoDe(tramo) {
      const P = ini.slice();                                              // visto desde las blancas
      const ch = new Chess();
      const raizN = { a: ini.slice(), fen: ch.fen(), de: null, san: null, ply: 0, conf: 0, visto: false, reloj: null, reh: 0 };
      const nodos = [raizN], claves = new Map([[clave(raizN.fen), [raizN]]]);
      const VENTANA = 160;
      let prensas = 0;
      function clave(fen) { return fen.split(" ").slice(0, 3).join(" "); }
      function sumar(padre, fen, san, a, reh) {
        const k = clave(fen), ya = claves.get(k) || [];
        if (ya.some((n) => n.de === padre)) return null;
        // Repetir una posición propia es legal; solo se evita llenar la lista con variantes de lo mismo.
        if (ya.length >= 4 && ya[ya.length - 1].conf >= padre.conf) return null;
        const n = { a: a || NUM(piezasDe(fen)), fen, de: padre, san, ply: padre.ply + 1, conf: padre.conf, visto: false, reloj: null, reh: padre.reh + (reh ? 1 : 0), duda: padre.duda };
        nodos.push(n); ya.push(n); claves.set(k, ya);
        return n;
      }
      const distintas = (a, max) => { const d = []; for (let i = 0; i < 64; i++) if (a[i] !== P[i]) { d.push(i); if (d.length > max) return null; } return d; };
      const color = (p) => (p < 7 ? "w" : "b");
      function unaJugada(n) {
        const d = distintas(n.a, 4);
        if (!d || d.length < 2) return;
        const turno = n.fen.split(" ")[1];
        const desde = d.filter((i) => n.a[i] && color(n.a[i]) === turno && !P[i]);
        if (!desde.length || !d.some((i) => P[i] && color(P[i]) === turno)) return;
        ch.load(n.fen);
        for (const i of desde) for (const m of ch.moves({ square: nombre(i), verbose: true })) {
          if (!P[idx(m.to)]) continue;
          ch.move(m);
          const fen = ch.fen();
          if (es(NUM(piezasDe(fen)), P)) sumar(n, fen, m.san, P.slice());
          ch.undo();
        }
      }
      // Lo que pasó de golpe: de una posición de hace poco a la de ahora en 2 o más jugadas.
      function deGolpe(max, cuantos) {
        const cerca = nodos.slice(-VENTANA).map((n) => [n, distintas(n.a, 4 * max)]).filter((x) => x[1] && x[1].length)
          .sort((x, y) => y[0].conf - x[0].conf || x[1].length - y[1].length).slice(0, cuantos);
        for (const [n] of cerca) {
          let pasos = 0;
          const cam = [], sols = [];
          const dfs = (resta) => {
            if (pasos > 4000 || Date.now() > tope) return false;
            const act = NUM(piezasDe(ch.fen())), d = [];
            for (let i = 0; i < 64; i++) if (act[i] !== P[i]) d.push(i);
            // Hasta dos órdenes: con otro que también llega, el orden es dudoso.
            if (!d.length) { if (cam.length > 1) sols.push(cam.slice()); return sols.length > 1; }
            if (!resta || d.length > 4 * resta) return false;
            const llega = new Set(d);
            for (const i of d) for (const m of ch.moves({ square: nombre(i), verbose: true })) {
              if (!llega.has(idx(m.to))) continue;
              pasos += 1; ch.move(m); cam.push([m.san, ch.fen()]);
              if (dfs(resta - 1)) return true;
              cam.pop(); ch.undo();
            }
            return false;
          };
          for (let k = 2; k <= max; k++) {
            ch.load(n.fen); cam.length = 0; pasos = 0;
            dfs(k);
            if (!sols.length) continue;
            let de = n;
            for (const [san, fen] of sols[0]) { const h = sumar(de, fen, san, null, true); if (!h) break; h.duda = h.duda || sols.length > 1; de = h; }
            break;
          }
        }
      }
      const aqui = () => nodos.filter((n) => es(n.a, P));
      for (const e of tramo.evs) {
        if (Date.now() > tope) break;
        if (e.tipo === "vaciar") { P.fill(0); continue; }
        if (e.tipo === "pieza") {
          const c = tramo.giro ? 63 - e.casilla : e.casilla;
          P[c] = e.pieza;
          unaVez();
          continue;
        }
        prensas += 1;
        let xs = aqui();
        if (!xs.length) { deGolpe(3, 12); xs = aqui(); }
        for (const n of xs) if (!n.visto) { n.visto = true; n.conf += 1; n.reloj = { lado: e.lado, segundos: e.segundos }; }
      }
      function unaVez() { const desde = Math.max(0, nodos.length - VENTANA), hasta = nodos.length; for (let i = desde; i < hasta; i++) unaJugada(nodos[i]); }
      let fines = aqui();
      if (!fines.length) { deGolpe(5, 20); fines = aqui(); }
      const conReloj = prensas >= 6;
      const mejor = (xs, largo) => xs.reduce((m, n) => (!m || (conReloj ? n.conf - m.conf || (largo ? n.ply - m.ply : m.ply - n.ply) : n.ply - m.ply || m.reh - n.reh) > 0 ? n : m), null);
      const todo = mejor(nodos, false);
      let fin = mejor(fines, true);
      // Se llega a lo de ahora, pero perdiendo buena parte de la partida: no es ese el camino.
      const llega = !!fin && (conReloj ? fin.conf >= todo.conf * 0.8 : fin.ply >= todo.ply * 0.8);
      if (!llega) fin = todo;
      const cadena = [];
      for (let n = fin; n && n.de; n = n.de) cadena.unshift(n);
      // De qué lado está el reloj de las blancas: lo que diga la mayoría.
      let votos = 0;
      cadena.forEach((n, i) => { if (n.reloj) votos += (n.reloj.lado === "izquierda") === (i % 2 === 0) ? 1 : -1; });
      const blancasA = votos > 0 ? "izquierda" : votos < 0 ? "derecha" : null;
      ch.load(fin.fen);
      const resultado = ch.in_checkmate() ? (ch.turn() === "w" ? "0-1" : "1-0") : ch.in_stalemate() || ch.insufficient_material() ? "1/2-1/2" : "*";
      return { jugadas: cadena.map((n) => n.san), resultado, blancasA, llega, rehechas: fin.reh, dudoso: !!fin.duda,
        tiempos: cadena.map((n, i) => (n.reloj && blancasA && (n.reloj.lado === blancasA) === (i % 2 === 0) ? n.reloj.segundos : null)) };
    }
  }

  // Las jugadas en PGN, con el reloj de cada una ({ [%clk 0:04:58] }).
  // Un comentario escrito por una persona, sin nada que rompa el PGN: sin
  // llaves, sin saltos de línea y sin «[%», que Lichess leería como una orden.
  const limpiarComentario = (t) => String(t == null ? "" : t).replace(/[{}\r\n\t]/g, " ").replace(/\[%/g, "[ %").replace(/\s+/g, " ").trim().slice(0, 300);
  function textoPgn(jugadas, tiempos, resultado, comentarios) {
    const partes = [];
    for (let i = 0; i < jugadas.length; i++) {
      if (i % 2 === 0) partes.push(i / 2 + 1 + ".");
      partes.push(jugadas[i]);
      const c = comentarios && comentarios[i] != null ? limpiarComentario(comentarios[i]) : "";
      const clk = tiempos && tiempos[i] != null ? "[%clk " + reloj(tiempos[i]) + "]" : "";
      if (c || clk) partes.push("{ " + [c, clk].filter(Boolean).join(" ") + " }");
    }
    partes.push(resultado || "*");
    return partes.join(" ");
  }

  // ------------------------------------------------------------ las tablas que se reclaman

  // La triple repetición y las 50 jugadas, sobre la posición de AHORA (Leyes
  // de la FIDE, 9.2, 9.3 y 9.6): el derecho a reclamar es de esa posición; si
  // se juega otra jugada, se pierde, y el aviso se va solo. La misma posición
  // es la misma colocación, el mismo turno, los mismos enroques y la misma
  // captura al paso POSIBLE: chess.js anota la casilla de paso después de
  // cada peón que avanza dos, aunque nadie pueda capturar, y eso contaría como
  // posiciones distintas las que son iguales.
  //   { repeticion: { veces, plies: [0 = la inicial, i = después de la jugada i] } | null,
  //     cincuenta: { medias, desde: la jugada (ply) de la última captura o peón } | null,
  //     automatica: «quintuple» | «setenta-y-cinco» | null }   (9.6: son tablas sin reclamar)
  function reglasDeTablas(Chess, jugadas, desde) {
    const ch = desde ? new Chess(desde) : new Chess();
    const clave = () => {
      const f = ch.fen().split(" ");
      const alPaso = f[3] !== "-" && ch.moves({ verbose: true }).some((m) => m.flags.indexOf("e") >= 0);
      return f[0] + " " + f[1] + " " + f[2] + " " + (alPaso ? f[3] : "-");
    };
    const vistas = new Map([[clave(), [0]]]);
    let ultima = clave(), n = 0;
    for (const san of jugadas || []) {
      if (!ch.move(san)) break;
      n += 1;
      ultima = clave();
      vistas.set(ultima, (vistas.get(ultima) || []).concat([n]));
    }
    const plies = vistas.get(ultima);
    const medias = Number(ch.fen().split(" ")[4]) || 0;
    const mate = ch.in_checkmate();
    return {
      repeticion: plies.length >= 3 ? { veces: plies.length, plies } : null,
      cincuenta: medias >= 100 ? { medias, desde: n - medias } : null,
      automatica: mate ? null : plies.length >= 5 ? "quintuple" : medias >= 150 ? "setenta-y-cinco" : null,
    };
  }

  // ------------------------------------------------------------ la cadena

  // Los tableros de un puerto (una cadena en bus o un tablero USB solo).
  //   puerto: { escribir(bytes) → Promise, esperar(ms) → Promise<mensaje|null> }
  //     esperar() devuelve el próximo mensaje entero (ver crearFlujo) o null si
  //     pasaron ms sin nada.
  //   opciones.espera: cuánto esperar una respuesta (ms); 150.
  //   opciones.dormir(ms): para esperar entre pings (en las pruebas, al instante).
  function crearCadena(puerto, opciones) {
    const o = opciones || {};
    const espera = o.espera || 150;
    const dormir = o.dormir || ((ms) => new Promise((r) => setTimeout(r, ms)));

    // Manda un pedido y espera la respuesta de ese tablero con ese código.
    async function preguntar(cmd, dir, codigo) {
      // Cada pregunta empieza limpia: lo que quedó a medias de la anterior
      // (una respuesta tardía, un eco) no se mezcla con esta.
      if (puerto.vaciar) puerto.vaciar();
      await puerto.escribir(pedido(cmd, dir));
      let hasta = Date.now() + espera;
      const tope = Date.now() + ESPERA_LARGA_MS;
      for (;;) {
        const falta = hasta - Date.now();
        const m = await puerto.esperar(Math.max(1, falta));
        // Un mensaje largo que sigue llegando (la memoria llena de un tablero:
        // miles de bytes a 9600 baudios) se espera entero, hasta un tope.
        if (!m && puerto.recibiendo && puerto.recibiendo() && Date.now() < tope) { hasta = Date.now() + espera; continue; }
        if (!m) return { error: "sin respuesta" };
        const r = leerBus(m);
        if (!r) return { error: "suma" };
        if (r.dir === dir && r.codigo === codigo) return r;
        if (Date.now() >= hasta) return { error: "sin respuesta" };
      }
    }

    // Todos los tableros de la cadena: ping general, «ignora el próximo» a los
    // que contestaron, y otra vez, hasta que nadie nuevo conteste tres veces
    // seguidas (una respuesta que choca o llega rota cuenta como nadie).
    //
    // `conocidos` son números sueltos (se pregunta a cada uno) o grupos: los
    // que se encontraron juntos en una misma cadena (opciones.grupos). De un
    // grupo se pregunta primero a dos; si ninguno contesta, el grupo es de
    // otra cadena y no se pierde tiempo con el resto (cada uno que no está
    // cuesta la espera entera). Si contestan TODOS los del grupo que es de
    // aquí, es la misma cadena de antes: basta una vuelta de ping general sin
    // nadie nuevo, no tres. Al recargar la página con 60 tableros en tres
    // cadenas, eso baja la vuelta de 30 s a unos 10.
    async function encontrar(conocidos, opc) {
      await puerto.escribir([0x4a]);             // a modo bus, por si alguno quedó en el otro
      const hallados = new Set();
      const grupos = (opc && opc.grupos) || [];
      const enGrupo = new Set(grupos.flat());
      let completa = false;
      for (const g of grupos) {
        const prueba = g.slice(0, 2);
        let alguno = false;
        for (const d of prueba) if (!(await preguntar(CMD.PING, d, MSG.PING)).error) { hallados.add(d); alguno = true; }
        if (!alguno) continue;
        let todos = prueba.every((d) => hallados.has(d));
        for (const d of g.slice(2)) {
          if (!(await preguntar(CMD.PING, d, MSG.PING)).error) hallados.add(d); else todos = false;
        }
        if (todos && g.length) completa = true;
      }
      for (const d of conocidos || []) {
        if (enGrupo.has(d) || hallados.has(d)) continue;
        const r = await preguntar(CMD.PING, d, MSG.PING);
        if (!r.error) hallados.add(d);
      }
      const vaciasNecesarias = completa ? 1 : 3;
      let vaciasSeguidas = 0;
      for (let vuelta = 0; vuelta < 300 && vaciasSeguidas < vaciasNecesarias; vuelta++) {
        for (const d of hallados) await preguntar(CMD.IGNORAR_PING, d, MSG.PING);
        await puerto.escribir(pedido(CMD.PING, 0));
        let nuevos = 0;
        const hasta = Date.now() + (o.ventanaPing || 1200);
        for (;;) {
          const m = await puerto.esperar(Math.max(1, hasta - Date.now()));
          if (!m) break;
          const r = leerBus(m);
          if (r && r.codigo === MSG.PING && r.dir && !hallados.has(r.dir)) { hallados.add(r.dir); nuevos += 1; }
          if (Date.now() >= hasta) break;
        }
        vaciasSeguidas = nuevos ? 0 : vaciasSeguidas + 1;
        if (o.dormir) await dormir(0);
      }
      return [...hallados].sort((a, b) => a - b);
    }

    // Lo que pasó en un tablero desde la última vez (con la suma mal, se pide
    // repetir: si no, esas jugadas se pierden).
    async function cambios(dir) {
      let r = await preguntar(CMD.CAMBIOS, dir, MSG.CAMBIOS);
      for (let i = 0; i < 3 && r.error; i++) r = await preguntar(CMD.REPETIR, dir, MSG.CAMBIOS);
      return r.error ? r : { eventos: leerMemoria(r.datos) };
    }
    // Lo demás, con la suma mal, se vuelve a pedir igual (hasta 3 veces).
    async function otraVez(cmd, dir, codigo) {
      let r = await preguntar(cmd, dir, codigo);
      for (let i = 0; i < 3 && r.error; i++) r = await preguntar(cmd, dir, codigo);
      return r;
    }
    async function tablero(dir) {
      const r = await otraVez(CMD.TABLERO, dir, MSG.TABLERO);
      return r.error ? r : { casillas: r.datos.slice(0, 64) };
    }
    async function relojDe(dir) {
      const r = await otraVez(CMD.RELOJ, dir, MSG.RELOJ);
      return r.error ? r : { reloj: leerReloj(r.datos) };
    }
    // Toda la memoria (0x86): miles de bytes, se esperan enteros.
    async function memoria(dir) {
      const r = await otraVez(CMD.MEMORIA, dir, MSG.MEMORIA);
      return r.error ? r : { eventos: leerMemoria(r.datos) };
    }
    return { encontrar, cambios, tablero, reloj: relojDe, memoria, preguntar };
  }

  // ¿Está armado el tablero para empezar? Compara lo que tiene encima (las
  // 64 casillas, como llegan) con la posición inicial, de las cuatro maneras
  // en que se puede haber puesto: derecho, dado vuelta (las blancas del lado
  // del conector: eso está bien, se lee al revés) y de costado (las piezas en
  // las columnas: eso no se puede leer). Se queda con la que menos difiere.
  //   { orientacion: 0 | 90 | 180 | 270, diferencias: [{ casilla, hay, va }] }
  // Las casillas, vistas desde las blancas en esa orientación: lo que el
  // árbitro ve parado del lado de las blancas.
  function armadoInicial(casillas) {
    const a = expandir(colocacion(casillas || []));
    const ini = expandir(INICIAL);
    // f, c: fila y columna desde a8 (como el FEN). Girar 90° a la derecha:
    // la casilla (f, c) de la posición queda en (c, 7 - f) del tablero.
    const de = {
      0: (f, c) => f * 8 + c,
      180: (f, c) => (7 - f) * 8 + (7 - c),
      90: (f, c) => c * 8 + (7 - f),
      270: (f, c) => (7 - c) * 8 + f,
    };
    let mejor = null;
    for (const o of [0, 180, 90, 270]) {
      const dif = [];
      for (let f = 0; f < 8; f++) for (let c = 0; c < 8; c++) {
        const hay = a[de[o](f, c)], va = ini[f * 8 + c];
        if (hay !== va) dif.push({ casilla: nombre(f * 8 + c), hay, va });
      }
      if (!mejor || dif.length < mejor.diferencias.length) mejor = { orientacion: o, diferencias: dif };
    }
    return mejor;
  }

  // Lo que hay que arreglar, en palabras: «falta un caballo blanco en g1»,
  // «el rey y la dama blancos están cambiados (d1 y e1)». [] si está bien.
  const PIEZA_ARMADO = { P: "un peón blanco", N: "un caballo blanco", B: "un alfil blanco", R: "una torre blanca", Q: "la dama blanca", K: "el rey blanco",
    p: "un peón negro", n: "un caballo negro", b: "un alfil negro", r: "una torre negra", q: "la dama negra", k: "el rey negro" };
  const SOLA = { P: "el peón", N: "el caballo", B: "el alfil", R: "la torre", Q: "la dama", K: "el rey", p: "el peón", n: "el caballo", b: "el alfil", r: "la torre", q: "la dama", k: "el rey" };
  function textoArmado(r) {
    if (!r) return [];
    if ((r.orientacion === 90 || r.orientacion === 270) && r.diferencias.length < 32) return ["el tablero está de costado: las piezas quedaron en las columnas y no en las filas; gíralo un cuarto de vuelta o vuelve a armarlas"];
    const out = [];
    const quedan = r.diferencias.slice();
    // Dos casillas con las piezas cruzadas (el rey y la dama, un alfil y un caballo).
    for (let i = 0; i < quedan.length; i++) {
      const x = quedan[i];
      if (x.hay === "." || x.va === ".") continue;
      const j = quedan.findIndex((y, k) => k > i && y.hay === x.va && y.va === x.hay);
      if (j < 0) continue;
      const y = quedan[j];
      const mismoColor = (x.va === x.va.toUpperCase()) === (x.hay === x.hay.toUpperCase());
      out.push(mismoColor
        ? SOLA[x.va] + " y " + SOLA[x.hay] + " " + (x.va === x.va.toUpperCase() ? "blancos" : "negros") + " están cambiados (" + x.casilla + " y " + y.casilla + ")"
        : "en " + x.casilla + " y " + y.casilla + " están cambiadas " + PIEZA_ARMADO[x.va] + " y " + PIEZA_ARMADO[x.hay]);
      quedan.splice(j, 1); quedan.splice(i, 1); i -= 1;
    }
    // Una pieza en la casilla de al lado: está, pero mal puesta.
    for (let i = 0; i < quedan.length; i++) {
      const x = quedan[i];
      if (x.hay !== ".") continue;
      const j = quedan.findIndex((y) => y.va === "." && y.hay === x.va);
      if (j < 0) continue;
      out.push(PIEZA_ARMADO[x.va] + " está en " + quedan[j].casilla + " y va en " + x.casilla);
      const y = quedan[j];
      quedan.splice(quedan.indexOf(x), 1); quedan.splice(quedan.indexOf(y), 1); i = -1;
    }
    for (const x of quedan) {
      if (x.hay === ".") out.push("falta " + PIEZA_ARMADO[x.va] + " en " + x.casilla);
      else if (x.va === ".") out.push("sobra " + PIEZA_ARMADO[x.hay] + " en " + x.casilla);
      else out.push("en " + x.casilla + " hay " + PIEZA_ARMADO[x.hay] + " y va " + PIEZA_ARMADO[x.va]);
    }
    return out;
  }

  const api = { CMD, MSG, INICIAL, LETRA, suma, direccion, pedido, crearFlujo, leerBus, leerReloj, leerMemoria, colocacion, jugadaProbable, crearPartida, textoPgn, limpiarComentario, partidasDeMemoria, partidasPorCaminos, reglasDeTablas, armadoInicial, textoArmado, crearCadena };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else raiz.DgtLector = api;
})(typeof self !== "undefined" ? self : this);

/*! rev bfb5bbb0d2d82f9f */
