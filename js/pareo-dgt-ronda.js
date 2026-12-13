/* «Cambio de ronda», en pareo-dgt.html (sección 5). Décima tanda, 13/12/2026.

   El cambio de ronda ya era automático: js/pareo-dgt.js ve salir la ronda
   en chess-results y la crea en Lichess, y cada tablero pasa solo a su
   partida nueva (el que todavía juega la anterior la termina primero). Lo
   que faltaba era saber, sin recorrer el salón, si ya pasaron todos: este
   panel dice, por categoría, cuántos tableros están listos (en la ronda
   nueva con las piezas armadas, o ya jugando) y cuáles no, y por qué
   (terminando la anterior, sin armar, sin señal). Cuando una categoría
   queda completa, lo anota en la bitácora una vez («los 20 tableros listos»)
   y avisa con el evento pareo-dgt:ronda-lista (el ensayo lo marca solo).

   El estado de cada tablero lo da PareoDGTDirecto.cambioDeRonda(). Ver «La
   décima tanda» en docs/decisiones/juegos-y-torneos.md. */
(function (raiz) {
    "use strict";

    const OK = new Set(["lista", "jugando", "terminada"]);
    const PROBLEMA = { terminando: "todavía termina la ronda anterior", armando: "piezas sin armar", "sin-senal": "sin señal" };
    const lista = (xs) => xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " y " + xs[xs.length - 1];

    // c: { tnr, categoria, ronda, lichess, tableros: [{ dir, mesa, estado }] } → lo que se escribe de esa categoría.
    function resumen(c) {
        const juegan = c.tableros.filter((t) => t.estado !== "sin-partida");
        const listos = juegan.filter((t) => OK.has(t.estado)).length;
        const problemas = juegan.filter((t) => !OK.has(t.estado)).map((t) => "Mesa " + t.mesa + " (tablero " + t.dir + "): " + PROBLEMA[t.estado] + ".");
        const libres = c.tableros.filter((t) => t.estado === "sin-partida").map((t) => t.mesa);
        const completa = c.ronda > 0 && c.lichess && juegan.length > 0 && listos === juegan.length;
        const texto = c.categoria + ", ronda " + (c.ronda || "—") + (c.ronda ? (c.lichess ? " (ya en Lichess)" : " (todavía no está en Lichess)") : "") + ": " +
            (juegan.length ? listos + " de " + juegan.length + " tablero" + (juegan.length === 1 ? "" : "s") + " listo" + (juegan.length === 1 ? "" : "s") + "." : "ningún tablero tiene partida en esta ronda.") +
            (libres.length ? " " + (libres.length === 1 ? "La mesa " : "Las mesas ") + lista(libres.map(String)) + " no juega" + (libres.length === 1 ? "" : "n") + " esta ronda." : "");
        return { texto, problemas, listos, total: juegan.length, completa };
    }

    const api = { resumen };
    if (typeof module === "object" && module.exports) { module.exports = api; return; }

    const $ = (id) => document.getElementById(id);
    const CLAVE = "pareo-dgt-ronda";
    const D = () => window.PareoDGTDirecto;
    const API = () => window.PareoDGTPagina;
    let vistas = leer();                 // tnr → la última ronda que se anunció completa
    const incompletas = new Set();       // tnr|ronda vistas incompletas en esta sesión
    let firma = "";

    function leer() { try { const v = JSON.parse(localStorage.getItem(CLAVE) || "{}"); return v && typeof v === "object" ? v : {}; } catch (_) { return {}; } }
    function guardar() { try { localStorage.setItem(CLAVE, JSON.stringify(vistas)); } catch (_) { /* sigue en memoria */ } }

    function revisar() {
        if (!D() || !D().cambioDeRonda || !$("ronda-lista")) return;
        const cats = D().cambioDeRonda();
        const rs = cats.map((c) => [c, resumen(c)]);
        for (const [c, r] of rs) {
            const k = c.tnr + "|" + c.ronda;
            if (!r.completa) { if (c.ronda) incompletas.add(k); continue; }
            const antes = Number(vistas[c.tnr]) || 0;
            if (antes === c.ronda) continue;
            vistas[c.tnr] = c.ronda;
            guardar();
            // La primera vez que se ve esta categoría ya completa (se abrió la página con la ronda andando), no se anuncia.
            if (!antes && !incompletas.has(k)) continue;
            const msg = c.categoria + ", ronda " + c.ronda + ": " + (r.total === 1 ? "el tablero listo" : "los " + r.total + " tableros listos") + ", y la ronda ya está en Lichess. Puede empezar.";
            $("ronda-estado").textContent = msg;
            if (API()) API().anotar(msg);
            document.dispatchEvent(new CustomEvent("pareo-dgt:ronda-lista", { detail: { tnr: c.tnr, ronda: c.ronda, categoria: c.categoria, tableros: r.total } }));
        }
        const nueva = JSON.stringify(rs.map(([, r]) => [r.texto, r.problemas]));
        if (nueva === firma) return;
        firma = nueva;
        const ul = $("ronda-lista");
        ul.textContent = "";
        for (const [, r] of rs) {
            const li = document.createElement("li");
            li.className = "rounded-lg border border-brand-200 dark:border-brand-700 px-3 py-2";
            const p = document.createElement("p");
            p.className = "font-semibold";
            p.textContent = (r.completa ? "✓ " : "") + r.texto;
            li.append(p);
            if (r.problemas.length) {
                const sub = document.createElement("ul");
                sub.className = "mt-1 list-disc pl-5";
                for (const x of r.problemas) { const i = document.createElement("li"); i.textContent = x; sub.append(i); }
                li.append(sub);
            }
            ul.append(li);
        }
        $("ronda-vacio").hidden = rs.length > 0;
    }

    document.addEventListener("DOMContentLoaded", () => {
        if (!$("ronda-lista")) return;
        revisar();
        setInterval(revisar, window.PAREO_DGT_RONDA_MS || 2000);
    });
    raiz.PareoDGTRonda = Object.assign({ revisar }, api);
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
