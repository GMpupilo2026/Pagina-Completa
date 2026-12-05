/* El código de ajedrez-dado.html.
 *
 * Las reglas y la computadora viven en js/ajedrez-dado-motor.js; acá solo se
 * dibuja, se tira el dado y se cuenta. La partida del motor se presenta como
 * una de chess.js y su `moves()` solo trae las jugadas de la pieza que salió:
 * así el teclado del tablero (js/tablero-accesible.js), el recuadro de
 * comandos, la coronación y el arrastre no dejan mover otra pieza sin saber
 * nada del dado.
 *
 * Se juega en el aparato, sin base: no guarda nada en la cuenta. El tiempo en
 * la plataforma sí se cuenta, como «partidas» (herramientas/academia-cabecera.py,
 * TIEMPO_ACTIVIDAD). No hay «Deshacer»: con un dado, deshacer es volver a
 * tirar hasta que salga lo que se quiere. Tampoco reloj: es un juego de suerte
 * y de clase, no de apuro.
 *
 * El dado puede ser el de la pantalla o uno de verdad (para jugar en clase con
 * un dado en la mesa): entonces la persona dice qué salió con seis botones, o
 * escribiendo el número, también en el turno de la computadora.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const M = window.AjedrezDado;
  const GLYPH = { w: { k: "♔", q: "♕", r: "♖", b: "♗", n: "♘", p: "♙" }, b: { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" } };
  const COLOR = { w: "blancas", b: "negras" };
  const CARA_UNICODE = { 1: "⚀", 2: "⚁", 3: "⚂", 4: "⚃", 5: "⚄", 6: "⚅" };
  const PUNTOS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  // Con un artículo delante, para las frases («mueve un alfil», «una torre»).
  const UN = { p: "un peón", n: "un caballo", b: "un alfil", r: "una torre", q: "la dama", k: "el rey" };
  const NINGUN = { p: "Ningún peón tuyo puede moverse", n: "Ningún caballo tuyo puede moverse", b: "Ningún alfil tuyo puede moverse",
                   r: "Ninguna torre tuya puede moverse", q: "Tu dama no puede moverse", k: "Tu rey no puede moverse" };

  let partida = null;
  let cfg = null;            // { modo: "compu" | "2p", humano, nivel, fuente: "pantalla" | "verdad" }
  let elegida = null;
  let girado = false;
  let ficha = 0;             // cada partida nueva invalida lo que quedó esperando de la anterior
  let rodando = false;       // el dado está en el aire (la animación)
  let teclado = null, cmd = null;

  const mostrar = (san) => (window.ComandosTablero ? ComandosTablero.jugadaParaMostrar(san) : san);
  const contraCompu = () => cfg.modo === "compu";
  const turnoHumano = () => !contraCompu() || partida.turn() === cfg.humano;
  const terminada = () => partida.fin();
  const sinMovimiento = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const nombreCara = (cara) => cara + ": " + M.NOMBRE[M.DADO[cara]];

  function leerAjustes() {
    return {
      modo: $("modo").value === "2p" ? "2p" : "compu",
      humano: $("lado").value === "b" ? "b" : "w",
      nivel: Number($("nivel").value) || 2,
      fuente: $("fuente").value === "verdad" ? "verdad" : "pantalla",
    };
  }

  /* --------------------------------------------------------------- el dado */
  function pintarCara(cara, vacia) {
    const caja = $("dado-cara");
    caja.innerHTML = "";
    const puntos = PUNTOS[cara] || [];
    for (let i = 0; i < 9; i++) {
      const s = document.createElement("span");
      if (puntos.indexOf(i) >= 0) s.className = "punto";
      caja.appendChild(s);
    }
    caja.classList.toggle("vacia", !!vacia);
  }
  function quienTira() {
    const c = partida.turn();
    if (!contraCompu()) return "Tiran las " + COLOR[c];
    return c === cfg.humano ? "Tu turno (" + COLOR[c] + ")" : "Turno de la computadora (" + COLOR[c] + ")";
  }
  function pintarDado() {
    const fin = terminada();
    $("dado-quien").textContent = fin ? "Partida terminada" : quienTira();
    if (!rodando) {
      if (partida.dado) { pintarCara(partida.dado, false); $("dado-salio").textContent = "Salió " + nombreCara(partida.dado); }
      else { pintarCara(5, true); $("dado-salio").textContent = fin ? "—" : "Sin tirar"; }
    }
    const puedeTirar = !fin && !rodando && !partida.dado;
    const verdad = cfg.fuente === "verdad";
    $("btn-tirar").hidden = verdad;
    $("btn-tirar").disabled = !puedeTirar || !turnoHumano();
    $("caras").hidden = !verdad;
    $("caras-pregunta").textContent = turnoHumano() ? "Tira tu dado. ¿Qué salió?" : "Tira el dado por la computadora. ¿Qué salió?";
    document.querySelectorAll(".cara-btn").forEach((b) => { b.disabled = !puedeTirar; });
    // La leyenda marca la pieza que salió con borde Y con la palabra «salió».
    document.querySelectorAll("#leyenda li").forEach((li) => {
      const actual = Number(li.dataset.cara) === partida.dado;
      li.setAttribute("aria-current", actual ? "true" : "false");
      li.querySelector(".ley-salio").textContent = actual ? " ← salió" : "";
    });
  }
  function pintarLeyenda() {
    const ol = $("leyenda");
    ol.innerHTML = "";
    for (let cara = 1; cara <= 6; cara++) {
      const t = M.DADO[cara];
      const li = document.createElement("li");
      li.dataset.cara = String(cara);
      li.className = "flex items-center gap-2 rounded-lg bg-brand-50 dark:bg-brand-950 px-2 py-1.5";
      const d = document.createElement("span");
      d.className = "text-2xl leading-none";
      d.setAttribute("aria-hidden", "true");
      d.textContent = CARA_UNICODE[cara];
      const txt = document.createElement("span");
      txt.textContent = cara + " " + M.NOMBRE[t];
      const g = document.createElement("span");
      g.className = "text-xl leading-none";
      g.setAttribute("aria-hidden", "true");
      g.textContent = GLYPH.w[t];
      const s = document.createElement("span");
      s.className = "ley-salio text-xs";
      li.append(d, txt, g, s);
      ol.appendChild(li);
    }
  }

  // Tirar: con `cara` es el dado de verdad (o la computadora en modo verdad).
  // Rueda un rato (salvo con movimiento reducido) y después se ve qué salió.
  function tirar(cara) {
    if (terminada() || partida.dado || rodando) return;
    const f = ficha;
    const listo = () => {
      if (f !== ficha) return;
      rodando = false;
      $("dado-cara").classList.remove("rodando");
      const r = partida.tirar(cara);
      if (!r) return;
      elegida = null;
      pintarTodo();
      despuesDeTirar(r);
    };
    if (cara || sinMovimiento()) { listo(); return; }
    rodando = true;
    pintarDado();
    $("dado-cara").classList.add("rodando");
    $("dado-salio").textContent = "Rodando…";
    let vueltas = 0;
    const giro = window.setInterval(() => {
      if (f !== ficha) { window.clearInterval(giro); return; }
      pintarCara(1 + Math.floor(Math.random() * 6), false);
      if (++vueltas >= 7) { window.clearInterval(giro); listo(); }
    }, 90);
  }

  function despuesDeTirar(r) {
    const humano = turnoHumano();
    const salio = (humano && contraCompu() ? "Salió " : (contraCompu() ? "A la computadora le salió " : "A las " + COLOR[partida.turn()] + " les salió ")) + nombreCara(r.cara) + ".";
    if (!r.jugadas) {
      let nadie;
      if (!contraCompu()) nadie = "Las " + COLOR[partida.turn()] + " no pueden mover " + UN[r.pieza] + ": pierden el turno.";
      else if (humano) nadie = NINGUN[r.pieza] + ": pierdes el turno.";
      else nadie = "No puede mover " + UN[r.pieza] + ": pierde el turno.";
      decir(salio + " " + nadie);
      const f = ficha;
      window.setTimeout(() => {
        if (f !== ficha) return;
        partida.pasar();
        pintarTodo();
        siguienteTurno();
      }, 1600);
      return;
    }
    if (humano) {
      decir(salio + " " + (contraCompu() ? "Mueve " + UN[r.pieza] + "." : "Las " + COLOR[partida.turn()] + " mueven " + UN[r.pieza] + ".") + atacadoDicho());
      return;
    }
    decir(salio + " Piensa…");
    const f = ficha;
    window.setTimeout(() => {
      if (f !== ficha || terminada()) return;
      const m = partida.jugadaDeLaComputadora(cfg.nivel);
      if (m) jugar({ from: m.from, to: m.to, promotion: m.promotion });
    }, 700);
  }

  // Lo que sigue: si le toca a la computadora, tira sola (o pide el dado de
  // verdad). `antes` es lo que acaba de pasar («Jugaste e4.», «Partida
  // nueva.»): va en el MISMO aviso que el turno. Con dos avisos seguidos el
  // segundo pisaba al primero a los 40 ms, y quien no ve la pantalla nunca se
  // enteraba de qué jugó la computadora.
  function siguienteTurno(antes) {
    antes = antes ? antes + " " : "";
    if (terminada()) return;
    if (turnoHumano()) { decir(antes + turnoDicho()); return; }
    if (cfg.fuente === "verdad") { decir(antes + "Turno de la computadora. Tira el dado por ella y marca qué salió." + atacadoDicho()); return; }
    decir(antes + "Turno de la computadora." + atacadoDicho());
    const f = ficha;
    window.setTimeout(() => { if (f === ficha) tirar(); }, 900);
  }

  /* ------------------------------------------------------------ el tablero */
  function casillasEnOrden() {
    const out = [];
    for (let fila = 8; fila >= 1; fila--) for (let col = 0; col < 8; col++) out.push(M.COLUMNAS[col] + fila);
    return girado ? out.reverse() : out;
  }
  function casillaDelRey(c) {
    return casillasEnOrden().find((sq) => { const p = partida.get(sq); return p && p.type === "k" && p.color === c; });
  }
  function pintarTablero() {
    const tablero = $("board");
    tablero.innerHTML = "";
    const todas = turnoHumano() ? partida.moves({ verbose: true }) : [];
    const pueden = new Set(todas.map((m) => m.from));
    const destinos = elegida ? todas.filter((m) => m.from === elegida) : [];
    const ultima = partida.history({ verbose: true }).slice(-1)[0];
    const reyAtacado = !terminada() && partida.in_check() ? casillaDelRey(partida.turn()) : null;
    casillasEnOrden().forEach((sq) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const f = M.COLUMNAS.indexOf(sq[0]), r = Number(sq[1]) - 1;
      btn.className = "dado-casilla " + ((f + r) % 2 ? "clara" : "oscura");
      btn.dataset.square = sq;
      const p = partida.get(sq);
      const estados = [];
      const d = destinos.find((m) => m.to === sq);
      if (sq === elegida) { btn.classList.add("elegida"); estados.push("elegida"); }
      else if (sq === reyAtacado) { btn.classList.add("jaque"); estados.push("rey atacado"); }
      else if (pueden.has(sq)) { btn.classList.add("puede"); estados.push("puede moverse"); }
      else if (ultima && (sq === ultima.from || sq === ultima.to)) { btn.classList.add("ultima"); estados.push("última jugada"); }
      if (d) {
        const captura = d.flags.indexOf("c") >= 0 || d.flags.indexOf("e") >= 0;
        btn.classList.add(captura ? "captura" : "destino");
        estados.push(captura ? (d.captured === "k" ? "puedes capturar al rey" : "puedes capturar ahí") : "puedes ir ahí");
      }
      if (estados.length) btn.dataset.estado = estados.join(", ");
      if (p) {
        const span = document.createElement("span");
        if (window.PiezaPreferida) PiezaPreferida.pintar(span, p.type, p.color);
        else { span.textContent = GLYPH[p.color][p.type]; span.className = p.color === "w" ? "piece-white" : "piece-black"; }
        span.setAttribute("aria-hidden", "true");
        btn.appendChild(span);
      }
      btn.addEventListener("click", () => tocar(sq));
      tablero.appendChild(btn);
    });
    if (teclado) teclado.refrescar();
  }

  function pintarPlanilla() {
    const ol = $("planilla");
    const ts = partida.turnos;
    ol.innerHTML = "";
    const celda = (t) => {
      const s = document.createElement("span");
      s.className = "inline-flex items-center gap-1 min-w-[7rem]";
      const d = document.createElement("span");
      d.className = "text-lg leading-none";
      d.setAttribute("aria-hidden", "true");
      d.textContent = CARA_UNICODE[t.dado];
      const sr = document.createElement("span");
      sr.className = "sr-only";
      sr.textContent = "dado " + t.dado + ": ";
      const j = document.createElement("span");
      if (t.jugada) j.textContent = mostrar(t.jugada.san);
      else { j.textContent = "pierde el turno"; j.className = "italic text-brand-500 dark:text-brand-300"; }
      s.append(d, sr, j);
      return s;
    };
    for (let i = 0; i < ts.length; i += 2) {
      const li = document.createElement("li");
      li.className = "flex flex-wrap gap-x-3 items-center";
      const n = document.createElement("span");
      n.className = "text-brand-500 dark:text-brand-300 w-8";
      n.textContent = (i / 2 + 1) + ".";
      li.appendChild(n);
      li.appendChild(celda(ts[i]));
      if (ts[i + 1]) li.appendChild(celda(ts[i + 1]));
      ol.appendChild(li);
    }
    $("planilla-vacia").hidden = ts.length > 0;
    ol.scrollTop = ol.scrollHeight;
  }

  /* ---------------------------------------------------------- lo que pasa */
  function atacadoDicho() {
    return partida.in_check() ? (contraCompu() && partida.turn() === cfg.humano ? " ¡Ojo: tu rey está atacado!" : " ¡Ojo: el rey de las " + COLOR[partida.turn()] + " está atacado!") : "";
  }
  function turnoDicho() {
    const c = partida.turn();
    const tira = cfg.fuente === "verdad" ? "tira tu dado y marca qué salió." : "tira el dado.";
    if (!contraCompu()) return "Juegan las " + COLOR[c] + ": " + tira + atacadoDicho();
    if (c === cfg.humano) return "Te toca: " + tira + atacadoDicho();
    return "Turno de la computadora." + atacadoDicho();
  }
  function decir(texto) {
    const aviso = $("aviso");
    aviso.textContent = "";
    window.setTimeout(() => { aviso.textContent = texto; }, 40);
    if (window.BlindNotation && BlindNotation.speak) BlindNotation.speak(texto);
  }
  function resultadoDicho(fin) {
    let quien;
    if (!fin.ganador) quien = "Tablas. ";
    else if (contraCompu()) quien = fin.ganador === cfg.humano ? "¡Ganaste! " : "Ganó la computadora. ";
    else quien = "Ganan las " + COLOR[fin.ganador] + ". ";
    return quien + fin.motivo + " (" + fin.resultado + ").";
  }
  function pintarTodo() {
    pintarTablero();
    pintarPlanilla();
    pintarDado();
    if (cmd) cmd.posicion(partida);
  }

  function quienJugo(m) {
    const quien = contraCompu() ? (m.color === cfg.humano ? "Jugaste" : "La computadora jugó") : "Las " + COLOR[m.color] + " jugaron";
    return quien + " " + mostrar(m.san) + ".";
  }
  function jugar(jugada) {
    if (terminada()) return null;
    const hecha = partida.move(jugada);
    if (!hecha) return null;
    elegida = null;
    pintarTodo();
    const fin = terminada();
    if (fin) { decir(quienJugo(hecha) + " " + resultadoDicho(fin)); return hecha; }
    siguienteTurno(quienJugo(hecha));
    return hecha;
  }

  function intentar(desde, hasta) {
    if (window.Coronacion && Coronacion.hayQueElegir(partida, desde, hasta)) {
      Coronacion.pedir(partida.turn(), (pieza) => {
        if (pieza) jugar({ from: desde, to: hasta, promotion: pieza });
        else { elegida = null; pintarTablero(); }
      });
      return;
    }
    jugar({ from: desde, to: hasta });
  }
  // Por qué no se puede tocar ahora, o null si se puede.
  function porQueNo() {
    const fin = terminada();
    if (fin) return "La partida terminó. " + resultadoDicho(fin) + " Aprieta «Nueva partida» para jugar otra.";
    if (!turnoHumano()) return "Espera: es el turno de la computadora.";
    if (rodando) return "Espera: el dado está rodando.";
    if (!partida.dado) return cfg.fuente === "verdad" ? "Primero tira tu dado y marca qué salió." : "Primero tira el dado.";
    return null;
  }
  function tocar(sq) {
    const no = porQueNo();
    if (no) { decir(no); return; }
    const t = partida.piezaDelDado();
    if (elegida === sq) { elegida = null; pintarTablero(); return; }
    if (elegida && partida.moves({ square: elegida, verbose: true }).some((m) => m.to === sq)) { intentar(elegida, sq); return; }
    const p = partida.get(sq);
    if (p && p.color === partida.turn()) {
      if (p.type !== t) { decir("Salió " + nombreCara(partida.dado) + ": tienes que mover " + UN[t] + "."); elegida = null; pintarTablero(); return; }
      if (!partida.moves({ square: sq }).length) { decir("Ese " + M.NOMBRE[t] + " no puede moverse: elige otro."); elegida = null; pintarTablero(); return; }
      elegida = sq;
    } else elegida = null;
    pintarTablero();
  }

  /* ------------------------------------------------------------ empezar */
  function nueva() {
    cfg = leerAjustes();
    partida = new M.Partida();
    elegida = null;
    rodando = false;
    ficha++;
    $("dado-cara").classList.remove("rodando");
    girado = contraCompu() && cfg.humano === "b";
    pintarTodo();
    const dado = cfg.fuente === "verdad" ? "Con un dado de verdad." : "Con el dado de la pantalla.";
    siguienteTurno("Partida nueva. " + dado);
  }
  async function pedirNueva() {
    const enJuego = partida && partida.turnos.length && !terminada();
    if (enJuego && window.Avisos && !(await Avisos.confirmar("La partida que estás jugando se pierde.", { titulo: "¿Empezar otra partida?", aceptar: "Empezar otra" }))) return;
    nueva();
  }

  /* -------------------------------------------- lo que se escribe (adaptado) */
  function escrito(texto, api) {
    const t = (window.CuadroComandos ? CuadroComandos.normalizar(texto) : String(texto).toLowerCase()).trim();
    if (/^(nueva|nueva partida|otra|otra partida|empezar)$/.test(t)) { api.limpiar(); pedirNueva(); return; }
    if (/^(girar|girar el tablero|dar vuelta)$/.test(t)) { api.limpiar(); girado = !girado; pintarTablero(); api.decir("Tablero girado."); return; }
    if (/^(que salio|que salio en el dado|dado que salio|cual salio)$/.test(t)) {
      api.decir(partida.dado ? "Salió " + nombreCara(partida.dado) + "." : "Todavía no se ha tirado el dado. " + turnoDicho());
      return;
    }
    if (/^(reglas|como se juega)$/.test(t)) {
      api.decir("1 peón, 2 caballo, 3 alfil, 4 torre, 5 dama, 6 rey. Si esa pieza no puede moverse, se pierde el turno. No hay jaque: gana quien captura al rey.");
      return;
    }
    const tirarPedido = /^(dado|tirar|tira|tirar dado|tirar el dado|lanzar|lanzar el dado)$/.test(t);
    const numero = /^[1-6]$/.test(t) ? Number(t) : null;
    if (tirarPedido || (numero && !partida.dado)) {
      if (terminada()) { api.decir("La partida terminó. Escribe «nueva» para jugar otra."); return; }
      if (partida.dado) { api.decir("Ya salió " + nombreCara(partida.dado) + ": ahora mueve " + UN[partida.piezaDelDado()] + "."); return; }
      if (cfg.fuente === "verdad") {
        if (!numero) { api.decir("Tira tu dado y escribe el número que salió, del 1 al 6."); return; }
        api.limpiar(); tirar(numero); return;
      }
      if (!turnoHumano()) { api.decir("Espera: es el turno de la computadora."); return; }
      api.limpiar(); tirar(); return;
    }
    const no = porQueNo();
    if (no) { api.decir(no); return; }
    const m = window.ComandosTablero ? ComandosTablero.jugadaEscrita(partida, texto) : null;
    if (!m) { api.decir("Salió " + nombreCara(partida.dado) + ": esa no es una jugada " + (partida.piezaDelDado() === "k" ? "del rey" : "con " + UN[partida.piezaDelDado()]) + "."); return; }
    api.limpiar();
    const hecha = jugar({ from: m.from, to: m.to, promotion: m.promotion });
    api.decir(hecha ? quienJugo(hecha) : "No se pudo hacer esa jugada.");
  }

  /* ------------------------------------------------------------- arrancar */
  async function init() {
    let sesion = null;
    try { const { data } = await sb.auth.getSession(); sesion = data && data.session; } catch (e) { sesion = null; }
    if (!sesion) {
      $("loading").textContent = "Necesitas iniciar sesión para jugar. Redirigiendo…";
      window.location.href = "login.html?next=" + encodeURIComponent("ajedrez-dado.html");
      return;
    }
    cfg = leerAjustes();
    partida = new M.Partida();
    $("loading").classList.add("hidden");
    $("app").classList.remove("hidden");
    pintarLeyenda();
    pintarTodo();
    if (window.TableroAccesible) {
      teclado = TableroAccesible.montar($("board"), {
        nombre: "Tablero del ajedrez de dado",
        juego: () => partida,
        cuadro: () => (cmd ? cmd.input : null),
      });
    }
    if (window.CuadroComandos) {
      cmd = CuadroComandos.montar($("comandos"), {
        etiqueta: "Escribe «dado» para tirar, tu jugada, o una pregunta",
        juego: () => partida,
        tablero: () => teclado,
        onEnviar: escrito,
        posicionViva: false,
      });
      cmd.ayuda('«dado» tira el dado (con uno de verdad, escribe el número que salió). Jugada: «Cc3», «e4», «e2 e4». Pregunta: «qué salió», «posición», «jugadas», «reglas». Además: «nueva», «girar». «ayuda» lo dice todo.');
      cmd.posicion(partida);
    }
    if (window.Coordenadas) Coordenadas.aplicar($("board"));
    if (typeof enableBoardDrag === "function") {
      enableBoardDrag($("board"), {
        isDraggable: (sq) => !porQueNo() && partida.moves({ square: sq }).length > 0,
        isSelected: (sq) => elegida === sq,
        onSquareClick: (sq) => tocar(sq),
      });
    }
    if (window.BlindNotation && BlindNotation.setupSpeechToggle) BlindNotation.setupSpeechToggle("btn-voz", () => true);
    else $("btn-voz").remove();
    $("btn-tirar").addEventListener("click", () => tirar());
    document.querySelectorAll(".cara-btn").forEach((b) => b.addEventListener("click", () => tirar(Number(b.dataset.cara))));
    $("btn-nueva").addEventListener("click", pedirNueva);
    $("btn-girar").addEventListener("click", () => { girado = !girado; pintarTablero(); decir("Tablero girado: abajo están las " + (girado ? "negras" : "blancas") + "."); });
    nueva();
  }
  init();
})();

/*! rev bfb5bbb0d2d82f9f */
