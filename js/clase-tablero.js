/* El código de sesion.html.

   La clase en vivo: el tablero. El historial con sus variantes y comentarios,
   la vista que los alumnos siguen del profe, girar y coordenadas, el color de
   las flechas, navegar entre jugadas, ocultar las piezas, el editor y el modo
   libre, deshacer, y el motor de análisis del profe.
   Salió de js/sesion.js tal cual (ver «sesion.js en partes» en
   docs/decisiones/clase-en-vivo.md). Es un script clásico que sesion.html carga
   ANTES de sesion.js, y SOLO DECLARA: funciones y variables con un valor fijo.
   Lo que sesion.js hacía suelto en medio de estas funciones (enganchar
   botones, arrancar un setInterval) va en las funciones conectar…(), y
   sesion.js las llama en el mismo punto donde estaba ese código: el orden en
   que corre todo es el de antes. Usa lo de sesion.js (board, sb, profile,
   isTeacher, setStatus…) solo dentro de funciones, que corren cuando
   sesion.js ya cargó. */

// ---------- Historial, variantes y sub-variantes ----------
// navegar hacia atrás, explorar líneas alternativas y encadenarlas en sub-variantes,
// todo sin tocar la partida hasta que se pulsa "Jugar desde aquí". Los alumnos ven
// en su tablero lo que el profesor mira (ver transmitirVista).
let variantNodes = [];
// Lo que el profe dijo de cada jugada: {"e4 e5": {nag, texto}}, con el
// camino desde start_fen como clave (ver js/pgn-clase.js).
let comentariosClase = {};

async function loadVariantTree() {
    const { data, error } = await sb.from("variant_nodes").select("*").eq("teacher_id", boardOwnerId).order("created_at");
    if (error) { console.error(error); return; }
    variantNodes = data || [];
    renderMoveList();
}

function subscribeVariants() {
    sb.channel("variant-nodes-changes:" + boardOwnerId)
        .on("postgres_changes", { event: "*", schema: "public", table: "variant_nodes", filter: "teacher_id=eq." + boardOwnerId }, () => loadVariantTree())
        .subscribe();
}

async function clearVariantTree() {
    await sb.from("variant_nodes").delete().eq("teacher_id", boardOwnerId);
}

function topVariantsAtPly(ply) {
    return variantNodes.filter((v) => v.parent_id === null && v.root_ply === ply);
}

function variantChildrenOf(nodeId) {
    return variantNodes.filter((v) => v.parent_id === nodeId);
}

function renderVariantNode(node, pathSoFar) {
    const fullPath = pathSoFar.concat([node.san]);
    const li = document.createElement("li");
    li.className = "ml-3 border-l-2 border-accent-400/40 pl-2 mt-0.5";
    const btn = document.createElement("button");
    btn.type = "button";
    const ctx = board.getVariantContext();
    const isCurrent = board.isViewingHistory() && ctx && ctx.parentNodeId === node.id;
    btn.className = "px-1 rounded hover:bg-brand-100 dark:hover:bg-brand-800 transition-colors italic text-accent-600 dark:text-accent-400" +
        (isCurrent ? " bg-accent-500/30 font-bold not-italic" : "");
    ponerTextoDeJugada(btn, node.san, fullPath);
    btn.addEventListener("click", () => { board.viewVariantNode(node, fullPath); renderMoveList(); transmitirVista(); });
    li.appendChild(btn);
    const children = variantChildrenOf(node.id);
    if (children.length) {
        const ul = document.createElement("ul");
        ul.className = "space-y-0.5";
        children.forEach((child) => ul.appendChild(renderVariantNode(child, fullPath)));
        li.appendChild(ul);
    }
    return li;
}

function appendVariantsAtPly(listEl, ply, mainlineMoves) {
    const roots = topVariantsAtPly(ply);
    if (!roots.length) return;
    const treeLi = document.createElement("li");
    treeLi.className = "w-full basis-full";
    const ul = document.createElement("ul");
    ul.className = "space-y-0.5 mt-0.5";
    const basePath = mainlineMoves.slice(0, ply);
    roots.forEach((node) => ul.appendChild(renderVariantNode(node, basePath)));
    treeLi.appendChild(ul);
    listEl.appendChild(treeLi);
}

function makeMoveButton(san, ply) {
    const btn = document.createElement("button");
    btn.type = "button";
    const ctx = board.getVariantContext();
    const isCurrent = board.isViewingHistory() && ctx && ctx.parentNodeId === null && board.viewPath.length === ply;
    btn.className = "px-1 rounded hover:bg-brand-100 dark:hover:bg-brand-800 transition-colors" +
        (isCurrent ? " bg-accent-500/30 font-bold text-brand-800 dark:text-white" : "");
    ponerTextoDeJugada(btn, san, board.moves().slice(0, ply));
    btn.addEventListener("click", () => { board.viewMainAt(ply); renderMoveList(); transmitirVista(); });
    return btn;
}

// La jugada con su signo (!, ?…) y un 💬 si tiene comentario, que también
// se dice al lector de pantalla (el 💬 solo no le dice nada).
/* Las jugadas se guardan como las da chess.js (en inglés) y se muestran
   en algebraica española («Cf3»), o en palabras para quien no ve. */
function jugadasVista(lista, sep) {
    return (lista || []).map((m) => ComandosTablero.jugadaParaMostrar(m)).join(sep || " ");
}

function ponerTextoDeJugada(btn, san, camino) {
    const c = PgnClase.comentarioDe(comentariosClase, camino);
    // Se guarda en inglés (chess.js) y se ve en algebraica española.
    const vista = ComandosTablero.jugadaParaMostrar(san);
    btn.textContent = vista + (c && c.nag ? PgnClase.signoDe(c.nag) : "") + (c && c.texto ? " 💬" : "");
    if (c) {
        const dicho = [c.nag ? PgnClase.nombreDelSigno(c.nag) : "", c.texto].filter(Boolean).join(": ");
        btn.title = dicho;
        btn.setAttribute("aria-label", vista + ", comentada: " + dicho);
    }
}

function renderMoveList() {
    const moves = board.moves();
    const listEl = document.getElementById("move-list");
    const emptyEl = document.getElementById("move-list-empty");
    if (!moves.length) {
        listEl.classList.add("hidden");
        listEl.classList.remove("flex");
        emptyEl.classList.remove("hidden");
        listEl.innerHTML = "";
    } else {
        emptyEl.classList.add("hidden");
        listEl.classList.remove("hidden");
        listEl.classList.add("flex");
        listEl.innerHTML = "";
        appendVariantsAtPly(listEl, 0, moves);
        for (let i = 0; i < moves.length; i += 2) {
            const group = document.createElement("li");
            group.className = "flex items-center gap-1";
            const numSpan = document.createElement("span");
            numSpan.className = "text-brand-450 dark:text-brand-350";
            numSpan.textContent = (i / 2 + 1) + ".";
            group.appendChild(numSpan);
            group.appendChild(makeMoveButton(moves[i], i + 1));
            if (moves[i + 1]) group.appendChild(makeMoveButton(moves[i + 1], i + 2));
            listEl.appendChild(group);
            appendVariantsAtPly(listEl, i + 1, moves);
            if (moves[i + 1]) appendVariantsAtPly(listEl, i + 2, moves);
        }
    }
    updateHistoryControls();
    pintarComentarioDeLaJugada();
    pintarPlanillaJugadas();
}

/* ---------- Comentar las jugadas ----------
   El profe le pone un signo y unas palabras a la jugada que está mirando
   (la de la vista o, si no, la última de la partida). La clase lo ve
   debajo de su tablero cuando mira esa jugada, y viaja en el PGN. */
function caminoQueSeVe() {
    const v = board.currentView();
    return v ? v.path : board.moves();
}

let signoElegido = null;
let comentarioEditandoDe = null;   // la clave cuyo texto está en el cuadro

function pintarSignos() {
    const caja = document.getElementById("comentar-signos");
    if (!caja) return;
    if (!caja.childElementCount) {
        PgnClase.SIGNOS.forEach((s) => {
            const b = document.createElement("button");
            b.type = "button";
            b.dataset.nag = String(s.nag);
            b.className = "min-w-[2.25rem] px-2 py-1 rounded-lg border text-sm font-mono font-bold transition-colors";
            b.textContent = s.signo;
            b.title = s.nombre;
            b.setAttribute("aria-label", s.nombre + " (" + s.signo + ")");
            b.addEventListener("click", () => { signoElegido = signoElegido === s.nag ? null : s.nag; pintarSignos(); });
            caja.appendChild(b);
        });
    }
    caja.querySelectorAll("button").forEach((b) => {
        const on = Number(b.dataset.nag) === signoElegido;
        b.setAttribute("aria-pressed", on ? "true" : "false");
        b.classList.toggle("bg-accent-500", on);
        b.classList.toggle("text-brand-900", on);
        b.classList.toggle("border-accent-600", on);
        b.classList.toggle("border-brand-200", !on);
        b.classList.toggle("dark:border-brand-700", !on);
        b.classList.toggle("text-brand-700", !on);
        b.classList.toggle("dark:text-brand-200", !on);
    });
}

function pintarComentarioDeLaJugada() {
    const camino = caminoQueSeVe();
    const c = camino.length ? PgnClase.comentarioDe(comentariosClase, camino) : null;
    if (isTeacher) {
        const caja = document.getElementById("comentar-jugada");
        if (!caja) return;
        caja.hidden = !camino.length || board.freeMode;
        if (caja.hidden) return;
        document.getElementById("comentar-jugada-cual").textContent = numerarJugadas(camino, camino.length - 1);
        const k = PgnClase.clave(camino);
        // Solo se rellena al cambiar de jugada: un eco de Realtime no le
        // borra al profe lo que está escribiendo.
        if (k !== comentarioEditandoDe) {
            comentarioEditandoDe = k;
            signoElegido = c ? c.nag : null;
            document.getElementById("comentar-texto").value = c ? c.texto : "";
        }
        document.getElementById("comentar-quitar-btn").hidden = !c;
        pintarSignos();
        return;
    }
    const el = document.getElementById("comentario-profe");
    if (!el) return;
    const texto = c ? "📝 Tu profe comentó " + numerarJugadas(camino, camino.length - 1)
        + (c.nag ? PgnClase.signoDe(c.nag) + " (" + PgnClase.nombreDelSigno(c.nag).toLowerCase() + ")" : "")
        + (c.texto ? ": " + c.texto : ".") : "";
    if (claseAcc && texto && el.textContent !== texto) claseAcc.decir(texto.replace("📝 ", ""));
    el.textContent = texto;   // textContent: el comentario lo escribió una persona
    el.hidden = !texto;
}

async function guardarComentario(quitar) {
    const camino = caminoQueSeVe();
    if (!camino.length) return;
    const k = PgnClase.clave(camino);
    const texto = quitar ? "" : document.getElementById("comentar-texto").value.trim().slice(0, 300);
    const nag = quitar ? null : signoElegido;
    // Solo se guardan los de jugadas que siguen en el árbol: los de una
    // línea que ya se borró no tienen dónde ir.
    const vivos = PgnClase.caminos(board.moves(), variantNodes);
    vivos.add(k);
    const nuevos = {};
    Object.keys(comentariosClase).forEach((x) => { if (vivos.has(x) && x !== k) nuevos[x] = comentariosClase[x]; });
    if (nag || texto) nuevos[k] = { nag, texto };
    const { error } = await sb.from("game_state").update({ comentarios: nuevos }).eq("id", myGameStateId);
    if (error) { console.error(error); setStatus("No se pudo guardar el comentario: " + error.message); return; }
    comentariosClase = nuevos;
    comentarioEditandoDe = null;
    renderMoveList();
    setStatus(nag || texto ? "📝 Comentario guardado: la clase lo ve debajo de su tablero." : "Comentario quitado.");
}

/* Lo que sesion.js hacía suelto en este punto, tal cual y en el mismo orden:
   sesion.js llama a conectarHistorialYComentarios() en ese mismo lugar. */
function conectarHistorialYComentarios() {

    if (document.getElementById("comentar-guardar-btn")) {
        document.getElementById("comentar-guardar-btn").addEventListener("click", () => guardarComentario(false));
        document.getElementById("comentar-quitar-btn").addEventListener("click", () => guardarComentario(true));
    }

    document.getElementById("history-live-btn").addEventListener("click", () => {
        board.viewLive();
        renderMoveList();
        transmitirVista();
    });

    document.getElementById("history-fork-btn").addEventListener("click", async () => {
        if (!canMoveNow() || !puedeReescribirPartida() || !board.isViewingHistory()) return;
        const discardedMain = board.forkToView();
        if (discardedMain && discardedMain.length) {
            // Archiva la línea en vivo ANTERIOR completa en "Partidas guardadas" para no
            // perderla: "devolver la jugada sin borrarla, para crear variantes".
            const tempGame = board.startFen ? new Chess(board.startFen) : new Chess();
            discardedMain.forEach((m) => tempGame.move(m));
            await sb.from("saved_games").insert({
                pgn: pgnDeLaClase(discardedMain, true),
                fen_final: tempGame.fen(),
                move_count: discardedMain.length,
                title: "Línea anterior (reemplazada por una variante)",
                created_by: session.user.id,
                datos: datosDeLaClase(discardedMain, true),
            });
        }
        board.setMarks([], []);
        await pushBoardState();
        await clearVariantTree(); // las variantes quedaban ancladas a la línea anterior
        updateTurnIndicator();
        renderMoveList();
        if (isTeacher) updateEngineEval();
        setStatus(discardedMain && discardedMain.length
            ? "Se guardó la línea anterior en \"Partidas guardadas\" — ahora estás jugando esta variante en vivo."
            : "Ya puedes jugar desde aquí.");
    });
}

function updateHistoryControls() {
    const viewing = board.isViewingHistory();
    const controls = document.getElementById("history-controls");
    controls.classList.toggle("hidden", !viewing);
    controls.classList.toggle("flex", viewing);
    document.getElementById("history-fork-btn").classList.toggle("hidden", !(viewing && canMoveNow() && puedeReescribirPartida()));
    updateUndoButton();
}

/* ---------- Los alumnos ven lo que mira el profesor ----------
   Cuando el profesor se devuelve a una jugada anterior o recorre una
   variante, eso no cambia la partida (sigue en game_state.moves), pero la
   clase tiene que verlo: si no, el profe explica una posición y los alumnos
   miran otra. Lo que mira se guarda en game_state.vista ({path, parent,
   root}, o null = la posición en vivo) y cada tablero que sigue la clase lo
   muestra. Va en la base y no en un mensaje suelto de Realtime para que
   quien entra tarde, recarga o supervisa vea lo mismo. Solo el profesor la
   cambia (el trigger protect_game_state_teacher_columns se la revierte a
   cualquier otro). Ver «Los alumnos siguen lo que mira el profesor» en
   docs/decisiones/clase-en-vivo.md. */
let ultimaVistaEnviada = null;
async function transmitirVista() {
    if (!isTeacher || !myGameStateId) return;
    const vista = board.currentView();
    const clave = JSON.stringify(vista);
    if (clave === ultimaVistaEnviada) return;
    ultimaVistaEnviada = clave;
    const { error } = await sb.from("game_state").update({ vista }).eq("id", myGameStateId);
    if (error) { console.error(error); ultimaVistaEnviada = null; }
}

// "12. Cf3 Cc6 13. e4", o "12… Cc6 13. e4" si arranca con negras.
// Las jugadas numeradas y qué muestra el profe: js/clase-adaptada.js,
// que también usa la página de los invitados (ver-clase.html).
function numerarJugadas(path, desde) {
    return ClaseAdaptada.numerarJugadas(path, desde, board.startFen);
}

/* La vista que llegó de la base trae lo que el tablero no guarda (de
   quién es la respuesta que se muestra): se le suma a la que se ve, si
   es la misma. */
let vistaRecibida = null;
function vistaQueSeVe() {
    const v = board.currentView();
    if (v && vistaRecibida && vistaRecibida.respuesta && JSON.stringify(v.path) === JSON.stringify(vistaRecibida.path)) {
        return Object.assign({}, v, { respuesta: vistaRecibida.respuesta });
    }
    return v;
}

// Qué está mostrando el profe, dicho para el alumno (null = la posición en vivo).
function describirVista(vista) {
    return ClaseAdaptada.describirVista(vista, board.moves(), board.startFen);
}

/* A ciegas: con las piezas ocultas el alumno no tenía nada que seguir.
   Ahora ve la partida escrita hasta la jugada que se está mirando. */
function pintarJugadasACiegas() {
    const el = document.getElementById("jugadas-a-ciegas");
    if (!el || isTeacher) return;
    const camino = board.piecesHidden ? caminoQueSeVe() : [];
    el.hidden = !board.piecesHidden;
    el.textContent = !board.piecesHidden ? ""
        : "🙈 Piezas ocultas: síguela de memoria. " + (camino.length ? "Jugadas: " + numerarJugadas(camino, 0) + "." : "Todavía no hay jugadas: imagina la posición de salida.");
}

function pintarVistaDelProfe() {
    const el = document.getElementById("vista-profe");
    if (!el) return;
    const texto = isTeacher ? null : describirVista(vistaQueSeVe());
    el.textContent = texto ? texto + " La partida sigue guardada: cuando vuelva al final, la verás de nuevo." : "";
    el.hidden = !texto;
}

function initBoardForRole() {
    const container = document.getElementById("chessboard");
    // El proyector solo muestra: la clase se da desde la otra ventana.
    board = new ClasesBoard(container, {
        interactive: isTeacher && !modoProyector,
        allowArrows: isTeacher && !modoProyector,
        externalCoords: true,
        onFreeModeChange: () => updateLiveFenDisplay(),
        onMove: () => {
            pushBoardState();
            // Con el control y un solo color, después de su jugada ya no le toca:
            // sin esto podía mover también por el otro lado antes de que volviera el eco.
            if (!isTeacher) updateAccessForRole();
            if (claseAcc) claseAcc.actualizar();
            updateTurnIndicator();
            renderMoveList();
            if (isTeacher) updateEngineEval();
            if (isTeacher) despuesDeJugarEnLaPartida();
        },
        onMarksChange: (marks) => pushMarksToServer(marks),
        onVariantMove: async (san, fullPath, context) => {
            const fen = board.viewGame.fen();
            // La clase ve la jugada de la variante ya, sin esperar a la base.
            transmitirVista();
            const { data, error } = await sb.from("variant_nodes").insert({
                parent_id: context.parentNodeId, root_ply: context.rootPly, san, fen,
                created_by: session.user.id, teacher_id: boardOwnerId,
            }).select().single();
            if (error) { console.error(error); setStatus("No se pudo guardar la variante: " + error.message); return; }
            board.setVariantParent(data.id);
            transmitirVista();
            await loadVariantTree();
        },
    });
    claseAcc = window.ClaseAdaptada ? ClaseAdaptada.montar(document.getElementById("clase-cmd"), () => board, {
        etiqueta: isTeacher
            ? "Escribe tu jugada o una pregunta sobre la posición"
            : "Pregúntale a la posición, o escribe tu jugada cuando tu profe te dé el control",
        porQueNoPuedes: () => {
            if (activePlayerId !== profile.id) return "Ahora mueve tu profe. Cuando te dé el control vas a oírlo, y ahí mismo escribes tu jugada acá. Mientras tanto puedes preguntar: \"posición\", \"caballos\" o \"qué hay en e4\".";
            return "Todavía no le toca a tu color. Espera la jugada del otro lado.";
        },
    }) : null;
    if (isTeacher) {
        document.getElementById("arrows-hint").classList.remove("hidden");
        initMarksColorPicker();
    }
    const moveNav = document.getElementById("move-nav");
    moveNav.classList.toggle("hidden", !isTeacher);
    moveNav.classList.toggle("flex", isTeacher);
    document.getElementById("moves-panel").classList.toggle("hidden", !isTeacher);
    applyBoardViewPrefs();
}

// ---------- Preferencias de vista del tablero: girar y coordenadas ----------
// Son personales del navegador (no se sincronizan): cada quien elige cómo mirar SU pantalla.
const FLIP_KEY = "clasesBoardFlipped_v1";
const COORDS_KEY = "clasesBoardCoords_v1";

function applyBoardViewPrefs() {
    let flipped = false, coords = false;
    try { flipped = localStorage.getItem(FLIP_KEY) === "1"; } catch (e) {}
    try { coords = localStorage.getItem(COORDS_KEY) === "1"; } catch (e) {}
    board.setFlipped(flipped);
    board.setShowCoords(coords);
    document.getElementById("show-coords-btn").setAttribute("aria-pressed", coords ? "true" : "false");
    document.getElementById("show-coords-btn").classList.toggle("bg-accent-500", coords);
    document.getElementById("show-coords-btn").classList.toggle("text-brand-900", coords);
    pintarCoordsAdentro();
}

// Las letras y números afuera (franjas que le quitan espacio al tablero) o
// adentro, en la esquina de las casillas del borde. Lo guarda y lo aplica
// ClasesBoard (vale para todos los tableros rotulados de la clase); acá solo
// el botón.
function pintarCoordsAdentro() {
    const adentro = ClasesBoard.coordsAdentro();
    const btn = document.getElementById("coords-adentro-btn");
    btn.setAttribute("aria-pressed", adentro ? "true" : "false");
    btn.classList.toggle("bg-accent-500", adentro);
    btn.classList.toggle("text-brand-900", adentro);
}

/* Lo que sesion.js hacía suelto en este punto, tal cual y en el mismo orden:
   sesion.js llama a conectarBarraYEditorDelTablero() en ese mismo lugar. */
function conectarBarraYEditorDelTablero() {

    document.getElementById("coords-adentro-btn").addEventListener("click", () => {
        ClasesBoard.setCoordsAdentro(!ClasesBoard.coordsAdentro());
        pintarCoordsAdentro();
    });

    document.getElementById("flip-board-btn").addEventListener("click", () => {
        const flipped = !board.flipped;
        try { localStorage.setItem(FLIP_KEY, flipped ? "1" : "0"); } catch (e) {}
        board.setFlipped(flipped);
    });

    document.getElementById("show-coords-btn").addEventListener("click", () => {
        const coords = !board.showCoords;
        try { localStorage.setItem(COORDS_KEY, coords ? "1" : "0"); } catch (e) {}
        board.setShowCoords(coords);
        document.getElementById("show-coords-btn").setAttribute("aria-pressed", coords ? "true" : "false");
        document.getElementById("show-coords-btn").classList.toggle("bg-accent-500", coords);
        document.getElementById("show-coords-btn").classList.toggle("text-brand-900", coords);
    });

    document.getElementById("move-nav-first").addEventListener("click", () => stepToPly(0));
    document.getElementById("move-nav-prev").addEventListener("click", stepBack);
    document.getElementById("move-nav-next").addEventListener("click", stepForward);
    document.getElementById("move-nav-last").addEventListener("click", () => stepToPly(board.moves().length));

    document.getElementById("toggle-hide-btn").addEventListener("click", async () => {
        lastPiecesHidden = !lastPiecesHidden;
        updateHideBoardBtn();
        const { error } = await sb.from("game_state").update({ pieces_hidden: lastPiecesHidden }).eq("id", myGameStateId);
        if (error) { console.error(error); setStatus("No se pudo cambiar la visibilidad de las piezas: " + error.message); }
    });

    document.querySelectorAll(".edit-piece-btn").forEach((btn) => {
        btn.addEventListener("click", () => setEditTool({ color: btn.dataset.color, type: btn.dataset.type }));
    });
    document.getElementById("edit-trash-btn").addEventListener("click", () => setEditTool("trash"));
    document.getElementById("edit-turn-w").addEventListener("click", () => setEditTurn("w"));
    document.getElementById("edit-turn-b").addEventListener("click", () => setEditTurn("b"));
    ["edit-castle-wk", "edit-castle-wq", "edit-castle-bk", "edit-castle-bq"].forEach((id) => {
        document.getElementById(id).addEventListener("change", updateLiveFenDisplay);
    });

    document.getElementById("edit-clear-btn").addEventListener("click", () => {
        board.clearBoard();
        setEditTool(null);
    });
    document.getElementById("edit-initial-btn").addEventListener("click", () => {
        board.setInitialPosition();
        setEditTool(null);
        syncEditPanelFromPosition();
    });

    document.getElementById("edit-current-fen-copy-btn").addEventListener("click", async () => {
        const field = document.getElementById("edit-current-fen");
        const btn = document.getElementById("edit-current-fen-copy-btn");
        try {
            await navigator.clipboard.writeText(field.value);
        } catch (e) {
            field.select();
            document.execCommand("copy");
        }
        const original = btn.textContent;
        btn.textContent = "✅ Copiado";
        setTimeout(() => { btn.textContent = original; }, 1500);
    });
    (function setupBoardEditDrag() {
        const panel = document.getElementById("board-edit-panel");
        const handle = document.getElementById("board-edit-header");
        let dragging = false, offsetX = 0, offsetY = 0;
        function clamp(x, y) {
            const maxX = Math.max(8, window.innerWidth - panel.offsetWidth - 8);
            const maxY = Math.max(8, window.innerHeight - panel.offsetHeight - 8);
            return { x: Math.min(Math.max(8, x), maxX), y: Math.min(Math.max(8, y), maxY) };
        }
        function start(e) {
            dragging = true;
            const rect = panel.getBoundingClientRect();
            const p = e.touches ? e.touches[0] : e;
            offsetX = p.clientX - rect.left;
            offsetY = p.clientY - rect.top;
            e.preventDefault();
        }
        function move(e) {
            if (!dragging) return;
            const p = e.touches ? e.touches[0] : e;
            const { x, y } = clamp(p.clientX - offsetX, p.clientY - offsetY);
            panel.style.left = x + "px";
            panel.style.top = y + "px";
            panel.style.right = "auto";
            e.preventDefault();
        }
        function stop() { dragging = false; }
        handle.addEventListener("mousedown", start);
        handle.addEventListener("touchstart", start, { passive: false });
        window.addEventListener("mousemove", move);
        window.addEventListener("touchmove", move, { passive: false });
        window.addEventListener("mouseup", stop);
        window.addEventListener("touchend", stop);
    })();

    document.getElementById("toggle-free-mode-btn").addEventListener("click", () => {
        const active = !board.freeMode;
        // Salir con este mismo botón es descartar la edición, igual que
        // «Cancelar»: mientras se editaba, los cambios que llegaban de la
        // base se ignoraban, así que sin volver a leerla el tablero se
        // quedaría con la posición armada a mano — y la próxima jugada la
        // transmitiría sin pasar por la validación de «Aplicar».
        if (!active) { document.getElementById("free-mode-cancel-btn").click(); return; }
        // La partida de la clase, antes de que el editor la pise: si se aplica
        // otra posición, es la que se archiva (ver archivarPartidaReemplazada
        // en js/sesion.js).
        partidaAntesDeEditar = fotoDeLaPartida();
        board.setFreeMode(active);
        setEditTool(null);
        if (active) resetBoardEditPanelPosition();
        document.getElementById("board-edit-panel").classList.toggle("hidden", !active);
        if (active) {
            document.getElementById("lesson-picker-panel").classList.add("hidden"); // no los dos a la vez
            document.getElementById("pdf-panel").classList.add("hidden");
            document.getElementById("archivos-panel").classList.add("hidden");
        }
        document.getElementById("free-mode-load-msg").textContent = "";
        const freeModeBtn = document.getElementById("toggle-free-mode-btn");
        freeModeBtn.textContent = active ? "🔒 Editando…" : "✏️ Editar";
        freeModeBtn.title = active ? "Editando posición…" : "Editar el tablero (mover piezas libremente o cargar FEN/PGN)";
        if (active) syncEditPanelFromPosition();
        setStatus(active
            ? "Editando el tablero: toca una pieza de la paleta y luego el tablero para colocarla, o carga una posición por FEN o PGN. Los alumnos siguen viendo la posición anterior hasta que apliques los cambios."
            : "");
    });

    document.getElementById("board-edit-close-btn").addEventListener("click", () => {
        document.getElementById("free-mode-cancel-btn").click();
    });

    document.getElementById("free-mode-fen-load-btn").addEventListener("click", () => {
        const input = document.getElementById("free-mode-fen-input");
        const msg = document.getElementById("free-mode-load-msg");
        const ok = board.loadFreeModeFen(input.value);
        msg.textContent = ok ? "" : "Ese FEN no es válido — revísalo e intenta de nuevo.";
        if (ok) { input.value = ""; syncEditPanelFromPosition(); }
    });

    document.getElementById("free-mode-pgn-load-btn").addEventListener("click", () => {
        const input = document.getElementById("free-mode-pgn-input");
        const msg = document.getElementById("free-mode-load-msg");
        const ok = board.loadFreeModePgn(input.value);
        msg.textContent = ok ? "" : "Ese PGN no se pudo interpretar — revísalo e intenta de nuevo.";
        if (ok) { input.value = ""; syncEditPanelFromPosition(); }
    });

    document.getElementById("free-mode-apply-btn").addEventListener("click", async () => {
        // El turno y los enroques se eligen aparte (paleta/checkboxes), así que se
        // reescriben esos dos campos del FEN antes de validar y aplicar la posición.
        const parts = board.fen().split(" ");
        parts[1] = editTurn;
        let castling = "";
        if (document.getElementById("edit-castle-wk").checked) castling += "K";
        if (document.getElementById("edit-castle-wq").checked) castling += "Q";
        if (document.getElementById("edit-castle-bk").checked) castling += "k";
        if (document.getElementById("edit-castle-bq").checked) castling += "q";
        parts[2] = castling || "-";
        parts[3] = "-"; // sin al paso: no tiene sentido conservarlo en una posición armada a mano
        const candidateFen = parts[0] + " " + parts[1] + " " + parts[2] + " " + parts[3] + " 0 1";
        const msg = document.getElementById("free-mode-load-msg");
        // Las tres posiciones imposibles que chess.js carga igual, sin avisar, y que aquí
        // son fáciles de armar sin querer con la paleta — sin rey, con peones coronados
        // en la última fila, o con el rey que no le toca mover en jaque: se responden en
        // el propio panel del editor, que es donde está mirando quien las armó.
        const motivo = motivoPosicionInvalida(candidateFen);
        if (motivo) { msg.textContent = motivo; return; }
        if (!board.loadFreeModeFen(candidateFen)) {
            msg.textContent = "Esa posición no es válida (revisa que haya un solo rey de cada color, por ejemplo).";
            return;
        }
        msg.textContent = "";
        const finalFen = board.fen();
        board.setFreeMode(false);
        setEditTool(null);
        document.getElementById("board-edit-panel").classList.add("hidden");
        document.getElementById("toggle-free-mode-btn").textContent = "✏️ Editar";
        document.getElementById("toggle-free-mode-btn").title = "Editar el tablero (mover piezas libremente o cargar FEN/PGN)";
        await aplicarPosicionEnClase(finalFen, "Posición aplicada: ya se transmitió a todos los alumnos.");
    });

    document.getElementById("free-mode-cancel-btn").addEventListener("click", async () => {
        partidaAntesDeEditar = null;
        board.setFreeMode(false);
        setEditTool(null);
        document.getElementById("board-edit-panel").classList.add("hidden");
        document.getElementById("free-mode-load-msg").textContent = "";
        document.getElementById("toggle-free-mode-btn").textContent = "✏️ Editar";
        document.getElementById("toggle-free-mode-btn").title = "Editar el tablero (mover piezas libremente o cargar FEN/PGN)";
        await loadGameState();
        setStatus("Edición descartada: se restauró la posición real de la clase.");
    });

    document.getElementById("undo-move-btn").addEventListener("click", async () => {
        if (!canUndoNow() || board.isViewingHistory()) return;
        const undone = board.undo();
        if (!undone) return;
        await pushBoardState();
        updateTurnIndicator();
        renderMoveList();
        if (isTeacher) updateEngineEval();
    });
}

// ---------- Color de las flechas y círculos de pizarra ----------
// También personal del navegador, como girar y coordenadas: no es de la clase, es de
// con qué color prefiere dibujar ESTE profesor. Los botones se arman leyendo
// ClasesBoard.MARK_COLORS (js/clases-board.js), no una lista copiada acá: los cinco
// hex viven en un solo lugar.
const MARK_COLOR_KEY = "clasesBoardMarkColor_v1";
const MARK_COLOR_LABELS = { naranja: "Naranja", azul: "Azul", verde: "Verde", rojo: "Rojo", negro: "Negro" };

function initMarksColorPicker() {
    const wrap = document.getElementById("marks-color-picker");
    let current = ClasesBoard.DEFAULT_MARK_COLOR;
    try {
        const saved = localStorage.getItem(MARK_COLOR_KEY);
        if (saved && ClasesBoard.MARK_COLORS[saved]) current = saved;
    } catch (e) {}
    board.setMarkColor(current);

    function pintarSeleccion(key) {
        wrap.querySelectorAll("button").forEach((b) => {
            const elegido = b.dataset.colorKey === key;
            b.setAttribute("aria-pressed", elegido ? "true" : "false");
            b.classList.toggle("border-brand-800", elegido);
            b.classList.toggle("dark:border-white", elegido);
            b.classList.toggle("scale-110", elegido);
            b.classList.toggle("border-transparent", !elegido);
        });
    }

    Object.keys(ClasesBoard.MARK_COLORS).forEach((key) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.colorKey = key;
        btn.title = "Dibujar en " + MARK_COLOR_LABELS[key];
        btn.setAttribute("aria-label", MARK_COLOR_LABELS[key]);
        btn.className = "w-6 h-6 rounded-full border-2 transition-transform";
        btn.style.backgroundColor = ClasesBoard.MARK_COLORS[key];
        btn.addEventListener("click", () => {
            board.setMarkColor(key);
            try { localStorage.setItem(MARK_COLOR_KEY, key); } catch (e) {}
            pintarSeleccion(key);
        });
        wrap.appendChild(btn);
    });
    pintarSeleccion(current);
    wrap.classList.remove("hidden");
    wrap.classList.add("flex");
}

// ---------- Navegar entre jugadas (solo profesor) ----------
function currentViewedPly() {
    return board.isViewingHistory() ? board.viewPath.length : board.moves().length;
}

function stepToPly(ply) {
    const total = board.moves().length;
    board.viewMainAt(Math.max(0, Math.min(ply, total)));
    renderMoveList();
    transmitirVista();
}

/* ◀ y ▶ dentro de una variante se quedan en ELLA: ◀ vuelve a la jugada
   anterior de la variante (y de la primera, a la línea principal de donde
   nace) y ▶ sigue por su continuación. Antes ◀ saltaba siempre a la línea
   principal, y para retomar la variante había que buscarla en la lista. */
function nodoQueSeVe() {
    const ctx = board.isViewingHistory() ? board.getVariantContext() : null;
    if (!ctx || ctx.parentNodeId === null) return null;
    return variantNodes.find((v) => v.id === ctx.parentNodeId) || null;
}

function stepBack() {
    const nodo = nodoQueSeVe();
    if (!nodo) { stepToPly(currentViewedPly() - 1); return; }
    const path = board.viewPath.slice(0, -1);
    const padre = nodo.parent_id !== null ? variantNodes.find((v) => v.id === nodo.parent_id) : null;
    if (padre) board.viewVariantNode(padre, path);
    else board.viewMainAt(nodo.root_ply);
    renderMoveList();
    transmitirVista();
}

function stepForward() {
    if (!board.isViewingHistory()) return;
    const ctx = board.getVariantContext();
    if (!ctx || ctx.parentNodeId === null) { stepToPly(currentViewedPly() + 1); return; }
    const hijo = variantChildrenOf(ctx.parentNodeId)[0];
    if (!hijo) return;
    board.viewVariantNode(hijo, board.viewPath.concat([hijo.san]));
    renderMoveList();
    transmitirVista();
}

// ---------- Ocultar piezas a los alumnos (solo profesor) ----------
function updateHideBoardBtn() {
    if (!isTeacher) return;
    // Botón de solo icono: el texto va en su .boton-icono-ayuda, que es lo que sale al
    // pasar el ratón y lo que lee el lector de pantalla.
    const btn = document.getElementById("toggle-hide-btn");
    const hidden = !!lastPiecesHidden;
    btn.querySelector("[aria-hidden]").textContent = hidden ? "👁️" : "🙈";
    btn.querySelector(".boton-icono-ayuda").textContent = hidden ? "Mostrar las piezas a los alumnos" : "Ocultar las piezas a los alumnos";
}
let lastPiecesHidden = false;

// ---------- Editor visual del tablero: paleta de piezas, vaciar/posición inicial,
// turno y enroques, o FEN/PGN (solo profesor) ----------
// Sin color acá a propósito: lo pone renderEditToolButtons() según data-color de
// cada botón (piece-white/piece-black, ver el comentario del HTML de la paleta) —
// con un color fijo para las dos filas, la de negras se llenaba en modo oscuro con
// el mismo claro que blancas y un rey negro macizo terminaba viéndose más blanco
// que el hueco de al lado.
const EDIT_PIECE_INACTIVE = "edit-piece-btn w-9 h-9 flex items-center justify-center text-2xl rounded-lg border transition-colors bg-white dark:bg-brand-800 border-brand-200 dark:border-brand-700 hover:border-accent-500";
const EDIT_PIECE_ACTIVE = "edit-piece-btn w-9 h-9 flex items-center justify-center text-2xl rounded-lg border-2 border-accent-500 bg-accent-500/20 transition-colors";
const EDIT_TRASH_INACTIVE = "w-9 h-9 flex items-center justify-center text-lg rounded-lg border transition-colors bg-white dark:bg-brand-800 border-brand-200 dark:border-brand-700 hover:border-red-400";
const EDIT_TRASH_ACTIVE = "w-9 h-9 flex items-center justify-center text-lg rounded-lg border-2 border-red-500 bg-red-500/20 transition-colors";
const EDIT_TURN_ACTIVE = "edit-turn-btn text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors bg-accent-500 text-brand-900";
const EDIT_TURN_INACTIVE = "edit-turn-btn text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-700 dark:text-brand-200";

let editTool = null; // null, {color,type} o "trash" — refleja board._freeModeTool
let editTurn = "w";

function renderEditToolButtons() {
    document.querySelectorAll(".edit-piece-btn").forEach((btn) => {
        const isActive = editTool && editTool !== "trash" && editTool.color === btn.dataset.color && editTool.type === btn.dataset.type;
        const base = isActive ? EDIT_PIECE_ACTIVE : EDIT_PIECE_INACTIVE;
        btn.className = base + (btn.dataset.color === "w" ? " piece-white" : " piece-black");
    });
    const trashBtn = document.getElementById("edit-trash-btn");
    trashBtn.className = editTool === "trash" ? EDIT_TRASH_ACTIVE : EDIT_TRASH_INACTIVE;
}

function setEditTool(tool) {
    const isSame = tool === "trash" ? editTool === "trash" : (editTool && editTool !== "trash" && tool && editTool.color === tool.color && editTool.type === tool.type);
    editTool = isSame ? null : tool;
    board.setFreeModeTool(editTool);
    renderEditToolButtons();
}

function setEditTurn(turn) {
    editTurn = turn;
    document.getElementById("edit-turn-w").className = turn === "w" ? EDIT_TURN_ACTIVE : EDIT_TURN_INACTIVE;
    document.getElementById("edit-turn-b").className = turn === "b" ? EDIT_TURN_ACTIVE : EDIT_TURN_INACTIVE;
    updateLiveFenDisplay();
}

// Lee la posición actual del tablero (mientras se edita) y ajusta el selector de
// turno y las casillas de enroque para que reflejen lo que ya hay, en vez de
// arrancar siempre en "blancas, todos los enroques".
function syncEditPanelFromPosition() {
    const parts = board.fen().split(" ");
    setEditTurn(parts[1] === "b" ? "b" : "w");
    const castling = parts[2] || "-";
    document.getElementById("edit-castle-wk").checked = castling.includes("K");
    document.getElementById("edit-castle-wq").checked = castling.includes("Q");
    document.getElementById("edit-castle-bk").checked = castling.includes("k");
    document.getElementById("edit-castle-bq").checked = castling.includes("q");
    updateLiveFenDisplay();
}

// Arma el FEN candidato (posición actual del tablero + turno/enroques ya elegidos
// en el panel, igual que hace free-mode-apply-btn) y lo muestra en el campo de solo
// lectura — así el profesor ve hacia dónde va la posición mientras la arma, sin
// esperar a aplicarla. No valida nada (esa validación solo corre al aplicar).
function updateLiveFenDisplay() {
    const field = document.getElementById("edit-current-fen");
    if (!field) return;
    const parts = board.fen().split(" ");
    parts[1] = editTurn;
    let castling = "";
    if (document.getElementById("edit-castle-wk").checked) castling += "K";
    if (document.getElementById("edit-castle-wq").checked) castling += "Q";
    if (document.getElementById("edit-castle-bk").checked) castling += "k";
    if (document.getElementById("edit-castle-bq").checked) castling += "q";
    parts[2] = castling || "-";
    parts[3] = "-";
    field.value = parts[0] + " " + parts[1] + " " + parts[2] + " " + parts[3] + " 0 1";
}

// ---------- Panel flotante del editor de tablero: arrastrable desde el título ----------
// Es una herramienta temporal (se abre, se usa un momento, se cierra), así que flota por
// encima de la página en vez de empujar el tablero hacia abajo, y se puede arrastrar a un
// lado si tapa algo que el profesor necesita ver.
function resetBoardEditPanelPosition() {
    const panel = document.getElementById("board-edit-panel");
    panel.style.top = "88px";
    panel.style.right = "16px";
    panel.style.left = "auto";
}

// ---------- Motor de análisis (solo profesor) ----------
function scoreToWhiteCp(score, turnAtEval) {
    if (!score) return null;
    const value = score.type === "mate"
        ? (score.value > 0 ? 100000 - score.value : -100000 - score.value)
        : score.value;
    return turnAtEval === "w" ? value : -value;
}

function evalToBarPercent(whiteCp) {
    const k = 0.0035;
    const pct = 50 + 50 * (2 / (1 + Math.exp(-k * whiteCp)) - 1);
    return Math.max(2, Math.min(98, pct));
}

function formatScore(score, turnAtEval) {
    if (score.type === "mate") {
        const mateIn = Math.abs(score.value);
        const favorsMover = score.value > 0;
        return "Mate en " + mateIn + (favorsMover ? "" : " (en contra)");
    }
    const whiteCp = scoreToWhiteCp(score, turnAtEval);
    return (whiteCp >= 0 ? "+" : "") + (whiteCp / 100).toFixed(1);
}

async function updateEngineEval() {
    // El explorador de aperturas se entera de cada posición en el mismo lugar que
    // el motor (js/clase-explorador.js): no hay un segundo aviso que se pueda olvidar.
    if (window.ClaseExplorador && board && !modoProyector && !modoControl) ClaseExplorador.posicion(board.fen());
    if (!engineEnabled || modoProyector || modoControl || typeof ClasesEngine === "undefined") return;
    const myRequestId = ++engineRequestId;
    const fen = board.fen();
    const turnAtEval = board.game.turn();
    const multiPv = parseInt(document.getElementById("engine-multipv").value, 10) || 1;
    const linesEl = document.getElementById("engine-lines");
    const retryBtn = document.getElementById("engine-retry-btn");
    retryBtn.classList.add("hidden");
    linesEl.innerHTML = '<li class="text-brand-300">Calculando…</li>';

    // Una posición armada a mano puede hacer que Stockfish falle una vez (ver la nota
    // en js/shared-engine.js): el mismo Worker recién levantado por ese fallo suele
    // responder bien de inmediato a la siguiente consulta, así que — igual que ya
    // hacían requestEngineReply() (Practicar) y computeEngineAnswer() (Preguntar) —
    // se reintenta un par de veces antes de mostrarle un error al profesor. Antes,
    // Analizar era el único de los tres que se rendía a la primera.
    let results = [];
    for (let attempt = 0; attempt < 3; attempt++) {
        results = await ClasesEngine.analyze(fen, multiPv, 700 + multiPv * 150);
        if (myRequestId !== engineRequestId) return; // la posición ya cambió mientras calculaba
        if (results.length) break;
        if (attempt < 2) linesEl.innerHTML = '<li class="text-brand-300">Calculando… (reintentando)</li>';
    }

    if (!results.length) {
        // getLastError() distingue "no llegó a cargar" (worker/wasm falló o tardó
        // demasiado) de "cargó pero no encontró nada" — antes ambos casos se veían
        // igual ("No disponible") y no había forma de saber si valía la pena reintentar.
        const reason = ClasesEngine.getLastError && ClasesEngine.getLastError();
        linesEl.innerHTML = '<li class="text-red-500 dark:text-red-400">' + (reason || "No disponible") + "</li>";
        document.getElementById("engine-eval-bar").style.width = "50%";
        retryBtn.classList.remove("hidden");
        return;
    }

    const best = results[0];
    const whiteCp = scoreToWhiteCp(best, turnAtEval);
    if (whiteCp !== null) document.getElementById("engine-eval-bar").style.width = evalToBarPercent(whiteCp) + "%";

    linesEl.innerHTML = "";
    for (const line of results) {
        const sans = ClasesEngine.pvToSan(fen, line.pvUci, 6);
        const li = document.createElement("li");
        li.innerHTML = '<span class="font-semibold text-brand-800 dark:text-white">' + line.multipv + ') ' +
            formatScore(line, turnAtEval) + '</span> — ' + (jugadasVista(sans) || "—");
        linesEl.appendChild(li);
    }
}

/* Lo que sesion.js hacía suelto en este punto, tal cual y en el mismo orden:
   sesion.js llama a conectarMotor() en ese mismo lugar. */
function conectarMotor() {

    document.getElementById("engine-toggle-btn").addEventListener("click", async (e) => {
        engineEnabled = !engineEnabled;
        const btn = e.currentTarget;
        const output = document.getElementById("engine-output");
        const status = document.getElementById("engine-status");
        if (engineEnabled) {
            btn.textContent = "Desactivar";
            output.classList.remove("hidden");
            status.textContent = "Cargando el motor (puede tardar unos segundos la primera vez)…";
            await updateEngineEval();
            status.textContent = "Solo lo ves tú — los alumnos nunca ven la evaluación.";
        } else {
            btn.textContent = "Activar";
            output.classList.add("hidden");
            status.textContent = "Solo lo ves tú — los alumnos nunca ven la evaluación.";
        }
    });

    document.getElementById("engine-multipv").addEventListener("change", () => { if (engineEnabled) updateEngineEval(); });
    document.getElementById("engine-retry-btn").addEventListener("click", () => { if (engineEnabled) updateEngineEval(); });
}

/*! rev bfb5bbb0d2d82f9f */
