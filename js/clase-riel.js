/* El código de sesion.html.

   El riel de la clase en vivo (EN PRUEBA): la columna de herramientas del
   profe ordenada en categorías, con un botón por categoría y un solo panel
   abierto a la vez. Tocar la categoría abierta la cierra y deja el tablero
   solo. Fuera de la llamada no queda nada debajo del tablero: la caja sale
   con la categoría «Llamada». Dentro, se achica a lo que se usa todo el
   tiempo (micrófono, quién habla, siguiente mano y terminar) y lo demás vive
   en su categoría.
   Ver «El riel de la clase en vivo (en prueba)» en
   docs/decisiones/clase-en-vivo.md.

   - SOLO para las cuentas anotadas en vistas_en_prueba con «clase_riel»
     (al principio, la del profe Oscar). A nadie más le cambia nada: sin la
     fila, este archivo no toca la página.
   - NO SE MUEVE NINGÚN NODO, salvo los tableros de los alumnos durante la
     práctica, que suben arriba del tablero (moverPractica). Lo demás es CSS sobre <html class="clase-riel"
     data-riel="…">: lo que no es de la categoría abierta no se pinta. Las
     pestañas de siempre siguen funcionando por debajo (el riel aprieta su
     botón), así sesion.js hace lo de siempre: cargar Táctica, recordar la
     pestaña, pintar los entrenamientos. Quitar la clase devuelve la pantalla
     de siempre, sin recargar.
   - Lo que no está en el mapa se ve siempre: una tarjeta nueva de la columna
     nunca queda escondida por olvido. La lista de alumnos y quién pide la
     palabra se ven siempre; lo demás de esa tarjeta (elegir al azar, puntos,
     equipos, invitados, bromas, stickers) es la categoría «Alumnos».
   - El buscador «¿Qué quieres hacer?» sigue llevando a todo: pregunta
     esconde() para saber que algo está detrás de una categoría, y mostrar()
     abre esa categoría antes de dejar el foco (js/clase-buscar.js).
   - Lo que elige el profe (la categoría abierta, o volver a la vista de
     siempre) se recuerda en el aparato, como la pestaña abierta.

   Como las demás partes de la clase (ver «sesion.js en partes»), un script
   clásico cargado ANTES que sesion.js, que llama a montar() al saber que
   quien entra da la clase. */

window.ClaseRiel = (function () {
    const VISTA = "clase_riel";
    const GRUPO_KEY = "clase_riel_grupo_v1";
    const APAGADO_KEY = "clase_riel_apagado_v1";

    /* Las categorías, en el orden de la clase. `pestana`: la pestaña de
       siempre que abre (su botón se aprieta). */
    const GRUPOS = [
        { id: "plan", icono: "📋", nombre: "Plan", titulo: "Tu plan de clase", pestana: "plan" },
        { id: "material", icono: "📚", nombre: "Material", titulo: "Tu material: curso, archivos, PDF, presentación, cámara y armar posición" },
        { id: "tactica", icono: "🧩", nombre: "Táctica", titulo: "Táctica por tema", pestana: "tactica" },
        { id: "entrenar", icono: "🧠", nombre: "Entrenar", titulo: "Los entrenamientos de la plataforma", pestana: "tipos" },
        { id: "preguntar", icono: "❓", nombre: "Preguntar", titulo: "Preguntar a la clase, calentamiento, ronda y cuestionario", pestana: "preguntar" },
        { id: "practicar", icono: "🎯", nombre: "Practicar", titulo: "Practicar contra el motor y partidas entre alumnos", pestana: "practicar" },
        { id: "alumnos", icono: "👥", nombre: "Alumnos", titulo: "Elegir al azar, puntos, equipos, invitados, bromas y stickers" },
        // El motor NO es de ninguna categoría: se ve siempre (pedido del dueño
        // el 25/11/2026, probando el riel).
        { id: "aperturas", icono: "📖", nombre: "Aperturas", titulo: "Aperturas de maestros: qué jugaron en la posición del tablero" },
        { id: "llamada", icono: "🎧", nombre: "Llamada", titulo: "La llamada de la clase: abrirla y todas sus opciones" },
    ];
    const DE_PESTANA = {};
    GRUPOS.forEach((g) => { if (g.pestana) DE_PESTANA[g.pestana] = g.id; });

    /* Qué esconde cada categoría cuando no está abierta. Tiene que decir lo
       mismo que las reglas «html.clase-riel» de css/styles.css: el CSS
       esconde y esto le contesta al buscador qué categoría abrir. */
    const PANELES = {
        "explorador-panel": "aperturas",
        "teacher-toolbar": "material",
        "plan-panel": "plan", "tactics-panel": "tactica", "tipos-panel": "entrenar",
        "question-panel": "preguntar", "practice-panel": "practicar",
    };
    // De la tarjeta de alumnos, lo que se ve siempre (el resto es «Alumnos»).
    const ALUMNOS_FIJOS = ["students-panel-titulo", "students-list", "sacados-caja", "notas-en-clase", "trofeos-en-clase"];
    // De la llamada, lo que solo sale con la categoría «Llamada» abierta.
    const LLAMADA_COMPLETA = ["llamada-pregunta", "llamada-ronda", "llamada-dictar", "llamada-marcar", "llamada-grupos",
        "llamada-grabar", "llamada-quien", "llamada-habla", "llamada-guia", "llamada-ptt-caja", "llamada-volumenes",
        "llamada-ajustes", "llamada-gente", "llamada-faltan"];

    let montado = false;
    let encendido = false;
    let abierto = null;
    let activarPestana = null;
    let nav = null;
    let volverBtn = null;
    let llamadaBtn = null;
    let practica = null;        // «Tableros de los alumnos» durante la práctica
    let lugarPractica = null;   // dónde vive sin el riel (un comentario marcador)

    const raiz = document.documentElement;
    const leer = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const guardar = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };

    /* ¿A qué categoría pertenece este nodo? null si se ve siempre. */
    function grupoDe(n) {
        if (!n) return null;
        if (PANELES[n.id]) return PANELES[n.id];
        const padre = n.parentElement;
        if (padre && padre.id === "students-panel" && !ALUMNOS_FIJOS.includes(n.id)
            && !(n.tagName === "P" && n.previousElementSibling && n.previousElementSibling.id === "students-panel-titulo")) return "alumnos";
        if (LLAMADA_COMPLETA.includes(n.id)) return "llamada";
        // Fuera de la llamada, la caja entera es de la categoría «Llamada»:
        // debajo del tablero no queda nada hasta que el profe entra.
        if (n.id === "llamada") {
            const mic = document.getElementById("llamada-mic");
            return mic && mic.hidden ? "llamada" : null;
        }
        // El tiempo de cada turno no tiene id: es la etiqueta de su <select>.
        if (n.tagName === "LABEL" && n.querySelector("#llamada-turno-tiempo")) return "llamada";
        // Los atajos de la llamada: el párrafo sin id al pie de la caja.
        if (n.tagName === "P" && !n.id && padre && padre.id === "llamada") return "llamada";
        return null;
    }

    /* Para el buscador: ¿este nodo lo esconde el riel (y no otra cosa)? */
    function esconde(n) {
        if (!encendido) return false;
        const g = grupoDe(n);
        return Boolean(g) && g !== abierto;
    }

    function pintarBotones() {
        if (!nav) return;
        nav.querySelectorAll("[data-riel-grupo]").forEach((b) => {
            const si = b.dataset.rielGrupo === abierto;
            b.setAttribute("aria-pressed", si ? "true" : "false");
        });
        if (llamadaBtn) llamadaBtn.textContent = abierto === "llamada" ? "▴ Achicar la llamada" : "⚙️ Más opciones de la llamada";
        if (llamadaBtn) llamadaBtn.setAttribute("aria-expanded", abierto === "llamada" ? "true" : "false");
    }

    /* Abre una categoría (o ninguna, con null). `desdeElCodigo`: la abrió una
       pestaña que se activó sola; ahí no se vuelve a apretar la pestaña. */
    function abrir(id, desdeElCodigo) {
        abierto = id || null;
        raiz.dataset.riel = abierto || "";
        guardar(GRUPO_KEY, abierto || "ninguno");
        const g = GRUPOS.find((x) => x.id === abierto);
        if (g && g.pestana && !desdeElCodigo) {
            const btn = document.getElementById("teacher-tab-" + g.pestana);
            if (btn && btn.getAttribute("aria-selected") !== "true") {
                if (activarPestana) activarPestana(btn); else btn.click();
            }
        }
        pintarBotones();
    }

    /* Para el buscador: abre la categoría donde vive `el`, si el riel la
       esconde. Sincrónico: el buscador deja el foco justo después. */
    function mostrar(el) {
        if (!encendido) return;
        for (let n = el; n && n !== document.body; n = n.parentElement) {
            const g = grupoDe(n);
            if (g && g !== abierto) { abrir(g); return; }
        }
    }

    function encender(si) {
        encendido = si;
        raiz.classList.toggle("clase-riel", si);
        if (si) raiz.dataset.riel = abierto || "";
        else delete raiz.dataset.riel;
        if (nav) nav.hidden = !si;
        if (volverBtn) volverBtn.hidden = si;
        if (llamadaBtn) llamadaBtn.hidden = !si;
        moverPractica(si);
        guardar(APAGADO_KEY, si ? null : "1");
    }

    function armarRiel() {
        nav = document.createElement("nav");
        nav.id = "clase-riel";
        nav.className = "clase-riel-nav";
        nav.setAttribute("aria-label", "Categorías de herramientas");
        for (const g of GRUPOS) {
            const b = document.createElement("button");
            b.type = "button";
            b.dataset.rielGrupo = g.id;
            b.title = g.titulo;
            b.setAttribute("aria-pressed", "false");
            const ico = document.createElement("span");
            ico.setAttribute("aria-hidden", "true");
            ico.className = "clase-riel-icono";
            ico.textContent = g.icono;
            b.append(ico, document.createTextNode(g.nombre));
            b.addEventListener("click", () => {
                const cerrar = abierto === g.id;
                abrir(cerrar ? null : g.id);
                if (!cerrar && g.id === "llamada") enfocarLlamada();
            });
            nav.appendChild(b);
        }
        const siempre = document.createElement("button");
        siempre.type = "button";
        siempre.className = "clase-riel-siempre";
        siempre.title = "Volver a la pantalla de siempre, con las pestañas (se puede volver al riel)";
        siempre.textContent = "↩︎ Vista de siempre";
        siempre.addEventListener("click", () => { encender(false); volverBtn.focus(); });
        nav.appendChild(siempre);

        practica = document.getElementById("practice-boards-section");
        if (practica) {
            lugarPractica = document.createComment(" aquí va #practice-boards-section sin el riel ");
            practica.before(lugarPractica);
        }

        // Va justo después del buscador: arriba de todo lo que abre.
        const buscador = document.getElementById("buscar-herramienta");
        const aside = document.getElementById("herramientas-profe");
        if (buscador && buscador.parentElement === aside) buscador.after(nav);
        else aside.prepend(nav);

        // Con el riel apagado, un botón para volver a él (junto a «En grande»).
        volverBtn = document.createElement("button");
        volverBtn.type = "button";
        volverBtn.id = "clase-riel-volver";
        volverBtn.className = "clase-riel-volver";
        volverBtn.textContent = "🧭 Probar el riel";
        volverBtn.title = "Ordenar tus herramientas en categorías, con un solo panel abierto a la vez";
        volverBtn.addEventListener("click", () => { encender(true); const b = nav.querySelector("[data-riel-grupo]"); if (b) b.focus(); });
        const fila = document.querySelector("#modo-sencillo-fila .flex");
        if (fila) fila.prepend(volverBtn);

        // En la caja de la llamada: abrir o achicar todo lo demás.
        const grilla = document.querySelector("#llamada > .grid");
        if (grilla) {
            llamadaBtn = document.createElement("button");
            llamadaBtn.type = "button";
            llamadaBtn.id = "clase-riel-llamada-mas";
            llamadaBtn.className = "clase-riel-llamada-mas col-span-2";
            llamadaBtn.setAttribute("aria-controls", "llamada");
            llamadaBtn.addEventListener("click", () => {
                abrir(abierto === "llamada" ? null : "llamada");
            });
            grilla.appendChild(llamadaBtn);
        }
    }

    /* Los tableros de los alumnos durante la práctica: dentro de la columna
       del tablero cabían dos por fila y quedaban vacíos los lados (pedido del
       dueño el 25/11/2026: «aprovechar más a lo largo»). Con el riel van
       ARRIBA del tablero, a todo el ancho de la página: mientras practican, lo
       que el profe mira son sus partidas. Es el único nodo que el riel mueve,
       y vuelve a su lugar (el comentario marcador) con «Vista de siempre». */
    function moverPractica(arriba) {
        const grilla = document.querySelector("#app .proyector-contenido");
        if (!practica || !lugarPractica || !grilla) return;
        if (arriba) grilla.before(practica);
        else lugarPractica.after(practica);
    }

    function enfocarLlamada() {
        const caja = document.getElementById("llamada");
        const titulo = document.getElementById("llamada-titulo");
        if (!caja || caja.hidden) return;
        const sinMovimiento = matchMedia("(prefers-reduced-motion: reduce)").matches;
        caja.scrollIntoView({ behavior: sinMovimiento ? "auto" : "smooth", block: "nearest" });
        if (titulo) { titulo.setAttribute("tabindex", "-1"); titulo.focus({ preventScroll: true }); }
    }

    /* Cuando el código abre una pestaña por su cuenta (el plan manda a una
       herramienta, el buscador, el calentamiento), el riel la sigue: si no,
       el panel quedaría abierto pero escondido. */
    function seguirPestanas() {
        const obs = new MutationObserver(() => {
            if (!encendido) return;
            const visible = document.querySelector("[data-tab-panel]:not(.hidden)");
            if (!visible) return;
            const g = DE_PESTANA[visible.dataset.tabPanel];
            const deUnaPestana = GRUPOS.some((x) => x.id === abierto && x.pestana);
            if (g && g !== abierto && deUnaPestana) abrir(g, true);
        });
        document.querySelectorAll("[data-tab-panel]").forEach((p) => obs.observe(p, { attributes: true, attributeFilter: ["class"] }));
    }

    /* ¿Esta cuenta prueba el riel? Una fila suya en vistas_en_prueba. Si no
       se puede saber (sin red, un doble que no la conoce), no. */
    async function lePrueba(sb, uid) {
        try {
            const r = await sb.from("vistas_en_prueba").select("vista").eq("profile_id", uid).eq("vista", VISTA).maybeSingle();
            return Boolean(r && !r.error && r.data);
        } catch (e) { return false; }
    }

    async function montar(op) {
        if (montado || !op || !op.sb || !op.uid) return false;
        if (!(await lePrueba(op.sb, op.uid))) return false;
        montado = true;
        activarPestana = op.activarPestana || null;
        // El modo sencillo esconde «Tu material» y las pestañas avanzadas: con
        // el riel cada cosa ya tiene su categoría, así que no hace falta.
        if (op.apagarModoSencillo) op.apagarModoSencillo();
        armarRiel();
        const guardado = leer(GRUPO_KEY);
        let inicial = "plan";
        if (guardado === "ninguno") inicial = null;
        else if (GRUPOS.some((g) => g.id === guardado)) inicial = guardado;
        encender(leer(APAGADO_KEY) !== "1");
        abrir(inicial);
        seguirPestanas();
        return true;
    }

    return { montar, mostrar, esconde, grupoDe, abrir, encender, GRUPOS,
        abierto: () => abierto, encendido: () => encendido };
})();

/*! rev bfb5bbb0d2d82f9f */
