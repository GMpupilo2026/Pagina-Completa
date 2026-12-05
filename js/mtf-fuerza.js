/* La fuerza en Elo de «Mide tu fuerza», con la tabla del libro.

   Es la misma cuenta que imprime herramientas/mide-tu-fuerza-pdf.js en «Tu
   fuerza»; si se cambia allá, se cambia acá (verificar-mtf-fuerza.js las
   compara renglón por renglón, contra el PDF ya generado):

   - cada posición se resuelve, para una fuerza R, con probabilidad
     1 / (1 + 10^((elo − R)/400)), y vale 5 puntos;
   - las fuerzas de la tabla van de 200 a 2800 de cien en cien, y entran solo
     las que esperan entre el 5 % y el 95 % de los puntos de esas posiciones;
   - cada fuerza corresponde «desde» los puntos esperados en el punto medio
     entre ella y la de abajo; la primera es «R o menos» y la última «R o más».

   Lo único que cambia es el conjunto de posiciones: el libro trae la tabla de
   cada nivel (120 posiciones) y la del libro entero; acá se arma la de las
   posiciones que se hicieron de verdad, que es como el libro arma las suyas.
   Con un test solo (8 posiciones) la tabla es más gruesa y el margen, mayor:
   por eso va también el margen, sacado de las mismas posiciones.

   Los puntos son sin el ajuste del tiempo, como dice el libro, y por
   posición: 5 si la primera jugada es la buena y 0 si no (la plataforma no
   corrige la línea: no hay 3 ni 1).

   Lo usan Exámenes (js/examenes.js) y la ronda de la clase (js/clase-ronda.js).
   Es puro: sin página ni base, para poder probarlo solo. */
(function (raiz) {
    const PUNTOS = 5;
    const PASO = 100;
    const TODAS = [];
    for (let r = 200; r <= 2800; r += PASO) TODAS.push(r);

    function acierto(elo, R) { return 1 / (1 + Math.pow(10, (elo - R) / 400)); }
    function esperado(elos, R) { return elos.reduce((s, e) => s + PUNTOS * acierto(e, R), 0); }

    /* Los renglones de la tabla para estas posiciones: [{ r, desde, hasta,
       rango, fuerza }], con el mismo texto que el libro. */
    function tabla(elos) {
        const maximo = PUNTOS * elos.length;
        const fuerzas = TODAS.filter((r) => {
            const e = esperado(elos, r);
            return e >= 0.05 * maximo && e <= 0.95 * maximo;
        });
        const t = fuerzas.map((r) => ({ r, desde: Math.round(esperado(elos, r - PASO / 2)) }));
        return t.map((f, i) => {
            const hasta = i + 1 < t.length ? t[i + 1].desde - 1 : maximo;
            const primera = i === 0, ultima = i + 1 === t.length;
            return {
                r: f.r, desde: primera ? 0 : f.desde, hasta,
                rango: primera ? `hasta ${hasta}` : ultima ? `${f.desde} o más` : `${f.desde} a ${hasta}`,
                fuerza: primera ? `${f.r} o menos` : ultima ? `${f.r} o más` : String(f.r),
            };
        });
    }

    /* El margen de la estimación, en puntos Elo: dos veces el error de la
       estimación (el 95 %), que es uno sobre la raíz de la información de esas
       posiciones en la fuerza estimada, la cuenta de siempre de la curva del
       Elo. Con una sola vez, un test de 8 daba ± 130, casi lo mismo que los
       «unos 100» que el libro dice para un nivel de 120: parecía que 8
       posiciones medían casi tan bien como 120. Redondeado a 10. */
    function margen(elos, R) {
        const k = Math.LN10 / 400;
        const info = elos.reduce((s, e) => { const p = acierto(e, R); return s + k * k * p * (1 - p); }, 0);
        return info > 0 ? Math.round(2 / Math.sqrt(info) / 10) * 10 : null;
    }

    /* La fuerza de quien hizo estas posiciones. `posiciones` es
       [{ elo, buena }]; las que no contestó van con buena = false (en el libro
       una en blanco vale 0). Devuelve null si no hay posiciones con elo. */
    function fuerza(posiciones) {
        // Number(null) es 0: sin el `!= null`, una posición sin dificultad contaba como de Elo 0.
        const validas = (posiciones || []).filter((p) => p && p.elo != null && p.elo !== "" && Number.isFinite(Number(p.elo)));
        if (!validas.length) return null;
        const elos = validas.map((p) => Number(p.elo));
        const puntos = PUNTOS * validas.filter((p) => p.buena === true).length;
        const filas = tabla(elos);
        if (!filas.length) return null;
        let i = 0;
        filas.forEach((f, k) => { if (puntos >= f.desde) i = k; });
        const f = filas[i];
        return {
            elo: f.r,
            texto: f.fuerza,                 // «1500», «800 o menos», «2200 o más»
            puntos, maximo: PUNTOS * elos.length,
            buenas: validas.filter((p) => p.buena === true).length, posiciones: elos.length,
            renglon: f.rango,
            margen: margen(elos, f.r),
            tope: i === 0 ? "abajo" : i + 1 === filas.length ? "arriba" : null,
        };
    }

    /* «Elo 1500 (± 250)», o «Elo 800 o menos», para escribir al lado de la nota. */
    function textoCorto(f) {
        if (!f) return "";
        return "Elo " + f.texto + (f.tope || !f.margen ? "" : " (± " + f.margen + ")");
    }

    const api = { PUNTOS, acierto, esperado, tabla, fuerza, margen, textoCorto };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    raiz.MtfFuerza = api;
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
