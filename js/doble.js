/* El código de doble.html: la partida doble.

   Dos partidas a la vez contra la misma persona, una con blancas y otra con
   negras. Son DOS salas de ajedrez estándar de game_rooms que se apuntan una a
   la otra (`doble_de`); las crea aceptar_desafio() con un reto doble.

   Esta página no juega nada: abre estandar.html dos veces, cada una en un
   marco en su modo «en clase» (?en-clase=1, js/main.js: sin encabezado,
   migas, pie ni lo que flota) y con ?tablero=1 o ?tablero=2. Es la MISMA
   partida de siempre —el reloj que lleva la base, el «Estoy listo», las
   pre-jugadas, el tablero accesible, el recuadro para escribir la jugada y la
   voz—, y se juega en cualquiera de los dos marcos. Rehacer el juego acá era
   otra copia, y la del reloj es justo la que no se puede tener dos veces (lo
   mismo que decidió la clase en vivo, ver «Las partidas entre alumnos, dentro
   de la clase» en docs/decisiones/clase-en-vivo.md).

   Lo propio de esta página es lo que junta las dos: quién juega con qué color
   en cada tablero, cómo va cada una y el marcador combinado (1½–½). Cada
   marco le cuenta cómo va con postMessage (avisarALaDoble en js/estandar.js),
   solo desde este mismo origen y solo de uno de sus dos marcos.

   Ver «Partida doble: dos partidas a la vez contra la misma persona» en
   docs/decisiones/juegos-y-torneos.md. */

window.PartidaDoble = (function () {
    "use strict";

    /* Los puntos de cada uno en las salas terminadas: 1 la ganada, ½ las
       tablas. Una terminada sin resultado (la terminó el profe) no reparte. */
    function marcador(salas, a, b) {
        const puntos = { [a]: 0, [b]: 0 };
        let terminadas = 0;
        (salas || []).forEach((s) => {
            if (!s || s.status !== "finished") return;
            terminadas += 1;
            if (s.result === "draw") { puntos[s.white_id] += 0.5; puntos[s.black_id] += 0.5; }
            else if (s.result === "white") puntos[s.white_id] += 1;
            else if (s.result === "black") puntos[s.black_id] += 1;
        });
        return { a: puntos[a], b: puntos[b], terminadas: terminadas };
    }

    // 1.5 → «1½», 0.5 → «½», 0 → «0».
    function formatoPuntos(n) {
        const entero = Math.floor(n);
        const medio = n - entero >= 0.5;
        if (!medio) return String(entero);
        return (entero ? String(entero) : "") + "½";
    }
    // Para la voz: «1½» se lee mal; «1 y medio».
    function puntosDichos(n) {
        const entero = Math.floor(n);
        const medio = n - entero >= 0.5;
        if (!medio) return String(entero);
        return entero ? entero + " y medio" : "medio";
    }

    return { marcador: marcador, formatoPuntos: formatoPuntos, puntosDichos: puntosDichos };
})();

(function () {
    "use strict";
    const ROOM_ID = new URLSearchParams(window.location.search).get("room");
    const COLUMNAS = "id, variant, status, result, white_id, black_id, doble_de";
    const nombres = {};
    let yo = null;
    let tableros = [];      // [{ n: "1", sala, marco }], el 1 es donde juego con blancas
    let a = null, b = null; // los dos que juegan: yo primero si juego
    let ultimoMarcadorDicho = "";

    const $ = (id) => document.getElementById(id);
    const nombre = (id) => nombres[id] || "Alguien";

    function error(texto) {
        $("loading").classList.add("hidden");
        $("error-text").textContent = texto;
        $("error-state").classList.remove("hidden");
    }

    function quienJuega(sala) {
        if (yo === sala.white_id) return "Juegas con blancas contra " + nombre(sala.black_id) + ".";
        if (yo === sala.black_id) return "Juegas con negras contra " + nombre(sala.white_id) + ".";
        return nombre(sala.white_id) + " con blancas, " + nombre(sala.black_id) + " con negras.";
    }

    function comoVa(sala) {
        if (sala.status === "finished") {
            if (sala.result === "draw") return "Terminó en tablas.";
            if (sala.result === "white") return "Ganó " + nombre(sala.white_id) + " (blancas).";
            if (sala.result === "black") return "Ganó " + nombre(sala.black_id) + " (negras).";
            return "Terminada sin ganador.";
        }
        if (!sala.turno) return "Esperando a que los dos estén listos.";
        const quien = sala.turno === "w" ? sala.white_id : sala.black_id;
        if (quien === yo) return "Es tu turno.";
        return "Le toca a " + nombre(quien) + ".";
    }

    function pintar() {
        tableros.forEach((t) => {
            $("doble-quien-" + t.n).textContent = quienJuega(t.sala);
            $("doble-como-" + t.n).textContent = comoVa(t.sala);
        });
        const m = PartidaDoble.marcador(tableros.map((t) => t.sala), a, b);
        $("doble-marcador").textContent = nombre(a) + " " + PartidaDoble.formatoPuntos(m.a) + " – " + PartidaDoble.formatoPuntos(m.b) + " " + nombre(b);
        const fin = m.terminadas === 2;
        $("doble-marcador-nota").textContent = fin
            ? "Terminaron las dos partidas."
            : m.terminadas === 1 ? "Terminó una de las dos; la otra sigue." : "Se juegan las dos a la vez.";
        /* Lo que se anuncia es el marcador cuando cambia (una partida que
           termina), no cada jugada: las jugadas ya las dice cada tablero. */
        const dicho = m.terminadas
            ? (fin ? "Terminaron las dos partidas. " : "Terminó una partida. ") + "Marcador: " + nombre(a) + " " + PartidaDoble.puntosDichos(m.a) + ", " + nombre(b) + " " + PartidaDoble.puntosDichos(m.b) + "."
            : "";
        if (dicho && dicho !== ultimoMarcadorDicho) {
            ultimoMarcadorDicho = dicho;
            const viva = $("doble-anuncio");
            viva.textContent = "";
            setTimeout(() => { viva.textContent = dicho; }, 60);
        }
    }

    /* El marco crece con lo que tiene adentro (es del mismo origen): sin esto
       quedaba una barra de desplazamiento dentro de cada tablero. */
    function ajustarAlto(marco) {
        const medir = () => {
            try {
                const doc = marco.contentDocument;
                if (!doc || !doc.documentElement) return;
                marco.style.height = Math.max(400, doc.documentElement.scrollHeight) + "px";
            } catch (e) {}
        };
        marco.addEventListener("load", () => {
            medir();
            try {
                const doc = marco.contentDocument;
                if (window.ResizeObserver && doc && doc.body) new ResizeObserver(medir).observe(doc.body);
            } catch (e) {}
        });
    }

    // «Ir al tablero 2»: el foco va a la casilla enfocable del tablero de adentro.
    function enfocarTablero(marco) {
        try {
            const doc = marco.contentDocument;
            const destino = doc && (doc.querySelector('#board [tabindex="0"]') || doc.getElementById("board"));
            marco.focus();
            if (destino) destino.focus();
            marco.scrollIntoView({ block: "start" });
        } catch (e) { marco.focus(); }
    }

    // Cómo va cada tablero lo cuenta su marco (avisarALaDoble en js/estandar.js).
    window.addEventListener("message", (ev) => {
        if (ev.origin !== window.location.origin) return;
        const d = ev.data;
        if (!d || d.fuente !== "partida-doble") return;
        const t = tableros.find((x) => x.marco.contentWindow === ev.source && x.sala.id === d.room);
        if (!t) return;
        t.sala = Object.assign({}, t.sala, { status: d.status, result: d.result, turno: d.turno });
        pintar();
    });

    async function init() {
        const { data } = await sb.auth.getSession();
        const session = data && data.session;
        if (!session) { window.location.href = "login.html"; return; }
        yo = session.user.id;
        if (!ROOM_ID) { error("Falta indicar qué partida abrir. Vuelve a Competir y entra desde ahí."); return; }

        const { data: sala, error: e1 } = await sb.from("game_rooms").select(COLUMNAS).eq("id", ROOM_ID).maybeSingle();
        if (e1 || !sala) { error("No se encontró esa partida — puede que ya se haya eliminado."); return; }
        // Una sala sola (o una doble a la que le borraron la pareja) se juega en su página.
        if (!sala.doble_de) { window.location.replace("estandar.html?room=" + encodeURIComponent(ROOM_ID)); return; }
        const { data: pareja } = await sb.from("game_rooms").select(COLUMNAS).eq("id", sala.doble_de).maybeSingle();
        if (!pareja) { window.location.replace("estandar.html?room=" + encodeURIComponent(ROOM_ID)); return; }

        const { data: gente } = await sb.rpc("nombres_de_jugadores", { p_ids: [sala.white_id, sala.black_id] });
        (gente || []).forEach((p) => { nombres[p.id] = p.nombre; });

        // El tablero 1 es el que juego con blancas; a quien mira, el de la sala abierta.
        const juego = yo === sala.white_id || yo === sala.black_id;
        const primera = juego ? (sala.white_id === yo ? sala : pareja) : sala;
        const segunda = primera === sala ? pareja : sala;
        a = juego ? yo : sala.white_id;
        b = sala.white_id === a ? sala.black_id : sala.white_id;

        tableros = [primera, segunda].map((s, i) => ({ n: String(i + 1), sala: Object.assign({}, s), marco: $("doble-marco-" + (i + 1)) }));
        tableros.forEach((t) => {
            t.marco.title = "Tablero " + t.n + ": " + quienJuega(t.sala);
            ajustarAlto(t.marco);
            t.marco.src = "estandar.html?room=" + encodeURIComponent(t.sala.id) + "&en-clase=1&tablero=" + t.n;
            $("doble-ir-" + t.n).addEventListener("click", () => enfocarTablero(t.marco));
        });
        pintar();
        $("loading").classList.add("hidden");
        $("app").classList.remove("hidden");
    }
    init();
})();

/*! rev bfb5bbb0d2d82f9f */
