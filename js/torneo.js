/* El código de torneo.html.

   Vivía escrito dentro de la página, en un <script> de 34 KB. Se mudó acá
   tal cual, sin tocar una línea (herramientas/mudar-script.py): así el
   navegador lo guarda en caché aparte, y es un paso hacia sacar
   'unsafe-inline' de la CSP. Es un script clásico cargado en el mismo lugar
   donde estaba el bloque: corre en el mismo orden y sus let/const de arriba
   siguen siendo globales. Ver «El código de las páginas sale del HTML» en
   docs/decisiones/sitio-e-infraestructura.md. */

        let session = null, profile = null, tournament = null, isOwner = false, amIRegistered = false;
        let registrations = [], rounds = [], pairingsByRound = {};
        // Las salas de las partidas que se están jugando ahora, por id, y el tablerito
        // que dibuja cada una. Se rehacen en cada render de las rondas.
        let salasEnJuego = {}, tablerosEnVivo = {};
        const playerNames = {};
        const TOURNEY_ID = new URLSearchParams(window.location.search).get("id");

        const FORMAT_LABEL = { swiss: "Suizo", elimination: "Eliminación directa", round_robin: "Todos contra todos", arena: "Arena" };
        const esArena = () => !!tournament && tournament.format === "arena";
        const STATUS_LABEL = { registration: "🟢 Inscripción abierta", in_progress: "🔵 En curso", finished: "🏁 Terminado" };

        function nameFor(id) { return playerNames[id] || "Jugador"; }   // "Jugador" y no "Alumno": el profesor también se inscribe
        function showError(text) {
            document.getElementById("loading").classList.add("hidden");
            document.getElementById("error-text").textContent = text;
            document.getElementById("error-state").classList.remove("hidden");
        }

        /* Las modalidades, su página, su posición de salida y su nombre salen
           de js/juegos-comun.js, la misma copia de juegos.html y competir.html:
           un cruce de torneo es una sala más, y si se armara distinto que una
           partida amistosa podría arrancar en otra posición.

           La modalidad de una ronda: la suya, escrita en tournament_rounds
           (en un torneo aleatorio cambia ronda a ronda), o la del torneo en
           las rondas de antes de que existiera esa columna. */
        function modoDeRonda(round) {
            return (round && round.variant) || tournament.variant;
        }
        // A qué página se entra para jugar o ver un cruce: lo dice la sala si
        // llegó, y si no, la ronda.
        function paginaDelCruce(p, round) {
            const sala = salasEnJuego[p.game_room_id];
            return pageFor2pVariant((sala && sala.variant) || modoDeRonda(round)) + "?room=" + p.game_room_id;
        }

        /* ---------------------------------------------------------------
           La posición de una partida NO vive siempre en la misma columna, y
           equivocarse acá no da ningún error: chess.js rechaza la FEN, el
           tablero se dibuja en la posición inicial y se ve perfecto — solo que
           enseña una partida que nadie está jugando.
             · estándar y niebla → `fen`
             · crazyhouse        → `fen`, pero con la reserva entre corchetes
                                   pegada al final, que chess.js no entiende
             · cartas            → `cartas_state.fen`
             · duelo             → `duelo_state.fen` (la columna `fen` de la
                                   sala se queda en la posición de salida)
           Es la misma cuenta que hace tv.html para su grilla de partidas en
           vivo; acá se escribe otra vez porque son dos páginas sueltas sin un
           módulo común, y la de allá lleva meses funcionando sin tocarse. */
        function fenDeLaSala(room) {
            if (!room) return null;
            if (room.variant === "cartas") return room.cartas_state && room.cartas_state.fen;
            if (room.variant === "duelo") return room.duelo_state && room.duelo_state.fen;
            return (room.fen || "").replace(/\[[^\]]*\]/, "") || null;
        }

        /* Las que NO se dibujan mientras se juegan. Niebla y A ciegas, por lo
           mismo que escribe tv.html: cualquiera de los dos jugadores puede
           tener esta página abierta al lado, y con la posición a la vista se
           acabó la niebla (o el jugar a ciegas), que es el juego entero.
           Abrazos guarda en `fen` un JSON con sus unidades abrazadas, no una
           FEN: el tablerito caería en la posición inicial y enseñaría una
           partida que nadie está jugando, así que se dice en vez de dibujarla. */
        const SIN_TABLERO_EN_VIVO = {
            niebla: "🌫️ Oculta por la niebla hasta que termine",
            ciegas: "🙈 Se juega a ciegas: se ve al terminar",
            abrazos: "🤗 Los abrazos se ven entrando a la partida",
        };

        /* Niebla y A ciegas se tapan para que el que JUEGA no las mire al lado;
           el profesor (y quien administra) sí las ve, igual que ya las dejan ver
           niebla.js y variante.js con su `isTeacher`: seguir a sus alumnos es
           justo para lo que está mirando. Se tapan igual si ese profesor juega
           esa misma partida. Abrazos no: ahí lo que falla es el dibujo, no quién
           mira. Qué salas llegan lo sigue decidiendo la RLS de game_rooms. */
        const SE_DESTAPA_PARA_EL_PROFESOR = { niebla: true, ciegas: true };
        function tapadaParaMi(sala) {
            const motivo = SIN_TABLERO_EN_VIVO[sala.variant];
            if (!motivo) return null;
            const esProfesor = profile.role === "profesor" || profile.is_admin === true;
            const juegaEsta = sala.white_id === profile.id || sala.black_id === profile.id;
            if (SE_DESTAPA_PARA_EL_PROFESOR[sala.variant] && esProfesor && !juegaEsta) return null;
            return motivo;
        }

        function buildGameRoomFields(whiteId, blackId, variant) {
            const fila = {
                variant: variant, white_id: whiteId, black_id: blackId, created_by: profile.id,
                initial_seconds: tournament.initial_seconds, increment_seconds: tournament.increment_seconds,
                white_time_left: tournament.initial_seconds, black_time_left: tournament.initial_seconds,
            };
            return Object.assign(fila, estadoInicial(variant));
        }

        async function register() {
            const { error } = await sb.from("tournament_registrations").insert({ tournament_id: tournament.id, player_id: profile.id });
            if (error) { Avisos.avisar("No se pudo inscribir: " + error.message, { tipo: "error" }); return; }
            await loadAll();
        }
        async function withdraw() {
            const { error } = await sb.from("tournament_registrations").delete().eq("tournament_id", tournament.id).eq("player_id", profile.id);
            if (error) { Avisos.avisar("No se pudo retirar la inscripción: " + error.message, { tipo: "error" }); return; }
            await loadAll();
        }

        /* La ronda en la que va el torneo. Se cuenta también con las rondas que
           existen, no solo con `current_round`: si esa columna se quedó atrás, la
           ronda «siguiente» ya existía y la base la rechazaba por repetida
           («duplicate key … tournament_rounds_tournament_id_round_number_key»)
           en cada clic, sin salida. Ver «Empezar y generar una ronda, una sola
           vez» en docs/decisiones/juegos-y-torneos.md. */
        function rondaActual() {
            const ultima = rounds.length ? rounds[rounds.length - 1].round_number : 0;
            return Math.max(tournament.current_round || 0, ultima);
        }

        // Mientras se empieza el torneo o se arma una ronda, el segundo clic no
        // hace nada: la página no se repinta hasta que todo termina, y el botón
        // seguía ahí.
        let ocupado = false;
        async function unaVez(boton, tarea) {
            if (ocupado) return;
            ocupado = true;
            if (boton) boton.disabled = true;
            try { await tarea(); }
            // Una lectura que falló (ver fetchAllPairingsFlat) frena la tarea
            // ANTES de escribir nada: se dice, en vez de quedarse callado.
            catch (e) { console.error(e); Avisos.avisar(e.message || "No se pudo completar. Vuelve a intentarlo.", { tipo: "error" }); }
            finally { ocupado = false; if (boton) boton.disabled = false; render(); }
        }

        async function startTournament() {
            if (registrations.length < 2) { Avisos.avisar("Hacen falta al menos 2 inscritos.", { tipo: "error" }); return; }
            /* Una arena la empieza la base: la hora en que termina la pone ella
               con su reloj, y no hay ronda que armar acá. */
            if (esArena()) {
                const { error } = await sb.rpc("arena_empezar", { p_torneo: tournament.id });
                if (error) Avisos.avisar("No se pudo empezar la arena: " + error.message, { tipo: "error" });
                await loadAll();
                return;
            }
            const players = registrations.map((r) => r.player_id);
            let totalRounds;
            if (tournament.format === "swiss") {
                /* Lo escrito se revisa acá: el min y el max del campo solo los mira
                   el navegador al mandar un formulario, y esto no lo es. Con
                   parseInt a secas, «-3» empezaba un torneo de -3 rondas que se
                   quedaba sin ninguna, y «25» pasaba igual. */
                const input = document.getElementById("rounds-input");
                const escrito = input.value.trim();
                const n = Number(escrito);
                const min = Number(input.min), max = Number(input.max);
                if (escrito === "") {
                    totalRounds = TorneoEngine.suggestedTotalRounds("swiss", players.length);
                } else if (!Number.isInteger(n) || n < min || n > max) {
                    Avisos.avisar("El número de rondas tiene que ser un número entero de " + min + " a " + max + ".", { tipo: "error" });
                    input.focus();
                    return;
                } else {
                    totalRounds = n;
                }
            } else {
                totalRounds = TorneoEngine.suggestedTotalRounds(tournament.format, players.length);
            }
            // Solo si sigue en inscripción: empezarlo otra vez devolvía
            // current_round a 0 con la ronda 1 ya creada.
            const { data: empezado, error } = await sb.from("tournaments").update({
                status: "in_progress", total_rounds: totalRounds, current_round: 0,
                started_at: new Date().toISOString(), updated_at: new Date().toISOString(),
            }).eq("id", tournament.id).eq("status", "registration").select("id");
            if (error) { Avisos.avisar("No se pudo empezar el torneo: " + error.message, { tipo: "error" }); return; }
            if (!empezado || !empezado.length) {
                Avisos.avisar("Este torneo ya había empezado.", { tipo: "info" });
                await loadAll();
                return;
            }
            tournament.status = "in_progress";
            tournament.total_rounds = totalRounds;
            tournament.current_round = 0;
            await generateRound();
        }

        async function fetchAllPairingsFlat() {
            const { data, error } = await sb.from("tournament_pairings").select("white_id, black_id, is_bye, result, advance_id").eq("tournament_id", tournament.id);
            // Sin el historial, el suizo pareaba como si fuera la ronda 1:
            // rivales repetidos y los puntajes ignorados. Mejor no generar.
            if (error) throw new Error("No se pudo leer el historial de cruces: " + error.message + ". La ronda no se generó.");
            return (data || []).map((p) => ({ white: p.white_id, black: p.black_id, isBye: p.is_bye, result: p.result, advanceId: p.advance_id }));
        }

        async function generateRound() {
            // Las rondas se vuelven a pedir: puede haber otra pestaña del mismo
            // torneo abierta, y la lista de esta puede venir atrasada.
            const { data: rondasHoy } = await sb.from("tournament_rounds").select("*").eq("tournament_id", tournament.id).order("round_number", { ascending: true });
            if (rondasHoy) rounds = rondasHoy;
            const nextRoundNumber = rondaActual() + 1;
            if (nextRoundNumber > (tournament.total_rounds || 0)) { await loadAll(); return; }
            const anterior = rounds.find((r) => r.round_number === nextRoundNumber - 1);
            if (anterior && anterior.status !== "finished") {
                Avisos.avisar("La ronda " + anterior.round_number + " todavía no termina.", { tipo: "error" });
                await loadAll();
                return;
            }
            const players = registrations.map((r) => r.player_id);
            let pairings;
            if (tournament.format === "round_robin") {
                pairings = TorneoEngine.roundRobinRound(players, nextRoundNumber);
            } else if (tournament.format === "swiss") {
                pairings = TorneoEngine.swissRound(players, await fetchAllPairingsFlat(), players);
            } else {
                if (nextRoundNumber === 1) {
                    pairings = TorneoEngine.eliminationFirstRound(players);
                } else {
                    const prevRound = rounds.find((r) => r.round_number === nextRoundNumber - 1);
                    const prevPairings = (pairingsByRound[prevRound.id] || []).slice().sort((a, b) => a.board_number - b.board_number)
                        .map((p) => ({ white: p.white_id, black: p.black_id, isBye: p.is_bye, result: p.result, advanceId: p.advance_id }));
                    pairings = TorneoEngine.eliminationNextRound(prevPairings);
                }
            }

            /* La modalidad de esta ronda. En un torneo aleatorio se sortea acá,
               entre las que eligió quien organiza y todavía no salieron (ver
               sortearModoDeRonda), y se
               escribe en la ronda; la base exige que venga y no deja cambiarla
               después. En uno fijo es la del torneo, y la base la pone igual. */
            const modo = tournament.variant === ALEATORIO.id
                ? sortearModoDeRonda(rounds.map((r) => r.variant).filter(Boolean), anterior && anterior.variant, tournament.modos_aleatorio)
                : tournament.variant;

            // Primero TODAS las salas, y recién con todas creadas la ronda y sus cruces.
            // Al revés, un cruce cuya sala fallaba desaparecía de la ronda: la ronda
            // se daba por completa sin esos dos jugadores, el suizo no les sumaba nada y
            // en eliminación directa la llave se corría. Una ronda y sus cruces no se
            // pueden borrar desde acá, pero una sala sí: si falla alguna, se deshacen
            // las creadas y no se abre la ronda.
            //
            // Las salas se piden todas a la vez: con varias decenas de jugadores,
            // esperar cada ida y vuelta por turno se sentía como que la página se había
            // colgado.
            const salas = new Map();   // índice del cruce → id de su sala
            const erroresDeSala = [];
            await Promise.all(pairings.map(async (p, i) => {
                if (p.isBye) return;
                const { data: roomRow, error: roomError } = await sb.from("game_rooms").insert(buildGameRoomFields(p.white, p.black, modo)).select().single();
                if (roomError) { console.error(roomError); erroresDeSala.push(roomError.message); return; }
                salas.set(i, roomRow.id);
            }));
            if (erroresDeSala.length) {
                const creadas = [...salas.values()];
                if (creadas.length) await sb.from("game_rooms").delete().in("id", creadas);
                Avisos.avisar("No se generó la ronda: no se pudo crear la partida de " + erroresDeSala.length +
                      " cruce(s). Inténtalo de nuevo.\n" + erroresDeSala.join("\n"), { tipo: "error" });
                return;
            }

            const { data: roundRow, error: roundError } = await sb.from("tournament_rounds").insert({
                tournament_id: tournament.id, round_number: nextRoundNumber, variant: modo,
            }).select().single();
            if (roundError) {
                if (salas.size) await sb.from("game_rooms").delete().in("id", [...salas.values()]);
                Avisos.avisar("No se pudo crear la ronda: " + roundError.message, { tipo: "error" });
                return;
            }

            // El número de tablero sigue el orden de pairings: 1, 2, 3…
            const erroresDeCruce = [];
            await Promise.all(pairings.map(async (p, i) => {
                const fila = p.isBye
                    ? { round_id: roundRow.id, tournament_id: tournament.id, board_number: i + 1,
                        white_id: p.white, black_id: null, is_bye: true, result: "white", finished_at: new Date().toISOString() }
                    : { round_id: roundRow.id, tournament_id: tournament.id, board_number: i + 1,
                        white_id: p.white, black_id: p.black, is_bye: false, game_room_id: salas.get(i) };
                const { error } = await sb.from("tournament_pairings").insert(fila);
                if (error) { console.error(error); erroresDeCruce.push(error.message); }
            }));
            if (erroresDeCruce.length) {
                Avisos.avisar("La ronda quedó con " + erroresDeCruce.length + " cruce(s) sin guardar:\n" + erroresDeCruce.join("\n"), { tipo: "error" });
            }

            const { error: errorDelTorneo } = await sb.from("tournaments").update({ current_round: nextRoundNumber, updated_at: new Date().toISOString() }).eq("id", tournament.id);
            if (errorDelTorneo) console.error(errorDelTorneo);   // la ronda ya existe: rondaActual() la cuenta igual
            tournament.current_round = nextRoundNumber;
            await TorneoSync.maybeFinishRound(sb, roundRow.id); // por si la ronda generada salió toda de byes
            await loadAll();
        }

        async function resolveAdvance(pairingId, winnerId, roundId) {
            await sb.from("tournament_pairings").update({ advance_id: winnerId, needs_manual_advance: false }).eq("id", pairingId);
            await TorneoSync.maybeFinishRound(sb, roundId);
            await loadAll();
        }

        /* Cambiar el tiempo del torneo. Es de quien lo organiza (y de quien
           administra): la base se lo revierte a cualquier otro, y un torneo
           terminado ya no cambia de ritmo. Las partidas se arman con el tiempo
           del torneo al generar cada ronda, así que cambiarlo a mitad de torneo
           vale desde la ronda siguiente: la que está en juego sigue con su reloj.
           El selector se vuelve a poner SOLO si el tiempo guardado cambió: un
           repintado por Realtime no puede pisarle a quien lo está eligiendo. */
        let ritmoControl = null, ritmoPuesto = null;
        function renderRitmo() {
            const seccion = document.getElementById("ritmo-seccion");
            const puede = isOwner && tournament.status !== "finished";
            seccion.hidden = !puede;
            if (!puede) return;
            if (!ritmoControl) ritmoControl = Ritmos.montar(document.getElementById("ritmo-torneo"));
            const clave = tournament.initial_seconds + "+" + tournament.increment_seconds;
            if (clave !== ritmoPuesto) { ritmoControl.poner(tournament.initial_seconds, tournament.increment_seconds); ritmoPuesto = clave; }
            document.getElementById("ritmo-nota").textContent = tournament.status === "registration"
                ? "Todavía se puede cambiar: todas las partidas del torneo se van a jugar con este tiempo."
                : (esArena()
                    ? "Las partidas que ya empezaron siguen con su reloj; el tiempo nuevo vale desde la próxima partida."
                    : "Las partidas que ya empezaron siguen con su reloj; el tiempo nuevo vale desde la próxima ronda.");
        }

        async function guardarRitmo() {
            const msg = document.getElementById("ritmo-msg");
            const r = ritmoControl.leer();
            if (r.error) { msg.textContent = r.error; msg.className = "text-xs text-red-600 dark:text-red-400 min-h-[1em]"; return; }
            const boton = document.getElementById("ritmo-guardar");
            boton.disabled = true;
            const { data, error } = await sb.from("tournaments")
                .update({ initial_seconds: r.initial, increment_seconds: r.increment, updated_at: new Date().toISOString() })
                .eq("id", tournament.id).select("initial_seconds, increment_seconds");
            boton.disabled = false;
            const fila = data && data[0];
            // Se vuelve a leer lo que quedó: la base revierte en silencio a quien no organiza.
            if (error || !fila || fila.initial_seconds !== r.initial || fila.increment_seconds !== r.increment) {
                msg.textContent = "No se pudo cambiar el tiempo" + (error ? ": " + error.message : ".");
                msg.className = "text-xs text-red-600 dark:text-red-400 min-h-[1em]";
                return;
            }
            tournament.initial_seconds = fila.initial_seconds;
            tournament.increment_seconds = fila.increment_seconds;
            ritmoPuesto = null;
            render();
            msg.textContent = "✅ Guardado: " + Ritmos.etiqueta(fila.initial_seconds, fila.increment_seconds) + ".";
            msg.className = "text-xs text-green-700 dark:text-green-400 min-h-[1em]";
        }

        /* Las modalidades del sorteo de un torneo aleatorio. Las ve todo el
           mundo debajo de la cabecera —quien juega quiere saber qué le puede
           tocar—, y quien organiza las cambia mientras el torneo no termine:
           valen desde la ronda siguiente, igual que el tiempo, porque la que
           está en juego ya tiene la suya. Las casillas se vuelven a poner solo
           si lo guardado cambió, por lo mismo que el ritmo (un repintado por
           Realtime no le pisa la elección a quien la está haciendo). La base
           revierte el cambio a quien no organiza y rechaza menos de dos. */
        let casillasModos = null, modosPuestos = null;
        function renderModos() {
            const azar = tournament.variant === ALEATORIO.id;
            const linea = document.getElementById("t-modos");
            linea.hidden = !azar;
            if (azar) {
                const lista = modosDelSorteo(tournament.modos_aleatorio);
                linea.textContent = "Entran al sorteo" + (lista.length === MODOS_TORNEO.length ? " las " + lista.length : " " + lista.length + " de " + MODOS_TORNEO.length) +
                    ": " + lista.map(variantLabel).join(", ") + ".";
            }
            const seccion = document.getElementById("modos-seccion");
            const puede = azar && isOwner && tournament.status !== "finished";
            seccion.hidden = !puede;
            if (!puede) return;
            if (!casillasModos) casillasModos = montarCasillasModos(document.getElementById("modos-casillas"), tournament.modos_aleatorio);
            const clave = JSON.stringify(tournament.modos_aleatorio || null);
            if (clave !== modosPuestos) { casillasModos.poner(tournament.modos_aleatorio); modosPuestos = clave; }
            document.getElementById("modos-nota").textContent = tournament.status === "registration"
                ? "Todavía no empieza: cada ronda se va a sortear entre las que dejes marcadas."
                : "La ronda en juego sigue con la suya; lo que cambies vale desde la próxima ronda.";
        }

        async function guardarModos() {
            const msg = document.getElementById("modos-msg");
            const r = casillasModos.leer();
            if (r.error) { msg.textContent = r.error; msg.className = "text-xs text-red-600 dark:text-red-400 min-h-[1em]"; return; }
            const boton = document.getElementById("modos-guardar");
            boton.disabled = true;
            const { data, error } = await sb.from("tournaments")
                .update({ modos_aleatorio: r.modos, updated_at: new Date().toISOString() })
                .eq("id", tournament.id).select("modos_aleatorio");
            boton.disabled = false;
            const fila = data && data[0];
            // Se vuelve a leer lo que quedó: la base revierte en silencio a quien no organiza.
            if (error || !fila || JSON.stringify(fila.modos_aleatorio || null) !== JSON.stringify(r.modos)) {
                msg.textContent = "No se pudieron cambiar las modalidades" + (error ? ": " + error.message : ".");
                msg.className = "text-xs text-red-600 dark:text-red-400 min-h-[1em]";
                return;
            }
            tournament.modos_aleatorio = fila.modos_aleatorio;
            modosPuestos = null;
            render();
            msg.textContent = "✅ Guardado: entran " + modosDelSorteo(fila.modos_aleatorio).length + ".";
            msg.className = "text-xs text-green-700 dark:text-green-400 min-h-[1em]";
        }

        function render() {
            document.getElementById("t-name").textContent = tournament.name;
            document.getElementById("t-meta").textContent = (esArena() ? TorneoArena.etiqueta(tournament) : (FORMAT_LABEL[tournament.format] || tournament.format)) + " · " + etiquetaModoTorneo(tournament.variant) + " · ⏱️ " + Ritmos.etiqueta(tournament.initial_seconds, tournament.increment_seconds) + " · " + (STATUS_LABEL[tournament.status] || tournament.status);
            renderRitmo();
            renderModos();

            document.getElementById("registration-section").classList.toggle("hidden", tournament.status !== "registration");
            if (tournament.status === "registration") renderRegistration();

            // Una arena no tiene rondas ni la tabla de siempre: tiene su sección.
            const conRondas = tournament.status !== "registration" && !esArena();
            document.getElementById("rounds-section").classList.toggle("hidden", !conRondas);
            if (conRondas) renderRounds();

            const enArena = tournament.status !== "registration" && esArena();
            document.getElementById("arena-section").classList.toggle("hidden", !enArena);
            if (enArena) renderArena();

            const showStandings = conRondas && tournament.format !== "elimination";
            document.getElementById("standings-section").classList.toggle("hidden", !showStandings);
            if (showStandings) renderStandings();

            const finished = tournament.status === "finished";
            document.getElementById("finished-banner").classList.toggle("hidden", !finished);
            if (finished) document.getElementById("champion-names").textContent = (tournament.winner_ids || []).map(nameFor).join(" y ") || "—";
        }

        function renderRegistration() {
            const listEl = document.getElementById("registrants-list");
            listEl.innerHTML = "";
            registrations.forEach((r) => {
                const li = document.createElement("li");
                li.textContent = nameFor(r.player_id);
                listEl.appendChild(li);
            });
            document.getElementById("registrants-count").textContent = String(registrations.length);

            /* Quien organiza también se puede inscribir: un profesor juega sus
               propios torneos, y el emparejamiento lo trata como a cualquiera.
               Antes este botón se le escondía y era la única razón por la que no
               podía jugar. */
            const selfBtn = document.getElementById("self-register-btn");
            selfBtn.classList.remove("hidden");
            selfBtn.textContent = amIRegistered ? "Retirarme" : "Inscribirme";
            selfBtn.className = "text-sm font-semibold px-4 py-2 rounded-lg transition-colors " +
                (amIRegistered ? "bg-red-100 hover:bg-red-200 dark:bg-red-900/40 dark:hover:bg-red-900/60 text-red-700 dark:text-red-300" : "bg-accent-500 hover:bg-accent-600 text-brand-900");

            document.getElementById("owner-start-panel").classList.toggle("hidden", !isOwner);
            if (isOwner) {
                document.getElementById("start-btn").disabled = registrations.length < 2 || ocupado;
                document.getElementById("start-btn").textContent = esArena() ? "Empezar la arena" : "Cerrar inscripciones y empezar";
                document.getElementById("start-nota").textContent = esArena()
                    ? "Hacen falta al menos 2 inscritos. El reloj de la arena (" + TorneoArena.etiquetaDuracion(tournament.arena_minutos) + ") empieza a correr al empezar, y se puede seguir entrando mientras dure."
                    : "Hacen falta al menos 2 inscritos. La primera ronda se genera automáticamente al empezar.";
                const roundsField = document.getElementById("rounds-field");
                roundsField.classList.toggle("hidden", tournament.format !== "swiss");
                if (tournament.format === "swiss" && !roundsField.dataset.filled) {
                    document.getElementById("rounds-input").value = TorneoEngine.suggestedTotalRounds("swiss", Math.max(registrations.length, 2));
                    roundsField.dataset.filled = "1";
                }
                if (tournament.format === "swiss") avisoDeRondas();
            }
        }

        /* Con N inscritos, un Suizo alcanza N - 1 rondas sin que nadie repita
           rival (N si son impares: la que falta es el bye). Pedir más se puede
           —el motor repite lo menos posible—, pero quien organiza lo tiene que
           saber antes de empezar, no descubrirlo en la ronda 12. */
        function avisoDeRondas() {
            const aviso = document.getElementById("rounds-aviso");
            const n = registrations.length;
            const pedidas = Number(document.getElementById("rounds-input").value);
            const alcanzan = n % 2 ? n : n - 1;
            aviso.textContent = n >= 2 && Number.isInteger(pedidas) && pedidas > alcanzan
                ? "Con " + n + " inscritos alcanzan " + alcanzan + (alcanzan === 1 ? " ronda" : " rondas") +
                  " sin repetir rival; con " + pedidas + ", algunos se van a enfrentar más de una vez."
                : "";
        }
        document.getElementById("rounds-input").addEventListener("input", avisoDeRondas);

        function renderPairingRow(p, round) {
            const row = document.createElement("div");
            row.className = "flex items-center justify-between gap-2 flex-wrap text-sm border-t border-brand-100 dark:border-brand-800 pt-2 mt-2 first:border-0 first:pt-0 first:mt-0";
            const label = document.createElement("span");
            label.textContent = p.is_bye
                ? ("Tablero " + p.board_number + ": " + nameFor(p.white_id) + " — bye (pasa directo)")
                : ("Tablero " + p.board_number + ": " + nameFor(p.white_id) + " (blancas) vs " + nameFor(p.black_id) + " (negras)");
            row.appendChild(label);

            const right = document.createElement("div");
            right.className = "flex items-center gap-2 flex-wrap";
            if (!p.is_bye) {
                if (p.result && !p.needs_manual_advance) {
                    const span = document.createElement("span");
                    span.className = "text-xs text-brand-500 dark:text-brand-300";
                    span.textContent = p.result === "draw" ? "Tablas" : (p.result === "white" ? nameFor(p.white_id) + " ganó" : nameFor(p.black_id) + " ganó");
                    right.appendChild(span);
                } else if (p.game_room_id && !p.result) {
                    const link = document.createElement("a");
                    link.href = paginaDelCruce(p, round);
                    link.className = "text-xs font-semibold text-accent-600 hover:text-accent-700 transition-colors";
                    const soyJugador = p.white_id === profile.id || p.black_id === profile.id;
                    link.textContent = soyJugador ? "Jugar →" : "Ver →";
                    right.appendChild(link);
                }
                if (p.needs_manual_advance && isOwner) {
                    const hint = document.createElement("span");
                    hint.className = "text-xs text-amber-600 dark:text-amber-400 font-semibold";
                    hint.textContent = "Tablas — ¿quién avanza?";
                    right.appendChild(hint);
                    [["white_id", p.white_id], ["black_id", p.black_id]].forEach(([key, id]) => {
                        const btn = document.createElement("button");
                        btn.type = "button";
                        btn.className = "text-xs font-semibold px-2 py-1 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-700 dark:text-brand-200 transition-colors";
                        btn.textContent = "Avanza " + nameFor(id);
                        btn.addEventListener("click", () => resolveAdvance(p.id, id, round.id));
                        right.appendChild(btn);
                    });
                }
            }
            row.appendChild(right);
            return row;
        }

        /* ---------------------------------------------------------------
           «Las partidas, en vivo»: un tablerito por cruce que se está jugando,
           debajo de la lista de la ronda.

           Existe porque hasta ahora, durante una ronda, las partidas eran
           INVISIBLES desde acá: el único acceso era un "Ver →" por cruce que
           además saca de esta página, así que para seguir tres tableros había
           que entrar y volver tres veces. Y a quien le tocó bye —que esa ronda
           no tiene ninguna otra cosa que hacer— no le quedaba nada que mirar.

           Se dibuja con el MISMO ClasesBoard compacto de las miniaturas de la
           clase en vivo (`compact: true`), que ya es la pieza compartida para
           esto: a este tamaño el glifo de texto de las blancas es un contorno
           hueco que se lee negro, así que compacto dibuja las piezas con el set
           de js/chess-piece-svg.js, que tiene relleno sólido.

           `interactive: false` en los dos sentidos que importan: acá no se
           juega —jugar es entrar a la partida— y la base tampoco lo dejaría,
           porque `game_rooms_update` no nombra a es_companero(). */
        function renderPartidasEnVivo(pairings, round) {
            const enJuego = pairings.filter((p) => !p.is_bye && p.game_room_id && !p.result && salasEnJuego[p.game_room_id]);
            if (!enJuego.length) return null;

            // En una arena el número no es de una mesa: es el de la partida.
            const rotulo = esArena() ? "Partida " : "Tablero ";
            const caja = document.createElement("div");
            caja.className = "mt-4 border-t border-brand-100 dark:border-brand-800 pt-3";
            const titulo = document.createElement("h4");
            titulo.className = "text-sm font-semibold text-brand-700 dark:text-brand-200 mb-2";
            titulo.textContent = "Las partidas, en vivo";
            caja.appendChild(titulo);

            const grid = document.createElement("div");
            /* Mismo tope fijo que las miniaturas de la clase en vivo, y por la
               misma razón: con `1/N` del ancho, dos partidas se ven enormes y
               —peor— todas cambian de tamaño en cuanto empieza una más, justo
               mientras se las está mirando. */
            grid.className = "grid gap-3";
            grid.style.gridTemplateColumns = "repeat(auto-fill, minmax(min(190px, 100%), 190px))";
            caja.appendChild(grid);

            enJuego.forEach((p) => {
                const sala = salasEnJuego[p.game_room_id];
                const soyJugador = p.white_id === profile.id || p.black_id === profile.id;

                const tarjeta = document.createElement("a");
                tarjeta.href = paginaDelCruce(p, round);
                tarjeta.className = "block rounded-xl overflow-hidden border-2 border-brand-200 dark:border-brand-700 hover:border-accent-500 transition-colors bg-white dark:bg-brand-900";
                tarjeta.setAttribute("aria-label",
                    (soyJugador ? "Seguir jugando" : "Ver") + (esArena() ? " la partida " : " la partida del tablero ") + p.board_number +
                    ": " + nameFor(p.white_id) + " con blancas contra " + nameFor(p.black_id) + " con negras");

                const cabecera = document.createElement("p");
                cabecera.className = "px-2 py-1 text-[11px] text-brand-600 dark:text-brand-200 bg-brand-50 dark:bg-brand-800 truncate";
                cabecera.textContent = rotulo + p.board_number + " · " + nameFor(p.white_id) + " vs " + nameFor(p.black_id);
                tarjeta.appendChild(cabecera);

                // Ver SIN_TABLERO_EN_VIVO: se dice por qué, en vez de dejar un hueco.
                const sinTablero = tapadaParaMi(sala);
                if (sinTablero) {
                    const tapada = document.createElement("p");
                    tapada.className = "aspect-square w-full flex items-center justify-center text-center text-xs text-brand-450 dark:text-brand-350 px-3";
                    tapada.textContent = sinTablero;
                    tarjeta.appendChild(tapada);
                    grid.appendChild(tarjeta);
                    return;
                }

                const tableroEl = document.createElement("div");
                /* Las ocho filas, iguales a la fuerza (`minmax(0,1fr)`), como en
                   las miniaturas de la clase: con filas automáticas, las que
                   tienen piezas crecen con el glifo y las cuatro vacías del
                   medio quedan aplastadas en una franja. */
                tableroEl.className = "grid grid-cols-8 grid-rows-[repeat(8,minmax(0,1fr))] aspect-square w-full select-none";
                // Marca de qué sala es este tablero: la usa el verificador para
                // comprobar que cada uno dibuje SU posición y no la del de al lado.
                tableroEl.dataset.tableroSala = p.game_room_id;
                tarjeta.appendChild(tableroEl);
                grid.appendChild(tarjeta);

                const tablero = new ClasesBoard(tableroEl, { interactive: false, compact: true });
                tablero.loadFen(fenDeLaSala(sala));
                tablerosEnVivo[p.game_room_id] = tablero;
            });

            const pie = document.createElement("p");
            pie.className = "text-xs text-brand-450 dark:text-brand-350 mt-2";
            pie.textContent = "Se mueven solos. Toca un tablero para verlo en grande.";
            caja.appendChild(pie);
            return caja;
        }

        function renderRounds() {
            const container = document.getElementById("rounds-container");
            container.innerHTML = "";
            // Se vacía el mapa junto con el HTML: los tableros de la vuelta anterior
            // quedaron colgando de nodos que ya no están en la página, y guardarlos
            // dejaría que una jugada que llega por Realtime se pinte donde no se ve.
            tablerosEnVivo = {};
            rounds.forEach((round) => {
                const pairings = (pairingsByRound[round.id] || []).slice().sort((a, b) => a.board_number - b.board_number);
                const box = document.createElement("div");
                box.className = "bg-white dark:bg-brand-900 rounded-xl shadow-md p-4 mb-4";
                const heading = document.createElement("h3");
                heading.className = "font-serif font-bold text-brand-800 dark:text-white mb-1";
                heading.textContent = "Ronda " + round.round_number + (round.status === "finished" ? " ✅" : " (en curso)");
                box.appendChild(heading);
                // En un torneo aleatorio, cada ronda dice en qué se juega: es lo
                // primero que hay que saber antes de sentarse.
                if (tournament.variant === ALEATORIO.id) {
                    const modo = document.createElement("p");
                    modo.className = "text-sm font-semibold text-accent-700 dark:text-accent-400 mb-2";
                    modo.dataset.modoRonda = modoDeRonda(round);
                    modo.textContent = "Se juega: " + variantLabel(modoDeRonda(round));
                    box.appendChild(modo);
                }
                pairings.forEach((p) => box.appendChild(renderPairingRow(p, round)));
                if (round.status !== "finished") {
                    const enVivo = renderPartidasEnVivo(pairings, round);
                    if (enVivo) box.appendChild(enVivo);
                }
                container.appendChild(box);
            });

            const lastRound = rounds[rounds.length - 1];
            const genBtn = document.getElementById("generate-round-btn");
            const isManagerHere = isOwner && tournament.status === "in_progress";
            genBtn.classList.toggle("hidden", !isManagerHere);
            if (isManagerHere) {
                const canGenerate = (!lastRound || lastRound.status === "finished") && rondaActual() < (tournament.total_rounds || 0);
                genBtn.disabled = !canGenerate || ocupado;
                genBtn.textContent = "Generar ronda " + (rondaActual() + 1);
            }
        }

        function renderStandings() {
            const players = registrations.map((r) => r.player_id);
            const allPairings = [];
            Object.keys(pairingsByRound).forEach((roundId) => {
                pairingsByRound[roundId].forEach((p) => allPairings.push({ white: p.white_id, black: p.black_id, isBye: p.is_bye, result: p.result }));
            });
            const { score } = TorneoEngine.standingsFromPairings(players, allPairings);
            const sorted = players.slice().sort((a, b) => score[b] - score[a]);
            const listEl = document.getElementById("standings-list");
            listEl.innerHTML = "";
            sorted.forEach((id, i) => {
                const li = document.createElement("li");
                li.className = "flex items-center justify-between gap-2 py-1 border-b border-brand-100 dark:border-brand-800 last:border-0";
                const left = document.createElement("span");
                left.className = "flex items-center gap-2 min-w-0";
                // Su foto de perfil, o su inicial (js/foto-perfil.js): la ve
                // quien ya puede ver ese perfil; a los demás, la inicial.
                if (window.FotoPerfil) left.appendChild(FotoPerfil.avatar(id, nameFor(id), "w-7 h-7 text-xs"));
                const nombre = document.createElement("span");
                nombre.className = "truncate";
                nombre.textContent = (i + 1) + ". " + nameFor(id);
                left.appendChild(nombre);
                const right = document.createElement("span");
                right.className = "font-mono font-semibold";
                right.textContent = String(score[id]);
                li.appendChild(left); li.appendChild(right);
                listEl.appendChild(li);
            });
        }

        /* ---------------------------------------------------------------
           La arena. No tiene rondas: mientras dura, quien quiere jugar entra a
           la cola y la base lo sienta con el siguiente que espera. Todo lo que
           decide algo lo lleva la base (ver js/torneo-arena.js y la migración
           *_torneo_arena.sql); esta pantalla pregunta, pinta y lleva a la
           partida.

           `buscando` es que ESTA pantalla pidió rival: con eso, en cuanto
           aparece una partida propia en juego —la respuesta de la cola o el
           cruce nuevo que llega por Realtime, lo que pase primero— se va a
           jugarla sin preguntar. Sin eso (alguien que volvió a mirar la tabla
           en medio de su partida) se le ofrece el enlace y nada más. */
        const arena = { tabla: [], enJuego: [], ultimas: [], cola: null, buscando: false, esperan: 0, cerrando: false, tic: null, sinTabla: false };

        function irAMiPartida(salaId, modalidad) {
            window.location.href = pageFor2pVariant(modalidad || tournament.variant) + "?room=" + salaId;
        }

        async function cargarArena() {
            rounds = []; pairingsByRound = {}; salasEnJuego = {};
            arena.enJuego = []; arena.ultimas = [];
            if (tournament.status === "registration") { arena.tabla = []; return; }
            /* La clasificación la calcula la base (los puntos dependen del
               orden de las partidas), y de los cruces se piden solo los que se
               pintan: los que siguen sin resultado y los últimos 30. Una arena
               larga pasa de mil partidas, y PostgREST corta ahí sin avisar. */
            const [tabla, sinResultado, ultimas] = await Promise.all([
                sb.rpc("arena_clasificacion", { p_torneo: TOURNEY_ID }),
                sb.from("tournament_pairings").select("*").eq("tournament_id", TOURNEY_ID).is("result", null).order("created_at", { ascending: false }).range(0, 199),
                sb.from("tournament_pairings").select("*").eq("tournament_id", TOURNEY_ID).not("result", "is", null).order("finished_at", { ascending: false }).range(0, 29),
            ]);
            // Si la clasificación no llega se dice y se deja la que había: una
            // tabla vacía se leería como «nadie tiene puntos».
            arena.sinTabla = !!tabla.error;
            if (tabla.error) console.error(tabla.error); else arena.tabla = tabla.data || [];
            if (ultimas.error) console.error(ultimas.error); else arena.ultimas = ultimas.data || [];
            if (sinResultado.error) { console.error(sinResultado.error); return; }
            const pendientes = (sinResultado.data || []).filter((p) => p.game_room_id);
            if (!pendientes.length) return;
            const { data: salas } = await sb.from("game_rooms").select("*").in("id", pendientes.map((p) => p.game_room_id));
            // Solo las que se están jugando: una sala que terminó sin resultado
            // deja su cruce sin resultado para siempre, y no es «en vivo».
            (salas || []).forEach((sala) => { if (sala.status === "playing") salasEnJuego[sala.id] = sala; });
            arena.enJuego = pendientes.filter((p) => salasEnJuego[p.game_room_id]).sort((a, b) => a.board_number - b.board_number);
        }

        function colaDeArena() {
            if (!arena.cola) {
                arena.cola = TorneoArena.cola({
                    sb: sb, torneoId: TOURNEY_ID,
                    estadoInicial: () => estadoInicial(tournament.variant),
                    alCambiar: alCambiarCola,
                });
            }
            return arena.cola;
        }

        function alCambiarCola(r) {
            if ((r.estado === "emparejado" || r.estado === "jugando") && r.sala) { irAMiPartida(r.sala, r.modalidad); return; }
            arena.buscando = arena.cola.activa();
            if (r.estado === "esperando") arena.esperan = Number(r.esperan) || 0;
            if (r.estado === "error") Avisos.avisar("No se pudo buscar rival: " + r.mensaje, { tipo: "error" });
            if (r.estado === "terminada" || r.estado === "sin_empezar") scheduleReload();
            renderArena();
        }

        function entrarALaCola() {
            arena.buscando = true;
            arena.esperan = 0;
            colaDeArena().entrar();
            renderArena();
        }
        function salirDeLaCola() {
            arena.buscando = false;
            if (arena.cola) arena.cola.salir();
            renderArena();
        }

        /* Se acabó el tiempo: se le pide a la base que cierre. La puede cerrar
           la pantalla de cualquiera que participe, y la cierra una sola (la
           base lo decide). Si contesta que todavía no —su reloj manda—, se
           vuelve a pedir en un momento. */
        async function cerrarArena(ahora) {
            if (arena.cerrando) return;
            arena.cerrando = true;
            const { data, error } = await sb.rpc("arena_cerrar", { p_torneo: TOURNEY_ID, p_ahora: !!ahora });
            if (error) {
                console.error(error);
                if (ahora) Avisos.avisar("No se pudo terminar la arena: " + error.message, { tipo: "error" });
            }
            if (data) { arena.cerrando = false; await loadAll(); return; }
            setTimeout(() => { arena.cerrando = false; }, 3000);
        }

        async function terminarArenaYa() {
            const ok = await Avisos.confirmar("Deja de emparejar y la clasificación queda como está ahora. Las partidas que se están jugando pueden terminar, pero ya no suman.",
                { titulo: "¿Terminar la arena ahora?", aceptar: "Terminar la arena", peligro: true });
            if (!ok) return;
            salirDeLaCola();
            await cerrarArena(true);
        }

        function pintarRelojDeArena() {
            const el = document.getElementById("arena-reloj");
            if (tournament.status === "finished") { el.textContent = "La arena terminó"; return; }
            const ms = TorneoArena.faltan(tournament);
            if (ms === null) { el.textContent = ""; return; }
            if (ms > 0) { el.textContent = "Quedan " + TorneoArena.textoFaltan(ms); return; }
            el.textContent = "Se acabó el tiempo";
            if (arena.buscando) salirDeLaCola();
            else if (!document.getElementById("arena-jugar").hidden) renderArena();
            if (amIRegistered || isOwner) cerrarArena(false);
        }

        function filaDeClasificacion(fila, puesto) {
            const li = document.createElement("li");
            li.className = "flex items-center justify-between gap-2 py-1 border-b border-brand-100 dark:border-brand-800 last:border-0";
            const left = document.createElement("span");
            left.className = "flex items-center gap-2 min-w-0";
            if (window.FotoPerfil) left.appendChild(FotoPerfil.avatar(fila.player_id, nameFor(fila.player_id), "w-7 h-7 text-xs"));
            const nombre = document.createElement("span");
            nombre.className = "truncate";
            nombre.textContent = puesto + ". " + nameFor(fila.player_id);
            left.appendChild(nombre);
            // La racha va escrita, no solo con la llama.
            if (fila.en_racha) {
                const racha = document.createElement("span");
                racha.className = "shrink-0 text-xs font-semibold text-accent-700 dark:text-accent-400";
                racha.dataset.racha = "1";
                const llama = document.createElement("span");
                llama.setAttribute("aria-hidden", "true");
                llama.textContent = "🔥 ";
                racha.appendChild(llama);
                racha.appendChild(document.createTextNode("en racha"));
                left.appendChild(racha);
            }
            const right = document.createElement("span");
            right.className = "shrink-0 text-right";
            const puntos = document.createElement("span");
            puntos.className = "font-mono font-semibold";
            puntos.textContent = fila.puntos + (fila.puntos === 1 ? " punto" : " puntos");
            const partidas = document.createElement("span");
            partidas.className = "block text-xs text-brand-450 dark:text-brand-350";
            partidas.textContent = fila.partidas + (fila.partidas === 1 ? " partida" : " partidas");
            right.appendChild(puntos); right.appendChild(partidas);
            li.appendChild(left); li.appendChild(right);
            return li;
        }

        function textoDePartida(p) {
            let texto = nameFor(p.white_id) + " (blancas) vs " + nameFor(p.black_id) + " (negras): ";
            const rapidas = p.result === "draw" && p.jugadas != null && p.jugadas < 20;
            texto += p.result === "draw" ? "tablas" : (p.result === "white" ? nameFor(p.white_id) : nameFor(p.black_id)) + " ganó";
            // Las dos razones por las que una partida terminada no suma, dichas.
            if (tournament.arena_termina && p.finished_at && new Date(p.finished_at) > new Date(tournament.arena_termina)) texto += " · terminó después de la hora: no suma";
            else if (rapidas) texto += " antes de la jugada 10: no dan puntos";
            return texto;
        }

        function renderArena() {
            const enCurso = tournament.status === "in_progress";
            const ms = TorneoArena.faltan(tournament);
            const hayTiempo = enCurso && ms !== null && ms > 0;
            document.getElementById("arena-explica").textContent = TorneoArena.EXPLICACION +
                " Unas tablas antes de la jugada 10 no dan puntos, y lo que termine después de la hora no suma.";

            // Jugar: solo mientras queda tiempo.
            const jugar = document.getElementById("arena-jugar");
            jugar.hidden = !hayTiempo;
            if (hayTiempo) {
                const mia = arena.enJuego.find((p) => p.white_id === profile.id || p.black_id === profile.id);
                // Pidió rival y ya tiene mesa: a jugar, sin otro clic.
                if (mia && arena.buscando) { irAMiPartida(mia.game_room_id, (salasEnJuego[mia.game_room_id] || {}).variant); return; }
                const entrar = document.getElementById("arena-entrar");
                const miPartida = document.getElementById("arena-mi-partida");
                const inscribirme = document.getElementById("arena-inscribirme");
                const estado = document.getElementById("arena-estado");
                inscribirme.hidden = amIRegistered;
                miPartida.hidden = !(amIRegistered && mia);
                entrar.hidden = !amIRegistered || !!mia;
                if (mia) miPartida.href = paginaDelCruce(mia, null);
                entrar.textContent = arena.buscando ? "Dejar de buscar" : "Entrar a jugar";
                entrar.setAttribute("aria-pressed", arena.buscando ? "true" : "false");
                let texto;
                if (!amIRegistered) texto = "La arena ya empezó, pero todavía puedes entrar: inscríbete y pide rival.";
                else if (mia) texto = "Tienes una partida en juego.";
                else if (!arena.buscando) texto = "Cuando quieras jugar, entra: te toca el siguiente que esté esperando.";
                else if (arena.esperan > 0) texto = "Buscando rival… Hay " + arena.esperan + (arena.esperan === 1 ? " persona más esperando." : " personas más esperando.");
                else texto = "Buscando rival… Todavía no hay nadie más esperando: en cuanto alguien entre, juegan.";
                // Solo si cambió: es una región viva, y repetirla la vuelve a leer.
                if (estado.textContent !== texto) estado.textContent = texto;
            }
            document.getElementById("arena-organiza").hidden = !(isOwner && enCurso);

            const tabla = document.getElementById("arena-tabla");
            tabla.innerHTML = "";
            arena.tabla.forEach((fila, i) => tabla.appendChild(filaDeClasificacion(fila, i + 1)));
            document.getElementById("arena-tabla-nota").textContent = arena.sinTabla
                ? "No se pudo actualizar la clasificación. Recarga la página."
                : (arena.tabla.length ? "" : "Todavía no hay nadie en la lista.");

            // Las partidas en juego, con el mismo tablerito de las rondas.
            const enVivo = document.getElementById("arena-en-vivo");
            enVivo.innerHTML = "";
            tablerosEnVivo = {};
            const caja = enCurso ? renderPartidasEnVivo(arena.enJuego, null) : null;
            enVivo.classList.toggle("hidden", !caja);
            if (caja) { caja.className = "pt-3"; enVivo.appendChild(caja); }

            const lista = document.getElementById("arena-ultimas");
            lista.innerHTML = "";
            arena.ultimas.forEach((p) => {
                const li = document.createElement("li");
                li.textContent = textoDePartida(p);
                lista.appendChild(li);
            });
            document.getElementById("arena-ultimas-vacia").classList.toggle("hidden", arena.ultimas.length > 0);

            pintarRelojDeArena();
            if (!arena.tic && enCurso) arena.tic = setInterval(() => { if (esArena()) pintarRelojDeArena(); }, 1000);
            if (arena.tic && !enCurso) { clearInterval(arena.tic); arena.tic = null; }
        }

        document.getElementById("arena-entrar").addEventListener("click", () => arena.buscando ? salirDeLaCola() : entrarALaCola());
        document.getElementById("arena-inscribirme").addEventListener("click", () => register());
        document.getElementById("arena-terminar").addEventListener("click", terminarArenaYa);
        // Al irse de la página deja de esperar: si no, le podría tocar una
        // partida que ya no está mirando, con el reloj corriendo.
        window.addEventListener("pagehide", () => { if (arena.cola && arena.cola.activa()) arena.cola.salir(); });

        document.getElementById("self-register-btn").addEventListener("click", () => amIRegistered ? withdraw() : register());
        document.getElementById("start-btn").addEventListener("click", (e) => unaVez(e.currentTarget, startTournament));
        document.getElementById("ritmo-guardar").addEventListener("click", guardarRitmo);
        document.getElementById("modos-guardar").addEventListener("click", guardarModos);
        document.getElementById("generate-round-btn").addEventListener("click", (e) => unaVez(e.currentTarget, generateRound));

        const reintentadas = new Set();   // rondas cuyo cierre ya se reintentó en esta carga
        let cargaVigente = 0;   // la última loadAll() que arrancó: solo esa pinta
        async function loadAll() {
            const miCarga = ++cargaVigente;
            const { data: t, error } = await sb.from("tournaments").select("*").eq("id", TOURNEY_ID).maybeSingle();
            if (error || !t) { showError("No se encontró ese torneo — puede que ya se haya eliminado."); return; }
            tournament = t;
            isOwner = tournament.created_by === profile.id || !!profile.is_admin;

            /* Si una de estas lecturas falla, la página no sigue con la lista
               vacía: «Generar ronda» armaba una ronda sin cruces que no se
               podía borrar ni cerrar, y el torneo quedaba trabado. */
            const { data: regs, error: errRegs } = await sb.from("tournament_registrations").select("*").eq("tournament_id", TOURNEY_ID).order("registered_at", { ascending: true });
            if (errRegs) { showError("No se pudo cargar el torneo (los inscritos). Recarga la página."); return; }
            registrations = regs || [];
            const ids = registrations.map((r) => r.player_id);
            if (ids.length) {
                const { data: perfiles } = await sb.from("profiles").select("id, full_name, email").in("id", ids);
                (perfiles || []).forEach((p) => { playerNames[p.id] = p.full_name || p.email; });
            }
            amIRegistered = registrations.some((r) => r.player_id === profile.id);

            // La arena no tiene rondas que leer: tiene lo suyo.
            if (esArena()) {
                await cargarArena();
                render();
                escucharSalas();
                return;
            }

            const { data: roundsData, error: errRounds } = await sb.from("tournament_rounds").select("*").eq("tournament_id", TOURNEY_ID).order("round_number", { ascending: true });
            if (errRounds) { showError("No se pudo cargar el torneo (las rondas). Recarga la página."); return; }
            /* Los cruces se arman en un mapa LOCAL y se asignan de una vez, y
               una carga que ya quedó vieja no pisa a la nueva. Antes se vaciaba
               `pairingsByRound`, se esperaba la consulta y recién se agregaba:
               con dos cargas a la vez («Generar ronda» y el aviso de Realtime),
               las dos vaciaban antes de que alguna agregara y cada cruce salía
               DOS veces en la lista de la ronda. */
            const nuevosRounds = roundsData || [];
            const nuevosCruces = {};
            if (nuevosRounds.length) {
                const { data: pairingsData, error: errPairings } = await sb.from("tournament_pairings").select("*").eq("tournament_id", TOURNEY_ID).order("board_number", { ascending: true });
                if (errPairings) { showError("No se pudo cargar el torneo (los cruces). Recarga la página."); return; }
                (pairingsData || []).forEach((p) => {
                    if (!nuevosCruces[p.round_id]) nuevosCruces[p.round_id] = [];
                    nuevosCruces[p.round_id].push(p);
                });
            }
            if (miCarga !== cargaVigente) return;
            rounds = nuevosRounds;
            pairingsByRound = nuevosCruces;
            /* Una ronda con todos sus cruces resueltos que sigue abierta: su
               cierre quedó a medias (una lectura falló en TorneoSync, que ya no
               cierra con datos incompletos). Se reintenta una vez por carga;
               si cierra, se vuelve a pintar con la ronda y el campeón al día. */
            const atascada = tournament.status !== "finished" && rounds.find((r) => r.status !== "finished"
                && (pairingsByRound[r.id] || []).length
                && pairingsByRound[r.id].every((p) => p.result != null && !p.needs_manual_advance));
            if (atascada && !reintentadas.has(atascada.id)) {
                reintentadas.add(atascada.id);
                TorneoSync.maybeFinishRound(sb, atascada.id).then(loadAll, (e) => console.error(e));
            }
            /* Las salas de los cruces que siguen en juego, para dibujarlas acá
               mismo. Se piden solo las que hacen falta —ni una de las rondas ya
               terminadas— y se pide la sala ENTERA porque de dónde sale la
               posición depende de la variante (ver fenDeLaSala). Si la RLS no
               devuelve alguna, esa tarjeta simplemente no se pinta: nada se
               rompe y el "Ver →" del cruce sigue ahí. */
            const nuevasSalas = {};
            const idsEnJuego = rounds
                .filter((r) => r.status !== "finished")
                .reduce((acc, r) => acc.concat(pairingsByRound[r.id] || []), [])
                .filter((p) => !p.is_bye && p.game_room_id && !p.result)
                .map((p) => p.game_room_id);
            if (idsEnJuego.length) {
                const { data: salas } = await sb.from("game_rooms").select("*").in("id", idsEnJuego);
                (salas || []).forEach((sala) => { nuevasSalas[sala.id] = sala; });
            }
            if (miCarga !== cargaVigente) return;
            salasEnJuego = nuevasSalas;

            render();
            escucharSalas();
        }

        /* Una jugada NO recarga el torneo entero: se repinta el tablerito de esa
           sala y nada más. Volver a pedir inscritos, rondas y cruces en cada
           jugada de cada tablero son tres consultas por jugada y, de paso, el
           parpadeo de toda la lista mientras se está mirando. Lo que sí recarga
           es que la partida TERMINE (llega por tournament_pairings, con su
           resultado). */
        function actualizarSala(sala) {
            if (!sala || !sala.id) return;
            // Una versión que llega tarde (Realtime no garantiza el orden frente a
            // una relectura) no hace retroceder el tablerito.
            const antes = salasEnJuego[sala.id];
            if (antes && (sala.moves || []).length < (antes.moves || []).length) return;
            salasEnJuego[sala.id] = sala;
            const tablero = tablerosEnVivo[sala.id];
            if (tablero) tablero.loadFen(fenDeLaSala(sala));
        }

        let reloadPending = false;
        function scheduleReload() {
            if (reloadPending) return;
            reloadPending = true;
            setTimeout(() => { reloadPending = false; loadAll(); }, 150);
        }

        function subscribe() {
            const ch = sb.channel("torneo-" + TOURNEY_ID);
            ["tournaments", "tournament_registrations", "tournament_rounds", "tournament_pairings"].forEach((table) => {
                const filterColumn = table === "tournaments" ? "id" : "tournament_id";
                ch.on("postgres_changes", { event: "*", schema: "public", table: table, filter: filterColumn + "=eq." + TOURNEY_ID }, scheduleReload);
            });
            // Al reconectarse (un celular que se durmió, un cambio de red) lo que
            // pasó mientras tanto no llega solo: se vuelve a leer.
            let primera = true;
            ch.subscribe((estado) => {
                if (estado !== "SUBSCRIBED") return;
                if (!primera) scheduleReload();
                primera = false;
            });
        }

        /* Las partidas de la ronda se mueven en su propia tabla, que no lleva
           `tournament_id`. Antes se escuchaba game_rooms ENTERA y acá se
           descartaba lo ajeno: cada jugada de cualquier partida de la plataforma
           le llegaba a cada pantalla de torneo abierta, y Realtime revisa la RLS
           de cada cambio contra cada quien escucha, en un solo hilo (ver
           «Realtime escucha solo lo que la pantalla muestra»). Con 50 mesas a la
           vez, eso atrasaba las jugadas de TODOS, también las de los tableros de
           los que juegan. Ahora se escuchan solo las mesas que se dibujan,
           `id=in.(…)` de a 100 (el tope de Realtime), y se vuelven a armar
           cuando cambia la lista. Las que no se dibujan (SIN_TABLERO_EN_VIVO) no
           escuchan nada. */
        let canalesSalas = [], salasEscuchadas = "";
        function escucharSalas() {
            const ids = Object.keys(salasEnJuego).filter((id) => !tapadaParaMi(salasEnJuego[id])).sort();
            const clave = ids.join(",");
            if (clave === salasEscuchadas) return;
            salasEscuchadas = clave;
            canalesSalas.forEach((c) => { try { sb.removeChannel(c); } catch (e) {} });
            canalesSalas = [];
            for (let i = 0; i < ids.length; i += 100) {
                const tanda = ids.slice(i, i + 100);
                const canal = sb.channel("torneo-salas-" + TOURNEY_ID + "-" + i + "-" + Date.now())
                    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "game_rooms", filter: "id=in.(" + tanda.join(",") + ")" },
                        (payload) => actualizarSala(payload.new));
                canal.subscribe(async (estado) => {
                    if (estado !== "SUBSCRIBED") return;
                    // Lo que se movió entre leer las salas y quedar escuchando.
                    const { data: salas } = await sb.from("game_rooms").select("*").in("id", tanda);
                    (salas || []).forEach(actualizarSala);
                });
                canalesSalas.push(canal);
            }
        }

        async function init() {
            const { data } = await sb.auth.getSession();
            session = data.session;
            if (!session) { window.location.href = "login.html"; return; }
            if (!TOURNEY_ID) { showError("Falta indicar qué torneo abrir. Vuelve a Torneos y entra desde ahí."); return; }

            const { data: profileData, error: profileError } = await sb.from("profiles").select("*").eq("id", session.user.id).single();
            if (profileError || !profileData) { showError("No se pudo cargar tu perfil. Cierra sesión y vuelve a entrar."); return; }
            profile = profileData;

            await loadAll();
            if (!tournament) return;
            subscribe();
            /* En una arena la cuenta regresiva y el cierre van con la hora de la
               base. Y quien llega desde su partida con «otra partida»
               (?jugar=1, ver TorneoSync.ofrecerVuelta) entra a la cola solo. */
            if (esArena()) {
                RelojServidor.iniciar(sb).then(() => { if (tournament.status !== "registration") renderArena(); }, () => {});
                const ms = TorneoArena.faltan(tournament);
                if (new URLSearchParams(window.location.search).get("jugar") === "1"
                    && tournament.status === "in_progress" && amIRegistered && ms !== null && ms > 0) entrarALaCola();
            }

            document.getElementById("loading").classList.add("hidden");
            document.getElementById("app").classList.remove("hidden");
        }
        init();
    
/*! rev bfb5bbb0d2d82f9f */
