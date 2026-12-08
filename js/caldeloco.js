/* El código de caldeloco.html.
 *
 * Las reglas y la computadora viven en js/caldeloco-motor.js; acá solo se
 * dibuja y se cuenta. Se juega en el aparato, sin base: no guarda nada en la
 * cuenta (el tiempo en la plataforma sí cuenta, como «partidas»).
 *
 * El tablero de 16×16 no usa js/tablero-accesible.js ni js/cuadro-comandos.js:
 * los dos (y js/comandos-tablero.js, js/blind-notation.js) saben de columnas
 * a–h y filas 1–8, y una casilla «k12» no la entienden. Por eso el teclado
 * (una sola parada de tabulador, flechas adentro) y el recuadro para escribir
 * la jugada son de esta página (ver «Caldeloco» en
 * docs/decisiones/juegos-y-torneos.md).
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const M = window.Caldeloco;
  const COLOR = { w: "blancas", b: "negras" };
  const GLYPH = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
  const FEMENINO = { q: true, r: true };

  let hist = [], notas = [], est = null;
  let cfg = { modo: "compu", humano: "w" };
  let elegida = null, girado = false, foco = "a1", pensando = 0;

  const pos = () => hist[hist.length - 1];
  const contraCompu = () => cfg.modo === "compu";
  const meToca = () => !est.fin && (!contraCompu() || pos().turno === cfg.humano);
  const clave = (r, c) => M.nombre(r, c);

  function nombrePieza(p) {
    const color = p.c === "w" ? (FEMENINO[p.t] ? "blanca" : "blanco") : (FEMENINO[p.t] ? "negra" : "negro");
    return M.NOMBRE[p.t] + " " + color + (p.t === "k" ? " " + p.id : "");
  }

  function decir(texto) {
    const aviso = $("aviso");
    aviso.textContent = "";
    window.setTimeout(() => { aviso.textContent = texto; }, 40);
    if (window.BlindNotation && BlindNotation.speak) BlindNotation.speak(texto);
  }
  function turnoDicho() {
    const p = pos(), c = p.turno;
    let t = !contraCompu() ? "Juegan las " + COLOR[c] + "." : c === cfg.humano ? "Te toca, juegas con " + COLOR[c] + "." : "Piensa la computadora…";
    if (est.enJaque && est.enJaque.length) {
      t += est.forzado > 0
        ? " No hay forma de salvar a todos los reyes de las " + COLOR[c] + ": " + (est.forzado > 1 ? "quedan reyes" : "uno queda") + " en jaque y puede caer."
        : " Jaque al rey " + est.enJaque.map((k) => k.id).join(" y al rey ") + ".";
    }
    return t;
  }
  function resultadoDicho() {
    if (!est.gana) return "Tablas: " + est.motivo + ".";
    const quien = contraCompu() ? (est.gana === cfg.humano ? "¡Ganaste!" : "Ganó la computadora.") : "¡Ganan las " + COLOR[est.gana] + "!";
    return quien + " Cayeron los dos reyes " + (est.gana === "w" ? "negros" : "blancos") + ".";
  }

  /* ------------------------------------------------------------ el tablero */
  function pintarTablero() {
    const p = pos(), b = p.b, tablero = $("board");
    const destinos = elegida && !est.fin ? est.jugadas.filter((j) => j.fr === elegida.r && j.fc === elegida.c) : [];
    const jaque = new Set((est.enJaque || []).map((k) => clave(k.r, k.c)));
    const tenia = tablero.contains(document.activeElement);
    tablero.innerHTML = "";
    for (let i = 0; i < M.N; i++) {
      for (let j = 0; j < M.N; j++) {
        const r = girado ? i : M.N - 1 - i, c = girado ? M.N - 1 - j : j, pz = b[r][c], sq = clave(r, c);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "cal-casilla " + ((r + c) % 2 ? "clara" : "oscura");
        btn.dataset.square = sq;
        btn.tabIndex = sq === foco ? 0 : -1;
        const estados = [];
        if (elegida && elegida.r === r && elegida.c === c) { btn.classList.add("elegida"); estados.push("elegida"); }
        else if (jaque.has(sq)) { btn.classList.add("jaque"); estados.push("en jaque"); }
        else if (p.ult && ((p.ult.fr === r && p.ult.fc === c) || (p.ult.tr === r && p.ult.tc === c))) { btn.classList.add("ultima"); estados.push("última jugada"); }
        const d = destinos.find((x) => x.tr === r && x.tc === c);
        if (d) {
          const captura = !!pz || !!d.alPaso;
          btn.classList.add(captura ? "captura" : "destino");
          estados.push(captura ? "puedes capturar ahí" : "puedes ir ahí");
        }
        btn.setAttribute("aria-label", sq + ", " + (pz ? nombrePieza(pz) : "vacía") + (estados.length ? ", " + estados.join(", ") : ""));
        if (pz) {
          const span = document.createElement("span");
          span.className = "cal-pieza";
          if (window.PiezaPreferida) PiezaPreferida.pintar(span, pz.t, pz.c);
          else { span.textContent = GLYPH[pz.t]; span.classList.add(pz.c === "w" ? "piece-white" : "piece-black"); }
          span.setAttribute("aria-hidden", "true");
          btn.appendChild(span);
        }
        const coordenada = (cls, texto) => {
          const s = document.createElement("span");
          s.className = "cal-co " + cls;
          s.setAttribute("aria-hidden", "true");
          s.textContent = texto;
          btn.appendChild(s);
        };
        if (i === M.N - 1) coordenada("cal-col", M.COLUMNAS[c]);
        if (j === 0) coordenada("cal-fila", String(r + 1));
        tablero.appendChild(btn);
      }
    }
    if (tenia) { const f = tablero.querySelector('[data-square="' + foco + '"]'); if (f) f.focus(); }
  }

  function pintarReyes() {
    const b = pos().b;
    $("reyes").innerHTML = "";
    ["w", "b"].forEach((color) => {
      const caja = document.createElement("div");
      const turno = !est.fin && pos().turno === color;
      caja.className = "cal-bando rounded-xl bg-white dark:bg-brand-900 shadow-md px-4 py-3" + (turno ? " corre" : "");
      const h = document.createElement("p");
      h.className = "text-xs font-semibold uppercase tracking-wide text-brand-500 dark:text-brand-300";
      h.textContent = COLOR[color][0].toUpperCase() + COLOR[color].slice(1)
        + (contraCompu() ? (color === cfg.humano ? " (tú)" : " (computadora)") : "") + (turno ? " · juega" : "");
      caja.appendChild(h);
      const vivos = M.reyes(b, color);
      ["izquierdo", "derecho"].forEach((id) => {
        const k = vivos.find((x) => x.id === id);
        const fila = document.createElement("p");
        fila.className = "text-sm text-brand-700 dark:text-brand-200";
        const n = document.createElement("strong");
        n.textContent = "Rey " + id + ": ";
        fila.appendChild(n);
        const s = document.createElement("span");
        if (!k) { s.textContent = "caído"; s.className = "line-through text-brand-500 dark:text-brand-300"; }
        else if (M.atacada(b, k.r, k.c, M.otro(color))) { s.textContent = "en jaque, en " + M.nombre(k.r, k.c); s.className = "font-semibold cal-en-jaque"; }
        else s.textContent = "en pie, en " + M.nombre(k.r, k.c);
        fila.appendChild(s);
        caja.appendChild(fila);
      });
      $("reyes").appendChild(caja);
    });
  }

  function pintarPlanilla() {
    const ol = $("planilla");
    ol.innerHTML = "";
    for (let i = 0; i < notas.length; i += 2) {
      const li = document.createElement("li");
      li.className = "whitespace-nowrap";
      const n = document.createElement("span");
      n.className = "text-brand-500 dark:text-brand-300";
      n.textContent = (i / 2 + 1) + ". ";
      li.appendChild(n);
      li.appendChild(document.createTextNode(notas[i] + (notas[i + 1] ? "  " + notas[i + 1] : "")));
      ol.appendChild(li);
    }
    $("planilla-vacia").hidden = notas.length > 0;
    ol.scrollTop = ol.scrollHeight;
  }

  function pintarTodo() {
    est = M.estado(pos());
    pintarTablero();
    pintarReyes();
    pintarPlanilla();
    $("btn-deshacer").disabled = hist.length < 2;
  }

  /* ------------------------------------------------------------- jugar */
  function quienJugo(antes, j, tras) {
    const p = antes.b[j.fr][j.fc];
    const quien = contraCompu() ? (p.c === cfg.humano ? "Jugaste" : "La computadora jugó") : "Las " + COLOR[p.c] + " jugaron";
    let t = quien + " " + (j.enroque ? "enroque, rey de " : M.NOMBRE[p.t] + " de ") + M.nombre(j.fr, j.fc) + " a " + M.nombre(j.tr, j.tc);
    if (tras.cap) t += tras.cap.t === "k" ? ": ¡cae el rey " + tras.cap.id + " " + (tras.cap.c === "w" ? "blanco" : "negro") + "!" : ", captura " + M.NOMBRE[tras.cap.t];
    if (j.promo) t += ", corona " + M.NOMBRE[j.promo];
    return t + ".";
  }
  function jugar(j) {
    const antes = pos(), tras = M.aplicar(antes, j);
    notas.push(M.nota(antes, j, tras));
    hist.push(tras);
    elegida = null;
    pintarTodo();
    decir(quienJugo(antes, j, tras) + " " + (est.fin ? resultadoDicho() : turnoDicho()));
    turnoDeLaComputadora();
  }
  function intentar(cands) {
    if (!cands.length) return false;
    if (cands[0].promo && cands.length > 1) {
      const conPieza = (pieza) => cands.find((x) => x.promo === pieza);
      if (window.Coronacion) {
        Coronacion.pedir(pos().turno, (pieza) => {
          if (pieza && conPieza(pieza)) jugar(conPieza(pieza));
          else { elegida = null; pintarTablero(); }
        });
      } else jugar(conPieza("q"));
      return true;
    }
    jugar(cands[0]);
    return true;
  }
  function tocar(r, c) {
    if (!meToca()) {
      decir(est.fin ? "La partida terminó. " + resultadoDicho() + " Aprieta «Nueva partida» para jugar otra." : "Espera: piensa la computadora.");
      return;
    }
    if (elegida && elegida.r === r && elegida.c === c) { elegida = null; pintarTablero(); return; }
    if (elegida && intentar(est.jugadas.filter((j) => j.fr === elegida.r && j.fc === elegida.c && j.tr === r && j.tc === c))) return;
    const p = pos().b[r][c];
    elegida = p && p.c === pos().turno ? { r, c } : null;
    if (elegida && !est.jugadas.some((j) => j.fr === r && j.fc === c)) decir("Esa pieza no tiene jugadas ahora.");
    pintarTablero();
  }
  function turnoDeLaComputadora() {
    if (!contraCompu() || est.fin || pos().turno === cfg.humano) return;
    const ficha = ++pensando;
    window.setTimeout(() => {
      if (ficha !== pensando || est.fin) return;
      const j = M.jugadaDeLaComputadora(pos());
      if (j) jugar(j);
    }, 450);
  }

  /* --------------------------------------------------- empezar y deshacer */
  function nueva() {
    cfg = { modo: $("modo").value === "2p" ? "2p" : "compu", humano: $("lado").value === "b" ? "b" : "w" };
    hist = [M.inicial()];
    notas = [];
    elegida = null;
    pensando++;
    girado = contraCompu() && cfg.humano === "b";
    pintarTodo();
    decir("Partida nueva. " + turnoDicho());
    turnoDeLaComputadora();
  }
  async function pedirNueva() {
    const enJuego = hist.length > 1 && !est.fin;
    if (enJuego && window.Avisos && !(await Avisos.confirmar("La partida que estás jugando se pierde.", { titulo: "¿Empezar otra partida?", aceptar: "Empezar otra" }))) return;
    nueva();
  }
  function deshacer() {
    if (hist.length < 2) return;
    pensando++;
    // Contra la computadora se devuelve también su respuesta: si no, le vuelve
    // a tocar a ella y contesta lo mismo al instante.
    let n = 1;
    if (contraCompu() && pos().turno === cfg.humano && hist.length >= 3) n = 2;
    for (let i = 0; i < n; i++) { hist.pop(); notas.pop(); }
    elegida = null;
    pintarTodo();
    decir("Jugada deshecha. " + turnoDicho());
    turnoDeLaComputadora();
  }

  /* -------------------------------------------------- lo que se escribe */
  function escrito(ev) {
    ev.preventDefault();
    const caja = $("jugada"), msg = $("jugada-msg"), texto = caja.value.trim();
    const t = texto.toLowerCase();
    const responder = (s) => { msg.textContent = ""; window.setTimeout(() => { msg.textContent = s; }, 40); };
    if (!t) return;
    if (/^(nueva|nueva partida|otra)$/.test(t)) { caja.value = ""; pedirNueva(); return; }
    if (/^(deshacer|atr[aá]s)$/.test(t)) { caja.value = ""; deshacer(); responder("Jugada deshecha."); return; }
    if (/^(reyes|estado)$/.test(t)) { responder($("reyes").textContent.replace(/\s+/g, " ").trim()); return; }
    if (/^ayuda$/.test(t)) { responder("Escribe la casilla de salida y la de llegada: «e2 e4», «m1 o1» para enrocar, «e15 e16 D» para coronar en dama. También: «reyes», «deshacer», «nueva»."); return; }
    if (!meToca()) { responder(est.fin ? "La partida terminó. Escribe «nueva» para jugar otra." : "Espera: piensa la computadora."); return; }
    const q = M.leerJugada(texto);
    if (!q) { responder("No entendí la jugada. Escribe la casilla de salida y la de llegada, por ejemplo: e2 e4."); return; }
    let cands = est.jugadas.filter((j) => j.fr === q.desde.r && j.fc === q.desde.c && j.tr === q.hasta.r && j.tc === q.hasta.c);
    if (q.promo) cands = cands.filter((j) => j.promo === q.promo);
    if (!cands.length) { responder("Esa jugada no se puede hacer: " + M.nombre(q.desde.r, q.desde.c) + " a " + M.nombre(q.hasta.r, q.hasta.c) + "."); return; }
    caja.value = "";
    responder("");
    intentar(cands);
  }

  /* ----------------------------------------------- el teclado del tablero */
  function flechas(ev) {
    const t = ev.target.closest(".cal-casilla");
    if (!t) return;
    const paso = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Home: [0, -99], End: [0, 99], PageUp: [-99, 0], PageDown: [99, 0] }[ev.key];
    if (!paso) return;
    ev.preventDefault();
    const todas = Array.from($("board").querySelectorAll(".cal-casilla")), i = todas.indexOf(t);
    const fila = Math.max(0, Math.min(M.N - 1, Math.floor(i / M.N) + paso[0]));
    const col = Math.max(0, Math.min(M.N - 1, (i % M.N) + paso[1]));
    const nueva = todas[fila * M.N + col];
    t.tabIndex = -1;
    nueva.tabIndex = 0;
    nueva.focus();
    foco = nueva.dataset.square;
  }

  /* ------------------------------------------------------------- arrancar */
  async function init() {
    let sesion = null;
    try { const { data } = await sb.auth.getSession(); sesion = data && data.session; } catch (e) { sesion = null; }
    if (!sesion) {
      $("loading").textContent = "Necesitas iniciar sesión para jugar. Redirigiendo…";
      window.location.href = "login.html?next=" + encodeURIComponent("caldeloco.html");
      return;
    }
    $("loading").classList.add("hidden");
    $("app").classList.remove("hidden");
    $("board").addEventListener("click", (ev) => {
      const t = ev.target.closest(".cal-casilla");
      if (!t) return;
      foco = t.dataset.square;
      const c = M.leerCasilla(foco);
      tocar(c.r, c.c);
    });
    $("board").addEventListener("keydown", flechas);
    $("form-jugada").addEventListener("submit", escrito);
    $("btn-nueva").addEventListener("click", pedirNueva);
    $("btn-deshacer").addEventListener("click", deshacer);
    $("btn-girar").addEventListener("click", () => {
      girado = !girado;
      pintarTablero();
      decir("Tablero girado: abajo están las " + (girado ? "negras" : "blancas") + ".");
    });
    if (window.BlindNotation && BlindNotation.setupSpeechToggle) BlindNotation.setupSpeechToggle("btn-voz", () => true);
    else $("btn-voz").remove();
    nueva();
  }
  init();
})();

/*! rev bfb5bbb0d2d82f9f */
