/* La clase en vivo (sesion.html): todo su código.

   Vivía escrito dentro de la página, en un solo <script> de 237 KB. Se mudó
   acá tal cual, sin tocar una línea, por dos razones:
     · el navegador lo guarda en caché aparte: quien vuelve a la clase ya no lo
       baja entero cada vez junto con el HTML;
     · es el primer paso para sacar 'unsafe-inline' de la CSP (_headers), que
       hoy deja correr cualquier <script> escrito en una página.

   Es un script clásico (no un módulo), cargado en el mismo lugar donde estaba
   el bloque: corre en el mismo orden y sus `let`/`const` de arriba siguen
   siendo globales, como antes. Ver «El código de las páginas sale del HTML»
   en docs/decisiones/sitio-e-infraestructura.md. */

        // Cada profesor tiene su propio tablero, su propia clase, sus propias
        // preguntas y su propia práctica — completamente independientes de los de
        // cualquier otro profesor, para que dos puedan dar clase al mismo tiempo sin
        // pisarse. boardOwnerId es el id de ESE profesor: el propio (isTeacher) o,
        // cuando quien mira es un alumno, el de la clase que eligió — puede tener
        // varios profesores, y lo resuelve js/clase-elegida.js.
        // myGameStateId es el id numérico de la fila de game_state de ese profesor
        // (ya no existe una fila única global con id=1).
        let boardOwnerId = null;
        let myGameStateId = null;
        function presenceChannelName() { return "clases-presence:" + boardOwnerId; }
        let profile = null;
        let session = null;
        let board = null;
        /* Llevar el foco a algo que puede no verse todavía. Al cargar la página, la
           pregunta abierta se pinta ANTES de destapar #app, y el navegador no le da
           el foco a lo que está escondido: no falla nada, el foco simplemente se
           queda donde estaba y quien usa lector de pantalla no se entera de la
           pregunta. Se espera a que se vea, un par de segundos como mucho. */
        function enfocarCuandoSeVea(el, intentos) {
            if (!el) return;
            intentos = intentos === undefined ? 40 : intentos;
            if (el.checkVisibility ? el.checkVisibility() : el.offsetParent !== null) { el.focus(); return; }
            if (intentos > 0) setTimeout(() => enfocarCuandoSeVea(el, intentos - 1), 50);
        }

        // El recuadro del Modo Adaptado de cada tablero (js/clase-adaptada.js).
        let claseAcc = null, preguntaAcc = null, practicaAcc = null;
        // La llamada de voz de la clase (js/clase-llamada.js): null si no se montó.
        let llamada = null;
        /* La clase en la que el profe abrió la llamada (game_state.llamada_sesion):
           está abierta si es la clase abierta de ahora. Al alumno la caja le sale
           solo entonces, y la base tampoco le da pase sin eso. */
        let llamadaSesion = null;
        let llamadaModo = "turno";   // game_state.llamada_modo: quién puede hablar (turno, libre, bloqueada)
        let llamadaGrabando = false; // game_state.llamada_grabando: el profe graba la llamada en su navegador
        let llamadaGrupos = null;    // game_state.llamada_grupos: {alumno: n.º de grupo} o null
        const llamadaAbierta = () => Boolean(llamadaSesion && llamadaSesion === currentOpenSessionId);
        /* Las flechas y los círculos que el profe dibuja, dichos al alumno
           (ClaseAdaptada.vigiaDeMarcas, la misma que usan los invitados): antes se
           pintaban en silencio, y para quien no ve el tablero son la mitad de la
           explicación. */
        const marcasDelProfe = window.ClaseAdaptada ? ClaseAdaptada.vigiaDeMarcas() : null;
        let primerEstadoCargado = false;
        let isTeacher = false;
        // La ventana del proyector (sesion.html?proyector=1): el tablero solo, para la tele del aula.
        let modoProyector = false;
        // El control remoto (sesion.html?control=1): el celular del profe maneja lo que ve la clase.
        let modoControl = false;
        // «Ver como alumno» (sesion.html?como=alumno): el profe ve su propia clase como la ve un alumno, sin mandar nada.
        let vistaPrevia = false;
        /* Un profesor que además estudia con otro entra a la clase de ese otro
           como alumno (sesion.html?como_alumno=1&profe=<id>): ve y hace lo que
           un alumno, no lo de dar clase. Ver «Un profesor también puede ser
           alumno de otro» en docs/decisiones/permisos-y-roles.md. */
        let comoAlumnoDeOtro = false;
        /* Quien supervisa (o administra) mirando la clase de un profesor:
           sesion.html?observar=<id>. Solo mira: ni mueve, ni contesta, ni marca
           asistencia, ni cuenta como alumno. Lo que puede leer lo decide la RLS
           (game_state_select_supervisor y compañía: solo con la clase abierta y
           solo de un profesor que supervisa). */
        let esObservador = false;
        let nombreObservado = "";
        /* Quien observa puede venir de administración, supervisión o
           coordinación: mira lo mismo (la base le da a cada uno su alcance),
           pero se nombra distinto y vuelve a su propia pantalla. Con más de un
           papel, gana el más amplio. Quien administra entra por Supervisión,
           que le lista a todos los profesores. */
        const OBSERVA_DESDE = {
            administracion: { etiqueta: "administración", insignia: "👁 Administración", volver: "supervision.html", pantalla: "Supervisión" },
            supervision: { etiqueta: "supervisión", insignia: "👁 Supervisión", volver: "supervision.html", pantalla: "Supervisión" },
            coordinacion: { etiqueta: "coordinación", insignia: "👁 Coordinación", volver: "coordinacion.html", pantalla: "Coordinación" },
        };
        let observaDesde = OBSERVA_DESDE.supervision;
        let activePlayerId = null;
        // Con qué color puede mover activePlayerId: "w", "b" o "both" (los dos). Solo
        // importa mientras activePlayerId no sea null — el profesor siempre puede mover
        // cualquier color. Permite, por ejemplo, que un alumno juegue con blancas contra
        // el profesor en vivo delante de toda la clase, sin poder tocar las piezas negras.
        let activePlayerColor = "both";
        let presenceChannel = null;
        // Profesor: de qué alumno está mirando la partida de práctica en grande (ver
        // «La partida de UN alumno, en grande»). Viaja en su presencia, así que al
        // cerrar la pestaña se va solo: el alumno nunca se queda con un «te está
        // mirando» de alguien que ya no está.
        let mirandoA = null;
        let engineEnabled = false;
        let engineRequestId = 0;

        function setStatus(text) {
            document.getElementById("status-banner").textContent = text;
            // En el control remoto la franja de estado no se ve: se repite en su panel.
            if (modoControl) document.getElementById("control-estado").textContent = text;
        }

        function updateTurnIndicator() {
            // El turno de la posición que se VE: si el profe está mostrando una
            // jugada anterior o una variante, es el de esa, no el de la partida.
            const g = board.viewGame || board.game;
            const turn = g.turn() === "w" ? "Blancas" : "Negras";
            let text = `Turno: ${turn}`;
            if (g.in_checkmate && g.in_checkmate()) text = `Jaque mate — ganan ${turn === "Blancas" ? "Negras" : "Blancas"}`;
            else if (g.in_check && g.in_check()) text += " · ¡Jaque!";
            else if (g.in_draw && g.in_draw()) text = "Tablas";
            document.getElementById("turn-indicator").textContent = text;
        }

        function canMoveNow() {
            if (isTeacher) return true;
            if (activePlayerId !== profile.id) return false;
            return activePlayerColor === "both" || activePlayerColor === board.game.turn();
        }

        /* Con un solo color, la base (protect_game_state_teacher_columns) deja
           jugar de a una jugada: agregar la suya o deshacer la suya. Deshacer la
           del otro color o «Jugar desde aquí» (cortar la partida) se rechaza, así
           que esos botones no se le ofrecen. */
        function puedeReescribirPartida() {
            if (isTeacher) return true;
            return activePlayerId === profile.id && activePlayerColor === "both";
        }

        function canUndoNow() {
            if (puedeReescribirPartida()) return canMoveNow();
            if (activePlayerId !== profile.id) return false;
            // La última jugada es suya cuando ahora le toca al otro color.
            return board.moves().length > 0 && board.game.turn() !== activePlayerColor;
        }

        /* Al recorrer la partida hacia atrás «Deshacer» no se QUITA de la barra
           (hidden): se queda ocupando su lugar y solo no se ve (invisible, que
           además lo saca del Tab y del lector). Quitarlo reacomodaba la fila y
           los botones de las ventanas saltaban de lugar con cada ◀. Ver «La barra
           del tablero, de solo iconos» en docs/decisiones/clase-en-vivo.md. */
        function updateUndoButton() {
            const btn = document.getElementById("undo-move-btn");
            btn.classList.toggle("hidden", !canUndoNow());
            btn.classList.toggle("invisible", board.isViewingHistory());
        }

        // ---------- Pestañas del profesor (Mi plan/Táctica/Entrenamientos/Preguntar/Practicar) ----------
        // Un solo panel visible a la vez, para no obligar a hacer scroll por una barra
        // lateral con los 5 a la vez. Se recuerda la última pestaña abierta en este navegador.
        // El motor y los alumnos conectados NO son pestañas: van siempre a la vista.
        const TEACHER_TAB_KEY = "sesion_teacher_tab_v1";
        /* El orden manda dos cosas: el de los botones de arriba y, sobre todo, CUÁL SE
           ABRE la primera vez (TEACHER_TABS[0]). Para quien entra por primera vez eso
           es "Mi plan": lo que va a dar. Después se recuerda la última que usó. */
        const TEACHER_TABS = ["plan", "tactica", "tipos", "preguntar", "practicar"];
        const TEACHER_TAB_ACTIVE = "teacher-tab-btn text-xs font-semibold px-3 py-2 rounded-lg transition-colors bg-accent-500 text-brand-900";
        const TEACHER_TAB_INACTIVE = "teacher-tab-btn text-xs font-semibold px-3 py-2 rounded-lg transition-colors bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-700 dark:text-brand-200";

        function activateTeacherTab(tab) {
            if (!TEACHER_TABS.includes(tab)) tab = TEACHER_TABS[0];
            document.querySelectorAll(".teacher-tab-btn").forEach((btn) => {
                const active = btn.dataset.tab === tab;
                btn.className = active ? TEACHER_TAB_ACTIVE : TEACHER_TAB_INACTIVE;
                btn.setAttribute("aria-selected", active ? "true" : "false");
            });
            document.querySelectorAll("[data-tab-panel]").forEach((panel) => {
                panel.classList.toggle("hidden", panel.dataset.tabPanel !== tab);
            });
            try { localStorage.setItem(TEACHER_TAB_KEY, tab); } catch (e) {}
            if (tab === "tipos") pintarEntrenos();
        }

        /* «Alumnos conectados» ya no es una pestaña: va siempre a la vista. Lo que
           antes la abría (dar el turno, anotar, elegir al azar) solo tiene que
           acercarla, sin cambiar la pestaña que el profe tenga abierta. */
        function mostrarPanelAlumnos() {
            const panel = document.getElementById("students-panel");
            if (panel && panel.checkVisibility && panel.checkVisibility()) panel.scrollIntoView({ block: "nearest" });
        }

        document.querySelectorAll(".teacher-tab-btn").forEach((btn) => {
            btn.addEventListener("click", () => {
                activateTeacherTab(btn.dataset.tab);
                if (btn.dataset.tab === "tactica") ensureTacticsLoaded();
            });
        });

        /* ---------- El modo sencillo ----------
           Catorce controles delante, con la clase mirando, es demasiado para la
           primera clase. En modo sencillo se ve lo que hace falta para darla: el
           tablero (el grupo «El tablero — lo ve toda la clase»), el motor, los
           alumnos conectados y «Mi plan». Táctica, Entrenamientos, Preguntar,
           Practicar y el grupo «Tu material» quedan detrás de «Ver todas las
           herramientas».

           Arranca en modo sencillo SOLO quien lleva menos de tres clases dadas: a
           quien ya da clases no se le mueve nada de lugar. Tres y no una porque
           la clase se registra al empezar (ver abrirClaseSiHaceFalta): con «ninguna»,
           recargar la página a mitad de la primera clase le cambiaría la pantalla
           en plena clase. Lo que uno elija con el botón se recuerda en el aparato
           (localStorage), como la pestaña abierta, y desde ahí manda sobre la
           cuenta de clases. */
        const MODO_SENCILLO_KEY = "sesion_modo_sencillo_v1";
        const CLASES_PARA_TODAS_LAS_HERRAMIENTAS = 3;
        const TABS_AVANZADAS = ["tactica", "tipos", "preguntar", "practicar"];
        let modoSencillo = false;

        function aplicarModoSencillo(activo) {
            modoSencillo = activo;
            // «Tu material» es lo único de su tarjeta: se guarda la tarjeta entera.
            document.getElementById("toolbar-material").hidden = activo;
            document.getElementById("teacher-toolbar").hidden = activo;
            TABS_AVANZADAS.forEach((t) => { document.getElementById("teacher-tab-" + t).hidden = activo; });
            // Si la pestaña que estaba abierta se escondió, se vuelve a «Mi plan».
            const abierta = document.querySelector('.teacher-tab-btn[aria-selected="true"]');
            if (activo && abierta && TABS_AVANZADAS.includes(abierta.dataset.tab)) activateTeacherTab(TEACHER_TABS[0]);
            document.getElementById("modo-sencillo-btn").textContent = activo
                ? "🧰 Ver todas las herramientas" : "🪶 Volver al modo sencillo";
            document.getElementById("modo-sencillo-nota").textContent = activo
                ? "Modo sencillo: el tablero, el motor, tus alumnos y tu plan. Táctica, Entrenamientos, Preguntar, Practicar y tu material están a un clic."
                : "";
        }

        async function arrancarModoSencillo() {
            let guardado = null;
            try { guardado = localStorage.getItem(MODO_SENCILLO_KEY); } catch (e) {}
            if (guardado === "1" || guardado === "0") { aplicarModoSencillo(guardado === "1"); return; }
            // Sin preferencia: ¿cuántas clases lleva? Se cuenta en la base, sin
            // bajarse ninguna fila. Si no se puede saber, todas las herramientas.
            const { count, error } = await sb.from("class_sessions")
                .select("id", { count: "exact", head: true }).eq("created_by", session.user.id);
            aplicarModoSencillo(!error && typeof count === "number" && count < CLASES_PARA_TODAS_LAS_HERRAMIENTAS);
        }

        document.getElementById("modo-sencillo-btn").addEventListener("click", () => {
            aplicarModoSencillo(!modoSencillo);
            try { localStorage.setItem(MODO_SENCILLO_KEY, modoSencillo ? "1" : "0"); } catch (e) {}
        });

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

        if (document.getElementById("comentar-guardar-btn")) {
            document.getElementById("comentar-guardar-btn").addEventListener("click", () => guardarComentario(false));
            document.getElementById("comentar-quitar-btn").addEventListener("click", () => guardarComentario(true));
        }

        function updateHistoryControls() {
            const viewing = board.isViewingHistory();
            const controls = document.getElementById("history-controls");
            controls.classList.toggle("hidden", !viewing);
            controls.classList.toggle("flex", viewing);
            document.getElementById("history-fork-btn").classList.toggle("hidden", !(viewing && canMoveNow() && puedeReescribirPartida()));
            updateUndoButton();
        }

        document.getElementById("history-live-btn").addEventListener("click", () => {
            board.viewLive();
            renderMoveList();
            transmitirVista();
        });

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

        // ---------- Estado compartido del tablero (posición, flechas, control cedido) ----------
        /* De qué va la clase ahora, para los capítulos de la grabación
           (clase-llamada.js lo mira cada segundo mientras graba). Gana lo más
           puntual: una diapositiva, la práctica, la tanda, el calentamiento o el
           tiempo para pensar tapan al tablero mientras duran; sin nada de eso, el
           tema es la posición de la que partió la partida (una posición nueva es
           un capítulo; una jugada, no). `clave` decide si cambió; `texto` es el
           nombre del capítulo. */
        function temaDeLaClase() {
            try {
                if (typeof presentacionActual !== "undefined" && presentacionActual && presentacionActual.deck) {
                    const n = presentacionActual.n;
                    const d = presentacionDatos && Array.isArray(presentacionDatos.diapositivas) ? presentacionDatos.diapositivas[n - 1] : null;
                    const titulo = d && d.titulo && !/^Diapositiva \d+$/.test(d.titulo) ? ": " + d.titulo : "";
                    return { clave: "diapositiva:" + presentacionActual.deck + ":" + n, texto: "Diapositiva " + n + titulo };
                }
                if (typeof formacionActual !== "undefined" && formacionActual) {
                    return { clave: "practica:" + (formacionActual.id || formacionActual.titulo), texto: "Práctica" + (formacionActual.titulo ? ": " + formacionActual.titulo : "") };
                }
                if (typeof tandaActual !== "undefined" && tandaActual) {
                    return { clave: "tanda:" + tandaActual.at, texto: "Tanda de ejercicios" + (tandaActual.titulo ? ": " + tandaActual.titulo : "") };
                }
                if (typeof calentamientoActual !== "undefined" && calentamientoActual) {
                    return { clave: "calentamiento:" + calentamientoActual.at, texto: "Calentamiento" + (calentamientoActual.titulo ? ": " + calentamientoActual.titulo : "") };
                }
                if (pensarActual && PreguntaClase.estadoPensar(pensarActual)) {
                    const que = String(pensarActual.texto || "").trim();
                    return { clave: "pensar:" + pensarActual.at, texto: "Tiempo para pensar" + (que ? ": " + que : "") };
                }
                const inicio = board.startFen || "";
                return { clave: "posicion:" + inicio, texto: inicio ? "Posición nueva en el tablero" : "Partida desde la posición inicial" };
            } catch (e) { return null; }
        }

        function applyGameStateRow(row) {
            // Lo que había ANTES, leído del propio tablero: así la jugada que acaba de
            // hacer este mismo navegador vuelve como eco idéntico y no se anuncia dos veces.
            // En modo libre el tablero del profesor es la posición que está armando,
            // no la de la clase: compararla con lo que llega anunciaría cambios falsos.
            const editando = isTeacher && board.freeMode;
            const antes = primerEstadoCargado && !editando ? { inicio: board.startFen || "", jugadas: board.moves() } : null;
            primerEstadoCargado = true;
            // Mientras el profesor arma una posición a mano, el eco de Realtime (una
            // flecha, un cambio de control) no puede borrarle lo que lleva armado:
            // "Aplicar" la transmite y "Cancelar" vuelve a leer el estado de la base.
            const primeraVez = !antes && !editando;
            const vistaAntes = JSON.stringify(board.currentView());
            llamadaSesion = row.llamada_sesion || null;
            llamadaModo = row.llamada_modo || "turno";
            llamadaGrabando = Boolean(row.llamada_grabando);
            llamadaGrupos = row.llamada_grupos || null;
            if (llamada) llamada.estado(llamadaAbierta(), llamadaModo, llamadaGrabando, llamadaGrupos);
            if (!editando) board.loadMoves(row.moves || [], row.start_fen);
            /* Quien sigue la clase ve lo que mira el profe. El profe, en cambio, ya
               tiene su vista en el tablero: solo la retoma al cargar la página (la
               suya propia de antes de recargar), no con cada eco. */
            vistaRecibida = row.vista || null;
            // El proyector y el control remoto siguen lo que mira el profe, como un alumno.
            if ((!isTeacher || modoProyector || modoControl) && !editando) {
                board.showView(row.vista || null);
                if (modoControl) ultimaVistaEnviada = JSON.stringify(board.currentView());
            }
            else if (isTeacher && primeraVez && row.vista) {
                board.showView(row.vista);
                ultimaVistaEnviada = JSON.stringify(board.currentView());
            }
            const vistaCambio = JSON.stringify(board.currentView()) !== vistaAntes;
            board.setMarks(row.arrows || [], row.circles || []);
            // Ocultar piezas es una herramienta del profesor sobre el tablero de LOS ALUMNOS:
            // en su propio tablero el profesor siempre las ve, aunque la columna esté en true.
            const ocultabaAntes = board.piecesHidden;
            board.setPiecesHidden(!isTeacher && !!row.pieces_hidden);
            lastPiecesHidden = !!row.pieces_hidden;
            if (claseAcc) {
                if (!editando) claseAcc.anunciarCambio(antes, { inicio: row.start_fen || "", jugadas: row.moves || [] });
                // Al cargar (`antes` nulo) solo se anota lo que ya estaba dibujado.
                if (!isTeacher && marcasDelProfe) {
                    const marcas = marcasDelProfe(row.arrows, row.circles, !antes);
                    if (marcas) claseAcc.decir(marcas);
                }
                if (!isTeacher && antes && vistaCambio) {
                    claseAcc.decir((describirVista(vistaQueSeVe()) || "Tu profe volvió a la posición de la partida.")
                        + " Escribe \"posición\" para oírla.");
                }
                if (!isTeacher && ocultabaAntes !== board.piecesHidden) {
                    claseAcc.decir(board.piecesHidden
                        ? "Tu profe ocultó las piezas: ahora hay que ver el tablero de memoria."
                        : "Tu profe volvió a mostrar las piezas. Escribe \"posición\" para oírla.");
                }
            }
            activePlayerId = row.active_player_id || null;
            activePlayerColor = row.active_player_color || "both";
            comentariosClase = row.comentarios && typeof row.comentarios === "object" ? row.comentarios : {};
            if (!esObservador) pintarElegido(row.elegido || null);
            pintarPensar(row.pensar || null);
            pintarEncuesta(row.encuesta || null);
            pintarCalentamiento(row.calentamiento || null);
            pintarTanda(row.tanda_calentamiento || null);
            pintarEquipos(row.equipos || null);
            pintarPodio(row.podio || null);
            pintarPresentacion(row.presentacion || null);
            pintarPlanilla(row.planilla || null);
            pintarFormacion(row.practica || null);
            pintarSticker(row.sticker || null);
            pintarReloj(row.reloj || null);
            if (isTeacher) { cargarPracticasDeFormacion(); cargarRelojProfe(); }
            updateTurnIndicator();
            updateAccessForRole();
            renderMoveList();
            pintarVistaDelProfe();
            pintarJugadasACiegas();
            renderStudentsList();
            updateHideBoardBtn();
            if (isTeacher) updateEngineEval();
            // La lección del curso ya NO viaja por game_state: es del profesor y solo él la
            // ve (ver abrirLeccionLocal). Lo único que queda por hacer con esas dos columnas
            // es dejarlas en null la primera vez, para que a nadie que siga con la página
            // anterior cargada le quede una lección abierta de cuando sí se compartían.
            if (isTeacher && (row.shown_curso || row.shown_leccion)) limpiarLeccionCompartida();
        }

        // Se llama como mucho una vez por carga: el update dispara su propio eco de Realtime,
        // y sin la marca ese eco volvería a entrar aquí con la fila vieja en el camino.
        let limpiandoLeccionCompartida = false;
        async function limpiarLeccionCompartida() {
            if (limpiandoLeccionCompartida) return;
            limpiandoLeccionCompartida = true;
            await sb.from("game_state").update({ shown_curso: null, shown_leccion: null }).eq("id", myGameStateId);
        }

        function updateAccessForRole() {
            // Quien supervisa no tiene control que calcular, y el mensaje de alumno le
            // pisaba el suyo («Estás mirando la clase de…») con cada jugada.
            if (isTeacher || esObservador) return;
            const hasControl = activePlayerId === profile.id;
            const colorLabel = activePlayerColor === "w" ? "blancas" : activePlayerColor === "b" ? "negras" : null;
            const myColorTurn = !hasControl || activePlayerColor === "both" || activePlayerColor === board.game.turn();
            // Mientras el profe muestra otra posición, una jugada del alumno sería
            // sobre la que ve y no sobre la partida: se espera a que vuelva.
            const profeMuestraOtra = board.isViewingHistory();
            board.setInteractive(hasControl && myColorTurn && !profeMuestraOtra);
            let text = "Bienvenido a la clase. Verás el tablero moverse en vivo mientras el profesor juega.";
            if (hasControl) {
                text = colorLabel
                    ? ("¡El profesor te dio el control con " + colorLabel + "! " + (myColorTurn ? "Ya puedes mover." : "Espera a que le toque a tu color."))
                    : "¡El profesor te dio el control del tablero! Ya puedes mover piezas.";
                if (profeMuestraOtra) text = "Tienes el control, pero tu profe está mostrando otra posición: cuando vuelva a la partida, vas a poder mover.";
            }
            /* Se llama con CADA jugada del profe, y la franja es una región viva:
               reescribirla con el mismo «Bienvenido a la clase…» lo hacía decir otra
               vez en cada jugada, encima del aviso de la jugada. Solo si cambió. */
            if (document.getElementById("status-banner").textContent !== text) setStatus(text);
        }

        // ---------- Tener un curso a mano mientras se da la clase (solo el profesor) ----------
        // La lección se abre SOLO en la pantalla del profesor — es material suyo para dar la
        // clase, como el PDF, no algo que la clase reciba: el temario entero delante lo
        // adelanta al alumno y le regala las respuestas de los ejercicios de la lección. Lo
        // que la clase sí recibe es cada posición que el profesor decide mandarle al tablero
        // con el botón de su diagrama (ver vigilarPosicionesDeLaLeccion).
        //
        // Antes esto se sincronizaba por game_state.shown_curso/shown_leccion y lo veían
        // todos; esas dos columnas quedaron sin uso (no se borran de la tabla: una columna
        // de más no molesta a nadie y quitarla obligaría a una migración para nada).
        //
        // El contenido no viaja por Supabase: se pide directo a cursos/protegido/<curso>.html,
        // igual que hace js/curso-academia.js con el panel de Academia. ----------
        const CLASS_LESSON_CATALOG = [
            { slug: "fundamentos-del-ajedrez", titulo: "Fundamentos del Ajedrez" },
            { slug: "aperturas-y-defensas", titulo: "Aperturas y Defensas" },
            { slug: "calculo-y-visualizacion", titulo: "Cálculo y Visualización" },
            { slug: "estrategia-y-tactica", titulo: "Estrategia y Táctica" },
            { slug: "desequilibrios-de-material", titulo: "Desequilibrios de material" },
            { slug: "rompe-el-estancamiento", titulo: "Rompe el estancamiento" },
            { slug: "ganar-con-poco", titulo: "Ganar con poco" },
            { slug: "cambiar-o-no-cambiar", titulo: "Cambiar o no cambiar" },
            { slug: "ideas-que-ganan-partidas", titulo: "Ideas que ganan partidas" },
            { slug: "los-cimientos-del-ajedrez", titulo: "Los cimientos del ajedrez" },
            { slug: "una-clase-al-dia", titulo: "Una clase al día" },
            { slug: "finales-practicos", titulo: "Finales Prácticos" },
            { slug: "el-mapa-de-los-finales", titulo: "El mapa de los finales" },
            { slug: "estrategia-en-el-final", titulo: "Estrategia en el final" },
            { slug: "partidas-modelo", titulo: "Partidas modelo del ajedrez moderno" },
            { slug: "preparacion-para-torneos", titulo: "Preparación para Torneos" },
        ];
        // Los escondidos (js/cursos-ocultos.js) no se ofrecen en clase: el worker no se los sirve.
        if (window.CursosOcultos) {
            for (let i = CLASS_LESSON_CATALOG.length - 1; i >= 0; i--) {
                if (CursosOcultos.es(CLASS_LESSON_CATALOG[i].slug)) CLASS_LESSON_CATALOG.splice(i, 1);
            }
        }
        const leccionesPorCurso = {}; // slug -> [{titulo}, ...] en caché, una vez pedidas

        // Un <details> de nivel superior (con su propio <summary>) es una lección; se
        // ignoran los que están anidados dentro de otro <details> (por ejemplo, alguna
        // aclaración interna de un cuestionario) — mismo filtro que usa curso-academia.js.
        function detallesDeLeccion(root) {
            return Array.from(root.querySelectorAll("details")).filter((d) =>
                !(d.parentElement && d.parentElement.closest("details")) && d.querySelector(":scope > summary")
            );
        }

        async function fetchLeccionesDeCurso(slug) {
            if (leccionesPorCurso[slug]) return leccionesPorCurso[slug];
            if (window.SesionCursos) await SesionCursos.renovar(); // la cookie que mira worker.js, con la sesión de ahora (no la del arranque, que vence en una hora)
            const r = await fetch("cursos/protegido/" + slug + ".html", { credentials: "same-origin" });
            if (!r.ok) throw new Error("no_content");
            const html = await r.text();
            const temp = document.createElement("div");
            temp.innerHTML = html;
            const detalles = detallesDeLeccion(temp);
            const lecciones = detalles.map((d) => (d.querySelector(":scope > summary").textContent || "").replace(/\s+/g, " ").trim());
            leccionesPorCurso[slug] = lecciones;
            return lecciones;
        }

        // Se llama desde init() una vez que isTeacher ya quedó resuelto (ver más abajo). Vivía
        // como "if (isTeacher) {...}" a nivel superior del script, y por eso nunca se ejecutaba:
        // ese código corre al analizar el <script>, antes de que init() — que es quien recién
        // consulta la sesión y el perfil — llegue a fijar isTeacher. Con isTeacher siempre en su
        // valor inicial (false), el botón "📚 Curso" no tenía ningún oyente de clic: no pasaba
        // nada al presionarlo, para cualquier profesor, siempre.
        function setupTeacherLessonTools() {
            const cursoSelect = document.getElementById("lesson-curso-select");
            const leccionSelect = document.getElementById("lesson-leccion-select");
            const panelMsg = document.getElementById("lesson-picker-msg");
            CLASS_LESSON_CATALOG.forEach((c) => {
                const opt = document.createElement("option"); opt.value = c.slug; opt.textContent = c.titulo;
                cursoSelect.appendChild(opt);
            });

            async function refreshLeccionOptions() {
                leccionSelect.innerHTML = '<option value="">Cargando…</option>';
                panelMsg.textContent = "";
                try {
                    const lecciones = await fetchLeccionesDeCurso(cursoSelect.value);
                    leccionSelect.innerHTML = "";
                    lecciones.forEach((titulo, i) => {
                        const opt = document.createElement("option"); opt.value = String(i + 1); opt.textContent = titulo;
                        leccionSelect.appendChild(opt);
                    });
                } catch (e) {
                    leccionSelect.innerHTML = "";
                    panelMsg.textContent = "No se pudo cargar el temario de este curso.";
                }
            }

            cursoSelect.addEventListener("change", refreshLeccionOptions);

            document.getElementById("toggle-lesson-btn").addEventListener("click", () => {
                const panel = document.getElementById("lesson-picker-panel");
                const active = panel.classList.contains("hidden");
                panel.classList.toggle("hidden", !active);
                document.getElementById("board-edit-panel").classList.add("hidden"); // no los dos a la vez
                document.getElementById("pdf-panel").classList.add("hidden");
                document.getElementById("archivos-panel").classList.add("hidden");
                if (active && leccionSelect.options.length === 0) refreshLeccionOptions();
            });
            document.getElementById("lesson-picker-close-btn").addEventListener("click", () => {
                document.getElementById("lesson-picker-panel").classList.add("hidden");
            });

            document.getElementById("lesson-show-btn").addEventListener("click", () => {
                const slug = cursoSelect.value, n = parseInt(leccionSelect.value, 10);
                if (!slug || !n) { panelMsg.textContent = "Elige un curso y un tema."; return; }
                panelMsg.textContent = "";
                abrirLeccionLocal(slug, n);
            });
            document.getElementById("lesson-hide-btn").addEventListener("click", cerrarLeccionLocal);
            document.getElementById("class-lesson-hide-btn").addEventListener("click", cerrarLeccionLocal);

            // ---------- Leer un PDF en clase + reconocer sus diagramas (ver js/pdf-diagramas.js) ----------
            // El módulo hace todo el trabajo de PDF/reconocimiento; acá solo se le indica qué
            // hacer con el FEN que arma: mandarlo al editor de tablero YA EXISTENTE (mismo
            // flujo de "✏️ Editar" con su paleta y su botón "Aplicar posición"), en vez de
            // reimplementar una segunda forma de aplicar una posición.
            if (window.PdfDiagramas) {
                window.PdfDiagramas.init({
                    onFenReady: (fen) => {
                        if (!board.freeMode) document.getElementById("toggle-free-mode-btn").click();
                        const ok = board.loadFreeModeFen(fen);
                        if (ok) {
                            syncEditPanelFromPosition();
                            setStatus("Diagrama cargado en el editor: revisa la posición, el turno y los enroques antes de aplicar.");
                        } else {
                            setStatus("No se pudo cargar el diagrama reconocido.");
                        }
                    },
                });
            }
        }

        // ---------- Jalar al tablero un PGN subido en Archivos (solo el profesor) ----------
        // Misma tabla "archivos_pgn" de partidas.html: se listan solo las del propio
        // profesor (la RLS ya aísla por profesor_id, pero acá además no tiene sentido
        // ofrecer el archivo de otro). Las tres acciones —Cargar, Preguntar, Practicar—
        // mandan la posición de SALIDA del PGN, nunca la final: "Cargar" pasaba antes por
        // board.loadMoves() con la línea entera, y eso dejaba a la clase viendo de una
        // el desenlace del ejercicio (jaque mate incluido) apenas se elegía el archivo, sin
        // haber jugado ni una jugada delante de nadie. Ahora las tres pasan por
        // aplicarPosicionEnClase(), como cualquier otra puerta que pone una posición en el
        // tablero: la clase arranca de la posición inicial, sin variantes de una línea
        // anterior colgando, y la línea se juega en vivo desde ahí, jugada por jugada, con
        // el mismo mecanismo de cualquier partida (onMove → pushBoardState()).
        let archivosPanelCargados = false;

        /* ---------- "Ver todas las posiciones": Archivos y Táctica ----------
           Las dos listas de material del profesor —los PGN que subió en Archivos y los
           ejercicios de Táctica— traen la posición de cada fila escondida detrás de su
           propio "👁 Vista previa", y el rótulo de la fila no dice NADA de ella:
           "Position 4, 1 Move" o "3. ELO 1397" no distinguen un mate en dos de un final
           de torre. Así que para encontrar cuál dar había que abrir y cerrar de a una,
           con la clase delante — que es justo lo que se pidió poder dejar de hacer.

           El interruptor las destapa todas, y con él encendido cada fila NACE destapada:
           al cambiar de tema, de dificultad o de carpeta no hay que volver a apretarlo,
           que es lo que hace que sirva para buscar. Se recuerda en el APARATO
           (localStorage), como el tema o la clase elegida: es de cómo se está mirando la
           lista, no de quién mira. Y abrirlas una por una se sigue pudiendo, porque el
           interruptor decide con qué estado nace cada fila y no le impone el suyo
           después: con todas destapadas se puede cerrar la que estorba, y al revés.

           Cada lista recuerda lo suyo, con su propia clave: son de tamaños muy distintos
           —cientos de archivos contra treinta y pico de ejercicios— y encender en una no
           tiene por qué encender en la otra.

           EL TABLERO SE DIBUJA CUANDO LA FILA ENTRA EN PANTALLA, no al destaparla ni
           todas de golpe, y esas son las dos fallas que este observador evita:

           - Dibujar las 34 de una tanda de táctica —o los cientos de PGN de un profesor—
             en el mismo cuadro son miles de casillas de una vez: el panel se queda
             congelado unos segundos en medio de la clase, sin dar ningún error.
           - Y el tamaño de la pieza se mide sobre la casilla YA renderizada (ver
             renderTacticsPreviewBoard y sizePieces de js/article-example-board.js), así
             que dentro de una carpeta cerrada —un <details>— esa medida es CERO y el
             tablero saldría con las piezas del tamaño que no era. Con el observador, lo
             que está guardado en una carpeta se dibuja al abrirla, ya medible. */
        function crearVistaPreviaLote(clave) {
            const dibujos = new WeakMap(); // recuadro → la función que pinta su tablero
            let filas = [];                // las de la lista que se está mirando
            let controles = [];            // repintar el rótulo del interruptor
            let observador = null;

            function encendido() {
                try { return localStorage.getItem(clave) === "1"; } catch (e) { return false; }
            }
            function guardar(v) {
                // En modo privado esto puede fallar: la lista funciona igual, solo que no
                // se acuerda de cómo quedó.
                try { if (v) localStorage.setItem(clave, "1"); else localStorage.removeItem(clave); } catch (e) {}
            }
            function dibujar(wrap) {
                if (wrap.dataset.rendered) return;
                const pintar = dibujos.get(wrap);
                if (!pintar) return;
                wrap.dataset.rendered = "1";
                pintar(wrap);
            }
            function mirar(wrap) {
                if (wrap.dataset.rendered) return;
                // Sin IntersectionObserver se dibuja y ya: tarda más, pero no deja a nadie
                // con un recuadro destapado y vacío.
                if (typeof IntersectionObserver !== "function") { dibujar(wrap); return; }
                if (!observador) {
                    observador = new IntersectionObserver((entradas) => {
                        entradas.forEach((e) => {
                            if (!e.isIntersecting) return;
                            observador.unobserve(e.target);
                            dibujar(e.target);
                        });
                    }, { rootMargin: "300px" }); // un poco antes de que asome, para que no se vea aparecer
                }
                observador.observe(wrap);
            }
            function abrir(fila, abierta) {
                fila.wrap.classList.toggle("hidden", !abierta);
                fila.btn.textContent = abierta ? "🙈 Ocultar" : "👁 Vista previa";
                fila.btn.setAttribute("aria-expanded", String(abierta));
                if (abierta) mirar(fila.wrap);
            }

            return {
                /* Al repintar la lista —otro tema, otra dificultad, recargar los archivos—
                   las filas de antes cuelgan de nodos que ya no están en la página:
                   dejarlas registradas haría que el interruptor destapara tableros que no
                   se ven y que el observador siguiera mirando lo que se fue. */
                reiniciar() {
                    if (observador) { observador.disconnect(); observador = null; }
                    filas = [];
                    controles = [];
                },
                registrar(wrap, btn, pintar) {
                    dibujos.set(wrap, pintar);
                    const fila = { wrap: wrap, btn: btn };
                    filas.push(fila);
                    btn.setAttribute("aria-expanded", "false");
                    btn.addEventListener("click", () => abrir(fila, wrap.classList.contains("hidden")));
                    if (encendido()) abrir(fila, true);
                },
                /* El interruptor de la lista. Dice lo que va a pasar al apretarlo —no el
                   estado en que está— igual que el "🙈 Ocultar" de cada fila. */
                control() {
                    const btn = document.createElement("button");
                    btn.type = "button";
                    const pintarse = () => {
                        const v = encendido();
                        btn.textContent = v ? "🙈 Ocultar las posiciones" : "👁 Ver todas las posiciones";
                        btn.title = v
                            ? "Volver a esconder las posiciones y abrirlas una por una"
                            : "Destapar la posición de todas las filas de esta lista, para buscar a ojo la que vas a dar";
                        btn.className = "shrink-0 text-xs font-semibold px-2 py-1 rounded-lg transition-colors " + (v
                            ? "bg-accent-500 hover:bg-accent-600 text-brand-900"
                            : "bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-700 dark:text-brand-200");
                    };
                    btn.addEventListener("click", () => {
                        const v = !encendido();
                        guardar(v);
                        controles.forEach((f) => f());
                        filas.forEach((fila) => abrir(fila, v));
                    });
                    controles.push(pintarse);
                    pintarse();
                    return btn;
                },
            };
        }

        const vistaPreviaArchivos = crearVistaPreviaLote("sesion_vista_previa_archivos_v1");
        const vistaPreviaTactica = crearVistaPreviaLote("sesion_vista_previa_tactica_v1");
        const vistaPreviaPlan = crearVistaPreviaLote("sesion_vista_previa_plan_v1");

        // La posición de SALIDA del PGN (antes de sus jugadas), no la final: es la que
        // identifica al ejercicio ("de qué posición se trata") y la que usan las tres
        // acciones —Cargar, Preguntar, Practicar— para mandar la clase a la misma línea de
        // salida. No se guarda en la fila (solo fen_final vive en la base, ver
        // partidas.html): sale del propio PGN, que ya se tiene en memoria.
        function archivoStartFen(a) {
            const game = new Chess();
            if (!game.load_pgn(a.pgn, { sloppy: true })) return null;
            const headers = typeof game.header === "function" ? game.header() : {};
            return headers.FEN || new Chess().fen();
        }

        function renderArchivoPanelItem(a) {
            const li = document.createElement("li");
            li.className = "bg-brand-50 dark:bg-brand-950 rounded-lg px-3 py-2";
            const info = document.createElement("div");
            info.className = "min-w-0";
            const title = document.createElement("p");
            title.className = "text-sm font-semibold text-brand-800 dark:text-white truncate";
            title.textContent = a.titulo;
            const meta = document.createElement("p");
            meta.className = "text-xs text-brand-450 dark:text-brand-350";
            meta.textContent = (a.move_count ? a.move_count + " jugadas" : "Posición") + " · " + a.nombre_archivo;
            info.append(title, meta);
            li.appendChild(info);

            // Mismo patrón que la lista de Táctica: vista previa opcional (el tablero se
            // dibuja recién al destaparla, porque su tamaño se mide sobre la casilla ya
            // renderizada) y tres acciones — cargar la línea completa, preguntarla o
            // mandarla a practicar contra el motor.
            const actions = document.createElement("div");
            actions.className = "flex items-center flex-wrap gap-1.5 mt-2";
            const previewBtn = document.createElement("button");
            previewBtn.type = "button";
            previewBtn.className = "text-xs font-semibold px-2 py-1 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-700 dark:text-brand-200 transition-colors";
            previewBtn.textContent = "👁 Vista previa";
            const loadBtn = document.createElement("button");
            loadBtn.type = "button";
            loadBtn.className = "text-xs font-semibold px-2 py-1 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-700 dark:text-brand-200 transition-colors";
            loadBtn.textContent = "📥 Cargar";
            loadBtn.title = "Cargar la posición inicial de esta línea en el tablero, para jugarla en vivo con la clase";
            const askBtn = document.createElement("button");
            askBtn.type = "button";
            askBtn.className = "text-xs font-semibold px-2 py-1 rounded-lg bg-accent-500 hover:bg-accent-600 text-brand-900 transition-colors";
            askBtn.textContent = "❓ Preguntar";
            askBtn.title = "Enviar la posición de salida a la clase como pregunta";
            const practiceBtn = document.createElement("button");
            practiceBtn.type = "button";
            practiceBtn.className = "text-xs font-semibold px-2 py-1 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-700 dark:text-brand-200 transition-colors";
            practiceBtn.textContent = "🎯 Practicar";
            practiceBtn.title = "Que los alumnos practiquen esta posición contra el motor";
            actions.append(previewBtn, loadBtn, askBtn, practiceBtn);
            li.appendChild(actions);

            const previewWrap = document.createElement("div");
            previewWrap.className = "hidden mt-2";
            li.appendChild(previewWrap);

            // Destaparla y dibujarla lo lleva el lote: así esta fila hace lo mismo
            // apretando su propio botón que cuando se destapan todas de una, y el
            // tablero se dibuja recién cuando la fila entra en pantalla —dentro de una
            // carpeta cerrada la casilla mide cero y la pieza saldría de otro tamaño—.
            vistaPreviaArchivos.registrar(previewWrap, previewBtn, () => {
                const fen = archivoStartFen(a);
                if (fen) renderTacticsPreviewBoard(previewWrap, fen);
                else previewWrap.textContent = "Ese PGN no se pudo interpretar.";
            });
            loadBtn.addEventListener("click", () => cargarArchivoEnClase(a));
            askBtn.addEventListener("click", () => askArchivoExercise(a));
            practiceBtn.addEventListener("click", () => practicarArchivoExercise(a));
            return li;
        }

        function renderArchivoPanelGrupo(nombre, lista) {
            const det = document.createElement("details");
            det.className = "border border-brand-200 dark:border-brand-700 rounded-lg overflow-hidden";
            det.open = !nombre; // "Sin carpeta" arranca abierta; las que tienen nombre, cerradas
            const summary = document.createElement("summary");
            summary.className = "cursor-pointer text-xs font-semibold text-brand-700 dark:text-brand-200 px-3 py-2 marker:text-accent-600";
            summary.textContent = (nombre ? "📁 " + nombre : "🗂️ Sin carpeta") + " (" + lista.length + ")";
            det.appendChild(summary);
            const ul = document.createElement("ul");
            ul.className = "space-y-2 px-2 pb-2";
            lista.forEach((a) => ul.appendChild(renderArchivoPanelItem(a)));
            det.appendChild(ul);
            return det;
        }

        // Las carpetas se ordenan en partidas.html; acá solo se agrupa lo que ya
        // quedó puesto, para que la lista se pueda recorrer aunque sean muchos PGN.
        async function refreshArchivosPanel() {
            const wrap = document.getElementById("archivos-panel-list");
            const emptyEl = document.getElementById("archivos-panel-empty");
            const msgEl = document.getElementById("archivos-panel-msg");
            const toolsEl = document.getElementById("archivos-panel-tools");
            msgEl.textContent = "";
            wrap.innerHTML = "";
            toolsEl.innerHTML = "";
            toolsEl.className = "";   // vacío no deja margen: la lista arranca pegada al aviso
            vistaPreviaArchivos.reiniciar();
            const { data, error } = await sb.from("archivos_pgn").select("*")
                .eq("profesor_id", session.user.id).order("created_at", { ascending: false });
            if (error) { msgEl.textContent = "No se pudo cargar tu lista de archivos."; return; }
            const archivos = data || [];
            emptyEl.classList.toggle("hidden", archivos.length > 0);
            // Sin archivos no se ofrece el interruptor: un control que no cambia nada.
            if (archivos.length) {
                const cuenta = document.createElement("p");
                cuenta.className = "text-xs text-brand-450 dark:text-brand-350 min-w-0 truncate";
                cuenta.textContent = archivos.length + (archivos.length === 1 ? " archivo" : " archivos");
                toolsEl.className = "flex items-center justify-between gap-2 mb-2";
                toolsEl.append(cuenta, vistaPreviaArchivos.control());
            }

            const porCarpeta = new Map(); // "" = sin carpeta
            archivos.forEach((a) => {
                const clave = a.carpeta || "";
                if (!porCarpeta.has(clave)) porCarpeta.set(clave, []);
                porCarpeta.get(clave).push(a);
            });
            const nombresCarpetas = [...porCarpeta.keys()].filter((c) => c !== "").sort((a, b) => a.localeCompare(b, "es"));
            nombresCarpetas.forEach((nombre) => wrap.appendChild(renderArchivoPanelGrupo(nombre, porCarpeta.get(nombre))));
            if (porCarpeta.has("")) wrap.appendChild(renderArchivoPanelGrupo(null, porCarpeta.get("")));

            archivosPanelCargados = true;
        }

        async function cargarArchivoEnClase(a) {
            const msgEl = document.getElementById("archivos-panel-msg");
            const fen = archivoStartFen(a);
            if (!fen) { msgEl.textContent = "Ese PGN no se pudo interpretar."; return; }
            const aviso = "Se cargó \"" + a.titulo + "\" en el tablero, desde su posición inicial — juega la línea en vivo con la clase.";
            if (!(await aplicarPosicionEnClase(fen, aviso))) return;
            document.getElementById("archivos-panel").classList.add("hidden");
        }

        // Envía la posición de SALIDA del PGN como pregunta — mismo mecanismo que
        // askTacticsExercise() más abajo (misma tabla game_state, misma tabla questions),
        // solo que la posición viene de un archivo subido en Archivos y no del banco de
        // Táctica. expectedPlies sale del propio move_count del archivo, con el mismo
        // tope de 6 que usa Táctica: sin tope, un PGN de 40 jugadas dejaría el campo de
        // "jugadas esperadas" con un número que nadie va a escribir de memoria.
        async function askArchivoExercise(a) {
            const msgEl = document.getElementById("archivos-panel-msg");
            const fen = archivoStartFen(a);
            if (!fen) { msgEl.textContent = "Ese PGN no se pudo interpretar."; return; }
            const expectedPlies = Math.max(1, Math.min(6, Math.ceil((a.move_count || 1) / 2)));
            if (!(await aplicarPosicionEnClase(fen))) return;
            document.getElementById("question-plies-input").value = expectedPlies;
            const { data, error } = await crearPregunta(fen, expectedPlies);
            if (error) { console.error(error); setStatus("No se pudo crear la pregunta: " + error.message); return; }
            document.getElementById("archivos-panel").classList.add("hidden");
            activateTeacherTab("preguntar");
            setStatus("Se envió \"" + a.titulo + "\" a la clase como pregunta.");
            computeEngineAnswer(data.id, fen, expectedPlies); // en segundo plano, no bloquea la pregunta
        }

        // Manda la posición de salida a practicar contra el motor — mismo insert que
        // start-practice-btn (misma tabla practice_sessions), pero con el fen del archivo
        // en vez de board.fen(): por eso pasa antes por aplicarPosicionEnClase(), que deja
        // el tablero de la clase mostrando la MISMA posición que los alumnos van a jugar.
        async function practicarArchivoExercise(a) {
            const msgEl = document.getElementById("archivos-panel-msg");
            const fen = archivoStartFen(a);
            if (!fen) { msgEl.textContent = "Ese PGN no se pudo interpretar."; return; }
            if (!(await aplicarPosicionEnClase(fen))) return;
            if (typeof PracticeEngine !== "undefined") PracticeEngine.preload();
            const { error } = await crearPractica(fen, selectedPracticeLevel);
            if (error) { console.error(error); setStatus("No se pudo iniciar la práctica: " + error.message); return; }
            document.getElementById("archivos-panel").classList.add("hidden");
            activateTeacherTab("practicar");
            setStatus("Práctica iniciada desde \"" + a.titulo + "\": los alumnos ya pueden jugar contra el motor.");
        }

        function setupArchivosTools() {
            document.getElementById("toggle-archivos-btn").addEventListener("click", () => {
                const panel = document.getElementById("archivos-panel");
                const active = panel.classList.contains("hidden");
                panel.classList.toggle("hidden", !active);
                document.getElementById("board-edit-panel").classList.add("hidden");
                document.getElementById("lesson-picker-panel").classList.add("hidden");
                document.getElementById("pdf-panel").classList.add("hidden");
                if (active && !archivosPanelCargados) refreshArchivosPanel();
            });
            document.getElementById("archivos-panel-close-btn").addEventListener("click", () => {
                document.getElementById("archivos-panel").classList.add("hidden");
            });
        }

        // Abre la lección en la pantalla del profesor y en ninguna otra: no toca Supabase,
        // así que no hay nada que un alumno pueda recibir. Solo el profesor tiene el botón
        // que llega hasta aquí, y el panel vive dentro de su columna del tablero.
        function cerrarLeccionLocal() {
            if (observadorDeLeccion) { observadorDeLeccion.disconnect(); observadorDeLeccion = null; }
            const bodyEl = document.getElementById("class-lesson-body");
            bodyEl.innerHTML = "";
            delete bodyEl.dataset.course;
            document.getElementById("class-lesson-msg").textContent = "";
            document.getElementById("class-lesson-panel").classList.add("hidden");
        }

        let observadorDeLeccion = null;
        async function abrirLeccionLocal(slug, n) {
            if (!isTeacher) return;
            cerrarLeccionLocal();
            const panel = document.getElementById("class-lesson-panel");
            const titleEl = document.getElementById("class-lesson-title");
            const msgEl = document.getElementById("class-lesson-msg");
            const bodyEl = document.getElementById("class-lesson-body");
            const catalogEntry = CLASS_LESSON_CATALOG.find((c) => c.slug === slug);
            panel.classList.remove("hidden");
            document.getElementById("class-lesson-hide-btn").classList.remove("hidden");
            titleEl.textContent = "📚 " + (catalogEntry ? catalogEntry.titulo : slug);
            msgEl.textContent = "Cargando…";
            try {
                if (window.SesionCursos) await SesionCursos.renovar(); // la cookie que mira worker.js, con la sesión de ahora (no la del arranque, que vence en una hora)
                const r = await fetch("cursos/protegido/" + slug + ".html", { credentials: "same-origin" });
                if (!r.ok) throw new Error("no_content");
                const html = await r.text();
                const temp = document.createElement("div");
                temp.innerHTML = html;
                const detalles = detallesDeLeccion(temp);
                const leccion = detalles[n - 1];
                if (!leccion) throw new Error("sin_leccion");
                leccion.open = true;
                bodyEl.dataset.course = slug;
                bodyEl.appendChild(leccion);
                if (window.Finales100) window.Finales100.init(bodyEl);
                if (window.CursoPartidas) window.CursoPartidas.init(bodyEl);
                document.dispatchEvent(new CustomEvent("curso:contenido", { detail: { body: bodyEl, curso: slug } }));
                vigilarPosicionesDeLaLeccion(bodyEl);
                msgEl.textContent = "";
            } catch (e) {
                msgEl.textContent = "No se pudo cargar esta lección.";
            }
        }

        // ---------- El botón que lleva una posición del curso al tablero de la clase ----------
        // Los visores del curso se construyen cuando se ven (los <details> cerrados esperan a
        // abrirse: el curso tiene más de 300 diagramas y construirlos todos de golpe frenaría
        // el celular), así que no alcanza con recorrer la lección una vez al inyectarla — el
        // botón se pone sobre lo que vaya apareciendo. Es el mismo patrón que ya usan
        // js/coordenadas-tablero.js y js/board-drag.js.
        //
        // El FEN NO se vuelve a sacar del archivo de datos: se lee del data-fen-actual que el
        // propio visor publica (ver publicarFen en js/finales-100.js y js/curso-partidas.js),
        // que es la posición que el profesor tiene delante — recorriendo la línea casi nunca
        // está en la primera, y mandar la inicial cuando él está explicando la jugada 12 es
        // exactamente el fallo que no avisa: se transmite una posición, solo que la que no era.
        //
        // Los diagramas FIJOS (.cp-static: un dibujo con su pie, sin línea que recorrer) no
        // tienen visor que publique nada, así que traen su FEN escrita en el propio HTML, en
        // el mismo data-fen-actual. Sin ella eran lo único de la lección que el profesor no
        // podía enseñarle a la clase, y eso no daba ningún error: simplemente no había botón.
        const VISORES_CON_POSICION = ".f100-viewer, .cp-viewer, .cp-static[data-fen-actual]";
        function lugarDelBoton(visor) {
            const head = visor.querySelector(".f100-head, .cp-head");
            if (head) return head;
            if (!visor.classList.contains("cp-static")) return null;
            // El diagrama fijo es una rejilla de dos columnas (dibujo | pie): el botón va
            // DEBAJO del pie, en la misma columna, y no como tercer hijo, que caería en una
            // fila nueva debajo del dibujo.
            let texto = visor.querySelector(".cp-static-texto");
            if (!texto) {
                const pie = visor.querySelector(":scope > p");
                if (!pie) return null;
                texto = document.createElement("div");
                texto.className = "cp-static-texto space-y-2";
                pie.replaceWith(texto);
                texto.appendChild(pie);
            }
            return texto;
        }
        function ponerBotonDePosicion(visor) {
            if (visor.querySelector(".lesson-send-btn")) return;
            const head = lugarDelBoton(visor);
            if (!head) return;
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "lesson-send-btn text-xs font-semibold px-2 py-1 rounded-lg bg-accent-500 hover:bg-accent-600 text-brand-900 transition-colors";
            btn.textContent = "📥 Al tablero de la clase";
            btn.title = "Transmitir a todos los alumnos la posición que estás viendo en este diagrama";
            btn.addEventListener("click", async () => {
                // El aviso va en el propio panel de la lección y no solo en la franja de
                // estado de arriba: para llegar a este botón hay que estar con la lección
                // delante, o sea con la franja fuera de la pantalla. Hay posiciones de curso
                // que son ilustraciones y no partidas —una tiene un peón y un solo rey— y no
                // se pueden poner en un tablero en vivo: decir por qué es lo único que evita
                // que parezca que el botón no hace nada.
                const leccionMsg = document.getElementById("class-lesson-msg");
                const fen = visor.dataset.fenActual;
                leccionMsg.textContent = "";
                if (!fen) { leccionMsg.textContent = "Este diagrama todavía no tiene una posición que mandar."; return; }
                const motivo = motivoPosicionInvalida(fen);
                if (motivo) { leccionMsg.textContent = "No se puede llevar al tablero: " + motivo; return; }
                const ok = await aplicarPosicionEnClase(fen, "Posición del curso enviada: ya la ven todos los alumnos.");
                if (ok) { btn.textContent = "✅ Enviada"; setTimeout(() => { btn.textContent = "📥 Al tablero de la clase"; }, 2000); }
            });
            head.appendChild(btn);
        }
        function vigilarPosicionesDeLaLeccion(bodyEl) {
            const repasar = () => bodyEl.querySelectorAll(VISORES_CON_POSICION).forEach(ponerBotonDePosicion);
            repasar();
            // Recorrer la línea de un diagrama reescribe su tablero entero en cada jugada, o
            // sea decenas de mutaciones por clic: el repaso se agrupa en un solo cuadro de
            // animación en vez de correr una vez por mutación.
            let pendiente = false;
            observadorDeLeccion = new MutationObserver(() => {
                if (pendiente) return;
                pendiente = true;
                requestAnimationFrame(() => { pendiente = false; repasar(); });
            });
            observadorDeLeccion.observe(bodyEl, { childList: true, subtree: true });
        }

        // ---------- Poner una posición en el tablero de la clase ----------
        // Tres puertas distintas llegan aquí: "✅ Aplicar posición" del editor, el botón
        // de cada diagrama del curso que el profesor tiene abierto y el de la vista previa
        // de Táctica. Las tres tienen que escribir EXACTAMENTE lo mismo — si cada una
        // armara su propio update, la que se olvidara de limpiar las variantes o de
        // quitarle el control al alumno dejaría la clase con un resto de la posición
        // anterior, y eso no da ningún error: simplemente el tablero no se comporta igual
        // según por dónde entró la posición.

        // chess.js carga sin quejarse posiciones que no pueden existir en una partida real,
        // y algunas de ellas rompen a Stockfish para el resto de la sesión (ver la nota en
        // js/shared-engine.js). Devuelve el motivo por el que no se puede transmitir, o
        // null si la posición está bien.
        /* La validación vive en js/posicion-valida.js: la comparte el armador de
           planes, que hace la misma pregunta ANTES de guardar. Acá queda el
           nombre de siempre, que usan las cuatro puertas de esta página.

           Va como `function` y no como `const`: la primera de esas puertas está
           escrita más ARRIBA en el archivo, y un `const` no existe hasta que se
           evalúa su línea — es el mismo "Cannot access before initialization"
           que dejó a 4x4.html colgada en "Comprobando tu sesión…". */
        function motivoPosicionInvalida(fen) { return PosicionValida.motivo(fen); }

        async function aplicarPosicionEnClase(fen, aviso) {
            const motivo = motivoPosicionInvalida(fen);
            if (motivo) { setStatus(motivo); return false; }
            board.loadMoves([], fen);
            board.viewLive();
            ultimaVistaEnviada = "null";
            const { error } = await sb.from("game_state").update({
                fen, moves: [], start_fen: fen, last_move: null, vista: null, comentarios: {},
                arrows: [], circles: [], encuesta: null, active_player_id: null, active_player_color: "both",
                updated_by: session.user.id, updated_at: new Date().toISOString(),
            }).eq("id", myGameStateId);
            if (error) { console.error(error); setStatus("No se pudo transmitir la posición: " + error.message); return false; }
            /* Segundo disparador de "esto ya es una clase": el profesor mandó una
               posición al tablero de todos. Va DESPUÉS de que la posición se haya
               transmitido de verdad — abrir la clase por un intento que falló
               dejaría una clase registrada que nadie dio. Las tres puertas del
               sitio pasan por esta función, así que alcanza con engancharlo acá. */
            abrirClaseSiHaceFalta();
            await clearVariantTree();
            // No hay que esperar a que llegue el eco de Realtime del propio cambio para
            // refrescar el motor de análisis: eso dependía de un viaje de ida y vuelta a
            // Supabase (con las ~8 suscripciones de Realtime abiertas en esta página, en una
            // red de aula puede tardar o perderse) y mientras tanto el panel se quedaba
            // mostrando la evaluación de la posición anterior. El tablero del profesor ya
            // tiene la posición nueva aplicada localmente, así que se le pide aquí.
            if (isTeacher) updateEngineEval();
            if (aviso) setStatus(aviso);
            return true;
        }

        async function pushBoardState(extraFields) {
            const moves = board.moves();
            const { error } = await sb.from("game_state").update(Object.assign({
                fen: board.fen(),
                moves,
                start_fen: board.startFen,
                last_move: moves.length ? moves[moves.length - 1] : null,
                arrows: [],
                circles: [],
                // Jugar en la partida (o «Jugar desde aquí») es mirar la posición
                // en vivo. A un alumno con el control el trigger se la deja como estaba.
                vista: null,
                updated_by: session.user.id,
                updated_at: new Date().toISOString(),
            }, extraFields || {})).eq("id", myGameStateId);
            if (isTeacher) ultimaVistaEnviada = "null";
            if (error) {
                console.error(error);
                setStatus("No se pudo guardar el cambio: " + error.message);
            }
        }

        async function pushMarksToServer(marks) {
            // Borrar todas las flechas quita también el mapa de jugadas: su leyenda ya no diría nada.
            const cambios = { arrows: marks.arrows, circles: marks.circles };
            if (isTeacher && !marks.arrows.length && encuestaActual) { cambios.encuesta = null; pintarEncuesta(null); }
            const { error } = await sb.from("game_state").update(cambios).eq("id", myGameStateId);
            if (error) console.error(error);
        }

        // Cada profesor tiene su propia fila en game_state (owner_id). La primera vez
        // que un profesor entra a dar clase todavía no existe — se crea aquí, con la
        // posición inicial por defecto. Un alumno nunca la crea: si su profesor
        // asignado aún no dio ninguna clase, simplemente no hay tablero que mostrar.
        async function loadGameState() {
            const { data, error } = await sb.from("game_state").select("*").eq("owner_id", boardOwnerId).maybeSingle();
            if (error) { setStatus("No se pudo cargar el tablero: " + error.message); return; }
            if (data) { myGameStateId = data.id; applyGameStateRow(data); return; }
            if (!isTeacher) { setStatus("Tu profesor todavía no ha abierto su tablero de clase."); return; }
            const { data: created, error: createError } = await sb.from("game_state").insert({ owner_id: boardOwnerId }).select().single();
            if (createError) { setStatus("No se pudo crear tu tablero: " + createError.message); return; }
            myGameStateId = created.id;
            applyGameStateRow(created);
        }

        /* Un canal que se cae (el celular se bloquea, el wifi parpadea) se vuelve a
           suscribir solo, pero lo que cambió mientras tanto NO llega: el alumno se
           quedaba con la posición vieja hasta la jugada siguiente del profe. Cada vez
           que el canal vuelve a quedar suscrito (no la primera: esa ya tiene su
           carga), se vuelve a leer. El profe no: su tablero manda, y releer en medio
           de una jugada que todavía viaja se la desharía un instante. */
        function alVolverASuscribir(releer) {
            let yaSuscrito = false;
            return (status) => {
                if (status !== "SUBSCRIBED") return;
                if (yaSuscrito) Promise.resolve().then(releer).catch((e) => console.error(e));
                yaSuscrito = true;
            };
        }

        function subscribeRealtime() {
            sb.channel("game_state-changes:" + boardOwnerId)
                .on("postgres_changes", { event: "UPDATE", schema: "public", table: "game_state", filter: "owner_id=eq." + boardOwnerId }, (payload) => {
                    applyGameStateRow(payload.new);
                })
                .subscribe(alVolverASuscribir(async () => {
                    if (isTeacher && !modoProyector && !modoControl) return;
                    const { data, error } = await sb.from("game_state").select("*").eq("owner_id", boardOwnerId).maybeSingle();
                    if (error) { console.error(error); return; }
                    // El mismo eco que manda Realtime: lo que no cambió no se vuelve a anunciar.
                    if (data) applyGameStateRow(data);
                }));
        }

        // ---------- Registro de clases: asistencia, tiempo real conectado y cierre en vivo ----------
        let currentOpenSessionId = null;
        // Cuándo se abrió: una clase de OTRO día abierta es una que se olvidó cerrar.
        let currentOpenSessionStartedAt = null;

        async function markAttendance(sessionId) {
            // Tampoco cuenta como asistencia.
            if (isTeacher || esObservador || vistaPrevia) return;
            const { error } = await sb.from("class_attendance").upsert(
                { session_id: sessionId, student_id: profile.id },
                { onConflict: "session_id,student_id", ignoreDuplicates: true }
            );
            if (error) console.error(error);
        }

        // Tiempo en clase EXACTO: no se estima desde que entró hasta que cerró la clase, sino
        // que se abre una fila al conectarse y se va "tocando" (left_at) cada pocos segundos
        // mientras la pestaña sigue abierta — así left_at siempre refleja, con unos segundos de
        // margen, el último momento realmente conectado, sin depender de que el navegador
        // avise al cerrarse.
        let presenceLogId = null;
        let presenceHeartbeatTimer = null;

        async function startPresenceLog(sessionId) {
            // La vista de alumno del profe no es un alumno: no suma tiempo en clase.
            if (isTeacher || esObservador || vistaPrevia || !sessionId || presenceLogId) return;
            const { data, error } = await sb.from("class_presence_log")
                .insert({ session_id: sessionId, student_id: profile.id })
                .select().single();
            if (error) { console.error(error); return; }
            presenceLogId = data.id;
            if (presenceHeartbeatTimer) clearInterval(presenceHeartbeatTimer);
            presenceHeartbeatTimer = setInterval(touchPresenceLog, 20000);
        }

        async function touchPresenceLog() {
            if (!presenceLogId) return;
            await sb.from("class_presence_log").update({ left_at: new Date().toISOString() }).eq("id", presenceLogId);
        }

        async function stopPresenceLog() {
            if (presenceHeartbeatTimer) { clearInterval(presenceHeartbeatTimer); presenceHeartbeatTimer = null; }
            if (presenceLogId) {
                await touchPresenceLog();
                presenceLogId = null;
            }
        }

        /* ---- Que la clase quede registrada sin acordarse de nada -----------
         *
         * La asistencia, los minutos en clase, el informe a la casa y el reporte
         * de actividades cuelgan TODOS de que exista una fila abierta en
         * `class_sessions`. Y esa fila la abría un botón que vive en el panel
         * (`clases.html`), mientras que la clase se da acá: el profesor entra
         * directo desde el grid, da su clase entera con la pizarra y las
         * preguntas, y sin esa fila no se registró nada. No da ningún error —
         * simplemente esa clase no existió, y eso no se puede reconstruir
         * después.
         *
         * Así que se abre SOLA, y no al entrar sino al primer acto de clase de
         * verdad: que se conecte un alumno, o que el profesor transmita una
         * posición. Abrirla con solo entrar dejaría una clase fantasma cada vez
         * que se asoma a preparar algo; con estos dos disparadores no hay que
         * acordarse de nada y tampoco se inventan clases que no pasaron.
         *
         * Que no se abran dos lo impide un índice único parcial de la base
         * (`class_sessions_una_abierta_por_profesor`), no la bandera de acá: dos
         * pestañas, o los dos disparadores a la vez, se saltan cualquier
         * comprobación previa. La bandera solo evita el pedido de más.
         */
        let abriendoClase = false;

        /* Cerrar la clase tiene que SIGNIFICAR cerrarla, y eso lo garantiza que
         * NADIE más que el profesor la pueda abrir.
         *
         * Antes el aviso de presencia la reabría: los alumnos no cierran su
         * pestaña en el mismo segundo en que el profesor confirma el cierre, así
         * que el aviso siguiente los encontraba conectados y abría una clase
         * NUEVA un minuto después de la que se acababa de cerrar. La franja
         * volvía sola a verde y el profesor —que ya terminó y se va— dejaba esa
         * fila abierta para siempre.
         *
         * Lo caro venía al día siguiente, y es lo que se ve como "la clase no
         * queda registrada": el índice `class_sessions_una_abierta_por_profesor`
         * impide una segunda fila abierta, así que la clase de mañana no abre
         * ninguna — se cuelga de la fantasma que quedó, con su fecha y su hora de
         * hace un día. Ningún error en ninguna parte.
         *
         * Ya no hay con qué reabrirla sin querer: las dos puertas que quedan son
         * deliberadas del profesor —mandar una posición, o el botón «Abrir la
         * clase»— y por eso tampoco hace falta acordarse de quién estaba
         * conectado al cerrar. */

        /* ---- ¿Quién entra? La lista de la clase ----
         * A la clase entran solo los alumnos que el profe asignó
         * (`clase_asignados`; lo hace cumplir la RLS, no esta pantalla). Abrir
         * la clase ya no es un INSERT suelto: las dos puertas —el botón y
         * mandar una posición— muestran el selector (js/clase-asignados.js), y
         * la clase se abre con su lista en UNA llamada, abrir_clase_en_vivo().
         * Nadie entra hasta que el profe confirma a quiénes. Ver «A la clase
         * entran solo los asignados». */
        let elegirAsignados = null;
        let asignadosDeLaClase = new Set();
        // Si canceló el selector, mandar otra posición no se lo vuelve a poner
        // encima en cada jugada: queda el botón «Abrir la clase».
        let selectorDescartado = false;

        function montarElegirAsignados() {
            if (elegirAsignados || !window.ClaseAsignados) return elegirAsignados;
            elegirAsignados = ClaseAsignados.montar({
                sb, caja: document.getElementById("clase-asignar"), profesorId: profile.id,
                alConfirmar: (ids, modo) => (modo === "abrir" ? abrirClaseCon(ids) : cambiarAsignados(ids)),
                alCerrar: () => { if (!currentOpenSessionId) selectorDescartado = true; modoListaAbierta = null; pintarEstadoDeClase(); },
            });
            return elegirAsignados;
        }

        async function abrirClaseSiHaceFalta(desdeElBoton) {
            if (!isTeacher || currentOpenSessionId || abriendoClase || modoProyector || modoControl) return;
            if (desdeElBoton !== true && selectorDescartado) return;
            const sel = montarElegirAsignados();
            if (!sel || sel.abierto()) return;
            modoListaAbierta = "abrir";
            await sel.abrir("abrir");
            pintarEstadoDeClase();
        }

        // Devuelve el error para que el selector lo diga, o null si se abrió.
        async function abrirClaseCon(ids) {
            if (abriendoClase) return "La clase ya se está abriendo.";
            abriendoClase = true;
            const titulo = (new URLSearchParams(location.search).get("titulo") || "").slice(0, 200) || null;
            const { data, error } = await sb.rpc("abrir_clase_en_vivo", { p_alumnos: ids, p_titulo: titulo });
            abriendoClase = false;
            if (error) {
                return "No se pudo abrir la clase: " + error.message
                    + " — mientras tanto tus alumnos no pueden entrar y no se registra nada.";
            }
            /* Si ya había una abierta (la otra pestaña, a la vez), la función
               devuelve ESA, con su lista: el índice de una abierta por profe
               no deja abrir dos. Por eso la lista se vuelve a leer de la base. */
            const { data: fila } = await sb.from("class_sessions").select("id, started_at").eq("id", data).maybeSingle();
            currentOpenSessionId = data;
            currentOpenSessionStartedAt = (fila && fila.started_at) || new Date().toISOString();
            selectorDescartado = false;
            modoListaAbierta = null;
            cargarSacados();
            await cargarAsignados();
            pintarEstadoDeClase();
            return null;
        }

        async function cambiarAsignados(ids) {
            if (!currentOpenSessionId) return "La clase ya no está abierta.";
            const { error } = await sb.rpc("cambiar_asignados_de_la_clase", { p_clase: currentOpenSessionId, p_alumnos: ids });
            if (error) return "No se pudo guardar la lista: " + error.message;
            asignadosDeLaClase = new Set(ids);
            modoListaAbierta = null;
            pintarEstadoDeClase();
            setStatus("✅ Lista guardada: " + (ids.length === 1 ? "entra 1 alumno." : "entran " + ids.length + " alumnos."));
            return null;
        }

        async function cargarAsignados() {
            if (!isTeacher || !currentOpenSessionId) { asignadosDeLaClase = new Set(); return; }
            const { data, error } = await sb.from("clase_asignados").select("student_id").eq("class_session_id", currentOpenSessionId);
            if (error) { console.error(error); return; }
            asignadosDeLaClase = new Set((data || []).map((f) => f.student_id));
            pintarEstadoDeClase();
        }

        // En qué modo está abierto el selector ("abrir" | "cambiar"), o null.
        let modoListaAbierta = null;

        async function cerrarClaseDesdeAqui() {
            if (!isTeacher || !currentOpenSessionId) return;
            const btn = document.getElementById("clase-cerrar-btn");
            const campos = document.getElementById("clase-cerrar-campos");
            // El primer toque destapa el título y la nota; el segundo cierra. Así
            // no se cierra de un clic accidental en medio de la clase y, de paso,
            // se le pide lo único que hace falta para que el registro sirva.
            if (campos.classList.contains("hidden")) {
                campos.classList.remove("hidden");
                btn.textContent = "Confirmar y cerrar";
                document.getElementById("clase-titulo").focus();
                pintarResumenDeLaClase(currentOpenSessionId);
                refrescarSalida();
                // Lo que se marcó del plan ya dice qué se trabajó: se propone, no se pisa.
                const notasEl = document.getElementById("clase-notas");
                const dados = itemsDelPlan.filter((it) => planHecho.has(it.id)).map((it) => it.titulo);
                if (!notasEl.value.trim() && dados.length) notasEl.value = ("Del plan: " + dados.join("; ") + ".").slice(0, 500);
                return;
            }
            const titulo = document.getElementById("clase-titulo").value.trim();
            const notas = document.getElementById("clase-notas").value.trim();
            btn.disabled = true;
            const guardada = await guardarLaClaseAlCerrar(titulo);
            // Se pide de vuelta la fila para saber si el cierre PASÓ de verdad. Sin el
            // select, un update que no toca ninguna fila —el id quedó viejo porque la
            // cerraron desde el panel o desde otra pestaña— devuelve `error: null` y la
            // pantalla decía "cerrada" con el título y la nota tirados a la basura. Es la
            // falla callada de siempre, y acá se lleva justo lo que el registro necesita
            // para servir después.
            const { data, error } = await sb.from("class_sessions").update({
                ended_at: new Date().toISOString(),
                title: titulo || null,
                notes: notas || null,
                para_ausentes: document.getElementById("clase-para-ausentes").checked,
            }).eq("id", currentOpenSessionId).select();
            btn.disabled = false;
            if (error) { setStatus("No se pudo cerrar la clase: " + error.message); return; }
            if (!data || !data.length) {
                setStatus("Esta clase ya estaba cerrada, así que el nombre y la nota no se guardaron."
                    + " Puedes escribirlos en el registro de clases del panel.");
                currentOpenSessionId = null;
                pintarEstadoDeClase();
                return;
            }
            const cerrada = currentOpenSessionId;
            currentOpenSessionId = null;
            if (llamada) llamada.salir();   // sin clase no hay llamada
            await limpiarLoDeLaClase();
            cargarSacados();
            const paraAusentes = document.getElementById("clase-para-ausentes").checked;
            document.getElementById("clase-titulo").value = "";
            document.getElementById("clase-notas").value = "";
            document.getElementById("clase-para-ausentes").checked = false;
            pintarEstadoDeClase();
            setStatus("✅ Clase cerrada y guardada en el registro"
                + (titulo ? ' como "' + titulo + '"' : "") + "."
                + (guardada ? " La partida de la clase quedó para que tus alumnos la repasen"
                    + (paraAusentes ? ", también los que faltaron." : ".") : ""));
            // El paso siguiente de una clase es el repaso: la tarea ya viene con
            // los que asistieron marcados (tareas.html?clase=, solo el id).
            const despues = document.getElementById("clase-despues");
            const enlace = document.getElementById("clase-tarea-enlace");
            enlace.href = "tareas.html?clase=" + encodeURIComponent(cerrada);
            ultimaClaseCerrada = cerrada;
            if (document.getElementById("repaso-personal-btn")) {
                document.getElementById("repaso-personal-btn").disabled = false;
                document.getElementById("repaso-personal-resultado").hidden = true;
            }
            despues.hidden = false;
            planHecho = new Set();
            document.querySelectorAll("#plan-items button[aria-pressed]").forEach((b) => pintarBotonHecho(b, false));
            document.getElementById("salida-resultado").hidden = true;
            mostrarSalidaPasada();
        }

        /* ---------- El repaso personal ----------
           Al cerrar, una tarea para cada alumno que vino con las preguntas de
           jugada que no le salieron (la regla es de js/repaso-clase.js, la
           misma que usa repasar-clases.html para mostrárselas). Es UNA tarea
           con un renglón que abre su repaso: cada uno ve las suyas, y el
           renglón se marca solo cuando las resuelve todas. A quien ya tiene
           el repaso de esta clase no se le manda otro. */
        let ultimaClaseCerrada = null;
        async function mandarRepasoPersonal() {
            const claseId = ultimaClaseCerrada;
            const btn = document.getElementById("repaso-personal-btn");
            const res = document.getElementById("repaso-personal-resultado");
            if (!claseId) return;
            btn.disabled = true;
            res.hidden = false;
            res.textContent = "Buscando qué le quedó pendiente a cada uno…";
            // Una pregunta que quedó abierta al cerrar ya no se contesta: se cierra.
            await sb.from("questions").update({ closed_at: new Date().toISOString() }).eq("class_session_id", claseId).is("closed_at", null);
            const [{ data: asist }, { data: preguntas }] = await Promise.all([
                sb.from("class_attendance").select("student_id").eq("session_id", claseId),
                sb.from("questions").select("id, fen, tipo, para_alumno, closed_at, created_at").eq("class_session_id", claseId),
            ]);
            const alumnos = [...new Set((asist || []).map((a) => a.student_id))].filter((id) => id !== profile.id);
            const ids = (preguntas || []).map((q) => q.id);
            if (!alumnos.length || !ids.length) {
                res.textContent = !alumnos.length ? "Nadie quedó registrado en esta clase: no hay a quién mandarle repaso." : "En esta clase no hubo preguntas de jugada: no hay nada que repasar.";
                return;
            }
            const href = RepasoClase.href(claseId);
            const [{ data: respuestas }, { data: motor }, { data: yaTienen }] = await Promise.all([
                sb.from("question_answers").select("question_id, student_id, moves, is_correct").in("question_id", ids),
                sb.from("question_engine_answers").select("question_id, answer").in("question_id", ids),
                sb.from("tarea_items").select("tareas!inner(alumno_id)").eq("material_href", href),
            ]);
            const conRepaso = new Set((yaTienen || []).map((t) => t.tareas && t.tareas.alumno_id));
            const porAlumno = alumnos.map((id) => ({ id, n: RepasoClase.pendientes(preguntas, respuestas, motor, id).length }));
            const aMandar = porAlumno.filter((x) => x.n > 0 && !conRepaso.has(x.id));
            const sinNada = porAlumno.filter((x) => x.n === 0).length;
            if (!aMandar.length) {
                res.textContent = conRepaso.size ? "Ya les mandaste el repaso de esta clase." : "A nadie le quedó nada pendiente: todos resolvieron bien las preguntas de la clase. 🎉";
                return;
            }
            const hoy = new Intl.DateTimeFormat("es-CR", { timeZone: "America/Costa_Rica", day: "numeric", month: "long" }).format(new Date());
            const { error } = await sb.rpc("crear_tarea", {
                p_alumnos: aMandar.map((x) => x.id),
                p_titulo: "Repaso de la clase del " + hoy,
                p_instrucciones: "Las preguntas de la clase que no te salieron, para resolverlas otra vez en el tablero.",
                p_vence: new Date(Date.now() + 7 * 86400000).toISOString(),
                p_items: [{ material_tipo: "herramienta", material_slug: "repasar-clases",
                    material_label: "el repaso de la clase (las preguntas que no te salieron)", material_href: href, meta_tipo: "completar" }],
                p_disponible_desde: null,
            });
            if (error) { console.error(error); btn.disabled = false; res.textContent = "No se pudo mandar el repaso: " + error.message; return; }
            // Después de cerrar ya no están conectados: el nombre se lee de la base.
            const { data: perfiles } = await sb.from("profiles").select("id, full_name, email").in("id", aMandar.map((x) => x.id));
            const nombre = (id) => { const p = (perfiles || []).find((x) => x.id === id); return (p && (p.full_name || p.email)) || nombreDeConectado(id); };
            res.textContent = "📌 Se mandó el repaso a " + aMandar.length + (aMandar.length === 1 ? " alumno: " : " alumnos: ")
                + aMandar.map((x) => nombre(x.id) + " (" + x.n + (x.n === 1 ? " pregunta)" : " preguntas)")).join(", ") + "."
                + (sinNada ? " " + sinNada + (sinNada === 1 ? " no tenía" : " no tenían") + " nada pendiente." : "");
        }
        if (document.getElementById("repaso-personal-btn")) {
            document.getElementById("repaso-personal-btn").addEventListener("click", mandarRepasoPersonal);
        }

        /* Lo que vive en game_state para ESTA clase no pasa a la siguiente: el
           mapa, el calentamiento, el podio, los equipos, el tiempo para pensar,
           el turno, la presentación y el sticker. Antes quedaban puestos, y la clase del día siguiente
           arrancaba con el podio de la anterior a la vista. La partida votada
           también termina. El tablero y su partida no se tocan: son lo que se
           repasa. */
        async function limpiarLoDeLaClase() {
            if (partidaClase) await terminarPartidaClase("La partida de la clase terminó al cerrar la clase.");
            if (ronda) await terminarRonda("La ronda rápida terminó al cerrar la clase.");
            if (cuestionarioEnJuego) await terminarCuestionario("El cuestionario terminó al cerrar la clase.");
            const cambios = { encuesta: null, calentamiento: null, tanda_calentamiento: null, podio: null, equipos: null, pensar: null, elegido: null, presentacion: null, planilla: null, practica: null, sticker: null, reloj: null };
            // Las flechas del mapa se van con él; las que dibujó el profe, no.
            if (encuestaActual) { cambios.arrows = []; cambios.circles = []; }
            const { error } = await sb.from("game_state").update(cambios).eq("id", myGameStateId);
            if (error) { console.error("No se pudo limpiar lo de la clase:", error); return; }
            if (cambios.arrows) board.setMarks([], []);
            pintarEncuesta(null);
            pintarCalentamiento(null);
            pintarTanda(null);
            pintarPodio(null);
            pintarEquipos(null);
            pintarPensar(null);
            pintarElegido(null);
            pintarPresentacion(null, true);
            pintarPlanilla(null, true);
            pintarFormacion(null);
            pintarSticker(null);
            pintarReloj(null);
        }

        /* Lo que aparece para toda la clase, dicho en voz para quien usa lector
           de pantalla (#clase-voz): una caja que aparece no se anuncia sola.
           Cada cosa se dice una vez por cambio (su clave), no con cada eco de
           Realtime; lo que llega junto se dice junto, para que un aviso no
           pise al otro. Al profe no: es él quien lo pone. */
        const yaAnunciado = {};
        let porAnunciar = [];
        function anunciarALaClase(tipo, clave, texto) {
            if (!clave) { yaAnunciado[tipo] = null; return; }
            if (isTeacher || yaAnunciado[tipo] === clave) return;
            yaAnunciado[tipo] = clave;
            porAnunciar.push(texto);
            if (porAnunciar.length > 1) return;
            setTimeout(() => {
                const voz = document.getElementById("clase-voz");
                if (voz) { voz.textContent = ""; voz.textContent = porAnunciar.join(" "); }
                porAnunciar = [];
            }, 80);
        }

        /* Al cerrar, la partida de la clase se guarda sola —si tiene jugadas y
           no se guardó ya igual con «💾 Guardar PGN»—, ANTES de marcar la clase
           como cerrada: el trigger ligar_a_la_clase_abierta la cuelga de la
           clase que sigue abierta. Sin esto, repasar la clase dependía de que
           el profe se acordara del botón, y lo que no se guarda no se puede
           reconstruir después. Si falla, la clase se cierra igual: el registro
           y la asistencia importan más, y se dice. */
        async function guardarLaClaseAlCerrar(titulo) {
            const moves = board.moves();
            if (!moves.length || firmaDeLaClase() === firmaGuardada) return false;
            const hoy = new Intl.DateTimeFormat("es-CR", { timeZone: "America/Costa_Rica", day: "numeric", month: "long" }).format(new Date());
            const { error } = await sb.from("saved_games").insert({
                pgn: pgnDeLaClase(moves, false), fen_final: board.fen(), move_count: moves.length,
                title: titulo || "Clase del " + hoy, created_by: session.user.id,
                datos: datosDeLaClase(moves, false),
            });
            if (error) { console.error("No se pudo guardar la partida de la clase:", error); return false; }
            firmaGuardada = firmaDeLaClase();
            return true;
        }

        // Lo que contestó cada alumno en esta clase, antes de cerrarla.
        async function pintarResumenDeLaClase(claseId) {
            const caja = document.getElementById("clase-resumen");
            if (!caja || !claseId) return;
            caja.textContent = "Contando lo que hizo cada alumno en esta clase…";
            const { filas, error } = await ResumenClase.cargarConPuntos(sb, claseId);
            if (error) { console.error(error); caja.textContent = "No se pudo contar lo que hizo cada alumno: " + error.message; return; }
            ResumenClase.pintar(caja, filas);
            const podio = document.getElementById("cierre-podio-lista");
            if (podio) {
                pintarListaDePuntos(podio, filas);
                const t = document.createElement("p");
                t.className = "text-xs font-semibold text-brand-700 dark:text-brand-200 mb-1";
                t.textContent = "🏆 Los puntos de la clase";
                podio.prepend(t);
            }
        }

        /* Lo que se ve tiene que decir la VERDAD sobre si se está registrando,
           con todas las letras y no solo con un color: un punto gris no le dice
           a un entrenador nuevo que la asistencia de sus alumnos se está
           perdiendo. */
        function claseDeOtroDia() {
            if (!currentOpenSessionStartedAt) return false;
            const dia = (d) => d.toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" });
            const desde = new Date(currentOpenSessionStartedAt);
            return !isNaN(desde) && dia(desde) !== dia(new Date());
        }

        function pintarEstadoDeClase() {
            if (!isTeacher) return;
            const caja = document.getElementById("clase-estado");
            const texto = document.getElementById("clase-estado-texto");
            const abrir = document.getElementById("clase-abrir-btn");
            const cerrar = document.getElementById("clase-cerrar-btn");
            const campos = document.getElementById("clase-cerrar-campos");
            const quienes = document.getElementById("clase-asignados-btn");
            caja.classList.remove("hidden");
            // La lista abierta para CAMBIARLA no sobrevive a que la clase se cierre.
            if (!currentOpenSessionId && modoListaAbierta === "cambiar" && elegirAsignados) {
                elegirAsignados.cerrar();
                modoListaAbierta = null;
            }
            quienes.setAttribute("aria-expanded", String(modoListaAbierta === "cambiar"));

            if (currentOpenSessionId && claseDeOtroDia()) {
                /* Quedó abierta de otro día: el índice de una abierta por profe no
                   deja abrir la de hoy, y todo lo de hoy (asistencia, minutos,
                   puntos) se suma a esa. «Clase en curso» a secas no lo deja ver. */
                caja.className = "mb-3 rounded-xl px-5 py-2 flex items-center justify-between gap-3 flex-wrap bg-brand-100 dark:bg-brand-900";
                texto.className = "text-sm font-semibold text-brand-600 dark:text-brand-300";
                const desde = new Date(currentOpenSessionStartedAt);
                texto.textContent = "⚠️ Esta clase quedó abierta desde el "
                    + desde.toLocaleDateString("es-CR", { day: "numeric", month: "long", timeZone: "America/Costa_Rica" })
                    + " a las " + desde.toLocaleTimeString("es-CR", { hour: "numeric", minute: "2-digit", timeZone: "America/Costa_Rica" })
                    + ": lo de hoy se está sumando a esa. Ciérrala y abre una nueva.";
                abrir.classList.add("hidden");
                cerrar.classList.remove("hidden");
                quienes.classList.remove("hidden");
                document.getElementById("clase-despues").hidden = true;
            } else if (currentOpenSessionId) {
                caja.className = "mb-3 rounded-xl px-5 py-2 flex items-center justify-between gap-3 flex-wrap bg-green-50 dark:bg-green-950/30";
                texto.className = "text-sm font-semibold text-green-700 dark:text-green-400";
                const n = asignadosDeLaClase.size;
                texto.textContent = "🔴 Clase en curso: se está registrando la asistencia y el tiempo de tus alumnos."
                    + (n ? " Pueden entrar " + (n === 1 ? "1 alumno" : n + " alumnos") + " de tu lista." : "");
                abrir.classList.add("hidden");
                cerrar.classList.remove("hidden");
                quienes.classList.remove("hidden");
                // Una clase nueva: el enlace a la tarea era de la anterior.
                document.getElementById("clase-despues").hidden = true;
            } else {
                caja.className = "mb-3 rounded-xl px-5 py-2 flex items-center justify-between gap-3 flex-wrap bg-brand-100 dark:bg-brand-900";
                texto.className = "text-sm font-semibold text-brand-600 dark:text-brand-300";
                /* Dice la CONSECUENCIA, no el mecanismo: mientras la clase no
                   esté abierta, sus alumnos no pueden entrar —lo hace cumplir la
                   RLS, no esta pantalla— y no se registra ni la asistencia ni el
                   tiempo. Un "todavía no hay clase abierta" a secas no le dice a
                   un entrenador nuevo que la clase que está por dar no la va a
                   ver nadie. */
                const eligiendo = modoListaAbierta === "abrir";
                texto.textContent = eligiendo
                    ? "⚪ La clase todavía no está abierta: marca quién entra y ábrela. Solo los de la lista pueden entrar."
                    : "⚪ La clase todavía no está abierta: tus alumnos no pueden entrar"
                    + " y no se está registrando nada. Al abrirla eliges quién entra.";
                abrir.classList.toggle("hidden", eligiendo);
                quienes.classList.add("hidden");
                cerrar.classList.add("hidden");
                campos.classList.add("hidden");
                cerrar.textContent = "Cerrar la clase";
            }
        }

        async function checkOpenClassSession() {
            /* Un error NO es «no hay clase»: tratarlo así no marcaba la
               asistencia ni empezaba a contar la presencia, y el aviso de
               Realtime de que se abrió no vuelve a llegar porque la clase ya
               estaba abierta. Se reintenta unas veces, y si sigue fallando se
               dice, para que recargue. */
            let data = null, error = null;
            for (let intento = 0; intento < 4; intento++) {
                if (intento) await new Promise((listo) => setTimeout(listo, 2000 * 2 ** (intento - 1)));
                ({ data, error } = await sb.from("class_sessions").select("*").eq("created_by", boardOwnerId).is("ended_at", null).order("started_at", { ascending: false }).limit(1));
                if (!error) break;
            }
            if (error) {
                Avisos.avisar("No se pudo saber si la clase está abierta, así que tu asistencia todavía no quedó registrada. Recarga la página.", { tipo: "error" });
                return;
            }
            const openSession = (data && data[0]) || null;
            currentOpenSessionId = openSession ? openSession.id : null;
            currentOpenSessionStartedAt = openSession ? openSession.started_at || null : null;
            refrescarPlanHecho();
            cargarTurnos();
            mostrarSalidaPasada();
            // Si lo sacaron de esta clase, recargar no lo vuelve a meter.
            if (openSession && await meSacaronDe(openSession.id)) { await quedarFueraDeLaClase(); return; }
            if (isTeacher) { cargarSacados(); cargarAsignados(); }
            if (openSession) {
                await markAttendance(openSession.id);
                await startPresenceLog(openSession.id);
            }
            pintarEstadoDeClase();
        }

        function conectarControlesDeClase() {
            if (!isTeacher) return;
            document.getElementById("clase-abrir-btn").addEventListener("click", () => abrirClaseSiHaceFalta(true));
            document.getElementById("clase-cerrar-btn").addEventListener("click", cerrarClaseDesdeAqui);
            document.getElementById("clase-asignados-btn").addEventListener("click", async () => {
                const sel = montarElegirAsignados();
                if (!sel || !currentOpenSessionId) return;
                if (modoListaAbierta === "cambiar") { sel.cerrar(); modoListaAbierta = null; pintarEstadoDeClase(); return; }
                modoListaAbierta = "cambiar";
                pintarEstadoDeClase();
                await sel.abrir("cambiar", new Set(asignadosDeLaClase));
            });
        }

        function subscribeClassSessions() {
            sb.channel("class_sessions-sesion:" + boardOwnerId)
                .on("postgres_changes", { event: "*", schema: "public", table: "class_sessions", filter: "created_by=eq." + boardOwnerId }, (payload) => {
                    if (payload.eventType === "INSERT" && !payload.new.ended_at) {
                        /* Una clase NUEVA de su profe no es necesariamente para
                           el alumno: cada una tiene su lista. Se recarga y el
                           arranque decide (mis_clases() dice si le toca). */
                        if (!isTeacher && !esObservador && !vistaPrevia) { window.location.reload(); return; }
                        currentOpenSessionId = payload.new.id;
                        currentOpenSessionStartedAt = payload.new.started_at || null;
                        if (isTeacher) { cargarSacados(); cargarAsignados(); }
                        markAttendance(payload.new.id);
                        startPresenceLog(payload.new.id);
                        pintarEstadoDeClase();
                    } else if (payload.eventType === "UPDATE" && payload.new.ended_at && payload.new.id === currentOpenSessionId) {
                        // El profesor cerró la clase: registramos el último instante conectado
                        // y devolvemos al alumno al panel.
                        if (esObservador) {
                            window.location.href = observaDesde.volver;
                        } else if (!isTeacher) {
                            stopPresenceLog().finally(() => { window.location.href = "clases.html"; });
                        } else {
                            // La pudo cerrar desde el panel, o desde otra pestaña:
                            // la franja de acá tiene que decir la verdad igual.
                            currentOpenSessionId = null;
                            if (llamada) llamada.salir();
                            cargarSacados();
                            pintarEstadoDeClase();
                        }
                    }
                })
                .subscribe();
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

        document.getElementById("move-nav-first").addEventListener("click", () => stepToPly(0));
        document.getElementById("move-nav-prev").addEventListener("click", stepBack);
        document.getElementById("move-nav-next").addEventListener("click", stepForward);
        document.getElementById("move-nav-last").addEventListener("click", () => stepToPly(board.moves().length));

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

        document.getElementById("toggle-hide-btn").addEventListener("click", async () => {
            lastPiecesHidden = !lastPiecesHidden;
            updateHideBoardBtn();
            const { error } = await sb.from("game_state").update({ pieces_hidden: lastPiecesHidden }).eq("id", myGameStateId);
            if (error) { console.error(error); setStatus("No se pudo cambiar la visibilidad de las piezas: " + error.message); }
        });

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

        document.querySelectorAll(".edit-piece-btn").forEach((btn) => {
            btn.addEventListener("click", () => setEditTool({ color: btn.dataset.color, type: btn.dataset.type }));
        });
        document.getElementById("edit-trash-btn").addEventListener("click", () => setEditTool("trash"));

        function setEditTurn(turn) {
            editTurn = turn;
            document.getElementById("edit-turn-w").className = turn === "w" ? EDIT_TURN_ACTIVE : EDIT_TURN_INACTIVE;
            document.getElementById("edit-turn-b").className = turn === "b" ? EDIT_TURN_ACTIVE : EDIT_TURN_INACTIVE;
            updateLiveFenDisplay();
        }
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

        // ---------- Presencia: quién está conectado ahora mismo, y quién pide la palabra ----------
        const onlineStudents = new Map(); // id -> {email, full_name, hand_raised}

        function renderStudentsList() {
            if (!isTeacher) return;
            // Quien se conecta con una pregunta abierta también tiene su tablero.
            pintarTablerosDePregunta();
            const listEl = document.getElementById("students-list");
            const badge = document.getElementById("hand-raised-badge");
            const entries = Array.from(onlineStudents.entries());
            if (badge) badge.classList.toggle("hidden", !entries.some(([, info]) => info.hand_raised));
            if (entries.length === 0) {
                const sinNadie = document.getElementById("students-count");
                if (sinNadie) sinNadie.textContent = "";
                listEl.innerHTML = '<li class="text-brand-450 dark:text-brand-350">Nadie conectado todavía…</li>';
                return;
            }
            /* Quienes piden la palabra aparecen primero y EN EL ORDEN en que la
               pidieron (hand_at): así el profe se la da al que esperó más, no al
               primero que vio. Los demás, después. */
            const llegada = (info) => (info.hand_at ? new Date(info.hand_at).getTime() : Infinity);
            entries.sort((a, b) => (b[1].hand_raised ? 1 : 0) - (a[1].hand_raised ? 1 : 0) || llegada(a[1]) - llegada(b[1]));
            let turnoEnCola = 0;
            listEl.innerHTML = "";
            const cuenta = document.getElementById("students-count");
            if (cuenta) cuenta.textContent = "(" + entries.length + ")";
            /* Un renglón por alumno: el nombre y tres botones chicos de icono
               (bitácora, trofeos, control). Lo que es de UNO solo va en un
               segundo renglón de ese alumno: el color y «Quitar control» al que
               tiene el control, «Darle la palabra» al que levantó la mano. Con
               20 alumnos, cuatro controles repetidos en cada uno hacían una
               lista de tres renglones por alumno. En el celular, el CSS los
               lleva a 44 px para el dedo (ver «La clase en el celular del profe»). */
            const ICONO = "shrink-0 w-7 h-7 inline-flex items-center justify-center text-sm rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 ";
            const ICONO_GRIS = ICONO + "bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-700 dark:text-brand-200";
            const TEXTO_BTN = "text-xs font-semibold px-2 py-1.5 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 ";
            for (const [studentId, info] of entries) {
                const hasControl = activePlayerId === studentId;
                const nombreVisible = info.full_name || info.email;
                const li = document.createElement("li");
                li.className = "rounded-lg" + (info.hand_raised || hasControl ? " bg-accent-500/10 px-2 py-1 -mx-2" : "");
                const fila = document.createElement("div");
                fila.className = "flex items-center gap-1.5";
                const label = document.createElement("span");
                label.className = "flex items-center gap-2 text-brand-700 dark:text-brand-200 min-w-0 flex-1";
                const dot = document.createElement("span");
                dot.className = "w-2 h-2 rounded-full bg-green-500 shrink-0";
                dot.title = "En vivo";
                label.appendChild(dot);
                if (info.hand_raised) {
                    turnoEnCola += 1;
                    const handIcon = document.createElement("span");
                    handIcon.className = "shrink-0 font-semibold text-brand-800 dark:text-white";
                    // El puesto en la cola va escrito, no solo el orden de la lista.
                    handIcon.textContent = "🖐️ " + turnoEnCola + ".º";
                    handIcon.title = "Pidiendo la palabra: " + turnoEnCola + ".º en la cola";
                    label.appendChild(handIcon);
                }
                const name = document.createElement("span");
                name.className = "truncate";
                name.title = nombreVisible;
                // Nunca innerHTML aquí: full_name/email vienen de datos que el propio usuario
                // controla (presence.track), textContent los trata siempre como texto plano.
                name.textContent = nombreVisible;
                // Su foto de perfil, o su inicial (js/foto-perfil.js).
                if (window.FotoPerfil) label.appendChild(FotoPerfil.avatar(studentId, nombreVisible));
                label.appendChild(name);
                fila.appendChild(label);

                // La bitácora de ESTE alumno, sin salir de la clase.
                const notasBtn = document.createElement("button");
                notasBtn.type = "button";
                notasBtn.className = ICONO_GRIS;
                notasBtn.textContent = "📝";
                notasBtn.title = "Anotar algo de este alumno (solo lo ves tú)";
                notasBtn.setAttribute("aria-label", "Bitácora de " + nombreVisible);
                notasBtn.addEventListener("click", () => abrirNotasEnClase(studentId, nombreVisible));
                fila.appendChild(notasBtn);
                // Sus trofeos: sumar por un buen trabajo o quitar uno contado de más.
                const trofeosBtn = document.createElement("button");
                trofeosBtn.type = "button";
                trofeosBtn.className = ICONO_GRIS;
                trofeosBtn.textContent = "🏆";
                trofeosBtn.title = "Trofeos e insignias: sumar, quitar o darle una insignia";
                trofeosBtn.setAttribute("aria-label", "Trofeos e insignias de " + nombreVisible);
                trofeosBtn.addEventListener("click", () => abrirTrofeosEnClase(studentId, nombreVisible));
                fila.appendChild(trofeosBtn);
                // El control del tablero: dárselo (con ambos colores) o quitárselo.
                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = hasControl ? ICONO + "bg-accent-500 hover:bg-accent-600 text-brand-900" : ICONO_GRIS;
                btn.textContent = "🎮";
                btn.title = hasControl ? "Quitarle el control del tablero" : "Darle el control del tablero: mueve las piezas él mismo";
                btn.setAttribute("aria-label", (hasControl ? "Quitarle el control a " : "Darle el control a ") + nombreVisible);
                btn.setAttribute("aria-pressed", hasControl ? "true" : "false");
                btn.addEventListener("click", () => setActivePlayer(hasControl ? null : studentId, "both"));
                fila.appendChild(btn);
                // Sacarlo de la clase, por si entró por error (js/clase-sacar.js).
                const sacarBtn = document.createElement("button");
                sacarBtn.type = "button";
                sacarBtn.className = ICONO_GRIS;
                sacarBtn.textContent = "🚪";
                sacarBtn.title = "Sacarlo de la clase (por si entró por error)";
                sacarBtn.setAttribute("aria-label", "Sacar a " + nombreVisible + " de la clase");
                sacarBtn.addEventListener("click", () => sacarDeLaClase(studentId, nombreVisible));
                fila.appendChild(sacarBtn);
                li.appendChild(fila);

                // Lo que es solo de este alumno, en su segundo renglón.
                if (info.hand_raised || hasControl) {
                    const extra = document.createElement("div");
                    extra.className = "flex flex-wrap items-center gap-1.5 mt-1.5 pl-4";
                    if (info.hand_raised) {
                        const palabraBtn = document.createElement("button");
                        palabraBtn.type = "button";
                        palabraBtn.className = TEXTO_BTN + "bg-accent-500 hover:bg-accent-600 text-brand-900";
                        palabraBtn.textContent = "🗣️ Darle la palabra";
                        palabraBtn.setAttribute("aria-label", "Darle la palabra a " + nombreVisible);
                        palabraBtn.addEventListener("click", () => darLaPalabra(studentId));
                        extra.appendChild(palabraBtn);
                        const lowerBtn = document.createElement("button");
                        lowerBtn.type = "button";
                        lowerBtn.className = TEXTO_BTN + "bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-700 dark:text-brand-200";
                        lowerBtn.textContent = "✋ Bajar";
                        lowerBtn.title = "Bajarle la mano a este alumno";
                        lowerBtn.addEventListener("click", () => lowerStudentHand(studentId));
                        extra.appendChild(lowerBtn);
                    }
                    if (hasControl) {
                        /* Con qué color puede mover: se cambia mientras ya lo tiene (por
                           ejemplo, de «solo blancas» a «ambos colores» a mitad de la
                           demostración), sin quitarle y volver a darle el control. */
                        const colorSelect = document.createElement("select");
                        colorSelect.className = "text-xs bg-white dark:bg-brand-800 border border-brand-200 dark:border-brand-700 rounded-lg px-1 py-1.5 text-brand-700 dark:text-brand-200 focus:outline-none focus:ring-2 focus:ring-accent-500";
                        colorSelect.title = "Con qué color puede mover este alumno";
                        colorSelect.setAttribute("aria-label", "Con qué color mueve " + nombreVisible);
                        colorSelect.innerHTML =
                            '<option value="both">♟️ Ambos colores</option>' +
                            '<option value="w">⚪ Solo blancas</option>' +
                            '<option value="b">⚫ Solo negras</option>';
                        colorSelect.value = activePlayerColor || "both";
                        colorSelect.addEventListener("change", () => setActivePlayer(studentId, colorSelect.value));
                        extra.appendChild(colorSelect);
                        const quitar = document.createElement("button");
                        quitar.type = "button";
                        quitar.className = TEXTO_BTN + "bg-accent-500 hover:bg-accent-600 text-brand-900";
                        quitar.textContent = "Quitar control";
                        quitar.addEventListener("click", () => setActivePlayer(null, colorSelect.value));
                        extra.appendChild(quitar);
                    }
                    li.appendChild(extra);
                }
                listEl.appendChild(li);
            }

            // Los accesorios de avatar que cada alumno canjeó en la tienda de
            // puntos (gorro, lentes, corona…): un solo pedido para toda la
            // lista, con memoria de la página (js/puntos.js). Llega después
            // del renglón para no atrasar el resto del renderizado — con la
            // lista a punto de volver a pintarse en el próximo latido de
            // presencia, decorar un poco tarde no se nota.
            if (window.Puntos) {
                Puntos.accesoriosDe(sb, entries.map(([id]) => id)).then((mapa) => {
                    listEl.querySelectorAll("[data-foto-de]").forEach((caja) => {
                        Puntos.decorarAvatar(caja, mapa.get(caja.dataset.fotoDe));
                    });
                });
            }
        }

        /* Lo que ve un ALUMNO de sus compañeros conectados ahora mismo: su
           nombre, su foto y el adorno de avatar que tenga puesto (gorro,
           lentes, corona…) — sin ningún control, eso es solo de
           renderStudentsList() (el profesor). onlineStudents ya trae a
           todos los de role "alumno" del canal de presencia de ESTA clase
           (subscribePresence), así que no hace falta pedir nada aparte: la
           RLS de premios_canjeados (20261011161244_premios_accesorios_
           companeros.sql) es la que decide que solo se vea el accesorio,
           nunca el título ni el marco. Ver «Los accesorios de avatar» en
           docs/decisiones/puntos-y-premios.md. */
        function renderCompanerosList() {
            if (isTeacher || esObservador) return;
            const caja = document.getElementById("companeros-caja");
            const listEl = document.getElementById("companeros-list");
            if (!caja || !listEl) return;
            const companeros = Array.from(onlineStudents.entries()).filter(([id]) => id !== profile.id);
            caja.hidden = companeros.length === 0;
            if (!companeros.length) { listEl.innerHTML = ""; return; }
            companeros.sort((a, b) => (a[1].full_name || a[1].email || "").localeCompare(b[1].full_name || b[1].email || ""));
            listEl.innerHTML = "";
            for (const [studentId, info] of companeros) {
                const nombreVisible = info.full_name || info.email;
                const li = document.createElement("li");
                li.className = "flex items-center gap-2 text-brand-700 dark:text-brand-200 min-w-0";
                const dot = document.createElement("span");
                dot.className = "w-1.5 h-1.5 rounded-full bg-green-500 shrink-0";
                dot.title = "En vivo";
                li.appendChild(dot);
                // Nunca innerHTML: full_name/email vienen de datos que controla el propio
                // usuario (presence.track), textContent los trata siempre como texto plano.
                if (window.FotoPerfil) li.appendChild(FotoPerfil.avatar(studentId, nombreVisible));
                const name = document.createElement("span");
                name.className = "truncate";
                name.title = nombreVisible;
                name.textContent = nombreVisible;
                li.appendChild(name);
                listEl.appendChild(li);
            }
            if (window.Puntos) {
                Puntos.accesoriosDe(sb, companeros.map(([id]) => id)).then((mapa) => {
                    listEl.querySelectorAll("[data-foto-de]").forEach((caja2) => {
                        Puntos.decorarAvatar(caja2, mapa.get(caja2.dataset.fotoDe));
                    });
                });
            }
        }

        /* La propia foto del alumno, con su accesorio de avatar puesto si
           tiene uno — lo mismo que ya ve de los demás en
           renderCompanerosList() de arriba. La caja se arma una sola vez
           (no hace falta rehacer el <img> en cada latido de presencia);
           el accesorio sí se vuelve a pedir, por si se lo quitó a mitad de
           clase desde la tienda, en otra pestaña. */
        function pintarMiFoto() {
            if (isTeacher || esObservador) return;
            const caja = document.getElementById("mi-foto-caja");
            if (!caja) return;
            if (!caja.firstChild && window.FotoPerfil) {
                caja.appendChild(FotoPerfil.avatar(profile.id, profile.full_name || profile.email, "w-12 h-12 text-base"));
            }
            if (window.Puntos) {
                Puntos.accesoriosDe(sb, [profile.id]).then((mapa) => {
                    Puntos.decorarAvatar(caja.querySelector("[data-foto-de]"), mapa.get(profile.id));
                });
            }
        }

        /* ---------- El plan de clase ----------

           Lo que el profesor preparó en planes.html, aquí al lado del tablero.
           Ningún renglón hace nada nuevo: cada uno entra por la puerta que esta
           página ya tenía —`aplicarPosicionEnClase()` para las posiciones y
           `abrirLeccionLocal()` para las lecciones—, que es lo que garantiza que
           una posición del plan y una del editor dejen la clase exactamente
           igual. Si cada botón armara su propio `update`, el que se olvidara de
           limpiar las variantes dejaría un resto de la posición anterior, y eso
           no da ningún error.

           Las NOTAS del plan no se transmiten: son su chuleta, como el PDF. */
        let planesDelProfesor = [];
        let itemsDelPlan = [];

        async function cargarPlanesEnClase() {
            if (!isTeacher) return;
            const select = document.getElementById("plan-select");
            /* Los propios y los que le comparten sus colegas. Van en la MISMA
               lista porque a la hora de dar la clase los dos se dan igual —
               lo que cambia es quién los puede editar, y eso es en el armador.
               Se piden por separado: un plan compartido no sale del `select`
               por profesor_id, y su autor no se puede leer de `profiles`. */
            let compartidos = [];
            try {
                planesDelProfesor = await PlanClase.listarPlanes(sb, session.user.id);
            } catch (e) {
                document.getElementById("plan-msg").textContent = "No se pudieron cargar tus planes: " + e.message;
                return;
            }
            try {
                compartidos = await PlanClase.planesCompartidosConmigo(sb);
            } catch (e) {
                // Que no lleguen los compartidos no puede dejar sin plan a quien
                // sí tiene los suyos, en medio de la clase.
                compartidos = [];
                document.getElementById("plan-msg").textContent = "No se pudieron cargar los planes compartidos: " + e.message;
            }
            planesDelProfesor = planesDelProfesor.concat(compartidos);

            select.innerHTML = "";
            const vacio = document.createElement("option");
            vacio.value = "";
            vacio.textContent = planesDelProfesor.length ? "— Elige un plan —" : "Todavía no has armado ninguno";
            select.appendChild(vacio);
            const grupo = (nombre, lista) => {
                if (!lista.length) return;
                const g = document.createElement("optgroup");
                g.label = nombre;
                lista.forEach((pl) => {
                    const o = document.createElement("option");
                    o.value = pl.id;
                    o.textContent = PlanClase.tituloVisible(pl.titulo) + (pl.autor ? " · " + pl.autor : "");
                    g.appendChild(o);
                });
                select.appendChild(g);
            };
            grupo("Tus planes", planesDelProfesor.filter((pl) => pl.profesor_id === session.user.id));
            grupo("Compartidos contigo", compartidos);
            /* `sesion.html?plan=<id>` llega con ese plan puesto: es el botón
               «Dar esta clase» de una sesión de un proyecto (proyecto.html).
               Le gana al recordado y abre la pestaña «Mi plan», porque se vino
               a dar ESA clase. Un id que no es suyo ni compartido con él no
               está en la lista y se ignora sin decir nada.

               Si no, cuál estaba dando se recuerda en ESTE aparato, como el
               tema o la clase elegida: si se recarga la página en medio de la
               clase —que pasa— no hay que volver a buscarlo en la lista. */
            const pedido = new URLSearchParams(location.search).get("plan");
            if (pedido && planesDelProfesor.some((pl) => pl.id === pedido)) {
                select.value = pedido;
                await abrirPlanEnClase(pedido);
                const pestana = document.getElementById("teacher-tab-plan");
                if (pestana) pestana.click();
                return;
            }
            const recordado = localStorage.getItem("plan_en_clase");
            if (recordado && planesDelProfesor.some((pl) => pl.id === recordado)) {
                select.value = recordado;
                await abrirPlanEnClase(recordado);
            }
        }

        async function abrirPlanEnClase(planId) {
            const lista = document.getElementById("plan-items");
            const notasEl = document.getElementById("plan-notas");
            const msg = document.getElementById("plan-msg");
            lista.innerHTML = "";
            // Las filas del plan de antes ya no están en la página: se sueltan del lote.
            vistaPreviaPlan.reiniciar();
            const barraPlan = document.getElementById("plan-barra");
            barraPlan.replaceChildren();
            notasEl.classList.add("hidden");
            msg.textContent = "";
            itemsDelPlan = [];
            if (!planId) { localStorage.removeItem("plan_en_clase"); return; }
            localStorage.setItem("plan_en_clase", planId);

            const plan = planesDelProfesor.find((pl) => pl.id === planId);
            if (plan && plan.notas) {
                notasEl.textContent = plan.notas;
                notasEl.classList.remove("hidden");
            }
            try {
                itemsDelPlan = await PlanClase.itemsDe(sb, planId);
            } catch (e) {
                msg.textContent = "No se pudieron cargar los renglones: " + e.message;
                return;
            }
            if (!itemsDelPlan.length) {
                msg.textContent = "Este plan todavía está vacío.";
                return;
            }
            await cargarPlanHecho();
            // Lo que hay que repasar de la clase pasada va primero (sort estable: el resto en su orden).
            itemsDelPlan.slice().sort((a, b) => repaso.ids.has(b.id) - repaso.ids.has(a.id))
                .forEach((it) => lista.appendChild(pintarRenglonDelPlan(it)));
            // Mirar todas las posiciones de una vez, para buscar a ojo la que toca dar.
            if (itemsDelPlan.some((it) => it.tipo === "posicion")) barraPlan.appendChild(vistaPreviaPlan.control());
        }

        /* Lo que ya se dio del plan en ESTA clase (clase_plan_hecho). Es de la
           clase y no del plan: el mismo plan se da en varias clases. */
        let planHecho = new Set();
        async function cargarPlanHecho() {
            planHecho = new Set();
            if (!currentOpenSessionId) return;
            const { data, error } = await sb.from("clase_plan_hecho").select("plan_item_id").eq("class_session_id", currentOpenSessionId);
            if (error) { console.error(error); return; }
            (data || []).forEach((f) => planHecho.add(f.plan_item_id));
        }

        async function marcarPlanHecho(item, btn) {
            if (!currentOpenSessionId) { setStatus("Abre la clase primero: lo que se da del plan queda en su registro."); return; }
            const hecho = planHecho.has(item.id);
            btn.disabled = true;
            const q = hecho
                ? sb.from("clase_plan_hecho").delete().eq("class_session_id", currentOpenSessionId).eq("plan_item_id", item.id)
                : sb.from("clase_plan_hecho").insert({ class_session_id: currentOpenSessionId, plan_item_id: item.id });
            const { error } = await q;
            btn.disabled = false;
            if (error) { console.error(error); setStatus("No se pudo marcar: " + error.message); return; }
            if (hecho) planHecho.delete(item.id); else planHecho.add(item.id);
            pintarBotonHecho(btn, !hecho);
        }

        function pintarBotonHecho(btn, hecho) {
            btn.setAttribute("aria-pressed", hecho ? "true" : "false");
            btn.textContent = hecho ? "✅ Dado en esta clase" : "☐ Ya lo di";
            btn.classList.toggle("bg-green-100", hecho);
            btn.classList.toggle("dark:bg-green-900", hecho);
            btn.classList.toggle("text-green-800", hecho);
            btn.classList.toggle("dark:text-green-200", hecho);
        }

        /* La clase se puede abrir (o saberse abierta, al recargar) DESPUÉS de
           pintar el plan: entonces se vuelve a leer lo marcado y se repintan
           los botones, o quedarían todos en «Ya lo di» sin serlo. */
        async function refrescarPlanHecho() {
            if (!isTeacher || !itemsDelPlan.length) return;
            await cargarPlanHecho();
            document.querySelectorAll("#plan-items li[data-plan-item]").forEach((li) => {
                const b = li.querySelector("button[aria-pressed]");
                if (b) pintarBotonHecho(b, planHecho.has(li.dataset.planItem));
            });
        }

        function pintarRenglonDelPlan(item) {
            const li = document.createElement("li");
            li.dataset.planItem = item.id;
            li.className = "bg-brand-50 dark:bg-brand-950 rounded-lg px-3 py-2";

            const titulo = document.createElement("p");
            titulo.className = "font-semibold text-brand-700 dark:text-brand-200 break-words";
            titulo.textContent = PlanClase.resumen(item);
            li.appendChild(titulo);

            if (repaso.ids.has(item.id)) {
                const r = document.createElement("p");
                r.className = "plan-repasar text-xs font-semibold text-accent-700 dark:text-accent-400 mt-0.5";
                r.textContent = "🔁 Para repasar: la pregunta de salida de la clase pasada dijo que no quedó.";
                li.appendChild(r);
            }

            const detalle = item.pregunta || item.nota;
            if (detalle) {
                const d = document.createElement("p");
                d.className = "text-xs text-brand-500 dark:text-brand-300 mt-0.5 break-words whitespace-pre-wrap";
                d.textContent = detalle;
                li.appendChild(d);
            }

            const acciones = document.createElement("div");
            acciones.className = "flex items-center gap-1.5 flex-wrap mt-1.5";
            const clases = "text-xs font-semibold px-2 py-1 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-700 dark:text-brand-200 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";

            let vistaWrap = null;
            if (item.tipo === "posicion") {
                /* «Vista previa»: la posición se mira SOLO en tu panel, sin mandarla
                   al tablero de la clase (para eso está «Al tablero»). La misma de
                   Táctica y Archivos: la dibuja el lote cuando la fila entra en
                   pantalla, y dice de quién es la jugada. */
                const previa = document.createElement("button");
                previa.type = "button";
                previa.className = clases;
                previa.textContent = "👁 Vista previa";
                previa.title = "Ver la posición aquí, sin mandarla a la clase";
                acciones.appendChild(previa);
                vistaWrap = document.createElement("div");
                vistaWrap.className = "hidden mt-2";
                vistaPreviaPlan.registrar(vistaWrap, previa, () => renderTacticsPreviewBoard(vistaWrap, item.fen));

                const alTablero = document.createElement("button");
                alTablero.type = "button";
                alTablero.className = clases;
                alTablero.textContent = "📥 Al tablero";
                alTablero.title = "Transmitir esta posición a toda la clase";
                alTablero.addEventListener("click", async () => {
                    await aplicarPosicionEnClase(item.fen, "Posición del plan enviada: ya la ven todos los alumnos.");
                });
                acciones.appendChild(alTablero);

                const votar = document.createElement("button");
                votar.type = "button";
                votar.className = clases;
                votar.textContent = "🗳️ Jugar votando";
                votar.title = "La clase juega esta posición votando cada jugada, contra el motor";
                votar.addEventListener("click", () => jugarVotandoDesde(item.fen));
                acciones.appendChild(votar);

                const calentar = document.createElement("button");
                calentar.type = "button";
                calentar.className = clases;
                calentar.textContent = "🔥 Calentamiento";
                calentar.title = "Que cada alumno la resuelva en su propio tablero mientras empieza la clase";
                calentar.addEventListener("click", () => mandarCalentamiento(item.fen, null, item.pregunta || null));
                acciones.appendChild(calentar);

                if (item.pregunta) {
                    const preguntar = document.createElement("button");
                    preguntar.type = "button";
                    preguntar.className = clases;
                    preguntar.textContent = "❓ Preguntar";
                    preguntar.title = "Abrir la pregunta con esta posición (el enunciado se lo dices tú)";
                    preguntar.addEventListener("click", () => preguntarDelPlan(item));
                    acciones.appendChild(preguntar);
                }
            } else if (item.tipo === "leccion") {
                const abrir = document.createElement("button");
                abrir.type = "button";
                abrir.className = clases;
                abrir.textContent = "📖 Abrir la lección";
                abrir.title = "Abrirla solo en tu pantalla, como el PDF";
                // El plan guarda la lección contada desde 0 (la 5 se guarda
                // como 4) y abrirLeccionLocal() la cuenta desde 1, como el
                // selector de lecciones: sin el +1 abría la de antes, y la
                // primera de un curso no abría nada.
                abrir.addEventListener("click", () => abrirLeccionLocal(item.curso, item.leccion + 1));
                acciones.appendChild(abrir);
            }

            const hechoBtn = document.createElement("button");
            hechoBtn.type = "button";
            hechoBtn.className = clases + " ml-auto";
            hechoBtn.title = "Queda en el registro de esta clase, y en la nota del cierre";
            hechoBtn.addEventListener("click", () => marcarPlanHecho(item, hechoBtn));
            acciones.appendChild(hechoBtn);
            li.appendChild(acciones);
            if (vistaWrap) li.appendChild(vistaWrap);
            pintarBotonHecho(hechoBtn, planHecho.has(item.id));
            return li;
        }

        /* Mismo mecanismo que Táctica y que los archivos PGN: se aplica la
           posición y se abre una pregunta sobre ella.

           `expected_plies` va en 1 y no sale del plan a propósito: el caso de
           todos los días es "¿cuál es la jugada?", y un campo más que llenar al
           armar el plan se queda sin llenar. Si hace falta otra cantidad, el
           panel de Preguntar la cambia como siempre. */
        async function preguntarDelPlan(item) {
            if (!(await aplicarPosicionEnClase(item.fen))) return;
            document.getElementById("question-plies-input").value = 1;
            const { data, error } = await crearPregunta(item.fen, 1);
            if (error) { console.error(error); setStatus("No se pudo crear la pregunta: " + error.message); return; }
            activateTeacherTab("preguntar");
            setStatus("Pregunta abierta desde el plan: " + item.titulo);
            computeEngineAnswer(data.id, item.fen, 1); // en segundo plano
        }

        document.getElementById("plan-select").addEventListener("change", (e) => {
            abrirPlanEnClase(e.target.value);
        });

        /* La bitácora, abierta desde el renglón del alumno. El panel se monta
           entero cada vez: son pocas notas (las últimas cinco) y así no hay que
           acordarse de limpiar lo del alumno anterior — que es justo el descuido
           que dejaría al profesor escribiendo sobre quien no era. */
        /* `posicion` ({fen, texto}) cuando se abre desde el tablero de ESE
           alumno (su respuesta, su práctica): esa posición va marcada. Si no,
           se ofrece la del tablero de la clase, sin marcar. La nota queda en la
           clase abierta (notas_alumno.class_session_id). */
        function abrirNotasEnClase(studentId, nombre, posicion) {
            if (!isTeacher) return;
            const caja = document.getElementById("notas-en-clase");
            document.getElementById("notas-en-clase-titulo").textContent = "📝 Bitácora de " + nombre;
            caja.classList.remove("hidden");
            NotasAlumno.montarPanel(document.getElementById("notas-en-clase-body"), {
                sb,
                alumnoId: studentId,
                profesorId: profile.id,
                compacto: true,
                enClase: {
                    claseId: () => currentOpenSessionId,
                    fen: () => (posicion ? posicion.fen : board.fen()),
                    conPosicion: !!posicion,
                    textoPosicion: posicion ? posicion.texto : "Con la posición del tablero de la clase",
                },
            });
        }

        // Anotar desde donde se está mirando: se abre su bitácora con esa posición.
        function anotarDesde(studentId, nombre, posicion) {
            mostrarPanelAlumnos();
            abrirNotasEnClase(studentId, nombre, posicion);
            const caja = document.getElementById("notas-en-clase");
            caja.scrollIntoView({ block: "nearest" });
            const t = caja.querySelector("textarea");
            if (t) t.focus();
        }

        document.getElementById("notas-en-clase-cerrar").addEventListener("click", () => {
            document.getElementById("notas-en-clase").classList.add("hidden");
        });

        /* Los trofeos del alumno, desde su renglón. Mismo criterio que la
           bitácora: el panel se arma entero cada vez, para no ajustarle a uno
           mirando el total del anterior. Quién puede ajustar lo decide
           ajustar_trofeos() en la base, no este botón. */
        function abrirTrofeosEnClase(studentId, nombre) {
            if (!isTeacher) return;
            const caja = document.getElementById("trofeos-en-clase");
            document.getElementById("trofeos-en-clase-titulo").textContent = "🏆 Trofeos e insignias de " + nombre;
            caja.classList.remove("hidden");
            Trofeos.montarPanel(document.getElementById("trofeos-en-clase-body"), { sb, alumnoId: studentId });
        }

        document.getElementById("trofeos-en-clase-cerrar").addEventListener("click", () => {
            document.getElementById("trofeos-en-clase").classList.add("hidden");
        });

        // ---------- Los trofeos del alumno (se acumulan de clase en clase) ----------
        // Uno por cada respuesta marcada ✅ más los ajustes del profesor; la
        // cuenta la hace trofeos_de() en la base. Se vuelve a pedir cada vez que
        // el profesor califica o ajusta: así un ✅ cambiado a ❌ también resta.
        async function cargarMisTrofeos() {
            if (isTeacher || esObservador || !window.Trofeos) return;
            const [t, p] = await Promise.all([Trofeos.cargar(sb), Trofeos.premios(sb, profile.id)]);
            const insEl = document.getElementById("mis-insignias");
            insEl.innerHTML = "";
            if (p && p.insignias_total) insEl.appendChild(Trofeos.chipsInsignias(p.insignias, "total"));
            const totalEl = document.getElementById("mis-trofeos-total");
            const detalleEl = document.getElementById("mis-trofeos-detalle");
            if (!t) {
                totalEl.textContent = "🏆 —";
                detalleEl.textContent = "No se pudieron cargar tus trofeos.";
                return;
            }
            totalEl.textContent = "🏆 " + Trofeos.texto(t.total);
            detalleEl.textContent = t.total
                ? "Se suman de clase en clase: uno por cada respuesta correcta" + (t.ajustes ? ", más los que ajustó tu profesor." : ".")
                : "Cada respuesta que tu profesor marque correcta te da un trofeo.";
        }

        async function setActivePlayer(studentId, color) {
            const { error } = await sb.from("game_state").update({
                active_player_id: studentId,
                active_player_color: studentId ? (color || "both") : "both",
            }).eq("id", myGameStateId);
            if (error) {
                console.error(error);
                setStatus("No se pudo actualizar el control del tablero: " + error.message);
                return;
            }
            // La lista no espera el eco de Realtime: con 20 alumnos, el profe ve al
            // toque a quién le dio el control (y su color). El eco llega igual.
            activePlayerId = studentId;
            activePlayerColor = studentId ? (color || "both") : "both";
            renderStudentsList();
        }

        // ---------- Levantar la mano (solo alumnos) ----------
        // Vive en la misma presencia (sin tabla nueva): cada quien solo puede anunciar su
        // propia mano. Para que el profesor pueda "bajarla" de vuelta (tras atender al
        // alumno) se usa un mensaje broadcast en el mismo canal, que el alumno escucha y
        // aplica sobre su propia presencia.
        let handRaised = false;

        function updateRaiseHandBtn() {
            const btn = document.getElementById("raise-hand-btn");
            if (!btn) return;
            btn.textContent = handRaised ? "✋ Bajar la mano" + (lugarEnLaFila ? " (lugar " + lugarEnLaFila.lugar + " de " + lugarEnLaFila.total + ")" : "") : "🖐️ Levantar la mano";
            btn.setAttribute("aria-pressed", handRaised ? "true" : "false");
            btn.classList.toggle("bg-accent-500", handRaised);
            btn.classList.toggle("hover:bg-accent-600", handRaised);
            btn.classList.toggle("text-brand-900", handRaised);
            btn.classList.toggle("bg-brand-100", !handRaised);
            btn.classList.toggle("hover:bg-brand-200", !handRaised);
            btn.classList.toggle("dark:bg-brand-800", !handRaised);
            btn.classList.toggle("dark:hover:bg-brand-700", !handRaised);
            btn.classList.toggle("text-brand-700", !handRaised);
            btn.classList.toggle("dark:text-brand-200", !handRaised);
        }

        // Cuándo levantó la mano: el profe ve la cola en ese orden.
        let handAt = null;

        /* Las reacciones de la llamada («No entendí», «Más lento», «Sí», «No»)
           y la pregunta de sí o no del profe van por la MISMA presencia que la
           mano: no se guardan en ningún lado y se van con la clase. Ver
           «Reacciones y preguntas de sí o no» en docs/decisiones/clase-en-vivo.md.
           Cada una lleva su hora, que es lo que hace que se note como nueva. */
        let reaccionPresencia = null;    // alumno: { tipo, at }
        let respuestaPresencia = null;   // alumno: { p: hora de la pregunta, v: "si" | "no" }
        let preguntaPresencia = null;    // profe: { at } mientras la pregunta está abierta
        let preguntaDelProfe = null;     // alumno: la pregunta abierta que anuncia su profe
        let llamarA = null;              // profe: { id, at } a quién le avisa que lo espera en la llamada
        let privadoPresencia = null;     // profe: { id, at } a quién le habla en privado
        let privadoVisto = undefined;    // alumno: la última conversación privada ya avisada
        let llamadoVisto = null;         // alumno: la hora del último aviso de su profe ya dicho
        const reaccionesVistas = new Map();   // profe: alumno → hora de la última reacción ya avisada
        const respuestasVistas = new Map();   // profe: alumno → la respuesta ya contada
        function revisarReaccionesYPregunta(state) {
            if (!llamada || esObservador) return;
            if (!isTeacher) {
                const delProfe = ((state[boardOwnerId] || [])[0]) || null;
                const p = delProfe && delProfe.pregunta_si_no && delProfe.pregunta_si_no.at ? delProfe.pregunta_si_no : null;
                const antes = preguntaDelProfe;
                preguntaDelProfe = p;
                if ((p && p.at) !== (antes && antes.at)) llamada.pregunta(Boolean(p));
                // Su profe le habla en privado a él, a otro, o volvió a hablarle a todos.
                const pv = delProfe && delProfe.privado && delProfe.privado.id ? delProfe.privado : null;
                const clavePv = pv ? pv.id + "|" + pv.at : null;
                if (clavePv !== privadoVisto) {
                    const antes = privadoVisto;
                    privadoVisto = clavePv;
                    if (antes !== undefined || pv) llamada.privado(pv ? (pv.id === profile.id ? "yo" : "otro") : null);
                }
                // Su profe lo espera en la llamada («Avisarle»).
                const l = delProfe && delProfe.llamar_a;
                if (l && l.id === profile.id && l.at && l.at !== llamadoVisto) {
                    const primera = llamadoVisto === null;
                    llamadoVisto = l.at;
                    if (!primera || Date.now() - new Date(l.at).getTime() < 60000) llamada.teLlaman();
                }
                return;
            }
            // El profe: quién de la clase no entró a la llamada cambia con la presencia.
            llamada.refrescar();
            const reciente = (at) => at && Date.now() - new Date(at).getTime() < 60000;
            for (const [id, info] of onlineStudents) {
                const r = info.reaccion;
                if (r && r.at && reaccionesVistas.get(id) !== r.at) {
                    const primeraVez = !reaccionesVistas.has(id);
                    reaccionesVistas.set(id, r.at);
                    // Al recargar la página no se vuelven a avisar las de antes.
                    const esRespuesta = Boolean(preguntaPresencia && info.respuesta && info.respuesta.p === preguntaPresencia.at && (r.tipo === "si" || r.tipo === "no"));
                    if (!primeraVez || reciente(r.at)) llamada.reaccion(id, nombreDeConectado(id), r.tipo, esRespuesta);
                }
            }
            if (preguntaPresencia) llamada.respuestas(conteoDeLaPregunta());
        }
        function conteoDeLaPregunta() {
            const c = { si: [], no: [], faltan: [] };
            for (const [id, info] of onlineStudents) {
                const r = info.respuesta;
                const v = r && preguntaPresencia && r.p === preguntaPresencia.at ? r.v : null;
                (v === "si" ? c.si : v === "no" ? c.no : c.faltan).push(nombreDeConectado(id));
            }
            return c;
        }
        async function setHandRaised(value) {
            handRaised = !!value;
            handAt = handRaised ? (handAt || new Date().toISOString()) : null;
            if (!handRaised) lugarEnLaFila = null;
            updateRaiseHandBtn();
            await anunciarPresencia();
        }

        /* El alumno sabe su lugar en la fila de manos. Sale de la misma
           presencia y con el MISMO orden que ve el profe en su lista (primero
           las manos, por hand_at: renderStudentsList), así que «lugar 2» es el
           segundo que ve el profe. Se dice al levantarla y cada vez que avanza
           (la región de #clase-voz, sin robar el foco), y va en el botón. */
        let lugarEnLaFila = null;   // {lugar, total} o null
        function lugarEnLaFilaDeManos(alumnos, yo) {
            const llegada = (info) => (info.hand_at ? new Date(info.hand_at).getTime() : Infinity);
            const fila = [...alumnos].filter(([, info]) => info && info.hand_raised)
                .sort((a, b) => llegada(a[1]) - llegada(b[1]));
            const i = fila.findIndex(([id]) => id === yo);
            return i < 0 ? null : { lugar: i + 1, total: fila.length };
        }
        function avisarLugarEnLaFila() {
            if (isTeacher || esObservador) return;
            const antes = lugarEnLaFila;
            lugarEnLaFila = handRaised ? lugarEnLaFilaDeManos(onlineStudents, profile.id) : null;
            updateRaiseHandBtn();
            const ahora = lugarEnLaFila;
            if (!ahora || (antes && antes.lugar === ahora.lugar)) return;
            const texto = ahora.lugar === 1
                ? (ahora.total === 1 ? "Tu mano es la única levantada: tu profe la ve primero." : "Tu mano es la primera de la fila: sigues tú.")
                : (antes && ahora.lugar < antes.lugar ? "Avanzaste: vas" : "Vas") + " en el lugar " + ahora.lugar + " de la fila de manos (hay " + ahora.total + " manos levantadas).";
            const r = document.getElementById("clase-voz");
            if (r) { r.textContent = ""; setTimeout(() => { r.textContent = texto; }, 60); }
        }

        /* Todo anuncio de la presencia sale por acá, nunca con track() suelto.
           Realtime deja a cada uno 5 anuncios (track o untrack) cada 30 s por
           canal, y con el sexto CIERRA el canal: el alumno sigue viendo la clase
           (el tablero va por otro canal, y su latido de asistencia sigue), pero
           desaparece de «Alumnos conectados» del profe y no vuelve hasta que
           recarga. No da ningún error en su pantalla. Pasó el 17/10/2026: en la
           competencia cada ejercicio resuelto anunciaba, y quien resolvía 8 o 10
           en 30 s se quedaba fuera (en el registro de Realtime,
           `ClientPresenceRateLimitReached`). Ver «La presencia tiene un tope de
           anuncios» en docs/decisiones/clase-en-vivo.md.
           Por eso salen como mucho `tope` en `ventanaMs` (uno menos y un segundo
           más que Realtime, por margen); lo que pide anunciar de más espera su
           lugar y sale UNO solo, con lo último que haya (metaDePresencia se arma
           al mandar). Devuelve una promesa que se cumple cuando salió. */
        const cupoDePresencia = { tope: 4, ventanaMs: 31000 };
        let presenciaEnviados = [];     // cuándo salió cada anuncio en este canal
        let presenciaPendiente = null;  // { timer, promesa, cumplir } del que espera su lugar
        function anunciarPresencia() {
            if (!presenceChannel) return Promise.resolve();
            if (presenciaPendiente) return presenciaPendiente.promesa;
            const ahora = Date.now();
            presenciaEnviados = presenciaEnviados.filter((t) => ahora - t < cupoDePresencia.ventanaMs);
            const espera = presenciaEnviados.length < cupoDePresencia.tope
                ? 0 : presenciaEnviados[0] + cupoDePresencia.ventanaMs - ahora;
            if (espera <= 0) return enviarAnuncioDePresencia();
            let cumplir;
            const promesa = new Promise((r) => { cumplir = r; });
            presenciaPendiente = { promesa, cumplir, timer: null };
            // setTimeout puede saltar un milisegundo antes de lo pedido (lo
            // mide Date.now, redondeado): si se adelantó, espera lo que falta
            // en vez de mandar un anuncio de más dentro de la ventana.
            const esperarLugar = (ms) => {
                presenciaPendiente.timer = setTimeout(() => {
                    const falta = presenciaEnviados.length < cupoDePresencia.tope
                        ? 0 : presenciaEnviados[presenciaEnviados.length - cupoDePresencia.tope] + cupoDePresencia.ventanaMs - Date.now();
                    if (falta > 0) { esperarLugar(falta + 1); return; }
                    const p = presenciaPendiente;
                    presenciaPendiente = null;
                    enviarAnuncioDePresencia().finally(() => p && p.cumplir());
                }, ms);
            };
            esperarLugar(espera);
            return promesa;
        }
        async function enviarAnuncioDePresencia() {
            presenciaEnviados.push(Date.now());
            try {
                if (presenceChannel) await presenceChannel.track(metaDePresencia());
            } catch (e) { console.error(e); }
        }
        // Un canal recién suscrito es otro en Realtime: arranca con el cupo entero.
        function reiniciarCupoDePresencia() {
            presenciaEnviados = [];
            if (presenciaPendiente) {
                clearTimeout(presenciaPendiente.timer);
                const p = presenciaPendiente;
                presenciaPendiente = null;
                p.cumplir(); // el anuncio de la suscripción lleva lo último
            }
        }

        /* Lo que cada uno anuncia de sí mismo en la presencia, armado SIEMPRE
           entero: track() reemplaza todo lo anterior, así que tres llamadas que
           mandaban cada una lo suyo se pisaban (levantar la mano borraba a quién
           miraba el profe, y al revés). */
        let calentamientoResuelto = null;   // el `at` del calentamiento que ya resolvió
        function metaDePresencia() {
            return {
                email: profile.email,
                full_name: profile.full_name || "",
                // Quien observa entra como "supervision": no es alumno,
                // así que no aparece en la lista de alumnos ni en el
                // chat, y el profesor ve que está mirando.
                role: esObservador ? "supervision" : vistaPrevia ? "vista-previa" : comoAlumnoDeOtro ? "alumno" : profile.role,
                como: esObservador ? observaDesde.etiqueta : undefined,
                online_at: new Date().toISOString(),
                mirando_a: mirandoA,
                hand_raised: handRaised,
                hand_at: handAt,
                // La llamada: la última reacción, la respuesta a la pregunta de sí o no
                // (alumno) y la pregunta abierta (profe).
                reaccion: reaccionPresencia || undefined,
                respuesta: respuestaPresencia || undefined,
                pregunta_si_no: preguntaPresencia || undefined,
                llamar_a: llamarA || undefined,
                privado: privadoPresencia || undefined,
                calentamiento: calentamientoResuelto,
                // Lo que lleva del calentamiento de 20 ejercicios (js/clase-tanda.js).
                tanda: tandaPresencia || undefined,
                // Lo que lleva de la práctica de Formación Ajedrez (js/clase-formacion.js).
                formacion: formacionPresencia || undefined,
                // La Fotografía en curso (solo el profe): ver dictarFotografiaDeLaPresencia.
                fotografia: fotoEnCurso || undefined,
                // El entrenamiento que el profe pide abrir (js/clase-entrenamientos.js).
                entreno: entrenoEnCurso || undefined,
                // Alumno: cuántos lleva del entrenamiento que abrió el profe (js/clase-entrenamientos.js).
                entreno_hechos: entrenoHechosPresencia || undefined,
            };
        }

        /* La Fotografía (Tipos de entrenamiento) dicha: la posición entera, ANTES
           de que se oculten las piezas, y cuántos segundos hay para memorizarla.
           Es el único momento en que dictar las treinta y dos piezas es lo que
           corresponde —en una jugada normal tapa lo que cambió, por eso el
           recuadro no lo hace solo—: el ejercicio ES verlas. Va al aviso del
           recuadro, que se lee en Modo Adaptado y con «Activar voz». */
        let fotoEnCurso = null;         // profe: {fen, segundos, hasta} mientras se ve la foto
        let ultimaFotoDictada = null;   // alumno: {fen, hasta}, para no dictar la misma dos veces
        function dictarFotografia(p) {
            if (!p || !p.fen || !claseAcc || !window.BlindNotation || !BlindNotation.positionSentence) return;
            let g = null;
            try { g = new Chess(p.fen); } catch (e) { g = null; }
            if (!g) return;
            const seg = Math.max(0, parseInt(p.segundos, 10) || 0);
            const hasta = p.hasta ? new Date(p.hasta).getTime() : Date.now() + seg * 1000;
            if (ultimaFotoDictada && ultimaFotoDictada.fen === p.fen && Math.abs(ultimaFotoDictada.hasta - hasta) < 5000) return;
            ultimaFotoDictada = { fen: p.fen, hasta };
            claseAcc.decir("Fotografía: tu profe te muestra esta posición"
                + (seg ? " " + seg + (seg === 1 ? " segundo" : " segundos") : "")
                + " y después oculta las piezas. Memorízala. " + BlindNotation.positionSentence(g));
        }

        /* El aviso de la Fotografía llega por un mensaje suelto del canal: quien
           recargaba (o entraba) durante esos segundos no lo oía, y se quedaba con
           las piezas por ocultarse sin saber que era una foto. Por eso el profe la
           lleva también en SU presencia mientras dura ({fen, segundos, hasta}), que
           sí le llega entera a quien se conecta: se dicta con los segundos que
           quedan. La misma foto no se dicta dos veces (ultimaFotoDictada). */
        function dictarFotografiaDeLaPresencia(state) {
            if (isTeacher || esObservador) return;
            for (const key of Object.keys(state || {})) {
                if (key === profile.id) continue;
                const f = (state[key] || []).map((m) => m && m.fotografia).find((x) => x && x.fen && x.hasta);
                if (!f) continue;
                const quedan = Math.ceil((new Date(f.hasta).getTime() - Date.now()) / 1000);
                if (!(quedan > 0)) continue;
                dictarFotografia({ fen: f.fen, segundos: Math.min(quedan, parseInt(f.segundos, 10) || quedan), hasta: f.hasta });
                return;
            }
        }

        function lowerStudentHand(studentId) {
            if (!presenceChannel) return;
            presenceChannel.send({ type: "broadcast", event: "lower_hand", payload: { studentId } });
        }

        const raiseHandBtn = document.getElementById("raise-hand-btn");
        if (raiseHandBtn) raiseHandBtn.addEventListener("click", () => setHandRaised(!handRaised));

        function subscribePresence() {
            // La vista previa entra con otra clave: con la misma, su anuncio se mezclaría con el de la ventana del profe.
            presenceChannel = sb.channel(presenceChannelName(), { config: { presence: { key: vistaPrevia ? profile.id + ":vista-previa" : profile.id } } });
            presenceChannel.on("presence", { event: "sync" }, () => {
                const state = presenceChannel.presenceState();
                onlineStudents.clear();
                const mirando = [];
                const meMiran = [];
                for (const key of Object.keys(state)) {
                    const meta = state[key][0];
                    // Con dos pestañas abiertas hay dos metas: basta con que una lo mire.
                    const loMira = (state[key] || []).some((m) => m && m.mirando_a === profile.id);
                    if (loMira && key !== profile.id) {
                        meMiran.push(meta && meta.role === "supervision"
                            ? (meta.full_name || "Alguien") + " (" + (meta.como || "supervisión") + ")"
                            : (meta && meta.full_name) || "Tu profe");
                    }
                    if (meta && meta.role === "alumno") {
                        if (isTeacher && sacadosDeLaClase.has(key)) continue;
                        onlineStudents.set(key, { email: meta.email, full_name: meta.full_name, hand_raised: !!meta.hand_raised, hand_at: meta.hand_at || null, reaccion: meta.reaccion || null, respuesta: meta.respuesta || null, calentamiento: meta.calentamiento || null, tanda: meta.tanda || null, formacion: meta.formacion || null, entreno_hechos: meta.entreno_hechos || null });
                    } else if (meta && meta.role === "supervision") {
                        // Si además está mirando la partida de un alumno, el profe lo sabe.
                        const suya = meta.mirando_a && practiceStudentBoards[meta.mirando_a];
                        mirando.push({ nombre: meta.full_name || "Alguien", como: meta.como || "supervisión", partida: suya ? suya.nombre : null });
                    }
                }
                dictarFotografiaDeLaPresencia(state);
                revisarReaccionesYPregunta(state);
                if (!isTeacher && !esObservador) pintarEntrenoDelProfe(state);
                if (!isTeacher && !esObservador) { pintarMiFoto(); renderCompanerosList(); avisarLugarEnLaFila(); }
                renderStudentsList();
                pintarCuentaCalentamiento();
                if (isTeacher && tandaActual) { anotarTandaDeLaPresencia(); pintarTandaProfe(); }
                // En la competencia, el alumno ve su puesto: sale de lo que anuncian los demás.
                else if (!isTeacher && !esObservador && tandaMia && tandaEsReto()) pintarTandaAlumno();
                if (isTeacher && formacionActual) { anotarFormacionDeLaPresencia(); pintarFormacionProfe(); }
                pintarEquiposProfe();
                if (isTeacher) { pintarAciertosDelEntreno(); anotarConectados(); revisarCallados(); pintarQuienesEntraron(); }
                pintarObservadores(mirando);
                if (!isTeacher && !esObservador) pintarTeMiran(meMiran);
                // El nombre del elegido sale de la presencia: al recargar llega después.
                if (isTeacher && elegidoActual) pintarElegido(elegidoActual);
                // Quien se acaba de conectar aparece en la cuenta, con cero.
                if (isTeacher) pintarTurnos();
                // La lista de "con quién chatear" solo muestra alumnos conectados ahora
                // mismo a la clase (ver renderChatStudentOptions) — cada vez que cambia
                // quién está conectado, se refresca también esa lista.
                if (isTeacher) renderChatStudentOptions();
                /* Acá vivía el primer disparador de "esto ya es una clase": que
                   se conectara un alumno. Se fue cuando la clase pasó a abrirla
                   SOLO el profesor —ver «La sesión en vivo se abre cuando el
                   profesor la abre»—, y no por limpieza: sin clase abierta la
                   RLS no le entrega el tablero al alumno, así que no puede
                   conectarse, y el único que llegaba a dispararlo era el rastro
                   de la clase recién cerrada. Reabrir por ahí dejaba una clase
                   fantasma que crecía sola hasta el día siguiente. */
            });
            presenceChannel.on("broadcast", { event: "fotografia" }, (msg) => {
                if (!isTeacher) dictarFotografia(msg.payload);
            });
            presenceChannel.on("broadcast", { event: "sacar" }, (msg) => { recibirAvisoDeSacar(msg.payload); });
            presenceChannel.on("broadcast", { event: "lower_hand" }, (msg) => {
                if (!isTeacher && handRaised && msg.payload && msg.payload.studentId === profile.id) {
                    setHandRaised(false);
                }
            });
            const canal = presenceChannel;
            canal.subscribe(async (status) => {
                if (canal !== presenceChannel) return;
                if (status === "SUBSCRIBED") {
                    reiniciarCupoDePresencia();
                    await anunciarPresencia();
                } else if (status === "CLOSED" && !meSacaron) {
                    /* Realtime cerró el canal (el tope de anuncios u otro corte
                       del servidor): un canal cerrado no se vuelve a abrir solo,
                       como sí uno que se cae por la red. Se arma otro, con una
                       espera al azar para que no vuelvan todos en el mismo
                       segundo. Quedar fuera de la clase cierra a propósito. */
                    setTimeout(() => {
                        if (meSacaron || canal !== presenceChannel) return;
                        try { sb.removeChannel(canal); } catch (e) { console.error(e); }
                        subscribePresence();
                    }, 1000 + Math.random() * 3000);
                }
            });
        }

        // El profesor dice en su presencia a quién está mirando (o a nadie, con null).
        async function anunciarMirada(studentId) {
            mirandoA = studentId || null;
            if (!presenceChannel || !veLaPractica()) return;
            await anunciarPresencia();
        }

        /* Al alumno: quién está mirando su partida. Solo mientras tiene una
           práctica: fuera de ella no hay «su partida» que mirar. */
        function pintarTeMiran(nombres) {
            const el = document.getElementById("practica-te-miran");
            if (!el) return;
            el.hidden = !nombres.length;
            el.textContent = nombres.length
                ? "👁 " + nombres.join(", ") + (nombres.length === 1 ? " está mirando tu partida." : " están mirando tu partida.")
                : "";
        }

        /* Al profesor: quién de supervisión o coordinación está mirando. A quien observa:
           cuántos alumnos hay conectados y quiénes. */
        function pintarObservadores(mirando) {
            if (isTeacher) {
                const el = document.getElementById("observadores");
                if (!el) return;
                el.hidden = !mirando.length;
                // Si además mira la partida de un alumno, se dice cuál: ayudar a tu alumno
                // sin que lo sepas no es supervisar.
                // Cada quien con de dónde viene: supervisión o coordinación.
                el.textContent = mirando.length
                    ? "👁 " + mirando.map((m) => m.nombre + " (" + m.como + ")").join(", ")
                        + (mirando.length === 1 ? " está mirando la clase." : " están mirando la clase.")
                        + mirando.filter((m) => m.partida).map((m) => " " + m.nombre + " está en la partida de " + m.partida + ".").join("")
                    : "";
            } else if (esObservador) {
                const nombres = Array.from(onlineStudents.values()).map((i) => i.full_name || i.email || "Alumno");
                document.getElementById("observador-conectados").textContent = nombres.length
                    ? "Conectados ahora (" + nombres.length + "): " + nombres.join(", ") + "."
                    : "Todavía no hay alumnos conectados.";
            }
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

        // ---------- Partidas guardadas (PGN) ----------
        /* El PGN de la clase: desde SU posición de arranque, con las variantes y
           los comentarios (ver js/pgn-clase.js). `soloLinea` es para archivar una
           línea que se reemplaza: esa va sola, sin las variantes de la actual. */
        /* La clase en crudo, con la misma forma que recibe PgnClase.armar():
           se guarda al lado del PGN (saved_games.datos) para que «Repasar mis
           clases» la recorra jugada por jugada, con los comentarios y las
           variantes, sin volver a parsear el PGN. */
        function datosDeLaClase(moves, soloLinea) {
            return {
                inicio: board.startFen || null,
                jugadas: moves.slice(),
                variantes: soloLinea ? [] : variantNodes.map((n) => ({ id: n.id, parent_id: n.parent_id, root_ply: n.root_ply, san: n.san })),
                comentarios: soloLinea ? {} : Object.assign({}, comentariosClase),
            };
        }
        /* Lo que hay en el tablero, para no guardar dos veces la misma clase:
           si el profe ya la guardó con el botón y no cambió nada, al cerrar no
           se vuelve a guardar. */
        let firmaGuardada = null;
        function firmaDeLaClase() {
            return JSON.stringify([board.startFen || null, board.moves(), variantNodes.length, comentariosClase]);
        }

        function pgnDeLaClase(moves, soloLinea) {
            return PgnClase.armar({
                inicio: board.startFen,
                jugadas: moves,
                variantes: soloLinea ? [] : variantNodes,
                comentarios: comentariosClase,
                encabezados: { Annotator: profile.full_name || "?" },
            });
        }

        function downloadText(filename, text) {
            const blob = new Blob([text], { type: "application/x-chess-pgn" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }

        // La lista completa de partidas guardadas (con descargar/eliminar) vive en
        // partidas.html — aquí ya no hace falta duplicarla: "💾 Guardar PGN" en la barra
        // del profesor guarda la fila (para que siga apareciendo ahí) y descarga el PGN
        // al toque, en un solo clic.

        // ---------- Chat privado con el profesor ----------
        // Cada fila pertenece a la conversación de un alumno (student_id), la haya escrito
        // el alumno o el profesor respondiéndole. Un alumno solo ve su propia conversación;
        // el profesor elige con cuál alumno está hablando en cada momento (chatStudentId).
        // Nadie ve la conversación de otro — ni siquiera otro alumno.
        let chatStudentId = null; // solo lo usa el profesor
        const chatStudents = []; // [{id, full_name, email}], para el selector del profesor
        const chatUnseen = new Set(); // ids de alumnos con mensajes nuevos en un chat que el profesor no tiene abierto

        function currentChatThreadId() {
            return isTeacher ? chatStudentId : profile.id;
        }

        function renderChatMessages(messages) {
            const listEl = document.getElementById("chat-messages");
            if (!messages.length) {
                listEl.innerHTML = '<li class="text-brand-450 dark:text-brand-350 text-center py-2">Todavía no hay mensajes…</li>';
                return;
            }
            // Solo hace auto-scroll si ya se estaba viendo el final: así no se interrumpe a
            // quien subió a leer mensajes anteriores cuando llega uno nuevo.
            const wasNearBottom = listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 40;
            listEl.innerHTML = "";
            for (const m of messages) {
                // Quien escribe en el hilo de un alumno y no es ese alumno es del lado del profe;
                // un profesor que estudia escribe en SU hilo, como alumno.
                const isFromTeacher = !!m.profiles && (m.profiles.role === "profesor" || m.profiles.is_admin === true) && m.sender_id !== m.student_id;
                const isOwn = m.sender_id === profile.id;
                // Recuadro de chat estilo mensajería: los mensajes propios a la derecha, los
                // del otro lado de la conversación a la izquierda — sin importar el rol de
                // quien está mirando (para el alumno "propio" es él mismo; para el profesor,
                // sus propias respuestas).
                const row = document.createElement("li");
                row.className = "flex " + (isOwn ? "justify-end" : "justify-start");
                const bubble = document.createElement("div");
                bubble.className = "max-w-[85%] rounded-2xl px-3 py-2 " +
                    (isOwn
                        ? "bg-accent-500 text-brand-900 rounded-br-sm"
                        : (isFromTeacher
                            ? "bg-accent-500/15 border border-accent-500/30 text-brand-700 dark:text-brand-200 rounded-bl-sm"
                            : "bg-brand-100 dark:bg-brand-800 text-brand-700 dark:text-brand-200 rounded-bl-sm"));
                const header = document.createElement("div");
                header.className = "flex items-center gap-1.5 mb-0.5";
                const name = document.createElement("span");
                name.className = "font-semibold text-xs truncate " + (isOwn ? "text-brand-900" : (isFromTeacher ? "text-accent-600 dark:text-accent-400" : "text-brand-700 dark:text-brand-200"));
                // Nunca innerHTML: full_name/email/body vienen de otros usuarios.
                name.textContent = isOwn ? "Tú" : ((m.profiles && (m.profiles.full_name || m.profiles.email)) || "Alguien");
                header.appendChild(name);
                if (isFromTeacher && !isOwn) {
                    const roleBadge = document.createElement("span");
                    roleBadge.className = "text-[10px] font-bold uppercase tracking-wide text-accent-600 dark:text-accent-400 shrink-0";
                    roleBadge.textContent = "Profesor";
                    header.appendChild(roleBadge);
                }
                const time = document.createElement("span");
                time.className = "text-[10px] ml-auto shrink-0 " + (isOwn ? "text-brand-900/60" : "text-brand-450 dark:text-brand-350");
                time.textContent = new Date(m.created_at).toLocaleTimeString("es-CR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Costa_Rica" });
                header.appendChild(time);
                const body = document.createElement("p");
                body.className = "text-sm break-words " + (isOwn ? "text-brand-900" : "");
                body.textContent = m.body;
                bubble.appendChild(header);
                bubble.appendChild(body);
                row.appendChild(bubble);
                listEl.appendChild(row);
            }
            if (wasNearBottom) listEl.scrollTop = listEl.scrollHeight;
            // Para el chat de la pantalla completa (js/clase-presentacion.js): si el
            // último lo mandó el otro lado, con el chat cerrado se avisa en el botón.
            const ultimo = messages[messages.length - 1];
            document.dispatchEvent(new CustomEvent("chat-clase-pintado", {
                detail: { id: ultimo.id, ajeno: ultimo.sender_id !== profile.id },
            }));
        }

        async function loadChatMessages() {
            const threadId = currentChatThreadId();
            if (!threadId) { renderChatMessages([]); return; }
            // "profiles!class_chat_messages_sender_id_fkey": la tabla tiene DOS relaciones
            // con profiles (sender_id y student_id), así que hay que decirle a PostgREST
            // cuál usar — sin esto la consulta fallaba (ambigua) y el chat nunca cargaba.
            const { data, error } = await sb.from("class_chat_messages")
                .select("*, profiles!class_chat_messages_sender_id_fkey(full_name, email, role, is_admin)")
                .eq("student_id", threadId)
                .order("created_at", { ascending: false })
                .limit(150);
            if (error) { console.error(error); return; }
            renderChatMessages((data || []).slice().reverse());
        }

        // ---------- Selector de alumno (solo profesor) ----------
        function renderChatStudentOptions() {
            const select = document.getElementById("chat-student-select");
            const prevValue = select.value;
            select.innerHTML = "";
            // Solo alumnos conectados ahora mismo a la clase (ver onlineStudents, la misma
            // lista de presencia de "Alumnos conectados") — con muchos alumnos registrados
            // en la Academia, no tiene sentido buscar entre todos para hablar con quien SÍ
            // está en esta clase ahora. Excepción: si ya se estaba viendo la conversación
            // con alguien que justo se desconectó, se lo deja igual (marcado aparte) para
            // no perder de golpe esa conversación abierta.
            const visible = chatStudents.filter((s) => onlineStudents.has(s.id) || s.id === chatStudentId);
            for (const s of visible) {
                const opt = document.createElement("option");
                opt.value = s.id;
                const online = onlineStudents.has(s.id);
                opt.textContent = (chatUnseen.has(s.id) ? "🔴 " : "") + (s.full_name || s.email) + (online ? "" : " (desconectado)");
                select.appendChild(opt);
            }
            if (prevValue && visible.some((s) => s.id === prevValue)) select.value = prevValue;
            const anyToShow = visible.length > 0;
            document.getElementById("chat-no-students").classList.toggle("hidden", anyToShow);
            document.getElementById("chat-no-students").textContent = chatStudents.length
                ? "Ningún alumno está conectado a la clase ahora mismo."
                : "Todavía no hay alumnos registrados.";
            document.getElementById("chat-form").classList.toggle("hidden", !anyToShow);
        }

        async function loadChatStudents() {
            // Los alumnos de ESTE profesor. Ya no basta con mirar una columna:
            // la relación vive en profile_teachers (un alumno puede tener varios).
            const { data, error } = await sb.rpc("alumnos_del_profesor", { p_profesor: boardOwnerId });
            if (error) { console.error(error); return; }
            chatStudents.length = 0;
            chatStudents.push(...(data || []));
            if (!chatStudentId || !chatStudents.some((s) => s.id === chatStudentId)) {
                // Por defecto, empezar la conversación con el primer alumno CONECTADO — no
                // tiene sentido abrir de entrada el chat de alguien que ni siquiera está en
                // la clase ahora mismo.
                const firstOnline = chatStudents.find((s) => onlineStudents.has(s.id));
                chatStudentId = firstOnline ? firstOnline.id : null;
            }
            renderChatStudentOptions();
            document.getElementById("chat-student-select").value = chatStudentId || "";
            await loadChatMessages();
        }

        document.getElementById("chat-student-select").addEventListener("change", async (e) => {
            chatStudentId = e.target.value || null;
            chatUnseen.delete(chatStudentId);
            renderChatStudentOptions();
            await loadChatMessages();
        });

        // Solo los hilos que esta pantalla muestra: el del propio alumno, o los de
        // los alumnos de este profesor. Sin filtro, cada mensaje de cualquier clase
        // de la plataforma le llegaba a todas las clases abiertas y Realtime revisaba
        // la RLS una vez por cada una (ver «Realtime escucha solo lo que la pantalla
        // muestra»). El filtro `in` acepta hasta 100 valores: de a 100.
        // El DELETE va aparte y sin filtro porque Realtime no filtra borrados; es
        // raro (solo «Vaciar esta conversación») y el callback descarta los ajenos.
        function filtrosDelChat() {
            if (!isTeacher) return ["student_id=eq." + profile.id];
            const ids = chatStudents.map((s) => s.id);
            const filtros = [];
            for (let i = 0; i < ids.length; i += 100) filtros.push("student_id=in.(" + ids.slice(i, i + 100).join(",") + ")");
            return filtros;
        }

        function subscribeChat() {
            const canal = sb.channel("class-chat-messages-changes");
            for (const filter of filtrosDelChat()) {
                canal.on("postgres_changes", { event: "INSERT", schema: "public", table: "class_chat_messages", filter }, alCambiarElChat);
                canal.on("postgres_changes", { event: "UPDATE", schema: "public", table: "class_chat_messages", filter }, alCambiarElChat);
            }
            canal.on("postgres_changes", { event: "DELETE", schema: "public", table: "class_chat_messages" }, alCambiarElChat);
            canal.subscribe();

            function alCambiarElChat(payload) {
                const affectedStudentId = (payload.new && payload.new.student_id) || (payload.old && payload.old.student_id);
                if (affectedStudentId === currentChatThreadId()) {
                    loadChatMessages();
                } else if (isTeacher && affectedStudentId && payload.eventType === "INSERT") {
                    // Mensaje nuevo en la conversación de otro alumno: se marca en el
                    // selector en vez de interrumpir la conversación que se está viendo.
                    chatUnseen.add(affectedStudentId);
                    renderChatStudentOptions();
                    const student = chatStudents.find((s) => s.id === affectedStudentId);
                    setStatus("💬 Nuevo mensaje de " + (student ? (student.full_name || student.email) : "un alumno") + " en su chat privado.");
                }
            }
        }

        document.getElementById("chat-form").addEventListener("submit", async (e) => {
            e.preventDefault();
            const threadId = currentChatThreadId();
            if (!threadId) return;
            const input = document.getElementById("chat-input");
            const body = input.value.trim();
            if (!body) return;
            input.value = "";
            const { error } = await sb.from("class_chat_messages").insert({ sender_id: profile.id, student_id: threadId, body });
            if (error) { console.error(error); setStatus("No se pudo enviar el mensaje: " + error.message); }
        });

        // Vaciar borra el hilo ENTERO de ese alumno, sus mensajes incluidos: eso es lo que
        // la RLS le permite al profesor (class_chat_messages_delete) y es lo que hace falta
        // — un "vaciar" que dejara los mensajes del alumno no vaciaría nada.
        //
        // La lista se vuelve a cargar acá mismo y no se espera al aviso de Realtime. Durante
        // un tiempo eso fue justamente lo que falló: el DELETE llegaba sin `student_id` (la
        // replica identity por omisión solo manda la clave primaria), así que no coincidía
        // con ningún hilo y la pantalla se quedaba igual — el profesor confirmaba y los
        // mensajes seguían ahí, como si no se le permitiera. Ya se arregló en la base
        // (replica identity full, que es lo que vacía también la pantalla del ALUMNO), pero
        // la pantalla de quien acaba de apretar el botón no tiene por qué depender de que
        // un aviso dé la vuelta: se recarga y se dice con todas las letras que se vació.
        document.getElementById("clear-chat-btn").addEventListener("click", async () => {
            const threadId = currentChatThreadId();
            if (!threadId) return;
            if (!(await Avisos.confirmar("Se borran también los mensajes del alumno y no se puede deshacer.", { titulo: "¿Vaciar esta conversación?", aceptar: "Vaciar", peligro: true }))) return;
            const btn = document.getElementById("clear-chat-btn");
            btn.disabled = true;
            const { error } = await sb.from("class_chat_messages").delete().eq("student_id", threadId);
            btn.disabled = false;
            if (error) { console.error(error); setStatus("No se pudo vaciar la conversación: " + error.message); return; }
            await loadChatMessages();
            setStatus("💬 Conversación vaciada.");
        });

        // Un solo botón hace las dos cosas: guarda la partida (queda también en la página
        // Partidas guardadas, por si se necesita después) y descarga el PGN de una vez —
        // antes había que guardarla aquí y después ir a buscarla en otra lista aparte
        // solo para descargarla.
        document.getElementById("save-game-btn").addEventListener("click", async () => {
            const moves = board.moves();
            if (!moves.length) { setStatus("No hay jugadas todavía para guardar."); return; }
            const pgn = pgnDeLaClase(moves, false);
            const { error } = await sb.from("saved_games").insert({
                pgn, fen_final: board.fen(), move_count: moves.length, created_by: session.user.id,
                datos: datosDeLaClase(moves, false),
            });
            if (error) { console.error(error); setStatus("No se pudo guardar la partida: " + error.message); return; }
            firmaGuardada = firmaDeLaClase();
            const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica" }).format(new Date());
            downloadText("clase-" + hoy + ".pgn", pgn);
            const n = PgnClase.contar({ jugadas: moves, variantes: variantNodes, comentarios: comentariosClase });
            setStatus("Partida guardada y PGN descargado: " + n.jugadas + (n.jugadas === 1 ? " jugada" : " jugadas")
                + (n.variantes ? ", " + n.variantes + (n.variantes === 1 ? " jugada de variante" : " jugadas de variantes") : "")
                + (n.comentarios ? ", " + n.comentarios + (n.comentarios === 1 ? " comentario" : " comentarios") : "") + "."
                // Con la clase abierta, la base la liga a ella (trigger
                // ligar_a_la_clase_abierta) y la ven quienes asistieron.
                + (currentOpenSessionId ? " Tus alumnos que estuvieron en la clase la pueden repasar en «Repasar mis clases»." : ""));
        });

        // ---------- Preguntar a la clase: "¿qué jugarías?" ----------
        let questionBoard = null;
        let currentQuestion = null;
        let myAnswer = null;
        // id de la pregunta que el alumno cerró con la ✖ (ver question-close-btn): sigue
        // abierta del lado del profesor, así que no se descarta como currentQuestion — solo
        // se deja de imponer el overlay hasta que el alumno la vuelva a abrir.
        let questionCardDismissedFor = null;
        // id de la pregunta para la que hay un cálculo de computeEngineAnswer() en curso
        // ahora mismo (o null si ninguno) — evita que "Reintentar" dispare una segunda
        // consulta al motor mientras la primera todavía está pensando.
        let computingAnswerFor = null;
        // El motor responde entre jugada y jugada del alumno (ver expected_plies arriba):
        // questionMovesDone cuenta cuántas veces YA movió el alumno en este intento;
        // questionStudentColor es el bando con el que juega (el que le toca mover en el
        // FEN de la pregunta); questionEngineBusy evita pedirle dos jugadas a la vez.
        let questionMovesDone = 0;
        let questionStudentColor = "w";
        let questionEngineBusy = false;
        let questionEngineLastFailed = false;

        /* ---------- Preguntas: tiempo, opciones y lo que contestó la clase ----------
           Una sola puerta crea las preguntas de «¿qué jugarías?» (la usan el botón,
           Táctica, el plan, los archivos y los Tipos): así el tiempo para contestar
           vale para todas sin que ninguna se olvide de mandarlo. Las de opciones
           van por hacer_pregunta_de_opciones(), que guarda la correcta aparte, donde
           los alumnos no la leen. Ver js/pregunta-clase.js. */
        function tiempoElegido() {
            const v = document.getElementById("question-tiempo");
            const n = v ? parseInt(v.value, 10) : NaN;
            return isFinite(n) && n > 0 ? n : null;
        }

        // paraAlumno: la pregunta dirigida, solo para quien tiene el turno. Los
        // demás la ven pero no la contestan (lo rechaza la base).
        // deSalida: la pregunta de salida, la última de la clase (ver hacerPreguntaDeSalida).
        // extra: {prompt, tiempo} para las que arma la página sola (la votación de la clase),
        // y {dificultad}: el rating del ejercicio, en puntos Elo, del que salen sus puntos
        // (ver «Los puntos de la clase»). Sin ella, la base cuenta la de 1200.
        async function crearPregunta(fen, expectedPlies, paraAlumno, deSalida, extra) {
            await sb.from("questions").update({ closed_at: new Date().toISOString() })
                .eq("created_by", boardOwnerId).is("closed_at", null);
            const fila = { fen, created_by: session.user.id, expected_plies: expectedPlies,
                tiempo_limite: extra && extra.tiempo ? extra.tiempo : tiempoElegido(), para_alumno: paraAlumno || null, de_salida: !!deSalida };
            if (extra && extra.prompt) fila.prompt = extra.prompt;
            const dif = dificultadValida(extra && extra.dificultad);
            if (dif) fila.dificultad = dif;
            return sb.from("questions").insert(fila).select().single();
        }

        // La dificultad que acepta la base (questions_dificultad_rango): de 400 a 3000, entera.
        function dificultadValida(d) {
            const n = Math.round(Number(d));
            return Number.isFinite(n) && n > 0 ? Math.max(400, Math.min(3000, n)) : null;
        }

        async function crearPreguntaDeOpciones(prompt, opciones, correcta, dificultad) {
            const fen = board.fen();
            const motivo = motivoPosicionInvalida(fen);
            if (motivo) { setStatus(motivo); return false; }
            const { data, error } = await sb.rpc("hacer_pregunta_de_opciones", {
                p_fen: fen, p_prompt: prompt, p_opciones: opciones,
                p_correcta: correcta, p_tiempo_limite: tiempoElegido(),
            });
            if (error) { console.error(error); setStatus("No se pudo crear la pregunta: " + error.message); return false; }
            setStatus("Pregunta enviada a la clase: " + prompt);
            // La fila de la pregunta (la de salida la marca después).
            const fila = (Array.isArray(data) ? data[0] : data) || true;
            // La dificultad no la recibe la función de la base: se anota después, en la fila del profe.
            const dif = dificultadValida(dificultad);
            if (dif && fila && fila.id) {
                const { error: e2 } = await sb.from("questions").update({ dificultad: dif }).eq("id", fila.id);
                if (e2) console.error(e2);
            }
            return fila;
        }

        /* ---------- La pregunta de salida ----------
           La última de la clase, sobre lo visto: el termómetro o «¿qué
           jugarías?» en el tablero, marcada questions.de_salida. Lo que dice
           (ResumenClase.veredictoSalida) se ve al cerrar, queda en el registro y
           se le recuerda al profe al abrir la clase siguiente. */
        async function hacerPreguntaDeSalida(tipo) {
            if (!currentOpenSessionId) { setStatus("La pregunta de salida es de una clase abierta."); return; }
            if (tipo === "termometro") {
                const q = await crearPreguntaDeOpciones(PreguntaClase.TERMOMETRO.prompt, PreguntaClase.TERMOMETRO.opciones, null);
                if (!q) return;
                const { error } = await sb.from("questions").update({ de_salida: true }).eq("id", q.id);
                if (error) { console.error(error); setStatus("La pregunta salió, pero no quedó marcada como de salida: " + error.message); return; }
            } else {
                const fen = board.fen();
                const motivo = motivoPosicionInvalida(fen);
                if (motivo) { setStatus(motivo); return; }
                const { data, error } = await crearPregunta(fen, 1, null, true);
                if (error) { console.error(error); setStatus("No se pudo crear la pregunta: " + error.message); return; }
                computeEngineAnswer(data.id, fen, 1);
            }
            setStatus("🚪 Pregunta de salida enviada: lo que contesten dice si el tema quedó.");
            refrescarSalida();
        }

        async function refrescarSalida() {
            const caja = document.getElementById("salida-resultado");
            if (!caja || !currentOpenSessionId) return;
            const { fila, error } = await ResumenClase.cargarSalida(sb, currentOpenSessionId);
            if (error) { console.error(error); return; }
            ResumenClase.pintarSalida(caja, fila);
        }

        // Al empezar: lo que dijo la pregunta de salida de la última clase cerrada.
        async function mostrarSalidaPasada() {
            const caja = document.getElementById("salida-pasada");
            if (!caja || !isTeacher) return;
            const { data, error } = await sb.from("class_sessions").select("id, title, ended_at")
                .eq("created_by", boardOwnerId).not("ended_at", "is", null)
                .order("ended_at", { ascending: false }).limit(1);
            if (error) { console.error(error); return; }
            const pasada = data && data[0];
            if (!pasada) { caja.hidden = true; return; }
            const { fila, error: err2 } = await ResumenClase.cargarSalida(sb, pasada.id);
            if (err2) { console.error(err2); return; }
            ResumenClase.pintarSalida(caja, fila, "📌 La clase pasada" + (pasada.title ? " («" + pasada.title + "»)" : "")
                + ", la pregunta de salida dijo: ");
            const v = ResumenClase.veredictoSalida(fila);
            await proponerRepaso(pasada.id, v && (v.tono === "repetir" || v.tono === "medias"), caja);
        }

        /* Si no quedó, lo que se vio del plan en esa clase (clase_plan_hecho)
           se propone para repasar: sube al principio de «Mi plan» con su marca.
           No se guarda nada: sale de la pregunta de salida y de lo marcado. */
        let repaso = { ids: new Set(), planId: null };
        async function proponerRepaso(claseId, hayQueRepasar, caja) {
            repaso = { ids: new Set(), planId: null };
            if (hayQueRepasar) {
                const { data: hechos, error } = await sb.from("clase_plan_hecho").select("plan_item_id").eq("class_session_id", claseId);
                if (error) { console.error(error); return; }
                const ids = (hechos || []).map((h) => h.plan_item_id);
                const { data: items, error: err2 } = ids.length
                    ? await sb.from("plan_items").select("id, plan_id, titulo, tipo, leccion").in("id", ids)
                    : { data: [], error: null };
                if (err2) { console.error(err2); return; }
                if ((items || []).length) {
                    repaso = { ids: new Set(items.map((it) => it.id)), planId: items[0].plan_id };
                    caja.appendChild(document.createTextNode(" Se vio: " + items.map((it) => "«" + PlanClase.resumen(it) + "»").join(", ") + ". "));
                    const btn = document.createElement("button");
                    btn.type = "button";
                    btn.id = "repasar-plan-btn";
                    btn.className = "text-xs font-semibold px-2 py-1 rounded-lg bg-accent-500 hover:bg-accent-600 text-brand-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                    btn.textContent = "🔁 Repasarlo en Mi plan";
                    btn.addEventListener("click", async () => {
                        const select = document.getElementById("plan-select");
                        if (repaso.planId && [...select.options].some((o) => o.value === repaso.planId)) {
                            select.value = repaso.planId;
                            await abrirPlanEnClase(repaso.planId);
                        }
                        activateTeacherTab("plan");
                        document.getElementById("plan-items").scrollIntoView({ block: "nearest" });
                    });
                    caja.appendChild(btn);
                }
            }
            // Si ya había un plan abierto, se vuelve a pintar con lo de repasar arriba.
            const select = document.getElementById("plan-select");
            if (select && select.value) await abrirPlanEnClase(select.value);
        }

        if (document.getElementById("salida-termometro-btn")) {
            document.getElementById("salida-termometro-btn").addEventListener("click", () => hacerPreguntaDeSalida("termometro"));
            document.getElementById("salida-jugada-btn").addEventListener("click", () => hacerPreguntaDeSalida("jugada"));
        }

        function montarControlesDePreguntas() {
            const sel = document.getElementById("question-tiempo");
            if (!sel || sel.childElementCount) return;
            PreguntaClase.TIEMPOS.forEach((t) => {
                const o = document.createElement("option");
                o.value = t.segundos === null ? "" : String(t.segundos);
                o.textContent = t.texto;
                sel.appendChild(o);
            });
            // Las filas de «una pregunta con tus opciones»: cuatro, con su radio de
            // «esta es la correcta» y uno de «ninguna» que arranca marcado.
            const filas = document.getElementById("opciones-filas");
            const ninguna = document.createElement("label");
            ninguna.className = "flex items-center gap-2 text-xs text-brand-600 dark:text-brand-300";
            ninguna.innerHTML = '<input type="radio" name="opcion-correcta" value="" checked> Ninguna es «la correcta»';
            for (let i = 0; i < 4; i++) {
                const fila = document.createElement("div");
                fila.className = "flex items-center gap-2";
                const radio = document.createElement("input");
                radio.type = "radio";
                radio.name = "opcion-correcta";
                radio.value = String(i);
                radio.setAttribute("aria-label", "La opción " + (i + 1) + " es la correcta");
                const txt = document.createElement("input");
                txt.type = "text";
                txt.maxLength = 120;
                txt.id = "opcion-texto-" + i;
                txt.placeholder = "Opción " + (i + 1);
                txt.setAttribute("aria-label", "Opción " + (i + 1));
                txt.className = "flex-1 text-xs bg-white dark:bg-brand-800 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-1.5 text-brand-700 dark:text-brand-200 focus:outline-none focus:ring-2 focus:ring-accent-500";
                fila.append(radio, txt);
                filas.appendChild(fila);
            }
            filas.appendChild(ninguna);

            document.getElementById("ask-quien-mejor-btn").addEventListener("click", () => {
                const v = document.getElementById("quien-mejor-correcta").value;
                crearPreguntaDeOpciones(PreguntaClase.QUIEN_ESTA_MEJOR.prompt, PreguntaClase.QUIEN_ESTA_MEJOR.opciones, v === "" ? null : Number(v));
            });
            document.getElementById("ask-termometro-btn").addEventListener("click", () => {
                crearPreguntaDeOpciones(PreguntaClase.TERMOMETRO.prompt, PreguntaClase.TERMOMETRO.opciones, null);
            });
            document.getElementById("ask-opciones-btn").addEventListener("click", async () => {
                const prompt = document.getElementById("opciones-prompt").value.trim();
                // Se juntan las escritas, y la correcta se renumera: si se dejó la
                // opción 2 vacía, la 3 pasa a ser la segunda.
                const marcada = (document.querySelector('input[name="opcion-correcta"]:checked') || {}).value;
                const opciones = [];
                let correcta = null;
                for (let i = 0; i < 4; i++) {
                    const t = document.getElementById("opcion-texto-" + i).value.trim();
                    if (!t) continue;
                    if (marcada === String(i)) correcta = opciones.length;
                    opciones.push(t);
                }
                if (!prompt) { setStatus("Escribe la pregunta antes de mandarla."); document.getElementById("opciones-prompt").focus(); return; }
                if (opciones.length < 2) { setStatus("Escribe al menos dos opciones."); document.getElementById("opcion-texto-0").focus(); return; }
                if (marcada && correcta === null) { setStatus("La opción que marcaste como correcta está vacía."); return; }
                await crearPreguntaDeOpciones(prompt, opciones, correcta);
            });
            document.getElementById("mostrar-resultados-btn").addEventListener("click", async () => {
                if (!currentQuestion) return;
                const valor = !currentQuestion.resultados_visibles;
                const { error } = await sb.from("questions").update({ resultados_visibles: valor }).eq("id", currentQuestion.id);
                if (error) { console.error(error); setStatus("No se pudo cambiar: " + error.message); return; }
                currentQuestion.resultados_visibles = valor;
                pintarResultadosProfe();
                setStatus(valor ? "📊 La clase ya ve lo que contestó el grupo (sin nombres)." : "La clase ya no ve las respuestas del grupo.");
            });
        }

        // Lo que contestó el grupo, sin nombres (el profe lo ve siempre).
        let resultadosPreguntaPedidos = 0;
        async function cargarResultados(pregunta) {
            const { data, error } = await sb.rpc("resultados_de_la_pregunta", { p_pregunta: pregunta.id });
            if (error) { console.error(error); return null; }
            return data || [];
        }

        function pintarListaDeResultados(caja, pregunta, filas) {
            caja.innerHTML = "";
            const tit = document.createElement("p");
            tit.className = "font-semibold mb-1";
            tit.textContent = PreguntaClase.titularDeResultados(filas);
            caja.appendChild(tit);
            const lineas = PreguntaClase.lineasDeResultados(pregunta, filas);
            if (!lineas.some((l) => l.cuantos)) return;
            const ul = document.createElement("ul");
            ul.className = "space-y-1";
            lineas.forEach((l) => {
                const li = document.createElement("li");
                // La barra acompaña; el dato va escrito al lado (nunca el color solo).
                const barra = document.createElement("span");
                barra.setAttribute("aria-hidden", "true");
                barra.className = "inline-block align-middle h-2 rounded mr-2 " + (l.correcta ? "bg-green-600" : "bg-accent-500");
                barra.style.width = l.cuantos ? Math.max(3, Math.round(l.porcentaje * 0.6)) + "px" : "0";
                const t = document.createElement("span");
                t.textContent = (l.correcta ? "✓ " : "") + l.dicho;   // textContent: las opciones las escribió una persona
                li.append(barra, t);
                ul.appendChild(li);
            });
            caja.appendChild(ul);
        }

        async function pintarResultadosProfe() {
            const caja = document.getElementById("question-resultados-profe");
            const btn = document.getElementById("mostrar-resultados-btn");
            if (!caja || !currentQuestion) return;
            const visibles = !!currentQuestion.resultados_visibles;
            btn.setAttribute("aria-pressed", visibles ? "true" : "false");
            btn.textContent = visibles ? "🙈 Dejar de mostrar las respuestas a la clase" : "📊 Mostrar las respuestas a la clase";
            const pedido = ++resultadosPreguntaPedidos;
            const filas = await cargarResultados(currentQuestion);
            if (pedido !== resultadosPreguntaPedidos || !filas) return;
            pintarListaDeResultados(caja, currentQuestion, filas);
        }

        /* Mientras la clase ve los resultados, cada respuesta nueva se los tiene que
           actualizar: el profe «toca» la pregunta y el cambio les llega por Realtime.
           Una vez por segundo como mucho, aunque contesten diez juntos. */
        let avisoResultadosPendiente = null;
        function avisarResultadosALaClase() {
            if (!currentQuestion || !currentQuestion.resultados_visibles || avisoResultadosPendiente) return;
            const id = currentQuestion.id;
            avisoResultadosPendiente = setTimeout(async () => {
                avisoResultadosPendiente = null;
                await sb.from("questions").update({ resultados_visibles: true }).eq("id", id);
            }, 1000);
        }

        async function pintarResultadosAlumno() {
            const caja = document.getElementById("question-resultados-alumno");
            if (!caja) return;
            if (!currentQuestion || !currentQuestion.resultados_visibles) {
                caja.hidden = true;
                if (questionBoard && !PreguntaClase.esDeOpciones(currentQuestion)) questionBoard.setMarks([], []);
                return;
            }
            const filas = await cargarResultados(currentQuestion);
            if (!filas) return;
            caja.hidden = false;
            pintarListaDeResultados(caja, currentQuestion, filas);
            if (questionBoard && !PreguntaClase.esDeOpciones(currentQuestion)) {
                questionBoard.setMarks(PreguntaClase.flechasDeResultados(currentQuestion.fen, filas, ["verde", "azul"]), []);
            }
        }

        // La cuenta regresiva, de las dos pantallas. Al alumno se le dice en voz a
        // los 10 segundos y al terminar; el texto que cambia cada segundo no es vivo.
        let tiempoDichoPara = null;
        function pintarTiempoDeLaPregunta() {
            const q = currentQuestion && !currentQuestion.closed_at ? currentQuestion : null;
            const quedan = PreguntaClase.segundosRestantes(q);
            if (isTeacher) {
                const el = document.getElementById("question-tiempo-profe");
                if (el) el.textContent = quedan === null ? "" : "· " + PreguntaClase.textoRestante(quedan);
                return;
            }
            const el = document.getElementById("question-tiempo-alumno");
            if (!el) return;
            el.hidden = quedan === null;
            textoConEmojiMudo(el, PreguntaClase.textoRestante(quedan));   // el ⏱️, fuera del lector
            if (quedan === null) return;
            const aviso = document.getElementById("question-tiempo-aviso");
            const clave = q.id + ":" + (quedan <= 0 ? "fin" : quedan <= 10 ? "10" : "");
            if (quedan <= 10 && tiempoDichoPara !== clave) {
                tiempoDichoPara = clave;
                aviso.textContent = quedan <= 0 ? "Se acabó el tiempo." : "Quedan 10 segundos.";
            }
            if (quedan <= 0 && !myAnswer && questionBoard) {
                questionBoard.setInteractive(false);
                document.querySelectorAll("#question-opciones button").forEach((b) => { b.disabled = true; });
                document.getElementById("question-status-text").textContent = "Se acabó el tiempo: esta vez no alcanzaste a contestar.";
            }
        }
        setInterval(pintarTiempoDeLaPregunta, 1000);

        // Las opciones del alumno: un botón por opción, con aria-pressed en la suya.
        function pintarOpcionesAlumno() {
            const caja = document.getElementById("question-opciones");
            const esOp = PreguntaClase.esDeOpciones(currentQuestion);
            caja.hidden = !esOp;
            if (!esOp) { caja.innerHTML = ""; return; }
            const vencida = PreguntaClase.segundosRestantes(currentQuestion) === 0;
            caja.innerHTML = "";
            /* Cada botón va en un <li>: así «leer» (js/vision-cuenta.js, que lee los
               títulos, párrafos y renglones de lista de la sección) dice también las
               opciones con su letra. Antes leía la pregunta sin sus opciones, y
               quien no ve no sabía qué letra escribir. */
            const listaOp = document.createElement("ul");
            listaOp.className = "grid gap-2";
            caja.appendChild(listaOp);
            // El cuestionario al estilo Kahoot no deja cambiar la opción ya elegida
            // (questions.bloquea_cambio): ver «El cuestionario al estilo Kahoot» en
            // docs/decisiones/clase-en-vivo.md. La pregunta de opciones de siempre
            // sigue dejando tocar otra mientras la pregunta siga abierta.
            const yaNoCambia = !!myAnswer && !!currentQuestion.bloquea_cambio;
            currentQuestion.opciones.forEach((texto, i) => {
                const b = document.createElement("button");
                b.type = "button";
                const mia = myAnswer && myAnswer.opcion === i;
                b.className = "w-full text-left px-4 py-3 rounded-lg border-2 text-sm font-semibold transition-colors "
                    + (mia ? "border-accent-600 bg-accent-500 text-brand-900" : "border-brand-200 dark:border-brand-700 text-brand-800 dark:text-brand-100 hover:bg-brand-100 dark:hover:bg-brand-800");
                b.setAttribute("aria-pressed", mia ? "true" : "false");
                /* La letra va ESCRITA en el botón (no con CSS): es la que se
                   escribe en el recuadro del Modo Adaptado para contestar, y el
                   lector de pantalla solo dice lo que es texto. Ver «En los
                   ejercicios de opción, cada opción dice su letra». */
                b.textContent = "Opción " + CuadroComandos.letra(i) + ". " + String(texto);   // la escribió una persona
                b.disabled = vencida || yaNoCambia;
                b.addEventListener("click", () => enviarOpcion(i));
                const li = document.createElement("li");
                li.appendChild(b);
                listaOp.appendChild(li);
            });
        }

        async function enviarOpcion(i) {
            if (!currentQuestion || currentQuestion.closed_at) return false;
            // El cuestionario al estilo Kahoot no deja cambiar: la base también lo
            // rechaza (respuesta_calificar_y_plazo), esto evita el viaje de más.
            if (myAnswer && currentQuestion.bloquea_cambio) {
                document.getElementById("question-status-text").textContent = "Ya elegiste tu respuesta: esta pregunta no deja cambiarla.";
                return false;
            }
            const { data, error } = await sb.from("question_answers").upsert({
                question_id: currentQuestion.id, student_id: profile.id, moves: [], resulting_fen: currentQuestion.fen, opcion: i,
            }, { onConflict: "question_id,student_id" }).select().single();
            if (error) {
                console.error(error);
                document.getElementById("question-status-text").textContent = /tiempo/i.test(error.message)
                    ? "Se acabó el tiempo: tu respuesta no alcanzó a llegar." : "No se pudo enviar tu respuesta: " + error.message;
                return false;
            }
            myAnswer = data || { opcion: i, is_correct: null };
            pintarOpcionesAlumno();
            updateAnswerFeedbackUI();
            return true;
        }

        /* La pregunta de opciones contestada ESCRIBIENDO la letra en el recuadro
           del Modo Adaptado: «B», «opción b», «2». Va por enviarOpcion(), la misma
           función del botón, para que escrita y tocada sean la misma respuesta.
           Antes el recuadro se escondía en estas preguntas, y con él la única
           forma de preguntarle a la posición de la que se hablaba. Devuelve lo que
           hay que decir, "" si lo dice después (al llegar a la base), o null si
           no es una pregunta de opciones. */
        /* «tiempo» (o «reloj», «cuánto queda») dentro de la pregunta: cuánto le
           queda, en palabras. En pantalla es la cuenta que baja; sin verla solo
           se oía a los 10 segundos, y escribirlo se tomaba como una opción que
           no se entendía (y quedaba escrito: «tiempob»). Vale también en las de
           jugada, que pueden tener tiempo. */
        function tiempoDeLaPreguntaDicho() {
            const quedan = PreguntaClase.segundosRestantes(currentQuestion);
            if (quedan === null) return "Esta pregunta no tiene tiempo límite.";
            if (quedan <= 0) return "Se acabó el tiempo de esta pregunta.";
            const m = Math.floor(quedan / 60), sg = quedan % 60;
            const partes = [];
            if (m) partes.push(m + (m === 1 ? " minuto" : " minutos"));
            if (sg) partes.push(sg + (sg === 1 ? " segundo" : " segundos"));
            return "Te quedan " + partes.join(" y ") + " para contestar.";
        }
        /* La pregunta entera, dicha: lo que el profe escribió, con qué se contesta
           y cuánto tiempo hay. Con las opciones y su LETRA, que es lo que se
           escribe para contestar. */
        function preguntaDicha(q) {
            if (!q) return "";
            let t = "Pregunta de tu profe" + (q.para_alumno ? ", solo para ti" : "") + ": " + String(q.prompt || "").trim();   // la escribió una persona
            if (!/[.?!…]$/.test(t)) t += ".";
            if (PreguntaClase.esDeOpciones(q)) {
                t += " Opciones: " + q.opciones.map((o, i) => CuadroComandos.letra(i) + ", " + PreguntaClase.textoDeOpcion(q, i)).join("; ")
                    + ". Escribe la letra de tu opción.";
            } else {
                const color = String(q.fen || "").split(" ")[1] === "b" ? "negras" : "blancas";
                t += " Juegas con " + color + ". " + (q.expected_plies > 1
                    ? "Mueve " + q.expected_plies + " veces: el motor responde entre cada una de tus jugadas."
                    : "Escribe tu mejor jugada.") + " «posición» te dice la posición.";
            }
            const quedan = PreguntaClase.segundosRestantes(q);
            if (quedan !== null && quedan > 0) t += " " + tiempoDeLaPreguntaDicho() + " «tiempo» te dice cuánto queda.";
            return t;
        }
        function opcionesDichas(q) {
            return "Opciones: " + q.opciones.map((o, i) => CuadroComandos.letra(i) + ", " + PreguntaClase.textoDeOpcion(q, i)).join("; ")
                + ". Escribe la letra de tu opción, o su texto.";
        }
        function opcionPorSuTexto(q, pedido) {
            const limpio = (t) => CuadroComandos.normalizar(t).replace(/[.!¡¿?,;:«»"]+/g, "").replace(/\s+/g, " ").trim();
            const p = limpio(pedido).replace(/^(la )?opcion /, "");
            if (p.length < 3) return null;
            const textos = q.opciones.map((o, i) => limpio(PreguntaClase.textoDeOpcion(q, i)));
            const exactas = textos.map((t, i) => t === p ? i : -1).filter((i) => i >= 0);
            if (exactas.length === 1) return exactas[0];
            const contienen = textos.map((t, i) => (" " + t + " ").includes(" " + p + " ") ? i : -1).filter((i) => i >= 0);
            return contienen.length === 1 ? contienen[0] : null;
        }
        const PIDE_TIEMPO = /^(tiempo|reloj|cuanto tiempo|cuanto tiempo queda|cuanto tiempo me queda|cuanto queda|cuanto me queda)$/;

        function contestarOpcionEscrita(texto, responder) {
            if (!currentQuestion) return null;
            const pedido = CuadroComandos.normalizar(texto).replace(/[.!¡¿?]+/g, "").trim();
            if (PIDE_TIEMPO.test(pedido)) return { texto: tiempoDeLaPreguntaDicho() };
            // «pregunta»: la vuelve a decir, con sus opciones (la dijo al llegar, una vez).
            if (/^(pregunta|la pregunta|repetir pregunta|repite la pregunta|leer pregunta)$/.test(pedido)) {
                return { texto: preguntaDicha(currentQuestion) };
            }
            /* «cambiar respuesta»: lo que hace el botón, dicho en el recuadro. Antes
               el aviso decía «usa el botón "Cambiar respuesta"», y quien no ve tenía
               que salir a buscarlo. En las de opciones se cambia escribiendo otra letra. */
            const esOpc = PreguntaClase.esDeOpciones(currentQuestion);
            const letrasDichas = () => {
                const ls = currentQuestion.opciones.map((_, k) => CuadroComandos.letra(k));
                return ls.length > 1 ? ls.slice(0, -1).join(", ") + " y " + ls[ls.length - 1] : ls.join("");
            };
            const cerrada = () => currentQuestion.closed_at || PreguntaClase.segundosRestantes(currentQuestion) === 0;
            if (/^(cambiar respuesta|cambiar la respuesta|cambiar mi respuesta|cambiar|otra respuesta|volver a contestar|contestar de nuevo)$/.test(pedido)) {
                if (esOpc && myAnswer && currentQuestion.bloquea_cambio) {
                    return { fallo: true, texto: "Ya elegiste tu respuesta: esta pregunta no deja cambiarla." };
                }
                if (esOpc) return { texto: "Para cambiar tu opción, escribe la letra de otra: " + letrasDichas() + "." };
                if (!myAnswer) return { texto: "Todavía no contestaste: escribe tu jugada." };
                if (cerrada()) return { fallo: true, texto: "Ya no se puede cambiar: la pregunta se cerró o se acabó el tiempo." };
                document.getElementById("question-retry-btn").click();
                return { texto: "Puedes volver a contestar: escribe tu jugada." };
            }
            // «siguiente» con la respuesta ya enviada: lo siguiente lo trae el profe.
            if (myAnswer && /^(siguiente|continuar|seguir|otra|la siguiente|siguiente pregunta)$/.test(pedido)) {
                return { texto: "Ya enviaste tu respuesta: espera a que tu profe pase a lo siguiente. "
                    + (cerrada() || (esOpc && currentQuestion.bloquea_cambio) ? ""
                        : esOpc ? "Si quieres cambiarla, escribe la letra de otra opción." : "Si quieres cambiarla, escribe «cambiar respuesta».") };
            }
            if (!esOpc) return null;
            const n = currentQuestion.opciones.length;
            // «opciones», «repetir»: las opciones con su letra (como al llegar la pregunta).
            if (/^(opciones|las opciones|leer opciones|di las opciones|repetir|repite|repetir opciones|otra vez las opciones)$/.test(pedido)) {
                return { texto: opcionesDichas(currentQuestion) };
            }
            let i = CuadroComandos.opcionPedida(texto, n);
            /* Una letra que no es de ninguna opción («D» con tres): se dice cuáles
               hay, no «No entendí». */
            const letraSuelta = i === null && pedido.match(/^(?:la )?(?:opcion )?([a-h]|[1-9])$/);
            if (letraSuelta) {
                const k = /\d/.test(letraSuelta[1]) ? Number(letraSuelta[1]) - 1 : "abcdefgh".indexOf(letraSuelta[1]);
                if (k >= n) return { fallo: true, texto: "No hay opción " + CuadroComandos.letra(k) + ": las opciones son " + letrasDichas() + "." };
            }
            /* El TEXTO de una opción («Están iguales», o «iguales») también la
               elige, si nombra una sola: quien acaba de oír las opciones repite lo
               que oyó, no la letra. Primero el texto entero; si no, una opción que
               lo contenga (con tres letras o más, para no tomar «a» de «Están»). */
            if (i === null) i = opcionPorSuTexto(currentQuestion, pedido);
            if (i === null) {
                return { fallo: true, texto: "No entendí «" + String(texto).trim() + "». Escribe la letra de una opción, de la A a la "
                    + CuadroComandos.letra(n - 1) + ", o su texto; «opciones» te las dice, y «posición», la posición." };
            }
            if (currentQuestion.closed_at || PreguntaClase.segundosRestantes(currentQuestion) === 0) {
                return { fallo: true, texto: "Ya no se puede contestar: la pregunta se cerró o se acabó el tiempo." };
            }
            enviarOpcion(i).then((ok) => {
                responder(ok
                    ? "Enviaste la opción " + CuadroComandos.letra(i) + ": " + PreguntaClase.textoDeOpcion(currentQuestion, i)
                        + (currentQuestion.bloquea_cambio ? ". Ya no la puedes cambiar." : ". Puedes cambiarla mientras la pregunta siga abierta.")
                    : document.getElementById("question-status-text").textContent || "No se pudo enviar tu respuesta.");
            });
            return "";
        }

        /* ---------- El alumno elegido al azar para responder ----------
           Queda en game_state.elegido ({id, at}) y no en un mensaje suelto de
           Realtime: quien recarga justo en ese momento se entera igual. Solo el
           profe lo cambia (protect_game_state_teacher_columns). Al elegido le sale
           en grande; los demás no ven nada. */
        // Cuántas veces le tocó a cada uno en ESTA clase (clase_elegidos).
        let turnosEnLaClase = new Map();
        let turnosDeLaClase = null;      // de qué clase son esas cuentas
        let elegidoActual = null;        // {id, at} tal como está en la base
        // El aviso se cierra una vez por elección (se recuerda en la pestaña:
        // recargar no se lo vuelve a poner encima si ya lo cerró).
        const ELEGIDO_VISTO = "sesion_elegido_visto_v1";
        // Un aviso de hace más de 15 minutos es de otra pregunta: no se pinta.
        const ELEGIDO_VIGENTE_MS = 15 * 60000;

        function nombreDeConectado(id) {
            const info = onlineStudents.get(id) || {};
            return info.full_name || info.email || "Alumno";
        }

        /* La historia de la clase: una fila por turno (clase_elegidos), al
           azar o por mano levantada, con cómo respondió. Son pocas por clase,
           así que se cuentan acá sin miedo al tope de mil. */
        let turnoActualId = null;        // la fila del turno en curso, para anotarle el resultado
        async function cargarTurnos() {
            if (!isTeacher || !currentOpenSessionId) { turnosEnLaClase = new Map(); turnosDeLaClase = null; pintarTurnos(); return; }
            const { data, error } = await sb.from("clase_elegidos").select("id, student_id, resultado, created_at")
                .eq("class_session_id", currentOpenSessionId).order("created_at");
            if (error) { console.error(error); return; }
            turnosEnLaClase = new Map();
            (data || []).forEach((f) => sumarTurno(f.student_id, f.resultado));
            turnosDeLaClase = currentOpenSessionId;
            // Al recargar con alguien en turno: su fila es la última suya sin anotar.
            if (elegidoActual && !turnoActualId) {
                const suya = (data || []).filter((f) => f.student_id === elegidoActual.id && !f.resultado).pop();
                turnoActualId = suya ? suya.id : null;
            }
            pintarTurnos();
        }

        function sumarTurno(id, resultado) {
            const t = turnosEnLaClase.get(id) || { veces: 0, bien: 0, casi: 0 };
            t.veces += 1;
            if (resultado === "bien") t.bien += 1;
            if (resultado === "casi") t.casi += 1;
            turnosEnLaClase.set(id, t);
        }

        function textoTurnos(t) {
            if (!t || !t.veces) return "todavía no";
            const partes = [];
            if (t.bien) partes.push(t.bien + " bien");
            if (t.casi) partes.push(t.casi + " casi");
            return (t.veces === 1 ? "1 vez" : t.veces + " veces") + (partes.length ? ": " + partes.join(", ") : "");
        }

        // Escrito, uno por renglón: los conectados (aunque tengan cero) y
        // quien ya pasó aunque se haya ido. Primero los que menos llevan.
        function pintarTurnos() {
            const lista = document.getElementById("elegidos-cuenta");
            if (!lista) return;
            const ids = new Set([...onlineStudents.keys(), ...turnosEnLaClase.keys()]);
            lista.innerHTML = "";
            const filas = [...ids].map((id) => ({ id, t: turnosEnLaClase.get(id), nombre: nombreDeConectado(id) }))
                .sort((a, b) => ((a.t && a.t.veces) || 0) - ((b.t && b.t.veces) || 0) || a.nombre.localeCompare(b.nombre));
            document.getElementById("elegidos-cuenta-caja").hidden = !filas.length;
            filas.forEach((f) => {
                const li = document.createElement("li");
                li.className = "flex items-center justify-between gap-2";
                const n = document.createElement("span");
                n.className = "text-brand-700 dark:text-brand-200 break-words";
                n.textContent = f.nombre;   // lo escribió una persona
                const v = document.createElement("span");
                v.className = "shrink-0 font-semibold text-brand-800 dark:text-white";
                v.textContent = textoTurnos(f.t);
                li.append(n, v);
                lista.appendChild(li);
            });
        }

        /* Darle el turno a alguien: la misma puerta para el sorteo y para la
           mano levantada. Queda en game_state.elegido (lo ve la clase) y en
           clase_elegidos (lo cuenta). */
        async function darTurno(id, origen) {
            const nombre = nombreDeConectado(id);
            // El nombre viaja con la elección: los demás alumnos lo ven (y al
            // recargar no dependen de que la presencia ya haya llegado).
            const elegido = { id, at: new Date().toISOString(), nombre, motivo: origen };
            // Con tiempo para cada turno (lo elige el profe en la llamada), hasta cuándo.
            if (tiempoDeTurnoMs > 0) elegido.hasta = new Date(Date.now() + tiempoDeTurnoMs).toISOString();
            const { error } = await sb.from("game_state").update({ elegido }).eq("id", myGameStateId);
            if (error) { console.error(error); setStatus("No se pudo avisarle: " + error.message); return false; }
            elegidoActual = elegido;
            programarFinDeTurno(elegido);
            document.getElementById("elegido-caja").hidden = false;
            document.getElementById("elegido-nombre").textContent = nombre;   // textContent: lo escribió una persona
            fotoDelElegido(id, nombre);
            document.getElementById("elegido-titulo").textContent = origen === "mano" ? "Tiene la palabra:" : "Le toca responder a:";
            const { data, error: errTurno } = await sb.from("clase_elegidos")
                .insert({ class_session_id: currentOpenSessionId, student_id: id, origen }).select("id").single();
            if (errTurno) { console.error(errTurno); turnoActualId = null; }
            else { turnoActualId = data && data.id; sumarTurno(id, null); }
            pintarTurnos();
            // En la llamada, puede hablar quien tiene el turno (lo pone el servidor).
            if (llamada) llamada.sincronizar();
            return true;
        }

        async function elegirAlAzar() {
            const btn = document.getElementById("elegir-azar-btn");
            const conectados = [...onlineStudents.keys()];
            if (!conectados.length) { setStatus("No hay alumnos conectados para elegir."); return; }
            if (!currentOpenSessionId) { setStatus("Abre la clase primero: cada turno queda en su registro."); return; }
            if (turnosDeLaClase !== currentOpenSessionId) await cargarTurnos();
            const veces = new Map([...turnosEnLaClase].map(([k, t]) => [k, t.veces]));
            const id = PartidasClase.elegirConMenos(conectados, veces);
            const caja = document.getElementById("elegido-caja");
            const nombreEl = document.getElementById("elegido-nombre");
            caja.hidden = false;
            btn.disabled = true;
            /* Una ruleta corta con los nombres, salvo con «reducir movimiento».
               Mientras gira, el nombre no es región viva: se anuncia solo el final. */
            const reducir = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            if (!reducir && conectados.length > 1) {
                nombreEl.setAttribute("aria-live", "off");
                for (let i = 0; i < 12; i++) {
                    nombreEl.textContent = nombreDeConectado(conectados[i % conectados.length]);
                    fotoDelElegido(conectados[i % conectados.length], nombreEl.textContent);
                    await new Promise((r) => setTimeout(r, 70 + i * 12));
                }
                nombreEl.setAttribute("aria-live", "polite");
            }
            const ok = await darTurno(id, "azar");
            btn.disabled = false;
            if (ok) setStatus("🎯 Le toca responder a " + nombreDeConectado(id) + ": ya le salió el aviso en su pantalla.");
        }

        /* La mano levantada, en el orden en que llegó: el profe le da la
           palabra y eso es un turno más (origen 'mano'), con su aviso. */
        async function darLaPalabra(id) {
            if (!currentOpenSessionId) { setStatus("Abre la clase primero: cada turno queda en su registro."); return; }
            if (turnosDeLaClase !== currentOpenSessionId) await cargarTurnos();
            lowerStudentHand(id);
            if (await darTurno(id, "mano")) setStatus("🗣️ " + nombreDeConectado(id) + " tiene la palabra.");
        }

        /* «Siguiente mano» (Alt+N en la llamada, o su botón): la palabra pasa a la
           primera mano de la fila, en el mismo orden que ve el profe (hand_at),
           sin buscarla en la lista. Darle la palabra a otro ya termina el turno
           de antes. Sin manos levantadas, solo se termina el turno. Devuelve a
           quién se la dio (o null). */
        /* La ronda de la llamada: la palabra pasa por todos los alumnos conectados, por nombre,
           uno tras otro (con el tiempo de cada turno, si hay). Mientras dura,
           «Siguiente mano» y el fin del tiempo pasan al siguiente de la ronda,
           no a las manos levantadas; quien se desconectó se salta. El turno
           queda registrado como elegido por el profe ('profe'). */
        let rondaDeVoz = null;            // { ids, i }
        let rondaDeVozTermino = false;    // la última «siguiente» cerró la ronda
        async function empezarRondaDeVoz() {
            if (!currentOpenSessionId) return { error: "Abre la clase primero: cada turno queda en su registro." };
            const ids = [...onlineStudents.keys()].sort((a, b) => nombreDeConectado(a).localeCompare(nombreDeConectado(b), "es", { sensitivity: "base" }));
            if (!ids.length) return { error: "No hay alumnos conectados para la ronda." };
            if (turnosDeLaClase !== currentOpenSessionId) await cargarTurnos();
            rondaDeVoz = { ids, i: 0 };
            await darTurno(ids[0], "profe");
            return { nombre: nombreDeConectado(ids[0]), total: ids.length };
        }
        async function terminarRondaDeVoz() {
            if (!rondaDeVoz) return;
            rondaDeVoz = null;
            if (elegidoActual) await terminarElegido(null);
        }

        async function siguienteMano() {
            rondaDeVozTermino = false;
            if (rondaDeVoz) {
                rondaDeVoz.i++;
                while (rondaDeVoz.i < rondaDeVoz.ids.length && !onlineStudents.has(rondaDeVoz.ids[rondaDeVoz.i])) rondaDeVoz.i++;
                if (rondaDeVoz.i >= rondaDeVoz.ids.length) {
                    rondaDeVoz = null;
                    rondaDeVozTermino = true;
                    if (elegidoActual) await terminarElegido(null);
                    return null;
                }
                const id = rondaDeVoz.ids[rondaDeVoz.i];
                await darTurno(id, "profe");
                return nombreDeConectado(id);
            }
            const llegada = (info) => (info.hand_at ? new Date(info.hand_at).getTime() : Infinity);
            const fila = [...onlineStudents].filter(([id, info]) => info && info.hand_raised && (!elegidoActual || id !== elegidoActual.id))
                .sort((a, b) => llegada(a[1]) - llegada(b[1]));
            if (!fila.length) {
                if (elegidoActual) await terminarElegido(null);
                return null;
            }
            await darLaPalabra(fila[0][0]);
            return nombreDeConectado(fila[0][0]);
        }

        /* El tiempo de cada turno (opcional: «Tiempo para cada turno» en la
           llamada). El turno lleva `hasta` (game_state.elegido, que escribe solo
           el profe), así que el alumno sabe cuánto le queda sin otra señal:
           a los 10 segundos del final, al alumno y al profe se les avisa con un
           tono; al terminar, la página del PROFE pasa la palabra a la siguiente
           mano (o termina el turno). Un turno nuevo deshace el reloj del anterior. */
        let tiempoDeTurnoMs = 0;
        let finDeTurno = { at: null, hasta: 0, aviso: null, fin: null };
        function decirEnClaseVoz(texto) {
            const r = document.getElementById("clase-voz");
            if (r) { r.textContent = ""; setTimeout(() => { r.textContent = texto; }, 60); }
        }
        // Cuándo avisar y cuándo terminar (en ms desde ahora; null si no toca). Pura: la prueba el verificador.
        function planDelTurno(e, ahora, esElProfe, yo) {
            const hasta = e && e.hasta ? new Date(e.hasta).getTime() : 0;
            if (!hasta) return { aviso: null, fin: null };
            const falta = hasta - ahora;
            return {
                aviso: falta > 10000 && (esElProfe || e.id === yo) ? falta - 10000 : null,
                fin: esElProfe ? Math.max(0, falta) : null,
            };
        }
        function programarFinDeTurno(e) {
            const hasta = e && e.hasta ? new Date(e.hasta).getTime() : 0;
            if (finDeTurno.at === (e ? e.at : null) && finDeTurno.hasta === hasta) return;
            clearTimeout(finDeTurno.aviso);
            clearTimeout(finDeTurno.fin);
            finDeTurno = { at: e ? e.at : null, hasta, aviso: null, fin: null };
            if (!hasta || esObservador) return;
            const plan = planDelTurno(e, Date.now(), isTeacher, profile.id);
            if (plan.aviso !== null) {
                finDeTurno.aviso = setTimeout(() => {
                    if (llamada) llamada.tono("aviso");
                    if (isTeacher) avisarAlProfe("A " + nombreDeConectado(e.id) + " le quedan 10 segundos.");
                    else decirEnClaseVoz("Te quedan 10 segundos de tu turno.");
                }, plan.aviso);
            }
            if (plan.fin !== null) finDeTurno.fin = setTimeout(() => terminoElTiempo(e), plan.fin);
        }
        async function terminoElTiempo(e) {
            if (!elegidoActual || elegidoActual.at !== e.at) return;   // ya lo terminó o le dio la palabra a otro
            const quien = nombreDeConectado(e.id);
            const siguiente = await siguienteMano();
            avisarAlProfe("Se acabó el tiempo de " + quien + (siguiente ? ": la palabra pasa a " + siguiente + "." : rondaDeVozTermino ? ". Terminó la ronda: hablaron todos." : "."));
        }
        function avisarAlProfe(texto) {
            if (llamada) llamada.anunciar(texto);
            setStatus(texto);
        }

        /* Terminar el turno, anotando cómo respondió ('bien', 'casi') o sin
           anotar (null). La nota va a la fila del turno; el aviso se quita. */
        async function terminarElegido(resultado) {
            if (resultado && elegidoActual) {
                if (!turnoActualId) await cargarTurnos();
                if (turnoActualId) {
                    const { error: errNota } = await sb.from("clase_elegidos").update({ resultado }).eq("id", turnoActualId);
                    if (errNota) { console.error(errNota); setStatus("No se pudo anotar: " + errNota.message); return; }
                    const t = turnosEnLaClase.get(elegidoActual.id);
                    if (t) t[resultado] += 1;
                }
            }
            const { error } = await sb.from("game_state").update({ elegido: null }).eq("id", myGameStateId);
            if (error) { console.error(error); setStatus("No se pudo quitar el aviso: " + error.message); return; }
            const quien = elegidoActual ? nombreDeConectado(elegidoActual.id) : "";
            elegidoActual = null;
            programarFinDeTurno(null);
            turnoActualId = null;
            document.getElementById("elegido-caja").hidden = true;
            pintarTurnos();
            if (llamada) llamada.sincronizar();   // se terminó el turno: se le apaga el micrófono
            if (resultado) setStatus("Anotado: " + quien + " respondió " + (resultado === "bien" ? "bien" : "casi") + ".");
        }

        if (document.getElementById("elegir-azar-btn")) {
            document.getElementById("elegir-azar-btn").addEventListener("click", elegirAlAzar);
            document.getElementById("elegido-otro-btn").addEventListener("click", elegirAlAzar);
            document.getElementById("elegido-bien-btn").addEventListener("click", () => terminarElegido("bien"));
            document.getElementById("elegido-casi-btn").addEventListener("click", () => terminarElegido("casi"));
            document.getElementById("elegido-listo-btn").addEventListener("click", () => terminarElegido(null));
            document.getElementById("elegido-preguntar-btn").addEventListener("click", preguntarleAlElegido);
            document.getElementById("elegido-anotar-btn").addEventListener("click", () => {
                if (elegidoActual) anotarDesde(elegidoActual.id, nombreDeConectado(elegidoActual.id));
            });
            document.getElementById("elegido-insignia-btn").addEventListener("click", () => {
                if (!elegidoActual) return;
                abrirTrofeosEnClase(elegidoActual.id, nombreDeConectado(elegidoActual.id));
                document.getElementById("trofeos-en-clase").scrollIntoView({ block: "nearest" });
            });
        }

        /* La pregunta dirigida: la posición del tablero, solo para quien tiene
           el turno. El profe mira cómo la resuelve en «Respuestas en el tablero». */
        async function preguntarleAlElegido() {
            if (!elegidoActual) return;
            const fen = board.fen();
            const motivo = motivoPosicionInvalida(fen);
            if (motivo) { setStatus(motivo); return; }
            const expectedPlies = Math.max(1, Math.min(6, parseInt(document.getElementById("question-plies-input").value, 10) || 1));
            const { data, error } = await crearPregunta(fen, expectedPlies, elegidoActual.id);
            if (error) { console.error(error); setStatus("No se pudo crear la pregunta: " + error.message); return; }
            setStatus("❓ Le preguntaste a " + nombreDeConectado(elegidoActual.id) + ": mira su tablero debajo del tuyo.");
            computeEngineAnswer(data.id, fen, expectedPlies);
        }

        /* ---------- Tiempo para pensar (game_state.pensar) ----------
           Una cuenta regresiva que ve toda la clase, sin abrir una pregunta. La
           pone el profe; la hora de arranque la pone la base, y lo que falta se
           calcula (PreguntaClase.estadoPensar). Se termina sola. */
        let pensarActual = null;
        let pensarDicho = "";

        function pintarPensar(pensar) {
            if (pensar !== undefined) pensarActual = pensar || null;
            const caja = document.getElementById("pensar-aviso-caja");
            if (!caja) return;
            const estado = PreguntaClase.estadoPensar(pensarActual);
            caja.hidden = !estado;
            const voz = document.getElementById("pensar-voz");
            if (!estado) { pensarDicho = ""; return; }
            const texto = (pensarActual.texto || "").trim();
            const que = document.getElementById("pensar-que");
            que.hidden = !texto;
            que.textContent = texto;   // lo escribió el profe: textContent
            document.getElementById("pensar-reloj").hidden = estado.termino;
            document.getElementById("pensar-reloj").textContent = PreguntaClase.reloj(estado.quedan);
            document.getElementById("pensar-fin").hidden = !estado.termino;
            document.getElementById("pensar-profe-acciones").classList.toggle("hidden", !isTeacher);
            document.getElementById("pensar-mas-btn").hidden = estado.termino;
            document.getElementById("pensar-terminar-btn").hidden = estado.termino;
            // Elegir a alguien tiene sentido cuando ya pensaron (y lo hay en la caja del sorteo).
            document.getElementById("pensar-elegir-btn").hidden = !estado.termino || !document.getElementById("elegir-azar-btn");
            // Lo que se dice en voz: al empezar, a los 10 segundos y al terminar.
            const clave = pensarActual.at + ":" + (estado.termino ? "fin" : estado.quedan <= 10 ? "10" : "inicio");
            if (clave !== pensarDicho) {
                const antes = pensarDicho;
                pensarDicho = clave;
                if (estado.termino) voz.textContent = "Se acabó el tiempo para pensar.";
                else if (estado.quedan <= 10 && antes) voz.textContent = "Quedan 10 segundos para pensar.";
                else if (!antes || !antes.startsWith(pensarActual.at)) {
                    voz.textContent = "Tiempo para pensar: " + PreguntaClase.textoDeTiempo(pensarActual.segundos) + "." + (texto ? " " + texto : "");
                }
            }
        }
        setInterval(() => { if (pensarActual) pintarPensar(); }, 1000);

        async function guardarPensar(pensar) {
            const { data, error } = await sb.from("game_state").update({ pensar }).eq("id", myGameStateId).select("pensar").single();
            if (error) { console.error(error); setStatus("No se pudo: " + error.message); return false; }
            // La base cambia la hora de arranque por la suya: se usa la que devuelve.
            pintarPensar(data && "pensar" in data ? data.pensar : pensar);
            return true;
        }

        if (document.getElementById("pensar-btn")) {
            const sel = document.getElementById("pensar-segundos");
            PreguntaClase.TIEMPOS_PENSAR.forEach((t) => {
                const o = document.createElement("option");
                o.value = String(t.segundos);
                o.textContent = t.texto;
                if (t.segundos === 60) o.selected = true;
                sel.appendChild(o);
            });
            /* «⏳ Tiempo para pensar» abre y cierra dónde se elige el tiempo; la cuenta
               arranca con «Empezar la cuenta», y al arrancar se vuelve a cerrar. */
            const pensarAbrir = document.getElementById("pensar-abrir-btn");
            const pensarCaja = document.getElementById("pensar-caja");
            const abrirPensar = (abierta) => {
                pensarCaja.classList.toggle("hidden", !abierta);
                pensarCaja.classList.toggle("flex", abierta);
                pensarAbrir.setAttribute("aria-expanded", abierta ? "true" : "false");
            };
            pensarAbrir.addEventListener("click", () => {
                const abrir = pensarCaja.classList.contains("hidden");
                abrirPensar(abrir);
                if (abrir) sel.focus();
            });
            document.getElementById("pensar-btn").addEventListener("click", async () => {
                const segundos = parseInt(sel.value, 10) || 60;
                const texto = document.getElementById("pensar-texto").value.trim().slice(0, 140);
                // Un «at» nuevo: la base lo cambia por su hora (ver la migración).
                if (await guardarPensar({ at: new Date().toISOString(), segundos, texto: texto || null })) {
                    abrirPensar(false);
                    pensarAbrir.focus();
                    setStatus("⏳ " + PreguntaClase.textoDeTiempo(segundos) + " para pensar: toda la clase ve la cuenta regresiva.");
                }
            });
            document.getElementById("pensar-mas-btn").addEventListener("click", () => {
                if (!pensarActual) return;
                // El mismo «at»: la base lo conserva y solo se alarga.
                guardarPensar(Object.assign({}, pensarActual, { segundos: Math.min(3600, pensarActual.segundos + PreguntaClase.PENSAR_SUMA) }));
            });
            document.getElementById("pensar-terminar-btn").addEventListener("click", () => guardarPensar(null));
            document.getElementById("pensar-elegir-btn").addEventListener("click", async () => {
                await guardarPensar(null);
                mostrarPanelAlumnos();
                elegirAlAzar();
            });
        }

        /* ---------- Los stickers del profe (game_state.sticker) ----------
           El dibujo del profe Oscar con una frase, unos segundos encima de la
           clase (js/clase-stickers.js). Solo lo pone el profe y la hora es la
           de la base, como el tiempo para pensar. */
        // Con qué avatar sale: el del profe de ESTA clase si tiene uno propio
        // (el profe Sebas), y si no, el de la academia de quien mira.
        function profeDeLosStickers() {
            return window.AvatarProfeOscar ? AvatarProfeOscar.profeDeProfesor(boardOwnerId) : null;
        }
        function pintarSticker(sticker) {
            if (!window.ClaseStickers || modoControl) return;
            ClaseStickers.mostrar(sticker, { esProfe: isTeacher, yo: profile.id, nombreDe: nombreDeConectado, profe: profeDeLosStickers() });
        }

        async function guardarSticker(sticker) {
            const { data, error } = await sb.from("game_state").update({ sticker }).eq("id", myGameStateId).select("sticker").single();
            if (error) { console.error(error); setStatus("No se pudo mandar el sticker: " + error.message); return false; }
            pintarSticker(data && "sticker" in data ? data.sticker : sticker);
            setStatus("😀 Sticker enviado" + (sticker.para ? " a " + nombreDeConectado(sticker.para) : " a toda la clase") + ".");
            return true;
        }

        /* ---------- El modo proyector ----------
           Otra ventana con el tablero solo (sesion.html?proyector=1), para la
           tele o el proyector del aula: lo que se esconde lo decide el CSS
           (lista blanca .proyector-se-ve, en css/styles.css). */
        if (document.getElementById("proyector-btn")) {
            document.getElementById("proyector-btn").addEventListener("click", () => {
                window.open("sesion.html?proyector=1", "ajedrez-proyector");
            });
        }
        /* ---------- «Ver como alumno» ----------
           sesion.html?como=alumno: el profe ve su propia clase como la ve un
           alumno (la pregunta, el calentamiento, el podio, los equipos…), para
           revisar antes de mostrar algo, sin otra cuenta. NADA se manda desde
           acá: se cortan en el cliente de Supabase todos los insert, upsert,
           update y delete, y las funciones que no son de lectura. La presencia
           entra con su propio rol («vista-previa»), que no cuenta como alumno:
           ni asistencia, ni turno, ni aviso de quién no contesta. */
        const RPC_DE_LECTURA = new Set(["mis_clases", "premios_de_alumno", "trofeos_de", "resultados_de_la_pregunta",
            "nombres_de_jugadores", "alumnos_del_profesor", "resumen_de_la_clase", "salida_de_la_clase", "resumen_del_mes",
            "puntos_de_la_clase", "puntos_del_mes", "puntos_de_tandas", "puntos_de_tandas_del_mes",
            "puntos_de_habilidades", "puntos_de_habilidades_del_mes", "ventajas_perdidas", "ventajas_perdidas_del_mes"]);
        function nadaQueMandar() {
            const p = Promise.resolve({ data: null, error: null });
            const cadena = new Proxy({}, { get: (_, k) => (k === "then" ? p.then.bind(p) : k === "catch" ? p.catch.bind(p) : () => cadena) });
            return cadena;
        }
        function prepararVistaPrevia() {
            document.documentElement.classList.add("vista-previa");
            document.getElementById("vista-previa-barra").hidden = false;
            const from = sb.from.bind(sb), rpc = sb.rpc.bind(sb);
            sb.from = (tabla) => {
                const q = from(tabla);
                ["insert", "upsert", "update", "delete"].forEach((m) => { q[m] = () => nadaQueMandar(); });
                return q;
            };
            sb.rpc = (nombre, args, opciones) => (RPC_DE_LECTURA.has(nombre) ? rpc(nombre, args, opciones) : nadaQueMandar());
        }
        if (document.getElementById("vista-alumno-btn")) {
            document.getElementById("vista-alumno-btn").addEventListener("click", () => window.open("sesion.html?como=alumno", "ajedrez-vista-alumno"));
        }

        /* ---------- El control remoto ----------
           sesion.html?control=1, en el celular del profe con su misma cuenta:
           cada botón escribe en game_state lo mismo que su botón de siempre, así
           que la clase y el proyector lo siguen. La partida votada no: vive en
           la ventana donde se empezó (ver «La clase juega votando»). */
        if (document.getElementById("control-btn")) {
            const enlace = new URL("sesion.html?control=1", location.href).href;
            document.getElementById("control-enlace-url").textContent = enlace;
            document.getElementById("control-btn").addEventListener("click", (e) => {
                const caja = document.getElementById("control-enlace");
                caja.hidden = !caja.hidden;
                e.currentTarget.setAttribute("aria-expanded", caja.hidden ? "false" : "true");
            });
            document.getElementById("control-copiar-btn").addEventListener("click", async () => {
                try { await navigator.clipboard.writeText(enlace); setStatus("Copiaste la dirección del control remoto."); }
                catch (e) { setStatus("No se pudo copiar: escríbela en tu celular tal como se ve."); }
            });
        }
        const clicEn = (id) => () => document.getElementById(id).click();
        document.getElementById("control-inicio-btn").addEventListener("click", clicEn("move-nav-first"));
        document.getElementById("control-anterior-btn").addEventListener("click", clicEn("move-nav-prev"));
        document.getElementById("control-siguiente-btn").addEventListener("click", clicEn("move-nav-next"));
        document.getElementById("control-final-btn").addEventListener("click", clicEn("move-nav-last"));
        document.getElementById("control-pensar-btn").addEventListener("click", async () => {
            if (await guardarPensar({ at: new Date().toISOString(), segundos: 60, texto: null })) setStatus("⏳ 1 minuto para pensar: toda la clase ve la cuenta regresiva.");
        });
        document.getElementById("control-elegir-btn").addEventListener("click", () => elegirAlAzar());
        document.getElementById("control-mapa-btn").addEventListener("click", () => {
            if (!currentQuestion || currentQuestion.closed_at) { setStatus("No hay una pregunta abierta para pasar su mapa."); return; }
            pasarEncuestaAlTablero();
        });
        document.getElementById("control-podio-btn").addEventListener("click", () => {
            const cb = document.getElementById("podio-con-nombres");
            mostrarPodio(cb ? cb.checked : true);
        });
        document.getElementById("control-flechas-btn").addEventListener("click", () => board.clearMarks());

        document.getElementById("proyector-completa-btn").addEventListener("click", () => {
            const el = document.documentElement;
            if (document.fullscreenElement) document.exitFullscreen();
            else if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
        });

        /* Los demás ven para quién es la pregunta dirigida (el nombre viaja con
           el turno, en game_state.elegido). */
        function pintarPreguntaParaOtro() {
            const linea = document.getElementById("pregunta-para-otro");
            if (!linea || isTeacher) return;
            const q = currentQuestion;
            const para = q && !q.closed_at && q.para_alumno && q.para_alumno !== profile.id ? q.para_alumno : null;
            const antes = linea.hidden;
            linea.hidden = !para;
            if (!para) return;
            const nombre = elegidoActual && elegidoActual.id === para && elegidoActual.nombre ? elegidoActual.nombre : "un compañero";
            document.getElementById("pregunta-para-otro-nombre").textContent = nombre;   // lo escribió una persona
            if (antes && claseAcc) claseAcc.decir("Tu profe le hizo una pregunta a " + nombre + ".");
        }

        /* La foto del elegido, grande al lado de su nombre (en el panel del
           profe). Mientras gira la ruleta cambia con cada nombre: después de la
           primera vuelta ya están todas en la memoria de la página. */
        function fotoDelElegido(id, nombre) {
            const caja = document.getElementById("elegido-foto");
            if (caja && window.FotoPerfil) FotoPerfil.poner(caja, id, nombre);
        }

        function pintarElegido(elegido) {
            elegidoActual = elegido || null;
            programarFinDeTurno(elegidoActual);
            if (isTeacher) {
                // Al recargar, el profe vuelve a ver a quién había elegido.
                const caja = document.getElementById("elegido-caja");
                if (!caja) return;
                caja.hidden = !elegidoActual;
                if (elegidoActual) {
                    document.getElementById("elegido-nombre").textContent = nombreDeConectado(elegidoActual.id);
                    fotoDelElegido(elegidoActual.id, nombreDeConectado(elegidoActual.id));
                    document.getElementById("elegido-titulo").textContent = elegidoActual.motivo === "mano" ? "Tiene la palabra:" : "Le toca responder a:";
                }
                return;
            }
            const overlay = document.getElementById("elegido-overlay");
            const chip = document.getElementById("elegido-chip");
            if (!overlay) return;
            pintarPreguntaParaOtro();
            const vigente = !!(elegidoActual && Date.now() - new Date(elegidoActual.at).getTime() < ELEGIDO_VIGENTE_MS);
            const soyYo = vigente && elegidoActual.id === profile.id;
            /* Los demás ven a quién eligieron, escrito y sin taparles nada: el
               aviso grande es solo para quien tiene que responder. */
            const otro = document.getElementById("elegido-otro");
            if (otro) {
                const nombre = vigente && !soyYo ? (elegidoActual.nombre || nombreDeConectado(elegidoActual.id)) : "";
                const antes = otro.dataset.at || "";
                const porMano = !!(elegidoActual && elegidoActual.motivo === "mano");
                document.getElementById("elegido-otro-antes").textContent = porMano ? "Tu profe le dio la palabra a " : "Tu profe eligió a ";
                document.getElementById("elegido-otro-despues").textContent = porMano ? "." : " para responder.";
                document.getElementById("elegido-otro-nombre").textContent = nombre;   // lo escribió una persona
                // La foto del compañero: la ve solo quien ya puede ver su perfil
                // (un invitado sin cuenta, su inicial).
                if (nombre && window.FotoPerfil) FotoPerfil.poner(document.getElementById("elegido-otro-foto"), elegidoActual.id, nombre);
                otro.hidden = !nombre;
                otro.dataset.at = nombre ? elegidoActual.at : "";
                if (nombre && antes !== elegidoActual.at && claseAcc) {
                    claseAcc.decir(porMano ? "Tu profe le dio la palabra a " + nombre + "." : "Tu profe eligió a " + nombre + " para responder.");
                }
            }
            let visto = null;
            try { visto = sessionStorage.getItem(ELEGIDO_VISTO); } catch (e) {}
            const mostrarGrande = soyYo && visto !== elegidoActual.at;
            const estabaAbierto = !overlay.classList.contains("hidden");
            overlay.classList.toggle("hidden", !mostrarGrande);
            chip.hidden = !soyYo || mostrarGrande;
            // Por la mano levantada no lo «eligieron»: le dieron la palabra que pidió.
            const porManoYo = soyYo && elegidoActual.motivo === "mano";
            document.getElementById("elegido-overlay-titulo").textContent = porManoYo ? "¡Tienes la palabra!" : "¡Te eligieron para responder!";
            document.getElementById("elegido-overlay-texto").textContent = porManoYo
                ? "Tu profe vio tu mano levantada. ¡Adelante!" : "Tu profe te va a hacer una pregunta. ¡Tú puedes!";
            chip.textContent = porManoYo ? "🗣️ Tienes la palabra." : "🎯 Te toca responder: tu profe te eligió.";
            if (mostrarGrande && !estabaAbierto) {
                enfocarCuandoSeVea(document.getElementById("elegido-overlay-ok"));
                if (claseAcc) claseAcc.decir(porManoYo ? "¡Tienes la palabra! Tu profe vio tu mano levantada."
                    : "¡Te eligieron para responder! Tu profe te va a hacer una pregunta.");
            }
        }

        if (document.getElementById("elegido-overlay-ok")) {
            document.getElementById("elegido-overlay-ok").addEventListener("click", () => {
                if (elegidoActual) { try { sessionStorage.setItem(ELEGIDO_VISTO, elegidoActual.at); } catch (e) {} }
                pintarElegido(elegidoActual);
            });
        }

        function subscribeQuestions() {
            sb.channel("questions-changes:" + boardOwnerId)
                .on("postgres_changes", { event: "*", schema: "public", table: "questions", filter: "created_by=eq." + boardOwnerId }, () => loadCurrentQuestion())
                .subscribe(alVolverASuscribir(() => loadCurrentQuestion()));
            if (isTeacher) {
                sb.channel("question-answers-changes")
                    .on("postgres_changes", { event: "*", schema: "public", table: "question_answers" }, () => {
                        if (currentQuestion) loadAnswersFor(currentQuestion.id);
                        avisarResultadosALaClase();
                        // Cerrando la clase: la pregunta de salida cambia con cada respuesta.
                        if (!document.getElementById("clase-cerrar-campos").classList.contains("hidden")) refrescarSalida();
                    })
                    .subscribe();
            } else {
                // Feedback privado: solo llegan eventos de la PROPIA fila del alumno (RLS ya
                // lo garantiza), así que marcar ✅/❌ nunca lo ven los demás alumnos.
                // El profesor le dio una insignia: se celebra con el mismo aviso
                // flotante de las respuestas, en dorado, y con el motivo.
                sb.channel("mis-insignias")
                    .on("postgres_changes", { event: "INSERT", schema: "public", table: "insignias", filter: "alumno_id=eq." + profile.id }, async (payload) => {
                        cargarMisTrofeos();
                        const fila = payload.new || {};
                        const tipos = await Trofeos.tiposInsignias(sb);
                        const tipo = tipos.find((x) => x.tipo === fila.tipo);
                        if (!tipo) return;
                        mostrarInsigniaGanada(tipo, fila.motivo);
                    })
                    .subscribe();
                // El profesor sumó o quitó trofeos a mano.
                sb.channel("mis-trofeos")
                    .on("postgres_changes", { event: "INSERT", schema: "public", table: "trofeos_ajustes", filter: "alumno_id=eq." + profile.id }, (payload) => {
                        cargarMisTrofeos();
                        const n = payload.new && payload.new.cantidad;
                        if (n) setStatus((n > 0 ? "🏆 Tu profesor te sumó " : "Tu profesor te quitó ") + Trofeos.texto(Math.abs(n))
                            + (payload.new.motivo ? ": " + payload.new.motivo : "."));
                    })
                    .subscribe();
                sb.channel("my-answer-feedback")
                    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "question_answers", filter: "student_id=eq." + profile.id }, (payload) => {
                        // Cualquier calificación, también de una pregunta vieja, mueve los trofeos.
                        cargarMisTrofeos();
                        if (currentQuestion && payload.new.question_id === currentQuestion.id) {
                            myAnswer = payload.new;
                            updateAnswerFeedbackUI();
                            maybeShowGradingToast(payload.new);
                        }
                    })
                    .subscribe();
            }
        }

        let preguntaAnunciada = null;   // la última pregunta dicha entera (modo ciego)
        let preguntaAntesCerrada = false; // si la pregunta vigente ya estaba cerrada la vez anterior

        /* Cuando el profe cierra la pregunta la tarjeta desaparece sin más: quien
           no la ve se quedaba escribiendo en un recuadro que ya no estaba (el foco
           caía al <body>). Se dice que se cerró, con lo que se sabe de la propia
           respuesta, en el recuadro de la clase —adonde vuelve el foco si lo tenía
           la tarjeta— o, fuera del Modo Adaptado, en la franja de estado. */
        function avisarPreguntaCerrada(q, respuesta) {
            let t = "La pregunta se cerró.";
            if (!respuesta) t += " Esta vez no contestaste.";
            else if (respuesta.is_correct === true) t += " Tu respuesta era correcta.";
            else if (respuesta.is_correct === false) t += " Tu respuesta no era la correcta.";
            else t += " Tu respuesta quedó enviada.";
            const tarjeta = document.getElementById("question-card");
            const teniaElFoco = tarjeta && tarjeta.contains(document.activeElement);
            if (claseAcc && window.CuadroComandos && CuadroComandos.activo()) {
                if (teniaElFoco || document.activeElement === document.body) claseAcc.enfocar();
                claseAcc.decir(t);
            } else setStatus(t);
        }

        async function loadCurrentQuestion() {
            const { data, error } = await sb.from("questions").select("*").eq("created_by", boardOwnerId).order("created_at", { ascending: false }).limit(1).maybeSingle();
            if (error) { console.error(error); return; }
            const antes = currentQuestion;
            // Copias: la fila que llega puede ser el MISMO objeto que ya se tenía
            // (el doble de las pruebas, o una caché), y entonces «antes» ya vendría cerrada.
            const antesCerrada = preguntaAntesCerrada;
            const antesAbierta = !!(antes && !antesCerrada);
            currentQuestion = data || null;
            preguntaAntesCerrada = !!(currentQuestion && currentQuestion.closed_at);
            pintarTiempoDeLaPregunta();
            if (isTeacher) { renderTeacherQuestionPanel(); return; }
            const seCerro = antesAbierta && (!currentQuestion || (currentQuestion.id === antes.id && !!currentQuestion.closed_at));
            const eraParaMi = antes && (!antes.para_alumno || antes.para_alumno === profile.id);
            if (seCerro && eraParaMi) avisarPreguntaCerrada(antes, myAnswer);
            /* La MISMA pregunta, sin cerrarse: solo cambió si la clase ve los
               resultados (o llegó una respuesta nueva y el profe los refrescó).
               Volver a armar la tarjeta le borraría al alumno las jugadas que lleva. */
            if (antes && currentQuestion && antes.id === currentQuestion.id && antesCerrada === !!currentQuestion.closed_at
                && !document.getElementById("question-card").classList.contains("hidden")) {
                await pintarResultadosAlumno();
                return;
            }
            await renderStudentQuestionCard();
        }

        function renderTeacherQuestionPanel() {
            seguirRespuestasEnCurso();
            revisarCallados();   // una pregunta que se cierra puede cambiar quién lleva rato sin contestar
            const activeEl = document.getElementById("active-question");
            if (!currentQuestion || currentQuestion.closed_at) {
                activeEl.classList.add("hidden");
                return;
            }
            activeEl.classList.remove("hidden");
            // El motor solo tiene algo que decir de una jugada, no de una opinión.
            const esOp = PreguntaClase.esDeOpciones(currentQuestion);
            document.getElementById("engine-reference-answer").hidden = esOp;
            document.getElementById("encuesta-btn").hidden = esOp;   // el mapa es de jugadas, no de opciones
            if (!esOp) {
                renderEngineReferenceAnswer(null);
                loadEngineAnswerFor(currentQuestion.id);
            }
            loadAnswersFor(currentQuestion.id);
            pintarTiempoDeLaPregunta();
        }

        async function loadAnswersFor(questionId) {
            const { data, error } = await sb.from("question_answers")
                .select("*, profiles(full_name, email)")
                .eq("question_id", questionId)
                .order("created_at");
            if (error) { console.error(error); return; }
            renderAnswersList(data || []);
            pintarResultadosProfe();
            if (currentQuestion && currentQuestion.id === questionId) {
                respuestasFinales = new Map((data || []).map((a) => [a.student_id, a]));
                pintarTablerosDePregunta();
            }
        }

        /* ---------- Respuestas en el tablero (solo profesor) ----------
           Como los tableros de Practicar: uno por alumno, con lo que va jugando
           en la pregunta mientras lo piensa (respuestas_en_curso) y, cuando la
           manda, su respuesta (question_answers), con ✅/❌ ahí mismo. Una
           pregunta dirigida muestra solo el tablero de esa persona. Las de
           opciones no se contestan moviendo: no tienen tableros. */
        const tablerosPregunta = {};          // student_id → la tarjeta con su tablero
        let tablerosDePregunta = null;        // de qué pregunta son las tarjetas
        const enCursoPorAlumno = new Map();   // student_id → fila de respuestas_en_curso
        let respuestasFinales = new Map();    // student_id → fila de question_answers
        let canalEnCurso = null;
        let preguntaSeguida = null;

        function preguntaConTableros() {
            return isTeacher && currentQuestion && !currentQuestion.closed_at && !PreguntaClase.esDeOpciones(currentQuestion)
                ? currentQuestion : null;
        }

        async function seguirRespuestasEnCurso() {
            const q = preguntaConTableros();
            const id = q ? q.id : null;
            if (id === preguntaSeguida) { pintarTablerosDePregunta(); return; }
            preguntaSeguida = id;
            if (canalEnCurso) { sb.removeChannel(canalEnCurso); canalEnCurso = null; }
            enCursoPorAlumno.clear();
            respuestasFinales = new Map();
            pintarTablerosDePregunta();
            if (!id) return;
            // Filtrado por la pregunta: solo llegan las jugadas de ESTA (ver
            // «Realtime escucha solo lo que la pantalla muestra»).
            canalEnCurso = sb.channel("respuestas-en-curso:" + id)
                .on("postgres_changes", { event: "*", schema: "public", table: "respuestas_en_curso", filter: "question_id=eq." + id }, (payload) => {
                    const fila = payload.new;
                    if (!fila || fila.question_id !== preguntaSeguida) return;
                    enCursoPorAlumno.set(fila.student_id, fila);
                    pintarTablerosDePregunta();
                })
                .subscribe();
            const { data, error } = await sb.from("respuestas_en_curso").select("*").eq("question_id", id);
            if (error) { console.error(error); return; }
            if (preguntaSeguida !== id) return;   // cambió la pregunta mientras llegaba
            (data || []).forEach((f) => { if (!enCursoPorAlumno.has(f.student_id)) enCursoPorAlumno.set(f.student_id, f); });
            pintarTablerosDePregunta();
        }

        function nombreEnPregunta(id) {
            const fin = respuestasFinales.get(id);
            if (fin && fin.profiles && (fin.profiles.full_name || fin.profiles.email)) return fin.profiles.full_name || fin.profiles.email;
            if (onlineStudents.has(id)) return nombreDeConectado(id);
            if (elegidoActual && elegidoActual.id === id && elegidoActual.nombre) return elegidoActual.nombre;
            return "Alumno";
        }

        function pintarTablerosDePregunta() {
            const seccion = document.getElementById("question-boards-section");
            if (!seccion) return;
            const grid = document.getElementById("question-boards-grid");
            const q = preguntaConTableros();
            if (!q || tablerosDePregunta !== q.id) {
                grid.innerHTML = "";
                Object.keys(tablerosPregunta).forEach((k) => delete tablerosPregunta[k]);
                tablerosDePregunta = q ? q.id : null;
            }
            seccion.hidden = !q;
            if (!q) return;
            grid.style.gridTemplateColumns = "repeat(auto-fill, minmax(min(190px, 100%), 190px))";
            grid.style.justifyContent = "center";
            const ids = q.para_alumno ? [q.para_alumno]
                : [...new Set([...onlineStudents.keys(), ...enCursoPorAlumno.keys(), ...respuestasFinales.keys()])];
            Object.keys(tablerosPregunta).forEach((k) => {
                if (!ids.includes(k)) { tablerosPregunta[k].el.remove(); delete tablerosPregunta[k]; }
            });
            ids.forEach((id) => pintarTableroDeRespuesta(q, id));
            const hint = document.getElementById("question-boards-hint");
            if (q.para_alumno) hint.textContent = "Pregunta solo para " + nombreEnPregunta(q.para_alumno) + ".";
            else if (!ids.length) hint.textContent = "Todavía no hay alumnos conectados.";
            else hint.textContent = "Respondieron " + ids.filter((id) => respuestasFinales.has(id)).length + " de " + ids.length + ".";
        }

        function pintarTableroDeRespuesta(q, id) {
            let t = tablerosPregunta[id];
            if (!t) {
                const wrap = document.createElement("div");
                wrap.className = "bg-white dark:bg-brand-900 rounded-xl shadow-md p-3";
                wrap.dataset.alumno = id;
                wrap.innerHTML =
                    '<p class="flex items-center gap-1.5 mb-1 min-w-0"><span class="respuesta-mini-foto w-6 h-6 rounded-full bg-brand-700 text-white flex items-center justify-center text-[10px] font-bold shrink-0 overflow-hidden" aria-hidden="true"></span><span class="respuesta-mini-nombre min-w-0 text-xs font-semibold text-brand-700 dark:text-brand-200 truncate"></span></p>' +
                    '<div class="respuesta-mini-tablero grid grid-cols-8 grid-rows-[repeat(8,minmax(0,1fr))] w-full aspect-square rounded-lg overflow-hidden shadow border-2 border-brand-700 select-none mb-2"></div>' +
                    '<p class="respuesta-mini-estado text-[11px] text-brand-450 dark:text-brand-350 break-words" aria-live="polite"></p>' +
                    '<div class="respuesta-mini-calificar hidden flex gap-1 mt-1.5">' +
                        '<button type="button" data-nota="bien" class="flex-1 text-xs font-semibold px-2 py-1 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-700 dark:text-brand-200 transition-colors"><span aria-hidden="true">✅ </span>Correcta</button>' +
                        '<button type="button" data-nota="mal" class="flex-1 text-xs font-semibold px-2 py-1 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-700 dark:text-brand-200 transition-colors"><span aria-hidden="true">❌ </span>A revisar</button>' +
                    "</div>" +
                    // Pasarla al tablero de todos, como una variante: la partida no se toca.
                    '<button type="button" class="respuesta-mini-mostrar hidden mt-1.5 w-full text-xs font-semibold px-2 py-1.5 rounded-lg bg-accent-500 hover:bg-accent-600 text-brand-900 transition-colors"><span aria-hidden="true">📺 </span>Mostrar a la clase</button>' +
                    '<button type="button" class="respuesta-mini-anotar mt-1.5 w-full text-xs font-semibold px-2 py-1.5 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-700 dark:text-brand-200 transition-colors"><span aria-hidden="true">📝 </span>Anotar en su bitácora</button>';
                document.getElementById("question-boards-grid").appendChild(wrap);
                t = {
                    el: wrap,
                    nombreEl: wrap.querySelector(".respuesta-mini-nombre"),
                    estadoEl: wrap.querySelector(".respuesta-mini-estado"),
                    calificarEl: wrap.querySelector(".respuesta-mini-calificar"),
                    mostrarEl: wrap.querySelector(".respuesta-mini-mostrar"),
                    board: new ClasesBoard(wrap.querySelector(".respuesta-mini-tablero"), { interactive: false, allowArrows: false, compact: true }),
                    clave: null,
                };
                wrap.querySelectorAll("[data-nota]").forEach((btn) => btn.addEventListener("click", async () => {
                    const fin = respuestasFinales.get(id);
                    if (!fin) return;
                    const valor = btn.dataset.nota === "bien";
                    await setAnswerCorrect(fin.id, valor);
                    fin.is_correct = valor;
                    pintarTablerosDePregunta();
                }));
                wrap.querySelector(".respuesta-mini-mostrar").addEventListener("click", () => mostrarRespuestaALaClase(id));
                wrap.querySelector(".respuesta-mini-anotar").addEventListener("click", () =>
                    anotarDesde(id, nombreEnPregunta(id), { fen: t.board.fen(), texto: "Con la posición de su respuesta" }));
                tablerosPregunta[id] = t;
            }
            const nombre = nombreEnPregunta(id);
            t.mostrarEl.setAttribute("aria-label", "Mostrar a la clase la respuesta de " + nombre);
            t.el.querySelector(".respuesta-mini-anotar").setAttribute("aria-label", "Anotar en la bitácora de " + nombre);
            t.nombreEl.textContent = nombre;   // textContent: lo escribió una persona
            t.nombreEl.title = nombre;
            if (window.FotoPerfil) FotoPerfil.poner(t.el.querySelector(".respuesta-mini-foto"), id, nombre);
            t.calificarEl.querySelectorAll("[data-nota]").forEach((btn) =>
                btn.setAttribute("aria-label", (btn.dataset.nota === "bien" ? "Marcar correcta la respuesta de " : "Marcar a revisar la respuesta de ") + nombre));
            const fin = respuestasFinales.get(id);
            const curso = enCursoPorAlumno.get(id);
            const moves = (fin ? fin.moves : curso ? curso.moves : null) || [];
            const clave = q.id + "|" + JSON.stringify(moves);
            if (t.clave !== clave) {
                t.board.setFlipped(q.fen.split(" ")[1] === "b");
                t.board.loadMoves(moves, q.fen);
                t.clave = clave;
            }
            // El alumno mueve primero y el motor contesta entre jugada y jugada.
            const suyas = Math.ceil(moves.length / 2);
            const total = q.expected_plies || 1;
            if (fin) {
                t.estadoEl.textContent = "Respondió: " + (jugadasVista(moves) || "—")
                    + (fin.is_correct === true ? " · ✅ correcta" : fin.is_correct === false ? " · ❌ a revisar" : " · sin calificar");
            } else if (moves.length) {
                t.estadoEl.textContent = "Pensando… lleva " + suyas + " de " + total + (total === 1 ? " jugada" : " jugadas") + ": " + jugadasVista(moves);
            } else {
                t.estadoEl.textContent = "Todavía no mueve.";
            }
            t.calificarEl.classList.toggle("hidden", !fin);
            t.mostrarEl.classList.toggle("hidden", !(fin && moves.length));
            t.calificarEl.querySelectorAll("[data-nota]").forEach((btn) => {
                const marcado = !!fin && fin.is_correct === (btn.dataset.nota === "bien");
                btn.setAttribute("aria-pressed", marcado ? "true" : "false");
                btn.classList.toggle("ring-2", marcado);
                btn.classList.toggle("ring-accent-500", marcado);
            });
        }

        /* ---------- Mostrar la respuesta de un alumno a toda la clase ----------
           Va como una VARIANTE que mira el profe (game_state.vista): la partida
           de la clase no se toca, y al volver al final todos la ven de nuevo.
           La vista lleva además de quién es la respuesta ({nombre} o null, si el
           profe no quiere decirlo), y eso es lo que lee la clase. */
        function jugadaDeLaPosicion(fen) {
            // Cuántas jugadas de la partida hay hasta la posición de la pregunta
            // (-1 si ya no está en ella). Se comparan pieza, turno, enroques y al paso.
            const clave = (f) => String(f || "").split(" ").slice(0, 4).join(" ");
            const buscada = clave(fen);
            const g = board.startFen ? new Chess(board.startFen) : new Chess();
            const principal = board.moves();
            if (clave(g.fen()) === buscada) return 0;
            for (let i = 0; i < principal.length; i++) {
                if (!g.move(principal[i])) return -1;
                if (clave(g.fen()) === buscada) return i + 1;
            }
            return -1;
        }

        async function mostrarRespuestaALaClase(id) {
            const q = preguntaConTableros();
            const fin = respuestasFinales.get(id);
            if (!q || !fin || !(fin.moves || []).length) return;
            await mostrarJugadasALaClase(q.fen, fin.moves, nombreEnPregunta(id),
                document.getElementById("mostrar-con-nombre").checked, { de: "la pregunta", que: "la respuesta" });
        }

        // La puerta de las dos: la respuesta de una pregunta y un intento de Practicar.
        // `fen` es la posición de donde salen las jugadas; `textos` dice de qué se habla.
        async function mostrarJugadasALaClase(fen, jugadas, nombre, conNombre, textos) {
            let k = jugadaDeLaPosicion(fen);
            if (k === -1) {
                // El tablero de la clase ya no tiene esa posición: hay que mandarla de nuevo.
                const seguir = await Avisos.confirmar("El tablero de la clase ya no tiene la posición de " + textos.de + ". Para mostrar " + textos.que + " hay que volver a mandarla, y la partida que está ahora se reemplaza.",
                    { titulo: "¿Volver a la posición de " + textos.de + "?", aceptar: "Mandar la posición y mostrarla" });
                if (!seguir || !(await aplicarPosicionEnClase(fen))) return false;
                k = 0;
            }
            if (textos.enPartida) return dejarJugadasEnLaPartida(k, jugadas, nombre, conNombre, textos);
            const vista = { path: board.moves().slice(0, k).concat(jugadas), parent: null, root: k };
            board.showView(vista);
            renderMoveList();
            // La vista local no lleva el autor: así transmitirVista() no la vuelve a mandar sin él.
            ultimaVistaEnviada = JSON.stringify(board.currentView());
            const { error } = await sb.from("game_state").update({ vista: Object.assign({}, vista, { respuesta: { nombre: conNombre ? nombre : null } }) })
                .eq("id", myGameStateId);
            if (error) { console.error(error); ultimaVistaEnviada = null; setStatus("No se pudo mostrar: " + error.message); return false; }
            setStatus("📺 La clase ve " + textos.que + " de " + nombre + (conNombre ? ", con su nombre." : ", sin su nombre.")
                + " Vuelve al final de la partida para seguir.");
            return true;
        }

        // Un intento de Practicar entra a la PARTIDA de la clase, no como variante: una
        // variante se pierde al volver al final o al mover algo, y el ejercicio ya terminó,
        // así que lo que se quiere es poder revisarlo después, jugada a jugada, con la
        // lista de jugadas de siempre. La clase arranca mirando la posición del ejercicio.
        // Si la partida tenía más jugadas después de esa posición, se reemplazan (y se pregunta).
        let partidaDejadaPorMostrar = null;
        async function dejarJugadasEnLaPartida(k, jugadas, nombre, conNombre, textos) {
            const principal = board.moves();
            const reemplaza = k < principal.length;
            // Pasar de un intento a otro no pregunta: lo que se reemplaza es el intento anterior.
            if (reemplaza && JSON.stringify(principal) !== partidaDejadaPorMostrar) {
                const seguir = await Avisos.confirmar("Para dejar " + textos.que + " en la partida de la clase se reemplazan las " + (principal.length - k)
                    + (principal.length - k === 1 ? " jugada que viene" : " jugadas que vienen") + " después de esa posición.",
                    { titulo: "¿Reemplazar las jugadas de la clase?", aceptar: "Reemplazarlas y mostrar" });
                if (!seguir) return false;
            }
            const partida = principal.slice(0, k).concat(jugadas);
            board.loadMoves(partida, board.startFen);
            partidaDejadaPorMostrar = JSON.stringify(partida);
            board.viewMainAt(k);
            renderMoveList();
            const vista = board.currentView();
            ultimaVistaEnviada = JSON.stringify(vista);
            const cambios = {
                fen: board.fen(), moves: partida, start_fen: board.startFen,
                last_move: partida.length ? partida[partida.length - 1] : null,
                arrows: [], circles: [],
                vista: vista && Object.assign({}, vista, { respuesta: { nombre: conNombre ? nombre : null } }),
                updated_by: session.user.id, updated_at: new Date().toISOString(),
            };
            if (reemplaza) cambios.comentarios = {};
            const { error } = await sb.from("game_state").update(cambios).eq("id", myGameStateId);
            if (error) { console.error(error); ultimaVistaEnviada = null; setStatus("No se pudo mostrar: " + error.message); return false; }
            if (reemplaza) await clearVariantTree();
            setStatus("📺 La clase ve " + textos.que + " de " + nombre + (conNombre ? ", con su nombre." : ", sin su nombre.")
                + " Las " + jugadas.length + " jugadas quedaron en la partida de la clase: recórrelas con las flechas para revisarlas.");
            return true;
        }

        function renderAnswersList(answers) {
            const listEl = document.getElementById("answers-list");
            if (!answers.length) {
                listEl.innerHTML = '<li class="text-brand-450 dark:text-brand-350">Todavía nadie respondió…</li>';
                return;
            }
            listEl.innerHTML = "";
            for (const a of answers) {
                // Nombre en su propia línea (a todo el ancho, sin truncar) y la jugada con los
                // botones de calificar en la línea de abajo: antes iba todo en una sola línea
                // con "truncate", y un nombre largo ("Daniel Campos Morales") se comía la
                // jugada entera o quedaba cortado a la mitad — ver captura del profesor.
                const li = document.createElement("li");
                li.className = "border-b border-brand-50 dark:border-brand-800/60 last:border-0 pb-2";
                const nameEl = document.createElement("p");
                nameEl.className = "text-brand-700 dark:text-brand-200 font-medium break-words";
                const displayName = (a.profiles && (a.profiles.full_name || a.profiles.email)) || "Alumno";
                nameEl.textContent = displayName; // textContent: nunca innerHTML con datos de otros usuarios
                const row = document.createElement("div");
                row.className = "flex items-center justify-between gap-2 mt-0.5";
                const movesEl = document.createElement("span");
                movesEl.className = "text-brand-500 dark:text-brand-300 font-mono text-xs break-words";
                movesEl.textContent = PreguntaClase.esDeOpciones(currentQuestion)
                    ? (a.opcion != null ? PreguntaClase.textoDeOpcion(currentQuestion, a.opcion) : "—")
                    : jugadasVista(a.moves) || "—";
                const actions = document.createElement("span");
                actions.className = "flex items-center gap-1 shrink-0";
                const correctBtn = document.createElement("button");
                correctBtn.type = "button";
                correctBtn.textContent = "✅";
                correctBtn.title = "Marcar correcta (el alumno lo ve solo él, en privado)";
                correctBtn.className = "px-1.5 py-0.5 rounded transition-colors " + (a.is_correct === true ? "bg-green-500/30" : "hover:bg-brand-100 dark:hover:bg-brand-800");
                correctBtn.addEventListener("click", () => setAnswerCorrect(a.id, true));
                const wrongBtn = document.createElement("button");
                wrongBtn.type = "button";
                wrongBtn.textContent = "❌";
                wrongBtn.title = "Marcar a revisar (el alumno lo ve solo él, en privado)";
                wrongBtn.className = "px-1.5 py-0.5 rounded transition-colors " + (a.is_correct === false ? "bg-red-500/30" : "hover:bg-brand-100 dark:hover:bg-brand-800");
                wrongBtn.addEventListener("click", () => setAnswerCorrect(a.id, false));
                actions.appendChild(correctBtn);
                actions.appendChild(wrongBtn);
                row.appendChild(movesEl);
                row.appendChild(actions);
                li.appendChild(nameEl);
                li.appendChild(row);
                listEl.appendChild(li);
            }
        }

        async function setAnswerCorrect(answerId, value) {
            const { error } = await sb.from("question_answers").update({ is_correct: value }).eq("id", answerId);
            if (error) console.error(error);
            // Si está cerrando la clase, el resumen de arriba tiene que contar esta nota.
            if (!document.getElementById("clase-cerrar-campos").classList.contains("hidden")) {
                pintarResumenDeLaClase(currentOpenSessionId);
                refrescarSalida();
            }
        }

        // ---------- Respuesta de referencia del motor (privada, solo el profesor) ----------
        // opts.computing = true cuando se acaba de lanzar un cálculo (le da unos segundos de
        // margen antes de ofrecer "Reintentar", para no mostrar ese botón como si ya hubiera
        // fallado cuando en realidad Stockfish sigue pensando). Sin ese flag (por ejemplo al
        // abrir el panel de una pregunta que ya estaba activa, o cuando el cálculo realmente
        // falló) el botón aparece de una — antes esto se quedaba mostrando "Calculando…" para
        // siempre sin ninguna forma de reintentar, que es justo el "el bot no contesta" que
        // reportó el profesor al asignar una posición editada.
        function renderEngineReferenceAnswer(answer, opts) {
            const el = document.getElementById("engine-reference-answer");
            const retryBtn = document.getElementById("engine-reference-retry-btn");
            if (!el) return;
            if (!answer) {
                // "Calculando…" y "no se pudo calcular" mostraban el MISMO texto — la única
                // diferencia era un botón chico que aparecía debajo, fácil de no notar en medio
                // de una clase. Para el profesor eso se veía exactamente igual de trabado antes
                // y después de que el cálculo fallara, aunque el botón de reintentar sí
                // funcionara por detrás. Ahora el texto también cambia, para que quede claro
                // que ya falló y que el botón de abajo es la salida, no un adorno.
                const computing = !!(opts && opts.computing);
                el.textContent = computing
                    ? "Calculando la mejor respuesta del motor…"
                    : "El motor no pudo calcular la respuesta — toca \"Reintentar\" para volver a intentarlo.";
                if (retryBtn) retryBtn.classList.toggle("hidden", computing);
                return;
            }
            const scoreText = answer.score.type === "mate"
                ? "mate en " + Math.abs(answer.score.value)
                : (answer.score.value >= 0 ? "+" : "") + (answer.score.value / 100).toFixed(1);
            el.textContent = "Mejor respuesta del motor: " + jugadasVista(answer.moves) + " (" + scoreText + ")";
            if (retryBtn) retryBtn.classList.add("hidden");
        }

        async function loadEngineAnswerFor(questionId) {
            const { data } = await sb.from("question_engine_answers").select("answer").eq("question_id", questionId).maybeSingle();
            renderEngineReferenceAnswer(data ? data.answer : null);
        }

        async function computeEngineAnswer(questionId, fen, expectedPlies) {
            if (typeof ClasesEngine === "undefined") return;
            computingAnswerFor = questionId;
            if (currentQuestion && currentQuestion.id === questionId) renderEngineReferenceAnswer(null, { computing: true });
            try {
                // "Su mejor nivel": una sola línea, con más tiempo de cálculo que el panel de
                // análisis normal, ya que aquí se hace una sola vez por pregunta.
                // expectedPlies es cuántas veces mueve EL ALUMNO (el motor responde entre cada
                // una, menos después de la última): la línea de referencia tiene entonces
                // 2*expectedPlies-1 medias-jugadas en total (alumno, motor, alumno, motor…,
                // alumno), no expectedPlies — así la comparación es contra la MISMA cantidad de
                // jugadas que el alumno en verdad hace.
                const totalPlies = expectedPlies * 2 - 1;
                const results = await ClasesEngine.analyze(fen, 1, 4000);
                if (computingAnswerFor === questionId) computingAnswerFor = null;
                if (!results.length) {
                    // El motor no encontró nada (posición editada rara, o el Worker se cayó y
                    // se está recuperando — ver js/shared-engine.js): antes esto se quedaba en
                    // "Calculando…" sin salida; ahora se muestra el botón de reintentar.
                    if (currentQuestion && currentQuestion.id === questionId) renderEngineReferenceAnswer(null);
                    return;
                }
                const sans = ClasesEngine.pvToSan(fen, results[0].pvUci, totalPlies);
                const answer = { moves: sans, score: { type: results[0].type, value: results[0].value } };
                // Sigue siendo insert (no upsert): la política RLS de esta tabla solo permite
                // INSERT al profesor, no UPDATE (ver auditoría de RLS), y el botón de
                // reintentar ya evita pedir un segundo cálculo mientras el primero sigue en
                // curso — así que en el uso normal nunca hay una fila previa con la que chocar.
                const { error: saveError } = await sb.from("question_engine_answers").insert({ question_id: questionId, answer });
                if (saveError) { console.error(saveError); if (currentQuestion && currentQuestion.id === questionId) renderEngineReferenceAnswer(null); return; }
                if (currentQuestion && currentQuestion.id === questionId) renderEngineReferenceAnswer(answer);
            } catch (e) {
                console.error(e);
                if (computingAnswerFor === questionId) computingAnswerFor = null;
                if (currentQuestion && currentQuestion.id === questionId) renderEngineReferenceAnswer(null);
            }
        }

        document.getElementById("engine-reference-retry-btn").addEventListener("click", () => {
            if (!currentQuestion || currentQuestion.closed_at) return;
            if (computingAnswerFor === currentQuestion.id) return; // ya hay un cálculo en curso para esta pregunta
            computeEngineAnswer(currentQuestion.id, currentQuestion.fen, currentQuestion.expected_plies);
        });

        document.getElementById("ask-question-btn").addEventListener("click", async () => {
            const expectedPlies = Math.max(1, Math.min(6, parseInt(document.getElementById("question-plies-input").value, 10) || 1));
            const fen = board.fen();
            // A diferencia de "Aplicar posición", este botón no pasa por
            // aplicarPosicionEnClase() (no toca game_state: la pregunta es sobre la
            // posición YA visible, no una nueva) — así que si el tablero se quedó a
            // mitad de una edición (✏️ Armar posición sin aplicar ni cancelar), board.fen()
            // puede ser justo una de las posiciones que rompen al motor para el resto de
            // la sesión (ver js/shared-engine.js). Se valida acá con la misma regla.
            const motivo = motivoPosicionInvalida(fen);
            if (motivo) { setStatus(motivo); return; }
            const { data, error } = await crearPregunta(fen, expectedPlies);
            if (error) { console.error(error); setStatus("No se pudo crear la pregunta: " + error.message); return; }
            setStatus("Pregunta enviada a la clase.");
            computeEngineAnswer(data.id, fen, expectedPlies); // en segundo plano, no bloquea la pregunta
        });

        document.getElementById("close-question-btn").addEventListener("click", async () => {
            if (!currentQuestion) return;
            await sb.from("questions").update({ closed_at: new Date().toISOString() }).eq("id", currentQuestion.id);
        });

        // ---------- Táctica por tema (cascada grupo → tema → dificultad → ejercicio) ----------
        // Reutiliza la misma base de datos de Entrenamiento (entreno/data/temas.json: 74 temas
        // de lichess.org/training/themes, ~3600 ejercicios verificados con python-chess) para
        // que el profesor pueda elegir un ejercicio concreto y preguntárselo a la clase con un
        // clic, sin salir de la sesión en vivo — "Preguntar" hace exactamente lo mismo que el
        // botón de la pestaña Preguntar (transmite la posición y crea la pregunta), solo que
        // la posición viene de esta base en vez del tablero armado a mano.
        let tacticsData = null; // { groups, themes: {key: [puzzleId,...]}, puzzles: {id: {fen,solution,rating,mate,...}} }
        let tacticsLoadPromise = null;
        let tacticsView = { level: "groups" }; // groups | themes | difficulty | exercises

        function ensureTacticsLoaded() {
            if (tacticsData || tacticsLoadPromise) return tacticsLoadPromise;
            tacticsLoadPromise = fetch("entreno/data/temas.json")
                .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
                .then((data) => { tacticsData = data; renderTacticsView(); })
                .catch((e) => {
                    console.error(e);
                    tacticsLoadPromise = null;
                    document.getElementById("tactics-body").innerHTML =
                        '<p class="text-sm text-red-500 dark:text-red-400">No se pudo cargar la base de ejercicios. Recarga la página e inténtalo de nuevo.</p>';
                });
            return tacticsLoadPromise;
        }

        const TACTICS_DIFF_LABELS = ["🟢 Fácil", "🟡 Media", "🔴 Difícil"];

        // Cada tema ya viene ordenado de fácil a difícil por rating (ver
        // entreno/data/construir_temas.py) — repartirlo en tercios da tres tandas de
        // dificultad creciente sin tener que volver a ordenar nada aquí.
        //
        // Los temas de táctica de la casa (Ataque doble, Última línea, los enroques…)
        // no traen rating: partirlos en «Fácil/Media/Difícil» era un reparto que no
        // medía nada, con el rótulo «ELO NaN–NaN». Van en una sola tanda.
        const tacticsRating = (id) => (typeof tacticsData.puzzles[id].rating === "number" ? tacticsData.puzzles[id].rating : null);
        function tacticsThemeBuckets(themeKey) {
            const ids = tacticsData.themes[themeKey] || [];
            if (ids.length && !ids.some((id) => tacticsRating(id) !== null)) return [ids];
            const third = Math.ceil(ids.length / 3) || 1;
            return [ids.slice(0, third), ids.slice(third, third * 2), ids.slice(third * 2)].filter((b) => b.length);
        }

        function tacticsBackBtn(label, onClick) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "text-xs font-semibold text-accent-600 dark:text-accent-400 hover:underline";
            btn.textContent = label;
            btn.addEventListener("click", onClick);
            return btn;
        }

        function renderTacticsView() {
            const body = document.getElementById("tactics-body");
            if (!tacticsData) { body.innerHTML = '<p class="text-sm text-brand-450 dark:text-brand-350">Cargando temas…</p>'; return; }
            body.innerHTML = "";
            // La cascada repinta el cuerpo entero en cada paso: las filas de la vista
            // anterior ya no están en la página.
            vistaPreviaTactica.reiniciar();

            if (tacticsView.level === "themes" || tacticsView.level === "difficulty" || tacticsView.level === "exercises") {
                const group = tacticsData.groups.find((g) => g.id === tacticsView.groupId);
                if (tacticsView.level === "themes") {
                    body.appendChild(tacticsBackBtn("‹ Grupos", () => { tacticsView = { level: "groups" }; renderTacticsView(); }));
                } else if (tacticsView.level === "difficulty") {
                    body.appendChild(tacticsBackBtn("‹ " + (group ? group.title : "Temas"), () => { tacticsView = { level: "themes", groupId: tacticsView.groupId }; renderTacticsView(); }));
                } else {
                    body.appendChild(tacticsBackBtn("‹ " + tacticsView.themeName, () => { tacticsView = Object.assign({}, tacticsView, { level: "difficulty" }); renderTacticsView(); }));
                }
            }

            if (tacticsView.level === "groups") {
                const list = document.createElement("div");
                list.className = "space-y-1.5";
                tacticsData.groups.forEach((group) => {
                    const n = group.themes.filter((t) => (tacticsData.themes[t.key] || []).length).length;
                    if (!n) return; // grupo sin ningún tema con ejercicios en la base local
                    const btn = document.createElement("button");
                    btn.type = "button";
                    btn.className = "w-full text-left text-sm font-semibold px-3 py-2.5 rounded-lg bg-brand-50 hover:bg-brand-100 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-800 dark:text-white flex items-center justify-between gap-2 transition-colors";
                    btn.innerHTML = "<span>" + group.title + "</span><span class=\"text-brand-450 dark:text-brand-350 font-normal shrink-0\">" + n + (n === 1 ? " tema ›" : " temas ›") + "</span>";
                    btn.addEventListener("click", () => { tacticsView = { level: "themes", groupId: group.id }; renderTacticsView(); });
                    list.appendChild(btn);
                });
                body.appendChild(list);
                return;
            }

            if (tacticsView.level === "themes") {
                const group = tacticsData.groups.find((g) => g.id === tacticsView.groupId);
                const title = document.createElement("p");
                title.className = "font-semibold text-brand-800 dark:text-white text-sm mt-2 mb-2";
                title.textContent = group ? group.title : "";
                body.appendChild(title);
                const list = document.createElement("div");
                list.className = "space-y-1.5";
                (group ? group.themes : []).forEach((theme) => {
                    const available = (tacticsData.themes[theme.key] || []).length;
                    if (!available) return;
                    const btn = document.createElement("button");
                    btn.type = "button";
                    btn.className = "w-full text-left text-sm px-3 py-2.5 rounded-lg bg-brand-50 hover:bg-brand-100 dark:bg-brand-800 dark:hover:bg-brand-700 transition-colors";
                    btn.innerHTML = '<span class="font-semibold text-brand-800 dark:text-white">' + theme.name + "</span>" +
                        '<span class="block text-xs text-brand-450 dark:text-brand-350 mt-0.5">' + theme.desc + "</span>" +
                        '<span class="block text-xs text-accent-700 dark:text-accent-400 mt-1">' + available + " ejercicios ›</span>";
                    btn.addEventListener("click", () => { tacticsView = { level: "difficulty", groupId: group.id, themeKey: theme.key, themeName: theme.name }; renderTacticsView(); });
                    list.appendChild(btn);
                });
                body.appendChild(list);
                return;
            }

            if (tacticsView.level === "difficulty") {
                const title = document.createElement("p");
                title.className = "font-semibold text-brand-800 dark:text-white text-sm mt-2 mb-2";
                title.textContent = tacticsView.themeName;
                body.appendChild(title);
                const list = document.createElement("div");
                list.className = "space-y-1.5";
                const tandas = tacticsThemeBuckets(tacticsView.themeKey);
                tandas.forEach((ids, i) => {
                    const ratings = ids.map(tacticsRating).filter((r) => r !== null);
                    const rango = ratings.length ? "ELO " + Math.min.apply(null, ratings) + "–" + Math.max.apply(null, ratings) : "Sin ELO";
                    const btn = document.createElement("button");
                    btn.type = "button";
                    btn.className = "w-full text-left text-sm font-semibold px-3 py-2.5 rounded-lg bg-brand-50 hover:bg-brand-100 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-800 dark:text-white flex items-center justify-between gap-2 transition-colors";
                    btn.innerHTML = "<span>" + (tandas.length === 1 && !ratings.length ? "📋 Todos" : TACTICS_DIFF_LABELS[i]) + "</span><span class=\"text-brand-450 dark:text-brand-350 font-normal shrink-0\">" + rango + " · " + ids.length + " ›</span>";
                    btn.addEventListener("click", () => { tacticsView = Object.assign({}, tacticsView, { level: "exercises", diffIndex: i }); renderTacticsView(); });
                    list.appendChild(btn);
                });
                body.appendChild(list);
                return;
            }

            if (tacticsView.level === "exercises") {
                const ids = tacticsThemeBuckets(tacticsView.themeKey)[tacticsView.diffIndex] || [];
                // Cuántos son y el interruptor para verlos todos de una: el rótulo de
                // cada fila ("3. ELO 1397") no dice nada de la posición, así que elegir
                // cuál dar es mirarlas.
                const barra = document.createElement("div");
                barra.className = "flex items-center justify-between gap-2 mt-2";
                const cuenta = document.createElement("p");
                cuenta.className = "text-xs text-brand-450 dark:text-brand-350 min-w-0 truncate";
                cuenta.textContent = ids.length + (ids.length === 1 ? " ejercicio" : " ejercicios");
                barra.append(cuenta, vistaPreviaTactica.control());
                // La ronda rápida (js/clase-ronda.js): 5 de estos al azar, uno tras otro.
                const rondaBtn = document.createElement("button");
                rondaBtn.type = "button";
                rondaBtn.className = "mt-2 w-full text-xs font-semibold px-3 py-2 rounded-lg bg-accent-500 hover:bg-accent-600 text-brand-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                rondaBtn.textContent = "⚡ Ronda rápida con " + Math.min(RondaRapida.TAMANO, ids.length) + " de estos, al azar";
                rondaBtn.addEventListener("click", () => empezarRonda(RondaRapida.elegir(ids, RondaRapida.TAMANO)
                    .map((id) => ({ fen: tacticsData.puzzles[id].fen, solucion: tacticsData.puzzles[id].solution, rating: tacticsData.puzzles[id].rating }))));
                body.appendChild(barra);
                let rondaFila = null;
                if (ids.length) {
                    // El tiempo por posición, al lado del botón que la arranca.
                    const fila = document.createElement("div");
                    fila.className = "flex items-center gap-2 mt-2";
                    const etiqueta = document.createElement("label");
                    etiqueta.className = "text-xs text-brand-500 dark:text-brand-300 shrink-0";
                    etiqueta.htmlFor = "ronda-segundos";
                    etiqueta.textContent = "Tiempo por posición";
                    const sel = document.createElement("select");
                    sel.id = "ronda-segundos";
                    sel.className = "text-xs bg-white dark:bg-brand-800 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-1.5 text-brand-700 dark:text-brand-200 focus:outline-none focus:ring-2 focus:ring-accent-500";
                    [[20, "20 segundos"], [30, "30 segundos"], [45, "45 segundos"], [60, "1 minuto"]].forEach(([v, t]) => {
                        const o = document.createElement("option");
                        o.value = String(v);
                        o.textContent = t;
                        if (v === 30) o.selected = true;
                        sel.appendChild(o);
                    });
                    fila.append(etiqueta, sel);
                    rondaFila = fila;
                }
                const list = document.createElement("ul");
                list.className = "space-y-2 mt-2 max-h-96 overflow-y-auto pr-1";
                ids.forEach((id, i) => {
                    const ex = tacticsData.puzzles[id];
                    const li = document.createElement("li");
                    li.className = "bg-brand-50 dark:bg-brand-800 rounded-lg p-2.5";
                    // El rótulo ARRIBA y los botones DEBAJO, como en el panel de Archivos y
                    // en el del plan de clase. Estaban en una misma fila (justify-between,
                    // con el grupo de botones en shrink-0), y en esta columna de 320px los
                    // tres botones no caben: con shrink-0 el grupo crece hasta su
                    // ancho de contenido en vez de envolverse —el flex-wrap no llega a
                    // aplicarse nunca—, así que el último quedaba cortado contra el borde del
                    // panel y "ELO 1397" se partía en tres renglones para hacerle sitio. No
                    // daba ningún error: la lista se pinta entera y no se puede apretar el
                    // botón que se salió.
                    const label = document.createElement("p");
                    label.className = "text-sm font-semibold text-brand-700 dark:text-brand-200";
                    label.textContent = (i + 1) + ". " + (ex.mate ? "Mate en " + Math.ceil(ex.solution.length / 2) : typeof ex.rating === "number" ? "ELO " + ex.rating : "Sin ELO");
                    li.appendChild(label);
                    const actions = document.createElement("div");
                    actions.className = "flex items-center flex-wrap gap-1.5 mt-2";
                    const previewBtn = document.createElement("button");
                    previewBtn.type = "button";
                    previewBtn.className = "text-xs font-semibold px-2 py-1 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-700 dark:hover:bg-brand-600 text-brand-700 dark:text-brand-200 transition-colors";
                    previewBtn.textContent = "👁 Vista previa";
                    // "Al tablero" transmite SOLO la posición, sin abrir ninguna pregunta: es para
                    // explicar el ejercicio en el tablero de todos, que no es lo mismo que
                    // ponérselo a resolver. Con un solo botón había que preguntar para poder
                    // enseñarlo, y entonces el alumno ya está contestando mientras se explica.
                    const sendBtn = document.createElement("button");
                    sendBtn.type = "button";
                    sendBtn.className = "text-xs font-semibold px-2 py-1 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-700 dark:hover:bg-brand-600 text-brand-700 dark:text-brand-200 transition-colors";
                    sendBtn.textContent = "📥 Al tablero";
                    sendBtn.title = "Poner esta posición en el tablero de la clase, sin preguntar nada";
                    const askBtn = document.createElement("button");
                    askBtn.type = "button";
                    askBtn.className = "text-xs font-semibold px-2 py-1 rounded-lg bg-accent-500 hover:bg-accent-600 text-brand-900 transition-colors";
                    askBtn.textContent = "❓ Preguntar";
                    const calentarBtn = document.createElement("button");
                    calentarBtn.type = "button";
                    calentarBtn.className = sendBtn.className;
                    calentarBtn.textContent = "🔥 Calentamiento";
                    calentarBtn.title = "Que cada alumno lo resuelva en su propio tablero, sin que cuente como pregunta";
                    calentarBtn.addEventListener("click", () => mandarCalentamiento(ex.fen, ex.solution, ex.mate ? "mate en " + Math.ceil(ex.solution.length / 2) : null));
                    actions.append(previewBtn, sendBtn, askBtn, calentarBtn);
                    li.appendChild(actions);
                    const previewWrap = document.createElement("div");
                    previewWrap.className = "hidden mt-2";
                    li.appendChild(previewWrap);
                    // Igual que en Archivos: destaparla y dibujarla lo lleva el lote, así
                    // esta fila hace lo mismo con su botón que cuando se destapan todas.
                    vistaPreviaTactica.registrar(previewWrap, previewBtn, () => {
                        renderTacticsPreviewBoard(previewWrap, ex.fen);
                    });
                    sendBtn.addEventListener("click", async () => {
                        const ok = await aplicarPosicionEnClase(ex.fen, "Posición del ejercicio enviada: ya la ven todos los alumnos.");
                        if (ok) { sendBtn.textContent = "✅ Enviada"; setTimeout(() => { sendBtn.textContent = "📥 Al tablero"; }, 2000); }
                    });
                    askBtn.addEventListener("click", () => askTacticsExercise(ex));
                    list.appendChild(li);
                });
                body.appendChild(list);
                // La ronda va DEBAJO de la lista: arriba corría la galería ~80px hacia
                // abajo, y en pantalla entraba un solo tablero (verificar-sesion-curso.js).
                if (rondaFila) body.append(rondaFila, rondaBtn);
                return;
            }
        }

        // Mini-tablero de solo lectura para la vista previa. Lo dibuja el MISMO diagrama de
        // ejemplo que usan los artículos (js/article-example-board.js): acá estaba copiado, y
        // la copia ya se había separado del original por donde se separan siempre — dibujaba
        // las piezas con el font-size fijo de 24px del CSS, pensado para un tablero grande,
        // dentro de casillas de 22px, así que la pieza se salía de su casilla y el tablero
        // "no se veía bien"; y no entendía el juego de piezas ilustrado, así que a quien lo
        // tuviera elegido le salían aquí las de texto. El original mide la casilla ya
        // renderizada y ajusta la pieza a ella, de modo que se ve igual a cualquier ancho.
        function renderTacticsPreviewBoard(container, fen) {
            container.innerHTML = "";
            let previewGame;
            try { previewGame = new Chess(fen); } catch (e) { previewGame = null; }
            if (!previewGame || !window.ExampleBoard) { container.textContent = "No se pudo mostrar la posición."; return; }
            const boardEl = document.createElement("div");
            boardEl.className = "example-board max-w-[260px]";
            container.appendChild(boardEl);
            window.ExampleBoard.render(boardEl, previewGame);
            // De quién es la jugada: sin esto hay que deducirlo de la posición, y el ejercicio
            // no se entiende hasta que ya se mandó a la clase.
            const turno = document.createElement("p");
            turno.className = "text-xs text-brand-450 dark:text-brand-350 mt-2 max-w-[260px] text-center";
            turno.textContent = previewGame.turn() === "w" ? "Juegan blancas" : "Juegan negras";
            container.appendChild(turno);
        }

        // Transmite la posición del ejercicio elegido a toda la clase y la pregunta de
        // inmediato — mismo mecanismo que ask-question-btn de más arriba (misma tabla
        // game_state, misma tabla questions), solo que la posición viene de la base de
        // Táctica en vez del tablero armado a mano. El número de jugadas esperadas del
        // alumno se calcula de la propia solución del ejercicio (cuenta solo las jugadas
        // que le tocan a quien mueve, no las respuestas intercaladas del rival).
        async function askTacticsExercise(ex) {
            const fen = ex.fen;
            const expectedPlies = Math.max(1, Math.min(6, Math.ceil((ex.solution || [""]).length / 2)));
            if (!(await aplicarPosicionEnClase(fen))) return;
            document.getElementById("question-plies-input").value = expectedPlies;
            const { data, error } = await crearPregunta(fen, expectedPlies, null, false, { dificultad: ex.rating });
            if (error) { console.error(error); setStatus("No se pudo crear la pregunta: " + error.message); return; }
            activateTeacherTab("preguntar");
            setStatus("Ejercicio de táctica enviado a la clase como pregunta.");
            computeEngineAnswer(data.id, fen, expectedPlies); // en segundo plano, no bloquea la pregunta
        }

        // ---------- Tipos de entrenamiento (cascada tipo → nivel → ejercicio) ----------
        // Los mismos veinte de entreno/tipos.html, con las mismas posiciones
        // (entreno/data/tipos.json) y el mismo catálogo (js/tipos-catalogo.js): el
        // profesor los jala a la clase sin salir de la sesión. Toda posición entra por
        // aplicarPosicionEnClase(), como Táctica y Archivos. Lo que es la RESPUESTA
        // (la opción buena del Detective, la amenaza, qué candidatas pierden, el número
        // del motor) va en «🔎 Respuesta», que se abre solo en esta pantalla: la clase
        // no ve nada de este panel. Ver «Habilidades (los Tipos de entrenamiento)» en
        // docs/decisiones/clase-en-vivo.md.
        let tiposData = null;
        let tiposLoadPromise = null;
        let tiposView = { tipo: null, nivel: null };
        const vistaPreviaTipos = crearVistaPreviaLote("sesion_vista_previa_tipos_v1");
        let fotoTimer = null;
        let tiposMaestroCargado = false;
        // La posición de un ejercicio: la suya, o la primera de su tramo (maestro).
        const tiposFen = (item) => item.fen || (item.posiciones && item.posiciones[0].fen);

        function ensureTiposLoaded() {
            if (tiposData || tiposLoadPromise) return tiposLoadPromise;
            tiposLoadPromise = fetch("entreno/data/tipos.json")
                .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
                .then((data) => { tiposData = data; renderTiposView(); })
                .catch((e) => {
                    console.error(e);
                    tiposLoadPromise = null;
                    document.getElementById("tipos-body").innerHTML =
                        '<p class="text-sm text-red-500 dark:text-red-400">No se pudieron cargar los entrenamientos. Recarga la página e inténtalo de nuevo.</p>';
                });
            return tiposLoadPromise;
        }

        const TIPOS_BTN = "text-xs font-semibold px-2 py-1 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-700 dark:hover:bg-brand-600 text-brand-700 dark:text-brand-200 transition-colors";
        const TIPOS_BTN_ACCION = "text-xs font-semibold px-2 py-1 rounded-lg bg-accent-500 hover:bg-accent-600 text-brand-900 transition-colors";
        function tiposBoton(texto, cls, fn, titulo) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = cls || TIPOS_BTN;
            b.textContent = texto;
            if (titulo) b.title = titulo;
            b.addEventListener("click", fn);
            return b;
        }
        function tiposLista(items) {
            const ul = document.createElement("ul");
            ul.className = "list-disc pl-5 space-y-1";
            items.forEach((t) => { const li = document.createElement("li"); li.textContent = t; ul.appendChild(li); });
            return ul;
        }

        /* El rótulo de cada fila: algo que distinga una de otra sin destaparla. */
        function tiposRotulo(tipo, item, i) {
            const R = window.TiposReglas;
            const n = (i + 1) + ". ";
            if (tipo === "detective") return n + "Juegan " + (item.fen.split(" ")[1] === "w" ? "blancas" : "negras") + ", en jaque";
            if (tipo === "amenaza") return n + (item.mate ? "Amenaza mate en " + item.mate : "ELO " + item.rating);
            if (tipo === "diferencias") return n + "Golpe " + item.golpeEs + " · ELO " + item.rating;
            if (tipo === "descarte") return n + item.candidatas.length + " candidatas: " + item.candidatas.map((c) => c.sanEs).join(", ");
            if (tipo === "balanza") return n + "Material " + (item.material === 0 ? "igual" : (item.material > 0 ? "+" : "−") + Math.abs(item.material));
            if (tipo === "fotografia") return n + item.piezas + " piezas";
            if (tipo === "con-lo-justo") return n + "Mate en " + item.minimo + " (mínimo exacto)";
            // los tipos 8 a 14 traen su rótulo escrito (sin delatar la respuesta)
            return n + (item.resumen || "");
        }

        /* La respuesta, solo para el profesor. */
        function tiposRespuesta(tipo, item) {
            const R = window.TiposReglas;
            const caja = document.createElement("div");
            caja.className = "text-xs text-brand-700 dark:text-brand-200 bg-white dark:bg-brand-900 rounded-lg p-2 mt-2 space-y-1";
            const p = (t) => { const x = document.createElement("p"); x.textContent = t; caja.appendChild(x); };
            if (tipo === "detective") {
                const turno = item.fen.split(" ")[1];
                p("¿Cuál fue la última jugada de las " + (turno === "w" ? "negras" : "blancas") + "? Opciones:");
                caja.appendChild(tiposLista(item.opciones.map((op) => (R.claveRetro(op) === item.correcta ? "✓ " : "✗ ") + R.etiquetaRetro(op)
                    + (R.claveRetro(op) === item.correcta ? " — la de la partida (" + item.jugada + ")" : " — " + R.explicacionRetro(op.motivo, turno)))));
            } else if (tipo === "amenaza") {
                p("La amenaza: " + item.amenazaEs + (item.mate ? " (mate en " + item.mate + ")" : "") + ". " + (item.motivo || ""));
                if (item.linea) p("La línea: " + item.linea + ".");
                p("Con «Preguntar», el tablero queda con el turno del rival: cada alumno mueve por él.");
            } else if (tipo === "descarte") {
                const yo = item.fen.split(" ")[1];
                caja.appendChild(tiposLista(item.candidatas.map((c) => c.sanEs + ": " + (c.pierde
                    ? "PIERDE" + (c.mateEn ? " (recibe mate en " + c.mateEn + ")" : " (" + R.numeroBalanza(c.eval / 100 * (yo === "w" ? 1 : -1)) + ")") + (c.refuta ? " — " + c.refuta : "")
                    : "aguanta (" + R.numeroBalanza(c.eval / 100 * (yo === "w" ? 1 : -1)) + ")"))));
            } else if (tipo === "diferencias") {
                const q = (v, m) => m ? (m > 0 ? "mate en " + m : "recibe mate en " + (-m)) : R.numeroBalanza(v / 100);
                p("La diferencia: " + item.texto + " (casillas " + item.cambio.casillas.join(" y ") + ").");
                const bando = item.fen.split(" ")[1] === "w" ? "blancas" : "negras";
                p("En A, " + item.golpeEs + " queda " + q(item.evalA, item.mateA) + " para las " + bando + "; en B, " + item.golpeEs.replace(/[+#]$/, "") + " queda " + q(item.evalB, item.mateB) + ": " + item.lineaB + ".");
                if (item.salvan) p("La refutación en B: " + item.salvan.map(R.sanEs).join(" o ") + ".");
            } else if (tipo === "balanza") {
                p("El motor: " + (item.mate ? "mate en " + Math.abs(item.mate) + " para las " + (item.mate > 0 ? "blancas" : "negras") : R.numeroBalanza(item.eval) + " — " + R.veredictoBalanza(item.eval)) + ".");
                p("Material: " + (item.material === 0 ? "igual" : (item.material > 0 ? "+" + item.material + " blancas" : "+" + (-item.material) + " negras")) + ".");
                if (item.linea) p("Lo que ve el motor: " + item.linea + ".");
            } else if (tipo === "fotografia") {
                if (item.preguntas) caja.appendChild(tiposLista(item.preguntas.map((q) => q.texto + " → " + q.correcta)));
                else p("Pídeles que la reconstruyan en papel o que la dicten pieza por pieza.");
            } else if (tipo === "con-lo-justo") {
                p("Se gana en " + item.minimo + " jugadas contra la mejor defensa (cálculo exacto). Con «Practicar», el motor defiende el rey en el navegador de cada alumno.");
            } else if (Array.isArray(item.respuesta)) {
                // los tipos 8 a 14 traen su respuesta escrita por el generador
                item.respuesta.forEach(p);
            }
            return caja;
        }

        /* Fotografía en la clase: se ve unos segundos y las piezas desaparecen de
           todos los tableros (la misma columna pieces_hidden del botón 🙈 Ocultar). */
        async function tiposFotografia(item, segundos, btn) {
            if (fotoTimer) { clearTimeout(fotoTimer); fotoTimer = null; }
            if (!(await aplicarPosicionEnClase(item.fen))) return;
            lastPiecesHidden = false;
            updateHideBoardBtn();
            await sb.from("game_state").update({ pieces_hidden: false }).eq("id", myGameStateId);
            /* Quien no ve la pantalla no tiene cómo «mirar» la foto: se le dicta
               la posición entera antes de que se oculte, y cuántos segundos hay.
               Va por el canal de la presencia (como «bajar la mano») y no por
               game_state: es un aviso de ese momento, no algo que haya que
               guardar, y la fila no dice que esta posición sea una Fotografía. */
            if (presenceChannel && presenceChannel.send) {
                presenceChannel.send({ type: "broadcast", event: "fotografia", payload: { fen: item.fen, segundos } });
            }
            // Y en la presencia, para quien entra o recarga en estos segundos.
            fotoEnCurso = { fen: item.fen, segundos, hasta: new Date(Date.now() + segundos * 1000).toISOString() };
            anunciarPresencia();
            setStatus("📸 La clase ve la posición: " + segundos + " segundos.");
            btn.textContent = "⏳ " + segundos + " s…";
            fotoTimer = setTimeout(async () => {
                fotoTimer = null;
                fotoEnCurso = null;
                anunciarPresencia();
                lastPiecesHidden = true;
                updateHideBoardBtn();
                const { error } = await sb.from("game_state").update({ pieces_hidden: true }).eq("id", myGameStateId);
                if (error) { console.error(error); setStatus("No se pudieron ocultar las piezas: " + error.message); return; }
                btn.textContent = "📸 Mostrar " + segundos + " s y ocultar";
                setStatus("📸 Piezas ocultas: que la reconstruyan. «👁️ Mostrar» las vuelve a poner.");
            }, segundos * 1000);
        }

        // La dificultad de un ejercicio de Habilidades: su rating o, si no tiene, la de su nivel.
        const tiposDificultad = (item) => (item && item.rating) || (item && item.nivel ? 600 + 400 * item.nivel : null);
        async function tiposPreguntar(fen, aviso, dificultad) {
            if (!(await aplicarPosicionEnClase(fen))) return;
            document.getElementById("question-plies-input").value = 1;
            const { data, error } = await crearPregunta(fen, 1, null, false, { dificultad });
            if (error) { console.error(error); setStatus("No se pudo crear la pregunta: " + error.message); return; }
            activateTeacherTab("preguntar");
            setStatus(aviso);
            computeEngineAnswer(data.id, fen, 1);
        }

        async function tiposPracticar(fen) {
            if (!(await aplicarPosicionEnClase(fen))) return;
            if (typeof PracticeEngine !== "undefined") PracticeEngine.preload();
            // Nivel máximo: el rey solo tiene que defenderse lo mejor posible.
            const { error } = await crearPractica(fen, "max");
            if (error) { console.error(error); setStatus("No se pudo iniciar la práctica: " + error.message); return; }
            activateTeacherTab("practicar");
            setStatus("Con lo justo: cada alumno juega el final contra el motor. Que den mate.");
        }

        function renderTiposView() {
            const body = document.getElementById("tipos-body");
            const C = window.TiposCatalogo;
            if (!tiposData || !C) { body.innerHTML = '<p class="text-sm text-brand-450 dark:text-brand-350">Cargando…</p>'; return; }
            body.innerHTML = "";
            vistaPreviaTipos.reiniciar();
            const lista = document.createElement("div");
            lista.className = "space-y-1.5";

            if (!tiposView.tipo) {
                C.TIPOS.forEach((t) => {
                    const btn = document.createElement("button");
                    btn.type = "button";
                    btn.className = "w-full text-left text-sm px-3 py-2.5 rounded-lg bg-brand-50 hover:bg-brand-100 dark:bg-brand-800 dark:hover:bg-brand-700 transition-colors";
                    const t1 = document.createElement("span"); t1.className = "font-semibold text-brand-800 dark:text-white";
                    const ico = document.createElement("span"); ico.setAttribute("aria-hidden", "true"); ico.textContent = t.emoji + " ";
                    t1.append(ico, t.nombre);
                    const t2 = document.createElement("span"); t2.className = "block text-xs text-brand-450 dark:text-brand-350 mt-0.5"; t2.textContent = t.pregunta;
                    btn.append(t1, t2);
                    btn.addEventListener("click", () => { tiposView = { tipo: t.id, nivel: null }; renderTiposView(); });
                    lista.appendChild(btn);
                });
                body.appendChild(lista);
                return;
            }
            const t = C.tipo(tiposView.tipo);
            if (!tiposView.nivel) {
                body.appendChild(tacticsBackBtn("‹ Habilidades", () => { tiposView = { tipo: null, nivel: null }; renderTiposView(); }));
                const tit = document.createElement("p");
                tit.className = "font-semibold text-brand-800 dark:text-white text-sm mt-2";
                tit.textContent = t.nombre;
                const clase = document.createElement("p");
                clase.className = "text-xs text-brand-450 dark:text-brand-350 mb-2";
                clase.textContent = t.clase;
                body.append(tit, clase);
                // Tus propios errores no tiene banco: cada alumno tiene los
                // suyos (salen de sus partidas), así que aquí no hay lista.
                if (t.propio) {
                    const abrir = document.createElement("a");
                    abrir.href = "entreno/tipos.html#" + t.id;
                    abrir.target = "_blank";
                    abrir.rel = "noopener";
                    abrir.className = "inline-block mt-1 text-xs font-semibold text-accent-700 dark:text-accent-400 underline";
                    abrir.textContent = "Abrir la ficha de «" + t.nombre + "» (otra pestaña)";
                    body.appendChild(abrir);
                    return;
                }
                t.niveles.forEach((n) => {
                    const cuantos = (tiposData[t.id] || []).filter((x) => x.nivel === n.n).length;
                    if (!cuantos) return;
                    const btn = document.createElement("button");
                    btn.type = "button";
                    btn.className = "w-full text-left text-sm px-3 py-2.5 rounded-lg bg-brand-50 hover:bg-brand-100 dark:bg-brand-800 dark:hover:bg-brand-700 transition-colors";
                    const a = document.createElement("span"); a.className = "font-semibold text-brand-800 dark:text-white"; a.textContent = "Nivel " + n.n + " — " + n.titulo;
                    const b = document.createElement("span"); b.className = "block text-xs text-brand-450 dark:text-brand-350 mt-0.5"; b.textContent = n.desc + " · " + cuantos + " ›";
                    btn.append(a, b);
                    btn.addEventListener("click", () => { tiposView = { tipo: t.id, nivel: n.n }; renderTiposView(); });
                    lista.appendChild(btn);
                });
                body.appendChild(lista);
                return;
            }
            const nivel = C.nivel(t.id, tiposView.nivel);
            body.appendChild(tacticsBackBtn("‹ " + t.nombre, () => { tiposView = { tipo: t.id, nivel: null }; renderTiposView(); }));
            /* Las partidas del maestro están detrás del candado de los cursos:
               el banco público solo trae el índice, y el resto se le pide al
               servidor con la sesión del profesor. */
            if (t.id === "maestro" && !tiposMaestroCargado) {
                const aviso = document.createElement("p");
                aviso.className = "text-sm text-brand-450 dark:text-brand-350 mt-2";
                aviso.textContent = "Cargando las partidas…";
                body.appendChild(aviso);
                fetch("cursos/protegido/data/tipos-maestro.json", { credentials: "same-origin" })
                    .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
                    .then((d) => { tiposData.maestro = d.maestro; tiposMaestroCargado = true; renderTiposView(); })
                    .catch((e) => { console.error(e); aviso.textContent = "No se pudieron cargar las partidas del curso «Partidas modelo» (hace falta el acceso vigente)."; });
                return;
            }
            const items = (tiposData[t.id] || []).filter((x) => x.nivel === nivel.n);
            const barra = document.createElement("div");
            barra.className = "flex items-center justify-between gap-2 mt-2";
            const cuenta = document.createElement("p");
            cuenta.className = "text-xs text-brand-450 dark:text-brand-350 min-w-0 truncate";
            cuenta.textContent = items.length + " ejercicios";
            barra.append(cuenta, vistaPreviaTipos.control());
            body.appendChild(barra);
            /* «Que lo practiquen solos»: a cada alumno se le abre este nivel de
               entreno/tipos.html en la ventana de la clase, cada uno lo resuelve
               en su tablero y el profe ve cuántos acierta (js/clase-entrenamientos.js).
               Va en todos los tipos: la mayoría no tiene «Preguntar» porque se
               contesta con algo que el tablero de la clase no sabe pedir (una
               opción, una cifra, casillas, piezas para armar). */
            const desde = (item) => t.id + "/" + nivel.n + "/" + item.id;
            /* La lista del nivel con la dificultad de cada uno ("tipo:id" →
               puntos Elo, la misma de «Preguntar»): va a la base con el pedido,
               y de ahí salen los puntos de cada ejercicio que resuelvan. */
            const puntuables = { titulo: t.nombre + ", nivel " + nivel.n,
                ejercicios: Object.fromEntries(items.map((x) => [C.clave(t.id, x.id), tiposDificultad(x) || 1200])) };
            if (items.length) {
                const solos = document.createElement("div");
                solos.className = "mt-2 rounded-lg border border-accent-500 bg-accent-50 dark:bg-brand-800 p-2.5";
                const sp = document.createElement("p");
                sp.className = "text-xs text-brand-800 dark:text-white";
                sp.textContent = "Que lo practiquen solos: a cada alumno se le abren los " + items.length + " ejercicios de este nivel en una ventana encima de la clase, y aquí ves cuántos acierta cada uno. Cada uno resuelto suma puntos de la clase: más a la primera, menos con cada intento.";
                const solosBtn = tiposBoton("🪟 Que lo practiquen solos", TIPOS_BTN_ACCION, () => pedirQueLoAbran("tipos", desde(items[0]), puntuables), "Cada alumno resuelve el nivel en su tablero; tú ves sus aciertos");
                solosBtn.classList.add("mt-1.5");
                solosBtn.dataset.practicarSolos = "1";
                solos.append(sp, solosBtn);
                body.appendChild(solos);
            }
            const ul = document.createElement("ul");
            ul.className = "space-y-2 mt-2 max-h-96 overflow-y-auto pr-1";
            items.forEach((item, i) => {
                const li = document.createElement("li");
                li.className = "bg-brand-50 dark:bg-brand-800 rounded-lg p-2.5";
                li.dataset.tipoItem = item.id;
                const label = document.createElement("p");
                label.className = "text-sm font-semibold text-brand-700 dark:text-brand-200";
                label.textContent = tiposRotulo(t.id, item, i);
                li.appendChild(label);
                const acciones = document.createElement("div");
                acciones.className = "flex items-center flex-wrap gap-1.5 mt-2";
                const previewBtn = tiposBoton("👁 Vista previa", TIPOS_BTN, () => {});
                acciones.appendChild(previewBtn);
                if (t.id === "fotografia") {
                    const seg = nivel.segundos || 8;
                    const fb = tiposBoton("📸 Mostrar " + seg + " s y ocultar", TIPOS_BTN_ACCION, () => tiposFotografia(item, seg, fb), "La clase ve la posición y después las piezas desaparecen de todos los tableros");
                    acciones.appendChild(fb);
                } else {
                    // Siete diferencias tiene dos posiciones: A (el golpe gana) y
                    // B (casi igual, y ya no). Cada una con su botón.
                    if (t.id === "diferencias") {
                        const envioA = tiposBoton("📥 A al tablero", TIPOS_BTN, async () => {
                            const ok = await aplicarPosicionEnClase(item.fenA, "Posición A: aquí " + item.golpeEs + " gana.");
                            if (ok) { envioA.textContent = "✅ Enviada"; setTimeout(() => { envioA.textContent = "📥 A al tablero"; }, 2000); }
                        }, "La posición donde el golpe gana");
                        acciones.appendChild(envioA);
                    }
                    const rotuloEnvio = t.id === "diferencias" ? "📥 B al tablero" : "📥 Al tablero";
                    // Amenaza: al tablero va la posición del alumno (le toca a él).
                    const envio = tiposBoton(rotuloEnvio, TIPOS_BTN, async () => {
                        const ok = await aplicarPosicionEnClase(tiposFen(item), "«" + t.nombre + "»: ya la ven todos los alumnos.");
                        if (ok) { envio.textContent = "✅ Enviada"; setTimeout(() => { envio.textContent = rotuloEnvio; }, 2000); }
                    }, "Poner esta posición en el tablero de la clase, sin preguntar nada");
                    acciones.appendChild(envio);
                }
                if (t.id === "amenaza") acciones.appendChild(tiposBoton("❓ Preguntar", TIPOS_BTN_ACCION, () => tiposPreguntar(item.fenRival, "Pregunta abierta: cada alumno hace la jugada que amenaza el rival.", tiposDificultad(item)), "Abre la pregunta con el turno del rival: la respuesta correcta es su amenaza"));
                if (t.id === "diferencias" && item.salvan) acciones.appendChild(tiposBoton("❓ Preguntar la refutación", TIPOS_BTN_ACCION, () => {
                    const g = new Chess(item.fen);
                    g.move(item.golpe);
                    tiposPreguntar(g.fen(), "Pregunta abierta: en B, tras " + item.golpeEs.replace(/[+#]$/, "") + ", ¿cómo se defiende el rival?", tiposDificultad(item));
                }, "Abre la pregunta con B después del golpe: cada alumno busca la defensa"));
                if (t.id === "descarte") acciones.appendChild(tiposBoton("❓ Preguntar", TIPOS_BTN_ACCION, () => tiposPreguntar(item.fen, "Pregunta abierta: ¿qué jugarías? Después comenten cuáles de las candidatas pierden.", tiposDificultad(item)), "Abre la pregunta «¿qué jugarías?» con esta posición"));
                if (t.id === "peones" && item.nivel === 3) acciones.appendChild(tiposBoton("❓ Preguntar", TIPOS_BTN_ACCION, () => tiposPreguntar(item.fen, "Pregunta abierta: ¿cuál es la única jugada que gana?", tiposDificultad(item)), "Cada alumno busca la única jugada que gana"));
                if (t.id === "peones" && item.nivel === 4) acciones.appendChild(tiposBoton("🎯 Practicar", TIPOS_BTN_ACCION, () => tiposPracticar(item.fen), "Cada alumno lo juega contra el motor hasta coronar"));
                if (t.id === "maestro") acciones.appendChild(tiposBoton("❓ Preguntar", TIPOS_BTN_ACCION, () => tiposPreguntar(tiposFen(item), "Pregunta abierta: ¿qué jugarías aquí? Después miren la jugada del maestro.", tiposDificultad(item)), "Abre la pregunta con la primera posición del tramo"));
                if (t.id === "aguanta") acciones.appendChild(tiposBoton("❓ Preguntar", TIPOS_BTN_ACCION, () => tiposPreguntar(item.fen, "Pregunta abierta: solo una jugada aguanta. ¿Cuál?", tiposDificultad(item)), "Cada alumno busca la única defensa en su tablero"));
                if (t.id === "remata") acciones.appendChild(tiposBoton("🎯 Practicar", TIPOS_BTN_ACCION, () => tiposPracticar(item.fen), "Cada alumno juega la posición contra el motor para rematar la ventaja"));
                if (t.id === "tablas") acciones.appendChild(tiposBoton("🎯 Practicar", TIPOS_BTN_ACCION, () => tiposPracticar(item.fen), "Cada alumno juega la posición contra el motor para salvar las tablas"));
                if (t.id === "con-lo-justo") acciones.appendChild(tiposBoton("🎯 Practicar", TIPOS_BTN_ACCION, () => tiposPracticar(item.fen), "Cada alumno juega el final contra el motor"));
                acciones.appendChild(tiposBoton("🪟 Que la practiquen", TIPOS_BTN, () => pedirQueLoAbran("tipos", desde(item), puntuables), "A cada alumno se le abre este ejercicio en una ventana (y sigue con los del nivel); tú ves sus aciertos"));
                const respBtn = tiposBoton("🔎 Respuesta", TIPOS_BTN, () => {
                    const abierta = !respWrap.classList.contains("hidden");
                    if (!abierta && !respWrap.firstChild) respWrap.appendChild(tiposRespuesta(t.id, item));
                    respWrap.classList.toggle("hidden", abierta);
                    respBtn.setAttribute("aria-expanded", abierta ? "false" : "true");
                    respBtn.textContent = abierta ? "🔎 Respuesta" : "🙈 Ocultar respuesta";
                }, "Solo la ves tú");
                respBtn.setAttribute("aria-expanded", "false");
                acciones.appendChild(respBtn);
                li.appendChild(acciones);
                const previewWrap = document.createElement("div");
                previewWrap.className = "hidden mt-2";
                const respWrap = document.createElement("div");
                respWrap.className = "hidden";
                // La respuesta ARRIBA de la vista previa: la lista tiene su propio
                // scroll, y debajo de un tablero quedaba fuera de la vista.
                li.append(respWrap, previewWrap);
                vistaPreviaTipos.registrar(previewWrap, previewBtn, () => renderTacticsPreviewBoard(previewWrap, tiposFen(item)));
                ul.appendChild(li);
            });
            body.appendChild(ul);
            const abrir = document.createElement("a");
            abrir.href = "entreno/tipos.html#" + t.id;
            abrir.target = "_blank";
            abrir.rel = "noopener";
            abrir.className = "inline-block mt-3 text-xs font-semibold text-accent-700 dark:text-accent-400 underline";
            abrir.textContent = "Abrir la ficha de «" + t.nombre + "» (otra pestaña)";
            body.appendChild(abrir);
        }

        // ---------- Aviso de calificación (sobrevive a que la pregunta ya esté cerrada) ----------
        // El profesor casi siempre califica DESPUÉS de cerrar la pregunta (revisa la lista con
        // calma, con la clase ya siguiendo adelante) — si el aviso solo viviera dentro de
        // question-card, quedaría calificado en silencio: ese overlay ya está oculto para
        // entonces. lastToastKey evita repetir el mismo aviso si llega el mismo evento dos veces.
        let lastToastKey = null;
        function maybeShowGradingToast(answer) {
            if (!answer || answer.is_correct === null || answer.is_correct === undefined) return;
            const key = answer.id + ":" + answer.is_correct;
            if (key === lastToastKey) return;
            lastToastKey = key;
            showAnswerFeedbackToast(answer);
        }

        function showAnswerFeedbackToast(answer) {
            const toast = document.getElementById("answer-feedback-toast");
            const text = document.getElementById("answer-feedback-text");
            const retryBtn = document.getElementById("answer-feedback-retry-btn");
            const stillOpen = !!(currentQuestion && currentQuestion.id === answer.question_id && !currentQuestion.closed_at);
            if (answer.is_correct === true) {
                toast.className = "fixed bottom-4 left-1/2 -translate-x-1/2 z-[70] w-[min(92vw,420px)] rounded-xl shadow-2xl p-4 text-center bg-green-500 text-white";
                text.textContent = "✅ ¡Muy bien! Tu respuesta fue correcta. 🏆 +1 trofeo.";
                retryBtn.classList.add("hidden");
            } else {
                toast.className = "fixed bottom-4 left-1/2 -translate-x-1/2 z-[70] w-[min(92vw,420px)] rounded-xl shadow-2xl p-4 text-center bg-red-500 text-white";
                /* Se pudo contestar pero no era: el aviso EMPIEZA por «Respuesta
                   incorrecta», como en todo el sitio («no es legal» es otra cosa: la
                   jugada que no se puede hacer). */
                text.textContent = "Respuesta incorrecta: no era la que buscaba tu profe." + (stillOpen ? " Vuelve a intentarlo." : "");
                retryBtn.classList.toggle("hidden", !stillOpen);
            }
            toast.classList.remove("hidden");
        }

        function mostrarInsigniaGanada(tipo, motivo) {
            const toast = document.getElementById("answer-feedback-toast");
            toast.className = "fixed bottom-4 left-1/2 -translate-x-1/2 z-[70] w-[min(92vw,420px)] rounded-xl shadow-2xl p-4 text-center bg-accent-500 text-brand-900";
            document.getElementById("answer-feedback-text").textContent = tipo.emoji + " ¡Tu profe te dio la insignia «" + tipo.nombre + "»!"
                + (motivo ? " " + motivo : "");
            document.getElementById("answer-feedback-retry-btn").classList.add("hidden");
            toast.classList.remove("hidden");
        }

        document.getElementById("answer-feedback-dismiss-btn").addEventListener("click", () => {
            document.getElementById("answer-feedback-toast").classList.add("hidden");
        });

        document.getElementById("answer-feedback-retry-btn").addEventListener("click", () => {
            document.getElementById("answer-feedback-toast").classList.add("hidden");
            document.getElementById("question-retry-btn").click(); // mismo flujo que "Cambiar respuesta"
        });

        // ---------- Tarjeta de pregunta del alumno (overlay sobre el tablero) ----------
        function updateAnswerFeedbackUI() {
            if (!myAnswer) return;
            /* En Modo Adaptado las jugadas van en palabras («caballo felix 3») y no
               en la notación inglesa de chess.js («Nf3»), que el lector de pantalla
               deletrea: la confirmación de lo que se mandó tiene que entenderse. */
            const enPalabras = window.ClaseAdaptada && CuadroComandos.activo();
            const movesText = PreguntaClase.esDeOpciones(currentQuestion)
                ? "«" + PreguntaClase.textoDeOpcion(currentQuestion, myAnswer.opcion) + "»"
                : enPalabras
                    ? (myAnswer.moves || []).map(ClaseAdaptada.hablarJugada).join(", ")
                    : jugadasVista(myAnswer.moves);
            let text = "Tu respuesta: " + movesText + " ✓ enviada";
            if (myAnswer.is_correct === true) text = "Tu respuesta: " + movesText + " — ✅ ¡Correcto!";
            else if (myAnswer.is_correct === false) text = "Respuesta incorrecta: " + movesText + " no era la que buscaba tu profe. Revisa de nuevo.";
            document.getElementById("question-status-text").textContent = text;
        }

        // Refleja en pantalla de quién es el turno: mientras responde una pregunta ya
        // enviada (myAnswer truthy) esta función no toca nada, el feedback final manda.
        function updateQuestionCardStatus() {
            if (!currentQuestion || myAnswer) return;
            const remaining = currentQuestion.expected_plies - questionMovesDone;
            const myTurn = questionBoard.game.turn() === questionStudentColor;
            questionBoard.setInteractive(myTurn && !questionEngineBusy);
            document.getElementById("question-undo-btn").classList.toggle("hidden", !(myTurn && questionMovesDone > 0 && !questionEngineBusy));
            const stuck = questionEngineLastFailed && !myTurn && !questionEngineBusy;
            document.getElementById("question-retry-engine-btn").classList.toggle("hidden", !stuck);
            if (questionEngineBusy) {
                document.getElementById("question-status-text").textContent = "El motor está pensando…";
            } else if (stuck) {
                document.getElementById("question-status-text").textContent = "El motor no respondió — toca \"Pedir jugada del motor\" para intentarlo de nuevo.";
            } else if (myTurn) {
                document.getElementById("question-status-text").textContent = remaining > 1
                    ? ("Tu turno — te quedan " + remaining + " jugadas.")
                    : "Tu turno — esta es tu última jugada.";
            }
        }

        // Le pide al motor su respuesta a la jugada del alumno y la aplica (con reintentos,
        // igual que requestEngineReply() en Practicar contra el motor — un solo hiccup
        // transitorio no debería dejar al alumno esperando para siempre). Usa PracticeEngine
        // a máxima fuerza (corre en el navegador de CADA alumno, no en el del profesor) en
        // vez de ClasesEngine, que es solo para el panel de análisis del profesor.
        async function requestQuestionEngineReply() {
            if (questionEngineBusy) return;
            if (!currentQuestion || currentQuestion.closed_at || myAnswer) return;
            if (questionBoard.game.turn() === questionStudentColor) return; // ya le toca al alumno

            questionEngineBusy = true;
            questionEngineLastFailed = false;
            updateQuestionCardStatus();
            /* Mientras el motor piensa el profe puede plantear OTRA pregunta: la
               jugada que vuelva es de la posición vieja, y si resultara legal en
               la nueva movería una pieza que no corresponde. Se ata a la pregunta
               y a la posición con que se pidió. */
            const preguntaPedida = currentQuestion.id;
            let fenPedida = null;
            let uci = null;
            for (let attempt = 0; attempt < 3 && !uci; attempt++) {
                fenPedida = questionBoard.fen();
                uci = typeof PracticeEngine !== "undefined" ? await PracticeEngine.getMove(fenPedida, "max") : null;
                if (!currentQuestion || currentQuestion.closed_at || myAnswer) { questionEngineBusy = false; return; }
                if (currentQuestion.id !== preguntaPedida || questionBoard.fen() !== fenPedida) {
                    questionEngineBusy = false;
                    updateQuestionCardStatus();
                    requestQuestionEngineReply();
                    return;
                }
            }
            questionEngineBusy = false;

            if (uci) {
                const move = questionBoard.game.move({
                    from: uci.slice(0, 2), to: uci.slice(2, 4),
                    promotion: uci.length > 4 ? uci.slice(4, 5) : "q",
                });
                if (move) {
                    questionBoard.render();
                    mandarEnCurso();
                    if (preguntaAcc) {
                        preguntaAcc.actualizar();
                        preguntaAcc.decir("El motor jugó " + ClaseAdaptada.hablarJugada(move.san) + ". Te toca.");
                    }
                }
            } else {
                questionEngineLastFailed = true;
            }
            updateQuestionCardStatus();
        }

        /* Lo que el alumno lleva jugado en la pregunta, antes de mandarla: el
           profe lo ve en vivo en su tablero. En fila, para que una jugada vieja
           no llegue después de una nueva. No es una respuesta: va a
           respuestas_en_curso, no a question_answers (ver la migración
           pregunta_dirigida_y_respuestas_en_curso). */
        let colaEnCurso = Promise.resolve();
        function mandarEnCurso() {
            const q = currentQuestion;
            if (!q || q.closed_at || !questionBoard || PreguntaClase.esDeOpciones(q)) return;
            if (q.para_alumno && q.para_alumno !== profile.id) return;
            const fila = { question_id: q.id, student_id: profile.id, moves: questionBoard.moves(), fen: questionBoard.fen(), updated_at: new Date().toISOString() };
            colaEnCurso = colaEnCurso.then(async () => {
                const { error } = await sb.from("respuestas_en_curso").upsert(fila, { onConflict: "question_id,student_id" });
                // No frena al alumno: si no llega, igual contesta.
                if (error) console.warn("No se pudo mostrarle al profe tu jugada:", error.message);
            });
        }

        async function submitQuestionAnswer() {
            const moves = questionBoard.moves();
            const { error } = await sb.from("question_answers").upsert({
                question_id: currentQuestion.id, student_id: profile.id, moves, resulting_fen: questionBoard.fen(),
            }, { onConflict: "question_id,student_id" });
            if (error) { console.error(error); setStatus("No se pudo enviar tu respuesta: " + error.message); return; }
            myAnswer = { moves, resulting_fen: questionBoard.fen(), is_correct: null };
            questionBoard.setInteractive(false);
            document.getElementById("question-undo-btn").classList.add("hidden");
            document.getElementById("question-retry-engine-btn").classList.add("hidden");
            document.getElementById("question-retry-btn").classList.remove("hidden");
            updateAnswerFeedbackUI();
        }

        // Se llama cada vez que el alumno mueve en el tablero de la pregunta. Si esa era su
        // última jugada permitida, se envía la respuesta de una vez (ya no hace falta un
        // botón "Enviar respuesta" aparte); si no, le toca responder al motor.
        async function onQuestionStudentMove() {
            if (preguntaAcc) preguntaAcc.actualizar();
            questionMovesDone++;
            mandarEnCurso();
            if (questionMovesDone >= currentQuestion.expected_plies) {
                await submitQuestionAnswer();
                return;
            }
            updateQuestionCardStatus();
            await requestQuestionEngineReply();
        }

        async function renderStudentQuestionCard() {
            const card = document.getElementById("question-card");
            const reopenBtn = document.getElementById("question-reopen-btn");
            // Al cerrar la pregunta, el cuadro desaparece por completo (no se queda mostrando
            // "pregunta cerrada").
            pintarPreguntaParaOtro();
            if (!currentQuestion || currentQuestion.closed_at) {
                card.classList.add("hidden");
                reopenBtn.classList.add("hidden");
                questionCardDismissedFor = null;
                return;
            }
            // Una pregunta para otro compañero: no se le abre encima a nadie más.
            if (currentQuestion.para_alumno && currentQuestion.para_alumno !== profile.id) {
                card.classList.add("hidden");
                reopenBtn.classList.add("hidden");
                return;
            }
            document.getElementById("question-para-ti").hidden = !currentQuestion.para_alumno;
            // El alumno cerró este mismo overlay con la ✖: sigue siendo la pregunta vigente
            // (no se cierra del lado del profesor), así que no se le vuelve a imponer encima
            // — solo se le deja el botón flotante para volver cuando quiera.
            if (questionCardDismissedFor === currentQuestion.id) {
                card.classList.add("hidden");
                reopenBtn.classList.remove("hidden");
                return;
            }
            reopenBtn.classList.add("hidden");
            const recienAbierta = card.classList.contains("hidden");
            card.classList.remove("hidden");
            document.getElementById("answer-feedback-toast").classList.add("hidden"); // aviso de una pregunta anterior, si quedó abierto
            document.getElementById("question-prompt-text").textContent = currentQuestion.prompt;
            document.getElementById("question-plies-hint").textContent = currentQuestion.expected_plies > 1
                ? ("Mueve " + currentQuestion.expected_plies + " veces — el motor responde entre cada una de tus jugadas.")
                : "Indica tu mejor jugada.";

            const { data: existing } = await sb.from("question_answers").select("*")
                .eq("question_id", currentQuestion.id).eq("student_id", profile.id).maybeSingle();
            myAnswer = existing || null;

            if (!questionBoard) {
                questionBoard = new ClasesBoard(document.getElementById("question-board"), {
                    interactive: false,
                    allowArrows: false,
                    // Las coordenadas de afuera, igual que en el tablero principal: acá el
                    // alumno está buscando la jugada solo, sin nadie señalándole la casilla.
                    externalCoords: true,
                    onMove: () => onQuestionStudentMove(),
                });
                preguntaAcc = window.ClaseAdaptada ? ClaseAdaptada.montar(document.getElementById("question-cmd"), () => questionBoard, {
                    etiqueta: "Escribe tu jugada, o una pregunta sobre la posición",
                    contestar: contestarOpcionEscrita,
                    porQueNoPuedes: () => myAnswer
                        ? "Ya enviaste tu respuesta. Si quieres cambiarla, escribe «cambiar respuesta»."
                        : (questionEngineBusy ? "El motor está pensando su respuesta: espera un momento." : "Ahora no te toca mover."),
                }) : null;
            }
            // El bando del alumno es el que le toca mover en la posición de la pregunta —
            // el motor siempre juega el otro bando, respondiendo entre jugada y jugada. El
            // tablero se orienta con las piezas del alumno abajo (como en cualquier tablero
            // real) y se avisa con qué color juega, en vez de dejarlo adivinar mirando el FEN.
            questionStudentColor = currentQuestion.fen.split(" ")[1] === "b" ? "b" : "w";
            questionMovesDone = 0;
            questionEngineLastFailed = false;
            questionBoard.setFlipped(questionStudentColor === "b");
            // El círculo de color, fuera del lector: «leer» decía «círculo negro».
            document.getElementById("question-color-hint").replaceChildren("Te toca jugar con ",
                emojiMudo(questionStudentColor === "b" ? "⚫ " : "⚪ "), questionStudentColor === "b" ? "Negras" : "Blancas");
            questionBoard.loadFen(currentQuestion.fen);
            if (preguntaAcc) preguntaAcc.actualizar();
            // El foco va a la pregunta en cuanto aparece: sin eso, quien usa lector de
            // pantalla se queda donde estaba —debajo de un overlay que no ve— y no se
            // entera de que el profesor le preguntó algo.
            /* Con la cuenta ciega el foco va directo al RECUADRO de la pregunta, y la
               pregunta se dice en su aviso: desde el título quedaban dos Tab hasta
               el recuadro (cinco en las de opciones, pasando por los botones), con
               el reloj corriendo. Se dice una vez por pregunta, también si llegó
               una nueva con la tarjeta todavía abierta. */
            const paraQuienNoVe = document.documentElement.classList.contains("modo-ciego") && preguntaAcc;
            if (paraQuienNoVe && preguntaAnunciada !== currentQuestion.id) {
                preguntaAnunciada = currentQuestion.id;
                /* Lo que había a medias en el recuadro de la clase se borra: el foco
                   se va a la pregunta y, al volver, lo siguiente que se escribía se
                   pegaba detrás («e4Cf3») sin que quien no ve supiera que quedaba texto. */
                if (claseAcc && claseAcc.cmd) claseAcc.cmd.limpiar();
                enfocarCuandoSeVea(preguntaAcc.cmd.input);
                preguntaAcc.cmd.limpiar();
                preguntaAcc.decir(preguntaDicha(currentQuestion));
            } else if (recienAbierta && !paraQuienNoVe) enfocarCuandoSeVea(document.getElementById("question-titulo"));

            const retryBtn = document.getElementById("question-retry-btn");
            /* Una de opciones no se contesta moviendo: el tablero es la posición de
               la que se habla (y el termómetro ni eso: no se muestra). Se contesta
               con los botones, y cambiar de opción es tocar otra. */
            const esOp = PreguntaClase.esDeOpciones(currentQuestion);
            const esTermometro = esOp && JSON.stringify(currentQuestion.opciones) === JSON.stringify(PreguntaClase.TERMOMETRO.opciones);
            // Una del cuestionario que no habla de una posición tampoco la muestra (questions.sin_tablero).
            const sinTablero = esTermometro || !!currentQuestion.sin_tablero;
            document.getElementById("question-board-caja").hidden = sinTablero;
            /* El recuadro queda también en las de opciones: ahí se escribe la
               letra, y se le pregunta a la posición de la que se habla. */
            document.getElementById("question-cmd").hidden = false;
            if (preguntaAcc) preguntaAcc.cmd.etiqueta(esOp
                ? "Escribe la letra de tu opción (" + currentQuestion.opciones.map((_, i) => CuadroComandos.letra(i)).join(", ") + ")"
                    + (sinTablero ? "" : ", o una pregunta sobre la posición")
                : "Escribe tu jugada, o una pregunta sobre la posición");
            // El termómetro no trae posición de la que hablar: no se escribe una.
            if (preguntaAcc && sinTablero) preguntaAcc.cmd.posicion("");
            if (esOp) {
                document.getElementById("question-color-hint").textContent = "";
                document.getElementById("question-plies-hint").textContent = esTermometro
                    ? "Contesta con sinceridad: tu profe no le enseña a la clase quién eligió qué."
                    : currentQuestion.bloquea_cambio
                        ? "Elige una opción: no la vas a poder cambiar."
                        : "Elige una opción. Puedes cambiarla mientras la pregunta siga abierta.";
                questionBoard.setInteractive(false);
                retryBtn.classList.add("hidden");
                document.getElementById("question-undo-btn").classList.add("hidden");
                document.getElementById("question-retry-engine-btn").classList.add("hidden");
                pintarOpcionesAlumno();
                if (myAnswer) updateAnswerFeedbackUI();
                else document.getElementById("question-status-text").textContent = "Todavía no contestaste.";
                pintarTiempoDeLaPregunta();
                await pintarResultadosAlumno();
                return;
            }
            document.getElementById("question-opciones").hidden = true;
            if (myAnswer) {
                questionBoard.setInteractive(false);
                retryBtn.classList.remove("hidden");
                document.getElementById("question-undo-btn").classList.add("hidden");
                document.getElementById("question-retry-engine-btn").classList.add("hidden");
                updateAnswerFeedbackUI();
            } else {
                retryBtn.classList.add("hidden");
                questionBoard.setInteractive(true);
                updateQuestionCardStatus();
            }
            pintarTiempoDeLaPregunta();
            await pintarResultadosAlumno();
        }

        // Deshace la última jugada del alumno: como el motor ya respondió entre medio, hay
        // que deshacer también esa respuesta del motor para volver al turno del alumno.
        document.getElementById("question-undo-btn").addEventListener("click", () => {
            if (!questionBoard || questionEngineBusy) return;
            questionBoard.undo(); // la respuesta del motor
            const undoneStudentMove = questionBoard.undo(); // la jugada propia anterior
            if (undoneStudentMove) questionMovesDone = Math.max(0, questionMovesDone - 1);
            questionEngineLastFailed = false;
            mandarEnCurso();
            updateQuestionCardStatus();
        });

        document.getElementById("question-retry-engine-btn").addEventListener("click", () => {
            requestQuestionEngineReply();
        });

        document.getElementById("question-retry-btn").addEventListener("click", () => {
            if (!currentQuestion || currentQuestion.closed_at) return;
            questionBoard.loadFen(currentQuestion.fen);
            if (preguntaAcc) preguntaAcc.actualizar();
            questionMovesDone = 0;
            questionEngineLastFailed = false;
            myAnswer = null;
            questionBoard.setInteractive(true);
            document.getElementById("question-retry-btn").classList.add("hidden");
            mandarEnCurso();
            updateQuestionCardStatus();
        });

        document.getElementById("question-close-btn").addEventListener("click", () => {
            if (!currentQuestion) return;
            questionCardDismissedFor = currentQuestion.id;
            renderStudentQuestionCard();
        });
        document.getElementById("question-reopen-btn").addEventListener("click", () => {
            questionCardDismissedFor = null;
            renderStudentQuestionCard();
        });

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
            let fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
            if (document.getElementById("partidas-desde-tablero").checked) {
                fen = board.fen();
                const motivo = motivoPosicionInvalida(fen);
                if (motivo) { msg.textContent = motivo; return; }
                if (new Chess(fen).game_over()) { msg.textContent = "En la posición del tablero la partida ya terminó: no hay nada que jugar."; return; }
            }
            const { parejas, sobra } = PartidasClase.emparejar(ids);
            const btn = document.getElementById("emparejar-btn");
            btn.disabled = true;
            const filas = parejas.map((p) => ({
                variant: "estandar", white_id: p.blancas, black_id: p.negras, created_by: session.user.id, fen,
                initial_seconds: ritmo.inicial, increment_seconds: ritmo.incremento,
                white_time_left: ritmo.inicial, black_time_left: ritmo.inicial,
            }));
            const { error } = await sb.from("game_rooms").insert(filas);
            btn.disabled = false;
            if (error) { console.error(error); msg.textContent = "No se pudieron armar las partidas: " + error.message; return; }
            const nombre = (id) => (onlineStudents.get(id) || {}).full_name || (onlineStudents.get(id) || {}).email || "Alumno";
            msg.textContent = (parejas.length === 1 ? "Se armó 1 partida" : "Se armaron " + parejas.length + " partidas")
                + " (" + ritmo.texto + "). A cada uno le llega el aviso para entrar."
                + (sobra ? " " + nombre(sobra) + " quedó sin pareja: puede jugar contra el motor o contigo." : "");
            cargarPartidasDeLaClase();
        }

        async function cargarPartidasDeLaClase() {
            const lista = document.getElementById("partidas-lista");
            if (!lista) return;
            if (!currentOpenSessionId) { lista.innerHTML = ""; return; }
            const { data, error } = await sb.from("game_rooms")
                .select("id, white_id, black_id, status, result, moves, fen")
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
                t.textContent = nombre(r.white_id) + " (blancas) – " + nombre(r.black_id) + " (negras) · " + PartidasClase.estado(r, nombre);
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
        setInterval(tickRelojPractica, 250);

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
        const formTodos = document.getElementById("practica-todos");
        if (formTodos) formTodos.addEventListener("submit", mandarPistaATodos);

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

        document.getElementById("practica-pedir-ayuda").addEventListener("click", async () => {
            if (!myPracticeGame) return;
            const pide = !!myPracticeGame.pide_ayuda_at;
            await savePracticeGameRow({ pide_ayuda_at: pide ? null : new Date().toISOString() });
            pintarPedidoAlumno();
        });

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
        const formContestar = document.getElementById("practica-contestar");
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

        // ---------- La clase todavía no empezó ----------
        // Lo que devolvió mis_clases(): un renglón por profesor, con si tiene
        // clase abierta ahora. Se guarda porque lo usan las dos pantallas —la
        // de espera y el selector de arriba— y pedirlo dos veces sería la misma
        // consulta para el mismo dato.
        let clasesDelAlumno = [];

        function mostrarSinClase() {
            const mia = clasesDelAlumno.find((c) => c.profesor_id === boardOwnerId);
            const nombre = (mia && mia.profesor) || "Tu profe";
            // Con varios profesores, que OTRO tenga clase abierta es el dato que
            // hace falta: si no, el alumno se queda esperando a quien hoy no va a
            // abrir mientras su otra clase ya empezó, y eso no se adivina.
            const otra = clasesDelAlumno.find((c) => c.clase_abierta && c.profesor_id !== boardOwnerId);
            /* Abierta, pero no está en la lista de ESTA clase (es la de otro
               grupo): se le dice eso y no «todavía no ha abierto», que lo
               dejaría esperando a una clase que no es la suya. */
            const sinMi = !!(mia && mia.abierta_sin_mi);
            document.getElementById("sin-clase-texto").textContent = otra
                ? nombre + (sinMi ? " tiene una clase en curso, pero no estás en su lista; " : " todavía no ha abierto la clase, pero ")
                    + otra.profesor + " sí tiene una en curso ahora mismo para ti."
                : sinMi
                ? nombre + " tiene una clase en curso ahora, pero no estás en la lista de esta clase."
                    + " Si te toca estar, pídele que te agregue: vas a entrar directo en cuanto lo haga."
                : nombre + " todavía no ha abierto la clase. Cuando la abra vas a entrar directo al tablero.";
            // El selector es el mismo de arriba y solo aparece con dos o más
            // profesores; acá es además la forma de pasarse a la clase que sí
            // está abierta.
            ClaseElegida.montarSelector(document.getElementById("sin-clase-selector"), clasesDelAlumno, boardOwnerId);
            document.getElementById("loading").classList.add("hidden");
            document.getElementById("sin-clase").classList.remove("hidden");
        }

        /* Un canal por profesor, no solo por el que está mirando: la clase la
           puede abrir cualquiera de ellos, y con un canal filtrado por
           boardOwnerId el alumno se quedaría en esta pantalla hasta que
           recargara — sin que nada fallara. */
        function esperarLaClase() {
            const ids = [...new Set(clasesDelAlumno.map((c) => c.profesor_id).filter(Boolean))];
            /* Que se abra una clase de su profe ya no quiere decir que sea para
               él: cada clase tiene su lista. Se vuelve a preguntar (mis_clases()
               dice si le toca) y solo se entra si está en ella. Recargar y no
               montar acá es la misma decisión que cambiar de clase — todo
               cuelga de boardOwnerId y montarlo a mano dejaría la mitad sin
               suscribir. */
            const repreguntar = async () => {
                const { clases } = await ClaseElegida.resolver();
                if (clases && clases.length) clasesDelAlumno = clases;
                const mia = clasesDelAlumno.find((c) => c.profesor_id === boardOwnerId);
                if (mia && mia.clase_abierta) { window.location.reload(); return; }
                mostrarSinClase();
            };
            ids.forEach((id) => {
                sb.channel("clase-abre:" + id)
                    .on("postgres_changes", { event: "*", schema: "public", table: "class_sessions", filter: "created_by=eq." + id }, repreguntar)
                    .subscribe();
            });
            // Y si el profe lo agrega a la lista con la clase en curso.
            sb.channel("clase-asignado:" + profile.id)
                .on("postgres_changes", { event: "INSERT", schema: "public", table: "clase_asignados", filter: "student_id=eq." + profile.id }, repreguntar)
                .subscribe();
        }

        // ---------- Arranque ----------
        /* Antes de montar nada: ¿ese profesor tiene la clase abierta y quien
           mira lo supervisa? Las dos cosas las contesta la RLS —class_sessions
           le entrega a quien supervisa las clases de su gente, y el tablero
           solo con la clase abierta—; acá se dice en palabras en vez de pintar
           un tablero vacío. Devuelve false si no hay nada que mirar. */
        async function prepararObservador() {
            const [perfilRes, claseRes, salasRes] = await Promise.all([
                sb.from("profiles").select("full_name, email").eq("id", boardOwnerId).maybeSingle(),
                sb.from("class_sessions").select("id").eq("created_by", boardOwnerId).is("ended_at", null).limit(1),
                sb.from("profesor_videollamada").select("grupo, enlace").eq("profesor_id", boardOwnerId),
            ]);
            const p = perfilRes && perfilRes.data;
            nombreObservado = (p && (p.full_name || p.email)) || "este profesor";
            const abierta = claseRes && claseRes.data && claseRes.data.length;
            if (!abierta) {
                document.querySelector("#sin-clase h1").textContent = "No hay clase en este momento";
                document.getElementById("sin-clase-texto").textContent = p
                    ? nombreObservado + " no tiene la clase abierta ahora. Cuando la abra, vas a poder mirarla desde " + observaDesde.pantalla + "."
                    : "Esa persona no está a tu cargo, o no tiene la clase abierta ahora.";
                const volver = document.querySelector("#sin-clase a[href]");
                volver.href = observaDesde.volver;
                volver.textContent = "← Volver a " + observaDesde.pantalla;
                document.querySelector("#sin-clase p.text-sm").hidden = true;
                document.getElementById("loading").classList.add("hidden");
                document.getElementById("sin-clase").classList.remove("hidden");
                return false;
            }
            const volverPanel = document.querySelector("#observador-panel a[href]");
            volverPanel.href = observaDesde.volver;
            volverPanel.textContent = "← Volver a " + observaDesde.pantalla;
            document.getElementById("observador-texto").textContent =
                "Clase de " + nombreObservado + ". Solo miras: no mueves el tablero, no contestas y no cuentas como alumno. "
                + nombreObservado + " ve que estás mirando. Si la clase practica contra el motor, abajo del tablero "
                + "ves la partida de cada alumno y puedes ayudar a uno con flechas y una pista, sin jugar por él.";
            // Las salas de videollamada de su clase, si tiene (la RLS solo las
            // entrega con la clase abierta).
            const caja = document.getElementById("observador-llamadas");
            ((salasRes && salasRes.data) || [])
                .filter((x) => window.Videollamada ? Videollamada.esSeguro(x.enlace) : /^https:\/\//.test(x.enlace || ""))
                .forEach((x) => {
                    const a = document.createElement("a");
                    a.href = x.enlace;
                    a.target = "_blank";
                    a.rel = "noopener noreferrer";
                    a.className = "inline-block bg-accent-500 hover:bg-accent-600 text-brand-900 font-semibold px-4 py-2 rounded-lg text-sm text-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                    a.textContent = "📹 Entrar a la videollamada" + (x.grupo ? " (" + x.grupo + ")" : "");
                    caja.appendChild(a);
                });
            pintarObservadores([]);
            return true;
        }

        /* En el celular, lo del profe va antes que el chat: sus herramientas (la
           columna de al lado) quedaban debajo del chat, a 1500 px del tablero. En
           la computadora las dos columnas van lado a lado y el chat vuelve a su
           lugar. Ver «La clase en el celular del profe». */
        function acomodarChatDelProfe() {
            const chat = document.getElementById("chat-caja");
            const aside = document.querySelector(".proyector-contenido > aside");
            if (!chat || !aside) return;
            const marca = document.createComment("acá va el chat en la computadora");
            chat.before(marca);
            const angosta = matchMedia("(max-width: 1023px)");
            const poner = () => { if (angosta.matches) aside.after(chat); else marca.after(chat); };
            poner();
            angosta.addEventListener("change", poner);
        }

        async function init() {
            const { data } = await sb.auth.getSession();
            session = data.session;
            if (!session) { window.location.href = "login.html"; return; }
            // La hora de la base, para las cuentas regresivas (preguntas con tiempo, calentamiento).
            if (window.RelojServidor) RelojServidor.iniciar(sb);

            const { data: profileData, error: profileError } = window.MiPerfil ? await window.MiPerfil.obtener(session.user.id)
                : await sb.from("profiles").select("*").eq("id", session.user.id).single();
            if (profileError || !profileData) { setStatus("No se pudo cargar tu perfil."); return; }
            profile = profileData;
            isTeacher = profile.role === "profesor" || profile.is_admin === true;
            const observar = new URLSearchParams(location.search).get("observar");
            let claseDeAlumno = null;
            if (isTeacher && !profile.is_admin && !observar && new URLSearchParams(location.search).get("como_alumno") === "1") {
                const r = await ClaseElegida.resolver();
                if (r.elegida) claseDeAlumno = r;
            }
            if (observar && observar !== profile.id && (profile.es_supervisor || profile.is_admin || profile.es_coordinador)) {
                esObservador = true;
                observaDesde = profile.is_admin ? OBSERVA_DESDE.administracion
                    : profile.es_supervisor ? OBSERVA_DESDE.supervision : OBSERVA_DESDE.coordinacion;
                isTeacher = false;
                boardOwnerId = observar;
                if (!(await prepararObservador())) return;
            } else if (claseDeAlumno) {
                isTeacher = false;
                comoAlumnoDeOtro = true;
                boardOwnerId = claseDeAlumno.elegida;
                clasesDelAlumno = claseDeAlumno.clases;
            } else if (isTeacher) {
                boardOwnerId = profile.id;
                modoProyector = new URLSearchParams(location.search).get("proyector") === "1";
                modoControl = !modoProyector && new URLSearchParams(location.search).get("control") === "1";
                vistaPrevia = !modoProyector && !modoControl && new URLSearchParams(location.search).get("como") === "alumno";
                if (vistaPrevia) { isTeacher = false; prepararVistaPrevia(); }
                document.documentElement.classList.toggle("modo-proyector", modoProyector);
                document.documentElement.classList.toggle("modo-control", modoControl);
            } else {
                // Con más de un profesor, el alumno elige a cuál clase entra.
                const { clases, elegida } = await ClaseElegida.resolver();
                boardOwnerId = elegida;
                clasesDelAlumno = clases;
            }
            if (!boardOwnerId) {
                setStatus("Todavía no tienes un profesor asignado — pídele a la persona administradora que te asigne uno.");
                document.getElementById("loading").classList.add("hidden");
                return;
            }

            /* La sesión en vivo empieza cuando el profesor ABRE la clase.
               Sin clase abierta la RLS no le entrega al alumno ni el tablero ni
               las variantes (ver la migración
               `sesion_en_vivo_solo_con_clase_abierta`), así que seguir adelante
               solo conseguiría pintarle una pantalla vacía: el candado se vería
               como una página rota. Y la clase ya no se abre sola cuando entra
               un alumno — justamente para que «hay clase» signifique algo. */
            if (!isTeacher && !esObservador && !vistaPrevia) {
                const mia = clasesDelAlumno.find((c) => c.profesor_id === boardOwnerId);
                if (!mia || !mia.clase_abierta) { mostrarSinClase(); esperarLaClase(); return; }
                ClaseElegida.montarSelector(document.getElementById("selector-clase-wrap"), clasesDelAlumno, boardOwnerId);
            }

            const badge = document.getElementById("role-badge");
            badge.textContent = esObservador ? observaDesde.insignia : isTeacher ? "Profesor" : vistaPrevia ? "Vista de alumno" : "Alumno";
            badge.classList.add(isTeacher ? "bg-accent-500" : "bg-brand-600", isTeacher ? "text-brand-900" : "text-white");

            if (isTeacher) {
                document.getElementById("teacher-toolbar").classList.remove("hidden");
                document.getElementById("toolbar-tablero").classList.remove("hidden");
                document.getElementById("botones-tablero").classList.replace("hidden", "flex");
                document.getElementById("students-panel").classList.remove("hidden");
                acomodarChatDelProfe();
                document.getElementById("modo-sencillo-fila").classList.remove("hidden");
                document.getElementById("engine-panel").classList.remove("hidden");
                // Solo se monta: la posición le llega por updateEngineEval() en cuanto el
                // tablero existe (acá todavía puede ser null y tumbaría la clase entera).
                if (window.ClaseExplorador && !modoProyector && !modoControl) ClaseExplorador.montar();
                document.getElementById("teacher-tabs-wrap").classList.remove("hidden");
                document.getElementById("clear-chat-btn").classList.remove("hidden");
                if (!modoProyector && !modoControl) {
                    // Proyector, ver como alumno y control remoto: su grupo de la barra del tablero.
                    document.getElementById("botones-ventanas").classList.replace("hidden", "flex");
                }
                document.getElementById("chat-student-picker").classList.remove("hidden");
                let savedTab = TEACHER_TABS[0];
                try { savedTab = localStorage.getItem(TEACHER_TAB_KEY) || savedTab; } catch (e) {}
                activateTeacherTab(savedTab);
                if (window.ClaseBuscar && !modoProyector && !modoControl) {
                    ClaseBuscar.montar({ activarPestana: (btn) => btn.click() });
                }
                await arrancarModoSencillo();
                cargarPlanesEnClase();
                setupTeacherLessonTools();
                setupArchivosTools();
                setupPresentacionTools();
                // El enlace para invitados sin cuenta es de quien da la clase:
                // quien administra no da clase, y el proyector y el control remoto
                // son otra ventana de la misma clase.
                if (profile.role === "profesor" && !modoProyector && !modoControl) ClaseInvitados.montar(sb, profile.id);
            } else if (esObservador) {
                document.getElementById("observador-panel").classList.remove("hidden");
            } else {
                document.getElementById("student-panel").classList.remove("hidden");
                document.getElementById("raise-hand-btn").classList.remove("hidden");
                cargarMisTrofeos();
            }
            /* Al profesor no se le pone nada de entrada: la franja de la clase (abierta o
               no, con su botón) ya dice lo que pasa, y dos franjas apiladas empujaban el
               tablero hacia abajo. La de estado queda vacía —y sin alto, ver
               css/styles.css— hasta que haya algo que avisarle. */
            setStatus(esObservador
                ? "Estás mirando la clase de " + nombreObservado + " en vivo. El tablero se mueve solo con cada jugada."
                : isTeacher
                ? ""
                : "Bienvenido a la clase. Verás el tablero moverse en vivo mientras el profesor juega.");

            initBoardForRole();
            await loadGameState();
            subscribeRealtime();
            subscribePresence();
            await checkOpenClassSession();
            if (meSacaron) return;
            subscribeClassSessions();
            conectarControlesDeClase();
            // Desde el panel («Iniciar clase»): llega con el selector ya abierto.
            if (isTeacher && !currentOpenSessionId && new URLSearchParams(location.search).get("abrir") === "1") abrirClaseSiHaceFalta(true);
            /* La llamada de voz, en la misma página que el tablero: el profe que da
               la clase y sus alumnos. Ni quien observa (mira, no habla), ni la vista
               previa, ni el proyector o el control remoto (otra ventana de la misma
               clase). La mano es la de la clase. */
            if (window.ClaseLlamada && !esObservador && !vistaPrevia && !modoProyector && !modoControl
                && (!isTeacher || profile.role === "profesor")) {
                llamada = ClaseLlamada.montar({
                    sb, profesorId: boardOwnerId, esProfe: isTeacher, miNombre: profile.full_name || "", yo: profile.id,
                    nombreDe: (id) => (onlineStudents.has(id) ? nombreDeConectado(id) : ""),
                    // Los grupos se arman con los alumnos que están en la clase (los sacados no están en la lista).
                    alumnosDeLaClase: () => [...onlineStudents.keys()],
                    /* Una reacción del alumno. Un «Sí» o «No» con la pregunta del profe
                       abierta es además su respuesta. Devuelve "respuesta" o "reaccion". */
                    reaccionar: async (tipo) => {
                        const at = new Date().toISOString();
                        reaccionPresencia = { tipo, at };
                        const contesta = (tipo === "si" || tipo === "no") && preguntaDelProfe;
                        if (contesta) respuestaPresencia = { p: preguntaDelProfe.at, v: tipo };
                        await anunciarPresencia();
                        return contesta ? "respuesta" : "reaccion";
                    },
                    // El profe abre o cierra la pregunta de sí o no. Al cerrar devuelve el conteo final.
                    preguntarSiNo: async (abrir) => {
                        const final = !abrir && preguntaPresencia ? conteoDeLaPregunta() : null;
                        preguntaPresencia = abrir ? { at: new Date().toISOString() } : null;
                        await anunciarPresencia();
                        return final;
                    },
                    // «Marcar este momento»: la hora la pone la base (marcar_momento_de_clase).
                    marcarMomento: async () => {
                        if (!currentOpenSessionId) return "La clase no está abierta: no hay momento que marcar.";
                        const { error } = await sb.rpc("marcar_momento_de_clase", { p_clase: currentOpenSessionId });
                        if (error) { console.error(error); return error.code === "23514" ? error.message : "No se pudo marcar este momento."; }
                        return "";
                    },
                    // «Avisarle» a un alumno que está en la clase y no en la llamada.
                    llamarALaLlamada: async (id) => {
                        llamarA = { id, at: new Date().toISOString() };
                        await anunciarPresencia();
                    },
                    siguienteMano: async () => {
                        if (!currentOpenSessionId) return { error: "Abre la clase primero: cada turno queda en su registro." };
                        const nombre = await siguienteMano();
                        return { nombre, finRonda: rondaDeVozTermino, enRonda: Boolean(rondaDeVoz), lugar: rondaDeVoz ? rondaDeVoz.i + 1 : 0, total: rondaDeVoz ? rondaDeVoz.ids.length : 0 };
                    },
                    // La ronda: empezarla (devuelve a quién le tocó y cuántos son) o terminarla.
                    ronda: async (empezar) => (empezar ? empezarRondaDeVoz() : (await terminarRondaDeVoz(), {})),
                    // Hablarle en privado a un alumno (null: volver a hablarle a todos). Va por la presencia.
                    privado: async (id) => {
                        privadoPresencia = id ? { id, at: new Date().toISOString() } : null;
                        await anunciarPresencia();
                    },
                    /* Una jugada (o lo que sea) dicha por voz: entra al cuadro de comandos
                       de la clase como si se hubiera escrito. Sin cuadro (sin Modo
                       Adaptado), se dice cómo encenderlo. */
                    jugarTexto: (texto) => {
                        const input = document.querySelector("#clase-cmd form input");
                        if (!input || !input.form) return "Para jugar por voz, enciende el Modo Adaptado: ahí está el cuadro donde se escriben las jugadas.";
                        input.value = texto;
                        input.form.requestSubmit();
                        return "";
                    },
                    // El tiempo de cada turno, en milisegundos (0: sin límite). Vale para los turnos que se den desde ahora.
                    tiempoDeTurno: (ms) => { tiempoDeTurnoMs = Math.max(0, Number(ms) || 0); },
                    // Saltar de la llamada al tablero: la casilla que tiene el foco del tablero.
                    enfocarTablero: () => {
                        const c = document.querySelector('#tablero-y-planilla [tabindex="0"]');
                        if (!c) return false;
                        c.focus();
                        return true;
                    },
                    grupos: async (valor) => {
                        const { error } = await sb.from("game_state").update({ llamada_grupos: valor }).eq("id", myGameStateId);
                        if (error) { console.error(error); return "No se pudo: " + error.message; }
                        llamadaGrupos = valor;
                        return "";
                    },
                    alternarMano: async () => { await setHandRaised(!handRaised); return handRaised; },
                    /* El profe abre la llamada (en ESTA clase) o la termina para todos.
                       Solo él puede escribirla: protect_game_state_teacher_columns. */
                    abrir: async (abrirla) => {
                        if (abrirla && !currentOpenSessionId) return "Abre la clase primero: la llamada es de la clase.";
                        const valor = abrirla ? currentOpenSessionId : null;
                        // Una llamada nueva (o terminada) vuelve al turno: nunca arranca con todos hablando ni bloqueada.
                        // Y se graba sola al abrirla (el profe la puede pausar); terminada, ya no.
                        // Y sin grupos: una llamada nueva arranca con toda la clase junta.
                        const { error } = await sb.from("game_state").update({ llamada_sesion: valor, llamada_modo: "turno", llamada_grabando: Boolean(abrirla), llamada_grupos: null }).eq("id", myGameStateId);
                        if (error) { console.error(error); return "No se pudo: " + error.message; }
                        llamadaSesion = valor;
                        llamadaModo = "turno";
                        llamadaGrupos = null;
                        llamadaGrabando = Boolean(abrirla);
                        return "";
                    },
                    // Grabar o pausar: lo ven todos («Se está grabando la clase»).
                    grabar: async (encender) => {
                        const { error } = await sb.from("game_state").update({ llamada_grabando: Boolean(encender) }).eq("id", myGameStateId);
                        if (error) { console.error(error); return "No se pudo: " + error.message; }
                        llamadaGrabando = Boolean(encender);
                        return "";
                    },
                    claseActual: () => currentOpenSessionId,
                    // La posición que está viendo la clase (la jugada que el profe muestra, o la última).
                    posicion: () => { try { return (board.viewGame || board.game).fen(); } catch (e) { return null; } },
                    tema: temaDeLaClase,
                    /* Los segundos que habló cada alumno (los cuenta clase-llamada.js).
                       true si quedaron guardados o no tiene sentido reintentar (la
                       clase ya no es suya o se cerró hace rato). */
                    sumarHablado: async (clase, tanda) => {
                        if (!clase) return true;
                        const { error } = await sb.rpc("sumar_segundos_hablados", { p_clase: clase, p_segundos: tanda });
                        if (error) console.error(error);
                        return !error || error.code === "42501";
                    },
                    hablaronAntes: async (clase) => {
                        const { data, error } = await sb.from("llamada_participacion").select("persona_id, segundos").eq("class_session_id", clase).range(0, 999);
                        if (error) { console.error(error); return null; }
                        return new Map((data || []).map((f) => [f.persona_id, f.segundos || 0]));
                    },
                    /* Cuáles de estos alumnos tienen el permiso de su familia para grabar
                       su voz (permisos_grabar_voz; la RLS le deja ver el de SUS alumnos).
                       null si no se pudo saber: entonces no se marca a nadie. */
                    permisosDeVoz: async (ids) => {
                        if (!ids.length) return new Set();
                        const { data, error } = await sb.from("permisos_grabar_voz").select("persona_id").in("persona_id", ids);
                        if (error) { console.error(error); return null; }
                        return new Set((data || []).map((f) => f.persona_id));
                    },
                    /* Una parte de la grabación: al almacenamiento privado y su fila
                       (guardar_parte_grabacion comprueba que la clase sea suya). La
                       clase viaja con la parte: la última se sube al cerrar, cuando
                       currentOpenSessionId ya está vacío. */
                    subirParte: async (blob, segundos, tipo, clase, marcas) => {
                        if (!clase) return "Sin clase para la grabación.";
                        const ext = /mp4/.test(tipo) ? "m4a" : /ogg/.test(tipo) ? "ogg" : "webm";
                        const ruta = profile.id + "/" + clase + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + ext;
                        const { error: errSubir } = await sb.storage.from("clase-grabaciones").upload(ruta, blob, { contentType: tipo });
                        if (errSubir) { console.error(errSubir); return "No se pudo guardar una parte de la grabación."; }
                        const { error: errFila } = await sb.rpc("guardar_parte_grabacion", { p_clase: clase, p_ruta: ruta, p_segundos: Math.round(segundos), p_bytes: blob.size, p_marcas: marcas && marcas.length ? marcas : null });
                        if (errFila) { console.error(errFila); return "No se pudo guardar una parte de la grabación."; }
                        return "";
                    },
                    // Quién puede hablar: con turno, todos o nadie (solo el profe).
                    modo: async (modo) => {
                        const { error } = await sb.from("game_state").update({ llamada_modo: modo }).eq("id", myGameStateId);
                        if (error) { console.error(error); return "No se pudo: " + error.message; }
                        llamadaModo = modo;
                        return "";
                    },
                    // Lo que se le dice al alumno cuando la caja se esconde (su región viva se va con ella).
                    anunciarFuera: (texto) => {
                        const r = document.getElementById("clase-voz");
                        if (r) { r.textContent = ""; setTimeout(() => { r.textContent = texto; }, 60); }
                    },
                });
                llamada.estado(llamadaAbierta(), llamadaModo, llamadaGrabando, llamadaGrupos);
            }
            await loadVariantTree();
            subscribeVariants();
            /* Quien observa ve el tablero, las variantes y quién está
               conectado; las preguntas, la práctica y el chat son entre el
               profesor y cada alumno. */
            if (esObservador) {
                // La práctica sí: mirar la partida de un alumno y ayudarlo (ver
                // «El profe mira la partida de un alumno y lo ayuda»). La RLS se
                // la entrega solo con la clase abierta.
                await loadCurrentPractice();
                subscribePractice();
                document.getElementById("loading").classList.add("hidden");
                document.getElementById("app").classList.remove("hidden");
                return;
            }
            if (isTeacher) { montarControlesDePreguntas(); montarControlesDePractica(); abrirCuestionarioPedido(); }
            await loadCurrentQuestion();
            subscribeQuestions();
            await loadCurrentPractice();
            subscribePractice();
            if (isTeacher) { await loadChatStudents(); } else { await loadChatMessages(); }
            subscribeChat();
            if (meSacaron) return;
            // Las bromas entre compañeros: apagadas hasta que el profe las
            // encienda (js/clase-bromas.js; lo que se ve, js/bromas.js).
            if (window.ClaseBromas && !modoProyector && !modoControl && !vistaPrevia) {
                ClaseBromas.montar({ sb, profe: boardOwnerId, yo: profile.id,
                    esProfe: isTeacher && profile.role === "profesor", esAlumno: !isTeacher });
            }
            // Los stickers del profe: el botón, en «Alumnos conectados».
            if (window.ClaseStickers && isTeacher && profile.role === "profesor" && !modoProyector && !modoControl && !vistaPrevia) {
                ClaseStickers.montarProfe({
                    contenedor: document.getElementById("students-panel"),
                    conectados: () => [...onlineStudents.keys()].map((id) => ({ id, nombre: nombreDeConectado(id) })),
                    mandar: guardarSticker,
                    profe: profeDeLosStickers(),
                });
            }

            // La cámara del profe: su tablero de verdad juega en el de la clase
            // (js/clase-camara.js), por la misma puerta que el clic.
            if (window.ClaseCamara && isTeacher && !modoProyector && !modoControl && !vistaPrevia) {
                ClaseCamara.montar({ sb, tablero: () => board, boton: document.getElementById("toggle-camara-btn") });
            }

            document.getElementById("loading").classList.add("hidden");
            document.getElementById("app").classList.remove("hidden");
        }

        document.getElementById("logout-btn").addEventListener("click", async () => {
            if (presenceChannel) await presenceChannel.untrack();
            await stopPresenceLog();
            await sb.auth.signOut();
            window.location.href = "index.html";
        });

        // Salir por las migas o por el logo cierra antes la asistencia del
        // alumno, para que el registro diga a qué hora se fue de verdad.
        document.querySelectorAll("#migas a, #marca-enlace").forEach((enlace) => {
            enlace.addEventListener("click", async (e) => {
                if (!presenceLogId) return; // nada que cerrar (profesor, o todavía sin clase abierta)
                e.preventDefault();
                await stopPresenceLog();
                window.location.href = enlace.href;
            });
        });

        document.getElementById("reset-board-btn").addEventListener("click", async () => {
            board.reset();
            board.viewLive(); // la clase vuelve a la partida (vista null): el profe también
            board.setMarks([], []);
            comentariosClase = {};
            await pushBoardState({ comentarios: {} });
            await clearVariantTree();
            cerrarLeccionLocal(); // reiniciar el tablero también suelta el curso que estaba abierto en el panel del profesor
            updateTurnIndicator();
            renderMoveList();
            if (isTeacher) updateEngineEval();
        });

        document.getElementById("clear-marks-btn").addEventListener("click", () => board.clearMarks());

        // Modal de cambio de contraseña
        const pwModal = document.getElementById("pw-modal");
        document.getElementById("change-pw-btn").addEventListener("click", () => pwModal.classList.remove("hidden"));
        document.getElementById("pw-cancel-btn").addEventListener("click", () => pwModal.classList.add("hidden"));
        document.getElementById("pw-save-btn").addEventListener("click", async () => {
            const pwMsg = document.getElementById("pw-msg");
            const newPassword = document.getElementById("new-password").value;
            if (newPassword.length < 8) {
                pwMsg.textContent = "La contraseña debe tener al menos 8 caracteres.";
                pwMsg.className = "text-xs text-red-600 dark:text-red-400 mb-3";
                return;
            }
            const { error } = await sb.auth.updateUser({ password: newPassword, data: { contrasena_provisional: false } });
            if (error) {
                pwMsg.textContent = error.message;
                pwMsg.className = "text-xs text-red-600 dark:text-red-400 mb-3";
                return;
            }
            pwMsg.textContent = "Contraseña actualizada.";
            pwMsg.className = "text-xs text-green-600 dark:text-green-400 mb-3";
            setTimeout(() => { pwModal.classList.add("hidden"); document.getElementById("new-password").value = ""; }, 1200);
        });

        init();
    
/*! rev bfb5bbb0d2d82f9f */
