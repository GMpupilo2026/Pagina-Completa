/* El código de crazyhouse.html.

   Vivía escrito dentro de la página, en un <script> de 19 KB. Se mudó acá
   tal cual, sin tocar una línea (herramientas/mudar-script.py): así el
   navegador lo guarda en caché aparte, y es un paso hacia sacar
   'unsafe-inline' de la CSP. Es un script clásico cargado en el mismo lugar
   donde estaba el bloque: corre en el mismo orden y sus let/const de arriba
   siguen siendo globales. Ver «El código de las páginas sale del HTML» en
   docs/decisiones/sitio-e-infraestructura.md. */

        let session = null, profile = null, isTeacher = false, room = null, myColor = null, board = null;
        const ROOM_ID = new URLSearchParams(window.location.search).get("room");
        const playerNames = {}; // id -> nombre para mostrar

        function setStatus(text) {
            document.getElementById("status-banner").textContent = text;
        }

        function showError(text) {
            document.getElementById("loading").classList.add("hidden");
            document.getElementById("error-text").textContent = text;
            document.getElementById("error-state").classList.remove("hidden");
        }

        function nameFor(id) {
            return playerNames[id] || "Alumno";
        }

        // El reloj (si la partida tiene uno) no debe arrancar hasta que blancas Y negras
        // hayan entrado y confirmado que están listas — antes arrancaba desde el momento
        // en que el profesor creaba la partida, corriendo en vacío mientras los alumnos
        // ni siquiera habían abierto la página.
        function bothReady(row) {
            return !!(row.white_ready && row.black_ready);
        }

        function updateStatusText() {
            document.getElementById("top-player").textContent = nameFor(myColor === "b" ? room.white_id : room.black_id) + (myColor === "b" ? " (blancas)" : " (negras)");
            document.getElementById("bottom-player").textContent = myColor
                ? nameFor(profile.id) + (myColor === "w" ? " (blancas) — tú" : " (negras) — tú")
                : nameFor(room.white_id) + " (blancas)";
            if (!myColor) {
                document.getElementById("top-player").textContent = nameFor(room.black_id) + " (negras)";
            }
            document.getElementById("resign-btn").classList.toggle("hidden", !myColor || room.status !== "playing");

            const readyBtn = document.getElementById("ready-btn");
            const myReady = myColor === "w" ? room.white_ready : myColor === "b" ? room.black_ready : true;
            const waitingToStart = room.status === "playing" && !bothReady(room);
            readyBtn.classList.toggle("hidden", !myColor || room.status !== "playing" || myReady);

            let myTurnNow = false;
            if (room.status === "finished") {
                const resultText = room.result === "draw" ? SalaJuego.textoTablas(esTripleRepeticion(room.moves, room.fen) ? "repeticion" : (Repeticion.cincuentaJugadas(room.fen) ? "cincuenta" : null)) : (room.result === "white" ? nameFor(room.white_id) + " ganó con blancas." : nameFor(room.black_id) + " ganó con negras.");
                setStatus("Partida terminada — " + resultText);
            } else if (waitingToStart) {
                if (!myColor) {
                    setStatus("Esperando a que " + nameFor(room.white_id) + " y " + nameFor(room.black_id) + " confirmen que están listos…");
                } else if (myReady) {
                    setStatus("Ya confirmaste que estás listo — esperando a " + nameFor(myColor === "w" ? room.black_id : room.white_id) + "…");
                } else {
                    setStatus("Toca \"Estoy listo\" cuando puedas empezar a jugar" + (room.initial_seconds != null ? " — el reloj arranca cuando ambos estén listos." : "."));
                }
            } else if (!myColor) {
                setStatus("Estás mirando esta partida — solo pueden mover " + nameFor(room.white_id) + " y " + nameFor(room.black_id) + ".");
            } else {
                myTurnNow = board.game.turn() === myColor;
                setStatus(myTurnNow ? "Es tu turno." : "Esperando la jugada de " + nameFor(myColor === "w" ? room.black_id : room.white_id) + "…" + (board.pre ? board.pre.texto() : ""));
            }
            if (window.TurnAlert) TurnAlert.check(myTurnNow);
        }

        document.getElementById("ready-btn").addEventListener("click", async () => {
            if (!myColor || room.status !== "playing") return;
            const { cambio, error } = await SalaJuego.marcarListo(room, ROOM_ID, myColor);
            if (error) { setStatus("No se pudo confirmar: " + error.message); return; }
            room = Object.assign({}, room, cambio);
            board.setInteractive(!!myColor && room.status === "playing" && bothReady(room));
            updateStatusText();
            renderClocks();
        });

        // ---- Reloj (tiempo asignado a cada jugador) ----
        // El servidor no recibe un "tick" cada segundo: solo guarda cuántos segundos
        // le quedaban a cada color la última vez que se "congeló" su reloj (crear la
        // partida o su propia jugada) más desde cuándo corre el reloj de quien tiene
        // el turno ahora (clock_updated_at). El navegador calcula el tiempo restante
        // real restando el tiempo transcurrido desde entonces — así todos los que
        // miran la partida ven el mismo reloj sin sobrecargar la base de datos.
        function formatClock(seconds) { return SalaJuego.formatear(seconds); }

        function liveTimeLeft(color) { return SalaJuego.restante(room, color, SalaJuego.turnoDe(room)); }

        // El reloj y su rótulo dicho son de js/sala-juego.js (una sola copia).
        function renderClocks() {
            SalaJuego.pintarRelojes(room, { miColor: myColor, turno: SalaJuego.turnoDe(room), nombreDe: (c) => nameFor(c === "w" ? room.white_id : room.black_id) });
        }

        // Si a quien le toca mover se le acabó el reloj, declara ganador al rival.
        // El filtro .eq("status", "playing") evita que dos navegadores (por ejemplo
        // ambos jugadores, o un jugador y el profesor mirando) dupliquen el resultado
        // si detectan el mismo cero casi al mismo tiempo.
        function checkFlagFall() { return SalaJuego.revisarBandera(room, ROOM_ID, SalaJuego.turnoDe(room)); }

        setInterval(() => {
            if (!room || !board) return;
            renderClocks();
            checkFlagFall();
        }, 250);

        // Las jugadas se guardan como las da el motor (con letras inglesas) y se
        // muestran en algebraica española: solo la letra de la pieza del
        // principio («N@f3» → «C@f3», «Rxe8» → «Txe8») y la de la coronación.
        const LETRA_ES = { K: "R", Q: "D", R: "T", B: "A", N: "C" };
        const jugadaVista = (san) => String(san == null ? "" : san)
            .replace(/^[KQRBN](?=[a-h1-8x@])/, (l) => LETRA_ES[l]).replace(/=([QRBN])/, (_, l) => "=" + LETRA_ES[l]);
        function renderMoveHistory(moves) {
            const listEl = document.getElementById("moves-list");
            const emptyEl = document.getElementById("moves-empty");
            if (!moves || !moves.length) {
                emptyEl.classList.remove("hidden");
                listEl.classList.add("hidden");
                return;
            }
            emptyEl.classList.add("hidden");
            listEl.classList.remove("hidden");
            listEl.classList.add("flex");
            listEl.innerHTML = "";
            for (let i = 0; i < moves.length; i += 2) {
                const li = document.createElement("li");
                const num = Math.floor(i / 2) + 1;
                li.textContent = num + ". " + jugadaVista(moves[i]) + (moves[i + 1] ? " " + jugadaVista(moves[i + 1]) : "");
                listEl.appendChild(li);
            }
        }

        function showPromotionPicker(from, to, callback) {
            const modal = document.getElementById("promotion-modal");
            const optionsEl = document.getElementById("promotion-options");
            optionsEl.innerHTML = "";
            const pieces = [["q", "♛"], ["r", "♜"], ["b", "♝"], ["n", "♞"]];
            let resolved = false;
            function finish(piece) {
                if (resolved) return;
                resolved = true;
                modal.classList.add("hidden");
                callback(piece);
            }
            pieces.forEach(([type, glyph]) => {
                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = "w-12 h-12 text-3xl rounded-lg border-2 border-brand-200 dark:border-brand-700 hover:border-accent-500 bg-white dark:bg-brand-800 transition-colors";
                btn.textContent = glyph;
                btn.addEventListener("click", () => finish(type));
                optionsEl.appendChild(btn);
            });
            modal.classList.remove("hidden");
        }

        // Triple repetición: el tablero se recarga desde la FEN con cada jugada del
        // rival y chess.js pierde el historial, así que se cuenta reproduciendo la
        // lista de jugadas guardada (ver js/repeticion.js).
        function esTripleRepeticion(jugadas, fen) {
            return !!window.Repeticion && Repeticion.esTriple(Crazyhouse.START_FEN, jugadas, (f) => new Crazyhouse.Game(f), fen);
        }

        // La posición de la jugada propia que se está guardando (ver handleLocalMove).
        let jugadaEnVuelo = null;

        // El canal de la sala (SalaJuego.suscribir): jugada(), despuesDeGuardar(), refrescar().
        let vigilante = null;

        async function handleLocalMove(info) {
            // Primero que nada, la jugada a los que miran la sala (el canal rápido):
            // el rival la ve sin esperar a que la base la guarde. Ver «La jugada
            // viaja por Broadcast» en docs/decisiones/juegos-y-torneos.md.
            jugadaEnVuelo = info.fen;
            const envio = vigilante ? await vigilante.jugada({ san: info.san, despues: info.fen }) : { ok: true };
            if (!envio.ok) {
                // La jugada del rival sobre la que se jugó no quedó: se manda lo que diga la base.
                jugadaEnVuelo = null;
                await releerSala("Esa jugada no quedó guardada: la del rival no llegó a la base.");
                return;
            }
            const newMoves = (room.moves || []).concat([info.san]);
            const patch = { fen: info.fen, moves: newMoves, updated_at: new Date().toISOString() };
            if (room.initial_seconds != null) {
                // Solo quien tiene el turno puede mover (ver _canActNow en
                // CrazyhouseBoard), así que myColor es siempre quien acaba de jugar.
                // Se "congela" su reloj: se le resta lo que pasó desde la última vez
                // que arrancó a correr y se le suma el incremento tipo Fischer.
                const storedKey = myColor === "w" ? "white_time_left" : "black_time_left";
                const elapsed = SalaJuego.pensado(room, envio);
                const remaining = Math.max(0, (room[storedKey] || 0) - elapsed) + (room.increment_seconds || 0);
                patch[storedKey] = remaining;
                patch.clock_updated_at = new Date().toISOString();
            }
            if (!info.gameOver && esTripleRepeticion(newMoves, info.fen)) {
                info = Object.assign({}, info, { gameOver: true, result: "draw" });
            }
            if (info.gameOver) {
                patch.status = "finished";
                patch.result = info.result;
            }
            // Solo se guarda si la partida sigue en juego: si al rival se le cayó la
            // bandera mientras tanto, esta jugada no puede pisar ese resultado. Y si no
            // quedó guardada, el tablero ya la muestra: se vuelve a leer la sala para
            // que enseñe la posición real en vez de quedarse desincronizado.
            // Y solo sobre la posición de la que salió la jugada (`fen`): si la sala
            // ya iba más adelante —otra pestaña de la misma cuenta, una jugada
            // repetida—, no la pisa. Se pide la fila de vuelta: el reloj queda con la
            // hora de la base, no con la de esta computadora.
            let guardar = sb.from("game_rooms").update(patch).eq("id", ROOM_ID).eq("status", "playing");
            if (room.fen) guardar = guardar.eq("fen", room.fen);
            const { data: guardada, error } = await guardar.select("*");
            jugadaEnVuelo = null;
            if (error || !guardada || !guardada.length) {
                if (error) console.error(error);
                await releerSala(error ? "No se pudo guardar la jugada: " + error.message : null);
                if (!error) setStatus(room.status === "playing" ? "Esa jugada no quedó guardada: la partida ya iba más adelante." : "La partida ya había terminado: esa jugada no quedó guardada.");
                return;
            }
            // Si mientras viajaba ya llegó algo más nuevo (el eco de esta misma jugada,
            // o hasta la respuesta del rival), se queda lo más nuevo: antes esto
            // pegaba el parche encima y la sala volvía una jugada atrás.
            room = SalaJuego.laMasNueva(room, guardada[0]);
            SalaJuego.avisarTorneo(room);
            renderMoveHistory(room.moves);
            updateStatusText();
            renderClocks();
            if (vigilante) vigilante.despuesDeGuardar();
        }

        /* La jugada del rival que llegó por el canal rápido (ver suscribir en
           js/sala-juego.js), rehecha con el motor de Crazyhouse: una pieza del
           tablero o una caída de la reserva («N@f3»), y tiene que dar la
           posición que dice el aviso (también las reservas). */
        function jugarRapida(sala, aviso) {
            if (typeof aviso.san !== "string") return null;
            const juego = new Crazyhouse.Game(sala.fen);
            const caida = aviso.san.match(/^([NBRQ]?)@([a-h][1-8])$/);
            const m = caida ? juego.drop((caida[1] || "p").toLowerCase(), caida[2]) : juego.move(aviso.san);
            if (!m || juego.fen() !== aviso.despues) return null;
            return { fen: juego.fen(), moves: (sala.moves || []).concat([m.san]) };
        }

        function applyRemoteRoom(row, forzarTablero) {
            const positionChanged = row.fen !== room.fen;
            room = row;
            if (positionChanged || forzarTablero) board.loadFen(row.fen);
            board.setInteractive(!!myColor && row.status === "playing" && bothReady(row));
            renderMoveHistory(row.moves);
            updateStatusText();
            renderClocks();
            TorneoSync.onRoomUpdate(sb, row);
            if (window.EloJuego) EloJuego.enPartida(sb, row);
            // La pre-jugada sale apenas es el turno propio (js/premovidas.js; si ya
            // no es legal, se descarta y se dice).
            if (row.status === "playing" && !jugadaEnVuelo) board.jugarPremovida();
        }

        // Vuelve a leer la sala de la base y la aplica como un cambio remoto, forzando
        // el tablero: se usa cuando una escritura propia no quedó guardada y lo que se
        // ve en pantalla ya no es lo que hay en la base.
        async function releerSala(mensaje) {
            const fila = await SalaJuego.releer(ROOM_ID);
            // Si mientras se leía ya salió otra jugada propia, lo leído es viejo:
            // recargar el tablero la borraría de la pantalla mientras se guarda, y
            // la jugada siguiente saldría de una posición que la sala no tiene.
            // Esa jugada, al terminar de guardarse (o al fallar), deja todo al día.
            if (fila && !jugadaEnVuelo) applyRemoteRoom(fila, true);
            if (mensaje) setStatus(mensaje);
        }

        function subscribeRoom() {
            vigilante = SalaJuego.suscribir(ROOM_ID, (fila) => applyRemoteRoom(fila), {
                sala: () => room, miColor: () => myColor,
                rapida: { jugar: jugarRapida, enVuelo: () => !!jugadaEnVuelo },
            });
        }

        SalaJuego.montarRendirse({ salaId: ROOM_ID, sala: () => room, miColor: () => myColor, decir: setStatus, releer: releerSala });

        async function init() {
            const { data } = await sb.auth.getSession();
            session = data.session;
            RelojServidor.iniciar(sb);
            if (!session) { window.location.href = "login.html"; return; }
            if (!ROOM_ID) { showError("Falta indicar qué partida abrir. Vuelve a Juegos y entra desde ahí."); return; }

            const { data: profileData, error: profileError } = await sb.from("profiles").select("*").eq("id", session.user.id).single();
            if (profileError || !profileData) { showError("No se pudo cargar tu perfil. Cierra sesión y vuelve a entrar."); return; }
            profile = profileData;
            isTeacher = profile.role === "profesor" || profile.is_admin === true;

            const { data: roomData, error: roomError } = await sb.from("game_rooms").select("*").eq("id", ROOM_ID).maybeSingle();
            if (roomError || !roomData) { showError("No se encontró esa partida — puede que ya se haya eliminado."); return; }
            room = roomData;
            myColor = room.white_id === profile.id ? "w" : (room.black_id === profile.id ? "b" : null);
            /* Mirar una partida lo decide la RLS, no esta pantalla. Si
               `game_rooms_select` devolvió la fila, quien la pidió puede verla
               —juega, es su profesor, administra, o es compañero de clase
               (`es_companero`)—; y si no la devolvió, dos líneas más arriba ya
               se salió con "No se encontró esa partida". El `!isTeacher` que
               había acá era un SEGUNDO candado escrito en la página, más cerrado
               que el de la base, y dejaba fuera justo a quien más quiere mirar:
               en un torneo, el "Ver →" de torneo.html llevaba a todo el alumnado
               a "No formas parte de esta partida" —incluido a quien le tocó bye
               y no tiene otra cosa que hacer esa ronda—, y el cruce de al lado
               no lo podía seguir nadie más que quien daba clase.
               Jugar sigue cerrado por los dos lados: `interactive` cuelga de
               myColor, los botones de rendirse y de "estoy listo" también, y
               `game_rooms_update` no nombra a es_companero(). */

            /* El nombre de los dos lados sale de nombres_de_jugadores() y no de
               `profiles`: desde que el reto está abierto a toda la Academia el
               rival puede ser de otra clase, que por la RLS de `profiles` no se
               ve —la tarjeta diría "tu rival" sin que nada fallara— y, sobre
               todo, aquel select se llevaba también su correo. */
            const { data: players } = await sb.rpc("nombres_de_jugadores", { p_ids: [room.white_id, room.black_id] });
            (players || []).forEach((p) => { playerNames[p.id] = p.nombre; });
            // El Elo de los dos en esta modalidad (js/elo-juego.js; lo lleva la base).
            if (window.EloJuego) EloJuego.enPartida(sb, room);

            board = new CrazyhouseBoard(
                document.getElementById("board"),
                document.getElementById("top-pocket"),
                document.getElementById("bottom-pocket"),
                {
                    interactive: !!myColor && room.status === "playing" && bothReady(room),
                    myColor: myColor || "w",
                    onMove: handleLocalMove,
                    onPromotionNeeded: showPromotionPicker,
                    // Pre-jugadas: en el turno del rival se deja preparada la propia.
                    premoves: !!myColor,
                    onPremove: () => updateStatusText(),
                }
            );
            board.loadFen(room.fen);
            renderMoveHistory(room.moves);
            updateStatusText();
            renderClocks();
            subscribeRoom();

            document.getElementById("loading").classList.add("hidden");
            document.getElementById("app").classList.remove("hidden");
        }
        init();
    
/*! rev bfb5bbb0d2d82f9f */
