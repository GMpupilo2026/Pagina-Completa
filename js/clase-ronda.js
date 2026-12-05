/* El código de sesion.html.

   La ronda rápida: varias posiciones de Táctica seguidas, cada una una
   pregunta con tiempo (la de siempre), que se califica sola con la solución
   del ejercicio. Al final, el resultado de la ronda y su podio. Ver «La ronda
   rápida» en docs/decisiones/clase-en-vivo.md.

   La misma ronda da también un test entero de «Mide tu fuerza»: sus 8
   posiciones en el orden del libro, con el tiempo del libro para cada una, y
   al final la jugada de cada alumno, sus puntos, su nota y su fuerza en Elo
   con la tabla del libro (js/mtf-fuerza.js). Ver «"Mide tu fuerza" en la
   clase» en el mismo archivo.

   Como las demás partes de la clase (ver «sesion.js en partes»), es un script
   clásico cargado ANTES que sesion.js: usa lo de sesion.js (board, sb,
   crearPregunta, aplicarPosicionEnClase, setStatus…) solo dentro de
   funciones. La parte que no toca la página (RondaRapida) es pura, para
   poder probarla sola. */

window.RondaRapida = (function () {
    const TAMANO = 5;

    // Cinco al azar de los que se ven (sin repetir). `azar` para las pruebas.
    function elegir(ids, cuantos, azar) {
        const r = azar || Math.random;
        const copia = (ids || []).slice();
        for (let i = copia.length - 1; i > 0; i--) {
            const j = Math.floor(r() * (i + 1));
            [copia[i], copia[j]] = [copia[j], copia[i]];
        }
        return copia.slice(0, cuantos || TAMANO);
    }

    /* Buena: la primera jugada de la solución, o cualquier mate (los bancos
       guardan UNA solución y a veces hay más de un mate). */
    /* `jugadas` ([{from, to}]) es la clave de «Mide tu fuerza», la misma de
       Exámenes: vale si la jugada va de una de esas casillas a la otra. */
    function esBuena(fen, moves, solucion, jugadas) {
        const primera = (moves || [])[0];
        if (!primera || typeof Chess === "undefined") return false;
        let m = null, g = null;
        try { g = new Chess(fen); m = g.move(primera, { sloppy: true }); } catch (e) { m = null; }
        if (!m) return false;
        if (g.in_checkmate()) return true;
        if (Array.isArray(jugadas) && jugadas.length) return jugadas.some((j) => j.from === m.from && j.to === m.to);
        return !!(solucion && solucion[0] && window.RepasoClase && window.RepasoClase.igualJugada(fen, primera, solucion[0]));
    }

    // La primera jugada que contestó, en SAN de chess.js (Nxd5): se pasa a
    // la del libro (Cxd5) al mostrarla, con ComandosTablero.
    function escrita(fen, moves) {
        const primera = (moves || [])[0];
        if (!primera) return "";
        try { const g = new Chess(fen); const m = g.move(primera, { sloppy: true }); if (m) return m.san; } catch (e) { /* tal cual */ }
        return String(primera);
    }

    /* El resultado de un test de «Mide tu fuerza»: por alumno, su jugada en
       cada posición (o nada), sus puntos del libro, su nota de 10 y su fuerza.
       `preguntas` es [{id, fen, elo}] en el orden en que salieron; lo que no
       contestó cuenta como no resuelto (en el libro, una en blanco vale 0).
       Van solo los que contestaron alguna, ordenados por fuerza. */
    function resultadoMtf(preguntas, respuestas, nombres) {
        const por = {};
        (respuestas || []).forEach((a) => {
            const x = por[a.student_id] = por[a.student_id] || { id: a.student_id, nombre: (nombres || {})[a.student_id] || "Alumno", resp: {} };
            x.resp[a.question_id] = a;
        });
        return Object.values(por).map((x) => {
            const celdas = preguntas.map((p) => {
                const a = x.resp[p.id];
                return a ? { respondida: true, buena: a.is_correct === true, jugada: escrita(p.fen, a.moves) } : { respondida: false, buena: false, jugada: "" };
            });
            const f = window.MtfFuerza ? window.MtfFuerza.fuerza(preguntas.map((p, i) => ({ elo: p.elo, buena: celdas[i].buena }))) : null;
            const buenas = celdas.filter((c) => c.buena).length;
            return { id: x.id, nombre: x.nombre, celdas, buenas, fuerza: f,
                puntos: 5 * buenas, maximo: 5 * preguntas.length,
                nota: preguntas.length ? Math.round(100 * buenas / preguntas.length) / 10 : 0 };
        }).sort((a, b) => ((b.fuerza && b.fuerza.elo) || 0) - ((a.fuerza && a.fuerza.elo) || 0)
            || b.buenas - a.buenas || String(a.nombre).localeCompare(String(b.nombre)));
    }

    /* La hoja de cálculo (CSV con punto y coma, que Excel en español abre por
       columnas). Lo que empieza con =, +, - o @ va con un apóstrofo delante,
       para que la hoja no lo tome por fórmula. */
    function csvMtf(nombre, preguntas, lista) {
        const es = (san) => window.ComandosTablero ? window.ComandosTablero.sanEspanol(san) : san;
        const celda = (v) => {
            let t = v == null ? "" : String(v);
            if (/^[=+\-@]/.test(t)) t = "'" + t;
            return /[";\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
        };
        const filas = [["Test", nombre].map(celda).join(";"),
            ["Alumno"].concat(preguntas.map((_, i) => "Posición " + (i + 1)), ["Puntos", "De", "Nota (de 10)", "Elo", "Margen"]).map(celda).join(";")];
        lista.forEach((x) => {
            filas.push([x.nombre].concat(x.celdas.map((c) => !c.respondida ? "sin contestar" : (c.buena ? "buena: " : "mala: ") + es(c.jugada)),
                [x.puntos, x.maximo, String(x.nota).replace(".", ","), x.fuerza ? x.fuerza.texto : "", x.fuerza && x.fuerza.margen && !x.fuerza.tope ? "± " + x.fuerza.margen : ""]).map(celda).join(";"));
        });
        return "\ufeff" + filas.join("\r\n") + "\r\n";
    }

    /* El resultado: cuántas buenas tuvo cada uno, ordenado, con puesto
       compartido en el empate (como el podio de la clase). `nombres` es
       {id: nombre}. Van también los que contestaron y no acertaron ninguna. */
    function resultado(respuestas, nombres) {
        const por = {};
        (respuestas || []).forEach((a) => {
            const x = por[a.student_id] = por[a.student_id] || { id: a.student_id, nombre: (nombres || {})[a.student_id] || "Alumno", buenas: 0, contestadas: 0 };
            x.contestadas += 1;
            if (a.is_correct === true) x.buenas += 1;
        });
        const lista = Object.values(por).sort((a, b) => b.buenas - a.buenas || String(a.nombre).localeCompare(String(b.nombre)));
        let puesto = 0, anterior = null;
        lista.forEach((x, i) => { if (x.buenas !== anterior) { puesto = i + 1; anterior = x.buenas; } x.puesto = puesto; });
        return lista;
    }

    return { TAMANO, elegir, esBuena, escrita, resultado, resultadoMtf, csvMtf };
})();

let ronda = null;          // {ejercicios, i, segundos, preguntas: [{id, fen, solucion, jugadas, elo}], cierre, mtf}
let ultimaRonda = null;    // el resultado de la última, para el podio

function pintarRonda(estado) {
    const enCurso = document.getElementById("ronda-en-curso");
    if (!enCurso) return;
    enCurso.hidden = !ronda;
    if (estado !== undefined) document.getElementById("ronda-estado").textContent = estado;
}

// `mtf`: {nombre} cuando la ronda es un test de «Mide tu fuerza».
async function empezarRonda(ejercicios, mtf) {
    if (ronda) { setStatus("Ya hay una ronda en curso: termínala antes de empezar otra."); return; }
    if (partidaClase) { setStatus("Hay una partida de la clase en curso: termínala antes de empezar una ronda."); return; }
    if (cuestionarioEnJuego) { setStatus("Hay un cuestionario en juego: termínalo antes de empezar una ronda."); return; }
    if (!ejercicios.length) return;
    const sel = document.getElementById("ronda-segundos");
    ronda = { ejercicios, i: -1, segundos: (sel && parseInt(sel.value, 10)) || 30, preguntas: [], cierre: null, mtf: mtf || null };
    document.getElementById("ronda-resultado").hidden = true;
    activateTeacherTab("preguntar");
    document.getElementById("ronda-caja").open = true;
    pintarRonda();
    await siguienteDeLaRonda();
}

async function siguienteDeLaRonda() {
    if (!ronda) return;
    ronda.i += 1;
    if (ronda.i >= ronda.ejercicios.length) { await terminarRonda(); return; }
    const ex = ronda.ejercicios[ronda.i];
    const n = ronda.ejercicios.length;
    if (!(await aplicarPosicionEnClase(ex.fen))) { await terminarRonda("La posición " + (ronda.i + 1) + " no se pudo mandar: la ronda terminó."); return; }
    const segundos = ex.segundos || ronda.segundos;
    // En un test de «Mide tu fuerza» la pregunta dice lo que dice el libro
    // arriba del diagrama: el tema, quién juega y la última jugada del rival.
    const prompt = ronda.mtf
        ? "📘 " + ronda.mtf.corto + " · " + (ronda.i + 1) + " de " + n + ". " + (ex.enunciado || "")
        : "⚡ Ronda rápida: " + (ronda.i + 1) + " de " + n;
    const { data, error } = await crearPregunta(ex.fen, 1, null, false, { prompt, tiempo: segundos, dificultad: ex.rating });
    if (error || !data) { console.error(error); await terminarRonda("No se pudo abrir la pregunta: la ronda terminó."); return; }
    ronda.preguntas.push({ id: data.id, fen: ex.fen, solucion: ex.solucion || null, jugadas: ex.jugadas || null, elo: ex.elo });
    // La base acepta respuestas hasta 5 segundos después del plazo: se cierra un poco después.
    ronda.cierre = setTimeout(cerrarDeLaRonda, (segundos + 6) * 1000);
    pintarRonda((ronda.mtf ? "📘 " : "⚡ ") + "Posición " + (ronda.i + 1) + " de " + n + ": la clase está contestando (" + PreguntaClase.textoDeTiempo(segundos) + ").");
    computeEngineAnswer(data.id, ex.fen, 1);
}

// Cierra la pregunta de ahora, la califica y pasa a la siguiente.
async function cerrarDeLaRonda() {
    if (!ronda || !ronda.preguntas.length) return;
    clearTimeout(ronda.cierre);
    ronda.cierre = null;
    const p = ronda.preguntas[ronda.preguntas.length - 1];
    await sb.from("questions").update({ closed_at: new Date().toISOString() }).eq("id", p.id);
    await calificarDeLaRonda(p);
    if (!ronda) return;
    pintarRonda("Listo la " + (ronda.i + 1) + ". Viene la siguiente…");
    setTimeout(siguienteDeLaRonda, 1500);
}

/* Se califica sola: la solución del ejercicio es conocida. Así cuenta para
   los puntos y los trofeos como si el profe la hubiera marcado. Van dos
   pedidos como mucho (las buenas y las malas), no uno por alumno: con la
   clase entera eran veinte viajes en fila antes de la siguiente pregunta. */
async function calificarDeLaRonda(p) {
    const { data } = await sb.from("question_answers").select("id, student_id, moves, is_correct").eq("question_id", p.id);
    const cambian = { true: [], false: [] };
    for (const a of data || []) {
        const bien = RondaRapida.esBuena(p.fen, a.moves, p.solucion, p.jugadas);
        if (a.is_correct !== bien) cambian[bien].push(a.id);
    }
    await Promise.all([true, false].filter((bien) => cambian[bien].length).map((bien) =>
        sb.from("question_answers").update({ is_correct: bien }).in("id", cambian[bien])));
}

async function terminarRonda(mensaje) {
    if (!ronda) return;
    const r = ronda;
    clearTimeout(r.cierre);
    ronda = null;
    pintarRonda("");
    // La que estaba abierta se cierra y se califica igual: lo contestado cuenta.
    const abierta = r.preguntas[r.preguntas.length - 1];
    if (abierta && r.cierre !== null) {
        await sb.from("questions").update({ closed_at: new Date().toISOString() }).eq("id", abierta.id);
        await calificarDeLaRonda(abierta);
    }
    const ids = r.preguntas.map((p) => p.id);
    const { data: resp } = ids.length ? await sb.from("question_answers").select("student_id, is_correct, question_id, moves").in("question_id", ids) : { data: [] };
    const alumnos = [...new Set((resp || []).map((a) => a.student_id))];
    const { data: perfiles } = alumnos.length ? await sb.from("profiles").select("id, full_name, email").in("id", alumnos) : { data: [] };
    const nombres = {};
    (perfiles || []).forEach((p) => { nombres[p.id] = p.full_name || p.email; });
    ultimaRonda = { total: r.preguntas.length, lista: RondaRapida.resultado(resp, nombres) };
    if (r.mtf) {
        ultimaRonda.mtf = { nombre: r.mtf.nombre, preguntas: r.preguntas, lista: RondaRapida.resultadoMtf(r.preguntas, resp, nombres) };
    }
    pintarResultadoDeLaRonda();
    setStatus(mensaje || "⚡ Terminó la ronda rápida: " + r.preguntas.length + (r.preguntas.length === 1 ? " posición." : " posiciones."));
}

function pintarResultadoDeLaRonda() {
    const caja = document.getElementById("ronda-resultado");
    const lista = document.getElementById("ronda-resultado-lista");
    lista.innerHTML = "";
    caja.hidden = !ultimaRonda;
    if (!ultimaRonda) return;
    const t = document.createElement("p");
    t.className = "font-semibold text-brand-800 dark:text-brand-100";
    t.textContent = "Resultado de la ronda (" + ultimaRonda.total + (ultimaRonda.total === 1 ? " posición)" : " posiciones)");
    lista.appendChild(t);
    if (!ultimaRonda.lista.length) {
        const p = document.createElement("p");
        p.textContent = "Nadie contestó.";
        lista.appendChild(p);
        document.getElementById("ronda-podio-btn").hidden = true;
        document.getElementById("ronda-csv-btn").hidden = true;
        return;
    }
    // Un test de «Mide tu fuerza»: la tabla con todo, en vez de la lista.
    document.getElementById("ronda-csv-btn").hidden = !ultimaRonda.mtf;
    if (ultimaRonda.mtf) {
        pintarTablaMtf(lista, ultimaRonda.mtf);
        document.getElementById("ronda-podio-btn").hidden = !ultimaRonda.lista.some((x) => x.buenas > 0);
        return;
    }
    const ol = document.createElement("ol");
    ol.className = "mt-1 space-y-0.5";
    ultimaRonda.lista.forEach((x) => {
        const li = document.createElement("li");
        // El nombre lo escribió una persona: textContent.
        li.textContent = (PuntosClase.medalla(x.puesto) ? PuntosClase.medalla(x.puesto) + " " : "") + x.puesto + ".º " + x.nombre
            + " — " + x.buenas + " de " + ultimaRonda.total + (x.buenas === 1 ? " buena" : " buenas");
        ol.appendChild(li);
    });
    lista.appendChild(ol);
    document.getElementById("ronda-podio-btn").hidden = !ultimaRonda.lista.some((x) => x.buenas > 0);
}

/* La tabla de un test de «Mide tu fuerza»: una fila por alumno, su jugada en
   cada posición, sus puntos, su nota y su fuerza. Los nombres los escribió
   una persona: todo por textContent. La marca (✅ ❌ ⬜) va con su palabra
   para el lector de pantalla: el color nunca va solo. */
function pintarTablaMtf(lista, mtf) {
    // La explicación va arriba y fuera de la caja que se desliza: como
    // leyenda de la tabla se estiraba con ella y se cortaba en la columna.
    const expl = document.createElement("p");
    expl.className = "mt-1 text-xs text-brand-500 dark:text-brand-300";
    expl.textContent = mtf.nombre + ": la fuerza en Elo con la tabla del libro, los puntos como en el libro (5 por posición, sin el ajuste del tiempo), la nota de 10 y la jugada de cada quien en cada posición.";
    lista.appendChild(expl);
    const caja = document.createElement("div");
    caja.className = "mt-2 overflow-x-auto";
    const tabla = document.createElement("table");
    tabla.id = "ronda-tabla-mtf";
    tabla.className = "text-xs border-collapse";
    const cap = document.createElement("caption");
    cap.className = "sr-only";
    cap.textContent = "Resultado de " + mtf.nombre;
    tabla.appendChild(cap);
    const th = (t, fila) => {
        const c = document.createElement("th");
        c.scope = fila ? "row" : "col";
        c.className = "px-1.5 py-1 " + (fila ? "text-left font-semibold" : "text-center border-b border-brand-200 dark:border-brand-700");
        c.textContent = t;
        return c;
    };
    const td = (t) => { const c = document.createElement("td"); c.className = "px-1.5 py-1 text-center whitespace-nowrap"; c.textContent = t; return c; };
    const cab = document.createElement("tr");
    // Lo que más importa, al lado del nombre: en la columna de la clase la
    // tabla no cabe entera y lo de la derecha queda para deslizar.
    cab.appendChild(th("Alumno"));
    ["Elo", "Puntos", "Nota"].forEach((t) => cab.appendChild(th(t)));
    mtf.preguntas.forEach((_, i) => cab.appendChild(th(String(i + 1))));
    const thead = document.createElement("thead");
    thead.appendChild(cab);
    tabla.appendChild(thead);
    const tbody = document.createElement("tbody");
    mtf.lista.forEach((x) => {
        const tr = document.createElement("tr");
        tr.appendChild(th(x.nombre, true));
        const elo = td(x.fuerza ? MtfFuerza.textoCorto(x.fuerza).replace(/^Elo /, "") : "—");
        elo.classList.add("font-semibold");
        tr.appendChild(elo);
        tr.appendChild(td(x.puntos + "/" + x.maximo));
        tr.appendChild(td(String(x.nota).replace(".", ",")));
        x.celdas.forEach((c) => {
            const celda = td("");
            const marca = document.createElement("span");
            marca.setAttribute("aria-hidden", "true");
            marca.textContent = !c.respondida ? "⬜" : c.buena ? "✅ " : "❌ ";
            const sr = document.createElement("span");
            sr.className = "sr-only";
            sr.textContent = !c.respondida ? "sin contestar" : c.buena ? "buena: " : "mala: ";
            // Guardada en inglés (chess.js); se ve como en el libro, o dicha para quien no ve.
            celda.append(marca, sr, document.createTextNode(window.ComandosTablero ? ComandosTablero.jugadaParaMostrar(c.jugada) : c.jugada));
            tr.appendChild(celda);
        });
        tbody.appendChild(tr);
    });
    tabla.appendChild(tbody);
    caja.appendChild(tabla);
    lista.appendChild(caja);
    const nota = document.createElement("p");
    nota.className = "mt-1 text-xs text-brand-500 dark:text-brand-300";
    nota.textContent = "Con un test solo (8 posiciones) el margen es amplio: va entre paréntesis. Las respuestas quedan guardadas en la clase; la hoja de cálculo es para tenerlo todo a mano.";
    lista.appendChild(nota);
}

function bajarCsvDeLaRonda() {
    if (!ultimaRonda || !ultimaRonda.mtf) return;
    const m = ultimaRonda.mtf;
    const blob = new Blob([RondaRapida.csvMtf(m.nombre, m.preguntas, m.lista)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica" }).format(new Date());
    a.download = m.nombre.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") + "-" + hoy + ".csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- Elegir el test de «Mide tu fuerza» ----------
   Los bancos están detrás del candado del worker, como en Exámenes: se
   ofrecen solo los volúmenes que esta cuenta puede bajar (puede_bajar), y
   se bajan recién cuando se pide la lista. Armar el test es el mismo código
   de Exámenes (js/examen-banco.js, que se carga acá recién entonces): la
   misma clave —la jugada del libro y cualquier mate— y la misma dificultad. */
let mtfClaseListo = false;

function cargarScriptRonda(src) {
    return new Promise((ok, mal) => {
        const s = document.createElement("script");
        s.src = src;
        s.onload = () => ok();
        s.onerror = () => mal(new Error("No se pudo cargar " + src));
        document.head.appendChild(s);
    });
}

async function abrirMtfClase() {
    const btn = document.getElementById("mtf-clase-cargar");
    const caja = document.getElementById("mtf-clase-elegir");
    const estado = document.getElementById("mtf-clase-estado");
    if (mtfClaseListo) {
        caja.hidden = !caja.hidden;
        btn.setAttribute("aria-expanded", String(!caja.hidden));
        return;
    }
    btn.disabled = true;
    estado.textContent = "Cargando los tests de «Mide tu fuerza»…";
    try {
        if (!window.ExamenBanco) await cargarScriptRonda("js/examen-banco.js");
        const EB = window.ExamenBanco;
        const vols = Array.from({ length: EB.MTF_VOLUMENES }, (_, i) => i + 1);
        const pueden = await Promise.all(vols.map((v) => sb.rpc("puede_bajar", { p_producto: EB.productoMtf(v), p_basta_acceso: false })
            .then(({ data }) => data === true, () => false)));
        const mios = vols.filter((v, i) => pueden[i]);
        if (!mios.length) { estado.textContent = "Tu cuenta no tiene ningún volumen de «Mide tu fuerza»."; return; }
        await EB.cargarMideTuFuerza(mios);
        const sel = document.getElementById("mtf-clase-test");
        sel.innerHTML = "";
        let grupo = null, destino = sel;
        // Solo los tests: en la clase se hace un test entero, no un nivel ni un volumen.
        EB.testsDeMideTuFuerza().filter((o) => /^\d+:\d+$/.test(o.valor)).forEach((o) => {
            if (o.grupo !== grupo) { grupo = o.grupo; destino = document.createElement("optgroup"); destino.label = o.grupo; sel.appendChild(destino); }
            const op = document.createElement("option");
            op.value = o.valor;
            op.textContent = o.texto;
            destino.appendChild(op);
        });
        mtfClaseListo = true;
        caja.hidden = false;
        btn.setAttribute("aria-expanded", "true");
        estado.textContent = "";
    } catch (e) {
        console.error(e);
        estado.textContent = "No se pudieron cargar los tests: " + e.message;
    } finally {
        btn.disabled = false;
    }
}

async function empezarMtfClase() {
    const EB = window.ExamenBanco;
    const valor = document.getElementById("mtf-clase-test").value;
    if (!EB || !valor) return;
    const items = EB.armar({ fuente: "mide-tu-fuerza", mtf: valor, cantidad: 100 });
    if (!items.length) { document.getElementById("mtf-clase-estado").textContent = "Ese test no trae posiciones."; return; }
    const tiempo = document.getElementById("mtf-clase-tiempo").value;
    const ejercicios = items.map((q) => ({
        fen: q.visible.fen, enunciado: q.visible.enunciado, jugadas: q.clave.jugadas, elo: q.clave.elo,
        // El rating del ejercicio, del que salen los puntos de la clase, como
        // en la ronda de Táctica.
        rating: q.rating,
        segundos: tiempo === "libro" ? q.segundos_libro : parseInt(tiempo, 10),
    }));
    // El nombre entero (con el tema) para el resultado; el corto para cada
    // pregunta, cuyo enunciado ya empieza con el tema.
    const [vol, test] = valor.split(":");
    await empezarRonda(ejercicios, { nombre: EB.nombreDeMideTuFuerza(valor), corto: "Mide tu fuerza " + vol + ", test " + test });
}

// El podio de la ronda, en el mismo game_state.podio que el de la clase, con su título.
async function mostrarPodioDeLaRonda() {
    if (!ultimaRonda) return;
    const cb = document.getElementById("podio-con-nombres");
    const conNombres = cb ? cb.checked : true;
    const podio = {
        at: new Date().toISOString(), con_nombres: conNombres, titulo: "Podio de la ronda rápida",
        lineas: ultimaRonda.lista.filter((x) => x.buenas > 0).slice(0, 100)
            .map((x) => ({ id: x.id, nombre: conNombres ? x.nombre : null, puntos: x.buenas, puesto: x.puesto })),
    };
    const { error } = await sb.from("game_state").update({ podio }).eq("id", myGameStateId);
    if (error) { console.error(error); setStatus("No se pudo mostrar el podio: " + error.message); return; }
    pintarPodio(podio);
    setStatus("🏆 La clase ve el podio de la ronda rápida" + (conNombres ? ", con los nombres." : ", sin nombres."));
}

if (document.getElementById("ronda-siguiente-btn")) {
    document.getElementById("ronda-siguiente-btn").addEventListener("click", cerrarDeLaRonda);
    document.getElementById("ronda-terminar-btn").addEventListener("click", () => terminarRonda());
    document.getElementById("ronda-podio-btn").addEventListener("click", mostrarPodioDeLaRonda);
    document.getElementById("ronda-csv-btn").addEventListener("click", bajarCsvDeLaRonda);
    document.getElementById("mtf-clase-cargar").addEventListener("click", abrirMtfClase);
    document.getElementById("mtf-clase-empezar").addEventListener("click", empezarMtfClase);
}

/*! rev bfb5bbb0d2d82f9f */
