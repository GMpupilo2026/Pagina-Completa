/* El código de sesion.html.

   La pestaña «🧠 Entrenamientos» del profe: todos los entrenamientos del sitio
   dentro de la clase (Mates, Aprender, Desafíos, Fichas de estudio, Aperturas
   y celadas, Visualización, Precisión posicional, Finales contra la máquina,
   Memoria, Habilidades, Coordenadas, 4×4…), para mostrar la posición y
   explicarla, preguntarla a la clase, mandarla como calentamiento y que la
   practiquen. Ver «Los entrenamientos, en la clase» en
   docs/decisiones/clase-en-vivo.md.

   - La lista de entrenamientos NO está escrita acá: sale de
     MaterialPlataforma.HERRAMIENTAS (js/material-plataforma.js), la misma de
     Tareas. Un entrenamiento nuevo que entra ahí aparece solo en la clase:
     si tiene «adaptador» (abajo) con su lista de ejercicios; si no, con
     «🪟 Abrirlo a todos en una ventana». verificar-clase-entrenamientos.js revisa que
     cada tarjeta del hub (entreno/index.html) esté en esa lista.
   - Los datos son los de cada página, sin copiar: los JSON de entreno/data y
     los módulos de js/ (aperturas-lineas.js, fichas-estudio.js,
     precision-posicional-items.js, aprender-lecciones.js), que se cargan
     recién al abrir esa tarjeta.
   - «Que lo practiquen» con ejercicios de solución única es el calentamiento
     de js/clase-tanda.js (con nota o en competencia) sacado de ese banco; con
     una partida, la práctica contra el motor; con lo demás, el enlace.

   Como las demás partes de la clase (ver «sesion.js en partes»), es un script
   clásico cargado ANTES que sesion.js: usa lo de sesion.js solo dentro de
   funciones. La parte que no toca la página (EntrenosClase) es pura, para
   poder probarla sola. */

window.EntrenosClase = (function () {
    // Lo que no va: Táctica ya tiene su pestaña, y los diagnósticos, los
    // cuestionarios y el plan contra un rival no son algo que se da en clase.
    const QUEDA_AFUERA = new Set(["temas", "diagnostico", "arbitraje", "cuestionario", "plan-rival"]);
    const EMOJI = {
        mates: "♛", "aprende-a-jugar": "⭐", aprender: "🎓", desafios: "🏆", estudio: "📖", aperturas: "📚", "4x4": "🔲",
        visualizacion: "👁️", "precision-posicional": "🎯", finales: "🤖", "finales-clases": "🏫", memoria: "🧠", tipos: "🧩",
        coordenadas: "🧭", practicas: "✍️", sonar: "📡", "batalla-naval": "🚢", concentracion: "🃏",
        ilumina: "💡", confites: "🍬", estilo: "🎭", campeon: "🏆",
    };
    // Cuántos ejercicios se muestran de una vez en una lista (y «Mostrar más»).
    const POR_PAGINA = 30;

    /* Las tarjetas: las herramientas del sitio que se pueden dar en clase, en
       el orden de la lista. `conLista` dice si la clase sabe abrir sus
       ejercicios (tiene adaptador); las demás se mandan a abrir. */
    function tarjetas(herramientas, adaptadores) {
        /* Lo que se hace una sola vez (la prueba de estilo) no se da en clase
           tal cual; si la clase tiene algo propio para hacer con eso (un
           adaptador, con su `etiqueta`), entra con ese nombre: «Dilemas de
           estilo». Lo que se hace una vez pero está pensado para la clase
           (`enClase`: el test del campeón mundial) entra tal cual, para
           abrírselo a todos. */
        const adaptador = (h) => adaptadores && adaptadores[h.slug];
        return (herramientas || []).filter((h) => h && h.slug && !QUEDA_AFUERA.has(h.slug) && !h.noSeElige && (!h.unaVez || h.enClase || adaptador(h)))
            .map((h) => ({ slug: h.slug, label: (adaptador(h) && adaptador(h).etiqueta) || h.label, href: h.href, emoji: EMOJI[h.slug] || "🧩",
                conLista: !!adaptador(h) }));
    }

    /* El enlace que se le abre a cada alumno con «🪟 Abrirlo a todos en una ventana». No
       viaja una dirección: viaja el slug (y el recorte), y la dirección sale
       de la lista. Así nadie puede mandar a la clase a cualquier lado. La
       dirección de la lista puede traer una consulta fija (las Posiciones de
       las clases son finales.html?banco=clases), pero solo de letras, números,
       «=», «&», «_» y «-». */
    function enlaceDe(herramientas, slug, recorte) {
        const h = (herramientas || []).find((x) => x.slug === slug);
        if (!h || QUEDA_AFUERA.has(slug) || !/^[a-z0-9/._-]+\.html(\?[a-z0-9=&_-]+)?$/.test(h.href)) return null;
        if (recorte && typeof h.hrefRecorte === "function") return { href: h.hrefRecorte(String(recorte)), label: h.label };
        return { href: h.href, label: h.label };
    }

    // Las jugadas que le tocan al alumno en una solución que empieza con la suya.
    const pliesDe = (solucion) => Math.max(1, Math.min(6, Math.ceil(((solucion || []).length || 1) / 2)));

    /* La posición de una línea desde su FEN (o la inicial) después de `n`
       jugadas, con chess.js. null si la línea no se reproduce. */
    function posicionTras(fen, jugadas, n) {
        let g;
        try { g = fen ? new Chess(fen) : new Chess(); } catch (e) { return null; }
        for (let i = 0; i < n; i++) {
            let m = null;
            try { m = g.move(jugadas[i], { sloppy: true }); } catch (e) { m = null; }
            if (!m) return null;
        }
        return g.fen();
    }

    /* La solución {from, to, promotion} de una lección de Aprender en SAN (para
       preguntarla y para el calentamiento). No es la jugada de una persona: es
       la que espera la lección, y si corona sin decir en qué, es en dama, como
       la corrige js/entreno-aprender.js. */
    function sanDe(fen, from, to, promotion) {
        let g;
        try { g = new Chess(fen); } catch (e) { return null; }
        let m = null;
        try { m = g.move({ from, to, promotion: promotion || "q" }); } catch (e) { m = null; }
        return m ? m.san : null;
    }

    return { QUEDA_AFUERA, EMOJI, POR_PAGINA, tarjetas, enlaceDe, pliesDe, posicionTras, sanDe };
})();

/* ---------- Los adaptadores: los ejercicios de cada entrenamiento ----------
   Cada uno da sus grupos: [{id, titulo, desc, items, practica}], y cada
   ejercicio {id, titulo, fen, solucion (SAN, empieza la del alumno), prompt,
   elo (su dificultad en puntos Elo: de ahí salen los puntos de la pregunta),
   opciones/correcta (de opciones), guion (lo que ve solo el profe para
   explicarlo), linea (una apertura), final (se juega contra el motor), foto
   (Memoria), practica}. `practica`: {tanda: {banco, filtro, titulo}} o
   {enlace: recorte}. */
const bajarJsonEntreno = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
const scriptsCargados = new Map();
function cargarScriptEntreno(src, global) {
    if (window[global]) return Promise.resolve(window[global]);
    if (!scriptsCargados.has(src)) {
        scriptsCargados.set(src, new Promise((ok, mal) => {
            const s = document.createElement("script");
            s.src = src;
            s.onload = () => (window[global] ? ok(window[global]) : mal(new Error("No vino " + global)));
            s.onerror = () => { scriptsCargados.delete(src); mal(new Error("No se pudo cargar " + src)); };
            document.head.appendChild(s);
        }));
    }
    return scriptsCargados.get(src);
}
function temasParaEntrenos() {
    if (typeof tacticsData !== "undefined" && tacticsData && tacticsData.puzzles) return Promise.resolve(tacticsData);
    return bajarJsonEntreno("entreno/data/temas.json");
}

/* Un final (de finales.json o de finales-clases.json) como fila de la clase.
   La práctica de la clase le da al alumno el color que mueve en la posición
   (practice_sessions no guarda otro). En los finales que empieza la máquina
   —el alumno defiende y el rival juega primero— eso le daba el bando
   equivocado: el que tenía que hacer tablas con negras jugaba con la dama
   blanca. Esos van solo a su página, que sí hace mover primero a la máquina. */
function filaDeFinal(f, titulo) {
    const empiezaLaMaquina = f.fen.split(" ")[1] !== f.alumno;
    return {
        id: f.id, titulo: titulo + " (" + (f.meta === "tablas" ? "hacer tablas" : "ganar") + " con " + (f.alumno === "w" ? "blancas" : "negras") + ")",
        fen: f.fen, final: !empiezaLaMaquina, guion: [f.idea, f.pista ? "Pista: " + f.pista : null].filter(Boolean),
        // «🪟 Que lo practiquen»: ese final en su página, con su meta y sus pistas.
        practica: { enlace: f.id },
        nota: empiezaLaMaquina ? "Aquí empieza la máquina: se juega en su página, con «Que la practiquen»." : undefined,
    };
}

const ADAPTADORES_ENTRENO = {
    mates: {
        corto: "En 1, en 2 y en 3",
        desc: "Mate en 1, en 2 y en 3: posiciones de partidas reales con una sola forma de dar mate.",
        async cargar() {
            const [mates, dif] = await Promise.all([bajarJsonEntreno("entreno/data/mates.json"), bajarJsonEntreno("entreno/data/mates-dificultad.json").catch(() => null)]);
            const cats = ["mate1", "mate2", "mate3"];
            return cats.map((c, k) => {
                const centro = dif && dif.categorias && dif.categorias[c] ? dif.categorias[c].centro : null;
                const items = mates.filter((m) => m.category === c).map((m, i) => ({
                    id: m.id, titulo: (i + 1) + ". Juegan " + (m.fen.split(" ")[1] === "w" ? "blancas" : "negras"),
                    fen: m.fen, solucion: m.solution, elo: (dif && dif.elo && dif.elo[m.id]) || centro || 1200, guion: ["La solución: " + m.solution.join(" ") + "."],
                }));
                return { id: c, titulo: "Mate en " + (k + 1), desc: (centro ? "Alrededor de " + centro + " puntos Elo · " : "") + items.length + " ejercicios",
                    items, practica: { tanda: { banco: "mates", filtro: "cat:" + c, titulo: "Mate en " + (k + 1) } } };
            });
        },
    },
    desafios: {
        corto: "Con enunciado y explicación",
        desc: "Problemas pensados para enseñar: carreras de peones, ganar material, defender. Con su enunciado y su explicación.",
        async cargar() {
            const d = await bajarJsonEntreno("entreno/data/desafios.json");
            return (d.categories || []).map((c) => {
                const todos = (d.challenges || []).filter((x) => x.cat === c.id);
                /* Van TODOS, numerados dentro de su tema (el «n» del archivo es el del
                   cuaderno entero: con él, «Carrera a la coronación» empezaba en el 73).
                   Los que no tienen los dos reyes —casi todas las carreras de peones— no
                   van al tablero de la clase: chess.js los carga, pero rompen a Stockfish
                   para el resto de la sesión. Se ven, se explican con su guion y se
                   abren en la página de Desafíos, que tiene su propio motor. */
                const items = todos.map((x, i) => {
                    const conReyes = TandaCalentamiento.tieneLosDosReyes(x.fen);
                    const guion = [x.text, "La solución: " + x.solution.san.join(" ") + ".", x.solution.explain].filter(Boolean);
                    const titulo = (i + 1) + ". " + x.text;
                    // «🪟 Que la practiquen» abre ESTE desafío a cada alumno, no la sección.
                    const practica = { enlace: String(x.n) };
                    if (!conReyes) return { id: "desafio-" + x.n, titulo, fen: x.fen, soloVer: true, guion, practica,
                        nota: "Sin los dos reyes: no va al tablero de la clase. «Que la practiquen» se lo abre a cada alumno en una ventana." };
                    return { id: "desafio-" + x.n, titulo, fen: x.fen, solucion: x.solution.san, prompt: x.text, elo: 1100, guion, practica };
                });
                const enClase = items.filter((x) => !x.soloVer).length;
                const fuera = items.length - enClase;
                return { id: c.id, emoji: c.emoji, titulo: c.title, desc: c.desc + " · " + items.length + " ejercicios"
                    + (fuera ? ", " + enClase + " van al tablero de la clase" : ""),
                    items, practica: enClase >= 5 ? { tanda: { banco: "desafios", filtro: "cat:" + c.id, titulo: "Desafíos: " + c.title } } : { enlace: null } };
            });
        },
    },
    practicas: {
        corto: "Mates de escuela, motivos y finales",
        desc: "Las series de Practicar: cinco posiciones cada una, con una jugada que la resuelve. «Que la practiquen» le abre a cada alumno esa posición sola.",
        async cargar() {
            const P = await cargarScriptEntreno("js/practicas-series.js", "PracticasSeries");
            return P.SETS.map((serie) => {
                const items = serie.rounds.map((r, k) => {
                    const san = EntrenosClase.sanDe(r.fen, r.from, r.to, r.promotion);
                    return { id: "practica-" + serie.id + "-" + k, titulo: (k + 1) + ". Juegan " + (r.fen.split(" ")[1] === "w" ? "blancas" : "negras"),
                        fen: r.fen, solucion: san ? [san] : null, prompt: serie.title, elo: 900,
                        guion: [serie.desc].concat(san ? ["La jugada: " + san + "."] : []),
                        // «serie:índice», como lo nombra la página (y su repaso).
                        practica: { enlace: serie.id + ":" + k } };
                });
                return { id: serie.id, emoji: serie.emoji, titulo: serie.title, desc: serie.desc + " · " + items.length + " posiciones", items, practica: { enlace: null } };
            });
        },
    },
    visualizacion: {
        corto: "La línea de memoria",
        desc: "Ejercicios de Táctica según cuántas jugadas hay que ver de memoria. En la clase: la posición, y que digan la línea entera.",
        async cargar() {
            const d = await temasParaEntrenos();
            const niveles = [["l1", "Visualiza 1 jugada por delante"], ["l2", "Visualiza 2 jugadas"], ["l3", "Visualiza 3 jugadas"], ["l4", "Visualiza 4 jugadas"], ["l5", "Visualiza 5 jugadas o más"]];
            return niveles.map(([id, titulo], k) => {
                const sub = TandaCalentamiento.filtrar(d.puzzles, "largo:" + id);
                /* De fácil a difícil, como en su página (js/entreno-visualizacion.js): los
                   de táctica de la casa no traen rating y van al final, con el id de
                   desempate. Restar un rating que no está da NaN: quedaban metidos en
                   cualquier lugar de la lista, con el rótulo «ELO undefined». */
                const r = (pid) => (typeof sub[pid].rating === "number" ? sub[pid].rating : Infinity);
                const centro = TandaCalentamiento.eloDe(sub);
                const items = Object.keys(sub).sort((a, b) => (r(a) - r(b)) || (a < b ? -1 : a > b ? 1 : 0)).map((pid, i) => {
                    const conRating = typeof sub[pid].rating === "number";
                    return {
                        id: pid, titulo: (i + 1) + ". " + (conRating ? "ELO " + sub[pid].rating : "Sin ELO") + " · " + Math.ceil(sub[pid].solution.length / 2) + " jugadas tuyas",
                        fen: sub[pid].fen, solucion: sub[pid].solution, elo: conRating ? sub[pid].rating : centro, guion: ["La línea: " + sub[pid].solution.join(" ") + "."],
                    };
                });
                return { id, titulo: "Nivel " + (k + 1) + ": " + titulo, desc: items.length + " ejercicios", items,
                    practica: { tanda: { banco: "temas", filtro: "largo:" + id, titulo: "Visualización, nivel " + (k + 1) } } };
            });
        },
    },
    "precision-posicional": {
        corto: "¿Cuál es el plan?",
        desc: "¿Cuál es el plan? Cuatro opciones, una correcta y su explicación. Se preguntan a la clase como pregunta de opciones.",
        async cargar() {
            const [items, criterio] = await Promise.all([
                cargarScriptEntreno("js/precision-posicional-items.js", "PRECISION_POSICIONAL_ITEMS"),
                cargarScriptEntreno("js/precision-posicional-criterio.js", "PrecisionPosicionalCriterio").catch(() => null),
            ]);
            const areas = criterio && criterio.AREAS ? criterio.AREAS : [...new Set(items.map((i) => i.area))].map((id) => ({ id, nombre: id }));
            return areas.map((a) => {
                const suyos = items.filter((i) => i.area === a.id).map((i, k) => ({
                    id: i.id, titulo: (k + 1) + ". Dificultad " + i.dificultad + " · " + i.enunciado, fen: i.fen,
                    prompt: i.enunciado, opciones: i.opciones, correcta: i.correcta, elo: 700 + 400 * (i.dificultad || 2),
                    guion: ["La correcta: " + i.opciones[i.correcta], i.explica].filter(Boolean),
                }));
                return { id: a.id, emoji: a.emoji, titulo: a.nombre, desc: suyos.length + " posiciones", items: suyos, practica: { enlace: null } };
            });
        },
    },
    /* Los dilemas de la prueba de estilo: una posición con dos jugadas que
       Stockfish valora casi igual y que son de carácter opuesto (atacar o
       maniobrar, abrir o cerrar…). Se preguntan a la clase como pregunta de
       opciones SIN correcta (como el termómetro): cada uno vota la que
       jugaría y después se ve el reparto. Qué representa cada jugada va en el
       guion, que ve solo el profe, para no tirar el voto. Ver «Dilemas de
       estilo en la clase» en docs/decisiones/entrenamiento.md. */
    estilo: {
        etiqueta: "Dilemas de estilo",
        sinAbrir: true,
        corto: "¿Cuál jugarías?",
        desc: "Dos jugadas igual de buenas y de carácter opuesto: la clase vota la que jugaría y se ve el reparto. No hay una correcta.",
        async cargar() {
            const B = await cargarScriptEntreno("js/estilo-items.js", "EstiloItems");
            const es = (san) => (window.PreparacionLineas && PreparacionLineas.sanEs ? PreparacionLineas.sanEs(san)
                : String(san).replace(/^[NBRQK]/, (p) => ({ N: "C", B: "A", R: "T", Q: "D", K: "R" })[p]).replace(/=([NBRQ])/, (_, p) => "=" + ({ N: "C", B: "A", R: "T", Q: "D" })[p]));
            const cp = (v) => (v >= 0 ? "+" : "−") + (Math.abs(v) / 100).toFixed(2).replace(".", ",");
            return Object.keys(B.EJES).map((eje) => {
                const E = B.EJES[eje];
                const items = B.ITEMS.filter((i) => i.eje === eje).map((i, k) => ({
                    id: i.id,
                    titulo: (k + 1) + ". Juegan las " + (i.fen.split(" ")[1] === "w" ? "blancas" : "negras") + ": " + es(i.a.san) + " o " + es(i.b.san),
                    fen: i.fen,
                    prompt: "¿Cuál jugarías? No hay una correcta: para el motor valen casi lo mismo.",
                    opciones: [es(i.a.san), es(i.b.san)], correcta: null, sinCorrecta: true,
                    guion: [
                        "A, " + es(i.a.san) + ": " + E.polos[i.a.polo].toLowerCase() + " (Stockfish: " + cp(i.a.eval) + " para quien mueve).",
                        "B, " + es(i.b.san) + ": " + E.polos[i.b.polo].toLowerCase() + " (Stockfish: " + cp(i.b.eval) + " para quien mueve).",
                        "De " + i.fuente.blancas + " – " + i.fuente.negras + (i.fuente.evento ? ", " + i.fuente.evento : "") + ".",
                    ],
                }));
                return { id: eje, titulo: E.nombre, desc: items.length + " posiciones", items, practica: { enlace: null } };
            });
        },
    },
    aperturas: {
        corto: "Líneas y trampas",
        desc: "Las líneas de apertura y las celadas: la idea, la jugada clave y la línea entera para jugarla con la clase.",
        async cargar() {
            const A = await cargarScriptEntreno("js/aperturas-lineas.js", "AperturasLineas");
            return [["apertura", "Aperturas"], ["celada", "Celadas"]].map(([tipo, titulo]) => {
                const items = A.LINEAS.filter((l) => l.tipo === tipo).map((l) => {
                    const n = l.jugadas.length;
                    return { id: l.id, titulo: l.nombre + " (" + (l.color === "w" ? "blancas" : "negras") + ", nivel " + l.nivel + ")",
                        fen: EntrenosClase.posicionTras(null, l.jugadas, 0), linea: l.jugadas,
                        // La pregunta: la posición antes de la última jugada de la línea.
                        fenClave: EntrenosClase.posicionTras(null, l.jugadas, n - 1), solucion: [l.jugadas[n - 1]], elo: 700 + 300 * (l.nivel || 1),
                        prompt: "¿Cuál es la jugada que sigue en «" + l.nombre + "»?",
                        guion: ["La línea: " + l.jugadas.join(" ") + ".", l.idea, l.clave].filter(Boolean),
                        practica: { enlace: l.id } };
                });
                return { id: tipo, titulo, desc: items.length + " líneas", items, practica: { enlace: null } };
            });
        },
    },
    estudio: {
        corto: "Fichas para explicar",
        desc: "Las fichas de estudio: el guion para explicarla en clase y, después, su práctica.",
        async cargar() {
            const [F, A] = await Promise.all([cargarScriptEntreno("js/fichas-estudio.js", "FichasEstudio"), cargarScriptEntreno("js/aperturas-lineas.js", "AperturasLineas")]);
            return (F.CATEGORIAS || []).map((c) => {
                const items = F.FICHAS.filter((f) => f.categoria === c.id).map((f) => {
                    const linea = f.lineaId ? A.LINEAS.find((l) => l.id === f.lineaId) : null;
                    const fen = f.fen || (linea ? EntrenosClase.posicionTras(null, linea.jugadas, linea.jugadas.length)
                        : f.jugadas ? EntrenosClase.posicionTras(null, f.jugadas, f.jugadas.length) : null);
                    const solucion = f.fen && Array.isArray(f.linea) && f.linea.length ? f.linea : null;
                    return { id: "ficha-" + f.id, titulo: f.titulo + " — " + f.subtitulo, fen, solucion, elo: 700 + 300 * (f.nivel || 1),
                        guion: [f.resumen, f.diagrama].concat(Array.isArray(f.centro) ? f.centro : []).filter(Boolean),
                        practica: f.temaPractica ? { tanda: { banco: "temas", filtro: "tema:" + f.temaPractica, titulo: f.titulo } }
                            : linea ? { enlaceDe: "aperturas", recorte: linea.id } : { enlace: f.id } };
                });
                return { id: c.id, titulo: c.etiqueta + " (" + c.sub + ")", desc: items.length + " fichas", items, practica: { enlace: null } };
            });
        },
    },
    finales: {
        corto: "Contra la máquina",
        desc: "Los finales que hay que saber ganar o hacer tablas. En la clase: explicarlo y que cada uno lo juegue contra la máquina.",
        async cargar() {
            const d = await bajarJsonEntreno("entreno/data/finales.json");
            const items = (d.finales || []).map((f, i) => filaDeFinal(f, (i + 1) + ". " + f.titulo));
            return [{ id: "finales", titulo: "Finales contra la máquina", desc: items.length + " finales", items, practica: { enlace: null } }];
        },
    },
    /* Las posiciones de las clases (entreno/data/finales-clases.json, que arma
       herramientas/finales-clases-generar.js), un grupo por día y el más
       reciente arriba: así el entrenamiento que se preparó para hoy es lo
       primero que aparece. Cada una va contra la máquina de la clase, con el
       reloj que esté elegido en Practicar. */
    "finales-clases": {
        corto: "Contra la máquina, por día",
        desc: "Las posiciones preparadas para cada clase, un grupo por día (el más reciente arriba). En la clase: explicarla y que cada uno la juegue contra la máquina, con el reloj que elijas en Practicar.",
        async cargar() {
            const d = await bajarJsonEntreno("entreno/data/finales-clases.json");
            const porDia = new Map();
            (d.finales || []).forEach((f) => {
                const dia = (f.clase && f.clase.fecha) || "";
                if (!porDia.has(dia)) porDia.set(dia, []);
                porDia.get(dia).push(f);
            });
            // El día es «AAAA-MM-DD» escrito: se da vuelta como texto, sin pasar por Date.
            return [...porDia.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([dia, lista]) => {
                const [aa, mm, dd] = dia.split("-");
                const items = lista.map((f, i) => filaDeFinal(f, (i + 1) + ". " + String(f.titulo).replace(/^\d\d\/\d\d · /, "")));
                return { id: "clase-" + dia, titulo: dia ? "Clase del " + dd + "/" + mm + "/" + aa : "Sin fecha", desc: items.length + " posiciones", items, practica: { enlace: null } };
            });
        },
    },
    memoria: {
        corto: "La Fotografía",
        desc: "Ver la posición unos segundos y reconstruirla. En la clase: la Fotografía (se ve y las piezas desaparecen de todos los tableros).",
        async cargar() {
            const d = await bajarJsonEntreno("entreno/data/memoria.json");
            const tramos = [[3, 6, 8], [7, 10, 12], [11, 16, 15], [17, 24, 20], [25, 32, 30]];
            return tramos.map(([a, b, seg]) => {
                // Todas las del banco (40 por cada cantidad de piezas). Antes iban 8 de
                // cada una: 240 de 1200, sin que nada lo dijera.
                const items = [];
                for (let n = a; n <= b; n++) ((d.porPiezas || {})[n] || []).forEach((p) => items.push({
                    id: p.id, titulo: (items.length + 1) + ". " + n + " piezas", fen: p.fen, foto: seg, guion: ["Pídeles que la reconstruyan en su tablero o que la dicten pieza por pieza."],
                }));
                return { id: a + "-" + b, titulo: "De " + a + " a " + b + " piezas", desc: seg + " segundos para mirarla · " + items.length + " posiciones", items, practica: { enlace: null } };
            });
        },
    },
    "aprende-a-jugar": {
        corto: "Las lecciones de Lichess",
        desc: "Las 18 etapas de Lichess, nivel por nivel: elige uno y «Que la practiquen» se lo abre a cada alumno con sus estrellas.",
        async cargar() {
            await cargarScriptEntreno("js/mini-chess.js", "MiniChess");
            await cargarScriptEntreno("js/aprende-a-jugar-motor.js", "AprendeMotor");
            const etapas = await cargarScriptEntreno("js/aprende-a-jugar-etapas.js", "APRENDE_ETAPAS");
            return etapas.map((e) => {
                const items = e.niveles.map((n) => {
                    /* Va «Al tablero» lo que el tablero de la clase acepta (los dos
                       reyes, sin jaque imposible); el resto se ve y se manda a practicar
                       en su página. Las estrellas no existen en el tablero de la clase:
                       solo salen en la página. */
                    const alTablero = !PosicionValida.motivo(n.fen);
                    const guion = [n.meta]
                        .concat(n.estrellas.length ? ["Estrellas en: " + n.estrellas.join(", ") + "."] : [])
                        .concat(["Tres estrellas con " + n.jugadas + (n.jugadas === 1 ? " jugada." : " jugadas.")]);
                    return { id: "aj-" + e.clave + "-" + n.id, titulo: "Nivel " + n.id + ": " + n.meta, fen: n.fen,
                        soloVer: !alTablero, guion, practica: { enlace: e.clave + "/" + n.id },
                        nota: !alTablero ? "No va al tablero de la clase: con «Que la practiquen» a cada alumno se le abre este nivel en su página."
                            : n.estrellas.length ? "En el tablero de la clase no salen las estrellas: con «Que la practiquen» cada alumno lo juega con ellas." : null };
                });
                return { id: e.clave, emoji: e.icono || "⭐", titulo: e.numero + ". " + e.titulo, desc: e.subtitulo + " · " + items.length + " niveles",
                    items, practica: { enlace: e.clave } };
            });
        },
    },
    aprender: {
        corto: "Las piezas y las reglas",
        desc: "Las lecciones de Aprender: cómo mueve cada pieza, las reglas especiales y las tácticas básicas.",
        async cargar() {
            await cargarScriptEntreno("js/aprender-lecciones.js", "AprenderLecciones");
            const L = window.AprenderLecciones;
            return L.CATEGORY_ORDER.filter((c) => L.LESSONS.some((l) => l.cat === c)).map((c) => {
                const items = L.LESSONS.filter((l) => l.cat === c).flatMap((l) => {
                    /* Una lección de varias posiciones («¿Jaque mate o ahogado?») va una
                       por posición, como pregunta de opciones: antes solo iba la primera,
                       y el ahogado no se veía nunca en la clase. */
                    if (l.type === "quiz" && Array.isArray(l.rounds) && l.rounds.length) {
                        const OPCIONES = { mate: "Jaque mate", ahogado: "Ahogado" };
                        const claves = Object.keys(OPCIONES);
                        return l.rounds.map((r, k) => ({
                            id: l.id + "-" + (k + 1), titulo: l.title + " (" + (k + 1) + " de " + l.rounds.length + ")", fen: r.fen,
                            prompt: l.title, opciones: claves.map((x) => OPCIONES[x]), correcta: claves.indexOf(r.answer), elo: 600,
                            guion: [l.text, "La respuesta: " + (OPCIONES[r.answer] || r.answer) + "."],
                        }));
                    }
                    const fen = l.fen || null;
                    const san = l.type === "move" && l.solution ? EntrenosClase.sanDe(l.fen, l.solution.from, l.solution.to, l.solution.promotion) : null;
                    return { id: l.id, titulo: l.title, fen, solucion: san ? [san] : null, prompt: l.type === "move" ? l.text : null, elo: 600,
                        guion: [l.text].concat(san ? ["La jugada: " + san + "."] : []).concat(l.targets ? ["Las casillas: " + l.targets.join(", ") + "."] : []) };
                });
                return { id: c, titulo: L.CATEGORY_LABEL[c], desc: items.length + " lecciones", items, practica: { enlace: null } };
            });
        },
    },
};

/* ---------- La pestaña ---------- */
let entrenosView = { slug: null, grupo: null, mostrar: EntrenosClase.POR_PAGINA };
const entrenosDatos = new Map();     // slug → promesa de sus grupos
let entrenoEnCurso = null;           // profe: {slug, recorte, at} — lo que pidió que abran todos (va en la presencia)
let entrenoVisto = null;             // alumno: el último pedido que cerró
let vistaPreviaEntrenos = null;

const herramientasDelSitio = () => (window.MaterialPlataforma && MaterialPlataforma.HERRAMIENTAS) || [];

function entrenoBoton(texto, fn, principal, titulo) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = principal
        ? "text-xs font-semibold px-2 py-1 rounded-lg bg-accent-500 hover:bg-accent-600 text-brand-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400"
        : "text-xs font-semibold px-2 py-1 rounded-lg bg-brand-100 hover:bg-brand-200 dark:bg-brand-700 dark:hover:bg-brand-600 text-brand-700 dark:text-brand-200 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
    textoConEmojiMudo(b, texto);
    if (titulo) b.title = titulo;
    b.addEventListener("click", fn);
    return b;
}

// Las migas de la pestaña: «‹ Entrenamientos · ‹ Mates», en una sola fila.
function entrenoMigas(body) {
    let nav = body.querySelector(":scope > .entreno-migas");
    if (!nav) {
        nav = document.createElement("div");
        nav.className = "entreno-migas flex flex-wrap items-center gap-x-3 gap-y-1 mb-2";
        body.prepend(nav);
    }
    return nav;
}
function entrenoVolver(body, texto, fn) {
    entrenoMigas(body).appendChild(tacticsBackBtn(texto, fn));
}

function pintarEntrenos() {
    const body = document.getElementById("entrenos-body");
    const tipos = document.getElementById("tipos-body");
    if (!body) return;
    if (!vistaPreviaEntrenos) vistaPreviaEntrenos = crearVistaPreviaLote("sesion_vista_previa_entrenos_v1");
    vistaPreviaEntrenos.reiniciar();
    body.replaceChildren();
    tipos.hidden = entrenosView.slug !== "tipos";
    const tarjetas = EntrenosClase.tarjetas(herramientasDelSitio(), ADAPTADORES_ENTRENO);
    if (!entrenosView.slug) { pintarCatalogoEntrenos(body, tarjetas); return; }
    const t = tarjetas.find((x) => x.slug === entrenosView.slug);
    if (!t) { entrenosView = { slug: null, grupo: null, mostrar: EntrenosClase.POR_PAGINA }; pintarCatalogoEntrenos(body, tarjetas); return; }
    entrenoVolver(body, "‹ Entrenamientos", () => { entrenosView = { slug: null, grupo: null, mostrar: EntrenosClase.POR_PAGINA }; pintarEntrenos(); });
    // Habilidades: la cascada de siempre (renderTiposView, en sesion.js), debajo.
    if (t.slug === "tipos") { ensureTiposLoaded(); return; }
    const tit = document.createElement("h3");
    tit.className = "font-semibold text-brand-800 dark:text-white text-sm";
    textoConEmojiMudo(tit, t.emoji + " " + t.label);
    const ad = ADAPTADORES_ENTRENO[t.slug];
    // Dentro de un grupo no se repite lo de arriba: el título del grupo basta.
    if (!entrenosView.grupo) {
        body.appendChild(tit);
        // `sinAbrir`: lo que no se abre a la clase (la prueba de estilo es una
        // vez y de cada uno; en clase van sus dilemas, uno por uno).
        if (!(ad && ad.sinAbrir)) body.appendChild(cajaQueLoAbran(t, null));
    }
    if (!ad) {
        // Las que se abren ya en un modo o un nivel (Coordenadas, 4×4): un botón por cada uno.
        const h = herramientasDelSitio().find((x) => x.slug === t.slug);
        if (h && Array.isArray(h.rondasClase) && h.rondasClase.length) {
            const fila = document.createElement("div");
            fila.className = "flex flex-wrap items-center gap-1.5 mt-2";
            const dice = document.createElement("p");
            dice.className = "w-full text-xs text-brand-600 dark:text-brand-300";
            dice.textContent = h.rondasTitulo || "O que lo abran ya en:";
            fila.appendChild(dice);
            h.rondasClase.forEach(([id, nombre]) => fila.appendChild(entrenoBoton("🪟 " + nombre, () => pedirQueLoAbran(t.slug, id), false,
                "A cada alumno se le abre «" + t.label + "» ya jugando: " + nombre)));
            body.appendChild(fila);
        }
        const p = document.createElement("p");
        p.className = "text-xs text-brand-450 dark:text-brand-350 mt-2";
        p.textContent = t.slug === "campeon"
            ? "Con «Abrirlo a todos en una ventana», a cada alumno se le abre el test encima de la clase y lo contesta solo, a su ritmo. Al terminar, su resultado se guarda en su cuenta y aparece abajo. Cuando todos terminen, «Cerrar la ventana a todos»."
            : "Este entrenamiento tiene su propio tablero: con «Abrirlo a todos en una ventana», a cada alumno se le abre encima de la clase, como la práctica contra el motor. Cuando termines, «Cerrar la ventana a todos».";
        body.appendChild(p);
        if (t.slug === "campeon") pintarCampeonDeLaClase(body);
        return;
    }
    if (!entrenosView.grupo) {
        const desc = document.createElement("p");
        desc.className = "text-xs text-brand-450 dark:text-brand-350 mt-2";
        desc.textContent = ad.desc;
        body.appendChild(desc);
    }
    if (!entrenosDatos.has(t.slug)) {
        const p = ad.cargar();
        p.catch(() => entrenosDatos.delete(t.slug));
        entrenosDatos.set(t.slug, p);
    }
    const cargando = document.createElement("p");
    cargando.className = "text-sm text-brand-450 dark:text-brand-350 mt-2";
    cargando.textContent = "Cargando…";
    body.appendChild(cargando);
    const slug = t.slug, grupo = entrenosView.grupo;
    entrenosDatos.get(t.slug).then((grupos) => {
        if (entrenosView.slug !== slug || entrenosView.grupo !== grupo) return;
        cargando.remove();
        if (!grupo) pintarGruposEntreno(body, t, grupos);
        else pintarEjerciciosEntreno(body, t, grupos.find((g) => g.id === grupo));
    }).catch((e) => {
        console.error(e);
        cargando.textContent = "No se pudo cargar «" + t.label + "». Recarga la página e inténtalo de nuevo.";
    });
}

/* «¿Qué campeón juega como tú?» en la clase: cada uno lo contesta en su
   ventana y la página lo guarda al terminar (public.estilo_campeon). Acá el
   profe ve qué le tocó a cada alumno conectado, con lo mismo que Informes
   (js/estilo-campeon-clase.js, que se carga recién ahora): la última vez que
   lo hizo, con su fecha, y quién falta. Quién ve qué lo decide la RLS de la
   tabla. «Actualizar» vuelve a leer, para ver a los que van terminando. Ver
   «El test en la clase en vivo» en docs/decisiones/entrenamiento.md. */
function pintarCampeonDeLaClase(body) {
    const sec = document.createElement("section");
    sec.className = "mt-3";
    sec.setAttribute("data-campeon-clase", "");
    const cab = document.createElement("div");
    cab.className = "flex flex-wrap items-center gap-2 mb-2";
    const h = document.createElement("h4");
    h.className = "font-semibold text-brand-800 dark:text-white text-sm";
    textoConEmojiMudo(h, "🏆 Qué le tocó a cada uno de los conectados");
    cab.appendChild(h);
    const caja = document.createElement("div");
    async function cargar() {
        const alumnos = [...onlineStudents.entries()].map(([id, s]) => ({ id, nombre: s.full_name || s.email || "Alumno" }));
        if (!alumnos.length) { caja.textContent = "Todavía no hay alumnos conectados."; return; }
        try {
            await Promise.all([
                cargarScriptEntreno("js/estilo-campeones.js", "EstiloCampeones"),
                cargarScriptEntreno("js/estilo-campeon-clase.js", "EstiloCampeonClase"),
                cargarScriptEntreno("js/hora-cr.js", "HoraCR"),
            ]);
        } catch (e) {
            console.error(e);
            caja.textContent = "No se pudieron cargar los resultados. Recarga la página e inténtalo de nuevo.";
            return;
        }
        await EstiloCampeonClase.montar(caja, { sb, alumnos, sinIntro: true });
    }
    cab.appendChild(entrenoBoton("🔄 Actualizar", cargar, false, "Vuelve a leer los resultados, para ver a los que ya terminaron"));
    sec.appendChild(cab);
    sec.appendChild(caja);
    body.appendChild(sec);
    cargar();
}

/* El catálogo, en dos partes para que no sea una sola lista larga: los que
   se dan con el tablero de la clase (tienen ejercicios) y los que se hacen en
   su propia página. */
function pintarCatalogoEntrenos(body, tarjetas) {
    const p = document.createElement("p");
    p.className = "text-xs text-brand-450 dark:text-brand-350 mb-2";
    p.textContent = "Elige uno: muestra la posición para explicarla, pregúntala a la clase y después que lo practiquen.";
    body.appendChild(p);
    const partes = [
        ["Con el tablero de la clase", tarjetas.filter((t) => t.conLista || t.slug === "tipos")],
        ["Con su propio tablero: se abren en una ventana", tarjetas.filter((t) => !t.conLista && t.slug !== "tipos")],
    ];
    partes.forEach(([titulo, lista]) => {
        if (!lista.length) return;
        const h = document.createElement("h3");
        h.className = "text-xs font-semibold uppercase tracking-wide text-brand-600 dark:text-brand-300 mt-3 mb-1.5";
        h.textContent = titulo;
        body.appendChild(h);
        const grid = document.createElement("ul");
        grid.className = "grid grid-cols-2 gap-2";
        lista.forEach((t) => {
            const li = document.createElement("li");
            const b = document.createElement("button");
            b.type = "button";
            b.dataset.entreno = t.slug;
            b.className = "w-full h-full text-left px-3 py-2.5 rounded-lg bg-brand-50 hover:bg-brand-100 dark:bg-brand-800 dark:hover:bg-brand-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            const a = document.createElement("span");
            a.className = "block text-sm font-semibold text-brand-800 dark:text-white";
            textoConEmojiMudo(a, t.emoji + " " + t.label);
            b.appendChild(a);
            const d = ADAPTADORES_ENTRENO[t.slug];
            if (t.slug === "tipos" || d) {
                const c = document.createElement("span");
                c.className = "block text-xs text-brand-450 dark:text-brand-350 mt-0.5";
                c.textContent = t.slug === "tipos" ? "El Detective, el Barrido y 17 más" : d.corto || "";
                if (c.textContent) b.appendChild(c);
            }
            b.addEventListener("click", () => { entrenosView = { slug: t.slug, grupo: null, mostrar: EntrenosClase.POR_PAGINA }; pintarEntrenos(); });
            li.appendChild(b);
            grid.appendChild(li);
        });
        body.appendChild(grid);
    });
}

function pintarGruposEntreno(body, t, grupos) {
    const lista = document.createElement("div");
    lista.className = "space-y-1.5 mt-2";
    grupos.forEach((g) => {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.grupo = g.id;
        b.className = "w-full text-left text-sm px-3 py-2.5 rounded-lg bg-brand-50 hover:bg-brand-100 dark:bg-brand-800 dark:hover:bg-brand-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
        const a = document.createElement("span");
        a.className = "font-semibold text-brand-800 dark:text-white";
        textoConEmojiMudo(a, (g.emoji ? g.emoji + " " : "") + g.titulo);
        const d = document.createElement("span");
        d.className = "block text-xs text-brand-450 dark:text-brand-350 mt-0.5";
        d.textContent = g.desc + " ›";
        b.append(a, d);
        b.addEventListener("click", () => { entrenosView = { slug: t.slug, grupo: g.id, mostrar: EntrenosClase.POR_PAGINA }; pintarEntrenos(); });
        lista.appendChild(b);
    });
    body.appendChild(lista);
}

function pintarEjerciciosEntreno(body, t, g) {
    if (!g) { entrenosView.grupo = null; pintarEntrenos(); return; }
    entrenoVolver(body, "‹ " + t.label, () => { entrenosView = { slug: t.slug, grupo: null, mostrar: EntrenosClase.POR_PAGINA }; pintarEntrenos(); });
    const tit = document.createElement("p");
    tit.className = "font-semibold text-brand-800 dark:text-white text-sm mt-2";
    textoConEmojiMudo(tit, t.emoji + " " + t.label + ": " + (g.emoji ? g.emoji + " " : "") + g.titulo);
    body.appendChild(tit);
    if (g.practica && g.practica.tanda) body.appendChild(cajaQueLoPractiquen(g.practica.tanda));
    const barra = document.createElement("div");
    barra.className = "flex items-center justify-between gap-2 mt-2";
    const cuenta = document.createElement("p");
    cuenta.className = "text-xs text-brand-450 dark:text-brand-350 min-w-0 truncate";
    cuenta.textContent = g.desc;
    barra.append(cuenta, vistaPreviaEntrenos.control());
    body.appendChild(barra);
    const ul = document.createElement("ul");
    ul.className = "space-y-2 mt-2 max-h-[28rem] overflow-y-auto pr-1";
    g.items.slice(0, entrenosView.mostrar).forEach((item) => ul.appendChild(filaDeEntreno(t, item)));
    body.appendChild(ul);
    if (g.items.length > entrenosView.mostrar) {
        const mas = entrenoBoton("Mostrar " + Math.min(EntrenosClase.POR_PAGINA, g.items.length - entrenosView.mostrar) + " más (de " + g.items.length + ")", () => {
            entrenosView.mostrar += EntrenosClase.POR_PAGINA;
            pintarEntrenos();
        });
        mas.classList.add("mt-2");
        body.appendChild(mas);
    }
}

/* Un ejercicio: su rótulo, la vista previa, y lo que se puede hacer con él. */
function filaDeEntreno(t, item) {
    const li = document.createElement("li");
    li.className = "bg-brand-50 dark:bg-brand-800 rounded-lg p-2.5";
    li.dataset.entrenoItem = item.id;
    const label = document.createElement("p");
    label.className = "text-sm font-semibold text-brand-700 dark:text-brand-200";
    label.textContent = item.titulo;
    li.appendChild(label);
    const acciones = document.createElement("div");
    acciones.className = "flex items-center flex-wrap gap-1.5 mt-2";
    const previa = entrenoBoton("👁 Vista previa", () => {});
    if (item.fen) acciones.appendChild(previa);
    if (item.foto) {
        const fb = entrenoBoton("📸 Mostrar " + item.foto + " s y ocultar", () => tiposFotografia({ fen: item.fen }, item.foto, fb), true,
            "La clase ve la posición y después las piezas desaparecen de todos los tableros");
        acciones.appendChild(fb);
    } else if (item.fen && !item.soloVer) {
        acciones.appendChild(entrenoBoton("📥 Al tablero", () => aplicarPosicionEnClase(item.fen,
            item.linea ? "Posición inicial en el tablero: juega la línea con la clase (la tienes en «Guion»)." : "Posición en el tablero de la clase: explícala."),
        true, "La posición le llega a todos, para explicarla"));
    }
    const fenPregunta = item.soloVer ? null : item.fenClave || item.fen;
    if (item.opciones && fenPregunta) {
        acciones.appendChild(entrenoBoton("❓ Preguntar", () => preguntarDeOpcionesEntreno(item), false, item.sinCorrecta
            ? "Una pregunta de opciones sin correcta: cada uno vota y se ve el reparto" : "Una pregunta de opciones: la base la califica sola"));
    } else if (item.solucion && fenPregunta) {
        acciones.appendChild(entrenoBoton("❓ Preguntar", () => preguntarEntreno(fenPregunta, item.solucion, item.prompt, item.elo), false, "Se transmite a todos como una pregunta nueva"));
        acciones.appendChild(entrenoBoton("🔥 Calentamiento", () => mandarCalentamiento(fenPregunta, item.solucion, (t.label + ": " + item.titulo).slice(0, 140)), false,
            "Cada alumno la juega en su propio tablero"));
    }
    if (item.final) {
        acciones.appendChild(entrenoBoton("🤖 Que lo jueguen contra la máquina", () => practicarFinalEntreno(item), false, "Cada alumno juega el final contra el motor"));
    }
    if (item.practica && item.practica.tanda) {
        acciones.appendChild(entrenoBoton("🎯 Practicar el tema", () => abrirPracticaDeFila(li, item.practica.tanda), false, "Un calentamiento con ejercicios de este tema"));
    } else if (item.practica && (item.practica.enlace || item.practica.enlaceDe)) {
        const slug = item.practica.enlaceDe || t.slug;
        const recorte = item.practica.enlaceDe ? item.practica.recorte : item.practica.enlace;
        acciones.appendChild(entrenoBoton("🪟 Que la practiquen", () => pedirQueLoAbran(slug, recorte), false, "A cada alumno se le abre en una ventana encima de la clase"));
    }
    if (item.guion && item.guion.length) {
        const g = entrenoBoton("🔎 Guion", () => {
            const abierta = caja.hidden;
            caja.hidden = !abierta;
            g.setAttribute("aria-expanded", String(abierta));
        }, false, "Solo lo ves tú: la respuesta y cómo explicarlo");
        g.setAttribute("aria-expanded", "false");
        acciones.appendChild(g);
    }
    li.appendChild(acciones);
    if (item.nota) {
        const n = document.createElement("p");
        n.className = "text-xs text-brand-450 dark:text-brand-350 mt-1.5";
        n.textContent = item.nota;
        li.appendChild(n);
    }
    const caja = document.createElement("div");
    caja.hidden = true;
    caja.className = "text-xs text-brand-700 dark:text-brand-200 bg-white dark:bg-brand-900 rounded-lg p-2 mt-2 space-y-1";
    (item.guion || []).forEach((x) => { const p = document.createElement("p"); p.textContent = x; caja.appendChild(p); });
    li.appendChild(caja);
    if (item.fen) {
        const wrap = document.createElement("div");
        wrap.className = "hidden mt-2";
        li.appendChild(wrap);
        vistaPreviaEntrenos.registrar(wrap, previa, (w) => renderTacticsPreviewBoard(w, item.fen));
    }
    return li;
}

async function preguntarEntreno(fen, solucion, prompt, dificultad) {
    if (!(await aplicarPosicionEnClase(fen))) return;
    const plies = EntrenosClase.pliesDe(solucion);
    document.getElementById("question-plies-input").value = plies;
    const { data, error } = await crearPregunta(fen, plies, null, false, { prompt: prompt ? String(prompt).slice(0, 500) : undefined, dificultad });
    if (error) { console.error(error); setStatus("No se pudo crear la pregunta: " + error.message); return; }
    activateTeacherTab("preguntar");
    setStatus("Ejercicio enviado a la clase como pregunta.");
    computeEngineAnswer(data.id, fen, plies);
}

async function preguntarDeOpcionesEntreno(item) {
    if (!(await aplicarPosicionEnClase(item.fen))) return;
    const q = await crearPreguntaDeOpciones(item.prompt, item.opciones, item.correcta, item.elo);
    if (q) activateTeacherTab("preguntar");
}

async function practicarFinalEntreno(item) {
    if (!(await aplicarPosicionEnClase(item.fen))) return;
    if (typeof PracticeEngine !== "undefined") PracticeEngine.preload();
    // Nivel máximo: el motor defiende (o ataca) lo mejor posible, como en Finales contra la máquina.
    const { error } = await crearPractica(item.fen, "max");
    if (error) { console.error(error); setStatus("No se pudo iniciar la práctica: " + error.message); return; }
    activateTeacherTab("practicar");
    setStatus("🤖 Cada alumno juega «" + item.titulo + "» contra la máquina.");
}

/* «Que lo practiquen»: el calentamiento de js/clase-tanda.js con los
   ejercicios de este grupo, con nota o en competencia. */
function cajaQueLoPractiquen(tanda) {
    const caja = document.createElement("div");
    caja.className = "mt-2 rounded-lg border border-accent-500 bg-accent-50 dark:bg-brand-800 p-2.5";
    const p = document.createElement("p");
    p.className = "text-xs font-semibold text-brand-800 dark:text-white";
    textoConEmojiMudo(p, "🎯 Que lo practiquen: «" + tanda.titulo + "»");
    caja.appendChild(p);
    const fila = document.createElement("div");
    fila.className = "flex flex-wrap items-center gap-2 mt-1.5";
    const id = "entreno-practica-" + Math.random().toString(36).slice(2, 8);
    const modo = document.createElement("select");
    modo.id = id + "-modo";
    modo.className = "text-xs bg-white dark:bg-brand-800 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-1.5 text-brand-700 dark:text-brand-200";
    [["nota", "Con nota: distintos para cada uno"], ["reto", "Competencia: los mismos para todos"]].forEach(([v, txt]) => {
        const o = document.createElement("option"); o.value = v; o.textContent = txt; modo.appendChild(o);
    });
    const lm = document.createElement("label"); lm.htmlFor = modo.id; lm.className = "text-xs text-brand-700 dark:text-brand-200"; lm.textContent = "Modo";
    const min = document.createElement("input");
    min.id = id + "-min"; min.type = "number"; min.min = "1"; min.max = "60"; min.step = "1"; min.value = "5"; min.inputMode = "numeric";
    min.className = "w-16 text-xs bg-white dark:bg-brand-800 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-1 text-brand-700 dark:text-brand-200 focus:outline-none focus:ring-2 focus:ring-accent-500";
    const lmin = document.createElement("label"); lmin.htmlFor = min.id; lmin.className = "text-xs text-brand-700 dark:text-brand-200"; lmin.textContent = "Tiempo (minutos)";
    const ir = entrenoBoton("🔥 Mandar", async () => {
        const minutos = Number(min.value);
        if (!minutosValidos(minutos)) { min.focus(); return; }
        await mandarTandaCon({ banco: tanda.banco, filtro: tanda.filtro, titulo: tanda.titulo, reto: modo.value === "reto", minutos });
    }, true, "Cada alumno los resuelve en su tablero, debajo del de la clase");
    ir.dataset.practicar = "1";
    fila.append(lm, modo, lmin, min, ir);
    caja.appendChild(fila);
    return caja;
}

function abrirPracticaDeFila(li, tanda) {
    const ya = li.querySelector(".entreno-practica-fila");
    if (ya) { ya.remove(); return; }
    const caja = cajaQueLoPractiquen(tanda);
    caja.classList.add("entreno-practica-fila");
    li.appendChild(caja);
    const sel = caja.querySelector("select");
    if (sel) sel.focus();
}

/* «🪟 Abrirlo a todos en una ventana»: a cada alumno se le abre ese
   entrenamiento en una ventana encima de la clase (un marco con la página,
   ver pintarEntrenoDelProfe). Va en la presencia del profe, como la
   Fotografía: quien entra o recarga lo ve igual. */
function cajaQueLoAbran(t, recorte) {
    const fila = document.createElement("div");
    fila.className = "flex flex-wrap items-center gap-1.5 mt-2";
    fila.appendChild(entrenoBoton("🪟 Abrirlo a todos en una ventana", () => pedirQueLoAbran(t.slug, recorte), !ADAPTADORES_ENTRENO[t.slug],
        "A cada alumno se le abre «" + t.label + "» en una ventana encima de la clase"));
    const a = document.createElement("a");
    a.href = t.href;
    a.target = "_blank";
    a.rel = "noopener";
    a.className = "text-xs font-semibold text-accent-700 dark:text-accent-400 underline";
    a.textContent = "Abrirlo tú (otra pestaña)";
    fila.appendChild(a);
    return fila;
}

/* `puntuables` ({titulo, ejercicios: {"tipo:id": dificultad}}, solo
   Habilidades): la lista va a la base ANTES de pedirlo (entreno_pedidos), y
   su id viaja con el pedido: cada ejercicio que resuelva un alumno se guarda
   contra él y suma puntos de la clase (ver «Habilidades: los puntos»). Si no
   se pudo guardar, se abre igual, sin puntos. */
async function pedirQueLoAbran(slug, recorte, puntuables) {
    const e = EntrenosClase.enlaceDe(herramientasDelSitio(), slug, recorte);
    if (!e) return;
    let pedido = null;
    if (puntuables && puntuables.ejercicios && !vistaPrevia) {
        const { data, error } = await sb.from("entreno_pedidos")
            .insert({ slug, titulo: String(puntuables.titulo || "").slice(0, 120) || null, ejercicios: puntuables.ejercicios })
            .select("id").single();
        if (error) console.error(error);
        else pedido = data && data.id;
    }
    entrenoEnCurso = Object.assign({ slug, recorte: recorte || null, at: new Date().toISOString() }, pedido ? { pedido } : {});
    anunciarPresencia();
    pintarEntrenoPedido();
    pintarAciertosDelEntreno();
    setStatus("🪟 A tus alumnos se les abre «" + e.label + "» en una ventana encima de la clase."
        + (puntuables && !pedido ? " Esta vez no suma puntos: no se pudo guardar la lista de ejercicios." : ""));
}

function dejarDePedirloAbrir() {
    entrenoEnCurso = null;
    anunciarPresencia();
    pintarEntrenoPedido();
    pintarAciertosDelEntreno();
}

// Profe: lo que está pidiendo, con su botón para dejar de pedirlo.
function pintarEntrenoPedido() {
    const caja = document.getElementById("entreno-pedido");
    if (!caja) return;
    const e = entrenoEnCurso && EntrenosClase.enlaceDe(herramientasDelSitio(), entrenoEnCurso.slug, entrenoEnCurso.recorte);
    caja.hidden = !e;
    if (e) document.getElementById("entreno-pedido-texto").textContent = "Tus alumnos tienen abierto «" + e.label + "» en una ventana encima de la clase.";
}

/* Alumno: lo que abrió el profe, sacado de su presencia. El enlace sale de la
   lista del sitio (EntrenosClase.enlaceDe), nunca de lo que viene escrito.
   Se abre en una ventana encima de la clase (#entreno-ventana), como la
   práctica contra el motor: la página del entrenamiento va en un marco, en
   su modo «en clase» (js/main.js: sin encabezado ni pie). Se abre sola UNA
   vez por pedido; si el alumno la cierra, el aviso le deja volver. */
let entrenoAbiertoAt = null;   // el pedido que ya se abrió solo
let entrenoEnLaVentana = null; // el pedido cargado en el marco
let entrenoFocoAntes = null;

/* El «en-clase=1» va antes del «#»: Aprende a jugar elige el nivel con el
   fragmento (#torre/3), y pegado detrás quedaba adentro del fragmento. */
const enlaceEnClase = (href) => {
    const i = href.indexOf("#");
    const base = i < 0 ? href : href.slice(0, i), frag = i < 0 ? "" : href.slice(i);
    return base + (base.includes("?") ? "&" : "?") + "en-clase=1" + frag;
};

function abrirVentanaDeEntreno(e, at) {
    const v = document.getElementById("entreno-ventana");
    const marco = document.getElementById("entreno-ventana-marco");
    if (!v || !marco) return;
    if (entrenoEnLaVentana !== at) {
        marco.title = e.label + ", dentro de la clase";
        marco.src = enlaceEnClase(e.href);
        entrenoEnLaVentana = at;
    }
    textoConEmojiMudo(document.getElementById("entreno-ventana-titulo"), "📲 " + e.label + ": lo abrió tu profe");
    document.getElementById("entreno-ventana-pestana").href = e.href;
    if (v.classList.contains("hidden")) entrenoFocoAntes = document.activeElement;
    v.classList.remove("hidden");
    enfocarCuandoSeVea(document.getElementById("entreno-ventana-titulo"));
}

function cerrarVentanaDeEntreno(vaciar) {
    const v = document.getElementById("entreno-ventana");
    if (!v) return;
    const estabaAbierta = !v.classList.contains("hidden");
    v.classList.add("hidden");
    // Sin pedido, el marco se vacía: que no siga corriendo nada adentro.
    if (vaciar) {
        const marco = document.getElementById("entreno-ventana-marco");
        marco.removeAttribute("src");
        entrenoEnLaVentana = null;
    }
    if (estabaAbierta) {
        const volver = document.getElementById("entreno-aviso-abrir");
        const destino = volver && volver.checkVisibility && volver.checkVisibility() ? volver : entrenoFocoAntes;
        if (destino && destino.focus) destino.focus();
    }
}

function pintarEntrenoDelProfe(state) {
    const caja = document.getElementById("entreno-aviso");
    if (!caja || isTeacher) return;
    // Solo lo que anuncia el dueño del tablero (el profe de esta clase).
    const pedido = ((state || {})[boardOwnerId] || []).map((x) => x && x.entreno).find((x) => x && x.slug && x.at) || null;
    const e = pedido && EntrenosClase.enlaceDe(herramientasDelSitio(), pedido.slug, pedido.recorte);
    if (!e) { caja.hidden = true; cerrarVentanaDeEntreno(true); return; }
    caja.dataset.at = pedido.at;
    caja.hidden = entrenoVisto === pedido.at;
    document.getElementById("entreno-aviso-texto").textContent = "Tu profe abrió «" + e.label + "» para la clase.";
    const b = document.getElementById("entreno-aviso-abrir");
    b.textContent = "Volver a «" + e.label + "»";
    b.onclick = null;
    b.dataset.at = pedido.at;
    if (entrenoAbiertoAt !== pedido.at) {
        entrenoAbiertoAt = pedido.at;
        entrenoVisto = null;
        caja.hidden = false;
        abrirVentanaDeEntreno(e, pedido.at);
        anunciarALaClase("entreno", pedido.at, "Tu profe abrió " + e.label + " para la clase, en una ventana encima. Para volver a la clase, el botón «Volver a la clase».");
    }
    entrenoPedidoVisto = { e, at: pedido.at, pedido: EntrenoHechos.esId(pedido.pedido) ? pedido.pedido : null };
    if (!entrenoHechosMios || entrenoHechosMios.at !== pedido.at) retomarHechosDelEntreno(pedido.at);
}
let entrenoPedidoVisto = null; // alumno: el último pedido válido, para el botón «Volver a…»

/* ---------- Cuántos acierta cada uno («Que lo practiquen solos») ----------
   La página abierta en la ventana (hoy, entreno/tipos.html) le avisa a la
   clase cada ejercicio que termina, con un postMessage al marco: {fuente:
   "entreno-en-clase", id, estrellas}. El alumno lo anota (lo PRIMERO que sacó
   en cada ejercicio: «Otra vez» no lo mejora, como en el calentamiento) y lo
   anuncia en su presencia como `entreno_hechos` {at, hechos, bien, perfectos},
   con el `at` del pedido del profe. El profe arma la tabla de lo que anuncian.
   Bien es con una estrella o más (lo resolvió); perfecto, con tres (sin error
   ni pista). Ver «Habilidades: que lo practiquen solos» en
   docs/decisiones/clase-en-vivo.md. */
const CLAVE_HECHOS_ENTRENO = "sesion_entreno_hechos_v1";
let entrenoHechosMios = null;        // alumno: {at, items: {id: estrellas}} del pedido abierto
let entrenoHechosPresencia = null;   // alumno: lo que anuncia, {at, hechos, bien, perfectos}
let entrenoHechosPendiente = null;
const entrenoAciertos = new Map();   // profe: id → {nombre, hechos, bien, perfectos, conectado}
let entrenoPuntos = new Map();       // profe: id → puntos de Habilidades en esta clase (puntos_de_habilidades)
let entrenoPuntosFirma = null, entrenoPuntosEspera = null;
let entrenoAciertosDe = null;        // profe: el `at` del pedido de esa tabla
let entrenoAciertosSlug = null;

const EntrenoHechos = {
    // El resumen de lo hecho: {id: estrellas} → {hechos, bien, perfectos}.
    cuenta(items) {
        const v = Object.values(items || {});
        return { hechos: v.length, bien: v.filter((n) => n >= 1).length, perfectos: v.filter((n) => n >= 3).length };
    },
    // El id de un pedido guardado en la base (entreno_pedidos): un uuid.
    esId(x) {
        return typeof x === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
    },
    // Un aviso del marco que vale: un id corto y unas estrellas de 0 a 3.
    valido(d) {
        return !!d && d.fuente === "entreno-en-clase" && typeof d.id === "string" && d.id.length > 0 && d.id.length <= 120
            && Number.isInteger(d.estrellas) && d.estrellas >= 0 && d.estrellas <= 3;
    },
};

function retomarHechosDelEntreno(at) {
    let guardado = null;
    try { guardado = JSON.parse(sessionStorage.getItem(CLAVE_HECHOS_ENTRENO) || "null"); } catch (e) { guardado = null; }
    entrenoHechosMios = guardado && guardado.at === at && guardado.items && typeof guardado.items === "object"
        ? { at, items: guardado.items } : { at, items: {} };
    if (Object.keys(entrenoHechosMios.items).length) anunciarHechosDelEntreno();
}

function anunciarHechosDelEntreno() {
    if (entrenoHechosPendiente) return;
    // Un rato al azar: que no anuncie toda la clase en el mismo instante.
    entrenoHechosPendiente = setTimeout(() => {
        entrenoHechosPendiente = null;
        const nuevo = entrenoHechosMios ? Object.assign({ at: entrenoHechosMios.at }, EntrenoHechos.cuenta(entrenoHechosMios.items)) : null;
        if (JSON.stringify(nuevo) === JSON.stringify(entrenoHechosPresencia)) return;
        entrenoHechosPresencia = nuevo;
        if (!vistaPrevia) anunciarPresencia();
    }, 300 + Math.random() * 2700);
}

window.addEventListener("message", (ev) => {
    if (typeof isTeacher === "undefined" || isTeacher || ev.origin !== location.origin) return;
    const marco = document.getElementById("entreno-ventana-marco");
    if (!marco || ev.source !== marco.contentWindow || !entrenoEnLaVentana || !EntrenoHechos.valido(ev.data)) return;
    if (!entrenoHechosMios || entrenoHechosMios.at !== entrenoEnLaVentana) retomarHechosDelEntreno(entrenoEnLaVentana);
    if (ev.data.id in entrenoHechosMios.items) return;
    entrenoHechosMios.items[ev.data.id] = ev.data.estrellas;
    try { sessionStorage.setItem(CLAVE_HECHOS_ENTRENO, JSON.stringify(entrenoHechosMios)); } catch (e) { /* sin almacenamiento, vale lo de esta pestaña */ }
    anunciarHechosDelEntreno();
    if (entrenoPedidoVisto && entrenoPedidoVisto.at === entrenoEnLaVentana && entrenoPedidoVisto.pedido) {
        guardarHechoDelEntreno(entrenoPedidoVisto.pedido, ev.data.id, ev.data.estrellas);
    }
});

/* Cada ejercicio terminado queda en la base (habilidad_resultados), de a uno:
   la base pone quién, de qué clase y su dificultad, y saca los puntos. El
   mismo ejercicio otra vez en la clase (23505) no es un error: ya estaba. Sin
   conexión, la ventana sigue igual. */
let entrenoGuardando = Promise.resolve();
function guardarHechoDelEntreno(pedido, ejercicio, estrellas) {
    if (isTeacher || esObservador || vistaPrevia) return;
    entrenoGuardando = entrenoGuardando.then(async () => {
        const { error } = await sb.from("habilidad_resultados").insert({ pedido_id: pedido, ejercicio, estrellas });
        if (error && error.code !== "23505") console.error(error);
    }).catch((e) => console.error(e));
}

/* Profe: la tabla, debajo de lo que pidió abrir. Se queda después de «Cerrar
   la ventana a todos» (para ver cómo les fue) y se limpia con el pedido
   siguiente. Quien se desconecta sigue en la tabla, con lo que llevaba. */
function pintarAciertosDelEntreno() {
    const caja = document.getElementById("entreno-aciertos");
    if (!caja || typeof isTeacher === "undefined" || !isTeacher) return;
    if (entrenoEnCurso && entrenoEnCurso.at !== entrenoAciertosDe) {
        entrenoAciertos.clear();
        entrenoAciertosDe = entrenoEnCurso.at;
        entrenoAciertosSlug = entrenoEnCurso.slug;
    }
    const abierto = !!entrenoEnCurso && entrenoEnCurso.at === entrenoAciertosDe;
    for (const v of entrenoAciertos.values()) v.conectado = false;
    for (const [id, s] of onlineStudents.entries()) {
        const h = s.entreno_hechos && s.entreno_hechos.at === entrenoAciertosDe ? s.entreno_hechos : null;
        const antes = entrenoAciertos.get(id);
        if (!h && !antes && !abierto) continue;
        entrenoAciertos.set(id, Object.assign({ hechos: 0, bien: 0, perfectos: 0 }, antes || {},
            h ? { hechos: +h.hechos || 0, bien: +h.bien || 0, perfectos: +h.perfectos || 0 } : {},
            { nombre: s.full_name || s.email || "Alumno", conectado: true }));
    }
    const filas = [...entrenoAciertos.values()];
    pedirPuntosDelEntreno();
    // Solo los que avisan lo que hace cada uno (Habilidades) tienen tabla.
    const conTabla = entrenoAciertosSlug === "tipos" || filas.some((v) => v.hechos);
    caja.hidden = !conTabla || (!abierto && !filas.some((v) => v.hechos));
    if (caja.hidden) return;
    const e = EntrenosClase.enlaceDe(herramientasDelSitio(), entrenoAciertosSlug);
    document.getElementById("entreno-aciertos-titulo").textContent = (abierto ? "Cómo van en «" : "Así les fue en «") + (e ? e.label : "el entrenamiento") + "»"
        + (filas.length ? "" : ": todavía no hay alumnos conectados.");
    const ul = document.getElementById("entreno-aciertos-lista");
    ul.replaceChildren();
    for (const [id, v] of [...entrenoAciertos.entries()].sort((a, b) => b[1].bien - a[1].bien || String(a[1].nombre).localeCompare(String(b[1].nombre)))) {
        const li = document.createElement("li");
        li.className = "flex flex-wrap items-center gap-2 py-1 border-b border-brand-100 dark:border-brand-700 last:border-0";
        const nombre = document.createElement("span");
        nombre.className = "font-semibold flex-1 min-w-0";
        // El nombre lo escribió una persona: textContent.
        nombre.textContent = v.nombre + (v.conectado ? "" : " (se desconectó)");
        const cuenta = document.createElement("span");
        cuenta.textContent = !v.hechos ? "Todavía no termina ninguno"
            : v.bien + " de " + v.hechos + " bien" + (v.perfectos ? " · " + v.perfectos + " sin errores" : "");
        const pts = entrenoPuntos.get(id);
        if (pts) cuenta.textContent += " · " + pts + (pts === 1 ? " punto" : " puntos");
        li.append(nombre, cuenta);
        ul.appendChild(li);
    }
}

/* Los puntos los calcula la base (puntos_de_habilidades: los de Habilidades
   de toda esta clase, por alumno). Se piden cuando cambia lo que anuncian,
   con un respiro: no una vez por cada eco de la presencia. */
function pedirPuntosDelEntreno() {
    if (typeof currentOpenSessionId === "undefined" || !currentOpenSessionId || entrenoAciertosSlug !== "tipos") return;
    const firma = currentOpenSessionId + "|" + [...entrenoAciertos.values()].reduce((s, v) => s + v.hechos, 0);
    if (firma === entrenoPuntosFirma || entrenoPuntosEspera) return;
    entrenoPuntosEspera = setTimeout(async () => {
        entrenoPuntosEspera = null;
        const { data, error } = await sb.rpc("puntos_de_habilidades", { p_clase: currentOpenSessionId });
        if (error) { console.error(error); return; }
        entrenoPuntosFirma = firma;
        entrenoPuntos = new Map((data || []).map((r) => [r.student_id, Number(r.puntos) || 0]));
        pintarAciertosDelEntreno();
    }, 1500);
}

if (document.getElementById("entreno-aviso-cerrar")) {
    document.getElementById("entreno-aviso-cerrar").addEventListener("click", () => {
        const caja = document.getElementById("entreno-aviso");
        entrenoVisto = caja.dataset.at || null;
        caja.hidden = true;
    });
    document.getElementById("entreno-aviso-abrir").addEventListener("click", () => {
        if (entrenoPedidoVisto) abrirVentanaDeEntreno(entrenoPedidoVisto.e, entrenoPedidoVisto.at);
    });
    document.getElementById("entreno-ventana-cerrar").addEventListener("click", () => cerrarVentanaDeEntreno(false));
    // Escape vuelve a la clase, como en las demás ventanas (si el foco no está dentro del marco).
    document.getElementById("entreno-ventana").addEventListener("keydown", (ev) => {
        if (ev.key === "Escape") { ev.preventDefault(); cerrarVentanaDeEntreno(false); }
    });
}
if (document.getElementById("entreno-pedido-quitar")) {
    document.getElementById("entreno-pedido-quitar").addEventListener("click", dejarDePedirloAbrir);
}

/*! rev bfb5bbb0d2d82f9f */
