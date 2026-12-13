/* transmision-dgt.html: «Sigue a tu jugador» y la pantalla de la entrada en otra computadora.

   Lo pidió el dueño el 10/12/2026 (octava tanda de la transmisión del
   Metropolitano). Página pública, sin cuenta. Lee public.pareo_dgt_publico
   (?e=<slug>), que sube la computadora de los tableros
   (js/pareo-dgt-publicar.js): los pareos y resultados oficiales de
   chess-results, con la hora de cada ronda y el enlace a Lichess. Nada más:
   las jugadas se ven en Lichess, con su retraso.

   - Sin «pantalla»: una familia busca a su jugador (sin importar tildes ni
     mayúsculas) y ve su mesa de esta ronda, el color, contra quién, cuánto
     falta para que empiece, sus partidas con el resultado escrito desde su
     lado («Ganó», «Perdió», «Tablas») y sus puntos. Abajo, todos los pareos
     de una categoría.
   - Con «pantalla=entrada»: la pantalla del televisor de la entrada, la misma
     de «Pantalla de la entrada» (las páginas y la cuenta regresiva salen de
     js/pareo-dgt-entrada.js, una sola copia), con el QR de esta página en una
     esquina.
   Pregunta cada CADA_MS. Todo lo que viene de la base va por textContent.

   Ver «La octava tanda» en docs/decisiones/juegos-y-torneos.md. */
(function (raiz) {
    "use strict";

    const sinTildes = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

    // Los jugadores de todas las categorías: [{ tnr, categoria, nombre, elo }], sin repetir.
    function jugadores(datos) {
        const out = [], vistos = new Set();
        for (const c of (datos && datos.categorias) || []) for (const r of c.rondas) for (const m of r.mesas) for (const j of [m.blancas, m.negras]) {
            if (!j || !j.nombre) continue;
            const k = c.tnr + "|" + j.nombre;
            if (vistos.has(k)) continue;
            vistos.add(k);
            out.push({ tnr: c.tnr, categoria: c.nombre, nombre: j.nombre, elo: j.elo || 0 });
        }
        return out;
    }

    // Los que coinciden con lo que se escribió: cada palabra tiene que estar en el nombre.
    function buscar(datos, texto) {
        const palabras = sinTildes(texto).split(/\s+/).filter(Boolean);
        if (!palabras.length || palabras.join("").length < 2) return [];
        return jugadores(datos).filter((j) => { const n = sinTildes(j.nombre); return palabras.every((p) => n.includes(p)); })
            .sort((a, b) => a.nombre.localeCompare(b.nombre, "es")).slice(0, 30);
    }

    // La ficha de un jugador: cada ronda con su color, rival y resultado desde su lado, y los puntos.
    function ficha(datos, tnr, nombre, resultadoCR) {
        const c = ((datos && datos.categorias) || []).find((x) => x.tnr === tnr);
        if (!c) return null;
        const partidas = [];
        let puntos = null;
        for (const r of c.rondas) {
            for (const m of r.mesas) {
                const blancas = m.blancas && m.blancas.nombre === nombre, negras = m.negras && m.negras.nombre === nombre;
                if (!blancas && !negras) continue;
                const yo = blancas ? m.blancas : m.negras, rival = blancas ? m.negras : m.blancas;
                const res = rival ? resultadoCR(m.resultado) : null;
                let texto = "", gane = null;
                if (!rival) texto = m.sinRival ? "Sin rival (" + m.sinRival + ")" : "Sin rival";
                else if (!res) texto = String(m.resultado || "").trim() ? "Sin jugar (" + String(m.resultado).trim() + ")" : "Por jugar";
                else if (res === "1/2-1/2") { texto = "Tablas (½ – ½)"; gane = 0.5; }
                else { gane = (res === "1-0") === !!blancas ? 1 : 0; texto = (gane ? "Ganó" : "Perdió") + " (" + res.replace("-", " – ") + ")"; }
                partidas.push({ ronda: r.ronda, mesa: m.mesa, color: rival ? (blancas ? "Blancas" : "Negras") : "—", rival: rival ? rival.nombre + (rival.elo ? " (" + rival.elo + ")" : "") : "—",
                    resultado: texto, jugada: !!res, inicio: r.inicio, lichess: r.lichess, puntosAntes: yo.puntos, gane });
                if (yo.puntos != null) puntos = yo.puntos + (gane || 0);
            }
        }
        return { tnr, categoria: c.nombre, nombre, partidas, puntos, actual: partidas.length ? partidas[partidas.length - 1] : null };
    }

    const api = { sinTildes, jugadores, buscar, ficha };
    if (typeof module === "object" && module.exports) { module.exports = api; return; }

    const $ = (id) => document.getElementById(id);
    const q = new URLSearchParams(location.search);
    const SLUG = (q.get("e") || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 40);
    const ENTRADA = q.get("pantalla") === "entrada";
    const CADA_MS = window.TRANSMISION_DGT_CADA_MS || 30000;
    const E = window.PareoDGTEntrada;
    let datos = null, elegido = null;
    const pts = (x) => x.toLocaleString("es-CR") + (x === 1 ? " punto" : " puntos");

    async function traer() {
        if (!SLUG) { $("td-estado").textContent = "Falta el torneo en el enlace: ábrelo desde el código QR o el enlace que te dio la organización."; return; }
        try {
            const { data, error } = await sb.from("pareo_dgt_publico").select("datos, actualizado").eq("slug", SLUG).maybeSingle();
            if (error) throw new Error(error.message);
            if (!data) { datos = null; $("td-estado").textContent = "Este torneo no está publicado ahora. Si la organización lo vuelve a publicar, aparece aquí solo."; $("td-app").hidden = true; return; }
            datos = data.datos;
            $("td-estado").textContent = "Al día a las " + HoraCR.hora(new Date(data.actualizado), { hour: "numeric", minute: "2-digit" }) + ". Se pone al día sola.";
            pintar();
        } catch (e) {
            $("td-estado").textContent = "No se pudo leer el torneo (" + (e && e.message ? e.message : e) + "): se vuelve a intentar sola.";
        }
    }

    function pintar() {
        if (!datos) return;
        $("td-titulo").textContent = (datos.titulo || "Torneo") + ": sigue a tu jugador";
        document.title = (datos.titulo || "Torneo") + " · Sigue a tu jugador — Ajedrez Integral";
        if (ENTRADA) return pintarPantalla();
        $("td-app").hidden = false;
        pintarBusqueda();
        pintarFicha();
        pintarCategoria();
    }

    function pintarBusqueda() {
        const t = $("td-buscar").value;
        const xs = buscar(datos, t);
        const ul = $("td-encontrados");
        ul.textContent = "";
        for (const j of xs) {
            const li = document.createElement("li");
            const b = document.createElement("button");
            b.type = "button";
            b.className = "text-left underline text-brand-800 dark:text-white rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            b.textContent = j.nombre + (j.elo ? " (" + j.elo + ")" : "") + " · " + j.categoria;
            b.addEventListener("click", () => { elegido = { tnr: j.tnr, nombre: j.nombre }; pintarFicha(); $("td-ficha-nombre").focus(); });
            li.append(b);
            ul.append(li);
        }
        $("td-ninguno").hidden = !(sinTildes(t).length >= 2 && !xs.length);
    }

    function pintarFicha() {
        const f = elegido ? ficha(datos, elegido.tnr, elegido.nombre, PareoDGT.resultadoCR) : null;
        $("td-ficha").hidden = !f;
        if (!f) return;
        $("td-ficha-nombre").textContent = f.nombre;
        $("td-ficha-cat").textContent = f.categoria;
        const a = f.actual;
        $("td-ficha-ahora").textContent = !a ? "Todavía no tiene partidas." :
            "Ronda " + a.ronda + ": " + (a.color === "—" ? a.resultado + "." : "mesa " + a.mesa + ", con " + a.color.toLowerCase() + ", contra " + a.rival + (a.jugada ? ". " + a.resultado + "." : "."));
        $("td-ficha-cuenta").textContent = a && !a.jugada ? E.cuenta(a.ronda, a.inicio, Date.now()) : "";
        const li = $("td-ficha-lichess");
        li.textContent = "";
        if (a && a.lichess) {
            const l = document.createElement("a");
            l.href = a.lichess; l.target = "_blank"; l.rel = "noopener";
            l.className = "underline text-brand-800 dark:text-white";
            l.textContent = "Ver la ronda " + a.ronda + " en Lichess (con unos minutos de retraso)";
            li.append(l);
        }
        const tb = $("td-ficha-partidas");
        tb.textContent = "";
        for (const p of f.partidas) {
            const tr = document.createElement("tr");
            for (const v of [p.ronda, p.color, p.rival, p.resultado]) { const td = document.createElement("td"); td.textContent = String(v); tr.append(td); }
            tb.append(tr);
        }
        $("td-ficha-puntos").textContent = f.puntos != null ? "Lleva " + pts(f.puntos) + "." : "";
    }

    function pintarCategoria() {
        const sel = $("td-cat");
        const firma = datos.categorias.map((c) => c.tnr).join("|");
        if (sel.dataset.firma !== firma) {
            const antes = sel.value;
            sel.dataset.firma = firma;
            sel.textContent = "";
            for (const c of datos.categorias) { const o = document.createElement("option"); o.value = c.tnr; o.textContent = c.nombre; sel.append(o); }
            if (datos.categorias.some((c) => c.tnr === antes)) sel.value = antes;
        }
        const c = datos.categorias.find((x) => x.tnr === sel.value);
        const r = c ? c.rondas[c.rondas.length - 1] : null;
        $("td-cat-ronda").textContent = r ? "Ronda " + r.ronda + (E.cuenta(r.ronda, r.inicio, Date.now()) ? " · " + E.cuenta(r.ronda, r.inicio, Date.now()) : "") : "";
        const tb = $("td-cat-filas");
        tb.textContent = "";
        for (const f of r ? E.filas({ mesas: r.mesas }, PareoDGT.resultadoCR) : []) {
            const tr = document.createElement("tr");
            for (const v of [f.mesa, f.blancas, f.negras, f.resultado]) { const td = document.createElement("td"); td.textContent = String(v); tr.append(td); }
            tb.append(tr);
        }
    }

    // La pantalla de la entrada: las mismas páginas que la de la computadora de los tableros.
    let pagina = 0, cambio = Date.now();
    function categoriasEntrada() {
        return ((datos && datos.categorias) || []).map((c) => {
            const act = c.rondas[c.rondas.length - 1], ant = c.rondas.length > 1 ? c.rondas[c.rondas.length - 2] : null;
            return { tnr: c.tnr, nombre: c.nombre, actual: { ronda: act.ronda, pareo: { mesas: act.mesas }, inicio: act.inicio }, anterior: ant ? { ronda: ant.ronda, pareo: { mesas: ant.mesas } } : null };
        });
    }
    function pintarPantalla() {
        $("tdp-hora").textContent = HoraCR.hora(new Date());
        $("tdp-titulo").textContent = datos ? datos.titulo || "" : "";
        const cats = categoriasEntrada();
        const ps = E.paginas(cats, PareoDGT.resultadoCR);
        if (Date.now() - cambio >= E.ROTAR_S * 1000) { pagina += 1; cambio = Date.now(); }
        if (pagina >= ps.length) pagina = 0;
        const p = ps[pagina];
        const proxima = cats.map((c) => ({ c, t: E.cuenta(c.actual.ronda, c.actual.inicio, Date.now()) })).filter((x) => x.t).sort((a, b) => a.c.actual.inicio - b.c.actual.inicio)[0];
        $("tdp-cuenta").textContent = p && p.tipo === "pareo" ? E.cuenta(p.ronda, p.inicio, Date.now()) : proxima ? proxima.c.nombre + ": " + proxima.t.replace(/^La/, "la") : "";
        $("tdp-h1").textContent = p ? p.titulo : "Todavía no hay pareos.";
        $("tdp-parte").textContent = p ? (p.partes > 1 ? "Parte " + p.parte + " de " + p.partes + " · " : "") + "Pantalla " + (pagina + 1) + " de " + ps.length : "";
        const tb = $("tdp-filas");
        const firma = JSON.stringify(p || null);
        if (tb.dataset.firma === firma) return;
        tb.dataset.firma = firma;
        tb.textContent = "";
        for (const x of p ? p.filas : []) {
            const tr = document.createElement("tr");
            for (const [cl, v] of [["m", x.mesa], ["", x.blancas], ["", x.negras], ["r", x.resultado || (p.tipo === "pareo" ? "" : "—")]]) { const td = document.createElement("td"); if (cl) td.className = cl; td.textContent = String(v); tr.append(td); }
            tb.append(tr);
        }
    }

    document.addEventListener("DOMContentLoaded", () => {
        if (!$("td-app")) return;
        if (ENTRADA) {
            document.body.classList.add("td-entrada");
            $("td-pantalla").hidden = false;
            const fam = new URL("transmision-dgt.html?e=" + SLUG, location.href).href;
            const s = window.QrSvg && QrSvg.dibujar(fam, "Código QR de «Sigue a tu jugador»");
            if (s) $("tdp-qr").append(s);
            setInterval(() => { if (datos) pintarPantalla(); }, 1000);
        } else {
            $("td-buscar").addEventListener("input", () => { if (datos) pintarBusqueda(); });
            $("td-cat").addEventListener("change", () => { if (datos) pintarCategoria(); });
            setInterval(() => { if (datos && elegido) $("td-ficha-cuenta").textContent = (() => { const f = ficha(datos, elegido.tnr, elegido.nombre, PareoDGT.resultadoCR); const a = f && f.actual; return a && !a.jugada ? E.cuenta(a.ronda, a.inicio, Date.now()) : ""; })(); }, 1000);
        }
        traer();
        setInterval(traer, CADA_MS);
    });

    raiz.TransmisionDGT = api;
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
