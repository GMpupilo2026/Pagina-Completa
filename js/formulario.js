/* El código de formulario.html.

   Vivía escrito dentro de la página, en un <script> de 10 KB. Se mudó acá
   tal cual, sin tocar una línea (herramientas/mudar-script.py): así el
   navegador lo guarda en caché aparte, y es un paso hacia sacar
   'unsafe-inline' de la CSP. Es un script clásico cargado en el mismo lugar
   donde estaba el bloque: corre en el mismo orden y sus let/const de arriba
   siguen siendo globales. Ver «El código de las páginas sale del HTML» en
   docs/decisiones/sitio-e-infraestructura.md. */

/* El lado público de un formulario de inscripción: lo abre cualquiera con el
   enlace, sin cuenta.
 *
 * La página no toca las tablas. Lee con public.formulario_publico(slug) —que
 * solo devuelve los formularios abiertos, y ni quién lo creó ni cuándo— y
 * escribe con public.responder_formulario(), que valida del lado del servidor.
 * Es el mismo camino que usa nivel-de-arbitraje.html: lo que el cliente no
 * tiene permiso de hacer directo, lo hace una función que valida.
 *
 * Por eso mismo, lo que se compruebe acá es solo cortesía —decirle a la persona
 * qué le falta antes de mandar—; quien de verdad decide es la función. */
const slug = new URLSearchParams(location.search).get("f") || "";
let campos = [];
let formularioId = "";   // la carpeta de Storage donde van sus imágenes

/* Los selectores de archivos, por pregunta (los arma js/adjuntos.js). */
const selectores = {};
const esAdjunto = (c) => c.tipo === "imagen" || c.tipo === "archivo";

/* Las preguntas «¿Sabe jugar ajedrez?», por pregunta (las arma
   js/prueba-nivel-inicial.js, con su mini prueba de reglas). */
const pruebas = {};
const esPrueba = (c) => c.tipo === "nivel_ajedrez";

const escapar = (t) => String(t == null ? "" : t)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const TIPO_INPUT = { texto: "text", numero: "number", fecha: "date", correo: "email", telefono: "tel" };

function pintarCampo(c, i) {
    const caja = document.createElement("div");
    const idHtml = "campo-" + i;
    if (esPrueba(c)) {
        caja.id = idHtml;
        pruebas[c.id] = PruebaNivelInicial.montar(caja, { idBase: idHtml, etiqueta: c.etiqueta, requerido: c.requerido, ayuda: c.ayuda });
        return caja;
    }
    const marca = c.requerido ? ' <span class="text-red-600 dark:text-red-400" aria-hidden="true">*</span>' : "";
    const clasesEntrada = "w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2.5 text-sm text-brand-800 dark:text-brand-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";

    let control = "";
    if (esAdjunto(c)) {
        const soloImagen = c.tipo === "imagen";
        control = `<input type="file" id="${idHtml}" accept="${Adjuntos.aceptar(soloImagen)}" multiple aria-describedby="${idHtml}-formatos ${idHtml}-estado" class="block w-full text-sm text-brand-700 dark:text-brand-200 file:mr-3 file:bg-accent-500 file:text-brand-900 file:font-semibold file:border-0 file:rounded-lg file:px-4 file:py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded-lg">
            <p id="${idHtml}-formatos" class="text-xs text-brand-450 dark:text-brand-350 mt-1">${Adjuntos.textoFormatos(soloImagen)}</p>
            <p id="${idHtml}-estado" class="text-xs text-brand-600 dark:text-brand-300 mt-1" role="status"></p>
            <ul id="${idHtml}-lista" class="flex flex-wrap gap-3 mt-2" aria-label="Archivos elegidos"></ul>`;
    } else if (c.tipo === "parrafo") {
        control = `<textarea id="${idHtml}" rows="4" maxlength="2000" class="${clasesEntrada}"></textarea>`;
    } else if (c.tipo === "opcion") {
        control = `<select id="${idHtml}" class="${clasesEntrada}">
            <option value="">— Elige una —</option>
            ${(c.opciones || []).map((o) => `<option value="${escapar(o)}">${escapar(o)}</option>`).join("")}
        </select>`;
    } else if (c.tipo === "varias") {
        control = `<fieldset id="${idHtml}" class="space-y-1.5">
            ${(c.opciones || []).map((o, j) => `
                <label class="flex items-center gap-2 text-sm text-brand-700 dark:text-brand-200">
                    <input type="checkbox" value="${escapar(o)}" class="rounded border-brand-300 text-accent-500 focus:ring-accent-400">
                    ${escapar(o)}
                </label>`).join("")}
        </fieldset>`;
    } else if (c.tipo === "si_no") {
        // Dos botones de radio, Sí y No. Antes era UNA casilla «Sí»: sin
        // marcar contaba como «sin contestar», y en una pregunta obligatoria
        // nadie podía responder que no (ni mandar el formulario sin mentir).
        control = `<div class="flex flex-wrap gap-x-6 gap-y-1.5">
            ${[["si", "Sí"], ["no", "No"]].map(([v, t]) => `
                <label class="flex items-center gap-2 text-sm text-brand-700 dark:text-brand-200">
                    <input type="radio" name="${idHtml}" value="${v}" class="border-brand-300 text-accent-500 focus:ring-accent-400">
                    ${t}
                </label>`).join("")}
        </div>`;
    } else {
        control = `<input type="${TIPO_INPUT[c.tipo] || "text"}" id="${idHtml}" maxlength="2000" class="${clasesEntrada}">`;
    }

    // Un <fieldset> se rotula con <legend>, no con <label for>: un label
    // apuntando a un grupo no lo anuncia bien ningún lector de pantalla.
    const enGrupo = c.tipo === "varias" || c.tipo === "si_no";
    const rotulo = enGrupo
        ? `<legend class="block text-sm font-semibold text-brand-700 dark:text-brand-200 mb-1">${escapar(c.etiqueta)}${marca}</legend>`
        : `<label for="${idHtml}" class="block text-sm font-semibold text-brand-700 dark:text-brand-200 mb-1">${escapar(c.etiqueta)}${marca}</label>`;
    const ayuda = c.ayuda ? `<p class="text-xs text-brand-450 dark:text-brand-350 mb-1.5">${escapar(c.ayuda)}</p>` : "";

    if (c.tipo === "varias") {
        caja.innerHTML = control.replace('<fieldset id="' + idHtml + '" class="space-y-1.5">',
                                         '<fieldset id="' + idHtml + '" class="space-y-1.5">' + rotulo + ayuda);
    } else if (c.tipo === "si_no") {
        caja.innerHTML = `<fieldset id="${idHtml}">${rotulo}${ayuda}${control}</fieldset>`;
    } else {
        caja.innerHTML = rotulo + ayuda + control;
    }
    return caja;
}

function leerCampo(c, i) {
    const el = document.getElementById("campo-" + i);
    if (!el) return null;
    if (c.tipo === "varias") {
        return [...el.querySelectorAll("input:checked")].map((x) => x.value);
    }
    if (c.tipo === "si_no") {
        const marcado = el.querySelector("input:checked");
        return marcado ? marcado.value === "si" : null;
    }
    if (esAdjunto(c)) return selectores[c.id] && selectores[c.id].cantidad() ? ["pendiente"] : [];
    if (esPrueba(c)) return pruebas[c.id].leer();
    if (c.tipo === "numero") {
        const v = el.value.trim();
        return v === "" ? null : Number(v);
    }
    return el.value.trim();
}

function vacio(v) {
    // false NO es vacío: es un «No» contestado en una pregunta Sí o no.
    return v === null || v === undefined || v === ""
        || (Array.isArray(v) && !v.length) || (typeof v === "number" && !Number.isFinite(v));
}

document.getElementById("formulario").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("enviar");
    const msg = document.getElementById("msg");

    const respuestas = {};
    for (let i = 0; i < campos.length; i += 1) {
        const c = campos[i];
        const v = leerCampo(c, i);
        // La prueba se contesta entera: una pregunta en blanco contaría como
        // fallada, y mandaría a lo básico a quien solo se la saltó.
        const faltaPrueba = esPrueba(c) ? pruebas[c.id].falta() : "";
        if (faltaPrueba && (c.requerido || !vacio(v))) {
            msg.textContent = faltaPrueba;
            msg.className = "text-sm text-red-600 dark:text-red-400";
            pruebas[c.id].enfocar();
            return;
        }
        if (c.requerido && vacio(v)) {
            msg.textContent = "Falta llenar: " + c.etiqueta;
            msg.className = "text-sm text-red-600 dark:text-red-400";
            const el = document.getElementById("campo-" + i);
            const foco = el && el.matches("fieldset") ? el.querySelector("input") : el;
            if (foco && foco.focus) foco.focus();
            return;
        }
        if (!vacio(v) && !esAdjunto(c)) respuestas[c.id] = v;
    }
    const acepto = document.getElementById("acepto-datos");
    if (!acepto.checked) {
        msg.textContent = "Falta aceptar el uso de los datos (la casilla de la Política de privacidad).";
        msg.className = "text-sm text-red-600 dark:text-red-400";
        acepto.focus();
        return;
    }

    btn.disabled = true;
    msg.className = "text-sm text-brand-500 dark:text-brand-300";
    try {
        const carpeta = sb.storage.from("formulario-adjuntos");
        for (const c of campos) {
            if (!esAdjunto(c) || !selectores[c.id].cantidad()) continue;
            respuestas[c.id] = await selectores[c.id].subirTodo(carpeta, formularioId, (t) => { msg.textContent = t; });
        }
    } catch (err) {
        msg.textContent = err.message;
        msg.className = "text-sm text-red-600 dark:text-red-400";
        btn.disabled = false;
        return;
    }
    msg.textContent = "Enviando…";
    const { data, error } = await sb.rpc("responder_formulario", {
        p_slug: slug, p_respuestas: respuestas,
        // Qué versión de la política aceptó: la base la guarda con la hora.
        p_version_privacidad: window.LegalVersion.PRIVACIDAD,
    });
    if (error || !data || !data.ok) {
        // Lo cerraron mientras la persona lo llenaba: se le muestra el aviso
        // de cierre (con la fecha o la nota), no solo un error rojo.
        if (data && data.ok === false && await mostrarCerrado()) {
            document.getElementById("formulario").classList.add("hidden");
            window.scrollTo({ top: 0, behavior: "smooth" });
            return;
        }
        msg.textContent = (data && data.error) || (error && error.message) || "No se pudo enviar. Vuelve a intentarlo.";
        msg.className = "text-sm text-red-600 dark:text-red-400";
        btn.disabled = false;
        return;
    }
    // A quien hizo la prueba se le dice cómo le fue, sin las respuestas.
    const conPrueba = campos.filter(esPrueba).map((c) => pruebas[c.id].resultado()).find(Boolean);
    if (conPrueba) {
        const nivel = document.getElementById("listo-nivel");
        nivel.textContent = PruebaNivelInicial.mensajeParaQuienContesta(conPrueba);
        nivel.classList.remove("hidden");
    }
    document.getElementById("formulario").classList.add("hidden");
    document.getElementById("listo").classList.remove("hidden");
    window.scrollTo({ top: 0, behavior: "smooth" });
});

/* La marca de la academia del formulario: su nombre, su logo y su color, en
   una franja arriba de la tarjeta. El color solo se usa si da 4.5 contra el
   texto blanco (la base ya lo exige al guardarlo; acá se vuelve a mirar por
   si acaso). Sin academia, la tarjeta queda como siempre. */
function pintarMarca(f, prefijo = "marca") {
    if (!f.academia_nombre) return;
    const caja = document.getElementById(prefijo);
    document.getElementById(prefijo + "-nombre").textContent = f.academia_nombre;
    const url = window.MarcaAcademia ? MarcaAcademia.urlDelLogo(f.academia_logo) : "";
    const img = document.getElementById(prefijo + "-logo");
    if (url) {
        img.src = url;
        img.hidden = false;
        img.addEventListener("error", () => { img.hidden = true; });
    }
    const c = window.MarcaAcademia ? MarcaAcademia.contrasteConBlanco(f.academia_color) : null;
    if (c != null && c >= 4.5) caja.style.backgroundColor = f.academia_color;
    caja.hidden = false;
}

const fechaLarga = (iso) => new Date(iso).toLocaleDateString("es-CR",
    { day: "numeric", month: "long", year: "numeric", timeZone: "America/Costa_Rica" });

/* El formulario existe pero ya no recibe respuestas: lo cerró quien organiza
   o venció su fecha. public.formulario_cerrado() solo devuelve una fila en ese
   caso, y solo lo necesario para avisar (ni las preguntas ni quién lo hizo).
   Devuelve false si no hay nada que mostrar (el enlace no existe). */
async function mostrarCerrado() {
    const { data, error } = await sb.rpc("formulario_cerrado", { p_slug: slug });
    const c = Array.isArray(data) ? data[0] : data;
    if (error || !c || !c.titulo) return false;

    document.title = c.titulo + " (cerrado) — " + (c.academia_nombre || "Ajedrez Integral");
    pintarMarca(c, "cerrado-marca");
    document.getElementById("cerrado-titulo").textContent = c.titulo;
    if (c.grupo) {
        const g = document.getElementById("cerrado-equipo");
        g.textContent = c.grupo;
        g.classList.remove("hidden");
    }
    document.getElementById("cerrado-motivo").textContent = c.motivo === "fecha" && c.cierra_el
        ? "El plazo para inscribirse venció el " + fechaLarga(c.cierra_el) + "."
        : "Quien organiza cerró el formulario: ya no se reciben más inscripciones.";
    if (c.mensaje_cierre) {
        const m = document.getElementById("cerrado-mensaje");
        m.textContent = c.mensaje_cierre;
        m.classList.remove("hidden");
    }
    document.getElementById("loading").classList.add("hidden");
    document.getElementById("cerrado").classList.remove("hidden");
    return true;
}

async function init() {
    const noEsta = () => {
        document.getElementById("loading").classList.add("hidden");
        document.getElementById("no-esta").classList.remove("hidden");
    };
    if (!slug) { noEsta(); return; }

    const { data, error } = await sb.rpc("formulario_publico", { p_slug: slug });
    const f = Array.isArray(data) ? data[0] : data;
    if (error) { noEsta(); return; }
    if (!f) {
        // ¿Existe pero está cerrado? Entonces se dice así, con su fecha: es lo
        // que la persona necesita saber, no «el enlace no es el correcto».
        if (!(await mostrarCerrado())) noEsta();
        return;
    }

    formularioId = f.id || "";
    document.title = f.titulo + " — " + (f.academia_nombre || "Ajedrez Integral");
    pintarMarca(f);
    document.getElementById("titulo").textContent = f.titulo;
    if (f.grupo) {
        const g = document.getElementById("equipo");
        g.textContent = f.grupo;
        g.classList.remove("hidden");
    }
    if (f.descripcion) {
        const d = document.getElementById("descripcion");
        d.textContent = f.descripcion;
        d.classList.remove("hidden");
    }
    if (f.cierra_el) {
        const c = document.getElementById("cierre");
        c.textContent = "Se puede llenar hasta el " + fechaLarga(f.cierra_el) + ".";
        c.classList.remove("hidden");
    }

    campos = (f.campos || []).filter((c) => c && c.id && c.etiqueta);
    const caja = document.getElementById("campos");
    campos.forEach((c, i) => caja.appendChild(pintarCampo(c, i)));
    campos.forEach((c, i) => {
        if (!esAdjunto(c)) return;
        const id = "campo-" + i;
        selectores[c.id] = Adjuntos.montarSelector(document.getElementById(id),
            document.getElementById(id + "-lista"), document.getElementById(id + "-estado"), {
                soloImagen: c.tipo === "imagen",
                alError: (t) => {
                    const msg = document.getElementById("msg");
                    msg.textContent = "En «" + c.etiqueta + "»: " + t;
                    msg.className = "text-sm text-red-600 dark:text-red-400";
                },
            });
    });

    document.getElementById("loading").classList.add("hidden");
    document.getElementById("formulario").classList.remove("hidden");
}
init();
    
/*! rev bfb5bbb0d2d82f9f */
