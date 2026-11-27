/* Los posibles equipos de 2027 en jdn-proyeccion.html: por comité, categoría
   y rama, los cuatro de más Elo en el Equipo 1, los cuatro siguientes en el
   Equipo 2, y así; con ajustes a mano que se guardan en jdn_equipos_plan
   (cada fila es de quien la escribió: es su estudio de los rivales).

   - Quién entra: los oficiales de 2027 (con su categoría y, si se inscribió
     individual, a la lista de individuales) y los posibles (jugaron en 2025
     o 2026 y les da la edad), con su último comité, su categoría por edad,
     su rama de 2026 (abierta si no se sabe) y por equipos o individual según
     jugó la última vez.
   - Cuando se mueve a alguien, se guarda cómo quedó TODO su grupo (comité,
     categoría y rama): si no, al mover a uno el resto se reacomodaría solo
     por Elo y se perdería lo ajustado. «Volver a lo automático» borra lo
     guardado de ese grupo.
   - «Todos los comités» es el ranking de los equipos de la categoría y rama
     por Elo promedio, para ver a los rivales de un vistazo.

   Lo llama js/jdn-proyeccion.js con los jugadores ya preparados.
   Ver «Los posibles equipos de 2027 y los ajustes a mano» en
   docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";
    const $ = (id) => document.getElementById(id);
    const POR_EQUIPO = 4;
    const TRAMOS = ["U-12", "U-16", "U-20"];
    const RAMAS = { abierta: "Rama abierta", femenina: "Rama femenina" };
    const ESTADO_CORTO = {
        "PASE CANTONAL": "pase cantonal",
        "NO CONVOCATORIA": "no convocatoria",
        "DEBEN CORREGIR LO SOLICITADO": "debía corregir",
        "APROBADO ICODER": "aprobado por ICODER",
    };
    const TODOS = "__todos__";

    let ctx = null;      // { el, misComites, td, TD }
    let jugadores = [];  // los de jdn-proyeccion, con edad, natural, oficial…
    let planes = new Map(); // identificacion → fila de jdn_equipos_plan
    let yo = null;

    const puntaje = (j) => j.elo_nacional || j.fide_estandar || 0;
    const porPuntaje = (a, b) => (puntaje(b) - puntaje(a)) || a.nombre.localeCompare(b.nombre, "es");
    const subeA = (cat) => { const i = TRAMOS.indexOf(cat); return i >= 0 && i < TRAMOS.length - 1 ? TRAMOS[i + 1] : null; };
    const claveGrupo = (g) => g.comite + "|" + g.categoria + "|" + g.rama;

    /* Dónde pondría a cada jugador la página sola, sin ajustes. */
    function base(j) {
        const comite = j.comite_2027 || j.comite_2026 || j.comite_2025;
        const categoria = j.oficial ? String(j.categoria_2027 || "").slice(0, 4) : j.natural;
        if (!comite || !TRAMOS.includes(categoria)) return null;
        let destino;
        if (j.oficial) destino = /EQUIPOS/.test(j.categoria_2027 || "") ? "equipo" : "individual";
        else {
            const ultimas = j.comite_2026 ? j.categorias_2026 : j.categorias_2025;
            destino = (ultimas || []).length && ultimas.every((c) => /INDIVIDUAL/.test(c)) ? "individual" : "equipo";
        }
        return { comite, categoria, rama: j.rama || "abierta", destino };
    }

    /* Arma todos los grupos: { clave → {comite, categoria, rama, equipos:[[j…]], individuales:[], fuera:[]} } */
    function armar() {
        const grupos = new Map();
        const grupo = (g) => {
            const k = claveGrupo(g);
            if (!grupos.has(k)) grupos.set(k, { comite: g.comite, categoria: g.categoria, rama: g.rama, planeados: [], sueltos: [], individuales: [], fuera: [] });
            return grupos.get(k);
        };
        for (const j of jugadores) {
            if (!(j.oficial || j.posible)) continue;
            const b = base(j);
            if (!b) continue;
            const p = planes.get(j.identificacion);
            const g = p ? { comite: p.comite, categoria: p.categoria, rama: p.rama, destino: p.destino } : b;
            const G = grupo(g);
            if (g.destino === "individual") G.individuales.push(j);
            else if (g.destino === "fuera") G.fuera.push(j);
            else if (p) G.planeados.push({ j, equipo: p.equipo, tablero: p.tablero || 99 });
            else G.sueltos.push(j);
        }
        for (const G of grupos.values()) {
            const porEquipo = new Map();
            for (const x of G.planeados.sort((a, b) => (a.equipo - b.equipo) || (a.tablero - b.tablero))) {
                if (!porEquipo.has(x.equipo)) porEquipo.set(x.equipo, []);
                porEquipo.get(x.equipo).push(x.j);
            }
            const equipos = [...porEquipo.keys()].sort((a, b) => a - b).map((n) => porEquipo.get(n));
            const sueltos = G.sueltos.sort(porPuntaje);
            for (let i = 0; i < sueltos.length; i += POR_EQUIPO) equipos.push(sueltos.slice(i, i + POR_EQUIPO));
            G.equipos = equipos.filter((e) => e.length);
            G.individuales.sort(porPuntaje);
            G.fuera.sort(porPuntaje);
            G.ajustado = G.planeados.length > 0 || G.individuales.some((j) => planes.has(j.identificacion)) || G.fuera.some((j) => planes.has(j.identificacion));
        }
        return grupos;
    }

    function promedio(lista, k) {
        const v = lista.map((j) => j[k]).filter(Boolean);
        return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : null;
    }

    /* ---- Guardar ---- */
    function filasDe(G) {
        const f = [];
        const fila = (j, destino, equipo, tablero) => ({ owner_id: yo, identificacion: j.identificacion, comite: G.comite, categoria: G.categoria, rama: G.rama, destino, equipo, tablero, actualizado: new Date().toISOString() });
        G.equipos.forEach((e, i) => e.forEach((j, t) => f.push(fila(j, "equipo", i + 1, t + 1))));
        G.individuales.forEach((j, t) => f.push(fila(j, "individual", null, t + 1)));
        G.fuera.forEach((j, t) => f.push(fila(j, "fuera", null, t + 1)));
        return f;
    }

    async function guardar(gruposTocados) {
        const filas = gruposTocados.flatMap(filasDe);
        for (const f of filas) planes.set(f.identificacion, f);
        pintar();
        if (!filas.length) return true;
        const { error } = await sb.from("jdn_equipos_plan").upsert(filas, { onConflict: "owner_id,identificacion" });
        if (error) {
            Avisos.avisar("No se pudo guardar el ajuste: " + (error.message || error) + ". Vuelve a intentarlo.", { tipo: "error" });
            await leerPlanes();
            pintar();
            return false;
        }
        return true;
    }

    /* Mueve a un jugador dentro de su grupo o a otro grupo y guarda los dos. */
    async function mover(j, accion) {
        const grupos = armar();
        const G = [...grupos.values()].find((g) => g.equipos.some((e) => e.includes(j)) || g.individuales.includes(j) || g.fuera.includes(j));
        if (!G) return;
        const quitar = () => {
            G.equipos = G.equipos.map((e) => e.filter((x) => x !== j));
            G.individuales = G.individuales.filter((x) => x !== j);
            G.fuera = G.fuera.filter((x) => x !== j);
        };
        const tocados = [G];
        if (accion.tipo === "tablero") {
            const e = G.equipos.find((x) => x.includes(j));
            const i = e.indexOf(j), k = i + accion.paso;
            if (k < 0 || k >= e.length) return;
            [e[i], e[k]] = [e[k], e[i]];
        } else if (accion.tipo === "equipo") {
            quitar();
            while (G.equipos.length < accion.n) G.equipos.push([]);
            G.equipos[accion.n - 1].push(j);
        } else if (accion.tipo === "individual") { quitar(); G.individuales.push(j); }
        else if (accion.tipo === "fuera") { quitar(); G.fuera.push(j); }
        else if (accion.tipo === "grupo") {
            quitar();
            const destino = { comite: accion.comite || G.comite, categoria: accion.categoria || G.categoria, rama: accion.rama || G.rama };
            let D = grupos.get(claveGrupo(destino));
            if (!D) { D = { ...destino, equipos: [], individuales: [], fuera: [] }; }
            const ultimo = D.equipos[D.equipos.length - 1];
            if (ultimo && ultimo.length < POR_EQUIPO) ultimo.push(j); else D.equipos.push([j]);
            tocados.push(D);
        }
        G.equipos = G.equipos.filter((e) => e.length);
        const ok = await guardar(tocados);
        const foco = document.querySelector(`[data-ced="${CSS.escape(j.identificacion)}"] select`);
        if (foco) foco.focus();
        return ok;
    }

    async function volverAutomatico(G) {
        const ok = await Avisos.confirmar(`Se borran tus ajustes de ${G.comite}, ${G.categoria}, ${RAMAS[G.rama].toLowerCase()}, y los equipos se vuelven a armar solos por Elo.`, { aceptar: "Volver a lo automático" });
        if (!ok) return;
        const ceds = [];
        for (const [c, p] of planes) if (p.comite === G.comite && p.categoria === G.categoria && p.rama === G.rama) ceds.push(c);
        const { error } = await sb.from("jdn_equipos_plan").delete().eq("comite", G.comite).eq("categoria", G.categoria).eq("rama", G.rama);
        if (error) { Avisos.avisar("No se pudieron borrar los ajustes: " + (error.message || error) + ".", { tipo: "error" }); return; }
        for (const c of ceds) planes.delete(c);
        pintar();
    }

    /* ---- Pintar ---- */
    /* Un renglón por año, para decidir de un vistazo:
         2025: San José
         2026: Turrialba · pase cantonal
         2027: Escazú · INSCRITO · Activo (7 torneos)
       «No jugó» si ese año no jugó. En 2027, INSCRITO si ya lo está, y si
       juega: Activo con cuántos torneos lleva esta temporada en chess-results
       (jdn_actividad, los de 2026) o Inactivo si ninguno. Lo de cada torneo
       está en su ficha (se abre con el nombre). */
    function detalle(j) {
        const el = ctx.el;
        const traslado = (est) => (ESTADO_CORTO[est] && /PASE|CONVOCATORIA/.test(est) ? " · " + ESTADO_CORTO[est] : "");
        const renglon = (anio, ...partes) => el("span", { class: "block" }, el("span", { class: "font-semibold text-brand-700 dark:text-brand-200" }, anio + ": "), ...partes);
        const anio = (a, comite, est) => renglon(a, comite ? comite + traslado(est) : "No jugó");
        const torneos = j.actividad ? j.actividad.torneos : 0;
        const actividad = torneos
            ? el("span", { class: "font-semibold" }, ` · Activo (${torneos} torneo${torneos === 1 ? "" : "s"})`)
            : el("span", {}, " · Inactivo");
        actividad.title = "Torneos de esta temporada (2026) en chess-results";
        const r2027 = j.oficial
            ? renglon("2027", j.comite_2027 + " · ", el("strong", { class: "text-brand-800 dark:text-white" }, "INSCRITO"), traslado(j.estado_2027), actividad)
            : renglon("2027", "Sin inscribir", actividad);
        return el("span", { class: "block text-xs text-brand-500 dark:text-brand-300 mt-0.5" },
            anio("2025", j.comite_2025, j.estado_2025), anio("2026", j.comite_2026, j.estado_2026), r2027);
    }

    function elos(j) {
        const el = ctx.el;
        const s = el("span", { class: "tabular-nums" }, "Nac. " + (j.elo_nacional || "—") + " · FIDE " + (j.fide_estandar || "—"));
        const cuentas = [];
        if (j.lichess) cuentas.push(el("a", { href: "https://lichess.org/@/" + encodeURIComponent(j.lichess), target: "_blank", rel: "noopener", class: "underline underline-offset-2 hover:no-underline" }, "Lichess"));
        if (j.chesscom) cuentas.push(el("a", { href: "https://www.chess.com/member/" + encodeURIComponent(j.chesscom), target: "_blank", rel: "noopener", class: "underline underline-offset-2 hover:no-underline" }, "Chess.com"));
        const c = el("span", {});
        cuentas.forEach((a, i) => { c.append(i ? " · " : " · ", a); });
        return el("span", { class: "block text-xs text-brand-600 dark:text-brand-300" }, s, c);
    }

    // Todos los comités que aparecen en algún año (los míos primero).
    function comitesTodos() {
        const todos = new Set();
        for (const j of jugadores) for (const c of j.comites) todos.add(c);
        return [...todos].sort((a, b) => (ctx.misComites.includes(b) - ctx.misComites.includes(a)) || a.localeCompare(b, "es"));
    }

    function selectorMover(j, G, dondeEsta) {
        const el = ctx.el;
        const sel = el("select", { class: "mt-1 w-full px-2 py-1 rounded-lg bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 text-xs focus:ring-2 focus:ring-accent-500 outline-none", "aria-label": "Mover a " + j.nombre });
        sel.append(el("option", { value: "" }, "Mover a…"));
        const n = G.equipos.length;
        for (let i = 1; i <= n + 1; i++) if (dondeEsta !== "e" + i) sel.append(el("option", { value: "e" + i }, i > n ? `Equipo ${i} (nuevo)` : `Equipo ${i}`));
        if (dondeEsta !== "i") sel.append(el("option", { value: "i" }, "Individual"));
        if (dondeEsta !== "f") sel.append(el("option", { value: "f" }, "No juega"));
        const otraRama = G.rama === "abierta" ? "femenina" : "abierta";
        sel.append(el("option", { value: "r" }, "Pasar a " + RAMAS[otraRama].toLowerCase()));
        if (j.natural && G.categoria === j.natural && subeA(j.natural)) sel.append(el("option", { value: "c" + subeA(j.natural) }, `Subir a ${subeA(j.natural)}`));
        if (j.natural && G.categoria !== j.natural) sel.append(el("option", { value: "c" + j.natural }, `Volver a ${j.natural} (su edad)`));
        // Quien ya se sabe que se pasó a otro comité: se lleva allá, con su
        // categoría y su rama, y queda guardado como cualquier ajuste.
        const otros = comitesTodos().filter((c) => c !== G.comite);
        if (otros.length) sel.append(el("optgroup", { label: "Pasar a otro comité" }, ...otros.map((c) => el("option", { value: "m" + c }, "Pasar a " + c))));
        sel.addEventListener("change", () => {
            const v = sel.value;
            if (!v) return;
            if (v[0] === "e") mover(j, { tipo: "equipo", n: Number(v.slice(1)) });
            else if (v === "i") mover(j, { tipo: "individual" });
            else if (v === "f") mover(j, { tipo: "fuera" });
            else if (v === "r") mover(j, { tipo: "grupo", rama: otraRama });
            else if (v[0] === "c") mover(j, { tipo: "grupo", categoria: v.slice(1) });
            else if (v[0] === "m") mover(j, { tipo: "grupo", comite: v.slice(1) }).then((ok) => ok && Avisos.avisar(`${j.nombre} pasó a ${v.slice(1)}. Para verlo allá, elige ese comité.`));
        });
        return sel;
    }

    function filaJugador(j, G, dondeEsta, tablero, total) {
        const el = ctx.el;
        const li = el("li", { class: "py-2 border-t border-brand-100 dark:border-brand-800 first:border-t-0", "data-ced": j.identificacion });
        const cab = el("div", { class: "flex items-start gap-2" });
        if (tablero) cab.append(el("span", { class: "font-bold text-brand-800 dark:text-white tabular-nums w-7 shrink-0" }, "T" + tablero));
        const cuerpo = el("div", { class: "flex-1 min-w-0" },
            // El nombre abre su ficha (js/jdn-ficha-jugador.js: todos sus
            // torneos de 2026); sin ella, lleva a su ficha en «Resultados JDN»
            // o a su historial estudiantil. Debajo, lo que jugó en los JDN del
            // último ciclo. Lo arma js/jdn-proyeccion.js.
            window.JdnFicha ? JdnFicha.boton(j, "font-semibold text-brand-800 dark:text-white")
            : (j.fichaJdn || j.historial)
                ? el("a", { href: j.fichaJdn || j.historial, class: "font-semibold text-brand-800 dark:text-white underline underline-offset-2 hover:no-underline", title: j.fichaJdn ? "Su ficha en Resultados JDN" : "Su historial en los torneos estudiantiles" }, j.nombre)
                : el("span", { class: "font-semibold text-brand-800 dark:text-white" }, j.nombre),
            detalle(j),
            elos(j));
        cab.append(cuerpo);
        if (tablero) {
            const btn = (txt, paso, etiqueta, apagado) => {
                const b = el("button", { type: "button", class: "px-2 py-0.5 rounded bg-brand-100 dark:bg-brand-800 hover:bg-brand-200 dark:hover:bg-brand-700 text-xs disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500", "aria-label": etiqueta }, txt);
                if (apagado) b.disabled = true;
                b.addEventListener("click", () => mover(j, { tipo: "tablero", paso }));
                return b;
            };
            cab.append(el("div", { class: "flex flex-col gap-1" },
                btn("↑", -1, `Subir a ${j.nombre} un tablero`, tablero === 1),
                btn("↓", 1, `Bajar a ${j.nombre} un tablero`, tablero === total)));
        }
        li.append(cab, selectorMover(j, G, dondeEsta));
        return li;
    }

    function tarjetaEquipo(G, e, i) {
        const el = ctx.el;
        const pn = promedio(e, "elo_nacional"), pf = promedio(e, "fide_estandar");
        const card = el("article", { class: "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4", "aria-label": `Equipo ${i + 1} de ${G.comite}` },
            el("h4", { class: "font-serif text-lg font-bold text-brand-800 dark:text-white" }, `Equipo ${i + 1}`),
            el("p", { class: "text-xs text-brand-500 dark:text-brand-300" },
                `Promedio Elo nacional ${pn || "—"} · FIDE ${pf || "—"} · ${e.length} de ${POR_EQUIPO} jugadores`));
        const ol = el("ol", { class: "mt-2" });
        e.forEach((j, t) => ol.append(filaJugador(j, G, "e" + (i + 1), t + 1, e.length)));
        card.append(ol);
        return card;
    }

    function pintarGrupo(G, cont) {
        const el = ctx.el;
        const cab = el("div", { class: "flex flex-wrap items-baseline justify-between gap-2 mt-6" },
            el("h3", { class: "font-serif text-xl font-bold text-brand-800 dark:text-white" },
                (ctx.misComites.includes(G.comite) ? "⭐ " : "") + `${G.comite} · ${G.categoria} · ${RAMAS[G.rama]}`));
        if (G.ajustado) {
            const b = el("button", { type: "button", class: "text-sm font-semibold px-3 py-1.5 rounded-lg bg-brand-100 dark:bg-brand-800 hover:bg-brand-200 dark:hover:bg-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500" }, "Volver a lo automático");
            b.addEventListener("click", () => volverAutomatico(G));
            cab.append(el("span", { class: "text-sm text-brand-500 dark:text-brand-300" }, "Con tus ajustes "), b);
        }
        cont.append(cab);
        const rejilla = el("div", { class: "grid gap-4 sm:grid-cols-2 lg:grid-cols-3 mt-3" });
        G.equipos.forEach((e, i) => rejilla.append(tarjetaEquipo(G, e, i)));
        if (!G.equipos.length) rejilla.append(el("p", { class: "text-sm text-brand-500 dark:text-brand-300" }, "Nadie por equipos en este grupo."));
        cont.append(rejilla);
        for (const [titulo, lista, donde] of [["Individuales", G.individuales, "i"], ["No juega", G.fuera, "f"]]) {
            if (!lista.length) continue;
            const caja = el("details", { class: "mt-3 bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4" }, el("summary", { class: "font-semibold cursor-pointer text-brand-800 dark:text-white" }, `${titulo} (${lista.length})`));
            if (donde === "i") caja.open = true;
            const ul = el("ul", { class: "mt-2 grid gap-x-6 sm:grid-cols-2" });
            lista.forEach((j) => ul.append(filaJugador(j, G, donde, null, null)));
            caja.append(ul);
            cont.append(caja);
        }
    }

    function pintarRanking(grupos, cat, rama, cont) {
        const el = ctx.el;
        const filas = [];
        for (const G of grupos.values()) {
            if (G.categoria !== cat || G.rama !== rama) continue;
            G.equipos.forEach((e, i) => filas.push({ G, e, i, pn: promedio(e, "elo_nacional") || 0 }));
        }
        filas.sort((a, b) => b.pn - a.pn);
        const tb = el("tbody");
        filas.forEach((f, k) => {
            const b = el("button", { type: "button", class: "font-semibold text-left underline underline-offset-2 hover:no-underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500" }, (ctx.misComites.includes(f.G.comite) ? "⭐ " : "") + f.G.comite);
            b.addEventListener("click", () => { $("eq-comite").value = f.G.comite; pintar(); });
            tb.append(el("tr", {},
                ctx.td(k + 1, 1), el("td", { class: ctx.TD }, b), ctx.td("Equipo " + (f.i + 1)), ctx.td(f.pn || "—", 1),
                el("td", { class: ctx.TDP }, f.e.map((j) => `${j.nombre} (${j.elo_nacional || "—"})`).join(", "))));
        });
        if (!filas.length) tb.append(el("tr", {}, el("td", { class: ctx.TD, colspan: "5" }, "No hay equipos en esta categoría y rama.")));
        const t = el("table", { class: "w-full text-sm" }, el("caption", { class: "sr-only" }, `Ranking de equipos ${cat}, ${RAMAS[rama].toLowerCase()}, por Elo nacional promedio`),
            el("thead", { class: "text-left text-xs uppercase tracking-wide text-brand-500 dark:text-brand-300" },
                el("tr", {}, ...[["Puesto", 1], ["Comité"], ["Equipo"], ["Promedio Elo nacional", 1], ["Jugadores (Elo nacional)"]].map(([h, n]) => el("th", { scope: "col", class: "px-3 py-2" + (n ? " text-right" : "") }, h)))), tb);
        cont.append(el("p", { class: "text-sm text-brand-600 dark:text-brand-300 mt-4" }, `${filas.length} equipos posibles en ${cat}, ${RAMAS[rama].toLowerCase()}, de más fuerte a menos. Elige un comité para ver sus equipos y ajustarlos.`),
            el("div", { class: "overflow-x-auto mt-2 bg-white dark:bg-brand-900 rounded-2xl shadow-md" }, t));
    }

    // Cada vez que cambia lo que se mira, también los análisis de ese grupo
    // (js/jdn-analisis.js).
    function pintar() {
        pintarEquipos();
        if (window.JdnAnalisis) JdnAnalisis.pintarGrupo();
    }

    function pintarEquipos() {
        const grupos = armar();
        const sel = $("eq-comite");
        const actual = sel.value;
        const comites = new Set([...grupos.values()].map((g) => g.comite));
        const lista = [...comites].sort((a, b) => (ctx.misComites.includes(b) - ctx.misComites.includes(a)) || a.localeCompare(b, "es"));
        sel.replaceChildren(ctx.el("option", { value: TODOS }, "Todos los comités (ranking)"));
        for (const c of lista) sel.append(ctx.el("option", { value: c }, (ctx.misComites.includes(c) ? "⭐ " : "") + c));
        sel.value = actual && (actual === TODOS || comites.has(actual)) ? actual : (lista.find((c) => ctx.misComites.includes(c)) || TODOS);
        const cat = $("eq-categoria").value, rama = $("eq-rama").value;
        const cont = $("eq-contenido");
        cont.replaceChildren();
        if (sel.value === TODOS) { pintarRanking(grupos, cat, rama, cont); return; }
        const G = grupos.get(claveGrupo({ comite: sel.value, categoria: cat, rama }));
        if (!G) {
            cont.append(ctx.el("p", { class: "text-sm text-brand-500 dark:text-brand-300 mt-4" }, `${sel.value} no tiene a nadie para ${cat}, ${RAMAS[rama].toLowerCase()}.`));
            return;
        }
        pintarGrupo(G, cont);
    }

    async function leerPlanes() {
        planes = new Map();
        for (let desde = 0; ; desde += 1000) {
            const { data, error } = await sb.from("jdn_equipos_plan")
                .select("identificacion,comite,categoria,rama,destino,equipo,tablero")
                .range(desde, desde + 999);
            if (error) throw error;
            for (const f of data) planes.set(f.identificacion, f);
            if (data.length < 1000) return;
        }
    }

    /* «Bajar en Excel»: la categoría y la rama elegidas, de TODOS los comités
       y con tus ajustes, en tres hojas: el ranking de equipos, cada equipo
       tablero por tablero y los individuales. Sirve para estudiar a los
       rivales fuera de la página. La cédula y el código FIDE, como texto. */
    function bajarExcel() {
        const cat = $("eq-categoria").value, rama = $("eq-rama").value;
        const grupos = [...armar().values()].filter((G) => G.categoria === cat && G.rama === rama)
            .sort((a, b) => a.comite.localeCompare(b.comite, "es"));
        const traslado = (j) => ["2025", "2026"].map((a) => ESTADO_CORTO[j["estado_" + a]] && /PASE|CONVOCATORIA/.test(j["estado_" + a]) ? `${ESTADO_CORTO[j["estado_" + a]]} en ${a}` : "").filter(Boolean).join(", ");
        const datos = (j) => [j.nombre, { texto: j.identificacion }, j.oficial ? "Oficial 2027" : "Posible 2027",
            j.elo_nacional || "", j.fide_id ? { texto: j.fide_id } : "", j.titulo || "", j.fide_estandar || "", j.fide_rapido || "", j.fide_blitz || "",
            j.comite_2026 || "", j.equipo_2026 || "", traslado(j), j.cambia ? "Sí" : "No", j.lichess || "", j.chesscom || "",
            j.resumenHistorial || "", j.historial ? new URL(j.historial, location.href).href : "",
            (j.jdn2025 || []).join(" | "), (j.jdn2026 || []).join(" | "), j.fichaJdn ? new URL(j.fichaJdn, location.href).href : "",
            j.actividad ? j.actividad.torneos : 0, j.actividad ? j.actividad.partidas : 0, j.actividad && j.actividad.partidas ? Math.round(100 * j.actividad.puntos / j.actividad.partidas) : "",
            j.actividad && j.actividad.eloRivales ? j.actividad.eloRivales : ""];
        const cabDatos = ["Jugador", "Cédula", "Situación", "Elo nacional", "Código FIDE", "Título", "FIDE estándar", "FIDE rápido", "FIDE blitz",
            "Comité 2026", "Equipo 2026", "Pase o no convocatoria", "Cambia de comité", "Lichess", "Chess.com", "Torneos estudiantiles 2026", "Historial",
            "JDN 2025 (eliminatoria y final 2024)", "JDN 2026 (eliminatoria 2025 y final 2026)", "Ficha en Resultados JDN",
            "Torneos 2026", "Partidas 2026", "% 2026", "Elo medio de los rivales 2026"];
        const ranking = [], equipos = [], individuales = [];
        for (const G of grupos) {
            G.equipos.forEach((e, i) => {
                ranking.push({ comite: G.comite, n: i + 1, pn: promedio(e, "elo_nacional"), pf: promedio(e, "fide_estandar"), e });
                e.forEach((j, t) => equipos.push([G.comite, i + 1, t + 1, ...datos(j)]));
            });
            G.individuales.forEach((j) => individuales.push([G.comite, ...datos(j)]));
        }
        ranking.sort((a, b) => (b.pn || 0) - (a.pn || 0));
        const etiqueta = `${cat} ${RAMAS[rama].toLowerCase()}`;
        TablaExcel.bajar(`jdn-equipos-2027-${cat}-${rama}.xlsx`, [
            { nombre: "Ranking " + etiqueta, filas: [["Puesto", "Comité", "Equipo", "Promedio Elo nacional", "Promedio FIDE estándar", "Jugadores", "Integrantes"]]
                .concat(ranking.map((r, k) => [k + 1, r.comite, "Equipo " + r.n, r.pn || "", r.pf || "", r.e.length, r.e.map((j) => `${j.nombre} (${j.elo_nacional || "—"})`).join(", ")])) },
            { nombre: "Equipos", filas: [["Comité", "Equipo", "Tablero", ...cabDatos]].concat(equipos) },
            { nombre: "Individuales", filas: [["Comité", ...cabDatos]].concat(individuales) },
        ]);
    }

    async function iniciar(opciones) {
        ctx = opciones;
        $("eq-excel").addEventListener("click", bajarExcel);
        jugadores = opciones.jugadores;
        const { data: { session } } = await sb.auth.getSession();
        yo = session && session.user ? session.user.id : null;
        try { await leerPlanes(); } catch (e) {
            Avisos.avisar("No se pudieron leer tus ajustes de equipos: " + (e.message || e) + ". Se ven los equipos automáticos.", { tipo: "error" });
        }
        for (const id of ["eq-comite", "eq-categoria", "eq-rama"]) $(id).addEventListener("change", pintar);
        pintar();
    }

    window.JdnEquipos = { iniciar };
})();

/*! rev bfb5bbb0d2d82f9f */
