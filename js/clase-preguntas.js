/* El código de sesion.html.

   La clase en vivo: las preguntas. Preguntar a la clase con tiempo y con
   opciones, la pregunta de salida y el repaso, los resultados, las respuestas
   en el tablero y mostrarlas a la clase, la respuesta de referencia del motor,
   el aviso de calificación y la tarjeta de la pregunta del alumno.
   Salió de js/sesion.js tal cual (ver «sesion.js en partes» en
   docs/decisiones/clase-en-vivo.md). Es un script clásico que sesion.html carga
   ANTES de sesion.js, y SOLO DECLARA: funciones y variables con un valor fijo.
   Lo que sesion.js hacía suelto en medio de estas funciones (enganchar
   botones, arrancar un setInterval) va en las funciones conectar…(), y
   sesion.js las llama en el mismo punto donde estaba ese código: el orden en
   que corre todo es el de antes. Usa lo de sesion.js (board, sb, profile,
   isTeacher, setStatus…) solo dentro de funciones, que corren cuando
   sesion.js ya cargó. */

// ---------- Preguntar a la clase: "¿qué jugarías?" ----------
let questionBoard = null;
let currentQuestion = null;
let myAnswer = null;
// id de la pregunta que el alumno cerró con la ✖ (ver question-close-btn): sigue
// abierta del lado del profesor, así que no se descarta como currentQuestion — solo
// se deja de imponer el overlay hasta que el alumno la vuelva a abrir.
let questionCardDismissedFor = null;
// id de la pregunta para la que hay un cálculo de computeEngineAnswer() en curso
// ahora mismo (o null si ninguno) — evita que "Reintentar" dispare una segunda
// consulta al motor mientras la primera todavía está pensando.
let computingAnswerFor = null;
// El motor responde entre jugada y jugada del alumno (ver expected_plies arriba):
// questionMovesDone cuenta cuántas veces YA movió el alumno en este intento;
// questionStudentColor es el bando con el que juega (el que le toca mover en el
// FEN de la pregunta); questionEngineBusy evita pedirle dos jugadas a la vez.
let questionMovesDone = 0;
let questionStudentColor = "w";
let questionEngineBusy = false;
let questionEngineLastFailed = false;

/* ---------- Preguntas: tiempo, opciones y lo que contestó la clase ----------
   Una sola puerta crea las preguntas de «¿qué jugarías?» (la usan el botón,
   Táctica, el plan, los archivos y los Tipos): así el tiempo para contestar
   vale para todas sin que ninguna se olvide de mandarlo. Las de opciones
   van por hacer_pregunta_de_opciones(), que guarda la correcta aparte, donde
   los alumnos no la leen. Ver js/pregunta-clase.js. */
function tiempoElegido() {
    const v = document.getElementById("question-tiempo");
    const n = v ? parseInt(v.value, 10) : NaN;
    return isFinite(n) && n > 0 ? n : null;
}

// paraAlumno: la pregunta dirigida, solo para quien tiene el turno. Los
// demás la ven pero no la contestan (lo rechaza la base).
// deSalida: la pregunta de salida, la última de la clase (ver hacerPreguntaDeSalida).
// extra: {prompt, tiempo} para las que arma la página sola (la votación de la clase),
// y {dificultad}: el rating del ejercicio, en puntos Elo, del que salen sus puntos
// (ver «Los puntos de la clase»). Sin ella, la base cuenta la de 1200.
async function crearPregunta(fen, expectedPlies, paraAlumno, deSalida, extra) {
    await sb.from("questions").update({ closed_at: new Date().toISOString() })
        .eq("created_by", boardOwnerId).is("closed_at", null);
    const fila = { fen, created_by: session.user.id, expected_plies: expectedPlies,
        tiempo_limite: extra && extra.tiempo ? extra.tiempo : tiempoElegido(), para_alumno: paraAlumno || null, de_salida: !!deSalida };
    if (extra && extra.prompt) fila.prompt = extra.prompt;
    const dif = dificultadValida(extra && extra.dificultad);
    if (dif) fila.dificultad = dif;
    return sb.from("questions").insert(fila).select().single();
}

// La dificultad que acepta la base (questions_dificultad_rango): de 400 a 3000, entera.
function dificultadValida(d) {
    const n = Math.round(Number(d));
    return Number.isFinite(n) && n > 0 ? Math.max(400, Math.min(3000, n)) : null;
}

async function crearPreguntaDeOpciones(prompt, opciones, correcta, dificultad) {
    const fen = board.fen();
    const motivo = motivoPosicionInvalida(fen);
    if (motivo) { setStatus(motivo); return false; }
    const { data, error } = await sb.rpc("hacer_pregunta_de_opciones", {
        p_fen: fen, p_prompt: prompt, p_opciones: opciones,
        p_correcta: correcta, p_tiempo_limite: tiempoElegido(),
    });
    if (error) { console.error(error); setStatus("No se pudo crear la pregunta: " + error.message); return false; }
    setStatus("Pregunta enviada a la clase: " + prompt);
    // La fila de la pregunta (la de salida la marca después).
    const fila = (Array.isArray(data) ? data[0] : data) || true;
    // La dificultad no la recibe la función de la base: se anota después, en la fila del profe.
    const dif = dificultadValida(dificultad);
    if (dif && fila && fila.id) {
        const { error: e2 } = await sb.from("questions").update({ dificultad: dif }).eq("id", fila.id);
        if (e2) console.error(e2);
    }
    return fila;
}

/* ---------- La pregunta de salida ----------
   La última de la clase, sobre lo visto: el termómetro o «¿qué
   jugarías?» en el tablero, marcada questions.de_salida. Lo que dice
   (ResumenClase.veredictoSalida) se ve al cerrar, queda en el registro y
   se le recuerda al profe al abrir la clase siguiente. */
async function hacerPreguntaDeSalida(tipo) {
    if (!currentOpenSessionId) { setStatus("La pregunta de salida es de una clase abierta."); return; }
    if (tipo === "termometro") {
        const q = await crearPreguntaDeOpciones(PreguntaClase.TERMOMETRO.prompt, PreguntaClase.TERMOMETRO.opciones, null);
        if (!q) return;
        const { error } = await sb.from("questions").update({ de_salida: true }).eq("id", q.id);
        if (error) { console.error(error); setStatus("La pregunta salió, pero no quedó marcada como de salida: " + error.message); return; }
    } else {
        const fen = board.fen();
        const motivo = motivoPosicionInvalida(fen);
        if (motivo) { setStatus(motivo); return; }
        const { data, error } = await crearPregunta(fen, 1, null, true);
        if (error) { console.error(error); setStatus("No se pudo crear la pregunta: " + error.message); return; }
        computeEngineAnswer(data.id, fen, 1);
    }
    setStatus("🚪 Pregunta de salida enviada: lo que contesten dice si el tema quedó.");
    refrescarSalida();
}

async function refrescarSalida() {
    const caja = document.getElementById("salida-resultado");
    if (!caja || !currentOpenSessionId) return;
    const { fila, error } = await ResumenClase.cargarSalida(sb, currentOpenSessionId);
    if (error) { console.error(error); return; }
    ResumenClase.pintarSalida(caja, fila);
}

// Al empezar: lo que dijo la pregunta de salida de la última clase cerrada.
async function mostrarSalidaPasada() {
    const caja = document.getElementById("salida-pasada");
    if (!caja || !isTeacher) return;
    const { data, error } = await sb.from("class_sessions").select("id, title, ended_at")
        .eq("created_by", boardOwnerId).not("ended_at", "is", null)
        .order("ended_at", { ascending: false }).limit(1);
    if (error) { console.error(error); return; }
    const pasada = data && data[0];
    if (!pasada) { caja.hidden = true; return; }
    const { fila, error: err2 } = await ResumenClase.cargarSalida(sb, pasada.id);
    if (err2) { console.error(err2); return; }
    ResumenClase.pintarSalida(caja, fila, "📌 La clase pasada" + (pasada.title ? " («" + pasada.title + "»)" : "")
        + ", la pregunta de salida dijo: ");
    const v = ResumenClase.veredictoSalida(fila);
    await proponerRepaso(pasada.id, v && (v.tono === "repetir" || v.tono === "medias"), caja);
}

/* Si no quedó, lo que se vio del plan en esa clase (clase_plan_hecho)
   se propone para repasar: sube al principio de «Mi plan» con su marca.
   No se guarda nada: sale de la pregunta de salida y de lo marcado. */
let repaso = { ids: new Set(), planId: null };
async function proponerRepaso(claseId, hayQueRepasar, caja) {
    repaso = { ids: new Set(), planId: null };
    if (hayQueRepasar) {
        const { data: hechos, error } = await sb.from("clase_plan_hecho").select("plan_item_id").eq("class_session_id", claseId);
        if (error) { console.error(error); return; }
        const ids = (hechos || []).map((h) => h.plan_item_id);
        const { data: items, error: err2 } = ids.length
            ? await sb.from("plan_items").select("id, plan_id, titulo, tipo, leccion").in("id", ids)
            : { data: [], error: null };
        if (err2) { console.error(err2); return; }
        if ((items || []).length) {
            repaso = { ids: new Set(items.map((it) => it.id)), planId: items[0].plan_id };
            caja.appendChild(document.createTextNode(" Se vio: " + items.map((it) => "«" + PlanClase.resumen(it) + "»").join(", ") + ". "));
            const btn = document.createElement("button");
            btn.type = "button";
            btn.id = "repasar-plan-btn";
            btn.className = "text-xs font-semibold px-2 py-1 rounded-lg bg-accent-500 hover:bg-accent-600 text-brand-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            btn.textContent = "🔁 Repasarlo en Mi plan";
            btn.addEventListener("click", async () => {
                const select = document.getElementById("plan-select");
                if (repaso.planId && [...select.options].some((o) => o.value === repaso.planId)) {
                    select.value = repaso.planId;
                    await abrirPlanEnClase(repaso.planId);
                }
                activateTeacherTab("plan");
                document.getElementById("plan-items").scrollIntoView({ block: "nearest" });
            });
            caja.appendChild(btn);
        }
    }
    // Si ya había un plan abierto, se vuelve a pintar con lo de repasar arriba.
    const select = document.getElementById("plan-select");
    if (select && select.value) await abrirPlanEnClase(select.value);
}

/* Lo que sesion.js hacía suelto en este punto, tal cual y en el mismo orden:
   sesion.js llama a conectarSalidaYTiempoDePregunta() en ese mismo lugar. */
function conectarSalidaYTiempoDePregunta() {

    if (document.getElementById("salida-termometro-btn")) {
        document.getElementById("salida-termometro-btn").addEventListener("click", () => hacerPreguntaDeSalida("termometro"));
        document.getElementById("salida-jugada-btn").addEventListener("click", () => hacerPreguntaDeSalida("jugada"));
    }
    setInterval(pintarTiempoDeLaPregunta, 1000);
}

function montarControlesDePreguntas() {
    const sel = document.getElementById("question-tiempo");
    if (!sel || sel.childElementCount) return;
    PreguntaClase.TIEMPOS.forEach((t) => {
        const o = document.createElement("option");
        o.value = t.segundos === null ? "" : String(t.segundos);
        o.textContent = t.texto;
        sel.appendChild(o);
    });
    // Las filas de «una pregunta con tus opciones»: cuatro, con su radio de
    // «esta es la correcta» y uno de «ninguna» que arranca marcado.
    const filas = document.getElementById("opciones-filas");
    const ninguna = document.createElement("label");
    ninguna.className = "flex items-center gap-2 text-xs text-brand-600 dark:text-brand-300";
    ninguna.innerHTML = '<input type="radio" name="opcion-correcta" value="" checked> Ninguna es «la correcta»';
    for (let i = 0; i < 4; i++) {
        const fila = document.createElement("div");
        fila.className = "flex items-center gap-2";
        const radio = document.createElement("input");
        radio.type = "radio";
        radio.name = "opcion-correcta";
        radio.value = String(i);
        radio.setAttribute("aria-label", "La opción " + (i + 1) + " es la correcta");
        const txt = document.createElement("input");
        txt.type = "text";
        txt.maxLength = 120;
        txt.id = "opcion-texto-" + i;
        txt.placeholder = "Opción " + (i + 1);
        txt.setAttribute("aria-label", "Opción " + (i + 1));
        txt.className = "flex-1 text-xs bg-white dark:bg-brand-800 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-1.5 text-brand-700 dark:text-brand-200 focus:outline-none focus:ring-2 focus:ring-accent-500";
        fila.append(radio, txt);
        filas.appendChild(fila);
    }
    filas.appendChild(ninguna);

    document.getElementById("ask-quien-mejor-btn").addEventListener("click", () => {
        const v = document.getElementById("quien-mejor-correcta").value;
        crearPreguntaDeOpciones(PreguntaClase.QUIEN_ESTA_MEJOR.prompt, PreguntaClase.QUIEN_ESTA_MEJOR.opciones, v === "" ? null : Number(v));
    });
    document.getElementById("ask-termometro-btn").addEventListener("click", () => {
        crearPreguntaDeOpciones(PreguntaClase.TERMOMETRO.prompt, PreguntaClase.TERMOMETRO.opciones, null);
    });
    document.getElementById("ask-opciones-btn").addEventListener("click", async () => {
        const prompt = document.getElementById("opciones-prompt").value.trim();
        // Se juntan las escritas, y la correcta se renumera: si se dejó la
        // opción 2 vacía, la 3 pasa a ser la segunda.
        const marcada = (document.querySelector('input[name="opcion-correcta"]:checked') || {}).value;
        const opciones = [];
        let correcta = null;
        for (let i = 0; i < 4; i++) {
            const t = document.getElementById("opcion-texto-" + i).value.trim();
            if (!t) continue;
            if (marcada === String(i)) correcta = opciones.length;
            opciones.push(t);
        }
        if (!prompt) { setStatus("Escribe la pregunta antes de mandarla."); document.getElementById("opciones-prompt").focus(); return; }
        if (opciones.length < 2) { setStatus("Escribe al menos dos opciones."); document.getElementById("opcion-texto-0").focus(); return; }
        if (marcada && correcta === null) { setStatus("La opción que marcaste como correcta está vacía."); return; }
        await crearPreguntaDeOpciones(prompt, opciones, correcta);
    });
    document.getElementById("mostrar-resultados-btn").addEventListener("click", async () => {
        if (!currentQuestion) return;
        const valor = !currentQuestion.resultados_visibles;
        const { error } = await sb.from("questions").update({ resultados_visibles: valor }).eq("id", currentQuestion.id);
        if (error) { console.error(error); setStatus("No se pudo cambiar: " + error.message); return; }
        currentQuestion.resultados_visibles = valor;
        pintarResultadosProfe();
        setStatus(valor ? "📊 La clase ya ve lo que contestó el grupo (sin nombres)." : "La clase ya no ve las respuestas del grupo.");
    });
}

// Lo que contestó el grupo, sin nombres (el profe lo ve siempre).
let resultadosPreguntaPedidos = 0;
async function cargarResultados(pregunta) {
    const { data, error } = await sb.rpc("resultados_de_la_pregunta", { p_pregunta: pregunta.id });
    if (error) { console.error(error); return null; }
    return data || [];
}

function pintarListaDeResultados(caja, pregunta, filas) {
    caja.innerHTML = "";
    const tit = document.createElement("p");
    tit.className = "font-semibold mb-1";
    tit.textContent = PreguntaClase.titularDeResultados(filas);
    caja.appendChild(tit);
    const lineas = PreguntaClase.lineasDeResultados(pregunta, filas);
    if (!lineas.some((l) => l.cuantos)) return;
    const ul = document.createElement("ul");
    ul.className = "space-y-1";
    lineas.forEach((l) => {
        const li = document.createElement("li");
        // La barra acompaña; el dato va escrito al lado (nunca el color solo).
        const barra = document.createElement("span");
        barra.setAttribute("aria-hidden", "true");
        barra.className = "inline-block align-middle h-2 rounded mr-2 " + (l.correcta ? "bg-green-600" : "bg-accent-500");
        barra.style.width = l.cuantos ? Math.max(3, Math.round(l.porcentaje * 0.6)) + "px" : "0";
        const t = document.createElement("span");
        t.textContent = (l.correcta ? "✓ " : "") + l.dicho;   // textContent: las opciones las escribió una persona
        li.append(barra, t);
        ul.appendChild(li);
    });
    caja.appendChild(ul);
}

async function pintarResultadosProfe() {
    const caja = document.getElementById("question-resultados-profe");
    const btn = document.getElementById("mostrar-resultados-btn");
    if (!caja || !currentQuestion) return;
    const visibles = !!currentQuestion.resultados_visibles;
    btn.setAttribute("aria-pressed", visibles ? "true" : "false");
    btn.textContent = visibles ? "🙈 Dejar de mostrar las respuestas a la clase" : "📊 Mostrar las respuestas a la clase";
    const pedido = ++resultadosPreguntaPedidos;
    const filas = await cargarResultados(currentQuestion);
    if (pedido !== resultadosPreguntaPedidos || !filas) return;
    pintarListaDeResultados(caja, currentQuestion, filas);
}

/* Mientras la clase ve los resultados, cada respuesta nueva se los tiene que
   actualizar: el profe «toca» la pregunta y el cambio les llega por Realtime.
   Una vez por segundo como mucho, aunque contesten diez juntos. */
let avisoResultadosPendiente = null;
function avisarResultadosALaClase() {
    if (!currentQuestion || !currentQuestion.resultados_visibles || avisoResultadosPendiente) return;
    const id = currentQuestion.id;
    avisoResultadosPendiente = setTimeout(async () => {
        avisoResultadosPendiente = null;
        await sb.from("questions").update({ resultados_visibles: true }).eq("id", id);
    }, 1000);
}

async function pintarResultadosAlumno() {
    const caja = document.getElementById("question-resultados-alumno");
    if (!caja) return;
    if (!currentQuestion || !currentQuestion.resultados_visibles) {
        caja.hidden = true;
        if (questionBoard && !PreguntaClase.esDeOpciones(currentQuestion)) questionBoard.setMarks([], []);
        return;
    }
    const filas = await cargarResultados(currentQuestion);
    if (!filas) return;
    caja.hidden = false;
    pintarListaDeResultados(caja, currentQuestion, filas);
    if (questionBoard && !PreguntaClase.esDeOpciones(currentQuestion)) {
        questionBoard.setMarks(PreguntaClase.flechasDeResultados(currentQuestion.fen, filas, ["verde", "azul"]), []);
    }
}

// La cuenta regresiva, de las dos pantallas. Al alumno se le dice en voz a
// los 10 segundos y al terminar; el texto que cambia cada segundo no es vivo.
let tiempoDichoPara = null;
function pintarTiempoDeLaPregunta() {
    const q = currentQuestion && !currentQuestion.closed_at ? currentQuestion : null;
    const quedan = PreguntaClase.segundosRestantes(q);
    if (isTeacher) {
        const el = document.getElementById("question-tiempo-profe");
        if (el) el.textContent = quedan === null ? "" : "· " + PreguntaClase.textoRestante(quedan);
        return;
    }
    const el = document.getElementById("question-tiempo-alumno");
    if (!el) return;
    el.hidden = quedan === null;
    textoConEmojiMudo(el, PreguntaClase.textoRestante(quedan));   // el ⏱️, fuera del lector
    if (quedan === null) return;
    const aviso = document.getElementById("question-tiempo-aviso");
    const clave = q.id + ":" + (quedan <= 0 ? "fin" : quedan <= 10 ? "10" : "");
    if (quedan <= 10 && tiempoDichoPara !== clave) {
        tiempoDichoPara = clave;
        aviso.textContent = quedan <= 0 ? "Se acabó el tiempo." : "Quedan 10 segundos.";
    }
    if (quedan <= 0 && !myAnswer && questionBoard) {
        questionBoard.setInteractive(false);
        document.querySelectorAll("#question-opciones button").forEach((b) => { b.disabled = true; });
        document.getElementById("question-status-text").textContent = "Se acabó el tiempo: esta vez no alcanzaste a contestar.";
    }
}

// Las opciones del alumno: un botón por opción, con aria-pressed en la suya.
function pintarOpcionesAlumno() {
    const caja = document.getElementById("question-opciones");
    const esOp = PreguntaClase.esDeOpciones(currentQuestion);
    caja.hidden = !esOp;
    if (!esOp) { caja.innerHTML = ""; return; }
    const vencida = PreguntaClase.segundosRestantes(currentQuestion) === 0;
    caja.innerHTML = "";
    /* Cada botón va en un <li>: así «leer» (js/vision-cuenta.js, que lee los
       títulos, párrafos y renglones de lista de la sección) dice también las
       opciones con su letra. Antes leía la pregunta sin sus opciones, y
       quien no ve no sabía qué letra escribir. */
    const listaOp = document.createElement("ul");
    listaOp.className = "grid gap-2";
    caja.appendChild(listaOp);
    // El cuestionario al estilo Kahoot no deja cambiar la opción ya elegida
    // (questions.bloquea_cambio): ver «El cuestionario al estilo Kahoot» en
    // docs/decisiones/clase-en-vivo.md. La pregunta de opciones de siempre
    // sigue dejando tocar otra mientras la pregunta siga abierta.
    const yaNoCambia = !!myAnswer && !!currentQuestion.bloquea_cambio;
    currentQuestion.opciones.forEach((texto, i) => {
        const b = document.createElement("button");
        b.type = "button";
        const mia = myAnswer && myAnswer.opcion === i;
        b.className = "w-full text-left px-4 py-3 rounded-lg border-2 text-sm font-semibold transition-colors "
            + (mia ? "border-accent-600 bg-accent-500 text-brand-900" : "border-brand-200 dark:border-brand-700 text-brand-800 dark:text-brand-100 hover:bg-brand-100 dark:hover:bg-brand-800");
        b.setAttribute("aria-pressed", mia ? "true" : "false");
        /* La letra va ESCRITA en el botón (no con CSS): es la que se
           escribe en el recuadro del Modo Adaptado para contestar, y el
           lector de pantalla solo dice lo que es texto. Ver «En los
           ejercicios de opción, cada opción dice su letra». */
        b.textContent = "Opción " + CuadroComandos.letra(i) + ". " + String(texto);   // la escribió una persona
        b.disabled = vencida || yaNoCambia;
        b.addEventListener("click", () => enviarOpcion(i));
        const li = document.createElement("li");
        li.appendChild(b);
        listaOp.appendChild(li);
    });
}

async function enviarOpcion(i) {
    if (!currentQuestion || currentQuestion.closed_at) return false;
    // El cuestionario al estilo Kahoot no deja cambiar: la base también lo
    // rechaza (respuesta_calificar_y_plazo), esto evita el viaje de más.
    if (myAnswer && currentQuestion.bloquea_cambio) {
        document.getElementById("question-status-text").textContent = "Ya elegiste tu respuesta: esta pregunta no deja cambiarla.";
        return false;
    }
    const { data, error } = await sb.from("question_answers").upsert({
        question_id: currentQuestion.id, student_id: profile.id, moves: [], resulting_fen: currentQuestion.fen, opcion: i,
    }, { onConflict: "question_id,student_id" }).select().single();
    if (error) {
        console.error(error);
        document.getElementById("question-status-text").textContent = /tiempo/i.test(error.message)
            ? "Se acabó el tiempo: tu respuesta no alcanzó a llegar." : "No se pudo enviar tu respuesta: " + error.message;
        return false;
    }
    myAnswer = data || { opcion: i, is_correct: null };
    pintarOpcionesAlumno();
    updateAnswerFeedbackUI();
    return true;
}

/* La pregunta de opciones contestada ESCRIBIENDO la letra en el recuadro
   del Modo Adaptado: «B», «opción b», «2». Va por enviarOpcion(), la misma
   función del botón, para que escrita y tocada sean la misma respuesta.
   Antes el recuadro se escondía en estas preguntas, y con él la única
   forma de preguntarle a la posición de la que se hablaba. Devuelve lo que
   hay que decir, "" si lo dice después (al llegar a la base), o null si
   no es una pregunta de opciones. */
/* «tiempo» (o «reloj», «cuánto queda») dentro de la pregunta: cuánto le
   queda, en palabras. En pantalla es la cuenta que baja; sin verla solo
   se oía a los 10 segundos, y escribirlo se tomaba como una opción que
   no se entendía (y quedaba escrito: «tiempob»). Vale también en las de
   jugada, que pueden tener tiempo. */
function tiempoDeLaPreguntaDicho() {
    const quedan = PreguntaClase.segundosRestantes(currentQuestion);
    if (quedan === null) return "Esta pregunta no tiene tiempo límite.";
    if (quedan <= 0) return "Se acabó el tiempo de esta pregunta.";
    const m = Math.floor(quedan / 60), sg = quedan % 60;
    const partes = [];
    if (m) partes.push(m + (m === 1 ? " minuto" : " minutos"));
    if (sg) partes.push(sg + (sg === 1 ? " segundo" : " segundos"));
    return "Te quedan " + partes.join(" y ") + " para contestar.";
}
/* La pregunta entera, dicha: lo que el profe escribió, con qué se contesta
   y cuánto tiempo hay. Con las opciones y su LETRA, que es lo que se
   escribe para contestar. */
function preguntaDicha(q) {
    if (!q) return "";
    let t = "Pregunta de tu profe" + (q.para_alumno ? ", solo para ti" : "") + ": " + String(q.prompt || "").trim();   // la escribió una persona
    if (!/[.?!…]$/.test(t)) t += ".";
    if (PreguntaClase.esDeOpciones(q)) {
        t += " Opciones: " + q.opciones.map((o, i) => CuadroComandos.letra(i) + ", " + PreguntaClase.textoDeOpcion(q, i)).join("; ")
            + ". Escribe la letra de tu opción.";
    } else {
        const color = String(q.fen || "").split(" ")[1] === "b" ? "negras" : "blancas";
        t += " Juegas con " + color + ". " + (q.expected_plies > 1
            ? "Mueve " + q.expected_plies + " veces: el motor responde entre cada una de tus jugadas."
            : "Escribe tu mejor jugada.") + " «posición» te dice la posición.";
    }
    const quedan = PreguntaClase.segundosRestantes(q);
    if (quedan !== null && quedan > 0) t += " " + tiempoDeLaPreguntaDicho() + " «tiempo» te dice cuánto queda.";
    return t;
}
function opcionesDichas(q) {
    return "Opciones: " + q.opciones.map((o, i) => CuadroComandos.letra(i) + ", " + PreguntaClase.textoDeOpcion(q, i)).join("; ")
        + ". Escribe la letra de tu opción, o su texto.";
}
function opcionPorSuTexto(q, pedido) {
    const limpio = (t) => CuadroComandos.normalizar(t).replace(/[.!¡¿?,;:«»"]+/g, "").replace(/\s+/g, " ").trim();
    const p = limpio(pedido).replace(/^(la )?opcion /, "");
    if (p.length < 3) return null;
    const textos = q.opciones.map((o, i) => limpio(PreguntaClase.textoDeOpcion(q, i)));
    const exactas = textos.map((t, i) => t === p ? i : -1).filter((i) => i >= 0);
    if (exactas.length === 1) return exactas[0];
    const contienen = textos.map((t, i) => (" " + t + " ").includes(" " + p + " ") ? i : -1).filter((i) => i >= 0);
    return contienen.length === 1 ? contienen[0] : null;
}
const PIDE_TIEMPO = /^(tiempo|reloj|cuanto tiempo|cuanto tiempo queda|cuanto tiempo me queda|cuanto queda|cuanto me queda)$/;

function contestarOpcionEscrita(texto, responder) {
    if (!currentQuestion) return null;
    const pedido = CuadroComandos.normalizar(texto).replace(/[.!¡¿?]+/g, "").trim();
    if (PIDE_TIEMPO.test(pedido)) return { texto: tiempoDeLaPreguntaDicho() };
    // «pregunta»: la vuelve a decir, con sus opciones (la dijo al llegar, una vez).
    if (/^(pregunta|la pregunta|repetir pregunta|repite la pregunta|leer pregunta)$/.test(pedido)) {
        return { texto: preguntaDicha(currentQuestion) };
    }
    /* «cambiar respuesta»: lo que hace el botón, dicho en el recuadro. Antes
       el aviso decía «usa el botón "Cambiar respuesta"», y quien no ve tenía
       que salir a buscarlo. En las de opciones se cambia escribiendo otra letra. */
    const esOpc = PreguntaClase.esDeOpciones(currentQuestion);
    const letrasDichas = () => {
        const ls = currentQuestion.opciones.map((_, k) => CuadroComandos.letra(k));
        return ls.length > 1 ? ls.slice(0, -1).join(", ") + " y " + ls[ls.length - 1] : ls.join("");
    };
    const cerrada = () => currentQuestion.closed_at || PreguntaClase.segundosRestantes(currentQuestion) === 0;
    if (/^(cambiar respuesta|cambiar la respuesta|cambiar mi respuesta|cambiar|otra respuesta|volver a contestar|contestar de nuevo)$/.test(pedido)) {
        if (esOpc && myAnswer && currentQuestion.bloquea_cambio) {
            return { fallo: true, texto: "Ya elegiste tu respuesta: esta pregunta no deja cambiarla." };
        }
        if (esOpc) return { texto: "Para cambiar tu opción, escribe la letra de otra: " + letrasDichas() + "." };
        if (!myAnswer) return { texto: "Todavía no contestaste: escribe tu jugada." };
        if (cerrada()) return { fallo: true, texto: "Ya no se puede cambiar: la pregunta se cerró o se acabó el tiempo." };
        document.getElementById("question-retry-btn").click();
        return { texto: "Puedes volver a contestar: escribe tu jugada." };
    }
    // «siguiente» con la respuesta ya enviada: lo siguiente lo trae el profe.
    if (myAnswer && /^(siguiente|continuar|seguir|otra|la siguiente|siguiente pregunta)$/.test(pedido)) {
        return { texto: "Ya enviaste tu respuesta: espera a que tu profe pase a lo siguiente. "
            + (cerrada() || (esOpc && currentQuestion.bloquea_cambio) ? ""
                : esOpc ? "Si quieres cambiarla, escribe la letra de otra opción." : "Si quieres cambiarla, escribe «cambiar respuesta».") };
    }
    if (!esOpc) return null;
    const n = currentQuestion.opciones.length;
    // «opciones», «repetir»: las opciones con su letra (como al llegar la pregunta).
    if (/^(opciones|las opciones|leer opciones|di las opciones|repetir|repite|repetir opciones|otra vez las opciones)$/.test(pedido)) {
        return { texto: opcionesDichas(currentQuestion) };
    }
    let i = CuadroComandos.opcionPedida(texto, n);
    /* Una letra que no es de ninguna opción («D» con tres): se dice cuáles
       hay, no «No entendí». */
    const letraSuelta = i === null && pedido.match(/^(?:la )?(?:opcion )?([a-h]|[1-9])$/);
    if (letraSuelta) {
        const k = /\d/.test(letraSuelta[1]) ? Number(letraSuelta[1]) - 1 : "abcdefgh".indexOf(letraSuelta[1]);
        if (k >= n) return { fallo: true, texto: "No hay opción " + CuadroComandos.letra(k) + ": las opciones son " + letrasDichas() + "." };
    }
    /* El TEXTO de una opción («Están iguales», o «iguales») también la
       elige, si nombra una sola: quien acaba de oír las opciones repite lo
       que oyó, no la letra. Primero el texto entero; si no, una opción que
       lo contenga (con tres letras o más, para no tomar «a» de «Están»). */
    if (i === null) i = opcionPorSuTexto(currentQuestion, pedido);
    if (i === null) {
        return { fallo: true, texto: "No entendí «" + String(texto).trim() + "». Escribe la letra de una opción, de la A a la "
            + CuadroComandos.letra(n - 1) + ", o su texto; «opciones» te las dice, y «posición», la posición." };
    }
    if (currentQuestion.closed_at || PreguntaClase.segundosRestantes(currentQuestion) === 0) {
        return { fallo: true, texto: "Ya no se puede contestar: la pregunta se cerró o se acabó el tiempo." };
    }
    enviarOpcion(i).then((ok) => {
        responder(ok
            ? "Enviaste la opción " + CuadroComandos.letra(i) + ": " + PreguntaClase.textoDeOpcion(currentQuestion, i)
                + (currentQuestion.bloquea_cambio ? ". Ya no la puedes cambiar." : ". Puedes cambiarla mientras la pregunta siga abierta.")
            : document.getElementById("question-status-text").textContent || "No se pudo enviar tu respuesta.");
    });
    return "";
}

function subscribeQuestions() {
    sb.channel("questions-changes:" + boardOwnerId)
        .on("postgres_changes", { event: "*", schema: "public", table: "questions", filter: "created_by=eq." + boardOwnerId }, () => loadCurrentQuestion())
        .subscribe(alVolverASuscribir(() => loadCurrentQuestion()));
    if (isTeacher) {
        sb.channel("question-answers-changes")
            .on("postgres_changes", { event: "*", schema: "public", table: "question_answers" }, () => {
                if (currentQuestion) loadAnswersFor(currentQuestion.id);
                avisarResultadosALaClase();
                // Cerrando la clase: la pregunta de salida cambia con cada respuesta.
                if (!document.getElementById("clase-cerrar-campos").classList.contains("hidden")) refrescarSalida();
            })
            .subscribe();
    } else {
        // Feedback privado: solo llegan eventos de la PROPIA fila del alumno (RLS ya
        // lo garantiza), así que marcar ✅/❌ nunca lo ven los demás alumnos.
        // El profesor le dio una insignia: se celebra con el mismo aviso
        // flotante de las respuestas, en dorado, y con el motivo.
        sb.channel("mis-insignias")
            .on("postgres_changes", { event: "INSERT", schema: "public", table: "insignias", filter: "alumno_id=eq." + profile.id }, async (payload) => {
                cargarMisTrofeos();
                const fila = payload.new || {};
                const tipos = await Trofeos.tiposInsignias(sb);
                const tipo = tipos.find((x) => x.tipo === fila.tipo);
                if (!tipo) return;
                mostrarInsigniaGanada(tipo, fila.motivo);
            })
            .subscribe();
        // El profesor sumó o quitó trofeos a mano.
        sb.channel("mis-trofeos")
            .on("postgres_changes", { event: "INSERT", schema: "public", table: "trofeos_ajustes", filter: "alumno_id=eq." + profile.id }, (payload) => {
                cargarMisTrofeos();
                const n = payload.new && payload.new.cantidad;
                if (n) setStatus((n > 0 ? "🏆 Tu profesor te sumó " : "Tu profesor te quitó ") + Trofeos.texto(Math.abs(n))
                    + (payload.new.motivo ? ": " + payload.new.motivo : "."));
            })
            .subscribe();
        sb.channel("my-answer-feedback")
            .on("postgres_changes", { event: "UPDATE", schema: "public", table: "question_answers", filter: "student_id=eq." + profile.id }, (payload) => {
                // Cualquier calificación, también de una pregunta vieja, mueve los trofeos.
                cargarMisTrofeos();
                if (currentQuestion && payload.new.question_id === currentQuestion.id) {
                    myAnswer = payload.new;
                    updateAnswerFeedbackUI();
                    maybeShowGradingToast(payload.new);
                }
            })
            .subscribe();
    }
}

let preguntaAnunciada = null;   // la última pregunta dicha entera (modo ciego)
let preguntaAntesCerrada = false; // si la pregunta vigente ya estaba cerrada la vez anterior

/* Cuando el profe cierra la pregunta la tarjeta desaparece sin más: quien
   no la ve se quedaba escribiendo en un recuadro que ya no estaba (el foco
   caía al <body>). Se dice que se cerró, con lo que se sabe de la propia
   respuesta, en el recuadro de la clase —adonde vuelve el foco si lo tenía
   la tarjeta— o, fuera del Modo Adaptado, en la franja de estado. */
function avisarPreguntaCerrada(q, respuesta) {
    let t = "La pregunta se cerró.";
    if (!respuesta) t += " Esta vez no contestaste.";
    else if (respuesta.is_correct === true) t += " Tu respuesta era correcta.";
    else if (respuesta.is_correct === false) t += " Tu respuesta no era la correcta.";
    else t += " Tu respuesta quedó enviada.";
    const tarjeta = document.getElementById("question-card");
    const teniaElFoco = tarjeta && tarjeta.contains(document.activeElement);
    if (claseAcc && window.CuadroComandos && CuadroComandos.activo()) {
        if (teniaElFoco || document.activeElement === document.body) claseAcc.enfocar();
        claseAcc.decir(t);
    } else setStatus(t);
}

async function loadCurrentQuestion() {
    const { data, error } = await sb.from("questions").select("*").eq("created_by", boardOwnerId).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (error) { console.error(error); return; }
    const antes = currentQuestion;
    // Copias: la fila que llega puede ser el MISMO objeto que ya se tenía
    // (el doble de las pruebas, o una caché), y entonces «antes» ya vendría cerrada.
    const antesCerrada = preguntaAntesCerrada;
    const antesAbierta = !!(antes && !antesCerrada);
    currentQuestion = data || null;
    preguntaAntesCerrada = !!(currentQuestion && currentQuestion.closed_at);
    pintarTiempoDeLaPregunta();
    if (isTeacher) { renderTeacherQuestionPanel(); return; }
    const seCerro = antesAbierta && (!currentQuestion || (currentQuestion.id === antes.id && !!currentQuestion.closed_at));
    const eraParaMi = antes && (!antes.para_alumno || antes.para_alumno === profile.id);
    if (seCerro && eraParaMi) avisarPreguntaCerrada(antes, myAnswer);
    /* La MISMA pregunta, sin cerrarse: solo cambió si la clase ve los
       resultados (o llegó una respuesta nueva y el profe los refrescó).
       Volver a armar la tarjeta le borraría al alumno las jugadas que lleva. */
    if (antes && currentQuestion && antes.id === currentQuestion.id && antesCerrada === !!currentQuestion.closed_at
        && !document.getElementById("question-card").classList.contains("hidden")) {
        await pintarResultadosAlumno();
        return;
    }
    await renderStudentQuestionCard();
}

function renderTeacherQuestionPanel() {
    seguirRespuestasEnCurso();
    revisarCallados();   // una pregunta que se cierra puede cambiar quién lleva rato sin contestar
    const activeEl = document.getElementById("active-question");
    if (!currentQuestion || currentQuestion.closed_at) {
        activeEl.classList.add("hidden");
        return;
    }
    activeEl.classList.remove("hidden");
    // El motor solo tiene algo que decir de una jugada, no de una opinión.
    const esOp = PreguntaClase.esDeOpciones(currentQuestion);
    document.getElementById("engine-reference-answer").hidden = esOp;
    document.getElementById("encuesta-btn").hidden = esOp;   // el mapa es de jugadas, no de opciones
    if (!esOp) {
        renderEngineReferenceAnswer(null);
        loadEngineAnswerFor(currentQuestion.id);
    }
    loadAnswersFor(currentQuestion.id);
    pintarTiempoDeLaPregunta();
}

async function loadAnswersFor(questionId) {
    const { data, error } = await sb.from("question_answers")
        .select("*, profiles(full_name, email)")
        .eq("question_id", questionId)
        .order("created_at");
    if (error) { console.error(error); return; }
    renderAnswersList(data || []);
    pintarResultadosProfe();
    if (currentQuestion && currentQuestion.id === questionId) {
        respuestasFinales = new Map((data || []).map((a) => [a.student_id, a]));
        pintarTablerosDePregunta();
    }
}

/* ---------- Respuestas en el tablero (solo profesor) ----------
   Como los tableros de Practicar: uno por alumno, con lo que va jugando
   en la pregunta mientras lo piensa (respuestas_en_curso) y, cuando la
   manda, su respuesta (question_answers), con ✅/❌ ahí mismo. Una
   pregunta dirigida muestra solo el tablero de esa persona. Las de
   opciones no se contestan moviendo: no tienen tableros. */
const tablerosPregunta = {};          // student_id → la tarjeta con su tablero
let tablerosDePregunta = null;        // de qué pregunta son las tarjetas
const enCursoPorAlumno = new Map();   // student_id → fila de respuestas_en_curso
let respuestasFinales = new Map();    // student_id → fila de question_answers
let canalEnCurso = null;
let preguntaSeguida = null;

function preguntaConTableros() {
    return isTeacher && currentQuestion && !currentQuestion.closed_at && !PreguntaClase.esDeOpciones(currentQuestion)
        ? currentQuestion : null;
}

async function seguirRespuestasEnCurso() {
    const q = preguntaConTableros();
    const id = q ? q.id : null;
    if (id === preguntaSeguida) { pintarTablerosDePregunta(); return; }
    preguntaSeguida = id;
    if (canalEnCurso) { sb.removeChannel(canalEnCurso); canalEnCurso = null; }
    enCursoPorAlumno.clear();
    respuestasFinales = new Map();
    pintarTablerosDePregunta();
    if (!id) return;
    // Filtrado por la pregunta: solo llegan las jugadas de ESTA (ver
    // «Realtime escucha solo lo que la pantalla muestra»).
    canalEnCurso = sb.channel("respuestas-en-curso:" + id)
        .on("postgres_changes", { event: "*", schema: "public", table: "respuestas_en_curso", filter: "question_id=eq." + id }, (payload) => {
            const fila = payload.new;
            if (!fila || fila.question_id !== preguntaSeguida) return;
            enCursoPorAlumno.set(fila.student_id, fila);
            pintarTablerosDePregunta();
        })
        .subscribe();
    const { data, error } = await sb.from("respuestas_en_curso").select("*").eq("question_id", id);
    if (error) { console.error(error); return; }
    if (preguntaSeguida !== id) return;   // cambió la pregunta mientras llegaba
    (data || []).forEach((f) => { if (!enCursoPorAlumno.has(f.student_id)) enCursoPorAlumno.set(f.student_id, f); });
    pintarTablerosDePregunta();
}

function nombreEnPregunta(id) {
    const fin = respuestasFinales.get(id);
    if (fin && fin.profiles && (fin.profiles.full_name || fin.profiles.email)) return fin.profiles.full_name || fin.profiles.email;
    if (onlineStudents.has(id)) return nombreDeConectado(id);
    if (elegidoActual && elegidoActual.id === id && elegidoActual.nombre) return elegidoActual.nombre;
    return "Alumno";
}

function pintarTablerosDePregunta() {
    const seccion = document.getElementById("question-boards-section");
    if (!seccion) return;
    const grid = document.getElementById("question-boards-grid");
    const q = preguntaConTableros();
    if (!q || tablerosDePregunta !== q.id) {
        grid.innerHTML = "";
        Object.keys(tablerosPregunta).forEach((k) => delete tablerosPregunta[k]);
        tablerosDePregunta = q ? q.id : null;
    }
    seccion.hidden = !q;
    if (!q) return;
    grid.style.gridTemplateColumns = "repeat(auto-fill, minmax(min(190px, 100%), 190px))";
    grid.style.justifyContent = "center";
    const ids = q.para_alumno ? [q.para_alumno]
        : [...new Set([...onlineStudents.keys(), ...enCursoPorAlumno.keys(), ...respuestasFinales.keys()])];
    Object.keys(tablerosPregunta).forEach((k) => {
        if (!ids.includes(k)) { tablerosPregunta[k].el.remove(); delete tablerosPregunta[k]; }
    });
    ids.forEach((id) => pintarTableroDeRespuesta(q, id));
    const hint = document.getElementById("question-boards-hint");
    if (q.para_alumno) hint.textContent = "Pregunta solo para " + nombreEnPregunta(q.para_alumno) + ".";
    else if (!ids.length) hint.textContent = "Todavía no hay alumnos conectados.";
    else hint.textContent = "Respondieron " + ids.filter((id) => respuestasFinales.has(id)).length + " de " + ids.length + ".";
}

function pintarTableroDeRespuesta(q, id) {
    let t = tablerosPregunta[id];
    if (!t) {
        const wrap = document.createElement("div");
        wrap.className = "bg-white dark:bg-brand-900 rounded-xl shadow-md p-3";
        wrap.dataset.alumno = id;
        wrap.innerHTML =
            '<p class="flex items-center gap-1.5 mb-1 min-w-0"><span class="respuesta-mini-foto w-6 h-6 rounded-full bg-brand-700 text-white flex items-center justify-center text-[10px] font-bold shrink-0 overflow-hidden" aria-hidden="true"></span><span class="respuesta-mini-nombre min-w-0 text-xs font-semibold text-brand-700 dark:text-brand-200 truncate"></span></p>' +
            '<div class="respuesta-mini-tablero grid grid-cols-8 grid-rows-[repeat(8,minmax(0,1fr))] w-full aspect-square rounded-lg overflow-hidden shadow border-2 border-brand-700 select-none mb-2"></div>' +
            '<p class="respuesta-mini-estado text-[11px] text-brand-450 dark:text-brand-350 break-words" aria-live="polite"></p>' +
            '<div class="respuesta-mini-calificar hidden flex gap-1 mt-1.5">' +
                '<button type="button" data-nota="bien" class="flex-1 text-xs font-semibold px-2 py-1 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-700 dark:text-brand-200 transition-colors"><span aria-hidden="true">✅ </span>Correcta</button>' +
                '<button type="button" data-nota="mal" class="flex-1 text-xs font-semibold px-2 py-1 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-700 dark:text-brand-200 transition-colors"><span aria-hidden="true">❌ </span>A revisar</button>' +
            "</div>" +
            // Pasarla al tablero de todos, como una variante: la partida no se toca.
            '<button type="button" class="respuesta-mini-mostrar hidden mt-1.5 w-full text-xs font-semibold px-2 py-1.5 rounded-lg bg-accent-500 hover:bg-accent-600 text-brand-900 transition-colors"><span aria-hidden="true">📺 </span>Mostrar a la clase</button>' +
            '<button type="button" class="respuesta-mini-anotar mt-1.5 w-full text-xs font-semibold px-2 py-1.5 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-700 dark:text-brand-200 transition-colors"><span aria-hidden="true">📝 </span>Anotar en su bitácora</button>';
        document.getElementById("question-boards-grid").appendChild(wrap);
        t = {
            el: wrap,
            nombreEl: wrap.querySelector(".respuesta-mini-nombre"),
            estadoEl: wrap.querySelector(".respuesta-mini-estado"),
            calificarEl: wrap.querySelector(".respuesta-mini-calificar"),
            mostrarEl: wrap.querySelector(".respuesta-mini-mostrar"),
            board: new ClasesBoard(wrap.querySelector(".respuesta-mini-tablero"), { interactive: false, allowArrows: false, compact: true }),
            clave: null,
        };
        wrap.querySelectorAll("[data-nota]").forEach((btn) => btn.addEventListener("click", async () => {
            const fin = respuestasFinales.get(id);
            if (!fin) return;
            const valor = btn.dataset.nota === "bien";
            await setAnswerCorrect(fin.id, valor);
            fin.is_correct = valor;
            pintarTablerosDePregunta();
        }));
        wrap.querySelector(".respuesta-mini-mostrar").addEventListener("click", () => mostrarRespuestaALaClase(id));
        wrap.querySelector(".respuesta-mini-anotar").addEventListener("click", () =>
            anotarDesde(id, nombreEnPregunta(id), { fen: t.board.fen(), texto: "Con la posición de su respuesta" }));
        tablerosPregunta[id] = t;
    }
    const nombre = nombreEnPregunta(id);
    t.mostrarEl.setAttribute("aria-label", "Mostrar a la clase la respuesta de " + nombre);
    t.el.querySelector(".respuesta-mini-anotar").setAttribute("aria-label", "Anotar en la bitácora de " + nombre);
    t.nombreEl.textContent = nombre;   // textContent: lo escribió una persona
    t.nombreEl.title = nombre;
    if (window.FotoPerfil) FotoPerfil.poner(t.el.querySelector(".respuesta-mini-foto"), id, nombre);
    t.calificarEl.querySelectorAll("[data-nota]").forEach((btn) =>
        btn.setAttribute("aria-label", (btn.dataset.nota === "bien" ? "Marcar correcta la respuesta de " : "Marcar a revisar la respuesta de ") + nombre));
    const fin = respuestasFinales.get(id);
    const curso = enCursoPorAlumno.get(id);
    const moves = (fin ? fin.moves : curso ? curso.moves : null) || [];
    const clave = q.id + "|" + JSON.stringify(moves);
    if (t.clave !== clave) {
        t.board.setFlipped(q.fen.split(" ")[1] === "b");
        t.board.loadMoves(moves, q.fen);
        t.clave = clave;
    }
    // El alumno mueve primero y el motor contesta entre jugada y jugada.
    const suyas = Math.ceil(moves.length / 2);
    const total = q.expected_plies || 1;
    if (fin) {
        t.estadoEl.textContent = "Respondió: " + (jugadasVista(moves) || "—")
            + (fin.is_correct === true ? " · ✅ correcta" : fin.is_correct === false ? " · ❌ a revisar" : " · sin calificar");
    } else if (moves.length) {
        t.estadoEl.textContent = "Pensando… lleva " + suyas + " de " + total + (total === 1 ? " jugada" : " jugadas") + ": " + jugadasVista(moves);
    } else {
        t.estadoEl.textContent = "Todavía no mueve.";
    }
    t.calificarEl.classList.toggle("hidden", !fin);
    t.mostrarEl.classList.toggle("hidden", !(fin && moves.length));
    t.calificarEl.querySelectorAll("[data-nota]").forEach((btn) => {
        const marcado = !!fin && fin.is_correct === (btn.dataset.nota === "bien");
        btn.setAttribute("aria-pressed", marcado ? "true" : "false");
        btn.classList.toggle("ring-2", marcado);
        btn.classList.toggle("ring-accent-500", marcado);
    });
}

/* ---------- Mostrar la respuesta de un alumno a toda la clase ----------
   Va como una VARIANTE que mira el profe (game_state.vista): la partida
   de la clase no se toca, y al volver al final todos la ven de nuevo.
   La vista lleva además de quién es la respuesta ({nombre} o null, si el
   profe no quiere decirlo), y eso es lo que lee la clase. */
function jugadaDeLaPosicion(fen) {
    // Cuántas jugadas de la partida hay hasta la posición de la pregunta
    // (-1 si ya no está en ella). Se comparan pieza, turno, enroques y al paso.
    const clave = (f) => String(f || "").split(" ").slice(0, 4).join(" ");
    const buscada = clave(fen);
    const g = board.startFen ? new Chess(board.startFen) : new Chess();
    const principal = board.moves();
    if (clave(g.fen()) === buscada) return 0;
    for (let i = 0; i < principal.length; i++) {
        if (!g.move(principal[i])) return -1;
        if (clave(g.fen()) === buscada) return i + 1;
    }
    return -1;
}

async function mostrarRespuestaALaClase(id) {
    const q = preguntaConTableros();
    const fin = respuestasFinales.get(id);
    if (!q || !fin || !(fin.moves || []).length) return;
    await mostrarJugadasALaClase(q.fen, fin.moves, nombreEnPregunta(id),
        document.getElementById("mostrar-con-nombre").checked, { de: "la pregunta", que: "la respuesta" });
}

// La puerta de las dos: la respuesta de una pregunta y un intento de Practicar.
// `fen` es la posición de donde salen las jugadas; `textos` dice de qué se habla.
async function mostrarJugadasALaClase(fen, jugadas, nombre, conNombre, textos) {
    let k = jugadaDeLaPosicion(fen);
    if (k === -1) {
        // El tablero de la clase ya no tiene esa posición: hay que mandarla de nuevo.
        const seguir = await Avisos.confirmar("El tablero de la clase ya no tiene la posición de " + textos.de + ". Para mostrar " + textos.que + " hay que volver a mandarla, y la partida que está ahora se reemplaza.",
            { titulo: "¿Volver a la posición de " + textos.de + "?", aceptar: "Mandar la posición y mostrarla" });
        if (!seguir || !(await aplicarPosicionEnClase(fen))) return false;
        k = 0;
    }
    if (textos.enPartida) return dejarJugadasEnLaPartida(k, jugadas, nombre, conNombre, textos);
    const vista = { path: board.moves().slice(0, k).concat(jugadas), parent: null, root: k };
    board.showView(vista);
    renderMoveList();
    // La vista local no lleva el autor: así transmitirVista() no la vuelve a mandar sin él.
    ultimaVistaEnviada = JSON.stringify(board.currentView());
    const { error } = await sb.from("game_state").update({ vista: Object.assign({}, vista, { respuesta: { nombre: conNombre ? nombre : null } }) })
        .eq("id", myGameStateId);
    if (error) { console.error(error); ultimaVistaEnviada = null; setStatus("No se pudo mostrar: " + error.message); return false; }
    setStatus("📺 La clase ve " + textos.que + " de " + nombre + (conNombre ? ", con su nombre." : ", sin su nombre.")
        + " Vuelve al final de la partida para seguir.");
    return true;
}

// Un intento de Practicar entra a la PARTIDA de la clase, no como variante: una
// variante se pierde al volver al final o al mover algo, y el ejercicio ya terminó,
// así que lo que se quiere es poder revisarlo después, jugada a jugada, con la
// lista de jugadas de siempre. La clase arranca mirando la posición del ejercicio.
// Si la partida tenía más jugadas después de esa posición, se reemplazan (y se pregunta).
let partidaDejadaPorMostrar = null;
async function dejarJugadasEnLaPartida(k, jugadas, nombre, conNombre, textos) {
    const principal = board.moves();
    const reemplaza = k < principal.length;
    // Pasar de un intento a otro no pregunta: lo que se reemplaza es el intento anterior.
    if (reemplaza && JSON.stringify(principal) !== partidaDejadaPorMostrar) {
        const seguir = await Avisos.confirmar("Para dejar " + textos.que + " en la partida de la clase se reemplazan las " + (principal.length - k)
            + (principal.length - k === 1 ? " jugada que viene" : " jugadas que vienen") + " después de esa posición.",
            { titulo: "¿Reemplazar las jugadas de la clase?", aceptar: "Reemplazarlas y mostrar" });
        if (!seguir) return false;
    }
    const partida = principal.slice(0, k).concat(jugadas);
    board.loadMoves(partida, board.startFen);
    partidaDejadaPorMostrar = JSON.stringify(partida);
    board.viewMainAt(k);
    renderMoveList();
    const vista = board.currentView();
    ultimaVistaEnviada = JSON.stringify(vista);
    const cambios = {
        fen: board.fen(), moves: partida, start_fen: board.startFen,
        last_move: partida.length ? partida[partida.length - 1] : null,
        arrows: [], circles: [],
        vista: vista && Object.assign({}, vista, { respuesta: { nombre: conNombre ? nombre : null } }),
        updated_by: session.user.id, updated_at: new Date().toISOString(),
    };
    if (reemplaza) cambios.comentarios = {};
    const { error } = await sb.from("game_state").update(cambios).eq("id", myGameStateId);
    if (error) { console.error(error); ultimaVistaEnviada = null; setStatus("No se pudo mostrar: " + error.message); return false; }
    if (reemplaza) await clearVariantTree();
    setStatus("📺 La clase ve " + textos.que + " de " + nombre + (conNombre ? ", con su nombre." : ", sin su nombre.")
        + " Las " + jugadas.length + " jugadas quedaron en la partida de la clase: recórrelas con las flechas para revisarlas.");
    return true;
}

function renderAnswersList(answers) {
    const listEl = document.getElementById("answers-list");
    if (!answers.length) {
        listEl.innerHTML = '<li class="text-brand-450 dark:text-brand-350">Todavía nadie respondió…</li>';
        return;
    }
    listEl.innerHTML = "";
    for (const a of answers) {
        // Nombre en su propia línea (a todo el ancho, sin truncar) y la jugada con los
        // botones de calificar en la línea de abajo: antes iba todo en una sola línea
        // con "truncate", y un nombre largo ("Daniel Campos Morales") se comía la
        // jugada entera o quedaba cortado a la mitad — ver captura del profesor.
        const li = document.createElement("li");
        li.className = "border-b border-brand-50 dark:border-brand-800/60 last:border-0 pb-2";
        const nameEl = document.createElement("p");
        nameEl.className = "text-brand-700 dark:text-brand-200 font-medium break-words";
        const displayName = (a.profiles && (a.profiles.full_name || a.profiles.email)) || "Alumno";
        nameEl.textContent = displayName; // textContent: nunca innerHTML con datos de otros usuarios
        const row = document.createElement("div");
        row.className = "flex items-center justify-between gap-2 mt-0.5";
        const movesEl = document.createElement("span");
        movesEl.className = "text-brand-500 dark:text-brand-300 font-mono text-xs break-words";
        movesEl.textContent = PreguntaClase.esDeOpciones(currentQuestion)
            ? (a.opcion != null ? PreguntaClase.textoDeOpcion(currentQuestion, a.opcion) : "—")
            : jugadasVista(a.moves) || "—";
        const actions = document.createElement("span");
        actions.className = "flex items-center gap-1 shrink-0";
        const correctBtn = document.createElement("button");
        correctBtn.type = "button";
        correctBtn.textContent = "✅";
        correctBtn.title = "Marcar correcta (el alumno lo ve solo él, en privado)";
        correctBtn.className = "px-1.5 py-0.5 rounded transition-colors " + (a.is_correct === true ? "bg-green-500/30" : "hover:bg-brand-100 dark:hover:bg-brand-800");
        correctBtn.addEventListener("click", () => setAnswerCorrect(a.id, true));
        const wrongBtn = document.createElement("button");
        wrongBtn.type = "button";
        wrongBtn.textContent = "❌";
        wrongBtn.title = "Marcar a revisar (el alumno lo ve solo él, en privado)";
        wrongBtn.className = "px-1.5 py-0.5 rounded transition-colors " + (a.is_correct === false ? "bg-red-500/30" : "hover:bg-brand-100 dark:hover:bg-brand-800");
        wrongBtn.addEventListener("click", () => setAnswerCorrect(a.id, false));
        actions.appendChild(correctBtn);
        actions.appendChild(wrongBtn);
        row.appendChild(movesEl);
        row.appendChild(actions);
        li.appendChild(nameEl);
        li.appendChild(row);
        listEl.appendChild(li);
    }
}

async function setAnswerCorrect(answerId, value) {
    const { error } = await sb.from("question_answers").update({ is_correct: value }).eq("id", answerId);
    if (error) console.error(error);
    // Si está cerrando la clase, el resumen de arriba tiene que contar esta nota.
    if (!document.getElementById("clase-cerrar-campos").classList.contains("hidden")) {
        pintarResumenDeLaClase(currentOpenSessionId);
        refrescarSalida();
    }
}

// ---------- Respuesta de referencia del motor (privada, solo el profesor) ----------
// opts.computing = true cuando se acaba de lanzar un cálculo (le da unos segundos de
// margen antes de ofrecer "Reintentar", para no mostrar ese botón como si ya hubiera
// fallado cuando en realidad Stockfish sigue pensando). Sin ese flag (por ejemplo al
// abrir el panel de una pregunta que ya estaba activa, o cuando el cálculo realmente
// falló) el botón aparece de una — antes esto se quedaba mostrando "Calculando…" para
// siempre sin ninguna forma de reintentar, que es justo el "el bot no contesta" que
// reportó el profesor al asignar una posición editada.
function renderEngineReferenceAnswer(answer, opts) {
    const el = document.getElementById("engine-reference-answer");
    const retryBtn = document.getElementById("engine-reference-retry-btn");
    if (!el) return;
    if (!answer) {
        // "Calculando…" y "no se pudo calcular" mostraban el MISMO texto — la única
        // diferencia era un botón chico que aparecía debajo, fácil de no notar en medio
        // de una clase. Para el profesor eso se veía exactamente igual de trabado antes
        // y después de que el cálculo fallara, aunque el botón de reintentar sí
        // funcionara por detrás. Ahora el texto también cambia, para que quede claro
        // que ya falló y que el botón de abajo es la salida, no un adorno.
        const computing = !!(opts && opts.computing);
        el.textContent = computing
            ? "Calculando la mejor respuesta del motor…"
            : "El motor no pudo calcular la respuesta — toca \"Reintentar\" para volver a intentarlo.";
        if (retryBtn) retryBtn.classList.toggle("hidden", computing);
        return;
    }
    const scoreText = answer.score.type === "mate"
        ? "mate en " + Math.abs(answer.score.value)
        : (answer.score.value >= 0 ? "+" : "") + (answer.score.value / 100).toFixed(1);
    el.textContent = "Mejor respuesta del motor: " + jugadasVista(answer.moves) + " (" + scoreText + ")";
    if (retryBtn) retryBtn.classList.add("hidden");
}

async function loadEngineAnswerFor(questionId) {
    const { data } = await sb.from("question_engine_answers").select("answer").eq("question_id", questionId).maybeSingle();
    renderEngineReferenceAnswer(data ? data.answer : null);
}

async function computeEngineAnswer(questionId, fen, expectedPlies) {
    if (typeof ClasesEngine === "undefined") return;
    computingAnswerFor = questionId;
    if (currentQuestion && currentQuestion.id === questionId) renderEngineReferenceAnswer(null, { computing: true });
    try {
        // "Su mejor nivel": una sola línea, con más tiempo de cálculo que el panel de
        // análisis normal, ya que aquí se hace una sola vez por pregunta.
        // expectedPlies es cuántas veces mueve EL ALUMNO (el motor responde entre cada
        // una, menos después de la última): la línea de referencia tiene entonces
        // 2*expectedPlies-1 medias-jugadas en total (alumno, motor, alumno, motor…,
        // alumno), no expectedPlies — así la comparación es contra la MISMA cantidad de
        // jugadas que el alumno en verdad hace.
        const totalPlies = expectedPlies * 2 - 1;
        const results = await ClasesEngine.analyze(fen, 1, 4000);
        if (computingAnswerFor === questionId) computingAnswerFor = null;
        if (!results.length) {
            // El motor no encontró nada (posición editada rara, o el Worker se cayó y
            // se está recuperando — ver js/shared-engine.js): antes esto se quedaba en
            // "Calculando…" sin salida; ahora se muestra el botón de reintentar.
            if (currentQuestion && currentQuestion.id === questionId) renderEngineReferenceAnswer(null);
            return;
        }
        const sans = ClasesEngine.pvToSan(fen, results[0].pvUci, totalPlies);
        const answer = { moves: sans, score: { type: results[0].type, value: results[0].value } };
        // Sigue siendo insert (no upsert): la política RLS de esta tabla solo permite
        // INSERT al profesor, no UPDATE (ver auditoría de RLS), y el botón de
        // reintentar ya evita pedir un segundo cálculo mientras el primero sigue en
        // curso — así que en el uso normal nunca hay una fila previa con la que chocar.
        const { error: saveError } = await sb.from("question_engine_answers").insert({ question_id: questionId, answer });
        if (saveError) { console.error(saveError); if (currentQuestion && currentQuestion.id === questionId) renderEngineReferenceAnswer(null); return; }
        if (currentQuestion && currentQuestion.id === questionId) renderEngineReferenceAnswer(answer);
    } catch (e) {
        console.error(e);
        if (computingAnswerFor === questionId) computingAnswerFor = null;
        if (currentQuestion && currentQuestion.id === questionId) renderEngineReferenceAnswer(null);
    }
}

/* Lo que sesion.js hacía suelto en este punto, tal cual y en el mismo orden:
   sesion.js llama a conectarBotonesDePregunta() en ese mismo lugar. */
function conectarBotonesDePregunta() {

    document.getElementById("engine-reference-retry-btn").addEventListener("click", () => {
        if (!currentQuestion || currentQuestion.closed_at) return;
        if (computingAnswerFor === currentQuestion.id) return; // ya hay un cálculo en curso para esta pregunta
        computeEngineAnswer(currentQuestion.id, currentQuestion.fen, currentQuestion.expected_plies);
    });

    document.getElementById("ask-question-btn").addEventListener("click", async () => {
        const expectedPlies = Math.max(1, Math.min(6, parseInt(document.getElementById("question-plies-input").value, 10) || 1));
        const fen = board.fen();
        // A diferencia de "Aplicar posición", este botón no pasa por
        // aplicarPosicionEnClase() (no toca game_state: la pregunta es sobre la
        // posición YA visible, no una nueva) — así que si el tablero se quedó a
        // mitad de una edición (✏️ Armar posición sin aplicar ni cancelar), board.fen()
        // puede ser justo una de las posiciones que rompen al motor para el resto de
        // la sesión (ver js/shared-engine.js). Se valida acá con la misma regla.
        const motivo = motivoPosicionInvalida(fen);
        if (motivo) { setStatus(motivo); return; }
        const { data, error } = await crearPregunta(fen, expectedPlies);
        if (error) { console.error(error); setStatus("No se pudo crear la pregunta: " + error.message); return; }
        setStatus("Pregunta enviada a la clase.");
        computeEngineAnswer(data.id, fen, expectedPlies); // en segundo plano, no bloquea la pregunta
    });

    document.getElementById("close-question-btn").addEventListener("click", async () => {
        if (!currentQuestion) return;
        await sb.from("questions").update({ closed_at: new Date().toISOString() }).eq("id", currentQuestion.id);
    });
}

// ---------- Aviso de calificación (sobrevive a que la pregunta ya esté cerrada) ----------
// El profesor casi siempre califica DESPUÉS de cerrar la pregunta (revisa la lista con
// calma, con la clase ya siguiendo adelante) — si el aviso solo viviera dentro de
// question-card, quedaría calificado en silencio: ese overlay ya está oculto para
// entonces. lastToastKey evita repetir el mismo aviso si llega el mismo evento dos veces.
let lastToastKey = null;
function maybeShowGradingToast(answer) {
    if (!answer || answer.is_correct === null || answer.is_correct === undefined) return;
    const key = answer.id + ":" + answer.is_correct;
    if (key === lastToastKey) return;
    lastToastKey = key;
    showAnswerFeedbackToast(answer);
}

function showAnswerFeedbackToast(answer) {
    const toast = document.getElementById("answer-feedback-toast");
    const text = document.getElementById("answer-feedback-text");
    const retryBtn = document.getElementById("answer-feedback-retry-btn");
    const stillOpen = !!(currentQuestion && currentQuestion.id === answer.question_id && !currentQuestion.closed_at);
    if (answer.is_correct === true) {
        toast.className = "fixed bottom-4 left-1/2 -translate-x-1/2 z-[70] w-[min(92vw,420px)] rounded-xl shadow-2xl p-4 text-center bg-green-500 text-white";
        text.textContent = "✅ ¡Muy bien! Tu respuesta fue correcta. 🏆 +1 trofeo.";
        retryBtn.classList.add("hidden");
    } else {
        toast.className = "fixed bottom-4 left-1/2 -translate-x-1/2 z-[70] w-[min(92vw,420px)] rounded-xl shadow-2xl p-4 text-center bg-red-500 text-white";
        /* Se pudo contestar pero no era: el aviso EMPIEZA por «Respuesta
           incorrecta», como en todo el sitio («no es legal» es otra cosa: la
           jugada que no se puede hacer). */
        text.textContent = "Respuesta incorrecta: no era la que buscaba tu profe." + (stillOpen ? " Vuelve a intentarlo." : "");
        retryBtn.classList.toggle("hidden", !stillOpen);
    }
    toast.classList.remove("hidden");
}

function mostrarInsigniaGanada(tipo, motivo) {
    const toast = document.getElementById("answer-feedback-toast");
    toast.className = "fixed bottom-4 left-1/2 -translate-x-1/2 z-[70] w-[min(92vw,420px)] rounded-xl shadow-2xl p-4 text-center bg-accent-500 text-brand-900";
    document.getElementById("answer-feedback-text").textContent = tipo.emoji + " ¡Tu profe te dio la insignia «" + tipo.nombre + "»!"
        + (motivo ? " " + motivo : "");
    document.getElementById("answer-feedback-retry-btn").classList.add("hidden");
    toast.classList.remove("hidden");
}

/* Lo que sesion.js hacía suelto en este punto, tal cual y en el mismo orden:
   sesion.js llama a conectarTarjetaDePregunta() en ese mismo lugar. */
function conectarTarjetaDePregunta() {

    document.getElementById("answer-feedback-dismiss-btn").addEventListener("click", () => {
        document.getElementById("answer-feedback-toast").classList.add("hidden");
    });

    document.getElementById("answer-feedback-retry-btn").addEventListener("click", () => {
        document.getElementById("answer-feedback-toast").classList.add("hidden");
        document.getElementById("question-retry-btn").click(); // mismo flujo que "Cambiar respuesta"
    });

    // Deshace la última jugada del alumno: como el motor ya respondió entre medio, hay
    // que deshacer también esa respuesta del motor para volver al turno del alumno.
    document.getElementById("question-undo-btn").addEventListener("click", () => {
        if (!questionBoard || questionEngineBusy) return;
        questionBoard.undo(); // la respuesta del motor
        const undoneStudentMove = questionBoard.undo(); // la jugada propia anterior
        if (undoneStudentMove) questionMovesDone = Math.max(0, questionMovesDone - 1);
        questionEngineLastFailed = false;
        mandarEnCurso();
        updateQuestionCardStatus();
    });

    document.getElementById("question-retry-engine-btn").addEventListener("click", () => {
        requestQuestionEngineReply();
    });

    document.getElementById("question-retry-btn").addEventListener("click", () => {
        if (!currentQuestion || currentQuestion.closed_at) return;
        questionBoard.loadFen(currentQuestion.fen);
        if (preguntaAcc) preguntaAcc.actualizar();
        questionMovesDone = 0;
        questionEngineLastFailed = false;
        myAnswer = null;
        questionBoard.setInteractive(true);
        document.getElementById("question-retry-btn").classList.add("hidden");
        mandarEnCurso();
        updateQuestionCardStatus();
    });

    document.getElementById("question-close-btn").addEventListener("click", () => {
        if (!currentQuestion) return;
        questionCardDismissedFor = currentQuestion.id;
        renderStudentQuestionCard();
    });
    document.getElementById("question-reopen-btn").addEventListener("click", () => {
        questionCardDismissedFor = null;
        renderStudentQuestionCard();
    });
}

// ---------- Tarjeta de pregunta del alumno (overlay sobre el tablero) ----------
function updateAnswerFeedbackUI() {
    if (!myAnswer) return;
    /* En Modo Adaptado las jugadas van en palabras («caballo felix 3») y no
       en la notación inglesa de chess.js («Nf3»), que el lector de pantalla
       deletrea: la confirmación de lo que se mandó tiene que entenderse. */
    const enPalabras = window.ClaseAdaptada && CuadroComandos.activo();
    const movesText = PreguntaClase.esDeOpciones(currentQuestion)
        ? "«" + PreguntaClase.textoDeOpcion(currentQuestion, myAnswer.opcion) + "»"
        : enPalabras
            ? (myAnswer.moves || []).map(ClaseAdaptada.hablarJugada).join(", ")
            : jugadasVista(myAnswer.moves);
    let text = "Tu respuesta: " + movesText + " ✓ enviada";
    if (myAnswer.is_correct === true) text = "Tu respuesta: " + movesText + " — ✅ ¡Correcto!";
    else if (myAnswer.is_correct === false) text = "Respuesta incorrecta: " + movesText + " no era la que buscaba tu profe. Revisa de nuevo.";
    document.getElementById("question-status-text").textContent = text;
}

// Refleja en pantalla de quién es el turno: mientras responde una pregunta ya
// enviada (myAnswer truthy) esta función no toca nada, el feedback final manda.
function updateQuestionCardStatus() {
    if (!currentQuestion || myAnswer) return;
    const remaining = currentQuestion.expected_plies - questionMovesDone;
    const myTurn = questionBoard.game.turn() === questionStudentColor;
    questionBoard.setInteractive(myTurn && !questionEngineBusy);
    document.getElementById("question-undo-btn").classList.toggle("hidden", !(myTurn && questionMovesDone > 0 && !questionEngineBusy));
    const stuck = questionEngineLastFailed && !myTurn && !questionEngineBusy;
    document.getElementById("question-retry-engine-btn").classList.toggle("hidden", !stuck);
    if (questionEngineBusy) {
        document.getElementById("question-status-text").textContent = "El motor está pensando…";
    } else if (stuck) {
        document.getElementById("question-status-text").textContent = "El motor no respondió — toca \"Pedir jugada del motor\" para intentarlo de nuevo.";
    } else if (myTurn) {
        document.getElementById("question-status-text").textContent = remaining > 1
            ? ("Tu turno — te quedan " + remaining + " jugadas.")
            : "Tu turno — esta es tu última jugada.";
    }
}

// Le pide al motor su respuesta a la jugada del alumno y la aplica (con reintentos,
// igual que requestEngineReply() en Practicar contra el motor — un solo hiccup
// transitorio no debería dejar al alumno esperando para siempre). Usa PracticeEngine
// a máxima fuerza (corre en el navegador de CADA alumno, no en el del profesor) en
// vez de ClasesEngine, que es solo para el panel de análisis del profesor.
async function requestQuestionEngineReply() {
    if (questionEngineBusy) return;
    if (!currentQuestion || currentQuestion.closed_at || myAnswer) return;
    if (questionBoard.game.turn() === questionStudentColor) return; // ya le toca al alumno

    questionEngineBusy = true;
    questionEngineLastFailed = false;
    updateQuestionCardStatus();
    /* Mientras el motor piensa el profe puede plantear OTRA pregunta: la
       jugada que vuelva es de la posición vieja, y si resultara legal en
       la nueva movería una pieza que no corresponde. Se ata a la pregunta
       y a la posición con que se pidió. */
    const preguntaPedida = currentQuestion.id;
    let fenPedida = null;
    let uci = null;
    for (let attempt = 0; attempt < 3 && !uci; attempt++) {
        fenPedida = questionBoard.fen();
        uci = typeof PracticeEngine !== "undefined" ? await PracticeEngine.getMove(fenPedida, "max") : null;
        if (!currentQuestion || currentQuestion.closed_at || myAnswer) { questionEngineBusy = false; return; }
        if (currentQuestion.id !== preguntaPedida || questionBoard.fen() !== fenPedida) {
            questionEngineBusy = false;
            updateQuestionCardStatus();
            requestQuestionEngineReply();
            return;
        }
    }
    questionEngineBusy = false;

    if (uci) {
        const move = questionBoard.game.move({
            from: uci.slice(0, 2), to: uci.slice(2, 4),
            promotion: uci.length > 4 ? uci.slice(4, 5) : "q",
        });
        if (move) {
            questionBoard.render();
            mandarEnCurso();
            if (preguntaAcc) {
                preguntaAcc.actualizar();
                preguntaAcc.decir("El motor jugó " + ClaseAdaptada.hablarJugada(move.san) + ". Te toca.");
            }
        }
    } else {
        questionEngineLastFailed = true;
    }
    updateQuestionCardStatus();
}

/* Lo que el alumno lleva jugado en la pregunta, antes de mandarla: el
   profe lo ve en vivo en su tablero. En fila, para que una jugada vieja
   no llegue después de una nueva. No es una respuesta: va a
   respuestas_en_curso, no a question_answers (ver la migración
   pregunta_dirigida_y_respuestas_en_curso). */
let colaEnCurso = Promise.resolve();
function mandarEnCurso() {
    const q = currentQuestion;
    if (!q || q.closed_at || !questionBoard || PreguntaClase.esDeOpciones(q)) return;
    if (q.para_alumno && q.para_alumno !== profile.id) return;
    const fila = { question_id: q.id, student_id: profile.id, moves: questionBoard.moves(), fen: questionBoard.fen(), updated_at: new Date().toISOString() };
    colaEnCurso = colaEnCurso.then(async () => {
        const { error } = await sb.from("respuestas_en_curso").upsert(fila, { onConflict: "question_id,student_id" });
        // No frena al alumno: si no llega, igual contesta.
        if (error) console.warn("No se pudo mostrarle al profe tu jugada:", error.message);
    });
}

async function submitQuestionAnswer() {
    const moves = questionBoard.moves();
    const { error } = await sb.from("question_answers").upsert({
        question_id: currentQuestion.id, student_id: profile.id, moves, resulting_fen: questionBoard.fen(),
    }, { onConflict: "question_id,student_id" });
    if (error) { console.error(error); setStatus("No se pudo enviar tu respuesta: " + error.message); return; }
    myAnswer = { moves, resulting_fen: questionBoard.fen(), is_correct: null };
    questionBoard.setInteractive(false);
    document.getElementById("question-undo-btn").classList.add("hidden");
    document.getElementById("question-retry-engine-btn").classList.add("hidden");
    document.getElementById("question-retry-btn").classList.remove("hidden");
    updateAnswerFeedbackUI();
}

// Se llama cada vez que el alumno mueve en el tablero de la pregunta. Si esa era su
// última jugada permitida, se envía la respuesta de una vez (ya no hace falta un
// botón "Enviar respuesta" aparte); si no, le toca responder al motor.
async function onQuestionStudentMove() {
    if (preguntaAcc) preguntaAcc.actualizar();
    questionMovesDone++;
    mandarEnCurso();
    if (questionMovesDone >= currentQuestion.expected_plies) {
        await submitQuestionAnswer();
        return;
    }
    updateQuestionCardStatus();
    await requestQuestionEngineReply();
}

async function renderStudentQuestionCard() {
    const card = document.getElementById("question-card");
    const reopenBtn = document.getElementById("question-reopen-btn");
    // Al cerrar la pregunta, el cuadro desaparece por completo (no se queda mostrando
    // "pregunta cerrada").
    pintarPreguntaParaOtro();
    if (!currentQuestion || currentQuestion.closed_at) {
        card.classList.add("hidden");
        reopenBtn.classList.add("hidden");
        questionCardDismissedFor = null;
        return;
    }
    // Una pregunta para otro compañero: no se le abre encima a nadie más.
    if (currentQuestion.para_alumno && currentQuestion.para_alumno !== profile.id) {
        card.classList.add("hidden");
        reopenBtn.classList.add("hidden");
        return;
    }
    document.getElementById("question-para-ti").hidden = !currentQuestion.para_alumno;
    // El alumno cerró este mismo overlay con la ✖: sigue siendo la pregunta vigente
    // (no se cierra del lado del profesor), así que no se le vuelve a imponer encima
    // — solo se le deja el botón flotante para volver cuando quiera.
    if (questionCardDismissedFor === currentQuestion.id) {
        card.classList.add("hidden");
        reopenBtn.classList.remove("hidden");
        return;
    }
    reopenBtn.classList.add("hidden");
    const recienAbierta = card.classList.contains("hidden");
    card.classList.remove("hidden");
    document.getElementById("answer-feedback-toast").classList.add("hidden"); // aviso de una pregunta anterior, si quedó abierto
    document.getElementById("question-prompt-text").textContent = currentQuestion.prompt;
    document.getElementById("question-plies-hint").textContent = currentQuestion.expected_plies > 1
        ? ("Mueve " + currentQuestion.expected_plies + " veces — el motor responde entre cada una de tus jugadas.")
        : "Indica tu mejor jugada.";

    const { data: existing } = await sb.from("question_answers").select("*")
        .eq("question_id", currentQuestion.id).eq("student_id", profile.id).maybeSingle();
    myAnswer = existing || null;

    if (!questionBoard) {
        questionBoard = new ClasesBoard(document.getElementById("question-board"), {
            interactive: false,
            allowArrows: false,
            // Las coordenadas de afuera, igual que en el tablero principal: acá el
            // alumno está buscando la jugada solo, sin nadie señalándole la casilla.
            externalCoords: true,
            onMove: () => onQuestionStudentMove(),
        });
        preguntaAcc = window.ClaseAdaptada ? ClaseAdaptada.montar(document.getElementById("question-cmd"), () => questionBoard, {
            etiqueta: "Escribe tu jugada, o una pregunta sobre la posición",
            contestar: contestarOpcionEscrita,
            porQueNoPuedes: () => myAnswer
                ? "Ya enviaste tu respuesta. Si quieres cambiarla, escribe «cambiar respuesta»."
                : (questionEngineBusy ? "El motor está pensando su respuesta: espera un momento." : "Ahora no te toca mover."),
        }) : null;
    }
    // El bando del alumno es el que le toca mover en la posición de la pregunta —
    // el motor siempre juega el otro bando, respondiendo entre jugada y jugada. El
    // tablero se orienta con las piezas del alumno abajo (como en cualquier tablero
    // real) y se avisa con qué color juega, en vez de dejarlo adivinar mirando el FEN.
    questionStudentColor = currentQuestion.fen.split(" ")[1] === "b" ? "b" : "w";
    questionMovesDone = 0;
    questionEngineLastFailed = false;
    questionBoard.setFlipped(questionStudentColor === "b");
    // El círculo de color, fuera del lector: «leer» decía «círculo negro».
    document.getElementById("question-color-hint").replaceChildren("Te toca jugar con ",
        emojiMudo(questionStudentColor === "b" ? "⚫ " : "⚪ "), questionStudentColor === "b" ? "Negras" : "Blancas");
    questionBoard.loadFen(currentQuestion.fen);
    if (preguntaAcc) preguntaAcc.actualizar();
    // El foco va a la pregunta en cuanto aparece: sin eso, quien usa lector de
    // pantalla se queda donde estaba —debajo de un overlay que no ve— y no se
    // entera de que el profesor le preguntó algo.
    /* Con la cuenta ciega el foco va directo al RECUADRO de la pregunta, y la
       pregunta se dice en su aviso: desde el título quedaban dos Tab hasta
       el recuadro (cinco en las de opciones, pasando por los botones), con
       el reloj corriendo. Se dice una vez por pregunta, también si llegó
       una nueva con la tarjeta todavía abierta. */
    const paraQuienNoVe = document.documentElement.classList.contains("modo-ciego") && preguntaAcc;
    if (paraQuienNoVe && preguntaAnunciada !== currentQuestion.id) {
        preguntaAnunciada = currentQuestion.id;
        /* Lo que había a medias en el recuadro de la clase se borra: el foco
           se va a la pregunta y, al volver, lo siguiente que se escribía se
           pegaba detrás («e4Cf3») sin que quien no ve supiera que quedaba texto. */
        if (claseAcc && claseAcc.cmd) claseAcc.cmd.limpiar();
        enfocarCuandoSeVea(preguntaAcc.cmd.input);
        preguntaAcc.cmd.limpiar();
        preguntaAcc.decir(preguntaDicha(currentQuestion));
    } else if (recienAbierta && !paraQuienNoVe) enfocarCuandoSeVea(document.getElementById("question-titulo"));

    const retryBtn = document.getElementById("question-retry-btn");
    /* Una de opciones no se contesta moviendo: el tablero es la posición de
       la que se habla (y el termómetro ni eso: no se muestra). Se contesta
       con los botones, y cambiar de opción es tocar otra. */
    const esOp = PreguntaClase.esDeOpciones(currentQuestion);
    const esTermometro = esOp && JSON.stringify(currentQuestion.opciones) === JSON.stringify(PreguntaClase.TERMOMETRO.opciones);
    // Una del cuestionario que no habla de una posición tampoco la muestra (questions.sin_tablero).
    const sinTablero = esTermometro || !!currentQuestion.sin_tablero;
    document.getElementById("question-board-caja").hidden = sinTablero;
    /* El recuadro queda también en las de opciones: ahí se escribe la
       letra, y se le pregunta a la posición de la que se habla. */
    document.getElementById("question-cmd").hidden = false;
    if (preguntaAcc) preguntaAcc.cmd.etiqueta(esOp
        ? "Escribe la letra de tu opción (" + currentQuestion.opciones.map((_, i) => CuadroComandos.letra(i)).join(", ") + ")"
            + (sinTablero ? "" : ", o una pregunta sobre la posición")
        : "Escribe tu jugada, o una pregunta sobre la posición");
    // El termómetro no trae posición de la que hablar: no se escribe una.
    if (preguntaAcc && sinTablero) preguntaAcc.cmd.posicion("");
    if (esOp) {
        document.getElementById("question-color-hint").textContent = "";
        document.getElementById("question-plies-hint").textContent = esTermometro
            ? "Contesta con sinceridad: tu profe no le enseña a la clase quién eligió qué."
            : currentQuestion.bloquea_cambio
                ? "Elige una opción: no la vas a poder cambiar."
                : "Elige una opción. Puedes cambiarla mientras la pregunta siga abierta.";
        questionBoard.setInteractive(false);
        retryBtn.classList.add("hidden");
        document.getElementById("question-undo-btn").classList.add("hidden");
        document.getElementById("question-retry-engine-btn").classList.add("hidden");
        pintarOpcionesAlumno();
        if (myAnswer) updateAnswerFeedbackUI();
        else document.getElementById("question-status-text").textContent = "Todavía no contestaste.";
        pintarTiempoDeLaPregunta();
        await pintarResultadosAlumno();
        return;
    }
    document.getElementById("question-opciones").hidden = true;
    if (myAnswer) {
        questionBoard.setInteractive(false);
        retryBtn.classList.remove("hidden");
        document.getElementById("question-undo-btn").classList.add("hidden");
        document.getElementById("question-retry-engine-btn").classList.add("hidden");
        updateAnswerFeedbackUI();
    } else {
        retryBtn.classList.add("hidden");
        questionBoard.setInteractive(true);
        updateQuestionCardStatus();
    }
    pintarTiempoDeLaPregunta();
    await pintarResultadosAlumno();
}

/*! rev bfb5bbb0d2d82f9f */
