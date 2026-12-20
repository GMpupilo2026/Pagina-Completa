/* El código de arbitro.html: el panel de arbitraje.

   Es el panel de dos clases de cuenta, y las dos llegan acá al iniciar sesión
   desde «Academia» (js/login.js):
   - la cuenta de árbitro (la crea un organizador o administración en
     mis-arbitros.html), que no es de la Academia: js/acceso-vigente.js la trae
     acá desde cualquier otra página;
   - quien instruye: administración y cada organizador, es decir, quien puede
     dar herramientas (`arbitros_puedo_dar()` no vacío). Para esa cuenta hay
     además «Gestión» y el enlace de vuelta a la Academia.

   Las secciones (cada una sale solo si tiene algo):
   - Seminarios: los seminarios de arbitraje donde la cuenta tiene acceso;
     administración ve todos, con el enlace para administrarlos.
   - Herramientas: las que abre `mis_herramientas()` (las licencias que siguen
     valiendo, ver «Las cuentas de árbitro»), y debajo, con candado,
     las de arbitraje que no abre y las demás que su organizador puso a la
     vista (`arbitros_cuentas.a_la_vista`; una tarjeta cerrada no lleva
     `href`, pero se alcanza con Tab y dice que le falta la licencia).
   - Sala en vivo: la sala de seminario (js/arbitro-seminario.js, que decide
     sola si mostrarse).
   - Gestión: solo quien instruye.

   La barra de secciones lleva con desplazamiento suave y marca dónde se está;
   las tarjetas aparecen con un fundido, y nada se mueve con «reducir
   movimiento» (css/panel-arbitraje.css). Quién ve qué lo sigue decidiendo la
   base: esto solo pinta. Ver «El panel de arbitraje» en
   docs/decisiones/permisos-y-roles.md. */
(function () {
    "use strict";
    const H = window.HerramientasArbitraje;
    const $ = (id) => document.getElementById(id);
    const TARJETA = "pa-tarjeta block h-full bg-white dark:bg-brand-900 rounded-2xl p-5 border border-brand-100 dark:border-brand-800 hover:border-accent-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";

    function el(tag, clase, texto) {
        const e = document.createElement(tag);
        if (clase) e.className = clase;
        if (texto != null) e.textContent = texto;
        return e;
    }
    function oculto(texto) {
        const s = el("span", null, texto);
        s.setAttribute("aria-hidden", "true");
        return s;
    }
    function tituloConEmoji(tag, emoji, texto) {
        const t = el(tag, "font-serif text-lg font-bold text-brand-800 dark:text-white");
        t.append(oculto((emoji || "♟️") + " "), document.createTextNode(texto));
        return t;
    }
    function irA(texto) {
        const p = el("p", "mt-3 text-sm font-semibold text-accent-700 dark:text-accent-400");
        p.append(document.createTextNode(texto + " "), oculto("→"));
        p.lastChild.className = "pa-flecha";
        return p;
    }

    function tarjeta(h) {
        /* La tarjeta estira para igualar la fila de la cuadrícula y el «Ver su
           manual» va debajo, dentro del mismo li: con `h-full` en la tarjeta,
           el enlace quedaba fuera del li y lo tapaba la tarjeta de abajo. */
        const li = el("li", "pa-revelar flex flex-col");
        const a = el("a", TARJETA.replace("h-full", "flex-1"));
        a.href = h.href;
        a.append(tituloConEmoji("h3", h.emoji, h.corto || h.nombre), el("p", "text-sm text-brand-600 dark:text-brand-300 mt-2", h.resumen || ""), irA("Abrir"));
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
        const li = el("li", "pa-revelar flex flex-col");
        const caja = el("div", "flex-1 bg-white dark:bg-brand-900 rounded-2xl p-5 border-2 border-dashed border-brand-300 dark:border-brand-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400");
        caja.tabIndex = 0;
        caja.setAttribute("aria-disabled", "true");
        caja.dataset.herramienta = h.id;
        const estado = el("p", "inline-flex items-center gap-1 mt-2 text-xs font-semibold rounded-full px-2 py-0.5 bg-brand-100 text-brand-800 dark:bg-brand-800 dark:text-brand-100");
        estado.append(oculto("🔒"), document.createTextNode(" Sin licencia todavía"));
        caja.append(tituloConEmoji("h3", h.emoji, h.corto || h.nombre), estado, el("p", "text-sm text-brand-600 dark:text-brand-300 mt-2", h.resumen || ""));
        li.appendChild(caja);
        const pedir = el("a", "self-start mt-2 ml-1 text-sm font-semibold underline text-accent-700 dark:text-accent-400", "Cómo conseguir la licencia");
        pedir.href = "herramientas-arbitraje.html#" + (h.tema || "arbitraje");
        pedir.setAttribute("aria-label", "Cómo conseguir la licencia de " + (h.corto || h.nombre));
        li.appendChild(pedir);
        return li;
    }

    /* Una tarjeta que lleva a otra página (seminarios y gestión). */
    function tarjetaEnlace(href, emoji, titulo, texto, accion) {
        const li = el("li", "pa-revelar");
        const a = el("a", TARJETA);
        a.href = href;
        a.append(tituloConEmoji("h3", emoji, titulo), el("p", "text-sm text-brand-600 dark:text-brand-300 mt-2", texto), irA(accion));
        li.append(a);
        return li;
    }

    function fecha(s) { return window.HoraCR ? HoraCR.fecha(s) : s; }

    /* Los seminarios de arbitraje. La RLS ya deja ver solo los vigentes y
       publicados de quien participa; para no confundir a administración (que
       los ve todos) con un participante, el participante cruza con su propia
       fila de seminario_inscritos. Si falla, no se pinta nada: el panel sigue
       con lo demás. */
    async function pintarSeminarios(uid, soyAdmin) {
        try {
            const pedidos = [sb.from("seminarios").select("id, titulo, fecha_inicio, fecha_fin, estado").order("fecha_inicio", { ascending: false })];
            if (!soyAdmin) pedidos.push(sb.from("seminario_inscritos").select("seminario_id").eq("persona_id", uid));
            const [sem, ins] = await Promise.all(pedidos);
            if (sem.error || (ins && ins.error)) return 0;
            const mios = ins ? new Set((ins.data || []).map((x) => x.seminario_id)) : null;
            const lista = (sem.data || []).filter((s) => !mios || mios.has(s.id));
            const ul = $("seminarios-lista");
            ul.textContent = "";
            lista.forEach((s) => {
                let cuando = fecha(s.fecha_inicio) + (s.fecha_fin !== s.fecha_inicio ? " al " + fecha(s.fecha_fin) : "");
                if (soyAdmin && s.estado !== "publicado") cuando += s.estado === "borrador" ? " · Borrador" : " · Terminado";
                ul.append(tarjetaEnlace("seminario.html#" + s.id, "⚖️", s.titulo, cuando, "Entrar al seminario"));
            });
            $("seminarios-admin").hidden = !soyAdmin;
            $("seminarios-bajada").textContent = soyAdmin
                ? "Todos los seminarios de arbitraje; los participantes solo ven los publicados."
                : "Los seminarios de arbitraje a los que tienes acceso.";
            $("seminarios-caja").hidden = lista.length === 0 && !soyAdmin;
            return lista.length;
        } catch (e) { return 0; }
    }

    /* Lo de quien instruye. Lo que es solo de administración no se le ofrece
       a un organizador (y su página tampoco lo dejaría entrar). */
    function pintarGestion(soyAdmin) {
        const ul = $("gestion");
        ul.textContent = "";
        const items = [
            ["mis-arbitros.html", "🧑‍⚖️", "Mis árbitros", "Crea las cuentas de tus árbitros y elige qué herramientas usa cada uno.", "Abrir", true],
            ["seminarios-admin.html", "🎓", "Seminarios de arbitraje", "Arma un seminario con su programa y sus clases, sube las diapositivas y da acceso.", "Administrar", soyAdmin],
            ["licencias.html", "🔑", "Licencias de herramientas", "Genera y controla las licencias de las herramientas.", "Abrir", soyAdmin],
            ["herramientas-arbitraje.html", "🧰", "Vitrina de herramientas", "Qué hace cada herramienta de arbitraje y cómo se consigue.", "Ver", true],
            ["clases.html", "🏛️", "Panel de la Academia", "Tus alumnos, tus clases y todo lo demás de la Academia.", "Ir a la Academia", true],
        ];
        items.filter((x) => x[5]).forEach((x) => ul.append(tarjetaEnlace(x[0], x[1], x[2], x[3], x[4])));
        $("gestion-caja").hidden = false;
    }

    /* La barra de secciones: una píldora por sección que se ve. */
    function pintarSecciones() {
        const ul = $("secciones-lista");
        ul.textContent = "";
        const secciones = Array.from(document.querySelectorAll("[data-seccion]")).filter((s) => !s.hidden);
        secciones.forEach((s) => {
            const li = el("li");
            const a = el("a", "pa-pildora", s.dataset.seccion);
            a.href = "#" + s.id;
            li.append(a);
            ul.append(li);
        });
        $("secciones").hidden = secciones.length < 2;
        marcarSeccion(secciones);
    }

    // Marca en la barra la sección que se está leyendo.
    let observador = null;
    function marcarSeccion(secciones) {
        if (observador) observador.disconnect();
        if (!("IntersectionObserver" in window) || !secciones.length) return;
        const pildoras = () => Array.from(document.querySelectorAll("#secciones-lista a"));
        observador = new IntersectionObserver((entradas) => {
            const vista = entradas.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
            if (!vista) return;
            pildoras().forEach((p) => {
                if (p.getAttribute("href") === "#" + vista.target.id) p.setAttribute("aria-current", "true");
                else p.removeAttribute("aria-current");
            });
        }, { rootMargin: "-35% 0px -55% 0px" });
        secciones.forEach((s) => observador.observe(s));
    }

    /* Lo que aparece con un fundido. Sin IntersectionObserver o con «reducir
       movimiento», todo queda a la vista de entrada. */
    function revelar() {
        const raiz = document.documentElement;
        // Con el Modo Adaptado (lector de pantalla) tampoco: ahí todo va quieto.
        const quieto = (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) || raiz.classList.contains("adaptive-mode");
        raiz.classList.add("pa-suave");
        if (quieto || !("IntersectionObserver" in window)) return;
        raiz.classList.add("pa-mueve");
        const io = new IntersectionObserver((entradas) => {
            entradas.forEach((e) => {
                if (!e.isIntersecting) return;
                e.target.classList.add("pa-visible");
                io.unobserve(e.target);
            });
        }, { rootMargin: "0px 0px -6% 0px" });
        document.querySelectorAll("ul").forEach((lista) => {
            // Las tarjetas de una misma lista entran una detrás de otra.
            lista.querySelectorAll(":scope > li.pa-revelar").forEach((li, n) => li.style.setProperty("--pa-retraso", Math.min(n, 8) * 60 + "ms"));
        });
        document.querySelectorAll(".pa-revelar").forEach((nodo) => io.observe(nodo));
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
            const uid = session.user.id;
            const [mias, perfil, cuenta, puede] = await Promise.all([
                sb.rpc("mis_herramientas"),
                sb.from("profiles").select("full_name, role, is_admin").eq("id", uid).maybeSingle(),
                sb.from("arbitros_cuentas").select("a_la_vista").eq("arbitro_id", uid).maybeSingle(),
                sb.rpc("arbitros_puedo_dar"),
            ]);
            if (mias.error) throw mias.error;
            const p = perfil.data || {};
            const esArbitro = p.role === "arbitro";
            // Para que las herramientas tengan el regreso a este panel.
            VolverArbitraje.anotar(uid, esArbitro);
            const soyAdmin = !!p.is_admin;
            const instruye = !esArbitro && !puede.error && Array.isArray(puede.data) && puede.data.length > 0;
            const nombre = p.full_name ? p.full_name.split(" ")[0] : "";
            $("saludo").textContent = nombre ? "Hola, " + nombre : "Panel de arbitraje";
            $("rol").textContent = soyAdmin ? "Administración" : instruye ? "Instructor" : esArbitro ? "Árbitro" : "Tu cuenta";
            $("bajada").textContent = instruye
                ? "Tus seminarios, tus herramientas, la sala de seminario y la gestión de tus árbitros, en un solo lugar."
                : "Tus seminarios, tus herramientas y la sala de seminario, en un solo lugar.";
            $("ir-academia").hidden = esArbitro;

            const lista = H.conLicenciaPropia().filter((h) => H.abre(mias.data, h));
            const ul = $("lista");
            ul.textContent = "";
            lista.forEach((h) => ul.appendChild(tarjeta(h)));
            // Las que todavía no abre, con candado: todas las de arbitraje y, de las demás, las que su organizador puso a la vista.
            const vista = (cuenta && !cuenta.error && cuenta.data && cuenta.data.a_la_vista) || [];
            const cerradas = H.conLicenciaPropia().filter((h) => (H.siempreALaVista(h) || vista.includes(h.id)) && !H.abre(mias.data, h));
            const ulc = $("cerradas");
            ulc.textContent = "";
            cerradas.forEach((h) => ulc.appendChild(tarjetaCerrada(h)));
            $("cerradas-caja").hidden = cerradas.length === 0;
            const semis = await pintarSeminarios(uid, soyAdmin);
            $("vacio").hidden = lista.length > 0 || semis > 0 || instruye;
            $("herramientas-caja").hidden = !lista.length && !cerradas.length && $("vacio").hidden;
            $("cuantas").textContent = lista.length === 1
                ? "Tienes 1 herramienta."
                : lista.length ? "Tienes " + lista.length + " herramientas." : "";
            if (instruye) pintarGestion(soyAdmin);

            $("loading").hidden = true;
            $("app").hidden = false;
            pintarSecciones();
            revelar();
            // La sala de seminario se muestra sola cuando sabe quién es: entonces entra en la barra.
            new MutationObserver(pintarSecciones).observe($("seminario-caja"), { attributes: true, attributeFilter: ["hidden"] });
        } catch (err) {
            $("loading").hidden = true;
            $("error").hidden = false;
            $("error-texto").textContent = "No se pudo cargar tu panel: " + (err.message || err);
        }
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
    else iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
