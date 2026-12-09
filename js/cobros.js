/* El código de cobros.html.

   Vivía escrito dentro de la página, en un <script> de 57 KB. Se mudó acá
   tal cual, sin tocar una línea (herramientas/mudar-script.py): así el
   navegador lo guarda en caché aparte, y es un paso hacia sacar
   'unsafe-inline' de la CSP. Es un script clásico cargado en el mismo lugar
   donde estaba el bloque: corre en el mismo orden y sus let/const de arriba
   siguen siendo globales. Ver «El código de las páginas sale del HTML» en
   docs/decisiones/sitio-e-infraestructura.md. */

/* Cobros de la Academia.
 *
 * Una sola página para dos públicos, como informes.html:
 *   - quien coordina o administra (profiles.es_coordinador / is_admin) ve y
 *     maneja todo: planes, suscripciones, cobros, pagos y morosidad;
 *   - cualquier otra cuenta ve SOLO sus propios recibos, de lectura.
 * La página lo comprueba para no enseñar botones que van a fallar, pero quien
 * de verdad lo impide es la RLS de cobros/pagos/planes_cobro.
 *
 * LO QUE ESTA PÁGINA NO HACE: decidir si un cobro está pagado o vencido. Eso
 * lo calcula la vista cobros_vista en la base, a partir de lo único que se
 * guarda — que se emitió un cobro y que entró un pago. Si la página lo
 * recalculara por su lado, tarde o temprano diría algo distinto que la base.
 */
let session = null, perfil = null, coordina = false;
// "Hoy" es el día de Costa Rica, no el de UTC: de las 6 p. m. en adelante UTC ya
// va por el día siguiente, y una suscripción puesta a esa hora arrancaba mañana.
function hoyCR() { return new Date().toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" }); }
let planes = [], suscripciones = [], cobros = [], alumnos = [];

const FUNCION_COBROS = `${window.SUPABASE_URL}/functions/v1/cobros-recordatorios`;
const FUNCION_CORREOS = `${window.SUPABASE_URL}/functions/v1/correos-alumno`;

const METODOS = { sinpe: "SINPE Móvil", transferencia: "Transferencia", efectivo: "Efectivo", tarjeta: "Tarjeta", otro: "Otro" };
const PERIODICIDAD = { mensual: "cada mes", trimestral: "cada tres meses", semestral: "cada seis meses", anual: "cada año" };
const SITUACION = {
    pendiente: { texto: "Pendiente", clase: "bg-brand-100 text-brand-700 dark:bg-brand-800 dark:text-brand-200" },
    vencido:   { texto: "Vencido",   clase: "bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-200" },
    pagado:    { texto: "Pagado",    clase: "bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-200" },
    anulado:   { texto: "Anulado",   clase: "bg-brand-100 text-brand-450 dark:bg-brand-800 dark:text-brand-350" },
};

// ------------------------------------------------------------------ ayudas
function plata(monto, moneda) {
    const n = Number(monto) || 0;
    try {
        return new Intl.NumberFormat("es-CR", { style: "currency", currency: moneda || "CRC",
                                                minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n);
    } catch (e) {
        return (moneda === "USD" ? "$" : "₡") + n.toLocaleString("es-CR");
    }
}
function fecha(iso) {
    if (!iso) return "";
    return HoraCR.fecha(iso, { day: "numeric", month: "short", year: "numeric" });   // un día de calendario
}
function el(tag, clase, texto) {
    const n = document.createElement(tag);
    if (clase) n.className = clase;
    if (texto != null) n.textContent = texto;
    return n;
}
/* Los mensajes salen por js/avisos.js, como en todo el sitio: arriba, se
   ven aunque uno haya bajado en la página, y los de error no se van solos
   (ver «Los avisos son de la página, no del navegador»). */
function avisar(texto, malo) { Avisos.avisar(texto, { tipo: malo ? "error" : "ok" }); }
function nombreDe(id) {
    const a = alumnos.find((x) => x.id === id);
    return a ? (a.full_name || a.email || "Sin nombre") : "Alumno";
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
// ---------------------------------------------------------------- cargar
async function cargarTodo() {
    const [p, s, r] = await Promise.all([
        sb.from("planes_cobro").select("*").order("created_at", { ascending: false }),
        traerTodo(() => sb.from("suscripciones").select("*").eq("activa", true).order("id")),
        sb.rpc("cobros_resumen"),
    ]);
    for (const x of [p, s, r]) if (x.error) throw new Error(x.error.message);
    planes = p.data || [];
    suscripciones = s.data || [];
    pintarTarjetas(r.data || []);
    pintarPlanes();
    llenarSelectorPlanes();
    pintarSuscripciones();
    pintarListaAlumnos();
    if (document.getElementById("pa-alumno").options.length) pintarQuePaga();
    contarRecibosSinEntregar();
    await cargarCobros(true);
    await pintarMorosos();
    await cargarRecordatoriosProgramados();
}

// -------------------------------------------------------------- tarjetas
function pintarTarjetas(resumen) {
    const caja = document.getElementById("tarjetas");
    caja.innerHTML = "";
    if (!resumen.length) {
        caja.appendChild(el("p", "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-6 text-center text-brand-450 dark:text-brand-350 text-sm",
            "Todavía no hay nada cobrado. Crea un plan, ponle alumnos y los cobros salen solos."));
        return;
    }
    // Una fila de tarjetas por moneda: sumar colones con dólares daría un
    // número que no significa nada.
    resumen.forEach((r) => {
        const fila = el("div", "grid gap-4 sm:grid-cols-2 lg:grid-cols-4");
        const tarjeta = (valor, etiqueta, tono) => {
            const d = el("div", "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-5");
            d.appendChild(el("p", "text-2xl font-bold " + (tono || "text-brand-800 dark:text-white"), valor));
            d.appendChild(el("p", "text-xs text-brand-450 dark:text-brand-350 mt-1", etiqueta));
            return d;
        };
        fila.appendChild(tarjeta(plata(r.cobrado_mes, r.moneda), "cobrado este mes", "text-green-600 dark:text-green-400"));
        fila.appendChild(tarjeta(plata(r.pendiente, r.moneda), "pendiente, aún al día"));
        fila.appendChild(tarjeta(plata(r.vencido, r.moneda), "vencido", Number(r.vencido) > 0 ? "text-red-600 dark:text-red-400" : null));
        fila.appendChild(tarjeta(String(r.alumnos_morosos), Number(r.alumnos_morosos) === 1 ? "alumno atrasado" : "alumnos atrasados"));
        caja.appendChild(fila);
    });
}

// ----------------------------------------------------------------- planes
function pintarPlanes() {
    const caja = document.getElementById("planes-lista");
    caja.innerHTML = "";
    /* Los planes "personalizados" (un cobro armado a mano para un solo alumno
       desde "Quién paga qué") no salen acá: esta lista es el catálogo de la
       Academia, y uno hecho para un alumno no es catálogo de nadie más. El
       arreglo `planes` sigue completo — lo sigue usando pintarSuscripciones()
       para resolver el nombre y el monto de cada suscripción. */
    const catalogo = planes.filter((p) => !p.personalizado);
    document.getElementById("planes-vacio").classList.toggle("hidden", catalogo.length > 0);
    catalogo.forEach((p) => {
        const d = el("div", "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4 flex flex-wrap items-center justify-between gap-3");
        const izq = el("div");
        const t = el("p", "font-semibold text-brand-800 dark:text-white");
        t.append(p.nombre + " · ", el("span", "text-accent-700 dark:text-accent-400", plata(p.monto, p.moneda)));
        t.append(" " + (PERIODICIDAD[p.periodicidad] || p.periodicidad));
        izq.appendChild(t);
        if (p.descripcion) izq.appendChild(el("p", "text-sm text-brand-500 dark:text-brand-300", p.descripcion));
        const cuantos = suscripciones.filter((s) => s.plan_id === p.id).length;
        izq.appendChild(el("p", "text-xs text-brand-450 dark:text-brand-350 mt-1",
            cuantos === 1 ? "1 alumno en este plan" : cuantos + " alumnos en este plan"));
        d.appendChild(izq);

        const botones = el("div", "flex flex-wrap gap-2");
        const editar = el("button", BTN_CHICO + " border-brand-200 dark:border-brand-700 hover:border-accent-400 text-brand-600 dark:text-brand-300", "Editar");
        editar.type = "button";
        editar.dataset.accion = "editar";
        editar.setAttribute("aria-label", "Editar el plan " + p.nombre);
        editar.addEventListener("click", () => editarPlan(p));
        botones.appendChild(editar);

        const btn = el("button", BTN_CHICO
            + (p.activo ? " border-brand-200 dark:border-brand-700 hover:border-red-400 text-brand-600 dark:text-brand-300"
                        : " border-accent-400 text-accent-700 dark:text-accent-400"),
            p.activo ? "Desactivar" : "Reactivar");
        btn.type = "button";
        btn.dataset.accion = "activar";
        btn.setAttribute("aria-label", (p.activo ? "Desactivar" : "Reactivar") + " el plan " + p.nombre);
        btn.addEventListener("click", async () => {
            const { error } = await sb.from("planes_cobro").update({ activo: !p.activo }).eq("id", p.id);
            if (error) return avisar("No se pudo cambiar el plan: " + error.message, true);
            p.activo = !p.activo;
            avisar(p.activo ? "Plan reactivado." : "Plan desactivado: deja de emitir cobros nuevos, los que ya salieron se quedan.");
            pintarPlanes();
            llenarSelectorPlanes();
        });
        botones.appendChild(btn);

        const borrar = el("button", BTN_CHICO + " border-brand-200 dark:border-brand-700 hover:border-red-400 text-red-700 dark:text-red-300", "Borrar");
        borrar.type = "button";
        borrar.dataset.accion = "borrar";
        borrar.setAttribute("aria-label", "Borrar el plan " + p.nombre);
        borrar.addEventListener("click", () => borrarPlan(p));
        botones.appendChild(borrar);
        d.appendChild(botones);
        if (!p.activo) izq.classList.add("opacity-60");
        caja.appendChild(d);
    });
}

const CASILLA = "h-4 w-4 shrink-0 rounded border-brand-300 dark:border-brand-600 text-accent-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
const BTN_CHICO = "text-sm font-semibold px-3 py-1.5 rounded-lg border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";

/* El selector de plan de «Quién paga qué» (y el filtro de la lista). Se vuelve
   a llenar cada vez que cambian los planes: antes se llenaba una sola vez al
   abrir la página, y un plan recién creado no salía hasta recargar. Sin los
   personalizados: son de un solo alumno, no del catálogo. */
function llenarSelectorPlanes() {
    const sel = document.getElementById("s-plan");
    const antes = sel.value;
    sel.innerHTML = "";
    planes.filter((x) => x.activo && !x.personalizado).forEach((x) => {
        const o = el("option", null, x.nombre + " · " + plata(x.monto, x.moneda));
        o.value = x.id;
        sel.appendChild(o);
    });
    if ([...sel.options].some((o) => o.value === antes)) sel.value = antes;

    const filtro = document.getElementById("sl-plan");
    const antesFiltro = filtro.value;
    filtro.innerHTML = "";
    const todos = el("option", null, "Todos los planes");
    todos.value = "";
    filtro.appendChild(todos);
    const conGente = new Set(suscripciones.map((x) => x.plan_id));
    planes.filter((x) => conGente.has(x.id)).forEach((x) => {
        const o = el("option", null, x.nombre + (x.personalizado ? " (personalizado)" : ""));
        o.value = x.id;
        filtro.appendChild(o);
    });
    if ([...filtro.options].some((o) => o.value === antesFiltro)) filtro.value = antesFiltro;
}

/* Cambiar nombre, monto o detalle. La periodicidad y la moneda no: los cobros
   que ya salieron las llevan, y un plan que cambia de colones a dólares a
   mitad de camino es otro plan (se crea uno nuevo). El monto nuevo vale para
   los cobros que salgan de acá en adelante: generar_cobros() lee el monto
   del plan al emitir, y lo ya emitido es lo que pasó. */
async function editarPlan(p) {
    const r = await Avisos.formulario({
        titulo: "Editar «" + p.nombre + "»",
        texto: "El monto nuevo vale para los cobros que salgan de ahora en adelante. Los que ya salieron no cambian.",
        campos: [
            { nombre: "nombre", etiqueta: "Nombre", valor: p.nombre },
            { nombre: "monto", etiqueta: "Monto (" + (p.moneda === "USD" ? "$" : "₡") + ")", valor: p.monto, inputmode: "decimal" },
            { nombre: "descripcion", etiqueta: "Detalle (opcional)", valor: p.descripcion || "" },
        ],
        aceptar: "Guardar los cambios",
    });
    if (!r) return;
    const nombre = String(r.nombre || "").trim();
    const monto = Number(String(r.monto || "").replace(",", "."));
    if (!nombre) return avisar("El plan necesita un nombre.", true);
    if (String(r.monto || "").trim() === "" || !(monto >= 0)) return avisar("El monto tiene que ser un número (0 o más).", true);
    const { error } = await sb.from("planes_cobro")
        .update({ nombre, monto, descripcion: String(r.descripcion || "").trim() || null }).eq("id", p.id);
    if (error) return avisar("No se pudo guardar el plan: " + error.message, true);
    avisar("Plan actualizado.");
    await cargarTodo();
}

/* Borrar de verdad, no solo desactivar. Lo hace eliminar_plan_cobro() en la
   base, de una vez: saca a todos del plan y borra el plan. Los cobros que ya
   salieron NO se borran (son el recibo, con su consecutivo y sus pagos); si
   se elige, los que no tienen ningún pago se anulan. */
async function borrarPlan(p) {
    const cuantos = suscripciones.filter((s) => s.plan_id === p.id).length;
    const r = await Avisos.formulario({
        titulo: "¿Borrar el plan «" + p.nombre + "»?",
        texto: (cuantos === 0 ? "Nadie está en este plan."
                : cuantos === 1 ? "Hay 1 alumno en este plan: se le saca."
                : "Hay " + cuantos + " alumnos en este plan: se les saca a todos.")
            + " Esto no se puede deshacer.\n\nLos cobros que ya salieron no se borran: son el registro de lo que pasó.",
        campos: [{
            nombre: "cobros", tipo: "select", etiqueta: "Los cobros de este plan que todavía no tienen ningún pago",
            opciones: [["dejar", "Se quedan y se siguen cobrando"], ["anular", "Se anulan"]],
        }],
        aceptar: "Borrar el plan",
        peligro: true,
    });
    if (!r) return;
    const { data, error } = await sb.rpc("eliminar_plan_cobro", { p_plan: p.id, p_anular_sin_pagos: r.cobros === "anular" });
    if (error) return avisar("No se pudo borrar el plan: " + error.message, true);
    const partes = ["Plan borrado."];
    const n = data && Number(data.suscripciones), a = data && Number(data.anulados);
    if (n) partes.push(n === 1 ? "Se sacó de él a 1 alumno." : "Se sacó de él a " + n + " alumnos.");
    if (a) partes.push(a === 1 ? "Se anuló 1 cobro sin pagos." : "Se anularon " + a + " cobros sin pagos.");
    avisar(partes.join(" "));
    await cargarTodo();
}

async function crearPlan() {
    const nombre = document.getElementById("p-nombre").value.trim();
    const monto = Number(document.getElementById("p-monto").value);
    if (!nombre) return avisar("Ponle nombre al plan.", true);
    if (!(monto >= 0)) return avisar("El monto tiene que ser un número.", true);
    const { error } = await sb.from("planes_cobro").insert({
        nombre,
        monto,
        moneda: document.getElementById("p-moneda").value,
        periodicidad: document.getElementById("p-periodicidad").value,
        descripcion: document.getElementById("p-descripcion").value.trim() || null,
        creado_por: session.user.id,
    });
    if (error) return avisar("No se pudo crear: " + error.message, true);
    document.getElementById("p-nombre").value = "";
    document.getElementById("p-monto").value = "";
    document.getElementById("p-descripcion").value = "";
    avisar("Plan creado.");
    await cargarTodo();
}

// ---------------------------------------------------------- suscripciones
/* Los marcados de las dos listas con casillas de «Quién paga qué»: los
   alumnos que se van a poner en un plan (arriba) y las suscripciones a las que
   se les aplica un cambio en grupo (abajo). Los filtros solo deciden qué se VE:
   lo marcado sigue marcado aunque la búsqueda lo esconda, y el contador dice
   cuántos van de verdad. */
const marcados = new Set();
const marcadosLista = new Set();
const cuantosTexto = (n, uno, varios) => n === 1 ? "1 " + uno : n + " " + varios;

function planesDe(studentId) {
    return suscripciones.filter((s) => s.student_id === studentId)
        .map((s) => { const p = planes.find((x) => x.id === s.plan_id); return p ? p.nombre : "Plan borrado"; });
}

function pintarListaAlumnos() {
    const caja = document.getElementById("s-alumnos");
    const texto = document.getElementById("s-buscar").value.trim().toLowerCase();
    const grupo = document.getElementById("s-grupo").value;
    const sinPlan = document.getElementById("s-sin-plan").checked;
    // Quien ya no está en la lista (se le quitó a uno de la coordinación) no
    // puede seguir contado como marcado.
    [...marcados].forEach((id) => { if (!alumnos.some((a) => a.id === id)) marcados.delete(id); });
    caja.innerHTML = "";
    const visibles = alumnos.filter((a) =>
        (!texto || (a.full_name || "").toLowerCase().includes(texto) || (a.email || "").toLowerCase().includes(texto))
        && (!grupo || (a.grupo || "") === grupo)
        && (!sinPlan || !suscripciones.some((s) => s.student_id === a.id)));
    visibles.forEach((a) => {
        const fila = el("label", "flex items-start gap-3 px-3 py-2 cursor-pointer hover:bg-brand-50 dark:hover:bg-brand-800");
        const c = el("input", CASILLA + " mt-0.5");
        c.type = "checkbox";
        c.value = a.id;
        c.checked = marcados.has(a.id);
        c.addEventListener("change", () => {
            if (c.checked) marcados.add(a.id); else marcados.delete(a.id);
            contarMarcados();
        });
        fila.appendChild(c);
        const txt = el("span", "min-w-0 text-sm");
        txt.appendChild(el("span", "block font-semibold text-brand-800 dark:text-white", a.full_name || a.email || "Sin nombre"));
        // El espacio no se ve (los dos van en bloque) pero separa el nombre del
        // detalle en lo que lee el lector de pantalla.
        txt.append(" ");
        const suyos = planesDe(a.id);
        const detalle = [a.grupo ? "Grupo " + a.grupo : "", suyos.length ? "Ya en: " + suyos.join(", ") : "Sin plan todavía"].filter(Boolean);
        txt.appendChild(el("span", "block text-xs text-brand-450 dark:text-brand-350", detalle.join(" · ")));
        fila.appendChild(txt);
        caja.appendChild(fila);
    });
    if (!visibles.length) {
        caja.appendChild(el("p", "px-3 py-4 text-sm text-center text-brand-450 dark:text-brand-350",
            alumnos.length ? "Nadie coincide con lo que buscas." : "Todavía no tienes alumnos."));
    }
    contarMarcados();
}

function contarMarcados() {
    const n = marcados.size;
    document.getElementById("s-contador").textContent = n ? cuantosTexto(n, "alumno marcado", "alumnos marcados") : "Ninguno marcado";
    document.getElementById("s-guardar").textContent = n > 1 ? "Agregar a los " + n : "Agregar";
}

function llenarGrupos() {
    const sel = document.getElementById("s-grupo");
    sel.innerHTML = "";
    const todos = el("option", null, "Todos los grupos");
    todos.value = "";
    sel.appendChild(todos);
    [...new Set(alumnos.map((a) => a.grupo).filter(Boolean))].sort((x, y) => x.localeCompare(y, "es", { numeric: true }))
        .forEach((g) => { const o = el("option", null, "Grupo " + g); o.value = g; sel.appendChild(o); });
    // Sin grupos no hay nada que filtrar: el selector solo estorbaría.
    sel.classList.toggle("hidden", sel.options.length < 2);
}

function suscripcionesVisibles() {
    const texto = document.getElementById("sl-buscar").value.trim().toLowerCase();
    const plan = document.getElementById("sl-plan").value;
    return suscripciones.filter((s) =>
        (!texto || nombreDe(s.student_id).toLowerCase().includes(texto))
        && (!plan || s.plan_id === plan));
}

function pintarSuscripciones() {
    const caja = document.getElementById("suscripciones-lista");
    caja.innerHTML = "";
    document.getElementById("suscripciones-vacio").classList.toggle("hidden", suscripciones.length > 0);
    document.getElementById("sl-herramientas").classList.toggle("hidden", suscripciones.length === 0);
    [...marcadosLista].forEach((id) => { if (!suscripciones.some((s) => s.id === id)) marcadosLista.delete(id); });
    const ordenadas = suscripcionesVisibles().sort((a, b) => nombreDe(a.student_id).localeCompare(nombreDe(b.student_id), "es"));
    ordenadas.forEach((s) => {
        const plan = planes.find((p) => p.id === s.plan_id);
        const d = el("div", "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4 flex flex-wrap items-center justify-between gap-3");
        const izq = el("div", "flex items-start gap-3 min-w-0");
        const c = el("input", CASILLA + " mt-1");
        c.type = "checkbox";
        c.value = s.id;
        c.checked = marcadosLista.has(s.id);
        c.setAttribute("aria-label", "Marcar a " + nombreDe(s.student_id) + " (" + (plan ? plan.nombre : "plan borrado") + ")");
        c.addEventListener("change", () => {
            if (c.checked) marcadosLista.add(s.id); else marcadosLista.delete(s.id);
            contarMarcadosLista();
        });
        izq.appendChild(c);
        const txt = el("div", "min-w-0");
        txt.appendChild(el("p", "font-semibold text-brand-800 dark:text-white", nombreDe(s.student_id)));
        const detalle = [plan ? plan.nombre : "Plan borrado",
                         plan ? plata(plan.monto * (1 - (Number(s.descuento_pct) || 0) / 100), plan.moneda) : "",
                         "vence el " + s.dia_cobro,
                         Number(s.descuento_pct) > 0 ? "beca " + Number(s.descuento_pct) + " %" : ""].filter(Boolean);
        txt.appendChild(el("p", "text-sm text-brand-500 dark:text-brand-300", detalle.join(" · ")));
        const fechas = ["Desde " + fecha(s.inicio)];
        if (s.pagado_hasta) {
            fechas.push("pagado hasta el " + fecha(s.pagado_hasta)
                + (s.medio_periodo === "siguiente" ? " (después, desde el periodo siguiente)" : ""));
        }
        if (s.fin) fechas.push("termina el " + fecha(s.fin));
        txt.appendChild(el("p", "text-xs text-brand-450 dark:text-brand-350", fechas.join(" · ")));
        izq.appendChild(txt);
        d.appendChild(izq);

        const acciones = el("div", "flex flex-wrap gap-2");
        const editar = el("button", BTN_CHICO + " border-brand-200 dark:border-brand-700 hover:border-accent-400 text-brand-600 dark:text-brand-300", "Editar");
        editar.type = "button";
        editar.dataset.accion = "editar-suscripcion";
        editar.setAttribute("aria-label", "Editar el plan de " + nombreDe(s.student_id));
        editar.addEventListener("click", () => editarSuscripcion(s));
        acciones.appendChild(editar);

        const btn = el("button", "text-sm font-semibold px-3 py-1.5 rounded-lg border border-brand-200 dark:border-brand-700 hover:border-red-400 text-brand-600 dark:text-brand-300 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "Dar de baja");
        btn.type = "button";
        btn.setAttribute("aria-label", "Dar de baja a " + nombreDe(s.student_id) + " de " + (plan ? plan.nombre : "este plan"));
        btn.addEventListener("click", async () => {
            if (!(await Avisos.confirmar("Los cobros ya emitidos se quedan como están.", { titulo: "¿Dar de baja a " + nombreDe(s.student_id) + " de este plan?", aceptar: "Dar de baja", peligro: true }))) return;
            const error = await darDeBaja([s]);
            if (error) return avisar("No se pudo: " + error.message, true);
            avisar("Dado de baja.");
            await cargarTodo();
        });
        acciones.appendChild(btn);
        d.appendChild(acciones);
        caja.appendChild(d);
    });
    if (suscripciones.length && !ordenadas.length) {
        caja.appendChild(el("p", "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-6 text-center text-brand-450 dark:text-brand-350 text-sm",
            "Nadie coincide con lo que buscas."));
    }
    const todos = document.getElementById("sl-todos");
    todos.checked = ordenadas.length > 0 && ordenadas.every((s) => marcadosLista.has(s.id));
    contarMarcadosLista();
}

function contarMarcadosLista() {
    const n = marcadosLista.size;
    document.getElementById("sl-contador").textContent = n ? cuantosTexto(n, "marcado", "marcados") : "";
}

/* Una suscripción que todavía no arranca (inicio en el futuro) no puede
   terminar hoy: la base exige fin >= inicio. Termina el día en que iba a
   empezar. Las fechas "AAAA-MM-DD" se comparan como texto. Las que terminan
   hoy van en UNA sola llamada; las que no arrancan, cada una con su fecha. */
async function darDeBaja(lista) {
    const hoy = hoyCR();
    const deHoy = lista.filter((s) => !(s.inicio > hoy)).map((s) => s.id);
    if (deHoy.length) {
        const { error } = await sb.from("suscripciones").update({ activa: false, fin: hoy }).in("id", deHoy);
        if (error) return error;
    }
    for (const s of lista.filter((x) => x.inicio > hoy)) {
        const { error } = await sb.from("suscripciones").update({ activa: false, fin: s.inicio }).eq("id", s.id);
        if (error) return error;
    }
    return null;
}

/* Todo lo de una suscripción se puede cambiar, y vale de acá en adelante: la
   corrida lo usa para los cobros que todavía no salieron. Lo ya emitido no
   cambia (lo corrige quien supervisa desde «Cobros», o se anula). */
async function editarSuscripcion(s) {
    const plan = planes.find((p) => p.id === s.plan_id);
    const r = await Avisos.formulario({
        titulo: "Plan de " + nombreDe(s.student_id) + (plan ? " · " + plan.nombre : ""),
        texto: "Vale para los cobros que salgan de ahora en adelante. Los que ya salieron no cambian: se corrigen o se anulan en la ficha «Cobros».",
        campos: [
            { nombre: "inicio", etiqueta: "Desde (AAAA-MM-DD)", valor: s.inicio, inputmode: "numeric" },
            { nombre: "pagado", etiqueta: "Tiene pagado hasta (opcional)", valor: s.pagado_hasta || "", inputmode: "numeric",
              ayuda: "AAAA-MM-DD, o AAAA-MM para todo ese mes. Antes de esa fecha no se le cobra nada. En blanco: nada pagado de antes." },
            { nombre: "medio", etiqueta: "Si eso termina a mitad de un periodo", tipo: "select", valor: s.medio_periodo || "proporcional",
              opciones: [["proporcional", "Se cobran solo los días que faltan de ese periodo"],
                         ["siguiente", "Se empieza a cobrar el periodo siguiente, completo"]] },
            { nombre: "fin", etiqueta: "Termina el (opcional)", valor: s.fin || "", inputmode: "numeric",
              ayuda: "AAAA-MM-DD. El último periodo que se cobra es el que empieza antes de esa fecha. En blanco: sigue." },
            { nombre: "dia", etiqueta: "Vence el día (1 al 31)", valor: String(s.dia_cobro), inputmode: "numeric" },
            { nombre: "beca", etiqueta: "Beca (%)", valor: String(Number(s.descuento_pct) || 0), inputmode: "decimal" },
        ],
        aceptar: "Guardar los cambios",
    });
    if (!r) return;
    const inicio = leerFecha(r.inicio, "inicio");
    const pagado = leerFecha(r.pagado, "fin");
    const fin = leerFecha(r.fin, "fin");
    const dia = Number(r.dia);
    const beca = Number(String(r.beca || "").replace(",", "."));
    if (!inicio) return avisar("«Desde» va como AAAA-MM-DD.", true);
    if (pagado === null) return avisar("«Tiene pagado hasta» va como AAAA-MM-DD o AAAA-MM, o en blanco.", true);
    if (fin === null) return avisar("«Termina el» va como AAAA-MM-DD, o en blanco.", true);
    if (fin && fin < inicio) return avisar("No puede terminar antes de empezar: revisa «Desde» y «Termina el».", true);
    if (!Number.isInteger(dia) || dia < 1 || dia > 31) return avisar("El día de vencimiento tiene que ser un número del 1 al 31.", true);
    if (String(r.beca || "").trim() === "" || !(beca >= 0 && beca <= 100)) return avisar("La beca tiene que ser un número del 0 al 100.", true);
    const { error } = await sb.from("suscripciones").update({
        inicio, pagado_hasta: pagado || null, medio_periodo: r.medio === "siguiente" ? "siguiente" : "proporcional",
        fin: fin || null, dia_cobro: dia, descuento_pct: beca,
    }).eq("id", s.id);
    if (error) return avisar("No se pudo guardar: " + error.message, true);
    avisar("Listo. Los cobros que salgan de ahora en adelante para " + nombreDe(s.student_id) + " ya lo toman en cuenta.");
    await cargarTodo();
}

function marcadasDeLaLista() {
    const lista = suscripciones.filter((s) => marcadosLista.has(s.id));
    if (!lista.length) avisar("Marca al menos a uno en la lista de abajo (o «Marcar todos los que se ven»).", true);
    return lista;
}

// Los cambios en grupo. Todos valen de acá en adelante: lo ya emitido no cambia.
async function cambiarEnGrupo(campo) {
    const lista = marcadasDeLaLista();
    if (!lista.length) return;
    const beca = campo === "descuento_pct";
    const valor = await Avisos.pedir(beca
        ? "La beca nueva vale para los cobros que salgan de ahora en adelante. Los que ya salieron no cambian."
        : "Del 1 al 31. En los meses que no tienen ese día, vence el último. Vale para los cobros que salgan de ahora en adelante.", {
        titulo: (beca ? "Beca para " : "Día de vencimiento para ") + cuantosTexto(lista.length, "alumno", "alumnos"),
        etiqueta: beca ? "Beca (%)" : "Vence el día",
        valor: beca ? "0" : "5",
        inputmode: "numeric",
        aceptar: beca ? "Cambiar la beca" : "Cambiar el día",
    });
    if (valor === null) return;
    const n = Number(String(valor).replace(",", "."));
    if (String(valor).trim() === "" || (beca ? !(n >= 0 && n <= 100) : !(Number.isInteger(n) && n >= 1 && n <= 31))) {
        return avisar(beca ? "La beca tiene que ser un número del 0 al 100." : "El día tiene que ser un número del 1 al 31.", true);
    }
    const { error } = await sb.from("suscripciones").update({ [campo]: n }).in("id", lista.map((s) => s.id));
    if (error) return avisar("No se pudo: " + error.message, true);
    avisar((beca ? "Beca cambiada a " + n + " %" : "Ahora vence el día " + n) + " para " + cuantosTexto(lista.length, "alumno.", "alumnos."));
    marcadosLista.clear();
    await cargarTodo();
}

async function bajaEnGrupo() {
    const lista = marcadasDeLaLista();
    if (!lista.length) return;
    const nombres = lista.slice(0, 8).map((s) => "• " + nombreDe(s.student_id)).join("\n")
        + (lista.length > 8 ? "\n… y " + (lista.length - 8) + " más" : "");
    if (!(await Avisos.confirmar(nombres + "\n\nLos cobros ya emitidos se quedan como están.", {
        titulo: "¿Dar de baja a " + cuantosTexto(lista.length, "alumno", "alumnos") + "?",
        aceptar: "Dar de baja a " + (lista.length === 1 ? "1" : "los " + lista.length), peligro: true }))) return;
    const error = await darDeBaja(lista);
    if (error) {
        avisar("No se pudo dar de baja a todos: " + error.message, true);
    } else {
        avisar(lista.length === 1 ? "Dado de baja." : "Dados de baja " + lista.length + ".");
    }
    marcadosLista.clear();
    await cargarTodo();
}

/* «El primer cobro» en las dos columnas que lee la corrida. Las tres opciones
   son lo mismo visto de otra forma: lo que ya está cubierto llega hasta
   `pagado_hasta`, y si eso cae a mitad de un periodo, `medio_periodo` dice si
   lo que queda se cobra proporcional o se espera al siguiente.
     - el periodo completo: nada cubierto (lo de siempre);
     - solo los días que quedan: cubierto hasta el día antes de «Desde»;
     - ya pagado: hasta la fecha que se escriba. */
function primerCobroElegido(inicio) {
    const como = document.getElementById("s-primero").value;
    if (como === "dias") return { pagado_hasta: diaAntes(inicio), medio_periodo: "proporcional" };
    if (como !== "pagado") return { pagado_hasta: null, medio_periodo: "proporcional" };
    const hasta = document.getElementById("s-pagado-hasta").value;
    if (!leerFecha(hasta, "fin")) return { error: "Escribe hasta qué día tiene pagado." };
    return { pagado_hasta: hasta, medio_periodo: document.getElementById("s-medio").value };
}

async function crearSuscripcion() {
    const ids = alumnos.map((a) => a.id).filter((id) => marcados.has(id));
    if (!ids.length) return avisar("Marca al menos un alumno en la lista.", true);
    // La base acepta del 1 al 31 (un 31 en abril vence el 30): se revisa acá
    // antes, para no mostrar el mensaje en inglés de la restricción.
    const diaCobro = Number(document.getElementById("s-dia").value || 5);
    if (!Number.isInteger(diaCobro) || diaCobro < 1 || diaCobro > 31) {
        return avisar("El día de vencimiento tiene que ser un número del 1 al 31.", true);
    }
    const descuento = Number(document.getElementById("s-descuento").value || 0);
    if (!(descuento >= 0 && descuento <= 100)) return avisar("La beca tiene que ser un número del 0 al 100.", true);
    const personalizado = document.getElementById("s-personalizado").checked;
    const inicio = document.getElementById("s-inicio").value || hoyCR();
    const cubierto = primerCobroElegido(inicio);
    if (cubierto.error) return avisar(cubierto.error, true);
    const fila = (studentId, planId) => ({
        student_id: studentId, plan_id: planId, inicio, dia_cobro: diaCobro,
        descuento_pct: descuento, creado_por: session.user.id,
        pagado_hasta: cubierto.pagado_hasta, medio_periodo: cubierto.medio_periodo,
    });
    let filas = [], saltados = 0, nombrePlan = "";

    if (personalizado) {
        const nombre = document.getElementById("s-manual-nombre").value.trim();
        const monto = Number(document.getElementById("s-manual-monto").value);
        if (!nombre) return avisar("Ponle un concepto al cobro.", true);
        if (!(monto >= 0)) return avisar("El monto tiene que ser un número.", true);
        /* Un plan "personalizado" entra por el mismo insert que uno del
           catálogo — generar_cobros() y cobros_resumen() no distinguen entre
           los dos, así que no hace falta ninguna tubería nueva. Lo único que
           cambia es que se crea acá, de una vez con la suscripción, y que
           pintarPlanes() y el selector de arriba lo dejan afuera: es de este
           alumno, no del catálogo de la Academia. Con varios marcados, cada
           uno lleva EL SUYO: así se le puede cambiar a uno sin tocar a los
           demás. */
        for (const studentId of ids) {
            const { data: nuevoPlan, error: errorPlan } = await sb.from("planes_cobro").insert({
                nombre, monto,
                moneda: document.getElementById("s-manual-moneda").value,
                periodicidad: "mensual",
                personalizado: true,
                creado_por: session.user.id,
            }).select().single();
            if (errorPlan) return avisar("No se pudo crear el cobro personalizado: " + errorPlan.message, true);
            filas.push(fila(studentId, nuevoPlan.id));
        }
        nombrePlan = nombre;
    } else {
        const planId = document.getElementById("s-plan").value;
        if (!planId) return avisar("Elige un plan.", true);
        const plan = planes.find((p) => p.id === planId);
        nombrePlan = plan ? plan.nombre : "";
        // Quien ya está en ESE plan se deja igual: el índice único (alumno,
        // plan) rechazaría la tanda entera por uno solo.
        const yaEstan = new Set(suscripciones.filter((s) => s.plan_id === planId).map((s) => s.student_id));
        filas = ids.filter((id) => !yaEstan.has(id)).map((id) => fila(id, planId));
        saltados = ids.length - filas.length;
        if (!filas.length) {
            return avisar(ids.length === 1 ? "Ese alumno ya está en ese plan." : "Todos los marcados ya están en ese plan.", true);
        }
    }

    const { error } = await sb.from("suscripciones").insert(filas);
    if (error) {
        return avisar(error.code === "23505"
            ? "Alguno de los marcados ya está en ese plan. Recarga la página y vuelve a intentarlo."
            : "No se pudo: " + error.message, true);
    }
    avisar("Listo: " + cuantosTexto(filas.length, "alumno", "alumnos") + " en «" + nombrePlan + "»."
        + (saltados ? " " + (saltados === 1 ? "1 ya estaba y se dejó igual." : saltados + " ya estaban y se dejaron igual.") : "")
        + " Los cobros de los periodos que correspondan salen con «Emitir los que falten» o solos mañana.");
    marcados.clear();
    document.getElementById("s-primero").value = "mes";
    document.getElementById("s-pagado-cell").classList.add("hidden");
    if (personalizado) {
        document.getElementById("s-manual-nombre").value = "";
        document.getElementById("s-manual-monto").value = "";
        document.getElementById("s-personalizado").checked = false;
        document.getElementById("s-plan-cell").classList.remove("hidden");
        document.getElementById("s-manual-cell").classList.add("hidden");
    }
    await cargarTodo();
}

/* ----------------------------------------------------------------- cobros
 *
 * EL FILTRO Y EL CORTE LOS HACE LA BASE, no el navegador. Antes esta página
 * se bajaba los cobros con un `.limit(1000)` y filtraba acá: es la misma
 * piedra de informes.html y del registro de clases —PostgREST corta la
 * respuesta a partir de cierta cantidad de filas SIN DAR NINGÚN ERROR—, y con
 * una mensualidad por alumno y por mes ese techo se cruza en un par de años
 * de academia. A partir de ahí la página habría empezado a esconder cobros en
 * silencio, y los totales de arriba (que salen de cobros_resumen(), en la
 * base) habrían dejado de cuadrar con la lista sin que nadie supiera por qué.
 *
 * Y de paso arregla lo otro que pedía esta pantalla: con trescientos recibos
 * de corrido no se encuentra ninguno. Ahora vienen de treinta en treinta,
 * AGRUPADOS POR MES con su total, el mes más nuevo abierto y los de atrás
 * cerrados — el mismo patrón del registro de clases del panel.
 */
const COBROS_POR_PAGINA = 30;
let cobrosDesde = 0;
let cobrosTotal = 0;
let cobrosPeticion = 0;      // descarta la respuesta que llega tarde
let mesesAbiertos = null;    // null = todavía no se abrió ninguno a mano

// La consulta con los filtros puestos, sin rango: la usan la lista y el CSV,
// así que los dos miran exactamente lo mismo.
function consultaCobros(conCuenta) {
    let q = sb.from("cobros_vista").select("*", conCuenta ? { count: "exact" } : undefined);
    const situacion = document.getElementById("f-situacion").value;
    const f = filtrosCobros();
    if (situacion) q = q.eq("situacion", situacion);
    if (f.desde) q = q.gte("vence", f.desde).lte("vence", f.hasta);
    if (f.alumno) q = q.eq("student_id", f.alumno);
    // PostgREST arma el `or=(...)` con comas y paréntesis: un concepto con
    // una coma rompería la consulta entera (ver js/busqueda-base.js).
    if (f.buscar) q = q.or(`concepto.ilike.%${f.buscar}%,consecutivo.ilike.%${f.buscar}%`);
    return q.order("vence", { ascending: false });
}

/* Lo que comparten la lista, el CSV y las cuentas de «quién pagó y quién
   debe»: el mes en que vence, el alumno y lo buscado. */
function filtrosCobros() {
    const mes = document.getElementById("f-mes").value;
    return {
        desde: mes ? leerFecha(mes, "inicio") : null,
        hasta: mes ? leerFecha(mes, "fin") : null,
        alumno: document.getElementById("f-alumno").value || null,
        buscar: BusquedaBase.limpiar(document.getElementById("f-buscar").value.trim()) || null,
    };
}

// «Quién pagó y quién debe»: todo lo filtrado de una vez, de mil en mil.
const cobrosEnTabla = () => document.getElementById("f-vista").value === "tabla";

async function cargarCobros(desdeCero) {
    if (desdeCero) { cobrosDesde = 0; cobros = []; mesesAbiertos = null; pintarQuienDebe(); }
    const mia = ++cobrosPeticion;
    const tanda = cobrosEnTabla() ? 1000 : COBROS_POR_PAGINA;
    do {
        const { data, error, count } = await consultaCobros(true).range(cobrosDesde, cobrosDesde + tanda - 1);
        if (mia !== cobrosPeticion) return;     // llegó tarde: el filtro ya es otro
        if (error) { avisar("No se pudieron cargar los cobros: " + error.message, true); return; }
        if (count != null) cobrosTotal = count;
        cobros = cobros.concat(data || []);
        cobrosDesde = cobros.length;
        if (!data || !data.length) break;
    } while (cobrosEnTabla() && cobros.length < cobrosTotal);
    pintarCobros();
}

/* Las cuentas de lo filtrado (cobros_quien_debe(), en la base): cuántos
   alumnos deben y cuánto, cuántos pagaron todo y cuánto entró. Los anulados
   no cuentan. */
let quienDebePeticion = 0;
async function pintarQuienDebe() {
    const caja = document.getElementById("cobros-quien-debe");
    const f = filtrosCobros();
    const mia = ++quienDebePeticion;
    const { data, error } = await sb.rpc("cobros_quien_debe",
        { p_desde: f.desde, p_hasta: f.hasta, p_alumno: f.alumno, p_buscar: f.buscar });
    if (mia !== quienDebePeticion) return;
    caja.innerHTML = "";
    const filas = error ? [] : (data || []);
    caja.hidden = !filas.length;
    if (!filas.length) return;
    const mes = document.getElementById("f-mes").value;
    caja.appendChild(el("p", "text-xs font-semibold text-brand-500 dark:text-brand-300 uppercase tracking-wide mb-2",
        mes ? "Cobros que vencen en " + nombreMes(mes) : "Todos los cobros"));
    const fila = el("div", "flex flex-wrap gap-x-8 gap-y-2");
    const dato = (numero, texto) => {
        const d = el("div");
        d.appendChild(el("p", "text-lg font-bold text-brand-800 dark:text-white", numero));
        d.appendChild(el("p", "text-xs text-brand-500 dark:text-brand-300", texto));
        fila.appendChild(d);
    };
    const uno = (n, singular, plural) => n + " " + (n === 1 ? singular : plural);
    filas.forEach((r) => {
        dato(plata(r.total_debe, r.moneda), uno(r.alumnos_deben, "alumno debe", "alumnos deben")
            + (r.vencidos ? " · " + uno(r.vencidos, "cobro vencido", "cobros vencidos") : ""));
        dato(plata(r.total_pagado, r.moneda), uno(r.alumnos_pagaron, "alumno pagó todo", "alumnos pagaron todo"));
    });
    caja.appendChild(fila);
}

function pintarCobros() {
    const caja = document.getElementById("cobros-lista");
    caja.innerHTML = "";
    document.getElementById("cobros-vacio").classList.toggle("hidden", cobros.length > 0);
    document.getElementById("cobros-cuenta").textContent = cobros.length
        ? "Mostrando " + cobros.length + " de " + cobrosTotal + (cobrosTotal === 1 ? " cobro" : " cobros")
        : "";
    document.getElementById("cobros-mas").classList.toggle("hidden", cobros.length >= cobrosTotal);
    if (cobrosEnTabla()) {
        if (cobros.length) tablaQuienDebe(cobros).forEach((n) => caja.appendChild(n));
        return;
    }

    // Agrupado por el mes en que vence, de lo más nuevo a lo más viejo. Se
    // repinta desde lo que se lleva cargado en vez de ir pegando filas: así un
    // mes partido entre dos páginas queda en un solo bloque y su total cuenta
    // bien.
    const meses = [];
    const porMes = new Map();
    cobros.forEach((c) => {
        const clave = String(c.vence || "").slice(0, 7);
        if (!porMes.has(clave)) { porMes.set(clave, []); meses.push(clave); }
        porMes.get(clave).push(c);
    });
    if (mesesAbiertos === null) mesesAbiertos = new Set(meses.slice(0, 1));

    meses.forEach((clave) => {
        const lista = porMes.get(clave);
        const bloque = el("details", "bg-white dark:bg-brand-900 rounded-2xl shadow-md overflow-hidden");
        bloque.open = mesesAbiertos.has(clave);
        bloque.addEventListener("toggle", () => {
            if (bloque.open) mesesAbiertos.add(clave); else mesesAbiertos.delete(clave);
        });
        const resumen = el("summary", "cursor-pointer px-4 py-3 flex flex-wrap items-center justify-between gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400");
        resumen.appendChild(el("span", "font-semibold text-brand-800 dark:text-white", mesLargo(clave)));
        // Lo pendiente del mes, por moneda: sumar colones con dólares daría un
        // número que no significa nada, igual que en las tarjetas de arriba.
        const porMoneda = {};
        lista.forEach((c) => {
            if (c.situacion === "anulado") return;
            porMoneda[c.moneda] = (porMoneda[c.moneda] || 0) + Number(c.saldo || 0);
        });
        const pendiente = Object.entries(porMoneda).filter(([, v]) => v > 0)
            .map(([m, v]) => plata(v, m)).join(" + ");
        resumen.appendChild(el("span", "text-xs text-brand-450 dark:text-brand-350",
            lista.length + (lista.length === 1 ? " cobro" : " cobros") + (pendiente ? " · " + pendiente + " sin pagar" : " · todo al día")));
        bloque.appendChild(resumen);
        const dentro = el("div", "px-4 pb-4 space-y-3");
        lista.forEach((c) => dentro.appendChild(tarjetaCobro(c, true)));
        bloque.appendChild(dentro);
        caja.appendChild(bloque);
    });
}

/* «Quién pagó y quién debe»: dos tablas, primero quien debe (lo vencido
   arriba, por días de atraso) y después quien pagó. Cada fila con lo que se
   cobra, cuánto pagó y cuánto falta; quien debe trae «Registrar pago», el
   mismo de las tarjetas. Los anulados van aparte, al final, si se piden. */
function tablaQuienDebe(lista) {
    const deben = lista.filter((c) => c.situacion !== "anulado" && Number(c.saldo) > 0)
        .sort((a, b) => (b.dias_atraso || 0) - (a.dias_atraso || 0) || nombreDe(a.student_id).localeCompare(nombreDe(b.student_id), "es"));
    const pagaron = lista.filter((c) => c.situacion !== "anulado" && !(Number(c.saldo) > 0))
        .sort((a, b) => nombreDe(a.student_id).localeCompare(nombreDe(b.student_id), "es"));
    const anulados = lista.filter((c) => c.situacion === "anulado");
    const bloques = [];
    const bloque = (titulo, filas, conPagar) => {
        if (!filas.length) return;
        const marco = el("section", "quien-debe bg-white dark:bg-brand-900 rounded-2xl shadow-md overflow-x-auto");
        marco.appendChild(el("h3", "px-4 pt-3 font-semibold text-brand-800 dark:text-white", titulo + " (" + filas.length + ")"));
        const t = el("table", "w-full text-sm");
        const cab = el("tr", "text-left text-xs uppercase tracking-wide text-brand-500 dark:text-brand-300 border-b border-brand-100 dark:border-brand-800");
        ["Alumno", "Qué se cobra", "Vence", "Monto", "Pagó", "Falta", "Situación", ""].forEach((x, i) => {
            const th = el("th", "px-3 py-2 font-semibold" + (i >= 3 && i <= 5 ? " text-right" : ""), x);
            th.scope = "col";
            cab.appendChild(th);
        });
        const thead = el("thead");
        thead.appendChild(cab);
        t.appendChild(thead);
        const cuerpo = el("tbody");
        filas.forEach((c) => {
            const tr = el("tr", "cobro-fila border-b border-brand-100 dark:border-brand-800 last:border-0 align-top text-brand-700 dark:text-brand-200");
            tr.dataset.id = c.id;
            const quien = el("th", "px-3 py-2 font-semibold text-left", nombreDe(c.student_id));
            quien.scope = "row";
            tr.appendChild(quien);
            const celda = (texto, clase) => { const td = el("td", "px-3 py-2 " + (clase || ""), texto); tr.appendChild(td); return td; };
            celda(c.concepto);
            celda(fecha(c.vence), "whitespace-nowrap");
            celda(plata(c.monto, c.moneda), "text-right whitespace-nowrap");
            celda(plata(c.pagado, c.moneda), "text-right whitespace-nowrap");
            celda(Number(c.saldo) > 0 && c.situacion !== "anulado" ? plata(c.saldo, c.moneda) : "—", "text-right whitespace-nowrap font-semibold");
            const s = SITUACION[c.situacion] || SITUACION.pendiente;
            const est = celda("");
            est.appendChild(el("span", "inline-block px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap " + s.clase, s.texto));
            if (c.dias_atraso > 0) est.appendChild(el("p", "text-xs mt-1", c.dias_atraso + (c.dias_atraso === 1 ? " día de atraso" : " días de atraso")));
            const acc = celda("");
            if (conPagar) {
                const pagar = el("button", "bg-accent-500 hover:bg-accent-600 text-brand-900 font-semibold px-3 py-1.5 rounded-lg text-sm whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "💵 Registrar pago");
                pagar.type = "button";
                pagar.addEventListener("click", () => registrarPago(c));
                acc.appendChild(pagar);
            }
            cuerpo.appendChild(tr);
        });
        t.appendChild(cuerpo);
        marco.appendChild(t);
        bloques.push(marco);
    };
    bloque("Deben", deben, true);
    bloque("Pagaron", pagaron, false);
    bloque("Anulados", anulados, false);
    return bloques;
}

function mesLargo(clave) {
    if (!clave) return "Sin fecha";
    const [a, m] = clave.split("-");
    const nombre = HoraCR.fecha(a + "-" + m + "-01", { month: "long", year: "numeric" });
    return nombre.charAt(0).toUpperCase() + nombre.slice(1);
}

/* `conBotones` distingue los dos sitios donde se pinta un cobro, y no solo por
   los botones: en la ficha de coordinación va DENTRO del bloque de su mes, que
   ya es una tarjeta blanca, así que ahí lleva borde y no fondo — una caja
   blanca con sombra dentro de otra se lee como un error de maqueta. En «Mis
   pagos» va suelta y sí es una tarjeta. */
function tarjetaCobro(c, conBotones) {
    const s = SITUACION[c.situacion] || SITUACION.pendiente;
    const d = el("div", "cobro-fila p-4 rounded-xl " + (conBotones
        ? "border border-brand-100 dark:border-brand-800"
        : "bg-white dark:bg-brand-900 rounded-2xl shadow-md"));
    const fila = el("div", "flex flex-wrap items-start justify-between gap-3");

    const izq = el("div", "min-w-0");
    const linea = el("p", "font-semibold text-brand-800 dark:text-white");
    linea.append(c.concepto + " ");
    linea.appendChild(el("span", "ml-1 inline-block px-2 py-0.5 rounded-full text-xs font-semibold " + s.clase, s.texto));
    izq.appendChild(linea);
    if (conBotones) izq.appendChild(el("p", "text-sm text-brand-500 dark:text-brand-300", nombreDe(c.student_id)));
    const pie = [c.consecutivo];
    /* Lo que cubre: siempre en los de un plan; en uno suelto (una inscripción)
       solo si se le dijo un periodo, porque si no su «periodo» es el día en
       que se pagó y no cubre nada. */
    if (c.suscripcion_id || c.periodo_inicio !== c.periodo_fin) pie.push("cubre " + periodoTexto(c.periodo_inicio, c.periodo_fin));
    pie.push("vence el " + fecha(c.vence));
    if (c.dias_atraso > 0) pie.push(c.dias_atraso + (c.dias_atraso === 1 ? " día de atraso" : " días de atraso"));
    if (Number(c.pagado) > 0 && Number(c.saldo) > 0) pie.push("abonado " + plata(c.pagado, c.moneda));
    izq.appendChild(el("p", "text-xs text-brand-450 dark:text-brand-350 mt-1", pie.join(" · ")));
    fila.appendChild(izq);

    const der = el("div", "text-right");
    der.appendChild(el("p", "text-lg font-bold text-brand-800 dark:text-white", plata(c.monto, c.moneda)));
    if (Number(c.saldo) > 0 && c.situacion !== "anulado") {
        der.appendChild(el("p", "text-xs text-brand-450 dark:text-brand-350", "faltan " + plata(c.saldo, c.moneda)));
    }
    fila.appendChild(der);
    d.appendChild(fila);

    const conPago = conBotones && c.situacion !== "anulado" && Number(c.saldo) > 0;
    /* Quien supervisa (o administra) corrige lo ya emitido: el concepto, el
       monto o el vencimiento, y vuelve a abrir uno anulado. La base lo exige
       (trigger cobros_corrige_supervision); quien coordina solo anula. */
    const conCorregir = conBotones && corrige;
    if (conPago || conCorregir) {
        const botones = el("div", "flex flex-wrap gap-2 mt-3 pt-3 border-t border-brand-100 dark:border-brand-800");
        d.appendChild(botones);
        if (conCorregir && c.situacion === "anulado") {
            botones.appendChild(boton("Reactivar", BTN_RECIBO_SUAVE, () => reactivarCobro(c)));
            return d;
        }
        if (conCorregir) botones.appendChild(boton("Corregir", BTN_RECIBO_SUAVE, () => corregirCobro(c)));
        if (!conPago) return d;
        const pagar = el("button", "bg-accent-500 hover:bg-accent-600 text-brand-900 font-semibold px-3 py-1.5 rounded-lg text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "💵 Registrar pago");
        pagar.type = "button";
        pagar.addEventListener("click", () => registrarPago(c));
        botones.appendChild(pagar);

        const anular = el("button", "border border-brand-200 dark:border-brand-700 hover:border-red-400 text-brand-600 dark:text-brand-300 font-semibold px-3 py-1.5 rounded-lg text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "Anular");
        anular.type = "button";
        anular.addEventListener("click", () => anularCobro(c));
        botones.appendChild(anular);
    }
    return d;
}

async function registrarPago(c) {
    // Los tres datos en un solo formulario (antes eran tres prompt() seguidos,
    // y el método había que escribirlo sin equivocarse).
    const r = await Avisos.formulario({
        titulo: "Registrar un pago",
        texto: "Faltan " + plata(c.saldo, c.moneda) + ".",
        aceptar: "Registrar el pago",
        campos: [
            { nombre: "monto", etiqueta: "¿Cuánto entró?", valor: String(c.saldo), inputmode: "decimal" },
            { nombre: "metodo", etiqueta: "¿Cómo pagó?", tipo: "select", valor: "sinpe",
              opciones: Object.entries(METODOS) },
            { nombre: "referencia", etiqueta: "Número de comprobante o referencia (opcional)", valor: "" },
            { nombre: "fecha", etiqueta: "Fecha del pago (AAAA-MM-DD)", valor: hoyCR(), inputmode: "numeric" },
        ],
    });
    if (r === null) return;
    const monto = Number(String(r.monto).replace(/[^\d.]/g, ""));
    if (!(monto > 0)) return avisar("Ese monto no es un número.", true);
    const metodo = String(r.metodo || "").trim().toLowerCase();
    if (!METODOS[metodo]) return avisar("Método desconocido. Usa sinpe, transferencia, efectivo, tarjeta u otro.", true);
    const referencia = String(r.referencia || "").trim() || null;
    const fechaPago = String(r.fecha || "").trim() || hoyCR();
    if (!fechaValida(fechaPago)) return avisar("La fecha va como AAAA-MM-DD, por ejemplo " + hoyCR() + ".", true);
    if (fechaPago > hoyCR()) return avisar("La fecha del pago no puede ser en el futuro.", true);

    /* El pago lo escribe registrar_pago(), que en la misma transacción le da
       su recibo con el número de la academia: un pago sin recibo no puede
       existir (ya no hay permiso para insertar en `pagos` directo). */
    const { data, error } = await sb.rpc("registrar_pago", {
        p_pagos: [{ cobro_id: c.id, monto }], p_metodo: metodo, p_referencia: referencia, p_nota: null, p_fecha: fechaPago,
    });
    if (error) return avisar("No se pudo registrar: " + error.message, true);
    await cargarTodo();
    await trasRegistrarPago(data);
}

/* El periodo (de qué día a qué día cubre) se corrige como lo demás. En un
   cobro de un plan es lo que la corrida diaria mira para no volver a cobrar
   esos días: alargarlo hasta diciembre hace que noviembre y diciembre ya no se
   emitan, y si dentro de un periodo quedan días sin cubrir, la corrida los
   cobra aparte según lo que diga la suscripción (proporcional o nada). Que
   dos cobros vigentes del mismo plan no cubran el mismo día lo impide la base. */
async function corregirCobro(c) {
    const deUnPlan = !!c.suscripcion_id;
    const r = await Avisos.formulario({
        titulo: "Corregir el cobro " + c.consecutivo,
        texto: "Vale solo para este cobro. El monto no puede quedar por debajo de lo que ya se pagó."
            + (deUnPlan ? "\n\nEl periodo dice qué días cubre: esos días ya no se vuelven a cobrar. Si dentro del mes quedan días sin cubrir, "
                + "la corrida diaria los cobra aparte (proporcional), salvo que el plan del alumno diga que se espere al mes siguiente." : ""),
        campos: [
            { nombre: "concepto", etiqueta: "Concepto", valor: c.concepto },
            { nombre: "monto", etiqueta: "Monto (" + (c.moneda === "USD" ? "$" : "₡") + ")", valor: String(c.monto), inputmode: "decimal" },
            { nombre: "desde", etiqueta: "Cubre desde", valor: c.periodo_inicio, inputmode: "numeric",
              ayuda: "AAAA-MM-DD para un día exacto, o AAAA-MM para empezar el primer día de ese mes." },
            { nombre: "hasta", etiqueta: "Cubre hasta", valor: c.periodo_fin, inputmode: "numeric",
              ayuda: "AAAA-MM-DD, o AAAA-MM para terminar el último día de ese mes." },
            { nombre: "vence", etiqueta: "Vence (AAAA-MM-DD)", valor: c.vence, inputmode: "numeric" },
        ],
        aceptar: "Guardar los cambios",
    });
    if (!r) return;
    let concepto = String(r.concepto || "").trim();
    const monto = Number(String(r.monto || "").replace(",", "."));
    const vence = String(r.vence || "").trim();
    const desde = leerFecha(r.desde, "inicio");
    const hasta = leerFecha(r.hasta, "fin");
    if (!concepto) return avisar("El cobro necesita un concepto.", true);
    if (String(r.monto || "").trim() === "" || !(monto >= 0)) return avisar("El monto tiene que ser un número (0 o más).", true);
    if (monto < Number(c.pagado)) return avisar("Ya se pagaron " + plata(c.pagado, c.moneda) + ": el monto no puede quedar por debajo.", true);
    if (!desde || !hasta) return avisar("El periodo va como AAAA-MM-DD (un día) o AAAA-MM (el mes entero), por ejemplo 2026-10.", true);
    if (hasta < desde) return avisar("El periodo termina antes de empezar: revisa las dos fechas.", true);
    if (!fechaValida(vence)) return avisar("El vencimiento va como AAAA-MM-DD.", true);

    const cambio = { concepto, monto, vence };
    const otroPeriodo = desde !== c.periodo_inicio || hasta !== c.periodo_fin;
    if (otroPeriodo) {
        cambio.periodo_inicio = desde;
        cambio.periodo_fin = hasta;
        /* Si el concepto no se tocó y dice el periodo (lo que va después del
           último « · », como en «Mensualidad · octubre 2026»), se cambia por
           el periodo nuevo: si no, el recibo diría octubre y cubriría otra
           cosa. El texto lo arma la base (rango_es), el mismo de la corrida. */
        const corte = c.concepto.lastIndexOf(" · ");
        if (concepto === c.concepto && corte > 0) {
            const { data: rango } = await sb.rpc("rango_es", { p_desde: desde, p_hasta: hasta });
            if (rango) concepto = cambio.concepto = c.concepto.slice(0, corte) + " · " + rango;
        }
    }
    const { error } = await sb.from("cobros").update(cambio).eq("id", c.id);
    if (error) return avisar("No se pudo corregir: " + errorDeCobro(error), true);
    avisar("Cobro " + c.consecutivo + " corregido." + (otroPeriodo ? " Ahora cubre " + periodoTexto(desde, hasta) + ": «" + concepto + "»." : ""));
    await cargarTodo();
}

async function reactivarCobro(c) {
    if (!(await Avisos.confirmar("Vuelve a contar como pendiente, con su monto y su vencimiento.", {
        titulo: "¿Reactivar el cobro " + c.consecutivo + "?", aceptar: "Reactivar el cobro" }))) return;
    const { error } = await sb.from("cobros").update({ estado: "emitido", anulado_motivo: null }).eq("id", c.id);
    if (error) return avisar("No se pudo reactivar: " + errorDeCobro(error), true);
    avisar("Cobro " + c.consecutivo + " reactivado.");
    await cargarTodo();
}

async function anularCobro(c) {
    const motivo = await Avisos.pedir("Queda apuntado junto al cobro.", { titulo: "Anular este cobro", etiqueta: "¿Por qué se anula?", valor: "", aceptar: "Anular el cobro" });
    if (motivo === null) return;
    const { error } = await sb.from("cobros")
        .update({ estado: "anulado", anulado_motivo: motivo.trim() || null }).eq("id", c.id);
    if (error) return avisar("No se pudo anular: " + error.message, true);
    avisar("Cobro anulado.");
    await cargarTodo();
}

// -------------------------------------------------------------- morosidad
async function pintarMorosos() {
    const caja = document.getElementById("morosos-lista");
    caja.innerHTML = "";
    const { data, error } = await traerTodo(() => sb.rpc("cobros_morosos").order("dias_atraso", { ascending: false }).order("student_id"));
    if (error) { caja.appendChild(el("p", "text-sm text-red-500", "No se pudo cargar: " + error.message)); return; }
    const lista = data || [];
    document.getElementById("morosos-vacio").classList.toggle("hidden", lista.length > 0);
    lista.forEach((m) => {
        const d = el("div", "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4 flex flex-wrap items-center justify-between gap-3");
        const izq = el("div");
        izq.appendChild(el("p", "font-semibold text-brand-800 dark:text-white", m.alumno));
        izq.appendChild(el("p", "text-sm text-red-600 dark:text-red-400",
            plata(m.deuda, m.moneda) + " · " + m.cobros + (Number(m.cobros) === 1 ? " cobro" : " cobros")
            + " · " + m.dias_atraso + (Number(m.dias_atraso) === 1 ? " día" : " días") + " de atraso"));
        izq.appendChild(el("p", "text-xs text-brand-450 dark:text-brand-350",
            (m.grupo ? m.grupo + " · " : "")
            + (m.correo ? "se le avisa a " + m.correo : "⚠️ sin correo al que avisarle")
            + " · el más viejo vencía el " + fecha(m.vence_mas_viejo)));
        d.appendChild(izq);

        const botones = el("div", "flex flex-wrap gap-2");
        /* Si el correo está mal, el momento de darse cuenta es este: viendo
           que alguien lleva 40 días de atraso al lado de la dirección a la que
           le estuvimos escribiendo. Lleva a la ficha donde se corrige, con el
           alumno ya elegido, en vez de obligar a buscarlo otra vez. */
        const corregir = el("button", "border border-brand-200 dark:border-brand-700 hover:border-accent-400 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "✉️ Revisar su correo");
        corregir.type = "button";
        corregir.addEventListener("click", () => {
            document.getElementById("c-alumno").value = m.student_id;
            mostrarFicha("contacto");
            pintarCorreos();
        });
        botones.appendChild(corregir);

        const btn = el("button", "bg-accent-500 hover:bg-accent-600 text-brand-900 font-semibold px-3 py-1.5 rounded-lg text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "📧 Recordar ahora");
        btn.type = "button";
        btn.addEventListener("click", async () => {
            btn.disabled = true; btn.textContent = "Mandando…";
            try {
                const r = await llamarCobros({ action: "recordar_ahora", student_id: m.student_id });
                avisar("Recordatorio mandado a: " + (r.correos || []).join(", "));
            } catch (err) {
                avisar("No se pudo mandar: " + err.message, true);
            }
            btn.disabled = false; btn.textContent = "📧 Recordar ahora";
        });
        botones.appendChild(btn);
        d.appendChild(botones);
        caja.appendChild(d);
    });
}

// ------------------------------------------ recordatorios programados
const ESTADO_PROGRAMADO = {
    pendiente: { texto: "Pendiente", clase: "bg-brand-100 text-brand-700 dark:bg-brand-800 dark:text-brand-200" },
    enviado:   { texto: "Enviado",   clase: "bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-200" },
    cancelado: { texto: "Cancelado", clase: "bg-brand-100 text-brand-450 dark:bg-brand-800 dark:text-brand-350" },
};

function fechaHora(iso) {
    return new Date(iso).toLocaleString("es-CR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Costa_Rica" });
}

async function cargarRecordatoriosProgramados() {
    const sel = document.getElementById("rp-alumno");
    if (sel && !sel.options.length) {
        sel.innerHTML = '<option value="">— Elige —</option>'
            + alumnos.map((a) => `<option value="${a.id}">${(a.full_name || a.email || "Sin nombre").replace(/[<>&"]/g, "")}</option>`).join("");
    }
    const caja = document.getElementById("rp-lista");
    const { data, error } = await sb.from("cobros_recordatorios_programados")
        .select("*").order("programado_para", { ascending: true });
    caja.innerHTML = "";
    if (error) { caja.appendChild(el("p", "text-sm text-red-500", "No se pudo cargar: " + error.message)); return; }
    const lista = data || [];
    document.getElementById("rp-vacio").classList.toggle("hidden", lista.length > 0);
    lista.forEach((r) => {
        const d = el("div", "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4 flex flex-wrap items-center justify-between gap-3");
        const izq = el("div");
        const linea = el("p", "font-semibold text-brand-800 dark:text-white");
        linea.append(nombreDe(r.student_id) + " · " + fechaHora(r.programado_para) + " ");
        const s = ESTADO_PROGRAMADO[r.estado] || ESTADO_PROGRAMADO.pendiente;
        linea.appendChild(el("span", "inline-block px-2 py-0.5 rounded-full text-xs font-semibold " + s.clase, s.texto));
        izq.appendChild(linea);
        if (r.correos && r.correos.length) {
            izq.appendChild(el("p", "text-xs text-brand-450 dark:text-brand-350 mt-1", "a: " + r.correos.join(", ")));
        }
        if (r.nota) izq.appendChild(el("p", "text-xs text-brand-450 dark:text-brand-350 mt-1", r.nota));
        d.appendChild(izq);

        if (r.estado === "pendiente") {
            const cancelar = el("button", "border border-brand-200 dark:border-brand-700 hover:border-red-400 text-brand-600 dark:text-brand-300 font-semibold px-3 py-1.5 rounded-lg text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "Cancelar");
            cancelar.type = "button";
            cancelar.addEventListener("click", async () => {
                const { error } = await sb.from("cobros_recordatorios_programados").update({ estado: "cancelado" }).eq("id", r.id);
                if (error) return avisar("No se pudo cancelar: " + error.message, true);
                avisar("Recordatorio cancelado.");
                cargarRecordatoriosProgramados();
            });
            d.appendChild(cancelar);
        }
        caja.appendChild(d);
    });
}

async function programarRecordatorio() {
    const studentId = document.getElementById("rp-alumno").value;
    const cuando = document.getElementById("rp-cuando").value;
    if (!studentId) return avisar("Elige un alumno.", true);
    if (!cuando) return avisar("Elige el día y la hora.", true);
    const momento = HoraCR.desdeCampo(cuando);   // lo escrito es hora de Costa Rica
    if (isNaN(momento.getTime())) return avisar("Esa fecha no es válida.", true);
    if (momento.getTime() <= Date.now()) return avisar("Elige un momento que todavía no haya pasado.", true);

    const texto = document.getElementById("rp-correos").value.trim();
    const correos = texto ? texto.split(",").map((x) => x.trim()).filter(Boolean) : null;
    if (correos && correos.some((c) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c))) {
        return avisar("Alguno de esos correos no parece un correo.", true);
    }

    const { error } = await sb.from("cobros_recordatorios_programados").insert({
        student_id: studentId, programado_para: momento.toISOString(), correos, creado_por: session.user.id,
    });
    // El índice único de la base: ese alumno ya tiene uno pendiente a esa hora.
    if (error && error.code === "23505") return avisar("Ya hay un recordatorio pendiente para ese alumno a esa misma hora.", true);
    if (error) return avisar("No se pudo programar: " + error.message, true);
    avisar("Recordatorio programado para " + fechaHora(momento.toISOString()) + ".");
    document.getElementById("rp-correos").value = "";
    document.getElementById("rp-cuando").value = "";
    await cargarRecordatoriosProgramados();
}

/* El token se pide fresco en cada llamada, no del `session` que se guardó al
   cargar la página: ese access_token vence a la hora y sb lo renueva por
   dentro sin que la variable se entere. Con el viejo, la función contestaba
   «Token inválido» (al ver un recibo con la página abierta un rato). Igual
   que llamarInformes() en js/informes.js. */
async function tokenFresco() {
    const { data } = await sb.auth.getSession();
    if (!data.session) { window.location.href = "login.html"; throw new Error("La sesión se cerró: vuelve a entrar."); }
    session = data.session;
    return data.session.access_token;
}

async function llamarCobros(cuerpo) {
    const token = await tokenFresco();
    const res = await fetch(FUNCION_COBROS, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`,
            "apikey": window.SUPABASE_ANON_KEY,
        },
        body: JSON.stringify(cuerpo),
    });
    const datos = await res.json().catch(() => ({}));
    if (!res.ok || datos.error) throw new Error(datos.error || `El servidor respondió ${res.status}`);
    return datos;
}

// -------------------------------------------------------------------- CSV
async function bajarCsv() {
    /* Baja lo que cumple el FILTRO, no lo que se alcanzó a pintar: quien
       filtró por "vencidos" quiere los vencidos, no los treinta primeros. Se
       pide de mil en mil hasta que llega una página corta, como en Informes:
       pedirlo de un tiro cruzaría el mismo techo de PostgREST que esta página
       acaba de dejar de cruzar. */
    const lista = [];
    for (let desde = 0; ; desde += 1000) {
        const { data, error } = await consultaCobros(false).range(desde, desde + 999);
        if (error) return avisar("No se pudo bajar: " + error.message, true);
        lista.push(...(data || []));
        if (!data || data.length < 1000) break;
    }
    if (!lista.length) return avisar("No hay nada que bajar con ese filtro.", true);
    const cols = ["Consecutivo", "Alumno", "Concepto", "Periodo", "Monto", "Pagado", "Saldo", "Moneda", "Vence", "Situación", "Días de atraso"];
    const filas = lista.map((c) => [
        c.consecutivo, nombreDe(c.student_id), c.concepto,
        c.periodo_inicio + " a " + c.periodo_fin,
        c.monto, c.pagado, c.saldo, c.moneda, c.vence,
        (SITUACION[c.situacion] || {}).texto || c.situacion, c.dias_atraso,
    ]);
    const escapar = (v) => {
        const t = String(v == null ? "" : v);
        return /[;"\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    };
    // Punto y coma y BOM: es lo que Excel en español abre de un doble clic.
    // Con coma, Excel mete la fila entera en la columna A.
    const texto = "﻿" + [cols, ...filas].map((f) => f.map(escapar).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([texto], { type: "text/csv;charset=utf-8;" }));
    a.download = "cobros-" + hoyCR() + ".csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ------------------------------------------------------- vista del alumno
/* El número de la academia del alumno (academias.whatsapp) o, si no tiene,
   el general de consultas que pone quien coordina: lo decide la base,
   mi_whatsapp_de_contacto(), igual que en el aviso de acceso
   (js/acceso-vigente.js). Si esa pregunta falla se lee el general. Si no hay
   ninguno, la línea entera no se pinta en vez de ofrecer un enlace muerto. */
function enlaceWhatsapp(numero) {
    const digitos = String(numero || "").replace(/\D/g, "");
    if (!digitos) return "";
    return "https://wa.me/" + (digitos.length === 8 ? "506" + digitos : digitos);
}

/* «50684554870» (así lo guarda la ficha de la academia) → «+506 8455-4870».
   Lo que no es un número de Costa Rica se deja como venía. */
function telefonoLegible(numero) {
    const t = String(numero || "").trim();
    const d = t.replace(/\D/g, "");
    const local = d.length === 8 ? d : (d.length === 11 && d.startsWith("506") ? d.slice(3) : null);
    return local ? "+506 " + local.slice(0, 4) + "-" + local.slice(4) : t;
}

async function pintarContactoAlumno() {
    let numero = null;
    try {
        const r = await sb.rpc("mi_whatsapp_de_contacto");
        if (!r.error && typeof r.data === "string" && r.data.trim()) numero = r.data;
    } catch (e) { }
    if (!numero) {
        const { data } = await sb.from("ajustes_academia")
            .select("valor").eq("clave", "whatsapp_consultas").maybeSingle();
        numero = data?.valor || null;
    }
    const enlace = enlaceWhatsapp(numero);
    if (!enlace) return;
    const a = document.getElementById("alumno-wa");
    a.href = enlace;
    a.textContent = telefonoLegible(numero);
    document.getElementById("alumno-contacto").hidden = false;
}

async function vistaAlumno() {
    await pintarContactoAlumno();
    // «Mis pagos» son los de quien entra, aunque la RLS le deje ver más.
    const { data, error } = await sb.from("cobros_vista").select("*").eq("student_id", session.user.id).order("vence", { ascending: false });
    const caja = document.getElementById("alumno-lista");
    if (error) {
        caja.appendChild(el("p", "text-sm text-red-500", "No se pudieron cargar tus cobros: " + error.message));
        return;
    }
    const lista = data || [];
    document.getElementById("alumno-vacio").classList.toggle("hidden", lista.length > 0);
    const debe = lista.filter((c) => c.situacion === "pendiente" || c.situacion === "vencido");
    const saldo = document.getElementById("alumno-saldo");
    if (debe.length) {
        const moneda = debe[0].moneda;
        const total = debe.filter((c) => c.moneda === moneda).reduce((s, c) => s + Number(c.saldo), 0);
        const hayVencido = debe.some((c) => c.situacion === "vencido");
        const d = el("div", "rounded-2xl p-5 " + (hayVencido
            ? "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-100"
            : "bg-white dark:bg-brand-900 shadow-md"));
        d.appendChild(el("p", "text-2xl font-bold", plata(total, moneda)));
        d.appendChild(el("p", "text-sm mt-1", hayVencido ? "pendiente, con algo ya vencido" : "pendiente de pago"));
        saldo.appendChild(d);
    } else if (lista.length) {
        const d = el("div", "rounded-2xl p-5 bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100");
        d.appendChild(el("p", "text-lg font-bold", "Estás al día. 🎉"));
        saldo.appendChild(d);
    }
    lista.forEach((c) => caja.appendChild(tarjetaCobro(c, false)));
    await recibosDelAlumno();
}


/* ------------------------------------------------------------- contacto
 *
 * Dos cosas que se rompen exactamente igual de calladas: el número al que las
 * familias escriben y el correo al que les escribimos. Ninguna de las dos da
 * un error cuando está mal — el correo sale, rebota, y nadie se entera hasta
 * que alguien pregunta por qué no le avisaron.
 */
let contactoCargado = false;

async function cargarContacto() {
    if (contactoCargado) return;
    const { data, error } = await sb.from("ajustes_academia")
        .select("valor, actualizado_at").eq("clave", "whatsapp_consultas").maybeSingle();
    const estado = document.getElementById("wa-estado");
    if (error) {
        estado.textContent = "No se pudo leer el número guardado: " + error.message;
        return;
    }
    contactoCargado = true;
    document.getElementById("wa-numero").value = data?.valor || "";
    estado.textContent = data?.valor
        ? "Ahora mismo los correos a las familias salen con este número."
        : "No hay ninguno puesto: los correos salen pidiéndoles que respondan el correo.";
}

async function guardarWhatsapp() {
    const boton = document.getElementById("wa-guardar");
    const estado = document.getElementById("wa-estado");
    const valor = document.getElementById("wa-numero").value.trim();
    /* Se comprueba que tenga dígitos suficientes para ser un teléfono: un
       enlace de WhatsApp armado con tres dígitos abre un chat con un número
       que no existe, y eso se ve como un enlace perfecto. Vacío sí se acepta,
       y quiere decir "no pongan ninguno". */
    const digitos = valor.replace(/\D/g, "");
    if (valor && digitos.length < 8) {
        estado.textContent = "Eso no parece un celular. Escríbelo con su código de país, por ejemplo +506 8309-2291.";
        return;
    }
    boton.disabled = true; boton.textContent = "Guardando…";
    const { error } = await sb.from("ajustes_academia")
        .upsert({ clave: "whatsapp_consultas", valor: valor || null }, { onConflict: "clave" });
    boton.disabled = false; boton.textContent = "Guardar";
    if (error) { estado.textContent = "No se pudo guardar: " + error.message; return; }
    estado.textContent = valor
        ? "Guardado. De aquí en adelante los correos a las familias salen con " + valor + "."
        : "Guardado sin número: los correos salen pidiéndoles que respondan el correo.";
    avisar("Número de consultas guardado.");
}

/* Cuándo salen los tres avisos automáticos de morosidad — vale para TODA la
 * Academia, guardado en ajustes_academia junto al número de WhatsApp de
 * consultas. cobros-recordatorios los lee en cada corrida (parametrosAvisos())
 * con lo de siempre (3 / 1 / 15) si la fila no existe o trae algo raro, así
 * que un ajuste mal guardado nunca rompe la tanda — como mucho, no cambia
 * nada.
 */
let avisosCargados = false;

async function cargarParametrosAvisos() {
    if (avisosCargados) return;
    const { data, error } = await sb.from("ajustes_academia")
        .select("clave, valor").in("clave", ["cobros_dias_antes", "cobros_dias_vencido", "cobros_dias_moroso"]);
    const estado = document.getElementById("av-estado");
    if (error) {
        estado.textContent = "No se pudieron leer los ajustes: " + error.message;
        return;
    }
    avisosCargados = true;
    const porClave = {};
    for (const r of data || []) porClave[r.clave] = r.valor;
    document.getElementById("av-antes").value = porClave.cobros_dias_antes ?? 3;
    document.getElementById("av-vencido").value = porClave.cobros_dias_vencido ?? 1;
    document.getElementById("av-moroso").value = porClave.cobros_dias_moroso ?? 15;
}

async function guardarParametrosAvisos() {
    const boton = document.getElementById("av-guardar");
    const estado = document.getElementById("av-estado");
    const antes = Number(document.getElementById("av-antes").value);
    const vencido = Number(document.getElementById("av-vencido").value);
    const moroso = Number(document.getElementById("av-moroso").value);
    if (!(antes >= 0)) { estado.textContent = "Los días antes de vencer tienen que ser 0 o más."; return; }
    if (!(vencido >= 1)) { estado.textContent = "El de «vencido» tiene que ser al día siguiente o después (1 o más)."; return; }
    if (!(moroso > vencido)) { estado.textContent = "El de «moroso» tiene que caer después que el de «vencido»."; return; }

    boton.disabled = true; boton.textContent = "Guardando…";
    const { error } = await sb.from("ajustes_academia").upsert([
        { clave: "cobros_dias_antes", valor: String(antes) },
        { clave: "cobros_dias_vencido", valor: String(vencido) },
        { clave: "cobros_dias_moroso", valor: String(moroso) },
    ], { onConflict: "clave" });
    boton.disabled = false; boton.textContent = "Guardar";
    if (error) { estado.textContent = "No se pudo guardar: " + error.message; return; }
    estado.textContent = "Guardado. La próxima corrida de la tanda ya sale con estos números.";
    avisar("Días de aviso actualizados.");
}

/* Qué dice el correo de cobro: el asunto y el mensaje de cada uno de los tres
 * avisos y el «Cómo pagar», en ajustes_academia como los días de arriba. Lo
 * que se deja en blanco se guarda vacío y sale con el texto de fábrica; ese
 * texto no está copiado aquí: lo manda cobros-recordatorios junto con la vista
 * previa, que arma la MISMA función que manda el correo.
 */
const TIPOS_AVISO = ["proximo", "vencido", "moroso"];
const CLAVES_TEXTOS = ["cobros_como_pagar",
    ...TIPOS_AVISO.flatMap((t) => ["cobros_asunto_" + t, "cobros_mensaje_" + t])];
let textosCargados = false;

function campoDeClave(clave) {
    if (clave === "cobros_como_pagar") return document.getElementById("tx-como-pagar");
    const [, que, tipo] = clave.split("_");
    return document.getElementById("tx-" + que + "-" + tipo);
}

function textosEscritos() {
    const t = { asunto: {}, mensaje: {}, comoPagar: document.getElementById("tx-como-pagar").value.trim() || null };
    TIPOS_AVISO.forEach((tipo) => {
        t.asunto[tipo] = document.getElementById("tx-asunto-" + tipo).value.trim() || null;
        t.mensaje[tipo] = document.getElementById("tx-mensaje-" + tipo).value.trim() || null;
    });
    return t;
}

async function cargarTextosCorreo() {
    if (textosCargados) return;
    const estado = document.getElementById("tx-estado");
    const { data, error } = await sb.from("ajustes_academia").select("clave, valor").in("clave", CLAVES_TEXTOS);
    if (error) { estado.textContent = "No se pudieron leer los textos guardados: " + error.message; return; }
    textosCargados = true;
    for (const r of data || []) campoDeClave(r.clave).value = r.valor || "";
    // Los de fábrica van de guía dentro de cada casilla vacía.
    try {
        const r = await llamarCobros({ action: "muestra", tipo: "proximo" });
        const f = r.de_fabrica || {};
        document.getElementById("tx-como-pagar").placeholder = f.comoPagar || "";
        TIPOS_AVISO.forEach((tipo) => {
            document.getElementById("tx-asunto-" + tipo).placeholder = (f.asunto || {})[tipo] || "";
            document.getElementById("tx-mensaje-" + tipo).placeholder = (f.mensaje || {})[tipo] || "";
        });
    } catch (e) { /* Sin guía no se pierde nada: en blanco sigue siendo «el de fábrica». */ }
}

async function guardarTextosCorreo() {
    const boton = document.getElementById("tx-guardar");
    const estado = document.getElementById("tx-estado");
    const filas = CLAVES_TEXTOS.map((clave) => ({ clave, valor: campoDeClave(clave).value.trim() || null }));
    boton.disabled = true; boton.textContent = "Guardando…";
    const { error } = await sb.from("ajustes_academia").upsert(filas, { onConflict: "clave" });
    boton.disabled = false; boton.textContent = "Guardar los textos";
    if (error) { estado.textContent = "No se pudo guardar: " + error.message; return; }
    estado.textContent = "Guardado. Los próximos correos de cobro ya salen con estos textos.";
    avisar("Textos del correo de cobro guardados.");
}

async function verMuestraCorreo(boton) {
    const tipo = boton.dataset.tipo;
    const estado = document.getElementById("tx-estado");
    const antes = boton.innerHTML; // es el del HTML, con su emoji escondido del lector
    boton.disabled = true; boton.textContent = "Armando…";
    try {
        const r = await llamarCobros({ action: "muestra", tipo, textos: textosEscritos() });
        document.getElementById("tx-previa-asunto").textContent = "Asunto: " + r.asunto;
        const caja = document.getElementById("tx-previa");
        /* El marco se crea recién aquí, no en el HTML: un <iframe sandbox>
           vacío en la página es un marco más donde corre lo que se le inyecte
           a cada marco (y sin allow-same-origin, eso falla). Sin permisos a
           propósito: el correo es HTML sin scripts y no tiene nada que hacer. */
        let marco = document.getElementById("tx-previa-marco");
        if (!marco) {
            marco = document.createElement("iframe");
            marco.id = "tx-previa-marco";
            marco.title = "Vista previa del correo de cobro";
            marco.setAttribute("sandbox", "");
            marco.className = "w-full h-[36rem] rounded-xl border border-brand-200 dark:border-brand-700 bg-white";
            caja.appendChild(marco);
        }
        marco.srcdoc = r.html;
        caja.hidden = false;
        estado.textContent = "Vista previa con un cobro de ejemplo. Todavía no se ha guardado nada.";
        caja.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch (err) {
        estado.textContent = "No se pudo armar la vista previa: " + err.message;
    }
    boton.disabled = false; boton.innerHTML = antes;
}

async function llamarCorreos(cuerpo) {
    const token = await tokenFresco();
    const res = await fetch(FUNCION_CORREOS, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`,
            "apikey": window.SUPABASE_ANON_KEY,
        },
        body: JSON.stringify(cuerpo),
    });
    const datos = await res.json().catch(() => ({}));
    if (!res.ok || datos.error) throw new Error(datos.error || `El servidor respondió ${res.status}`);
    return datos;
}

async function pintarCorreos() {
    const panel = document.getElementById("c-panel");
    panel.innerHTML = "";
    const alumnoId = document.getElementById("c-alumno").value;
    if (!alumnoId) return;
    panel.appendChild(el("p", "text-sm text-brand-450 dark:text-brand-350", "Cargando…"));
    let datos;
    try { datos = await llamarCorreos({ action: "ver", alumno_id: alumnoId }); }
    catch (err) { panel.innerHTML = ""; panel.appendChild(el("p", "text-sm text-red-500", "No se pudo: " + err.message)); return; }
    dibujarCorreos(panel, alumnoId, datos);
}

/* Una fila por correo, y cada una dice A QUÉ SIRVE ese correo antes que qué
   es. Quien viene a corregir no está pensando en tablas, está pensando "el
   informe le llega a la mamá y está mal escrito". */
function dibujarCorreos(panel, alumnoId, datos) {
    panel.innerHTML = "";

    const rehacer = (nuevos) => dibujarCorreos(panel, alumnoId, nuevos);
    const caja = (titulo, explica) => {
        const d = el("div", "border border-brand-100 dark:border-brand-800 rounded-xl p-4 mb-3");
        d.appendChild(el("p", "font-semibold text-brand-800 dark:text-white text-sm", titulo));
        if (explica) d.appendChild(el("p", "text-xs text-brand-450 dark:text-brand-350 mb-3", explica));
        return d;
    };
    const campo = (valor, etiqueta, ancho) => {
        const i = document.createElement("input");
        i.type = "text";
        i.value = valor || "";
        i.setAttribute("aria-label", etiqueta);
        i.className = (ancho || "flex-1 min-w-[12rem]") + " bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
        return i;
    };
    const boton = (texto, clase) => {
        const b = el("button", (clase || "bg-accent-500 hover:bg-accent-600 text-brand-900") + " font-semibold px-3 py-2 rounded-lg text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", texto);
        b.type = "button";
        return b;
    };
    const mandar = async (cuerpo, b, dicho) => {
        const antes = b.textContent;
        b.disabled = true; b.textContent = "Guardando…";
        try {
            const nuevos = await llamarCorreos({ ...cuerpo, alumno_id: alumnoId });
            avisar(dicho);
            rehacer(nuevos);
        } catch (err) {
            b.disabled = false; b.textContent = antes;
            avisar(err.message, true);
        }
    };

    // ---- 1. con qué entra ----
    const cuenta = caja("Con qué entra a la Academia",
        datos.cuenta.es_usuario
            ? "Entra con un usuario de la Academia, que no recibe correo: todo lo suyo va al correo de la casa."
            : "Es su correo y su llave para iniciar sesión. Cambiarlo cambia con qué entra.");
    const filaCuenta = el("div", "flex flex-wrap gap-2");
    const correoCuenta = campo(datos.cuenta.email, "Correo de la cuenta");
    filaCuenta.appendChild(correoCuenta);
    const guardarCuenta = boton("Corregir");
    guardarCuenta.addEventListener("click", () => mandar(
        { action: "cuenta", email: correoCuenta.value },
        guardarCuenta, "Listo: ahora entra con " + correoCuenta.value.trim() + "."));
    filaCuenta.appendChild(guardarCuenta);
    cuenta.appendChild(filaCuenta);
    if (!datos.cuenta.es_usuario) {
        const sinBuzon = boton("No tiene correo propio", "border border-brand-200 dark:border-brand-700 text-brand-600 dark:text-brand-200");
        sinBuzon.addEventListener("click", () => mandar(
            { action: "cuenta", sin_correo: true },
            sinBuzon, "Listo: ahora entra con un usuario de la Academia. Díselo a la familia."));
        cuenta.appendChild(el("p", "text-xs text-brand-450 dark:text-brand-350 mt-2",
            "Si el correo era de la mamá o el papá y hay otro hermano con el mismo, aquí se le arma un usuario propio:"));
        cuenta.appendChild(sinBuzon);
    }
    panel.appendChild(cuenta);

    // ---- 2. a dónde va el informe de la casa ----
    const casa = caja("A dónde le llega el informe de la casa",
        "Las personas encargadas. Pueden ser varias, y cada una con su frecuencia.");
    (datos.encargados || []).forEach((e) => {
        const fila = el("div", "flex flex-wrap gap-2 mb-2");
        const nombre = campo(e.nombre, "Nombre de la persona encargada", "w-40");
        const correo = campo(e.email, "Correo de la persona encargada");
        fila.append(nombre, correo);
        const guardar = boton("Corregir");
        guardar.addEventListener("click", () => mandar(
            { action: "encargado_guardar", encargado_id: e.id, email: correo.value, nombre: nombre.value, frecuencia: e.frecuencia, activo: e.activo },
            guardar, "Corregido: el informe va ahora a " + correo.value.trim() + "."));
        fila.appendChild(guardar);
        const quitar = boton("Quitar", "border border-brand-200 dark:border-brand-700 text-red-600 dark:text-red-400");
        quitar.dataset.confirmar = "no";
        quitar.addEventListener("click", () => {
            if (quitar.dataset.confirmar === "no") {
                quitar.dataset.confirmar = "si"; quitar.textContent = "¿Seguro?"; return;
            }
            mandar({ action: "encargado_quitar", encargado_id: e.id }, quitar, "Quitado. Ya no le llega el informe.");
        });
        fila.appendChild(quitar);
        casa.appendChild(fila);
        if (!e.activo) casa.appendChild(el("p", "text-xs text-brand-450 dark:text-brand-350 mb-2", "· Está apagado: no le llega nada."));
    });
    const filaNueva = el("div", "flex flex-wrap gap-2 mt-2 pt-2 border-t border-brand-100 dark:border-brand-800");
    const nombreNuevo = campo("", "Nombre de la persona encargada nueva", "w-40");
    const correoNuevo = campo("", "Correo de la persona encargada nueva");
    filaNueva.append(nombreNuevo, correoNuevo);
    const agregar = boton("Agregar");
    agregar.addEventListener("click", () => mandar(
        { action: "encargado_guardar", email: correoNuevo.value, nombre: nombreNuevo.value },
        agregar, "Agregado: también le llega a " + correoNuevo.value.trim() + "."));
    filaNueva.appendChild(agregar);
    casa.appendChild(filaNueva);
    panel.appendChild(casa);

    // ---- 3. a dónde va el cobro ----
    const cobro = caja("A dónde le llega el cobro",
        "Solo si hace falta que sea OTRO correo. Mientras esté vacío, el aviso de cobro va a donde va el informe.");
    cobro.appendChild(el("p", "text-xs text-brand-500 dark:text-brand-300 mb-3",
        "Hoy le llega a: " + (datos.correo_cobro_efectivo || "ningún correo — no hay forma de avisarle")));
    const filaCobro = el("div", "flex flex-wrap gap-2");
    const nombreCobro = campo(datos.cobro ? datos.cobro.nombre : "", "Nombre de quien paga", "w-40");
    const correoCobro = campo(datos.cobro ? datos.cobro.email : "", "Correo para el cobro");
    filaCobro.append(nombreCobro, correoCobro);
    const guardarCobro = boton("Usar solo este");
    guardarCobro.addEventListener("click", () => mandar(
        { action: "cobro_guardar", email: correoCobro.value, nombre: nombreCobro.value },
        guardarCobro, "Listo: los cobros de este alumno van solo a " + correoCobro.value.trim() + "."));
    filaCobro.appendChild(guardarCobro);
    if (datos.cobro) {
        const quitarCobro = boton("Volver a lo de siempre", "border border-brand-200 dark:border-brand-700 text-brand-600 dark:text-brand-200");
        quitarCobro.addEventListener("click", () => mandar(
            { action: "cobro_quitar" }, quitarCobro, "Listo: vuelve a ir a donde va el informe."));
        filaCobro.appendChild(quitarCobro);
    }
    cobro.appendChild(filaCobro);
    panel.appendChild(cobro);
}

// ------------------------------------------------------------------ fichas
const FICHAS = ["cobros", "recibos", "morosidad", "suscripciones", "planes", "contacto"];

function mostrarFicha(cual) {
    if (!FICHAS.includes(cual)) cual = "cobros";
    FICHAS.forEach((f) => {
        document.getElementById("ficha-" + f).classList.toggle("hidden", f !== cual);
    });
    // Se recuerda cuál quedó abierta, como las pestañas de la clase en vivo:
    // registrar un pago recarga la página entera y volver siempre a «Cobros»
    // obliga a buscar otra vez dónde se estaba.
    try { localStorage.setItem("cobros_ficha", cual); } catch (e) {}
    if (cual === "contacto") cargarContacto();
    if (cual === "recibos") llenarPagoAdelantado();
    if (cual === "morosidad") { cargarParametrosAvisos(); cargarTextosCorreo(); }
    document.querySelectorAll(".ficha-btn").forEach((b) => {
        const activa = b.dataset.ficha === cual;
        b.setAttribute("aria-selected", activa ? "true" : "false");
        b.className = "ficha-btn px-4 py-2.5 text-sm font-semibold rounded-t-lg " + (activa
            ? "bg-white dark:bg-brand-900 text-brand-800 dark:text-white border-b-2 border-accent-500"
            : "text-brand-500 dark:text-brand-300 hover:text-brand-800 dark:hover:text-white");
    });
}

// ---------------------------------------------------------------- arranque
async function init() {
    const { data } = await sb.auth.getSession();
    session = data.session;
    if (!session) {
        document.getElementById("loading").classList.add("hidden");
        document.getElementById("denegado").classList.remove("hidden");
        return;
    }
    const { data: p, error: errPerfil } = await sb.from("profiles").select("*").eq("id", session.user.id).maybeSingle();
    /* Sin el perfil no se sabe si la cuenta coordina: seguir abría «Mis pagos»
       a quien administra, con la suma de los cobros de otros como si fueran
       suyos. Mejor decir que falló. */
    if (errPerfil) {
        document.getElementById("loading").classList.add("hidden");
        avisar("No se pudo cargar tu cuenta: " + errPerfil.message + ". Recarga la página.", true);
        return;
    }
    perfil = p;
    coordina = !!(perfil && (perfil.es_coordinador || perfil.es_supervisor || perfil.is_admin));
    corrige = !!(perfil && (perfil.es_supervisor || perfil.is_admin));

    if (!coordina) {
        document.getElementById("loading").classList.add("hidden");
        /* Quien da clase no ve NADA de cobros: ni los de la Academia ni un
           "Mis pagos" vacío. A una cuenta de profesora no se le cobra, así que
           esa lista en blanco se lee como una página rota — y el panel ya no
           le ofrece la tarjeta. Quien coordina llega por el otro camino. */
        if (perfil && perfil.role === "profesor") {
            document.getElementById("no-es-tuyo").classList.remove("hidden");
            return;
        }
        await vistaAlumno();
        document.getElementById("vista-alumno").classList.remove("hidden");
        return;
    }

    // Quien supervisa su academia pudo haberle apagado esta función: se dice
    // quién, en vez de enseñar una página vacía (la base la cierra igual).
    await FuncionesCoordinacion.cargar(sb);
    if (!FuncionesCoordinacion.puede("cobros")) {
        const aqui = document.getElementById("loading");
        aqui.classList.remove("hidden");
        FuncionesCoordinacion.aviso(aqui, "cobros");
        return;
    }
    // Los alumnos que uno ve: la misma función de Informes, así que el filtro
    // de quién sale es el de la RLS y no está escrito dos veces.
    const { data: gente, error: errGente } = await traerTodo(() => sb.rpc("informes_resumen_alumnos").order("id"));
    /* Sin este corte, un error dejaba los selectores de alumno vacíos (o con
       solo los primeros mil, si fallaba la segunda página) y la página se veía
       normal: nadie se enteraba de que faltaba gente. */
    if (errGente) {
        avisar("No se pudo cargar la lista de alumnos: " + errGente.message + ". Recarga la página.", true);
    }
    alumnos = (gente || []).map((a) => ({ id: a.student_id || a.id, full_name: a.full_name, email: a.email, grupo: a.grupo || "" }))
        .sort((a, b) => (a.full_name || "").localeCompare(b.full_name || "", "es"));
    const opciones = (vacio) => '<option value="">' + vacio + "</option>"
        + alumnos.map((a) => `<option value="${a.id}">${(a.full_name || a.email || "Sin nombre").replace(/[<>&"]/g, "")}</option>`).join("");
    document.getElementById("f-alumno").innerHTML = opciones("Todos");
    llenarGrupos();
    document.getElementById("c-alumno").innerHTML = opciones("— Elige —");
    document.getElementById("rc-alumno").innerHTML = opciones("Todos");
    pintarQuienEntrega();
    // Quien revisa los recibos llega desde «Lo urgente» a lo que le falta.
    if (corrige && location.hash === "#recibos") document.getElementById("rc-estado").value = "sin-entregar";
    document.getElementById("s-inicio").value = hoyCR();

    try {
        await cargarTodo();
    } catch (err) {
        document.getElementById("loading").textContent = "No se pudieron cargar los cobros: " + (err.message || err);
        return;
    }

    document.getElementById("loading").classList.add("hidden");
    document.getElementById("app").classList.remove("hidden");
    let ultima = "cobros";
    try { ultima = localStorage.getItem("cobros_ficha") || "cobros"; } catch (e) {}
    if (location.hash === "#recibos") ultima = "recibos";
    mostrarFicha(ultima);
    await Promise.all([cargarRecibos(true), cargarPrefijos()]);
}

document.querySelectorAll(".ficha-btn").forEach((b) => b.addEventListener("click", () => mostrarFicha(b.dataset.ficha)));
/* Mientras guarda, el botón no se puede volver a apretar: con un cobro
   personalizado cada clic crea SU PROPIO plan, así que un doble clic dejaba
   dos planes y dos suscripciones, y el índice único (alumno, plan) no lo ve.
   Lo mismo con el plan suelto (dos planes iguales en el catálogo) y con el
   recordatorio programado (dos filas: la familia recibía DOS correos). */
function unaVezPorClic(id, accion) {
    document.getElementById(id).addEventListener("click", async (ev) => {
        const btn = ev.currentTarget;
        if (btn.disabled) return;
        btn.disabled = true;
        try { await accion(); } finally { btn.disabled = false; }
    });
}
unaVezPorClic("p-guardar", crearPlan);
unaVezPorClic("s-guardar", crearSuscripcion);
["s-buscar", "s-grupo", "s-sin-plan"].forEach((id) => {
    document.getElementById(id).addEventListener(id === "s-buscar" ? "input" : "change", pintarListaAlumnos);
});
document.getElementById("s-marcar").addEventListener("click", () => {
    document.querySelectorAll("#s-alumnos input[type=checkbox]").forEach((c) => { c.checked = true; marcados.add(c.value); });
    contarMarcados();
});
document.getElementById("s-desmarcar").addEventListener("click", () => {
    marcados.clear();
    document.querySelectorAll("#s-alumnos input[type=checkbox]").forEach((c) => { c.checked = false; });
    contarMarcados();
});
document.getElementById("sl-buscar").addEventListener("input", pintarSuscripciones);
document.getElementById("sl-plan").addEventListener("change", pintarSuscripciones);
document.getElementById("sl-todos").addEventListener("change", (e) => {
    suscripcionesVisibles().forEach((s) => { if (e.target.checked) marcadosLista.add(s.id); else marcadosLista.delete(s.id); });
    pintarSuscripciones();
});
document.getElementById("sl-beca").addEventListener("click", () => cambiarEnGrupo("descuento_pct"));
document.getElementById("sl-dia").addEventListener("click", () => cambiarEnGrupo("dia_cobro"));
document.getElementById("sl-baja").addEventListener("click", bajaEnGrupo);
document.getElementById("s-personalizado").addEventListener("change", (e) => {
    document.getElementById("s-plan-cell").classList.toggle("hidden", e.target.checked);
    document.getElementById("s-manual-cell").classList.toggle("hidden", !e.target.checked);
});
document.getElementById("s-primero").addEventListener("change", (e) => {
    document.getElementById("s-pagado-cell").classList.toggle("hidden", e.target.value !== "pagado");
});
unaVezPorClic("rp-guardar", programarRecordatorio);
llenarMeses("f-mes");
document.getElementById("f-situacion").addEventListener("change", () => cargarCobros(true));
["f-mes", "f-vista"].forEach((id) => document.getElementById(id).addEventListener("change", () => cargarCobros(true)));
document.getElementById("f-alumno").addEventListener("change", () => cargarCobros(true));
// Al escribir se espera un momento: una consulta por letra sería una consulta
// por letra, y la que llegue tarde ya la descarta cargarCobros().
let temporizadorBuscar = null;
document.getElementById("f-buscar").addEventListener("input", () => {
    clearTimeout(temporizadorBuscar);
    temporizadorBuscar = setTimeout(() => cargarCobros(true), 300);
});
document.getElementById("cobros-mas").addEventListener("click", () => cargarCobros(false));
document.getElementById("csv-btn").addEventListener("click", bajarCsv);
document.getElementById("wa-guardar").addEventListener("click", guardarWhatsapp);
document.getElementById("av-guardar").addEventListener("click", guardarParametrosAvisos);
document.getElementById("tx-guardar").addEventListener("click", guardarTextosCorreo);
document.querySelectorAll(".tx-muestra").forEach((b) => b.addEventListener("click", () => verMuestraCorreo(b)));
document.getElementById("c-alumno").addEventListener("change", pintarCorreos);
engancharRecibos();
document.getElementById("generar-btn").addEventListener("click", async () => {
    const btn = document.getElementById("generar-btn");
    btn.disabled = true; btn.textContent = "Emitiendo…";
    const { data, error } = await sb.rpc("generar_cobros");
    btn.disabled = false; btn.textContent = "⚙️ Emitir los que falten";
    if (error) return avisar("No se pudo: " + error.message, true);
    avisar(data ? "Se emitieron " + data + (data === 1 ? " cobro." : " cobros.") : "No faltaba ninguno: ya estaban todos emitidos.");
    if (data) await cargarTodo();
});
init();
    
/*! rev bfb5bbb0d2d82f9f */
