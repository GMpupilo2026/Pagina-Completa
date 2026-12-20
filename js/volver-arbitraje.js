/* «← Volver al panel de arbitraje»: el regreso a arbitro.html desde una
   herramienta, un seminario o lo que se abrió desde ese panel.

   Una sola copia para las dos clases de página que abren las herramientas:
   las de la Academia (la pide js/acceso-vigente.js) y las públicas con
   candado (js/candado-herramienta.js, que no tienen migas); y la vitrina,
   adonde lleva «Cómo conseguir la licencia».

   Quién lo ve:
   - la cuenta de árbitro, siempre: ese panel es su inicio. Queda anotado en
     el aparato con el id de la cuenta, para que en un aparato compartido no
     le salga a otra persona;
   - quien instruye (administración, un organizador), solo si entró por el
     panel en esta pestaña, y hasta que pasa por el de la Academia: si no, le
     saldría en todo el sitio.

   No es un permiso: es un enlace. Ver «El regreso al panel de arbitraje» en
   docs/decisiones/permisos-y-roles.md. */
(function () {
    "use strict";
    if (window.VolverArbitraje) return;
    const CLAVE = "panel_arbitraje_v1"; // la misma que miran acceso-vigente.js y candado-herramienta.js
    const ID = "volver-arbitraje";
    // Donde salir tiene sus propios pasos (la asistencia, el examen), o ya se está en el panel.
    const SIN_REGRESO = new Set(["arbitro.html", "clases.html", "sesion.html", "examen.html", "login.html"]);

    function pagina() {
        return (location.pathname.split("/").pop() || "index.html").replace(/(\.html)?$/, ".html");
    }
    function leer(donde) {
        try { return window[donde].getItem(CLAVE); } catch (e) { return null; }
    }
    /* Lo llama el panel al abrirse. */
    function anotar(uid, esArbitro) {
        try {
            sessionStorage.setItem(CLAVE, uid);
            if (esArbitro) localStorage.setItem(CLAVE, uid);
            else if (localStorage.getItem(CLAVE) === uid) localStorage.removeItem(CLAVE);
        } catch (e) { /* sin almacenamiento: no hay regreso, la herramienta sigue igual */ }
    }
    function quitar() {
        const n = document.getElementById(ID);
        if (n) n.remove();
    }
    function mostrar(base) {
        // Dentro de un marco (los tableros DGT en la Mesa del árbitro) no va.
        if (document.getElementById(ID) || SIN_REGRESO.has(pagina()) || window.top !== window.self) return;
        const header = document.getElementById("header");
        if (!header) return;
        const nav = document.createElement("nav");
        nav.id = ID;
        nav.setAttribute("aria-label", "Regreso al panel de arbitraje");
        nav.className = "print:hidden bg-brand-100 dark:bg-brand-900 border-b border-brand-200 dark:border-brand-700";
        const caja = document.createElement("div");
        caja.className = "max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2";
        const a = document.createElement("a");
        a.href = (base || "") + "arbitro.html";
        a.className = "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold bg-accent-500 hover:bg-accent-600 text-brand-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 focus-visible:ring-offset-2";
        const flecha = document.createElement("span");
        flecha.setAttribute("aria-hidden", "true");
        flecha.textContent = "←";
        a.append(flecha, document.createTextNode("Volver al panel de arbitraje"));
        caja.append(a);
        nav.append(caja);
        const migas = document.getElementById("migas");
        (migas ? migas.parentElement : header).after(nav);
    }
    /* Lo muestra solo si esta cuenta viene del panel. */
    function revisar(uid, base) {
        if (uid && (leer("sessionStorage") === uid || leer("localStorage") === uid)) mostrar(base);
    }

    window.VolverArbitraje = { anotar, mostrar, revisar, quitar };
})();

/*! rev bfb5bbb0d2d82f9f */
