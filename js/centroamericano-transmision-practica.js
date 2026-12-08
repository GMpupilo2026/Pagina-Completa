/* ===== Mesa del árbitro — la práctica del encargado de transmisión: tableros simulados que se juegan solos =====
 *
 * Para practicar antes de un evento, sin tableros electrónicos: tres categorías de práctica cuyos tableros avanzan
 * solos y, de a uno, van llegando a cada aviso de la pantalla de transmisión (rojos y ámbar). Arma EXACTAMENTE lo que
 * contesta la Edge Function centroamericano-transmision en «leer», así que los avisos los calcula la misma pantalla
 * (js/centroamericano-transmision.js) con sus mismas reglas: se practica la pantalla de verdad.
 *
 * Ninguna posición se inventa: las jugadas están aquí, una por una, y verificar-centroamericano-transmision.js las pasa
 * por chess.js (todas legales, salvo la imposible, que es la única que se busca), comprueba que cada tablero termina
 * en su aviso y que la triple, la quíntuple y el ahogado lo son de verdad. Los jugadores no existen.
 *
 * En la práctica NADA sale de la pantalla: «Ya lo revisé», «Cambiar jugadores» y «Avisar al árbitro» se quedan aquí.
 * Ver «La práctica de transmisión y de Fair Play» en docs/decisiones/juegos-y-torneos.md.
 *
 *   CentroamericanoTransmisionPractica.datos(inicio, ahora, cambios?)  → la respuesta de «leer» a la hora `ahora`
 *   CentroamericanoTransmisionPractica.reasignar(cambios, inicio, ahora, tnr, tablero, mesa|null, intercambiar)
 *   CentroamericanoTransmisionPractica.ESCENARIOS, DURACION_MS, PASO_MS
 */
(function (raiz) {
    "use strict";

    const PASO_MS = 4000;                // una jugada cada 4 s (en segundos enteros: LiveChess manda lo pensado sin decimales)
    const RITMO = { texto: "90 min + 30 s", base: 5400, inc: 30 };
    const ARBITRO = "Árbitro de práctica";

    // Las partidas (en inglés, para chess.js; la pantalla las pasa a la planilla de Costa Rica).
    const RUY = ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Ba4", "Nf6", "O-O", "Be7", "Re1", "b5", "Bb3", "d6", "c3", "O-O", "h3", "Na5", "Bc2", "c5",
        "d4", "Qc7", "Nbd2", "Bd7", "Nf1", "Rfe8", "Ng3", "g6", "Bg5", "Bf8", "Qd2", "Bg7", "Bh6", "Bh8", "Bg5", "Bg7", "Bh6", "Bh8", "Bg5", "Bg7"];
    const QUINTUPLE = RUY.concat(["Bh6", "Bh8", "Bg5", "Bg7", "Bh6", "Bh8", "Bg5", "Bg7"]);
    const PASTOR = ["e4", "e5", "Bc4", "Nc6", "Qh5", "Nf6", "Qxf7#"];
    const IMPOSIBLE = ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Ba4", "Nf6", "O-O", "Be7", "Re1", "b5", "Bb3", "d6", "Ke3", "h6"];
    const DAMA = ["d4", "d5", "c4", "e6", "Nc3", "Nf6", "Bg5", "Be7", "e3", "O-O", "Nf3", "Nbd7", "Rc1", "c6", "Bd3", "dxc4", "Bxc4", "Nd5", "Bxe7", "Qxe7",
        "O-O", "Nxc3", "Rxc3", "e5", "Qc2", "exd4", "exd4"];
    const SICILIANA = ["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3", "a6", "Be3", "e5", "Nb3", "Be6", "f3", "Be7", "Qd2", "O-O", "O-O-O", "Nbd7",
        "g4", "b5", "g5", "Nh5"];
    // El ahogado más corto conocido (Sam Loyd): 10. De6 y las negras no tienen jugada.
    const AHOGADO = ["e3", "a5", "Qh5", "Ra6", "Qxa5", "h5", "h4", "Rah6", "Qxc7", "f6", "Qxd7+", "Kf7", "Qxb7", "Qd3", "Qxb8", "Qh7", "Qxc8", "Kg6", "Qe6"];

    const CATEGORIAS = [
        { tnr: "practica-a", nombre: "Práctica · Sub-14", desde: 0 },
        { tnr: "practica-b", nombre: "Práctica · Sub-18", desde: 0 },
        { tnr: "practica-c", nombre: "Práctica · Sub-10", desde: 225, sin_pareo: true, tableros: 3 },
    ];
    const JUGADORES = {
        "practica-a": [["Sofía Araya", "Mateo Quesada"], ["Valeria Solís", "Daniel Rojas"], ["Camila Vargas", "Santiago Mora"], ["Isabella Chaves", "Sebastián Jiménez"],
            ["Luciana Castro", "Emiliano Brenes"], ["Mariana Ulate", "Tomás Salazar"], ["Gabriela Monge", "Joaquín Ramírez"], ["Victoria Cordero", "Andrés Navarro"]],
        "practica-b": [["Paula Zúñiga", "Diego Campos"], ["Andrea Herrera", "Felipe Calderón"], ["Natalia Porras", "Gabriel Montero"], ["Daniela Villalobos", "Samuel Murillo"],
            ["Fernanda Arias", "Ricardo Esquivel"], ["Lucía Fallas", "Martín Alfaro"], ["María José Soto", "Pablo Cerdas"], ["Ximena Badilla", "Ignacio Ugalde"],
            ["Renata Picado", "Alejandro Barrantes"], ["Elena Sandí", "Julián Mena"], ["Carolina León", "Esteban Granados"]],
        "practica-c": [["Ana Lucía Vega", "Rodrigo Pacheco"], ["Emma Segura", "Lucas Chacón"], ["Abril Arce", "Thiago Bolaños"]],
    };

    // Cada tablero: qué aviso practica, sus jugadas, cuántas se ven al empezar (`desde`), a los cuántos segundos empieza a
    // avanzar (`espera`) y, si hace falta, cuándo aparece la partida (`aparece`) y qué pasa al terminar (`fin`).
    // Ordenados para que los avisos lleguen de a uno, a lo largo de unos 7 minutos.
    const ESCENARIOS = [
        { tnr: "practica-a", tablero: 1, que: "normal", aviso: null, sans: RUY.slice(0, 26), desde: 12, espera: 0, lento: 3 },
        { tnr: "practica-a", tablero: 2, que: "mate", aviso: "mate", sans: PASTOR, desde: 3, espera: 20 },
        { tnr: "practica-a", tablero: 3, que: "triple", aviso: "triple", sans: RUY, desde: 32, espera: 40 },
        { tnr: "practica-a", tablero: 4, que: "imposible", aviso: "ilegal", sans: IMPOSIBLE, desde: 12, espera: 80 },
        { tnr: "practica-a", tablero: 5, que: "no registrada", aviso: "reloj_no_coincide", sans: DAMA.slice(0, 8), desde: 4, espera: 90, fin: "noregistrada" },
        { tnr: "practica-a", tablero: 6, que: "dejó de transmitir", aviso: "desconectado", sans: SICILIANA.slice(0, 18), desde: 12, espera: 120, fin: "desconectado" },
        { tnr: "practica-a", tablero: 7, que: "quíntuple", aviso: "quintuple", sans: QUINTUPLE, desde: 34, espera: 360 },
        { tnr: "practica-a", tablero: 8, que: "ahogado", aviso: "ahogado", sans: AHOGADO, desde: 15, espera: 420 },
        { tnr: "practica-b", tablero: 1, que: "cambiaron de tablero", aviso: "nombres", sans: DAMA.slice(0, 14), desde: 8, espera: 0, lento: 3, lc: { mesa: 2, desde: 160 } },
        { tnr: "practica-b", tablero: 2, que: "cambiaron de tablero", aviso: "nombres", sans: SICILIANA.slice(0, 14), desde: 8, espera: 0, lento: 3, lc: { mesa: 1, desde: 160 } },
        { tnr: "practica-b", tablero: 3, que: "colores al revés", aviso: "al_reves", sans: RUY.slice(0, 16), desde: 10, espera: 0, lento: 3, lc: { mesa: 3, reves: true, desde: 200 } },
        { tnr: "practica-b", tablero: 4, que: "reloj detenido", aviso: "reloj_detenido", sans: DAMA.slice(0, 16), desde: 16, espera: 30, fin: "detenido" },
        { tnr: "practica-b", tablero: 5, que: "bandera", aviso: "bandera", sans: SICILIANA.slice(0, 20), desde: 20, espera: 0, gasto: (i) => (i % 2 === 0 ? 600 : 60) },
        { tnr: "practica-b", tablero: 6, que: "sin reloj", aviso: "reloj_apagado", sans: RUY.slice(0, 12), desde: 0, espera: 180, sinReloj: true },
        { tnr: "practica-b", tablero: 7, que: "reloj mal configurado", aviso: "reloj_config", sans: DAMA.slice(0, 12), desde: 2, espera: 230, inc: 0 },
        { tnr: "practica-b", tablero: 8, que: "resultado distinto", aviso: "resultado_distinto", sans: SICILIANA, desde: 20, espera: 260, fin: "resultado_distinto" },
        { tnr: "practica-b", tablero: 9, que: "sigue transmitiendo", aviso: "sigue_transmitiendo", sans: DAMA, desde: 23, espera: 290, fin: "sigue" },
        { tnr: "practica-b", tablero: 10, que: "jugadas de otra partida", aviso: "vieja", sans: RUY.slice(0, 18), desde: 18, espera: 0, aparece: 320, gasto: (i) => (i === 1 ? 11 * 3600 : 20) },
        { tnr: "practica-b", tablero: 11, que: "sin jugadas", aviso: "sin_jugadas", sans: [], desde: 0, espera: 0, aparece: 340 },
    ];
    const DURACION_MS = 440 * 1000;      // el último aviso llega antes de esto

    const nombreMesa = (tnr, mesa) => (JUGADORES[tnr] || [])[mesa - 1] || ["—", "—"];
    const mesasDe = (tnr) => (JUGADORES[tnr] || []).map((p, i) => ({ mesa: i + 1, blancas: p[0], negras: p[1] }));

    // La partida de un tablero a la hora `ahora` (o null si todavía no aparece), con la forma de LiveChess.
    function partidaDe(e, inicio, ahora) {
        const seg = (ahora - inicio) / 1000;
        if (e.aparece != null && seg < e.aparece) return { partida: null, terminada: false };
        const T0 = inicio + (e.aparece || 0) * 1000;
        // Cuántas se ven: las de antes y, desde `espera`, una cada PASO_MS (o cada `lento` pasos, si va lento).
        const paso = PASO_MS * (e.lento || 1);
        const n = Math.min(e.sans.length, e.desde + (seg >= e.espera ? Math.floor((ahora - inicio - e.espera * 1000) / paso) : 0));
        // Una que empieza sin jugadas no está en la transmisión hasta su primera jugada (si no, saldría «Sin jugadas»).
        if (e.desde === 0 && e.sans.length && n === 0) return { partida: null, terminada: false };
        // Las de antes ya se jugaron: la última, justo antes de empezar.
        const gastoAntes = e.gasto || ((i) => (i === 0 ? 0 : 20));
        const gastos = [];
        for (let i = 0; i < n; i++) {
            if (i < e.desde) gastos.push(i === 0 ? 0 : gastoAntes(i));
            else gastos.push(i === e.desde ? Math.round((e.espera * 1000 + paso) / 1000 + (e.desde ? 2 : 0)) : paso / 1000);
        }
        const antes = gastos.slice(1, Math.min(n, e.desde)).reduce((s, x) => s + x, 0);
        const primera = e.desde ? T0 - 2000 - antes * 1000 : T0 + e.espera * 1000 + paso;
        const inc = e.inc != null ? e.inc : RITMO.inc;
        const rel = { blancas: RITMO.base, negras: RITMO.base };
        let ms = primera;
        const jugadas = e.sans.slice(0, n).map((s, i) => {
            const color = i % 2 === 0 ? "blancas" : "negras";
            if (i > 0) ms += gastos[i] * 1000;
            if (i > 1) rel[color] = rel[color] - gastos[i] + inc;
            return e.sinReloj ? s + " +" + gastos[i] : s + " " + Math.round(rel[color]) + "+" + gastos[i];
        });
        const terminada = n === e.sans.length && (e.sans.length > 0);
        const ultMs = n ? ms : T0;
        const turno = n % 2 === 0 ? "blancas" : "negras";
        let reloj = e.sinReloj ? null : { blancas: Math.round(rel.blancas), negras: Math.round(rel.negras), corre: turno, hora: ultMs };
        let live = true, resultado = null;
        if (terminada && e.fin === "noregistrada") reloj = Object.assign(reloj, { corre: turno === "blancas" ? "negras" : "blancas", hora: ultMs + 1000 });
        if (terminada && e.fin === "detenido") reloj = Object.assign(reloj, { corre: null });
        if (terminada && e.fin === "desconectado") live = false;
        if (terminada && e.fin === "resultado_distinto") { live = false; resultado = "1-0"; }
        if (terminada && (PASTOR === e.sans || AHOGADO === e.sans) && reloj) reloj = Object.assign(reloj, { corre: null });
        return { partida: { live, serial: "PRACTICA-" + e.tnr.slice(-1).toUpperCase() + e.tablero, resultado, primera: n || e.sans.length ? primera : null, reloj, jugadas }, terminada };
    }

    // Qué mesa se juega en cada tablero: la que se eligió con «Cambiar jugadores», o la del mismo número (como la función).
    function mesaDelTablero(tnr, tablero, cambios) {
        const propios = [...(cambios || new Map()).entries()].filter(([k]) => k.startsWith(tnr + "|"));
        const c = propios.find(([k]) => Number(k.split("|")[1]) === tablero);
        if (c) return { mesa: c[1], cambiado: true };
        if (propios.some(([, m]) => m === tablero)) return { mesa: null, cambiado: false };
        return { mesa: tablero, cambiado: false };
    }

    function datos(inicio, ahora, cambios) {
        cambios = cambios || new Map();
        const seg = (ahora - inicio) / 1000;
        const categorias = CATEGORIAS.filter((c) => seg >= c.desde).map((c) => {
            const mesas_cr = mesasDe(c.tnr);
            const base = { tnr: c.tnr, nombre: c.nombre, ronda: 1, leida_cr: new Date(ahora).toISOString(), mesas_cr, ritmo: RITMO };
            if (c.sin_pareo) {
                return Object.assign(base, { sin_pareo: true, ronda_lc: { partidas: 0, en_vivo: 0 },
                    tableros: Array.from({ length: c.tableros }, (_, i) => ({ tablero: i + 1, cr: crDe(c.tnr, i + 1, cambios, null), cambio: null, lc: null, coincide: false, al_reves: false, en_otra_mesa: null, partida: null })) });
            }
            const tableros = ESCENARIOS.filter((e) => e.tnr === c.tnr).map((e) => {
                const { partida, terminada } = partidaDe(e, inicio, ahora);
                const pLc = e.lc && seg >= e.lc.desde ? nombreMesa(c.tnr, e.lc.mesa) : nombreMesa(c.tnr, e.tablero);
                const lc = { blancas: e.lc && e.lc.reves && seg >= e.lc.desde ? pLc[1] : pLc[0], negras: e.lc && e.lc.reves && seg >= e.lc.desde ? pLc[0] : pLc[1],
                    resultado: partida && partida.resultado, live: !!(partida && partida.live) };
                const cr = crDe(c.tnr, e.tablero, cambios, terminada && e.fin === "resultado_distinto" ? "0-1" : terminada && e.fin === "sigue" ? "½-½" : null);
                const otra = mesas_cr.find((m) => m.blancas === lc.blancas && m.negras === lc.negras);
                const k = mesaDelTablero(c.tnr, e.tablero, cambios);
                return { tablero: e.tablero, cr, cambio: k.cambiado ? { por: "tú (práctica)", actualizado: new Date(cambios.get("@" + c.tnr + "|" + e.tablero) || ahora).toISOString() } : null, lc,
                    coincide: !!(cr && cr.blancas === lc.blancas && cr.negras === lc.negras),
                    al_reves: !!(cr && cr.blancas === lc.negras && cr.negras === lc.blancas),
                    en_otra_mesa: otra && (!cr || otra.mesa !== cr.mesa) ? otra.mesa : null, partida };
            });
            const vivos = tableros.filter((t) => t.partida && t.partida.live).length;
            return Object.assign(base, { sin_pareo: false, ronda_lc: { partidas: tableros.length, en_vivo: vivos }, tableros });
        });
        return { ok: true, practica: true, principal: false, leida: ahora, evento: "Práctica de transmisión", categorias, atendidas: [], avisados: [] };
    }
    function crDe(tnr, tablero, cambios, resultado) {
        const k = mesaDelTablero(tnr, tablero, cambios);
        if (k.mesa == null) return null;
        const p = nombreMesa(tnr, k.mesa);
        return { mesa: k.mesa, blancas: p[0], negras: p[1], resultado, arbitros: [ARBITRO] };
    }

    // «Cambiar jugadores» en la práctica: la misma regla que la acción «reasignar» de la función, sin guardar nada.
    function reasignar(cambios, ahora, tnr, tablero, mesa, intercambiar) {
        const antes = mesaDelTablero(tnr, tablero, cambios).mesa;
        if (mesa == null) {
            cambios.delete(tnr + "|" + tablero);
            return "El tablero " + tablero + " vuelve a la mesa " + tablero + ".";
        }
        const nums = ESCENARIOS.filter((e) => e.tnr === tnr).map((e) => e.tablero);
        const donde = nums.find((n) => n !== tablero && mesaDelTablero(tnr, n, cambios).mesa === mesa);
        for (const [k, m] of [...cambios]) if (k.startsWith(tnr + "|") && m === mesa) cambios.delete(k);
        cambios.set(tnr + "|" + tablero, mesa);
        cambios.set("@" + tnr + "|" + tablero, ahora);
        if (donde != null && intercambiar && antes != null) {
            for (const [k, m] of [...cambios]) if (k.startsWith(tnr + "|") && m === antes && k !== tnr + "|" + tablero) cambios.delete(k);
            cambios.set(tnr + "|" + donde, antes);
            cambios.set("@" + tnr + "|" + donde, ahora);
        }
        // Una mesa que vuelve a su propio tablero no es un cambio.
        for (const [k, m] of [...cambios]) if (!k.startsWith("@") && k.startsWith(tnr + "|") && Number(k.split("|")[1]) === m) cambios.delete(k);
        const p = nombreMesa(tnr, mesa);
        return "Listo: en el tablero " + tablero + " se juega la mesa " + mesa + " (" + p[0] + " – " + p[1] + ")" +
            (donde != null ? (intercambiar && antes != null ? "; en el tablero " + donde + ", la mesa " + antes + "." : "; el tablero " + donde + " queda sin mesa.") : ".");
    }

    const api = { datos, reasignar, ESCENARIOS, CATEGORIAS, DURACION_MS, PASO_MS, RITMO, ARBITRO };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else raiz.CentroamericanoTransmisionPractica = api;
})(typeof self !== "undefined" ? self : this);

/*! rev bfb5bbb0d2d82f9f */
