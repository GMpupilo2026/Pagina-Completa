/* Las partidas entre alumnos de la clase en vivo, y el reloj de la práctica
 * contra el motor: lo que no depende de la página.
 *
 * Las partidas son las de siempre (`game_rooms`, variante estándar, en
 * estandar.html): mismo reloj que valida el servidor y mismo aviso de pareo
 * que llega a cualquier página (js/juego-aviso.js). Lo nuevo es armarlas de a
 * muchas con un clic, desde la posición de la clase si se quiere, y que queden
 * ligadas a la clase (game_rooms.class_session_id, lo pone un trigger).
 *
 * El reloj de la práctica es otra cosa: es contra una máquina, lo lleva el
 * navegador del alumno y solo sirve para entrenar el manejo del tiempo.
 */
window.PartidasClase = (function () {
    const RITMOS = [
        { inicial: 180, incremento: 2, texto: "3 + 2" },
        { inicial: 300, incremento: 3, texto: "5 + 3" },
        { inicial: 600, incremento: 5, texto: "10 + 5" },
        { inicial: 900, incremento: 10, texto: "15 + 10" },
    ];

    const RELOJES_PRACTICA = [
        { segundos: null, texto: "Sin reloj" },
        { segundos: 30, texto: "30 segundos" },
        { segundos: 60, texto: "1 minuto" },
        { segundos: 180, texto: "3 minutos" },
        { segundos: 300, texto: "5 minutos" },
        { segundos: 600, texto: "10 minutos" },
    ];

    /* Parejas al azar, con el color también al azar. Con un número impar,
       uno queda sin pareja y se dice quién: no se lo deja fuera callado.
       `azar` es inyectable para que la prueba sea repetible. */
    function emparejar(ids, azar) {
        const r = azar || Math.random;
        const lista = ids.slice();
        for (let i = lista.length - 1; i > 0; i--) {
            const j = Math.floor(r() * (i + 1));
            [lista[i], lista[j]] = [lista[j], lista[i]];
        }
        const parejas = [];
        for (let i = 0; i + 1 < lista.length; i += 2) {
            const a = lista[i], b = lista[i + 1];
            parejas.push(r() < 0.5 ? { blancas: a, negras: b } : { blancas: b, negras: a });
        }
        return { parejas, sobra: lista.length % 2 ? lista[lista.length - 1] : null };
    }

    // Ventaja en material de una posición (positivo = blancas arriba), leída
    // directo de la FEN: para decir quién va ganando mientras la partida está
    // en juego no hace falta un motor, solo contar piezas.
    const VALOR_MATERIAL = { p: 1, n: 3, b: 3, r: 5, q: 9 };
    function ventajaDeMaterial(fen) {
        const tablero = (fen || "").split(" ")[0] || "";
        let dif = 0;
        for (const c of tablero) {
            const v = VALOR_MATERIAL[c.toLowerCase()];
            if (!v) continue;
            dif += c === c.toUpperCase() ? v : -v;
        }
        return dif;
    }

    // Cómo va una partida, dicho con los nombres. Mientras está en juego, el
    // color nunca va solo (ver «Ningún color se elige a ojo» en CLAUDE.md): se
    // escribe quién tiene la ventaja y cuánta.
    function estado(room, nombre) {
        const b = nombre(room.white_id), n = nombre(room.black_id);
        if (room.status === "finished" || room.result) {
            if (room.result === "draw") return "Tablas";
            if (room.result === "white") return "Ganó " + b + " (blancas)";
            if (room.result === "black") return "Ganó " + n + " (negras)";
            return "Terminada";
        }
        const jugadas = (room.moves || []).length;
        if (!jugadas) return "Por empezar";
        const dif = ventajaDeMaterial(room.fen);
        const ventaja = dif > 0 ? " · " + b + " +" + dif : dif < 0 ? " · " + n + " +" + (-dif) : "";
        return "En juego · " + jugadas + " jugadas" + ventaja;
    }

    function reloj(ms) {
        const s = Math.max(0, Math.ceil(ms / 1000));
        return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
    }

    /* Los segundos que le quedan a un color (null si la partida no tiene reloj).
       Corre solo el del que mueve, desde la hora en que lo arrancó la base
       (clock_updated_at); antes de que los dos marquen «listo», no corre
       ninguno. `ahoraMs` es la hora del servidor (js/reloj-servidor.js). */
    function relojDe(room, color, ahoraMs) {
        if (!room) return null;
        const base = color === "w" ? room.white_time_left : room.black_time_left;
        if (base === null || base === undefined) return null;
        const turno = (room.fen || "").split(" ")[1];
        const corre = room.status === "playing" && !room.result && room.clock_updated_at && turno === color;
        const pasaron = corre ? Math.max(0, (ahoraMs - Date.parse(room.clock_updated_at)) / 1000) : 0;
        return Math.max(0, Number(base) - pasaron);
    }

    /* A quién le toca responder: al azar, pero entre los conectados que llevan
       MENOS turnos en esta clase. Con el azar puro el mismo alumno sale tres
       veces seguidas y otro nunca; así nadie repite hasta que les toque a
       todos, y quien se conecta tarde (con cero) entra primero. `cuentas` es
       un Map id → veces, armado de clase_elegidos: sobrevive a recargar la
       página. Devuelve null si no hay nadie conectado. */
    function elegirConMenos(conectados, cuentas, azar) {
        if (!conectados.length) return null;
        const veces = (id) => (cuentas && cuentas.get(id)) || 0;
        const minimo = Math.min(...conectados.map(veces));
        const pendientes = conectados.filter((id) => veces(id) === minimo);
        const r = azar || Math.random;
        return pendientes[Math.floor(r() * pendientes.length)];
    }

    /* Ajedrez 960: la fila de atrás sale del número de la posición (0 a 959),
       con la numeración de siempre (la de Scharnagl, la que usan FIDE y
       Lichess): la 518 es la posición normal. Así cada posición se puede
       nombrar («la 734») y repetir, y ninguna se inventa a mano: todas cumplen
       las dos reglas (alfiles en casillas de distinto color, rey entre las
       torres), y verificar-clase-partidas.js las carga las 960 en chess.js. */
    const CABALLOS_960 = ["NNRKR", "NRNKR", "NRKNR", "NRKRN", "RNNKR", "RNKNR", "RNKRN", "RKNNR", "RKNRN", "RKRNN"];
    function filaDe960(numero) {
        let n = numero;
        const fila = new Array(8).fill(null);
        fila[(n % 4) * 2 + 1] = "B"; n = Math.floor(n / 4); // alfil de casillas claras: b, d, f, h
        fila[(n % 4) * 2] = "B"; n = Math.floor(n / 4);     // alfil de casillas oscuras: a, c, e, g
        const libres = () => fila.map((p, i) => (p ? -1 : i)).filter((i) => i >= 0);
        fila[libres()[n % 6]] = "Q"; n = Math.floor(n / 6);
        const resto = CABALLOS_960[n];
        libres().forEach((i, k) => { fila[i] = resto[k]; });
        return fila.join("");
    }

    /* La FEN de una posición 960. Va SIN enroque: la sala de partidas
       (estandar.html, y partida-fin en el servidor) usa chess.js 0.10.3, que
       solo sabe enrocar con el rey en e1 y las torres en a1 y h1. Con los
       derechos puestos, en una posición 960 dejaría hacer enroques que no son
       los del 960 o se rompería; sin ellos, se juega todo lo demás igual. */
    function fen960(numero) {
        const fila = filaDe960(numero);
        return fila.toLowerCase() + "/pppppppp/8/8/8/8/PPPPPPPP/" + fila + " w - - 0 1";
    }

    function azar960(azar) {
        return Math.floor((azar || Math.random)() * 960);
    }

    // El número de la posición 960 de una FEN de arranque, o null si no es una.
    function numeroDe960(fen) {
        const m = /^([rnbqk]{8})\/pppppppp\/8\/8\/8\/8\/PPPPPPPP\/([RNBQK]{8}) w - - 0 1$/.exec(fen || "");
        if (!m || m[1].toUpperCase() !== m[2]) return null;
        for (let i = 0; i < 960; i++) if (filaDe960(i) === m[2]) return i;
        return null;
    }

    return { RITMOS, RELOJES_PRACTICA, emparejar, estado, reloj, elegirConMenos, ventajaDeMaterial, relojDe,
        filaDe960, fen960, azar960, numeroDe960 };
})();

/*! rev bfb5bbb0d2d82f9f */
