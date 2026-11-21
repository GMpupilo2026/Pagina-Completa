/* El código de sesion.html.

   La clase en vivo: de dónde sale lo que se pregunta y se practica. Táctica
   por tema (grupo → tema → dificultad → ejercicio) y Habilidades, los Tipos de
   entrenamiento (tipo → nivel → ejercicio).
   Salió de js/sesion.js tal cual (ver «sesion.js en partes» en
   docs/decisiones/clase-en-vivo.md). Es un script clásico que sesion.html carga
   ANTES de sesion.js, y SOLO DECLARA: funciones y variables con un valor fijo.
   Lo que sesion.js hacía suelto en medio de estas funciones (enganchar
   botones, arrancar un setInterval) va en las funciones conectar…(), y
   sesion.js las llama en el mismo punto donde estaba ese código: el orden en
   que corre todo es el de antes. Usa lo de sesion.js (board, sb, profile,
   isTeacher, setStatus…) solo dentro de funciones, que corren cuando
   sesion.js ya cargó. */

// ---------- Táctica por tema (cascada grupo → tema → dificultad → ejercicio) ----------
// Reutiliza la misma base de datos de Entrenamiento (entreno/data/temas.json: 74 temas
// de lichess.org/training/themes, ~3600 ejercicios verificados con python-chess) para
// que el profesor pueda elegir un ejercicio concreto y preguntárselo a la clase con un
// clic, sin salir de la sesión en vivo — "Preguntar" hace exactamente lo mismo que el
// botón de la pestaña Preguntar (transmite la posición y crea la pregunta), solo que
// la posición viene de esta base en vez del tablero armado a mano.
let tacticsData = null; // { groups, themes: {key: [puzzleId,...]}, puzzles: {id: {fen,solution,rating,mate,...}} }
let tacticsLoadPromise = null;
let tacticsView = { level: "groups" }; // groups | themes | difficulty | exercises

function ensureTacticsLoaded() {
    if (tacticsData || tacticsLoadPromise) return tacticsLoadPromise;
    tacticsLoadPromise = fetch("entreno/data/temas.json")
        .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then((data) => { tacticsData = data; renderTacticsView(); })
        .catch((e) => {
            console.error(e);
            tacticsLoadPromise = null;
            document.getElementById("tactics-body").innerHTML =
                '<p class="text-sm text-red-500 dark:text-red-400">No se pudo cargar la base de ejercicios. Recarga la página e inténtalo de nuevo.</p>';
        });
    return tacticsLoadPromise;
}

const TACTICS_DIFF_LABELS = ["🟢 Fácil", "🟡 Media", "🔴 Difícil"];

// Cada tema ya viene ordenado de fácil a difícil por rating (ver
// entreno/data/construir_temas.py) — repartirlo en tercios da tres tandas de
// dificultad creciente sin tener que volver a ordenar nada aquí.
//
// Los temas de táctica de la casa (Ataque doble, Última línea, los enroques…)
// no traen rating: partirlos en «Fácil/Media/Difícil» era un reparto que no
// medía nada, con el rótulo «ELO NaN–NaN». Van en una sola tanda.
const tacticsRating = (id) => (typeof tacticsData.puzzles[id].rating === "number" ? tacticsData.puzzles[id].rating : null);
function tacticsThemeBuckets(themeKey) {
    const ids = tacticsData.themes[themeKey] || [];
    if (ids.length && !ids.some((id) => tacticsRating(id) !== null)) return [ids];
    const third = Math.ceil(ids.length / 3) || 1;
    return [ids.slice(0, third), ids.slice(third, third * 2), ids.slice(third * 2)].filter((b) => b.length);
}

function tacticsBackBtn(label, onClick) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "text-xs font-semibold text-accent-600 dark:text-accent-400 hover:underline";
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    return btn;
}

function renderTacticsView() {
    const body = document.getElementById("tactics-body");
    if (!tacticsData) { body.innerHTML = '<p class="text-sm text-brand-450 dark:text-brand-350">Cargando temas…</p>'; return; }
    body.innerHTML = "";
    // La cascada repinta el cuerpo entero en cada paso: las filas de la vista
    // anterior ya no están en la página.
    vistaPreviaTactica.reiniciar();

    if (tacticsView.level === "themes" || tacticsView.level === "difficulty" || tacticsView.level === "exercises") {
        const group = tacticsData.groups.find((g) => g.id === tacticsView.groupId);
        if (tacticsView.level === "themes") {
            body.appendChild(tacticsBackBtn("‹ Grupos", () => { tacticsView = { level: "groups" }; renderTacticsView(); }));
        } else if (tacticsView.level === "difficulty") {
            body.appendChild(tacticsBackBtn("‹ " + (group ? group.title : "Temas"), () => { tacticsView = { level: "themes", groupId: tacticsView.groupId }; renderTacticsView(); }));
        } else {
            body.appendChild(tacticsBackBtn("‹ " + tacticsView.themeName, () => { tacticsView = Object.assign({}, tacticsView, { level: "difficulty" }); renderTacticsView(); }));
        }
    }

    if (tacticsView.level === "groups") {
        const list = document.createElement("div");
        list.className = "space-y-1.5";
        tacticsData.groups.forEach((group) => {
            const n = group.themes.filter((t) => (tacticsData.themes[t.key] || []).length).length;
            if (!n) return; // grupo sin ningún tema con ejercicios en la base local
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "w-full text-left text-sm font-semibold px-3 py-2.5 rounded-lg bg-brand-50 hover:bg-brand-100 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-800 dark:text-white flex items-center justify-between gap-2 transition-colors";
            btn.innerHTML = "<span>" + group.title + "</span><span class=\"text-brand-450 dark:text-brand-350 font-normal shrink-0\">" + n + (n === 1 ? " tema ›" : " temas ›") + "</span>";
            btn.addEventListener("click", () => { tacticsView = { level: "themes", groupId: group.id }; renderTacticsView(); });
            list.appendChild(btn);
        });
        body.appendChild(list);
        return;
    }

    if (tacticsView.level === "themes") {
        const group = tacticsData.groups.find((g) => g.id === tacticsView.groupId);
        const title = document.createElement("p");
        title.className = "font-semibold text-brand-800 dark:text-white text-sm mt-2 mb-2";
        title.textContent = group ? group.title : "";
        body.appendChild(title);
        const list = document.createElement("div");
        list.className = "space-y-1.5";
        (group ? group.themes : []).forEach((theme) => {
            const available = (tacticsData.themes[theme.key] || []).length;
            if (!available) return;
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "w-full text-left text-sm px-3 py-2.5 rounded-lg bg-brand-50 hover:bg-brand-100 dark:bg-brand-800 dark:hover:bg-brand-700 transition-colors";
            btn.innerHTML = '<span class="font-semibold text-brand-800 dark:text-white">' + theme.name + "</span>" +
                '<span class="block text-xs text-brand-450 dark:text-brand-350 mt-0.5">' + theme.desc + "</span>" +
                '<span class="block text-xs text-accent-700 dark:text-accent-400 mt-1">' + available + " ejercicios ›</span>";
            btn.addEventListener("click", () => { tacticsView = { level: "difficulty", groupId: group.id, themeKey: theme.key, themeName: theme.name }; renderTacticsView(); });
            list.appendChild(btn);
        });
        body.appendChild(list);
        return;
    }

    if (tacticsView.level === "difficulty") {
        const title = document.createElement("p");
        title.className = "font-semibold text-brand-800 dark:text-white text-sm mt-2 mb-2";
        title.textContent = tacticsView.themeName;
        body.appendChild(title);
        const list = document.createElement("div");
        list.className = "space-y-1.5";
        const tandas = tacticsThemeBuckets(tacticsView.themeKey);
        tandas.forEach((ids, i) => {
            const ratings = ids.map(tacticsRating).filter((r) => r !== null);
            const rango = ratings.length ? "ELO " + Math.min.apply(null, ratings) + "–" + Math.max.apply(null, ratings) : "Sin ELO";
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "w-full text-left text-sm font-semibold px-3 py-2.5 rounded-lg bg-brand-50 hover:bg-brand-100 dark:bg-brand-800 dark:hover:bg-brand-700 text-brand-800 dark:text-white flex items-center justify-between gap-2 transition-colors";
            btn.innerHTML = "<span>" + (tandas.length === 1 && !ratings.length ? "📋 Todos" : TACTICS_DIFF_LABELS[i]) + "</span><span class=\"text-brand-450 dark:text-brand-350 font-normal shrink-0\">" + rango + " · " + ids.length + " ›</span>";
            btn.addEventListener("click", () => { tacticsView = Object.assign({}, tacticsView, { level: "exercises", diffIndex: i }); renderTacticsView(); });
            list.appendChild(btn);
        });
        body.appendChild(list);
        return;
    }

    if (tacticsView.level === "exercises") {
        const ids = tacticsThemeBuckets(tacticsView.themeKey)[tacticsView.diffIndex] || [];
        // Cuántos son y el interruptor para verlos todos de una: el rótulo de
        // cada fila ("3. ELO 1397") no dice nada de la posición, así que elegir
        // cuál dar es mirarlas.
        const barra = document.createElement("div");
        barra.className = "flex items-center justify-between gap-2 mt-2";
        const cuenta = document.createElement("p");
        cuenta.className = "text-xs text-brand-450 dark:text-brand-350 min-w-0 truncate";
        cuenta.textContent = ids.length + (ids.length === 1 ? " ejercicio" : " ejercicios");
        barra.append(cuenta, vistaPreviaTactica.control());
        // La ronda rápida (js/clase-ronda.js): 5 de estos al azar, uno tras otro.
        const rondaBtn = document.createElement("button");
        rondaBtn.type = "button";
        rondaBtn.className = "mt-2 w-full text-xs font-semibold px-3 py-2 rounded-lg bg-accent-500 hover:bg-accent-600 text-brand-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
        rondaBtn.textContent = "⚡ Ronda rápida con " + Math.min(RondaRapida.TAMANO, ids.length) + " de estos, al azar";
        rondaBtn.addEventListener("click", () => empezarRonda(RondaRapida.elegir(ids, RondaRapida.TAMANO)
            .map((id) => ({ fen: tacticsData.puzzles[id].fen, solucion: tacticsData.puzzles[id].solution, rating: tacticsData.puzzles[id].rating }))));
        body.appendChild(barra);
        let rondaFila = null;
        if (ids.length) {
            // El tiempo por posición, al lado del botón que la arranca.
            const fila = document.createElement("div");
            fila.className = "flex items-center gap-2 mt-2";
            const etiqueta = document.createElement("label");
            etiqueta.className = "text-xs text-brand-500 dark:text-brand-300 shrink-0";
            etiqueta.htmlFor = "ronda-segundos";
            etiqueta.textContent = "Tiempo por posición";
            const sel = document.createElement("select");
            sel.id = "ronda-segundos";
            sel.className = "text-xs bg-white dark:bg-brand-800 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-1.5 text-brand-700 dark:text-brand-200 focus:outline-none focus:ring-2 focus:ring-accent-500";
            [[20, "20 segundos"], [30, "30 segundos"], [45, "45 segundos"], [60, "1 minuto"]].forEach(([v, t]) => {
                const o = document.createElement("option");
                o.value = String(v);
                o.textContent = t;
                if (v === 30) o.selected = true;
                sel.appendChild(o);
            });
            fila.append(etiqueta, sel);
            rondaFila = fila;
        }
        const list = document.createElement("ul");
        list.className = "space-y-2 mt-2 max-h-96 overflow-y-auto pr-1";
        ids.forEach((id, i) => {
            const ex = tacticsData.puzzles[id];
            const li = document.createElement("li");
            li.className = "bg-brand-50 dark:bg-brand-800 rounded-lg p-2.5";
            // El rótulo ARRIBA y los botones DEBAJO, como en el panel de Archivos y
            // en el del plan de clase. Estaban en una misma fila (justify-between,
            // con el grupo de botones en shrink-0), y en esta columna de 320px los
            // tres botones no caben: con shrink-0 el grupo crece hasta su
            // ancho de contenido en vez de envolverse —el flex-wrap no llega a
            // aplicarse nunca—, así que el último quedaba cortado contra el borde del
            // panel y "ELO 1397" se partía en tres renglones para hacerle sitio. No
            // daba ningún error: la lista se pinta entera y no se puede apretar el
            // botón que se salió.
            const label = document.createElement("p");
            label.className = "text-sm font-semibold text-brand-700 dark:text-brand-200";
            label.textContent = (i + 1) + ". " + (ex.mate ? "Mate en " + Math.ceil(ex.solution.length / 2) : typeof ex.rating === "number" ? "ELO " + ex.rating : "Sin ELO");
            li.appendChild(label);
            const actions = document.createElement("div");
            actions.className = "flex items-center flex-wrap gap-1.5 mt-2";
            const previewBtn = document.createElement("button");
            previewBtn.type = "button";
            previewBtn.className = "text-xs font-semibold px-2 py-1 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-700 dark:hover:bg-brand-600 text-brand-700 dark:text-brand-200 transition-colors";
            previewBtn.textContent = "👁 Vista previa";
            // "Al tablero" transmite SOLO la posición, sin abrir ninguna pregunta: es para
            // explicar el ejercicio en el tablero de todos, que no es lo mismo que
            // ponérselo a resolver. Con un solo botón había que preguntar para poder
            // enseñarlo, y entonces el alumno ya está contestando mientras se explica.
            const sendBtn = document.createElement("button");
            sendBtn.type = "button";
            sendBtn.className = "text-xs font-semibold px-2 py-1 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-700 dark:hover:bg-brand-600 text-brand-700 dark:text-brand-200 transition-colors";
            sendBtn.textContent = "📥 Al tablero";
            sendBtn.title = "Poner esta posición en el tablero de la clase, sin preguntar nada";
            const askBtn = document.createElement("button");
            askBtn.type = "button";
            askBtn.className = "text-xs font-semibold px-2 py-1 rounded-lg bg-accent-500 hover:bg-accent-600 text-brand-900 transition-colors";
            askBtn.textContent = "❓ Preguntar";
            const calentarBtn = document.createElement("button");
            calentarBtn.type = "button";
            calentarBtn.className = sendBtn.className;
            calentarBtn.textContent = "🔥 Calentamiento";
            calentarBtn.title = "Que cada alumno lo resuelva en su propio tablero, sin que cuente como pregunta";
            calentarBtn.addEventListener("click", () => mandarCalentamiento(ex.fen, ex.solution, ex.mate ? "mate en " + Math.ceil(ex.solution.length / 2) : null));
            actions.append(previewBtn, sendBtn, askBtn, calentarBtn);
            li.appendChild(actions);
            const previewWrap = document.createElement("div");
            previewWrap.className = "hidden mt-2";
            li.appendChild(previewWrap);
            // Igual que en Archivos: destaparla y dibujarla lo lleva el lote, así
            // esta fila hace lo mismo con su botón que cuando se destapan todas.
            vistaPreviaTactica.registrar(previewWrap, previewBtn, () => {
                renderTacticsPreviewBoard(previewWrap, ex.fen);
            });
            sendBtn.addEventListener("click", async () => {
                const ok = await aplicarPosicionEnClase(ex.fen, "Posición del ejercicio enviada: ya la ven todos los alumnos.");
                if (ok) { sendBtn.textContent = "✅ Enviada"; setTimeout(() => { sendBtn.textContent = "📥 Al tablero"; }, 2000); }
            });
            askBtn.addEventListener("click", () => askTacticsExercise(ex));
            list.appendChild(li);
        });
        body.appendChild(list);
        // La ronda va DEBAJO de la lista: arriba corría la galería ~80px hacia
        // abajo, y en pantalla entraba un solo tablero (verificar-sesion-curso.js).
        if (rondaFila) body.append(rondaFila, rondaBtn);
        return;
    }
}

// Mini-tablero de solo lectura para la vista previa. Lo dibuja el MISMO diagrama de
// ejemplo que usan los artículos (js/article-example-board.js): acá estaba copiado, y
// la copia ya se había separado del original por donde se separan siempre — dibujaba
// las piezas con el font-size fijo de 24px del CSS, pensado para un tablero grande,
// dentro de casillas de 22px, así que la pieza se salía de su casilla y el tablero
// "no se veía bien"; y no entendía el juego de piezas ilustrado, así que a quien lo
// tuviera elegido le salían aquí las de texto. El original mide la casilla ya
// renderizada y ajusta la pieza a ella, de modo que se ve igual a cualquier ancho.
function renderTacticsPreviewBoard(container, fen) {
    container.innerHTML = "";
    let previewGame;
    try { previewGame = new Chess(fen); } catch (e) { previewGame = null; }
    if (!previewGame || !window.ExampleBoard) { container.textContent = "No se pudo mostrar la posición."; return; }
    const boardEl = document.createElement("div");
    boardEl.className = "example-board max-w-[260px]";
    container.appendChild(boardEl);
    window.ExampleBoard.render(boardEl, previewGame);
    // De quién es la jugada: sin esto hay que deducirlo de la posición, y el ejercicio
    // no se entiende hasta que ya se mandó a la clase.
    const turno = document.createElement("p");
    turno.className = "text-xs text-brand-450 dark:text-brand-350 mt-2 max-w-[260px] text-center";
    turno.textContent = previewGame.turn() === "w" ? "Juegan blancas" : "Juegan negras";
    container.appendChild(turno);
}

// Transmite la posición del ejercicio elegido a toda la clase y la pregunta de
// inmediato — mismo mecanismo que ask-question-btn de más arriba (misma tabla
// game_state, misma tabla questions), solo que la posición viene de la base de
// Táctica en vez del tablero armado a mano. El número de jugadas esperadas del
// alumno se calcula de la propia solución del ejercicio (cuenta solo las jugadas
// que le tocan a quien mueve, no las respuestas intercaladas del rival).
async function askTacticsExercise(ex) {
    const fen = ex.fen;
    const expectedPlies = Math.max(1, Math.min(6, Math.ceil((ex.solution || [""]).length / 2)));
    if (!(await aplicarPosicionEnClase(fen))) return;
    document.getElementById("question-plies-input").value = expectedPlies;
    const { data, error } = await crearPregunta(fen, expectedPlies, null, false, { dificultad: ex.rating });
    if (error) { console.error(error); setStatus("No se pudo crear la pregunta: " + error.message); return; }
    activateTeacherTab("preguntar");
    setStatus("Ejercicio de táctica enviado a la clase como pregunta.");
    computeEngineAnswer(data.id, fen, expectedPlies); // en segundo plano, no bloquea la pregunta
}

// ---------- Tipos de entrenamiento (cascada tipo → nivel → ejercicio) ----------
// Los mismos veinte de entreno/tipos.html, con las mismas posiciones
// (entreno/data/tipos.json) y el mismo catálogo (js/tipos-catalogo.js): el
// profesor los jala a la clase sin salir de la sesión. Toda posición entra por
// aplicarPosicionEnClase(), como Táctica y Archivos. Lo que es la RESPUESTA
// (la opción buena del Detective, la amenaza, qué candidatas pierden, el número
// del motor) va en «🔎 Respuesta», que se abre solo en esta pantalla: la clase
// no ve nada de este panel. Ver «Habilidades (los Tipos de entrenamiento)» en
// docs/decisiones/clase-en-vivo.md.
let tiposData = null;
let tiposLoadPromise = null;
let tiposView = { tipo: null, nivel: null };
let fotoTimer = null;
let tiposMaestroCargado = false;
// La posición de un ejercicio: la suya, o la primera de su tramo (maestro).
const tiposFen = (item) => item.fen || (item.posiciones && item.posiciones[0].fen);

function ensureTiposLoaded() {
    if (tiposData || tiposLoadPromise) return tiposLoadPromise;
    tiposLoadPromise = fetch("entreno/data/tipos.json")
        .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then((data) => { tiposData = data; renderTiposView(); })
        .catch((e) => {
            console.error(e);
            tiposLoadPromise = null;
            document.getElementById("tipos-body").innerHTML =
                '<p class="text-sm text-red-500 dark:text-red-400">No se pudieron cargar los entrenamientos. Recarga la página e inténtalo de nuevo.</p>';
        });
    return tiposLoadPromise;
}

const TIPOS_BTN = "text-xs font-semibold px-2 py-1 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-700 dark:hover:bg-brand-600 text-brand-700 dark:text-brand-200 transition-colors";
const TIPOS_BTN_ACCION = "text-xs font-semibold px-2 py-1 rounded-lg bg-accent-500 hover:bg-accent-600 text-brand-900 transition-colors";
function tiposBoton(texto, cls, fn, titulo) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls || TIPOS_BTN;
    b.textContent = texto;
    if (titulo) b.title = titulo;
    b.addEventListener("click", fn);
    return b;
}
function tiposLista(items) {
    const ul = document.createElement("ul");
    ul.className = "list-disc pl-5 space-y-1";
    items.forEach((t) => { const li = document.createElement("li"); li.textContent = t; ul.appendChild(li); });
    return ul;
}

/* El rótulo de cada fila: algo que distinga una de otra sin destaparla. */
function tiposRotulo(tipo, item, i) {
    const R = window.TiposReglas;
    const n = (i + 1) + ". ";
    if (tipo === "detective") return n + "Juegan " + (item.fen.split(" ")[1] === "w" ? "blancas" : "negras") + ", en jaque";
    if (tipo === "amenaza") return n + (item.mate ? "Amenaza mate en " + item.mate : "ELO " + item.rating);
    if (tipo === "diferencias") return n + "Golpe " + item.golpeEs + " · ELO " + item.rating;
    if (tipo === "descarte") return n + item.candidatas.length + " candidatas: " + item.candidatas.map((c) => c.sanEs).join(", ");
    if (tipo === "balanza") return n + "Material " + (item.material === 0 ? "igual" : (item.material > 0 ? "+" : "−") + Math.abs(item.material));
    if (tipo === "fotografia") return n + item.piezas + " piezas";
    if (tipo === "con-lo-justo") return n + "Mate en " + item.minimo + " (mínimo exacto)";
    // los tipos 8 a 14 traen su rótulo escrito (sin delatar la respuesta)
    return n + (item.resumen || "");
}

/* La respuesta, solo para el profesor. */
function tiposRespuesta(tipo, item) {
    const R = window.TiposReglas;
    const caja = document.createElement("div");
    caja.className = "text-xs text-brand-700 dark:text-brand-200 bg-white dark:bg-brand-900 rounded-lg p-2 mt-2 space-y-1";
    const p = (t) => { const x = document.createElement("p"); x.textContent = t; caja.appendChild(x); };
    if (tipo === "detective") {
        const turno = item.fen.split(" ")[1];
        p("¿Cuál fue la última jugada de las " + (turno === "w" ? "negras" : "blancas") + "? Opciones:");
        caja.appendChild(tiposLista(item.opciones.map((op) => (R.claveRetro(op) === item.correcta ? "✓ " : "✗ ") + R.etiquetaRetro(op)
            + (R.claveRetro(op) === item.correcta ? " — la de la partida (" + item.jugada + ")" : " — " + R.explicacionRetro(op.motivo, turno)))));
    } else if (tipo === "amenaza") {
        p("La amenaza: " + item.amenazaEs + (item.mate ? " (mate en " + item.mate + ")" : "") + ". " + (item.motivo || ""));
        if (item.linea) p("La línea: " + item.linea + ".");
        p("Con «Preguntar», el tablero queda con el turno del rival: cada alumno mueve por él.");
    } else if (tipo === "descarte") {
        const yo = item.fen.split(" ")[1];
        caja.appendChild(tiposLista(item.candidatas.map((c) => c.sanEs + ": " + (c.pierde
            ? "PIERDE" + (c.mateEn ? " (recibe mate en " + c.mateEn + ")" : " (" + R.numeroBalanza(c.eval / 100 * (yo === "w" ? 1 : -1)) + ")") + (c.refuta ? " — " + c.refuta : "")
            : "aguanta (" + R.numeroBalanza(c.eval / 100 * (yo === "w" ? 1 : -1)) + ")"))));
    } else if (tipo === "diferencias") {
        const q = (v, m) => m ? (m > 0 ? "mate en " + m : "recibe mate en " + (-m)) : R.numeroBalanza(v / 100);
        p("La diferencia: " + item.texto + " (casillas " + item.cambio.casillas.join(" y ") + ").");
        const bando = item.fen.split(" ")[1] === "w" ? "blancas" : "negras";
        p("En A, " + item.golpeEs + " queda " + q(item.evalA, item.mateA) + " para las " + bando + "; en B, " + item.golpeEs.replace(/[+#]$/, "") + " queda " + q(item.evalB, item.mateB) + ": " + item.lineaB + ".");
        if (item.salvan) p("La refutación en B: " + item.salvan.map(R.sanEs).join(" o ") + ".");
    } else if (tipo === "balanza") {
        p("El motor: " + (item.mate ? "mate en " + Math.abs(item.mate) + " para las " + (item.mate > 0 ? "blancas" : "negras") : R.numeroBalanza(item.eval) + " — " + R.veredictoBalanza(item.eval)) + ".");
        p("Material: " + (item.material === 0 ? "igual" : (item.material > 0 ? "+" + item.material + " blancas" : "+" + (-item.material) + " negras")) + ".");
        if (item.linea) p("Lo que ve el motor: " + item.linea + ".");
    } else if (tipo === "fotografia") {
        if (item.preguntas) caja.appendChild(tiposLista(item.preguntas.map((q) => q.texto + " → " + q.correcta)));
        else p("Pídeles que la reconstruyan en papel o que la dicten pieza por pieza.");
    } else if (tipo === "con-lo-justo") {
        p("Se gana en " + item.minimo + " jugadas contra la mejor defensa (cálculo exacto). Con «Practicar», el motor defiende el rey en el navegador de cada alumno.");
    } else if (Array.isArray(item.respuesta)) {
        // los tipos 8 a 14 traen su respuesta escrita por el generador
        item.respuesta.forEach(p);
    }
    return caja;
}

/* Fotografía en la clase: se ve unos segundos y las piezas desaparecen de
   todos los tableros (la misma columna pieces_hidden del botón 🙈 Ocultar). */
async function tiposFotografia(item, segundos, btn) {
    if (fotoTimer) { clearTimeout(fotoTimer); fotoTimer = null; }
    if (!(await aplicarPosicionEnClase(item.fen))) return;
    lastPiecesHidden = false;
    updateHideBoardBtn();
    await sb.from("game_state").update({ pieces_hidden: false }).eq("id", myGameStateId);
    /* Quien no ve la pantalla no tiene cómo «mirar» la foto: se le dicta
       la posición entera antes de que se oculte, y cuántos segundos hay.
       Va por el canal de la presencia (como «bajar la mano») y no por
       game_state: es un aviso de ese momento, no algo que haya que
       guardar, y la fila no dice que esta posición sea una Fotografía. */
    if (presenceChannel && presenceChannel.send) {
        presenceChannel.send({ type: "broadcast", event: "fotografia", payload: { fen: item.fen, segundos } });
    }
    // Y en la presencia, para quien entra o recarga en estos segundos.
    fotoEnCurso = { fen: item.fen, segundos, hasta: new Date(Date.now() + segundos * 1000).toISOString() };
    anunciarPresencia();
    setStatus("📸 La clase ve la posición: " + segundos + " segundos.");
    btn.textContent = "⏳ " + segundos + " s…";
    fotoTimer = setTimeout(async () => {
        fotoTimer = null;
        fotoEnCurso = null;
        anunciarPresencia();
        lastPiecesHidden = true;
        updateHideBoardBtn();
        const { error } = await sb.from("game_state").update({ pieces_hidden: true }).eq("id", myGameStateId);
        if (error) { console.error(error); setStatus("No se pudieron ocultar las piezas: " + error.message); return; }
        btn.textContent = "📸 Mostrar " + segundos + " s y ocultar";
        setStatus("📸 Piezas ocultas: que la reconstruyan. «👁️ Mostrar» las vuelve a poner.");
    }, segundos * 1000);
}

// La dificultad de un ejercicio de Habilidades: su rating o, si no tiene, la de su nivel.
const tiposDificultad = (item) => (item && item.rating) || (item && item.nivel ? 600 + 400 * item.nivel : null);
async function tiposPreguntar(fen, aviso, dificultad) {
    if (!(await aplicarPosicionEnClase(fen))) return;
    document.getElementById("question-plies-input").value = 1;
    const { data, error } = await crearPregunta(fen, 1, null, false, { dificultad });
    if (error) { console.error(error); setStatus("No se pudo crear la pregunta: " + error.message); return; }
    activateTeacherTab("preguntar");
    setStatus(aviso);
    computeEngineAnswer(data.id, fen, 1);
}

async function tiposPracticar(fen) {
    if (!(await aplicarPosicionEnClase(fen))) return;
    if (typeof PracticeEngine !== "undefined") PracticeEngine.preload();
    // Nivel máximo: el rey solo tiene que defenderse lo mejor posible.
    const { error } = await crearPractica(fen, "max");
    if (error) { console.error(error); setStatus("No se pudo iniciar la práctica: " + error.message); return; }
    activateTeacherTab("practicar");
    setStatus("Con lo justo: cada alumno juega el final contra el motor. Que den mate.");
}

function renderTiposView() {
    const body = document.getElementById("tipos-body");
    const C = window.TiposCatalogo;
    if (!tiposData || !C) { body.innerHTML = '<p class="text-sm text-brand-450 dark:text-brand-350">Cargando…</p>'; return; }
    body.innerHTML = "";
    vistaPreviaTipos.reiniciar();
    const lista = document.createElement("div");
    lista.className = "space-y-1.5";

    if (!tiposView.tipo) {
        C.TIPOS.forEach((t) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "w-full text-left text-sm px-3 py-2.5 rounded-lg bg-brand-50 hover:bg-brand-100 dark:bg-brand-800 dark:hover:bg-brand-700 transition-colors";
            const t1 = document.createElement("span"); t1.className = "font-semibold text-brand-800 dark:text-white";
            const ico = document.createElement("span"); ico.setAttribute("aria-hidden", "true"); ico.textContent = t.emoji + " ";
            t1.append(ico, t.nombre);
            const t2 = document.createElement("span"); t2.className = "block text-xs text-brand-450 dark:text-brand-350 mt-0.5"; t2.textContent = t.pregunta;
            btn.append(t1, t2);
            btn.addEventListener("click", () => { tiposView = { tipo: t.id, nivel: null }; renderTiposView(); });
            lista.appendChild(btn);
        });
        body.appendChild(lista);
        return;
    }
    const t = C.tipo(tiposView.tipo);
    if (!tiposView.nivel) {
        body.appendChild(tacticsBackBtn("‹ Habilidades", () => { tiposView = { tipo: null, nivel: null }; renderTiposView(); }));
        const tit = document.createElement("p");
        tit.className = "font-semibold text-brand-800 dark:text-white text-sm mt-2";
        tit.textContent = t.nombre;
        const clase = document.createElement("p");
        clase.className = "text-xs text-brand-450 dark:text-brand-350 mb-2";
        clase.textContent = t.clase;
        body.append(tit, clase);
        // Tus propios errores no tiene banco: cada alumno tiene los
        // suyos (salen de sus partidas), así que aquí no hay lista.
        if (t.propio) {
            const abrir = document.createElement("a");
            abrir.href = "entreno/tipos.html#" + t.id;
            abrir.target = "_blank";
            abrir.rel = "noopener";
            abrir.className = "inline-block mt-1 text-xs font-semibold text-accent-700 dark:text-accent-400 underline";
            abrir.textContent = "Abrir la ficha de «" + t.nombre + "» (otra pestaña)";
            body.appendChild(abrir);
            return;
        }
        t.niveles.forEach((n) => {
            const cuantos = (tiposData[t.id] || []).filter((x) => x.nivel === n.n).length;
            if (!cuantos) return;
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "w-full text-left text-sm px-3 py-2.5 rounded-lg bg-brand-50 hover:bg-brand-100 dark:bg-brand-800 dark:hover:bg-brand-700 transition-colors";
            const a = document.createElement("span"); a.className = "font-semibold text-brand-800 dark:text-white"; a.textContent = "Nivel " + n.n + " — " + n.titulo;
            const b = document.createElement("span"); b.className = "block text-xs text-brand-450 dark:text-brand-350 mt-0.5"; b.textContent = n.desc + " · " + cuantos + " ›";
            btn.append(a, b);
            btn.addEventListener("click", () => { tiposView = { tipo: t.id, nivel: n.n }; renderTiposView(); });
            lista.appendChild(btn);
        });
        body.appendChild(lista);
        return;
    }
    const nivel = C.nivel(t.id, tiposView.nivel);
    body.appendChild(tacticsBackBtn("‹ " + t.nombre, () => { tiposView = { tipo: t.id, nivel: null }; renderTiposView(); }));
    /* Las partidas del maestro están detrás del candado de los cursos:
       el banco público solo trae el índice, y el resto se le pide al
       servidor con la sesión del profesor. */
    if (t.id === "maestro" && !tiposMaestroCargado) {
        const aviso = document.createElement("p");
        aviso.className = "text-sm text-brand-450 dark:text-brand-350 mt-2";
        aviso.textContent = "Cargando las partidas…";
        body.appendChild(aviso);
        fetch("cursos/protegido/data/tipos-maestro.json", { credentials: "same-origin" })
            .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
            .then((d) => { tiposData.maestro = d.maestro; tiposMaestroCargado = true; renderTiposView(); })
            .catch((e) => { console.error(e); aviso.textContent = "No se pudieron cargar las partidas del curso «Partidas modelo» (hace falta el acceso vigente)."; });
        return;
    }
    const items = (tiposData[t.id] || []).filter((x) => x.nivel === nivel.n);
    const barra = document.createElement("div");
    barra.className = "flex items-center justify-between gap-2 mt-2";
    const cuenta = document.createElement("p");
    cuenta.className = "text-xs text-brand-450 dark:text-brand-350 min-w-0 truncate";
    cuenta.textContent = items.length + " ejercicios";
    barra.append(cuenta, vistaPreviaTipos.control());
    body.appendChild(barra);
    /* «Que lo practiquen solos»: a cada alumno se le abre este nivel de
       entreno/tipos.html en la ventana de la clase, cada uno lo resuelve
       en su tablero y el profe ve cuántos acierta (js/clase-entrenamientos.js).
       Va en todos los tipos: la mayoría no tiene «Preguntar» porque se
       contesta con algo que el tablero de la clase no sabe pedir (una
       opción, una cifra, casillas, piezas para armar). */
    const desde = (item) => t.id + "/" + nivel.n + "/" + item.id;
    /* La lista del nivel con la dificultad de cada uno ("tipo:id" →
       puntos Elo, la misma de «Preguntar»): va a la base con el pedido,
       y de ahí salen los puntos de cada ejercicio que resuelvan. */
    const puntuables = { titulo: t.nombre + ", nivel " + nivel.n,
        ejercicios: Object.fromEntries(items.map((x) => [C.clave(t.id, x.id), tiposDificultad(x) || 1200])) };
    if (items.length) {
        const solos = document.createElement("div");
        solos.className = "mt-2 rounded-lg border border-accent-500 bg-accent-50 dark:bg-brand-800 p-2.5";
        const sp = document.createElement("p");
        sp.className = "text-xs text-brand-800 dark:text-white";
        sp.textContent = "Que lo practiquen solos: a cada alumno se le abren los " + items.length + " ejercicios de este nivel en una ventana encima de la clase, y aquí ves cuántos acierta cada uno. Cada uno resuelto suma puntos de la clase: más a la primera, menos con cada intento.";
        const solosBtn = tiposBoton("🪟 Que lo practiquen solos", TIPOS_BTN_ACCION, () => pedirQueLoAbran("tipos", desde(items[0]), puntuables), "Cada alumno resuelve el nivel en su tablero; tú ves sus aciertos");
        solosBtn.classList.add("mt-1.5");
        solosBtn.dataset.practicarSolos = "1";
        solos.append(sp, solosBtn);
        body.appendChild(solos);
    }
    const ul = document.createElement("ul");
    ul.className = "space-y-2 mt-2 max-h-96 overflow-y-auto pr-1";
    items.forEach((item, i) => {
        const li = document.createElement("li");
        li.className = "bg-brand-50 dark:bg-brand-800 rounded-lg p-2.5";
        li.dataset.tipoItem = item.id;
        const label = document.createElement("p");
        label.className = "text-sm font-semibold text-brand-700 dark:text-brand-200";
        label.textContent = tiposRotulo(t.id, item, i);
        li.appendChild(label);
        const acciones = document.createElement("div");
        acciones.className = "flex items-center flex-wrap gap-1.5 mt-2";
        const previewBtn = tiposBoton("👁 Vista previa", TIPOS_BTN, () => {});
        acciones.appendChild(previewBtn);
        if (t.id === "fotografia") {
            const seg = nivel.segundos || 8;
            const fb = tiposBoton("📸 Mostrar " + seg + " s y ocultar", TIPOS_BTN_ACCION, () => tiposFotografia(item, seg, fb), "La clase ve la posición y después las piezas desaparecen de todos los tableros");
            acciones.appendChild(fb);
        } else {
            // Siete diferencias tiene dos posiciones: A (el golpe gana) y
            // B (casi igual, y ya no). Cada una con su botón.
            if (t.id === "diferencias") {
                const envioA = tiposBoton("📥 A al tablero", TIPOS_BTN, async () => {
                    const ok = await aplicarPosicionEnClase(item.fenA, "Posición A: aquí " + item.golpeEs + " gana.");
                    if (ok) { envioA.textContent = "✅ Enviada"; setTimeout(() => { envioA.textContent = "📥 A al tablero"; }, 2000); }
                }, "La posición donde el golpe gana");
                acciones.appendChild(envioA);
            }
            const rotuloEnvio = t.id === "diferencias" ? "📥 B al tablero" : "📥 Al tablero";
            // Amenaza: al tablero va la posición del alumno (le toca a él).
            const envio = tiposBoton(rotuloEnvio, TIPOS_BTN, async () => {
                const ok = await aplicarPosicionEnClase(tiposFen(item), "«" + t.nombre + "»: ya la ven todos los alumnos.");
                if (ok) { envio.textContent = "✅ Enviada"; setTimeout(() => { envio.textContent = rotuloEnvio; }, 2000); }
            }, "Poner esta posición en el tablero de la clase, sin preguntar nada");
            acciones.appendChild(envio);
        }
        if (t.id === "amenaza") acciones.appendChild(tiposBoton("❓ Preguntar", TIPOS_BTN_ACCION, () => tiposPreguntar(item.fenRival, "Pregunta abierta: cada alumno hace la jugada que amenaza el rival.", tiposDificultad(item)), "Abre la pregunta con el turno del rival: la respuesta correcta es su amenaza"));
        if (t.id === "diferencias" && item.salvan) acciones.appendChild(tiposBoton("❓ Preguntar la refutación", TIPOS_BTN_ACCION, () => {
            const g = new Chess(item.fen);
            g.move(item.golpe);
            tiposPreguntar(g.fen(), "Pregunta abierta: en B, tras " + item.golpeEs.replace(/[+#]$/, "") + ", ¿cómo se defiende el rival?", tiposDificultad(item));
        }, "Abre la pregunta con B después del golpe: cada alumno busca la defensa"));
        if (t.id === "descarte") acciones.appendChild(tiposBoton("❓ Preguntar", TIPOS_BTN_ACCION, () => tiposPreguntar(item.fen, "Pregunta abierta: ¿qué jugarías? Después comenten cuáles de las candidatas pierden.", tiposDificultad(item)), "Abre la pregunta «¿qué jugarías?» con esta posición"));
        if (t.id === "peones" && item.nivel === 3) acciones.appendChild(tiposBoton("❓ Preguntar", TIPOS_BTN_ACCION, () => tiposPreguntar(item.fen, "Pregunta abierta: ¿cuál es la única jugada que gana?", tiposDificultad(item)), "Cada alumno busca la única jugada que gana"));
        if (t.id === "peones" && item.nivel === 4) acciones.appendChild(tiposBoton("🎯 Practicar", TIPOS_BTN_ACCION, () => tiposPracticar(item.fen), "Cada alumno lo juega contra el motor hasta coronar"));
        if (t.id === "maestro") acciones.appendChild(tiposBoton("❓ Preguntar", TIPOS_BTN_ACCION, () => tiposPreguntar(tiposFen(item), "Pregunta abierta: ¿qué jugarías aquí? Después miren la jugada del maestro.", tiposDificultad(item)), "Abre la pregunta con la primera posición del tramo"));
        if (t.id === "aguanta") acciones.appendChild(tiposBoton("❓ Preguntar", TIPOS_BTN_ACCION, () => tiposPreguntar(item.fen, "Pregunta abierta: solo una jugada aguanta. ¿Cuál?", tiposDificultad(item)), "Cada alumno busca la única defensa en su tablero"));
        if (t.id === "remata") acciones.appendChild(tiposBoton("🎯 Practicar", TIPOS_BTN_ACCION, () => tiposPracticar(item.fen), "Cada alumno juega la posición contra el motor para rematar la ventaja"));
        if (t.id === "tablas") acciones.appendChild(tiposBoton("🎯 Practicar", TIPOS_BTN_ACCION, () => tiposPracticar(item.fen), "Cada alumno juega la posición contra el motor para salvar las tablas"));
        if (t.id === "con-lo-justo") acciones.appendChild(tiposBoton("🎯 Practicar", TIPOS_BTN_ACCION, () => tiposPracticar(item.fen), "Cada alumno juega el final contra el motor"));
        acciones.appendChild(tiposBoton("🪟 Que la practiquen", TIPOS_BTN, () => pedirQueLoAbran("tipos", desde(item), puntuables), "A cada alumno se le abre este ejercicio en una ventana (y sigue con los del nivel); tú ves sus aciertos"));
        const respBtn = tiposBoton("🔎 Respuesta", TIPOS_BTN, () => {
            const abierta = !respWrap.classList.contains("hidden");
            if (!abierta && !respWrap.firstChild) respWrap.appendChild(tiposRespuesta(t.id, item));
            respWrap.classList.toggle("hidden", abierta);
            respBtn.setAttribute("aria-expanded", abierta ? "false" : "true");
            respBtn.textContent = abierta ? "🔎 Respuesta" : "🙈 Ocultar respuesta";
        }, "Solo la ves tú");
        respBtn.setAttribute("aria-expanded", "false");
        acciones.appendChild(respBtn);
        li.appendChild(acciones);
        const previewWrap = document.createElement("div");
        previewWrap.className = "hidden mt-2";
        const respWrap = document.createElement("div");
        respWrap.className = "hidden";
        // La respuesta ARRIBA de la vista previa: la lista tiene su propio
        // scroll, y debajo de un tablero quedaba fuera de la vista.
        li.append(respWrap, previewWrap);
        vistaPreviaTipos.registrar(previewWrap, previewBtn, () => renderTacticsPreviewBoard(previewWrap, tiposFen(item)));
        ul.appendChild(li);
    });
    body.appendChild(ul);
    const abrir = document.createElement("a");
    abrir.href = "entreno/tipos.html#" + t.id;
    abrir.target = "_blank";
    abrir.rel = "noopener";
    abrir.className = "inline-block mt-3 text-xs font-semibold text-accent-700 dark:text-accent-400 underline";
    abrir.textContent = "Abrir la ficha de «" + t.nombre + "» (otra pestaña)";
    body.appendChild(abrir);
}

/*! rev bfb5bbb0d2d82f9f */
