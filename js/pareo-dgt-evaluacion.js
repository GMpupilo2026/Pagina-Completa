/* La evaluación del motor para la sala del público («Proyectar la sala» con
   «Con la evaluación del motor», en pareo-dgt.html).

   Stockfish corre en esta computadora (js/vendor/stockfish/, el 16 del resto
   del sitio), en un Worker, una posición a la vez: con 60 tableros no se
   pueden analizar todas juntas. La sala pide las posiciones que muestra
   (`pedir`) y se queda con la última lista: una posición que ya pasó no se
   analiza. Cada posición se analiza una sola vez (se guarda por FEN).

   Solo sale en la ventana del público y con el retraso de Lichess de 15
   minutos o más (lo decide js/pareo-dgt-directo.js): con la partida en vivo,
   alguien en la sala podría ver la evaluación y soplársela a un jugador. Ver
   «La quinta tanda» en docs/decisiones/juegos-y-torneos.md.

   window.PareoDGTEvaluacion = {
     pedir(fens),        las posiciones que se muestran ahora (la cola queda en esas)
     de(fen),            → { cp } | { mate } para las blancas, o null si todavía no está
     texto(v),           → «+1,3», «−0,4», «0,0», «Mate en 3 (blancas)»
     blancas(v),         → 0..100: cuánto de la barra es de las blancas
     alCambiar(fn),      fn() cuando llega una evaluación nueva
     estado(),           → "apagado" | "cargando" | "listo" | "no carga"
   } */
(function () {
    "use strict";
    const MOTOR = "js/vendor/stockfish/stockfish-nnue-16-single.js";
    // Profundidad: 14 da una idea buena en ~1 s por posición en una laptop.
    const PROFUNDIDAD = window.PAREO_DGT_EVAL_PROF || 14;
    const GUARDADAS = 2000;

    let motor = null, arranque = null, ocupado = false, falla = false;
    let cola = [];
    const hechas = new Map();
    const avisar = new Set();

    function arrancar() {
        if (motor) return Promise.resolve(motor);
        if (arranque) return arranque;
        arranque = new Promise((listo) => {
            let w;
            try { w = new Worker(MOTOR); } catch (_) { falla = true; arranque = null; listo(null); return; }
            const tope = setTimeout(() => { w.terminate(); falla = true; arranque = null; listo(null); }, 30000);
            w.onerror = () => { clearTimeout(tope); w.terminate(); motor = null; arranque = null; falla = true; ocupado = false; listo(null); };
            w.onmessage = (e) => {
                if (String(e.data).indexOf("uciok") === -1) return;
                clearTimeout(tope);
                motor = w;
                falla = false;
                listo(w);
            };
            w.postMessage("uci");
        });
        return arranque;
    }

    // Stockfish da el puntaje desde quien mueve; aquí va siempre para las blancas.
    function puntaje(linea, fen) {
        const m = /\bscore (cp|mate) (-?\d+)/.exec(linea || "");
        if (!m) return null;
        const signo = String(fen).split(" ")[1] === "b" ? -1 : 1;
        const n = Number(m[2]) * signo;
        return m[1] === "mate" ? { mate: n } : { cp: n };
    }

    function analizar(fen) {
        return new Promise((listo) => {
            let ultima = "";
            const tope = setTimeout(() => { motor.onmessage = null; listo(null); }, 30000);
            motor.onmessage = (e) => {
                const l = String(e.data);
                if (/^info .*\bscore /.test(l) && !/\bupperbound|\blowerbound/.test(l)) ultima = l;
                else if (l.startsWith("bestmove")) { clearTimeout(tope); motor.onmessage = null; listo(puntaje(ultima, fen)); }
            };
            motor.postMessage("position fen " + fen);
            motor.postMessage("go depth " + PROFUNDIDAD);
        });
    }

    async function siguiente() {
        if (ocupado || !cola.length) return;
        ocupado = true;
        const w = await arrancar();
        if (!w) { ocupado = false; return; }
        while (cola.length) {
            const fen = cola.shift();
            if (hechas.has(fen)) continue;
            const v = await analizar(fen);
            if (!motor) break;
            if (v) {
                if (hechas.size >= GUARDADAS) hechas.delete(hechas.keys().next().value);
                hechas.set(fen, v);
                for (const fn of avisar) { try { fn(); } catch (_) { /* la sala se cerró */ } }
            }
        }
        ocupado = false;
    }

    function pedir(fens) {
        cola = [...new Set(fens)].filter((f) => f && !hechas.has(f));
        siguiente();
    }

    const decimal = (n) => (Math.abs(n) / 100).toFixed(1).replace(".", ",");
    function texto(v) {
        if (!v) return "";
        if (v.mate != null) return v.mate === 0 ? "Mate" : "Mate en " + Math.abs(v.mate) + " (" + (v.mate > 0 ? "blancas" : "negras") + ")";
        if (Math.abs(v.cp) < 5) return "0,0";
        return (v.cp > 0 ? "+" : "−") + decimal(v.cp);
    }
    // Como en las transmisiones: +1 ya se nota, +5 es casi toda la barra.
    function blancas(v) {
        if (!v) return 50;
        if (v.mate != null) return v.mate > 0 ? 100 : v.mate < 0 ? 0 : 50;
        return Math.round(50 + 50 * (2 / (1 + Math.exp(-0.004 * v.cp)) - 1));
    }

    window.PareoDGTEvaluacion = {
        pedir,
        de: (fen) => hechas.get(fen) || null,
        texto,
        blancas,
        alCambiar: (fn) => { avisar.add(fn); },
        estado: () => (falla ? "no carga" : motor ? "listo" : arranque ? "cargando" : "apagado"),
    };
})();

/*! rev bfb5bbb0d2d82f9f */
