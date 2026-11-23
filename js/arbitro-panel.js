/* El código de arbitro.html: el panel de una cuenta de árbitro.

   Una cuenta de árbitro (la crea un organizador o administración en
   mis-arbitros.html) no es de la Academia: no tiene clases ni entrenamiento,
   y js/acceso-vigente.js la trae acá desde cualquier otra página. Acá ve solo
   las herramientas que le dieron, con su enlace, y lo que hace cada una.

   Qué herramientas tiene lo dice la base, en una sola pregunta:
   `mis_herramientas()` (las licencias de su cuenta que siguen valiendo, ver
   «Las cuentas de árbitro» en docs/decisiones/permisos-y-roles.md). La
   página de cada herramienta vuelve a preguntar por la suya: esto solo pinta.

   Debajo, las fichas «a la vista»: herramientas que su organizador quiere que
   vea, cerradas, hasta que tenga la licencia (`arbitros_cuentas.a_la_vista`;
   ver «Las fichas a la vista» en permisos-y-roles.md). Una tarjeta cerrada no
   lleva `href`, pero se alcanza con Tab y dice que le falta la licencia. */
(function () {
    "use strict";
    const H = window.HerramientasArbitraje;
    const $ = (id) => document.getElementById(id);

    function el(tag, clase, texto) {
        const e = document.createElement(tag);
        if (clase) e.className = clase;
        if (texto != null) e.textContent = texto;
        return e;
    }

    function tarjeta(h) {
        /* La tarjeta estira para igualar la fila de la cuadrícula y el «Ver su
           manual» va debajo, dentro del mismo li: con `h-full` en la tarjeta,
           el enlace quedaba fuera del li y lo tapaba la tarjeta de abajo. */
        const li = el("li", "flex flex-col");
        const a = el("a", "block flex-1 bg-white dark:bg-brand-900 rounded-2xl shadow-md p-5 border-2 border-transparent hover:border-accent-500 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400");
        a.href = h.href;
        const titulo = el("h3", "font-serif text-lg font-bold text-brand-800 dark:text-white");
        const emoji = el("span", null, (h.emoji || "♟️") + " ");
        emoji.setAttribute("aria-hidden", "true");
        titulo.append(emoji, document.createTextNode(h.corto || h.nombre));
        a.append(titulo, el("p", "text-sm text-brand-600 dark:text-brand-300 mt-2", h.resumen || ""));
        li.appendChild(a);
        if (h.manual) {
            const m = el("a", "self-start mt-2 ml-1 text-sm font-semibold underline text-accent-700 dark:text-accent-400", "Ver su manual");
            m.href = h.manual;
            li.appendChild(m);
        }
        return li;
    }

    /* La ficha de una herramienta que todavía no abre: lo que hace, y que le
       falta la licencia, con el enlace a la vitrina donde se pide. */
    function tarjetaCerrada(h) {
        const li = el("li", "flex flex-col");
        const caja = el("div", "flex-1 bg-white dark:bg-brand-900 rounded-2xl shadow-md p-5 border-2 border-dashed border-brand-300 dark:border-brand-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400");
        caja.tabIndex = 0;
        caja.setAttribute("aria-disabled", "true");
        caja.dataset.herramienta = h.id;
        const titulo = el("h3", "font-serif text-lg font-bold text-brand-800 dark:text-white");
        const emoji = el("span", null, (h.emoji || "♟️") + " ");
        emoji.setAttribute("aria-hidden", "true");
        titulo.append(emoji, document.createTextNode(h.corto || h.nombre));
        const estado = el("p", "inline-flex items-center gap-1 mt-2 text-xs font-semibold rounded-full px-2 py-0.5 bg-brand-100 text-brand-800 dark:bg-brand-800 dark:text-brand-100");
        const candado = el("span", null, "🔒");
        candado.setAttribute("aria-hidden", "true");
        estado.append(candado, document.createTextNode(" Sin licencia todavía"));
        caja.append(titulo, estado, el("p", "text-sm text-brand-600 dark:text-brand-300 mt-2", h.resumen || ""));
        li.appendChild(caja);
        const pedir = el("a", "self-start mt-2 ml-1 text-sm font-semibold underline text-accent-700 dark:text-accent-400", "Cómo conseguir la licencia");
        pedir.href = "herramientas-arbitraje.html#" + (h.tema || "arbitraje");
        pedir.setAttribute("aria-label", "Cómo conseguir la licencia de " + (h.corto || h.nombre));
        li.appendChild(pedir);
        return li;
    }

    /* Los seminarios de arbitraje donde la cuenta tiene acceso (los participantes
       de un seminario entran con una cuenta de árbitro). La RLS ya deja ver
       solo los suyos vigentes y publicados; se cruza con su propia fila de
       seminario_inscritos para no listar todos si quien mira administra.
       Si falla, no se pinta nada: el panel sigue con sus herramientas. Ver
       «Los seminarios de arbitraje» en docs/decisiones/permisos-y-roles.md. */
    async function misSeminarios(uid) {
        try {
            const [ins, sem] = await Promise.all([
                sb.from("seminario_inscritos").select("seminario_id").eq("persona_id", uid),
                sb.from("seminarios").select("id, titulo, fecha_inicio, fecha_fin").order("fecha_inicio", { ascending: false }),
            ]);
            if (ins.error || sem.error) return 0;
            const mios = new Set((ins.data || []).map((x) => x.seminario_id));
            const lista = (sem.data || []).filter((s) => mios.has(s.id));
            const ul = $("seminarios-lista");
            ul.textContent = "";
            lista.forEach((s) => {
                const li = el("li");
                const a = el("a", "block bg-white dark:bg-brand-900 rounded-2xl shadow-md p-5 border-2 border-transparent hover:border-accent-500 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400");
                a.href = "seminario.html#" + s.id;
                a.append(el("h3", "font-serif text-lg font-bold text-brand-800 dark:text-white", s.titulo),
                    el("p", "text-sm text-brand-600 dark:text-brand-300 mt-1", HoraCR.fecha(s.fecha_inicio) + (s.fecha_fin !== s.fecha_inicio ? " al " + HoraCR.fecha(s.fecha_fin) : "")));
                li.append(a);
                ul.append(li);
            });
            $("seminarios-caja").hidden = lista.length === 0;
            return lista.length;
        } catch (e) { return 0; }
    }

    /* La cuenta de árbitro no tiene el panel de la Academia (donde está el
       «Cerrar sesión» de todos), así que su salida va acá. */
    async function cerrarSesion() {
        const b = $("logout-btn");
        b.disabled = true;
        b.textContent = "Cerrando sesión…";
        try { await sb.auth.signOut(); } catch (e) { /* igual se va al inicio */ }
        location.href = "index.html";
    }

    async function iniciar() {
        $("logout-btn").addEventListener("click", cerrarSesion);
        try {
            const { data: { session } } = await sb.auth.getSession();
            if (!session) { location.replace("login.html?next=arbitro.html"); return; }
            const [mias, perfil, cuenta] = await Promise.all([
                sb.rpc("mis_herramientas"),
                sb.from("profiles").select("full_name, role").eq("id", session.user.id).maybeSingle(),
                sb.from("arbitros_cuentas").select("a_la_vista").eq("arbitro_id", session.user.id).maybeSingle(),
            ]);
            if (mias.error) throw mias.error;
            const nombre = perfil.data && perfil.data.full_name ? perfil.data.full_name.split(" ")[0] : "";
            $("saludo").textContent = nombre ? "Hola, " + nombre : "Tus herramientas";
            // Una cuenta que no es de árbitro tiene su panel en otro lado.
            $("no-arbitro").hidden = !(perfil.data && perfil.data.role !== "arbitro");

            const lista = H.conLicenciaPropia().filter((h) => H.abre(mias.data, h));
            const ul = $("lista");
            ul.textContent = "";
            lista.forEach((h) => ul.appendChild(tarjeta(h)));
            // Las fichas a la vista que todavía no abre (si ya la abre, sale arriba).
            const vista = (cuenta && !cuenta.error && cuenta.data && cuenta.data.a_la_vista) || [];
            const cerradas = H.conLicenciaPropia().filter((h) => vista.includes(h.id) && !H.abre(mias.data, h));
            const ulc = $("cerradas");
            ulc.textContent = "";
            cerradas.forEach((h) => ulc.appendChild(tarjetaCerrada(h)));
            $("cerradas-caja").hidden = cerradas.length === 0;
            const semis = await misSeminarios(session.user.id);
            $("vacio").hidden = lista.length > 0 || semis > 0;
            $("cuantas").textContent = lista.length === 1
                ? "Tienes 1 herramienta."
                : lista.length ? "Tienes " + lista.length + " herramientas." : "";
            $("loading").hidden = true;
            $("app").hidden = false;
        } catch (err) {
            $("loading").hidden = true;
            $("error").hidden = false;
            $("error-texto").textContent = "No se pudieron cargar tus herramientas: " + (err.message || err);
        }
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
    else iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
