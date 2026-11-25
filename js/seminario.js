/* El código de seminario.html: la página de un seminario de arbitraje, la que
   ve quien participa (seminario.html#<id>).

   Quién ve qué lo decide la base (migración seminarios_base): un participante
   lee solo los seminarios donde tiene el acceso vigente y que no están en
   borrador; administración, todos. Esta página solo pinta. Sin #id, lista los
   seminarios que la cuenta puede ver (si es uno solo, lo abre).

   Lo que pinta: el encabezado (título, fechas, docentes, zona horaria), la
   tarjeta del Zoom, el aviso de asistencia, el programa por día en una tabla
   con la hora del programa y, si la zona es otra, también la de Costa Rica
   (js/hora-cr.js), las clases como tarjetas (diapositivas, grabación,
   enlaces) y el lugar de «Prácticas» y «Examen final», apagados hasta que
   lleguen (etapas 3 y 4).

   Las diapositivas de una clase: las propias del docente (bucket privado
   «seminarios», firmadas por una hora) o, si no trae, la presentación del tema
   del curso Árbitro Nacional (js/seminario-temas.js). Las abre
   js/seminario-visor.js.

   Todo texto que viene de la base entra por textContent; los enlaces solo si
   son https.

   Ver «Los seminarios de arbitraje» en docs/decisiones/permisos-y-roles.md. */
(function () {
    "use strict";
    const $ = (id) => document.getElementById(id);
    const ZONA_CR = "America/Costa_Rica";
    const BUCKET = "seminarios";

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
    const esHttps = (u) => /^https:\/\/[^\s]+$/i.test(String(u || ""));
    function enlaceFuera(href, texto, clase) {
        const a = el("a", clase || "font-semibold underline text-accent-700 dark:text-accent-400", texto);
        a.href = href;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        return a;
    }

    /* ------------------------------------------------ horas y zonas
       Una clase está escrita en la zona del seminario («2026-12-02», «18:00»,
       «America/Argentina/Buenos_Aires»). Para mostrarla también en Costa Rica
       hace falta el momento: se busca el instante cuyo reloj, en esa zona,
       marca esa hora (dos pasadas, por si el desfase cambia ese día). */
    function desfaseMin(zona, t) {
        const p = new Intl.DateTimeFormat("en-US", { timeZone: zona, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(t));
        const g = (tipo) => Number((p.find((x) => x.type === tipo) || {}).value);
        return (Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - t) / 60000;   // la hora de pared de esa zona, como si fuera UTC
    }
    function momentoEnZona(dia, hora, zona) {
        const [y, m, d] = String(dia).split("-").map(Number);
        const [h, mi] = String(hora).split(":").map(Number);
        const pared = Date.UTC(y, m - 1, d, h, mi);   // la hora escrita, contada en UTC solo para hacer la cuenta
        let t = pared - desfaseMin(zona, pared) * 60000;
        t = pared - desfaseMin(zona, t) * 60000;
        return new Date(t);
    }
    function horaEn(momento, zona) {
        return momento.toLocaleTimeString("es-CR", { timeZone: zona, hour: "numeric", minute: "2-digit" });
    }
    function nombreZona(zona) {
        try {
            const p = new Intl.DateTimeFormat("es-CR", { timeZone: zona, timeZoneName: "long" }).formatToParts(new Date());
            const n = (p.find((x) => x.type === "timeZoneName") || {}).value;
            return n ? n + " (" + zona.replace(/_/g, " ") + ")" : zona;
        } catch (e) { return zona; }
    }
    const zonaValida = (zona) => { try { new Intl.DateTimeFormat("es-CR", { timeZone: zona }); return true; } catch (e) { return false; } };
    function diaLargo(dia) {
        return HoraCR.fecha(dia, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    }
    function rangoFechas(a, b) {
        if (a === b) return diaLargo(a);
        return "Del " + HoraCR.fecha(a, { day: "numeric", month: "long" }) + " al " + HoraCR.fecha(b, { day: "numeric", month: "long", year: "numeric" });
    }

    /* ------------------------------------------------ la lista (sin #id) */
    function pintarLista(seminarios, soyAdmin) {
        const ul = $("lista-seminarios");
        ul.textContent = "";
        seminarios.forEach((s) => {
            const li = el("li");
            const a = el("a", "block bg-white dark:bg-brand-900 rounded-2xl shadow-md p-5 border-2 border-transparent hover:border-accent-500 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400");
            a.href = "#" + s.id;
            const h = el("h2", "font-serif text-xl font-bold text-brand-800 dark:text-white");
            h.append(oculto("⚖️ "), document.createTextNode(s.titulo));
            a.append(h, el("p", "text-sm text-brand-600 dark:text-brand-300 mt-1", rangoFechas(s.fecha_inicio, s.fecha_fin)));
            if (soyAdmin && s.estado !== "publicado") a.append(el("p", "text-xs font-semibold mt-2 text-brand-700 dark:text-brand-200", s.estado === "borrador" ? "Borrador: solo lo ve administración" : "Terminado"));
            li.append(a);
            ul.append(li);
        });
        $("vista-lista").hidden = false;
        $("vista-seminario").hidden = true;
        $("lista-vacia").hidden = seminarios.length > 0;
        document.title = "Mis seminarios — Ajedrez Integral";
    }

    /* ------------------------------------------------ el seminario */
    function pintarEncabezado(s, clases) {
        $("sem-titulo").textContent = s.titulo;
        $("sem-subtitulo").textContent = s.subtitulo || "";
        $("sem-subtitulo").hidden = !s.subtitulo;
        $("sem-fechas").textContent = rangoFechas(s.fecha_inicio, s.fecha_fin);
        const docentes = [...new Set(clases.map((c) => (c.docente || "").trim()).filter(Boolean))];
        $("sem-docentes-caja").hidden = !docentes.length;
        $("sem-docentes").textContent = docentes.join(" · ");
        $("sem-zona").textContent = nombreZona(s.zona_horaria);
        $("sem-borrador").hidden = s.estado !== "borrador";
        $("sem-terminado").hidden = s.estado !== "terminado";
        document.title = s.titulo + " — Ajedrez Integral";
    }

    function pintarZoom(s) {
        const caja = $("zoom-caja");
        caja.hidden = !(esHttps(s.zoom_url) || s.zoom_detalle);
        const ir = $("zoom-ir");
        ir.hidden = !esHttps(s.zoom_url);
        if (esHttps(s.zoom_url)) ir.href = s.zoom_url;
        $("zoom-detalle").textContent = s.zoom_detalle || "";
        $("zoom-detalle").hidden = !s.zoom_detalle;
    }

    function pintarAsistencia(s) {
        $("asistencia-caja").hidden = !s.asistencia;
        $("asistencia-texto").textContent = s.asistencia || "";
    }

    function pintarPrograma(s, clases) {
        const otraZona = s.zona_horaria !== ZONA_CR && zonaValida(s.zona_horaria);
        const caja = $("programa");
        caja.textContent = "";
        const porDia = new Map();
        clases.forEach((c) => {
            if (!porDia.has(c.dia)) porDia.set(c.dia, []);
            porDia.get(c.dia).push(c);
        });
        if (!clases.length) caja.append(el("p", "text-brand-600 dark:text-brand-300", "El programa todavía no tiene clases."));
        [...porDia.keys()].sort().forEach((dia) => {
            const sec = el("section", "mt-6 first:mt-0");
            const h = el("h3", "font-serif text-lg font-bold text-brand-800 dark:text-white first-letter:uppercase", diaLargo(dia));
            sec.append(h);
            const envoltura = el("div", "overflow-x-auto mt-2 rounded-xl border border-brand-200 dark:border-brand-700");
            const t = el("table", "w-full text-sm text-left");
            const cap = el("caption", "sr-only", "Programa del " + diaLargo(dia));
            t.append(cap);
            const thead = el("thead", "bg-brand-100 dark:bg-brand-800 text-brand-800 dark:text-brand-100");
            const trh = el("tr");
            const cols = [otraZona ? "Hora del programa" : "Hora (Costa Rica)"];
            if (otraZona) cols.push("Hora de Costa Rica");
            cols.push("Clase", "Docente");
            cols.forEach((c) => { const th = el("th", "px-3 py-2 font-semibold", c); th.scope = "col"; trh.append(th); });
            thead.append(trh);
            t.append(thead);
            const tb = el("tbody", "divide-y divide-brand-100 dark:divide-brand-700 bg-white dark:bg-brand-900");
            porDia.get(dia).forEach((c) => {
                const tr = el("tr");
                const zonaProg = zonaValida(s.zona_horaria) ? s.zona_horaria : ZONA_CR;
                const ini = momentoEnZona(c.dia, c.hora_inicio, zonaProg);
                const fin = momentoEnZona(c.dia, c.hora_fin, zonaProg);
                tr.append(el("td", "px-3 py-2 whitespace-nowrap", horaEn(ini, zonaProg) + " – " + horaEn(fin, zonaProg)));
                if (otraZona) {
                    const td = el("td", "px-3 py-2 whitespace-nowrap", HoraCR.hora(ini) + " – " + HoraCR.hora(fin));
                    if (HoraCR.dia(ini) !== c.dia) td.append(el("span", "block text-xs text-brand-600 dark:text-brand-300", HoraCR.fecha(ini, { weekday: "long", day: "numeric", month: "long" })));
                    tr.append(td);
                }
                const tdC = el("td", "px-3 py-2");
                const a = el("a", "underline text-accent-700 dark:text-accent-400 font-semibold", c.titulo);
                a.href = "#clase-" + c.id;
                a.addEventListener("click", (e) => {
                    e.preventDefault();
                    const destino = document.getElementById("clase-" + c.id);
                    if (destino) { destino.scrollIntoView({ block: "start" }); destino.focus(); }
                });
                tdC.append(a);
                tr.append(tdC, el("td", "px-3 py-2", c.docente || "—"));
                tb.append(tr);
            });
            t.append(tb);
            envoltura.append(t);
            sec.append(envoltura);
            caja.append(sec);
        });
        $("programa-nota").textContent = otraZona
            ? "Las horas del programa están en " + nombreZona(s.zona_horaria) + "; la segunda columna es la hora de Costa Rica."
            : "Las horas están en hora de Costa Rica.";
    }

    async function urlsPropias(s, c) {
        const rutas = [];
        for (let n = 1; n <= c.pdf_paginas; n++) rutas.push(s.id + "/" + c.id + "/" + c.pdf_carpeta + "/" + n + "." + c.pdf_formato);
        const { data, error } = await sb.storage.from(BUCKET).createSignedUrls(rutas, 3600);
        if (error) throw new Error("No se pudieron abrir las diapositivas: " + error.message);
        const urls = (data || []).map((d) => d && d.signedUrl);
        if (urls.some((u) => !u)) throw new Error("Tu cuenta no tiene acceso a estas diapositivas.");
        return SeminarioVisor.deImagenes(urls, Array.isArray(c.pdf_textos) ? c.pdf_textos : []);
    }

    function tarjetaClase(s, c) {
        const li = el("li", "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-5 scroll-mt-28 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400");
        li.id = "clase-" + c.id;
        li.tabIndex = -1;
        const orden = el("p", "text-xs font-semibold uppercase tracking-wide text-brand-600 dark:text-brand-300", "Clase " + c.orden);
        const h = el("h3", "font-serif text-lg font-bold text-brand-800 dark:text-white mt-1", c.titulo);
        const zonaProg = zonaValida(s.zona_horaria) ? s.zona_horaria : ZONA_CR;
        const ini = momentoEnZona(c.dia, c.hora_inicio, zonaProg);
        const fin = momentoEnZona(c.dia, c.hora_fin, zonaProg);
        let cuando = HoraCR.fecha(c.dia, { weekday: "long", day: "numeric", month: "long" }) + ", " + horaEn(ini, zonaProg) + " – " + horaEn(fin, zonaProg);
        if (zonaProg !== ZONA_CR) cuando += " (" + HoraCR.hora(ini) + " – " + HoraCR.hora(fin) + " en Costa Rica)";
        li.append(orden, h, el("p", "text-sm text-brand-700 dark:text-brand-200 mt-1", cuando));
        if (c.docente) li.append(el("p", "text-sm text-brand-700 dark:text-brand-200", "Docente: " + c.docente));
        const tema = c.leccion && window.SeminarioTemas ? SeminarioTemas.porId(c.leccion) : null;
        if (tema) li.append(el("p", "text-sm text-brand-600 dark:text-brand-300 mt-1", "Parte del tema " + tema.n + " del curso Árbitro Nacional: " + tema.titulo));

        const acciones = el("div", "flex flex-wrap gap-2 mt-4");
        const propias = !!(c.pdf_carpeta && c.pdf_paginas);
        if (propias || tema) {
            const b = el("button", "inline-flex items-center gap-1 rounded-lg px-4 py-2 text-sm font-semibold bg-accent-500 text-brand-900 hover:bg-accent-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 focus-visible:ring-offset-2");
            b.type = "button";
            b.dataset.diapositivas = c.id;
            b.append(oculto("🖼️ "), document.createTextNode(propias ? "Ver diapositivas (" + c.pdf_paginas + ")" : "Ver diapositivas del curso"));
            b.setAttribute("aria-haspopup", "dialog");
            b.addEventListener("click", () => {
                SeminarioVisor.abrir(c.titulo, propias ? () => urlsPropias(s, c) : () => SeminarioVisor.dePptx(SeminarioTemas.ruta(tema.id)), b);
            });
            acciones.append(b);
        } else {
            acciones.append(el("p", "text-sm text-brand-600 dark:text-brand-300", "Las diapositivas de esta clase todavía no están."));
        }
        li.append(acciones);

        const abajo = el("div", "mt-4 border-t border-brand-100 dark:border-brand-700 pt-3 text-sm space-y-1");
        if (esHttps(c.grabacion_url)) {
            const p = el("p");
            p.append(oculto("🎬 "), enlaceFuera(c.grabacion_url, "Ver la grabación"));
            abajo.append(p);
        } else {
            abajo.append(el("p", "text-brand-600 dark:text-brand-300", "La grabación se publica después de la clase."));
        }
        const enlaces = (Array.isArray(c.enlaces) ? c.enlaces : []).filter((x) => x && esHttps(x.url));
        if (enlaces.length) {
            const ul = el("ul", "list-disc pl-5 space-y-1");
            enlaces.forEach((x) => { const i = el("li"); i.append(enlaceFuera(x.url, x.titulo || x.url)); ul.append(i); });
            abajo.append(el("p", "font-semibold text-brand-800 dark:text-brand-100 mt-2", "Enlaces"), ul);
        }
        li.append(abajo);
        return li;
    }

    function pintarClases(s, clases) {
        const ul = $("clases");
        ul.textContent = "";
        clases.forEach((c) => ul.append(tarjetaClase(s, c)));
        $("clases-vacio").hidden = clases.length > 0;
    }

    async function abrirSeminario(id, soyAdmin) {
        const [r1, r2, r3] = await Promise.all([
            sb.from("seminarios").select("id, titulo, subtitulo, fecha_inicio, fecha_fin, zona_horaria, zoom_url, zoom_detalle, asistencia, estado").eq("id", id).maybeSingle(),
            sb.from("seminario_clases").select("id, orden, titulo, dia, hora_inicio, hora_fin, docente, curso, leccion, enlaces, grabacion_url, pdf_carpeta, pdf_paginas, pdf_formato, pdf_textos").eq("seminario_id", id).order("dia").order("hora_inicio").order("orden"),
            soyAdmin ? Promise.resolve({ data: null }) : sb.from("seminario_inscritos").select("hasta").eq("seminario_id", id).maybeSingle(),
        ]);
        if (r1.error) throw r1.error;
        if (r2.error) throw r2.error;
        if (!r1.data) {
            $("vista-seminario").hidden = true;
            $("vista-lista").hidden = true;
            $("sin-acceso").hidden = false;
            return;
        }
        const s = r1.data, clases = r2.data || [];
        pintarEncabezado(s, clases);
        pintarZoom(s);
        pintarAsistencia(s);
        pintarPrograma(s, clases);
        pintarClases(s, clases);
        const hasta = r3 && r3.data && r3.data.hasta;
        $("sem-hasta").hidden = !hasta;
        if (hasta) $("sem-hasta").textContent = "Tu acceso a este seminario vale hasta el " + HoraCR.fecha(hasta) + ".";
        $("sin-acceso").hidden = true;
        $("vista-lista").hidden = true;
        $("vista-seminario").hidden = false;
    }

    async function cargar() {
        const { data: { session } } = await sb.auth.getSession();
        if (!session) { location.replace("login.html?next=" + encodeURIComponent("seminario.html")); return; }
        const perfil = await sb.from("profiles").select("is_admin").eq("id", session.user.id).maybeSingle();
        const soyAdmin = !!(perfil.data && perfil.data.is_admin);
        $("admin-enlace").hidden = !soyAdmin;
        const id = decodeURIComponent(location.hash.replace(/^#/, ""));
        if (/^[0-9a-f-]{36}$/i.test(id)) {
            await abrirSeminario(id, soyAdmin);
        } else {
            const { data, error } = await sb.from("seminarios").select("id, titulo, fecha_inicio, fecha_fin, estado").order("fecha_inicio", { ascending: false });
            if (error) throw error;
            const lista = data || [];
            if (lista.length === 1 && !soyAdmin) { location.replace("#" + lista[0].id); return; }
            pintarLista(lista, soyAdmin);
            $("sin-acceso").hidden = true;
        }
    }

    async function iniciar() {
        try {
            await cargar();
            $("loading").hidden = true;
            $("app").hidden = false;
        } catch (err) {
            console.error(err);
            $("loading").hidden = true;
            $("error").hidden = false;
            $("error-texto").textContent = "No se pudo cargar el seminario: " + (err.message || err);
        }
    }
    window.addEventListener("hashchange", () => {
        $("app").hidden = true;
        $("loading").hidden = false;
        iniciar().then(() => { const h = $("sem-titulo"); if (h && !$("vista-seminario").hidden) h.focus(); });
    });
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
    else iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
