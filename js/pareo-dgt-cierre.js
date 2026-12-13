/* «Informe de cierre del torneo» (sección 5 de pareo-dgt.html).

   Lo pidió el dueño el 13/12/2026, para el final del Metropolitano: los
   cinco días de la transmisión en un PDF, para la federación, los
   patrocinadores y para mejorar el próximo torneo.

   - Las partidas transmitidas por categoría y ronda. Esta computadora guarda
     las partidas de las últimas rondas (RONDAS_GUARDADAS en
     pareo-dgt-directo.js): por eso aquí se lleva un libro aparte, chico
     (localStorage «pareo-dgt-cierre», que viaja en la copia a otra
     computadora), con lo que se vio de cada ronda: cuántas mesas tuvieron
     jugadas y cuántas terminaron. Se toma lo más alto que se vio.
   - El tiempo en vivo de cada día: cuánto estuvo la página leyendo tableros
     y cuánto de eso sin internet o con alguna cadena cortada (la bitácora de
     cortes, js/pareo-dgt-cortes.js).
   - Los incidentes del acta (js/pareo-dgt-acta.js) de todo el torneo, por
     tipo y por día, y las mesas que más se repiten en el acta y en los cortes.
   - Las estadísticas del torneo (js/pareo-dgt-paquete.js).
   En el ensayo de la sala no se anota nada.

   Ver «La guía de bolsillo, la jugada corregida y el informe de cierre» en
   docs/decisiones/juegos-y-torneos.md. */
(function (raiz) {
    "use strict";

    const diaCR = (ms) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" });
    const diaLargo = (d) => new Date(d + "T12:00:00-06:00").toLocaleDateString("es-CR", { timeZone: "America/Costa_Rica", weekday: "long", day: "numeric", month: "long" });
    const plural = (n, uno, varios) => n + " " + (n === 1 ? uno : varios);
    function duracion(s) {
        s = Math.round(Math.max(0, s));
        if (s < 60) return s + " s";
        const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
        return h ? h + " h" + (m ? " " + m + " min" : "") : m + " min";
    }

    function vacio() { return { rondas: {}, encendida: {} }; }

    // Suma al libro lo que se ve ahora de cada ronda (de PareoDGTDirecto.rondasTransmitidas): lo más alto que se vio.
    function juntar(libro, rondas, ahora) {
        const l = libro && typeof libro === "object" ? libro : vacio();
        l.rondas = l.rondas || {};
        for (const r of rondas || []) {
            const k = r.tnr + "|" + r.ronda;
            const antes = l.rondas[k] || { tnr: String(r.tnr), ronda: Number(r.ronda), categoria: r.categoria, conJugadas: 0, terminadas: 0, dia: diaCR(r.primera || ahora) };
            antes.categoria = r.categoria || antes.categoria;
            antes.conJugadas = Math.max(antes.conJugadas, Number(r.conJugadas) || 0);
            antes.terminadas = Math.max(antes.terminadas, Number(r.terminadas) || 0);
            l.rondas[k] = antes;
        }
        return l;
    }

    // Por categoría: rondas, partidas transmitidas y terminadas.
    function porCategoria(libro) {
        const m = new Map();
        for (const r of Object.values((libro && libro.rondas) || {})) {
            const c = m.get(r.categoria) || { categoria: r.categoria, rondas: 0, partidas: 0, terminadas: 0 };
            c.rondas += 1; c.partidas += r.conJugadas; c.terminadas += r.terminadas;
            m.set(r.categoria, c);
        }
        return [...m.values()].sort((a, b) => String(a.categoria).localeCompare(String(b.categoria), "es"));
    }

    // El tiempo de cada día: encendida (segundos leyendo tableros) y, de los cortes cerrados, cuánto sin internet y con una cadena cortada.
    function tiempos(libro, cortes) {
        const dias = new Set(Object.keys((libro && libro.encendida) || {}));
        const out = [];
        for (const d of [...dias].sort()) {
            const enc = libro.encendida[d] || 0;
            const del = (tipo) => (cortes || []).filter((e) => e.tipo === tipo && e.hasta && diaCR(e.desde) === d).reduce((a, e) => a + (e.hasta - e.desde) / 1000, 0);
            const red = Math.min(enc, del("internet")), cadena = Math.min(enc, del("cadena"));
            out.push({ dia: d, encendida: enc, sinRed: red, cadena, enVivo: enc ? Math.round((enc - red) * 1000 / enc) / 10 : null });
        }
        return out;
    }

    // Las mesas que más se repiten: en el acta (cada incidente con su «Categoría, mesa N») y en los cortes.
    function mesasProblema(actas, cortes, max) {
        const m = new Map();
        const de = (donde) => { const x = m.get(donde) || { donde, incidentes: 0, cortes: 0, segundos: 0 }; m.set(donde, x); return x; };
        for (const e of actas || []) if (/, mesa \d+$/.test(e.donde || "")) de(e.donde).incidentes += 1;
        for (const c of cortes || []) for (const x of c.mesas || []) {
            const y = de(x.categoria + ", mesa " + x.mesa);
            y.cortes += 1;
            if (c.hasta) y.segundos += (c.hasta - c.desde) / 1000;
        }
        return [...m.values()].sort((a, b) => (b.incidentes + b.cortes) - (a.incidentes + a.cortes) || b.segundos - a.segundos).slice(0, max || 10);
    }

    // El documento para ReportePDF.generar. d: { torneo, libro, actas, tipos (PareoDGTActa.TIPOS), cortes, estadisticas: [líneas], principal }.
    function documento(d) {
        const cats = porCategoria(d.libro), ts = tiempos(d.libro, d.cortes);
        const total = cats.reduce((a, c) => a + c.partidas, 0), term = cats.reduce((a, c) => a + c.terminadas, 0);
        const dias = [...new Set([...ts.map((t) => t.dia), ...Object.values((d.libro && d.libro.rondas) || {}).map((r) => r.dia)])].sort();
        const B = [];
        B.push({ tipo: "titulo", texto: "Resumen" });
        B.push({ tipo: "parrafo", texto: total
            ? plural(total, "partida transmitida", "partidas transmitidas") + " en " + plural(dias.length, "día", "días") + " (" + plural(term, "terminada", "terminadas") + ")" +
              (ts.some((t) => t.encendida) ? "; la transmisión estuvo en vivo el " + (Math.round(ts.reduce((a, t) => a + t.encendida - t.sinRed, 0) * 1000 / Math.max(1, ts.reduce((a, t) => a + t.encendida, 0))) / 10).toLocaleString("es-CR") + " % del tiempo que se leyeron los tableros." : ".")
            : "Esta computadora no transmitió partidas." });
        if (cats.length) {
            B.push({ tipo: "titulo", texto: "Partidas transmitidas" });
            B.push({ tipo: "tabla", encabezados: ["Categoría", "Rondas", "Partidas", "Terminadas"], anchos: [4, 1.3, 1.5, 1.7], filas: cats.map((c) => [c.categoria, String(c.rondas), String(c.partidas), String(c.terminadas)]) });
        }
        if (ts.length) {
            B.push({ tipo: "titulo", texto: "Tiempo en vivo, día por día" });
            B.push({ tipo: "tabla", encabezados: ["Día", "Leyendo tableros", "Sin internet", "En vivo", "Con una cadena cortada"], anchos: [2.6, 1.8, 1.6, 1.3, 2.2],
                filas: ts.map((t) => [diaLargo(t.dia), duracion(t.encendida), duracion(t.sinRed), t.enVivo == null ? "—" : t.enVivo.toLocaleString("es-CR") + " %", duracion(t.cadena)]) });
            B.push({ tipo: "nota", texto: "«En vivo» es el tiempo con internet del tiempo que la página estuvo leyendo tableros. Sin internet, los tableros se siguen leyendo y lo que falta se manda al volver: no se pierden jugadas." });
        }
        const actas = d.actas || [];
        B.push({ tipo: "titulo", texto: "Incidentes" });
        if (!actas.length) B.push({ tipo: "parrafo", texto: "El acta no tiene incidentes anotados." });
        else {
            const cuenta = (xs) => (d.tipos || []).map(([re, una, varias]) => { const n = xs.filter((e) => re.test(e.clave)).length; return n ? plural(n, una, varias) : ""; }).filter(Boolean);
            B.push({ tipo: "parrafo", texto: plural(actas.length, "incidente anotado", "incidentes anotados") + " en todo el torneo:" });
            B.push({ tipo: "lista", items: cuenta(actas) });
            const porDia = [...new Set(actas.map((e) => diaCR(e.hora)))].sort();
            B.push({ tipo: "tabla", encabezados: ["Día", "Incidentes", "Los más repetidos"], anchos: [2.6, 1.4, 5],
                filas: porDia.map((dd) => { const xs = actas.filter((e) => diaCR(e.hora) === dd); return [diaLargo(dd), String(xs.length), cuenta(xs).slice(0, 2).join("; ")]; }) });
        }
        const mp = mesasProblema(actas, d.cortes, 10);
        if (mp.length) {
            B.push({ tipo: "titulo", texto: "Las mesas con más problemas" });
            B.push({ tipo: "tabla", encabezados: ["Mesa", "Incidentes", "Cortes", "Tiempo cortada"], anchos: [3.5, 1.5, 1.3, 1.8], filas: mp.map((x) => [x.donde, String(x.incidentes), String(x.cortes), duracion(x.segundos)]) });
            B.push({ tipo: "nota", texto: "Para el próximo torneo: revisar el tablero, el reloj y los cables de las primeras de esta lista." });
        }
        if ((d.estadisticas || []).length) {
            B.push({ tipo: "titulo", texto: "Estadísticas del torneo" });
            B.push({ tipo: "lista", items: d.estadisticas });
        }
        B.push({ tipo: "nota", texto: "Lo anota solo la herramienta «Transmitir sin LiveChess» de Pareo para DGT, en la computadora de los tableros, en hora de Costa Rica." });
        B.push({ tipo: "titulo", texto: "Árbitro principal" });
        B.push({ tipo: "parrafo", texto: "Nombre: " + (String(d.principal || "").trim() || "______________________________________") });
        B.push({ tipo: "parrafo", texto: "Firma: ______________________________________" });
        return {
            titulo: "Informe de cierre de la transmisión",
            subtitulo: [String(d.torneo || "").trim(), dias.length ? diaLargo(dias[0]) + (dias.length > 1 ? " al " + diaLargo(dias[dias.length - 1]) : "") : "", "Ajedrez Integral"].filter(Boolean).join(" · "),
            autor: "Ajedrez Integral",
            bloques: B,
            fotos: [],
        };
    }

    const api = { diaCR, duracion, vacio, juntar, porCategoria, tiempos, mesasProblema, documento };
    if (typeof module === "object" && module.exports) { module.exports = api; return; }

    const $ = (id) => document.getElementById(id);
    const CLAVE = "pareo-dgt-cierre";
    const CADA_MS = window.PAREO_DGT_CIERRE_MS || 10000;
    const D = () => window.PareoDGTDirecto;
    const enEnsayo = () => window.PareoDGTSimulador && window.PareoDGTSimulador.activo();
    let libro = leer();
    let ultima = Date.now();

    function leer() { try { const l = JSON.parse(localStorage.getItem(CLAVE) || "null"); return l && typeof l === "object" ? Object.assign(vacio(), l) : vacio(); } catch (_) { return vacio(); } }
    function guardar() { try { localStorage.setItem(CLAVE, JSON.stringify(libro)); } catch (_) { /* sigue en memoria */ } }

    function vuelta() {
        const ahora = Date.now(), paso = Math.min(ahora - ultima, CADA_MS * 2);
        ultima = ahora;
        if (enEnsayo() || !D()) return;
        const antes = JSON.stringify(libro);
        juntar(libro, D().rondasTransmitidas ? D().rondasTransmitidas() : [], ahora);
        // Encendida: la página está leyendo por lo menos un tablero.
        if (D().mapa && D().mapa().length) { const d = diaCR(ahora); libro.encendida[d] = (libro.encendida[d] || 0) + paso / 1000; }
        if (JSON.stringify(libro) !== antes) guardar();
        pintar();
    }

    function pintar() {
        const p = $("cierre-resumen");
        if (!p) return;
        const cats = porCategoria(libro);
        const n = cats.reduce((a, c) => a + c.partidas, 0);
        p.textContent = n ? plural(n, "partida transmitida", "partidas transmitidas") + " en el torneo, en " + plural(cats.length, "categoría", "categorías") + "." : "Todavía no hay partidas transmitidas.";
    }

    async function bajar() {
        vuelta();
        const doc = documento({
            torneo: ($("publico-titulo") && $("publico-titulo").value) || "",
            libro,
            actas: window.PareoDGTActa ? PareoDGTActa.entradas() : [],
            tipos: window.PareoDGTActa ? PareoDGTActa.TIPOS : [],
            cortes: window.PareoDGTCortes ? PareoDGTCortes.entradas() : [],
            estadisticas: window.PareoDGTPaquete && D() ? PareoDGTPaquete.estadisticas({ oficiales: D().oficiales(), partidas: D().terminadas(), lineas: window.AperturasLineas ? AperturasLineas.LINEAS : [] }) : [],
            principal: $("acta-principal") ? $("acta-principal").value : "",
        });
        $("cierre-msg").textContent = "Armando el PDF…";
        try {
            try { doc.marca = window.MarcaAgua ? await window.MarcaAgua.preparar() : null; } catch (_) { doc.marca = null; }
            const blob = await window.ReportePDF.generar(doc);
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "informe-cierre-transmision-" + diaCR(Date.now()) + ".pdf";
            document.body.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 10000);
            $("cierre-msg").textContent = "Listo: «" + a.download + "» quedó en Descargas." + (doc.marca ? "" : " Salió sin la marca de agua porque no se pudo cargar: vuelve a bajarlo con internet.");
        } catch (e) {
            $("cierre-msg").textContent = "No se pudo armar el PDF (" + (e && e.message ? e.message : e) + ").";
        }
    }

    document.addEventListener("DOMContentLoaded", () => {
        if (!$("cierre-bajar")) return;
        $("cierre-bajar").addEventListener("click", bajar);
        pintar();
        setInterval(vuelta, CADA_MS);
    });
    raiz.PareoDGTCierre = Object.assign({}, api, { libro: () => JSON.parse(JSON.stringify(libro)), vuelta });
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
