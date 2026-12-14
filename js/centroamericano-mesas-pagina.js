/* El código de centroamericano-mesas.html: el «programa» de la ORGANIZACIÓN (la cuenta
   principal) del Centroamericano 2026 para sus árbitros. Una ventana con barra de título,
   menú de pestañas, tablas en cuadrícula y barra de estado, pensada para una tablet o una
   computadora que se queda abierta durante la ronda.

   Siete pestañas:
   1. Ronda en curso: cuánto le queda a cada árbitro (resumen), la revisión previa que lleva,
      y los pedidos de ayuda y avisos de los árbitros —sin sonido, con contador y la barra que parpadea—: quién pidió
      ayuda, quién TERMINÓ sus mesas (con una sugerencia de a dónde ir a ayudar) y quién
      FINALIZÓ la ronda.
   2. Avisos: mandar un mensaje a un árbitro, a un torneo o a todos, y ver quién lo leyó.
   3. Árbitros y mesas: un enlace con su QR por árbitro (o «por definir», sin nombre, y el
      reparto de las mesas entre varios de una vez); nombre, mesas, aviso, apagar; la hoja de
      QR para imprimir (todos los QR llevan la marca de Ajedrez Integral).
   4. Planillas y Drive: las fotos de las planillas y su paso al Drive «Planillas
      Centroamericano»; conectar el Drive y reintentar lo que no llegó; y «Generar PGN» de cada
      foto, ahí mismo: de la transmisión si la mesa se transmite, si no de la foto
      (js/centroamericano-leer-partida.js).
   5. Clave de chess-results: UNA sola para el grupo de torneos ligados. Va a la Edge Function
      centroamericano-clave, que la prueba y la guarda CIFRADA: esta página nunca la vuelve a
      ver y la casilla se vacía.
   6. Respaldo: las copias automáticas, hacer una ahora y bajarla, y restaurar (solo agrega lo
      que falta).
   7. Lo que anotan: resultados enviados, ilegales e irregularidades, y el PDF.
   Más: quién no ha llegado (presencia mesa por mesa), el control de tiempos que se le pide a los
   árbitros, y un árbitro con mesas de VARIOS torneos (`persona`: sus enlaces se juntan).

   Quien entra tiene que tener la licencia «mesa-arbitro» (administración también): lo hace
   cumplir la base (RLS), no esta página.
   Ver «Mesas de los árbitros del Centroamericano» y «Terminar la ronda, planillas y
   respaldo» en docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";
    const C = window.CentroamericanoMesas;
    const M = window.MesaArbitro;
    const $ = (id) => document.getElementById(id);
    // `x ?? ""` sin el `??`: una tablet vieja (Chrome 80, Safari 13.1) no lo sabe leer y se cae el archivo entero
    // (ver «Las tablets viejas: el modo liviano» en docs/decisiones/juegos-y-torneos.md).
    const conVacio = (x) => (x === null || x === undefined ? "" : x);
    const avisar = (texto, error) => Avisos.avisar(texto, { tipo: error ? "error" : "ok" });
    const TIC_MS = 6000; // cada cuánto se miran los avisos y el avance
    const TITULO = document.title;
    const FRASES = ["Ya empieza la ronda: a sus mesas.", "Pasen por el escritorio principal, por favor.", "Pausa de 10 minutos.", "Revisen que cada mesa tenga su resultado guardado."];
    const PASOS_LISTA = 2; // relojes y tableros (centroamericano-mesa)

    let torneos = [], archivados = [];
    // Un torneo está LISTO para sus árbitros si es de Pareo Integral y sigue publicado, o si es de chess-results y tiene su clave
    // (ver «La Mesa del árbitro con torneos de Pareo Integral»).
    const listo = (t) => !!t && (t.fuente === "pareo" ? !!t.pareo_id : !!t.sid_en_boveda);
    const faltaQue = (t) => (t && t.fuente === "pareo" ? "ya no está publicado en Pareo Integral (vuelve a vincularlo)" : "todavía no tiene la clave cargada");
    // La cara de la página: la del Centroamericano solo si algún torneo a la vista es de un evento suyo; si no, la de Ajedrez Integral.
    let marcas = new Map();   // evento → marca
    let vincular = null;
    // (Un torneo sin evento es de antes de los eventos: el Centroamericano.)
    const caraNeutra = () => !torneos.some((t) => !t.evento || marcas.get(t.evento) === "centroamericano");
    const hayPareo = () => torneos.some((t) => t.fuente === "pareo");
    // De dónde salen las mesas: lo que el principal eligió para sus torneos. Con todos en Pareo Integral, la página no nombra chess-results.
    const fuenteNombre = () => !hayPareo() ? "chess-results" : torneos.every((t) => t.fuente === "pareo") ? "Pareo Integral" : "chess-results y Pareo Integral";
    const fuenteDe = (tnr) => ((torneos.find((t) => t.tnr === tnr) || {}).fuente === "pareo" ? "Pareo Integral" : "chess-results");
    let asignaciones = [];
    let avisos = [];
    let progreso = [];
    let finales = [];
    let listas = [];
    let planillas = [];
    let presencia = [];
    let salidas = [];          // cada vez que un árbitro con el modo concentración se salió de la pantalla
    let tiempos = [];
    let copias = [];
    let registro = [];
    let drive = null;
    let pedidosVistos = null; // null: todavía no se leyó nada (la primera lectura no suena)
    let tic = 0;
    let firmaRonda = "";
    let firmaAsignaciones = "";
    let firmaEnviados = "";

    function el(tag, attrs, ...hijos) {
        const n = document.createElement(tag);
        for (const [k, v] of Object.entries(attrs || {})) {
            if (v == null || v === false) continue;
            if (k === "class") n.className = v;
            else if (k === "texto") n.textContent = v;
            else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
            else n.setAttribute(k, v === true ? "" : v);
        }
        for (const h of hijos.flat()) if (h != null) n.append(h.nodeType ? h : document.createTextNode(String(h)));
        return n;
    }

    // Las funciones contestan con un error legible aun en 4xx/5xx: se lee el cuerpo.
    async function invocar(cuerpo) {
        let { data, error } = await sb.functions.invoke("centroamericano-clave", { body: cuerpo });
        if (error && error.context && typeof error.context.json === "function") {
            try { data = await error.context.json(); } catch (e) { /* sin cuerpo */ }
        }
        if (!data || data.error) { const e = new Error((data && data.error) || (error && error.message) || "No hubo respuesta. Revisa tu conexión."); e.datos = data; throw e; }
        return data;
    }

    // Una ventanita propia (el QR, una foto): <dialog> con showModal(), que encierra el foco.
    function ventanita(titulo, ...cuerpo) {
        const d = el("dialog", { class: "cam-dialogo", "aria-label": titulo });
        d.append(
            el("div", { class: "cam-dialogo-titulo" }, el("span", { texto: titulo }), el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "cerrar", onclick: () => d.close() }, "Cerrar")),
            el("div", { class: "cam-dialogo-cuerpo" }, ...cuerpo));
        d.addEventListener("close", () => d.remove());
        document.body.append(d);
        d.showModal();
        return d;
    }

    const nombreTorneo = (tnr) => (torneos.find((t) => t.tnr === tnr) || { nombre: tnr }).nombre;
    const asig = (id) => asignaciones.find((a) => a.id === id);
    const nombreAsig = (id) => (asig(id) || { arbitro: "Un árbitro" }).arbitro;
    const activa = (a) => C.estadoAsignacion(a, new Date()) === "activo";
    // El mismo árbitro con varios enlaces (varios torneos): un aviso le llega UNA vez, no una por enlace.
    const unicosPorPersona = (lista) => { const vistos = new Set(); return lista.filter((a) => { const k = a.persona || a.id; if (vistos.has(k)) return false; vistos.add(k); return true; }); };
    const otrosEnlaces = (a) => (a.persona ? asignaciones.filter((x) => x.persona === a.persona && x.id !== a.id) : []);
    const ahoraTxt = () => window.HoraCR.hora(new Date());

    // ------------------------------------------------------------- pestañas

    const PANELES = ["ronda", "avisos", "arbitros", "tiempos", "planillas", "claves", "respaldo", "registro", "fairplay", "transmision", "plano"];
    // Las pestañas de la ronda solo sirven con árbitros: sin ningún enlace en el evento (antes de crearlos, o después de
    // archivar los torneos) eran cinco pantallas de tablas vacías. Se esconden, y vuelven solas con el primer enlace
    // (ver «La Mesa sin evento en curso»). Mientras no se lean los torneos (null) no se esconde nada.
    const DE_LA_RONDA = ["ronda", "avisos", "tiempos", "planillas", "registro"];
    const sinArbitros = () => tnrsAbiertos !== null && !asignaciones.length;
    const pestanaVisible = (p) => !(DE_LA_RONDA.includes(p) && sinArbitros());
    function ponerPestanasDeLaRonda() {
        const sin = sinArbitros();
        DE_LA_RONDA.forEach((p) => { $("pest-" + p).hidden = sin; });
        // Y en «Árbitros y mesas», lo que actúa sobre las tablets (códigos en papel, modo concentración, «¿Dónde juega?»).
        ["codigos-arbitros", "concentracion-todas", "todas-mesas-admin"].forEach((id) => { $(id).hidden = sin; });
        $("pestanas-nota").hidden = !sin;
        // Solo si la página ya abrió una pestaña: al arrancar, la de la ronda viene abierta en el HTML, y saltar desde ahí
        // reescribía el «#fairplay» de la dirección antes de que init() lo leyera (lo vio verificar-centroamericano-fair-play.js).
        const abierta = panelAbierto && PANELES.find((p) => !$("panel-" + p).hidden);
        if (abierta && !pestanaVisible(abierta)) abrirPanel("arbitros");
    }

    let panelAbierto = false;
    function abrirPanel(nombre, enfocar) {
        panelAbierto = true;
        if (!PANELES.includes(nombre)) nombre = "ronda";
        if (!pestanaVisible(nombre)) nombre = "arbitros";
        for (const p of PANELES) {
            const sel = p === nombre;
            const b = $("pest-" + p);
            b.setAttribute("aria-selected", sel ? "true" : "false");
            b.tabIndex = sel ? 0 : -1;
            $("panel-" + p).hidden = !sel;
        }
        if (enfocar) $("pest-" + nombre).focus();
        try { history.replaceState(null, "", "#" + nombre); } catch (e) { /* sin historial */ }
        if (nombre === "planillas") { cargarPlanillas(); cargarDrive(); }
        if (nombre === "tiempos") cargarTiempos();
        if (nombre === "respaldo") { cargarCopias(); cargarDrive(); }
        if (nombre === "registro") cargarRegistro();
        if (nombre === "fairplay") window.CentroamericanoFairPlay.cargar();
        if (nombre === "transmision") window.CentroamericanoTransmision.cargar();
    }
    function teclaPestana(ev) {
        const visibles = PANELES.filter(pestanaVisible); // las flechas saltan las pestañas escondidas
        const i = visibles.indexOf(ev.currentTarget.dataset.panel);
        const salto = { ArrowRight: 1, ArrowLeft: -1 }[ev.key];
        const j = salto ? (i + salto + visibles.length) % visibles.length : ev.key === "Home" ? 0 : ev.key === "End" ? visibles.length - 1 : null;
        if (j == null) return;
        ev.preventDefault();
        abrirPanel(visibles[j], true);
    }

    // ------------------------------------------------------------- barra de estado (sin sonido: en un torneo no puede haber ruido)

    const abiertosDeArbitros = () => avisos.filter((f) => f.de === "arbitro" && f.estado === "abierto").sort((a, b) => String(a.creado).localeCompare(String(b.creado)));
    const pedidosAbiertos = () => abiertosDeArbitros().filter((f) => f.tipo === "ayuda");

    function pintarEstadoGeneral() {
        const n = abiertosDeArbitros().length;
        const act = asignaciones.filter(activa);
        const en = act.filter((a) => C.enLinea(a, new Date())).length;
        const con = torneos.filter(listo).length;
        $("eg-pedidos").replaceChildren(el("strong", { texto: n ? n + (n === 1 ? " aviso de árbitros abierto" : " avisos de árbitros abiertos") : "Sin pedidos de ayuda" }));
        $("eg-enlinea").textContent = act.length ? en + " de " + act.length + " árbitros conectados" : "Sin enlaces activos";
        $("eg-claves").textContent = torneos.length ? (hayPareo() ? (con === torneos.length ? "Los " + torneos.length + " torneos están listos" : con + " de " + torneos.length + " torneos listos")
            : (con === torneos.length ? "Clave cargada en los " + torneos.length + " torneos" : "Clave en " + con + " de " + torneos.length + " torneos")) : "";
        $("eg-drive").textContent = drive ? (drive.conectado ? "Drive conectado" + (drive.pendientes ? " · " + drive.pendientes + " planillas sin enviar" : "") : "Drive sin conectar") : "";
        const ultima = copias.filter((c) => c.anillo !== "d").map((c) => c.creada).sort().pop();
        $("eg-copia").textContent = ultima ? "Última copia: " + C.hace(ultima, new Date()) : "Sin copias todavía";
        $("eg-reloj").textContent = ahoraTxt();
        // Sin sonido (la vibración sí): la barra de abajo parpadea suave mientras haya avisos abiertos.
        $("estado-general").dataset.alerta = n ? "si" : "no";
        const c = $("contador-pedidos");
        c.hidden = n === 0;
        c.textContent = String(n);
        avisosEnTitulo = n;
        ponerTitulo();
    }

    // El título de la pestaña lleva los avisos abiertos «(2)» y, si se cumplió el tiempo de espera de alguien, un ⏰.
    let avisosEnTitulo = 0, esperaCumplida = false;
    function ponerTitulo() { document.title = (ensayo ? "ENSAYO · " : "") + (esperaCumplida ? "⏰ " : "") + (avisosEnTitulo ? "(" + avisosEnTitulo + ") " : "") + TITULO; }

    // ------------------------------------------------------------- «Modo ensayo»
    // Los torneos de PRUEBA (centroamericano_torneos.prueba) no se mezclan con los reales: por omisión la organización ve
    // solo los reales (el resumen, los que no han llegado, las hojas en papel, el informe final…); con «Modo ensayo» ve
    // solo los de prueba, para ensayar con las tablets sin ensuciar lo del torneo.
    let ensayo = false;
    let pruebas = new Set();
    // Cada evento, por separado: la organización elige arriba sobre cuál trabaja y todas las pestañas (la ronda, los árbitros,
    // los avisos, las planillas, Fair Play, Transmisión y LiveChess) muestran solo sus torneos. Nada del Centroamericano se
    // cuela en otro evento (ver «Cada evento de la Mesa, por separado» en docs/decisiones/juegos-y-torneos.md).
    const EVENTO_VIEJO = "Centroamericano 2026"; // un torneo sin evento es de antes de los eventos
    // Abierta desde «Tus eventos» de la Mesa del árbitro (?evento=NOMBRE): la ventana es SOLO de ese evento y no se cambia
    // desde aquí (para otro evento se vuelve a la lista). Así nada de un evento se mezcla con otro. Ver «Tus eventos» en
    // docs/decisiones/juegos-y-torneos.md. Puede no existir todavía (un evento nuevo: se crea al agregar su primer torneo).
    const eventoFijo = (new URLSearchParams(location.search).get("evento") || "").replace(/\s+/g, " ").trim().slice(0, 80);
    let eventoElegido = eventoFijo;
    let eventoDe = new Map();   // tnr → evento, de todos los torneos que se ven (también los archivados)
    let todosAbiertos = [];     // los torneos abiertos de todos los eventos (para «Vincular», que dice en cuál está cada uno)
    // Solo los torneos ABIERTOS: uno archivado o que se quitó de la tabla deja sus enlaces, avisos y horas en la base, y sin esto
    // se colaban en todas las pestañas con el número en vez del nombre (el 8/12, con todos los eventos archivados, `eventoElegido`
    // quedaba vacío y dejaba pasar todo). Mientras no se lean los torneos (null), no se esconde nada: si la lectura falla, los
    // enlaces siguen saliendo con su número (ver «Si la lectura de los torneos falla»).
    let tnrsAbiertos = null;
    const dentro = (tnr) => pruebas.has(tnr) === ensayo && (!tnrsAbiertos || tnrsAbiertos.has(tnr))
        && (!eventoElegido || (eventoDe.get(tnr) || EVENTO_VIEJO) === eventoElegido);
    const idsDentro = () => new Set(asignaciones.map((a) => a.id));

    // ------------------------------------------------------------- 1. ronda en curso

    async function cargarAvance() {
        const [p, f, l, pr, ir, sa] = await Promise.all([
            sb.from("centroamericano_progreso").select("*").range(0, 999),
            sb.from("centroamericano_finales").select("*").range(0, 999),
            sb.from("centroamericano_listas").select("*").range(0, 999),
            sb.from("centroamericano_presencia").select("*").range(0, 999),
            sb.from("centroamericano_inicios_torneo").select("*").range(0, 999),
            sb.from("centroamericano_salidas").select("*").order("salio", { ascending: false }).range(0, 999),
        ]);
        // La hora real en que empezó cada ronda en cada categoría (la marcó su árbitro; reales o de ensayo, según el modo): desde ahí
        // corre el tiempo de espera de esa categoría.
        if (!ir.error) { inicios = {}; for (const x of ir.data || []) if (dentro(x.tnr)) inicios[x.tnr + "|" + x.ronda] = x; if (rondaDeFaltan) pintarFaltan(rondaDeFaltan); else pintarInicio(); }
        const ids = idsDentro();
        if (!pr.error) presencia = (pr.data || []).filter((x) => dentro(x.tnr));
        if (!p.error) progreso = (p.data || []).filter((x) => ids.has(x.asignacion_id));
        if (!f.error) finales = (f.data || []).filter((x) => ids.has(x.asignacion_id));
        if (!l.error) listas = (l.data || []).filter((x) => ids.has(x.asignacion_id));
        if (!sa.error) { salidas = (sa.data || []).filter((x) => ids.has(x.asignacion_id)); marcarSalidas(); }
    }

    // La ronda abierta de cada torneo: la de su avance; si todavía no tiene, la que marcó su árbitro al empezar y, si
    // tampoco, la más alta que se sabe (como antes, solo para quien no tiene nada propio).
    function rondasAbiertas() {
        const r = C.rondasPorTorneo(asignaciones, progreso);
        const marcadas = {};
        for (const x of Object.values(inicios)) if (x.inicio && Number(x.ronda) > (marcadas[x.tnr] || 0)) marcadas[x.tnr] = Number(x.ronda);
        const alta = Math.max(0, ...Object.values(r));
        for (const t of new Set(asignaciones.map((a) => a.tnr))) if (!(t in r)) r[t] = marcadas[t] || alta;
        return r;
    }

    const filasRonda = () => C.resumenRonda(asignaciones, progreso, finales, new Date(), listas)
        .sort((a, b) => (torneos.findIndex((t) => t.tnr === a.tnr) - torneos.findIndex((t) => t.tnr === b.tnr)) || a.mesa_desde - b.mesa_desde);

    // La presencia revisada de un árbitro en la ronda: cuántos jugadores marcó y cuántos no han llegado.
    function presenciaDeFila(f) {
        const filas = presencia.filter((x) => x.tnr === f.tnr && x.ronda === f.ronda && x.mesa >= f.mesa_desde && x.mesa <= f.mesa_hasta);
        return { marcados: filas.length, faltan: filas.filter((x) => !x.presente).length, total: (f.sinDatos ? f.mesa_hasta - f.mesa_desde + 1 : f.total) * 2 };
    }

    const ETIQUETA_ESTADO = { "sin-datos": "Sin datos", "en-curso": "En curso", termino: "Terminó sus mesas", finalizada: "Ronda finalizada ✓" };

    function pintarResumen(filas) {
        $("resumen-vacio").hidden = filas.length > 0;
        // Cada torneo va en su ronda (la mañana y la tarde no van parejas).
        const rondas = rondasAbiertas();
        const txt = C.textoRondas(Object.fromEntries(filas.map((f) => [f.tnr, f.ronda])));
        $("resumen-ronda").textContent = txt ? " — " + txt : "";
        const con = filas.reduce((s, f) => s + (f.con_resultado || 0), 0), total = filas.reduce((s, f) => s + (f.sinDatos ? 0 : f.total), 0);
        $("resumen-total").textContent = total ? "Con resultado: " + con + " de " + total + " mesas (" + Math.round(con * 100 / total) + " %)" : "";
        $("resumen").replaceChildren(...filas.map((f) => el("tr", { "data-id": f.id, "data-estado": f.estado },
            el("td", { texto: f.arbitro }),
            el("td", { texto: nombreTorneo(f.tnr) }),
            el("td", { texto: f.mesa_desde + " a " + f.mesa_hasta }),
            el("td", {}, f.sinDatos ? el("span", { texto: "—" }) : el("span", { class: "cam-avance" }, el("progress", { max: String(f.total), value: String(f.con_resultado), "aria-label": "Mesas con resultado de " + f.arbitro }), " " + f.con_resultado + " de " + f.total)),
            el("td", { class: "cam-quedan", title: f.pendientes && f.pendientes.length ? "Faltan las mesas " + C.listaMesas(f.pendientes) : null, texto: f.sinDatos ? "—" : f.quedan === 0 ? "0" : f.quedan + " (" + C.listaMesas(f.pendientes) + ")" }),
            el("td", {}, el("span", { class: "cam-chip", "data-estado": f.estado, texto: ETIQUETA_ESTADO[f.estado] }), f.estado === "en-curso" || f.estado === "sin-datos" ? el("span", { class: "cam-lista-previa-estado", texto: " Revisión previa " + f.lista + "/" + PASOS_LISTA }) : null),
            el("td", { class: "cam-presencia-celda", texto: (() => { const q = presenciaDeFila(f); return q.marcados ? q.marcados + " de " + q.total + (q.faltan ? " · faltan " + q.faltan : "") : "Sin revisar"; })() }),
            el("td", { class: "cam-conectado", "data-en-linea": C.enLinea(asig(f.id) || {}, new Date()) ? "si" : "no", texto: C.enLinea(asig(f.id) || {}, new Date()) ? "● Conectado" : "—" }))));
        pintarFaltan(rondas);
    }

    // El tiempo de espera de las bases (30 min desde el inicio de la ronda, js/centroamericano-horario.js): mientras
    // la ronda está en juego, cuánto falta o cuánto pasó. Sin ronda en juego, null (no hay nada que avisar).
    // Cada categoría cuenta desde SU hora de inicio (la que marcó su árbitro) o, si no marcó ninguna, desde la del calendario.
    let rondaDeFaltan = null;   // { tnr: ronda }: la ronda abierta de cada torneo
    function esperaDeRonda(ronda, tnr) {
        const H = window.CentroamericanoHorario;
        const ev = H && ronda ? H.EVENTOS.find((e) => e.ronda === ronda) : null;
        if (!ev) return null;
        const marca = inicios[tnr + "|" + ronda];
        const pasados = Math.floor((Date.now() - H.inicioDe(ev, marca ? { [ronda]: marca.inicio } : undefined)) / 60000);
        if (pasados < 0 || pasados >= ev.minutos) return null;
        return { cumplido: pasados >= H.TOLERANCIA_MIN, quedan: H.TOLERANCIA_MIN - pasados, pasaron: pasados - H.TOLERANCIA_MIN, minutos: H.TOLERANCIA_MIN };
    }

    // ------------------------------------------------------------- «Inició la ronda» (solo se ve)
    // El calendario dice a qué hora DEBE empezar cada ronda, pero cada categoría puede empezar a una hora distinta. Quien lo sabe
    // es el árbitro de la sala: él toca «Inició la ronda» en su tablet (centroamericano-mesa, acción «inicio») y la organización
    // lo ve acá, categoría por categoría. Desde esa hora corre el tiempo de espera de cada una.
    let inicios = {};         // { "tnr|ronda": { inicio, arbitro } } del modo actual
    const horaDe = (iso) => window.HoraCR.hora(iso, { hour: "numeric", minute: "2-digit" });

    // La ronda abierta de una categoría.
    function rondaDeCategoria(tnr) {
        return Math.max((rondaDeFaltan && rondaDeFaltan[tnr]) || 0,
            ...progreso.filter((x) => (asig(x.asignacion_id) || {}).tnr === tnr).map((x) => Number(x.ronda) || 0),
            ...Object.values(inicios).filter((x) => x.tnr === tnr && x.inicio).map((x) => Number(x.ronda) || 0));
    }

    function pintarInicio() {
        const H = window.CentroamericanoHorario;
        const lista = $("ir-lista");
        if (!H || !lista) return;
        // La ronda de cada categoría es la MÁS ALTA que se sabe de ella: la de su avance, la que marcó su árbitro, la que el resumen
        // tiene abierta. El avance guarda TODAS las rondas jugadas: tomar la primera fila que
        // aparece daba una ronda vieja («Ronda 2: no marcó…» mientras el árbitro ya había marcado la 3; pasó el 3/11).
        // Solo los torneos que siguen abiertos: uno que se quitó o cuyo evento se archivó deja sus asignaciones en la base, y
        // sin este filtro seguía saliendo acá con su número en vez del nombre (pasó el 8/12 con torneos de eventos ya cerrados).
        const tnrs = [...new Set(asignaciones.map((x) => x.tnr))].filter((tnr) => dentro(tnr) && torneos.some((t) => t.tnr === tnr))
            .sort((x, y) => torneos.findIndex((q) => q.tnr === x) - torneos.findIndex((q) => q.tnr === y));
        const filas = tnrs.map((tnr) => {
            const r = rondaDeCategoria(tnr);
            const ev = H.EVENTOS.find((e) => e.ronda === r), marca = inicios[tnr + "|" + r];
            const texto = !r ? "sin ronda abierta"
                : marca ? "Ronda " + r + ": empezó a las " + horaDe(marca.inicio) + (marca.arbitro ? " (la marcó " + marca.arbitro + ")" : "")
                    : "Ronda " + r + ": su árbitro todavía no marcó cuándo empezó" + (ev ? " (cuenta desde las " + horaDe(new Date(H.inicioDe(ev))) + " del calendario)" : "");
            return el("li", { "data-tnr": tnr, "data-marcada": marca ? "si" : "no", texto: nombreTorneo(tnr) + " — " + texto });
        });
        const marcadas = filas.filter((x) => x.dataset.marcada === "si").length;
        $("inicio-ronda").dataset.marcada = marcadas ? "si" : "no";
        $("ir-estado").textContent = filas.length
            ? "Lo marca el árbitro de cada categoría en su tablet, a la hora en que empieza la ronda. " + marcadas + " de " + filas.length + (filas.length === 1 ? " categoría ya la marcó." : " categorías ya la marcaron.")
            : "Cuando haya árbitros con mesas, acá se ve a qué hora empezó la ronda en cada categoría.";
        lista.replaceChildren(...filas);
    }

    // Los que no han llegado, según el árbitro de cada mesa. Cuando se cumple el tiempo de espera, la alerta
    // sale arriba de la lista, bien visible (sin sonido: en un torneo no hay ruido) y en el título de la pestaña.
    function pintarFaltan(rondas) {
        rondaDeFaltan = rondas;
        pintarInicio();
        const lista = C.jugadoresQueFaltan(presencia, rondas);
        // Cada categoría tiene su propia ronda, su propia hora de inicio y, por eso, su propio tiempo de espera.
        const esperas = new Map([...new Set(lista.map((x) => x.tnr))].map((tnr) => [tnr, esperaDeRonda(rondas[tnr], tnr)]));
        const txt = C.textoRondas(rondas);
        $("faltan-nota").textContent = txt ? " — " + txt + ": " + lista.length : "";
        $("faltan-vacio").hidden = lista.length > 0;
        const textoEspera = (e) => !e ? "" : e.cumplido ? "Tiempo cumplido" + (e.pasaron > 0 ? " (hace " + e.pasaron + " min)" : "") : "Quedan " + e.quedan + " min";
        $("faltan").replaceChildren(...lista.map((x) => { const e = esperas.get(x.tnr); return el("tr", { "data-mesa": String(x.mesa), "data-espera": e ? (e.cumplido ? "cumplido" : "corre") : null },
            el("td", { texto: nombreTorneo(x.tnr) }), el("td", { texto: String(x.mesa) }), el("td", { texto: x.jugador }), el("td", { texto: x.color === "negras" ? "Negras" : "Blancas" }),
            el("td", { texto: x.arbitro }), el("td", { texto: window.HoraCR.hora(new Date(x.marcada)) }), el("td", { class: e && e.cumplido ? "cam-espera-cumplida" : "", texto: textoEspera(e) })); }));
        const alerta = $("espera-alerta");
        // La alerta junta las categorías que ya cumplieron (o, si ninguna, las que están por cumplir); con varias, nombra cada una.
        const de = (tnrs) => lista.filter((x) => tnrs.includes(x.tnr));
        const mesasDe = (l) => [...new Set(l.map((x) => x.mesa))].sort((a, b) => a - b);
        const cumplidas = [...esperas].filter(([, e]) => e && e.cumplido).map(([tnr]) => tnr);
        const pronto = [...esperas].filter(([, e]) => e && !e.cumplido && e.quedan <= 10).map(([tnr]) => tnr);
        const grupo = cumplidas.length ? cumplidas : pronto;
        if (grupo.length) {
            const l = de(grupo), nivelCumplido = cumplidas.length > 0;
            const donde = grupo.length === 1 ? "mesas " + mesasDe(l).join(", ") : grupo.map((tnr) => nombreTorneo(tnr) + ": mesas " + mesasDe(de([tnr])).join(", ")).join("; ");
            const minutos = esperas.get(grupo[0]).minutos;
            const quedan = Math.min(...grupo.map((tnr) => esperas.get(tnr).quedan));
            alerta.hidden = false;
            alerta.dataset.nivel = nivelCumplido ? "cumplido" : "pronto";
            alerta.setAttribute("role", nivelCumplido ? "alert" : "status");
            const ronda = C.textoRondas(Object.fromEntries(grupo.map((t) => [t, rondas[t]])));
            alerta.textContent = nivelCumplido
                ? "⏰ Se cumplió el tiempo de espera (" + minutos + " min) de la " + ronda + ": " + l.length + (l.length === 1 ? " jugador sigue sin llegar" : " jugadores siguen sin llegar") + " (" + donde + "). Avisa a los árbitros de esas mesas."
                : "⏳ Quedan " + quedan + " min del tiempo de espera de la " + ronda + " y " + l.length + (l.length === 1 ? " jugador no ha llegado" : " jugadores no han llegado") + " (" + donde + ").";
            esperaCumplida = nivelCumplido;
        } else { alerta.hidden = true; alerta.textContent = ""; esperaCumplida = false; }
        ponerTitulo();
    }

    function tarjetaAviso(f, atendido, filas) {
        const a = asig(f.asignacion_id);
        const quien = a ? a.arbitro : "Un árbitro";
        const donde = a ? nombreTorneo(a.tnr) + " · " : "";
        let titulo = "";
        if (f.tipo === "termino") titulo = "✅ " + quien + " terminó sus mesas de la ronda " + f.ronda;
        else if (f.tipo === "finalizo") titulo = "📋 " + quien + " finalizó la ronda " + f.ronda;
        else if (f.mesa) titulo = (atendido ? "✓ " : "🆘 ") + quien + " pide al principal EN LA MESA " + f.mesa;
        else titulo = (atendido ? "✓ " : "🆘 ") + quien + " necesita ayuda (para él o ella, no es de una mesa)";
        const hora = atendido && f.atendido_en ? "atendido a las " + window.HoraCR.hora(new Date(f.atendido_en)) : null;
        const sugerencias = [];
        if (f.tipo === "termino" && !atendido) {
            const yo = filas.find((x) => x.id === f.asignacion_id);
            const lista = yo && yo.ronda === f.ronda ? C.sugerirAyuda(yo, filas) : [];
            sugerencias.push(el("p", { class: "mt-2 font-bold", texto: "Sugerencia: a dónde puede ir a ayudar" }));
            if (!lista.length) sugerencias.push(el("p", { class: "cam-herramientas-nota", texto: "Nadie más tiene mesas pendientes según el último avance. Toca «Actualizar desde " + fuenteNombre() + "» para estar seguro." }));
            for (const s of lista) {
                sugerencias.push(el("div", { class: "cam-sugerencia", "data-id": s.id },
                    el("span", { texto: s.arbitro + " (" + nombreTorneo(s.tnr) + (s.mismoTorneo ? ", su mismo torneo" : "") + "): le quedan " + s.quedan + (s.quedan === 1 ? " mesa" : " mesas") + "; podría tomar " + (s.mesas.length === 1 ? "la mesa " : "las mesas ") + C.listaMesas(s.mesas) + "." }),
                    el("button", { type: "button", class: "cam-btn cam-btn-chico", "data-accion": "sugerir", onclick: () => mandarSugerencia(f, s) }, "Mandarle esta sugerencia")));
            }
        }
        return el("article", { class: "cam-pedido", "data-estado": atendido ? "atendido" : "abierto", "data-tipo": f.tipo, "data-id": f.id },
            el("div", { class: "flex flex-wrap items-start justify-between gap-2" },
                el("div", {},
                    el("p", { class: "font-bold text-lg", texto: titulo }),
                    el("p", { class: "text-sm", ...(hora ? { texto: donde + hora } : { "data-creado": f.creado, "data-antes": donde, texto: donde + C.hace(f.creado, new Date()) + " (" + window.HoraCR.hora(new Date(f.creado)) + ")" }) })),
                atendido ? null : el("div", { class: "cam-acciones cam-acciones-sin-margen" },
                    el("button", { type: "button", class: "cam-btn cam-btn-chico", "data-accion": "atender", onclick: () => atender(f) }, "Atendido"),
                    a && f.tipo === "ayuda" ? el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "escribir", onclick: () => escribirA(a.id) }, "Escribirle") : null)),
            f.texto && f.tipo === "ayuda" ? el("p", { class: "mt-2 font-bold", texto: "«" + f.texto + "»" }) : null,
            f.tipo === "finalizo" && f.texto ? el("p", { class: "mt-2 text-sm", texto: f.texto }) : null,
            ...sugerencias);
    }

    // Lo que cambia con el tiempo y no hace falta repintar: «hace 3 min» se corrige en el lugar.
    function refrescarHace() {
        document.querySelectorAll("[data-creado]").forEach((p) => { p.textContent = p.dataset.antes + C.hace(p.dataset.creado, new Date()) + " (" + window.HoraCR.hora(new Date(p.dataset.creado)) + ")"; });
    }

    function pintarRonda() {
        const filas = filasRonda();
        const abiertos = abiertosDeArbitros();
        const hechos = avisos.filter((f) => f.de === "arbitro" && f.estado === "atendido").slice(0, 20);
        // Se llega acá cada pocos segundos: si nada cambió, no se vuelven a dibujar los botones
        // (un toque no debe caer en un botón que se acaba de reemplazar).
        const firma = JSON.stringify([filas.map((f) => [f.id, f.arbitro, f.con_resultado, f.estado, f.lista, C.enLinea(asig(f.id) || {}, new Date())]), presencia.map((x) => [x.id, x.presente]), abiertos.map((f) => f.id), hechos.map((f) => f.id), torneos.map((t) => t.nombre)]);
        if (firma === firmaRonda) { refrescarHace(); return; }
        firmaRonda = firma;
        pintarResumen(filas);
        $("pedidos").replaceChildren(...abiertos.map((f) => tarjetaAviso(f, false, filas)));
        $("sin-pedidos").hidden = abiertos.length > 0;
        $("atendidos-caja").hidden = hechos.length === 0;
        $("atendidos-n").textContent = String(hechos.length);
        $("atendidos").replaceChildren(...hechos.map((f) => tarjetaAviso(f, true, filas)));
        marcarPedidos();
    }

    async function cargarAvisos() {
        const { data, error } = await sb.from("centroamericano_avisos").select("*").order("creado", { ascending: false }).range(0, 499);
        if (error) { if (pedidosVistos === null) avisar("No se pudieron leer los avisos: " + error.message, true); return; }
        await cargarAvance();
        const idsDeAqui = idsDentro();
        avisos = (data || []).filter((x) => idsDeAqui.has(x.asignacion_id));
        const ids = new Set(abiertosDeArbitros().map((f) => f.id));
        // Un aviso nuevo hace vibrar la tablet (no hace ruido); la primera lectura no vibra.
        if (pedidosVistos !== null && [...ids].some((id) => !pedidosVistos.has(id))) { try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch (e) { /* sin vibración */ } }
        pedidosVistos = ids;
        pintarRonda();
        marcarPedidos();
        pintarEnviados();
        pintarEstadoGeneral();
    }

    async function atender(f) {
        const { error } = await sb.from("centroamericano_avisos").update({ estado: "atendido" }).eq("id", f.id);
        if (error) { avisar("No se pudo marcar: " + error.message, true); return; }
        await cargarAvisos();
    }

    async function mandarSugerencia(f, s) {
        const texto = C.textoSugerencia(s, nombreTorneo(s.tnr));
        const { error } = await sb.from("centroamericano_avisos").insert([{ de: "organizacion", asignacion_id: f.asignacion_id, mesa: f.mesa, texto }]);
        if (error) { avisar("No se pudo enviar: " + error.message, true); return; }
        await sb.from("centroamericano_avisos").update({ estado: "atendido" }).eq("id", f.id);
        avisar("Sugerencia enviada a " + nombreAsig(f.asignacion_id) + ".");
        await cargarAvisos();
    }

    async function actualizarResumen() {
        const b = $("resumen-actualizar");
        b.disabled = true;
        $("resumen-total").textContent = "Leyendo " + fuenteNombre() + "…";
        try {
            const d = await invocar({ action: "resumen" });
            await cargarAvance();
            firmaRonda = "";
            pintarRonda();
            avisar("Avance puesto al día (" + d.torneos + (d.torneos === 1 ? " torneo" : " torneos") + ")." + (d.errores && d.errores.length ? " No se pudo leer: " + d.errores.map((e) => nombreTorneo(e.tnr)).join(", ") + "." : ""), !!(d.errores && d.errores.length && !d.torneos));
        } catch (e) {
            avisar(e.message, true);
        } finally {
            b.disabled = false;
        }
    }

    async function reportePdf() {
        const filas = filasRonda();
        if (!filas.length) { avisar("No hay enlaces activos para el reporte.", true); return; }
        const txt = C.textoRondas(Object.fromEntries(filas.map((f) => [f.tnr, f.ronda])));
        const ronda = txt.replace(/\D+/g, "-").replace(/^-|-$/g, "");
        const doc = {
            titulo: "Avance de la " + (txt || "ronda"),
            subtitulo: "Centroamericano 2026 · " + window.HoraCR.fechaHora(new Date()),
            pie: "Centroamericano 2026 · ajedrez-integral.com",
            bloques: [
                { tipo: "titulo", texto: "Cuánto le queda a cada árbitro" },
                { tipo: "tabla", encabezados: ["Árbitro", "Torneo", "Mesas", "Con resultado", "Faltan", "Estado"], anchos: [2.4, 2.4, 1.1, 1.3, 2, 2],
                  filas: filas.map((f) => [f.arbitro, nombreTorneo(f.tnr), f.mesa_desde + " a " + f.mesa_hasta, f.sinDatos ? "—" : f.con_resultado + " de " + f.total, f.sinDatos ? "—" : f.quedan ? C.listaMesas(f.pendientes) : "ninguna", ETIQUETA_ESTADO[f.estado]]) },
                { tipo: "titulo", texto: "Pedidos y avisos sin atender" },
                abiertosDeArbitros().length
                    ? { tipo: "lista", items: abiertosDeArbitros().map((f) => nombreAsig(f.asignacion_id) + ": " + (f.tipo === "termino" ? "terminó sus mesas" : f.tipo === "finalizo" ? "finalizó la ronda" : "pidió ayuda" + (f.mesa ? " en la mesa " + f.mesa : "")) + " (" + window.HoraCR.hora(new Date(f.creado)) + ")") }
                    : { tipo: "parrafo", texto: "Ninguno." },
            ],
            fotos: [],
        };
        await descargarPdf(doc, "avance-ronda-" + (ronda || "x") + "-centroamericano-2026.pdf");
    }

    // El plan B en papel: una hoja por árbitro con sus mesas, los jugadores y un renglón para marcar el resultado a mano,
    // por si falla la señal de la sala. Sale de la última lectura de chess-results (la misma de las tablets).
    async function hojasPapelPdf() {
        $("resumen-hojas").disabled = true;
        try {
            const { data, error } = await sb.rpc("centroamericano_hojas");
            if (error) throw new Error(error.message);
            const hojas = (data || []).filter((h) => h.mesas && h.mesas.length && dentro(h.tnr));
            if (!hojas.length) { avisar("Todavía no hay mesas leídas. Toca «Actualizar desde " + fuenteNombre() + "» y vuelve a intentar.", true); return; }
            const bloques = [];
            hojas.forEach((h, i) => {
                if (i) bloques.push({ tipo: "salto" });
                bloques.push({ tipo: "titulo", texto: h.arbitro + " — mesas " + h.mesa_desde + " a " + h.mesa_hasta });
                bloques.push({ tipo: "parrafo", texto: (h.categoria ? h.categoria + " " + (h.rama || "") : h.torneo) + " · ronda " + h.ronda + " · mesas de " + fuenteDe(h.tnr) + " a las " + window.HoraCR.hora(new Date(h.leida)) });
                bloques.push({ tipo: "nota", texto: "Marca con una X el resultado de cada partida y anota al lado lo que haga falta (ilegales, control de tiempos, incidencias). Cuando vuelva la señal, pasa los resultados a la tablet." });
                bloques.push({
                    tipo: "tabla", altoFila: 30, encabezados: ["Mesa", "Blancas", "Negras", "Resultado", "Notas"], anchos: [1.1, 3, 3, 3.6, 2.2],
                    filas: h.mesas.map((m) => [String(m.mesa), m.blancas, m.negras, m.valor && m.valor !== "0" ? "ya en " + fuenteDe(h.tnr) + ": " + M.textoResultado(m.valor) : "[   ] 1-0     [   ] 1/2     [   ] 0-1", ""]),
                });
                bloques.push({ tipo: "parrafo", texto: "Firma del árbitro: ______________________________" });
            });
            const doc = {
                titulo: "Hojas de resultados en papel (plan B)",
                subtitulo: "Centroamericano 2026 · " + window.HoraCR.fechaHora(new Date()),
                pie: "Centroamericano 2026 · ajedrez-integral.com",
                bloques, fotos: [],
            };
            await descargarPdf(doc, "hojas-resultados-papel-ronda-" + (hojas[0].ronda || "x") + "-centroamericano-2026.pdf");
        } catch (e) {
            avisar("No se pudo armar las hojas: " + (e.message || e), true);
        } finally { $("resumen-hojas").disabled = false; }
    }

    // Los códigos cortos en papel: una fila por árbitro (nombre, torneo, mesas, código y hasta cuándo sirve) para entregar o recortar a quien no
    // puede abrir el QR ni WhatsApp. NUNCA lleva el enlace ni el token: solo el código, que además vence y se apaga con el enlace.
    async function codigosPdf() {
        const ahora = new Date();
        const orden = new Map(torneos.map((t, i) => [t.tnr, i]));
        const lista = asignaciones.filter((a) => C.estadoAsignacion(a, ahora) === "activo" && C.codigoLindo(a.codigo))
            .sort((x, y) => (orden.has(x.tnr) ? orden.get(x.tnr) : 99) - (orden.has(y.tnr) ? orden.get(y.tnr) : 99) || x.mesa_desde - y.mesa_desde || String(x.arbitro).localeCompare(String(y.arbitro), "es"));
        if (!lista.length) { avisar("No hay enlaces activos con código.", true); return; }
        $("codigos-pdf").disabled = true;
        try {
            const doc = {
                titulo: "Códigos de los árbitros",
                subtitulo: "Centroamericano 2026 · " + window.HoraCR.fechaHora(ahora),
                pie: "Centroamericano 2026 · ajedrez-integral.com",
                bloques: [
                    { tipo: "titulo", texto: "Cómo entrar sin cámara ni WhatsApp" },
                    { tipo: "lista", items: [
                        "En la tablet abre el navegador y escribe  " + C.PUERTA_CORTA + "  (o abre esa dirección y escribe el código en la casilla).",
                        "Escribe tu código de 8 letras y números. Da igual si es en mayúsculas o minúsculas; no lleva 0, 1, O, I ni L.",
                        "Se abre tu mesa de trabajo, igual que con el QR. Si el código no sirve, pídele a la organización que lo revise.",
                    ] },
                    { tipo: "nota", texto: "El código es personal: quien lo tiene entra como tú. No lo publiques ni lo mandes por grupos." },
                    { tipo: "tabla", altoFila: 34, encabezados: ["Árbitro", "Torneo", "Mesas", "Código", "Sirve hasta"], anchos: [2.6, 2.6, 1.1, 2.4, 2.1], negritas: [3],
                      filas: lista.map((a) => [a.arbitro, nombreTorneo(a.tnr), a.mesa_desde + " a " + a.mesa_hasta, C.codigoLindo(a.codigo), window.HoraCR.fechaHora(a.vence)]) },
                ],
                fotos: [],
            };
            await descargarPdf(doc, "codigos-arbitros-centroamericano-2026.pdf");
        } finally { $("codigos-pdf").disabled = false; }
    }

    async function descargarPdf(doc, nombre) {
        try {
            const blob = await window.ReportePDF.generar(doc);
            descargar(blob, nombre);
        } catch (e) {
            avisar("No se pudo armar el PDF: " + (e.message || e), true);
        }
    }

    function descargar(blob, nombre) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = nombre;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }

    function escribirA(id) {
        abrirPanel("avisos");
        $("av-para").value = "a:" + id;
        $("form-aviso").scrollIntoView({ block: "center" });
        $("av-texto").focus();
    }

    // ------------------------------------------------------------- 2. avisos

    function pintarEnviados() {
        const envios = C.enviosAgrupados(avisos, nombreAsig).slice(0, 40);
        const firma = JSON.stringify(envios.map((e) => [e.creado, e.texto, e.leidos, e.total]));
        if (firma === firmaEnviados) return;
        firmaEnviados = firma;
        $("enviados").replaceChildren(...envios.map((e) => el("tr", { "data-total": String(e.total), "data-leidos": String(e.leidos) },
            el("td", { texto: window.HoraCR.fechaHora(e.creado) }),
            el("td", { texto: e.texto }),
            el("td", { texto: e.leidos + " de " + e.total + (e.sinLeer.length ? " · falta: " + e.sinLeer.slice(0, 6).join(", ") + (e.sinLeer.length > 6 ? "…" : "") : " ✓") }))));
        $("enviados-vacio").hidden = envios.length > 0;
    }

    function pintarDestinos() {
        const antes = $("av-para").value;
        const act = asignaciones.filter(activa).sort((a, b) => nombreTorneo(a.tnr).localeCompare(nombreTorneo(b.tnr)) || a.mesa_desde - b.mesa_desde);
        const tnrs = [...new Set(act.map((a) => a.tnr))];
        const op = () => {
            const o = [el("option", { value: "todos", texto: "Todos los árbitros (" + unicosPorPersona(act).length + ")" })];
            for (const t of tnrs) o.push(el("option", { value: "t:" + t, texto: "Todo el torneo: " + nombreTorneo(t) + " (" + unicosPorPersona(act.filter((a) => a.tnr === t)).length + ")" }));
            for (const a of act) o.push(el("option", { value: "a:" + a.id, texto: a.arbitro + " — " + nombreTorneo(a.tnr) + ", mesas " + a.mesa_desde + " a " + a.mesa_hasta }));
            return o;
        };
        // Si la lista es la misma no se toca: con el desplegable abierto, cambiarla lo cerraría.
        for (const sel of [$("av-para"), $("ct-para")]) {
            const nuevas = op(), previo = sel.value;
            if ([...sel.options].map((o) => o.value + o.textContent).join("|") === nuevas.map((o) => o.value + o.textContent).join("|")) continue;
            sel.replaceChildren(...nuevas);
            if ([...sel.options].some((o) => o.value === previo)) sel.value = previo;
        }
        // El desplegable de «¿ya tiene mesas en otro torneo?» (un árbitro por persona).
        const personas = unicosPorPersona(act), sp = $("a-persona"), antesP = sp.value;
        const opsP = [el("option", { value: "", texto: "No: es un árbitro nuevo" }), ...personas.map((a) => el("option", { value: a.persona ? "p:" + a.persona : "a:" + a.id, texto: a.arbitro + " (" + asignaciones.filter((x) => activa(x) && (a.persona ? x.persona === a.persona : x.id === a.id)).map((x) => nombreTorneo(x.tnr)).join(", ") + ")" }))];
        if ([...sp.options].map((o) => o.value + o.textContent).join("|") !== opsP.map((o) => o.value + o.textContent).join("|")) {
            sp.replaceChildren(...opsP);
            if ([...sp.options].some((o) => o.value === antesP)) sp.value = antesP;
        }
    }

    async function enviarAviso(ev) {
        ev.preventDefault();
        const texto = $("av-texto").value.trim();
        if (!texto) { avisar("Escribe el mensaje.", true); return; }
        const para = $("av-para").value;
        const act = asignaciones.filter(activa);
        const destinos = para === "todos" ? unicosPorPersona(act) : para.startsWith("t:") ? unicosPorPersona(act.filter((a) => a.tnr === para.slice(2))) : act.filter((a) => a.id === para.slice(2));
        if (!destinos.length) { avisar("No hay ningún árbitro con enlace activo para ese aviso.", true); return; }
        $("av-enviar").disabled = true;
        const { error } = await sb.from("centroamericano_avisos").insert(destinos.map((a) => ({ de: "organizacion", asignacion_id: a.id, texto })));
        $("av-enviar").disabled = false;
        if (error) { avisar("No se pudo enviar: " + error.message, true); return; }
        $("av-texto").value = "";
        avisar("Aviso enviado a " + destinos.length + (destinos.length === 1 ? " árbitro." : " árbitros."));
        await cargarAvisos();
    }

    // ------------------------------------------------------------- 5. la clave del grupo

    // Lo que cambia según el modo del torneo elegido, justo debajo de cada selector (para no crear enlaces a ciegas).
    function notaDeRitmo() {
        for (const [sel, nota] of [["a-torneo", "a-ritmo-nota"], ["rp-torneo", "rp-ritmo-nota"]]) {
            const n = $(nota); if (!n) continue;
            const t = torneos.find((x) => x.tnr === $(sel).value);
            const r = t ? C.RITMOS.find((x) => x.id === C.ritmoDe(t)) : null;
            n.textContent = r ? "Torneo " + r.nombre + ". En la tablet del árbitro: " + r.config : "";
            n.dataset.ritmo = r ? r.id : "";
        }
    }

    // La cara neutra (Ajedrez Integral) cuando ningún torneo a la vista es del Centroamericano: el CSS cambia los colores y esconde
    // las hojas y la mascota (html[data-marca]); aquí se esconde lo que es solo de ese evento: el vencimiento «al terminar el
    // torneo (9 de noviembre)». El vencimiento por omisión pasa a «hasta el día…». Fair Play y Transmisión salen en las dos
    // caras: leen cada torneo de su fuente, chess-results o Pareo Integral (ver «Fair Play y Transmisión en cualquier evento»).
    function ponerCara() {
        const neutra = caraNeutra();
        if (neutra) document.documentElement.setAttribute("data-marca", "ajedrez-integral");
        else document.documentElement.removeAttribute("data-marca");
        document.documentElement.removeAttribute("data-marca-pendiente");
        for (const o of document.querySelectorAll("#a-vence option[data-solo-marca]")) { o.hidden = neutra; o.disabled = neutra; }
        const vence = $("a-vence");
        if (!vence.dataset.tocado) { vence.value = neutra ? "fecha" : "torneo"; vence.dispatchEvent(new Event("cara")); }
        if (!$("a-vence-fecha").value) $("a-vence-fecha").value = window.HoraCR.hoy();
        $("a-vence-fecha").min = window.HoraCR.hoy();
        document.title = neutra ? "Mesas de los árbitros — Organización | Ajedrez Integral" : "Mesas de los árbitros — Centroamericano 2026 | Ajedrez Integral";
        // La barra de la ventana: con la cara neutra, el evento de los torneos (si son de uno solo), no el Centroamericano.
        const eventos = [...new Set(torneos.map((t) => t.evento).filter(Boolean))];
        $("titulo-ventana").textContent = "Mesa del árbitro" + (!neutra ? " — Centroamericano 2026" : eventos.length === 1 ? " — " + eventos[0] : "");
        for (const n of document.querySelectorAll("[data-fuente-nombre]")) n.textContent = fuenteNombre();
    }

    async function cargarTorneos() {
        const { data, error } = await sb.from("centroamericano_torneos").select("tnr, nombre, categoria, rama, orden, sid_en_boveda, clave_puesta, acceso_tnr, prueba, evento, archivado, ritmo, fuente, pareo_id").order("orden");
        if (error) { document.documentElement.removeAttribute("data-marca-pendiente"); avisar("No se pudieron leer los torneos: " + error.message, true); return; }
        pruebas = new Set((data || []).filter((t) => t.prueba).map((t) => t.tnr));
        eventoDe = new Map((data || []).map((t) => [t.tnr, t.evento || EVENTO_VIEJO]));
        tnrsAbiertos = new Set((data || []).filter((t) => !t.archivado).map((t) => t.tnr));
        // Un evento archivado (ya terminó) no se ve: lo medido queda de historia para Fair Play.
        todosAbiertos = (data || []).filter((t) => pruebas.has(t.tnr) === ensayo && !t.archivado);
        const { data: evs } = await sb.from("centroamericano_eventos").select("evento, marca");
        marcas = new Map((evs || []).map((e) => [e.evento, e.marca]));
        elegirEvento();
        torneos = todosAbiertos.filter((t) => dentro(t.tnr));
        archivados = (data || []).filter((t) => !t.prueba && t.archivado);
        ponerCara();
        mostrarChessResults();
        pintarTorneos();
        if (vincular) vincular.pintar();
        pintarEventos();
        // Los torneos van separados por modo (Clásico, Rápido, Blitz): cada uno trae una configuración distinta en la tablet del árbitro.
        const opciones = () => C.RITMOS.map((r) => ({ r, lista: torneos.filter((t) => C.ritmoDe(t) === r.id) })).filter((g) => g.lista.length)
            .map((g) => el("optgroup", { label: g.r.nombre }, ...g.lista.map((t) => el("option", { value: t.tnr, texto: t.nombre + (listo(t) ? "" : t.fuente === "pareo" ? " (sin publicar)" : " (sin clave)") }))));
        for (const id of ["a-torneo", "rp-torneo", "r-torneo", "pl-torneo", "ct-torneo"]) {
            const s = $(id), antes = s.value;
            s.replaceChildren(...(id === "r-torneo" || id === "pl-torneo" || id === "ct-torneo" ? [el("option", { value: "", texto: "Todos los torneos" })] : []), ...opciones());
            if (antes) s.value = antes;
        }
        notaDeRitmo();
        // El código del grupo no es secreto: se propone el que ya se usó.
        if (!$("g-codigo").value) {
            const usados = torneos.map((t) => t.acceso_tnr).filter(Boolean);
            if (usados.length) $("g-codigo").value = usados.sort((a, b) => usados.filter((x) => x === b).length - usados.filter((x) => x === a).length)[0];
        }
        pintarEstadoGeneral();
        if (asignaciones.length) pintarAsignaciones();
        pintarInicio();
    }

    // Los eventos abiertos que se ven (los de otro organizador no llegan: la base no los deja ver). Primero los que no son
    // del Centroamericano. No se guarda en el navegador: esta página no guarda nada ahí (ver «Mesas de los árbitros del
    // Centroamericano»); el elegido dura mientras la ventana siga abierta.
    function elegirEvento() {
        const viejo = (e) => (marcas.get(e) === "centroamericano" || e === EVENTO_VIEJO ? 1 : 0);
        const lista = [...new Set(todosAbiertos.map((t) => eventoDe.get(t.tnr)))].sort((a, b) => (viejo(a) - viejo(b)) || a.localeCompare(b, "es"));
        // Con un evento fijo (?evento=) no se elige otro: sea o no de la lista (uno nuevo todavía no tiene torneos).
        if (eventoFijo) eventoElegido = eventoFijo;
        else if (!lista.includes(eventoElegido)) eventoElegido = lista[0] || "";
        const sel = $("evento-elegido");
        sel.replaceChildren(...lista.map((e) => {
            const n = todosAbiertos.filter((t) => eventoDe.get(t.tnr) === e).length;
            return el("option", { value: e, texto: e + " (" + n + (n === 1 ? " torneo)" : " torneos)") });
        }));
        sel.value = eventoElegido;
        // Con evento fijo, el nombre se muestra como texto (y un enlace a «Tus eventos»), no como desplegable.
        sel.hidden = !!eventoFijo;
        $("evento-fijo").hidden = !eventoFijo;
        $("evento-fijo").textContent = eventoFijo;
        $("evento-cambiar").hidden = !eventoFijo;
        $("evento-barra").hidden = !eventoFijo && lista.length < 2;
        const caja = $("pareo-vincular");
        if (caja && !caja.__evento && eventoElegido && !viejo(eventoElegido)) caja.__evento = eventoElegido;
    }

    async function cambiarEvento() {
        eventoElegido = $("evento-elegido").value;
        const caja = $("pareo-vincular");
        if (caja) caja.__evento = marcas.get(eventoElegido) === "centroamericano" || eventoElegido === EVENTO_VIEJO ? "" : eventoElegido;
        crPedido = false;
        await recargarTodo();
        if (window.CentroamericanoApoyoOrg) window.CentroamericanoApoyoOrg.recargar();
    }

    // Lo de chess-results (la clave del grupo y las otras claves) solo sale si el evento tiene torneos de chess-results, o si
    // la organización dice que también los tiene. Un evento de Pareo Integral no lo ve.
    let crPedido = false;
    function mostrarChessResults() {
        const desdePareo = location.hash.replace("#", "") === "torneos";
        const hayCr = torneos.some((t) => t.fuente !== "pareo");
        const ver = hayCr || crPedido || (!torneos.length && !desdePareo);
        for (const n of document.querySelectorAll("[data-solo-chess-results]")) n.hidden = !ver;
        $("cr-mostrar-caja").hidden = ver;
        $("cr-mostrar").setAttribute("aria-expanded", ver ? "true" : "false");
    }

    function pintarTorneos() {
        const deCr = torneos.filter((t) => t.fuente !== "pareo");
        const deQue = hayPareo() ? " torneos de chess-results" : " torneos";
        const con = deCr.filter((t) => t.sid_en_boveda).length;
        $("resumen-claves").textContent = !deCr.length ? "" : con === deCr.length
            ? "✓ Los " + deCr.length + deQue + " tienen la clave cargada."
            : con + " de " + deCr.length + deQue + " tienen la clave. Faltan: " + deCr.filter((t) => !t.sid_en_boveda).map((t) => t.nombre).join(", ") + ".";
        const previo = {};
        document.querySelectorAll("#torneos [role='status']").forEach((p) => { previo[p.id] = [p.textContent, p.className]; });
        $("torneos").replaceChildren(...torneos.map((t) => {
            const estado = el("p", { class: "text-sm mt-1", id: "est-" + t.tnr, role: "status" });
            if (previo["est-" + t.tnr]) { estado.textContent = previo["est-" + t.tnr][0]; estado.className = previo["est-" + t.tnr][1]; }
            if (t.fuente === "pareo") {
                return el("div", { class: "cam-estado-torneo", "data-tnr": t.tnr, "data-fuente": "pareo", "data-clave": t.pareo_id ? "si" : "no" },
                    el("p", { class: "font-bold", texto: t.nombre }),
                    el("p", { class: "mt-1" }, el("span", { class: "cam-chip", "data-clave": t.pareo_id ? "si" : "no", texto: t.pareo_id ? "Pareo Integral" : "Ya no está publicado" })),
                    el("p", { class: "text-sm mt-1", texto: "Evento «" + t.evento + "»" }),
                    el("div", { class: "cam-acciones" },
                        el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "renombrar", "aria-label": "Cambiar el nombre de " + t.nombre, onclick: () => renombrarTorneo(t) }, "Cambiar nombre"),
                        el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "desvincular", "aria-label": "Desvincular " + t.nombre, onclick: () => desvincularTorneo(t) }, "Desvincular")),
                    estado);
            }
            return el("div", { class: "cam-estado-torneo", "data-tnr": t.tnr, "data-clave": t.sid_en_boveda ? "si" : "no" },
                el("p", { class: "font-bold", texto: t.nombre }),
                el("p", { class: "mt-1" }, el("span", { class: "cam-chip", "data-clave": t.sid_en_boveda ? "si" : "no", texto: t.sid_en_boveda ? "Con clave" : "Sin clave" })),
                t.sid_en_boveda && t.acceso_tnr && t.acceso_tnr !== t.tnr ? el("p", { class: "text-sm mt-1", texto: "Entra por el grupo " + t.acceso_tnr }) : null,
                el("div", { class: "cam-acciones" },
                    el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "probar", disabled: !t.sid_en_boveda, onclick: () => probar(t, estado) }, "Probar"),
                    el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "renombrar", "aria-label": "Cambiar el nombre de " + t.nombre, onclick: () => renombrarTorneo(t) }, "Cambiar nombre")),
                estado);
        }));
    }

    // Cambiar el nombre (y la categoría) de un torneo: los que se agregan con la clave del grupo traen el nombre largo de chess-results. La base
    // (centroamericano_torneo_renombrar) exige la licencia y que el nombre siga diciendo su ritmo: la tablet del árbitro reconoce el Blitz y el
    // Rápido por el nombre, así que un torneo Blitz que dejara de decir «Blitz» se vería como clásico sin avisar. Aquí se avisa antes de mandarlo.
    function renombrarTorneo(t) {
        const ritmo = C.ritmoDe(t);
        const palabra = ritmo === "blitz" ? "Blitz" : ritmo === "rapido" ? "Rápido" : "";
        const nombre = el("input", { id: "rn-nombre", class: "cam-campo", type: "text", maxlength: "80", value: t.nombre, autocomplete: "off", "aria-describedby": "rn-ayuda rn-error" });
        const cat = el("input", { id: "rn-categoria", class: "cam-campo", type: "text", maxlength: "40", value: t.categoria || "", autocomplete: "off", "aria-describedby": "rn-ayuda-cat" });
        const error = el("p", { id: "rn-error", class: "cam-fallo text-sm mt-2", "aria-live": "assertive", hidden: true });
        const guardar = el("button", { type: "submit", class: "cam-btn", "data-accion": "guardar-nombre" }, "Guardar el nombre");
        const form = el("form", { class: "cam-formulario", novalidate: true },
            el("label", { for: "rn-nombre", class: "block text-sm font-bold", texto: "Nombre del torneo" }), nombre,
            el("p", { id: "rn-ayuda", class: "text-sm mt-1", texto: palabra ? "Hasta 80 caracteres. Tiene que seguir diciendo «" + palabra + "»: la tablet del árbitro reconoce el ritmo por el nombre." : "Hasta 80 caracteres. No puede decir «Blitz» ni «Rápido» (es un torneo clásico)." }),
            el("label", { for: "rn-categoria", class: "block text-sm font-bold mt-3", texto: "Categoría (el título de la tablet del árbitro)" }), cat,
            el("p", { id: "rn-ayuda-cat", class: "text-sm mt-1", texto: "Hasta 40 caracteres. En la tablet el título es la categoría y la rama (" + (t.rama || "—") + "). Déjala como está si no quieres cambiarla." }),
            error, el("div", { class: "cam-acciones mt-3" }, guardar));
        const d = ventanita("Cambiar el nombre de un torneo", form);
        nombre.focus(); nombre.select();
        const mal = (texto) => { error.textContent = "✗ " + texto; error.hidden = false; nombre.setAttribute("aria-invalid", "true"); };
        form.addEventListener("submit", async (e) => {
            e.preventDefault();
            const nuevo = nombre.value.replace(/\s+/g, " ").trim(), nuevaCat = cat.value.replace(/\s+/g, " ").trim();
            if (!nuevo) { mal("El nombre no puede quedar vacío."); return; }
            if (nuevo.length > 80) { mal("El nombre puede tener hasta 80 caracteres."); return; }
            if (nuevaCat.length > 40) { mal("La categoría puede tener hasta 40 caracteres."); return; }
            if ((C.ritmoRapido(nuevo, null) || "clasico") !== ritmo) { mal(palabra ? "El nombre de un torneo " + palabra + " tiene que seguir diciendo «" + palabra + "»." : "Un torneo clásico no puede llevar «Blitz» ni «Rápido» en el nombre."); return; }
            if (nuevo === t.nombre && (!nuevaCat || nuevaCat === t.categoria)) { d.close(); return; }
            guardar.disabled = true;
            const { error: e1 } = await sb.rpc("centroamericano_torneo_renombrar", { p_tnr: t.tnr, p_nombre: nuevo, p_categoria: nuevaCat || null });
            guardar.disabled = false;
            if (e1) { mal("No se pudo cambiar: " + e1.message); return; }
            d.close();
            avisar("Listo: ahora se llama «" + nuevo + "».");
            await cargarTorneos();
            await cargarAsignaciones();
        });
    }

    // Sacar del evento un torneo de Pareo Integral (ver «Desvincular un torneo de Pareo Integral»). La base decide qué pasa:
    // sin nada anotado se quita del todo; con algo anotado no se borra nada y el torneo queda archivado él solo.
    async function desvincularTorneo(t) {
        const ok = await Avisos.confirmar("«" + t.nombre + "» sale del evento «" + t.evento + "»: deja de verse aquí y en las tablets de los árbitros, y sus enlaces dejan de servir. En tu Pareo Integral no cambia nada, y se puede volver a vincular. Si los árbitros ya anotaron algo, no se borra: el torneo queda archivado con lo anotado.",
            { titulo: "Desvincular «" + t.nombre + "»", aceptar: "Desvincular el torneo" });
        if (!ok) return;
        const { data, error } = await sb.rpc("centroamericano_pareo_desvincular", { p_tnr: t.tnr });
        if (error) { avisar("No se pudo desvincular: " + error.message, true); return; }
        avisar(data === "archivado" ? "«" + t.nombre + "» salió del evento. Lo que anotaron los árbitros quedó archivado." : "«" + t.nombre + "» ya no está en el evento.");
        await recargarTodo();
    }

    // Lo que dice una clave guardada: a cuántos torneos del Centroamericano abre.
    function resumenPuesta(d) {
        const n = (d.torneos || []).length;
        const cuales = (d.torneos || []).map((x) => x.nombre).join(", ");
        const ronda = d.mesas ? " Ronda " + d.ronda + " con " + d.mesas + " mesas en el primero." : " La ronda " + d.ronda + " todavía no tiene mesas.";
        return n > 1 ? "Guardada: esta clave abre " + n + " torneos ligados (" + cuales + ")." + ronda : "Guardada." + ronda;
    }

    async function guardarGrupo() {
        const tnr = $("g-codigo").value.trim(), sid = $("g-sid").value.trim();
        const estado = $("g-estado");
        const mal = (t) => { estado.textContent = "✗ " + t; estado.className = "cam-fallo text-sm mt-2"; };
        if (!/^\d{1,7}$/.test(tnr)) { mal("El código del grupo son hasta 7 números."); return; }
        if (!/^[A-Za-z0-9]{8,32}$/.test(sid)) { mal("La clave son entre 8 y 32 letras y números."); return; }
        estado.textContent = "Probando la clave en chess-results…";
        estado.className = "text-sm mt-2";
        $("g-guardar").disabled = true;
        $("g-nuevos").hidden = true;
        try {
            const d = await invocar({ action: "poner", tnr, sid });
            $("g-sid").value = "";
            await cargarTorneos();
            // La clave abre también torneos que todavía no están: se ofrecen para agregarlos (un evento nuevo).
            const nuevos = torneosDeTexto((d.otros || []).join(", "));
            if (nuevos.length) ofrecerNuevos(nuevos, tnr, sid);
            estado.textContent = "✓ " + resumenPuesta(d) + (d.otros && d.otros.length ? " También abre otros torneos que todavía no están (" + d.otros.join(", ") + "): si son de un evento nuevo, agrégalos abajo." : "");
            estado.className = "cam-guardado text-sm mt-2";
            const faltan = torneos.filter((t) => !t.sid_en_boveda);
            if (faltan.length) estado.textContent += " Todavía sin clave: " + faltan.map((t) => t.nombre).join(", ") + ".";
        } catch (e) {
            // «Esa clave abre 1234 (Abierto), …, y ninguno está en tus eventos»: un evento nuevo. Se ofrece agregarlos.
            // Se reconoce por el principio y el «, y ninguno», no por el final: el final cambió cuando los eventos
            // tuvieron dueño («es del Centroamericano» → «está en tus eventos») y la oferta dejó de salir sin avisar.
            const nuevos = /^Esa clave abre .+, y ninguno /.test(e.message) ? torneosDeTexto(e.message.split(", y ninguno")[0]) : [];
            if (nuevos.length) {
                estado.textContent = "Esa clave abre " + nuevos.length + (nuevos.length === 1 ? " torneo que todavía no está" : " torneos que todavía no están") + " en la Mesa del árbitro: agrégalos abajo y se guarda la clave.";
                estado.className = "text-sm mt-2";
                ofrecerNuevos(nuevos, tnr, sid);
            } else mal(e.message);
        } finally {
            $("g-guardar").disabled = false;
        }
    }

    // ------------------------------------------------------------- un evento nuevo, sin tocar código
    // La clave de un grupo de chess-results dice qué torneos abre («1234 (Sub-12 Absoluto), 1235 (Abierto)»): los que no
    // están se agregan aquí a un evento, con su categoría, su rama, su ritmo y si es de menores (adivinados del nombre;
    // se corrigen antes de agregar). Lo guarda la base (centroamericano_torneos_agregar, con la licencia) y queda en la
    // auditoría. Un evento que terminó se archiva: deja de verse aquí y en Fair Play, pero lo medido queda de historia.
    // Ver «Un torneo nuevo sin tocar código» en docs/decisiones/juegos-y-torneos.md.
    function torneosDeTexto(t) {
        const out = [], vistos = new Set();
        for (const m of String(t || "").matchAll(/(\d{1,7}) \(([^()]{1,200})\)/g)) if (!vistos.has(m[1])) { vistos.add(m[1]); out.push({ tnr: m[1], nombre: m[2].trim() }); }
        return out;
    }
    // La base guarda un nombre de hasta 80 caracteres: centroamericano_torneos_agregar descarta en silencio los que pasan
    // (la cláusula «between 1 and 80»). chess-results trae a veces nombres más largos («…, en memoria Open 2026» son 81):
    // se corta en el último espacio que quepa, para que el torneo entre a la tabla.
    function nombreQueCabe(n) {
        const s = String(n || "").replace(/\s+/g, " ").trim();
        if (s.length <= 80) return s;
        const corte = s.slice(0, 80);
        const sp = corte.lastIndexOf(" ");
        return (sp > 40 ? corte.slice(0, sp) : corte).trim();
    }
    const adivinar = (nombre) => {
        const n = String(nombre || "");
        const sub = n.match(/sub[\s-]?(\d{1,2})\b/i) || n.match(/\bu-?(\d{1,2})\b/i);
        return {
            categoria: sub ? "Sub-" + Number(sub[1]) : /senior|s[eé]nior|veteran|\+50|\+65/i.test(n) ? "Senior" : "Abierto",
            rama: /femen|girls|damas|mujer|women|ladies/i.test(n) ? "Femenino" : /mixt/i.test(n) ? "Mixto" : "Absoluto",
            ritmo: /blitz|rel[aá]mpago/i.test(n) ? "blitz" : /r[aá]pid/i.test(n) ? "rapido" : "clasico",
            menores: !!sub || /juvenil|infantil|escolar|colegial|junior/i.test(n),
        };
    };
    const eventoActual = () => {
        const cuenta = new Map();
        torneos.filter((t) => !t.prueba).forEach((t) => cuenta.set(t.evento, (cuenta.get(t.evento) || 0) + 1));
        return [...cuenta].sort((a, b) => b[1] - a[1]).map((x) => x[0]).find(Boolean) || "";
    };
    function ofrecerNuevos(nuevos, codigo, sid) {
        const caja = $("g-nuevos");
        const filas = nuevos.map((t) => {
            const g = adivinar(t.nombre), id = "gn-" + t.tnr;
            const sel = (campo, opciones, valor) => el("select", { class: "cam-campo", "data-campo": campo, "aria-label": campo[0].toUpperCase() + campo.slice(1) + " de " + t.nombre },
                ...opciones.map(([v, txt]) => el("option", { value: v, texto: txt, selected: v === valor ? true : null })));
            return el("tr", { "data-tnr": t.tnr },
                el("td", {}, el("input", { type: "checkbox", id, checked: true, "data-campo": "agregar" }), " ", el("label", { for: id, texto: t.nombre + " (" + t.tnr + ")" })),
                el("td", {}, el("input", { type: "text", class: "cam-campo", maxlength: "40", value: g.categoria, "data-campo": "categoria", "aria-label": "Categoría de " + t.nombre })),
                el("td", {}, sel("rama", [["Absoluto", "Absoluto"], ["Femenino", "Femenino"], ["Mixto", "Mixto"]], g.rama)),
                el("td", {}, sel("ritmo", [["clasico", "Clásico"], ["rapido", "Rápido"], ["blitz", "Blitz"]], g.ritmo)),
                el("td", {}, el("input", { type: "checkbox", checked: g.menores ? true : null, "data-campo": "menores", "aria-label": t.nombre + " es de menores" })));
        });
        // Con evento fijo, el nombre ya viene escrito: los torneos que se agreguen quedan en ESE evento.
        const evento = el("input", { id: "gn-evento", type: "text", class: "cam-campo", maxlength: "80", value: eventoFijo, placeholder: "Por ejemplo: Nacional Juvenil 2027", autocomplete: "off" });
        const estado = el("p", { class: "text-sm mt-2", role: "status" });
        const boton = el("button", { type: "button", class: "cam-btn", "data-accion": "agregar-torneos", onclick: async () => {
            const nombreEvento = evento.value.trim();
            if (!nombreEvento) { estado.textContent = "✗ Ponle nombre al evento (así se juntan sus torneos y se archivan juntos)."; estado.className = "cam-fallo text-sm mt-2"; evento.focus(); return; }
            const lista = filas.filter((f) => f.querySelector("[data-campo='agregar']").checked).map((f) => {
                const t = nuevos.find((x) => x.tnr === f.dataset.tnr), v = (c) => f.querySelector("[data-campo='" + c + "']");
                return { tnr: t.tnr, nombre: nombreQueCabe(t.nombre), categoria: v("categoria").value.trim() || "Abierto", rama: v("rama").value, ritmo: v("ritmo").value, menores: v("menores").checked };
            });
            if (!lista.length) { estado.textContent = "✗ Marca al menos un torneo."; estado.className = "cam-fallo text-sm mt-2"; return; }
            boton.disabled = true;
            estado.textContent = "Agregando…"; estado.className = "text-sm mt-2";
            const { error } = await sb.rpc("centroamericano_torneos_agregar", { p_evento: nombreEvento, p_torneos: lista });
            if (error) { boton.disabled = false; estado.textContent = "✗ No se pudieron agregar: " + error.message; estado.className = "cam-fallo text-sm mt-2"; return; }
            caja.hidden = true;
            $("g-codigo").value = codigo;
            $("g-sid").value = sid;
            avisar("Listo: " + lista.length + (lista.length === 1 ? " torneo agregado" : " torneos agregados") + " a «" + nombreEvento + "». Ahora se guarda la clave.");
            eventoElegido = nombreEvento; // la ventana pasa al evento donde quedaron
            await recargarTodo();
            await guardarGrupo();
        } }, "Agregar al evento y guardar la clave");
        caja.replaceChildren(
            el("p", { class: "font-bold", texto: "Torneos nuevos que abre esta clave" }),
            el("p", { class: "text-sm", texto: "Revisa la categoría, la rama, el ritmo y si es de menores (salen del nombre): Fair Play compara a cada uno con los de su ritmo y le reconoce más a un menor que mejora rápido." }),
            el("div", { class: "mt-2" }, el("label", { for: "gn-evento", class: "block text-sm font-bold", texto: "Nombre del evento" }), evento,
                eventoActual() ? el("p", { class: "text-sm", texto: "Si son del mismo evento que los de ahora, escribe «" + eventoActual() + "»." }) : null),
            el("div", { class: "cam-tabla-scroll mt-2" }, el("table", { class: "cam-tabla" },
                el("thead", {}, el("tr", {}, ...["Torneo", "Categoría", "Rama", "Ritmo", "De menores"].map((h) => el("th", { scope: "col", texto: h })))),
                el("tbody", {}, ...filas))),
            el("div", { class: "cam-acciones" }, boton),
            estado);
        caja.hidden = false;
    }
    function pintarEventos() {
        const caja = $("eventos");
        if (!caja || ensayo) { if (caja) caja.replaceChildren(); return; }
        const porEvento = (lista) => { const m = new Map(); lista.forEach((t) => { const k = t.evento || "Sin evento"; m.set(k, (m.get(k) || 0) + 1); }); return [...m]; };
        const abiertos = porEvento(todosAbiertos.filter((t) => !t.prueba)), cerrados = porEvento(archivados);
        caja.replaceChildren(
            ...abiertos.map(([nombre, n]) => el("p", { class: "text-sm", "data-evento": nombre },
                el("strong", { texto: "Evento «" + nombre + "»" }), ": " + n + (n === 1 ? " torneo. " : " torneos. "),
                el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "archivar-evento", onclick: () => archivarEvento(nombre, true) }, "Archivar el evento (ya terminó)"))),
            cerrados.length ? el("details", { class: "cam-detalle mt-2" }, el("summary", { texto: "Eventos archivados (" + cerrados.length + ")" }),
                ...cerrados.map(([nombre, n]) => el("p", { class: "text-sm", "data-evento": nombre }, nombre + ": " + n + (n === 1 ? " torneo. " : " torneos. "),
                    el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "reabrir-evento", onclick: () => archivarEvento(nombre, false) }, "Volver a abrirlo")))) : null);
    }
    async function archivarEvento(nombre, archivar) {
        if (archivar) {
            const ok = await Avisos.confirmar("Sus torneos dejan de verse aquí, en las tablets de los árbitros nuevos y en Fair Play. Nada se borra: lo medido queda como historia de cada jugador para los eventos siguientes, y se puede volver a abrir.",
                { titulo: "Archivar «" + nombre + "»", aceptar: "Archivar el evento" });
            if (!ok) return;
        }
        const { data, error } = await sb.rpc("centroamericano_evento_archivar", { p_evento: nombre, p_archivar: archivar });
        if (error) { avisar("No se pudo: " + error.message, true); return; }
        avisar(archivar ? "«" + nombre + "» quedó archivado (" + data + " torneos)." : "«" + nombre + "» se volvió a abrir.");
        await cargarTorneos();
    }

    async function probar(t, estado) {
        estado.textContent = "Probando…";
        estado.className = "text-sm mt-1";
        try {
            const d = await invocar({ action: "probar", tnr: t.tnr });
            estado.textContent = "✓ Sirve. " + (d.mesas ? "Ronda " + d.ronda + ", " + d.mesas + " mesas." : "Ronda " + d.ronda + " sin mesas todavía.");
            estado.className = "cam-guardado text-sm mt-1";
        } catch (e) {
            estado.textContent = "✗ " + e.message;
            estado.className = "cam-fallo text-sm mt-1";
        }
    }

    async function guardarBloque() {
        // El código puede ser el de un GRUPO de torneos ligados: no tiene que ser uno de los 12.
        const { buenas, malas } = C.leerClaves($("claves-bloque").value);
        const ul = $("claves-bloque-resultado");
        ul.replaceChildren(...malas.map((m) => el("li", { class: "cam-fallo", texto: "Línea " + m.linea + ": " + m.motivo })));
        if (!buenas.length) { if (!malas.length) avisar("Pega al menos una línea con el código y la clave.", true); return; }
        $("claves-bloque-guardar").disabled = true;
        const guardadas = new Set();
        for (const b of buenas) {
            const li = el("li", { texto: "Código " + b.tnr + ": probando…" });
            ul.append(li);
            try {
                const d = await invocar({ action: "poner", tnr: b.tnr, sid: b.sid });
                li.textContent = "✓ Código " + b.tnr + ": " + resumenPuesta(d);
                li.className = "cam-guardado";
                guardadas.add(b.tnr);
            } catch (e) {
                li.textContent = "✗ Código " + b.tnr + ": " + e.message;
                li.className = "cam-fallo";
            }
        }
        // Una clave guardada no se queda escrita en la página: se quitan las líneas que ya
        // quedaron en la bóveda y solo sobran las que hay que corregir o repetir.
        $("claves-bloque").value = $("claves-bloque").value.split(/\r?\n/).filter((l) => !guardadas.has(l.trim().split(/[\s,;:]+/)[0])).join("\n");
        $("claves-bloque-guardar").disabled = false;
        await cargarTorneos();
    }

    // ------------------------------------------------------------- 3. árbitros y mesas

    async function cargarAsignaciones() {
        const { data, error } = await sb.from("centroamericano_asignaciones").select("*").range(0, 499);
        if (error) { avisar("No se pudieron leer los enlaces: " + error.message, true); return; }
        asignaciones = (data || []).filter((a) => dentro(a.tnr));
        ponerPestanasDeLaRonda();
        pintarAsignaciones();
        pintarDestinos();
        firmaRonda = "";
        pintarRonda();
        pintarEstadoGeneral();
    }

    function textoEstado(a) {
        const e = C.estadoAsignacion(a, new Date());
        if (e === "apagado") return "Apagado";
        if (e === "vencido") return "Venció";
        if (a.concluyo_en) return "Concluyó sus labores el " + window.HoraCR.fechaHora(a.concluyo_en) + (a.concluyo_ronda != null ? " (ronda " + a.concluyo_ronda + "; se reabren solas al empezar la siguiente)" : " (solo se reabren a mano)");
        return "Activo hasta el " + window.HoraCR.fechaHora(a.vence);
    }

    async function copiar(texto, que = "enlace") {
        try { await navigator.clipboard.writeText(texto); avisar((que === "código" ? "Código" : "Enlace") + " copiado."); }
        catch (e) { await Avisos.pedir("Copia el " + que + ":", { titulo: (que === "código" ? "Código" : "Enlace") + " del árbitro", valor: texto, aceptar: "Listo", soloLectura: true }); }
    }

    // El QR siempre lleva la marca de Ajedrez Integral al centro.
    const qrDe = (a, enlace) => (window.QrSvg ? window.QrSvg.dibujar(enlace, "QR del enlace de " + a.arbitro, { marca: true }) : null);

    function verQr(a) {
        const enlace = C.enlaceArbitro(location.origin, a.token);
        const torneo = nombreTorneo(a.tnr);
        const wa = "https://wa.me/?text=" + encodeURIComponent(C.textoWhatsapp(a, torneo, enlace, caraNeutra() ? (torneos.find((x) => x.tnr === a.tnr) || {}).evento : undefined));
        const qr = qrDe(a, enlace);
        ventanita("Enlace de " + a.arbitro,
            el("p", { class: "font-bold", texto: torneo + " · mesas " + a.mesa_desde + " a " + a.mesa_hasta }),
            qr ? el("div", { class: "cam-qr cam-qr-grande" }, qr) : null,
            el("p", { class: "text-sm", texto: textoEstado(a) }),
            // Sin cámara ni WhatsApp: el código corto que se escribe a mano en ajedrez-integral.com/m.
            C.codigoLindo(a.codigo) ? el("div", { class: "cam-codigo-bloque", "data-codigo-bloque": a.id },
                el("p", { class: "text-sm font-bold", texto: "¿Sin cámara ni WhatsApp? Entra a " + C.PUERTA_CORTA + " y escribe:" }),
                el("p", { class: "cam-codigo-chip", "data-codigo": a.codigo, "aria-label": "Código: " + C.codigoLindo(a.codigo).split("").join(" "), texto: C.codigoLindo(a.codigo) })) : null,
            el("div", { class: "cam-acciones" },
                el("button", { type: "button", class: "cam-btn cam-btn-chico", "data-accion": "copiar", onclick: () => copiar(enlace) }, "Copiar el enlace"),
                C.codigoLindo(a.codigo) ? el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "copiar-codigo", onclick: () => copiar(C.codigoLindo(a.codigo), "código") }, "Copiar el código") : null,
                el("a", { class: "cam-btn cam-btn-claro cam-btn-chico", href: wa, target: "_blank", rel: "noopener", "data-accion": "whatsapp" }, "Mandar por WhatsApp"),
                el("a", { class: "cam-btn cam-btn-claro cam-btn-chico", href: enlace, target: "_blank", rel: "noopener", "data-accion": "abrir" }, "Abrir")));
    }

    function filaAsignacion(a) {
        const est = C.estadoAsignacion(a, new Date());
        const linea = C.enLinea(a, new Date());
        const bat = linea ? C.bateriaTablet(a, new Date()) : null;
        const boton = (accion, texto, fn, extra) => el("button", { type: "button", class: "cam-btn cam-btn-chico " + (extra || "cam-btn-claro"), "data-accion": accion, onclick: fn }, texto);
        return el("tr", { class: "cam-asignacion", "data-estado": est, "data-id": a.id, "data-nombrado": a.nombrado === false ? "no" : "si" },
            el("td", {}, el("strong", { texto: a.arbitro }),
                C.codigoLindo(a.codigo) ? el("span", { class: "cam-codigo-chip cam-chip-al-lado", "data-codigo": a.codigo, "aria-label": "Código para escribir a mano: " + C.codigoLindo(a.codigo).split("").join(" "), title: "Se escribe en " + C.PUERTA_CORTA, texto: C.codigoLindo(a.codigo) }) : null,
                a.nombrado === false ? el("span", { class: "cam-chip cam-chip-al-lado", "data-clave": "neutro", texto: "Por definir" }) : null,
                a.concentracion ? el("span", { class: "cam-chip cam-chip-al-lado", "data-clave": "si", "data-concentracion": "si", texto: "🔒 Concentración" }) : null,
                a.todas_las_mesas === false ? el("span", { class: "cam-chip cam-chip-al-lado", "data-clave": "no", "data-sin-todas": "si", texto: "Sin «¿Dónde juega?»" }) : null,
                otrosEnlaces(a).length ? el("span", { class: "cam-tambien", texto: "También en: " + otrosEnlaces(a).map((x) => nombreTorneo(x.tnr) + " (mesas " + x.mesa_desde + " a " + x.mesa_hasta + ")").join("; ") }) : null),
            el("td", { texto: a.mesa_desde + " a " + a.mesa_hasta }),
            el("td", { texto: textoEstado(a) }),
            el("td", { class: "cam-conectado", "data-en-linea": linea ? "si" : "no" }, linea ? "● Conectado ahora" : a.ultimo_uso ? "Visto: " + window.HoraCR.fechaHora(a.ultimo_uso) : "Todavía no ha abierto el enlace",
                bat ? el("span", { class: "cam-bateria" + (bat.baja ? " cam-fallo" : ""), "data-bateria": bat.baja ? "baja" : bat.cargando ? "cargando" : "sin-cargador", texto: bat.texto }) : null,
                el("span", { class: "cam-fallo cam-pedidos-abiertos", "data-pedidos": a.id, hidden: true }),
                el("span", { class: "cam-salidas cam-fallo", "data-salidas": a.id, "data-fuera": "no", hidden: true })),
            el("td", {}, el("div", { class: "cam-acciones cam-acciones-sin-margen" },
                boton("qr", "QR y enlace", () => verQr(a), ""),
                boton("nombre", a.nombrado === false ? "Ponerle nombre" : "Nombre", () => cambiarNombre(a)),
                boton("mesas", "Mesas", () => cambiarMesas(a)),
                est === "activo" ? boton("avisarle", "Avisarle", () => escribirA(a.id)) : null,
                est === "activo" ? boton("otro-torneo", "Otro torneo", () => abrirOtroTorneo(a)) : null,
                est === "activo" ? boton("todas-mesas", a.todas_las_mesas === false ? "Habilitar «¿Dónde juega?»" : "Quitar «¿Dónde juega?»", () => ponerTodasLasMesas(a, a.todas_las_mesas === false)) : null,
                est === "activo" ? boton("concentracion", a.concentracion ? "Quitar concentración" : "Concentración", () => ponerConcentracion(a, !a.concentracion)) : null,
                a.concluyo_en ? boton("reabrir-labores", "Reabrir sus labores", () => reabrirLabores(a)) : null,
                boton(a.revocada ? "reactivar" : "apagar", a.revocada ? "Volver a encender" : "Apagar", () => cambiar(a, !a.revocada), a.revocada ? "cam-btn-claro" : "cam-btn-rojo"),
                // La «✕»: para cuando se metió a alguien que no correspondía. Lo borra por completo del torneo.
                el("button", { type: "button", class: "cam-btn cam-btn-chico cam-btn-rojo", "data-accion": "quitar", "aria-label": "Quitar a " + a.arbitro + " de este torneo por completo", title: "Quitar por completo (si se metió por error)", onclick: () => quitarEnlace(a) }, "✕ Quitar"))));
    }

    // «Modo concentración»: se enciende o apaga por enlace, o en todos de una vez. La tablet lo lee en segundos.
    async function ponerConcentracion(a, si) {
        const { error } = await sb.from("centroamericano_asignaciones").update({ concentracion: si }).eq("id", a.id);
        if (error) { avisar("No se pudo cambiar: " + error.message, true); return; }
        avisar(si ? "Concentración encendida para " + a.arbitro + ": en unos segundos su tablet pide la pantalla completa." : "Concentración apagada para " + a.arbitro + ".");
        await cargarAsignaciones();
    }

    // «¿Dónde juega?» (el pizote): se habilita o deshabilita por enlace, o en todos. El servidor lo hace cumplir (403); la tablet esconde el botón.
    async function ponerTodasLasMesas(a, si) {
        const { error } = await sb.from("centroamericano_asignaciones").update({ todas_las_mesas: si }).eq("id", a.id);
        if (error) { avisar("No se pudo cambiar: " + error.message, true); return; }
        avisar(si ? "«¿Dónde juega?» habilitado para " + a.arbitro + "." : "«¿Dónde juega?» deshabilitado para " + a.arbitro + ".");
        await cargarAsignaciones();
    }

    async function todasLasMesasEnTodas(si) {
        const ids = asignaciones.filter((a) => !a.revocada && (si ? a.todas_las_mesas === false : a.todas_las_mesas !== false)).map((a) => a.id);
        if (!ids.length) { avisar(si ? "«¿Dónde juega?» ya está habilitado en todas las tablets." : "«¿Dónde juega?» ya está deshabilitado en todas las tablets."); return; }
        const sigue = await Avisos.confirmar(si ? "Se habilita «¿Dónde juega?» en " + ids.length + (ids.length === 1 ? " tablet." : " tablets.") : "Se deshabilita «¿Dónde juega?» en " + ids.length + (ids.length === 1 ? " tablet" : " tablets") + ": el árbitro ya no podrá ver los emparejamientos de las demás categorías.", { titulo: si ? "Habilitar «¿Dónde juega?»" : "Deshabilitar «¿Dónde juega?»", aceptar: si ? "Sí, habilitarlo" : "Sí, deshabilitarlo" });
        if (!sigue) return;
        const { error } = await sb.from("centroamericano_asignaciones").update({ todas_las_mesas: si }).in("id", ids);
        if (error) { avisar("No se pudo cambiar: " + error.message, true); return; }
        avisar(si ? "«¿Dónde juega?» habilitado en " + ids.length + " tablets." : "«¿Dónde juega?» deshabilitado en " + ids.length + " tablets.");
        await cargarAsignaciones();
    }

    async function concentracionTodas(si) {
        const vigentes = asignaciones.filter((a) => !a.revocada && !a.concluyo_en && new Date(a.vence).getTime() > Date.now());
        const ids = (si ? vigentes : asignaciones.filter((a) => a.concentracion)).map((a) => a.id);
        if (!ids.length) { avisar(si ? "No hay enlaces activos." : "Ninguna tablet tiene la concentración encendida."); return; }
        const sigue = await Avisos.confirmar(si
            ? "En " + ids.length + (ids.length === 1 ? " tablet" : " tablets") + " se pide la pantalla completa y, si el árbitro se sale, se le tapa la pantalla hasta que vuelva. En medio de una ronda se les atraviesa un aviso. ¿Encenderlo?"
            : "Se apaga la concentración en " + ids.length + (ids.length === 1 ? " tablet" : " tablets") + ".", { titulo: si ? "Encender la concentración" : "Apagar la concentración", aceptar: si ? "Sí, encenderla" : "Sí, apagarla" });
        if (!sigue) return;
        const { error } = await sb.from("centroamericano_asignaciones").update({ concentracion: si }).in("id", ids);
        if (error) { avisar("No se pudo cambiar: " + error.message, true); return; }
        avisar(si ? "Concentración encendida en " + ids.length + " tablets." : "Concentración apagada en " + ids.length + " tablets.");
        await cargarAsignaciones();
    }

    // Lo que se salió de la pantalla cada árbitro (se pone al día sin repintar la tabla).
    const duracion = (seg) => seg < 60 ? seg + " s" : Math.floor(seg / 60) + " min" + (seg % 60 ? " " + (seg % 60) + " s" : "");
    function marcarSalidas() {
        const ahora = Date.now();
        document.querySelectorAll("[data-salidas]").forEach((s) => {
            const propias = salidas.filter((x) => x.asignacion_id === s.dataset.salidas);
            const fuera = propias.find((x) => !x.volvio && ahora - new Date(x.salio).getTime() < 6 * 3600000);
            const total = propias.reduce((t, x) => t + (x.segundos || 0), 0);
            s.hidden = propias.length === 0;
            s.dataset.fuera = fuera ? "si" : "no";
            s.textContent = fuera
                ? "🔓 Fuera de la pantalla ahora (desde hace " + duracion(Math.max(0, Math.round((ahora - new Date(fuera.salio).getTime()) / 1000))) + ")"
                : propias.length ? "Se salió " + propias.length + (propias.length === 1 ? " vez" : " veces") + " (" + duracion(total) + " en total)" : "";
        });
    }

    const textoPedidos = (n) => "🆘 " + n + (n === 1 ? " aviso abierto" : " avisos abiertos");
    // Lo abierto de cada árbitro se pone al día en su fila, sin repintarla.
    function marcarPedidos() {
        const abiertos = abiertosDeArbitros();
        document.querySelectorAll("[data-pedidos]").forEach((p) => {
            const n = abiertos.filter((f) => f.asignacion_id === p.dataset.pedidos).length;
            p.hidden = n === 0;
            p.textContent = n ? textoPedidos(n) : "";
        });
    }

    function pintarAsignaciones() {
        $("sin-asignaciones").hidden = asignaciones.length > 0;
        const ahora = new Date();
        const firma = JSON.stringify([torneos.map((t) => [t.nombre, t.ritmo]), asignaciones.map((a) => [a.id, a.arbitro, a.nombrado, a.persona, a.mesa_desde, a.mesa_hasta, a.revocada, a.vence, a.concluyo_en, a.concentracion, a.todas_las_mesas, C.enLinea(a, ahora), C.enLinea(a, ahora) ? null : a.ultimo_uso, C.enLinea(a, ahora) && C.bateriaTablet(a, ahora) ? C.bateriaTablet(a, ahora).texto : null])]);
        if (firma === firmaAsignaciones) return;
        firmaAsignaciones = firma;
        const grupos = new Map();
        for (const t of torneos) grupos.set(t.tnr, []);
        for (const a of asignaciones) { if (!grupos.has(a.tnr)) grupos.set(a.tnr, []); grupos.get(a.tnr).push(a); }
        const filas = [];
        // Separados por modo: Clásico, Rápido y Blitz, cada uno con lo que cambia en la tablet de sus árbitros.
        for (const r of C.RITMOS) {
            const deEste = [...grupos].filter(([tnr]) => C.ritmoDe(torneos.find((t) => t.tnr === tnr)) === r.id);
            const hayTorneos = torneos.some((t) => C.ritmoDe(t) === r.id);
            const enlaces = deEste.reduce((n, [, l]) => n + l.length, 0);
            // Los enlaces nunca se esconden: si los torneos no llegaron (la lectura falló o tardó), igual salen, bajo Clásico, con el número del torneo.
            if (!hayTorneos && !enlaces && r.id !== "blitz") continue;
            filas.push(el("tr", { class: "cam-grupo-ritmo", "data-ritmo": r.id }, el("th", { colspan: "5", scope: "colgroup" },
                el("span", { class: "cam-ritmo-nombre", texto: r.nombre }), el("span", { class: "cam-ritmo-cuenta", texto: " · " + (enlaces ? enlaces + (enlaces === 1 ? " enlace" : " enlaces") : hayTorneos ? "sin enlaces todavía" : "todavía no hay torneos de Blitz cargados") }),
                el("span", { class: "cam-ritmo-config", texto: r.config }))));
            for (const [tnr, lista] of deEste) {
                if (!lista.length) continue;
                lista.sort((x, y) => x.mesa_desde - y.mesa_desde || x.mesa_hasta - y.mesa_hasta || String(x.creada).localeCompare(String(y.creada)));
                filas.push(el("tr", { class: "cam-grupo-torneo", "data-tnr": tnr }, el("th", { colspan: "5", scope: "colgroup", texto: nombreTorneo(tnr) + " — " + lista.length + (lista.length === 1 ? " enlace" : " enlaces") })));
                filas.push(...lista.map(filaAsignacion));
            }
        }
        $("asignaciones").replaceChildren(...filas);
        marcarPedidos();
        marcarSalidas();
    }

    // «Otro torneo» de un árbitro que ya tiene enlace: abre el formulario ya con él elegido.
    function abrirOtroTorneo(a) {
        $("nuevo").open = true;
        $("a-persona").value = a.persona ? "p:" + a.persona : "a:" + a.id;
        $("a-torneo").focus();
        $("nuevo").scrollIntoView({ block: "center" });
    }

    // Un árbitro tocó «Ya terminé mis labores» (por error, o hay que corregir una ronda): se le vuelve a dejar anotar y guardar.
    async function reabrirLabores(a) {
        const sigue = await Avisos.confirmar(a.arbitro + " concluyó sus labores el " + window.HoraCR.fechaHora(a.concluyo_en) + " y ya no puede anotar ni guardar. Si las reabres, vuelve a poder (también en sus otros torneos, si los tiene juntos).", { titulo: "Reabrir sus labores", aceptar: "Sí, reabrirlas" });
        if (!sigue) return;
        const { error } = await sb.rpc("centroamericano_reabrir_labores", { p_id: a.id });
        if (error) { avisar("No se pudieron reabrir: " + error.message, true); return; }
        avisar("Labores de " + a.arbitro + " reabiertas.");
        await cargarAsignaciones();
    }

    async function cambiar(a, apagar) {
        if (apagar) {
            const sigue = await Avisos.confirmar("El enlace de " + a.arbitro + " deja de funcionar al instante. Lo puedes volver a encender.", { titulo: "Apagar un enlace", aceptar: "Sí, apagarlo", peligro: true });
            if (!sigue) return;
        }
        const { error } = await sb.from("centroamericano_asignaciones").update({ revocada: apagar }).eq("id", a.id);
        if (error) { avisar("No se pudo cambiar: " + error.message, true); return; }
        await cargarAsignaciones();
    }

    // Quitar a un árbitro del torneo POR COMPLETO (se metió por error): su enlace se borra y desaparece de la lista. Lo que ya
    // anotó no se pierde: queda en el registro con su nombre. Primero se cuenta lo que ya anotó, para avisar antes de borrar.
    async function quitarEnlace(a) {
        const { data: previo, error: e0 } = await sb.rpc("centroamericano_quitar_enlace", { p_id: a.id, p_borrar: false });
        if (e0) { avisar("No se pudo revisar el enlace: " + e0.message, true); return; }
        const hay = (previo.anotaciones || 0) + (previo.tiempos || 0) + (previo.presencia || 0) + (previo.planillas || 0);
        const sigue = await Avisos.confirmar(
            "Vas a quitar a " + a.arbitro + " (mesas " + a.mesa_desde + " a " + a.mesa_hasta + ", " + nombreTorneo(a.tnr) + ") por completo: su enlace se borra y ya no aparece aquí. "
            + (hay ? "Ya anotó " + (previo.anotaciones || 0) + " cosas en el registro, " + (previo.tiempos || 0) + " controles de tiempos, " + (previo.presencia || 0) + " marcas de presencia y " + (previo.planillas || 0) + " fotos de planillas: eso se queda guardado con su nombre, pero se pierde su avance y sus avisos. "
                   : "Todavía no anotó nada. ")
            + "No se puede deshacer. Si solo quieres que no pueda entrar, mejor «Apagar».",
            { titulo: "Quitar a un árbitro del torneo", aceptar: "Sí, quitarlo", peligro: true });
        if (!sigue) return;
        const { error } = await sb.rpc("centroamericano_quitar_enlace", { p_id: a.id, p_borrar: true });
        if (error) { avisar("No se pudo quitar: " + error.message, true); return; }
        await cargarAsignaciones();
        avisar("Quitaste a " + a.arbitro + " del torneo.");
    }

    async function cambiarNombre(a) {
        const v = await Avisos.pedir("Nombre y apellido del árbitro:", { titulo: "Nombre del árbitro", valor: a.nombrado === false ? "" : a.arbitro, aceptar: "Guardar el nombre" });
        if (v == null) return;
        const nombre = String(v).trim().slice(0, 80);
        if (!nombre) { avisar("El nombre no puede quedar vacío.", true); return; }
        const q = sb.from("centroamericano_asignaciones").update({ arbitro: nombre, nombrado: true });
        const { error } = await (a.persona ? q.eq("persona", a.persona) : q.eq("id", a.id));
        if (error) { avisar("No se pudo cambiar el nombre: " + error.message, true); return; }
        await cargarAsignaciones();
    }

    function traslapan(tnr, desde, hasta, salvoId) {
        return asignaciones.filter((x) => x.tnr === tnr && x.id !== salvoId && activa(x) && x.mesa_desde <= hasta && x.mesa_hasta >= desde);
    }

    async function cambiarMesas(a) {
        const v = await Avisos.pedir("Mesas de " + a.arbitro + ", de una a otra (por ejemplo 1-15):", { titulo: "Cambiar las mesas", valor: a.mesa_desde + "-" + a.mesa_hasta, aceptar: "Guardar las mesas" });
        if (v == null) return;
        const r = C.leerRango(v);
        if (!r) { avisar("No entendí las mesas. Escríbelas así: 1-15 (o una sola, como 7).", true); return; }
        const otros = traslapan(a.tnr, r.desde, r.hasta, a.id);
        if (otros.length) {
            const sigue = await Avisos.confirmar("Esas mesas ya las tiene " + otros.map((x) => x.arbitro + " (" + x.mesa_desde + " a " + x.mesa_hasta + ")").join(", ") + ". ¿Cambiarlas igual?", { titulo: "Revisa esto", aceptar: "Sí, cambiarlas" });
            if (!sigue) return;
        }
        const { error } = await sb.from("centroamericano_asignaciones").update({ mesa_desde: r.desde, mesa_hasta: r.hasta }).eq("id", a.id);
        if (error) { avisar("No se pudieron cambiar las mesas: " + error.message, true); return; }
        avisar("Mesas de " + a.arbitro + ": " + r.desde + " a " + r.hasta + ".");
        await cargarAsignaciones();
    }

    function entero(id) { const v = parseInt($(id).value, 10); return Number.isFinite(v) ? v : null; }

    async function crear(ev) {
        ev.preventDefault();
        const escrito = $("a-arbitro").value.trim();
        const tnr = $("a-torneo").value;
        const desde = entero("a-desde"), hasta = entero("a-hasta");
        if (!tnr) { avisar("Elige el torneo.", true); return; }
        if (!desde || !hasta || desde < 1 || hasta < desde) { avisar("Las mesas van de una mesa a otra igual o mayor (por ejemplo 1 a 15).", true); return; }
        const t = torneos.find((x) => x.tnr === tnr);
        const traslapa = traslapan(tnr, desde, hasta);
        const avisos2 = [];
        if (t && !listo(t)) avisos2.push("«" + t.nombre + "» " + faltaQue(t) + ": el enlace no va a funcionar hasta que lo arregles.");
        if (traslapa.length) avisos2.push("Esas mesas ya las tiene " + traslapa.map((a) => a.arbitro + " (" + a.mesa_desde + " a " + a.mesa_hasta + ")").join(", ") + ".");
        if (avisos2.length) {
            const sigue = await Avisos.confirmar(avisos2.join(" ") + " ¿Crear el enlace igual?", { titulo: "Revisa esto", aceptar: "Sí, crearlo" });
            if (!sigue) return;
        }
        // «Otro torneo del mismo árbitro»: comparte persona (y nombre) con el que ya está.
        const elegida = $("a-persona").value;
        const base = !elegida ? null : elegida.startsWith("p:") ? asignaciones.find((x) => x.persona === elegida.slice(2)) : asignaciones.find((x) => x.id === elegida.slice(2));
        const persona = base ? (base.persona || crypto.randomUUID()) : null;
        const nombrado = base ? base.nombrado !== false : !!escrito;
        const arbitro = base ? base.arbitro : nombrado ? escrito : C.nombrePorDefinir(asignaciones.filter((a) => a.tnr === tnr));
        let vence;
        try { vence = C.vencimiento($("a-vence").value, new Date(), window.HoraCR.hoy(), $("a-vence-fecha").value); }
        catch (e) { avisar(e.message, true); $("a-vence-fecha").focus(); return; }
        $("a-crear").disabled = true;
        if (base && !base.persona) {
            const { error: e1 } = await sb.from("centroamericano_asignaciones").update({ persona }).eq("id", base.id);
            if (e1) { $("a-crear").disabled = false; avisar("No se pudo juntar con el otro torneo: " + e1.message, true); return; }
        }
        const { error } = await sb.from("centroamericano_asignaciones").insert(Object.assign({ tnr, arbitro, nombrado, mesa_desde: desde, mesa_hasta: hasta, vence: vence.toISOString() }, persona ? { persona } : {}));
        $("a-crear").disabled = false;
        if (error) { avisar("No se pudo crear el enlace: " + error.message, true); return; }
        $("a-arbitro").value = "";
        $("a-desde").value = "";
        $("a-hasta").value = "";
        $("a-persona").value = "";
        avisar("Enlace creado para " + arbitro + (persona ? " (en otro torneo, junto con los demás de ese árbitro)." : nombrado ? "." : " (por definir)."));
        await cargarAsignaciones();
    }

    // «Soy el único árbitro»: quien dirige solo usa la MISMA tablet que los adjuntos (desde el 19/11/2026 hay una sola Mesa
    // del árbitro; la mesa aparte de «Dirijo solo» se retiró). Se crea un enlace a su nombre con todas las mesas del torneo
    // (de la 1, o de la primera de un torneo de Pareo con mesaInicial, a la 9999) y se abre su tablet. Ver «Una sola Mesa del
    // árbitro» en docs/decisiones/juegos-y-torneos.md.
    async function soyElUnico() {
        if (!torneos.length) { avisar("Primero agrega tu torneo en «Torneos» (Pareo Integral o chess-results).", true); return; }
        let nombre = "";
        try { const { data } = await sb.auth.getUser(); nombre = String((data && data.user && data.user.user_metadata && data.user.user_metadata.full_name) || "").trim().slice(0, 80); } catch (e) { /* sin nombre */ }
        const hoy = window.HoraCR.hoy();
        let previo = { tnr: torneos[0].tnr, arbitro: nombre, vence: hoy }, error = "";
        for (;;) {
            const r = await Avisos.formulario({
                titulo: "Soy el único árbitro",
                texto: (error ? error + "\n\n" : "") + "Se crea un enlace a tu nombre con todas las mesas del torneo y se abre tu tablet: la misma que usan los árbitros adjuntos, con los resultados, las ilegales, el reloj y la bitácora.",
                campos: [
                    { nombre: "tnr", etiqueta: "Torneo", tipo: "select", valor: previo.tnr, opciones: torneos.map((t) => [t.tnr, t.nombre]) },
                    { nombre: "arbitro", etiqueta: "Tu nombre (sale en la bitácora)", valor: previo.arbitro, max: 80 },
                    { nombre: "vence", etiqueta: "Último día del torneo (AAAA-MM-DD)", valor: previo.vence, inputmode: "numeric", ayuda: "El enlace sirve hasta ese día a las 11:59 p. m." },
                ],
                aceptar: "Crear y abrir mi tablet",
            });
            if (r === null) return;
            previo = r;
            const arbitro = String(r.arbitro || "").trim();
            if (!arbitro) { error = "Escribe tu nombre: sale en la bitácora y en lo que anotas."; continue; }
            let vence;
            try { vence = C.vencimiento("fecha", new Date(), hoy, String(r.vence || "").trim()); } catch (e) { error = e.message; continue; }
            const desde = primeraMesa.get(r.tnr) || 1;
            const { data, error: e1 } = await sb.from("centroamericano_asignaciones")
                .insert({ tnr: r.tnr, arbitro, nombrado: true, mesa_desde: desde, mesa_hasta: 9999, vence: vence.toISOString() })
                .select("token").single();
            if (e1 || !data || !data.token) { avisar("No se pudo crear tu enlace: " + ((e1 && e1.message) || "sin respuesta"), true); return; }
            await cargarAsignaciones();
            const enlace = C.enlaceArbitro(location.origin, data.token);
            const abrir = await Avisos.confirmar("Tu enlace quedó en la lista de árbitros, con su QR, por si quieres abrirlo en otra tablet.", { titulo: "Listo, " + arbitro, aceptar: "Abrir mi tablet", cancelar: "Ahora no" });
            if (abrir) window.open(enlace, "_blank", "noopener");
            return;
        }
    }

    // El reparto entre árbitros por definir.
    // La primera mesa física de cada torneo de Pareo (su mesaInicial), leída con «Leer las mesas»: el reparto empieza ahí.
    const primeraMesa = new Map();
    function vistaReparto() {
        const tnr = $("rp-torneo").value;
        const corrida = (primeraMesa.get(tnr) || 1) - 1;
        const rangos = C.repartirMesas(entero("rp-mesas") || 0, entero("rp-arbitros") || 0).map((r) => Object.assign({}, r, { desde: r.desde + corrida, hasta: r.hasta + corrida }));
        const sig = parseInt(C.nombrePorDefinir(asignaciones.filter((a) => a.tnr === tnr)).replace(/\D+/g, ""), 10);
        $("rp-vista").textContent = rangos.length ? rangos.map((r, i) => "Árbitro " + (sig + i) + ": mesas " + r.desde + " a " + r.hasta).join(" · ") : "";
        $("rp-crear").disabled = rangos.length === 0;
        return rangos;
    }

    async function leerMesas() {
        const tnr = $("rp-torneo").value;
        const estado = $("rp-estado");
        const t = torneos.find((x) => x.tnr === tnr);
        $("rp-leer").disabled = true;
        if (t && t.fuente === "pareo") {
            estado.textContent = "Leyendo el torneo de Pareo Integral…";
            try {
                if (!t.pareo_id) throw new Error("Ese torneo ya no está publicado en Pareo Integral: vuelve a vincularlo.");
                const { data: pub, error: e1 } = await sb.from("pareo_publicados").select("datos").eq("id", t.pareo_id).maybeSingle();
                if (e1 || !pub) throw new Error("No se pudo leer el torneo publicado.");
                const d = pub.datos || {};
                const rondas = Array.isArray(d.rondas) ? d.rondas : [];
                const ultima = rondas[rondas.length - 1];
                const inicial = Number(d.mesaInicial) > 1 ? Math.floor(Number(d.mesaInicial)) : 1;
                primeraMesa.set(tnr, inicial);
                const n = ultima && Array.isArray(ultima.mesas) && ultima.mesas.length ? ultima.mesas.length : Math.max(1, Math.ceil((Array.isArray(d.jugadores) ? d.jugadores.length : 0) / 2));
                $("rp-mesas").value = String(n);
                estado.textContent = (ultima ? "La ronda " + rondas.length + " tiene " + n + " mesas" : "Todavía sin ronda: con " + (d.jugadores || []).length + " jugadores serán " + n + " mesas") +
                    (inicial > 1 ? ", de la " + inicial + " a la " + (inicial + n - 1) + "." : ".");
                vistaReparto();
            } catch (e) {
                estado.textContent = "✗ " + e.message;
            } finally {
                $("rp-leer").disabled = false;
            }
            return;
        }
        estado.textContent = "Leyendo chess-results…";
        try {
            const d = await invocar({ action: "probar", tnr });
            if (d.mesas) { $("rp-mesas").value = String(d.mesas); estado.textContent = "La ronda " + d.ronda + " tiene " + d.mesas + " mesas."; }
            else estado.textContent = "La ronda " + d.ronda + " todavía no tiene mesas: escribe cuántas habrá.";
            vistaReparto();
        } catch (e) {
            estado.textContent = "✗ " + e.message;
        } finally {
            $("rp-leer").disabled = false;
        }
    }

    async function repartir() {
        const rangos = vistaReparto();
        const tnr = $("rp-torneo").value;
        if (!rangos.length) { avisar("Escribe cuántas mesas y cuántos árbitros.", true); return; }
        const t = torneos.find((x) => x.tnr === tnr);
        const previos = asignaciones.filter((a) => a.tnr === tnr && activa(a));
        const avisos2 = [];
        if (t && !listo(t)) avisos2.push("«" + t.nombre + "» " + faltaQue(t) + ": los enlaces no van a funcionar hasta que lo arregles.");
        if (previos.length) avisos2.push("Este torneo ya tiene " + previos.length + (previos.length === 1 ? " enlace activo" : " enlaces activos") + "; los nuevos se suman a ellos.");
        const sigue = await Avisos.confirmar(avisos2.concat(["Se crean " + rangos.length + " enlaces. ¿Seguir?"]).join(" "), { titulo: "Crear los enlaces", aceptar: "Sí, crearlos" });
        if (!sigue) return;
        let vence;
        try { vence = C.vencimiento($("a-vence").value, new Date(), window.HoraCR.hoy(), $("a-vence-fecha").value).toISOString(); }
        catch (e) { avisar(e.message, true); return; }
        const n = parseInt(C.nombrePorDefinir(asignaciones.filter((a) => a.tnr === tnr)).replace(/\D+/g, ""), 10);
        $("rp-crear").disabled = true;
        const { error } = await sb.from("centroamericano_asignaciones").insert(rangos.map((r, i) => ({ tnr, arbitro: "Árbitro " + (n + i), nombrado: false, mesa_desde: r.desde, mesa_hasta: r.hasta, vence })));
        if (error) { $("rp-crear").disabled = false; avisar("No se pudieron crear los enlaces: " + error.message, true); return; }
        avisar("Se crearon " + rangos.length + " enlaces por definir.");
        $("rp-mesas").value = "";
        $("rp-arbitros").value = "";
        $("rp-vista").textContent = "";
        await cargarAsignaciones();
    }

    // La hoja de QR para imprimir: una tarjeta por árbitro, cada QR con la marca de la academia.
    function imprimirQr() {
        const act = asignaciones.filter(activa).sort((a, b) => (torneos.findIndex((t) => t.tnr === a.tnr) - torneos.findIndex((t) => t.tnr === b.tnr)) || a.mesa_desde - b.mesa_desde);
        if (!act.length) { avisar("No hay enlaces activos para imprimir.", true); return; }
        $("hoja-qr").replaceChildren(...act.map((a) => {
            const qr = qrDe(a, C.enlaceArbitro(location.origin, a.token));
            return el("article", { class: "cam-hoja-tarjeta" },
                el("h3", { texto: a.arbitro }),
                el("p", { texto: nombreTorneo(a.tnr) + " · mesas " + a.mesa_desde + " a " + a.mesa_hasta }),
                qr ? el("div", { class: "cam-qr cam-qr-grande" }, qr) : null,
                el("p", { class: "cam-hoja-pie" }, el("img", { src: "img/app/icon-192.png", width: "20", height: "20", alt: "" }), " Ajedrez Integral · Centroamericano 2026"),
                el("p", { class: "cam-hoja-nota", texto: "Escanea con la cámara del celular o la tablet. Vence el " + window.HoraCR.fechaHora(a.vence) + "." }),
                // Sin cámara ni WhatsApp: el código corto, escrito en la misma tarjeta.
                C.codigoLindo(a.codigo) ? el("p", { class: "cam-hoja-nota", "data-codigo-tarjeta": a.codigo }, "¿Sin cámara? Entra a " + C.PUERTA_CORTA + " y escribe ", el("strong", { class: "cam-codigo-chip", texto: C.codigoLindo(a.codigo) })) : null);
        }));
        document.body.classList.add("cam-imprime-qr");
        window.addEventListener("afterprint", () => document.body.classList.remove("cam-imprime-qr"), { once: true });
        window.print();
    }

    // ------------------------------------------------------------- control de tiempos

    async function cargarTiempos() {
        const { data, error } = await sb.from("centroamericano_tiempos").select("*").order("ocurrio", { ascending: false }).range(0, 999);
        if (error) { avisar("No se pudieron leer las lecturas: " + error.message, true); return; }
        tiempos = (data || []).filter((x) => dentro(x.tnr));
        pintarTiempos();
    }

    function lecturasVisibles() {
        const tnr = $("ct-torneo").value;
        const lista = tiempos.filter((f) => !tnr || f.tnr === tnr);
        return $("ct-ultimas").checked ? C.ultimasLecturas(lista) : lista.slice().sort((a, b) => a.tnr.localeCompare(b.tnr) || a.mesa - b.mesa || String(b.ocurrio).localeCompare(String(a.ocurrio)));
    }

    // «45:10 · 23 jugadas»; en las lecturas viejas (una sola «jugada») va en las blancas.
    function textoLado(f, color) {
        const seg = color === "blancas" ? f.t_blancas : f.t_negras, j = color === "blancas" ? f.j_blancas : f.j_negras;
        return C.formatoTiempo(seg) + (j != null ? " · " + j + (j === 1 ? " jugada" : " jugadas") : color === "blancas" && f.j_negras == null ? " · jugada " + f.jugada : "");
    }

    function pintarTiempos() {
        const lista = lecturasVisibles();
        $("tiempos").replaceChildren(...lista.map((f) => el("tr", { "data-mesa": String(f.mesa) },
            el("td", { texto: nombreTorneo(f.tnr) }), el("td", { texto: String(f.ronda) }), el("td", { texto: String(f.mesa) }), el("td", { texto: f.blancas + " vs " + f.negras }),
            el("td", { class: "cam-tiempo", texto: textoLado(f, "blancas") }), el("td", { class: "cam-tiempo", texto: textoLado(f, "negras") }),
            el("td", { texto: f.arbitro }), el("td", { texto: window.HoraCR.fechaHora(f.ocurrio) }),
            el("td", {}, esUltima(f) ? el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "reloj-apagado", "aria-label": "El reloj se apagó en la mesa " + f.mesa + " (" + nombreTorneo(f.tnr) + ", ronda " + f.ronda + ")", onclick: () => abrirApagado(f) }, "Reloj apagado") : null))));
        $("tiempos-vacio").hidden = lista.length > 0;
        $("ct-pdf").disabled = lista.length === 0;
    }

    // ------------------------------------------------------------- el reloj que se apagó

    // La misma calculadora de la tablet (js/centroamericano-reloj-apagado.js), para la partida de una fila: el último
    // control de esa partida, su bitácora (ilegales y sanciones) y la hora de inicio de la ronda. La organización no
    // anota en los controles del árbitro: «Mandárselo al árbitro» le llega como aviso a la tablet de esa mesa.
    const mismaPartida = (a, b) => a.tnr === b.tnr && a.ronda === b.ronda && a.mesa === b.mesa;
    const esUltima = (f) => !tiempos.some((x) => mismaPartida(x, f) && String(x.ocurrio) > String(f.ocurrio));
    let apagadoDe = null;      // la fila elegida
    let apagadoEstado = {};    // lo escrito en la calculadora

    async function abrirApagado(f) {
        apagadoDe = f;
        apagadoEstado = {};
        const caja = $("ct-apagado");
        $("ct-apagado-titulo").textContent = "El reloj se apagó · Mesa " + f.mesa + " (" + nombreTorneo(f.tnr) + ", ronda " + f.ronda + "): " + f.blancas + " vs " + f.negras;
        $("ct-apagado-cuerpo").replaceChildren(el("p", { class: "text-sm", texto: "Leyendo la bitácora de la mesa…" }));
        caja.hidden = false;
        caja.scrollIntoView({ block: "start", behavior: "smooth" });
        // La bitácora de ESA partida: las ilegales y las sanciones de tiempo, y lo anulado.
        const { data, error } = await sb.from("centroamericano_registro").select("id, ocurrio, mesa, color, tipo, texto, anula")
            .eq("tnr", f.tnr).eq("ronda", f.ronda).eq("mesa", f.mesa).order("ocurrio", { ascending: true }).range(0, 999);
        if (apagadoDe !== f) return;
        if (error) { $("ct-apagado-cuerpo").replaceChildren(el("p", { class: "cam-aviso-suave", texto: "No se pudo leer la bitácora de la mesa: " + error.message })); return; }
        const filas = data || [];
        const R = window.CentroamericanoRelojApagado;
        const asig = asignaciones.filter(activa).find((a) => a.tnr === f.tnr && f.mesa >= a.mesa_desde && f.mesa <= a.mesa_hasta);
        const inicio = R.inicioDeLaRonda(f.ronda, (inicios[f.tnr + "|" + f.ronda] || {}).inicio || null);
        const TX = window.CentroamericanoTransmisionReloj;
        $("ct-apagado-cuerpo").replaceChildren(R.armar({
            estado: apagadoEstado, mesa: f.mesa, blancas: f.blancas, negras: f.negras,
            transmision: TX ? (bonos) => TX.buscar({ blancas: f.blancas, negras: f.negras, ronda: f.ronda, inicio: inicio ? inicio.ms : null, bonos }) : null,
            lecturas: tiempos.filter((x) => mismaPartida(x, f)),
            anotaciones: filas.filter((x) => x.tipo !== "anulacion"), anuladas: new Set(filas.filter((x) => x.tipo === "anulacion").map((x) => x.anula)),
            inicio,
            intro: "Con el último control de esta partida se calcula cuánto le queda a cada uno. Es una propuesta para el árbitro de la mesa: el tiempo lo decide él (art. 6.10)."
                + (asig ? "" : " Esta mesa no tiene un árbitro con enlace activo: no se le puede mandar."),
            boton: "Mandárselo al árbitro", clase: "cam-apagado-form", avisar,
            alVolver: () => { apagadoDe = null; $("ct-apagado").hidden = true; $("ct-apagado-cuerpo").replaceChildren(); },
            alGuardar: async (d) => {
                if (!asig) { avisar("Esta mesa no tiene un árbitro con enlace activo.", true); return; }
                const T = C.formatoTiempo;
                const texto = ("Mesa " + f.mesa + " · El reloj se apagó: pon Blancas " + T(d.tB) + " y Negras " + T(d.tN) + " (le toca a las " + d.turno + "; van " + d.jB + " y " + d.jN + " jugadas). " + d.nota).slice(0, 500);
                const { error: e } = await sb.from("centroamericano_avisos").insert({ de: "organizacion", asignacion_id: asig.id, mesa: f.mesa, texto });
                if (e) { avisar("No se pudo mandar: " + e.message, true); return; }
                avisar("Mandado a " + (asig.arbitro || "el árbitro") + ": Blancas " + T(d.tB) + ", Negras " + T(d.tN) + ". Lo anota él al poner el reloj.");
                await cargarAvisos();
            },
        }));
    }

    async function pedirTiempos() {
        const para = $("ct-para").value;
        const act = asignaciones.filter(activa);
        const destinos = para === "todos" ? unicosPorPersona(act) : para.startsWith("t:") ? unicosPorPersona(act.filter((a) => a.tnr === para.slice(2))) : act.filter((a) => a.id === para.slice(2));
        if (!destinos.length) { avisar("No hay ningún árbitro con enlace activo.", true); return; }
        const texto = "Control de tiempos: anota la jugada y los relojes de las mesas que no han terminado.";
        $("ct-pedir").disabled = true;
        const { error } = await sb.from("centroamericano_avisos").insert(destinos.map((a) => ({ de: "organizacion", asignacion_id: a.id, texto, control_tiempos: true })));
        $("ct-pedir").disabled = false;
        if (error) { avisar("No se pudo pedir: " + error.message, true); return; }
        avisar("Control de tiempos pedido a " + destinos.length + (destinos.length === 1 ? " árbitro." : " árbitros."));
        await cargarAvisos();
    }

    async function tiemposPdf() {
        const lista = lecturasVisibles();
        const doc = {
            titulo: "Control de tiempos del Centroamericano 2026",
            subtitulo: window.HoraCR.fechaHora(new Date()),
            pie: "Centroamericano 2026 · ajedrez-integral.com",
            bloques: [{ tipo: "tabla", encabezados: ["Torneo", "Mesa", "Partida", "Blancas (tiempo · jugadas)", "Negras (tiempo · jugadas)", "Árbitro", "Hora"], anchos: [1.6, 0.6, 3, 1.7, 1.7, 1.5, 1.5],
                filas: lista.map((f) => [nombreTorneo(f.tnr), String(f.mesa), f.blancas + " vs " + f.negras, textoLado(f, "blancas"), textoLado(f, "negras"), f.arbitro, window.HoraCR.fechaHora(f.ocurrio)]) }],
            fotos: [],
        };
        await descargarPdf(doc, "control-de-tiempos-centroamericano-2026.pdf");
    }

    // ------------------------------------------------------------- 4. planillas y Drive

    async function cargarDrive() {
        try { drive = await invocar({ action: "drive_estado" }); } catch (e) { drive = null; }
        const t = $("drive-estado");
        if (drive) {
            t.dataset.estado = drive.conectado ? "si" : "no";
            t.textContent = drive.conectado
                ? "☁️ Drive conectado. " + (drive.pendientes ? drive.pendientes + " planillas todavía no llegaron al Drive (están a salvo aquí): toca «Mandar al Drive las que faltan»." : "Todas las planillas subidas están en el Drive.")
                : "☁️ El Drive todavía no está conectado: las fotos se guardan aquí, a salvo, y pasan al Drive cuando lo conectes. Abajo está cómo.";
        }
        pintarEstadoRespaldo();
        pintarEstadoGeneral();
    }

    async function conectarDrive() {
        const url = $("drive-url").value.trim(), secreto = $("drive-secreto").value.trim();
        const t = $("drive-conectar-estado");
        t.textContent = "Probando el Drive…";
        $("drive-conectar").disabled = true;
        try {
            const d = await invocar({ action: "drive_conectar", url, secreto });
            $("drive-secreto").value = "";
            $("drive-url").value = "";
            t.textContent = "✓ Conectado. Carpeta: «" + d.carpeta + "».";
            t.className = "cam-guardado text-sm mt-2";
            await cargarDrive();
        } catch (e) {
            t.textContent = "✗ " + e.message;
            t.className = "cam-fallo text-sm mt-2";
        } finally {
            $("drive-conectar").disabled = false;
        }
    }

    async function reintentarDrive() {
        const b = $("drive-reintentar");
        b.disabled = true;
        try {
            const d = await invocar({ action: "drive_reintentar" });
            avisar("Enviadas al Drive: " + d.enviadas + (d.fallaron ? ". No se pudieron: " + d.fallaron : "") + (d.quedan ? ". Quedan " + d.quedan + "." : "."), !!d.fallaron);
            await Promise.all([cargarPlanillas(), cargarDrive()]);
        } catch (e) {
            avisar(e.message, true);
        } finally {
            b.disabled = false;
        }
    }

    async function cargarPlanillas() {
        const { data, error } = await sb.from("centroamericano_planillas").select("*").order("subida", { ascending: false }).range(0, 999);
        if (error) { avisar("No se pudieron leer las planillas: " + error.message, true); return; }
        planillas = (data || []).filter((x) => dentro(x.tnr));
        pintarPlanillas();
    }

    // Qué hoja de la partida es una foto: 1 (la de siempre, lado «blancas»; «negras» solo en fotos de prueba viejas), o la 2
    // o la 3 de una partida larga («hoja2», «hoja3»). En esas el jugador guardado también es el de blancas.
    const hojaDe = (p) => (p.lado === "hoja2" ? 2 : p.lado === "hoja3" ? 3 : 1);
    const enfrentamiento = (x) => (x.lado === "negras" ? x.rival + " vs " + x.jugador : x.jugador + " vs " + x.rival);

    function pintarPlanillas() {
        const tnr = $("pl-torneo").value, actual = $("pl-ronda").value;
        const rondas = [...new Set(planillas.map((p) => p.ronda))].sort((a, b) => a - b);
        $("pl-ronda").replaceChildren(el("option", { value: "", texto: "Todas" }), ...rondas.map((r) => el("option", { value: String(r), texto: "Ronda " + r })));
        $("pl-ronda").value = actual;
        const ronda = $("pl-ronda").value;
        // Ordenadas como en el Drive: por torneo (su orden, Sub-8, Sub-10…; si no tiene, por el nombre, no por su
        // código), la ronda y la mesa.
        const ordenDe = (x) => { const t = torneos.find((y) => y.tnr === x); return t && t.orden != null ? t.orden : 99999; };
        const lista = planillas.filter((p) => (!tnr || p.tnr === tnr) && (!ronda || String(p.ronda) === ronda))
            .sort((a, b) => ordenDe(a.tnr) - ordenDe(b.tnr) || nombreTorneo(a.tnr).localeCompare(nombreTorneo(b.tnr), "es", { numeric: true })
                || a.ronda - b.ronda || a.mesa - b.mesa || a.lado.localeCompare(b.lado));
        const LP = window.CentroamericanoLeerPartida;
        const ctxPartida = { el, nombreTorneo, avisar, torneoDe: (tnr) => torneos.find((t) => t.tnr === tnr) || null, enfrentamiento };
        // La partida larga: la hoja 2 y la 3 de una mesa (lado «hoja2» y «hoja3») son la continuación de la primera
        // foto. «Generar PGN» va solo en la primera, que las lleva en `siguen` y las lee seguidas (la 2 solo si está, y
        // la 3 solo si está la 2); las que siguen se ven, pero no se leen sueltas.
        lista.forEach((p) => {
            if (hojaDe(p) !== 1 || p.lado === "negras") return;
            const deLaMesa = (h) => planillas.find((x) => x.tnr === p.tnr && x.ronda === p.ronda && x.mesa === p.mesa && hojaDe(x) === h);
            p.siguen = deLaMesa(2) ? [deLaMesa(2)].concat(deLaMesa(3) || []) : [];
        });
        const COLUMNAS = 8;
        const grupo = (p) => p.tnr + "|" + p.ronda;
        const cuantas = new Map();
        lista.forEach((p) => cuantas.set(grupo(p), (cuantas.get(grupo(p)) || 0) + 1));
        // Un encabezado por torneo y ronda; debajo, cada foto: su fila y, si se abrió «Generar PGN», la de la partida
        // (la misma: no se pierde al refrescar).
        $("planillas").replaceChildren(...lista.flatMap((p, i) => [
            i === 0 || grupo(lista[i - 1]) !== grupo(p)
                ? el("tr", { class: "cam-pl-grupo" }, el("th", { colspan: String(COLUMNAS), scope: "colgroup" },
                    nombreTorneo(p.tnr) + " · Ronda " + p.ronda + " · " + cuantas.get(grupo(p)) + (cuantas.get(grupo(p)) === 1 ? " foto" : " fotos"),
                    // si esa categoría y esa ronda se transmiten: el enlace directo al PGN de todas sus partidas
                    el("span", { class: "cam-pl-tx", "data-tnr": p.tnr, "data-ronda": String(p.ronda) })))
                : null,
            el("tr", { class: "cam-pl-fila", "data-drive": p.drive_ok ? "si" : "no" },
            el("td", { texto: nombreTorneo(p.tnr) }), el("td", { texto: String(p.ronda) }), el("td", { texto: String(p.mesa) }),
            el("td", {}, ctxPartida.enfrentamiento(p), hojaDe(p) > 1 ? el("span", { class: "cam-chip cam-chip-al-lado", "data-clave": "neutro", "data-hoja": String(hojaDe(p)), texto: "Planilla " + hojaDe(p) + " (sigue la partida)" }) : null),
            el("td", { texto: p.arbitro }), el("td", { texto: window.HoraCR.fechaHora(p.subida) }),
            el("td", { texto: p.drive_ok ? "✓ En el Drive" : p.drive_error ? "✗ " + p.drive_error : "Pendiente" }),
            el("td", { class: "cam-celda-acciones" },
                el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "ver-foto", onclick: () => verFoto(p) }, "Ver"),
                ...(hojaDe(p) > 1 ? [] : LP.botones(p, ctxPartida, COLUMNAS)))), hojaDe(p) > 1 ? null : LP.detalle(p)].filter(Boolean)));
        // Cuáles se transmiten en vivo: esas salen de Lichess, sin leer la foto.
        LP.revisarFuentes(lista.filter((p) => hojaDe(p) === 1), ctxPartida).then(() => LP.revisarGrupos(ctxPartida));
        $("planillas-vacio").hidden = lista.length > 0;
    }

    async function verFoto(p) {
        const { data, error } = await sb.storage.from("centroamericano-planillas").createSignedUrl(p.ruta, 120);
        if (error || !data) { avisar("No se pudo abrir la foto: " + (error ? error.message : ""), true); return; }
        const quienes = enfrentamiento(p), cual = hojaDe(p) > 1 ? " (planilla " + hojaDe(p) + ", la continuación)" : "";
        ventanita("Mesa " + p.mesa + " · " + quienes + (hojaDe(p) > 1 ? " · Planilla " + hojaDe(p) : ""),
            el("img", { src: data.signedUrl, alt: "Foto de las dos planillas de la mesa " + p.mesa + cual + ": " + quienes, class: "cam-foto-planilla" }));
    }

    // ------------------------------------------------------------- 6. respaldo

    async function cargarCopias() {
        const { data, error } = await sb.from("centroamericano_copias").select("anillo, ranura, creada, huella, resumen").order("creada", { ascending: false }).range(0, 199);
        if (error) { avisar("No se pudieron leer las copias: " + error.message, true); return; }
        copias = data || [];
        pintarCopias();
        pintarEstadoGeneral();
    }

    const NOMBRE_ANILLO = { a: "Automática (5 min)", b: "Automática (cada hora)", m: "A pedido" };

    // ¿El evento ya pasó? Si la última copia automática tiene más de tres días (lo que dura la de cada hora: mientras
    // algo cambia en la Mesa se guarda una cada 5 minutos) o ya no queda ningún torneo abierto. Entonces la lista de
    // copias viejas es ruido: se pliega con un resumen, y restaurar sigue a mano abriéndola.
    const TRES_DIAS = 3 * 24 * 3600 * 1000;
    function respaldoDormido() {
        const auto = copias.filter((c) => c.anillo === "a" || c.anillo === "b").map((c) => c.creada).sort().pop();
        return !todosAbiertos.length || !auto || Date.now() - new Date(auto).getTime() > TRES_DIAS;
    }

    let copiasPlegadas = null; // el último estado que se aplicó: solo se abre o cierra al cambiar, no le gana al clic de la persona
    function pintarCopias() {
        const lista = copias.filter((c) => c.anillo !== "d").slice(0, 40);
        $("copias-vacio").hidden = lista.length > 0;
        const dormido = lista.length > 0 && respaldoDormido();
        $("copias-resumen").textContent = dormido
            ? (lista.length === 1 ? "La copia guardada" : "Las " + lista.length + " copias guardadas") + " del último evento (la más reciente, del " + window.HoraCR.fecha(lista[0].creada) + ")"
            : "Cómo funciona y las copias guardadas";
        if (copiasPlegadas !== dormido) { $("copias-caja").open = !dormido; copiasPlegadas = dormido; }
        pintarEstadoRespaldo();
        $("copias").replaceChildren(...lista.map((c) => el("tr", { "data-anillo": c.anillo },
            el("td", { texto: window.HoraCR.fechaHora(c.creada) }), el("td", { texto: NOMBRE_ANILLO[c.anillo] || c.anillo }),
            el("td", { texto: String(conVacio((c.resumen || {}).asignaciones)) }), el("td", { texto: String(conVacio((c.resumen || {}).registro)) }),
            el("td", { texto: String(conVacio((c.resumen || {}).avisos)) }), el("td", { texto: String(conVacio((c.resumen || {}).planillas)) }),
            el("td", {}, el("div", { class: "cam-acciones cam-acciones-sin-margen" },
                el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "bajar-copia", onclick: () => bajarCopia(c) }, "Bajar"),
                el("button", { type: "button", class: "cam-btn cam-btn-chico", "data-accion": "restaurar-copia", onclick: () => restaurarCopia(c) }, "Restaurar"))))));
    }

    // Lo de arriba de la lista: durante el evento, si la copia va también al Drive; si ya pasó, solo eso (sin «hace 27 días»).
    function pintarEstadoRespaldo() {
        const t = $("respaldo-estado");
        if (copias.some((c) => c.anillo !== "d") && respaldoDormido()) {
            t.textContent = "No hay ningún evento en curso: las copias se vuelven a guardar solas cuando algo cambie en la Mesa.";
            t.dataset.estado = "";
            return;
        }
        if (!drive) { t.textContent = ""; delete t.dataset.estado; return; }
        t.textContent = drive.conectado ? "La copia también va al Drive cada 10 minutos" + (drive.ultima_copia ? " (la última, " + C.hace(drive.ultima_copia, new Date()) + ")." : ".") : "El Drive no está conectado: las copias quedan solo en la base (y las que bajes tú).";
        t.dataset.estado = drive.conectado ? "si" : "no";
    }

    // copia-centroamericano-2026-AAAA-MM-DD-HHMM.json, en hora de Costa Rica.
    function nombreArchivoCopia(fecha) {
        const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(fecha));
        const g = (t) => (p.find((x) => x.type === t) || { value: "" }).value;
        return "copia-centroamericano-2026-" + g("year") + "-" + g("month") + "-" + g("day") + "-" + g("hour") + g("minute") + ".json";
    }

    function bajarJson(copia, fecha) {
        descargar(new Blob([JSON.stringify(copia)], { type: "application/json" }), nombreArchivoCopia(fecha || copia.creada));
    }

    async function copiaAhora() {
        $("copia-ahora").disabled = true;
        try {
            const { data, error } = await sb.rpc("centroamericano_copia_manual");
            if (error || !data) throw new Error(error ? error.message : "No se pudo hacer la copia.");
            bajarJson(data);
            avisar("Copia hecha: " + data.asignaciones.length + " enlaces, " + data.registro.length + " anotaciones. Guárdala en un lugar seguro.");
            await cargarCopias();
        } catch (e) {
            avisar(e.message, true);
        } finally {
            $("copia-ahora").disabled = false;
        }
    }

    async function bajarCopia(c) {
        const { data, error } = await sb.from("centroamericano_copias").select("contenido").eq("anillo", c.anillo).eq("ranura", c.ranura).maybeSingle();
        if (error || !data || !data.contenido) { avisar("No se pudo bajar esa copia.", true); return; }
        bajarJson(data.contenido, c.creada);
    }

    async function restaurarDe(copia, origen) {
        if (!copia || copia.version !== 1 || copia.evento !== "Centroamericano 2026") { avisar("Ese archivo no es una copia del Centroamericano 2026.", true); return; }
        const sigue = await Avisos.confirmar("Vas a restaurar " + origen + ": " + (copia.asignaciones || []).length + " enlaces, " + (copia.registro || []).length + " anotaciones, " + (copia.avisos || []).length + " avisos y " + (copia.planillas || []).length + " planillas. Solo se agrega lo que falta: lo que ya está no se toca. Los enlaces conservan su mismo QR.", { titulo: "Restaurar la copia", aceptar: "Sí, restaurar" });
        if (!sigue) return;
        const { data, error } = await sb.rpc("centroamericano_restaurar", { p_copia: copia });
        if (error) { avisar("No se pudo restaurar: " + error.message, true); return; }
        avisar("Restaurado. Se agregaron " + data.asignaciones + " enlaces, " + data.registro + " anotaciones, " + data.avisos + " avisos, " + data.planillas + " planillas, " + (data.presencia || 0) + " marcas de presencia y " + (data.tiempos || 0) + " lecturas de tiempos.");
        await Promise.all([cargarAsignaciones(), cargarAvisos(), cargarPlanillas(), cargarRegistro()]);
    }

    async function restaurarCopia(c) {
        const { data, error } = await sb.from("centroamericano_copias").select("contenido").eq("anillo", c.anillo).eq("ranura", c.ranura).maybeSingle();
        if (error || !data || !data.contenido) { avisar("No se pudo leer esa copia.", true); return; }
        await restaurarDe(data.contenido, "la copia de " + window.HoraCR.fechaHora(c.creada));
    }

    async function restaurarArchivo() {
        const f = $("copia-archivo").files && $("copia-archivo").files[0];
        $("copia-archivo").value = "";
        if (!f) return;
        let copia;
        try { copia = JSON.parse(await f.text()); } catch (e) { avisar("Ese archivo no se pudo leer.", true); return; }
        await restaurarDe(copia, "el archivo «" + f.name + "»");
    }

    // ------------------------------------------------------------- 7. lo que anotan

    const NOMBRE_TIPO = { resultado: "Resultado", correccion: "Corrección", ilegal: "Ilegal", irregularidad: "Irregularidad", incidencia: "Incidencia", nota: "Nota", anulacion: "Anulación" };

    function detalle(f) {
        const r = (x) => { const o = M.RESULTADOS.find((y) => y.bitacora === x); return o ? o.texto : x; };
        if (f.tipo === "resultado") return r(f.resultado) + " — " + f.jugador + (f.enviado ? " · enviado a chess-results" : "");
        if (f.tipo === "correccion") return "De «" + r(f.anterior) + "» a «" + r(f.resultado) + "» — " + f.jugador + (f.enviado ? " · enviado a chess-results" : "");
        if (f.tipo === "ilegal" || f.tipo === "irregularidad") return f.jugador + " (" + (f.color === "negras" ? "negras" : "blancas") + ")" + (f.texto ? ": " + f.texto : "");
        if (f.tipo === "anulacion") return "Anula una anotación de " + f.jugador;
        return f.texto;
    }

    async function cargarRegistro() {
        const tnr = $("r-torneo").value;
        const todas = [];
        for (let desde = 0; desde < 3000; desde += 1000) {
            let q = sb.from("centroamericano_registro").select("*").order("ocurrio", { ascending: false });
            if (tnr) q = q.eq("tnr", tnr);
            const { data, error } = await q.range(desde, desde + 999);
            if (error) { avisar("No se pudo leer el registro: " + error.message, true); return; }
            todas.push(...(data || []));
            if (!data || data.length < 1000) break;
        }
        registro = todas.filter((x) => dentro(x.tnr));
        pintarRegistro();
        cargarActividad();
        $("r-estado").textContent = "Actualizado a las " + ahoraTxt();
    }

    // ------------------------------------------------------------- actividad de los árbitros (para supervisar)

    let actividad = [];
    const ETIQUETA_ACTIVIDAD = { resultado: "Resultado", correccion: "Corrección de un resultado", ilegal: "Jugada ilegal", irregularidad: "Irregularidad", incidencia: "Incidencia", nota: "Nota / control de tiempos", levanto: "Se levantó de la mesa", concluyo: "Concluyó sus labores", inicio: "Inició la ronda", salida: "Salió de la pantalla", anulacion: "Anuló una anotación",
        presencia: "Presencia", planilla: "Foto de planillas", lista: "Revisión previa", finalizo: "Finalizó la ronda", termino: "Terminó sus mesas", ayuda: "Pidió ayuda", leyo: "Leyó un aviso" };
    // El icono de cada tipo (va por CSS, antes del texto, sin cambiar el texto: el lector de pantalla lee la palabra).
    const ICONO_ACTIVIDAD = { resultado: "✅", correccion: "✏️", ilegal: "⚠️", irregularidad: "🚩", incidencia: "📝", nota: "⏱️", levanto: "🚶", concluyo: "🏁", inicio: "▶️", salida: "🔓", anulacion: "↩️", presencia: "👤", planilla: "📷", lista: "📋", finalizo: "🏁", termino: "🏁", ayuda: "🆘", leyo: "👁️" };
    // Los grupos del filtro «Qué hizo» (un grupo puede ser varios tipos).
    const GRUPOS_ACTIVIDAD = { resultado: ["resultado", "correccion"], ilegal: ["ilegal", "irregularidad", "anulacion"], incidencia: ["incidencia", "nota"], finalizo: ["finalizo", "termino"] };
    const enGrupo = (tipo, grupo) => !grupo || (GRUPOS_ACTIVIDAD[grupo] || [grupo]).includes(tipo);

    async function cargarActividad() {
        const tnr = $("r-torneo").value;
        const { data, error } = await sb.rpc("centroamericano_actividad", { p_tnr: tnr || null, p_desde: null, p_limite: 600 });
        if (error) { $("actividad-vacio").hidden = false; $("actividad-vacio").textContent = "No se pudo leer la actividad: " + error.message; return; }
        actividad = (data || []).filter((x) => dentro(x.tnr));
        pintarActividad();
    }

    function pintarActividad() {
        // El resumen por árbitro (de toda la actividad cargada).
        const por = new Map();
        for (const x of actividad) {
            const k = x.arbitro + "|" + x.tnr;
            const f = por.get(k) || { arbitro: x.arbitro, tnr: x.tnr, n: 0, ultima: x.cuando, resultados: 0, marcas: 0, ayuda: 0 };
            f.n++;
            if (x.cuando > f.ultima) f.ultima = x.cuando;
            if (x.tipo === "resultado" || x.tipo === "correccion") f.resultados++;
            if (x.tipo === "ilegal" || x.tipo === "irregularidad") f.marcas++;
            if (x.tipo === "ayuda") f.ayuda++;
            por.set(k, f);
        }
        const filas = [...por.values()].sort((a, b) => String(b.ultima).localeCompare(String(a.ultima)));
        $("act-resumen").replaceChildren(...filas.map((f) => el("tr", { "data-arbitro": f.arbitro },
            el("td", {}, el("strong", { texto: f.arbitro }), el("span", { class: "cam-tambien", texto: nombreTorneo(f.tnr) })),
            el("td", { texto: String(f.n) }), el("td", { texto: window.HoraCR.fechaHora(f.ultima) + " · " + C.hace(f.ultima, new Date()) }),
            el("td", { texto: String(f.resultados) }), el("td", { texto: String(f.marcas) }), el("td", { texto: String(f.ayuda) }))));
        // El filtro por árbitro (conserva lo elegido).
        const sel = $("act-arbitro"), antes = sel.value;
        const nombres = [...new Set(actividad.map((x) => x.arbitro))].sort((a, b) => a.localeCompare(b, "es"));
        sel.replaceChildren(el("option", { value: "", texto: "Todos los árbitros" }), ...nombres.map((n) => el("option", { value: n, texto: n })));
        if (antes && nombres.includes(antes)) sel.value = antes;
        const quien = sel.value, que = $("act-tipo").value;
        const lista = actividad.filter((x) => (!quien || x.arbitro === quien) && enGrupo(x.tipo, que));
        $("actividad").replaceChildren(...lista.slice(0, 400).map((x) => el("tr", { "data-tipo": x.tipo },
            el("td", { texto: window.HoraCR.fechaHora(x.cuando) }), el("td", { texto: x.arbitro }), el("td", { texto: x.torneo }),
            el("td", { texto: x.ronda == null ? "" : String(x.ronda) }), el("td", { texto: x.mesa == null ? "" : String(x.mesa) }),
            el("td", { class: "cam-celda-icono", "data-icono": ICONO_ACTIVIDAD[x.tipo] || "•", texto: ETIQUETA_ACTIVIDAD[x.tipo] || x.tipo }), el("td", { texto: x.detalle || "" }))));
        $("actividad-vacio").hidden = lista.length > 0;
        if (!lista.length) $("actividad-vacio").textContent = actividad.length ? "Nada con ese filtro." : "Todavía no hay actividad.";
        $("act-nota").textContent = actividad.length ? " — " + actividad.length + (actividad.length === 1 ? " acción" : " acciones") + " de " + nombres.length + (nombres.length === 1 ? " árbitro" : " árbitros") : "";
    }

    function pintarRegistro() {
        const tipo = $("r-tipo").value;
        const anuladas = new Set(registro.filter((f) => f.tipo === "anulacion" && f.anula).map((f) => f.anula));
        const lista = registro.filter((f) => !tipo || f.tipo === tipo);
        $("registro").replaceChildren(...lista.slice(0, 400).map((f) => el("tr", { "data-tipo": f.tipo, "data-anulada": anuladas.has(f.id) ? "si" : null },
            el("td", { texto: window.HoraCR.fechaHora(f.ocurrio) }), el("td", { texto: nombreTorneo(f.tnr) }), el("td", { texto: String(f.ronda) }), el("td", { texto: String(f.mesa) }),
            el("td", { texto: f.arbitro }), el("td", { texto: (f.tipo === "nota" && f.articulo === "Levantó" ? "Se levantó" : f.tipo === "nota" && f.articulo === "Llegó tarde" ? "Llegó tarde" : f.tipo === "nota" && f.articulo === "Comunicado" ? "Comunicado" : NOMBRE_TIPO[f.tipo] || f.tipo) + (anuladas.has(f.id) ? " (anulada)" : "") }), el("td", { texto: detalle(f) }))));
        $("registro-vacio").hidden = lista.length > 0;
        const marcados = C.jugadoresMarcados(registro);
        $("marcados").replaceChildren(...marcados.map((j) => el("tr", { "data-ilegales": String(j.ilegales) },
            el("td", { texto: nombreTorneo(j.tnr) }), el("td", { texto: String(j.ronda) }), el("td", { texto: String(j.mesa) }),
            el("td", { texto: j.jugador + " (" + (j.color === "negras" ? "negras" : "blancas") + ")" }),
            el("td", { texto: j.ilegales ? C.marcasTexto({ ilegales: j.ilegales }) + " " + j.ilegales + (j.ilegales >= 2 ? " — pierde la partida (art. 7.5.5)" : "") : "—" }),
            el("td", { texto: j.irregularidades ? C.marcasTexto({ irregularidades: j.irregularidades }) + " " + j.irregularidades : "—" }),
            el("td", { texto: j.levantadas ? j.levantadas + (j.levantadas === 1 ? " vez" : " veces") : "—" }))));
        $("marcados-vacio").hidden = marcados.length > 0;
        $("r-pdf").disabled = registro.length === 0;
    }

    async function bajarPdf() {
        const tnr = $("r-torneo").value;
        const filas = registro.filter((f) => f.tipo !== "anulacion").map((f) => ({
            ocurrio: f.ocurrio, ronda: f.ronda, mesa: f.mesa, tipo: f.tipo, resultado: f.resultado, anterior: f.anterior, enviado: f.enviado,
            articulo: f.articulo, texto: f.tipo === "ilegal" || f.tipo === "irregularidad" ? f.jugador + " (" + (f.color === "negras" ? "negras" : "blancas") + ")" + (f.texto ? ": " + f.texto : "") : (f.jugador && (f.tipo === "resultado" || f.tipo === "correccion") ? f.jugador : f.texto),
            arbitro: f.arbitro,
        }));
        const doc = M.documento({ tnr: tnr || "todos", torneo: tnr ? nombreTorneo(tnr) : "Centroamericano 2026 (todos los torneos)" }, filas, "", (x) => window.HoraCR.fechaHora(x));
        doc.titulo = "Registro de los árbitros del Centroamericano 2026";
        doc.pie = "Centroamericano 2026 · ajedrez-integral.com";
        await descargarPdf(doc, "registro-arbitros-centroamericano-2026" + (tnr ? "-" + tnr : "") + ".pdf");
    }

    // El informe final: por ronda, cuántos resultados, ilegales, irregularidades, incidencias y controles de tiempos hubo, el detalle de
    // lo que pasó en las mesas, quién no llegó, cuántas planillas quedaron y qué árbitro finalizó cada ronda. Con los datos que ya
    // tiene la página (el registro del torneo elegido); no inventa nada.
    async function informeFinalPdf() {
        const tnr = $("r-torneo").value;
        $("r-informe").disabled = true;
        try {
            await Promise.all([cargarRegistro(), cargarPlanillas(), cargarTiempos()]);
            const deTorneo = (x) => !tnr || x.tnr === tnr;
            const anuladas = new Set(registro.filter((f) => f.tipo === "anulacion" && f.anula).map((f) => f.anula));
            const reg = registro.filter((f) => f.tipo !== "anulacion" && !anuladas.has(f.id)).slice().sort((a, b) => String(a.ocurrio).localeCompare(String(b.ocurrio)));
            const rondas = [...new Set([...reg.map((f) => f.ronda), ...tiempos.filter(deTorneo).map((t) => t.ronda), ...planillas.filter(deTorneo).map((x) => x.ronda), ...finales.map((f) => f.ronda)])].filter((r) => r != null).sort((a, b) => a - b);
            const cuenta = (r, t) => reg.filter((f) => f.ronda === r && f.tipo === t).length;
            const hora = (x) => window.HoraCR.fechaHora(x);
            const b = [];
            b.push({ tipo: "titulo", texto: "Resumen por ronda" });
            b.push(rondas.length
                ? { tipo: "tabla", encabezados: ["Ronda", "Resultados", "Correcciones", "Ilegales", "Irregularidades", "Incidencias", "Controles de tiempos", "Planillas"], anchos: [0.9, 1.3, 1.4, 1.1, 1.5, 1.3, 1.6, 1.2],
                    filas: rondas.map((r) => [String(r), String(cuenta(r, "resultado")), String(cuenta(r, "correccion")), String(cuenta(r, "ilegal")), String(cuenta(r, "irregularidad")), String(cuenta(r, "incidencia")), String(tiempos.filter((t) => deTorneo(t) && t.ronda === r).length), String(planillas.filter((x) => deTorneo(x) && x.ronda === r).length)]) }
                : { tipo: "parrafo", texto: "Todavía no hay nada anotado." });
            const casos = reg.filter((f) => ["ilegal", "irregularidad", "incidencia"].includes(f.tipo));
            b.push({ tipo: "titulo", texto: "Jugadas ilegales, irregularidades e incidencias" });
            b.push(casos.length
                ? { tipo: "tabla", encabezados: ["Hora (Costa Rica)", "Ronda", "Mesa", "Tipo", "Detalle", "Art.", "Árbitro"], anchos: [2, 0.7, 0.7, 1.3, 3.6, 0.8, 1.6],
                    filas: casos.map((f) => [hora(f.ocurrio), String(f.ronda), String(f.mesa), M.TIPOS[f.tipo] || f.tipo, M.detalle ? M.detalle(f) : (f.jugador + (f.texto ? ": " + f.texto : "")), f.articulo || "", f.arbitro]) }
                : { tipo: "parrafo", texto: "No se anotó ninguna." });
            const ausentes = presencia.filter((x) => deTorneo(x) && !x.presente).sort((a, b2) => a.ronda - b2.ronda || a.mesa - b2.mesa);
            b.push({ tipo: "titulo", texto: "Jugadores marcados como «no ha llegado»" });
            b.push(ausentes.length
                ? { tipo: "tabla", encabezados: ["Ronda", "Mesa", "Jugador", "Color", "Marcado"], anchos: [0.8, 0.8, 4.2, 1.1, 2],
                    filas: ausentes.map((x) => [String(x.ronda), String(x.mesa), x.jugador, x.color === "negras" ? "Negras" : "Blancas", hora(x.marcada)]) }
                : { tipo: "parrafo", texto: "Ninguno quedó marcado como ausente." });
            const fin = finales.filter((f) => !f.reabierta).sort((a, b2) => a.ronda - b2.ronda || String(a.finalizada_en).localeCompare(String(b2.finalizada_en)));
            b.push({ tipo: "titulo", texto: "Rondas finalizadas por cada árbitro" });
            b.push(fin.length
                ? { tipo: "lista", items: fin.map((f) => "Ronda " + f.ronda + ": " + nombreAsig(f.asignacion_id) + " finalizó a las " + hora(f.finalizada_en) + ".") }
                : { tipo: "parrafo", texto: "Ningún árbitro ha finalizado una ronda." });
            const sinDrive = planillas.filter((x) => deTorneo(x) && !x.drive_ok).length;
            b.push({ tipo: "titulo", texto: "Planillas" });
            b.push({ tipo: "parrafo", texto: planillas.filter(deTorneo).length + " fotos de planillas guardadas" + (sinDrive ? ", " + sinDrive + " todavía sin pasar al Drive." : ", todas ya en el Drive.") });
            const doc = {
                titulo: "Informe final de los árbitros",
                subtitulo: (tnr ? nombreTorneo(tnr) : "Centroamericano 2026 (todos los torneos)") + " · " + hora(new Date()),
                pie: "Centroamericano 2026 · ajedrez-integral.com",
                bloques: b, fotos: [],
            };
            await descargarPdf(doc, "informe-final-arbitros-centroamericano-2026" + (tnr ? "-" + tnr : "") + ".pdf");
        } catch (e) {
            avisar("No se pudo armar el informe: " + (e.message || e), true);
        } finally { $("r-informe").disabled = false; }
    }

    // ------------------------------------------------------------- arranque

    // Cada 6 s se miran los avisos y el avance (es lo urgente); los enlaces cada 18 s (quién está
    // conectado), el Drive y las copias cada minuto, y el registro cada 30 s si está a la vista.
    // El interruptor «Modo ensayo»: cambia lo que se ve (reales o de prueba) y vuelve a leer todo.
    async function cambiarModo() {
        ensayo = $("modo-ensayo").checked;
        $("aviso-ensayo").hidden = !ensayo;
        ponerTitulo();
        await recargarTodo();
        avisar(ensayo ? "Modo ensayo: ves solo los torneos de prueba." : "Volviste a los torneos reales.");
    }

    // Vuelve a leer todo con el modo y el evento de ahora (y avisa a Transmisión y a LiveChess, que leen por su lado).
    async function recargarTodo() {
        await cargarTorneos();
        await cargarAsignaciones();
        await Promise.all([cargarAvisos(), cargarTiempos(), cargarPlanillas(), cargarRegistro(), window.CentroamericanoFairPlay.cargar(),
            window.CentroamericanoTransmision.cargar()]);
        document.dispatchEvent(new CustomEvent("mesa-evento"));
    }

    async function pulso() {
        if (document.hidden) return;
        tic++;
        const tareas = [cargarAvisos()];
        if (!torneos.length) tareas.push(cargarTorneos()); // la lectura de los torneos falló o llegó vacía: se vuelve a pedir
        if (tic % 3 === 0) tareas.push(cargarAsignaciones());
        if (tic % 5 === 0 && !$("panel-registro").hidden) tareas.push(cargarRegistro());
        if (tic % 10 === 0) tareas.push(cargarCopias(), cargarDrive());
        if (tic % 5 === 0 && !$("panel-planillas").hidden) tareas.push(cargarPlanillas());
        if (tic % 3 === 0 && !$("panel-tiempos").hidden) tareas.push(cargarTiempos());
        await Promise.all(tareas);
    }

    async function init() {
        for (const id of ["a-torneo", "rp-torneo"]) $(id).addEventListener("change", notaDeRitmo);
        const { data: { session } } = await sb.auth.getSession();
        if (!session) { location.href = "login.html?next=centroamericano-mesas.html"; return; }
        const { data: puede, error } = await sb.rpc("tengo_herramienta", { p_herramienta: "mesa-arbitro" });
        $("cargando").hidden = true;
        if (error || puede !== true) { $("denegado").hidden = false; return; }
        $("app").hidden = false;
        document.querySelectorAll(".cam-pestana").forEach((b) => {
            b.addEventListener("click", () => abrirPanel(b.dataset.panel));
            b.addEventListener("keydown", teclaPestana);
        });
        $("frases").replaceChildren(...FRASES.map((f) => el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "frase", onclick: () => { $("av-texto").value = f; $("av-texto").focus(); } }, f)));
        $("form-aviso").addEventListener("submit", enviarAviso);
        $("resumen-actualizar").addEventListener("click", actualizarResumen);
        $("resumen-pdf").addEventListener("click", reportePdf);
        $("resumen-hojas").addEventListener("click", hojasPapelPdf);
        $("codigos-pdf").addEventListener("click", codigosPdf);
        $("modo-ensayo").addEventListener("change", cambiarModo);
        $("g-guardar").addEventListener("click", guardarGrupo);
        $("claves-bloque-guardar").addEventListener("click", guardarBloque);
        $("form-asignar").addEventListener("submit", crear);
        // «Hasta el día…»: el día solo se pide con esa opción; si la organización elige otra, ya no se cambia sola.
        const verFecha = () => { const f = $("a-vence").value === "fecha"; for (const id of ["a-vence-fecha", "a-vence-fecha-ayuda"]) $(id).hidden = !f; document.querySelector('label[for="a-vence-fecha"]').hidden = !f; };
        $("a-vence").addEventListener("change", (e) => { e.target.dataset.tocado = "1"; verFecha(); });
        $("a-vence").addEventListener("cara", verFecha);
        verFecha();
        $("abrir-nuevo").addEventListener("click", () => { $("nuevo").open = true; $("a-arbitro").focus(); });
        $("abrir-reparto").addEventListener("click", () => { $("reparto").open = true; $("rp-mesas").focus(); });
        $("soy-el-unico").addEventListener("click", soyElUnico);
        for (const id of ["rp-mesas", "rp-arbitros"]) $(id).addEventListener("input", vistaReparto);
        $("rp-torneo").addEventListener("change", vistaReparto);
        $("rp-leer").addEventListener("click", leerMesas);
        $("rp-crear").addEventListener("click", repartir);
        $("imprimir-qr").addEventListener("click", imprimirQr);
        $("tm-todas-si").addEventListener("click", () => todasLasMesasEnTodas(true));
        $("tm-todas-no").addEventListener("click", () => todasLasMesasEnTodas(false));
        $("conc-todas-si").addEventListener("click", () => concentracionTodas(true));
        $("conc-todas-no").addEventListener("click", () => concentracionTodas(false));
        $("ct-pedir").addEventListener("click", pedirTiempos);
        $("ct-pdf").addEventListener("click", tiemposPdf);
        $("ct-torneo").addEventListener("change", pintarTiempos);
        $("ct-ultimas").addEventListener("change", pintarTiempos);
        $("pl-actualizar").addEventListener("click", () => { cargarPlanillas(); cargarDrive(); });
        $("pl-torneo").addEventListener("change", pintarPlanillas);
        $("pl-ronda").addEventListener("change", pintarPlanillas);
        $("drive-conectar").addEventListener("click", conectarDrive);
        $("drive-reintentar").addEventListener("click", reintentarDrive);
        $("copia-ahora").addEventListener("click", copiaAhora);
        $("copia-restaurar").addEventListener("click", () => $("copia-archivo").click());
        $("copia-archivo").addEventListener("change", restaurarArchivo);
        window.CentroamericanoFairPlay.iniciar({ raiz: $("fp-app"), principal: true, dentro, visible: () => !$("panel-fairplay").hidden });
        // La transmisión se lee aunque la pestaña no esté abierta (cada 10 s): su contador avisa desde cualquier pestaña.
        window.CentroamericanoTransmision.iniciar({ raiz: $("tx-app"), principal: true, enlaces: $("tx-encargados"), contador: $("contador-tx"), dentro });
        // «Llamar al principal»: recibirlas en el celular (y el reloj) y los QR del personal de apoyo del evento elegido.
        if (window.CentroamericanoApoyoOrg) window.CentroamericanoApoyoOrg.iniciar({ raiz: $("llamadas-principal"), evento: () => eventoElegido });
        // LiveChess (centroamericano-vivo-conectar.js) pregunta qué torneos son del evento elegido.
        window.MesaEvento = { dentro: (tnr) => dentro(tnr), tnrs: () => torneos.map((t) => t.tnr), evento: () => eventoElegido };
        $("evento-elegido").addEventListener("change", cambiarEvento);
        $("cr-mostrar").addEventListener("click", () => { crPedido = true; mostrarChessResults(); $("g-codigo").focus(); });
        $("r-actualizar").addEventListener("click", cargarRegistro);
        $("r-torneo").addEventListener("change", cargarRegistro);
        $("r-tipo").addEventListener("change", pintarRegistro);
        $("act-arbitro").addEventListener("change", pintarActividad);
        $("act-tipo").addEventListener("change", pintarActividad);
        $("r-pdf").addEventListener("click", bajarPdf);
        $("r-informe").addEventListener("click", informeFinalPdf);
        vincular = window.MesaPareoVincular ? window.MesaPareoVincular.iniciar({
            raiz: $("pareo-vincular"), sb, C, el, ensayo: () => ensayo, torneos: () => todosAbiertos,
            evento: () => eventoFijo, // con evento fijo, los de Pareo se vinculan a ese (no se elige otro)
            eventos: () => [...new Set(todosAbiertos.map((t) => eventoDe.get(t.tnr)).filter((e) => marcas.get(e) !== "centroamericano" && e !== EVENTO_VIEJO))],
            // Al vincular, la ventana pasa al evento donde quedó el torneo.
            alVincular: async () => {
                const caja = $("pareo-vincular");
                if (caja && caja.__evento) eventoElegido = caja.__evento;
                await recargarTodo();
            },
        }) : null;
        await cargarTorneos();
        await cargarAsignaciones();
        await Promise.all([cargarAvisos(), cargarCopias(), cargarDrive()]);
        if (window.CentroamericanoApoyoOrg) window.CentroamericanoApoyoOrg.recargar(); // ya con el evento elegido
        // Sin clave todavía: lo primero que hay que hacer es ponerla.
        // «#torneos» (desde la Mesa del árbitro: «Pareo Integral») abre la pestaña Torneos, con los de Pareo arriba.
        const hash = location.hash.replace("#", "") === "torneos" ? "claves" : location.hash.replace("#", "");
        abrirPanel(PANELES.includes(hash) ? hash : torneos.some(listo) ? "ronda" : "claves");
        setInterval(pulso, TIC_MS);
        setInterval(() => { if (rondaDeFaltan) pintarFaltan(rondaDeFaltan); }, 15000); // el tiempo de espera corre solo
    }

    init().catch((e) => { $("cargando").hidden = true; avisar("No se pudo abrir la página: " + (e.message || e), true); });
})();

/*! rev bfb5bbb0d2d82f9f */
