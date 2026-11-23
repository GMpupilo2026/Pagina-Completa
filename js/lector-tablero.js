/* El lector de la cámara que lee el tablero: lo que se calcula, sin tocar
 * la página (la homografía, lo que se mira de cada casilla, la lectura y las
 * jugadas que la explican). Lo usan camara-tablero.js en la página y
 * lector-tablero-worker.js en su propio hilo (sin window ni document), y lo
 * prueban verificar-camara-tablero.js y verificar-lector-alcanzar.js. Ver «La
 * cámara que lee el tablero» en
 * docs/decisiones/juegos-y-torneos.md.
 *
 * La idea que la vuelve posible: NO reconoce piezas, reconoce JUGADAS.
 *  1. Con las cuatro esquinas que marca la persona se arma una homografía (la
 *     cuenta que lleva una casilla del tablero a su lugar en la imagen,
 *     inclinada como esté). No hace falta OpenCV: son ocho incógnitas.
 *  2. De cada casilla solo se pregunta si está vacía, con pieza blanca o con
 *     pieza negra. Lo aprende de la posición inicial («Calibrar»): las filas 3
 *     a 6 enseñan cómo se ve una casilla vacía de cada color, las 1 y 2 una
 *     pieza blanca y las 7 y 8 una negra.
 *  3. Cuando la lectura se queda quieta un rato (la mano ya salió) y no es la
 *     posición que se espera, chess.js busca qué jugada legal la explica. Si
 *     ninguna, o ninguna pareja de jugadas, la explica, NO se anota nada: se
 *     dice qué casillas cambiaron. Ninguna posición se inventa.
 */
(function (global) {
    "use strict";

    const COLUMNAS = "abcdefgh";

    /* ── La homografía ───────────────────────────────────────────────────
     * Lleva (u, v) del tablero —u la columna de 0 a 8 desde la a, v la fila de
     * 0 a 8 desde la 1— a (x, y) de la imagen. Con cuatro puntos se resuelve
     * exacta: x = (h0 u + h1 v + h2) / (h6 u + h7 v + 1), igual con y. */
    function homografia(desde, hacia) {
        if (!convexo(hacia)) return null; // esquinas cruzadas o en línea: no hay tablero
        const A = [], b = [];
        for (let i = 0; i < 4; i++) {
            const [u, v] = desde[i], [x, y] = hacia[i];
            A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); b.push(x);
            A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); b.push(y);
        }
        // Eliminación de Gauss con pivote parcial.
        for (let c = 0; c < 8; c++) {
            let p = c;
            for (let f = c + 1; f < 8; f++) if (Math.abs(A[f][c]) > Math.abs(A[p][c])) p = f;
            if (Math.abs(A[p][c]) < 1e-12) return null;
            [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
            for (let f = c + 1; f < 8; f++) {
                const k = A[f][c] / A[c][c];
                for (let j = c; j < 8; j++) A[f][j] -= k * A[c][j];
                b[f] -= k * b[c];
            }
        }
        const h = new Array(8);
        for (let f = 7; f >= 0; f--) {
            let s = b[f];
            for (let j = f + 1; j < 8; j++) s -= A[f][j] * h[j];
            h[f] = s / A[f][f];
        }
        return h;
    }
    /* Las cuatro esquinas tienen que formar un cuadrilátero de verdad: todas
     * las vueltas hacia el mismo lado y con algo de área. */
    function convexo(p) {
        let signo = 0, area = 0;
        for (let i = 0; i < 4; i++) {
            const [a, b, c] = [p[i], p[(i + 1) % 4], p[(i + 2) % 4]];
            const giro = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
            if (Math.abs(giro) < 1e-9) return false;
            if (signo && Math.sign(giro) !== signo) return false;
            signo = Math.sign(giro);
            area += a[0] * b[1] - b[0] * a[1];
        }
        return Math.abs(area) / 2 >= 100;
    }
    function aplicar(h, u, v) {
        const w = h[6] * u + h[7] * v + 1;
        return [(h[0] * u + h[1] * v + h[2]) / w, (h[3] * u + h[4] * v + h[5]) / w];
    }
    // Las esquinas se marcan en este orden: a1, h1, h8, a8.
    const ESQUINAS_TABLERO = [[0, 0], [8, 0], [8, 8], [0, 8]];

    /* ── Lo que se mira de cada casilla ──────────────────────────────────
     * Una rejilla de N × N puntos dentro de la casilla (el 56 % del medio: los
     * bordes se los comen la perspectiva y la pieza de al lado). De cada punto,
     * la luminancia.
     *
     * Con la cámara de lado, una pieza alta tapa la parte de ATRÁS de la
     * casilla siguiente (la que en la imagen queda arriba): un caballo en f3
     * se veía también en f4. La base de cada pieza, en cambio, queda del lado
     * de la cámara. Por eso la rejilla se corre hacia donde la casilla mira a
     * la cámara (abajo en la imagen), lo que dé sin salirse. Desde arriba, la
     * corrida casi no cambia nada. */
    const N = 8;
    const DESDE = 0.22, HASTA = 0.78, CORRIDA = 0.14;

    /* `pix` puede ser solo un pedazo de la imagen (el recorte donde está el
     * tablero): (ox, oy) es dónde empieza ese pedazo en la imagen entera. */
    function muestras(pix, ancho, alto, h, ox, oy) {
        ox = ox || 0; oy = oy || 0;
        const todas = [];
        for (let r = 0; r < 8; r++) {
            for (let f = 0; f < 8; f++) {
                // Hacia dónde queda «abajo en la imagen», en casillas.
                const [cx, cy] = aplicar(h, f + 0.5, r + 0.5);
                const [ux, uy] = aplicar(h, f + 0.6, r + 0.5), [vx, vy] = aplicar(h, f + 0.5, r + 0.6);
                const a = (ux - cx) / 0.1, b = (vx - cx) / 0.1, c = (uy - cy) / 0.1, d = (vy - cy) / 0.1;
                const det = a * d - b * c;
                let du = 0, dv = 0;
                if (Math.abs(det) > 1e-9) {
                    du = -b / det; dv = a / det; // la casilla que corresponde a (0, +1) en la imagen
                    const n = Math.hypot(du, dv) || 1;
                    du = du / n * CORRIDA; dv = dv / n * CORRIDA;
                }
                const L = new Float32Array(N * N);
                for (let j = 0; j < N; j++) {
                    for (let i = 0; i < N; i++) {
                        const t = (k) => DESDE + (HASTA - DESDE) * (k + 0.5) / N;
                        const [x, y] = aplicar(h, f + t(i) + du, r + t(j) + dv);
                        const px = Math.min(ancho - 1, Math.max(0, Math.round(x) - ox));
                        const py = Math.min(alto - 1, Math.max(0, Math.round(y) - oy));
                        const o = (py * ancho + px) * 4;
                        L[j * N + i] = 0.299 * pix[o] + 0.587 * pix[o + 1] + 0.114 * pix[o + 2];
                    }
                }
                todas.push(L);
            }
        }
        todas.frente = frentes(h);
        return todas; // índice r * 8 + f: 0 es a1, 63 es h8
    }

    const oscura = (k) => ((k >> 3) + (k & 7)) % 2 === 0; // a1 es oscura
    const media = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
    const mediana = (a) => { if (!a.length) return 0; const o = Array.from(a).sort((x, y) => x - y), m = o.length >> 1; return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2; };

    /* El borde: cuánto cambia la luz de un punto al vecino. Una casilla vacía
     * es lisa; una pieza, aunque sea del mismo color que la casilla, tiene su
     * contorno y su sombra. */
    function borde(L) {
        let s = 0, n = 0;
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
            if (i + 1 < N) { s += Math.abs(L[j * N + i] - L[j * N + i + 1]); n++; }
            if (j + 1 < N) { s += Math.abs(L[j * N + i] - L[(j + 1) * N + i]); n++; }
        }
        return s / n;
    }

    /* Los rasgos de una casilla, sin compararla con nada:
     *   borde:  lo de arriba;
     *   desvio: cuánto se aparta la luz de sus puntos de la media (lisa o no);
     *   luz:    la luz media (clara u oscura).
     * Con un tablero de vinilo de verdad (22/11, la foto del torneo) una
     * casilla vacía da borde 1 a 2 y desvío 1 a 4; una pieza crema sobre
     * casilla crema, borde 7 a 14 y desvío 11 a 18, con la misma luz. */
    const RASGOS = ["borde", "desvio", "luz"];
    function rasgos(L) {
        const m = media(L);
        let v = 0;
        for (let k = 0; k < L.length; k++) v += (L[k] - m) * (L[k] - m);
        return { borde: borde(L), desvio: Math.sqrt(v / L.length), luz: m };
    }

    /* Cuál casilla queda «adelante» de cada una: la vecina del lado de la
     * cámara (abajo en la imagen). Con la cámara de lado, la pieza de
     * adelante se levanta sobre la casilla de atrás y la ensucia: una casilla
     * vacía detrás de un caballo se ve ocupada. Cuánto, depende de qué tan
     * de lado mira la cámara, y eso se ve en el escorzo: cuánto más corta
     * sale la casilla hacia el fondo que a lo ancho. Desde arriba (escorzo
     * cerca de 1) ninguna pieza tapa a otra: no hay «adelante». Muy de lado
     * (menos de 0,6), una pieza alta alcanza a la segunda casilla. */
    function frentes(h) {
        const centro = (k) => aplicar(h, (k & 7) + 0.5, (k >> 3) + 0.5);
        const lista = [];
        for (let k = 0; k < 64; k++) {
            const [x, y] = centro(k), f = k & 7, r = k >> 3, de = [];
            // El escorzo de esta casilla: lo que mide hacia arriba en la imagen
            // contra lo que mide de costado.
            const [ux, uy] = aplicar(h, f + 0.6, r + 0.5), [vx, vy] = aplicar(h, f + 0.5, r + 0.6);
            const a = (ux - x) / 0.1, b = (vx - x) / 0.1, c = (uy - y) / 0.1, d = (vy - y) / 0.1;
            // Los dos ejes de la elipse en que se ve un círculo de la casilla.
            const t = a * a + b * b + c * c + d * d, det = Math.abs(a * d - b * c);
            const mayor = Math.sqrt((t + Math.sqrt(Math.max(0, t * t - 4 * det * det))) / 2) || 1;
            const escorzo = det / (mayor * mayor);
            if (escorzo < 0.9) {
                for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) {
                    if (!df && !dr) continue;
                    for (const paso of escorzo < 0.6 ? [1, 2] : [1]) {
                        const f2 = f + df * paso, r2 = r + dr * paso;
                        if (f2 < 0 || f2 > 7 || r2 < 0 || r2 > 7) break;
                        const [x2, y2] = centro(r2 * 8 + f2), largo = Math.hypot(x - x2, y - y2) || 1;
                        // De la vecina hacia esta casilla hay que ir hacia arriba en la imagen.
                        if ((y2 - y) / largo < 0.8) break;
                        de.push(r2 * 8 + f2);
                    }
                }
            }
            lista.push(de);
        }
        return lista;
    }

    const INICIAL = "B".repeat(16) + ".".repeat(32) + "N".repeat(16);

    /* Calibrar: aprender cómo se ve en esta imagen una casilla vacía, una con
     * pieza blanca y una con pieza negra, en casilla clara y en casilla
     * oscura, con la posición que se sabe que hay (64 letras como las de la
     * lectura). Por omisión, la inicial; para seguir una partida después de
     * mover la cámara, la de la partida.
     *
     * De cada clase se guarda el CENTRO de cada rasgo (la mediana) y su ANCHO
     * (cuánto se apartan los ejemplos, también con la mediana). Antes eran
     * promedios, y un par de casillas vacías ensuciadas por la pieza de
     * adelante corrían el «vacía» hasta tapar las piezas claras sobre casilla
     * clara: con la foto del torneo, calibrando con la posición exacta, leía
     * mal 18 de 57 casillas. Las vacías que tienen una pieza adelante no se
     * usan para aprender, si quedan otras. */
    const PISO = { borde: 1.5, desvio: 2, luz: 8 };
    function calibrar(todas, sabida) {
        sabida = sabida || INICIAL;
        const r = todas.map(rasgos), frente = todas.frente;
        const limpia = (k) => !frente || !frente[k].some((n) => sabida[n] !== ".");
        const clase = (letra, os) => {
            const de = (filtro) => { const l = []; for (let k = 0; k < 64; k++) if (sabida[k] === letra && filtro(k)) l.push(r[k]); return l; };
            // Si en un color de casilla no hay de algo (pasa en una partida
            // avanzada), se usa lo del otro color.
            let lista = de((k) => oscura(k) === os && (letra !== "." || limpia(k)));
            if (lista.length < 3) lista = de((k) => oscura(k) === os).concat(lista.length ? [] : de(() => true));
            if (!lista.length) return null;
            const c = { n: lista.length };
            for (const x of RASGOS) {
                const centro = mediana(lista.map((e) => e[x]));
                const aparta = 1.48 * mediana(lista.map((e) => Math.abs(e[x] - centro)));
                // Con pocos ejemplos el ancho no se sabe: no menos de un cuarto del centro.
                c[x] = centro;
                c["ancho_" + x] = Math.max(PISO[x], aparta, letra === "." || x === "luz" ? 0 : 0.25 * centro);
            }
            return c;
        };
        const cal = { ".": {}, B: {}, N: {}, blanca: {}, negra: {} };
        for (const os of [true, false]) {
            for (const letra of [".", "B", "N"]) cal[letra][os] = clase(letra, os);
            // Lo que no hay en esta posición (una sola pieza de un color): lo del otro.
            cal.B[os] = cal.B[os] || cal.N[os] || cal["."][os];
            cal.N[os] = cal.N[os] || cal.B[os];
            cal["."][os] = cal["."][os] || cal.B[os];
            cal.blanca[os] = cal.B[os].luz;
            cal.negra[os] = cal.N[os].luz;
        }
        return cal;
    }

    /* La luz cambia (el sol que entra, una nube, una lámpara): una
     * calibración nueva, hecha con la posición que se sabe, se mezcla con la
     * de antes. `peso` es cuánto pesa la nueva (de 0 a 1). */
    function mezclarCal(vieja, nueva, peso) {
        const m = (a, b) => (typeof a === "number" && typeof b === "number" ? a + (b - a) * peso : b);
        const obj = (a, b) => { const o = {}; for (const k of Object.keys(b)) o[k] = typeof b[k] === "object" && b[k] ? obj(a && a[k], b[k]) : m(a && a[k], b[k]); return o; };
        return obj(vieja, nueva);
    }

    /* La lectura: 64 letras, «.» vacía, «B» blanca, «N» negra, de a1 a h8, y
     * la seguridad de cada una, de 0 (podría ser lo otro) a 1 (sin duda).
     * Cada casilla es de la clase que mejor la explica: qué tan lejos queda
     * de su centro, medido en anchos, más lo ancha que es la clase (una clase
     * ancha explica cualquier cosa: por eso paga).
     *
     * En minúscula («b», «n»): se ve una pieza, pero la casilla de adelante
     * tiene una del mismo color, así que puede ser esa pieza que se levanta
     * sobre esta casilla y no una pieza propia. No se sabe mirando: lo decide
     * la partida (ver `costo`).
     *
     * `ref` (opcional) es cómo se veía cada casilla, punto por punto, en la
     * última posición que se supo: { puntos, pos }. LO QUE NO CAMBIÓ SIGUE COMO ESTABA: una
     * casilla que se ve igual que entonces tiene lo que tenía, sin duda, por
     * sucia que esté. Y una pieza que aparece donde no había nada, sin que
     * cambie ninguna de adelante, no es «la de adelante»: llegó. Sin esto, con
     * la cámara de lado toda la fila de atrás de los peones «podía ser la de
     * adelante» y Cf3 se confundía con Ch3.
     *
     * «Cambió» se mira punto por punto y no con los rasgos: un peón que se
     * va de una casilla que la dama de atrás ensucia deja los rasgos casi
     * iguales y los puntos no. Una casilla cambió si la quinta parte de sus
     * puntos tiene otra luz (más de DISTINTO, descontado lo que cambió la luz
     * de todo el tablero): un temblor de la cámara mueve el contorno de las
     * piezas, que son pocos puntos; una pieza que llega o se va, muchos.
     * Devuelve también `puntos` (64 × 64 números), para guardarlos de `ref`,
     * y `cambio` (con `ref`): un 1 en cada casilla que cambió. */
    const DISTINTO = 12, PARTE = 0.2, MUCHO_CAMBIO = 16;
    function leerDetalle(todas, cal, ref) {
        const P = N * N;
        const letras = [], seguridad = new Float32Array(64), puntos = new Float32Array(64 * P), fija = [];
        for (let k = 0; k < 64; k++) puntos.set(todas[k], k * P);
        // Lo que cambió la luz de todo el tablero desde la referencia.
        let corrida = 0;
        if (ref) { const d = new Float32Array(64 * P); for (let i = 0; i < d.length; i++) d[i] = puntos[i] - ref.puntos[i]; corrida = mediana(d); }
        for (let k = 0; k < 64; k++) {
            const os = oscura(k), x = rasgos(todas[k]);
            if (ref) {
                let otros = 0;
                for (let i = 0; i < P; i++) if (Math.abs(puntos[k * P + i] - ref.puntos[k * P + i] - corrida) > DISTINTO) otros++;
                if (otros < PARTE * P) { letras.push(ref.pos[k]); seguridad[k] = 1; fija.push(true); continue; }
            }
            fija.push(false);
            const lejos = (c) => { let d = 0; for (const f of RASGOS) { const z = (x[f] - c[f]) / c["ancho_" + f]; d += z * z + 2 * Math.log(c["ancho_" + f] / PISO[f]); } return d; };
            const d = [[".", lejos(cal["."][os])], ["B", lejos(cal.B[os])], ["N", lejos(cal.N[os])]].sort((a, b) => a[1] - b[1]);
            letras.push(d[0][0]);
            seguridad[k] = Math.min(1, (Math.sqrt(Math.max(0, d[1][1] - d[0][1]))) / 3);
        }
        const frente = todas.frente;
        if (frente) {
            const cruda = letras.slice();
            for (let k = 0; k < 64; k++) {
                if (cruda[k] === "." || fija[k]) continue;
                // Con referencia, una pieza que aparece donde no había nada, sin
                // que cambie ninguna de adelante, llegó de verdad. Donde había
                // una, puede haberse ido y verse ahora la de adelante.
                const llego = ref && ref.pos[k] === ".";
                if (frente[k].some((n) => cruda[n] === cruda[k] && !(llego && fija[n]))) letras[k] = cruda[k].toLowerCase();
            }
        }
        // Si «cambió» medio tablero no fueron jugadas: se movió la cámara, la
        // luz, o la referencia ya no sirve. Se lee sin ella.
        if (ref && fija.filter((x) => !x).length > MUCHO_CAMBIO) return leerDetalle(todas, cal);
        return { lectura: letras.join(""), seguridad, puntos, cambio: ref ? Uint8Array.from(fija, (x) => (x ? 0 : 1)) : null };
    }
    const leer = (todas, cal) => leerDetalle(todas, cal).lectura;
    /* ¿Puede lo que se ve en la casilla k ser la pieza de adelante? Sí, si
     * la posición `pred` tiene adelante una pieza de ese color. Sin saber
     * cuáles son las de adelante (`frente`), se da por bueno. */
    const puedeSerLaDeAdelante = (pred, k, visto, frente) => !frente || frente[k].some((n) => pred[n].toLowerCase() === visto);
    /* La lectura contra una posición que se sabe: lo que puede ser la pieza de
     * adelante se toma como lo que la posición dice (vacía, o esa pieza). */
    function asentar(lectura, sabida, frente) {
        let s = "";
        for (let k = 0; k < 64; k++) {
            const x = lectura[k];
            s += x === "b" || x === "n" ? (sabida[k] === "." && puedeSerLaDeAdelante(sabida, k, x, frente) ? "." : x.toUpperCase()) : x;
        }
        return s;
    }

    const casilla = (k) => COLUMNAS[k & 7] + ((k >> 3) + 1);

    /* Lo que se espera ver de una partida de chess.js, con las mismas letras. */
    function esperada(juego) {
        let s = "";
        for (let k = 0; k < 64; k++) {
            const p = juego.get(casilla(k));
            s += !p ? "." : p.color === "w" ? "B" : "N";
        }
        return s;
    }

    /* Qué jugadas explican la lectura, de la más a la menos probable.
     *
     * Sin la seguridad de cada casilla, solo vale la que calza exacta. Con
     * ella, cada casilla que no calza cuesta más cuanto más segura estaba la
     * lectura: una casilla dudosa (el caballo que en f3 se ve también un poco
     * en e3) casi no pesa, una clara sí. Se mide también «no pasó nada», para
     * no inventar una jugada con una sombra. Si se escapó una jugada, se
     * prueban las parejas, solo cuando ninguna sola explica la lectura.
     * Al coronar, la cámara solo ve «pieza blanca»: se anota dama. */
    /* Cuánto cuesta que la posición `pred` no calce con la lectura.
     *  - Una casilla que no calza cuesta más cuanto más segura estaba.
     *  - Lo que se leyó en minúscula (puede ser la pieza de adelante) no
     *    cuesta nada si `pred` tiene ahí una pieza de ese color, y casi nada
     *    si no tiene nada PERO tiene adelante una de ese color que lo
     *    explique. Si no hay de dónde venga, es una pieza: cuesta entero.
     *  - Con `o.cambio` (qué casillas cambiaron desde la posición `antes`):
     *    un cambio tiene que tener explicación. Si `pred` deja igual que
     *    antes una casilla que cambió, y también todas las de adelante, ese
     *    cambio no lo explica nada: cuesta. Así «no pasó nada» no gana cuando
     *    algo se movió, y e3 no se confunde con e4.
     * `o` es { frente, cambio }, los dos opcionales. */
    // Menos que una casilla mal leída (una sombra que pasó por dos casillas no
    // tiene que impedir que se anote la jugada), pero dos cambios sin explicar
    // ya pesan más que el margen que se le pide a una jugada sobre «no pasó
    // nada»: un peón que avanza una casilla cambia dos.
    const SIN_EXPLICAR = 0.55;
    function cuesta(pred, k, visto, seg, o) {
        const p = pred[k];
        if (p === visto) return 0;
        if (visto === "b" || visto === "n") {
            if (p.toLowerCase() === visto) return 0;
            if (p === "." && puedeSerLaDeAdelante(pred, k, visto, o && o.frente)) return 0.05;
        }
        return seg === undefined ? 1 : 0.4 + seg;
    }
    function costo(pred, lectura, seguridad, o, antes) {
        let c = 0;
        const cambio = o && o.cambio, frente = o && o.frente;
        for (let k = 0; k < 64; k++) {
            c += cuesta(pred, k, lectura[k], seguridad ? seguridad[k] : undefined, o);
            if (cambio && antes && cambio[k] && pred[k] === antes[k] && !(frente && frente[k].some((n) => pred[n] !== antes[n]))) c += SIN_EXPLICAR;
        }
        return c;
    }
    function candidatas(juego, lectura, seguridad, o) {
        const antes = esperada(juego);
        const legales = () => juego.moves({ verbose: true }).filter((m) => !m.promotion || m.promotion === "q");
        const lista = [];
        for (const m of legales()) {
            juego.move(m);
            lista.push({ jugadas: [m.san], costo: costo(esperada(juego), lectura, seguridad, o, antes) });
            juego.undo();
        }
        lista.sort((a, b) => a.costo - b.costo);
        if (!lista.length || lista[0].costo > (seguridad ? 1.6 : 0)) {
            for (const m of legales()) {
                juego.move(m);
                for (const m2 of legales()) {
                    juego.move(m2);
                    const c = costo(esperada(juego), lectura, seguridad, o, antes);
                    if (c <= (seguridad ? 1.2 : 0)) lista.push({ jugadas: [m.san, m2.san], costo: c });
                    juego.undo();
                }
                juego.undo();
            }
            lista.sort((a, b) => a.costo - b.costo);
        }
        return { lista, quieto: costo(esperada(juego), lectura, seguridad, o, antes) };
    }
    /* Lo que se anota solo: la mejor, si explica bien la lectura, explica
     * claramente más que «no pasó nada» y le gana claro a la segunda.
     * Devuelve { jugadas } para anotar, { dudas } si hay dos o tres parecidas
     * (se le pregunta a la persona), o null. */
    const MAXIMO = 1.6, VENTAJA = 0.8;
    function decidir(juego, lectura, seguridad, o) {
        const { lista, quieto } = candidatas(juego, lectura, seguridad, o);
        const [a, b] = lista;
        if (!a) return null;
        if (!seguridad) return a.costo === 0 && (!b || b.costo > 0) ? { jugadas: a.jugadas } : null;
        if (a.costo > 2 * MAXIMO || quieto - a.costo < 1) return null;
        if (a.costo <= MAXIMO && (!b || b.costo - a.costo >= VENTAJA)) return { jugadas: a.jugadas };
        const dudas = lista.filter((x) => x.costo <= a.costo + VENTAJA && x.costo <= 2 * MAXIMO).slice(0, 3);
        return dudas.length > 1 ? { dudas: dudas.map((x) => x.jugadas) } : (a.costo <= MAXIMO ? { jugadas: a.jugadas } : null);
    }
    function buscarJugadas(juego, lectura, seguridad, o) {
        const r = decidir(juego, lectura, seguridad, o);
        return r && r.jugadas ? r.jugadas : null;
    }

    /* Ponerse al día: se escaparon más de dos jugadas (en la apertura se juega
     * de corrido, o un brazo quedó encima del tablero un rato) y ni una jugada
     * ni una pareja explican lo que se ve. Sin esto la cámara quedaba trabada
     * para siempre en la última que entendió, aunque leyera bien.
     *
     * Se buscan cadenas de jugadas legales, de la más corta a la más larga,
     * guardando en cada paso solo las posiciones que más se parecen a la
     * lectura (ANCHO). Se anota la cadena MÁS CORTA que explica la lectura, y
     * solo si todas las cadenas así de cortas que se ven igual terminan en
     * la misma posición, pieza por pieza: la cámara ve colores, no piezas, y
     * dos posiciones distintas se pueden ver igual. La posición a la que se
     * llega es la que hay; el ORDEN de las jugadas de en medio puede no ser
     * el que se jugó (se dice al anotar).
     *
     * Las posiciones de la búsqueda se llevan aparte, en 64 letras (la pieza
     * de cada casilla, la blanca en mayúscula), con sus jugadas armadas acá:
     * preguntarle a chess.js en cada paso (2 ms un `moves()`, y cada `move()`
     * vuelve a armar todas) tardaba más de un segundo. Lo que acá no se sabe
     * —si todavía se puede enrocar o tomar al paso— lo decide chess.js al
     * final: la cadena que se anota la juega él entera, y si no la acepta no
     * se anota nada.
     * Devuelve { jugadas }, { dudas } (dos o tres finales distintos) o null. */
    const HONDO = 5, ANCHO = 80, MAXIMO_HONDO = 1.2;
    // Al coronar la cámara solo ve «pieza blanca»: se prueba con dama, como
    // en `candidatas`, y después se corrige (cambiarCoronacion). No es una
    // jugada que haga una persona en la pantalla: ahí se pregunta la pieza.
    const CORONA = "q";
    function alcanzar(juego, lectura, seguridad, hondo, o) {
        hondo = hondo || HONDO;
        const antes = esperada(juego);
        let cambiadas = 0;
        for (let k = 0; k < 64; k++) if (cuesta(antes, k, lectura[k], undefined, o) === 1) cambiadas++;
        // Cada jugada cambia dos casillas (el enroque, cuatro): si cambió mucho
        // más que eso, no son jugadas (la cámara se movió, o la luz).
        if (cambiadas > 2 * hondo + 4) return null;
        const costoDe = (pos) => costo(colores(pos), lectura, seguridad, o, antes);
        const raiz = [];
        for (let k = 0; k < 64; k++) { const x = juego.get(casilla(k)); raiz.push(!x ? "." : x.color === "w" ? x.type.toUpperCase() : x.type); }
        // La cadena, jugada por chess.js: sus jugadas escritas, o null si no la acepta.
        const escritas = (movs) => {
            const san = [];
            for (const m of movs) {
                const hecha = juego.move({ from: casilla(m.de), to: casilla(m.a), promotion: CORONA });
                if (!hecha) break;
                san.push(hecha.san);
            }
            san.forEach(() => juego.undo());
            return san.length === movs.length ? san : null;
        };
        const vistas = new Set([raiz.join("") + juego.turn()]);
        let nivel = [{ movs: [], pos: raiz, costo: 0 }];
        let blancas = juego.turn() === "w";
        for (let d = 1; d <= hondo && nivel.length; d++, blancas = !blancas) {
            const sufijo = blancas ? "b" : "w"; // a quién le toca después
            const nuevas = [];
            for (const e of nivel) {
                for (const m of legales(e.pos, blancas)) {
                    const pos = mover(e.pos, m), piezas = pos.join("");
                    if (vistas.has(piezas + sufijo)) continue;
                    vistas.add(piezas + sufijo);
                    nuevas.push({ movs: e.movs.concat(m), pos, piezas, costo: costoDe(pos) });
                }
            }
            nuevas.sort((x, y) => x.costo - y.costo);
            nivel = nuevas.slice(0, ANCHO);
            const tope = seguridad ? MAXIMO_HONDO : 0;
            if (d < 3 || !nivel.length || nivel[0].costo > tope) continue;
            /* La búsqueda de arriba se queda con las mejores, no con todas:
             * pudo dejar afuera otra posición que se ve igual. Para cada
             * manera de verse que explica la lectura casi igual de bien se
             * buscan TODAS las cadenas de hasta d jugadas que llegan a verse
             * así. Si la cuenta no se pudo terminar, no se anota nada. */
            const finales = [], miradas = new Set();
            for (const x of nivel) {
                if (x.costo > tope || x.costo > nivel[0].costo + (seguridad ? VENTAJA : 0)) break;
                const ve = colores(x.pos);
                if (miradas.has(ve)) continue;
                miradas.add(ve);
                const todas = todasLasQueLlegan(raiz, juego.turn() === "w", ve, d);
                if (!todas) return null;
                for (const y of todas) if (!finales.some((z) => z.piezas === y.piezas)) finales.push(y);
                /* Y con una jugada más: si la partida iba una más adelante
                 * de lo que parece, lo mismo se puede ver con otras piezas.
                 * Si aparece otra posición, se pregunta. Esta cuenta es más
                 * larga; si no termina, vale la de arriba. */
                const mas = todasLasQueLlegan(raiz, juego.turn() === "w", ve, d + 1);
                for (const y of mas || []) if (!finales.some((z) => z.piezas === y.piezas)) finales.push(y);
            }
            const listas = finales.slice(0, 3).map((x) => escritas(x.movs));
            if (!listas.length || listas.includes(null)) return null;
            return listas.length === 1 ? { jugadas: listas[0] } : { dudas: listas };
        }
        return null;
    }
    const colores = (pos) => pos.map((x) => (x === "." ? "." : x < "a" ? "B" : "N")).join("");
    /* Todas las posiciones (pieza por pieza) a las que se llega en `hondo`
     * jugadas o menos y que se ven como `objetivo`, cada una con la primera
     * cadena que la alcanza. Se puede contar entera porque casi ninguna
     * jugada sirve: cada casilla que tiene que pasar a tener una pieza de un
     * color pide una jugada de ese color (el enroque llena dos), y si no le
     * quedan tantas, por ahí no es. null si aun así son demasiadas
     * (TOPE_CUENTA posiciones). */
    const TOPE_CUENTA = 4000;
    function todasLasQueLlegan(raiz, tocanBlancas, objetivo, hondo) {
        const halladas = new Map();
        const pasadas = new Set(); // una posición ya mirada con tantas jugadas por delante no se vuelve a mirar
        let demasiadas = false;
        const faltan = (pos, blancas) => {
            const letra = blancas ? "B" : "N";
            let n = 0;
            for (let k = 0; k < 64; k++) if (objetivo[k] === letra && (pos[k] === "." || (pos[k] < "a") !== blancas)) n++;
            return n - (n > 1 && pos[blancas ? 4 : 60] === (blancas ? "K" : "k") ? 1 : 0);
        };
        const bajar = (pos, blancas, restan, movs) => {
            if (demasiadas) return;
            const piezas = pos.join("");
            if (colores(pos) === objetivo && !halladas.has(piezas)) halladas.set(piezas, { piezas, movs: movs.slice() });
            if (!restan) return;
            // Al que mueve le quedan la mitad para arriba; al otro, para abajo.
            if (faltan(pos, blancas) > Math.ceil(restan / 2) || faltan(pos, !blancas) > Math.floor(restan / 2)) return;
            const paso = piezas + (blancas ? "w" : "b") + restan;
            if (pasadas.has(paso)) return;
            if (pasadas.size >= TOPE_CUENTA) { demasiadas = true; return; }
            pasadas.add(paso);
            const rey = blancas ? "K" : "k";
            for (const m of posibles(pos, blancas)) {
                // Primero lo barato: ¿con esta jugada todavía alcanzan las que quedan?
                const q = mover(pos, m);
                if (faltan(q, !blancas) > Math.ceil((restan - 1) / 2) || faltan(q, blancas) > Math.floor((restan - 1) / 2)) continue;
                if (!legalYa(pos, q, m, blancas, rey)) continue;
                movs.push(m);
                bajar(q, !blancas, restan - 1, movs);
                movs.pop();
            }
        };
        bajar(raiz, tocanBlancas, hondo, []);
        return demasiadas ? null : [...halladas.values()];
    }
    /* Las jugadas de una posición en 64 letras. `posibles` no mira jaques;
     * `legales` saca las que dejan al rey propio atacado y los enroques por
     * casillas atacadas. Si el rey o la torre ya se habían movido, o si de
     * verdad se puede tomar al paso, acá no se sabe: lo dice chess.js. */
    const SALTOS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
    const RECTAS = [[1, 0], [-1, 0], [0, 1], [0, -1]], DIAGONALES = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
    const TODAS = RECTAS.concat(DIAGONALES);
    const hacia = (k, df, dr) => { const f = (k & 7) + df, r = (k >> 3) + dr; return f < 0 || f > 7 || r < 0 || r > 7 ? -1 : r * 8 + f; };
    function posibles(pos, blancas) {
        const lista = [];
        const mia = (x) => x !== "." && (x < "a") === blancas, ajena = (x) => x !== "." && (x < "a") !== blancas;
        for (let k = 0; k < 64; k++) {
            if (!mia(pos[k])) continue;
            const t = pos[k].toLowerCase(), r = k >> 3;
            if (t === "p") {
                const dr = blancas ? 1 : -1, corona = r + dr === (blancas ? 7 : 0);
                const uno = hacia(k, 0, dr);
                if (uno >= 0 && pos[uno] === ".") {
                    lista.push({ de: k, a: uno, corona });
                    if (r === (blancas ? 1 : 6) && pos[hacia(k, 0, 2 * dr)] === ".") lista.push({ de: k, a: hacia(k, 0, 2 * dr) });
                }
                for (const df of [-1, 1]) {
                    const x = hacia(k, df, dr);
                    if (x < 0) continue;
                    if (ajena(pos[x])) lista.push({ de: k, a: x, corona });
                    else if (pos[x] === "." && r === (blancas ? 4 : 3) && pos[hacia(k, df, 0)] === (blancas ? "p" : "P")) lista.push({ de: k, a: x, paso: true });
                }
                continue;
            }
            if (t === "n" || t === "k") {
                for (const [df, dr] of t === "n" ? SALTOS : TODAS) { const x = hacia(k, df, dr); if (x >= 0 && !mia(pos[x])) lista.push({ de: k, a: x }); }
                if (t === "k" && k === (blancas ? 4 : 60)) {
                    const torre = blancas ? "R" : "r";
                    if (pos[k + 3] === torre && pos[k + 1] === "." && pos[k + 2] === ".") lista.push({ de: k, a: k + 2, corto: true });
                    if (pos[k - 4] === torre && pos[k - 1] === "." && pos[k - 2] === "." && pos[k - 3] === ".") lista.push({ de: k, a: k - 2, largo: true });
                }
                continue;
            }
            for (const [df, dr] of t === "r" ? RECTAS : t === "b" ? DIAGONALES : TODAS) {
                for (let n = 1; n < 8; n++) {
                    const x = hacia(k, df * n, dr * n);
                    if (x < 0 || mia(pos[x])) break;
                    lista.push({ de: k, a: x });
                    if (pos[x] !== ".") break;
                }
            }
        }
        return lista;
    }
    // ¿Alguna pieza del color `porBlancas` ataca la casilla k?
    function atacada(pos, k, porBlancas) {
        const es = (x, t) => x >= 0 && pos[x] === (porBlancas ? t.toUpperCase() : t);
        for (const [df, dr] of SALTOS) if (es(hacia(k, df, dr), "n")) return true;
        for (const [df, dr] of TODAS) if (es(hacia(k, df, dr), "k")) return true;
        // Un peón blanco ataca hacia arriba: está una fila más abajo.
        for (const df of [-1, 1]) if (es(hacia(k, df, porBlancas ? -1 : 1), "p")) return true;
        for (const [dirs, t] of [[RECTAS, "r"], [DIAGONALES, "b"]]) {
            for (const [df, dr] of dirs) {
                for (let n = 1; n < 8; n++) {
                    const x = hacia(k, df * n, dr * n);
                    if (x < 0) break;
                    if (pos[x] === ".") continue;
                    if (es(x, t) || es(x, "q")) return true;
                    break;
                }
            }
        }
        return false;
    }
    // `q` es `pos` después de `m`.
    function legalYa(pos, q, m, blancas, rey) {
        if ((m.corto || m.largo) && (atacada(pos, m.de, !blancas) || atacada(pos, m.de + (m.corto ? 1 : -1), !blancas))) return false;
        const k = q.indexOf(rey);
        return k < 0 || !atacada(q, k, !blancas);
    }
    function legales(pos, blancas) {
        const rey = blancas ? "K" : "k";
        return posibles(pos, blancas).filter((m) => legalYa(pos, mover(pos, m), m, blancas, rey));
    }
    function mover(pos, m) {
        const q = pos.slice(), fila = m.de >> 3;
        q[m.a] = m.corona ? (q[m.de] < "a" ? "Q" : "q") : q[m.de];
        q[m.de] = ".";
        if (m.paso) q[fila * 8 + (m.a & 7)] = ".";
        if (m.corto) { q[fila * 8 + 5] = q[fila * 8 + 7]; q[fila * 8 + 7] = "."; }
        if (m.largo) { q[fila * 8 + 3] = q[fila * 8]; q[fila * 8] = "."; }
        return q;
    }

    /* La coronación. La cámara solo ve «pieza blanca» en la casilla: se anota
     * dama, y después se corrige. `ply` es el índice de la jugada que coronó
     * en la historia. Cambia la pieza y vuelve a jugar lo que siguió; si algo
     * deja de ser legal, deja la partida como estaba y devuelve false. */
    function cambiarCoronacion(juego, ply, pieza) {
        const hist = juego.history({ verbose: true });
        const m = hist[ply];
        if (!m || !m.promotion || !"qrbn".includes(pieza)) return false;
        if (m.promotion === pieza) return true;
        const despues = hist.slice(ply);
        despues.forEach(() => juego.undo());
        const rehacer = (lista) => lista.every((x) => juego.move({ from: x.from, to: x.to, promotion: x.promotion }));
        const nuevas = despues.map((x, i) => (i === 0 ? Object.assign({}, x, { promotion: pieza }) : x));
        if (rehacer(nuevas)) return true;
        while (juego.history().length > ply) juego.undo();
        rehacer(despues);
        return false;
    }
    /* Si la pieza coronada se mueve como caballo (o como algo que una dama no
     * puede), ninguna jugada explica la lectura. Se prueba con las otras
     * piezas: la primera que la explique con una jugada de esa pieza es la
     * que se coronó. `donde` es la casilla donde está ahora esa pieza.
     * Devuelve { pieza, jugadas } o null; no cambia `juego`. */
    function deducirCoronacion(juego, ply, donde, lectura, seguridad, o) {
        const m = juego.history({ verbose: true })[ply];
        if (!m || !m.promotion) return null;
        for (const pieza of ["n", "r", "b"]) {
            if (!cambiarCoronacion(juego, ply, pieza)) continue;
            const r = decidir(juego, lectura, seguridad, o);
            const ok = r && r.jugadas && (() => {
                const hechas = r.jugadas.map((san) => juego.move(san));
                hechas.forEach((x) => x && juego.undo());
                return hechas.some((x) => x && x.from === donde);
            })();
            cambiarCoronacion(juego, ply, m.promotion);
            if (ok) return { pieza, jugadas: r.jugadas };
        }
        return null;
    }

    /* Las casillas donde la lectura `a` no calza con la posición `b`. Lo
     * leído en minúscula calza con una pieza de ese color, y con vacía si
     * adelante hay de dónde venga (`frente`; sin él, se da por bueno). */
    function diferentes(a, b, frente) {
        const d = [];
        for (let k = 0; k < 64; k++) if (cuesta(b, k, a[k], undefined, { frente }) === 1) d.push(casilla(k));
        return d;
    }

    global.LectorTablero = { homografia, aplicar, ESQUINAS_TABLERO, INICIAL, muestras, calibrar, leer, leerDetalle, esperada, candidatas, decidir, buscarJugadas, mezclarCal, cambiarCoronacion, deducirCoronacion, alcanzar, legales, diferentes, casilla, asentar, frentes };
})(typeof self !== "undefined" ? self : this);

/*! rev bfb5bbb0d2d82f9f */
