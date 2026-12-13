/* «Al reloj del principal»: los avisos graves de los tableros DGT, al celular
   y, con él, al Galaxy Watch del principal.

   Lo pidió el dueño el 10/12/2026: en la sala el principal camina entre las
   mesas y no está mirando la computadora de los tableros. Van cinco clases de
   aviso, cada una con su casilla: cayó una bandera, un tablero (o la cadena
   entera) no contesta, una pieza que no cuadra hace 30 s, un resultado de
   chess-results que no cuadra con el tablero y una ronda que terminó entera.
   Lo demás (batería, salud, repeticiones, mesas sin tablero) se queda en la
   pantalla.

   La notificación la manda el servidor (Edge Function pareo-dgt, accion
   «reloj»), con la misma pieza que las llamadas de los árbitros: solo a quien
   organiza el evento y encendió «Recibir las llamadas en este celular». Por eso
   funciona solo dentro de la Mesa del árbitro, que abre esta página con
   ?evento=. Si llegan varios avisos casi a la vez (una cadena que se corta),
   van juntos en una sola notificación: diez vibraciones seguidas no se leen.
   Lo que ya se mandó no se repite al recargar la página. Un aviso que se fue
   y volvió (el tablero contestó y se volvió a caer) se manda otra vez, pero no
   antes de REPETIR_MS: un cable flojo que va y viene no hace vibrar el reloj
   cada pocos segundos.

   Ver «Los avisos al reloj del principal» en docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";

    const $ = (id) => document.getElementById(id);
    const EVENTO = (new URLSearchParams(location.search).get("evento") || "").trim().slice(0, 120);
    const CLAVE = "pareo-dgt-reloj";
    const JUNTAR_MS = window.PAREO_DGT_RELOJ_JUNTAR_MS || 4000;   // lo que llega en este rato va en una sola
    const RECORDAR_MS = 6 * 3600 * 1000;                           // lo mandado no se repite en 6 h…
    const REPETIR_MS = window.PAREO_DGT_RELOJ_REPETIR_MS || 5 * 60 * 1000;   // …salvo que se fue y volvió, y no antes de esto

    // De qué clase es cada aviso de la sala (por el comienzo de su clave).
    function claseDe(clave) {
        if (/^bandera-/.test(clave)) return "bandera";
        // La computadora de los tableros por apagarse (js/pareo-dgt-bateria.js): se corta todo, como una cadena.
        if (/^(sin-respuesta|corte)-/.test(clave) || clave === "bateria-pc-baja") return "senal";
        if (/^trabada-/.test(clave)) return "pieza";
        if (/^no-cuadra-/.test(clave)) return "resultado";
        if (/^ronda-terminada-/.test(clave)) return "ronda";
        return "";
    }

    function leer() {
        try {
            const e = JSON.parse(localStorage.getItem(CLAVE) || "{}");
            const mandados = {};
            for (const [k, v] of Object.entries(e.mandados && typeof e.mandados === "object" ? e.mandados : {})) if (Date.now() - Number(v) < RECORDAR_MS) mandados[k] = Number(v);
            return { bandera: e.bandera !== false, senal: e.senal !== false, pieza: e.pieza !== false, resultado: e.resultado !== false, ronda: e.ronda !== false, mandados };
        } catch (_) { return { bandera: true, senal: true, pieza: true, resultado: true, ronda: true, mandados: {} }; }
    }
    const estado = leer();
    function guardar() {
        try { localStorage.setItem(CLAVE, JSON.stringify(estado)); } catch (_) { /* sigue en memoria */ }
    }

    const hora = () => window.HoraCR ? HoraCR.hora(new Date(), { hour: "2-digit", minute: "2-digit", hour12: false }) : "";
    const API = () => window.PareoDGTPagina;

    // El título es lo que se lee en el reloj: qué pasó y dónde, corto.
    function tituloDe(a) {
        const donde = a.donde ? " · " + a.donde : "";
        if (/^bandera-/.test(a.clave)) return "Cayó una bandera" + donde;
        if (/^sin-respuesta-/.test(a.clave)) return "Tablero sin señal" + donde;
        if (a.clave === "bateria-pc-baja") return "La computadora de los tableros se queda sin batería";
        if (/^corte-todo-/.test(a.clave)) return "Ningún tablero de la cadena contesta";
        if (/^corte-/.test(a.clave)) return "Se cortó la cadena de tableros";
        if (/^trabada-/.test(a.clave)) return "Una pieza no cuadra" + donde;
        if (/^no-cuadra-/.test(a.clave)) return "Un resultado no cuadra" + donde;
        if (/^ronda-terminada-/.test(a.clave)) return "Terminó la ronda" + donde;
        return "Aviso de los tableros" + donde;
    }

    function pintarEstado(texto, malo) {
        const p = $("directo-reloj-estado");
        if (!p) return;
        p.textContent = texto;
        p.dataset.error = malo ? "1" : "";
        p.classList.toggle("text-red-700", !!malo);
        p.classList.toggle("dark:text-red-300", !!malo);
    }

    async function mandar(titulo, cuerpo, etiqueta, claves) {
        if (!API() || !API().funcion) return;
        if (window.PareoDGTSimulador && window.PareoDGTSimulador.activo()) return;   // el ensayo de la sala no llama al reloj del principal
        try {
            const r = await API().funcion({ accion: "reloj", evento: EVENTO, titulo, cuerpo, etiqueta });
            const n = Number(r && r.mandados) || 0;
            for (const k of claves) estado.mandados[k] = Date.now();
            guardar();
            if (n) {
                pintarEstado("Último aviso al reloj, a las " + hora() + ": «" + titulo + "». Llegó a " + n + " aparato" + (n === 1 ? "" : "s") + ".");
                API().anotar("Al reloj del principal: «" + titulo + "».");
            } else {
                pintarEstado("«" + titulo + "» no le llegó a ningún celular: nadie que organice el evento encendió «Recibir las llamadas en este celular» en la Mesa del árbitro (Ayuda y avisos), o su celular dejó de estar suscrito.", true);
                API().anotar("Al reloj del principal: «" + titulo + "» no le llegó a ningún celular.", { error: true });
            }
        } catch (e) {
            const msg = (e && e.message) || String(e);
            pintarEstado("No se pudo mandar al reloj: " + msg + ". Los avisos siguen aquí en la pantalla.", true);
            API().anotar("No se pudo mandar el aviso al reloj del principal: " + msg + ".", { error: true });
        }
    }

    let cola = [], espera = null, activos = new Set();
    function juntar() {
        espera = null;
        // Lo que se arregló solo mientras se esperaba (el tablero volvió a contestar) ya no va.
        const xs = cola.filter((a) => activos.has(a.clave));
        cola = [];
        if (!xs.length) return;
        if (xs.length === 1) {
            const a = xs[0];
            mandar(tituloDe(a), a.texto, a.clave.replace(/[^\w.:-]/g, "").slice(0, 50), [a.clave]);
            return;
        }
        const titulos = xs.map(tituloDe);
        mandar(xs.length + " avisos de los tableros", titulos.join(". ") + ".", "varios-" + Date.now(), xs.map((a) => a.clave));
    }

    // Cada vez que cambian los avisos de la sala llega la lista entera.
    const seFue = new Set();   // mandados que dejaron de estar (el tablero volvió a contestar)
    document.addEventListener("pareo-dgt:avisos", (ev) => {
        if (!EVENTO) return;
        const xs = ev.detail || [];
        const ahora = new Set(xs.map((a) => a.clave));
        for (const k of activos) if (!ahora.has(k) && estado.mandados[k]) seFue.add(k);
        activos = ahora;
        for (const a of xs) {
            const c = claseDe(a.clave);
            if (!c || !estado[c] || cola.some((x) => x.clave === a.clave)) continue;
            const antes = estado.mandados[a.clave];
            if (antes && !(seFue.has(a.clave) && Date.now() - antes >= REPETIR_MS)) continue;
            seFue.delete(a.clave);
            cola.push(a);
        }
        if (cola.length && !espera) espera = setTimeout(juntar, JUNTAR_MS);
    });

    document.addEventListener("DOMContentLoaded", () => {
        if (!$("directo-reloj")) return;
        if (!EVENTO) return;   // sin evento no hay a quién: queda el texto que lo explica
        $("directo-reloj-fuera").hidden = true;
        $("directo-reloj-tipos").hidden = false;
        $("directo-reloj-probar").hidden = false;
        for (const c of document.querySelectorAll("input[data-reloj]")) {
            c.checked = !!estado[c.dataset.reloj];
            c.addEventListener("change", () => { estado[c.dataset.reloj] = c.checked; guardar(); });
        }
        $("directo-reloj-probar").addEventListener("click", () => {
            pintarEstado("Mandando la prueba…");
            mandar("Prueba de los tableros DGT", "Si esto vibra en tu reloj, los avisos de los tableros te van a llegar.", "prueba", []);
        });
    });

    window.PareoDGTReloj = { claseDe, tituloDe };
})();

/*! rev bfb5bbb0d2d82f9f */
