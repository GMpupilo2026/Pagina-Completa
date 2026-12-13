/* La batería de la computadora de los tableros, en pareo-dgt.html (sección 5).
   Décima tanda, 13/12/2026.

   Si alguien desenchufa la computadora (o se suelta el cargador), sigue
   andando con la batería hasta que se apaga a media ronda, y con ella toda
   la transmisión. Con la API de la batería de Chrome y Edge
   (navigator.getBattery, no pide permiso), se suman dos avisos a la lista de
   la sección (PareoDGTDirecto.agregarAlertas): «sin cargador» (un aviso, en
   cuanto pasa) y «batería baja» (un problema, con 20 % o menos y sin
   cargar), que suena y llega al reloj del principal como los demás. Se anota
   cada vez que se desenchufa y se vuelve a enchufar, para el ensayo y la
   bitácora de cortes.

   La batería de las tablets de los árbitros llegaría al principal por la
   base: va aparte. Ver «La décima tanda» en
   docs/decisiones/juegos-y-torneos.md. */
(function (raiz) {
    "use strict";

    const BAJA = 20;

    // b: { nivel (0-100), cargando } → los avisos para la lista de la sección.
    function alertas(b) {
        if (!b || b.cargando) return [];
        if (b.nivel <= BAJA) return [{ clave: "bateria-pc-baja", tipo: "error", donde: "esta computadora",
            texto: "Esta computadora está sin cargador y le queda " + b.nivel + " % de batería: conéctala ya. Si se apaga, se corta la lectura de los tableros y la transmisión." }];
        return [{ clave: "bateria-pc-sin-cargador", tipo: "aviso", donde: "esta computadora",
            texto: "Esta computadora está sin cargador (" + b.nivel + " % de batería): revisa que el cable siga enchufado." }];
    }

    const api = { BAJA, alertas };
    if (typeof module === "object" && module.exports) { module.exports = api; return; }

    const $ = (id) => document.getElementById(id);
    const D = () => window.PareoDGTDirecto;
    const API = () => window.PareoDGTPagina;
    let bateria = null;           // { nivel, cargando }
    const historial = [];         // [{ hora, cargando, nivel }]: los cambios de enchufe

    function pintar() {
        const p = $("bateria-pc");
        if (!p) return;
        p.textContent = !bateria ? "Este navegador no deja leer la batería: revisa a ojo que la computadora esté enchufada." :
            "Batería de esta computadora: " + bateria.nivel + " %, " + (bateria.cargando ? "enchufada." : "SIN CARGADOR.");
    }

    function leer(b) {
        const antes = bateria;
        bateria = { nivel: Math.round(b.level * 100), cargando: !!b.charging };
        if (antes && antes.cargando !== bateria.cargando) {
            historial.push({ hora: Date.now(), cargando: bateria.cargando, nivel: bateria.nivel });
            const sim = window.PareoDGTSimulador && window.PareoDGTSimulador.activo();
            if (API() && !sim) API().anotar(bateria.cargando ? "Esta computadora volvió a tener cargador (" + bateria.nivel + " %)." : "Esta computadora se quedó sin cargador (" + bateria.nivel + " %).", bateria.cargando ? {} : { error: true });
            document.dispatchEvent(new CustomEvent("pareo-dgt:bateria", { detail: { cargando: bateria.cargando, nivel: bateria.nivel } }));
        }
        pintar();
    }

    document.addEventListener("DOMContentLoaded", () => {
        if (D() && D().agregarAlertas) D().agregarAlertas(() => alertas(bateria));
        pintar();
        if (!navigator.getBattery) return;
        navigator.getBattery().then((b) => {
            const uno = () => leer(b);
            uno();
            b.addEventListener("chargingchange", uno);
            b.addEventListener("levelchange", uno);
        }).catch(() => { /* sin batería que leer: queda el texto de antes */ });
    });

    raiz.PareoDGTBateria = Object.assign({ ahora: () => bateria, historial: () => historial.slice() }, api);
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
