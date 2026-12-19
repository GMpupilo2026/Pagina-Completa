/* El código de sesion.html.

   La clase en vivo: practicar. Contra el motor y entre alumnos, con reloj y
   con intentos; el panel del profe con las miniaturas, mirar la partida de un
   alumno y ayudarlo, la pista para toda la ronda, revisar los intentos, y la
   tarjeta de la práctica del alumno con su ayuda.
   Salió de js/sesion.js tal cual (ver «sesion.js en partes» en
   docs/decisiones/clase-en-vivo.md). Es un script clásico que sesion.html carga
   ANTES de sesion.js, y SOLO DECLARA: funciones y variables con un valor fijo.
   Lo que sesion.js hacía suelto en medio de estas funciones (enganchar
   botones, arrancar un setInterval) va en las funciones conectar…(), y
   sesion.js las llama en el mismo punto donde estaba ese código: el orden en
   que corre todo es el de antes. Usa lo de sesion.js (board, sb, profile,
   isTeacher, setStatus…) solo dentro de funciones, que corren cuando
   sesion.js ya cargó. */

// ---------- Practicar contra el motor ----------
// El profesor lanza una ronda desde la posición ACTUAL del tablero (una foto fija,
// no sigue los cambios posteriores del tablero en vivo). Cada alumno juega su propia
// partida real contra Stockfish (js/practice-engine.js, corriendo en SU navegador,
// no en el del profesor), con el color que le toque mover en esa posición. El
// profesor ve todas las partidas de los alumnos abajo, con una barra de evaluación
// por cada una (calculada también por el navegador de cada alumno, para no tener que
// correr un motor por alumno del lado del profesor).
let selectedPracticeLevel = "1500";
let latestPracticeSession = null; // última fila de practice_sessions (activa o ya cerrada)
let myPracticeGame = null; // fila propia en practice_games (solo alumno)
let practiceBoard = null; // tablero del alumno (overlay)
let practiceEngineBusy = false; // el motor está calculando su respuesta
// id de la ronda que el alumno cerró con la ✖ (ver practice-close-btn): la ronda
// sigue activa del lado del profesor, así que no se toca ninguna fila — solo se deja
// de imponer el overlay hasta que el alumno la vuelva a abrir.
let practiceCardDismissedFor = null;
const practiceStudentBoards = {}; // profesor: student_id -> {el, nameEl, barEl, statusEl, board}

const PRACTICE_LEVEL_ACTIVE = "practice-level-btn text-xs font-semibold px-2 py-2 rounded-lg transition-colors bg-accent-500 text-brand-900";
const PRACTICE_LEVEL_INACTIVE = "practice-level-btn text-xs font-semibold px-2 py-2 rounded-lg transition-colors bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-700 dark:text-brand-200";

/* Lo que sesion.js hacía suelto en este punto, tal cual y en el mismo orden:
   sesion.js llama a conectarNivelesYRelojDePractica() en ese mismo lugar. */
function conectarNivelesYRelojDePractica() {

    document.querySelectorAll(".practice-level-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            selectedPracticeLevel = btn.dataset.level;
            document.querySelectorAll(".practice-level-btn").forEach((b) => {
                const active = b === btn;
                b.className = active ? PRACTICE_LEVEL_ACTIVE : PRACTICE_LEVEL_INACTIVE;
                b.setAttribute("aria-pressed", active ? "true" : "false");
            });
        });
    });
    setInterval(tickRelojPractica, 250);
}

function practiceLevelLabel(level) {
    return (typeof PracticeEngine !== "undefined" && PracticeEngine.LEVELS[level] && PracticeEngine.LEVELS[level].label) || level;
}

// Lo mismo que dice el informe del alumno: js/practica-intentos.js.
function practiceStatusLabel(status) {
    return PracticaIntentos.estado(status);
}

// "Jugando…" / "Ganó por jaque mate" + cuántos intentos lleva en esta ronda (solo le
// interesa al profesor, que es quien puede estar viendo muchos tableros a la vez).
function practiceStatusLabelWithAttempts(row) {
    const attempts = row.attempts || 1;
    const tope = latestPracticeSession && latestPracticeSession.max_intentos;
    return practiceStatusLabel(row.status) + " · intento " + attempts + (tope ? " de " + tope : "");
}

// Cuántos intentos le quedan al alumno en esta ronda, además del que juega
// (Infinity sin tope). El tope lo hace cumplir la base: esto solo decide si se
// ofrece «Reintentar».
function practiceIntentosQuedan() {
    const tope = latestPracticeSession && latestPracticeSession.max_intentos;
    if (!tope) return Infinity;
    return Math.max(0, tope - ((myPracticeGame && myPracticeGame.attempts) || 1));
}

// «Intento 2 de 3», escrito en la tarjeta del alumno (sin tope no dice nada).
function practiceIntentosTexto() {
    const tope = latestPracticeSession && latestPracticeSession.max_intentos;
    if (!tope || !myPracticeGame) return "";
    const va = myPracticeGame.attempts || 1;
    if (myPracticeGame.status !== "playing" && va >= tope) {
        return tope === 1 ? "Esta práctica era de un solo intento." : "Usaste tus " + tope + " intentos.";
    }
    return "Intento " + va + " de " + tope + ".";
}

// Resultado desde el punto de vista del alumno, justo después de aplicar una jugada
// (suya o del motor) sobre `g`. Se llama con el turno YA pasado al otro lado.
function practiceResultForStudent(g, studentColor) {
    if (g.in_checkmate && g.in_checkmate()) {
        const matedColor = g.turn(); // a quien le toca mover es quien está mate
        return matedColor === studentColor ? "checkmate_loss" : "checkmate_win";
    }
    if (g.in_draw && g.in_draw()) return "draw"; // in_draw() ya cubre ahogado, material insuficiente, etc.
    return "playing";
}

/* ---------- Práctica con reloj y partidas entre alumnos ----------
   Una sola puerta abre la práctica contra el motor (el botón, los archivos
   y «Con lo justo»): así el reloj elegido viaja en todas. Solo puede haber
   una ronda activa a la vez: cierra cualquier anterior sin cerrar. */
async function crearPractica(fen, level) {
    await sb.from("practice_sessions").update({ ended_at: new Date().toISOString() }).eq("created_by", boardOwnerId).is("ended_at", null);
    const reloj = parseInt((document.getElementById("practice-reloj") || {}).value, 10);
    const inc = parseInt((document.getElementById("practice-incremento") || {}).value, 10);
    const intentos = parseInt((document.getElementById("practice-intentos") || {}).value, 10);
    return sb.from("practice_sessions").insert({
        fen, level, created_by: session.user.id,
        max_intentos: isFinite(intentos) && intentos > 0 ? intentos : null,
        reloj_segundos: isFinite(reloj) && reloj > 0 ? reloj : null,
        incremento_segundos: isFinite(reloj) && reloj > 0 && isFinite(inc) ? inc : 0,
    });
}

function montarControlesDePractica() {
    const reloj = document.getElementById("practice-reloj");
    if (!reloj || reloj.childElementCount) return;
    PartidasClase.RELOJES_PRACTICA.forEach((t) => {
        const o = document.createElement("option");
        o.value = t.segundos === null ? "" : String(t.segundos);
        o.textContent = t.texto;
        reloj.appendChild(o);
    });
    const ritmo = document.getElementById("partidas-ritmo");
    PartidasClase.RITMOS.forEach((r, i) => {
        const o = document.createElement("option");
        o.value = String(i);
        o.textContent = r.texto;
        ritmo.appendChild(o);
    });
    ritmo.value = "1";
    document.getElementById("emparejar-btn").addEventListener("click", emparejarAlumnos);
    conectarTodasLasPartidas();
    // La nota del 960 (qué es y que va sin enroque) solo cuando se elige.
    const posicion = document.getElementById("partidas-posicion");
    posicion.addEventListener("change", () => {
        document.getElementById("partidas-posicion-nota").hidden = !posicion.value.startsWith("960");
    });
    cargarPartidasDeLaClase();
    /* Cada jugada de cada partida de la clase actualiza su fila y avisa:
       con 25 parejas eran decenas de recargas de la lista por segundo. Se
       juntan en una por segundo, y al reconectarse se recarga una vez. */
    let recargaPendiente = null;
    const programarRecarga = () => {
        if (recargaPendiente) return;
        recargaPendiente = setTimeout(() => { recargaPendiente = null; cargarPartidasDeLaClase(); }, 1000);
    };
    sb.channel("partidas-clase:" + boardOwnerId)
        .on("postgres_changes", { event: "*", schema: "public", table: "game_rooms", filter: "created_by=eq." + boardOwnerId }, programarRecarga)
        .subscribe((estado) => { if (estado === "SUBSCRIBED") programarRecarga(); });
}

/* Empareja a los conectados (onlineStudents: solo alumnos, sin quien
   supervisa) y arma una partida por pareja. Se crean con el insert de
   siempre: la política de game_rooms (puedo_armar_partida_con) decide
   con quién puede armar partidas este profesor. */
async function emparejarAlumnos() {
    const msg = document.getElementById("partidas-msg");
    if (!currentOpenSessionId) { msg.textContent = "Abre la clase primero: las partidas quedan en su registro."; return; }
    const ids = [...onlineStudents.keys()];
    if (ids.length < 2) { msg.textContent = "Hacen falta al menos dos alumnos conectados."; return; }
    const ritmo = PartidasClase.RITMOS[parseInt(document.getElementById("partidas-ritmo").value, 10)] || PartidasClase.RITMOS[1];
    const desde = document.getElementById("partidas-posicion").value;
    let fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    if (desde === "tablero") {
        fen = board.fen();
        const motivo = motivoPosicionInvalida(fen);
        if (motivo) { msg.textContent = motivo; return; }
        if (new Chess(fen).game_over()) { msg.textContent = "En la posición del tablero la partida ya terminó: no hay nada que jugar."; return; }
    }
    const { parejas, sobra } = PartidasClase.emparejar(ids);
    /* En el 960, cada pareja con su posición sorteada, o una sola para todos
       (para comparar después cómo la jugó cada uno). La partida es la misma
       sala estándar, solo que arranca desde esa FEN (ver fen960). */
    const misma960 = PartidasClase.azar960();
    const numeros = parejas.map(() => desde === "960-cada" ? PartidasClase.azar960() : desde === "960-misma" ? misma960 : null);
    const btn = document.getElementById("emparejar-btn");
    btn.disabled = true;
    const filas = parejas.map((p, i) => ({
        variant: "estandar", white_id: p.blancas, black_id: p.negras, created_by: session.user.id,
        fen: numeros[i] === null ? fen : PartidasClase.fen960(numeros[i]),
        initial_seconds: ritmo.inicial, increment_seconds: ritmo.incremento,
        white_time_left: ritmo.inicial, black_time_left: ritmo.inicial,
    }));
    const { error } = await sb.from("game_rooms").insert(filas);
    btn.disabled = false;
    if (error) { console.error(error); msg.textContent = "No se pudieron armar las partidas: " + error.message; return; }
    const nombre = (id) => (onlineStudents.get(id) || {}).full_name || (onlineStudents.get(id) || {}).email || "Alumno";
    msg.textContent = (parejas.length === 1 ? "Se armó 1 partida" : "Se armaron " + parejas.length + " partidas")
        + " (" + ritmo.texto + ")"
        + (desde === "960-misma" ? ", de ajedrez 960 desde la posición n.º " + misma960 + " (" + PartidasClase.filaDe960(misma960) + "), sin enroque"
            : desde === "960-cada" ? ", de ajedrez 960, cada una con su posición al azar, sin enroque" : "")
        + ". A cada uno se le abre su partida encima de la clase, sin salir de ella."
        + (sobra ? " " + nombre(sobra) + " quedó sin pareja: puede jugar contra el motor o contigo." : "");
    cargarPartidasDeLaClase();
}

async function cargarPartidasDeLaClase() {
    const lista = document.getElementById("partidas-lista");
    if (!lista) return;
    if (!currentOpenSessionId) { lista.innerHTML = ""; guardarPartidasDeLaClase([], () => "Alumno"); return; }
    // Con los relojes: la ventana de todas las partidas los muestra (js/clase-partidas.js).
    const { data, error } = await sb.from("game_rooms")
        .select("id, white_id, black_id, status, result, moves, fen, white_time_left, black_time_left, clock_updated_at, fen_inicial")
        .eq("class_session_id", currentOpenSessionId).order("created_at");
    if (error) { console.error(error); return; }
    const { data: nombres } = await sb.rpc("nombres_de_jugadores", {
        p_ids: [...new Set((data || []).flatMap((r) => [r.white_id, r.black_id]))],
    });
    const mapa = new Map((nombres || []).map((n) => [n.id, n.nombre || n.full_name]));
    const nombre = (id) => mapa.get(id) || (onlineStudents.get(id) || {}).full_name || "Alumno";
    lista.innerHTML = "";
    (data || []).forEach((r) => {
        const li = document.createElement("li");
        li.className = "flex items-center justify-between gap-2 border-b border-brand-50 dark:border-brand-800/60 pb-1.5";
        const t = document.createElement("span");
        t.className = "text-brand-700 dark:text-brand-200";
        // fen_inicial la fija la base al crear la sala (fijar_fen_inicial).
        const n960 = PartidasClase.numeroDe960(r.fen_inicial);
        t.textContent = nombre(r.white_id) + " (blancas) – " + nombre(r.black_id) + " (negras) · "
            + (n960 === null ? "" : "960 n.º " + n960 + " · ") + PartidasClase.estado(r, nombre);
        const a = document.createElement("a");
        a.href = "estandar.html?room=" + encodeURIComponent(r.id);
        a.target = "_blank";
        a.rel = "noopener";
        a.className = "shrink-0 font-semibold text-accent-700 dark:text-accent-400 hover:underline";
        a.textContent = "Mirar";
        a.setAttribute("aria-label", "Mirar la partida de " + nombre(r.white_id) + " y " + nombre(r.black_id) + " (se abre en otra pestaña)");
        li.append(t, a);
        lista.appendChild(li);
    });
    guardarPartidasDeLaClase(data || [], nombre);
}

/* El reloj del alumno en la práctica. Corre solo en su turno; al mover se
   le descuenta lo que pensó y se le suma el incremento, y lo que le queda
   se guarda en practice_games.reloj_ms. Al caer, la partida termina. */
let relojTurnoDesde = null;
let relojDichoPara = null;
let relojDePartida = null;
function relojBaseMs() {
    if (!latestPracticeSession || !latestPracticeSession.reloj_segundos || !myPracticeGame) return null;
    return myPracticeGame.reloj_ms != null ? myPracticeGame.reloj_ms : latestPracticeSession.reloj_segundos * 1000;
}
function relojRestanteMs() {
    const base = relojBaseMs();
    if (base === null) return null;
    return relojTurnoDesde === null ? base : base - (Date.now() - relojTurnoDesde);
}
function tickRelojPractica() {
    if (isTeacher) return;
    const el = document.getElementById("practice-reloj-alumno");
    if (!el) return;
    const base = relojBaseMs();
    const jugando = myPracticeGame && myPracticeGame.status === "playing" && practiceBoard;
    el.hidden = base === null;
    if (base === null) return;
    // Una partida nueva (u otro intento) arranca su turno de cero.
    const partida = myPracticeGame.id + ":" + (myPracticeGame.attempts || 1);
    if (partida !== relojDePartida) { relojDePartida = partida; relojTurnoDesde = null; }
    const miTurno = jugando && practiceBoard.game.turn() === myPracticeGame.student_color && !practiceEngineBusy;
    if (miTurno && relojTurnoDesde === null) relojTurnoDesde = Date.now();
    if (!miTurno) relojTurnoDesde = null;
    const quedan = relojRestanteMs();
    textoConEmojiMudo(el, "⏱️ Tu reloj: " + PartidasClase.reloj(quedan));
    const aviso = document.getElementById("practice-reloj-aviso");
    const clave = myPracticeGame.id + ":" + (myPracticeGame.attempts || 1) + ":" + (quedan <= 0 ? "fin" : quedan <= 10000 ? "10" : "");
    if (quedan <= 10000 && miTurno && relojDichoPara !== clave) {
        relojDichoPara = clave;
        aviso.textContent = quedan <= 0 ? "Se te acabó el tiempo." : "Te quedan 10 segundos.";
    }
    if (miTurno && quedan <= 0) {
        relojTurnoDesde = null;
        practiceBoard.setInteractive(false);
        savePracticeGameRow({ status: "timeout", reloj_ms: 0 }).then(updatePracticeCardInteractivity);
    }
}

// Lo que le queda después de su jugada (null si la práctica no tiene reloj).
function relojDespuesDeMover() {
    const quedan = relojRestanteMs();
    if (quedan === null) return null;
    relojTurnoDesde = null;
    return Math.max(0, Math.round(quedan + (latestPracticeSession.incremento_segundos || 0) * 1000));
}

// El profe y quien supervisa ven la partida de cada alumno (y pueden ayudar);
// el alumno ve la suya. La base dice qué filas le llegan a cada uno.
function veLaPractica() { return isTeacher || esObservador; }

function subscribePractice() {
    sb.channel("practice-sessions-changes:" + boardOwnerId)
        .on("postgres_changes", { event: "*", schema: "public", table: "practice_sessions", filter: "created_by=eq." + boardOwnerId }, (payload) => {
            applyPracticeSessionUpdate(payload.new || payload.old);
        })
        .subscribe();
    if (veLaPractica()) {
        escucharPartidasDeLaRonda();
    } else if (!esObservador) {
        // El alumno escucha SU partida solo por la ayuda que le manda el profe:
        // las jugadas las lleva este navegador, y un eco atrasado de la base las
        // pisaría (ver «La ayuda del profe, en la tarjeta del alumno»).
        sb.channel("practice-games-mia:" + profile.id)
            .on("postgres_changes", { event: "UPDATE", schema: "public", table: "practice_games", filter: "student_id=eq." + profile.id }, (payload) => {
                const row = payload.new;
                if (!row || !("ayuda" in row) || !myPracticeGame || row.id !== myPracticeGame.id) return;
                // Y su pedido de ayuda, que se apaga solo cuando alguien lo atiende.
                const pide = "pide_ayuda_at" in row ? row.pide_ayuda_at || null : myPracticeGame.pide_ayuda_at || null;
                // Y su respuesta, que se borra cuando le llega una ayuda nueva.
                const resp = "respuesta" in row ? row.respuesta || null : myPracticeGame.respuesta || null;
                if (JSON.stringify(row.ayuda || null) === JSON.stringify(myPracticeGame.ayuda || null)
                    && pide === (myPracticeGame.pide_ayuda_at || null)
                    && resp === (myPracticeGame.respuesta || null)) return;
                myPracticeGame = Object.assign({}, myPracticeGame, { ayuda: row.ayuda || null, pide_ayuda_at: pide, respuesta: resp });
                pintarAyudaAlumno();
                pintarPedidoAlumno();
            })
            .subscribe();
    }
}

/* Quien da clase (o la mira) escucha las partidas de SU ronda, no las de toda
   la plataforma. Sin filtro, Realtime revisaba la RLS de cada jugada de
   cualquier práctica contra cada profe y supervisor conectado en cualquier
   clase (703 jugadas en la hora pico del 29/9). La ronda cambia: al empezar
   otra se cierra este canal y se abre uno nuevo, y al quedar suscrito se
   recarga la lista una vez, por si una partida nació mientras tanto (o
   mientras se cortó la conexión). Los DELETE no traen session_id, así que
   con o sin filtro no llegan: aplicarCambioDePractica ya los ignoraba. Ver
   «Realtime escucha solo lo que la pantalla muestra». */
let canalPartidasPractica = null, rondaEscuchada = null;
function escucharPartidasDeLaRonda() {
    if (!veLaPractica()) return;
    const ronda = latestPracticeSession && !latestPracticeSession.ended_at ? latestPracticeSession.id : null;
    if (ronda === rondaEscuchada) return;
    if (canalPartidasPractica) {
        try {
            if (typeof sb.removeChannel === "function") sb.removeChannel(canalPartidasPractica);
            else if (typeof canalPartidasPractica.unsubscribe === "function") canalPartidasPractica.unsubscribe();
        } catch (e) { console.error(e); }
    }
    canalPartidasPractica = null;
    rondaEscuchada = ronda;
    if (!ronda) return;
    canalPartidasPractica = sb.channel("practice-games-changes:" + boardOwnerId + ":" + ronda)
        .on("postgres_changes", { event: "*", schema: "public", table: "practice_games", filter: "session_id=eq." + ronda }, (payload) => {
            // Un canal viejo que todavía no terminó de cerrarse no pinta nada.
            if (rondaEscuchada === ronda) aplicarCambioDePractica(payload);
        })
        .subscribe((estado) => {
            if (estado === "SUBSCRIBED" && rondaEscuchada === ronda && latestPracticeSession && latestPracticeSession.id === ronda) {
                recargarPracticasPronto(ronda);
            }
        });
}

// Carga inicial al entrar a la página: sí hace falta preguntarle a la base de datos
// cuál es la ronda más reciente (no hay ningún evento de Realtime del que partir).
// Para los cambios en vivo mientras la página ya está abierta, ver
// applyPracticeSessionUpdate() más abajo: usa la fila que trae el propio evento en
// vez de volver a consultar "la más reciente", que si dos consultas se cruzan en la
// red puede resolver desordenado.
async function loadCurrentPractice() {
    const { data, error } = await sb.from("practice_sessions").select("*").eq("created_by", boardOwnerId).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (error) { console.error(error); return; }
    latestPracticeSession = data || null;
    escucharPartidasDeLaRonda();
    if (veLaPractica()) renderTeacherPracticePanel();
    else await renderStudentPracticeCard();
}

// Al arrancar una ronda nueva, el profesor primero cierra la anterior (UPDATE en
// practice_sessions, ended_at) y luego crea la siguiente (INSERT): dos cambios
// separados, que Realtime siempre entrega en ese mismo orden (el orden real en que
// ocurrieron los cambios en la base). Por eso esta función toma la fila directo del
// evento en vez de volver a preguntar "cuál es la más reciente" — esa segunda
// consulta, al viajar por la red por separado de la otra, sí podía resolver
// desordenada (la del cierre llegando después que la del inicio) y dejar a un alumno
// viendo la posición de la ronda ya terminada en vez de la nueva. Tomando la fila del
// evento no hay ninguna consulta aparte que pueda cruzarse por la red: cada alumno
// procesa primero el cierre (oculta su tablero) y después, ya sí, el inicio de la
// ronda nueva — siempre en ese orden.
function applyPracticeSessionUpdate(row) {
    if (!row) return;
    latestPracticeSession = row;
    escucharPartidasDeLaRonda();
    if (veLaPractica()) renderTeacherPracticePanel();
    else renderStudentPracticeCard();
}

// ---------- Panel del profesor ----------
function renderTeacherPracticePanel() {
    const active = !!(latestPracticeSession && !latestPracticeSession.ended_at);
    pintarRevisarIntentos();
    document.getElementById("practice-start-controls").classList.toggle("hidden", active);
    document.getElementById("practice-active-controls").classList.toggle("hidden", !active);
    document.getElementById("practice-boards-section").classList.toggle("hidden", !active);
    if (active) {
        document.getElementById("practice-active-level").textContent = practiceLevelLabel(latestPracticeSession.level);
        const intentosActiva = document.getElementById("practice-intentos-activa");
        if (intentosActiva && document.activeElement !== intentosActiva) {
            intentosActiva.value = latestPracticeSession.max_intentos ? String(latestPracticeSession.max_intentos) : "";
            // Un tope que no está en la lista (puesto desde otra pantalla) igual se ve.
            if (intentosActiva.value !== (latestPracticeSession.max_intentos ? String(latestPracticeSession.max_intentos) : "")) {
                const o = document.createElement("option");
                o.value = String(latestPracticeSession.max_intentos);
                o.textContent = String(latestPracticeSession.max_intentos);
                intentosActiva.appendChild(o);
                intentosActiva.value = o.value;
            }
        }
        loadPracticeGamesForSession(latestPracticeSession.id);
    } else {
        cerrarMirada();
        document.getElementById("practice-boards-grid").innerHTML = "";
        Object.keys(practiceStudentBoards).forEach((k) => delete practiceStudentBoards[k]);
    }
}

function upsertPracticeStudentBoard(row) {
    const grid = document.getElementById("practice-boards-grid");
    let entry = practiceStudentBoards[row.student_id];
    if (!entry) {
        const wrap = document.createElement("div");
        wrap.className = "bg-white dark:bg-brand-900 rounded-xl shadow-md p-3";
        wrap.innerHTML =
            // De qué color juega va FUERA del nombre y sin encogerse: el tablero se
            // gira según su color, así que es lo que dice cómo leerlo — y iba pegado
            // al final de un nombre que se trunca, o sea que con un nombre largo
            // (que es el caso de todos los días) se perdía siempre.
            '<div class="flex items-baseline gap-1 mb-1">' +
                '<p class="practice-mini-name text-xs font-semibold text-brand-700 dark:text-brand-200 truncate min-w-0"></p>' +
                '<span class="practice-mini-color text-[11px] text-brand-450 dark:text-brand-350 shrink-0"></span>' +
            "</div>" +
            '<div class="practice-mini-board grid grid-cols-8 grid-rows-[repeat(8,minmax(0,1fr))] w-full aspect-square rounded-lg overflow-hidden shadow border-2 border-brand-700 select-none mb-2"></div>' +
            // Quién va ganando, como en cualquier tablero: lo blanco es de las
            // blancas y lo oscuro de las negras. El relleno blanco iba SIN borde
            // sobre una tarjeta blanca, así que la mitad de las blancas era
            // invisible y la barra se leía al revés — se veía "lo que falta".
            '<div class="practice-mini-eval h-2 w-full rounded-full overflow-hidden bg-brand-800 border border-brand-300 dark:border-brand-700 flex mb-1.5" role="img">' +
                '<div class="practice-mini-bar bg-white h-full transition-all duration-500 ease-out" style="width:50%"></div>' +
            "</div>" +
            '<p class="practice-mini-status text-[11px] text-brand-450 dark:text-brand-350"></p>' +
            // Pidió ayuda: va escrito, no solo con el borde.
            '<p class="practice-mini-pide hidden text-xs font-bold text-brand-800 dark:text-white mt-1">🙋 Pide ayuda</p>' +
            // Lo que contestó a la ayuda (texto del alumno: por textContent).
            '<p class="practice-mini-respuesta hidden text-xs text-brand-800 dark:text-white mt-1 truncate"></p>' +
            // Abre SU partida en grande: mirarla sin tocarla y mandarle una ayuda.
            '<button type="button" class="practice-mini-mirar mt-2 w-full text-xs font-semibold px-2 py-1.5 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-700 dark:text-brand-200 transition-colors" aria-haspopup="dialog">👁 Mirar y ayudar</button>' +
            '<button type="button" class="practice-mini-anotar mt-1.5 w-full text-xs font-semibold px-2 py-1.5 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-700 dark:text-brand-200 transition-colors"><span aria-hidden="true">📝 </span>Anotar en su bitácora</button>';
        grid.appendChild(wrap);
        const studentId = row.student_id;
        wrap.querySelector(".practice-mini-mirar").addEventListener("click", (e) => abrirMirada(studentId, e.currentTarget));
        wrap.querySelector(".practice-mini-anotar").addEventListener("click", () => {
            const e2 = practiceStudentBoards[studentId];
            anotarDesde(studentId, (e2 && e2.nombre) || "Alumno", { fen: e2.board.fen(), texto: "Con la posición de su partida" });
        });
        entry = {
            el: wrap,
            nameEl: wrap.querySelector(".practice-mini-name"),
            colorEl: wrap.querySelector(".practice-mini-color"),
            evalEl: wrap.querySelector(".practice-mini-eval"),
            barEl: wrap.querySelector(".practice-mini-bar"),
            statusEl: wrap.querySelector(".practice-mini-status"),
            board: new ClasesBoard(wrap.querySelector(".practice-mini-board"), { interactive: false, allowArrows: false, compact: true }),
        };
        practiceStudentBoards[row.student_id] = entry;
    }
    const displayName = (row.profiles && (row.profiles.full_name || row.profiles.email)) || "Alumno";
    entry.nameEl.textContent = displayName;
    entry.nameEl.title = displayName;
    entry.row = row;
    entry.nombre = displayName;
    entry.el.querySelector(".practice-mini-mirar").setAttribute("aria-label", "Mirar y ayudar a " + displayName);
    entry.el.querySelector(".practice-mini-anotar").setAttribute("aria-label", "Anotar en la bitácora de " + displayName);
    entry.colorEl.textContent = row.student_color === "w" ? "· blancas" : "· negras";
    entry.board.setFlipped(row.student_color === "b");
    entry.board.loadMoves(row.moves || [], latestPracticeSession.fen);
    // eval_cp queda en null justo al reintentar (partida recién reiniciada): la barra
    // vuelve al centro en vez de quedarse con el valor de la partida anterior.
    const hayEval = row.eval_cp !== null && row.eval_cp !== undefined;
    entry.barEl.style.width = (hayEval ? evalToBarPercent(row.eval_cp) : 50) + "%";
    // Una barra es una imagen: sin nombre, quien usa lector de pantalla oye "imagen"
    // y nada más. Va en palabras porque el color nunca dice nada solo.
    entry.evalEl.setAttribute("aria-label", !hayEval ? "Todavía sin evaluar"
        : Math.abs(row.eval_cp) < 50 ? "La partida va pareja"
        : "Va mejor " + (row.eval_cp > 0 ? "el blanco" : "el negro"));
    const conAyuda = PracticaAyuda.limpiar(row.ayuda);
    entry.statusEl.textContent = practiceStatusLabelWithAttempts(row)
        + (!conAyuda ? ""
            : conAyuda.de === profile.id ? " · 💡 con tu ayuda"
            : conAyuda.nombre ? " · 💡 con ayuda de " + conAyuda.nombre
            : " · 💡 con ayuda");
    pintarPedidoEnMiniatura(entry, row);
    if (mirar.studentId === row.student_id) refrescarMirada(row);
}

// Quien pide ayuda se marca (con texto y con borde) y sube al principio de la
// grilla; y se dice en voz la primera vez que aparece cada pedido.
const pedidosAnunciados = new Set();
function pintarPedidoEnMiniatura(entry, row) {
    const pide = !!row.pide_ayuda_at;
    entry.el.style.order = pide ? "-1" : "";
    entry.el.classList.toggle("ring-4", pide);
    entry.el.classList.toggle("ring-accent-500", pide);
    entry.el.querySelector(".practice-mini-pide").classList.toggle("hidden", !pide);
    entry.el.querySelector(".practice-mini-mirar").setAttribute("aria-label",
        "Mirar y ayudar a " + entry.nombre + (pide ? " (pide ayuda)" : ""));
    if (pide && !pedidosAnunciados.has(row.id + ":" + row.pide_ayuda_at)) {
        pedidosAnunciados.add(row.id + ":" + row.pide_ayuda_at);
        document.getElementById("practica-pedidos-aviso").textContent = entry.nombre + " pide ayuda en su partida.";
    }
    // Lo que contestó: escrito en la tarjeta y dicho en voz una vez por respuesta.
    const resp = row.respuesta || "";
    const r = entry.el.querySelector(".practice-mini-respuesta");
    r.classList.toggle("hidden", !resp);
    r.textContent = resp ? "💬 «" + resp + "»" : "";
    r.title = resp;
    if (resp && !pedidosAnunciados.has("r:" + row.id + ":" + row.respuesta_at)) {
        pedidosAnunciados.add("r:" + row.id + ":" + row.respuesta_at);
        document.getElementById("practica-pedidos-aviso").textContent = entry.nombre + " contestó: " + resp;
    }
}

// ---------- La partida de UN alumno, en grande (solo profesor) ----------
// La mira en vivo sin poder mover sus piezas (el tablero no es interactivo, y la
// base igual le devuelve la fila tal cual si lo intentara: ver la migración
// practica_el_profe_mira_y_ayuda) y le manda una ayuda que al alumno le aparece en
// su tablero. El alumno ve que lo están mirando: viaja en la presencia.
const mirar = { studentId: null, row: null, board: null, jugadas: null, volverA: null, intentos: null };

function mirarEl(id) { return document.getElementById("practica-mirar-" + id); }

function abrirMirada(studentId, boton) {
    const entry = practiceStudentBoards[studentId];
    if (!entry || !entry.row) return;
    if (!mirar.board) {
        mirar.board = new ClasesBoard(mirarEl("tablero"), {
            interactive: false,
            allowArrows: true,
            externalCoords: true,
            // Lo que se dibuja se escribe en el campo: una sola lista de marcas,
            // la misma para quien dibuja y para quien escribe.
            onMarksChange: (m) => { mirarEl("marcas").value = PracticaAyuda.escribirMarcas(m.arrows, m.circles); },
        });
        mirarEl("tablero").setAttribute("aria-label", "Tablero del alumno, solo para mirar");
    }
    if (mirar.studentId !== studentId) cerrarIntentosMirada();
    mirar.studentId = studentId;
    mirar.volverA = boton || null;
    mirar.jugadas = null;
    mirarEl("nombre").textContent = entry.nombre;
    mirarEl("nombre-pista").textContent = entry.nombre;
    mirarEl("aviso").textContent = "";
    // Lo que ya le había mandado, para seguir desde ahí en vez de empezar de cero.
    const previa = PracticaAyuda.limpiar(entry.row.ayuda);
    mirarEl("pista").value = previa ? previa.texto : "";
    refrescarMirada(entry.row);
    const vigente = PracticaAyuda.vale(previa, (entry.row.moves || []).length);
    ponerMarcasMirada(vigente ? previa.flechas : [], vigente ? previa.circulos : []);
    document.getElementById("practica-mirar").classList.remove("hidden");
    enfocarCuandoSeVea(mirarEl("titulo"));
    anunciarMirada(studentId);
}

function ponerMarcasMirada(flechas, circulos) {
    mirar.board.setMarks(flechas, circulos);
    mirarEl("marcas").value = PracticaAyuda.escribirMarcas(flechas, circulos);
}

function refrescarMirada(row) {
    if (!mirar.board || !latestPracticeSession) return;
    mirar.row = row;
    const moves = row.moves || [];
    mirar.board.setFlipped(row.student_color === "b");
    mirar.board.loadMoves(moves, latestPracticeSession.fen);
    // Movió (él o el motor): las flechas que el profe tenía dibujadas eran de la
    // posición anterior y ahora señalarían otra cosa.
    const movio = mirar.jugadas !== null && mirar.jugadas !== moves.length;
    if (movio) ponerMarcasMirada([], []);
    mirar.jugadas = moves.length;
    mirarEl("info").textContent = "Juega con " + (row.student_color === "w" ? "blancas" : "negras")
        + " · nivel " + practiceLevelLabel(latestPracticeSession.level)
        + " · " + (moves.length === 1 ? "1 jugada" : moves.length + " jugadas");
    let estado = (row.pide_ayuda_at ? "🙋 Pidió ayuda. " : "") + practiceStatusLabelWithAttempts(row);
    const contesto = row.respuesta ? "💬 " + mirarEl("nombre").textContent + " contestó: «" + row.respuesta + "»" : "";
    if (mirarEl("respuesta").textContent !== contesto) mirarEl("respuesta").textContent = contesto;
    mirarEl("atendido").hidden = !row.pide_ayuda_at;
    if (row.status === "playing") {
        estado += mirar.board.game.turn() === row.student_color ? ". Le toca mover." : ". Piensa el motor.";
    }
    const enviada = PracticaAyuda.limpiar(row.ayuda);
    if (enviada && !PracticaAyuda.vale(enviada, moves.length) && (enviada.flechas.length || enviada.circulos.length)) {
        estado += " Ya jugó después de tu ayuda: las flechas eran para la posición anterior y no se le ven" + (enviada.texto ? "; la pista sí." : ".");
    }
    if (movio) estado += " Se borraron las flechas que tenías dibujadas.";
    mirarEl("estado").textContent = estado;
    refrescarIntentosMirada(row);
}

/* Sus intentos, con las jugadas de cada uno: los terminados los guarda la base
   (practice_intentos); el que juega ahora es la fila que ya se está mirando. */
function cerrarIntentosMirada() {
    mirar.intentos = null;
    mirarEl("intentos-btn").setAttribute("aria-expanded", "false");
    mirarEl("intentos-texto").textContent = "Ver las jugadas de cada intento";
    mirarEl("intentos-caja").hidden = true;
    mirarEl("intentos").replaceChildren();
    mirarEl("intentos-msg").textContent = "";
}

async function cargarIntentosMirada() {
    const ronda = latestPracticeSession;
    const studentId = mirar.studentId;
    if (!ronda || !studentId || !mirar.row) return;
    const pedido = {};
    mirar.intentos = pedido;
    mirarEl("intentos-msg").textContent = "Buscando sus intentos…";
    const { data, error } = await sb.from("practice_intentos").select("game_id, intento, status, moves")
        .eq("session_id", ronda.id).eq("student_id", studentId).order("intento").range(0, 999);
    // Se cerró, cambió de alumno o se pidió de nuevo mientras tanto.
    if (mirar.intentos !== pedido || mirar.studentId !== studentId) return;
    if (error) { console.error(error); mirarEl("intentos-msg").textContent = "No se pudieron traer sus intentos: " + error.message; return; }
    const nombre = mirarEl("nombre").textContent;
    const intentos = armarIntentosPorAlumno([mirar.row], data || [])[0].intentos;
    const ul = mirarEl("intentos");
    ul.replaceChildren();
    for (const i of intentos) {
        const li = filaDeIntento(i, nombre, ronda.fen,
            () => (i.ultimo ? (mirar.row && mirar.row.moves) || [] : i.moves),
            () => mirarEl("con-nombre").checked,
            // El tablero de la clase queda debajo de la ventana: se cierra para verlo.
            cerrarMirada);
        if (i.ultimo) { pedido.enCurso = li; pedido.intento = i.intento; }
        ul.appendChild(li);
    }
    const n = intentos.length;
    mirarEl("intentos-msg").textContent = (n === 1 ? "Un intento" : n + " intentos")
        + ". «📺 Mostrar» deja todas sus jugadas en la partida de la clase, para revisarlas jugada a jugada.";
}

// El intento en curso crece con cada jugada; si reintentó, cambió la lista entera.
function refrescarIntentosMirada(row) {
    const abierta = mirar.intentos;
    if (!abierta || !abierta.enCurso) return;
    if ((row.attempts || 1) !== abierta.intento) { cargarIntentosMirada(); return; }
    abierta.enCurso.ponerAlDia(row.status, row.moves || []);
}

function cerrarMirada() {
    if (!mirar.studentId) return;
    mirar.studentId = null;
    mirar.row = null;
    cerrarIntentosMirada();
    document.getElementById("practica-mirar").classList.add("hidden");
    anunciarMirada(null);
    const volver = mirar.volverA;
    mirar.volverA = null;
    if (volver && volver.isConnected) volver.focus();
}

// Lo escrito manda: si no se entiende, se dice qué y no se manda nada.
function marcasEscritas() {
    const leidas = PracticaAyuda.leerMarcas(mirarEl("marcas").value);
    if (leidas.malas.length) return { error: "No entendí «" + leidas.malas.join(" ") + "»: escribe las flechas como g1-f3 y los círculos como e4." };
    // Si coincide con lo dibujado, se queda con el dibujo (que trae los colores).
    const dibujado = PracticaAyuda.escribirMarcas(mirar.board.arrows, mirar.board.circles);
    if (dibujado !== PracticaAyuda.escribirMarcas(leidas.flechas, leidas.circulos)) {
        mirar.board.setMarks(leidas.flechas, leidas.circulos);
    }
    return { flechas: mirar.board.arrows, circulos: mirar.board.circles };
}

// ---------- Una pista para toda la ronda ----------
// Un solo update filtrado por la ronda: la RLS decide a qué partidas llega (las
// del profe, o las que alcanza quien observa) y el trigger le pone a cada una
// quién la dio y apaga los pedidos de ayuda. Se cuenta lo que QUEDÓ guardado,
// no lo que se mandó: con la ronda terminada la base lo devuelve como estaba.
async function mandarPistaATodos(e) {
    e.preventDefault();
    const aviso = document.getElementById("practica-todos-aviso");
    const campo = document.getElementById("practica-todos-pista");
    const texto = campo.value.trim().slice(0, PracticaAyuda.MAX_TEXTO);
    if (!texto) { aviso.textContent = "Escribe la pista antes de mandarla."; campo.focus(); return; }
    if (!latestPracticeSession || latestPracticeSession.ended_at) { aviso.textContent = "No hay una ronda de práctica en curso."; return; }
    const boton = document.getElementById("practica-todos-mandar");
    boton.disabled = true;
    const ayuda = { jugadas: 0, flechas: [], circulos: [], texto, para_todos: true };
    const { data, error } = await sb.from("practice_games").update({ ayuda })
        .eq("session_id", latestPracticeSession.id).select("*");
    boton.disabled = false;
    if (error) { aviso.textContent = "No se pudo mandar la pista: " + error.message; return; }
    const filas = data || [];
    const llegaron = filas.filter((f) => {
        const q = PracticaAyuda.limpiar(f.ayuda);
        return q && q.para_todos && q.texto === texto;
    });
    llegaron.forEach((f) => {
        const entry = practiceStudentBoards[f.student_id];
        if (entry && entry.row) upsertPracticeStudentBoard(Object.assign({}, entry.row,
            { ayuda: f.ayuda, pide_ayuda_at: f.pide_ayuda_at || null,
              respuesta: f.respuesta || null, respuesta_at: f.respuesta_at || null }));
    });
    if (!filas.length) { aviso.textContent = "Todavía no hay nadie jugando esta ronda."; return; }
    if (!llegaron.length) { aviso.textContent = "No le llegó a nadie: la ronda de práctica ya terminó."; return; }
    aviso.textContent = llegaron.length === filas.length
        ? "Le llegó a " + (filas.length === 1 ? "1 alumno." : "los " + filas.length + " alumnos.")
        : "Le llegó a " + llegaron.length + " de " + filas.length + " alumnos.";
    campo.value = "";
}

/* Lo que sesion.js hacía suelto en este punto, tal cual y en el mismo orden:
   sesion.js llama a conectarPanelDePractica() en ese mismo lugar. */
function conectarPanelDePractica() {
    if (formTodos) formTodos.addEventListener("submit", mandarPistaATodos);

    if (document.getElementById("practica-mirar")) {
        mirarEl("cerrar").addEventListener("click", cerrarMirada);
        mirarEl("atendido").addEventListener("click", marcarAtendido);
        mirarEl("mandar").addEventListener("click", mandarAyuda);
        mirarEl("quitar").addEventListener("click", quitarAyuda);
        mirarEl("intentos-btn").addEventListener("click", () => {
            const abrir = mirarEl("intentos-btn").getAttribute("aria-expanded") !== "true";
            if (!abrir) { cerrarIntentosMirada(); return; }
            mirarEl("intentos-btn").setAttribute("aria-expanded", "true");
            mirarEl("intentos-texto").textContent = "Ocultar las jugadas de cada intento";
            mirarEl("intentos-caja").hidden = false;
            cargarIntentosMirada();
        });
        // Escribir marcas las dibuja en cuanto se entienden (a medio escribir, «g1-», no).
        mirarEl("marcas").addEventListener("input", () => {
            const leidas = PracticaAyuda.leerMarcas(mirarEl("marcas").value);
            if (!leidas.malas.length && mirar.board) mirar.board.setMarks(leidas.flechas, leidas.circulos);
        });
        // En todo el documento y no solo en el diálogo: mientras se guarda, el botón
        // de mandar se desactiva y el foco se cae al body, y Escape dejaba de cerrar.
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && mirar.studentId) { e.preventDefault(); cerrarMirada(); }
        });
    }

    document.getElementById("start-practice-btn").addEventListener("click", async () => {
        // Mismo motivo que en "Preguntar": este botón tampoco pasa por
        // aplicarPosicionEnClase() (la práctica arranca de la posición YA visible, no
        // manda una nueva), así que board.fen() no está garantizado si el editor se
        // quedó abierto a mitad de una edición — y esa es justo la puerta por la que
        // "el bot" (Stockfish, en el navegador de cada alumno) se rompe para el resto
        // de la sesión (ver js/shared-engine.js).
        const motivoPractica = motivoPosicionInvalida(board.fen());
        if (motivoPractica) { setStatus(motivoPractica); return; }
        if (typeof PracticeEngine !== "undefined") PracticeEngine.preload();
        const { error } = await crearPractica(board.fen(), selectedPracticeLevel);
        if (error) { console.error(error); setStatus("No se pudo iniciar la práctica: " + error.message); return; }
        setStatus("Práctica iniciada: los alumnos ya pueden jugar contra el motor.");
    });

    document.getElementById("practice-revisar-btn").addEventListener("click", async (ev) => {
        const btn = ev.currentTarget;
        const lista = document.getElementById("practice-revisar-lista");
        const abrir = btn.getAttribute("aria-expanded") !== "true";
        btn.setAttribute("aria-expanded", abrir ? "true" : "false");
        btn.textContent = abrir ? "Ocultar los intentos" : "Ver los intentos de la ronda";
        lista.hidden = !abrir;
        if (abrir) await cargarRevisarIntentos();
        else document.getElementById("practice-revisar-msg").textContent = "";
    });

    // Cambiar los intentos con la ronda en curso (darles uno más, o cortar los
    // reintentos): se escribe en la ronda y a cada alumno le llega por Realtime.
    document.getElementById("practice-intentos-activa").addEventListener("change", async (ev) => {
        if (!latestPracticeSession || latestPracticeSession.ended_at) return;
        const msg = document.getElementById("practice-intentos-msg");
        const n = parseInt(ev.target.value, 10);
        const tope = isFinite(n) && n > 0 ? n : null;
        const { error } = await sb.from("practice_sessions").update({ max_intentos: tope }).eq("id", latestPracticeSession.id);
        if (error) { console.error(error); msg.textContent = "No se pudo cambiar: " + error.message; return; }
        latestPracticeSession = Object.assign({}, latestPracticeSession, { max_intentos: tope });
        msg.textContent = tope ? "Ahora cada alumno tiene " + (tope === 1 ? "un solo intento." : tope + " intentos.") : "Ahora los intentos no tienen límite.";
        Object.values(practiceStudentBoards).forEach((e) => { if (e.row) upsertPracticeStudentBoard(e.row); });
    });

    document.getElementById("end-practice-btn").addEventListener("click", async () => {
        if (!latestPracticeSession || latestPracticeSession.ended_at) return;
        const { error } = await sb.from("practice_sessions").update({ ended_at: new Date().toISOString() }).eq("id", latestPracticeSession.id);
        if (error) { console.error(error); return; }
        setStatus("Práctica terminada.");
    });

    document.getElementById("practica-pedir-ayuda").addEventListener("click", async () => {
        if (!myPracticeGame) return;
        const pide = !!myPracticeGame.pide_ayuda_at;
        await savePracticeGameRow({ pide_ayuda_at: pide ? null : new Date().toISOString() });
        pintarPedidoAlumno();
    });
}

async function guardarAyuda(ayuda) {
    const { data, error } = await sb.from("practice_games").update({ ayuda })
        .eq("id", mirar.row.id).select("ayuda, pide_ayuda_at, respuesta, respuesta_at").maybeSingle();
    if (error) return { error: error.message };
    // Se mira lo que QUEDÓ, no lo que se mandó: con la ronda terminada la base la
    // devuelve como estaba sin dar ningún error.
    const quedo = data ? PracticaAyuda.limpiar(data.ayuda) : undefined;
    if (data) {
        // La miniatura no espera el eco de Realtime para decir que ya tiene ayuda.
        const entry = practiceStudentBoards[mirar.studentId];
        if (entry && entry.row) upsertPracticeStudentBoard(Object.assign({}, entry.row,
            { ayuda: data.ayuda, pide_ayuda_at: data.pide_ayuda_at || null,
              respuesta: data.respuesta || null, respuesta_at: data.respuesta_at || null }));
    }
    return { quedo, fila: !!data };
}

async function mandarAyuda() {
    if (!mirar.row) return;
    const aviso = mirarEl("aviso");
    const marcas = marcasEscritas();
    if (marcas.error) { aviso.textContent = marcas.error; return; }
    const ayuda = PracticaAyuda.limpiar({
        jugadas: (mirar.row.moves || []).length,
        flechas: marcas.flechas,
        circulos: marcas.circulos,
        texto: mirarEl("pista").value,
    });
    if (!ayuda) { aviso.textContent = "Escribe una pista o marca al menos una flecha o un círculo."; return; }
    const boton = mirarEl("mandar");
    boton.disabled = true;
    const nombre = mirarEl("nombre").textContent;
    const r = await guardarAyuda(ayuda);
    boton.disabled = false;
    if (r.error) { aviso.textContent = "No se pudo mandar la ayuda: " + r.error; return; }
    if (!r.fila || !PracticaAyuda.mismoContenido(r.quedo, ayuda)) {
        aviso.textContent = "No le llegó: la ronda de práctica ya terminó.";
        return;
    }
    const partes = [PracticaAyuda.enPalabras(ayuda), ayuda.texto ? "la pista" : ""].filter(Boolean);
    aviso.textContent = "Le llegó a " + nombre + ": " + partes.join(" y ") + ".";
}

async function quitarAyuda() {
    if (!mirar.row) return;
    const aviso = mirarEl("aviso");
    const nombre = mirarEl("nombre").textContent;
    const r = await guardarAyuda(null);
    if (r.error) { aviso.textContent = "No se pudo quitar la ayuda: " + r.error; return; }
    if (!r.fila || r.quedo) { aviso.textContent = "No se pudo quitar: la ronda de práctica ya terminó."; return; }
    ponerMarcasMirada([], []);
    mirarEl("pista").value = "";
    aviso.textContent = "Le quitaste la ayuda a " + nombre + ".";
}

// Lo atendió de palabra (por la llamada), sin mandarle nada: se apaga el pedido.
async function marcarAtendido() {
    if (!mirar.row) return;
    const aviso = mirarEl("aviso");
    const nombre = mirarEl("nombre").textContent;
    const { data, error } = await sb.from("practice_games").update({ pide_ayuda_at: null })
        .eq("id", mirar.row.id).select("ayuda, pide_ayuda_at").maybeSingle();
    if (error) { aviso.textContent = "No se pudo marcar: " + error.message; return; }
    // Se mira lo que QUEDÓ: si la base no lo apagó, no se dice que sí.
    if (!data || data.pide_ayuda_at) { aviso.textContent = "No se pudo marcar como atendido."; return; }
    const entry = practiceStudentBoards[mirar.studentId];
    if (entry && entry.row) upsertPracticeStudentBoard(Object.assign({}, entry.row, { pide_ayuda_at: null }));
    aviso.textContent = "Marcaste como atendido el pedido de " + nombre + ".";
}

// Tableros siempre del MISMO tamaño, sin importar cuántos alumnos estén jugando:
// antes cada uno ocupaba 1/N del ancho de la fila, así que con 1-2 alumnos se veían
// enormes — y, peor, todos cambiaban de tamaño en el momento en que un alumno más se
// conectaba, justo mientras el profesor los está mirando.
//
// Pero el tope estaba en 160px, o sea casillas de 16px y piezas de 10: ahí no se
// distingue ni la figura ni de qué color es. 190 es lo más chico donde la pieza
// dibujada se reconoce de un vistazo (medido en pantalla, no a ojo) y siguen
// entrando tres por fila en la columna del profesor. El `min(…, 100%)` es para que
// en una pantalla más angosta que una tarjeta se encoja en vez de desbordarse.
function updatePracticeBoardsGridColumns() {
    const grid = document.getElementById("practice-boards-grid");
    grid.style.gridTemplateColumns = "repeat(auto-fill, minmax(min(190px, 100%), 190px))";
    grid.style.justifyContent = "center";
}

// Cada jugada de un alumno (y cada respuesta del motor) es un UPDATE de su fila.
// Antes cada uno volvía a pedir la lista ENTERA con los perfiles: con 13 alumnos
// contra el motor, la pantalla del profe hizo 466 pedidos en 15 minutos, y junto
// con los paneles de la clase dejó la base sin CPU para todo el sitio (ver «La
// práctica no recarga la lista en cada jugada»). Ahora la fila del evento se pinta
// tal cual, mezclada con la que ya estaba: Realtime no manda las columnas grandes
// que no cambiaron (moves, ayuda), y el nombre viene de la primera carga. Solo se
// vuelve a pedir la lista cuando entra o sale un alumno.
let practicaEventos = 0;
function aplicarCambioDePractica(payload) {
    const row = (payload.new && payload.new.session_id) ? payload.new : payload.old;
    if (!latestPracticeSession || !row || row.session_id !== latestPracticeSession.id) return;
    const entry = practiceStudentBoards[row.student_id];
    if (payload.eventType === "UPDATE" && entry && entry.row && entry.row.id === row.id) {
        entry.eventos = ++practicaEventos;
        upsertPracticeStudentBoard(Object.assign({}, entry.row, row));
        return;
    }
    recargarPracticasPronto(latestPracticeSession.id);
}

// Varias altas juntas (la clase entera arrancando la ronda) dan UNA consulta más,
// no una por alumno: mientras hay una en vuelo, las siguientes esperan y se juntan.
let practicaCargando = null, practicaPendiente = false;
function recargarPracticasPronto(sessionId) {
    if (practicaCargando) { practicaPendiente = true; return; }
    practicaCargando = loadPracticeGamesForSession(sessionId).finally(() => {
        practicaCargando = null;
        if (practicaPendiente && latestPracticeSession) {
            practicaPendiente = false;
            recargarPracticasPronto(latestPracticeSession.id);
        }
    });
}

async function loadPracticeGamesForSession(sessionId) {
    const desde = practicaEventos;
    const { data, error } = await sb.from("practice_games").select("*, profiles(full_name, email)").eq("session_id", sessionId).order("created_at");
    if (error) { console.error(error); return; }
    // La ronda pudo cerrarse (o cambiar) mientras esta consulta estaba en vuelo.
    if (!latestPracticeSession || latestPracticeSession.id !== sessionId) return;
    const rows = data || [];
    const seen = new Set();
    for (const row of rows) {
        seen.add(row.student_id);
        // Si mientras la consulta viajaba llegó una jugada suya por Realtime, la
        // fila de la consulta es más vieja: no la pisa.
        const e = practiceStudentBoards[row.student_id];
        if (e && e.row && e.row.id === row.id && (e.eventos || 0) > desde) continue;
        upsertPracticeStudentBoard(row);
    }
    // Por si alguna fila se borró manualmente: quita su tarjeta de la grilla.
    Object.keys(practiceStudentBoards).forEach((studentId) => {
        if (!seen.has(studentId)) {
            if (mirar.studentId === studentId) cerrarMirada();
            practiceStudentBoards[studentId].el.remove();
            delete practiceStudentBoards[studentId];
        }
    });
    updatePracticeBoardsGridColumns(rows.length);
    const piden = rows.filter((r) => r.pide_ayuda_at).length;
    document.getElementById("practice-boards-hint").textContent = rows.length
        ? rows.length + (rows.length === 1 ? " alumno jugando" : " alumnos jugando")
            + (piden ? " · 🙋 " + piden + (piden === 1 ? " pide ayuda" : " piden ayuda") : "")
        : "Esperando a que los alumnos empiecen a jugar…";
}

/* ---------- Revisar los intentos de la ronda ----------
   Los intentos terminados los guarda la base al reintentar
   (practice_intentos); el último sigue en practice_games. Se piden solo al
   abrir la lista (nada de Realtime: es para repasar, no para seguir en vivo,
   y la práctica ya escucha bastante — ver «La práctica no recarga la lista
   en cada jugada»). Sigue a mano con la ronda cerrada. */
let revisarDeRonda = null;
function pintarRevisarIntentos() {
    const caja = document.getElementById("practice-revisar");
    if (!caja) return;
    const ronda = latestPracticeSession ? latestPracticeSession.id : null;
    caja.hidden = !ronda || !isTeacher;
    if (ronda !== revisarDeRonda) {
        // Otra ronda: la lista de antes ya no sirve.
        revisarDeRonda = ronda;
        document.getElementById("practice-revisar-lista").hidden = true;
        document.getElementById("practice-revisar-lista").replaceChildren();
        document.getElementById("practice-revisar-btn").setAttribute("aria-expanded", "false");
        document.getElementById("practice-revisar-btn").textContent = "Ver los intentos de la ronda";
        document.getElementById("practice-revisar-msg").textContent = "";
    }
}

// Los intentos de cada alumno, del primero al último: [{nombre, intentos: [{intento, status, moves, ultimo}]}].
function armarIntentosPorAlumno(juegos, guardados) {
    const porJuego = PracticaIntentos.juntar(juegos, guardados);
    const lista = juegos.map((g) => {
        const p = g.profiles || {};
        return { nombre: p.full_name || p.email || "Alumno", intentos: porJuego.get(g.id) };
    });
    lista.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    return lista;
}

async function cargarRevisarIntentos() {
    const ronda = latestPracticeSession;
    const lista = document.getElementById("practice-revisar-lista");
    const msg = document.getElementById("practice-revisar-msg");
    if (!ronda) return;
    msg.textContent = "Buscando los intentos…";
    const [juegos, guardados] = await Promise.all([
        sb.from("practice_games").select("id, student_id, attempts, status, moves, profiles(full_name, email)").eq("session_id", ronda.id),
        sb.from("practice_intentos").select("game_id, intento, status, moves").eq("session_id", ronda.id).order("intento").range(0, 999),
    ]);
    if (revisarDeRonda !== ronda.id) return; // cambió la ronda mientras se pedía
    const error = juegos.error || guardados.error;
    if (error) { console.error(error); msg.textContent = "No se pudieron traer los intentos: " + error.message; return; }
    const alumnos = armarIntentosPorAlumno(juegos.data || [], guardados.data || []);
    lista.replaceChildren();
    if (!alumnos.length) { msg.textContent = "Nadie jugó todavía en esta ronda."; return; }
    msg.textContent = "";
    for (const a of alumnos) {
        const bloque = document.createElement("div");
        const titulo = document.createElement("p");
        titulo.className = "font-semibold text-brand-700 dark:text-brand-200 break-words";
        titulo.textContent = a.nombre;
        const ul = document.createElement("ul");
        ul.className = "mt-1 space-y-2";
        for (const i of a.intentos) {
            ul.appendChild(filaDeIntento(i, a.nombre, ronda.fen, () => i.moves,
                () => document.getElementById("practica-mostrar-con-nombre").checked));
        }
        bloque.append(titulo, ul);
        lista.appendChild(bloque);
    }
}

// Un intento: cómo terminó, sus jugadas escritas y numeradas (para leer dónde se
// equivocó sin tener que mostrarlo) y «📺 Mostrar», que lo pasa al tablero de la
// clase para revisarlo jugada a jugada. La usan «Revisar los intentos» y la
// ventana de la partida de un alumno. `jugadasDe` se lee al hacer clic: el
// intento en curso sigue creciendo mientras la lista está abierta.
function filaDeIntento(i, nombre, fen, jugadasDe, conNombre, antesDeMostrar) {
    const li = document.createElement("li");
    const fila = document.createElement("div");
    fila.className = "flex items-center justify-between gap-2";
    const texto = document.createElement("span");
    texto.className = "text-brand-600 dark:text-brand-300 min-w-0";
    const jugadas = document.createElement("p");
    jugadas.className = "mt-0.5 font-mono text-brand-700 dark:text-brand-200 break-words";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "shrink-0 font-semibold px-2 py-1 rounded-lg bg-accent-500 hover:bg-accent-600 text-brand-900 transition-colors";
    btn.textContent = "📺 Mostrar";
    btn.setAttribute("aria-label", "Mostrar a la clase el intento " + i.intento + " de " + nombre);
    btn.addEventListener("click", () => {
        const lista = jugadasDe();
        if (!lista.length) return;
        if (antesDeMostrar) antesDeMostrar();
        mostrarJugadasALaClase(fen, lista, nombre, conNombre(), { de: "la práctica", que: "el intento " + i.intento, enPartida: true });
    });
    fila.append(texto, btn);
    li.append(fila, jugadas);
    // Para poner al día el intento en curso sin volver a armar la lista (y sin
    // que se le pierda el foco a quien está sobre un botón).
    li.ponerAlDia = (status, moves) => {
        const n = moves.length;
        texto.textContent = "Intento " + i.intento + " · " + practiceStatusLabel(status)
            + " · " + (n === 1 ? "1 jugada" : n + " jugadas") + (i.ultimo && status === "playing" ? " (en curso)" : "");
        jugadas.textContent = n ? ClaseAdaptada.numerarJugadas(moves, 0, fen) : "Todavía sin jugadas.";
        btn.hidden = !n;
    };
    li.ponerAlDia(i.status, i.moves);
    return li;
}

// ---------- Tarjeta del alumno: partida real contra el motor (overlay sobre el tablero) ----------
// Al arrancar una ronda, el profesor primero cierra la anterior (UPDATE) y luego crea
// la nueva (INSERT): son dos cambios en practice_sessions, así que a veces le llegan al
// alumno casi juntos y renderStudentPracticeCard() se dispara dos veces casi a la vez.
// Esta cola evita que ambas corran en paralelo (la segunda espera a que la primera
// termine, y para entonces ya encuentra la fila creada por la primera).
let practiceCardRenderBusy = Promise.resolve();
function renderStudentPracticeCard() {
    const run = practiceCardRenderBusy.then(renderStudentPracticeCardNow, renderStudentPracticeCardNow);
    practiceCardRenderBusy = run.catch(() => {});
    return run;
}

// De qué ronda ya se abrió el overlay: el foco se lleva a la práctica solo la
// primera vez que aparece, no en cada repintado (le robaría el foco al recuadro).
let practiceCardAbiertaPara = null;
async function renderStudentPracticeCardNow() {
    const card = document.getElementById("practice-card");
    const reopenBtn = document.getElementById("practice-reopen-btn");
    if (!latestPracticeSession || latestPracticeSession.ended_at) {
        card.classList.add("hidden");
        reopenBtn.classList.add("hidden");
        practiceCardDismissedFor = null;
        myPracticeGame = null;
        pintarAyudaAlumno();
        pintarPedidoAlumno();
        return;
    }
    // El alumno cerró este mismo overlay con la ✖: la ronda sigue activa (la partida
    // contra el motor continúa por debajo, ver más abajo), solo se deja de imponer el
    // overlay encima de lo que esté mirando — el botón flotante lo deja volver cuando
    // quiera.
    const dismissed = practiceCardDismissedFor === latestPracticeSession.id;
    card.classList.toggle("hidden", dismissed);
    reopenBtn.classList.toggle("hidden", !dismissed);
    document.getElementById("practice-card-level").textContent = practiceLevelLabel(latestPracticeSession.level);
    if (typeof PracticeEngine !== "undefined") PracticeEngine.preload();

    // ¿Ya tengo una partida en esta ronda? (por ejemplo, si recargué la página a mitad,
    // o si ya la creó una llamada anterior a esta misma función).
    const { data: existing, error } = await sb.from("practice_games").select("*")
        .eq("session_id", latestPracticeSession.id).eq("student_id", profile.id).maybeSingle();
    if (error) { console.error(error); return; }

    if (existing) {
        myPracticeGame = existing;
    } else {
        const studentColor = latestPracticeSession.fen.split(" ")[1] === "b" ? "b" : "w";
        const { data: created, error: insertError } = await sb.from("practice_games").insert({
            session_id: latestPracticeSession.id, student_id: profile.id, student_color: studentColor,
            fen: latestPracticeSession.fen, moves: [],
        }).select().single();
        if (insertError) {
            // La cola de arriba ya cubre el caso normal, pero por si acaso llegó otro
            // evento fuera de esa cola (o de otra pestaña): en vez de fallar, se
            // vuelve a pedir la fila — si el error fue justamente "ya existe", ahí está.
            const { data: retryExisting } = await sb.from("practice_games").select("*")
                .eq("session_id", latestPracticeSession.id).eq("student_id", profile.id).maybeSingle();
            if (!retryExisting) { console.error(insertError); return; }
            myPracticeGame = retryExisting;
        } else {
            myPracticeGame = created;
        }
    }

    document.getElementById("practice-card-color").textContent = myPracticeGame.student_color === "w" ? "blancas" : "negras";

    if (!practiceBoard) {
        practiceBoard = new ClasesBoard(document.getElementById("practice-board"), {
            interactive: false,
            allowArrows: false,
            externalCoords: true,
            onMove: (fen, san, moves) => onPracticeStudentMove(fen, moves),
        });
        practicaAcc = window.ClaseAdaptada ? ClaseAdaptada.montar(document.getElementById("practice-cmd"), () => practiceBoard, {
            etiqueta: "Escribe tu jugada, o una pregunta sobre la posición",
            // «otra vez» / «reintentar», escrito: lo que hace el botón «↻ Reintentar».
            contestar: (texto) => {
                const btn = document.getElementById("practice-retry-btn");
                const pedido = CuadroComandos.normalizar(texto).replace(/[.!¡¿?]+/g, "").trim();
                const esReintentar = /^(reintentar|otra vez|jugar de nuevo|de nuevo|empezar de nuevo|volver a empezar)$/.test(pedido);
                if (esReintentar && myPracticeGame && myPracticeGame.status !== "playing" && practiceIntentosQuedan() === 0) {
                    return { texto: practiceIntentosTexto() + " No quedan intentos." };
                }
                if (!btn || btn.classList.contains("hidden") || !esReintentar) return null;
                btn.click();
                return { texto: "Empezaste la partida de nuevo." };
            },
            porQueNoPuedes: () => !myPracticeGame || myPracticeGame.status !== "playing"
                ? (practiceIntentosQuedan() === 0
                    ? "Esta partida ya terminó. " + practiceIntentosTexto()
                    : "Esta partida ya terminó. Escribe «reintentar» para empezarla de nuevo.")
                : "El motor está pensando su jugada: espera un momento.",
        }) : null;
    }
    const practicaRecienAbierta = practiceCardAbiertaPara !== latestPracticeSession.id && !dismissed;
    if (!dismissed) practiceCardAbiertaPara = latestPracticeSession.id;
    practiceBoard.setFlipped(myPracticeGame.student_color === "b");
    practiceBoard.loadMoves(myPracticeGame.moves || [], latestPracticeSession.fen);
    pintarAyudaAlumno();
    pintarPedidoAlumno();
    if (practicaAcc) practicaAcc.actualizar();
    if (practicaRecienAbierta) enfocarCuandoSeVea(document.getElementById("practice-titulo"));
    updatePracticeCardInteractivity();
    evaluarPosicionDeSalida();
    // Recuperación automática: si al entrar (o recargar la página a mitad de una
    // partida) resulta que le toca mover al motor y no al alumno, es que se había
    // quedado esperando una respuesta que nunca llegó — se la vuelve a pedir sin
    // que el alumno tenga que hacer nada.
    requestEngineReply(myPracticeGame.id, myPracticeGame.attempts || 1);
}

function updatePracticeCardInteractivity() {
    const statusEl = document.getElementById("practice-card-status");
    const resignBtn = document.getElementById("practice-resign-btn");
    const retryBtn = document.getElementById("practice-retry-btn");
    const retryEngineBtn = document.getElementById("practice-retry-engine-btn");
    const intentosEl = document.getElementById("practice-intentos-alumno");
    if (intentosEl) intentosEl.textContent = practiceIntentosTexto();
    pintarAvisoVentaja();
    if (!myPracticeGame || myPracticeGame.status !== "playing") {
        if (practiceBoard) practiceBoard.setInteractive(false);
        statusEl.textContent = myPracticeGame
            ? practiceJugadaDelMotorDicha() + practiceStatusLabel(myPracticeGame.status) : "";
        resignBtn.classList.add("hidden");
        retryEngineBtn.classList.add("hidden");
        retryBtn.classList.toggle("hidden", !myPracticeGame || practiceIntentosQuedan() === 0);
        return;
    }
    resignBtn.classList.remove("hidden");
    retryBtn.classList.add("hidden");
    const myTurn = practiceBoard.game.turn() === myPracticeGame.student_color;
    practiceBoard.setInteractive(myTurn && !practiceEngineBusy);
    // Si la última consulta al motor no devolvió jugada (ver requestEngineReply), se
    // ofrece un botón para pedirla de nuevo sin tener que reiniciar toda la partida.
    const stuck = practiceEngineLastFailed && !myTurn && !practiceEngineBusy;
    retryEngineBtn.classList.toggle("hidden", !stuck);
    statusEl.textContent = practiceEngineBusy
        ? "El motor está pensando…"
        : (myTurn ? practiceJugadaDelMotorDicha() + "Es tu turno." : (stuck ? "El motor no respondió — toca \"Pedir jugada del motor\" para intentarlo de nuevo." : "Esperando la jugada del motor…"));
}

/* «El motor jugó e5. »: la jugada del motor va DENTRO del aviso de turno
   (o del resultado, si con ella terminó la partida), no en un aviso
   aparte. Antes se decía en el recuadro y medio segundo después —cuando
   terminaba de guardarse en la base— «Es tu turno.» llegaba a esta otra
   región: el lector de pantalla cortaba la jugada para decir solo eso, y
   la voz del navegador (baja visión), con cuatro avisos en fila, vaciaba
   la fila y decía solo el último. Ni quien no ve ni quien ve poco se
   enteraba de qué había jugado el motor. Un solo aviso, el último, no se
   pisa con nada (lo revisa verificar-clase-voz-motor.js).
   La jugada es del motor si ahora le toca al alumno; "" si no la hay. */
function practiceJugadaDelMotorDicha() {
    if (!practiceBoard || !myPracticeGame) return "";
    const hechas = practiceBoard.game.history();
    if (!hechas.length || practiceBoard.game.turn() !== myPracticeGame.student_color) return "";
    const ultima = hechas[hechas.length - 1];
    return "El motor jugó " + (window.ComandosTablero ? ComandosTablero.jugadaParaMostrar(ultima) : ultima) + ". ";
}

async function savePracticeGameRow(patch) {
    if (!myPracticeGame) return null;
    const { error } = await sb.from("practice_games").update(patch).eq("id", myPracticeGame.id);
    if (error) { console.error(error); return error; }
    myPracticeGame = Object.assign({}, myPracticeGame, patch);
    return null;
}

// gameIdAtMove/attemptsAtMove: por si mientras el motor pensaba el alumno se rindió o
// reintentó la ronda (misma fila de practice_games, mismo id — el reintento no crea
// una fila nueva, solo la resetea — así que comparar solo el id no alcanza para
// detectar un reintento de por medio; attempts sí cambia con cada reintento).
async function updatePracticeGameEval(fen, gameIdAtMove, attemptsAtMove) {
    if (typeof PracticeEngine === "undefined" || !myPracticeGame) return;
    const turnAtEval = fen.split(" ")[1];
    const score = await PracticeEngine.evaluate(fen);
    if (!score || !myPracticeGame) return;
    if (myPracticeGame.id !== gameIdAtMove || myPracticeGame.attempts !== attemptsAtMove) return;
    const cp = scoreToWhiteCp(score, turnAtEval);
    await savePracticeGameRow({ eval_cp: cp });
    // La mayor ventaja del intento la lleva la base (ventaja_max_cp); esta copia
    // solo sirve para avisarle al alumno sin volver a pedir la fila.
    const mia = myPracticeGame.student_color === "b" ? -cp : cp;
    myPracticeGame.ventaja_max_cp = Math.max(myPracticeGame.ventaja_max_cp == null ? -Infinity : myPracticeGame.ventaja_max_cp, mia);
    pintarAvisoVentaja();
}

/* La posición de salida también se evalúa: si el ejercicio arranca con más de 3
   de ventaja y la primera jugada la tira, la ventaja ya estaba. Solo al empezar
   un intento (sin jugadas y sin evaluación todavía). */
function evaluarPosicionDeSalida() {
    if (!myPracticeGame || !latestPracticeSession || myPracticeGame.status !== "playing") return;
    if ((myPracticeGame.moves || []).length || myPracticeGame.eval_cp != null) return;
    updatePracticeGameEval(latestPracticeSession.fen, myPracticeGame.id, myPracticeGame.attempts || 1);
}

/* Perder una ventaja de más de 3 (sin ganar) resta 350 puntos de la clase,
   una vez por ejercicio: lo cuenta la base (ventajas_perdidas). Se le dice
   al alumno mientras la tiene, para que la cuide, y si la perdió. */
function pintarAvisoVentaja() {
    const el = document.getElementById("practice-ventaja-aviso");
    if (!el) return;
    const g = myPracticeGame;
    const tuvo = !!(g && g.ventaja_max_cp != null && g.ventaja_max_cp > 300);
    el.textContent = !tuvo ? ""
        : g.status === "playing" ? "Llegaste a tener más de 3 de ventaja: si no ganas, se te restan 350 puntos de la clase."
        : g.status === "checkmate_win" ? ""
        : "Tenías más de 3 de ventaja y no ganaste: se te restan 350 puntos de la clase (una vez por ejercicio).";
    el.hidden = !el.textContent;
}

// true si la última consulta al motor se quedó sin jugada (timeout interno de
// practice-engine.js, worker que no contestó, etc.) — ver requestEngineReply().
// Antes, si esto pasaba una sola vez, el alumno se quedaba viendo "Esperando la
// jugada del motor…" para siempre, sin ninguna forma de salir de ahí más que
// rendirse o reiniciar toda la partida.
let practiceEngineLastFailed = false;

// Le pide al motor la respuesta a la posición actual y la aplica. Con plazo y con
// jugada de respaldo (PracticeEngine.responder): el motor corre en un Worker de
// este mismo navegador y un tropiezo no puede dejar al alumno esperando para
// siempre. El botón para reintentar (ver updatePracticeCardInteractivity) queda
// solo para lo que ni el respaldo arregla. Se llama tanto justo después de la jugada
// del alumno como al recargar la página a mitad de una espera (ver
// renderStudentPracticeCardNow) — por eso vuelve a leer el turno actual en vez de
// asumir que ya le toca al motor.
async function requestEngineReply(gameIdAtMove, attemptsAtMove) {
    if (practiceEngineBusy) return; // ya hay una consulta en curso, no duplicarla
    if (!myPracticeGame || myPracticeGame.id !== gameIdAtMove || myPracticeGame.attempts !== attemptsAtMove || myPracticeGame.status !== "playing") return;
    if (practiceBoard.game.turn() === myPracticeGame.student_color) return; // ya le toca al alumno

    practiceEngineBusy = true;
    practiceEngineLastFailed = false;
    updatePracticeCardInteractivity();
    const levelAtRequest = latestPracticeSession ? latestPracticeSession.level : "1500";
    const sigueSiendoLaMisma = () => myPracticeGame && myPracticeGame.id === gameIdAtMove
        && myPracticeGame.attempts === attemptsAtMove && myPracticeGame.status === "playing";
    // Siempre trae una jugada legal y con plazo: si el motor no contesta a
    // tiempo, juega la de respaldo (ver PracticeEngine.responder). El bot
    // nunca se queda pegado.
    let uci = null;
    const fen = practiceBoard.game.fen();
    try {
        uci = typeof PracticeEngine !== "undefined" ? (await PracticeEngine.responder(fen, levelAtRequest)).uci : null;
    } catch (e) { uci = null; }
    // Mientras el motor pensaba pudo cerrarse esta ronda, el profesor pudo lanzar
    // una nueva, o el propio alumno pudo rendirse o reintentar esta misma partida:
    // en cualquiera de esos casos, no seguir con datos ya viejos.
    if (!sigueSiendoLaMisma()) {
        /* La ronda nueva se pintó con el motor ocupado —el tablero
           quieto y «el motor está pensando»— y su propio pedido
           salió de inmediato por ese mismo `busy`. Sin repintar y
           sin volver a pedir, al alumno le tocaría mover en un
           tablero que no responde nunca. */
        practiceEngineBusy = false;
        updatePracticeCardInteractivity();
        if (myPracticeGame && myPracticeGame.status === "playing") {
            requestEngineReply(myPracticeGame.id, myPracticeGame.attempts);
        }
        return;
    }
    const aplicar = (u) => (u ? practiceBoard.game.move({
        from: u.slice(0, 2), to: u.slice(2, 4),
        promotion: u.length > 4 ? u.slice(4, 5) : "q",
    }) : null);
    let move = aplicar(uci);
    // El tablero pudo cambiar mientras pensaba (un eco de Realtime que lo
    // volvió a cargar): una jugada que ya no es legal tampoco deja pegado
    // al bot, juega la de respaldo de la posición que hay.
    if (!move && practiceBoard.game.turn() !== myPracticeGame.student_color && typeof PracticeEngine !== "undefined") {
        move = aplicar(PracticeEngine.jugadaDeRespaldo(practiceBoard.game.fen()));
    }

    if (move) {
        practiceBoard.render();
        pintarAyudaAlumno();
        // La jugada se anuncia en el aviso de turno (practiceJugadaDelMotorDicha),
        // cuando termina de guardarse: dicha acá también, ese aviso la pisaba.
        if (practicaAcc) practicaAcc.actualizar();
        const newFen = practiceBoard.game.fen();
        const newMoves = practiceBoard.game.history();
        const newStatus = practiceResultForStudent(practiceBoard.game, myPracticeGame.student_color);
        /* `busy` sigue en true hasta que la jugada quedó guardada: el reloj
           del alumno (tickRelojPractica) no corre mientras el motor piensa
           NI mientras se guarda su jugada, porque el tablero todavía no le
           deja mover. Arranca cuando de verdad le toca pensar a él. */
        await savePracticeGameRow({ fen: newFen, moves: newMoves, status: newStatus });
        updatePracticeGameEval(newFen, gameIdAtMove, attemptsAtMove);
    } else {
        practiceEngineLastFailed = true;
    }
    practiceEngineBusy = false;
    updatePracticeCardInteractivity();
}

async function onPracticeStudentMove(fen, moves) {
    if (!myPracticeGame) return;
    pintarAyudaAlumno();
    if (practicaAcc) practicaAcc.actualizar();
    const gameIdAtMove = myPracticeGame.id;
    const attemptsAtMove = myPracticeGame.attempts || 1;
    practiceBoard.setInteractive(false);
    const status = practiceResultForStudent(practiceBoard.game, myPracticeGame.student_color);
    const reloj = relojDespuesDeMover();
    await savePracticeGameRow(Object.assign({ fen, moves, status }, reloj === null ? {} : { reloj_ms: reloj }));
    if (status !== "playing") { updatePracticeGameEval(fen, gameIdAtMove, attemptsAtMove); updatePracticeCardInteractivity(); return; }
    // Primero se pide la jugada del motor y DESPUÉS la evaluación para el
    // profe: el motor atiende de a una (SharedEngine.runTask), y así la
    // respuesta del bot no espera detrás de la evaluación.
    const respuesta = requestEngineReply(gameIdAtMove, attemptsAtMove);
    updatePracticeGameEval(fen, gameIdAtMove, attemptsAtMove); // en segundo plano
    await respuesta;
}

// El alumno se rinde a mitad de partida (incluso mientras el motor está "pensando" su
// respuesta: el guard de arriba en onPracticeStudentMove evita que esa jugada, ya
// obsoleta, se aplique después). No cuenta como un intento nuevo — solo termina el
// actual, para eso está "Reintentar".
async function resignPracticeGame() {
    if (!myPracticeGame || myPracticeGame.status !== "playing") return;
    if (practiceBoard) practiceBoard.setInteractive(false);
    await savePracticeGameRow({ status: "resigned" });
    updatePracticeCardInteractivity();
}

// Reinicia la MISMA ronda desde la posición con la que arrancó (no crea una fila
// nueva: reutiliza la fila de practice_games, así el profesor sigue viendo un solo
// tablero por alumno) y suma un intento — el profesor ve ese número en su grilla.
async function retryPracticeGame() {
    if (!myPracticeGame || !latestPracticeSession || latestPracticeSession.ended_at) return;
    if (practiceIntentosQuedan() === 0) { updatePracticeCardInteractivity(); return; }
    const error = await savePracticeGameRow({
        fen: latestPracticeSession.fen, moves: [], status: "playing",
        eval_cp: null, attempts: (myPracticeGame.attempts || 1) + 1, reloj_ms: null,
    });
    // La base no lo dejó (se acabaron los intentos o la ronda ya cerró): se dice
    // lo que contestó, y la partida queda como estaba.
    if (error) {
        document.getElementById("practice-card-status").textContent = error.message || "No se pudo reintentar.";
        document.getElementById("practice-retry-btn").classList.toggle("hidden", /intentos/.test(error.message || ""));
        return;
    }
    // La base borra la ayuda al reintentar: era de la partida anterior.
    myPracticeGame = Object.assign({}, myPracticeGame, { ayuda: null, pide_ayuda_at: null, respuesta: null, ventaja_max_cp: null });
    practiceBoard.loadMoves([], latestPracticeSession.fen);
    pintarAyudaAlumno();
    pintarPedidoAlumno();
    updatePracticeCardInteractivity();
    evaluarPosicionDeSalida();
}

// ---------- La ayuda del profe, en la tarjeta del alumno ----------
// Las flechas se pintan SOLO en la posición para la que se dieron: después de la
// siguiente jugada señalarían otra cosa. La pista sigue a la vista. Todo va
// también en palabras: el color de una flecha no dice nada solo.
// ---------- Pedir ayuda desde la partida ----------
// El pedido vive en su fila (pide_ayuda_at): lo ve su profe y quien observa, y
// se apaga solo cuando alguien le manda una ayuda. La hora la pone la base.
let pedidoPintado = null;
function pintarPedidoAlumno() {
    const boton = document.getElementById("practica-pedir-ayuda");
    if (!boton || isTeacher || esObservador) return;
    const pide = !!(myPracticeGame && myPracticeGame.pide_ayuda_at);
    boton.setAttribute("aria-pressed", pide ? "true" : "false");
    boton.textContent = pide ? "✋ Pediste ayuda · Cancelar" : "🙋 Pedir ayuda";
    if (pedidoPintado === pide) return;   // la región viva no se reescribe igual
    const antes = pedidoPintado;
    pedidoPintado = pide;
    document.getElementById("practica-pedido").textContent = pide
        ? "Le avisamos a tu profe que necesitas ayuda. Sigue jugando si quieres: te va a llegar aquí."
        : antes ? "Tu pedido de ayuda ya no está activo." : "";
}

let ayudaPintada = null; // lo último escrito en la región viva, para no repetirlo
// ---------- Contestarle a quien lo ayudó ----------
// Solo con una ayuda a la vista (la base tampoco guarda una respuesta sin ella).
// Vive en su fila: la lee quien la mandó, sea su profe o alguien que observa.
function pintarContestar() {
    const form = document.getElementById("practica-contestar");
    if (!form || isTeacher || esObservador) return;
    const ayuda = myPracticeGame ? PracticaAyuda.limpiar(myPracticeGame.ayuda) : null;
    form.hidden = !ayuda;
    const resp = ayuda && myPracticeGame.respuesta;
    const txt = resp ? "Le contestaste: «" + resp + "»." : "";
    const estado = document.getElementById("practica-contestado");
    if (estado.textContent !== txt) estado.textContent = txt;   // la región viva no se repite
}

/* Lo que sesion.js hacía suelto en este punto, tal cual y en el mismo orden:
   sesion.js llama a conectarRespuestaDeAyuda() en ese mismo lugar. */
function conectarRespuestaDeAyuda() {
    if (formContestar) formContestar.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!myPracticeGame) return;
        const campo = document.getElementById("practica-contestar-texto");
        const texto = campo.value.trim().slice(0, 280);
        if (!texto) { document.getElementById("practica-contestado").textContent = "Escribe tu respuesta antes de mandarla."; campo.focus(); return; }
        await savePracticeGameRow({ respuesta: texto });
        campo.value = "";
        pintarContestar();
    });

    document.getElementById("practice-resign-btn").addEventListener("click", resignPracticeGame);
    document.getElementById("practice-retry-btn").addEventListener("click", retryPracticeGame);
    document.getElementById("practice-retry-engine-btn").addEventListener("click", () => {
        if (!myPracticeGame) return;
        requestEngineReply(myPracticeGame.id, myPracticeGame.attempts || 1);
    });

    document.getElementById("practice-close-btn").addEventListener("click", () => {
        if (!latestPracticeSession) return;
        practiceCardDismissedFor = latestPracticeSession.id;
        renderStudentPracticeCard();
    });
    document.getElementById("practice-reopen-btn").addEventListener("click", () => {
        practiceCardDismissedFor = null;
        practiceCardAbiertaPara = null;   // que el foco vuelva a la práctica al reabrirla
        renderStudentPracticeCard();
    });
}

function pintarAyudaAlumno() {
    pintarContestar();
    const caja = document.getElementById("practica-ayuda");
    if (!caja || isTeacher) return;
    const ayuda = myPracticeGame ? PracticaAyuda.limpiar(myPracticeGame.ayuda) : null;
    const jugadas = practiceBoard ? practiceBoard.game.history().length : 0;
    const vigente = PracticaAyuda.vale(ayuda, jugadas);
    if (practiceBoard) practiceBoard.setMarks(vigente ? ayuda.flechas : [], vigente ? ayuda.circulos : []);
    const clave = ayuda ? JSON.stringify(ayuda) + ":" + vigente : "";
    if (clave === ayudaPintada) return; // reescribir la región viva la volvería a leer
    ayudaPintada = clave;
    if (!ayuda) { caja.replaceChildren(); return; }
    const marco = document.createElement("div");
    marco.className = "mt-3 rounded-lg border-2 border-accent-500 p-3 text-sm text-brand-800 dark:text-white";
    const titulo = document.createElement("p");
    titulo.className = "font-semibold";
    const ico = document.createElement("span");
    ico.setAttribute("aria-hidden", "true");
    ico.textContent = "💡 ";
    // La base pone quién la dio: puede ser su profe o alguien de supervisión.
    const quien = ayuda.de && ayuda.de !== boardOwnerId && ayuda.nombre ? ayuda.nombre : "tu profe";
    titulo.append(ico, ayuda.para_todos
        ? "Pista de " + quien + " para toda la clase"
        : "Ayuda de " + quien);
    marco.appendChild(titulo);
    if (ayuda.texto) {
        const t = document.createElement("p");
        t.className = "mt-1";
        t.textContent = ayuda.texto;
        marco.appendChild(t);
    }
    const marcas = PracticaAyuda.enPalabras(ayuda);
    if (marcas) {
        const m = document.createElement("p");
        m.className = "mt-1 text-xs text-brand-600 dark:text-brand-300";
        m.textContent = vigente
            ? "En tu tablero: " + marcas + "."
            : "Te había marcado " + marcas + ", pero era para la posición de antes de tu jugada: ya no se muestran.";
        marco.appendChild(m);
    }
    caja.replaceChildren(marco);
}

/*! rev bfb5bbb0d2d82f9f */
