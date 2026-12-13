/* «Bitácora de cortes», en pareo-dgt.html (sección 5). Décima tanda, 13/12/2026.

   Cada corte, con cuándo empezó, cuándo volvió y cuánto duró: internet
   (PareoDGTDirecto.sinRed), una cadena de tableros cortada (los avisos
   corte-…) y un tablero que no contesta (sin-respuesta-…), con las mesas que
   quedaron sin leer. Sirve en el momento (qué está cortado ahora y desde
   cuándo) y al final del torneo, para saber qué arreglar en el salón: qué se
   cortó más, cuánto tiempo en total y qué mesas lo sufrieron. Lo que dura
   menos de CORTO_S no es un corte: un tablero que tarda una lectura.

   Se guarda en esta computadora (localStorage «pareo-dgt-cortes», también
   al recargar: un corte que quedó abierto se cierra a la última vez que se
   vio). En el ensayo de la sala no se anota nada. Ver «La décima tanda» en
   docs/decisiones/juegos-y-torneos.md. */
(function (raiz) {
    "use strict";

    const TIPO = { internet: "Internet", cadena: "Cadena de tableros", tablero: "Tablero sin respuesta" };
    const ORDEN = ["internet", "cadena", "tablero"];
    const CORTO_S = 10;
    const MAX = 2000;

    // ¿Qué corte es este aviso? { tipo, dirs } o null.
    function deAviso(clave) {
        let m = /^corte-(?:todo-)?.*-([\d,]+)$/.exec(clave);
        if (m) return { tipo: "cadena", dirs: m[1].split(",").map(Number).filter(Boolean) };
        m = /^sin-respuesta-(\d+)$/.exec(clave);
        if (m) return { tipo: "tablero", dirs: [Number(m[1])] };
        return null;
    }

    const diaCR = (ms) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" });
    const duracion = (s) => {
        s = Math.max(0, Math.round(s));
        if (s < 60) return s + " s";
        const m = Math.floor(s / 60), h = Math.floor(m / 60);
        return h ? h + " h " + (m % 60) + " min" : m + " min" + (s % 60 ? " " + (s % 60) + " s" : "");
    };

    // Lo de un día (AAAA-MM-DD) o de todo (dia vacío): cuántos de cada tipo, cuánto en total, el más largo,
    // las mesas que más lo sufrieron y la lista. ahora: para los que siguen abiertos.
    function informe(entradas, dia, ahora, corto) {
        const minimo = corto == null ? CORTO_S : corto;
        const xs = entradas.filter((e) => !dia || diaCR(e.desde) === dia)
            .map((e) => Object.assign({}, e, { s: ((e.hasta || ahora) - e.desde) / 1000 }))
            .filter((e) => !e.hasta || e.s >= minimo)
            .sort((a, b) => a.desde - b.desde);
        const porTipo = ORDEN.map((t) => {
            const ys = xs.filter((e) => e.tipo === t);
            return { tipo: t, nombre: TIPO[t], veces: ys.length, segundos: ys.reduce((n, e) => n + e.s, 0), largo: ys.reduce((m, e) => (!m || e.s > m.s ? e : m), null) };
        }).filter((x) => x.veces);
        const porMesa = new Map();
        for (const e of xs) for (const m of e.mesas || []) {
            const k = m.categoria + ", mesa " + m.mesa;
            const v = porMesa.get(k) || { donde: k, veces: 0, segundos: 0 };
            v.veces += 1; v.segundos += e.s;
            porMesa.set(k, v);
        }
        const mesas = [...porMesa.values()].sort((a, b) => b.veces - a.veces || b.segundos - a.segundos);
        return { cortes: xs, porTipo, mesas, abiertos: xs.filter((e) => !e.hasta).length };
    }

    function texto(inf, titulo, hora) {
        const l = [titulo, ""];
        if (!inf.cortes.length) { l.push("Ningún corte."); return l.join("\n") + "\n"; }
        l.push("Resumen:");
        for (const t of inf.porTipo) l.push("- " + t.nombre + ": " + t.veces + (t.veces === 1 ? " vez" : " veces") + ", " + duracion(t.segundos) + " en total; el más largo, " + duracion(t.largo.s) + " (a las " + hora(t.largo.desde) + ").");
        if (inf.mesas.length) {
            l.push("", "Las mesas que más quedaron sin leer:");
            for (const m of inf.mesas.slice(0, 10)) l.push("- " + m.donde + ": " + m.veces + (m.veces === 1 ? " vez" : " veces") + ", " + duracion(m.segundos) + ".");
        }
        l.push("", "Corte por corte:");
        for (const e of inf.cortes) l.push("- " + hora(e.desde) + "–" + (e.hasta ? hora(e.hasta) : "sigue") + " (" + duracion(e.s) + "): " + TIPO[e.tipo] + (e.que ? ". " + e.que : "") +
            (e.mesas && e.mesas.length ? " Mesas: " + e.mesas.map((m) => m.categoria + " " + m.mesa).join(", ") + "." : ""));
        return l.join("\n") + "\n";
    }

    const api = { CORTO_S, deAviso, informe, texto, duracion };
    if (typeof module === "object" && module.exports) { module.exports = api; return; }

    const $ = (id) => document.getElementById(id);
    const CLAVE = "pareo-dgt-cortes";
    const D = () => window.PareoDGTDirecto;
    const API = () => window.PareoDGTPagina;
    const hora = (ms) => HoraCR.hora(new Date(ms), { hour: "2-digit", minute: "2-digit", hour12: false });
    const CORTO = window.PAREO_DGT_CORTO_S != null ? window.PAREO_DGT_CORTO_S : CORTO_S;
    let estado = leer();
    let abiertos = new Map();   // clave → entrada (las que siguen)

    function leer() {
        try {
            const e = JSON.parse(localStorage.getItem(CLAVE) || "{}");
            const xs = Array.isArray(e.entradas) ? e.entradas.filter((x) => x && x.desde && TIPO[x.tipo]) : [];
            // Lo que quedó abierto al cerrar la página: se cierra a la última vez que se vio.
            for (const x of xs) if (!x.hasta) x.hasta = Math.max(x.desde, Number(e.visto) || x.desde);
            return { entradas: xs, visto: Number(e.visto) || 0 };
        } catch (_) { return { entradas: [], visto: 0 }; }
    }
    function guardar() {
        estado.visto = Date.now();
        if (estado.entradas.length > MAX) estado.entradas = estado.entradas.slice(-MAX);
        try { localStorage.setItem(CLAVE, JSON.stringify(estado)); } catch (_) { /* sigue en memoria */ }
    }
    const simulando = () => window.PareoDGTSimulador && window.PareoDGTSimulador.activo();

    function mesasDe(dirs) {
        const out = [];
        for (const d of dirs) { const m = D() && D().mesaDeDir(d); if (m && !out.some((x) => x.categoria === m.categoria && x.mesa === m.mesa)) out.push({ categoria: m.categoria, mesa: m.mesa }); }
        return out;
    }
    function abrir(clave, tipo, que, mesas, desde) {
        const e = { clave, tipo, desde: desde || Date.now(), hasta: null, que: String(que || "").slice(0, 300), mesas };
        estado.entradas.push(e);
        abiertos.set(clave, e);
    }
    function cerrar(clave) {
        const e = abiertos.get(clave);
        abiertos.delete(clave);
        if (!e) return;
        e.hasta = Date.now();
        // Lo que duró menos que un corte no se guarda.
        if ((e.hasta - e.desde) / 1000 < CORTO) estado.entradas.splice(estado.entradas.indexOf(e), 1);
    }

    // Los avisos de la lista (pareo-dgt:avisos): abren lo que aparece y cierran lo que se fue.
    function avisos(xs) {
        if (simulando()) return;
        const ahora = new Set();
        for (const a of xs) {
            const c = deAviso(a.clave);
            if (!c) continue;
            ahora.add(a.clave);
            if (!abiertos.has(a.clave)) abrir(a.clave, c.tipo, a.texto.replace(/^Tablero \d+ \([^)]*\): /, ""), mesasDe(c.dirs));
        }
        for (const k of [...abiertos.keys()]) if (k !== "internet" && !ahora.has(k)) cerrar(k);
        guardar();
        pintar();
    }
    function revisarRed() {
        if (!D() || !D().sinRed || simulando()) return;
        const desde = D().sinRed();
        if (desde && !abiertos.has("internet")) { abrir("internet", "internet", "Lichess no contestaba por falta de internet; las jugadas quedaron guardadas en esta computadora.", [], desde); guardar(); pintar(); }
        if (!desde && abiertos.has("internet")) { cerrar("internet"); guardar(); pintar(); }
    }

    function dias() { return [...new Set(estado.entradas.map((e) => diaCR(e.desde)))].sort().reverse(); }
    function pintar() {
        const sel = $("cortes-dia");
        if (!sel) return;
        const elegido = sel.value, ds = dias(), opciones = JSON.stringify(ds);
        if (sel.dataset.opciones !== opciones) {
            sel.dataset.opciones = opciones;
            sel.textContent = "";
            for (const [v, t] of [["", "Todo el torneo"]].concat(ds.map((d) => [d, d]))) { const o = document.createElement("option"); o.value = v; o.textContent = t; sel.append(o); }
            sel.value = ds.includes(elegido) || elegido === "" ? elegido : "";
        }
        const inf = informe(estado.entradas, sel.value, Date.now(), CORTO);
        $("cortes-resumen").textContent = !inf.cortes.length ? "Ningún corte" + (sel.value ? " ese día." : " todavía.") :
            inf.porTipo.map((t) => t.nombre + ": " + t.veces + (t.veces === 1 ? " vez" : " veces") + ", " + duracion(t.segundos)).join(" · ") + "." + (inf.abiertos ? " Cortado ahora: " + inf.abiertos + "." : "");
        const tb = $("cortes-filas");
        tb.textContent = "";
        for (const e of inf.cortes.slice(-50).reverse()) {
            const tr = document.createElement("tr");
            for (const v of [hora(e.desde) + "–" + (e.hasta ? hora(e.hasta) : "sigue"), duracion(e.s), TIPO[e.tipo], (e.mesas || []).map((m) => m.categoria + " " + m.mesa).join(", ") || "—"]) {
                const td = document.createElement("td"); td.textContent = v; tr.append(td);
            }
            tb.append(tr);
        }
    }
    function bajar() {
        const dia = $("cortes-dia").value;
        const inf = informe(estado.entradas, dia, Date.now(), CORTO);
        const titulo = "Bitácora de cortes de la transmisión · " + (dia || "todo el torneo") + "\nAjedrez Integral · Pareo para DGT";
        if (API()) API().bajar("bitacora-cortes-" + (dia || "torneo") + ".txt", texto(inf, titulo, hora));
        $("cortes-msg").textContent = "Listo: bitacora-cortes-" + (dia || "torneo") + ".txt, en Descargas.";
    }

    document.addEventListener("pareo-dgt:avisos", (ev) => avisos(ev.detail || []));
    document.addEventListener("DOMContentLoaded", () => {
        if (!$("cortes-dia")) return;
        pintar();
        $("cortes-dia").addEventListener("change", pintar);
        $("cortes-bajar").addEventListener("click", bajar);
        setInterval(() => { revisarRed(); if (abiertos.size) { guardar(); pintar(); } }, 1000);
    });
    raiz.PareoDGTCortes = Object.assign({ entradas: () => estado.entradas.map((e) => Object.assign({}, e)) }, api);
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
