/* «Guía de bolsillo para el equipo» (sección 5 de pareo-dgt.html).

   Lo pidió el dueño el 13/12/2026, para el Metropolitano: una hoja por rol
   con lo que hace cada persona cuando la transmisión avisa algo. Cada
   situación dice primero lo que se lee en la pantalla (`pantalla`), con las
   MISMAS palabras de los avisos: verificar-pareo-dgt-lector.js comprueba que
   cada una siga escrita en el código que la muestra, así que si un aviso
   cambia de texto, la guía no queda diciendo otra cosa.

   El PDF sale con js/reporte-pdf.js y la marca de agua (js/marca-agua.js).

   Ver «La guía de bolsillo, la jugada corregida y el informe de cierre» en
   docs/decisiones/juegos-y-torneos.md. */
(function (raiz) {
    "use strict";

    const ROLES = {
        tableros: "Quien maneja la computadora de los tableros",
        principal: "Árbitro principal",
        mesa: "Árbitro de mesa (con la tablet)",
        sala: "Personal de apoyo en la sala",
    };

    // Cada situación: lo que dice la pantalla (`pantalla`, tal cual), dónde se ve (`donde`) y qué hace cada rol.
    const SITUACIONES = [
        { id: "corte", titulo: "Se cortó la cadena de tableros", pantalla: "dejaron de contestar a la vez", donde: "la lista de avisos de la computadora de los tableros y el reloj del principal", hacer: {
            tableros: "Mira en «Mapa del salón» qué tramo quedó sin señal. Revisa el cable entre el último tablero que contesta y el primero que no, y vuelve a enchufarlo firme. No desconectes el USB de la computadora.",
            principal: "Las partidas siguen sobre el tablero: no se detienen. Lo que se juegue mientras tanto se recupera solo cuando vuelve la señal.",
            sala: "Avísale a quien maneja los tableros qué mesas quedaron sin señal. No toques las piezas ni los relojes." } },
        { id: "corte-todo", titulo: "Ningún tablero de la cadena contesta", pantalla: "Revisa el cable USB y el adaptador", donde: "la lista de avisos y el reloj del principal", hacer: {
            tableros: "Revisa el cable USB, el adaptador y que la cadena tenga corriente. Si todo está bien, revisa los dos cables del primer tablero de la cadena: suele ser ahí.",
            principal: "Las partidas siguen; la transmisión se pone al día sola cuando vuelve la cadena." } },
        { id: "sin-respuesta", titulo: "Un tablero sin señal", pantalla: "no contesta. ¿Se soltó el cable o se apagó?", donde: "la lista de avisos y el reloj del principal", hacer: {
            tableros: "Revisa el cable y la corriente de ese tablero. Si no vuelve, usa «Pasar la partida a otro tablero» con uno de repuesto, o «Anotar a mano».",
            sala: "Si el tablero se apagó, avisa. No lo cambies sin que el árbitro lo autorice." } },
        { id: "trabada", titulo: "Una pieza no cuadra", pantalla: "¿Una pieza mal puesta o una jugada ilegal?", donde: "la lista de avisos y el reloj del principal", hacer: {
            mesa: "Acércate a la mesa. Si fue una jugada ilegal, aplica el reglamento como siempre. Si fue una pieza mal puesta, que la acomoden: la transmisión sigue sola.",
            tableros: "En el panel de la mesa se ven las casillas que no cuadran. Si el tablero leyó mal una jugada, usa «Corregir una jugada»." } },
        { id: "corregir", titulo: "La pantalla muestra una jugada que no se hizo", pantalla: "Corregir una jugada", donde: "el panel de cada mesa, en la computadora de los tableros", hacer: {
            tableros: "Abre «Corregir una jugada» en el panel de la mesa, elige la jugada, escribe la buena y por qué. Queda en la bitácora y en el acta, y la ronda se vuelve a mandar a Lichess.",
            mesa: "Avísale a quien maneja los tableros el número de la jugada y cuál fue la buena (la de la planilla)." } },
        { id: "bandera", titulo: "Cayó una bandera", pantalla: "El resultado lo decide el árbitro.", donde: "la lista de avisos y el reloj del principal", hacer: {
            mesa: "El resultado lo decides tú, como siempre: la pantalla solo avisa.",
            principal: "Revisa que el resultado quede bien en chess-results." } },
        { id: "parado", titulo: "El reloj se detuvo", pantalla: "¿Terminó la partida ahí?", donde: "la lista de avisos, con dos botones", hacer: {
            tableros: "Si la partida terminó, toca «Terminó en…»: lo que muevan después (el análisis) no se transmite. Si siguen jugando, toca «Siguen jugando».",
            mesa: "Confírmale a quien maneja los tableros si la partida terminó." } },
        { id: "no-cuadra", titulo: "Un resultado no cuadra", pantalla: "Revísalo antes de emparejar la ronda siguiente.", donde: "la lista de avisos y el reloj del principal", hacer: {
            principal: "Revisa el resultado con el árbitro de esa mesa y corrígelo en chess-results antes de emparejar la ronda siguiente." } },
        { id: "bateria-reloj", titulo: "Un reloj con la batería baja", pantalla: "el reloj avisa batería baja", donde: "la lista de avisos", hacer: {
            sala: "Cámbiale las pilas al reloj entre partidas, nunca durante una, salvo que el árbitro lo pida." } },
        { id: "bateria-pc", titulo: "La computadora de los tableros sin cargador", pantalla: "Esta computadora está sin cargador", donde: "la lista de avisos y, con poca batería, el reloj del principal", hacer: {
            tableros: "Conecta el cargador ya: si la computadora se apaga, se corta toda la transmisión." } },
        { id: "bateria-tablet", titulo: "Una tablet de árbitro con poca batería", pantalla: "sin cargador: que la conecte ya", donde: "la Mesa del árbitro principal, en la pestaña de los árbitros", hacer: {
            mesa: "Conecta tu tablet al cargador apenas puedas.",
            principal: "La Mesa dice qué tablet está baja: avísale a ese árbitro." } },
        { id: "sin-red", titulo: "Se fue el internet", pantalla: "Sin internet desde las", donde: "la bitácora y la bitácora de cortes", hacer: {
            tableros: "No cierres la página: los tableros se siguen leyendo y lo que falte se manda solo cuando vuelve el internet. Revisa el router o pásate a los datos del celular.",
            principal: "La transmisión pública se atrasa, pero no se pierde nada." } },
        { id: "ronda", titulo: "Empieza una ronda", pantalla: "y la ronda ya está en Lichess. Puede empezar.", donde: "«Cambio de ronda», en la computadora de los tableros", hacer: {
            principal: "Cuando «Cambio de ronda» diga que todos los tableros están listos y la ronda ya está en Lichess, puedes dar el inicio.",
            sala: "Antes de la ronda, arma las piezas en la posición inicial y pon cada reloj en su tiempo.",
            tableros: "Si una mesa sale «piezas sin armar» o «todavía termina la ronda anterior», avísale al personal de la sala." } },
    ];

    // Las situaciones de un rol (o de todos, con rol vacío), en el orden de la lista.
    const deRol = (rol) => SITUACIONES.filter((s) => !rol || s.hacer[rol]);

    // El documento para ReportePDF.generar. rol: una clave de ROLES, o "" para todos (una sección por rol).
    function documento(rol, torneo) {
        const roles = rol ? [rol] : Object.keys(ROLES);
        const bloques = [];
        bloques.push({ tipo: "parrafo", texto: "Qué hacer cuando la transmisión de los tableros avisa algo. Primero, lo que dice la pantalla, con sus mismas palabras; después, lo que haces tú. Ante la duda, la decisión es siempre del árbitro." });
        for (const r of roles) {
            if (!rol) bloques.push({ tipo: "titulo", texto: ROLES[r] });
            for (const s of deRol(r)) {
                bloques.push({ tipo: rol ? "titulo" : "subtitulo", texto: s.titulo });
                bloques.push({ tipo: "parrafo", texto: "La pantalla dice: «…" + s.pantalla + "…» (en " + s.donde + ")." });
                bloques.push({ tipo: "lista", items: [s.hacer[r]] });
            }
        }
        bloques.push({ tipo: "nota", texto: "Sale de «Transmitir sin LiveChess» de Pareo para DGT. Si un aviso cambia, vuelve a bajar la guía: se arma con los textos de la pantalla." });
        return {
            titulo: "Guía de bolsillo" + (rol ? ": " + ROLES[rol] : " del equipo"),
            subtitulo: [String(torneo || "").trim(), "Transmisión de los tableros", "Ajedrez Integral"].filter(Boolean).join(" · "),
            autor: "Ajedrez Integral",
            bloques,
            fotos: [],
        };
    }

    const api = { ROLES, SITUACIONES, deRol, documento };
    if (typeof module === "object" && module.exports) { module.exports = api; return; }

    const $ = (id) => document.getElementById(id);
    async function bajar() {
        const rol = $("guia-rol").value;
        const doc = documento(rol, ($("publico-titulo") && $("publico-titulo").value) || "");
        $("guia-msg").textContent = "Armando el PDF…";
        try {
            try { doc.marca = window.MarcaAgua ? await window.MarcaAgua.preparar() : null; } catch (_) { doc.marca = null; }
            const blob = await window.ReportePDF.generar(doc);
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "guia-de-bolsillo-" + (rol || "equipo") + ".pdf";
            document.body.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 10000);
            $("guia-msg").textContent = "Listo: «" + a.download + "» quedó en Descargas." + (doc.marca ? "" : " Salió sin la marca de agua porque no se pudo cargar: vuelve a bajarla con internet.");
        } catch (e) {
            $("guia-msg").textContent = "No se pudo armar el PDF (" + (e && e.message ? e.message : e) + ").";
        }
    }
    document.addEventListener("DOMContentLoaded", () => {
        if (!$("directo-guia")) return;
        const sel = $("guia-rol");
        for (const [k, v] of [["", "Todo el equipo (una sección por rol)"], ...Object.entries(ROLES)]) {
            const o = document.createElement("option");
            o.value = k;
            o.textContent = v + (k ? " (" + deRol(k).length + " situaciones)" : "");
            sel.append(o);
        }
        $("guia-bajar").addEventListener("click", bajar);
    });
    raiz.PareoDGTGuia = api;
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
