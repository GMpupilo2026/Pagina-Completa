/* Una partida LARGA para probar la planilla que sigue en otra hoja (más de 60 jugadas): 126 medias
 * jugadas legales que elige chess.js desde la posición inicial, siempre las mismas (la cuenta es fija,
 * no es al azar). No importa que sean buenas jugadas: importa que sean legales y que pasen de la
 * jugada 60, donde se acaba la planilla. Nada se inventa a mano: cada jugada sale de chess.js.
 *
 * partidaLarga(Chess, medias = 126) → { sanes, fen, hoja1, hoja2 }: las jugadas, la posición final y
 * lo que va escrito en la planilla 1 (jugadas 1 a 60) y en la planilla 2 (de la 61 en adelante).
 * La usan verificar-planilla-reconstruir.js, verificar-pareo-planilla.js y
 * verificar-centroamericano-mesas-pagina.js. */
"use strict";

function partidaLarga(Chess, medias) {
    const total = medias || 126;
    const g = new Chess();
    let semilla = 20261122;
    while (g.history().length < total) {
        // Sin jugadas que terminen la partida; sin capturas, jaques ni coronaciones (se anotan de varias formas), y sin
        // jugadas de rey ni de torre: «R» es la torre en inglés y el rey en español, y el lector acepta los dos idiomas,
        // así que «Re2» escrito sin más contexto se puede leer de dos maneras. Aquí se prueba el paso de una planilla a
        // la otra, no esa duda.
        const todas = g.moves().filter((san) => { g.move(san); const fin = g.game_over(); g.undo(); return !fin; });
        const sirven = todas.filter((san) => !/[x+#=]/.test(san) && !/^[KRO]/.test(san));
        const de = sirven.length ? sirven : todas;
        semilla = (semilla * 1103515245 + 12345) % 2147483648;
        g.move(de[semilla % de.length]);
    }
    const sanes = g.history();
    return { sanes, fen: g.fen(), hoja1: sanes.slice(0, 120), hoja2: sanes.slice(120) };
}

module.exports = { partidaLarga };

/*! rev bfb5bbb0d2d82f9f */
