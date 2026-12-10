/* Los tableros USB de «Transmitir sin LiveChess», en la forma que lee la Mesa
   del árbitro: una fila por tablero, con la partida como la da LiveChess
   («e4 5398»: la jugada y el reloj de quien jugó, en segundos), para que la
   pantalla del encargado de transmisión (js/centroamericano-transmision.js)
   le ponga los mismos avisos que a un tablero de LiveChess.

   Parte pura (sin DOM ni red): la usan js/pareo-dgt-mesa.js en la página y
   herramientas/verificar-mesa-dgt-usb.js con node.

   DgtMesa.jugadasLc(jugadas, tiempos)        → ["e4 5398", "e5", …]
   DgtMesa.relojLc(reloj, blancasA, hora)     → { blancas, negras, corre, hora } o null
   DgtMesa.fila({ dir, tnr, categoria, ronda, mesa, blancas, negras,
                  jugadas, tiempos, resultado, reloj, blancasA,
                  sinSenal, trabada, hora })     → la fila para centroamericano_dgt_publicar
   DgtMesa.firma(filas)                       → cambia solo si algo de las filas cambió

   Ver «Los tableros USB en la Mesa del árbitro» en docs/decisiones/juegos-y-torneos.md. */
(function (raiz) {
    "use strict";

    const MAX_JUGADAS = 700;   // como la Edge Function con LiveChess

    function jugadasLc(jugadas, tiempos) {
        return (jugadas || []).slice(0, MAX_JUGADAS).map((san, i) => {
            const t = tiempos && tiempos[i];
            return typeof t === "number" && isFinite(t) && t >= 0 ? san + " " + Math.round(t) : String(san);
        });
    }

    // El reloj DGT 3000 dice izquierda y derecha; LiveChess, blancas y negras.
    // Sin saber todavía de qué lado juegan las blancas, no hay reloj que dar.
    function relojLc(r, blancasA, hora) {
        if (!r || !r.izquierda || !r.derecha || (blancasA !== "izquierda" && blancasA !== "derecha")) return null;
        const negrasA = blancasA === "izquierda" ? "derecha" : "izquierda";
        const corre = r.corriendo && r.turno ? (r.turno === blancasA ? "blancas" : "negras") : null;
        return { blancas: r[blancasA].segundos, negras: r[negrasA].segundos, corre, hora: hora || null,
            bandera: r[blancasA].bandera ? "blancas" : r[negrasA].bandera ? "negras" : null };
    }

    const texto = (x, n) => String(x == null ? "" : x).trim().slice(0, n);

    function fila(d) {
        return {
            tablero: Number(d.dir),
            tnr: texto(d.tnr, 40),
            categoria: texto(d.categoria, 120) || "Sin nombre",
            ronda: Number(d.ronda) || 0,
            mesa: Number(d.mesa) || 0,
            blancas: texto(d.blancas, 120),
            negras: texto(d.negras, 120),
            partida: {
                resultado: d.resultado && d.resultado !== "*" ? d.resultado : null,
                reloj: relojLc(d.reloj, d.blancasA, d.hora),
                jugadas: jugadasLc(d.jugadas, d.tiempos),
                sin_senal: !!d.sinSenal,
                trabada: !!d.trabada,
                // Qué se jugó según las piezas (DgtLector.jugadaProbable), solo con la partida trabada.
                trabada_jugada: d.trabada && d.trabadaJugada ? texto(d.trabadaJugada, 400) : null,
            },
        };
    }

    // La hora del reloj cambia en cada lectura: no cuenta para decidir si hay
    // algo nuevo que publicar (los segundos sí, que van en blancas/negras).
    function firma(filas) {
        return JSON.stringify((filas || []).map((f) => {
            const p = Object.assign({}, f.partida, { reloj: f.partida && f.partida.reloj ? Object.assign({}, f.partida.reloj, { hora: 0 }) : null });
            return Object.assign({}, f, { partida: p });
        }));
    }

    const api = { jugadasLc, relojLc, fila, firma };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else raiz.DgtMesa = api;
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
