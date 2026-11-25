#!/usr/bin/env node
/* Genera el banco de preguntas de los exámenes de rango.

   Cada rango (de Caballo a Dragón) tiene su examen, que la BASE arma sola
   cuando el alumno junta los puntos (interno.revisar_examen_rango). La base
   no puede leer entreno/data/temas.json ni mover piezas, así que las
   preguntas se preparan acá, una vez, con LA MISMA función que usa Exámenes
   para la táctica de Entrenamiento (ExamenBanco: deTactica, vía armar()), y
   se guardan en interno.rango_examen_banco. Ninguna posición se inventa:
   son los ejercicios de Lichess ya verificados del banco de Entrenamiento.

   Cada rango toma ejercicios de una franja de rating (FRANJAS), repartidos
   entre los temas (de a uno por tema, en vueltas) para que un examen no sea
   «diez clavadas». La elección es determinista (sin azar): correrlo dos
   veces da el mismo SQL.

     node herramientas/rangos-examen-banco.js > herramientas/rangos/banco.sql

   Ver «Los rangos se ganan con un examen» en docs/decisiones/puntos-y-premios.md. */

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const RAIZ = path.join(__dirname, "..");

// La franja de rating de cada rango y cuántas preguntas guarda el banco.
const FRANJAS = {
    caballo: [900, 1199],
    alfil: [1200, 1499],
    torre: [1500, 1799],
    dama_rey: [1800, 2099],
    dragon: [2100, 2700],
};
// 40 por rango alcanzan para cuatro exámenes distintos de 10; más hace pesado el SQL.
const POR_RANGO = 40;

/* La pregunta, compacta: lo que la base necesita para rearmarla tal cual
   (interno.pregunta_de_rango, que arma el enunciado y la explicación con la
   misma plantilla de ExamenBanco.deTactica). a = área, p = peso, m = mate,
   f = fen, s = la solución en español, r = rating, j = [[desde, hasta], …].
   rearmar() es esa plantilla, para que verificar-rangos-examen.js compruebe
   que lo compacto vuelve a dar la pregunta exacta. */
function compacta(item, ej) {
    const m = /el mate/.test(item.visible.enunciado) ? 1 : 0;
    const s = item.visible.explica.replace(/^.*La solución: /, "").replace(/ — Ejercicio de Lichess de dificultad \d+\.$/, "");
    return { a: item.area, p: item.peso, m, f: item.visible.fen, s, r: ej.rating, j: item.clave.jugadas.map((x) => [x.from, x.to]) };
}
function rearmar(c) {
    const color = c.f.split(" ")[1] === "w" ? "blancas" : "negras";
    return {
        tipo: "jugada", banco: "tactica", area: c.a, peso: c.p,
        visible: {
            enunciado: `Juegan las ${color}: ${c.m ? "encuentra el mate" : "encuentra la mejor jugada"}.`,
            fen: c.f,
            explica: `${c.a}. La solución: ${c.s} — Ejercicio de Lichess de dificultad ${c.r}.`,
        },
        clave: { jugadas: c.j.map(([from, to]) => ({ from, to })) },
    };
}

function cargarExamenBanco() {
    const Chess = require(path.join(RAIZ, "node_modules/chess.js")).Chess;
    const ctx = { console, Math, JSON, Promise, Set, Map, Object, Array, String, Number };
    ctx.window = ctx;
    ctx.Chess = Chess;
    ctx.document = { createElement: () => ({}), head: { appendChild() {} } };
    vm.createContext(ctx);
    try { vm.runInContext(fs.readFileSync(path.join(RAIZ, "js/comandos-tablero.js"), "utf8"), ctx); } catch (e) { /* sin traducción al español: la explicación sale en SAN */ }
    vm.runInContext(fs.readFileSync(path.join(RAIZ, "js/examen-banco.js"), "utf8"), ctx);
    return ctx;
}

function principal() {
    const ctx = cargarExamenBanco();
    const EB = ctx.ExamenBanco;
    const datos = JSON.parse(fs.readFileSync(path.join(RAIZ, "entreno/data/temas.json"), "utf8"));
    EB.cargarTactica(datos);
    // Sin «Mezcla equilibrada»: el informe del examen dice cómo le fue tema por
    // tema, y «mezcla» no dice nada.
    const temas = EB.temasDeTactica().filter((t) => t.valor !== "mix");   // [{valor, texto, grupo}]
    if (!temas.length) throw new Error("ExamenBanco no devolvió temas de táctica");

    const filas = [];
    for (const [rango, [min, max]] of Object.entries(FRANJAS)) {
        const vistos = new Set();
        // Por tema, los ejercicios en la franja, con la pregunta ya armada por ExamenBanco.
        const porTema = temas.map((t) => {
            const lista = [];
            ((datos.themes || {})[t.valor] || []).slice().sort().forEach((id) => {
                const p = datos.puzzles[id];
                if (!p || typeof p.rating !== "number" || p.rating < min || p.rating > max) return;
                lista.push(id);
            });
            return { tema: t.valor, ids: lista };
        }).filter((x) => x.ids.length);

        // De a uno por tema, en vueltas, hasta llenar: un examen no es diez de lo mismo.
        const elegidos = [];
        for (let vuelta = 0; elegidos.length < POR_RANGO; vuelta++) {
            let alguno = false;
            for (const t of porTema) {
                const id = t.ids[vuelta];
                if (id === undefined) continue;
                alguno = true;
                if (vistos.has(id)) continue;
                vistos.add(id);
                elegidos.push({ id, tema: t.tema });
                if (elegidos.length >= POR_RANGO) break;
            }
            if (!alguno) break;
        }

        // Cada uno pasado a pregunta por la misma función de Exámenes.
        for (const e of elegidos) {
            const item = EB.preguntaDeTactica(e.id, e.tema);
            if (!item) continue;
            filas.push({ rango, item_id: e.id, item, ej: datos.puzzles[e.id] });
        }
        if (filas.filter((f) => f.rango === rango).length < 40) throw new Error(`El rango ${rango} se quedó con muy pocas preguntas`);
    }
    return filas;
}

/* Los mates básicos del examen de Caballo (decisión del dueño, 18/11/2026):
   dama y rey contra rey, y dos torres contra rey, en menos de 2 minutos cada
   uno. Las posiciones son las de «Con lo justo» (entreno/data/tipos.json,
   niveles 1 y 2), ya verificadas por herramientas/tipos-generar.js. La base
   elige una de cada final al armar el examen.
   Los del examen de Alfil (24/11/2026): mate de torre (nivel 3, 3 minutos),
   mate de dos alfiles (nivel 4, 4 minutos) y, de «Rey y peón», el nivel 4
   («Llévalo a coronar»: blancas al mover y ganado según la tabla entera de
   herramientas/lib/kpk.js), 3 minutos. El reloj de cada uno lo pone la base
   (interno.pregunta_de_rango).
   El de Torre (24/11/2026): mate de alfil y caballo (nivel 5, 6 minutos).
   El de Dama o Rey (24/11/2026): la posición de Lucena («krp», 5 minutos),
   de herramientas/rangos/lucena.json, confirmadas con la tabla de finales de
   Lichess (herramientas/rangos-lucena.js); examen-mate le pregunta a la misma
   tabla en cada jugada.
   El de Dragón (24/11/2026): dama contra peón en séptima («qp») y la defensa
   de Philidor («phil», con negras), 5 minutos cada uno, de
   herramientas/rangos/dragon.json (herramientas/rangos-dragon.js, con la
   misma tabla). */
const MATES = {
    caballo: [{ nivel: 1, fin: "rr" }, { nivel: 2, fin: "q" }],
    alfil: [{ nivel: 3, fin: "r" }, { nivel: 4, fin: "bb" }, { nivel: 4, fin: "kp", juego: "peones" }],
    torre: [{ nivel: 5, fin: "bn" }],
    dama_rey: [{ fin: "krp", archivo: "herramientas/rangos/lucena.json" }],
    // La tabla confirmó cientos (246 y 118): al banco van 20 de cada uno, repartidas en la lista.
    dragon: [{ fin: "qp", archivo: "herramientas/rangos/dragon.json", lista: "qp", max: 20 },
             { fin: "phil", archivo: "herramientas/rangos/dragon.json", lista: "phil", max: 20 }],
};
function mates() {
    const datos = JSON.parse(fs.readFileSync(path.join(RAIZ, "entreno/data/tipos.json"), "utf8"));
    const filas = [];
    for (const [rango, lista] of Object.entries(MATES)) {
        for (const m of lista) {
            const pos = m.archivo ? JSON.parse(fs.readFileSync(path.join(RAIZ, m.archivo), "utf8"))[m.lista || "posiciones"]
                : m.juego
                ? (datos[m.juego] || []).filter((t) => t.nivel === m.nivel)
                : (datos["con-lo-justo"] || []).filter((t) => t.nivel === m.nivel && t.piezas === m.fin);
            const elegidas = m.max && pos.length > m.max ? Array.from({ length: m.max }, (_, i) => pos[Math.floor(i * pos.length / m.max)]) : pos;
            if (pos.length < 5) throw new Error(`«${m.archivo || m.juego || "con-lo-justo"}» nivel ${m.nivel} trae muy pocas posiciones`);
            elegidas.forEach((t) => filas.push({ rango, item_id: "mate-" + t.id, compacta: { t: "mate", fin: m.fin, f: t.fen } }));
        }
    }
    return filas;
}

/* «La única jugada» de Rey y peón (nivel 3), en el examen de Torre: una
   pregunta de jugada como las tácticas, pero no de Lichess, así que va con su
   propia forma compacta: {"t":"kp1","f":fen,"j":[[desde, hasta]],"s":"la jugada en español"}.
   La base sortea dos (interno.revisar_examen_rango). Que sea la ÚNICA que gana
   lo comprueba verificar-rangos-examen.js contra la tabla entera de kpk.js. */
const UNICAS = { torre: { juego: "peones", nivel: 3 } };

/* Las de Dama o Rey (24/11/2026), dos de cada una:
   - «Aguanta» (niveles 3 y 4): el rival amenaza algo serio y una sola jugada lo
     frena. {"t":"agu","f":fen,"j":[[desde, hasta]],"s":defensa,"a":amenaza}.
     Solo entran las que Stockfish dejó con la defensa SOLA: la segunda mejor
     pierde 2 peones o más, o recibe mate (lo vuelve a exigir el verificador).
   - «El Detective» (nivel 2): ¿qué jugada se acaba de hacer? Cuatro opciones
     y una sola posible (retro() de js/tipos-reglas.js lo demostró al generar
     el banco de Tipos). {"t":"det","f":fen,"o":[opciones],"c":"índice","x":explicación}.
     Las opciones se barajan con una semilla del id: el mismo orden siempre. */
const DEFENSA_SOLA = 200;
function defensaSola(x) {
    return !!x.segunda && (x.segunda.mateEn != null || (x.eval - x.segunda.eval) >= DEFENSA_SOLA) && x.eval >= -150;
}
function semilla(texto) { let h = 2166136261; for (const ch of texto) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0) / 4294967296); }
function otrasDeDama() {
    const { Chess } = require(path.join(RAIZ, "node_modules/chess.js"));
    const R = require(path.join(RAIZ, "js/tipos-reglas.js"));
    const datos = JSON.parse(fs.readFileSync(path.join(RAIZ, "entreno/data/tipos.json"), "utf8"));
    const filas = [];
    for (const x of (datos.aguanta || []).filter((y) => y.nivel >= 3 && defensaSola(y))) {
        const mv = new Chess(x.fen).move(x.defensa);
        if (!mv) throw new Error(`${x.id}: ${x.defensa} no es legal`);
        filas.push({ rango: "dama_rey", item_id: "agu-" + x.id, compacta: { t: "agu", f: x.fen, j: [[mv.from, mv.to]], s: x.defensaEs, a: x.amenazaEs } });
    }
    for (const x of (datos.detective || []).filter((y) => y.nivel === 2)) {
        const rnd = semilla(x.id);
        const ops = x.opciones.map((o) => ({ o, k: rnd() })).sort((p, q) => p.k - q.k).map((p) => p.o);
        const c = ops.findIndex((o) => !o.motivo);
        const turno = x.fen.split(" ")[1];
        // Las imposibles, agrupadas por motivo: «A y B: por qué no».
        const porMotivo = new Map();
        ops.filter((o) => o.motivo).forEach((o) => porMotivo.set(o.motivo, (porMotivo.get(o.motivo) || []).concat(R.etiquetaRetro(o))));
        const malas = [...porMotivo].map(([motivo, et]) => (et.length > 1 ? et.slice(0, -1).join(", ") + " y " + et[et.length - 1] : et[0]) + ": " + R.explicacionRetro(motivo, turno).replace(/^Imposible: /, "")).join(" ");
        filas.push({ rango: "dama_rey", item_id: "det-" + x.id, compacta: { t: "det", f: x.fen, o: ops.map((o) => R.etiquetaRetro(o)), c: String(c),
            x: "La última jugada fue " + R.etiquetaRetro(ops[c]) + ". Las otras eran imposibles. " + malas } });
    }
    return filas;
}
function unicas() {
    const { Chess } = require(path.join(RAIZ, "node_modules/chess.js"));
    const R = require(path.join(RAIZ, "js/tipos-reglas.js"));
    const datos = JSON.parse(fs.readFileSync(path.join(RAIZ, "entreno/data/tipos.json"), "utf8"));
    const filas = [];
    for (const [rango, u] of Object.entries(UNICAS)) {
        const pos = (datos[u.juego] || []).filter((x) => x.nivel === u.nivel);
        if (pos.length < 10) throw new Error(`«${u.juego}» nivel ${u.nivel} trae muy pocas posiciones`);
        for (const x of pos) {
            const mv = new Chess(x.fen).move(x.jugada);
            if (!mv) throw new Error(`${x.id}: ${x.jugada} no es legal`);
            filas.push({ rango, item_id: "unica-" + x.id, compacta: { t: "kp1", f: x.fen, j: [[mv.from, mv.to]], s: R.sanEs(mv.san) } });
        }
    }
    return filas;
}

if (require.main === module) {
    const filas = principal();
    const esc = (s) => String(s).replace(/'/g, "''");
    const lineas = filas.map((f) => `  ('${f.rango}', '${esc(f.item_id)}', '${esc(JSON.stringify(compacta(f.item, f.ej)))}'::jsonb)`)
        .concat(mates().concat(unicas(), otrasDeDama()).map((f) => `  ('${f.rango}', '${esc(f.item_id)}', '${esc(JSON.stringify(f.compacta))}'::jsonb)`));
    process.stdout.write(
        "-- Generado por herramientas/rangos-examen-banco.js: no se edita a mano.\n" +
        "delete from interno.rango_examen_banco;\n" +
        "insert into interno.rango_examen_banco (rango, item_id, item) values\n" + lineas.join(",\n") + ";\n");
} else {
    module.exports = { principal, compacta, rearmar, mates, MATES, unicas, UNICAS, otrasDeDama, defensaSola, DEFENSA_SOLA, FRANJAS, POR_RANGO };
}

/*! rev bfb5bbb0d2d82f9f */
