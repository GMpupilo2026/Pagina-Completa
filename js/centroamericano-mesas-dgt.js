/* Mesa del árbitro, pestaña Transmisión: «Tableros DGT por USB».

   Abre «Transmitir sin LiveChess» (pareo-dgt.html) aquí adentro, con el evento
   elegido arriba: lo que leen los tableros se publica en ese evento
   (js/pareo-dgt-mesa.js) y lo muestran la pantalla de arriba y la del
   encargado de transmisión, junto a los tableros de LiveChess.

   No se abre sola al entrar a la pestaña: la página de los tableros vuelve a
   abrir los puertos USB que ya conoce, y eso solo tiene sentido en la
   computadora de los tableros. Solo el principal (esta página exige su
   cuenta); el encargado mira desde su QR.

   Ver «Los tableros USB en la Mesa del árbitro» en docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";

    const $ = (id) => document.getElementById(id);
    let abiertoCon = null;   // el evento con que se abrió el marco

    const evento = () => (window.MesaEvento && window.MesaEvento.evento ? window.MesaEvento.evento() : "") || "";
    const direccion = (ev, enMesa) => "pareo-dgt.html?evento=" + encodeURIComponent(ev) + (enMesa ? "&en-mesa=1" : "");

    function pintar() {
        const ev = evento();
        const boton = $("tx-usb-abrir"), enlace = $("tx-usb-pestana"), estado = $("tx-usb-estado");
        if (!boton) return;
        enlace.href = ev ? direccion(ev, false) : "pareo-dgt.html";
        boton.disabled = !ev || abiertoCon === ev;
        if (!ev) { estado.textContent = "Elige arriba el evento: los tableros se publican en él."; return; }
        if (abiertoCon === null) estado.textContent = "Los tableros se publicarán en «" + ev + "».";
        else if (abiertoCon === ev) estado.textContent = "Abierto aquí abajo: los tableros se publican en «" + ev + "».";
        else {
            estado.textContent = "Los tableros siguen publicando en «" + abiertoCon + "». Para pasarlos a «" + ev + "», vuelve a abrirlos (se reconectan solos).";
            boton.textContent = "Volver a abrir con «" + ev + "»";
            boton.disabled = false;
        }
    }

    function abrir() {
        const ev = evento();
        if (!ev) return;
        const caja = $("tx-usb-marco");
        caja.textContent = "";
        const marco = document.createElement("iframe");
        marco.src = direccion(ev, true);
        marco.title = "Transmitir sin LiveChess: los tableros DGT por USB";
        // Web Serial en un marco del mismo sitio necesita su permiso explícito.
        marco.setAttribute("allow", "serial");
        marco.className = "w-full rounded-xl border border-brand-200 dark:border-brand-700 bg-white dark:bg-brand-950";
        marco.style.height = "85vh";
        caja.append(marco);
        caja.hidden = false;
        abiertoCon = ev;
        $("tx-usb-abrir").textContent = "Conectar los tableros en esta computadora";
        $("tx-usb-abrir").setAttribute("aria-expanded", "true");
        pintar();
    }

    document.addEventListener("DOMContentLoaded", () => {
        if (!$("tx-usb")) return;
        $("tx-usb-abrir").addEventListener("click", abrir);
        const sel = $("evento-elegido");
        if (sel) sel.addEventListener("change", () => setTimeout(pintar, 0));
        // La lista de eventos llega después de cargar: se vuelve a pintar al entrar a la pestaña.
        const pest = $("pest-transmision");
        if (pest) pest.addEventListener("click", pintar);
        pintar();
    });
})();

/*! rev bfb5bbb0d2d82f9f */
