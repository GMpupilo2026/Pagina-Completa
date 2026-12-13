/* La pantalla de la entrada y la cuenta regresiva de la ronda (sección 5 de pareo-dgt.html).

   Lo pidió el dueño el 10/12/2026 (séptima tanda de la transmisión del
   Metropolitano):
   - «Pantalla de la entrada»: otra ventana, como la sala, para el televisor
     de la entrada. Muestra de cada categoría el pareo de la ronda que viene o
     se juega (mesa, blancas, negras y, cuando llega de chess-results, el
     resultado) y los resultados de la ronda anterior. Desde la novena tanda
     (13/12/2026), en las mesas que se transmiten, también lo que le queda a
     cada uno en el reloj DGT, con el retraso de la transmisión (es para el
     público): columna «Reloj», solo si alguna mesa de la pantalla lo tiene. Pasa sola de una
     categoría a otra cada ROTAR_S segundos y, si no cabe, por partes de
     POR_PAGINA mesas. Los pareos y los resultados son los oficiales de
     chess-results (los que ya lee la página), no los de los tableros: no hay
     jugadas, así que no lleva retraso.
   - «Cuenta regresiva»: con la hora de la ronda de chess-results
     (PareoDGT.inicioRonda, en hora de Costa Rica), «La ronda 3 empieza en
     4:32». Sale en la sala, en esta pantalla y junto a «¿Está todo listo?».
     Solo en las CUENTA_H horas antes; al llegar la hora, «está empezando»
     durante un minuto, y después nada.

   Ver «La séptima tanda» en docs/decisiones/juegos-y-torneos.md. */
(function (raiz) {
    "use strict";

    const ROTAR_S = (typeof window !== "undefined" && window.PAREO_DGT_ENTRADA_ROTAR_S) || 15, POR_PAGINA = 16, CUENTA_H = 6;

    // «4:32», «1:04:32».
    function reloj(seg) {
        const s = Math.max(0, Math.ceil(seg)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
        return (h ? h + ":" + String(m).padStart(2, "0") : String(m)) + ":" + String(x).padStart(2, "0");
    }

    // La cuenta de una ronda: «La ronda 3 empieza en 4:32» o "".
    function cuenta(ronda, inicioMs, ahora) {
        if (!inicioMs || !ronda) return "";
        const falta = (inicioMs - ahora) / 1000;
        if (falta > CUENTA_H * 3600) return "";
        if (falta > 0) return "La ronda " + ronda + " empieza en " + reloj(falta);
        if (falta > -60) return "La ronda " + ronda + " está empezando";
        return "";
    }

    const RES = { "1-0": "1 – 0", "0-1": "0 – 1", "1/2-1/2": "½ – ½" };
    function nombre(j) { return j ? (j.nombre || "") + (j.elo ? " (" + j.elo + ")" : "") : ""; }

    // Lo que le queda a cada uno ahora: lo de su última jugada, menos lo que lleva pensando el que está en turno
    // (desde: cuándo empezó a pensar, en la hora del público). v: { reloj: { w, b } en segundos, turno, corre, resultado, desde }.
    function relojesAhora(v, ahora) {
        if (!v || !v.reloj) return null;
        const r = { w: v.reloj.w, b: v.reloj.b };
        if (v.corre && (v.resultado || "*") === "*" && r[v.turno] != null && v.desde) r[v.turno] = Math.max(0, r[v.turno] - Math.max(0, Math.floor((ahora - v.desde) / 1000)));
        return r;
    }

    // «1:02:15 – 58:40», con ▸ en el que está en turno.
    function textoReloj(v, ahora) {
        if (!v || !v.reloj || v.resultado !== "*" || (v.reloj.w == null && v.reloj.b == null)) return "";
        const r = relojesAhora(v, ahora || Date.now());
        const uno = (c) => (v.corre && v.turno === c ? "▸ " : "") + (r[c] == null ? "—" : reloj(r[c]));
        return uno("w") + " – " + uno("b");
    }

    // Las filas de una ronda: cada mesa con sus jugadores y su resultado oficial (o lo que dice chess-results si no juega).
    // vivo (opcional): mesa → { reloj: { w, b } en segundos, turno, corre, resultado }, de los tableros.
    function filas(pareo, resultadoCR, vivo) {
        return ((pareo && pareo.mesas) || []).map((m) => {
            const r = resultadoCR(m.resultado);
            return {
                mesa: m.mesa, blancas: nombre(m.blancas),
                negras: m.negras ? nombre(m.negras) : (m.sinRival || "sin rival"),
                resultado: r ? RES[r] : (m.negras ? "" : String(m.resultado || "").trim()),
                reloj: !r && m.negras && vivo ? textoReloj(vivo.get ? vivo.get(m.mesa) : vivo[m.mesa]) : "",
            };
        });
    }

    // Las páginas que pasan por la pantalla. cats: [{ nombre, actual: { ronda, pareo }, anterior: { ronda, pareo } | null }].
    function paginas(cats, resultadoCR, porPagina) {
        const n = porPagina || POR_PAGINA, out = [];
        const partir = (titulo, tipo, fs, extra) => {
            const partes = Math.max(1, Math.ceil(fs.length / n));
            for (let i = 0; i < partes; i++) out.push(Object.assign({ titulo, tipo, parte: i + 1, partes, filas: fs.slice(i * n, (i + 1) * n) }, extra));
        };
        for (const c of cats || []) {
            if (c.actual && c.actual.pareo) {
                const fs = filas(c.actual.pareo, resultadoCR, c.actual.vivo);
                const todas = fs.length && fs.every((f) => f.resultado);
                partir(c.nombre + " · Ronda " + c.actual.ronda + (todas ? ": resultados" : ": pareo"), todas ? "resultados" : "pareo", fs, { tnr: c.tnr, ronda: c.actual.ronda, inicio: c.actual.inicio || null });
                for (const p of out) if (p.tnr === c.tnr && p.ronda === c.actual.ronda) p.conReloj = p.filas.some((x) => x.reloj);
            }
            if (c.anterior && c.anterior.pareo) partir(c.nombre + " · Ronda " + c.anterior.ronda + ": resultados", "resultados", filas(c.anterior.pareo, resultadoCR).filter((f) => f.resultado), { tnr: c.tnr, ronda: c.anterior.ronda });
        }
        return out;
    }

    const api = { ROTAR_S, POR_PAGINA, CUENTA_H, reloj, cuenta, relojesAhora, textoReloj, filas, paginas };
    if (typeof module === "object" && module.exports) { module.exports = api; return; }

    const $ = (id) => document.getElementById(id);
    const API = () => window.PareoDGTPagina;

    // Las mesas que se transmiten, con el retraso: tnr|ronda → Map(mesa → lo del tablero).
    function enVivo() {
        const D = window.PareoDGTDirecto, out = new Map();
        for (const v of D && D.publicoEnVivo ? D.publicoEnVivo().mesas : []) {
            const k = v.tnr + "|" + v.ronda;
            if (!out.has(k)) out.set(k, new Map());
            out.get(k).set(v.mesa, v);
        }
        return out;
    }

    function categorias() {
        const P = API();
        if (!P) return [];
        const vivo = enVivo();
        return P.torneos().map((c) => {
            const r = P.ronda(c.tnr);
            const ant = r && r.ronda > 1 ? P.ronda(c.tnr, r.ronda - 1) : null;
            return { tnr: c.tnr, nombre: c.nombre,
                actual: r ? { ronda: r.ronda, pareo: r.pareo, inicio: PareoDGT.inicioRonda(r.pareo.fecha, r.pareo.hora), vivo: vivo.get(c.tnr + "|" + r.ronda) || null } : null,
                anterior: ant ? { ronda: ant.ronda, pareo: ant.pareo } : null };
        });
    }

    // La cuenta de una categoría, o de la próxima ronda que empieza entre todas («Sub-12: la ronda 3 empieza en 4:32»).
    function cuentaDe(tnr, ahora) {
        const t = ahora || Date.now();
        const xs = categorias().filter((c) => c.actual && (!tnr || c.tnr === tnr))
            .map((c) => ({ c, txt: cuenta(c.actual.ronda, c.actual.inicio, t) })).filter((x) => x.txt)
            .sort((a, b) => a.c.actual.inicio - b.c.actual.inicio);
        if (!xs.length) return "";
        if (tnr) return xs[0].txt;
        // Varias a la misma hora: una sola frase.
        const mismas = xs.filter((x) => x.c.actual.inicio === xs[0].c.actual.inicio);
        if (mismas.length > 1 && mismas.every((x) => x.c.actual.ronda === xs[0].c.actual.ronda)) return xs[0].txt;
        return xs[0].c.nombre + ": " + xs[0].txt.replace(/^La/, "la");
    }

    // ------------------------------------------------------------ la ventana

    const ESTILO = "body{margin:0;background:#0b1a2b;color:#fff;font-family:system-ui,sans-serif}" +
        "header{display:flex;justify-content:space-between;align-items:baseline;gap:1em;padding:.6em 1.2em;background:#102a43;font-size:1.6em;font-weight:700}" +
        "#e-cuenta{color:#facc15}#e-hora{font-variant-numeric:tabular-nums}" +
        "h1{margin:.5em 1em .2em;font-size:2.4em}#e-parte{margin:0 1.6em;color:#cbd5e1;font-size:1.2em}" +
        "table{width:calc(100% - 2.4em);margin:.6em 1.2em;border-collapse:collapse;font-size:1.7em}" +
        "th{text-align:left;color:#cbd5e1;font-weight:600;padding:.2em .5em;border-bottom:2px solid #334e68}" +
        "td{padding:.25em .5em;border-bottom:1px solid #243b53}td.m,th.m{width:4.5em;text-align:center}td.r{width:5.5em;text-align:center;font-weight:700;color:#facc15}td.c,th.c{width:9em;text-align:center;font-variant-numeric:tabular-nums;white-space:nowrap}" +
        "tr:nth-child(even) td{background:#102a43}#e-vacio{margin:2em;font-size:1.8em}";

    let ventana = null, pagina = 0, cambio = 0, firma = "";

    function abrir() {
        if (ventana && !ventana.closed) { ventana.focus(); return; }
        const w = window.open("", "pareo-dgt-entrada", "width=1280,height=800");
        if (!w) { $("directo-sala-texto").textContent = "El navegador no dejó abrir la ventana: permite las ventanas emergentes de esta página y vuelve a tocar «Pantalla de la entrada»."; return; }
        ventana = w;
        const d = w.document;
        d.title = "Pareos y resultados · Pareo para DGT";
        d.documentElement.lang = "es";
        const st = d.createElement("style");
        st.textContent = ESTILO;
        d.head.append(st);
        d.body.innerHTML = "<header><span id='e-titulo'>Pareos y resultados</span><span id='e-cuenta'></span><span id='e-hora'></span></header><h1 id='e-h1'></h1><p id='e-parte'></p>" +
            "<table hidden><thead><tr><th class='m' scope='col'>Mesa</th><th scope='col'>Blancas</th><th scope='col'>Negras</th><th class='r' scope='col'>Resultado</th><th class='c' scope='col' id='e-th-reloj' hidden>Reloj</th></tr></thead><tbody id='e-filas'></tbody></table><p id='e-vacio' hidden>Todavía no hay pareos: léelos en el paso 1.</p>";
        pagina = 0; cambio = Date.now(); firma = "";
        $("directo-sala-texto").textContent = "La pantalla de la entrada está abierta: pasa sola por las categorías cada " + ROTAR_S + " segundos. Arrástrala al televisor y ponla en pantalla completa (F11).";
        pintar();
    }

    function pintar() {
        if (!ventana || ventana.closed) { ventana = null; return; }
        const d = ventana.document, ahora = Date.now();
        const ps = paginas(categorias(), PareoDGT.resultadoCR);
        if (ahora - cambio >= ROTAR_S * 1000) { pagina += 1; cambio = ahora; }
        if (pagina >= ps.length) pagina = 0;
        const p = ps[pagina];
        d.getElementById("e-hora").textContent = window.HoraCR ? HoraCR.hora(new Date()) : "";
        d.getElementById("e-cuenta").textContent = p && p.tipo === "pareo" ? cuentaDe(p.tnr, ahora) : cuentaDe("", ahora);
        d.querySelector("table").hidden = !p;
        d.getElementById("e-vacio").hidden = !!p;
        if (!p) { d.getElementById("e-h1").textContent = ""; d.getElementById("e-parte").textContent = ""; return; }
        const f = JSON.stringify(p);
        if (f === firma) return;
        firma = f;
        d.getElementById("e-th-reloj").hidden = !p.conReloj;
        d.getElementById("e-h1").textContent = p.titulo;
        d.getElementById("e-parte").textContent = (p.partes > 1 ? "Parte " + p.parte + " de " + p.partes + " · " : "") + "Pantalla " + (pagina + 1) + " de " + ps.length;
        const tb = d.getElementById("e-filas");
        tb.textContent = "";
        for (const x of p.filas) {
            const tr = d.createElement("tr");
            const celdas = [["m", x.mesa], ["", x.blancas], ["", x.negras], ["r", x.resultado || (p.tipo === "pareo" ? "" : "—")]];
            if (p.conReloj) celdas.push(["c", x.reloj]);
            for (const [cl, v] of celdas) {
                const td = d.createElement("td");
                if (cl) td.className = cl;
                td.textContent = String(v);
                tr.append(td);
            }
            tb.append(tr);
        }
    }

    function pintarCuenta() {
        const el = $("directo-cuenta");
        if (el) el.textContent = cuentaDe("", Date.now());
    }

    document.addEventListener("DOMContentLoaded", () => {
        if (!$("btn-directo-entrada")) return;
        $("btn-directo-entrada").addEventListener("click", abrir);
        setInterval(() => { pintar(); pintarCuenta(); }, 1000);
        pintarCuenta();
    });

    raiz.PareoDGTEntrada = Object.assign({}, api, { cuentaDe });
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
