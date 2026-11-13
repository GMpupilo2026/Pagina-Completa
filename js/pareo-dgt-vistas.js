/*
 * Pareo para DGT: cuatro maneras de ver la misma página.
 *
 *   completa  lo de siempre.
 *   paso      una sección a la vez (Anterior / Siguiente), para armar el torneo.
 *   sala      solo estado, tableros, avisos y lo último que pasó: el día del torneo.
 *   resumen   cada sección en una línea con su estado; se abre una a la vez.
 *
 * Solo cambia lo que se pinta: el reglamento de qué se configura no cambia.
 * La vista elegida queda guardada en esta computadora (localStorage). Las
 * reglas de cada vista están en css/pareo-dgt-vistas.css.
 */
(function () {
    "use strict";

    var CLAVE = "pareo-dgt-vista";
    var VISTAS = ["completa", "paso", "sala", "resumen"];
    var PASOS = ["torneos", "archivos", "lichess", "vigilar", "directo", "virtual"];
    var NOMBRE = {
        torneos: "Los torneos",
        archivos: "Dónde quedan los archivos",
        lichess: "Lichess (si se transmite)",
        vigilar: "Vigilar chess-results",
        directo: "Transmitir sin LiveChess",
        virtual: "Probar sin tableros físicos",
        bitacora: "Lo que pasó"
    };
    var BOTON_ABRIR = "bg-white dark:bg-brand-900 border border-brand-200 dark:border-brand-700 text-brand-800 dark:text-brand-100 font-semibold px-3 py-1.5 rounded-lg text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";

    var paso = 0;

    function $(id) { return document.getElementById(id); }
    function secciones() { return Array.prototype.slice.call(document.querySelectorAll("[data-seccion]")); }
    function seccion(clave) { return document.querySelector('[data-seccion="' + clave + '"]'); }
    function texto(el) { return el ? el.textContent.replace(/\s+/g, " ").trim() : ""; }
    function corto(s, n) { return s.length > n ? s.slice(0, n - 1) + "…" : s; }
    function plural(n, uno, varios) { return n + " " + (n === 1 ? uno : varios); }

    function tablerosEnLaTabla() {
        return $("directo-tableros").querySelectorAll("tr").length;
    }

    /* Una línea con lo que dice cada sección ahora mismo. */
    function resumenDe(clave) {
        var n;
        switch (clave) {
            case "torneos":
                n = $("torneos").children.length;
                return n ? plural(n, "torneo", "torneos") : "Ninguno todavía";
            case "archivos":
                return texto($("carpeta-texto"));
            case "lichess":
                return texto($("lichess-estado"));
            case "vigilar":
                return texto($("vigilar-estado"));
            case "directo":
                n = tablerosEnLaTabla();
                return texto($("directo-estado")) + " · " + plural(n, "tablero", "tableros");
            case "virtual":
                n = $("virtuales").children.length;
                return n ? plural(n, "tablero virtual", "tableros virtuales") : "Ninguno";
            case "bitacora":
                n = $("bitacora").children.length;
                return n ? plural(n, "anotación", "anotaciones") + " · última: " + texto($("bitacora").lastElementChild) : "Nada todavía";
        }
        return "";
    }

    /* La franja de arriba, en la vista «sala». */
    function estadoDeSala() {
        var avisos = $("directo-alertas").children.length;
        return [
            texto($("lichess-estado")),
            texto($("vigilar-estado")),
            plural(tablerosEnLaTabla(), "tablero", "tableros"),
            avisos ? plural(avisos, "aviso", "avisos") : "sin avisos"
        ].join(" · ");
    }

    function refrescar() {
        secciones().forEach(function (s) {
            var linea = s.querySelector(".vista-linea");
            if (linea) linea.textContent = corto(resumenDe(s.dataset.seccion), 160);
        });
        $("vista-estado").textContent = estadoDeSala();
    }

    /* Vista «paso»: una sección visible y el texto del paso. */
    function marcarPaso() {
        var clave = PASOS[paso];
        secciones().forEach(function (s) {
            s.classList.toggle("vista-paso-actual", s.dataset.seccion === clave);
        });
        $("paso-texto").textContent = "Paso " + (paso + 1) + " de " + PASOS.length + " · " + NOMBRE[clave];
        $("paso-antes").disabled = paso === 0;
        $("paso-despues").disabled = paso === PASOS.length - 1;
    }

    function irAPaso(i) {
        paso = Math.max(0, Math.min(PASOS.length - 1, i));
        marcarPaso();
        seccion(PASOS[paso]).querySelector("h2").focus();
    }

    /* Vista «resumen»: se abre una sección a la vez. */
    function alternarResumen(s, boton) {
        var abrir = !s.classList.contains("vista-abierta");
        secciones().forEach(function (otra) {
            otra.classList.remove("vista-abierta");
            var b = otra.querySelector(".vista-abrir");
            if (b) { b.setAttribute("aria-expanded", "false"); b.textContent = "Abrir"; }
        });
        if (abrir) {
            s.classList.add("vista-abierta");
            boton.setAttribute("aria-expanded", "true");
            boton.textContent = "Cerrar";
        }
    }

    /* Cada sección recibe su línea de estado y su botón para abrirla. */
    function prepararSecciones() {
        secciones().forEach(function (s) {
            var clave = s.dataset.seccion;
            var h2 = s.querySelector("h2");
            if (!s.id) s.id = "seccion-" + clave;
            h2.tabIndex = -1;

            var linea = document.createElement("p");
            linea.className = "vista-linea mt-1 text-sm text-brand-700 dark:text-brand-200";

            var boton = document.createElement("button");
            boton.type = "button";
            boton.className = "vista-abrir mt-2 " + BOTON_ABRIR;
            boton.textContent = "Abrir";
            boton.setAttribute("aria-expanded", "false");
            boton.setAttribute("aria-controls", s.id);
            boton.setAttribute("aria-label", "Abrir: " + NOMBRE[clave]);
            boton.addEventListener("click", function () { alternarResumen(s, boton); });

            h2.insertAdjacentElement("afterend", linea);
            linea.insertAdjacentElement("afterend", boton);
        });
    }

    function leer() {
        try {
            var v = localStorage.getItem(CLAVE);
            return VISTAS.indexOf(v) >= 0 ? v : "completa";
        } catch (e) {
            return "completa";
        }
    }

    function guardar(v) {
        try { localStorage.setItem(CLAVE, v); } catch (e) { /* sin almacenamiento: no pasa nada */ }
    }

    function aplicar(v) {
        document.body.setAttribute("data-vista", v);
        document.querySelectorAll('input[name="vista"]').forEach(function (r) {
            r.checked = r.value === v;
        });
        guardar(v);
        marcarPaso();
        refrescar();
    }

    function iniciar() {
        prepararSecciones();

        document.querySelectorAll('input[name="vista"]').forEach(function (r) {
            r.addEventListener("change", function () { if (r.checked) aplicar(r.value); });
        });
        $("paso-antes").addEventListener("click", function () { irAPaso(paso - 1); });
        $("paso-despues").addEventListener("click", function () { irAPaso(paso + 1); });

        aplicar(leer());
        setInterval(refrescar, 2000);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", iniciar);
    } else {
        iniciar();
    }
})();

/*! rev bfb5bbb0d2d82f9f */
