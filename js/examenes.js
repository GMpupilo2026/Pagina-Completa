/* El código de examenes.html.

   Vivía escrito dentro de la página, en un <script> de 35 KB. Se mudó acá
   tal cual, sin tocar una línea (herramientas/mudar-script.py): así el
   navegador lo guarda en caché aparte, y es un paso hacia sacar
   'unsafe-inline' de la CSP. Es un script clásico cargado en el mismo lugar
   donde estaba el bloque: corre en el mismo orden y sus let/const de arriba
   siguen siendo globales. Ver «El código de las páginas sale del HTML» en
   docs/decisiones/sitio-e-infraestructura.md. */

/* Exámenes: una página para dos públicos, como informes.html y tareas.html.
 *
 * El profesor arma el examen —sobre qué, cuántas preguntas, con qué
 * dificultad y cuánto tiempo—, lo manda, ve la nota de cada quien y abre
 * el informe detallado para repasarlo o mandarlo a la casa.
 * El alumno ve lo que le pusieron y entra a rendirlo.
 *
 * Lo que NO pasa acá:
 *
 *  - Las preguntas no se inventan: salen de los bancos ya verificados,
 *    vía js/examen-banco.js, que separa lo que el alumno ve de la
 *    respuesta. La respuesta viaja a una columna que el alumno no puede
 *    leer.
 *  - La nota no se calcula acá: la calcula cerrar_examen() ponderando
 *    por dificultad. Esta página pinta lo que vino.
 *  - El mínimo de "un minuto por pregunta" se avisa acá pero lo hace
 *    cumplir crear_examen(): un mínimo que solo comprueba el navegador
 *    se salta desde la consola.
 *  - El tiempo recomendado no lo inventa esta página ni lo pide a
 *    ninguna IA —este sitio no usa ninguna—: lo calcula
 *    ExamenBanco.minutosRecomendados() sobre las preguntas que de
 *    verdad le tocaron al examen, que son las mismas que se mandan.
 *  - El aviso al celular no lo manda esta página: sale de dos triggers
 *    (avisar_examen_asignado al mandarlo, avisar_examen_reabierto al
 *    volver a abrirlo), igual que el de las tareas. Mandarlo desde acá
 *    lo dejaría atado a que la pestaña siga abierta.
 */
let session = null, profile = null, puedeExaminar = false;
let alumnosDisponibles = [];
let cursosCatalogo = [];
let informeActual = null;

function $(id) { return document.getElementById(id); }
function escapeHtml(t) { const d = document.createElement("div"); d.textContent = t == null ? "" : String(t); return d.innerHTML.replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
function fecha(iso) {
  return new Date(iso).toLocaleString("es-CR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Costa_Rica" });
}

async function init() {
  const { data } = await sb.auth.getSession();
  session = data.session;
  if (!session) { location.href = "login.html?next=examenes.html"; return; }

  const { data: p } = await sb.from("profiles").select("*").eq("id", session.user.id).single();
  profile = p;
  puedeExaminar = !!profile && (profile.role === "profesor" || profile.is_admin);

  $("subtitulo").textContent = puedeExaminar
    ? "Arma el examen, mándalo y mira cómo le fue a cada quien, pregunta por pregunta."
    : "Lo que tu profe te puso. Se hace de una sola vez y con reloj.";

  if (puedeExaminar) {
    $("vista-profesor").classList.remove("hidden");
    await cargarAlumnos();
    marcarAlumnoDeLaDireccion();
    cursosCatalogo = await MaterialPlataforma.cursos();
    await volumenesMtfQuePuedeBajar();
    $("e-agregar-bloque").addEventListener("click", () => {
      bloques.push(bloqueNuevo());
      pintarBloques();
      refrescarMedida();
    });
    ["e-tiempo-reco", "e-tiempo-mio"].forEach((id) =>
      $(id).addEventListener("change", () => aplicarTiempo(refrescarPrevision())));
    $("e-salidas").addEventListener("change", notaDeSalidas);
    $("form-examen").addEventListener("submit", ponerExamen);
    bloques = [bloqueNuevo()];
    pintarBloques();
    refrescarMedida();
    await cargarPuestos();
  } else {
    $("vista-alumno").classList.remove("hidden");
    await cargarMios();
  }
  /* Un profesor que además estudia con otro: sus exámenes de alumno, debajo. */
  if (puedeExaminar && !profile.is_admin && window.AlumnosMios && await AlumnosMios.estudioConAlguien(sb)) {
    $("vista-alumno").classList.remove("hidden");
    $("alumno-tambien").classList.remove("hidden");
    await cargarMios();
  }

  $("inf-cerrar").addEventListener("click", () => $("dlg-informe").close());
  $("inf-imprimir").addEventListener("click", () => window.print());
  $("inf-encargado").addEventListener("click", mandarALaCasa);

  $("loading").classList.add("hidden");
  $("app").classList.remove("hidden");
  /* «Lo urgente» del panel trae acá con #puestos. La página estaba oculta
     cuando el navegador buscó el ancla, así que se baja ahora. */
  if (location.hash === "#puestos" && !$("vista-profesor").classList.contains("hidden")) {
    $("puestos").scrollIntoView({ block: "start" });
    $("puestos").focus({ preventScroll: true });
  }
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
/* ---------------- Profesor: armar ---------------- */
async function cargarAlumnos() {
  const { data, error } = await traerTodo(() => sb.from("profiles").select("id, full_name, email").eq("role", "alumno").order("full_name").order("id"));
  /* Con un error, «Todavía no tienes alumnos» mentía (o salían solo los
     primeros mil, si falló la segunda página): se dice que falló. */
  if (error) Avisos.avisar("No se pudo cargar la lista completa de alumnos: " + error.message + ". Recarga la página.", { tipo: "error" });
  alumnosDisponibles = window.AlumnosMios ? await AlumnosMios.sumarProfesores(sb, data || []) : (data || []);
  const cont = $("lista-alumnos");
  cont.innerHTML = "";
  $("sin-alumnos").classList.toggle("hidden", !!alumnosDisponibles.length || !!error);
  alumnosDisponibles.forEach((a) => {
    const label = document.createElement("label");
    label.className = "flex items-center gap-2 text-sm px-2 py-1 rounded hover:bg-white dark:hover:bg-brand-900 cursor-pointer";
    label.innerHTML = `<input type="checkbox" value="${a.id}" class="rounded border-brand-300 text-accent-500 focus:ring-accent-400 alumno-check"><span>${escapeHtml(a.full_name || a.email)}</span>`;
    cont.appendChild(label);
  });
  // El selector de subgrupos se monta una sola vez, encima de la lista: es la
  // misma pieza que usa Tareas, para que elegir "los del martes" se haga igual
  // en las dos pantallas donde se manda algo.
  if (window.SubgruposMarcar) SubgruposMarcar.montar({ sb, antesDe: cont, casillas: ".alumno-check" });
}

/* Desde el informe de un alumno («Con este alumno», js/informes.js):
   `?alumno=<id>` lo deja marcado, como en Tareas. Un id que no es de la lista
   no marca nada: lo que se puede mandar lo sigue decidiendo la base. */
function marcarAlumnoDeLaDireccion() {
  const id = new URLSearchParams(location.search).get("alumno");
  if (!id) return;
  const check = document.querySelector('.alumno-check[value="' + CSS.escape(id) + '"]');
  if (!check) return;
  check.checked = true;
  check.closest("label").scrollIntoView({ block: "nearest" });
}

/* ---------------- Los bloques de preguntas ----------------

   Un examen se arma sumando bloques, como los renglones de una tarea:
   "10 de finales + 5 de reglamento + ejecutar la italiana" es UN examen.
   Antes salía de una sola fuente, así que para medir dos cosas había que
   poner dos exámenes — y el alumno recibía dos relojes y dos notas de lo
   que para el profesor era una sola prueba.

   La base ya lo aguantaba: `crear_examen()` recibe las preguntas en un
   arreglo y no le importa de dónde salió cada una. Lo que había que
   cambiar era esta pantalla. */

const FUENTES = [
  { valor: "curso",     texto: "Un curso" },
  { valor: "areas",     texto: "Áreas sueltas" },
  { valor: "linea",     texto: "Ejecutar una apertura o defensa" },
  { valor: "arbitraje", texto: "Reglamento (arbitraje)" },
  { valor: "libro",     texto: "Libro «Ponte a prueba»" },
  { valor: "tactica",   texto: "Táctica de Entrenamiento (por tema)" },
  { valor: "mide-tu-fuerza", texto: "Libro «Mide tu fuerza» (tests por tema)" },
];

/* «Mide tu fuerza» son diez volúmenes, y cada uno es su propio material:
   el worker sirve material/<producto>/banco.js solo a quien puede bajar ESE
   volumen. Al abrir la página se le pregunta a la base cuáles (la misma
   puede_bajar() del candado) y la fuente se ofrece si hay alguno; los
   bancos, 250 KB cada uno, se bajan recién al elegirla. */
let volumenesMtf = [];
async function volumenesMtfQuePuedeBajar() {
  const vols = Array.from({ length: ExamenBanco.MTF_VOLUMENES }, (_, i) => i + 1);
  const respuestas = await Promise.all(vols.map((v) =>
    sb.rpc("puede_bajar", { p_producto: ExamenBanco.productoMtf(v), p_basta_acceso: false })
      .then((r) => !r.error && r.data === true, () => false)));
  volumenesMtf = vols.filter((v, i) => respuestas[i]);
}

/* El libro se ofrece solo si su banco cargó: vive en material/ponte-a-prueba/,
   y el worker se lo sirve únicamente a quien puede bajar ese material
   (administración, quien lo compró o con quien se compartió). A los demás el
   archivo les contesta 403 y la opción no aparece. */
function fuentesDisponibles() {
  const conLibro = Array.isArray(window.LIBRO_EXAMEN_ITEMS) && window.LIBRO_EXAMEN_ITEMS.length > 0;
  return FUENTES.filter((f) => (f.valor !== "libro" || conLibro) &&
    (f.valor !== "mide-tu-fuerza" || volumenesMtf.length > 0));
}

let bloques = [];
let seqBloque = 0;

/* El banco de arbitraje (387 KB, 200 preguntas) se pide recién cuando un
   bloque elige «Reglamento (arbitraje)»: casi ningún examen lo usa y antes lo
   bajaba cada visita a esta página. El del libro sí va en el HTML: que cargue
   o no (el worker se lo niega a quien no lo compró) es lo que decide si la
   opción aparece. */
let pidiendoArbitraje = null;
function cargarBancoArbitraje() {
  if (Array.isArray(window.ARBITRAJE_ITEMS)) return Promise.resolve();
  if (!pidiendoArbitraje) {
    pidiendoArbitraje = new Promise((ok, mal) => {
      const s = document.createElement("script");
      s.src = "js/arbitraje-items.js";
      s.onload = () => (Array.isArray(window.ARBITRAJE_ITEMS) ? ok() : mal(new Error("el banco vino vacío")));
      s.onerror = () => { pidiendoArbitraje = null; mal(new Error("no se pudo bajar el banco")); };
      document.head.appendChild(s);
    });
  }
  return pidiendoArbitraje;
}

function bloqueNuevo() {
  return { id: ++seqBloque, fuente: "curso", cual: "", areas: [], cantidad: 10, difMin: 1, difMax: 5 };
}

const CAMPO = "w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
const ETIQUETA = "block text-xs font-semibold text-brand-500 dark:text-brand-300 uppercase tracking-wide mb-1";

function opcionesDeCual(b) {
  if (b.fuente === "curso") {
    const conPreguntas = ExamenBanco.cursosConPreguntas();
    return cursosCatalogo.filter((c) => conPreguntas.includes(c.slug))
      .map((c) => ({ valor: c.slug, texto: c.label }));
  }
  if (b.fuente === "libro") {
    const n = (window.LIBRO_EXAMEN && window.LIBRO_EXAMEN.PRUEBAS) || 0;
    return [{ valor: "", texto: "Las seis pruebas" }].concat(
      Array.from({ length: n }, (_, i) => ({ valor: String(i + 1), texto: "Prueba " + (i + 1) })));
  }
  if (b.fuente === "tactica") return ExamenBanco.temasDeTactica();
  if (b.fuente === "mide-tu-fuerza") return ExamenBanco.testsDeMideTuFuerza();
  if (b.fuente === "linea") {
    return ((window.AperturasLineas && window.AperturasLineas.LINEAS) || []).map((l) => ({
      valor: l.id,
      texto: l.nombre + (l.apertura ? " — " + l.apertura : "") + (l.color === "w" ? " (blancas)" : " (negras)"),
    }));
  }
  return [];
}

function opcionesDelBloque(b) {
  return {
    fuente: b.fuente,
    curso: b.fuente === "curso" ? b.cual : null,
    linea_id: b.fuente === "linea" ? b.cual : null,
    prueba: b.fuente === "libro" ? b.cual : null,
    tema: b.fuente === "tactica" ? b.cual : null,
    mtf: b.fuente === "mide-tu-fuerza" ? b.cual : null,
    areas: b.fuente === "areas" ? b.areas.slice() : [],
    cantidad: Math.max(1, b.cantidad || 1),
    dificultad: { min: b.difMin, max: b.difMax },
  };
}

function hayEnBloque(b) {
  try { return ExamenBanco.disponibles(opcionesDelBloque(b)); } catch (e) { return 0; }
}

/* Cómo se llama este bloque, para el título propuesto y para el aviso. */
function nombreDeBloque(b) {
  const op = opcionesDeCual(b).find((o) => o.valor === b.cual);
  if (b.fuente === "curso") return op ? op.texto : "un curso";
  if (b.fuente === "linea") return op ? op.texto.split(" — ")[0] : "una apertura";
  if (b.fuente === "arbitraje") return "reglamento";
  if (b.fuente === "libro") return "Ponte a prueba" + (b.cual ? ", prueba " + b.cual : "");
  if (b.fuente === "tactica") return b.cual ? "táctica: " + ExamenBanco.nombreDeTema(b.cual).toLowerCase() : "táctica";
  if (b.fuente === "mide-tu-fuerza") return ExamenBanco.nombreDeMideTuFuerza(b.cual);
  return b.areas.length ? b.areas.join(", ") : "todas las áreas";
}

function pintarBloques() {
  const cont = $("e-bloques");
  cont.innerHTML = "";
  bloques.forEach((b) => cont.appendChild(pintarBloque(b)));
  $("e-agregar-bloque").disabled = bloques.length >= 8;
}

function pintarBloque(b) {
  const caja = document.createElement("div");
  caja.className = "rounded-xl border border-brand-200 dark:border-brand-700 p-3 bg-brand-50/60 dark:bg-brand-950/40";
  caja.dataset.bloque = String(b.id);

  const sel = (id, etiqueta, opciones, valor, alCambiar) => {
    const wrap = document.createElement("div");
    const lab = document.createElement("label");
    lab.className = ETIQUETA; lab.setAttribute("for", id); lab.textContent = etiqueta;
    const s = document.createElement("select");
    s.id = id; s.className = CAMPO;
    // Si las opciones traen `grupo` (los temas de táctica), van en
    // <optgroup>: setenta temas en una lista corrida no se encuentran.
    let grupoActual = null, destino = s;
    opciones.forEach((o) => {
      if (o.grupo && o.grupo !== grupoActual) {
        grupoActual = o.grupo;
        destino = document.createElement("optgroup");
        destino.label = o.grupo;
        s.appendChild(destino);
      }
      const opt = document.createElement("option");
      opt.value = o.valor; opt.textContent = o.texto;
      if (String(o.valor) === String(valor)) opt.selected = true;
      destino.appendChild(opt);
    });
    s.addEventListener("change", () => { alCambiar(s.value); refrescarMedida(); });
    wrap.append(lab, s);
    return wrap;
  };

  // Fila de arriba: sobre qué, y cuál.
  const arriba = document.createElement("div");
  arriba.className = "grid gap-3 sm:grid-cols-2";
  arriba.appendChild(sel(`b${b.id}-fuente`, "Sobre qué", fuentesDisponibles(), b.fuente, (v) => {
    b.fuente = v;
    const ops = opcionesDeCual(b);
    b.cual = ops.length ? ops[0].valor : "";
    pintarBloques();
    if (v === "arbitraje" && !Array.isArray(window.ARBITRAJE_ITEMS)) {
      cargarBancoArbitraje().then(() => {
        // La previsión se guardó con el banco vacío y su clave (los bloques)
        // no cambió: sin esto diría «0 preguntas» hasta tocar otra cosa.
        prevision.clave = null;
        pintarBloques();
      }).catch((e) => Avisos.avisar("No se pudo cargar el banco de arbitraje (" + e.message + "). Revisa la conexión y vuelve a elegirlo.", { tipo: "error" }));
    }
    if (v === "tactica" && !ExamenBanco.tacticaCargada()) cargarTactica();
    if (v === "mide-tu-fuerza" && !ExamenBanco.mtfCargado()) cargarMideTuFuerza();
  }));
  const cuales = opcionesDeCual(b);
  if (cuales.length) {
    if (!cuales.some((o) => String(o.valor) === String(b.cual))) b.cual = cuales[0].valor;
    arriba.appendChild(sel(`b${b.id}-cual`, "Cuál", cuales, b.cual, (v) => { b.cual = v; }));
  }
  caja.appendChild(arriba);

  // Áreas sueltas: las casillas.
  if (b.fuente === "areas") {
    const wrap = document.createElement("div");
    wrap.className = "mt-3";
    const t = document.createElement("span");
    t.className = ETIQUETA; t.textContent = "Áreas";
    const grid = document.createElement("div");
    grid.className = "border border-brand-200 dark:border-brand-700 rounded-lg p-2 bg-brand-50 dark:bg-brand-950 grid sm:grid-cols-3 gap-1";
    (window.PlanEntrenamiento.AREAS || []).forEach((a) => {
      const l = document.createElement("label");
      l.className = "flex items-center gap-2 text-sm px-2 py-1 rounded cursor-pointer";
      const c = document.createElement("input");
      c.type = "checkbox"; c.value = a.id;
      c.className = "rounded border-brand-300 text-accent-500 focus:ring-accent-400 area-check";
      c.checked = b.areas.includes(a.id);
      c.addEventListener("change", () => {
        b.areas = c.checked ? b.areas.concat([a.id]) : b.areas.filter((x) => x !== a.id);
        refrescarMedida();
      });
      const sp = document.createElement("span");
      sp.textContent = a.emoji + " " + a.nombre;
      l.append(c, sp);
      grid.appendChild(l);
    });
    wrap.append(t, grid);
    caja.appendChild(wrap);
  }

  // Cuántas y de qué dificultad. Una línea de apertura es UNA pregunta y
  // trae su propia dificultad, así que no se le pide ninguna de las dos.
  const abajo = document.createElement("div");
  abajo.className = "grid gap-3 sm:grid-cols-3 mt-3";
  if (b.fuente !== "linea") {
    const wrapC = document.createElement("div");
    const labC = document.createElement("label");
    labC.className = ETIQUETA; labC.setAttribute("for", `b${b.id}-cantidad`); labC.textContent = "Preguntas";
    const inp = document.createElement("input");
    inp.type = "number"; inp.min = "1"; inp.id = `b${b.id}-cantidad`;
    inp.value = String(b.cantidad); inp.className = CAMPO;
    inp.addEventListener("input", () => { b.cantidad = parseInt(inp.value, 10) || 1; refrescarMedida(); });
    const hay = document.createElement("p");
    hay.id = `b${b.id}-hay`; hay.className = "text-xs text-brand-450 dark:text-brand-350 mt-1";
    wrapC.append(labC, inp, hay);
    abajo.appendChild(wrapC);

    const nums = [1, 2, 3, 4, 5].map((n) => ({
      valor: String(n),
      texto: n === 1 ? "1 · muy fácil" : n === 5 ? "5 · muy difícil" : String(n),
    }));
    abajo.appendChild(sel(`b${b.id}-dif-min`, "Dificultad desde", nums, b.difMin, (v) => { b.difMin = parseInt(v, 10); }));
    abajo.appendChild(sel(`b${b.id}-dif-max`, "hasta", nums, b.difMax, (v) => { b.difMax = parseInt(v, 10); }));
  } else {
    const p = document.createElement("p");
    p.className = "text-xs text-brand-450 dark:text-brand-350 sm:col-span-3";
    p.textContent = "Una línea es una sola pregunta: la da entera, sin pistas y sin deshacer.";
    abajo.appendChild(p);
  }
  caja.appendChild(abajo);

  // Quitar. Con un solo bloque no se ofrece: un examen sin preguntas no
  // existe, y un botón que va a fallar es peor que no tenerlo.
  if (bloques.length > 1) {
    const fila = document.createElement("div");
    fila.className = "mt-2 text-right";
    const quitar = document.createElement("button");
    quitar.type = "button";
    quitar.className = "quitar-bloque text-xs font-semibold text-red-600 dark:text-red-400 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded px-1";
    quitar.textContent = "✕ Quitar estas preguntas";
    quitar.addEventListener("click", () => {
      bloques = bloques.filter((x) => x.id !== b.id);
      pintarBloques();
      refrescarMedida();
    });
    fila.appendChild(quitar);
    caja.appendChild(fila);
  }
  return caja;
}

/* Los ejercicios de táctica de Entrenamiento pesan casi 2 MB: se bajan
   recién cuando alguien elige esa fuente, no cada vez que se abre la
   página. Mientras tanto el bloque dice que está cargando (no «no hay
   preguntas», que sería mentira), y al llegar se repinta y se vuelve a
   sortear: la previsión guardada se calculó sin ellos. */
function cargarTactica() {
  ExamenBanco.cargarTactica().then(() => {
    prevision.clave = null;
    pintarBloques();
    refrescarMedida();
  }).catch((e) => {
    bloques.filter((b) => b.fuente === "tactica").forEach((b) => {
      const aviso = document.getElementById(`b${b.id}-hay`);
      if (aviso) {
        aviso.textContent = e.message || "No se pudieron cargar los ejercicios de táctica.";
        aviso.className = "text-xs mt-1 text-red-600 dark:text-red-400";
      }
    });
  });
}

/* Lo mismo con «Mide tu fuerza»: los volúmenes que puede bajar se bajan al
   elegir la fuente, de a uno. Al llegar, el bloque se repinta con los tests
   para elegir. */
function cargarMideTuFuerza() {
  ExamenBanco.cargarMideTuFuerza(volumenesMtf).then(() => {
    prevision.clave = null;
    pintarBloques();
    refrescarMedida();
  }).catch((e) => {
    bloques.filter((b) => b.fuente === "mide-tu-fuerza").forEach((b) => {
      const aviso = document.getElementById(`b${b.id}-hay`);
      if (aviso) {
        aviso.textContent = e.message || "No se pudo cargar «Mide tu fuerza».";
        aviso.className = "text-xs mt-1 text-red-600 dark:text-red-400";
      }
    });
  });
}

/* Cuántas preguntas hay de verdad en cada bloque, y cuántos minutos hacen
   falta como mínimo. Las dos cosas se dicen ANTES de mandar: enterarse de
   que el examen salió más corto de lo pedido cuando el alumno ya lo rindió
   es tarde. */
function refrescarMedida() {
  bloques.forEach((b) => {
    if (b.difMin > b.difMax) {
      b.difMax = b.difMin;
      const s = document.getElementById(`b${b.id}-dif-max`);
      if (s) s.value = String(b.difMax);
    }
    if (b.fuente === "linea") return;
    if (b.fuente === "tactica" && !ExamenBanco.tacticaCargada()) {
      const aviso = document.getElementById(`b${b.id}-hay`);
      if (aviso && !/No se pudo/.test(aviso.textContent)) {
        aviso.textContent = "Cargando los ejercicios de táctica…";
        aviso.className = "text-xs mt-1 text-brand-450 dark:text-brand-350";
      }
      return;
    }
    if (b.fuente === "mide-tu-fuerza" && !ExamenBanco.mtfCargado()) {
      const aviso = document.getElementById(`b${b.id}-hay`);
      if (aviso && !/No se pudo/.test(aviso.textContent)) {
        aviso.textContent = "Cargando los tests de «Mide tu fuerza»…";
        aviso.className = "text-xs mt-1 text-brand-450 dark:text-brand-350";
      }
      return;
    }
    const hay = hayEnBloque(b);
    if (b.cantidad > hay && hay > 0) {
      b.cantidad = hay;
      const c = document.getElementById(`b${b.id}-cantidad`);
      if (c) c.value = String(hay);
    }
    const c = document.getElementById(`b${b.id}-cantidad`);
    if (c) c.max = String(Math.max(1, hay));
    const avisoHay = document.getElementById(`b${b.id}-hay`);
    if (avisoHay) {
      avisoHay.textContent = hay ? `Hay ${hay} para elegir.` : "No hay preguntas con ese filtro.";
      avisoHay.className = "text-xs mt-1 " + (hay ? "text-brand-450 dark:text-brand-350" : "text-red-600 dark:text-red-400");
    }
  });
  const prev = refrescarPrevision();
  const n = prev.items.length;
  $("e-total").textContent = n ? `${n} ${n === 1 ? "pregunta" : "preguntas"} en total` : "";
  aplicarTiempo(prev);
  notaDeSalidas();
  proponerTitulo();
}

function notaDeSalidas() {
  const v = $("e-salidas").value;
  $("e-salidas-nota").textContent = v === ""
    ? "Las salidas se cuentan y salen en el informe, pero el examen no se cierra solo."
    : v === "0"
      ? "A la primera salida el examen se congela y se califica con lo que llevaba."
      : `A la salida número ${parseInt(v, 10) + 1} el examen se congela y se califica con lo que llevaba.`;
}

/* ---------------- El tiempo ---------------- */

/* La previsión: las preguntas que le van a tocar al examen, sorteadas
   UNA vez y guardadas. El tiempo recomendado se calcula sobre ELLAS y
   son las mismas que después se mandan.

   Sortear otra vez al apretar el botón habría sido lo natural —es lo que
   hacía antes— y habría dejado el peor defecto de los que este
   repositorio persigue: el número que el profesor leyó en pantalla
   estaría calculado sobre unas preguntas y el examen llevaría otras. No
   falla nada, no avisa nadie, y el tiempo simplemente no corresponde. La
   previsión se rehace sola en cuanto cambia cualquier parámetro, porque
   su clave es el propio objeto de opciones. */
let prevision = { clave: null, items: [], error: null, minutos: 0, minimo: 1, porTipo: {}, repetidas: 0 };

function refrescarPrevision() {
  const clave = JSON.stringify(bloques);
  if (prevision.clave === clave) return prevision;

  const items = [];
  const vistas = new Set();
  let repetidas = 0, error = null;
  bloques.forEach((b) => {
    let salieron = [];
    try {
      salieron = ExamenBanco.armar(Object.assign({}, opcionesDelBloque(b),
        { semilla: Math.floor(Math.random() * 1e9) }));
    } catch (e) { if (!error) error = e.message; }
    salieron.forEach((it) => {
      // DOS BLOQUES PUEDEN PEDIR DEL MISMO BANCO. "10 de finales" y "5 de
      // finales" son dos bloques legítimos, y sin esto el examen podría
      // llevar la misma pregunta dos veces: el alumno la contestaría dos
      // veces y valdría doble en la nota, sin que nada fallara.
      const llave = it.banco + "/" + it.item_id;
      if (vistas.has(llave)) { repetidas += 1; return; }
      vistas.add(llave);
      items.push(it);
    });
  });

  const r = items.length ? ExamenBanco.minutosRecomendados(items)
                         : { minutos: 0, minimo: 1, porTipo: {} };
  prevision = { clave, items, error, repetidas,
                minutos: r.minutos, minimo: r.minimo, porTipo: r.porTipo };
  return prevision;
}

const NOMBRE_TIPO = {
  opcion: "de opción", opcion_tablero: "con tablero", jugada: "de jugada",
  casilla: "de casilla", linea: "de línea entera",
};

function desgloseDe(porTipo) {
  return Object.keys(porTipo)
    .map((t) => `${porTipo[t]} ${NOMBRE_TIPO[t] || t}`)
    .join(", ");
}

function modoRecomendado() { return $("e-tiempo-reco").checked; }

/* Pone el número y explica de dónde salió. El campo queda de SOLO
   LECTURA en modo recomendado, no desactivado: así el lector de pantalla
   lo sigue anunciando y el número se puede copiar; un campo desactivado
   desaparece del recorrido y quien no ve la pantalla no se entera de
   cuánto tiempo lleva el examen que está por mandar. */
function aplicarTiempo(prev) {
  const reco = modoRecomendado();
  const campo = $("e-minutos");
  campo.readOnly = reco;
  campo.classList.toggle("opacity-70", reco);
  campo.min = String(Math.max(1, prev.minimo));

  if (!prev.items.length) {
    $("e-minimo").textContent = prev.error || "Todavía no hay preguntas con ese filtro.";
    return;
  }
  if (reco) campo.value = String(prev.minutos);
  else if ((parseInt(campo.value, 10) || 0) < prev.minimo) campo.value = String(prev.minimo);

  const n = prev.items.length;
  const cuantas = `${n} ${n === 1 ? "pregunta" : "preguntas"}`;
  // Si dos bloques pidieron la misma pregunta se dice, en vez de dejar que
  // el examen salga más corto de lo que el profesor pidió sin explicación.
  const repes = prev.repetidas
    ? ` ${prev.repetidas} ${prev.repetidas === 1 ? "pregunta repetida se quitó" : "preguntas repetidas se quitaron"}.`
    : "";
  // Las de «Mide tu fuerza» traen el tiempo de su libro: se dice de dónde sale.
  const libro = prev.items.some((it) => it.segundos_libro)
    ? " Las de «Mide tu fuerza» llevan el tiempo de su libro (un test de 8 en 30, 40 o 50 minutos, según el nivel)."
    : "";
  $("e-minimo").textContent = (reco
    ? `${prev.minutos} min para estas ${cuantas} (${desgloseDe(prev.porTipo)}). El mínimo es ${prev.minimo}.${libro}`
    : `Mínimo ${prev.minimo} (un minuto por pregunta). Lo recomendado para estas ${cuantas} son ${prev.minutos}.`) + repes;
}

let tituloTocado = false;
document.addEventListener("input", (ev) => { if (ev.target && ev.target.id === "e-titulo") tituloTocado = true; });
function proponerTitulo() {
  if (tituloTocado) return;
  if (!bloques.length) { $("e-titulo").value = "Examen"; return; }
  if (bloques.length === 1) {
    const b = bloques[0];
    $("e-titulo").value = b.fuente === "linea"
      ? "Ejecutar: " + nombreDeBloque(b)
      : "Examen de " + nombreDeBloque(b);
    return;
  }
  // Con varios bloques se nombran los dos primeros y se cuenta el resto: un
  // título con cinco cosas encadenadas no se lee en la lista del alumno.
  const nombres = bloques.map(nombreDeBloque);
  const resto = nombres.length - 2;
  $("e-titulo").value = "Examen de " + nombres.slice(0, 2).join(" y ") +
    (resto > 0 ? ` y ${resto} ${resto === 1 ? "cosa más" : "cosas más"}` : "");
}

async function ponerExamen(ev) {
  ev.preventDefault();
  const status = $("form-status");
  const alumnos = [...document.querySelectorAll(".alumno-check:checked")].map((c) => c.value);
  if (!alumnos.length) { status.textContent = "Elige al menos un alumno."; return; }

  // Las preguntas ya están sorteadas: son las mismas sobre las que se
  // calculó el tiempo que el profesor tiene delante. Volver a sortearlas
  // acá mandaría un examen distinto del que se midió.
  const prev = refrescarPrevision();
  if (prev.error) { status.textContent = prev.error; return; }
  if (!prev.items.length) { status.textContent = "Con ese filtro no sale ninguna pregunta."; return; }

  // Las del diagnóstico llegan de la previsión sin su contenido real (solo
  // id/área/peso/tipo, del catálogo público): acá se completan con su
  // enunciado y su clave, pedidas al servidor por esas pocas preguntas y
  // nunca con el banco entero. Las de otros bancos ya llegan completas.
  const btnPoner = $("poner-btn");
  btnPoner.disabled = true;
  status.textContent = "Preparando las preguntas…";
  let items;
  try {
    items = await ExamenBanco.completar(prev.items);
  } catch (e) {
    btnPoner.disabled = false;
    status.textContent = e.message;
    return;
  }
  btnPoner.disabled = false;
  status.textContent = "";

  const minutos = modoRecomendado() ? prev.minutos : (parseInt($("e-minutos").value, 10) || 0);
  if (minutos < items.length) {
    status.textContent = `Con ${items.length} preguntas hacen falta al menos ${items.length} minutos.`;
    return;
  }
  const vence = $("e-vence").value;
  if (!vence) { status.textContent = "Ponle hasta cuándo se puede hacer."; return; }

  // "Disponible desde" es opcional: en blanco, se puede rendir de una vez,
  // igual que siempre. Con fecha, deja al profesor dejarlo listo con
  // anticipación sin que el alumno lo vea todavía — el candado de verdad lo
  // pone la RLS (crear_examen e iniciar_examen lo vuelven a comprobar del
  // lado del servidor).
  const desde = $("e-desde").value;
  if (desde && HoraCR.desdeCampo(desde) >= HoraCR.desdeCampo(vence)) {
    status.textContent = "El examen tiene que empezar antes de vencer.";
    return;
  }

  const titulo = $("e-titulo").value.trim();
  if (!titulo) { status.textContent = "Falta el título."; return; }

  const btn = $("poner-btn");
  btn.disabled = true;
  status.textContent = "Poniendo el examen…";
  const { data, error } = await sb.rpc("crear_examen", {
    p_alumnos: alumnos,
    p_titulo: titulo,
    p_instrucciones: $("e-instrucciones").value.trim(),
    p_minutos: minutos,
    p_vence: HoraCR.desdeCampo(vence).toISOString(),   // lo escrito es hora de Costa Rica
    p_items: items,
    // "" es "no congelar nunca". Va como null y no como 0: cero significa
    // lo contrario —congela a la primera— y confundirlos le cerraría el
    // examen en la cara al primer despiste.
    p_salidas_permitidas: $("e-salidas").value === "" ? null : parseInt($("e-salidas").value, 10),
    p_disponible_desde: desde ? HoraCR.desdeCampo(desde).toISOString() : null,
  });
  btn.disabled = false;
  if (error) { status.textContent = "No se pudo poner: " + error.message; return; }

  const n = typeof data === "number" ? data : alumnos.length;
  status.textContent = `Examen de ${items.length} preguntas puesto a ${n} ${n === 1 ? "alumno" : "alumnos"} · ${minutos} min.`;
  document.querySelectorAll(".alumno-check").forEach((c) => { c.checked = false; });
  // Se tira la previsión para que el examen siguiente vuelva a sortear.
  // Sin esto, poner el mismo examen dos veces seguidas —al grupo de la
  // mañana y al de la tarde— mandaría exactamente las mismas preguntas.
  prevision = { clave: null, items: [], error: null, minutos: 0, minimo: 1, porTipo: {}, repetidas: 0 };
  refrescarMedida();
  await cargarPuestos();
}

/* ---------------- Profesor: lo que ya puso ---------------- */
const COLOR_ESTADO = {
  asignado: "text-brand-500 dark:text-brand-300",
  en_curso: "text-accent-700 dark:text-accent-400",
  entregado: "text-green-600 dark:text-green-400",
  congelado: "text-red-600 dark:text-red-400",
};
const TEXTO_ESTADO = {
  asignado: "Sin empezar", en_curso: "Rindiendo ahora",
  entregado: "Entregado", congelado: "🔒 Congelado",
};

async function cargarPuestos() {
  const { data, error } = await sb.rpc("examenes_con_nota", { p_profesor: session.user.id });
  const lista = $("puestos-lista");
  lista.innerHTML = "";
  const filas = data || [];
  const vacia = $("puestos-vacia");
  vacia.classList.toggle("hidden", !!filas.length);
  if (error) { vacia.textContent = "No se pudieron cargar: " + error.message; vacia.classList.remove("hidden"); return; }
  /* Los congelados que todavía no vencen van primero: esperan que el
     profesor decida si los vuelve a abrir (son los que cuenta «Lo urgente»
     del panel). El resto, en el orden de la base. */
  puestos = filas;
  await cargarMtfDe(filas.filter((e) => e.estado === "entregado" || e.estado === "congelado").map((e) => e.id));
  const ahora = Date.now();
  const espera = (e) => e.estado === "congelado" && new Date(e.vence_at).getTime() >= ahora;
  filas.filter(espera).concat(filas.filter((e) => !espera(e)))
    .forEach((e) => lista.appendChild(tarjetaPuesto(e)));
}

/* ---------------- «Mide tu fuerza»: la fuerza con la tabla del libro ----------------
   Un examen de «Mide tu fuerza» da, además de la nota, la fuerza en Elo con
   la tabla del libro (js/mtf-fuerza.js): de qué posiciones acertó y la
   dificultad de cada una, que va en la clave (el alumno no la lee). No se
   guarda: se calcula de lo guardado —las respuestas y la clave—, que es el
   acta. Ver «La fuerza en Elo de "Mide tu fuerza"» en
   docs/decisiones/cursos-y-material.md. */
let puestos = [];
let mtfPorExamen = {};   // examen_id → { items: [{ id, orden, elo, fen }], resp: { item_id: { correcta, respuesta } } }

async function cargarMtfDe(ids) {
  mtfPorExamen = {};
  if (!ids.length || !window.MtfFuerza) return;
  // De a cien exámenes por pedido: la lista de ids va en la dirección.
  for (let i = 0; i < ids.length; i += 100) {
    const tanda = ids.slice(i, i + 100);
    const { data: items } = await traerTodo(() => sb.from("examen_items")
      .select("id, examen_id, orden, elo:clave->>elo, fen:visible->>fen")
      .eq("banco", "mide-tu-fuerza").in("examen_id", tanda).order("id"));
    (items || []).forEach((it) => {
      const m = mtfPorExamen[it.examen_id] = mtfPorExamen[it.examen_id] || { items: [], resp: {} };
      m.items.push({ id: it.id, orden: it.orden, elo: it.elo == null ? null : Number(it.elo), fen: it.fen });
    });
    const conMtf = tanda.filter((id) => mtfPorExamen[id]);
    if (!conMtf.length) continue;
    const { data: resp } = await traerTodo(() => sb.from("examen_respuestas")
      .select("id, item_id, examen_id, correcta, respuesta").in("examen_id", conMtf).order("id"));
    (resp || []).forEach((r) => {
      const m = mtfPorExamen[r.examen_id];
      if (m) m.resp[r.item_id] = { correcta: r.correcta === true, respuesta: r.respuesta };
    });
  }
  Object.values(mtfPorExamen).forEach((m) => m.items.sort((a, b) => a.orden - b.orden));
}

// La fuerza de un examen: lo que no contestó cuenta como no resuelto (en
// el libro, una en blanco vale 0).
function fuerzaMtf(examenId) {
  const m = mtfPorExamen[examenId];
  if (!m || !window.MtfFuerza) return null;
  return MtfFuerza.fuerza(m.items.map((it) => ({ elo: it.elo, buena: !!(m.resp[it.id] && m.resp[it.id].correcta) })));
}

// La jugada que hizo, escrita como en el libro (Cxd5, o dicha para quien
// no ve: ComandosTablero.jugadaParaMostrar) si chess.js está a mano; si no,
// de qué casilla a cuál.
function jugadaEscrita(fen, r) {
  if (!r || !r.from || !r.to) return "";
  if (window.Chess && fen) {
    try {
      const g = new Chess(fen);
      const m = g.moves({ verbose: true }).find((x) => x.from === r.from && x.to === r.to && (!x.promotion || x.promotion === (r.promotion || x.promotion)));
      if (m) return window.ComandosTablero ? ComandosTablero.jugadaParaMostrar(m.san) : m.san;
    } catch (e) { /* se escribe con casillas */ }
  }
  return r.from + "–" + r.to;
}

function cargarChess() {
  if (window.Chess) return Promise.resolve();
  return new Promise((ok) => {
    const s = document.createElement("script");
    s.src = "js/vendor/chess.js";
    s.onload = ok; s.onerror = ok;
    document.head.appendChild(s);
  });
}

/* El grupo: los que recibieron ESE examen a la vez (mismo título, puesto en
   el mismo momento por crear_examen()), en una tabla: la jugada de cada uno
   en cada posición, sus puntos del libro, su nota y su fuerza. Es lo que se
   mira al terminar una clase en la que todos hicieron el test. */
async function abrirGrupo(e) {
  await cargarChess();
  const delGrupo = puestos.filter((x) => x.titulo === e.titulo && x.created_at === e.created_at);
  const posiciones = (mtfPorExamen[e.id] || { items: [] }).items.length;
  const filas = delGrupo.map((x) => ({ x, f: fuerzaMtf(x.id) }))
    .sort((a, b) => ((b.f && b.f.elo) || -1) - ((a.f && a.f.elo) || -1)
      || ((b.f && b.f.puntos) || 0) - ((a.f && a.f.puntos) || 0)
      || String(a.x.alumno_nombre || "").localeCompare(String(b.x.alumno_nombre || "")));
  informeActual = null;
  $("inf-titulo").textContent = `${e.titulo} — el grupo`;
  $("inf-cuerpo").innerHTML = grupoHtml(filas, posiciones);
  $("inf-encargado").hidden = true;
  $("inf-status").textContent = "";
  $("dlg-informe").showModal();
}

function grupoHtml(filas, posiciones) {
  const th = "padding:4px 6px;text-align:center;border-bottom:1px solid currentColor";
  const td = "padding:4px 6px;text-align:center;white-space:nowrap";
  const cab = Array.from({ length: posiciones }, (_, i) => `<th scope="col" style="${th}">${i + 1}</th>`).join("");
  const cuerpo = filas.map(({ x, f }) => {
    const m = mtfPorExamen[x.id];
    const terminado = x.estado === "entregado" || x.estado === "congelado";
    const celdas = !terminado || !m
      ? `<td colspan="${posiciones}" style="${td}">${escapeHtml(TEXTO_ESTADO[x.estado] || x.estado)}</td>`
      : m.items.map((it) => {
        const r = m.resp[it.id];
        // El color nunca va solo: la marca y la palabra van también.
        if (!r) return `<td style="${td}"><span aria-hidden="true">⬜</span><span class="sr-only">sin contestar</span></td>`;
        const jug = escapeHtml(jugadaEscrita(it.fen, r.respuesta));
        return `<td style="${td}"><span aria-hidden="true">${r.correcta ? "✅" : "❌"}</span> ${jug}<span class="sr-only">${r.correcta ? ", buena" : ", mala"}</span></td>`;
      }).join("");
    return `<tr>
      <th scope="row" style="padding:4px 6px;text-align:left">${escapeHtml(x.alumno_nombre || "—")}</th>
      ${celdas}
      <td style="${td}">${f ? f.puntos + "/" + f.maximo : "—"}</td>
      <td style="${td}">${terminado && x.nota != null ? Number(x.nota).toFixed(2) : "—"}</td>
      <td style="${td}"><strong>${f && terminado ? escapeHtml(MtfFuerza.textoCorto(f).replace(/^Elo /, "")) : "—"}</strong></td>
    </tr>`;
  }).join("");
  return `
    <div id="inf-imprimible">
      <p style="margin-bottom:8px">La jugada que hizo cada quien en cada posición (✅ buena, ❌ mala, ⬜ sin contestar),
        los puntos como en el libro (5 por posición, sin el ajuste del tiempo), la nota del examen y la fuerza en Elo con la tabla del libro.</p>
      <div style="overflow-x:auto">
        <table style="border-collapse:collapse;font-size:13px">
          <thead><tr><th scope="col" style="${th};text-align:left">Alumno</th>${cab}
            <th scope="col" style="${th}">Puntos</th><th scope="col" style="${th}">Nota</th><th scope="col" style="${th}">Elo</th></tr></thead>
          <tbody>${cuerpo}</tbody>
        </table>
      </div>
      <p style="margin-top:8px;font-size:12px;opacity:.8">Con un test solo (8 posiciones), el margen es amplio: va entre paréntesis. Con un nivel entero (120), el libro da unos 100 puntos.</p>
    </div>`;
}

function tarjetaPuesto(e) {
  const div = document.createElement("div");
  div.className = "bg-white dark:bg-brand-900 rounded-xl shadow-sm p-4 flex flex-wrap items-center justify-between gap-3";
  const nota = e.nota != null ? Number(e.nota).toFixed(2) : "—";
  const fuerza = (e.estado === "entregado" || e.estado === "congelado") ? fuerzaMtf(e.id) : null;
  const salidas = e.salidas > 0
    ? `<span class="text-red-600 dark:text-red-400"> · salió ${e.salidas} ${e.salidas === 1 ? "vez" : "veces"}</span>` : "";
  // Programado: sin empezar Y todavía no llega su disponible_desde. Ahí "Sin
  // empezar" mentiría un poco —el alumno ni siquiera lo puede ver, la RLS se
  // lo tapa— así que se dice con todas las letras y se agrega cuándo se
  // destapa.
  const programado = e.estado === "asignado" && e.disponible_desde && new Date(e.disponible_desde) > new Date();
  const linea2 = programado
    ? `Se destapa ${fecha(e.disponible_desde)} · Hasta ${fecha(e.vence_at)}`
    : `Hasta ${fecha(e.vence_at)}`;
  div.innerHTML = `
    <div class="min-w-0">
      <p class="font-semibold text-brand-800 dark:text-white text-sm">${escapeHtml(e.titulo)}</p>
      <p class="text-xs text-brand-450 dark:text-brand-350">${escapeHtml(e.alumno_nombre || "—")} · ${e.preguntas} preguntas · ${e.minutos} min${salidas}</p>
      <p class="text-xs text-brand-450 dark:text-brand-350">${linea2}</p>
    </div>
    <div class="flex items-center gap-3 shrink-0">
      <div class="text-right">
        <p class="text-xs font-semibold ${programado ? "text-accent-700 dark:text-accent-400" : COLOR_ESTADO[e.estado]}">${programado ? "🕒 Programado" : TEXTO_ESTADO[e.estado]}</p>
        ${e.estado === "entregado" || e.estado === "congelado"
          ? `<p class="font-serif text-xl font-bold text-brand-800 dark:text-white">${nota}</p>` : ""}
        ${fuerza ? `<p class="text-xs font-semibold text-brand-700 dark:text-brand-200 mtf-elo">${escapeHtml(MtfFuerza.textoCorto(fuerza))}</p>` : ""}
      </div>
      ${mtfPorExamen[e.id]
        ? `<button type="button" class="text-xs font-semibold text-accent-700 dark:text-accent-400 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded grupo-btn">Ver el grupo</button>` : ""}
      ${e.estado === "entregado" || e.estado === "congelado"
        ? `<button type="button" class="text-xs font-semibold text-accent-700 dark:text-accent-400 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded informe-btn">Ver informe</button>` : ""}
      ${e.estado === "congelado"
        ? `<button type="button" class="text-xs font-semibold text-brand-600 dark:text-brand-300 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded reabrir-btn">Volver a abrir</button>` : ""}
      <button type="button" class="text-xs text-red-600 dark:text-red-400 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded borrar-btn">Eliminar</button>
    </div>`;
  const inf = div.querySelector(".informe-btn");
  if (inf) inf.addEventListener("click", () => abrirInforme(e.id));
  const gr = div.querySelector(".grupo-btn");
  if (gr) gr.addEventListener("click", () => abrirGrupo(e));
  const re = div.querySelector(".reabrir-btn");
  if (re) re.addEventListener("click", () => reabrir(e.id));
  div.querySelector(".borrar-btn").addEventListener("click", () => borrar(e.id));
  return div;
}

/* Volver a abrir un examen congelado es del profesor, y reinicia las dos
   cosas: el reloj —el tiempo se le fue mientras estaba trabado— y el
   contador de salidas. Lo segundo no es un olvido: dejándolo donde estaba, el
   examen se volvería a congelar en cuanto parpadeara, o sea que reabrirlo
   no serviría de nada. Las respuestas que ya había dado SÍ se conservan,
   así que sigue desde donde quedó y no vuelve a contestar lo mismo — y el
   trigger avisar_examen_reabierto le avisa al celular, que es lo único que
   le dice que ya puede volver a entrar. */
async function reabrir(id) {
  if (!(await Avisos.confirmar("Sigue desde donde quedó —lo que ya contestó no se repite— con el tiempo completo otra vez, y el contador de salidas vuelve a cero.", { titulo: "¿Volver a abrir este examen?", aceptar: "Volver a abrir" }))) return;
  const { error } = await sb.from("examenes").update({
    estado: "asignado", iniciado_at: null, termina_at: null,
    entregado_at: null, motivo_cierre: null, salidas: 0,
    nota: null, puntos: null, puntos_posibles: null, porcentaje: null,
    respondidas: null, total_items: null,
  }).eq("id", id);
  if (error) { Avisos.avisar("No se pudo: " + error.message, { tipo: "error" }); return; }
  await cargarPuestos();
}

async function borrar(id) {
  if (!(await Avisos.confirmar("Se borran también las respuestas de quienes ya lo hicieron.", { titulo: "¿Eliminar este examen?", aceptar: "Eliminar", peligro: true }))) return;
  const { error } = await sb.from("examenes").delete().eq("id", id);
  if (error) { Avisos.avisar("No se pudo eliminar: " + error.message, { tipo: "error" }); return; }
  await cargarPuestos();
}

/* ---------------- El informe ---------------- */
async function abrirInforme(id) {
  const { data, error } = await sb.rpc("examen_informe", { p_examen: id });
  if (error || !data) { Avisos.avisar("No se pudo abrir el informe: " + (error ? error.message : ""), { tipo: "error" }); return; }
  informeActual = data;
  $("inf-encargado").hidden = false;
  if ((data.preguntas || []).some((p) => p.clave && p.clave.elo != null)) await cargarChess();
  $("inf-titulo").textContent = `${data.titulo} — ${data.alumno || ""}`;
  $("inf-cuerpo").innerHTML = informeHtml(data);
  $("inf-status").textContent = "";
  $("dlg-informe").showModal();
}

/* El HTML del informe se arma UNA vez y de ahí salen las tres cosas: lo
   que se ve, lo que se imprime y lo que se manda a la casa. Si cada una
   lo armara por su lado se irían separando — la misma razón por la que
   el informe que llega a las familias vive en un solo informe-html.ts. */
function informeHtml(d) {
  const motivo = {
    entregado: "Lo entregó completo.",
    tiempo: "Se le acabó el tiempo; se entregó con lo que llevaba.",
    congelado: "Se congeló: salió de la ventana tres veces.",
  }[d.motivo_cierre] || "";

  const areas = (d.areas || []).map((a) => {
    const pct = Number(a.porcentaje);
    const color = pct >= 70 ? "#16a34a" : pct >= 40 ? "#de911d" : "#dc2626";
    return `<tr>
      <td style="padding:4px 8px">${escapeHtml(a.area)}</td>
      <td style="padding:4px 8px;text-align:right"><strong style="color:${color}">${pct}%</strong></td>
      <td style="padding:4px 8px;text-align:right">${a.aciertos} de ${a.preguntas}</td>
      <td style="padding:4px 8px;text-align:right">${a.puntos}/${a.posibles} pts</td>
    </tr>`;
  }).join("");

  // «Mide tu fuerza»: la fuerza con la tabla del libro, de lo que acertó y
  // la dificultad de cada posición (en la clave: solo la ve quien da clase).
  // La posición de cada pregunta, para escribir la jugada como en el libro:
  // el informe no la trae, la lista de exámenes sí la bajó.
  const fenDe = (orden) => { const it = ((mtfPorExamen[d.id] || {}).items || []).find((x) => x.orden === orden); return it && it.fen; };
  const mtf = (d.preguntas || []).filter((p) => p.clave && p.clave.elo != null);
  const f = mtf.length && window.MtfFuerza ? MtfFuerza.fuerza(mtf.map((p) => ({ elo: p.clave.elo, buena: p.correcta === true }))) : null;
  const fuerza = f ? `<p style="margin-bottom:6px"><strong>Fuerza estimada: ${escapeHtml(MtfFuerza.textoCorto(f))}</strong>
       — ${f.puntos} de ${f.maximo} puntos del libro (5 por posición resuelta, sin el ajuste del tiempo), con la tabla de «Mide tu fuerza».
       ${f.posiciones < 120 ? "Con " + f.posiciones + " posiciones el margen es amplio; con un nivel entero, el libro da unos 100 puntos." : ""}</p>` : "";

  const preguntas = (d.preguntas || []).map((p) => {
    const jugo = p.respondida && p.tipo === "jugada" && p.respuesta && p.respuesta.from
      ? " · jugó " + jugadaEscrita(fenDe(p.orden), p.respuesta) : "";
    const marca = !p.respondida ? "⬜" : p.correcta ? "✅" : "❌";
    const estado = !p.respondida ? "No alcanzó a contestarla" : p.correcta ? "Correcta" : "Incorrecta";
    return `<li style="margin-bottom:10px">
      <div><strong>${marca} ${p.orden + 1}.</strong> ${escapeHtml(p.enunciado || "")}</div>
      <div style="font-size:12px;opacity:.8">${escapeHtml(estado + jugo)} · dificultad ${p.peso}/5 · ${escapeHtml(p.area || "")}${p.segundos != null ? " · " + p.segundos + " s" : ""}</div>
      ${p.explica ? `<div style="font-size:12px;opacity:.8;margin-top:2px"><em>${escapeHtml(p.explica)}</em></div>` : ""}
    </li>`;
  }).join("");

  // Cuántas salidas se le permitían va junto al número: tres salidas en un
  // examen que perdonaba cinco no es lo mismo que tres en uno que perdonaba
  // dos, y el número solo no lo dice.
  const tope = d.salidas_permitidas == null
    ? " Este examen no congelaba por salir."
    : ` Se le permitían ${d.salidas_permitidas}.`;
  const salidas = d.salidas > 0
    ? `<p style="color:#dc2626"><strong>Salió de la ventana ${d.salidas} ${d.salidas === 1 ? "vez" : "veces"}</strong> (${d.segundos_fuera} segundos fuera en total).${tope}</p>`
    : `<p style="opacity:.8">No salió de la ventana en ningún momento.</p>`;

  return `
    <div id="inf-imprimible">
      <p style="margin-bottom:6px"><strong>Nota: ${d.nota != null ? Number(d.nota).toFixed(2) : "—"} de 10</strong>
         — ${d.puntos} de ${d.puntos_posibles} puntos, contando la dificultad de cada pregunta.</p>
      ${fuerza}
      <p style="opacity:.85;margin-bottom:6px">Respondió ${d.respondidas} de ${d.total_items} preguntas. ${escapeHtml(motivo)}</p>
      ${salidas}
      <h3 style="margin:14px 0 6px;font-weight:700">Por área</h3>
      <table style="width:100%;border-collapse:collapse;font-size:13px">${areas}</table>
      <h3 style="margin:14px 0 6px;font-weight:700">Pregunta por pregunta</h3>
      <ul style="list-style:none;padding:0;font-size:13px">${preguntas}</ul>
    </div>`;
}

async function mandarALaCasa() {
  if (!informeActual) return;
  const status = $("inf-status");
  status.textContent = "Buscando a quién escribirle…";
  const { data: encargados, error } = await sb.from("encargados")
    .select("nombre, email, activo").eq("student_id", informeActual.alumno_id).eq("activo", true);
  if (error) { status.textContent = "No se pudo consultar: " + error.message; return; }
  if (!encargados || !encargados.length) {
    status.textContent = "Ese alumno no tiene ninguna persona encargada apuntada. Se agrega en Informes › 📧 Informes a la casa.";
    return;
  }
  // El correo lo manda la misma función que los informes a la casa, con
  // el mismo remitente verificado. Si todavía no está desplegada se dice,
  // en vez de dejar creer que salió.
  status.textContent = "Mandando…";
  // Función aparte de la de los informes periódicos a propósito: meterle una
  // acción más a la que dispara pg_cron todos los días habría puesto en
  // riesgo, por un botón nuevo, el camino que ya funciona.
  const { data, error: err2 } = await sb.functions.invoke("informe-examen", {
    body: { examen_id: informeActual.id },
  });
  if (err2) {
    status.textContent = "No se pudo mandar: " + err2.message +
      " — si es la primera vez, hay que desplegar la Edge Function informe-examen.";
    return;
  }
  status.textContent = (data && data.enviados)
    ? `Informe enviado a ${data.enviados} ${data.enviados === 1 ? "correo" : "correos"}.`
    : "El informe salió.";
}

/* ---------------- Alumno ---------------- */
async function cargarMios() {
  const { data, error } = await sb.rpc("examenes_con_nota", { p_alumno: session.user.id });
  const filas = data || [];
  const pendientes = filas.filter((e) => e.estado === "asignado" || e.estado === "en_curso");
  const hechos = filas.filter((e) => e.estado === "entregado" || e.estado === "congelado");

  const pl = $("mios-pendientes");
  pl.innerHTML = "";
  $("mios-vacia").classList.toggle("hidden", !!pendientes.length);
  pendientes.forEach((e) => pl.appendChild(tarjetaAlumno(e, true)));

  const hl = $("mios-hechos");
  hl.innerHTML = "";
  hechos.forEach((e) => hl.appendChild(tarjetaAlumno(e, false)));

  if (error) { $("mios-vacia").textContent = "No se pudieron cargar: " + error.message; $("mios-vacia").classList.remove("hidden"); }
}

/* El título va de encabezado (h3) para saltar de examen en examen, y el
   enlace dice cuál abre: con lector de pantalla la lista de enlaces era
   «Empezar, Empezar, Seguir». La nota sola («—», «6.67») tampoco decía qué
   era. */
function tarjetaAlumno(e, pendiente) {
  const div = document.createElement("div");
  const vencido = pendiente && new Date(e.vence_at) < new Date() && e.estado === "asignado";
  div.className = "bg-white dark:bg-brand-900 rounded-xl shadow-sm p-4" + (vencido ? " border-l-4 border-red-500" : "");
  const nota = e.nota != null ? Number(e.nota).toFixed(2) : "—";
  div.innerHTML = `
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <h3 class="font-semibold text-brand-800 dark:text-white text-sm">${escapeHtml(e.titulo)}</h3>
        <p class="text-xs text-brand-450 dark:text-brand-350">De ${escapeHtml(e.profesor_nombre || "tu profe")} · ${e.preguntas} preguntas · ${e.minutos} minutos</p>
        <p class="text-xs ${vencido ? "text-red-600 dark:text-red-400 font-semibold" : "text-brand-450 dark:text-brand-350"}">
          ${vencido ? "Se pasó la fecha: " : "Se puede hacer hasta "}${fecha(e.vence_at)}</p>
      </div>
      <div class="shrink-0 text-right">
        ${pendiente
          ? (vencido ? "" : `<a href="examen.html?id=${encodeURIComponent(e.id)}" class="inline-block bg-accent-500 hover:bg-accent-600 text-brand-900 font-semibold px-4 py-2 rounded-lg text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400" aria-label="${e.estado === "en_curso" ? "Seguir" : "Empezar"} el examen: ${escapeHtml(e.titulo)}">${e.estado === "en_curso" ? "Seguir" : "Empezar"}</a>`)
          : `<p class="text-xs font-semibold ${COLOR_ESTADO[e.estado]}">${TEXTO_ESTADO[e.estado]}</p>
             <p class="font-serif text-2xl font-bold text-brand-800 dark:text-white"><span aria-hidden="true">${nota}</span><span class="sr-only">${e.nota != null ? "Nota: " + nota : "Sin nota"}</span></p>`}
      </div>
    </div>`;
  return div;
}

init();

    
/*! rev bfb5bbb0d2d82f9f */
