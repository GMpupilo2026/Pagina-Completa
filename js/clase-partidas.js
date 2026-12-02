/* El código de sesion.html.

   La clase en vivo: las partidas entre alumnos, DENTRO de la clase.
   «Emparejar a los alumnos conectados» (js/clase-practica.js) arma una
   partida de game_rooms por pareja. Antes, el aviso de pareo
   (js/juego-aviso.js) se llevaba a cada alumno a estandar.html y salía de la
   clase; el profe veía una lista y abría cada partida en otra pestaña.

   - El alumno juega en una ventana encima de la clase (#partida-ventana),
     como los entrenamientos: estandar.html en un marco, en su modo «en
     clase» (?en-clase=1, js/main.js). Es la MISMA partida de siempre: el
     reloj que lleva la base, el tablero accesible, la voz y el «listo». No
     se copió el juego a la clase.
   - El profe ve todas las partidas a la vez (#partidas-todas): un tablero
     chico por partida, con los nombres, los relojes y cómo va, al día por el
     mismo canal de la lista.
   - Y decide cuándo se termina: «Terminar la práctica de partidas» deja
     terminadas sin ganador las que siguen en juego (como «Terminar» de
     js/competir.js), y a cada alumno se le cierra la ventana y vuelve a la
     clase.

   Es un script clásico que sesion.html carga ANTES de sesion.js, y SOLO
   DECLARA (ver «sesion.js en partes» en docs/decisiones/clase-en-vivo.md):
   usa lo de sesion.js (sb, profile, isTeacher, currentOpenSessionId…) solo
   dentro de funciones. Ver «Las partidas entre alumnos, dentro de la clase»
   en docs/decisiones/clase-en-vivo.md. */

/* El aviso de pareo no se lleva a nadie fuera de la clase: una partida ligada
   a una clase (class_session_id) la abre esta página en su ventana. El aviso
   corre en todas las páginas, y solo en esta existe este gancho. */
window.PartidaEnLaClase = {
    laLleva: (row, tabla) => tabla === "game_rooms" && !!(row && row.class_session_id),
};

const ahoraDelServidor = () => (window.RelojServidor ? RelojServidor.ahora() : Date.now());

// ---------- El profe: todas las partidas a la vez ----------
let partidasDeLaClase = [];      // las filas que trajo cargarPartidasDeLaClase
let nombreEnPartidas = (id) => "Alumno";
const tablerosDePartidas = new Map(); // id de la partida → { el, board, … }
let partidasTodasFocoAntes = null;
let relojDeLasPartidas = null;

function hayPartidasEnJuego() {
    return partidasDeLaClase.some((r) => r.status === "playing" && !r.result);
}

/* Lo llama cargarPartidasDeLaClase con lo que trajo: los botones dicen si hay
   algo que mirar o que terminar, y la ventana (si está abierta) se pone al día. */
function guardarPartidasDeLaClase(filas, nombre) {
    partidasDeLaClase = filas || [];
    nombreEnPartidas = nombre;
    const enJuego = partidasDeLaClase.filter((r) => r.status === "playing" && !r.result).length;
    const ver = document.getElementById("partidas-ver-todas-btn");
    const terminar = document.getElementById("partidas-terminar-btn");
    if (ver) {
        ver.hidden = !partidasDeLaClase.length;
        ver.textContent = "👀 Ver todas las partidas (" + partidasDeLaClase.length + ")";
    }
    [terminar, document.getElementById("partidas-todas-terminar")].forEach((b) => {
        if (!b) return;
        b.hidden = !enJuego;
        b.textContent = "⏹ Terminar la práctica de partidas" + (enJuego ? " (" + enJuego + " en juego)" : "");
    });
    pintarTodasLasPartidas();
}

function abrirTodasLasPartidas() {
    const v = document.getElementById("partidas-todas");
    if (!v) return;
    if (v.classList.contains("hidden")) partidasTodasFocoAntes = document.activeElement;
    v.classList.remove("hidden");
    document.getElementById("partidas-ver-todas-btn").setAttribute("aria-expanded", "true");
    pintarTodasLasPartidas();
    if (!relojDeLasPartidas) relojDeLasPartidas = setInterval(pintarRelojesDeLasPartidas, 1000);
    enfocarCuandoSeVea(document.getElementById("partidas-todas-titulo"));
}

function cerrarTodasLasPartidas() {
    const v = document.getElementById("partidas-todas");
    if (!v || v.classList.contains("hidden")) return;
    v.classList.add("hidden");
    document.getElementById("partidas-ver-todas-btn").setAttribute("aria-expanded", "false");
    clearInterval(relojDeLasPartidas);
    relojDeLasPartidas = null;
    const volver = partidasTodasFocoAntes && partidasTodasFocoAntes.checkVisibility && partidasTodasFocoAntes.checkVisibility()
        ? partidasTodasFocoAntes : document.getElementById("partidas-ver-todas-btn");
    if (volver && volver.focus) volver.focus();
}

// Un tablero chico por partida: blancas abajo, y arriba y abajo quién juega
// con cada color y su reloj. El color nunca va solo: va escrito.
function pintarTodasLasPartidas() {
    const v = document.getElementById("partidas-todas");
    const grilla = document.getElementById("partidas-todas-grilla");
    if (!v || !grilla || v.classList.contains("hidden")) return;
    const vivas = new Set(partidasDeLaClase.map((r) => r.id));
    for (const [id, t] of tablerosDePartidas) {
        if (!vivas.has(id)) { t.el.remove(); tablerosDePartidas.delete(id); }
    }
    document.getElementById("partidas-todas-vacio").hidden = partidasDeLaClase.length > 0;
    partidasDeLaClase.forEach((r) => {
        let t = tablerosDePartidas.get(r.id);
        if (!t) {
            const li = document.createElement("li");
            li.className = "bg-white dark:bg-brand-900 rounded-xl shadow-md p-3 border border-brand-100 dark:border-brand-800";
            li.innerHTML =
                '<p class="partida-negras flex items-baseline justify-between gap-2 text-xs font-semibold text-brand-700 dark:text-brand-200 mb-1"><span class="partida-nombre truncate min-w-0"></span><span class="partida-reloj font-mono shrink-0" role="timer"></span></p>' +
                '<div class="partida-tablero grid grid-cols-8 grid-rows-[repeat(8,minmax(0,1fr))] w-full aspect-square rounded-lg overflow-hidden shadow border-2 border-brand-700 select-none"></div>' +
                '<p class="partida-blancas flex items-baseline justify-between gap-2 text-xs font-semibold text-brand-700 dark:text-brand-200 mt-1"><span class="partida-nombre truncate min-w-0"></span><span class="partida-reloj font-mono shrink-0" role="timer"></span></p>' +
                '<p class="partida-estado text-[11px] text-brand-600 dark:text-brand-300 mt-1"></p>' +
                '<a class="partida-mirar mt-2 block text-center text-xs font-semibold px-2 py-1.5 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-700 dark:text-brand-200 transition-colors" target="_blank" rel="noopener">Mirar en grande</a>';
            grilla.appendChild(li);
            t = {
                el: li,
                board: new ClasesBoard(li.querySelector(".partida-tablero"), { interactive: false, allowArrows: false, compact: true }),
                fen: null,
            };
            tablerosDePartidas.set(r.id, t);
        }
        t.row = r;
        const b = nombreEnPartidas(r.white_id), n = nombreEnPartidas(r.black_id);
        t.el.querySelector(".partida-blancas .partida-nombre").textContent = "♔ " + b + " (blancas)";
        t.el.querySelector(".partida-negras .partida-nombre").textContent = "♚ " + n + " (negras)";
        // Sin FEN guardada (no se jugó nada todavía): la posición inicial.
        const fen = r.fen || "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
        if (fen !== t.fen) { t.board.loadFen(fen); t.fen = fen; }
        const turno = (r.fen || "").split(" ")[1];
        const enJuego = r.status === "playing" && !r.result;
        t.el.querySelector(".partida-estado").textContent = PartidasClase.estado(r, nombreEnPartidas)
            + (enJuego && (r.moves || []).length ? " · le toca a " + (turno === "b" ? n : b) : "");
        const mirar = t.el.querySelector(".partida-mirar");
        mirar.href = "estandar.html?room=" + encodeURIComponent(r.id);
        mirar.setAttribute("aria-label", "Mirar en grande la partida de " + b + " y " + n + " (se abre en otra pestaña)");
    });
    pintarRelojesDeLasPartidas();
}

function pintarRelojesDeLasPartidas() {
    const ahora = ahoraDelServidor();
    for (const t of tablerosDePartidas.values()) {
        [["w", ".partida-blancas"], ["b", ".partida-negras"]].forEach(([color, sel]) => {
            const s = PartidasClase.relojDe(t.row, color, ahora);
            const el = t.el.querySelector(sel + " .partida-reloj");
            el.textContent = s === null ? "" : PartidasClase.reloj(s * 1000);
            el.setAttribute("aria-label", s === null ? "" : "Reloj de las " + (color === "w" ? "blancas" : "negras") + ": " + PartidasClase.reloj(s * 1000));
        });
    }
}

/* Termina las que siguen en juego, sin ganador (como «Terminar» de Juegos).
   La política de game_rooms deja cambiarlas al profe de esos alumnos. A cada
   alumno le llega por su canal y se le cierra la ventana. */
async function terminarPracticaDePartidas() {
    const msg = document.getElementById("partidas-msg");
    const enJuego = partidasDeLaClase.filter((r) => r.status === "playing" && !r.result).length;
    if (!currentOpenSessionId || !enJuego) return;
    const ok = await Avisos.confirmar(
        (enJuego === 1 ? "La partida que sigue en juego queda terminada" : "Las " + enJuego + " partidas que siguen en juego quedan terminadas")
        + " sin ganador, y cada alumno vuelve a la clase. Las que ya terminaron se quedan como están.",
        { titulo: "¿Terminar la práctica de partidas?", aceptar: "Terminar las partidas" });
    if (!ok) return;
    const { data, error } = await sb.from("game_rooms")
        .update({ status: "finished", updated_at: new Date().toISOString() })
        .eq("class_session_id", currentOpenSessionId).eq("status", "playing").select("id");
    if (error) { console.error(error); msg.textContent = "No se pudieron terminar las partidas: " + error.message; return; }
    const n = (data || []).length;
    // El botón que tenía el foco se esconde: el foco va al título de la ventana, o al de la tarjeta.
    const titulo = document.getElementById("partidas-todas-titulo");
    if (titulo.checkVisibility && titulo.checkVisibility()) titulo.focus();
    msg.textContent = n === 1 ? "Se terminó 1 partida. Tus alumnos volvieron a la clase."
        : "Se terminaron " + n + " partidas. Tus alumnos volvieron a la clase.";
    cargarPartidasDeLaClase();
}

function conectarTodasLasPartidas() {
    const ver = document.getElementById("partidas-ver-todas-btn");
    if (!ver || ver.dataset.listo) return;
    ver.dataset.listo = "1";
    ver.addEventListener("click", abrirTodasLasPartidas);
    document.getElementById("partidas-todas-cerrar").addEventListener("click", cerrarTodasLasPartidas);
    document.getElementById("partidas-terminar-btn").addEventListener("click", terminarPracticaDePartidas);
    document.getElementById("partidas-todas-terminar").addEventListener("click", terminarPracticaDePartidas);
    /* Escape vuelve a la clase. En el documento y no en la ventana: después de
       «Terminar», el botón se esconde y el foco queda en el body. Si hay un
       aviso abierto encima (Avisos.confirmar), Escape es de él. */
    document.addEventListener("keydown", (ev) => {
        if (ev.key !== "Escape" || document.getElementById("partidas-todas").classList.contains("hidden")) return;
        if (document.querySelector("dialog[open]")) return;
        ev.preventDefault();
        cerrarTodasLasPartidas();
    });
}

// ---------- El alumno: su partida, encima de la clase ----------
let partidaEnLaVentana = null; // la fila de la partida cargada en el marco
let partidaFocoAntes = null;

function abrirVentanaDePartida() {
    const v = document.getElementById("partida-ventana");
    if (!v || !partidaEnLaVentana) return;
    const marco = document.getElementById("partida-ventana-marco");
    const enlace = "estandar.html?room=" + encodeURIComponent(partidaEnLaVentana.id);
    if (marco.dataset.room !== partidaEnLaVentana.id) {
        marco.dataset.room = partidaEnLaVentana.id;
        marco.title = "Tu partida, dentro de la clase";
        marco.src = enlace + "&en-clase=1";
    }
    document.getElementById("partida-ventana-pestana").href = enlace;
    if (v.classList.contains("hidden")) partidaFocoAntes = document.activeElement;
    v.classList.remove("hidden");
    document.getElementById("partida-aviso").hidden = true;
    enfocarCuandoSeVea(document.getElementById("partida-ventana-titulo"));
}

// Cerrarla no la termina: el aviso de debajo del tablero deja volver.
function cerrarVentanaDePartida() {
    const v = document.getElementById("partida-ventana");
    if (!v || v.classList.contains("hidden")) return;
    v.classList.add("hidden");
    pintarAvisoDePartida();
    const volver = document.getElementById("partida-aviso-abrir");
    const destino = volver && volver.checkVisibility && volver.checkVisibility() ? volver : partidaFocoAntes;
    if (destino && destino.focus) destino.focus();
}

function vaciarVentanaDePartida() {
    const v = document.getElementById("partida-ventana");
    const marco = document.getElementById("partida-ventana-marco");
    if (!v || !marco) return;
    const estabaAbierta = !v.classList.contains("hidden");
    v.classList.add("hidden");
    marco.removeAttribute("src");
    delete marco.dataset.room;
    partidaEnLaVentana = null;
    document.getElementById("partida-aviso").hidden = true;
    if (estabaAbierta && partidaFocoAntes && partidaFocoAntes.focus) partidaFocoAntes.focus();
}

function pintarAvisoDePartida() {
    const caja = document.getElementById("partida-aviso");
    if (!caja) return;
    const r = partidaEnLaVentana;
    const abierta = !document.getElementById("partida-ventana").classList.contains("hidden");
    caja.hidden = !r || abierta;
    if (!r) return;
    const termino = r.status !== "playing" || !!r.result;
    document.getElementById("partida-aviso-texto").textContent = termino
        ? "Tu partida terminó." : "Tienes una partida en juego con un compañero.";
    document.getElementById("partida-aviso-abrir").textContent = termino ? "Ver cómo terminó" : "Volver a tu partida";
}

function pintarTituloDePartida() {
    const r = partidaEnLaVentana;
    if (!r) return;
    const termino = r.status !== "playing" || !!r.result;
    textoConEmojiMudo(document.getElementById("partida-ventana-titulo"),
        termino ? "♟️ Tu partida terminó" : "♟️ Tu partida con un compañero");
}

/* Lo que llega de una partida del alumno (al entrar o por su canal). Solo la
   de la clase en que está: una vieja que quedó en juego no se le abre. */
function recibirPartidaDeLaClase(row) {
    if (!row || !row.id || !currentOpenSessionId || row.class_session_id !== currentOpenSessionId) return;
    if (row.white_id !== profile.id && row.black_id !== profile.id) return;
    const enJuego = row.status === "playing" && !row.result;
    const actual = partidaEnLaVentana;
    if (!actual || actual.id !== row.id) {
        // Una nueva en juego se abre sola (una vez); una terminada que no era la
        // de la ventana no abre nada.
        if (!enJuego) return;
        partidaEnLaVentana = row;
        pintarTituloDePartida();
        abrirVentanaDePartida();
        anunciarALaClase("partida", row.id, "Tu profe armó las partidas: juegas con un compañero en una ventana encima de la clase. Para volver a la clase, el botón «Volver a la clase».");
        return;
    }
    const yaTerminada = actual.status !== "playing" || !!actual.result;
    partidaEnLaVentana = Object.assign({}, actual, row);
    if (!enJuego && !yaTerminada) {
        // Terminada sin ganador mientras estaba en juego: la terminó el profe.
        if (!row.result) {
            vaciarVentanaDePartida();
            Avisos.avisar("Tu profe terminó la práctica de partidas. Ya estás de vuelta en la clase.");
            anunciarALaClase("partida-fin", row.id, "Tu profe terminó la práctica de partidas. Ya estás de vuelta en la clase.");
            return;
        }
        // Terminó jugando (mate, tablas, tiempo): se queda a la vista, para ver cómo.
        pintarTituloDePartida();
    }
    pintarAvisoDePartida();
}

// Si entra (o recarga) con la partida ya armada, se le abre igual.
async function revisarPartidaDeLaClase() {
    if (!currentOpenSessionId) return;
    const { data, error } = await sb.from("game_rooms")
        .select("id, class_session_id, white_id, black_id, status, result")
        .eq("class_session_id", currentOpenSessionId).eq("status", "playing")
        .or("white_id.eq." + profile.id + ",black_id.eq." + profile.id)
        .order("created_at", { ascending: false }).limit(5);
    if (error) { console.error(error); return; }
    const mia = (data || []).find((r) => r.white_id === profile.id || r.black_id === profile.id);
    if (mia) recibirPartidaDeLaClase(mia);
}

function conectarPartidaEnLaClase() {
    if (!document.getElementById("partida-ventana")) return;
    document.getElementById("partida-ventana-cerrar").addEventListener("click", cerrarVentanaDePartida);
    document.getElementById("partida-aviso-abrir").addEventListener("click", abrirVentanaDePartida);
    document.getElementById("partida-aviso-cerrar").addEventListener("click", () => { document.getElementById("partida-aviso").hidden = true; });
    // Escape vuelve a la clase, como en las demás ventanas (si el foco no está dentro del marco).
    document.getElementById("partida-ventana").addEventListener("keydown", (ev) => {
        if (ev.key === "Escape") { ev.preventDefault(); cerrarVentanaDePartida(); }
    });
    /* Solo las suyas: un filtro mira una columna, así que van dos (blancas y
       negras), como en js/juego-aviso.js. */
    const llega = (payload) => recibirPartidaDeLaClase(payload.new);
    sb.channel("partida-en-clase:" + profile.id)
        .on("postgres_changes", { event: "*", schema: "public", table: "game_rooms", filter: "white_id=eq." + profile.id }, llega)
        .on("postgres_changes", { event: "*", schema: "public", table: "game_rooms", filter: "black_id=eq." + profile.id }, llega)
        // Al reconectarse se pregunta de nuevo: lo que pasó sin canal no llegó.
        .subscribe((estado) => { if (estado === "SUBSCRIBED") revisarPartidaDeLaClase(); });
}

/*! rev bfb5bbb0d2d82f9f */
