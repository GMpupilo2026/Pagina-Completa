/* El banco grande: más ejercicios a la altura del alumno (Ejercicios por tema).

   La página trabaja con entreno/data/temas.json: unos 100 ejercicios por
   tema, y de 2000 para arriba unos 13 por tema. Al alumno fuerte se le
   acababan los de su nivel y le empezaban a salir los fáciles. La tabla
   «Ejercicios Lichess» de Supabase tiene 343 mil (CC0) y la página no la
   usaba. Acá se le piden, por tema y por tramo de rating, cuando en el tema
   ya no queda ninguno a su altura. Ver «El banco grande: ejercicios a tu
   nivel sin tope» en docs/decisiones/entrenamiento.md.

   - `ventana(nivel, opciones)`: el tramo de rating de un escalón del selector
     de dificultad: desde ese escalón hasta el siguiente.
   - `convertir(fila, Chess)`: una fila de Lichess (FEN antes de la jugada del
     rival, Moves en UCI) al formato de la página. Se REPRODUCE con chess.js:
     si una jugada no es legal, o el ejercicio dice ser de mate y no termina
     en mate, se descarta. Ninguna posición se da por buena sin comprobar. Es
     la misma cuenta de entreno/data/construir_temas.py.
   - `pedir(sb, tema, desde, hasta, cuantos)`: una tanda sorteada de la base
     (public.ejercicios_a_mi_nivel). Sin conexión o con error devuelve [] y la
     página sigue como antes, con lo que trae temas.json.
   - `porId(sb, ids)`: esos ejercicios, por su id: los del banco que quedaron
     en «Repasar fallados» no están en temas.json y hay que volver a traerlos. */
(function (raiz, fabrica) {
    "use strict";
    const api = fabrica();
    if (typeof module === "object" && module.exports) module.exports = api;
    else raiz.BancoGrande = api;
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const TABLA = "Ejercicios Lichess";
    const TECHO = 3400;            // ningún ejercicio de Lichess llega ahí
    const POR_TANDA = 20;
    const ID_DE_LICHESS = /^[0-9A-Za-z]{5}$/;

    /* «Mezcla equilibrada» no es un tema de Lichess: es cualquiera. */
    function temaDeLichess(tema) {
        return tema === "mix" ? null : tema;
    }

    function ventana(nivel, opciones) {
        const ops = (opciones || []).slice().sort((a, b) => a - b);
        const siguiente = ops.find((o) => o > nivel);
        return [nivel || 0, siguiente === undefined ? TECHO : siguiente];
    }

    function convertir(fila, Chess) {
        try {
            const ucis = String(fila.moves || "").trim().split(/\s+/);
            if (ucis.length < 2) return null;
            const juego = new Chess(fila.fen);
            const jugar = (uci) => juego.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
            if (!jugar(ucis[0])) return null;              // la jugada del rival
            const fen = juego.fen();
            const solucion = [];
            for (let i = 1; i < ucis.length; i++) {
                const m = jugar(ucis[i]);
                if (!m) return null;
                solucion.push(m.san);
            }
            const temas = String(fila.themes || "").trim().split(/\s+/).filter(Boolean);
            const mate = juego.in_checkmate();
            if (temas.includes("mate") && !mate) return null;
            const rating = Number(fila.rating);
            if (!Number.isFinite(rating)) return null;
            return { fen, solution: solucion, rating, themes: temas, mate, game: fila.game || "", banco: true };
        } catch (e) { return null; }
    }

    /* Filas de la base -> [{ id, ejercicio }], sin las que no cuadran. */
    function convertirTodas(filas, Chess) {
        const lista = [];
        (filas || []).forEach((f) => {
            const ejercicio = f && f.id ? convertir(f, Chess) : null;
            if (ejercicio) lista.push({ id: String(f.id), ejercicio });
        });
        return lista;
    }

    async function pedir(sb, tema, desde, hasta, cuantos) {
        try {
            const { data, error } = await sb.rpc("ejercicios_a_mi_nivel", {
                p_tema: temaDeLichess(tema), p_desde: desde, p_hasta: hasta, p_cuantos: cuantos || POR_TANDA,
            });
            if (error || !Array.isArray(data)) return [];
            return data;
        } catch (e) { return []; }
    }

    async function porId(sb, ids) {
        const lista = (ids || []).filter((id) => ID_DE_LICHESS.test(id)).slice(0, 200);
        if (!lista.length) return [];
        try {
            const { data, error } = await sb.from(TABLA)
                .select("PuzzleId,FEN,Moves,Rating,Themes,GameUrl").in("PuzzleId", lista);
            if (error || !Array.isArray(data)) return [];
            return data.map((f) => ({ id: f.PuzzleId, fen: f.FEN, moves: f.Moves, rating: f.Rating, themes: f.Themes, game: f.GameUrl }));
        } catch (e) { return []; }
    }

    return { ventana, convertir, convertirTodas, pedir, porId, temaDeLichess, TECHO, POR_TANDA };
});

/*! rev bfb5bbb0d2d82f9f */
