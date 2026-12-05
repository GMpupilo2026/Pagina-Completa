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
   en docs/decisiones/sitio-e-infraestructura.md.

   Después se partió por herramienta (ver «sesion.js en partes» en
   docs/decisiones/clase-en-vivo.md): el tablero, los turnos, el proyector, las
   preguntas, los ejercicios y la práctica viven en js/clase-*.js, que
   sesion.html carga ANTES que este archivo y que solo declaran. Acá queda el
   estado compartido, la presencia, el plan, el chat, abrir y cerrar la clase
   y el arranque. Donde estaba el código de una herramienta queda una línea
   «→ js/clase-….js» y, si ahí se enganchaban botones, la llamada a su
   conectar…(), en el mismo lugar: el orden en que corre todo es el de antes. */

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
        // → js/clase-tablero.js: el tablero de la clase
        conectarHistorialYComentarios();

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
        // Igual que leccionesDe() de js/curso-academia.js: el repaso de un nivel
        // (.cp-repaso) va fuera de las lecciones y no es una.
        function detallesDeLeccion(root) {
            return Array.from(root.querySelectorAll("details")).filter((d) =>
                !(d.parentElement && d.parentElement.closest("details")) && !d.closest(".cp-repaso") &&
                d.querySelector(":scope > summary")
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

        /* Poner una posición nueva reemplaza la partida que había: sus jugadas no
           pueden seguir desde una posición que no salió de ellas. Antes se perdían
           sin aviso —el profe aplicaba una posición del editor y la partida de 60
           jugadas que estaba repasando desaparecía—, y guardarLaClaseAlCerrar()
           solo guarda la ÚLTIMA partida de la clase. Así que la que se reemplaza se
           archiva en «Partidas guardadas», como ya hace «Jugar desde aquí» con la
           línea que corta.
           Mientras se edita, el tablero ya no es la partida (es lo que se está
           armando): por eso js/clase-tablero.js saca la foto al ENTRAR al editor
           (partidaAntesDeEditar) y se usa esa. */
        let partidaAntesDeEditar = null;
        function fotoDeLaPartida() {
            return {
                inicio: board.startFen || null,
                jugadas: board.moves(),
                fen: board.fen(),
                variantes: variantNodes.slice(),
                comentarios: Object.assign({}, comentariosClase),
                firma: firmaDeLaClase(),
            };
        }
        // Devuelve cuántas jugadas archivó (0 si no había nada que guardar) o null si falló.
        async function archivarPartidaReemplazada(foto) {
            // Ya guardada tal cual con «💾 Guardar PGN»: no se duplica.
            if (!foto || !foto.jugadas.length || foto.firma === firmaGuardada) return 0;
            const { error } = await sb.from("saved_games").insert({
                datos: datosDeLaClase(foto.jugadas, false, foto),
                pgn: pgnDeLaClase(foto.jugadas, false, foto),
                fen_final: foto.fen,
                move_count: foto.jugadas.length,
                title: "Partida anterior (reemplazada por otra posición)",
                created_by: session.user.id,
            });
            if (error) { console.error("No se pudo archivar la partida reemplazada:", error); return null; }
            return foto.jugadas.length;
        }

        async function aplicarPosicionEnClase(fen, aviso) {
            const motivo = motivoPosicionInvalida(fen);
            if (motivo) { setStatus(motivo); return false; }
            const foto = partidaAntesDeEditar || fotoDeLaPartida();
            partidaAntesDeEditar = null;
            const archivadas = isTeacher ? await archivarPartidaReemplazada(foto) : 0;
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
            const nota = archivadas === null
                ? " Ojo: la partida anterior no se pudo guardar."
                : archivadas ? " La partida anterior (" + archivadas + (archivadas === 1 ? " jugada" : " jugadas") + ") quedó en «Partidas guardadas»." : "";
            if (aviso || nota) setStatus(((aviso || "Posición aplicada.") + nota).trim());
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
        //
        // El latido es de UNO POR MINUTO (antes cada 20 s): cada toque es una escritura que
        // Realtime tiene que leer, y era de lo que más se escribía en la base. El PRIMERO
        // sigue llegando a los 20 s, porque minutos_por_tramos() cuenta 20 s para la fila
        // que nunca se tocó: así eso sigue queriendo decir «se fue antes de 20 s». Y al
        // cerrar la pestaña se toca una última vez (pagehide), para no perder ese minuto.
        // Ver «Los latidos de presencia, uno por minuto» en docs/decisiones/clase-en-vivo.md.
        const PRESENCIA_PRIMER_LATIDO_MS = 20000;
        const PRESENCIA_LATIDO_MS = 60000;
        let presenceLogId = null;
        let presenceHeartbeatTimer = null;
        let presenceFirstBeatTimer = null;

        async function startPresenceLog(sessionId) {
            // La vista de alumno del profe no es un alumno: no suma tiempo en clase.
            if (isTeacher || esObservador || vistaPrevia || !sessionId || presenceLogId) return;
            const { data, error } = await sb.from("class_presence_log")
                .insert({ session_id: sessionId, student_id: profile.id })
                .select().single();
            if (error) { console.error(error); return; }
            presenceLogId = data.id;
            if (presenceHeartbeatTimer) clearInterval(presenceHeartbeatTimer);
            if (presenceFirstBeatTimer) clearTimeout(presenceFirstBeatTimer);
            presenceFirstBeatTimer = setTimeout(touchPresenceLog, PRESENCIA_PRIMER_LATIDO_MS);
            presenceHeartbeatTimer = setInterval(touchPresenceLog, PRESENCIA_LATIDO_MS);
        }
        window.addEventListener("pagehide", () => { touchPresenceLog(); });

        async function touchPresenceLog() {
            if (!presenceLogId) return;
            await sb.from("class_presence_log").update({ left_at: new Date().toISOString() }).eq("id", presenceLogId);
        }

        async function stopPresenceLog() {
            if (presenceHeartbeatTimer) { clearInterval(presenceHeartbeatTimer); presenceHeartbeatTimer = null; }
            if (presenceFirstBeatTimer) { clearTimeout(presenceFirstBeatTimer); presenceFirstBeatTimer = null; }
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
        // → js/clase-tablero.js: el tablero de la clase
        conectarBarraYEditorDelTablero();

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
            const grupo = (nombre, lista, textoDe) => {
                if (!lista.length) return;
                const g = document.createElement("optgroup");
                g.label = nombre;
                lista.forEach((pl) => {
                    const o = document.createElement("option");
                    o.value = pl.id;
                    o.textContent = textoDe ? textoDe(pl) : PlanClase.tituloVisible(pl.titulo) + (pl.autor ? " · " + pl.autor : "");
                    g.appendChild(o);
                });
                select.appendChild(g);
            };
            /* Los propios en carpetas, como en planes.html: los sueltos en
               «Tus planes» y cada libro en su grupo, con el tema sin repetir
               el nombre del libro (PlanClase.agrupar). */
            const propios = PlanClase.agrupar(planesDelProfesor.filter((pl) => pl.profesor_id === session.user.id));
            grupo("Tus planes", propios.sueltos);
            propios.carpetas.forEach((c) => {
                const corto = new Map(c.planes.map((x) => [x.plan.id, x.corto]));
                grupo(c.nombre, c.planes.map((x) => x.plan), (pl) => corto.get(pl.id));
            });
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
        // → js/clase-turnos.js: la mano, el elegido, los turnos y la ronda de voz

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
        // → js/clase-tablero.js: el tablero de la clase
        conectarMotor();

        // ---------- Partidas guardadas (PGN) ----------
        /* El PGN de la clase: desde SU posición de arranque, con las variantes y
           los comentarios (ver js/pgn-clase.js). `soloLinea` es para archivar una
           línea que se reemplaza: esa va sola, sin las variantes de la actual. */
        /* La clase en crudo, con la misma forma que recibe PgnClase.armar():
           se guarda al lado del PGN (saved_games.datos) para que «Repasar mis
           clases» la recorra jugada por jugada, con los comentarios y las
           variantes, sin volver a parsear el PGN.
           `foto` (de fotoDeLaPartida) es para archivar la partida que había
           ANTES de que el editor pisara el tablero: sin ella, se lee lo de ahora. */
        function laClaseDe(foto) {
            return foto || { inicio: board.startFen || null, variantes: variantNodes, comentarios: comentariosClase };
        }
        function datosDeLaClase(moves, soloLinea, foto) {
            const c = laClaseDe(foto);
            return {
                inicio: c.inicio || null,
                jugadas: moves.slice(),
                variantes: soloLinea ? [] : c.variantes.map((n) => ({ id: n.id, parent_id: n.parent_id, root_ply: n.root_ply, san: n.san })),
                comentarios: soloLinea ? {} : Object.assign({}, c.comentarios),
            };
        }
        /* Lo que hay en el tablero, para no guardar dos veces la misma clase:
           si el profe ya la guardó con el botón y no cambió nada, al cerrar no
           se vuelve a guardar. */
        let firmaGuardada = null;
        function firmaDeLaClase() {
            return JSON.stringify([board.startFen || null, board.moves(), variantNodes.length, comentariosClase]);
        }

        function pgnDeLaClase(moves, soloLinea, foto) {
            const c = laClaseDe(foto);
            return PgnClase.armar({
                inicio: c.inicio,
                jugadas: moves,
                variantes: soloLinea ? [] : c.variantes,
                comentarios: c.comentarios,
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
        // → js/clase-preguntas.js: las preguntas a la clase
        conectarSalidaYTiempoDePregunta();
        // → js/clase-turnos.js: la mano, el elegido, los turnos y la ronda de voz
        conectarElegidoYPensar();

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
        // → js/clase-proyector.js: el proyector, «Ver como alumno» y el control remoto
        conectarProyectorYControl();
        // → js/clase-turnos.js: la mano, el elegido, los turnos y la ronda de voz
        conectarAvisoDelElegido();
        // → js/clase-preguntas.js: las preguntas a la clase
        conectarBotonesDePregunta();
        // → js/clase-ejercicios.js: Táctica por tema y Habilidades
        const vistaPreviaTipos = crearVistaPreviaLote("sesion_vista_previa_tipos_v1");
        // → js/clase-preguntas.js: las preguntas a la clase
        conectarTarjetaDePregunta();
        // → js/clase-practica.js: la práctica contra el motor y entre alumnos
        conectarNivelesYRelojDePractica();
        const formTodos = document.getElementById("practica-todos");
        conectarPanelDePractica();
        const formContestar = document.getElementById("practica-contestar");
        conectarRespuestaDeAyuda();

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
                // El riel (en prueba, solo las cuentas de vistas_en_prueba con
                // «clase_riel»): js/clase-riel.js. Sin la fila no toca nada.
                if (window.ClaseRiel && !modoProyector && !modoControl) {
                    ClaseRiel.montar({ sb, uid: profile.id, activarPestana: (btn) => btn.click(),
                        apagarModoSencillo: () => aplicarModoSencillo(false) });
                }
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
            // Su partida con un compañero, encima de la clase → js/clase-partidas.js
            if (!isTeacher && !modoProyector && !vistaPrevia) conectarPartidaEnLaClase();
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
