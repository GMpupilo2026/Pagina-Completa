/* El Elo interno de Ajedrez Integral: uno por modalidad, sin importar el ritmo.

   Lo lleva la BASE (migración *_elo_de_juego.sql): un trigger lo mueve cuando
   una partida de a dos termina, y nadie lo escribe desde afuera. Acá solo se
   pide y se dice, en tres lugares: la página de cada partida (el propio, el
   del rival y cuánto se movió), Competir («Tu Elo», por modalidad, y el
   ranking de cada modalidad) y el informe de cada alumno. Ver «El Elo interno, uno por modalidad» en
   docs/decisiones/juegos-y-torneos.md.

   - `lineaDePartida()` y `resumen()` son puras (se prueban en Node).
   - `enPartida(sb, sala)` se llama al abrir la partida y cada vez que cambia:
     pide el Elo la primera vez y otra vez cuando la partida termina. */
(function (raiz, fabrica) {
    "use strict";
    const api = fabrica();
    if (typeof module === "object" && module.exports) module.exports = api;
    else raiz.EloJuego = api;
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const INICIAL = 1200;
    const PROVISIONAL = 20;   // las primeras 20 partidas mueven mucho (K = 40)

    // El signo de verdad (−, no -). Un cambio de cero se dice: «(=)».
    function conSigno(n) {
        if (n === null || n === undefined) return "";
        if (!n) return "=";
        return (n > 0 ? "+" : "−") + Math.abs(n);
    }

    function conCambio(fila) {
        const c = conSigno(fila.cambio);
        return fila.elo + (c ? " (" + c + ")" : "");
    }

    /* Lo que se lee en la página de una partida. `filas` es lo que devuelve
       elo_de_partida(): una por jugador que se me deja ver. */
    function lineaDePartida(filas, sala, yo) {
        if (!sala || !Array.isArray(filas) || !filas.length) return "";
        const de = (id) => filas.find((f) => f.player_id === id) || null;
        const blancas = de(sala.white_id), negras = de(sala.black_id);
        const juego = yo && (yo === sala.white_id || yo === sala.black_id);
        const partes = [];
        if (juego) {
            const mio = yo === sala.white_id ? blancas : negras;
            const rival = yo === sala.white_id ? negras : blancas;
            if (mio) partes.push("Tu Elo en esta modalidad: " + conCambio(mio));
            if (rival) partes.push("el de tu rival: " + conCambio(rival));
        } else {
            if (blancas) partes.push("Elo en esta modalidad, blancas: " + conCambio(blancas));
            if (negras) partes.push("negras: " + conCambio(negras));
        }
        if (!partes.length) return "";
        let texto = partes.join(" · ") + ".";
        const contada = filas.some((f) => f.cambio !== null && f.cambio !== undefined);
        if (sala.status === "finished" && !contada) {
            texto += " Esta partida no movió el Elo: no llegó a jugarse.";
        }
        return texto;
    }

    /* El Elo de una persona en cada modalidad que jugó, de la más jugada a la
       menos: «Ajedrez Estándar 1250 (14 partidas) · Cartas 1190 (1 partida)».
       `etiqueta(id)` da el nombre de la modalidad (variantLabel). */
    function resumen(filas, etiqueta) {
        const nombre = typeof etiqueta === "function" ? etiqueta : (id) => id;
        return (filas || [])
            .filter((f) => f && f.partidas > 0)
            .slice()
            .sort((a, b) => b.partidas - a.partidas || String(a.variant).localeCompare(String(b.variant)))
            .map((f) => nombre(f.variant) + " " + Math.round(Number(f.elo))
                + " (" + f.partidas + (f.partidas === 1 ? " partida" : " partidas") + ")")
            .join(" · ");
    }

    // Las filas de elo_juego de una persona (las que la RLS deja ver).
    async function leer(sb, persona) {
        try {
            const { data, error } = await sb.from("elo_juego")
                .select("variant, elo, partidas, mejor").eq("player_id", persona);
            return error ? [] : (data || []);
        } catch (e) { return []; }
    }

    async function leerDePartida(sb, salaId) {
        try {
            const { data, error } = await sb.rpc("elo_de_partida", { p_sala: salaId });
            return error ? [] : (data || []);
        } catch (e) { return []; }
    }

    // El ranking de una modalidad (elo_ranking: la gente de mis academias).
    async function leerRanking(sb, modalidad) {
        try {
            const { data, error } = await sb.rpc("elo_ranking", { p_variant: modalidad });
            return error ? null : (data || []);
        } catch (e) { return null; }
    }

    /* Una fila del ranking, en partes: el puesto, el nombre y lo demás. Que es
       la propia se DICE («(tú)»), no va solo en un color. */
    function filaDeRanking(f) {
        return {
            puesto: f.puesto + ".",
            nombre: f.nombre + (f.soy_yo ? " (tú)" : ""),
            detalle: f.elo + " · " + f.partidas + (f.partidas === 1 ? " partida" : " partidas")
                + (f.partidas < PROVISIONAL ? " · se está acomodando" : ""),
        };
    }

    function renglon(doc) {
        let el = doc.getElementById("elo-partida");
        if (el) return el;
        const banner = doc.getElementById("status-banner");
        if (!banner || !banner.parentNode) return null;
        el = doc.createElement("p");
        el.id = "elo-partida";
        el.className = "mb-4 text-sm text-brand-600 dark:text-brand-200";
        el.hidden = true;
        banner.parentNode.insertBefore(el, banner.nextSibling);
        return el;
    }

    let pintada = null;   // "<sala>:<estado>" de lo último que se pidió
    let yo;               // undefined hasta saberlo; null si no hay sesión
    async function enPartida(sb, sala, opciones) {
        const doc = (opciones && opciones.document) || (typeof document !== "undefined" ? document : null);
        if (!sb || !sala || !sala.id || !doc) return;
        const clave = sala.id + ":" + sala.status;
        if (pintada === clave) return;
        pintada = clave;
        if (yo === undefined) {
            try {
                const { data } = await sb.auth.getSession();
                yo = (data && data.session && data.session.user && data.session.user.id) || null;
            } catch (e) { yo = null; }
        }
        const filas = await leerDePartida(sb, sala.id);
        if (pintada !== clave) return;   // cambió mientras la base contestaba
        const el = renglon(doc);
        if (!el) return;
        const texto = lineaDePartida(filas, sala, yo);
        el.textContent = texto;
        el.hidden = !texto;
    }

    return {
        INICIAL: INICIAL,
        PROVISIONAL: PROVISIONAL,
        conSigno: conSigno,
        lineaDePartida: lineaDePartida,
        resumen: resumen,
        leer: leer,
        leerDePartida: leerDePartida,
        leerRanking: leerRanking,
        filaDeRanking: filaDeRanking,
        enPartida: enPartida,
    };
});

/*! rev bfb5bbb0d2d82f9f */
