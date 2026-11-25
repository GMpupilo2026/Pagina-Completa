/* El código de seminarios-admin.html: los seminarios de arbitraje, del lado
   de administración.

   - Crear y editar un seminario: título, fechas, zona horaria del programa,
     Zoom, aviso de asistencia y estado (borrador / publicado / terminado).
   - Sus clases: orden, día y horario (en la zona del seminario), docente, el
     tema del curso Árbitro Nacional del que parte (js/seminario-temas.js),
     grabación, enlaces y el PDF del docente, partido en imágenes en el
     navegador (js/pdf-diapositivas.js, la misma copia de la clase en vivo) y
     subido al bucket privado «seminarios».
   - Quién entra: dar o quitar el acceso a una cuenta que ya existe
     (seminarios_acceso_dar / seminarios_acceso_quitar) o crearle una cuenta
     de árbitro con el seminario ya puesto (Edge Function arbitro-cuentas,
     acción «crear» con `seminario`).

   Lo decide la base: `seminarios` y `seminario_clases` solo las escribe
   administración (RLS) y `seminario_inscritos` solo esas funciones, que
   validan y quedan en la bitácora. Esta página no salta nada.

   Ver «Los seminarios de arbitraje» en docs/decisiones/permisos-y-roles.md. */
(function () {
    "use strict";
    const $ = (id) => document.getElementById(id);
    const BUCKET = "seminarios";
    const FUNCION = window.SUPABASE_URL + "/functions/v1/arbitro-cuentas";
    const ENTRAR = "https://ajedrez-integral.com/login.html";
    const ZONAS = [
        ["America/Costa_Rica", "Costa Rica"], ["America/Mexico_City", "México (centro)"], ["America/Guatemala", "Guatemala"],
        ["America/El_Salvador", "El Salvador"], ["America/Tegucigalpa", "Honduras"], ["America/Managua", "Nicaragua"],
        ["America/Panama", "Panamá"], ["America/Bogota", "Colombia"], ["America/Lima", "Perú"], ["America/Guayaquil", "Ecuador"],
        ["America/Caracas", "Venezuela"], ["America/Santo_Domingo", "República Dominicana"], ["America/Havana", "Cuba"],
        ["America/La_Paz", "Bolivia"], ["America/Santiago", "Chile"], ["America/Asuncion", "Paraguay"],
        ["America/Argentina/Buenos_Aires", "Argentina"], ["America/Montevideo", "Uruguay"], ["America/Sao_Paulo", "Brasil (Brasilia)"],
        ["America/New_York", "Estados Unidos (este)"], ["Europe/Madrid", "España"], ["UTC", "UTC"],
    ];

    let seminarios = [];
    let actual = null;      // el seminario abierto
    let clases = [];

    function el(tag, clase, texto) {
        const e = document.createElement(tag);
        if (clase) e.className = clase;
        if (texto != null) e.textContent = texto;
        return e;
    }
    function avisar(texto, error) { Avisos.avisar(texto, { tipo: error ? "error" : "ok" }); }
    const errorDe = (e) => (e && (e.message || e.error_description)) || String(e);
    const BOTON = "text-sm font-semibold px-4 py-2 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 disabled:opacity-60";
    const SECUNDARIO = BOTON + " bg-brand-100 dark:bg-brand-800 hover:bg-brand-200 dark:hover:bg-brand-700";
    const PRINCIPAL = BOTON + " bg-accent-500 hover:bg-accent-600 text-brand-900";
    const PELIGRO = BOTON + " bg-red-100 text-red-800 hover:bg-red-200 dark:bg-red-950 dark:text-red-200 dark:hover:bg-red-900";
    const CAMPO = "mt-1 w-full rounded-lg border border-brand-300 dark:border-brand-600 bg-white dark:bg-brand-800 px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
    function boton(texto, clase, alHacer) {
        const b = el("button", clase || SECUNDARIO, texto);
        b.type = "button";
        if (alHacer) b.addEventListener("click", alHacer);
        return b;
    }
    let cuenta = 0;
    function campo(etiqueta, input, ayuda) {
        const id = "c" + (++cuenta);
        input.id = id;
        if (!input.className) input.className = CAMPO;
        const caja = el("div");
        const l = el("label", "block text-sm font-semibold", etiqueta);
        l.htmlFor = id;
        caja.append(l, input);
        if (ayuda) {
            const p = el("p", "text-xs text-brand-600 dark:text-brand-300 mt-1", ayuda);
            p.id = id + "-ayuda";
            input.setAttribute("aria-describedby", p.id);
            caja.append(p);
        }
        return caja;
    }
    function entrada(tipo, valor, extra) {
        const i = document.createElement("input");
        i.type = tipo;
        i.value = valor == null ? "" : valor;
        Object.assign(i, extra || {});
        return i;
    }
    const https = (u) => !u || /^https:\/\/\S+$/i.test(u);

    /* ------------------------------------------------ la lista */
    async function cargarLista() {
        const { data, error } = await sb.from("seminarios").select("id, titulo, fecha_inicio, fecha_fin, estado").order("fecha_inicio", { ascending: false });
        if (error) throw error;
        seminarios = data || [];
        const ul = $("lista");
        ul.textContent = "";
        seminarios.forEach((s) => {
            const li = el("li");
            const b = boton("", "w-full text-left bg-white dark:bg-brand-900 rounded-xl shadow p-4 border-2 " + (actual && actual.id === s.id ? "border-accent-500" : "border-transparent hover:border-accent-400") + " focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", () => abrir(s.id));
            b.append(el("span", "block font-semibold text-brand-800 dark:text-white", s.titulo),
                el("span", "block text-xs text-brand-600 dark:text-brand-300 mt-1", HoraCR.fecha(s.fecha_inicio) + " · " + ({ borrador: "Borrador", publicado: "Publicado", terminado: "Terminado" }[s.estado] || s.estado)));
            if (actual && actual.id === s.id) b.setAttribute("aria-current", "true");
            li.append(b);
            ul.append(li);
        });
        $("lista-vacia").hidden = seminarios.length > 0;
    }

    /* ------------------------------------------------ el seminario */
    function formularioSeminario(s) {
        const caja = $("ficha");
        caja.textContent = "";
        const nuevo = !s.id;
        const h = el("h2", "font-serif text-2xl font-bold text-brand-800 dark:text-white focus:outline-none", nuevo ? "Nuevo seminario" : "Datos del seminario");
        h.id = "ficha-titulo";
        h.tabIndex = -1;
        const f = el("form", "grid sm:grid-cols-2 gap-4 mt-4");
        const titulo = entrada("text", s.titulo, { required: true, maxLength: 160 });
        const subtitulo = entrada("text", s.subtitulo, { maxLength: 300 });
        const ini = entrada("date", s.fecha_inicio, { required: true });
        const fin = entrada("date", s.fecha_fin, { required: true });
        const zona = el("select");
        ZONAS.forEach(([z, n]) => { const o = el("option", null, n + " — " + z); o.value = z; zona.append(o); });
        if (s.zona_horaria && !ZONAS.some(([z]) => z === s.zona_horaria)) { const o = el("option", null, s.zona_horaria); o.value = s.zona_horaria; zona.append(o); }
        zona.value = s.zona_horaria || "America/Costa_Rica";
        const zoom = entrada("url", s.zoom_url, { maxLength: 500, placeholder: "https://…" });
        const zoomDet = el("textarea");
        zoomDet.rows = 2; zoomDet.maxLength = 300; zoomDet.value = s.zoom_detalle || "";
        const asis = el("textarea");
        asis.rows = 4; asis.maxLength = 1500; asis.value = s.asistencia || "";
        const estado = el("select");
        [["borrador", "Borrador (solo lo ve administración)"], ["publicado", "Publicado (lo ven los participantes)"], ["terminado", "Terminado (sigue visible, con las grabaciones)"]]
            .forEach(([v, n]) => { const o = el("option", null, n); o.value = v; estado.append(o); });
        estado.value = s.estado || "borrador";

        const ancho = (n) => { n.classList.add("sm:col-span-2"); return n; };
        f.append(
            ancho(campo("Título", titulo)),
            ancho(campo("Subtítulo (opcional)", subtitulo)),
            campo("Primer día", ini), campo("Último día", fin),
            ancho(campo("Zona horaria del programa", zona, "Las horas de las clases se escriben en esta zona; la página del participante las enseña también en hora de Costa Rica.")),
            ancho(campo("Enlace de Zoom (opcional)", zoom)),
            ancho(campo("ID y código de acceso del Zoom (opcional)", zoomDet)),
            ancho(campo("Aviso de asistencia (opcional)", asis, "Por ejemplo, qué porcentaje de asistencia se exige y cómo se registra.")),
            ancho(campo("Estado", estado)),
        );
        const acciones = el("div", "sm:col-span-2 flex flex-wrap gap-2");
        const guardar = el("button", PRINCIPAL, nuevo ? "Crear el seminario" : "Guardar los datos");
        guardar.type = "submit";
        acciones.append(guardar);
        if (!nuevo) {
            const ver = el("a", SECUNDARIO, "Ver como participante");
            ver.href = "seminario.html#" + s.id;
            ver.target = "_blank";
            ver.rel = "noopener";
            acciones.append(ver, boton("Borrar el seminario", PELIGRO, () => borrarSeminario(s)));
        }
        f.append(acciones);
        f.addEventListener("submit", async (ev) => {
            ev.preventDefault();
            const datos = {
                titulo: titulo.value.trim(), subtitulo: subtitulo.value.trim() || null,
                fecha_inicio: ini.value, fecha_fin: fin.value, zona_horaria: zona.value,
                zoom_url: zoom.value.trim() || null, zoom_detalle: zoomDet.value.trim() || null,
                asistencia: asis.value.trim() || null, estado: estado.value,
            };
            if (datos.titulo.length < 3) { avisar("Escribe el título del seminario.", true); titulo.focus(); return; }
            if (!datos.fecha_inicio || !datos.fecha_fin || datos.fecha_fin < datos.fecha_inicio) { avisar("Revisa las fechas: el último día no puede ir antes del primero.", true); ini.focus(); return; }
            if (!https(datos.zoom_url)) { avisar("El enlace de Zoom tiene que empezar con https://", true); zoom.focus(); return; }
            guardar.disabled = true;
            try {
                if (nuevo) {
                    const { data: { session } } = await sb.auth.getSession();
                    datos.creado_por = session.user.id;
                    const { data, error } = await sb.from("seminarios").insert(datos).select("id").single();
                    if (error) throw error;
                    avisar("Seminario creado. Ahora agrégale las clases.");
                    await cargarLista();
                    await abrir(data.id);
                } else {
                    const { error } = await sb.from("seminarios").update(datos).eq("id", s.id);
                    if (error) throw error;
                    avisar("Datos guardados.");
                    await cargarLista();
                    actual = Object.assign({}, actual, datos);
                }
            } catch (e) { avisar("No se pudo guardar: " + errorDe(e), true); }
            guardar.disabled = false;
        });
        caja.append(h, f);
        $("detalle").hidden = false;
        $("clases-caja").hidden = nuevo;
        $("gente-caja").hidden = nuevo;
        h.focus();
    }

    async function borrarSeminario(s) {
        const ok = await Avisos.confirmar("Se borran el seminario «" + s.titulo + "», sus clases, sus diapositivas y el acceso de sus participantes. Las cuentas de los participantes no se borran. No se puede deshacer.", { titulo: "Borrar el seminario", aceptar: "Borrar el seminario", peligro: true });
        if (!ok) return;
        try {
            const rutas = [];
            clases.forEach((c) => rutas.push(...rutasPdf(c)));
            if (rutas.length) await sb.storage.from(BUCKET).remove(rutas);
            const { error } = await sb.from("seminarios").delete().eq("id", s.id);
            if (error) throw error;
            actual = null;
            $("detalle").hidden = true;
            avisar("Seminario borrado.");
            await cargarLista();
        } catch (e) { avisar("No se pudo borrar: " + errorDe(e), true); }
    }

    async function abrir(id) {
        const { data, error } = await sb.from("seminarios").select("*").eq("id", id).maybeSingle();
        if (error || !data) { avisar("No se pudo abrir el seminario: " + errorDe(error || "no existe"), true); return; }
        actual = data;
        formularioSeminario(data);
        await Promise.all([cargarClases(), cargarGente(), cargarLista()]);
    }

    /* ------------------------------------------------ las clases */
    function rutasPdf(c) {
        if (!c.pdf_carpeta || !c.pdf_paginas) return [];
        const r = [];
        for (let n = 1; n <= c.pdf_paginas; n++) r.push(c.seminario_id + "/" + c.id + "/" + c.pdf_carpeta + "/" + n + "." + c.pdf_formato);
        return r;
    }

    async function cargarClases() {
        const { data, error } = await sb.from("seminario_clases").select("*").eq("seminario_id", actual.id).order("orden");
        if (error) { avisar("No se pudieron leer las clases: " + errorDe(error), true); return; }
        clases = data || [];
        const ul = $("clases");
        ul.textContent = "";
        clases.forEach((c) => ul.append(fichaClase(c)));
        $("clases-vacio").hidden = clases.length > 0;
    }

    function selectorTema(valor) {
        const s = el("select");
        const o0 = el("option", null, "Sin tema del curso");
        o0.value = "";
        s.append(o0);
        let grupo = null, bloque = null;
        SeminarioTemas.TEMAS.forEach((t) => {
            if (t.bloque !== bloque) { bloque = t.bloque; grupo = el("optgroup"); grupo.label = t.bloque; s.append(grupo); }
            const o = el("option", null, t.n + ". " + t.titulo);
            o.value = t.id;
            grupo.append(o);
        });
        s.value = valor || "";
        return s;
    }

    const enlacesATexto = (lista) => (Array.isArray(lista) ? lista : []).map((x) => (x.titulo ? x.titulo + " | " : "") + x.url).join("\n");
    function textoAEnlaces(texto) {
        const lista = [];
        for (const linea of String(texto || "").split("\n").map((x) => x.trim()).filter(Boolean)) {
            const i = linea.lastIndexOf("|");
            const url = (i >= 0 ? linea.slice(i + 1) : linea).trim();
            const titulo = (i >= 0 ? linea.slice(0, i) : "").trim().slice(0, 120);
            if (!/^https:\/\/\S+$/i.test(url)) throw new Error("Este enlace no empieza con https://: «" + linea + "»");
            lista.push(titulo ? { titulo, url } : { url });
        }
        if (lista.length > 12) throw new Error("Son 12 enlaces por clase como mucho.");
        return lista;
    }

    function fichaClase(c) {
        const nueva = !c.id;
        const li = el("li", "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-5");
        const h = el("h3", "font-serif text-lg font-bold text-brand-800 dark:text-white", nueva ? "Clase nueva" : "Clase " + c.orden + ": " + c.titulo);
        const f = el("form", "grid sm:grid-cols-6 gap-3 mt-3");
        const orden = entrada("number", c.orden, { min: 1, max: 99, required: true });
        const titulo = entrada("text", c.titulo, { maxLength: 200, required: true });
        const dia = entrada("date", c.dia || actual.fecha_inicio, { required: true });
        const ini = entrada("time", (c.hora_inicio || "").slice(0, 5), { required: true });
        const fin = entrada("time", (c.hora_fin || "").slice(0, 5), { required: true });
        const docente = entrada("text", c.docente, { maxLength: 120 });
        const tema = selectorTema(c.leccion);
        const grab = entrada("url", c.grabacion_url, { maxLength: 500, placeholder: "https://drive.google.com/…" });
        const enl = el("textarea");
        enl.rows = 3;
        enl.value = enlacesATexto(c.enlaces);
        const col = (n, cls) => { n.classList.add(cls); return n; };
        f.append(
            col(campo("Orden", orden), "sm:col-span-1"),
            col(campo("Título", titulo), "sm:col-span-5"),
            col(campo("Día", dia), "sm:col-span-2"),
            col(campo("Empieza (" + actual.zona_horaria.replace(/_/g, " ") + ")", ini), "sm:col-span-2"),
            col(campo("Termina", fin), "sm:col-span-2"),
            col(campo("Docente", docente), "sm:col-span-3"),
            col(campo("Tema del curso Árbitro Nacional", tema, "Si la clase no trae PDF propio, el participante ve la presentación de este tema."), "sm:col-span-3"),
            col(campo("Grabación (opcional)", grab), "sm:col-span-6"),
            col(campo("Enlaces (opcional)", enl, "Uno por línea: «Título | https://…»."), "sm:col-span-6"),
        );
        const acciones = el("div", "sm:col-span-6 flex flex-wrap gap-2");
        const guardar = el("button", PRINCIPAL, nueva ? "Agregar la clase" : "Guardar la clase");
        guardar.type = "submit";
        acciones.append(guardar);
        if (nueva) acciones.append(boton("Cancelar", SECUNDARIO, () => li.remove()));
        else acciones.append(boton("Borrar la clase", PELIGRO, () => borrarClase(c)));
        f.append(acciones);
        f.addEventListener("submit", async (ev) => {
            ev.preventDefault();
            let enlaces;
            try { enlaces = textoAEnlaces(enl.value); } catch (e) { avisar(e.message, true); enl.focus(); return; }
            const datos = {
                seminario_id: actual.id, orden: Number(orden.value), titulo: titulo.value.trim(), dia: dia.value,
                hora_inicio: ini.value, hora_fin: fin.value, docente: docente.value.trim() || null,
                leccion: tema.value || null, grabacion_url: grab.value.trim() || null, enlaces,
            };
            if (datos.titulo.length < 2) { avisar("Escribe el título de la clase.", true); titulo.focus(); return; }
            if (!datos.hora_inicio || !datos.hora_fin || datos.hora_fin <= datos.hora_inicio) { avisar("La clase tiene que terminar después de empezar.", true); ini.focus(); return; }
            if (!https(datos.grabacion_url)) { avisar("El enlace de la grabación tiene que empezar con https://", true); grab.focus(); return; }
            guardar.disabled = true;
            try {
                const q = nueva ? sb.from("seminario_clases").insert(datos) : sb.from("seminario_clases").update(datos).eq("id", c.id);
                const { error } = await q;
                if (error) throw error;
                avisar(nueva ? "Clase agregada." : "Clase guardada.");
                await cargarClases();
            } catch (e) {
                avisar("No se pudo guardar la clase: " + (/seminario_clases_seminario_id_orden_key|duplicate/.test(errorDe(e)) ? "ya hay otra clase con ese número de orden." : errorDe(e)), true);
            }
            guardar.disabled = false;
        });
        li.append(h, f);
        if (!nueva) li.append(cajaPdf(c));
        return li;
    }

    function cajaPdf(c) {
        const caja = el("div", "mt-4 border-t border-brand-100 dark:border-brand-700 pt-4");
        caja.append(el("p", "text-sm font-semibold", "Diapositivas propias (PDF)"));
        const estado = el("p", "text-sm text-brand-700 dark:text-brand-200 mt-1",
            c.pdf_paginas ? "Tiene " + c.pdf_paginas + (c.pdf_paginas === 1 ? " diapositiva propia." : " diapositivas propias.")
                : c.leccion ? "Sin PDF propio: se ven las diapositivas del tema del curso." : "Sin PDF propio ni tema del curso: el participante todavía no ve diapositivas.");
        const fila = el("div", "flex flex-wrap items-center gap-2 mt-2");
        const archivo = entrada("file", "", { accept: "application/pdf,.pdf" });
        archivo.className = "text-sm";
        archivo.setAttribute("aria-label", "PDF de la clase " + c.orden);
        const progreso = el("p", "text-sm text-brand-600 dark:text-brand-300 mt-2");
        progreso.setAttribute("role", "status");
        const subir = boton(c.pdf_paginas ? "Reemplazar el PDF" : "Subir el PDF", PRINCIPAL, async () => {
            subir.disabled = true;
            await subirPdf(c, archivo.files && archivo.files[0], (t) => { progreso.textContent = t; });
            subir.disabled = false;
        });
        fila.append(archivo, subir);
        if (c.pdf_paginas) fila.append(boton("Quitar el PDF", PELIGRO, () => quitarPdf(c)));
        caja.append(estado, fila, progreso);
        return caja;
    }

    async function subirPdf(c, archivo, alPaso) {
        const problema = PdfDiapositivas.problema(archivo);
        if (problema) { alPaso(problema); avisar(problema, true); return; }
        const carpeta = crypto.randomUUID();
        const base = actual.id + "/" + c.id + "/" + carpeta + "/";
        let r;
        try {
            r = await PdfDiapositivas.partir(archivo, {
                alPaso,
                subir: async (n, blob, formato) => {
                    const ruta = base + n + "." + formato;
                    const { error } = await sb.storage.from(BUCKET).upload(ruta, blob, { contentType: blob.type, upsert: false });
                    if (error) throw new Error("No se pudo subir la diapositiva " + n + ": " + error.message);
                    return ruta;
                },
            });
        } catch (e) {
            if (e.subidas && e.subidas.length) await sb.storage.from(BUCKET).remove(e.subidas);
            alPaso(e.message);
            avisar(e.message, true);
            return;
        }
        const viejas = rutasPdf(c);
        const { error } = await sb.from("seminario_clases").update({ pdf_carpeta: carpeta, pdf_paginas: r.paginas, pdf_formato: r.formato, pdf_textos: r.textos }).eq("id", c.id);
        if (error) {
            await sb.storage.from(BUCKET).remove(r.subidas);
            alPaso("No se pudo guardar: " + error.message);
            avisar("No se pudo guardar el PDF: " + error.message, true);
            return;
        }
        if (viejas.length) await sb.storage.from(BUCKET).remove(viejas);
        avisar("Listo: " + r.paginas + (r.paginas === 1 ? " diapositiva." : " diapositivas."));
        await cargarClases();
    }

    async function quitarPdf(c) {
        const ok = await Avisos.confirmar("Se borran las " + c.pdf_paginas + " diapositivas propias de «" + c.titulo + "». " + (c.leccion ? "El participante verá las del tema del curso." : "La clase queda sin diapositivas."), { titulo: "Quitar el PDF", aceptar: "Quitar el PDF", peligro: true });
        if (!ok) return;
        const viejas = rutasPdf(c);
        const { error } = await sb.from("seminario_clases").update({ pdf_carpeta: null, pdf_paginas: null, pdf_formato: null, pdf_textos: null }).eq("id", c.id);
        if (error) { avisar("No se pudo quitar: " + error.message, true); return; }
        if (viejas.length) await sb.storage.from(BUCKET).remove(viejas);
        avisar("PDF quitado.");
        await cargarClases();
    }

    async function borrarClase(c) {
        const ok = await Avisos.confirmar("Se borra la clase «" + c.titulo + "»" + (c.pdf_paginas ? " con sus diapositivas" : "") + ". No se puede deshacer.", { titulo: "Borrar la clase", aceptar: "Borrar la clase", peligro: true });
        if (!ok) return;
        const viejas = rutasPdf(c);
        const { error } = await sb.from("seminario_clases").delete().eq("id", c.id);
        if (error) { avisar("No se pudo borrar: " + error.message, true); return; }
        if (viejas.length) await sb.storage.from(BUCKET).remove(viejas);
        avisar("Clase borrada.");
        await cargarClases();
    }

    function agregarClase() {
        const siguiente = clases.reduce((m, c) => Math.max(m, c.orden), 0) + 1;
        const ficha = fichaClase({ orden: siguiente, enlaces: [] });
        $("clases").append(ficha);
        $("clases-vacio").hidden = true;
        const primero = ficha.querySelector("input[type=text]");
        if (primero) primero.focus();
    }

    /* ------------------------------------------------ los participantes */
    async function cargarGente() {
        const { data, error } = await sb.rpc("seminarios_inscritos_de", { p_seminario: actual.id });
        if (error) { avisar("No se pudieron leer los participantes: " + errorDe(error), true); return; }
        const ul = $("gente");
        ul.textContent = "";
        (data || []).forEach((p) => {
            const li = el("li", "flex flex-wrap items-center justify-between gap-2 py-2");
            const quien = el("div");
            quien.append(el("p", "font-semibold text-brand-800 dark:text-white", p.nombre || "(sin nombre)"),
                el("p", "text-xs text-brand-600 dark:text-brand-300",
                    "Usuario: " + (p.usuario || "—") + " · " + ({ arbitro: "Cuenta de árbitro", alumno: "Alumno", profesor: "Profesor" }[p.rol] || p.rol || "") +
                    " · " + (p.hasta ? (p.vigente ? "Hasta el " : "Venció el ") + HoraCR.fecha(p.hasta) : "Sin fecha de corte")));
            const quitar = boton("Quitar el acceso", PELIGRO, async () => {
                const ok = await Avisos.confirmar("«" + (p.nombre || "Esta persona") + "» deja de ver el seminario. Su cuenta no se borra.", { titulo: "Quitar el acceso", aceptar: "Quitar el acceso", peligro: true });
                if (!ok) return;
                const r = await sb.rpc("seminarios_acceso_quitar", { p_seminario: actual.id, p_persona: p.persona_id });
                if (r.error) { avisar("No se pudo quitar: " + r.error.message, true); return; }
                avisar("Acceso quitado.");
                await cargarGente();
            });
            li.append(quien, quitar);
            ul.append(li);
        });
        $("gente-cuantos").textContent = (data || []).length === 1 ? "1 participante." : (data || []).length + " participantes.";
    }

    async function buscar(ev) {
        ev.preventDefault();
        const q = $("b-texto").value.trim();
        const ul = $("b-resultados");
        ul.textContent = "";
        if (q.length < 3) { avisar("Escribe al menos 3 letras del nombre o del usuario.", true); return; }
        const patron = "%" + q.replace(/[%_,()]/g, " ") + "%";
        const { data, error } = await sb.from("profiles").select("id, full_name, email, role")
            .or("full_name.ilike." + patron + ",email.ilike." + patron).order("full_name").limit(10);
        if (error) { avisar("No se pudo buscar: " + error.message, true); return; }
        if (!(data || []).length) { ul.append(el("li", "text-sm text-brand-600 dark:text-brand-300 py-2", "No hay cuentas con eso. Puedes crearle una cuenta de árbitro abajo.")); return; }
        data.forEach((p) => {
            const li = el("li", "flex flex-wrap items-center justify-between gap-2 py-2");
            li.append(el("span", "text-sm", (p.full_name || "(sin nombre)") + " · " + String(p.email || "").replace("@alumno.ajedrez-integral.com", "")));
            li.append(boton("Darle acceso", PRINCIPAL, async () => {
                const r = await sb.rpc("seminarios_acceso_dar", { p_seminario: actual.id, p_persona: p.id, p_hasta: $("b-hasta").value || null });
                if (r.error) { avisar("No se pudo dar el acceso: " + r.error.message, true); return; }
                avisar("Listo: " + (p.full_name || "la cuenta") + " ya ve el seminario.");
                ul.textContent = "";
                await cargarGente();
            }));
            ul.append(li);
        });
    }

    async function llamar(cuerpo) {
        const ses = (await sb.auth.getSession()).data.session;
        if (!ses) throw new Error("Tu sesión venció: vuelve a entrar.");
        const res = await fetch(FUNCION, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: "Bearer " + ses.access_token, apikey: window.SUPABASE_ANON_KEY },
            body: JSON.stringify(cuerpo),
        });
        const datos = await res.json().catch(() => ({}));
        if (!res.ok || datos.error) throw new Error(datos.error || "El servidor respondió " + res.status);
        return datos;
    }

    async function crearCuenta(ev) {
        ev.preventDefault();
        const nombre = $("n-nombre").value.trim();
        const usuario = $("n-usuario").value.trim().toLowerCase();
        const clave = $("n-clave").value;
        if (nombre.length < 3) { avisar("Escribe su nombre completo.", true); $("n-nombre").focus(); return; }
        if (usuario && !/^[a-z0-9._-]{3,40}$/.test(usuario)) { avisar("El usuario lleva solo letras sin tilde, números, punto o guion, de 3 a 40.", true); $("n-usuario").focus(); return; }
        if (clave.length < ContrasenaAlumno.MINIMO || clave.trim() !== clave) { avisar("La contraseña tiene que tener al menos " + ContrasenaAlumno.MINIMO + " caracteres, sin espacios en las puntas.", true); $("n-clave").focus(); return; }
        if (!$("n-acepta").checked) { avisar("Confirma que la persona sabe de su cuenta y conoce la política de privacidad.", true); $("n-acepta").focus(); return; }
        const b = $("n-crear");
        b.disabled = true;
        b.textContent = "Creando…";
        try {
            const r = await llamar({ accion: "crear", nombre, usuario: usuario || undefined, contrasena: clave, herramientas: [], seminario: actual.id, hasta: $("n-hasta").value || null });
            const texto = "Hola " + nombre.split(" ")[0] + ", ya tienes tu cuenta para el seminario «" + actual.titulo + "» de Ajedrez Integral.\n"
                + "Entra en " + ENTRAR + "\nUsuario: " + r.usuario + "\nContraseña: " + clave
                + "\nEl seminario: https://ajedrez-integral.com/seminario.html#" + actual.id;
            $("n-recien").hidden = false;
            $("n-recien-texto").textContent = texto;
            $("n-recien-whatsapp").href = "https://wa.me/?text=" + encodeURIComponent(texto);
            $("n-recien-copiar").onclick = async () => {
                try { await navigator.clipboard.writeText(texto); avisar("Copiado."); }
                catch (e) { avisar("No se pudo copiar: selecciónalo y cópialo a mano.", true); }
            };
            $("n-form").reset();
            $("n-recien-titulo").focus();
            await cargarGente();
        } catch (e) { avisar("No se pudo crear la cuenta: " + e.message, true); }
        b.disabled = false;
        b.textContent = "Crear la cuenta y darle acceso";
    }

    /* ------------------------------------------------ arranque */
    async function iniciar() {
        try {
            const { data: { session } } = await sb.auth.getSession();
            if (!session) { location.replace("login.html?next=seminarios-admin.html"); return; }
            const perfil = await sb.from("profiles").select("is_admin").eq("id", session.user.id).maybeSingle();
            $("loading").hidden = true;
            if (!(perfil.data && perfil.data.is_admin)) { $("no-admin").hidden = false; return; }
            $("app").hidden = false;
            $("nuevo").addEventListener("click", () => { actual = null; clases = []; formularioSeminario({ estado: "borrador", zona_horaria: "America/Costa_Rica" }); cargarLista(); });
            $("agregar-clase").addEventListener("click", agregarClase);
            $("b-form").addEventListener("submit", buscar);
            $("n-form").addEventListener("submit", crearCuenta);
            $("n-proponer").addEventListener("click", () => { $("n-clave").value = ContrasenaAlumno.claveFacil(); $("n-clave").focus(); });
            $("n-nombre").addEventListener("input", () => {
                const base = $("n-usuario").value.trim() || UsuarioAlumno.base($("n-nombre").value);
                $("n-usuario-vista").textContent = base ? "Entrará con el usuario «" + base + "» (si ya lo tiene otra cuenta, se le agrega un número)." : "";
            });
            await cargarLista();
            const id = location.hash.replace(/^#/, "");
            if (/^[0-9a-f-]{36}$/i.test(id)) await abrir(id);
        } catch (e) {
            $("loading").hidden = true;
            $("error").hidden = false;
            $("error-texto").textContent = "No se pudieron cargar los seminarios: " + errorDe(e);
        }
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
    else iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
