/* «Mapa del salón» (sección 5 de pareo-dgt.html).

   Lo pidió el dueño el 13/12/2026 (novena tanda de la transmisión del
   Metropolitano): con 60 tableros, un aviso que dice «Tablero 37» obliga a
   buscar dónde está la mesa. El mapa dibuja las mesas como están en el
   salón, cada una con su estado (el mismo de la lista: «En juego»,
   «Terminada», «Sin señal», «Revisar»…), ESCRITO además del color, y el
   aviso que tenga. Tocar una mesa la abre en el panel de la mesa.

   El plano se escribe una vez, una fila del salón por línea, de adelante
   hacia atrás:
       Abierto 1-10
       Sub-12 1-6, Sub-14 1-4
   Cada parte es el principio del nombre de la categoría (sin importar
   tildes ni mayúsculas) y una mesa o un rango («1-10» o «10-1», si la fila
   va al revés). Sin plano, una fila por categoría con sus mesas en orden, de
   a POR_FILA. El plano se guarda en esta computadora (localStorage
   «pareo-dgt-mapa») y viaja en la copia a otra computadora no: se escribe de
   nuevo (son tres líneas).

   Ver «La novena tanda» en docs/decisiones/juegos-y-torneos.md. */
(function (raiz) {
    "use strict";

    const POR_FILA = 10, MAX_MESAS = 200;
    const sinTildes = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

    // El plano escrito → { filas: [[{ tnr, mesa }]], errores: [texto] }. categorias: [{ tnr, nombre }].
    function plano(texto, categorias) {
        const filas = [], errores = [];
        const cats = (categorias || []).map((c) => ({ tnr: c.tnr, nombre: c.nombre, clave: sinTildes(c.nombre) }));
        String(texto || "").split(/\r?\n/).forEach((linea, i) => {
            if (!linea.trim()) return;
            const fila = [];
            for (const parte of linea.split(/[,;]/)) {
                const p = parte.trim();
                if (!p) continue;
                const m = /^(.*?)\s*(\d+)\s*(?:[-–a]\s*(\d+))?\s*$/.exec(p);
                if (!m || !m[1].trim()) { errores.push("Línea " + (i + 1) + ": «" + p + "» no dice categoría y mesas (por ejemplo «Sub-12 1-6»)."); continue; }
                const clave = sinTildes(m[1]);
                const posibles = cats.filter((c) => c.clave.startsWith(clave));
                const exacta = cats.find((c) => c.clave === clave);
                const c = exacta || (posibles.length === 1 ? posibles[0] : null);
                if (!c) { errores.push("Línea " + (i + 1) + ": «" + m[1].trim() + "» " + (posibles.length ? "es el principio de varias categorías: escribe más del nombre." : "no es ninguna categoría del paso 1.")); continue; }
                const a = Number(m[2]), b = m[3] ? Number(m[3]) : a;
                if (Math.abs(b - a) + 1 > MAX_MESAS) { errores.push("Línea " + (i + 1) + ": demasiadas mesas en «" + p + "»."); continue; }
                const paso = b >= a ? 1 : -1;
                for (let x = a; paso > 0 ? x <= b : x >= b; x += paso) fila.push({ tnr: c.tnr, mesa: x });
            }
            if (fila.length) filas.push(fila);
        });
        return { filas, errores };
    }

    // Sin plano: una fila por categoría (en el orden del paso 1), de a POR_FILA mesas.
    function planoSolo(categorias, mesasDe) {
        const filas = [];
        for (const c of categorias || []) {
            const ms = [...new Set(mesasDe(c.tnr))].sort((a, b) => a - b);
            for (let i = 0; i < ms.length; i += POR_FILA) filas.push(ms.slice(i, i + POR_FILA).map((mesa) => ({ tnr: c.tnr, mesa })));
        }
        return filas;
    }

    const api = { POR_FILA, plano, planoSolo };
    if (typeof module === "object" && module.exports) { module.exports = api; return; }

    const $ = (id) => document.getElementById(id);
    const CLAVE = "pareo-dgt-mapa";
    const API = () => window.PareoDGTPagina, D = () => window.PareoDGTDirecto;
    const SIN_TABLERO = "bg-white text-brand-700 border border-dashed border-brand-300 dark:bg-brand-950 dark:text-brand-200 dark:border-brand-600";
    let firma = "";

    function leer() { try { return localStorage.getItem(CLAVE) || ""; } catch (_) { return ""; } }

    function pintar() {
        const caja = $("mapa-salon");
        if (!caja || !$("directo-mapa").open) return;
        const cats = API() ? API().torneos() : [];
        const tabs = D() && D().mapa ? D().mapa() : [];
        const de = new Map(tabs.filter((t) => t.tnr).map((t) => [t.tnr + "|" + t.mesa, t]));
        const escrito = $("mapa-plano").value;
        const p = escrito.trim() ? plano(escrito, cats) : { filas: planoSolo(cats, (tnr) => tabs.filter((t) => t.tnr === tnr).map((t) => t.mesa)), errores: [] };
        $("mapa-errores").textContent = p.errores.join(" ");
        const nombre = new Map(cats.map((c) => [c.tnr, c.nombre]));
        const varias = new Set(p.filas.flat().map((x) => x.tnr)).size > 1;
        const f = JSON.stringify([p.filas, tabs]);
        if (f === firma) return;
        firma = f;
        caja.textContent = "";
        $("mapa-vacio").hidden = p.filas.length > 0;
        p.filas.forEach((fila, i) => {
            const ul = document.createElement("ul");
            ul.className = "flex flex-wrap gap-1.5";
            ul.setAttribute("aria-label", "Fila " + (i + 1) + " del salón");
            for (const x of fila) {
                const t = de.get(x.tnr + "|" + x.mesa);
                const li = document.createElement("li");
                const b = document.createElement("button");
                b.type = "button";
                b.className = "w-24 rounded-lg px-1.5 py-1 text-left text-xs leading-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 " + (t ? t.clase : SIN_TABLERO);
                const l1 = document.createElement("span");
                l1.className = "block font-bold";
                l1.textContent = (varias ? nombre.get(x.tnr) + " · " : "") + "Mesa " + x.mesa;
                const l2 = document.createElement("span");
                l2.className = "block";
                l2.textContent = t ? t.texto + (t.estado === "revisar" ? " ⚠" : "") : "Sin tablero";
                b.append(l1, l2);
                b.title = t ? "Tablero " + t.dir + ": " + (t.aviso || t.texto) : "Ningún tablero en esta mesa";
                if (t) {
                    b.dataset.dir = String(t.dir);
                    b.setAttribute("aria-label", (nombre.get(x.tnr) || "") + ", mesa " + x.mesa + ", tablero " + t.dir + ": " + t.texto + (t.aviso ? ". " + t.aviso : "") + ". Abrir en el panel de la mesa.");
                } else {
                    b.disabled = true;
                    b.setAttribute("aria-label", (nombre.get(x.tnr) || "") + ", mesa " + x.mesa + ": sin tablero");
                }
                li.append(b);
                ul.append(li);
            }
            caja.append(ul);
        });
        const cuenta = (e) => tabs.filter((t) => t.estado === e).length;
        $("mapa-resumen").textContent = tabs.length ? tabs.length + " tableros: " + cuenta("en-juego") + " en juego, " + cuenta("terminada") + " terminadas, " + cuenta("revisar") + " para revisar, " + cuenta("sin-senal") + " sin señal." : "";
    }

    document.addEventListener("DOMContentLoaded", () => {
        if (!$("directo-mapa")) return;
        $("mapa-plano").value = leer();
        $("mapa-plano").addEventListener("input", () => { try { localStorage.setItem(CLAVE, $("mapa-plano").value); } catch (_) { /* nada */ } firma = ""; pintar(); });
        $("directo-mapa").addEventListener("toggle", () => { firma = ""; pintar(); });
        $("mapa-salon").addEventListener("click", (ev) => {
            const b = ev.target.closest("button[data-dir]");
            if (b && D() && D().elegir) D().elegir(b.dataset.dir);
        });
        setInterval(pintar, 2000);
    });

    raiz.PareoDGTMapa = Object.assign({}, api, { pintar });
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
