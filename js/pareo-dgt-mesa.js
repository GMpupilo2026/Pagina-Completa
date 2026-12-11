/* «Transmitir sin LiveChess» dentro de la Mesa del árbitro.

   La Mesa (centroamericano-mesas.html, pestaña Transmisión) abre esta página
   adentro, con ?evento=<el evento elegido>&en-mesa=1. Con eso, lo que leen los
   tableros USB se publica en ese evento (centroamericano_dgt_publicar): cada
   5 s si algo cambió, y cada 20 s aunque no, para que el principal y el
   encargado de transmisión sepan que la computadora de los tableros sigue
   viva. Sin ?evento= no se publica nada: la página sigue siendo la herramienta
   suelta de siempre.

   Solo el principal conecta los tableros (lo eligió el dueño): esta página
   exige su sesión; el encargado mira desde su QR, no conecta.

   Ver «Los tableros USB en la Mesa del árbitro» en docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";

    const $ = (id) => document.getElementById(id);
    const q = new URLSearchParams(location.search);
    const EVENTO = (q.get("evento") || "").trim().slice(0, 120);
    const EN_MESA = q.get("en-mesa") === "1" && window.top !== window;
    const CADA_MS = 5000;
    const VIVA_MS = 20000;

    let ultimaFirma = null, ultimaVez = 0, ocupado = false, error = "";

    function pintar(texto, malo) {
        const p = $("directo-mesa");
        if (!p) return;
        p.hidden = false;
        p.textContent = texto;
        p.dataset.error = malo ? "1" : "";
        p.classList.toggle("text-red-700", !!malo);
        p.classList.toggle("dark:text-red-300", !!malo);
    }

    async function publicar() {
        const D = window.PareoDGTDirecto;
        if (ocupado || !D || !window.sb) return;
        if (window.PareoDGTSimulador && window.PareoDGTSimulador.activo()) return;   // el ensayo de la sala no llega a la Mesa del árbitro
        const filas = D.puertos() ? D.filas() : [];
        const firma = DgtMesa.firma(filas);
        // Sin puertos y ya avisado que no hay nada: no se insiste.
        if (firma === ultimaFirma && (!D.puertos() || Date.now() - ultimaVez < VIVA_MS)) return;
        ocupado = true;
        try {
            const { error: e } = await sb.rpc("centroamericano_dgt_publicar", { p_evento: EVENTO, p_tableros: filas });
            if (e) throw e;
            ultimaFirma = firma;
            ultimaVez = Date.now();
            error = "";
            pintar(filas.length
                ? "Se ve en la Mesa del árbitro («" + EVENTO + "»): " + filas.length + " tablero" + (filas.length === 1 ? "" : "s") + " con mesa, a las " + HoraCR.hora(new Date(), { hour: "numeric", minute: "2-digit", second: "2-digit" }).replace(/\.$/, "") + "."
                : "Conectado a la Mesa del árbitro («" + EVENTO + "»). Los tableros con categoría y mesa se verán ahí y en la pantalla del encargado de transmisión.");
        } catch (e) {
            const msg = (e && e.message) || String(e);
            if (msg !== error && window.PareoDGTPagina) window.PareoDGTPagina.anotar("No se pudo publicar en la Mesa del árbitro: " + msg + ". Se vuelve a intentar.", { error: true });
            error = msg;
            pintar("La Mesa del árbitro no está recibiendo los tableros: " + msg + ". Se vuelve a intentar sola; la transmisión a Lichess sigue igual.", true);
        }
        ocupado = false;
    }

    // Dentro de la Mesa sobran el encabezado y las migas: ya están afuera.
    function modoMesa() {
        document.documentElement.dataset.enMesa = "";
        const h = $("header"), m = $("migas");
        if (h) h.hidden = true;
        if (m && m.parentElement) m.parentElement.hidden = true;
        const app = $("app");
        if (app) app.classList.replace("pt-10", "pt-2");
    }

    document.addEventListener("DOMContentLoaded", () => {
        if (EN_MESA) modoMesa();
        if (!EVENTO) return;
        pintar("Conectando con la Mesa del árbitro («" + EVENTO + "»)…");
        setInterval(publicar, CADA_MS);
    });
})();

/*! rev bfb5bbb0d2d82f9f */
