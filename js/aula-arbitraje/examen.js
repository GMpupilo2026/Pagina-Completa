/* La corrección de los exámenes del Aula de Arbitraje (aula-arbitraje.html,
   pestaña «Examen»), sin pantalla: la usan la página y
   herramientas/verificar-aula-examen.js.

   Un examen (js/aula-arbitraje/examen-*.js) es una lista de preguntas, y cada
   pregunta, una lista de ítems con sus puntos. Todo ítem se corrige solo, sin
   que nadie lo lea: así la nota sale al entregar. Los tipos:

     opcion    una respuesta entre varias (también verdadero o falso):
               { opciones: [...], correcta: i }       respuesta: i
     numero    un número: { correcta: n, tolerancia }  respuesta: "2 411" o "0,43"
     multiple  marcar hasta `elegir` opciones; cada una de `correctas` vale
               `porAcierto` (marcar de más da 0):      respuesta: [i, j]
     orden     poner `elementos` en orden; vale la parte de los puestos bien
               puestos, redondeada hacia abajo a `paso` (0,5):
               { elementos: [...], correcto: [i, j, …] } respuesta: [i, j, …]
     pareo     las mesas de una ronda; cada grupo de `grupos` da sus puntos si
               están todas sus mesas (con colores si `conColor`) y su bye.
               Un jugador repetido en dos mesas da 0.
               { jugadores: [...], mesas: n, grupos: [{ pares: [[a, b]], bye, puntos }] }
               respuesta: { mesas: [[a, b], …], bye: x }

   calificar(examen, respuestas) → { puntos, total, aprobado, preguntas: [{ n,
     puntos, total, items: [{ id, puntos, total, estado }] }] }, con estado
     "bien", "parcial", "mal" o "blanco".

   Ver «El examen del seminario de árbitros» en docs/decisiones/juegos-y-torneos.md. */
(function (raiz) {
    "use strict";
    const EPS = 1e-9;
    const red = (x) => Math.round(x * 100) / 100;

    /* «2 411», «2411», «0,43», «0.43», «67½» → número; lo demás → null. */
    function leerNumero(t) {
        if (t == null) return null;
        let s = String(t).trim().replace(/[\s ]/g, "");
        if (!s) return null;
        let extra = 0;
        s = s.replace(/½/g, () => { extra += 0.5; return ""; });
        if (!s) return extra || null;
        // «2.411» con punto de miles no se usa en Elo; un solo separador es decimal.
        s = s.replace(",", ".");
        if (!/^[-+]?\d*\.?\d+$/.test(s)) return null;
        return Number(s) + extra;
    }

    function enBlanco(item, r) {
        if (r == null) return true;
        if (item.tipo === "numero") return leerNumero(r) == null;
        if (item.tipo === "multiple") return !Array.isArray(r) || !r.length;
        if (item.tipo === "orden") return !Array.isArray(r) || r.every((x) => x == null || x === "");
        if (item.tipo === "pareo") return !r.mesas || r.mesas.every((m) => !m || (m[0] == null && m[1] == null)) && r.bye == null;
        return r === "" || r === undefined;
    }

    function puntosDe(item, r) {
        switch (item.tipo) {
            case "opcion": return Number(r) === item.correcta ? item.puntos : 0;
            case "numero": {
                const v = leerNumero(r);
                return v != null && Math.abs(v - item.correcta) <= (item.tolerancia || 0) + EPS ? item.puntos : 0;
            }
            case "multiple": {
                const marcadas = Array.from(new Set((r || []).map(Number)));
                if (marcadas.length > item.elegir) return 0;
                const buenas = marcadas.filter((i) => item.correctas.includes(i)).length;
                return Math.min(item.puntos, buenas * item.porAcierto);
            }
            case "orden": {
                const n = item.correcto.length;
                const bien = item.correcto.filter((x, k) => r && r[k] != null && r[k] !== "" && Number(r[k]) === x).length;
                const paso = item.paso || 0.5;
                return Math.floor((item.puntos * bien) / n / paso + EPS) * paso;
            }
            case "pareo": return puntosPareo(item, r);
        }
        return 0;
    }

    function puntosPareo(item, r) {
        if (!r || !Array.isArray(r.mesas)) return 0;
        const mesas = r.mesas.filter((m) => m && m[0] != null && m[1] != null && m[0] !== "" && m[1] !== "").map((m) => [Number(m[0]), Number(m[1])]);
        const usados = mesas.flat().concat(r.bye != null && r.bye !== "" ? [Number(r.bye)] : []);
        if (new Set(usados).size !== usados.length) return 0; // alguien en dos lugares
        if (mesas.some((m) => m[0] === m[1])) return 0;
        const clave = (a, b) => (item.conColor ? a + "-" + b : Math.min(a, b) + "-" + Math.max(a, b));
        const hechas = new Set(mesas.map((m) => clave(m[0], m[1])));
        let p = 0;
        item.grupos.forEach((g) => {
            const pares = (g.pares || []).every((x) => hechas.has(clave(x[0], x[1])));
            const bye = g.bye == null || Number(r.bye) === g.bye;
            if (pares && bye) p += g.puntos;
        });
        return p;
    }

    function calificar(examen, respuestas) {
        respuestas = respuestas || {};
        let puntos = 0, total = 0;
        const preguntas = examen.preguntas.map((pr) => {
            let pp = 0, pt = 0;
            const items = pr.items.map((it) => {
                const r = respuestas[it.id];
                const blanco = enBlanco(it, r);
                const p = blanco ? 0 : puntosDe(it, r);
                pp += p; pt += it.puntos;
                const estado = blanco ? "blanco" : p >= it.puntos - EPS ? "bien" : p > EPS ? "parcial" : "mal";
                return { id: it.id, puntos: red(p), total: it.puntos, estado };
            });
            puntos += pp; total += pt;
            return { n: pr.n, puntos: red(pp), total: red(pt), items };
        });
        puntos = red(puntos); total = red(total);
        const minimo = examen.aprobar != null ? examen.aprobar : 80;
        return { puntos, total, nota: total ? red((puntos * 100) / total) : 0, aprobado: total > 0 && (puntos * 100) / total >= minimo - EPS, minimo, preguntas };
    }

    /* La respuesta perfecta de un examen (la usa el verificador: debe sacar el total). */
    function respuestaModelo(examen) {
        const r = {};
        examen.preguntas.forEach((pr) => pr.items.forEach((it) => {
            if (it.tipo === "opcion") r[it.id] = it.correcta;
            else if (it.tipo === "numero") r[it.id] = String(it.correcta).replace(".", ",");
            else if (it.tipo === "multiple") r[it.id] = it.correctas.slice(0, it.elegir);
            else if (it.tipo === "orden") r[it.id] = it.correcto.slice();
            else if (it.tipo === "pareo") {
                const mesas = [];
                let bye = null;
                it.grupos.forEach((g) => { (g.pares || []).forEach((x) => mesas.push(x.slice())); if (g.bye != null) bye = g.bye; });
                r[it.id] = { mesas, bye };
            }
        }));
        return r;
    }

    function items(examen) { return examen.preguntas.reduce((a, pr) => a.concat(pr.items), []); }

    const api = { calificar, leerNumero, enBlanco, puntosDe, respuestaModelo, items };
    if (typeof module === "object" && module.exports) module.exports = api;
    else raiz.AulaExamen = api;
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
