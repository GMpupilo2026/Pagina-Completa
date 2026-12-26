/* «Transmitir sin LiveChess», en pareo-dgt.html: los tableros DGT de verdad
   conectados directo a la página, para todo el torneo, sin tocar nada después
   de la configuración inicial.

   Cada puerto COM (una cadena en bus o un tablero USB) se abre con Web Serial
   a 9600 baudios. js/pareo/dgt-lector.js encuentra sus tableros, les pide las
   jugadas (0x83) y el reloj (0x81) uno por uno, y arma cada partida con
   chess.js. Cada tablero tiene su categoría (uno de los torneos de
   chess-results de la sección 1) y su mesa, y eso es todo lo que se
   configura: cuando js/pareo-dgt.js lee una ronda nueva de esa categoría y la
   crea en Lichess, el tablero empieza la partida nueva con los jugadores de su
   mesa y la empuja a esa ronda.

   Un tablero que sigue con la partida de la ronda anterior la termina primero
   (pasa a la nueva cuando tiene resultado o cuando las piezas vuelven a la
   posición inicial), y cada ronda se empuja siempre entera: lo de cada
   tablero queda guardado en esta computadora, también para no perderlo si se
   recarga la página.

   Ver «Transmitir sin LiveChess» en docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";

    const $ = (id) => document.getElementById(id);
    const CLAVE = "pareo-dgt-directo";
    const EMPUJAR_MS = 3000;     // a Lichess, como mucho cada 3 s por ronda
    const RELOJ_CADA = 3;        // el reloj, una vuelta de cada 3
    const ESPERA_MS = 300;       // una respuesta: 80 ms dice DGT, más lo que tarda el USB
    const RONDAS_GUARDADAS = 3;  // por categoría, las últimas rondas con sus partidas
    const EVAL_MIN = 15;         // la evaluación del motor en la sala: con 15 min o más de retraso
    const APURO_S = 60;          // apuro de tiempo: al que está en turno le queda menos de un minuto
    const VUELCO = 25;           // «la evaluación cambió»: 25 puntos o más en la barra (de 0 a 100) con una jugada
    const MATE_CERCA = 5;        // «mate a la vista»: el motor ve mate en 5 o menos
    const API = () => window.PareoDGTPagina;
    // Una pieza en la mano dura segundos; más que esto sin coincidir con
    // ninguna jugada es una pieza mal puesta o una jugada ilegal.
    const TRABADA_MS = window.PAREO_DGT_TRABADA_MS || 30000;
    // El reloj detenido sin jugadas después: tanto tiempo antes de preguntar
    // si terminó (una pausa corta del árbitro no es un final). Con jugadas
    // después de detenerlo, se pregunta enseguida: suelen ser de análisis.
    const PARADO_MS = window.PAREO_DGT_PARADO_MS || 15000;
    // La partida que no arrancó: tanto después de la hora de la ronda sin jugadas ni reloj corriendo (octava tanda).
    const SIN_ARRANCAR_MS = window.PAREO_DGT_SIN_ARRANCAR_MS || 5 * 60000;
    // Sin coincidir tanto tiempo, se buscan jugadas que el tablero no vio (un
    // corte de luz o de señal): una vez por cada cosa distinta que tenga encima.
    const REHACER_MS = window.PAREO_DGT_REHACER_MS || 5000;
    // Si ni así, y el reloj corre: se busca la partida en la memoria del tablero y, si no está, se sigue desde lo que tiene encima.
    const RECUPERAR_MS = Number(window.PAREO_DGT_RECUPERAR_MS) || 12000;
    const SOLTAR_MS = 5 * RECUPERAR_MS;                 // entre una vez y otra que se sueltan las jugadas de un tablero
    const QUIETA_MS = Math.min(4000, RECUPERAR_MS);     // sin que nadie mueva una pieza, para no tomar una jugada a medio hacer
    // Tableros que dejan de contestar con menos de esto entre uno y otro: un corte de la cadena.
    const CORTE_JUNTOS_MS = window.PAREO_DGT_CORTE_MS || 20000;
    const alertasDeAfuera = [];   // PareoDGTDirecto.agregarAlertas
    let sinRedDesde = null;    // desde cuándo Lichess no contesta por falta de internet
    let memoriaLeida = null;   // las partidas leídas de la memoria del tablero elegido: { dir, partidas }

    function leer() {
        try {
            const e = JSON.parse(localStorage.getItem(CLAVE) || "{}");
            const asignadas = {};
            for (const [d, a] of Object.entries(e.asignadas && typeof e.asignadas === "object" ? e.asignadas : {})) {
                // Antes había un solo torneo y se guardaba solo la mesa.
                if (a && typeof a === "object" && a.tnr && a.mesa) asignadas[d] = { tnr: String(a.tnr), mesa: Number(a.mesa) };
                else if (Number(a) && e.torneo) asignadas[d] = { tnr: String(e.torneo), mesa: Number(a) };
            }
            return { asignadas, conocidos: Array.isArray(e.conocidos) ? e.conocidos : [],
                grupos: Array.isArray(e.grupos) ? e.grupos.filter((g) => Array.isArray(g) && g.length).map((g) => g.map(Number).filter(Boolean)) : [],
                juegos: e.juegos && typeof e.juegos === "object" ? e.juegos : {}, sonido: !!e.sonido,
                rey: e.rey !== false, casillaRey: /^[a-h][1-8]$/.test(e.casillaRey || "") ? e.casillaRey : "e4",
                ultimaCategoria: typeof e.ultimaCategoria === "string" ? e.ultimaCategoria : "",
                terminadas: e.terminadas && typeof e.terminadas === "object" ? e.terminadas : {},
                incidentes: Array.isArray(e.incidentes) ? e.incidentes.filter((x) => x && x.hora && x.clave) : [],
                notas: e.notas && typeof e.notas === "object" ? e.notas : {},
                // Control de tiempo por categoría: { tnr: { min, inc } }, p. ej. 15+5.
                controles: e.controles && typeof e.controles === "object" ? e.controles : {},
                ordenMano: Array.isArray(e.ordenMano) ? e.ordenMano.map(Number).filter(Boolean) : [],
                // La partida de cada tablero mientras no se sabe la ronda: dir → { tnr, mesa, …partida }.
                sinRonda: e.sinRonda && typeof e.sinRonda === "object" ? e.sinRonda : {} };
        } catch (_) { return { asignadas: {}, conocidos: [], grupos: [], juegos: {}, sonido: false, rey: true, casillaRey: "e4", notas: {}, terminadas: {}, incidentes: [], controles: {}, ordenMano: [], sinRonda: {} }; }
    }
    const estado = leer();
    function guardar() {
        try { localStorage.setItem(CLAVE, JSON.stringify(estado)); } catch (_) { /* sigue en memoria */ }
    }

    const puertos = [];          // { serial, io, cadena, dirs, activo, nombre, ocupado }
    const tableros = new Map();  // dir → { dir, puerto, fallas, juego: { tnr, ronda, partida }, casillas, fila, celdas }
    const sucias = new Set();    // las rondas («tnr|n») con algo nuevo para Lichess
    const empujadas = {};        // «tnr|n» → { pgn, cuando, hora, error }

    const clave = (tnr, n) => tnr + "|" + n;
    const asignacion = (dir) => estado.asignadas[dir] || null;
    const nombreDe = (tnr) => { const t = (API() ? API().torneos() : []).find((x) => x.tnr === tnr); return t ? t.nombre : "tnr" + tnr; };

    // ------------------------------------------------------------ el puerto

    // Lo que crearCadena necesita de un puerto: escribir y esperar el próximo
    // mensaje entero (con un tope de tiempo).
    function puertoDe(serial, alFallar) {
        const flujo = DgtLector.crearFlujo();
        const cola = [];
        let avisar = null;
        const writer = serial.writable.getWriter();
        let ultimoByte = 0;
        let recibidos = 0;
        // Lo último que fue y vino por el cable, en hexadecimal, para ver qué
        // contesta un tablero de verdad («Bajar el registro» de cada puerto).
        const registro = [];
        const anotarBytes = (flecha, bytes) => {
            registro.push(HoraCR.hora(new Date()) + " " + String(Math.round(performance.now() % 100000)).padStart(5, "0") + " " + flecha + " " + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(" "));
            if (registro.length > 2000) registro.splice(0, registro.length - 2000);
        };
        const p = {
            writer,
            registro,
            // El último error de lectura (su nombre, p. ej. NetworkError) y
            // cuántos bytes llegaron antes: lo mira abrir() para decidir si
            // vuelve a abrir el puerto sin el búfer grande.
            fallo: null,
            get recibidos() { return recibidos; },
            async escribir(bytes) { anotarBytes("→", bytes); await writer.write(Uint8Array.from(bytes)); },
            vaciar() { flujo.vaciar(); cola.length = 0; },
            // ¿Siguen llegando bytes de un mensaje a medias? Un tablero con la
            // memoria llena manda miles de bytes (2829 el 6445 en la primera
            // cadena de verdad, 2/11: 3 s a 9600 baudios): no se le pregunta
            // encima ni se da por perdido mientras sigue mandando.
            recibiendo: () => flujo.pendiente() > 0 && performance.now() - ultimoByte < 400,
            esperar(ms) {
                if (cola.length) return Promise.resolve(cola.shift());
                return new Promise((resolver) => {
                    const t = setTimeout(() => { avisar = null; resolver(null); }, ms);
                    avisar = () => { clearTimeout(t); avisar = null; resolver(cola.shift() || null); };
                });
            },
            // Un error de lectura (el búfer de Chrome que se llenó, un byte mal
            // armado en el cable) no cierra el puerto: Chrome pone otro
            // `readable` y se sigue leyendo. Antes la lectura se moría ahí y
            // ningún tablero volvía a contestar (la primera cadena de verdad).
            async leer() {
                // Si Chrome no da otro `readable` tras el error, el mismo (ya
                // roto) no se vuelve a leer: sin esta comprobación, el bucle
                // daría vueltas sin fin.
                let anterior = null;
                while (serial.readable && serial.readable !== anterior) {
                    anterior = serial.readable;
                    p.reader = anterior.getReader();
                    try {
                        for (;;) {
                            const { value, done } = await p.reader.read();
                            if (done) return;
                            ultimoByte = performance.now();
                            recibidos += value.length;
                            if (p.fallo) { p.fallo = null; quitarAvisoDeLectura(); }
                            anotarBytes("←", value);
                            for (const m of flujo.empujar(value)) cola.push(m);
                            if (cola.length && avisar) avisar();
                        }
                    } catch (e) {
                        const nombre = (e && e.name) || "error";
                        p.fallo = nombre;
                        anotarBytes("! " + nombre + " (se sigue leyendo)", []);
                        flujo.vaciar();
                        if (alFallar) alFallar(nombre, recibidos);
                        if (!p.activo) return;
                    } finally { p.reader.releaseLock(); }
                }
            },
            activo: true,
        };
        p.leer().catch(() => { /* el puerto se cerró */ });
        return p;
    }

    // ------------------------------------------------------------ la partida de cada tablero

    // La ronda a la que va el tablero ahora: la última que salió de su categoría.
    function rondaObjetivo(t) {
        const a = asignacion(t.dir);
        const r = a && API() ? API().ronda(a.tnr) : null;
        return { tnr: a ? a.tnr : null, ronda: r ? r.ronda : 0 };
    }

    // La partida que se jugaba sin saber la ronda (se recargó la página mientras tanto).
    const sinRondaDe = (t, tnr) => { const g = estado.sinRonda[t.dir]; return g && tnr && g.tnr === tnr ? g : null; };
    function nuevoJuego(t, tnr, ronda) {
        const ahora = t.juego ? t.juego.partida.casillas() : t.casillas;
        const guardada = tnr && (ronda ? estado.juegos[clave(tnr, ronda)] && estado.juegos[clave(tnr, ronda)][t.dir] : sinRondaDe(t, tnr));
        // Las piezas se volvieron a armar cuando la partida de antes ya tenía
        // jugadas: lo que se jugó desde entonces es de esta partida, aunque la
        // ronda haya llegado tarde (sin internet no se lee chess-results).
        const repetir = !guardada && t.inicio && t.inicioTrasJugadas && t.desdeInicio.length;
        // propio: el resultado que vio el tablero (mate, ahogado); bandera: de qué color cayó; oficial: el de
        // chess-results que ya se le puso. Para «cuadrar los resultados» (ver resultadosQueNoCuadran).
        t.juego = { tnr, ronda, partida: DgtLector.crearPartida(Chess, guardada ? { guardada } : {}),
            propio: (guardada && guardada.propio) || null, bandera: (guardada && guardada.bandera) || null, oficial: (guardada && guardada.oficial) || null,
            puesto: (guardada && guardada.puesto) || null,   // puesto: el que se eligió a mano en la lista
            tramos: (guardada && guardada.tramos) || null, subida: (guardada && guardada.subida) || null,   // ver soltarYSeguir
            comentarios: (guardada && guardada.comentarios) || null };   // los del comentarista: { jugada (0 = la primera): texto }
        t.rehechas = null;
        t.vistos = -1;
        if (repetir) {
            t.juego.partida.tablero(t.inicio);
            t.juego.partida.memoria(t.desdeInicio);
            t.inicioTrasJugadas = false;
        } else if (ahora) t.juego.partida.tablero(ahora);
    }

    // Todo lo que pasó en el tablero desde la última vez que se armaron las
    // piezas en la posición inicial, para no perder las jugadas de una ronda
    // que se empezó antes de que la página supiera que había salido.
    const MAX_DESDE_INICIO = 5000;
    const armadoInicial = (c) => [DgtLector.colocacion(c), DgtLector.colocacion(c.slice().reverse())].includes(DgtLector.INICIAL);
    function registrar(t, eventos) {
        if (!t.fisico) return;
        for (const e of eventos) {
            if (e.tipo === "pieza") t.fisico[e.casilla] = e.pieza;
            if (e.tipo !== "pieza" && e.tipo !== "reloj") continue;
            if (e.tipo === "pieza" && armadoInicial(t.fisico)) {
                t.inicio = t.fisico.slice();
                t.desdeInicio = [];
                t.inicioTrasJugadas = !!(t.juego && t.juego.partida.jugadas().length);
                continue;
            }
            t.desdeInicio.push(e);
        }
        // Una sesión larguísima sin volver a armar: ya no se puede repetir desde el principio.
        if (t.desdeInicio.length > MAX_DESDE_INICIO) { t.desdeInicio = []; t.inicio = null; }
    }

    // Lo de este tablero en esta ronda, para empujarlo y para no perderlo.
    function anotarJuego(t) {
        const j = t.juego;
        const a = asignacion(t.dir);
        if (!j || !j.tnr || !a || a.tnr !== j.tnr) return;
        // Sin ronda (chess-results todavía no la dio, o la página no la pudo leer):
        // la partida se guarda igual, para no perderla si se recarga la página, y
        // pasa a su ronda en cuanto llega (adoptar). El 19/12/2026 se perdió así la
        // ronda 2 de «Jaque en Pijamas II»: solo estaba en la memoria de la pestaña.
        if (!j.ronda) {
            const jugadas = j.partida.jugadas().length;
            const previa = estado.sinRonda[t.dir];
            if (!jugadas) { if (previa) { delete estado.sinRonda[t.dir]; guardar(); } return; }
            const g = Object.assign(j.partida.guardar(), { tnr: j.tnr, mesa: a.mesa });
            if (JSON.stringify(previa) === JSON.stringify(g)) return;
            estado.sinRonda[t.dir] = g;
            guardar();
            return;
        }
        const k = clave(j.tnr, j.ronda);
        const g = Object.assign(j.partida.guardar(), { mesa: a.mesa }, j.propio ? { propio: j.propio } : {}, j.bandera ? { bandera: j.bandera } : {}, j.oficial ? { oficial: j.oficial } : {}, j.puesto ? { puesto: j.puesto } : {}, j.tramos ? { tramos: j.tramos } : {}, j.subida ? { subida: j.subida } : {}, j.comentarios && Object.keys(j.comentarios).length ? { comentarios: j.comentarios } : {});
        estado.juegos[k] = estado.juegos[k] || {};
        if (JSON.stringify(estado.juegos[k][t.dir]) === JSON.stringify(g)) return;
        // Una mesa, un tablero: si la tenía otro en esta ronda sin jugadas, la suelta.
        for (const [d, otro] of Object.entries(estado.juegos[k])) if (Number(d) !== t.dir && otro.mesa === a.mesa && !otro.jugadas.length) delete estado.juegos[k][d];
        estado.juegos[k][t.dir] = g;
        podar(j.tnr);
        guardar();
        sucias.add(k);
    }

    // De cada categoría quedan solo las últimas rondas.
    // La ronda que se va queda como PGN en el archivo, para «PGN de todo el torneo».
    function podar(tnr) {
        const rondas = Object.keys(estado.juegos).filter((k) => k.startsWith(tnr + "|")).map((k) => Number(k.split("|")[1])).sort((a, b) => b - a);
        for (const n of rondas.slice(RONDAS_GUARDADAS)) {
            const r = API() ? API().ronda(tnr, n) : null;
            if (r) archivar(tnr, n, pgnDe(clave(tnr, n), r));
            delete estado.juegos[clave(tnr, n)];
        }
    }
    const CLAVE_ARCHIVO = "pareo-dgt-directo-archivo";
    function archivo() { try { const a = JSON.parse(localStorage.getItem(CLAVE_ARCHIVO) || "{}"); return a && typeof a === "object" ? a : {}; } catch (_) { return {}; } }
    function archivar(tnr, n, pgn) {
        const a = archivo();
        a[tnr] = a[tnr] || {};
        a[tnr][n] = pgn;
        try { localStorage.setItem(CLAVE_ARCHIVO, JSON.stringify(a)); } catch (_) { API() && API().anotar("No cabe más en el archivo de esta computadora: el PGN de la ronda " + n + " de " + nombreDe(tnr) + " no queda para «PGN de todo el torneo». Bájalo ahora con «PGN de la ronda».", { error: true }); }
    }

    // Antes de leer: ¿sigue en la partida que tiene? Cambia si cambió su
    // categoría, o si salió la ronda nueva y la de ahora no empezó o ya terminó.
    // La partida que se empezó sin saber la ronda es de la ronda que acaba de
    // llegar: se queda con sus jugadas y pasa a esa ronda (y de ahí a Lichess).
    // No si en esa ronda este tablero ya tiene una partida con jugadas guardada.
    function adoptar(t, obj) {
        if (!t.juego || t.juego.ronda || !obj.ronda || t.juego.tnr !== obj.tnr) return false;
        const ya = estado.juegos[clave(obj.tnr, obj.ronda)] && estado.juegos[clave(obj.tnr, obj.ronda)][t.dir];
        if (ya && ya.jugadas && ya.jugadas.length) return false;
        if (!t.juego.partida.jugadas().length) return false;
        t.juego.ronda = obj.ronda;
        delete estado.sinRonda[t.dir];
        anotarJuego(t);
        guardar();
        pintarFila(t);
        return true;
    }

    function alDia(t) {
        const obj = rondaObjetivo(t);
        if (!t.juego || t.juego.tnr !== obj.tnr) { nuevoJuego(t, obj.tnr, obj.ronda); return; }
        if (t.juego.ronda === obj.ronda) return;
        if (adoptar(t, obj)) return;
        const p = t.juego.partida;
        if (!p.jugadas().length || p.resultado() !== "*") { anotarJuego(t); nuevoJuego(t, obj.tnr, obj.ronda); }
    }

    // Después de leer: la partida de la ronda anterior que se termina (con
    // resultado o con las piezas otra vez en la posición inicial) deja lugar a
    // la nueva.
    function despues(t) {
        const b = t.juego && t.juego.partida.resultado() === "*" ? t.juego.partida.bandera() : null;
        if (b && b.color && !t.juego.bandera) t.juego.bandera = b.color;
        resultadoOficial(t);
        anotarJuego(t);
        const obj = rondaObjetivo(t);
        if (!t.juego || t.juego.ronda === obj.ronda) return;
        if (adoptar(t, obj)) return;
        const p = t.juego.partida;
        const armado = [DgtLector.colocacion(p.casillas()), DgtLector.colocacion(p.casillas().reverse())].includes(DgtLector.INICIAL);
        // También si las piezas ya se armaron y se está jugando la nueva
        // (la ronda llegó tarde): nuevoJuego repite lo que se jugó desde entonces.
        if (p.resultado() !== "*" || armado || t.inicioTrasJugadas) { nuevoJuego(t, obj.tnr, obj.ronda); anotarJuego(t); pintarFila(t); }
    }

    // El resultado que anotó el árbitro en chess-results (para emparejar la
    // ronda siguiente) es el oficial: llega solo, sin marcarlo otra vez acá.
    function resultadoDeMesa(r, mesa) {
        const m = r && r.pareo && (r.pareo.mesas || []).find((x) => x.mesa === mesa);
        return m ? PareoDGT.resultadoCR(m.resultado) : null;
    }
    function resultadoOficial(t) {
        const j = t.juego, a = asignacion(t.dir);
        if (!j || !j.tnr || !j.ronda || !a || a.tnr !== j.tnr || !API()) return;
        const res = resultadoDeMesa(API().ronda(j.tnr, j.ronda), a.mesa);
        const p = j.partida;
        // Lo que vio el tablero se guarda antes de que lo tape el oficial.
        if (p.resultado() !== "*" && p.resultado() !== j.oficial && p.resultado() !== j.puesto && !j.propio) j.propio = p.resultado();
        if (res && res !== p.resultado()) p.ponerResultado(res);
        if (res) j.oficial = res;
    }

    // ------------------------------------------------------------ leer los tableros

    // Un solo pedido a la vez por puerto: si «Buscar tableros otra vez» se
    // mezcla con la lectura, las respuestas de uno le llegan al otro.
    function enTurno(p, fn) {
        const r = p.ocupado.then(fn);
        p.ocupado = r.catch(() => {});
        return r;
    }

    async function primeraVez(t, cadena) {
        await cadena.cambios(t.dir);                    // lo de antes de conectar no es de esta partida
        const r = await cadena.tablero(t.dir);
        if (!r.error) {
            t.casillas = r.casillas;
            t.fisico = r.casillas.slice();
            t.desdeInicio = [];
            t.inicio = armadoInicial(t.fisico) ? t.fisico.slice() : null;
            t.inicioTrasJugadas = false;
        }
        alDia(t);
        if (!r.error) t.juego.partida.tablero(r.casillas);
        despues(t);
        refrescarVista(t);
    }

    async function leerPosicion(p, t) {
        await p.cadena.cambios(t.dir);          // lo pendiente ya está en la posición que sigue
        const c = await p.cadena.tablero(t.dir);
        if (c.error) return false;
        t.casillas = c.casillas;
        t.fisico = c.casillas.slice();
        t.desdeInicio = [];
        t.inicio = armadoInicial(t.fisico) ? t.fisico.slice() : null;
        t.inicioTrasJugadas = false;
        if (t.juego) t.juego.partida.tablero(c.casillas);
        refrescarVista(t);
        return true;
    }

    async function leerUno(p, t, n) {
        alDia(t);
        // Al conectar no contestó su posición: hasta tenerla, lo que hay encima
        // no se sabe. El 26/12/2026 cuatro mesas a media partida se quedaron así,
        // como si casi no se hubiera movido nada, y no se recuperaban.
        if (!t.fisico && n % 5 === 0) await leerPosicion(p, t);
        const t0 = performance.now();
        const c = await p.cadena.cambios(t.dir);
        anotarSalud(t, c.error ? null : performance.now() - t0);
        if (c.error) { t.fallas += 1; if (t.fallas === 3) t.caidoDesde = Date.now(); pintarFila(t); return; }
        t.fallas = 0;
        t.caidoDesde = null;
        registrar(t, c.eventos);
        if (c.eventos.some((e) => e.tipo === "pieza")) refrescarVista(t);
        if (identificar && c.eventos.some((e) => e.tipo === "pieza")) marcarFila(t);
        const partida = t.juego.partida;
        partida.memoria(c.eventos);
        if (estado.rey || recorrido) reyEnLaCasilla(t, c.eventos);
        resultadoPorReyes(t);
        if (n % RELOJ_CADA === 0) {
            const r = await p.cadena.reloj(t.dir);
            if (!r.error) {
                const antes = JSON.stringify([partida.ultimoReloj(), partida.blancasA()]);
                partida.reloj(r.reloj);
                if (r.reloj) t.relojHora = Date.now();
                // El reloj cambió sin jugada nueva (lo pusieron a correr, corre
                // el tiempo): el panel y la sala también, no solo con jugadas.
                if (JSON.stringify([partida.ultimoReloj(), partida.blancasA()]) !== antes) {
                    if (elegido === t.dir) pintarDetalle();
                    pintarRelojDeFila(t);
                    pintarSalaPronto();
                }
            }
        }
        rehacerSiHaceFalta(t);
        await recuperarSiHaceFalta(p, t);
        despues(t);
        // También si salió la ronda nueva y este tablero todavía termina la anterior.
        if (t.juego.partida.cambios !== t.vistos || rondaObjetivo(t).ronda !== t.objetivoVisto) pintarFila(t);
    }

    // ------------------------------------------------------------ la salud de cada tablero

    // Cada lectura de cada tablero cuenta: si contestó, cuánto tardó, y cuántas
    // veces se cayó (3 lecturas seguidas sin respuesta). Un tablero que falla
    // seguido o contesta lento suele ser un cable flojo o un conector sucio, y
    // se cambia entre rondas, no a media partida. Solo en esta computadora y
    // desde que se abrió la página (o desde «Empezar a contar de nuevo»).
    // A 9600 baudios, un tablero sin jugadas nuevas contesta en ~100 ms.
    const SALUD_FALLOS = 0.05;   // 1 de cada 20 lecturas sin respuesta: hay que mirarlo
    const SALUD_LENTO_MS = 400;
    const SALUD_MINIMO = 40;     // lecturas antes de juzgar (un arranque no es una tendencia)
    let saludDesde = Date.now();
    function salud(t) { return t.salud || (t.salud = { lecturas: 0, fallos: 0, caidas: 0, ms: 0, ok: 0, max: 0 }); }
    function anotarSalud(t, ms) {
        const s = salud(t);
        s.lecturas += 1;
        if (ms == null) { s.fallos += 1; if (t.fallas === 2) s.caidas += 1; return; }   // esta es la tercera seguida
        s.ok += 1; s.ms += ms; if (ms > s.max) s.max = ms;
    }
    // Lo que hay que decir de un tablero, o null si anda bien.
    function problemaDeSalud(t) {
        const s = t.salud;
        if (!s) return null;
        const out = [];
        // Una caída ya es para mirar (un cable que alguien pateó); lo demás, con lecturas suficientes.
        if (s.caidas) out.push("se cayó " + (s.caidas === 1 ? "1 vez" : s.caidas + " veces"));
        if (s.lecturas >= SALUD_MINIMO) {
            const tasa = s.fallos / s.lecturas, media = s.ok ? s.ms / s.ok : 0;
            if (tasa >= SALUD_FALLOS) out.push("no contesta " + Math.round(tasa * 100) + " % de las veces");
            if (media >= SALUD_LENTO_MS) out.push("tarda " + Math.round(media) + " ms en contestar");
        }
        return out.length ? out.join(", ") : null;
    }
    function pintarSalud() {
        const det = $("directo-salud");
        if (!det || !det.open) return;
        const filas = [...tableros.values()].map((t) => {
            const s = salud(t), media = s.ok ? Math.round(s.ms / s.ok) : null;
            return { t, s, media, tasa: s.lecturas ? s.fallos / s.lecturas : 0, prob: problemaDeSalud(t) };
        }).sort((x, y) => (!!y.prob - !!x.prob) || y.s.caidas - x.s.caidas || y.tasa - x.tasa || (y.media || 0) - (x.media || 0) || porMesa(x.t, y.t));
        const firma = filas.map((x) => [x.t.dir, x.s.lecturas, x.s.fallos, x.s.caidas, x.media, x.prob].join(":")).join("|");
        const cuerpo = $("directo-salud-filas");
        if (cuerpo.dataset.firma !== firma) {
            cuerpo.dataset.firma = firma;
            cuerpo.textContent = "";
            for (const x of filas) {
                const tr = document.createElement("tr");
                tr.dataset.dir = String(x.t.dir);
                const a = asignacion(x.t.dir);
                const celdas = [
                    x.t.dir + (a ? " · mesa " + a.mesa : ""),
                    String(x.s.lecturas),
                    x.s.fallos ? x.s.fallos + " (" + (x.tasa * 100).toFixed(x.tasa < 0.01 ? 1 : 0) + " %)" : "0",
                    String(x.s.caidas),
                    x.media == null ? "—" : x.media + " / " + Math.round(x.s.max) + " ms",
                    x.prob ? "Revisar: " + x.prob : x.s.lecturas < SALUD_MINIMO ? "Pocas lecturas todavía" : "Bien",
                ];
                celdas.forEach((txt, i) => {
                    const td = document.createElement(i ? "td" : "th");
                    if (!i) td.scope = "row";
                    td.className = "py-1 pr-3 text-left align-top" + (i && i < 5 ? " tabular-nums" : "") + (i === 5 && x.prob ? " font-semibold text-red-800 dark:text-red-200" : "");
                    td.textContent = txt;
                    tr.append(td);
                });
                cuerpo.append(tr);
            }
        }
        $("directo-salud-vacio").hidden = filas.length > 0;
        const malos = filas.filter((x) => x.prob).length;
        $("directo-salud-resumen").textContent = !filas.length ? "" :
            (malos ? malos + " tablero" + (malos === 1 ? "" : "s") + " para revisar entre rondas." : "Todos contestan bien.") + " Desde las " + horaDe(saludDesde).slice(0, 5) + ".";
    }
    function saludDeNuevo() {
        for (const t of tableros.values()) t.salud = null;
        saludDesde = Date.now();
        $("directo-salud-filas").dataset.firma = "";
        API() && API().anotar("Salud de los tableros: se empezó a contar de nuevo.");
        pintarSalud();
        pintarAlertas();
    }

    function rehacerSiHaceFalta(t) {
        const p = t.juego && t.juego.partida;
        const desde = p && p.trabadaDesde();
        if (desde == null || t.reyMostrado || Date.now() - desde < REHACER_MS) return;
        const clave = DgtLector.colocacion(p.casillas());
        if (t.rehacerVisto === clave) return;
        t.rehacerVisto = clave;
        const r = p.rehacer(6);
        if (!r) return;
        t.rehechas = { jugadas: r.jugadas, dudoso: r.dudoso, desde: p.jugadas().length - r.jugadas.length };
        API() && API().anotar("Tablero " + t.dir + " (" + dondeEsta(t) + "): se rehicieron " + r.jugadas.length + " jugadas que el tablero no vio (" + r.jugadas.map(espanol).join(", ") + ")" + (r.dudoso ? "; hay otro orden posible: revísalo con la planilla" : "") + ".");
        anotarJuego(t);
        pintarFila(t);
    }

    // La partida que perdió demasiadas jugadas para rehacerlas (la página estuvo
    // cerrada o sin leer con las partidas andando): el 26/12/2026, en la ronda 1
    // del Metropolitano, nueve mesas quedaron en «Lista para empezar» toda la
    // partida. Solo con el reloj corriendo: antes de empezar, unas piezas mal
    // puestas no son una partida (la memoria sí se mira siempre: solo entra una
    // partida con jugadas que termine en lo que hay encima). Corre dentro del turno del puerto (leerUno).
    async function recuperarSiHaceFalta(p, t) {
        const j = t.juego, pa = j && j.partida, desde = pa && pa.trabadaDesde(), rl = pa && pa.ultimoReloj();
        if (desde == null) { t.quieta = null; return; }
        const pos = DgtLector.colocacion(pa.casillas());
        if (!t.quieta || t.quieta.pos !== pos) t.quieta = { pos, desde: Date.now() };
        if (!j.tnr || !j.ronda || t.reyMostrado || Date.now() - desde < RECUPERAR_MS) return;
        const n = pa.jugadas().length;
        if ((n || !pa.desde()) && pa.diferencias().length <= 4) return;   // una pieza en la mano o mal puesta
        if (!pa.desde() && (j.memoriaVeces || 0) < 2) {            // dos veces por partida: una memoria llena tarda unos 9 s
            if (Date.now() - (j.memoriaHora || 0) < RECUPERAR_MS) return;
            j.memoriaVeces = (j.memoriaVeces || 0) + 1;
            await deLaMemoria(p, t);
            j.memoriaHora = Date.now();
            return;
        }
        // Sin ver correr el reloj (sin cable, o antes de empezar) no se cambia sola: lo ofrece el panel.
        if (!rl || !rl.corriendo || Date.now() - t.quieta.desde < QUIETA_MS) return;
        // Con jugadas: se sigue publicando lo que se ve en el tablero (lo pidió el dueño el 26/12/2026).
        if (n) {
            if (Date.now() - (t.soltada || 0) < SOLTAR_MS || !pa.puedeSerMasAdelante()) return;
            t.soltada = Date.now();
            soltarYSeguir(t);
            return;
        }
        const primera = !pa.desde();
        if (!pa.seguirDesdeAqui()) return;
        if (primera) API() && API().anotar("Tablero " + t.dir + " (" + dondeEsta(t) + "): faltan las primeras jugadas y no están en su memoria. La partida sigue desde la posición que tiene encima.");
    }
    async function deLaMemoria(p, t) {
        const r = await p.cadena.memoria(t.dir);
        // Por si pedir la memoria mueve el puntero de los cambios: se tira lo
        // pendiente y se lee el tablero entero, que es lo que vale.
        await leerPosicion(p, t);
        if (r.error) return false;
        return ponerDeMemoria(t, DgtLector.partidasPorCaminos(Chess, r.eventos, { ms: 6000 }));
    }
    // La partida tiene jugadas, se trabó y no está en la memoria: sigue desde lo
    // que hay encima. Las jugadas de antes quedan en `tramos`. Lichess no cambia
    // la posición inicial de una partida con jugadas, así que hay que borrarla de
    // la ronda para que entre otra vez: mientras no se borre, `subida` es lo que
    // Lichess ya tiene y se le sigue mandando igual (ver sacarDeLichess).
    function soltarYSeguir(t) {
        const j = t.juego, pa = j.partida, h = pa.jugadas();
        const tramo = { jugadas: h, tiempos: pa.tiempos(), ...(pa.desde() ? { desde: pa.desde() } : {}) };
        const listo = pa.seguirDesdeAqui(true);
        API() && API().anotar("Tablero " + t.dir + " (" + dondeEsta(t) + "): " + (listo ? "sigue desde la posición que tiene encima." + (h.length ? " Las jugadas que tenía: " + h.map(espanol).join(" ") + ". Complétala con la planilla." : "") : "no se pudo seguir desde esa posición: tiene que haber un rey de cada color, y ningún peón en la primera ni en la última fila."), listo ? {} : { error: true });
        if (!listo) return false;
        if (h.length) {
            j.tramos = (j.tramos || []).concat([tramo]);
            if (!j.subida) j.subida = tramo;
        }
        j.comentarios = null;
        t.rehechas = null;
        anotarJuego(t);
        pintarFila(t);
        pintarAlertas();
        return true;
    }
    // Lo pide una persona, desde el panel.
    async function seguirDesdeAhora(t) {
        const j = t.juego, h = j.partida.jugadas();
        const ok = await Avisos.confirmar((h.length ? "Se quita" + (h.length === 1 ? " la jugada anotada" : "n las " + h.length + " jugadas anotadas") + " y la partida sigue" : "La partida sigue") + " desde las piezas que hay ahora en el tablero." + (h.length ? " En Lichess la partida se reemplaza sola, y las jugadas de antes quedan en la bitácora." : ""),
            { titulo: "¿Seguir desde la posición de ahora?", aceptar: "Seguir desde aquí" });
        if (!ok || t.juego !== j) return;
        soltarYSeguir(t);
    }
    // La más nueva de las partidas de la memoria que termine en lo que el tablero tiene encima.
    function ponerDeMemoria(t, partidas) {
        const pa = t.juego.partida, x = partidas.slice(-3).reverse().find((y) => pa.ponerDeMemoria(y));
        if (!x) return false;
        API() && API().anotar("Tablero " + t.dir + " (" + dondeEsta(t) + "): la partida se recuperó de la memoria del tablero, con " + x.jugadas.length + " jugadas" + (x.dudoso ? "; hay otro orden posible: revísalo con la planilla" : "") + ".");
        anotarJuego(t);
        pintarFila(t);
        return true;
    }

    async function vuelta(p, n) {
        for (const dir of [...p.dirs]) {
            if (!p.activo) return;
            const t = tableros.get(dir);
            if (t) await enTurno(p, () => leerUno(p, t, n));
        }
    }

    async function leerSiempre(p) {
        for (let n = 0; p.activo; n++) {
            await vuelta(p, n);
            if (!p.dirs.length) await new Promise((r) => setTimeout(r, 1000));
            empujar();
        }
    }

    async function buscar(p) {
        p.buscando = true;
        pintarPuertos();
        const libre = (d) => !tableros.has(d) || tableros.get(d).puerto === p;
        const conocidos = estado.conocidos.filter(libre);
        // Los que se encontraron juntos la vez pasada, cada cadena por su lado:
        // así se reconoce enseguida la cadena de este puerto (ver encontrar()).
        const grupos = estado.grupos.map((g) => g.filter(libre)).filter((g) => g.length);
        const desde = performance.now();
        const hallados = await enTurno(p, async () => {
            const h = await p.cadena.encontrar(conocidos, { grupos });
            for (const dir of h) {
                if (!tableros.has(dir)) {
                    const t = { dir, puerto: p, fallas: 0 };
                    tableros.set(dir, t);
                    await primeraVez(t, p.cadena);
                }
                if (!p.dirs.includes(dir)) p.dirs.push(dir);
            }
            return h;
        });
        p.dirs.sort((a, b) => a - b);
        estado.conocidos = [...new Set(estado.conocidos.concat(hallados))].slice(-500);
        if (hallados.length) estado.grupos = [hallados.slice()].concat(estado.grupos.map((g) => g.filter((d) => !hallados.includes(d)))).filter((g) => g.length).slice(0, 20);
        p.busqueda = Math.round((performance.now() - desde) / 1000);
        guardar();
        p.buscando = false;
        API() && API().anotar(p.nombre + ": " + hallados.length + " tablero" + (hallados.length === 1 ? "" : "s") + " encontrado" + (hallados.length === 1 ? "" : "s") + (hallados.length ? " (" + hallados.join(", ") + ") en " + p.busqueda + " s" : ". ¿Está cerrado LiveChess? ¿Tienen corriente?") + ".", hallados.length ? {} : { error: true });
        pintarPuertos();
        pintarTableros();
    }

    async function conectar() {
        $("directo-error").textContent = "";
        if (!navigator.serial) { $("directo-error").textContent = "Este navegador no puede usar puertos COM. Usa Chrome o Edge en la computadora."; return; }
        let serial;
        try { serial = await navigator.serial.requestPort(); }
        catch (e) { if (e && e.name !== "NotFoundError") $("directo-error").textContent = "No se pudo elegir el puerto: " + e.message; return; }
        await abrir(serial);
    }

    // Al recargar la página (o al volver a prender la computadora) los puertos
    // a los que ya se les dio permiso se abren solos: Chrome los da con
    // getPorts() sin pedir un clic. Solo los USB (los tableros DGT y los
    // adaptadores de las cadenas): un puerto de com0com no dice de qué aparato
    // es, y puede ser el del tablero virtual de la sección 6.
    async function reconectar() {
        if (!navigator.serial || !navigator.serial.getPorts) return;
        let lista = [];
        try { lista = await navigator.serial.getPorts(); } catch (_) { return; }
        const usb = lista.filter((s) => { const i = s.getInfo ? s.getInfo() : {}; return i.usbVendorId && !puertos.some((p) => p.serial === s); });
        if (!usb.length) return;
        API() && API().anotar("Transmitir sin LiveChess: " + usb.length + " puerto" + (usb.length === 1 ? "" : "s") + " USB que ya tenía" + (usb.length === 1 ? "" : "n") + " permiso, conectado" + (usb.length === 1 ? "" : "s") + " sin tocar nada.");
        // Todos a la vez: cada cadena se busca por su lado (antes, uno detrás
        // de otro, la tercera esperaba a las otras dos).
        await Promise.all(usb.map((s) => abrir(s)));
    }

    // «Failed to open serial port» es lo único que dice Windows cuando el
    // puerto ya lo tiene otro: se dice qué revisar, de lo más común a lo menos.
    const OCUPADO = "Revisa, en este orden: que LiveChess esté cerrado del todo (también su ícono junto al reloj de Windows: cerrar la ventana no siempre lo cierra); " +
        "que no haya otra pestaña con Pareo para DGT abierta (al abrirse conecta sola los puertos USB que ya conoce); " +
        "si es un puerto de com0com, que no sea la punta del tablero virtual (elige la otra del par); " +
        "y, si nada de eso, desconecta el cable USB, vuelve a conectarlo y toca otra vez «Conectar un puerto».";

    // Lo que se le dice a quien conecta cuando el puerto falla al leer. Es el
    // mismo puerto que usa LiveChess: si LiveChess lo detecta, casi siempre es
    // el cable, el tablero sin corriente o un programa que sigue abierto.
    function ponerAvisoDeLectura(nombre, bytes) {
        const el = $("directo-error");
        el.textContent = "No se pudo leer el puerto (" + nombre + ", " + (bytes ? bytes + " bytes recibidos" : "ningún byte recibido") + "). " +
            "Revisa: que el cable sea de datos y esté firme en el tablero y en la computadora; que el tablero tenga corriente; " +
            "que LiveChess esté cerrado del todo; y toca «Conectar un puerto» otra vez. Si vuelve a pasar, baja el registro de ese puerto y mándalo.";
        el.dataset.lectura = "1";
    }
    function quitarAvisoDeLectura() {
        const el = $("directo-error");
        if (el.dataset.lectura) { el.textContent = ""; delete el.dataset.lectura; }
    }

    async function abrir(serial, sinBuferGrande) {
        if (puertos.some((p) => p.serial === serial)) { $("directo-error").textContent = "Ese puerto ya está conectado aquí."; return; }
        const virtuales = window.PareoDGTVirtual ? window.PareoDGTVirtual.puertos() : [];
        if (virtuales.includes(serial)) { $("directo-error").textContent = "Ese es el puerto del tablero virtual (sección 6): aquí va la otra punta del par de com0com."; return; }
        // Con el búfer de lectura grande: el de Chrome es de 255 bytes, y el
        // volcado de la memoria de un tablero puede pasar de 2000. Si el puerto
        // falla al leer antes de recibir nada, se vuelve a abrir sin él (ver abajo).
        try { await serial.open(sinBuferGrande ? { baudRate: 9600 } : { baudRate: 9600, bufferSize: 65536 }); }
        catch (e) {
            $("directo-error").textContent = e && e.name === "InvalidStateError" ? "Ese puerto ya está abierto en esta página." :
                "No se pudo abrir ese puerto: otro programa lo tiene abierto. " + OCUPADO + " (Detalle: " + (e && e.message) + ")";
            return;
        }
        try { if (serial.setSignals) await serial.setSignals({ dataTerminalReady: true, requestToSend: true }); } catch (_) { /* no todos */ }
        const info = serial.getInfo ? serial.getInfo() : {};
        const p = { serial, dirs: [], activo: true, ocupado: Promise.resolve(), nombre: serial.simulado ? "Tableros simulados (ensayo)" : "Puerto " + (puertos.length + 1) + (info.usbProductId ? " (USB)" : "") };
        p.io = puertoDe(serial, ponerAvisoDeLectura);
        p.cadena = DgtLector.crearCadena(p.io, { espera: ESPERA_MS });
        puertos.push(p);
        pintarPuertos();
        // Para que las rondas nuevas lleguen solas, chess-results se vigila.
        if (API() && !API().vigilando()) { API().vigilar(); API().anotar("Transmitir sin LiveChess: se empezó a vigilar chess-results, para que cada ronda nueva llegue sola a los tableros."); }
        await buscar(p);
        // Un puerto que falla al leer antes de recibir nada no encuentra
        // tableros, y suele ser el búfer grande: se vuelve a abrir una vez sin él.
        if (!p.dirs.length && p.io.fallo && !p.io.recibidos && !sinBuferGrande) {
            API() && API().anotar(p.nombre + ": falló al leer antes de recibir nada; se vuelve a abrir sin el búfer grande.", { error: true });
            await soltar(p);
            return abrir(serial, true);
        }
        if (p.dirs.length) quitarAvisoDeLectura();
        leerSiempre(p);
    }

    // Cierra el puerto y lo saca de la lista, sin quitarle el permiso.
    async function soltar(p) {
        p.activo = false;
        p.io.activo = false;
        for (const d of p.dirs) tableros.delete(d);
        try { if (p.io.reader) await p.io.reader.cancel(); } catch (_) { /* cerrado */ }
        try { p.io.writer.releaseLock(); } catch (_) { /* nada */ }
        try { await p.serial.close(); } catch (_) { /* nada */ }
        puertos.splice(puertos.indexOf(p), 1);
        pintarPuertos();
        pintarTableros();
    }

    async function desconectar(p) {
        await soltar(p);
        // Desconectado a propósito: que no se vuelva a abrir solo al recargar.
        try { if (p.serial.forget) await p.serial.forget(); } catch (_) { /* nada */ }
    }

    // ------------------------------------------------------------ Lichess

    // El PGN de una ronda entera: el pareo de todas sus mesas, con las
    // jugadas de cada tablero que jugó en ella (también los que ya pasaron a la
    // ronda siguiente).
    function pgnDe(k, r, paraLichess) {
        const jugadas = {};
        for (const g of Object.values(estado.juegos[k] || {})) {
            const res = resultadoDeMesa(r, g.mesa) || g.resultado;
            if (!g.jugadas.length && res === "*" && !g.desde) continue;
            const x = (paraLichess && g.subida) || g;
            jugadas[g.mesa] = { texto: DgtLector.textoPgn(x.jugadas, x.tiempos, res, x.comentarios), resultado: res, desde: x.desde };
        }
        // Las mesas sin tablero (o que no se transmiten) también llevan el
        // resultado de chess-results.
        for (const m of (r.pareo && r.pareo.mesas) || []) {
            const res = PareoDGT.resultadoCR(m.resultado);
            if (res && !jugadas[m.mesa]) jugadas[m.mesa] = { texto: res, resultado: res };
        }
        return PareoDGT.pgn(r.pareo, Object.assign({ mesas: r.mesas, jugadas }, API().opcionesPgn()));
    }

    // Mientras dura el ensayo de la sala (tableros simulados) nada va a Lichess.
    const ensayando = () => !!(window.PareoDGTSimulador && window.PareoDGTSimulador.activo());
    // Saca de la ronda de Lichess (y de la copia privada) las partidas que se
    // reemplazan (`subida`). Si una no se puede, se queda como está allá, las
    // demás mesas se siguen subiendo, y se vuelve a intentar.
    async function sacarDeLichess(k, r) {
        const js = Object.entries(estado.juegos[k] || {}).filter(([, g]) => g.subida);
        const listas = {};
        for (const [dir, g] of js) {
            const mesa = PareoDGT.partidas(r.pareo, { mesas: r.mesas }).find((m) => m.mesa === g.mesa);
            if (!mesa) continue;
            const subida = g.subida, avisar = "error-sacar-" + k + "-" + dir;
            try {
                for (const ronda of [r.lichess, r.privada]) {
                    if (!ronda) continue;
                    if (!listas[ronda.id]) {
                        const d = await API().lichessGet("/api/broadcast/-/-/" + ronda.id);
                        if (!d || !Array.isArray(d.games)) throw new Error("Lichess no dio la lista de partidas");
                        listas[ronda.id] = d.games;
                    }
                    const x = listas[ronda.id].find((y) => y && y.id && Array.isArray(y.players) && [mesa.blancas, mesa.negras].every((q, i) => y.players[i] && mismoNombre(y.players[i].name, q.nombre)));
                    if (!x) continue;
                    await API().borrarPartida(ronda.id, x.id);
                    listas[ronda.id] = listas[ronda.id].filter((y) => y !== x);
                }
            } catch (err) {
                if (esDeRed(err)) throw err;
                if (!sacarConError.has(avisar)) API().anotar("Mesa " + g.mesa + ": no se pudo reemplazar la partida en Lichess. " + err.message + ". Se vuelve a intentar; si sigue, bórrala a mano en la ronda.", { error: true });
                sacarConError.add(avisar);
                continue;
            }
            sacarConError.delete(avisar);
            // Mientras se borraba pudo entrar otra jugada: la partida guardada de ahora.
            const ahora = estado.juegos[k] && estado.juegos[k][dir], t = tableros.get(Number(dir));
            if (ahora) delete ahora.subida;
            if (t && t.juego && t.juego.subida && clave(t.juego.tnr, t.juego.ronda) === k && JSON.stringify(t.juego.subida) === JSON.stringify(subida)) t.juego.subida = null;
            guardar();
        }
        return Object.values(estado.juegos[k] || {}).some((g) => g.subida);
    }
    const sacarConError = new Set();
    const mismoNombre = (a, b) => { const n = (s) => PareoDGT.quitarTildes(String(s || "")).toLowerCase().replace(/[^a-z0-9]/g, ""); return !!n(a) && n(a) === n(b); };

    async function empujar() {
        if (ensayando()) return;
        if (!API() || !API().lichessListo()) { pintarEstado(); return; }
        for (const k of [...sucias]) {
            const [tnr, n] = k.split("|");
            const r = API().ronda(tnr, Number(n));
            if (!r || !r.lichess) continue;                 // todavía no está en Lichess: se espera
            const e = empujadas[k] = empujadas[k] || {};
            if (e.ocupado || Date.now() - (e.cuando || 0) < EMPUJAR_MS) continue;
            const porSacar = Object.values(estado.juegos[k] || {}).some((g) => g.subida);
            if (!porSacar && pgnDe(k, r, true) === e.pgn) { sucias.delete(k); continue; }
            e.ocupado = true;
            e.cuando = Date.now();
            try {
                const falta = porSacar && await sacarDeLichess(k, r);
                const pgn = pgnDe(k, r, true);
                await API().empujar(r.lichess.id, pgn);
                // La copia privada sin atraso para los árbitros (si existe): la misma jugada, al mismo tiempo. Si falla,
                // no frena la pública: se anota y va en el próximo envío.
                if (r.privada) await API().empujar(r.privada.id, pgn).catch((err) => API().anotar("«" + r.nombre + "», ronda " + n + ": no llegó a la copia de los árbitros. " + err.message + ".", { error: true }));
                e.pgn = pgn;
                e.error = "";
                volverRed();
                e.hora = HoraCR.hora(new Date(), { hour: "numeric", minute: "2-digit", second: "2-digit" }).replace(/\.$/, "");
                if (!falta) sucias.delete(k);
            } catch (err) {
                if (esDeRed(err)) perderRed();
                if (e.error !== err.message) API().anotar("«" + r.nombre + "», ronda " + n + ": no se pudo subir a Lichess. " + err.message + ". Se vuelve a intentar.", { error: true });
                e.error = err.message;
            }
            e.ocupado = false;
        }
        pintarEstado();
    }

    // ------------------------------------------------------------ la pantalla

    function pintarEstado() {
        const n = tableros.size;
        const ul = $("directo-categorias");
        const items = [];
        if (!puertos.length) { pintarLista(ul, items); $("directo-estado").textContent = "Ningún puerto conectado."; return; }
        const listo = API() && API().lichessListo();
        $("directo-estado").textContent = n + " tablero" + (n === 1 ? "" : "s") + " conectado" + (n === 1 ? "" : "s") + "." +
            (!listo ? " Falta conectar Lichess (paso 3)." : "") + (API() && !API().vigilando() ? " chess-results no se está vigilando (paso 4): las rondas nuevas no van a llegar solas." : "");
        const porCategoria = new Map();
        for (const t of tableros.values()) { const a = asignacion(t.dir); if (a) porCategoria.set(a.tnr, (porCategoria.get(a.tnr) || 0) + 1); }
        const sin = n - [...porCategoria.values()].reduce((x, y) => x + y, 0);
        for (const [tnr, cuantos] of porCategoria) {
            const r = API().ronda(tnr);
            const e = r ? empujadas[clave(tnr, r.ronda)] : null;
            const texto = nombreDe(tnr) + ": " + cuantos + " tablero" + (cuantos === 1 ? "" : "s") + ", " +
                (!r ? "esperando la primera ronda de chess-results" : !r.lichess ? "ronda " + r.ronda + ", esperando que se cree en Lichess (paso 3)" :
                 "ronda " + r.ronda + (e && e.error ? ". Lichess no recibió la última subida (" + e.error + ")" : e && e.hora ? ". Subido a Lichess: " + e.hora : "")) + ".";
            // Las partidas de cada ronda en un PGN, para subirlas a chess-results.
            const rondas = Object.keys(estado.juegos).filter((k) => k.startsWith(tnr + "|")).map((k) => Number(k.split("|")[1])).sort((a, b) => b - a);
            items.push({ texto, tnr, rondas, todo: true, qr: r && r.lichess ? r.ronda : 0 });
        }
        if (sin) items.push({ texto: sin + " tablero" + (sin === 1 ? "" : "s") + " sin categoría: no se transmite" + (sin === 1 ? "" : "n") + ".", rondas: [] });
        pintarLista(ul, items);
        pintarAlertas();
        pintarSalaPronto();
    }

    // La lista se vuelve a armar solo si cambió: se pinta después de cada
    // subida, y rehacerla siempre deja suelto el botón que se está tocando.
    function pintarLista(ul, items) {
        const firma = JSON.stringify(items);
        if (ul.dataset.firma === firma) return;
        ul.dataset.firma = firma;
        ul.textContent = "";
        for (const it of items) {
            const li = document.createElement("li");
            li.className = "flex flex-wrap items-center gap-x-2";
            const txt = document.createElement("span");
            txt.textContent = it.texto;
            li.append(txt);
            const enlace = (texto, datos) => {
                const b = document.createElement("button");
                b.type = "button";
                b.className = "underline underline-offset-2 hover:no-underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                b.textContent = texto;
                Object.assign(b.dataset, datos);
                li.append(b);
            };
            for (const n of it.rondas) enlace("PGN de la ronda " + n, { tnr: it.tnr, ronda: n });
            if (it.todo) {
                enlace("PGN de todo el torneo", { tnr: it.tnr, todo: "1" });
                if (it.rondas.length) enlace("Resultados de la ronda " + it.rondas[0], { tnr: it.tnr, resultados: it.rondas[0] });
                if (it.qr) enlace("Códigos QR de la ronda " + it.qr, { tnr: it.tnr, qr: it.qr });
                if (it.rondas.length) enlace("Imágenes para redes de la ronda " + it.rondas[0], { tnr: it.tnr, imagenes: it.rondas[0] });
            }
            ul.append(li);
        }
    }

    function bajarPgn(tnr, n) {
        const r = API().ronda(tnr, n);
        if (!r) return;
        API().bajar(PareoDGT.nombreArchivo(r.nombre || nombreDe(tnr), n, API().torneos().map((x) => x.nombre)).replace(/\.pgn$/, "-partidas.pgn"), pgnDe(clave(tnr, n), r));
    }

    // Todas las rondas del torneo en un PGN, con el reloj de cada jugada: las
    // que todavía están en juego (o recién terminadas) como están ahora, y las
    // de antes desde el archivo (podar las deja ahí).
    function pgnTorneo(tnr) {
        const viejas = archivo()[tnr] || {};
        const vivas = Object.keys(estado.juegos).filter((k) => k.startsWith(tnr + "|")).map((k) => Number(k.split("|")[1]));
        const numeros = [...new Set(Object.keys(viejas).map(Number).concat(vivas))].filter(Boolean).sort((a, b) => a - b);
        const partes = [];
        for (const n of numeros) {
            const r = vivas.includes(n) && API() ? API().ronda(tnr, n) : null;
            const pgn = r ? pgnDe(clave(tnr, n), r) : viejas[n];
            if (pgn) partes.push(String(pgn).trim());
        }
        return { pgn: partes.join("\n\n") + (partes.length ? "\n" : ""), rondas: numeros };
    }
    function bajarPgnTorneo(tnr) {
        const { pgn, rondas } = pgnTorneo(tnr);
        if (!rondas.length) return;
        const base = nombreDe(tnr).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "torneo";
        API().bajar(base + "-todas-las-rondas.pgn", pgn);
        API().anotar(nombreDe(tnr) + ": PGN de todo el torneo (" + (rondas.length === 1 ? "ronda " : "rondas ") + rondas.join(", ") + ").");
    }

    // ------------------------------------------------------------ los resultados de la ronda

    // Cómo terminó cada mesa de una ronda, según chess-results y según el
    // tablero. «Cuadrar»: el resultado que anotó el árbitro (chess-results)
    // contra lo que vio el tablero. Un mate o un ahogado que vio el tablero es
    // seguro; una bandera casi siempre (pierde quien se quedó sin tiempo,
    // salvo que el otro no pueda dar mate, o que ya hubiera abandonado y el
    // reloj siguiera corriendo).
    const DE_BANDERA = { w: "0-1", b: "1-0" };
    const textoRes = (r) => String(r).replace("1/2-1/2", "½-½");
    function juegoDeMesa(k, mesa) { return Object.values(estado.juegos[k] || {}).find((g) => g.mesa === mesa) || null; }
    function mesasDeRonda(tnr, n) {
        const r = API() ? API().ronda(tnr, n) : null;
        if (!r) return [];
        const k = clave(tnr, n);
        return PareoDGT.partidas(r.pareo, { mesas: r.mesas }).map((m) => {
            const oficial = resultadoDeMesa(r, m.mesa);
            const g = juegoDeMesa(k, m.mesa);
            const propio = g ? g.propio || null : null;
            const puesto = g && !propio ? g.puesto || null : null;
            const bandera = g && g.bandera ? g.bandera : null;
            const terminada = !!(oficial || (g && (g.resultado !== "*" || g.cerrada || bandera)));
            let noCuadra = null;
            if (oficial && propio && oficial !== propio) noCuadra = { grave: true, tablero: propio };
            else if (oficial && puesto && oficial !== puesto) noCuadra = { grave: true, tablero: puesto, pantalla: true };
            else if (oficial && !propio && bandera && oficial !== "1/2-1/2" && oficial !== DE_BANDERA[bandera]) noCuadra = { grave: false, tablero: DE_BANDERA[bandera] };
            return { mesa: m.mesa, blancas: m.blancas.nombre, negras: m.negras.nombre, oficial, propio, puesto, bandera, g, terminada, noCuadra };
        });
    }
    function textoDeMesa(x) {
        const dice = [];
        if (x.oficial) dice.push(textoRes(x.oficial) + " en chess-results");
        if (x.puesto) dice.push("anotado aquí: " + textoRes(x.puesto));
        if (x.propio) dice.push("el tablero vio " + (x.propio === "1/2-1/2" ? "tablas (ahogado o sin material para dar mate)" : "jaque mate: " + textoRes(x.propio)));
        else if (x.bandera) dice.push("cayó la bandera de las " + (x.bandera === "w" ? "blancas" : "negras"));
        else if (x.g && x.g.cerrada) dice.push("terminó en " + numeroDe(x.g.jugadas.length) + espanol(x.g.jugadas[x.g.jugadas.length - 1] || ""));
        if (!x.g) dice.push("sin tablero");
        else if (!x.terminada) dice.push("se sigue jugando (" + x.g.jugadas.length + " jugadas)");
        return "Mesa " + x.mesa + " · " + x.blancas + " – " + x.negras + ": " + (x.oficial ? "" : "sin resultado todavía; ") + dice.join("; ") +
            (x.noCuadra ? ". NO CUADRA: " + (x.noCuadra.pantalla ? "aquí se anotó " : "el tablero dice ") + textoRes(x.noCuadra.tablero) : "") + ".";
    }
    // Lo que necesita «Imágenes para redes»: las mesas TERMINADAS con su
    // posición final (las que se siguen jugando no: sería la posición en vivo,
    // sin el retraso) y la clasificación, si es la última ronda.
    function datosImagenes(tnr, n) {
        const r = API() ? API().ronda(tnr, n) : null;
        const elos = new Map(r ? PareoDGT.partidas(r.pareo, { mesas: r.mesas }).map((m) => [m.mesa, [m.blancas.elo || 0, m.negras.elo || 0]]) : []);
        const mesas = [], pendientes = [];
        for (const x of mesasDeRonda(tnr, n)) {
            const res = x.oficial || x.puesto || x.propio || (x.g && x.g.resultado !== "*" ? x.g.resultado : null);
            if (!x.g || !x.g.jugadas.length || !x.terminada || !res) { pendientes.push(x.mesa); continue; }
            const ch = x.g.desde ? new Chess(x.g.desde) : new Chess();
            let ultima = null;
            for (const san of x.g.jugadas) { const m = ch.move(san); if (!m) break; ultima = m.from + m.to; }
            const [eloB, eloN] = elos.get(x.mesa) || [0, 0];
            mesas.push({ mesa: x.mesa, blancas: x.blancas, negras: x.negras, eloB, eloN, resultado: res, fen: ch.fen(), ultima, jugadas: x.g.jugadas.length });
        }
        const ultimaRonda = API() && API().ronda(tnr) && API().ronda(tnr).ronda === n;
        const cl = ultimaRonda ? clasificacionEnVivo(tnr, 0) : null;
        return { categoria: nombreDe(tnr), ronda: n, mesas, pendientes,
            clasificacion: cl && !cl.sinPuntos ? { enJuego: cl.enJuego, filas: cl.filas.map((x) => ({ pos: x.pos, nombre: x.nombre, puntosTexto: puntosTexto(x.puntos) })) } : null };
    }

    function verResultados(tnr, n) {
        const xs = mesasDeRonda(tnr, n);
        $("directo-resultados").hidden = false;
        $("t-directo-resultados").textContent = "Resultados: " + nombreDe(tnr) + ", ronda " + n;
        const conRes = xs.filter((x) => x.oficial).length, malas = xs.filter((x) => x.noCuadra).length;
        $("directo-resultados-resumen").textContent = conRes + " de " + xs.length + " con resultado en chess-results" +
            (malas ? "; " + malas + (malas === 1 ? " no cuadra" : " no cuadran") + " con el tablero: revísal" + (malas === 1 ? "o" : "os") + " antes de emparejar la ronda siguiente." : ".");
        const ul = $("directo-resultados-lista");
        ul.textContent = "";
        for (const x of xs) {
            const li = document.createElement("li");
            li.textContent = textoDeMesa(x);
            if (x.noCuadra) { li.className = "font-semibold text-red-800 dark:text-red-200"; li.dataset.noCuadra = "1"; }
            ul.append(li);
        }
        $("t-directo-resultados").focus();
    }
    // Las rondas guardadas en esta computadora (las de ahora y las dos de antes).
    function rondasGuardadas() {
        return Object.keys(estado.juegos).map((k) => { const [tnr, n] = k.split("|"); return { tnr, n: Number(n) }; }).filter((x) => x.n);
    }

    // «Ronda terminada»: todas las mesas de la ronda actual de un torneo con
    // resultado (o terminadas en el tablero). Una sola vez por ronda: se baja
    // el PGN, se anota en la bitácora y queda un aviso hasta tocar «Entendido».
    function revisarRondas() {
        if (!puertos.length || !API()) return;
        for (const c of API().torneos()) {
            const r = API().ronda(c.tnr);
            if (!r) continue;
            const k = clave(c.tnr, r.ronda);
            if (estado.terminadas[k]) continue;
            const xs = mesasDeRonda(c.tnr, r.ronda);
            if (!xs.length || !xs.some((x) => x.g && x.g.jugadas.length) || !xs.every((x) => x.terminada)) continue;
            estado.terminadas[k] = { hora: Date.now(), visto: false };
            for (const viejo of Object.keys(estado.terminadas)) if (!estado.juegos[viejo] && viejo !== k) delete estado.terminadas[viejo];
            guardar();
            API().anotar(c.nombre + ", ronda " + r.ronda + ": terminaron todas las partidas (" + xs.length + "). Se bajó el PGN de la ronda.");
            bajarPgn(c.tnr, r.ronda);
        }
    }

    // ------------------------------------------------------------ los avisos de la sala

    const NOMBRE_PIEZA = { P: "un peón blanco", N: "un caballo blanco", B: "un alfil blanco", R: "una torre blanca", Q: "una dama blanca", K: "el rey blanco",
        p: "un peón negro", n: "un caballo negro", b: "un alfil negro", r: "una torre negra", q: "una dama negra", k: "el rey negro", ".": "nada" };
    const notaDe = (t) => String(estado.notas[t.dir] || "").trim();
    const dondeEsta = (t) => { const a = asignacion(t.dir); return (a ? nombreDe(a.tnr) + ", mesa " + a.mesa : "sin mesa") + (notaDe(t) ? ", " + notaDe(t) : ""); };
    // «5, 7, 8» y, si son muchas, las primeras y cuántas más.
    const lista = (xs) => xs.slice(0, 12).join(", ") + (xs.length > 12 ? " y " + (xs.length - 12) + " más" : "");

    // Lo que el árbitro tiene que mirar, de lo más urgente a lo menos.
    // En orden de sala: por categoría (la de la lista de torneos), por mesa y,
    // sin mesa, al final por número.
    function porMesa(x, y) {
        const orden = new Map((API() ? API().torneos() : []).map((c, i) => [c.tnr, i]));
        const ax = asignacion(x.dir), ay = asignacion(y.dir);
        const k = (a) => a ? [orden.has(a.tnr) ? orden.get(a.tnr) : 999, Number(a.mesa) || 0] : [1000, 0];
        const [cx, mx] = k(ax), [cy, my] = k(ay);
        return cx - cy || mx - my || x.dir - y.dir;
    }
    const caido = (t) => t.fallas >= 3 && !(t.juego && t.juego.partida.aMano());

    // Varios tableros de un mismo puerto que dejan de contestar casi a la vez
    // no son cada uno: es la cadena, cortada en un punto. Los de después del
    // corte se quedan sin señal (o sin corriente). Se dice dónde, en orden de
    // mesa: la cadena suele ir mesa tras mesa, y así la arma «Recorrer la sala».
    function cortes() {
        const out = [];
        const porPuerto = new Map();
        for (const t of tableros.values()) if (t.puerto) porPuerto.set(t.puerto, (porPuerto.get(t.puerto) || []).concat([t]));
        for (const [p, ts] of porPuerto) {
            const caidos = ts.filter(caido);
            if (caidos.length < 2) continue;
            const dirs = caidos.map((t) => t.dir);
            const nombre = p.nombre || "el puerto";
            if (caidos.length === ts.length) {
                out.push({ dirs, aviso: { clave: "corte-todo-" + nombre + "-" + dirs.join(","), tipo: "error",
                    texto: "Ningún tablero de " + nombre + " contesta (" + caidos.length + "). Revisa el cable USB y el adaptador, que la cadena tenga corriente y, si todo está bien, el primer tablero de la cadena." } });
                continue;
            }
            const horas = caidos.map((t) => t.caidoDesde || 0);
            if (Math.max(...horas) - Math.min(...horas) > CORTE_JUNTOS_MS) continue;   // cayeron cada uno por su lado
            const orden = ts.slice().sort(porMesa);
            const marca = orden.map(caido);
            const desde = marca.indexOf(true), hasta = marca.lastIndexOf(true);
            if (!marca.slice(desde, hasta + 1).every(Boolean)) continue;            // salteados: no es un tramo
            const de = (t) => "el tablero " + t.dir + " (" + dondeEsta(t) + ")";
            const antes = orden[desde - 1], despues = orden[hasta + 1];
            out.push({ dirs, aviso: { clave: "corte-" + nombre + "-" + dirs.join(","), tipo: "error",
                texto: caidos.length + " tableros de " + nombre + " dejaron de contestar a la vez, desde " + de(orden[desde]) + " hasta " + de(orden[hasta]) + ": se cortó la cadena. " +
                    (!despues
                        ? "Si la cadena va en orden de mesa, el corte está entre " + de(antes) + ", que contesta, y " + de(orden[desde]) + ": revisa el cable entre esos dos y ese tablero."
                        : "Revisa los cables de ese tramo: " + de(despues) + " sigue contestando" + (antes ? ", igual que " + de(antes) : "") + ", así que la cadena no va en orden de mesa o esos tableros están en una rama aparte.") } });
        }
        return out;
    }

    // «¿Está todo listo?»: antes de la ronda, cada mesa con tablero. El ritmo
    // no se sabe (chess-results no lo dice): se compara con el tiempo que más
    // se repite en los relojes de la misma categoría, y ese tiempo se escribe
    // para que quien revisa vea si es el del torneo.
    function masRepetido(xs) {
        const n = new Map();
        for (const x of xs) n.set(x, (n.get(x) || 0) + 1);
        const orden = [...n.entries()].sort((a, b) => b[1] - a[1]);
        return { valor: orden.length && (orden.length === 1 || orden[0][1] > orden[1][1]) ? orden[0][0] : null, cuentas: orden };
    }
    const tiempoDe = (t) => { const rl = t.juego && t.juego.partida.ultimoReloj(); return rl && !rl.sinReloj && t.fallas < 3 ? Math.max(rl.izquierda.segundos, rl.derecha.segundos) : null; };
    function problemasDe(t, ritmo) {
        if (t.fallas >= 3) return ["no contesta"];
        const p = t.juego && t.juego.partida;
        if (!p) return ["todavía no se leyó"];
        const out = [];
        const n = p.jugadas().length, obj = rondaObjetivo(t);
        if (n) out.push(t.juego.ronda && obj.ronda && t.juego.ronda !== obj.ronda
            ? "todavía tiene la partida de la ronda " + t.juego.ronda + " (" + n + " jugada" + (n === 1 ? "" : "s") + ")"
            : "ya tiene " + n + " jugada" + (n === 1 ? "" : "s") + ": ¿empezaron?");
        else {
            // Qué pieza falta, sobra o está cambiada, desde lo que tiene encima.
            const ar = t.fisico && t.fisico.length === 64 ? DgtLector.textoArmado(DgtLector.armadoInicial(t.fisico)) : null;
            if (ar) { if (ar.length) out.push(...ar.slice(0, 4), ...(ar.length > 4 ? ["y " + (ar.length - 4) + " cosa" + (ar.length === 5 ? "" : "s") + " más"] : [])); }
            else {
                const d = p.rotado() === null ? null : p.diferencias() || [];
                if (!d || d.length) out.push("las piezas no están en la posición inicial" + (d ? " (revisa " + lista(d.map((x) => x.casilla)) + ")" : ""));
            }
        }
        const rl = p.ultimoReloj();
        if (!rl || rl.sinReloj) out.push("no se lee el reloj: ¿está conectado y encendido?");
        else {
            const iz = rl.izquierda.segundos, de = rl.derecha.segundos;
            if (rl.corriendo && !n) out.push("el reloj ya está corriendo");
            if (!n && esperadoDe(t) != null) {
                const esp = esperadoDe(t);
                if (iz !== esp || de !== esp) out.push("el reloj tiene " + reloj(iz) + " y " + reloj(de) + ", y el control de la categoría es " + reloj(esp) + " por lado");
            }
            else if (!n && ritmo != null && Math.max(iz, de) !== ritmo) out.push("el reloj tiene " + reloj(Math.max(iz, de)) + " y las demás mesas, " + reloj(ritmo));
            else if (!n && iz !== de) out.push("los dos lados del reloj no tienen el mismo tiempo (" + reloj(iz) + " y " + reloj(de) + ")");
            if (rl.bateriaBaja) out.push("el reloj avisa batería baja");
        }
        if (p.aMano()) out.push("se está anotando a mano");
        const ps = problemaDeSalud(t);
        if (ps) out.push("en lo que va de la sesión " + ps + ": revisa el cable");
        return out;
    }
    // El armado de la ronda que va a empezar, sin tocar ningún botón: por
    // categoría, mientras ninguna mesa empezó (sin jugadas de la ronda y sin
    // reloj corriendo). Lo que «¿Está todo listo?» dice de las piezas y del
    // reloj, al día mientras arman; cuando todo está bien, no dice nada.
    const NO_ES_ARMADO = /no contesta|todavía no se leyó|anotando a mano|en lo que va de la sesión/;
    function armadoDeRondas() {
        const out = [];
        for (const c of API() ? API().torneos() : []) {
            const r = API().ronda(c.tnr);
            if (!r) continue;
            const ts = [...tableros.values()].filter((t) => { const a = asignacion(t.dir); return a && a.tnr === c.tnr && t.juego; }).sort(porMesa);
            if (!ts.length) continue;
            const empezo = ts.some((t) => {
                const p = t.juego.partida, rl = p.ultimoReloj();
                return (t.juego.ronda === r.ronda && p.jugadas().length) || (rl && rl.corriendo);
            });
            if (empezo) continue;
            const m = masRepetido(ts.map(tiempoDe).filter((x) => x != null));
            const mal = [];
            for (const t of ts) {
                const ps = problemasDe(t, m.valor).filter((x) => !NO_ES_ARMADO.test(x));
                if (ps.length) mal.push("Mesa " + asignacion(t.dir).mesa + ": " + ps.join("; ") + ".");
            }
            if (!mal.length) continue;
            out.push({ clave: "armado-" + c.tnr + "-" + r.ronda, tipo: "info", sinEstado: true, donde: c.nombre + ", ronda " + r.ronda,
                texto: "Armado de la ronda " + r.ronda + " de " + c.nombre + ": " + mal.length + " de " + ts.length + " mesa" + (ts.length === 1 ? "" : "s") + " por arreglar. " +
                    mal.slice(0, 8).join(" ") + (mal.length > 8 ? " Y " + (mal.length - 8) + " mesa" + (mal.length === 9 ? "" : "s") + " más: «¿Está todo listo?» las da todas." : "") });
        }
        return out;
    }

    function revisarListo() {
        const porCat = new Map();
        for (const t of tableros.values()) { const a = asignacion(t.dir); if (a) porCat.set(a.tnr, (porCat.get(a.tnr) || []).concat([t])); }
        const resumen = [], filas = [];
        let listas = 0, total = 0;
        // Los tableros sin categoría ni mesa cuentan como pendientes: antes no
        // salían, y «Todo listo» podía decir la verdad solo sobre los demás.
        const sinCat = [...tableros.values()].filter((t) => !asignacion(t.dir)).sort((a, b) => a.dir - b.dir);
        for (const t of sinCat) filas.push("Tablero " + t.dir + ": sin categoría ni mesa. Asígnale una en la tabla.");
        if (sinCat.length) resumen.push(sinCat.length + " tablero" + (sinCat.length === 1 ? "" : "s") + " sin categoría ni mesa");
        total += sinCat.length;
        for (const c of (API() ? API().torneos() : []).filter((x) => porCat.has(x.tnr))) {
            const ts = porCat.get(c.tnr).sort(porMesa);
            const m = masRepetido(ts.filter((t) => !(t.juego && t.juego.partida.jugadas().length)).map(tiempoDe).filter((x) => x != null));
            let bien = 0;
            for (const t of ts) {
                const ps = problemasDe(t, m.valor);
                if (ps.length) filas.push("Mesa " + asignacion(t.dir).mesa + " de " + c.nombre + " (tablero " + t.dir + (notaDe(t) ? ", " + notaDe(t) : "") + "): " + ps.join("; ") + ".");
                else bien += 1;
            }
            listas += bien; total += ts.length;
            resumen.push(c.nombre + ": " + bien + " de " + ts.length + " lista" + (ts.length === 1 ? "" : "s") +
                (m.valor != null ? ", relojes en " + reloj(m.valor) : m.cuentas.length ? ", los relojes no coinciden (" + m.cuentas.map(([v, k]) => reloj(v) + " en " + k).join(", ") + ")" : ""));
            // Las mesas de la ronda que no tienen tablero.
            const r = API().ronda(c.tnr);
            const con = new Set(ts.map((t) => asignacion(t.dir).mesa));
            const faltan = r ? PareoDGT.partidas(r.pareo, { mesas: r.mesas }).map((x) => x.mesa).filter((x) => !con.has(x)) : [];
            if (faltan.length) resumen[resumen.length - 1] += "; sin tablero: " + (faltan.length === 1 ? "la mesa " : "las mesas ") + lista(faltan);
        }
        const hora = window.HoraCR ? HoraCR.hora(new Date(), { hour: "2-digit", minute: "2-digit", hour12: false }) : "";
        $("directo-listo").hidden = false;
        $("directo-listo-resumen").textContent = !total ? "Ningún tablero tiene categoría y mesa: asígnalas primero." :
            (listas === total ? "Todo listo: " : "Listas " + listas + " de " + total + ". ") + resumen.join(". ") + "." + (hora ? " Revisado a las " + hora + "." : "");
        const ul = $("directo-listo-lista");
        ul.textContent = "";
        for (const f of filas) { const li = document.createElement("li"); li.textContent = f; ul.append(li); }
        $("t-directo-listo").focus();
        API() && API().anotar("¿Está todo listo? " + $("directo-listo-resumen").textContent);
    }

    function alertas() {
        const out = [];
        const orden = [...tableros.values()].sort((a, b) => a.dir - b.dir);
        const enCorte = new Set();
        for (const c of cortes()) { out.push(c.aviso); c.dirs.forEach((d) => enCorte.add(d)); }
        for (const t of orden) {
            // Anotando a mano (el tablero se dañó), que no conteste ya se sabe.
            if (caido(t) && !enCorte.has(t.dir)) out.push({ clave: "sin-respuesta-" + t.dir, tipo: "error", donde: dondeEsta(t), texto: "Tablero " + t.dir + " (" + dondeEsta(t) + "): no contesta. ¿Se soltó el cable o se apagó?" });
            const p = t.juego && t.juego.partida;
            if (!p) continue;
            const desde = p.trabadaDesde();
            // El rey puesto para ver qué tablero es no es una partida trabada.
            if (desde !== null && !t.reyMostrado && Date.now() - desde >= TRABADA_MS) {
                const d = p.diferencias() || [];
                const jp = p.jugadaProbable ? p.jugadaProbable() : null;
                out.push({ clave: "trabada-" + t.dir + "-" + p.jugadas().length, tipo: "aviso", donde: dondeEsta(t),
                    texto: "Tablero " + t.dir + " (" + dondeEsta(t) + "): hace " + Math.round((Date.now() - desde) / 1000) + " s que no coincide con ninguna jugada. " +
                        (jp ? jp.texto + " " : "") +
                        d.slice(0, 6).map((x) => x.casilla + ": en el tablero " + NOMBRE_PIEZA[x.tablero] + ", en la partida " + NOMBRE_PIEZA[x.partida]).join("; ") + (d.length > 6 ? "…" : "") +
                        ". ¿Una pieza mal puesta o una jugada ilegal?" + (jp && jp.sancion ? " " + jp.sancion : "") });
            }
            const b = p.resultado() === "*" ? p.bandera() : null;
            if (b) out.push({ clave: "bandera-" + t.dir + "-" + t.juego.ronda, tipo: "aviso", donde: dondeEsta(t),
                texto: "Tablero " + t.dir + " (" + dondeEsta(t) + "): cayó la bandera de " + (b.color === "w" ? "las blancas" : b.color === "b" ? "las negras" : "la " + b.lado) + ". El resultado lo decide el árbitro." });
            // La triple repetición y las 50 jugadas: el árbitro sabe la respuesta antes de que le reclamen.
            if (p.resultado() === "*" && !p.cerrada()) {
                const tb = tablasDe(t);
                const enPly = (i) => i ? numeroDe(i) + espanol(p.jugadas()[i - 1]) : "la posición inicial";
                const base = { tipo: "aviso", donde: dondeEsta(t), sinEstado: true };
                if (tb.repeticion) {
                    const pl = tb.repeticion.plies;
                    out.push(Object.assign({ clave: "tablas-rep-" + t.dir + "-" + t.juego.ronda + "-" + pl.length + "-" + pl[pl.length - 1],
                        texto: "Tablero " + t.dir + " (" + dondeEsta(t) + "): la posición después de " + enPly(pl[pl.length - 1]) + " se repitió " + pl.length + " veces (" +
                            pl.slice(0, -1).map((i) => i ? "después de " + enPly(i) : "la inicial").join(", ") + " y ahora). " +
                            (tb.automatica === "quintuple" ? "Con cinco son tablas sin que nadie reclame (Leyes de la FIDE, 9.6.1)." : "Si un jugador reclama, son tablas por triple repetición (9.2).") }, base));
                }
                if (tb.cincuenta) {
                    const setenta = tb.cincuenta.medias >= 150;
                    out.push(Object.assign({ clave: "tablas-50-" + t.dir + "-" + t.juego.ronda + "-" + (setenta ? 75 : 50) + "-" + tb.cincuenta.desde,
                        texto: "Tablero " + t.dir + " (" + dondeEsta(t) + "): " + Math.floor(tb.cincuenta.medias / 2) + " jugadas de cada uno sin captura ni movimiento de peón (" +
                            (tb.cincuenta.desde ? "desde " + enPly(tb.cincuenta.desde) : "desde el comienzo") + "). " +
                            (setenta ? "Con 75 son tablas sin que nadie reclame (9.6.2)." : "Si un jugador reclama, son tablas por la regla de las 50 jugadas (9.3).") }, base));
                }
            }
            const rl = p.ultimoReloj();
            if (rl && rl.bateriaBaja) out.push({ clave: "bateria-" + t.dir, tipo: "aviso",
                texto: "Tablero " + t.dir + " (" + dondeEsta(t) + "): el reloj avisa batería baja. Cámbiale las pilas entre partidas: si se apaga, no llega el tiempo." });
            const ps = problemaDeSalud(t);
            if (ps && !caido(t)) out.push({ clave: "salud-" + t.dir, tipo: "aviso",
                texto: "Tablero " + t.dir + " (" + dondeEsta(t) + "): " + ps + ". Revisa su cable y sus conectores entre partidas (en «Salud de los tableros» están los números)." });
            if (p.aMano()) out.push({ clave: "amano-" + t.dir, tipo: "info", texto: "Tablero " + t.dir + " (" + dondeEsta(t) + "): se anota a mano; el tablero no cuenta hasta que lo vuelvas a activar en su panel." });
            if (t.rehechas) {
                const r = t.rehechas;
                out.push({ clave: "rehechas-" + t.dir + "-" + r.desde, tipo: r.dudoso ? "aviso" : "info", dir: t.dir,
                    texto: "Tablero " + t.dir + " (" + dondeEsta(t) + "): se rehicieron " + r.jugadas.length + " jugadas que el tablero no vio, desde la " + numeroDe(r.desde + 1).trim() + " (" + r.jugadas.map(espanol).join(", ") + ")." +
                        (r.dudoso ? " Hay otro orden posible que llega a la misma posición: revísalo con la planilla y, si hace falta, corrígelo a mano." : ""),
                    acciones: [{ accion: "visto", texto: "Entendido" }] });
            }
            // La partida que no arrancó: pasó la hora de la ronda (chess-results) y
            // el tablero sigue sin jugadas y el reloj sin correr. Suele ser un
            // jugador que no llegó o un reloj que nadie puso a andar. Con el
            // resultado ya puesto (una incomparecencia anotada), no se dice.
            const sa = sinArrancar(t);
            if (sa && t.arranqueVisto !== sa.clave) out.push({ clave: sa.clave, tipo: "aviso", dir: t.dir,
                texto: "Tablero " + t.dir + " (" + dondeEsta(t) + "): la ronda " + t.juego.ronda + " empezó a las " + sa.hora + " (hace " + sa.min + " min) y la partida no arrancó: sin jugadas y el reloj sin correr. ¿Falta un jugador o nadie puso a andar el reloj?",
                acciones: [{ accion: "llamar-arranque", texto: "Llamar al árbitro de la mesa" }, { accion: "visto-arranque", texto: "Entendido" }] });
            // El reloj detenido: ¿terminó ahí? Lo que se movió después suele ser análisis.
            const pa = p.parado();
            if (pa && pa.jugadas && (pa.despues > 0 || (p.resultado() === "*" && Date.now() - pa.desde >= PARADO_MS))) {
                const h = p.jugadas();
                const ult = numeroDe(pa.jugadas) + espanol(h[pa.jugadas - 1]);
                const otras = h.slice(pa.jugadas, pa.jugadas + 4).map(espanol).join(", ") + (pa.despues > 4 ? "…" : "");
                out.push({ clave: "parado-" + t.dir + "-" + t.juego.ronda + "-" + pa.jugadas, tipo: "aviso", dir: t.dir,
                    texto: "Tablero " + t.dir + " (" + dondeEsta(t) + "): el reloj se detuvo después de " + ult +
                        (pa.despues ? " y desde entonces se movi" + (pa.despues === 1 ? "ó 1 jugada" : "eron " + pa.despues + " jugadas") + " (" + otras + "): ¿son de análisis?" : ".") +
                        " ¿Terminó la partida ahí? Si terminó, lo que se mueva después no va a la transmisión.",
                    acciones: [{ accion: "terminar", texto: "Terminó en " + ult }, { accion: "seguir", texto: "Siguen jugando" }] });
            }
        }
        // Los resultados que no cuadran con el tablero, de las rondas que siguen en esta computadora.
        for (const { tnr, n } of rondasGuardadas()) {
            for (const x of mesasDeRonda(tnr, n)) {
                if (!x.noCuadra) continue;
                out.push({ clave: "no-cuadra-" + tnr + "-" + n + "-" + x.mesa + "-" + x.oficial, tipo: x.noCuadra.grave ? "error" : "aviso", donde: nombreDe(tnr) + ", ronda " + n + ", mesa " + x.mesa,
                    texto: nombreDe(tnr) + ", ronda " + n + ", mesa " + x.mesa + " (" + x.blancas + " – " + x.negras + "): chess-results tiene " + textoRes(x.oficial) + ", pero " +
                        (x.noCuadra.pantalla ? "en esta pantalla se anotó " + textoRes(x.puesto) + "." : x.noCuadra.grave ? "el tablero vio " + (x.propio === "1/2-1/2" ? "tablas (ahogado o sin material)" : "jaque mate: " + textoRes(x.propio)) + "."
                            : "cayó la bandera de las " + (x.bandera === "w" ? "blancas" : "negras") + " (" + textoRes(x.noCuadra.tablero) + "). Si ya habían abandonado y el reloj siguió, está bien.") +
                        " Revísalo antes de emparejar la ronda siguiente." });
            }
        }
        // La ronda que terminó entera.
        for (const [k, v] of Object.entries(estado.terminadas)) {
            if (!v || v.visto) continue;
            const [tnr, n] = k.split("|");
            const xs = mesasDeRonda(tnr, Number(n));
            const faltan = xs.filter((x) => !x.oficial).length;
            out.push({ clave: "ronda-terminada-" + k, tipo: "aviso", k, donde: nombreDe(tnr) + ", ronda " + n,
                texto: nombreDe(tnr) + ", ronda " + n + ": terminaron todas las partidas (" + xs.length + ") a las " + HoraCR.hora(new Date(v.hora), { hour: "2-digit", minute: "2-digit", hour12: false }) + ". El PGN se bajó solo. " +
                    (faltan ? "Faltan " + faltan + " resultado" + (faltan === 1 ? "" : "s") + " en chess-results." : "Todos los resultados están en chess-results."),
                acciones: [{ accion: "ronda-resultados", texto: "Ver los resultados" }, { accion: "ronda-pgn", texto: "Bajar el PGN otra vez" }, { accion: "ronda-visto", texto: "Entendido" }] });
        }
        if (tableros.size) {
            for (const c of API() ? API().torneos() : []) {
                const r = API().ronda(c.tnr);
                if (!r) continue;
                const conTablero = new Set([...tableros.values()].map((t) => asignacion(t.dir)).filter((a) => a && a.tnr === c.tnr).map((a) => a.mesa));
                const faltan = PareoDGT.partidas(r.pareo, { mesas: r.mesas }).map((m) => m.mesa).filter((m) => !conTablero.has(m));
                if (faltan.length && conTablero.size) out.push({ clave: "faltan-" + c.tnr + "-" + r.ronda + "-" + faltan.join(","), tipo: "info",
                    texto: c.nombre + ", ronda " + r.ronda + ": " + (faltan.length === 1 ? "la mesa " : "las mesas ") + lista(faltan) + " no tiene" + (faltan.length === 1 ? "" : "n") + " tablero conectado: no se transmite" + (faltan.length === 1 ? "" : "n") + "." });
            }
            for (const a of armadoDeRondas()) out.push(a);
            const sinMesa = orden.filter((t) => !asignacion(t.dir)).map((t) => t.dir);
            if (sinMesa.length) out.push({ clave: "sin-mesa-" + sinMesa.join(","), tipo: "info", texto: "Sin categoría ni mesa: " + (sinMesa.length === 1 ? "el tablero " : "los tableros ") + lista(sinMesa) + "." });
        }
        // Los de otras partes de la página (la batería de esta computadora, js/pareo-dgt-bateria.js).
        for (const f of alertasDeAfuera) { try { for (const a of f() || []) out.push(a); } catch (_) { /* esa parte no frena las demás */ } }
        return out;
    }

    const avisados = new Set();   // los avisos que ya sonaron
    let ultimasAlertas = "";
    const CLASE_ALERTA = { error: "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200", aviso: "bg-accent-100 text-brand-900 dark:bg-brand-800 dark:text-white", info: "bg-brand-50 text-brand-800 dark:bg-brand-950 dark:text-brand-100" };
    const PREFIJO = { error: "Problema: ", aviso: "Atención: ", info: "" };

    // La triple repetición y las 50 jugadas de la partida de un tablero, una vez por jugada (rehacerla es caro).
    function tablasDe(t) {
        const p = t.juego.partida, h = p.jugadas();
        const firma = h.length + "|" + (h[h.length - 1] || "") + "|" + (p.desde() || "");
        if (t.tablas && t.tablas.firma === firma && t.tablas.juego === t.juego) return t.tablas.r;
        const r = DgtLector.reglasDeTablas(Chess, h, p.desde());
        t.tablas = { firma, juego: t.juego, r };
        return r;
    }

    function pintarAlertas() {
        if (!$("directo-alertas")) return;
        revisarRondas();
        const xs = alertas();
        const firma = xs.map((a) => a.clave + "|" + a.texto).join("\n");
        if (firma === ultimasAlertas) return;
        ultimasAlertas = firma;
        // El aviso de cada tablero, para su estado en la lista y en el panel.
        avisosDe = new Map();
        for (const a of xs) { const m = /^Tablero (\d+) /.exec(a.texto); if (m && a.tipo !== "info" && !a.sinEstado && !avisosDe.has(Number(m[1]))) avisosDe.set(Number(m[1]), a); }
        accionesDe = new Map();
        for (const a of xs) if (a.acciones && a.dir != null && !accionesDe.has(a.dir)) accionesDe.set(a.dir, a);
        for (const t of tableros.values()) pintarEstadoDe(t);
        pintarFiltros();
        pintarDetalle();
        const ul = $("directo-alertas");
        ul.textContent = "";
        for (const a of xs) {
            const li = document.createElement("li");
            li.className = "rounded-lg px-3 py-2 " + CLASE_ALERTA[a.tipo];
            li.textContent = PREFIJO[a.tipo] + a.texto;
            li.dataset.tipo = a.tipo;
            li.tabIndex = -1;   // la tecla A llega a cada aviso
            if (a.acciones) li.append(botonesDe(a));
            ul.append(li);
        }
        $("directo-alertas-vacio").hidden = xs.length > 0;
        const nuevos = xs.filter((a) => a.tipo !== "info" && !avisados.has(a.clave));
        for (const a of nuevos) avisados.add(a.clave);
        anotarIncidentes(nuevos);
        if (nuevos.length && estado.sonido) sonar();
        // Los que van al reloj del principal los elige js/pareo-dgt-reloj.js.
        document.dispatchEvent(new CustomEvent("pareo-dgt:avisos", { detail: xs.map((a) => ({ clave: a.clave, tipo: a.tipo, texto: a.texto, donde: a.donde || "" })) }));
    }

    const CLASE_BOTON_AVISO = "bg-white dark:bg-brand-900 border border-brand-300 dark:border-brand-600 text-brand-900 dark:text-white text-sm font-semibold px-3 py-1 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
    function botonesDe(a) {
        const div = document.createElement("div");
        div.className = "mt-2 flex flex-wrap gap-2";
        for (const x of a.acciones) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = CLASE_BOTON_AVISO;
            b.dataset.accion = x.accion;
            if (a.dir != null) b.dataset.dir = String(a.dir);
            if (a.k) b.dataset.k = a.k;
            b.textContent = x.texto;
            div.append(b);
        }
        return div;
    }

    function sinArrancar(t) {
        const a = asignacion(t.dir), j = t.juego;
        if (!a || !j || !j.ronda || j.tnr !== a.tnr || !API()) return null;
        const p = j.partida;
        if (p.jugadas().length || p.resultado() !== "*") return null;
        const r = API().ronda(a.tnr, j.ronda);
        if (!r || resultadoDeMesa(r, a.mesa)) return null;
        const inicio = PareoDGT.inicioRonda(r.pareo.fecha, r.pareo.hora);
        const rl = p.ultimoReloj();
        if (!inicio || Date.now() - inicio < SIN_ARRANCAR_MS || (rl && rl.corriendo)) return null;
        return { clave: "sin-arrancar-" + t.dir + "-" + a.tnr + "-" + j.ronda, min: Math.floor((Date.now() - inicio) / 60000), hora: horaCorta(inicio) };
    }
    // La mesa de un tablero, para llamar a su árbitro (js/pareo-dgt-llamar.js).
    function mesaDe(t) {
        const a = t ? asignacion(t.dir) : null;
        if (!a) return null;
        const r = API() ? API().ronda(a.tnr) : null;
        const m = r ? PareoDGT.partidas(r.pareo, { mesas: r.mesas }).find((x) => x.mesa === a.mesa) : null;
        return { tnr: a.tnr, mesa: a.mesa, categoria: nombreDe(a.tnr), ronda: r ? r.ronda : null, blancas: m ? m.blancas.nombre : "", negras: m ? m.negras.nombre : "" };
    }

    // «Terminó en …», «Siguen jugando» y «Volver a abrir la partida»: desde
    // la lista de avisos o desde el panel de la mesa.
    function accionDeAviso(ev) {
        const b = ev.target.closest("button[data-accion]");
        if (!b) return;
        if (b.dataset.k) {
            const [tnr, n] = b.dataset.k.split("|");
            if (b.dataset.accion === "ronda-resultados") verResultados(tnr, Number(n));
            else if (b.dataset.accion === "ronda-pgn") bajarPgn(tnr, Number(n));
            else if (b.dataset.accion === "ronda-visto" && estado.terminadas[b.dataset.k]) { estado.terminadas[b.dataset.k].visto = true; guardar(); pintarAlertas(); }
            return;
        }
        const t = tableros.get(Number(b.dataset.dir));
        if (!t || !t.juego) return;
        if (b.dataset.accion === "visto-arranque" || b.dataset.accion === "llamar-arranque") {
            const sa = sinArrancar(t);
            if (b.dataset.accion === "llamar-arranque" && window.PareoDGTLlamar) {
                b.disabled = true;
                PareoDGTLlamar.llamarA(mesaDe(t), "arranque").then((txt) => { $("directo-alertas-msg").textContent = txt; b.disabled = false; });
                return;
            }
            if (sa) t.arranqueVisto = sa.clave;
            pintarAlertas();
            if (t.boton) t.boton.focus();
            return;
        }
        const p = t.juego.partida;
        if (b.dataset.accion === "terminar") {
            const pa = p.parado();
            if (!pa) return;
            const ult = numeroDe(pa.jugadas) + espanol(p.jugadas()[pa.jugadas - 1]);
            p.terminarEn(pa.jugadas);
            API() && API().anotar("Tablero " + t.dir + " (" + dondeEsta(t) + "): la partida terminó en " + ult + (pa.despues ? "; se quitaron " + pa.despues + " jugada" + (pa.despues === 1 ? "" : "s") + " de análisis" : "") + ". Lo que se mueva después no va a la transmisión.");
        } else if (b.dataset.accion === "seguir") {
            p.seguir();
        } else if (b.dataset.accion === "visto") {
            t.rehechas = null;
        } else if (b.dataset.accion === "desde-aqui") {
            seguirDesdeAhora(t);
        } else if (b.dataset.accion === "reabrir") {
            p.reabrir();
            API() && API().anotar("Tablero " + t.dir + " (" + dondeEsta(t) + "): la partida se volvió a abrir.");
        } else return;
        anotarJuego(t);
        pintarFila(t);
        pintarAlertas();
        pintarDetalle();
        empujar();
        // El botón ya no está: el foco vuelve al tablero en la lista.
        if (t.boton) t.boton.focus();
    }

    let audio = null;
    function sonar() {
        try {
            const C = window.AudioContext || window.webkitAudioContext;
            if (!C) return;
            audio = audio || new C();
            const o = audio.createOscillator(), g = audio.createGain();
            o.frequency.value = 880;
            g.gain.value = 0.15;
            o.connect(g);
            g.connect(audio.destination);
            o.start();
            o.stop(audio.currentTime + 0.25);
            window.__sonidosDirecto = (window.__sonidosDirecto || 0) + 1;
        } catch (_) { /* sin sonido */ }
    }

    // ------------------------------------------------------------ la sala en el proyector

    // Una ventana aparte (about:blank, del mismo origen) que pinta ESTA página:
    // no lee nada por su cuenta, así que anda sin internet y no hay dos copias
    // del estado. Se lleva a la pantalla del proyector y se pone en F11.
    // Colores fijos, medidos: blanco sobre #0b1a2b 17,5:1 y sobre #12263f 15,3:1; #fcd34d sobre
    // #12263f 10,6:1; #cbd5e1 sobre #12263f 10,3:1.
    //
    // Una ventana por pantalla: todas las categorías juntas o una sola (en el
    // Metropolitano, un televisor por torneo), y con o sin el retraso de
    // Lichess. Con retraso, la ventana muestra cada partida como estaba esos
    // minutos atrás (las jugadas tienen su hora) y no dice nada que el público
    // de Lichess todavía no vea: ni avisos ni el reloj corriendo.
    const salas = new Map();     // clave («todas» o el tnr, «-r» con retraso, «-v» para video, «-m1-4» las mesas) → { win, tnr, conRetraso, video, mesas }
    let salaPendiente = false;
    const haySala = () => salas.size > 0;
    const ESTILO_SALA = ":root{--esc-ultima:rgba(250,204,21,.45)}body{margin:0;background:#0b1a2b;color:#fff;font-family:system-ui,sans-serif}" +
        "header{display:flex;justify-content:space-between;align-items:baseline;padding:12px 20px;font-size:1.6rem;font-weight:700}.cuenta{color:#facc15}" +
        "main{display:grid;grid-template-columns:repeat(auto-fill,minmax(15rem,1fr));gap:14px;padding:0 20px 20px}" +
        "article{background:#12263f;border-radius:12px;padding:10px}" +
        "h2{margin:0 0 6px;font-size:1.05rem;color:#cbd5e1}" +
        ".jug{display:flex;justify-content:space-between;gap:8px;font-size:1.05rem;font-weight:600;margin:4px 0}" +
        ".jug span:last-child{font-variant-numeric:tabular-nums}" +
        ".ult{font-size:1rem;color:#cbd5e1;margin-top:4px}.aviso{color:#fcd34d;font-weight:700;margin-top:4px}" +
        ".cine-tablero{width:100%}.retraso{font-size:1rem;color:#cbd5e1;font-weight:600}" +
        "#sala-cuerpo{display:flex;align-items:flex-start}#sala-cuerpo main{flex:1}" +
        ".eval{display:flex;align-items:center;gap:8px;margin-top:4px}.eval-barra{flex:1;height:10px;background:#0b0f14;border:1px solid #94a3b8;border-radius:5px;overflow:hidden}" +
        ".eval-blancas{height:100%;background:#f8fafc}.eval-texto{font-size:.95rem;font-weight:700;color:#e2e8f0;min-width:4.5rem;text-align:right;font-variant-numeric:tabular-nums}" +
        "aside{background:#12263f;border-radius:12px;padding:10px 14px;margin:0 20px 20px 0;min-width:19rem}.solo-clas aside{flex:1;margin-left:20px}" +
        "aside h2{font-size:1.15rem;color:#fff;margin:6px 0}aside .nota{font-size:.9rem;color:#cbd5e1;margin:0 0 6px}" +
        "aside table{width:100%;border-collapse:collapse;font-size:1rem}aside th{text-align:left;color:#cbd5e1;font-weight:600;padding:2px 4px}" +
        "aside td{padding:3px 4px;border-top:1px solid #23415f}aside td.pts,aside th.pts{text-align:right;font-variant-numeric:tabular-nums;font-weight:700}" +
        "aside .juega{font-size:.8rem;color:#fcd34d;font-weight:600}.solo-clas aside table{font-size:1.25rem}" +
        // Para mirar: borde y franja amarillos, y siempre el porqué escrito. Apuro: el reloj en rojo claro y «apuro» escrito.
        "article.destacada{outline:4px solid #fcd34d;outline-offset:-2px}.destacar{background:#fcd34d;color:#0b1a2b;font-weight:700;border-radius:6px;padding:2px 6px;margin:4px 0;font-size:.95rem}" +
        "#sala-destacadas{margin:0 20px 12px;background:#fcd34d;color:#0b1a2b;font-weight:700;font-size:1.15rem;border-radius:10px;padding:8px 14px}" +
        // La cámara automática: una sola mesa, grande, centrada.
        "body.camara main{grid-template-columns:1fr;justify-items:center}body.camara article{width:min(94vw,calc(100vh - 230px));padding:16px}" +
        "body.camara h2{font-size:2rem}body.camara .jug{font-size:2rem}body.camara .ult,body.camara .pensar,body.camara .coment{font-size:1.5rem}body.camara .destacar{font-size:1.5rem}" +
        ".jug .apuro{color:#fca5a5}.pensar{font-size:.9rem;color:#cbd5e1;margin-top:2px;font-variant-numeric:tabular-nums}.coment{font-size:.95rem;color:#e2e8f0;font-style:italic;margin-top:4px}";
    // «Para video (OBS)»: fondo magenta puro, que OBS quita con el filtro Clave
    // de croma en «Magenta» (ningún tablero ni texto lleva ese color; el verde
    // sí podría: hay casillas verdes). El encabezado y cada mesa conservan su
    // fondo oscuro, así se leen encima de la cámara.
    const ESTILO_VIDEO = "body{background:#ff00ff}header{background:#0b1a2b;border-radius:12px;margin:12px 20px;padding:8px 16px}#sala-vacia{display:none}";

    // «1-4, 7» → las mesas 1, 2, 3, 4 y 7 (vacío: todas).
    function mesasElegidas(texto) {
        const s = new Set();
        for (const parte of String(texto || "").split(/[,;\s]+/)) {
            const m = /^(\d{1,4})(?:-(\d{1,4}))?$/.exec(parte);
            if (!m) continue;
            const a = Number(m[1]), b = Number(m[2] || m[1]);
            for (let i = Math.min(a, b); i <= Math.max(a, b) && s.size < 500; i++) s.add(i);
        }
        return s.size ? s : null;
    }
    const textoMesas = (s) => { const xs = [...s].sort((a, b) => a - b); return (xs.length === 1 ? "mesa " : "mesas ") + lista(xs); };

    // Las reglas del tablero dibujado (.cine-*, .piece-*) de las hojas que ya
    // cargó esta página: una ventana about:blank no carga las enlazadas, y así
    // siguen saliendo de css/styles.css.
    function reglasDelTablero() {
        let css = "";
        for (const hoja of document.styleSheets) {
            let reglas;
            try { reglas = hoja.cssRules; } catch (_) { continue; }
            for (const r of reglas) if (r.selectorText && /\.(cine-|piece-)/.test(r.selectorText)) css += r.cssText + "\n";
        }
        return css;
    }

    const minutosRetraso = () => (API() && API().retraso ? API().retraso() : 0);
    function textoSalas() {
        const abiertas = [...salas.values()];
        if (!abiertas.length) return "";
        if (abiertas.length === 1 && !abiertas[0].tnr && !abiertas[0].conRetraso && !abiertas[0].video && !abiertas[0].mesas && !abiertas[0].conEval && abiertas[0].destacar !== false && !abiertas[0].camara && (abiertas[0].ver || "mesas") === "mesas") return "La sala está abierta en otra ventana: llévala al proyector y pon pantalla completa (F11).";
        return (abiertas.length === 1 ? "Abierta en otra ventana: " : "Abiertas en otras ventanas: ") +
            abiertas.map((x) => (x.tnr ? nombreDe(x.tnr) : "todas las categorías") + (x.mesas ? ", " + textoMesas(x.mesas) : "") + (x.conRetraso ? " (con " + minutosRetraso() + " min de retraso)" : "") + (x.video ? " (para video: fondo magenta)" : "") +
                (x.conEval ? " (con la evaluación del motor)" : "") + (x.destacar === false ? " (sin marcar las mesas para mirar)" : "") + (x.camara ? " (cámara automática)" : "") + (x.ver === "clas" ? " (solo la clasificación en vivo)" : x.ver === "mesas-clas" ? " (con la clasificación en vivo)" : "")).join("; ") +
            ". Lleva cada una a su pantalla y pon pantalla completa (F11).";
    }

    function abrirSala() {
        const tnr = $("directo-sala-cat") ? $("directo-sala-cat").value : "";
        const conRetraso = !!($("directo-sala-retraso") && $("directo-sala-retraso").checked);
        const video = !!($("directo-sala-video") && $("directo-sala-video").checked);
        const mesas = mesasElegidas($("directo-sala-mesas") ? $("directo-sala-mesas").value : "");
        const ver = $("directo-sala-ver") ? $("directo-sala-ver").value : "mesas";
        // La evaluación del motor, solo para el público y con 15 min o más de
        // retraso: en vivo, alguien en la sala podría soplársela a un jugador.
        const conEval = !!($("directo-sala-eval") && $("directo-sala-eval").checked);
        const destacar = !($("directo-sala-destacar") && !$("directo-sala-destacar").checked);
        const camara = !!($("directo-sala-camara") && $("directo-sala-camara").checked) && ver !== "clas";
        if (conEval && !(conRetraso && minutosRetraso() >= EVAL_MIN)) {
            $("directo-sala-texto").textContent = "La evaluación del motor va solo con «Con el retraso de Lichess» y " + EVAL_MIN + " minutos o más de retraso (ahora " +
                (conRetraso ? minutosRetraso() + " min" : "sin retraso") + "): con la partida en vivo, alguien en la sala podría soplársela a un jugador. Sube el retraso en el paso 3 o quita la evaluación.";
            return;
        }
        const k = (tnr || "todas") + (conRetraso ? "-r" : "") + (video ? "-v" : "") + (conEval ? "-e" : "") + (destacar ? "" : "-sd") + (camara ? "-c" : "") + (ver !== "mesas" ? "-" + ver : "") + (mesas ? "-m" + [...mesas].sort((a, b) => a - b).join(".") : "");
        const ya = salas.get(k);
        if (ya && !ya.win.closed) { ya.win.focus(); return; }
        const w = window.open("", "pareo-dgt-sala-" + k, "width=1280,height=800");
        if (!w) { $("directo-sala-texto").textContent = "El navegador no dejó abrir la ventana: permite las ventanas emergentes de esta página y vuelve a tocar «Proyectar la sala»."; return; }
        salas.set(k, { win: w, tnr, conRetraso, video, mesas, ver, conEval, destacar, camara, camDir: null, camDesde: 0 });
        const d = w.document;
        d.title = (tnr ? nombreDe(tnr) + " · " : "") + "La sala · Pareo para DGT";
        d.documentElement.lang = "es";
        const st = d.createElement("style");
        // Las casillas con los colores que eligió quien maneja la página.
        const raiz = getComputedStyle(document.documentElement);
        st.textContent = reglasDelTablero() + ESTILO_SALA + (video ? ESTILO_VIDEO : "") + ":root{" + ["--sq-light", "--sq-dark", "--esc-ultima"].map((v) => raiz.getPropertyValue(v).trim() ? v + ":" + raiz.getPropertyValue(v).trim() : "").filter(Boolean).join(";") + "}";
        d.head.append(st);
        d.body.innerHTML = "<header><span id='sala-titulo'></span><span id='sala-cuenta' class='cuenta'></span><span><span id='sala-retraso' class='retraso'></span> <span id='sala-hora'></span></span></header><div id='sala-cuerpo'><main id='sala-mesas'></main><aside id='sala-clas' hidden></aside></div>";
        $("directo-sala-texto").textContent = textoSalas();
        pintarSala();
    }

    // Las categorías para elegir qué proyectar.
    function opcionesSala() {
        const sel = $("directo-sala-cat");
        if (!sel) return;
        const lista = API() ? API().torneos() : [];
        const firma = lista.map((c) => c.tnr + ":" + c.nombre).join("|");
        if (sel.dataset.firma === firma) return;
        sel.dataset.firma = firma;
        const antes = sel.value;
        sel.textContent = "";
        const todas = document.createElement("option");
        todas.value = "";
        todas.textContent = "Todas las categorías";
        sel.append(todas);
        for (const c of lista) { const o = document.createElement("option"); o.value = c.tnr; o.textContent = c.nombre; sel.append(o); }
        sel.value = lista.some((c) => c.tnr === antes) ? antes : "";
    }
    function pintarRetrasoSala() {
        const m = minutosRetraso();
        $("directo-sala-retraso-texto").textContent = m ? "Con el retraso de Lichess (" + m + " min)" : "Con el retraso de Lichess (ahora 0: en vivo)";
    }

    function pintarSalaPronto() {
        if (!haySala() || salaPendiente) return;
        salaPendiente = true;
        setTimeout(() => { salaPendiente = false; pintarSala(); }, 300);
    }

    // Cómo estaba la partida hace `ms`: las jugadas que ya tenían su hora
    // entonces. Una jugada sin hora (anotada a mano) va con la de antes.
    function partidaHace(t, ms) {
        const p = t.juego.partida, linea = p.linea(), limite = Date.now() - ms;
        let k = 0, ultimaHora = null;
        for (const x of linea) {
            const h = x.hora != null ? x.hora : ultimaHora;
            if (h == null || h > limite) break;
            ultimaHora = h; k += 1;
        }
        const c = t.salaRetraso;
        if (c && c.k === k && c.n === linea.length && c.cambios === p.cambios) return c;
        const ch = p.desde() ? new Chess(p.desde()) : new Chess();
        let ultima = null, fenAntes = null;
        for (const x of linea.slice(0, k)) { fenAntes = ch.fen(); const m = ch.move(x.san); if (!m) break; ultima = m.from + m.to; }
        // El reloj de cada uno: lo que le quedó en su última jugada de entonces.
        const quedan = { w: "", b: "" }, quedanS = { w: null, b: null };
        linea.slice(0, k).forEach((x, i) => { if (x.reloj != null) { quedan[i % 2 ? "b" : "w"] = reloj(x.reloj); quedanS[i % 2 ? "b" : "w"] = x.reloj; } });
        t.salaRetraso = { k, n: linea.length, cambios: p.cambios, fen: ch.fen(), fenAntes, ultima, quedan, quedanS, todas: k === linea.length,
            penso: k ? linea[k - 1].penso : null, horaUltima: ultimaHora };
        return t.salaRetraso;
    }

    // Lo que muestra cada mesa: de la categoría (en el orden del paso 1) y la mesa.
    function mesasDeLaSala(tnr, retrasoMs) {
        const orden = new Map((API() ? API().torneos() : []).map((c, i) => [c.tnr, i]));
        const avisos = new Map();
        if (!retrasoMs) for (const a of alertas()) { const m = /^Tablero (\d+) /.exec(a.texto); if (m && a.tipo !== "info" && !a.sinEstado) avisos.set(Number(m[1]), a); }
        return [...tableros.values()].map((t) => {
            const a = asignacion(t.dir);
            if (!a || !t.juego || (tnr && a.tnr !== tnr)) return null;
            const p = t.juego.partida;
            const r = t.juego.tnr && t.juego.ronda ? API().ronda(t.juego.tnr, t.juego.ronda) : null;
            const m = r ? PareoDGT.partidas(r.pareo, { mesas: r.mesas }).find((x) => x.mesa === a.mesa) : null;
            const seg = (color) => { const s = relojAhora(t, color); return s === null ? "" : reloj(s); };
            const base = {
                orden: orden.has(a.tnr) ? orden.get(a.tnr) : 999, mesa: a.mesa, dir: t.dir,
                titulo: (tnr ? "" : nombreDe(a.tnr) + " · ") + "Mesa " + a.mesa + (r ? " · Ronda " + r.ronda : "") + (notaDe(t) && !retrasoMs ? " · " + notaDe(t) : ""),
                blancas: m ? m.blancas.nombre : "Blancas", negras: m ? m.negras.nombre : "Negras",
            };
            if (retrasoMs) {
                const v = partidaHace(t, retrasoMs);
                const res = v.todas && p.resultado() !== "*" ? p.resultado() : "*";
                const san = v.k ? p.linea()[v.k - 1].san : null;
                // Al que está en turno le corre el reloj desde su jugada de antes, también con retraso.
                const turno = v.k % 2 ? "b" : "w";
                const piensa = res === "*" && v.k && v.horaUltima != null ? Math.max(0, Math.floor((Date.now() - retrasoMs - v.horaUltima) / 1000)) : null;
                const quedanS = Object.assign({}, v.quedanS);
                if (piensa != null && quedanS[turno] != null) quedanS[turno] = Math.max(0, quedanS[turno] - piensa);
                return Object.assign(base, { relojB: v.quedan.w, relojN: v.quedan.b, fen: v.fen, fenAntes: v.fenAntes, ultima: v.ultima,
                    jugada: res !== "*" ? "Resultado: " + res.replace("1/2-1/2", "½-½") : san ? "Última: " + numeroDe(v.k) + espanol(san) : "Por empezar", aviso: "",
                    terminada: res !== "*", turno, quedanS, penso: v.penso, piensa, comentario: comentarioHasta(t, v.k) });
            }
            const h = p.jugadas();
            const av = avisos.get(t.dir);
            const lin = p.linea(), ult = lin.length ? lin[lin.length - 1] : null;
            const turnoV = h.length % 2 ? "b" : "w";
            const sw = relojAhora(t, "w"), sb = relojAhora(t, "b");
            return Object.assign(base, {
                relojB: seg("w"), relojN: seg("b"), fen: p.fen(), ultima: p.ultima(),
                terminada: p.resultado() !== "*", turno: turnoV, quedanS: { w: sw, b: sb },
                penso: ult ? ult.penso : null, comentario: comentarioHasta(t, h.length),
                piensa: p.resultado() === "*" && ult && ult.hora != null ? Math.max(0, Math.floor((Date.now() - ult.hora) / 1000)) : null,
                jugada: p.resultado() !== "*" ? "Resultado: " + p.resultado().replace("1/2-1/2", "½-½") :
                    h.length ? "Última: " + Math.ceil(h.length / 2) + (h.length % 2 ? ". " : "… ") + espanol(h[h.length - 1]) : "Por empezar",
                aviso: t.fallas >= 3 ? "Sin señal del tablero" : av ? (/bandera/.test(av.texto) ? "Cayó la bandera" : /el reloj se detuvo/.test(av.texto) ? "Reloj detenido" : "Revisando la posición") : ""
            });
        }).filter(Boolean).sort((x, y) => x.orden - y.orden || x.mesa - y.mesa);
    }

    function pintarSala() {
        let cerro = false;
        for (const [k, x] of salas) {
            if (x.win.closed) { salas.delete(k); cerro = true; continue; }
            pintarUnaSala(x);
        }
        if (cerro) $("directo-sala-texto").textContent = textoSalas();
    }

    // «La ronda 3 empieza en 4:32» (js/pareo-dgt-entrada.js), cada segundo aunque no se mueva nada.
    function pintarCuentaSala(x) {
        const el = x.win.closed ? null : x.win.document.getElementById("sala-cuenta");
        if (el) el.textContent = window.PareoDGTEntrada ? PareoDGTEntrada.cuentaDe(x.tnr) : "";
    }
    // Cada segundo: la cuenta, y la cámara automática (cambia de mesa aunque nada se mueva).
    setInterval(() => { for (const x of salas.values()) { pintarCuentaSala(x); if (x.camara && !x.win.closed) pintarUnaSala(x); } }, 1000);
    const CAMARA_MS = window.PAREO_DGT_CAMARA_MS || 20000;

    function pintarUnaSala(x) {
        const d = x.win.document, main = d.getElementById("sala-mesas");
        if (!main) return;
        const min = x.conRetraso ? minutosRetraso() : 0;
        d.getElementById("sala-titulo").textContent = x.tnr ? nombreDe(x.tnr) : (API() ? API().torneos() : []).map((c) => c.nombre).join(" · ") || "La sala";
        d.getElementById("sala-retraso").textContent = min ? "Con " + min + " min de retraso ·" : "";
        d.getElementById("sala-hora").textContent = window.HoraCR ? HoraCR.hora(new Date()) : "";
        pintarCuentaSala(x);
        const mesas = x.ver === "clas" ? [] : mesasDeLaSala(x.tnr, min * 60000).filter((m) => !x.mesas || x.mesas.has(m.mesa));
        // La evaluación: solo si el retraso sigue en 15 min o más (se puede bajar con la sala abierta).
        const evalSi = x.conEval && min >= EVAL_MIN && window.PareoDGTEvaluacion;
        if (x.conEval && !evalSi) d.getElementById("sala-retraso").textContent += " Sin evaluación: el retraso bajó de " + EVAL_MIN + " min ·";
        if (evalSi) {
            const pedir = [];
            for (const m of mesas) {
                if (/^Resultado/.test(m.jugada)) continue;
                const v = PareoDGTEvaluacion.de(m.fen);
                if (v) { m.evalTexto = PareoDGTEvaluacion.texto(v); m.evalBlancas = PareoDGTEvaluacion.blancas(v); m.evalV = v; } else { m.evalTexto = "…"; m.evalBlancas = 50; pedir.push(m.fen); }
            }
            // La posición de antes de la última jugada, para ver si la evaluación cambió mucho (después de las de ahora).
            for (const m of mesas) {
                if (/^Resultado/.test(m.jugada) || !m.fenAntes) continue;
                const va = PareoDGTEvaluacion.de(m.fenAntes);
                if (va) m.evalAntes = va; else pedir.push(m.fenAntes);
            }
            PareoDGTEvaluacion.pedir(pedir);
        }
        for (const m of mesas) momentosDe(m, x.destacar !== false || !!x.camara);
        pintarDestacadas(d, mesas, x.destacar !== false && x.ver !== "clas");
        // La cámara automática (js/pareo/dgt-camara.js): una mesa grande a la vez, que cambia sola.
        d.body.classList.toggle("camara", !!x.camara);
        let vista = mesas;
        if (x.camara && window.DgtCamara) {
            const e = DgtCamara.elegir({ mesas, actual: x.camDir, desde: x.camDesde, ahora: Date.now(), cadaMs: CAMARA_MS, minimoMs: Math.min(CAMARA_MS, DgtCamara.MINIMO_MS) });
            x.camDir = e.dir; x.camDesde = e.desde;
            vista = mesas.filter((m) => m.dir === e.dir);
        }
        pintarClasificacion(x, d, min);
        // Cada tarjeta se vuelve a dibujar solo si cambió lo suyo.
        const vistas = new Set();
        for (const m of vista) {
            const id = "sala-" + m.dir;
            vistas.add(id);
            let art = d.getElementById(id);
            if (!art) {
                art = d.createElement("article");
                art.id = id;
                art.innerHTML = "<h2></h2><div class='destacar' hidden></div><div class='cine-tablero cine-tablero-mini'></div><div class='jug'><span></span><span></span></div><div class='jug'><span></span><span></span></div><div class='ult'></div><div class='pensar'></div><div class='coment' hidden></div><div class='eval' hidden><div class='eval-barra' aria-hidden='true'><div class='eval-blancas'></div></div><span class='eval-texto'></span></div><div class='aviso'></div>";
            }
            main.append(art);   // en orden: append mueve la que ya estaba
            const firma = JSON.stringify(m);
            if (art.dataset.firma === firma) continue;
            art.dataset.firma = firma;
            art.querySelector("h2").textContent = m.titulo;
            const [b, n] = art.querySelectorAll(".jug");
            b.children[0].textContent = "♔ " + m.blancas; b.children[1].textContent = m.relojB + (m.apuro && m.apuro.w ? " · apuro" : "");
            n.children[0].textContent = "♚ " + m.negras; n.children[1].textContent = m.relojN + (m.apuro && m.apuro.b ? " · apuro" : "");
            b.children[1].classList.toggle("apuro", !!(m.apuro && m.apuro.w));
            n.children[1].classList.toggle("apuro", !!(m.apuro && m.apuro.b));
            art.querySelector(".ult").textContent = m.jugada;
            art.querySelector(".pensar").textContent = m.pensar || "";
            const co = art.querySelector(".coment");
            co.hidden = !m.comentario;
            co.textContent = m.comentario ? "Comentario (" + m.comentario.jugada + "): " + m.comentario.texto : "";
            const de = art.querySelector(".destacar");
            de.hidden = !m.destacar;
            de.textContent = m.destacar ? "★ Para mirar: " + m.destacar.texto : "";
            art.classList.toggle("destacada", !!m.destacar);
            art.querySelector(".aviso").textContent = m.aviso;
            const ev = art.querySelector(".eval");
            ev.hidden = m.evalTexto == null;
            if (m.evalTexto != null) {
                ev.querySelector(".eval-blancas").style.width = m.evalBlancas + "%";
                ev.querySelector(".eval-texto").textContent = m.evalTexto;
                ev.setAttribute("aria-label", "Evaluación del motor: " + (m.evalTexto === "…" ? "calculando" : m.evalTexto));
            }
            const tab = art.querySelector(".cine-tablero");
            if (tab.dataset.fen !== m.fen) { tab.dataset.fen = m.fen; TableroFen.dibujar(tab, m.fen, m.ultima, { miniatura: true }); }
        }
        for (const art of [...main.children]) if (!vistas.has(art.id)) art.remove();
        if (!d.getElementById("sala-vacia")) { const v = d.createElement("p"); v.id = "sala-vacia"; v.style.padding = "0 20px"; d.body.append(v); }
        d.getElementById("sala-vacia").textContent = mesas.length || x.ver === "clas" ? "" : "Todavía no hay tableros con categoría y mesa" + (x.tnr ? " en esta categoría" : "") + (x.mesas ? " en " + textoMesas(x.mesas) : "") + ".";
    }

    // ------------------------------------------------------------ momentos para mirar

    // Lo que vale la pena mirar en una mesa ahora (lo que muestra la sala, con
    // su retraso): un mate a la vista o un vuelco de la evaluación (solo con la
    // evaluación, que exige 15 min de retraso) y el apuro de tiempo. Para que
    // quien maneja OBS sepa a qué mesa llevar la cámara. Siempre con el porqué
    // escrito; nunca solo el color.
    function momentosDe(m, destacar) {
        m.apuro = { w: false, b: false };
        const pensar = [];
        if (m.penso != null) pensar.push("Última jugada: pensó " + reloj(m.penso));
        if (m.piensa != null && !m.terminada && m.jugada !== "Por empezar") pensar.push((m.turno === "w" ? "Piensan las blancas: " : "Piensan las negras: ") + reloj(m.piensa));
        m.pensar = pensar.join(" · ");
        const motivos = [];
        if (!m.terminada && m.quedanS) {
            for (const c of ["w", "b"]) {
                const q = m.quedanS[c];
                if (q == null || q >= APURO_S || m.jugada === "Por empezar") continue;
                m.apuro[c] = true;
                motivos.push({ peso: 1 + (c === m.turno ? 0.5 : 0), q, texto: "apuro de tiempo: a las " + (c === "w" ? "blancas" : "negras") + " les quedan " + reloj(q) });
            }
            const v = m.evalV, a = m.evalAntes;
            if (v && v.mate != null && v.mate !== 0 && Math.abs(v.mate) <= MATE_CERCA)
                motivos.push({ peso: 3, texto: "mate en " + Math.abs(v.mate) + " a la vista para las " + (v.mate > 0 ? "blancas" : "negras") });
            else if (v && a && Math.abs(PareoDGTEvaluacion.blancas(v) - PareoDGTEvaluacion.blancas(a)) >= VUELCO)
                motivos.push({ peso: 2, texto: "la evaluación cambió con la última jugada: " + PareoDGTEvaluacion.texto(a) + " → " + PareoDGTEvaluacion.texto(v) });
        }
        motivos.sort((x, y) => y.peso - x.peso || (x.q != null && y.q != null ? x.q - y.q : 0));
        m.destacar = destacar && motivos.length ? { peso: motivos[0].peso, texto: motivos[0].texto, q: motivos[0].q } : null;
        delete m.quedanS; delete m.evalV; delete m.evalAntes; delete m.fenAntes; delete m.piensa;   // ya están en el texto: que la firma no cambie por nada
    }

    // La franja de arriba: hasta tres mesas para mirar, la más urgente primero.
    function pintarDestacadas(d, mesas, si) {
        let band = d.getElementById("sala-destacadas");
        if (!band) { band = d.createElement("div"); band.id = "sala-destacadas"; d.getElementById("sala-cuerpo").before(band); }
        const xs = si ? mesas.filter((m) => m.destacar).sort((a, b) => b.destacar.peso - a.destacar.peso || (a.destacar.q != null && b.destacar.q != null ? a.destacar.q - b.destacar.q : 0) || a.orden - b.orden || a.mesa - b.mesa).slice(0, 3) : [];
        band.hidden = !xs.length;
        const texto = xs.length ? "Para mirar ahora: " + xs.map((m) => m.titulo.replace(/ · Ronda \d+/, "") + ": " + m.destacar.texto).join(" · ") : "";
        if (band.textContent !== texto) band.textContent = texto;
    }

    // El comentario más reciente que ya se puede mostrar: el de una jugada que
    // la sala ya mostró (con retraso, el que se escribió para una jugada que
    // todavía no se ve, espera con ella).
    function comentarioHasta(t, k) {
        const cs = t.juego && t.juego.comentarios;
        if (!cs) return null;
        let mejor = -1;
        for (const i of Object.keys(cs)) if (Number(i) < k && Number(i) > mejor) mejor = Number(i);
        return mejor < 0 ? null : { jugada: numeroDe(mejor + 1).trim() + " " + espanol(t.juego.partida.jugadas()[mejor] || ""), texto: cs[mejor] };
    }

    // ------------------------------------------------------------ la clasificación en vivo

    // Los puntos de antes de la ronda (los trae el pareo de chess-results) más
    // lo que se va jugando: el resultado de chess-results, si no el que vio el
    // tablero (mate, tablas, bandera) o el anotado aquí. Con retraso, una
    // partida cuenta recién cuando la sala ya mostró su final: la clasificación
    // no puede adelantar un resultado que el público todavía no vio.
    // Provisional y sin desempates: esos los da chess-results al cerrar la ronda.
    const puntosTexto = (n) => (Math.floor(n) || (n % 1 ? "" : "0")) + (n % 1 ? "½" : "");
    function resultadoEnVivo(x, retrasoMs) {
        if (retrasoMs && x.g) {
            const hs = (x.g.horas || []).filter((h) => h != null);
            if (!hs.length || hs[hs.length - 1] > Date.now() - retrasoMs) return null;
        }
        const tablero = x.g && x.g.resultado && x.g.resultado !== "*" ? x.g.resultado : null;
        return x.oficial || x.propio || x.puesto || tablero || (x.bandera ? DE_BANDERA[x.bandera] : null);
    }
    function clasificacionEnVivo(tnr, retrasoMs) {
        const r = API() ? API().ronda(tnr) : null;
        if (!r) return null;
        const jugadores = new Map();
        const sumar = (j, mas, juega, libre) => {
            if (!j || !j.nombre) return;
            const k = j.no || j.nombre;
            jugadores.set(k, { nombre: j.nombre, elo: j.elo || 0, puntos: j.puntos == null ? null : j.puntos + mas, juega, libre });
        };
        const porMesa = new Map(mesasDeRonda(tnr, r.ronda).map((x) => [x.mesa, x]));
        let enJuego = 0;
        for (const m of r.pareo.mesas || []) {
            if (!m.negras) { sumar(m.blancas, 0, false, true); continue; }
            const x = porMesa.get(m.mesa);
            const res = x ? resultadoEnVivo(x, retrasoMs) : PareoDGT.resultadoCR(m.resultado);
            if (!res) enJuego += 1;
            const b = res === "1-0" ? 1 : res === "0-1" ? 0 : res ? 0.5 : 0;
            sumar(m.blancas, res ? b : 0, !res, false);
            sumar(m.negras, res ? 1 - b : 0, !res, false);
        }
        const filas = [...jugadores.values()];
        if (!filas.length) return null;
        if (filas.some((f) => f.puntos == null)) return { nombre: nombreDe(tnr), ronda: r.ronda, sinPuntos: true, filas: [] };
        filas.sort((a, b) => b.puntos - a.puntos || b.elo - a.elo || a.nombre.localeCompare(b.nombre, "es"));
        let pos = 0;
        filas.forEach((f, i) => { if (!i || f.puntos !== filas[i - 1].puntos) pos = i + 1; f.pos = pos; });
        return { nombre: nombreDe(tnr), ronda: r.ronda, enJuego, filas };
    }
    function pintarClasificacion(x, d, min) {
        const aside = d.getElementById("sala-clas"), main = d.getElementById("sala-mesas");
        if (!aside) return;
        const ver = x.ver || "mesas";
        aside.hidden = ver === "mesas";
        main.hidden = ver === "clas";
        d.body.classList.toggle("solo-clas", ver === "clas");
        if (ver === "mesas") return;
        const tnrs = x.tnr ? [x.tnr] : (API() ? API().torneos() : []).map((c) => c.tnr);
        const tope = ver === "clas" ? 30 : 12;
        const datos = tnrs.map((tnr) => clasificacionEnVivo(tnr, min * 60000)).filter(Boolean);
        const firma = JSON.stringify([datos, tope]);
        if (aside.dataset.firma === firma) return;
        aside.dataset.firma = firma;
        aside.textContent = "";
        if (!datos.length) { const p = d.createElement("p"); p.className = "nota"; p.textContent = "La clasificación sale cuando llega la ronda de chess-results."; aside.append(p); return; }
        for (const c of datos) {
            const h2 = d.createElement("h2");
            h2.textContent = "Clasificación en vivo · " + c.nombre;
            const nota = d.createElement("p");
            nota.className = "nota";
            aside.append(h2, nota);
            if (c.sinPuntos) { nota.textContent = "chess-results todavía no trajo los puntos de la ronda " + c.ronda + ": salen en la próxima lectura del pareo."; continue; }
            nota.textContent = "Ronda " + c.ronda + ": " + (c.enJuego ? c.enJuego + " partida" + (c.enJuego === 1 ? "" : "s") + " en juego" : "todas terminadas") + ". Provisional, sin desempates.";
            const tabla = d.createElement("table");
            const cab = d.createElement("tr");
            for (const [t, cl] of [["Pos.", ""], ["Jugador", ""], ["Pts.", "pts"]]) { const th = d.createElement("th"); th.textContent = t; if (cl) th.className = cl; th.scope = "col"; cab.append(th); }
            const thead = d.createElement("thead"); thead.append(cab);
            const tbody = d.createElement("tbody");
            for (const f of c.filas.slice(0, tope)) {
                const tr = d.createElement("tr");
                const a = d.createElement("td"); a.textContent = f.pos;
                const b = d.createElement("td"); b.textContent = f.nombre;
                if (f.juega || f.libre) { const s = d.createElement("span"); s.className = "juega"; s.textContent = f.juega ? " · en juego" : " · libre"; b.append(s); }
                const c2 = d.createElement("td"); c2.className = "pts"; c2.textContent = puntosTexto(f.puntos);
                tr.append(a, b, c2);
                tbody.append(tr);
            }
            tabla.append(thead, tbody);
            aside.append(tabla);
            if (c.filas.length > tope) { const p = d.createElement("p"); p.className = "nota"; p.textContent = "Y " + (c.filas.length - tope) + " más."; aside.append(p); }
        }
    }

    // ------------------------------------------------------------ el informe del día

    // Lo que pasó hoy con la transmisión, para el árbitro principal y para
    // saber qué tableros revisar mañana: cuántas partidas salieron completas
    // (con resultado y sin jugadas anotadas a mano ni rehechas), lo que hubo
    // que arreglar, los avisos que salieron (cortes, tableros sin respuesta,
    // banderas, piezas trabadas, resultados que no cuadran) y los tableros
    // con más fallas de lectura.
    const diaCR = (ms) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" });
    const horaCorta = (ms) => HoraCR.hora(new Date(ms), { hour: "2-digit", minute: "2-digit", hour12: false });
    const INCIDENTES = [
        [/^corte-/, "corte de cadena", "cortes de cadena"], [/^sin-respuesta-/, "tablero sin respuesta", "tableros sin respuesta"],
        [/^bandera-/, "bandera caída", "banderas caídas"], [/^trabada-/, "pieza que no cuadraba", "piezas que no cuadraban"],
        [/^no-cuadra-/, "resultado que no cuadraba con chess-results", "resultados que no cuadraban con chess-results"],
        [/^sin-red/, "corte de internet", "cortes de internet"],
    ];
    function anotarIncidentes(nuevos) {
        const de = nuevos.filter((a) => INCIDENTES.some(([re]) => re.test(a.clave)));
        if (!de.length) return;
        for (const a of de) estado.incidentes.push({ hora: Date.now(), clave: a.clave, texto: a.texto });
        if (estado.incidentes.length > 400) estado.incidentes = estado.incidentes.slice(-400);
        guardar();
    }
    function informeDelDia() {
        const hoy = diaCR(Date.now());
        const porCat = new Map();
        let partidas = 0, completas = 0, conResultado = 0, aMano = 0, rehechas = 0, jugadas = 0, comentarios = 0, conApuro = 0, masPensada = null;
        for (const [k, juegos] of Object.entries(estado.juegos)) {
            const [tnr, n] = k.split("|");
            const oficiales = new Map(mesasDeRonda(tnr, Number(n)).map((x) => [x.mesa, x.oficial]));
            for (const g of Object.values(juegos || {})) {
                const hs = (g.horas || []).filter((h) => h != null);
                if (!hs.length || diaCR(hs[hs.length - 1]) !== hoy) continue;
                const man = (g.origenes || []).filter((o) => o === "m").length, reh = (g.origenes || []).filter((o) => o === "r").length;
                const conRes = !!(oficiales.get(g.mesa) || (g.resultado && g.resultado !== "*"));
                partidas += 1; jugadas += (g.jugadas || []).length; aMano += man; rehechas += reh;
                if (conRes) conResultado += 1;
                if (conRes && !man && !reh && !g.aMano) completas += 1;
                comentarios += Object.keys(g.comentarios || {}).length;
                if ((g.tiempos || []).some((x) => x != null && x < APURO_S)) conApuro += 1;
                // Lo que pensó cada jugada: el tiempo entre una y la de antes (solo con las dos horas).
                const H = g.horas || [];
                for (let i = 1; i < H.length; i++) if (H[i] != null && H[i - 1] != null && (!masPensada || H[i] - H[i - 1] > masPensada.ms))
                    masPensada = { ms: H[i] - H[i - 1], jugada: numeroDe(i + 1).trim() + " " + espanol(g.jugadas[i] || ""), mesa: g.mesa, tnr };
                const c = porCat.get(tnr) || { rondas: new Set(), partidas: 0, completas: 0 };
                c.rondas.add(Number(n)); c.partidas += 1; if (conRes && !man && !reh && !g.aMano) c.completas += 1;
                porCat.set(tnr, c);
            }
        }
        const lineas = [];
        lineas.push("Partidas transmitidas hoy: " + partidas + " (" + jugadas + " jugadas). Completas: " + completas + " (con resultado y sin jugadas anotadas a mano ni rehechas); con resultado: " + conResultado + ".");
        for (const [tnr, c] of porCat) lineas.push(nombreDe(tnr) + ": ronda" + (c.rondas.size === 1 ? " " : "s ") + [...c.rondas].sort((a, b) => a - b).join(", ") + "; " + c.partidas + " partida" + (c.partidas === 1 ? "" : "s") + ", " + c.completas + " completa" + (c.completas === 1 ? "" : "s") + ".");
        if (aMano || rehechas) lineas.push("Arreglos: " + aMano + " jugada" + (aMano === 1 ? "" : "s") + " anotada" + (aMano === 1 ? "" : "s") + " a mano y " + rehechas + " rehecha" + (rehechas === 1 ? "" : "s") + " (perdidas por el tablero).");
        if (conApuro) lineas.push("Partidas que llegaron al apuro de tiempo (menos de un minuto en el reloj): " + conApuro + ".");
        if (masPensada) lineas.push("La jugada más pensada: " + masPensada.jugada + ", en la mesa " + masPensada.mesa + " de " + nombreDe(masPensada.tnr) + " (" + reloj(Math.round(masPensada.ms / 1000)) + ").");
        if (comentarios) lineas.push("Comentarios puestos para Lichess: " + comentarios + ".");
        const deHoy = estado.incidentes.filter((x) => diaCR(x.hora) === hoy);
        const cuenta = INCIDENTES.map(([re, uno, varios]) => { const xs = deHoy.filter((x) => re.test(x.clave)); return [xs.length === 1 ? uno : varios, xs]; }).filter(([, xs]) => xs.length);
        lineas.push(cuenta.length ? "Avisos: " + cuenta.map(([nombre, xs]) => xs.length + " " + nombre).join(", ") + "." : "Avisos: ninguno grave.");
        for (const x of deHoy.filter((x) => /^corte-/.test(x.clave)).slice(-10)) lineas.push("A las " + horaCorta(x.hora) + ": " + x.texto);
        const fallan = [...tableros.values()].map((t) => {
            const s = salud(t);
            return { t, s, pct: s.lecturas ? s.fallos / s.lecturas : 0 };
        }).filter((x) => x.s.caidas || (x.s.lecturas >= SALUD_MINIMO && x.pct >= 0.01)).sort((a, b) => b.s.caidas - a.s.caidas || b.pct - a.pct).slice(0, 8);
        lineas.push(fallan.length ? "Tableros para revisar mañana (más fallas de lectura en esta sesión):" : "Ningún tablero falló más de lo normal en esta sesión.");
        for (const x of fallan) lineas.push("Tablero " + x.t.dir + " (" + dondeEsta(x.t) + "): " + Math.round(x.pct * 100) + " % de lecturas sin respuesta" + (x.s.caidas ? ", " + x.s.caidas + " vez" + (x.s.caidas === 1 ? "" : "es") + " sin señal" : "") + ".");
        return { hoy, lineas, partidas, completas };
    }
    // «Resumen para redes» (séptima tanda, 10/12/2026): quién va primero en
    // cada categoría (la clasificación en vivo, con el retraso de Lichess: es
    // para el público) y la partida más larga de hoy, de las que ya
    // terminaron (una que sigue no se cuenta: sería adelantarle al público
    // una partida en juego).
    // Las partidas terminadas que ya ve el público (con el retraso), de las rondas que siguen en esta computadora.
    function partidasTerminadas(ret) {
        const out = [];
        for (const [k, juegos] of Object.entries(estado.juegos)) {
            const [tnr, n] = k.split("|");
            const r = API() ? API().ronda(tnr, Number(n)) : null;
            const oficiales = new Map(mesasDeRonda(tnr, Number(n)).map((x) => [x.mesa, x.oficial]));
            for (const g of Object.values(juegos || {})) {
                const hs = (g.horas || []).filter((h) => h != null);
                if (!hs.length || !g.jugadas || !g.jugadas.length) continue;
                const res = oficiales.get(g.mesa) || (g.resultado && g.resultado !== "*" ? g.resultado : null);
                if (!res || hs[hs.length - 1] > Date.now() - ret) continue;
                const m = r ? (r.pareo.mesas || []).find((x) => x.mesa === g.mesa) : null;
                out.push({ tnr, n: Number(n), categoria: nombreDe(tnr), mesa: g.mesa, jugadas: g.jugadas.slice(), horas: g.horas || [], res, fin: hs[hs.length - 1],
                    blancas: m && m.blancas ? m.blancas.nombre : "", negras: m && m.negras ? m.negras.nombre : "" });
            }
        }
        return out;
    }
    // De cada ronda guardada: cuántas mesas tuvieron jugadas y cuántas terminaron (para el informe de cierre, js/pareo-dgt-cierre.js).
    function rondasTransmitidas() {
        const out = [];
        for (const [k, juegos] of Object.entries(estado.juegos)) {
            const [tnr, n] = k.split("|");
            const oficiales = new Map(mesasDeRonda(tnr, Number(n)).map((x) => [x.mesa, x.oficial]));
            let con = 0, term = 0, primera = null;
            for (const g of Object.values(juegos || {})) {
                if (!g.jugadas || !g.jugadas.length) continue;
                con += 1;
                if (oficiales.get(g.mesa) || (g.resultado && g.resultado !== "*")) term += 1;
                const h = (g.horas || []).find((x) => x != null);
                if (h != null && (primera == null || h < primera)) primera = h;
            }
            if (con) out.push({ tnr, ronda: Number(n), categoria: nombreDe(tnr), conJugadas: con, terminadas: term, primera });
        }
        return out;
    }
    function resumenRedes() {
        const ret = minutosRetraso() * 60000, hoy = diaCR(Date.now());
        const pts = (x) => x.toLocaleString("es-CR") + (x === 1 ? " punto" : " puntos");
        const lista = (xs) => xs.length === 1 ? xs[0] : xs.slice(0, -1).join(", ") + " y " + xs[xs.length - 1];
        const lineas = ["Así va el torneo hoy, " + HoraCR.fecha(new Date(), { weekday: "long", day: "numeric", month: "long" }) + ":"];
        for (const c of API() ? API().torneos() : []) {
            const cl = clasificacionEnVivo(c.tnr, ret);
            if (!cl || cl.sinPuntos || !cl.filas.length) continue;
            const primeros = cl.filas.filter((f) => f.pos === 1);
            const cuando = cl.enJuego ? "en la ronda " + cl.ronda + " (" + cl.enJuego + " partida" + (cl.enJuego === 1 ? "" : "s") + " en juego)" : "después de la ronda " + cl.ronda;
            const quien = primeros.length === 1 ? "lidera " + primeros[0].nombre + " con " + pts(primeros[0].puntos) :
                primeros.length <= 4 ? "comparten el primer lugar " + lista(primeros.map((f) => f.nombre)) + ", con " + pts(primeros[0].puntos) :
                primeros.length + " jugadores comparten el primer lugar con " + pts(primeros[0].puntos);
            const r = API().ronda(c.tnr);
            const url = r && r.lichess && /^https:\/\//.test(r.lichess.url || "") ? " Las partidas, en Lichess: " + r.lichess.url : "";
            lineas.push(c.nombre + ", " + cuando + ": " + quien + "." + url);
        }
        let larga = null;
        for (const g of partidasTerminadas(ret)) if (diaCR(g.fin) === hoy && (!larga || g.jugadas.length > larga.jugadas.length)) larga = g;
        if (larga) {
            const res = { "1-0": "1–0", "0-1": "0–1", "1/2-1/2": "½–½" }[larga.res] || larga.res;
            lineas.push("La partida más larga del día: " + Math.ceil(larga.jugadas.length / 2) + (larga.jugadas.length <= 2 ? " jugada" : " jugadas") + ", en la mesa " + larga.mesa + " de " + larga.categoria + ", ronda " + larga.n +
                (larga.negras ? ": " + larga.blancas + " – " + larga.negras : "") + " (" + res + ").");
        }
        if (lineas.length === 1) lineas.push("Todavía no hay puntos ni partidas terminadas para contar.");
        return lineas.join("\n");
    }
    function verRedes() {
        $("directo-redes").hidden = false;
        $("directo-redes-texto").value = resumenRedes();
        $("directo-redes-msg").textContent = "";
        $("t-directo-redes").focus();
    }
    async function copiarRedes() {
        try { await navigator.clipboard.writeText($("directo-redes-texto").value); $("directo-redes-msg").textContent = "Copiado: pégalo en la publicación."; }
        catch (_) { $("directo-redes-texto").select(); $("directo-redes-msg").textContent = "No se pudo copiar solo: el texto quedó marcado, cópialo con Ctrl+C."; }
    }

    function verInforme() {
        const r = informeDelDia();
        $("directo-informe").hidden = false;
        $("directo-informe-resumen").textContent = "Hoy, " + HoraCR.fecha(new Date(), { weekday: "long", day: "numeric", month: "long" }) + ", a las " + horaCorta(Date.now()) + ".";
        const ul = $("directo-informe-lista");
        ul.textContent = "";
        for (const l of r.lineas) { const li = document.createElement("li"); li.textContent = l; ul.append(li); }
        $("t-directo-informe").focus();
    }
    function bajarInforme() {
        const r = informeDelDia();
        const texto = "Informe de la transmisión · " + r.hoy + "\nAjedrez Integral · Pareo para DGT\n\n" + r.lineas.join("\n") + "\n";
        API() && API().bajar("informe-transmision-" + r.hoy + ".txt", texto);
    }

    // ------------------------------------------------------------ los atajos de teclado

    // Para quien maneja 60 tableros con la sala llena, sin el ratón. Solo con
    // el foco fuera de un campo de texto y sin Ctrl, Alt ni Cmd (así no chocan
    // con escribir ni con los atajos del navegador o del lector de pantalla).
    //   A: el aviso siguiente · M: ir a una mesa · R: el resultado del tablero
    //   elegido · Esc (con el foco en el panel de la mesa): soltarla · ?: la lista de atajos
    let avisoActual = -1;
    function escribiendo(el) {
        if (!el) return false;
        const tag = el.tagName;
        return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
    }
    function atajo(ev) {
        if (ev.ctrlKey || ev.altKey || ev.metaKey || ev.defaultPrevented || escribiendo(ev.target)) return;
        if (!tableros.size || !$("directo-alertas") || $("directo-alertas").closest("[hidden]")) return;
        const k = ev.key;
        if (k === "a" || k === "A") {
            const lis = [...$("directo-alertas").children];
            if (!lis.length) { $("directo-ir-msg").textContent = "No hay avisos."; return; }
            avisoActual = (avisoActual + 1) % lis.length;
            lis[avisoActual].focus();
            ev.preventDefault();
        } else if (k === "m" || k === "M") {
            $("directo-ir-mesa").focus();
            $("directo-ir-mesa").select();
            ev.preventDefault();
        } else if (k === "r" || k === "R") {
            const t = elegido !== null ? tableros.get(elegido) : null;
            const sel = t && t.fila && t.fila.querySelector("select[aria-label^='Resultado']");
            if (sel) { sel.focus(); ev.preventDefault(); }
            else $("directo-ir-msg").textContent = "Primero elige una mesa (M) para poner su resultado.";
        } else if (k === "?") {
            const d = $("directo-atajos");
            d.open = true;
            d.querySelector("summary").focus();
            ev.preventDefault();
        } else if (k === "Escape" && elegido !== null && $("directo-detalle").contains(document.activeElement)) {
            seleccionar(null);
        }
    }
    // «3», «Sub-12 3» o el número del tablero («10003»).
    function irAMesa(ev) {
        ev.preventDefault();
        const texto = $("directo-ir-mesa").value.trim();
        const msg = $("directo-ir-msg");
        const m = /^(.*?)\s*(\d+)$/.exec(texto);
        if (!m) { msg.textContent = "Escribe el número de la mesa (por ejemplo 7, o «Sub-12 7» si hay varias categorías con esa mesa)."; return; }
        const num = Number(m[2]), cat = m[1].trim().toLowerCase();
        let ts = [...tableros.values()].filter((t) => { const a = asignacion(t.dir); return a && a.mesa === num && (!cat || nombreDe(a.tnr).toLowerCase().includes(cat)); });
        if (!ts.length && !cat && tableros.has(num)) ts = [tableros.get(num)];
        if (!ts.length) { msg.textContent = "Ningún tablero tiene la mesa " + num + (cat ? " en «" + m[1].trim() + "»" : "") + "."; return; }
        if (ts.length > 1) { msg.textContent = "La mesa " + num + " está en " + ts.map((t) => nombreDe(asignacion(t.dir).tnr)).join(" y ") + ": escribe también la categoría (por ejemplo «" + nombreDe(asignacion(ts[0].dir).tnr) + " " + num + "»)."; return; }
        const t = ts[0];
        msg.textContent = "";
        if (t.fila && t.fila.hidden) { const todos = document.querySelector("[data-filtro='todos']"); if (todos) todos.click(); }
        seleccionar(t);
        $("directo-detalle").scrollIntoView({ block: "nearest" });
        $("directo-detalle-titulo").focus();
    }

    // ------------------------------------------------------------ lo que tiene encima ahora

    // Al pasar el ratón por el número de un tablero (o llegar con Tab) se ve
    // lo que tiene encima en este momento: las piezas de verdad (t.fisico), no
    // la partida anotada, para ver de una mirada una pieza que falta o quedó
    // mal puesta. Con el tablero dado vuelta (las blancas del lado del
    // conector) se muestra desde las blancas, como la partida.
    let vista = null, vistaDe = null;
    function casillasVista(t) {
        const cas = t.fisico || t.casillas;
        if (!cas || cas.length !== 64) return null;
        const girado = t.juego && t.juego.partida.rotado() === true;
        return girado ? cas.slice().reverse() : cas;
    }
    function crearVista() {
        vista = document.createElement("div");
        vista.id = "directo-vista";
        vista.setAttribute("role", "tooltip");
        vista.className = "fixed z-50 w-52 p-2 rounded-xl shadow-lg bg-white dark:bg-brand-900 border border-brand-200 dark:border-brand-700 text-sm text-brand-800 dark:text-brand-100";
        vista.hidden = true;
        vista.innerHTML = "<p class='font-semibold mb-1'></p><div class='cine-tablero cine-tablero-mini'></div><p class='sr-only'></p>";
        document.body.append(vista);
    }
    function pintarVista() {
        const t = vistaDe;
        if (!vista || !t) return;
        const cas = casillasVista(t);
        const [titulo, tab, desc] = vista.children;
        titulo.textContent = "Tablero " + t.dir + (cas ? ", ahora" : ": todavía sin leer");
        tab.hidden = !cas;
        if (!cas) { desc.textContent = ""; tab.dataset.fen = ""; return; }
        const fen = DgtLector.colocacion(cas) + " w - - 0 1";
        desc.textContent = TableroFen.describir(fen);
        if (tab.dataset.fen !== fen) { tab.dataset.fen = fen; TableroFen.dibujar(tab, fen, null, { miniatura: true }); }
    }
    function mostrarVista(t, boton) {
        if (!vista) crearVista();
        if (vistaDe && vistaDe.boton && vistaDe.boton !== boton) vistaDe.boton.setAttribute("aria-expanded", "false");
        vistaDe = t;
        t.boton = boton;
        boton.setAttribute("aria-expanded", "true");
        vista.hidden = false;
        pintarVista();
        // Al lado del número; si no cabe abajo, arriba.
        const r = boton.getBoundingClientRect(), h = vista.offsetHeight, w = vista.offsetWidth;
        vista.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + "px";
        vista.style.top = (r.bottom + 6 + h <= window.innerHeight ? r.bottom + 6 : Math.max(8, r.top - h - 6)) + "px";
    }
    function ocultarVista() {
        if (vistaDe && vistaDe.boton) vistaDe.boton.setAttribute("aria-expanded", "false");
        vistaDe = null;
        if (vista) vista.hidden = true;
    }
    // Se mueve una pieza con la vista abierta (o con su mesa en el panel): se ve en el momento.
    function refrescarVista(t) {
        if (vistaDe === t) pintarVista();
        if (elegido === t.dir) pintarDetalle();
    }

    // ------------------------------------------------------------ la mesa del árbitro

    // A la izquierda la lista (con filtros por estado) y a la derecha la mesa
    // elegida en grande: sus jugadores con el reloj, el tablero, el aviso que
    // tenga explicado y las jugadas. Ver «La mesa del árbitro» en
    // docs/decisiones/juegos-y-torneos.md.
    let elegido = null;          // el número del tablero que está en el panel
    let filtro = "todos";
    let avisosDe = new Map();    // número → el aviso más urgente de ese tablero (de alertas())
    let accionesDe = new Map();  // número → el aviso que lleva botones (el reloj detenido)
    // El estado de cada tablero, con su nombre escrito: el color nunca va solo.
    const ESTADOS = {
        "sin-senal": { texto: "Sin señal", clase: "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200" },
        "revisar": { texto: "Revisar", clase: "bg-accent-100 text-brand-900 dark:bg-brand-800 dark:text-white" },
        "sin-mesa": { texto: "Sin mesa", clase: "bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-200" },
        "terminada": { texto: "Terminada", clase: "bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-200" },
        "esperando": { texto: "Esperando", clase: "bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-200" },
        "en-juego": { texto: "En juego", clase: "bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-200" }
    };
    function estadoDe(t) {
        const p = t.juego && t.juego.partida;
        if (t.fallas >= 3) return "sin-senal";
        if (avisosDe.has(t.dir)) return "revisar";
        if (!asignacion(t.dir)) return "sin-mesa";
        if (p && (p.resultado() !== "*" || p.cerrada())) return "terminada";
        // «En juego» solo cuando ya hay jugadas: con las piezas armadas y sin
        // jugar, la partida todavía no empezó.
        if (!p || p.rotado() === null || (!p.jugadas().length && !p.desde())) return "esperando";
        return "en-juego";
    }
    function chip(el, clave) {
        const e = ESTADOS[clave];
        el.className = "inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold " + e.clase;
        el.textContent = e.texto;
        el.dataset.estado = clave;
    }
    // «Revisar» junta lo que hay que ir a mirar: sin señal o con un aviso.
    const pasaFiltro = (clave) => filtro === "todos" || filtro === clave || (filtro === "revisar" && clave === "sin-senal");

    function pintarFiltros() {
        const cuentas = { todos: tableros.size };
        for (const t of tableros.values()) {
            const c = estadoDe(t);
            cuentas[c] = (cuentas[c] || 0) + 1;
            if (c === "sin-senal") cuentas.revisar = (cuentas.revisar || 0) + 1;
            if (t.fila) t.fila.hidden = !pasaFiltro(c);
        }
        for (const b of document.querySelectorAll("[data-filtro]")) {
            b.setAttribute("aria-pressed", b.dataset.filtro === filtro ? "true" : "false");
            b.querySelector("[data-cuenta]").textContent = String(cuentas[b.dataset.filtro] || 0);
        }
        const vacio = $("directo-tableros-vacio");
        if (vacio) {
            const visibles = [...tableros.values()].filter((t) => t.fila && !t.fila.hidden).length;
            vacio.hidden = visibles > 0;
            const boton = document.querySelector("[data-filtro='" + filtro + "']");
            vacio.textContent = !tableros.size ? "Todavía no hay tableros. Conecta un puerto arriba." : "Ningún tablero en «" + (boton ? boton.firstChild.textContent.trim() : filtro) + "».";
        }
    }

    // El estado en la fila; si cambió, también las cuentas de los filtros.
    function pintarEstadoDe(t) {
        if (!t.celdas) return;
        const c = estadoDe(t);
        if (t.celdas.estado.dataset.estado === c) return;
        chip(t.celdas.estado, c);
        pintarFiltros();
    }

    function seleccionar(t) {
        elegido = t ? t.dir : null;
        for (const x of tableros.values()) if (x.fila) {
            // Una raya a la izquierda (no el fondo: el fondo es de «¿Cuál es este tablero?»).
            const si = x.dir === elegido;
            const th = x.fila.querySelector("th");
            th.classList.toggle("border-l-4", si);
            th.classList.toggle("border-accent-500", si);
            if (x.boton) x.boton.setAttribute("aria-current", si ? "true" : "false");
        }
        pintarDetalle();
    }

    // ¿Lleva unos segundos sin coincidir? (Una pieza en la mano dura menos.)
    function trabadaYa(t) {
        const p = t && t.juego && t.juego.partida;
        const d = p && p.trabadaDesde();
        return d != null && !t.reyMostrado && Date.now() - d >= REHACER_MS;
    }
    function marcarCasillas(tab, casillas) {
        for (const c of casillas) { const sq = tab.querySelector("[data-square='" + c + "']"); if (sq) sq.classList.add("cine-sq-revisar"); }
    }

    function pintarDetalle() {
        if (!$("directo-detalle")) return;
        const t = elegido !== null ? tableros.get(elegido) : null;
        $("directo-detalle-cuerpo").hidden = !t;
        $("directo-detalle-vacio").hidden = !!t;
        if (!t) { pintarMemoria(null); pintarCambiar(null); }
        if (!t) { $("directo-detalle-titulo").textContent = "Ninguna mesa elegida"; $("directo-detalle-estado").textContent = ""; $("directo-detalle-estado").className = ""; $("directo-detalle-ronda").textContent = ""; return; }
        const a = asignacion(t.dir);
        const p = t.juego && t.juego.partida;
        $("directo-detalle-titulo").textContent = (a ? "Mesa " + a.mesa + " · " : "") + "Tablero " + t.dir;
        chip($("directo-detalle-estado"), estadoDe(t));
        const r = p && t.juego.tnr && t.juego.ronda ? API().ronda(t.juego.tnr, t.juego.ronda) : null;
        const m = r && a ? PareoDGT.partidas(r.pareo, { mesas: r.mesas }).find((x) => x.mesa === a.mesa) : null;
        $("directo-detalle-ronda").textContent = !a ? "Sin categoría ni mesa: elígelas en su fila para transmitirlo." :
            nombreDe(a.tnr) + (r ? ", ronda " + r.ronda : ", esperando la ronda");
        // Los jugadores con su reloj (el de cada lado, cuando ya se sabe de qué lado juegan las blancas).
        pintarRelojDetalle(t);
        $("directo-detalle-blancas").textContent = "♔ " + (m ? m.blancas.nombre : "Blancas");
        $("directo-detalle-negras").textContent = "♚ " + (m ? m.negras.nombre : "Negras");
        // Antes de empezar, o con algo que no cuadra, interesa lo que tiene
        // encima; con la partida andando, la partida con su última jugada.
        // Una pieza caída o mal puesta: a los pocos segundos (no hace falta
        // esperar el aviso de la sala) se ve lo que tiene encima junto a cómo
        // debería estar, con las casillas que no cuadran marcadas en los dos
        // y escritas. Al reacomodarlas, la partida sigue sola.
        const aviso = avisosDe.get(t.dir);
        const dif = trabadaYa(t) ? (p.diferencias() || []) : [];
        const fisica = !p || p.rotado() === null || dif.length > 0 || !!(aviso && /no coincide/.test(aviso.texto));
        const cas = fisica ? casillasVista(t) : null;
        const fen = fisica ? (cas ? DgtLector.colocacion(cas) + " w - - 0 1" : null) : p.fen();
        const tab = $("directo-detalle-tablero");
        $("directo-detalle-vista").textContent = !fen ? "Todavía sin leer el tablero." : fisica ? "Lo que tiene encima ahora" : "La partida";
        tab.hidden = !fen;
        const marcas = dif.map((x) => x.casilla);
        const firma = fen ? fen + "|" + (fisica ? "" : p.ultima() || "") + "|" + marcas.join(",") : "";
        if (fen && tab.dataset.firma !== firma) { tab.dataset.firma = firma; TableroFen.dibujar(tab, fen, fisica ? null : p.ultima(), { miniatura: true }); marcarCasillas(tab, marcas); }
        $("directo-detalle-posicion").textContent = fen ? TableroFen.describir(fen) : "";
        const comp = $("directo-detalle-comparar");
        comp.hidden = !dif.length;
        if (dif.length) {
            const tab2 = $("directo-detalle-tablero2"), fen2 = p.fen();
            const firma2 = fen2 + "|" + marcas.join(",");
            if (tab2.dataset.firma !== firma2) { tab2.dataset.firma = firma2; TableroFen.dibujar(tab2, fen2, null, { miniatura: true }); marcarCasillas(tab2, marcas); }
            $("directo-detalle-diferencias").textContent = "No cuadra" + (dif.length === 1 ? " una casilla: " : "n " + dif.length + " casillas: ") +
                dif.slice(0, 8).map((x) => x.casilla + " (encima: " + NOMBRE_PIEZA[x.tablero] + "; debería: " + NOMBRE_PIEZA[x.partida] + ")").join(", ") + (dif.length > 8 ? "…" : "") +
                ". " + (p.jugadaProbable && p.jugadaProbable() ? p.jugadaProbable().texto + " " : "") + "Acomoda las piezas como en la partida y sigue sola." +
                (p.jugadaProbable && p.jugadaProbable() && p.jugadaProbable().sancion ? " " + p.jugadaProbable().sancion : "");
        }
        const av = $("directo-detalle-aviso");
        av.hidden = !aviso;
        if (aviso) { av.className = "mt-3 rounded-lg px-3 py-2 text-sm " + CLASE_ALERTA[aviso.tipo]; av.textContent = PREFIJO[aviso.tipo] + aviso.texto.replace(/^Tablero \d+ \([^)]*\): /, ""); }
        // Los botones del reloj detenido, o «Volver a abrir» si ya se cerró.
        const acc = $("directo-detalle-acciones");
        const conBotones = accionesDe.get(t.dir) || (p && p.cerrada() ? { dir: t.dir, acciones: [{ accion: "reabrir", texto: "Volver a abrir la partida" }] } :
            p && t.fisico && p.resultado() === "*" && !p.aMano() && t.juego.memoriaVeces >= 2 && p.trabadaDesde() !== null && dif.length > 4 ?
                { dir: t.dir, acciones: [{ accion: "desde-aqui", texto: "Seguir desde la posición de ahora" }] } : null);
        const firmaAcc = conBotones ? t.dir + "|" + conBotones.acciones.map((x) => x.accion + x.texto).join("|") : "";
        if (acc.dataset.firma !== firmaAcc) { acc.dataset.firma = firmaAcc; acc.textContent = ""; if (conBotones) acc.append(botonesDe(conBotones)); }
        acc.hidden = !conBotones;
        const h = p ? p.jugadas() : [];
        const fin = (p && p.cerrada() ? " (terminó aquí: lo que se mueva después no cuenta)" : "") + (p && p.resultado() !== "*" ? " " + p.resultado().replace("1/2-1/2", "½-½") : "");
        $("directo-detalle-jugadas").textContent = (p && p.desde() ? "Faltan jugadas: se cuenta desde la posición que se leyó a media partida. " + (t.juego.tramos || []).map((x) => "Antes: " + x.jugadas.map((s, i) => (i % 2 ? "" : (i / 2 + 1) + ". ") + espanol(s)).join(" ") + ". ").join("") + "Ahora: " : "") + (h.length ? h.map((s, i) => (i % 2 ? "" : (i / 2 + 1) + ". ") + espanol(s)).join(" ") + fin : fin.trim() || "Todavía ninguna.");
        if (document.activeElement !== $("directo-detalle-nota")) $("directo-detalle-nota").value = notaDe(t);
        // A mano: solo con una partida que se pueda seguir.
        const am = $("directo-amano");
        am.hidden = !p;
        if (p) {
            $("directo-amano-si").checked = p.aMano();
            $("directo-amano-si").disabled = p.resultado() !== "*" || p.cerrada();
            $("directo-amano-campos").disabled = !p.aMano() || p.resultado() !== "*" || p.cerrada();
            if (am.dataset.dir !== String(t.dir)) { am.dataset.dir = String(t.dir); $("directo-amano-msg").textContent = ""; }
        }
        pintarCorregir(t);
        pintarLinea(t);
        pintarMemoria(t);
        pintarCambiar(t);
        pintarComentarios(t);
        $("directo-comentar").hidden = !p;
    }

    // La línea de tiempo de la mesa elegida: solo si está abierta (y si cambió).
    // En 24 horas («19:03:12»): en una línea de tiempo se lee y se compara mejor que «7:03:12 p. m.».
    const horaDe = (ms) => (window.HoraCR ? HoraCR.hora(new Date(ms), { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }) : new Date(ms).toLocaleTimeString("es-CR", { timeZone: "America/Costa_Rica", hour12: false }));
    function pintarLinea(t) {
        const det = $("directo-linea"), ol = $("directo-linea-lista");
        const p = t && t.juego && t.juego.partida;
        det.hidden = !p;
        if (!p || !det.open) return;
        const filas = p.linea().map((x) => [x.hora != null ? horaDe(x.hora) : "--:--:--", numeroDe(x.n) + espanol(x.san),
            x.penso != null ? "pensó " + reloj(x.penso) : "", x.reloj != null ? "le quedan " + reloj(x.reloj) : "",
            x.origen === "m" ? "a mano" : x.origen === "r" ? "rehecha (el tablero no la vio)" : x.origen === "c" ? "corregida a mano" : ""].filter(Boolean).join(" · "));
        const pa = p.parado();
        if (pa) filas.push(horaDe(pa.desde) + " · el reloj se detuvo");
        if (p.cerrada()) filas.push("Terminó en la jugada " + (p.jugadas().length ? numeroDe(p.jugadas().length).trim() : "inicial"));
        const firma = t.dir + "|" + filas.join("\n");
        if (ol.dataset.firma === firma) return;
        ol.dataset.firma = firma;
        ol.textContent = "";
        for (const f of filas.length ? filas : ["Todavía ninguna jugada."]) { const li = document.createElement("li"); li.textContent = f; ol.append(li); }
    }

    // Las partidas que quedaron en la memoria del tablero elegido (0x86).
    // Antes, en el mismo turno del puerto, se leen los cambios pendientes: si
    // no, lo último que se movió no llegaría a la partida en vivo.
    function pintarMemoria(t) {
        const det = $("directo-memoria");
        det.hidden = !t;
        if (!t || (memoriaLeida && memoriaLeida.dir !== t.dir)) {
            memoriaLeida = null;
            $("directo-memoria-lista").textContent = "";
            $("directo-memoria-msg").textContent = "";
            $("directo-memoria-bajar").hidden = true;
        }
    }
    async function leerMemoria() {
        const t = elegido !== null ? tableros.get(elegido) : null;
        if (!t || !t.puerto) return;
        const boton = $("directo-memoria-leer"), msg = $("directo-memoria-msg"), lista = $("directo-memoria-lista");
        boton.disabled = true;
        msg.textContent = "Leyendo la memoria del tablero " + t.dir + "… (una memoria llena tarda unos segundos)";
        const p = t.puerto;
        const r = await enTurno(p, async () => { if (t.juego) await leerUno(p, t, 1); const m = await p.cadena.memoria(t.dir); if (!m.error) await leerPosicion(p, t); return m; }).catch((e) => ({ error: String(e && e.message || e) }));
        boton.disabled = false;
        if (elegido !== t.dir) return;
        lista.textContent = "";
        if (r.error) { msg.textContent = "El tablero " + t.dir + " no mandó su memoria (" + r.error + "). Prueba otra vez."; $("directo-memoria-bajar").hidden = true; return; }
        const partidas = DgtLector.partidasPorCaminos(Chess, r.eventos);
        memoriaLeida = { dir: t.dir, partidas };
        if (t.juego) t.juego.memoriaVeces = 2;   // ya se miró: si no sirve, el panel ofrece seguir desde la posición
        const puesta = !!(t.juego && (t.juego.partida.trabadaDesde() !== null || (t.juego.partida.desde() && !t.juego.partida.jugadas().length)) && ponerDeMemoria(t, partidas));
        msg.textContent = partidas.length
            ? "En la memoria hay " + partidas.length + " partida" + (partidas.length === 1 ? "" : "s") + ", de la más vieja a la más nueva." + (puesta ? " La última ya se está transmitiendo." : "")
            : "En la memoria no hay ninguna partida (solo se armaron las piezas, o se borró al poner una marca de comienzo).";
        for (const x of partidas) {
            const li = document.createElement("li");
            const ini = x.jugadas.slice(0, 6).map((s, i) => (i % 2 ? "" : (i / 2 + 1) + ". ") + espanol(s)).join(" ");
            li.textContent = x.jugadas.length + " jugada" + (x.jugadas.length === 1 ? "" : "s") + (x.resultado !== "*" ? ", " + x.resultado : "") + ": " + ini + (x.jugadas.length > 6 ? " …" : "") +
                (x.rehechas ? " (" + x.rehechas + " rehecha" + (x.rehechas === 1 ? "" : "s") + ": el tablero no las vio" + (x.dudoso ? "; el orden puede no ser ese, revísalo con la planilla" : "") + ")" : "");
            if (t.juego && t.juego.tnr && t.juego.ronda && !t.juego.partida.aMano() && x.jugadas.join(" ") !== t.juego.partida.jugadas().join(" ")) {
                const b = document.createElement("button");
                b.type = "button";
                b.className = "ml-2 underline font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
                b.textContent = "Usar en esta mesa";
                b.addEventListener("click", () => usarDeMemoria(t, x, b));
                li.append(b);
            }
            lista.append(li);
        }
        $("directo-memoria-bajar").hidden = !partidas.length;
        API() && API().anotar("Tablero " + t.dir + " (" + dondeEsta(t) + "): se leyó su memoria, con " + partidas.length + " partida" + (partidas.length === 1 ? "" : "s") + ".");
    }
    async function usarDeMemoria(t, x, boton) {
        const j = t.juego, antes = j.partida.jugadas(), base = j.partida.desde();
        const ok = await Avisos.confirmar("La partida de " + dondeEsta(t) + ", ronda " + j.ronda + ", pasa a tener estas " + x.jugadas.length + " jugadas" + (antes.length ? " en vez de las " + antes.length + " que tiene" : "") + ". El resultado no cambia." +
            (base && antes.length > 1 ? " En Lichess, borra antes esa partida de la ronda: empezaba desde otra posición." : ""), { titulo: "¿Usar la partida de la memoria?", aceptar: "Usar esta partida" });
        if (!ok || t.juego !== j || !j.partida.ponerDeMemoria(x, true)) return;
        if (j.comentarios) j.comentarios = null;
        API() && API().anotar("Tablero " + t.dir + " (" + dondeEsta(t) + "): se puso la partida de su memoria, con " + x.jugadas.length + " jugadas." + (antes.length ? " Las que tenía: " + antes.map(espanol).join(" ") + "." : ""));
        boton.remove();
        $("directo-memoria-msg").textContent = "Listo: la partida ya tiene esas " + x.jugadas.length + " jugadas.";
        anotarJuego(t);
        pintarFila(t);
        pintarAlertas();
        empujar();
    }
    function bajarMemoria() {
        if (!memoriaLeida || !memoriaLeida.partidas.length || !API()) return;
        const fecha = window.HoraCR ? HoraCR.hoy() : new Date().toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" });
        const texto = memoriaLeida.partidas.map((x, i) => [
            '[Event "Memoria del tablero ' + memoriaLeida.dir + '"]', '[Site "?"]', '[Date "????.??.??"]', '[Round "' + (i + 1) + '"]',
            '[White "?"]', '[Black "?"]', '[Result "' + x.resultado + '"]', '[Annotator "Ajedrez Integral: leída de la memoria el ' + fecha + '"]', "",
            DgtLector.textoPgn(x.jugadas, x.tiempos, x.resultado, x.comentarios), ""].join("\n")).join("\n");
        API().bajar("memoria-tablero-" + memoriaLeida.dir + "-" + fecha + ".pgn", texto);
    }

    // Pasar la partida a otro tablero (uno que se dañó a media partida): la
    // partida guardada de la ronda pasa al otro con la mesa, y sigue desde lo
    // que el otro tiene encima (si no coincide, avisa como siempre). Solo a
    // un tablero cuya partida de ahora no tenga jugadas: no se pisa otra.
    function libreParaRecibir(x, t) { return x !== t && !(x.juego && x.juego.partida.jugadas().length); }
    function pintarCambiar(t) {
        const det = $("directo-cambiar");
        const a = t && asignacion(t.dir);
        det.hidden = !(t && a && t.juego && t.juego.tnr === a.tnr);
        if (det.hidden) return;
        const sel = $("directo-cambiar-a");
        const opciones = [...tableros.values()].filter((x) => libreParaRecibir(x, t)).sort(porMesa);
        const firma = t.dir + "|" + opciones.map((x) => x.dir + ":" + dondeEsta(x)).join(",");
        if (sel.dataset.firma !== firma) {
            const antes = sel.value;
            sel.dataset.firma = firma;
            sel.textContent = "";
            for (const x of opciones) {
                const o = document.createElement("option");
                o.value = String(x.dir);
                o.textContent = "Tablero " + x.dir + " (" + dondeEsta(x) + (asignacion(x.dir) ? ": deja esa mesa" : "") + ")";
                sel.append(o);
            }
            if (opciones.some((x) => String(x.dir) === antes)) sel.value = antes;
        }
        $("directo-cambiar-pasar").disabled = !opciones.length;
        // Sin tableros libres se dice; el «Listo» de un paso recién hecho se deja.
        const msg = $("directo-cambiar-msg"), NO_HAY = "No hay otro tablero conectado sin partida: conecta uno de repuesto en la cadena.";
        if (!opciones.length && !/^Listo/.test(msg.textContent)) msg.textContent = NO_HAY;
        else if (opciones.length && msg.textContent === NO_HAY) msg.textContent = "";
    }
    function pasarPartida() {
        const t = elegido !== null ? tableros.get(elegido) : null;
        const b = tableros.get(Number($("directo-cambiar-a").value));
        const a = t && asignacion(t.dir);
        if (!t || !b || !a || !t.juego || !libreParaRecibir(b, t)) return;
        const { tnr, ronda } = t.juego;
        anotarJuego(t);
        const k = clave(tnr, ronda);
        if (estado.juegos[k] && estado.juegos[k][t.dir]) { estado.juegos[k][b.dir] = estado.juegos[k][t.dir]; delete estado.juegos[k][t.dir]; }
        const n = t.juego.partida.jugadas().length;
        asignar(t.dir, "", 0);
        asignar(b.dir, tnr, a.mesa);
        nuevoJuego(b, tnr, ronda);
        nuevoJuego(t, null, 0);
        t.rehechas = null;
        despuesDeAsignar();
        API() && API().anotar(nombreDe(tnr) + ", mesa " + a.mesa + ": la partida (" + n + " jugada" + (n === 1 ? "" : "s") + ") pasó del tablero " + t.dir + " al " + b.dir + ".");
        // Para el acta de incidentes (js/pareo-dgt-acta.js).
        document.dispatchEvent(new CustomEvent("pareo-dgt:incidente", { detail: { tipo: "repuesto", texto: "Se cambió el tablero: la partida (" + n + " jugada" + (n === 1 ? "" : "s") + ") pasó del tablero " + t.dir + " al " + b.dir + ".", donde: nombreDe(tnr) + ", mesa " + a.mesa } }));
        seleccionar(b);
        const msg = $("directo-cambiar-msg");
        msg.textContent = "Listo: la partida de la mesa " + a.mesa + " sigue en el tablero " + b.dir + "." +
            (b.juego.partida.trabadaDesde() !== null ? " Todavía no tiene la misma posición: acomoda las piezas (avisa «no coincide» hasta que coincida)." : "");
        if (b.boton) b.boton.focus();
    }

    // Sin internet: lo jugado se sigue leyendo y guardando (estado.juegos, en
    // localStorage) y Lichess lo recibe entero al volver (cada envío es la
    // ronda completa). Lo que hay que hacer es decirlo, y ofrecer el PGN.
    const esDeRed = (err) => !navigator.onLine || /failed to fetch|networkerror|network request failed|load failed|err_internet/i.test(String(err && (err.message || err)));
    function perderRed() {
        if (sinRedDesde) return;
        sinRedDesde = Date.now();
        anotarIncidentes([{ clave: "sin-red-" + sinRedDesde, texto: "Sin internet desde las " + horaDe(sinRedDesde) + "." }]);
        API() && API().anotar("Sin internet desde las " + horaDe(sinRedDesde) + ": las jugadas quedan guardadas en esta computadora y van a Lichess al volver.", { error: true });
        pintarSinRed();
    }
    function volverRed() {
        if (!sinRedDesde) return;
        const desde = sinRedDesde;
        sinRedDesde = null;
        API() && API().anotar("Volvió internet: lo jugado desde las " + horaDe(desde) + " ya está en Lichess.");
        pintarSinRed();
    }
    function pintarSinRed() {
        $("directo-sin-red").hidden = !sinRedDesde;
        if (sinRedDesde) $("directo-sin-red-texto").textContent = "Sin internet desde las " + horaDe(sinRedDesde) + " (hace " + Math.max(1, Math.round((Date.now() - sinRedDesde) / 60000)) + " min).";
    }
    // Las rondas en juego: la de ahora de cada categoría con tableros.
    function bajarRespaldo() {
        if (!API()) return;
        const partes = [];
        for (const c of API().torneos()) {
            const r = API().ronda(c.tnr);
            if (r && estado.juegos[clave(c.tnr, r.ronda)]) partes.push(pgnDe(clave(c.tnr, r.ronda), r));
        }
        const hora = horaDe(Date.now()).replace(/:/g, "").slice(0, 4);
        if (partes.length) API().bajar("respaldo-transmision-" + (window.HoraCR ? HoraCR.hoy() : "") + "-" + hora + ".pgn", partes.join("\n\n"));
    }

    // A mano: el tablero no cuenta y las jugadas se escriben.
    function tableroElegido() { const t = elegido !== null ? tableros.get(elegido) : null; return t && t.juego ? t : null; }
    function trasCambio(t) { anotarJuego(t); pintarFila(t); pintarAlertas(); pintarDetalle(); empujar(); }
    function cambiarAMano() {
        const t = tableroElegido();
        if (!t) return;
        const si = $("directo-amano-si").checked;
        t.juego.partida.ponerAMano(si);
        API() && API().anotar("Tablero " + t.dir + " (" + dondeEsta(t) + "): " + (si ? "se anota a mano; el tablero no cuenta." : "vuelve a contar el tablero."));
        $("directo-amano-msg").textContent = si ? "Listo: escribe cada jugada y toca «Anotar»." : "El tablero vuelve a contar." + (t.juego.partida.trabadaDesde() !== null ? " Todavía no coincide con la partida: acomoda las piezas." : "");
        trasCambio(t);
        if (si) $("directo-amano-jugada").focus();
    }
    function anotarAMano(ev) {
        ev.preventDefault();
        const t = tableroElegido();
        if (!t) return;
        const campo = $("directo-amano-jugada");
        const texto = campo.value.trim();
        if (!texto) { campo.focus(); return; }
        const san = t.juego.partida.jugarAMano(texto);
        const n = t.juego.partida.jugadas().length;
        $("directo-amano-msg").textContent = san ? "Anotada: " + numeroDe(n) + espanol(san) + "." : "«" + texto + "» no es una jugada legal en esta posición.";
        if (san) { campo.value = ""; trasCambio(t); }
        campo.focus();
    }
    function quitarAMano() {
        const t = tableroElegido();
        if (!t) return;
        const n = t.juego.partida.jugadas().length;
        const san = t.juego.partida.quitarUltima();
        $("directo-amano-msg").textContent = san ? "Se quitó " + numeroDe(n) + espanol(san) + "." : "No hay jugadas para quitar.";
        if (san) trasCambio(t);
    }
    // Corregir una jugada mal leída (ver crearPartida, p.corregir): la lista de jugadas de la mesa elegida, la buena, el
    // motivo y quién. Queda en la bitácora y en el acta (el evento «pareo-dgt:incidente», tipo «correccion»), y la ronda
    // se vuelve a empujar entera a Lichess.
    const CLAVE_QUIEN = "pareo-dgt-corrige";
    function pintarCorregir(t) {
        const det = $("directo-corregir");
        const p = t && t.juego && t.juego.partida;
        const h = p ? p.jugadas() : [];
        det.hidden = !p || !h.length;
        if (det.hidden) return;
        if (det.dataset.dir !== String(t.dir)) { det.dataset.dir = String(t.dir); $("directo-corregir-msg").textContent = ""; }
        const sel = $("directo-corregir-n");
        const firma = t.dir + "|" + h.join(" ");
        if (sel.dataset.firma === firma) return;
        const antes = sel.dataset.firma && sel.dataset.firma.split("|")[0] === String(t.dir) ? sel.value : "";
        sel.dataset.firma = firma;
        sel.textContent = "";
        h.forEach((san, i) => { const o = document.createElement("option"); o.value = String(i); o.textContent = numeroDe(i + 1) + espanol(san); sel.append(o); });
        sel.value = antes && Number(antes) < h.length ? antes : String(h.length - 1);
    }
    function corregirJugada(ev) {
        ev.preventDefault();
        const t = tableroElegido(), msg = $("directo-corregir-msg");
        if (!t) return;
        const p = t.juego.partida;
        const n = Number($("directo-corregir-n").value);
        const texto = $("directo-corregir-jugada").value.trim();
        const motivo = $("directo-corregir-motivo").value.trim().slice(0, 200);
        const quien = $("directo-corregir-quien").value.trim().slice(0, 80);
        if (!texto) { msg.textContent = "Escribe la jugada buena."; $("directo-corregir-jugada").focus(); return; }
        if (!motivo) { msg.textContent = "Escribe por qué se corrige: queda en el acta."; $("directo-corregir-motivo").focus(); return; }
        const r = p.corregir(n, texto);
        if (!r) { msg.textContent = "«" + texto + "» no es una jugada legal en ese momento de la partida (o es la misma que ya estaba). No se cambió nada."; $("directo-corregir-jugada").focus(); return; }
        const num = numeroDe(n + 1);
        const texto2 = "la jugada " + num + espanol(r.anterior) + " se corrigió a " + num + espanol(r.san) + " (" + motivo + ")" + (quien ? ", por " + quien : "") + ". " +
            (r.quitadas ? (r.siguen ? "Siguieron " + r.siguen + " jugada" + (r.siguen === 1 ? "" : "s") + " y se quit" + (r.quitadas === 1 ? "ó 1 que ya no era legal" : "aron " + r.quitadas + " que ya no eran legales") : "Se quit" + (r.quitadas === 1 ? "ó la jugada que seguía: ya no era legal" : "aron las " + r.quitadas + " que seguían: ya no eran legales")) + "." :
                r.siguen ? "Las " + r.siguen + " jugada" + (r.siguen === 1 ? "" : "s") + " que seguían quedaron igual." : "Era la última jugada.");
        API() && API().anotar("Tablero " + t.dir + " (" + dondeEsta(t) + "): " + texto2);
        const a = asignacion(t.dir);
        document.dispatchEvent(new CustomEvent("pareo-dgt:incidente", { detail: { tipo: "correccion", texto: "Tablero " + t.dir + ": " + texto2, donde: a ? nombreDe(a.tnr) + ", mesa " + a.mesa : "" } }));
        msg.textContent = "Listo: " + texto2 + (r.quitadas ? " Anota a mano las que faltan o acomoda el tablero." : "") + " La ronda se vuelve a mandar a Lichess.";
        $("directo-corregir-jugada").value = "";
        $("directo-corregir-motivo").value = "";
        try { localStorage.setItem(CLAVE_QUIEN, quien); } catch (_) { /* nada */ }
        trasCambio(t);
    }

    // Un comentario para la última jugada de la mesa elegida: va a Lichess
    // pegado a esa jugada (y, con retraso, sale cuando sale la jugada) y a la sala.
    function comentar(ev) {
        ev.preventDefault();
        const t = tableroElegido(), msg = $("directo-comentario-msg");
        const p = t && t.juego && t.juego.partida;
        const texto = DgtLector.limpiarComentario($("directo-comentario").value);
        if (!p || !t.juego.ronda) { msg.textContent = "Elige una mesa con su ronda para comentar."; return; }
        const n = p.jugadas().length;
        if (!n) { msg.textContent = "Todavía no hay jugadas: el comentario va pegado a una jugada."; return; }
        if (!texto) { msg.textContent = "Escribe el comentario."; return; }
        t.juego.comentarios = Object.assign({}, t.juego.comentarios || {}, { [n - 1]: texto });
        $("directo-comentario").value = "";
        msg.textContent = "Comentario puesto en " + numeroDe(n).trim() + " " + espanol(p.jugadas()[n - 1]) + ". Va a Lichess con la próxima subida.";
        trasCambio(t);
        pintarSalaPronto();
    }
    function quitarComentario(i) {
        const t = tableroElegido();
        if (!t || !t.juego || !t.juego.comentarios) return;
        const cs = Object.assign({}, t.juego.comentarios);
        delete cs[i];
        t.juego.comentarios = Object.keys(cs).length ? cs : null;
        $("directo-comentario-msg").textContent = "Comentario quitado.";
        trasCambio(t);
        pintarSalaPronto();
    }
    function pintarComentarios(t) {
        const ul = $("directo-comentarios");
        if (!ul) return;
        const cs = (t && t.juego && t.juego.comentarios) || {};
        const js = t && t.juego ? t.juego.partida.jugadas() : [];
        const items = Object.keys(cs).map(Number).sort((a, b) => a - b);
        const firma = (t ? t.dir : "") + "|" + JSON.stringify(cs);
        if (ul.dataset.firma === firma) return;
        ul.dataset.firma = firma;
        ul.textContent = "";
        for (const i of items) {
            const li = document.createElement("li");
            li.className = "flex items-start justify-between gap-2";
            const sp = document.createElement("span");
            sp.textContent = numeroDe(i + 1).trim() + " " + espanol(js[i] || "") + ": " + cs[i];
            const b = document.createElement("button");
            b.type = "button";
            b.className = "shrink-0 text-xs underline text-brand-700 dark:text-brand-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
            b.textContent = "Quitar";
            b.setAttribute("aria-label", "Quitar el comentario de " + numeroDe(i + 1).trim() + " " + espanol(js[i] || ""));
            b.addEventListener("click", () => quitarComentario(i));
            li.append(sp, b);
            ul.append(li);
        }
    }

    function guardarNota() {
        const t = elegido !== null ? tableros.get(elegido) : null;
        if (!t) return;
        const v = $("directo-detalle-nota").value.trim().slice(0, 40);
        if (v) estado.notas[t.dir] = v; else delete estado.notas[t.dir];
        guardar();
        pintarAlertas();
        pintarSalaPronto();
    }

    // ------------------------------------------------------------ ¿cuál es este tablero?

    // Un rey en la casilla elegida (e4 por omisión) dice qué tablero es, sin
    // tocar la computadora: el árbitro lo pone en la mesa y en la pantalla
    // destella el número, la categoría y la mesa, con sonido, y su fila se
    // marca. Una vez por cada vez que se pone. Si en la PARTIDA hay un rey en
    // esa casilla (un final), no es un aviso: es una jugada.
    function piezaEnFen(fen, j) {
        const fila = String(fen).split(" ")[0].split("/")[Math.floor(j / 8)] || "";
        let col = 0;
        for (const ch of fila) {
            if (/\d/.test(ch)) { col += Number(ch); continue; }
            if (col === j % 8) return ch;
            col += 1;
        }
        return ".";
    }
    const casillaDelRey = () => (8 - Number(estado.casillaRey[1])) * 8 + (estado.casillaRey.charCodeAt(0) - 97);

    // El resultado con los reyes en el centro, como en las transmisiones con
    // tableros electrónicos (lo enseña el congresillo del Metropolitano 2026):
    // los dos en casillas blancas (e4 y d5) ganan blancas; los dos en negras
    // (d4 y e5), negras; uno en cada color, tablas. Se lee del tablero de
    // verdad (t.fisico): esa posición no es legal (los reyes quedan juntos),
    // así que la partida no la puede tener. Girado el tablero, e4 y d5 se
    // cambian entre sí y d4 y e5 también: el color de las casillas no cambia.
    const CENTRO_BLANCAS = [27, 36], CENTRO_NEGRAS = [28, 35];   // d5, e4 · e5, d4
    const REYES_MS = 3000;   // quietos este rato, para no tomar uno que va pasando
    function reyesAlCentro(cas) {
        if (!cas || cas.length !== 64) return null;
        const reyes = [];
        for (let i = 0; i < 64; i++) if ("Kk".includes(DgtLector.LETRA[cas[i]] || ".")) reyes.push(i);
        if (reyes.length !== 2 || !reyes.every((i) => CENTRO_BLANCAS.includes(i) || CENTRO_NEGRAS.includes(i))) return null;
        const blancas = reyes.filter((i) => CENTRO_BLANCAS.includes(i)).length;
        return blancas === 2 ? "1-0" : blancas === 0 ? "0-1" : "1/2-1/2";
    }
    function resultadoPorReyes(t) {
        const res = reyesAlCentro(t.fisico);
        if (!res) { t.reyes = null; return; }
        if (!t.reyes || t.reyes.res !== res) { t.reyes = { res, desde: Date.now(), hecho: false }; return; }
        if (t.reyes.hecho || Date.now() - t.reyes.desde < REYES_MS) return;
        t.reyes.hecho = true;
        const j = t.juego, p = j && j.partida;
        // Solo al terminar una partida que tiene jugadas, y si el árbitro todavía
        // no anotó el suyo en chess-results (ese manda; si no cuadra, se avisa).
        if (!p || !p.jugadas().length || p.aMano() || j.oficial || j.puesto === res) return;
        // Lo que se movió con el reloj ya parado (al llevar los reyes al centro) no es de la partida.
        const pa = p.parado();
        if (pa) p.terminarEn(pa.jugadas);
        j.puesto = res;
        p.ponerResultado(res);
        API() && API().anotar("Tablero " + t.dir + " (" + dondeEsta(t) + "): reyes en el centro, " + textoRes(res) + ".");
        despues(t);
        anotarJuego(t);
        pintarFila(t);
        pintarAlertas();
        empujar();
    }
    // ¿Hay un rey puesto para avisar (no uno que llegó jugando)?
    function reyPuesto(t) {
        // El tablero de verdad (t.fisico): el de la partida empieza de cero
        // cuando el tablero cambia de categoría o de mesa.
        const p = t.juego && t.juego.partida;
        // Anotando a mano, el tablero no cuenta: sus piezas se quedan donde
        // estaban y la partida sigue en la pantalla. El rey que se anotó a
        // mano lejos de esa casilla dejaba en el tablero un rey «que no está
        // en la partida»: salía el panel, se llevaba el foco a mitad de anotar
        // y el Enter de la jugada siguiente iba a dar al panel.
        if (p && p.aMano()) return false;
        const cas = t.fisico || (p ? p.casillas() : null);
        if (!cas || cas.length !== 64) return false;
        // Los dos reyes en el centro son un resultado (resultadoPorReyes), no «¿cuál es este tablero?».
        if (reyesAlCentro(cas)) return false;
        const i = casillaDelRey();
        const hayRey = "Kk".includes(DgtLector.LETRA[cas[i]] || ".");
        const enLaPartida = !!p && "Kk".includes(piezaEnFen(p.fen(), p.rotado() ? 63 - i : i));
        return hayRey && !enLaPartida;
    }
    function reyEnLaCasilla(t, eventos) {
        const i = casillaDelRey();
        // Levantado y vuelto a poner entre dos lecturas: cuenta como otra vez.
        if ((eventos || []).some((e) => e.tipo === "pieza" && e.casilla === i && !e.pieza)) t.reyMostrado = false;
        if (!reyPuesto(t)) { t.reyMostrado = false; return; }
        if (t.reyMostrado) return;
        t.reyMostrado = true;
        if (recorrido) anotarEnRecorrido(t);
        else mostrarTablero(t);
    }
    // El panel del rey: qué tablero es y, ahí mismo, su categoría y su mesa.
    // Para armar la sala recorriéndola: la categoría queda elegida de un
    // tablero al otro y la mesa sugerida es la siguiente libre.
    let tableroDelPanel = null;
    function mesaLibre(tnr, dir) {
        const usadas = new Set(Object.entries(estado.asignadas).filter(([d, a]) => Number(d) !== dir && a.tnr === tnr).map(([, a]) => a.mesa));
        let m = 1;
        while (usadas.has(m)) m += 1;
        return m;
    }
    function sugerirMesa() {
        const t = tableroDelPanel, tnr = $("directo-rey-cat").value;
        if (!t) return;
        const a = asignacion(t.dir);
        $("directo-rey-mesa").value = !tnr ? "" : a && a.tnr === tnr ? String(a.mesa) : String(mesaLibre(tnr, t.dir));
    }
    function mostrarTablero(t) {
        tableroDelPanel = t;
        const a = asignacion(t.dir);
        const panel = $("directo-rey-panel");
        $("directo-rey-titulo").textContent = "Tablero " + t.dir;
        $("directo-rey-ahora").textContent = a ? "Ahora: " + nombreDe(a.tnr) + ", mesa " + a.mesa + "." : "Todavía sin categoría ni mesa.";
        $("directo-rey-listo").textContent = "";
        const sel = $("directo-rey-cat");
        sel.textContent = "";
        opcionesCategoria(sel);
        const lista = API() ? API().torneos() : [];
        sel.value = a ? a.tnr : lista.some((c) => c.tnr === estado.ultimaCategoria) ? estado.ultimaCategoria : lista.length === 1 ? lista[0].tnr : "";
        sugerirMesa();
        clearTimeout(mostrarTablero.t);
        panel.hidden = false;
        panel.classList.remove("dgt-destello");
        void panel.offsetWidth;   // para que el destello vuelva a empezar
        panel.classList.add("dgt-destello");
        marcarFila(t);
        sel.focus();
        sonar();
        setTimeout(sonar, 300);
    }
    function cerrarPanel() {
        clearTimeout(mostrarTablero.t);
        $("directo-rey-panel").hidden = true;
        tableroDelPanel = null;
    }
    function guardarPanel(ev) {
        ev.preventDefault();
        const t = tableroDelPanel;
        if (!t) return;
        const tnr = $("directo-rey-cat").value;
        const mesa = Math.floor(Number($("directo-rey-mesa").value));
        if (tnr && !(mesa >= 1)) { $("directo-rey-listo").textContent = "Falta la mesa."; $("directo-rey-mesa").focus(); return; }
        asignar(t.dir, tnr, tnr ? mesa : 0);
        despuesDeAsignar();
        $("directo-rey-ahora").textContent = tnr ? "Ahora: " + nombreDe(tnr) + ", mesa " + mesa + "." : "Sin categoría ni mesa: no se transmite.";
        $("directo-rey-listo").textContent = "Guardado. Pon el rey en el siguiente tablero.";
        mostrarTablero.t = setTimeout(cerrarPanel, 2500);
    }

    // ------------------------------------------------------------ recorrer la sala

    // Para 50 tableros sin leer ningún número: el árbitro elige el torneo y la
    // mesa donde empieza, y camina la sala poniendo un rey en e4 en cada
    // tablero, en orden de mesa. Cada rey asigna ese tablero a la mesa que toca
    // y la pantalla dice en grande cuál sigue. Ver «Recorrer la sala» en
    // docs/decisiones/juegos-y-torneos.md.
    let recorrido = null;   // { tnr, mesa, hechos: [{ dir, mesa, antes, desplazado }] }
    const sinMesa = () => [...tableros.keys()].filter((d) => !asignacion(d)).length;
    const plural = (n, uno, varios) => n + " " + (n === 1 ? uno : varios);
    function destellar(el) {
        el.classList.remove("dgt-destello");
        void el.offsetWidth;   // para que el destello vuelva a empezar
        el.classList.add("dgt-destello");
    }
    function pintarRecorrido(ultimo) {
        if (!recorrido) return;
        const r = recorrido;
        $("directo-recorrer-titulo").textContent = "Recorriendo la sala: " + nombreDe(r.tnr);
        if (ultimo !== undefined) $("directo-recorrer-ultimo").textContent = ultimo;
        $("directo-recorrer-siguiente").textContent = "Mesa " + r.mesa;
        const faltan = sinMesa();
        $("directo-recorrer-cuenta").textContent = "Van " + plural(r.hechos.length, "tablero", "tableros") + ". " +
            (faltan ? (faltan === 1 ? "Falta 1 tablero conectado" : "Faltan " + faltan + " tableros conectados") + " sin mesa." : "Todos los tableros conectados tienen mesa.");
        $("directo-recorrer-deshacer").disabled = !r.hechos.length;
    }
    function empezarRecorrido(ev) {
        ev.preventDefault();
        $("directo-recorrer-error").textContent = "";
        $("directo-recorrer-texto").textContent = "";
        const tnr = $("directo-recorrer-cat").value;
        const mesa = Math.floor(Number($("directo-recorrer-mesa").value));
        if (!tnr) { $("directo-recorrer-error").textContent = "Primero agrega el torneo en el paso 1."; return; }
        if (!(mesa >= 1)) { $("directo-recorrer-error").textContent = "Escribe la mesa donde empiezas."; $("directo-recorrer-mesa").focus(); return; }
        if (!tableros.size) { $("directo-recorrer-error").textContent = "Todavía no hay tableros: conecta un puerto arriba."; return; }
        cerrarPanel();
        // Un rey que ya estaba puesto antes de empezar no cuenta: hay que ponerlo.
        for (const t of tableros.values()) t.reyMostrado = reyPuesto(t);
        recorrido = { tnr, mesa, hechos: [] };
        estado.ultimaCategoria = tnr;
        guardar();
        const panel = $("directo-recorrer-panel");
        panel.hidden = false;
        pintarRecorrido("Empieza en la mesa " + mesa + ".");
        destellar(panel);
        $("directo-recorrer-terminar").focus();
    }
    function anotarEnRecorrido(t) {
        const r = recorrido;
        const panel = $("directo-recorrer-panel");
        const ya = r.hechos.find((h) => h.dir === t.dir);
        if (ya) {
            pintarRecorrido("Ese tablero (" + t.dir + ") ya quedó en la mesa " + ya.mesa + ". Para cambiarlo, «Deshacer el último».");
            sonar();
            return;
        }
        const antes = asignacion(t.dir);
        const otro = Object.keys(estado.asignadas).map(Number).find((d) => d !== t.dir && estado.asignadas[d].tnr === r.tnr && estado.asignadas[d].mesa === r.mesa);
        const desplazado = otro !== undefined ? { dir: otro, a: Object.assign({}, estado.asignadas[otro]) } : null;
        r.hechos.push({ dir: t.dir, mesa: r.mesa, antes: antes ? Object.assign({}, antes) : null, desplazado });
        asignar(t.dir, r.tnr, r.mesa);
        despuesDeAsignar();
        let texto = "✓ Tablero " + t.dir + " quedó en la mesa " + r.mesa + ".";
        if (antes && !(antes.tnr === r.tnr && antes.mesa === r.mesa)) texto += " Antes estaba en " + nombreDe(antes.tnr) + ", mesa " + antes.mesa + ".";
        if (desplazado) texto += " El tablero " + desplazado.dir + ", que tenía esa mesa, quedó sin mesa.";
        r.mesa += 1;
        pintarRecorrido(texto);
        destellar(panel);
        sonar();
        setTimeout(sonar, 300);
    }
    function deshacerRecorrido() {
        const r = recorrido;
        const h = r && r.hechos.pop();
        if (!h) return;
        if (h.antes) asignar(h.dir, h.antes.tnr, h.antes.mesa);
        else asignar(h.dir, "", 0);
        if (h.desplazado) asignar(h.desplazado.dir, h.desplazado.a.tnr, h.desplazado.a.mesa);
        estado.ultimaCategoria = r.tnr;
        despuesDeAsignar();
        r.mesa = h.mesa;
        pintarRecorrido("Deshecho: el tablero " + h.dir + (h.antes ? " vuelve a " + nombreDe(h.antes.tnr) + ", mesa " + h.antes.mesa : " quedó sin mesa") + ". Vuelve a poner el rey en la mesa " + h.mesa + ".");
        $("directo-recorrer-deshacer").focus();
        if ($("directo-recorrer-deshacer").disabled) $("directo-recorrer-terminar").focus();
    }
    function saltarMesa() {
        if (!recorrido) return;
        const m = recorrido.mesa;
        recorrido.mesa += 1;
        pintarRecorrido("Mesa " + m + " saltada: queda como estaba.");
    }
    function terminarRecorrido() {
        const r = recorrido;
        if (!r) return;
        recorrido = null;
        $("directo-recorrer-panel").hidden = true;
        const n = r.hechos.length;
        const mesas = r.hechos.map((h) => h.mesa).sort((a, b) => a - b);
        const resumen = n ? nombreDe(r.tnr) + ": " + plural(n, "tablero asignado", "tableros asignados") + " recorriendo la sala (" +
            (n === 1 ? "mesa " + mesas[0] : "mesas " + mesas[0] + " a " + mesas[n - 1]) + ")." : "";
        $("directo-recorrer-texto").textContent = n ? "Listo. " + resumen : "Recorrido terminado sin cambios.";
        if (n && API()) API().anotar(resumen);
        if (n) $("directo-recorrer-mesa").value = String(mesaLibre(r.tnr, -1));
        for (const t of tableros.values()) t.reyMostrado = reyPuesto(t);
        $("btn-directo-recorrer").focus();
    }

    // «Pon el rey en e4»: los textos dicen la casilla elegida.
    function casillaEnTextos() { for (const el of document.querySelectorAll("[data-casilla-rey]")) el.textContent = estado.casillaRey; }

    let identificar = false;
    function marcarFila(t) {
        if (!t.fila) return;
        const a = asignacion(t.dir);
        $("directo-cual-texto").textContent = "Es el tablero " + t.dir + (a ? " (" + nombreDe(a.tnr) + ", mesa " + a.mesa + ")" : ", todavía sin categoría ni mesa") + ".";
        for (const x of tableros.values()) if (x.fila) x.fila.classList.remove("bg-accent-100", "dark:bg-brand-800");
        t.fila.classList.add("bg-accent-100", "dark:bg-brand-800");
        t.fila.dataset.marcada = "si";
        if (t.fila.hidden) { filtro = "todos"; pintarFiltros(); }
        seleccionar(t);
        t.fila.scrollIntoView({ block: "nearest" });
        const cat = t.fila.querySelector("select");
        if (cat && document.activeElement !== cat) cat.focus({ preventScroll: true });
    }

    function pintarPuertos() {
        const ul = $("directo-puertos");
        ul.textContent = "";
        for (const p of puertos) {
            const li = document.createElement("li");
            li.className = "flex flex-wrap items-center gap-2";
            const txt = document.createElement("span");
            txt.textContent = p.nombre + ": " + (p.buscando ? "buscando tableros…" : p.dirs.length + " tablero" + (p.dirs.length === 1 ? "" : "s"));
            const otra = document.createElement("button");
            otra.type = "button";
            otra.className = "underline underline-offset-2 hover:no-underline rounded disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            otra.textContent = "Buscar tableros otra vez";
            otra.disabled = !!p.buscando;
            otra.addEventListener("click", () => buscar(p));
            const quitar = document.createElement("button");
            quitar.type = "button";
            quitar.className = otra.className;
            quitar.textContent = "Desconectar";
            quitar.addEventListener("click", () => desconectar(p));
            const reg = document.createElement("button");
            reg.type = "button";
            reg.className = otra.className;
            reg.textContent = "Bajar el registro";
            reg.addEventListener("click", () => API().bajar("registro-" + p.nombre.replace(/\W+/g, "-").replace(/-+$/, "").toLowerCase() + ".txt",
                "Pareo para DGT, " + p.nombre + ": lo que fue (→) y vino (←) por el cable, en hexadecimal.\n" + p.io.registro.join("\n") + "\n"));
            li.append(txt, otra, quitar, reg);
            ul.append(li);
        }
        pintarEstado();
    }

    const numeroDe = (n) => Math.ceil(n / 2) + (n % 2 ? ". " : "… ");   // la jugada n (1 = la primera de las blancas): «12. » o «12… »
    const espanol = (san) => san.replace(/[NBRQK]/g, (l) => ({ N: "C", B: "A", R: "T", Q: "D", K: "R" })[l]);
    const reloj = (s) => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");

    // El control de tiempo de cada categoría («15+5»: 15 minutos por lado y 5
    // segundos por jugada). De los minutos sale el reloj que debe marcar cada
    // mesa antes de la primera jugada; el incremento no se ve hasta que se juega.
    function controlDe(tnr) { const c = estado.controles[tnr]; return c && c.min ? c : null; }
    function esperadoDe(t) { const a = asignacion(t.dir); const c = a ? controlDe(a.tnr) : null; return c ? c.min * 60 : null; }
    function textoControl(c) { return c.min + "+" + c.inc; }
    function leerControl(txt) {
        const m = /^\s*(\d{1,3})\s*(?:\+\s*(\d{1,2}))?\s*$/.exec(String(txt));
        return m && Number(m[1]) >= 1 ? { min: Number(m[1]), inc: Number(m[2] || 0) } : null;
    }

    // El reloj de la mesa en su celda. Antes de la primera jugada, si no marca
    // el control de su categoría, sale en rojo con el tiempo escrito.
    function pintarRelojDeFila(t) {
        const td = t.celdas && t.celdas.reloj;
        if (!td) return;
        const p = t.juego && t.juego.partida;
        const rl = p ? p.ultimoReloj() : null;
        td.classList.remove("text-red-700", "dark:text-red-300", "font-semibold");
        td.removeAttribute("title");
        if (!rl || rl.sinReloj) { td.textContent = "—"; return; }
        const iz = rl.izquierda.segundos, de = rl.derecha.segundos;
        td.textContent = reloj(iz) + " · " + reloj(de);
        td.title = "Izquierda · derecha del reloj";
        const esp = esperadoDe(t);
        if (esp != null && !p.jugadas().length && !p.desde() && (iz !== esp || de !== esp)) {
            td.classList.add("text-red-700", "dark:text-red-300", "font-semibold");
            td.textContent += " · debería estar en " + reloj(esp);
            td.title = "No coincide con el control de la categoría (" + reloj(esp) + " por lado). Ajústalo en el reloj.";
        }
    }

    // Lo que marca el reloj ahora: la última lectura, menos lo que corrió
    // desde entonces el lado que tiene el turno (el reloj se lee cada pocos
    // segundos; así corre de segundo en segundo, como el de la mesa). null
    // mientras no se sepa de qué lado juegan las blancas.
    function relojAhora(t, color) {
        const p = t.juego && t.juego.partida;
        const rl = p ? p.ultimoReloj() : null, lb = p ? p.blancasA() : null;
        if (!rl || !lb) return null;
        const lado = color === "w" ? lb : lb === "izquierda" ? "derecha" : "izquierda";
        const s = rl[lado].segundos;
        if (!rl.corriendo || rl.turno !== lado || rl[lado].bandera || p.resultado() !== "*" || !t.relojHora) return s;
        return Math.max(0, s - Math.floor((Date.now() - t.relojHora) / 1000));
    }

    function pintarRelojDetalle(t) {
        const seg = (color) => { const s = relojAhora(t, color); return s === null ? "—" : reloj(s); };
        $("directo-detalle-reloj-b").textContent = seg("w");
        $("directo-detalle-reloj-n").textContent = seg("b");
    }

    function pintarFila(t) {
        if (!t.celdas || !t.juego) return;
        const partida = t.juego.partida;
        t.vistos = partida.cambios;
        const a = asignacion(t.dir);
        const r = t.juego.tnr && t.juego.ronda ? API().ronda(t.juego.tnr, t.juego.ronda) : null;
        const m = r && a ? PareoDGT.partidas(r.pareo, { mesas: r.mesas }).find((x) => x.mesa === a.mesa) : null;
        const actual = rondaObjetivo(t);
        t.objetivoVisto = actual.ronda;
        t.celdas.partida.textContent = !a ? "—" : !r ? "Esperando la ronda" : (m ? m.blancas.nombre + " – " + m.negras.nombre : "La mesa " + a.mesa + " no se transmite") +
            " (ronda " + r.ronda + (actual.ronda !== t.juego.ronda ? "; termina y pasa a la " + actual.ronda : "") + ")";
        const h = partida.jugadas();
        t.celdas.jugadas.textContent = t.fallas >= 3 ? "Sin respuesta del tablero" : partida.rotado() === null ? "Esperando la posición inicial" : h.length ? h.length + " · " + Math.ceil(h.length / 2) + (h.length % 2 ? ". " : "… ") + espanol(h[h.length - 1]) : partida.desde() ? "Sigue desde la posición de ahora" : "Lista para empezar";
        pintarRelojDeFila(t);
        if (document.activeElement !== t.celdas.resultado) t.celdas.resultado.value = partida.resultado();
        // El reloj va en el panel de la mesa: en la lista, el estado.
        pintarEstadoDe(t);
        if (elegido === t.dir) pintarDetalle();
        pintarSalaPronto();
    }

    const CLASE_CAMPO = "bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-1 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";

    function opcionesCategoria(sel) {
        const sin = document.createElement("option");
        sin.value = "";
        sin.textContent = "Sin categoría";
        sel.append(sin);
        for (const c of API() ? API().torneos() : []) {
            const op = document.createElement("option");
            op.value = c.tnr;
            op.textContent = c.nombre;
            sel.append(op);
        }
    }

    // Una mesa de una categoría, un tablero: si la tenía otro, la suelta.
    function asignar(dir, tnr, mesa) {
        const antes = asignacion(dir);
        // Cambió una mesa: la lista vuelve a su orden (ver ordenDe).
        if (tnr && mesa ? !antes || antes.tnr !== tnr || antes.mesa !== mesa : antes) estado.ordenMano = [];
        if (tnr && mesa) {
            for (const [d, a] of Object.entries(estado.asignadas)) if (Number(d) !== dir && a.tnr === tnr && a.mesa === mesa) delete estado.asignadas[d];
            estado.asignadas[dir] = { tnr, mesa };
            estado.ultimaCategoria = tnr;
        } else delete estado.asignadas[dir];
    }

    function despuesDeAsignar() {
        guardar();
        for (const t of tableros.values()) { alDia(t); anotarJuego(t); }
        pintarTableros();
        empujar();
    }

    // El orden de las filas: por categoría y mesa, y los que no tienen mesa al
    // final. Con ↑ y ↓ se acomoda a mano, hasta que cambie la mesa de alguno
    // (los tableros nuevos, entonces, al final y por número).
    function ordenDe(ts) {
        if (!estado.ordenMano.length) return ts.slice().sort(porMesa);
        const pos = new Map(estado.ordenMano.map((d, i) => [d, i]));
        const clave = (t) => (pos.has(t.dir) ? pos.get(t.dir) : 1e9 + t.dir);
        return ts.slice().sort((a, b) => clave(a) - clave(b));
    }
    function moverTablero(t, delta) {
        const dirs = ordenDe([...tableros.values()]).map((x) => x.dir);
        const i = dirs.indexOf(t.dir), j = i + delta;
        if (i < 0 || j < 0 || j >= dirs.length) return;
        [dirs[i], dirs[j]] = [dirs[j], dirs[i]];
        estado.ordenMano = dirs;
        guardar();
        pintarTableros();
    }
    function botonOrden(texto, aria, foco, deshabilitado, alPulsar) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = texto;
        b.title = aria;
        b.setAttribute("aria-label", aria);
        b.dataset.foco = foco;
        b.disabled = deshabilitado;
        b.className = "ml-1 px-1.5 rounded border border-brand-200 dark:border-brand-700 text-xs font-semibold text-brand-700 dark:text-brand-200 disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
        b.addEventListener("click", alPulsar);
        return b;
    }

    function pintarTableros() {
        const tb = $("directo-tableros");
        const foco = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.foco : null;
        ocultarVista();   // su botón se va con la tabla; si tenía el foco, lo vuelve a abrir abajo
        tb.textContent = "";
        const lista = ordenDe([...tableros.values()]);
        for (const [idx, t] of lista.entries()) {
            const tr = document.createElement("tr");
            tr.className = "border-t border-brand-100 dark:border-brand-800 hover:bg-brand-50/60 dark:hover:bg-brand-950/60";
            const td = () => { const c = document.createElement("td"); c.className = "py-1.5 pr-2 align-middle"; tr.append(c); return c; };
            const th = document.createElement("th");
            th.scope = "row";
            th.className = "py-1.5 px-2 font-mono font-semibold border-accent-500";
            const num = document.createElement("button");
            num.type = "button";
            num.className = "underline decoration-dotted underline-offset-4 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            num.textContent = String(t.dir);
            num.title = "Lo que tiene encima ahora. Toca para verlo en el panel de la mesa";
            num.setAttribute("aria-label", "Tablero " + t.dir + ": ver su mesa en el panel");
            num.setAttribute("aria-current", elegido === t.dir ? "true" : "false");
            num.setAttribute("aria-expanded", "false");
            num.setAttribute("aria-describedby", "directo-vista");
            num.dataset.foco = "num-" + t.dir;
            num.addEventListener("mouseenter", () => mostrarVista(t, num));
            num.addEventListener("focus", () => mostrarVista(t, num));
            num.addEventListener("click", () => seleccionar(t));
            num.addEventListener("mouseleave", () => { if (document.activeElement !== num) ocultarVista(); });
            num.addEventListener("blur", ocultarVista);
            num.addEventListener("keydown", (ev) => { if (ev.key === "Escape") ocultarVista(); });
            th.append(num);
            // Subir y bajar la fila (solo cambia cómo se ve la tabla): el orden se guarda.
            tr.append(th);
            t.boton = num;
            if (elegido === t.dir) th.classList.add("border-l-4");
            // Tocar la fila (fuera de sus campos) también la lleva al panel.
            tr.addEventListener("click", (ev) => { if (!ev.target.closest("select, input, button")) seleccionar(t); });
            const a = asignacion(t.dir);

            const cat = document.createElement("select");
            cat.className = CLASE_CAMPO + " max-w-[9rem]";
            cat.setAttribute("aria-label", "Categoría del tablero " + t.dir);
            cat.dataset.foco = "cat-" + t.dir;
            opcionesCategoria(cat);
            cat.value = a ? a.tnr : "";
            td().append(cat);

            const mesa = document.createElement("input");
            mesa.type = "number";
            mesa.min = "1";
            mesa.max = "999";
            mesa.inputMode = "numeric";
            mesa.className = CLASE_CAMPO + " w-16";
            mesa.setAttribute("aria-label", "Mesa del tablero " + t.dir);
            mesa.dataset.foco = "mesa-" + t.dir;
            mesa.value = a ? String(a.mesa) : "";
            // Subir y bajar la fila (solo cambia cómo se ve la tabla): el orden se guarda.
            td().append(mesa,
                botonOrden("↑", "Subir el tablero " + t.dir, "subir-" + t.dir, idx === 0, () => moverTablero(t, -1)),
                botonOrden("↓", "Bajar el tablero " + t.dir, "bajar-" + t.dir, idx === lista.length - 1, () => moverTablero(t, 1)));
            const cambiar = () => {
                const n = Math.floor(Number(mesa.value));
                asignar(t.dir, cat.value, cat.value && n >= 1 ? n : 0);
                despuesDeAsignar();
            };
            cat.addEventListener("change", () => { if (cat.value && !mesa.value) mesa.value = String(mesaLibre(cat.value, t.dir)); cambiar(); });
            mesa.addEventListener("change", cambiar);

            t.celdas = { partida: td(), jugadas: td() };
            t.celdas.partida.classList.add("text-xs", "min-w-[9rem]");
            t.celdas.jugadas.classList.add("text-xs", "whitespace-nowrap");
            t.celdas.reloj = td();
            t.celdas.reloj.classList.add("text-xs", "whitespace-nowrap", "tabular-nums");
            t.celdas.estado = document.createElement("span");
            td().append(t.celdas.estado);
            const res = document.createElement("select");
            res.className = CLASE_CAMPO;
            res.setAttribute("aria-label", "Resultado del tablero " + t.dir);
            res.dataset.foco = "res-" + t.dir;
            for (const [v, txt] of [["*", "En juego"], ["1-0", "1-0"], ["0-1", "0-1"], ["1/2-1/2", "½-½"]]) {
                const op = document.createElement("option");
                op.value = v;
                op.textContent = txt;
                res.append(op);
            }
            res.addEventListener("change", () => { if (!t.juego) return; t.juego.puesto = res.value === "*" ? null : res.value; t.juego.partida.ponerResultado(res.value); despues(t); pintarFila(t); empujar(); });
            td().append(res);
            t.celdas.resultado = res;
            t.fila = tr;
            tb.append(tr);
            if (!t.juego) alDia(t);
            pintarFila(t);
            pintarRelojDeFila(t);
        }
        // La tabla se rehace: quien estaba en un campo lo sigue estando.
        if (foco) { const el = tb.querySelector("[data-foco='" + foco + "']"); if (el) el.focus(); }
        // Sin mesa elegida (o se fue su tablero): la primera, para que el panel nunca esté vacío de balde.
        if (elegido === null || !tableros.has(elegido)) elegido = tableros.size ? [...tableros.keys()].sort((a, b) => a - b)[0] : null;
        seleccionar(elegido === null ? null : tableros.get(elegido));
        pintarFiltros();
        pintarCategorias();
        pintarControles();
        pintarEstado();
    }

    // Un campo por categoría para su control de tiempo («15+5»). No se rehace
    // mientras alguien escribe en uno.
    function pintarControles() {
        const box = $("directo-controles");
        if (!box || box.contains(document.activeElement)) return;
        box.textContent = "";
        for (const c of API() ? API().torneos() : []) {
            const lab = document.createElement("label");
            lab.className = "inline-flex items-center gap-2";
            const txt = document.createElement("span");
            txt.className = "text-brand-700 dark:text-brand-200";
            txt.textContent = "Control de «" + c.nombre + "»";
            const campo = document.createElement("input");
            campo.type = "text";
            campo.maxLength = 10;
            campo.autocomplete = "off";
            campo.placeholder = "15+5";
            campo.className = CLASE_CAMPO + " w-20";
            campo.setAttribute("aria-label", "Control de tiempo de " + c.nombre + ", por ejemplo 15+5: minutos por lado y segundos por jugada");
            campo.dataset.foco = "control-" + c.tnr;
            const actual = controlDe(c.tnr);
            campo.value = actual ? textoControl(actual) : "";
            campo.addEventListener("change", () => {
                const v = campo.value.trim();
                if (!v) delete estado.controles[c.tnr];
                else {
                    const nuevo = leerControl(v);
                    if (!nuevo) {
                        campo.value = actual ? textoControl(actual) : "";
                        $("directo-error").textContent = "El control se escribe así: minutos + segundos, por ejemplo 15+5.";
                        return;
                    }
                    estado.controles[c.tnr] = nuevo;
                }
                guardar();
                for (const t of tableros.values()) pintarRelojDeFila(t);
            });
            lab.append(txt, campo);
            box.append(lab);
        }
    }

    function pintarCategorias() {
        const sel = $("directo-categoria");
        const antes = sel.value;
        sel.textContent = "";
        const lista = API() ? API().torneos() : [];
        for (const c of lista) {
            const op = document.createElement("option");
            op.value = c.tnr;
            op.textContent = c.nombre;
            sel.append(op);
        }
        if (!lista.length) { const op = document.createElement("option"); op.value = ""; op.textContent = "Agrega las categorías en el paso 1"; sel.append(op); }
        sel.value = lista.some((c) => c.tnr === antes) ? antes : lista.length ? lista[0].tnr : "";
        $("btn-directo-asignar").disabled = !lista.length;
        // El del recorrido: la misma lista; sin elegir, la última que se usó.
        const rc = $("directo-recorrer-cat");
        const antesR = rc.value;
        rc.textContent = "";
        for (const op of sel.options) rc.append(op.cloneNode(true));
        const pref = lista.some((c) => c.tnr === antesR) ? antesR : lista.some((c) => c.tnr === estado.ultimaCategoria) ? estado.ultimaCategoria : sel.value;
        rc.value = pref;
        if (pref !== antesR && pref) $("directo-recorrer-mesa").value = String(mesaLibre(pref, -1));
        $("btn-directo-recorrer").disabled = !lista.length;
    }

    // «Del tablero 10001 al 10020, a Sub-12, desde la mesa 1»: los tableros
    // conectados de ese tramo, en orden, a mesas seguidas.
    function asignarVarios(ev) {
        ev.preventDefault();
        $("directo-asignar-error").textContent = "";
        const desde = Number($("directo-desde").value), hasta = Number($("directo-hasta").value) || desde;
        const tnr = $("directo-categoria").value;
        const primera = Math.floor(Number($("directo-mesa1").value)) || 1;
        if (!desde || hasta < desde) { $("directo-asignar-error").textContent = "Escribe el número del primer tablero y del último (el que dice cada uno en la tabla)."; $("directo-desde").focus(); return; }
        if (!tnr) { $("directo-asignar-error").textContent = "Primero agrega la categoría en el paso 1."; return; }
        const dirs = [...tableros.keys()].filter((d) => d >= desde && d <= hasta).sort((a, b) => a - b);
        if (!dirs.length) {
            const conectados = [...tableros.keys()].sort((a, b) => a - b);
            $("directo-asignar-error").textContent = "No hay tableros conectados entre el " + desde + " y el " + hasta + ". " +
                (conectados.length ? "Se usa el número de cada tablero, el de la columna «Tablero»: " + (conectados.length === 1 ? "el tuyo es el " : "los tuyos son ") + lista(conectados.map(String)) + ". Si no lo sabes, usa «Empezar a recorrer»." : "Todavía no hay tableros conectados.");
            return;
        }
        dirs.forEach((d, i) => asignar(d, tnr, primera + i));
        despuesDeAsignar();
        API().anotar(nombreDe(tnr) + ": " + dirs.length + " tablero" + (dirs.length === 1 ? "" : "s") + " (" + dirs[0] + (dirs.length > 1 ? "–" + dirs[dirs.length - 1] : "") + ") en las mesas " + primera + (dirs.length > 1 ? " a " + (primera + dirs.length - 1) : "") + ".");
    }

    // Lo que publica js/pareo-dgt-mesa.js en la Mesa del árbitro: cada tablero
    // con categoría y mesa, con su partida de la ronda que está jugando.
    window.PareoDGTDirecto = {
        puertos: () => puertos.length,
        // Para «Ensayar la sala sin tableros» (js/pareo-dgt-simulador.js).
        partidasDe: (tnr) => Object.entries(estado.juegos).filter(([k]) => k.startsWith(tnr + "|")).flatMap(([, js]) => Object.values(js)).filter((g) => g && Array.isArray(g.jugadas) && !g.desde).map((g) => ({ jugadas: g.jugadas.slice() })),
        conocidos: () => estado.conocidos.concat([...tableros.keys()]),
        dirs: () => [...tableros.keys()],
        // La mesa que está en el panel, para «Llamar al árbitro de esta mesa» (js/pareo-dgt-llamar.js).
        elegida: () => mesaDe(elegido !== null ? tableros.get(elegido) : null),
        // Para las estadísticas y el paquete del día (js/pareo-dgt-paquete.js).
        terminadas: () => partidasTerminadas(minutosRetraso() * 60000),
        rondasTransmitidas,
        oficiales() {
            const out = [];
            for (const c of API() ? API().torneos() : []) {
                const ult = API().ronda(c.tnr);
                for (let n = 1; ult && n <= ult.ronda; n++) {
                    const r = API().ronda(c.tnr, n);
                    for (const m of r ? r.pareo.mesas || [] : []) { const x = m.negras ? PareoDGT.resultadoCR(m.resultado) : null; if (x) out.push(x); }
                }
            }
            return out;
        },
        pgnTorneo: (tnr) => pgnTorneo(tnr),
        informeTexto() { const r = informeDelDia(); return { hoy: r.hoy, texto: "Informe de la transmisión · " + r.hoy + "\nAjedrez Integral · Pareo para DGT\n\n" + r.lineas.join("\n") + "\n" }; },
        resumenRedes: () => resumenRedes(),
        datosImagenes: (tnr, n) => datosImagenes(tnr, n),
        rondasDeHoy() {
            const hoy = diaCR(Date.now()), out = [];
            for (const [k, js] of Object.entries(estado.juegos)) {
                const [tnr, n] = k.split("|");
                if (Object.values(js || {}).some((g) => (g.horas || []).some((h) => h != null && diaCR(h) === hoy))) out.push({ tnr, n: Number(n), categoria: nombreDe(tnr) });
            }
            return out.sort((a, b) => a.categoria.localeCompare(b.categoria, "es") || a.n - b.n);
        },
        // Novena tanda (13/12/2026). Lo que ve el público de cada mesa que se
        // juega, con el retraso de la transmisión (partidaHace): las jugadas y
        // lo que le queda a cada uno en el reloj. Para «Sigue a tu jugador»
        // (js/pareo-dgt-publicar.js) y los relojes de la pantalla de la
        // entrada (js/pareo-dgt-entrada.js). Sin retraso, en vivo.
        publicoEnVivo() {
            const ret = minutosRetraso() * 60000, out = [];
            for (const t of tableros.values()) {
                const a = asignacion(t.dir);
                if (!a || !t.juego || t.juego.tnr !== a.tnr || !t.juego.ronda) continue;
                const p = t.juego.partida, v = partidaHace(t, ret), lin = p.linea();
                const res = v.todas && p.resultado() !== "*" ? p.resultado() : "*";
                const turno = v.k % 2 ? "b" : "w";
                // El reloj de la última jugada que ve el público y desde cuándo (en la hora del público) piensa el que está en turno:
                // cada pantalla descuenta sola (PareoDGTEntrada.relojesAhora) y lo publicado solo cambia con una jugada.
                const corre = res === "*" && v.k > 0 && v.horaUltima != null;
                out.push({ tnr: a.tnr, ronda: t.juego.ronda, mesa: a.mesa, jugadas: lin.slice(0, v.k).map((x) => x.san), ...(p.desde() ? { inicio: p.desde() } : {}), resultado: res,
                    reloj: { w: v.quedanS.w, b: v.quedanS.b }, turno, corre, desde: corre ? v.horaUltima + ret : null });
            }
            return { retrasoMin: minutosRetraso(), mesas: out };
        },
        // Para el mapa del salón (js/pareo-dgt-mapa.js): cada tablero con su
        // mesa, su estado (el mismo de la lista, con su nombre escrito) y el aviso que tenga.
        mapa: () => [...tableros.values()].map((t) => {
            const a = asignacion(t.dir), e = estadoDe(t), av = avisosDe.get(t.dir);
            return { dir: t.dir, tnr: a ? a.tnr : null, mesa: a ? a.mesa : null, estado: e, texto: ESTADOS[e].texto, clase: ESTADOS[e].clase, aviso: av ? av.texto : "" };
        }),
        elegir(dir) { const t = tableros.get(Number(dir)); if (!t) return false; seleccionar(t); $("directo-detalle").scrollIntoView({ block: "nearest" }); $("directo-detalle-titulo").focus(); return true; },
        // La mesa de un tablero, para mandar sus avisos al árbitro de esa mesa (js/pareo-dgt-sectores.js).
        mesaDeDir: (dir) => mesaDe(tableros.get(Number(dir)) || null),
        // Décima tanda (13/12/2026). Desde cuándo no hay internet (null si hay), para la bitácora de cortes (js/pareo-dgt-cortes.js).
        sinRed: () => sinRedDesde,
        // Otra parte de la página suma sus avisos a la lista (función que devuelve [{ clave, tipo, texto, donde }]).
        agregarAlertas(f) { if (typeof f === "function") alertasDeAfuera.push(f); },
        // «Cambio de ronda» (js/pareo-dgt-ronda.js): cada categoría con tableros, su ronda de ahora, si ya está en Lichess,
        // y dónde va cada tablero: «lista» (en la ronda nueva, con las piezas armadas), «jugando», «terminada», «armando»
        // (en la ronda nueva, sin armar), «terminando» (todavía con la partida de la anterior), «sin-partida» (su mesa no
        // juega esta ronda) o «sin-senal».
        cambioDeRonda() {
            const porCat = new Map();
            for (const t of tableros.values()) {
                const a = asignacion(t.dir);
                if (!a) continue;
                const r = API() ? API().ronda(a.tnr) : null;
                if (!porCat.has(a.tnr)) porCat.set(a.tnr, { tnr: a.tnr, categoria: nombreDe(a.tnr), ronda: r ? r.ronda : 0, lichess: !!(r && r.lichess), tableros: [] });
                let e;
                const p = t.juego && t.juego.partida;
                const juega = r ? PareoDGT.partidas(r.pareo, { mesas: r.mesas }).some((m) => m.mesa === a.mesa) : false;
                if (t.fallas >= 3) e = "sin-senal";
                else if (!r || !juega) e = "sin-partida";
                else if (!p || t.juego.tnr !== a.tnr || t.juego.ronda !== r.ronda) e = "terminando";
                else if (p.resultado() !== "*" || resultadoDeMesa(r, a.mesa)) e = "terminada";
                else if (p.jugadas().length) e = "jugando";
                else e = [DgtLector.colocacion(p.casillas()), DgtLector.colocacion(p.casillas().reverse())].includes(DgtLector.INICIAL) ? "lista" : "armando";
                porCat.get(a.tnr).tableros.push({ dir: t.dir, mesa: a.mesa, estado: e });
            }
            const out = [...porCat.values()];
            for (const c of out) c.tableros.sort((x, y) => x.mesa - y.mesa || x.dir - y.dir);
            return out.sort((x, y) => x.categoria.localeCompare(y.categoria, "es"));
        },
        abrirPuerto: (serial) => abrir(serial),
        asignarVarios(lista) { for (const [dir, tnr, mesa] of lista) asignar(dir, tnr, mesa); despuesDeAsignar(); },
        filas() {
            const out = [];
            for (const t of [...tableros.values()].sort((a, b) => a.dir - b.dir)) {
                const a = asignacion(t.dir);
                if (!a || !t.juego || t.juego.tnr !== a.tnr) continue;
                const p = t.juego.partida;
                const r = t.juego.ronda && API() ? API().ronda(a.tnr, t.juego.ronda) : null;
                const m = r ? PareoDGT.partidas(r.pareo, { mesas: r.mesas }).find((x) => x.mesa === a.mesa) : null;
                const desde = p.trabadaDesde();
                const trabada = desde !== null && !t.reyMostrado && Date.now() - desde >= TRABADA_MS;
                const jp = trabada && p.jugadaProbable ? p.jugadaProbable() : null;
                out.push(DgtMesa.fila({
                    dir: t.dir, tnr: a.tnr, categoria: nombreDe(a.tnr), ronda: t.juego.ronda, mesa: a.mesa,
                    blancas: m ? m.blancas.nombre : "", negras: m ? m.negras.nombre : "",
                    jugadas: p.jugadas(), tiempos: p.tiempos(), resultado: resultadoDeMesa(r, a.mesa) || p.resultado(),
                    reloj: p.ultimoReloj(), blancasA: p.blancasA(), hora: t.relojHora || Date.now(),   // la hora de la lectura: quien lo ve lo hace correr desde ahí
                    sinSenal: t.fallas >= 3, trabada, trabadaJugada: jp ? jp.texto : null,
                }));
                if (p.desde()) out[out.length - 1].partida.desde = p.desde();
            }
            return out;
        },
        // «Traer las partidas de la Mesa» (js/pareo-dgt-otra.js): lo último que
        // publicó otra computadora (centroamericano_dgt_usb, en la forma de
        // DgtMesa.fila). Cada tablero toma su categoría y su mesa, y la partida
        // de su ronda si trae más jugadas que la de aquí. Las jugadas se
        // comprueban con chess.js: desde la primera que no es legal, no entra.
        importar(filas) {
            const torneos = new Set((API() ? API().torneos() : []).map((c) => c.tnr));
            const faltan = new Set();
            let nTableros = 0, nPartidas = 0, hasta = 0;
            const cambiados = new Set();
            for (const f of filas || []) {
                const dir = Number(f.tablero), tnr = String(f.tnr || ""), ronda = Number(f.ronda) || 0, mesa = Number(f.mesa) || 0;
                if (!dir || !tnr) continue;
                if (!torneos.has(tnr)) { faltan.add((f.categoria || "tnr" + tnr) + " (chess-results " + tnr + ")"); continue; }
                const cuando = Date.parse(f.actualizado || "") || Date.now();
                hasta = Math.max(hasta, cuando);
                if (mesa) { estado.asignadas[dir] = { tnr, mesa }; nTableros += 1; }
                if (!ronda || !mesa) continue;
                const pa = f.partida || {};
                const ch = new Chess(), jugadas = [], tiempos = [];
                const desde = typeof pa.desde === "string" && ch.load(pa.desde) ? pa.desde : null;
                for (const x of Array.isArray(pa.jugadas) ? pa.jugadas : []) {
                    const [san, seg] = String(x).split(" ");
                    const mv = ch.move(san);
                    if (!mv) break;
                    jugadas.push(mv.san);
                    tiempos.push(seg != null && /^\d+$/.test(seg) ? Number(seg) : null);
                }
                const k = clave(tnr, ronda);
                const aqui = estado.juegos[k] && estado.juegos[k][dir];
                if (aqui && aqui.jugadas.length >= jugadas.length) continue;
                estado.juegos[k] = estado.juegos[k] || {};
                for (const [otro, g] of Object.entries(estado.juegos[k])) if (Number(otro) !== dir && g.mesa === mesa) delete estado.juegos[k][otro];
                // Sin la hora de cada jugada: la de la última publicación (la sala con retraso las muestra pasado el retraso).
                estado.juegos[k][dir] = { jugadas, tiempos, horas: jugadas.map(() => cuando), resultado: pa.resultado || "*", mesa, ...(desde ? { desde } : {}) };
                sucias.add(k);
                cambiados.add(dir);
                nPartidas += 1;
            }
            guardar();
            // Los tableros ya conectados toman la partida que llegó.
            for (const t of tableros.values()) if (cambiados.has(t.dir) || !t.juego) { t.juego = null; alDia(t); }
            pintarTableros();
            empujar();
            return { tableros: nTableros, partidas: nPartidas, faltan: [...faltan], hasta };
        },
    };

    document.addEventListener("DOMContentLoaded", () => {
        if (!$("btn-directo-puerto")) return;
        $("btn-directo-puerto").addEventListener("click", conectar);
        $("form-directo-asignar").addEventListener("submit", asignarVarios);
        $("form-directo-recorrer").addEventListener("submit", empezarRecorrido);
        $("directo-recorrer-cat").addEventListener("change", () => { const tnr = $("directo-recorrer-cat").value; if (tnr) $("directo-recorrer-mesa").value = String(mesaLibre(tnr, -1)); });
        $("directo-recorrer-deshacer").addEventListener("click", deshacerRecorrido);
        $("directo-recorrer-saltar").addEventListener("click", saltarMesa);
        $("directo-recorrer-terminar").addEventListener("click", terminarRecorrido);
        $("directo-recorrer-panel").addEventListener("keydown", (ev) => { if (ev.key === "Escape") terminarRecorrido(); });
        casillaEnTextos();
        $("directo-categorias").addEventListener("click", (ev) => {
            const b = ev.target.closest("button[data-tnr]");
            if (!b) return;
            if (b.dataset.ronda) bajarPgn(b.dataset.tnr, Number(b.dataset.ronda));
            else if (b.dataset.todo) bajarPgnTorneo(b.dataset.tnr);
            else if (b.dataset.resultados) verResultados(b.dataset.tnr, Number(b.dataset.resultados));
            else if (b.dataset.imagenes && window.PareoDGTImagenes) PareoDGTImagenes.abrir(datosImagenes(b.dataset.tnr, Number(b.dataset.imagenes))).then((r) => { if (r && r.error && /ventanas emergentes/.test(r.error)) $("directo-sala-texto").textContent = r.error; });
            else if (b.dataset.qr && window.PareoDGTQR) PareoDGTQR.abrir(b.dataset.tnr).then((r) => { if (r && r.error && /ventanas emergentes/.test(r.error)) $("directo-sala-texto").textContent = r.error; });
        });
        $("btn-directo-sala").addEventListener("click", abrirSala);
        if (window.PareoDGTEvaluacion) PareoDGTEvaluacion.alCambiar(pintarSalaPronto);
        $("btn-directo-informe").addEventListener("click", verInforme);
        $("btn-directo-redes").addEventListener("click", verRedes);
        $("directo-redes-copiar").addEventListener("click", copiarRedes);
        $("directo-informe-bajar").addEventListener("click", bajarInforme);
        $("directo-ir").addEventListener("submit", irAMesa);
        document.addEventListener("keydown", atajo);
        opcionesSala();
        pintarRetrasoSala();
        $("directo-sala-retraso").addEventListener("focus", pintarRetrasoSala);
        document.addEventListener("pareo-dgt:retraso", pintarRetrasoSala);
        $("directo-alertas").addEventListener("click", accionDeAviso);
        $("directo-detalle-acciones").addEventListener("click", accionDeAviso);
        $("directo-amano-si").addEventListener("change", cambiarAMano);
        $("directo-amano-form").addEventListener("submit", anotarAMano);
        $("directo-amano-quitar").addEventListener("click", quitarAMano);
        $("directo-corregir-form").addEventListener("submit", corregirJugada);
        try { $("directo-corregir-quien").value = localStorage.getItem(CLAVE_QUIEN) || ""; } catch (_) { /* nada */ }
        $("directo-detalle-nota").addEventListener("change", guardarNota);
        $("directo-memoria-leer").addEventListener("click", leerMemoria);
        $("btn-directo-listo").addEventListener("click", revisarListo);
        $("directo-cambiar-pasar").addEventListener("click", pasarPartida);
        $("directo-sin-red-bajar").addEventListener("click", bajarRespaldo);
        $("directo-salud").addEventListener("toggle", pintarSalud);
        $("directo-salud-reiniciar").addEventListener("click", saludDeNuevo);
        window.addEventListener("offline", perderRed);
        // Al volver, todas las rondas con partidas se mandan otra vez (lo que
        // Lichess no recibió). El aviso se quita cuando Lichess contesta.
        window.addEventListener("online", () => { for (const k of Object.keys(estado.juegos)) sucias.add(k); empujar(); });
        $("directo-memoria-bajar").addEventListener("click", bajarMemoria);
        $("directo-comentar").addEventListener("submit", comentar);
        $("directo-linea").addEventListener("toggle", () => pintarLinea(elegido !== null ? tableros.get(elegido) : null));
        // El reloj corre de segundo en segundo entre lectura y lectura.
        let tic = 0;
        setInterval(() => {
            const t = elegido !== null ? tableros.get(elegido) : null;
            if (t && $("directo-detalle-reloj-b")) pintarRelojDetalle(t);
            // Que aparezca la comparación a los pocos segundos, sin esperar otra lectura.
            if (t && (trabadaYa(t) || !$("directo-detalle-comparar").hidden)) pintarDetalle();
            if (sinRedDesde) pintarSinRed();
            if (++tic % 3 === 0) pintarSalud();   // abierta, cada 3 s
            if (haySala()) pintarSalaPronto();
        }, 1000);
        window.addEventListener("pagehide", () => { for (const x of salas.values()) if (!x.win.closed) x.win.close(); });
        $("directo-rey").checked = estado.rey;
        $("directo-casilla-rey").value = estado.casillaRey;
        $("directo-rey").addEventListener("change", () => { estado.rey = $("directo-rey").checked; guardar(); });
        $("directo-casilla-rey").addEventListener("change", () => {
            const v = $("directo-casilla-rey").value.trim().toLowerCase();
            if (/^[a-h][1-8]$/.test(v)) { estado.casillaRey = v; guardar(); for (const x of tableros.values()) x.reyMostrado = false; }
            $("directo-casilla-rey").value = estado.casillaRey;
            casillaEnTextos();
        });
        $("directo-rey-form").addEventListener("submit", guardarPanel);
        $("directo-rey-cat").addEventListener("change", sugerirMesa);
        $("directo-rey-cerrar").addEventListener("click", cerrarPanel);
        $("directo-rey-panel").addEventListener("keydown", (ev) => { if (ev.key === "Escape") cerrarPanel(); });
        for (const b of document.querySelectorAll("[data-filtro]")) b.addEventListener("click", () => { filtro = b.dataset.filtro; pintarFiltros(); });
        $("directo-sonido").checked = estado.sonido;
        $("directo-sonido").addEventListener("change", () => { estado.sonido = $("directo-sonido").checked; guardar(); if (estado.sonido) sonar(); });
        $("btn-directo-cual").addEventListener("click", () => {
            identificar = !identificar;
            $("btn-directo-cual").setAttribute("aria-pressed", identificar ? "true" : "false");
            $("btn-directo-cual").textContent = identificar ? "Listo: dejar de buscar" : "¿Cuál es este tablero?";
            $("directo-cual-texto").textContent = identificar ? "Levanta una pieza del tablero que quieres encontrar: su fila se marca." : "";
            if (!identificar) for (const x of tableros.values()) if (x.fila) { x.fila.classList.remove("bg-accent-100", "dark:bg-brand-800"); delete x.fila.dataset.marcada; }
        });
        if (!navigator.serial) {
            $("btn-directo-puerto").disabled = true;
            $("directo-error").textContent = "Este navegador no puede usar puertos COM. Usa Chrome o Edge en la computadora.";
        }
        // Cambió una categoría, una ronda o Lichess (js/pareo-dgt.js): los
        // tableros pasan solos a la ronda nueva y se rehace la tabla solo si
        // cambió algo de lo que muestra (si no, quien está en un campo perdería
        // lo que escribe cada 30 segundos).
        let antes = "";
        let reconectado = false;
        // Los puertos se vuelven a abrir cuando js/pareo-dgt.js ya comprobó la
        // sesión y la licencia: con su primer aviso o, si ese aviso llegó antes
        // de que esta parte escuchara, al ver la página ya abierta.
        const arrancar = () => { if (!reconectado) { reconectado = true; reconectar(); } };
        if ($("app") && !$("app").classList.contains("hidden")) arrancar();
        document.addEventListener("pareo-dgt:cambio", () => {
            arrancar();
            const lista = API() ? API().torneos() : [];
            const ahora = lista.map((c) => { const r = API().ronda(c.tnr); return c.tnr + ":" + c.nombre + ":" + (r ? r.ronda + ":" + !!r.lichess + ":" + PareoDGT.firma(r.pareo) : ""); }).join("|");
            for (const t of tableros.values()) { alDia(t); despues(t); }
            // Llegaron resultados nuevos de chess-results: cada ronda donde
            // juegan tableros se vuelve a armar y se empuja si cambió algo. Solo
            // con un puerto conectado: sin tableros, esta sección no le manda
            // nada a Lichess (un pareo cambiado no se manda solo: ver «Pareo
            // para DGT»).
            if (puertos.length) for (const k of Object.keys(estado.juegos)) sucias.add(k);
            opcionesSala();
            pintarRetrasoSala();
            if (ahora !== antes) { antes = ahora; pintarTableros(); } else pintarEstado();
            empujar();
        });
        pintarCategorias();
        pintarEstado();
    });
})();

/*! rev bfb5bbb0d2d82f9f */
