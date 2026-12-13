/* «Acta de incidentes» (sección 5 de pareo-dgt.html).

   Lo pidió el dueño el 13/12/2026 (novena tanda de la transmisión del
   Metropolitano): todo lo que pasó en la jornada, cada cosa con su hora,
   para el informe a la federación y para resolver un reclamo («a las 10:42
   el tablero de la mesa 4 marcó una jugada ilegal y se llamó al árbitro»).

   Se anota solo, en esta computadora (localStorage «pareo-dgt-acta», que
   viaja en la copia a otra computadora):
   - cada aviso que aparece (no los informativos): jugadas ilegales o piezas
     que no cuadran, partidas que no arrancaron, tableros sin respuesta,
     cortes de cadena, banderas, relojes detenidos, resultados que no
     cuadran, baterías bajas, internet (el evento «pareo-dgt:avisos» de
     js/pareo-dgt-directo.js), una vez cada uno, con la hora en que
     apareció y solo si sigue ahí unos segundos (ESPERA_MS: al asignar los
     tableros, uno pasa un instante por otra mesa);
   - cada llamada a un árbitro, a mano o automática por sector
     (js/pareo-dgt-llamar.js), cada cambio de tablero por uno de repuesto
     y cada jugada corregida a mano (el evento «pareo-dgt:incidente»).
   En el ensayo de la sala no se anota nada.

   «Bajar el acta en PDF» arma el del día elegido con js/reporte-pdf.js y la
   marca de agua de Ajedrez Integral (js/marca-agua.js): un resumen por tipo,
   la lista hora por hora (en hora de Costa Rica) y el espacio para el nombre
   y la firma del árbitro principal.

   Ver «La novena tanda» en docs/decisiones/juegos-y-torneos.md. */
(function (raiz) {
    "use strict";

    const MAX = 1500;
    // De la clave del aviso (o el tipo del incidente), qué fue: [regla, una, varias].
    const TIPOS = [
        [/^trabada-/, "pieza que no cuadraba (¿jugada ilegal?)", "piezas que no cuadraban (¿jugadas ilegales?)"],
        [/^sin-arrancar-/, "partida que no arrancó a tiempo", "partidas que no arrancaron a tiempo"],
        [/^sin-respuesta-/, "tablero sin respuesta", "tableros sin respuesta"],
        [/^corte-/, "corte de cadena", "cortes de cadena"],
        [/^bandera-/, "bandera caída", "banderas caídas"],
        [/^parado-/, "reloj detenido", "relojes detenidos"],
        [/^no-cuadra-/, "resultado que no cuadraba con el tablero", "resultados que no cuadraban con el tablero"],
        [/^bateria-pc-/, "vez sin cargador en la computadora de los tableros", "veces sin cargador en la computadora de los tableros"],
        [/^bateria-/, "reloj con la batería baja", "relojes con la batería baja"],
        [/^sin-red/, "corte de internet", "cortes de internet"],
        [/^llamada$/, "llamada a un árbitro", "llamadas a árbitros"],
        [/^repuesto$/, "cambio de tablero", "cambios de tablero"],
        [/^correccion$/, "jugada corregida a mano", "jugadas corregidas a mano"],
    ];
    const tipoDe = (clave) => TIPOS.find(([re]) => re.test(clave || "")) || null;

    const diaCR = (ms) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" });
    const horaCR = (ms) => new Date(ms).toLocaleTimeString("es-CR", { timeZone: "America/Costa_Rica", hour: "2-digit", minute: "2-digit", hour12: false });
    // «Tablero 12 (Sub-12, mesa 4): …» → lo que pasó sin repetir dónde.
    const sinDonde = (texto) => String(texto || "").replace(/^Tablero (\d+) \([^)]*\):\s*/, "Tablero $1: ");

    // Las entradas de un día, en orden.
    function delDia(entradas, dia) {
        return (entradas || []).filter((e) => diaCR(e.hora) === dia).sort((a, b) => a.hora - b.hora);
    }

    // El documento del acta para ReportePDF.generar. d: { torneo, dia, diaLargo, entradas, principal }.
    function documento(d) {
        const xs = delDia(d.entradas, d.dia);
        const bloques = [];
        const cuenta = TIPOS.map(([re, una, varias]) => { const n = xs.filter((e) => re.test(e.clave)).length; return n ? n + " " + (n === 1 ? una : varias) : ""; }).filter(Boolean);
        bloques.push({ tipo: "titulo", texto: "Resumen" });
        bloques.push({ tipo: "parrafo", texto: xs.length ? xs.length + " incidente" + (xs.length === 1 ? "" : "s") + " anotado" + (xs.length === 1 ? "" : "s") + " por la transmisión de los tableros." : "La transmisión no anotó ningún incidente este día." });
        if (cuenta.length) bloques.push({ tipo: "lista", items: cuenta });
        if (xs.length) {
            bloques.push({ tipo: "titulo", texto: "Hora por hora" });
            bloques.push({ tipo: "tabla", encabezados: ["Hora", "Dónde", "Qué pasó"], anchos: [1, 2.2, 6], filas: xs.map((e) => [horaCR(e.hora), e.donde || "—", sinDonde(e.texto)]) });
        }
        bloques.push({ tipo: "nota", texto: "Lo anota solo la herramienta «Transmitir sin LiveChess» de Pareo para DGT, en la computadora de los tableros, en hora de Costa Rica. Un aviso dice lo que vio el tablero: la decisión es siempre del árbitro." });
        bloques.push({ tipo: "titulo", texto: "Árbitro principal" });
        bloques.push({ tipo: "parrafo", texto: "Nombre: " + (String(d.principal || "").trim() || "______________________________________") });
        bloques.push({ tipo: "parrafo", texto: "Firma: ______________________________________" });
        return {
            titulo: "Acta de incidentes de la transmisión",
            subtitulo: [String(d.torneo || "").trim(), d.diaLargo || d.dia, "Ajedrez Integral"].filter(Boolean).join(" · "),
            autor: "Ajedrez Integral",
            bloques,
            fotos: [],
        };
    }

    const api = { TIPOS, tipoDe, diaCR, delDia, documento, sinDonde };
    if (typeof module === "object" && module.exports) { module.exports = api; return; }

    const $ = (id) => document.getElementById(id);
    const CLAVE = "pareo-dgt-acta", CLAVE_PRINCIPAL = "pareo-dgt-acta-principal";
    const enEnsayo = () => window.PareoDGTSimulador && window.PareoDGTSimulador.activo();
    let entradas = leer();

    function leer() { try { const a = JSON.parse(localStorage.getItem(CLAVE) || "[]"); return Array.isArray(a) ? a : []; } catch (_) { return []; } }
    function guardar() {
        if (entradas.length > MAX) entradas = entradas.slice(-MAX);
        try { localStorage.setItem(CLAVE, JSON.stringify(entradas)); } catch (_) { /* nada */ }
        pintar();
    }

    function anotar(e) {
        if (enEnsayo() || !tipoDe(e.clave)) return;
        entradas.push({ hora: e.hora || Date.now(), clave: String(e.clave), texto: String(e.texto || "").slice(0, 400), donde: String(e.donde || "").slice(0, 120) });
        guardar();
    }

    // Un aviso se anota una vez por clave y lugar (su texto cambia con los
    // minutos: «hace 6 min», «hace 7 min»), con la hora en que apareció, y
    // solo si sigue ahí ESPERA_MS después: al asignar los tableros, uno pasa
    // un instante por otra mesa y su aviso no debe quedar en un acta oficial.
    const ESPERA_MS = window.PAREO_DGT_ACTA_ESPERA_MS || 15000;
    const avisoVisto = new Set(entradas.map((e) => e.clave + "|" + e.donde));
    let pendientes = new Map();   // clave|lugar → { hora, clave, texto, donde }
    document.addEventListener("pareo-dgt:avisos", (ev) => {
        const ahora = new Map();
        for (const a of ev.detail || []) {
            if (a.tipo === "info" || !tipoDe(a.clave) || enEnsayo()) continue;
            const de = /^Tablero \d+ \(([^)]*)\)/.exec(a.texto || "");
            const donde = a.donde || (de ? de[1] : "");
            const k = a.clave + "|" + donde;
            if (avisoVisto.has(k)) continue;
            const antes = pendientes.get(k);
            ahora.set(k, { hora: antes ? antes.hora : Date.now(), clave: a.clave, texto: a.texto, donde });
        }
        pendientes = ahora;
    });
    setInterval(() => {
        for (const [k, e] of pendientes) {
            if (Date.now() - e.hora < ESPERA_MS || avisoVisto.has(k)) continue;
            avisoVisto.add(k);
            pendientes.delete(k);
            anotar(e);
        }
    }, 1000);
    // Una llamada o un cambio de tablero se anota cada vez (llamar dos veces a la misma mesa son dos llamadas).
    document.addEventListener("pareo-dgt:incidente", (ev) => {
        const d = ev.detail || {};
        anotar({ clave: d.tipo, texto: d.texto, donde: d.donde });
    });

    function dias() {
        const ds = new Set(entradas.map((e) => diaCR(e.hora)));
        ds.add(diaCR(Date.now()));
        return [...ds].sort().reverse();
    }

    function pintar() {
        const sel = $("acta-dia");
        if (!sel) return;
        const antes = sel.value;
        const ds = dias();
        if (sel.dataset.firma !== ds.join()) {
            sel.dataset.firma = ds.join();
            sel.textContent = "";
            for (const d of ds) {
                const o = document.createElement("option");
                o.value = d;
                o.textContent = HoraCR.fecha(new Date(d + "T12:00:00-06:00"), { weekday: "long", day: "numeric", month: "long" });
                sel.append(o);
            }
            if (ds.includes(antes)) sel.value = antes;
        }
        const xs = delDia(entradas, sel.value);
        $("acta-resumen").textContent = xs.length ? xs.length + " incidente" + (xs.length === 1 ? "" : "s") + " ese día; el último, a las " + HoraCR.hora(new Date(xs[xs.length - 1].hora), { hour: "2-digit", minute: "2-digit", hour12: false }) + "." : "Ningún incidente anotado ese día.";
    }

    async function bajar() {
        const dia = $("acta-dia").value;
        const torneo = ($("publico-titulo") && $("publico-titulo").value) || "";
        const doc = documento({ torneo, dia, diaLargo: $("acta-dia").selectedOptions[0] ? $("acta-dia").selectedOptions[0].textContent : dia, entradas, principal: $("acta-principal").value });
        $("acta-msg").textContent = "Armando el PDF…";
        try {
            try { doc.marca = window.MarcaAgua ? await window.MarcaAgua.preparar() : null; } catch (_) { doc.marca = null; }
            const blob = await window.ReportePDF.generar(doc);
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "acta-incidentes-" + dia + ".pdf";
            document.body.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 10000);
            $("acta-msg").textContent = "Listo: «" + a.download + "» quedó en Descargas." + (doc.marca ? "" : " Salió sin la marca de agua porque no se pudo cargar: vuelve a bajarlo con internet.");
        } catch (e) {
            $("acta-msg").textContent = "No se pudo armar el PDF (" + (e && e.message ? e.message : e) + ").";
        }
    }

    document.addEventListener("DOMContentLoaded", () => {
        if (!$("directo-acta")) return;
        try { $("acta-principal").value = localStorage.getItem(CLAVE_PRINCIPAL) || ""; } catch (_) { /* nada */ }
        $("acta-principal").addEventListener("change", () => { try { localStorage.setItem(CLAVE_PRINCIPAL, $("acta-principal").value); } catch (_) { /* nada */ } });
        $("acta-dia").addEventListener("change", pintar);
        $("acta-bajar").addEventListener("click", bajar);
        pintar();
    });

    raiz.PareoDGTActa = Object.assign({}, api, { entradas: () => entradas.slice() });
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
