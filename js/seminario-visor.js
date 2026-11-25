/* El visor de diapositivas de una clase de seminario (seminario.html).

   Una ventana (<dialog>) que muestra UNA diapositiva a la vez, con
   «Anterior» / «Siguiente», el selector «Ir a la diapositiva», pantalla
   completa y el aviso de cuál es para el lector de pantalla. Con el teclado:
   flechas izquierda y derecha, Inicio y Fin; Esc cierra.

   Dos clases de diapositivas, según la clase:
   - las propias del docente (su PDF partido en imágenes, bucket privado
     «seminarios»): `SeminarioVisor.deImagenes(urls, textos)`; el texto de cada
     página va debajo, desplegable, y es lo que lee el lector de pantalla;
   - las del curso Árbitro Nacional (el .pptx de cursos/recursos/, detrás del
     candado del worker), pintadas por js/vista-previa.js
     (`VistaPrevia.pintarPptx`): `SeminarioVisor.dePptx(ruta)`; su texto ya es
     texto de verdad.

     SeminarioVisor.abrir(titulo, cargar, boton)
       cargar() → Promise de [{ nodo, texto }]; `boton` recibe el foco al cerrar.

   Ver «Los seminarios de arbitraje» en docs/decisiones/permisos-y-roles.md. */
window.SeminarioVisor = (function () {
    "use strict";
    let dialogo = null;
    let laminas = [];
    let indice = 0;
    let volverA = null;
    let turno = 0;

    function el(tag, clase, texto) {
        const e = document.createElement(tag);
        if (clase) e.className = clase;
        if (texto != null) e.textContent = texto;
        return e;
    }
    const $d = (sel) => dialogo.querySelector(sel);

    const BTN = "sv-btn inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold bg-brand-100 text-brand-800 hover:bg-brand-200 dark:bg-brand-800 dark:text-brand-100 dark:hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";

    function armar() {
        dialogo = el("dialog", "sv-dialogo w-[min(100vw-1rem,72rem)] max-h-[calc(100vh-1rem)] rounded-2xl p-0 bg-white text-brand-800 dark:bg-brand-900 dark:text-brand-100 shadow-2xl backdrop:bg-black/70");
        dialogo.setAttribute("aria-labelledby", "sv-titulo");
        const cab = el("div", "flex items-center justify-between gap-3 px-4 py-3 border-b border-brand-100 dark:border-brand-700");
        const h = el("h2", "font-serif text-lg font-bold");
        h.id = "sv-titulo";
        const cerrar = el("button", BTN, "Cerrar");
        cerrar.type = "button";
        cerrar.dataset.sv = "cerrar";
        cab.append(h, cerrar);

        const escenario = el("div", "sv-escenario relative bg-brand-50 dark:bg-brand-950 flex items-center justify-center p-2 sm:p-4");
        escenario.dataset.sv = "escenario";
        escenario.tabIndex = -1;

        const barra = el("div", "flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-brand-100 dark:border-brand-700");
        const izq = el("div", "flex items-center gap-2");
        const ant = el("button", BTN);
        ant.type = "button";
        ant.dataset.sv = "anterior";
        ant.innerHTML = '<span aria-hidden="true">◀</span> Anterior';
        const sig = el("button", BTN);
        sig.type = "button";
        sig.dataset.sv = "siguiente";
        sig.innerHTML = 'Siguiente <span aria-hidden="true">▶</span>';
        izq.append(ant, sig);
        const centro = el("label", "flex items-center gap-2 text-sm");
        centro.append(document.createTextNode("Ir a la diapositiva"));
        const sel = el("select", "rounded-lg border border-brand-300 dark:border-brand-600 bg-white dark:bg-brand-800 px-2 py-1.5 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400");
        sel.dataset.sv = "selector";
        centro.append(sel);
        const completa = el("button", BTN);
        completa.type = "button";
        completa.dataset.sv = "completa";
        completa.innerHTML = '<span aria-hidden="true">⛶</span> Pantalla completa';
        barra.append(izq, centro, completa);

        const estado = el("p", "sr-only");
        estado.dataset.sv = "estado";
        estado.setAttribute("aria-live", "polite");
        const texto = el("details", "px-4 pb-4 text-sm");
        texto.dataset.sv = "texto";
        const resumen = el("summary", "cursor-pointer font-semibold py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded", "Texto de la diapositiva");
        const cuerpo = el("div", "whitespace-pre-line text-brand-700 dark:text-brand-200");
        cuerpo.dataset.sv = "texto-cuerpo";
        texto.append(resumen, cuerpo);

        dialogo.append(cab, escenario, barra, estado, texto);
        document.body.appendChild(dialogo);

        cerrar.addEventListener("click", () => dialogo.close());
        ant.addEventListener("click", () => ir(indice - 1));
        sig.addEventListener("click", () => ir(indice + 1));
        sel.addEventListener("change", () => ir(Number(sel.value)));
        completa.addEventListener("click", pantallaCompleta);
        dialogo.addEventListener("close", alCerrar);
        dialogo.addEventListener("keydown", (e) => {
            if (e.target && e.target.tagName === "SELECT") return;
            if (e.key === "ArrowRight") { e.preventDefault(); ir(indice + 1); }
            else if (e.key === "ArrowLeft") { e.preventDefault(); ir(indice - 1); }
            else if (e.key === "Home") { e.preventDefault(); ir(0); }
            else if (e.key === "End") { e.preventDefault(); ir(laminas.length - 1); }
        });
        document.addEventListener("fullscreenchange", () => {
            const b = $d('[data-sv="completa"]');
            const dentro = document.fullscreenElement === escenario;
            b.innerHTML = dentro ? '<span aria-hidden="true">⛶</span> Salir de pantalla completa' : '<span aria-hidden="true">⛶</span> Pantalla completa';
            b.setAttribute("aria-pressed", String(dentro));
        });
    }

    function pantallaCompleta() {
        const esc = $d('[data-sv="escenario"]');
        if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; }
        if (esc.requestFullscreen) esc.requestFullscreen().catch(() => {});
    }

    /* El evento «close» llega después, en otra vuelta: si para entonces ya se
       volvió a abrir (Esc y enseguida otra clase), es un cierre viejo y no
       se toca nada. Sin esta guarda borraba lo que acababa de abrir y el visor
       quedaba vacío, sin láminas ni selector (visto en el sitio el 23/11). */
    function alCerrar() {
        if (dialogo.open) return;
        turno++;
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        $d('[data-sv="escenario"]').textContent = "";
        laminas = [];
        if (volverA && document.contains(volverA)) volverA.focus();
    }

    function mensaje(texto) {
        const esc = $d('[data-sv="escenario"]');
        esc.textContent = "";
        esc.append(el("p", "py-16 px-4 text-center text-brand-600 dark:text-brand-300", texto));
    }

    function ir(i) {
        if (!laminas.length) return;
        indice = Math.max(0, Math.min(laminas.length - 1, i));
        const esc = $d('[data-sv="escenario"]');
        esc.textContent = "";
        const l = laminas[indice];
        if (l.preparar) l.preparar();
        esc.append(l.nodo);
        const ant = $d('[data-sv="anterior"]'), sig = $d('[data-sv="siguiente"]');
        ant.disabled = indice === 0;
        sig.disabled = indice === laminas.length - 1;
        /* Un botón apagado pierde el foco y el foco se va al <body>, fuera del
           diálogo: las flechas dejaban de andar justo en la primera o la
           última. Se pasa al otro botón (o al escenario, si hay una sola). */
        if (document.activeElement === document.body || (document.activeElement && document.activeElement.disabled)) {
            const otro = !sig.disabled ? sig : !ant.disabled ? ant : $d('[data-sv="escenario"]');
            otro.focus();
        }
        $d('[data-sv="selector"]').value = String(indice);
        $d('[data-sv="estado"]').textContent = "Diapositiva " + (indice + 1) + " de " + laminas.length;
        const caja = $d('[data-sv="texto"]');
        caja.hidden = !l.texto;
        $d('[data-sv="texto-cuerpo"]').textContent = l.texto || "";
    }

    async function abrir(titulo, cargar, boton) {
        if (!dialogo) armar();
        volverA = boton || document.activeElement;
        const mio = ++turno;
        $d("#sv-titulo").textContent = titulo;
        laminas = [];
        $d('[data-sv="selector"]').textContent = "";
        $d('[data-sv="anterior"]').disabled = true;
        $d('[data-sv="siguiente"]').disabled = true;
        $d('[data-sv="texto"]').hidden = true;
        mensaje("Cargando las diapositivas…");
        if (!dialogo.open) dialogo.showModal();
        let lista;
        try {
            lista = await cargar();
        } catch (e) {
            if (mio !== turno) return;
            mensaje((e && e.message) || "No se pudieron cargar las diapositivas.");
            return;
        }
        if (mio !== turno) return;
        if (!lista || !lista.length) { mensaje("Esta clase todavía no tiene diapositivas."); return; }
        laminas = lista;
        const sel = $d('[data-sv="selector"]');
        laminas.forEach((_, i) => {
            const o = el("option", null, (i + 1) + " de " + laminas.length);
            o.value = String(i);
            sel.append(o);
        });
        ir(0);
        $d('[data-sv="siguiente"]').focus();
    }

    /* Las imágenes del PDF propio. La URL firmada se pone recién al mostrarla:
       no se bajan 60 imágenes para ver la primera. */
    function deImagenes(urls, textos) {
        return urls.map((u, i) => {
            const fig = el("figure", "w-full flex flex-col items-center");
            const img = el("img", "sv-imagen max-w-full max-h-[70vh] w-auto h-auto rounded-lg shadow bg-white");
            img.alt = "Diapositiva " + (i + 1) + (textos && textos[i] ? " (su texto está debajo)" : "");
            fig.append(img);
            return { nodo: fig, texto: (textos && textos[i]) || "", preparar: () => { if (!img.src) img.src = u; } };
        });
    }

    /* La presentación del curso: el .pptx detrás del candado del worker. */
    async function dePptx(ruta) {
        const r = await fetch(ruta, { credentials: "same-origin", cache: "no-cache" });
        if (r.status === 401) throw new Error("Tu sesión venció: vuelve a iniciar sesión para ver las diapositivas.");
        if (r.status === 403) throw new Error("Tu cuenta no tiene acceso a estas diapositivas.");
        if (!r.ok) throw new Error("No se pudieron bajar las diapositivas (" + r.status + ").");
        const caja = el("div");
        await window.VistaPrevia.pintarPptx(await r.arrayBuffer(), caja);
        return Array.from(caja.querySelectorAll("figure.vista-diapositiva")).map((fig) => {
            fig.classList.remove("mb-4");
            fig.classList.add("w-full", "max-w-5xl");
            return { nodo: fig, texto: "" };
        });
    }

    return { abrir, deImagenes, dePptx };
})();

/*! rev bfb5bbb0d2d82f9f */
