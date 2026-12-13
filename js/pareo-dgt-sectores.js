/* «Los avisos, a la tablet del árbitro de cada sector» (sección 5 de pareo-dgt.html).

   Lo pidió el dueño el 13/12/2026 (novena tanda de la transmisión del
   Metropolitano): los avisos de los tableros (una jugada ilegal, una partida
   que no arrancó, un tablero que no contesta, una bandera, un reloj detenido,
   un resultado que no cuadra) solo se veían en la computadora de los
   tableros, y quien la maneja tenía que llamar a mano al árbitro de la mesa.

   Con la casilla marcada, cada aviso NUEVO de una mesa le llega solo al
   árbitro que cubre esa mesa: el del enlace (QR) de la Mesa del árbitro, con
   su rango de mesas (su sector), el mismo de «Llamar al árbitro de esta
   mesa» (js/pareo-dgt-llamar.js, llamarA con { soloArbitro: true }). Le
   suena en el celular o la tablet, arriba y pegado, hasta que toca
   «Entendido», y en la Mesa del árbitro se ve si lo leyó.
   - Una vez por aviso y mesa, aunque se recargue la página
     (sessionStorage). Al marcar la casilla, los avisos que ya estaban NO se
     mandan: solo los que aparecen después.
   - Un aviso se manda solo si sigue ahí, en la misma mesa, ESPERA_MS
     después de aparecer: al asignar los tableros, uno pasa un instante por
     otra mesa (la 1, al elegir la categoría) y su aviso le llegaba al árbitro
     equivocado. También se va solo lo que se arregló en esos segundos.
   - Si la mesa no tiene árbitro con enlace, no se molesta al principal (para
     eso está «Llamar al árbitro»): queda en la pantalla, como siempre.
   - Los cortes de cadena (varias mesas a la vez) no se mandan: son del
     técnico, no del árbitro.
   - De a una llamada por vez, en orden. En el ensayo de la sala no sale nada.

   Ver «La novena tanda» en docs/decisiones/juegos-y-torneos.md. */
(function (raiz) {
    "use strict";

    // La clave del aviso → el motivo de la llamada.
    const MOTIVO = [
        [/^trabada-/, "ilegal"], [/^sin-arrancar-/, "arranque"], [/^sin-respuesta-/, "tablero"],
        [/^bandera-/, "bandera"], [/^parado-/, "reloj"], [/^no-cuadra-/, "no-cuadra"],
    ];

    // De un aviso, a quién y por qué: { motivo, dir } o { motivo, tnr, mesa } (el de «no cuadra» trae la mesa en la clave), o null.
    function destino(a) {
        const par = MOTIVO.find(([re]) => re.test(a.clave || ""));
        if (!par) return null;
        if (par[1] === "no-cuadra") {
            const m = /^no-cuadra-(.+?)-(\d+)-(\d+)-(1-0|0-1|1\/2-1\/2)$/.exec(a.clave);
            return m ? { motivo: par[1], tnr: m[1], mesa: Number(m[3]) } : null;
        }
        const d = /^Tablero (\d+) /.exec(a.texto || "");
        return d ? { motivo: par[1], dir: Number(d[1]) } : null;
    }

    const api = { MOTIVO, destino };
    const ESPERA_MS = (typeof window !== "undefined" && window.PAREO_DGT_SECTORES_ESPERA_MS) || 15000;
    if (typeof module === "object" && module.exports) { module.exports = api; return; }

    const $ = (id) => document.getElementById(id);
    const CLAVE = "pareo-dgt-sectores", ENVIADOS = "pareo-dgt-sectores-enviados";
    const API = () => window.PareoDGTPagina;
    let si = false, vistos = new Set(), cola = [], andando = false, ultimos = [];
    let actuales = new Map(), desde = new Map();   // aviso y mesa → { d, m } de los avisos de ahora, y desde cuándo están

    try { si = !!JSON.parse(localStorage.getItem(CLAVE) || "{}").si; } catch (_) { si = false; }
    try { vistos = new Set(JSON.parse(sessionStorage.getItem(ENVIADOS) || "[]")); } catch (_) { vistos = new Set(); }
    const guardarVistos = () => { try { sessionStorage.setItem(ENVIADOS, JSON.stringify([...vistos].slice(-500))); } catch (_) { /* nada */ } };

    function decir(t) { $("sectores-estado").textContent = t; }

    function pintarUltimos() {
        const ul = $("sectores-lista");
        ul.textContent = "";
        for (const x of ultimos) { const li = document.createElement("li"); li.textContent = x; ul.append(li); }
    }

    async function seguir() {
        if (andando) return;
        andando = true;
        while (cola.length) {
            const { d, m } = cola.shift();
            const dicho = await window.PareoDGTLlamar.llamarA(m, d.motivo, { soloArbitro: true });
            const hora = window.HoraCR ? HoraCR.hora(new Date(), { hour: "2-digit", minute: "2-digit", hour12: false }) : "";
            ultimos.unshift(hora + " · " + m.categoria + ", mesa " + m.mesa + ": " + dicho);
            ultimos = ultimos.slice(0, 6);
            pintarUltimos();
        }
        andando = false;
    }

    // La mesa del aviso, ahora.
    function mesaDel(d) {
        if (d.tnr) {
            const c = (API() ? API().torneos() : []).find((x) => String(x.tnr) === String(d.tnr));
            return { tnr: d.tnr, mesa: d.mesa, categoria: c ? c.nombre : "tnr" + d.tnr, blancas: "", negras: "" };
        }
        const D = window.PareoDGTDirecto;
        return D && D.mesaDeDir ? D.mesaDeDir(d.dir) : null;
    }

    function alLlegar(ev) {
        actuales = new Map();
        for (const a of (ev.detail || []).filter((x) => x.tipo !== "info")) {
            const d = destino(a), m = d ? mesaDel(d) : null;
            if (m) actuales.set(a.clave + "|" + m.tnr + "|" + m.mesa, { d, m });
        }
        for (const k of [...desde.keys()]) if (!actuales.has(k)) desde.delete(k);
        for (const k of actuales.keys()) if (!desde.has(k)) desde.set(k, Date.now());
        if (!si) { for (const k of actuales.keys()) vistos.add(k); guardarVistos(); }
    }

    function revisar() {
        if (!si) return;
        let hay = false;
        for (const [k, x] of actuales) {
            if (vistos.has(k) || Date.now() - (desde.get(k) || Date.now()) < ESPERA_MS) continue;
            const ahora = mesaDel(x.d);
            if (!ahora || ahora.tnr !== x.m.tnr || ahora.mesa !== x.m.mesa) continue;   // cambió de mesa: llega su propio aviso
            vistos.add(k);
            cola.push({ d: x.d, m: ahora });
            hay = true;
        }
        if (hay) { guardarVistos(); seguir(); }
    }

    document.addEventListener("pareo-dgt:avisos", alLlegar);
    setInterval(revisar, 1000);
    document.addEventListener("DOMContentLoaded", () => {
        if (!$("directo-sectores")) return;
        $("sectores-si").checked = si;
        const sinEvento = !(new URLSearchParams(location.search).get("evento") || "").trim();
        decir(sinEvento ? "Para mandar los avisos a los árbitros, abre esta herramienta desde la Mesa del árbitro de tu evento." :
            si ? "Los avisos nuevos de cada mesa le llegan solos a su árbitro." : "");
        $("sectores-si").addEventListener("change", () => {
            si = $("sectores-si").checked;
            if (si) { for (const k of actuales.keys()) vistos.add(k); guardarVistos(); }
            try { localStorage.setItem(CLAVE, JSON.stringify({ si })); } catch (_) { /* nada */ }
            decir(si ? "Listo: desde ahora, cada aviso nuevo de una mesa le llega solo a su árbitro (los que ya estaban, no)." : "Ya no se mandan solos: llama a mano con «Llamar al árbitro de esta mesa».");
        });
    });

    raiz.PareoDGTSectores = Object.assign({}, api, { activo: () => si });
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
