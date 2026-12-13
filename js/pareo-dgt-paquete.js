/* Las estadísticas del torneo y el paquete del día (sección 5 de pareo-dgt.html).

   Lo pidió el dueño el 10/12/2026 (octava tanda de la transmisión del
   Metropolitano).

   - «Estadísticas del torneo»: para redes, en texto y en imagen.
     - Cuánto ganan las blancas, las tablas y las negras: con TODOS los
       resultados oficiales de chess-results (todas las rondas leídas).
     - Las primeras jugadas, las respuestas a 1. e4 y a 1. d4, las aperturas
       con nombre, la victoria más rápida y la partida más larga: solo con las
       partidas transmitidas que terminaron y que ya ve el público (con el
       retraso de Lichess). Las de las rondas que siguen en esta computadora.
     - El nombre de una apertura sale del banco de «Aperturas y celadas»
       (js/aperturas-lineas.js, una sola copia) cuando la partida sigue una
       de sus líneas por lo menos APERTURA_PLIES medias jugadas. Si no
       coincide con ninguna, no se le inventa nombre.
   - «Bajar el paquete del día» (un .zip): el informe del día, el resumen para
     redes, las estadísticas (texto e imagen), el PGN de todo el torneo de cada
     categoría y las imágenes de las partidas terminadas de las rondas de hoy.
     Las imágenes llevan la marca de agua (js/pareo-dgt-imagenes.js y
     TablaImagen.marcar); los textos, «Ajedrez Integral · Pareo para DGT»
     arriba. El .zip lo arma TablaExcel.zip (js/tabla-excel.js), sin librería.

   Ver «La octava tanda» en docs/decisiones/juegos-y-torneos.md. */
(function (raiz) {
    "use strict";

    const APERTURA_PLIES = 6;
    const ES = (san) => String(san).replace(/[NBRQK]/g, (l) => ({ N: "C", B: "A", R: "T", Q: "D", K: "R" })[l]);
    const pct = (a, n) => Math.round(a * 100 / n) + " %";
    const RES = { "1-0": "1–0", "0-1": "0–1", "1/2-1/2": "½–½" };
    const plural = (n, uno, varios) => n + " " + (n === 1 ? uno : varios);

    // Las más repetidas de una lista: [[valor, veces], …], de más a menos (empates por orden de aparición).
    function contar(xs) {
        const m = new Map();
        for (const x of xs) m.set(x, (m.get(x) || 0) + 1);
        return [...m.entries()].sort((a, b) => b[1] - a[1]);
    }

    // El nombre de la apertura de una partida, si sigue una línea del banco APERTURA_PLIES medias jugadas o más (la más larga gana).
    function apertura(jugadas, lineas) {
        let mejor = null, largo = 0;
        for (const l of lineas || []) {
            let k = 0;
            while (k < l.jugadas.length && k < jugadas.length && l.jugadas[k] === jugadas[k]) k++;
            if (k >= APERTURA_PLIES && k > largo) { largo = k; mejor = l.apertura; }
        }
        return mejor;
    }

    // o: { oficiales: ["1-0", …], partidas: [{ jugadas, res, categoria, n, mesa, blancas, negras }], lineas }
    function estadisticas(o) {
        const L = [];
        const ofi = o.oficiales || [], ps = o.partidas || [];
        if (ofi.length) {
            const w = ofi.filter((x) => x === "1-0").length, d = ofi.filter((x) => x === "1/2-1/2").length, b = ofi.length - w - d;
            L.push(plural(ofi.length, "partida jugada", "partidas jugadas") + ": ganan las blancas " + pct(w, ofi.length) + " (" + w + "), tablas " + pct(d, ofi.length) + " (" + d + ") y ganan las negras " + pct(b, ofi.length) + " (" + b + ").");
        }
        if (ps.length) {
            const primeras = contar(ps.map((p) => p.jugadas[0]));
            L.push("La primera jugada más jugada: 1. " + ES(primeras[0][0]) + " en " + primeras[0][1] + " de " + ps.length + " partidas (" + pct(primeras[0][1], ps.length) + ")" +
                (primeras.length > 1 ? "; después " + primeras.slice(1, 3).map(([j, n]) => "1. " + ES(j) + " (" + n + ")").join(" y ") : "") + ".");
            for (const j of ["e4", "d4"]) {
                const con = ps.filter((p) => p.jugadas[0] === j && p.jugadas.length > 1);
                if (con.length < 2) continue;
                const r = contar(con.map((p) => p.jugadas[1]));
                L.push("Contra 1. " + j + ", la respuesta más jugada: 1… " + ES(r[0][0]) + " (" + r[0][1] + " de " + con.length + ").");
            }
            const nombres = contar(ps.map((p) => apertura(p.jugadas, o.lineas)).filter(Boolean));
            if (nombres.length) L.push("Aperturas: " + nombres.slice(0, 3).map(([a, n]) => a + " (" + n + ")").join(", ") + ".");
            const quien = (p) => "en la mesa " + p.mesa + " de " + p.categoria + ", ronda " + p.n + (p.negras ? ": " + p.blancas + " – " + p.negras : "") + " (" + (RES[p.res] || p.res) + ")";
            const decisivas = ps.filter((p) => p.res === "1-0" || p.res === "0-1").sort((a, b) => a.jugadas.length - b.jugadas.length);
            if (decisivas.length) L.push("La victoria más rápida: " + plural(Math.ceil(decisivas[0].jugadas.length / 2), "jugada", "jugadas") + ", " + quien(decisivas[0]) + ".");
            const larga = ps.slice().sort((a, b) => b.jugadas.length - a.jugadas.length)[0];
            L.push("La partida más larga: " + plural(Math.ceil(larga.jugadas.length / 2), "jugada", "jugadas") + ", " + quien(larga) + ".");
        }
        if (!L.length) L.push("Todavía no hay partidas terminadas para contar.");
        return L;
    }

    const api = { APERTURA_PLIES, apertura, estadisticas };
    if (typeof module === "object" && module.exports) { module.exports = api; return; }

    const $ = (id) => document.getElementById(id);
    const D = () => window.PareoDGTDirecto;

    function lineasAhora() {
        return estadisticas({ oficiales: D().oficiales(), partidas: D().terminadas(), lineas: window.AperturasLineas ? AperturasLineas.LINEAS : [] });
    }

    // La imagen: 1080×1350 (la de Instagram), con la marca de agua.
    async function imagen(lineas) {
        const c = document.createElement("canvas");
        c.width = 1080; c.height = 1350;
        const x = c.getContext("2d");
        x.fillStyle = "#ffffff"; x.fillRect(0, 0, 1080, 1350);
        x.fillStyle = "#1c3870"; x.fillRect(0, 0, 1080, 170);
        x.fillStyle = "#ffffff"; x.font = "700 60px system-ui, sans-serif"; x.textBaseline = "middle";
        x.fillText("Estadísticas del torneo", 60, 70);
        x.font = "400 34px system-ui, sans-serif";
        x.fillText(HoraCR.fecha(new Date(), { day: "numeric", month: "long", year: "numeric" }), 60, 130);
        x.fillStyle = "#102a43"; x.textBaseline = "top";
        let y = 220, t = 38;
        const partir = (s) => {
            const palabras = s.split(" "), out = [];
            let ln = "";
            for (const p of palabras) { const prueba = ln ? ln + " " + p : p; if (x.measureText(prueba).width > 960 && ln) { out.push(ln); ln = p; } else ln = prueba; }
            if (ln) out.push(ln);
            return out;
        };
        // Si no cabe, la letra baja hasta que quepa.
        for (; t >= 24; t -= 2) {
            x.font = "400 " + t + "px system-ui, sans-serif";
            const alto = lineas.reduce((a, l) => a + partir(l).length * t * 1.3 + t * 0.8, 0);
            if (220 + alto < 1180) break;
        }
        for (const l of lineas) {
            for (const r of partir(l)) { x.fillText(r, 60, y); y += t * 1.3; }
            y += t * 0.8;
        }
        if (window.TablaImagen) await TablaImagen.marcar(c);
        return c;
    }
    const bytesDe = (c) => new Promise((ok) => c.toBlob((b) => b.arrayBuffer().then((a) => ok(new Uint8Array(a))), "image/png"));
    const archivo = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "categoria";
    function bajarBytes(nombre, bytes, tipo) {
        const url = URL.createObjectURL(new Blob([bytes], { type: tipo }));
        const a = document.createElement("a");
        a.href = url; a.download = nombre;
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
    }

    let lineasVistas = [];
    function ver() {
        lineasVistas = lineasAhora();
        $("directo-estadisticas").hidden = false;
        const ul = $("directo-estadisticas-lista");
        ul.textContent = "";
        for (const l of lineasVistas) { const li = document.createElement("li"); li.textContent = l; ul.append(li); }
        $("directo-estadisticas-msg").textContent = "";
        $("t-directo-estadisticas").focus();
    }
    async function copiar() {
        try { await navigator.clipboard.writeText(lineasVistas.join("\n")); $("directo-estadisticas-msg").textContent = "Copiado: pégalo en la publicación."; }
        catch (_) { $("directo-estadisticas-msg").textContent = "No se pudo copiar solo: selecciona la lista y cópiala con Ctrl+C."; }
    }
    async function bajarImagen() {
        const c = await imagen(lineasVistas);
        bajarBytes("estadisticas-" + HoraCR.hoy() + ".png", await bytesDe(c), "image/png");
    }

    let armando = false;
    async function paquete() {
        if (armando) return;
        armando = true;
        const msg = $("directo-paquete-msg");
        msg.textContent = "Armando el paquete…";
        try {
            const inf = D().informeTexto(), hoy = inf.hoy, cab = "Ajedrez Integral · Pareo para DGT\n\n";
            const est = lineasAhora();
            const partes = [
                { nombre: "informe-transmision-" + hoy + ".txt", texto: inf.texto },
                { nombre: "resumen-para-redes-" + hoy + ".txt", texto: cab + D().resumenRedes() + "\n" },
                { nombre: "estadisticas-" + hoy + ".txt", texto: cab + "Estadísticas del torneo · " + hoy + "\n\n" + est.join("\n") + "\n" },
                { nombre: "estadisticas-" + hoy + ".png", bytes: await bytesDe(await imagen(est)) },
            ];
            let nPgn = 0, nImg = 0;
            for (const c of window.PareoDGTPagina ? PareoDGTPagina.torneos() : []) {
                const { pgn, rondas } = D().pgnTorneo(c.tnr);
                if (!rondas.length) continue;
                partes.push({ nombre: archivo(c.nombre) + "/" + archivo(c.nombre) + "-todas-las-rondas.pgn", texto: pgn });
                nPgn += 1;
            }
            for (const r of D().rondasDeHoy()) {
                const d = D().datosImagenes(r.tnr, r.n);
                for (const m of d.mesas) {
                    partes.push({ nombre: archivo(r.categoria) + "/ronda-" + r.n + "/mesa-" + m.mesa + ".png", bytes: await bytesDe(await PareoDGTImagenes.mesa(m, d)) });
                    nImg += 1;
                }
            }
            bajarBytes("transmision-" + hoy + ".zip", TablaExcel.zip(partes), "application/zip");
            msg.textContent = "Listo: transmision-" + hoy + ".zip, con el informe, el resumen para redes, las estadísticas, " + plural(nPgn, "PGN", "PGN") + " de todo el torneo y " + plural(nImg, "imagen", "imágenes") + " de las partidas terminadas de hoy.";
            window.PareoDGTPagina && PareoDGTPagina.anotar("Paquete del día bajado: " + partes.length + " archivos.");
        } catch (e) {
            msg.textContent = "No se pudo armar el paquete: " + (e && e.message ? e.message : e) + ".";
        } finally { armando = false; }
    }

    document.addEventListener("DOMContentLoaded", () => {
        if (!$("btn-directo-estadisticas")) return;
        $("btn-directo-estadisticas").addEventListener("click", ver);
        $("directo-estadisticas-copiar").addEventListener("click", copiar);
        $("directo-estadisticas-imagen").addEventListener("click", bajarImagen);
        $("directo-paquete").addEventListener("click", paquete);
    });

    raiz.PareoDGTPaquete = Object.assign({}, api, { imagen });
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
