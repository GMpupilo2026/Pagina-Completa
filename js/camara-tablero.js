/* El código de camara-tablero.html: la prueba de la cámara que lee un tablero
 * de verdad y anota las jugadas.
 *
 * Es una PRUEBA: sirve para medir qué tan bien se ven nuestros tableros con la
 * luz real de un salón antes de entrenar ningún modelo. Por eso no guarda nada
 * ni manda la imagen a ningún lado: todo pasa en el celular. Ver «La cámara que
 * lee el tablero» en docs/decisiones/juegos-y-torneos.md.
 *
 * Lo de calcular (homografía, lectura, jugadas) está en js/lector-tablero.js,
 * window.LectorTablero.
 */
(function () {
    "use strict";
    const { homografia, aplicar, ESQUINAS_TABLERO, INICIAL, muestras, calibrar, leer, leerDetalle, esperada, decidir, alcanzar, asentar, frentes, mezclarCal, cambiarCoronacion, deducirCoronacion, diferentes, casilla } = window.LectorTablero;
    /* ── La página ───────────────────────────────────────────────────────── */
    if (!document.getElementById("lienzo")) return;

    const D = window.DetectarTablero, V = window.PartidaEnVivo;
    /* El ancho al que se trabaja la imagen: con un tablero, 640; con dos, 960,
     * y con tres o cuatro, 1280, porque cada uno ocupa una parte y sus
     * casillas se ven más chicas. */
    const ANCHO = [640, 960, 1280, 1280];
    const CADA_MS = 200;        // cada cuánto se lee el tablero
    const QUIETA = 6;           // lecturas iguales seguidas para fiarse (~1,2 s)
    const NOMBRE = ["a1", "h1", "h8", "a8"];
    /* Varias cámaras en una computadora (camaras.html): cada una es esta
     * misma página en un cuadrito, con «?puesto=N&compacto=1». Lo que es de
     * cada cámara (su dispositivo, su mesa, su partida, su código) se guarda
     * aparte por puesto; el torneo y su código, en cambio, se comparten. */
    const parametros = new URLSearchParams(location.search);
    const PUESTO = (parametros.get("puesto") || "").replace(/[^0-9]/g, "").slice(0, 2);
    const delPuesto = (clave) => (PUESTO ? clave + "_p" + PUESTO : clave);
    if (parametros.get("compacto") === "1") document.documentElement.classList.add("camara-compacta");
    const GUARDADO = ["camara_vivo_codigo_v1", "camara_vivo_codigo_v1_2", "camara_vivo_codigo_v1_3", "camara_vivo_codigo_v1_4"].map(delPuesto);
    const PARTIDA = delPuesto("camara_partida_v1") + "_"; // + el número del tablero
    // Amarillo, celeste, rosado y verde limón; además se escribe el número.
    const COLOR = ["rgba(250, 204, 21, 0.9)", "rgba(34, 211, 238, 0.9)", "rgba(244, 114, 182, 0.9)", "rgba(163, 230, 53, 0.9)"];

    const $ = (id) => document.getElementById(id);
    const lienzo = $("lienzo"), ctx = lienzo.getContext("2d");
    /* La imagen tal cual llega, sin nada dibujado encima: de acá se lee. El
     * lienzo que se ve lleva la cuadrícula, las letras y las esquinas, y leer
     * de él confundiría la cuadrícula amarilla con las líneas del tablero. */
    const limpio = document.createElement("canvas"), cctx = limpio.getContext("2d", { willReadFrequently: true });
    const video = $("video");

    /* Lo de cada tablero va junto. Los otros (hasta cuatro) son opcionales:
     * con uno solo se lee mejor, y la página arranca así. */
    function nuevoTablero(i) {
        return {
            i, esquinas: [], h: null, cal: null, juego: new window.Chess(),
            recientes: [], quieta: null, lectura: null, ajustada: false,
            vivo: null, nombres: { blancas: "", negras: "" },
            resultadoMano: null, // el que se marcó con los botones (abandono, tiempo, tablas)
            // La hora de cada jugada (null si no se sabe: una partida cargada a
            // mano) y la de arranque: el tiempo de cada jugada y el retraso de
            // la transmisión salen de acá.
            inicio: Date.now(), horas: [], horaResultado: null,
            confirmadas: new Set(), // las coronaciones ya elegidas (por su índice en la historia)
            fotos: [], // las del tablero con cada resultado y cada aviso (ver tomarFoto)
            mano: 0,   // cuántas jugadas se escribieron a mano (va al informe de las cámaras de Pareo)
            restan: [], // lo que le quedaba en el reloj a cada uno después de cada jugada (si hubo reloj)
            manos: [], tapado: false, // para el VAR: cada vez que algo tapó o movió piezas (ver procesar)
            marcados: [], // para el VAR: los momentos que marcó el árbitro («Marcar este momento»)
            ciego: { color: "", propias: true, reloj: true }, ciegoUltimo: "", // un jugador ciego en la mesa
            relojMesa: null, relojLeido: {}, // el reloj de la mesa leído de la imagen
        };
    }
    let cuenta = null; // con la sesión abierta (en modo mesa no hay)
    let tableros = [nuevoTablero(0)];
    let activo = 0;
    const T = () => tableros[activo];

    let fuente = null;          // el <video> o la imagen de la foto
    let elegida = 0;            // la esquina que mueven las flechas
    let arrastre = -1;
    let ultimaMirada = 0;
    let fuenteVer = 0;          // cambia con cada imagen nueva: una lectura de la anterior no vale
    let pintarYa = true;        // hay algo nuevo que dibujar (ver dibujar)
    let ultimoCambio = 0;       // la última vez que cambió lo que se lee (ver leerTableros)
    let buscando = false;

    const es = (san) => (window.ComandosTablero ? window.ComandosTablero.jugadaParaMostrar(san) : san);
    const varios = () => tableros.length > 1;
    /* El resultado: el que dice el tablero (mate, ahogado) o, si no, el que se
     * marcó a mano. Una jugada nueva, «Deshacer» o una partida nueva lo borran. */
    const resultadoDe = (t) => V.resultadoSolo(t.juego) || t.resultadoMano;
    // Cuánto tardó cada jugada, en ms (null si no se sabe).
    const tiemposDe = (t) => t.horas.map((h, i) => { const antes = i ? t.horas[i - 1] : t.inicio; return h && antes ? h - antes : null; });
    const cual = (t) => (varios() ? "Tablero " + (t.i + 1) + ": " : "");

    let ultimoAviso = { texto: "", tipo: "" };
    function avisar(texto, tipo) {
        ultimoAviso = { texto, tipo: tipo || "" };
        const a = $("aviso");
        a.textContent = texto;
        a.className = "mb-4 rounded-xl px-4 py-3 text-sm " + (tipo === "error"
            ? "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300"
            : tipo === "bien" ? "bg-green-50 text-green-800 dark:bg-green-900/30 dark:text-green-200"
            : "bg-brand-100 text-brand-800 dark:bg-brand-800 dark:text-brand-100");
    }

    function pedirEsquina() {
        const t = T();
        avisar(cual(t) + (t.esquinas.length < 4
            ? (t.esquinas.length ? "Van " + t.esquinas.length + " de 4 esquinas. " : "Toca «Buscar el tablero» o marca tú las cuatro esquinas, en cualquier orden. ") + "Puedes dejar el dedo apretado y moverlo: la lupa muestra dónde cae."
            : t.cal ? "Leyendo el tablero. Haz las jugadas y espera a que se anoten."
            : "Listo. Ahora pon las piezas en la posición inicial y toca «Calibrar con la posición inicial». Las esquinas se pueden arrastrar."));
    }

    function botones() {
        const t = T();
        $("btn-esquinas").disabled = !fuente;
        $("btn-buscar").disabled = !fuente || buscando;
        $("btn-ajustar").disabled = !t.h;
        $("btn-calibrar").disabled = !t.h;
        $("btn-seguir").disabled = !t.h;
        $("btn-armado").disabled = !t.h;
        $("btn-ahorro").disabled = !fuente;
        // Cuántas esquinas lleva: verificar-camara-tablero.js comprueba que sus toques llegaron.
        lienzo.dataset.esquinas = String(t.esquinas.length);
    }

    function tamano(ancho, alto) {
        const w = ANCHO[tableros.length - 1];
        lienzo.width = limpio.width = w;
        lienzo.height = limpio.height = Math.round(w * alto / ancho);
    }

    function nuevaFuente(f, ancho, alto) {
        fuente = f; fuenteVer++;
        tamano(ancho, alto);
        for (const t of tableros) { t.esquinas = []; t.h = null; t.cal = null; t.recientes = []; t.quieta = null; t.lectura = null; t.ajustada = false; }
        botones();
        pedirEsquina();
    }
    const anchoFuente = () => (fuente instanceof HTMLImageElement ? fuente.naturalWidth : video.videoWidth || 640);
    const altoFuente = () => (fuente instanceof HTMLImageElement ? fuente.naturalHeight : video.videoHeight || 480);

    /* La cámara: la de atrás del celular por omisión, o la que se elija (una
     * computadora puede tener varias cámaras USB). Los nombres de las
     * cámaras el navegador solo los da después del primer permiso, así que
     * la lista se arma después de abrir una. La elegida se recuerda. */
    const CAMARA = delPuesto("camara_dispositivo_v1");
    async function abrirCamara(id, sola) {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            avisar("Este navegador no deja usar la cámara desde la página. Prueba con Chrome o Safari al día.", "error");
            return;
        }
        if (typeof id !== "string") { try { id = localStorage.getItem(CAMARA) || ""; } catch (e) { id = ""; } }
        /* Abrir la cámara tarda (el permiso, el celular ocupado): si mientras
         * tanto se eligió una foto o se soltó la cámara, este pedido ya no
         * vale. Antes la cámara llegaba tarde, le ganaba a la foto y borraba
         * las esquinas ya tocadas (en la mesa por QR, que la abre sola). */
        const pedido = ++pedidoCamara;
        const vigente = () => pedido === pedidoCamara;
        dejarVideo();
        if (video.srcObject) { video.srcObject.getTracks().forEach((x) => x.stop()); video.srcObject = null; }
        /* Lo justo: la imagen se trabaja a 640 (o 960 con dos tableros) y se
         * lee 5 veces por segundo, así que pedir 1920 a 30 imágenes por
         * segundo era hacerle decodificar al celular seis veces más de lo
         * que se usa. Todo «ideal»: si la cámara no lo da, da lo que tenga. */
        const justo = { width: { ideal: tableros.length > 2 ? 1920 : 1280 }, frameRate: { ideal: 10 } };
        const pedir = (conId) => navigator.mediaDevices.getUserMedia({ audio: false, video: conId
            ? Object.assign({ deviceId: { exact: conId } }, justo)
            : Object.assign({ facingMode: { ideal: "environment" } }, justo) });
        try {
            let flujo;
            try { flujo = await pedir(id); } catch (e) {
                if (!id || e.name === "NotAllowedError") throw e;
                flujo = await pedir(""); // la que se recordaba ya no está conectada
            }
            if (!vigente()) { flujo.getTracks().forEach((x) => x.stop()); return; }
            video.srcObject = flujo;
            await video.play();
            if (!vigente()) return; // quien lo dejó sin vigencia ya soltó el flujo
            mantenerEncendida();
            const pista = flujo.getVideoTracks()[0];
            const usada = pista && pista.getSettings ? pista.getSettings().deviceId || "" : "";
            try { if (usada) localStorage.setItem(CAMARA, usada); } catch (e) { /* sin almacenamiento */ }
            const misma = fuente === video && lienzo.width && video.videoWidth && Math.abs(lienzo.height / lienzo.width - video.videoHeight / video.videoWidth) < 0.01;
            if (!misma) nuevaFuente(video, video.videoWidth || 640, video.videoHeight || 480);
            else fuente = video;
            listarCamaras(usada);
            camaraAbierta = true; intentosCamara = 0; vigilarPista(flujo);
            if (varSi && grabador) grabador.empezar(flujo); // la que se volvió a abrir también: lo grabado antes sigue
            pintarVar();
            if (sola) avisar("La cámara volvió: sigue leyendo la partida.", "bien");
        } catch (e) {
            if (!vigente()) return;
            if (sola && !(e && e.name === "NotAllowedError")) { camaraCortada(); return; }
            avisar(e && e.name === "NotAllowedError"
                ? "No se dio permiso para usar la cámara. Actívalo en los permisos del sitio y vuelve a tocar «Abrir la cámara»."
                : "No se pudo abrir la cámara (" + (e && e.name || "error") + "). Si otra aplicación la está usando, ciérrala y vuelve a intentar.", "error");
        }
    }
    /* Que el celular no apague la pantalla a mitad de la partida: si se
     * apaga, la cámara se corta y la mesa deja de transmitir sin avisar.
     * El navegador suelta el pedido cuando la pestaña se esconde; al volver
     * se pide de nuevo. Si no lo deja (batería baja, navegador viejo), sigue
     * igual: el celular decide. */
    let pantalla = null;
    async function mantenerEncendida() {
        if (pantalla || !("wakeLock" in navigator) || !video.srcObject || document.visibilityState !== "visible") return;
        try {
            pantalla = await navigator.wakeLock.request("screen");
            $("pantalla-encendida").hidden = false;
            // Si el celular la suelta (batería baja, otra app), se vuelve a pedir.
            pantalla.addEventListener("release", () => { pantalla = null; setTimeout(mantenerEncendida, 1000); });
        } catch (e) { /* sin permiso: sigue igual */ }
    }
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") mantenerEncendida(); });

    /* ── Que no se caiga ────────────────────────────────────────────────
     * La cámara se recupera sola: si el video se corta (el celular la soltó,
     * otra app la tomó, se bloqueó la pantalla) o se queda congelado más de
     * 15 s, se vuelve a abrir, esperando cada vez más (1, 2, 4… hasta 30 s).
     * Lo mismo el canal de la transmisión (ver canalDe). Y antes de la ronda,
     * «¿Está lista esta mesa?»: lee las 64, hay luz, hay batería, transmite y
     * la pantalla no se apaga; en un torneo eso y la batería le llegan a
     * Pareo con un latido cada 30 s, que también le dice que la cámara sigue
     * viva aunque nadie mueva. */
    let camaraAbierta = false, intentosCamara = 0, reabriendo = null, pedidoCamara = 0;
    const espera = (n) => Math.min(30000, 1000 * 2 ** n);
    function vigilarPista(flujo) {
        const pista = flujo && flujo.getVideoTracks()[0];
        if (pista) pista.addEventListener("ended", () => { if (video.srcObject === flujo) camaraCortada(); });
    }
    function camaraCortada() {
        if (reabriendo || !camaraAbierta) return;
        const ms = espera(intentosCamara++);
        avisar("Se cortó la cámara: la vuelvo a abrir en " + Math.round(ms / 1000) + " s. No muevas el celular.", "error");
        reabriendo = setTimeout(() => { reabriendo = null; abrirCamara(undefined, true); }, ms);
    }
    // El video congelado (no avanza) o en pausa: se despierta, y si no, se vuelve a abrir.
    let tiempoVideo = -1, quietoVideo = 0;
    setInterval(() => {
        if (!camaraAbierta || !video.srcObject || document.visibilityState !== "visible" || reabriendo) { quietoVideo = 0; return; }
        if (video.paused) video.play().catch(() => {});
        const vivo = video.srcObject.getVideoTracks().some((x) => x.readyState === "live");
        quietoVideo = vivo && video.currentTime !== tiempoVideo ? 0 : quietoVideo + 1;
        tiempoVideo = video.currentTime;
        if (quietoVideo >= 3) { quietoVideo = 0; camaraCortada(); }
    }, 5000);
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && camaraAbierta && video.srcObject && !video.srcObject.getVideoTracks().some((x) => x.readyState === "live")) camaraCortada();
    });

    // La batería (Chrome en Android; en otros, no se sabe y no se dice nada).
    let bateria = null, bateriaBajaDicha = false;
    if (navigator.getBattery) {
        navigator.getBattery().then((b) => {
            const leerla = () => { bateria = { nivel: Math.round(b.level * 100), cargando: !!b.charging }; pintarBateria(); };
            leerla();
            b.addEventListener("levelchange", leerla);
            b.addEventListener("chargingchange", leerla);
        }).catch(() => { /* sin dato */ });
    }
    const bateriaBaja = () => !!(bateria && !bateria.cargando && bateria.nivel < 20);
    function pintarBateria() {
        const baja = bateriaBaja();
        $("bateria-aviso").hidden = !baja;
        if (baja) $("bateria-aviso").textContent = "🔋 Batería baja (" + bateria.nivel + " %): conecta el cargador. Si el celular se apaga, esta mesa deja de leer y de transmitir.";
        if (baja && !bateriaBajaDicha) avisar("Batería baja (" + bateria.nivel + " %): conecta el cargador.", "error");
        bateriaBajaDicha = baja;
        revisarLista();
    }

    // «¿Está lista esta mesa?»: lo que hay que mirar antes de la ronda, escrito.
    function listaDe(t) {
        if (!t.cal || !t.lectura) return null;
        const items = [];
        const bien = 64 - diferentes(t.lectura, esperada(t.juego)).length;
        items.push(bien === 64 ? { ok: true, k: "lectura", txt: "Lee las 64 casillas." } : { ok: false, k: "lectura", txt: "Lee " + bien + " de 64: revisa que la cuadrícula calce y que las piezas estén en su lugar." });
        items.push(t.luz === "poca" ? { ok: false, k: "luz", txt: "Poca luz: acerca una lámpara o cambia la mesa de lugar." } : { ok: true, k: "luz", txt: "Luz suficiente." });
        if (bateria) items.push(bateria.cargando || bateria.nivel >= 30 ? { ok: true, k: "bateria", txt: "Batería: " + bateria.nivel + " %" + (bateria.cargando ? ", cargando." : ".") } : { ok: false, k: "bateria", txt: "Batería baja (" + bateria.nivel + " %): conecta el cargador antes de la ronda." });
        if (t.vivo || t.mesa) items.push(t.vivo && !sinRed() ? { ok: true, k: "senal", txt: "Transmite." } : { ok: false, k: "senal", txt: t.vivo ? "Sin señal: la partida se guarda en el celular hasta que vuelva." : "No transmite: toca «Transmitir en vivo»." });
        if ("wakeLock" in navigator && camaraAbierta) items.push(pantalla ? { ok: true, k: "pantalla", txt: "La pantalla no se apaga." } : { ok: false, k: "pantalla", txt: "La pantalla se puede apagar: tócala para que vuelva a quedar encendida." });
        return { ok: items.every((x) => x.ok), faltan: items.filter((x) => !x.ok).map((x) => x.k), items };
    }
    let listaAntes = "";
    function revisarLista() {
        const t = T(), l = listaDe(t);
        $("lista-caja").hidden = !l;
        if (l) {
            $("lista-titulo").textContent = l.ok ? "✅ Esta mesa está lista." : "⚠️ Revisar antes de la ronda (" + l.faltan.length + (l.faltan.length === 1 ? " cosa)." : " cosas).");
            const ul = $("lista-items");
            ul.textContent = "";
            for (const x of l.items) { const li = document.createElement("li"); li.textContent = (x.ok ? "✅ " : "⚠️ ") + x.txt; ul.append(li); }
        }
        // Si cambió algo, Pareo se entera ya, sin esperar el próximo latido.
        const clave = JSON.stringify([l && l.faltan, bateria]);
        if (clave !== listaAntes) { listaAntes = clave; for (const o of tableros) latir(o); }
    }
    setInterval(revisarLista, 3000);
    function latir(t) {
        const canal = t.vivo && canales.get(t.vivo.codigo), donde = dondeDe(t);
        if (!canal || !donde || !donde.torneo || estadoCanal !== "SUBSCRIBED") return;
        const l = listaDe(t);
        canal.send({ type: "broadcast", event: "latido", payload: { v: 1, torneo: donde.torneo, ronda: donde.ronda, mesa: donde.mesa, tablero: donde.tablero || undefined,
            bateria: bateria ? { nivel: bateria.nivel, cargando: bateria.cargando } : null, lista: l ? { ok: l.ok, faltan: l.faltan } : null, t: Date.now() } });
    }
    setInterval(() => { for (const t of tableros) latir(t); }, 30000);

    /* «Ahorrar batería»: la pantalla tiene que quedar encendida (si se apaga,
     * se corta la cámara), pero no tiene por qué mostrar nada: queda en negro,
     * con la mesa y cómo va en letra grande, y deja de dibujar la imagen. La
     * cámara sigue leyendo y transmitiendo. En modo mesa se enciende sola a
     * los 2 minutos sin tocar nada, ya calibrada y transmitiendo. Si la
     * cámara necesita a alguien (una jugada dudosa, un error), se apaga sola. */
    let ahorro = false, quietoDesde = performance.now();
    const SOLO_MS = 120000;
    function ahorrar(si) {
        if (ahorro === si) return;
        ahorro = si;
        const a = $("ahorro");
        a.classList.toggle("hidden", !si);
        a.classList.toggle("flex", si);
        if (si) { pintarAhorro(); a.focus(); }
        else { pintarYa = true; quietoDesde = performance.now(); $("btn-ahorro").focus(); }
    }
    function pintarAhorro() {
        const t = T(), n = t.juego.history().length;
        $("ahorro-titulo").textContent = (t.mesa ? lugarDe(t) : "Cámara") + " · " + (!t.vivo ? "sin transmitir" : sinRed() ? "sin conexión, guardando" : "transmitiendo");
        $("ahorro-estado").textContent = (n === 1 ? "1 jugada anotada" : n + " jugadas anotadas") + (n ? ". " + V.comoVa(t.juego) : ".");
    }
    $("btn-ahorro").addEventListener("click", () => ahorrar(true));
    $("ahorro").addEventListener("click", () => ahorrar(false));
    for (const ev of ["pointerdown", "keydown"]) document.addEventListener(ev, () => { quietoDesde = performance.now(); }, true);
    setInterval(() => {
        const necesita = !$("dudas").hidden || ultimoAviso.tipo === "error";
        if (ahorro) { if (necesita) ahorrar(false); else pintarAhorro(); return; }
        const t = T();
        if (document.documentElement.classList.contains("camara-mesa") && fuente && t.cal && t.vivo && !necesita
            && performance.now() - quietoDesde > SOLO_MS) ahorrar(true);
    }, 1000);

    async function listarCamaras(usada) {
        let todas = [];
        try { todas = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput"); } catch (e) { /* sin lista */ }
        const sel = $("camara-elegir");
        sel.textContent = "";
        todas.forEach((d, i) => {
            const o = document.createElement("option");
            o.value = d.deviceId;
            o.textContent = d.label || "Cámara " + (i + 1);
            sel.append(o);
        });
        sel.value = usada || "";
        $("camara-elegir-caja").hidden = todas.length < 2;
    }

    /* Cuántas fotos ya terminaron de cargar: la foto se lee aparte (onload) y
     * una que llega después de tocar las esquinas las borra. Quien la sube
     * desde afuera (verificar-camara-tablero.js) espera este número. */
    let fotosListas = 0;
    const fotoLista = () => { lienzo.dataset.fotos = String(++fotosListas); };

    function usarFoto(archivo) {
        if (!archivo) return;
        const img = new Image();
        img.onload = () => {
            soltarCamara(); dejarVideo();
            /* Otra foto del mismo tamaño, tomada desde el mismo lugar: se
             * conservan las esquinas, la calibración y la partida. Así se
             * prueba una partida foto a foto, sin cámara en vivo. */
            if (fuente instanceof HTMLImageElement && fuente.naturalWidth === img.naturalWidth && fuente.naturalHeight === img.naturalHeight) {
                fuente = img; fuenteVer++;
                for (const t of tableros) t.recientes = [];
                fotoLista();
                return;
            }
            nuevaFuente(img, img.naturalWidth, img.naturalHeight);
            fotoLista();
        };
        img.onerror = () => avisar("No se pudo abrir esa foto. Prueba con otra en JPG o PNG.", "error");
        img.src = URL.createObjectURL(archivo);
    }

    function rehacerHomografia(t) {
        t = t || T();
        pintarYa = true; ultimoCambio = performance.now();
        t.h = t.esquinas.length === 4 ? homografia(ESQUINAS_TABLERO, t.esquinas) : null;
        t.recientes = []; t.quieta = null;
        botones();
    }

    /* ── Más de un tablero (opcional, hasta cuatro) ──────────────────────
     * Con más tableros, la imagen se trabaja más grande y las esquinas de
     * los que ya estaban se agrandan con ella: su calibración sigue valiendo
     * (lo que se mide es la luz de cada casilla, no su tamaño). */
    function cambiarCantidad(n) {
        n = Math.max(1, Math.min(4, Number(n) || 1));
        const antes = tableros.length, f = ANCHO[n - 1] / lienzo.width;
        while (tableros.length < n) tableros.push(cargarCiego(nuevoTablero(tableros.length)));
        // El elegido primero: parar la transmisión pinta el tablero elegido, y tiene que existir.
        activo = Math.min(activo, n - 1);
        while (tableros.length > n) pararVivo(tableros.pop());
        if (fuente) {
            tamano(anchoFuente(), altoFuente());
            for (const t of tableros) {
                t.esquinas = t.esquinas.map(([x, y]) => [x * f, y * f]);
                const cal = t.cal;
                rehacerHomografia(t);
                t.cal = cal;
            }
        }
        document.querySelectorAll("[data-tablero]").forEach((b) => { b.hidden = Number(b.dataset.tablero) >= n; });
        $("pestanas").hidden = n === 1;
        $("cuantos-tableros").value = String(n);
        // El primero nuevo, para ubicarlo; si se sacaron, el que quede más cerca.
        elegirTablero(n > antes ? antes : Math.min(activo, n - 1));
        if (n > antes) avisar((n === 2 ? "Segundo tablero encendido." : n + " tableros.") + " Con varios, cada casilla se ve más chica: lo más confiable sigue siendo un celular por tablero, desde arriba. " + (fuente ? "Ahora busca o marca el tablero " + (antes + 1) + "." : ""));
    }

    function elegirTablero(i) {
        activo = i;
        $("dudas").hidden = true;
        elegida = 0;
        document.querySelectorAll("[data-tablero]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.tablero) === i)));
        $("t-tablero-cual").textContent = varios() ? " (tablero " + (i + 1) + ")" : "";
        $("vivo-blancas").value = T().nombres.blancas;
        $("vivo-negras").value = T().nombres.negras;
        pintarPartida();
        pintarVivo();
        pintarTorneo();
        pintarCiego();
        pintarRelojLeido();
        pintarReloj();
        botones();
        $("acierto").textContent = T().lectura ? (64 - diferentes(T().lectura, esperada(T().juego)).length) + " de 64" : "—";
    }

    function imagenGris() {
        cctx.drawImage(fuente, 0, 0, limpio.width, limpio.height);
        return D.gris(cctx.getImageData(0, 0, limpio.width, limpio.height).data, limpio.width, limpio.height);
    }

    /* Las esquinas puestas a ojo se corren solas hasta donde calzan las líneas
     * del tablero. Si no mejora, se quedan donde estaban. */
    function ajustarEsquinas(silencioso) {
        const t = T();
        if (t.esquinas.length !== 4 || !fuente) return;
        const img = imagenGris();
        const antes = D.ordenar(t.esquinas);
        const r = D.ajustar(img, antes);
        if (r.puntaje >= D.puntaje(img, antes, D.FINO)) {
            t.esquinas = r.esquinas;
            t.cal = null;
            rehacerHomografia(t);
        }
        const bien = D.hayTablero(r);
        if (!silencioso) avisar(cual(t) + (bien
            ? "Esquinas ajustadas a las líneas del tablero. Revisa que la cuadrícula calce y, con las piezas en la posición inicial, toca «Calibrar»."
            : "Las esquinas se corrieron lo que se pudo, pero las líneas del tablero se ven poco. Revisa la cuadrícula; si no calza, arrastra las esquinas."), bien ? "bien" : "error");
    }

    async function buscarTablero() {
        if (!fuente || buscando) return;
        const t = T();
        buscando = true;
        botones();
        avisar(cual(t) + "Buscando el tablero… 0 %");
        try {
            // El otro tablero, si ya está, se tapa: si no, lo volvería a encontrar.
            const excluir = tableros.filter((o) => o !== t && o.h).map((o) => o.esquinas);
            const r = await D.buscar(imagenGris(), (f) => avisar(cual(t) + "Buscando el tablero… " + Math.round(f * 100) + " %"), { excluir });
            if (!r) {
                avisar(cual(t) + "No encontré el tablero. Pon el celular más encima del tablero, con buena luz y el tablero entero en la imagen, o marca tú las cuatro esquinas.", "error");
                return;
            }
            t.esquinas = r.esquinas;
            t.ajustada = true;
            t.cal = null;
            rehacerHomografia(t);
            avisar(cual(t) + "Encontré el tablero. Revisa que la cuadrícula calce con las casillas (si no, arrastra las esquinas) y, con las piezas en la posición inicial, toca «Calibrar».", "bien");
        } finally {
            buscando = false;
            botones();
        }
    }

    function punto(e) {
        const r = lienzo.getBoundingClientRect();
        return [(e.clientX - r.left) * lienzo.width / r.width, (e.clientY - r.top) * lienzo.height / r.height];
    }

    /* Tocar pone una esquina nueva del tablero elegido (o agarra la más
     * cercana) y, con el dedo apretado, se mueve con la lupa. Al soltar la
     * cuarta, se ajustan solas. */
    lienzo.addEventListener("pointerdown", (e) => {
        if (!fuente) return;
        // Marcando el reloj de la mesa: se arrastra un rectángulo.
        if (marcandoReloj) {
            marcandoReloj.desde = marcandoReloj.hasta = punto(e);
            try { lienzo.setPointerCapture(e.pointerId); } catch (x) { /* el puntero ya se soltó */ }
            return;
        }
        const t = T(), p = punto(e);
        let mejor = -1, dist = 40 * lienzo.width / lienzo.getBoundingClientRect().width;
        t.esquinas.forEach((q, i) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < dist) { dist = d; mejor = i; } });
        if (mejor < 0 && t.esquinas.length < 4) { t.esquinas.push(p); mejor = t.esquinas.length - 1; rehacerHomografia(t); }
        if (mejor < 0) return;
        arrastre = mejor; elegida = mejor;
        try { lienzo.setPointerCapture(e.pointerId); } catch (x) { /* el puntero ya se soltó */ }
    });
    lienzo.addEventListener("pointermove", (e) => {
        if (marcandoReloj && marcandoReloj.desde) { marcandoReloj.hasta = punto(e); pintarYa = true; return; }
        if (arrastre < 0) return;
        const t = T();
        t.esquinas[arrastre] = punto(e);
        t.cal = null;
        rehacerHomografia(t);
    });
    lienzo.addEventListener("pointerup", () => {
        if (marcandoReloj && marcandoReloj.desde) {
            const [a, b] = [marcandoReloj.desde, marcandoReloj.hasta], t = T();
            const r = { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) };
            pintarYa = true;
            if (r.w < 10 || r.h < 6) { marcandoReloj.desde = null; avisar(cual(t) + "Ese rectángulo es muy chico: arrastra el dedo de una esquina del tiempo a la otra.", "error"); return; }
            t.relojMesa[marcandoReloj.color] = r;
            if (marcandoReloj.color === "w") { pedirReloj("b"); return; }
            marcandoReloj = null;
            avisar(cual(t) + "Listo: el reloj de la mesa se lee cada segundo. Revisa abajo del reloj que los dos tiempos coincidan con los de la mesa.", "bien");
            leerRelojMesa();
            return;
        }
        if (arrastre < 0) return;
        arrastre = -1;
        const t = T();
        if (t.esquinas.length === 4 && !t.h) return;
        if (t.esquinas.length === 4 && !t.cal && !t.ajustada) {
            t.ajustada = true; // solo la primera vez: después manda quien arrastra
            ajustarEsquinas(true);
        }
        pedirEsquina();
    });
    lienzo.addEventListener("keydown", (e) => {
        const t = T();
        if (/^[1-4]$/.test(e.key) && t.esquinas.length > Number(e.key) - 1) { elegida = Number(e.key) - 1; e.preventDefault(); return; }
        const paso = e.shiftKey ? 10 : 2;
        const mov = { ArrowLeft: [-paso, 0], ArrowRight: [paso, 0], ArrowUp: [0, -paso], ArrowDown: [0, paso] }[e.key];
        if (!mov || !t.esquinas[elegida]) return;
        e.preventDefault();
        t.esquinas[elegida] = [t.esquinas[elegida][0] + mov[0], t.esquinas[elegida][1] + mov[1]];
        t.cal = null;
        rehacerHomografia(t);
    });

    /* Calibrar también decide cuál esquina es a1: prueba las cuatro maneras
     * de girar el tablero y se queda con la que mejor ve la posición que se
     * sabe que hay. Las piezas blancas tienen que ser las CLARAS: si no, el
     * tablero está dado vuelta (con media vuelta, la posición inicial también
     * se lee perfecta). Si ya había un a1, a igualdad gana el giro que lo deja
     * más cerca: la cámara se movió, no se dio vuelta el tablero.
     *
     * `sabida` es la posición en 64 letras: la inicial para empezar una
     * partida, la de la partida para seguirla después de mover la cámara.
     * Devuelve cuántas casillas lee bien, o null si no alcanza. */
    function calibrarCon(t, sabida) {
        const mejor = buscarGiro(t, sabida);
        if (mejor === null) return null;
        if (!mejor || mejor.bien < 48 || !mejor.claras) return mejor ? -mejor.bien - 1 : null;
        t.esquinas = mejor.q; t.h = mejor.hk; t.cal = mejor.c; t.a1 = mejor.q[0].slice();
        t.recientes = []; t.quieta = null;
        t.patron = patronDe(t);
        t.luz = luzDe(muestrasDe(t));
        pintarEquipo();
        return mejor.bien;
    }
    /* Qué tan bien calza el patrón de ajedrez con la cuadrícula de ahora
     * (`DetectarTablero.puntaje`). Se guarda al calibrar (`t.patron`) y dice
     * después si el tablero o la cámara SE MOVIERON: si las líneas siguen
     * donde estaban, lo que no calza son piezas o manos, no la cuadrícula.
     * Sin esto (22/11, en un torneo: «se vuelve loca al buscar el tablero»),
     * cinco jugadas de atraso —diez casillas distintas— se tomaban por «la
     * cámara se movió»: con cada jugada nueva se buscaba el tablero en toda
     * la imagen y se volvía a calibrar con una posición que ya no era. */
    function patronDe(t, img) {
        if (!fuente || t.esquinas.length !== 4) return null;
        return D.puntaje(img || imagenGris(), t.esquinas, D.FINO);
    }
    // ¿El patrón ya no calza con la cuadrícula? `cuanto`: qué parte del de
    // la calibración tiene que quedar para decir que no se movió.
    function seMovio(t, cuanto, img) {
        if (!(t.patron > 0)) return true; // no se sabe (una calibración vieja): como antes
        const p = patronDe(t, img);
        return p === null || p < cuanto * t.patron;
    }
    // Cuál de los cuatro giros de las esquinas explica mejor la posición
    // sabida, con su calibración y su lectura. null si no hay esquinas.
    function buscarGiro(t, sabida) {
        if (t.esquinas.length !== 4) return null;
        cctx.drawImage(fuente, 0, 0, limpio.width, limpio.height);
        const pix = cctx.getImageData(0, 0, limpio.width, limpio.height).data;
        const base = D.ordenar(t.esquinas);
        const hayDos = sabida.includes("B") && sabida.includes("N");
        let mejor = null;
        for (let k = 0; k < 4; k++) {
            const q = D.girar(base, k), hk = homografia(ESQUINAS_TABLERO, q);
            if (!hk) continue;
            const todas = muestras(pix, limpio.width, limpio.height, hk);
            const c = calibrar(todas, sabida), lectura = asentar(leer(todas, c), sabida);
            const bien = 64 - diferentes(lectura, sabida).length;
            const claras = !hayDos || (c.blanca[true] + c.blanca[false]) - (c.negra[true] + c.negra[false]) > 0;
            const cerca = t.a1 ? Math.hypot(q[0][0] - t.a1[0], q[0][1] - t.a1[1]) / 1e4 : 0;
            const valor = bien + (claras ? 0.5 : 0) - cerca;
            if (!mejor || valor > mejor.valor) mejor = { valor, bien, q, hk, c, claras, lectura };
        }
        return mejor || false;
    }

    /* «¿Está bien armada?»: lo que ve la cámara contra la posición que
     * debería haber (la de la partida, o la inicial si no hay jugadas), casilla
     * por casilla, con el nombre de la pieza que falta o sobra. Sirve antes de
     * seguir una partida aplazada o de calibrar: dice qué arreglar. Con la
     * cámara ya calibrada se usa su calibración; si no, se calibra un momento
     * con esa misma posición (el giro que mejor la explica), sin quedarse con
     * nada. */
    const NOMBRES = { p: "peón", n: "caballo", b: "alfil", r: "torre", q: "dama", k: "rey" };
    const GENERO = { p: "el", n: "el", b: "el", r: "la", q: "la", k: "el" };
    function revisarArmado(t, juego) {
        const sabida = esperada(juego);
        let lectura = null;
        if (t.cal && t.h) { const todas = muestrasDe(t); lectura = asentar(leer(todas, t.cal), sabida); }
        else { const g = buscarGiro(t, sabida); lectura = g ? g.lectura : null; }
        if (!lectura) return null;
        return diferencias(lectura, juego);
    }
    // Lo que ve la cámara contra la posición de `juego`, casilla por casilla.
    function diferencias(lectura, juego) {
        const color = (l) => (l === "B" ? "blanca" : "negra");
        return diferentes(lectura, esperada(juego)).map((cas) => {
            const k = (Number(cas[1]) - 1) * 8 + "abcdefgh".indexOf(cas[0]);
            const p = juego.get(cas), hay = lectura[k];
            if (p && hay === ".") return "falta " + GENERO[p.type] + " " + NOMBRES[p.type] + " " + (p.color === "w" ? "blanc" : "negr") + (GENERO[p.type] === "la" ? "a" : "o") + " en " + cas;
            if (!p) return "sobra una pieza " + color(hay) + " en " + cas;
            return "en " + cas + " hay una pieza " + color(hay) + " y debería ser " + (p.color === "w" ? "blanca" : "negra") + " (" + GENERO[p.type] + " " + NOMBRES[p.type] + ")";
        });
    }
    function decirArmado() {
        const t = T();
        const lista = revisarArmado(t, t.juego);
        const caja = $("armado-lista");
        caja.textContent = "";
        if (!lista) { avisar(cual(t) + "Primero busca el tablero o marca sus esquinas.", "error"); return; }
        if (!lista.length) { avisar(cual(t) + "Está bien armada: las 64 casillas calzan con la posición del tablero de la derecha.", "bien"); return; }
        lista.slice(0, 12).forEach((x) => { const li = document.createElement("li"); li.textContent = x[0].toUpperCase() + x.slice(1) + "."; caja.append(li); });
        avisar(cual(t) + "No está bien armada: " + (lista.length === 1 ? "hay una casilla" : "hay " + lista.length + " casillas") + " que no calzan. Arréglalas y vuelve a revisar.", "error");
    }

    function hacerCalibrar() {
        const t = T();
        const bien = calibrarCon(t, INICIAL);
        if (bien === null || bien < 0) {
            avisar(cual(t) + "Con estas esquinas no se ve una posición inicial (" + (bien === null ? 0 : -bien - 1) + " de 64 casillas). Revisa que la cuadrícula calce y que estén todas las piezas en su lugar.", "error");
            return false;
        }
        t.juego = new window.Chess();
        t.resultadoMano = null; t.confirmadas = new Set(); t.mano = 0; t.reloj = null; t.dudas = 0; t.ilegales = 0;
        t.inicio = horaPartida(); t.horas = []; t.horaResultado = null; t.manos = []; t.tapado = false;
        if (torneo) { t.ronda = ultimaRonda(); pintarTorneo(); } // la partida nueva es de la ronda de ahora
        partidaCambio(t);
        avisar(cual(t) + "Calibrado: lee bien " + bien + " de 64 casillas en la posición inicial. Ya puedes jugar.", "bien");
        return true;
    }

    /* Seguir la partida que ya está anotada (o la posición que se cargó),
     * después de mover la cámara o de volver a abrir la página: las piezas
     * tienen que estar como en el tablero digital. No se pierde nada. */
    function seguirPartida() {
        const t = T();
        const bien = calibrarCon(t, esperada(t.juego));
        if (bien === null || bien < 0) {
            avisar(cual(t) + "Con estas esquinas no se ve la posición del tablero digital (" + (bien === null ? 0 : -bien - 1) + " de 64 casillas). Revisa que la cuadrícula calce y que las piezas estén como a la derecha.", "error");
            return;
        }
        pintarPartida();
        avisar(cual(t) + "Listo, sigo con la partida: lee bien " + bien + " de 64 casillas. " + V.comoVa(t.juego), "bien");
    }

    /* Si la cámara se movió un poco (un golpe al trípode), casi todo deja de
     * calzar de golpe. Se intenta solo: correr las esquinas a las líneas y
     * volver a calibrar con la partida. Si no alcanza, se dice qué hacer. */
    function recuperar(t) {
        if (!fuente || t.esquinas.length !== 4) return false;
        const img = imagenGris();
        const r = D.ajustar(img, D.ordenar(t.esquinas));
        if (!D.hayTablero(r)) return false;
        const antes = { esquinas: t.esquinas, h: t.h, cal: t.cal };
        t.esquinas = r.esquinas;
        const bien = calibrarCon(t, esperada(t.juego));
        if (bien === null || bien < 56) { Object.assign(t, antes); return false; }
        return true;
    }

    /* El tablero se corrió un poco (un roce, la mesa que se mueve): la
     * cuadrícula lo sigue sola, sin esperar a que todo esté quieto y sin
     * volver a calibrar los colores. Se mira cuando la lectura no calza con
     * la partida en 3 casillas o más (cada SEGUIR_MS como mucho), y la
     * cuadrícula nueva solo se acepta si con ella se lee claramente mejor la
     * partida anotada: una mano encima o una jugada a medias no la corren. */
    const SEGUIR_MS = 1200;
    // Devuelve cuánto se corrió, en casillas (0 si no se tocó nada).
    function seguirTablero(t, forzar, ahora) {
        if (!fuente || !t.h || !t.cal || t.esquinas.length !== 4 || buscando) return 0;
        ahora = ahora || performance.now();
        if (!forzar && ahora - (t.seguido || 0) < SEGUIR_MS) return 0;
        t.seguido = ahora;
        const W = limpio.width, H = limpio.height;
        cctx.drawImage(fuente, 0, 0, W, H);
        const pix = cctx.getImageData(0, 0, W, H).data;
        const img = D.gris(pix, W, H);
        if (!seMovio(t, 0.97, img)) return 0;
        const r = D.seguir(img, t.esquinas);
        const corrida = Math.max(...r.esquinas.map((p, k) => Math.hypot(p[0] - t.esquinas[k][0], p[1] - t.esquinas[k][1])));
        if (!(corrida >= 1)) return 0;
        const hk = homografia(ESQUINAS_TABLERO, r.esquinas);
        if (!hk) return 0;
        const sabida = esperada(t.juego);
        const bien = (h) => 64 - diferentes(leer(muestras(pix, W, H, h), t.cal), sabida).length;
        const antes = bien(t.h), despues = bien(hk);
        if (despues < 56 || despues < antes + 2) return 0;
        const e = t.esquinas, casilla = Math.max(1, Math.hypot(e[1][0] - e[0][0], e[1][1] - e[0][1]) / 8);
        t.esquinas = r.esquinas;
        t.a1 = r.esquinas[0].slice();
        rehacerHomografia(t);
        t.patron = Math.max(t.patron || 0, patronDe(t, img) || 0);
        gasto.seguidas++;
        return corrida / casilla;
    }

    /* Se corrió mucho (la cámara se cayó o el tablero quedó en otro lado):
     * se busca el tablero en toda la imagen, solo, y se sigue con la partida
     * anotada. Si no aparece, se dice qué hacer; lo anotado no se pierde. */
    async function buscarSolo(t) {
        if (!fuente || buscando) return;
        buscando = true;
        botones();
        avisar(cual(t) + "Parece que la cámara se movió: buscando el tablero…");
        let listo = false;
        try {
            const excluir = tableros.filter((o) => o !== t && o.h).map((o) => o.esquinas);
            const r = await D.buscar(imagenGris(), null, { excluir });
            if (r) {
                const antes = { esquinas: t.esquinas, h: t.h, cal: t.cal, a1: t.a1 };
                t.esquinas = r.esquinas;
                rehacerHomografia(t);
                const bien = calibrarCon(t, esperada(t.juego));
                if (bien === null || bien < 56) { Object.assign(t, antes); rehacerHomografia(t); } else listo = true;
            }
        } catch (e) { /* se dice abajo qué hacer */ } finally {
            buscando = false;
            botones();
        }
        if (listo) { pintarPartida(); avisar(cual(t) + "La cámara se movió: encontré el tablero otra vez y la partida sigue.", "bien"); return; }
        avisar(cual(t) + "Parece que la cámara se movió. Toca «Buscar el tablero» (o marca las esquinas) y después «Seguir con esta partida»: no se pierde nada de lo anotado.", "error");
    }

    /* Lo que cambia la partida: se pinta, se transmite y se guarda en el
     * celular (si la página se recarga, se ofrece seguirla). */
    function partidaCambio(t) {
        const r = resultadoDe(t);
        const termino = r && !t.horaResultado;
        if (termino) t.horaResultado = horaPartida();
        if (!r) t.horaResultado = null;
        if (termino) decirCiego(t, V.textoResultado(r));
        if (t === T()) pintarPartida();
        enviarVivo(t);
        if (distancia && distancia.t === t) enviarDistancia(t);
        if (termino) tomarFoto(t, t.finPor || "resultado");
        if (r) anotarLectura(t);
        try {
            localStorage.setItem(PARTIDA + t.i, V.pgn(t.juego, r));
            localStorage.setItem(PARTIDA + t.i + "_horas", JSON.stringify({ inicio: t.inicio, horas: t.horas }));
        } catch (e) { /* sin almacenamiento */ }
    }

    function anotar(t, jugadas) {
        t.resultadoMano = null; // si se siguió jugando, no había terminado
        const colocando = t.guion && t.guion.colocando;
        if (!colocando) gastarReloj(t);
        const movidas = [];
        jugadas.forEach((x) => {
            const m = t.juego.move(x);
            t.horas.push(horaPartida());
            if (m) movidas.push(m);
            if (m && t.reloj && !t.reloj.bandera && !t.reloj.leido && !colocando) t.reloj[m.color] += t.reloj.inc;
            const r = relojAhora(t);
            t.restan[t.horas.length - 1] = r ? { w: r.w, b: r.b } : null;
        });
        if (t.reloj && !t.reloj.leido) t.reloj.corre = t.juego.game_over() ? null : t.juego.turn();
        t.recientes = [];
        t.pregunta = null;
        $("dudas").hidden = true;
        partidaCambio(t);
        const corona = jugadas.some((x) => /=Q/.test(x));
        guardarMuestra(t);
        ciegoJugadas(t, movidas);
        const tablas = V.reglaDeTablas(t.juego);
        const alArbitro = tablas && alertarArbitro(t, tablas);
        if (tablas) tomarFoto(t, tablas);
        avisar(cual(t) + (jugadas.length > 2 ? "Se escaparon " + (jugadas.length - 1) + " jugadas: se anotaron " + jugadas.map(es).join(", ") + ". La posición es la del tablero, pero el orden de las que se escaparon puede no ser el que se jugó: revísalo con la planilla"
            : jugadas.length === 2 ? "Se escapó una jugada: se anotaron " + jugadas.map(es).join(" y ") : "Se anotó " + es(jugadas[0])) + "." + (corona ? " Coronó: se anotó dama. Si fue otra pieza, elígela abajo; si se mueve como caballo, se corrige sola." : "")
            + (tablas ? " " + TABLAS[tablas] + (alArbitro ? " Se le avisó al árbitro." : "") : ""), "bien");
    }
    /* ── El reloj de la partida ──────────────────────────────────────────
     * Opcional: lo empieza la persona con el ritmo (minutos + incremento) y
     * cambia solo con cada jugada que anota la cámara: a quien movió se le
     * resta lo que pensó y se le suma el incremento. Se cuenta con la hora del
     * aparato (Date.now), lo mismo que el tiempo de cada jugada. Si a alguien
     * se le cae la bandera, se marca el resultado (tablas si el otro ya no
     * puede dar mate) y lo confirma el árbitro. Quien mira recibe los dos
     * tiempos con cada envío (no con retraso: delataría el tiempo de ahora). */
    function gastarReloj(t) {
        const r = t.reloj, ahora = Date.now();
        if (r && r.leido) return; // lo lleva el reloj de la mesa
        if (r && r.corre && !r.pausa && !r.bandera && !resultadoDe(t)) r[r.corre] = Math.max(0, r[r.corre] - (ahora - r.desde));
        if (r) r.desde = ahora;
    }
    function relojAhora(t) {
        const r = t.reloj;
        if (!r) return null;
        const corre = r.pausa || r.bandera || resultadoDe(t) ? null : r.corre;
        // Con el reloj leído, entre lectura y lectura se sigue a lo sumo 2 s.
        const gasto = corre ? (r.leido ? Math.min(2000, Date.now() - r.desde) : Date.now() - r.desde) : 0;
        return { w: corre === "w" ? Math.max(0, r.w - gasto) : r.w, b: corre === "b" ? Math.max(0, r.b - gasto) : r.b, corre };
    }
    /* ¿Puede dar mate el que no se quedó sin tiempo, con alguna serie de
     * jugadas legales (Leyes, art. 6.9)? Con solo el rey, no; con rey y una
     * pieza menor, solo si el otro tiene algo con qué taparse. */
    function puedeDarMate(juego, color) {
        const piezas = (c) => juego.board().flat().filter((x) => x && x.color === c && x.type !== "k").map((x) => x.type);
        const mias = piezas(color), suyas = piezas(color === "w" ? "b" : "w");
        if (!mias.length) return false;
        return !(mias.length === 1 && (mias[0] === "n" || mias[0] === "b") && !suyas.length);
    }
    function empezarReloj() {
        const t = T();
        const [min, inc] = $("reloj-ritmo").value.split("+").map(Number);
        const fin = t.juego.game_over() || resultadoDe(t);
        if (fin) { avisar(cual(t) + "La partida ya terminó: el reloj es para una partida en juego.", "error"); return; }
        // El reloj de la cámara reemplaza al leído de la mesa.
        if (t.relojMesa) { t.relojMesa = null; t.relojLeido = {}; marcandoReloj = null; pintarRelojLeido(); pintarYa = true; }
        t.reloj = { base: min * 60000, inc: inc * 1000, w: min * 60000, b: min * 60000, corre: t.juego.turn(), desde: Date.now(), pausa: false, bandera: null };
        $("reloj-msg").textContent = "Reloj en marcha: " + min + " min" + (inc ? " + " + inc + " s por jugada" : "") + ". Corre el de las " + (t.juego.turn() === "w" ? "blancas" : "negras") + ".";
        pintarReloj();
        enviarVivo(t, true);
        if (distancia && distancia.t === t) enviarDistancia(t);
    }
    function pausarReloj() {
        const t = T(), r = t.reloj;
        if (!r || r.bandera) return;
        gastarReloj(t);
        r.pausa = !r.pausa;
        $("reloj-msg").textContent = r.pausa ? "Reloj en pausa." : "El reloj sigue.";
        pintarReloj();
        enviarVivo(t, true);
    }
    function revisarBanderas() {
        for (const t of tableros) tiempoCiego(t);
        for (const t of tableros) {
            const r = t.reloj;
            if (!r || r.bandera || r.pausa || !r.corre || resultadoDe(t)) continue;
            const ahora = relojAhora(t);
            // Con el reloj leído, la bandera es cuando el reloj de la mesa muestra 0.
            if (r.leido ? r[r.corre] > 0 : ahora[r.corre] > 0) continue;
            gastarReloj(t);
            r.bandera = r.corre; r.corre = null;
            const otro = r.bandera === "w" ? "b" : "w";
            const quien = r.bandera === "w" ? "las blancas" : "las negras";
            const tablas = !puedeDarMate(t.juego, otro);
            if (!V.resultadoSolo(t.juego)) t.resultadoMano = tablas ? "=" : (otro === "w" ? "1-0" : "0-1");
            const texto = "Se le cayó la bandera a " + quien + ": " + (tablas ? "son tablas, porque " + (otro === "w" ? "las blancas" : "las negras") + " ya no pueden dar mate." : "ganan " + (otro === "w" ? "las blancas" : "las negras") + ".") + " Lo confirma el árbitro.";
            if (t === T()) $("reloj-msg").textContent = texto;
            // En un torneo, al árbitro le llega el aviso, y la foto del
            // tablero con este motivo (la que se toma con el resultado).
            const alArbitro = alertarArbitro(t, "bandera", { color: r.bandera });
            avisar(cual(t) + texto + (alArbitro ? " Se le avisó al árbitro." : ""), "error");
            t.finPor = "bandera";
            partidaCambio(t); // manda el resultado y el reloj en 0
            t.finPor = null;
            terminoDistancia(t);
        }
        pintarReloj();
    }
    function pintarReloj() {
        const t = T(), r = relojAhora(t);
        $("reloj-tiempos").hidden = !r;
        $("btn-reloj-pausa").hidden = !r || !!t.reloj.bandera || !!t.reloj.leido;
        $("btn-reloj").textContent = r ? "Volver a empezar el reloj" : "Empezar el reloj";
        if (!r) { $("reloj-msg").textContent = ""; return; }
        $("btn-reloj-pausa").textContent = t.reloj.pausa ? "Seguir" : "Pausar";
        $("btn-reloj-pausa").setAttribute("aria-pressed", String(!!t.reloj.pausa));
        for (const c of ["w", "b"]) {
            const caja = $("reloj-" + c), txt = V.reloj(Math.ceil(r[c] / 1000) * 1000);
            const span = caja.querySelector("[data-tiempo]");
            if (span.textContent !== txt) span.textContent = txt;
            caja.setAttribute("aria-current", String(r.corre === c));
        }
    }
    setInterval(revisarBanderas, 200);

    /* ── Cómo lee cada tablero ──────────────────────────────────────────
     * Qué tablero y piezas son (lo escribe quien maneja la cámara: «Vinilo
     * verde», «Madera de la academia») y la luz que midió al calibrar (el
     * brillo medio de las casillas). Con cada partida terminada se anota en
     * este aparato cuántas jugadas leyó sola, cuántas se escribieron a mano,
     * cuántas veces dudó y cuántas posibles ilegales vio: así se sabe qué
     * tableros conviene usar. En un torneo viaja también a Pareo Integral
     * (`equipo`, `dudas`), que lo junta de todas las mesas. */
    const EQUIPO = delPuesto("camara_tablero_nombre_v1"), LECTURA = "camara_lectura_v1";
    const NOMBRE_LUZ = { poca: "poca luz", normal: "luz normal", mucha: "mucha luz" };
    function luzDe(todas) {
        let s = 0, n = 0;
        for (const L of todas) for (let i = 0; i < L.length; i++) { s += L[i]; n++; }
        const m = n ? s / n : 0;
        return m < 95 ? "poca" : m > 215 ? "mucha" : "normal";
    }
    function nombreEquipo() {
        try { return (localStorage.getItem(EQUIPO) || "").slice(0, 40); } catch (e) { return ""; }
    }
    function equipoDe(t) {
        const tablero = nombreEquipo();
        return tablero || t.luz ? { tablero, luz: t.luz || null } : undefined;
    }
    function lecturas() { try { return JSON.parse(localStorage.getItem(LECTURA) || "[]"); } catch (e) { return []; } }
    function anotarLectura(t) {
        const n = t.juego.history().length;
        if (n < 2 || t.guion) return;
        const fila = { id: idPartida(t), fecha: window.HoraCR.hoy(), tablero: nombreEquipo() || "Sin nombre", luz: t.luz || null,
            jugadas: n, mano: Math.min(t.mano || 0, n), dudas: t.dudas || 0, ilegales: t.ilegales || 0 };
        const lista = lecturas().filter((x) => x.id !== fila.id).concat(fila).slice(-500);
        try { localStorage.setItem(LECTURA, JSON.stringify(lista)); } catch (e) { /* sin almacenamiento */ }
        pintarLecturas();
    }
    // Por tablero y luz: partidas, jugadas, cuántas leyó sola, a mano, dudas e ilegales.
    function resumenLecturas(lista) {
        const grupos = new Map();
        for (const x of lista) {
            const k = x.tablero + "|" + (x.luz || "");
            const g = grupos.get(k) || { tablero: x.tablero, luz: x.luz, partidas: 0, jugadas: 0, mano: 0, dudas: 0, ilegales: 0 };
            g.partidas++; g.jugadas += x.jugadas; g.mano += x.mano; g.dudas += x.dudas; g.ilegales += x.ilegales;
            grupos.set(k, g);
        }
        return [...grupos.values()].sort((a, b) => (b.jugadas - b.mano) / b.jugadas - (a.jugadas - a.mano) / a.jugadas);
    }
    function pintarEquipo() {
        const t = T();
        $("equipo-luz").textContent = t.luz ? "Luz medida al calibrar: " + NOMBRE_LUZ[t.luz] + "." : "La luz se mide al calibrar.";
    }
    function pintarLecturas() {
        const lista = lecturas(), cuerpo = $("lectura-filas");
        cuerpo.textContent = "";
        $("lectura-tabla").hidden = !lista.length;
        $("lectura-vacia").hidden = !!lista.length;
        for (const g of resumenLecturas(lista)) {
            const tr = document.createElement("tr");
            const solas = g.jugadas - g.mano;
            [g.tablero, g.luz ? NOMBRE_LUZ[g.luz] : "—", String(g.partidas), solas + " de " + g.jugadas + " (" + Math.round(100 * solas / g.jugadas) + " %)",
                String(g.mano), String(g.dudas), String(g.ilegales)].forEach((x, i) => {
                const td = document.createElement(i ? "td" : "th");
                if (!i) td.scope = "row";
                td.className = "py-1 pr-3 text-left" + (i ? "" : " font-semibold");
                td.textContent = x;
                tr.append(td);
            });
            cuerpo.append(tr);
        }
    }

    /* ── Las planillas en PDF ───────────────────────────────────────────
     * La de cada jugador, con las jugadas que anotó la cámara, lista para
     * revisar y firmar (js/planilla-pdf.js, la misma que usa Pareo). */
    let cargaPlanillas = null;
    function cargarPlanillas() {
        if (!cargaPlanillas) cargaPlanillas = cargarScript("js/reporte-pdf.js").then(() => cargarScript("js/marca-agua.js")).then(() => cargarScript("js/planilla-pdf.js"));
        cargaPlanillas.catch(() => { cargaPlanillas = null; });
        return cargaPlanillas;
    }
    async function bajarPlanillas() {
        const t = T(), msg = $("planillas-msg");
        if (t.juego.header().FEN) { msg.textContent = "La planilla es de una partida desde la posición inicial: esta empezó en otra posición."; return; }
        msg.textContent = "Armando las planillas…";
        try { await cargarPlanillas(); } catch (e) { msg.textContent = "No se pudo cargar lo de las planillas. Revisa la conexión."; return; }
        const nm = nombresDe(t), donde = dondeDe(t);
        const partida = { jugadas: t.juego.history(), blancas: nm.blancas, negras: nm.negras, resultado: resultadoDe(t) || null,
            evento: torneo ? torneo.nombre : "", ronda: donde && donde.ronda, mesa: donde && donde.mesa ? lugarTexto(t) : null, fecha: window.HoraCR.hoy() };
        try {
            await window.PlanillaPDF.descargar([partida], "planillas" + (partida.mesa ? "-mesa-" + partida.mesa : "") + ".pdf");
            msg.textContent = "Listo: una planilla para cada jugador, con " + partida.jugadas.length + " medias jugadas. Revísenlas antes de firmar.";
        } catch (e) { msg.textContent = "No se pudo armar el PDF."; }
    }

    /* La repetición y las 50 jugadas no se marcan solas: se dicen, y en un
     * torneo le llegan al árbitro de Pareo Integral (ver reglaDeTablas). */
    const TABLAS = {
        repeticion3: "La misma posición se repitió tres veces: quien juega puede reclamar tablas al árbitro.",
        jugadas50: "Van 50 jugadas de cada uno sin capturas ni movimientos de peón: se pueden reclamar tablas al árbitro.",
        repeticion5: "La misma posición se repitió cinco veces: por las Leyes son tablas, aunque nadie las reclame (lo confirma el árbitro).",
        jugadas75: "Van 75 jugadas de cada uno sin capturas ni movimientos de peón: por las Leyes son tablas (lo confirma el árbitro).",
    };

    /* La coronación que falta confirmar: la última de la partida, mientras la
     * pieza siga en el tablero, con la casilla donde está ahora. La cámara
     * solo ve «pieza blanca», así que se anota dama y se pregunta; si
     * después se mueve como no puede una dama, se corrige sola (ver
     * revisar). */
    function coronacionDe(t) {
        let c = null;
        t.juego.history({ verbose: true }).forEach((m, i) => {
            if (m.promotion) c = { ply: i, donde: m.to, pieza: m.promotion };
            else if (c && m.from === c.donde) c.donde = m.to;
            else if (c && m.to === c.donde) c = null; // la capturaron
        });
        return c && !t.confirmadas.has(c.ply) ? c : null;
    }
    const NOMBRE_PIEZA = { q: "dama", r: "torre", b: "alfil", n: "caballo" };
    function elegirCoronacion(t, pieza) {
        const c = coronacionDe(t);
        if (!c) return;
        if (!cambiarCoronacion(t.juego, c.ply, pieza)) {
            avisar(cual(t) + "Con " + NOMBRE_PIEZA[pieza] + " lo que se jugó después no es legal. Revisa la partida.", "error");
            return;
        }
        t.confirmadas.add(c.ply);
        t.quieta = null;
        partidaCambio(t);
        avisar(cual(t) + "Coronó " + NOMBRE_PIEZA[pieza] + ": se anotó " + es(t.juego.history()[c.ply]) + ".", "bien");
    }
    function pintarCoronacion() {
        const c = coronacionDe(T());
        $("coronacion").hidden = !c;
        if (c) $("coronacion-texto").textContent = "Coronó en " + c.donde + " (se anotó dama). ¿Qué pieza puso?";
    }

    // Dos o tres maneras parecidas de explicar lo que se ve: que la persona
    // elija, con un toque.
    function preguntar(t, listas) {
        const caja = $("dudas-botones");
        caja.textContent = "";
        listas.forEach((js) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "bg-accent-500 hover:bg-accent-600 text-brand-900 font-semibold px-4 py-2 rounded-lg text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            b.textContent = js.map(es).join(js.length > 2 ? ", " : " y ");
            b.addEventListener("click", () => (t.guion ? jugadaEntrenando : anotar)(t, js));
            caja.append(b);
        });
        $("dudas").hidden = false;
        t.dudas = (t.dudas || 0) + 1;
        /* En un torneo no hay nadie al lado del celular para contestar, y la
         * partida quedaba detenida en la pregunta. Si nadie elige, se anota
         * la primera, que es la que mejor explica lo que se ve, y se dice.
         * Entrenando no: ahí quien juega está mirando. */
        const pregunta = t.pregunta = { listas };
        if (t.guion) return;
        setTimeout(() => {
            if (t.pregunta !== pregunta || $("dudas").hidden) return;
            anotar(t, listas[0]);
            t.solas = (t.solas || 0) + 1;
            avisar(cual(t) + "Nadie eligió en " + ESPERA_DUDA_S + " segundos: se anotó la más probable (" + listas[0].map(es).join(", ") + "). Si fue otra, toca «Deshacer» y escríbela.", "bien");
        }, ESPERA_DUDA_S * 1000);
    }
    const ESPERA_DUDA_S = 20;

    /* Una lectura quieta que no es la esperada: se busca la jugada. */
    function revisar(t, lectura, seguridad) {
        const antes = esperada(t.juego);
        // Entrenando: la pieza de una jugada equivocada volvió a su lugar.
        if (t.guion && t.guion.volver) {
            if (lectura === antes) { t.guion.volver = false; avisar(cual(t) + "Bien, de vuelta en su lugar. Prueba otra jugada.", "bien"); }
            return;
        }
        // Para buscar la jugada, la lectura como salió: con lo que «puede ser
        // la pieza de adelante» marcado, que cada jugada posible explica a su modo.
        const cruda = t.cruda || lectura, o = { frente: frenteDe(t), cambio: t.cambio };
        const r = decidir(t.juego, cruda, seguridad, o);
        if (r && r.jugadas && t.guion) { jugadaEntrenando(t, r.jugadas); return; }
        if (r && r.jugadas) { anotar(t, r.jugadas); return; }
        // La pieza coronada se movió como no puede una dama: era otra.
        const c = !r && coronacionDe(t);
        const otra = c && deducirCoronacion(t.juego, c.ply, c.donde, cruda, seguridad, o);
        if (otra && cambiarCoronacion(t.juego, c.ply, otra.pieza)) {
            t.confirmadas.add(c.ply);
            anotar(t, otra.jugadas);
            avisar(cual(t) + "La pieza coronada se movió como " + NOMBRE_PIEZA[otra.pieza] + ": era " + NOMBRE_PIEZA[otra.pieza] + ", se corrigió la coronación (" + es(t.juego.history()[c.ply]) + ") y se anotó " + otra.jugadas.map(es).join(" y ") + ".", "bien");
            return;
        }
        if (r && r.dudas) {
            preguntar(t, r.dudas);
            avisar(cual(t) + "No estoy seguro de cuál fue: elige la jugada abajo, o escríbela. Si nadie elige en " + ESPERA_DUDA_S + " segundos, anoto la primera.", "error");
            return;
        }
        // Lo que se ve calza con la partida (con lo de «la de adelante»
        // asentado) y ninguna jugada lo explica mejor: no pasó nada.
        if (lectura === antes) return;
        const cambiaron = diferentes(lectura, antes);
        // Ninguna jugada lo explica: ¿fue la luz? Con la de ahora, ¿se lee la partida entera?
        if (luzNueva(t)) { avisar(cual(t) + "Cambió la luz: la cámara se volvió a calibrar sola y la partida sigue.", "bien"); return; }
        // ¿Se corrió el tablero un poco? Con pocas casillas mal no se llegaba
        // a lo de abajo y se avisaba una jugada ilegal que nadie hizo.
        if (seguirTablero(t, true)) { avisar(cual(t) + "El tablero se corrió: la cuadrícula lo siguió y la partida sigue.", "bien"); return; }
        /* ¿Se escaparon varias jugadas? (La apertura jugada de corrido, un
         * brazo encima un rato.) Sin esto la cámara quedaba trabada en la
         * última jugada que entendió y no anotaba nada más en toda la
         * partida. Entrenando no: ahí se pide una jugada a la vez. */
        const al = !t.guion && alcanzar(t.juego, cruda, seguridad, 0, o);
        if (al && al.jugadas) { anotar(t, al.jugadas); return; }
        if (al && al.dudas) {
            preguntar(t, al.dudas);
            avisar(cual(t) + "Se escaparon varias jugadas y lo que se ve se explica de más de una manera: elige abajo cuáles fueron, o escríbelas una por una. Si nadie elige en " + ESPERA_DUDA_S + " segundos, anoto la primera.", "error");
            return;
        }
        // Buscar el tablero de nuevo solo si las líneas ya no están donde
        // estaban: muchas casillas distintas con el patrón en su lugar son
        // jugadas que se escaparon, no la cámara que se movió.
        if (cambiaron.length >= 10 && seMovio(t, 0.8)) {
            if (recuperar(t)) { avisar(cual(t) + "La cámara se movió: el tablero se volvió a ubicar y la partida sigue.", "bien"); return; }
            buscarSolo(t);
            return;
        }
        // Una o dos piezas en otro lugar sin que salga ninguna jugada legal:
        // puede ser una jugada ilegal. En un torneo se le avisa al árbitro de
        // Pareo Integral (sin decir qué casillas: eso sería pasar la jugada).
        const alArbitro = alertarArbitro(t);
        t.ilegales = (t.ilegales || 0) + 1;
        tomarFoto(t, "ilegal");
        avisar(cual(t) + "No reconozco lo que cambió en " + cambiaron.join(", ") + ": puede ser una jugada ilegal o una pieza fuera de lugar. Si fue una jugada, escríbela abajo; si es la luz o una pieza movida sin querer, déjala como estaba." + (alArbitro ? " Se le avisó al árbitro." : ""), "error");
    }

    /* ── La foto del tablero ─────────────────────────────────────────────
     * Con cada resultado y cada aviso (jugada ilegal, repetición, 50
     * jugadas) se guarda una foto del tablero visto desde arriba: se endereza
     * con la homografía y queda SOLO el tablero, sin nadie alrededor. Si hay
     * un reclamo, es la prueba de cómo estaba. Queda en esta página mientras
     * esté abierta (las últimas 6 de cada tablero) y, en un torneo, le llega
     * al árbitro de Pareo Integral, que la puede pasar a las incidencias. */
    const LADO_FOTO = 256;
    const MOTIVO_FOTO = {
        resultado: "Al terminar la partida", bandera: "Se cayó la bandera", ilegal: "Posible jugada ilegal", repeticion3: "Triple repetición",
        jugadas50: "50 jugadas", repeticion5: "Quíntuple repetición", jugadas75: "75 jugadas",
    };
    function fotoEnderezada(t) {
        const c = enderezado(t);
        return c ? c.toDataURL("image/jpeg", 0.7) : null;
    }
    // El tablero visto desde arriba, LADO_FOTO × LADO_FOTO (lo usan la foto y el modelo de las piezas).
    function enderezado(t) {
        if (!fuente || !t.h) return null;
        const W = anchoFuente(), H = altoFuente();
        if (!W || !H) return null;
        const ex = W / limpio.width, ey = H / limpio.height;
        const c = document.createElement("canvas"); c.width = W; c.height = H;
        const g = c.getContext("2d", { willReadFrequently: true });
        g.drawImage(fuente, 0, 0, W, H);
        const src = g.getImageData(0, 0, W, H).data;
        const out = document.createElement("canvas"); out.width = out.height = LADO_FOTO;
        const og = out.getContext("2d"), img = og.createImageData(LADO_FOTO, LADO_FOTO), d = img.data;
        for (let y = 0; y < LADO_FOTO; y++) {
            for (let x = 0; x < LADO_FOTO; x++) {
                // Arriba la fila 8 y a la izquierda la columna a: como un diagrama.
                const [px, py] = aplicar(t.h, (x + 0.5) / LADO_FOTO * 8, 8 - (y + 0.5) / LADO_FOTO * 8);
                const sx = Math.min(W - 1, Math.max(0, Math.round(px * ex))), sy = Math.min(H - 1, Math.max(0, Math.round(py * ey)));
                const i = (y * LADO_FOTO + x) * 4, j = (sy * W + sx) * 4;
                d[i] = src[j]; d[i + 1] = src[j + 1]; d[i + 2] = src[j + 2]; d[i + 3] = 255;
            }
        }
        og.putImageData(img, 0, 0);
        return out;
    }
    function tomarFoto(t, motivo) {
        let img = null;
        try { img = fotoEnderezada(t); } catch (e) { img = null; }
        if (!img) return;
        const f = { h: Date.now(), motivo, img, jugada: t.juego.history().length };
        t.fotos = t.fotos.concat(f).slice(-6);
        if (t === T()) pintarFotos();
        const canal = t.vivo && canales.get(t.vivo.codigo), donde = dondeDe(t);
        if (canal && donde && donde.torneo) canal.send({ type: "broadcast", event: "foto", payload: { v: 1, torneo: donde.torneo, ronda: donde.ronda, mesa: donde.mesa, tablero: donde.tablero || undefined, motivo, img, t: f.h } });
    }
    function pintarFotos() {
        const t = T(), caja = $("fotos-lista");
        $("fotos").hidden = !t.fotos.length;
        caja.textContent = "";
        t.fotos.slice().reverse().forEach((f) => {
            const hora = HoraCR.hora(new Date(f.h));
            const a = document.createElement("a");
            a.href = f.img;
            a.download = "tablero-" + (t.mesa ? "mesa-" + lugarTexto(t) + "-" : "") + f.jugada + ".jpg";
            a.className = "block w-24 text-center text-xs text-brand-600 dark:text-brand-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
            const im = document.createElement("img");
            im.src = f.img; im.width = 96; im.height = 96; im.className = "w-24 h-24 rounded";
            im.alt = "El tablero, " + MOTIVO_FOTO[f.motivo].toLowerCase() + ", a las " + hora;
            const pie = document.createElement("span");
            pie.className = "block mt-1";
            pie.textContent = MOTIVO_FOTO[f.motivo] + " · " + hora;
            a.append(im, pie);
            caja.append(a);
        });
    }

    /* ── Enseñarle a la cámara ───────────────────────────────────────────
     * Si se enciende (y solo entonces: viene apagado), con cada jugada
     * anotada se guarda la foto del tablero enderezado con su posición: 64
     * letras como las de la lectura y el FEN. Es lo que hace falta para
     * entrenar un modelo con nuestros tableros. Quedan en este aparato
     * (IndexedDB), hasta 500, y se bajan en un .zip con su lista en CSV. */
    const MUESTRAS_SI = "camara_muestras_si_v1", MAX_MUESTRAS = 500;
    let base = null;
    function abrirBase() {
        if (!base) base = new Promise((ok, mal) => {
            const r = indexedDB.open("camara_muestras", 1);
            r.onupgradeneeded = () => r.result.createObjectStore("muestras", { keyPath: "id", autoIncrement: true });
            r.onsuccess = () => ok(r.result);
            r.onerror = () => mal(r.error);
        });
        base.catch(() => { base = null; });
        return base;
    }
    const almacen = async (modo) => (await abrirBase()).transaction("muestras", modo).objectStore("muestras");
    const pedido = (r) => new Promise((ok, mal) => { r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
    async function guardarMuestra(t) {
        if (!$("muestras-si").checked) return;
        let img = null;
        try { img = fotoEnderezada(t); } catch (e) { img = null; }
        if (!img) return;
        try {
            const st = await almacen("readwrite");
            await pedido(st.add({ h: Date.now(), img, etiqueta: esperada(t.juego), fen: t.juego.fen() }));
            const n = await pedido(st.count());
            if (n > MAX_MUESTRAS) { const viejas = await pedido(st.getAllKeys(null, n - MAX_MUESTRAS)); for (const k of viejas) st.delete(k); }
        } catch (e) { /* sin IndexedDB: no se juntan */ }
        pintarMuestras();
    }
    async function pintarMuestras() {
        let n = 0;
        try { n = await pedido((await almacen("readonly")).count()); } catch (e) { n = 0; }
        $("muestras-cuenta").textContent = n ? (n === 1 ? "Una foto guardada." : n + " fotos guardadas.") : "Ninguna foto guardada.";
        $("btn-muestras-bajar").disabled = $("btn-muestras-borrar").disabled = !n;
        $("btn-modelo-entrenar").disabled = n < 10 || entrenando;
    }

    /* ── Reconocer qué pieza es (js/piezas-modelo.js) ───────────────────
     * Con las fotos de «Enseñarle a la cámara» se entrena en este aparato una
     * red chica que dice qué pieza hay en cada casilla; el color y si está
     * vacía los sigue diciendo el lector. Se guarda en el aparato y se puede
     * bajar y cargar en otro. «Leer la posición del tablero» la usa para
     * escribir la posición entera, que se revisa antes de usarla. */
    const MODELO = "camara_modelo_piezas_v1";
    let modelo = null, entrenando = false;
    try { const g = localStorage.getItem(MODELO); if (g && window.PiezasModelo) modelo = PiezasModelo.deJSON(g); } catch (e) { modelo = null; }
    const porciento = (x) => Math.round(x * 100) + " %";
    function pintarModelo(texto) {
        $("modelo-estado").textContent = texto || (modelo
            ? "Hay un modelo de las piezas en este aparato" + (modelo.acierto != null ? ": acierta " + porciento(modelo.acierto) + " de las piezas en fotos que no vio" : "") + (modelo.ejemplos ? " (aprendió con " + modelo.ejemplos + " piezas)." : ".")
            : "Todavía no hay un modelo de las piezas en este aparato.");
        $("btn-modelo-bajar").disabled = !modelo;
        $("btn-leer-posicion").disabled = !modelo;
    }
    const imagenDe = (url) => new Promise((listo, mal) => { const i = new Image(); i.onload = () => listo(i); i.onerror = mal; i.src = url; });
    const rgbaDe = (fuenteImg) => {
        const c = document.createElement("canvas"); c.width = c.height = LADO_FOTO;
        const g = c.getContext("2d", { willReadFrequently: true });
        g.drawImage(fuenteImg, 0, 0, LADO_FOTO, LADO_FOTO);
        return g.getImageData(0, 0, LADO_FOTO, LADO_FOTO).data;
    };
    async function entrenarModelo() {
        if (entrenando || !window.PiezasModelo) return;
        let lista = [];
        try { lista = await pedido((await almacen("readonly")).getAll()); } catch (e) { lista = []; }
        if (lista.length < 10) { pintarModelo("Hacen falta al menos 10 fotos para entrenar: activa «Juntar fotos con su posición» y juega unas jugadas."); return; }
        entrenando = true; pintarMuestras();
        try {
            pintarModelo("Preparando " + lista.length + " fotos…");
            const porFoto = [];
            for (const m of lista) { try { porFoto.push(PiezasModelo.ejemplos(rgbaDe(await imagenDe(m.img)), LADO_FOTO, m.fen)); } catch (e) { /* una foto rota no frena las demás */ } }
            const nuevo = await PiezasModelo.entrenar(porFoto, { alAvanzar: (x) => pintarModelo("Entrenando… " + porciento(x)) });
            modelo = nuevo;
            try { localStorage.setItem(MODELO, PiezasModelo.aJSON(modelo)); } catch (e) { /* sin almacenamiento: solo por esta visita */ }
            pintarModelo();
            avisar("Listo el modelo de las piezas" + (modelo.acierto != null ? ": acierta " + porciento(modelo.acierto) + " de las piezas en fotos que no vio." : "."), "bien");
        } finally { entrenando = false; pintarMuestras(); }
    }
    function leerPosicion() {
        const t = T();
        if (!modelo) return;
        if (!t.h || !t.cal || !t.lectura) { avisar(cual(t) + "Primero ubica el tablero y calibra: el color de cada pieza lo dice la lectura de siempre.", "error"); return; }
        const c = enderezado(t);
        if (!c) return;
        const r = PiezasModelo.posicion(modelo, c.getContext("2d").getImageData(0, 0, LADO_FOTO, LADO_FOTO).data, LADO_FOTO, (t.cruda || t.lectura).toUpperCase());
        // El enroque y la captura al paso no se ven: se deducen de dónde están el rey y las torres.
        const filas = r.colocacion.split("/"), en = (fila, col) => { let i = 0; for (const ch of filas[7 - fila]) { if (/\d/.test(ch)) { i += Number(ch); continue; } if (i === col) return ch; i++; } return ""; };
        const enroques = (en(0, 4) === "K" ? (en(0, 7) === "R" ? "K" : "") + (en(0, 0) === "R" ? "Q" : "") : "") + (en(7, 4) === "k" ? (en(7, 7) === "r" ? "k" : "") + (en(7, 0) === "r" ? "q" : "") : "");
        const fen = r.colocacion + " " + $("leer-turno").value + " " + (enroques || "-") + " - 0 1";
        if (!new window.Chess().load(fen)) { avisar(cual(t) + "La posición leída no es posible (" + fen + "): revisa el tablero o escríbela a mano.", "error"); return; }
        $("posicion").value = fen;
        avisar(cual(t) + "Posición leída" + (r.dudosas.length ? "; revisa sobre todo " + r.dudosas.join(", ") : "") + ". Compárala con el tablero y toca «Usar esta posición».", r.dudosas.length ? "" : "bien");
    }
    $("btn-modelo-entrenar").addEventListener("click", entrenarModelo);
    $("btn-leer-posicion").addEventListener("click", leerPosicion);
    $("btn-modelo-bajar").addEventListener("click", () => {
        if (!modelo) return;
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([PiezasModelo.aJSON(modelo)], { type: "application/json" }));
        a.download = "modelo-piezas-" + HoraCR.hoy() + ".json";
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    });
    $("modelo-archivo").addEventListener("change", async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        let m = null;
        try { m = PiezasModelo.deJSON(await f.text()); } catch (x) { m = null; }
        e.target.value = "";
        if (!m) { pintarModelo("Ese archivo no es un modelo de las piezas: tiene que ser el que se baja con «Bajar el modelo»."); return; }
        modelo = m;
        try { localStorage.setItem(MODELO, PiezasModelo.aJSON(m)); } catch (x) { /* solo por esta visita */ }
        pintarModelo();
    });
    pintarModelo();
    async function bajarMuestras() {
        let lista = [];
        try { lista = await pedido((await almacen("readonly")).getAll()); } catch (e) { lista = []; }
        if (!lista.length) return;
        if (!window.TablaExcel) await new Promise((ok, mal) => { const sc = document.createElement("script"); sc.src = "js/tabla-excel.js"; sc.onload = ok; sc.onerror = mal; document.head.append(sc); });
        const nombre = (m) => "tablero-" + String(m.id).padStart(5, "0") + ".jpg";
        const bytes = (url) => Uint8Array.from(atob(url.split(",")[1]), (c) => c.charCodeAt(0));
        const csv = "archivo,etiqueta,fen,hora\n" + lista.map((m) => [nombre(m), m.etiqueta, m.fen, HoraCR.dia(new Date(m.h)) + " " + HoraCR.hora(new Date(m.h))].join(",")).join("\n") + "\n";
        const partes = [{ nombre: "etiquetas.csv", texto: csv }].concat(lista.map((m) => ({ nombre: nombre(m), bytes: bytes(m.img) })));
        const blob = new Blob([window.TablaExcel.zip(partes)], { type: "application/zip" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "camara-muestras-" + HoraCR.hoy() + ".zip";
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
        avisar("Se bajaron " + lista.length + " fotos con su posición (y etiquetas.csv).", "bien");
    }
    let borrarSeguro = 0;
    async function borrarMuestras() {
        const b = $("btn-muestras-borrar");
        if (Date.now() - borrarSeguro > 5000) { borrarSeguro = Date.now(); b.textContent = "Toca otra vez para borrarlas"; setTimeout(() => { b.textContent = "Borrar las fotos"; }, 5000); return; }
        borrarSeguro = 0; b.textContent = "Borrar las fotos";
        try { await pedido((await almacen("readwrite")).clear()); } catch (e) { /* nada que borrar */ }
        pintarMuestras();
        avisar("Se borraron las fotos guardadas en este aparato.", "bien");
    }

    /* ── Entrenar en el tablero de verdad ────────────────────────────────
     * Dos guiones con la misma idea: la cámara lee la jugada de quien
     * entrena, y la del otro lado (el motor, o la respuesta del ejercicio) la
     * dice la pantalla —y la voz, con «Activar voz»— y la pone a mano quien
     * entrena: la cámara espera a ver ESA jugada en el tablero antes de
     * seguir (`esperando`). Lo que no es lo que se esperaba no se anota.
     *   - Contra el motor: Stockfish en este aparato, a la profundidad del
     *     nivel elegido (js/preparacion-motor.js, el de la preparación de
     *     rivales).
     *   - Un ejercicio: de los bancos ya comprobados del Entrenamiento
     *     (entreno/data/mates.json y tactica.json; ninguna posición se
     *     inventa). Primero se arma (con «¿Está bien armada?»), después se
     *     juega la solución; una jugada que no es, se vuelve a su lugar. */
    const NIVELES = { facil: 1, medio: 5, dificil: 12 };
    const BANCOS = { mate1: ["entreno/data/mates.json", "mate1"], mate2: ["entreno/data/mates.json", "mate2"], mate3: ["entreno/data/mates.json", "mate3"], tactica: ["entreno/data/tactica.json", null] };
    const bancos = {};
    let cargaMotorEntreno = null;
    const cargarScript = (src) => new Promise((ok, mal) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => mal(new Error(src)); document.head.append(s); });
    function motorListo() {
        if (window.PreparacionMotor) return Promise.resolve();
        if (!cargaMotorEntreno) cargaMotorEntreno = cargarScript("js/shared-engine.js").then(() => cargarScript("js/preparacion-motor.js"));
        cargaMotorEntreno.catch(() => { cargaMotorEntreno = null; });
        return cargaMotorEntreno;
    }
    // «Cf3: mueve el caballo de g1 a f3».
    function comoPonerla(juego, san) {
        const m = juego.move(san);
        if (!m) return es(san);
        juego.undo();
        const pieza = NOMBRES[m.piece] + " " + (m.color === "w" ? "blanc" : "negr") + (GENERO[m.piece] === "la" ? "a" : "o");
        return es(m.san) + ": " + (m.flags.includes("k") || m.flags.includes("q") ? "el enroque, rey y torre" : "mueve " + GENERO[m.piece] + " " + pieza + " de " + m.from + " a " + m.to)
            + (m.captured ? " (captura la pieza de " + m.to + ")" : "") + (m.promotion ? " y corona " + NOMBRES[m.promotion] : "");
    }
    // El renglón que dice qué hacer: el de Entrenar o el de Jugar a distancia.
    const estadoGuion = (t, texto, g) => { $((g || t.guion || {}).tipo === "distancia" ? "distancia-estado" : "entreno-estado").textContent = texto; };
    function pedirQuePonga(t, san, quien) {
        t.guion.esperando = san;
        $("entreno-pista").hidden = true;
        estadoGuion(t, quien + " " + comoPonerla(t.juego, san) + ". Pon esa jugada en tu tablero.");
        avisar(cual(t) + quien + " " + comoPonerla(t.juego, san) + ". Ponla en tu tablero.", "bien");
    }
    function finEntreno(t, texto) {
        const g = t.guion;
        t.guion = null;
        $("entreno-pista").hidden = true;
        estadoGuion(t, texto, g);
        pintarEntreno();
        avisar(cual(t) + texto, "bien");
        if (g && g.tipo === "motor") guardarEnCuenta(t, g.color, "Contra el motor (cámara" + ({ 1: ", nivel fácil", 5: ", nivel medio", 12: ", nivel difícil" }[g.profundidad] || "") + ")", "entreno-estado");
        if (g && g.tipo === "distancia") { enviarDistancia(t); guardarEnCuenta(t, g.color, "A distancia (cámara)" + (distancia && distancia.rival ? ": contra " + distancia.rival : ""), "distancia-estado"); pintarDistancia(); }
        if (g && g.tipo === "ejercicio" && g.deMates) progresoMate(g);
    }

    /* Lo que se entrena con cuenta queda en la cuenta (en modo mesa, sin
     * cuenta, no hay dónde):
     *   - la partida contra el motor, terminada y desde 10 medias jugadas
     *     (lo pide la base), en la libreta de torneos (partidas_torneo): la
     *     de «Tus propios errores», donde su profe la ve y el motor la revisa;
     *   - cada mate resuelto, en su progreso del Entrenamiento
     *     (training_progress, como en Mates: con error o pista no es limpio). */
    const RESULTADO_BASE = { "1-0": "1-0", "=": "1/2-1/2", "0-1": "0-1" };
    async function guardarEnCuenta(t, color, evento, donde) {
        const r = resultadoDe(t), jugadas = t.juego.history();
        if (!cuenta || !r || jugadas.length < 10 || t.juego.header().FEN) return;
        const fila = { fecha: window.HoraCR.hoy(), color, jugadas, ronda: null, resultado: RESULTADO_BASE[r], evento: evento.slice(0, 120) };
        try {
            const { error } = await window.sb.from("partidas_torneo").insert(fila);
            if (error) throw error;
            $(donde).textContent += " Quedó en tu libreta de torneos: en «Tus propios errores» la puedes revisar con tu profe.";
        } catch (e) {
            $(donde).textContent += " No se pudo guardar en tu cuenta (revisa la conexión); copia el PGN si la quieres.";
        }
    }
    async function progresoMate(g) {
        if (!cuenta || !g.id) return;
        try {
            if (!window.EntrenoProgress) await cargarScript("js/entreno-progress.js");
            await window.EntrenoProgress.log("mates", Object.assign({ puzzle_id: g.id, category: g.categoria, desde: "camara" }, window.EntrenoProgress.comoSalio(g.fallos > 0, g.pista)));
        } catch (e) { /* el ejercicio se resolvió igual; solo no queda anotado */ }
    }

    /* Las pistas: en un ejercicio, después de dos intentos que no eran, la
     * pieza que hay que mover (de la solución); contra el motor, si lleva
     * más de un minuto pensando, la pieza de la jugada que juega Stockfish
     * en su lugar. Nunca la jugada entera: la encuentra quien entrena. */
    const PISTA_MOTOR_MS = 60000;
    function piezaDe(juego, san) {
        const m = juego.move(san);
        if (!m) return null;
        juego.undo();
        return GENERO[m.piece] + " " + NOMBRES[m.piece] + " de " + m.from;
    }
    function darPista(t, texto) {
        t.guion.pista = true;
        t.guion.pistaEn = t.juego.history().length;
        $("entreno-pista").textContent = "Pista: " + texto;
        $("entreno-pista").hidden = false;
        avisar(cual(t) + "Pista: " + texto, "bien");
    }
    async function pistaMotor(t) {
        const g = t.guion;
        g.pidiendoPista = true;
        try { await motorListo(); } catch (e) { return; }
        const fen = t.juego.fen();
        const r = await window.PreparacionMotor.evaluar(fen, Math.max(g.profundidad, 8)).catch(() => null);
        if (t.guion !== g || g.esperando || t.juego.fen() !== fen || !r || !r.mejor) { g.pidiendoPista = false; return; }
        const pieza = piezaDe(t.juego, r.mejor);
        g.pidiendoPista = false;
        if (pieza) darPista(t, "mira " + pieza + ".");
    }
    setInterval(() => {
        for (const t of tableros) {
            const g = t.guion;
            if (!g || g.tipo !== "motor" || g.esperando || g.pidiendoPista || !g.desde || g.pistaEn === t.juego.history().length) continue;
            if (t.juego.turn() !== g.color || t.juego.game_over()) continue;
            if (Date.now() - g.desde > PISTA_MOTOR_MS) pistaMotor(t);
        }
    }, 1000);
    function jugadaEntrenando(t, jugadas) {
        const g = t.guion;
        if (g.esperando) {
            const sin = (s) => String(s).replace(/[+#]$/, "");
            if (jugadas.length === 1 && sin(jugadas[0]) === sin(g.esperando)) {
                g.esperando = null;
                g.colocando = g.tipo === "distancia"; // la del rival: su tiempo ya lo contó su reloj
                anotar(t, jugadas);
                g.colocando = false;
                if (V.resultadoSolo(t.juego)) { finEntreno(t, g.tipo === "ejercicio" ? "Fin del ejercicio." : "Se terminó: " + V.textoResultado(V.resultadoSolo(t.juego))); return; }
                estadoGuion(t, "Te toca.");
                g.desde = Date.now();
                avisar(cual(t) + "Listo. Te toca.", "bien");
            } else avisar(cual(t) + "Esa no es: hay que poner " + comoPonerla(t.juego, g.esperando) + ".", "error");
            return;
        }
        if (jugadas.length !== 1) { avisar(cual(t) + "Se vieron dos jugadas juntas: deja solo la tuya.", "error"); return; }
        if (g.tipo === "distancia") {
            if (t.juego.turn() !== g.color) { avisar(cual(t) + "Todavía no es tu turno: espera la jugada de tu rival. Deja las piezas como en el tablero de la derecha.", "error"); return; }
            anotar(t, jugadas); // y partidaCambio se la manda al rival
            if (V.resultadoSolo(t.juego)) { finEntreno(t, "Se terminó: " + V.textoResultado(V.resultadoSolo(t.juego))); return; }
            estadoGuion(t, "Listo: le llegó a tu rival. Espera su jugada.");
            return;
        }
        if (g.tipo === "ejercicio") {
            const debe = g.solucion[g.paso];
            const m = t.juego.move(jugadas[0]);
            const mate = m && t.juego.in_checkmate();
            if (m) t.juego.undo();
            // Un mate vale aunque sea otro (en un mate en 1 puede haber dos).
            if (jugadas[0].replace(/[+#]$/, "") !== String(debe).replace(/[+#]$/, "") && !(mate && g.mate)) {
                g.volver = true;
                g.fallos++;
                avisar(cual(t) + "No es esa (" + es(jugadas[0]) + "). Vuelve la pieza a su lugar y prueba otra.", "error");
                $("entreno-estado").textContent = "Vuelve la pieza a su lugar.";
                if (g.fallos === 2) { const pieza = piezaDe(t.juego, debe); if (pieza) darPista(t, "se mueve " + pieza + "."); }
                return;
            }
            anotar(t, jugadas);
            g.paso++;
            $("entreno-pista").hidden = true;
            if (mate || g.paso >= g.solucion.length) { finEntreno(t, "¡Resuelto" + (g.fallos ? " (con " + g.fallos + (g.fallos === 1 ? " intento fallido" : " intentos fallidos") + ")" : " a la primera") + "! " + (mate ? "Es mate." : "")); return; }
            const resp = g.solucion[g.paso];
            g.paso++;
            pedirQuePonga(t, resp, "El rival responde");
            return;
        }
        // Contra el motor.
        anotar(t, jugadas);
        if (V.resultadoSolo(t.juego)) { finEntreno(t, "Se terminó: " + V.textoResultado(V.resultadoSolo(t.juego))); return; }
        juegaMotor(t);
    }
    async function juegaMotor(t) {
        const g = t.guion;
        $("entreno-estado").textContent = "El motor está pensando…";
        try { await motorListo(); } catch (e) { $("entreno-estado").textContent = "No se pudo cargar Stockfish en este aparato."; return; }
        const r = await window.PreparacionMotor.evaluar(t.juego.fen(), g.profundidad).catch(() => null);
        if (t.guion !== g) return; // se dejó de entrenar mientras pensaba
        if (!r || !r.mejor) { $("entreno-estado").textContent = "Stockfish no contestó. Toca «Dejar» y vuelve a empezar."; return; }
        pedirQuePonga(t, r.mejor, "El motor juega");
    }
    function empezarMotor() {
        const t = T();
        if (!t.cal) { avisar(cual(t) + "Primero calibra con la posición inicial: el motor empieza desde ahí.", "error"); return; }
        t.juego = new window.Chess();
        t.resultadoMano = null; t.confirmadas = new Set(); t.mano = 0; t.reloj = null; t.dudas = 0; t.ilegales = 0;
        t.inicio = Date.now(); t.horas = []; t.horaResultado = null;
        t.quieta = null; t.recientes = [];
        const color = $("entreno-color").value;
        t.guion = { tipo: "motor", color, profundidad: NIVELES[$("entreno-nivel").value] || 5, esperando: null };
        partidaCambio(t);
        pintarEntreno();
        if (color === "b") juegaMotor(t);
        else { t.guion.desde = Date.now(); $("entreno-estado").textContent = "Te toca: juegas con blancas."; avisar(cual(t) + "Contra el motor: juegas con blancas. Te toca.", "bien"); }
    }
    async function otroEjercicio() {
        const t = T();
        const [url, cat] = BANCOS[$("entreno-banco").value] || BANCOS.mate1;
        try {
            if (!bancos[url]) bancos[url] = await fetch(url).then((r) => r.json());
        } catch (e) { avisar(cual(t) + "No se pudo traer el banco de ejercicios. Revisa la conexión.", "error"); return; }
        const lista = bancos[url].filter((x) => !cat || x.category === cat);
        const x = lista[Math.floor(Math.random() * lista.length)];
        const j = new window.Chess(x.fen);
        t.juego = j;
        t.resultadoMano = null; t.confirmadas = new Set(); t.mano = 0; t.reloj = null; t.dudas = 0; t.ilegales = 0;
        t.inicio = Date.now(); t.horas = []; t.horaResultado = null;
        t.guion = null;
        t.ejercicio = { solucion: x.solution.slice(), mate: !!x.mate || /^mate/.test(x.category || ""), id: x.id, categoria: x.category, deMates: /mates\.json$/.test(url) };
        partidaCambio(t);
        $("btn-entreno-armado").hidden = false;
        $("entreno-estado").textContent = "Arma en tu tablero la posición de la derecha (juegan las " + (j.turn() === "w" ? "blancas" : "negras") + ") y toca «Ya está armada».";
        pintarEntreno();
    }
    function empezarEjercicio() {
        const t = T();
        if (!t.ejercicio) return;
        const lista = revisarArmado(t, t.juego);
        const caja = $("armado-lista");
        caja.textContent = "";
        if (!lista) { avisar(cual(t) + "Primero busca el tablero o marca sus esquinas.", "error"); return; }
        if (lista.length) {
            lista.slice(0, 12).forEach((x) => { const li = document.createElement("li"); li.textContent = x[0].toUpperCase() + x.slice(1) + "."; caja.append(li); });
            avisar(cual(t) + "Todavía no está igual: arregla " + (lista.length === 1 ? "esta casilla" : "estas " + lista.length + " casillas") + " y vuelve a tocar «Ya está armada».", "error");
            return;
        }
        if (!t.cal && calibrarCon(t, esperada(t.juego)) < 0) { avisar(cual(t) + "No pude calibrar con esta posición. Revisa la luz y las esquinas.", "error"); return; }
        t.quieta = null; t.recientes = [];
        t.guion = Object.assign({ tipo: "ejercicio", paso: 0, fallos: 0, esperando: null, volver: false }, t.ejercicio);
        t.ejercicio = null;
        $("btn-entreno-armado").hidden = true;
        const quien = t.juego.turn() === "w" ? "blancas" : "negras";
        $("entreno-estado").textContent = "Juegan las " + quien + ": encuentra la mejor jugada" + (t.guion.mate ? " (hay mate)" : "") + " y hazla en tu tablero.";
        avisar(cual(t) + "Bien armada. Juegan las " + quien + ": haz tu jugada en el tablero.", "bien");
        pintarEntreno();
    }
    function dejarEntreno() {
        const t = T();
        t.guion = null; t.ejercicio = null;
        $("entreno-pista").hidden = true;
        $("btn-entreno-armado").hidden = true;
        $("entreno-estado").textContent = "";
        pintarEntreno();
    }
    function pintarEntreno() {
        const t = T();
        $("btn-entreno-dejar").hidden = !(t.guion && t.guion.tipo !== "distancia") && !t.ejercicio;
    }

    function pintarPartida() {
        const juego = T().juego;
        V.pintar($("tablero"), juego);
        $("fen").textContent = juego.fen();
        $("como-va").textContent = V.comoVa(juego);
        const hist = juego.history();
        $("jugadas").textContent = V.jugadasTexto(juego) || "Todavía ninguna.";
        pintarTiempo(T());
        $("btn-deshacer").disabled = !hist.length;
        $("btn-copiar").disabled = !hist.length;
        $("btn-planillas").disabled = !hist.length;
        pintarResultado();
        pintarCoronacion();
        pintarFotos();
        pintarReloj();
    }
    // Cómo usó el tiempo cada uno (js/grafico-tiempo.js): lo que pensó cada jugada y, con reloj, lo que le quedaba.
    function pintarTiempo(t) {
        if (!window.GraficoTiempo) return;
        const v = t.juego.history({ verbose: true });
        GraficoTiempo.pintar($("tiempo-grafico"), { jugadas: v.map((m) => m.san), tiempos: tiemposDe(t), restan: t.restan.slice(0, v.length), primero: v.length ? v[0].color : "w", escribir: es });
    }
    function pintarResultado() {
        const t = T(), r = resultadoDe(t);
        $("resultado-texto").textContent = r ? V.textoResultado(r) + (V.resultadoSolo(t.juego) ? " Lo dice el tablero." : "") : "Sigue en juego.";
        document.querySelectorAll("[data-resultado]").forEach((b) => { if (b.dataset.resultado) b.setAttribute("aria-pressed", String(b.dataset.resultado === r)); });
    }

    /* ── Jugar a distancia ──────────────────────────────────────────────
     * Dos personas, cada una en su casa con su tablero y su celular encima.
     * Quien crea la partida elige su color y pasa el código (o el enlace);
     * quien se une juega con el otro. La cámara de cada uno lee SU jugada y se
     * la manda al otro por un canal de Broadcast propio
     * («tablero-distancia-<código>», sin tabla y sin cuenta, como la
     * transmisión); la del rival la dice la pantalla (y la voz) y la pone cada
     * uno en su tablero: la cámara espera a verla (`esperando`), como con el
     * motor. Cada mensaje lleva la partida entera, así un mensaje perdido no
     * rompe nada (el siguiente la trae, y al unirse se pide con «hola»). Con
     * el reloj, cada uno manda lo que le queda: el tiempo del rival lo cuenta
     * su reloj, no lo que uno tarda en poner su jugada. Al terminar, la partida
     * queda en la cuenta de cada uno (ver guardarEnCuenta). */
    let distancia = null; // { codigo, canal, yo, color, nombre, rival, t }
    const CANAL_DISTANCIA = (codigo) => "tablero-distancia-" + codigo;
    const DIST_ID = Math.random().toString(36).slice(2, 10);
    function enviarDistancia(t) {
        if (!distancia || !distancia.canal || distancia.t !== t || !distancia.color) return;
        const r = t.reloj;
        distancia.canal.send({ type: "broadcast", event: "jugada", payload: { v: 1, de: DIST_ID, color: distancia.color, nombre: distancia.nombre,
            jugadas: t.juego.history(), resultado: resultadoDe(t) || null, reloj: r ? relojAhora(t) : null, ritmo: r ? { base: r.base, inc: r.inc } : null, t: Date.now() } });
    }
    function conectarDistancia(codigo, color) {
        const t = T();
        if (!t.cal) { avisar(cual(t) + "Primero calibra con la posición inicial: la partida a distancia empieza desde ahí.", "error"); return false; }
        dejarDistancia(true);
        t.juego = new window.Chess();
        t.resultadoMano = null; t.confirmadas = new Set(); t.mano = 0; t.reloj = null; t.dudas = 0; t.ilegales = 0;
        t.inicio = Date.now(); t.horas = []; t.horaResultado = null;
        t.quieta = null; t.recientes = []; t.ejercicio = null;
        distancia = { codigo, color, nombre: $("distancia-nombre").value.trim().slice(0, 40), rival: "", t };
        t.guion = color ? { tipo: "distancia", color, esperando: null } : null;
        const canal = window.sb.channel(CANAL_DISTANCIA(codigo));
        canal.on("broadcast", { event: "jugada" }, (msg) => recibirDistancia((msg && msg.payload) || {}));
        canal.on("broadcast", { event: "hola" }, (msg) => { const p = (msg && msg.payload) || {}; if (p.de === DIST_ID) return; if (typeof p.nombre === "string") distancia.rival = p.nombre.slice(0, 40); enviarDistancia(t); pintarDistancia(); });
        canal.subscribe((st) => { if (st === "SUBSCRIBED") canal.send({ type: "broadcast", event: "hola", payload: { v: 1, de: DIST_ID, nombre: distancia && distancia.nombre } }); });
        distancia.canal = canal;
        partidaCambio(t);
        pintarEntreno();
        pintarDistancia();
        return true;
    }
    function recibirDistancia(p) {
        if (!distancia || p.de === DIST_ID || !Array.isArray(p.jugadas) || p.jugadas.length > 600) return;
        const t = distancia.t;
        if (typeof p.nombre === "string" && p.nombre) distancia.rival = p.nombre.slice(0, 40);
        // Quien se unió todavía no tiene color: juega con el otro.
        if (!distancia.color && (p.color === "w" || p.color === "b")) {
            distancia.color = p.color === "w" ? "b" : "w";
            t.guion = { tipo: "distancia", color: distancia.color, esperando: null };
            estadoGuion(t, distancia.color === "w" ? "Juegas con blancas: te toca." : "Juegas con negras: espera la primera jugada de tu rival.");
            avisar(cual(t) + "Conectado con " + (distancia.rival || "tu rival") + ". Juegas con " + (distancia.color === "w" ? "blancas." : "negras."), "bien");
            pintarEntreno();
        }
        const g = t.guion;
        if (!g || g.tipo !== "distancia") { pintarDistancia(); return; }
        const rival = g.color === "w" ? "b" : "w";
        // El reloj: lo que le queda al rival lo dice su reloj.
        if (p.reloj && p.ritmo && Number.isFinite(p.reloj.w) && Number.isFinite(p.reloj.b)) {
            if (!t.reloj) t.reloj = { base: p.ritmo.base, inc: p.ritmo.inc, w: p.reloj.w, b: p.reloj.b, corre: t.juego.turn(), desde: Date.now(), pausa: false, bandera: null };
            else if (!t.reloj.bandera) t.reloj[rival] = Math.max(0, p.reloj[rival]);
            pintarReloj();
        }
        const mias = t.juego.history(), suyas = p.jugadas;
        const igualHasta = (n) => mias.slice(0, n).join(" ") === suyas.slice(0, n).join(" ");
        if (suyas.length === mias.length + 1 && igualHasta(mias.length) && t.juego.turn() === rival) {
            const nueva = suyas[suyas.length - 1];
            if (g.esperando !== nueva) {
                if (t.reloj && !t.reloj.bandera) { t.reloj.corre = g.color; t.reloj.desde = Date.now(); }
                pedirQuePonga(t, nueva, "Tu rival juega");
            }
        } else if (suyas.length < mias.length && igualHasta(suyas.length)) {
            enviarDistancia(t); // se perdió la mía: se la vuelvo a mandar
        } else if (!igualHasta(Math.max(suyas.length, mias.length)) && !(g.esperando && suyas.length === mias.length + 1)) {
            avisar(cual(t) + "Tu partida y la de tu rival ya no coinciden. Revisen las dos planillas.", "error");
        }
        // El resultado que marcó el rival (abandono, bandera, tablas de acuerdo).
        const res = ["1-0", "=", "0-1"].includes(p.resultado) ? p.resultado : null;
        if (res && !resultadoDe(t) && suyas.length <= t.juego.history().length) {
            t.resultadoMano = res;
            partidaCambio(t);
            finEntreno(t, "Se terminó: " + V.textoResultado(res));
            return;
        }
        pintarDistancia();
    }
    function dejarDistancia(callado) {
        if (distancia && distancia.canal) { try { window.sb.removeChannel(distancia.canal); } catch (e) { /* ya cerrado */ } }
        const t = distancia && distancia.t;
        distancia = null;
        if (t && t.guion && t.guion.tipo === "distancia") t.guion = null;
        if (!callado) { $("distancia-estado").textContent = "Dejaste la partida a distancia."; pintarEntreno(); }
        pintarDistancia();
    }
    // Un resultado marcado a mano (o la bandera) en una partida a distancia la termina.
    function terminoDistancia(t) {
        if (t.guion && t.guion.tipo === "distancia" && resultadoDe(t)) finEntreno(t, "Se terminó: " + V.textoResultado(resultadoDe(t)));
    }
    function rendirse() {
        const t = distancia && distancia.t;
        if (!t || !distancia.color || resultadoDe(t)) return;
        t.resultadoMano = distancia.color === "w" ? "0-1" : "1-0";
        partidaCambio(t);
        finEntreno(t, "Te rendiste: " + V.textoResultado(t.resultadoMano));
    }
    function pintarDistancia() {
        const activa = !!distancia;
        $("distancia-apagada").hidden = activa;
        $("distancia-encendida").hidden = !activa;
        if (!activa) return;
        const url = new URL("camara-tablero.html#d=" + distancia.codigo, location.href).href;
        $("distancia-codigo").textContent = distancia.codigo;
        const a = $("distancia-enlace"); a.href = url; a.textContent = url;
        $("distancia-whatsapp").href = "https://wa.me/?text=" + encodeURIComponent("Juguemos a distancia, cada uno en su tablero: " + url);
        $("distancia-con").textContent = (distancia.color ? "Juegas con " + (distancia.color === "w" ? "blancas" : "negras") : "Esperando el color…") + " · " + (distancia.rival ? "Rival: " + distancia.rival : "Esperando a tu rival…");
        $("btn-distancia-rendirse").hidden = !distancia.color || !!resultadoDe(distancia.t);
    }

    /* ── Transmitir en vivo ─────────────────────────────────────────────
     * Cada tablero con su código y su enlace; en un torneo, todos con el
     * código del torneo y su mesa. Solo manda: la partida entera cada vez que
     * cambia, y a quien recién llega y la pide («pedir»). Nunca toma nada de
     * lo que llega por el canal: lo que pasa en el tablero lo decide la
     * cámara. Un canal por código (con dos tableros del mismo torneo, uno
     * solo que contesta por los dos). */
    const canales = new Map(); // código → canal
    function codigoGuardado(t) {
        try { const c = localStorage.getItem(GUARDADO[t.i]); return V.codigoValido(c) ? c : null; } catch (e) { return null; }
    }
    function guardarCodigo(t, c) { try { localStorage.setItem(GUARDADO[t.i], c); } catch (e) { /* sin almacenamiento: un código por visita */ } }

    /* El retraso de la transmisión (lo elige quien transmite: nada, 5, 10,
     * 15 o 30 minutos), contra la ayuda desde afuera: se manda la partida
     * con las jugadas que tienen ya ese tiempo. Sale de la hora de cada
     * jugada, así que vale también después de recargar la página. Cuando la
     * partida termina, se manda entera: ya no hay a quién ayudar. */
    let retraso = 0;
    function vistaVivo(t) {
        const r = resultadoDe(t), total = t.juego.history().length, ahora = Date.now();
        let k = total, corte = ahora;
        if (retraso && !r) {
            corte = ahora - retraso * 60000;
            k = 0;
            while (k < total && !(t.horas[k] > corte)) k++; // sin hora: ya pasó hace rato
        }
        const base = k ? t.horas[k - 1] : t.inicio;
        return { juego: k === total ? t.juego : V.hasta(t.juego, k), resultado: k === total ? r : null, n: k, espera: base ? corte - base : null };
    }
    /* Lo que se manda: la partida entera la primera vez, cuando la piden
     * (alguien que recién llega o que se perdió algo) o cuando cambia algo que
     * no es una jugada más (otra partida, otros nombres, «Deshacer»); si no,
     * solo lo nuevo (V.loNuevo: unos 150 bytes en vez de la partida entera).
     * Cada 20 mensajes va la entera igual, por si alguien se perdió uno sin
     * darse cuenta. */
    /* Sin señal: la cámara sigue leyendo y anotando (la partida se guarda en
     * el celular), y se dice. Al volver, se manda entera: quien mira no se
     * pierde nada. Realtime se vuelve a conectar solo; «online» lo apura. */
    let estadoCanal = null;
    const sinRed = () => tableros.some((t) => t.vivo) && (navigator.onLine === false || (estadoCanal && estadoCanal !== "SUBSCRIBED"));
    function pintarRed() {
        const e = $("sin-red");
        const no = sinRed();
        if (e.hidden !== !no) e.hidden = !no;
    }
    window.addEventListener("online", () => { for (const t of tableros) if (t.vivo) enviarVivo(t, true); pintarRed(); });
    window.addEventListener("offline", pintarRed);
    setInterval(pintarRed, 2000);
    const idPartida = (t) => Math.round(t.inicio || 0).toString(36) + "-" + t.i;
    let bytesMandados = 0;
    function enviarVivo(t, entera) {
        if (!t.vivo) return;
        const canal = canales.get(t.vivo.codigo);
        if (!canal) return;
        const v = vistaVivo(t);
        t.enviadas = v.n;
        const id = idPartida(t), nombres = nombresDe(t), donde = dondeDe(t);
        const clave = JSON.stringify([id, nombres, donde, retraso]);
        const hist = v.juego.history(), e = t.enviado;
        const extra = { tiempos: tiemposDe(t).slice(0, v.n), espera: v.espera, retraso, id, mano: t.mano, reloj: retraso ? null : relojAhora(t), dudas: t.dudas || 0, equipo: equipoDe(t) };
        const sigue = !entera && e && e.clave === clave && e.cuenta < 20 && v.n >= e.n && hist.slice(0, e.n).join(" ") === e.jugadas;
        const payload = sigue ? V.loNuevo(id, v.juego, e.n, donde, v.resultado, extra) : V.estado(v.juego, nombres, donde, v.resultado, extra);
        t.enviado = { clave, n: v.n, resultado: v.resultado, jugadas: hist.join(" "), cuenta: sigue ? e.cuenta + 1 : 0 };
        bytesMandados += JSON.stringify(payload).length;
        canal.send({ type: "broadcast", event: "estado", payload });
    }
    // Con retraso, las jugadas van saliendo solas a medida que cumplen su tiempo.
    setInterval(() => { if (retraso) for (const t of tableros) if (t.vivo && vistaVivo(t).n !== t.enviadas) enviarVivo(t); }, 5000);
    function alertarArbitro(t, tipo, extra) {
        const canal = t.vivo && canales.get(t.vivo.codigo), donde = dondeDe(t);
        if (!canal || !donde || !donde.torneo) return false; // el árbitro es el de un torneo
        canal.send({ type: "broadcast", event: "alerta", payload: Object.assign({ v: 1, torneo: donde.torneo, ronda: donde.ronda, mesa: donde.mesa, tablero: donde.tablero || undefined, tipo: tipo || "ilegal", t: Date.now() }, extra) });
        return true;
    }
    const RETRASO = delPuesto("camara_retraso_v1");
    function elegirRetraso(min, guardar) {
        retraso = [0, 5, 10, 15, 30].includes(min) ? min : 0;
        $("vivo-retraso").value = String(retraso);
        if (guardar) {
            try {
                if (torneo) { torneo.retraso = retraso; localStorage.setItem(TORNEO, JSON.stringify({ id: torneo.id, codigo: torneo.codigo, retraso })); }
                else localStorage.setItem(RETRASO, String(retraso));
            } catch (e) { /* sin almacenamiento */ }
        }
        for (const t of tableros) enviarVivo(t);
        pintarVivo();
    }

    function empezarVivo(t, codigo) {
        pararVivo(t);
        t.vivo = { codigo };
        if (!canales.has(codigo)) canalDe(codigo);
        else enviarVivo(t, true);
        if (!torneo) guardarCodigo(t, codigo);
        pintarVivo();
    }
    // Un canal por código: lo usan los tableros que transmiten y el árbitro
    // adjunto que escucha (ver queMesa).
    function canalDe(codigo) {
        if (canales.has(codigo)) return canales.get(codigo);
        const canal = window.sb.channel(V.canal(codigo));
        // Quien pide puede decir qué mesa le falta: contesta solo esa.
        canal.on("broadcast", { event: "pedir" }, (msg) => {
            const mesa = msg && msg.payload && Number(msg.payload.mesa), tb = msg && msg.payload && Number(msg.payload.tablero);
            tableros.filter((o) => o.vivo && o.vivo.codigo === codigo && (!mesa || ((o.mesa || o.simul) === mesa && (!tb || o.tablero === tb)))).forEach((o) => enviarVivo(o, true));
        });
        canal.on("broadcast", { event: "estado" }, (msg) => oirMesa(codigo, (msg && msg.payload) || {}));
        canal.subscribe((st) => {
            if (canales.get(codigo) !== canal) return; // uno viejo, ya reemplazado
            estadoCanal = st;
            pintarRed();
            if (st === "CHANNEL_ERROR" || st === "TIMED_OUT" || st === "CLOSED") { reconectarCanal(codigo); return; }
            if (st !== "SUBSCRIBED") return;
            intentosCanal = 0;
            tableros.filter((o) => o.vivo && o.vivo.codigo === codigo).forEach((o) => { enviarVivo(o, true); latir(o); });
            if (escuchando === codigo) canal.send({ type: "broadcast", event: "pedir", payload: {} });
        });
        canales.set(codigo, canal);
        return canal;
    }
    /* Si el canal se cae (y Realtime no lo levanta solo), se arma de nuevo,
     * esperando cada vez más; al volver, cada tablero manda su partida entera. */
    let intentosCanal = 0;
    const reconectando = new Set();
    function reconectarCanal(codigo) {
        if (reconectando.has(codigo)) return;
        reconectando.add(codigo);
        setTimeout(() => {
            reconectando.delete(codigo);
            const usan = tableros.some((o) => o.vivo && o.vivo.codigo === codigo) || escuchando === codigo;
            if (!usan) return;
            const viejo = canales.get(codigo);
            canales.delete(codigo);
            try { if (viejo) window.sb.removeChannel(viejo); } catch (e) { /* ya cerrado */ }
            canalDe(codigo);
        }, espera(intentosCanal++));
    }
    function pararVivo(t) {
        const codigo = t.vivo && t.vivo.codigo;
        t.vivo = null; t.enviado = null;
        if (codigo && codigo !== escuchando && !tableros.some((o) => o.vivo && o.vivo.codigo === codigo)) {
            try { window.sb.removeChannel(canales.get(codigo)); } catch (e) { /* ya cerrado */ }
            canales.delete(codigo);
        }
        pintarVivo();
    }
    function pintarVivo() {
        const t = T();
        $("vivo-apagado").hidden = !!t.vivo;
        $("vivo-encendido").hidden = !t.vivo;
        $("btn-vivo-nuevo").hidden = !!torneo; // en un torneo, el código es el del torneo
        if (!t.vivo) return;
        const url = V.enlace(t.vivo.codigo, torneo && torneo.id);
        const a = $("vivo-enlace");
        a.href = url; a.textContent = url;
        $("vivo-codigo").textContent = t.vivo.codigo + (torneo && t.mesa ? " · mesa " + t.mesa + (t.tablero ? " · tablero " + t.tablero : "") : "")
            + (!torneo && t.simul ? (t.amistosa ? " · mesa " + t.simul : " · tablero " + t.simul + " de la simultánea") : "") + (retraso ? " · con " + retraso + " minutos de retraso" : "");
        // En una simultánea, el enlace de cada alumno abre su tablero en grande.
        $("vivo-alumno").hidden = !(!torneo && t.simul && !t.amistosa);
        if (!torneo && t.simul) { const al = $("vivo-enlace-alumno"); al.href = al.textContent = url + "&m=" + t.simul; }
        $("vivo-whatsapp").href = "https://wa.me/?text=" + encodeURIComponent((torneo ? "Mira el torneo en vivo: " : "Mira la partida en vivo: ") + url);
        const qr = $("vivo-qr");
        if (qr.dataset.url === url) return;
        qr.dataset.url = url;
        qr.textContent = "";
        // En modo mesa no se muestra: ni se carga la librería del QR.
        if (document.documentElement.classList.contains("camara-mesa")) return;
        cargarQr().then(() => {
            if (qr.dataset.url !== url) return;
            const svg = window.QrSvg.dibujar(url, torneo ? "Código QR para ver el torneo en vivo" : "Código QR para ver la partida en vivo");
            if (svg) qr.replaceChildren(svg);
        }, () => { /* sin el QR: queda el enlace */ });
    }
    /* La librería del QR (57 KB) se carga recién cuando hace falta: el
     * celular que va encima de una mesa nunca la usa. */
    let cargaQr = null;
    function cargarQr() {
        const una = (src) => new Promise((ok, mal) => { const sc = document.createElement("script"); sc.src = src; sc.onload = ok; sc.onerror = () => mal(new Error(src)); document.head.append(sc); });
        if (!cargaQr) cargaQr = (window.qrcode ? Promise.resolve() : una("js/vendor/qrcode.js")).then(() => (window.QrSvg ? null : una("js/qr-svg.js")));
        cargaQr.catch(() => { cargaQr = null; });
        return cargaQr;
    }

    /* ── Un torneo de Pareo Integral ────────────────────────────────────
     * La cámara queda fija en una MESA (física): en cada ronda se sientan
     * otros. Los nombres salen del torneo publicado, de la ronda en que se
     * calibró la partida; cuando Pareo empareja la ronda siguiente, se avisa
     * para empezar la partida nueva. Se vuelve a leer el torneo cada minuto. */
    const TORNEO = "camara_torneo_v1", MESA = delPuesto("camara_mesa_v1") + "_";
    let torneo = null; // { id, nombre, datos, codigo }
    let relojTorneo = null;

    /* El lugar de la cámara: su mesa y, en un torneo por equipos, su tablero
     * (cada tablero de un encuentro es una partida). Se guarda como «5» o
     * «5.2». */
    const lugarTexto = (t) => (t.mesa ? t.mesa + (t.tablero ? "." + t.tablero : "") : "");
    function ponerLugar(t, texto) {
        const m = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(String(texto || ""));
        t.mesa = m ? Number(m[1]) : null;
        t.tablero = m && m[2] ? Number(m[2]) : null;
    }
    const esSuya = (x, t) => x.mesa === t.mesa && (x.tablero || null) === (t.tablero || null);
    const lugarDe = (t) => V.lugar({ mesa: t.mesa, tablero: t.tablero });

    function nombresDe(t) {
        if (torneo && t.mesa) {
            const r = V.mesasDe(torneo.datos, t.ronda);
            const m = r && r.mesas.find((x) => esSuya(x, t));
            if (m) return { blancas: m.blancas, negras: m.negras };
        }
        return t.nombres;
    }
    const dondeDe = (t) => (torneo && t.mesa ? { torneo: torneo.id, ronda: t.ronda || ultimaRonda(), mesa: t.mesa, tablero: t.tablero || null }
        : !torneo && t.simul ? { simul: true, mesa: t.simul, amistosa: !!t.amistosa } : null); // una simultánea (su tablero) o partidas amistosas (su mesa), sin torneo
    const ultimaRonda = () => { const r = torneo && V.mesasDe(torneo.datos); return r ? r.ronda : null; };

    async function leerTorneo(id) {
        const { data, error } = await window.sb.from("pareo_publicados").select("id,nombre,datos").eq("id", id).maybeSingle();
        if (error) throw error;
        return data;
    }

    /* El último torneo leído se guarda en el celular: si se recarga la
     * página sin señal, la mesa sigue con sus nombres (hasta 400 KB). */
    const TORNEO_DATOS = "camara_torneo_datos_v1";
    async function usarTorneo(id, codigo) {
        let fila;
        try {
            fila = await leerTorneo(id);
            try { const x = JSON.stringify(fila); if (fila && x.length < 400000) localStorage.setItem(TORNEO_DATOS, x); } catch (e) { /* sin almacenamiento */ }
        } catch (e) {
            try { fila = JSON.parse(localStorage.getItem(TORNEO_DATOS) || "null"); } catch (x) { fila = null; }
            if (!fila || fila.id !== id) { avisar("No se pudo leer el torneo. Revisa la conexión y vuelve a intentar.", "error"); return "red"; }
        }
        if (!fila) { avisar("No encuentro ese torneo en Torneos en Pareo Integral. Revisa el enlace.", "error"); return; }
        if (!V.mesasDe(fila.datos)) { avisar("Ese torneo todavía no tiene ninguna ronda emparejada.", "error"); return; }
        torneo = { id: fila.id, nombre: fila.nombre || (fila.datos && fila.datos.nombre) || "Torneo", datos: fila.datos, codigo: V.codigoValido(codigo) ? codigo : V.nuevoCodigo() };
        // El retraso es del torneo (todas sus cámaras igual): el que ya tenía, si es el mismo.
        let antes = null;
        try { antes = JSON.parse(localStorage.getItem(TORNEO) || "null"); } catch (e) { /* nada */ }
        torneo.retraso = antes && antes.id === torneo.id && antes.retraso ? antes.retraso : retraso;
        try { localStorage.setItem(TORNEO, JSON.stringify({ id: torneo.id, codigo: torneo.codigo, retraso: torneo.retraso })); } catch (e) { /* sin almacenamiento */ }
        retraso = torneo.retraso; $("vivo-retraso").value = String(retraso);
        for (const t of tableros) {
            let m = null;
            try { m = localStorage.getItem(MESA + t.i); } catch (e) { /* sin almacenamiento */ }
            ponerLugar(t, m); t.ronda = t.ronda || ultimaRonda();
        }
        pintarTorneo();
        clearInterval(relojTorneo);
        relojTorneo = setInterval(refrescarTorneo, 60000);
        // Lo que ya se transmitía pasa al canal del torneo.
        for (const t of tableros) if (t.vivo) empezarVivo(t, torneo.codigo);
        avisar("Torneo elegido: " + torneo.nombre + ". Elige en qué " + (torneo.datos.tipo === "equipos" ? "mesa y tablero" : "mesa") + " está esta cámara.", "bien");
    }

    async function refrescarTorneo() {
        if (!torneo) return;
        let fila;
        try { fila = await leerTorneo(torneo.id); } catch (e) { return; /* se vuelve a intentar al minuto */ }
        if (!fila || !V.mesasDe(fila.datos)) return;
        const antes = ultimaRonda();
        torneo.datos = fila.datos;
        const ahora = ultimaRonda();
        pintarTorneo();
        if (ahora > antes) {
            const t = T(), m = t.mesa && V.mesasDe(torneo.datos).mesas.find((x) => esSuya(x, t));
            avisar("Empezó la ronda " + ahora + (m ? ": en la " + lugarDe(t).toLowerCase() + " juegan " + m.blancas + " y " + m.negras : "") + ". Pon las piezas en la posición inicial y toca «Calibrar con la posición inicial».", "bien");
        }
    }

    function dejarTorneo() {
        torneo = null;
        clearInterval(relojTorneo);
        try { localStorage.removeItem(TORNEO); } catch (e) { /* sin almacenamiento */ }
        const oido = escuchando;
        escuchando = null; vistas.clear();
        $("que-mesa-msg").textContent = ""; $("que-mesa-lista").textContent = "";
        for (const t of tableros) { if (t.vivo) pararVivo(t); t.mesa = null; t.tablero = null; }
        if (oido && canales.has(oido)) { try { window.sb.removeChannel(canales.get(oido)); } catch (e) { /* ya cerrado */ } canales.delete(oido); }
        pintarTorneo();
    }

    function elegirMesa(texto) {
        const t = T();
        ponerLugar(t, texto);
        try { if (t.mesa) localStorage.setItem(MESA + t.i, lugarTexto(t)); else localStorage.removeItem(MESA + t.i); } catch (e) { /* sin almacenamiento */ }
        pintarTorneo(); // los nombres de esta mesa, en la ronda de la partida que se anota
        enviarVivo(t);
        pintarVivo();
    }

    function pintarTorneo() {
        $("torneo-elegir").hidden = !!torneo;
        $("torneo-elegido").hidden = !torneo;
        const conTorneo = !!(torneo && T().mesa);
        $("vivo-blancas").readOnly = conTorneo;
        $("vivo-negras").readOnly = conTorneo;
        if (!torneo) return;
        $("torneo-nombre").textContent = torneo.nombre;
        const r = V.mesasDe(torneo.datos);
        $("torneo-ronda").textContent = String(r.ronda);
        $("torneo-codigo").value = torneo.codigo;
        const sel = $("torneo-mesa");
        sel.textContent = "";
        const vacia = document.createElement("option");
        vacia.value = ""; vacia.textContent = torneo.datos.tipo === "equipos" ? "Elige la mesa y el tablero…" : "Elige la mesa…";
        sel.append(vacia);
        r.mesas.forEach((m) => {
            const o = document.createElement("option");
            o.value = lugarTexto(m);
            o.textContent = V.lugar(m) + ": " + m.blancas + " – " + m.negras + (m.equipoBlancas ? " (" + m.equipoBlancas + " – " + m.equipoNegras + ")" : "");
            sel.append(o);
        });
        sel.value = lugarTexto(T());
        if (T().mesa) { const nm = nombresDe(T()); $("vivo-blancas").value = nm.blancas || ""; $("vivo-negras").value = nm.negras || ""; }
    }

    /* ── La cámara del árbitro adjunto ──────────────────────────────────
     * Con el torneo elegido (y sin quedarse en una mesa), el adjunto apunta
     * a cualquier tablero de la sala y toca «¿Qué mesa es?»: la cámara
     * escucha lo que transmiten las cámaras del torneo y busca cuál de esas
     * posiciones explica lo que ve (la misma cuenta que «¿Está bien
     * armada?», sin calibrar: buscarGiro calibra con cada posición). Dice la
     * mesa, si coincide casilla por casilla y, si no, cuáles no calzan: así
     * se ve en la sala si una cámara anotó mal o alguien movió una pieza. */
    let escuchando = null;
    const vistas = new Map(); // las partidas de las cámaras del torneo, por mesa
    function oirMesa(codigo, p) {
        if (codigo !== escuchando || !torneo) return;
        const antes = [...vistas.values()].find((x) => x.mesa === p.mesa && (x.tablero || 0) === (p.tablero || 0)) || null;
        const d = V.leer(p, antes);
        if (!d) return;
        if (d.falta) { canalDe(codigo).send({ type: "broadcast", event: "pedir", payload: { mesa: p.mesa, tablero: p.tablero || undefined } }); return; }
        if (d.torneo !== torneo.id || !d.mesa) return;
        vistas.set(V.clave(d), d);
    }
    function escucharMesas() {
        if (escuchando === torneo.codigo) return false;
        escuchando = torneo.codigo;
        vistas.clear();
        const ya = canales.has(escuchando);
        const canal = canalDe(escuchando);
        if (ya) canal.send({ type: "broadcast", event: "pedir", payload: {} });
        return true;
    }
    async function queMesa() {
        const t = T(), msg = $("que-mesa-msg"), lista = $("que-mesa-lista");
        lista.textContent = "";
        if (!torneo) return;
        if (t.esquinas.length !== 4) { msg.textContent = "Primero apunta al tablero y toca «Buscar el tablero» (o marca sus esquinas)."; return; }
        if (escucharMesas() || !vistas.size) {
            msg.textContent = "Pidiendo las partidas a las cámaras del torneo…";
            await new Promise((ok) => setTimeout(ok, 2500));
        }
        // Las de las cámaras de la sala y las de este mismo aparato.
        const candidatas = [...vistas.values()].map((d) => ({ d, juego: d.juego }))
            .concat(tableros.filter((o) => o !== t && o.mesa).map((o) => ({ d: Object.assign({ mesa: o.mesa, tablero: o.tablero }, nombresDe(o)), juego: o.juego })));
        if (!candidatas.length) { msg.textContent = "Ninguna cámara del torneo está transmitiendo (con el código " + torneo.codigo + ")."; return; }
        const notas = candidatas.map((c) => {
            const g = buscarGiro(t, esperada(c.juego));
            return Object.assign({ bien: g ? g.bien : 0, lectura: g && g.lectura }, c);
        }).sort((a, b) => b.bien - a.bien);
        const m = notas[0];
        if (!m.lectura || m.bien < 48) { msg.textContent = "No se parece a ninguna de las " + candidatas.length + " partidas que transmiten las cámaras (la más parecida calza en " + m.bien + " de 64 casillas). Revisa que la cuadrícula calce con el tablero."; return; }
        const lugar = V.lugar(m.d);
        const quien = "la " + lugar[0].toLowerCase() + lugar.slice(1) + (m.d.blancas || m.d.negras ? " (" + (m.d.blancas || "?") + " – " + (m.d.negras || "?") + ")" : "");
        const empate = notas.filter((x) => x.bien === m.bien && x !== m).map((x) => V.lugar(x.d));
        const otras = empate.length ? " Calza igual con " + empate.join(", ") + ": tienen la misma posición." : "";
        if (m.bien === 64) { msg.textContent = "Es " + quien + ": coincide con la partida transmitida (64 de 64 casillas)." + otras; return; }
        msg.textContent = "Parece " + quien + ", pero " + (64 - m.bien === 1 ? "1 casilla no coincide" : (64 - m.bien) + " casillas no coinciden") + " con la partida transmitida: puede que la cámara de esa mesa haya anotado mal o que se haya movido una pieza." + otras;
        diferencias(m.lectura, m.juego).slice(0, 12).forEach((x) => { const li = document.createElement("li"); li.textContent = x[0].toUpperCase() + x.slice(1) + "."; lista.append(li); });
    }

    /* Un QR por mesa, para pegarlo en la mesa: se escanea con el celular que
     * va encima y la cámara se abre con el torneo, el código y la mesa puestos
     * (y empieza a transmitir). Va después del # (no llega al servidor):
     * «camara-tablero.html#t=<id del torneo>&c=<código>&m=<mesa>&r=<retraso>»,
     * y en un torneo por equipos también «&b=<tablero>».
     * Con el QR la cámara anda SIN CUENTA, en «modo mesa» (ver init). La hoja
     * sale solo al imprimir, con la marca de agua de Ajedrez Integral. */
    const enlaceMesa = (m) => V.enlaceCamara({ torneo: torneo.id, codigo: torneo.codigo, mesa: m.mesa, tablero: m.tablero, retraso });
    function deLaDireccion() {
        const x = new URLSearchParams(location.hash.replace(/^#/, ""));
        const id = V.torneoDe(x.get("t")), c = (x.get("c") || "").toLowerCase(), m = Number(x.get("m")), r = Number(x.get("r")) || 0;
        // Partidas amistosas: «#a=1&c=<código>&m=<mesa>&n=<nombre>», sin torneo.
        if (x.get("a") === "1") return V.codigoValido(c) && Number.isInteger(m) && m >= 1 && m <= 99 ? { amistosa: true, codigo: c, mesa: m, nombre: (x.get("n") || "").trim().slice(0, 60) } : null;
        const b = x.has("b") ? Number(x.get("b")) : null;
        if (b !== null && !(Number.isInteger(b) && b >= 1 && b <= 12)) return null;
        return id && V.codigoValido(c) && Number.isInteger(m) && m >= 1 && m <= 999 ? { id, codigo: c, mesa: m, tablero: b, retraso: r } : null;
    }
    const AYUDA_QR = "Escanéalo con el celular que va encima de esta mesa, sin cuenta: la cámara se abre en esta mesa y transmite.";
    function imprimirQr() {
        if (!torneo) return;
        hojaQr(V.mesasDe(torneo.datos).mesas.map((m) => ({ titulo: V.lugar(m), sub: torneo.nombre, enlace: enlaceMesa(m), ayuda: AYUDA_QR })));
    }
    /* La hoja de QR (de un torneo o de partidas amistosas): una tarjeta por
     * QR, { titulo, sub, enlace, ayuda }. Sale solo al imprimir. */
    async function hojaQr(tarjetas) {
        try { await cargarQr(); } catch (e) { avisar("No se pudo cargar lo que dibuja los QR. Revisa la conexión y vuelve a intentar.", "error"); return; }
        const hoja = $("hoja-qr");
        hoja.textContent = "";
        const el = (tag, clase, texto) => { const e = document.createElement(tag); e.className = clase; if (texto) e.textContent = texto; return e; };
        for (const x of tarjetas) {
            const tarjeta = el("div", "hoja-qr-mesa");
            tarjeta.dataset.enlace = x.enlace;
            const qr = el("div", "hoja-qr-codigo");
            const svg = window.QrSvg.dibujar(x.enlace, "Código QR: " + x.titulo.toLowerCase());
            if (svg) qr.append(svg);
            tarjeta.append(el("p", "hoja-qr-numero", x.titulo), el("p", "hoja-qr-torneo", x.sub), qr, el("p", "hoja-qr-ayuda", x.ayuda));
            hoja.append(tarjeta);
        }
        document.body.classList.add("imprimir-qr");
        window.print();
    }

    /* Partidas amistosas, sin torneo: un QR por mesa con el mismo código.
     * Por dentro es una simultánea (cada cámara su número, el mismo canal),
     * pero quien mira ve «Mesa N». El código se guarda en el aparato: los
     * QR ya impresos siguen sirviendo hasta empezar otras. */
    const AMISTOSAS = "camara_amistosas_v1";
    let amistosas = null; // { codigo, nombre, mesas }
    try { const x = JSON.parse(localStorage.getItem(AMISTOSAS) || "null"); if (x && V.codigoValido(x.codigo)) amistosas = x; } catch (e) { /* sin almacenamiento */ }
    const enlaceAmistosa = (m) => new URL("camara-tablero.html#a=1&c=" + amistosas.codigo + "&m=" + m + (amistosas.nombre ? "&n=" + encodeURIComponent(amistosas.nombre) : ""), location.href).href;
    function pintarAmistosas() {
        $("amistosas-hay").hidden = $("btn-amistosas-nuevas").hidden = !amistosas;
        if (!amistosas) return;
        $("amistosas-codigo").textContent = amistosas.codigo;
        const a = $("amistosas-enlace");
        a.href = a.textContent = V.enlace(amistosas.codigo);
        if (!$("amistosas-nombre").value && amistosas.nombre) $("amistosas-nombre").value = amistosas.nombre;
    }
    function imprimirAmistosas() {
        const n = Number($("amistosas-mesas").value);
        if (!(Number.isInteger(n) && n >= 1 && n <= 50)) { avisar("Escribe cuántas mesas son: de 1 a 50.", "error"); $("amistosas-mesas").focus(); return; }
        amistosas = { codigo: amistosas ? amistosas.codigo : V.nuevoCodigo(), nombre: $("amistosas-nombre").value.trim().slice(0, 60), mesas: n };
        try { localStorage.setItem(AMISTOSAS, JSON.stringify(amistosas)); } catch (e) { /* sin almacenamiento */ }
        pintarAmistosas();
        const sub = amistosas.nombre || "Partidas amistosas";
        const tarjetas = [];
        for (let m = 1; m <= n; m++) tarjetas.push({ titulo: "Mesa " + m, sub, enlace: enlaceAmistosa(m), ayuda: AYUDA_QR });
        tarjetas.push({ titulo: "Para mirarlas", sub, enlace: V.enlace(amistosas.codigo), ayuda: "Escanéalo para ver todas las partidas en vivo, en el celular o en un proyector. Sin cuenta." });
        hojaQr(tarjetas);
    }
    function nuevasAmistosas() {
        amistosas = null;
        try { localStorage.removeItem(AMISTOSAS); } catch (e) { /* sin almacenamiento */ }
        pintarAmistosas();
        avisar("Listo: los QR que imprimas ahora llevan un código nuevo. Los de antes ya no se juntan con estos.", "bien");
    }
    window.addEventListener("afterprint", () => document.body.classList.remove("imprimir-qr", "imprimir-hoja"));

    /* La hoja para pegar en la mesa: lo que los jugadores tienen que saber de
     * una mesa con cámara y VAR. Sale solo al imprimir, con la marca de agua. */
    function imprimirHojaMesa() {
        const t = T(), hoja = $("hoja-mesa");
        hoja.textContent = "";
        const el = (tag, clase, texto) => { const e = document.createElement(tag); e.className = clase; if (texto) e.textContent = texto; return e; };
        hoja.append(el("p", "hoja-mesa-titulo", "Esta mesa tiene cámara"));
        const donde = [t.mesa ? lugarDe(t) : "", torneo ? torneo.nombre : ""].filter(Boolean).join(" · ");
        if (donde) hoja.append(el("p", "hoja-mesa-lugar", donde));
        const lista = el("ol", "hoja-mesa-lista");
        for (const x of [
            "No muevas ni tapes el celular que está encima del tablero.",
            "La cámara anota la partida. Si duda, el árbitro la corrige: tú juega y anota como siempre.",
            "Si hay un reclamo (una pieza tocada, el reloj, una jugada ilegal), detén el reloj y llama al árbitro. Él puede revisar el video de los últimos minutos (el VAR).",
            "Quien decide es el árbitro, no la cámara.",
            "El video queda solo en este celular: no se manda a ningún lado y se borra al terminar.",
        ]) lista.append(el("li", "", x));
        hoja.append(lista, el("p", "hoja-mesa-pie", "Ajedrez Integral · Notara, la cámara que lee el tablero"));
        document.body.classList.add("imprimir-hoja");
        window.print();
    }
    $("btn-hoja-mesa").addEventListener("click", imprimirHojaMesa);

    /* Los torneos que se juegan estos días, para no tener que pegar el
     * enlace: los publicados con fecha de hace tres días a mañana, en hora
     * de Costa Rica. */
    async function torneosDeEstosDias() {
        const H = window.HoraCR, hoy = H.hoy();
        const { data, error } = await window.sb.from("pareo_publicados").select("id,nombre,fecha,rondas")
            .gte("fecha", H.sumarDias(hoy, -3)).lte("fecha", H.sumarDias(hoy, 1)).eq("oculto", false)
            .order("fecha", { ascending: false }).range(0, 49);
        if (error) return [];
        return (data || []).filter((x) => x.rondas > 0);
    }
    async function pintarListaTorneos() {
        const caja = $("torneo-lista");
        caja.textContent = "";
        const lista = await torneosDeEstosDias();
        if (!lista.length) { caja.textContent = "No hay torneos con rondas emparejadas estos días: pega el enlace del torneo."; return; }
        for (const x of lista) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "text-left bg-white dark:bg-brand-900 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 text-sm text-brand-800 dark:text-brand-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            b.textContent = x.nombre + " · ronda " + x.rondas;
            b.addEventListener("click", () => usarTorneo(x.id, $("torneo-codigo-unirse").value.trim().toLowerCase()));
            caja.append(b);
        }
    }

    /* ── Leer un video grabado ───────────────────────────────────────────
     * El mismo lector que la cámara, sobre un video del celular: se ubica el
     * tablero en la primera imagen, se calibra y el video corre (normal, al
     * doble o a cuatro veces) mientras se leen sus imágenes. La hora de cada
     * jugada es la de adentro del video, no la de ahora. Sirve para la mesa
     * que no tuvo transmisión y para reconstruir una partida después de un
     * reclamo; y el VAR revisa el video mismo. No sale del aparato. */
    let archivoVideo = null;
    const horaPartida = () => (archivoVideo && fuente === video ? archivoVideo.inicio + video.currentTime * 1000 : Date.now());
    const mmss = (seg) => { const s = Math.max(0, Math.floor(seg)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
    function soltarCamara() {
        pedidoCamara++; // una cámara que todavía se estaba abriendo ya no entra
        camaraAbierta = false; clearTimeout(reabriendo); reabriendo = null;
        if (video.srcObject) { video.srcObject.getTracks().forEach((x) => x.stop()); video.srcObject = null; }
        if (pantalla) { pantalla.release().catch(() => {}); pantalla = null; $("pantalla-encendida").hidden = true; }
        if (grabador) grabador.parar();
        pintarVar();
    }
    function dejarVideo() {
        if (!archivoVideo) return;
        video.pause();
        video.removeAttribute("src");
        video.load();
        URL.revokeObjectURL(archivoVideo.url);
        archivoVideo = null;
        if (fuente === video) fuente = null;
        $("video-controles").hidden = true;
        pintarVar();
    }
    async function usarVideo(archivo) {
        if (!archivo) return;
        soltarCamara(); dejarVideo();
        const url = URL.createObjectURL(archivo);
        try {
            await new Promise((listo, mal) => { video.onloadeddata = listo; video.onerror = mal; video.src = url; });
        } catch (e) {
            URL.revokeObjectURL(url); video.removeAttribute("src");
            avisar("No se pudo abrir ese video. Prueba con uno en MP4 o WebM, como los que graba el celular.", "error");
            return;
        } finally { video.onloadeddata = video.onerror = null; }
        const dur = await CamaraVar.duracion(video);
        video.pause(); video.currentTime = 0;
        archivoVideo = { url, blob: archivo, nombre: archivo.name || "video", inicio: Date.now(), dur };
        nuevaFuente(video, video.videoWidth || 640, video.videoHeight || 480);
        $("video-controles").hidden = false;
        pintarVideo(); pintarVar();
        avisar("Video abierto (" + mmss(dur) + "). Ubica el tablero en esta primera imagen, calibra y toca «Leer el video».", "bien");
    }
    function pintarVideo() {
        if (!archivoVideo) return;
        $("btn-video-leer").textContent = video.paused ? (video.ended || video.currentTime >= archivoVideo.dur - 0.05 ? "Leerlo otra vez" : "Leer el video") : "Pausar";
        const txt = mmss(video.currentTime) + " de " + mmss(archivoVideo.dur);
        if ($("video-progreso").textContent !== txt) $("video-progreso").textContent = txt;
    }
    $("video-archivo").addEventListener("change", (e) => usarVideo(e.target.files[0]));
    $("btn-video-leer").addEventListener("click", () => {
        if (!archivoVideo) return;
        if (!video.paused) { video.pause(); pintarVideo(); return; }
        if (!tableros.some((t) => t.cal)) { avisar("Primero ubica el tablero y calibra: así la cámara sabe qué hay en cada casilla.", "error"); return; }
        if (video.ended) video.currentTime = 0;
        video.playbackRate = Number($("video-velocidad").value) || 1;
        video.play().then(pintarVideo).catch(() => avisar("Este navegador no deja reproducir el video.", "error"));
    });
    $("video-velocidad").addEventListener("change", () => { video.playbackRate = Number($("video-velocidad").value) || 1; });
    video.addEventListener("ended", () => {
        if (!archivoVideo) return;
        pintarVideo();
        const t = T(), n = t.juego.history().length;
        avisar(cual(t) + "Terminó el video: " + (n === 1 ? "se anotó 1 jugada" : "se anotaron " + n + " jugadas") + ". Revisa la partida a la derecha: puedes copiar el PGN o bajar las planillas.", "bien");
    });
    setInterval(pintarVideo, 500);

    /* ── El VAR (ver js/camara-var.js) ─────────────────────────────────── */
    const VAR_SI = delPuesto("camara_var_v1");
    const grabador = window.CamaraVar && CamaraVar.tipo() ? CamaraVar.grabador({ minutos: 10, trozoMs: 60000 }) : null;
    let varSi = false, varTrozos = [], varTrozo = null, varUrl = null, varAbiertoDeAfuera = false;
    function encenderVar(si) {
        varSi = !!si && !!grabador;
        try { localStorage.setItem(VAR_SI, varSi ? "1" : "0"); } catch (e) { /* solo por esta visita */ }
        if (grabador && varSi && video.srcObject) grabador.empezar(video.srcObject);
        if (grabador && !varSi) { grabador.parar(); grabador.borrar(); }
        pintarVar();
    }
    function pintarVar() {
        const e = $("var-estado");
        $("var-grabar").checked = varSi;
        $("var-grabar").disabled = !grabador;
        const txt = !grabador ? "Este navegador no puede grabar video: aquí no hay VAR (prueba con Chrome o Safari al día)."
            : archivoVideo ? "Con un video grabado, se revisa el video mismo."
            : !varSi ? "No se está grabando."
            : !grabador.grabando() ? "Se empieza a grabar al abrir la cámara."
            : "● Grabando los últimos 10 minutos" + (grabador.desde() ? " (desde las " + HoraCR.hora(new Date(grabador.desde()), { hour: "numeric", minute: "2-digit", second: "2-digit" }) + ")" : "") + ", solo en este celular · " + grabador.megas() + " MB.";
        const n = varSi && grabador && grabador.desde() ? tocadas(T()).filter((x) => x.h >= grabador.desde()).length : 0;
        const pista = n ? " Para revisar: " + (n === 1 ? "1 posible pieza tocada." : n + " posibles piezas tocadas.") : "";
        if (e.textContent !== txt + pista) e.textContent = txt + pista;
        $("btn-var").disabled = !(archivoVideo || (grabador && (grabador.grabando() || grabador.trozos().length)));
        $("btn-var-marcar").disabled = !(archivoVideo || (grabador && grabador.grabando()));
        const u = varSi && !archivoVideo ? malPuesto(T()) : "";
        $("var-ubicacion").hidden = !u;
        if ($("var-ubicacion").textContent !== u) $("var-ubicacion").textContent = u;
    }
    setInterval(pintarVar, 5000);

    /* ¿Se notaría un toque en el video? Con el tablero calibrado se sabe qué
     * tanto de la imagen ocupa y qué tan de lado está: muy chico (el celular
     * lejos o con zoom de menos) o muy torcido (de costado), una mano que roza
     * una pieza no se ve. Solo un aviso: la cámara sigue leyendo igual. */
    function malPuesto(t) {
        if (!t || t.esquinas.length !== 4 || !limpio.width) return "";
        const q = D.ordenar(t.esquinas);
        let area = 0;
        for (let k = 0; k < 4; k++) { const [x1, y1] = q[k], [x2, y2] = q[(k + 1) % 4]; area += x1 * y2 - x2 * y1; }
        const parte = Math.abs(area) / 2 / (limpio.width * limpio.height);
        const lado = (k) => Math.hypot(q[(k + 1) % 4][0] - q[k][0], q[(k + 1) % 4][1] - q[k][1]);
        const lados = [0, 1, 2, 3].map(lado);
        const torcido = Math.min(lados[0], lados[2]) / Math.max(lados[0], lados[2]) < 0.6 || Math.min(lados[1], lados[3]) / Math.max(lados[1], lados[3]) < 0.6;
        if (parte < 0.15) return "⚠️ El tablero ocupa poco de la imagen (" + Math.round(parte * 100) + " %): en el video del VAR un toque de pieza casi no se va a notar. Acerca el celular o ponlo más alto, justo encima del tablero.";
        if (torcido) return "⚠️ El celular mira el tablero muy de lado: en el video del VAR una mano puede tapar la pieza que toca. Ponlo más encima del tablero, mirando hacia abajo.";
        return "";
    }

    /* «Marcar este momento»: el árbitro vio algo (o le avisaron) y lo deja
     * marcado con su hora, aunque nadie reclame todavía. Ese minuto del video
     * no se borra (ver js/camara-var.js) y la marca sale en el VAR. */
    function marcarMomento(t) {
        t = t || T();
        const h = horaPartida();
        t.marcados.push({ h });
        if (t.marcados.length > 50) t.marcados.shift();
        if (grabador && !archivoVideo) grabador.fijar(h);
        avisar(cual(t) + "📍 Momento marcado (" + HoraCR.hora(new Date(h), { hour: "numeric", minute: "2-digit", second: "2-digit" }) + ")" + (archivoVideo ? "." : ": ese minuto del video queda guardado aunque pasen los 10 minutos. Está en «Revisar el video»."), "bien");
        return h;
    }

    // Lo que se puede revisar: cada jugada y cada vez que algo tapó el tablero, lo último primero.
    /* Posible pieza tocada: antes de una jugada, una mano que tapó o movió
     * una pieza PROPIA de quien jugó y se fue sin tocar la que después jugó
     * (la mano junta todo lo que tapó mientras estuvo; ver procesar). Es una
     * pista para el árbitro, nunca una decisión: una mano puede tapar una
     * pieza sin tocarla. Solo en el VAR, no en la pantalla de la mesa. */
    function tocadas(t) {
        const hist = t.juego.history({ verbose: true }), n = hist.length;
        if (!n || !t.manos.length) return [];
        const c = new window.Chess();
        if (!c.load_pgn(t.juego.pgn())) return [];
        const antes = new Array(n);
        for (let i = n - 1; i >= 0; i--) { c.undo(); antes[i] = c.fen(); }
        const salida = [];
        for (let i = 0; i < n; i++) {
            const desde = i ? t.horas[i - 1] : t.inicio, hasta = t.horas[i], m = hist[i];
            if (!hasta) continue;
            let pos = null;
            for (const mano of t.manos) {
                if (!(mano.h > (desde || 0) && mano.h < hasta) || mano.casillas.includes(m.from)) continue;
                pos = pos || new window.Chess(antes[i]);
                const propia = mano.casillas.find((sq) => { const p = pos.get(sq); return p && p.color === m.color; });
                if (propia) salida.push({ h: mano.h, casilla: propia, pieza: pos.get(propia).type, i, san: m.san });
            }
        }
        return salida;
    }
    const PIEZA_CON_ARTICULO = { p: "el peón", n: "el caballo", b: "el alfil", r: "la torre", q: "la dama", k: "el rey" };
    function marcasVar(t, desde, hasta) {
        const marcas = [], hist = t.juego.history();
        for (const x of tocadas(t)) if (x.h >= desde && x.h <= hasta) {
            marcas.push({ h: x.h, tocada: true, texto: "⚠️ Posible pieza tocada: " + PIEZA_CON_ARTICULO[x.pieza] + " de " + x.casilla + " (después jugó " + es(x.san) + ")" });
        }
        hist.forEach((san, i) => {
            const h = t.horas[i];
            if (h && h >= desde && h <= hasta) marcas.push({ h, texto: "Jugada " + (Math.floor(i / 2) + 1) + (i % 2 ? "… " : ". ") + es(san) + (i % 2 ? " (negras)" : " (blancas)") });
        });
        for (const m of t.manos) if (m.h >= desde && m.h <= hasta) marcas.push({ h: m.h, texto: "Mano sobre el tablero" + (m.casillas.length ? " (" + m.casillas.join(", ") + ")" : "") });
        for (const m of t.marcados) if (m.h >= desde && m.h <= hasta) marcas.push({ h: m.h, texto: "📍 Marcado por el árbitro" });
        /* La misma posición tres veces o más: cada vez que apareció, para
         * mostrarle a los jugadores un reclamo de tablas (art. 9.2). */
        V.repeticiones(t.juego).forEach((veces, g) => veces.forEach((i, k) => {
            const h = i < 0 ? t.inicio : t.horas[i];
            if (h && h >= desde && h <= hasta) marcas.push({ h, texto: "🔁 Posición repetida" + (g ? " (" + (g + 1) + ".ª)" : "") + ": vez " + (k + 1) + " de " + veces.length + (i < 0 ? " (al empezar)" : ", después de " + (Math.floor(i / 2) + 1) + (i % 2 ? "… " : ". ") + es(hist[i])) });
        }));
        // La pista, antes que la mano que la originó (son de la misma hora).
        return marcas.sort((a, b) => b.h - a.h || (b.tocada ? 1 : 0) - (a.tocada ? 1 : 0));
    }
    function cuandoVar(h) {
        if (archivoVideo) return "minuto " + mmss((h - archivoVideo.inicio) / 1000) + " del video";
        return HoraCR.hora(new Date(h), { hour: "numeric", minute: "2-digit", second: "2-digit" }) + ", hace " + mmss((Date.now() - h) / 1000);
    }
    // `alAbrir`: apenas la ventana está abierta (el video carga después).
    async function abrirVar(alAbrir) {
        const t = T();
        if (archivoVideo) {
            video.pause(); pintarVideo();
            varTrozos = [{ inicio: archivoVideo.inicio, fin: archivoVideo.inicio + archivoVideo.dur * 1000, blob: archivoVideo.blob, url: archivoVideo.url }];
        } else {
            if (!grabador) return;
            $("btn-var").disabled = true;
            await grabador.cortar(); // lo de recién también se puede ver
            varTrozos = grabador.trozos();
            pintarVar();
        }
        if (!varTrozos.length) { avisar("Todavía no hay video para revisar: espera unos segundos a que se grabe.", "error"); return; }
        const desde = varTrozos[0].inicio, hasta = varTrozos[varTrozos.length - 1].fin;
        const ol = $("var-marcas");
        ol.textContent = "";
        const marcas = marcasVar(t, desde, hasta);
        for (const m of marcas) {
            const li = document.createElement("li"), b = document.createElement("button");
            b.type = "button";
            b.className = "w-full text-left rounded-lg border border-brand-200 dark:border-brand-700 px-3 py-1.5 hover:border-accent-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            b.textContent = m.texto + " — " + cuandoVar(m.h);
            b.addEventListener("click", () => irVar(m.h - 3000));
            li.append(b); ol.append(li);
        }
        if (!marcas.length) { const li = document.createElement("li"); li.textContent = "En estos minutos no se anotó ninguna jugada ni se tapó el tablero."; ol.append(li); }
        $("var-titulo").textContent = "Revisar una jugada" + (t.mesa ? " · " + lugarDe(t) : varios() ? " · tablero " + (t.i + 1) : "");
        $("var-dialogo").showModal();
        if (alAbrir) alAbrir();
        await irVar(marcas.length ? marcas[0].h - 3000 : hasta - 10000);
    }
    async function irVar(hora) {
        const d = CamaraVar.donde(varTrozos, hora);
        if (!d) return;
        const v = $("var-video");
        if (varTrozo !== d.trozo) {
            if (varUrl && varTrozo && !varTrozo.url) URL.revokeObjectURL(varUrl);
            varTrozo = d.trozo;
            varUrl = d.trozo.url || URL.createObjectURL(d.trozo.blob);
            await new Promise((listo) => { v.onloadeddata = listo; v.onerror = listo; v.src = varUrl; });
            v.onloadeddata = v.onerror = null;
            await CamaraVar.duracion(v);
        }
        v.pause();
        v.playbackRate = Number($("var-velocidad").value) || 1;
        v.currentTime = Math.max(0, d.segundo);
        horaVar();
    }
    function horaVar() {
        if (!varTrozo) return;
        const txt = "Se ve: " + cuandoVar(varTrozo.inicio + $("var-video").currentTime * 1000) + ".";
        if ($("var-hora").textContent !== txt) $("var-hora").textContent = txt;
    }
    function moverVar(seg) {
        const v = $("var-video");
        v.pause();
        v.currentTime = Math.max(0, Math.min(Number.isFinite(v.duration) ? v.duration : Infinity, v.currentTime + seg));
    }
    /* Comparar dos momentos lado a lado: la imagen quieta de lo que se ve
     * ahora queda como A o como B, con su hora (antes y después del toque,
     * para mostrarle a los jugadores). Se dibuja en la página, no se baja. */
    function fijarComparar(letra) {
        const v = $("var-video");
        if (!varTrozo || !v.videoWidth) return;
        const lienzo = $("var-comparar-" + letra.toLowerCase());
        const ancho = Math.min(640, v.videoWidth);
        lienzo.width = ancho; lienzo.height = Math.round(ancho * v.videoHeight / v.videoWidth);
        lienzo.getContext("2d").drawImage(v, 0, 0, lienzo.width, lienzo.height);
        const cuando = cuandoVar(varTrozo.inicio + v.currentTime * 1000);
        lienzo.setAttribute("aria-label", "Imagen " + letra + " del video, " + cuando);
        $("var-comparar-" + letra.toLowerCase() + "-hora").textContent = letra + " · " + cuando;
        lienzo.dataset.lleno = "1";
        $("var-comparar").hidden = false;
    }
    function limpiarComparar() {
        $("var-comparar").hidden = true;
        for (const l of ["a", "b"]) {
            const c = $("var-comparar-" + l);
            c.width = c.width; delete c.dataset.lleno; c.removeAttribute("aria-label");
            $("var-comparar-" + l + "-hora").textContent = l.toUpperCase() + " · sin fijar";
        }
    }
    $("var-fijar-a").addEventListener("click", () => fijarComparar("A"));
    $("var-fijar-b").addEventListener("click", () => fijarComparar("B"));
    $("btn-var-marcar").addEventListener("click", () => { marcarMomento(); pintarVar(); });
    $("var-grabar").addEventListener("change", (e) => encenderVar(e.target.checked));
    $("btn-var").addEventListener("click", () => abrirVar());
    $("var-video").addEventListener("timeupdate", horaVar);
    $("var-video").addEventListener("seeked", horaVar);
    $("var-atras").addEventListener("click", () => moverVar(-2));
    $("var-cuadro-atras").addEventListener("click", () => moverVar(-0.1));
    $("var-cuadro").addEventListener("click", () => moverVar(0.1));
    $("var-velocidad").addEventListener("change", () => { $("var-video").playbackRate = Number($("var-velocidad").value) || 1; });
    $("var-cerrar").addEventListener("click", () => $("var-dialogo").close());
    $("var-dialogo").addEventListener("close", () => {
        const v = $("var-video");
        v.pause(); v.removeAttribute("src"); v.load();
        if (varUrl && varTrozo && !varTrozo.url) URL.revokeObjectURL(varUrl);
        varUrl = null; varTrozo = null;
        limpiarComparar();
        if (!varAbiertoDeAfuera) $("btn-var").focus();
        varAbiertoDeAfuera = false;
    });
    // El pedazo que se ve, para el acta: lo baja el árbitro a propósito, es lo único que sale del aparato.
    $("var-guardar").addEventListener("click", () => {
        if (!varTrozo) return;
        const t = T(), tipo = varTrozo.blob.type || "", ext = /mp4/.test(tipo) ? "mp4" : /webm/.test(tipo) ? "webm" : ((archivoVideo && /\.(\w+)$/.exec(archivoVideo.nombre)) || [, "webm"])[1];
        const a = document.createElement("a");
        a.href = varUrl;
        a.download = "var-" + (t.mesa ? "mesa-" + lugarTexto(t) + "-" : "") + HoraCR.hoy() + "-" + HoraCR.hora(new Date(varTrozo.inicio), { hour: "2-digit", minute: "2-digit", hour12: false }).replace(/\D/g, "") + "." + ext;
        document.body.append(a); a.click(); a.remove();
    });
    try { varSi = localStorage.getItem(VAR_SI) === "1" && !!grabador; } catch (e) { /* apagado */ }
    pintarVar();

    /* ── Probar esta mesa ───────────────────────────────────────────────
     * Antes de un torneo, dos minutos con la mesa armada: se juegan unas
     * jugadas, se toca una pieza sin moverla, se aprieta el reloj y se mira
     * en el VAR. La página dice, con palabras, qué vio bien y qué no, y deja
     * un informe para copiar. Es lo que dice si la cámara sirve EN ESA MESA,
     * con esa luz y ese celular: las pruebas del sitio usan piezas dibujadas.
     * Ver «Probar esta mesa» en docs/decisiones/juegos-y-torneos.md. */
    let prueba = null;
    const JUGADAS_PRUEBA = 5;
    function empezarPrueba() {
        const t = T();
        if (!t.cal) { avisar(cual(t) + "Primero calibra el tablero (con las piezas en la posición inicial): la prueba empieza desde ahí.", "error"); return; }
        const prendioVar = !!grabador && !varSi && !archivoVideo;
        if (prendioVar) encenderVar(true);
        prueba = { t, desde: horaPartida(), base: t.juego.history().length, mano: t.mano || 0, dudas: t.dudas || 0, ilegales: t.ilegales || 0, prendioVar, vioVar: false, fin: null };
        $("prueba-caja").hidden = false;
        $("prueba-informe").hidden = true;
        $("btn-prueba").textContent = "Empezar otra vez";
        pintarPrueba();
        avisar(cual(t) + "Empezó la prueba: juega " + JUGADAS_PRUEBA + " jugadas, toca una pieza sin moverla y aprieta el reloj." + (prendioVar ? " Se prendió el VAR para probarlo." : ""), "bien");
    }
    // Una mano que entró al tablero y se fue sin que hubiera jugada: un toque.
    function toqueDePrueba() {
        if (!prueba) return null;
        const t = prueba.t, ahora = horaPartida();
        return t.manos.slice().reverse().find((m) => m.h >= prueba.desde && m.h < ahora - 4000 && m.casillas.length && !t.horas.some((h) => h && h >= m.h - 500 && h <= m.h + 4000)) || null;
    }
    function pasosPrueba() {
        const t = prueba.t, pasos = [];
        const paso = (estado, texto) => pasos.push({ estado, texto });
        paso(t.cal ? "bien" : "mal", t.cal ? "Lee las 64 casillas." : "Se perdió la calibración: vuelve a calibrar.");
        const u = malPuesto(t);
        paso(u ? "mal" : "bien", u ? u.replace(/^⚠️ /, "") : "El celular está bien puesto: el tablero se ve grande y de frente.");
        if (!grabador) paso("mal", "Este navegador no graba video: en esta mesa no hay VAR (prueba con Chrome o Safari al día).");
        else paso(varSi && grabador.grabando() ? "bien" : "mal", varSi && grabador.grabando() ? "El VAR está grabando." : "El VAR no está grabando: marca «Grabar los últimos 10 minutos».");
        const n = t.juego.history().length - prueba.base, raras = (t.dudas || 0) - prueba.dudas + (t.ilegales || 0) - prueba.ilegales;
        paso(n >= JUGADAS_PRUEBA ? "bien" : "falta", n >= JUGADAS_PRUEBA ? "Anotó " + n + " jugadas" + ((t.mano || 0) > prueba.mano ? " (" + ((t.mano || 0) - prueba.mano) + " a mano)" : "") + "." : "Jueguen " + JUGADAS_PRUEBA + " jugadas: van " + n + ".");
        if (raras > 0) paso("mal", "Tuvo que preguntar o vio algo raro " + raras + (raras === 1 ? " vez" : " veces") + ": revisa la luz y que las piezas se distingan del tablero.");
        const toque = toqueDePrueba();
        paso(toque ? "bien" : "falta", toque ? "Vio la mano que tocó sin mover (" + toque.casillas.join(", ") + ")." : "Toquen una pieza sin moverla y suelten: la cámara tiene que ver la mano.");
        const r = t.reloj;
        if (r && r.leido) {
            const apreto = (r.cambios || []).some((c) => c.h >= prueba.desde);
            paso(apreto ? "bien" : "falta", apreto ? "Leyó el reloj de la mesa y vio cuando lo apretaron." : "Aprieten el reloj: tiene que ver el cambio en la pantalla del reloj.");
        } else paso("opcional", "No se está leyendo el reloj de la mesa (es opcional: «Leer el reloj de la mesa»).");
        if (grabador && varSi) paso(prueba.vioVar ? "bien" : "falta", prueba.vioVar ? "Se miró el toque en el VAR." : "Mira el toque en el VAR: toca «Ver el toque en el VAR» y fíjate que se vea la mano.");
        return pasos;
    }
    const ICONO_PRUEBA = { bien: "✅ Bien: ", mal: "⚠️ Revisar: ", falta: "⏳ Falta: ", opcional: "⚪ " };
    function pintarPrueba() {
        if (!prueba || prueba.fin) return;
        const pasos = pasosPrueba(), ol = $("prueba-pasos");
        const textos = pasos.map((p) => ICONO_PRUEBA[p.estado] + p.texto);
        if ([...ol.children].map((li) => li.textContent).join("|") !== textos.join("|")) {
            ol.textContent = "";
            for (const x of textos) { const li = document.createElement("li"); li.textContent = x; ol.append(li); }
        }
        const seg = Math.round((horaPartida() - prueba.desde) / 1000);
        const txt = "Van " + mmss(seg) + ". " + (pasos.some((p) => p.estado === "falta") ? "Sigue con lo que falta." : "Ya está todo: toca «Terminar la prueba».");
        if ($("prueba-tiempo").textContent !== txt) $("prueba-tiempo").textContent = txt;
        $("btn-prueba-var").disabled = !(toqueDePrueba() && grabador && varSi);
    }
    setInterval(pintarPrueba, 1000);
    function terminarPrueba() {
        if (!prueba) return;
        const t = prueba.t, pasos = pasosPrueba();
        prueba.fin = horaPartida();
        const malos = pasos.filter((p) => p.estado === "mal" || p.estado === "falta").length;
        const resumen = malos ? "⚠️ Hay " + (malos === 1 ? "1 cosa" : malos + " cosas") + " que revisar antes de usar esta mesa en un torneo." : "✅ Esta mesa pasó la prueba: la cámara la puede seguir.";
        const cuando = HoraCR.fecha(new Date(prueba.desde), { day: "numeric", month: "long", year: "numeric" }) + ", " + HoraCR.hora(new Date(prueba.desde), { hour: "numeric", minute: "2-digit" });
        const texto = ["Prueba de la mesa" + (t.mesa ? " (" + lugarDe(t) + ")" : "") + " — " + cuando, resumen, ""]
            .concat(pasos.map((p) => ICONO_PRUEBA[p.estado] + p.texto))
            .concat(["", "Jugadas de la prueba: " + (t.juego.history().slice(prueba.base).map(es).join(" ") || "ninguna") + ".", "Duró " + mmss((prueba.fin - prueba.desde) / 1000) + "." + (prueba.prendioVar ? " El VAR se prendió para la prueba." : "")]).join("\n");
        $("prueba-resumen").textContent = resumen;
        $("prueba-texto").textContent = texto;
        $("prueba-informe").hidden = false;
        $("prueba-caja").hidden = true;
        $("btn-prueba").textContent = "Probar otra vez";
        avisar(cual(t) + resumen.replace(/^\S+ /, "") + " Para jugar de verdad: las piezas a la posición inicial y «Empezar la partida».", malos ? "error" : "bien");
        $("prueba-resumen").focus();
    }
    async function verToqueEnVar() {
        const toque = toqueDePrueba();
        if (!toque) return;
        await abrirVar();
        if (!$("var-dialogo").open) return;
        prueba.vioVar = true;
        await irVar(toque.h - 2000);
        pintarPrueba();
    }
    $("btn-prueba").addEventListener("click", empezarPrueba);
    $("btn-prueba-fin").addEventListener("click", terminarPrueba);
    $("btn-prueba-var").addEventListener("click", verToqueEnVar);
    $("btn-prueba-copiar").addEventListener("click", async () => {
        try { await navigator.clipboard.writeText($("prueba-texto").textContent); avisar("Informe de la prueba copiado.", "bien"); }
        catch (e) { avisar("No se pudo copiar: selecciona el texto del informe y cópialo a mano.", "error"); }
    });
    // La partida de verdad empieza de cero: lo de la prueba no queda anotado.
    $("btn-prueba-jugar").addEventListener("click", () => {
        if (!hacerCalibrar()) return; // dice qué falta; el informe sigue ahí
        prueba = null; $("prueba-informe").hidden = true; $("btn-prueba").textContent = "Empezar la prueba";
    });

    /* ── Un jugador ciego en la mesa ─────────────────────────────────────
     * El celular le dice al oído (con un audífono) la jugada del rival apenas
     * la anota y su tiempo si hay reloj; si quiere, también las suyas, para
     * saber que se anotaron, y avisa a los 5 minutos, al minuto y a los 30
     * segundos. Habla aunque la voz del sitio esté apagada: encenderla haría
     * que leyera cada aviso de la página (ver `siempre` en js/blind-notation.js). */
    const CIEGO = delPuesto("camara_ciego_v1_");
    function tiempoHablado(ms) {
        const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = s % 60;
        const min = (n) => n + (n === 1 ? " minuto" : " minutos"), seg = (n) => n + (n === 1 ? " segundo" : " segundos");
        if (h) return h + (h === 1 ? " hora" : " horas") + (m ? " y " + min(m) : "");
        if (m >= 10 || (m && !ss)) return min(m);
        return m ? min(m) + " y " + seg(ss) : seg(ss);
    }
    function decirCiego(t, texto) {
        if (!t.ciego.color || !texto || !window.BlindNotation) return;
        BlindNotation.speak(texto, { siempre: true, encolar: true });
        t.ciegoUltimo = texto;
        if (t === T()) { $("ciego-dicho").textContent = "Se le dijo: «" + texto + "»"; $("btn-ciego-repetir").disabled = false; }
    }
    function ciegoJugadas(t, movidas) {
        const c = t.ciego.color;
        if (!c || !window.BlindNotation) return;
        const partes = [];
        for (const m of movidas) {
            const dicha = BlindNotation.sanSpoken(m.san);
            if (c === "ambos") partes.push((m.color === "w" ? "Blancas: " : "Negras: ") + dicha);
            else if (m.color !== c) partes.push("Tu rival jugó " + dicha);
            else if (t.ciego.propias) partes.push("Anotada tu jugada: " + dicha);
        }
        const r = relojAhora(t);
        if (r && t.ciego.reloj && c !== "ambos" && movidas.some((m) => m.color !== c)) partes.push("Te quedan " + tiempoHablado(r[c]));
        if (partes.length) decirCiego(t, partes.join(". ") + ".");
    }
    // Al cruzar 5 minutos, 1 minuto y 30 segundos (cuando su reloj corre y baja).
    function tiempoCiego(t) {
        const c = t.ciego.color, r = c && c !== "ambos" && t.ciego.reloj ? relojAhora(t) : null;
        if (!r || r.corre !== c) { t.ciegoAntes = null; return; }
        const antes = t.ciegoAntes;
        t.ciegoAntes = r[c];
        if (antes == null) return;
        // Si se cruzaron varios de una vez (el celular estuvo trabado), el más urgente.
        const lim = [300000, 60000, 30000].filter((x) => antes > x && r[c] <= x).pop();
        if (lim) decirCiego(t, "Te quedan " + tiempoHablado(lim) + ".");
    }
    function cargarCiego(t) {
        try { const c = JSON.parse(localStorage.getItem(CIEGO + t.i) || "null"); if (c && typeof c === "object") Object.assign(t.ciego, { color: ["w", "b", "ambos"].includes(c.color) ? c.color : "", propias: c.propias !== false, reloj: c.reloj !== false }); } catch (e) { /* sin almacenamiento */ }
        return t;
    }
    function guardarCiego(t) { try { localStorage.setItem(CIEGO + t.i, JSON.stringify(t.ciego)); } catch (e) { /* solo por esta visita */ } }
    function pintarCiego() {
        const t = T();
        $("ciego-color").value = t.ciego.color;
        $("ciego-propias").checked = t.ciego.propias;
        $("ciego-reloj").checked = t.ciego.reloj;
        $("btn-ciego-repetir").disabled = !t.ciego.color || !t.ciegoUltimo;
        $("ciego-dicho").textContent = t.ciego.color && t.ciegoUltimo ? "Se le dijo: «" + t.ciegoUltimo + "»" : "";
    }
    $("ciego-color").addEventListener("change", (e) => {
        const t = T();
        t.ciego.color = e.target.value;
        guardarCiego(t);
        // Lo primero que dice sirve de prueba (y en el celular, la voz solo arranca después de un toque).
        if (t.ciego.color) decirCiego(t, "Listo. Te voy a decir " + (t.ciego.color === "ambos" ? "cada jugada" : "la jugada de tu rival") + " apenas se anote.");
        pintarCiego();
    });
    $("ciego-propias").addEventListener("change", (e) => { T().ciego.propias = e.target.checked; guardarCiego(T()); });
    $("ciego-reloj").addEventListener("change", (e) => { T().ciego.reloj = e.target.checked; guardarCiego(T()); });
    $("btn-ciego-repetir").addEventListener("click", () => { const t = T(); if (t.ciegoUltimo && window.BlindNotation) BlindNotation.speak(t.ciegoUltimo, { siempre: true }); });

    /* ── El reloj leído de la imagen (js/lector-reloj.js) ────────────────
     * Se marca un rectángulo sobre el tiempo de las blancas y otro sobre el
     * de las negras, y cada segundo se leen sus números de la imagen a su
     * tamaño de verdad (no de la achicada a 640). Una lectura vale si la
     * anterior cuadra con ella (igual, o menos lo que pasó): así un número
     * mal leído no mueve el reloj. Corre el que bajó; si ninguno baja en 3 s,
     * el reloj de la mesa está parado. Con el reloj leído, la cámara no lleva
     * el tiempo: lo dice el reloj de la mesa, y la bandera es cuando muestra 0. */
    let marcandoReloj = null; // { color, desde, hasta } mientras se marca
    const relojLienzo = document.createElement("canvas"), rctx = relojLienzo.getContext("2d", { willReadFrequently: true });
    function pedirReloj(color) {
        marcandoReloj = { color, desde: null, hasta: null };
        pintarYa = true;
        avisar(cual(T()) + "Marca con el dedo un rectángulo sobre el tiempo de las " + (color === "w" ? "blancas" : "negras") + " en el reloj de la mesa: solo los números.");
    }
    function grisDel(r) {
        const ex = anchoFuente() / limpio.width, ey = altoFuente() / limpio.height;
        const w = Math.max(8, Math.round(r.w * ex)), h = Math.max(6, Math.round(r.h * ey));
        relojLienzo.width = w; relojLienzo.height = h;
        rctx.drawImage(fuente, r.x * ex, r.y * ey, r.w * ex, r.h * ey, 0, 0, w, h);
        const d = rctx.getImageData(0, 0, w, h).data, g = new Uint8Array(w * h);
        for (let i = 0; i < w * h; i++) g[i] = (d[4 * i] * 299 + d[4 * i + 1] * 587 + d[4 * i + 2] * 114) / 1000;
        return { g, w, h };
    }
    function leerRelojMesa() {
        if (!fuente || !window.LectorReloj) return;
        for (const t of tableros) {
            const m = t.relojMesa;
            if (!m || !m.w || !m.b) continue;
            const ahora = Date.now();
            for (const c of ["w", "b"]) {
                const { g, w, h } = grisDel(m[c]), r = LectorReloj.leer(g, w, h, { x: 0, y: 0, w, h });
                const L = t.relojLeido[c] || (t.relojLeido[c] = { ms: null, h: 0, antes: null, hAntes: 0 });
                if (!r) continue;
                if (L.antes !== null && (L.antes === r.ms || Math.abs((L.antes - r.ms) - (ahora - L.hAntes)) <= 2500)) { L.ms = r.ms; L.h = ahora; }
                L.antes = r.ms; L.hAntes = ahora;
            }
            usarRelojLeido(t);
        }
        pintarRelojLeido();
    }
    function usarRelojLeido(t) {
        const L = t.relojLeido;
        if (!L.w || !L.b || L.w.ms === null || L.b.ms === null) return;
        let r = t.reloj;
        if (!r || !r.leido) r = t.reloj = { base: null, inc: 0, w: L.w.ms, b: L.b.ms, corre: null, desde: Date.now(), pausa: false, bandera: null, leido: true, movio: 0 };
        if (r.bandera) return;
        const bw = r.w - L.w.ms, bb = r.b - L.b.ms;
        if (bw > 300 || bb > 300) {
            r.corre = bw >= bb ? "w" : "b"; r.movio = Date.now();
            // Cuándo se apretó el reloj: el que corre ahora no es el último que corría.
            if (r.ultimo && r.ultimo !== r.corre) (r.cambios = r.cambios || []).push({ de: r.ultimo, h: Date.now() });
            r.ultimo = r.corre;
        } else if (Date.now() - r.movio > 3000) r.corre = null;
        const cambio = r.w !== L.w.ms || r.b !== L.b.ms;
        r.w = L.w.ms; r.b = L.b.ms; r.desde = Math.max(L.w.h, L.b.h);
        if (cambio && t.vivo) enviarVivo(t, true);
        if (t === T()) pintarReloj();
    }
    function pintarRelojLeido() {
        const t = T(), m = t.relojMesa, e = $("reloj-leido");
        $("btn-reloj-dejar").hidden = !m;
        $("btn-reloj-cambiar").hidden = !(m && m.w && m.b);
        pintarIncidencias();
        $("btn-reloj-marcar").textContent = m ? "Volver a marcar el reloj" : "Marcar el reloj de la mesa";
        let txt = "";
        if (m && m.w && m.b) {
            const L = t.relojLeido, ok = L.w && L.b && L.w.ms !== null && L.b.ms !== null;
            const viejo = ok ? Math.round((Date.now() - Math.min(L.w.h, L.b.h)) / 1000) : 0;
            txt = !ok ? "Todavía no se leen los números: revisa que cada rectángulo tenga solo los números de su tiempo, sin reflejos."
                : "Del reloj de la mesa: blancas " + LectorReloj.texto(L.w.ms) + " · negras " + LectorReloj.texto(L.b.ms) + "." + (viejo > 5 ? " No se lee bien hace " + viejo + " s: se sigue con el último tiempo leído." : "");
        }
        if (e.textContent !== txt) e.textContent = txt;
    }
    setInterval(leerRelojMesa, 1000);
    setInterval(() => { for (const t of tableros) revisarApretar(t); }, 1000);

    /* ── El reloj y las jugadas ──────────────────────────────────────────
     * Con el reloj de la mesa leído se sabe cuándo se aprieta y con las
     * jugadas, cuándo se mueve. Dos cosas que el árbitro quiere saber:
     *  · Apretó el reloj sin mover (se trata como una jugada ilegal, art.
     *    7.5.3): el reloj pasó al otro y no hubo jugada de quien apretó desde
     *    que empezó a correr su reloj hasta 8 s después de apretar (la cámara
     *    anota la jugada cuando la mano se va: después de apretar, a veces). Si
     *    apretó tarde (después de «movió y no apretó»), no es sin mover.
     *  · Movió y no apretó: 15 s después de su jugada, su reloj sigue
     *    corriendo. El árbitro no se lo dice al jugador; queda anotado por si
     *    hay un reclamo.
     * Las dos van a las incidencias de la cámara y, en un torneo, a Pareo. */
    const SIN_MOVER_MS = 8000, SIN_APRETAR_MS = 15000;
    function revisarApretar(t) {
        const r = t.reloj;
        if (!r || !r.leido || r.bandera || resultadoDe(t)) return;
        const ahora = Date.now(), hist = t.juego.history({ verbose: true });
        const jugadasDe = (color, desde, hasta) => hist.some((m, i) => m.color === color && t.horas[i] && t.horas[i] >= desde && t.horas[i] <= hasta);
        (r.cambios || []).forEach((c, k, todos) => {
            if (c.visto || ahora - c.h < SIN_MOVER_MS) return;
            c.visto = true;
            // Desde que empezó a correr su reloj (el apretón anterior), con 20 s de margen.
            const desde = (k ? todos[k - 1].h : t.inicio || 0) - 20000;
            if (!jugadasDe(c.de, desde, c.h + SIN_MOVER_MS)) incidenciaReloj(t, "sinMover", c.de, c.h);
        });
        const i = hist.length - 1;
        if (i < 0 || !t.horas[i] || t.sinApretarVisto === i) return;
        const quien = hist[i].color;
        if (ahora - t.horas[i] < SIN_APRETAR_MS) return;
        t.sinApretarVisto = i;
        const apreto = (r.cambios || []).some((c) => c.de === quien && c.h >= t.horas[i] - 20000);
        if (!apreto && r.corre === quien) incidenciaReloj(t, "sinApretar", quien, t.horas[i]);
    }
    const TEXTO_RELOJ = {
        sinMover: (q) => q + " apretaron el reloj sin mover: si se confirma, se trata como una jugada ilegal (art. 7.5.3).",
        sinApretar: (q) => q + " movieron y no apretaron el reloj: su tiempo sigue corriendo. El árbitro no se lo dice al jugador; queda anotado por si hay un reclamo.",
    };
    function incidenciaReloj(t, tipo, color, h) {
        const quien = color === "w" ? "Las blancas" : "Las negras";
        (t.incidencias = t.incidencias || []).push({ tipo, color, h, texto: HoraCR.hora(new Date(h), { hour: "numeric", minute: "2-digit", second: "2-digit" }) + ": " + TEXTO_RELOJ[tipo](quien) });
        alertarArbitro(t, tipo, { color });
        if (t === T()) pintarIncidencias();
    }
    function pintarIncidencias() {
        const t = T(), ul = $("reloj-incidencias"), lista = t.incidencias || [];
        ul.hidden = !lista.length;
        ul.textContent = "";
        for (const x of lista.slice(-10)) { const li = document.createElement("li"); li.textContent = x.texto; ul.append(li); }
    }

    /* «Buscar el reloj»: sin marcar nada, se buscan los números en la imagen
     * a su tamaño de verdad, fuera de los tableros (LectorReloj.buscar). De
     * los tiempos que encuentra, los dos de alturas parecidas y más cerca
     * uno del otro. Cuál es de las blancas lo dice el tablero calibrado: la
     * pantalla más cerca de la fila 1. Si no se puede saber (el reloj está
     * de costado al tablero), se avisa y «Están al revés» los da vuelta. */
    function buscarReloj() {
        const t = T();
        if (!fuente) { avisar("Primero abre la cámara: el reloj se busca en su imagen.", "error"); return; }
        const ex = anchoFuente() / limpio.width, ey = altoFuente() / limpio.height;
        const W = Math.min(1600, Math.round(anchoFuente())), k = W / anchoFuente(), H = Math.round(altoFuente() * k);
        relojLienzo.width = W; relojLienzo.height = H;
        rctx.drawImage(fuente, 0, 0, W, H);
        const d = rctx.getImageData(0, 0, W, H).data, g = new Uint8Array(W * H);
        for (let i = 0; i < W * H; i++) g[i] = (d[4 * i] * 299 + d[4 * i + 1] * 587 + d[4 * i + 2] * 114) / 1000;
        // Lo de adentro de cada tablero (con un margen) no es el reloj.
        const a = (x, y) => [x / k / ex, y / k / ey]; // de esta imagen al lienzo
        // De la imagen al tablero (en centésimas de casilla: homografia() pide un destino con área).
        const alTablero = (o) => homografia(o.esquinas, ESQUINAS_TABLERO.map(([u, v]) => [u * 100, v * 100]));
        const inversas = tableros.filter((o) => o.esquinas.length === 4).map(alTablero).filter(Boolean);
        const fuera = (x, y) => inversas.some((inv) => { const [u, v] = aplicar(inv, ...a(x, y)); return u > -60 && u < 860 && v > -60 && v < 860; });
        const hallados = LectorReloj.buscar(g, W, H, { fuera });
        if (hallados.length < 2) { avisar(cual(t) + (hallados.length ? "Encontré un solo tiempo" : "No encontré el reloj") + ": que la cámara lo vea entero y sin reflejos, o márcalo con el dedo.", "error"); return; }
        let par = null;
        for (let i = 0; i < hallados.length; i++) for (let j = i + 1; j < hallados.length; j++) {
            const x = hallados[i], y = hallados[j], alto = (o) => Math.min(o.w, o.h);
            if (Math.abs(alto(x) - alto(y)) > 0.35 * Math.max(alto(x), alto(y))) continue;
            const dist = Math.hypot(x.x + x.w / 2 - y.x - y.w / 2, x.y + x.h / 2 - y.y - y.h / 2);
            if (!par || dist < par.dist) par = { x, y, dist };
        }
        if (!par) { avisar(cual(t) + "Encontré números, pero no dos tiempos del mismo reloj: márcalos con el dedo.", "error"); return; }
        const enLienzo = (o) => { const [x0, y0] = a(o.x, o.y), [x1, y1] = a(o.x + o.w, o.y + o.h); return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; };
        let [hw, hb] = [par.x, par.y], [w, b] = [enLienzo(hw), enLienzo(hb)];
        let seguro = false;
        if (t.h && t.cal) {
            const inv = alTablero(t), fila = (r) => aplicar(inv, r.x + r.w / 2, r.y + r.h / 2)[1] / 100;
            if (inv && Math.abs(fila(w) - fila(b)) > 1) { seguro = true; if (fila(w) > fila(b)) { [w, b] = [b, w]; [hw, hb] = [hb, hw]; } }
        }
        t.relojMesa = { w, b }; t.relojLeido = {}; marcandoReloj = null;
        if (t.reloj && t.reloj.leido) t.reloj = null;
        pintarYa = true;
        $("reloj-leer").open = true;
        avisar(cual(t) + (seguro ? "Encontré el reloj de la mesa: blancas " + hw.texto + ", negras " + hb.texto + " (la pantalla más cerca de cada uno)."
            : "Encontré el reloj de la mesa: " + hw.texto + " y " + hb.texto + ". No sé cuál es el de las blancas: si están al revés, toca «Están al revés»."), seguro ? "bien" : "");
        leerRelojMesa(); pintarRelojLeido();
    }
    $("btn-reloj-buscar").addEventListener("click", buscarReloj);
    $("btn-reloj-cambiar").addEventListener("click", () => {
        const t = T();
        if (!t.relojMesa || !t.relojMesa.w || !t.relojMesa.b) return;
        t.relojMesa = { w: t.relojMesa.b, b: t.relojMesa.w }; t.relojLeido = {};
        if (t.reloj && t.reloj.leido) t.reloj = null;
        pintarYa = true;
        avisar(cual(t) + "Listo: cambiados los tiempos de las blancas y las negras.", "bien");
        leerRelojMesa(); pintarRelojLeido();
    });
    $("btn-reloj-marcar").addEventListener("click", () => {
        const t = T();
        if (!fuente) { avisar("Primero abre la cámara: el reloj se marca sobre su imagen.", "error"); return; }
        t.relojMesa = { w: null, b: null }; t.relojLeido = {};
        if (t.reloj && t.reloj.leido) t.reloj = null;
        $("reloj-leer").open = true;
        pedirReloj("w");
        pintarRelojLeido();
    });
    $("btn-reloj-dejar").addEventListener("click", () => {
        const t = T();
        t.relojMesa = null; t.relojLeido = {}; marcandoReloj = null;
        if (t.reloj && t.reloj.leido) t.reloj = null;
        pintarYa = true;
        pintarReloj(); pintarRelojLeido();
        if (t.vivo) enviarVivo(t, true);
        avisar(cual(t) + "Ya no se lee el reloj de la mesa.");
    });
    function dibujarRelojMesa(t) {
        const caja = (r, texto) => {
            ctx.setLineDash([6, 4]); ctx.lineWidth = 2; ctx.strokeStyle = "#ffffff"; ctx.strokeRect(r.x, r.y, r.w, r.h); ctx.setLineDash([]);
            ctx.font = "bold 12px sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "bottom";
            const ancho = ctx.measureText(texto).width + 8;
            ctx.fillStyle = "rgba(0, 0, 0, 0.8)"; ctx.fillRect(r.x, r.y - 17, ancho, 16);
            ctx.fillStyle = "#ffffff"; ctx.fillText(texto, r.x + 4, r.y - 2);
        };
        const m = t.relojMesa;
        if (m) for (const c of ["w", "b"]) if (m[c]) {
            const L = t.relojLeido[c];
            caja(m[c], (c === "w" ? "Blancas" : "Negras") + (L && L.ms !== null ? " " + LectorReloj.texto(L.ms) : ""));
        }
        if (t === T() && marcandoReloj && marcandoReloj.desde) {
            const [a, b] = [marcandoReloj.desde, marcandoReloj.hasta];
            caja({ x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) }, marcandoReloj.color === "w" ? "Blancas" : "Negras");
        }
    }

    /* ── Dibujar ──────────────────────────────────────────────────────── */
    function lupa(p) {
        const R = 70, Z = 3;
        const lx = p[0] > lienzo.width / 2 ? R + 8 : lienzo.width - R - 8, ly = R + 8;
        ctx.save();
        ctx.beginPath(); ctx.arc(lx, ly, R, 0, 2 * Math.PI); ctx.clip();
        ctx.drawImage(limpio, p[0] - R / Z, p[1] - R / Z, 2 * R / Z, 2 * R / Z, lx - R, ly - R, 2 * R, 2 * R);
        ctx.strokeStyle = "#facc15"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(lx - R, ly); ctx.lineTo(lx + R, ly); ctx.moveTo(lx, ly - R); ctx.lineTo(lx, ly + R); ctx.stroke();
        ctx.restore();
        ctx.beginPath(); ctx.arc(lx, ly, R, 0, 2 * Math.PI); ctx.lineWidth = 3; ctx.strokeStyle = "#ffffff"; ctx.stroke();
    }

    /* ── Leer gastando poco ──────────────────────────────────────────────
     * Ver «La cámara gasta poco» en docs/decisiones/juegos-y-torneos.md.
     *  · Solo el pedazo de la imagen donde están los tableros (con un margen),
     *    no la imagen entera: de un celular encima del tablero, el tablero
     *    ocupa a veces la mitad.
     *  · Con el tablero quieto un rato (alguien piensa), se lee 2 veces por
     *    segundo en vez de 5; apenas algo cambia, vuelve a 5.
     *  · En su propio hilo (js/lector-tablero-worker.js): la página no se
     *    traba, y en camaras.html cada cámara lee en el suyo. Si el navegador
     *    no puede (sin OffscreenCanvas o createImageBitmap), se lee acá. */
    const LENTO_MS = 500, QUIETO_MS = 10000;
    const gasto = { lecturas: 0, pixeles: 0, dibujos: 0, enHilo: 0, afinadas: 0, seguidas: 0 };
    function recorte() {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const t of tableros) {
            if (!t.h || !t.cal) continue;
            for (const [x, y] of t.esquinas) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
        }
        if (x0 === Infinity) return null;
        const m = 0.04 * Math.max(x1 - x0, y1 - y0) + 2;
        const x = Math.max(0, Math.floor(x0 - m)), y = Math.max(0, Math.floor(y0 - m));
        const w = Math.min(limpio.width, Math.ceil(x1 + m)) - x, h = Math.min(limpio.height, Math.ceil(y1 + m)) - y;
        return w > 0 && h > 0 ? { x, y, w, h } : null;
    }
    // Apurado: algún tablero todavía no se fió de lo que ve, o algo cambió hace poco.
    const apurado = (ahora) => ahora - ultimoCambio < QUIETO_MS
        || tableros.some((t) => t.h && t.cal && (t.recientes.length < QUIETA || t.recientes.some((x) => x !== t.quieta)));

    /* ── La luz que cambia ──────────────────────────────────────────────
     * Mientras lo que se lee es la partida (nada raro), cada 15 segundos se
     * vuelve a calibrar con la posición que se sabe y se mezcla con la de
     * antes: así la cámara sigue al sol que se corre o a la nube que pasa,
     * antes de que empiece a leer mal. Y si de golpe se leen mal varias
     * casillas (alguien prendió la luz), antes de avisar una jugada ilegal
     * se prueba con la luz de ahora: si con ella se lee la partida entera,
     * 64 de 64, era la luz (ver luzNueva). */
    const AFINAR_MS = 15000;
    function muestrasDe(t) {
        cctx.drawImage(fuente, 0, 0, limpio.width, limpio.height);
        return muestras(cctx.getImageData(0, 0, limpio.width, limpio.height).data, limpio.width, limpio.height, t.h);
    }
    function afinarLuz(t, ahora) {
        if (!fuente || !t.h || !t.cal || ahora - (t.afinada || 0) < AFINAR_MS) return;
        t.afinada = ahora;
        const sabida = esperada(t.juego), todas = muestrasDe(t), nueva = calibrar(todas, sabida);
        if (diferentes(leer(todas, nueva), sabida).length) return; // con la nueva no se lee perfecta: no se toca
        t.cal = mezclarCal(t.cal, nueva, 0.3);
        gasto.afinadas++;
    }
    function luzNueva(t) {
        if (!fuente || !t.h) return false;
        const sabida = esperada(t.juego), todas = muestrasDe(t), nueva = calibrar(todas, sabida);
        if (diferentes(leer(todas, nueva), sabida).length) return false;
        t.cal = nueva; t.afinada = performance.now();
        t.recientes = []; t.quieta = null;
        return true;
    }
    /* Cómo se veía cada casilla en la posición de la partida, la última vez
     * que la lectura estuvo quieta y calzó entera: con eso el lector sabe qué
     * casillas NO cambiaron (ver `leerDetalle`). Vale solo para la posición y
     * la cuadrícula con que se tomó. */
    // Las casillas de adelante de cada una, para la cuadrícula de ahora.
    function frenteDe(t) {
        if (!t.h) return null;
        if (!t.frente || t.frente.h !== t.h) t.frente = { h: t.h, lista: frentes(t.h) };
        return t.frente.lista;
    }
    // De qué pedazo de la imagen se leyó: con otro recorte (se calibró otro
    // tablero) los puntos caen en otro lugar y la referencia ya no vale.
    function deDonde() { const r = recorte(); return r ? [r.x, r.y, r.w, r.h, !!hilo].join() : ""; }
    function refDe(t) {
        const r = t.ref;
        return r && r.h === t.h && r.cal === t.cal && r.de === deDonde() && r.pos === esperada(t.juego) ? { puntos: r.puntos, pos: r.pos } : null;
    }
    function procesar(t, det, ahora) {
        // Lo que «puede ser la pieza de adelante» se toma como lo que dice la
        // partida; la lectura como salió queda aparte, para buscar la jugada.
        t.cruda = det.lectura; t.cambio = det.cambio || null;
        det = { lectura: t.cal ? asentar(det.lectura, esperada(t.juego), frenteDe(t)) : det.lectura, seguridad: det.seguridad, puntos: det.puntos };
        if (det.lectura !== t.lectura) { ultimoCambio = ahora; pintarYa = true; }
        // Para el VAR: la primera lectura distinta de la partida es una mano
        // que entra al tablero (o una pieza que se movió), con sus casillas.
        if (t.cal) {
            const esp = esperada(t.juego), distinto = det.lectura !== esp;
            if (distinto && !t.tapado) {
                t.manos.push({ h: horaPartida(), casillas: [] });
                if (t.manos.length > 300) t.manos.shift();
            }
            /* Mientras la mano siga ahí, junta todas las casillas que tapó o
             * movió: si en el camino levantó la pieza que jugó, no es una
             * pieza tocada de más (ver tocadas). */
            if (distinto && t.manos.length) {
                const m = t.manos[t.manos.length - 1];
                for (const c of diferentes(det.lectura, esp)) if (!m.casillas.includes(c) && m.casillas.length < 12) m.casillas.push(c);
            }
            t.tapado = distinto;
        }
        t.lectura = det.lectura; t.seguridad = det.seguridad;
        // «Quieta» se mira en la lectura como salió: un peón que avanza detrás
        // de otro puede dejar igual la asentada.
        t.recientes.push(t.cruda);
        if (t.recientes.length > QUIETA) t.recientes.shift();
        if (t.cal && det.lectura === esperada(t.juego)) {
            // Quieta y calzando entera: así se ve esta posición.
            afinarLuz(t, ahora);
        }
        // Sin esperar a que todo quede quieto: dos lecturas iguales que no
        // calzan con la partida en 3 casillas o más, y la cuadrícula se mira.
        const n = t.recientes.length;
        // Un corrimiento chico se arregla callado; uno de un cuarto de
        // casilla o más se dice, para que nadie se pregunte qué pasó.
        if (t.cal && n >= 2 && t.recientes[n - 2] === t.cruda && diferentes(t.lectura, esperada(t.juego)).length >= 3) {
            const corrida = seguirTablero(t, false, ahora);
            if (corrida >= 0.25) avisar(cual(t) + "El tablero se corrió: la cuadrícula lo siguió y la partida sigue.", "bien");
            if (corrida) return;
        }
        if (t.recientes.length === QUIETA && t.recientes.every((x) => x === t.cruda) && t.cruda !== t.quieta) {
            t.quieta = t.cruda;
            revisar(t, t.lectura, t.seguridad);
        }
        /* Quieta, ya revisada y calzando entera con la partida: así se ve
         * esta posición (la referencia de `refDe`). Va después de revisar: si
         * lo que se ve era una jugada, primero se anota. */
        if (t.cal && det.puntos && t.cruda === t.quieta && t.recientes.length === QUIETA && t.recientes.every((x) => x === t.cruda)) {
            const esp = esperada(t.juego);
            if (asentar(t.cruda, esp, frenteDe(t)) === esp) t.ref = { puntos: det.puntos, pos: esp, h: t.h, cal: t.cal, de: deDonde() };
        }
    }
    function despuesDeLeer() {
        const t = T();
        if (t.lectura) $("acierto").textContent = (64 - diferentes(t.lectura, esperada(t.juego)).length) + " de 64";
    }

    let hilo = null, enCamino = null, pedidos = 0;
    function abrirHilo() {
        if (hilo !== null) return hilo;
        hilo = false;
        if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined" || typeof createImageBitmap !== "function") return hilo;
        try {
            hilo = new Worker("js/lector-tablero-worker.js");
            hilo.onmessage = (e) => recibirDelHilo(e.data);
            hilo.onerror = () => { hilo = false; enCamino = null; }; // se sigue leyendo acá
        } catch (e) { hilo = false; }
        return hilo;
    }
    function recibirDelHilo(r) {
        const pedido = enCamino;
        if (!pedido || r.id !== pedido.id) return;
        enCamino = null;
        if (r.error) { hilo.terminate(); hilo = false; return; }
        if (pedido.fuenteVer !== fuenteVer) return; // otra imagen: no vale
        const ahora = performance.now();
        for (const x of r.lecturas) {
            const t = tableros[x.i], antes = pedido.tableros.find((y) => y.i === x.i);
            // Si se recalibró o se movieron las esquinas mientras tanto, no vale.
            if (!t || !antes || t.h !== antes.h || t.cal !== antes.cal) continue;
            procesar(t, x, ahora);
        }
        despuesDeLeer();
    }

    function leerTableros(ahora) {
        const cada = apurado(ahora) ? CADA_MS : LENTO_MS;
        if (ahora - ultimaMirada < cada * 0.9 || !tableros.some((t) => t.h && t.cal) || enCamino) return;
        const r = recorte();
        if (!r) return;
        ultimaMirada = ahora;
        gasto.lecturas++; gasto.pixeles += r.w * r.h;
        const listos = tableros.filter((t) => t.h && t.cal);
        if (abrirHilo()) {
            const ex = anchoFuente() / limpio.width, ey = altoFuente() / limpio.height;
            const pedido = { id: ++pedidos, fuenteVer, tableros: listos.map((t) => ({ i: t.i, h: t.h, cal: t.cal, ref: refDe(t) })) };
            enCamino = pedido;
            gasto.enHilo++;
            createImageBitmap(fuente, Math.round(r.x * ex), Math.round(r.y * ey), Math.max(1, Math.round(r.w * ex)), Math.max(1, Math.round(r.h * ey)), { resizeWidth: r.w, resizeHeight: r.h, resizeQuality: "low" })
                .then((imagen) => {
                    if (enCamino !== pedido) { imagen.close(); return; }
                    hilo.postMessage({ id: pedido.id, imagen, ox: r.x, oy: r.y, tableros: pedido.tableros }, [imagen]);
                })
                .catch((e) => {
                    if (enCamino === pedido) enCamino = null;
                    // La imagen todavía no está (la cámara recién abre o se trabó): se vuelve a intentar.
                    if (e && e.name === "InvalidStateError") return;
                    if (hilo) hilo.terminate();
                    hilo = false;
                });
            // Si el hilo no contesta en 2 s, se suelta y se vuelve a pedir.
            setTimeout(() => { if (enCamino === pedido) enCamino = null; }, 2000);
            return;
        }
        // Acá mismo: solo el recorte.
        cctx.drawImage(fuente, r.x * anchoFuente() / limpio.width, r.y * altoFuente() / limpio.height, r.w * anchoFuente() / limpio.width, r.h * altoFuente() / limpio.height, r.x, r.y, r.w, r.h);
        const pix = cctx.getImageData(r.x, r.y, r.w, r.h).data;
        for (const t of listos) procesar(t, leerDetalle(muestras(pix, r.w, r.h, t.h, r.x, r.y), t.cal, refDe(t)), ahora);
        despuesDeLeer();
    }
    // Para el verificador y para «Cómo van las cámaras»: cuánto trabaja.
    window.gastoCamara = () => Object.assign({ hilo: !!hilo, lento: !apurado(performance.now()) }, gasto);

    function dibujarTablero(t) {
        const propio = t === T();
        if (t.h) {
            ctx.strokeStyle = COLOR[t.i];
            ctx.lineWidth = propio ? 1.5 : 1;
            for (let i = 0; i <= 8; i++) {
                ctx.beginPath(); ctx.moveTo(...aplicar(t.h, i, 0)); ctx.lineTo(...aplicar(t.h, i, 8)); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(...aplicar(t.h, 0, i)); ctx.lineTo(...aplicar(t.h, 8, i)); ctx.stroke();
            }
            if (t.cal && t.lectura) {
                const esp = esperada(t.juego);
                ctx.font = "bold 13px sans-serif";
                ctx.textAlign = "center"; ctx.textBaseline = "middle";
                for (let k = 0; k < 64; k++) {
                    const [x, y] = aplicar(t.h, (k & 7) + 0.5, (k >> 3) + 0.5);
                    const mal = t.lectura[k] !== esp[k];
                    const txt = (t.lectura[k] === "." ? "·" : t.lectura[k]) + (mal ? "!" : "");
                    ctx.fillStyle = "rgba(0, 0, 0, 0.75)";
                    ctx.fillRect(x - 11, y - 9, 22, 18);
                    if (mal) { ctx.strokeStyle = "#ef4444"; ctx.lineWidth = 2; ctx.strokeRect(x - 11, y - 9, 22, 18); }
                    ctx.fillStyle = "#ffffff";
                    ctx.fillText(txt, x, y + 1);
                }
            }
            // Con varios tableros, cada cuadrícula dice cuál es (no solo por el color).
            if (varios()) {
                const [x, y] = aplicar(t.h, 4, 4);
                ctx.fillStyle = "rgba(0, 0, 0, 0.8)";
                ctx.fillRect(x - 14, y - 14, 28, 28);
                ctx.strokeStyle = COLOR[t.i]; ctx.lineWidth = 3; ctx.strokeRect(x - 14, y - 14, 28, 28);
                ctx.fillStyle = "#ffffff"; ctx.font = "bold 18px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
                ctx.fillText(String(t.i + 1), x, y + 1);
            }
        }
        // Las esquinas: con su nombre cuando ya se sabe cuál es cuál (después de calibrar).
        t.esquinas.forEach((p, i) => {
            const ella = propio && i === elegida;
            ctx.beginPath(); ctx.arc(p[0], p[1], 12, 0, 2 * Math.PI);
            ctx.fillStyle = ella ? "#facc15" : "rgba(0, 0, 0, 0.8)"; ctx.fill();
            ctx.lineWidth = 2; ctx.strokeStyle = propio ? "#ffffff" : COLOR[t.i]; ctx.stroke();
            ctx.fillStyle = ella ? "#000000" : "#ffffff";
            ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
            ctx.fillText(t.cal ? NOMBRE[i] : String(i + 1), p[0], p[1] + 1);
        });
    }

    /* Antes de abrir la cámara, el recuadro no queda negro: dice qué va ahí,
     * con un tablero dibujado de muestra. */
    function sinImagen() {
        lienzo.width = 640; lienzo.height = 400;
        ctx.fillStyle = "#102a43";
        ctx.fillRect(0, 0, 640, 400);
        const lado = 200, x0 = 220, y0 = 40, c = lado / 8;
        for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
            ctx.fillStyle = (r + f) % 2 ? "rgba(255, 255, 255, 0.16)" : "rgba(255, 255, 255, 0.05)";
            ctx.fillRect(x0 + f * c, y0 + r * c, c, c);
        }
        ctx.strokeStyle = "#facc15"; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
        ctx.strokeRect(x0 - 6, y0 - 6, lado + 12, lado + 12);
        ctx.setLineDash([]);
        ctx.fillStyle = "#ffffff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.font = "bold 28px sans-serif";
        ctx.fillText("Aquí aparece la imagen de la cámara", 320, 292);
        ctx.font = "21px sans-serif";
        ctx.fillText("Toca «Abrir la cámara» o «Probar con una foto»,", 320, 332);
        ctx.fillText("con el celular encima del tablero.", 320, 362);
    }

    /* Leer va con su propio reloj, no con el dibujo: el navegador deja de
     * dibujar lo que no se ve (un cuadrito de camaras.html fuera de la
     * pantalla), pero la partida se tiene que seguir anotando. */
    setInterval(() => { if (fuente) leerTableros(performance.now()); }, CADA_MS);

    /* Dibujar la imagen con su cuadrícula cuesta (60 veces por segundo, la
     * imagen entera): mientras se ubica el tablero va a todo lo que dé; ya
     * calibrado, 2 veces por segundo, o apenas cambia algo (pintarYa). Con
     * «Ahorrar batería», nada. */
    const DIBUJO_LENTO_MS = 500;
    let ultimoDibujo = 0;
    function dibujar(ahora) {
        requestAnimationFrame(dibujar);
        if (!fuente || ahorro) return;
        ahora = ahora || performance.now();
        const ubicando = arrastre >= 0 || buscando || !!marcandoReloj || tableros.some((t) => !t.cal);
        if (!ubicando && !pintarYa && ahora - ultimoDibujo < DIBUJO_LENTO_MS) return;
        pintarYa = false; ultimoDibujo = ahora; gasto.dibujos++;
        cctx.drawImage(fuente, 0, 0, limpio.width, limpio.height);
        ctx.drawImage(limpio, 0, 0);
        // El elegido, encima del otro.
        tableros.filter((t) => t !== T()).forEach(dibujarTablero);
        dibujarTablero(T());
        tableros.forEach(dibujarRelojMesa);
        if (arrastre >= 0 && T().esquinas[arrastre]) lupa(T().esquinas[arrastre]);
    }

    $("btn-camara").addEventListener("click", () => abrirCamara());
    /* El torneo lo elige una cámara y le llega a las demás de la misma
     * computadora (otros cuadritos u otras pestañas): mismo torneo, mismo
     * código; la mesa la elige cada una. */
    window.addEventListener("storage", (e) => {
        if (e.key !== TORNEO) return;
        let nuevo = null;
        try { nuevo = JSON.parse(e.newValue || "null"); } catch (x) { /* nada */ }
        if (!nuevo) { if (torneo) dejarTorneo(); return; }
        if (!torneo || torneo.id !== nuevo.id || torneo.codigo !== nuevo.codigo) usarTorneo(nuevo.id, nuevo.codigo);
        else if ((nuevo.retraso || 0) !== retraso) { torneo.retraso = nuevo.retraso || 0; elegirRetraso(torneo.retraso, false); }
    });
    $("camara-elegir").addEventListener("change", (e) => abrirCamara(e.target.value));
    $("foto").addEventListener("change", (e) => usarFoto(e.target.files[0]));
    $("btn-buscar").addEventListener("click", buscarTablero);
    $("btn-ajustar").addEventListener("click", () => ajustarEsquinas(false));
    $("btn-esquinas").addEventListener("click", () => { const t = T(); t.esquinas = []; t.ajustada = false; t.cal = null; rehacerHomografia(t); pedirEsquina(); });
    $("btn-calibrar").addEventListener("click", hacerCalibrar);
    $("btn-seguir").addEventListener("click", seguirPartida);
    $("btn-armado").addEventListener("click", decirArmado);
    $("btn-entreno-motor").addEventListener("click", empezarMotor);
    $("btn-entreno-ejercicio").addEventListener("click", otroEjercicio);
    $("btn-entreno-armado").addEventListener("click", empezarEjercicio);
    $("btn-entreno-dejar").addEventListener("click", dejarEntreno);
    $("btn-reloj").addEventListener("click", empezarReloj);
    $("btn-planillas").addEventListener("click", bajarPlanillas);
    $("btn-distancia-crear").addEventListener("click", () => {
        let color = $("distancia-color").value;
        if (color === "azar") color = Math.random() < 0.5 ? "w" : "b";
        if (conectarDistancia(V.nuevoCodigo(), color)) {
            estadoGuion(T(), color === "w" ? "Juegas con blancas: haz tu primera jugada cuando llegue tu rival." : "Juegas con negras: espera la primera jugada de tu rival.");
            avisar(cual(T()) + "Partida a distancia creada. Pásale el código " + distancia.codigo + " (o el enlace) a tu rival.", "bien");
        }
    });
    $("form-distancia-unirse").addEventListener("submit", (e) => {
        e.preventDefault();
        const codigo = $("distancia-unirse").value.trim().toLowerCase();
        if (!V.codigoValido(codigo)) { avisar("Ese código no es de una partida a distancia: son 8 letras y números.", "error"); return; }
        if (conectarDistancia(codigo, null)) { $("distancia-estado").textContent = "Conectando con tu rival…"; }
    });
    $("btn-distancia-rendirse").addEventListener("click", rendirse);
    $("btn-distancia-dejar").addEventListener("click", () => dejarDistancia(false));
    { const m = /^#d=([a-z0-9]{8})$/.exec(location.hash); if (m) $("distancia-unirse").value = m[1]; }
    try { $("equipo-tablero").value = nombreEquipo(); } catch (e) { /* sin almacenamiento */ }
    $("equipo-tablero").addEventListener("change", () => {
        try { localStorage.setItem(EQUIPO, $("equipo-tablero").value.trim().slice(0, 40)); } catch (e) { /* solo por esta visita */ }
        for (const t of tableros) enviarVivo(t, true);
    });
    const nombresVistos = [...new Set(lecturas().map((x) => x.tablero).filter((x) => x !== "Sin nombre"))];
    for (const x of nombresVistos) { const o = document.createElement("option"); o.value = x; $("equipo-lista").append(o); }
    pintarLecturas(); pintarEquipo();
    $("btn-reloj-pausa").addEventListener("click", pausarReloj);
    $("btn-deshacer").addEventListener("click", () => {
        const t = T();
        gastarReloj(t);
        if (t.juego.undo()) t.horas.pop();
        t.resultadoMano = null;
        if (t.reloj && !t.reloj.bandera) t.reloj.corre = t.juego.turn();
        t.quieta = null; t.recientes = [];
        $("dudas").hidden = true;
        partidaCambio(t);
        avisar(cual(t) + "Se deshizo la última jugada. Deja las piezas como en el tablero de la derecha.");
    });
    /* Anotar a mano lo que la cámara no reconoce: «Cf3», «e4», «O-O»…, en
     * español o en inglés (lo entiende js/comandos-tablero.js). Tiene que ser
     * legal en la partida: nunca se anota una posición inventada. */
    try { $("muestras-si").checked = localStorage.getItem(MUESTRAS_SI) === "1"; } catch (e) { /* sin almacenamiento: apagado */ }
    $("muestras-si").addEventListener("change", () => { try { localStorage.setItem(MUESTRAS_SI, $("muestras-si").checked ? "1" : "0"); } catch (e) { /* solo por esta visita */ } });
    $("btn-muestras-bajar").addEventListener("click", bajarMuestras);
    $("btn-muestras-borrar").addEventListener("click", borrarMuestras);
    if (window.indexedDB) pintarMuestras();
    document.querySelectorAll("[data-corona]").forEach((b) => b.addEventListener("click", () => elegirCoronacion(T(), b.dataset.corona)));
    $("form-anotar").addEventListener("submit", (e) => {
        e.preventDefault();
        const t = T(), texto = $("jugada-mano").value;
        const m = window.ComandosTablero && window.ComandosTablero.jugadaEscrita(t.juego, texto);
        if (!m) { avisar(cual(t) + "«" + texto.trim() + "» no es una jugada legal en esta partida. " + V.comoVa(t.juego), "error"); return; }
        $("jugada-mano").value = "";
        t.mano++;
        (t.guion ? jugadaEntrenando : anotar)(t, [m.san]);
        if (m.promotion) { t.confirmadas.add(t.juego.history().length - 1); pintarCoronacion(); } // la escribió: ya dijo cuál
        // Lo que la cámara ve ahora ya es esta jugada: no se vuelve a buscar.
        t.quieta = t.cruda || t.lectura;
    });
    /* Seguir desde otra posición (si la partida no estaba anotada): un FEN o
     * un PGN, que chess.js tiene que aceptar. Después, «Seguir con esta
     * partida» calibra con ella. */
    $("form-posicion").addEventListener("submit", (e) => {
        e.preventDefault();
        const t = T(), texto = $("posicion").value.trim();
        const j = new window.Chess();
        const bien = texto && (/^[1-8pnbrqkPNBRQK/]+ [wb] /.test(texto) ? j.load(texto) : j.load_pgn(texto));
        if (!bien) { avisar(cual(t) + "No entiendo esa posición: pega un FEN (como lo da Lichess) o las jugadas en PGN.", "error"); return; }
        t.juego = j;
        t.resultadoMano = null; t.confirmadas = new Set(j.history({ verbose: true }).map((m, i) => (m.promotion ? i : -1)));
        t.inicio = horaPartida(); t.horas = j.history().map(() => null); t.horaResultado = null; t.reloj = null; t.dudas = 0; t.ilegales = 0;
        $("dudas").hidden = true;
        partidaCambio(t);
        avisar(cual(t) + "Posición cargada. Pon las piezas así en el tablero y toca «Seguir con esta partida».", "bien");
    });
    document.querySelectorAll("[data-resultado]").forEach((b) => b.addEventListener("click", () => {
        const t = T(), r = b.dataset.resultado || null, solo = V.resultadoSolo(t.juego);
        if (solo && r !== solo) { avisar(cual(t) + "El tablero ya dice cómo terminó. " + V.textoResultado(solo) + " Si no es así, deshaz la última jugada.", "error"); return; }
        t.resultadoMano = solo ? null : r;
        partidaCambio(t);
        terminoDistancia(t);
        avisar(cual(t) + (r ? "Resultado marcado. " + V.textoResultado(r) : "La partida sigue en juego."), "bien");
    }));
    $("btn-copiar").addEventListener("click", async () => {
        const pgn = V.pgn(T().juego, resultadoDe(T()));
        try {
            await navigator.clipboard.writeText(pgn);
            avisar("PGN copiado.", "bien");
        } catch (e) {
            avisar("No se pudo copiar. Este es el PGN: " + pgn, "error");
        }
    });
    $("cuantos-tableros").addEventListener("change", (e) => cambiarCantidad(e.target.value));
    document.querySelectorAll("[data-tablero]").forEach((b) => b.addEventListener("click", () => {
        elegirTablero(Number(b.dataset.tablero));
        pedirEsquina();
    }));
    $("btn-vivo").addEventListener("click", () => {
        const t = T();
        if (torneo) { empezarVivo(t, torneo.codigo); return; }
        // Una simultánea: el número de tablero y, si otra cámara ya la empezó, su código.
        const n = Number($("simul-tablero").value), c = $("simul-codigo").value.trim().toLowerCase();
        t.simul = Number.isInteger(n) && n >= 1 && n <= 99 ? n : null;
        if (c && !V.codigoValido(c)) { avisar("Ese código de simultánea no es válido: son 8 letras y números, como los muestra la primera cámara.", "error"); return; }
        if (t.simul) { empezarVivo(t, c || V.nuevoCodigo()); return; }
        empezarVivo(t, codigoGuardado(t) || V.nuevoCodigo());
    });
    $("btn-torneo").addEventListener("click", () => {
        const id = V.torneoDe($("torneo-enlace").value);
        if (!id) { avisar("Pega el enlace del torneo tal como sale en Torneos en Pareo Integral.", "error"); return; }
        usarTorneo(id, $("torneo-codigo-unirse").value.trim().toLowerCase());
    });
    $("btn-torneo-lista").addEventListener("click", pintarListaTorneos);
    $("btn-torneo-qr").addEventListener("click", imprimirQr);
    $("btn-amistosas-qr").addEventListener("click", imprimirAmistosas);
    $("btn-amistosas-nuevas").addEventListener("click", nuevasAmistosas);
    pintarAmistosas();
    // Sin esperar al minuto: apenas Pareo empareja la ronda siguiente.
    $("btn-torneo-ronda").addEventListener("click", async () => {
        const antes = ultimaRonda();
        await refrescarTorneo();
        if (ultimaRonda() === antes) avisar("Sigue la ronda " + antes + ": la siguiente todavía no está emparejada.");
    });
    $("btn-que-mesa").addEventListener("click", queMesa);
    $("btn-torneo-quitar").addEventListener("click", () => { dejarTorneo(); avisar("Esta cámara ya no transmite el torneo."); });
    $("torneo-mesa").addEventListener("change", (e) => elegirMesa(e.target.value));
    // Otra cámara del mismo torneo ya tiene un código: se usa ese.
    $("torneo-codigo").addEventListener("change", (e) => {
        const c = e.target.value.trim().toLowerCase();
        if (!torneo) return;
        if (!V.codigoValido(c)) { e.target.value = torneo.codigo; avisar("El código del torneo son 8 letras y números, como sale en la otra cámara.", "error"); return; }
        torneo.codigo = c;
        try { localStorage.setItem(TORNEO, JSON.stringify({ id: torneo.id, codigo: c, retraso })); } catch (x) { /* sin almacenamiento */ }
        for (const t of tableros) if (t.vivo) empezarVivo(t, c);
        avisar("Código del torneo cambiado: todas las cámaras del torneo tienen que tener el mismo.", "bien");
    });
    $("vivo-retraso").addEventListener("change", (e) => {
        elegirRetraso(Number(e.target.value), true);
        avisar(retraso ? "Quien mira ve cada jugada " + retraso + " minutos después; al terminar la partida, la ve entera." : "Sin retraso: quien mira ve cada jugada al momento.", "bien");
    });
    $("btn-vivo-nuevo").addEventListener("click", () => empezarVivo(T(), V.nuevoCodigo()));
    $("btn-vivo-parar").addEventListener("click", () => pararVivo(T()));
    $("btn-vivo-copiar").addEventListener("click", async () => {
        const t = T();
        if (!t.vivo) return;
        try { await navigator.clipboard.writeText(V.enlace(t.vivo.codigo)); avisar("Enlace copiado: pégalo donde quieras compartirlo.", "bien"); }
        catch (e) { avisar("No se pudo copiar. El enlace es: " + V.enlace(t.vivo.codigo), "error"); }
    });
    let pausa = null;
    [["vivo-blancas", "blancas"], ["vivo-negras", "negras"]].forEach(([id, color]) => $(id).addEventListener("input", (e) => {
        const t = T();
        t.nombres[color] = e.target.value;
        clearTimeout(pausa);
        pausa = setTimeout(() => enviarVivo(t), 600);
    }));

    /* Cómo va esta cámara, para el tablero de control de camaras.html (que la
     * tiene en un cuadrito de la misma página web y la consulta cada segundo)
     * y para la barra de arriba y los pasos de esta misma página
     * (js/notara-interfaz.js). */
    window.estadoCamara = () => {
        const t = tableros[0];
        const pista = video.srcObject && video.srcObject.getVideoTracks()[0];
        return {
            camara: fuente === video && !archivoVideo ? !!(pista && pista.readyState === "live") : !!fuente,
            esquinas: t.esquinas.length === 4, calibrada: !!t.cal, mesa: t.mesa || null, tablero: t.tablero || null, transmitiendo: !!t.vivo,
            bateria: bateria ? { nivel: bateria.nivel, cargando: bateria.cargando } : null,
            dudas: !$("dudas").hidden, error: ultimoAviso.tipo === "error" ? ultimoAviso.texto : "",
            jugadas: t.juego.history().length, resultado: resultadoDe(t), sinRed: sinRed(),
            var: { puede: !!grabador, grabando: !!(grabador && varSi && grabador.grabando()), marcados: t.marcados.length, tocadas: varSi && grabador && grabador.desde() ? tocadas(t).filter((x) => x.h >= grabador.desde()).length : 0 },
        };
    };
    /* El VAR manejado desde camaras.html (la página de afuera): grabar,
     * marcar y revisar sin buscar los botones de cada cuadrito. La revisión
     * se abre en el cuadrito mismo; la página de afuera la deja a la vista
     * (ver js/camaras.js). */
    window.varDesdeAfuera = {
        encender: (si) => { encenderVar(si); return varSi; },
        marcar: () => (grabador && grabador.grabando() ? marcarMomento(tableros[0]) : null),
        // Contesta apenas la ventana se abre: si se cierra antes de que cargue el video, el foco igual vuelve.
        revisar: () => new Promise((listo) => {
            varAbiertoDeAfuera = true;
            abrirVar(() => { $("var-cerrar").focus(); listo(true); }).then(() => { if (!$("var-dialogo").open) { varAbiertoDeAfuera = false; listo(false); } });
        }),
    };

    /* Dos entradas. Con el QR de una mesa («modo mesa»), SIN CUENTA: la
     * cámara transmite esa mesa de ese torneo y nada más; no elige torneo,
     * mesa, código ni retraso (los trae el QR), y no lee ni escribe nada de
     * la Academia: solo el torneo publicado, que es de lectura pública, y el
     * canal de Broadcast, que también lo es. Sin QR, la herramienta entera
     * es de quien administra (un control de producto: no hay datos detrás). */
    async function init() {
        const qr = deLaDireccion();
        if (qr) return modoMesa(qr);
        const { data } = await sb.auth.getSession();
        const session = data.session;
        if (!session) { location.href = "login.html?next=camara-tablero.html"; return; }
        // Toda cuenta: quien administra, quien da clase (su tablero de verdad
        // en la clase en vivo, js/clase-camara.js) y el alumno, que entrena
        // en su tablero (y lo que resuelve queda en su cuenta).
        const { data: perfil } = await sb.from("profiles").select("id").eq("id", session.user.id).maybeSingle();
        $("loading").classList.add("hidden");
        if (!perfil) { $("denegado").classList.remove("hidden"); return; }
        cuenta = session.user.id;
        try { elegirRetraso(Number(localStorage.getItem(RETRASO)) || 0, false); } catch (e) { /* sin almacenamiento */ }
        arrancar();
        let guardado = null;
        try { guardado = JSON.parse(localStorage.getItem(TORNEO) || "null"); } catch (e) { /* sin almacenamiento */ }
        // El torneo que se estaba transmitiendo, con su código.
        if (guardado && V.torneoDe(guardado.id)) usarTorneo(guardado.id, guardado.codigo);
    }

    // Llegó por el QR de una mesa: ese torneo, ese código y esa mesa, la
    // cámara abierta y transmitiendo. El # se queda: al recargar, sigue en
    // modo mesa.
    async function modoMesa(qr) {
        // La mesa con su QR, sin cuenta ni licencia (js/candado-herramienta.js).
        if (window.CandadoHerramienta) window.CandadoHerramienta.liberar();
        document.documentElement.classList.add("camara-compacta", "camara-mesa");
        $("loading").classList.add("hidden");
        arrancar();
        $("mesa-qr").hidden = false;
        if (qr.amistosa) return mesaAmistosa(qr);
        $("mesa-titulo-qr").textContent = V.lugar(qr);
        try { localStorage.setItem(MESA + 0, lugarTexto(qr)); } catch (e) { /* sin almacenamiento */ }
        // Sin señal y sin el torneo guardado: la cámara abre igual y anota;
        // el torneo se vuelve a pedir cada 10 segundos y al volver la señal.
        if (await usarTorneo(qr.id, qr.codigo) === "red") {
            await abrirCamara();
            const otraVez = async () => {
                if (torneo || await usarTorneo(qr.id, qr.codigo) === "red") return;
                clearInterval(reintento); window.removeEventListener("online", otraVez);
                if (torneo) mesaLista(qr);
            };
            const reintento = setInterval(otraVez, 10000);
            window.addEventListener("online", otraVez);
            return;
        }
        if (!torneo) return;
        mesaLista(qr);
        await abrirCamara();
        if (fuente) avisar(V.lugar(qr) + " de " + torneo.nombre + ", transmitiendo. Toca «Buscar el tablero» y, con las piezas en la posición inicial, «Calibrar con la posición inicial».", "bien");
    }
    // Una mesa de partidas amistosas: sin torneo, con el código del QR y su número.
    async function mesaAmistosa(qr) {
        const t = T();
        t.simul = qr.mesa; t.amistosa = true;
        const titulo = "Mesa " + qr.mesa + (qr.nombre ? " · " + qr.nombre : "");
        $("mesa-titulo-qr").textContent = titulo;
        $("mesa-ayuda-qr").textContent = "Esta cámara transmite solo esta mesa, sin cuenta. Si quieren, escriban sus nombres en «Transmitir en vivo». Pon el celular encima del tablero, toca «Buscar el tablero» y, con las piezas en la posición inicial, «Calibrar con la posición inicial».";
        $("t-torneo").closest("section").hidden = true;
        elegirRetraso(0, false);
        empezarVivo(t, qr.codigo);
        await abrirCamara();
        if (fuente) avisar(titulo + ", transmitiendo. Toca «Buscar el tablero» y, con las piezas en la posición inicial, «Calibrar con la posición inicial».", "bien");
    }
    function mesaLista(qr) {
        elegirRetraso(qr.retraso, true);
        $("mesa-titulo-qr").textContent = V.lugar(qr) + " · " + torneo.nombre;
        pintarTorneo();
        empezarVivo(T(), torneo.codigo);
    }

    // Lo que es igual en las dos entradas: la app, la partida guardada y el dibujo.
    function arrancar() {
        $("app").classList.remove("hidden");
        $("cuantos-tableros").value = "1";
        try { elegirRetraso(Number(localStorage.getItem(RETRASO)) || 0, false); } catch (e) { /* sin almacenamiento */ }
        // La partida que se estaba anotando, si la página se cerró o se recargó.
        let guardada = null;
        try { guardada = localStorage.getItem(PARTIDA + 0); } catch (e) { /* sin almacenamiento */ }
        const j = new window.Chess();
        if (guardada && j.load_pgn(guardada) && j.history().length) {
            tableros[0].juego = j;
            // Lo guardado ya pasó: sus coronaciones no se vuelven a preguntar.
            tableros[0].confirmadas = new Set(j.history({ verbose: true }).map((m, i) => (m.promotion ? i : -1)));
            const r = { "1-0": "1-0", "1/2-1/2": "=", "0-1": "0-1" }[(j.header() || {}).Result];
            if (r && !V.resultadoSolo(j)) tableros[0].resultadoMano = r;
            let h = null;
            try { h = JSON.parse(localStorage.getItem(PARTIDA + 0 + "_horas") || "null"); } catch (e) { /* nada */ }
            const n = j.history().length;
            tableros[0].horas = h && Array.isArray(h.horas) && h.horas.length === n ? h.horas : new Array(n).fill(null);
            tableros[0].inicio = h && h.inicio || null;
            avisar("Se recuperó la partida que estabas anotando (" + j.history().length + " jugadas). Ubica el tablero y toca «Seguir con esta partida»; para empezar otra, «Calibrar con la posición inicial».", "bien");
        }
        cargarCiego(tableros[0]);
        elegirTablero(0);
        sinImagen();
        requestAnimationFrame(dibujar);
    }
    init();
})();

/*! rev bfb5bbb0d2d82f9f */
