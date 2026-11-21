/* El código de sesion.html.

   La clase en vivo: quién tiene la palabra. Levantar la mano y la fila de
   manos, el alumno elegido al azar, los turnos de la participación oral, la
   ronda de voz y el fin del turno (lo de la llamada de voz que vive en la
   clase; la llamada en sí es js/clase-llamada.js) y el tiempo para pensar.
   Salió de js/sesion.js tal cual (ver «sesion.js en partes» en
   docs/decisiones/clase-en-vivo.md). Es un script clásico que sesion.html carga
   ANTES de sesion.js, y SOLO DECLARA: funciones y variables con un valor fijo.
   Lo que sesion.js hacía suelto en medio de estas funciones (enganchar
   botones, arrancar un setInterval) va en las funciones conectar…(), y
   sesion.js las llama en el mismo punto donde estaba ese código: el orden en
   que corre todo es el de antes. Usa lo de sesion.js (board, sb, profile,
   isTeacher, setStatus…) solo dentro de funciones, que corren cuando
   sesion.js ya cargó. */

// ---------- Levantar la mano (solo alumnos) ----------
// Vive en la misma presencia (sin tabla nueva): cada quien solo puede anunciar su
// propia mano. Para que el profesor pueda "bajarla" de vuelta (tras atender al
// alumno) se usa un mensaje broadcast en el mismo canal, que el alumno escucha y
// aplica sobre su propia presencia.
let handRaised = false;

function updateRaiseHandBtn() {
    const btn = document.getElementById("raise-hand-btn");
    if (!btn) return;
    btn.textContent = handRaised ? "✋ Bajar la mano" + (lugarEnLaFila ? " (lugar " + lugarEnLaFila.lugar + " de " + lugarEnLaFila.total + ")" : "") : "🖐️ Levantar la mano";
    btn.setAttribute("aria-pressed", handRaised ? "true" : "false");
    btn.classList.toggle("bg-accent-500", handRaised);
    btn.classList.toggle("hover:bg-accent-600", handRaised);
    btn.classList.toggle("text-brand-900", handRaised);
    btn.classList.toggle("bg-brand-100", !handRaised);
    btn.classList.toggle("hover:bg-brand-200", !handRaised);
    btn.classList.toggle("dark:bg-brand-800", !handRaised);
    btn.classList.toggle("dark:hover:bg-brand-700", !handRaised);
    btn.classList.toggle("text-brand-700", !handRaised);
    btn.classList.toggle("dark:text-brand-200", !handRaised);
}

// Cuándo levantó la mano: el profe ve la cola en ese orden.
let handAt = null;

/* Las reacciones de la llamada («No entendí», «Más lento», «Sí», «No»)
   y la pregunta de sí o no del profe van por la MISMA presencia que la
   mano: no se guardan en ningún lado y se van con la clase. Ver
   «Reacciones y preguntas de sí o no» en docs/decisiones/clase-en-vivo.md.
   Cada una lleva su hora, que es lo que hace que se note como nueva. */
let reaccionPresencia = null;    // alumno: { tipo, at }
let respuestaPresencia = null;   // alumno: { p: hora de la pregunta, v: "si" | "no" }
let preguntaPresencia = null;    // profe: { at } mientras la pregunta está abierta
let preguntaDelProfe = null;     // alumno: la pregunta abierta que anuncia su profe
let llamarA = null;              // profe: { id, at } a quién le avisa que lo espera en la llamada
let privadoPresencia = null;     // profe: { id, at } a quién le habla en privado
let privadoVisto = undefined;    // alumno: la última conversación privada ya avisada
let llamadoVisto = null;         // alumno: la hora del último aviso de su profe ya dicho
const reaccionesVistas = new Map();   // profe: alumno → hora de la última reacción ya avisada
const respuestasVistas = new Map();   // profe: alumno → la respuesta ya contada
function revisarReaccionesYPregunta(state) {
    if (!llamada || esObservador) return;
    if (!isTeacher) {
        const delProfe = ((state[boardOwnerId] || [])[0]) || null;
        const p = delProfe && delProfe.pregunta_si_no && delProfe.pregunta_si_no.at ? delProfe.pregunta_si_no : null;
        const antes = preguntaDelProfe;
        preguntaDelProfe = p;
        if ((p && p.at) !== (antes && antes.at)) llamada.pregunta(Boolean(p));
        // Su profe le habla en privado a él, a otro, o volvió a hablarle a todos.
        const pv = delProfe && delProfe.privado && delProfe.privado.id ? delProfe.privado : null;
        const clavePv = pv ? pv.id + "|" + pv.at : null;
        if (clavePv !== privadoVisto) {
            const antes = privadoVisto;
            privadoVisto = clavePv;
            if (antes !== undefined || pv) llamada.privado(pv ? (pv.id === profile.id ? "yo" : "otro") : null);
        }
        // Su profe lo espera en la llamada («Avisarle»).
        const l = delProfe && delProfe.llamar_a;
        if (l && l.id === profile.id && l.at && l.at !== llamadoVisto) {
            const primera = llamadoVisto === null;
            llamadoVisto = l.at;
            if (!primera || Date.now() - new Date(l.at).getTime() < 60000) llamada.teLlaman();
        }
        return;
    }
    // El profe: quién de la clase no entró a la llamada cambia con la presencia.
    llamada.refrescar();
    const reciente = (at) => at && Date.now() - new Date(at).getTime() < 60000;
    for (const [id, info] of onlineStudents) {
        const r = info.reaccion;
        if (r && r.at && reaccionesVistas.get(id) !== r.at) {
            const primeraVez = !reaccionesVistas.has(id);
            reaccionesVistas.set(id, r.at);
            // Al recargar la página no se vuelven a avisar las de antes.
            const esRespuesta = Boolean(preguntaPresencia && info.respuesta && info.respuesta.p === preguntaPresencia.at && (r.tipo === "si" || r.tipo === "no"));
            if (!primeraVez || reciente(r.at)) llamada.reaccion(id, nombreDeConectado(id), r.tipo, esRespuesta);
        }
    }
    if (preguntaPresencia) llamada.respuestas(conteoDeLaPregunta());
}
function conteoDeLaPregunta() {
    const c = { si: [], no: [], faltan: [] };
    for (const [id, info] of onlineStudents) {
        const r = info.respuesta;
        const v = r && preguntaPresencia && r.p === preguntaPresencia.at ? r.v : null;
        (v === "si" ? c.si : v === "no" ? c.no : c.faltan).push(nombreDeConectado(id));
    }
    return c;
}
async function setHandRaised(value) {
    handRaised = !!value;
    handAt = handRaised ? (handAt || new Date().toISOString()) : null;
    if (!handRaised) lugarEnLaFila = null;
    updateRaiseHandBtn();
    await anunciarPresencia();
}

/* El alumno sabe su lugar en la fila de manos. Sale de la misma
   presencia y con el MISMO orden que ve el profe en su lista (primero
   las manos, por hand_at: renderStudentsList), así que «lugar 2» es el
   segundo que ve el profe. Se dice al levantarla y cada vez que avanza
   (la región de #clase-voz, sin robar el foco), y va en el botón. */
let lugarEnLaFila = null;   // {lugar, total} o null
function lugarEnLaFilaDeManos(alumnos, yo) {
    const llegada = (info) => (info.hand_at ? new Date(info.hand_at).getTime() : Infinity);
    const fila = [...alumnos].filter(([, info]) => info && info.hand_raised)
        .sort((a, b) => llegada(a[1]) - llegada(b[1]));
    const i = fila.findIndex(([id]) => id === yo);
    return i < 0 ? null : { lugar: i + 1, total: fila.length };
}
function avisarLugarEnLaFila() {
    if (isTeacher || esObservador) return;
    const antes = lugarEnLaFila;
    lugarEnLaFila = handRaised ? lugarEnLaFilaDeManos(onlineStudents, profile.id) : null;
    updateRaiseHandBtn();
    const ahora = lugarEnLaFila;
    if (!ahora || (antes && antes.lugar === ahora.lugar)) return;
    const texto = ahora.lugar === 1
        ? (ahora.total === 1 ? "Tu mano es la única levantada: tu profe la ve primero." : "Tu mano es la primera de la fila: sigues tú.")
        : (antes && ahora.lugar < antes.lugar ? "Avanzaste: vas" : "Vas") + " en el lugar " + ahora.lugar + " de la fila de manos (hay " + ahora.total + " manos levantadas).";
    const r = document.getElementById("clase-voz");
    if (r) { r.textContent = ""; setTimeout(() => { r.textContent = texto; }, 60); }
}

/* ---------- El alumno elegido al azar para responder ----------
   Queda en game_state.elegido ({id, at}) y no en un mensaje suelto de
   Realtime: quien recarga justo en ese momento se entera igual. Solo el
   profe lo cambia (protect_game_state_teacher_columns). Al elegido le sale
   en grande; los demás no ven nada. */
// Cuántas veces le tocó a cada uno en ESTA clase (clase_elegidos).
let turnosEnLaClase = new Map();
let turnosDeLaClase = null;      // de qué clase son esas cuentas
let elegidoActual = null;        // {id, at} tal como está en la base
// El aviso se cierra una vez por elección (se recuerda en la pestaña:
// recargar no se lo vuelve a poner encima si ya lo cerró).
const ELEGIDO_VISTO = "sesion_elegido_visto_v1";
// Un aviso de hace más de 15 minutos es de otra pregunta: no se pinta.
const ELEGIDO_VIGENTE_MS = 15 * 60000;

function nombreDeConectado(id) {
    const info = onlineStudents.get(id) || {};
    return info.full_name || info.email || "Alumno";
}

/* La historia de la clase: una fila por turno (clase_elegidos), al
   azar o por mano levantada, con cómo respondió. Son pocas por clase,
   así que se cuentan acá sin miedo al tope de mil. */
let turnoActualId = null;        // la fila del turno en curso, para anotarle el resultado
async function cargarTurnos() {
    if (!isTeacher || !currentOpenSessionId) { turnosEnLaClase = new Map(); turnosDeLaClase = null; pintarTurnos(); return; }
    const { data, error } = await sb.from("clase_elegidos").select("id, student_id, resultado, created_at")
        .eq("class_session_id", currentOpenSessionId).order("created_at");
    if (error) { console.error(error); return; }
    turnosEnLaClase = new Map();
    (data || []).forEach((f) => sumarTurno(f.student_id, f.resultado));
    turnosDeLaClase = currentOpenSessionId;
    // Al recargar con alguien en turno: su fila es la última suya sin anotar.
    if (elegidoActual && !turnoActualId) {
        const suya = (data || []).filter((f) => f.student_id === elegidoActual.id && !f.resultado).pop();
        turnoActualId = suya ? suya.id : null;
    }
    pintarTurnos();
}

function sumarTurno(id, resultado) {
    const t = turnosEnLaClase.get(id) || { veces: 0, bien: 0, casi: 0 };
    t.veces += 1;
    if (resultado === "bien") t.bien += 1;
    if (resultado === "casi") t.casi += 1;
    turnosEnLaClase.set(id, t);
}

function textoTurnos(t) {
    if (!t || !t.veces) return "todavía no";
    const partes = [];
    if (t.bien) partes.push(t.bien + " bien");
    if (t.casi) partes.push(t.casi + " casi");
    return (t.veces === 1 ? "1 vez" : t.veces + " veces") + (partes.length ? ": " + partes.join(", ") : "");
}

// Escrito, uno por renglón: los conectados (aunque tengan cero) y
// quien ya pasó aunque se haya ido. Primero los que menos llevan.
function pintarTurnos() {
    const lista = document.getElementById("elegidos-cuenta");
    if (!lista) return;
    const ids = new Set([...onlineStudents.keys(), ...turnosEnLaClase.keys()]);
    lista.innerHTML = "";
    const filas = [...ids].map((id) => ({ id, t: turnosEnLaClase.get(id), nombre: nombreDeConectado(id) }))
        .sort((a, b) => ((a.t && a.t.veces) || 0) - ((b.t && b.t.veces) || 0) || a.nombre.localeCompare(b.nombre));
    document.getElementById("elegidos-cuenta-caja").hidden = !filas.length;
    filas.forEach((f) => {
        const li = document.createElement("li");
        li.className = "flex items-center justify-between gap-2";
        const n = document.createElement("span");
        n.className = "text-brand-700 dark:text-brand-200 break-words";
        n.textContent = f.nombre;   // lo escribió una persona
        const v = document.createElement("span");
        v.className = "shrink-0 font-semibold text-brand-800 dark:text-white";
        v.textContent = textoTurnos(f.t);
        li.append(n, v);
        lista.appendChild(li);
    });
}

/* Darle el turno a alguien: la misma puerta para el sorteo y para la
   mano levantada. Queda en game_state.elegido (lo ve la clase) y en
   clase_elegidos (lo cuenta). */
async function darTurno(id, origen) {
    const nombre = nombreDeConectado(id);
    // El nombre viaja con la elección: los demás alumnos lo ven (y al
    // recargar no dependen de que la presencia ya haya llegado).
    const elegido = { id, at: new Date().toISOString(), nombre, motivo: origen };
    // Con tiempo para cada turno (lo elige el profe en la llamada), hasta cuándo.
    if (tiempoDeTurnoMs > 0) elegido.hasta = new Date(Date.now() + tiempoDeTurnoMs).toISOString();
    const { error } = await sb.from("game_state").update({ elegido }).eq("id", myGameStateId);
    if (error) { console.error(error); setStatus("No se pudo avisarle: " + error.message); return false; }
    elegidoActual = elegido;
    programarFinDeTurno(elegido);
    document.getElementById("elegido-caja").hidden = false;
    document.getElementById("elegido-nombre").textContent = nombre;   // textContent: lo escribió una persona
    fotoDelElegido(id, nombre);
    document.getElementById("elegido-titulo").textContent = origen === "mano" ? "Tiene la palabra:" : "Le toca responder a:";
    const { data, error: errTurno } = await sb.from("clase_elegidos")
        .insert({ class_session_id: currentOpenSessionId, student_id: id, origen }).select("id").single();
    if (errTurno) { console.error(errTurno); turnoActualId = null; }
    else { turnoActualId = data && data.id; sumarTurno(id, null); }
    pintarTurnos();
    // En la llamada, puede hablar quien tiene el turno (lo pone el servidor).
    if (llamada) llamada.sincronizar();
    return true;
}

async function elegirAlAzar() {
    const btn = document.getElementById("elegir-azar-btn");
    const conectados = [...onlineStudents.keys()];
    if (!conectados.length) { setStatus("No hay alumnos conectados para elegir."); return; }
    if (!currentOpenSessionId) { setStatus("Abre la clase primero: cada turno queda en su registro."); return; }
    if (turnosDeLaClase !== currentOpenSessionId) await cargarTurnos();
    const veces = new Map([...turnosEnLaClase].map(([k, t]) => [k, t.veces]));
    const id = PartidasClase.elegirConMenos(conectados, veces);
    const caja = document.getElementById("elegido-caja");
    const nombreEl = document.getElementById("elegido-nombre");
    caja.hidden = false;
    btn.disabled = true;
    /* Una ruleta corta con los nombres, salvo con «reducir movimiento».
       Mientras gira, el nombre no es región viva: se anuncia solo el final. */
    const reducir = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reducir && conectados.length > 1) {
        nombreEl.setAttribute("aria-live", "off");
        for (let i = 0; i < 12; i++) {
            nombreEl.textContent = nombreDeConectado(conectados[i % conectados.length]);
            fotoDelElegido(conectados[i % conectados.length], nombreEl.textContent);
            await new Promise((r) => setTimeout(r, 70 + i * 12));
        }
        nombreEl.setAttribute("aria-live", "polite");
    }
    const ok = await darTurno(id, "azar");
    btn.disabled = false;
    if (ok) setStatus("🎯 Le toca responder a " + nombreDeConectado(id) + ": ya le salió el aviso en su pantalla.");
}

/* La mano levantada, en el orden en que llegó: el profe le da la
   palabra y eso es un turno más (origen 'mano'), con su aviso. */
async function darLaPalabra(id) {
    if (!currentOpenSessionId) { setStatus("Abre la clase primero: cada turno queda en su registro."); return; }
    if (turnosDeLaClase !== currentOpenSessionId) await cargarTurnos();
    lowerStudentHand(id);
    if (await darTurno(id, "mano")) setStatus("🗣️ " + nombreDeConectado(id) + " tiene la palabra.");
}

/* «Siguiente mano» (Alt+N en la llamada, o su botón): la palabra pasa a la
   primera mano de la fila, en el mismo orden que ve el profe (hand_at),
   sin buscarla en la lista. Darle la palabra a otro ya termina el turno
   de antes. Sin manos levantadas, solo se termina el turno. Devuelve a
   quién se la dio (o null). */
/* La ronda de la llamada: la palabra pasa por todos los alumnos conectados, por nombre,
   uno tras otro (con el tiempo de cada turno, si hay). Mientras dura,
   «Siguiente mano» y el fin del tiempo pasan al siguiente de la ronda,
   no a las manos levantadas; quien se desconectó se salta. El turno
   queda registrado como elegido por el profe ('profe'). */
let rondaDeVoz = null;            // { ids, i }
let rondaDeVozTermino = false;    // la última «siguiente» cerró la ronda
async function empezarRondaDeVoz() {
    if (!currentOpenSessionId) return { error: "Abre la clase primero: cada turno queda en su registro." };
    const ids = [...onlineStudents.keys()].sort((a, b) => nombreDeConectado(a).localeCompare(nombreDeConectado(b), "es", { sensitivity: "base" }));
    if (!ids.length) return { error: "No hay alumnos conectados para la ronda." };
    if (turnosDeLaClase !== currentOpenSessionId) await cargarTurnos();
    rondaDeVoz = { ids, i: 0 };
    await darTurno(ids[0], "profe");
    return { nombre: nombreDeConectado(ids[0]), total: ids.length };
}
async function terminarRondaDeVoz() {
    if (!rondaDeVoz) return;
    rondaDeVoz = null;
    if (elegidoActual) await terminarElegido(null);
}

async function siguienteMano() {
    rondaDeVozTermino = false;
    if (rondaDeVoz) {
        rondaDeVoz.i++;
        while (rondaDeVoz.i < rondaDeVoz.ids.length && !onlineStudents.has(rondaDeVoz.ids[rondaDeVoz.i])) rondaDeVoz.i++;
        if (rondaDeVoz.i >= rondaDeVoz.ids.length) {
            rondaDeVoz = null;
            rondaDeVozTermino = true;
            if (elegidoActual) await terminarElegido(null);
            return null;
        }
        const id = rondaDeVoz.ids[rondaDeVoz.i];
        await darTurno(id, "profe");
        return nombreDeConectado(id);
    }
    const llegada = (info) => (info.hand_at ? new Date(info.hand_at).getTime() : Infinity);
    const fila = [...onlineStudents].filter(([id, info]) => info && info.hand_raised && (!elegidoActual || id !== elegidoActual.id))
        .sort((a, b) => llegada(a[1]) - llegada(b[1]));
    if (!fila.length) {
        if (elegidoActual) await terminarElegido(null);
        return null;
    }
    await darLaPalabra(fila[0][0]);
    return nombreDeConectado(fila[0][0]);
}

/* El tiempo de cada turno (opcional: «Tiempo para cada turno» en la
   llamada). El turno lleva `hasta` (game_state.elegido, que escribe solo
   el profe), así que el alumno sabe cuánto le queda sin otra señal:
   a los 10 segundos del final, al alumno y al profe se les avisa con un
   tono; al terminar, la página del PROFE pasa la palabra a la siguiente
   mano (o termina el turno). Un turno nuevo deshace el reloj del anterior. */
let tiempoDeTurnoMs = 0;
let finDeTurno = { at: null, hasta: 0, aviso: null, fin: null };
function decirEnClaseVoz(texto) {
    const r = document.getElementById("clase-voz");
    if (r) { r.textContent = ""; setTimeout(() => { r.textContent = texto; }, 60); }
}
// Cuándo avisar y cuándo terminar (en ms desde ahora; null si no toca). Pura: la prueba el verificador.
function planDelTurno(e, ahora, esElProfe, yo) {
    const hasta = e && e.hasta ? new Date(e.hasta).getTime() : 0;
    if (!hasta) return { aviso: null, fin: null };
    const falta = hasta - ahora;
    return {
        aviso: falta > 10000 && (esElProfe || e.id === yo) ? falta - 10000 : null,
        fin: esElProfe ? Math.max(0, falta) : null,
    };
}
function programarFinDeTurno(e) {
    const hasta = e && e.hasta ? new Date(e.hasta).getTime() : 0;
    if (finDeTurno.at === (e ? e.at : null) && finDeTurno.hasta === hasta) return;
    clearTimeout(finDeTurno.aviso);
    clearTimeout(finDeTurno.fin);
    finDeTurno = { at: e ? e.at : null, hasta, aviso: null, fin: null };
    if (!hasta || esObservador) return;
    const plan = planDelTurno(e, Date.now(), isTeacher, profile.id);
    if (plan.aviso !== null) {
        finDeTurno.aviso = setTimeout(() => {
            if (llamada) llamada.tono("aviso");
            if (isTeacher) avisarAlProfe("A " + nombreDeConectado(e.id) + " le quedan 10 segundos.");
            else decirEnClaseVoz("Te quedan 10 segundos de tu turno.");
        }, plan.aviso);
    }
    if (plan.fin !== null) finDeTurno.fin = setTimeout(() => terminoElTiempo(e), plan.fin);
}
async function terminoElTiempo(e) {
    if (!elegidoActual || elegidoActual.at !== e.at) return;   // ya lo terminó o le dio la palabra a otro
    const quien = nombreDeConectado(e.id);
    const siguiente = await siguienteMano();
    avisarAlProfe("Se acabó el tiempo de " + quien + (siguiente ? ": la palabra pasa a " + siguiente + "." : rondaDeVozTermino ? ". Terminó la ronda: hablaron todos." : "."));
}
function avisarAlProfe(texto) {
    if (llamada) llamada.anunciar(texto);
    setStatus(texto);
}

/* Terminar el turno, anotando cómo respondió ('bien', 'casi') o sin
   anotar (null). La nota va a la fila del turno; el aviso se quita. */
async function terminarElegido(resultado) {
    if (resultado && elegidoActual) {
        if (!turnoActualId) await cargarTurnos();
        if (turnoActualId) {
            const { error: errNota } = await sb.from("clase_elegidos").update({ resultado }).eq("id", turnoActualId);
            if (errNota) { console.error(errNota); setStatus("No se pudo anotar: " + errNota.message); return; }
            const t = turnosEnLaClase.get(elegidoActual.id);
            if (t) t[resultado] += 1;
        }
    }
    const { error } = await sb.from("game_state").update({ elegido: null }).eq("id", myGameStateId);
    if (error) { console.error(error); setStatus("No se pudo quitar el aviso: " + error.message); return; }
    const quien = elegidoActual ? nombreDeConectado(elegidoActual.id) : "";
    elegidoActual = null;
    programarFinDeTurno(null);
    turnoActualId = null;
    document.getElementById("elegido-caja").hidden = true;
    pintarTurnos();
    if (llamada) llamada.sincronizar();   // se terminó el turno: se le apaga el micrófono
    if (resultado) setStatus("Anotado: " + quien + " respondió " + (resultado === "bien" ? "bien" : "casi") + ".");
}

/* Lo que sesion.js hacía suelto en este punto, tal cual y en el mismo orden:
   sesion.js llama a conectarElegidoYPensar() en ese mismo lugar. */
function conectarElegidoYPensar() {

    if (document.getElementById("elegir-azar-btn")) {
        document.getElementById("elegir-azar-btn").addEventListener("click", elegirAlAzar);
        document.getElementById("elegido-otro-btn").addEventListener("click", elegirAlAzar);
        document.getElementById("elegido-bien-btn").addEventListener("click", () => terminarElegido("bien"));
        document.getElementById("elegido-casi-btn").addEventListener("click", () => terminarElegido("casi"));
        document.getElementById("elegido-listo-btn").addEventListener("click", () => terminarElegido(null));
        document.getElementById("elegido-preguntar-btn").addEventListener("click", preguntarleAlElegido);
        document.getElementById("elegido-anotar-btn").addEventListener("click", () => {
            if (elegidoActual) anotarDesde(elegidoActual.id, nombreDeConectado(elegidoActual.id));
        });
        document.getElementById("elegido-insignia-btn").addEventListener("click", () => {
            if (!elegidoActual) return;
            abrirTrofeosEnClase(elegidoActual.id, nombreDeConectado(elegidoActual.id));
            document.getElementById("trofeos-en-clase").scrollIntoView({ block: "nearest" });
        });
    }
    setInterval(() => { if (pensarActual) pintarPensar(); }, 1000);

    if (document.getElementById("pensar-btn")) {
        const sel = document.getElementById("pensar-segundos");
        PreguntaClase.TIEMPOS_PENSAR.forEach((t) => {
            const o = document.createElement("option");
            o.value = String(t.segundos);
            o.textContent = t.texto;
            if (t.segundos === 60) o.selected = true;
            sel.appendChild(o);
        });
        /* «⏳ Tiempo para pensar» abre y cierra dónde se elige el tiempo; la cuenta
           arranca con «Empezar la cuenta», y al arrancar se vuelve a cerrar. */
        const pensarAbrir = document.getElementById("pensar-abrir-btn");
        const pensarCaja = document.getElementById("pensar-caja");
        const abrirPensar = (abierta) => {
            pensarCaja.classList.toggle("hidden", !abierta);
            pensarCaja.classList.toggle("flex", abierta);
            pensarAbrir.setAttribute("aria-expanded", abierta ? "true" : "false");
        };
        pensarAbrir.addEventListener("click", () => {
            const abrir = pensarCaja.classList.contains("hidden");
            abrirPensar(abrir);
            if (abrir) sel.focus();
        });
        document.getElementById("pensar-btn").addEventListener("click", async () => {
            const segundos = parseInt(sel.value, 10) || 60;
            const texto = document.getElementById("pensar-texto").value.trim().slice(0, 140);
            // Un «at» nuevo: la base lo cambia por su hora (ver la migración).
            if (await guardarPensar({ at: new Date().toISOString(), segundos, texto: texto || null })) {
                abrirPensar(false);
                pensarAbrir.focus();
                setStatus("⏳ " + PreguntaClase.textoDeTiempo(segundos) + " para pensar: toda la clase ve la cuenta regresiva.");
            }
        });
        document.getElementById("pensar-mas-btn").addEventListener("click", () => {
            if (!pensarActual) return;
            // El mismo «at»: la base lo conserva y solo se alarga.
            guardarPensar(Object.assign({}, pensarActual, { segundos: Math.min(3600, pensarActual.segundos + PreguntaClase.PENSAR_SUMA) }));
        });
        document.getElementById("pensar-terminar-btn").addEventListener("click", () => guardarPensar(null));
        document.getElementById("pensar-elegir-btn").addEventListener("click", async () => {
            await guardarPensar(null);
            mostrarPanelAlumnos();
            elegirAlAzar();
        });
    }
}

/* La pregunta dirigida: la posición del tablero, solo para quien tiene
   el turno. El profe mira cómo la resuelve en «Respuestas en el tablero». */
async function preguntarleAlElegido() {
    if (!elegidoActual) return;
    const fen = board.fen();
    const motivo = motivoPosicionInvalida(fen);
    if (motivo) { setStatus(motivo); return; }
    const expectedPlies = Math.max(1, Math.min(6, parseInt(document.getElementById("question-plies-input").value, 10) || 1));
    const { data, error } = await crearPregunta(fen, expectedPlies, elegidoActual.id);
    if (error) { console.error(error); setStatus("No se pudo crear la pregunta: " + error.message); return; }
    setStatus("❓ Le preguntaste a " + nombreDeConectado(elegidoActual.id) + ": mira su tablero debajo del tuyo.");
    computeEngineAnswer(data.id, fen, expectedPlies);
}

/* ---------- Tiempo para pensar (game_state.pensar) ----------
   Una cuenta regresiva que ve toda la clase, sin abrir una pregunta. La
   pone el profe; la hora de arranque la pone la base, y lo que falta se
   calcula (PreguntaClase.estadoPensar). Se termina sola. */
let pensarActual = null;
let pensarDicho = "";

function pintarPensar(pensar) {
    if (pensar !== undefined) pensarActual = pensar || null;
    const caja = document.getElementById("pensar-aviso-caja");
    if (!caja) return;
    const estado = PreguntaClase.estadoPensar(pensarActual);
    caja.hidden = !estado;
    const voz = document.getElementById("pensar-voz");
    if (!estado) { pensarDicho = ""; return; }
    const texto = (pensarActual.texto || "").trim();
    const que = document.getElementById("pensar-que");
    que.hidden = !texto;
    que.textContent = texto;   // lo escribió el profe: textContent
    document.getElementById("pensar-reloj").hidden = estado.termino;
    document.getElementById("pensar-reloj").textContent = PreguntaClase.reloj(estado.quedan);
    document.getElementById("pensar-fin").hidden = !estado.termino;
    document.getElementById("pensar-profe-acciones").classList.toggle("hidden", !isTeacher);
    document.getElementById("pensar-mas-btn").hidden = estado.termino;
    document.getElementById("pensar-terminar-btn").hidden = estado.termino;
    // Elegir a alguien tiene sentido cuando ya pensaron (y lo hay en la caja del sorteo).
    document.getElementById("pensar-elegir-btn").hidden = !estado.termino || !document.getElementById("elegir-azar-btn");
    // Lo que se dice en voz: al empezar, a los 10 segundos y al terminar.
    const clave = pensarActual.at + ":" + (estado.termino ? "fin" : estado.quedan <= 10 ? "10" : "inicio");
    if (clave !== pensarDicho) {
        const antes = pensarDicho;
        pensarDicho = clave;
        if (estado.termino) voz.textContent = "Se acabó el tiempo para pensar.";
        else if (estado.quedan <= 10 && antes) voz.textContent = "Quedan 10 segundos para pensar.";
        else if (!antes || !antes.startsWith(pensarActual.at)) {
            voz.textContent = "Tiempo para pensar: " + PreguntaClase.textoDeTiempo(pensarActual.segundos) + "." + (texto ? " " + texto : "");
        }
    }
}

async function guardarPensar(pensar) {
    const { data, error } = await sb.from("game_state").update({ pensar }).eq("id", myGameStateId).select("pensar").single();
    if (error) { console.error(error); setStatus("No se pudo: " + error.message); return false; }
    // La base cambia la hora de arranque por la suya: se usa la que devuelve.
    pintarPensar(data && "pensar" in data ? data.pensar : pensar);
    return true;
}

/* Los demás ven para quién es la pregunta dirigida (el nombre viaja con
   el turno, en game_state.elegido). */
function pintarPreguntaParaOtro() {
    const linea = document.getElementById("pregunta-para-otro");
    if (!linea || isTeacher) return;
    const q = currentQuestion;
    const para = q && !q.closed_at && q.para_alumno && q.para_alumno !== profile.id ? q.para_alumno : null;
    const antes = linea.hidden;
    linea.hidden = !para;
    if (!para) return;
    const nombre = elegidoActual && elegidoActual.id === para && elegidoActual.nombre ? elegidoActual.nombre : "un compañero";
    document.getElementById("pregunta-para-otro-nombre").textContent = nombre;   // lo escribió una persona
    if (antes && claseAcc) claseAcc.decir("Tu profe le hizo una pregunta a " + nombre + ".");
}

/* La foto del elegido, grande al lado de su nombre (en el panel del
   profe). Mientras gira la ruleta cambia con cada nombre: después de la
   primera vuelta ya están todas en la memoria de la página. */
function fotoDelElegido(id, nombre) {
    const caja = document.getElementById("elegido-foto");
    if (caja && window.FotoPerfil) FotoPerfil.poner(caja, id, nombre);
}

function pintarElegido(elegido) {
    elegidoActual = elegido || null;
    programarFinDeTurno(elegidoActual);
    if (isTeacher) {
        // Al recargar, el profe vuelve a ver a quién había elegido.
        const caja = document.getElementById("elegido-caja");
        if (!caja) return;
        caja.hidden = !elegidoActual;
        if (elegidoActual) {
            document.getElementById("elegido-nombre").textContent = nombreDeConectado(elegidoActual.id);
            fotoDelElegido(elegidoActual.id, nombreDeConectado(elegidoActual.id));
            document.getElementById("elegido-titulo").textContent = elegidoActual.motivo === "mano" ? "Tiene la palabra:" : "Le toca responder a:";
        }
        return;
    }
    const overlay = document.getElementById("elegido-overlay");
    const chip = document.getElementById("elegido-chip");
    if (!overlay) return;
    pintarPreguntaParaOtro();
    const vigente = !!(elegidoActual && Date.now() - new Date(elegidoActual.at).getTime() < ELEGIDO_VIGENTE_MS);
    const soyYo = vigente && elegidoActual.id === profile.id;
    /* Los demás ven a quién eligieron, escrito y sin taparles nada: el
       aviso grande es solo para quien tiene que responder. */
    const otro = document.getElementById("elegido-otro");
    if (otro) {
        const nombre = vigente && !soyYo ? (elegidoActual.nombre || nombreDeConectado(elegidoActual.id)) : "";
        const antes = otro.dataset.at || "";
        const porMano = !!(elegidoActual && elegidoActual.motivo === "mano");
        document.getElementById("elegido-otro-antes").textContent = porMano ? "Tu profe le dio la palabra a " : "Tu profe eligió a ";
        document.getElementById("elegido-otro-despues").textContent = porMano ? "." : " para responder.";
        document.getElementById("elegido-otro-nombre").textContent = nombre;   // lo escribió una persona
        // La foto del compañero: la ve solo quien ya puede ver su perfil
        // (un invitado sin cuenta, su inicial).
        if (nombre && window.FotoPerfil) FotoPerfil.poner(document.getElementById("elegido-otro-foto"), elegidoActual.id, nombre);
        otro.hidden = !nombre;
        otro.dataset.at = nombre ? elegidoActual.at : "";
        if (nombre && antes !== elegidoActual.at && claseAcc) {
            claseAcc.decir(porMano ? "Tu profe le dio la palabra a " + nombre + "." : "Tu profe eligió a " + nombre + " para responder.");
        }
    }
    let visto = null;
    try { visto = sessionStorage.getItem(ELEGIDO_VISTO); } catch (e) {}
    const mostrarGrande = soyYo && visto !== elegidoActual.at;
    const estabaAbierto = !overlay.classList.contains("hidden");
    overlay.classList.toggle("hidden", !mostrarGrande);
    chip.hidden = !soyYo || mostrarGrande;
    // Por la mano levantada no lo «eligieron»: le dieron la palabra que pidió.
    const porManoYo = soyYo && elegidoActual.motivo === "mano";
    document.getElementById("elegido-overlay-titulo").textContent = porManoYo ? "¡Tienes la palabra!" : "¡Te eligieron para responder!";
    document.getElementById("elegido-overlay-texto").textContent = porManoYo
        ? "Tu profe vio tu mano levantada. ¡Adelante!" : "Tu profe te va a hacer una pregunta. ¡Tú puedes!";
    chip.textContent = porManoYo ? "🗣️ Tienes la palabra." : "🎯 Te toca responder: tu profe te eligió.";
    if (mostrarGrande && !estabaAbierto) {
        enfocarCuandoSeVea(document.getElementById("elegido-overlay-ok"));
        if (claseAcc) claseAcc.decir(porManoYo ? "¡Tienes la palabra! Tu profe vio tu mano levantada."
            : "¡Te eligieron para responder! Tu profe te va a hacer una pregunta.");
    }
}

/* Lo que sesion.js hacía suelto en este punto, tal cual y en el mismo orden:
   sesion.js llama a conectarAvisoDelElegido() en ese mismo lugar. */
function conectarAvisoDelElegido() {

    if (document.getElementById("elegido-overlay-ok")) {
        document.getElementById("elegido-overlay-ok").addEventListener("click", () => {
            if (elegidoActual) { try { sessionStorage.setItem(ELEGIDO_VISTO, elegidoActual.at); } catch (e) {} }
            pintarElegido(elegidoActual);
        });
    }
}

/*! rev bfb5bbb0d2d82f9f */
