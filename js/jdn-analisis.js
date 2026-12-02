/* «Mis análisis» de la proyección JDN (jdn-proyeccion.html): lo que va
   anotando como entrenador quien estudia a los rivales. Cada análisis tiene
   un título, su texto y, si se quiere, de qué comité, categoría, rama o
   jugador trata (public.jdn_analisis; la RLS deja a cada quien ver, cambiar y
   borrar solo los suyos, y solo con la licencia jdn-proyeccion).

   Se anotan y se leen en la sección «Mis análisis». Los del grupo que se está
   mirando en «Posibles equipos 2027» (comité, categoría y rama) salen
   también ahí, con un botón para anotar uno nuevo de ese grupo; y los de un
   jugador, en su ficha (js/jdn-ficha-jugador.js). Lo arranca
   js/jdn-proyeccion.js con iniciar(). Ver «Los análisis del entrenador» en
   docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";
    const $ = (id) => document.getElementById(id);
    let ctx = null, lista = [], editando = null, porCed = new Map(), porEtiqueta = new Map();
    const TODOS = "__todos__";
    const RAMAS = { abierta: "rama abierta", femenina: "rama femenina" };

    // Todos los suyos (la RLS ya deja solo esos), de mil en mil.
    async function leer() {
        const filas = [];
        for (let desde = 0; ; desde += 1000) {
            const { data, error } = await sb.from("jdn_analisis")
                .select("id,titulo,texto,comite,categoria,rama,identificacion,creado,actualizado")
                .order("actualizado", { ascending: false })
                .range(desde, desde + 999);
            if (error) throw error;
            filas.push(...data);
            if (data.length < 1000) return filas;
        }
    }

    const etiquetaJugador = (j) => `${j.nombre} (${j.identificacion})`;

    // «Escazú · U-16 · rama femenina · Leo Prueba Dos»: de qué trata.
    function deQue(a) {
        const j = a.identificacion ? porCed.get(a.identificacion) : null;
        return [a.comite, a.categoria, a.rama ? RAMAS[a.rama] : null, a.identificacion ? (j ? j.nombre : "cédula " + a.identificacion) : null].filter(Boolean).join(" · ");
    }

    const cuando = (a) => HoraCR.fechaHora(a.actualizado);

    // Un análisis en la lista de la sección: título, de qué trata, cuándo, el
    // texto tal cual (con sus saltos de línea) y los botones.
    function tarjeta(a) {
        const el = ctx.el;
        const editar = el("button", { type: "button", class: "text-sm font-semibold px-3 py-1.5 rounded-lg bg-brand-100 dark:bg-brand-800 hover:bg-brand-200 dark:hover:bg-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500", "aria-label": "Editar «" + a.titulo + "»" }, "Editar");
        editar.addEventListener("click", () => cargarEnFormulario(a));
        const borrar = el("button", { type: "button", class: "text-sm font-semibold px-3 py-1.5 rounded-lg bg-brand-100 dark:bg-brand-800 hover:bg-brand-200 dark:hover:bg-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500", "aria-label": "Borrar «" + a.titulo + "»" }, "Borrar");
        borrar.addEventListener("click", () => borrarAnalisis(a));
        const j = a.identificacion ? porCed.get(a.identificacion) : null;
        const verFicha = j && window.JdnFicha ? JdnFicha.boton(j, "text-sm font-semibold text-brand-700 dark:text-brand-200") : null;
        if (verFicha) verFicha.textContent = "Ver la ficha de " + j.nombre;
        return el("li", { class: "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4", "data-id": a.id },
            el("div", { class: "flex flex-wrap items-start justify-between gap-2" },
                el("div", { class: "min-w-0" },
                    el("h3", { class: "font-semibold text-brand-800 dark:text-white" }, a.titulo),
                    el("p", { class: "text-xs text-brand-500 dark:text-brand-300" }, [deQue(a) || "General", cuando(a)].join(" · "))),
                el("div", { class: "flex gap-2 shrink-0" }, editar, borrar)),
            a.texto ? el("p", { class: "mt-2 text-sm whitespace-pre-wrap break-words" }, a.texto) : null,
            verFicha ? el("p", { class: "mt-2" }, verFicha) : null);
    }

    function pintarLista() {
        const comite = $("an-filtro-comite").value;
        const q = JdeDatos.normalizar($("an-buscar").value || "");
        const vis = lista.filter((a) => {
            if (comite !== TODOS && (a.comite || "") !== comite) return false;
            if (q && !JdeDatos.normalizar([a.titulo, a.texto, deQue(a)].join(" ")).includes(q)) return false;
            return true;
        });
        $("an-cuenta").textContent = lista.length
            ? `${vis.length} de ${lista.length} análisis.`
            : "Todavía no has anotado ningún análisis.";
        $("an-excel").disabled = !vis.length;
        $("an-lista").replaceChildren(...vis.map(tarjeta));
    }

    function armarSelectores() {
        const comites = [...new Set(ctx.jugadores.flatMap((j) => [...j.comites]))]
            .sort((a, b) => (ctx.misComites.includes(b) - ctx.misComites.includes(a)) || a.localeCompare(b, "es"));
        const el = ctx.el;
        const formSel = $("an-comite");
        formSel.replaceChildren(el("option", { value: "" }, "Cualquiera"), ...comites.map((c) => el("option", { value: c }, c)));
        const filtro = $("an-filtro-comite"), antes = filtro.value;
        const conAnalisis = new Set(lista.map((a) => a.comite || ""));
        filtro.replaceChildren(el("option", { value: TODOS }, "Todos tus análisis"),
            ...comites.filter((c) => conAnalisis.has(c)).map((c) => el("option", { value: c }, c)),
            conAnalisis.has("") ? el("option", { value: "" }, "Sin comité") : null);
        filtro.value = [...filtro.options].some((o) => o.value === antes) ? antes : TODOS;
        // La lista de nombres para elegir al jugador: «Nombre (cédula)».
        $("an-jugadores").replaceChildren(...ctx.jugadores.map((j) => el("option", { value: etiquetaJugador(j) })));
    }

    // El jugador escrito en el formulario: tiene que ser uno de la lista.
    function jugadorDelFormulario() {
        const v = $("an-jugador").value.trim();
        if (!v) return { ok: true, ced: null };
        const j = porEtiqueta.get(v);
        if (j) return { ok: true, ced: j.identificacion };
        const m = /\((\d{1,20})\)\s*$/.exec(v);
        if (m && porCed.has(m[1])) return { ok: true, ced: m[1] };
        return { ok: false };
    }

    function limpiarFormulario() {
        editando = null;
        $("an-form").reset();
        $("an-guardar").textContent = "Guardar el análisis";
        $("an-cancelar").classList.add("hidden");
    }

    function cargarEnFormulario(a) {
        editando = a.id;
        $("an-titulo").value = a.titulo;
        $("an-texto").value = a.texto || "";
        $("an-comite").value = a.comite || "";
        $("an-categoria").value = a.categoria || "";
        $("an-rama").value = a.rama || "";
        const j = a.identificacion ? porCed.get(a.identificacion) : null;
        $("an-jugador").value = j ? etiquetaJugador(j) : "";
        $("an-guardar").textContent = "Guardar los cambios";
        $("an-cancelar").textContent = "Dejar de editar";
        $("an-cancelar").classList.remove("hidden");
        $("an-estado").textContent = "Editando «" + a.titulo + "».";
        llevarAlFormulario();
    }

    function llevarAlFormulario() {
        $("an-form").scrollIntoView({ behavior: "smooth", block: "start" });
        $("an-titulo").focus({ preventScroll: true });
    }

    // Un análisis nuevo de un grupo o de un jugador: deja el formulario listo.
    function nuevo(sobre) {
        if (!ctx) return;
        limpiarFormulario();
        const s = sobre || {};
        if (s.comite && ![...$("an-comite").options].some((o) => o.value === s.comite)) $("an-comite").append(ctx.el("option", { value: s.comite }, s.comite));
        $("an-comite").value = s.comite || "";
        $("an-categoria").value = s.categoria || "";
        $("an-rama").value = s.rama || "";
        const j = s.identificacion ? porCed.get(s.identificacion) : null;
        $("an-jugador").value = j ? etiquetaJugador(j) : "";
        // Viene de un botón (un grupo, un jugador): se puede descartar.
        $("an-cancelar").textContent = "Descartar";
        $("an-cancelar").classList.remove("hidden");
        $("an-estado").textContent = "Análisis nuevo" + (deQue(s) ? " de " + deQue(s) : "") + ": ponle un título y escríbelo.";
        llevarAlFormulario();
    }

    async function guardar(ev) {
        ev.preventDefault();
        const titulo = $("an-titulo").value.trim();
        if (!titulo) { $("an-estado").textContent = "Ponle un título al análisis."; $("an-titulo").focus(); return; }
        const jug = jugadorDelFormulario();
        if (!jug.ok) { $("an-estado").textContent = "Ese jugador no está en la lista: elígelo de las sugerencias o deja el campo vacío."; $("an-jugador").focus(); return; }
        const fila = {
            titulo, texto: $("an-texto").value,
            comite: $("an-comite").value || null, categoria: $("an-categoria").value || null,
            rama: $("an-rama").value || null, identificacion: jug.ced,
        };
        const b = $("an-guardar");
        b.disabled = true;
        try {
            const q = editando
                ? sb.from("jdn_analisis").update(fila).eq("id", editando)
                : sb.from("jdn_analisis").insert(fila);
            const { error } = await q;
            if (error) throw error;
            // Se vuelve a leer: lo que se ve es lo que quedó en la base.
            lista = await leer();
            $("an-estado").textContent = editando ? "Cambios guardados." : "Análisis guardado.";
            limpiarFormulario();
            armarSelectores();
            pintarLista();
            pintarGrupo();
        } catch (e) {
            $("an-estado").textContent = "No se pudo guardar: " + (e.message || e) + ". Lo escrito sigue en el formulario.";
        } finally {
            b.disabled = false;
        }
    }

    async function borrarAnalisis(a) {
        const ok = await Avisos.confirmar("Se borra de tu cuenta y no se puede recuperar.", { titulo: "¿Borrar «" + a.titulo + "»?", aceptar: "Borrar el análisis", peligro: true });
        if (!ok) return;
        const { error } = await sb.from("jdn_analisis").delete().eq("id", a.id);
        if (error) { Avisos.avisar("No se pudo borrar: " + (error.message || error) + ".", { tipo: "error" }); return; }
        if (editando === a.id) limpiarFormulario();
        lista = lista.filter((x) => x.id !== a.id);
        $("an-estado").textContent = "Análisis borrado.";
        armarSelectores();
        pintarLista();
        pintarGrupo();
    }

    // En «Posibles equipos 2027»: los análisis del comité, la categoría y la
    // rama que se están mirando (un análisis sin categoría o sin rama vale
    // para todas). Con «Todos los comités», los de esa categoría y rama.
    function delGrupo() {
        const comite = $("eq-comite").value, cat = $("eq-categoria").value, rama = $("eq-rama").value;
        const todos = !comite || comite === "__todos__";
        return {
            sobre: { comite: todos ? null : comite, categoria: cat, rama },
            lista: lista.filter((a) => (todos || a.comite === comite) && (!a.categoria || a.categoria === cat) && (!a.rama || a.rama === rama)),
        };
    }

    function pintarGrupo() {
        if (!ctx || !$("eq-analisis-lista")) return;
        const el = ctx.el, g = delGrupo();
        const nombre = [g.sobre.comite || "todos los comités", g.sobre.categoria, RAMAS[g.sobre.rama]].join(" · ");
        $("eq-analisis-titulo").textContent = "Tus análisis de " + nombre;
        const ul = $("eq-analisis-lista");
        if (!g.lista.length) { ul.replaceChildren(el("li", { class: "text-brand-500 dark:text-brand-300" }, "Todavía ninguno.")); return; }
        ul.replaceChildren(...g.lista.map((a) => {
            const b = el("button", { type: "button", class: "font-semibold text-left underline underline-offset-2 hover:no-underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500" }, a.titulo);
            b.addEventListener("click", () => cargarEnFormulario(a));
            const resumen = (a.texto || "").replace(/\s+/g, " ").trim();
            return el("li", {}, b, el("span", { class: "text-brand-500 dark:text-brand-300" }, " · " + [deQue(a), cuando(a)].filter(Boolean).join(" · ")),
                resumen ? el("span", { class: "block text-brand-700 dark:text-brand-200" }, resumen.length > 180 ? resumen.slice(0, 180) + "…" : resumen) : null);
        }));
    }

    // Los de un jugador, para su ficha: los que lo nombran.
    const de = (identificacion) => lista.filter((a) => a.identificacion === identificacion);

    function bajarExcel() {
        const comite = $("an-filtro-comite").value;
        const q = JdeDatos.normalizar($("an-buscar").value || "");
        const vis = lista.filter((a) => (comite === TODOS || (a.comite || "") === comite) && (!q || JdeDatos.normalizar([a.titulo, a.texto, deQue(a)].join(" ")).includes(q)));
        TablaExcel.bajar("mis-analisis-jdn.xlsx", [{
            nombre: "Mis análisis",
            filas: [["Título", "Comité", "Categoría", "Rama", "Jugador", "Cédula", "Análisis", "Última vez"]].concat(vis.map((a) => {
                const j = a.identificacion ? porCed.get(a.identificacion) : null;
                return [a.titulo, a.comite || "", a.categoria || "", a.rama ? RAMAS[a.rama] : "", j ? j.nombre : "", a.identificacion ? { texto: a.identificacion } : "", a.texto || "", cuando(a)];
            })),
        }]);
    }

    async function iniciar(c) {
        ctx = c;
        porCed = new Map(ctx.jugadores.map((j) => [String(j.identificacion), j]));
        porEtiqueta = new Map(ctx.jugadores.map((j) => [etiquetaJugador(j), j]));
        $("an-form").addEventListener("submit", guardar);
        $("an-cancelar").addEventListener("click", () => { limpiarFormulario(); $("an-estado").textContent = "No se guardó nada."; });
        $("an-filtro-comite").addEventListener("change", pintarLista);
        $("an-buscar").addEventListener("input", pintarLista);
        $("an-excel").addEventListener("click", bajarExcel);
        $("eq-anotar").addEventListener("click", () => nuevo(delGrupo().sobre));
        try { lista = await leer(); } catch (e) {
            lista = [];
            $("an-estado").textContent = "No se pudieron leer tus análisis: " + (e.message || e) + ".";
        }
        armarSelectores();
        pintarLista();
        pintarGrupo();
    }

    window.JdnAnalisis = { iniciar, nuevo, de, pintarGrupo, deQue: (a) => deQue(a), cuando: (a) => cuando(a) };
})();

/*! rev bfb5bbb0d2d82f9f */
