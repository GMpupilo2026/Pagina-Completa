/* El código de formularios.html.

   Vivía escrito dentro de la página, en un <script> de 57 KB. Se mudó acá
   tal cual, sin tocar una línea (herramientas/mudar-script.py): así el
   navegador lo guarda en caché aparte, y es un paso hacia sacar
   'unsafe-inline' de la CSP. Es un script clásico cargado en el mismo lugar
   donde estaba el bloque: corre en el mismo orden y sus let/const de arriba
   siguen siendo globales. Ver «El código de las páginas sale del HTML» en
   docs/decisiones/sitio-e-infraestructura.md. */

/* Formularios de inscripción a torneos.
 *
 * Los arma quien coordina (profiles.es_coordinador, o quien administra) y se
 * comparten por enlace: quien contesta no necesita cuenta. El enlace da acceso
 * al formulario, NUNCA a las respuestas — esas las lee solo quien lo creó, y
 * eso lo hace cumplir la RLS de formulario_respuestas, no esta página.
 *
 * Esto es lo que inscripcion.html hace hoy escrito a mano para un solo torneo.
 * La diferencia es que acá el formulario es datos (el campo `campos` de la
 * tabla), así que armar el siguiente no es copiar 400 líneas de HTML.
 */
let session = null, perfil = null;
let misFormularios = [];
let campos = [];          // lo que se está editando
let editando = null;      // el formulario abierto en el editor, o null si es nuevo
let respuestasActuales = { formulario: null, filas: [] };
let coordinadores = [];   // con quién se puede compartir: el resto del equipo de coordinación
let compartidoCon = [];   // ids de coordinadores con los que YA se comparte el formulario abierto

// Es dueño (o administra) quien puede editar/borrar/compartir un formulario;
// la RLS ya lo impide para el de un colega, pero sin esto los botones
// "funcionarían" sin cambiar nada, que es peor que no mostrarlos.
function esDueno(f) {
    return !!f && (f.creado_por === perfil.id || perfil.is_admin);
}

const TIPOS = [
    { id: "texto",    etiqueta: "Texto corto" },
    { id: "parrafo",  etiqueta: "Texto largo" },
    { id: "numero",   etiqueta: "Número" },
    { id: "fecha",    etiqueta: "Fecha" },
    { id: "correo",   etiqueta: "Correo" },
    { id: "telefono", etiqueta: "Teléfono" },
    { id: "opcion",   etiqueta: "Una opción" },
    { id: "varias",   etiqueta: "Varias opciones" },
    { id: "si_no",    etiqueta: "Sí o no" },
    { id: "imagen",   etiqueta: "Imagen (foto)" },
    { id: "archivo",  etiqueta: "Archivo (PDF, Word, Excel o foto)" },
    // Pregunta qué sabe de ajedrez y, si dice que sabe mover, le hace una
    // prueba corta de reglas (js/prueba-nivel-inicial.js).
    { id: "nivel_ajedrez", etiqueta: "¿Sabe jugar ajedrez? (con prueba)" },
];
const TIPO_VALIDO = new Set(TIPOS.map((t) => t.id));

/* QUÉ ES CADA PREGUNTA, para poder crear la cuenta desde la respuesta.
   Una etiqueta es texto libre ("Nombre y 2 apellidos", "correo encargado"), así
   que para saber a quién invitar hace falta marcar cuál es cuál. Se declara al
   armar el formulario y queda guardado en el campo, junto al id. */
const PAPELES = [
    { id: "",                 etiqueta: "— Un dato más —" },
    { id: "alumno_nombre",    etiqueta: "Nombre del alumno" },
    { id: "alumno_correo",    etiqueta: "Correo del alumno" },
    { id: "encargado_nombre", etiqueta: "Nombre del encargado" },
    { id: "encargado_correo", etiqueta: "Correo del encargado" },
];
const PAPEL_VALIDO = new Set(PAPELES.map((p) => p.id).filter(Boolean));

const sinTildes = (t) => String(t || "").toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/* Los formularios que ya existen no traen `papel` —se armaron antes de que
   existiera—, así que se deduce de la etiqueta. Es una propuesta, no una
   certeza: por eso el alta SIEMPRE enseña qué dedujo antes de mandar nada.
   Mandarle la invitación al correo de la mamá en vez de al del alumno no da
   ningún error; simplemente entra la persona que no era. */
function papelesDe(campos) {
    const mapa = {};
    const poner = (papel, campo) => { if (papel && !mapa[papel]) mapa[papel] = campo.id; };

    // Lo declarado manda, y se aplica entero antes de adivinar nada.
    (campos || []).forEach((c) => { if (PAPEL_VALIDO.has(c.papel)) poner(c.papel, c); });

    (campos || []).forEach((c) => {
        if (PAPEL_VALIDO.has(c.papel)) return;
        const t = sinTildes(c.etiqueta);
        const esCorreo = c.tipo === "correo" || /correo|email|e-mail/.test(t);
        const esNombre = /nombre|apellido/.test(t);
        // "encargad", no "encargado": cubre encargada y encargados.
        const deLaCasa = /encargad|madre|padre|tutor|acudiente|responsable|familia|mama|papa/.test(t);
        if (deLaCasa) poner(esCorreo ? "encargado_correo" : esNombre ? "encargado_nombre" : "", c);
        else if (esCorreo) poner("alumno_correo", c);
        else if (esNombre) poner("alumno_nombre", c);
    });
    return mapa;
}

/* Las preguntas de una inscripción a torneo de verdad, sacadas de las que ya
   pide inscripcion.html. Es un punto de partida: se borran y se cambian. */
const PLANTILLA = [
    { etiqueta: "Nombre completo", tipo: "texto", requerido: true, papel: "alumno_nombre" },
    { etiqueta: "Correo del alumno", tipo: "correo", requerido: true, papel: "alumno_correo", ayuda: "Ahí le llega la invitación para entrar a la Academia." },
    { etiqueta: "Fecha de nacimiento", tipo: "fecha", requerido: true },
    { etiqueta: "Género", tipo: "opcion", requerido: true, opciones: ["Femenino", "Masculino", "Prefiero no decirlo"] },
    { etiqueta: "Centro educativo", tipo: "texto", requerido: true },
    { etiqueta: "Grado o nivel", tipo: "texto", requerido: true },
    { etiqueta: "Provincia", tipo: "texto", requerido: true },
    { etiqueta: "Cantón", tipo: "texto", requerido: false },
    { etiqueta: "Nombre de la persona encargada", tipo: "texto", requerido: true, papel: "encargado_nombre" },
    { etiqueta: "Correo de la persona encargada", tipo: "correo", requerido: true, papel: "encargado_correo", ayuda: "Ahí se manda la confirmación y, si entra a la Academia, el informe." },
    { etiqueta: "Teléfono de contacto", tipo: "telefono", requerido: true },
    { etiqueta: "Modalidad", tipo: "opcion", requerido: true, opciones: ["Presencial", "En línea"] },
    { etiqueta: "Autorizo el uso de estos datos para organizar el torneo", tipo: "si_no", requerido: true },
];

/* Para un curso que todavía no sabe si arranca desde cero: los datos de
   contacto y la pregunta «¿Sabes jugar ajedrez?» con su prueba. */
const PLANTILLA_CURSO = [
    { etiqueta: "Nombre completo", tipo: "texto", requerido: true, papel: "alumno_nombre" },
    { etiqueta: "Correo del alumno", tipo: "correo", requerido: false, papel: "alumno_correo", ayuda: "Ahí le llega la invitación para entrar a la Academia." },
    { etiqueta: "Fecha de nacimiento", tipo: "fecha", requerido: true },
    { etiqueta: "Nombre de la persona encargada", tipo: "texto", requerido: false, papel: "encargado_nombre", ayuda: "Solo si el alumno es menor de edad." },
    { etiqueta: "Correo de la persona encargada", tipo: "correo", requerido: false, papel: "encargado_correo" },
    { etiqueta: "Teléfono de contacto", tipo: "telefono", requerido: true },
    { etiqueta: "¿Sabes jugar ajedrez?", tipo: "nivel_ajedrez", requerido: true },
];

const escapar = (t) => String(t == null ? "" : t)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* El id de cada campo es lo que queda guardado en cada respuesta, así que NO
   puede cambiar cuando se le corrige una tilde a la etiqueta: se calcula una
   sola vez, al crear la pregunta, y después se queda quieto. */
function idDesde(texto, usados) {
    let base = String(texto || "campo").toLowerCase()
        .normalize("NFD").replace(/[̀-ͯ]/g, "")
        .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "campo";
    let id = base, n = 2;
    while (usados.has(id)) { id = base + "_" + n; n += 1; }
    usados.add(id);
    return id;
}

function slugDesde(titulo) {
    const base = String(titulo || "").toLowerCase()
        .normalize("NFD").replace(/[̀-ͯ]/g, "")
        .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 44) || "formulario";
    // Cuatro caracteres al azar: dos formularios con el mismo título no chocan,
    // y de paso la dirección no se adivina escribiendo el nombre del torneo.
    return base + "-" + Math.random().toString(36).slice(2, 6);
}

// ------------------------------------------------------------------ editor
function pintarCampos() {
    const caja = document.getElementById("campos");
    caja.innerHTML = "";
    document.getElementById("campos-vacio").classList.toggle("hidden", campos.length > 0);

    campos.forEach((c, i) => {
        const fila = document.createElement("div");
        fila.className = "border border-brand-100 dark:border-brand-800 rounded-xl p-4 bg-brand-50 dark:bg-brand-950";

        const arriba = document.createElement("div");
        arriba.className = "flex flex-wrap items-center gap-2 mb-2";

        const etiqueta = document.createElement("input");
        etiqueta.type = "text";
        etiqueta.value = c.etiqueta || "";
        etiqueta.maxLength = 200;
        etiqueta.placeholder = "La pregunta";
        etiqueta.setAttribute("aria-label", "Pregunta " + (i + 1));
        etiqueta.className = "flex-1 min-w-[12rem] bg-white dark:bg-brand-900 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
        etiqueta.addEventListener("input", () => { c.etiqueta = etiqueta.value; });

        const tipo = document.createElement("select");
        tipo.setAttribute("aria-label", "Tipo de la pregunta " + (i + 1));
        tipo.className = "bg-white dark:bg-brand-900 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
        tipo.innerHTML = TIPOS.map((t) => `<option value="${t.id}"${c.tipo === t.id ? " selected" : ""}>${t.etiqueta}</option>`).join("");
        tipo.addEventListener("change", () => { c.tipo = tipo.value; pintarCampos(); });

        const req = document.createElement("label");
        req.className = "flex items-center gap-1.5 text-xs text-brand-600 dark:text-brand-300";
        const reqInput = document.createElement("input");
        reqInput.type = "checkbox"; reqInput.checked = !!c.requerido;
        reqInput.className = "rounded border-brand-300 text-accent-500 focus:ring-accent-400";
        reqInput.addEventListener("change", () => { c.requerido = reqInput.checked; });
        req.append(reqInput, document.createTextNode("Obligatoria"));

        const subir = document.createElement("button");
        subir.type = "button"; subir.textContent = "↑"; subir.title = "Subir";
        subir.setAttribute("aria-label", "Subir la pregunta " + (i + 1));
        subir.className = "px-2 py-1 text-brand-600 dark:text-brand-300 hover:text-accent-600 disabled:opacity-30 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
        subir.disabled = i === 0;
        subir.addEventListener("click", () => { campos.splice(i - 1, 0, campos.splice(i, 1)[0]); pintarCampos(); });

        const bajar = document.createElement("button");
        bajar.type = "button"; bajar.textContent = "↓"; bajar.title = "Bajar";
        bajar.setAttribute("aria-label", "Bajar la pregunta " + (i + 1));
        bajar.className = subir.className;
        bajar.disabled = i === campos.length - 1;
        bajar.addEventListener("click", () => { campos.splice(i + 1, 0, campos.splice(i, 1)[0]); pintarCampos(); });

        const quitar = document.createElement("button");
        quitar.type = "button"; quitar.textContent = "✕";
        quitar.setAttribute("aria-label", "Quitar la pregunta " + (i + 1));
        quitar.className = "px-2 py-1 text-brand-500 dark:text-brand-300 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
        quitar.addEventListener("click", () => { campos.splice(i, 1); pintarCampos(); });

        arriba.append(etiqueta, tipo, req, subir, bajar, quitar);
        fila.appendChild(arriba);

        /* Qué es esta pregunta. Sirve para una sola cosa, pero importante: dar
           de alta la cuenta desde la respuesta sin tener que adivinar cuál de
           las preguntas era el correo del alumno y cuál el de la casa. */
        const papel = document.createElement("select");
        papel.setAttribute("aria-label", "Qué dato es la pregunta " + (i + 1));
        papel.className = "mb-2 bg-white dark:bg-brand-900 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-1.5 text-xs text-brand-600 dark:text-brand-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
        papel.innerHTML = PAPELES.map((x) => `<option value="${x.id}"${(c.papel || "") === x.id ? " selected" : ""}>${x.etiqueta}</option>`).join("");
        papel.addEventListener("change", () => { c.papel = papel.value; });
        fila.appendChild(papel);

        const ayuda = document.createElement("input");
        ayuda.type = "text"; ayuda.value = c.ayuda || ""; ayuda.maxLength = 300;
        ayuda.placeholder = "Aclaración debajo de la pregunta (opcional)";
        ayuda.setAttribute("aria-label", "Aclaración de la pregunta " + (i + 1));
        ayuda.className = "w-full bg-white dark:bg-brand-900 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
        ayuda.addEventListener("input", () => { c.ayuda = ayuda.value; });
        fila.appendChild(ayuda);

        if (c.tipo === "nivel_ajedrez") {
            const nota = document.createElement("p");
            nota.className = "mt-2 text-xs text-brand-600 dark:text-brand-300";
            nota.textContent = "Se le pregunta qué sabe de ajedrez. Si dice que sabe mover las piezas, contesta "
                + PruebaNivelInicial.PREGUNTAS.length + " preguntas cortas de reglas con su tablero. "
                + "En las respuestas sale qué se recomienda: empezar desde lo básico, repasar las reglas o empezar con base.";
            fila.appendChild(nota);
        }

        if (c.tipo === "opcion" || c.tipo === "varias") {
            const ops = document.createElement("input");
            ops.type = "text";
            ops.value = (c.opciones || []).join(", ");
            ops.placeholder = "Las opciones, separadas por coma";
            ops.setAttribute("aria-label", "Opciones de la pregunta " + (i + 1));
            ops.className = "w-full mt-2 bg-white dark:bg-brand-900 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            ops.addEventListener("input", () => {
                c.opciones = ops.value.split(",").map((x) => x.trim()).filter(Boolean);
            });
            fila.appendChild(ops);
        }

        caja.appendChild(fila);
    });
}

function agregarCampo(base) {
    const usados = new Set(campos.map((c) => c.id));
    const c = Object.assign({ etiqueta: "", tipo: "texto", requerido: false, ayuda: "", opciones: [], papel: "" }, base || {});
    c.id = idDesde(c.etiqueta || "pregunta", usados);
    campos.push(c);
}

let academiasMarca = [];

/* El selector de marca. Uno nuevo arranca con la academia de quien lo arma si
   es de una sola; si el formulario ya trae una que no está en la lista (la
   puso administración), se agrega para no borrársela sin querer. */
function llenarAcademias(form) {
    const caja = document.getElementById("c-academia");
    const sel = document.getElementById("f-academia");
    caja.hidden = !academiasMarca.length;
    if (!academiasMarca.length) return;
    const lista = academiasMarca.slice();
    if (form && form.academia_id && !lista.some((a) => a.id === form.academia_id)) {
        lista.push({ id: form.academia_id, nombre: "La academia que ya tenía" });
    }
    sel.replaceChildren();
    const nada = document.createElement("option");
    nada.value = ""; nada.textContent = "— Ajedrez Integral —";
    sel.appendChild(nada);
    lista.forEach((a) => {
        const o = document.createElement("option");
        o.value = a.id; o.textContent = a.nombre;
        sel.appendChild(o);
    });
    sel.value = form ? (form.academia_id || "") : (academiasMarca.length === 1 ? academiasMarca[0].id : "");
}

async function abrirEditor(form) {
    editando = form || null;
    campos = form ? JSON.parse(JSON.stringify(form.campos || [])) : [];
    document.getElementById("f-titulo").value = form ? form.titulo : "";
    document.getElementById("f-descripcion").value = form ? (form.descripcion || "") : "";
    document.getElementById("f-abierto").checked = form ? !!form.abierto : true;
    document.getElementById("f-mensaje-cierre").value = form ? (form.mensaje_cierre || "") : "";
    // El día de cierre en hora de Costa Rica: el final del 20 en Costa Rica es
    // el 21 a las 05:59 UTC, y leer los primeros diez caracteres daba «21» (y
    // al volver a guardar, el cierre se corría un día más).
    document.getElementById("f-cierra").value = form && form.cierra_el ? HoraCR.dia(form.cierra_el) : "";
    document.getElementById("f-grupo").value = form ? (form.grupo || "") : "";
    llenarAcademias(form);
    document.getElementById("guardar-msg").textContent = "";
    pintarCampos();
    mostrar("vista-editor");
    await abrirCompartir(form);
}

// ------------------------------------------------------------------ compartir
// Solo aparece en un formulario YA guardado (uno nuevo todavía no tiene id con
// qué compartir) y solo si es de quien mira: el material de un colega no es
// tuyo para repartirlo.
async function abrirCompartir(form) {
    const bloque = document.getElementById("bloque-compartir");
    compartidoCon = [];
    if (!form || !esDueno(form)) {
        bloque.classList.add("hidden");
        return;
    }
    bloque.classList.remove("hidden");
    document.getElementById("c-msg").textContent = "Cargando…";
    try {
        const { data, error } = await sb.from("formulario_compartidos")
            .select("coordinador_id").eq("formulario_id", form.id);
        if (error) throw error;
        compartidoCon = (data || []).map((r) => r.coordinador_id);
        document.getElementById("c-msg").textContent = "";
    } catch (err) {
        document.getElementById("c-msg").textContent = "No se pudo cargar con quién lo compartes: " + (err.message || err);
    }
    pintarCompartir();
}

function pintarCompartir() {
    const etiquetas = document.getElementById("c-etiquetas");
    etiquetas.innerHTML = "";
    document.getElementById("c-nadie").classList.toggle("hidden", compartidoCon.length > 0);
    compartidoCon.forEach((id) => {
        const quien = coordinadores.find((c) => c.id === id);
        const li = document.createElement("li");
        li.className = "inline-flex items-center gap-1.5 bg-brand-100 dark:bg-brand-800 text-brand-700 dark:text-brand-200 text-xs font-semibold pl-3 pr-1.5 py-1 rounded-full";
        const nombre = document.createElement("span");
        nombre.textContent = quien ? quien.nombre : "(ya no disponible)";
        li.appendChild(nombre);
        const x = document.createElement("button");
        x.type = "button";
        x.className = "w-4 h-4 flex items-center justify-center rounded-full hover:bg-brand-200 dark:hover:bg-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
        x.textContent = "✕";
        x.setAttribute("aria-label", "Dejar de compartir con " + (quien ? quien.nombre : "este coordinador"));
        x.addEventListener("click", () => dejarDeCompartir(id));
        li.appendChild(x);
        etiquetas.appendChild(li);
    });

    // El selector solo ofrece a quien todavía no lo tiene.
    const libres = coordinadores.filter((c) => !compartidoCon.includes(c.id));
    const select = document.getElementById("c-agregar");
    select.innerHTML = libres.map((c) => `<option value="${escapar(c.id)}">${escapar(c.nombre)}</option>`).join("");
    const sinNadie = libres.length === 0;
    select.disabled = sinNadie;
    document.getElementById("c-sumar").disabled = sinNadie;
    if (sinNadie && coordinadores.length === 0) {
        document.getElementById("c-msg").textContent = "No hay más coordinadores en la plataforma con quién compartirlo.";
    } else if (sinNadie) {
        document.getElementById("c-msg").textContent = "Ya lo compartes con todo el equipo de coordinación.";
    }
}

document.getElementById("c-sumar").addEventListener("click", async () => {
    const id = document.getElementById("c-agregar").value;
    if (!id || !editando) return;
    const btn = document.getElementById("c-sumar");
    const msg = document.getElementById("c-msg");
    btn.disabled = true;
    msg.textContent = "Compartiendo…";
    try {
        const { error } = await sb.from("formulario_compartidos")
            .insert({ formulario_id: editando.id, coordinador_id: id });
        if (error) throw error;
        compartidoCon = compartidoCon.concat([id]);
        pintarCompartir();
        msg.textContent = "Compartido.";
    } catch (err) {
        msg.textContent = "No se pudo compartir: " + (err.message || err);
    } finally {
        btn.disabled = false;
    }
});

async function dejarDeCompartir(id) {
    if (!editando) return;
    const msg = document.getElementById("c-msg");
    try {
        const { error } = await sb.from("formulario_compartidos")
            .delete().eq("formulario_id", editando.id).eq("coordinador_id", id);
        if (error) throw error;
        compartidoCon = compartidoCon.filter((x) => x !== id);
        pintarCompartir();
        msg.textContent = "Ya no lo ve.";
    } catch (err) {
        msg.textContent = "No se pudo quitar: " + (err.message || err);
    }
}

function mostrar(cual) {
    ["vista-lista", "vista-editor", "vista-respuestas"].forEach((v) => {
        document.getElementById(v).classList.toggle("hidden", v !== cual);
    });
    document.getElementById("nuevo-btn").classList.toggle("hidden", cual !== "vista-lista");
    document.getElementById("alumno-nuevo-btn").classList.toggle("hidden", cual !== "vista-lista");
}

async function guardar() {
    const btn = document.getElementById("guardar-btn");
    const msg = document.getElementById("guardar-msg");
    const titulo = document.getElementById("f-titulo").value.trim();
    if (!titulo) { msg.textContent = "Ponle un título."; msg.className = "text-sm text-red-600 dark:text-red-400"; return; }

    const limpios = campos
        .filter((c) => (c.etiqueta || "").trim())
        .map((c) => ({
            id: c.id, etiqueta: c.etiqueta.trim(), tipo: TIPO_VALIDO.has(c.tipo) ? c.tipo : "texto",
            requerido: !!c.requerido, ayuda: (c.ayuda || "").trim(),
            opciones: (c.tipo === "opcion" || c.tipo === "varias") ? (c.opciones || []) : [],
            papel: PAPEL_VALIDO.has(c.papel) ? c.papel : "",
        }));
    if (!limpios.length) { msg.textContent = "Agrégale al menos una pregunta."; msg.className = "text-sm text-red-600 dark:text-red-400"; return; }
    const sinOpciones = limpios.find((c) => (c.tipo === "opcion" || c.tipo === "varias") && !c.opciones.length);
    if (sinOpciones) {
        msg.textContent = `"${sinOpciones.etiqueta}" es de opciones pero no tiene ninguna.`;
        msg.className = "text-sm text-red-600 dark:text-red-400";
        return;
    }

    const cierra = document.getElementById("f-cierra").value;
    const fila = {
        titulo,
        descripcion: document.getElementById("f-descripcion").value.trim() || null,
        grupo: document.getElementById("f-grupo").value || null,
        campos: limpios,
        abierto: document.getElementById("f-abierto").checked,
        mensaje_cierre: document.getElementById("f-mensaje-cierre").value.trim().slice(0, 600) || null,
        // La fecha se guarda como el final de ese día EN COSTA RICA, sea cual
        // sea la zona de la computadora: "cierra el 20" es que el 20 todavía se
        // puede contestar.
        cierra_el: cierra ? new Date(HoraCR.desdeCampo(cierra + "T23:59").getTime() + 59000).toISOString() : null,
        updated_at: new Date().toISOString(),
    };
    // Sin academias a la vista no se toca: un formulario que armó
    // administración con marca no la pierde porque lo guarde otra persona.
    if (academiasMarca.length) fila.academia_id = document.getElementById("f-academia").value || null;

    btn.disabled = true;
    msg.textContent = "Guardando…";
    msg.className = "text-sm text-brand-500 dark:text-brand-300";
    try {
        if (editando) {
            const { error } = await sb.from("formularios").update(fila).eq("id", editando.id);
            if (error) throw error;
        } else {
            fila.slug = slugDesde(titulo);
            fila.creado_por = perfil.id;
            const { error } = await sb.from("formularios").insert(fila);
            if (error) throw error;
        }
        await cargarFormularios();
        mostrar("vista-lista");
    } catch (err) {
        msg.textContent = "No se pudo guardar: " + (err.message || err);
        msg.className = "text-sm text-red-600 dark:text-red-400";
    } finally {
        btn.disabled = false;
    }
}

// ------------------------------------------------------------------ lista
// El enlace se arma desde la CARPETA de esta página, no cortándole el ".html"
// al final del pathname. Cloudflare sirve la misma página en dos direcciones
// —/formularios y /formularios.html—, así que con el corte, a quien la abría
// sin la extensión el botón le copiaba "/formulariosformulario.html?f=…": los
// dos nombres pegados, o sea un 404. Y no daba ningún error: el enlace se
// copiaba igual, y el que se quedaba mirando la página que no era es quien lo
// recibía.
function enlacePublico(slug) {
    const carpeta = location.pathname.replace(/[^/]*$/, "");
    return location.origin + carpeta + "formulario.html?f=" + encodeURIComponent(slug);
}

function pintarLista() {
    const caja = document.getElementById("lista");
    caja.innerHTML = "";
    document.getElementById("lista-vacia").classList.toggle("hidden", misFormularios.length > 0);

    misFormularios.forEach((f) => {
        const card = document.createElement("div");
        card.className = "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-5 flex flex-col gap-3";

        const vencio = !!(f.cierra_el && new Date(f.cierra_el) < new Date());
        const cerrado = !f.abierto || vencio;
        const estado = !cerrado ? "abierto"
            : (f.abierto && vencio) ? "venció el " + new Date(f.cierra_el).toLocaleDateString("es-CR", { day: "numeric", month: "short", timeZone: "America/Costa_Rica" })
            : "cerrado";
        card.innerHTML = `
            <div>
                <div class="flex items-start justify-between gap-2">
                    <h3 class="font-serif font-bold text-brand-800 dark:text-white">${escapar(f.titulo)}</h3>
                    <span class="shrink-0 text-xs px-2 py-0.5 rounded-full ${cerrado ? "bg-brand-100 dark:bg-brand-800 text-brand-600 dark:text-brand-300" : "bg-green-100 dark:bg-green-950/40 text-green-700 dark:text-green-400"}">${estado}</span>
                </div>
                <p class="text-xs text-brand-450 dark:text-brand-350 mt-1">
                    ${f.grupo ? escapar(f.grupo) + " · " : ""}${(f.campos || []).length} pregunta${(f.campos || []).length === 1 ? "" : "s"} ·
                    <strong class="text-brand-600 dark:text-brand-300">${f.n_respuestas} respuesta${f.n_respuestas === 1 ? "" : "s"}</strong>
                </p>
            </div>`;

        const acciones = document.createElement("div");
        acciones.className = "flex flex-wrap gap-2 mt-auto";
        const boton = (texto, clases, alPulsar) => {
            const b = document.createElement("button");
            b.type = "button"; b.textContent = texto;
            b.className = clases + " text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            b.addEventListener("click", alPulsar);
            return b;
        };
        // Editar y Borrar solo si es de quien mira (o administra): la RLS ya
        // lo impide para el de un compañero de equipo, pero sin esto el botón
        // "funcionaría" sin cambiar nada, que es peor que no mostrarlo.
        const esMio = esDueno(f);
        if (esMio) {
            acciones.append(boton("Editar", "bg-brand-100 dark:bg-brand-800 text-brand-700 dark:text-brand-200", () => abrirEditor(f)));
        }
        acciones.append(
            boton("Respuestas", "bg-accent-500 hover:bg-accent-600 text-brand-900", () => verRespuestas(f)),
            boton("Copiar enlace", "bg-brand-100 dark:bg-brand-800 text-brand-700 dark:text-brand-200", async (e) => {
                const b = e.currentTarget;
                try { await navigator.clipboard.writeText(enlacePublico(f.slug)); b.textContent = "¡Copiado!"; }
                catch (err) { await Avisos.pedir("No se pudo copiar solo: cópialo de aquí.", { titulo: "Enlace del formulario", valor: enlacePublico(f.slug), soloLectura: true, aceptar: "Listo" }); }
                setTimeout(() => { b.textContent = "Copiar enlace"; }, 1500);
            }),
        );
        // Cerrar y reabrir de un toque, sin entrar al editor. Lo puede también
        // el coordinador con quien se compartió (lleva la actividad), aunque
        // editarlo y borrarlo sigan siendo de quien lo creó: por eso va por
        // formulario_fijar_abierto(), que valida y toca solo esas columnas.
        // Si lo que lo cerró fue la fecha, reabrir también la quita: si no,
        // quedaría «abierto» en la base y cerrado para todo el mundo.
        const meLoCompartieron = (f.formulario_compartidos || []).some((c) => c.coordinador_id === perfil.id);
        if (esMio || meLoCompartieron) {
            const texto = cerrado ? "Reabrir inscripciones" : "Cerrar inscripciones";
            acciones.append(boton(texto, "bg-brand-100 dark:bg-brand-800 text-brand-700 dark:text-brand-200", async (e) => {
                const b = e.currentTarget;
                if (!cerrado && !(await Avisos.confirmar("Quien abra el enlace va a ver que las inscripciones ya cerraron, y no va a poder mandar nada. Lo puedes reabrir cuando quieras.",
                    { titulo: `¿Cerrar «${f.titulo}»?`, aceptar: "Cerrar inscripciones" }))) return;
                if (cerrado && vencio && !(await Avisos.confirmar("La fecha de cierre ya pasó: al reabrirlo se le quita, y queda abierto hasta que lo cierres.",
                    { titulo: `¿Reabrir «${f.titulo}»?`, aceptar: "Reabrir inscripciones" }))) return;
                b.disabled = true;
                const { error } = await sb.rpc("formulario_fijar_abierto", { p_formulario: f.id, p_abierto: cerrado });
                if (error) { Avisos.avisar("No se pudo cambiar: " + error.message, { tipo: "error" }); b.disabled = false; return; }
                await cargarFormularios();
            }));
        }
        if (esMio) {
            acciones.append(boton("Borrar", "text-red-600 dark:text-red-400 underline", async () => {
                if (!(await Avisos.confirmar(`Se borran también sus ${f.n_respuestas} respuestas. No se puede deshacer.`, { titulo: `¿Borrar «${f.titulo}»?`, aceptar: "Borrar", peligro: true }))) return;
                // Primero sus imágenes: borrado el formulario, la política de
                // Storage ya no encuentra de quién eran y quedarían huérfanas.
                // Cada archivo va en <formulario>/<id>/<nombre>, así que la
                // lista de rutas sale de las respuestas, que las guardan.
                const { data: resp, error: eResp } = await traerTodo(() => sb.from("formulario_respuestas")
                    .select("respuestas").eq("formulario_id", f.id).order("id"));
                if (eResp) { Avisos.avisar("No se pudieron leer sus archivos, así que no se borró: " + eResp.message, { tipo: "error" }); return; }
                const rutas = [];
                (resp || []).forEach((r) => (f.campos || []).forEach((c) => {
                    const v = r.respuestas && r.respuestas[c.id];
                    if ((c.tipo === "imagen" || c.tipo === "archivo") && Array.isArray(v)) rutas.push(...v);
                }));
                if (rutas.length) await sb.storage.from("formulario-adjuntos").remove(rutas);
                const { error } = await sb.from("formularios").delete().eq("id", f.id);
                if (error) { Avisos.avisar("No se pudo borrar: " + error.message, { tipo: "error" }); return; }
                await cargarFormularios();
            }));
        }
        card.appendChild(acciones);
        caja.appendChild(card);
    });
}

// PostgREST corta la respuesta a partir de cierta cantidad de filas sin dar
// ningún error: lo que puede pasar de mil se pide de mil en mil.
async function traerTodo(consulta) {
    const PASO = 1000; let desde = 0, todo = [];
    for (;;) {
        const { data, error } = await consulta().range(desde, desde + PASO - 1);
        if (error) return { data: todo, error };
        todo = todo.concat(data || []);
        if (!data || data.length < PASO) return { data: todo, error: null };
        desde += PASO;
    }
}
async function cargarFormularios() {
    const { data, error } = await sb.from("formularios")
        // Con quién se comparte: a quien lo recibió, la RLS le deja ver su
        // propia fila, y con eso la lista sabe que puede cerrarlo y reabrirlo.
        .select("*, formulario_respuestas(count), formulario_compartidos(coordinador_id)")
        .order("created_at", { ascending: false });
    if (error) throw error;
    misFormularios = (data || []).map((f) => Object.assign({}, f, {
        n_respuestas: (f.formulario_respuestas && f.formulario_respuestas[0] && f.formulario_respuestas[0].count) || 0,
    }));
    pintarLista();
}

// ------------------------------------------------------------------ respuestas
async function verRespuestas(f) {
    Adjuntos.soltar();
    document.getElementById("respuestas-titulo").textContent = "Respuestas · " + f.titulo;
    const { data, error } = await traerTodo(() => sb.from("formulario_respuestas")
        .select("id, respuestas, created_at, cuenta_id, cuenta_creada_at").eq("formulario_id", f.id)
        .order("created_at", { ascending: false }).order("id"));
    if (error) { Avisos.avisar("No se pudieron cargar: " + error.message, { tipo: "error" }); return; }
    respuestasActuales = { formulario: f, filas: data || [], papeles: papelesDe(f.campos) };
    document.getElementById("buscar-respuestas").value = "";
    vistaResp.individual = 0;
    // Un pedido de comida abre en «Por persona»; esa pestaña no sale en los demás.
    const comidas = FormularioComidas.es(f.campos);
    document.getElementById("tab-comidas").hidden = !comidas;
    vistaResp.panel = comidas ? "comidas" : panelGuardado();
    llenarSelectorDePregunta(f);
    pintarRespuestas();
    mostrar("vista-respuestas");
}

/* El buscador mira todo lo que se ve en la fila (fecha, cada respuesta y si
   ya tiene cuenta), sin tildes ni mayúsculas. Con varias palabras tienen que
   estar todas: «rojas sub-14» encuentra a quien se llama Rojas Y va en Sub-14.
   Solo filtra la tabla: el CSV sigue bajando todas las respuestas. */
function textoDeRespuesta(r, campos) {
    return sinTildes([
        new Date(r.created_at).toLocaleDateString("es-CR", { day: "2-digit", month: "short", year: "numeric", timeZone: "America/Costa_Rica" }),
        r.cuenta_id ? "cuenta creada" : "sin cuenta",
    ].concat((campos || []).map((c) => valorLegible(r.respuestas[c.id], c))).join(" "));
}

/* Las maneras de ver las respuestas, como en Google Forms: el resumen
   en gráficos, una pregunta con todo lo que contestaron, una respuesta entera
   a la vez y la tabla; y en un pedido de comida, además, una ficha por persona
   (js/formulario-comidas.js). El buscador vale para todas (y la cuenta de
   arriba dice cuántas quedan); el CSV sigue bajando todas. Se pinta solo la
   pestaña abierta, y al cambiar de pestaña se pinta la nueva. */
const PANELES = ["comidas", "resumen", "pregunta", "individual", "tabla"];
const panelesALaVista = () => PANELES.filter((p) => !document.getElementById("tab-" + p).hidden);
// «Por persona» no se recuerda: es de un solo tipo de formulario.
function panelGuardado() {
    try { const g = localStorage.getItem("formularios_vista_respuestas"); if (g !== "comidas" && PANELES.includes(g)) return g; } catch (e) {}
    return "resumen";
}
const vistaResp = { panel: panelGuardado(), individual: 0 };

function filasFiltradas() {
    const { formulario: f, filas: todas } = respuestasActuales;
    const palabras = sinTildes(document.getElementById("buscar-respuestas").value).split(/\s+/).filter(Boolean);
    const filas = palabras.length
        ? todas.filter((r) => { const t = textoDeRespuesta(r, f.campos); return palabras.every((p) => t.includes(p)); })
        : todas;
    return { f, todas, filas, palabras, filtrando: palabras.length > 0 };
}

function pintarRespuestas() {
    const { f, todas, filas, palabras, filtrando } = filasFiltradas();
    const n = todas.length;
    document.getElementById("respuestas-total").textContent = n === 1 ? "1 respuesta" : `${n.toLocaleString("es-CR")} respuestas`;
    document.getElementById("buscar-respuestas-cuenta").textContent = filtrando && n
        ? `${filas.length} de ${n} respuesta${n === 1 ? "" : "s"}`
        : "";
    PANELES.forEach((p) => {
        const abierta = p === vistaResp.panel;
        document.getElementById("panel-" + p).classList.toggle("hidden", !abierta);
        const tab = document.getElementById("tab-" + p);
        tab.setAttribute("aria-selected", String(abierta));
        tab.tabIndex = abierta ? 0 : -1;
        tab.className = "resp-tab px-4 py-2.5 text-sm font-semibold rounded-t-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 " + (abierta
            ? "bg-white dark:bg-brand-900 text-brand-800 dark:text-white border-b-2 border-accent-500"
            : "text-brand-500 dark:text-brand-300 hover:text-brand-800 dark:hover:text-white");
    });
    if (vistaResp.panel === "comidas") pintarComidas(filas, n, palabras);
    else if (vistaResp.panel === "resumen") pintarResumen(f, filas, n, filtrando);
    else if (vistaResp.panel === "pregunta") pintarPregunta(f, filas, n);
    else if (vistaResp.panel === "individual") pintarIndividual(f, filas, n);
    else pintarTabla(f, filas, n);
}

function abrirPanel(p, enfocar) {
    vistaResp.panel = p;
    if (p !== "comidas") { try { localStorage.setItem("formularios_vista_respuestas", p); } catch (e) {} }
    pintarRespuestas();
    if (enfocar) document.getElementById("tab-" + p).focus();
}

// Pestañas con teclado: flechas, Inicio y Fin (el patrón de ARIA).
document.querySelectorAll(".resp-tab").forEach((tab) => {
    tab.addEventListener("click", () => abrirPanel(tab.dataset.panel));
    tab.addEventListener("keydown", (e) => {
        const paneles = panelesALaVista();
        const i = paneles.indexOf(tab.dataset.panel);
        const destino = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: paneles.length - 1 }[e.key];
        if (destino === undefined) return;
        e.preventDefault();
        abrirPanel(paneles[(destino + paneles.length) % paneles.length], true);
    });
});

const textoSinRespuestas = (n) => n
    ? "Ninguna respuesta coincide con esa búsqueda."
    : "Todavía no ha contestado nadie. Compártelo desde la lista de formularios, con «Copiar enlace».";

function parrafoVacio(texto) {
    const p = document.createElement("p");
    p.className = "py-4 text-sm text-brand-450 dark:text-brand-350";
    p.textContent = texto;
    return p;
}

const fechaCorta = (iso) => new Date(iso).toLocaleDateString("es-CR", { day: "2-digit", month: "short", year: "numeric", timeZone: "America/Costa_Rica" });

function pintarComidas(filas, total, palabras) {
    const caja = document.getElementById("comidas-detalle");
    if (!filas.length) { caja.replaceChildren(parrafoVacio(textoSinRespuestas(total))); return; }
    FormularioComidas.pintar(caja, filas, palabras);
}

// En pantalla, una lista de renglones largos va uno debajo del otro, no con comas.
const valorEnPantalla = (v, c) => (c && c.tipo === "parrafo" && Array.isArray(v) ? v.join("\n\n") : valorLegible(v, c));

function pintarTabla(f, filas, total) {
    const cabecera = document.getElementById("respuestas-cabecera");
    const cuerpo = document.getElementById("respuestas-cuerpo");
    cabecera.innerHTML = "";
    cuerpo.innerHTML = "";

    const columnas = [{ id: "__fecha", etiqueta: "Fecha" }].concat(f.campos || [])
        .concat([{ id: "__cuenta", etiqueta: "Cuenta" }]);
    columnas.forEach((c) => {
        const th = document.createElement("th");
        th.className = "py-2 pr-4 font-semibold whitespace-nowrap";
        th.textContent = c.etiqueta;
        cabecera.appendChild(th);
    });

    if (!filas.length) {
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = columnas.length;
        td.className = "py-4 text-brand-450 dark:text-brand-350";
        td.textContent = textoSinRespuestas(total);
        tr.appendChild(td); cuerpo.appendChild(tr);
        return;
    }

    filas.forEach((r) => {
        const tr = document.createElement("tr");
        tr.className = "border-b border-brand-50 dark:border-brand-800/60 last:border-0";
        columnas.forEach((c) => {
            const td = document.createElement("td");
            td.className = "py-2 pr-4 text-brand-600 dark:text-brand-300 align-top";
            if (c.id === "__cuenta") {
                td.appendChild(celdaCuenta(r));
            } else if (c.tipo === "imagen" || c.tipo === "archivo") {
                td.appendChild(celdaAdjuntos(r.respuestas[c.id], c, r));
            } else {
                td.textContent = c.id === "__fecha" ? fechaCorta(r.created_at) : valorEnPantalla(r.respuestas[c.id], c);
                if (c.tipo === "parrafo" && td.textContent) td.className += " whitespace-pre-line min-w-[18rem]";
            }
            tr.appendChild(td);
        });
        cuerpo.appendChild(tr);
    });
}

/* «Resumen»: los gráficos (js/formulario-resumen.js), contados sobre las
   filas que deja el buscador; la nota lo dice. */
function pintarResumen(f, filas, total, filtrando) {
    const graficos = document.getElementById("resumen-graficos");
    const nota = document.getElementById("resumen-nota");
    if (!filas.length) { graficos.replaceChildren(parrafoVacio(textoSinRespuestas(total))); nota.textContent = ""; return; }
    const hay = FormularioResumen.pintar(graficos, f.campos, filas);
    graficos.hidden = false;
    if (!hay) {
        graficos.replaceChildren(parrafoVacio("Este formulario no tiene preguntas que se puedan contar (de opción, de sí o no, o con respuestas que se repiten). Lo que contestaron se ve en «Por pregunta» o en «Individual»."));
        nota.textContent = "";
        return;
    }
    nota.textContent = filtrando
        ? (filas.length === 1 ? "Cuenta solo la respuesta" : `Cuentan solo las ${filas.length} respuestas`) + ` que deja la búsqueda (de ${total}).`
        : "Los porcentajes son sobre quienes contestaron cada pregunta.";
}

/* «Por pregunta»: se elige una y se ve todo lo que contestaron. Si se puede
   contar, primero su gráfico; después cada respuesta distinta con cuántas
   veces se dio (como «Pregunta» en Google Forms), o, si son archivos, los de
   cada quien. */
function llenarSelectorDePregunta(f) {
    const sel = document.getElementById("pregunta-elegida");
    const antes = sel.value;
    sel.replaceChildren(...(f.campos || []).map((c) => {
        const o = document.createElement("option");
        o.value = c.id; o.textContent = c.etiqueta;
        return o;
    }));
    if ((f.campos || []).some((c) => c.id === antes)) sel.value = antes;
}

function pintarPregunta(f, filas, total) {
    const caja = document.getElementById("pregunta-detalle");
    const c = (f.campos || []).find((x) => x.id === document.getElementById("pregunta-elegida").value);
    if (!c) { caja.replaceChildren(parrafoVacio("Este formulario no tiene preguntas.")); return; }
    if (!filas.length) { caja.replaceChildren(parrafoVacio(textoSinRespuestas(total))); return; }

    const partes = [];
    const grafico = document.createElement("div");
    if (FormularioResumen.pintar(grafico, [c], filas)) partes.push(grafico);

    const conRespuesta = filas.filter((r) => valorLegible(r.respuestas[c.id], c) !== "");
    const tarjeta = document.createElement("div");
    tarjeta.className = "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4";
    const titulo = document.createElement("h3");
    titulo.className = "text-sm font-semibold text-brand-800 dark:text-white mb-3";
    titulo.textContent = `${conRespuesta.length} de ${filas.length} contestaron`;
    tarjeta.appendChild(titulo);
    const lista = document.createElement("ul");
    lista.className = "divide-y divide-brand-100 dark:divide-brand-800 text-sm";

    if (c.tipo === "imagen" || c.tipo === "archivo") {
        conRespuesta.forEach((r) => {
            const li = document.createElement("li");
            li.className = "py-2 flex flex-wrap items-start gap-3";
            const quien = document.createElement("span");
            quien.className = "text-brand-500 dark:text-brand-300 min-w-[8rem]";
            quien.textContent = nombreDeRespuesta(r) || fechaCorta(r.created_at);
            li.append(quien, celdaAdjuntos(r.respuestas[c.id], c, r));
            lista.appendChild(li);
        });
    } else {
        // Cada respuesta distinta una vez, con cuántas veces se dio.
        const veces = new Map();
        conRespuesta.forEach((r) => {
            const t = valorEnPantalla(r.respuestas[c.id], c);
            veces.set(t, (veces.get(t) || 0) + 1);
        });
        [...veces.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es")).forEach(([t, n]) => {
            const li = document.createElement("li");
            li.className = "py-2 flex items-baseline justify-between gap-3";
            const texto = document.createElement("span");
            texto.className = "text-brand-700 dark:text-brand-200 whitespace-pre-line break-words min-w-0";
            texto.textContent = t;
            li.appendChild(texto);
            if (n > 1) {
                const cuantas = document.createElement("span");
                cuantas.className = "text-xs font-semibold text-brand-600 dark:text-brand-300 whitespace-nowrap";
                cuantas.textContent = `${n} veces`;
                li.appendChild(cuantas);
            }
            lista.appendChild(li);
        });
    }
    if (!conRespuesta.length) lista.appendChild(parrafoVacio("Nadie contestó esta pregunta."));
    tarjeta.appendChild(lista);
    partes.push(tarjeta);
    caja.replaceChildren(...partes);
}

// El nombre de quien contestó, si el formulario tiene una pregunta con ese papel.
function nombreDeRespuesta(r) {
    const p = respuestasActuales.papeles || {};
    const id = p.alumno_nombre || p.encargado_nombre;
    return id ? valorLegible(r.respuestas[id]) : "";
}

/* «Individual»: una respuesta entera a la vez, con anterior y siguiente (y
   con las flechas del teclado mientras el foco está en la ficha). */
function pintarIndividual(f, filas, total) {
    const ficha = document.getElementById("individual-ficha");
    const ant = document.getElementById("individual-anterior");
    const sig = document.getElementById("individual-siguiente");
    const pos = document.getElementById("individual-posicion");
    if (!filas.length) {
        ficha.replaceChildren(parrafoVacio(textoSinRespuestas(total)));
        pos.textContent = ""; ant.disabled = true; sig.disabled = true;
        return;
    }
    vistaResp.individual = Math.min(Math.max(0, vistaResp.individual), filas.length - 1);
    const i = vistaResp.individual;
    const r = filas[i];
    pos.textContent = `${i + 1} de ${filas.length}`;
    ant.disabled = i === 0;
    sig.disabled = i === filas.length - 1;

    const partes = [];
    const cab = document.createElement("p");
    cab.className = "text-xs text-brand-500 dark:text-brand-300 mb-4";
    cab.textContent = "Enviada el " + new Date(r.created_at).toLocaleString("es-CR", { day: "2-digit", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Costa_Rica" });
    partes.push(cab);
    const dl = document.createElement("dl");
    dl.className = "space-y-4";
    (f.campos || []).forEach((c) => {
        const dt = document.createElement("dt");
        dt.className = "text-sm font-semibold text-brand-700 dark:text-brand-200";
        dt.textContent = c.etiqueta;
        const dd = document.createElement("dd");
        dd.className = "text-sm text-brand-800 dark:text-white mt-0.5 whitespace-pre-line break-words";
        if (c.tipo === "imagen" || c.tipo === "archivo") {
            dd.appendChild(celdaAdjuntos(r.respuestas[c.id], c, r));
        } else {
            const v = valorEnPantalla(r.respuestas[c.id], c);
            dd.textContent = v || "Sin contestar";
            if (!v) dd.className = "text-sm text-brand-450 dark:text-brand-350 mt-0.5 italic";
        }
        const par = document.createElement("div");
        par.append(dt, dd);
        dl.appendChild(par);
    });
    const dtC = document.createElement("dt");
    dtC.className = "text-sm font-semibold text-brand-700 dark:text-brand-200";
    dtC.textContent = "Cuenta";
    const ddC = document.createElement("dd");
    ddC.className = "mt-1";
    ddC.appendChild(celdaCuenta(r));
    const parC = document.createElement("div");
    parC.append(dtC, ddC);
    dl.appendChild(parC);
    partes.push(dl);
    ficha.replaceChildren(...partes);
}

function moverIndividual(paso) {
    vistaResp.individual += paso;
    pintarRespuestas();
}

/* -------------------------------------------------------------- adjuntos
   Viven en el bucket PRIVADO "formulario-adjuntos": los lee solo quien ya puede
   ver el formulario (la misma RLS que sus respuestas). Se bajan con la sesión
   (storage.download) y los pinta js/adjuntos.js, igual que en Inscripciones. */
const bajarAdjunto = (ruta) => sb.storage.from("formulario-adjuntos").download(ruta)
    .then(({ data, error }) => { if (error) throw error; return data; });

function celdaAdjuntos(v, c, r) {
    const idNombre = (respuestasActuales.papeles || {}).alumno_nombre;
    const quien = idNombre ? valorLegible(r.respuestas[idNombre])
        : new Date(r.created_at).toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" });
    return Adjuntos.celda(v, bajarAdjunto, quien, c.etiqueta);
}

/* Que ya se le creó la cuenta lo dice la BASE (cuenta_id de la propia
   respuesta), no una variable de la pantalla: al volver a abrir las respuestas
   mañana, el botón no vuelve a ofrecer mandar una segunda invitación al mismo
   correo. */
function celdaCuenta(r) {
    if (r.cuenta_id) {
        const listo = document.createElement("span");
        listo.className = "whitespace-nowrap text-green-700 dark:text-green-400";
        listo.textContent = "✅ Creada" + (r.cuenta_creada_at
            ? " el " + new Date(r.cuenta_creada_at).toLocaleDateString("es-CR", { day: "2-digit", month: "short", timeZone: "America/Costa_Rica" })
            : "");
        return listo;
    }
    // Dar de alta es una función que su supervisor le puede apagar: sin ella,
    // la Edge Function contestaría 403, así que no se ofrece.
    if (!FuncionesCoordinacion.puede("altas")) {
        const no = document.createElement("span");
        no.className = "text-xs text-brand-450 dark:text-brand-350";
        no.textContent = "Sin cuenta";
        return no;
    }
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = "Crear cuenta";
    b.className = "whitespace-nowrap bg-accent-500 hover:bg-accent-600 text-brand-900 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
    b.addEventListener("click", () => abrirAlta(r, b));
    return b;
}

// ------------------------------------------------------------------ dar de alta
// La caja vive en js/alta-alumno.js, que comparte con alumno-nuevo.html (la
// ficha «Crear cuenta de alumno» del panel del profesor). Acá solo se decide
// con qué datos se abre.

function abrirAlta(r, boton) {
    const { formulario: f, papeles } = respuestasActuales;
    const dato = (papel) => {
        const id = papeles[papel];
        return id ? valorLegible(r.respuestas[id]) : "";
    };
    AltaAlumno.abrir({
        respuestaId: r.id,
        volverEl: boton || null,
        datos: {
            alumnoNombre: dato("alumno_nombre"),
            alumnoCorreo: dato("alumno_correo"),
            encargadoNombre: dato("encargado_nombre"),
            encargadoCorreo: dato("encargado_correo"),
            // El equipo del formulario: si se armó para 7° B, sus alumnos son de 7° B.
            grupo: f.grupo || "",
        },
        // La pantalla dice lo que de verdad pasó, no "listo" a secas: si ya
        // tenía cuenta no salió ninguna invitación, y conviene saberlo.
        alCrear: (out) => {
            r.cuenta_id = out.alumno_id;
            r.cuenta_creada_at = new Date().toISOString();
            pintarRespuestas();
        },
    });
}

/* La misma caja, en blanco: para el alumno que se inscribe por WhatsApp o en
   persona, sin pasar por el enlace del formulario. Manda a create-student en
   vez de inscribir-alumno. */
function abrirAltaManual() {
    AltaAlumno.abrir({ volverEl: document.getElementById("alumno-nuevo-btn") });
}

function valorLegible(v, c) {
    if (v === null || v === undefined) return "";
    if (c && (c.tipo === "imagen" || c.tipo === "archivo")) return Adjuntos.contar(v);
    if (Array.isArray(v)) return v.join(", ");
    if (v === true) return "Sí";
    if (v === false) return "No";
    return String(v);
}

/* CSV con punto y coma y BOM: es lo que Excel en español abre de un doble clic
   sin preguntar nada. Con coma, Excel mete la fila entera en la columna A. */
function bajarCsv() {
    const { formulario, filas } = respuestasActuales;
    if (!formulario) return;
    const columnas = [{ id: "__fecha", etiqueta: "Fecha" }].concat(formulario.campos || [])
        .concat([{ id: "__cuenta", etiqueta: "Cuenta creada" }]);
    const celda = (t) => '"' + String(t == null ? "" : t).replace(/"/g, '""') + '"';
    const lineas = [columnas.map((c) => celda(c.etiqueta)).join(";")];
    filas.forEach((r) => {
        lineas.push(columnas.map((c) => celda(
            c.id === "__fecha" ? new Date(r.created_at).toLocaleString("es-CR", { timeZone: "America/Costa_Rica" })
            : c.id === "__cuenta" ? (r.cuenta_id ? "Sí" : "No")
            : valorLegible(r.respuestas[c.id], c)
        )).join(";"));
    });
    guardarCsv(lineas.join("\r\n"), formulario.slug || "respuestas");
}

function guardarCsv(texto, nombre) {
    const blob = new Blob(["﻿" + texto], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nombre + ".csv";
    document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ------------------------------------------------------------------ arranque
document.getElementById("nuevo-btn").addEventListener("click", () => abrirEditor(null));
document.getElementById("alumno-nuevo-btn").addEventListener("click", abrirAltaManual);
document.getElementById("volver-btn").addEventListener("click", () => mostrar("vista-lista"));
document.getElementById("volver-btn-2").addEventListener("click", () => mostrar("vista-lista"));
document.getElementById("guardar-btn").addEventListener("click", guardar);
document.getElementById("csv-btn").addEventListener("click", bajarCsv);
document.getElementById("comidas-csv-btn").addEventListener("click", () => {
    const { formulario, filas } = respuestasActuales;
    guardarCsv(FormularioComidas.csv(filas), (formulario.slug || "pedidos") + "-por-persona");
});
document.getElementById("buscar-respuestas").addEventListener("input", () => { vistaResp.individual = 0; pintarRespuestas(); });
document.getElementById("pregunta-elegida").addEventListener("change", pintarRespuestas);
document.getElementById("individual-anterior").addEventListener("click", () => moverIndividual(-1));
document.getElementById("individual-siguiente").addEventListener("click", () => moverIndividual(1));
document.getElementById("panel-individual").addEventListener("keydown", (e) => {
    if (e.target.matches("input, select, textarea")) return;
    if (e.key === "ArrowLeft" && !document.getElementById("individual-anterior").disabled) { e.preventDefault(); moverIndividual(-1); }
    if (e.key === "ArrowRight" && !document.getElementById("individual-siguiente").disabled) { e.preventDefault(); moverIndividual(1); }
});
document.getElementById("campo-btn").addEventListener("click", () => { agregarCampo(); pintarCampos(); });
async function usarPlantilla(plantilla) {
    if (campos.length && !(await Avisos.confirmar("Las preguntas que ya pusiste se cambian por las de la plantilla.", { titulo: "¿Usar la plantilla?", aceptar: "Usar la plantilla" }))) return;
    campos = [];
    plantilla.forEach(agregarCampo);
    pintarCampos();
}
document.getElementById("plantilla-btn").addEventListener("click", () => usarPlantilla(PLANTILLA));
document.getElementById("plantilla-curso-btn").addEventListener("click", () => usarPlantilla(PLANTILLA_CURSO));

async function init() {
    const { data } = await sb.auth.getSession();
    session = data.session;
    if (!session) { window.location.href = "login.html?next=formularios.html"; return; }

    const { data: p } = await sb.from("profiles").select("*").eq("id", session.user.id).single();
    perfil = p;
    // La página lo comprueba para no enseñar lo que no toca, pero quien de
    // verdad lo impide es la RLS: sin es_coordinador, el insert no pasa.
    if (!perfil || !(perfil.es_coordinador || perfil.es_supervisor || perfil.is_admin)) {
        document.getElementById("loading").classList.add("hidden");
        document.getElementById("denegado").classList.remove("hidden");
        return;
    }
    // Quien supervisa su academia pudo haberle apagado esta función: se dice
    // quién, en vez de enseñar una página vacía (la base la cierra igual).
    await FuncionesCoordinacion.cargar(sb);
    if (!FuncionesCoordinacion.puede("formularios")) {
        const aqui = document.getElementById("loading");
        aqui.classList.remove("hidden");
        FuncionesCoordinacion.aviso(aqui, "formularios");
        return;
    }
    document.getElementById("alumno-nuevo-btn").hidden = !FuncionesCoordinacion.puede("altas");
    AltaAlumno.montar(perfil);
    if (perfil.is_admin) {
        document.getElementById("subtitulo").textContent =
            "Arma un formulario, compártelo por enlace y baja las respuestas en Excel. Como administras, ves todos los formularios de la plataforma.";
    } else {
        document.getElementById("subtitulo").textContent =
            "Arma un formulario para tu equipo, compártelo por enlace y baja las respuestas en Excel. También ves los formularios y las respuestas de quien coordina tu mismo equipo.";
    }

    // Los equipos que de verdad existen entre los alumnos que uno ve.
    const { data: alumnos } = await sb.rpc("informes_resumen_alumnos");
    const grupos = [...new Set((alumnos || []).map((a) => a.grupo).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
    document.getElementById("f-grupo").innerHTML =
        '<option value="">— Sin equipo en particular —</option>' +
        grupos.map((g) => `<option value="${escapar(g)}">${escapar(g)}</option>`).join("");

    // Las academias con cuya marca puede salir un formulario: las que la RLS
    // deja ver (las propias; todas si administra). Si falla, no se ofrece.
    try {
        const { data: acs, error } = await sb.from("academias").select("id, nombre").order("nombre");
        if (error) throw error;
        academiasMarca = acs || [];
    } catch (err) {
        academiasMarca = [];
    }

    // Con quién se puede compartir un formulario: el resto del equipo de
    // coordinación. Si falla, el bloque de compartir se queda sin opciones en
    // vez de tumbar la página entera — lo que se comparte no es lo primero
    // que hace falta al entrar.
    try {
        const { data: cs, error } = await sb.rpc("coordinadores_disponibles");
        if (error) throw error;
        coordinadores = cs || [];
    } catch (err) {
        coordinadores = [];
    }

    try {
        await cargarFormularios();
    } catch (err) {
        document.getElementById("loading").textContent = "No se pudieron cargar los formularios: " + (err.message || err);
        return;
    }
    document.getElementById("loading").classList.add("hidden");
    document.getElementById("app").classList.remove("hidden");
    mostrar("vista-lista");
    /* formularios.html?alta=1 es el acceso directo «Cuenta nueva» del panel
       de quien supervisa (js/clases.js, grupo «Mi academia»): abre ya la caja
       de «＋ Alumno nuevo». Solo si esa función no le fue apagada —la base la
       rechazaría igual—, y la dirección queda limpia para que recargar no la
       vuelva a abrir. */
    const url = new URL(location.href);
    if (url.searchParams.get("alta") === "1") {
        url.searchParams.delete("alta");
        history.replaceState(null, "", url.pathname + url.search + url.hash);
        if (FuncionesCoordinacion.puede("altas")) abrirAltaManual();
    }
}
init();
    
/*! rev bfb5bbb0d2d82f9f */
