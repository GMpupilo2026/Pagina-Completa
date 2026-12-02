/* El tiempo mínimo por semana: cuántos minutos le pidió el profesor a cada
   alumno, y cuánto lleva.

   Lo usan dos pantallas, y por eso vive acá y no en cada una:
   - tareas.html: el profesor (o quien administra) pone o quita la meta a sus
     alumnos y ve quién va al día esta semana y quién cumplió la anterior; el
     alumno ve su tarjeta arriba de sus tareas;
   - clases.html: la misma tarjeta en el panel del alumno.

   Ninguna cuenta se hace acá. Cuánto lleva lo calcula la base,
   public.metas_semanales_con_avance(), con la misma regla que la meta
   «minutos» de las Tareas y los Informes: el tiempo de platform_activity_log
   (ejercicios, entrenamiento y estudio) unido con minutos_por_tramos() y el
   mínimo por ejercicio de CENFO. La semana va de lunes a domingo en hora de
   Costa Rica. Quién ve a quién lo decide la RLS; quién puede ponerle la meta a
   quién, public.fijar_meta_semanal(). Ver «El tiempo mínimo por semana» en
   docs/decisiones/seguimiento-del-alumno.md. */
window.MetaSemanal = (function () {
    const ZONA = "America/Costa_Rica";
    const MIN = 5, MAX = 3000;
    const DIAS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

    function esc(t) {
        const d = document.createElement("div");
        d.textContent = t == null ? "" : String(t);
        return d.innerHTML.replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    }

    /* «45 min», «1 h», «2 h 15 min». */
    function minutos(n) {
        n = Math.max(0, Math.round(Number(n) || 0));
        if (n < 60) return n + " min";
        const h = Math.floor(n / 60), m = n % 60;
        return h + " h" + (m ? " " + m + " min" : "");
    }

    /* Cuántos días le quedan a la semana contando hoy, en hora de Costa Rica:
       el lunes 7, el domingo 1. */
    function diasQueQuedan(ahora) {
        const d = new Intl.DateTimeFormat("en-US", { timeZone: ZONA, weekday: "short" }).format(ahora || new Date());
        const i = DIAS.indexOf(d);
        return i < 0 ? 1 : 7 - i;
    }

    /* Las metas de UN alumno, juntas. Si dos profesores le pusieron una, manda
       la más alta: cumplir esa cumple las dos, y decirle dos números distintos
       del mismo tiempo lo confunde. */
    function resumen(filas, alumnoId) {
        const suyas = (filas || []).filter((f) => !alumnoId || f.alumno_id === alumnoId);
        if (!suyas.length) return null;
        const f = suyas.reduce((a, b) => (b.minutos_meta > a.minutos_meta ? b : a));
        const meta = Number(f.minutos_meta) || 0;
        const hechos = Number(f.minutos_semana) || 0;
        const pasada = Number(f.minutos_semana_pasada) || 0;
        return {
            meta, hechos, pasada,
            faltan: Math.max(0, meta - hechos),
            cumplida: hechos >= meta,
            cumplioPasada: pasada >= meta,
            profesor: f.profesor_nombre || "",
            profesores: Array.from(new Set(suyas.map((s) => s.profesor_nombre).filter(Boolean))),
            semanaDesde: f.semana_desde,
        };
    }

    /* Lo que se le dice al alumno, con todas las letras. */
    function frase(r, ahora) {
        if (!r) return "";
        if (r.cumplida) return "¡Cumpliste tu meta de la semana! Llevas " + minutos(r.hechos) + " de " + minutos(r.meta) + ".";
        const dias = diasQueQuedan(ahora);
        const base = "Llevas " + minutos(r.hechos) + " de " + minutos(r.meta) + " esta semana. Te faltan " + minutos(r.faltan);
        if (dias <= 1) return base + " y hoy es el último día de la semana.";
        return base + " y quedan " + dias + " días: unos " + minutos(Math.ceil(r.faltan / dias)) + " por día.";
    }

    function barra(hechos, meta, etiqueta) {
        const pct = Math.min(100, Math.round((100 * hechos) / (meta || 1)));
        const lista = hechos >= meta;
        return `<div class="h-2 bg-brand-200 dark:bg-brand-700 rounded-full overflow-hidden" role="progressbar"
                     aria-label="${esc(etiqueta)}" aria-valuemin="0" aria-valuemax="${meta}" aria-valuenow="${Math.min(hechos, meta)}"
                     aria-valuetext="${esc(minutos(hechos) + " de " + minutos(meta))}">
                    <i class="block h-full ${lista ? "bg-green-500" : "bg-accent-500"}" style="width:${pct}%"></i>
                </div>`;
    }

    /* La tarjeta del alumno. `enlace`: a dónde va «Ir a entrenar» (en el
       panel no hace falta: el entrenamiento está justo abajo). */
    function tarjeta(r, opciones) {
        const o = opciones || {};
        const div = document.createElement("section");
        div.className = "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-5" + (r.cumplida ? " border-l-4 border-green-500" : " border-l-4 border-accent-500");
        div.setAttribute("aria-labelledby", "meta-semanal-titulo");
        div.dataset.metaSemanal = r.cumplida ? "cumplida" : "pendiente";
        const quien = r.profesores.length > 1 ? "tus profes" : (r.profesor || "tu profe");
        div.innerHTML = `
            <div class="flex items-start gap-3">
                <span class="text-3xl" aria-hidden="true">⏱️</span>
                <div class="flex-1 min-w-0">
                    <h2 id="meta-semanal-titulo" class="font-serif text-lg font-bold text-brand-800 dark:text-white">Tu tiempo de trabajo esta semana</h2>
                    <p class="meta-frase text-sm ${r.cumplida ? "text-green-700 dark:text-green-400 font-semibold" : "text-brand-700 dark:text-brand-100"} mt-1">${esc(frase(r))}</p>
                    <div class="mt-3">${barra(r.hechos, r.meta, "Tu tiempo de trabajo esta semana")}</div>
                    <p class="text-xs text-brand-500 dark:text-brand-300 mt-2">Meta de ${esc(quien)}: ${esc(minutos(r.meta))} por semana, de lunes a domingo. Cuenta el tiempo que pasas resolviendo ejercicios, entrenando y estudiando en la plataforma (la clase en vivo va aparte).</p>
                    <p class="text-xs text-brand-500 dark:text-brand-300 mt-1">La semana pasada: ${esc(minutos(r.pasada))}${r.cumplioPasada ? " · la cumpliste" : " · no llegaste a la meta"}.</p>
                    ${o.enlace && !r.cumplida ? `<a href="${esc(o.enlace)}" class="inline-block mt-3 text-sm font-semibold text-accent-700 dark:text-accent-400 hover:underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400">Ir a entrenar <span aria-hidden="true">→</span></a>` : ""}
                </div>
            </div>`;
        return div;
    }

    async function traer(sb, alumnoId) {
        const { data, error } = await sb.rpc("metas_semanales_con_avance", alumnoId ? { p_alumno: alumnoId } : {});
        return { filas: data || [], error };
    }

    /* La tarjeta del alumno en `contenedor`. Sin meta, el contenedor queda
       escondido: una tarjeta que diga «no tienes meta» es ruido. */
    async function montarAlumno({ sb, alumnoId, contenedor, enlace }) {
        if (!contenedor) return null;
        const { filas, error } = await traer(sb, alumnoId);
        const r = error ? null : resumen(filas, alumnoId);
        contenedor.innerHTML = "";
        contenedor.hidden = !r;
        if (r) contenedor.appendChild(tarjeta(r, { enlace }));
        return r;
    }

    /* ---------- La parte del profesor (tareas.html) ---------- */

    /* El renglón de un alumno en la tabla del profesor. */
    function renglonProfesor(f, yo, verQuien) {
        const meta = Number(f.minutos_meta) || 0, hechos = Number(f.minutos_semana) || 0, pasada = Number(f.minutos_semana_pasada) || 0;
        const tr = document.createElement("tr");
        tr.className = "border-t border-brand-100 dark:border-brand-800 align-top";
        tr.dataset.alumno = f.alumno_id;
        const esta = hechos >= meta
            ? `<span class="font-semibold text-green-700 dark:text-green-400">✔ Cumplida</span> · ${esc(minutos(hechos))} de ${esc(minutos(meta))}`
            : `${esc(minutos(hechos))} de ${esc(minutos(meta))} · <span class="font-semibold">faltan ${esc(minutos(meta - hechos))}</span>`;
        const ant = pasada >= meta
            ? `<span class="font-semibold text-green-700 dark:text-green-400">✔ Cumplió</span> · ${esc(minutos(pasada))}`
            : `<span class="font-semibold text-red-700 dark:text-red-400">No cumplió</span> · ${esc(minutos(pasada))} de ${esc(minutos(meta))}`;
        tr.innerHTML = `
            <th scope="row" class="text-left font-medium py-2 pr-3 text-brand-800 dark:text-white">${esc(f.alumno_nombre || "Sin nombre")}</th>
            <td class="py-2 pr-3 whitespace-nowrap tabular-nums">${esc(minutos(meta))}</td>
            <td class="py-2 pr-3 min-w-[12rem]"><div class="text-sm">${esta}</div><div class="mt-1 max-w-[14rem]">${barra(hechos, meta, "Esta semana: " + (f.alumno_nombre || ""))}</div></td>
            <td class="py-2 pr-3 text-sm">${ant}</td>
            ${verQuien ? `<td class="py-2 text-sm text-brand-500 dark:text-brand-300">${f.profesor_id === yo ? "Tú" : esc(f.profesor_nombre || "")}</td>` : ""}`;
        return tr;
    }

    /* La sección del profesor: elegir alumnos, poner o quitar la meta, y la
       tabla. `alumnos`: [{id, full_name, email}] — los mismos que ya cargó
       Tareas (la RLS de profiles), así no se pide la lista dos veces. */
    function montarProfesor({ sb, yo, alumnos, esAdmin }) {
        const seccion = document.getElementById("meta-semanal-profesor");
        if (!seccion) return;
        seccion.classList.remove("hidden");
        const lista = document.getElementById("meta-lista-alumnos");
        const form = document.getElementById("form-meta-semanal");
        const campo = document.getElementById("meta-minutos");
        const quitar = document.getElementById("meta-quitar");
        const estado = document.getElementById("meta-estado");
        const tabla = document.getElementById("meta-tabla");
        const cuerpo = document.getElementById("meta-tabla-cuerpo");
        const vacia = document.getElementById("meta-vacia");
        const resumenP = document.getElementById("meta-resumen");
        const colQuien = document.getElementById("meta-col-quien");

        lista.innerHTML = "";
        (alumnos || []).forEach((a) => {
            const label = document.createElement("label");
            label.className = "flex items-center gap-2 text-sm px-2 py-1 rounded hover:bg-white dark:hover:bg-brand-900 cursor-pointer";
            label.innerHTML = `<input type="checkbox" value="${esc(a.id)}" class="rounded border-brand-300 text-accent-500 focus:ring-accent-400 meta-alumno-check"><span>${esc(a.full_name || a.email)}</span>`;
            lista.appendChild(label);
        });
        /* Sin el selector de subgrupos: js/subgrupos-marcar.js usa un id fijo
           (#subgrupo-marcar) y ya lo monta «Asignar una tarea»; un segundo
           duplicaba el id y su etiqueta. */

        const marcados = () => Array.from(lista.querySelectorAll(".meta-alumno-check:checked")).map((c) => c.value);

        async function pintar() {
            const { filas, error } = await traer(sb);
            cuerpo.innerHTML = "";
            if (error) {
                tabla.classList.add("hidden");
                vacia.classList.remove("hidden");
                vacia.textContent = "No se pudo cargar el tiempo de tus alumnos: " + error.message + ". Recarga la página.";
                resumenP.textContent = "";
                return filas;
            }
            /* Un alumno compartido puede tener la meta de un colega: se ve, y
               se dice de quién es. Quien administra ve las de todos. */
            const verQuien = filas.some((f) => f.profesor_id !== yo);
            colQuien.classList.toggle("hidden", !verQuien);
            filas.forEach((f) => cuerpo.appendChild(renglonProfesor(f, yo, verQuien)));
            tabla.classList.toggle("hidden", !filas.length);
            vacia.classList.toggle("hidden", !!filas.length);
            vacia.textContent = esAdmin
                ? "Todavía nadie le puso una meta de tiempo a ningún alumno."
                : "Todavía no le pusiste una meta de tiempo a ningún alumno. Márcalos arriba y escribe los minutos por semana.";
            const n = new Set(filas.map((f) => f.alumno_id)).size;
            const porAlumno = Array.from(new Set(filas.map((f) => f.alumno_id))).map((id) => resumen(filas, id));
            const ya = porAlumno.filter((r) => r.cumplida).length;
            const antes = porAlumno.filter((r) => r.cumplioPasada).length;
            resumenP.textContent = n
                ? `Esta semana ya cumplieron ${ya} de ${n}. La semana pasada cumplieron ${antes} de ${n}.`
                : "";
            return filas;
        }

        form.addEventListener("submit", async (ev) => {
            ev.preventDefault();
            const ids = marcados();
            const n = Math.round(Number(campo.value));
            if (!ids.length) { estado.textContent = "Marca al menos un alumno."; return; }
            if (!(n >= MIN && n <= MAX)) { estado.textContent = `La meta va de ${MIN} a ${MAX} minutos por semana.`; campo.focus(); return; }
            estado.textContent = "Guardando…";
            const { error } = await sb.rpc("fijar_meta_semanal", { p_alumnos: ids, p_minutos: n });
            if (error) { estado.textContent = ""; Avisos.avisar("No se pudo guardar la meta: " + error.message, { tipo: "error" }); return; }
            estado.textContent = `Listo: ${ids.length === 1 ? "1 alumno tiene" : ids.length + " alumnos tienen"} la meta de ${minutos(n)} por semana.`;
            lista.querySelectorAll(".meta-alumno-check:checked").forEach((c) => { c.checked = false; });
            await pintar();
        });

        quitar.addEventListener("click", async () => {
            const ids = marcados();
            if (!ids.length) { estado.textContent = "Marca a quién le quieres quitar la meta."; return; }
            const ok = await Avisos.confirmar(
                `¿Quitarle la meta de tiempo a ${ids.length === 1 ? "1 alumno" : ids.length + " alumnos"}? Dejará de verla en su panel. Su tiempo en la plataforma no se borra.`,
                { titulo: "Quitar la meta", aceptar: "Quitar la meta", peligro: true });
            if (!ok) return;
            const { data, error } = await sb.rpc("fijar_meta_semanal", { p_alumnos: ids, p_minutos: null });
            if (error) { Avisos.avisar("No se pudo quitar la meta: " + error.message, { tipo: "error" }); return; }
            estado.textContent = data ? `Listo: se quitó la meta a ${data === 1 ? "1 alumno" : data + " alumnos"}.` : "Ninguno de los marcados tenía una meta tuya.";
            lista.querySelectorAll(".meta-alumno-check:checked").forEach((c) => { c.checked = false; });
            await pintar();
        });

        return pintar();
    }

    return { minutos, diasQueQuedan, resumen, frase, tarjeta, traer, montarAlumno, montarProfesor, MIN, MAX };
})();

/*! rev bfb5bbb0d2d82f9f */
